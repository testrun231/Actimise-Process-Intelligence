/**
 * Universal Process Intelligence Pipeline
 *
 * Deterministic rule engine that classifies raw extracted records into typed
 * process-intelligence objects.  AI is used ONLY upstream (to parse messy raw
 * data); this module applies deterministic rules so classification is
 * consistent, auditable, and not subject to hallucination.
 *
 * Pipeline stages:
 *   Stage 2 – Normalise
 *   Stage 3 – Abstraction-level detection
 *   Stage 4 – Object-type classification
 *   Stage 5 – Canonical step mapping
 *   Stage 6 – Path classification
 *   Stage 7 – Scoring (evidence confidence, impact, data quality)
 *   Stage 8 – Duplicate-artefact detection
 *   Stage 9 – Anomaly flagging
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export type ObjectType =
  | "process_step"        // Real executable action in the workflow
  | "issue_signal"        // Recurring problem, error pattern, or pain point
  | "change_observation"  // Detected intervention or post-change signal
  | "stakeholder_note"    // Governance, ownership, or change-readiness note
  | "process_label"       // High-level theme or workstream label (not a step)
  | "evidence_fragment"   // Too weak or ambiguous to classify
  | "unknown";

export type AbstractionLevel =
  | "action-level"         // Concrete executable action
  | "issue-level"          // Problem/pain-point description
  | "initiative-level"     // Improvement or intervention
  | "strategy-level"       // Governance or stakeholder concern
  | "process-label-level"  // High-level label / phase name
  | "noisy-fragment-level";// Garbled, too short, or ambiguous

export type PathType =
  | "main_path"            // Standard operational flow
  | "exception_path"       // Non-standard handling
  | "rework_path"          // Retry, correction, or re-submission
  | "review_step"          // Inspection / evaluation
  | "decision_step"        // Gateway / branching point
  | "handoff_step"         // Transfer between roles or systems
  | "control_step"         // Compliance, verification, or quality gate
  | "wait_step"            // Waiting / pending / on-hold
  | "improvement_only"     // Post-change observation (not current state)
  | "uncertain";

/** Raw item provided by the AI extraction layer.
 *  AI extracts WHAT it sees; this module decides WHAT TYPE it is. */
export interface RawExtractedItem {
  rawLabel: string;
  /** AI type hint – advisory only, not trusted for final classification */
  hint?: string;
  /** AI abstraction hint – advisory only */
  abstractionHint?: string;
  ownerRole?: string | null;
  systemTool?: string | null;
  frequencyCount?: number;
  avgDurationMinutes?: number | null;
  painPoints?: string | null;
  description?: string | null;
  isBottleneck?: boolean;
  swimlane?: string | null;
  importBatchId?: string | null;
  sourceType?: string;
  inputs?: string | null;
  outputs?: string | null;
  /** Soft BPMN hints from AI – may be overridden by pipeline */
  stepType?: string;
  stepClass?: string;
  bpmnElementType?: string | null;
  waitTimeMinutes?: number | null;
  /** Decision branch labels – only set when stepType is "decision" */
  branchLabelPrimary?: string | null;
  branchLabelAlternate?: string | null;
  /** rawLabel of the step the alternate branch leads to (used post-insert to set linked_step_id) */
  altBranchTargetLabel?: string | null;
  /** Separate from volume bottleneck — one actor handles disproportionate share */
  ownershipBottleneck?: boolean;
  /** Evidence is thin, contradictory, or low-confidence */
  evidenceGapFlag?: boolean;
  /** Fraction of cases that loop back through this step */
  reworkRate?: number | null;
  /** { top_actor: string; top_actor_share: number } */
  ownerConcentration?: { top_actor: string; top_actor_share: number } | null;
  /** AI-provided evidence status tier */
  evidenceStatus?: string | null;
  /** Explicit confidence from AI (0–1) */
  aiConfidence?: number | null;
  /** AI step ID from the extraction output (e.g. "s_1") — used to correlate gateways/loops/end_events */
  sourceStepId?: string | null;
  /** Gateway type — XOR | OR | AND — only set for decision steps */
  gatewayType?: string | null;
  /** Incoming path label from a preceding gateway (e.g. "Approved", "Yes", "Track A") */
  pathLabel?: string | null;
  /** True when this step runs concurrently with sibling steps under an AND gateway */
  isParallelTrack?: boolean;
  /** True when this is the last step on a branch before re-join or process end */
  terminatesPath?: boolean;
}

/** Fully classified step/object ready for DB insertion */
export interface ClassifiedStep {
  stepName: string;
  rawLabel: string;
  description: string | null;
  ownerRole: string | null;
  systemTool: string | null;
  swimlane: string | null;
  painPoints: string | null;
  inputs: string | null;
  outputs: string | null;

  // Stage 3 + 4
  objectType: ObjectType;
  objectTypeConfidence: number;
  abstractionLevel: AbstractionLevel;
  classificationReason: string;

  // Stage 5
  canonicalStepKey: string | null;
  canonicalStepFamily: string | null;
  canonicalMappingConfidence: number;

  // Stage 6
  pathType: PathType;
  pathClassificationConfidence: number;

  // BPMN
  stepType: string;
  stepClass: string;
  bpmnElementType: string | null;

  // Boolean flags
  isBottleneck: boolean;
  isRework: boolean;
  isValueAdd: boolean;
  isAutomationCandidate: boolean;

  // Scores
  evidenceConfidenceScore: number;
  impactScore: number;
  dataQualityScore: number;

  // Dedup
  duplicateArtefactFlag: boolean;
  duplicateClusterKey: string | null;
  fingerprint: string;

  // Anomalies
  anomalyFlags: string[];

  frequencyCount: number;
  handleTimeMinutes: number | null;
  waitTimeMinutes: number | null;
  importBatchId: string | null;
  /** Labelled branch conditions for XOR gateway steps */
  branchLabels: { primary: string; alternate: string } | null;
  /** rawLabel of the alternate-branch target step (used to set linked_step_id after insert) */
  altBranchTargetLabel: string | null;
  /** One actor handles a disproportionate share of this step — distinct from volume bottleneck */
  ownershipBottleneck: boolean;
  /** Evidence is thin, contradictory, or low-confidence */
  evidenceGapFlag: boolean;
  /** Fraction of cases that loop back through this step (0–1) */
  reworkRate: number | null;
  /** Concentration of ownership: who handles most of this step and what share */
  ownerConcentration: { top_actor: string; top_actor_share: number } | null;
  /** AI-provided evidence status tier */
  evidenceStatus: string | null;
  /** AI step ID from the extraction output (e.g. "s_1") */
  sourceStepId: string | null;
  /** Gateway type — XOR | OR | AND — only set for decision steps */
  gatewayType: string | null;
  /** Incoming path label from a preceding gateway (e.g. "Approved", "Yes", "Track A") */
  pathLabel: string | null;
  /** True when this step runs concurrently with sibling steps under an AND gateway */
  isParallelTrack: boolean;
  /** True when this is the last step on a branch before re-join or process end */
  terminatesPath: boolean;
}

// ── Vocabulary ────────────────────────────────────────────────────────────────

/**
 * Action verbs that signal a real executable process step.
 * These are universal – not tied to any domain.
 */
const ACTION_VERB_PATTERNS: RegExp[] = [
  /\b(create|open|initiate|start|begin|raise|log|register|intake|onboard|enrol|enroll|launch|trigger)\b/i,
  /\b(receive|accept|collect|obtain|gather|get|take)\b/i,
  /\b(review|check|examine|inspect|assess|evaluate|screen|scan|read|look[\s-]at|analyse|analyze|appraise)\b/i,
  /\b(verify|validate|confirm|authenticate|certify|sanity[\s-]check|sanction|due[\s-]diligence)\b/i,
  /\b(approve|sign[\s-]off|sign|authoris[e]|authoriz[e]|grant|permit|agree|consent)\b/i,
  /\b(reject|decline|deny|refuse|return|send[\s-]back|bounce)\b/i,
  /\b(request|ask|invite|prompt|chase|follow[\s-]up|remind|pursue)\b/i,
  /\b(update|edit|amend|modify|revise|correct|adjust|enter|input|key[\s-]in|populate|fill[\s-]in)\b/i,
  /\b(upload|attach|add|append|insert|link|embed|import|scan[\s-]document)\b/i,
  /\b(send|email|notify|alert|message|communicate|dispatch|forward|share)\b/i,
  /\b(wait|hold|defer|queue|pause|pend|pending)\b/i,
  /\b(handoff|hand[\s-]off|transfer|pass|assign|route|delegate|allocate)\b/i,
  /\b(close|complete|finish|finalise|finalize|archive|resolve|mark[\s-]done|conclude|wrap[\s-]up)\b/i,
  /\b(search|look[\s-]up|find|query|retrieve|fetch|pull|locate)\b/i,
  /\b(generate|produce|compile|prepare|export|download|print|output|draft)\b/i,
  /\b(process|handle|manage|perform|execute|run|conduct|carry[\s-]out)\b/i,
  /\b(access|login|log[\s-]in|log[\s-]on|navigate|switch[\s-]to|sign[\s-]in|connect)\b/i,
  /\b(save|store|record|capture|document|file)\b/i,
  /\b(flag|mark|tag|label|categorise|categorize|classify)\b/i,
  /\b(calculate|compute|estimate|measure|count|total|sum)\b/i,
  /\b(interview|call|meet|contact|speak|discuss|present|brief)\b/i,
];

/**
 * Issue / problem / pain-point language.
 * Items matching these patterns describe WHAT GOES WRONG, not WHAT IS DONE.
 */
const ISSUE_PATTERNS: RegExp[] = [
  /\b(duplicate|duplication|double[\s-]entry|re-?key(?:ing)?)\b/i,
  /\b(error|mistake|wrong|incorrect|inaccurate|invalid|corrupt(?:ed)?)\b/i,
  /\b(missing|absent|lacking|incomplete|not[\s-]provided|no[\s-]data)\b/i,
  /\b(fail(?:ure|ed|ing)?|crash(?:ed)?|break(?:s)?|broken)\b/i,
  /\b(inconsisten(?:cy|t)|discrepan(?:cy|t)|mismatch|conflict(?:ing)?)\b/i,
  /\b(poor[\s-]quality|bad[\s-]quality|low[\s-]quality|unclear|unreadable|illegible|blurry)\b/i,
  /\b(rework|re-?do|re-?try|re-?submit(?:ting)?|re-?send(?:ing)?)\b/i,
  /\b(chasing|chased|chase[\s-]up|outstanding|overdue|not[\s-]returned)\b/i,
  /\b(stuck|blocked|stalled|delayed|slow(?:down)?|bottleneck|backlog)\b/i,
  /\b(manual[\s-]workaround|workaround|bypass|copy[\s-]paste|re-?key(?:ing)?)\b/i,
  /\b(risk|control[\s-]weakness|control[\s-]gap|issue|problem|pain[\s-]point)\b/i,
  /\b(non-?compliance|violation|breach|exception[\s-]handling)\b/i,
  /\b(rejection[\s-]rate|high[\s-]rejection|frequent[\s-]rejection)\b/i,
];

/**
 * Change / intervention / improvement language.
 * Items matching these are POST-CHANGE OBSERVATIONS, not current-state steps.
 */
const CHANGE_PATTERNS: RegExp[] = [
  /\b(introduc(?:ed|ing)|implement(?:ed|ing)|added[\s-]new|redesign(?:ed)?)\b/i,
  /\b(changed|replaced|automated|removed|streamlined|simplified|merged)\b/i,
  /\b(improved|updated[\s-]policy|restructured|reorganis(?:ed)?|reorganiz(?:ed)?)\b/i,
  /\b(new[\s-]step|new[\s-]process|new[\s-]control|new[\s-]checklist|new[\s-]template)\b/i,
  /\b(after[\s-]the[\s-]change|post[\s-]impl(?:ementation)?|following[\s-]rollout|since[\s-]the[\s-]update)\b/i,
  /\b(migration|rollout|go[\s-]live|deployment|upgrade|transformation)\b/i,
  /\b(now[\s-]uses|was[\s-]changed[\s-]to|has[\s-]been[\s-]replaced|is[\s-]now|became)\b/i,
];

/**
 * Stakeholder / governance language.
 * These are POLITICAL, OWNERSHIP, or CHANGE-READINESS signals — not process steps.
 */
const STAKEHOLDER_PATTERNS: RegExp[] = [
  /\b(sponsor|stakeholder|sign-?off|ownership|political|blocker)\b/i,
  /\b(board|director|leadership|c-?suite|exec(?:utive)?|management[\s-]concern)\b/i,
  /\b(resistance|culture|change[\s-]readiness|adoption|pushback|objection)\b/i,
  /\b(approval[\s-]needed|must[\s-]be[\s-]approved|escalation[\s-]required|needs[\s-]sign[\s-]off)\b/i,
  /\b(compliance[\s-]must|legal[\s-]must|regulatory[\s-]requirement|mandate)\b/i,
];

/**
 * High-level process label patterns.
 * These name a PROCESS or WORKSTREAM, not an executable action.
 */
const PROCESS_LABEL_PATTERNS: RegExp[] = [
  /^(client|customer|case|matter|account|employee|supplier|vendor|partner|invoice|claim|ticket|request|order|application)\s+(onboarding|intake|management|process|workflow|review|handling|processing|lifecycle|journey)$/i,
  /^(onboarding|intake|workflow|process|pipeline|lifecycle|journey|end[\s-]to[\s-]end|procedure|operation)$/i,
  /\b(process|workflow|procedure|flow|lifecycle|journey|pipeline|workstream)\s*$/i,
  /^(phase\s+\d+|stage\s+\d+|step\s+\d+)\s*$/i,
  /^[A-Z][a-z]+([\s-][A-Z][a-z]+){0,3}\s+(Process|Workflow|Review|Flow|Journey)$/,
];

// ── Stage 2: Normalise ────────────────────────────────────────────────────────

function normalise(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[""'']/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\u00a0/g, " ");
}

// ── Stage 3: Abstraction-Level Detection ──────────────────────────────────────

/**
 * Classifies how concrete/abstract a raw label is.
 *
 * Deterministic rules run in priority order. AI hints from hint/abstractionHint
 * are only used as a tiebreaker when our rules return ambiguous results.
 */
export function detectAbstractionLevel(
  text: string,
  aiHint?: string,
  aiAbstractionHint?: string,
): AbstractionLevel {
  const n = text.toLowerCase().trim();

  // Guard: too short or garbled → fragment
  if (n.length < 4) return "noisy-fragment-level";
  if (/^[^a-z0-9]{2,}/.test(n)) return "noisy-fragment-level";

  // Stakeholder/governance → strategy-level (strong signal)
  if (STAKEHOLDER_PATTERNS.some((p) => p.test(text))) return "strategy-level";

  // Change/improvement language → initiative-level (strong signal)
  if (CHANGE_PATTERNS.some((p) => p.test(text))) return "initiative-level";

  // Issue/problem language → issue-level
  // Exception: a rework *action* (re-send, re-submit) still has an action verb
  const hasIssueSignal = ISSUE_PATTERNS.some((p) => p.test(text));
  const hasActionVerb = ACTION_VERB_PATTERNS.some((p) => p.test(text));

  if (hasIssueSignal && !hasActionVerb) return "issue-level";

  // Process label patterns (exact match)
  if (PROCESS_LABEL_PATTERNS.some((p) => p.test(text))) return "process-label-level";

  // Short noun phrase with no action verb → likely a label
  const wordCount = n.split(/\s+/).length;
  if (!hasActionVerb && wordCount <= 4 && !/[,;:()]/.test(n)) {
    // Use AI abstraction hint as evidence
    if (aiAbstractionHint === "action-level" || aiHint === "action") {
      // AI disagrees — lean towards action-level but flag as uncertain
      return "action-level";
    }
    return "process-label-level";
  }

  // Has a clear action verb → action-level
  if (hasActionVerb) return "action-level";

  // Fallback using AI hints
  if (aiHint === "issue") return "issue-level";
  if (aiHint === "label") return "process-label-level";
  if (aiHint === "change") return "initiative-level";
  if (aiHint === "stakeholder") return "strategy-level";
  if (aiHint === "fragment") return "noisy-fragment-level";

  // Default: if it has enough text, treat as action-level
  if (n.length >= 8) return "action-level";

  return "noisy-fragment-level";
}

// ── Stage 4: Object-Type Classification ──────────────────────────────────────

/**
 * Maps an abstraction level (+ raw text) to a concrete object type.
 *
 * Deterministic rules. AI hints are NEVER the sole classification driver;
 * they only break ties when our rules are genuinely ambiguous.
 */
export function classifyObjectType(
  text: string,
  abstractionLevel: AbstractionLevel,
  _aiHint?: string,
): { objectType: ObjectType; confidence: number; reason: string } {

  // Noisy fragment
  if (abstractionLevel === "noisy-fragment-level") {
    return {
      objectType: "evidence_fragment",
      confidence: 0.85,
      reason: "Text is too short, garbled, or incomplete to classify reliably",
    };
  }

  // High-level label
  if (abstractionLevel === "process-label-level") {
    return {
      objectType: "process_label",
      confidence: 0.80,
      reason: "High-level process name or workstream label — not an executable step",
    };
  }

  // Governance / stakeholder note
  if (abstractionLevel === "strategy-level") {
    return {
      objectType: "stakeholder_note",
      confidence: 0.75,
      reason: "Governance, ownership, or change-readiness language detected",
    };
  }

  // Change / improvement observation
  if (abstractionLevel === "initiative-level") {
    return {
      objectType: "change_observation",
      confidence: 0.75,
      reason: "Change, intervention, or post-implementation language detected",
    };
  }

  // Issue-level: decide between issue_signal and a rework process_step
  if (abstractionLevel === "issue-level") {
    const hasActionVerb = ACTION_VERB_PATTERNS.some((p) => p.test(text));
    // A rework action (re-send, re-do) has an action verb AND an issue signal
    // — classify as a process_step so it appears in the rework path, not in the
    //   issue signals panel
    if (hasActionVerb) {
      return {
        objectType: "process_step",
        confidence: 0.65,
        reason: "Rework action — classified as process step with rework path type",
      };
    }
    return {
      objectType: "issue_signal",
      confidence: 0.80,
      reason: "Issue, problem, or pain-point description without an action verb",
    };
  }

  // Action-level: most likely a real process step
  if (abstractionLevel === "action-level") {
    const hasActionVerb = ACTION_VERB_PATTERNS.some((p) => p.test(text));
    if (hasActionVerb) {
      return {
        objectType: "process_step",
        confidence: 0.85,
        reason: "Action verb found at action abstraction level",
      };
    }
    // Action-level without a clear action verb — lower confidence
    return {
      objectType: "process_step",
      confidence: 0.60,
      reason: "Action-level abstraction; no strong action verb — lower confidence",
    };
  }

  return {
    objectType: "unknown",
    confidence: 0.25,
    reason: "Could not determine object type from available evidence",
  };
}

// ── Stage 5: Canonical Step Mapping ──────────────────────────────────────────

/**
 * Universal canonical step families.
 * Each family has a stable key, display name, and verb patterns that match
 * raw activity labels from any domain.
 *
 * Design principle: verbs first, domain-specific terms as examples only.
 */
const CANONICAL_FAMILIES: Record<
  string,
  { key: string; name: string; patterns: RegExp[]; controlCritical: boolean }
> = {
  intake: {
    key: "intake_initiate",
    name: "Initiate / Create Record",
    controlCritical: false,
    patterns: [
      /\b(creat|open|initiat|start|begin|rais|log|regist|onboard|enrol|enroll|launch|trigger|add[\s-](?:new|client|case|record|account|order)|new[\s-](?:case|matter|ticket|order|claim|account|request))\b/i,
    ],
  },
  receive: {
    key: "receive_collect",
    name: "Receive / Collect",
    controlCritical: false,
    patterns: [
      /\b(receiv|accept|collect|obtain|gather|incoming|inbound|take[\s-]in|bring[\s-]in)\b/i,
    ],
  },
  review: {
    key: "review_assess",
    name: "Review / Assess",
    controlCritical: false,
    patterns: [
      /\b(review|check|examin|inspect|assess|evaluat|look[\s-]at|analys|analyz|apprais|scrutinis|scrutiniz|screen)\b/i,
    ],
  },
  verify: {
    key: "verify_validate",
    name: "Verify / Validate",
    controlCritical: true,
    patterns: [
      /\b(verif|validat|confirm|authenticat|certif|sanity[\s-]check|KYC|AML|due[\s-]diligence|background[\s-]check|identity[\s-]check|right[\s-]to[\s-]work|sanction|screen[\s-]for)\b/i,
    ],
  },
  approve: {
    key: "approve_authorise",
    name: "Approve / Authorise",
    controlCritical: true,
    patterns: [
      /\b(approv|sign[\s-]off|sign(?!al|ific|if)|authoris|authoriz|grant|permit|agree|consent|sanction(?!ing))\b/i,
    ],
  },
  reject_return: {
    key: "reject_return",
    name: "Reject / Return",
    controlCritical: false,
    patterns: [
      /\b(reject|declin|deny|refus|return|send[\s-]back|bounce|turn[\s-]down|not[\s-]approv|refuse)\b/i,
    ],
  },
  request_chase: {
    key: "request_chase",
    name: "Request / Chase",
    controlCritical: false,
    patterns: [
      /\b(request|ask|invit|prompt|chasing?|follow[\s-]up|remind|pursu|re[\s-]?request|re[\s-]?contact|outstanding[\s-]request)\b/i,
    ],
  },
  update_enter: {
    key: "update_enter",
    name: "Update / Enter Data",
    controlCritical: false,
    patterns: [
      /\b(updat|edit|amend|modif|revis|correct|adjust|enter|input|key[\s-]in|type|fill[\s-]in|complet[\s-]form|data[\s-]entry|popul)\b/i,
    ],
  },
  upload_attach: {
    key: "upload_attach",
    name: "Upload / Attach Document",
    controlCritical: false,
    patterns: [
      /\b(upload|attach|add[\s-]document|add[\s-]file|scan(?![\s-]for)|import[\s-]file|submit[\s-]document|document[\s-]upload)\b/i,
    ],
  },
  send_notify: {
    key: "send_notify",
    name: "Send / Notify",
    controlCritical: false,
    patterns: [
      /\b(send|email|notif|alert|messag|communicat|dispatch|forward|shar|issu[e]?[\s-]notification|send[\s-]letter|contact)\b/i,
    ],
  },
  wait_hold: {
    key: "wait_hold",
    name: "Wait / Hold",
    controlCritical: false,
    patterns: [
      /\b(wait|hold|defer|queue|pend|on[\s-]hold|awaiting|outstanding(?![\s-]request))\b/i,
    ],
  },
  handoff_transfer: {
    key: "handoff_transfer",
    name: "Handoff / Transfer",
    controlCritical: false,
    patterns: [
      /\b(handoff|hand[\s-]off|transfer|pass[\s-]to|assign[\s-]to|route[\s-]to|delegat|forward[\s-]to|escalat[\s-]to|allocat)\b/i,
    ],
  },
  close_complete: {
    key: "close_complete",
    name: "Close / Complete",
    controlCritical: false,
    patterns: [
      /\b(clos|complet|finish|finalis|finaliz|archiv|resolv|mark[\s-]done|conclud|wrap[\s-]up|end[\s-](?:case|matter|ticket|order))\b/i,
    ],
  },
  search_retrieve: {
    key: "search_retrieve",
    name: "Search / Retrieve",
    controlCritical: false,
    patterns: [
      /\b(search|look[\s-]up|find|query|retriev|fetch|pull|locat|look[\s-]for)\b/i,
    ],
  },
  generate_export: {
    key: "generate_export",
    name: "Generate / Export",
    controlCritical: false,
    patterns: [
      /\b(generat|produc|compil|prepar|export|download|print|output|creat[\s-]report|draft[\s-](?:report|letter|document))\b/i,
    ],
  },
  access_login: {
    key: "access_login",
    name: "Access / Log In",
    controlCritical: false,
    patterns: [
      /\b(access|log[\s-]in|log[\s-]on|login|navigat|open[\s-]system|switch[\s-]to|start[\s-]session|sign[\s-]in|connect[\s-]to)\b/i,
    ],
  },
  decision: {
    key: "decision_gateway",
    name: "Decision / Gateway",
    controlCritical: false,
    patterns: [
      /\b(decid|decision|gateway|if[\s-]then|whether[\s-]to|check[\s-]if|determin[\s-]if|judg|triag)\b/i,
    ],
  },
  calculate: {
    key: "calculate_compute",
    name: "Calculate / Compute",
    controlCritical: false,
    patterns: [
      /\b(calculat|comput|estimat|measur|count|total|sum|reconcil|balance[\s-]check)\b/i,
    ],
  },
};

export function mapToCanonicalStep(text: string): {
  key: string | null;
  family: string | null;
  name: string | null;
  confidence: number;
} {
  for (const [family, def] of Object.entries(CANONICAL_FAMILIES)) {
    if (def.patterns.some((p) => p.test(text))) {
      return { key: def.key, family, name: def.name, confidence: 0.80 };
    }
  }
  return { key: null, family: null, name: null, confidence: 0 };
}

// ── Stage 6: Path Classification ─────────────────────────────────────────────

const REWORK_REGEX =
  /\b(re-?send|re-?do|re-?try|re-?submit|re-?enter|re-?key|re-?work|re-?check|re-?run|re-?scan|fix\b|correct[\s-]error|undo|roll[\s-]?back|revert)\b/i;

const EXCEPTION_REGEX =
  /\b(exception|overrul|bypass|override|alternative[\s-]path|edge[\s-]case|exceptional|if[\s-]not|when[\s-]fail(?:s|ed)?|error[\s-]path|fallback|workaround[\s-]path)\b/i;

const CONTROL_REGEX =
  /\b(verif|validat|audit|compliance|quality[\s-]check|sanction|AML|KYC|mandatory[\s-]check|dual[\s-]control|two[\s-]person|four[\s-]eyes|SOX|ISO[\s-]check|regulatory[\s-]check)\b/i;

const HANDOFF_REGEX =
  /\b(handoff|hand[\s-]off|transfer[\s-]to|pass[\s-]to|escalate[\s-]to|route[\s-]to|assign[\s-]to|delegate)\b/i;

const WAIT_REGEX =
  /\b(wait(?:ing)?|hold(?:ing)?|pending|queue(?:d)?|defer(?:red)?|on[\s-]hold|awaiting)\b/i;

const DECISION_REGEX =
  /\b(decid|decision|gateway|if[\s-]then|whether[\s-]to|triage|determin)\b/i;

const REVIEW_REGEX = /\b(review|inspect|examine|assess|evaluate|screen|apprais)\b/i;

export function classifyPathType(
  text: string,
  canonicalKey: string | null,
  isRework: boolean,
  objectType: ObjectType,
): { pathType: PathType; confidence: number } {
  if (objectType === "change_observation") {
    return { pathType: "improvement_only", confidence: 0.90 };
  }
  if (objectType !== "process_step") {
    return { pathType: "main_path", confidence: 0.50 };
  }

  // Rework (strongest signal)
  if (isRework || REWORK_REGEX.test(text)) {
    return { pathType: "rework_path", confidence: 0.88 };
  }

  // Exception path
  if (EXCEPTION_REGEX.test(text)) {
    return { pathType: "exception_path", confidence: 0.78 };
  }

  // Decision gateway
  if (canonicalKey === "decision_gateway" || DECISION_REGEX.test(text)) {
    return { pathType: "decision_step", confidence: 0.82 };
  }

  // Control step (must come before review — KYC/AML/compliance steps are control, not just review)
  if (CONTROL_REGEX.test(text)) {
    return { pathType: "control_step", confidence: 0.78 };
  }

  // Handoff
  if (canonicalKey === "handoff_transfer" || HANDOFF_REGEX.test(text)) {
    return { pathType: "handoff_step", confidence: 0.78 };
  }

  // Wait / hold
  if (canonicalKey === "wait_hold" || WAIT_REGEX.test(text)) {
    return { pathType: "wait_step", confidence: 0.82 };
  }

  // Review
  if (canonicalKey === "review_assess" || REVIEW_REGEX.test(text)) {
    return { pathType: "review_step", confidence: 0.72 };
  }

  return { pathType: "main_path", confidence: 0.65 };
}

// ── Stage 7: Scoring ──────────────────────────────────────────────────────────

function clamp(v: number, lo = 0, hi = 1): number {
  return Math.max(lo, Math.min(hi, v));
}

function computeScores(
  item: RawExtractedItem,
  objectType: ObjectType,
  canonicalConfidence: number,
  pathType: PathType,
): { evidenceConfidenceScore: number; impactScore: number; dataQualityScore: number } {

  // ── Evidence confidence ──────────────────────────────────────────────────
  // Starts at 0.45 for an AI-extracted item with no supporting structure.
  // Rises with corroborating evidence, falls with ambiguity signals.
  let evidence = 0.45;
  const freq = item.frequencyCount ?? 0;
  if (freq >= 2) evidence += 0.08;
  if (freq >= 5) evidence += 0.08;
  if (freq >= 20) evidence += 0.05;
  if (item.ownerRole) evidence += 0.07;
  if (item.systemTool) evidence += 0.07;
  if (item.description && item.description.length > 15) evidence += 0.05;
  if (canonicalConfidence > 0) evidence += 0.06;
  if (item.avgDurationMinutes) evidence += 0.04;
  // Penalty: non-step types have lower direct process evidence
  if (objectType === "issue_signal") evidence -= 0.05;
  if (objectType === "stakeholder_note") evidence -= 0.08;
  if (objectType === "evidence_fragment") evidence -= 0.25;
  if (objectType === "process_label") evidence -= 0.15;
  if (pathType === "rework_path") evidence -= 0.04;
  if (item.abstractionHint === "noisy-fragment-level") evidence -= 0.20;

  // ── Blend AI raw confidence when available ───────────────────────────────
  // For branch/gateway steps the AI emits an explicit per-step confidence that
  // is more meaningful than our structural heuristic alone.  Blend 50/50 so
  // that a step the AI rated 0.4 doesn't masquerade as 0.8 and vice-versa.
  if (item.aiConfidence != null && typeof item.aiConfidence === "number") {
    evidence = evidence * 0.5 + item.aiConfidence * 0.5;
  }

  // ── Impact score ─────────────────────────────────────────────────────────
  let impact = 0.20;
  if (item.isBottleneck) impact += 0.35;
  if (pathType === "rework_path") impact += 0.25;
  if (pathType === "wait_step") impact += 0.10;
  if (freq >= 10) impact += 0.15;
  if (freq >= 30) impact += 0.10;
  if ((item.avgDurationMinutes ?? 0) > 60) impact += 0.10;
  if (objectType === "issue_signal") impact += 0.20;
  if (pathType === "control_step") impact += 0.10; // missing controls = high risk

  // ── Data quality score ───────────────────────────────────────────────────
  let quality = 0.85;
  if (!item.ownerRole) quality -= 0.10;
  if (!item.systemTool) quality -= 0.05;
  if (!item.avgDurationMinutes) quality -= 0.05;
  const labelLen = (item.rawLabel ?? "").trim().length;
  if (labelLen < 5) quality -= 0.30;
  if (labelLen > 200) quality -= 0.10;
  if (item.abstractionHint === "noisy-fragment-level") quality -= 0.25;

  return {
    evidenceConfidenceScore: Math.round(clamp(evidence) * 100) / 100,
    impactScore: Math.round(clamp(impact) * 100) / 100,
    dataQualityScore: Math.round(clamp(quality) * 100) / 100,
  };
}

// ── Stage 8: Duplicate-Artefact Detection ────────────────────────────────────

/**
 * Fingerprint = normalised label + owner role + system tool.
 * Two items with the same fingerprint within the same import are duplicate
 * artefacts — e.g., a sync event log that emits a row per user rather than
 * per unique activity.
 */
export function buildFingerprint(item: RawExtractedItem): string {
  const label = (item.rawLabel ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const role = (item.ownerRole ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const sys = (item.systemTool ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${label}:${role}:${sys}`;
}

// ── Stage 9: Anomaly Detection ────────────────────────────────────────────────

/**
 * Returns an array of anomaly codes.  These are advisory — they should be
 * surfaced in the UI but not used to silently delete or hide data.
 */
function detectAnomalies(
  item: RawExtractedItem,
  classified: { objectType: ObjectType; pathType: PathType; abstractionLevel: AbstractionLevel },
): string[] {
  const flags: string[] = [];

  if (classified.objectType === "process_label") flags.push("LABEL_AS_STEP");
  if (classified.objectType === "stakeholder_note") flags.push("STAKEHOLDER_AS_STEP");
  if (classified.objectType === "change_observation") flags.push("CHANGE_AS_STEP");

  // High-frequency exception: may actually be the normal path
  if (classified.pathType === "rework_path" && (item.frequencyCount ?? 0) > 10) {
    flags.push("EXCEPTION_MAY_BE_NORMAL_PATH");
  }

  // Very low evidence coverage
  if (!item.ownerRole && !item.systemTool && !item.avgDurationMinutes) {
    flags.push("LOW_EVIDENCE_COVERAGE");
  }

  // Possible approval-before-review anomaly (structural check using canonical keys)
  // This would need sequence context — flagged here as placeholder for future seq engine
  if (classified.objectType === "process_step" && classified.abstractionLevel === "action-level") {
    if (!item.ownerRole) flags.push("MISSING_OWNER");
    if (!item.systemTool) flags.push("MISSING_SYSTEM");
  }

  return flags;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Classify a batch of raw extracted items through the full pipeline.
 *
 * Stages run in order; deduplication uses the full batch for fingerprinting.
 * Returns one ClassifiedStep per input item — duplicates are FLAGGED, not removed.
 */
export function classifyItems(items: RawExtractedItem[]): ClassifiedStep[] {
  // Stage 8 preparation: count fingerprints across the batch
  const fingerprintCounts = new Map<string, number>();
  for (const item of items) {
    const fp = buildFingerprint(item);
    fingerprintCounts.set(fp, (fingerprintCounts.get(fp) ?? 0) + 1);
  }

  // Assign cluster keys to fingerprints that appear more than once
  const fingerprintToCluster = new Map<string, string>();
  for (const [fp, count] of fingerprintCounts) {
    if (count > 1) fingerprintToCluster.set(fp, `dup_${fp.slice(0, 16)}`);
  }

  const seenFPs = new Map<string, number>();

  return items.map((item): ClassifiedStep => {
    const normalised = normalise(item.rawLabel ?? "");

    // Stage 3
    const abstractionLevel = detectAbstractionLevel(
      normalised,
      item.hint,
      item.abstractionHint,
    );

    // Stage 4
    const { objectType, confidence: objectTypeConfidence, reason: classificationReason } =
      classifyObjectType(normalised, abstractionLevel, item.hint);

    // Stage 5 (only for process_step; others don't map to canonical steps)
    const canonicalMapping =
      objectType === "process_step"
        ? mapToCanonicalStep(normalised)
        : { key: null, family: null, name: null, confidence: 0 };

    // Rework flag: deterministic pattern match, not just AI's isRework
    const isRework =
      objectType === "process_step" && REWORK_REGEX.test(normalised);

    // Stage 6
    const { pathType, confidence: pathClassificationConfidence } = classifyPathType(
      normalised,
      canonicalMapping.key,
      isRework,
      objectType,
    );

    // BPMN attributes — soft overrides from AI are respected if pipeline hasn't
    // been able to make a stronger determination
    const stepType =
      pathType === "decision_step"
        ? "decision"
        : item.stepType ?? "task";

    const stepClass =
      pathType === "control_step" || pathType === "review_step"
        ? "review"
        : pathType === "decision_step"
        ? "decision"
        : item.stepClass ?? "manual";

    const bpmnElementType =
      pathType === "decision_step"
        ? "gatewayExclusive"
        : item.bpmnElementType ?? "userTask";

    // Automation candidate: frequent, no owner dependency, safe to automate
    const isAutomationCandidate =
      objectType === "process_step" &&
      (item.frequencyCount ?? 0) >= 5 &&
      pathType !== "rework_path" &&
      pathType !== "decision_step" &&
      /\b(upload|send|notify|generate|export|update|enter|check|validate|log|record|create|save)\b/i.test(normalised);

    const isBottleneck = Boolean(
      item.isBottleneck ||
        ((item.waitTimeMinutes ?? 0) > 60) ||
        ((item.frequencyCount ?? 0) > 20 && pathType === "wait_step"),
    );

    // Stage 7
    const scores = computeScores(
      item,
      objectType,
      canonicalMapping.confidence,
      pathType,
    );

    // Stage 8
    const fingerprint = buildFingerprint(item);
    const seenCount = seenFPs.get(fingerprint) ?? 0;
    seenFPs.set(fingerprint, seenCount + 1);
    const isDuplicate = seenCount > 0;
    const duplicateClusterKey = fingerprintToCluster.get(fingerprint) ?? null;

    // Stage 9
    const anomalyFlags = detectAnomalies(item, { objectType, pathType, abstractionLevel });

    return {
      stepName: normalised,
      rawLabel: item.rawLabel,
      description: item.description ?? null,
      ownerRole: item.ownerRole ?? null,
      systemTool: item.systemTool ?? null,
      swimlane: item.swimlane ?? item.ownerRole ?? null,
      painPoints: item.painPoints ?? null,
      inputs: item.inputs ?? null,
      outputs: item.outputs ?? null,

      objectType,
      objectTypeConfidence,
      abstractionLevel,
      classificationReason,

      canonicalStepKey: canonicalMapping.key,
      canonicalStepFamily: canonicalMapping.family,
      canonicalMappingConfidence: canonicalMapping.confidence,

      pathType,
      pathClassificationConfidence,

      stepType,
      stepClass,
      bpmnElementType,

      isBottleneck,
      isRework,
      isValueAdd: objectType === "process_step" && !isRework,
      isAutomationCandidate,

      evidenceConfidenceScore: scores.evidenceConfidenceScore,
      impactScore: scores.impactScore,
      dataQualityScore: scores.dataQualityScore,

      duplicateArtefactFlag: isDuplicate,
      duplicateClusterKey,
      fingerprint,

      anomalyFlags,

      frequencyCount: item.frequencyCount ?? 1,
      handleTimeMinutes: item.avgDurationMinutes ?? null,
      waitTimeMinutes: null,
      importBatchId: item.importBatchId ?? null,
      branchLabels: (stepType === "decision" && (item.branchLabelPrimary || item.branchLabelAlternate))
        ? { primary: item.branchLabelPrimary ?? "Yes", alternate: item.branchLabelAlternate ?? "No" }
        : null,
      altBranchTargetLabel: stepType === "decision" ? (item.altBranchTargetLabel ?? null) : null,
      ownershipBottleneck: item.ownershipBottleneck === true,
      evidenceGapFlag: item.evidenceGapFlag === true,
      reworkRate: item.reworkRate ?? null,
      ownerConcentration: item.ownerConcentration ?? null,
      evidenceStatus: item.evidenceStatus ?? null,
      sourceStepId: item.sourceStepId ?? null,
      gatewayType: item.gatewayType ?? null,
      pathLabel: item.pathLabel ?? null,
      isParallelTrack: item.isParallelTrack === true,
      terminatesPath: item.terminatesPath === true,
    };
  });
}

// ── Cross-Batch Merge ─────────────────────────────────────────────────────────

/** A stored step pulled from the DB for comparison purposes */
export interface ExistingStepSummary {
  id: number;
  stepName: string;
  canonicalStepKey: string | null;
  canonicalStepFamily: string | null;
  frequencyCount: number | null;
  objectType: string | null;
  painPoints: string | null;
  importBatchId: string | null;
  /** Current sort_order in the DB — used for sequence-aware insertion */
  sortOrder: number;
}

/** A confirmed match between an incoming classified item and an existing stored step */
export interface MergeMatch {
  existingId: number;
  existingName: string;
  existingCanonicalKey: string | null;
  matchMethod: "exact_canonical" | "fuzzy_name" | "canonical_family";
  confidence: number;
  /** Position of this item in the incoming sequence (0-based) — used for sort-order inference */
  incomingIndex: number;
  /** sort_order of the existing step in the DB — used for sort-order inference */
  existingSortOrder: number;
  /** Fields to update on the existing row */
  updates: {
    frequencyCount?: number;
    painPoints?: string | null;
    anomalyFlags?: string[];
    objectTypeConfidence?: number;
    importBatchId?: string | null;
  };
  /** The full classified item (for display in the preview) */
  incoming: ClassifiedStep;
}

export interface CrossBatchMergeResult {
  /** Genuinely new — must be inserted */
  newItems: ClassifiedStep[];
  /**
   * Floating-point sort-order hints, parallel to newItems.
   * Each value sits between the sort_orders of the adjacent matched steps in the
   * incoming sequence, so callers can insert new steps at the correct position
   * rather than always appending to the end.
   */
  newItemsSortHints: number[];
  /** Match existing steps — should be updated, not duplicated */
  matches: MergeMatch[];
}

/**
 * Normalise a step name into a sorted token array for fuzzy comparison.
 * Strips punctuation, lowercases, removes noise words and very short tokens.
 */
function normTokens(name: string): string[] {
  const NOISE = new Set(["the", "and", "for", "with", "via", "from", "into", "this", "that", "then", "a", "an"]);
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(t => t.length > 2 && !NOISE.has(t))
    .sort();
}

function tokenOverlap(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let shared = 0;
  for (const t of setA) { if (setB.has(t)) shared++; }
  return shared / Math.max(setA.size, setB.size);
}

/**
 * Compare a batch of freshly classified items against steps already stored in
 * the DB for this engagement.
 *
 * Returns:
 *   newItems  — items with no match; caller should INSERT these.
 *   matches   — items that correspond to an existing step; caller should UPDATE.
 *
 * Matching precedence:
 *   1. Exact canonicalStepKey match          → confidence 1.0
 *   2. Fuzzy step-name token overlap ≥ 0.75  → confidence = overlap
 *   3. Same canonicalStepFamily + partial overlap ≥ 0.40 → confidence ≤ 0.72
 *
 * Minimum confidence threshold to count as a match: 0.70.
 * Each existing step can only be claimed by ONE incoming item (the best match).
 */
export function crossBatchMerge(
  classified: ClassifiedStep[],
  existing: ExistingStepSummary[],
): CrossBatchMergeResult {
  // Track which existing IDs have been claimed (existingId → best confidence so far)
  const claimed = new Map<number, { confidence: number; matchIdx: number }>();
  const tentativeMatches: (MergeMatch | null)[] = classified.map(() => null);

  for (let i = 0; i < classified.length; i++) {
    const item = classified[i];
    const itemIsStep = !item.objectType || item.objectType === "process_step";
    const itemTokens = normTokens(item.stepName);

    let bestCandidate: { existingId: number; method: MergeMatch["matchMethod"]; confidence: number } | null = null;

    for (const ex of existing) {
      const exIsStep = !ex.objectType || ex.objectType === "process_step";
      // Don't mix process steps with issue signals / change observations
      if (itemIsStep !== exIsStep) continue;

      let method: MergeMatch["matchMethod"] | null = null;
      let confidence = 0;

      // 1. Exact canonical key
      if (item.canonicalStepKey && ex.canonicalStepKey && item.canonicalStepKey === ex.canonicalStepKey) {
        method = "exact_canonical";
        confidence = 1.0;
      } else {
        const exTokens = normTokens(ex.stepName);
        const overlap = tokenOverlap(itemTokens, exTokens);

        // 2. Fuzzy name
        if (overlap >= 0.75) {
          method = "fuzzy_name";
          confidence = overlap;
        }
        // 3. Same family + partial name overlap
        else if (
          item.canonicalStepFamily &&
          ex.canonicalStepFamily &&
          item.canonicalStepFamily === ex.canonicalStepFamily &&
          overlap >= 0.40
        ) {
          method = "canonical_family";
          confidence = 0.50 + overlap * 0.35; // max ~0.72
        }
      }

      if (method && confidence >= 0.70 && confidence > (bestCandidate?.confidence ?? 0)) {
        bestCandidate = { existingId: ex.id, method, confidence };
      }
    }

    if (!bestCandidate) continue;

    // Check if this existing step is already claimed by an earlier item
    const prior = claimed.get(bestCandidate.existingId);
    if (prior && prior.confidence >= bestCandidate.confidence) {
      // Earlier item wins — this item goes to newItems
      tentativeMatches[i] = null;
      continue;
    }

    // If a weaker earlier claim existed, demote it back to newItems
    if (prior) {
      tentativeMatches[prior.matchIdx] = null;
    }

    const ex = existing.find(e => e.id === bestCandidate!.existingId)!;
    const updates: MergeMatch["updates"] = {
      importBatchId: item.importBatchId,
    };
    // Accumulate frequency if incoming has a count
    if (item.frequencyCount && item.frequencyCount > 0) {
      updates.frequencyCount = (ex.frequencyCount ?? 0) + item.frequencyCount;
    }
    // Enrich pain points if incoming has new info and existing is empty
    if (item.painPoints && !ex.painPoints) {
      updates.painPoints = item.painPoints;
    }
    // Update confidence if incoming is stronger
    if (item.objectTypeConfidence) {
      updates.objectTypeConfidence = item.objectTypeConfidence;
    }
    if (item.anomalyFlags?.length) {
      updates.anomalyFlags = item.anomalyFlags;
    }

    tentativeMatches[i] = {
      existingId: ex.id,
      existingName: ex.stepName,
      existingCanonicalKey: ex.canonicalStepKey,
      matchMethod: bestCandidate.method,
      confidence: bestCandidate.confidence,
      incomingIndex: i,
      existingSortOrder: ex.sortOrder,
      updates,
      incoming: item,
    };
    claimed.set(bestCandidate.existingId, { confidence: bestCandidate.confidence, matchIdx: i });
  }

  const newItems: ClassifiedStep[] = [];
  const newItemsIncomingIdx: number[] = [];
  const matches: MergeMatch[] = [];

  for (let i = 0; i < classified.length; i++) {
    if (tentativeMatches[i]) {
      matches.push(tentativeMatches[i]!);
    } else {
      newItems.push(classified[i]);
      newItemsIncomingIdx.push(i);
    }
  }

  // ── Sequence-aware sort-order inference ──────────────────────────────────
  // Build a map: incomingIndex → existingSortOrder for every matched item
  const anchorByIncomingIdx = new Map<number, number>();
  for (const m of matches) {
    anchorByIncomingIdx.set(m.incomingIndex, m.existingSortOrder);
  }

  // Max existing sort order — used when there are no anchors after a new item
  const maxExistingSortOrder = existing.length > 0
    ? Math.max(...existing.map(e => e.sortOrder))
    : -1;

  // For each new item compute a floating-point sort hint based on the nearest
  // anchored (matched) items on each side of it in the incoming sequence.
  const newItemsSortHints: number[] = newItemsIncomingIdx.map(idx => {
    // Find the closest preceding anchor
    let prevAnchorSort: number | null = null;
    for (let j = idx - 1; j >= 0; j--) {
      if (anchorByIncomingIdx.has(j)) { prevAnchorSort = anchorByIncomingIdx.get(j)!; break; }
    }
    // Find the closest following anchor
    let nextAnchorSort: number | null = null;
    for (let k = idx + 1; k < classified.length; k++) {
      if (anchorByIncomingIdx.has(k)) { nextAnchorSort = anchorByIncomingIdx.get(k)!; break; }
    }

    if (prevAnchorSort !== null && nextAnchorSort !== null) {
      // Count how many new items share this same gap so we can distribute them evenly
      const gapNewCount = newItemsIncomingIdx.filter(
        ni => {
          let prev: number | null = null;
          for (let j = ni - 1; j >= 0; j--) { if (anchorByIncomingIdx.has(j)) { prev = anchorByIncomingIdx.get(j)!; break; } }
          let next: number | null = null;
          for (let k = ni + 1; k < classified.length; k++) { if (anchorByIncomingIdx.has(k)) { next = anchorByIncomingIdx.get(k)!; break; } }
          return prev === prevAnchorSort && next === nextAnchorSort;
        }
      );
      const posInGap = gapNewCount.indexOf(idx) + 1; // 1-based position within gap
      return prevAnchorSort + (nextAnchorSort - prevAnchorSort) * posInGap / (gapNewCount.length + 1);
    }
    if (prevAnchorSort !== null) {
      // After the last anchor — append beyond it
      const trailingItems = newItemsIncomingIdx.filter(ni => {
        for (let j = ni - 1; j >= 0; j--) { if (anchorByIncomingIdx.has(j)) { return anchorByIncomingIdx.get(j)! === prevAnchorSort; } }
        return false;
      });
      const posInGroup = trailingItems.indexOf(idx) + 1;
      return prevAnchorSort + posInGroup;
    }
    if (nextAnchorSort !== null) {
      // Before the first anchor — prepend ahead of it
      const leadingItems = newItemsIncomingIdx.filter(ni => {
        for (let k = ni + 1; k < classified.length; k++) { if (anchorByIncomingIdx.has(k)) { return anchorByIncomingIdx.get(k)! === nextAnchorSort; } }
        return false;
      });
      const posInGroup = leadingItems.indexOf(idx) + 1;
      return nextAnchorSort - (leadingItems.length - posInGroup + 1) * 0.5;
    }
    // No anchors at all — treat the incoming sequence as a completely fresh process
    // and preserve its internal order by using the incoming index directly
    return maxExistingSortOrder + 1 + idx;
  });

  return { newItems, newItemsSortHints, matches };
}
