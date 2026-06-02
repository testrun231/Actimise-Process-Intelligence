/**
 * Capture AS-IS extraction validator.
 * Layer 1: deterministic structural + semantic checks (no AI call).
 * Layer 2: AI semantic review via the configured OpenAI model (only if Layer 1 passes).
 *
 * Runs between the extractor and the persistence layer. Does not modify
 * the extraction output — purely returns a ValidationOutcome.
 */

import { getConfiguredOpenAiTextModelId, openai } from "./ai";

// ─── Public types ─────────────────────────────────────────────────────────────

export type ValidationIssue = {
  code: string;
  severity: "block" | "warn";
  field: string;
  message: string;
  suggestion?: string;
};

export type ValidationOutcome = {
  status: "pass" | "warn" | "block";
  blockingIssues: ValidationIssue[];
  warnings: ValidationIssue[];
  summary: string;
  checkedAt: string;
};

// ─── Extraction payload type (v2 output shape) ────────────────────────────────

export type CaptureSwimLane = {
  id: string;
  name: string;
  description?: string | null;
  actor_type?: string;
  canonical_actors?: string[];
};

export type CaptureStep = {
  id: string;
  lane_id: string;
  type: string;
  name: string;
  description?: string | null;
  evidence_status: string;
  evidence_source_ids?: string[];
  confidence: number;
  flags?: {
    volume_bottleneck?: boolean;
    ownership_bottleneck?: boolean;
    automation_candidate?: boolean;
    evidence_gap?: boolean;
  };
  metrics?: {
    event_count?: number;
    median_time_to_complete_mins?: number | null;
    rework_rate?: number;
  };
  owner_concentration?: {
    top_actor?: string;
    top_actor_share?: number;
  };
};

export type CaptureGateway = {
  id: string;
  type?: string;
  description?: string;
  after_step_id: string;
  evidence_status?: string;
  confidence?: number;
  paths: Array<{ label: string; to_step_id: string; evidence_source_ids?: string[] }>;
};

export type CaptureLoop = {
  id: string;
  from_step_id: string;
  back_to_step_id: string;
  trigger_condition?: string;
  observed_frequency?: string;
  evidence_source_ids?: string[];
};

export type CaptureEndEvent = {
  id: string;
  name: string;
  after_step_id?: string;
  evidence_source_ids?: string[];
};

export type CaptureCrossLaneLinkage = {
  from_step_id: string;
  to_step_id: string;
  linkage_quality?: string;
};

export type CaptureAliasResolution = {
  canonical: string;
  surface_forms: string[];
  merge_rule?: string;
  confidence?: number;
};

export type CaptureOutOfScopeEvent = {
  event_type: string;
  apparent_process?: string;
  exclusion_rule?: string;
};

export type CaptureExtractionPayload = {
  target_process_name?: string;
  processName?: string;
  low_evidence_warning?: boolean;
  scope_summary?: {
    in_scope?: string[];
    out_of_scope?: string[];
    scope_confidence?: string;
  } | string | null;
  swimlanes?: CaptureSwimLane[];
  steps?: CaptureStep[];
  gateways?: CaptureGateway[];
  loops?: CaptureLoop[];
  end_events?: CaptureEndEvent[];
  cross_lane_linkages?: CaptureCrossLaneLinkage[];
  alias_resolutions?: CaptureAliasResolution[];
  out_of_scope_events?: CaptureOutOfScopeEvent[];
  self_check_notes?: string | null;
};

export type ValidatorContext = {
  targetProcessName: string;
  sourceFileRowCounts: Record<string, number>;
  discoveryContext?: string;
  inputSourceRowIds?: Set<string>;
  skipReferentialChecks?: boolean;
  totalSourceRows?: number;  // combined row count across all sources in the batch
};

// ─── Layer 1 helpers ──────────────────────────────────────────────────────────

function safeText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function safeLower(value: unknown): string {
  return safeText(value).toLowerCase().trim();
}

function block(code: string, field: string, message: string, suggestion?: string): ValidationIssue {
  return { code, severity: "block", field, message, suggestion };
}

function warn(code: string, field: string, message: string, suggestion?: string): ValidationIssue {
  return { code, severity: "warn", field, message, suggestion };
}

// 1.1 Schema presence
function checkSchemaPresence(p: CaptureExtractionPayload): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const processName = safeText(p.target_process_name ?? p.processName);
  if (!processName || processName.trim() === "") {
    issues.push(warn("MISSING_PROCESS_NAME", "target_process_name", "target_process_name is missing or empty.", "Ensure the extractor populates target_process_name from the discovery context."));
  }
  const swimlanes = p.swimlanes ?? [];
  if (swimlanes.length === 0) {
    issues.push(warn("SWIMLANES_EMPTY", "swimlanes", "No swimlanes emitted.", "Extractor must define at least one swimlane."));
  }
  const steps = p.steps ?? [];
  // NOTE: zero-step check is handled in validateCaptureExtraction with small-batch awareness
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s == null || typeof s !== "object") {
      issues.push(warn("MALFORMED_STEP", `steps[${i}]`, `Step ${i} is not a valid object.`));
      continue;
    }
    for (const f of ["id", "lane_id", "type", "name", "evidence_status", "confidence"] as const) {
      const val = s[f as keyof CaptureStep];
      if (val === undefined || val === null || val === "") {
        issues.push(warn(`MISSING_STEP_FIELD_${f.toUpperCase()}`, `steps[${i}].${f}`, `Step ${i} (id=${safeText(s.id) || "?"}) is missing required field '${f}'.`));
      }
    }
  }
  for (let i = 0; i < (p.gateways ?? []).length; i++) {
    const g = (p.gateways ?? [])[i];
    if (g == null || typeof g !== "object" || !Array.isArray(g.paths) || g.paths.length < 2) {
      issues.push(warn("MALFORMED_GATEWAY", `gateways[${i}]`, `Gateway ${safeText(g?.id) || i} has fewer than 2 paths.`, "Every gateway must branch to at least 2 destinations."));
    }
  }
  for (let i = 0; i < (p.end_events ?? []).length; i++) {
    const ee = (p.end_events ?? [])[i];
    if (ee == null || typeof ee !== "object" || safeText(ee.name).trim() === "") {
      issues.push(warn("MALFORMED_END_EVENT", `end_events[${i}]`, `End event ${safeText(ee?.id) || i} has no name.`));
    }
  }
  for (let i = 0; i < (p.loops ?? []).length; i++) {
    const l = (p.loops ?? [])[i];
    if (l == null || typeof l !== "object" || !safeText(l.from_step_id) || !safeText(l.back_to_step_id)) {
      issues.push(warn("MALFORMED_LOOP", `loops[${i}]`, `Loop ${safeText(l?.id) || i} missing from_step_id or back_to_step_id.`));
    }
  }
  return issues;
}

// 1.2 Referential integrity
function checkReferentialIntegrity(p: CaptureExtractionPayload): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const stepIds = new Set((p.steps ?? []).map(s => safeText(s?.id)).filter(Boolean));
  const laneIds = new Set((p.swimlanes ?? []).map(sl => safeText(sl?.id)).filter(Boolean));
  const endEventIds = new Set((p.end_events ?? []).map(ee => safeText(ee?.id)).filter(Boolean));
  const reachableTargets = new Set([...stepIds, ...endEventIds]);

  for (let i = 0; i < (p.steps ?? []).length; i++) {
    const s = (p.steps ?? [])[i];
    const laneId = safeText(s?.lane_id);
    if (laneId && !laneIds.has(laneId)) {
      issues.push(block("ORPHAN_STEP_LANE", `steps[${i}].lane_id`, `Step '${safeText(s?.name) || i}' references lane_id '${laneId}' which does not exist in swimlanes.`, "Ensure lane IDs in steps match the swimlanes[] array."));
    }
  }
  for (let i = 0; i < (p.gateways ?? []).length; i++) {
    const g = (p.gateways ?? [])[i];
    const afterStepId = safeText(g?.after_step_id);
    const gatewayId = safeText(g?.id) || String(i);
    if (afterStepId && !stepIds.has(afterStepId)) {
      issues.push(warn("ORPHAN_GATEWAY_REF", `gateways[${i}].after_step_id`, `Gateway ${gatewayId} references after_step_id '${afterStepId}' which does not exist.`));
    }
    const paths = Array.isArray(g?.paths) ? g.paths : [];
    for (let j = 0; j < paths.length; j++) {
      const path = paths[j];
      const toStepId = safeText(path?.to_step_id);
      if (toStepId && !reachableTargets.has(toStepId)) {
        issues.push(warn("ORPHAN_GATEWAY_REF", `gateways[${i}].paths[${j}].to_step_id`, `Gateway path '${safeText(path?.label)}' points to '${toStepId}' which does not exist.`));
      }
    }
  }
  for (let i = 0; i < (p.loops ?? []).length; i++) {
    const l = (p.loops ?? [])[i];
    const loopId = safeText(l?.id) || String(i);
    const fromStepId = safeText(l?.from_step_id);
    const backToStepId = safeText(l?.back_to_step_id);
    if (fromStepId && !stepIds.has(fromStepId)) {
      issues.push(warn("ORPHAN_LOOP_REF", `loops[${i}].from_step_id`, `Loop ${loopId} from_step_id '${fromStepId}' does not exist in steps.`));
    }
    if (backToStepId && !stepIds.has(backToStepId)) {
      issues.push(warn("ORPHAN_LOOP_REF", `loops[${i}].back_to_step_id`, `Loop ${loopId} back_to_step_id '${backToStepId}' does not exist in steps.`));
    }
  }
  for (let i = 0; i < (p.cross_lane_linkages ?? []).length; i++) {
    const cl = (p.cross_lane_linkages ?? [])[i];
    const fromId = safeText(cl?.from_step_id);
    const toId = safeText(cl?.to_step_id);
    const fromStep = (p.steps ?? []).find(s => safeText(s?.id) === fromId);
    const toStep = (p.steps ?? []).find(s => safeText(s?.id) === toId);
    if (!fromStep || !toStep) {
      issues.push(warn("INVALID_CROSS_LANE_LINKAGE", `cross_lane_linkages[${i}]`, `Cross-lane linkage references step IDs that do not exist.`));
    } else if (fromStep.lane_id === toStep.lane_id) {
      issues.push(warn("INVALID_CROSS_LANE_LINKAGE", `cross_lane_linkages[${i}]`, `Cross-lane linkage from '${fromId}' to '${toId}' are in the same swimlane — intra-lane connections are valid BPMN.`));
    }
  }
  return issues;
}

// 1.3 Target-process anchoring
function checkProcessAnchoring(p: CaptureExtractionPayload, ctx: ValidatorContext): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const extracted = safeLower(p.target_process_name ?? p.processName);
  const expected = safeLower(ctx.targetProcessName);

  // Fuzzy match: count how many significant words from expected appear in extracted (and vice versa)
  const stopWords = new Set(["to", "the", "a", "an", "and", "or", "of", "for", "in", "on", "at", "is", "with", "from"]);
  const sig = (s: string) => s.split(/\s+/).filter(w => w.length > 2 && !stopWords.has(w));
  const expWords = sig(expected);
  const extWords = sig(extracted);
  if (expWords.length > 0 && extWords.length > 0) {
    const overlap = expWords.filter(w => extWords.some(ew => ew.includes(w) || w.includes(ew)));
    const overlapRatio = overlap.length / expWords.length;
    if (overlapRatio < 0.25 && extracted !== "" && expected !== "") {
      issues.push(warn("PROCESS_DRIFT", "target_process_name",
        `Extractor target process '${p.target_process_name ?? p.processName ?? ""}' does not match discovery target '${ctx.targetProcessName}'. Extractor may have drifted onto a sub-process or unrelated process.`,
        `Re-run the extraction with an explicit target process anchor: '${ctx.targetProcessName}'.`));
    }
  }

  const scopeSummary = typeof p.scope_summary === "string"
    ? (() => { try { return JSON.parse(p.scope_summary as string); } catch { return null; } })()
    : p.scope_summary;
  const inScope: string[] = scopeSummary?.in_scope ?? [];
  const inScopeText = inScope.join(" ");
  if (inScopeText.split(/\s+/).filter(Boolean).length < 10) {
    issues.push(warn("WEAK_SCOPE_SUMMARY", "scope_summary.in_scope",
      "Scope summary in_scope field is too brief (fewer than 10 words).",
      "Describe what process activities are in scope in enough detail for a client review."));
  }
  return issues;
}

// 1.4 Evidence discipline
function checkEvidenceDiscipline(p: CaptureExtractionPayload, ctx?: ValidatorContext): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const steps = p.steps ?? [];
  if (steps.length === 0) return issues;

  const inferredStatuses = new Set(["inferred", "hypothesis"]);
  let inferredCount = 0;

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.evidence_status === "observed" && (!s.evidence_source_ids || s.evidence_source_ids.length === 0)) {
      issues.push(warn("OBSERVED_WITHOUT_SOURCES", `steps[${i}].evidence_source_ids`,
        `Step '${s.name}' has evidence_status 'observed' but no evidence_source_ids.`,
        "Add the source row IDs that were observed, or change evidence_status to 'inferred'."));
    }
    if (typeof s.confidence === "number" && s.confidence > 0.7 && inferredStatuses.has(s.evidence_status)) {
      issues.push(warn("OVERCONFIDENT_INFERENCE", `steps[${i}].confidence`,
        `Step '${s.name}' has confidence ${s.confidence} but evidence_status '${s.evidence_status}'. High confidence requires observed/transcript_supported evidence.`,
        "Lower the confidence to ≤ 0.7 or upgrade evidence_status to 'observed'."));
    }
    if (inferredStatuses.has(s.evidence_status)) inferredCount++;
  }

  const inferredPct = inferredCount / steps.length;

  // Tiered block threshold based on combined source row count (Step 4.1)
  const totalRows = ctx?.totalSourceRows
    ?? (ctx ? Object.values(ctx.sourceFileRowCounts).reduce((a, b) => a + b, 0) : 0);
  let blockThreshold: number;
  let thresholdLabel: string;
  if (totalRows < 50) {
    blockThreshold = 0.85;
    thresholdLabel = "85%";
  } else if (totalRows < 200) {
    blockThreshold = 0.70;
    thresholdLabel = "70%";
  } else {
    blockThreshold = 0.60;
    thresholdLabel = "60%";
  }

  const relaxed = blockThreshold > 0.60;
  if (relaxed) {
    issues.push(warn("SMALL_DATASET_ADJUSTMENT", "steps",
      `Evidence thresholds relaxed due to small dataset (${totalRows} rows). PREDOMINANTLY_INFERRED block threshold raised to ${thresholdLabel}. Consider capturing additional sources before presenting to client.`,
      "Upload additional data sources or record a session to strengthen evidence."));
  }

  if (inferredPct > blockThreshold) {
    issues.push(warn("PREDOMINANTLY_INFERRED", "steps",
      `${Math.round(inferredPct * 100)}% of steps (${inferredCount}/${steps.length}) have inferred/hypothesis evidence. Consider collecting more source data before presenting to a client.`,
      "Upload additional data sources or record a session to strengthen evidence."));
  } else if (inferredPct > 0.40 && !p.low_evidence_warning) {
    issues.push(warn("MISSING_LOW_EVIDENCE_FLAG", "low_evidence_warning",
      `${Math.round(inferredPct * 100)}% of steps are inferred/hypothesis but low_evidence_warning is not set to true.`,
      "Set low_evidence_warning: true in the extractor output."));
  }
  return issues;
}

// 1.5 Swimlane sanity
function checkSwimlaneSanity(p: CaptureExtractionPayload, ctx: ValidatorContext): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const swimlanes = p.swimlanes ?? [];
  const steps = p.steps ?? [];

  if (swimlanes.length < 2) {
    issues.push(warn("TOO_FEW_LANES", "swimlanes",
      `Only ${swimlanes.length} swimlane(s) defined. Processes should have at least 2 swimlanes.`,
      "Separate customer, internal operations, and external supplier actors into distinct swimlanes."));
  }

  const discoveryLower = safeLower(ctx.discoveryContext);
  const mentionsCustomer = /\b(customer|guest|client|visitor|user|patient|tenant|resident)\b/.test(discoveryLower);
  if (mentionsCustomer) {
    const hasCustomerLane = swimlanes.some(sl => {
      const n = safeLower(sl?.name);
      return sl?.actor_type === "customer" ||
        /\b(customer|guest|client|visitor|user|patient|tenant|resident)\b/.test(n);
    });
    if (!hasCustomerLane) {
      issues.push(warn("MISSING_CUSTOMER_LANE", "swimlanes",
        "Discovery context mentions customers/guests but no customer-facing swimlane exists.",
        "Add a swimlane for the customer/guest actor (actor_type: 'customer')."));
    }
  }

  const stepsByLane: Record<string, number> = {};
  for (const s of steps) {
    const laneId = safeText(s?.lane_id);
    if (laneId) stepsByLane[laneId] = (stepsByLane[laneId] ?? 0) + 1;
  }
  for (const sl of swimlanes) {
    const laneId = safeText(sl?.id);
    const laneName = safeText(sl?.name) || laneId || "unnamed";
    const count = stepsByLane[laneId] ?? 0;
    if (count === 0) {
      issues.push(warn("EMPTY_LANE", `swimlanes[id=${laneId || "unknown"}]`,
        `Swimlane '${laneName}' has no steps assigned to it.`,
        "Remove empty swimlanes or assign at least one step."));
    }
  }
  return issues;
}

// 1.6 Step naming
const IMPERATIVE_VERBS = new Set([
  "receive", "send", "review", "triage", "assign", "respond", "dispatch",
  "chase", "escalate", "resolve", "close", "flag", "log", "update", "check",
  "confirm", "cancel", "record", "capture", "route", "handle", "verify",
  "notify", "request", "approve", "reject", "validate", "retry", "reschedule",
  "correct", "identify", "classify", "await", "submit", "process", "extract",
  "analyse", "analyze", "generate", "create", "trigger", "complete", "assess",
  "investigate", "raise", "issue", "forward",
]);

function checkStepNaming(p: CaptureExtractionPayload): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (let i = 0; i < (p.steps ?? []).length; i++) {
    const s = (p.steps ?? [])[i];
    const stepName = safeText(s?.name);
    if (!stepName) continue;
    const words = stepName.trim().split(/\s+/);
    if (words.length < 3 || words.length > 6) {
      issues.push(warn("STEP_NAME_LENGTH", `steps[${i}].name`,
        `Step '${stepName}' has ${words.length} word(s). Step names should be 3–6 words.`,
        "Use a concise imperative-verb phrase, e.g. 'Review guest complaint details'."));
    }
    const firstWord = words[0]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
    if (firstWord && !IMPERATIVE_VERBS.has(firstWord)) {
      issues.push(warn("NON_IMPERATIVE_NAME", `steps[${i}].name`,
        `Step '${stepName}' does not start with an imperative verb (first word: '${words[0]}').`,
        "Rename to start with a verb such as 'Receive', 'Review', 'Send', 'Triage', etc."));
    }
  }
  return issues;
}

// 1.7 Hallucinated evidence references
function checkHallucinatedSources(p: CaptureExtractionPayload, ctx: ValidatorContext): ValidationIssue[] {
  if (!ctx.inputSourceRowIds) return [];
  const issues: ValidationIssue[] = [];
  const validIds = ctx.inputSourceRowIds;
  for (let i = 0; i < (p.steps ?? []).length; i++) {
    const s = (p.steps ?? [])[i];
    const evidenceSourceIds = Array.isArray(s?.evidence_source_ids) ? s.evidence_source_ids : [];
    for (const srcId of evidenceSourceIds) {
      if (srcId !== "inferred_no_source" && !validIds.has(srcId)) {
        issues.push(warn("HALLUCINATED_SOURCE_ID", `steps[${i}].evidence_source_ids`,
          `Step '${safeText(s?.name) || i}' references evidence source '${srcId}' which does not exist in the input data.`,
          "Remove the hallucinated source ID or replace with 'inferred_no_source'."));
      }
    }
  }
  return issues;
}

// 1.8 Branching sanity
function checkBranchingSanity(p: CaptureExtractionPayload, ctx: ValidatorContext): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const steps = p.steps ?? [];
  const gateways = p.gateways ?? [];
  const swimlanes = p.swimlanes ?? [];

  const discoveryLower = safeLower(ctx.discoveryContext);
  const mentionsExternalParty = /\b(customer|guest|supplier|client|partner|external|vendor)\b/.test(discoveryLower);

  if (mentionsExternalParty && steps.length > 5 && gateways.length === 0) {
    issues.push(warn("MISSING_BRANCHING", "gateways",
      `Process has ${steps.length} steps and involves external parties but has no gateways (decision points).`,
      "A customer-facing process with no decision points is likely over-simplified. Add gateways for scope/urgency/acceptance decisions."));
  }

  const discoveryMentionsMultipleChannels = /\b(multiple|several|various|different)\s+(product|channel|team|system|source)\b/.test(discoveryLower);
  const outOfScope = p.out_of_scope_events ?? [];
  if (discoveryMentionsMultipleChannels && outOfScope.length === 0) {
    issues.push(warn("NO_SCOPE_FILTERING_APPLIED", "out_of_scope_events",
      "Discovery context suggests multiple products or channels but out_of_scope_events is empty.",
      "Explicitly classify events from other products/channels as out-of-scope in the extraction."));
  }

  const hasExternalLane = swimlanes.some(sl => {
    const n = safeLower(sl?.name);
    return /\b(customer|guest|client|visitor|supplier|vendor|external)\b/.test(n);
  });
  if (hasExternalLane && swimlanes.length < 3) {
    issues.push(warn("TOO_FEW_LANES_CUSTOMER_FACING", "swimlanes",
      `Customer-facing process has only ${swimlanes.length} swimlane(s). Minimum is 3 (customer, internal ops, external supplier/contractor).`,
      "Add swimlanes for each distinct actor group."));
  }
  return issues;
}

// 1.9 Alias resolution presence
function checkAliasResolutions(p: CaptureExtractionPayload): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (let i = 0; i < (p.swimlanes ?? []).length; i++) {
    const sl = (p.swimlanes ?? [])[i];
    if ((sl?.canonical_actors ?? []).length > 1) {
      const resolved = (p.alias_resolutions ?? []).some(ar =>
        safeLower(ar?.canonical) === safeLower(sl?.name) ||
        (sl?.canonical_actors ?? []).some(ca => safeLower(ca) === safeLower(ar?.canonical))
      );
      if (!resolved) {
        issues.push(warn("MISSING_ALIAS_RESOLUTIONS", `swimlanes[${i}].canonical_actors`,
          `Swimlane '${safeText(sl?.name) || safeText(sl?.id) || i}' has multiple canonical actors but no alias_resolutions entry.`,
          "Add an alias_resolutions entry for each actor with multiple surface forms."));
      }
    }
  }
  return issues;
}

// 1.10 Self-check completeness
function checkSelfCheck(p: CaptureExtractionPayload): ValidationIssue[] {
  if (!p.self_check_notes || p.self_check_notes.trim() === "") {
    return [warn("MISSING_SELF_CHECK", "self_check_notes",
      "self_check_notes is empty. The extractor did not record its self-check gate results.",
      "Ensure the extractor runs Rule K (self-check) and writes findings to self_check_notes.")];
  }
  return [];
}

// ─── Layer 2 — AI semantic review ─────────────────────────────────────────────

const LAYER2_SYSTEM_PROMPT = `You are a process-extraction validator, not an extractor. You do not rewrite or regenerate output. You read a JSON extraction from a Capture phase and return a list of semantic issues the extractor may have made, with specific JSON-path references.

You check the following, each in turn. For each issue found, emit one entry in the issues array of your output.

1. QUALIFIER EVIDENCE. For every step name or description that uses a charged qualifier — "safety", "compliance", "legal", "regulatory", "financial", "security", "urgent" — check whether the step's evidence_source_ids and description plausibly support the qualifier. If a step is named "Assess Urgency and Safety" but the evidence references only refund/review-related messages, flag it. Code: UNSUPPORTED_QUALIFIER, severity: warn.

2. GATEWAY PATH ASYMMETRY. For every gateway, check that the paths are genuinely distinct (not the same destination with different labels) and that the labels are meaningfully different. Code: DEGENERATE_GATEWAY, severity: warn.

3. OUT-OF-SCOPE COMPLETENESS. If out_of_scope_events is non-empty, check that each entry has a sensible apparent_process and exclusion_rule. If an entry has exclusion_rule: "not relevant" or similarly vague, flag it. Code: WEAK_EXCLUSION_RULE, severity: warn.

4. LOOP PLAUSIBILITY. For every loop, check that the trigger_condition is specific enough to be testable (not "sometimes happens"). Code: VAGUE_LOOP_TRIGGER, severity: warn.

5. STEP-NAME SEMANTIC QUALITY. Beyond the imperative-verb check, check whether the step name describes a concrete action. A name like "Manage Unresolved or Stalled Cases" is vague; "Log Guest Complaint to Retrospective Tracker" is better. Flag only steps that contain filler verbs ("manage", "handle", "process") without a specific object. Code: VAGUE_STEP_NAME, severity: warn.

6. BOTTLENECK-TYPE ACCURACY. For steps with volume_bottleneck: true, check event_count is relatively high. For steps with ownership_bottleneck: true, check that top_actor_share >= 0.7. Flag mis-applied bottleneck types. Code: MISAPPLIED_BOTTLENECK, severity: warn.

7. AUTOMATION-CANDIDATE SUITABILITY. For steps with automation_candidate: true, all three must plausibly apply: high-volume, rule-based, repetitive. Flag if only one or two apply. Code: MARGINAL_AUTOMATION_CANDIDATE, severity: warn.

Return ONLY this JSON — no prose, no wrapping text:
{"issues":[{"code":"UNSUPPORTED_QUALIFIER","severity":"warn","field":"steps[4].name","message":"...","suggestion":"..."}]}`;

async function runLayer2(p: CaptureExtractionPayload): Promise<ValidationIssue[]> {
  try {
    const payload = JSON.stringify({
      target_process_name: p.target_process_name ?? p.processName,
      swimlanes: p.swimlanes,
      steps: (p.steps ?? []).slice(0, 30),
      gateways: (p.gateways ?? []).slice(0, 15),
      loops: (p.loops ?? []).slice(0, 10),
      out_of_scope_events: (p.out_of_scope_events ?? []).slice(0, 10),
      alias_resolutions: (p.alias_resolutions ?? []).slice(0, 10),
    });

    const response = await openai.chat.completions.create({
      model: await getConfiguredOpenAiTextModelId(),
      max_completion_tokens: 1500,
      store: false,
      messages: [
        { role: "system", content: LAYER2_SYSTEM_PROMPT },
        { role: "user", content: `Validate this extraction:\n${payload}` },
      ],
    } as any);

    const raw = response.choices[0]?.message?.content ?? "";
    const cleaned = raw.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/i, "").trim();
    let parsed: { issues?: any[] } = {};
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      return [{ code: "VALIDATOR_MODEL_UNPARSEABLE", severity: "warn", field: "layer2", message: "AI semantic review returned unparseable output — Layer 1 results only." }];
    }

    const raw_issues: ValidationIssue[] = (Array.isArray(parsed.issues) ? parsed.issues : [])
      .slice(0, 20)
      .map((iss: any) => ({
        code: String(iss.code ?? "UNKNOWN"),
        severity: "warn" as const,
        field: String(iss.field ?? ""),
        message: String(iss.message ?? ""),
        suggestion: iss.suggestion ? String(iss.suggestion) : undefined,
      }));
    return raw_issues;
  } catch (err: any) {
    return [{ code: "VALIDATOR_MODEL_UNAVAILABLE", severity: "warn", field: "layer2", message: `AI semantic review unavailable: ${err?.message ?? "unknown error"} — Layer 1 results only.` }];
  }
}

// ─── Main exported function ───────────────────────────────────────────────────

export async function validateCaptureExtraction(
  input: CaptureExtractionPayload,
  context: ValidatorContext,
): Promise<ValidationOutcome> {
  const allIssues: ValidationIssue[] = [];

  // Layer 1 — deterministic checks
  allIssues.push(...checkSchemaPresence(input));
  if (!context.skipReferentialChecks) {
    allIssues.push(...checkReferentialIntegrity(input));
  }
  allIssues.push(...checkProcessAnchoring(input, context));
  allIssues.push(...checkEvidenceDiscipline(input, context));
  allIssues.push(...checkSwimlaneSanity(input, context));
  allIssues.push(...checkStepNaming(input));
  allIssues.push(...checkHallucinatedSources(input, context));
  allIssues.push(...checkBranchingSanity(input, context));
  allIssues.push(...checkAliasResolutions(input));
  allIssues.push(...checkSelfCheck(input));

  // Small-batch-aware zero-step check (replaces static STEPS_EMPTY block in checkSchemaPresence)
  const stepCount = (input.steps ?? []).length;
  if (stepCount === 0) {
    const totalSourceRows = context.totalSourceRows
      ?? Object.values(context.sourceFileRowCounts ?? {}).reduce((a, b) => a + b, 0);
    const isSmallBatch = totalSourceRows > 0 && totalSourceRows < 50;
    allIssues.push(isSmallBatch
      ? warn(
          "SMALL_SOURCE_NO_STEPS",
          "steps",
          `No steps extracted from this small source (${totalSourceRows} rows total). The source has been recorded for audit.`,
          "Small sources sometimes need more context. Add a note in Session Notes describing what this file represents, then retry.",
        )
      : block(
          "NO_STEPS",
          "steps",
          "No steps emitted.",
          "Extractor must emit at least one step.",
        )
    );
  }

  const blockingIssues = allIssues.filter(i => i.severity === "block");
  const warnings = allIssues.filter(i => i.severity === "warn");

  // Layer 2 — AI semantic review (only if Layer 1 has no blocking issues)
  if (blockingIssues.length === 0) {
    const layer2Issues = await runLayer2(input);
    warnings.push(...layer2Issues.filter(i => i.severity === "warn"));
    blockingIssues.push(...layer2Issues.filter(i => i.severity === "block"));
  }

  let status: "pass" | "warn" | "block";
  if (blockingIssues.length > 0) {
    status = "block";
  } else if (warnings.length > 0) {
    status = "warn";
  } else {
    status = "pass";
  }

  let summary: string;
  if (status === "pass") {
    summary = "Extraction validated. No issues found.";
  } else if (status === "warn") {
    summary = `Extraction validated with ${warnings.length} warning${warnings.length !== 1 ? "s" : ""}. Consultant review recommended before client delivery.`;
  } else {
    summary = `Extraction failed validation with ${blockingIssues.length} blocking issue${blockingIssues.length !== 1 ? "s" : ""}. Do not persist — re-run extraction.`;
  }

  return {
    status,
    blockingIssues,
    warnings,
    summary,
    checkedAt: new Date().toISOString(),
  };
}
