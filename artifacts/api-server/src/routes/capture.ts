import express, { Router } from "express";
import captureSessionsRouter from "./capture-sessions";
import { db } from "@workspace/db";
import {
  captureSessionsTable,
  captureDataSourcesTable,
  processStepsTable,
  processMapsTable,
  captureTranscriptsTable,
  captureProceduresTable,
  clientContextTable,
  marketResearchTable,
  discoveryMessagesTable,
  discoverySessionsTable,
  tobeIterationsTable,
  evidenceSourcesTable,
  evidenceConflictsTable,
  processContextTable,
  baselineMetricsTable,
  sopEntriesTable,
  tracesTable,
  variantsTable,
  rootCausesTable,
  captureGapsTable,
  captureExtractionMetaTable,
  captureImportPreviewsTable,
  captureImportSessionsTable,
  artefactReleasesTable,
  processAreasTable,
  processAreaConnectionsTable,
  processEdgesTable,
} from "@workspace/db";
import { eq, and, asc, desc, inArray, lt } from "drizzle-orm";
import { requireAuth, requireEngagementAccess, requireConsultant } from "../lib/auth";
import { sql } from "drizzle-orm";
import { generateText, openai, safeParseModelJson } from "../lib/ai";
import { fetchSelectedApproach, buildApproachBlock, buildTobeMapApproachBlock } from "../lib/approach";
import { z } from "zod";
import { encryptFields, decryptFields, decryptMany, encrypt, decrypt } from "../lib/crypto";
import { checkAiRateLimit } from "../lib/ai-rate-limit";
import { encryptSourceContent, loadReusableSources } from "../lib/capture-source-memory";
import {
  classifyItems,
  crossBatchMerge,
  type RawExtractedItem,
  type ClassifiedStep,
  type ExistingStepSummary,
  type MergeMatch,
} from "../lib/pipeline";
import {
  buildGraphEdgeDraftsFromPayload,
  buildTraceBasedMessyCsvExtraction,
  detectMessyCsvColumnRoles,
  type ProcessGraphEdgeDraft,
} from "../lib/messy-csv-process";
import {
  getTobeStepKey,
  normaliseTobeGraphPackage,
  type TobeGraphEdgeDraft,
} from "../lib/tobe-graph";
import { CAPTURE_ASIS_SYSTEM_PROMPT_V2, CAPTURE_ASIS_OUTPUT_SHAPE_V2 } from "../lib/prompts/capture-asis-v2";
import { validateCaptureExtraction, type CaptureExtractionPayload } from "../lib/capture-validator";


const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

// ── Refinement preamble (Step 3.4) ───────────────────────────────────────────
// Prepended to the v2 system prompt only when extractionMode === "refinement"
const REFINEMENT_PREAMBLE = `━━━ REFINEMENT MODE ━━━

You are refining an existing canonical process model for this engagement, not building a new one from scratch.

You will receive:
- PREVIOUS CANONICAL MODEL: the current steps, gateways, loops, end events, swimlanes, alias resolutions, and out-of-scope events for this engagement
- PREVIOUSLY-ANALYSED SOURCES (summarised or sampled, some may be truncated)
- NEW SOURCES (full content)

Your job:

1. Re-read the PREVIOUS CANONICAL MODEL. Treat its step IDs and lane IDs as STABLE — downstream phases (Diagnose, Design) reference them. Do not churn IDs unnecessarily.

2. For each existing step, decide one of:
   - KEEP: still valid, no update needed
   - UPDATE: same step, but evidence/confidence/flags have changed given new sources. Preserve the id; update the fields.
   - SPLIT: the previous step was a conflation of two activities now visible in the new data. Emit two new steps and mark the old id as split-parent in refinement_changes.
   - REMOVE: the new sources contradict the previous step and show it was inferred incorrectly. Mark for removal in refinement_changes with a clear reason.

3. Add NEW steps only when the new sources evidence activity not previously captured.

4. Same logic applies to gateways, loops, end events, swimlanes.

5. Alias resolutions are additive — never remove an existing alias merge; only add new ones or extend existing groups.

6. Emit a top-level refinement_changes array alongside the normal output shape:

{
  "refinement_changes": [
    { "type": "kept" | "updated" | "split" | "removed" | "added",
      "entity": "step" | "gateway" | "loop" | "end_event" | "swimlane",
      "id": "step_3",
      "rationale": "string — why this change, with evidence",
      "evidence_source_ids": [...]
    }
  ]
}

7. The consultant will review these changes before they apply. Make every change traceable.

━━━ END REFINEMENT MODE PREAMBLE ━━━

`;

// ── Auto-cleanup: orphan import sessions (Step 2.4) ──────────────────────────
// Runs every 15 minutes; auto-completes or deletes sessions collecting > 30 min
const IMPORT_SESSION_TIMEOUT_MS = 30 * 60 * 1000;
setInterval(async () => {
  try {
    const cutoff = new Date(Date.now() - IMPORT_SESSION_TIMEOUT_MS);
    const stale = await db
      .select()
      .from(captureImportSessionsTable)
      .where(
        and(
          eq(captureImportSessionsTable.status, "collecting"),
          lt(captureImportSessionsTable.createdAt, cutoff),
        ),
      );
    for (const session of stale) {
      const sourceIds = Array.isArray(session.sourceIds) ? (session.sourceIds as number[]) : [];
      if (sourceIds.length === 0) {
        await db.delete(captureImportSessionsTable).where(eq(captureImportSessionsTable.id, session.id));
      } else {
        await db.update(captureImportSessionsTable)
          .set({ status: "failed", completedAt: new Date() })
          .where(eq(captureImportSessionsTable.id, session.id));
      }
    }
  } catch {
    // Non-critical — swallow errors
  }
}, 15 * 60 * 1000);

// ── Import preview store (in-memory, TTL 30 min) ─────────────────────────────
interface ExtractionMeta {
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

interface ImportPreview {
  batchId: string;
  engId: number;
  sessionId: number | null;
  dsId?: number | null;        // set for data-sources/import previews
  newItems: ClassifiedStep[];
  newItemsSortHints?: number[];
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
  graphEdgeDrafts?: ProcessGraphEdgeDraft[];
  expiresAt: number;
}

const importPreviews = new Map<string, ImportPreview>();

/** Clean up expired previews from the in-memory cache and DB */
async function pruneImportPreviews() {
  const now = Date.now();
  for (const [k, v] of importPreviews) {
    if (v.expiresAt < now) importPreviews.delete(k);
  }
  // Best-effort DB cleanup (don't await to avoid blocking the hot path)
  db.delete(captureImportPreviewsTable)
    .where(sql`expires_at < now()`)
    .catch(() => {});
}

/** Persist a preview to the DB so it survives server restarts */
async function savePreviewToDB(previewId: string, preview: ImportPreview): Promise<void> {
  try {
    await db.insert(captureImportPreviewsTable).values({
      previewId,
      engagementId: preview.engId,
      payload: preview as unknown as Record<string, unknown>,
      expiresAt: new Date(preview.expiresAt),
    }).onConflictDoUpdate({
      target: captureImportPreviewsTable.previewId,
      set: { payload: preview as unknown as Record<string, unknown>, expiresAt: new Date(preview.expiresAt) },
    });
  } catch { /* non-critical */ }
}

/** Load a preview from the DB when the in-memory cache misses */
async function loadPreviewFromDB(previewId: string): Promise<ImportPreview | null> {
  try {
    const [row] = await db
      .select()
      .from(captureImportPreviewsTable)
      .where(and(
        eq(captureImportPreviewsTable.previewId, previewId),
        sql`expires_at > now()`,
      ))
      .limit(1);
    if (!row) return null;
    return row.payload as unknown as ImportPreview;
  } catch { return null; }
}

const STEP_FIELDS = ["stepName","rawLabel","description","painPoints","inputs","outputs","reviewNotes","classificationReason"] as const;
const GAP_FIELDS = ["gapDescription","questionsToAsk"] as const;
const SESSION_FIELDS = ["name","processAreaFocus","recordedByName","notes"] as const;
const DS_FIELDS = ["description","aiSummary","keyInsights","warnings","fileName"] as const;
const TRANSCRIPT_FIELDS = ["rawTranscript","processedStepsJson"] as const;
const PROC_FIELDS = ["processStep","procedure"] as const;
const MAP_FIELDS = ["mermaidSyntax","description"] as const;
const CTX_FIELDS = [
  "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
  "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps",
  "processTrigger","processEndState","processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact",
  "programSponsor","accountableOwner","captureSessionCandidates","regulatoryContext","knownResistors",
  "integrationGaps","businessCaseReadiness","scopeInScope","scopeOutOfScope","scopeBoundaryNotes",
] as const;
const RESEARCH_FIELDS = ["sectorBenchmarks","bestPractices","regulatoryContext","technologyLandscape"] as const;
const RC_FIELDS_DECRYPT = ["title","description","whyChain","linkedSteps","linkedStepNames","impactedKpi","opportunitySize","symptomDescription","rootCauseCategory"] as const;

// ── Mermaid sanitizer — fixes common AI-generated syntax errors ───────────────
function sanitizeMermaid(raw: string): string {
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

// Helper: build a plain-text insert value for processStepsTable from an AI step object
// (Legacy: used for manually-entered steps and non-pipeline imports)
function buildStepInsertValues(step: Record<string, unknown>, engId: number, sessionId?: number | null, sortOrder?: number, layer: string = "asis") {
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
    classificationReason: step.classificationReason ? String(step.classificationReason) : null,
  } as any, STEP_FIELDS);
}

// Helper: build insert values from a pipeline-classified step.
// Used by both import-event-log and data-sources/import routes.
function buildClassifiedStepInsert(
  classified: ReturnType<typeof classifyItems>[number],
  engId: number,
  sessionId: number | null | undefined,
  sortOrder: number,
  layer: string = "asis",
  dataSourceId?: number | null,
  importBatchId?: string | null,
) {
  // Map pipeline PathType back to the legacy pathType values stored in the DB
  // (DB column uses: normal | exception | rework | decision | wait | handoff | and new values)
  const dbPathType =
    classified.pathType === "main_path"     ? "normal"     :
    classified.pathType === "improvement_only" ? "normal"  :
    classified.pathType === "rework_path"   ? "rework"     :
    classified.pathType === "exception_path"? "exception"  :
    classified.pathType === "decision_step" ? "decision"   :
    classified.pathType === "wait_step"     ? "wait"       :
    classified.pathType === "handoff_step"  ? "handoff"    :
    classified.pathType === "review_step"   ? "normal"     :
    classified.pathType === "control_step"  ? "normal"     :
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
    // Pipeline classification fields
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
    // Standard meta
    aiGenerated: true,
    confidenceScore: classified.evidenceConfidenceScore,
    dataSourceId: dataSourceId ?? null,
    evidenceSource: "imported",
    stepStatus: "confirmed",
    evidenceStatus: (classified as any).evidenceStatus ?? "inferred",
    ownershipBottleneck: (classified as any).ownershipBottleneck ?? false,
    evidenceGapFlag: (classified as any).evidenceGapFlag ?? false,
    reworkRate: (classified as any).reworkRate ?? null,
    ownerConcentration: (classified as any).ownerConcentration ?? null,
    branchLabels: (classified as any).branchLabels ?? null,
    sourceStepId: classified.sourceStepId ?? null,
    gatewayType: classified.gatewayType ?? null,
    pathLabel: classified.pathLabel ?? null,
    isParallelTrack: classified.isParallelTrack === true,
    terminatesPath: classified.terminatesPath === true,
  } as any, STEP_FIELDS);
}

// ── Parse Phase A-E extraction output into RawExtractedItem[] ─────────────────
function parseExtractionOutputToItems(
  parsed: Record<string, unknown>,
  batchId: string,
): { rawItems: RawExtractedItem[]; extractionMeta: ExtractionMeta } {
  const swimlanes = (parsed.swimlanes as any[] | undefined) ?? [];
  const steps = (parsed.steps as any[] | undefined) ?? [];
  const gateways = (parsed.gateways as any[] | undefined) ?? [];
  const loops = (parsed.loops as any[] | undefined) ?? [];

  const swMap: Record<string, string> = {};
  for (const sw of swimlanes) swMap[sw.id ?? ""] = sw.name ?? sw.id ?? "";

  const stepNameById: Record<string, string> = {};
  for (const s of steps) stepNameById[s.id ?? ""] = s.name ?? "";

  const gwEnrich: Record<string, { primary: string; alternate: string; altTarget: string | null }> = {};
  for (const gw of gateways) {
    const paths = (gw.paths as any[]) ?? [];
    if (paths.length >= 2) {
      const gwStepId = gw.id ?? gw.after_step_id ?? "";
      const altTargetId = paths[1].to_step_id;
      gwEnrich[gwStepId] = {
        primary: paths[0].label ?? "Yes",
        alternate: paths[1].label ?? "No",
        altTarget: altTargetId ? (stepNameById[altTargetId] ?? altTargetId) : null,
      };
    }
  }
  // Ensure gateway-type steps have enrichment
  for (const s of steps) {
    if ((s.type === "gateway" || s.type === "decision") && !gwEnrich[s.id]) {
      gwEnrich[s.id] = { primary: "Yes", alternate: "No", altTarget: null };
    }
  }

  const loopEnrich: Record<string, { backToName: string | null }> = {};
  for (const loop of loops) {
    loopEnrich[loop.from_step_id ?? ""] = {
      backToName: loop.back_to_step_id ? (stepNameById[loop.back_to_step_id] ?? null) : null,
    };
  }

  const rawItems: RawExtractedItem[] = steps
    .filter((s: any) => s.type !== "loop_marker")
    .map((s: any) => {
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
        bpmnElementType: s.bpmn_element_type ?? s.bpmnElementType ?? (s.type === "gateway" ? "gatewayExclusive" : null),
        reworkRate: s.metrics?.rework_rate ?? null,
        ownerConcentration: s.owner_concentration ?? null,
        actionType: s.action_type ?? null,
        evidenceStatus: s.evidence_status ?? null,
        aiConfidence: s.confidence ?? null,
        branchLabelPrimary: gw?.primary ?? null,
        branchLabelAlternate: gw?.alternate ?? null,
        altBranchTargetLabel: gw?.altTarget ?? null,
        importBatchId: batchId,
        sourceStepId: s.id ?? null,
        pathLabel: s.path_label ?? null,
        isParallelTrack: s.is_parallel_track === true,
        terminatesPath: s.terminates_path === true,
        gatewayType: s.gateway_type ?? null,
      } as RawExtractedItem;
    });

  const extractionMeta: ExtractionMeta = {
    targetProcessName: parsed.target_process_name as string ?? null,
    scopeSummary: parsed.scope_summary ?? null,
    swimlanes,
    gateways,
    loops,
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



type SourceExtractionStatus = "success" | "partial" | "failed";

type SourceExtractionResult = {
  dataSourceId: number;
  sourceId: number;
  fileName: string;
  sourceName: string;
  status: SourceExtractionStatus;
  rowsRead: number;
  rowsAnalysed: number;
  extractedSteps: number;
  warnings: string[];
  errorCode: string | null;
  errorMessage: string | null;
  error?: string | null;
};

async function parseExtractionJsonWithRepair(opts: {
  raw: string;
  contextLabel: string;
  repairSystemPrompt: string;
  reqLog?: { info: (obj: unknown, msg?: string) => void; error: (obj: unknown, msg?: string) => void };
  logContext: Record<string, unknown>;
}): Promise<
  | { ok: true; value: Record<string, unknown>; repaired: boolean; cleaned: string }
  | { ok: false; error: string; preview: string; cleaned: string; repaired: boolean }
> {
  const parsed = safeParseModelJson<Record<string, unknown>>(opts.raw, {
    expectedRoot: "object",
    contextLabel: opts.contextLabel,
  });
  if (parsed.ok) return { ok: true, value: parsed.value, repaired: false, cleaned: parsed.cleaned };

  opts.reqLog?.error({
    ...opts.logContext,
    parseSuccess: false,
    parseErrorMessage: parsed.error,
    rawAiResponsePreview: parsed.preview,
  }, "[Capture extraction] model JSON parse failed; attempting repair");

  const repairRaw = await generateText(
    opts.repairSystemPrompt,
    `Convert the following invalid extraction output into valid JSON only. Do not add prose.\n\nINVALID OUTPUT:\n${opts.raw.slice(0, 24000)}`,
    4096,
  );
  const repaired = safeParseModelJson<Record<string, unknown>>(repairRaw, {
    expectedRoot: "object",
    contextLabel: `${opts.contextLabel} repair`,
  });

  if (repaired.ok) {
    opts.reqLog?.info({
      ...opts.logContext,
      parseSuccess: true,
      repaired: true,
      repairResponseLength: repairRaw.length,
    }, "[Capture extraction] repaired invalid model JSON");
    return { ok: true, value: repaired.value, repaired: true, cleaned: repaired.cleaned };
  }

  opts.reqLog?.error({
    ...opts.logContext,
    parseSuccess: false,
    repaired: false,
    parseErrorMessage: repaired.error,
    rawAiResponsePreview: repaired.preview,
    originalRawAiResponsePreview: parsed.preview,
  }, "[Capture extraction] model JSON repair failed");

  return {
    ok: false,
    error: repaired.error,
    preview: repaired.preview,
    cleaned: repaired.cleaned,
    repaired: true,
  };
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function guessColumn(headers: string[], patterns: RegExp[]): number {
  return headers.findIndex((h) => patterns.some((p) => p.test(h.toLowerCase())));
}

function buildCsvIntelligenceSummary(fileName: string, csvText: string): {
  rowCount: number;
  rowsAnalysed: number;
  summary: string;
  promptContent: string;
  warnings: string[];
} {
  const lines = csvText.split("\n").filter((l) => l.trim());
  const headers = parseCSVRow(lines[0] ?? "");
  const rows = lines.slice(1).map(parseCSVRow);
  const rowCount = rows.length;
  const warnings: string[] = [];
  const roles = detectMessyCsvColumnRoles(headers);

  const caseIdx = roles.caseIdx >= 0 ? roles.caseIdx : guessColumn(headers, [/case/, /ticket/, /claim/, /application/, /client.*id/, /^id$/]);
  const activityIdx = roles.activityIdx;
  const performerIdx = roles.actorRoleIdx >= 0 ? roles.actorRoleIdx : guessColumn(headers, [/performer/, /actor/, /owner/, /user/, /agent/, /team/, /role/]);
  const systemIdx = roles.systemIdx >= 0 ? roles.systemIdx : guessColumn(headers, [/system/, /tool/, /application/, /app/, /platform/]);
  const outcomeIdx = roles.statusIdx >= 0 ? roles.statusIdx : guessColumn(headers, [/outcome/, /result/, /decision/, /status/, /resolution/]);
  const durationIdx = roles.touchTimeIdx >= 0 ? roles.touchTimeIdx : guessColumn(headers, [/duration/, /handle.*time/, /elapsed/, /minutes/, /mins/, /time.*spent/]);
  const timestampIdx = roles.timestampIdx >= 0 ? roles.timestampIdx : guessColumn(headers, [/timestamp/, /created/, /completed/, /date/, /time/]);
  if (roles.ignoredActivityCandidates.length > 0) {
    warnings.push(`Ignored ordinal/control column(s) as activity candidates: ${roles.ignoredActivityCandidates.join(", ")}.`);
  }

  const activityCounts = new Map<string, number>();
  const activityDurations = new Map<string, number[]>();
  const activityPerformers = new Map<string, Map<string, number>>();
  const activitySystems = new Map<string, Map<string, number>>();
  const activityOutcomes = new Map<string, Map<string, number>>();
  const casePaths = new Map<string, string[]>();

  const bump = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  const nestedBump = (map: Map<string, Map<string, number>>, key: string, value: string) => {
    if (!value) return;
    if (!map.has(key)) map.set(key, new Map());
    bump(map.get(key)!, value);
  };

  for (const row of rows) {
    const activity = (activityIdx >= 0 ? row[activityIdx] : "")?.trim() || "Unlabelled activity";
    bump(activityCounts, activity);
    const duration = durationIdx >= 0 ? Number(String(row[durationIdx] ?? "").replace(/[^0-9.-]/g, "")) : NaN;
    if (Number.isFinite(duration)) {
      if (!activityDurations.has(activity)) activityDurations.set(activity, []);
      activityDurations.get(activity)!.push(duration);
    }
    nestedBump(activityPerformers, activity, performerIdx >= 0 ? (row[performerIdx] ?? "").trim() : "");
    nestedBump(activitySystems, activity, systemIdx >= 0 ? (row[systemIdx] ?? "").trim() : "");
    nestedBump(activityOutcomes, activity, outcomeIdx >= 0 ? (row[outcomeIdx] ?? "").trim() : "");
    if (caseIdx >= 0 && activityIdx >= 0) {
      const caseId = (row[caseIdx] ?? "").trim();
      if (caseId) {
        if (!casePaths.has(caseId)) casePaths.set(caseId, []);
        casePaths.get(caseId)!.push(activity);
      }
    }
  }

  const topEntries = (map: Map<string, number>, limit = 20) =>
    [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
  const topNested = (map: Map<string, Map<string, number>>, key: string) =>
    topEntries(map.get(key) ?? new Map(), 3).map(([v, c]) => `${v} (${c})`).join(", ");

  const activitySummary = topEntries(activityCounts, 35).map(([activity, count]) => {
    const durations = activityDurations.get(activity) ?? [];
    const avg = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null;
    return `- ${activity}: ${count} events; avg duration ${avg == null ? "n/a" : avg.toFixed(1)} mins; median ${median(durations) ?? "n/a"}; performers: ${topNested(activityPerformers, activity) || "n/a"}; systems: ${topNested(activitySystems, activity) || "n/a"}; outcomes: ${topNested(activityOutcomes, activity) || "n/a"}`;
  }).join("\n");

  const pathCounts = new Map<string, number>();
  for (const path of casePaths.values()) bump(pathCounts, path.join(" → "));
  const commonPaths = topEntries(pathCounts, 10).map(([path, count]) => `- ${count} cases: ${path}`).join("\n");

  const indicators = rows.filter((row) => /rework|resubmit|reject|exception|fail|missing|delay|wait|escalat|chase|timeout|drop/i.test(row.join(" "))).slice(0, 25);
  const sampleLimit = rowCount > 150 ? 120 : 150;
  const sampleIndexes = new Set<number>();
  const addRange = (start: number, count: number) => {
    for (let i = Math.max(0, start); i < Math.min(rowCount, start + count); i += 1) sampleIndexes.add(i);
  };
  addRange(0, 40);
  addRange(Math.floor(rowCount / 2) - 20, 40);
  addRange(rowCount - 40, 40);
  const sampledRows = rowCount > 150
    ? [...sampleIndexes].sort((a, b) => a - b).slice(0, sampleLimit).map((i) => rows[i]).filter(Boolean)
    : rows.slice(0, sampleLimit);
  const rowsAnalysed = sampledRows.length;

  if (rowCount > 150) warnings.push(`Large source summarised before AI (${rowCount} rows); ${rowsAnalysed} start/middle/end sample rows plus grouped statistics sent instead of raw rows.`);

  const chunkSize = 150;
  const chunkSummaries = rowCount > chunkSize
    ? Array.from({ length: Math.ceil(rowCount / chunkSize) }, (_, idx) => {
        const chunk = rows.slice(idx * chunkSize, (idx + 1) * chunkSize);
        const chunkActivities = new Map<string, number>();
        for (const row of chunk) bump(chunkActivities, (activityIdx >= 0 ? row[activityIdx] : "")?.trim() || "Unlabelled activity");
        return `Chunk ${idx + 1}: ${chunk.length} rows; top activities: ${topEntries(chunkActivities, 8).map(([a, c]) => `${a} (${c})`).join(", ")}`;
      }).join("\n")
    : "Not chunked (<=150 rows).";

  const summary = `File: ${fileName}\nRows: ${rowCount}\nColumns: ${headers.join(", ")}\nDetected columns: case=${headers[caseIdx] ?? "n/a"}; activity=${headers[activityIdx] ?? "n/a"}; performer=${headers[performerIdx] ?? "n/a"}; system=${headers[systemIdx] ?? "n/a"}; outcome=${headers[outcomeIdx] ?? "n/a"}; duration=${headers[durationIdx] ?? "n/a"}; timestamp=${headers[timestampIdx] ?? "n/a"}`;
  const promptContent = `${summary}\n\nACTIVITY FREQUENCY / DURATION / OWNERSHIP SUMMARY:\n${activitySummary || "No activity column detected; infer from rows/columns."}\n\nCOMMON CASE PATHS:\n${commonPaths || "No case path column detected."}\n\nEXCEPTION / REWORK / WAIT INDICATOR ROWS (sample):\n${indicators.map((r) => r.join(",")).join("\n") || "None detected by keyword scan."}\n\nCHUNK SUMMARIES:\n${chunkSummaries}\n\nREPRESENTATIVE SAMPLE ROWS (not full file):\n${headers.join(",")}\n${sampledRows.map((r) => r.join(",")).join("\n")}`;

  return { rowCount, rowsAnalysed, summary, promptContent, warnings };
}

// ── Multi-source intelligence context builder ─────────────────────────────────

/** Reads existing extraction metas + steps for an engagement and produces a
 *  prompt block that teaches the AI model about prior sources so it can
 *  extend (not replace) the existing process model. */
async function buildExistingIntelBlock(engId: number, contextTargetProcess?: string | null): Promise<string> {
  const metas = await db.select({
    id: captureExtractionMetaTable.id,
    targetProcessName: captureExtractionMetaTable.targetProcessName,
    swimlanes: captureExtractionMetaTable.swimlanes,
    batchId: captureExtractionMetaTable.batchId,
    createdAt: captureExtractionMetaTable.createdAt,
  }).from(captureExtractionMetaTable)
    .where(eq(captureExtractionMetaTable.engagementId, engId))
    .orderBy(asc(captureExtractionMetaTable.createdAt));

  if (metas.length === 0) return "";

  const rawSteps = await db.select({
    stepName: processStepsTable.stepName,
    swimlane: processStepsTable.swimlane,
    ownerRole: processStepsTable.ownerRole,
    sortOrder: processStepsTable.sortOrder,
  }).from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));
  const steps = decryptMany(rawSteps, STEP_FIELDS);

  const allLaneNames: string[] = [];
  for (const m of metas) {
    const sw = (m.swimlanes as any[] | null) ?? [];
    for (const sl of sw) {
      const n: string = sl.name ?? sl.id ?? "";
      if (n && !allLaneNames.includes(n)) allLaneNames.push(n);
    }
  }

  const processName = metas[0]?.targetProcessName ?? contextTargetProcess ?? "not yet determined";
  const stepPreview = steps.slice(0, 20).map((s: any, i: number) => {
    const lane = s.swimlane ?? s.ownerRole ?? "Process";
    return `${i + 1}. [${lane}] ${s.stepName ?? "(unnamed)"}`;
  }).join("\n");

  return `
━━━ EXISTING PROCESS INTELLIGENCE ━━━
This engagement already has ${metas.length} processed source batch(es) — do NOT start from scratch.
Target process: "${processName}"
Existing swimlanes (${allLaneNames.length}): ${allLaneNames.length > 0 ? allLaneNames.map(l => `"${l}"`).join(", ") : "(none recorded yet)"}
Existing step count: ${steps.length}
First 20 existing steps:
${stepPreview}

CRITICAL INTEGRATION RULES:
— Do NOT replace or ignore the existing process model — extend or enrich it only.
— If this file covers a different actor (e.g. supplier vs. guest), add new swimlanes alongside existing ones. Do not merge or collapse them.
— If this file is a supporting view (metrics, reference data), add evidence to existing steps rather than duplicating them.
— Keep all existing step names (or flag them as aliases if this file uses different names for the same action).
`;
}

// ── Session + Step CRUD delegated to capture-sessions sub-router ──────────────
router.use(captureSessionsRouter);

// ── Process Graph API ─────────────────────────────────────────────────────────
// Returns the structured process graph for AS-IS or TO-BE.
// Nodes come from process_steps.
// Edges come from process_edges.
// If no saved edges exist yet, we build fallback sequential edges from sortOrder.

type ProcessGraphLayer = "asis" | "tobe";

function normaliseProcessGraphLayer(raw: unknown): ProcessGraphLayer {
  return raw === "tobe" ? "tobe" : "asis";
}

function buildLinearFallbackEdges(
  steps: any[],
  engId: number,
  layer: ProcessGraphLayer,
) {
  const sorted = [...steps].sort((a, b) => {
    const aOrder = Number(a.sortOrder ?? 0);
    const bOrder = Number(b.sortOrder ?? 0);
    return aOrder - bOrder;
  });

  return sorted.slice(0, -1).map((step, index) => {
    const nextStep = sorted[index + 1];

    return {
      id: -(index + 1),
      engagementId: engId,
      layer,
      fromStepId: step.id,
      toStepId: nextStep.id,
      label: null,
      condition: null,
      pathType: "main",
      edgeType: "sequence",
      confidence: 1,
      evidenceStatus: "inferred",
      linkedSourceIds: [],
      sourceGatewayId: null,
      sourceLoopId: null,
      notes:
        "Auto-built fallback edge from step sort order because no saved process_edges exist yet.",
      createdAt: null,
      updatedAt: null,
    };
  });
}

type ProcessGraphEdgeInsert = {
  engagementId: number;
  layer: ProcessGraphLayer;
  fromStepId: number | null;
  toStepId: number | null;
  label: string | null;
  condition: string | null;
  pathType: string;
  edgeType: string;
  confidence: number | null;
  evidenceStatus: string;
  linkedSourceIds: unknown;
  sourceGatewayId: string | null;
  sourceLoopId: string | null;
  notes: string | null;
};

function isGraphEligibleStep(step: any): boolean {
  const objectType = step.objectType == null ? null : String(step.objectType).toLowerCase();
  const status = String(step.stepStatus ?? "").toLowerCase();
  const excludedObjectType =
    objectType === "change_observation" ||
    objectType === "stakeholder_note" ||
    objectType === "issue_signal" ||
    objectType === "evidence_fragment" ||
    objectType === "process_label";
  const flags = Array.isArray(step.anomalyFlags) ? step.anomalyFlags.map(String) : [];
  const excludedFlag =
    flags.includes("CHANGE_AS_STEP") ||
    flags.includes("STAKEHOLDER_AS_STEP") ||
    flags.includes("LABEL_AS_STEP");
  return (objectType == null || objectType === "process_step") && status !== "missing" && !excludedObjectType && !excludedFlag;
}

function stepText(step: any): string {
  return [
    step.stepName,
    step.description,
    step.pathType,
    step.stepType,
    step.ownerRole,
    step.systemTool,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function classifyStepPath(step: any): string {
  const txt = stepText(step);
  const pathType = String(step.pathType ?? "").toLowerCase();

  if (
    pathType.includes("drop") ||
    txt.includes("drop") ||
    txt.includes("abandon") ||
    txt.includes("non-response") ||
    txt.includes("no response")
  ) {
    return "dropoff";
  }

  if (
    pathType.includes("rework") ||
    step.isRework === true ||
    Number(step.reworkRate ?? 0) >= 0.25 ||
    txt.includes("resubmission") ||
    txt.includes("resubmit") ||
    txt.includes("replacement") ||
    txt.includes("recheck")
  ) {
    return "rework";
  }

  if (
    pathType.includes("wait") ||
    step.stepType === "wait" ||
    txt.startsWith("wait ") ||
    txt.includes("wait for")
  ) {
    return "wait";
  }

  if (
    pathType.includes("escalation") ||
    txt.includes("escalate") ||
    txt.includes("admin head") ||
    txt.includes("senior review") ||
    txt.includes("ceo")
  ) {
    return "escalation";
  }

  if (
    pathType.includes("exception") ||
    txt.includes("missing") ||
    txt.includes("unacceptable") ||
    txt.includes("manual override") ||
    txt.includes("enhanced due diligence") ||
    txt.includes("duplicate") ||
    txt.includes("chaser") ||
    txt.includes("chase")
  ) {
    return "exception";
  }

  if (pathType.includes("handoff")) {
    return "handoff";
  }

  return "main";
}

function getBranchLabel(step: any, key: "primary" | "alternate", fallback: string): string {
  const labels = step.branchLabels;
  if (labels && typeof labels === "object" && !Array.isArray(labels)) {
    const value = (labels as Record<string, unknown>)[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return fallback;
}

function edgeKey(edge: ProcessGraphEdgeInsert): string {
  return [
    edge.fromStepId ?? "null",
    edge.toStepId ?? "null",
    edge.label ?? "",
    edge.pathType,
    edge.edgeType,
  ].join("|");
}

function addEdge(
  edges: ProcessGraphEdgeInsert[],
  seen: Set<string>,
  edge: ProcessGraphEdgeInsert,
) {
  if (!edge.fromStepId || !edge.toStepId) return;
  if (edge.fromStepId === edge.toStepId) return;

  const key = edgeKey(edge);
  if (seen.has(key)) return;

  seen.add(key);
  edges.push(edge);
}

function findNextStep(
  steps: any[],
  currentIndex: number,
  predicate: (step: any) => boolean,
): any | null {
  for (let i = currentIndex + 1; i < steps.length; i += 1) {
    if (predicate(steps[i])) return steps[i];
  }
  return null;
}

function findPreviousStep(
  steps: any[],
  currentIndex: number,
  predicate: (step: any) => boolean,
): any | null {
  for (let i = currentIndex - 1; i >= 0; i -= 1) {
    if (predicate(steps[i])) return steps[i];
  }
  return null;
}

function buildHeuristicProcessEdges(
  stepsInput: any[],
  engId: number,
  layer: ProcessGraphLayer,
): ProcessGraphEdgeInsert[] {
  const steps = [...stepsInput].filter(isGraphEligibleStep).sort((a, b) => {
    const aOrder = Number(a.sortOrder ?? 0);
    const bOrder = Number(b.sortOrder ?? 0);
    return aOrder - bOrder;
  });

  const edges: ProcessGraphEdgeInsert[] = [];
  const seen = new Set<string>();

  for (let index = 0; index < steps.length - 1; index += 1) {
    const step = steps[index];
    const nextStep = steps[index + 1];

    const stepType = String(step.stepType ?? "").toLowerCase();
    const bpmnType = String(step.bpmnElementType ?? "").toLowerCase();
    const isDecision =
      stepType === "decision" ||
      bpmnType.includes("gateway") ||
      Boolean(step.branchLabels);

    const currentConfidence =
      Number(step.confidenceScore ?? step.evidenceConfidenceScore ?? 0.75) || 0.75;

    if (isDecision) {
      const immediatePath = classifyStepPath(nextStep);

      const primaryLabel = getBranchLabel(step, "primary", "Yes");
      const alternateLabel = getBranchLabel(step, "alternate", "No");

      const exceptionTarget =
        immediatePath === "exception" ||
        immediatePath === "rework" ||
        immediatePath === "wait" ||
        immediatePath === "dropoff" ||
        immediatePath === "escalation"
          ? nextStep
          : findNextStep(steps, index, (candidate) => {
              const candidatePath = classifyStepPath(candidate);
              return (
                candidatePath === "exception" ||
                candidatePath === "rework" ||
                candidatePath === "wait" ||
                candidatePath === "dropoff" ||
                candidatePath === "escalation"
              );
            });

      const mainTarget =
        immediatePath === "main" || immediatePath === "handoff"
          ? nextStep
          : findNextStep(steps, index, (candidate) => classifyStepPath(candidate) === "main");

      if (mainTarget) {
        addEdge(edges, seen, {
          engagementId: engId,
          layer,
          fromStepId: step.id,
          toStepId: mainTarget.id,
          label: primaryLabel,
          condition: primaryLabel,
          pathType: "main",
          edgeType: "decision_path",
          confidence: currentConfidence,
          evidenceStatus: "inferred",
          linkedSourceIds: step.linkedSourceIds ?? [],
          sourceGatewayId: step.sourceStepId ?? null,
          sourceLoopId: null,
          notes: "Inferred main decision path from decision step, branch labels, and downstream main-path step.",
        });
      }

      if (exceptionTarget && exceptionTarget.id !== mainTarget?.id) {
        const targetPath = classifyStepPath(exceptionTarget);

        addEdge(edges, seen, {
          engagementId: engId,
          layer,
          fromStepId: step.id,
          toStepId: exceptionTarget.id,
          label: alternateLabel,
          condition: alternateLabel,
          pathType: targetPath === "wait" ? "exception" : targetPath,
          edgeType:
            targetPath === "dropoff"
              ? "termination"
              : targetPath === "escalation"
                ? "escalation"
                : "decision_path",
          confidence: currentConfidence,
          evidenceStatus: "inferred",
          linkedSourceIds: step.linkedSourceIds ?? [],
          sourceGatewayId: step.sourceStepId ?? null,
          sourceLoopId: null,
          notes: "Inferred alternate decision path from decision step, branch labels, and downstream exception/wait/escalation/drop-off step.",
        });
      }

      continue;
    }

    const currentPath = classifyStepPath(step);
    const nextPath = classifyStepPath(nextStep);

// Do not continue sequencing from terminal/drop-off steps.
if (currentPath === "dropoff" || step.terminatesPath === true) {
  continue;
}

// Do not create a normal adjacent edge into a drop-off step.
// Drop-off should be reached via a decision/wait/exception route, not because it happened to be next in sortOrder.
if (
  nextPath === "dropoff" &&
  currentPath !== "wait" &&
  currentPath !== "exception" &&
  currentPath !== "escalation"
) {
  continue;
}

    addEdge(edges, seen, {
      engagementId: engId,
      layer,
      fromStepId: step.id,
      toStepId: nextStep.id,
      label: null,
      condition: null,
      pathType:
        currentPath === "wait" && nextPath === "dropoff"
          ? "dropoff"
          : nextPath === "exception" || currentPath === "exception"
            ? "exception"
            : nextPath === "rework" || currentPath === "rework"
              ? "rework"
              : nextPath === "escalation" || currentPath === "escalation"
                ? "escalation"
                : "main",
      edgeType:
        currentPath === "wait" && nextPath === "dropoff"
          ? "termination"
          : "sequence",
      confidence: currentConfidence,
      evidenceStatus: step.evidenceStatus ?? "inferred",
      linkedSourceIds: step.linkedSourceIds ?? [],
      sourceGatewayId: null,
      sourceLoopId: null,
      notes: "Inferred sequence from captured step order and path classification.",
    });

    if (currentPath === "rework") {
      const previousDecision = findPreviousStep(steps, index, (candidate) => {
        const candidateStepType = String(candidate.stepType ?? "").toLowerCase();
        const candidateBpmn = String(candidate.bpmnElementType ?? "").toLowerCase();
        return (
          candidateStepType === "decision" ||
          candidateBpmn.includes("gateway") ||
          Boolean(candidate.branchLabels)
        );
      });

      const reworkHint = stepText(step);
      const hasExplicitReworkHint =
        reworkHint.includes("rework") || reworkHint.includes("recheck") || reworkHint.includes("resubmit");

      if (previousDecision && hasExplicitReworkHint) {
        addEdge(edges, seen, {
          engagementId: engId,
          layer,
          fromStepId: step.id,
          toStepId: previousDecision.id,
          label: "Recheck / rework loop",
          condition: "Submission requires rework or reassessment",
          pathType: "rework",
          edgeType: "loop_back",
          confidence: 0.7,
          evidenceStatus: "inferred",
          linkedSourceIds: step.linkedSourceIds ?? [],
          sourceGatewayId: null,
          sourceLoopId: step.sourceStepId ?? null,
          notes: "Inferred rework loop from rework rate/path indicators and nearest previous decision step.",
        });
      }
    }
  }

  return edges;
}

function processEdgeInsertKey(edge: {
  fromStepId: number | null;
  toStepId: number | null;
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

function normaliseProcessEdgeInsertRow(edge: ProcessGraphEdgeInsert): typeof processEdgesTable.$inferInsert | null {
  const fromStepId = Number(edge.fromStepId);
  const toStepId = Number(edge.toStepId);
  if (!Number.isInteger(fromStepId) || !Number.isInteger(toStepId) || fromStepId <= 0 || toStepId <= 0 || fromStepId === toStepId) {
    return null;
  }
  const confidenceValue = Number(edge.confidence);
  const confidence = Number.isFinite(confidenceValue) ? confidenceValue : null;
  const linkedSourceIds =
    edge.linkedSourceIds == null
      ? []
      : Array.isArray(edge.linkedSourceIds)
        ? edge.linkedSourceIds
        : [edge.linkedSourceIds];

  return {
    engagementId: edge.engagementId,
    layer: edge.layer,
    fromStepId,
    toStepId,
    label: edge.label ?? null,
    condition: edge.condition ?? null,
    pathType: edge.pathType ?? "main",
    edgeType: edge.edgeType ?? "sequence",
    confidence,
    evidenceStatus: edge.evidenceStatus ?? "inferred",
    linkedSourceIds,
    sourceGatewayId: edge.sourceGatewayId == null ? null : String(edge.sourceGatewayId),
    sourceLoopId: edge.sourceLoopId == null ? null : String(edge.sourceLoopId),
    notes: edge.notes ?? null,
  };
}

function draftEdgesToInserts(
  engId: number,
  layer: ProcessGraphLayer,
  drafts: ProcessGraphEdgeDraft[],
  sourceStepIdToDbId: Map<string, number>,
): ProcessGraphEdgeInsert[] {
  const rows: ProcessGraphEdgeInsert[] = [];
  const seen = new Set<string>();
  for (const draft of drafts) {
    const fromStepId = sourceStepIdToDbId.get(draft.fromSourceStepId);
    const toStepId = sourceStepIdToDbId.get(draft.toSourceStepId);
    if (!fromStepId || !toStepId || fromStepId === toStepId) continue;
    const edge: ProcessGraphEdgeInsert = {
      engagementId: engId,
      layer,
      fromStepId,
      toStepId,
      label: draft.label ?? null,
      condition: draft.condition ?? draft.label ?? null,
      pathType: draft.pathType ?? "main",
      edgeType: draft.edgeType ?? "sequence",
      confidence: draft.confidence ?? 0.8,
      evidenceStatus: draft.evidenceStatus ?? "inferred",
      linkedSourceIds: draft.linkedSourceIds ?? [],
      sourceGatewayId: draft.sourceGatewayId ?? null,
      sourceLoopId: draft.sourceLoopId ?? null,
      notes: draft.notes ?? "Persisted from trace-derived import graph edge draft.",
    };
    const key = processEdgeInsertKey(edge);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(edge);
  }
  return rows;
}

async function deleteNonConfirmedProcessEdges(engId: number, layer: ProcessGraphLayer): Promise<Set<string>> {
  const confirmed = await db
    .select()
    .from(processEdgesTable)
    .where(and(
      eq(processEdgesTable.engagementId, engId),
      eq(processEdgesTable.layer, layer),
      eq(processEdgesTable.evidenceStatus, "confirmed"),
    ));
  const confirmedKeys = new Set(confirmed.map((edge) => processEdgeInsertKey({
    fromStepId: edge.fromStepId,
    toStepId: edge.toStepId,
    label: edge.label,
    pathType: edge.pathType,
    edgeType: edge.edgeType,
  })));

  await db
    .delete(processEdgesTable)
    .where(and(
      eq(processEdgesTable.engagementId, engId),
      eq(processEdgesTable.layer, layer),
      sql`${processEdgesTable.evidenceStatus} <> 'confirmed'`,
    ));

  return confirmedKeys;
}

async function insertProcessEdgesPreservingConfirmed(
  engId: number,
  layer: ProcessGraphLayer,
  edges: ProcessGraphEdgeInsert[],
): Promise<number> {
  const confirmedKeys = await deleteNonConfirmedProcessEdges(engId, layer);
  const rows = edges
    .map(normaliseProcessEdgeInsertRow)
    .filter((row): row is typeof processEdgesTable.$inferInsert => row != null)
    .filter((row) => !confirmedKeys.has(processEdgeInsertKey({
      fromStepId: row.fromStepId ?? null,
      toStepId: row.toStepId ?? null,
      label: row.label ?? null,
      pathType: row.pathType ?? "main",
      edgeType: row.edgeType ?? "sequence",
    })));
  if (rows.length > 0) {
    await db.insert(processEdgesTable).values(rows);
  }
  return rows.length;
}

async function rebuildInferredProcessEdges(
  engId: number,
  layer: ProcessGraphLayer,
  stepsInput?: any[],
): Promise<number> {
  const steps = stepsInput ?? decryptMany(
    await db
      .select()
      .from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, layer)))
      .orderBy(asc(processStepsTable.sortOrder)),
    STEP_FIELDS,
  );
  const inferredEdges = buildHeuristicProcessEdges(steps, engId, layer);
  return insertProcessEdgesPreservingConfirmed(engId, layer, inferredEdges);
}

async function replaceProcessEdgesFromDrafts(
  engId: number,
  layer: ProcessGraphLayer,
  drafts: ProcessGraphEdgeDraft[] | undefined,
  sourceStepIdToDbId: Map<string, number>,
): Promise<number> {
  const draftedEdges = draftEdgesToInserts(engId, layer, drafts ?? [], sourceStepIdToDbId);
  if (draftedEdges.length === 0) {
    return rebuildInferredProcessEdges(engId, layer);
  }
  return insertProcessEdgesPreservingConfirmed(engId, layer, draftedEdges);
}

function normaliseProcessEdgeResponse(edge: any) {
  return {
    id: edge.id,
    engagementId: edge.engagementId ?? edge.engagement_id,
    layer: edge.layer,
    fromStepId: edge.fromStepId ?? edge.from_step_id ?? null,
    toStepId: edge.toStepId ?? edge.to_step_id ?? null,
    label: edge.label ?? null,
    condition: edge.condition ?? null,
    pathType: edge.pathType ?? edge.path_type ?? "main",
    edgeType: edge.edgeType ?? edge.edge_type ?? "sequence",
    confidence: edge.confidence ?? null,
    evidenceStatus: edge.evidenceStatus ?? edge.evidence_status ?? null,
    linkedSourceIds: edge.linkedSourceIds ?? edge.linked_source_ids ?? null,
    sourceGatewayId: edge.sourceGatewayId ?? edge.source_gateway_id ?? null,
    sourceLoopId: edge.sourceLoopId ?? edge.source_loop_id ?? null,
    notes: edge.notes ?? null,
    createdAt: edge.createdAt ?? edge.created_at,
    updatedAt: edge.updatedAt ?? edge.updated_at,
  };
}

router.get("/capture/:engId/process-graph", async (req, res): Promise<void> => {
  const engId = parseInt(
    Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId,
    10,
  );

  const layer = normaliseProcessGraphLayer(req.query.layer);

  const rawSteps = await db
    .select()
    .from(processStepsTable)
    .where(
      and(
        eq(processStepsTable.engagementId, engId),
        eq(processStepsTable.layer, layer),
      ),
    )
    .orderBy(asc(processStepsTable.sortOrder));

  const steps = decryptMany(rawSteps, STEP_FIELDS);
  const eligibleNodes = steps.filter(isGraphEligibleStep);
  const excludedNodes = steps.filter((step) => !isGraphEligibleStep(step));

  const savedEdges = await db
    .select()
    .from(processEdgesTable)
    .where(
      and(
        eq(processEdgesTable.engagementId, engId),
        eq(processEdgesTable.layer, layer),
      ),
    )
    .orderBy(asc(processEdgesTable.id));

  const hasSavedEdges = savedEdges.length > 0;
  const edges = (hasSavedEdges ? savedEdges : buildLinearFallbackEdges(eligibleNodes, engId, layer)).map(normaliseProcessEdgeResponse);
  const eligibleIds = new Set(eligibleNodes.map((s) => s.id));
  const outgoing = new Map<number, number>();
  const incoming = new Map<number, number>();
  for (const edge of edges) {
    if (edge.fromStepId != null) outgoing.set(edge.fromStepId, (outgoing.get(edge.fromStepId) ?? 0) + 1);
    if (edge.toStepId != null) incoming.set(edge.toStepId, (incoming.get(edge.toStepId) ?? 0) + 1);
  }

  const orphanNodes = eligibleNodes.filter((n) => !outgoing.get(n.id) && !incoming.get(n.id)).map((n) => n.id);
  const deadEnds = eligibleNodes
    .filter((n) => !outgoing.get(n.id) && classifyStepPath(n) !== "dropoff" && n.stepType !== "end")
    .map((n) => n.id);
  const multiOutgoingWithoutGateway = eligibleNodes
    .filter((n) => {
      const out = outgoing.get(n.id) ?? 0;
      const stepType = String(n.stepType ?? "").toLowerCase();
      const bpmnType = String(n.bpmnElementType ?? "").toLowerCase();
      const isGateway = stepType === "decision" || bpmnType.includes("gateway") || bpmnType.includes("parallel");
      return out > 1 && !isGateway;
    })
    .map((n) => n.id);
  const missingTargets = edges.filter((e) => !eligibleIds.has(e.fromStepId) || !eligibleIds.has(e.toStepId)).map((e) => e.id);

  res.json({
    layer,
    nodes: eligibleNodes,
    edges,
    excludedNodes,
    graphValidation: {
      orphanNodes,
      deadEnds,
      multiOutgoingWithoutGateway,
      missingTargets,
      cyclesWithoutLoopBack: [],
      excludedNodesReferencedByEdges: missingTargets,
      changeObservationsInMainFlow: excludedNodes
        .filter((n) => String(n.objectType ?? "").toLowerCase() === "change_observation")
        .map((n) => n.id),
    },
    generatedFallbackEdges: !hasSavedEdges,
  });
});

router.post("/capture/:engId/process-graph/infer-edges", async (req, res): Promise<void> => {
  const engId = parseInt(
    Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId,
    10,
  );
  const layer = normaliseProcessGraphLayer(req.query.layer);

  try {
    console.info("[capture.process-graph.infer-edges] start", { engId, layer });

    const rawSteps = await db
      .select()
      .from(processStepsTable)
      .where(
        and(
          eq(processStepsTable.engagementId, engId),
          eq(processStepsTable.layer, layer),
        ),
      )
      .orderBy(asc(processStepsTable.sortOrder));

    const steps = decryptMany(rawSteps, STEP_FIELDS);
    const inferredEdges = buildHeuristicProcessEdges(steps, engId, layer);

    console.info("[capture.process-graph.infer-edges] inferred", {
      engId,
      layer,
      stepCount: steps.length,
      inferredEdgeCount: inferredEdges.length,
    });

    await insertProcessEdgesPreservingConfirmed(engId, layer, inferredEdges);

    const savedEdges = await db
      .select()
      .from(processEdgesTable)
      .where(
        and(
          eq(processEdgesTable.engagementId, engId),
          eq(processEdgesTable.layer, layer),
        ),
      )
      .orderBy(asc(processEdgesTable.id));

    console.info("[capture.process-graph.infer-edges] success", {
      engId,
      layer,
      edgesCreated: savedEdges.length,
    });

    res.json({
      ok: true,
      layer,
      nodes: steps.length,
      edgesCreated: savedEdges.length,
      edges: savedEdges,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[capture.process-graph.infer-edges] failed", {
      engId,
      layer,
      message,
      error,
    });
    res.status(500).json({
      error: "Failed to infer process edges",
      engagementId: engId,
      layer,
      message:
        process.env.NODE_ENV === "production"
          ? "Internal server error"
          : message,
    });
  }
});

// ── Step: AI refine ──────────────────────────────────────────────────────────

router.post("/capture/:engId/steps/:stepId/refine", requireAuth, async (req, res): Promise<void> => {
  const stepId = parseInt(Array.isArray(req.params.stepId) ? req.params.stepId[0] : req.params.stepId, 10);
  const { instruction } = req.body as { instruction?: string };

  const rawStep = await db.select().from(processStepsTable).where(eq(processStepsTable.id, stepId));
  if (!rawStep[0]) { res.status(404).json({ error: "Step not found" }); return; }
  const step = decryptFields(rawStep[0], STEP_FIELDS);

  const prompt = `You are an expert BA/Management Consultant. Improve this process step definition.

CURRENT STEP:
Name: ${step.stepName}
Description: ${step.description ?? "N/A"}
Owner Role: ${step.ownerRole ?? "N/A"}
Step Type: ${step.stepType}
System/Tool: ${step.systemTool ?? "N/A"}
Pain Points: ${step.painPoints ?? "N/A"}
Inputs: ${step.inputs ?? "N/A"}
Outputs: ${step.outputs ?? "N/A"}

${instruction ? `CONSULTANT INSTRUCTION: ${instruction}` : "Improve this step to be clearer, more BPMN-aligned, and more professionally described."}

Return valid JSON:
{
  "stepName": "Improved step name (verb-noun, action-oriented, BPMN naming convention)",
  "description": "Clear, professional description of what happens, who does it, and what system is used",
  "ownerRole": "Specific role title",
  "systemTool": "Specific system or tool name",
  "stepType": "task|decision|subprocess|event",
  "stepClass": "manual|automated|semi-automated|review",
  "bpmnElementType": "userTask|serviceTask|businessRuleTask|gatewayExclusive|gatewayParallel|startEvent|endEvent",
  "inputs": "What is required before this step can begin",
  "outputs": "What is produced when this step completes",
  "painPoints": "Any pain points or issues with this step",
  "isBottleneck": false,
  "isRework": false,
  "isValueAdd": true,
  "isAutomationCandidate": false,
  "suggestion": "One sentence explaining the key improvement made"
}`;

  const raw = await generateText(
    "You are a senior BA and management consultant. Improve process steps to be BPMN-compliant and professionally written. Return only valid JSON.",
    prompt,
    4096
  );

  let refined: Record<string, unknown> = {};
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) refined = JSON.parse(jsonMatch[0]);
  } catch {
    req.log.warn("Failed to parse refined step JSON");
  }

  const suggestion = refined.suggestion as string | undefined;
  delete refined.suggestion;

  const [updated] = await db.update(processStepsTable).set(encryptFields({
    stepName: refined.stepName ? String(refined.stepName) : step.stepName,
    description: refined.description ? String(refined.description) : step.description,
    ownerRole: refined.ownerRole ? String(refined.ownerRole) : step.ownerRole,
    systemTool: refined.systemTool ? String(refined.systemTool) : step.systemTool,
    stepType: refined.stepType ? String(refined.stepType) : step.stepType,
    stepClass: refined.stepClass ? String(refined.stepClass) : step.stepClass,
    bpmnElementType: refined.bpmnElementType ? String(refined.bpmnElementType) : step.bpmnElementType,
    inputs: refined.inputs ? String(refined.inputs) : step.inputs,
    outputs: refined.outputs ? String(refined.outputs) : step.outputs,
    painPoints: refined.painPoints ? String(refined.painPoints) : step.painPoints,
    isBottleneck: Boolean(refined.isBottleneck),
    isRework: Boolean(refined.isRework),
    isValueAdd: refined.isValueAdd !== false,
    isAutomationCandidate: Boolean(refined.isAutomationCandidate),
    aiGenerated: true,
  } as any, STEP_FIELDS)).where(eq(processStepsTable.id, stepId)).returning();

  res.json({ step: decryptFields(updated, STEP_FIELDS), suggestion });
});

// ── AI: Screen capture analysis ──────────────────────────────────────────────

router.post("/capture/:engId/analyse-screenshots", requireAuth, express.json({ limit: "50mb" }), async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { screenshots, transcript, sessionId, processContext } = req.body as {
    screenshots: string[];
    transcript?: string;
    sessionId?: number;
    processContext?: string;
  };

  if (!screenshots?.length && !transcript) {
    res.status(400).json({ error: "Screenshots or transcript required" });
    return;
  }

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const rawProcContext = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)).limit(1);
  const procCtx = rawProcContext[0] ? decryptFields(rawProcContext[0], PROC_CONTEXT_FIELDS) : null;

  const procCtxBlock = procCtx ? `
PROCESS CONTEXT (use this to improve accuracy):
- Process name: ${procCtx.processName ?? "Unknown"}
- Case object: ${procCtx.caseObject ?? "Unknown"} (identifier: ${procCtx.caseIdType ?? "not set"})
- Trigger: ${procCtx.processTrigger ?? "Not specified"}
- End state: ${procCtx.endState ?? "Not specified"}
- Teams involved: ${procCtx.teamsInvolved ?? "Not specified"}
- Systems in use: ${procCtx.systemsInUse ?? "Not specified"}
- Known pain points: ${procCtx.knownPainPoints ?? "Not specified"}
- Normal path summary: ${procCtx.normalPathSummary ?? "Not specified"}
- Exception path summary: ${procCtx.exceptionPathSummary ?? "Not specified"}` : "";

  const content: any[] = [
    {
      type: "text",
      text: `You are a Process Intelligence analyst extracting structured evidence from a screen recording.

CANONICAL VOCABULARIES — use these exactly, do not invent values:
- stepType: task | decision | wait | handoff | approval | exception | rework | communication | data_entry | review
- actionType: create | review | search | check | update | approve | reject | send | upload | download | handoff | chase | wait | duplicate_entry | copy_paste | decide | exception_handle
- pathType: normal | exception | rework | decision | wait | handoff
- evidenceStatus: observed | transcript_supported | inferred | mentioned_not_shown
- stepStatus: confirmed | inferred | needs_review

${context ? `ENGAGEMENT CONTEXT:\n- Sector: ${context.sector ?? "N/A"}\n- Process: ${context.targetProcess ?? "N/A"}` : ""}
${procCtxBlock}
${processContext ? `\nRECORDING DESCRIPTION — what the user told us they were recording:\n"${processContext}"` : ""}
${transcript ? `\nAUDIO TRANSCRIPT:\n${transcript}` : ""}

Analyse EVERY screenshot carefully. For each distinct activity you observe, extract a step.

ALSO detect these pain signals and flag them per step:
- duplicate_entry: same data entered in multiple systems
- manual_copy_paste: copying between apps or spreadsheets
- system_switching: jumping between 3+ systems for one task
- chasing: sending reminders or following up
- workaround: using unofficial method (email, spreadsheet)
- missing_information: waiting for info that should be available
- rework: correcting or redoing work

ALSO detect exception clues — phrases or patterns like:
"sometimes", "if this fails", "unless", "then I chase", "only when", "if documents are missing", "if approval is needed"
For these, set pathType to "exception" and evidenceStatus to "mentioned_not_shown".

Return valid JSON (no markdown):
{
  "steps": [
    {
      "stepName": "Verb-noun step name e.g. Review client credit file",
      "description": "Precise description of what is happening",
      "ownerRole": "Role performing this step",
      "teamName": "Team or department",
      "systemTool": "Exact system name visible on screen",
      "actionType": "one of the canonical actionType values",
      "stepType": "one of the canonical stepType values",
      "stepClass": "manual|automated|decision|review",
      "pathType": "one of the canonical pathType values",
      "evidenceStatus": "one of the canonical evidenceStatus values",
      "stepStatus": "confirmed if clearly visible, inferred if deduced",
      "bpmnElementType": "userTask|serviceTask|businessRuleTask|gatewayExclusive|startEvent|endEvent",
      "isBottleneck": false,
      "isRework": false,
      "isValueAdd": true,
      "isAutomationCandidate": false,
      "confidenceScore": 0.0,
      "painPoints": "Observed issues for this step only",
      "inputs": "What is needed to start this step",
      "outputs": "What this step produces",
      "swimlane": "department or role",
      "exceptions": "Any exception path or condition mentioned",
      "handleTimeMinutes": null,
      "frequency": "always|often|sometimes|rarely|exceptional"
    }
  ],
  "processName": "Inferred process name",
  "systemsIdentified": ["List of distinct systems or apps observed"],
  "actorsIdentified": ["Roles or people identified"],
  "painSignals": [
    { "type": "duplicate_entry|manual_copy_paste|system_switching|chasing|workaround|missing_information|rework", "description": "What was observed", "step": "Which step" }
  ],
  "exceptionClues": ["Phrases or patterns suggesting exception paths"],
  "summary": "One paragraph — what was observed, confidence, what is missing",
  "captureGaps": ["What was NOT observed but would be needed for a complete picture"],
  "overallConfidence": "high|medium|low",
  "observedPainPoints": "Overall pain points visible in the recording"
}`
    }
  ];

  const screenshotSample = screenshots.length <= 10
    ? screenshots
    : screenshots.filter((_, i) => i % Math.floor(screenshots.length / 10) === 0).slice(0, 10);

  for (const screenshot of screenshotSample) {
    const base64 = screenshot.replace(/^data:image\/[^;]+;base64,/, "");
    content.push({
      type: "image_url",
      image_url: { url: `data:image/png;base64,${base64}`, detail: "low" }
    });
  }

  const response = await openai.chat.completions.create({
    model: "gpt-4o",
    store: false,
    max_completion_tokens: 8192,
    messages: [{ role: "user", content }],
  });

  const raw = response.choices[0]?.message?.content ?? "";
  let extracted: any = { steps: [], processName: "", summary: "" };
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) extracted = JSON.parse(jsonMatch[0]);
  } catch {
    req.log.warn("Failed to parse screen analysis JSON");
  }

  const existingSteps = await db.select().from(processStepsTable).where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));
  let sortOrder = existingSteps.length;
  const inserted = [];

  for (const step of extracted.steps ?? []) {
    const [s] = await db.insert(processStepsTable).values({
      ...buildStepInsertValues(step, engId, sessionId, sortOrder++, "asis"),
      aiGenerated: true,
      confidenceScore: typeof step.confidenceScore === "number" ? step.confidenceScore : 0.75,
      evidenceStatus: step.evidenceStatus ?? "observed",
      actionType: step.actionType ?? null,
      teamName: step.teamName ?? null,
      pathType: step.pathType ?? "normal",
      stepStatus: step.stepStatus ?? "inferred",
      evidenceSource: "screen_recording",
    } as any).returning();
    inserted.push(decryptFields(s, STEP_FIELDS));
  }

  if (transcript) {
    await db.insert(captureTranscriptsTable).values(encryptFields({
      engagementId: engId,
      captureSessionId: (sessionId && sessionId > 0) ? sessionId : null,
      rawTranscript: transcript,
      processedStepsJson: JSON.stringify(extracted),
    } as any, TRANSCRIPT_FIELDS));
  }

  res.json({
    steps: inserted,
    summary: extracted.summary,
    processName: extracted.processName,
    systemsIdentified: extracted.systemsIdentified ?? [],
    actorsIdentified: extracted.actorsIdentified ?? [],
    painSignals: extracted.painSignals ?? [],
    exceptionClues: extracted.exceptionClues ?? [],
    captureGaps: extracted.captureGaps ?? [],
    overallConfidence: extracted.overallConfidence ?? "medium",
    observedPainPoints: extracted.observedPainPoints ?? "",
    screenshotsAnalysed: screenshotSample.length,
  });
});

// ── AI: Analyse uploaded images (process diagrams, photos, docs) ─────────────

router.post("/capture/:engId/upload-images", requireAuth, express.json({ limit: "50mb" }), async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { images, description, sessionId } = req.body as {
    images: string[];
    description?: string;
    sessionId?: number;
  };

  if (!images?.length) { res.status(400).json({ error: "At least one image required" }); return; }
  if (images.length > 20) { res.status(400).json({ error: "Maximum 20 images per upload" }); return; }

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;

  const content: any[] = [
    {
      type: "text",
      text: `You are a senior Business Analyst analysing images uploaded by a process consultant.

${context ? `ENGAGEMENT CONTEXT: Sector: ${context.sector ?? "N/A"}, Process Area: ${context.targetProcess ?? "N/A"}` : ""}
${description ? `\nUSER CONTEXT: ${description}` : ""}

The images may include:
- Photos of whiteboards with process flows
- Existing process diagrams (BPMN, swim lane, flowchart, value stream maps)
- Screenshots from systems or presentations
- Scanned documents describing procedures
- Organisational charts showing roles
- Sticky-note process maps from workshops

Carefully analyse ALL images and extract ALL process steps you can identify. For each step, fill in as much detail as you can infer from the image(s).

Return ONLY valid JSON (no markdown, no prose):
{
  "steps": [
    {
      "stepName": "Verb-noun step name (BPMN convention, e.g. 'Raise Purchase Order')",
      "description": "What happens in this step",
      "ownerRole": "Role or department performing this step",
      "systemTool": "Any system or tool used (or null)",
      "stepClass": "manual|automated|decision|review",
      "stepType": "task|decision|start|end|subprocess",
      "bpmnElementType": "userTask|serviceTask|businessRuleTask|gatewayExclusive|startEvent|endEvent",
      "isBottleneck": false,
      "isRework": false,
      "isValueAdd": true,
      "isAutomationCandidate": false,
      "painPoints": "Any pain points shown or implied (or null)",
      "inputs": "What is needed to start this step",
      "outputs": "What is produced",
      "swimlane": "Department or role lane this step belongs to"
    }
  ],
  "processName": "Name of the process identified",
  "systemsIdentified": ["Any systems or tools visible in the images"],
  "summary": "2-3 sentence summary of what was found across all images",
  "observedPainPoints": "Key pain points or issues visible in the images",
  "imageTypes": "Description of what types of images were uploaded (e.g. 'whiteboard photo, swimlane diagram')"
}`
    }
  ];

  for (const image of images) {
    const mimeMatch = image.match(/^data:(image\/[^;]+);base64,/);
    const mimeType = mimeMatch?.[1] ?? "image/jpeg";
    const base64 = image.replace(/^data:image\/[^;]+;base64,/, "");
    content.push({
      type: "image_url",
      image_url: { url: `data:${mimeType};base64,${base64}`, detail: "high" }
    });
  }

  const response = await openai.chat.completions.create({
    model: "gpt-4o",
    store: false,
    max_completion_tokens: 8192,
    messages: [{ role: "user", content }],
  });

  const raw = response.choices[0]?.message?.content ?? "";
  let extracted: {
    steps: Record<string, unknown>[];
    processName: string;
    summary: string;
    systemsIdentified?: string[];
    observedPainPoints?: string;
    imageTypes?: string;
  } = { steps: [], processName: "", summary: "" };
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) extracted = JSON.parse(jsonMatch[0]);
  } catch {
    req.log.warn("Failed to parse upload-images analysis JSON");
  }

  const existingSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));
  let sortOrder = existingSteps.length;
  const inserted = [];

  for (const step of extracted.steps ?? []) {
    const [s] = await db.insert(processStepsTable).values({
      ...buildStepInsertValues(step, engId, sessionId, sortOrder++, "asis"),
      aiGenerated: true,
      confidenceScore: 0.80,
    }).returning();
    inserted.push(decryptFields(s, STEP_FIELDS));
  }

  res.json({
    steps: inserted,
    summary: extracted.summary,
    processName: extracted.processName,
    systemsIdentified: extracted.systemsIdentified ?? [],
    observedPainPoints: extracted.observedPainPoints ?? "",
    imageTypes: extracted.imageTypes ?? "",
    imagesAnalysed: images.length,
  });
});

// ── AI: Process transcript from video recording ──────────────────────────────

router.post("/capture/:engId/process-from-transcript", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { transcript, sessionId } = req.body as { transcript: string; sessionId?: number };

  if (!transcript) { res.status(400).json({ error: "Transcript required" }); return; }
  if (transcript.length > 50_000) { res.status(400).json({ error: "Transcript too long. Maximum 50,000 characters." }); return; }

  const [transcriptRecord] = await db.insert(captureTranscriptsTable).values(encryptFields({
    engagementId: engId,
    captureSessionId: sessionId ?? null,
    rawTranscript: transcript,
  } as any, TRANSCRIPT_FIELDS)).returning();

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const contextStr = context ? `Target process: ${context.targetProcess ?? "N/A"}\nSector: ${context.sector ?? "N/A"}\nProblem: ${context.problemStatement ?? "N/A"}` : "";

  const prompt = `You are analysing a video recording transcript of a business process walkthrough. Extract structured process steps with timestamps.

${contextStr ? `CLIENT CONTEXT:\n${contextStr}\n\n` : ""}TRANSCRIPT:
${transcript}

Return valid JSON with this structure:
{
  "steps": [
    {
      "stepName": "Step name (short, action-oriented)",
      "description": "What happens in this step",
      "timestamp": "MM:SS from transcript if available, else null",
      "ownerRole": "Who performs this step",
      "systemTool": "System or tool used",
      "stepClass": "manual|automated|decision|review",
      "stepType": "task|decision|start|end|subprocess",
      "isBottleneck": false,
      "isRework": false,
      "isValueAdd": true,
      "isAutomationCandidate": false,
      "painPoints": "Pain points mentioned",
      "inputs": "What is needed to start",
      "outputs": "What is produced",
      "handleTimeMinutes": null,
      "swimlane": "department or role swimlane",
      "classificationReason": "1-sentence explanation of why this step was classified as this stepClass and stepType (e.g. 'Classified as a manual decision step because the speaker mentions checking conditions before proceeding')"
    }
  ],
  "processName": "Overall process name",
  "summary": "Brief summary of the process captured"
}

Extract ALL steps mentioned. Be thorough. Assign realistic step types. Mark any mentioned pain points or rework. Always populate classificationReason.`;

  const raw = await generateText(
    "You are a process analyst expert. Extract business process steps accurately from transcripts. Return only valid JSON.",
    prompt,
    8192
  );

  let extracted: { steps: Record<string, unknown>[]; processName: string; summary: string } = { steps: [], processName: "", summary: "" };
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) extracted = JSON.parse(jsonMatch[0]);
  } catch {
    req.log.warn("Failed to parse extracted steps JSON");
  }

  await db.update(captureTranscriptsTable).set(encryptFields({ processedStepsJson: JSON.stringify(extracted) } as any, TRANSCRIPT_FIELDS)).where(eq(captureTranscriptsTable.id, transcriptRecord.id));

  const insertedSteps = [];
  const existingSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  let sortOrder = existingSteps.filter(s => s.layer === "asis").length;

  for (const step of extracted.steps ?? []) {
    const [inserted] = await db.insert(processStepsTable).values(buildStepInsertValues(step, engId, sessionId, sortOrder++, "asis")).returning();
    insertedSteps.push(decryptFields(inserted, STEP_FIELDS));
  }

  res.json({ transcript: decryptFields(transcriptRecord, TRANSCRIPT_FIELDS), steps: insertedSteps, summary: extracted.summary, processName: extracted.processName });
});

// ── AI: Generate AS-IS process map ──────────────────────────────────────────

router.post("/capture/:engId/asis-map/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  // Read engagement context
  const rawCtx = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const engCtx = rawCtx[0] ? decryptFields(rawCtx[0], CTX_FIELDS) : null;

  // Read all extraction metas for multi-source awareness
  const metas = await db.select().from(captureExtractionMetaTable)
    .where(eq(captureExtractionMetaTable.engagementId, engId))
    .orderBy(asc(captureExtractionMetaTable.createdAt));

  // Read all current process steps
  const rawSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));
  const steps = decryptMany(rawSteps, STEP_FIELDS);

  if (steps.length === 0) { res.status(400).json({ error: "No AS-IS steps captured yet" }); return; }

  // Fix E: evidence gap warning
  const gapCount = steps.filter((s: any) => s.evidenceGapFlag).length;
  const gapPct = Math.round((gapCount / steps.length) * 100);
  const lowEvidenceWarning = gapPct > 40
    ? `Low evidence quality — ${gapCount} of ${steps.length} steps (${gapPct}%) have evidence gaps. Consider capturing more sources before presenting to client.`
    : null;

  // Summarise extraction meta sources
  const allLaneNames: string[] = [];
  const sourcesSummary: string[] = [];
  for (const m of metas) {
    const sw = (m.swimlanes as any[] | null) ?? [];
    const lanes = sw.map((sl: any) => sl.name ?? sl.id).filter(Boolean) as string[];
    for (const l of lanes) { if (!allLaneNames.includes(l)) allLaneNames.push(l); }
    const gws = (m.gateways as any[] | null) ?? [];
    const lps = (m.loops as any[] | null) ?? [];
    const ees = (m.endEvents as any[] | null) ?? [];
    sourcesSummary.push(
      `Batch "${m.batchId}": "${m.targetProcessName ?? "unknown"}" — swimlanes: [${lanes.join(", ")}], ${gws.length} gateways, ${lps.length} loops, ${ees.length} end events`,
    );
  }

  const ctxStr = engCtx ? [
    `Target process: ${engCtx.targetProcess ?? "N/A"}`,
    `Sector: ${engCtx.sector ?? "N/A"}`,
    `Problem: ${engCtx.problemStatement ?? "N/A"}`,
    engCtx.successCriteria ? `Success criteria: ${engCtx.successCriteria}` : null,
  ].filter(Boolean).join("\n") : "";

  // Per-source step count (for validator source balance audit)
  const batchStepCounts: Record<string, number> = {};
  for (const s of steps as any[]) {
    const bid = (s as any).importBatchId ?? "manual";
    batchStepCounts[bid] = (batchStepCounts[bid] ?? 0) + 1;
  }

  // ── Deterministic Mermaid builder ──────────────────────────────────────────
  // Build the diagram from step metadata rather than asking AI to infer structure.
  // AI is still used as a fallback if the deterministic build produces no connections.

  function buildMermaidDeterministic(stepsData: any[]): string {
    const lines: string[] = ["flowchart LR"];

    const lanes = [...new Set(stepsData.map((s: any) => s.swimlane ?? s.ownerRole ?? "Process"))] as string[];

    const nodeId = (s: any) => `s${s.id}`;
    const sanitiseLabel = (text: string) =>
      (text ?? "Step")
        .replace(/[(){}%#<>]/g, " ")
        .replace(/"/g, "'")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 45);

    for (const lane of lanes) {
      const laneSteps = stepsData.filter((s: any) => (s.swimlane ?? s.ownerRole ?? "Process") === lane);
      if (laneSteps.length === 0) continue;
      const safeSubgraphId = lane.replace(/[^a-zA-Z0-9_]/g, "_");
      lines.push(`  subgraph ${safeSubgraphId}["${lane}"]`);
      for (const s of laneSteps) {
        const id = nodeId(s);
        const label = sanitiseLabel(s.stepName ?? "Step");
        const isDecision = s.stepType === "decision" || s.bpmnElementType === "gatewayExclusive";
        const isParallel = s.isParallelTrack;
        const isStart = s.stepType === "start" || s.bpmnElementType === "startEvent";
        const isEnd = s.stepType === "end" || s.bpmnElementType === "endEvent" || s.terminatesPath;
        if (isDecision) {
          lines.push(`    ${id}{"${label}"}`);
        } else if (isStart || isEnd) {
          lines.push(`    ${id}(["${label}"])`);
        } else if (isParallel) {
          lines.push(`    ${id}[["${label}"]]`);
        } else {
          lines.push(`    ${id}["${label}"]`);
        }
      }
      lines.push("  end");
      lines.push("");
    }

    const mainFlow = stepsData.filter((s: any) => !s.isParallelTrack);
    const parallelSteps = stepsData.filter((s: any) => s.isParallelTrack);
    const branchSteps = mainFlow.filter((s: any) => s.pathLabel);
    const nonBranchMainFlow = mainFlow.filter((s: any) => !s.pathLabel);

    // Precompute which decision steps have explicit branch steps coming from them
    // so we know NOT to add a spurious linear connection from those decisions
    const decisionsWithBranches = new Set<number>();
    for (const branchStep of branchSteps) {
      const parentDecision = mainFlow
        .filter((s: any) =>
          s.sortOrder < branchStep.sortOrder &&
          (s.stepType === "decision" || s.bpmnElementType === "gatewayExclusive")
        )
        .sort((a: any, b: any) => b.sortOrder - a.sortOrder)[0];
      if (parentDecision) decisionsWithBranches.add(parentDecision.id);
    }

    // Connect main sequential flow — skip linear arrow FROM decisions that already
    // have explicit branch arrows (they don't also need an unlabelled linear exit)
    for (let i = 0; i < nonBranchMainFlow.length - 1; i++) {
      const curr = nonBranchMainFlow[i];
      const next = nonBranchMainFlow[i + 1];
      if (curr.terminatesPath) continue;
      const isDecisionNode = curr.stepType === "decision" || curr.bpmnElementType === "gatewayExclusive";
      if (isDecisionNode && decisionsWithBranches.has(curr.id)) continue; // branches handle this
      if (isDecisionNode && !decisionsWithBranches.has(curr.id)) {
        // No explicit branches — label the linear exit with the primary branch label
        const labels = curr.branchLabels as { primary?: string; alternate?: string } | null;
        const primaryLabel = (labels?.primary ?? "").replace(/[(){}%#<>"]/g, " ").trim() || "Yes";
        lines.push(`  ${nodeId(curr)} -->|"${primaryLabel}"| ${nodeId(next)}`);
      } else {
        lines.push(`  ${nodeId(curr)} --> ${nodeId(next)}`);
      }
    }

    // Connect branch steps from their parent decision, then reconnect terminated branches
    // back to the nearest following merge step in the main flow
    for (const branchStep of branchSteps) {
      const precedingDecisions = mainFlow
        .filter((s: any) =>
          s.sortOrder < branchStep.sortOrder &&
          (s.stepType === "decision" || s.bpmnElementType === "gatewayExclusive")
        )
        .sort((a: any, b: any) => b.sortOrder - a.sortOrder);

      const parentDecision = precedingDecisions[0];
      if (parentDecision) {
        const safeLabel = (branchStep.pathLabel ?? "")
          .replace(/[(){}%#<>"]/g, " ")
          .trim();
        lines.push(`  ${nodeId(parentDecision)} -->|"${safeLabel}"| ${nodeId(branchStep)}`);
      } else {
        const prevStep = mainFlow
          .filter((s: any) => s.sortOrder < branchStep.sortOrder)
          .sort((a: any, b: any) => b.sortOrder - a.sortOrder)[0];
        if (prevStep) {
          lines.push(`  ${nodeId(prevStep)} --> ${nodeId(branchStep)}`);
        }
      }

      // If this branch terminates, wire it back to the next non-branch step
      // (the merge / convergence point in the main flow)
      if (branchStep.terminatesPath) {
        const mergeStep = nonBranchMainFlow.find((s: any) => s.sortOrder > branchStep.sortOrder);
        if (mergeStep) {
          lines.push(`  ${nodeId(branchStep)} --> ${nodeId(mergeStep)}`);
        }
      }
    }

    if (parallelSteps.length > 0) {
      lines.push("  %% Parallel tracks (run independently)");
      const firstMainStep = nonBranchMainFlow[0];
      for (const ps of parallelSteps) {
        if (firstMainStep) {
          lines.push(`  ${nodeId(firstMainStep)} -.->|"Parallel / Scheduled"| ${nodeId(ps)}`);
        }
      }
    }

    const bottlenecks = stepsData.filter((s: any) => s.isBottleneck);
    const automationCandidates = stepsData.filter((s: any) => s.isAutomationCandidate);
    if (bottlenecks.length > 0 || automationCandidates.length > 0) {
      lines.push("");
      if (bottlenecks.length > 0) {
        lines.push("  classDef bottleneck fill:#FEF2F2,stroke:#EF4444,stroke-width:2px,color:#991B1B");
        lines.push(`  class ${bottlenecks.map(nodeId).join(",")} bottleneck`);
      }
      if (automationCandidates.length > 0) {
        lines.push("  classDef automate fill:#EFF6FF,stroke:#3B82F6,stroke-width:2px,color:#1D40AE");
        lines.push(`  class ${automationCandidates.map(nodeId).join(",")} automate`);
      }
    }

    return lines.join("\n");
  }

  // Build deterministically first
  let mermaidSyntax = buildMermaidDeterministic(steps);
  const nodeCount = (mermaidSyntax.match(/-->/g) ?? []).length;

  // Fall back to AI only if deterministic build has no connections at all
  if (nodeCount === 0 && steps.length > 1) {
    const stepsText = (steps as any[]).map((s: any, i: number) =>
      `${i + 1}. [${s.swimlane ?? s.ownerRole ?? "Process"}] ${s.stepName}${s.stepType === "decision" ? " (DECISION)" : ""}${s.isParallelTrack ? " (PARALLEL - do not connect sequentially)" : ""}${s.pathLabel ? ` [branch: "${s.pathLabel}"]` : ""}${s.isBottleneck ? " BOTTLENECK" : ""}`
    ).join("\n");

    const raw = await generateText(
      "You are a process mapping expert. Generate valid Mermaid flowchart syntax only. No markdown fences. No explanation.",
      `Generate a Mermaid flowchart LR for this process. Steps marked PARALLEL must use dotted arrows from the first step, not sequential arrows. Steps with [branch: X] must connect from the nearest DECISION step above them with that label on the arrow.\n\nSteps:\n${stepsText}\n\nReturn only Mermaid syntax starting with "flowchart LR".`,
      4096
    );
    mermaidSyntax = sanitizeMermaid(raw);
  }

  // ── End deterministic builder ─────────────────────────────────────────────

  // ── Validator: run before persisting the final process map ───────────────────
  let mapValidationOutcome: object | null = null;
  try {
    const latestMeta = metas[metas.length - 1];
    const metaSwimlanes = ((latestMeta?.swimlanes as any[]) ?? []);
    const laneNameById: Record<string, string> = {};
    for (const sl of metaSwimlanes) laneNameById[sl.name ?? sl.id] = sl.id ?? sl.name;

    const validationSteps = (steps as any[]).map((s: any, i: number) => ({
      id: `s_${(rawSteps[i] as any)?.id ?? i}`,
      lane_id: s.swimlane ?? s.ownerRole ?? "unknown",
      type: s.stepType === "decision" ? "gateway" : (s.stepType ?? "task"),
      name: s.stepName ?? "",
      description: s.description ?? null,
      evidence_status: s.evidenceStatus ?? "inferred",
      evidence_source_ids: [],
      confidence: typeof s.aiConfidence === "number" ? s.aiConfidence : 0.6,
      flags: {
        volume_bottleneck: s.isBottleneck ?? false,
        ownership_bottleneck: s.ownershipBottleneck ?? false,
        automation_candidate: s.isAutomationCandidate ?? false,
        evidence_gap: s.evidenceGapFlag ?? false,
      },
      metrics: { event_count: s.frequencyCount ?? 0 },
      owner_concentration: { top_actor: s.ownerRole ?? "", top_actor_share: 0 },
    }));

    const uniqueLaneNames = [...new Set((steps as any[]).map((s: any) => s.swimlane ?? s.ownerRole).filter(Boolean))];
    const validationSwimlanes = metaSwimlanes.length > 0 ? metaSwimlanes : uniqueLaneNames.map((n, i) => ({ id: `sl_${i}`, name: n }));

    const valPayload: CaptureExtractionPayload = {
      target_process_name: latestMeta?.targetProcessName ?? engCtx?.targetProcess ?? "",
      low_evidence_warning: gapPct > 40,
      scope_summary: typeof latestMeta?.scopeSummary === "string"
        ? JSON.parse(latestMeta.scopeSummary as string).catch?.(() => null) ?? latestMeta.scopeSummary
        : (latestMeta?.scopeSummary as any) ?? null,
      swimlanes: validationSwimlanes,
      steps: validationSteps,
      gateways: ((latestMeta?.gateways as any[]) ?? []),
      loops: ((latestMeta?.loops as any[]) ?? []),
      end_events: ((latestMeta?.endEvents as any[]) ?? []),
      cross_lane_linkages: ((latestMeta?.crossLaneLinkages as any[]) ?? []),
      alias_resolutions: ((latestMeta?.aliasResolutions as any[]) ?? []),
      out_of_scope_events: ((latestMeta?.outOfScopeEvents as any[]) ?? []),
      self_check_notes: latestMeta?.selfCheckNotes ?? null,
    };

    const valOutcome = await validateCaptureExtraction(valPayload, {
      targetProcessName: engCtx?.targetProcess ?? latestMeta?.targetProcessName ?? "",
      sourceFileRowCounts: batchStepCounts,
      discoveryContext: ctxStr,
      skipReferentialChecks: true,
    });

    mapValidationOutcome = valOutcome;
    req.log.info(
      { engId, status: valOutcome.status, blockingIssues: valOutcome.blockingIssues.length, warnings: valOutcome.warnings.length },
      "[Capture Validator] status=" + valOutcome.status + " blockingIssues=" + valOutcome.blockingIssues.length + " warnings=" + valOutcome.warnings.length,
    );

    if (valOutcome.status === "block") {
      res.status(422).json({ validationOutcome: valOutcome, error: valOutcome.summary });
      return;
    }
  } catch (e) {
    req.log.warn({ err: e }, "[Capture Validator] validation error — proceeding without block");
  }

  const existingMap = await db.select().from(processMapsTable)
    .where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "asis")));
  let mapRecord;
  if (existingMap[0]) {
    [mapRecord] = await db.update(processMapsTable)
      .set({ ...encryptFields({ mermaidSyntax, updatedAt: new Date() } as any, MAP_FIELDS), validationOutcome: mapValidationOutcome })
      .where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "asis")))
      .returning();
  } else {
    [mapRecord] = await db.insert(processMapsTable).values({
      ...encryptFields({
        engagementId: engId,
        layer: "asis",
        mermaidSyntax,
        description: `AS-IS Process Map for engagement ${engId}`,
      } as any, MAP_FIELDS),
      validationOutcome: mapValidationOutcome,
    } as any).returning();
  }

  req.log.info({ engId, gapPct }, "AS-IS map generation complete");

  res.json({
    ...decryptFields(mapRecord, MAP_FIELDS),
    lowEvidenceWarning,
  });
});

router.get("/capture/:engId/asis-map", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const rawMap = await db.select().from(processMapsTable).where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "asis")));
  if (!rawMap[0]) { res.json(null); return; }
  res.json({
    ...decryptFields(rawMap[0], MAP_FIELDS),
    validationOutcome: rawMap[0].validationOutcome ?? null,
    reviewedValidationIssueCodes: rawMap[0].reviewedValidationIssueCodes ?? [],
  });
});

router.patch("/capture/:engId/asis-map/reviewed-issues", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { reviewedCodes } = req.body as { reviewedCodes: string[] };
  if (!Array.isArray(reviewedCodes)) { res.status(400).json({ error: "reviewedCodes must be an array" }); return; }
  const [updated] = await db.update(processMapsTable)
    .set({ reviewedValidationIssueCodes: reviewedCodes, updatedAt: new Date() })
    .where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "asis")))
    .returning();
  if (!updated) { res.status(404).json({ error: "Process map not found" }); return; }
  res.json({ ok: true, reviewedValidationIssueCodes: updated.reviewedValidationIssueCodes ?? [] });
});

// ── AS-IS map: client visibility check ────────────────────────────────────────
// Any authenticated engagement member (including portal clients) can call this.
// Uses artefact_type = "asis_map", artefact_id = engId as a synthetic release key.

router.get("/capture/:engId/asis-map/visibility", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [release] = await db.select().from(artefactReleasesTable)
    .where(and(
      eq(artefactReleasesTable.engagementId, engId),
      eq(artefactReleasesTable.artefactType, "asis_map"),
      eq(artefactReleasesTable.artefactId, engId),
    ));
  const clientVisible = release?.visibility === "client" || release?.status === "released";
  res.json({ clientVisible, release: release ?? null });
});

// ── AS-IS map: toggle client release (consultant/admin only) ──────────────────

router.post("/capture/:engId/asis-map/release", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { release: doRelease } = req.body as { release: boolean };
  const [existing] = await db.select().from(artefactReleasesTable)
    .where(and(
      eq(artefactReleasesTable.engagementId, engId),
      eq(artefactReleasesTable.artefactType, "asis_map"),
      eq(artefactReleasesTable.artefactId, engId),
    ));
  const newStatus = doRelease ? "released" : "reviewed";
  const newVisibility = doRelease ? "client" : "internal";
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
        artefactType: "asis_map",
        artefactId: engId,
        status: newStatus,
        visibility: newVisibility,
        requiresReview: false,
        autoReleaseEligible: false,
      })
      .returning();
    record = inserted;
  }
  res.json({ clientVisible: doRelease, release: record });
});

// ── AS-IS map: update mermaid syntax directly (consultant/admin only) ─────────

router.patch("/capture/:engId/asis-map/mermaid", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { mermaidSyntax } = req.body as { mermaidSyntax: string };
  if (typeof mermaidSyntax !== "string" || !mermaidSyntax.trim()) {
    res.status(400).json({ error: "mermaidSyntax is required" }); return;
  }
  const sanitized = mermaidSyntax.replace(/^```(?:mermaid)?\n?/gm, "").replace(/```$/gm, "").trim();
  const [existing] = await db.select({ id: processMapsTable.id })
    .from(processMapsTable)
    .where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "asis")));
  let record;
  if (existing) {
    const [updated] = await db.update(processMapsTable)
      .set({ ...encryptFields({ mermaidSyntax: sanitized, updatedAt: new Date() } as any, MAP_FIELDS) })
      .where(eq(processMapsTable.id, existing.id))
      .returning();
    record = decryptFields(updated, MAP_FIELDS);
  } else {
    const [inserted] = await db.insert(processMapsTable)
      .values(encryptFields({ engagementId: engId, layer: "asis", mermaidSyntax: sanitized } as any, MAP_FIELDS))
      .returning();
    record = decryptFields(inserted, MAP_FIELDS);
  }
  res.json({ mermaidSyntax: (record as any).mermaidSyntax });
});

// ── AS-IS map override: parse a user-supplied process map into platform steps ──
// Accepts plain text, CSV, BPMN XML, Mermaid, or any structured description.
// Calls AI to convert it to the platform's step schema, optionally replaces existing steps.
router.post("/capture/:engId/asis-map/override", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { content, fileName, clearExisting } = req.body as {
    content: string;
    fileName?: string;
    clearExisting?: boolean;
  };

  if (!content || typeof content !== "string" || !content.trim()) {
    res.status(400).json({ error: "content is required" });
    return;
  }

  // Read engagement context for prompt grounding
  const rawCtx = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const engCtx = rawCtx[0] ? decryptFields(rawCtx[0], CTX_FIELDS) : null;
  const ctxStr = engCtx ? [
    engCtx.targetProcess ? `Target process: ${engCtx.targetProcess}` : null,
    engCtx.sector ? `Sector: ${engCtx.sector}` : null,
    engCtx.problemStatement ? `Problem: ${engCtx.problemStatement}` : null,
  ].filter(Boolean).join("\n") : "";

  const systemPrompt = `You are a business process analyst. The user will supply a process map or description in any format (plain text, numbered list, CSV table, BPMN XML, Mermaid flowchart, or a freeform description). Your task is to extract a clean, ordered list of process steps and return them as a JSON object.

${ctxStr ? `Engagement context:\n${ctxStr}\n` : ""}

Output ONLY valid JSON in this exact structure — no explanation, no markdown fences:
{
  "steps": [
    {
      "stepName": "Short, clear step name (max 60 chars)",
      "description": "What happens in this step",
      "ownerRole": "Job role or team responsible",
      "swimlane": "Lane / department grouping (same as ownerRole if not specified)",
      "stepClass": "manual | automated | semi-automated | review | decision",
      "stepType": "task | decision | start | end",
      "systemTool": "System or tool used, or null",
      "isBottleneck": false,
      "isRework": false,
      "isValueAdd": true,
      "isAutomationCandidate": false,
      "painPoints": "Any pain point or issue noted, or null"
    }
  ]
}

Rules:
- Preserve the order of steps as they appear in the input.
- Use stepType "start" for the first step if it is an initiation event, "end" for terminal steps.
- Use stepType "decision" for conditional branches (if/when/check/approve/reject steps).
- Infer swimlane from context — group steps that clearly belong to the same role/team.
- If the input is BPMN XML, extract tasks, gateways (as decision), start/end events.
- If the input is a Mermaid diagram, extract nodes in order, preserving labels.
- Never invent steps not present in the input.
- Minimum 2 steps, maximum 80 steps.`;

  const userPrompt = `Process map input${fileName ? ` (file: ${fileName})` : ""}:\n\n${content.slice(0, 40000)}`;

  let parsedSteps: any[];
  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.1,
      response_format: { type: "json_object" },
    });
    const raw = JSON.parse(response.choices[0]?.message?.content ?? "{}");
    if (!Array.isArray(raw.steps) || raw.steps.length === 0) {
      res.status(422).json({ error: "AI could not extract any steps from the provided content. Please check the format and try again." });
      return;
    }
    parsedSteps = raw.steps;
  } catch (err: any) {
    console.error("[asis-override] AI parse error:", err?.message);
    res.status(500).json({ error: "Failed to parse process map with AI", detail: err?.message });
    return;
  }

  // Optionally clear existing AS-IS steps and map
  if (clearExisting) {
    await db.delete(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));
    await db.delete(processMapsTable)
      .where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "asis")));
  }

  // Determine next sortOrder
  const existingOrders = await db.select({ sortOrder: processStepsTable.sortOrder })
    .from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));
  let sortOrder = existingOrders.length > 0 ? Math.max(...existingOrders.map(r => r.sortOrder ?? 0)) + 1 : 0;

  const overrideBatchId = `override_${Date.now()}`;
  const insertedIds: number[] = [];
  for (const step of parsedSteps) {
    const [inserted] = await db.insert(processStepsTable)
      .values({
        ...buildStepInsertValues(step, engId, null, sortOrder++, "asis"),
        importBatchId: overrideBatchId,
      })
      .returning({ id: processStepsTable.id });
    if (inserted?.id) insertedIds.push(inserted.id);
  }

  // Now regenerate the Mermaid diagram from all current steps
  const allStepsRaw = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));
  const allSteps = decryptMany(allStepsRaw, STEP_FIELDS);

  // Use the deterministic builder that's defined inside the generate handler.
  // Replicate it inline here so we can call it without HTTP round-trip.
  function buildMermaidInline(stepsData: any[]): string {
    const lines: string[] = ["flowchart LR"];
    const nodeId = (s: any) => `s${s.id}`;
    const sanitise = (t: string) => (t ?? "Step").replace(/[(){}%#<>]/g, " ").replace(/"/g, "'").replace(/\s+/g, " ").trim().slice(0, 45);
    const lanes = [...new Set(stepsData.map((s: any) => s.swimlane ?? s.ownerRole ?? "Process"))] as string[];
    for (const lane of lanes) {
      const laneSteps = stepsData.filter((s: any) => (s.swimlane ?? s.ownerRole ?? "Process") === lane);
      if (!laneSteps.length) continue;
      const sid = lane.replace(/[^a-zA-Z0-9_]/g, "_");
      lines.push(`  subgraph ${sid}["${lane}"]`);
      for (const s of laneSteps) {
        const id = nodeId(s); const label = sanitise(s.stepName ?? "Step");
        const isDecision = s.stepType === "decision" || s.bpmnElementType === "gatewayExclusive";
        const isTerminal = s.stepType === "start" || s.stepType === "end" || s.bpmnElementType === "startEvent" || s.bpmnElementType === "endEvent";
        if (isDecision) lines.push(`    ${id}{"${label}"}`);
        else if (isTerminal) lines.push(`    ${id}(["${label}"])`);
        else lines.push(`    ${id}["${label}"]`);
      }
      lines.push("  end\n");
    }
    for (let i = 0; i < stepsData.length - 1; i++) {
      lines.push(`  ${nodeId(stepsData[i])} --> ${nodeId(stepsData[i + 1])}`);
    }
    return lines.join("\n");
  }

  const mermaidSyntax = buildMermaidInline(allSteps as any[]);

  // Upsert the map record
  const [existingMap] = await db.select({ id: processMapsTable.id })
    .from(processMapsTable)
    .where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "asis")));

  let mapRecord: any;
  if (existingMap) {
    const [updated] = await db.update(processMapsTable)
      .set(encryptFields({ mermaidSyntax, updatedAt: new Date() } as any, MAP_FIELDS))
      .where(eq(processMapsTable.id, existingMap.id))
      .returning();
    mapRecord = decryptFields(updated, MAP_FIELDS);
  } else {
    const [inserted] = await db.insert(processMapsTable)
      .values(encryptFields({ engagementId: engId, layer: "asis", mermaidSyntax } as any, MAP_FIELDS))
      .returning();
    mapRecord = decryptFields(inserted, MAP_FIELDS);
  }

  res.json({
    stepsCreated: parsedSteps.length,
    batchId: overrideBatchId,
    mermaidSyntax: (mapRecord as any).mermaidSyntax,
    message: `${parsedSteps.length} steps extracted and added to AS-IS map`,
  });
});

// ── Extraction meta summary: enriched gateways/loops/end_events with DB step IDs ──

router.get("/capture/:engId/extraction-meta-summary", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const metas = await db.select().from(captureExtractionMetaTable)
    .where(eq(captureExtractionMetaTable.engagementId, engId))
    .orderBy(asc(captureExtractionMetaTable.createdAt));

  const rawSteps = await db.select({
    id: processStepsTable.id,
    stepName: processStepsTable.stepName,
    swimlane: processStepsTable.swimlane,
    ownerRole: processStepsTable.ownerRole,
    sortOrder: processStepsTable.sortOrder,
    importBatchId: processStepsTable.importBatchId,
    sourceStepId: processStepsTable.sourceStepId,
    evidenceGapFlag: processStepsTable.evidenceGapFlag,
  }).from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));
  const steps = decryptMany(rawSteps, STEP_FIELDS) as any[];

  // Build AI step ID → DB step ID mapping
  // Primary: sourceStepId column (populated for imports after this fix)
  // Fallback: positional mapping within each batch (for existing data before the fix)
  const directMap: Record<string, number> = {};  // `${batchId}::${aiStepId}` → dbId
  const batchSteps: Record<string, any[]> = {};

  for (const s of steps) {
    const batchId: string = s.importBatchId ?? "";
    if (!batchSteps[batchId]) batchSteps[batchId] = [];
    batchSteps[batchId].push(s);
    if (s.sourceStepId) {
      directMap[`${batchId}::${s.sourceStepId}`] = s.id as number;
    }
  }
  for (const arr of Object.values(batchSteps)) {
    arr.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }
  // Positional fallback for steps without sourceStepId
  for (const [batchId, arr] of Object.entries(batchSteps)) {
    arr.forEach((s, pos) => {
      if (!s.sourceStepId) {
        const key = `${batchId}::s_${pos + 1}`;
        if (!directMap[key]) directMap[key] = s.id as number;
      }
    });
  }

  const resolveId = (batchId: string, aiId: string): number | null =>
    directMap[`${batchId}::${aiId}`] ?? null;

  const resolveStepName = (dbId: number | null): string | null => {
    if (!dbId) return null;
    const s = steps.find(x => x.id === dbId);
    return s?.stepName ?? null;
  };

  const allGateways: any[] = [];
  const allLoops: any[] = [];
  const allEndEvents: any[] = [];

  for (const meta of metas) {
    const bid = meta.batchId;
    for (const gw of (meta.gateways as any[] | null) ?? []) {
      const afterDbId = resolveId(bid, gw.after_step_id ?? "");
      allGateways.push({
        id: gw.id,
        type: gw.type ?? "XOR",
        description: gw.description ?? null,
        batchId: bid,
        afterStepId: gw.after_step_id ?? null,
        afterStepDbId: afterDbId,
        afterStepName: resolveStepName(afterDbId),
        paths: ((gw.paths as any[]) ?? []).map((p: any) => {
          const toDbId = resolveId(bid, p.to_step_id ?? "");
          return { label: p.label ?? "", toStepDbId: toDbId, toStepName: resolveStepName(toDbId) };
        }),
      });
    }
    for (const loop of (meta.loops as any[] | null) ?? []) {
      const fromDbId = resolveId(bid, loop.from_step_id ?? "");
      const backDbId = resolveId(bid, loop.back_to_step_id ?? "");
      allLoops.push({
        id: loop.id,
        batchId: bid,
        fromStepId: loop.from_step_id ?? null,
        backToStepId: loop.back_to_step_id ?? null,
        fromStepDbId: fromDbId,
        backToStepDbId: backDbId,
        fromStepName: resolveStepName(fromDbId),
        backToStepName: resolveStepName(backDbId),
        triggerCondition: loop.trigger_condition ?? null,
        observedFrequency: loop.observed_frequency ?? null,
      });
    }
    for (const ee of (meta.endEvents as any[] | null) ?? []) {
      const afterDbId = resolveId(bid, ee.after_step_id ?? "");
      allEndEvents.push({
        id: ee.id,
        name: ee.name ?? "Process end",
        description: ee.description ?? null,
        batchId: bid,
        afterStepId: ee.after_step_id ?? null,
        afterStepDbId: afterDbId,
        afterStepName: resolveStepName(afterDbId),
      });
    }
  }

  // Fix E: evidence gap warning
  const totalSteps = steps.length;
  const gapSteps = steps.filter((s: any) => s.evidenceGapFlag).length;
  const gapPct = totalSteps > 0 ? Math.round((gapSteps / totalSteps) * 100) : 0;
  const lowEvidenceWarning = gapPct > 40
    ? `${gapSteps} of ${totalSteps} steps (${gapPct}%) have evidence gaps — consider capturing more sources before presenting to client.`
    : null;

  // Step 3: source contribution — steps per batch for the badge
  const perBatchStepCount: Record<string, number> = {};
  for (const s of steps) {
    const bid = (s as any).importBatchId ?? "manual";
    perBatchStepCount[bid] = (perBatchStepCount[bid] ?? 0) + 1;
  }
  const sourceContribution = metas.map(m => ({
    batchId: m.batchId,
    targetProcessName: m.targetProcessName ?? null,
    stepCount: perBatchStepCount[m.batchId] ?? 0,
  }));

  res.json({
    gateways: allGateways,
    loops: allLoops,
    endEvents: allEndEvents,
    lowEvidenceWarning,
    sourceCount: metas.length,
    totalSteps,
    sourceContribution,
  });
});

// ── AI: Generate market research enhanced with capture data ──────────────────

router.post("/capture/:engId/market-research/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const rawSteps = await db.select().from(processStepsTable).where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis"))).orderBy(asc(processStepsTable.sortOrder));
  const steps = decryptMany(rawSteps, STEP_FIELDS);

  const sector = context?.sector ?? "general business";
  const process = context?.targetProcess ?? "business process";
  const problemStatement = context?.problemStatement ?? "";
  const companySize = context?.companySize ?? "";
  const systemsInUse = context?.systemsInUse ?? "";
  const painPoints = steps.filter(s => s.painPoints).map(s => `• ${s.stepName}: ${s.painPoints}`).join("\n");
  const bottlenecks = steps.filter(s => s.isBottleneck).map(s => s.stepName).join(", ");
  const automationCandidates = steps.filter(s => s.isAutomationCandidate).map(s => s.stepName).join(", ");
  const systemsFound = [...new Set(steps.filter(s => s.systemTool).map(s => s.systemTool))].join(", ");

  let webResearchText = "";

  try {
    const searchResponse = await (openai as any).responses.create({
      model: "gpt-4o",
      store: false,
      tools: [{ type: "web_search_preview" }],
      input: `Search for current market research data for: "${process}" process improvement in the "${sector}" sector.
Find:
1. Current industry benchmarks and KPIs for ${process} processes in ${sector}
2. Leading technology vendors and automation solutions for ${process} in ${sector} (2024-2025)
3. Regulatory requirements for ${process} in ${sector}
4. How industry leaders handle ${process}
5. Case studies of successful ${process} improvements in ${sector}
Provide specific, cited, real-world data with numbers where available.`,
    });
    webResearchText = searchResponse.output_text ?? "";
  } catch (err) {
    req.log.warn({ err }, "Web search failed, falling back to training data");
  }

  const prompt = `You are a senior management consultant and market research expert. Generate comprehensive, evidence-based market research for a process improvement engagement.

ENGAGEMENT CONTEXT:
- Sector: ${sector}
- Target Process: ${process}
- Company Size: ${companySize || "Not specified"}
- Problem Statement: ${problemStatement || "Not specified"}
- Systems Currently in Use: ${systemsInUse || systemsFound || "Not specified"}

CAPTURED PROCESS INTELLIGENCE:
- Total process steps mapped: ${steps.length}
- Pain points identified:
${painPoints || "• Not yet captured"}
- Bottlenecks: ${bottlenecks || "None identified yet"}
- Automation candidates: ${automationCandidates || "None identified yet"}
- Systems visible in recordings: ${systemsFound || "Not identified yet"}

${webResearchText ? `LIVE MARKET RESEARCH (from web):\n${webResearchText}` : ""}

Using ALL of the above context, produce highly specific, accurate, and actionable research. Cite real vendors, real regulations, real benchmarks with numbers. Do NOT generate generic content — everything must be specific to "${process}" in "${sector}".

Return valid JSON only:
{
  "sectorBenchmarks": "Specific KPI benchmarks with real numbers: e.g. average cycle time, error rates, cost per transaction, FTE ratios — specific to ${process} in ${sector}",
  "bestPractices": "Top 6-8 proven best practices adopted by leading organisations for ${process}, with specific techniques and approaches",
  "regulatoryContext": "Specific regulations, standards, audit requirements and compliance frameworks applicable to ${process} in ${sector} (e.g. ISO standards, sector-specific regulations)",
  "technologyLandscape": "Named technology vendors and platforms that specifically address ${process} automation in ${sector}, with brief notes on fit and market position",
  "competitorApproaches": "How the top 3-5 organisations/competitors in ${sector} handle ${process} — their approaches, tools and maturity levels",
  "improvementOpportunities": "Specific, prioritised improvement opportunities directly derived from the pain points and process data captured above — tied to actual steps where possible",
  "estimatedImprovementPotential": "Evidence-based estimates for time reduction %, cost reduction %, error rate improvement, and FTE efficiency gains based on comparable implementations"
}`;

  const raw = await generateText(
    "You are a market research and management consulting expert. Use ALL provided context including the web research data. Be highly specific — name real vendors, cite real regulations, provide real benchmark numbers. Never generate generic placeholder content.",
    prompt,
    8192
  );

  let research: Record<string, string | null> = {};
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) research = JSON.parse(jsonMatch[0]);
  } catch {
    research = { sectorBenchmarks: raw, bestPractices: null, regulatoryContext: null, technologyLandscape: null };
  }

  const encryptedResearch = encryptFields(research as any, RESEARCH_FIELDS);
  const existingResearch = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));
  let result;
  if (existingResearch[0]) {
    [result] = await db.update(marketResearchTable).set(encryptedResearch).where(eq(marketResearchTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(marketResearchTable).values({ engagementId: engId, ...encryptedResearch }).returning();
  }
  res.json(decryptFields(result, RESEARCH_FIELDS));
});

// ── AI: Generate procedures from process steps ───────────────────────────────

router.post("/capture/:engId/procedures/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const rawSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));
  const steps = decryptMany(rawSteps, STEP_FIELDS);

  if (steps.length === 0) { res.status(400).json({ error: "No process steps to generate procedures from" }); return; }

  const stepsText = steps.map((s, i) => JSON.stringify({
    num: i + 1, stepName: s.stepName, description: s.description, ownerRole: s.ownerRole, systemTool: s.systemTool, inputs: s.inputs, outputs: s.outputs, painPoints: s.painPoints
  })).join("\n");

  const prompt = `Generate detailed work procedures for each process step.

PROCESS STEPS:
${stepsText}

For each step, create a procedure. Return valid JSON array:
[
  {
    "processStep": "Step name",
    "procedure": "Detailed step-by-step procedure text (numbered list, practical instructions)",
    "role": "Who performs this",
    "tools": "Tools/systems needed",
    "inputs": "What is needed before starting",
    "outputs": "What is produced/delivered"
  }
]

Be practical and specific. Include decision criteria, common errors to avoid, and quality checks.`;

  const raw = await generateText(
    "You are a business process analyst and technical writer creating practical work procedures.",
    prompt,
    8192
  );

  let procedures: Record<string, string>[] = [];
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) procedures = JSON.parse(jsonMatch[0]);
  } catch {
    req.log.warn("Failed to parse procedures JSON");
  }

  await db.delete(captureProceduresTable).where(eq(captureProceduresTable.engagementId, engId));
  const inserted = [];
  for (const p of procedures) {
    const [proc] = await db.insert(captureProceduresTable).values(encryptFields({
      engagementId: engId,
      processStep: p.processStep ?? "Unknown",
      procedure: p.procedure ?? "",
      role: p.role ?? null,
      tools: p.tools ?? null,
      inputs: p.inputs ?? null,
      outputs: p.outputs ?? null,
    } as any, PROC_FIELDS)).returning();
    inserted.push(decryptFields(proc, PROC_FIELDS));
  }

  res.json(inserted);
});

router.get("/capture/:engId/procedures", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const rawProcs = await db.select().from(captureProceduresTable).where(eq(captureProceduresTable.engagementId, engId));
  res.json(decryptMany(rawProcs, PROC_FIELDS));
});

// ── AI: Import event log CSV ─────────────────────────────────────────────────

router.post("/capture/:engId/import-event-log", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { csvText, sessionId, columnHints, sourceSystem } = req.body as {
    csvText: string;
    sessionId?: number;
    sourceSystem?: string;
    columnHints?: { caseId?: string; activity?: string; timestamp?: string; resource?: string };
  };

  if (!csvText?.trim()) { res.status(400).json({ error: "Event log data required" }); return; }

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const contextStr = context ? [
    `Target process: ${context.targetProcess ?? "N/A"}`,
    `Sector: ${context.sector ?? "N/A"}`,
    `Company size: ${context.companySize ?? "N/A"}`,
    `Problem / pain: ${context.problemStatement ?? "N/A"}`,
    `Systems in use: ${context.systemsInUse ?? "N/A"}`,
    context.successCriteria ? `Success criteria: ${context.successCriteria}` : null,
    context.painPoints ? `Known pain points: ${context.painPoints}` : null,
    context.constraints ? `Constraints: ${context.constraints}` : null,
  ].filter(Boolean).join("\n") : "";
  const sourceSystemStr = sourceSystem ? `\nSource system for this data: ${sourceSystem}` : "";

  // Multi-source context: teach the model about existing imports for this engagement
  const existingIntelBlock = await buildExistingIntelBlock(engId, context?.targetProcess);

  const lines = csvText.split("\n").filter(l => l.trim());
  const header = lines[0] ?? "";
  const dataLines = lines.slice(1);
  const MAX_ROWS = 2000;
  const truncated = dataLines.length > MAX_ROWS;
  let sampledLines: string[];
  if (truncated) {
    const step = Math.floor(dataLines.length / MAX_ROWS);
    sampledLines = dataLines.filter((_, i) => i % step === 0).slice(0, MAX_ROWS);
  } else {
    sampledLines = dataLines;
  }
  const csvSample = [header, ...sampledLines].join("\n");
  const rowStats = `Total rows in file: ${dataLines.length.toLocaleString()} | Rows sent for analysis: ${sampledLines.length}${truncated ? " (evenly sampled)" : ""}`;

  req.log.info({ totalRows: dataLines.length, sampledRows: sampledLines.length, sourceSystem: sourceSystem ?? "unknown" }, "Event log import");

  const hintText = columnHints
    ? `Column mapping provided by user: CaseID="${columnHints.caseId ?? "auto-detect"}", Activity="${columnHints.activity ?? "auto-detect"}", Timestamp="${columnHints.timestamp ?? "auto-detect"}", Resource="${columnHints.resource ?? "auto-detect"}"`
    : "Auto-detect column mapping from headers.";

  // Stage 1: AI extracts full AS-IS process model (Phase A–E spec, v2 prompt)
  console.log("[Capture AS-IS] Using prompt v2 — event-log import");
  const prompt = `${CAPTURE_ASIS_SYSTEM_PROMPT_V2}

${contextStr ? `ENGAGEMENT CONTEXT:\n${contextStr}${sourceSystemStr}\n\n` : sourceSystemStr ? `SOURCE SYSTEM: ${sourceSystem}\n\n` : ""}${hintText}
${rowStats}
${existingIntelBlock}
DATA (event log):
${csvSample}

Return ONLY valid JSON — no markdown fences, no prose outside JSON:
${CAPTURE_ASIS_OUTPUT_SHAPE_V2}`;

  const raw = await generateText(
    "You are a senior process analyst producing evidence-linked AS-IS process models for client deliverables. Follow extraction phases A–E exactly. Return only valid JSON.",
    prompt,
    8192
  );

  let extractedRaw: Record<string, unknown> = {};
  let extractedLegacyItems: RawExtractedItem[] = [];
  let extracted: {
    columnsDetected?: Record<string, string | null>;
    stats?: Record<string, unknown>;
    items: RawExtractedItem[];
    processName: string;
    summary: string;
    keyInsights?: unknown;
    warnings?: unknown;
  } = { items: [], processName: "", summary: "" };

  // Normalise keyInsights / warnings to arrays
  const toArray = (v: unknown): string[] => {
    if (Array.isArray(v)) return v.map(String);
    if (typeof v === "string" && v.trim()) return [v];
    return [];
  };

  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      extractedRaw = JSON.parse(jsonMatch[0]);
      extracted = {
        items: [],
        processName: (extractedRaw.processName as string) ?? (extractedRaw.target_process_name as string) ?? "",
        summary: (extractedRaw.summary as string) ?? "",
        keyInsights: extractedRaw.keyInsights,
        warnings: extractedRaw.warnings,
        columnsDetected: extractedRaw.columnsDetected as Record<string, string | null> | undefined,
        stats: extractedRaw.stats as Record<string, unknown> | undefined,
      };
    }
  } catch {
    req.log.warn("Failed to parse event log import JSON");
    res.status(500).json({ error: "Failed to parse AI response" }); return;
  }

  const batchId = `evtlog_${engId}_${Date.now()}`;

  // Parse new Phase A-E structured output → RawExtractedItem[] + ExtractionMeta
  let evtExtractionMeta: ExtractionMeta | undefined;
  let evtGraphEdgeDrafts: ProcessGraphEdgeDraft[] = [];
  let rawItems: RawExtractedItem[];
  if (Array.isArray(extractedRaw.steps) && (extractedRaw.steps as any[]).length > 0) {
    const parsed = parseExtractionOutputToItems(extractedRaw, batchId);
    rawItems = parsed.rawItems;
    evtExtractionMeta = parsed.extractionMeta;
    evtGraphEdgeDrafts = buildGraphEdgeDraftsFromPayload(extractedRaw);
  } else {
    // Fallback: legacy items[] format
    rawItems = ((extractedRaw.items ?? []) as RawExtractedItem[]).map(item => ({
      ...item,
      importBatchId: batchId,
    }));
  }

  if (rawItems.length === 0) {
    const fallback = buildDeterministicMessyCsvExtraction({
      fileName: sourceSystem ?? `event-log-${batchId}.csv`,
      csvText,
      targetProcessName: context?.targetProcess ?? null,
      contextStr,
    });
    if (fallback) {
      extractedRaw = fallback.payload;
      extracted = {
        ...extracted,
        processName: (fallback.payload.target_process_name as string) ?? extracted.processName,
        summary: (fallback.payload.summary as string) ?? extracted.summary,
        warnings: [...toArray(extracted.warnings), ...fallback.warnings],
      };
      const parsed = parseExtractionOutputToItems(fallback.payload, batchId);
      rawItems = parsed.rawItems;
      evtExtractionMeta = parsed.extractionMeta;
      evtGraphEdgeDrafts = buildGraphEdgeDraftsFromPayload(fallback.payload);
    }
  }

  // ── Validator: gate before pipeline ──────────────────────────────────────────
  if (evtExtractionMeta && Array.isArray(extractedRaw.steps)) {
    try {
      const valOutcome = await validateCaptureExtraction(
        extractedRaw as CaptureExtractionPayload,
        {
          targetProcessName: context?.targetProcess ?? extracted.processName ?? "",
          sourceFileRowCounts: { [batchId]: dataLines.length },
          discoveryContext: contextStr,
        },
      );
      req.log.info(
        { engId, batchId, status: valOutcome.status, blockingIssues: valOutcome.blockingIssues.length, warnings: valOutcome.warnings.length },
        "[Capture Validator] event-log import",
      );
      if (valOutcome.status === "block") {
        res.status(422).json({ validationOutcome: valOutcome, error: valOutcome.summary });
        return;
      }
    } catch (e) {
      req.log.warn({ err: e }, "[Capture Validator] validation error — proceeding without block");
    }
  }

  // Stage 2-9: Apply deterministic pipeline to classify all raw items
  const classified = classifyItems(rawItems);

  req.log.info({
    engId,
    batchId,
    rawCount: rawItems.length,
    processStepCount: classified.filter(c => c.objectType === "process_step").length,
    issueSignalCount: classified.filter(c => c.objectType === "issue_signal").length,
    changeCount: classified.filter(c => c.objectType === "change_observation").length,
    labelCount: classified.filter(c => c.objectType === "process_label").length,
    duplicateCount: classified.filter(c => c.duplicateArtefactFlag).length,
  }, "Pipeline classification complete");

  // ── Cross-batch merge: compare against existing steps ──
  const existingRaw = await db
    .select({
      id: processStepsTable.id,
      stepName: processStepsTable.stepName,
      canonicalStepKey: processStepsTable.canonicalStepKey,
      canonicalStepFamily: processStepsTable.canonicalStepFamily,
      frequencyCount: processStepsTable.frequencyCount,
      objectType: processStepsTable.objectType,
      painPoints: processStepsTable.painPoints,
      importBatchId: processStepsTable.importBatchId,
      sortOrder: processStepsTable.sortOrder,
    })
    .from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));

  // Decrypt step names and pain points for comparison
  const existingSteps: ExistingStepSummary[] = existingRaw.map(e => ({
    ...e,
    sortOrder: e.sortOrder ?? 0,
    stepName: (decryptFields(e as any, ["stepName"] as any) as any).stepName ?? e.stepName,
    painPoints: (decryptFields(e as any, ["painPoints"] as any) as any).painPoints ?? e.painPoints,
  }));

  const mergeResult = crossBatchMerge(classified, existingSteps);

  // ── Store preview (no DB inserts yet) ──
  pruneImportPreviews();
  const previewId = `prev_${batchId}`;
  importPreviews.set(previewId, {
    batchId,
    engId,
    sessionId: sessionId ?? null,
    dsId: null,
    newItems: mergeResult.newItems,
    newItemsSortHints: mergeResult.newItemsSortHints,
    matches: mergeResult.matches,
    meta: {
      processName: extracted.processName,
      summary: extracted.summary,
      keyInsights: toArray(extracted.keyInsights),
      warnings: toArray(extracted.warnings),
      columnsDetected: extracted.columnsDetected ?? {},
      stats: extracted.stats ?? {},
      rowStats,
      truncated,
      totalRowsInFile: dataLines.length,
      rowsAnalysed: sampledLines.length,
    },
    extractionMeta: evtExtractionMeta,
    graphEdgeDrafts: evtGraphEdgeDrafts,
    expiresAt: Date.now() + 4 * 60 * 60 * 1000,
  });
  const _evtPreview = importPreviews.get(previewId)!;
  savePreviewToDB(previewId, _evtPreview); // fire-and-forget DB persistence

  req.log.info({ previewId, newItems: mergeResult.newItems.length, matches: mergeResult.matches.length }, "Import preview stored");

  res.json({
    previewId,
    preview: {
      newItemsCount: mergeResult.newItems.length,
      matchesCount: mergeResult.matches.length,
      newItems: mergeResult.newItems.map(s => ({
        stepName: s.stepName,
        objectType: s.objectType,
        pathType: s.pathType,
        canonicalStepKey: s.canonicalStepKey,
      })),
      matches: mergeResult.matches.map(m => ({
        existingId: m.existingId,
        existingName: m.existingName,
        incomingName: m.incoming.stepName,
        matchMethod: m.matchMethod,
        confidence: Math.round(m.confidence * 100),
        updates: m.updates,
      })),
    },
    columnsDetected: extracted.columnsDetected ?? {},
    stats: extracted.stats ?? {},
    summary: extracted.summary,
    keyInsights: toArray(extracted.keyInsights),
    warnings: toArray(extracted.warnings),
    processName: extracted.processName,
    pipeline: {
      batchId,
      totalExtracted: rawItems.length,
      processSteps: classified.filter(c => c.objectType === "process_step").length,
      issueSignals: classified.filter(c => c.objectType === "issue_signal").length,
      changeObservations: classified.filter(c => c.objectType === "change_observation").length,
      processLabels: classified.filter(c => c.objectType === "process_label").length,
      duplicatesFound: classified.filter(c => c.duplicateArtefactFlag).length,
    },
    truncated,
    rowStats,
    totalRowsInFile: dataLines.length,
    rowsAnalysed: sampledLines.length,
  });
});

// ── Apply import preview (event log) ─────────────────────────────────────────
router.post("/capture/:engId/import-event-log/apply", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const {
    previewId,
    excludeStepNames = [],
    forceNewMatchIds = [],
  } = req.body as {
    previewId: string;
    excludeStepNames?: string[];
    forceNewMatchIds?: number[];
  };

  if (!previewId) { res.status(400).json({ error: "previewId required" }); return; }

  let preview = importPreviews.get(previewId) ?? await loadPreviewFromDB(previewId);
  if (!preview) { res.status(404).json({ error: "Preview expired or not found. Please re-import your data." }); return; }
  if (preview.engId !== engId) { res.status(403).json({ error: "Engagement mismatch" }); return; }

  importPreviews.delete(previewId);
  db.delete(captureImportPreviewsTable).where(eq(captureImportPreviewsTable.previewId, previewId)).catch(() => {});

  const excludeSet = new Set(excludeStepNames);
  const forceNewSet = new Set(forceNewMatchIds);

  // Matches to update = only those NOT disputed
  const matchesToUpdate = preview.matches.filter(m => !forceNewSet.has(m.existingId));

  // ── Sequence-aware sort-order computation ────────────────────────────────
  // Build (item, hint) pairs — new items carry inferred float hints; force-new
  // matches are placed near the position of the step they matched.
  const itemsWithHints: Array<{ item: ClassifiedStep; hint: number }> = [];

  preview.newItems.forEach((item, i) => {
    if (!excludeSet.has(item.stepName)) {
      itemsWithHints.push({ item, hint: (preview.newItemsSortHints ?? [])[i] ?? 1e9 + i });
    }
  });

  preview.matches.filter(m => forceNewSet.has(m.existingId)).forEach(m => {
    itemsWithHints.push({ item: m.incoming, hint: m.existingSortOrder + 0.5 });
  });

  // Load all existing steps to merge sequences
  const allExistingSteps = await db
    .select({ id: processStepsTable.id, sortOrder: processStepsTable.sortOrder })
    .from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));

  type SeqEntry = { kind: "existing"; id: number; hint: number } | { kind: "new"; item: ClassifiedStep; hint: number };
  const mergedSeq: SeqEntry[] = [
    ...allExistingSteps.map(e => ({ kind: "existing" as const, id: e.id, hint: e.sortOrder as number })),
    ...itemsWithHints.map(({ item, hint }) => ({ kind: "new" as const, item, hint })),
  ].sort((a, b) => a.hint - b.hint);

  const inserted = [];
  const updated = [];
  const sortOrderUpdates: Array<{ id: number; sortOrder: number }> = [];
  const sourceStepIdToDbId = new Map<string, number>();
  for (const match of matchesToUpdate) {
    if (match.incoming.sourceStepId) sourceStepIdToDbId.set(match.incoming.sourceStepId, match.existingId);
  }

  for (let seqIdx = 0; seqIdx < mergedSeq.length; seqIdx++) {
    const entry = mergedSeq[seqIdx];
    if (entry.kind === "new") {
      const [s] = await db.insert(processStepsTable).values(
        buildClassifiedStepInsert(entry.item, engId, preview.sessionId, seqIdx, "asis", null, preview.batchId)
      ).returning();
      const insertedStep = decryptFields(s, STEP_FIELDS);
      inserted.push(insertedStep);
      if (entry.item.sourceStepId) sourceStepIdToDbId.set(entry.item.sourceStepId, insertedStep.id);
    } else {
      const orig = allExistingSteps.find(e => e.id === entry.id);
      if (orig && orig.sortOrder !== seqIdx) sortOrderUpdates.push({ id: entry.id, sortOrder: seqIdx });
    }
  }

  // Shift existing steps whose position changed
  for (const { id, sortOrder } of sortOrderUpdates) {
    await db.update(processStepsTable).set({ sortOrder }).where(eq(processStepsTable.id, id));
  }

  for (const match of matchesToUpdate) {
    const setClause: Record<string, unknown> = {};
    if (match.updates.frequencyCount != null) setClause.frequencyCount = match.updates.frequencyCount;
    if (match.updates.painPoints != null) {
      setClause.painPoints = encryptFields({ painPoints: match.updates.painPoints }, ["painPoints"] as any).painPoints;
    }
    if (match.updates.anomalyFlags?.length) setClause.anomalyFlags = match.updates.anomalyFlags;
    if (match.updates.objectTypeConfidence != null) setClause.objectTypeConfidence = match.updates.objectTypeConfidence;
    if (match.updates.importBatchId != null) setClause.importBatchId = match.updates.importBatchId;

    if (Object.keys(setClause).length > 0) {
      const [u] = await db.update(processStepsTable)
        .set(setClause as any)
        .where(eq(processStepsTable.id, match.existingId))
        .returning();
      if (u) updated.push(decryptFields(u, STEP_FIELDS));
    }
  }

  // ── Link alternate decision branches (best-effort name match) ──
  const newMergedEntries = mergedSeq.filter((e): e is { kind: "new"; item: ClassifiedStep; hint: number } => e.kind === "new");
  for (let i = 0; i < newMergedEntries.length; i++) {
    const item = newMergedEntries[i].item;
    const targetLabel = item.altBranchTargetLabel;
    if (!targetLabel || !inserted[i]) continue;
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const tNorm = norm(targetLabel);
    let bestId: number | null = null;
    let bestScore = 0;
    for (const s of inserted) {
      if (s.id === inserted[i]?.id) continue;
      const sNorm = norm(s.stepName ?? "");
      // Score: count shared trigrams
      const score = tNorm.length > 3 && sNorm.includes(tNorm.slice(0, 4)) ? 1 : (sNorm === tNorm ? 2 : 0);
      if (score > bestScore) { bestScore = score; bestId = s.id; }
    }
    if (bestId) {
      await db.update(processStepsTable).set({ linkedStepId: bestId } as any).where(eq(processStepsTable.id, inserted[i].id));
    }
  }

  // ── Store Phase A-E extraction metadata ──
  if (preview.extractionMeta) {
    try {
      await db.insert(captureExtractionMetaTable).values({
        engagementId: engId,
        batchId: preview.batchId,
        targetProcessName: preview.extractionMeta.targetProcessName ?? null,
        scopeSummary: preview.extractionMeta.scopeSummary ?? null,
        swimlanes: preview.extractionMeta.swimlanes ?? [],
        gateways: preview.extractionMeta.gateways ?? [],
        loops: preview.extractionMeta.loops ?? [],
        endEvents: preview.extractionMeta.endEvents ?? [],
        crossLaneLinkages: preview.extractionMeta.crossLaneLinkages ?? [],
        aliasResolutions: preview.extractionMeta.aliasResolutions ?? [],
        columnSemantics: preview.extractionMeta.columnSemantics ?? [],
        outOfScopeEvents: preview.extractionMeta.outOfScopeEvents ?? [],
        unplacedEvents: preview.extractionMeta.unplacedEvents ?? [],
        unusedInputs: preview.extractionMeta.unusedInputs ?? [],
        evidenceGaps: preview.extractionMeta.evidenceGaps ?? [],
        captureReadiness: preview.extractionMeta.captureReadiness ?? null,
        selfCheckNotes: preview.extractionMeta.selfCheckNotes ?? null,
      } as any).onConflictDoNothing();
    } catch (e) {
      req.log.warn({ err: e }, "Failed to store extraction meta (non-fatal)");
    }
  }

  let edgesCreated = 0;
  try {
    edgesCreated = await replaceProcessEdgesFromDrafts(engId, "asis", preview.graphEdgeDrafts, sourceStepIdToDbId);
  } catch (e) {
    req.log.warn({ err: e, engId, batchId: preview.batchId }, "Failed to persist process graph edges after import apply");
  }

  req.log.info({ engId, inserted: inserted.length, updated: updated.length, edgesCreated, batchId: preview.batchId }, "Import applied");

  res.json({
    steps: inserted,
    updatedSteps: updated,
    batchId: preview.batchId,
    applied: { inserted: inserted.length, updated: updated.length, edgesCreated },
    ...preview.meta,
  });
});

// ── Import Sessions (Upgrade A — batch-atomic extraction) ─────────────────────

// Helper: build a combined multi-source prompt for batch extraction
// ── CSV column analyser ──────────────────────────────────────────────────────
// Scans each source CSV for categorical columns (low cardinality, meaningful
// header keywords) and produces an explicit branching mandate block that is
// injected into the AI prompt so it cannot miss or collapse distinct branches.
// Keywords that identify columns worth mandating as branch points.
// Deliberately excludes generic "type" (matches call_type, meeting_type, etc.)
// because call/meeting type columns are categorisation, not process decision points.
// activity_type is kept because distinct activity types ARE distinct process steps.
const BRANCH_COLUMN_KEYWORDS = [
  "outcome", "status", "result", "decision", "disposition", "resolution",
  "state", "verdict", "responded", "escalated", "response_type",
  "completeness", "activity_type", "flag", "approved", "declined",
  "accepted", "rejected", "answered",
];
// Minimum fraction that the SMALLEST branch must cover for a column to be
// treated as a mandatory gateway. Prevents forcing gateways for columns where
// one value appears in <15% of rows (e.g. weekly_group vs adhoc_11 in call logs).
const BRANCH_MIN_COVERAGE = 0.15;

function isCategoricalColumn(colName: string, distinctValues: string[], valMap?: Map<string, number>): boolean {
  const lower = colName.toLowerCase();
  if (!BRANCH_COLUMN_KEYWORDS.some(kw => lower.includes(kw))) return false;
  if (distinctValues.length < 2 || distinctValues.length > 12) return false;
  // Apply minimum branch coverage: the smallest value-bucket must account for
  // at least BRANCH_MIN_COVERAGE of rows so we don't mandate gateways for
  // columns where one value appears in only a tiny fraction of records.
  if (valMap && valMap.size >= 2) {
    const total = Array.from(valMap.values()).reduce((a, v) => a + v, 0);
    const minCount = Math.min(...Array.from(valMap.values()));
    if (total > 0 && minCount / total < BRANCH_MIN_COVERAGE) return false;
  }
  return true;
}

function parseCSVRow(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { inQuote = !inQuote; continue; }
    if (ch === "," && !inQuote) { cells.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

interface ColAnalysis {
  colName: string;
  valueCounts: Record<string, number>;
  totalNonEmpty: number;
}

interface SourceAnalysis {
  fileName: string;
  categoricalCols: ColAnalysis[];
}

function analyseCSVBranches(sources: Array<{ fileName: string; csvText: string }>): SourceAnalysis[] {
  return sources.map(src => {
    const lines = src.csvText.split("\n").filter(l => l.trim());
    if (lines.length < 2) return { fileName: src.fileName, categoricalCols: [] };
    const headers = parseCSVRow(lines[0]);
    const colValueCounts: Map<number, Map<string, number>> = new Map();
    for (let ci = 0; ci < headers.length; ci++) colValueCounts.set(ci, new Map());

    for (let li = 1; li < Math.min(lines.length, 5000); li++) {
      const row = parseCSVRow(lines[li]);
      for (let ci = 0; ci < headers.length; ci++) {
        const val = (row[ci] ?? "").trim();
        if (!val) continue;
        const m = colValueCounts.get(ci)!;
        m.set(val, (m.get(val) ?? 0) + 1);
      }
    }

    const categoricalCols: ColAnalysis[] = [];
    for (let ci = 0; ci < headers.length; ci++) {
      const colName = headers[ci]?.trim() ?? "";
      const valMap = colValueCounts.get(ci)!;
      const distinctValues = Array.from(valMap.keys()).sort();
      if (!isCategoricalColumn(colName, distinctValues, valMap)) continue;
      const totalNonEmpty = Array.from(valMap.values()).reduce((a, v) => a + v, 0);
      const valueCounts: Record<string, number> = {};
      for (const [v, c] of valMap) valueCounts[v] = c;
      categoricalCols.push({ colName, valueCounts, totalNonEmpty });
    }
    return { fileName: src.fileName, categoricalCols };
  });
}

function buildBranchMandateBlock(analyses: SourceAnalysis[]): string {
  const lines: string[] = [];
  let totalBranches = 0;
  let totalMandates = 0;
  for (const src of analyses) {
    if (src.categoricalCols.length === 0) continue;
    lines.push(`\nSOURCE: ${src.fileName}`);
    for (const col of src.categoricalCols) {
      const sortedValues = Object.entries(col.valueCounts).sort((a, b) => b[1] - a[1]);
      const totalNonEmpty = col.totalNonEmpty;
      lines.push(`  Column "${col.colName}" — ${sortedValues.length} DISTINCT VALUES detected (${totalNonEmpty} non-empty rows):`);
      for (const [val, count] of sortedValues) {
        const pct = Math.round((count / totalNonEmpty) * 100);
        lines.push(`    • "${val}" → ${count} rows (${pct}%) — REQUIRED branch: path_label="${val}"`);
        totalBranches++;
      }
      lines.push(`  MANDATE: Create one XOR gateway decision step + one branch step per value above (${sortedValues.length} branches). Do NOT group or merge these values.`);
      totalMandates++;
    }
  }
  if (lines.length === 0) return "";
  return `\n━━━ MANDATORY BRANCH ANALYSIS (pre-computed from your source data) ━━━
The following categorical columns were detected. You MUST create a gateway and branch steps for EACH distinct value listed. Do NOT skip any. Do NOT group values together. Each bullet = one path_label on a branch step.
(Expected total branch steps from this analysis: ~${totalBranches} across ${totalMandates} gateways)
${lines.join("\n")}

After processing ALL sources and gateways above, verify your steps[] count is at least ${Math.max(15, totalBranches + totalMandates * 2 + 3)}.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
}

type MessyCsvFallbackResult = {
  payload: Record<string, unknown>;
  warnings: string[];
};

function cleanProcessPhrase(input: string | null | undefined, fallbackFileName: string): string {
  const source = (input?.trim() || fallbackFileName.replace(/\.[^.]+$/, ""))
    .replace(/[_-]+/g, " ")
    .replace(/\b\d{6,}\b/g, " ");
  const words = source
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ""))
    .filter((w) =>
      w.length > 1 &&
      ![
        "actimise", "csv", "tsv", "json", "txt", "messy", "swimlane", "exception",
        "exceptions", "export", "source", "data", "file", "test", "log", "rows",
      ].includes(w)
    );
  if (words.length === 0) return "business case";
  return words.slice(0, 3).join(" ");
}

function titleCasePhrase(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `${w.charAt(0).toUpperCase()}${w.slice(1)}`)
    .join(" ");
}

function findHeaderIndex(headers: string[], patterns: RegExp[]): number {
  return headers.findIndex((h) => patterns.some((p) => p.test(h.toLowerCase())));
}

function countColumnValues(rows: string[][], columnIndex: number): Map<string, number> {
  const counts = new Map<string, number>();
  if (columnIndex < 0) return counts;
  for (const row of rows) {
    const value = (row[columnIndex] ?? "").trim();
    if (!value || /^(n\/a|na|null|none|unknown|tbd|\?)$/i.test(value)) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function sortedCounts(counts: Map<string, number>, limit: number): Array<[string, number]> {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit);
}

function sampleEvidenceIds(fileName: string, rows: string[][], columnIndex: number, value?: string, limit = 8): string[] {
  const ids: string[] = [];
  for (let i = 0; i < rows.length && ids.length < limit; i += 1) {
    if (columnIndex >= 0 && value !== undefined && (rows[i][columnIndex] ?? "").trim() !== value) continue;
    ids.push(`${fileName}:row_${i + 2}`);
  }
  return ids.length > 0 ? ids : [`${fileName}:row_sample`];
}

function outcomeStepName(label: string, processPhrase: string): string {
  const lower = label.toLowerCase();
  if (/\b(missing|incomplete|docs?|document|info|information)\b/.test(lower)) return `Chase missing ${processPhrase} details`;
  if (/\b(reject|rejected|decline|declined|fail|failed|invalid)\b/.test(lower)) return `Reject failed ${processPhrase} case`;
  if (/\b(hold|pending|wait|waiting|blocked|stalled)\b/.test(lower)) return `Wait for ${processPhrase} resolution`;
  if (/\b(escalat|exception|risk|review|manual)\b/.test(lower)) return `Escalate ${processPhrase} exception`;
  if (/\b(no response|dropped|abandon|timeout|unanswered)\b/.test(lower)) return `Close dormant ${processPhrase} case`;
  if (/\b(approve|approved|complete|completed|success|passed|ready|active)\b/.test(lower)) return `Progress approved ${processPhrase} case`;
  if (/\b(open|new|started|submitted)\b/.test(lower)) return `Route open ${processPhrase} case`;
  return `Route ${processPhrase} by outcome`;
}

function activityStepName(label: string, processPhrase: string): string {
  const cleaned = label
    .replace(/[_-]+/g, " ")
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const first = cleaned.split(/\s+/)[0] ?? "";
  const imperative = new Set(["receive", "review", "check", "verify", "validate", "approve", "reject", "send", "request", "chase", "escalate", "update", "create", "complete", "submit", "record", "log", "route", "assign"]);
  if (imperative.has(first)) {
    return titleCasePhrase(cleaned).replace(/^(.)/, (m) => m.toUpperCase()).slice(0, 70);
  }
  if (/\b(kyc|aml|compliance|id|identity)\b/.test(cleaned)) return `Verify ${processPhrase} compliance evidence`;
  if (/\b(email|message|whatsapp|call|contact|reply)\b/.test(cleaned)) return `Send ${processPhrase} communication update`;
  if (/\b(document|form|file|upload)\b/.test(cleaned)) return `Review ${processPhrase} documents`;
  return `Handle ${processPhrase} ${cleaned.split(/\s+/).slice(0, 2).join(" ")}`.trim();
}

function isLikelyExceptionValue(label: string): boolean {
  return /\b(no response|missing|incomplete|reject|rejected|decline|failed|fail|hold|pending|blocked|stalled|exception|escalat|manual|risk|timeout|dropped|unanswered|chase)\b/i.test(label);
}

function buildDeterministicMessyCsvExtraction(opts: {
  fileName: string;
  csvText: string;
  targetProcessName?: string | null;
  contextStr?: string;
}): MessyCsvFallbackResult | null {
  const traceBased = buildTraceBasedMessyCsvExtraction(opts);
  if (traceBased) return traceBased;

  const lines = opts.csvText.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;

  const headers = parseCSVRow(lines[0] ?? "");
  const rows = lines
    .slice(1)
    .map(parseCSVRow)
    .filter((row) => row.some((cell) => String(cell ?? "").trim()));
  if (rows.length === 0) return null;

  const processPhrase = cleanProcessPhrase(opts.targetProcessName, opts.fileName);
  const targetProcessName = opts.targetProcessName?.trim() || titleCasePhrase(processPhrase);

  const activityIdx = findHeaderIndex(headers, [/activity/, /event/, /action/, /task/, /step/, /stage/, /phase/]);
  const statusIdx = findHeaderIndex(headers, [/status/, /state/, /outcome/, /result/, /resolution/, /decision/, /disposition/, /verdict/]);
  const actorIdx = findHeaderIndex(headers, [/owner/, /agent/, /assignee/, /actor/, /user/, /team/, /role/, /advisor/, /consultant/, /performer/]);
  const channelIdx = findHeaderIndex(headers, [/channel/, /source/, /platform/, /system/, /tool/, /app/]);
  const notesIdx = findHeaderIndex(headers, [/note/, /comment/, /description/, /message/, /detail/, /issue/, /exception/, /reason/]);

  const hasComplianceSignal = headers.join(" ").match(/\b(kyc|aml|compliance|risk|identity|id)\b/i) ||
    rows.some((row) => row.join(" ").match(/\b(kyc|aml|compliance|risk|identity|passport|document)\b/i));
  const hasClientSignal = opts.contextStr?.match(/\b(client|customer|guest|student|patient|tenant|applicant)\b/i) ||
    headers.join(" ").match(/\b(client|customer|guest|student|patient|tenant|applicant)\b/i);

  const swimlanes: Array<{ id: string; name: string; description: string | null; actor_type?: string }> = [
    { id: "sl_client", name: hasClientSignal ? "Client / Customer" : "Requester", description: null, actor_type: "customer" },
    { id: "sl_ops", name: "Operations Team", description: null },
  ];
  if (hasComplianceSignal) swimlanes.push({ id: "sl_compliance", name: "Compliance / Review", description: null });

  const topActors = sortedCounts(countColumnValues(rows, actorIdx), 2).map(([actor]) => actor).filter(Boolean);
  if (!hasComplianceSignal && topActors.length > 0) {
    swimlanes[1] = { id: "sl_ops", name: topActors.length === 1 ? `${topActors[0]} / Operations` : "Internal Operations", description: null };
  }

  const systemValues = sortedCounts(countColumnValues(rows, channelIdx), 4).map(([v]) => v);
  const systemsUsed = systemValues.length > 0 ? systemValues : [];
  const steps: any[] = [];
  const gateways: any[] = [];
  const loops: any[] = [];

  const addStep = (step: any) => {
    steps.push({
      description: null,
      action_type: "manual",
      systems_used: systemsUsed,
      evidence_status: "observed",
      evidence_source_ids: sampleEvidenceIds(opts.fileName, rows, -1, undefined, 6),
      confidence: 0.72,
      flags: {
        volume_bottleneck: false,
        ownership_bottleneck: false,
        automation_candidate: false,
        evidence_gap: false,
        manual: true,
      },
      metrics: { event_count: rows.length, median_time_to_complete_mins: null, rework_rate: 0 },
      owner_concentration: { top_actor: topActors[0] ?? "", top_actor_share: topActors.length === 1 ? 1 : 0 },
      gateway_type: null,
      path_label: null,
      is_parallel_track: false,
      terminates_path: false,
      ...step,
      number: steps.length + 1,
    });
  };

  addStep({
    id: "s_1",
    lane_id: "sl_client",
    type: "start",
    name: `Receive ${processPhrase} request`,
    description: `Rows in ${opts.fileName} show ${processPhrase} work entering the process.`,
  });
  addStep({
    id: "s_2",
    lane_id: "sl_ops",
    type: "task",
    name: `Record ${processPhrase} details`,
    description: "Capture the row-level case, owner, channel, and notes fields before routing the work.",
    flags: { volume_bottleneck: rows.length >= 50, ownership_bottleneck: false, automation_candidate: true, evidence_gap: false, manual: true },
  });

  const activityCounts = countColumnValues(rows, activityIdx);
  const activityHeader = headers[activityIdx]?.toLowerCase() ?? "";
  const activityLooksLikeStatus = /status|state|outcome|result|decision|resolution/.test(activityHeader);
  for (const [activity, count] of sortedCounts(activityCounts, 5)) {
    if (activityLooksLikeStatus || count < 2) continue;
    const id = `s_activity_${slugify(activity) || steps.length + 1}`;
    addStep({
      id,
      lane_id: /system|automation|platform/i.test(activity) ? "sl_ops" : "sl_ops",
      type: "task",
      name: activityStepName(activity, processPhrase),
      description: `Observed ${count} row(s) with activity value "${activity}".`,
      evidence_source_ids: sampleEvidenceIds(opts.fileName, rows, activityIdx, activity),
      metrics: { event_count: count, median_time_to_complete_mins: null, rework_rate: 0 },
      flags: { volume_bottleneck: count / rows.length >= 0.25, ownership_bottleneck: false, automation_candidate: count >= 5, evidence_gap: false, manual: true },
    });
  }

  const branchAnalyses = analyseCSVBranches([{ fileName: opts.fileName, csvText: opts.csvText }]);
  let branchCols = branchAnalyses[0]?.categoricalCols ?? [];
  if (branchCols.length === 0 && statusIdx >= 0) {
    const valueCounts = Object.fromEntries(sortedCounts(countColumnValues(rows, statusIdx), 10));
    if (Object.keys(valueCounts).length >= 2) {
      branchCols = [{ colName: headers[statusIdx] ?? "status", valueCounts, totalNonEmpty: Object.values(valueCounts).reduce((a, b) => a + b, 0) }];
    }
  }

  const selectedBranchCols = branchCols.slice(0, 2);
  let previousMainStepId = steps[steps.length - 1]?.id ?? "s_2";
  for (const col of selectedBranchCols) {
    const colSlug = slugify(col.colName) || `outcome_${gateways.length + 1}`;
    const gatewayId = `gw_${colSlug}`;
    addStep({
      id: gatewayId,
      lane_id: "sl_ops",
      type: "gateway",
      name: `Assess ${processPhrase} outcome`,
      description: `Branch by "${col.colName}" values found in ${opts.fileName}.`,
      evidence_source_ids: sampleEvidenceIds(opts.fileName, rows, statusIdx),
      gateway_type: "XOR",
      bpmn_element_type: "gatewayExclusive",
    });

    const paths: Array<{ label: string; to_step_id: string; evidence_source_ids: string[] }> = [];
    for (const [label, count] of Object.entries(col.valueCounts).sort((a, b) => b[1] - a[1]).slice(0, 8)) {
      const branchStepId = `s_${colSlug}_${slugify(label) || paths.length + 1}`;
      const exception = isLikelyExceptionValue(label);
      addStep({
        id: branchStepId,
        lane_id: exception && hasComplianceSignal ? "sl_compliance" : "sl_ops",
        type: "task",
        name: outcomeStepName(label, processPhrase),
        description: `Exception/status path for ${col.colName}="${label}" (${count} row(s)).`,
        evidence_source_ids: sampleEvidenceIds(opts.fileName, rows, headers.indexOf(col.colName), label),
        confidence: 0.76,
        path_label: label,
        terminates_path: exception,
        flags: {
          volume_bottleneck: count / rows.length >= 0.25,
          ownership_bottleneck: false,
          automation_candidate: !exception && count >= 5,
          evidence_gap: false,
          manual: true,
        },
        metrics: { event_count: count, median_time_to_complete_mins: null, rework_rate: exception ? Math.min(1, count / rows.length) : 0 },
      });
      paths.push({ label, to_step_id: branchStepId, evidence_source_ids: sampleEvidenceIds(opts.fileName, rows, headers.indexOf(col.colName), label, 4) });
    }

    gateways.push({
      id: gatewayId,
      type: "XOR",
      description: `Decision branches created from categorical column "${col.colName}".`,
      after_step_id: gatewayId,
      evidence_status: "observed",
      confidence: 0.74,
      paths,
    });
    previousMainStepId = gatewayId;
  }

  const notesCounts = notesIdx >= 0
    ? rows.filter((row) => isLikelyExceptionValue(row[notesIdx] ?? "")).length
    : rows.filter((row) => isLikelyExceptionValue(row.join(" "))).length;
  if (notesCounts > 0) {
    const reworkId = "s_rework_chase";
    addStep({
      id: reworkId,
      lane_id: "sl_ops",
      type: "task",
      name: `Chase delayed ${processPhrase} response`,
      description: `${notesCounts} row(s) contain exception, delay, missing-information, or chase language.`,
      evidence_source_ids: sampleEvidenceIds(opts.fileName, rows, notesIdx >= 0 ? notesIdx : -1, undefined, 8),
      path_label: "Exception / rework",
      flags: { volume_bottleneck: notesCounts / rows.length >= 0.2, ownership_bottleneck: false, automation_candidate: notesCounts >= 5, evidence_gap: false, manual: true },
      metrics: { event_count: notesCounts, median_time_to_complete_mins: null, rework_rate: Math.min(1, notesCounts / rows.length) },
    });
    loops.push({
      id: "loop_rework_1",
      from_step_id: reworkId,
      back_to_step_id: previousMainStepId,
      trigger_condition: "Missing information, no response, rejected outcome, or stalled case requires re-check.",
      observed_frequency: notesCounts / rows.length > 0.3 ? "often" : "sometimes",
      evidence_source_ids: sampleEvidenceIds(opts.fileName, rows, notesIdx >= 0 ? notesIdx : -1, undefined, 6),
    });
  }

  addStep({
    id: "s_end",
    lane_id: "sl_ops",
    type: "end",
    name: `Complete ${processPhrase} outcome`,
    description: "The case leaves the captured AS-IS process once the normal or exception path has been resolved.",
    evidence_status: "inferred",
    evidence_source_ids: ["inferred_no_source"],
    confidence: 0.62,
  });

  return {
    payload: {
      target_process_name: targetProcessName,
      swimlanes,
      steps,
      gateways,
      loops,
      end_events: [{
        id: "ee_complete",
        name: `${titleCasePhrase(processPhrase)} complete`,
        description: null,
        desirable: true,
        after_step_id: "s_end",
        evidence_source_ids: ["inferred_no_source"],
      }],
      dataType: "mixed",
      summary: `Deterministic fallback extracted a draft AS-IS model from ${rows.length} messy row(s), preserving status/outcome branches and exception/rework signals for consultant review.`,
      scope_summary: {
        in_scope: [`Rows that describe ${processPhrase} intake, routing, status, outcomes, exceptions, and completion.`],
        out_of_scope: ["Rows with unrelated notes or empty operational content should be reviewed manually."],
        scope_confidence: opts.targetProcessName ? "medium" : "low",
      },
      alias_resolutions: topActors.length > 0 ? topActors.map((actor) => ({
        canonical: actor,
        surface_forms: [actor],
        merge_rule: "Single actor value observed in messy CSV fallback.",
        confidence: 0.7,
      })) : [],
      column_semantics: headers.map((column) => ({
        source_file: opts.fileName,
        column,
        inferred_meaning: column,
        content_type: /status|outcome|result|decision|resolution/i.test(column) ? "status" : /note|message|description|comment/i.test(column) ? "free_text" : "data",
        used_in_extraction: true,
      })),
      out_of_scope_events: [],
      unplaced_events: [],
      unused_inputs: [],
      evidence_gaps: [{
        where: opts.fileName,
        gap_description: "AI extractor returned no direct steps, so a deterministic fallback produced a conservative draft.",
        remediation: "Consultant should review branch labels, swimlanes, and any inferred completion step before client release.",
      }],
      capture_readiness: { score_0_100: selectedBranchCols.length > 0 ? 65 : 50, reasons: ["Messy CSV parsed with deterministic fallback", `${rows.length} source rows available`] },
      low_evidence_warning: true,
      self_check_notes: "Deterministic fallback emitted steps, branch labels, exception/rework loop metadata, and source row references because the model returned no usable steps.",
    },
    warnings: [
      "AI returned no direct process steps; deterministic messy-CSV fallback created a conservative draft for consultant review.",
      selectedBranchCols.length > 0
        ? `Detected ${selectedBranchCols.length} categorical branch column(s): ${selectedBranchCols.map((c) => c.colName).join(", ")}.`
        : "No strong categorical branch column detected; fallback used generic intake/review/completion steps.",
    ],
  };
}

// ── Branch skeleton generator ─────────────────────────────────────────────────
// Produces a pre-structured JSON skeleton with ALL branch step IDs pre-filled
// so the AI cannot skip any mandatory branch. It only needs to fill in
// step names, swimlanes, descriptions, and confidence scores.

interface SkeletonGateway {
  id: string;
  type: "XOR";
  colName: string;
  sourceName: string;
  paths: Array<{ label: string; to_step_id: string; rowCount: number; pct: number }>;
}

interface SkeletonStep {
  id: string;
  type: string;
  gateway_type?: string;
  path_label?: string;
  sort_order: number;
  name_hint: string;
  terminates_path?: boolean;
}

function slugify(val: string): string {
  return val.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
}

function generateBranchSkeleton(analyses: SourceAnalysis[]): {
  skeletonSteps: SkeletonStep[];
  skeletonGateways: SkeletonGateway[];
  skeletonJson: string;
} {
  const skeletonSteps: SkeletonStep[] = [];
  const skeletonGateways: SkeletonGateway[] = [];

  // Fixed preamble steps (start + main intake task)
  skeletonSteps.push({ id: "s_start", type: "start", sort_order: 1, name_hint: "FILL_IN: imperative phrase for how the process begins (e.g. 'Submit deal assessment via WhatsApp')" });
  skeletonSteps.push({ id: "s_main_1", type: "task", sort_order: 2, name_hint: "FILL_IN: first main-flow activity done by the coaching team (e.g. 'Review incoming submission')" });

  let gwOrder = 10;
  let branchOrder = 100;

  for (const src of analyses) {
    for (const col of src.categoricalCols) {
      const colSlug = slugify(col.colName);
      const gwId = `gw_${colSlug}`;
      const sortedValues = Object.entries(col.valueCounts).sort((a, b) => b[1] - a[1]);
      const totalNonEmpty = col.totalNonEmpty;

      skeletonSteps.push({
        id: gwId,
        type: "gateway",
        gateway_type: "XOR",
        sort_order: gwOrder,
        name_hint: `FILL_IN: imperative decision step that determines the '${col.colName}' value (e.g. 'Assess ${col.colName} of incoming request')`,
      });

      const gwEntry: SkeletonGateway = {
        id: gwId,
        type: "XOR",
        colName: col.colName,
        sourceName: src.fileName,
        paths: [],
      };

      for (const [val, count] of sortedValues) {
        const valSlug = slugify(val);
        const stepId = `branch_${colSlug}_${valSlug}`;
        const pct = Math.round((count / totalNonEmpty) * 100);
        const isTerminal = count / totalNonEmpty < 0.05 || val.toLowerCase().includes("no") || val.toLowerCase().includes("drop") || val.toLowerCase().includes("unclear");

        skeletonSteps.push({
          id: stepId,
          type: "task",
          path_label: val,
          sort_order: branchOrder++,
          name_hint: `FILL_IN: imperative phrase for what happens when ${col.colName}='${val}' (${count} rows, ${pct}%)`,
          terminates_path: isTerminal,
        });

        gwEntry.paths.push({ label: val, to_step_id: stepId, rowCount: count, pct });
      }

      skeletonGateways.push(gwEntry);
      gwOrder += 10;
    }
  }

  // Build minimal JSON skeleton for the AI to complete
  const stepObjs = skeletonSteps.map(s => ({
    id: s.id,
    type: s.type,
    ...(s.gateway_type ? { gateway_type: s.gateway_type } : {}),
    ...(s.path_label !== undefined ? { path_label: s.path_label } : {}),
    sort_order: s.sort_order,
    name: s.name_hint,
    swimlane: "FILL_IN: sl_X",
    description: "FILL_IN: one sentence explaining this step",
    confidence: 0.9,
    evidence_status: "observed",
    ...(s.terminates_path !== undefined ? { terminates_path: s.terminates_path } : {}),
  }));

  const gwObjs = skeletonGateways.map(g => ({
    id: g.id,
    type: g.type,
    after_step_id: "FILL_IN: the step id immediately before this gateway in the main flow",
    source_column: g.colName,
    source_file: g.sourceName,
    paths: g.paths.map(p => ({ label: p.label, to_step_id: p.to_step_id })),
  }));

  const skeletonJson = JSON.stringify({ steps: stepObjs, gateways: gwObjs }, null, 2);
  return { skeletonSteps, skeletonGateways, skeletonJson };
}

// ─────────────────────────────────────────────────────────────────────────────

function buildBatchPrompt(opts: {
  systemPromptPrefix: string;
  contextStr: string;
  sources: Array<{ fileName: string; csvText: string; rowCount: number }>;
  previousSources?: Array<{ fileName: string; rowCount: number | null; content: string; truncated: boolean }>;
  canonicalModel?: Record<string, unknown>;
  extractionMode: "initial" | "refinement";
  targetProcessName?: string | null;
  sectorName?: string | null;
  problemStatement?: string | null;
  systemsInUse?: string | null;
}): string {
  const { systemPromptPrefix, contextStr, sources, previousSources, canonicalModel, extractionMode, targetProcessName, sectorName, problemStatement, systemsInUse } = opts;

  const MAX_ROWS_PER_SOURCE = 2000;
  const sampledSources = sources.map(s => {
    const lines = s.csvText.split("\n").filter(l => l.trim());
    const header = lines[0] ?? "";
    const dataLines = lines.slice(1);
    const truncated = dataLines.length > MAX_ROWS_PER_SOURCE;
    const sampled = truncated
      ? dataLines.filter((_, i) => i % Math.floor(dataLines.length / MAX_ROWS_PER_SOURCE) === 0).slice(0, MAX_ROWS_PER_SOURCE)
      : dataLines;
    return { ...s, content: [header, ...sampled].join("\n"), sampledRows: sampled.length, truncated };
  });

  const totalRows = sources.reduce((a, s) => a + s.rowCount, 0);

  // Pre-analyse columns for explicit branch mandates
  // NOTE: Skeleton injection is disabled — it conflicts with the output shape template
  // and causes the model to return empty steps[]. Branch mandate text is sufficient.
  const branchAnalyses = analyseCSVBranches(sources);
  const branchMandateBlock = buildBranchMandateBlock(branchAnalyses);
  const hasSkeleton = false; // skeleton disabled — branch mandate alone is sufficient

  const sourcesBlock = sampledSources
    .map(s => `=== SOURCE: ${s.fileName} (${s.rowCount.toLocaleString()} rows${s.truncated ? `, sampled to ${s.sampledRows}` : ""}) ===\n${s.content}`)
    .join("\n\n");

  let refinementBlock = "";
  if (extractionMode === "refinement" && canonicalModel) {
    const prevSourcesBlock = previousSources && previousSources.length > 0
      ? previousSources.map(ps =>
          `=== PREVIOUS SOURCE: ${ps.fileName} (${ps.rowCount ?? "?"} rows)${ps.truncated ? " [BUDGET-TRUNCATED — SUMMARY ONLY]" : ""} ===\n${ps.content}`
        ).join("\n\n")
      : "(No previous sources available for this engagement.)";

    refinementBlock = `
PREVIOUS CANONICAL MODEL (preserve step/lane IDs):
${JSON.stringify(canonicalModel, null, 2)}

PREVIOUSLY-ANALYSED SOURCES:
${prevSourcesBlock}

NEW SOURCES (full content):
`;
  }

  const anchorBlock = `ENGAGEMENT CONTEXT — anchor every decision to these values. Do not contradict them.
Target process name: ${targetProcessName?.trim() || "Not yet defined — infer the most specific name you can from the source data and set it as target_process_name (e.g. \"Deal assessment and onboarding\" not just \"Process\")"}
Sector: ${sectorName?.trim() || "Not provided — infer from the data if possible"}
Problem statement: ${problemStatement?.trim() || "Not provided"}
Systems in use: ${systemsInUse?.trim() || "Not provided"}
IMPORTANT: The target_process_name field in your JSON output MUST be populated. If an engagement context value is given above, use it verbatim. If not, infer the most specific descriptive name from the source data.`;

  // When we have a skeleton, replace the generic output shape with a targeted
  // "complete this skeleton" instruction which forces all branches into the output.
  const skeletonBlock = hasSkeleton ? `

━━━ PRE-GENERATED STEP SKELETON — COMPLETE THIS EXACTLY ━━━
The following JSON skeleton has been generated from your source data column analysis.
You MUST complete it by replacing every "FILL_IN: ..." placeholder with a real value.
Rules:
  1. Keep ALL step IDs and path_labels exactly as shown — do not change or remove any.
  2. Replace every "FILL_IN: ..." name with a proper imperative verb-object phrase (3–6 words).
  3. Replace every "FILL_IN: sl_X" swimlane with the correct swimlane ID from swimlanes[].
  4. Fill in after_step_id for each gateway entry (which step immediately precedes the gateway).
  5. You MAY add extra steps/swimlanes to the skeleton but MUST NOT remove any pre-defined steps.
  6. Wrap the completed skeleton in the full CAPTURE_ASIS_OUTPUT_SHAPE_V2 JSON structure below.

SKELETON TO COMPLETE:
${skeletonJson}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━` : "";

  const outputInstruction = `Return ONLY valid JSON — no markdown fences, no prose outside JSON:
${CAPTURE_ASIS_OUTPUT_SHAPE_V2.replace('"rowCount": 0', `"rowCount": ${totalRows}`)}`;

  return `${anchorBlock}

${systemPromptPrefix}
${branchMandateBlock}

${contextStr ? `ENGAGEMENT CONTEXT (full):\n${contextStr}\n` : ""}
BATCH IMPORT — ${sources.length} SOURCE${sources.length !== 1 ? "S" : ""}, ${totalRows.toLocaleString()} TOTAL ROWS:
${refinementBlock}${sourcesBlock}

TOTAL: ${sources.length} source${sources.length !== 1 ? "s" : ""} · ${totalRows.toLocaleString()} rows combined.
${skeletonBlock}

${outputInstruction}`;
}

// GET /capture/:engId/import-sessions/active — return the active collecting session (if any)
router.get("/capture/:engId/import-sessions/active", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const sessions = await db.select().from(captureImportSessionsTable)
    .where(and(
      eq(captureImportSessionsTable.engagementId, engId),
      eq(captureImportSessionsTable.status, "collecting"),
    ))
    .orderBy(desc(captureImportSessionsTable.createdAt))
    .limit(1);
  if (!sessions.length) { res.json(null); return; }
  const session = sessions[0];
  const sourceIds = Array.isArray(session.sourceIds) ? (session.sourceIds as number[]) : [];
  let sources: any[] = [];
  if (sourceIds.length > 0) {
    const rawSources = await db.select().from(captureDataSourcesTable)
      .where(inArray(captureDataSourcesTable.id, sourceIds));
    sources = rawSources.map(s => decryptFields(s, DS_FIELDS));
  }
  res.json({ ...session, sources });
});

// POST /capture/:engId/import-sessions — create a new collecting session
router.post("/capture/:engId/import-sessions", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const userId = (req as any).user?.id ?? null;

  // If one already exists, return it
  const existing = await db.select().from(captureImportSessionsTable)
    .where(and(
      eq(captureImportSessionsTable.engagementId, engId),
      eq(captureImportSessionsTable.status, "collecting"),
    ))
    .orderBy(desc(captureImportSessionsTable.createdAt))
    .limit(1);
  if (existing.length) { res.json(existing[0]); return; }

  const [session] = await db.insert(captureImportSessionsTable).values({
    engagementId: engId,
    createdBy: userId,
    status: "collecting",
    sourceIds: [],
  }).returning();
  res.status(201).json(session);
});

// POST /capture/:engId/import-sessions/:sessionId/complete — batch-atomic extraction
router.post("/capture/:engId/import-sessions/:sessionId/complete", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const sessionId = parseInt(Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId, 10);
  const userId = (req as any).user?.userId ?? (req as any).user?.id ?? 0;

  if (!checkAiRateLimit(engId, userId, (req as any).user?.role)) {
    res.status(429).json({ error: "AI rate limit exceeded. Please wait before trying again." }); return;
  }

  // Load session
  const [session] = await db.select().from(captureImportSessionsTable)
    .where(and(eq(captureImportSessionsTable.id, sessionId), eq(captureImportSessionsTable.engagementId, engId)));
  if (!session) { res.status(404).json({ error: "Import session not found" }); return; }
  if (session.status !== "collecting") {
    res.status(409).json({ error: `Session is ${session.status} — only collecting sessions can be completed` });
    return;
  }

  const sourceIds = Array.isArray(session.sourceIds) ? (session.sourceIds as number[]) : [];
  if (sourceIds.length === 0) {
    res.status(400).json({ error: "No sources in this import session" });
    return;
  }

  // Transition to extracting
  await db.update(captureImportSessionsTable)
    .set({ status: "extracting" })
    .where(eq(captureImportSessionsTable.id, sessionId));

  try {
    // Load engagement context
    const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
    const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
    const contextStr = context ? [
      `Target process: ${context.targetProcess ?? "N/A"}`,
      `Sector: ${context.sector ?? "N/A"}`,
      `Company size: ${context.companySize ?? "N/A"}`,
      `Problem / pain: ${context.problemStatement ?? "N/A"}`,
      `Systems in use: ${context.systemsInUse ?? "N/A"}`,
      context.successCriteria ? `Success criteria: ${context.successCriteria}` : null,
      context.painPoints ? `Known pain points: ${context.painPoints}` : null,
      context.constraints ? `Constraints: ${context.constraints}` : null,
    ].filter(Boolean).join("\n") : "";

    // Load source records and decrypt content — skip sources marked as excluded
    const rawSources = await db.select().from(captureDataSourcesTable)
      .where(inArray(captureDataSourcesTable.id, sourceIds));

    // Partition by processRole
    const excludedSources = rawSources.filter(s => s.processRole === "excluded");
    const primarySources = rawSources.filter(s => s.processRole !== "excluded");
    if (excludedSources.length > 0) {
      console.log(`[batch-import] Skipping ${excludedSources.length} excluded source(s): ${excludedSources.map(s => s.fileName).join(", ")}`);
    }
    // Sources with a custom processRole (not "primary" and not "excluded") are included in the
    // primary extraction with a note so the AI can contextualise their scope.
    const alternateSources = primarySources.filter(s => s.processRole !== "primary");
    if (alternateSources.length > 0) {
      console.log(`[batch-import] Sources with custom roles (included in extraction with label): ${alternateSources.map(s => `${s.fileName}→${s.processRole}`).join(", ")}`);
    }

    const sourcesWithContent: Array<{ id: number; fileName: string; csvText: string; rowCount: number; headerLine: string; sampleRows: string; processRole: string }> = [];
    for (const s of primarySources) {
      if (!s.contentEncrypted) continue; // source stored without content (legacy)
      const csvText = decrypt(s.contentEncrypted);
      if (!csvText) continue;
      const csvLines = csvText.split("\n").filter((l: string) => l.trim());
      const headerLine = csvLines[0] ?? s.fileName;
      const sampleRows = csvLines.slice(1, 6).join("\n") || `(${s.rowCount ?? 0} rows — no sample extracted)`;
      sourcesWithContent.push({ id: s.id, fileName: s.fileName, csvText, rowCount: s.rowCount ?? 0, headerLine, sampleRows, processRole: s.processRole ?? "primary" });
    }

    if (sourcesWithContent.length === 0) {
      await db.update(captureImportSessionsTable)
        .set({ status: "failed" })
        .where(eq(captureImportSessionsTable.id, sessionId));
      res.status(422).json({ error: "No readable source content found in this session" });
      return;
    }

    // Determine extraction mode
    const existingStepsCount = await db
      .select({ id: processStepsTable.id })
      .from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));
    const extractionMode: "initial" | "refinement" = existingStepsCount.length > 0 ? "refinement" : "initial";

    // Load previous sources for refinement
    let previousSources: Array<{ fileName: string; rowCount: number | null; content: string; truncated: boolean }> = [];
    let canonicalModel: Record<string, unknown> | undefined;
    let totalRefeedTokens = 0;

    if (extractionMode === "refinement") {
      const memResult = await loadReusableSources(engId, {
        excludeIds: sourceIds,
        maxTokens: parseInt(process.env.MAX_REFEED_TOKENS ?? "40000", 10),
      });
      previousSources = memResult.sources;
      totalRefeedTokens = memResult.totalTokensUsed;

      // Build canonical model from existing steps
      const existingStepsRaw = await db.select().from(processStepsTable)
        .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));
      const decryptedSteps = existingStepsRaw.map(s => decryptFields(s, ["stepName", "painPoints", "ownerRole", "swimlane"] as any));
      canonicalModel = { steps: decryptedSteps };

      // Also include extraction meta (swimlanes, gateways, etc.)
      const latestMeta = await db.select().from(captureExtractionMetaTable)
        .where(eq(captureExtractionMetaTable.engagementId, engId))
        .orderBy(desc(captureExtractionMetaTable.createdAt))
        .limit(1);
      if (latestMeta[0]) {
        canonicalModel = { ...canonicalModel, ...latestMeta[0] };
      }
    }

    // Build system prompt (with refinement preamble if needed)
    const systemPromptPrefix = extractionMode === "refinement"
      ? `${REFINEMENT_PREAMBLE}${CAPTURE_ASIS_SYSTEM_PROMPT_V2}`
      : CAPTURE_ASIS_SYSTEM_PROMPT_V2;

    const totalRows = sourcesWithContent.reduce((a, s) => a + s.rowCount, 0);
    const modelUsed = process.env.AI_MODEL_PRIMARY ?? "claude-sonnet-4-5-20250929";
    const sourceResults: SourceExtractionResult[] = [];
    const successfulPayloads: Record<string, unknown>[] = [];
    const successfulRawItems: RawExtractedItem[] = [];
    const extractionMetas: ExtractionMeta[] = [];
    const graphEdgeDrafts: ProcessGraphEdgeDraft[] = [];

    for (const source of sourcesWithContent) {
      const sourceSummary = buildCsvIntelligenceSummary(source.fileName, source.csvText);
      const sourceBranchMandateBlock = buildBranchMandateBlock(
        analyseCSVBranches([{ fileName: source.fileName, csvText: source.csvText }]),
      );
      let sourceWarnings = [...sourceSummary.warnings];
      const sourcePrompt = `${contextStr ? `ENGAGEMENT CONTEXT:\n${contextStr}\n\n` : ""}${systemPromptPrefix}
${sourceBranchMandateBlock}

SOURCE-SPECIFIC EXTRACTION
Process this one file independently. Do not fail other sources if this file has issues.

${sourceSummary.promptContent}

Rules:
- Return ONLY valid JSON. No markdown fences, no prose.
- Distinguish object_type values: process_step, evidence_fragment, issue_signal, change_observation, stakeholder_note, metric, system_reference.
- Do NOT turn every row/event into a process step. Convert repeated activity/event rows into a smaller set of business activities with frequency and timing evidence.
- For messy spreadsheets with no activity column, infer the workflow from status/outcome/notes/free-text patterns and still emit a conservative draft process.
- Preserve exception paths by setting path_label on branch steps, gateway_type="XOR" on decision steps, and terminates_path=true where a case drops, stalls, rejects, or routes to manual exception handling.
- For event logs, activity rows support/measure process steps; do not create hundreds of process nodes.
- Use wait_time_minutes for waiting/delay/dormancy; use handle_time_minutes only for active work.
- Preserve source evidence by referencing source file name and row/activity summaries in descriptions or evidence fields.

Expected JSON shape:
${CAPTURE_ASIS_OUTPUT_SHAPE_V2.replace('"rowCount": 0', `"rowCount": ${source.rowCount}`)}`;

      const baseResult = {
        dataSourceId: source.id,
        sourceId: source.id,
        fileName: source.fileName,
        sourceName: source.fileName,
        rowsRead: source.rowCount,
        rowsAnalysed: sourceSummary.rowsAnalysed,
      };

      try {
        const raw = await generateText(
          "You are a senior process analyst. Return only strict JSON for the requested extraction. No markdown, no commentary, no preamble.",
          sourcePrompt,
          source.rowCount > 150 ? 9000 : 5000,
        );

        req.log.info({
          engId,
          importSessionId: sessionId,
          dataSourceId: source.id,
          fileName: source.fileName,
          rowCount: source.rowCount,
          rowsSentToModel: sourceSummary.rowsAnalysed,
          modelUsed,
          aiResponseLength: raw.length,
        }, "[Import Session] source AI extraction response received");

        const parsed = await parseExtractionJsonWithRepair({
          raw,
          contextLabel: `data source ${source.fileName}`,
          repairSystemPrompt: "You repair JSON emitted by an extraction model. Return only valid JSON with no markdown and no prose.",
          reqLog: req.log,
          logContext: {
            engId,
            importSessionId: sessionId,
            dataSourceId: source.id,
            fileName: source.fileName,
            rowCount: source.rowCount,
            rowsSentToModel: sourceSummary.rowsAnalysed,
            modelUsed,
            rawAiResponseLength: raw.length,
          },
        });

        if (!parsed.ok) {
          sourceResults.push({
            ...baseResult,
            status: "failed",
            extractedSteps: 0,
            warnings: sourceWarnings,
            errorCode: "MODEL_JSON_PARSE_FAILED",
            errorMessage: `AI returned invalid JSON after repair: ${parsed.error}`,
            error: `AI returned invalid JSON after repair: ${parsed.error}`,
          });
          await db.update(captureDataSourcesTable).set({ status: "error", stepsExtracted: 0 }).where(eq(captureDataSourcesTable.id, source.id));
          continue;
        }

        let payload = parsed.value;
        let parsedItems: RawExtractedItem[] = [];
        let parsedMeta: ExtractionMeta | undefined;
        const batchIdForSource = `batch_${engId}_${sessionId}_${source.id}_${Date.now()}`;

        if (Array.isArray(payload.steps) && (payload.steps as any[]).length > 0) {
          const parsedOutput = parseExtractionOutputToItems(payload, batchIdForSource);
          parsedItems = parsedOutput.rawItems;
          parsedMeta = parsedOutput.extractionMeta;
        } else if (Array.isArray(payload.items) && (payload.items as any[]).length > 0) {
          parsedItems = (payload.items as RawExtractedItem[]).map((item) => ({ ...item, importBatchId: batchIdForSource }));
        }

        // One conservative extraction retry for this source only; never fail the whole batch.
        if (parsedItems.length === 0) {
          const recoveryPrompt = `Extract a minimal AS-IS process model from this messy source. Return only valid JSON with {"target_process_name":"...","swimlanes":[...],"steps":[...],"gateways":[...],"loops":[...],"end_events":[...]}. Do not make one step per row.

Hard requirements:
- Emit at least 4 steps if the source has non-empty rows.
- Include one decision/gateway if status, outcome, result, decision, resolution, escalation, or response columns have multiple values.
- Put the raw branch value on steps[].path_label for each branch.
- Mark exception/drop/rework/no-response branches with terminates_path=true when they do not return to the normal flow.
- Use row counts and representative row references in metrics/evidence_source_ids.

${sourceBranchMandateBlock}

${sourceSummary.promptContent}`;
          const recoveryRaw = await generateText(
            "Return only strict JSON. Extract observable business activities, metrics, evidence fragments, and issues; not every row.",
            recoveryPrompt,
            3000,
          );
          const recoveryParsed = await parseExtractionJsonWithRepair({
            raw: recoveryRaw,
            contextLabel: `data source ${source.fileName} recovery`,
            repairSystemPrompt: "You repair JSON emitted by an extraction model. Return only valid JSON with no markdown and no prose.",
            reqLog: req.log,
            logContext: {
              engId,
              importSessionId: sessionId,
              dataSourceId: source.id,
              fileName: source.fileName,
              rowCount: source.rowCount,
              rowsSentToModel: sourceSummary.rowsAnalysed,
              modelUsed,
              rawAiResponseLength: recoveryRaw.length,
            },
          });
          if (recoveryParsed.ok && Array.isArray(recoveryParsed.value.steps) && (recoveryParsed.value.steps as any[]).length > 0) {
            payload = recoveryParsed.value;
            const recovered = parseExtractionOutputToItems(payload, batchIdForSource);
            parsedItems = recovered.rawItems;
            parsedMeta = recovered.extractionMeta;
          }
        }

        if (parsedItems.length === 0) {
          const fallback = buildDeterministicMessyCsvExtraction({
            fileName: source.fileName,
            csvText: source.csvText,
            targetProcessName: context?.targetProcess ?? null,
            contextStr,
          });
          if (fallback) {
            sourceWarnings = [...sourceWarnings, ...fallback.warnings];
            payload = fallback.payload;
            const deterministic = parseExtractionOutputToItems(payload, batchIdForSource);
            parsedItems = deterministic.rawItems;
            parsedMeta = deterministic.extractionMeta;
            req.log.info({
              engId,
              importSessionId: sessionId,
              dataSourceId: source.id,
              fileName: source.fileName,
              fallbackSteps: parsedItems.length,
            }, "[Import Session] deterministic messy CSV fallback emitted steps");
          }
        }

        if (parsedItems.length === 0) {
          sourceResults.push({
            ...baseResult,
            status: "partial",
            extractedSteps: 0,
            warnings: [...sourceWarnings, "No direct process steps extracted; source kept as supporting evidence."],
            errorCode: null,
            errorMessage: null,
            error: null,
          });
          await db.update(captureDataSourcesTable).set({ status: "ready", stepsExtracted: 0 }).where(eq(captureDataSourcesTable.id, source.id));
          continue;
        }

        const sourceValidation = await validateCaptureExtraction(payload as CaptureExtractionPayload, {
          targetProcessName: context?.targetProcess ?? (payload.target_process_name as string) ?? "",
          sourceFileRowCounts: { [source.fileName]: source.rowCount },
          discoveryContext: contextStr,
          totalSourceRows: source.rowCount,
          skipReferentialChecks: true,
        });

        if (sourceValidation.status === "block") {
          sourceResults.push({
            ...baseResult,
            status: "failed",
            extractedSteps: 0,
            warnings: [...sourceWarnings, ...sourceValidation.blockingIssues.map((issue) => issue.message)],
            errorCode: "VALIDATION_BLOCKED",
            errorMessage: sourceValidation.summary,
            error: sourceValidation.summary,
          });
          await db.update(captureDataSourcesTable).set({ status: "error", stepsExtracted: 0 }).where(eq(captureDataSourcesTable.id, source.id));
          continue;
        }

        successfulPayloads.push(payload);
        successfulRawItems.push(...parsedItems);
        if (parsedMeta) extractionMetas.push(parsedMeta);
        graphEdgeDrafts.push(...buildGraphEdgeDraftsFromPayload(payload));
        const processStepCount = classifyItems(parsedItems).filter((c) => c.objectType === "process_step").length;
        const warnings = [
          ...sourceWarnings,
          ...(sourceValidation.status === "warn" ? [sourceValidation.summary] : []),
        ];
        const sourceStatus: SourceExtractionStatus = warnings.length > 0 || processStepCount === 0 ? "partial" : "success";
        sourceResults.push({
          ...baseResult,
          status: sourceStatus,
          extractedSteps: processStepCount,
          warnings,
          errorCode: null,
          errorMessage: null,
          error: null,
        });
        await db.update(captureDataSourcesTable).set({ status: "ready", stepsExtracted: processStepCount }).where(eq(captureDataSourcesTable.id, source.id));
        req.log.info({
          engId,
          importSessionId: sessionId,
          dataSourceId: source.id,
          fileName: source.fileName,
          rowCount: source.rowCount,
          rowsSentToModel: sourceSummary.rowsAnalysed,
          modelUsed,
          parseSuccess: true,
          sourceStatus,
          extractedSteps: processStepCount,
        }, "[Import Session] source extraction completed");
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        req.log.error({
          err,
          engId,
          importSessionId: sessionId,
          dataSourceId: source.id,
          fileName: source.fileName,
          rowCount: source.rowCount,
          rowsSentToModel: sourceSummary.rowsAnalysed,
          modelUsed,
          sourceStatus: "failed",
        }, "[Import Session] source extraction failed");
        sourceResults.push({
          ...baseResult,
          status: "failed",
          extractedSteps: 0,
          warnings: sourceWarnings,
          errorCode: "SOURCE_EXTRACTION_FAILED",
          errorMessage,
          error: errorMessage,
        });
        await db.update(captureDataSourcesTable).set({ status: "error", stepsExtracted: 0 }).where(eq(captureDataSourcesTable.id, source.id));
      }
    }

    const successfulSources = sourceResults.filter((r) => r.status === "success" || r.status === "partial");
    const failedSources = sourceResults.filter((r) => r.status === "failed");

    if (successfulRawItems.length === 0) {
      await db.update(captureImportSessionsTable)
        .set({ status: "failed", extractionResult: { sourceResults } as any, completedAt: new Date() })
        .where(eq(captureImportSessionsTable.id, sessionId));
      res.status(422).json({
        ok: false,
        batchStatus: "failed",
        importSessionId: sessionId,
        extractionMode,
        error: "No sources could be extracted. See per-source results for details.",
        hint: "At least one uploaded source must return parseable extraction JSON. Failed sources can be retried independently.",
        sources: sourceResults,
        sourceResults,
        totalStepsExtracted: 0,
        warnings: sourceResults.flatMap((r) => r.warnings),
      });
      return;
    }

    const batchId = `batch_${engId}_${sessionId}_${Date.now()}`;
    const rawItems = successfulRawItems.map((item) => ({ ...item, importBatchId: item.importBatchId ?? batchId }));
    const extractedRaw: Record<string, unknown> = {
      target_process_name: (successfulPayloads.find((p) => p.target_process_name)?.target_process_name as string | undefined) ?? context?.targetProcess ?? "Process (inferred)",
      summary: `${successfulSources.length} of ${sourcesWithContent.length} source(s) extracted successfully${failedSources.length ? `; ${failedSources.length} failed` : ""}.`,
      steps: successfulPayloads.flatMap((p) => Array.isArray(p.steps) ? (p.steps as any[]) : []),
      swimlanes: successfulPayloads.flatMap((p) => Array.isArray(p.swimlanes) ? (p.swimlanes as any[]) : []),
      gateways: successfulPayloads.flatMap((p) => Array.isArray(p.gateways) ? (p.gateways as any[]) : []),
      loops: successfulPayloads.flatMap((p) => Array.isArray(p.loops) ? (p.loops as any[]) : []),
      graph_edges: successfulPayloads.flatMap((p) => Array.isArray(p.graph_edges) ? (p.graph_edges as any[]) : []),
      source_results: sourceResults,
    };
    const extractionMeta: ExtractionMeta | undefined = extractionMetas.length > 0 ? {
      targetProcessName: (extractedRaw.target_process_name as string) ?? null,
      scopeSummary: { sourceResults },
      swimlanes: extractionMetas.flatMap((m) => m.swimlanes ?? []),
      gateways: extractionMetas.flatMap((m) => m.gateways ?? []),
      loops: extractionMetas.flatMap((m) => m.loops ?? []),
      endEvents: extractionMetas.flatMap((m) => m.endEvents ?? []),
      crossLaneLinkages: extractionMetas.flatMap((m) => m.crossLaneLinkages ?? []),
      aliasResolutions: extractionMetas.flatMap((m) => m.aliasResolutions ?? []),
      columnSemantics: extractionMetas.flatMap((m) => m.columnSemantics ?? []),
      outOfScopeEvents: extractionMetas.flatMap((m) => m.outOfScopeEvents ?? []),
      unplacedEvents: extractionMetas.flatMap((m) => m.unplacedEvents ?? []),
      unusedInputs: extractionMetas.flatMap((m) => m.unusedInputs ?? []),
      evidenceGaps: extractionMetas.flatMap((m) => m.evidenceGaps ?? []),
      captureReadiness: null,
      selfCheckNotes: failedSources.length ? `${failedSources.length} source(s) failed extraction; see source_results.` : null,
    } : undefined;

    // Run validator ONCE on combined output (Step 4.2)
    const sourceFileRowCounts: Record<string, number> = {};
    sourcesWithContent.forEach(s => { sourceFileRowCounts[s.fileName] = s.rowCount; });

    // Step D diagnostic: log extraction result so failures are immediately diagnosable from server logs
    req.log.info({
      stepCount: (extractedRaw?.steps as any[])?.length ?? 0,
      swimlaneCount: (extractedRaw?.swimlanes as any[])?.length ?? 0,
      targetProcess: extractedRaw?.target_process_name,
      successfulSources: successfulSources.length,
      failedSources: failedSources.length,
    }, "Batch extraction result before validation");

    const valOutcome = await validateCaptureExtraction(
      extractedRaw as CaptureExtractionPayload,
      {
        targetProcessName: context?.targetProcess ?? (extractedRaw.target_process_name as string) ?? "",
        sourceFileRowCounts,
        discoveryContext: contextStr,
        totalSourceRows: totalRows,
        skipReferentialChecks: false,
      },
    );

    // Persist validation outcome and extraction result to session
    if (valOutcome.status === "block") {
      await db.update(captureImportSessionsTable)
        .set({
          status: "failed",
          extractionResult: extractedRaw as any,
          validationOutcome: valOutcome as any,
          tokensUsed: totalRows + totalRefeedTokens,
          completedAt: new Date(),
        })
        .where(eq(captureImportSessionsTable.id, sessionId));
      res.status(422).json({
        ok: false,
        batchStatus: successfulSources.length > 0 ? "partial" : "failed",
        importSessionId: sessionId,
        extractionMode,
        validationOutcome: valOutcome,
        error: valOutcome.summary,
        sources: sourceResults,
        sourceResults,
        totalStepsExtracted: successfulSources.reduce((sum, r) => sum + r.extractedSteps, 0),
        warnings: [...sourceResults.flatMap((r) => r.warnings), valOutcome.summary],
      });
      return;
    }

    // Apply steps (pass or warn) via cross-batch merge
    const classified = classifyItems(rawItems);

    const existingRaw = await db.select({
      id: processStepsTable.id,
      stepName: processStepsTable.stepName,
      canonicalStepKey: processStepsTable.canonicalStepKey,
      canonicalStepFamily: processStepsTable.canonicalStepFamily,
      frequencyCount: processStepsTable.frequencyCount,
      objectType: processStepsTable.objectType,
      painPoints: processStepsTable.painPoints,
      importBatchId: processStepsTable.importBatchId,
      sortOrder: processStepsTable.sortOrder,
    }).from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));

    const existingStepsMapped: ExistingStepSummary[] = existingRaw.map(e => ({
      ...e,
      sortOrder: e.sortOrder ?? 0,
      stepName: (decryptFields(e as any, ["stepName"] as any) as any).stepName ?? e.stepName,
      painPoints: (decryptFields(e as any, ["painPoints"] as any) as any).painPoints ?? e.painPoints,
    }));

    const mergeResult = crossBatchMerge(classified, existingStepsMapped);

    // Return the preview for the complete endpoint (consultant reviews before apply)
    // Store the extraction result preview
    pruneImportPreviews();
    const previewId = `prev_${batchId}`;
    importPreviews.set(previewId, {
      batchId,
      engId,
      sessionId: null,
      dsId: null,
      newItems: mergeResult.newItems,
      newItemsSortHints: mergeResult.newItemsSortHints,
      matches: mergeResult.matches,
      meta: {
        processName: (extractedRaw.target_process_name as string) ?? "",
        summary: (extractedRaw.summary as string) ?? "",
        keyInsights: [],
        warnings: failedSources.map((f) => `${f.sourceName}: ${f.error ?? "Extraction failed"}`),
        rowStats: `${totalRows.toLocaleString()} rows across ${sourcesWithContent.length} source${sourcesWithContent.length !== 1 ? "s" : ""}`,
        truncated: false,
        totalRowsInFile: totalRows,
        rowsAnalysed: totalRows,
      },
      extractionMeta,
      graphEdgeDrafts,
      expiresAt: Date.now() + 4 * 60 * 60 * 1000,
    });
    savePreviewToDB(previewId, importPreviews.get(previewId)!);

    const batchStatus = failedSources.length > 0 ? "partial" : "success";

    // Update session to completed/partial
    await db.update(captureImportSessionsTable)
      .set({
        status: failedSources.length > 0 ? "partial" : "completed",
        extractionMode,
        extractionResult: extractedRaw as any,
        validationOutcome: valOutcome as any,
        tokensUsed: totalRows + totalRefeedTokens,
        completedAt: new Date(),
      })
      .where(eq(captureImportSessionsTable.id, sessionId));

    res.json({
      ok: true,
      batchStatus,
      importSessionId: sessionId,
      extractionMode,
      previewId,
      validationOutcome: valOutcome,
      refinementChanges: (extractedRaw.refinement_changes ?? null) as any,
      preview: {
        newItemsCount: mergeResult.newItems.length,
        matchesCount: mergeResult.matches.length,
        newItems: mergeResult.newItems.map(s => ({
          stepName: s.stepName,
          objectType: s.objectType,
          pathType: s.pathType,
          canonicalStepKey: s.canonicalStepKey,
        })),
        matches: mergeResult.matches.map(m => ({
          existingId: m.existingId,
          existingName: m.existingName,
          incomingName: m.incoming.stepName,
          matchMethod: m.matchMethod,
          confidence: Math.round(m.confidence * 100),
          updates: m.updates,
        })),
      },
      pipeline: {
        batchId,
        totalExtracted: rawItems.length,
        processSteps: classified.filter(c => c.objectType === "process_step").length,
        issueSignals: classified.filter(c => c.objectType === "issue_signal").length,
        changeObservations: classified.filter(c => c.objectType === "change_observation").length,
        processLabels: classified.filter(c => c.objectType === "process_label").length,
      },
      sourcesUsed: successfulSources.length,
      totalRows,
      extractionStatus: batchStatus,
      sources: sourceResults,
      sourceResults,
      totalStepsExtracted: classified.filter(c => c.objectType === "process_step").length,
      warnings: sourceResults.flatMap((r) => r.warnings),
    });
  } catch (err: any) {
    await db.update(captureImportSessionsTable)
      .set({ status: "failed", completedAt: new Date() })
      .where(eq(captureImportSessionsTable.id, sessionId));
    req.log.error({ err, engId, sessionId }, "[Import Session] batch extraction failed");
    res.status(500).json({ error: err?.message ?? "Batch extraction failed" });
  }
});

// PATCH /capture/:engId/data-sources/:sourceId/reusable — toggle GDPR reusable flag
router.patch("/capture/:engId/data-sources/:sourceId/reusable", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const sourceId = parseInt(Array.isArray(req.params.sourceId) ? req.params.sourceId[0] : req.params.sourceId, 10);
  const { reusableForRefinement } = req.body as { reusableForRefinement: boolean };

  if (typeof reusableForRefinement !== "boolean") {
    res.status(400).json({ error: "reusableForRefinement must be boolean" });
    return;
  }

  const [updated] = await db.update(captureDataSourcesTable)
    .set({ reusableForRefinement })
    .where(and(eq(captureDataSourcesTable.id, sourceId), eq(captureDataSourcesTable.engagementId, engId)))
    .returning();

  if (!updated) { res.status(404).json({ error: "Source not found" }); return; }
  res.json({ id: updated.id, reusableForRefinement: updated.reusableForRefinement });
});

// PATCH /capture/:engId/data-sources/:sourceId/process-role — set inclusion role
// processRole values: "primary" | "excluded" | any custom string (separate process name)
router.patch("/capture/:engId/data-sources/:sourceId/process-role", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const sourceId = parseInt(Array.isArray(req.params.sourceId) ? req.params.sourceId[0] : req.params.sourceId, 10);
  const { processRole } = req.body as { processRole: string };

  if (typeof processRole !== "string" || !processRole.trim()) {
    res.status(400).json({ error: "processRole must be a non-empty string" });
    return;
  }

  const [updated] = await db.update(captureDataSourcesTable)
    .set({ processRole: processRole.trim() })
    .where(and(eq(captureDataSourcesTable.id, sourceId), eq(captureDataSourcesTable.engagementId, engId)))
    .returning();

  if (!updated) { res.status(404).json({ error: "Source not found" }); return; }
  res.json({ id: updated.id, processRole: updated.processRole });
});

// ── Batch event-log import (portal Upgrade A) ─────────────────────────────────
// Accepts multiple sources in one call, runs ONE extraction + ONE validation,
// returns one previewId for the combined result.
router.post("/capture/:engId/import-event-log/batch", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { sources, sessionId } = req.body as {
    sources: Array<{ csvText: string; fileName: string; sourceSystem?: string }>;
    sessionId?: number;
  };

  if (!Array.isArray(sources) || sources.length === 0) {
    res.status(400).json({ error: "sources array required" }); return;
  }

  const batchUserId = (req as any).user?.userId ?? (req as any).user?.id ?? 0;
  if (!checkAiRateLimit(engId, batchUserId, (req as any).user?.role)) {
    res.status(429).json({ error: "AI rate limit exceeded. Please wait before trying again." }); return;
  }

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const contextStr = context ? [
    `Target process: ${context.targetProcess ?? "N/A"}`,
    `Sector: ${context.sector ?? "N/A"}`,
    `Company size: ${context.companySize ?? "N/A"}`,
    `Problem / pain: ${context.problemStatement ?? "N/A"}`,
    `Systems in use: ${context.systemsInUse ?? "N/A"}`,
    context.successCriteria ? `Success criteria: ${context.successCriteria}` : null,
    context.painPoints ? `Known pain points: ${context.painPoints}` : null,
    context.constraints ? `Constraints: ${context.constraints}` : null,
  ].filter(Boolean).join("\n") : "";

  // Persist each source as a captureDataSource row with encrypted content
  const userId = (req as any).user?.id ?? null;
  const existingDs = await db.select({ id: captureDataSourcesTable.id }).from(captureDataSourcesTable)
    .where(eq(captureDataSourcesTable.engagementId, engId));

  const insertedSources: Array<{ id: number; fileName: string; csvText: string; rowCount: number }> = [];
  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    if (!src.csvText?.trim()) continue;
    const dataLines = src.csvText.split("\n").filter(l => l.trim()).slice(1);
    const encPayload = encryptSourceContent(src.csvText);
    const [inserted] = await db.insert(captureDataSourcesTable).values(encryptFields({
      engagementId: engId,
      sessionId: sessionId ?? null,
      fileName: src.fileName,
      fileType: "csv",
      sourceType: "event_log",
      rowCount: dataLines.length,
      status: "processing",
      stepsExtracted: 0,
      sortOrder: existingDs.length + i,
      contentEncrypted: encPayload.contentEncrypted,
      contentSha256: encPayload.contentSha256,
      tokenCount: encPayload.tokenCount,
      reusableForRefinement: true,
    } as any, DS_FIELDS)).returning();
    if (inserted) {
      insertedSources.push({ id: inserted.id, fileName: src.fileName, csvText: src.csvText, rowCount: dataLines.length });
    }
  }

  if (insertedSources.length === 0) {
    res.status(400).json({ error: "No valid source content provided" }); return;
  }

  // Create an import session for this batch
  const [importSession] = await db.insert(captureImportSessionsTable).values({
    engagementId: engId,
    createdBy: userId,
    status: "extracting",
    sourceIds: insertedSources.map(s => s.id),
  }).returning();

  try {
    // Determine extraction mode
    const existingStepsCount = await db.select({ id: processStepsTable.id }).from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));
    const extractionMode: "initial" | "refinement" = existingStepsCount.length > 0 ? "refinement" : "initial";

    let previousSources: Array<{ fileName: string; rowCount: number | null; content: string; truncated: boolean }> = [];
    let canonicalModel: Record<string, unknown> | undefined;
    let totalRefeedTokens = 0;

    if (extractionMode === "refinement") {
      const memResult = await loadReusableSources(engId, {
        excludeIds: insertedSources.map(s => s.id),
      });
      previousSources = memResult.sources;
      totalRefeedTokens = memResult.totalTokensUsed;
      const existingStepsRaw = await db.select().from(processStepsTable)
        .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));
      const decryptedSteps = existingStepsRaw.map(s => decryptFields(s, ["stepName", "painPoints", "ownerRole", "swimlane"] as any));
      canonicalModel = { steps: decryptedSteps };
      const latestMeta = await db.select().from(captureExtractionMetaTable)
        .where(eq(captureExtractionMetaTable.engagementId, engId))
        .orderBy(desc(captureExtractionMetaTable.createdAt))
        .limit(1);
      if (latestMeta[0]) canonicalModel = { ...canonicalModel, ...latestMeta[0] };
    }

    const systemPromptPrefix = extractionMode === "refinement"
      ? `${REFINEMENT_PREAMBLE}${CAPTURE_ASIS_SYSTEM_PROMPT_V2}`
      : CAPTURE_ASIS_SYSTEM_PROMPT_V2;

    const prompt = buildBatchPrompt({
      systemPromptPrefix,
      contextStr,
      sources: insertedSources,
      previousSources,
      canonicalModel,
      extractionMode,
    });

    const EXTRACTION_SYS = "You are a senior process analyst producing evidence-linked AS-IS process models for client deliverables. Follow extraction phases A–E exactly. Return only valid JSON.";

    async function runExtraction(p: string): Promise<Record<string, unknown>> {
      const raw = await generateText(EXTRACTION_SYS, p, 16000);
      try {
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) return JSON.parse(jsonMatch[0]);
      } catch { /* fall through */ }
      return {};
    }

    // Build a lean fallback prompt for when the primary extraction produces 0 steps.
    // Bypasses all rule blocks and the branch mandate — just the data and a minimal
    // output shape, which reliably forces the model to emit actual steps.
    function buildFallbackPrompt(srcs: typeof insertedSources, ctxStr: string): string {
      const srcBlock = srcs.map(s => {
        const lines = s.csvText.split("\n").filter(l => l.trim());
        const preview = lines.slice(0, Math.min(lines.length, 201)).join("\n");
        return `=== ${s.fileName} (${s.rowCount} rows) ===\n${preview}`;
      }).join("\n\n");

      return `You are a business process analyst. Extract an AS-IS process map from the operational log data below.

${ctxStr ? `CONTEXT:\n${ctxStr}\n` : ""}
DATA:
${srcBlock}

Rules:
1. Find the REPEATED ACTIVITIES that constitute the core business process (not individual messages).
2. Group similar events into named process STEPS (use imperative verb-object phrases, e.g. "Submit deal assessment request").
3. Identify at least 8–15 distinct steps. Include decision points (gateways) where the data shows branching outcomes.
4. Return ONLY this JSON (no markdown, no prose):

{
  "target_process_name": "infer from data",
  "swimlanes": [{"id":"sl_student","name":"Student"},{"id":"sl_ops","name":"Operations Team"}],
  "steps": [
    {"id":"s_1","number":1,"lane_id":"sl_ops","type":"start","name":"Step name","description":"what happens","evidence_status":"observed","confidence":0.85,"path_label":null,"is_parallel_track":false,"terminates_path":false,"gateway_type":null,"flags":{"volume_bottleneck":false,"ownership_bottleneck":false,"automation_candidate":false,"evidence_gap":false},"metrics":{"event_count":0,"median_time_to_complete_mins":null,"rework_rate":0},"systems_used":[],"evidence_source_ids":[],"action_type":"manual","owner_concentration":{"top_actor":"","top_actor_share":0}}
  ],
  "gateways": [],
  "loops": [],
  "end_events": [{"id":"ee_1","name":"Case resolved","description":null,"desirable":true,"after_step_id":"s_1","evidence_source_ids":[]}],
  "summary": "2-3 sentence summary",
  "alias_resolutions": [],
  "out_of_scope_events": [],
  "unplaced_events": [],
  "unused_inputs": [],
  "capture_readiness": {"score_0_100": 60, "reasons": []},
  "low_evidence_warning": false,
  "self_check_notes": "Fallback extraction"
}`;
    }

    let extractedRaw = await runExtraction(prompt);

    // If the primary extraction produced no steps, retry with a simpler focused prompt
    const primaryStepCount = Array.isArray(extractedRaw.steps) ? (extractedRaw.steps as any[]).length : 0;
    if (primaryStepCount === 0) {
      const fallbackPrompt = buildFallbackPrompt(insertedSources, contextStr);
      extractedRaw = await runExtraction(fallbackPrompt);
    }

    // If neither attempt produced steps, fail
    if (!Array.isArray(extractedRaw.steps) || (extractedRaw.steps as any[]).length === 0) {
      await db.delete(captureDataSourcesTable).where(inArray(captureDataSourcesTable.id, insertedSources.map(s => s.id)));
      await db.update(captureImportSessionsTable).set({ status: "failed", completedAt: new Date() }).where(eq(captureImportSessionsTable.id, importSession.id));
      res.status(422).json({
        validationOutcome: {
          status: "block",
          blockingIssues: [{ code: "NO_STEPS", severity: "block", field: "steps", message: "No steps emitted.", suggestion: "Add more context in Session Notes describing the process, then retry." }],
          warnings: [],
          summary: "Extraction failed quality checks — 1 issue prevented it from being saved.",
          checkedAt: new Date().toISOString(),
        },
        error: "No steps emitted after retry. Add context in Session Notes and retry.",
      }); return;
    }

    const batchId = `evtbatch_${engId}_${importSession.id}_${Date.now()}`;
    let rawItems: RawExtractedItem[];
    let evtExtractionMeta: ExtractionMeta | undefined;
    {
      const parsed = parseExtractionOutputToItems(extractedRaw, batchId);
      rawItems = parsed.rawItems;
      evtExtractionMeta = parsed.extractionMeta;
    }

    const totalRows = insertedSources.reduce((a, s) => a + s.rowCount, 0);
    const sourceFileRowCounts: Record<string, number> = {};
    insertedSources.forEach(s => { sourceFileRowCounts[s.fileName] = s.rowCount; });

    // Single validator call (Step 4.2)
    const valOutcome = await validateCaptureExtraction(
      extractedRaw as CaptureExtractionPayload,
      {
        targetProcessName: context?.targetProcess ?? (extractedRaw.target_process_name as string) ?? "",
        sourceFileRowCounts,
        discoveryContext: contextStr,
        totalSourceRows: totalRows,
        skipReferentialChecks: false,
      },
    );

    if (valOutcome.status === "block") {
      // Roll back inserted data sources
      await db.delete(captureDataSourcesTable).where(inArray(captureDataSourcesTable.id, insertedSources.map(s => s.id)));
      await db.update(captureImportSessionsTable)
        .set({ status: "failed", validationOutcome: valOutcome as any, completedAt: new Date() })
        .where(eq(captureImportSessionsTable.id, importSession.id));
      res.status(422).json({ validationOutcome: valOutcome, error: valOutcome.summary }); return;
    }

    const classified = classifyItems(rawItems);
    const existingRaw = await db.select({
      id: processStepsTable.id,
      stepName: processStepsTable.stepName,
      canonicalStepKey: processStepsTable.canonicalStepKey,
      canonicalStepFamily: processStepsTable.canonicalStepFamily,
      frequencyCount: processStepsTable.frequencyCount,
      objectType: processStepsTable.objectType,
      painPoints: processStepsTable.painPoints,
      importBatchId: processStepsTable.importBatchId,
      sortOrder: processStepsTable.sortOrder,
    }).from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));

    const existingSteps: ExistingStepSummary[] = existingRaw.map(e => ({
      ...e,
      sortOrder: e.sortOrder ?? 0,
      stepName: (decryptFields(e as any, ["stepName"] as any) as any).stepName ?? e.stepName,
      painPoints: (decryptFields(e as any, ["painPoints"] as any) as any).painPoints ?? e.painPoints,
    }));
    const mergeResult = crossBatchMerge(classified, existingSteps);

    // Store preview
    pruneImportPreviews();
    const previewId = `prev_${batchId}`;
    importPreviews.set(previewId, {
      batchId,
      engId,
      sessionId: sessionId ?? null,
      dsId: null,
      newItems: mergeResult.newItems,
      newItemsSortHints: mergeResult.newItemsSortHints,
      matches: mergeResult.matches,
      meta: {
        processName: (extractedRaw.target_process_name as string) ?? "",
        summary: (extractedRaw.summary as string) ?? "",
        keyInsights: [],
        warnings: failedSources.map((f) => `${f.sourceName}: ${f.error ?? "Extraction failed"}`),
        rowStats: `${totalRows.toLocaleString()} rows across ${insertedSources.length} sources`,
        truncated: false,
        totalRowsInFile: totalRows,
        rowsAnalysed: totalRows,
      },
      extractionMeta: evtExtractionMeta,
      expiresAt: Date.now() + 4 * 60 * 60 * 1000,
    });
    savePreviewToDB(previewId, importPreviews.get(previewId)!);

    // Mark data sources as ready + update stepsExtracted
    const stepsExtracted = classified.filter(c => c.objectType === "process_step").length;
    for (const src of insertedSources) {
      await db.update(captureDataSourcesTable)
        .set({ status: "ready", stepsExtracted })
        .where(eq(captureDataSourcesTable.id, src.id));
    }

    await db.update(captureImportSessionsTable)
      .set({
        status: "completed",
        extractionMode,
        extractionResult: extractedRaw as any,
        validationOutcome: valOutcome as any,
        tokensUsed: totalRows + totalRefeedTokens,
        completedAt: new Date(),
      })
      .where(eq(captureImportSessionsTable.id, importSession.id));

    res.json({
      previewId,
      importSessionId: importSession.id,
      extractionMode,
      validationOutcome: valOutcome,
      refinementChanges: (extractedRaw.refinement_changes ?? null) as any,
      preview: {
        newItemsCount: mergeResult.newItems.length,
        matchesCount: mergeResult.matches.length,
        newItems: mergeResult.newItems.map(s => ({
          stepName: s.stepName,
          objectType: s.objectType,
          pathType: s.pathType,
          canonicalStepKey: s.canonicalStepKey,
        })),
        matches: mergeResult.matches.map(m => ({
          existingId: m.existingId,
          existingName: m.existingName,
          incomingName: m.incoming.stepName,
          matchMethod: m.matchMethod,
          confidence: Math.round(m.confidence * 100),
          updates: m.updates,
        })),
      },
      pipeline: {
        batchId,
        totalExtracted: rawItems.length,
        processSteps: stepsExtracted,
        issueSignals: classified.filter(c => c.objectType === "issue_signal").length,
        changeObservations: classified.filter(c => c.objectType === "change_observation").length,
        processLabels: classified.filter(c => c.objectType === "process_label").length,
      },
      sourcesCount: insertedSources.length,
      totalRows,
      rowStats: `${totalRows.toLocaleString()} rows across ${insertedSources.length} source${insertedSources.length !== 1 ? "s" : ""}`,
    });
  } catch (err: any) {
    await db.update(captureImportSessionsTable).set({ status: "failed", completedAt: new Date() }).where(eq(captureImportSessionsTable.id, importSession.id));
    req.log.error({ err, engId }, "[Batch Event Log] extraction failed");
    res.status(500).json({ error: err?.message ?? "Batch extraction failed" });
  }
});

// ── Data Sources: per-file import with type detection ────────────────────────

router.get("/capture/:engId/data-sources", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const rawSources = await db.select().from(captureDataSourcesTable)
    .where(eq(captureDataSourcesTable.engagementId, engId))
    .orderBy(asc(captureDataSourcesTable.sortOrder), asc(captureDataSourcesTable.createdAt));
  res.json({ dataSources: rawSources.map(ds => decryptFields(ds, DS_FIELDS)) });
});

router.delete("/capture/:engId/data-sources/:dsId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const dsId = parseInt(Array.isArray(req.params.dsId) ? req.params.dsId[0] : req.params.dsId, 10);
  // Delete all process steps linked to this data source
  await db.delete(processStepsTable).where(and(
    eq(processStepsTable.engagementId, engId),
    eq(processStepsTable.dataSourceId as any, dsId),
  ));
  await db.delete(captureDataSourcesTable).where(and(
    eq(captureDataSourcesTable.id, dsId),
    eq(captureDataSourcesTable.engagementId, engId),
  ));
  res.json({ ok: true });
});

router.post("/capture/:engId/data-sources/import", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { csvText, fileName, sessionId, importSessionId: incomingImportSessionId } = req.body as {
    csvText: string;
    fileName: string;
    sessionId?: number;
    importSessionId?: number;  // capture import session (batch)
  };

  if (!csvText?.trim()) { res.status(400).json({ error: "File content required" }); return; }

  const lines = csvText.split("\n").filter(l => l.trim());
  const dataLines = lines.slice(1);
  const rowStats = `${dataLines.length.toLocaleString()} rows`;

  // Count existing data sources for sort order
  const existingDs = await db.select({ id: captureDataSourcesTable.id }).from(captureDataSourcesTable)
    .where(eq(captureDataSourcesTable.engagementId, engId));

  // Upgrade A + B: save source with encrypted content, defer AI extraction to batch session
  const encryptedSourcePayload = encryptSourceContent(csvText);
  const [dsRecord] = await db.insert(captureDataSourcesTable).values(encryptFields({
    engagementId: engId,
    sessionId: sessionId ?? null,
    fileName,
    fileType: "csv",
    sourceType: "other",
    rowCount: dataLines.length,
    status: "ready",
    stepsExtracted: 0,
    sortOrder: existingDs.length,
    contentEncrypted: encryptedSourcePayload.contentEncrypted,
    contentSha256: encryptedSourcePayload.contentSha256,
    tokenCount: encryptedSourcePayload.tokenCount,
    reusableForRefinement: true,
  } as any, DS_FIELDS)).returning();

  // Attach to import session (create one if none active)
  const userId = (req as any).user?.id ?? null;
  let activeImportSession: typeof captureImportSessionsTable.$inferSelect | null = null;

  if (incomingImportSessionId) {
    const [sess] = await db.select().from(captureImportSessionsTable)
      .where(and(
        eq(captureImportSessionsTable.id, incomingImportSessionId),
        eq(captureImportSessionsTable.engagementId, engId),
        eq(captureImportSessionsTable.status, "collecting"),
      ));
    if (sess) activeImportSession = sess;
  }

  if (!activeImportSession) {
    const existingSess = await db.select().from(captureImportSessionsTable)
      .where(and(
        eq(captureImportSessionsTable.engagementId, engId),
        eq(captureImportSessionsTable.status, "collecting"),
      ))
      .orderBy(desc(captureImportSessionsTable.createdAt))
      .limit(1);

    if (existingSess.length) {
      activeImportSession = existingSess[0];
    } else {
      const [newSess] = await db.insert(captureImportSessionsTable).values({
        engagementId: engId,
        createdBy: userId,
        status: "collecting",
        sourceIds: [],
      }).returning();
      activeImportSession = newSess;
    }
  }

  const currentSessionSourceIds = Array.isArray(activeImportSession.sourceIds)
    ? (activeImportSession.sourceIds as number[]) : [];
  if (!currentSessionSourceIds.includes(dsRecord.id)) {
    await db.update(captureImportSessionsTable)
      .set({ sourceIds: [...currentSessionSourceIds, dsRecord.id] as any })
      .where(eq(captureImportSessionsTable.id, activeImportSession.id));
  }

  // Check if refinement mode (existing process steps in DB) for UI hint
  const existingStepsCount = await db.select({ id: processStepsTable.id }).from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .limit(1);

  const allSessionSourceIds = currentSessionSourceIds.includes(dsRecord.id)
    ? currentSessionSourceIds : [...currentSessionSourceIds, dsRecord.id];

  res.json({
    importSessionId: activeImportSession.id,
    importSessionSourceCount: allSessionSourceIds.length,
    dataSource: decryptFields(dsRecord, DS_FIELDS),
    rowStats,
    refinement: existingStepsCount.length > 0 ? {
      sourceCount: 0,
      sampleSummary: "Will refine against existing process model",
    } : null,
  });
});


router.post("/capture/:engId/data-sources/:dataSourceId/extract", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const dataSourceId = parseInt(Array.isArray(req.params.dataSourceId) ? req.params.dataSourceId[0] : req.params.dataSourceId, 10);
  const userId = (req as any).user?.userId ?? (req as any).user?.id ?? 0;

  if (!checkAiRateLimit(engId, userId, (req as any).user?.role)) {
    res.status(429).json({ error: "AI rate limit exceeded. Please wait before trying again." }); return;
  }

  const [sourceRecord] = await db.select().from(captureDataSourcesTable)
    .where(and(eq(captureDataSourcesTable.id, dataSourceId), eq(captureDataSourcesTable.engagementId, engId)));
  if (!sourceRecord) { res.status(404).json({ error: "Data source not found" }); return; }
  if (!sourceRecord.contentEncrypted) { res.status(422).json({ error: "No readable source content found for this data source" }); return; }

  const csvText = decrypt(sourceRecord.contentEncrypted);
  if (!csvText?.trim()) { res.status(422).json({ error: "No readable source content found for this data source" }); return; }

  const [importSession] = await db.insert(captureImportSessionsTable).values({
    engagementId: engId,
    createdBy: userId,
    status: "extracting",
    sourceIds: [dataSourceId],
  }).returning();

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const contextStr = context ? [
    `Target process: ${context.targetProcess ?? "N/A"}`,
    `Sector: ${context.sector ?? "N/A"}`,
    `Company size: ${context.companySize ?? "N/A"}`,
    `Problem / pain: ${context.problemStatement ?? "N/A"}`,
    `Systems in use: ${context.systemsInUse ?? "N/A"}`,
  ].filter(Boolean).join("\n") : "";

  const sourceSummary = buildCsvIntelligenceSummary(sourceRecord.fileName, csvText);
  const sourceBranchMandateBlock = buildBranchMandateBlock(
    analyseCSVBranches([{ fileName: sourceRecord.fileName, csvText }]),
  );
  let sourceWarnings = [...sourceSummary.warnings];
  const modelUsed = process.env.AI_MODEL_PRIMARY ?? "claude-sonnet-4-5-20250929";
  const baseResult = {
    dataSourceId,
    sourceId: dataSourceId,
    fileName: sourceRecord.fileName,
    sourceName: sourceRecord.fileName,
    rowsRead: sourceSummary.rowCount,
    rowsAnalysed: sourceSummary.rowsAnalysed,
  };

  try {
    const prompt = `${contextStr ? `ENGAGEMENT CONTEXT:\n${contextStr}\n\n` : ""}${CAPTURE_ASIS_SYSTEM_PROMPT_V2}
${sourceBranchMandateBlock}

SINGLE SOURCE RETRY EXTRACTION
${sourceSummary.promptContent}

Return ONLY valid JSON. Distinguish process_step, evidence_fragment, issue_signal, change_observation, stakeholder_note, metric, and system_reference. Do not create one step per row.
For messy spreadsheets with no activity column, infer the workflow from status/outcome/notes/free-text patterns and still emit a conservative draft process.
Preserve exception paths by setting path_label on branch steps, gateway_type="XOR" on decision steps, and terminates_path=true where a case drops, stalls, rejects, or routes to manual exception handling.

${CAPTURE_ASIS_OUTPUT_SHAPE_V2.replace('"rowCount": 0', `"rowCount": ${sourceSummary.rowCount}`)}`;
    const raw = await generateText(
      "You are a senior process analyst. Return only strict JSON for the requested extraction. No markdown, no commentary, no preamble.",
      prompt,
      sourceSummary.rowCount > 150 ? 9000 : 5000,
    );

    const parsed = await parseExtractionJsonWithRepair({
      raw,
      contextLabel: `retry data source ${sourceRecord.fileName}`,
      repairSystemPrompt: "You repair JSON emitted by an extraction model. Return only valid JSON with no markdown and no prose.",
      reqLog: req.log,
      logContext: {
        engId,
        importSessionId: importSession.id,
        dataSourceId,
        fileName: sourceRecord.fileName,
        rowCount: sourceSummary.rowCount,
        rowsSentToModel: sourceSummary.rowsAnalysed,
        modelUsed,
        rawAiResponseLength: raw.length,
      },
    });

    if (!parsed.ok) {
      const failed: SourceExtractionResult = {
        ...baseResult,
        status: "failed",
        extractedSteps: 0,
        warnings: sourceWarnings,
        errorCode: "MODEL_JSON_PARSE_FAILED",
        errorMessage: `AI returned invalid JSON after repair: ${parsed.error}`,
        error: `AI returned invalid JSON after repair: ${parsed.error}`,
      };
      await db.update(captureDataSourcesTable).set({ status: "error", stepsExtracted: 0 }).where(eq(captureDataSourcesTable.id, dataSourceId));
      await db.update(captureImportSessionsTable).set({ status: "failed", extractionResult: { sources: [failed] } as any, completedAt: new Date() }).where(eq(captureImportSessionsTable.id, importSession.id));
      res.status(422).json({ ok: false, batchStatus: "failed", sources: [failed], sourceResults: [failed], totalStepsExtracted: 0, warnings: failed.warnings });
      return;
    }

    const batchId = `batch_${engId}_${importSession.id}_${dataSourceId}_${Date.now()}`;
    let payload = parsed.value;
    let parsedOutput = Array.isArray(payload.steps) && (payload.steps as any[]).length > 0
      ? parseExtractionOutputToItems(parsed.value, batchId)
      : { rawItems: ((payload.items ?? []) as RawExtractedItem[]).map((item) => ({ ...item, importBatchId: batchId })), extractionMeta: undefined as ExtractionMeta | undefined };
    let rawItems = parsedOutput.rawItems;

    if (rawItems.length === 0) {
      const fallback = buildDeterministicMessyCsvExtraction({
        fileName: sourceRecord.fileName,
        csvText,
        targetProcessName: context?.targetProcess ?? null,
        contextStr,
      });
      if (fallback) {
        sourceWarnings = [...sourceWarnings, ...fallback.warnings];
        payload = fallback.payload;
        parsedOutput = parseExtractionOutputToItems(payload, batchId);
        rawItems = parsedOutput.rawItems;
        req.log.info({
          engId,
          importSessionId: importSession.id,
          dataSourceId,
          fileName: sourceRecord.fileName,
          fallbackSteps: rawItems.length,
        }, "[Data Source Retry] deterministic messy CSV fallback emitted steps");
      }
    }

    const classified = classifyItems(rawItems);
    const processStepCount = classified.filter((c) => c.objectType === "process_step").length;

    if (rawItems.length === 0) {
      const partial: SourceExtractionResult = {
        ...baseResult,
        status: "partial",
        extractedSteps: 0,
        warnings: [...sourceWarnings, "No direct process steps extracted; source kept as supporting evidence."],
        errorCode: null,
        errorMessage: null,
        error: null,
      };
      await db.update(captureDataSourcesTable).set({ status: "ready", stepsExtracted: 0 }).where(eq(captureDataSourcesTable.id, dataSourceId));
      await db.update(captureImportSessionsTable).set({ status: "partial", extractionResult: { sources: [partial] } as any, completedAt: new Date() }).where(eq(captureImportSessionsTable.id, importSession.id));
      res.json({ ok: true, batchStatus: "partial", sources: [partial], sourceResults: [partial], totalStepsExtracted: 0, warnings: partial.warnings });
      return;
    }

    const existingRaw = await db.select({
      id: processStepsTable.id,
      stepName: processStepsTable.stepName,
      canonicalStepKey: processStepsTable.canonicalStepKey,
      canonicalStepFamily: processStepsTable.canonicalStepFamily,
      frequencyCount: processStepsTable.frequencyCount,
      objectType: processStepsTable.objectType,
      painPoints: processStepsTable.painPoints,
      importBatchId: processStepsTable.importBatchId,
      sortOrder: processStepsTable.sortOrder,
    }).from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));
    const existingStepsMapped: ExistingStepSummary[] = existingRaw.map(e => ({
      ...e,
      sortOrder: e.sortOrder ?? 0,
      stepName: (decryptFields(e as any, ["stepName"] as any) as any).stepName ?? e.stepName,
      painPoints: (decryptFields(e as any, ["painPoints"] as any) as any).painPoints ?? e.painPoints,
    }));
    const mergeResult = crossBatchMerge(classified, existingStepsMapped);
    pruneImportPreviews();
    const previewId = `prev_${batchId}`;
    importPreviews.set(previewId, {
      batchId,
      engId,
      sessionId: null,
      dsId: dataSourceId,
      newItems: mergeResult.newItems,
      newItemsSortHints: mergeResult.newItemsSortHints,
      matches: mergeResult.matches,
      meta: {
        processName: (payload.target_process_name as string) ?? context?.targetProcess ?? "",
        summary: (payload.summary as string) ?? "Single-source retry extraction",
        keyInsights: [],
        warnings: sourceWarnings,
        rowStats: `${sourceSummary.rowCount.toLocaleString()} rows in ${sourceRecord.fileName}`,
        truncated: sourceSummary.rowCount > sourceSummary.rowsAnalysed,
        totalRowsInFile: sourceSummary.rowCount,
        rowsAnalysed: sourceSummary.rowsAnalysed,
      },
      extractionMeta: parsedOutput.extractionMeta,
      graphEdgeDrafts: buildGraphEdgeDraftsFromPayload(payload),
      expiresAt: Date.now() + 4 * 60 * 60 * 1000,
    });
    savePreviewToDB(previewId, importPreviews.get(previewId)!);

    const result: SourceExtractionResult = {
      ...baseResult,
      status: sourceWarnings.length > 0 || processStepCount === 0 ? "partial" : "success",
      extractedSteps: processStepCount,
      warnings: sourceWarnings,
      errorCode: null,
      errorMessage: null,
      error: null,
    };
    await db.update(captureDataSourcesTable).set({ status: "ready", stepsExtracted: processStepCount }).where(eq(captureDataSourcesTable.id, dataSourceId));
    await db.update(captureImportSessionsTable).set({ status: result.status === "success" ? "completed" : "partial", extractionResult: payload as any, completedAt: new Date() }).where(eq(captureImportSessionsTable.id, importSession.id));
    res.json({
      ok: true,
      batchStatus: result.status,
      importSessionId: importSession.id,
      previewId,
      sources: [result],
      sourceResults: [result],
      totalStepsExtracted: processStepCount,
      warnings: result.warnings,
      preview: {
        newItemsCount: mergeResult.newItems.length,
        matchesCount: mergeResult.matches.length,
        newItems: mergeResult.newItems.map(s => ({ stepName: s.stepName, objectType: s.objectType, pathType: s.pathType, canonicalStepKey: s.canonicalStepKey })),
        matches: mergeResult.matches.map(m => ({ existingId: m.existingId, existingName: m.existingName, incomingName: m.incoming.stepName, matchMethod: m.matchMethod, confidence: Math.round(m.confidence * 100), updates: m.updates })),
      },
      pipeline: {
        batchId,
        totalExtracted: rawItems.length,
        processSteps: processStepCount,
        issueSignals: classified.filter(c => c.objectType === "issue_signal").length,
        changeObservations: classified.filter(c => c.objectType === "change_observation").length,
        processLabels: classified.filter(c => c.objectType === "process_label").length,
      },
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const failed: SourceExtractionResult = {
      ...baseResult,
      status: "failed",
      extractedSteps: 0,
      warnings: sourceWarnings,
      errorCode: "SOURCE_EXTRACTION_FAILED",
      errorMessage,
      error: errorMessage,
    };
    req.log.error({ err, engId, importSessionId: importSession.id, dataSourceId, fileName: sourceRecord.fileName }, "[Data Source Retry] extraction failed");
    await db.update(captureDataSourcesTable).set({ status: "error", stepsExtracted: 0 }).where(eq(captureDataSourcesTable.id, dataSourceId));
    await db.update(captureImportSessionsTable).set({ status: "failed", extractionResult: { sources: [failed] } as any, completedAt: new Date() }).where(eq(captureImportSessionsTable.id, importSession.id));
    res.status(500).json({ ok: false, batchStatus: "failed", sources: [failed], sourceResults: [failed], totalStepsExtracted: 0, warnings: failed.warnings, error: errorMessage });
  }
});

// ── Apply import preview (data sources) ──────────────────────────────────────
router.post("/capture/:engId/data-sources/import/apply", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { previewId } = req.body as { previewId: string };

  if (!previewId) { res.status(400).json({ error: "previewId required" }); return; }

  let preview = importPreviews.get(previewId) ?? await loadPreviewFromDB(previewId);
  if (!preview) { res.status(404).json({ error: "Preview expired or not found. Please re-import your data." }); return; }
  if (preview.engId !== engId) { res.status(403).json({ error: "Engagement mismatch" }); return; }

  importPreviews.delete(previewId);
  db.delete(captureImportPreviewsTable).where(eq(captureImportPreviewsTable.previewId, previewId)).catch(() => {});

  // ── Sequence-aware sort-order computation ────────────────────────────────
  const dsItemsWithHints: Array<{ item: ClassifiedStep; hint: number }> = preview.newItems.map((item, i) => ({
    item,
    hint: (preview.newItemsSortHints ?? [])[i] ?? 1e9 + i,
  }));

  const dsAllExisting = await db
    .select({ id: processStepsTable.id, sortOrder: processStepsTable.sortOrder })
    .from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));

  type DsSeqEntry = { kind: "existing"; id: number; hint: number } | { kind: "new"; item: ClassifiedStep; hint: number };
  const dsMergedSeq: DsSeqEntry[] = [
    ...dsAllExisting.map(e => ({ kind: "existing" as const, id: e.id, hint: e.sortOrder as number })),
    ...dsItemsWithHints.map(({ item, hint }) => ({ kind: "new" as const, item, hint })),
  ].sort((a, b) => a.hint - b.hint);

  const inserted = [];
  const updated = [];
  const dsSortOrderUpdates: Array<{ id: number; sortOrder: number }> = [];
  const sourceStepIdToDbId = new Map<string, number>();
  for (const match of preview.matches) {
    if (match.incoming.sourceStepId) sourceStepIdToDbId.set(match.incoming.sourceStepId, match.existingId);
  }

  for (let seqIdx = 0; seqIdx < dsMergedSeq.length; seqIdx++) {
    const entry = dsMergedSeq[seqIdx];
    if (entry.kind === "new") {
      const [s] = await db.insert(processStepsTable).values(
        buildClassifiedStepInsert(entry.item, engId, preview.sessionId, seqIdx, "asis", preview.dsId ?? null, preview.batchId)
      ).returning();
      const insertedStep = decryptFields(s, STEP_FIELDS);
      inserted.push(insertedStep);
      if (entry.item.sourceStepId) sourceStepIdToDbId.set(entry.item.sourceStepId, insertedStep.id);
    } else {
      const orig = dsAllExisting.find(e => e.id === entry.id);
      if (orig && orig.sortOrder !== seqIdx) dsSortOrderUpdates.push({ id: entry.id, sortOrder: seqIdx });
    }
  }

  // Shift existing steps whose position changed
  for (const { id, sortOrder } of dsSortOrderUpdates) {
    await db.update(processStepsTable).set({ sortOrder }).where(eq(processStepsTable.id, id));
  }

  for (const match of preview.matches) {
    const setClause: Record<string, unknown> = {};
    if (match.updates.frequencyCount != null) setClause.frequencyCount = match.updates.frequencyCount;
    if (match.updates.painPoints != null) {
      setClause.painPoints = encryptFields({ painPoints: match.updates.painPoints }, ["painPoints"] as any).painPoints;
    }
    if (match.updates.anomalyFlags?.length) setClause.anomalyFlags = match.updates.anomalyFlags;
    if (match.updates.objectTypeConfidence != null) setClause.objectTypeConfidence = match.updates.objectTypeConfidence;
    if (match.updates.importBatchId != null) setClause.importBatchId = match.updates.importBatchId;

    if (Object.keys(setClause).length > 0) {
      const [u] = await db.update(processStepsTable)
        .set(setClause as any)
        .where(eq(processStepsTable.id, match.existingId))
        .returning();
      if (u) updated.push(decryptFields(u, STEP_FIELDS));
    }
  }

  // ── Link alternate decision branches (best-effort name match) ──
  for (let i = 0; i < preview.newItems.length; i++) {
    const item = preview.newItems[i];
    const targetLabel = item.altBranchTargetLabel;
    if (!targetLabel || !inserted[i]) continue;
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const tNorm = norm(targetLabel);
    let bestId: number | null = null;
    let bestScore = 0;
    for (const s of inserted) {
      if (s.id === inserted[i]?.id) continue;
      const sNorm = norm(s.stepName ?? "");
      const score = tNorm.length > 3 && sNorm.includes(tNorm.slice(0, 4)) ? 1 : (sNorm === tNorm ? 2 : 0);
      if (score > bestScore) { bestScore = score; bestId = s.id; }
    }
    if (bestId) {
      await db.update(processStepsTable).set({ linkedStepId: bestId } as any).where(eq(processStepsTable.id, inserted[i].id));
    }
  }

  // Update stepsExtracted on the data source record
  if (preview.dsId) {
    await db.update(captureDataSourcesTable)
      .set({ stepsExtracted: inserted.length })
      .where(eq(captureDataSourcesTable.id, preview.dsId));
  }

  // ── Store Phase A-E extraction metadata ──
  if (preview.extractionMeta) {
    try {
      await db.insert(captureExtractionMetaTable).values({
        engagementId: engId,
        batchId: preview.batchId,
        targetProcessName: preview.extractionMeta.targetProcessName ?? null,
        scopeSummary: preview.extractionMeta.scopeSummary ?? null,
        swimlanes: preview.extractionMeta.swimlanes ?? [],
        gateways: preview.extractionMeta.gateways ?? [],
        loops: preview.extractionMeta.loops ?? [],
        endEvents: preview.extractionMeta.endEvents ?? [],
        crossLaneLinkages: preview.extractionMeta.crossLaneLinkages ?? [],
        aliasResolutions: preview.extractionMeta.aliasResolutions ?? [],
        columnSemantics: preview.extractionMeta.columnSemantics ?? [],
        outOfScopeEvents: preview.extractionMeta.outOfScopeEvents ?? [],
        unplacedEvents: preview.extractionMeta.unplacedEvents ?? [],
        unusedInputs: preview.extractionMeta.unusedInputs ?? [],
        evidenceGaps: preview.extractionMeta.evidenceGaps ?? [],
        captureReadiness: preview.extractionMeta.captureReadiness ?? null,
        selfCheckNotes: preview.extractionMeta.selfCheckNotes ?? null,
      } as any).onConflictDoNothing();
    } catch (e) {
      req.log.warn({ err: e }, "Failed to store extraction meta (non-fatal)");
    }
  }

  let edgesCreated = 0;
  try {
    edgesCreated = await replaceProcessEdgesFromDrafts(engId, "asis", preview.graphEdgeDrafts, sourceStepIdToDbId);
  } catch (e) {
    req.log.warn({ err: e, engId, batchId: preview.batchId }, "Failed to persist process graph edges after data source import apply");
  }

  req.log.info({ engId, inserted: inserted.length, updated: updated.length, edgesCreated, batchId: preview.batchId }, "Data source import applied");

  res.json({
    steps: inserted,
    updatedSteps: updated,
    batchId: preview.batchId,
    applied: { inserted: inserted.length, updated: updated.length, edgesCreated },
  });
});

router.post("/capture/:engId/data-sources/correlate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { sourceIds } = req.body as { sourceIds?: number[] };

  const rawSources = await db.select().from(captureDataSourcesTable)
    .where(eq(captureDataSourcesTable.engagementId, engId));
  const sources = rawSources
    .filter(s => !sourceIds?.length || sourceIds.includes(s.id))
    .map(s => decryptFields(s, DS_FIELDS));

  if (sources.length < 2) {
    res.status(400).json({ error: "At least two data sources required for correlation" });
    return;
  }

  const sourceSummaries = sources.map((s, i) =>
    `SOURCE ${i + 1}: "${s.fileName}" (type: ${s.sourceType ?? "unknown"}, rows: ${s.rowCount ?? "?"})\nDescription: ${s.description ?? "N/A"}\nKey insights: ${s.keyInsights ?? "N/A"}\nWarnings: ${s.warnings ?? "none"}`
  ).join("\n\n---\n\n");

  const prompt = `You are a senior Process Intelligence consultant. A client has uploaded ${sources.length} data files for a process analysis engagement.

DATA SOURCES:
${sourceSummaries}

Your job is to analyse how these data sources relate to each other and what they collectively reveal.

Return valid JSON ONLY:
{
  "relationship": "How these data sources relate to each other — are they measuring the same process at different granularities? Different stages? Complementary perspectives?",
  "combinedInsights": "What can we learn by looking at ALL these sources together that we couldn't see from any one alone?",
  "conflicts": "Any contradictions, inconsistencies, or suspicious differences between the sources",
  "recommended_merge_approach": "If these sources should be merged into a single process view, how should they be combined?",
  "gaps": "What important process information is missing that these sources don't cover?",
  "confidence": "high|medium|low — overall confidence in the cross-source analysis"
}`;

  const raw = await generateText(
    "You are a process mining expert. Analyse relationships between multiple data sources. Return only valid JSON.",
    prompt,
    4096
  );

  let result: Record<string, unknown> = {};
  try {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) result = JSON.parse(m[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse correlation response" }); return;
  }

  res.json(result);
});

// ── TO-BE map: generate, iterate, version history ────────────────────────────

// ── Shared helpers ─────────────────────────────────────────────────────────────

function tobeEdgeDraftsAsProcessDrafts(edges: TobeGraphEdgeDraft[]): ProcessGraphEdgeDraft[] {
  return edges.map((edge) => ({
    fromSourceStepId: edge.fromSourceStepId,
    toSourceStepId: edge.toSourceStepId,
    label: edge.label,
    condition: edge.condition,
    pathType: edge.pathType,
    edgeType: edge.edgeType,
    confidence: edge.confidence,
    evidenceStatus: edge.evidenceStatus,
    linkedSourceIds: edge.linkedSourceIds,
    sourceGatewayId: edge.sourceGatewayId,
    sourceLoopId: edge.sourceLoopId,
    notes: edge.notes,
  }));
}

function normaliseStepNameForEdgeMatch(value: unknown): string {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

async function upsertTobeSteps(engId: number, tobeInput: any[] | Record<string, unknown>) {
  const graphPackage = normaliseTobeGraphPackage(tobeInput);
  const tobeStepDefs = graphPackage.steps;
  const existingTobeRaw = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")));
  const existingTobe = decryptMany(existingTobeRaw, STEP_FIELDS);
  const existingById = new Map<number, any>(existingTobe.map((step: any) => [step.id, step]));
  const confirmedEdges = await db.select().from(processEdgesTable)
    .where(and(
      eq(processEdgesTable.engagementId, engId),
      eq(processEdgesTable.layer, "tobe"),
      eq(processEdgesTable.evidenceStatus, "confirmed"),
    ));

  await db.delete(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId));
  await db.delete(processEdgesTable)
    .where(and(eq(processEdgesTable.engagementId, engId), eq(processEdgesTable.layer, "tobe")));
  await db.delete(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")));
  const inserted = await db.insert(processStepsTable).values(
    tobeStepDefs.map((s: any, i: number) => encryptFields({
      engagementId: engId,
      layer: "tobe" as const,
      stepName: String(s.stepName ?? "Step").slice(0, 120),
      stepType: ["task", "decision", "start", "end", "subprocess"].includes(s.stepType) ? s.stepType : "task",
      stepClass: s.isAutomationCandidate ? "automated" : "manual",
      ownerRole: s.ownerRole ?? null,
      swimlane: s.swimlane ?? s.ownerRole ?? null,
      description: s.description ?? null,
      systemTool: s.systemTool ?? null,
      isBottleneck: Boolean(s.isBottleneck),
      isRework: Boolean(s.isRework),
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
      evidenceStatus: s.evidenceStatus ?? "inferred",
      stepStatus: s.stepStatus ?? "inferred",
      aiGenerated: true,
      sortOrder: i,
    } as any, STEP_FIELDS))
  ).returning();

  const stepIdByKey = new Map<string, number>();
  const stepIdByName = new Map<string, number>();
  tobeStepDefs.forEach((step: any, index: number) => {
    const insertedStep = inserted[index];
    if (!insertedStep) return;
    stepIdByKey.set(getTobeStepKey(step, index), insertedStep.id);
    stepIdByKey.set(String(step.sourceStepId ?? ""), insertedStep.id);
    stepIdByKey.set(String(step.stepKey ?? ""), insertedStep.id);
    stepIdByName.set(normaliseStepNameForEdgeMatch(step.stepName), insertedStep.id);
  });

  for (let index = 0; index < tobeStepDefs.length; index += 1) {
    const step = tobeStepDefs[index];
    const parentKey = step.parentGatewayKey ?? step.parentGatewayStepKey ?? step.sourceGatewayId;
    const parentId = parentKey ? stepIdByKey.get(String(parentKey)) : null;
    if (parentId && inserted[index]?.id) {
      await db.update(processStepsTable)
        .set({ parentGatewayStepId: parentId } as any)
        .where(eq(processStepsTable.id, inserted[index].id));
    }
  }

  const sourceStepIdToDbId = new Map<string, number>();
  tobeStepDefs.forEach((step: any, index: number) => {
    const id = inserted[index]?.id;
    if (!id) return;
    for (const key of [
      getTobeStepKey(step, index),
      step.sourceStepId,
      step.stepKey,
      step.stepName,
    ]) {
      if (key != null && String(key).trim()) sourceStepIdToDbId.set(String(key), id);
    }
  });

  const generatedEdges = draftEdgesToInserts(engId, "tobe", tobeEdgeDraftsAsProcessDrafts(graphPackage.edges), sourceStepIdToDbId);
  const remappedConfirmedEdges: ProcessGraphEdgeInsert[] = confirmedEdges.flatMap((edge: any) => {
    const oldFrom = existingById.get(edge.fromStepId);
    const oldTo = existingById.get(edge.toStepId);
    if (!oldFrom || !oldTo) return [];
    const newFromId = stepIdByName.get(normaliseStepNameForEdgeMatch(oldFrom.stepName));
    const newToId = stepIdByName.get(normaliseStepNameForEdgeMatch(oldTo.stepName));
    if (!newFromId || !newToId || newFromId === newToId) return [];
    return [{
      engagementId: engId,
      layer: "tobe" as const,
      fromStepId: newFromId,
      toStepId: newToId,
      label: edge.label ?? null,
      condition: edge.condition ?? null,
      pathType: edge.pathType ?? "main",
      edgeType: edge.edgeType ?? "sequence",
      confidence: edge.confidence ?? null,
      evidenceStatus: "confirmed",
      linkedSourceIds: edge.linkedSourceIds ?? [],
      sourceGatewayId: edge.sourceGatewayId ?? null,
      sourceLoopId: edge.sourceLoopId ?? null,
      notes: edge.notes ?? "Preserved confirmed TO-BE edge after map regeneration.",
    }];
  });

  const seenEdgeKeys = new Set<string>();
  const tobeEdgesToInsert = [...remappedConfirmedEdges, ...generatedEdges].filter((edge) => {
    const key = processEdgeInsertKey(edge);
    if (seenEdgeKeys.has(key)) return false;
    seenEdgeKeys.add(key);
    return true;
  });

  const edgeCount = await insertProcessEdgesPreservingConfirmed(engId, "tobe", tobeEdgesToInsert);
  if (edgeCount === 0) {
    await rebuildInferredProcessEdges(engId, "tobe", decryptMany(inserted, STEP_FIELDS));
  }

  return db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")))
    .orderBy(asc(processStepsTable.sortOrder));
}

interface DeltaPayload {
  deltaStepsAdded?: number;
  deltaStepsRemoved?: number;
  deltaStepsAutomated?: number;
  deltaHandoffsReduced?: number;
  deltaEstimatedCycleTimeReduction?: string;
  deltaStepsMerged?: number;
  deltaControlsAdded?: number;
  deltaWaitStatesRemoved?: number;
  deltaReworkLoopsRemoved?: number;
  deltaModel?: Record<string, any>;
  optionType?: string;
  optionRationale?: string;
}

function computeDeltaModel(asiSteps: any[], tobeSteps: any[]): DeltaPayload {
  const asiContent = asiSteps.filter(s => !["start","end"].includes(s.stepType ?? "task"));
  const tobeContent = tobeSteps.filter(s => !["start","end"].includes(s.stepType ?? "task"));

  // Step name sets (normalised)
  const asiNames = new Set(asiContent.map(s => (s.stepName ?? "").toLowerCase().trim()));
  const tobeNames = new Set(tobeContent.map(s => (s.stepName ?? "").toLowerCase().trim()));

  const stepsAddedNames = tobeContent.filter(s => !asiNames.has((s.stepName ?? "").toLowerCase().trim())).map(s => s.stepName).filter(Boolean);
  const stepsRemovedNames = asiContent.filter(s => !tobeNames.has((s.stepName ?? "").toLowerCase().trim())).map(s => s.stepName).filter(Boolean);
  const automatedStepNames = tobeContent.filter(s => s.isAutomationCandidate).map(s => s.stepName).filter(Boolean);

  const deltaStepsAdded = stepsAddedNames.length;
  const deltaStepsRemoved = stepsRemovedNames.length;
  const deltaStepsAutomated = automatedStepNames.length;

  // Rework loops removed
  const asiRework = asiContent.filter(s => s.isRework).length;
  const tobeRework = tobeContent.filter(s => s.isRework).length;
  const deltaReworkLoopsRemoved = Math.max(0, asiRework - tobeRework);

  // Wait states removed (bottleneck flags as proxy)
  const asiWait = asiContent.filter(s => s.pathType === "wait" || s.isBottleneck).length;
  const tobeWait = tobeContent.filter(s => s.isBottleneck).length;
  const deltaWaitStatesRemoved = Math.max(0, asiWait - tobeWait);

  // Controls added (review/decision steps added in TO-BE not in AS-IS)
  const tobeDecisions = tobeContent.filter(s => s.stepType === "decision").length;
  const asiDecisions = asiContent.filter(s => s.stepType === "decision").length;
  const deltaControlsAdded = Math.max(0, tobeDecisions - asiDecisions);

  // Handoffs: count role-to-role transitions
  const countHandoffs = (steps: any[]) => {
    let h = 0;
    for (let i = 1; i < steps.length; i++) {
      const prev = steps[i-1].swimlane ?? steps[i-1].ownerRole ?? "";
      const curr = steps[i].swimlane ?? steps[i].ownerRole ?? "";
      if (prev && curr && prev !== curr) h++;
    }
    return h;
  };
  const asiHandoffs = countHandoffs(asiContent);
  const tobeHandoffs = countHandoffs(tobeContent);
  const deltaHandoffsReduced = Math.max(0, asiHandoffs - tobeHandoffs);

  // Systems
  const asiSystems = [...new Set(asiContent.map(s => s.systemTool).filter(Boolean))];
  const tobeSystems = [...new Set(tobeContent.map(s => s.systemTool).filter(Boolean))];
  const systemsRetained = asiSystems.filter(s => tobeSystems.includes(s));
  const systemsAdded = tobeContent.filter(s => s.systemTool && s.isExistingSystem === false).map(s => s.systemTool).filter((v, i, a) => a.indexOf(v) === i);
  const systemsRemoved = asiSystems.filter(s => !tobeSystems.includes(s));

  // Roles
  const asiRoles = [...new Set(asiContent.map(s => s.swimlane ?? s.ownerRole).filter(Boolean))];
  const tobeRoles = [...new Set(tobeContent.map(s => s.swimlane ?? s.ownerRole).filter(Boolean))];
  const rolesAffected = asiRoles.filter(r => !tobeRoles.includes(r));
  const rolesAdded = tobeRoles.filter(r => !asiRoles.includes(r));

  // Cycle time estimate (assumption-based)
  const removalRatio = asiContent.length > 0 ? stepsRemovedNames.length / asiContent.length : 0;
  const automationRatio = tobeContent.length > 0 ? deltaStepsAutomated / tobeContent.length : 0;
  const estimatedPctLow = Math.round(Math.max(5, (removalRatio * 35 + automationRatio * 40)));
  const estimatedPctHigh = Math.round(Math.min(75, estimatedPctLow + 15));
  const deltaEstimatedCycleTimeReduction = `${estimatedPctLow}–${estimatedPctHigh}%`;

  // Waits reduced — proxy: wait state steps removed + bottlenecks removed + handoffs reduced
  const waitsReduced = deltaWaitStatesRemoved + Math.round(deltaHandoffsReduced * 0.5);

  // Controls moved — controls that shift from end-to-end vs embedded (decision steps repositioned)
  const asiDecisionPositions = asiContent.map((s, i) => s.stepType === "decision" ? i / Math.max(1, asiContent.length) : null).filter(Boolean) as number[];
  const tobeDecisionPositions = tobeContent.map((s, i) => s.stepType === "decision" ? i / Math.max(1, tobeContent.length) : null).filter(Boolean) as number[];
  const controlsMoved = Math.abs(asiDecisionPositions.length - tobeDecisionPositions.length);

  // Touch reduction estimate — manual step reduction + automation
  const asiManual = asiContent.filter(s => !s.isAutomationCandidate && !s.systemTool).length;
  const tobeManual = tobeContent.filter(s => !s.isAutomationCandidate && !s.systemTool).length;
  const manualReduction = Math.max(0, asiManual - tobeManual);
  const estimatedTouchReductionPct = Math.round(Math.min(70, (manualReduction / Math.max(1, asiContent.length)) * 100 + deltaStepsAutomated * 8));
  const estimatedTouchReduction = estimatedTouchReductionPct > 0
    ? `${estimatedTouchReductionPct}% reduction in manual touchpoints`
    : "Minimal manual touch reduction in this option";

  // Quality/risk uplift
  const complianceStepsAdded = tobeContent.filter(s => (s.stepName ?? "").match(/audit|control|check|verify|compliance|review/i)).length;
  const qualityUpliftPct = Math.min(40, complianceStepsAdded * 5 + deltaStepsAutomated * 3);
  const estimatedQualityUplift = complianceStepsAdded > 0 || deltaStepsAutomated > 0
    ? `${qualityUpliftPct}% reduction in error rate`
    : "Marginal quality improvement through standardisation";
  const riskReductionPct = Math.min(50, deltaHandoffsReduced * 8 + deltaReworkLoopsRemoved * 10);
  const estimatedRiskReduction = deltaHandoffsReduced > 0 || deltaReworkLoopsRemoved > 0
    ? `${riskReductionPct}% reduction in handoff and rework risk`
    : "Low-to-medium risk reduction through process clarification";

  // Per-field confidence classification
  // measured = directly computed from step data (counts), estimated = ratio-based, assumption_based = no direct evidence
  const fieldConfidence = {
    stepsAdded: "measured",
    stepsRemoved: "measured",
    stepsAutomated: "measured",
    handoffsReduced: "measured",
    reworkLoopsRemoved: "measured",
    waitStatesRemoved: "estimated",
    waitsReduced: "estimated",
    controlsMoved: "estimated",
    cycleTimeReduction: "assumption_based",
    touchReduction: "assumption_based",
    qualityUplift: "assumption_based",
    riskReduction: "assumption_based",
  };

  return {
    deltaStepsAdded,
    deltaStepsRemoved,
    deltaStepsAutomated,
    deltaHandoffsReduced,
    deltaEstimatedCycleTimeReduction,
    deltaStepsMerged: 0,
    deltaControlsAdded,
    deltaWaitStatesRemoved,
    deltaReworkLoopsRemoved,
    deltaModel: {
      asIsStepCount: asiContent.length,
      tobeStepCount: tobeContent.length,
      stepsAddedNames,
      stepsRemovedNames,
      automatedStepNames,
      mergedStepCount: 0,
      rolesAffected,
      rolesAdded,
      systemsRetained,
      systemsAdded,
      systemsRemoved,
      handoffsAsis: asiHandoffs,
      handoffsTobe: tobeHandoffs,
      waitsReduced,
      controlsMoved,
      estimatedTouchReduction,
      estimatedQualityUplift,
      estimatedRiskReduction,
      fieldConfidence,
      measurementConfidence: "assumption_based",
      computedAt: new Date().toISOString(),
    },
  };
}

async function saveIteration(engId: number, steps: any[], label: string, notes: string, prompt?: string, delta?: DeltaPayload) {
  // Decrypt steps before storing in JSONB so iterations contain plaintext
  const plainSteps = steps.map((s: any) => {
    try { return decryptFields(s, STEP_FIELDS); } catch { return s; }
  });
  const existing = await db.select().from(tobeIterationsTable)
    .where(eq(tobeIterationsTable.engagementId, engId));
  const versionNumber = existing.length + 1;
  const autoCount = plainSteps.filter((s: any) => s.isAutomationCandidate).length;
  const [iter] = await db.insert(tobeIterationsTable).values({
    engagementId: engId,
    versionNumber,
    label,
    notes,
    prompt: prompt ?? null,
    steps: plainSteps as any,
    statsSummary: { stepsTotal: plainSteps.length, autoCount, bottlenecks: plainSteps.filter((s: any) => s.isBottleneck).length } as any,
    ...(delta ?? {}),
  }).returning();
  return iter;
}

const TOBE_STEP_SCHEMA = `[
  {
    "stepKey": "stable snake_case key used by graph edges, e.g. validate_inputs or document_exception_path",
    "stepName": "Concise name (max 5 words, no parentheses)",
    "stepType": "task|decision|start|end",
    "ownerRole": "Role name",
    "swimlane": "Department or Role",
    "description": "Plain-English explanation of exactly what happens in this step and how it works in the future state (2-3 sentences for the client to read)",
    "systemTool": "Tool or system name used in this step (existing system kept from AS-IS, or recommended new system) — null if no system",
    "isExistingSystem": true,
    "isBottleneck": false,
    "isRework": false,
    "isAutomationCandidate": true,
    "isValueAdd": true,
    "pathType": "main|exception|rework|escalation|dropoff|handoff",
    "pathLabel": "null for main path, otherwise the branch label such as Missing documents, EDD required, Rework required, Drop-off",
    "parentGatewayKey": "stepKey of the decision/gateway that routes into this branch, or null",
    "branchLabels": { "primary": "Standard path", "alternate": "Exception path" },
    "terminatesPath": false,
    "improvementNote": "One sentence explaining what this step improves or fixes compared to the old process — null for start/end steps",
    "improvementRationale": "One sentence naming the specific root cause title (from ROOT CAUSES above) this step directly resolves, and the expected benefit — e.g. 'Resolves [Weak Approval Governance] root cause by introducing a single accountable reviewer, expected to reduce approval cycle time by 30-50%' — null for start/end steps or steps with no direct root cause link"
  }
]`;

const TOBE_GRAPH_SCHEMA = `{
  "steps": ${TOBE_STEP_SCHEMA},
  "edges": [
    {
      "fromKey": "stepKey of the source step",
      "toKey": "stepKey of the target step",
      "label": "Visible connector label or null",
      "condition": "Routing condition or null",
      "pathType": "main|exception|rework|escalation|dropoff|handoff",
      "edgeType": "sequence|decision_path|loop_back|escalation|termination|handoff"
    }
  ]
}`;

function parseTobeGraphResponse(raw: string): Record<string, unknown> | any[] | null {
  const objectParsed = safeParseModelJson<Record<string, unknown>>(raw, {
    expectedRoot: "object",
    contextLabel: "TO-BE graph",
  });
  if (objectParsed.ok && Array.isArray((objectParsed.value as any).steps)) {
    return objectParsed.value;
  }

  const arrayParsed = safeParseModelJson<any[]>(raw, {
    expectedRoot: "array",
    contextLabel: "TO-BE step list",
  });
  if (arrayParsed.ok) return arrayParsed.value;

  return null;
}

// ── GET tobe map (current steps + iterations list) ────────────────────────────

router.get("/design/:engId/tobe-map", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [rawSteps, iterations] = await Promise.all([
    db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")))
      .orderBy(asc(processStepsTable.sortOrder)),
    db.select().from(tobeIterationsTable)
      .where(eq(tobeIterationsTable.engagementId, engId))
      .orderBy(asc(tobeIterationsTable.versionNumber)),
  ]);
  res.json({ steps: decryptMany(rawSteps, STEP_FIELDS), iterations });
});

// ── POST manually add a TO-BE step ─────────────────────────────────────────────

router.post("/design/:engId/tobe-map/steps", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { stepName, description } = req.body as { stepName?: string; description?: string };
  const existing = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")));
  const sortOrder = existing.length;
  const [step] = await db.insert(processStepsTable).values(encryptFields({
    engagementId: engId,
    layer: "tobe",
    stepName: stepName ?? "New Step",
    description: description ?? null,
    stepClass: "manual",
    stepType: "task",
    sortOrder,
  } as any, STEP_FIELDS)).returning();
  await rebuildInferredProcessEdges(engId, "tobe");
  res.status(201).json(decryptFields(step, STEP_FIELDS));
});

// ── DELETE a TO-BE step manually ────────────────────────────────────────────────

router.delete("/design/:engId/tobe-map/steps/:stepId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const stepId = parseInt(Array.isArray(req.params.stepId) ? req.params.stepId[0] : req.params.stepId, 10);
  await db.delete(processStepsTable).where(eq(processStepsTable.id, stepId));
  await rebuildInferredProcessEdges(engId, "tobe");
  res.sendStatus(204);
});

// ── POST generate initial TO-BE from AS-IS ─────────────────────────────────────

router.post("/design/:engId/tobe-map/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId, req.user!.role)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }

  try {
  const rawAsis = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));
  const asiSteps = decryptMany(rawAsis, STEP_FIELDS);

  if (asiSteps.length === 0) { res.status(400).json({ error: "No AS-IS steps captured yet" }); return; }

  const selectedApproach = await fetchSelectedApproach(engId);
  const tobeApproachBlock = selectedApproach ? buildTobeMapApproachBlock(selectedApproach) : "";

  const currentTobe = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")));
  if (currentTobe.length > 0) {
    await saveIteration(engId, currentTobe, "Auto-saved before regeneration", "Previous TO-BE saved automatically");
  }

  const [rawContext, rawResearch, rawProcCtx, rawVariants, rawRootCauses, rawTraces] = await Promise.all([
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId)),
    db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)),
    db.select().from(variantsTable).where(eq(variantsTable.engagementId, engId)),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
    db.select().from(tracesTable).where(eq(tracesTable.engagementId, engId)),
  ]);
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const marketResearch = rawResearch[0] ? decryptFields(rawResearch[0], RESEARCH_FIELDS) : null;
  const procCtx = rawProcCtx[0] ? decryptFields(rawProcCtx[0], PROC_CONTEXT_FIELDS) : null;
  const variants = rawVariants;
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS_DECRYPT);
  const traces = rawTraces;

  const stepsText = asiSteps.map((s, i) =>
    `${i + 1}. role="${s.swimlane ?? s.ownerRole ?? "Process"}" name="${s.stepName}" type="${s.stepType}" system="${s.systemTool ?? "none"}" bottleneck=${s.isBottleneck} rework=${s.isRework} autoCandidate=${s.isAutomationCandidate} evidenceStatus="${s.evidenceStatus ?? "inferred"}"`
  ).join("\n");

  const asIsSystems = [...new Set(asiSteps.map(s => s.systemTool).filter(Boolean))];
  const existingSystemsStr = asIsSystems.length > 0
    ? `EXISTING SYSTEMS ALREADY IN USE: ${asIsSystems.join(", ")}`
    : "";

  const clientCtxStr = context ? [
    context.targetProcess      && `TARGET PROCESS: ${context.targetProcess}`,
    context.sector             && `SECTOR: ${context.sector}`,
    context.companySize        && `COMPANY SIZE: ${context.companySize}`,
    context.geography          && `GEOGRAPHY: ${context.geography}`,
    context.systemsInUse       && `SYSTEMS IN USE (from discovery): ${context.systemsInUse}`,
    context.constraints        && `CONSTRAINTS / BUDGET: ${context.constraints}`,
    context.successCriteria    && `SUCCESS CRITERIA: ${context.successCriteria}`,
    context.previousAttempts   && `PREVIOUS ATTEMPTS: ${context.previousAttempts}`,
    context.problemStatement   && `PROBLEM STATEMENT: ${context.problemStatement}`,
  ].filter(Boolean).join("\n") : "";

  // Build trace/variant intelligence block
  const traceIntelBlock = (() => {
    if (!traces.length) return "";
    const mainTrace = traces.filter(t => t.pathType === "main_path");
    const exceptionTraces = traces.filter(t => t.pathType === "exception_path");
    const reworkTraces = traces.filter(t => t.pathType === "rework_loop");
    const avgDuration = traces.filter(t => t.durationSeconds).reduce((s, t) => s + (t.durationSeconds ?? 0), 0) / Math.max(1, traces.filter(t => t.durationSeconds).length);
    const lines = [
      `TRACE INTELLIGENCE (${traces.length} traces observed):`,
      mainTrace.length ? `  Main path: ${mainTrace.length} cases` : null,
      exceptionTraces.length ? `  Exception paths: ${exceptionTraces.length} cases` : null,
      reworkTraces.length ? `  Rework loops: ${reworkTraces.length} cases` : null,
      avgDuration > 0 ? `  Average cycle time: ${Math.round(avgDuration / 60)} minutes` : null,
    ].filter(Boolean);
    if (variants.length > 0) {
      lines.push("PROCESS VARIANTS:");
      for (const v of variants as any[]) {
        const intentTag = v.variantIntent ? ` [${v.variantIntent}]` : "";
        const elimTag = v.shouldBeEliminated ? " — SHOULD BE ELIMINATED IN TO-BE" : "";
        const mgmtTag = v.isKnownToManagement === false ? " — NOT KNOWN TO MANAGEMENT" : "";
        lines.push(`  - ${v.name}${intentTag} (${Math.round((v.frequency ?? 0) * 100)}% of cases): ${v.description ?? ""}${elimTag}${mgmtTag}`);
        if (v.variantNote) lines.push(`    Note: ${v.variantNote}`);
      }
    }
    return lines.join("\n");
  })();

  // Build root cause block for TO-BE grounding (enriched)
  const rootCauseBlock = rootCauses.length > 0
    ? `ROOT CAUSES TO ADDRESS IN TO-BE DESIGN (each TO-BE step that addresses one must cite it explicitly in improvementRationale):\n${rootCauses.map(rc => [
        `  - [${(rc.severity ?? "medium").toUpperCase()} — ${(rc as any).rootCauseCategory ?? "unknown"}] ${rc.title}`,
        rc.description ? `    Description: ${rc.description}` : null,
        (rc as any).symptomDescription ? `    Observable symptom: ${(rc as any).symptomDescription}` : null,
        rc.whyChain ? `    Why-chain: ${rc.whyChain}` : null,
        (rc as any).opportunitySize ? `    Opportunity: ${(rc as any).opportunitySize}` : null,
        (rc as any).expectedKpiEffect ? `    Expected KPI effect: ${(rc as any).expectedKpiEffect}` : null,
        (rc as any).linkedStepNames ? `    Linked AS-IS steps: ${(rc as any).linkedStepNames}` : null,
      ].filter(Boolean).join("\n")).join("\n\n")}`
    : "";

  // Build scope boundary block (discovery + PDP scope data merged)
  const scopeLines: string[] = [];
  if ((context as any)?.scopeInScope)       scopeLines.push(`IN SCOPE: ${(context as any).scopeInScope}`);
  if ((context as any)?.scopeOutOfScope)    scopeLines.push(`OUT OF SCOPE: ${(context as any).scopeOutOfScope}`);
  if ((context as any)?.scopeBoundaryNotes) scopeLines.push(`BOUNDARY NOTES: ${(context as any).scopeBoundaryNotes}`);
  if ((procCtx as any)?.scopeBoundaries)    scopeLines.push(`PROCESS SCOPE BOUNDARIES: ${(procCtx as any).scopeBoundaries}`);
  if ((procCtx as any)?.inScope)            scopeLines.push(`PDP IN SCOPE: ${(procCtx as any).inScope}`);
  if ((procCtx as any)?.outOfScope)         scopeLines.push(`PDP OUT OF SCOPE: ${(procCtx as any).outOfScope}`);
  const scopeConstraintBlock = scopeLines.length > 0
    ? `SCOPE CONSTRAINTS — the TO-BE design must not introduce steps, systems, or roles that fall outside these boundaries:\n${scopeLines.join("\n")}\n\nCRITICAL: Do NOT include any process step, automation, or system recommendation that touches the OUT OF SCOPE areas above. Any step that would cross a scope boundary must be replaced with a handoff or interface note.`
    : "";

  // Build PDP constraints block
  const pdpBlock = procCtx ? [
    (procCtx as any).complianceRequirements && `COMPLIANCE REQUIREMENTS: ${(procCtx as any).complianceRequirements}`,
    (procCtx as any).currentKPIs && `CURRENT KPIs: ${(procCtx as any).currentKPIs}`,
    (procCtx as any).targetKPIs && `TARGET KPIs: ${(procCtx as any).targetKPIs}`,
    (procCtx as any).accountableOwner && `ACCOUNTABLE OWNER: ${(procCtx as any).accountableOwner}`,
  ].filter(Boolean).join("\n") : "";

  const prompt = `You are a senior process improvement consultant with 50 years of experience. Use British English throughout.
${tobeApproachBlock}

Design a TO-BE process that strictly follows the programme approach above. The level of automation, number of steps eliminated, and technology recommendations must all be consistent with the chosen approach.

Your design MUST directly address the root causes and variant patterns identified below. Ground every significant TO-BE change in a specific AS-IS problem.

CLIENT CONTEXT:
${clientCtxStr || "No context provided."}
${existingSystemsStr ? "\n" + existingSystemsStr : ""}
${marketResearch?.technologyLandscape ? `\nTECHNOLOGY LANDSCAPE FOR THIS SECTOR:\n${marketResearch.technologyLandscape}` : ""}
${marketResearch?.bestPractices ? `\nBEST PRACTICES:\n${marketResearch.bestPractices}` : ""}
${pdpBlock ? `\n${pdpBlock}` : ""}
${scopeConstraintBlock ? `\n${scopeConstraintBlock}` : ""}

${traceIntelBlock ? `\n${traceIntelBlock}\n` : ""}
${rootCauseBlock ? `\n${rootCauseBlock}\n` : ""}

AS-IS STEPS (${asiSteps.length} steps — evidence status shown):
${stepsText}

Design an optimised TO-BE process. For each step provide:

1. DESCRIPTION: 2-3 plain-English sentences explaining exactly how this step works in the future state. Write for a business client, not a technologist. Where this step directly addresses a root cause or symptom, say so explicitly.

2. SYSTEM TOOL: Follow the SYSTEM TOOL RULES for this programme approach (stated above). ${selectedApproach === "lean"
  ? "You MUST only use tools from the EXISTING SYSTEMS list. If no existing tool is appropriate for a step, use 'none'. Do NOT introduce any new tool names."
  : selectedApproach === "practical"
  ? "Prefer existing systems. Only recommend a new tool for 1–3 high-impact steps where existing tools are fundamentally inadequate — it must be a commonly available, affordable product suitable for this client's size."
  : "Recommend specific named products appropriate for this client's sector, size, and complexity. Every new tool must be justified by a specific AS-IS problem."}
   - Set isExistingSystem=true if the tool was in the existing systems list; false if newly recommended.

3. IMPROVEMENT NOTE: One sentence naming which root cause, symptom, or variant pattern this step directly resolves, and what benefit it delivers. Be specific — reference the symptom or root cause. (null for start/end steps).

4. IMPROVEMENT RATIONALE: Cite the EXACT root cause title from the ROOT CAUSES list above that this step resolves. Include the expected benefit from the opportunitySize or expectedKpiEffect data. (null for start/end steps or steps not directly linked to a root cause).

5. BRANCHING: Where the AS-IS evidence shows missing information, rejection, EDD/escalation, rework, waiting/chasing, or drop-off, design these as controlled branch paths with graph edges. Do not flatten exception work into the main sequence.

Return ONLY a valid JSON object matching this shape: ${TOBE_GRAPH_SCHEMA}

Rules: Start with "start" step, end with "end" step, 6–24 steps total. Use edgeType="loop_back" for rework loops, edgeType="termination" for drop-off endings, and pathType="escalation" for EDD/senior-review routes. Return JSON only.`;

  const raw = await generateText("You are a process improvement expert. Return only valid JSON.", prompt, 4096);
  const tobePayload = parseTobeGraphResponse(raw);
  if (!tobePayload) { res.status(500).json({ error: "AI did not return a valid TO-BE graph" }); return; }
  const tobeStepDefs = Array.isArray(tobePayload) ? tobePayload : ((tobePayload as any).steps ?? []);

  const newSteps = await upsertTobeSteps(engId, tobePayload);

  // Compute full delta model comparing AS-IS to generated TO-BE
  const delta = computeDeltaModel(asiSteps, tobeStepDefs);

  const iterations = await db.select().from(tobeIterationsTable).where(eq(tobeIterationsTable.engagementId, engId));
  const versionNumber = iterations.length + 1;
  await saveIteration(engId, newSteps, `v${versionNumber} — Initial AI generation`, `Generated from ${asiSteps.length} AS-IS steps with ${rootCauses.length} root causes and ${variants.length} variants`, undefined, delta);

  const allIterations = await db.select().from(tobeIterationsTable)
    .where(eq(tobeIterationsTable.engagementId, engId))
    .orderBy(asc(tobeIterationsTable.versionNumber));

  res.json({ steps: decryptMany(newSteps, STEP_FIELDS), iterations: allIterations });
  } catch (err: any) {
    console.error("TO-BE map generate error:", err);
    res.status(500).json({ error: err?.message ?? "Failed to generate TO-BE map" });
  }
});

// ── POST iterate — refine TO-BE with AI based on user instruction ─────────────

router.post("/design/:engId/tobe-map/iterate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { instruction } = req.body as { instruction: string };
  if (!instruction?.trim()) { res.status(400).json({ error: "instruction is required" }); return; }

  const rawCurrentSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")))
    .orderBy(asc(processStepsTable.sortOrder));

  if (rawCurrentSteps.length === 0) { res.status(400).json({ error: "No TO-BE map exists yet — generate one first" }); return; }
  const currentSteps = decryptMany(rawCurrentSteps, STEP_FIELDS);

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const iterApproach = await fetchSelectedApproach(engId);
  const iterApproachBlock = iterApproach ? buildApproachBlock(iterApproach, "design") : "";

  const currentText = currentSteps.map((s, i) =>
    `${i + 1}. [${s.swimlane ?? s.ownerRole ?? "Process"}] ${s.stepName} (${s.stepType})${s.isAutomationCandidate ? " ⚡" : ""}${s.systemTool ? " via " + s.systemTool : ""}`
  ).join("\n");

  const prompt = `You are a senior process improvement consultant. Use British English throughout.
${iterApproachBlock}

CURRENT TO-BE PROCESS (${currentSteps.length} steps):
${currentText}

${context ? `TARGET PROCESS: ${context.targetProcess ?? "N/A"}\nSUCCESS CRITERIA: ${context.successCriteria ?? "N/A"}` : ""}

USER REFINEMENT INSTRUCTION:
"${instruction}"

Apply the instruction to refine the TO-BE process, keeping changes consistent with the programme approach above. Make targeted changes while keeping what's already good.
For each step include a clear description (2-3 sentences, written for the client), the systemTool (with isExistingSystem=true if kept from before, false if newly recommended), and an improvementNote explaining what is better (null for start/end).
Preserve or improve branch paths for exceptions, rework, escalation/EDD and drop-off. Return graph edges so the TO-BE map can draw these branches cleanly.
Return the full updated TO-BE process as ONLY a valid JSON object: ${TOBE_GRAPH_SCHEMA}

Rules: Keep "start" and "end" steps, 6–24 steps total. Return JSON only.`;

  const raw = await generateText("You are a process improvement expert. Apply the given refinement instruction. Return only valid JSON.", prompt, 4096);
  const tobePayload = parseTobeGraphResponse(raw);
  if (!tobePayload) { res.status(500).json({ error: "AI did not return a valid TO-BE graph" }); return; }

  await saveIteration(engId, rawCurrentSteps, `Saved before refinement`, `Prior to: "${instruction.slice(0, 80)}"`, instruction);

  const newSteps = await upsertTobeSteps(engId, tobePayload);

  const allIter = await db.select().from(tobeIterationsTable).where(eq(tobeIterationsTable.engagementId, engId));
  await saveIteration(engId, newSteps, `v${allIter.length + 1} — AI refined`, `"${instruction.slice(0, 100)}"`, instruction);

  const allIterations = await db.select().from(tobeIterationsTable)
    .where(eq(tobeIterationsTable.engagementId, engId))
    .orderBy(asc(tobeIterationsTable.versionNumber));

  res.json({ steps: decryptMany(newSteps, STEP_FIELDS), iterations: allIterations });
});

// ── GET iterations list ───────────────────────────────────────────────────────
router.get("/design/:engId/tobe-map/iterations", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const iterations = await db.select().from(tobeIterationsTable)
    .where(eq(tobeIterationsTable.engagementId, engId))
    .orderBy(asc(tobeIterationsTable.versionNumber));
  res.json({ iterations });
});

// ── POST restore an iteration ─────────────────────────────────────────────────
router.post("/design/:engId/tobe-map/iterations/:iterId/restore", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const iterId = parseInt(Array.isArray(req.params.iterId) ? req.params.iterId[0] : req.params.iterId, 10);

  const [iteration] = await db.select().from(tobeIterationsTable)
    .where(and(eq(tobeIterationsTable.id, iterId), eq(tobeIterationsTable.engagementId, engId)));
  if (!iteration) { res.status(404).json({ error: "Iteration not found" }); return; }

  const currentSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")));
  if (currentSteps.length > 0) {
    await saveIteration(engId, currentSteps, "Auto-saved before restore", `Saved before restoring ${iteration.label}`);
  }

  // Iteration steps are stored as plaintext (decrypted), pass directly to upsertTobeSteps
  const stepsToRestore = iteration.steps as any[];
  const newSteps = await upsertTobeSteps(engId, stepsToRestore);

  const allIterations = await db.select().from(tobeIterationsTable)
    .where(eq(tobeIterationsTable.engagementId, engId))
    .orderBy(asc(tobeIterationsTable.versionNumber));

  res.json({ steps: decryptMany(newSteps, STEP_FIELDS), iterations: allIterations });
});

// ═══════════════════════════════════════════════════════════════════════════════
// PROCESS CONTEXT BRIEF — Foundational context before deep analysis
// ═══════════════════════════════════════════════════════════════════════════════

const PROC_CONTEXT_FIELDS = [
  "processName","processDescription","caseObject","caseIdType","processTrigger","endState","successOutcome",
  "teamsInvolved","systemsInUse","knownPainPoints","normalPathSummary","exceptionPathSummary",
  // Scope definition (Process Definition Pack)
  "scopeBoundaries","inScope","outOfScope","evidenceGaps","complianceRequirements",
  // Extended PDP fields
  "processCategory","secondaryObjects","objectRelationships",
  "accountableOwner","approversReviewers","manualToolsUsed","supportingDocuments",
  "currentKPIs","targetKPIs",
  "missingRolesToInterview","missingSystemsToCapture","missingDocumentsToCollect",
] as const;

// GET — retrieve context brief for engagement
router.get("/capture/:engId/context", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  const rows = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)).limit(1);
  if (!rows.length) { res.json({ context: null }); return; }
  res.json({ context: decryptFields(rows[0], PROC_CONTEXT_FIELDS) });
});

// POST — create or upsert context brief
router.post("/capture/:engId/context", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  const existing = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)).limit(1);
  const payload = { engagementId: engId, ...req.body } as any;
  const encrypted = encryptFields(payload, PROC_CONTEXT_FIELDS);
  if (existing.length) {
    const [updated] = await db.update(processContextTable).set(encrypted).where(eq(processContextTable.engagementId, engId)).returning();
    res.json({ context: decryptFields(updated, PROC_CONTEXT_FIELDS) });
  } else {
    const [created] = await db.insert(processContextTable).values(encrypted).returning();
    res.status(201).json({ context: decryptFields(created, PROC_CONTEXT_FIELDS) });
  }
});

// PATCH — partial update of context
router.patch("/capture/:engId/context", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  const body = req.body as Record<string, unknown>;
  // Input length limits — prevent cost abuse via oversized AI prompt injections
  const textLimits: Record<string, number> = {
    processName: 200,
    problemStatement: 3000,
    painPoints: 3000,
    businessDescription: 3000,
    knownPainPoints: 3000,
  };
  for (const [field, limit] of Object.entries(textLimits)) {
    const val = body[field];
    if (typeof val === "string" && val.length > limit) {
      res.status(400).json({ error: `${field} must be ${limit} characters or fewer` });
      return;
    }
  }
  const encrypted = encryptFields(body as any, PROC_CONTEXT_FIELDS);
  const rows = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)).limit(1);
  if (!rows.length) {
    const [created] = await db.insert(processContextTable).values(encryptFields({ engagementId: engId, ...req.body } as any, PROC_CONTEXT_FIELDS)).returning();
    res.json({ context: decryptFields(created, PROC_CONTEXT_FIELDS) });
    return;
  }
  const [updated] = await db.update(processContextTable).set(encrypted).where(eq(processContextTable.engagementId, engId)).returning();
  res.json({ context: decryptFields(updated, PROC_CONTEXT_FIELDS) });
});

// POST — AI-driven domain template prefill
router.post("/capture/:engId/context/prefill", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  const { template } = req.body as { template: string };
  const TEMPLATES: Record<string, any> = {
    client_onboarding: { processName: "Client Onboarding", caseObject: "client", processTrigger: "New client signup or referral received", endState: "Client is fully onboarded, account active, first transaction completed", teamsInvolved: "Sales, Compliance, Operations, Finance", systemsInUse: "CRM, KYC system, Core banking/ERP, Email", knownPainPoints: "Manual document collection, compliance delays, multiple system re-entry", normalPathSummary: "Client applies → ID verified → account created → client briefed → first transaction", exceptionPathSummary: "Missing documents, failed KYC, credit rejection, compliance hold" },
    complaint_handling: { processName: "Complaint Handling", caseObject: "complaint", processTrigger: "Customer submits complaint via phone, email, or portal", endState: "Complaint resolved and closed, customer notified of outcome", teamsInvolved: "Customer Service, Compliance, Operations, Management", systemsInUse: "CRM, Ticketing system, Email, Complaints register", knownPainPoints: "Slow investigation, unclear ownership, regulatory time limits, repeat complaints", normalPathSummary: "Complaint received → acknowledged → investigated → resolved → closed", exceptionPathSummary: "Escalation to regulator, legal involvement, compensation required, re-opened complaints" },
    invoice_approval: { processName: "Invoice Approval", caseObject: "invoice", processTrigger: "Invoice received from supplier", endState: "Invoice approved and paid, supplier notified", teamsInvolved: "Accounts Payable, Finance, Department Manager, Procurement", systemsInUse: "ERP/finance system, Email, Approval portal", knownPainPoints: "Missing PO numbers, late approvals, duplicate invoices, manual matching", normalPathSummary: "Invoice received → matched to PO → approved by manager → payment scheduled → paid", exceptionPathSummary: "No PO, disputed amount, wrong supplier, duplicate detected, payment blocked" },
    support_ticket: { processName: "Support Ticket Handling", caseObject: "ticket", processTrigger: "Customer raises support request", endState: "Issue resolved and ticket closed", teamsInvolved: "Support L1, Support L2, Engineering, Customer Success", systemsInUse: "Helpdesk/ticketing, CRM, Internal knowledge base, Email", knownPainPoints: "Slow first response, re-assignment delays, missing context, repeat contacts", normalPathSummary: "Ticket raised → triaged → assigned → investigated → resolved → closed", exceptionPathSummary: "Escalation to L2/L3, product bug found, SLA breach, customer dissatisfied" },
    recruitment: { processName: "Recruitment Pipeline", caseObject: "candidate", processTrigger: "Job requisition approved", endState: "Offer accepted and start date confirmed", teamsInvolved: "HR, Hiring Manager, Recruitment, Finance", systemsInUse: "ATS, LinkedIn, HR system, Email", knownPainPoints: "Long time-to-hire, interview scheduling, feedback delays, offer rejections", normalPathSummary: "JD published → applications screened → interviews → offer → background check → start", exceptionPathSummary: "Candidate withdraws, interviews rescheduled, offer rejected, role re-scoped" },
    case_intake: { processName: "Case / Matter Intake", caseObject: "matter", processTrigger: "New matter enquiry or instruction received", endState: "Matter opened, client onboarded, work commenced", teamsInvolved: "Reception, Fee Earner, Compliance, Finance, Support", systemsInUse: "Practice management system, CRM, Email, Document management", knownPainPoints: "Conflict checks, AML compliance, missing client information, slow partner approval", normalPathSummary: "Enquiry received → conflict check → terms sent → client verified → matter opened", exceptionPathSummary: "Conflict detected, AML failure, client non-responsive, terms disputed" },
    wealth_management_onboarding: { processName: "Client Onboarding — Wealth Management", caseObject: "client", processTrigger: "New client referral received or prospect enquiry confirmed", endState: "Client fully onboarded: account active, portfolio constructed, first investment placed, client added to review schedule", teamsInvolved: "Adviser, Paraplanner, Compliance, Administration, Platform Operations", systemsInUse: "Back-office system (Intelliflo/Xplan/CURO), KYC/AML tool (SmartSearch/Veriphy/Encompass), Investment platform (Transact/Fidelity/Quilter/Nucleus), CRM, Document management, Email", knownPainPoints: "Manual document collection, slow KYC/AML checks, suitability documentation gaps, platform application delays, adviser chasing own cases, compliance queue bottlenecks, no single case owner, Consumer Duty audit trail gaps", normalPathSummary: "Referral/enquiry received → Initial fact-find with adviser → Risk profile and suitability assessment → ID and AML verification → Terms of Business issued and signed → Investment recommendation and portfolio construction → Compliance sign-off → Platform application submitted → Account opened → Assets transferred or initial investment placed → Onboarding complete, client added to review cycle", exceptionPathSummary: "Missing or expired ID documents → PEP or adverse media flag triggered → Failed AML screening requiring enhanced due diligence → Suitability concerns raised by compliance → Client non-responsive or slow to return documents → Previous provider transfer delays → Platform technical issues → Client disputes Terms of Business → Complex estate or trust structure requiring legal review", complianceRequirements: "FCA Consumer Duty — consumer support outcome: no unnecessary friction or delay. COBS 9 suitability requirements: documented assessment for each client. AML regulations: CDD/EDD obligations. SMCR: named Senior Manager accountable for onboarding process quality. Financial Services and Markets Act 2000.", currentKPIs: "Average days from enquiry to fully onboarded client; % of cases meeting internal SLA; % of cases with complete suitability documentation at first pass; Compliance hold rate; Re-work rate on ID/AML checks", targetKPIs: "Reduce average onboarding time to 8 working days; 100% suitability documentation compliance at point of advice; Zero FCA findings related to onboarding quality; Client satisfaction score ≥ 4.5/5 at onboarding completion" },
    ifa_complaint_handling: { processName: "Complaint Handling — IFA / Wealth", caseObject: "complaint", processTrigger: "Client raises a complaint verbally, in writing, by email, or via portal", endState: "Complaint fully investigated, decision communicated to client in writing, case closed on complaints register, root cause recorded", teamsInvolved: "Client Services / Reception, Compliance, Adviser, Senior Management, Finance (if redress required)", systemsInUse: "Complaints register (dedicated system or spreadsheet), CRM, Email, File management system", knownPainPoints: "Multiple intake channels with no single triage point, unclear ownership once complaint is logged, breach of FCA 3-day acknowledgement SLA, inconsistent investigation quality, manual register updates, FOS referrals that should have been resolved internally, no root cause analysis feeding back into process improvement", normalPathSummary: "Complaint received (any channel) → Logged on complaints register → Acknowledgement letter sent within 3 business days → Complaint owner assigned → Investigation (file review, adviser statement, systems check) → Draft response reviewed by compliance → Final response issued → Case closed on register → Root cause recorded", exceptionPathSummary: "Complaint requires extension beyond 8 weeks (must notify client and FCA) → Client refers to Financial Ombudsman Service → Complaint involves potential regulatory breach requiring FCA notification → Compensation or redress required → Adviser subject of complaint is no longer with the firm → Complaint involves third-party platform or provider", complianceRequirements: "FCA DISP sourcebook: acknowledge within 3 business days, resolve within 8 weeks. Consumer Duty: complaints data must inform product and service reviews. SMCR: named accountable Senior Manager. FOS referral rights must be communicated. Financial Services and Markets Act 2000.", currentKPIs: "% of complaints acknowledged within 3 business days; % resolved within 8 weeks; FOS referral rate; FOS uphold rate; Average resolution time; Complaint volume by category; Repeat complaint rate", targetKPIs: "100% acknowledgement within 3 business days; 95%+ resolution within 8 weeks; FOS uphold rate below 30%; Root cause categories feeding into quarterly process review" },
    kyc_periodic_review: { processName: "KYC Periodic Review", caseObject: "client record", processTrigger: "Periodic review date reached (annual, biennial, or triennial based on risk rating) OR trigger event (change in circumstances, adverse media hit, transaction alert)", endState: "KYC record updated and verified, risk rating confirmed or revised, screening completed, enhanced due diligence completed where required, record signed off by designated person", teamsInvolved: "Compliance / KYC Team, Relationship Manager / Adviser, Senior Manager (for EDD sign-off), Operations", systemsInUse: "KYC/AML screening tool (SmartSearch/Veriphy/Encompass/ComplyAdvantage), Back-office or CRM system, Document management, Email", knownPainPoints: "Backlog of overdue reviews, unclear decision process when screening returns adverse results, clients slow to provide updated documents, no systematic tracking of review cycle, EDD cases sitting unresolved, inconsistent risk rating methodology, manual re-entry of data between screening tool and back-office", normalPathSummary: "Review due date triggered → Client contacted for updated information → Documents collected → Screening database run (PEP, sanctions, adverse media) → Risk rating assessed → Standard CDD: record updated, sign-off obtained → Record marked reviewed with next review date set", exceptionPathSummary: "Client non-responsive after three contact attempts → Screening returns PEP match: enhanced due diligence required → Adverse media hit: investigate and document decision → Risk rating elevated: senior manager sign-off required → Suspicious activity identified: SAR consideration → Relationship to be exited: off-boarding process triggered", complianceRequirements: "Money Laundering Regulations 2017 (as amended): CDD and EDD obligations. FCA SYSC: systems and controls for financial crime. Joint Money Laundering Steering Group (JMLSG) guidance. Proceeds of Crime Act 2002: SAR obligations. SMCR: nominated MLRO accountable.", currentKPIs: "% of client records reviewed on time; Average days overdue for backlog cases; % of screening hits requiring EDD; EDD resolution time; % of cases with complete documentation at point of sign-off", targetKPIs: "Zero client records more than 30 days overdue; EDD cases resolved within 10 working days; 100% of screening hits with documented decision rationale; Backlog eliminated within 90 days" },
    insurance_complaint_handling: { processName: "Complaint Handling — Insurance Broker / MGA", caseObject: "complaint", processTrigger: "Policyholder, claimant, or third party raises a complaint by any channel", endState: "Complaint investigated, decision issued in writing, FCA reporting obligations met, case closed, root cause recorded", teamsInvolved: "Customer Service, Underwriting, Claims, Compliance, Senior Management", systemsInUse: "Policy management system (Acturis/Applied Epic/Open GI/SSP), Complaints register, CRM, Email, Claims system", knownPainPoints: "Complaints arriving across multiple channels with no central triage, complaints involving third-party insurers with unclear ownership, breach of FCA SLAs, manual register, FOS referral rate above industry average, no feedback loop into underwriting or claims processes, inconsistent handling quality across team members", normalPathSummary: "Complaint received → Triaged and logged → Acknowledgement sent within 3 business days → Investigation: review policy, claims file, correspondence → Internal sign-off on proposed outcome → Final response letter issued → Complaints register updated → Root cause recorded → Feed into product/service review process", exceptionPathSummary: "Complaint involves Lloyd's of London market: specialist referral process → FCA notification required for systemic issues → Client refers to FOS → Complaint involves potential mis-sale: legal review required → Third-party insurer involvement → Compensation or ex-gratia payment required", complianceRequirements: "FCA DISP sourcebook: 3-day acknowledgement, 8-week resolution. Consumer Duty: complaints as a signal of poor outcomes. Lloyd's complaints handling requirements where applicable. SMCR: named Senior Manager accountable. FCA REP-CMAR: complaints data reporting to FCA twice yearly.", currentKPIs: "% acknowledged within 3 business days; % resolved within 8 weeks; FOS referral rate; FOS uphold rate; Average resolution time; Complaint volume by product line and complaint category", targetKPIs: "100% acknowledgement within 3 business days; FOS uphold rate below industry average; Complaint volume trends feeding into quarterly product/service review" },
    mortgage_broker_application: { processName: "Mortgage Application Processing", caseObject: "mortgage application", processTrigger: "Client confirms mortgage enquiry and initial fact-find completed", endState: "Mortgage offer received, client accepts, solicitors instructed, case ready for completion", teamsInvolved: "Mortgage Adviser, Administrator, Compliance, Lender Liaison", systemsInUse: "Mortgage sourcing system (Trigold/Twenty7Tec/Criteria Hub), CRM, Lender portal, Document management, Email", knownPainPoints: "Manual document collection across multiple client touchpoints, lender-specific requirements causing rework, compliance checks delaying submission, case progressing without clear owner, no systematic chasing process, adviser manually tracking case status across multiple lender portals, cases going cold when client or lender goes quiet", normalPathSummary: "Fact-find completed → Sourcing and product selection → Mortgage illustration issued → Application documents collected → Compliance check → Application submitted to lender → Lender queries handled → Valuation arranged → Mortgage offer issued → Client briefed → Solicitors instructed", exceptionPathSummary: "Adverse credit identified → Lender declines application: re-source required → Valuation below purchase price → Client changes product mid-application → Documentation delays → Lender requests additional information → Client withdraws", complianceRequirements: "FCA MCOB sourcebook: disclosure, suitability, and responsible lending obligations. Consumer Duty: consumer support outcome — clients must be able to get help they need. SMCR: adviser personally responsible for advice quality. ICO: data handling obligations for client documents.", currentKPIs: "Average days from application submission to offer; % of applications declined at first submission; Re-work rate on document collection; % of cases completing within expected timeframe", targetKPIs: "Reduce application-to-offer time by 30%; First-submission acceptance rate above 85%; Client satisfaction ≥ 4.5/5 at offer stage" },
  };
  const prefill = TEMPLATES[template];
  if (!prefill) { res.status(400).json({ error: "Unknown template" }); return; }
  const existing = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)).limit(1);
  const payload = { engagementId: engId, domainTemplate: template, ...prefill } as any;
  const encrypted = encryptFields(payload, PROC_CONTEXT_FIELDS);
  let result: any;
  if (existing.length) {
    [result] = await db.update(processContextTable).set(encrypted).where(eq(processContextTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(processContextTable).values(encrypted).returning();
  }
  res.json({ context: decryptFields(result, PROC_CONTEXT_FIELDS) });
});

// ═══════════════════════════════════════════════════════════════════════════════
// EVIDENCE SOURCES — Unified source classification layer
// ═══════════════════════════════════════════════════════════════════════════════

const ES_FIELDS = ["sourceName", "notes", "rawContent", "detectedSystem"] as const;

const SOURCE_TYPE_LABELS: Record<string, string> = {
  screen_recording: "Screen Recording",
  transcript: "Transcript / Narration",
  manual_note: "Manual Note",
  manual_structured: "Structured Step Form",
  manual_interview: "Guided Interview",
  manual_exception: "Exception Path Capture",
  event_log_csv: "Event Log (CSV)",
  case_list_csv: "Case List (CSV)",
  status_history_csv: "Status History (CSV)",
  ticket_export: "Ticket Export",
  approval_log: "Approval Log",
  crm_export: "CRM Export",
  document: "Process Document",
  screenshot: "Screenshot / Image",
  text_note: "Pasted Text Note",
  unknown: "Unknown",
};

// GET evidence sources (auto-sync from sessions + data sources too)
router.get("/capture/:engId/evidence-sources", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const sources = await db.select().from(evidenceSourcesTable)
    .where(eq(evidenceSourcesTable.engagementId, engId))
    .orderBy(asc(evidenceSourcesTable.sortOrder));
  res.json({ sources: decryptMany(sources, ES_FIELDS) });
});

// POST create evidence source
router.post("/capture/:engId/evidence-sources", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const {
    sourceType = "unknown", sourceName, fileName, rawContent,
    linkedSessionId, linkedDataSourceId, notes, detectedSystem, detectedObjectType,
  } = req.body as Record<string, any>;
  if (!sourceName?.trim()) { res.status(400).json({ error: "sourceName required" }); return; }

  const existing = await db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId));
  const [src] = await db.insert(evidenceSourcesTable).values(encryptFields({
    engagementId: engId,
    sourceType,
    sourceName: sourceName.trim(),
    fileName: fileName ?? null,
    rawContent: rawContent ?? null,
    linkedSessionId: linkedSessionId ?? null,
    linkedDataSourceId: linkedDataSourceId ?? null,
    notes: notes ?? null,
    detectedSystem: detectedSystem ?? null,
    detectedObjectType: detectedObjectType ?? null,
    sourceStatus: "needs_review",
    reviewRequired: true,
    sortOrder: existing.length,
  } as any, ES_FIELDS)).returning();
  res.status(201).json(decryptFields(src, ES_FIELDS));
});

// PATCH update evidence source
router.patch("/capture/:engId/evidence-sources/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const {
    sourceType, sourceName, notes, detectedSystem, detectedObjectType,
    sourceStatus, reviewRequired, classificationConfidence,
    mappedCaseIdColumns, mappedTimestampColumns, mappedActivityColumns,
    mappedActorColumns, mappedStatusColumns, mappingConfidence, userConfirmedMapping,
    rawContent, sensitiveEvidence, observedVsInferred,
  } = req.body as Record<string, any>;

  const updateObj: Record<string, unknown> = {};
  if (sourceType !== undefined) updateObj.sourceType = sourceType;
  if (sourceName !== undefined) updateObj.sourceName = sourceName;
  if (notes !== undefined) updateObj.notes = notes;
  if (detectedSystem !== undefined) updateObj.detectedSystem = detectedSystem;
  if (detectedObjectType !== undefined) updateObj.detectedObjectType = detectedObjectType;
  if (sourceStatus !== undefined) updateObj.sourceStatus = sourceStatus;
  if (reviewRequired !== undefined) updateObj.reviewRequired = reviewRequired;
  if (classificationConfidence !== undefined) updateObj.classificationConfidence = classificationConfidence;
  if (mappedCaseIdColumns !== undefined) updateObj.mappedCaseIdColumns = mappedCaseIdColumns;
  if (mappedTimestampColumns !== undefined) updateObj.mappedTimestampColumns = mappedTimestampColumns;
  if (mappedActivityColumns !== undefined) updateObj.mappedActivityColumns = mappedActivityColumns;
  if (mappedActorColumns !== undefined) updateObj.mappedActorColumns = mappedActorColumns;
  if (mappedStatusColumns !== undefined) updateObj.mappedStatusColumns = mappedStatusColumns;
  if (mappingConfidence !== undefined) updateObj.mappingConfidence = mappingConfidence;
  if (userConfirmedMapping !== undefined) updateObj.userConfirmedMapping = userConfirmedMapping;
  if (rawContent !== undefined) updateObj.rawContent = rawContent;
  if (sensitiveEvidence !== undefined) updateObj.sensitiveEvidence = Boolean(sensitiveEvidence);
  if (observedVsInferred !== undefined) updateObj.observedVsInferred = observedVsInferred;

  const [src] = await db.update(evidenceSourcesTable).set(encryptFields(updateObj as any, ES_FIELDS)).where(eq(evidenceSourcesTable.id, id)).returning();
  if (!src) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(src, ES_FIELDS));
});

// DELETE evidence source
router.delete("/capture/:engId/evidence-sources/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(evidenceSourcesTable).where(eq(evidenceSourcesTable.id, id));
  res.sendStatus(204);
});

// POST AI classify a source
router.post("/capture/:engId/evidence-sources/:id/classify", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);

  const rawSrc = await db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.id, id));
  if (!rawSrc[0]) { res.status(404).json({ error: "Source not found" }); return; }
  const src = decryptFields(rawSrc[0], ES_FIELDS);

  const prompt = `You are a process mining analyst. Classify this evidence source.

Source name: ${src.sourceName}
File name: ${src.fileName ?? "none"}
Current type: ${src.sourceType}
Raw content preview: ${src.rawContent ? src.rawContent.slice(0, 500) : "none"}

Return ONLY a JSON object:
{
  "sourceType": "<one of: screen_recording | transcript | manual_note | manual_structured | manual_interview | manual_exception | event_log_csv | case_list_csv | status_history_csv | ticket_export | approval_log | crm_export | document | screenshot | text_note | unknown>",
  "classificationConfidence": "<high | medium | low>",
  "detectedSystem": "<system name if identifiable, or null>",
  "detectedObjectType": "<case | ticket | order | task | invoice | unknown>",
  "notes": "<brief explanation of classification reasoning (1-2 sentences)>"
}

Return only valid JSON, no extra text.`;

  const raw = await generateText("You are a process mining analyst. Return only valid JSON.", prompt, 512);
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) { res.status(500).json({ error: "AI classification failed" }); return; }

  let classification: any;
  try { classification = JSON.parse(jsonMatch[0]); } catch { res.status(500).json({ error: "Failed to parse AI response" }); return; }

  const [updated] = await db.update(evidenceSourcesTable).set({
    sourceType: classification.sourceType ?? src.sourceType,
    classificationConfidence: classification.classificationConfidence ?? "medium",
    detectedSystem: classification.detectedSystem ?? null,
    detectedObjectType: classification.detectedObjectType ?? null,
    notes: classification.notes ?? null,
    sourceStatus: "classified",
    reviewRequired: classification.classificationConfidence !== "high",
  } as any).where(eq(evidenceSourcesTable.id, id)).returning();

  res.json(decryptFields(updated, ES_FIELDS));
});

// POST auto-sync sessions and data sources into evidence sources
router.post("/capture/:engId/evidence-sources/sync", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  // Get existing evidence sources to avoid duplicates
  const existing = await db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId));
  const linkedSessionIds = new Set(existing.filter(s => s.linkedSessionId).map(s => s.linkedSessionId));
  const linkedDsIds = new Set(existing.filter(s => s.linkedDataSourceId).map(s => s.linkedDataSourceId));

  // Sync sessions
  const rawSessions = await db.select().from(captureSessionsTable).where(eq(captureSessionsTable.engagementId, engId));
  const sessions = decryptMany(rawSessions, SESSION_FIELDS);
  const sessionTypeMap: Record<string, string> = {
    audio: "transcript", screen: "screen_recording", "screen+audio": "screen_recording",
    screen_recording: "screen_recording", hybrid: "screen_recording", manual: "manual_note", multi: "manual_note",
  };

  for (const session of sessions) {
    if (linkedSessionIds.has(session.id)) continue;
    await db.insert(evidenceSourcesTable).values(encryptFields({
      engagementId: engId,
      sourceType: sessionTypeMap[session.type] ?? "manual_note",
      sourceName: session.name,
      linkedSessionId: session.id,
      sourceStatus: "classified",
      classificationConfidence: "high",
      reviewRequired: false,
      sortOrder: existing.length,
    } as any, ES_FIELDS));
  }

  // Sync data sources
  const rawDs = await db.select().from(captureDataSourcesTable).where(eq(captureDataSourcesTable.engagementId, engId));
  const dss = decryptMany(rawDs, DS_FIELDS);
  const dsTypeMap: Record<string, string> = {
    event_log: "event_log_csv", metrics: "case_list_csv", survey: "text_note",
    reference: "document", document: "document",
  };

  for (const ds of dss) {
    if (linkedDsIds.has(ds.id)) continue;
    await db.insert(evidenceSourcesTable).values(encryptFields({
      engagementId: engId,
      sourceType: dsTypeMap[ds.sourceType ?? ""] ?? "unknown",
      sourceName: ds.fileName,
      fileName: ds.fileName,
      linkedDataSourceId: ds.id,
      sourceStatus: ds.sourceType ? "classified" : "needs_review",
      reviewRequired: !ds.sourceType,
      sortOrder: existing.length,
    } as any, ES_FIELDS));
  }

  const updated = await db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId)).orderBy(asc(evidenceSourcesTable.sortOrder));
  res.json({ sources: decryptMany(updated, ES_FIELDS), synced: true });
});

// ═══════════════════════════════════════════════════════════════════════════════
// GUIDED INTERVIEW — AI-powered step generation from interview answers
// ═══════════════════════════════════════════════════════════════════════════════

router.post("/capture/:engId/guided-interview", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { mode, answers, sessionId } = req.body as {
    mode: "structured" | "interview" | "exception";
    answers: Record<string, string>;
    sessionId?: number | null;
  };

  if (!answers || typeof answers !== "object") { res.status(400).json({ error: "answers object required" }); return; }

  let systemPrompt: string;
  let userPrompt: string;

  if (mode === "exception") {
    systemPrompt = "You are a process improvement analyst specialising in exception and failure analysis. Use British English throughout.";
    userPrompt = `Generate process steps for an EXCEPTION PATH based on these answers from a practitioner interview.

Answers provided:
${Object.entries(answers).map(([q, a]) => `${q}: ${a}`).join("\n")}

Extract EXCEPTION STEPS only (pathType must be "exception", "rework", or "decision" — never "normal").
Focus on: what goes wrong, who chases, what causes rework, escalation paths, manual workarounds, hidden steps.

Return ONLY a JSON array of steps:
[{
  "stepName": "string (clear action name)",
  "description": "string (what actually happens, plain language)",
  "ownerRole": "string | null",
  "systemTool": "string | null",
  "stepClass": "manual | automated | review | decision",
  "pathType": "exception | rework | decision | wait",
  "isBottleneck": boolean,
  "isRework": boolean,
  "painPoints": "string | null",
  "frequency": "always | often | sometimes | rarely | exceptional",
  "exceptions": "string | null",
  "confidenceScore": 0.7,
  "evidenceSource": "interview",
  "stepStatus": "inferred"
}]

Return 3–8 steps. Return JSON only, no prose.`;
  } else if (mode === "interview") {
    systemPrompt = "You are a process analyst extracting structured process steps from a practitioner walkthrough. Use British English throughout.";
    userPrompt = `Convert the following interview answers into structured process steps.

Interview answers:
${Object.entries(answers).map(([q, a]) => `Q: ${q}\nA: ${a}`).join("\n\n")}

Generate a complete normal-path process step list covering everything described.

Return ONLY a JSON array:
[{
  "stepName": "string",
  "description": "string",
  "ownerRole": "string | null",
  "systemTool": "string | null",
  "stepClass": "manual | automated | semi-automated | review | decision",
  "pathType": "normal | decision | wait | handoff",
  "isBottleneck": boolean,
  "isRework": boolean,
  "isValueAdd": boolean,
  "isAutomationCandidate": boolean,
  "painPoints": "string | null",
  "frequency": "always | often | sometimes | rarely | exceptional",
  "exceptions": "string | null",
  "handleTimeMinutes": number | null,
  "confidenceScore": 0.75,
  "evidenceSource": "interview",
  "stepStatus": "inferred"
}]

Return 4–15 steps ordered by sequence. Return JSON only, no prose.`;
  } else {
    // structured
    systemPrompt = "You are a process analyst. Convert a structured step form submission into proper process step data. Use British English throughout.";
    userPrompt = `Convert this structured step submission into a process step object.

Form data:
${Object.entries(answers).map(([k, v]) => `${k}: ${v}`).join("\n")}

Return ONLY a JSON array with ONE step:
[{
  "stepName": "string",
  "description": "string",
  "ownerRole": "string | null",
  "systemTool": "string | null",
  "stepClass": "manual | automated | semi-automated | review | decision",
  "pathType": "normal | exception | rework | decision | wait | handoff",
  "isBottleneck": boolean,
  "isRework": boolean,
  "isValueAdd": boolean,
  "isAutomationCandidate": boolean,
  "painPoints": "string | null",
  "frequency": "always | often | sometimes | rarely | exceptional",
  "exceptions": "string | null",
  "handleTimeMinutes": number | null,
  "confidenceScore": 0.9,
  "evidenceSource": "manual_structured",
  "stepStatus": "confirmed"
}]

Return JSON only.`;
  }

  const raw = await generateText(systemPrompt, userPrompt, 2048);
  const jsonMatch = raw.match(/\[[\s\S]*\]/);
  if (!jsonMatch) { res.status(500).json({ error: "AI did not return a valid step list" }); return; }

  let stepDefs: any[];
  try { stepDefs = JSON.parse(jsonMatch[0]); } catch { res.status(500).json({ error: "Failed to parse AI response" }); return; }

  const existing = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")));
  let sortOrder = existing.length;

  const inserted = [];
  for (const step of stepDefs) {
    const [newStep] = await db.insert(processStepsTable).values(encryptFields({
      engagementId: engId,
      captureSessionId: sessionId ?? null,
      layer: "asis",
      stepName: String(step.stepName ?? "Unnamed step"),
      description: step.description ? String(step.description) : null,
      ownerRole: step.ownerRole ? String(step.ownerRole) : null,
      systemTool: step.systemTool ? String(step.systemTool) : null,
      stepClass: String(step.stepClass ?? "manual"),
      stepType: String(step.stepType ?? "task"),
      pathType: String(step.pathType ?? "normal"),
      isBottleneck: Boolean(step.isBottleneck),
      isRework: Boolean(step.isRework),
      isValueAdd: step.isValueAdd !== false,
      isAutomationCandidate: Boolean(step.isAutomationCandidate),
      painPoints: step.painPoints ? String(step.painPoints) : null,
      handleTimeMinutes: step.handleTimeMinutes ?? null,
      frequency: step.frequency ? String(step.frequency) : null,
      exceptions: step.exceptions ? String(step.exceptions) : null,
      confidenceScore: typeof step.confidenceScore === "number" ? step.confidenceScore : 0.7,
      aiGenerated: true,
      evidenceSource: step.evidenceSource ? String(step.evidenceSource) : "interview",
      stepStatus: step.stepStatus ? String(step.stepStatus) : "inferred",
      sortOrder: sortOrder++,
    } as any, STEP_FIELDS)).returning();
    inserted.push(decryptFields(newStep, STEP_FIELDS));
  }

  res.json({ steps: inserted, count: inserted.length });
});

// ═══════════════════════════════════════════════════════════════════════════════
// EVIDENCE CONFLICTS — Contradiction tracking and detection
// ═══════════════════════════════════════════════════════════════════════════════

const CONFLICT_FIELDS = ["description", "resolutionNotes"] as const;

// GET conflicts
router.get("/capture/:engId/conflicts", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const conflicts = await db.select().from(evidenceConflictsTable)
    .where(eq(evidenceConflictsTable.engagementId, engId))
    .orderBy(asc(evidenceConflictsTable.createdAt));
  res.json({ conflicts: decryptMany(conflicts, CONFLICT_FIELDS) });
});

// PATCH update conflict status
router.patch("/capture/:engId/conflicts/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { status, resolutionNotes } = req.body as Record<string, any>;

  const updateObj: Record<string, unknown> = {};
  if (status) updateObj.status = status;
  if (resolutionNotes !== undefined) updateObj.resolutionNotes = resolutionNotes;

  const [conflict] = await db.update(evidenceConflictsTable).set(updateObj as any).where(eq(evidenceConflictsTable.id, id)).returning();
  if (!conflict) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(conflict, CONFLICT_FIELDS));
});

// DELETE conflict
router.delete("/capture/:engId/conflicts/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(evidenceConflictsTable).where(eq(evidenceConflictsTable.id, id));
  res.sendStatus(204);
});

// POST detect conflicts using AI
router.post("/capture/:engId/conflicts/detect", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  // Gather evidence
  const rawSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));
  const steps = decryptMany(rawSteps, STEP_FIELDS);

  const rawSources = await db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId));
  const sources = decryptMany(rawSources, ES_FIELDS);

  const stepSummary = steps.map((s, i) =>
    `${i + 1}. "${s.stepName}" — owner: ${s.ownerRole ?? "unknown"}, system: ${s.systemTool ?? "unknown"}, status: ${s.stepStatus}, source: ${s.evidenceSource ?? "unknown"}, pathType: ${(s as any).pathType ?? "normal"}`
  ).join("\n");

  const sourceSummary = sources.map(s =>
    `- ${s.sourceName} (type: ${s.sourceType}, confidence: ${s.classificationConfidence}, status: ${s.sourceStatus})`
  ).join("\n");

  const prompt = `You are a process analyst. Review this captured process data and identify any contradictions, gaps, or quality issues.

EVIDENCE SOURCES (${sources.length}):
${sourceSummary || "None registered yet"}

PROCESS STEPS (${steps.length}):
${stepSummary || "None captured yet"}

Identify contradictions and gaps. Focus on:
- Steps with unknown owners
- Steps with no timing data
- Steps marked as inferred (low reliability)
- Steps where different sources may tell conflicting stories
- Exception paths that are unresolved
- Steps with no system identified
- Obvious missing steps (e.g. process jumps, missing handoffs)

Return ONLY a JSON array (may be empty if no issues):
[{
  "conflictType": "owner | timing | system | missing_evidence | hidden_step | unresolved_exception | step_order",
  "description": "clear description of the issue (1-2 sentences, British English)",
  "sourcesInvolved": ["source name 1", "source name 2"],
  "severity": "critical | high | medium | low",
  "relatedStepName": "step name if relevant, or null"
}]

Return 0–8 conflicts. Return JSON only, no prose.`;

  const raw = await generateText("You are a process quality analyst. Identify contradictions and gaps. Return only valid JSON.", prompt, 2048);
  const jsonMatch = raw.match(/\[[\s\S]*\]/);

  let conflictDefs: any[] = [];
  if (jsonMatch) {
    try { conflictDefs = JSON.parse(jsonMatch[0]); } catch {}
  }

  // Clear existing open conflicts (to avoid duplicates on re-run)
  await db.delete(evidenceConflictsTable)
    .where(and(eq(evidenceConflictsTable.engagementId, engId), sql`${evidenceConflictsTable.status} = 'open'`));

  const inserted = [];
  for (const c of conflictDefs) {
    const relatedStep = c.relatedStepName
      ? steps.find(s => s.stepName?.toLowerCase().includes(c.relatedStepName?.toLowerCase()))
      : null;

    const [conflict] = await db.insert(evidenceConflictsTable).values(encryptFields({
      engagementId: engId,
      conflictType: String(c.conflictType ?? "missing_evidence"),
      description: String(c.description ?? "Issue detected"),
      sourcesInvolved: Array.isArray(c.sourcesInvolved) ? c.sourcesInvolved : [],
      severity: String(c.severity ?? "medium"),
      status: "open",
      relatedStepId: relatedStep?.id ?? null,
    } as any, CONFLICT_FIELDS)).returning();
    inserted.push(conflict);
  }

  res.json({ conflicts: decryptMany(inserted, CONFLICT_FIELDS), count: inserted.length });
});

// ── TO-BE Option generation (lean / practical / optimal) ─────────────────────

const OPTION_CONFIGS: Record<string, { label: string; guidance: string; toolRule: string }> = {
  lean: {
    label: "Lean — Governance & Clarity",
    guidance: `You are designing a LEAN option: minimise change and investment.
- Focus on eliminating unnecessary steps, clarifying ownership, adding lightweight governance, and standardising handoffs.
- Prefer process fixes over technology fixes — re-sequencing, role clarity, checklists, templates.
- Label every change with the specific AS-IS problem it solves.
- This option should be implementable within 2–3 months with no new procurement.`,
    toolRule: `LEAN SYSTEM TOOL RULE — STRICTLY ENFORCED:
- The "systemTool" field MUST use only tools from the EXISTING SYSTEMS list above, or "none".
- Do NOT recommend any new software, SaaS tools, identity platforms, document management systems, or any product requiring new procurement.
- If no existing system fits a step, set systemTool to "none".
- Set isExistingSystem=true for all tools used. isExistingSystem=false is not permitted for a Lean option.`,
  },
  practical: {
    label: "Practical — Sensible Redesign",
    guidance: `You are designing a PRACTICAL option: realistic operational improvement with targeted automation.
- Keep most existing systems unless a clear better fit exists.
- Add targeted automation for the highest-impact manual steps (1–3 key automations only).
- Focus on fixes achievable within a 3–6 month implementation window with a small team.
- Each step should be grounded in the AS-IS problems identified.
- Balance ambition with pragmatism — changes must be justifiable to a cost-conscious leadership team.`,
    toolRule: `PRACTICAL SYSTEM TOOL RULE:
- Prefer tools from the EXISTING SYSTEMS list wherever they are fit for purpose.
- You may recommend a new tool for 1–3 high-impact steps only — it must be commonly available, affordable, and justified by a specific problem.
- Set isExistingSystem=true for existing tools; false for new ones.`,
  },
  optimal: {
    label: "Optimal — Best Future State",
    guidance: `You are designing an OPTIMAL option: the best-practice future state with appropriate tooling.
- Consider replacing or augmenting systems where current tools are a fundamental constraint.
- Design for maximum efficiency, automation coverage, and data quality.
- Every tool recommendation must be a specific named product (not a category), appropriate for the client's sector and size.
- Justify every change by referencing a specific AS-IS problem it solves.
- This option represents the ceiling of ambition — still realistic and implementable, not a fantasy.`,
    toolRule: `OPTIMAL SYSTEM TOOL RULE:
- Recommend the best-fit named product for each step, considering the client's sector, size, and budget.
- Justify every new tool with the specific AS-IS problem it solves.
- Set isExistingSystem=true for tools from the existing list; false for new recommendations.`,
  },
};

router.post("/design/:engId/tobe-map/generate-option", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId, req.user!.role)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }

  const { optionType } = req.body as { optionType?: string };

  if (!optionType || !["lean", "practical", "optimal"].includes(optionType)) {
    res.status(400).json({ error: "optionType must be one of: lean, practical, optimal" });
    return;
  }

  try {
    const rawAsis = await db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
      .orderBy(asc(processStepsTable.sortOrder));
    const asiSteps = decryptMany(rawAsis, STEP_FIELDS);

    if (asiSteps.length === 0) { res.status(400).json({ error: "No AS-IS steps captured yet" }); return; }

    const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
    const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
    const rawResearch = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));
    const marketResearch = rawResearch[0] ? decryptFields(rawResearch[0], RESEARCH_FIELDS) : null;

    const stepsText = asiSteps.map((s, i) =>
      `${i + 1}. role="${s.swimlane ?? s.ownerRole ?? "Process"}" name="${s.stepName}" type="${s.stepType}" system="${s.systemTool ?? "none"}" bottleneck=${s.isBottleneck} rework=${s.isRework} autoCandidate=${s.isAutomationCandidate}`
    ).join("\n");

    const asIsSystems = [...new Set(asiSteps.map((s: any) => s.systemTool).filter(Boolean))];
    const config = OPTION_CONFIGS[optionType];

    const clientCtxStr = context ? [
      context.targetProcess      && `TARGET PROCESS: ${context.targetProcess}`,
      context.sector             && `SECTOR: ${context.sector}`,
      context.companySize        && `COMPANY SIZE: ${context.companySize}`,
      context.geography          && `GEOGRAPHY: ${context.geography}`,
      context.systemsInUse       && `SYSTEMS IN USE: ${context.systemsInUse}`,
      context.constraints        && `CONSTRAINTS / BUDGET: ${context.constraints}`,
      context.successCriteria    && `SUCCESS CRITERIA: ${context.successCriteria}`,
      context.problemStatement   && `PROBLEM STATEMENT: ${context.problemStatement}`,
    ].filter(Boolean).join("\n") : "No context provided.";

    const prompt = `${config.guidance}

Use British English throughout.

${config.toolRule}

CLIENT CONTEXT:
${clientCtxStr}
${asIsSystems.length > 0 ? `\nEXISTING SYSTEMS (already in use by this client): ${asIsSystems.join(", ")}` : "\nEXISTING SYSTEMS: None recorded"}
${marketResearch?.technologyLandscape ? `\nTECHNOLOGY LANDSCAPE:\n${marketResearch.technologyLandscape}` : ""}

AS-IS STEPS (${asiSteps.length} steps):
${stepsText}

Design a TO-BE process for the "${config.label}" option.
For each step provide:
1. DESCRIPTION: 2-3 plain-English sentences explaining how this step works in the future state.
2. SYSTEM TOOL: Follow the SYSTEM TOOL RULE above. Set isExistingSystem=true if already in use, false if new.
3. IMPROVEMENT NOTE: One sentence on what this step fixes vs the AS-IS (null for start/end).
4. BRANCHING: Include controlled exception, rework, escalation and drop-off branch metadata when the AS-IS evidence supports it.

Return ONLY a valid JSON object: ${TOBE_GRAPH_SCHEMA}

Rules: Start with "start" step, end with "end" step, 6–24 steps total. Return JSON only.`;

    const raw = await generateText("You are a process improvement expert. Return only valid JSON.", prompt, 4096);
    const tobePayload = parseTobeGraphResponse(raw);
    if (!tobePayload) { res.status(500).json({ error: "AI did not return a valid TO-BE graph" }); return; }
    const tobeStepDefs = Array.isArray(tobePayload) ? tobePayload : ((tobePayload as any).steps ?? []);

    // Save directly as a named iteration (does NOT overwrite live tobe steps)
    const allIter = await db.select().from(tobeIterationsTable).where(eq(tobeIterationsTable.engagementId, engId));
    const versionNumber = allIter.length + 1;
    const autoCount = tobeStepDefs.filter((s: any) => s.isAutomationCandidate).length;

    // ── Compute delta model (AS-IS → TO-BE diff) ──────────────────────────────
    const asIsContentSteps = asiSteps.filter((s: any) => s.stepType !== "start" && s.stepType !== "end");
    const tobeContentSteps = tobeStepDefs.filter((s: any) => s.stepType !== "start" && s.stepType !== "end");
    const asIsNameSet = new Set(asIsContentSteps.map((s: any) => (s.stepName ?? "").toLowerCase().trim()));
    const tobeNameSet = new Set(tobeContentSteps.map((s: any) => (s.stepName ?? "").toLowerCase().trim()));

    const addedSteps = tobeContentSteps.filter((s: any) => !asIsNameSet.has((s.stepName ?? "").toLowerCase().trim())).map((s: any) => s.stepName);
    const removedSteps = asIsContentSteps.filter((s: any) => !tobeNameSet.has((s.stepName ?? "").toLowerCase().trim())).map((s: any) => s.stepName);
    const automatedStepsList = tobeContentSteps.filter((s: any) => s.isAutomationCandidate).map((s: any) => s.stepName);

    const deltaStepsAdded = addedSteps.length;
    const deltaStepsRemoved = removedSteps.length;
    const deltaStepsAutomated = autoCount;
    const deltaStepsMerged = Math.max(0, asIsContentSteps.length - tobeContentSteps.length - deltaStepsAdded + deltaStepsRemoved);
    const asIsReworkCount = asIsContentSteps.filter((s: any) => s.isRework).length;
    const asIsWaitStepCount = asIsContentSteps.filter((s: any) => (s.waitTimeMinutes ?? 0) > 5).length;
    const tobeWaitStepCount = tobeContentSteps.filter((s: any) => (s.waitTimeMinutes ?? 0) > 5).length;
    const deltaReworkLoopsRemoved = Math.max(0, asIsReworkCount);
    const deltaWaitStatesRemoved = Math.max(0, asIsWaitStepCount - tobeWaitStepCount);
    const asIsHandoffs = asIsContentSteps.filter((s: any) => s.pathType === "handoff").length;
    const tobeHandoffs = tobeContentSteps.filter((s: any) => s.pathType === "handoff").length;
    const deltaHandoffsReduced = Math.max(0, asIsHandoffs - tobeHandoffs);

    // Cycle time estimation: sum handle times
    const asIsCycleTime = asIsContentSteps.reduce((sum: number, s: any) => sum + (s.handleTimeMinutes ?? 0) + (s.waitTimeMinutes ?? 0), 0);
    const tobeCycleTime = tobeContentSteps.reduce((sum: number, s: any) => sum + (s.handleTimeMinutes ?? 15) + (s.waitTimeMinutes ?? 0), 0);
    const cycleTimeReductionPct = asIsCycleTime > 0 ? Math.round(((asIsCycleTime - tobeCycleTime) / asIsCycleTime) * 100) : null;
    const deltaEstimatedCycleTimeReduction = cycleTimeReductionPct !== null && cycleTimeReductionPct > 0
      ? `~${cycleTimeReductionPct}%`
      : deltaStepsAutomated >= 3 ? "30–50% (estimated from automation)" : deltaStepsRemoved >= 2 ? "15–30% (from step elimination)" : "under review";

    // ── Link root causes addressed by this TO-BE option ───────────────────────
    const rawRootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
    const tobeStepNamesLower = tobeContentSteps.map((s: any) => (s.stepName ?? "").toLowerCase().trim());
    const rootCausesAddressed = rawRootCauses.map(rc => {
      const linkedKeys: string[] = Array.isArray(rc.linkedCanonicalStepKeys)
        ? (rc.linkedCanonicalStepKeys as string[])
        : rc.linkedStepNames?.split(",").map((s: string) => s.trim()).filter(Boolean) ?? [];
      const addressedSteps = linkedKeys.filter(k => tobeStepNamesLower.some(t => t.includes(k.toLowerCase()) || k.toLowerCase().includes(t)));
      return {
        id: rc.id,
        title: rc.title,
        rootCauseCategory: rc.rootCauseCategory,
        severity: rc.severity,
        expectedKpiEffect: rc.expectedKpiEffect,
        linkedStepCount: linkedKeys.length,
        addressedStepCount: addressedSteps.length,
        fullyAddressed: linkedKeys.length > 0 && addressedSteps.length >= linkedKeys.length,
        partiallyAddressed: addressedSteps.length > 0 && addressedSteps.length < linkedKeys.length,
      };
    }).filter(rc => rc.addressedStepCount > 0 || rc.linkedStepCount === 0);

    const deltaModel = {
      asIsStepCount: asIsContentSteps.length,
      tobeStepCount: tobeContentSteps.length,
      addedSteps,
      removedSteps,
      automatedSteps: automatedStepsList,
      mergedStepCount: deltaStepsMerged,
      rootCausesAddressed,
    };

    const [iter] = await db.insert(tobeIterationsTable).values({
      engagementId: engId,
      versionNumber,
      label: `${config.label} — Option`,
      notes: `Generated from ${asiSteps.length} AS-IS steps. ${deltaStepsRemoved} steps removed, ${deltaStepsAutomated} automated.`,
      prompt,
      optionType,
      steps: tobeStepDefs as any,
      statsSummary: {
        stepsTotal: tobeStepDefs.length,
        autoCount,
        bottlenecks: tobeStepDefs.filter((s: any) => s.isBottleneck).length,
      } as any,
      deltaStepsAdded,
      deltaStepsRemoved,
      deltaStepsAutomated,
      deltaHandoffsReduced,
      deltaEstimatedCycleTimeReduction,
      deltaStepsMerged,
      deltaReworkLoopsRemoved,
      deltaWaitStatesRemoved,
      deltaModel: deltaModel as any,
    }).returning();

    res.json(iter);
  } catch (err: any) {
    console.error("[generate-option]", err);
    res.status(500).json({ error: err.message ?? "Generation failed" });
  }
});

router.get("/design/:engId/tobe-map/options", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const allIter = await db.select().from(tobeIterationsTable)
    .where(eq(tobeIterationsTable.engagementId, engId))
    .orderBy(asc(tobeIterationsTable.versionNumber));

  // Return latest iteration per option type
  const byType: Record<string, any> = {};
  for (const iter of allIter) {
    const ot = (iter as any).optionType as string | null;
    if (ot) byType[ot] = iter;
  }

  res.json({
    lean: byType.lean ?? null,
    practical: byType.practical ?? null,
    optimal: byType.optimal ?? null,
  });
});

// ── Capture Readiness — multi-factor scoring engine ───────────────────────────
// Scores 9 dimensions across context, steps, scoping, evidence, traces, and quality.
// Total: 100 pts. Persists score/label/scopeStatus back to processContextTable.

router.get("/capture/:engId/readiness", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [rawProcCtx, rawClientCtx, rawSteps, rawMetrics, rawConflicts, rawEvidenceSources, rawTraces, rawVariants] = await Promise.all([
    db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis"))),
    db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
    db.select().from(evidenceConflictsTable).where(eq(evidenceConflictsTable.engagementId, engId)),
    db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId)),
    db.select().from(tracesTable).where(eq(tracesTable.engagementId, engId)),
    db.select().from(variantsTable).where(eq(variantsTable.engagementId, engId)),
  ]);

  const procCtx = rawProcCtx[0] ? decryptFields(rawProcCtx[0], PROC_CONTEXT_FIELDS) : null;
  const clientCtx = rawClientCtx[0] ? decryptFields(rawClientCtx[0], CTX_FIELDS) : null;
  const steps = decryptMany(rawSteps, STEP_FIELDS);

  let score = 0;
  const breakdown: Record<string, { points: number; max: number; label: string; note?: string }> = {};

  // ── Factor 1: Discovery context completeness (15 pts) ────────────────────────
  const DISCOVERY_FIELDS = ["businessDescription","sector","companySize","geography","targetProcess","problemStatement","systemsInUse","successCriteria","painPoints"] as const;
  const discoveryFilled = clientCtx ? DISCOVERY_FIELDS.filter(f => (clientCtx as any)[f] && String((clientCtx as any)[f]).trim().length > 0).length : 0;
  const discoveryPoints = Math.round((discoveryFilled / DISCOVERY_FIELDS.length) * 15);
  score += discoveryPoints;
  breakdown.discovery = { points: discoveryPoints, max: 15, label: "Discovery context", note: `${discoveryFilled}/${DISCOVERY_FIELDS.length} discovery fields completed` };

  // ── Factor 2: Process Definition Pack completeness (15 pts) ──────────────────
  const PDP_FIELDS = ["processName","caseObject","processTrigger","endState","teamsInvolved","systemsInUse","normalPathSummary","exceptionPathSummary","accountableOwner","currentKPIs","businessArea","rolesInvolved","approversReviewers","secondaryObjects","objectRelationships","supportingDocuments"] as const;
  const pdpFilled = procCtx ? PDP_FIELDS.filter(f => (procCtx as any)[f] && String((procCtx as any)[f]).trim().length > 0).length : 0;
  const pdpPoints = Math.round((pdpFilled / PDP_FIELDS.length) * 15);
  score += pdpPoints;
  breakdown.pdp = { points: pdpPoints, max: 15, label: "Process Definition Pack", note: `${pdpFilled}/${PDP_FIELDS.length} PDP fields completed` };

  // ── Factor 3: Scope definition (10 pts) ──────────────────────────────────────
  const SCOPE_FIELDS = ["scopeBoundaries","inScope","outOfScope","complianceRequirements"] as const;
  const scopeFilled = procCtx ? SCOPE_FIELDS.filter(f => (procCtx as any)[f] && String((procCtx as any)[f]).trim().length > 0).length : 0;
  const scopePoints = scopeFilled >= 4 ? 10 : scopeFilled >= 2 ? 6 : scopeFilled >= 1 ? 3 : 0;
  score += scopePoints;
  breakdown.scope = { points: scopePoints, max: 10, label: "Scope definition", note: `${scopeFilled}/${SCOPE_FIELDS.length} scope fields defined` };

  // Compute scopeStatus — requires core process definition + scope + roles + context
  // "properly_scoped" requires: core PDP (object+trigger+endState), scope boundaries OR in/out scope, roles/teams, and system context
  const hasCoreDefinition = !!(procCtx?.caseObject?.trim() && procCtx?.processTrigger?.trim() && procCtx?.endState?.trim());
  const hasScopeBoundary = !!(procCtx?.scopeBoundaries?.trim() || (procCtx?.inScope?.trim() && procCtx?.outOfScope?.trim()));
  const hasRoleContext = !!(procCtx?.rolesInvolved?.trim() || procCtx?.teamsInvolved?.trim());
  const hasSystemContext = !!(procCtx?.systemsInUse?.trim() || procCtx?.manualToolsUsed?.trim());
  const scopeStatus = (!procCtx || !hasCoreDefinition) ? "not_scoped"
    : (hasCoreDefinition && hasScopeBoundary && hasRoleContext && hasSystemContext) ? "properly_scoped"
    : "partially_scoped";

  // ── Factor 4: Process steps captured (20 pts) ────────────────────────────────
  const stepCount = steps.length;
  const stepPoints = stepCount >= 15 ? 20 : stepCount >= 10 ? 16 : stepCount >= 6 ? 10 : stepCount >= 3 ? 5 : 0;
  score += stepPoints;
  breakdown.steps = { points: stepPoints, max: 20, label: "Process steps captured", note: `${stepCount} AS-IS steps mapped` };

  // ── Factor 5: Role & swimlane coverage (10 pts) ───────────────────────────────
  const uniqueRoles = new Set(steps.map((s: any) => s.swimlane ?? s.ownerRole).filter(Boolean)).size;
  const rolePoints = uniqueRoles >= 4 ? 10 : uniqueRoles >= 3 ? 7 : uniqueRoles >= 2 ? 4 : uniqueRoles >= 1 ? 2 : 0;
  score += rolePoints;
  breakdown.roles = { points: rolePoints, max: 10, label: "Role / swimlane coverage", note: `${uniqueRoles} unique roles` };

  // ── Factor 6: Trace / case evidence (10 pts) ──────────────────────────────────
  const traceCount = rawTraces.length;
  const observedTraceCount = rawTraces.filter(t => t.traceType === "observed").length;
  const tracePoints = traceCount >= 5 ? 10 : traceCount >= 3 ? 7 : traceCount >= 1 ? 4 : 0;
  score += tracePoints;
  breakdown.traces = { points: tracePoints, max: 10, label: "Case traces / observed paths", note: traceCount > 0 ? `${traceCount} traces (${observedTraceCount} observed)` : "No case traces yet — add event log data or record observations" };

  // ── Factor 7: Evidence source diversity (10 pts) ──────────────────────────────
  const sourceTypeSet = new Set(rawEvidenceSources.map(s => s.sourceType).filter(Boolean));
  const uniqueSourceTypes = sourceTypeSet.size;
  const hasTimingEvidence = rawEvidenceSources.some(s => ["event_log_csv","case_list_csv","status_history_csv","approval_log"].includes(s.sourceType ?? ""));
  const evidencePoints = uniqueSourceTypes >= 3 ? 10 : uniqueSourceTypes >= 2 ? 7 : uniqueSourceTypes >= 1 ? (hasTimingEvidence ? 8 : 4) : 0;
  score += evidencePoints;
  breakdown.evidence = { points: evidencePoints, max: 10, label: "Evidence source diversity", note: `${rawEvidenceSources.length} sources across ${uniqueSourceTypes} types${hasTimingEvidence ? " (incl. timing data)" : ""}` };

  // ── Factor 8: Process quality signals (6 pts) ─────────────────────────────────
  const bottleneckCount = steps.filter((s: any) => s.isBottleneck).length;
  const reworkCount = steps.filter((s: any) => s.isRework).length;
  const hasExceptionPath = steps.some((s: any) => s.pathType === "exception" || s.stepStatus === "exception") || !!(procCtx?.hasExceptionPath) || !!(procCtx?.exceptionPathSummary?.trim());
  const hasTimingData = steps.some((s: any) => s.handleTimeMinutes || s.waitTimeMinutes) || !!(procCtx?.hasTimingEvidence);
  let qualityPoints = 0;
  if (bottleneckCount > 0 || reworkCount > 0) qualityPoints += 2;
  if ((bottleneckCount + reworkCount) >= 3) qualityPoints += 1;
  if (hasExceptionPath) qualityPoints += 2;
  if (hasTimingData) qualityPoints += 1;
  score += qualityPoints;
  breakdown.quality = { points: qualityPoints, max: 6, label: "Process quality signals", note: `${bottleneckCount} bottlenecks, ${reworkCount} rework loops${hasExceptionPath ? ", exception paths captured" : ""}${hasTimingData ? ", timing data present" : ""}` };

  // ── Factor 9: Evidence conflicts resolved (4 pts) ────────────────────────────
  const openConflicts = rawConflicts.filter((c: any) => c.status === "open").length;
  const conflictPoints = openConflicts === 0 ? 4 : openConflicts <= 2 ? 2 : 0;
  score += conflictPoints;
  breakdown.conflicts = { points: conflictPoints, max: 4, label: "Evidence conflicts resolved", note: openConflicts > 0 ? `${openConflicts} open conflicts reduce confidence — resolve or dismiss before proceeding` : "No open conflicts" };

  // ── Bonus: Metrics coverage (up to 5 pts) ────────────────────────────────────
  const hasCurrentKPIs = !!(procCtx?.currentKPIs?.trim());
  const hasTargetKPIs = !!(procCtx?.targetKPIs?.trim());
  const metricsPoints = hasCurrentKPIs && hasTargetKPIs ? 5 : hasCurrentKPIs || hasTargetKPIs ? 2 : 0;
  // Note: metricsPoints don't add to score (bonus capped at 0 for now to avoid inflation) — used for gate blockers only
  breakdown.metrics = { points: metricsPoints, max: 5, label: "KPI coverage", note: hasCurrentKPIs && hasTargetKPIs ? "Current and target KPIs both defined" : hasCurrentKPIs ? "Current KPIs defined — add target KPIs" : "No KPIs defined yet" };

  // ── Bonus: Evidence gap planning (up to 3 pts) ────────────────────────────────
  // Awarded when the consultant has documented what is still missing (roles/systems/documents to collect)
  const hasMissingRoles = !!(procCtx?.missingRolesToInterview?.trim());
  const hasMissingSystems = !!(procCtx?.missingSystemsToCapture?.trim());
  const hasMissingDocs = !!(procCtx?.missingDocumentsToCollect?.trim());
  const gapPlanningFilled = [hasMissingRoles, hasMissingSystems, hasMissingDocs].filter(Boolean).length;
  const gapPlanningPoints = gapPlanningFilled >= 3 ? 3 : gapPlanningFilled >= 2 ? 2 : gapPlanningFilled >= 1 ? 1 : 0;
  // These points are informational only (do not inflate the 100-pt score) but shown in breakdown
  breakdown.evidenceGapPlanning = { points: gapPlanningPoints, max: 3, label: "Evidence gap planning", note: gapPlanningFilled === 0 ? "No evidence gaps documented — record missing roles, systems, and documents to guide further capture" : `${gapPlanningFilled}/3 gap-planning fields completed` };

  // ── Evidence-State Model ──────────────────────────────────────────────────────
  // States are derived from explicit boolean evidence conditions — not score alone.
  const hasCoreDefinitionForState = !!(procCtx?.processName?.trim() && procCtx?.processTrigger?.trim() && procCtx?.endState?.trim() && procCtx?.caseObject?.trim());
  const contentStepCount = steps.filter((s: any) => s.stepType !== "start" && s.stepType !== "end").length;
  const uniqueRolesInSteps = new Set(steps.map((s: any) => s.swimlane ?? s.ownerRole).filter(Boolean)).size;
  const hasAnyRoles = uniqueRolesInSteps >= 1 || !!(procCtx?.rolesInvolved?.trim()) || !!(procCtx?.teamsInvolved?.trim());
  const hasAccountableOwner = !!(procCtx?.accountableOwner?.trim());
  const hasKpiTargets = !!(procCtx?.targetKPIs?.trim());

  // Explicit conditions per state
  const conditions = {
    coreDefinition:    hasCoreDefinitionForState,
    properlyScoped:    scopeStatus === "properly_scoped",
    stepCoverage:      contentStepCount >= 5,
    roleCoverage:      hasAnyRoles,
    evidencePresent:   rawEvidenceSources.length >= 1,
    conflictBurden:    openConflicts <= 2,
    kpiCoverage:       hasCurrentKPIs,
    ownerDefined:      hasAccountableOwner,
    exceptionPath:     hasExceptionPath,
    traceMaturity:     traceCount >= 1,
    variantMaturity:   rawVariants.length >= 1,
    evidenceDiversity: rawEvidenceSources.length >= 2,
    deepStepCoverage:  contentStepCount >= 8,
    targetKPIs:        hasKpiTargets,
    evidenceGapsPlanned: gapPlanningFilled >= 1,
  };

  // "insufficient_evidence" — ANY critical condition fails
  const isInsufficient = !conditions.coreDefinition || contentStepCount < 3 || !conditions.evidencePresent;

  // "draft_only" — passes insufficient, but scope/steps/roles not yet solid
  const isDraftOnly = !isInsufficient && (
    !conditions.properlyScoped || !conditions.stepCoverage || !conditions.roleCoverage
  );

  // "ready_for_asis" — all core conditions met
  const isReadyForAsis = !isInsufficient && !isDraftOnly && (
    conditions.properlyScoped && conditions.stepCoverage && conditions.roleCoverage &&
    conditions.evidencePresent && conditions.conflictBurden && score >= 45
  );

  // "high_confidence" — ready + depth conditions met
  const isHighConfidence = isReadyForAsis && (
    conditions.exceptionPath && conditions.deepStepCoverage &&
    (conditions.traceMaturity || conditions.evidenceDiversity) && score >= 70
  );

  type ReadinessState = "insufficient_evidence" | "draft_only" | "ready_for_asis" | "high_confidence";
  const readinessState: ReadinessState = isHighConfidence ? "high_confidence"
    : isReadyForAsis ? "ready_for_asis"
    : isDraftOnly ? "draft_only"
    : "insufficient_evidence";

  const stateConfig: Record<ReadinessState, { label: string; detail: string; nextState: ReadinessState | null; nextStateLabel: string | null }> = {
    insufficient_evidence: {
      label: "Insufficient Evidence",
      detail: "The capture does not yet have enough substance for reliable analysis. Core process definition, a minimum of 3 steps, and at least one evidence source are all required.",
      nextState: "draft_only",
      nextStateLabel: "Draft Only",
    },
    draft_only: {
      label: "Draft Only",
      detail: "The basic inputs are present but the process is not yet properly scoped, does not have enough steps, or role coverage is missing. Analysis will be too shallow to be trustworthy.",
      nextState: "ready_for_asis",
      nextStateLabel: "Ready for AS-IS",
    },
    ready_for_asis: {
      label: "Ready for AS-IS",
      detail: "The process is properly scoped, has sufficient steps and role coverage, and at least one evidence source. AI analysis will be grounded. Deepen evidence and exception paths to reach High Confidence.",
      nextState: "high_confidence",
      nextStateLabel: "High Confidence",
    },
    high_confidence: {
      label: "High Confidence",
      detail: "Strong, well-evidenced capture with exception paths, trace data or evidence diversity, and deep step coverage. Root cause generation and diagnostic analysis will be highly reliable.",
      nextState: null,
      nextStateLabel: null,
    },
  };

  const cfg = stateConfig[readinessState];
  const label = cfg.label;
  const detail = cfg.detail;

  // Missing conditions for the next state
  const readinessMissing: string[] = [];
  if (!conditions.coreDefinition) readinessMissing.push("Process name, trigger, end state, and process object are all required in the Process Definition Pack");
  if (contentStepCount < 3) readinessMissing.push(`Only ${contentStepCount} content steps — minimum 3 to escape Insufficient Evidence`);
  else if (!conditions.stepCoverage) readinessMissing.push(`Only ${contentStepCount} content steps — add ${5 - contentStepCount} more to reach properly captured`);
  else if (!conditions.deepStepCoverage) readinessMissing.push(`${contentStepCount} steps — 8 or more produces high-confidence root cause analysis`);
  if (!conditions.evidencePresent) readinessMissing.push("No evidence sources added — add a capture session, file, or text note");
  else if (!conditions.evidenceDiversity) readinessMissing.push("Only one evidence type — add a second source type (e.g. add data file alongside a session note)");
  if (!conditions.properlyScoped) {
    if (scopeStatus === "not_scoped") readinessMissing.push("Scope is not defined — add process boundaries, roles, and systems to reach 'Properly Scoped'");
    else readinessMissing.push("Scope is partially defined — complete boundaries/in-out scope AND roles/teams AND systems to reach 'Properly Scoped'");
  }
  if (!conditions.roleCoverage) readinessMissing.push("No roles or teams identified — assign roles to steps or fill Roles Involved in the Context tab");
  if (!conditions.conflictBurden) readinessMissing.push(`${openConflicts} unresolved evidence conflicts — resolve or dismiss them`);
  if (!conditions.kpiCoverage) readinessMissing.push("No current KPIs defined — add baseline performance metrics");
  if (!conditions.ownerDefined) readinessMissing.push("Accountable owner not named — who is responsible for this process end-to-end?");
  if (!conditions.exceptionPath) readinessMissing.push("Exception paths not documented — capture at least one exception, rework, or escalation scenario");
  if (!conditions.traceMaturity && !conditions.evidenceDiversity) readinessMissing.push("No case traces or event log data — add trace data or a second evidence source");
  if (!conditions.targetKPIs) readinessMissing.push("Target KPIs not defined — add desired performance outcomes");

  // Next state advice
  const readinessNextStep = cfg.nextState === null
    ? "This engagement is ready for full diagnostic analysis and client review."
    : `To reach '${cfg.nextStateLabel}': ${readinessMissing.slice(0, 3).join("; ")}.`;

  // ── Gate assessment ───────────────────────────────────────────────────────────
  const gateStatus: "pass" | "warn" | "fail" = readinessState === "high_confidence" ? "pass"
    : readinessState === "ready_for_asis" ? "pass"
    : readinessState === "draft_only" ? "warn"
    : "fail";

  const gateBlockers: string[] = [];
  if (!conditions.coreDefinition) gateBlockers.push("Complete the Process Definition Pack — process name, trigger, end state, and process object are all required");
  if (!conditions.properlyScoped) {
    if (scopeStatus === "not_scoped") gateBlockers.push("Define scope: add boundaries, roles/teams, and systems in the Context tab");
    else gateBlockers.push("Complete scope: boundaries AND roles/teams AND systems are all needed for 'Properly Scoped'");
  }
  if (contentStepCount < 5) gateBlockers.push(`Add more process steps — currently ${contentStepCount} content steps, minimum 5 required`);
  else if (!conditions.deepStepCoverage) gateBlockers.push(`${contentStepCount} steps — 8+ steps produces more reliable root cause analysis`);
  if (!conditions.evidencePresent) gateBlockers.push("Add at least one evidence source (session, file, or note) before running analysis");
  if (!conditions.roleCoverage) gateBlockers.push("Assign roles to process steps or list roles/teams in the Context tab");
  if (!conditions.conflictBurden) gateBlockers.push(`${openConflicts} unresolved evidence conflicts — resolve or dismiss before proceeding`);
  if (!conditions.kpiCoverage) gateBlockers.push("Add current KPIs in the Context tab to enable quantified impact assessment");
  if (!conditions.exceptionPath) gateBlockers.push("Exception paths not yet captured — document at least one exception or rework scenario");
  if (!conditions.ownerDefined) gateBlockers.push("Name the accountable owner of this process in the Process Definition Pack");

  // ── Persist to processContextTable ───────────────────────────────────────────
  if (rawProcCtx[0]) {
    await db.update(processContextTable)
      .set({
        captureStrengthScore: score,
        captureStrengthLabel: label,
        captureStrengthDetail: detail,
        scopeStatus,
      } as any)
      .where(eq(processContextTable.engagementId, engId));
  } else if (scopeStatus !== "not_scoped") {
    await db.insert(processContextTable).values({
      engagementId: engId,
      captureStrengthScore: score,
      captureStrengthLabel: label,
      scopeStatus,
    } as any).onConflictDoNothing();
  }

  const discoveryVolumeFields = ["processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact"] as const;
  const volCtx = clientCtx as any;
  const discoveryVolumeFilled = discoveryVolumeFields.filter(f => volCtx?.[f] && String(volCtx[f]).trim().length > 0).length;
  const discoveryVolumeContext = {
    processVolume: volCtx?.processVolume ?? null,
    estimatedCycleTime: volCtx?.estimatedCycleTime ?? null,
    errorOrReworkRate: volCtx?.errorOrReworkRate ?? null,
    estimatedCostImpact: volCtx?.estimatedCostImpact ?? null,
    filledCount: discoveryVolumeFilled,
    totalCount: discoveryVolumeFields.length,
    isComplete: discoveryVolumeFilled === discoveryVolumeFields.length,
  };

  res.json({
    score, label, detail, breakdown, scopeStatus, gateStatus, gateBlockers,
    readinessState,
    readinessConditions: conditions,
    readinessMissing,
    readinessNextStep,
    discoveryVolumeContext,
  });
});

// ── Phase Gate Check — can this engagement advance to the next phase? ─────────
// Returns structured gate result: { allowed, gateStatus, reasons, actions }

router.get("/capture/:engId/gate-check", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const toPhase = parseInt((req.query.toPhase as string) ?? "2", 10);

  const [rawProcCtx, rawSteps, rawClientCtx, rawTraces, rawEvidenceSources] = await Promise.all([
    db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)),
    db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis"))),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(tracesTable).where(eq(tracesTable.engagementId, engId)),
    db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId)),
  ]);

  const procCtx = rawProcCtx[0] ? decryptFields(rawProcCtx[0], PROC_CONTEXT_FIELDS) : null;
  const clientCtx = rawClientCtx[0] ? decryptFields(rawClientCtx[0], CTX_FIELDS) : null;
  const steps = decryptMany(rawSteps, STEP_FIELDS);

  type GateCriterion = { id: string; label: string; status: "pass" | "warn" | "fail"; note: string; action?: string };
  const criteria: GateCriterion[] = [];
  const blockers: string[] = [];

  if (toPhase === 2) {
    // Gate: Capture → Analyse
    const hasProcessName = !!(procCtx as any)?.processName;
    const hasTrigger = !!(procCtx as any)?.processTrigger;
    const hasEndState = !!(procCtx as any)?.endState;
    const stepCount = steps.length;
    const hasDiscovery = !!(clientCtx as any)?.problemStatement;

    criteria.push({
      id: "process_name", label: "Process named and described",
      status: hasProcessName ? "pass" : "fail", note: hasProcessName ? "Process name defined" : "No process name set",
      action: hasProcessName ? undefined : "Open the Context tab and complete the Process Definition Pack",
    });
    criteria.push({
      id: "trigger_end", label: "Trigger and end-state defined",
      status: hasTrigger && hasEndState ? "pass" : hasProcessName ? "warn" : "fail",
      note: hasTrigger && hasEndState ? "Trigger and end-state defined" : "Trigger or end-state missing",
      action: !hasTrigger || !hasEndState ? "Define what starts and ends this process in the Context tab" : undefined,
    });
    criteria.push({
      id: "discovery", label: "Discovery interview completed",
      status: hasDiscovery ? "pass" : "warn", note: hasDiscovery ? "Discovery context present" : "No discovery context — analysis will lack client framing",
      action: !hasDiscovery ? "Complete the discovery interview first" : undefined,
    });
    criteria.push({
      id: "steps", label: "Process steps captured (min. 6)",
      status: stepCount >= 6 ? "pass" : stepCount >= 3 ? "warn" : "fail",
      note: `${stepCount} AS-IS steps captured`,
      action: stepCount < 6 ? `Add ${6 - stepCount} more steps — currently ${stepCount}` : undefined,
    });
    criteria.push({
      id: "evidence", label: "At least one evidence source",
      status: rawEvidenceSources.length >= 1 ? "pass" : "warn",
      note: rawEvidenceSources.length > 0 ? `${rawEvidenceSources.length} evidence source(s) registered` : "No evidence sources — analysis will be based on manual input only",
      action: rawEvidenceSources.length === 0 ? "Register at least one evidence source (document, recording, data file)" : undefined,
    });

    const hardBlocks = criteria.filter(c => c.status === "fail");
    blockers.push(...hardBlocks.filter(c => c.action).map(c => c.action!));

    const allowed = hardBlocks.length === 0;
    const gateStatus: "pass" | "warn" | "fail" = hardBlocks.length > 0 ? "fail" : criteria.some(c => c.status === "warn") ? "warn" : "pass";

    res.json({ allowed, gateStatus, criteria, blockers, toPhase });
    return;
  }

  if (toPhase === 3) {
    // Gate: Analyse → Design
    const hasAnalysis = rawProcCtx.length > 0;
    criteria.push({
      id: "capture_ready", label: "Capture readiness score ≥ 65",
      status: (rawProcCtx[0]?.captureStrengthScore ?? 0) >= 65 ? "pass" : "warn",
      note: `Capture score: ${rawProcCtx[0]?.captureStrengthScore ?? 0}`,
      action: (rawProcCtx[0]?.captureStrengthScore ?? 0) < 65 ? "Strengthen capture before proceeding to design" : undefined,
    });

    const allowed = true;
    const gateStatus: "pass" | "warn" | "fail" = criteria.some(c => c.status === "fail") ? "fail" : criteria.some(c => c.status === "warn") ? "warn" : "pass";
    res.json({ allowed, gateStatus, criteria, blockers, toPhase });
    return;
  }

  // Default: allow with no criteria
  res.json({ allowed: true, gateStatus: "pass", criteria: [], blockers: [], toPhase });
});

// ── Part 4C: Capture Gaps CRUD ────────────────────────────────────────────────

router.get("/capture/:engId/gaps", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const rawGaps = await db.select().from(captureGapsTable)
    .where(eq(captureGapsTable.engagementId, engId))
    .orderBy(asc(captureGapsTable.sortOrder));
  res.json(decryptMany(rawGaps, GAP_FIELDS));
});

router.post("/capture/:engId/gaps", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { area, severity, gapDescription, questionsToAsk } = req.body as Record<string, any>;
  if (!area) { res.status(400).json({ error: "area is required" }); return; }
  const existing = await db.select().from(captureGapsTable).where(eq(captureGapsTable.engagementId, engId));
  const sortOrder = existing.length;
  const [gap] = await db.insert(captureGapsTable).values(
    encryptFields({
      engagementId: engId,
      area,
      severity: severity ?? "medium",
      gapDescription: gapDescription ?? null,
      questionsToAsk: Array.isArray(questionsToAsk) ? JSON.stringify(questionsToAsk) : (questionsToAsk ?? null),
      status: "open",
      discoveredFrom: "consultant_manual",
      sortOrder,
    } as any, GAP_FIELDS)
  ).returning();
  res.status(201).json(decryptFields(gap, GAP_FIELDS));
});

router.patch("/capture/:engId/gaps/:gapId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const gapId = parseInt(Array.isArray(req.params.gapId) ? req.params.gapId[0] : req.params.gapId, 10);
  const { area, severity, gapDescription, questionsToAsk, status, addressedNote } = req.body as Record<string, any>;
  const updateData: Record<string, any> = {};
  if (area !== undefined) updateData.area = area;
  if (severity !== undefined) updateData.severity = severity;
  if (gapDescription !== undefined) updateData.gapDescription = gapDescription;
  if (questionsToAsk !== undefined) updateData.questionsToAsk = Array.isArray(questionsToAsk) ? JSON.stringify(questionsToAsk) : questionsToAsk;
  if (status !== undefined) {
    updateData.status = status;
    if (status !== "open") updateData.addressedAt = new Date();
  }
  if (addressedNote !== undefined) updateData.addressedNote = addressedNote;
  const [gap] = await db.update(captureGapsTable)
    .set(encryptFields(updateData as any, GAP_FIELDS))
    .where(and(eq(captureGapsTable.id, gapId), eq(captureGapsTable.engagementId, engId)))
    .returning();
  if (!gap) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(gap, GAP_FIELDS));
});

router.delete("/capture/:engId/gaps/:gapId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const gapId = parseInt(Array.isArray(req.params.gapId) ? req.params.gapId[0] : req.params.gapId, 10);
  await db.delete(captureGapsTable).where(and(eq(captureGapsTable.id, gapId), eq(captureGapsTable.engagementId, engId)));
  res.sendStatus(204);
});

// ── Step manual-edit endpoints ─────────────────────────────────────────────────

// PATCH /capture/:engId/steps/:stepId — update any editable step field
router.patch("/capture/:engId/steps/:stepId", requireAuth, express.json({ limit: "1mb" }), async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const stepId = parseInt(Array.isArray(req.params.stepId) ? req.params.stepId[0] : req.params.stepId, 10);
  if (isNaN(engId) || isNaN(stepId)) { res.status(400).json({ error: "Invalid ids" }); return; }

  // Verify the step belongs to this engagement
  const [existing] = await db.select().from(processStepsTable).where(and(eq(processStepsTable.id, stepId), eq(processStepsTable.engagementId, engId))).limit(1);
  if (!existing) { res.status(404).json({ error: "Step not found" }); return; }

  const { stepName, stepType, swimlane, pathLabel, gatewayType, terminatesPath, isParallelTrack, sortOrder, clientNotes } = req.body as Record<string, any>;
  const patch: Record<string, any> = {};

  if (stepName !== undefined) patch.stepName = String(stepName).trim().slice(0, 300);
  if (stepType !== undefined) patch.stepType = String(stepType);
  if (swimlane !== undefined) patch.swimlane = String(swimlane).slice(0, 200);
  if (pathLabel !== undefined) patch.pathLabel = pathLabel === null || pathLabel === "" ? null : String(pathLabel).slice(0, 200);
  if (gatewayType !== undefined) patch.gatewayType = gatewayType === null || gatewayType === "" ? null : String(gatewayType);
  if (terminatesPath !== undefined) patch.terminatesPath = Boolean(terminatesPath);
  if (isParallelTrack !== undefined) patch.isParallelTrack = Boolean(isParallelTrack);
  if (sortOrder !== undefined && !isNaN(Number(sortOrder))) patch.sortOrder = Number(sortOrder);
  if (clientNotes !== undefined) patch.clientNotes = clientNotes === null || clientNotes === "" ? null : String(clientNotes).slice(0, 2000);

  if (Object.keys(patch).length === 0) { res.status(400).json({ error: "No valid fields provided" }); return; }

  const [updated] = await db.update(processStepsTable).set(encryptFields(patch, STEP_FIELDS) as any).where(eq(processStepsTable.id, stepId)).returning();
  await rebuildInferredProcessEdges(engId, normaliseProcessGraphLayer(existing.layer));
  res.json({ step: decryptFields(updated, STEP_FIELDS) });
});

// POST /capture/:engId/steps — create a new step
router.post("/capture/:engId/steps", requireAuth, express.json({ limit: "1mb" }), async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement id" }); return; }

  const { stepName, stepType, swimlane, pathLabel, gatewayType, terminatesPath, isParallelTrack, sortOrder, layer } = req.body as Record<string, any>;

  if (!stepName?.trim()) { res.status(400).json({ error: "stepName is required" }); return; }

  // Find the max sortOrder for this engagement to place new step at the end
  const existing = await db.select({ sortOrder: processStepsTable.sortOrder }).from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const maxOrder = existing.reduce((m, s) => Math.max(m, s.sortOrder ?? 0), 0);

  const [created] = await db.insert(processStepsTable).values(encryptFields({
    engagementId: engId,
    stepName: String(stepName).trim().slice(0, 300),
    stepType: stepType ? String(stepType) : "task",
    swimlane: swimlane ? String(swimlane).slice(0, 200) : null,
    pathLabel: pathLabel ? String(pathLabel).slice(0, 200) : null,
    gatewayType: gatewayType ? String(gatewayType) : null,
    terminatesPath: Boolean(terminatesPath),
    isParallelTrack: Boolean(isParallelTrack),
    sortOrder: sortOrder != null && !isNaN(Number(sortOrder)) ? Number(sortOrder) : maxOrder + 1,
    layer: layer ? String(layer) : "asis",
    aiGenerated: false,
    confidence: 1.0,
    evidenceStatus: "observed",
  } as any, STEP_FIELDS) as any).returning();

  await rebuildInferredProcessEdges(engId, normaliseProcessGraphLayer(layer));
  res.status(201).json({ step: decryptFields(created, STEP_FIELDS) });
});

// DELETE /capture/:engId/steps/:stepId — delete a step
router.delete("/capture/:engId/steps/:stepId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const stepId = parseInt(Array.isArray(req.params.stepId) ? req.params.stepId[0] : req.params.stepId, 10);
  if (isNaN(engId) || isNaN(stepId)) { res.status(400).json({ error: "Invalid ids" }); return; }

  const deleted = await db.delete(processStepsTable).where(and(eq(processStepsTable.id, stepId), eq(processStepsTable.engagementId, engId))).returning();
  if (!deleted.length) { res.status(404).json({ error: "Step not found" }); return; }
  await rebuildInferredProcessEdges(engId, normaliseProcessGraphLayer(deleted[0]?.layer));
  res.status(204).end();
});

// ── Part 5B: PATCH variant intent ─────────────────────────────────────────────

router.patch("/capture/:engId/variants/:variantId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const variantId = parseInt(Array.isArray(req.params.variantId) ? req.params.variantId[0] : req.params.variantId, 10);
  const { variantIntent, variantNote, isKnownToManagement, shouldBeEliminated } = req.body as Record<string, any>;
  const updateData: Record<string, any> = {};
  if (variantIntent !== undefined) updateData.variantIntent = variantIntent;
  if (variantNote !== undefined) updateData.variantNote = variantNote;
  if (isKnownToManagement !== undefined) updateData.isKnownToManagement = Boolean(isKnownToManagement);
  if (shouldBeEliminated !== undefined) updateData.shouldBeEliminated = Boolean(shouldBeEliminated);
  const [variant] = await db.update(variantsTable)
    .set(updateData)
    .where(and(eq(variantsTable.id, variantId), eq(variantsTable.engagementId, engId)))
    .returning();
  if (!variant) { res.status(404).json({ error: "Not found" }); return; }
  res.json(variant);
});

// ── Process Areas ─────────────────────────────────────────────────────────────

// A) GET /capture/:engId/process-areas
router.get("/capture/:engId/process-areas", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement id" }); return; }
  const areas = await db
    .select({
      id: processAreasTable.id,
      name: processAreasTable.name,
      description: processAreasTable.description,
      areaType: processAreasTable.areaType,
      branchLabel: processAreasTable.branchLabel,
      sortOrder: processAreasTable.sortOrder,
      colour: processAreasTable.colour,
      isParallel: processAreasTable.isParallel,
    })
    .from(processAreasTable)
    .where(eq(processAreasTable.engagementId, engId))
    .orderBy(processAreasTable.sortOrder);
  res.json(areas);
});

// B) POST /capture/:engId/process-areas
router.post("/capture/:engId/process-areas", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement id" }); return; }
  const { name, description, areaType, branchLabel, colour, isParallel } = req.body as Record<string, any>;
  if (!name?.trim()) { res.status(400).json({ error: "name is required" }); return; }
  // Place at end
  const existing = await db.select({ sortOrder: processAreasTable.sortOrder }).from(processAreasTable).where(eq(processAreasTable.engagementId, engId));
  const maxSort = existing.length > 0 ? Math.max(...existing.map(e => e.sortOrder)) + 1 : 0;
  const [area] = await db.insert(processAreasTable).values({
    engagementId: engId,
    name: name.trim(),
    description: description ?? null,
    areaType: areaType ?? "main",
    branchLabel: branchLabel ?? null,
    colour: colour ?? null,
    isParallel: isParallel ?? false,
    sortOrder: maxSort,
  }).returning();
  res.status(201).json(area);
});

// C) PATCH /capture/:engId/process-areas/:areaId
router.patch("/capture/:engId/process-areas/:areaId", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const areaId = parseInt(Array.isArray(req.params.areaId) ? req.params.areaId[0] : req.params.areaId, 10);
  if (isNaN(engId) || isNaN(areaId)) { res.status(400).json({ error: "Invalid ids" }); return; }
  const [existing] = await db.select().from(processAreasTable).where(and(eq(processAreasTable.id, areaId), eq(processAreasTable.engagementId, engId)));
  if (!existing) { res.status(404).json({ error: "Area not found" }); return; }
  const { name, description, areaType, branchLabel, colour, isParallel, sortOrder } = req.body as Record<string, any>;
  const patch: Record<string, any> = {};
  if (name !== undefined) patch.name = String(name).trim().slice(0, 200);
  if (description !== undefined) patch.description = description ?? null;
  if (areaType !== undefined) patch.areaType = String(areaType);
  if (branchLabel !== undefined) patch.branchLabel = branchLabel ?? null;
  if (colour !== undefined) patch.colour = colour ?? null;
  if (isParallel !== undefined) patch.isParallel = Boolean(isParallel);
  if (sortOrder !== undefined && !isNaN(Number(sortOrder))) patch.sortOrder = Number(sortOrder);
  if (Object.keys(patch).length === 0) { res.status(400).json({ error: "No valid fields" }); return; }
  const [updated] = await db.update(processAreasTable).set(patch).where(eq(processAreasTable.id, areaId)).returning();
  res.json(updated);
});

// D) DELETE /capture/:engId/process-areas/:areaId
router.delete("/capture/:engId/process-areas/:areaId", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const areaId = parseInt(Array.isArray(req.params.areaId) ? req.params.areaId[0] : req.params.areaId, 10);
  if (isNaN(engId) || isNaN(areaId)) { res.status(400).json({ error: "Invalid ids" }); return; }
  // Unassign all steps in this area
  await db.update(processStepsTable).set({ processAreaId: null }).where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.processAreaId, areaId)));
  await db.delete(processAreasTable).where(and(eq(processAreasTable.id, areaId), eq(processAreasTable.engagementId, engId)));
  // Clean up connections involving this area
  await db.delete(processAreaConnectionsTable).where(and(eq(processAreaConnectionsTable.engagementId, engId), eq(processAreaConnectionsTable.fromAreaId, areaId)));
  await db.delete(processAreaConnectionsTable).where(and(eq(processAreaConnectionsTable.engagementId, engId), eq(processAreaConnectionsTable.toAreaId, areaId)));
  res.json({ deleted: true });
});

// E) POST /capture/:engId/process-areas/:areaId/assign-steps
router.post("/capture/:engId/process-areas/:areaId/assign-steps", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const areaId = parseInt(Array.isArray(req.params.areaId) ? req.params.areaId[0] : req.params.areaId, 10);
  if (isNaN(engId) || isNaN(areaId)) { res.status(400).json({ error: "Invalid ids" }); return; }
  const { stepIds } = req.body as { stepIds: number[] };
  if (!Array.isArray(stepIds) || stepIds.length === 0) { res.status(400).json({ error: "stepIds required" }); return; }
  await db.update(processStepsTable)
    .set({ processAreaId: areaId })
    .where(and(eq(processStepsTable.engagementId, engId), inArray(processStepsTable.id, stepIds)));
  res.json({ assigned: stepIds.length });
});

// ── Area Connections ──────────────────────────────────────────────────────────

// F) GET /capture/:engId/area-connections
router.get("/capture/:engId/area-connections", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement id" }); return; }
  const conns = await db.select().from(processAreaConnectionsTable).where(eq(processAreaConnectionsTable.engagementId, engId)).orderBy(processAreaConnectionsTable.sortOrder);
  res.json(conns);
});

// F) POST /capture/:engId/area-connections
router.post("/capture/:engId/area-connections", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement id" }); return; }
  const { fromAreaId, toAreaId, connectionType, label, sortOrder } = req.body as Record<string, any>;
  if (!fromAreaId || !toAreaId) { res.status(400).json({ error: "fromAreaId and toAreaId required" }); return; }
  const [conn] = await db.insert(processAreaConnectionsTable).values({
    engagementId: engId,
    fromAreaId: Number(fromAreaId),
    toAreaId: Number(toAreaId),
    connectionType: connectionType ?? "sequence",
    label: label ?? null,
    sortOrder: sortOrder ?? 0,
  }).returning();
  res.status(201).json(conn);
});

// F) DELETE /capture/:engId/area-connections/:id
router.delete("/capture/:engId/area-connections/:id", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  if (isNaN(engId) || isNaN(id)) { res.status(400).json({ error: "Invalid ids" }); return; }
  await db.delete(processAreaConnectionsTable).where(and(eq(processAreaConnectionsTable.id, id), eq(processAreaConnectionsTable.engagementId, engId)));
  res.json({ deleted: true });
});

// G) POST /capture/:engId/area-connections/auto-generate
router.post("/capture/:engId/area-connections/auto-generate", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement id" }); return; }
  const areas = await db.select().from(processAreasTable).where(eq(processAreasTable.engagementId, engId)).orderBy(processAreasTable.sortOrder);
  // Clear existing auto-generated connections
  await db.delete(processAreaConnectionsTable).where(eq(processAreaConnectionsTable.engagementId, engId));
  const connections: Array<{
    engagementId: number; fromAreaId: number; toAreaId: number;
    connectionType: string; label: string | null; sortOrder: number;
  }> = [];
  const mainAreas = areas.filter(a => !a.isParallel);
  const parallelAreas = areas.filter(a => a.isParallel);
  // Sequential connections between main areas
  for (let i = 0; i < mainAreas.length - 1; i++) {
    connections.push({
      engagementId: engId,
      fromAreaId: mainAreas[i].id,
      toAreaId: mainAreas[i + 1].id,
      connectionType: mainAreas[i + 1].areaType === "branch" ? "branch" : "sequence",
      label: mainAreas[i + 1].branchLabel ?? null,
      sortOrder: i,
    });
  }
  // Parallel connections from first main area
  if (mainAreas[0]) {
    for (const pa of parallelAreas) {
      connections.push({
        engagementId: engId,
        fromAreaId: mainAreas[0].id,
        toAreaId: pa.id,
        connectionType: "parallel",
        label: "Runs concurrently",
        sortOrder: 99,
      });
    }
  }
  if (connections.length > 0) {
    await db.insert(processAreaConnectionsTable).values(connections);
  }
  res.json({ created: connections.length });
});

export default router;
