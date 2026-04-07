import { Router } from "express";
import { db } from "@workspace/db";
import { invitationsTable, usersTable, engagementAccessTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireConsultant, requireAuth, hashPassword } from "../lib/auth";
import { CreateInvitationBody } from "@workspace/api-zod";
import crypto from "crypto";

const router = Router();

router.post("/invitations", requireConsultant, async (req, res): Promise<void> => {
  const parsed = CreateInvitationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const [inv] = await db.insert(invitationsTable).values({ ...parsed.data, token, expiresAt }).returning();
  res.status(201).json({ ...inv, inviteUrl: `/portal/accept-invite?token=${token}` });
});

router.get("/invitations/:token", async (req, res): Promise<void> => {
  const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
  const [inv] = await db.select().from(invitationsTable).where(eq(invitationsTable.token, token));
  if (!inv) { res.status(404).json({ error: "Invitation not found" }); return; }
  if (inv.status !== "pending") { res.status(400).json({ error: "Invitation already used" }); return; }
  if (inv.expiresAt < new Date()) { res.status(400).json({ error: "Invitation expired" }); return; }
  res.json(inv);
});

router.post("/invitations/:token/accept", async (req, res): Promise<void> => {
  const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
  const [inv] = await db.select().from(invitationsTable).where(eq(invitationsTable.token, token));
  if (!inv) { res.status(404).json({ error: "Invitation not found" }); return; }
  if (inv.status !== "pending") { res.status(400).json({ error: "Invitation already used" }); return; }
  if (inv.expiresAt < new Date()) { res.status(400).json({ error: "Invitation expired" }); return; }

  const { name, password } = req.body as { name: string; password: string };
  if (!name || !password) { res.status(400).json({ error: "Name and password are required" }); return; }

  const passwordHash = await hashPassword(password);
  const [user] = await db.insert(usersTable).values({
    email: inv.email,
    name,
    passwordHash,
    role: inv.role,
  }).returning({
    id: usersTable.id,
    email: usersTable.email,
    name: usersTable.name,
    role: usersTable.role,
    organisationId: usersTable.organisationId,
    createdAt: usersTable.createdAt,
  });

  // Auto-link user to engagement if invitation references one
  if (inv.engagementId) {
    await db.insert(engagementAccessTable).values({
      engagementId: inv.engagementId,
      userId: user.id,
      role: "client",
    }).onConflictDoNothing();
  }

  await db.update(invitationsTable).set({ status: "accepted" }).where(eq(invitationsTable.token, token));

  res.json({ user, engagementId: inv.engagementId });
});

// Resend / list invitations — consultants can also get a raw list
router.get("/invitations", requireConsultant, async (req, res): Promise<void> => {
  const invites = await db.select().from(invitationsTable);
  res.json(invites);
});

export default router;
