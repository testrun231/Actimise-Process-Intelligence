import { Router } from "express";
import { db } from "@workspace/db";
import { usersTable, engagementsTable, engagementAccessTable, organisationsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { trialRateLimit } from "../middleware/trialRateLimit";
import { emailHttpStatus, sendTrialWelcomeEmail, verifyEmailConnection } from "../lib/email";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { z } from "zod";

const router = Router();

const StartTrialBody = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(200),
  companyName: z.string().min(2).max(200),
  role: z.string().min(1).max(100),
});

router.post("/trial/start", trialRateLimit, async (req, res): Promise<void> => {
  const parsed = StartTrialBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please check all fields and try again." });
    return;
  }

  const { name, email, companyName, role } = parsed.data;
  const lowerEmail = email.toLowerCase().trim();

  try {
    const existingUser = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.email, lowerEmail))
      .limit(1);

    if (existingUser.length > 0) {
      res.status(409).json({
        error: "A trial account already exists for this email. Check your inbox for your login details, or contact us at info@actimise.co.uk.",
      });
      return;
    }

    const emailReady = await verifyEmailConnection();
    if (!emailReady.sent) {
      res.status(emailHttpStatus(emailReady)).json({
        error: "We couldn't send account emails right now. Please try again shortly or contact info@actimise.co.uk.",
        emailError: emailReady.error,
      });
      return;
    }

    const rawPassword = crypto.randomBytes(16).toString("base64url");
    const hashedPassword = await bcrypt.hash(rawPassword, 12);
    let createdIds: { organisationId?: number; userId?: number; engagementId?: number } = {};

    const { org, user, engagement } = await db.transaction(async (tx) => {
      const [org] = await tx
        .insert(organisationsTable)
        .values({ name: companyName, sector: null })
        .returning();

      const [user] = await tx
        .insert(usersTable)
        .values({
          name: name.trim(),
          email: lowerEmail,
          passwordHash: hashedPassword,
          role: "client_owner",
          organisationId: org.id,
          isFreeTrialUser: true,
          tokenVersion: 0,
          jobTitle: role,
        })
        .returning();

      const [engagement] = await tx
        .insert(engagementsTable)
        .values({
          title: `${companyName} — Free Process Diagnostic`,
          status: "active",
          currentPhase: 1,
          isFreeTrialEngagement: true,
          freeTrialEmail: lowerEmail,
          organisationId: org.id,
          deliveryMode: "reviewed",
          autoReleaseEnabled: false,
          clientCanAdvancePhase: false,
          clientVisiblePhase: 1,
        })
        .returning();

      await tx.insert(engagementAccessTable).values({
        engagementId: engagement.id,
        userId: user.id,
        role: "client_owner",
      });

      return { org, user, engagement };
    });
    createdIds = { organisationId: org.id, userId: user.id, engagementId: engagement.id };

    const appUrl = (process.env.PUBLIC_APP_URL ?? process.env.APP_URL ?? "http://localhost:5173").replace(/\/$/, "");

    const emailResult = await sendTrialWelcomeEmail({
      to: lowerEmail,
      name: name.trim(),
      companyName,
      portalUrl: `${appUrl}/portal/login`,
      email: lowerEmail,
      password: rawPassword,
    });
    if (!emailResult.sent) {
      await db.transaction(async (tx) => {
        if (createdIds.engagementId) await tx.delete(engagementAccessTable).where(eq(engagementAccessTable.engagementId, createdIds.engagementId));
        if (createdIds.engagementId) await tx.delete(engagementsTable).where(eq(engagementsTable.id, createdIds.engagementId));
        if (createdIds.userId) await tx.delete(usersTable).where(eq(usersTable.id, createdIds.userId));
        if (createdIds.organisationId) await tx.delete(organisationsTable).where(eq(organisationsTable.id, createdIds.organisationId));
      });
      res.status(emailHttpStatus(emailResult)).json({
        error: "We couldn't send your trial login email, so no account was created. Please try again shortly or contact info@actimise.co.uk.",
        emailError: emailResult.error,
      });
      return;
    }

    res.status(201).json({ success: true });
  } catch (err: any) {
    console.error("[trial/start]", err?.message);
    res.status(500).json({ error: "Something went wrong. Please try again or contact info@actimise.co.uk." });
  }
});

export default router;
