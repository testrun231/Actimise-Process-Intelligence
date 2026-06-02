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
  tobeIterationsTable,
  sopEntriesTable,
  engagementsTable,
  processContextTable,
  artefactReleasesTable,
  baselineMetricsTable,
  processEdgesTable,
} from "@workspace/db";
import { and, eq, asc, sql } from "drizzle-orm";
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
import {
  classifyTobePath,
  getTobeStepKey,
  normaliseTobeGraphPackage,
  type TobeGraphEdgeDraft,
} from "../lib/tobe-graph";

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

type DesignPackageStatus = "complete" | "partial" | "blocked";
type DesignPackageSection = "recommendations" | "techRecommendations" | "raciMatrix" | "changeImpacts" | "marketIntelligence" | "tobeMap" | "sop";

interface DesignEvidence {
  selectedApproach: "lean" | "practical" | "optimal" | null;
  rootCauses: any[];
  analysis: any | null;
  context: any | null;
  metrics: any[];
  asisSteps: any[];
  tobeSteps: any[];
  recommendations: any[];
  techRecommendations: any[];
  raciMatrix: any[];
  changeImpacts: any[];
  marketIntelligence: any | null;
  sop: any | null;
}

interface DesignPackagePayload {
  error?: string;
  status: DesignPackageStatus;
  generated: string[];
  repaired: string[];
  skipped: string[];
  blockers: string[];
  details: Record<string, string>;
  recommendations: any[];
  techRecommendations: any[];
  raciMatrix: any[];
  changeImpacts: any[];
  marketIntelligence: any | null;
  tobeMap: { steps: any[] };
  sop: any | null;
  selectedApproach: DesignEvidence["selectedApproach"];
  evidenceSummary: string;
}

const PACKAGE_SECTIONS: DesignPackageSection[] = [
  "recommendations",
  "techRecommendations",
  "raciMatrix",
  "changeImpacts",
  "marketIntelligence",
  "tobeMap",
  "sop",
];

function normaliseKey(value: unknown): string {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function slug(value: unknown): string {
  return normaliseKey(value).replace(/\s+/g, "_") || "step";
}

function uniqueCompact(values: Array<unknown>): string[] {
  const out: string[] = [];
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (!text) continue;
    if (!out.some(existing => existing.toLowerCase() === text.toLowerCase())) out.push(text);
  }
  return out;
}

function splitLooseList(value: unknown): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return uniqueCompact(value);
  return uniqueCompact(String(value).split(/[,;\n]+/g).map(v => v.trim()));
}

function approachOrDefault(value: DesignEvidence["selectedApproach"]): "lean" | "practical" | "optimal" {
  return value ?? "practical";
}

function deriveEvidenceSummary(evidence: DesignEvidence): string {
  const facts = [
    `${evidence.asisSteps.length} AS-IS step${evidence.asisSteps.length === 1 ? "" : "s"}`,
    `${evidence.rootCauses.length} diagnosed root cause${evidence.rootCauses.length === 1 ? "" : "s"}`,
  ];
  const bottlenecks = evidence.asisSteps.filter(s => s.isBottleneck).length;
  const rework = evidence.asisSteps.filter(s => s.isRework || s.pathType === "rework").length;
  const exceptions = evidence.asisSteps.filter(s => s.exceptions || s.pathType === "exception").length;
  if (bottlenecks) facts.push(`${bottlenecks} bottleneck step${bottlenecks === 1 ? "" : "s"}`);
  if (rework) facts.push(`${rework} rework signal${rework === 1 ? "" : "s"}`);
  if (exceptions) facts.push(`${exceptions} exception path signal${exceptions === 1 ? "" : "s"}`);
  return facts.join(", ");
}

function classifyRecommendationSeed(seed: string, approach: "lean" | "practical" | "optimal") {
  const text = normaliseKey(seed);
  if (/owner|role|account|escalat|approval|sign off|govern/.test(text)) {
    return {
      category: "governance",
      changeType: "governs",
      implementationCategory: "requires_org_change",
      title: "Clarify ownership and escalation",
      description: "Define who owns each decision, when work should escalate, and what evidence is needed before approval. This reduces drift, removes informal chasing, and gives the team a clear route through exceptions.",
    };
  }
  if (/document|missing|quality|data|input|complete|ubo|kyc/.test(text)) {
    return {
      category: "standardise",
      changeType: "standardises",
      implementationCategory: approach === "lean" ? "process_only" : "requires_system_config",
      title: "Standardise upfront completeness checks",
      description: "Introduce a clear completeness check before work moves downstream, with required fields, document rules, and rejection reasons captured consistently. This prevents poor-quality cases becoming rework later in the journey.",
    };
  }
  if (/handoff|duplicate|re key|rekey|manual|copy|paste|system|integration/.test(text)) {
    return {
      category: approach === "lean" ? "consolidation" : "digitise",
      changeType: approach === "lean" ? "consolidates" : "automates",
      implementationCategory: approach === "lean" ? "process_only" : "requires_system_config",
      title: approach === "lean" ? "Consolidate duplicate handoffs" : "Reduce duplicate data entry",
      description: approach === "lean"
        ? "Combine repeated handoffs into a single owned step and make the receiving role accountable for accepting complete work. This reduces delay without introducing new tooling."
        : "Use the existing system estate first to move data once and reuse it downstream. Where a system handoff is unavoidable, define the source of truth and automate transfer or validation where evidence supports it.",
    };
  }
  if (/rework|exception|drop|fail|reject|chase|wait|delay|sla/.test(text)) {
    return {
      category: "resequence",
      changeType: "resequences",
      implementationCategory: "process_only",
      title: "Create managed exception paths",
      description: "Separate standard work from exceptions, rework, and drop-off cases with named triggers and clear return points. This keeps the main flow clean while making exception handling visible and measurable.",
    };
  }
  return {
    category: "standardise",
    changeType: "standardises",
    implementationCategory: "process_only",
    title: "Standardise the operating rhythm",
    description: "Create a consistent working rhythm for the process: clear triggers, required inputs, decision rules, handoffs, and review points. This gives teams a shared way of working before adding heavier technology.",
  };
}

function buildExpectedBenefit(evidence: DesignEvidence, rc: any | null): string {
  const metric = evidence.metrics.find((m: any) => /cycle|time|rework|error|sla|quality|cost/i.test(`${m.metricName ?? ""} ${m.notes ?? ""}`));
  if (rc?.expectedKpiEffect) return String(rc.expectedKpiEffect);
  if (rc?.opportunitySize) return String(rc.opportunitySize);
  if (metric?.currentValue) {
    const unit = metric.unit ? ` ${metric.unit}` : "";
    const target = metric.targetValue ? `, working towards ${metric.targetValue}${unit}` : "";
    return `Improves ${metric.metricName} from the current ${metric.currentValue}${unit}${target}.`;
  }
  return "Expected to reduce rework, waiting time, and avoidable handoffs. Quantify the benefit once baseline volumes and timing are confirmed.";
}

function buildFallbackRecommendations(evidence: DesignEvidence): Array<Record<string, any>> {
  const approach = approachOrDefault(evidence.selectedApproach);
  const roots = evidence.rootCauses.length > 0
    ? evidence.rootCauses
    : evidence.asisSteps
        .filter(s => s.isBottleneck || s.isRework || s.isAutomationCandidate || s.exceptions || s.evidenceGapFlag)
        .slice(0, 6)
        .map((s, idx) => ({
          id: null,
          title: s.stepName ?? `Process issue ${idx + 1}`,
          description: [s.description, s.painPoints, s.exceptions].filter(Boolean).join(" "),
          linkedStepNames: s.stepName,
          expectedKpiEffect: null,
          confidenceLevel: s.evidenceStatus === "observed" ? "likely" : "hypothesis",
        }));

  const seeds = roots.length > 0 ? roots : [{
    id: null,
    title: evidence.context?.targetProcess ?? "Current process",
    description: evidence.context?.problemStatement ?? evidence.context?.painPoints ?? "The process has captured evidence but no formal root cause record yet.",
    linkedStepNames: evidence.asisSteps.slice(0, 3).map(s => s.stepName).join(", "),
  }];

  const desiredMinimum = approach === "lean" ? 5 : approach === "optimal" ? 8 : 6;
  const recommendations: Array<Record<string, any>> = [];

  for (const rc of seeds) {
    const classification = classifyRecommendationSeed(`${rc.title ?? ""} ${rc.description ?? ""} ${rc.whyChain ?? ""}`, approach);
    recommendations.push({
      title: classification.title,
      description: classification.description,
      linkedRootCauseId: rc.id ?? null,
      priority: rc.severity === "critical" || rc.severity === "high" ? "high" : recommendations.length < 2 ? "high" : "medium",
      effort: classification.implementationCategory === "requires_org_change" ? "medium" : "low",
      impact: rc.severity === "low" ? "medium" : "high",
      category: classification.category,
      expectedBenefit: buildExpectedBenefit(evidence, rc),
      affectedSteps: rc.linkedStepNames ?? rc.linkedCanonicalStepKeys?.join(", ") ?? null,
      addressesRootCause: rc.title ?? null,
      changeType: classification.changeType,
      linkedRootCauseRationale: rc.description
        ? `Addresses "${rc.title}" by targeting the observed symptom: ${String(rc.description).slice(0, 240)}`
        : "Linked to captured process evidence and should be validated with the client before final commitment.",
      implementationCategory: classification.implementationCategory,
      changeManagementRisk: classification.implementationCategory === "requires_org_change" ? "medium" : "low",
      quickWinEligible: classification.implementationCategory === "process_only",
      isDraft: true,
    });
  }

  const hasGovernance = recommendations.some(r => r.category === "governance");
  const hasStandardise = recommendations.some(r => r.category === "standardise");
  const hasProcess = recommendations.some(r => ["elimination", "consolidation", "resequence"].includes(r.category));
  const hasAutomation = recommendations.some(r => ["automation", "digitise"].includes(r.category));
  const additions: Array<Record<string, any>> = [];
  const common = { linkedRootCauseId: seeds[0]?.id ?? null, priority: "medium", impact: "medium", effort: "low", isDraft: true };
  if (!hasGovernance) additions.push({
    ...common,
    title: "Name a process owner",
    description: "Assign one accountable owner for the end-to-end process and give them authority to resolve blockers across teams.",
    category: "governance",
    expectedBenefit: "Improves accountability and reduces unmanaged handoffs.",
    implementationCategory: "requires_org_change",
    changeManagementRisk: "medium",
    quickWinEligible: true,
  });
  if (!hasStandardise) additions.push({
    ...common,
    title: "Create standard work rules",
    description: "Document the trigger, required inputs, decision rules, and exception criteria so each case is handled consistently.",
    category: "standardise",
    expectedBenefit: "Reduces variation and improves first-time-right handling.",
    implementationCategory: "process_only",
    changeManagementRisk: "low",
    quickWinEligible: true,
  });
  if (!hasProcess) additions.push({
    ...common,
    title: "Remove avoidable handoffs",
    description: "Review each transfer of work and either remove it, combine it with a neighbouring step, or make the acceptance criteria explicit.",
    category: "consolidation",
    expectedBenefit: "Cuts waiting time and reduces rework caused by unclear ownership.",
    implementationCategory: "process_only",
    changeManagementRisk: "low",
    quickWinEligible: true,
  });
  if (!hasAutomation && approach !== "lean") additions.push({
    ...common,
    title: "Automate status chasing",
    description: "Use existing workflow or CRM capability first to trigger reminders, status updates, and SLA prompts for cases at risk of delay.",
    category: "automation",
    expectedBenefit: "Reduces manual chasing and makes delayed work visible earlier.",
    implementationCategory: "requires_system_config",
    changeManagementRisk: "medium",
    quickWinEligible: approach === "practical",
  });

  const merged = [...recommendations, ...additions];
  const seen = new Set<string>();
  return merged.filter(rec => {
    const key = normaliseKey(rec.title);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, Math.max(desiredMinimum, 4));
}

async function loadDesignEvidence(engId: number): Promise<DesignEvidence> {
  const [
    selectedApproach,
    rawRootCauses,
    rawAnalysis,
    rawContext,
    rawSteps,
    rawMetrics,
    rawRecs,
    rawTech,
    rawRaci,
    rawChange,
    rawMi,
    rawSop,
  ] = await Promise.all([
    fetchSelectedApproach(engId),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
    db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)).orderBy(asc(processStepsTable.sortOrder)),
    db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)).orderBy(asc(recommendationsTable.createdAt)),
    db.select().from(techRecommendationsTable).where(eq(techRecommendationsTable.engagementId, engId)).orderBy(asc(techRecommendationsTable.createdAt)),
    db.select().from(raciMatrixTable).where(eq(raciMatrixTable.engagementId, engId)),
    db.select().from(changeImpactsTable).where(eq(changeImpactsTable.engagementId, engId)),
    db.select().from(marketIntelligenceTable).where(eq(marketIntelligenceTable.engagementId, engId)),
    db.select().from(sopDocumentsTable).where(eq(sopDocumentsTable.engagementId, engId)),
  ]);

  const steps = decryptMany(rawSteps, STEP_FIELDS);
  return {
    selectedApproach,
    rootCauses: decryptMany(rawRootCauses, RC_FIELDS),
    analysis: rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS) : null,
    context: rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null,
    metrics: decryptMany(rawMetrics, METRIC_FIELDS),
    asisSteps: steps.filter((s: any) => s.layer === "asis"),
    tobeSteps: steps.filter((s: any) => s.layer === "tobe"),
    recommendations: decryptMany(rawRecs, REC_FIELDS),
    techRecommendations: decryptMany(rawTech, TECH_FIELDS),
    raciMatrix: decryptMany(rawRaci, RACI_FIELDS),
    changeImpacts: decryptMany(rawChange, CI_FIELDS),
    marketIntelligence: rawMi[0] ? decryptFields(rawMi[0], MI_FIELDS) : null,
    sop: rawSop[0] ?? null,
  };
}

async function ensureRecommendations(engId: number, evidence: DesignEvidence) {
  const existing = evidence.recommendations;
  const nonTech = existing.filter((r: any) => !["automation", "digitise"].includes(String(r.category ?? "").toLowerCase()));
  const categoryCount = new Set(existing.map((r: any) => r.category).filter(Boolean)).size;
  if (existing.length >= 4 && nonTech.length >= 3 && categoryCount >= 3) {
    return { rows: existing, action: "skipped" as const, message: "Recommendations already cover multiple categories" };
  }

  const fallback = buildFallbackRecommendations(evidence);
  const existingTitles = new Set(existing.map((r: any) => normaliseKey(r.title)));
  const toInsert = fallback.filter(r => !existingTitles.has(normaliseKey(r.title)));
  const inserted: any[] = [];
  for (const rec of toInsert) {
    const [row] = await db.insert(recommendationsTable).values(encryptFields({ engagementId: engId, ...rec } as any, REC_FIELDS)).returning();
    inserted.push(decryptFields(row, REC_FIELDS));
  }
  const rows = [...existing, ...inserted];
  return {
    rows,
    action: existing.length > 0 ? "repaired" as const : "generated" as const,
    message: inserted.length ? `${inserted.length} evidence-based recommendations added` : "Recommendations already existed",
  };
}

function pickExistingSystem(evidence: DesignEvidence): string | null {
  const systems = uniqueCompact([
    ...evidence.asisSteps.map((s: any) => s.systemTool),
    ...splitLooseList(evidence.context?.systemsInUse),
  ]);
  return systems[0] ?? null;
}

async function ensureTechnologyRecommendations(engId: number, evidence: DesignEvidence, recommendations: any[]) {
  if (evidence.techRecommendations.length > 0) {
    return { rows: evidence.techRecommendations, action: "skipped" as const, message: "Technology recommendations already exist" };
  }
  const approach = approachOrDefault(evidence.selectedApproach);
  const existingSystem = pickExistingSystem(evidence);
  const relevant = recommendations.filter((r: any) =>
    ["automation", "digitise"].includes(String(r.category ?? "")) ||
    String(r.implementationCategory ?? "").includes("system")
  );
  if (approach === "lean" && !existingSystem) {
    return { rows: [], action: "skipped" as const, message: "Lean approach selected and no existing systems recorded" };
  }
  const candidates = (relevant.length ? relevant : recommendations.slice(0, 3)).slice(0, approach === "optimal" ? 4 : 3);
  const techRows = candidates.map((r: any, index: number) => {
    const baseProduct = approach === "lean"
      ? `${existingSystem ?? "Existing system"} workflow configuration`
      : existingSystem && index === 0
        ? `${existingSystem} workflow configuration`
        : evidence.context?.companySize && /small|sme|startup|under|<\s*200/i.test(evidence.context.companySize)
          ? "Zapier or Make workflow automation"
          : "Microsoft Power Automate";
    return {
      engagementId: engId,
      productName: baseProduct,
      problemSolved: approach === "lean"
        ? `Uses the tools already in place to make "${r.title}" easier to run without new procurement. The aim is clearer ownership, reminders, and status visibility rather than a new platform.`
        : `Supports "${r.title}" by reducing manual chasing, repeated data entry, or delayed handoffs. This should be validated against the client's current licences before procurement decisions are made.`,
      businessRelevance: r.affectedSteps ? `Applies around: ${r.affectedSteps}.` : "Applies to the highest-friction steps identified in the Design recommendations.",
      keyFeatures: "Workflow reminders, status tracking, simple forms, audit trail",
      linkedRootCauseId: r.linkedRootCauseId ?? null,
      implementationComplexity: approach === "optimal" ? "medium" : "low",
      priceTier: approach === "lean" ? "low-cost" : "low-cost",
      integrationConsiderations: approach === "lean"
        ? "Configure within existing licences only; do not introduce new procurement."
        : "Confirm existing licences and data ownership before connecting systems.",
      alternatives: existingSystem ? `Use ${existingSystem} manual dashboard; lightweight spreadsheet tracker` : "Manual tracker; existing CRM workflow",
      procurementComplexity: approach === "lean" ? "simple" : "moderate",
      regulatoryNote: evidence.context?.regulatoryContext ? "Confirm data protection, audit, and vendor due diligence requirements before processing regulated information." : null,
      isDraft: true,
    };
  });

  const inserted: any[] = [];
  for (const tech of techRows) {
    const [row] = await db.insert(techRecommendationsTable).values(encryptFields(tech as any, TECH_FIELDS)).returning();
    inserted.push(decryptFields(row, TECH_FIELDS));
  }
  return { rows: inserted, action: "generated" as const, message: `${inserted.length} technology recommendations generated` };
}

async function ensureRaci(engId: number, evidence: DesignEvidence) {
  if (evidence.raciMatrix.length > 0) return { rows: evidence.raciMatrix, action: "skipped" as const, message: "RACI already exists" };
  const steps = (evidence.tobeSteps.length ? evidence.tobeSteps : evidence.asisSteps).filter((s: any) => !["start", "end"].includes(s.stepType));
  if (steps.length === 0) return { rows: [], action: "blocked" as const, message: "No process steps available for RACI" };
  const accountableOwner = evidence.context?.accountableOwner ?? evidence.context?.programSponsor ?? "Process owner";
  const inserted: any[] = [];
  for (const step of steps.slice(0, 30)) {
    const role = step.ownerRole ?? step.swimlane ?? "Process team";
    const consulted = step.stepType === "decision" || step.stepClass === "review" ? "Compliance / process owner" : "Upstream and downstream roles";
    const plain = {
      engagementId: engId,
      processStep: step.stepName ?? "Process step",
      responsible: role,
      accountable: accountableOwner,
      consulted,
      informed: "Process owner, affected team members",
    };
    const [row] = await db.insert(raciMatrixTable).values(encryptFields(plain as any, RACI_FIELDS)).returning();
    inserted.push(decryptFields(row, RACI_FIELDS));
  }
  return { rows: inserted, action: "generated" as const, message: `${inserted.length} RACI rows generated` };
}

async function ensureChangeImpacts(engId: number, evidence: DesignEvidence, recommendations: any[], techRecommendations: any[]) {
  if (evidence.changeImpacts.length > 0) return { rows: evidence.changeImpacts, action: "skipped" as const, message: "Change impact already exists" };
  if (recommendations.length === 0) return { rows: [], action: "blocked" as const, message: "Recommendations are required before change impact" };
  const approach = approachOrDefault(evidence.selectedApproach);
  const roles = uniqueCompact([
    ...evidence.asisSteps.map((s: any) => s.ownerRole ?? s.swimlane),
    evidence.context?.accountableOwner,
    evidence.context?.programSponsor,
  ]).slice(0, 6).join(", ") || "Process owner, operational team";
  const hasTech = techRecommendations.length > 0;
  const impacts = [
    {
      area: "Process",
      description: `Teams will move from an inconsistent current flow to a clearer future-state process with standard triggers, handoffs, and exception paths. The change should be introduced around the highest-priority recommendations first.`,
      impactLevel: approach === "optimal" ? "high" : "medium",
      affectedRoles: roles,
      mitigationActions: "- Walk through the new process with each role\n- Confirm exception triggers and handoff criteria\n- Pilot the new flow on a small set of cases before wider rollout",
    },
    {
      area: "People and ownership",
      description: "Decision rights, accountable ownership, and escalation routes will become more explicit. This may change who is expected to make decisions or chase delayed work.",
      impactLevel: approach === "lean" ? "medium" : "high",
      affectedRoles: roles,
      mitigationActions: "- Publish a simple RACI\n- Confirm accountable owner sign-off\n- Brief managers on escalation expectations",
    },
    {
      area: "Governance and controls",
      description: "The improved process introduces clearer review points, quality checks, and visibility of exceptions so issues are managed before they become rework.",
      impactLevel: "medium",
      affectedRoles: "Process owner, reviewers, compliance or quality roles",
      mitigationActions: "- Agree minimum evidence standards\n- Define review cadence\n- Track open exceptions during early adoption",
    },
  ];
  if (hasTech) {
    impacts.push({
      area: "Technology",
      description: "Technology recommendations should be treated as enabling changes, not the whole solution. Configuration, data ownership, and adoption need to be validated before rollout.",
      impactLevel: approach === "lean" ? "low" : "medium",
      affectedRoles: "Process owner, operational users, technology support",
      mitigationActions: "- Confirm existing licence coverage\n- Run a security and data protection check\n- Pilot workflow changes before full deployment",
    });
  }
  const inserted: any[] = [];
  for (const impact of impacts) {
    const [row] = await db.insert(changeImpactsTable).values(encryptFields({ engagementId: engId, ...impact } as any, CI_FIELDS)).returning();
    inserted.push(decryptFields(row, CI_FIELDS));
  }
  return { rows: inserted, action: "generated" as const, message: `${inserted.length} change impact areas generated` };
}

async function ensureMarketIntelligence(engId: number, evidence: DesignEvidence) {
  if (evidence.marketIntelligence) return { row: evidence.marketIntelligence, action: "skipped" as const, message: "Market intelligence already exists" };
  const processName = evidence.context?.targetProcess ?? evidence.context?.processObject ?? "the process";
  const sector = evidence.context?.sector ?? "the client's sector";
  const plainMI = {
    industryContext: `The relevant context for ${processName} in ${sector} is operational discipline: clear ownership, clean data capture, controlled handoffs, and visible exception management. This section is qualitative because no verified external research pack has been supplied for this engagement.`,
    benchmarks: "Benchmark data not supplied. Relevant evidence to collect before making benchmark claims: end-to-end cycle time, first-time-right rate, rework rate, exception rate, SLA adherence, and cost per case.",
    competitorPractices: "Competitor intelligence not supplied. Useful peer-practice areas to research: digital intake, workflow visibility, automated status updates, evidence quality checks, and exception routing.",
    bestPractices: "- Define one accountable process owner\n- Separate standard flow from exception paths\n- Capture required inputs before work starts\n- Use a single source of truth for case status\n- Review bottlenecks and rework weekly during stabilisation",
    gaps: `Based on current evidence (${deriveEvidenceSummary(evidence)}), the likely gaps are ownership clarity, evidence quality at intake, handoff discipline, exception visibility, and measurement cadence. Treat these as engagement-specific improvement themes, not external benchmark claims.`,
    isDraft: true,
  };
  const [row] = await db.insert(marketIntelligenceTable).values(encryptFields({ engagementId: engId, ...plainMI } as any, MI_FIELDS)).returning();
  return { row: decryptFields(row, MI_FIELDS), action: "generated" as const, message: "Evidence-safe market context generated" };
}

function buildDeterministicTobeSteps(evidence: DesignEvidence, recommendations: any[]) {
  const approach = approachOrDefault(evidence.selectedApproach);
  const content = evidence.asisSteps.filter((s: any) => !["start", "end"].includes(s.stepType));
  const processName = evidence.context?.targetProcess ?? "process";
  const owner = evidence.context?.accountableOwner ?? content[0]?.ownerRole ?? content[0]?.swimlane ?? "Process owner";
  const existingSystem = pickExistingSystem(evidence);
  const includeAutomation = approach !== "lean" && recommendations.some((r: any) => ["automation", "digitise"].includes(r.category));
  const evidenceText = [
    ...evidence.rootCauses.map((r: any) => `${r.title ?? ""} ${r.description ?? ""}`),
    ...content.map((s: any) => `${s.stepName ?? ""} ${s.description ?? ""} ${s.pathType ?? ""} ${s.exceptions ?? ""}`),
    evidence.context?.knownGaps,
    evidence.context?.painPoints,
  ].filter(Boolean).join(" ").toLowerCase();
  const needsException = evidence.rootCauses.some((r: any) => /exception|rework|drop|missing|reject|delay/i.test(`${r.title} ${r.description}`)) ||
    content.some((s: any) => s.isRework || s.exceptions || s.pathType === "exception");
  const needsRework = /rework|resubmit|recheck|reject/.test(evidenceText) || content.some((s: any) => s.isRework);
  const needsDropoff = /drop|abandon|no response|non response/.test(evidenceText);
  const needsEscalation = /edd|enhanced due diligence|escalat|senior|ceo|high risk|ubo/.test(evidenceText);
  const needsMissingInfo = /missing|document|incomplete|exception|chase|waiting/.test(evidenceText) || needsException;
  const branchGatewayKey = "route_exceptions_and_rework";
  const steps: any[] = [
    {
      stepKey: `start_${slug(processName)}`,
      stepName: `Start ${processName}`,
      stepType: "start",
      ownerRole: owner,
      swimlane: owner,
      description: `Trigger the improved ${processName} when a complete request or case is received.`,
      pathType: "main",
      isValueAdd: true,
    },
    {
      stepKey: "validate_required_inputs",
      stepName: "Validate required inputs",
      stepType: "task",
      ownerRole: content[0]?.ownerRole ?? owner,
      swimlane: content[0]?.swimlane ?? content[0]?.ownerRole ?? owner,
      systemTool: existingSystem,
      isExistingSystem: true,
      description: "Confirm the required information, documents, and case details before the process moves downstream.",
      improvementNote: "Reduces rework caused by incomplete or poor-quality inputs.",
      isAutomationCandidate: includeAutomation,
      pathType: "main",
      isValueAdd: true,
    },
  ];

  const coreSteps = content
    .filter((s: any) => !s.duplicateArtefactFlag)
    .slice(0, approach === "lean" ? 8 : 12)
    .map((s: any, index: number) => ({
      stepKey: `main_${index + 1}_${slug(s.stepName)}`,
      stepName: s.isBottleneck ? `Resolve ${s.stepName}` : s.stepName,
      stepType: s.stepType === "decision" ? "decision" : "task",
      ownerRole: s.ownerRole ?? s.swimlane ?? owner,
      swimlane: s.swimlane ?? s.ownerRole ?? owner,
      systemTool: approach === "lean" ? (s.systemTool ?? null) : (s.systemTool ?? existingSystem),
      isExistingSystem: true,
      description: s.description
        ? `${s.description} In the future state this step has clearer inputs, owner accountability, and a defined handoff.`
        : "Run this activity with clear inputs, owner accountability, and a defined handoff to the next role.",
      improvementNote: s.isBottleneck
        ? "Addresses a current bottleneck by making the owner, timing, and acceptance criteria explicit."
        : s.isRework
          ? "Reduces rework by clarifying what must be complete before this activity begins."
          : "Keeps the activity in the main flow with clearer controls and handoff criteria.",
      isAutomationCandidate: includeAutomation && Boolean(s.isAutomationCandidate || s.stepClass === "manual"),
      pathType: "main",
      isValueAdd: s.isValueAdd !== false,
    }));
  steps.push(...coreSteps);
  if (needsException) {
    steps.push({
      stepKey: branchGatewayKey,
      stepName: "Route exceptions and rework",
      stepType: "decision",
      ownerRole: owner,
      swimlane: owner,
      systemTool: existingSystem,
      isExistingSystem: true,
      description: "Separate standard cases from missing information, rework, escalation, and drop-off paths using clear rules.",
      improvementNote: "Makes exception paths visible without breaking the main process flow.",
      isAutomationCandidate: includeAutomation,
      pathType: "main",
      branchLabels: { primary: "Standard path", alternate: "Exception path" },
      gatewayType: "XOR",
      isValueAdd: true,
    });
    if (needsMissingInfo) {
      steps.push({
        stepKey: "exception_request_corrected_information",
        stepName: /document|ubo/.test(evidenceText) ? "Request corrected documents" : "Resolve exception case",
        stepType: "task",
        ownerRole: "Exception owner",
        swimlane: "Exception owner",
        systemTool: existingSystem,
        isExistingSystem: true,
        description: "Handle cases that cannot continue down the standard route because evidence, information, or acceptance criteria are incomplete. Record the reason and the action needed before the case can rejoin the process.",
        improvementNote: "Makes exception work visible and accountable instead of letting it distort the main process.",
        isAutomationCandidate: includeAutomation,
        pathType: "exception",
        pathLabel: "Exception",
        parentGatewayKey: branchGatewayKey,
        isValueAdd: true,
      });
    }
    if (needsRework) {
      steps.push({
        stepKey: "rework_and_resubmit_case",
        stepName: "Rework and resubmit case",
        stepType: "task",
        ownerRole: "Process team",
        swimlane: "Process team",
        systemTool: existingSystem,
        isExistingSystem: true,
        description: "Correct the issue that caused the case to fail a check, then return it to the right upstream control for reassessment. The rework reason is recorded so repeat failure patterns can be reviewed.",
        improvementNote: "Turns rework into a controlled loop with a clear return point.",
        isAutomationCandidate: includeAutomation,
        pathType: "rework",
        pathLabel: "Rework required",
        parentGatewayKey: branchGatewayKey,
        isRework: true,
        isValueAdd: false,
      });
    }
    if (needsEscalation) {
      steps.push({
        stepKey: "complete_escalation_review",
        stepName: "Complete escalation review",
        stepType: "task",
        ownerRole: "Senior reviewer",
        swimlane: "Senior reviewer",
        systemTool: existingSystem,
        isExistingSystem: true,
        description: "Route higher-risk, UBO, EDD, or senior-approval cases to the accountable reviewer before they rejoin the approval route. The decision and rationale are captured for auditability.",
        improvementNote: "Separates enhanced review from routine work while keeping governance visible.",
        isAutomationCandidate: includeAutomation,
        pathType: "escalation",
        pathLabel: "Escalation / EDD",
        parentGatewayKey: branchGatewayKey,
        isValueAdd: true,
      });
    }
    if (needsDropoff) {
      steps.push({
        stepKey: "close_drop_off_case",
        stepName: "Close drop-off case",
        stepType: "end",
        ownerRole: owner,
        swimlane: owner,
        systemTool: existingSystem,
        isExistingSystem: true,
        description: "Close or suspend cases where the client does not respond or the case is formally abandoned. Record the drop-off reason so preventable abandonment can be reviewed.",
        improvementNote: "Makes drop-off a clear terminal outcome rather than an indefinite waiting state.",
        pathType: "dropoff",
        pathLabel: "Drop-off",
        parentGatewayKey: branchGatewayKey,
        terminatesPath: true,
        isValueAdd: false,
      });
    }
  }
  steps.push({
    stepKey: "monitor_performance_and_close",
    stepName: "Monitor performance and close case",
    stepType: "task",
    ownerRole: owner,
    swimlane: owner,
    systemTool: existingSystem,
    isExistingSystem: true,
    description: "Confirm the outcome, record completion, and review any exceptions or delays against the agreed metrics.",
    improvementNote: "Creates a feedback loop for ongoing governance and measurement.",
    isAutomationCandidate: includeAutomation,
    pathType: "main",
    isValueAdd: true,
  });
  steps.push({
    stepKey: `end_${slug(processName)}`,
    stepName: `End ${processName}`,
    stepType: "end",
    ownerRole: owner,
    swimlane: owner,
    description: "The case is complete and the client or downstream team has been notified.",
    pathType: "main",
    isValueAdd: true,
  });

  const seen = new Set<string>();
  const deduped = steps.filter((step, idx) => {
    if (idx === 0 || idx === steps.length - 1) return true;
    const key = normaliseKey(step.stepName);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const maxTobeSteps = 24;
  if (deduped.length <= maxTobeSteps) return deduped;

  const [first] = deduped;
  const last = deduped[deduped.length - 1];
  const middle = deduped.slice(1, -1);
  const branchCount = middle.filter((step) => {
    const path = classifyTobePath(step);
    return path !== "main" && path !== "handoff";
  }).length;
  const mainSlots = Math.max(0, maxTobeSteps - 2 - branchCount);
  let mainKept = 0;

  return [
    first,
    ...middle.filter((step) => {
      const path = classifyTobePath(step);
      if (path !== "main" && path !== "handoff") return true;
      if (mainKept >= mainSlots) return false;
      mainKept += 1;
      return true;
    }),
    last,
  ];
}

function tobeEdgeInsertKey(edge: {
  fromStepId?: number | null;
  toStepId?: number | null;
  label?: string | null;
  pathType?: string | null;
  edgeType?: string | null;
}): string {
  return [
    edge.fromStepId ?? "null",
    edge.toStepId ?? "null",
    edge.label ?? "",
    edge.pathType ?? "main",
    edge.edgeType ?? "sequence",
  ].join("|");
}

async function rebuildBranchAwareTobeEdges(engId: number, stepDefs: any[], insertedSteps: any[], providedEdges?: TobeGraphEdgeDraft[]) {
  const graphPackage = normaliseTobeGraphPackage({ steps: stepDefs, edges: providedEdges ?? [] });
  const sourceStepIdToDbId = new Map<string, number>();
  graphPackage.steps.forEach((step: any, index: number) => {
    const dbStep = insertedSteps[index];
    if (!dbStep?.id) return;
    for (const key of [getTobeStepKey(step, index), step.sourceStepId, step.stepKey, step.stepName]) {
      if (key != null && String(key).trim()) sourceStepIdToDbId.set(String(key), dbStep.id);
    }
  });

  const confirmed = await db.select().from(processEdgesTable)
    .where(and(
      eq(processEdgesTable.engagementId, engId),
      eq(processEdgesTable.layer, "tobe"),
      eq(processEdgesTable.evidenceStatus, "confirmed"),
    ));
  const confirmedKeys = new Set(confirmed.map((edge: any) => tobeEdgeInsertKey(edge)));

  await db.delete(processEdgesTable)
    .where(and(
      eq(processEdgesTable.engagementId, engId),
      eq(processEdgesTable.layer, "tobe"),
      sql`${processEdgesTable.evidenceStatus} <> 'confirmed'`,
    ));

  const rows = graphPackage.edges.flatMap((edge) => {
    const fromStepId = sourceStepIdToDbId.get(edge.fromSourceStepId);
    const toStepId = sourceStepIdToDbId.get(edge.toSourceStepId);
    if (!fromStepId || !toStepId || fromStepId === toStepId) return [];
    const row = {
      engagementId: engId,
      layer: "tobe",
      fromStepId,
      toStepId,
      label: edge.label ?? null,
      condition: edge.condition ?? edge.label ?? null,
      pathType: edge.pathType ?? "main",
      edgeType: edge.edgeType ?? "sequence",
      evidenceStatus: edge.evidenceStatus ?? "inferred",
      confidence: edge.confidence ?? 0.78,
      linkedSourceIds: edge.linkedSourceIds ?? [],
      sourceGatewayId: edge.sourceGatewayId ?? null,
      sourceLoopId: edge.sourceLoopId ?? null,
      notes: edge.notes ?? "Generated as part of the Design package.",
    } as typeof processEdgesTable.$inferInsert;
    return confirmedKeys.has(tobeEdgeInsertKey(row)) ? [] : [row];
  });

  const seen = new Set<string>();
  const deduped = rows.filter((row) => {
    const key = tobeEdgeInsertKey(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (deduped.length > 0) await db.insert(processEdgesTable).values(deduped);
  return deduped.length;
}

async function replaceTobeMapForDesignPackage(engId: number, stepDefsInput: any[]) {
  const graphPackage = normaliseTobeGraphPackage({ steps: stepDefsInput });
  const stepDefs = graphPackage.steps;
  await db.delete(processEdgesTable).where(and(eq(processEdgesTable.engagementId, engId), eq(processEdgesTable.layer, "tobe")));
  await db.delete(processStepsTable).where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")));
  const inserted = await db.insert(processStepsTable).values(stepDefs.map((s, i) => encryptFields({
    engagementId: engId,
    layer: "tobe",
    stepName: String(s.stepName ?? "Step").slice(0, 120),
    description: s.description ?? null,
    ownerRole: s.ownerRole ?? null,
    swimlane: s.swimlane ?? s.ownerRole ?? null,
    systemTool: s.systemTool ?? null,
    stepClass: s.isAutomationCandidate ? "automated" : "manual",
    stepType: ["task", "decision", "start", "end", "subprocess"].includes(s.stepType) ? s.stepType : "task",
    isAutomationCandidate: Boolean(s.isAutomationCandidate),
    isValueAdd: s.isValueAdd !== false,
    painPoints: s.improvementNote ?? null,
    inputs: s.isExistingSystem === false ? "suggested" : s.systemTool ? "existing" : null,
    sourceStepId: getTobeStepKey(s, i),
    pathType: s.pathType === "main" ? "normal" : (s.pathType ?? "normal"),
    pathLabel: s.pathLabel ?? null,
    branchLabels: s.branchLabels ?? null,
    gatewayType: s.gatewayType ?? (s.stepType === "decision" ? "XOR" : null),
    terminatesPath: Boolean(s.terminatesPath),
    evidenceStatus: "inferred",
    stepStatus: "inferred",
    aiGenerated: true,
    sortOrder: i,
  } as any, STEP_FIELDS))).returning();

  for (let index = 0; index < stepDefs.length; index += 1) {
    const parentKey = stepDefs[index].parentGatewayKey ?? stepDefs[index].parentGatewayStepKey ?? stepDefs[index].sourceGatewayId;
    if (!parentKey) continue;
    const parentIndex = stepDefs.findIndex((candidate: any, candidateIndex: number) => getTobeStepKey(candidate, candidateIndex) === parentKey);
    const parentId = parentIndex >= 0 ? inserted[parentIndex]?.id : null;
    if (parentId && inserted[index]?.id) {
      await db.update(processStepsTable).set({ parentGatewayStepId: parentId } as any).where(eq(processStepsTable.id, inserted[index].id));
    }
  }

  await rebuildBranchAwareTobeEdges(engId, stepDefs, inserted, graphPackage.edges);
  const rawRows = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")))
    .orderBy(asc(processStepsTable.sortOrder));
  return { rawRows, rows: decryptMany(rawRows, STEP_FIELDS), stepDefs, graphPackage };
}

async function ensureTobeMap(engId: number, evidence: DesignEvidence, recommendations: any[]) {
  if (evidence.tobeSteps.length > 0) {
    const branchEvidence = evidence.rootCauses.some((r: any) => /exception|rework|drop|missing|reject|edd|escalat|delay/i.test(`${r.title ?? ""} ${r.description ?? ""}`)) ||
      evidence.asisSteps.some((s: any) => s.isRework || s.exceptions || /exception|rework|drop|missing|edd|escalat|chase/.test(`${s.stepName ?? ""} ${s.description ?? ""} ${s.pathType ?? ""}`.toLowerCase()));
    const edgeRows = await db.select().from(processEdgesTable)
      .where(and(eq(processEdgesTable.engagementId, engId), eq(processEdgesTable.layer, "tobe")));
    const hasBranchEdges = edgeRows.some((edge: any) => !["main", "handoff"].includes(String(edge.pathType ?? "main").toLowerCase()));
    if (!branchEvidence || hasBranchEdges) {
      return { rows: evidence.tobeSteps, action: "skipped" as const, message: "TO-BE map already exists" };
    }
    const repaired = await replaceTobeMapForDesignPackage(engId, evidence.tobeSteps);
    return { rows: repaired.rows, action: "repaired" as const, message: "TO-BE map repaired with branch-aware exception paths" };
  }
  if (evidence.asisSteps.length === 0) return { rows: [], action: "blocked" as const, message: "AS-IS steps are required before TO-BE map generation" };
  const { rows } = await replaceTobeMapForDesignPackage(engId, buildDeterministicTobeSteps(evidence, recommendations));
  const iterations = await db.select().from(tobeIterationsTable).where(eq(tobeIterationsTable.engagementId, engId));
  await db.insert(tobeIterationsTable).values({
    engagementId: engId,
    versionNumber: iterations.length + 1,
    label: `v${iterations.length + 1} — Design package baseline`,
    notes: `Generated from ${evidence.asisSteps.length} AS-IS steps, ${recommendations.length} recommendations, and the ${approachOrDefault(evidence.selectedApproach)} approach.`,
    steps: rows as any,
    statsSummary: {
      stepsTotal: rows.length,
      autoCount: rows.filter((s: any) => s.isAutomationCandidate).length,
      source: "design-package",
    } as any,
    optionType: approachOrDefault(evidence.selectedApproach),
    optionRationale: "Baseline future-state generated from captured evidence and selected programme approach.",
  });
  return { rows, action: "generated" as const, message: `${rows.length} TO-BE steps generated` };
}

async function ensureSop(engId: number, evidence: DesignEvidence, tobeSteps: any[]) {
  if (evidence.sop) return { row: evidence.sop, action: "skipped" as const, message: "SOP already exists" };
  if (tobeSteps.length === 0) return { row: null, action: "blocked" as const, message: "TO-BE map is required before SOP generation" };
  const processName = evidence.context?.targetProcess ?? evidence.context?.processObject ?? "Improved process";
  const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const contentSteps = tobeSteps.filter((s: any) => !["start", "end"].includes(s.stepType));
  const sopSteps = contentSteps.map((s: any, idx: number) => ({
    stepNumber: idx + 1,
    title: s.stepName,
    description: s.description ?? "Complete this activity according to the agreed process standard and hand off only when required inputs are complete.",
    role: s.ownerRole ?? s.swimlane ?? "Process team",
    system: s.systemTool ?? null,
    isAutomated: Boolean(s.isAutomationCandidate || s.stepClass === "automated"),
    warning: s.painPoints ? `Validate this control: ${s.painPoints}` : null,
  }));
  const [row] = await db.insert(sopDocumentsTable).values({
    engagementId: engId,
    processName,
    author: null,
    department: contentSteps[0]?.swimlane ?? contentSteps[0]?.ownerRole ?? null,
    approvedDate: today,
    version: "1.0",
    sopGoal: `Provide a consistent operating procedure for ${processName}, based on the selected Design approach and the captured process evidence. The SOP should be validated with the client before release.`,
    steps: sopSteps as any,
    notes: "• Use the agreed RACI for ownership and escalation.\n• Do not move work downstream until required inputs are complete.\n• Record exceptions and rework so the process owner can review trends.\n• Treat unverified assumptions as validation points before final rollout.",
    isDraft: true,
  }).returning();
  return { row, action: "generated" as const, message: "SOP generated from TO-BE map" };
}

function addPackageAction(action: string, section: DesignPackageSection, generated: string[], repaired: string[], skipped: string[], blockers: string[]) {
  if (action === "generated") generated.push(section);
  else if (action === "repaired") repaired.push(section);
  else if (action === "skipped") skipped.push(section);
  else if (action === "blocked") blockers.push(section);
}

async function generateDesignPackage(engId: number): Promise<DesignPackagePayload> {
  const generated: string[] = [];
  const repaired: string[] = [];
  const skipped: string[] = [];
  const blockers: string[] = [];
  const details: Record<string, string> = {};

  const initialEvidence = await loadDesignEvidence(engId);
  if (initialEvidence.asisSteps.length === 0 && initialEvidence.rootCauses.length === 0) {
    return {
      error: "Capture or Diagnose evidence is required before generating the Design package",
      status: "blocked",
      generated,
      repaired,
      skipped,
      blockers: ["recommendations", "tobeMap", "raciMatrix", "changeImpacts", "sop"],
      details,
      recommendations: [],
      techRecommendations: initialEvidence.techRecommendations,
      raciMatrix: initialEvidence.raciMatrix,
      changeImpacts: initialEvidence.changeImpacts,
      marketIntelligence: initialEvidence.marketIntelligence,
      tobeMap: { steps: initialEvidence.tobeSteps },
      sop: initialEvidence.sop,
      selectedApproach: initialEvidence.selectedApproach,
      evidenceSummary: deriveEvidenceSummary(initialEvidence),
    };
  }

  const recResult = await ensureRecommendations(engId, initialEvidence);
  addPackageAction(recResult.action, "recommendations", generated, repaired, skipped, blockers);
  details.recommendations = recResult.message;

  const afterRecsEvidence = await loadDesignEvidence(engId);
  const techResult = await ensureTechnologyRecommendations(engId, afterRecsEvidence, recResult.rows);
  addPackageAction(techResult.action, "techRecommendations", generated, repaired, skipped, blockers);
  details.techRecommendations = techResult.message;

  const tobeResult = await ensureTobeMap(engId, afterRecsEvidence, recResult.rows);
  addPackageAction(tobeResult.action, "tobeMap", generated, repaired, skipped, blockers);
  details.tobeMap = tobeResult.message;

  const afterTobeEvidence = await loadDesignEvidence(engId);
  const raciResult = await ensureRaci(engId, afterTobeEvidence);
  addPackageAction(raciResult.action, "raciMatrix", generated, repaired, skipped, blockers);
  details.raciMatrix = raciResult.message;

  const changeResult = await ensureChangeImpacts(engId, afterTobeEvidence, recResult.rows, techResult.rows);
  addPackageAction(changeResult.action, "changeImpacts", generated, repaired, skipped, blockers);
  details.changeImpacts = changeResult.message;

  const miResult = await ensureMarketIntelligence(engId, afterTobeEvidence);
  addPackageAction(miResult.action, "marketIntelligence", generated, repaired, skipped, blockers);
  details.marketIntelligence = miResult.message;

  const currentTobe = tobeResult.rows.length > 0 ? tobeResult.rows : afterTobeEvidence.tobeSteps;
  const sopResult = await ensureSop(engId, afterTobeEvidence, currentTobe);
  addPackageAction(sopResult.action, "sop", generated, repaired, skipped, blockers);
  details.sop = sopResult.message;

  const finalEvidence = await loadDesignEvidence(engId);
  await markGeneratedApproach(engId, finalEvidence.selectedApproach);

  const missingRequired = PACKAGE_SECTIONS.filter(section => {
    if (section === "recommendations") return finalEvidence.recommendations.length === 0;
    if (section === "techRecommendations") return approachOrDefault(finalEvidence.selectedApproach) !== "lean" && finalEvidence.techRecommendations.length === 0;
    if (section === "raciMatrix") return finalEvidence.raciMatrix.length === 0;
    if (section === "changeImpacts") return finalEvidence.changeImpacts.length === 0;
    if (section === "marketIntelligence") return !finalEvidence.marketIntelligence;
    if (section === "tobeMap") return finalEvidence.tobeSteps.length === 0;
    if (section === "sop") return !finalEvidence.sop;
    return false;
  });
  const status: DesignPackageStatus = missingRequired.length === 0
    ? "complete"
    : generated.length > 0 || repaired.length > 0 || skipped.length > 0
      ? "partial"
      : "blocked";

  return {
    status,
    generated,
    repaired,
    skipped,
    blockers: uniqueCompact([...blockers, ...missingRequired]),
    details,
    recommendations: finalEvidence.recommendations,
    techRecommendations: finalEvidence.techRecommendations,
    raciMatrix: finalEvidence.raciMatrix,
    changeImpacts: finalEvidence.changeImpacts,
    marketIntelligence: finalEvidence.marketIntelligence,
    tobeMap: { steps: finalEvidence.tobeSteps },
    sop: finalEvidence.sop,
    selectedApproach: finalEvidence.selectedApproach,
    evidenceSummary: deriveEvidenceSummary(finalEvidence),
  };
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

  try {
    const packageResult = await generateDesignPackage(engId);
    if (packageResult.status === "blocked" && packageResult.recommendations.length === 0) {
      res.status(400).json({
        error: packageResult.error ?? "Capture or Diagnose evidence is required before generating recommendations",
        status: packageResult.status,
        blockers: packageResult.blockers,
      });
      return;
    }
    res.json(packageResult.recommendations);
  } catch (err: any) {
    console.error("[recommendations/generate]", err);
    res.status(500).json({ error: err?.message ?? "Failed to generate Design recommendations" });
  }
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

router.post("/design/:engId/design-package/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }

  try {
    const packageResult = await generateDesignPackage(engId);
    if (packageResult.status === "blocked" && packageResult.recommendations.length === 0) {
      res.status(400).json({
        error: packageResult.error ?? "Capture or Diagnose evidence is required before generating the Design package",
        ...packageResult,
      });
      return;
    }
    res.json(packageResult);
  } catch (err: any) {
    console.error("[design-package/generate]", err);
    res.status(500).json({ error: err?.message ?? "Failed to generate Design package" });
  }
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
