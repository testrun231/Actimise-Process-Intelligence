import { Router } from "express";
import { db } from "@workspace/db";
import {
  engagementsTable,
  clientContextTable,
  marketResearchTable,
  processStepsTable,
  recommendationsTable,
  techRecommendationsTable,
  rootCausesTable,
  analysisResultsTable,
  changeImpactsTable,
  tobeIterationsTable,
} from "@workspace/db";
import { eq, and, asc } from "drizzle-orm";
import { requireAuth } from "../lib/auth";

const router = Router();

router.get("/report/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [
    [engagement],
    [context],
    [marketResearch],
    [analysis],
    asiSteps,
    tobeSteps,
    recommendations,
    techRecommendations,
    rootCauses,
    changeImpacts,
    tobeIterations,
  ] = await Promise.all([
    db.select().from(engagementsTable).where(eq(engagementsTable.id, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId)),
    db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
    db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
      .orderBy(asc(processStepsTable.sortOrder)),
    db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")))
      .orderBy(asc(processStepsTable.sortOrder)),
    db.select().from(recommendationsTable)
      .where(eq(recommendationsTable.engagementId, engId))
      .orderBy(asc(recommendationsTable.createdAt)),
    db.select().from(techRecommendationsTable)
      .where(eq(techRecommendationsTable.engagementId, engId)),
    db.select().from(rootCausesTable)
      .where(eq(rootCausesTable.engagementId, engId)),
    db.select().from(changeImpactsTable)
      .where(eq(changeImpactsTable.engagementId, engId)),
    db.select().from(tobeIterationsTable)
      .where(eq(tobeIterationsTable.engagementId, engId))
      .orderBy(asc(tobeIterationsTable.versionNumber)),
  ]);

  if (!engagement) { res.status(404).json({ error: "Engagement not found" }); return; }

  // Derive stats
  const bottlenecks = asiSteps.filter(s => s.isBottleneck);
  const reworkSteps = asiSteps.filter(s => s.isRework);
  const automationCandidates = asiSteps.filter(s => s.isAutomationCandidate);
  const tobeAutoCount = tobeSteps.filter(s => s.isAutomationCandidate).length;
  const highPriorityRecs = recommendations.filter(r => (r as any).priority === "high").length;

  const stats = {
    asiStepCount: asiSteps.length,
    tobeStepCount: tobeSteps.length,
    stepsEliminated: Math.max(0, asiSteps.length - tobeSteps.length),
    bottleneckCount: bottlenecks.length,
    reworkCount: reworkSteps.length,
    automationCandidateCount: automationCandidates.length,
    tobeAutoCount,
    recommendationCount: recommendations.length,
    highPriorityRecs,
    hasTobeMap: tobeSteps.length > 0,
    hasMarketResearch: !!marketResearch,
  };

  res.json({
    engagement,
    context: context ?? null,
    marketResearch: marketResearch ?? null,
    analysis: analysis ?? null,
    asiSteps,
    tobeSteps,
    recommendations,
    techRecommendations,
    rootCauses,
    changeImpacts,
    tobeIterations,
    stats,
    generatedAt: new Date().toISOString(),
  });
});

export default router;
