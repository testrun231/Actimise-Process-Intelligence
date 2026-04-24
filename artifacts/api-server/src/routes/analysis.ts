import { Router } from "express";
import { db } from "@workspace/db";
import {
  analysisResultsTable,
  rootCausesTable,
  processStepsTable,
  clientContextTable,
  baselineMetricsTable,
  discoverySessionsTable,
  discoveryMessagesTable,
  marketResearchTable,
  engagementsTable,
  recommendationsTable,
  techRecommendationsTable,
  asisSnapshotTable,
  processContextTable,
  tracesTable,
  variantsTable,
  evidenceSourcesTable,
  evidenceConflictsTable,
  artefactReleasesTable,
  postDiagnosticProposalsTable,
  benchmarkDataTable,
  captureGapsTable,
} from "@workspace/db";
const GAP_FIELDS = ["gapDescription","questionsToAsk"] as const;
import { eq, asc, and } from "drizzle-orm";
import { requireAuth, requireEngagementAccess, requireConsultant } from "../lib/auth";
import { isClientVisible } from "../lib/release-policy";
import { generateText, extractJsonObject } from "../lib/ai";
import { CreateRootCauseBody, UpdateRootCauseBody } from "@workspace/api-zod";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";
import { checkAiRateLimit } from "../lib/ai-rate-limit";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const ANALYSIS_FIELDS = ["inefficiencyExplanation","keyObservations","automationOpportunities","businessCaseEstimate","benchmarkComparison","clientVsBenchmark","dataQualityWarning","technicalDetail","whatWeFoundSummary","dataQualityGaps"] as const;
const RC_FIELDS = ["title","description","whyChain","linkedSteps","linkedStepNames","impactedKpi","opportunitySize","symptomDescription","rootCauseCategory","expectedKpiEffect","clientFeedbackComment","regulatoryImplication","hypothesisQuestions"] as const;
const PROC_CTX_FIELDS = ["processName","caseObject","processTrigger","endState","teamsInvolved","systemsInUse","normalPathSummary","exceptionPathSummary","accountableOwner","currentKPIs","scopeBoundaries","inScope","outOfScope","businessArea","rolesInvolved","targetKPIs","complianceRequirements","evidenceGaps","manualToolsUsed","supportingDocuments","approversReviewers","secondaryObjects","objectRelationships","missingRolesToInterview","missingSystemsToCapture","missingDocumentsToCollect"] as const;
const CTX_FIELDS = [
  "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
  "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps",
  "processTrigger","processEndState","processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact",
  "programSponsor","accountableOwner","captureSessionCandidates","regulatoryContext","knownResistors",
  "integrationGaps","businessCaseReadiness","scopeInScope","scopeOutOfScope","scopeBoundaryNotes",
  "consultantSessionNotes","consultantSessionType","manuallyLockedFields","consultantResearchNotes",
  "websiteResearchSummary","websiteMismatchNote",
] as const;
const MSG_FIELDS = ["content"] as const;
const METRIC_FIELDS = ["metricName","currentValue","notes"] as const;
const RESEARCH_FIELDS = ["sectorBenchmarks","bestPractices","regulatoryContext","technologyLandscape","disclaimer"] as const;
const STEP_FIELDS = ["stepName","description","painPoints","inputs","outputs"] as const;

router.get("/analysis/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const isClient = !["actimise_admin", "actimise_consultant"].includes(req.user!.role);

  const [[result], rootCauses, [eng]] = await Promise.all([
    db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)).orderBy(asc(rootCausesTable.createdAt)),
    db.select({ clientVisiblePhase: engagementsTable.clientVisiblePhase }).from(engagementsTable).where(eq(engagementsTable.id, engId)),
  ]);
  // If the Analysis phase (3) has been released to the client, bypass per-artefact isDraft gating
  const analysisPhaseReleased = (eng?.clientVisiblePhase ?? 0) >= 3;
  const releases = isClient
    ? await db.select().from(artefactReleasesTable).where(eq(artefactReleasesTable.engagementId, engId))
    : ([] as (typeof artefactReleasesTable.$inferSelect)[]);

  // For portal clients: filter artefacts by release state
  let visibleResult = result ?? null;
  let visibleRootCauses = rootCauses;
  if (isClient) {
    if (analysisPhaseReleased) {
      // Phase released — show everything, only respect excludedFromReport
      visibleRootCauses = rootCauses.filter(rc => !rc.excludedFromReport);
    } else {
      const releaseMap = new Map(releases.map(r => [`${r.artefactType}:${r.artefactId}`, r]));
      if (result && !isClientVisible(result.isDraft, releaseMap.get(`analysis:${result.id}`) ?? null)) {
        visibleResult = null;
      }
      visibleRootCauses = rootCauses.filter(rc => {
        if (rc.excludedFromReport) return false;
        const rcRelease = releaseMap.get(`root_cause:${rc.id}`) ?? null;
        if (rcRelease) return isClientVisible(null, rcRelease);
        return visibleResult !== null;
      });
    }
    // Hidden sections: null out fields for sections the consultant has hidden
    if (visibleResult) {
      const hidden: string[] = (visibleResult.hiddenSections as string[]) ?? [];
      if (hidden.includes("root_causes")) visibleRootCauses = [];
      if (hidden.length > 0) {
        const masked: Record<string, null> = {};
        if (hidden.includes("assessment")) Object.assign(masked, { inefficiencyScore: null, inefficiencyExplanation: null, whatWeFoundSummary: null, keyObservations: null });
        if (hidden.includes("automation")) masked.automationOpportunities = null;
        if (hidden.includes("bizcase")) masked.businessCaseEstimate = null;
        if (hidden.includes("context")) masked.benchmarkComparison = null;
        if (Object.keys(masked).length > 0) visibleResult = { ...visibleResult, ...masked };
      }
    }
  }

  res.json({
    result: visibleResult ? decryptFields(visibleResult, ANALYSIS_FIELDS) : null,
    rootCauses: decryptMany(visibleRootCauses, RC_FIELDS),
  });
});

router.post("/analysis/:engId/run", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." }); return;
  }

  const rawSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const steps = decryptMany(rawSteps, STEP_FIELDS);
  const asisSteps = steps.filter(s => s.layer === "asis");

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;

  const rawMetrics = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId));
  const metrics = decryptMany(rawMetrics, METRIC_FIELDS);

  const [session] = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId));
  let transcript = "";
  if (session) {
    const rawMessages = await db.select().from(discoveryMessagesTable).where(eq(discoveryMessagesTable.sessionId, session.id)).orderBy(asc(discoveryMessagesTable.createdAt));
    const messages = decryptMany(rawMessages, MSG_FIELDS);
    transcript = messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
  }

  const rawResearch = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));
  const research = rawResearch[0] ? decryptFields(rawResearch[0], RESEARCH_FIELDS) : null;

  const rawProcCtx = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId));
  const procCtx = rawProcCtx[0] ? decryptFields(rawProcCtx[0], PROC_CTX_FIELDS) : null;

  const [engRow] = await db.select({ internalNotes: engagementsTable.internalNotes })
    .from(engagementsTable).where(eq(engagementsTable.id, engId));
  const internalNotes = engRow?.internalNotes ?? null;

  // Part 2A: Fetch Actimise benchmark data for this sector
  const benchmarkRows = (context as any)?.sector
    ? await db.select().from(benchmarkDataTable).where(eq(benchmarkDataTable.sector, (context as any).sector)).limit(3)
    : [];
  const sectorBenchmark = benchmarkRows[0] ?? null;

  let totalCycleTime = 0;
  let totalHandleTime = 0;
  let totalWaitTime = 0;
  let valueAddCount = 0;
  let manualCount = 0;
  let bottleneckCount = 0;
  let reworkCount = 0;

  asisSteps.forEach(s => {
    totalHandleTime += s.handleTimeMinutes ?? 0;
    totalWaitTime += s.waitTimeMinutes ?? 0;
    if (s.isValueAdd) valueAddCount++;
    if (s.stepClass === "manual") manualCount++;
    if (s.isBottleneck) bottleneckCount++;
    if (s.isRework) reworkCount++;
  });
  totalCycleTime = totalHandleTime + totalWaitTime;

  const valueAddRatio = asisSteps.length > 0 ? valueAddCount / asisSteps.length : null;
  const manualStepRatio = asisSteps.length > 0 ? manualCount / asisSteps.length : null;

  const warnings: string[] = [];
  if (!context) warnings.push("No discovery context extracted");
  if (asisSteps.length === 0) warnings.push("No As-Is process steps captured");
  if (metrics.length === 0) warnings.push("No baseline metrics recorded");
  if (!transcript) warnings.push("No discovery interview transcript");
  const dataQualityWarning = warnings.length > 0 ? `Data quality issues: ${warnings.join("; ")}` : null;

  // Hard block: refuse to generate if there is literally no substantive data to analyse
  const hasSubstantiveData = asisSteps.length > 0 || (transcript && transcript.length > 50) || context;
  if (!hasSubstantiveData) {
    res.status(422).json({
      error: "insufficient_data",
      message: "The analysis cannot run because no process data has been captured yet. Complete the Capture phase (add process steps) and run a Discovery session before generating the diagnostic report.",
    });
    return;
  }

  const stepsJson = JSON.stringify(asisSteps.map(s => ({
    name: s.stepName,
    description: s.description,
    owner: s.ownerRole,
    system: s.systemTool,
    class: s.stepClass,
    type: s.stepType,
    handleTime: s.handleTimeMinutes,
    waitTime: s.waitTimeMinutes,
    isBottleneck: s.isBottleneck,
    isRework: s.isRework,
    isValueAdd: s.isValueAdd,
    isAutomationCandidate: s.isAutomationCandidate,
    painPoints: s.painPoints,
  })), null, 2);

  const computedMetrics = {
    totalCycleTimeMinutes: totalCycleTime,
    totalHandleTimeMinutes: totalHandleTime,
    totalWaitTimeMinutes: totalWaitTime,
    valueAddRatio,
    manualStepRatio,
    bottleneckCount,
    reworkCount,
    stepCount: asisSteps.length,
  };

  // Deterministic inefficiency score — weighted formula (Part 2)
  const scoreComponents = {
    manualStepPenalty: manualStepRatio != null ? Math.round(manualStepRatio * 30) : 0,
    bottleneckPenalty: Math.min(bottleneckCount * 8, 24),
    reworkPenalty: Math.min(reworkCount * 6, 18),
    valueAddBonus: valueAddRatio != null ? Math.round((1 - valueAddRatio) * 18) : 9,
    waitTimePenalty: (totalWaitTime > 0 && totalHandleTime > 0)
      ? Math.min(Math.round((totalWaitTime / (totalWaitTime + totalHandleTime)) * 10), 10) : 0,
  };
  const deterministicScore = Math.min(
    scoreComponents.manualStepPenalty +
    scoreComponents.bottleneckPenalty +
    scoreComponents.reworkPenalty +
    scoreComponents.valueAddBonus +
    scoreComponents.waitTimePenalty,
    100
  );

  // Determine whether verified benchmark research data is available
  const hasResearchData = !!(research && (research.sectorBenchmarks || research.bestPractices || research.regulatoryContext || research.technologyLandscape));

  // Determine what cost/volume inputs are available for business case calculation
  const availableInputs: string[] = [];
  const missingInputs: string[] = [];
  asisSteps.forEach(s => { if ((s.handleTimeMinutes ?? 0) > 0) availableInputs.push("step handle-time data"); });
  asisSteps.forEach(s => { if ((s.waitTimeMinutes ?? 0) > 0) availableInputs.push("step wait-time data"); });
  if (totalCycleTime > 0) availableInputs.push(`total cycle time (${totalCycleTime} minutes)`);
  if (bottleneckCount > 0) availableInputs.push(`${bottleneckCount} bottleneck steps identified`);
  if (reworkCount > 0) availableInputs.push(`${reworkCount} rework loops identified`);
  metrics.forEach(m => availableInputs.push(`baseline metric: ${m.metricName} = ${m.currentValue}`));
  // Discovery quantification data (Part 1B)
  const hasDiscoveryVolume = !!(context as any)?.processVolume;
  const hasDiscoveryCycleTime = !!(context as any)?.estimatedCycleTime;
  const hasDiscoveryCost = !!(context as any)?.errorOrReworkRate || !!(context as any)?.estimatedCostImpact;
  if (hasDiscoveryVolume) availableInputs.push(`process volume from discovery: ${(context as any).processVolume}`);
  if (hasDiscoveryCycleTime) availableInputs.push(`estimated cycle time from discovery: ${(context as any).estimatedCycleTime}`);
  if (hasDiscoveryCost) availableInputs.push(`cost/rework indicator from discovery: ${(context as any).errorOrReworkRate || (context as any).estimatedCostImpact}`);
  // Deduplicate
  const uniqueInputs = [...new Set(availableInputs)];
  // What's typically needed for quantified business case
  const hasVolumeData = metrics.some((m: any) => /volume|count|case|transaction|per.*(month|week|year)/i.test(m.metricName ?? ""));
  const hasCostData = metrics.some((m: any) => /cost|rate|hourly|salary|spend/i.test(m.metricName ?? ""));
  if (!hasVolumeData && !hasDiscoveryVolume) missingInputs.push("annual/monthly transaction or case volume");
  if (!hasCostData && !hasDiscoveryCost) missingInputs.push("loaded hourly cost or FTE cost rate");
  if (!hasCostData && !hasVolumeData && !hasDiscoveryCost && !hasDiscoveryVolume) missingInputs.push("error or rework frequency with associated cost");
  const canQuantify = (hasVolumeData || hasDiscoveryVolume) && (hasCostData || hasDiscoveryCost) && (totalCycleTime > 0 || hasDiscoveryCycleTime);

  const prompt = `You are a senior management consultant writing a formal process diagnostic report for a client. You must produce TWO views of the analysis simultaneously: a plain-English executive summary, and a detailed technical breakdown for process analysts and IT stakeholders.

EVIDENCE INTEGRITY RULES — STRICTLY ENFORCED — violation of these rules is a critical error:
- NEVER invent market statistics, sector averages, benchmark figures, or competitor examples
- NEVER fabricate quantified business case figures unless the required cost/volume inputs are present in the data below
- NEVER present directional estimates as measured outcomes
- NEVER invent improvement percentages or ROI figures without a clear calculation basis from the provided data
- If market research data is NOT provided, state "External benchmark data has not been provided for this engagement" — do not substitute model knowledge
- If cost or volume inputs are missing, state what is missing — do not estimate around the gap
- Label all estimates clearly: use the estimateType field (quantified | scenario | insufficient_data)
- Business case figures must be traceable to inputs listed in AVAILABLE INPUTS below

LANGUAGE RULES — strictly enforced for all text fields:
- Write in British English throughout (use "analyse" not "analyze", "optimise" not "optimize", "organisation" not "organization", "recognise" not "recognize", "prioritise" not "prioritize")
- NEVER reference JSON field names, schema properties, or variable names in any text field (never write "isBottleneck: true", "manualStepRatio", "reworkCount", "handleTimeMinutes" — always translate to human language)
- NEVER include raw JSON, brackets, curly braces, or code notation in text fields
- Where a step is flagged as a bottleneck, write "the [Step Name] step is a bottleneck" — not "isBottleneck: true"
- Where 50% of steps are manual, write "half of the process steps are performed manually" — not "manualStepRatio = 0.5"
- Where data is missing, state this clearly in one plain sentence

COMPUTED PROCESS METRICS:
${JSON.stringify(computedMetrics, null, 2)}

PROCESS DEFINITION PACK (PDP) — official scoping of the process under analysis:
${procCtx ? JSON.stringify({
  processName: procCtx.processName,
  businessArea: procCtx.businessArea,
  caseObject: procCtx.caseObject,
  trigger: procCtx.processTrigger,
  endState: procCtx.endState,
  owner: procCtx.accountableOwner,
  rolesInvolved: procCtx.rolesInvolved,
  teamsInvolved: procCtx.teamsInvolved,
  approversReviewers: (procCtx as any).approversReviewers,
  systemsInUse: procCtx.systemsInUse,
  manualToolsUsed: procCtx.manualToolsUsed,
  secondaryObjects: (procCtx as any).secondaryObjects,
  objectRelationships: (procCtx as any).objectRelationships,
  supportingDocuments: (procCtx as any).supportingDocuments,
  scopeBoundaries: procCtx.scopeBoundaries,
  inScope: procCtx.inScope,
  outOfScope: procCtx.outOfScope,
  complianceRequirements: procCtx.complianceRequirements,
  evidenceGaps: procCtx.evidenceGaps,
  currentKPIs: procCtx.currentKPIs,
  targetKPIs: procCtx.targetKPIs,
  normalPathSummary: procCtx.normalPathSummary,
  exceptionPathSummary: procCtx.exceptionPathSummary,
  missingRolesToInterview: (procCtx as any).missingRolesToInterview,
  missingSystemsToCapture: (procCtx as any).missingSystemsToCapture,
  missingDocumentsToCollect: (procCtx as any).missingDocumentsToCollect,
}, null, 2) : "Not yet completed — process context PDP has not been filled in"}

CLIENT CONTEXT (Discovery):
${JSON.stringify(context ?? "Not provided")}

DISCOVERY QUANTIFICATION DATA (extracted from Discovery interview — use these as primary inputs for business case where baseline metrics are absent):
Process volume: ${(context as any)?.processVolume ?? "Not captured"}
Estimated cycle time: ${(context as any)?.estimatedCycleTime ?? "Not captured"}
Error/rework rate: ${(context as any)?.errorOrReworkRate ?? "Not captured"}
Estimated cost impact: ${(context as any)?.estimatedCostImpact ?? "Not captured"}
Programme sponsor: ${(context as any)?.programSponsor ?? "Not identified"}
Accountable owner: ${(context as any)?.accountableOwner ?? "Not identified"}
Regulatory context: ${(context as any)?.regulatoryContext ?? "Not captured"}
Scope (in): ${(context as any)?.scopeInScope ?? "Not formally defined"}
Scope (out): ${(context as any)?.scopeOutOfScope ?? "Not formally defined"}
Business case readiness: ${(context as any)?.businessCaseReadiness ?? "unknown"}

NOTE: Where Discovery quantification data is present above, use it in business case calculations. These are the client's own stated figures — they should be used alongside any computed metrics.

REGULATORY TRANSLATION REQUIREMENT: If regulatoryContext is present, every root cause description must include a regulatory consequence sentence in addition to the operational impact. This should connect the operational finding to the specific FCA obligation it creates risk against. Use precise regulatory language that a Compliance Director or COO would recognise.

Examples of the required regulatory translation:
- If root cause is ownership ambiguity at a compliance handoff: add 'Under SMCR, the absence of a clearly documented handoff and named accountable individual creates personal accountability risk for the Senior Manager whose Statement of Responsibilities covers this process area.'
- If root cause is hidden wait states in onboarding: add 'This delay may constitute unnecessary friction under FCA Consumer Duty's consumer support outcome, which requires the firm to demonstrate that clients can get the support they need without unreasonable delay.'
- If root cause is undocumented decision logic at an approval step: add 'Without a documented decision rule at this step, the firm cannot produce a consistent, auditable rationale for approval decisions — creating exposure in any FCA supervisory review or Subject Access Request.'
- If root cause is no systematic complaints acknowledgement: add 'This directly risks breaching FCA DISP 1.6.1R, which requires firms to acknowledge complaints within 3 business days. Systematic breach is reportable to the FCA and may result in supervisory action.'
- If root cause is backlogged KYC reviews: add 'Overdue periodic reviews breach the firm's obligations under the Money Laundering Regulations 2017. Operating with stale KYC on high-risk clients creates MLRO personal liability and FCA enforcement risk.'

Similarly, the whatWeFoundSummary for financial services clients should include one sentence connecting the most significant finding to its regulatory dimension — without being alarmist. Example: 'Beyond the operational cost, this gap creates a specific Consumer Duty risk: if the FCA asks how long your clients wait at each stage of onboarding and whether that wait is justified, the current process cannot answer that question.'

Apply the regulatory translation only when regulatoryContext is non-null and non-empty. When regulatoryContext is null, the existing prompt rules apply unchanged.

BUSINESS CASE CALCULATION PRIORITY: First check DISCOVERY QUANTIFICATION DATA above for volume, cycle time, and cost inputs. These are the client's own stated figures from the Discovery interview. If present, use them as primary inputs for the business case. Only fall back to 'insufficient_data' if neither the Discovery data nor the baseline metrics contain quantitative inputs.

BASELINE METRICS:
${JSON.stringify(metrics.length > 0 ? metrics : "None recorded")}

DISCOVERY TRANSCRIPT:
${transcript || "No transcript available"}

AS-IS PROCESS STEPS (${asisSteps.length} steps):
${stepsJson}

${research?.disclaimer ? `IMPORTANT: ${research.disclaimer}` : ""}
MARKET RESEARCH (VERIFIED EXTERNAL DATA):
${hasResearchData ? JSON.stringify(research, null, 2) : "NOT PROVIDED — no external benchmark data has been supplied for this engagement. Do NOT invent sector statistics, benchmark figures, or competitor examples. Benchmark fields must reflect this absence."}

ACTIMISE BENCHMARK DATABASE (real anonymised data from completed engagements):
${sectorBenchmark
  ? `Sector: ${sectorBenchmark.sector} | Sample: ${sectorBenchmark.sampleSize} engagement(s)
Avg inefficiency score: ${sectorBenchmark.avgInefficiencyScore ?? "n/a"}/100 | Avg steps: ${sectorBenchmark.avgStepCount ?? "n/a"}
Avg cycle time: ${sectorBenchmark.avgCycleTimeMinutes ? Math.round(sectorBenchmark.avgCycleTimeMinutes/60*10)/10+"h" : "n/a"} | Avg bottlenecks: ${sectorBenchmark.avgBottleneckCount ?? "n/a"} | Avg rework: ${sectorBenchmark.avgReworkCount ?? "n/a"}
Use these in clientVsBenchmark. Label benchmarkSource as "Actimise benchmark database (${sectorBenchmark.sampleSize} engagement${sectorBenchmark.sampleSize !== 1 ? "s" : ""})"`
  : "No Actimise benchmark data for this sector yet."}

CONSULTANT RESEARCH VALIDATION NOTES (manually verified by the lead consultant — treat as authoritative corrections to AI-generated market research):
${(context as any)?.consultantResearchNotes ? (context as any).consultantResearchNotes : "None provided"}

INTERNAL CONSULTANT NOTES (private working notes from the lead consultant — not visible to the client — use as additional context to inform findings, tone, and emphasis; do not quote or reference these notes directly in client-facing output):
${internalNotes ? internalNotes : "None recorded"}

AVAILABLE INPUTS FOR BUSINESS CASE (what has been captured and can be used in calculations):
${uniqueInputs.length > 0 ? uniqueInputs.join("\n- ") : "None — no timing or metric data has been captured yet"}

MISSING INPUTS FOR BUSINESS CASE (what is needed but not yet available):
${missingInputs.length > 0 ? missingInputs.join("\n- ") : "All core inputs present"}

QUANTIFICATION FEASIBILITY: ${canQuantify ? "Core inputs present — a scenario estimate is possible, but show all assumptions explicitly" : "Insufficient inputs — return estimateType: 'insufficient_data' and list what is needed"}

EVIDENCE GAPS — interviews, systems, and documents still outstanding (USE THESE to calibrate confidence levels and flag hypothesis-grade findings):
${procCtx ? (
  [
    (procCtx as any).missingRolesToInterview && `Missing roles to interview: ${(procCtx as any).missingRolesToInterview}`,
    (procCtx as any).missingSystemsToCapture && `Missing systems to capture data from: ${(procCtx as any).missingSystemsToCapture}`,
    (procCtx as any).missingDocumentsToCollect && `Documents not yet collected: ${(procCtx as any).missingDocumentsToCollect}`,
    (procCtx as any).approversReviewers && `Approvers and reviewers in this process: ${(procCtx as any).approversReviewers}`,
    (procCtx as any).secondaryObjects && `Secondary objects handled: ${(procCtx as any).secondaryObjects}`,
    (procCtx as any).objectRelationships && `Object relationships: ${(procCtx as any).objectRelationships}`,
    (procCtx as any).supportingDocuments && `Supporting documents used: ${(procCtx as any).supportingDocuments}`,
  ].filter(Boolean).join("\n") || "No evidence gaps documented"
) : "No process context — evidence gaps not captured"}
NOTE: Any root cause that depends on data from the above missing sources must be classified as confidenceLevel: "hypothesis". Root causes fully supported by available steps and evidence may be "proven" or "likely".

CAPTURE QUALITY INDICATORS:
Capture readiness score: ${(procCtx as any)?.captureStrengthScore ?? "Not assessed"}
Capture readiness label: ${(procCtx as any)?.captureStrengthLabel ?? "Unknown"}
${(procCtx as any)?.captureStrengthDetail ? `Detail: ${(procCtx as any).captureStrengthDetail}` : ""}

NOTE: Use the capture quality indicators above to calibrate root cause confidence levels. If the capture readiness score is low or the label indicates incomplete evidence, any root cause relying on step data should be classified as 'likely' at most, not 'proven'. Root causes supported only by the transcript or discovery data (not confirmed in Capture) should be 'hypothesis'.

IMPORTANT: The inefficiencyScore has been pre-calculated deterministically from the process metrics as ${deterministicScore}/100. Use exactly this value — do NOT modify it. Your task is to explain it, not recalculate it.

Return valid JSON with this exact structure. All text must be clean British business English:
{
  "whatWeFoundSummary": "<3-4 paragraphs DIRECTLY TO THE CLIENT. Rules: second person ('your process', 'your team'). Name specific steps from the AS-IS list above — never generic. No jargon: never write optimise/leverage/streamline/synergy/stakeholder alignment. Never write 'our analysis has identified' — state the finding directly. British English. BAD: 'Our analysis identified elevated manual step ratios indicating automation opportunity.' GOOD: 'The biggest problem we found is that nobody owns the handoff between your compliance team and operations. Cases sit waiting for someone to pick them up with no formal trigger, and that single gap accounts for the majority of your delays.' Structure: Para 1: Single most important finding — name the specific step or gap causing the most pain. Para 2: What the numbers show — use processVolume/estimatedCycleTime/score in plain English. Para 3: Second most important finding — one that will surprise the client. Para 4: One sentence on what the Design phase will address. FINANCIAL SERVICES ADDITION: If regulatoryContext is set, include in Paragraph 4 one plain sentence connecting the most important finding to its regulatory dimension. Write it the way a senior consultant would say it in a meeting — not as a legal warning. Example: 'And beyond the operational cost, this is the kind of gap that tends to come up in FCA supervisory visits — so fixing it has a compliance benefit as well as an efficiency one.'>",
  "inefficiencyScore": ${deterministicScore},
  "inefficiencyExplanation": "<2-3 plain sentences explaining the score — cite specific step names, no field names>",
  "keyObservations": [
    "<observation 1 — one clear sentence citing a specific step or pattern>",
    "<observation 2>",
    "<up to 6 total>"
  ],
  "automationOpportunities": [
    {
      "step": "<step name in Title Case — e.g. 'Send Welcome Email', 'Upload Supporting Documents', 'Copy Client Details Into CRM'>",
      "opportunity": "<one concise sentence describing what to automate and the expected benefit>"
    }
  ],
  "businessCaseEstimate": {
    "estimateType": "<one of: quantified | scenario | insufficient_data — use 'quantified' only if volume AND cost inputs are present; 'scenario' if timing data exists but volume/cost are missing; 'insufficient_data' if no meaningful inputs exist>",
    "confidence": "<one of: high | medium | low>",
    "observedInputs": ["<list inputs taken directly from the captured process data above — e.g. 'total cycle time: 85 minutes', 'bottleneck count: 3'>"],
    "assumedInputs": ["<list any inputs you are assuming because they were not supplied — each must be clearly flagged as assumed, with the value used — e.g. 'Assumed average handling time saving of 20% if bottleneck resolved (not measured)'>"],
    "missingInputs": ["<list inputs that are absent and preventing a reliable quantified estimate — from the MISSING INPUTS section above>"],
    "estimateSummary": "<the estimate narrative, OR if estimateType is 'insufficient_data': a plain statement of what cannot yet be estimated and what inputs would unlock it>",
    "workings": "<show the calculation logic or, if 'insufficient_data', show the formula that would apply once inputs are available>",
    "validationNote": "<what additional data collection would improve confidence — be specific>"
  },
  "benchmarkComparison": "${hasResearchData ? "1-2 sentences citing specific findings from the MARKET RESEARCH data provided above" : "State: 'External benchmark data has not been provided for this engagement. The comparison below uses computed process metrics only — no external benchmarks have been verified.'"}",
  "clientVsBenchmark": [
    {
      "kpi": "<KPI name — derive from what has actually been measured in the steps and metrics above>",
      "clientValue": "<compute from captured steps and baseline metrics only — state clearly how derived>",
      "benchmark": "${hasResearchData ? "benchmark figure from the supplied MARKET RESEARCH data only" : "'Not available — no external benchmark data has been supplied for this engagement'"}",
      "benchmarkSource": "${hasResearchData ? "'Supplied market research'" : "'Unverified — no benchmark data supplied'"}",
      "gap": "${hasResearchData ? "the gap, expressed in same unit as the KPI" : "'Cannot calculate — no verified benchmark'"}",
      "interpretation": "<1 sentence: what the client value tells us about their process — if no benchmark, interpret the client figure against its own context, not an invented norm>"
    }
  ],
  "rootCauses": [
    {
      "title": "<short root cause title — max 8 words>",
      "description": "<2-3 plain sentences describing the root cause and why it matters>",
      "symptomDescription": "<1-2 sentences describing the OBSERVABLE symptom that signalled this root cause — what does someone see happening that makes this a problem? E.g. 'Cases frequently re-enter the verification step after initially being marked complete, causing duplicated effort and extended cycle times.'>",
      "linkedSteps": "<comma-separated step names most affected>",
      "linkedStepNames": "<comma-separated step names most affected — same as linkedSteps>",
      "category": "<one of: process / technology / people / governance>",
      "rootCauseCategory": "<one of: ownership_ambiguity / too_many_handoffs / duplicate_data_entry / poor_system_integration / weak_standardisation / badly_placed_controls / poor_exception_handling / upstream_data_quality / hidden_wait_states / fragmented_communication>",
      "severity": "<one of: critical / high / medium / low — how severely this root cause degrades performance>",
      "confidenceLevel": "<one of: proven / likely / hypothesis — how well-evidenced this root cause is>",
      "impactedKpi": "<the primary KPI this root cause degrades, e.g. Cycle time / Error rate / Cost per case / Customer wait time>",
      "opportunityEstimateType": "<one of: directional_estimate | assumption_based | not_available — use 'directional_estimate' when process logic strongly implies improvement but no measured basis exists; 'assumption_based' only if step timing data directly supports a calculation (show the working in opportunitySize); 'not_available' if insufficient data to even estimate direction>",
      "opportunitySize": "<Directional language is required unless step timing data supports a specific calculation. For directional_estimate: write 'Likely material reduction in [KPI] if [root cause action] — magnitude not yet quantified'. For assumption_based: show the calculation basis explicitly ('If the [X]-minute wait at [step] is eliminated across all cases, cycle time reduces by [X] minutes per case'). For not_available: write 'Insufficient process data to size this opportunity at this stage'. NEVER invent percentage ranges.>",
      "expectedKpiEffect": "<Use directional language only unless step timing data directly supports a specific figure. Acceptable: 'Expected to reduce cycle time materially once duplicate data entry is eliminated', 'Likely improvement in throughput if approval bottleneck is removed — exact magnitude depends on volume data not yet captured'. NOT acceptable: 'could reduce cycle time by 20–30%' (invented range). If timing data supports a real calculation, show it explicitly.>",
      "linkedCanonicalStepKeys": [<array of step name strings from the AS-IS process steps list above that are directly implicated in this root cause — copy names exactly as given>],
      "regulatoryImplication": "<null if regulatoryContext is not set or if this root cause has no regulatory dimension. If regulatoryContext IS set AND this root cause has a regulatory dimension, write ONE plain sentence connecting this specific root cause to a concrete regulatory risk — e.g. 'Under SMCR, the absence of a documented handoff creates personal accountability risk for the named Senior Manager.' Write it as a senior consultant would say it in a meeting — direct, plain, not as a legal warning. Return null for root causes with no regulatory dimension.>",
      "sortOrder": <integer, 0 = highest severity, order by severity then opportunity>
    }
  ],
  "technicalDetail": {
    "metricsBreakdown": "<Detailed paragraph: explain each computed metric with the underlying calculation shown in plain English. Explain what the ratios mean and what they imply about the process. If values are zero or null, explain why (e.g. timing data not yet captured).>",
    "observationEvidence": [
      {
        "observation": "<repeat the key finding>",
        "evidence": "<the specific data points, step attributes, and transcript quotes that support this finding>",
        "methodology": "<how this conclusion was reached — what signals were combined>"
      }
    ],
    "rootCauseDetail": [
      {
        "title": "<same title as in summary>",
        "whyChain": "<Full 5-Whys chain written as numbered steps. Each step must be a complete sentence. Start with the observable symptom and drill to the systemic root cause.>",
        "dataEvidence": "<specific step names, metrics, and transcript quotes that evidence this root cause>",
        "linkedSteps": "<same as summary>"
      }
    ],
    "automationEvidence": [
      {
        "step": "<step name>",
        "indicators": "<what specific attributes of this step make it an automation candidate — be precise>",
        "implementationApproach": "<one paragraph: what tooling or approach would deliver this, what the integration points are, and what the estimated complexity is (low/medium/high)>",
        "estimatedBenefit": "<quantified or qualified benefit statement with stated assumptions>"
      }
    ],
    "businessCaseWorkings": "<Full paragraph with explicit assumptions, calculation methodology, and sensitivity. Show your working. State the confidence level and what additional data would sharpen the estimate.>",
    "dataQualityAssessment": "<Detailed assessment: what data was available, what was missing, how data gaps affected the analysis, and what to capture before the next analysis run to improve confidence.>"
  }
}`;

  const raw = await generateText("You are a management consultant AI. Produce grounded, evidence-based analysis.", prompt);

  let analysisData: Record<string, unknown> = {};
  let rootCauses: Array<Record<string, string>> = [];
  try {
    const jsonStr = extractJsonObject(raw);
    if (jsonStr) {
      analysisData = JSON.parse(jsonStr);
      rootCauses = (analysisData.rootCauses as Array<Record<string, string>>) ?? [];
      delete analysisData.rootCauses;
    }
  } catch {
    // Leave analysisData empty — individual fields will be null
  }

  const rawObservations = analysisData.keyObservations;
  const keyObservationsStr = Array.isArray(rawObservations)
    ? JSON.stringify(rawObservations)
    : typeof rawObservations === "string" ? rawObservations : null;

  const rawAuto = analysisData.automationOpportunities;
  const automationOpportunitiesStr = Array.isArray(rawAuto)
    ? JSON.stringify(rawAuto)
    : typeof rawAuto === "string" ? rawAuto : null;

  const technicalDetailObj = analysisData.technicalDetail ?? null;
  const technicalDetailStr = technicalDetailObj ? JSON.stringify(technicalDetailObj) : null;

  const plainValues = {
    engagementId: engId,
    inefficiencyScore: deterministicScore,
    inefficiencyExplanation: (analysisData.inefficiencyExplanation as string) ?? null,
    keyObservations: keyObservationsStr,
    automationOpportunities: automationOpportunitiesStr,
    businessCaseEstimate: analysisData.businessCaseEstimate
      ? (typeof analysisData.businessCaseEstimate === "object"
          ? JSON.stringify(analysisData.businessCaseEstimate)
          : (analysisData.businessCaseEstimate as string))
      : null,
    benchmarkComparison: (analysisData.benchmarkComparison as string) ?? null,
    clientVsBenchmark: Array.isArray(analysisData.clientVsBenchmark) ? JSON.stringify(analysisData.clientVsBenchmark) : (typeof analysisData.clientVsBenchmark === "string" ? analysisData.clientVsBenchmark : null),
    totalCycleTimeMinutes: totalCycleTime || null,
    totalHandleTimeMinutes: totalHandleTime || null,
    totalWaitTimeMinutes: totalWaitTime || null,
    valueAddRatio,
    manualStepRatio,
    bottleneckCount,
    reworkCount,
    dataQualityWarning,
    technicalDetail: technicalDetailStr,
    whatWeFoundSummary: (analysisData.whatWeFoundSummary as string) ?? null,
    isDraft: true,
    dataQualityGaps: null, // populated after root causes saved below
  };

  const resultValues = encryptFields(plainValues as any, ANALYSIS_FIELDS);

  const existing = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(analysisResultsTable).set(resultValues).where(eq(analysisResultsTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(analysisResultsTable).values(resultValues).returning();
  }

  // Null out FK references in design tables before deleting root causes
  await db.update(recommendationsTable)
    .set({ linkedRootCauseId: null } as any)
    .where(eq(recommendationsTable.engagementId, engId));
  await db.update(techRecommendationsTable)
    .set({ linkedRootCauseId: null } as any)
    .where(eq(techRecommendationsTable.engagementId, engId));
  await db.delete(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  for (let i = 0; i < rootCauses.length; i++) {
    const rc = rootCauses[i];
    const linkedCanonicalStepKeys = Array.isArray(rc.linkedCanonicalStepKeys) ? rc.linkedCanonicalStepKeys : null;
    await db.insert(rootCausesTable).values(encryptFields({
      engagementId: engId,
      title: rc.title ?? "Root Cause",
      description: rc.description ?? "",
      whyChain: rc.whyChain ?? null,
      linkedSteps: rc.linkedSteps ?? null,
      linkedStepNames: rc.linkedStepNames ?? rc.linkedSteps ?? null,
      category: rc.category ?? null,
      severity: rc.severity ?? null,
      confidenceLevel: rc.confidenceLevel ?? null,
      impactedKpi: rc.impactedKpi ?? null,
      opportunitySize: rc.opportunitySize ?? null,
      opportunityEstimateType: (["directional_estimate","assumption_based","not_available"].includes(rc.opportunityEstimateType ?? "") ? rc.opportunityEstimateType : "directional_estimate") as any,
      symptomDescription: rc.symptomDescription ?? null,
      rootCauseCategory: rc.rootCauseCategory ?? null,
      expectedKpiEffect: rc.expectedKpiEffect ?? null,
      linkedCanonicalStepKeys: linkedCanonicalStepKeys as any,
      regulatoryImplication: rc.regulatoryImplication ?? null,
      sortOrder: typeof rc.sortOrder === "number" ? rc.sortOrder : i,
    }, RC_FIELDS));
  }

  // Compute data quality gaps from saved root causes
  const insertedRCs = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  const decryptedInsertedRCs = decryptMany(insertedRCs, RC_FIELDS);
  const hypothesisRCs = decryptedInsertedRCs.filter((rc: any) => rc.confidenceLevel === "hypothesis");
  const stepsNoTiming = asisSteps.filter(s => !s.handleTimeMinutes && !s.waitTimeMinutes);
  const stepsNoOwner = asisSteps.filter(s => !(s as any).ownerRole && !(s as any).swimlane);
  const analysisGaps: string[] = [];
  if (hypothesisRCs.length > 0) {
    const affectedSteps = [...new Set(
      hypothesisRCs.flatMap((rc: any) => (rc.linkedStepNames ?? "").split(",").map((s: string) => s.trim()).filter(Boolean))
    )].slice(0, 4);
    analysisGaps.push(`${hypothesisRCs.length} root cause${hypothesisRCs.length > 1 ? "s are" : " is"} hypothesis-grade — additional evidence needed${affectedSteps.length > 0 ? ` for: ${affectedSteps.join(", ")}` : ""}`);
  }
  if (stepsNoTiming.length > 3) {
    analysisGaps.push(`${stepsNoTiming.length} steps have no timing data — adding handle/wait time estimates would enable a quantified business case`);
  }
  if (stepsNoOwner.length > 2) {
    analysisGaps.push(`${stepsNoOwner.length} steps have no owner or swimlane — assigning ownership strengthens governance recommendations`);
  }
  const dataQualityGapsStr = analysisGaps.length > 0 ? JSON.stringify(analysisGaps) : null;
  if (dataQualityGapsStr !== null) {
    const gapEncrypted = encryptFields({ dataQualityGaps: dataQualityGapsStr } as any, ["dataQualityGaps"] as any);
    await db.update(analysisResultsTable).set(gapEncrypted).where(eq(analysisResultsTable.engagementId, engId));
    result = { ...result, dataQualityGaps: dataQualityGapsStr } as any;
  }

  // Generate hypothesis questions (2C) — fire async after response is sent
  const hypothesisRCsForQs = insertedRCs.filter((rc: any) => rc.confidenceLevel === "hypothesis");
  (async () => {
    for (const hrc of hypothesisRCsForQs) {
      try {
        const d = decryptFields(hrc, RC_FIELDS) as any;
        const qRaw = await generateText(
          "You are a management consultant. Return ONLY a JSON array of strings — no other text.",
          `For this hypothesis-grade root cause that is unproven, write exactly 2-3 specific, targeted questions a consultant should ask in the next client session to confirm or disprove it.\n\nRoot cause: "${d.title}"\nDescription: "${d.description}"\n\nReturn ONLY a JSON array of 2-3 question strings. Example: ["Question 1?", "Question 2?"]`
        );
        const arrMatch = qRaw.match(/\[[\s\S]*?\]/);
        if (arrMatch) {
          await db.update(rootCausesTable)
            .set(encryptFields({ hypothesisQuestions: arrMatch[0] } as any, ["hypothesisQuestions"] as any))
            .where(eq(rootCausesTable.id, hrc.id));
        }
      } catch { /* non-critical — silently skip */ }
    }
  })();

  res.json(decryptFields(result, ANALYSIS_FIELDS));
});

router.get("/analysis/:engId/root-causes", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const rcs = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)).orderBy(asc(rootCausesTable.createdAt));
  res.json(decryptMany(rcs, RC_FIELDS));
});

router.post("/analysis/:engId/root-causes", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateRootCauseBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rc] = await db.insert(rootCausesTable).values(encryptFields({ engagementId: engId, ...parsed.data } as any, RC_FIELDS)).returning();
  res.status(201).json(decryptFields(rc, RC_FIELDS));
});

router.patch("/analysis/:engId/root-causes/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateRootCauseBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rc] = await db.update(rootCausesTable).set(encryptFields(parsed.data as any, RC_FIELDS)).where(eq(rootCausesTable.id, id)).returning();
  if (!rc) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(rc, RC_FIELDS));
});

router.delete("/analysis/:engId/root-causes/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(rootCausesTable).where(eq(rootCausesTable.id, id));
  res.sendStatus(204);
});

// 2A — Client feedback on root causes
router.post("/analysis/:engId/root-causes/:id/client-feedback", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { response, comment } = req.body;
  if (!["accurate", "partial", "inaccurate"].includes(response)) {
    res.status(400).json({ error: "response must be accurate | partial | inaccurate" }); return;
  }
  const encrypted = encryptFields({ clientFeedbackComment: comment ?? null } as any, ["clientFeedbackComment"] as any);
  const [updated] = await db.update(rootCausesTable)
    .set({ clientFeedbackResponse: response, ...encrypted })
    .where(eq(rootCausesTable.id, id))
    .returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(updated, RC_FIELDS));
});

// Evidence drilldown — fetch linked evidence sources for a root cause
router.get("/analysis/:engId/root-causes/:id/evidence", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [rc] = await db.select().from(rootCausesTable).where(eq(rootCausesTable.id, id));
  if (!rc) { res.status(404).json({ error: "Not found" }); return; }
  const linkedIds: number[] = Array.isArray(rc.linkedEvidenceIds) ? (rc.linkedEvidenceIds as number[]) : [];
  const allSources = await db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId));
  const linkedSources = allSources.filter(s => linkedIds.includes(s.id));
  const availableSources = allSources.filter(s => !linkedIds.includes(s.id));
  res.json({ linkedSources, availableSources, linkedIds });
});

// Evidence drilldown — update linked evidence IDs for a root cause
router.post("/analysis/:engId/root-causes/:id/evidence/link", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { linkedEvidenceIds } = req.body as { linkedEvidenceIds: number[] };
  if (!Array.isArray(linkedEvidenceIds)) { res.status(400).json({ error: "linkedEvidenceIds must be an array" }); return; }
  const [rc] = await db.update(rootCausesTable)
    .set({ linkedEvidenceIds })
    .where(eq(rootCausesTable.id, id))
    .returning();
  if (!rc) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ id: rc.id, linkedEvidenceIds: rc.linkedEvidenceIds });
});

// ═══════════════════════════════════════════════════════════════════════════════
// AS-IS SNAPSHOT — layered view of the current-state process
// ═══════════════════════════════════════════════════════════════════════════════

// GET — retrieve existing AS-IS snapshot
router.get("/analysis/:engId/asis-snapshot", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [snapshot] = await db.select().from(asisSnapshotTable).where(eq(asisSnapshotTable.engagementId, engId));
  res.json({ snapshot: snapshot ?? null });
});

// POST — generate or regenerate the AS-IS snapshot
router.post("/analysis/:engId/asis-snapshot/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [rawSteps, rawProcCtx, rawClientCtx, rawTraces, rawVariants, rawEvidenceSources, rawConflicts, rawRootCauses, rawGaps] = await Promise.all([
    db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)).orderBy(asc(processStepsTable.sortOrder)),
    db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(tracesTable).where(eq(tracesTable.engagementId, engId)),
    db.select().from(variantsTable).where(eq(variantsTable.engagementId, engId)),
    db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId)),
    db.select().from(evidenceConflictsTable).where(eq(evidenceConflictsTable.engagementId, engId)),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
    db.select().from(captureGapsTable).where(eq(captureGapsTable.engagementId, engId)),
  ]);

  const asisSteps = decryptMany(rawSteps.filter(s => s.layer === "asis"), STEP_FIELDS);
  const procCtx = rawProcCtx[0] ? decryptFields(rawProcCtx[0], PROC_CTX_FIELDS) : null;
  const clientCtx = rawClientCtx[0] ? decryptFields(rawClientCtx[0], CTX_FIELDS) : null;

  if (!asisSteps.length) {
    res.status(400).json({ error: "No AS-IS process steps captured. Add steps in the Capture phase first." });
    return;
  }

  // ── Compute aggregate statistics ─────────────────────────────────────────────
  const totalSteps = asisSteps.length;
  const manualSteps = asisSteps.filter((s: any) => s.stepClass === "manual").length;
  const automatedSteps = asisSteps.filter((s: any) => s.stepClass === "automated").length;
  const decisionPoints = asisSteps.filter((s: any) => s.stepType === "decision" || s.stepClass === "decision").length;
  const handoffs = asisSteps.filter((s: any) => (s.pathType === "handoff" || s.stepType === "handoff") && s.swimlane).length;
  const bottleneckCount = asisSteps.filter((s: any) => s.isBottleneck).length;
  const reworkLoopCount = asisSteps.filter((s: any) => s.isRework).length;
  const totalCycleTime = asisSteps.reduce((s: number, st: any) => s + ((st.handleTimeMinutes ?? 0) + (st.waitTimeMinutes ?? 0)), 0);
  const totalWaitTime = asisSteps.reduce((s: number, st: any) => s + (st.waitTimeMinutes ?? 0), 0);

  // ── Build evidence matrix ─────────────────────────────────────────────────────
  const evidenceMatrix = asisSteps.map((s: any) => {
    const hasOwner = !!(s.ownerRole?.trim() || s.swimlane?.trim());
    const hasSystem = !!(s.systemTool?.trim());
    const hasTiming = (s.handleTimeMinutes ?? 0) > 0 || (s.waitTimeMinutes ?? 0) > 0;
    const hasSource = !!(s.evidenceSource?.trim());
    const hasPainPoints = !!(s.painPoints?.trim());
    const evidenceCount = [hasOwner, hasSystem, hasTiming, hasSource, hasPainPoints].filter(Boolean).length;
    const rawStatus = s.evidenceStatus ?? "inferred";
    const observedVsInferred: "observed" | "partially_evidenced" | "inferred" =
      (rawStatus === "observed" || rawStatus === "confirmed") ? "observed" :
      (evidenceCount >= 2 || rawStatus === "transcript_supported") ? "partially_evidenced" :
      "inferred";
    const confidence: "high" | "medium" | "low" = s.confidenceScore
      ? (s.confidenceScore >= 0.8 ? "high" : s.confidenceScore >= 0.5 ? "medium" : "low")
      : (evidenceCount >= 4 ? "high" : evidenceCount >= 2 ? "medium" : "low");
    const provenanceNote =
      hasSource ? `Sourced from: ${s.evidenceSource}` :
      hasTiming && hasOwner ? `Timing and ownership observed (${(s.handleTimeMinutes ?? 0) + (s.waitTimeMinutes ?? 0)} min total, owned by ${s.ownerRole ?? s.swimlane})` :
      hasTiming ? `Timing data captured (${(s.handleTimeMinutes ?? 0) + (s.waitTimeMinutes ?? 0)} min total) — owner not documented` :
      hasOwner ? `Ownership recorded (${s.ownerRole ?? s.swimlane}) — no timing or source document` :
      "No direct evidence — step inferred from process description or context";
    return {
      stepId: s.id,
      label: s.stepName,
      evidenceStatus: rawStatus,
      observedVsInferred,
      confidence,
      sourceCount: Array.isArray(s.linkedSourceIds) ? s.linkedSourceIds.length : (hasSource ? 1 : 0),
      isBottleneck: s.isBottleneck,
      isRework: s.isRework,
      pathType: s.pathType ?? "normal",
      lastConfirmedDate: s.updatedAt ? new Date(s.updatedAt).toISOString().split("T")[0] : null,
      provenanceNote,
    };
  });

  const observedCount = evidenceMatrix.filter((e: any) => ["observed","confirmed","transcript_supported"].includes(e.evidenceStatus)).length;
  const evidenceSummary = `${observedCount} of ${totalSteps} steps have direct evidence. ${Math.round((observedCount / totalSteps) * 100)}% of the process is evidenced from primary sources.`;

  // ── Build diagnostic highlights ───────────────────────────────────────────────
  const diagnosticHighlights: any[] = [];
  if (bottleneckCount > 0) {
    const bottleneckSteps = asisSteps.filter((s: any) => s.isBottleneck).map((s: any) => s.stepName);
    diagnosticHighlights.push({
      type: "bottleneck_cluster", label: `${bottleneckCount} Bottleneck${bottleneckCount > 1 ? "s" : ""} Identified`,
      description: `Steps causing delays or queues: ${bottleneckSteps.slice(0, 3).join(", ")}${bottleneckCount > 3 ? ` +${bottleneckCount - 3} more` : ""}`,
      severity: bottleneckCount >= 3 ? "high" : "medium",
    });
  }
  if (reworkLoopCount > 0) {
    const reworkSteps = asisSteps.filter((s: any) => s.isRework).map((s: any) => s.stepName);
    diagnosticHighlights.push({
      type: "rework_loop", label: `${reworkLoopCount} Rework Loop${reworkLoopCount > 1 ? "s" : ""}`,
      description: `Steps where work recycles or is repeated: ${reworkSteps.slice(0, 3).join(", ")}`,
      severity: reworkLoopCount >= 3 ? "high" : "medium",
    });
  }
  if (rawConflicts.filter(c => c.status === "open").length > 0) {
    const openCount = rawConflicts.filter(c => c.status === "open").length;
    diagnosticHighlights.push({
      type: "evidence_conflict", label: `${openCount} Unresolved Evidence Conflict${openCount > 1 ? "s" : ""}`,
      description: "Contradictory evidence sources suggest process may operate differently to how it was described. Resolve before finalising the AS-IS model.",
      severity: "high",
    });
  }
  if (rawVariants.length > 1) {
    diagnosticHighlights.push({
      type: "variant_complexity", label: `${rawVariants.length} Process Variants Identified`,
      description: `The process has ${rawVariants.length} distinct paths. The main path accounts for ${Math.round((rawVariants.find(v => v.pathType === "main_path")?.frequency ?? 0) * 100)}% of cases.`,
      severity: rawVariants.length >= 4 ? "high" : "medium",
    });
  }

  // ── Part 3D: Disputed steps ───────────────────────────────────────────────────
  const disputedSteps = rawSteps.filter(s => s.layer === "asis" && (s as any).classificationDisputed);
  const disputedStr = disputedSteps.length > 0
    ? `\nDISPUTED CLASSIFICATIONS (${disputedSteps.length} steps — consultant has questioned the AI classification):\n${disputedSteps.map((s: any) => `- "${s.stepName}": ${s.classificationDisputeNote ?? "No note provided"}`).join("\n")}`
    : "";

  // ── Part 4E: Open capture gaps ───────────────────────────────────────────────
  const decryptedGaps = decryptMany(rawGaps, GAP_FIELDS);
  const openGaps = (decryptedGaps as any[]).filter(g => g.status === "open");
  const openGapsStr = openGaps.length > 0
    ? `\nOPEN EVIDENCE GAPS (${openGaps.length} unresolved — these reduce confidence in the analysis):\n${openGaps.map((g: any) => `- [${(g.severity ?? "medium").toUpperCase()}] ${g.area}: ${g.gapDescription ?? ""}`).join("\n")}`
    : "";

  // ── AI generation: executive summary + executive steps ───────────────────────
  const stepsForAI = asisSteps.slice(0, 30).map((s: any, i: number) =>
    `${i + 1}. ${s.stepName}${s.ownerRole ? ` [${s.ownerRole}]` : ""}${s.systemTool ? ` via ${s.systemTool}` : ""}${s.isBottleneck ? " ⚠️bottleneck" : ""}${s.isRework ? " 🔁rework" : ""}${(s as any).classificationDisputed ? " ⚡disputed" : ""}`
  ).join("\n");

  // ── Part 5D: Variant intent in the analysis prompt ────────────────────────────
  const variantStr = rawVariants.length > 0
    ? rawVariants.map((v: any) => {
        const intentTag = v.variantIntent ? ` [${v.variantIntent}]` : "";
        const elimTag = v.shouldBeEliminated ? " — CONSULTANT RECOMMENDS ELIMINATION" : "";
        const mgmtTag = !v.isKnownToManagement && v.isKnownToManagement !== null ? " — NOT KNOWN TO MANAGEMENT" : "";
        return `- ${v.name}${intentTag}: ${Math.round((v.frequency ?? 0) * 100)}% of cases${elimTag}${mgmtTag}`;
      }).join("\n")
    : "No variants yet identified";

  const systemPrompt = `You are an expert process analyst generating an executive-layer AS-IS process snapshot for a business process intelligence platform. Be precise, insightful, and strategic. British English. No padding.`;

  const userPrompt = `Process: "${(procCtx as any)?.processName ?? clientCtx?.targetProcess ?? "Unknown"}"
Case object: ${(procCtx as any)?.caseObject ?? "case"}
Trigger: ${(procCtx as any)?.processTrigger ?? "unknown"}
End state: ${(procCtx as any)?.endState ?? "unknown"}
Teams: ${(procCtx as any)?.teamsInvolved ?? "unknown"}
Systems: ${(procCtx as any)?.systemsInUse ?? "unknown"}

AS-IS steps (${totalSteps} total):
${stepsForAI}

Statistics: ${manualSteps} manual, ${automatedSteps} automated, ${bottleneckCount} bottlenecks, ${reworkLoopCount} rework loops
Estimated cycle time: ${totalCycleTime > 0 ? `${Math.round(totalCycleTime)} minutes` : "not measured"}
Trace variants: ${variantStr}${disputedStr}${openGapsStr}

Generate a JSON response with this exact structure:
{
  "executiveSummary": "3-4 sentence plain-language executive summary of the process as it currently operates, its scale, its key dysfunctions, and the opportunity",
  "executiveSteps": [{ "stage": "string", "label": "string", "notes": "string or null" }],
  "processCharacteristics": {
    "cycleTime": "string description e.g. '2–5 working days'",
    "handoffs": "string e.g. '4 team handoffs'",
    "touchpoints": "string e.g. '8 active touchpoints'",
    "automationLevel": "string e.g. 'Low — 80% manual'"
  },
  "keyDysfunctions": [{ "label": "string", "severity": "critical|high|medium|low", "description": "string" }]
}

Rules:
- executiveSteps: consolidate the ${totalSteps} steps into 8–12 logical stages (group related steps)
- keyDysfunctions: identify the top 3–5 systemic dysfunctions (not individual steps)
- All text: British English, professional, board-ready`;

  const rawJson = await generateText(systemPrompt, userPrompt, 1500);
  let aiData: any = {};
  try {
    aiData = extractJsonObject(rawJson) ?? {};
  } catch {}

  // ── Variant summary narrative ─────────────────────────────────────────────────
  let variantSummary = "";
  if (rawTraces.length > 0) {
    const mainPath = rawVariants.find(v => v.pathType === "main_path");
    const otherPaths = rawVariants.filter(v => v.pathType !== "main_path");
    variantSummary = mainPath
      ? `The main path (${Math.round((mainPath.frequency ?? 0) * 100)}% of cases) represents the nominal process flow.${otherPaths.length ? ` ${otherPaths.length} variant path${otherPaths.length > 1 ? "s" : ""} exist: ${otherPaths.map(v => `${v.name} (${Math.round((v.frequency ?? 0) * 100)}%)`).join(", ")}.` : ""}`
      : `${rawTraces.length} case traces have been identified across ${rawVariants.length} path variant${rawVariants.length !== 1 ? "s" : ""}.`;
  }

  // ── Upsert snapshot ───────────────────────────────────────────────────────────
  const snapshotData = {
    engagementId: engId,
    executiveSummary: aiData.executiveSummary ?? null,
    executiveSteps: aiData.executiveSteps ?? null,
    processCharacteristics: aiData.processCharacteristics ?? null,
    keyDysfunctions: aiData.keyDysfunctions ?? null,
    operationalSteps: asisSteps.map((s: any) => ({
      id: s.id, stepName: s.stepName, ownerRole: s.ownerRole, systemTool: s.systemTool,
      handleTimeMinutes: s.handleTimeMinutes, waitTimeMinutes: s.waitTimeMinutes,
      isBottleneck: s.isBottleneck, isRework: s.isRework, stepClass: s.stepClass,
      pathType: s.pathType, evidenceStatus: s.evidenceStatus, stage: s.stage,
    })),
    swimlaneOrder: [...new Set(asisSteps.map((s: any) => s.swimlane ?? s.ownerRole).filter(Boolean))],
    evidenceMatrix,
    evidenceSummary,
    diagnosticHighlights,
    variantSummary,
    totalSteps, manualSteps, automatedSteps, decisionPoints,
    handoffCount: handoffs, bottleneckCount, reworkLoopCount,
    estimatedCycleTimeMinutes: totalCycleTime > 0 ? totalCycleTime : null,
    estimatedWaitTimeMinutes: totalWaitTime > 0 ? totalWaitTime : null,
    isDraft: false,
  } as any;

  const existing = await db.select().from(asisSnapshotTable).where(eq(asisSnapshotTable.engagementId, engId));
  let snapshot: any;
  if (existing.length) {
    [snapshot] = await db.update(asisSnapshotTable).set({ ...snapshotData, generatedAt: new Date() }).where(eq(asisSnapshotTable.engagementId, engId)).returning();
  } else {
    [snapshot] = await db.insert(asisSnapshotTable).values(snapshotData).returning();
  }

  res.json({ snapshot });
});

// ── Client "What We Found" summary ────────────────────────────────────────────
router.get("/analysis/:engId/client-summary", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [rawAnalysis] = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  const analysis = rawAnalysis ? decryptFields(rawAnalysis, ANALYSIS_FIELDS) : null;
  if (!analysis) { res.json({ summary: null }); return; }

  const rawRootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)).orderBy(asc(rootCausesTable.createdAt));
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;

  const rawSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const asisSteps = rawSteps.filter(s => (s as any).layer === "asis");

  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));

  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId));

  const systemPrompt = `You are writing a short 'what we found' summary for a client who just had their business process analysed by Actimise. Write in warm, plain British English — no jargon, no technical terms. Maximum 4 sentences total.

Start with: 'In our Discovery session, you told us [mirror back their specific problem statement in their own language]. Our analysis of your [step count]-step [process name] confirms this — and has identified [root cause count] root causes behind it.'

Then for the top 2 root causes, write one sentence each connecting it to something the client actually described: 'You mentioned [specific thing from discovery context]. Our analysis shows this is caused by [root cause title in plain English] — [1 sentence plain English explanation of why this matters to them].'

End with: 'The [recommendation count] recommendations in your Design phase directly address these root causes.'

Use the client's exact language from their problem statement wherever possible. Never use consulting jargon.

CRITICAL — natural number handling: Never repeat precise decimal figures verbatim (e.g. "7.4 working days", "3.2 days", "61%"). Instead, translate them into how a human consultant would say them in conversation. Examples: "7.4 working days" → "over a week", "3.2 days" → "three days or more", "61%" → "fewer than two thirds", "38%" → "more than a third". Round and approximate — be descriptive, not statistical.`;

  const userPrompt = `Process name: ${eng?.title ?? "this process"}
Step count: ${asisSteps.length}
Root cause count: ${rootCauses.length}
Recommendation count: ${rawRecs.length}

Client problem statement: ${context?.problemStatement ?? "Not provided"}
Client pain points: ${context?.painPoints ?? "Not provided"}
Client business description: ${context?.businessDescription ?? "Not provided"}

Top root causes: ${rootCauses.slice(0, 3).map((rc: any, i: number) => `${i + 1}. ${rc.title}: ${rc.description ?? ""}`).join("\n")}`;

  try {
    const summary = await generateText(systemPrompt, userPrompt, 512);
    res.json({ summary: summary.trim() });
  } catch {
    res.json({ summary: null });
  }
});

// Inline edit of analysis result text fields (consultant override)
// ── Analysis report release ────────────────────────────────────────────────────
// GET: return current release state for the analysis result
router.get("/analysis/:engId/release", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [release] = await db.select().from(artefactReleasesTable)
    .where(and(
      eq(artefactReleasesTable.engagementId, engId),
      eq(artefactReleasesTable.artefactType, "analysis"),
    ));
  res.json({
    released: !!release && (release.visibility === "client" || release.status === "released"),
    release: release ?? null,
  });
});

// POST: release or un-release the analysis report to the client
router.post("/analysis/:engId/release", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { release: doRelease } = req.body as { release: boolean };

  const [result] = await db.select({ id: analysisResultsTable.id })
    .from(analysisResultsTable)
    .where(eq(analysisResultsTable.engagementId, engId));
  if (!result) { res.status(404).json({ error: "No analysis result found — run analysis first" }); return; }

  const newStatus = doRelease ? "released" : "reviewed";
  const newVisibility = doRelease ? "client" : "internal";

  const [existing] = await db.select().from(artefactReleasesTable)
    .where(and(
      eq(artefactReleasesTable.engagementId, engId),
      eq(artefactReleasesTable.artefactType, "analysis"),
    ));

  let record;
  if (existing) {
    const [updated] = await db.update(artefactReleasesTable)
      .set({ status: newStatus, visibility: newVisibility, updatedAt: new Date() })
      .where(eq(artefactReleasesTable.id, existing.id))
      .returning();
    record = updated;
  } else {
    const [inserted] = await db.insert(artefactReleasesTable)
      .values({
        engagementId: engId,
        artefactType: "analysis",
        artefactId: result.id,
        status: newStatus,
        visibility: newVisibility,
        requiresReview: true,
        autoReleaseEligible: false,
      })
      .returning();
    record = inserted;
  }

  res.json({ released: doRelease, release: record });
});

router.patch("/analysis/:engId/result", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const allowed = ["keyObservations", "automationOpportunities", "benchmarkComparison", "whatWeFoundSummary", "inefficiencyExplanation"] as const;
  const updates: Record<string, any> = {};
  for (const k of allowed) {
    if (req.body[k] !== undefined) updates[k] = req.body[k];
  }
  if (req.body.hiddenSections !== undefined && Array.isArray(req.body.hiddenSections)) {
    updates.hiddenSections = req.body.hiddenSections;
  }
  if (Object.keys(updates).length === 0) { res.status(400).json({ error: "No valid fields provided" }); return; }

  const existing = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(analysisResultsTable)
      .set(encryptFields(updates as any, ANALYSIS_FIELDS))
      .where(eq(analysisResultsTable.engagementId, engId)).returning();
  } else {
    res.status(404).json({ error: "No analysis result found — run analysis first" }); return;
  }
  res.json(decryptFields(result!, ANALYSIS_FIELDS));
});

export default router;
