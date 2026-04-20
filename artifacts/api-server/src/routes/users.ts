import { Router } from "express";
import { db } from "@workspace/db";
import {
  usersTable, engagementsTable, engagementAccessTable, invitationsTable,
  engagementActivityTable, disclaimerSignaturesTable, engagementRequestsTable,
  phaseFeedbackTable, clientIssuesTable, timeEntriesTable, stalenessNudgesTable,
  usageEventsTable, consultantAnnotationsTable, accessRequestsTable,
  consultantCapacityTable,
} from "@workspace/db";
import { eq, inArray, sql, and } from "drizzle-orm";
import { requireConsultant, requireAuth, hashPassword } from "../lib/auth";
import { z } from "zod";

const router = Router();

const USER_SELECT = {
  id: usersTable.id,
  email: usersTable.email,
  name: usersTable.name,
  role: usersTable.role,
  organisationId: usersTable.organisationId,
  flowMode: usersTable.flowMode,
  createdAt: usersTable.createdAt,
};

function generateTempPassword(length = 12): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#";
  let pw = "";
  for (let i = 0; i < length; i++) pw += chars[Math.floor(Math.random() * chars.length)];
  return pw;
}

const CreateUserBody = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  role: z.enum(["actimise_admin", "actimise_consultant", "client_owner", "client_viewer"]).default("actimise_consultant"),
  organisationId: z.number().nullable().optional(),
  password: z.string().min(8).optional(),
  flowMode: z.enum(["self_directed", "consultant_led"]).optional(),
});

const PatchUserBody = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email().optional(),
  role: z.enum(["actimise_admin", "actimise_consultant", "client_owner", "client_viewer"]).optional(),
  organisationId: z.number().nullable().optional(),
  password: z.string().min(8).optional(),
  flowMode: z.enum(["self_directed", "consultant_led"]).optional(),
});

const ADMIN_ROLES = ["actimise_admin", "actimise_consultant"];
const CLIENT_ROLES = ["client_owner", "client_viewer"];

router.get("/users", requireConsultant, async (req, res): Promise<void> => {
  const user = req.user!;

  if (user.role === "actimise_admin") {
    const users = await db.select(USER_SELECT).from(usersTable).orderBy(usersTable.name);
    res.json(users);
    return;
  }

  // Consultants see only users relevant to their engagements + users they invited
  const engagements = await db
    .select({ id: engagementsTable.id })
    .from(engagementsTable)
    .where(eq(engagementsTable.leadConsultantId, user.userId));
  const engIds = engagements.map(e => e.id);

  const relevantUserIds = new Set<number>();

  if (engIds.length > 0) {
    const accessRows = await db
      .select({ userId: engagementAccessTable.userId })
      .from(engagementAccessTable)
      .where(inArray(engagementAccessTable.engagementId, engIds));
    for (const row of accessRows) relevantUserIds.add(row.userId);
  }

  // Also include users invited by this consultant
  const invitedRows = await db
    .select({ email: invitationsTable.email })
    .from(invitationsTable)
    .where(eq(invitationsTable.invitedByUserId, user.userId));

  if (invitedRows.length > 0) {
    const emails = invitedRows.map(r => r.email);
    const matchedUsers = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(inArray(usersTable.email, emails));
    for (const row of matchedUsers) relevantUserIds.add(row.id);
  }

  if (relevantUserIds.size === 0) { res.json([]); return; }

  const users = await db
    .select(USER_SELECT)
    .from(usersTable)
    .where(inArray(usersTable.id, [...relevantUserIds]))
    .orderBy(usersTable.name);
  res.json(users);
});

router.post("/users", requireConsultant, async (req, res): Promise<void> => {
  const parsed = CreateUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map(i => i.message).join(", ") }); return;
  }

  const { email, name, role, organisationId, flowMode } = parsed.data;

  // Consultants can only create client accounts
  if (req.user!.role !== "actimise_admin" && ADMIN_ROLES.includes(role)) {
    res.status(403).json({ error: "Consultants can only create client accounts (client_owner or client_viewer)" }); return;
  }

  // Use provided password or generate a secure temp one
  const tempPassword = parsed.data.password ? null : generateTempPassword();
  const plainPassword = parsed.data.password ?? tempPassword!;
  const passwordHash = await hashPassword(plainPassword);

  try {
    const [user] = await db.insert(usersTable).values({
      email: email.trim().toLowerCase(),
      name: name.trim(),
      passwordHash,
      role,
      organisationId: organisationId ?? null,
      flowMode: flowMode ?? "self_directed",
    }).returning(USER_SELECT);

    if (!user) {
      console.error("[POST /users] INSERT returned no rows — possible DB issue");
      res.status(500).json({ error: "User creation failed — no row returned" }); return;
    }

    res.status(201).json({
      ...user,
      // Only returned once — admin must share this with the user
      ...(tempPassword ? { tempPassword } : {}),
    });
  } catch (err: any) {
    // Drizzle wraps the underlying pg error — check both err.code and err.cause?.code
    const pgCode = err.code ?? err.cause?.code;
    if (pgCode === "23505") {
      res.status(409).json({ error: "A user with this email already exists" }); return;
    }
    throw err;
  }
});

router.get("/users/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const requestingUser = req.user!;
  const isConsultant = ADMIN_ROLES.includes(requestingUser.role);
  if (!isConsultant && requestingUser.userId !== id) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const [user] = await db.select(USER_SELECT).from(usersTable).where(eq(usersTable.id, id));
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json(user);
});

router.patch("/users/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = PatchUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map(i => i.message).join(", ") }); return;
  }

  const { name, email, role, organisationId, password, flowMode } = parsed.data;

  // Re-fetch the requesting user's role from DB to avoid stale JWT role issues
  const [requestingUser] = await db.select({ role: usersTable.role }).from(usersTable).where(eq(usersTable.id, req.user!.userId));
  const requestingRole = requestingUser?.role ?? req.user!.role;

  const [target] = await db.select({ role: usersTable.role }).from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }

  if (requestingRole !== "actimise_admin") {
    // Consultants cannot edit other admin/consultant accounts
    if (ADMIN_ROLES.includes(target.role)) {
      res.status(403).json({ error: "Consultants cannot edit admin or consultant accounts" }); return;
    }
    // Consultants cannot escalate a user to admin/consultant role
    if (role && ADMIN_ROLES.includes(role)) {
      res.status(403).json({ error: "Consultants cannot assign admin or consultant roles" }); return;
    }
    // Consultants can only edit clients from their own engagements or invitations
    const engagements = await db.select({ id: engagementsTable.id }).from(engagementsTable).where(eq(engagementsTable.leadConsultantId, req.user!.userId));
    const engIds = engagements.map(e => e.id);
    let hasAccess = false;
    if (engIds.length > 0) {
      const [accessRow] = await db.select({ userId: engagementAccessTable.userId }).from(engagementAccessTable).where(and(inArray(engagementAccessTable.engagementId, engIds), eq(engagementAccessTable.userId, id)));
      if (accessRow) hasAccess = true;
    }
    if (!hasAccess) {
      const [targetUser] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, id));
      if (targetUser) {
        const [inviteMatch] = await db.select({ id: invitationsTable.id }).from(invitationsTable).where(and(eq(invitationsTable.invitedByUserId, req.user!.userId), eq(invitationsTable.email, targetUser.email)));
        if (inviteMatch) hasAccess = true;
      }
    }
    if (!hasAccess) {
      res.status(403).json({ error: "You can only edit clients assigned to your engagements" }); return;
    }
  }

  // Build updates using explicit column references so Drizzle maps correctly
  const setClauses: Parameters<typeof db.update>[0] extends never ? never : any = {};
  if (name !== undefined) setClauses[usersTable.name.name] = name.trim();
  if (email !== undefined) setClauses[usersTable.email.name] = email.trim().toLowerCase();
  if (role !== undefined) setClauses[usersTable.role.name] = role;
  if (organisationId !== undefined) setClauses[usersTable.organisationId.name] = organisationId;
  if (password !== undefined) {
    // Use raw SQL to update password_hash directly — avoids Drizzle camelCase mapping issue
    await db.execute(
      sql`UPDATE users SET password_hash = ${await hashPassword(password)}, updated_at = now() WHERE id = ${id}`
    );
  }

  try {
    if (Object.keys(setClauses).length > 0 || flowMode !== undefined) {
      const fieldUpdates: Record<string, any> = {};
      if (name !== undefined) fieldUpdates.name = name.trim();
      if (email !== undefined) fieldUpdates.email = email.trim().toLowerCase();
      if (role !== undefined) fieldUpdates.role = role;
      if (organisationId !== undefined) fieldUpdates.organisationId = organisationId;
      if (flowMode !== undefined) fieldUpdates.flowMode = flowMode;
      await db.update(usersTable).set(fieldUpdates).where(eq(usersTable.id, id));
    }
  } catch (err: any) {
    const pgCode = err.code ?? err.cause?.code;
    if (pgCode === "23505") {
      res.status(409).json({ error: "A user with this email already exists" }); return;
    }
    throw err;
  }

  const [user] = await db.select(USER_SELECT).from(usersTable).where(eq(usersTable.id, id));
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json(user);
});

// Allow users to change their own password (authenticated)
router.post("/users/change-password", requireAuth, async (req, res): Promise<void> => {
  const parsed = z.object({
    currentPassword: z.string(),
    newPassword: z.string().min(8),
  }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid request" }); return; }

  const userId = (req as any).user!.userId;
  const [dbUser] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!dbUser) { res.status(404).json({ error: "User not found" }); return; }

  const { comparePassword } = await import("../lib/auth");
  const valid = await comparePassword(parsed.data.currentPassword, dbUser.passwordHash);
  if (!valid) { res.status(401).json({ error: "Current password is incorrect" }); return; }

  await db.execute(
    sql`UPDATE users SET password_hash = ${await hashPassword(parsed.data.newPassword)} WHERE id = ${userId}`
  );
  res.json({ success: true });
});

router.patch("/users/me/profile", requireAuth, async (req, res): Promise<void> => {
  const parsed = z.object({
    name: z.string().min(1).max(100).trim().optional(),
    jobTitle: z.string().max(100).trim().optional(),
  }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid request" }); return; }

  const setFields: Partial<typeof usersTable.$inferInsert> = {};
  if (parsed.data.name !== undefined) setFields.name = parsed.data.name;
  if (parsed.data.jobTitle !== undefined) setFields.jobTitle = parsed.data.jobTitle;
  if (Object.keys(setFields).length === 0) { res.status(400).json({ error: "Nothing to update" }); return; }

  await db.update(usersTable).set(setFields).where(eq(usersTable.id, req.user!.userId));

  const [updated] = await db.select().from(usersTable).where(eq(usersTable.id, req.user!.userId));
  res.json({ id: updated.id, email: updated.email, name: updated.name, role: updated.role, jobTitle: updated.jobTitle, organisationId: updated.organisationId, onboarded: updated.onboarded });
});

router.patch("/users/me/onboard", requireAuth, async (req, res): Promise<void> => {
  await db.update(usersTable).set({ onboarded: true } as any).where(eq(usersTable.id, req.user!.userId));
  res.json({ ok: true });
});

router.delete("/users/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);

  // Re-fetch role from DB — JWT may be stale if role was updated after the token was issued
  const [requestingUser] = await db.select({ role: usersTable.role }).from(usersTable).where(eq(usersTable.id, req.user!.userId));
  const requestingRole = requestingUser?.role ?? req.user!.role;

  if (requestingRole !== "actimise_admin") {
    res.status(403).json({ error: "Only admins can delete users" }); return;
  }
  if (req.user!.userId === id) {
    res.status(400).json({ error: "You cannot delete your own account" }); return;
  }

  // Nullify nullable FK references so the user row can be deleted
  await db.update(engagementsTable).set({ leadConsultantId: null }).where(eq(engagementsTable.leadConsultantId, id));
  await db.update(engagementsTable).set({ deliveryModeChangedBy: null }).where(eq(engagementsTable.deliveryModeChangedBy, id));
  await db.update(engagementsTable).set({ phaseReviewRequestedBy: null }).where(eq(engagementsTable.phaseReviewRequestedBy, id));
  await db.update(invitationsTable).set({ invitedByUserId: null }).where(eq(invitationsTable.invitedByUserId, id));
  await db.update(accessRequestsTable).set({ reviewedByUserId: null }).where(eq(accessRequestsTable.reviewedByUserId, id));
  await db.update(engagementRequestsTable).set({ reviewedBy: null }).where(eq(engagementRequestsTable.reviewedBy, id));
  await db.update(usageEventsTable).set({ userId: null }).where(eq(usageEventsTable.userId, id));

  // Delete rows that have NOT NULL FK references to this user
  await db.delete(consultantAnnotationsTable).where(eq(consultantAnnotationsTable.userId, id));
  await db.delete(engagementAccessTable).where(eq(engagementAccessTable.userId, id));
  await db.delete(engagementActivityTable).where(eq(engagementActivityTable.userId, id));
  await db.delete(disclaimerSignaturesTable).where(eq(disclaimerSignaturesTable.userId, id));
  await db.delete(engagementRequestsTable).where(eq(engagementRequestsTable.clientUserId, id));
  await db.delete(phaseFeedbackTable).where(eq(phaseFeedbackTable.userId, id));
  await db.delete(clientIssuesTable).where(eq(clientIssuesTable.raisedByUserId, id));
  await db.delete(timeEntriesTable).where(eq(timeEntriesTable.userId, id));
  await db.delete(stalenessNudgesTable).where(eq(stalenessNudgesTable.userId, id));
  await db.delete(consultantCapacityTable).where(eq(consultantCapacityTable.userId, id));

  await db.delete(usersTable).where(eq(usersTable.id, id));
  res.json({ success: true });
});

export default router;
