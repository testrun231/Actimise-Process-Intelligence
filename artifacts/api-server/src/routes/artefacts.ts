import { Router } from "express";
import { db } from "@workspace/db";
import {
  artefactReleasesTable,
  engagementsTable,
  recommendationsTable,
  techRecommendationsTable,
  analysisResultsTable,
  rootCausesTable,
  sopDocumentsTable,
  trainingMaterialsTable,
  governanceModelTable,
  marketIntelligenceTable,
  usersTable,
} from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireAuth, requireConsultant, requireEngagementAccess } from "../lib/auth";
import { getDefaultArtefactPolicy } from "../lib/release-policy";
import { logActivity } from "../lib/activity";
import { z } from "zod";

const router = Router();
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

// ── Helpers ───────────────────────────────────────────────────────────────────

function releaseKey(type: string, id: number) {
  return `${type}:${id}`;
}

async function getOrCreateRelease(
  engagementId: number,
  artefactType: string,
  artefactId: number,
  isDraft: boolean | null | undefined,
) {
  const [existing] = await db
    .select()
    .from(artefactReleasesTable)
    .where(
      and(
        eq(artefactReleasesTable.engagementId, engagementId),
        eq(artefactReleasesTable.artefactType, artefactType),
        eq(artefactReleasesTable.artefactId, artefactId),
      ),
    );
  if (existing) return existing;

  // Create with defaults derived from policy + legacy isDraft
  const policy = getDefaultArtefactPolicy(artefactType);
  const isLegacyPublished = isDraft === false;
  const [created] = await db
    .insert(artefactReleasesTable)
    .values({
      engagementId,
      artefactType,
      artefactId,
      status: isLegacyPublished ? "released" : "draft",
      visibility: isLegacyPublished ? "client" : "internal",
      requiresReview: policy.requiresReview,
      autoReleaseEligible: policy.autoReleaseEligible,
    })
    .returning();
  return created;
}

// ── GET /api/engagements/:engId/artefacts ─────────────────────────────────────
// Returns all artefacts for an engagement with their release state.
// Consultant / admin only.
router.get("/engagements/:engId/artefacts", requireConsultant, async (req, res): Promise<void> => {
  try {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [eng] = await db
    .select({
      id: engagementsTable.id,
      deliveryMode: engagementsTable.deliveryMode,
      autoReleaseEnabled: engagementsTable.autoReleaseEnabled,
      deliveryModeChangedAt: engagementsTable.deliveryModeChangedAt,
      deliveryModePreviousValue: engagementsTable.deliveryModePreviousValue,
      deliveryModeChangedBy: engagementsTable.deliveryModeChangedBy,
    })
    .from(engagementsTable)
    .where(eq(engagementsTable.id, engId));

  if (!eng) { res.status(404).json({ error: "Engagement not found" }); return; }

  const [releases, recs, techRecs, [analysis], rootCauses, sopDocs, trainingMats, [governance], [mi]] = await Promise.all([
    db.select().from(artefactReleasesTable).where(eq(artefactReleasesTable.engagementId, engId)),
    db.select({ id: recommendationsTable.id, title: recommendationsTable.title, isDraft: recommendationsTable.isDraft })
      .from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    db.select({ id: techRecommendationsTable.id, productName: techRecommendationsTable.productName, isDraft: techRecommendationsTable.isDraft })
      .from(techRecommendationsTable).where(eq(techRecommendationsTable.engagementId, engId)),
    db.select({ id: analysisResultsTable.id, isDraft: analysisResultsTable.isDraft })
      .from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
    db.select({ id: rootCausesTable.id, title: rootCausesTable.title })
      .from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
    db.select({ id: sopDocumentsTable.id, processName: sopDocumentsTable.processName, isDraft: sopDocumentsTable.isDraft })
      .from(sopDocumentsTable).where(eq(sopDocumentsTable.engagementId, engId)),
    db.select({ id: trainingMaterialsTable.id, isDraft: trainingMaterialsTable.isDraft })
      .from(trainingMaterialsTable).where(eq(trainingMaterialsTable.engagementId, engId)),
    db.select({ id: governanceModelTable.id, isDraft: governanceModelTable.isDraft })
      .from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId)),
    db.select({ id: marketIntelligenceTable.id, isDraft: marketIntelligenceTable.isDraft })
      .from(marketIntelligenceTable).where(eq(marketIntelligenceTable.engagementId, engId)),
  ]);

  // Fetch changed-by user name if present
  let modeChangedByName: string | null = null;
  if (eng.deliveryModeChangedBy) {
    const [changer] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, eng.deliveryModeChangedBy));
    modeChangedByName = changer?.name ?? null;
  }

  const releaseMap = new Map(releases.map(r => [releaseKey(r.artefactType, r.artefactId), r]));

  function buildItem(type: string, id: number, label: string, isDraft: boolean | null | undefined) {
    const release = releaseMap.get(releaseKey(type, id)) ?? null;
    const policy = getDefaultArtefactPolicy(type);
    const effectiveStatus = release?.status ?? (isDraft === false ? "released" : "draft");
    const effectiveVisibility = release?.visibility ?? (isDraft === false ? "client" : "internal");
    return {
      type,
      id,
      label,
      isDraft: isDraft ?? null,
      release: release ?? null,
      effectiveStatus,
      effectiveVisibility,
      requiresReview: release?.requiresReview ?? policy.requiresReview,
      autoReleaseEligible: release?.autoReleaseEligible ?? policy.autoReleaseEligible,
    };
  }

  const artefacts = [
    ...(analysis ? [buildItem("analysis", analysis.id, "Diagnosis Report", analysis.isDraft)] : []),
    ...rootCauses.map(rc => buildItem("root_cause", rc.id, `Root Cause: ${rc.title}`, null)),
    ...recs.map(r => buildItem("recommendation", r.id, `Recommendation: ${r.title}`, r.isDraft)),
    ...techRecs.map(r => buildItem("tech_recommendation", r.id, `Tech: ${r.productName}`, r.isDraft)),
    ...(mi ? [buildItem("market_intelligence", mi.id, "Market Intelligence", mi.isDraft)] : []),
    ...sopDocs.map(d => buildItem("sop_document", d.id, `SOP: ${d.processName}`, d.isDraft)),
    ...trainingMats.map(t => buildItem("training_material", t.id, "Training Material", t.isDraft)),
    ...(governance ? [buildItem("governance", governance.id, "Governance Model", governance.isDraft)] : []),
  ];

  const summary = {
    total: artefacts.length,
    draft: artefacts.filter(a => a.effectiveStatus === "draft").length,
    reviewed: artefacts.filter(a => a.effectiveStatus === "reviewed").length,
    released: artefacts.filter(a => a.effectiveStatus === "released").length,
    clientVisible: artefacts.filter(a => a.effectiveVisibility === "client").length,
    pendingReview: artefacts.filter(a => a.effectiveStatus === "draft" && a.requiresReview).length,
  };

  res.json({
    engagementId: engId,
    deliveryMode: eng.deliveryMode,
    autoReleaseEnabled: eng.autoReleaseEnabled,
    deliveryModeChangedAt: eng.deliveryModeChangedAt,
    deliveryModePreviousValue: eng.deliveryModePreviousValue,
    modeChangedByName,
    artefacts,
    summary,
  });
  } catch (err: unknown) {
    console.error("[artefacts GET] Error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/engagements/:engId/artefacts/review ─────────────────────────────
router.post("/engagements/:engId/artefacts/review", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const body = z.object({ artefactType: z.string(), artefactId: z.number() }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  const { artefactType, artefactId } = body.data;
  const user = req.user!;

  await db
    .insert(artefactReleasesTable)
    .values({
      engagementId: engId,
      artefactType,
      artefactId,
      status: "reviewed",
      visibility: "internal",
      ...getDefaultArtefactPolicy(artefactType),
      reviewedAt: new Date(),
      reviewedBy: user.userId,
    })
    .onConflictDoUpdate({
      target: [artefactReleasesTable.engagementId, artefactReleasesTable.artefactType, artefactReleasesTable.artefactId],
      set: {
        status: "reviewed",
        reviewedAt: new Date(),
        reviewedBy: user.userId,
        updatedAt: new Date(),
      },
    });

  await logActivity({ engagementId: engId, userId: user.userId, userName: user.name ?? "Consultant",
    action: "artefact_reviewed", detail: `Marked ${artefactType.replace(/_/g, " ")} #${artefactId} as reviewed` });

  const [updated] = await db
    .select()
    .from(artefactReleasesTable)
    .where(and(
      eq(artefactReleasesTable.engagementId, engId),
      eq(artefactReleasesTable.artefactType, artefactType),
      eq(artefactReleasesTable.artefactId, artefactId),
    ));
  res.json(updated);
});

// ── POST /api/engagements/:engId/artefacts/release ────────────────────────────
router.post("/engagements/:engId/artefacts/release", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const body = z.object({ artefactType: z.string(), artefactId: z.number() }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  const { artefactType, artefactId } = body.data;
  const user = req.user!;

  await db
    .insert(artefactReleasesTable)
    .values({
      engagementId: engId,
      artefactType,
      artefactId,
      status: "released",
      visibility: "client",
      ...getDefaultArtefactPolicy(artefactType),
      releasedAt: new Date(),
      releasedBy: user.userId,
      revokedAt: null,
      revokedBy: null,
    })
    .onConflictDoUpdate({
      target: [artefactReleasesTable.engagementId, artefactReleasesTable.artefactType, artefactReleasesTable.artefactId],
      set: {
        status: "released",
        visibility: "client",
        releasedAt: new Date(),
        releasedBy: user.userId,
        revokedAt: null,
        revokedBy: null,
        updatedAt: new Date(),
      },
    });

  await logActivity({ engagementId: engId, userId: user.userId, userName: user.name ?? "Consultant",
    action: "artefact_released", detail: `Released ${artefactType.replace(/_/g, " ")} #${artefactId} to client portal` });

  const [updated] = await db
    .select()
    .from(artefactReleasesTable)
    .where(and(
      eq(artefactReleasesTable.engagementId, engId),
      eq(artefactReleasesTable.artefactType, artefactType),
      eq(artefactReleasesTable.artefactId, artefactId),
    ));
  res.json(updated);
});

// ── POST /api/engagements/:engId/artefacts/revoke ─────────────────────────────
router.post("/engagements/:engId/artefacts/revoke", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const body = z.object({ artefactType: z.string(), artefactId: z.number() }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  const { artefactType, artefactId } = body.data;
  const user = req.user!;

  await db
    .insert(artefactReleasesTable)
    .values({
      engagementId: engId,
      artefactType,
      artefactId,
      status: "reviewed",
      visibility: "internal",
      ...getDefaultArtefactPolicy(artefactType),
      revokedAt: new Date(),
      revokedBy: user.userId,
    })
    .onConflictDoUpdate({
      target: [artefactReleasesTable.engagementId, artefactReleasesTable.artefactType, artefactReleasesTable.artefactId],
      set: {
        status: "reviewed",
        visibility: "internal",
        revokedAt: new Date(),
        revokedBy: user.userId,
        updatedAt: new Date(),
      },
    });

  await logActivity({ engagementId: engId, userId: user.userId, userName: user.name ?? "Consultant",
    action: "artefact_revoked", detail: `Revoked client visibility for ${artefactType.replace(/_/g, " ")} #${artefactId}` });

  const [updated] = await db
    .select()
    .from(artefactReleasesTable)
    .where(and(
      eq(artefactReleasesTable.engagementId, engId),
      eq(artefactReleasesTable.artefactType, artefactType),
      eq(artefactReleasesTable.artefactId, artefactId),
    ));
  res.json(updated);
});

// ── PATCH /api/engagements/:engId/artefacts/:type/:artefactId ─────────────────
// Update release policy for a specific artefact
router.patch("/engagements/:engId/artefacts/:type/:artefactId", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const artefactType = req.params.type;
  const artefactId = parseInt(req.params.artefactId, 10);

  const body = z.object({
    requiresReview: z.boolean().optional(),
    autoReleaseEligible: z.boolean().optional(),
    overrideAutoRelease: z.boolean().optional(),
    notes: z.string().nullable().optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  const user = req.user!;

  await db
    .insert(artefactReleasesTable)
    .values({
      engagementId: engId,
      artefactType,
      artefactId,
      ...getDefaultArtefactPolicy(artefactType),
      ...body.data,
    })
    .onConflictDoUpdate({
      target: [artefactReleasesTable.engagementId, artefactReleasesTable.artefactType, artefactReleasesTable.artefactId],
      set: { ...body.data, updatedAt: new Date() },
    });

  await logActivity({ engagementId: engId, userId: user.userId, userName: user.name ?? "Consultant",
    action: "artefact_policy_updated", detail: `Updated policy for ${artefactType} #${artefactId}` });

  const [updated] = await db
    .select()
    .from(artefactReleasesTable)
    .where(and(
      eq(artefactReleasesTable.engagementId, engId),
      eq(artefactReleasesTable.artefactType, artefactType),
      eq(artefactReleasesTable.artefactId, artefactId),
    ));
  res.json(updated);
});

export default router;
