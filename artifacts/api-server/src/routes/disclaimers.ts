import { Router } from "express";
import { db } from "@workspace/db";
import { disclaimerSignaturesTable, engagementsTable, usersTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { requireAuth, requireConsultant } from "../lib/auth";
import { z } from "zod";

const router = Router();

const SignBody = z.object({
  engagementId: z.number().optional().nullable(),
  signerName: z.string().min(2, "Please enter your full name"),
  disclaimerVersion: z.string().default("1.0"),
});

// POST /disclaimers — sign the disclaimer (called before or at engagement creation)
router.post("/disclaimers", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;
  const body = SignBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.errors[0]?.message ?? "Invalid request" });
    return;
  }

  const { engagementId, signerName, disclaimerVersion } = body.data;
  const ipAddress = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ?? req.socket?.remoteAddress ?? null;
  const userAgent = req.headers["user-agent"] ?? null;

  const [sig] = await db.insert(disclaimerSignaturesTable).values({
    engagementId: engagementId ?? null,
    userId: user.userId,
    signerName: signerName.trim(),
    signerEmail: user.email,
    signerRole: user.role,
    disclaimerVersion,
    ipAddress,
    userAgent,
  }).returning();

  res.status(201).json(sig);
});

// PATCH /disclaimers/:sigId/link — attach engagement ID to a pre-signed disclaimer
router.patch("/disclaimers/:sigId/link", requireAuth, async (req, res): Promise<void> => {
  const sigId = parseInt(req.params.sigId, 10);
  const body = z.object({ engagementId: z.number() }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "engagementId required" }); return; }

  await db.update(disclaimerSignaturesTable)
    .set({ engagementId: body.data.engagementId })
    .where(eq(disclaimerSignaturesTable.id, sigId));

  res.json({ ok: true });
});

// GET /disclaimers — list all signed disclaimers (admin/consultant only)
router.get("/disclaimers", requireConsultant, async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      id: disclaimerSignaturesTable.id,
      engagementId: disclaimerSignaturesTable.engagementId,
      engagementTitle: engagementsTable.title,
      userId: disclaimerSignaturesTable.userId,
      userName: usersTable.name,
      signerName: disclaimerSignaturesTable.signerName,
      signerEmail: disclaimerSignaturesTable.signerEmail,
      signerRole: disclaimerSignaturesTable.signerRole,
      disclaimerVersion: disclaimerSignaturesTable.disclaimerVersion,
      ipAddress: disclaimerSignaturesTable.ipAddress,
      signedAt: disclaimerSignaturesTable.signedAt,
    })
    .from(disclaimerSignaturesTable)
    .leftJoin(engagementsTable, eq(disclaimerSignaturesTable.engagementId, engagementsTable.id))
    .leftJoin(usersTable, eq(disclaimerSignaturesTable.userId, usersTable.id))
    .orderBy(desc(disclaimerSignaturesTable.signedAt));

  res.json(rows);
});

// GET /disclaimers/engagement/:engId — get disclaimers for a specific engagement
router.get("/disclaimers/engagement/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId, 10);
  const rows = await db
    .select()
    .from(disclaimerSignaturesTable)
    .where(eq(disclaimerSignaturesTable.engagementId, engId))
    .orderBy(desc(disclaimerSignaturesTable.signedAt));

  res.json(rows);
});

export default router;
