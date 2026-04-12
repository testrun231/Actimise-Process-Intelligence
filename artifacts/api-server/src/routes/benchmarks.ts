import { Router } from "express";
import { db } from "@workspace/db";
import {
  benchmarkDataTable, engagementsTable, clientContextTable, analysisResultsTable,
  processStepsTable
} from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireConsultant } from "../lib/auth";

const router = Router();

// Get benchmark for a specific sector/processType/size
router.get("/benchmarks", requireConsultant, async (req, res): Promise<void> => {
  const { sector, processType, companySize } = req.query as Record<string, string>;
  const rows = await db.select().from(benchmarkDataTable);
  const filtered = rows.filter(r =>
    (!sector || r.sector.toLowerCase() === sector.toLowerCase()) &&
    (!processType || r.processType.toLowerCase().includes(processType.toLowerCase())) &&
    (!companySize || r.companySize.toLowerCase() === companySize.toLowerCase())
  );
  res.json(filtered);
});

// Update benchmarks from all engagement data — admin only
router.post("/admin/benchmarks/update", requireConsultant, async (req, res): Promise<void> => {
  if (req.user!.role !== "actimise_admin") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  const engagements = await db.select().from(engagementsTable).where(eq(engagementsTable.status, "complete"));
  const results: Record<string, { scores: number[]; steps: number[]; count: number }> = {};

  for (const eng of engagements) {
    const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, eng.id));
    const [analysis] = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, eng.id));
    const steps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, eng.id));
    if (!context || !analysis) continue;

    const sector = context.sector ?? "unknown";
    const processType = context.targetProcess ?? "unknown";
    const companySize = context.companySize ?? "unknown";
    const key = `${sector}::${processType}::${companySize}`;

    if (!results[key]) results[key] = { scores: [], steps: [], count: 0 };
    const score = (analysis as any).inefficiencyScore;
    if (typeof score === "number") results[key].scores.push(score);
    results[key].steps.push(steps.length);
    results[key].count++;
  }

  let updated = 0;
  for (const [key, data] of Object.entries(results)) {
    if (data.count < 1) continue;
    const [sector, processType, companySize] = key.split("::");
    const avgScore = data.scores.length > 0 ? Math.round(data.scores.reduce((a, b) => a + b, 0) / data.scores.length) : null;
    const avgSteps = data.steps.length > 0 ? Math.round(data.steps.reduce((a, b) => a + b, 0) / data.steps.length) : null;

    const existing = await db.select().from(benchmarkDataTable)
      .where(and(
        eq(benchmarkDataTable.sector, sector),
        eq(benchmarkDataTable.processType, processType),
        eq(benchmarkDataTable.companySize, companySize)
      ));

    if (existing[0]) {
      await db.update(benchmarkDataTable).set({
        avgInefficiencyScore: avgScore,
        avgStepCount: avgSteps,
        sampleSize: data.count,
        lastUpdated: new Date(),
      }).where(eq(benchmarkDataTable.id, existing[0].id));
    } else {
      await db.insert(benchmarkDataTable).values({
        sector, processType, companySize,
        avgInefficiencyScore: avgScore,
        avgStepCount: avgSteps,
        sampleSize: data.count,
        lastUpdated: new Date(),
      });
    }
    updated++;
  }

  res.json({ ok: true, recordsUpdated: updated, engagementsProcessed: engagements.length });
});

export default router;
