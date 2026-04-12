import { Router } from "express";
import { db } from "@workspace/db";
import { processPatternsTable, engagementsTable, rootCausesTable, recommendationsTable as designRecommendationsTable, processStepsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { requireConsultant } from "../lib/auth";
import { decryptMany } from "../lib/crypto";

const RC_FIELDS = ["title", "description"] as const;
const REC_FIELDS = ["title", "description"] as const;

const router = Router();

router.get("/process-library", requireConsultant, async (req, res): Promise<void> => {
  try {
    const { sector, processType } = req.query;
    const rows = await db.select().from(processPatternsTable).where(eq(processPatternsTable.isPublic, true));
    const filtered = rows.filter(r => {
      if (sector && r.sector !== String(sector)) return false;
      if (processType && r.processType !== String(processType)) return false;
      return true;
    });
    res.json(filtered);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/process-library/:id", requireConsultant, async (req, res): Promise<void> => {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
    const [pattern] = await db.select().from(processPatternsTable)
      .where(eq(processPatternsTable.id, id));
    if (!pattern) { res.status(404).json({ error: "Pattern not found" }); return; }
    res.json(pattern);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/admin/process-library/update", requireConsultant, async (req, res): Promise<void> => {
  if (req.user!.role !== "actimise_admin") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  try {
    const completeEngagements = await db.select().from(engagementsTable)
      .where(eq(engagementsTable.status, "complete"));

    const grouped: Map<string, typeof completeEngagements> = new Map();
    for (const eng of completeEngagements) {
      const key = (eng.description ?? eng.title ?? "general").toLowerCase().replace(/\s+/g, "_").slice(0, 40);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(eng);
    }

    const patterns: any[] = [];
    for (const [processType, engs] of grouped.entries()) {
      if (engs.length < 3) continue;

      const allRcRaw: any[] = [];
      const allRecRaw: any[] = [];
      for (const eng of engs) {
        const rcRaw = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, eng.id));
        allRcRaw.push(...rcRaw);
        const recRaw = await db.select().from(designRecommendationsTable).where(eq(designRecommendationsTable.engagementId, eng.id)).catch(() => []);
        allRecRaw.push(...recRaw);
      }

      const decryptedRcs = decryptMany(allRcRaw, RC_FIELDS);
      const decryptedRecs = decryptMany(allRecRaw, REC_FIELDS);

      const rcCatCount: Record<string, number> = {};
      for (const rc of decryptedRcs) {
        const cat = (rc as any).rootCauseCategory ?? "unknown";
        rcCatCount[cat] = (rcCatCount[cat] ?? 0) + 1;
      }
      const rcCategories = Object.entries(rcCatCount)
        .sort((a, b) => b[1] - a[1])
        .map(([category, frequency]) => ({ category, frequency }));

      const recTypeCount: Record<string, number> = {};
      for (const rec of decryptedRecs) {
        const type = (rec as any).category ?? "other";
        recTypeCount[type] = (recTypeCount[type] ?? 0) + 1;
      }
      const recTypes = Object.entries(recTypeCount)
        .sort((a, b) => b[1] - a[1])
        .map(([type, frequency]) => ({ type, frequency }));

      const stepCounts: number[] = [];
      for (const eng of engs) {
        const [countRow] = await db.select({ count: sql<number>`count(*)` })
          .from(processStepsTable)
          .where(eq(processStepsTable.engagementId, eng.id));
        stepCounts.push(Number(countRow?.count ?? 0));
      }
      const avgSteps = stepCounts.reduce((a, b) => a + b, 0) / stepCounts.length;

      const existing = await db.select().from(processPatternsTable)
        .where(eq(processPatternsTable.processType, processType));
      if (existing[0]) {
        const [updated] = await db.update(processPatternsTable).set({
          commonRootCauses: rcCategories,
          commonRecommendations: recTypes,
          typicalStepCount: `${Math.round(avgSteps)} steps average`,
          sampleSize: engs.length,
        }).where(eq(processPatternsTable.id, existing[0].id)).returning();
        patterns.push(updated);
      } else {
        const [inserted] = await db.insert(processPatternsTable).values({
          name: processType.replace(/_/g, " "),
          sector: "cross-sector",
          processType,
          commonRootCauses: rcCategories,
          commonRecommendations: recTypes,
          typicalStepCount: `${Math.round(avgSteps)} steps average`,
          sampleSize: engs.length,
          isPublic: true,
        }).returning();
        patterns.push(inserted);
      }
    }

    res.json({ updated: patterns.length, patterns });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
