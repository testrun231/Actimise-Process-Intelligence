import { Router } from "express";
import { db } from "@workspace/db";
import { accessRequestsTable, usersTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { trialRateLimit } from "../middleware/trialRateLimit";
import { z } from "zod";

const router = Router();

const StartTrialBody = z.object({
  name: z.string().trim().min(2, "Please enter your full name.").max(100),
  email: z.string().trim().email("Please enter a valid work email address.").max(200),
  companyName: z.string().trim().min(2, "Please enter your organisation name.").max(200),
  role: z.string().trim().min(1, "Please select your role.").max(100),
});

router.post("/trial/start", trialRateLimit, async (req, res): Promise<void> => {
  const parsed = StartTrialBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Please check the highlighted fields and try again.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    });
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
        error: "An account already exists for this email. Sign in, reset your password, or contact info@actimise.co.uk.",
        fieldErrors: { email: ["An account already exists for this email."] },
      });
      return;
    }

    const [existingPendingRequest] = await db
      .select({ id: accessRequestsTable.id })
      .from(accessRequestsTable)
      .where(and(eq(accessRequestsTable.email, lowerEmail), eq(accessRequestsTable.status, "pending")))
      .limit(1);

    if (existingPendingRequest) {
      res.status(200).json({
        success: true,
        status: "pending_review",
        requestId: existingPendingRequest.id,
      });
      return;
    }

    const [request] = await db.insert(accessRequestsTable).values({
      name: name.trim(),
      email: lowerEmail,
      company: companyName.trim(),
      jobTitle: role.trim(),
      message: "Free trial request submitted from the public trial flow.",
      source: "free_trial",
      status: "pending",
    }).returning();

    res.status(201).json({
      success: true,
      status: "pending_review",
      requestId: request.id,
    });
  } catch (err: any) {
    console.error("[trial/start]", err?.message);
    res.status(500).json({ error: "Something went wrong. Please try again or contact info@actimise.co.uk." });
  }
});

export default router;
