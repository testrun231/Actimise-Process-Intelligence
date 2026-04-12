import { Router } from "express";
import { db } from "@workspace/db";
import { usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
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

router.get("/users", requireConsultant, async (_req, res): Promise<void> => {
  const users = await db.select(USER_SELECT).from(usersTable).orderBy(usersTable.name);
  res.json(users);
});

router.post("/users", requireConsultant, async (req, res): Promise<void> => {
  const parsed = CreateUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map(i => i.message).join(", ") }); return;
  }

  const { email, name, role, organisationId, flowMode } = parsed.data;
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

    res.status(201).json({
      ...user,
      // Only returned once — admin must share this with the user
      ...(tempPassword ? { tempPassword } : {}),
    });
  } catch (err: any) {
    if (err.code === "23505") {
      res.status(409).json({ error: "A user with this email already exists" }); return;
    }
    throw err;
  }
});

router.get("/users/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const requestingUser = req.user!;
  const isConsultant = ["actimise_admin", "actimise_consultant"].includes(requestingUser.role);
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

  if (Object.keys(setClauses).length > 0 || flowMode !== undefined) {
    // Build SET clause from explicit column names
    const fieldUpdates: Record<string, any> = {};
    if (name !== undefined) fieldUpdates.name = name.trim();
    if (email !== undefined) fieldUpdates.email = email.trim().toLowerCase();
    if (role !== undefined) fieldUpdates.role = role;
    if (organisationId !== undefined) fieldUpdates.organisationId = organisationId;
    if (flowMode !== undefined) fieldUpdates.flowMode = flowMode;
    await db.update(usersTable).set(fieldUpdates).where(eq(usersTable.id, id));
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

router.delete("/users/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  if ((req as any).user?.role !== "actimise_admin") {
    res.status(403).json({ error: "Only admins can delete users" }); return;
  }
  if ((req as any).user?.userId === id) {
    res.status(400).json({ error: "You cannot delete your own account" }); return;
  }
  await db.delete(usersTable).where(eq(usersTable.id, id));
  res.json({ success: true });
});

export default router;
