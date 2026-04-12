import { Router } from "express";
import { db } from "@workspace/db";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { sql } from "drizzle-orm";

const router = Router();

router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

async function queryTs(query: ReturnType<typeof sql>): Promise<Date | null> {
  const result = await db.execute<{ ts: Date | null }>(query);
  const row = result.rows?.[0] ?? (Array.isArray(result) ? (result as any)[0] : undefined);
  return row?.ts ?? null;
}

router.get("/engagements/:engId/freshness", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement ID" }); return; }

  const [
    discoveryTs,
    captureTs,
    analysisTs,
    designTs,
    planTs,
    enableTs,
    implementTs,
    measureTs,
  ] = await Promise.all([
    queryTs(sql`
      SELECT GREATEST(
        (SELECT updated_at FROM client_context WHERE engagement_id = ${engId} LIMIT 1),
        (SELECT MAX(updated_at) FROM discovery_sessions WHERE engagement_id = ${engId})
      ) AS ts
    `),
    queryTs(sql`
      SELECT GREATEST(
        (SELECT updated_at FROM process_context WHERE engagement_id = ${engId} LIMIT 1),
        (SELECT MAX(updated_at) FROM process_steps WHERE engagement_id = ${engId})
      ) AS ts
    `),
    queryTs(sql`SELECT updated_at AS ts FROM analysis_results WHERE engagement_id = ${engId} LIMIT 1`),
    queryTs(sql`
      SELECT GREATEST(
        (SELECT MAX(updated_at) FROM recommendations WHERE engagement_id = ${engId}),
        (SELECT MAX(updated_at) FROM sop_documents WHERE engagement_id = ${engId})
      ) AS ts
    `),
    queryTs(sql`
      SELECT GREATEST(
        (SELECT MAX(updated_at) FROM roadmap_items WHERE engagement_id = ${engId}),
        (SELECT MAX(updated_at) FROM risks WHERE engagement_id = ${engId})
      ) AS ts
    `),
    queryTs(sql`
      SELECT GREATEST(
        (SELECT MAX(updated_at) FROM sop_entries WHERE engagement_id = ${engId}),
        (SELECT MAX(updated_at) FROM governance_model WHERE engagement_id = ${engId})
      ) AS ts
    `),
    queryTs(sql`SELECT MAX(updated_at) AS ts FROM issues WHERE engagement_id = ${engId}`),
    queryTs(sql`
      SELECT GREATEST(
        (SELECT MAX(updated_at) FROM post_impl_reviews WHERE engagement_id = ${engId}),
        (SELECT MAX(updated_at) FROM roi_summary WHERE engagement_id = ${engId})
      ) AS ts
    `),
  ]);

  const sourceUpdatedAt = discoveryTs && captureTs
    ? new Date(Math.max(new Date(discoveryTs).getTime(), new Date(captureTs).getTime()))
    : discoveryTs ?? captureTs ?? null;

  res.json({
    sourceUpdatedAt,
    discoveryUpdatedAt: discoveryTs,
    captureUpdatedAt: captureTs,
    phases: {
      analysis:  analysisTs,
      design:    designTs,
      plan:      planTs,
      enable:    enableTs,
      implement: implementTs,
      measure:   measureTs,
    },
  });
});

export default router;
