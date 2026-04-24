import { Router } from "express";
import { db } from "@workspace/db";
import {
  recommendationsTable,
  techRecommendationsTable,
  raciMatrixTable,
  changeImpactsTable,
  rootCausesTable,
  analysisResultsTable,
  clientContextTable,
  processStepsTable,
  marketIntelligenceTable,
  marketResearchTable,
  sopDocumentsTable,
  sopEntriesTable,
  engagementsTable,
  processContextTable,
  artefactReleasesTable,
  baselineMetricsTable,
} from "@workspace/db";
import { eq, asc } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { isClientVisible } from "../lib/release-policy";
import { generateText, extractJsonObject, extractJsonArray } from "../lib/ai";
import { fetchSelectedApproach, buildApproachBlock, buildTechApproachBlock, buildSopApproachBlock } from "../lib/approach";
import {
  CreateRecommendationBody,
  UpdateRecommendationBody,
  CreateTechRecommendationBody,
  UpdateTechRecommendationBody,
} from "@workspace/api-zod";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";
import { checkAiRateLimit } from "../lib/ai-rate-limit";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const REC_FIELDS = ["title","description","expectedBenefit","affectedSteps","linkedRootCauseRationale","implementationCategory","changeManagementRisk","clientApprovalNote"] as const;
const TECH_FIELDS = ["productName","problemSolved","integrationConsiderations","alternatives","businessRelevance","keyFeatures","regulatoryNote"] as const;
const RACI_FIELDS = ["processStep","responsible","accountable","consulted","informed"] as const;
const CI_FIELDS = ["area","description","affectedRoles","mitigationActions"] as const;
const MI_FIELDS = ["industryContext","benchmarks","competitorPractices","bestPractices","gaps"] as const;
const RC_FIELDS = ["title","description","whyChain","linkedSteps"] as const;
const CTX_FIELDS = [
  "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
  "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps",
  "processTrigger","processEndState","processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact",
  "programSponsor","accountableOwner","captureSessionCandidates","regulatoryContext","knownResistors",
  "integrationGaps","businessCaseReadiness","scopeInScope","scopeOutOfScope","scopeBoundaryNotes",
  "websiteResearchSummary","websiteMismatchNote",
] as const;
const STEP_FIELDS = ["stepName","description","painPoints","inputs","outputs"] as const;
const ANALYSIS_FIELDS = ["inefficiencyExplanation","keyObservations","automationOpportunities","businessCaseEstimate","benchmarkComparison","dataQualityWarning","technicalDetail"] as const;
const METRIC_FIELDS = ["metricName","currentValue","unit","notes","targetValue"] as const;

async function markGeneratedApproach(engId: number, approach: string | null) {
  if (!approach) return;
  const [existing] = await db.select({ id: processContextTable.id }).from(processContextTable).where(eq(processContextTable.engagementId, engId));
  if (existing) {
    await db.update(processContextTable).set({ designGeneratedWithApproach: approach }).where(eq(processContextTable.engagementId, engId));
  } else {
    await db.insert(processContextTable).values({ engagementId: engId, designGeneratedWithApproach: approach });
  }
}

router.get("/design/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const isClient = !["actimise_admin", "actimise_consultant"].includes(req.user!.role);

  const [rawRecs, rawTechRecs, rawRaci, rawCI, [rawMI], [rawCtx], [eng]] = await Promise.all([
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)).orderBy(asc(recommendationsTable.createdAt)),
    db.select().from(techRecommendationsTable).where(eq(techRecommendationsTable.engagementId, engId)).orderBy(asc(techRecommendationsTable.createdAt)),
    db.select().from(raciMatrixTable).where(eq(raciMatrixTable.engagementId, engId)),
    db.select().from(changeImpactsTable).where(eq(changeImpactsTable.engagementId, engId)),
    db.select().from(marketIntelligenceTable).where(eq(marketIntelligenceTable.engagementId, engId)),
    db.select({ selectedApproach: processContextTable.selectedApproach, designGeneratedWithApproach: processContextTable.designGeneratedWithApproach }).from(processContextTable).where(eq(processContextTable.engagementId, engId)),
    db.select({ clientVisiblePhase: engagementsTable.clientVisiblePhase }).from(engagementsTable).where(eq(engagementsTable.id, engId)),
  ]);
  // If the Design phase (4) has been released to the client, skip per-artefact isDraft gating
  // so newly-generated content becomes visible immediately without a separate release step.
  const designPhaseReleased = (eng?.clientVisiblePhase ?? 0) >= 4;
  const releases = isClient
    ? await db.select().from(artefactReleasesTable).where(eq(artefactReleasesTable.engagementId, engId))
    : ([] as (typeof artefactReleasesTable.$inferSelect)[]);

  // For portal clients: filter artefacts by release state
  let filteredRecs = rawRecs;
  let filteredTechRecs = rawTechRecs;
  let filteredMI: typeof rawMI | null = rawMI ?? null;
  if (isClient) {
    if (designPhaseReleased) {
      // Phase released — show everything regardless of draft status
      filteredRecs = rawRecs;
      filteredTechRecs = rawTechRecs;
      filteredMI = rawMI ?? null;
    } else {
      const releaseMap = new Map(releases.map(r => [`${r.artefactType}:${r.artefactId}`, r]));
      filteredRecs = rawRecs.filter(r => isClientVisible(r.isDraft, releaseMap.get(`recommendation:${r.id}`) ?? null));
      filteredTechRecs = rawTechRecs.filter(r => isClientVisible(r.isDraft, releaseMap.get(`tech_recommendation:${r.id}`) ?? null));
      if (rawMI && !isClientVisible(rawMI.isDraft, releaseMap.get(`market_intelligence:${rawMI.id}`) ?? null)) {
        filteredMI = null;
      }
    }
  }

  res.json({
    recommendations: decryptMany(filteredRecs, REC_FIELDS),
    techRecommendations: decryptMany(filteredTechRecs, TECH_FIELDS),
    raciMatrix: decryptMany(rawRaci, RACI_FIELDS),
    changeImpacts: decryptMany(rawCI, CI_FIELDS),
    marketIntelligence: filteredMI ? decryptFields(filteredMI, MI_FIELDS) : null,
    selectedApproach: rawCtx?.selectedApproach ?? null,
    generatedWithApproach: rawCtx?.designGeneratedWithApproach ?? null,
  });
});

// ── Traceability chain endpoint ───────────────────────────────────────────────
// Returns a structured view of Evidence → Root Cause → Recommendation → TO-BE → SOP → KPI
// for all entities in this engagement. Handles missing/partial links gracefully.
router.get("/design/:engId/traceability", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [rawRcs, rawRecs, rawSops] = await Promise.all([
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)).orderBy(asc(recommendationsTable.createdAt)),
    db.select().from(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId)).orderBy(asc(sopEntriesTable.id)),
  ]);

  const rcs = decryptMany(rawRcs, RC_FIELDS);
  const recs = decryptMany(rawRecs, REC_FIELDS);

  // Build a traceability chain per recommendation (the primary anchor for the chain)
  const chains = recs.map(rec => {
    const rc = rcs.find(r => r.id === (rec as any).linkedRootCauseId) ?? null;
    const evidenceIds: number[] = (rec as any).linkedEvidenceIds ?? (rc as any)?.linkedEvidenceIds ?? [];
    const kpiEffect = (rec as any).expectedKpiEffect ?? (rc as any)?.expectedKpiEffect ?? null;
    const linkedSops = rawSops.filter(s =>
      ((s as any).linkedRecommendationIds as number[] | null)?.includes((rec as any).id)
    );
    const hasRootCause = rc !== null;
    const hasEvidence = evidenceIds.length > 0;
    const hasSops = linkedSops.length > 0;
    const traceabilityStatus: "full" | "partial" | "none" =
      hasRootCause && hasEvidence ? "full"
      : hasRootCause || hasEvidence || hasSops ? "partial"
      : "none";

    return {
      recommendation: {
        id: (rec as any).id,
        title: rec.title,
        category: (rec as any).category,
        priority: (rec as any).priority,
        expectedBenefit: (rec as any).expectedBenefit,
        expectedKpiEffect: kpiEffect,
      },
      rootCause: rc ? {
        id: (rc as any).id,
        title: rc.title,
        severity: (rc as any).severity,
        impactedKpi: (rc as any).impactedKpi,
        expectedKpiEffect: (rc as any).expectedKpiEffect,
        confidenceLevel: (rc as any).confidenceLevel,
      } : null,
      evidenceIds,
      linkedSops: linkedSops.map(s => ({
        id: (s as any).id,
        stepName: (s as any).stepName,
        traceabilityStatus: (s as any).traceabilityStatus ?? "partial",
      })),
      kpiEffect,
      traceabilityStatus,
      traceabilitySummary:
        traceabilityStatus === "full"
          ? `Addresses "${rc?.title}" · Expected: ${kpiEffect ?? "see root cause"}`
          : traceabilityStatus === "partial"
          ? rc ? `Linked to root cause "${rc.title}" — supporting evidence or SOP linkage incomplete`
               : "Awaiting diagnosis linkage — root cause not yet confirmed"
          : "Traceability will appear as supporting diagnosis and design links are confirmed.",
    };
  });

  res.json({ engagementId: engId, chains });
});

router.get("/design/:engId/selected-approach", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [row] = await db.select({
    selectedApproach: processContextTable.selectedApproach,
    clientApproachPreference: processContextTable.clientApproachPreference,
    designGeneratedWithApproach: processContextTable.designGeneratedWithApproach,
    planGeneratedWithApproach: processContextTable.planGeneratedWithApproach,
    enableGeneratedWithApproach: processContextTable.enableGeneratedWithApproach,
    implementGeneratedWithApproach: processContextTable.implementGeneratedWithApproach,
    measureGeneratedWithApproach: processContextTable.measureGeneratedWithApproach,
  }).from(processContextTable).where(eq(processContextTable.engagementId, engId));
  res.json({
    selectedApproach: row?.selectedApproach ?? null,
    clientApproachPreference: row?.clientApproachPreference ?? null,
    designGeneratedWithApproach: row?.designGeneratedWithApproach ?? null,
    planGeneratedWithApproach: row?.planGeneratedWithApproach ?? null,
    enableGeneratedWithApproach: row?.enableGeneratedWithApproach ?? null,
    implementGeneratedWithApproach: row?.implementGeneratedWithApproach ?? null,
    measureGeneratedWithApproach: row?.measureGeneratedWithApproach ?? null,
  });
});

router.patch("/design/:engId/selected-approach", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const role = req.user?.role ?? "";
  if (["client", "client_owner", "client_viewer"].includes(role)) {
    res.status(403).json({ error: "Clients cannot set the programme approach — use the recommendation endpoint instead" });
    return;
  }
  const { selectedApproach } = req.body as { selectedApproach: string };
  if (!["lean", "practical", "optimal"].includes(selectedApproach)) {
    res.status(400).json({ error: "selectedApproach must be lean | practical | optimal" });
    return;
  }
  const [existing] = await db.select({ id: processContextTable.id }).from(processContextTable).where(eq(processContextTable.engagementId, engId));
  if (existing) {
    await db.update(processContextTable).set({ selectedApproach }).where(eq(processContextTable.engagementId, engId));
  } else {
    await db.insert(processContextTable).values({ engagementId: engId, selectedApproach });
  }
  res.json({ selectedApproach });
});

router.patch("/design/:engId/client-approach-preference", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { clientApproachPreference } = req.body as { clientApproachPreference: string };
  if (!["lean", "practical", "optimal"].includes(clientApproachPreference)) {
    res.status(400).json({ error: "clientApproachPreference must be lean | practical | optimal" });
    return;
  }
  const [existing] = await db.select({ id: processContextTable.id }).from(processContextTable).where(eq(processContextTable.engagementId, engId));
  if (existing) {
    await db.update(processContextTable).set({ clientApproachPreference }).where(eq(processContextTable.engagementId, engId));
  } else {
    await db.insert(processContextTable).values({ engagementId: engId, clientApproachPreference });
  }
  res.json({ clientApproachPreference });
});

router.post("/design/:engId/recommendations/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }

  const [selectedApproach, rawRootCauses, rawAnalysis, rawContext, rawSteps, rawMetrics] = await Promise.all([
    fetchSelectedApproach(engId),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
    db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)),
    db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
  ]);

  const approachBlock = selectedApproach ? buildApproachBlock(selectedApproach, "design") : "";
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);
  const analysis = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS) : null;
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const steps = decryptMany(rawSteps, STEP_FIELDS);
  const metrics = decryptMany(rawMetrics, METRIC_FIELDS);
  const asiSteps = steps.filter(s => s.layer === "asis");
  const bottleneckCount = asiSteps.filter(s => s.isBottleneck).length;
  const reworkCount = asiSteps.filter(s => s.isRework).length;
  const automationCandidateCount = asiSteps.filter(s => s.isAutomationCandidate).length;

  const metricsBlock = metrics.length > 0
    ? metrics.map((m: any) => {
        const parts = [`${m.metricName}: ${m.currentValue ?? "not recorded"}${m.unit ? ` ${m.unit}` : ""}`];
        if (m.targetValue) parts.push(`target ${m.targetValue}${m.unit ? ` ${m.unit}` : ""}`);
        if (m.notes) parts.push(`(${m.notes})`);
        return parts.join(" — ");
      }).join("\n")
    : "None recorded — use directional language only, do not invent figures";

  const prompt = `You are a senior management consultant with 50 years of BA/process improvement experience. Your recommendations are precise, experience-led, and calibrated to the client's chosen improvement approach.
${approachBlock}
Generate specific, ranked process improvement recommendations for this engagement that strictly follow the programme approach above.

BASELINE METRICS (measured at engagement start — these are the client's actual "before" numbers; use them when writing expectedBenefit to show concrete improvement from a specific starting point):
${metricsBlock}

ROOT CAUSES IDENTIFIED (full diagnostic data — each recommendation MUST link to one of these):
${JSON.stringify(rootCauses.map(r => ({
  id: (r as any).id,
  title: r.title,
  description: r.description,
  symptomDescription: (r as any).symptomDescription,
  whyChain: r.whyChain,
  severity: (r as any).severity,
  confidenceLevel: (r as any).confidenceLevel,
  rootCauseCategory: (r as any).rootCauseCategory,
  opportunitySize: (r as any).opportunitySize,
  expectedKpiEffect: (r as any).expectedKpiEffect,
  linkedStepNames: (r as any).linkedStepNames,
  impactedKpi: (r as any).impactedKpi,
})), null, 2)}

ANALYSIS SUMMARY:
${JSON.stringify({
  inefficiencyScore: (analysis as any)?.inefficiencyScore,
  inefficiencyExplanation: (analysis as any)?.inefficiencyExplanation,
  keyObservations: (analysis as any)?.keyObservations,
  businessCaseEstimate: (analysis as any)?.businessCaseEstimate,
  benchmarkComparison: (analysis as any)?.benchmarkComparison,
  totalCycleTimeMinutes: (analysis as any)?.totalCycleTimeMinutes,
  totalHandleTimeMinutes: (analysis as any)?.totalHandleTimeMinutes,
  totalWaitTimeMinutes: (analysis as any)?.totalWaitTimeMinutes,
  valueAddRatio: (analysis as any)?.valueAddRatio,
  manualStepRatio: (analysis as any)?.manualStepRatio,
  bottleneckCount: (analysis as any)?.bottleneckCount,
  reworkCount: (analysis as any)?.reworkCount,
}, null, 2)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}
${(context as any)?.regulatoryContext ? `\nREGULATORY CONTEXT (must be reflected in governance recommendations):\n${(context as any).regulatoryContext}` : ""}
${(context as any)?.knownResistors ? `\nKNOWN RESISTORS (flag change management implications in recommendations):\n${(context as any).knownResistors}` : ""}

AS-IS PROCESS FACTS:
- Total steps: ${asiSteps.length}
- Bottlenecks: ${bottleneckCount}
- Rework loops: ${reworkCount}
- Automation candidates: ${automationCandidateCount}

Generate 6-9 specific, actionable recommendations. Return ONLY a valid JSON array:
[
  {
    "title": "Specific action title (max 10 words)",
    "description": "Exactly what changes, how it changes, and why — be specific about the process impact",
    "category": "automation|elimination|consolidation|resequence|digitise|governance|standardise",
    "linkedRootCauseId": <integer id from root causes above — MUST be set for every recommendation>,
    "linkedRootCauseRationale": "1-2 sentences explaining precisely why this recommendation addresses the linked root cause — reference the symptom, why-chain, or expected KPI effect from the root cause data above. Where baseline metrics are available, reference the specific current value being targeted for improvement.",
    "priority": "high|medium|low",
    "effort": "high|medium|low",
    "impact": "high|medium|low",
    "expectedBenefit": "Expected benefit grounded in evidence. If BASELINE METRICS above show a current value for the relevant KPI, state the improvement from that number specifically (e.g. 'Reduces cycle time from the current 34 days, targeting the 21-day industry benchmark'). If the metric has a target, frame improvement toward it. Use opportunitySize or expectedKpiEffect from the root cause data to quantify where possible. If no relevant metric is recorded, use directional language only — do not invent percentages.",
    "affectedSteps": "Comma-separated names of specific process steps this addresses — use names from linkedStepNames in root cause data",
    "implementationCategory": "<one of: process_only (just changing how people work), requires_system_config (existing system needs reconfiguration), requires_new_technology (new tool procurement needed), requires_org_change (role, authority, or structure change)>",
    "changeManagementRisk": "<low (easy to adopt, no resistance expected) | medium (some retraining or role adjustment needed) | high (significant behavioural change, known resistors, or authority changes required)>",
    "quickWinEligible": <true if this can be done in under 2 weeks with no procurement required, false otherwise>
  }
]

Rules:
- Every recommendation MUST link to one of the root causes above via linkedRootCauseId
- linkedRootCauseRationale must explicitly reference the symptom or why-chain from the root cause data
- Where baseline metrics are present, expectedBenefit MUST reference the specific current value — not vague directional language
- Order by priority (high first), then by impact-to-effort ratio
- category must be exactly one of: automation, elimination, consolidation, resequence, digitise, governance, standardise
- Return JSON only, no markdown, no prose`;

  const raw = await generateText("You are a senior process improvement consultant. Return only valid JSON arrays.", prompt, 4096);

  let recs: Array<Record<string, unknown>> = [];
  try {
    const jsonStr = extractJsonArray(raw);
    if (jsonStr) recs = JSON.parse(jsonStr);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const inserted = [];
  for (const r of recs) {
    // Carry expectedKpiEffect forward from the linked root cause where available
    const linkedRcId = (r.linkedRootCauseId as number | null) ?? null;
    const linkedRc = linkedRcId ? rawRootCauses.find(rc => rc.id === linkedRcId) : null;
    const inheritedKpiEffect = (linkedRc as any)?.expectedKpiEffect ?? null;
    const inheritedEvidenceIds = (linkedRc as any)?.linkedEvidenceIds ?? null;
    const plainRec = {
      engagementId: engId,
      title: (r.title as string) ?? "Recommendation",
      description: (r.description as string) ?? "",
      linkedRootCauseId: linkedRcId,
      priority: (r.priority as string) ?? "medium",
      effort: (r.effort as string) ?? "medium",
      impact: (r.impact as string) ?? "medium",
      category: (r.category as string) ?? null,
      expectedBenefit: (r.expectedBenefit as string) ?? null,
      affectedSteps: (r.affectedSteps as string) ?? null,
      linkedRootCauseRationale: (r.linkedRootCauseRationale as string) ?? null,
      expectedKpiEffect: inheritedKpiEffect,
      linkedEvidenceIds: inheritedEvidenceIds,
      implementationCategory: (r.implementationCategory as string) ?? null,
      changeManagementRisk: (r.changeManagementRisk as string) ?? null,
      quickWinEligible: r.quickWinEligible === true,
      isDraft: true,
    };
    const [rec] = await db.insert(recommendationsTable).values(encryptFields(plainRec as any, REC_FIELDS)).returning();
    inserted.push(decryptFields(rec, REC_FIELDS));
  }
  await markGeneratedApproach(engId, selectedApproach);
  res.json(inserted);
});

router.post("/design/:engId/recommendations", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateRecommendationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rec] = await db.insert(recommendationsTable).values(encryptFields({ engagementId: engId, ...parsed.data } as any, REC_FIELDS)).returning();
  res.status(201).json(decryptFields(rec, REC_FIELDS));
});

router.patch("/design/:engId/recommendations/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateRecommendationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rec] = await db.update(recommendationsTable).set(encryptFields(parsed.data as any, REC_FIELDS)).where(eq(recommendationsTable.id, id)).returning();
  if (!rec) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(rec, REC_FIELDS));
});

router.delete("/design/:engId/recommendations/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(recommendationsTable).where(eq(recommendationsTable.id, id));
  res.sendStatus(204);
});

// 3A — Client approval on recommendations
router.post("/design/:engId/recommendations/:id/client-approval", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { status, note } = req.body;
  if (!["agreed", "concern", "blocked"].includes(status)) {
    res.status(400).json({ error: "status must be agreed | concern | blocked" }); return;
  }
  const encrypted = encryptFields({ clientApprovalNote: note ?? null } as any, ["clientApprovalNote"] as any);
  const [updated] = await db.update(recommendationsTable)
    .set({ clientApprovalStatus: status, ...encrypted })
    .where(eq(recommendationsTable.id, id))
    .returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(updated, REC_FIELDS));
});

// Tech Recommendations
router.post("/design/:engId/tech-recommendations/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }

  const selectedApproach = await fetchSelectedApproach(engId);
  const techApproachBlock = selectedApproach ? buildTechApproachBlock(selectedApproach) : "";

  const [rawRootCauses, rawRecs, rawContext, rawSteps, rawMetricsTech] = await Promise.all([
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)),
    db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
  ]);
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const steps = decryptMany(rawSteps, STEP_FIELDS);
  const metricsTech = decryptMany(rawMetricsTech, METRIC_FIELDS);
  const automationCandidates = steps.filter(s => s.isAutomationCandidate);

  const techMetricsBlock = metricsTech.length > 0
    ? metricsTech.map((m: any) => `${m.metricName}: ${m.currentValue ?? "not recorded"}${m.unit ? ` ${m.unit}` : ""}${m.targetValue ? ` → target ${m.targetValue}${m.unit ? ` ${m.unit}` : ""}` : ""}`).join("\n")
    : "None recorded";

  const prompt = `You are a senior technology consultant with 50 years' combined experience recommending specific software tools to business clients. Use British English throughout.
${techApproachBlock}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}
${(context as any)?.regulatoryContext ? `\nREGULATORY PROCUREMENT NOTE: This client operates in a regulated environment: ${(context as any).regulatoryContext}. Any technology recommendation that would process client data or regulated information must include a note about vendor due diligence, DPA requirements, and FCA notification obligations where relevant.` : ""}

BASELINE METRICS (use these to size the problem when writing businessRelevance — e.g. if cycle time is 34 days and the tool can target 20 days, say so):
${techMetricsBlock}

ROOT CAUSES IDENTIFIED:
${rootCauses.map(rc => `[ID:${rc.id}] ${rc.title}: ${rc.description}`).join("\n")}

PROCESS IMPROVEMENT RECOMMENDATIONS:
${recommendations.map(r => `${r.title}: ${r.description} (category: ${r.category})`).join("\n")}

AUTOMATION CANDIDATE STEPS:
${automationCandidates.map(s => `${s.stepName}: ${s.description}`).join("\n") || "None identified"}

CRITICAL — SIZE YOUR RECOMMENDATIONS TO THE CLIENT:
Before selecting any tool, assess the client's actual scale from the CLIENT CONTEXT above (staff count, existing systems, sector, IT capability). Then apply this rule strictly:
- Small business (under ~50 staff, no IT team, limited budget): recommend lightweight SaaS tools only — Zapier, Typeform, Jira, HubSpot Starter, Monday.com, Notion, Airtable, Calendly, Xero, or sector-specific apps. These are the RIGHT recommendation even if they feel simple. Do NOT recommend enterprise platforms.
- Mid-sized business (50–500 staff, some IT support): tools like HubSpot Professional, Zendesk, Salesforce Essentials/SMB, Power Automate (if M365 in use), Dynamics 365, or lightweight RPA. Only recommend enterprise tools if the existing stack is already enterprise-grade.
- Large/enterprise (500+ staff, IT/procurement team, enterprise licences already in place): ServiceNow, Celonis, UiPath, MuleSoft, Pega, etc. may be appropriate — but only if the process complexity and volume genuinely justify the overhead.
Recommending enterprise platforms to an SME destroys consultant credibility. A good consultant recommends what the client will actually use and can realistically adopt.

Generate 4-7 precise technology recommendations. Each must:
- Name a REAL, commercially available product with vendor that is appropriate for this client's actual size (e.g. for an SME: "Zapier", "HubSpot", "Jira", "Typeform", "Monday.com"; for enterprise: "Salesforce Service Cloud", "ServiceNow", "Celonis")
- Address a specific root cause or automation opportunity from the data above
- Include implementation complexity reflecting realistic IT effort
- Note whether existing Microsoft 365 / Google Workspace licences already cover some functionality
- Write "problemSolved" as 2-3 plain sentences written directly to the client, like a consultant explaining face-to-face. Use simple, jargon-free language. Start with the pain they currently feel, then explain what the tool does about it, then state the tangible benefit (e.g. "Your team currently spends hours each week manually chasing approvals. [Product] automates these chases so nothing falls through the cracks, saving your team around 4 hours a week and reducing late approvals by 60%."). Do NOT use technical jargon. Write as "We recommend X because..." or "Your team..." — never "This tool enables..."
- Write "businessRelevance" as 1-2 plain sentences describing exactly where in THIS client's day-to-day this fits — which specific team or role uses it and what they stop having to do manually
- Write "keyFeatures" as a comma-separated list of 3-4 features written in plain English, not product marketing language (e.g. "Automatically sends reminder emails, tracks who has approved what, shows a live dashboard of bottlenecks, connects to your existing email system")
- Write "integrationConsiderations" as 1-2 plain sentences covering what will need to connect to existing systems and any likely effort involved
- Name 2 real alternatives in "alternatives" with a brief plain-English note on the difference

Return valid JSON array only:
[
  {
    "productName": "<Vendor Product Name>",
    "problemSolved": "<2-3 plain sentences: why we recommend this, written directly to the client — what problem they have, what this does about it, and the tangible benefit>",
    "businessRelevance": "<1-2 plain sentences: exactly where in this business this fits and what the specific team stops doing manually>",
    "keyFeatures": "<plain English feature 1, feature 2, feature 3, feature 4>",
    "linkedRootCauseId": <integer id from root causes above, or null>,
    "implementationComplexity": "<high|medium|low>",
    "priceTier": "<enterprise|mid-market|low-cost|open-source>",
    "integrationConsiderations": "<data migration, APIs, SSO, legacy constraints>",
    "alternatives": "<Alt 1 (differentiator); Alt 2 (differentiator)>",
    "procurementComplexity": "<simple (no approval needed, SaaS month-to-month) | moderate (standard procurement, security review needed) | complex (vendor due diligence, DPA required, possible regulatory notification) — assess based on client sector and whether this tool processes regulated data>",
    "regulatoryNote": "<null if no regulatory implications, otherwise 1 sentence: what the regulated nature of this engagement means for procuring this tool — e.g. 'As a regulated FCA firm, the client will need to conduct a vendor due diligence review and ensure a Data Processing Agreement is in place before deployment.'>"
  }
]`;

  const raw = await generateText("You are a technology consultant.", prompt);

  let techs: Array<Record<string, unknown>> = [];
  try {
    const jsonStr = extractJsonArray(raw);
    if (jsonStr) techs = JSON.parse(jsonStr);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(techRecommendationsTable).where(eq(techRecommendationsTable.engagementId, engId));
  const inserted = [];
  for (const t of techs) {
    const plainTech = {
      engagementId: engId,
      productName: (t.productName as string) ?? "Technology",
      problemSolved: (t.problemSolved as string) ?? "",
      businessRelevance: (t.businessRelevance as string) ?? null,
      keyFeatures: (t.keyFeatures as string) ?? null,
      linkedRootCauseId: (t.linkedRootCauseId as number | null) ?? null,
      implementationComplexity: (t.implementationComplexity as string) ?? "medium",
      priceTier: (t.priceTier as string) ?? null,
      integrationConsiderations: (t.integrationConsiderations as string) ?? null,
      alternatives: (t.alternatives as string) ?? null,
      procurementComplexity: (t.procurementComplexity as string) ?? null,
      regulatoryNote: (t.regulatoryNote as string) ?? null,
      isDraft: true,
    };
    const [rec] = await db.insert(techRecommendationsTable).values(encryptFields(plainTech as any, TECH_FIELDS)).returning();
    inserted.push(decryptFields(rec, TECH_FIELDS));
  }
  await markGeneratedApproach(engId, selectedApproach);
  res.json(inserted);
});

router.post("/design/:engId/tech-recommendations", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateTechRecommendationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rec] = await db.insert(techRecommendationsTable).values(encryptFields({ engagementId: engId, ...parsed.data } as any, TECH_FIELDS)).returning();
  res.status(201).json(decryptFields(rec, TECH_FIELDS));
});

router.patch("/design/:engId/tech-recommendations/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateTechRecommendationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rec] = await db.update(techRecommendationsTable).set(encryptFields(parsed.data as any, TECH_FIELDS)).where(eq(techRecommendationsTable.id, id)).returning();
  if (!rec) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(rec, TECH_FIELDS));
});

router.delete("/design/:engId/tech-recommendations/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(techRecommendationsTable).where(eq(techRecommendationsTable.id, id));
  res.sendStatus(204);
});

// RACI Matrix
router.post("/design/:engId/raci/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }

  const [selectedApproach, rawSteps, rawContext] = await Promise.all([
    fetchSelectedApproach(engId),
    db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
  ]);
  const steps = decryptMany(rawSteps, STEP_FIELDS);
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const raciApproachBlock = selectedApproach ? buildApproachBlock(selectedApproach, "design") : "";

  const prompt = `Generate a RACI matrix calibrated to the programme approach. Lean = lean accountability structure (fewer roles), Practical = standard RACI, Optimal = full RACI with detailed cross-functional coverage.
${raciApproachBlock}

PROCESS STEPS:
${JSON.stringify(steps.map(s => ({ name: s.stepName, owner: s.ownerRole, swimlane: s.swimlane })))}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

Return valid JSON array:
[
  {
    "processStep": "<step name>",
    "responsible": "<role who does the work>",
    "accountable": "<role ultimately accountable>",
    "consulted": "<roles to consult>",
    "informed": "<roles to inform>"
  }
]`;

  const raw = await generateText("You are a process governance expert.", prompt);

  let raci: Array<Record<string, string>> = [];
  try {
    const jsonStr = extractJsonArray(raw);
    if (jsonStr) raci = JSON.parse(jsonStr);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(raciMatrixTable).where(eq(raciMatrixTable.engagementId, engId));
  const inserted = [];
  for (const r of raci) {
    const plainRaci = {
      engagementId: engId,
      processStep: r.processStep ?? "Step",
      responsible: r.responsible ?? null,
      accountable: r.accountable ?? null,
      consulted: r.consulted ?? null,
      informed: r.informed ?? null,
    };
    const [entry] = await db.insert(raciMatrixTable).values(encryptFields(plainRaci as any, RACI_FIELDS)).returning();
    inserted.push(decryptFields(entry, RACI_FIELDS));
  }
  await markGeneratedApproach(engId, selectedApproach);
  res.json(inserted);
});

// Change Impact
router.post("/design/:engId/change-impact/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }

  const [selectedApproach, rawRecs, rawContext, rawMetricsCI] = await Promise.all([
    fetchSelectedApproach(engId),
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
  ]);
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const metricsCI = decryptMany(rawMetricsCI, METRIC_FIELDS);
  const changeApproachBlock = selectedApproach ? buildApproachBlock(selectedApproach, "design") : "";

  const ciMetricsBlock = metricsCI.length > 0
    ? metricsCI.map((m: any) => `${m.metricName}: ${m.currentValue ?? "not recorded"}${m.unit ? ` ${m.unit}` : ""}${m.targetValue ? ` → target ${m.targetValue}` : ""}`).join(", ")
    : "None recorded";

  const prompt = `Analyse the change impacts from the recommendations. The depth, scope, and mitigation complexity MUST reflect the programme approach.
${changeApproachBlock}

BASELINE METRICS (use to help scope the magnitude of change — e.g. a process running at 34 days with a 41% error rate represents significant volume and change exposure):
${ciMetricsBlock}

RECOMMENDATIONS:
${JSON.stringify(recommendations)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

Return valid JSON array:
[
  {
    "area": "<area of impact e.g. People, Technology, Process, Culture>",
    "description": "<what changes and how>",
    "impactLevel": "<high|medium|low>",
    "affectedRoles": "<comma-separated roles e.g. Admin, Fee earner, Compliance Officer>",
    "mitigationActions": "<bullet list of specific actions, each line starting with - >"
  }
]`;

  const raw = await generateText("You are a change management expert.", prompt);

  let impacts: Array<Record<string, string>> = [];
  try {
    const jsonStr = extractJsonArray(raw);
    if (jsonStr) impacts = JSON.parse(jsonStr);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(changeImpactsTable).where(eq(changeImpactsTable.engagementId, engId));
  const inserted = [];
  for (const ci of impacts) {
    const plainCI = {
      engagementId: engId,
      area: ci.area ?? "People",
      description: ci.description ?? "",
      impactLevel: ci.impactLevel ?? "medium",
      affectedRoles: ci.affectedRoles ?? null,
      mitigationActions: ci.mitigationActions ?? null,
    };
    const [entry] = await db.insert(changeImpactsTable).values(encryptFields(plainCI as any, CI_FIELDS)).returning();
    inserted.push(decryptFields(entry, CI_FIELDS));
  }
  await markGeneratedApproach(engId, selectedApproach);
  res.json(inserted);
});

// Market Intelligence
router.post("/design/:engId/market-intelligence/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const rawRootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const recommendations = decryptMany(rawRecs, REC_FIELDS);

  const selectedApproach = await fetchSelectedApproach(engId);
  const miApproachBlock = selectedApproach ? buildTechApproachBlock(selectedApproach) : "";

  // Check whether verified market research data exists for this engagement
  const RESEARCH_FIELDS_MI = ["sectorBenchmarks","bestPractices","regulatoryContext","technologyLandscape"] as const;
  const rawMIResearch = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));
  const miResearch = rawMIResearch[0] ? decryptFields(rawMIResearch[0], RESEARCH_FIELDS_MI) : null;
  const hasMIResearchData = !!(miResearch && (
    miResearch.sectorBenchmarks ||
    miResearch.bestPractices ||
    miResearch.regulatoryContext ||
    miResearch.technologyLandscape
  ));

  const researchDataBlock = hasMIResearchData
    ? `VERIFIED EXTERNAL RESEARCH DATA (use this as the ONLY source for benchmarks and competitor references):\n${JSON.stringify(miResearch, null, 2)}`
    : `VERIFIED EXTERNAL RESEARCH DATA: NONE SUPPLIED.\nNo external benchmark data, competitor intelligence, or market research has been provided for this engagement.\nDo NOT invent statistics, benchmark figures, competitor names or programmes, or improvement percentages.\nDo NOT substitute your general knowledge as if it were verified research.\nAll sections requiring external data must produce qualitative context only.`;

  const prompt = `You are a senior management consultant producing a market context and best-practice report. Use British English throughout. Calibrate technology best practices to the technology stance defined by the programme approach.
${miApproachBlock}

EVIDENCE INTEGRITY RULES — STRICTLY ENFORCED:
- NEVER invent market statistics, sector averages, or specific performance figures
- NEVER fabricate competitor names, programme names, or quoted improvement results
- NEVER present model knowledge as if it were researched or verified data
- If no verified research data is supplied: produce QUALITATIVE context only — no numbers, no named competitors, no benchmark tables
- "Include statistics where plausible" is FORBIDDEN — only include statistics from the supplied research data above
- Every external figure or competitor reference must come from the VERIFIED EXTERNAL RESEARCH DATA section above
- If that section says "NONE SUPPLIED" — sections requiring external data must say so explicitly

${researchDataBlock}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

ROOT CAUSES IDENTIFIED:
${rootCauses.map(rc => `${rc.title}: ${rc.description}`).join("\n")}

IMPROVEMENT RECOMMENDATIONS:
${recommendations.map(r => `${r.title}: ${r.description}`).join("\n")}

Produce a market context report with FIVE sections. Use bullet points and numbered lists within each section.

${hasMIResearchData
  ? "Verified external research data HAS been supplied. You may produce benchmark tables, reference sector data, and cite practices — but only from the VERIFIED EXTERNAL RESEARCH DATA above. Attribute each figure to the supplied research."
  : "No verified external research data has been supplied. Sections requiring external data (benchmarks, competitor practices) must clearly state this and provide qualitative placeholders only — not invented data."}

Return a JSON object with these exact keys:

{
  "industryContext": "${hasMIResearchData
    ? "2-3 paragraphs on the current state of this industry/sector based on the supplied research data above. Cite patterns and pressures drawn from the research. Do not add statistics not in the research data."
    : "2-3 paragraphs providing qualitative context on the sector — regulatory environment, macro pressures, digital transformation themes, and operational challenges relevant to this client's process. Do NOT include statistics, percentages, or market share figures. Write in terms of trends, pressures, and strategic themes only."}",

  "benchmarks": "${hasMIResearchData
    ? "Industry performance benchmarks from the supplied research data. Format as: KPI name | Benchmark value/range | Source | Context. Only include KPIs present in the supplied research."
    : "External benchmark data has not been provided for this engagement. To complete this section, please supply a benchmark research document or dataset. Relevant benchmark categories to collect for this process include: [list 4-6 KPI categories relevant to the client's process and sector — e.g. end-to-end cycle time, manual step ratio, rework rate, cost-per-transaction, SLA adherence rate, automation adoption rate]."}",

  "competitorPractices": "${hasMIResearchData
    ? "Competitor and peer practices cited in the supplied research data. Reference specific approaches mentioned in the research. Do not add examples not present in the research."
    : "Competitor intelligence has not been supplied for this engagement. This section should be populated once peer benchmarking research or industry reports are provided. Relevant areas to investigate for this client include: [list 3-5 qualitative areas of competitor practice relevant to the client's sector and process — e.g. digital self-service adoption, straight-through processing rates, AI-assisted decision support]."}",

  "bestPractices": "Industry best practices and frameworks relevant to the processes in scope. Reference established methodologies (e.g. Lean, Six Sigma, ITIL, ISO standards, BPM frameworks) and their applicability to this client's specific root causes and recommendations. List 5-8 actionable practices — these may draw on established frameworks without requiring verified research data.",

  "gaps": "Specific gaps identified between this client's current state (based on root causes and context above) and recognised best practice standards. Frame each gap in terms of the root cause it reflects and the improvement it would enable. ${hasMIResearchData ? "Where benchmark data supports the gap, reference the benchmark figure." : "Express gaps qualitatively — do not invent improvement percentages or comparison figures."} List 4-6 gaps."
}`;

  const raw = await generateText("You are a senior management consultant with deep sector expertise.", prompt);

  let parsed: Record<string, string> = {};
  try {
    const jsonStr = extractJsonObject(raw);
    if (jsonStr) parsed = JSON.parse(jsonStr);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  const plainMI = {
    industryContext: parsed.industryContext ?? null,
    benchmarks: parsed.benchmarks ?? null,
    competitorPractices: parsed.competitorPractices ?? null,
    bestPractices: parsed.bestPractices ?? null,
    gaps: parsed.gaps ?? null,
    isDraft: true,
  };

  const existing = await db.select().from(marketIntelligenceTable).where(eq(marketIntelligenceTable.engagementId, engId));
  let result;
  if (existing.length > 0) {
    [result] = await db.update(marketIntelligenceTable).set(encryptFields(plainMI as any, MI_FIELDS)).where(eq(marketIntelligenceTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(marketIntelligenceTable).values(encryptFields({ engagementId: engId, ...plainMI } as any, MI_FIELDS)).returning();
  }

  await markGeneratedApproach(engId, selectedApproach);
  res.json(decryptFields(result, MI_FIELDS));
});

// ── SOP Documents ─────────────────────────────────────────────────────────────

router.get("/design/:engId/sop", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [sop] = await db.select().from(sopDocumentsTable).where(eq(sopDocumentsTable.engagementId, engId));
  res.json(sop ?? null);
});

router.post("/design/:engId/sop/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }

  const selectedApproach = await fetchSelectedApproach(engId);
  const sopApproachBlock = selectedApproach ? buildSopApproachBlock(selectedApproach) : "";

  const [engagement] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId));
  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const rawAllSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const allSteps = decryptMany(rawAllSteps, STEP_FIELDS);
  const tobeSteps = allSteps.filter(s => s.layer === "tobe");

  if (tobeSteps.length === 0) {
    res.status(400).json({ error: "No TO-BE process steps found. Generate the TO-BE map first." });
    return;
  }

  const contentSteps = tobeSteps.filter(s => s.stepType !== "start" && s.stepType !== "end");

  const stepsText = contentSteps.map((s, i) => {
    const systemInfo = s.inputs === "existing"
      ? `System: ${s.systemTool ?? "none"} (existing)`
      : s.systemTool
        ? `System: ${s.systemTool} (newly recommended)`
        : "System: none";
    return `Step ${i + 1}: ${s.stepName}
Role: ${s.swimlane ?? s.ownerRole ?? "Team member"}
${systemInfo}
Type: ${s.stepType}${s.isAutomationCandidate ? " [Automated]" : ""}
Current description: ${s.description ?? "(none provided)"}
Improvement: ${s.painPoints ?? "N/A"}`;
  }).join("\n\n");

  const clientCtx = context ? [
    context.targetProcess  && `Process: ${context.targetProcess}`,
    context.sector         && `Sector: ${context.sector}`,
    context.companySize    && `Organisation size: ${context.companySize}`,
    context.geography      && `Geography: ${context.geography}`,
    context.successCriteria && `Success criteria: ${context.successCriteria}`,
  ].filter(Boolean).join("\n") : "";

  const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });

  const sopSchema = JSON.stringify({
    processName: "string — name of this process",
    department: "string — which team/department owns this process",
    sopGoal: "string — 2-3 sentences stating the purpose and outcome of this SOP, written for staff",
    steps: [
      {
        stepNumber: 1,
        title: "string — short imperative title, e.g. 'Receive customer request'",
        description: "string — clear instructional text (2-5 sentences) telling staff exactly what to do, written in second-person imperative ('You must...', 'Ensure...', 'Check...'). Include what to do, what to check, and what to produce.",
        role: "string — job title of person responsible",
        system: "string or null — specific tool/system name",
        isAutomated: "boolean",
        warning: "string or null — important caution or common mistake to avoid"
      }
    ],
    notes: "string — 3-5 general guidelines or principles staff must follow throughout this process (as a single multi-line string, each point on a new line starting with '• ')"
  });

  const prompt = `You are a senior management consultant and business analyst with 50 years of experience writing SOPs for complex organisations. Use British English throughout.
${sopApproachBlock}

CLIENT CONTEXT:
${clientCtx || "No context provided."}
Engagement: ${engagement?.title ?? "Process Improvement"}
Document date: ${today}

TO-BE PROCESS STEPS:
${stepsText}

Write a professional Standard Operating Procedure (SOP) document based on these TO-BE process steps, calibrated to the programme approach above.

Requirements:
- Write each step's description in clear, instructional British English — as if training a new staff member
- Use second-person imperative voice: "Ensure you...", "Check that...", "Submit the form via..."
- Be specific about what triggers each step, what the person must do, and what they must produce/hand off
- For automated steps, explain what the system does automatically and what the person needs to monitor or verify
- Warnings should flag the most common mistake or compliance risk at that step
- The SOP goal should explain WHY this process matters to the business (outcome-focused)
- Notes should include general principles of professionalism, quality, and escalation paths

Return ONLY valid JSON matching this schema:
${sopSchema}`;

  const raw = await generateText("You are an expert SOP writer. Return only valid JSON.", prompt, 4096);
  const jsonStr = extractJsonObject(raw);
  if (!jsonStr) { res.status(500).json({ error: "AI did not return a valid SOP" }); return; }

  let parsedSop: any;
  try { parsedSop = JSON.parse(jsonStr); }
  catch { res.status(500).json({ error: "Failed to parse AI SOP response" }); return; }

  const [existing] = await db.select().from(sopDocumentsTable).where(eq(sopDocumentsTable.engagementId, engId));
  let sop;
  if (existing) {
    [sop] = await db.update(sopDocumentsTable).set({
      processName: parsedSop.processName ?? (context?.targetProcess ?? "Process"),
      department: parsedSop.department ?? null,
      approvedDate: today,
      version: String((parseFloat(existing.version ?? "1.0") + 0.1).toFixed(1)),
      sopGoal: parsedSop.sopGoal ?? null,
      steps: parsedSop.steps ?? [],
      notes: parsedSop.notes ?? null,
      isDraft: false,
    }).where(eq(sopDocumentsTable.engagementId, engId)).returning();
  } else {
    [sop] = await db.insert(sopDocumentsTable).values({
      engagementId: engId,
      processName: parsedSop.processName ?? (context?.targetProcess ?? "Process"),
      author: null,
      department: parsedSop.department ?? null,
      approvedDate: today,
      version: "1.0",
      sopGoal: parsedSop.sopGoal ?? null,
      steps: parsedSop.steps ?? [],
      notes: parsedSop.notes ?? null,
      isDraft: false,
    }).returning();
  }

  res.json(sop);
});

// Inline edit of market intelligence text fields (consultant override)
router.patch("/design/:engId/market-intelligence", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const allowed = ["industryContext", "benchmarks", "competitorPractices", "bestPractices", "gaps"] as const;
  const updates: Record<string, string> = {};
  for (const k of allowed) {
    if (req.body[k] !== undefined) updates[k] = req.body[k];
  }
  if (Object.keys(updates).length === 0) { res.status(400).json({ error: "No valid fields provided" }); return; }

  const existing = await db.select().from(marketIntelligenceTable).where(eq(marketIntelligenceTable.engagementId, engId));
  if (!existing[0]) { res.status(404).json({ error: "No market intelligence found — generate it first" }); return; }

  const [result] = await db.update(marketIntelligenceTable)
    .set(encryptFields(updates as any, MI_FIELDS))
    .where(eq(marketIntelligenceTable.engagementId, engId)).returning();
  res.json(decryptFields(result!, MI_FIELDS));
});

export default router;
