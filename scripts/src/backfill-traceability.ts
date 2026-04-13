/**
 * Idempotent backfill script for traceability fields.
 *
 * Run once (or repeatedly safely):
 *   pnpm --filter @workspace/scripts run tsx src/backfill-traceability.ts
 *
 * What it does:
 * 1. Recommendations — inherits `expectedKpiEffect` and `linkedEvidenceIds` from
 *    the linked root cause when those fields are null on the recommendation.
 * 2. SOP entries — derives `linkedRecommendationIds`, `linkedRootCauseIds`,
 *    `traceabilityNote`, and `traceabilityStatus` using affectedSteps matching
 *    when the SOP entry has no existing linkage.
 * 3. ROI summaries — populates `linkedRecommendationIds` and `attributionType`
 *    when those fields are null.
 */
import { db } from "@workspace/db";
import {
  recommendationsTable, rootCausesTable, sopEntriesTable,
  postImplReviewsTable, roiSummaryTable,
} from "@workspace/db";
import { eq, isNull, and, inArray } from "drizzle-orm";

async function main() {
  console.log("[backfill-traceability] Starting…");

  // ── 1. Recommendations: inherit kpiEffect + evidenceIds from root cause ──────
  const recsNeedingKpi = await db
    .select()
    .from(recommendationsTable)
    .where(isNull(recommendationsTable.expectedKpiEffect));

  let recUpdated = 0;
  for (const rec of recsNeedingKpi) {
    if (!(rec as any).linkedRootCauseId) continue;
    const [rc] = await db
      .select()
      .from(rootCausesTable)
      .where(eq(rootCausesTable.id, (rec as any).linkedRootCauseId!));
    if (!rc) continue;
    const updates: Record<string, unknown> = {};
    if ((rec as any).expectedKpiEffect === null && (rc as any).expectedKpiEffect) {
      updates.expectedKpiEffect = (rc as any).expectedKpiEffect;
    }
    if ((rec as any).linkedEvidenceIds === null && (rc as any).linkedEvidenceIds) {
      updates.linkedEvidenceIds = (rc as any).linkedEvidenceIds;
    }
    if (Object.keys(updates).length > 0) {
      await db.update(recommendationsTable).set(updates as any).where(eq(recommendationsTable.id, rec.id));
      recUpdated++;
    }
  }
  console.log(`[backfill-traceability] Recommendations updated: ${recUpdated}`);

  // ── 2. SOP entries: derive linkage from affectedSteps ────────────────────────
  const sopEntries = await db
    .select()
    .from(sopEntriesTable)
    .where(isNull((sopEntriesTable as any).linkedRecommendationIds));

  // Gather all engagements represented in these SOPs
  const engIds = [...new Set(sopEntries.map(s => s.engagementId).filter(Boolean))] as number[];

  let sopUpdated = 0;
  for (const engId of engIds) {
    const engSops = sopEntries.filter(s => s.engagementId === engId);
    const recs = await db
      .select()
      .from(recommendationsTable)
      .where(eq(recommendationsTable.engagementId, engId));

    for (const sop of engSops) {
      const sopName = ((sop as any).stepName ?? "").toLowerCase();
      if (!sopName) continue;

      const matchedRecs = recs.filter(rec => {
        const affected = ((rec as any).affectedSteps ?? "").toLowerCase();
        return affected.includes(sopName.split(" ").slice(0, 3).join(" "));
      });

      const linkedRecIds = matchedRecs.map(r => (r as any).id).filter(Boolean) as number[];
      const linkedRcIds = [
        ...new Set(matchedRecs.map(r => (r as any).linkedRootCauseId).filter(Boolean))
      ] as number[];

      if (linkedRecIds.length === 0) continue; // nothing to infer — skip to avoid noise

      const traceabilityStatus: "full" | "partial" | "none" =
        linkedRecIds.length > 0 && linkedRcIds.length > 0 ? "full"
        : linkedRecIds.length > 0 ? "partial"
        : "none";

      const traceabilityNote =
        traceabilityStatus === "full"
          ? `Backfilled: Operationalises ${linkedRecIds.length} recommendation(s) addressing ${linkedRcIds.length} root cause(s)`
          : `Backfilled: Derived from recommendation(s); root cause link not yet fully confirmed`;

      await db.update(sopEntriesTable).set({
        linkedRecommendationIds: linkedRecIds,
        linkedRootCauseIds: linkedRcIds.length > 0 ? linkedRcIds : null,
        traceabilityNote,
        traceabilityStatus,
      } as any).where(eq(sopEntriesTable.id, sop.id));
      sopUpdated++;
    }
  }
  console.log(`[backfill-traceability] SOP entries updated: ${sopUpdated}`);

  // ── 3. ROI summaries: link all recs + derive attribution type ────────────────
  const roiRows = await db
    .select()
    .from(roiSummaryTable)
    .where(isNull((roiSummaryTable as any).linkedRecommendationIds));

  let roiUpdated = 0;
  for (const roi of roiRows) {
    const recs = await db
      .select({ id: recommendationsTable.id })
      .from(recommendationsTable)
      .where(eq(recommendationsTable.engagementId, roi.engagementId));

    if (recs.length === 0) continue;

    const [reviewCountRow] = await db
      .select()
      .from(postImplReviewsTable)
      .where(eq(postImplReviewsTable.engagementId, roi.engagementId));

    const hasReviews = !!reviewCountRow;
    const hasCostOrTime = !!(roi.costAvoided || roi.timeSaved);
    const attributionType: "direct" | "contributory" | "inferred" =
      hasReviews && hasCostOrTime ? "direct"
      : hasReviews ? "contributory"
      : "inferred";

    await db.update(roiSummaryTable).set({
      linkedRecommendationIds: recs.map(r => r.id),
      attributionType,
    } as any).where(eq(roiSummaryTable.engagementId, roi.engagementId));
    roiUpdated++;
  }
  console.log(`[backfill-traceability] ROI summaries updated: ${roiUpdated}`);

  console.log("[backfill-traceability] Done.");
  process.exit(0);
}

main().catch(err => {
  console.error("[backfill-traceability] Error:", err);
  process.exit(1);
});
