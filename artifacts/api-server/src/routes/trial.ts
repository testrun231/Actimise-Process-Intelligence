import { Router } from "express";
import { db } from "@workspace/db";
import { usersTable, engagementsTable, engagementAccessTable, organisationsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { trialRateLimit } from "../middleware/trialRateLimit";
import { sendTrialWelcomeEmail } from "../lib/email";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { z } from "zod";

const router = Router();

const StartTrialBody = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(200),
  companyName: z.string().min(2).max(200),
  role: z.enum(["COO", "Head of Operations", "Operations Director", "Compliance Director", "Other"]),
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
        error: "A trial account already exists for this email. Check your inbox for your login details, or contact us at hello@actimise.co.uk.",
      });
      return;
    }

    const rawPassword = crypto.randomBytes(16).toString("base64url");
    const hashedPassword = await bcrypt.hash(rawPassword, 12);

    const [org] = await db
      .insert(organisationsTable)
      .values({ name: companyName, sector: null })
      .returning();

    const [user] = await db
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

    const [engagement] = await db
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

    await db.insert(engagementAccessTable).values({
      engagementId: engagement.id,
      userId: user.id,
      role: "client_owner",
    });

    const appUrl = process.env.APP_URL && process.env.APP_URL !== "https://actimise.replit.app"
      ? process.env.APP_URL
      : process.env.REPLIT_DEV_DOMAIN
        ? `https://${process.env.REPLIT_DEV_DOMAIN}`
        : "https://actimise.replit.app";

    await sendTrialWelcomeEmail({
      to: lowerEmail,
      name: name.trim(),
      companyName,
      portalUrl: `${appUrl}/portal/login`,
      email: lowerEmail,
      password: rawPassword,
    });

    res.status(201).json({ success: true });
  } catch (err: any) {
    console.error("[trial/start]", err?.message);
    res.status(500).json({ error: "Something went wrong. Please try again or contact hello@actimise.co.uk." });
  }
});

export default router;
