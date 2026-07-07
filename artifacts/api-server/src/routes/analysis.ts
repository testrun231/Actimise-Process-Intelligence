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
import { generateText, getAiRuntimeDiagnostics, safeParseModelJson } from "../lib/ai";
import { CreateRootCauseBody, UpdateRootCauseBody } from "@workspace/api-zod";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";
import { checkAiRateLimit } from "../lib/ai-rate-limit";
import {
  buildBusinessCaseEstimate,
  clientSafeBusinessCase,
  parseBusinessCaseEstimate,
  type BusinessCaseCalculatorInputs,
  type BusinessCasePublishStatus,
} from "../lib/business-case-calculator";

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

type StepLike = Record<string, any>;
type AnalysisData = Record<string, any>;
type GeneratedRootCause = Record<string, any>;

type AnalysisCandidate = {
  analysisData: AnalysisData;
  rootCauses: GeneratedRootCause[];
  generationStatus: "model" | "model_repaired" | "model_with_fallback" | "fallback";
  usedFallback: boolean;
  repairedJson: boolean;
};

type AnalysisVisibilitySnapshot = {
  result: typeof analysisResultsTable.$inferSelect | null;
  rootCauses: (typeof rootCausesTable.$inferSelect)[];
  visibleResult: typeof analysisResultsTable.$inferSelect | null;
  visibleRootCauses: (typeof rootCausesTable.$inferSelect)[];
  status: {
    phaseReleased: boolean;
    reportReleased: boolean;
    hasResult: boolean;
    analysisComplete: boolean;
    hiddenSections: string[];
    rootCauseCount: number;
    visibleRootCauseCount: number;
    clientVisibleResult: boolean;
    clientVisibleComplete: boolean;
    blockers: string[];
  };
};

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function hasText(value: unknown): boolean {
  return text(value) !== null;
}

function textArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(v => typeof v === "string" ? v.trim() : "").filter(Boolean);
  const t = text(value);
  return t ? [t] : [];
}

function unique(values: unknown[]): string[] {
  return [...new Set(values.map(v => typeof v === "string" ? v.trim() : "").filter(Boolean))];
}

function sentenceJoin(parts: Array<string | null | undefined>): string {
  return parts.filter((p): p is string => Boolean(p && p.trim())).join(" ");
}

function listJoin(values: string[], fallback = "not captured"): string {
  if (values.length === 0) return fallback;
  if (values.length === 1) return values[0];
  return `${values.slice(0, -1).join(", ")} and ${values[values.length - 1]}`;
}

function formatPercent(value: number | null | undefined): string {
  return value == null ? "not measured" : `${Math.round(value * 100)}%`;
}

function formatMinutes(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "not measured";
  if (minutes >= 60 * 8) return `${Math.round((minutes / 60 / 8) * 10) / 10} working days`;
  if (minutes >= 60) return `${Math.round((minutes / 60) * 10) / 10} hours`;
  return `${Math.round(minutes)} minutes`;
}

function stepNames(steps: StepLike[], limit = 4): string[] {
  return steps.map(s => text(s.stepName)).filter((v): v is string => Boolean(v)).slice(0, limit);
}

function stepList(steps: StepLike[], fallbackSteps: StepLike[]): string {
  const names = stepNames(steps.length > 0 ? steps : fallbackSteps, 5);
  return names.length > 0 ? names.join(", ") : "Captured process steps";
}

function normaliseRootCauses(rootCauses: unknown[], fallbackSteps: StepLike[]): GeneratedRootCause[] {
  return rootCauses
    .filter((rc): rc is GeneratedRootCause => !!rc && typeof rc === "object")
    .map((rc, index) => {
      const linked = Array.isArray(rc.linkedCanonicalStepKeys)
        ? rc.linkedCanonicalStepKeys.map((v: unknown) => String(v)).filter(Boolean)
        : stepNames(fallbackSteps, 3);
      const linkedText = text(rc.linkedStepNames) ?? text(rc.linkedSteps) ?? (linked.join(", ") || stepList([], fallbackSteps));
      return {
        ...rc,
        title: text(rc.title) ?? `Root cause ${index + 1}`,
        description: text(rc.description) ?? "This issue is evidenced by the captured process data and should be validated with the process owner.",
        linkedSteps: linkedText,
        linkedStepNames: linkedText,
        category: text(rc.category) ?? "process",
        severity: text(rc.severity) ?? (index === 0 ? "high" : "medium"),
        confidenceLevel: text(rc.confidenceLevel) ?? "likely",
        impactedKpi: text(rc.impactedKpi) ?? "Cycle time",
        opportunityEstimateType: ["directional_estimate", "assumption_based", "not_available"].includes(text(rc.opportunityEstimateType) ?? "")
          ? text(rc.opportunityEstimateType)
          : "directional_estimate",
        opportunitySize: text(rc.opportunitySize) ?? "Likely material improvement if the root cause is addressed - magnitude not yet quantified.",
        expectedKpiEffect: text(rc.expectedKpiEffect) ?? "Expected to improve throughput and reduce avoidable waiting once the underlying issue is resolved.",
        symptomDescription: text(rc.symptomDescription) ?? "The captured process shows repeated delay, manual intervention or unclear ownership around the linked steps.",
        rootCauseCategory: text(rc.rootCauseCategory) ?? "hidden_wait_states",
        linkedCanonicalStepKeys: linked,
        regulatoryImplication: text(rc.regulatoryImplication),
        sortOrder: typeof rc.sortOrder === "number" ? rc.sortOrder : index,
      };
    })
    .filter(rc => hasText(rc.title) && hasText(rc.description));
}

function buildRootCause(input: {
  title: string;
  description: string;
  linkedSteps: StepLike[];
  fallbackSteps: StepLike[];
  category: string;
  rootCauseCategory: string;
  severity: string;
  confidenceLevel: string;
  impactedKpi: string;
  symptomDescription: string;
  opportunitySize: string;
  expectedKpiEffect: string;
  sortOrder: number;
  regulatoryImplication?: string | null;
}): GeneratedRootCause {
  const linkedNames = stepList(input.linkedSteps, input.fallbackSteps);
  const linkedKeys = stepNames(input.linkedSteps.length > 0 ? input.linkedSteps : input.fallbackSteps, 5);
  return {
    title: input.title,
    description: input.description,
    symptomDescription: input.symptomDescription,
    linkedSteps: linkedNames,
    linkedStepNames: linkedNames,
    category: input.category,
    rootCauseCategory: input.rootCauseCategory,
    severity: input.severity,
    confidenceLevel: input.confidenceLevel,
    impactedKpi: input.impactedKpi,
    opportunityEstimateType: "directional_estimate",
    opportunitySize: input.opportunitySize,
    expectedKpiEffect: input.expectedKpiEffect,
    linkedCanonicalStepKeys: linkedKeys,
    regulatoryImplication: input.regulatoryImplication ?? null,
    sortOrder: input.sortOrder,
  };
}

function buildDeterministicAnalysis(params: {
  asisSteps: StepLike[];
  context: any;
  procCtx: any;
  metrics: StepLike[];
  research: any;
  sectorBenchmark: any;
  deterministicScore: number;
  computedMetrics: Record<string, unknown>;
  totalCycleTime: number;
  totalHandleTime: number;
  totalWaitTime: number;
  valueAddRatio: number | null;
  manualStepRatio: number | null;
  bottleneckCount: number;
  reworkCount: number;
  uniqueInputs: string[];
  missingInputs: string[];
  canQuantify: boolean;
  hasResearchData: boolean;
}): { analysisData: AnalysisData; rootCauses: GeneratedRootCause[] } {
  const {
    asisSteps, context, procCtx, metrics, research, sectorBenchmark, deterministicScore,
    computedMetrics, totalCycleTime, totalHandleTime, totalWaitTime, valueAddRatio,
    manualStepRatio, bottleneckCount, reworkCount, uniqueInputs, missingInputs, canQuantify,
    hasResearchData,
  } = params;

  const processName = text(procCtx?.processName) ?? text(context?.targetProcess) ?? text(context?.processObject) ?? "the captured process";
  const problem = text(context?.problemStatement) ?? text(context?.painPoints);
  const systems = unique([
    ...asisSteps.map(s => s.systemTool),
    ...(typeof procCtx?.systemsInUse === "string" ? procCtx.systemsInUse.split(/,|;|\n/) : []),
  ]).filter(s => !/^none$/i.test(s));
  const owners = unique(asisSteps.map(s => s.ownerRole ?? s.swimlane ?? s.teamName));
  const bottleneckSteps = asisSteps.filter(s => s.isBottleneck || (s.waitTimeMinutes ?? 0) > 0);
  const reworkSteps = asisSteps.filter(s => s.isRework || (s.reworkRate ?? 0) > 0 || /rework|redo|repeat|chase|return/i.test(`${s.stepName} ${s.description} ${s.painPoints}`));
  const exceptionSteps = asisSteps.filter(s => /exception|drop|reject|missing|incomplete|declin|edd|escalat|chase|rework/i.test(`${s.pathType} ${s.pathLabel} ${s.exceptions} ${s.stepName} ${s.description} ${s.painPoints}`));
  const documentSteps = asisSteps.filter(s => /document|pack|missing|incomplete|ubo|kyc|evidence|proof/i.test(`${s.stepName} ${s.description} ${s.painPoints} ${s.exceptions}`));
  const automationSteps = asisSteps.filter(s => s.isAutomationCandidate || s.stepClass === "manual" || s.isBottleneck).slice(0, 5);
  const fallbackSteps = asisSteps.length > 0 ? asisSteps : [{ stepName: processName }];
  const topPainStep = bottleneckSteps[0] ?? reworkSteps[0] ?? exceptionSteps[0] ?? asisSteps[0];
  const manualPct = manualStepRatio != null ? Math.round(manualStepRatio * 100) : null;
  const valuePct = valueAddRatio != null ? Math.round(valueAddRatio * 100) : null;
  const mainFinding = topPainStep
    ? `The clearest pressure point is "${topPainStep.stepName}", where the captured evidence shows ${topPainStep.isBottleneck ? "a bottleneck" : topPainStep.isRework ? "rework" : "manual handling or delay"}.`
    : `The available evidence describes ${processName}, but the process still needs more captured steps before every finding can be fully evidenced.`;

  const keyObservations = [
    asisSteps.length > 0 ? `${asisSteps.length} AS-IS steps have been captured for ${processName}, giving enough structure to produce an initial diagnostic view.` : null,
    manualPct != null ? `${manualPct}% of captured steps are manual, which creates avoidable dependency on people, inboxes and handoffs.` : null,
    bottleneckCount > 0 ? `${bottleneckCount} bottleneck step${bottleneckCount === 1 ? "" : "s"} ${bottleneckCount === 1 ? "is" : "are"} visible, led by ${listJoin(stepNames(bottleneckSteps, 3))}.` : null,
    reworkCount > 0 || reworkSteps.length > 0 ? `${Math.max(reworkCount, reworkSteps.length)} rework signal${Math.max(reworkCount, reworkSteps.length) === 1 ? "" : "s"} appear in the process, mainly around ${listJoin(stepNames(reworkSteps, 3))}.` : null,
    systems.length > 1 ? `Work crosses ${systems.length} systems (${listJoin(systems.slice(0, 4))}), increasing the risk of duplicate entry and missed handoffs.` : null,
    totalCycleTime > 0 ? `The captured cycle time is ${formatMinutes(totalCycleTime)}, including ${formatMinutes(totalWaitTime)} of waiting time.` : null,
    problem ? `The client-described issue is consistent with the captured process evidence: ${problem}` : null,
  ].filter((v): v is string => Boolean(v)).slice(0, 6);

  while (keyObservations.length < 3) {
    keyObservations.push("The current evidence is sufficient for an initial diagnosis, but further timing, owner and volume data would strengthen confidence.");
  }

  const rootCauses: GeneratedRootCause[] = [];
  let sortOrder = 0;
  if (systems.length >= 2 || (manualPct ?? 0) >= 50) {
    rootCauses.push(buildRootCause({
      title: systems.length >= 2 ? "Fragmented system handoffs" : "Manual handling dominates the process",
      description: systems.length >= 2
        ? `The process crosses ${systems.length} systems without enough evidence of a single controlled workflow. This increases duplicate entry, missed handoffs and waiting between teams.`
        : "The process depends heavily on manual handling rather than controlled workflow or automated triggers. This makes performance dependent on individual follow-up rather than process design.",
      linkedSteps: asisSteps.filter(s => s.stepClass === "manual" || systems.includes(s.systemTool)).slice(0, 5),
      fallbackSteps,
      category: "technology",
      rootCauseCategory: systems.length >= 2 ? "poor_system_integration" : "duplicate_data_entry",
      severity: systems.length >= 3 || (manualPct ?? 0) >= 70 ? "high" : "medium",
      confidenceLevel: asisSteps.length >= 5 ? "likely" : "hypothesis",
      impactedKpi: "Cycle time",
      symptomDescription: "Work moves through multiple manual steps and systems, creating repeated handoffs and avoidable coordination effort.",
      opportunitySize: "Likely material reduction in cycle time if handoffs and duplicate data entry are removed - magnitude not yet quantified.",
      expectedKpiEffect: "Expected to reduce waiting time and improve throughput once core handoffs are controlled through workflow or integration.",
      sortOrder: sortOrder++,
    }));
  }
  if (bottleneckSteps.length > 0 || totalWaitTime > totalHandleTime) {
    rootCauses.push(buildRootCause({
      title: "Uncontrolled wait states",
      description: `Waiting time and bottleneck signals are concentrated around ${listJoin(stepNames(bottleneckSteps, 4))}. The process appears to pause because there is no strong trigger, SLA or queue ownership at these points.`,
      linkedSteps: bottleneckSteps,
      fallbackSteps,
      category: "process",
      rootCauseCategory: "hidden_wait_states",
      severity: bottleneckSteps.length >= 3 || totalWaitTime > totalHandleTime ? "high" : "medium",
      confidenceLevel: bottleneckSteps.some(s => s.isBottleneck) ? "proven" : "likely",
      impactedKpi: "Customer wait time",
      symptomDescription: "Cases sit at specific points in the flow rather than progressing continuously to the next activity.",
      opportunitySize: "Likely material reduction in customer wait time if queues, ownership and escalation triggers are made explicit.",
      expectedKpiEffect: "Expected to reduce elapsed cycle time by removing avoidable waiting between active work steps.",
      sortOrder: sortOrder++,
    }));
  }
  if (documentSteps.length > 0) {
    rootCauses.push(buildRootCause({
      title: "Upstream data quality gaps",
      description: `Document, KYC or evidence checks appear repeatedly in the captured journey around ${listJoin(stepNames(documentSteps, 4))}. This suggests the process accepts incomplete inputs and then spends effort correcting them later.`,
      linkedSteps: documentSteps,
      fallbackSteps,
      category: "process",
      rootCauseCategory: "upstream_data_quality",
      severity: documentSteps.length >= 3 ? "high" : "medium",
      confidenceLevel: documentSteps.length >= 2 ? "likely" : "hypothesis",
      impactedKpi: "First-time-right rate",
      symptomDescription: "The journey includes missing, incomplete, rejected or additional document handling rather than a clean pass through checks.",
      opportunitySize: "Likely material reduction in rework if input checks and client guidance are moved earlier in the process.",
      expectedKpiEffect: "Expected to improve first-time-right completion and reduce avoidable chase activity.",
      sortOrder: sortOrder++,
    }));
  }
  if (exceptionSteps.length > 0 || reworkSteps.length > 0) {
    rootCauses.push(buildRootCause({
      title: "Weak exception handling",
      description: `Exception and rework paths are visible around ${listJoin(stepNames([...exceptionSteps, ...reworkSteps], 4))}. These paths should be managed as designed routes, not informal detours that depend on someone noticing the case.`,
      linkedSteps: [...exceptionSteps, ...reworkSteps],
      fallbackSteps,
      category: "governance",
      rootCauseCategory: "poor_exception_handling",
      severity: exceptionSteps.length + reworkSteps.length >= 3 ? "high" : "medium",
      confidenceLevel: exceptionSteps.length + reworkSteps.length >= 2 ? "likely" : "hypothesis",
      impactedKpi: "Rework rate",
      symptomDescription: "Cases branch into missing-document, rejected, escalation or repeat paths without evidence of a consistently controlled route back to resolution.",
      opportunitySize: "Likely material reduction in rework and case leakage if exception routes are formalised with owners, triggers and end states.",
      expectedKpiEffect: "Expected to reduce rework loops and make exception cases easier to track through to closure.",
      sortOrder: sortOrder++,
    }));
  }
  if (owners.length <= 1 || asisSteps.some(s => !text(s.ownerRole) && !text(s.swimlane))) {
    rootCauses.push(buildRootCause({
      title: "Ownership is not explicit enough",
      description: "Several captured steps lack clear ownership or all work appears to sit with a narrow group. That makes it difficult to manage handoffs, escalation and accountability across the journey.",
      linkedSteps: asisSteps.filter(s => !text(s.ownerRole) && !text(s.swimlane)).slice(0, 5),
      fallbackSteps,
      category: "people",
      rootCauseCategory: "ownership_ambiguity",
      severity: "medium",
      confidenceLevel: "hypothesis",
      impactedKpi: "Throughput",
      symptomDescription: "The process record does not consistently show who owns each activity or who is accountable when work stalls.",
      opportunitySize: "Likely improvement in throughput if each step has a named role, service expectation and escalation route.",
      expectedKpiEffect: "Expected to reduce handoff delay and improve governance over stuck cases.",
      sortOrder: sortOrder++,
    }));
  }
  if (rootCauses.length === 0) {
    rootCauses.push(buildRootCause({
      title: "Evidence is not yet deep enough",
      description: "The captured data is sufficient to start diagnosis but not yet rich enough to isolate a specific systemic root cause with high confidence. The next best action is to add timing, ownership and exception evidence for the main journey.",
      linkedSteps: fallbackSteps,
      fallbackSteps,
      category: "governance",
      rootCauseCategory: "weak_standardisation",
      severity: "medium",
      confidenceLevel: "hypothesis",
      impactedKpi: "Diagnostic confidence",
      symptomDescription: "The report has too few confirmed timings, owners or evidence-backed path variants to separate symptoms from root causes.",
      opportunitySize: "Not available until more process evidence is captured.",
      expectedKpiEffect: "Expected to improve diagnostic confidence and recommendation quality once evidence gaps are closed.",
      sortOrder: sortOrder++,
    }));
  }

  const automationOpportunities = (automationSteps.length > 0 ? automationSteps : fallbackSteps).slice(0, 5).map((s: StepLike) => ({
    step: text(s.stepName) ?? processName,
    opportunity: s.isAutomationCandidate
      ? `Automate the handoff, validation or notification logic around ${text(s.stepName) ?? "this step"} so cases progress without manual chasing.`
      : `Review ${text(s.stepName) ?? "this step"} for workflow automation, standard prompts or system-triggered follow-up to reduce manual effort.`,
  }));

  const businessCaseEstimate = buildBusinessCaseEstimate({
    steps: asisSteps,
    metrics,
    context,
    processName,
    observedInputs: uniqueInputs.length > 0 ? uniqueInputs : [
      `${asisSteps.length} captured AS-IS steps`,
      `inefficiency score: ${deterministicScore}/100`,
      `manual steps: ${formatPercent(manualStepRatio)}`,
    ],
    publishStatus: "draft",
  });

  const benchmarkComparison = hasResearchData
    ? `Verified research has been captured for this engagement and should be used alongside the process metrics. ${text(research?.sectorBenchmarks) ?? text(research?.bestPractices) ?? "Review the research record before presenting external comparisons."}`
    : sectorBenchmark
      ? `No external market benchmark has been verified for this engagement. Actimise internal benchmark data for ${sectorBenchmark.sector} is available from ${sectorBenchmark.sampleSize} engagement${sectorBenchmark.sampleSize === 1 ? "" : "s"} and should be labelled as internal comparison data.`
      : "External benchmark data has not been provided for this engagement. The comparison below uses computed process metrics only - no external benchmarks have been verified.";

  const clientVsBenchmark = [
    {
      kpi: "Inefficiency score",
      clientValue: `${deterministicScore}/100`,
      benchmark: sectorBenchmark?.avgInefficiencyScore != null ? `${sectorBenchmark.avgInefficiencyScore}/100` : "Not available - no verified benchmark data supplied",
      benchmarkSource: sectorBenchmark ? `Actimise benchmark database (${sectorBenchmark.sampleSize} engagement${sectorBenchmark.sampleSize === 1 ? "" : "s"})` : "Unverified - no benchmark data supplied",
      gap: sectorBenchmark?.avgInefficiencyScore != null ? `${Math.round(deterministicScore - sectorBenchmark.avgInefficiencyScore)} points` : "Cannot calculate - no verified benchmark",
      interpretation: "The score reflects the captured mix of manual work, bottlenecks, rework and wait time.",
    },
    {
      kpi: "Manual step share",
      clientValue: formatPercent(manualStepRatio),
      benchmark: "Not available - no verified benchmark data supplied",
      benchmarkSource: "Process metrics only",
      gap: "Cannot calculate - no verified benchmark",
      interpretation: "A high manual share usually indicates avoidable handoffs, re-keying or queue dependency.",
    },
  ];

  const technicalDetail = {
    metricsBreakdown: `The deterministic score is ${deterministicScore}/100. It is based on ${asisSteps.length} captured steps, ${formatPercent(manualStepRatio)} manual work, ${bottleneckCount} bottleneck steps, ${reworkCount} rework loops and ${formatMinutes(totalWaitTime)} of waiting time.`,
    observationEvidence: keyObservations.map(observation => ({
      observation,
      evidence: `Evidence comes from captured AS-IS steps, timing fields, owner/system fields and process flags. Key linked steps include ${listJoin(stepNames(fallbackSteps, 5))}.`,
      methodology: "The finding combines deterministic process metrics with visible step-level evidence rather than relying on unsupported benchmark assumptions.",
    })),
    rootCauseDetail: rootCauses.map(rc => ({
      title: rc.title,
      whyChain: `1. The observable symptom is: ${rc.symptomDescription} 2. This creates delay, rework or manual coordination. 3. The underlying control is missing or weak. 4. The process therefore depends on individual follow-up rather than designed flow. 5. The systemic root cause is ${rc.title}.`,
      dataEvidence: rc.linkedStepNames,
      linkedSteps: rc.linkedStepNames,
    })),
    automationEvidence: automationOpportunities.map((op: any) => ({
      step: op.step,
      indicators: "Manual handling, handoff dependency, bottleneck status or repeated follow-up in the captured process.",
      implementationApproach: "Start with workflow triggers and clear status updates before deeper integration. Integration complexity should be confirmed during Design.",
      estimatedBenefit: "Expected to reduce manual follow-up and improve case throughput; exact benefit requires validated volume and effort data.",
    })),
    businessCaseWorkings: businessCaseEstimate.workings,
    dataQualityAssessment: missingInputs.length > 0
      ? `The diagnosis is suitable for prioritisation, but the financial case needs more evidence: ${missingInputs.join(", ")}.`
      : "The analysis has enough baseline inputs for a first business case view, but benefits should still be validated with operational owners.",
  };

  const whatWeFoundSummary = [
    `${mainFinding} This is the part of your process most likely to be driving the visible friction in ${processName}.`,
    `The numbers point to a process health score of ${deterministicScore}/100. ${asisSteps.length > 0 ? `We reviewed ${asisSteps.length} captured steps, with ${formatPercent(manualStepRatio)} manual work and ${formatMinutes(totalCycleTime)} of captured cycle time.` : "The captured context gives enough signal for an initial view, but more step evidence will improve confidence."}`,
    systems.length > 1
      ? `A second important finding is that work crosses ${listJoin(systems.slice(0, 4))}. That creates a real risk of duplicated effort, missed updates and cases waiting between systems.`
      : `A second important finding is that exception and rework handling needs clearer control, especially around ${listJoin(stepNames([...exceptionSteps, ...reworkSteps], 3), "the main journey")}.`,
    "The Design phase should focus on removing the highest-friction handoffs first, then tightening exception routes and ownership so the improved process is easier to manage.",
  ].join("\n\n");

  return {
    analysisData: {
      whatWeFoundSummary,
      inefficiencyScore: deterministicScore,
      inefficiencyExplanation: sentenceJoin([
        `The score is ${deterministicScore}/100 because the captured process contains ${formatPercent(manualStepRatio)} manual work, ${bottleneckCount} bottleneck step${bottleneckCount === 1 ? "" : "s"} and ${reworkCount} rework loop${reworkCount === 1 ? "" : "s"}.`,
        totalCycleTime > 0 ? `Captured cycle time is ${formatMinutes(totalCycleTime)}, with ${formatMinutes(totalWaitTime)} spent waiting.` : "Timing data is still incomplete, so the score is weighted more heavily towards structure, manual work and visible exceptions.",
      ]),
      keyObservations,
      automationOpportunities,
      businessCaseEstimate,
      benchmarkComparison,
      clientVsBenchmark,
      technicalDetail,
      topOpportunities: automationOpportunities.map((op: any) => `${op.step}: ${op.opportunity}`).join("\n"),
      computedMetrics,
      totalHandleTime,
      totalWaitTime,
      valuePct,
      owners,
      metricsCaptured: metrics.length,
    },
    rootCauses: normaliseRootCauses(rootCauses, fallbackSteps),
  };
}

async function parseAnalysisJsonWithRepair(raw: string): Promise<{ value: AnalysisData | null; repairedJson: boolean; error?: string }> {
  const parsed = safeParseModelJson<AnalysisData>(raw, { expectedRoot: "object", contextLabel: "analysis generation" });
  if (parsed.ok) return { value: parsed.value, repairedJson: false };

  try {
    const repairedRaw = await generateText(
      "You repair malformed model JSON. Return only one valid JSON object and no commentary.",
      `Repair this output into valid JSON. Preserve all fields and values where possible. Do not invent new findings.\n\n${parsed.cleaned || parsed.preview}`,
      4096,
    );
    const repaired = safeParseModelJson<AnalysisData>(repairedRaw, { expectedRoot: "object", contextLabel: "analysis JSON repair" });
    if (repaired.ok) return { value: repaired.value, repairedJson: true };
    return { value: null, repairedJson: false, error: repaired.error };
  } catch (err) {
    return { value: null, repairedJson: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function mergeAnalysisWithFallback(parsed: AnalysisData | null, fallback: { analysisData: AnalysisData; rootCauses: GeneratedRootCause[] }, repairedJson: boolean, fallbackSteps: StepLike[]): AnalysisCandidate {
  if (!parsed) {
    return { ...fallback, generationStatus: "fallback", usedFallback: true, repairedJson };
  }
  const parsedRootCauses = normaliseRootCauses(Array.isArray(parsed.rootCauses) ? parsed.rootCauses : [], fallbackSteps);
  const data: AnalysisData = { ...fallback.analysisData };
  const fields = [
    "whatWeFoundSummary",
    "inefficiencyExplanation",
    "benchmarkComparison",
    "technicalDetail",
    "clientVsBenchmark",
    "automationOpportunities",
    "keyObservations",
  ];
  let usedFallback = parsedRootCauses.length === 0;
  for (const field of fields) {
    const value = parsed[field];
    const valid =
      Array.isArray(value) ? value.length > 0 :
      typeof value === "object" && value !== null ? Object.keys(value).length > 0 :
      hasText(value);
    if (valid) data[field] = value;
    else usedFallback = true;
  }
  data.inefficiencyScore = parsed.inefficiencyScore ?? fallback.analysisData.inefficiencyScore;
  return {
    analysisData: data,
    rootCauses: parsedRootCauses.length > 0 ? parsedRootCauses : fallback.rootCauses,
    generationStatus: usedFallback ? "model_with_fallback" : repairedJson ? "model_repaired" : "model",
    usedFallback,
    repairedJson,
  };
}

function validateAnalysisCandidate(candidate: AnalysisCandidate, processEvidenceCount: number): string[] {
  const issues: string[] = [];
  const data = candidate.analysisData;
  if (!hasText(data.whatWeFoundSummary)) issues.push("missing client summary");
  if (!hasText(data.inefficiencyExplanation)) issues.push("missing score explanation");
  if (textArray(data.keyObservations).length === 0) issues.push("missing key observations");
  if (textArray(data.automationOpportunities).length === 0 && !(Array.isArray(data.automationOpportunities) && data.automationOpportunities.length > 0)) issues.push("missing automation opportunities");
  if (!hasText(data.businessCaseEstimate) && !(data.businessCaseEstimate && typeof data.businessCaseEstimate === "object")) issues.push("missing business case estimate");
  if (!hasText(data.benchmarkComparison)) issues.push("missing benchmark/context comparison");
  if (processEvidenceCount > 0 && candidate.rootCauses.length === 0) issues.push("missing root causes");
  return issues;
}

function prepareAnalysisResultValues(params: {
  engId: number;
  analysisData: AnalysisData;
  rootCauses: GeneratedRootCause[];
  deterministicScore: number;
  totalCycleTime: number;
  totalHandleTime: number;
  totalWaitTime: number;
  valueAddRatio: number | null;
  manualStepRatio: number | null;
  bottleneckCount: number;
  reworkCount: number;
  dataQualityWarning: string | null;
  asisSteps: StepLike[];
}) {
  const {
    engId,
    analysisData,
    rootCauses,
    deterministicScore,
    totalCycleTime,
    totalHandleTime,
    totalWaitTime,
    valueAddRatio,
    manualStepRatio,
    bottleneckCount,
    reworkCount,
    dataQualityWarning,
    asisSteps,
  } = params;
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

  return {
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
    clientVsBenchmark: Array.isArray(analysisData.clientVsBenchmark)
      ? JSON.stringify(analysisData.clientVsBenchmark)
      : typeof analysisData.clientVsBenchmark === "string" ? analysisData.clientVsBenchmark : null,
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
    dataQualityGaps: computeAnalysisGaps(rootCauses, asisSteps),
  };
}

async function persistAnalysisReplacement(params: {
  engId: number;
  plainValues: Record<string, any>;
  rootCauses: GeneratedRootCause[];
  asisSteps: StepLike[];
  analysisData: AnalysisData;
}) {
  const { engId, plainValues, rootCauses, asisSteps, analysisData } = params;
  const resultValues = encryptFields(plainValues as any, ANALYSIS_FIELDS);

  const { result, insertedRCs } = await db.transaction(async (tx) => {
    const existing = await tx.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
    let savedResult;
    if (existing[0]) {
      [savedResult] = await tx.update(analysisResultsTable).set(resultValues).where(eq(analysisResultsTable.engagementId, engId)).returning();
    } else {
      [savedResult] = await tx.insert(analysisResultsTable).values(resultValues).returning();
    }

    await tx.update(recommendationsTable)
      .set({ linkedRootCauseId: null } as any)
      .where(eq(recommendationsTable.engagementId, engId));
    await tx.update(techRecommendationsTable)
      .set({ linkedRootCauseId: null } as any)
      .where(eq(techRecommendationsTable.engagementId, engId));
    await tx.delete(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
    for (let i = 0; i < rootCauses.length; i++) {
      const rc = rootCauses[i];
      const linkedCanonicalStepKeys = Array.isArray(rc.linkedCanonicalStepKeys) ? rc.linkedCanonicalStepKeys : null;
      await tx.insert(rootCausesTable).values(encryptFields({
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
      } as any, RC_FIELDS as any));
    }
    const inserted = await tx.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
    return { result: savedResult, insertedRCs: inserted };
  });

  await refreshAsisSnapshotAfterAnalysis(engId, asisSteps, rootCauses, analysisData).catch(() => {});
  return { result, insertedRCs };
}

async function buildDeterministicRepairCandidate(engId: number) {
  const rawSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const steps = decryptMany(rawSteps, STEP_FIELDS);
  const asisSteps = steps.filter(s => s.layer === "asis");

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;

  const rawMetrics = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId));
  const metrics = decryptMany(rawMetrics, METRIC_FIELDS);

  const rawResearch = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));
  const research = rawResearch[0] ? decryptFields(rawResearch[0], RESEARCH_FIELDS) : null;

  const rawProcCtx = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId));
  const procCtx = rawProcCtx[0] ? decryptFields(rawProcCtx[0], PROC_CTX_FIELDS) : null;

  const benchmarkRows = (context as any)?.sector
    ? await db.select().from(benchmarkDataTable).where(eq(benchmarkDataTable.sector, (context as any).sector)).limit(3)
    : [];
  const sectorBenchmark = benchmarkRows[0] ?? null;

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
  const totalCycleTime = totalHandleTime + totalWaitTime;
  const valueAddRatio = asisSteps.length > 0 ? valueAddCount / asisSteps.length : null;
  const manualStepRatio = asisSteps.length > 0 ? manualCount / asisSteps.length : null;

  const warnings: string[] = [];
  if (!context) warnings.push("No discovery context extracted");
  if (asisSteps.length === 0) warnings.push("No As-Is process steps captured");
  if (metrics.length === 0) warnings.push("No baseline metrics recorded");
  const dataQualityWarning = warnings.length > 0 ? `Data quality issues: ${warnings.join("; ")}` : null;

  const hasSubstantiveData = asisSteps.length > 0 || !!context || !!procCtx;
  if (!hasSubstantiveData) {
    return {
      ok: false as const,
      status: 422,
      error: "insufficient_data",
      message: "Diagnose cannot be repaired because no process, discovery, or process-context evidence has been captured yet.",
    };
  }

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

  const hasResearchData = !!(research && (research.sectorBenchmarks || research.bestPractices || research.regulatoryContext || research.technologyLandscape));
  const availableInputs: string[] = [];
  const missingInputs: string[] = [];
  asisSteps.forEach(s => { if ((s.handleTimeMinutes ?? 0) > 0) availableInputs.push("step handle-time data"); });
  asisSteps.forEach(s => { if ((s.waitTimeMinutes ?? 0) > 0) availableInputs.push("step wait-time data"); });
  if (totalCycleTime > 0) availableInputs.push(`total cycle time (${totalCycleTime} minutes)`);
  if (bottleneckCount > 0) availableInputs.push(`${bottleneckCount} bottleneck steps identified`);
  if (reworkCount > 0) availableInputs.push(`${reworkCount} rework loops identified`);
  metrics.forEach(m => availableInputs.push(`baseline metric: ${m.metricName} = ${m.currentValue}`));
  const hasDiscoveryVolume = !!(context as any)?.processVolume;
  const hasDiscoveryCycleTime = !!(context as any)?.estimatedCycleTime;
  const hasDiscoveryCost = !!(context as any)?.errorOrReworkRate || !!(context as any)?.estimatedCostImpact;
  if (hasDiscoveryVolume) availableInputs.push(`process volume from discovery: ${(context as any).processVolume}`);
  if (hasDiscoveryCycleTime) availableInputs.push(`estimated cycle time from discovery: ${(context as any).estimatedCycleTime}`);
  if (hasDiscoveryCost) availableInputs.push(`cost/rework indicator from discovery: ${(context as any).errorOrReworkRate || (context as any).estimatedCostImpact}`);
  const uniqueInputs = [...new Set(availableInputs)];
  const hasVolumeData = metrics.some((m: any) => /volume|count|case|transaction|per.*(month|week|year)/i.test(m.metricName ?? ""));
  const hasCostData = metrics.some((m: any) => /cost|rate|hourly|salary|spend/i.test(m.metricName ?? ""));
  if (!hasVolumeData && !hasDiscoveryVolume) missingInputs.push("annual/monthly transaction or case volume");
  if (!hasCostData && !hasDiscoveryCost) missingInputs.push("loaded hourly cost or FTE cost rate");
  if (!hasCostData && !hasVolumeData && !hasDiscoveryCost && !hasDiscoveryVolume) missingInputs.push("error or rework frequency with associated cost");
  const canQuantify = (hasVolumeData || hasDiscoveryVolume) && (hasCostData || hasDiscoveryCost) && (totalCycleTime > 0 || hasDiscoveryCycleTime);

  const fallback = buildDeterministicAnalysis({
    asisSteps,
    context,
    procCtx,
    metrics,
    research,
    sectorBenchmark,
    deterministicScore,
    computedMetrics,
    totalCycleTime,
    totalHandleTime,
    totalWaitTime,
    valueAddRatio,
    manualStepRatio,
    bottleneckCount,
    reworkCount,
    uniqueInputs,
    missingInputs,
    canQuantify,
    hasResearchData,
  });
  const candidate: AnalysisCandidate = {
    analysisData: fallback.analysisData,
    rootCauses: fallback.rootCauses,
    generationStatus: "fallback",
    usedFallback: true,
    repairedJson: false,
  };
  const validationIssues = validateAnalysisCandidate(candidate, asisSteps.length);
  if (validationIssues.length > 0) {
    return {
      ok: false as const,
      status: 502,
      error: "analysis_repair_incomplete",
      message: `The deterministic repair did not produce enough usable content (${validationIssues.join(", ")}). No existing findings were overwritten.`,
      details: { validationIssues },
    };
  }

  const plainValues = prepareAnalysisResultValues({
    engId,
    analysisData: candidate.analysisData,
    rootCauses: candidate.rootCauses,
    deterministicScore,
    totalCycleTime,
    totalHandleTime,
    totalWaitTime,
    valueAddRatio,
    manualStepRatio,
    bottleneckCount,
    reworkCount,
    dataQualityWarning,
    asisSteps,
  });

  return {
    ok: true as const,
    candidate,
    asisSteps,
    plainValues,
  };
}

function computeAnalysisGaps(rootCauses: GeneratedRootCause[], asisSteps: StepLike[]): string | null {
  const hypothesisRCs = rootCauses.filter((rc: any) => rc.confidenceLevel === "hypothesis");
  const stepsNoTiming = asisSteps.filter(s => !s.handleTimeMinutes && !s.waitTimeMinutes);
  const stepsNoOwner = asisSteps.filter(s => !(s as any).ownerRole && !(s as any).swimlane);
  const analysisGaps: string[] = [];
  if (hypothesisRCs.length > 0) {
    const affectedSteps = [...new Set(
      hypothesisRCs.flatMap((rc: any) => (rc.linkedStepNames ?? "").split(",").map((s: string) => s.trim()).filter(Boolean))
    )].slice(0, 4);
    analysisGaps.push(`${hypothesisRCs.length} root cause${hypothesisRCs.length > 1 ? "s are" : " is"} hypothesis-grade - additional evidence needed${affectedSteps.length > 0 ? ` for: ${affectedSteps.join(", ")}` : ""}`);
  }
  if (stepsNoTiming.length > 3) {
    analysisGaps.push(`${stepsNoTiming.length} steps have no timing data - adding handle/wait time estimates would enable a quantified business case`);
  }
  if (stepsNoOwner.length > 2) {
    analysisGaps.push(`${stepsNoOwner.length} steps have no owner or swimlane - assigning ownership strengthens governance recommendations`);
  }
  return analysisGaps.length > 0 ? JSON.stringify(analysisGaps) : null;
}

async function refreshAsisSnapshotAfterAnalysis(engId: number, asisSteps: StepLike[], rootCauses: GeneratedRootCause[], analysisData: AnalysisData): Promise<void> {
  if (asisSteps.length === 0) return;
  const totalSteps = asisSteps.length;
  const manualSteps = asisSteps.filter((s: any) => s.stepClass === "manual").length;
  const automatedSteps = asisSteps.filter((s: any) => s.stepClass === "automated").length;
  const decisionPoints = asisSteps.filter((s: any) => s.stepType === "decision" || s.stepClass === "decision").length;
  const totalCycleTime = asisSteps.reduce((sum, s) => sum + ((s.handleTimeMinutes ?? 0) + (s.waitTimeMinutes ?? 0)), 0);
  const totalWaitTime = asisSteps.reduce((sum, s) => sum + (s.waitTimeMinutes ?? 0), 0);
  const bottleneckSteps = asisSteps.filter((s: any) => s.isBottleneck);
  const reworkSteps = asisSteps.filter((s: any) => s.isRework);
  const swimlaneOrder = unique(asisSteps.map((s: any) => s.swimlane ?? s.ownerRole));
  const operationalSteps = asisSteps.map((s: any) => ({
    id: s.id,
    stepName: s.stepName,
    ownerRole: s.ownerRole,
    systemTool: s.systemTool,
    handleTimeMinutes: s.handleTimeMinutes,
    waitTimeMinutes: s.waitTimeMinutes,
    isBottleneck: s.isBottleneck,
    isRework: s.isRework,
    stepClass: s.stepClass,
    pathType: s.pathType,
    evidenceStatus: s.evidenceStatus,
    stage: s.stage,
  }));
  const evidenceMatrix = asisSteps.map((s: any) => ({
    stepId: s.id,
    label: s.stepName,
    evidenceStatus: s.evidenceStatus ?? "inferred",
    observedVsInferred: ["observed", "confirmed", "transcript_supported"].includes(s.evidenceStatus) ? "observed" : "partially_evidenced",
    confidence: s.confidenceScore != null ? (s.confidenceScore >= 0.8 ? "high" : s.confidenceScore >= 0.5 ? "medium" : "low") : "medium",
    sourceCount: Array.isArray(s.linkedSourceIds) ? s.linkedSourceIds.length : 0,
    isBottleneck: s.isBottleneck,
    isRework: s.isRework,
    pathType: s.pathType ?? "normal",
    lastConfirmedDate: s.updatedAt ? new Date(s.updatedAt).toISOString().split("T")[0] : null,
    provenanceNote: s.evidenceSource ? `Sourced from: ${s.evidenceSource}` : "Derived from captured process evidence",
  }));
  const diagnosticHighlights = [
    ...rootCauses.slice(0, 5).map((rc: any) => ({
      type: "root_cause",
      label: rc.title,
      description: rc.description,
      severity: rc.severity ?? "medium",
      linkedStepNames: rc.linkedStepNames,
    })),
  ];
  const executiveSteps = asisSteps.slice(0, 12).map((s: any, index: number) => ({
    stage: s.stage ?? `Stage ${index + 1}`,
    label: s.stepName,
    notes: s.isBottleneck ? "Bottleneck" : s.isRework ? "Rework" : s.ownerRole ?? s.systemTool ?? null,
  }));
  const snapshotData = {
    engagementId: engId,
    executiveSummary: text(analysisData.whatWeFoundSummary)?.split(/\n{2,}/)[0] ?? text(analysisData.inefficiencyExplanation),
    executiveSteps,
    processCharacteristics: {
      cycleTime: formatMinutes(totalCycleTime),
      handoffs: `${Math.max(swimlaneOrder.length - 1, 0)} team handoff${swimlaneOrder.length === 2 ? "" : "s"}`,
      touchpoints: `${totalSteps} active touchpoint${totalSteps === 1 ? "" : "s"}`,
      automationLevel: manualSteps > automatedSteps ? `Low - ${Math.round((manualSteps / totalSteps) * 100)}% manual` : "Mixed automation",
    },
    keyDysfunctions: rootCauses.slice(0, 5).map((rc: any) => ({
      label: rc.title,
      severity: rc.severity ?? "medium",
      description: rc.description,
    })),
    operationalSteps,
    swimlaneOrder,
    evidenceMatrix,
    evidenceSummary: `${evidenceMatrix.length} captured steps available for review. ${bottleneckSteps.length} bottlenecks and ${reworkSteps.length} rework loops are flagged.`,
    diagnosticHighlights,
    variantSummary: "Path variants are inferred from captured process steps and exception or rework flags. Add event-log traces to quantify variant frequency.",
    totalSteps,
    manualSteps,
    automatedSteps,
    decisionPoints,
    handoffCount: Math.max(swimlaneOrder.length - 1, 0),
    bottleneckCount: bottleneckSteps.length,
    reworkLoopCount: reworkSteps.length,
    estimatedCycleTimeMinutes: totalCycleTime > 0 ? totalCycleTime : null,
    estimatedWaitTimeMinutes: totalWaitTime > 0 ? totalWaitTime : null,
    isDraft: false,
  } as any;
  const existing = await db.select().from(asisSnapshotTable).where(eq(asisSnapshotTable.engagementId, engId));
  if (existing.length) {
    await db.update(asisSnapshotTable).set({ ...snapshotData, generatedAt: new Date() }).where(eq(asisSnapshotTable.engagementId, engId));
  } else {
    await db.insert(asisSnapshotTable).values(snapshotData);
  }
}

function consultantRequestedClientPreview(req: any): boolean {
  const role = req.user?.role;
  const isConsultant = ["actimise_admin", "actimise_consultant"].includes(role);
  const raw = Array.isArray(req.query?.preview) ? req.query.preview[0] : req.query?.preview;
  return isConsultant && (raw === "1" || raw === "true");
}

function shouldReadAsClient(req: any): boolean {
  return !["actimise_admin", "actimise_consultant"].includes(req.user?.role) || consultantRequestedClientPreview(req);
}

function isAnalysisResultComplete(result: typeof analysisResultsTable.$inferSelect | null | undefined, rootCauseCount: number): boolean {
  return !!result &&
    rootCauseCount > 0 &&
    hasText(result.whatWeFoundSummary) &&
    hasText(result.inefficiencyExplanation) &&
    hasText(result.keyObservations) &&
    hasText(result.businessCaseEstimate) &&
    hasText(result.benchmarkComparison);
}

async function getAnalysisVisibilitySnapshot(engId: number, asClient: boolean): Promise<AnalysisVisibilitySnapshot> {
  const [[result], rootCauses, [eng], releases] = await Promise.all([
    db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)).orderBy(asc(rootCausesTable.createdAt)),
    db.select({ clientVisiblePhase: engagementsTable.clientVisiblePhase }).from(engagementsTable).where(eq(engagementsTable.id, engId)),
    db.select().from(artefactReleasesTable).where(eq(artefactReleasesTable.engagementId, engId)),
  ]);

  const phaseReleased = (eng?.clientVisiblePhase ?? 0) >= 3;
  const hiddenSections: string[] = (result?.hiddenSections as string[]) ?? [];
  const reportRelease = result
    ? releases.find(r => r.artefactType === "analysis" && r.artefactId === result.id) ??
      releases.find(r => r.artefactType === "analysis")
    : null;
  const reportReleased = result ? isClientVisible(result.isDraft, reportRelease ?? null) : false;
  const analysisComplete = isAnalysisResultComplete(result ?? null, rootCauses.length);

  let visibleResult: typeof result | null = result ?? null;
  let visibleRootCauses = rootCauses;
  const blockers: string[] = [];

  if (!result) blockers.push("No diagnostic report has been generated yet.");
  if (!phaseReleased) blockers.push("Phase not released to client.");
  if (result && !reportReleased) blockers.push("Report not released to client.");
  if (result && !analysisComplete) blockers.push("Analysis incomplete - re-run or repair Diagnose to generate root causes and report sections.");
  if (result && hiddenSections.includes("root_causes")) blockers.push("Root causes are hidden from the client.");

  if (asClient) {
    if (!phaseReleased || !reportReleased || !result) {
      visibleResult = null;
      visibleRootCauses = [];
    } else {
      visibleRootCauses = rootCauses.filter(rc => !rc.excludedFromReport);
      if (hiddenSections.includes("root_causes")) visibleRootCauses = [];
      if (hiddenSections.length > 0 && visibleResult) {
        const masked: Record<string, null> = {};
        if (hiddenSections.includes("assessment")) Object.assign(masked, { inefficiencyScore: null, inefficiencyExplanation: null });
        if (hiddenSections.includes("findings")) Object.assign(masked, { whatWeFoundSummary: null, keyObservations: null });
        if (hiddenSections.includes("automation")) masked.automationOpportunities = null;
        if (hiddenSections.includes("bizcase")) masked.businessCaseEstimate = null;
        if (hiddenSections.includes("context")) masked.benchmarkComparison = null;
        if (Object.keys(masked).length > 0) visibleResult = { ...visibleResult, ...masked };
      }
    }
  }

  if (result && rootCauses.length > 0 && rootCauses.every(rc => rc.excludedFromReport)) {
    blockers.push("All root causes are excluded from the client report.");
  }

  const clientVisibleResult = !!visibleResult;
  const clientVisibleComplete = isAnalysisResultComplete(visibleResult ?? null, visibleRootCauses.length);
  if (asClient && phaseReleased && reportReleased && result && !clientVisibleResult) {
    blockers.push("No client-visible diagnostic content is available.");
  }
  if (asClient && phaseReleased && reportReleased && result && clientVisibleResult && !clientVisibleComplete) {
    blockers.push("Client-visible diagnostic content is incomplete.");
  }

  return {
    result: result ?? null,
    rootCauses,
    visibleResult,
    visibleRootCauses,
    status: {
      phaseReleased,
      reportReleased,
      hasResult: !!result,
      analysisComplete,
      hiddenSections,
      rootCauseCount: rootCauses.length,
      visibleRootCauseCount: visibleRootCauses.length,
      clientVisibleResult,
      clientVisibleComplete,
      blockers: [...new Set(blockers)],
    },
  };
}

router.get("/analysis/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const asClient = shouldReadAsClient(req);
  const snapshot = await getAnalysisVisibilitySnapshot(engId, asClient);
  const result = snapshot.visibleResult ? decryptFields(snapshot.visibleResult, ANALYSIS_FIELDS) : null;
  if (asClient && result?.businessCaseEstimate) {
    result.businessCaseEstimate = clientSafeBusinessCase(result.businessCaseEstimate);
  }

  res.json({
    result,
    rootCauses: decryptMany(snapshot.visibleRootCauses, RC_FIELDS),
    visibility: snapshot.status,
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

  const aiDiagnostics = await getAiRuntimeDiagnostics();
  const analysisLogContext = {
    requestId: (req as any).id,
    userId: req.user?.userId,
    engagementId: engId,
    provider: aiDiagnostics.selectedProvider,
    model: aiDiagnostics.selectedModel,
    modelSource: aiDiagnostics.selectedModelSource,
    openAiBaseUrlConfigured: aiDiagnostics.openAiBaseUrlConfigured,
    openAiApiKeyConfigured: aiDiagnostics.openAiApiKeyConfigured,
  };
  console.info("[analysis/run] Starting diagnostic generation", analysisLogContext);

  let raw: string;
  try {
    raw = await generateText("You are a management consultant AI. Produce grounded, evidence-based analysis.", prompt);
  } catch (err: any) {
    console.error("[analysis/run] Diagnostic generation failed", {
      ...analysisLogContext,
      code: err?.code,
      status: err?.status,
      upstreamStatus: err?.upstreamStatus,
      upstreamCode: err?.upstreamCode,
    });
    throw err;
  }
  const parsed = await parseAnalysisJsonWithRepair(raw);
  const fallback = buildDeterministicAnalysis({
    asisSteps,
    context,
    procCtx,
    metrics,
    research,
    sectorBenchmark,
    deterministicScore,
    computedMetrics,
    totalCycleTime,
    totalHandleTime,
    totalWaitTime,
    valueAddRatio,
    manualStepRatio,
    bottleneckCount,
    reworkCount,
    uniqueInputs,
    missingInputs,
    canQuantify,
    hasResearchData,
  });
  const candidate = mergeAnalysisWithFallback(parsed.value, fallback, parsed.repairedJson, asisSteps);
  const validationIssues = validateAnalysisCandidate(candidate, asisSteps.length);

  if (validationIssues.length > 0) {
    res.status(502).json({
      error: "analysis_generation_incomplete",
      message: `The diagnostic analysis did not produce enough usable content (${validationIssues.join(", ")}). No existing findings were overwritten. Please retry after checking the Capture evidence.`,
      details: { validationIssues, parseError: parsed.error ?? null },
    });
    return;
  }

  const analysisData = candidate.analysisData;
  const rootCauses = candidate.rootCauses;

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

  const dataQualityGapsStr = computeAnalysisGaps(rootCauses, asisSteps);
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
    dataQualityGaps: dataQualityGapsStr,
  };

  const resultValues = encryptFields(plainValues as any, ANALYSIS_FIELDS);

  const { result, insertedRCs } = await db.transaction(async (tx) => {
    const existing = await tx.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
    let savedResult;
    if (existing[0]) {
      [savedResult] = await tx.update(analysisResultsTable).set(resultValues).where(eq(analysisResultsTable.engagementId, engId)).returning();
    } else {
      [savedResult] = await tx.insert(analysisResultsTable).values(resultValues).returning();
    }

    // Null out FK references in design tables before replacing root causes.
    await tx.update(recommendationsTable)
      .set({ linkedRootCauseId: null } as any)
      .where(eq(recommendationsTable.engagementId, engId));
    await tx.update(techRecommendationsTable)
      .set({ linkedRootCauseId: null } as any)
      .where(eq(techRecommendationsTable.engagementId, engId));
    await tx.delete(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
    for (let i = 0; i < rootCauses.length; i++) {
      const rc = rootCauses[i];
      const linkedCanonicalStepKeys = Array.isArray(rc.linkedCanonicalStepKeys) ? rc.linkedCanonicalStepKeys : null;
      await tx.insert(rootCausesTable).values(encryptFields({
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
      } as any, RC_FIELDS as any));
    }
    const inserted = await tx.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
    return { result: savedResult, insertedRCs: inserted };
  });

  await refreshAsisSnapshotAfterAnalysis(engId, asisSteps, rootCauses, analysisData).catch(() => {});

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

  res.json({
    ...decryptFields(result, ANALYSIS_FIELDS),
    generationStatus: candidate.generationStatus,
    usedFallback: candidate.usedFallback,
    repairedJson: candidate.repairedJson,
  });
});

router.post("/analysis/:engId/repair", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const prepared = await buildDeterministicRepairCandidate(engId);
  if (!prepared.ok) {
    res.status(prepared.status).json({
      error: prepared.error,
      message: prepared.message,
      details: "details" in prepared ? prepared.details : undefined,
    });
    return;
  }

  const { result, insertedRCs } = await persistAnalysisReplacement({
    engId,
    plainValues: prepared.plainValues,
    rootCauses: prepared.candidate.rootCauses,
    asisSteps: prepared.asisSteps,
    analysisData: prepared.candidate.analysisData,
  });
  const snapshot = await getAnalysisVisibilitySnapshot(engId, true);

  res.json({
    result: decryptFields(result, ANALYSIS_FIELDS),
    rootCauses: decryptMany(insertedRCs, RC_FIELDS),
    visibility: snapshot.status,
    generationStatus: prepared.candidate.generationStatus,
    usedFallback: true,
    repaired: true,
  });
});

async function buildBusinessCaseForEngagement(
  engId: number,
  overrides?: {
    inputs?: BusinessCaseCalculatorInputs;
    publishStatus?: BusinessCasePublishStatus;
  },
) {
  const [rawSteps, rawContext, rawMetrics, rawProcCtx, rawAnalysis] = await Promise.all([
    db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
    db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)),
    db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
  ]);
  const steps = decryptMany(rawSteps, STEP_FIELDS).filter((s: any) => s.layer === "asis");
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const metrics = decryptMany(rawMetrics, METRIC_FIELDS);
  const procCtx = rawProcCtx[0] ? decryptFields(rawProcCtx[0], PROC_CTX_FIELDS) : null;
  const existingResult = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS) : null;
  const existingBc = parseBusinessCaseEstimate(existingResult?.businessCaseEstimate);
  const existingInputs = {
    ...((existingBc?.calculator?.inputs ?? {}) as BusinessCaseCalculatorInputs),
    ...(overrides?.inputs ?? {}),
  };
  const processName = text(procCtx?.processName) ?? text(context?.targetProcess) ?? "this process";
  const observedInputs = [
    `${steps.length} captured AS-IS steps`,
    ...metrics.map((m: any) => `baseline metric: ${m.metricName} = ${m.currentValue}`).filter(Boolean),
  ];

  const estimate = buildBusinessCaseEstimate({
    steps,
    metrics,
    context,
    existingInputs,
    processName,
    observedInputs,
    publishStatus: overrides?.publishStatus ?? (existingBc?.calculator?.publishStatus as BusinessCasePublishStatus | undefined) ?? "draft",
  });

  return {
    estimate,
    existingResult: rawAnalysis[0] ?? null,
  };
}

router.get("/analysis/:engId/business-case", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { estimate } = await buildBusinessCaseForEngagement(engId);
  res.json(estimate);
});

router.patch("/analysis/:engId/business-case", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const publishStatus = ["draft", "needs_validation", "published"].includes(req.body?.publishStatus)
    ? req.body.publishStatus as BusinessCasePublishStatus
    : "draft";
  const inputs = req.body?.inputs && typeof req.body.inputs === "object"
    ? req.body.inputs as BusinessCaseCalculatorInputs
    : {};
  const { estimate, existingResult } = await buildBusinessCaseForEngagement(engId, { inputs, publishStatus });
  if (!existingResult) {
    res.status(404).json({ error: "No analysis result found - run or repair Diagnose first" });
    return;
  }

  const [updated] = await db.update(analysisResultsTable)
    .set(encryptFields({ businessCaseEstimate: JSON.stringify(estimate) } as any, ["businessCaseEstimate"] as any))
    .where(eq(analysisResultsTable.engagementId, engId))
    .returning();
  res.json({
    businessCaseEstimate: estimate,
    result: decryptFields(updated, ANALYSIS_FIELDS),
  });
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
    const parsedSnapshot = safeParseModelJson<any>(rawJson, { expectedRoot: "object", contextLabel: "AS-IS snapshot" });
    aiData = parsedSnapshot.ok ? parsedSnapshot.value : {};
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

router.get("/analysis/:engId/visibility", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const snapshot = await getAnalysisVisibilitySnapshot(engId, true);
  res.json(snapshot.status);
});

// ── Client "What We Found" summary ────────────────────────────────────────────
router.get("/analysis/:engId/client-summary", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const snapshot = await getAnalysisVisibilitySnapshot(engId, shouldReadAsClient(req));
  const rawAnalysis = shouldReadAsClient(req) ? snapshot.visibleResult : snapshot.result;
  const analysis = rawAnalysis ? decryptFields(rawAnalysis, ANALYSIS_FIELDS) : null;
  if (!analysis) { res.json({ summary: null }); return; }

  const rawRootCauses = shouldReadAsClient(req) ? snapshot.visibleRootCauses : snapshot.rootCauses;
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);
  const hasCompleteStoredSummary =
    rootCauses.length > 0 &&
    hasText((analysis as any).whatWeFoundSummary) &&
    hasText((analysis as any).inefficiencyExplanation) &&
    hasText((analysis as any).keyObservations);
  if (hasCompleteStoredSummary) {
    res.json({ summary: (analysis as any).whatWeFoundSummary });
    return;
  }
  if (rootCauses.length === 0) {
    res.json({ summary: null, status: "incomplete" });
    return;
  }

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
  if (doRelease) {
    const snapshot = await getAnalysisVisibilitySnapshot(engId, false);
    if (!snapshot.status.analysisComplete) {
      res.status(422).json({
        error: "analysis_incomplete",
        message: "The diagnostic report cannot be released until it has client summary, key observations, business case, benchmark/context and at least one root cause. Re-run or repair Diagnose first.",
        blockers: snapshot.status.blockers,
      });
      return;
    }
  }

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
