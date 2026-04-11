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
  processContextTable,
} from "@workspace/db";
import { eq, and, asc } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { decryptFields, decryptMany } from "../lib/crypto";
import { asyncRoute } from "../lib/router";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const STEP_FIELDS = ["stepName","description","painPoints","inputs","outputs"] as const;
const CTX_FIELDS = ["businessDescription","sector","companySize","geography","targetProcess","problemStatement","systemsInUse","previousAttempts","constraints","successCriteria","painPoints"] as const;
const RESEARCH_FIELDS = ["sectorBenchmarks","bestPractices","regulatoryContext","technologyLandscape"] as const;
const ANALYSIS_FIELDS = ["inefficiencyExplanation","keyObservations","automationOpportunities","businessCaseEstimate","benchmarkComparison","dataQualityWarning","technicalDetail"] as const;
const REC_FIELDS = ["title","description","expectedBenefit","affectedSteps"] as const;
const TECH_FIELDS = ["productName","problemSolved","integrationConsiderations","alternatives"] as const;
const RC_FIELDS = ["title","description","whyChain","linkedSteps"] as const;
const CI_FIELDS = ["area","description","affectedRoles","mitigationActions"] as const;

router.get("/report/:engId", requireAuth, asyncRoute(async (req, res) => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [
    [engagement],
    [rawContext],
    [rawMarketResearch],
    [rawAnalysis],
    rawAsiSteps,
    rawTobeSteps,
    rawRecommendations,
    rawTechRecommendations,
    rawRootCauses,
    rawChangeImpacts,
    tobeIterations,
    [processCtx],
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
    db.select({ selectedApproach: processContextTable.selectedApproach }).from(processContextTable).where(eq(processContextTable.engagementId, engId)),
  ]);

  if (!engagement) { res.status(404).json({ error: "Engagement not found" }); return; }

  const context = rawContext ? decryptFields(rawContext, CTX_FIELDS) : null;
  const marketResearch = rawMarketResearch ? decryptFields(rawMarketResearch, RESEARCH_FIELDS) : null;
  const analysis = rawAnalysis ? decryptFields(rawAnalysis, ANALYSIS_FIELDS) : null;
  const asiSteps = decryptMany(rawAsiSteps, STEP_FIELDS);
  const tobeSteps = decryptMany(rawTobeSteps, STEP_FIELDS);
  const recommendations = decryptMany(rawRecommendations, REC_FIELDS);
  const techRecommendations = decryptMany(rawTechRecommendations, TECH_FIELDS);
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);
  const changeImpacts = decryptMany(rawChangeImpacts, CI_FIELDS);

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
    selectedApproach: processCtx?.selectedApproach ?? null,
    generatedAt: new Date().toISOString(),
  });
}));

export default router;
