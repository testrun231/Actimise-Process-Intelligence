import { Router } from "express";
import { db } from "@workspace/db";
import { usersTable, organisationsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireConsultant, requireAuth, hashPassword } from "../lib/auth";

const router = Router();

const USER_SELECT = {
  id: usersTable.id,
  email: usersTable.email,
  name: usersTable.name,
  role: usersTable.role,
  organisationId: usersTable.organisationId,
  createdAt: usersTable.createdAt,
};

router.get("/users", requireConsultant, async (_req, res): Promise<void> => {
  const users = await db.select(USER_SELECT).from(usersTable).orderBy(usersTable.name);
  res.json(users);
});

router.post("/users", requireConsultant, async (req, res): Promise<void> => {
  const { email, name, role, password, organisationId } = req.body;
  if (!email || !name || !password) {
    res.status(400).json({ error: "email, name and password are required" }); return;
  }
  const passwordHash = await hashPassword(password);
  try {
    const [user] = await db.insert(usersTable).values({
      email: email.trim().toLowerCase(),
      name: name.trim(),
      passwordHash,
      role: role ?? "actimise_consultant",
      organisationId: organisationId ? parseInt(organisationId, 10) : null,
    }).returning(USER_SELECT);
    res.status(201).json(user);
  } catch (err: any) {
    if (err.code === "23505") {
      res.status(409).json({ error: "A user with this email already exists" }); return;
    }
    throw err;
  }
});

router.get("/users/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [user] = await db.select(USER_SELECT).from(usersTable).where(eq(usersTable.id, id));
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json(user);
});

router.patch("/users/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { name, email, role, organisationId, password } = req.body;
  const updates: Record<string, unknown> = {};
  if (name) updates.name = name.trim();
  if (email) updates.email = email.trim().toLowerCase();
  if (role) updates.role = role;
  if (organisationId !== undefined) updates.organisationId = organisationId ? parseInt(organisationId, 10) : null;
  if (password) updates.passwordHash = await hashPassword(password);
  const [user] = await db.update(usersTable).set(updates).where(eq(usersTable.id, id)).returning(USER_SELECT);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json(user);
});

router.delete("/users/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const callerRole = (req as any).user?.role;
  if (callerRole !== "actimise_admin") {
    res.status(403).json({ error: "Only admins can delete users" }); return;
  }
  await db.delete(usersTable).where(eq(usersTable.id, id));
  res.json({ success: true });
});

export default router;
