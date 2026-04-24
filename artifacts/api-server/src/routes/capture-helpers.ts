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

// ── Extraction metadata (from new Phase A-E structured output) ────────────────

export interface ExtractionMeta {
  targetProcessName?: string | null;
  scopeSummary?: unknown;
  swimlanes?: unknown[];
  gateways?: unknown[];
  loops?: unknown[];
  endEvents?: unknown[];
  crossLaneLinkages?: unknown[];
  aliasResolutions?: unknown[];
  columnSemantics?: unknown[];
  outOfScopeEvents?: unknown[];
  unplacedEvents?: unknown[];
  unusedInputs?: unknown[];
  evidenceGaps?: unknown[];
  captureReadiness?: { score_0_100: number; reasons: string[] } | null;
  selfCheckNotes?: string | null;
}

// ── Import preview store (in-memory, TTL 30 min) ─────────────────────────────

export interface ImportPreview {
  batchId: string;
  engId: number;
  sessionId: number | null;
  dsId?: number | null;
  newItems: ClassifiedStep[];
  /** Parallel to newItems — floating-point sort-order hints for sequence-aware insertion */
  newItemsSortHints: number[];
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
  extractionMeta?: ExtractionMeta;
  expiresAt: number;
}

// ── Parse new Phase A-E structured output into RawExtractedItem[] ─────────────

export function parseExtractionOutputToItems(
  parsed: Record<string, unknown>,
  batchId: string,
): { rawItems: RawExtractedItem[]; extractionMeta: ExtractionMeta } {
  const swimlanes = (parsed.swimlanes as any[] | undefined) ?? [];
  const steps = (parsed.steps as any[] | undefined) ?? [];
  const gateways = (parsed.gateways as any[] | undefined) ?? [];
  const loops = (parsed.loops as any[] | undefined) ?? [];

  // Swimlane ID → name lookup
  const swMap: Record<string, string> = {};
  for (const sw of swimlanes) swMap[sw.id ?? ""] = sw.name ?? sw.id ?? "";

  // Step ID → name lookup (for gateway/loop target resolution)
  const stepNameById: Record<string, string> = {};
  for (const s of steps) stepNameById[s.id ?? ""] = s.name ?? "";

  // Gateway enrichment: the step that is a gateway gets branch labels from gateways[]
  // Key: the step ID that acts as the gateway (type="gateway" in steps[], or after_step_id in gateways[])
  const gwEnrich: Record<string, { primary: string; alternate: string; altTarget: string | null }> = {};
  for (const gw of gateways) {
    const paths = (gw.paths as any[]) ?? [];
    if (paths.length >= 2) {
      // Find the step that IS this gateway (step with type "gateway" that this gw describes)
      // gw.after_step_id is the step BEFORE the gateway; the gateway is often a separate step in steps[]
      // If there is a step with type "gateway" right after after_step_id, use that. Otherwise use after_step_id.
      const gwStepId = gw.id ?? gw.after_step_id ?? "";
      const altTargetId = paths[1].to_step_id;
      gwEnrich[gwStepId] = {
        primary: paths[0].label ?? "Yes",
        alternate: paths[1].label ?? "No",
        altTarget: altTargetId ? (stepNameById[altTargetId] ?? altTargetId) : null,
      };
    }
  }
  // Also enrich steps that have type "gateway" using their own ID
  for (const s of steps) {
    if ((s.type === "gateway" || s.type === "decision") && !gwEnrich[s.id]) {
      // Try to find a matching gateway by looking for one where after_step_id is the previous step
      gwEnrich[s.id] = gwEnrich[s.id] ?? { primary: "Yes", alternate: "No", altTarget: null };
    }
  }

  // Loop enrichment: step ID → loopback info
  const loopEnrich: Record<string, { backToName: string | null }> = {};
  for (const loop of loops) {
    loopEnrich[loop.from_step_id ?? ""] = {
      backToName: loop.back_to_step_id ? (stepNameById[loop.back_to_step_id] ?? null) : null,
    };
  }

  // Map steps[] to RawExtractedItem[]
  // Keep a parallel array of the raw AI step objects so we can cross-reference
  // their string IDs when resolving gateway paths below.
  const filteredSteps = steps.filter((s: any) => s.type !== "loop_marker");
  const rawItems: RawExtractedItem[] = filteredSteps.map((s: any) => {
      const stepType = (s.type === "gateway") ? "decision" : (s.type ?? "task");
      const gw = gwEnrich[s.id];
      const loop = loopEnrich[s.id];
      return {
        rawLabel: s.name ?? "Unnamed step",
        hint: (s.type === "gateway" || s.type === "decision") ? "action" : (loop ? "rework" : "action"),
        abstractionHint: "action-level",
        stepType,
        ownerRole: swMap[s.lane_id ?? ""] ?? (s.lane_id ?? null),
        swimlane: swMap[s.lane_id ?? ""] ?? null,
        systemTool: Array.isArray(s.systems_used) ? (s.systems_used as string[]).join(", ") : (s.systems_used ?? null),
        frequencyCount: s.metrics?.event_count ?? null,
        avgDurationMinutes: s.metrics?.median_time_to_complete_mins ?? null,
        description: s.description ?? null,
        painPoints: null,
        isBottleneck: s.flags?.volume_bottleneck === true,
        ownershipBottleneck: s.flags?.ownership_bottleneck === true,
        evidenceGapFlag: s.flags?.evidence_gap === true,
        isAutomationCandidate: s.flags?.automation_candidate === true,
        reworkRate: s.metrics?.rework_rate ?? null,
        ownerConcentration: s.owner_concentration ?? null,
        actionType: s.action_type ?? null,
        evidenceStatus: s.evidence_status ?? null,
        aiConfidence: s.confidence ?? null,
        branchLabelPrimary: gw?.primary ?? null,
        branchLabelAlternate: gw?.alternate ?? null,
        altBranchTargetLabel: gw?.altTarget ?? null,
        importBatchId: batchId,
        gatewayType: s.gateway_type ?? null,
        pathLabel: s.path_label ?? null,
        isParallelTrack: s.is_parallel_track === true,
        terminatesPath: s.terminates_path === true,
      } as RawExtractedItem;
    });

  // ── Gateway → branch-step resolver ───────────────────────────────────────
  // The AI often puts branching information correctly in gateways[] but omits
  // path_label / gateway_type on the individual steps in steps[].  This
  // post-pass resolves the gap by matching gateway path target IDs to rawItems.
  //
  // Also handles the reverse case: the AI sometimes puts gateway info ONLY on
  // the step (type="gateway") and leaves gateways[] empty — already handled by
  // gwEnrich above.
  const aiStepIdToItem = new Map<string, RawExtractedItem>();
  for (let i = 0; i < filteredSteps.length; i++) {
    const sid = filteredSteps[i].id;
    if (sid) aiStepIdToItem.set(String(sid), rawItems[i]);
  }

  for (const gw of gateways) {
    const paths = (gw.paths as any[]) ?? [];
    if (paths.length === 0) continue;

    // Locate the decision step — prefer gw.id (the step IS the gateway),
    // fall back to the step immediately after gw.after_step_id.
    const gwStepItem = gw.id ? aiStepIdToItem.get(String(gw.id)) : null;
    if (gwStepItem) {
      if (gwStepItem.stepType !== "decision") gwStepItem.stepType = "decision";
      if (!gwStepItem.gatewayType && gw.type) gwStepItem.gatewayType = gw.type;
    }

    // Assign path labels to every branch target step that doesn't already have one.
    // If the AI referenced a step ID that doesn't exist in steps[] (a "phantom ref"),
    // manufacture a stub step so the branch is not silently lost.
    for (const path of paths) {
      const targetId = path.to_step_id ? String(path.to_step_id) : null;
      if (!targetId) continue;
      let targetItem = aiStepIdToItem.get(targetId);

      if (!targetItem) {
        // Phantom reference — the AI wrote a gateway pointing to a step it never added.
        // Create a stub branch step derived from the path label.
        const stubLabel = path.label
          ? `${String(path.label)} path`
          : `Branch: ${targetId}`;
        const stub: RawExtractedItem = {
          rawLabel: stubLabel,
          hint: "action",
          abstractionHint: "action-level",
          stepType: "task",
          ownerRole: null,
          swimlane: null,
          systemTool: null,
          frequencyCount: null,
          avgDurationMinutes: null,
          description: `Auto-generated stub — AI referenced this step in a gateway path but did not emit it in steps[]. Label: "${path.label}"`,
          painPoints: null,
          isBottleneck: false,
          ownershipBottleneck: false,
          evidenceGapFlag: true,
          isAutomationCandidate: false,
          reworkRate: null,
          ownerConcentration: null,
          actionType: null,
          evidenceStatus: "hypothesis",
          aiConfidence: gw.confidence != null ? Number(gw.confidence) : 0.4,
          branchLabelPrimary: null,
          branchLabelAlternate: null,
          altBranchTargetLabel: null,
          importBatchId: batchId,
          gatewayType: null,
          pathLabel: path.label ? String(path.label) : null,
          isParallelTrack: false,
          terminatesPath: true,
        } as RawExtractedItem;
        rawItems.push(stub);
        aiStepIdToItem.set(targetId, stub);
        targetItem = stub;
      }

      if (targetItem && !targetItem.pathLabel && path.label) {
        targetItem.pathLabel = String(path.label);
        if (targetItem.aiConfidence == null && gw.confidence != null) {
          targetItem.aiConfidence = Number(gw.confidence);
        }
      }
    }
  }

  const extractionMeta: ExtractionMeta = {
    targetProcessName: parsed.target_process_name as string ?? null,
    scopeSummary: parsed.scope_summary ?? null,
    swimlanes: swimlanes,
    gateways: gateways,
    loops: loops,
    endEvents: (parsed.end_events as any[]) ?? [],
    crossLaneLinkages: (parsed.cross_lane_linkages as any[]) ?? [],
    aliasResolutions: (parsed.alias_resolutions as any[]) ?? [],
    columnSemantics: (parsed.column_semantics as any[]) ?? [],
    outOfScopeEvents: (parsed.out_of_scope_events as any[]) ?? [],
    unplacedEvents: (parsed.unplaced_events as any[]) ?? [],
    unusedInputs: (parsed.unused_inputs as any[]) ?? [],
    evidenceGaps: (parsed.evidence_gaps as any[]) ?? [],
    captureReadiness: (parsed.capture_readiness as any) ?? null,
    selfCheckNotes: (parsed.self_check_notes as string) ?? null,
  };

  return { rawItems, extractionMeta };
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
    ownershipBottleneck: Boolean((step as any).ownershipBottleneck),
    evidenceGapFlag: Boolean((step as any).evidenceGapFlag),
    reworkRate: (step as any).reworkRate ?? null,
    ownerConcentration: (step as any).ownerConcentration ?? null,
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
    evidenceStatus: classified.evidenceStatus ?? "inferred",
    branchLabels: classified.branchLabels ?? null,
    ownershipBottleneck: classified.ownershipBottleneck ?? false,
    evidenceGapFlag: classified.evidenceGapFlag ?? false,
    reworkRate: classified.reworkRate ?? null,
    ownerConcentration: classified.ownerConcentration ?? null,
    sourceStepId: classified.sourceStepId ?? null,
    gatewayType: classified.gatewayType ?? null,
    pathLabel: classified.pathLabel ?? null,
    isParallelTrack: classified.isParallelTrack ?? false,
    terminatesPath: classified.terminatesPath ?? false,
  } as any, STEP_FIELDS);
}
