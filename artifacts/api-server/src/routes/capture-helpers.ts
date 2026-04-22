/**
 * Shared constants, types, and utility functions used across all capture sub-routers.
 */
import { encryptFields } from "../lib/crypto";
import { classifyItems, type ClassifiedStep, type MergeMatch } from "../lib/pipeline";

// ── Field encryption lists ────────────────────────────────────────────────────

export const STEP_FIELDS = ["stepName","rawLabel","description","painPoints","inputs","outputs","reviewNotes","classificationReason"] as const;
export const SESSION_FIELDS = ["name","processAreaFocus","recordedByName","notes","agendaItems","outcomeSummary","missingAfterSession"] as const;
export const GAP_FIELDS = ["gapDescription","questionsToAsk"] as const;
export const DS_FIELDS = ["description","aiSummary","keyInsights","warnings","fileName"] as const;
export const TRANSCRIPT_FIELDS = ["rawTranscript","processedStepsJson"] as const;
export const PROC_FIELDS = ["processStep","procedure"] as const;
export const MAP_FIELDS = ["mermaidSyntax","description"] as const;
export const CTX_FIELDS = ["businessDescription","sector","companySize","geography","targetProcess","problemStatement","systemsInUse","previousAttempts","constraints","successCriteria","painPoints"] as const;
export const RESEARCH_FIELDS = ["sectorBenchmarks","bestPractices","regulatoryContext","technologyLandscape"] as const;
export const RC_FIELDS_DECRYPT = ["title","description","whyChain","linkedSteps","linkedStepNames","impactedKpi","opportunitySize","symptomDescription","rootCauseCategory"] as const;
export const ES_FIELDS = ["sourceName","notes","rawContent","detectedSystem"] as const;
export const CONFLICT_FIELDS = ["description","resolutionNotes"] as const;
export const PROC_CONTEXT_FIELDS = [
  "processName","processDescription","caseObject","caseIdType","processTrigger","endState","successOutcome",
  "teamsInvolved","systemsInUse","knownPainPoints","normalPathSummary","exceptionPathSummary",
  "scopeBoundaries","inScope","outOfScope","evidenceGaps","complianceRequirements",
  "processCategory","secondaryObjects","objectRelationships",
  "accountableOwner","approversReviewers","manualToolsUsed","supportingDocuments",
  "currentKPIs","targetKPIs",
  "missingRolesToInterview","missingSystemsToCapture","missingDocumentsToCollect",
] as const;

// ── Import preview store (in-memory, TTL 30 min) ─────────────────────────────

export interface ImportPreview {
  batchId: string;
  engId: number;
  sessionId: number | null;
  dsId?: number | null;
  newItems: ClassifiedStep[];
  matches: MergeMatch[];
  meta: {
    processName: string;
    summary: string;
    keyInsights: string[];
    warnings: string[];
    columnsDetected?: Record<string, string | null>;
    stats?: Record<string, unknown>;
    rowStats: string;
    truncated: boolean;
    totalRowsInFile: number;
    rowsAnalysed: number;
  };
  expiresAt: number;
}

export const importPreviews = new Map<string, ImportPreview>();

export function pruneImportPreviews() {
  const now = Date.now();
  for (const [k, v] of importPreviews) {
    if (v.expiresAt < now) importPreviews.delete(k);
  }
}

// ── Mermaid sanitizer ─────────────────────────────────────────────────────────

export function sanitizeMermaid(raw: string): string {
  let syntax = raw.replace(/^```(?:mermaid)?\n?/gm, "").replace(/```$/gm, "").trim();
  const lines = syntax.split("\n");
  const fixed = lines.map(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("%%") || /^(flowchart|graph|subgraph|end|style|classDef|class|linkStyle|direction)\b/.test(trimmed)) {
      return line;
    }
    let out = line;
    out = out.replace(/(\w[\w]*)\[([^"\[\]\n]+)\]/g, (_m, id, label) => {
      if (/[(){}%#<>]/.test(label)) {
        const clean = label.replace(/[(){}%#<>]/g, " ").replace(/\s+/g, " ").trim();
        return `${id}["${clean}"]`;
      }
      return _m;
    });
    out = out.replace(/(\w[\w]*)\{([^"{\}\n]+)\}/g, (_m, id, label) => {
      if (/[()%#<>]/.test(label)) {
        const clean = label.replace(/[()%#<>]/g, " ").replace(/\s+/g, " ").trim();
        return `${id}{"${clean}"}`;
      }
      return _m;
    });
    out = out.replace(/\|([^|\n]+)\|/g, (_m, label) => {
      if (/[(){}%#<>]/.test(label)) {
        const clean = label.replace(/[(){}%#<>]/g, " ").replace(/\s+/g, " ").trim();
        return `|${clean}|`;
      }
      return _m;
    });
    return out;
  });
  return fixed.join("\n");
}

// ── Step insert helpers ───────────────────────────────────────────────────────

export function buildStepInsertValues(step: Record<string, unknown>, engId: number, sessionId?: number | null, sortOrder?: number, layer: string = "asis") {
  return encryptFields({
    engagementId: engId,
    captureSessionId: (sessionId && sessionId > 0) ? sessionId : null,
    layer,
    stepName: String(step.stepName ?? "Unnamed step"),
    description: step.description ? String(step.description) : null,
    ownerRole: step.ownerRole ? String(step.ownerRole) : null,
    systemTool: step.systemTool ? String(step.systemTool) : null,
    stepClass: String(step.stepClass ?? "manual"),
    stepType: String(step.stepType ?? "task"),
    bpmnElementType: step.bpmnElementType ? String(step.bpmnElementType) : null,
    swimlane: step.swimlane ? String(step.swimlane) : null,
    isBottleneck: Boolean(step.isBottleneck),
    isRework: Boolean(step.isRework),
    isValueAdd: step.isValueAdd !== false,
    isAutomationCandidate: Boolean(step.isAutomationCandidate),
    painPoints: step.painPoints ? String(step.painPoints) : null,
    inputs: step.inputs ? String(step.inputs) : null,
    outputs: step.outputs ? String(step.outputs) : null,
    sortOrder: sortOrder ?? 0,
    branchLabels: (step.branchLabels && typeof step.branchLabels === "object") ? step.branchLabels : null,
  } as any, STEP_FIELDS);
}

export function buildClassifiedStepInsert(
  classified: ReturnType<typeof classifyItems>[number],
  engId: number,
  sessionId: number | null | undefined,
  sortOrder: number,
  layer: string = "asis",
  dataSourceId?: number | null,
  importBatchId?: string | null,
) {
  const dbPathType =
    classified.pathType === "main_path"      ? "normal"    :
    classified.pathType === "improvement_only"? "normal"   :
    classified.pathType === "rework_path"    ? "rework"    :
    classified.pathType === "exception_path" ? "exception" :
    classified.pathType === "decision_step"  ? "decision"  :
    classified.pathType === "wait_step"      ? "wait"      :
    classified.pathType === "handoff_step"   ? "handoff"   :
    classified.pathType === "review_step"    ? "normal"    :
    classified.pathType === "control_step"   ? "normal"    :
    classified.pathType;

  return encryptFields({
    engagementId: engId,
    captureSessionId: (sessionId && sessionId > 0) ? sessionId : null,
    layer,
    stepName: classified.stepName,
    rawLabel: classified.rawLabel,
    description: classified.description,
    ownerRole: classified.ownerRole,
    systemTool: classified.systemTool,
    stepClass: classified.stepClass,
    stepType: classified.stepType,
    bpmnElementType: classified.bpmnElementType,
    swimlane: classified.swimlane,
    isBottleneck: classified.isBottleneck,
    isRework: classified.isRework,
    isValueAdd: classified.isValueAdd,
    isAutomationCandidate: classified.isAutomationCandidate,
    painPoints: classified.painPoints,
    inputs: classified.inputs,
    outputs: classified.outputs,
    sortOrder,
    handleTimeMinutes: classified.handleTimeMinutes,
    objectType: classified.objectType,
    abstractionLevel: classified.abstractionLevel,
    objectTypeConfidence: classified.objectTypeConfidence,
    classificationReason: classified.classificationReason,
    canonicalStepKey: classified.canonicalStepKey,
    canonicalStepFamily: classified.canonicalStepFamily,
    canonicalMappingConfidence: classified.canonicalMappingConfidence,
    pathType: dbPathType,
    pathClassificationConfidence: classified.pathClassificationConfidence,
    evidenceConfidenceScore: classified.evidenceConfidenceScore,
    impactScore: classified.impactScore,
    dataQualityScore: classified.dataQualityScore,
    duplicateArtefactFlag: classified.duplicateArtefactFlag,
    duplicateClusterKey: classified.duplicateClusterKey,
    anomalyFlags: classified.anomalyFlags,
    frequencyCount: classified.frequencyCount,
    importBatchId: importBatchId ?? classified.importBatchId,
    aiGenerated: true,
    confidenceScore: classified.evidenceConfidenceScore,
    dataSourceId: dataSourceId ?? null,
    evidenceSource: "imported",
    stepStatus: "confirmed",
    evidenceStatus: "inferred",
    branchLabels: classified.branchLabels ?? null,
  } as any, STEP_FIELDS);
}
