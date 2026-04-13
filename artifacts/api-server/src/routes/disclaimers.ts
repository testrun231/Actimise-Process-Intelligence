import { Router } from "express";
import { db } from "@workspace/db";
import { disclaimerSignaturesTable, engagementsTable, usersTable } from "@workspace/db";
import { eq, desc, and } from "drizzle-orm";
import { requireAuth, requireConsultant } from "../lib/auth";
import { z } from "zod";

const router = Router();

const SignBody = z.object({
  engagementId: z.number().optional().nullable(),
  signerName: z.string().min(2, "Please enter your full name"),
  disclaimerVersion: z.string().default("1.0"),
  disclaimerType: z.enum(["engagement", "automation"]).default("engagement"),
});

// POST /disclaimers — sign the disclaimer (called before or at engagement creation)
router.post("/disclaimers", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;
  const body = SignBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.errors[0]?.message ?? "Invalid request" });
    return;
  }

  const { engagementId, signerName, disclaimerVersion, disclaimerType } = body.data;
  const ipAddress = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ?? req.socket?.remoteAddress ?? null;
  const userAgent = req.headers["user-agent"] ?? null;

  const [sig] = await db.insert(disclaimerSignaturesTable).values({
    engagementId: engagementId ?? null,
    userId: user.userId,
    signerName: signerName.trim(),
    signerEmail: user.email,
    signerRole: user.role,
    disclaimerVersion,
    disclaimerType,
    ipAddress,
    userAgent,
  }).returning();

  res.status(201).json(sig);
});

// PATCH /disclaimers/:sigId/link — attach engagement ID to a pre-signed disclaimer
router.patch("/disclaimers/:sigId/link", requireAuth, async (req, res): Promise<void> => {
  const sigId = parseInt(req.params.sigId as string, 10);
  const body = z.object({ engagementId: z.number() }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "engagementId required" }); return; }

  // Verify this disclaimer belongs to the requesting user
  const [sig] = await db.select({ userId: disclaimerSignaturesTable.userId })
    .from(disclaimerSignaturesTable)
    .where(eq(disclaimerSignaturesTable.id, sigId));
  if (!sig) { res.status(404).json({ error: "Not found" }); return; }
  if (sig.userId !== req.user!.userId) { res.status(403).json({ error: "Forbidden" }); return; }

  await db.update(disclaimerSignaturesTable)
    .set({ engagementId: body.data.engagementId })
    .where(eq(disclaimerSignaturesTable.id, sigId));

  res.json({ ok: true });
});

// GET /disclaimers — list signed disclaimers (scoped to consultant's engagements)
router.get("/disclaimers", requireConsultant, async (req, res): Promise<void> => {
  const user = req.user!;

  let query = db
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
      disclaimerType: disclaimerSignaturesTable.disclaimerType,
      ipAddress: disclaimerSignaturesTable.ipAddress,
      signedAt: disclaimerSignaturesTable.signedAt,
    })
    .from(disclaimerSignaturesTable)
    .leftJoin(engagementsTable, eq(disclaimerSignaturesTable.engagementId, engagementsTable.id))
    .leftJoin(usersTable, eq(disclaimerSignaturesTable.userId, usersTable.id))
    .$dynamic();

  if (user.role !== "actimise_admin") {
    // Consultants see only disclaimers for their own engagements
    const engagements = await db
      .select({ id: engagementsTable.id })
      .from(engagementsTable)
      .where(eq(engagementsTable.leadConsultantId, user.userId));
    const engIds = engagements.map(e => e.id);
    if (engIds.length === 0) { res.json([]); return; }
    const { inArray } = await import("drizzle-orm");
    query = query.where(inArray(disclaimerSignaturesTable.engagementId, engIds));
  }

  const rows = await query.orderBy(desc(disclaimerSignaturesTable.signedAt));
  res.json(rows);
});

// GET /disclaimers/engagement/:engId — get all disclaimers for an engagement (consultant only)
router.get("/disclaimers/engagement/:engId", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  const rows = await db
    .select({
      id: disclaimerSignaturesTable.id,
      engagementId: disclaimerSignaturesTable.engagementId,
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
    .leftJoin(usersTable, eq(disclaimerSignaturesTable.userId, usersTable.id))
    .where(eq(disclaimerSignaturesTable.engagementId, engId))
    .orderBy(desc(disclaimerSignaturesTable.signedAt));

  res.json(rows);
});

// GET /disclaimers/check/:engId — check if the current user has signed for this engagement
// Optional query param: ?type=engagement|automation (defaults to "engagement")
router.get("/disclaimers/check/:engId", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;
  const engId = parseInt(req.params.engId as string, 10);
  const type = (req.query.type as string) || "engagement";

  const userSig = await db
    .select({ id: disclaimerSignaturesTable.id, signedAt: disclaimerSignaturesTable.signedAt })
    .from(disclaimerSignaturesTable)
    .where(and(
      eq(disclaimerSignaturesTable.engagementId, engId),
      eq(disclaimerSignaturesTable.userId, user.userId),
      eq(disclaimerSignaturesTable.disclaimerType, type),
    ))
    .limit(1);

  res.json({ signed: userSig.length > 0, signedAt: userSig[0]?.signedAt ?? null });
});

export default router;
