import { Router } from "express";
import { db } from "@workspace/db";
import {
  invitationsTable, accessRequestsTable, usersTable, engagementAccessTable, engagementsTable,
  organisationsTable, passwordResetTokensTable,
} from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { requireConsultant, requireAuth, hashPassword, incrementTokenVersion } from "../lib/auth";
import crypto from "crypto";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { sendClientInvite, sendCollaboratorInvite, sendAccessRequestNotification, sendAccessApproved, sendPortalWelcomeEmail, inviteUrl } from "../lib/email";

const router = Router();

const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: "Too many requests. Please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

const strictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: "Too many attempts. Please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

const ALLOWED_INVITE_ROLES = ["client_owner", "client_viewer"];

// ── Create invitation (consultant) ─────────────────────────────────────────
router.post("/invitations", requireConsultant, async (req, res): Promise<void> => {
  const { email, inviteeName, role, engagementId, message, inviteType = "client", flowMode = "self_directed" } = req.body as {
    email: string; inviteeName?: string; role: string; engagementId?: number;
    message?: string; inviteType?: string; flowMode?: string;
  };
  if (!email || !role) { res.status(400).json({ error: "email and role are required" }); return; }

  if (!ALLOWED_INVITE_ROLES.includes(role)) {
    res.status(400).json({ error: "Invalid role. Invitations can only be created for client_owner or client_viewer roles." });
    return;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const invitedByUserId = (req as any).user?.userId ?? null;

  let engagementTitle: string | undefined;
  let organisationId: number | null = null;
  if (engagementId) {
    const [eng] = await db.select({
      title: engagementsTable.title,
      organisationId: engagementsTable.organisationId,
    }).from(engagementsTable).where(eq(engagementsTable.id, engagementId));
    engagementTitle = eng?.title;
    organisationId = eng?.organisationId ?? null;
  }

  const [inv] = await db.insert(invitationsTable).values({
    email, inviteeName: inviteeName ?? null, role, inviteType, engagementId: engagementId ?? null,
    organisationId, invitedByUserId, message: message ?? null, flowMode, token, status: "pending", expiresAt,
  }).returning();

  const inviterName = (req as any).user?.name ?? "The Actimise team";

  let emailResult: { sent: boolean; url?: string; error?: string; code?: string };
  if (inviteType === "collaborator" && engagementTitle) {
    emailResult = await sendCollaboratorInvite({ toEmail: email, toName: inviteeName, fromName: inviterName, token, engagementTitle, message });
  } else {
    emailResult = await sendClientInvite({ toEmail: email, toName: inviteeName, fromName: inviterName, token, message, engagementTitle });
  }

  if (emailResult.sent) {
    await db.update(invitationsTable).set({ emailSent: true }).where(eq(invitationsTable.id, inv.id));
  }

  res.status(201).json({ ...inv, inviteUrl: inviteUrl(token), emailSent: emailResult.sent, emailError: emailResult.sent ? undefined : emailResult.error ?? emailResult.code });
});

// ── Resend invitation email (consultant) ────────────────────────────────────
router.post("/invitations/:id/resend", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  const user = req.user!;
  const [inv] = await db.select().from(invitationsTable).where(eq(invitationsTable.id, id));
  if (!inv) { res.status(404).json({ error: "Invitation not found" }); return; }
  if (user.role !== "actimise_admin" && inv.invitedByUserId !== user.userId) {
    res.status(403).json({ error: "You can only resend invitations you created" }); return;
  }
  if (inv.status !== "pending") { res.status(400).json({ error: "Only pending invitations can be resent" }); return; }

  const newToken = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await db.update(invitationsTable).set({ token: newToken, expiresAt }).where(eq(invitationsTable.id, id));

  const inviterName = (req as any).user?.name ?? "The Actimise team";
  let engagementTitle: string | undefined;
  if (inv.engagementId) {
    const [eng] = await db.select({ title: engagementsTable.title }).from(engagementsTable).where(eq(engagementsTable.id, inv.engagementId));
    engagementTitle = eng?.title;
  }

  let emailResult: { sent: boolean; url?: string; error?: string; code?: string };
  if (inv.inviteType === "collaborator" && engagementTitle) {
    emailResult = await sendCollaboratorInvite({ toEmail: inv.email, toName: inv.inviteeName ?? undefined, fromName: inviterName, token: newToken, engagementTitle, message: inv.message ?? undefined });
  } else {
    emailResult = await sendClientInvite({ toEmail: inv.email, toName: inv.inviteeName ?? undefined, fromName: inviterName, token: newToken, message: inv.message ?? undefined, engagementTitle });
  }

  if (emailResult.sent) await db.update(invitationsTable).set({ emailSent: true }).where(eq(invitationsTable.id, id));

  res.json({ success: true, inviteUrl: inviteUrl(newToken), emailSent: emailResult.sent, emailError: emailResult.sent ? undefined : emailResult.error ?? emailResult.code });
});

// ── Revoke invitation (consultant) ─────────────────────────────────────────
router.delete("/invitations/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  const user = req.user!;
  const [inv] = await db.select().from(invitationsTable).where(eq(invitationsTable.id, id));
  if (!inv) { res.status(404).json({ error: "Invitation not found" }); return; }
  if (user.role !== "actimise_admin" && inv.invitedByUserId !== user.userId) {
    res.status(403).json({ error: "You can only revoke invitations you created" }); return;
  }
  await db.update(invitationsTable).set({ status: "revoked" }).where(eq(invitationsTable.id, id));
  res.json({ success: true });
});

// ── Get invitation by token (public — for accept page) ─────────────────────
router.get("/invitations/:token", publicLimiter, async (req, res): Promise<void> => {
  const token = req.params.token as string;
  if (req.query.reset === "1") {
    const now = new Date();
    const [resetToken] = await db.select().from(passwordResetTokensTable)
      .where(eq(passwordResetTokensTable.token, token));

    if (!resetToken) { res.status(404).json({ error: "This reset link is invalid." }); return; }
    if (resetToken.expiresAt < now) { res.status(400).json({ error: "This reset link has expired. Please request a new one." }); return; }
    if (resetToken.usedAt !== null) { res.status(400).json({ error: "This reset link has already been used. Please request a new one." }); return; }

    const [user] = await db.select({
      id: usersTable.id,
      email: usersTable.email,
      name: usersTable.name,
      role: usersTable.role,
    }).from(usersTable).where(eq(usersTable.id, resetToken.userId));

    if (!user) { res.status(404).json({ error: "This reset link is invalid." }); return; }

    res.json({
      isPasswordReset: true,
      email: user.email,
      name: user.name,
      loginPath: user.role.startsWith("actimise_") ? "/console/login" : "/portal/login",
    });
    return;
  }

  const [inv] = await db.select().from(invitationsTable).where(eq(invitationsTable.token, token));
  if (!inv) { res.status(404).json({ error: "Invitation not found" }); return; }
  if (inv.status !== "pending") { res.status(400).json({ error: "Invitation already used" }); return; }
  if (inv.expiresAt < new Date()) { res.status(400).json({ error: "Invitation expired" }); return; }
  res.json(inv);
});

// ── Accept invitation (public) ─────────────────────────────────────────────
router.post("/invitations/:token/accept", strictLimiter, async (req, res): Promise<void> => {
  try {
    const token = req.params.token as string;
    const isPasswordReset = req.query.reset === "1";

    // Password reset flow — token is in password_reset_tokens, not invitations
    if (isPasswordReset) {
      const now = new Date();
      const [resetToken] = await db.select().from(passwordResetTokensTable)
        .where(eq(passwordResetTokensTable.token, token));

      if (!resetToken) { res.status(404).json({ error: "This reset link is invalid." }); return; }
      if (resetToken.expiresAt < now) { res.status(400).json({ error: "This reset link has expired. Please request a new one." }); return; }
      if (resetToken.usedAt !== null) { res.status(400).json({ error: "This reset link has already been used. Please request a new one." }); return; }

      const { password } = req.body as { password: string };
      if (!password || password.length < 8) { res.status(400).json({ error: "Password must be at least 8 characters." }); return; }

      const [user] = await db.select({ role: usersTable.role }).from(usersTable).where(eq(usersTable.id, resetToken.userId));
      if (!user) { res.status(404).json({ error: "This reset link is invalid." }); return; }

      const passwordHash = await hashPassword(password);
      await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, resetToken.userId));
      await db.update(passwordResetTokensTable).set({ usedAt: now }).where(eq(passwordResetTokensTable.id, resetToken.id));
      await incrementTokenVersion(resetToken.userId);

      res.json({
        ok: true,
        loginPath: user.role.startsWith("actimise_") ? "/console/login" : "/portal/login",
      });
      return;
    }

    const [inv] = await db.select().from(invitationsTable).where(eq(invitationsTable.token, token));
    if (!inv) { res.status(404).json({ error: "This invitation link is invalid." }); return; }
    if (inv.status !== "pending") { res.status(400).json({ error: "This invitation has already been used. If you already have an account, please sign in." }); return; }
    if (inv.expiresAt < new Date()) { res.status(400).json({ error: "This invitation has expired. Please ask your consultant to send a new one." }); return; }

    let linkedEngagement: { id: number; organisationId: number; isFreeTrialEngagement: boolean } | null = null;
    if (inv.engagementId) {
      const [eng] = await db.select({
        id: engagementsTable.id,
        organisationId: engagementsTable.organisationId,
        isFreeTrialEngagement: engagementsTable.isFreeTrialEngagement,
      }).from(engagementsTable).where(eq(engagementsTable.id, inv.engagementId));
      linkedEngagement = eng ?? null;
    }
    const inviteOrganisationId = inv.organisationId ?? linkedEngagement?.organisationId ?? null;

    const { name, password, jobTitle } = req.body as { name: string; password: string; jobTitle?: string };
    if (!name || !name.trim()) { res.status(400).json({ error: "Please enter your full name." }); return; }
    if (!password || password.length < 8) { res.status(400).json({ error: "Password must be at least 8 characters." }); return; }

    // Check if a user with this email already exists
    const [existing] = await db.select({
      id: usersTable.id,
      organisationId: usersTable.organisationId,
    }).from(usersTable).where(eq(usersTable.email, inv.email));
    if (existing) {
      const updates: Partial<typeof usersTable.$inferInsert> = {
        isFreeTrialUser: linkedEngagement?.isFreeTrialEngagement ? true : undefined,
        flowMode: inv.flowMode ?? "self_directed",
      };
      if (!existing.organisationId && inviteOrganisationId) updates.organisationId = inviteOrganisationId;
      Object.keys(updates).forEach((key) => {
        if ((updates as Record<string, unknown>)[key] === undefined) delete (updates as Record<string, unknown>)[key];
      });
      if (Object.keys(updates).length > 0) {
        await db.update(usersTable).set(updates).where(eq(usersTable.id, existing.id));
      }
      // If the user already exists just mark the invite accepted and return their info
      if (inv.engagementId) {
        await db.insert(engagementAccessTable).values({
          engagementId: inv.engagementId,
          userId: existing.id,
          role: inv.role,
        }).onConflictDoNothing();
      }
      await db.update(invitationsTable).set({ status: "accepted" }).where(eq(invitationsTable.token, token));
      res.json({ engagementId: inv.engagementId, alreadyExists: true });
      return;
    }

    const passwordHash = await hashPassword(password);
    const [user] = await db.insert(usersTable).values({
      email: inv.email,
      name: name.trim(),
      passwordHash,
      role: inv.role,
      organisationId: inviteOrganisationId,
      jobTitle: jobTitle ?? null,
      flowMode: inv.flowMode ?? "self_directed",
      isFreeTrialUser: linkedEngagement?.isFreeTrialEngagement ?? false,
      onboarded: false,
    }).returning({
      id: usersTable.id,
      email: usersTable.email,
      name: usersTable.name,
      role: usersTable.role,
      organisationId: usersTable.organisationId,
      jobTitle: usersTable.jobTitle,
      onboarded: usersTable.onboarded,
      createdAt: usersTable.createdAt,
    });

    if (inv.engagementId) {
      await db.insert(engagementAccessTable).values({
        engagementId: inv.engagementId,
        userId: user.id,
        role: inv.role,
      }).onConflictDoNothing();
    }

    await db.update(invitationsTable).set({ status: "accepted" }).where(eq(invitationsTable.token, token));

    // Fire welcome email if linked to an engagement (fire-and-forget)
    if (inv.engagementId) {
      (async () => {
        try {
          const [eng] = await db.select({
            title: engagementsTable.title,
            leadConsultantId: engagementsTable.leadConsultantId,
          }).from(engagementsTable).where(eq(engagementsTable.id, inv.engagementId!));
          if (eng) {
            let consultantName = "Your Actimise consultant";
            if (eng.leadConsultantId) {
              const [consultant] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, eng.leadConsultantId));
              if (consultant?.name) consultantName = consultant.name;
            }
            const APP_URL = process.env.PUBLIC_APP_URL ?? process.env.APP_URL ?? "https://actimise.replit.app";
            const portalUrl = `${APP_URL}/portal/engagement/${inv.engagementId}/discovery`;
            await sendPortalWelcomeEmail({
              toEmail: user.email,
              toName: user.name,
              engagementTitle: eng.title,
              portalUrl,
              consultantName,
            });
          }
        } catch (err) {
          console.error("[accept-invite] welcome email error:", err);
        }
      })();
    }

    res.json({ user, engagementId: inv.engagementId });
  } catch (err: any) {
    console.error("[accept-invite] Error:", err);
    // Catch unique constraint violations (duplicate email race condition)
    if (err?.code === "23505" || err?.message?.includes("unique")) {
      res.status(409).json({ error: "An account with this email address already exists. Please sign in instead." });
      return;
    }
    res.status(500).json({ error: "Something went wrong creating your account. Please try again or contact support." });
  }
});

// ── List invitations (consultant) ──────────────────────────────────────────
router.get("/invitations", requireConsultant, async (req, res): Promise<void> => {
  const user = req.user!;
  if (user.role === "actimise_admin") {
    const invites = await db.select().from(invitationsTable).orderBy(desc(invitationsTable.createdAt));
    res.json(invites);
    return;
  }
  // Consultants only see their own invitations
  const invites = await db
    .select()
    .from(invitationsTable)
    .where(eq(invitationsTable.invitedByUserId, user.userId))
    .orderBy(desc(invitationsTable.createdAt));
  res.json(invites);
});

// ═══════════════════════════════════════════════════════════════════════════
// ACCESS REQUESTS
// ═══════════════════════════════════════════════════════════════════════════

const AccessRequestBody = z.object({
  name: z.string().min(1).max(200),
  email: z.string().email().max(300),
  company: z.string().min(1).max(300),
  jobTitle: z.string().min(1).max(200),
  message: z.string().max(2000).optional(),
});

// Submit a request to join (public — no auth) ──────────────────────────────
router.post("/access-requests", publicLimiter, async (req, res): Promise<void> => {
  const parsed = AccessRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message ?? "Invalid request" });
    return;
  }

  const { name, email, company, jobTitle, message } = parsed.data;
  const lowerEmail = email.toLowerCase().trim();

  const [req_] = await db.insert(accessRequestsTable).values({
    name: name.trim(),
    email: lowerEmail,
    company: company.trim(),
    jobTitle: jobTitle.trim(),
    message: message?.trim() || null,
    source: "request_access",
    status: "pending",
  }).returning();

  res.status(201).json(req_);

  // Notify consultants/admins after the public request has completed.
  void (async () => {
    try {
      const PRIMARY_NOTIFY = "info@actimise.co.uk";
      const admins = await db.select({ email: usersTable.email }).from(usersTable)
        .where(eq(usersTable.role, "actimise_admin"));
      const recipients = new Set([PRIMARY_NOTIFY, ...admins.map(a => a.email)]);
      await Promise.all([...recipients].map(async (toEmail) => {
        const emailResult = await sendAccessRequestNotification({
          toEmail,
          requesterName: name,
          requesterEmail: lowerEmail,
          company,
          jobTitle,
          message,
          reviewUrl: `${process.env.PUBLIC_APP_URL ?? process.env.APP_URL ?? "https://actimise.replit.app"}/console/engagement-requests`,
        }).catch((err) => ({ sent: false, error: err?.message ?? "Notification email failed" }));
        if (!emailResult.sent) {
          const error = emailResult.error ?? "Notification email failed";
          console.error(`[access-requests] notification email failed for ${toEmail}: ${error}`);
        }
      }));
    } catch (err) {
      console.error("[access-requests] notification dispatch failed:", err);
    }
  })();
});

// List access requests (consultant) ────────────────────────────────────────
router.get("/access-requests", requireConsultant, async (req, res): Promise<void> => {
  const requests = await db.select().from(accessRequestsTable).orderBy(desc(accessRequestsTable.createdAt));
  res.json(requests);
});

// Approve access/trial request → creates trial workspace + invitation ──────
router.post("/access-requests/:id/approve", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  const [ar] = await db.select().from(accessRequestsTable).where(eq(accessRequestsTable.id, id));
  if (!ar) { res.status(404).json({ error: "Request not found" }); return; }
  if (ar.status !== "pending") { res.status(400).json({ error: "Request already reviewed" }); return; }

  const body = z.object({
    consultantNotes: z.string().max(2000).optional().nullable(),
  }).safeParse(req.body ?? {});
  const consultantNotes = body.success ? body.data.consultantNotes?.trim() : undefined;

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const invitedByUserId = (req as any).user?.userId ?? null;

  const { organisation, engagement, invitation } = await db.transaction(async (tx) => {
    const [organisation] = await tx.insert(organisationsTable).values({
      name: ar.company,
      sector: ar.sector ?? null,
      country: ar.country ?? null,
      size: ar.companySize ?? null,
      primaryContactName: ar.name,
      primaryContactRole: ar.jobTitle,
      primaryContactEmail: ar.email.toLowerCase().trim(),
      relationshipNotes: ar.message ?? null,
    }).returning();

    const [engagement] = await tx.insert(engagementsTable).values({
      title: `${ar.company} — Free Process Diagnostic`,
      description: ar.problemStatement ?? ar.message ?? null,
      status: "active",
      currentPhase: 1,
      organisationId: organisation.id,
      leadConsultantId: invitedByUserId,
      isFreeTrialEngagement: true,
      freeTrialEmail: ar.email.toLowerCase().trim(),
      deliveryMode: "reviewed",
      autoReleaseEnabled: false,
      clientCanAdvancePhase: false,
      clientVisiblePhase: 1,
    }).returning();

    const [invitation] = await tx.insert(invitationsTable).values({
      email: ar.email.toLowerCase().trim(),
      inviteeName: ar.name,
      role: "client_owner",
      inviteType: "client",
      engagementId: engagement.id,
      organisationId: organisation.id,
      invitedByUserId,
      message: consultantNotes || "Your free trial workspace is ready. Use this invitation to set your password and enter the client portal.",
      flowMode: "self_directed",
      token,
      status: "pending",
      expiresAt,
    }).returning();

    await tx.update(accessRequestsTable).set({
      status: "approved",
      reviewedAt: new Date(),
      reviewedByUserId: invitedByUserId,
    }).where(eq(accessRequestsTable.id, id));

    return { organisation, engagement, invitation };
  });

  const emailResult = await sendAccessApproved({ toEmail: ar.email, toName: ar.name, token });
  if (emailResult.sent) {
    await db.update(invitationsTable).set({ emailSent: true }).where(eq(invitationsTable.id, invitation.id));
  } else {
    console.error(`[access-requests] approval email failed for ${ar.email}: ${emailResult.error ?? emailResult.code}`);
  }

  res.json({
    success: true,
    organisationId: organisation.id,
    engagementId: engagement.id,
    invitationId: invitation.id,
    inviteUrl: inviteUrl(token),
    emailSent: emailResult.sent,
    emailError: emailResult.sent ? undefined : emailResult.error ?? emailResult.code,
  });
});

// Reject access request (consultant) ──────────────────────────────────────
router.post("/access-requests/:id/reject", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  const invitedByUserId = (req as any).user?.userId ?? null;
  await db.update(accessRequestsTable).set({
    status: "rejected",
    reviewedAt: new Date(),
    reviewedByUserId: invitedByUserId,
  }).where(eq(accessRequestsTable.id, id));
  res.json({ success: true });
});

// ── Client invites a collaborator to an engagement ─────────────────────────
router.post("/engagements/:engId/invite-collaborator", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string);
  const { email, inviteeName, message } = req.body as { email: string; inviteeName?: string; message?: string };
  if (!email) { res.status(400).json({ error: "email is required" }); return; }

  const [eng] = await db.select({ title: engagementsTable.title }).from(engagementsTable).where(eq(engagementsTable.id, engId));
  if (!eng) { res.status(404).json({ error: "Engagement not found" }); return; }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const invitedByUserId = (req as any).user?.userId ?? null;
  const inviterName = (req as any).user?.name ?? "A team member";

  await db.insert(invitationsTable).values({
    email, inviteeName: inviteeName ?? null, role: "client_owner", inviteType: "collaborator",
    engagementId: engId, invitedByUserId, message: message ?? null, token, status: "pending", expiresAt,
  });

  const emailResult = await sendCollaboratorInvite({
    toEmail: email, toName: inviteeName, fromName: inviterName, token,
    engagementTitle: eng.title, message,
  });

  res.status(201).json({ success: true, inviteUrl: inviteUrl(token), emailSent: emailResult.sent, emailError: emailResult.sent ? undefined : emailResult.error ?? emailResult.code });
});

// ── Mark user as onboarded ─────────────────────────────────────────────────
router.patch("/users/me/onboard", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as any).user?.id;
  if (!userId) { res.status(401).json({ error: "Unauthorised" }); return; }
  await db.update(usersTable).set({ onboarded: true }).where(eq(usersTable.id, userId));
  res.json({ success: true });
});

export default router;
