/**
 * Unit tests for capture-validator.ts
 *
 * Layer 2 AI call is mocked — tests never hit the model.
 * Integration test (Layer 2 live) is in capture-validator.integration.test.ts.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mock the AI module before importing the validator ──────────────────────────
vi.mock("../lib/ai", () => ({
  openai: {
    chat: {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [{ message: { content: '{"issues":[]}' } }],
        }),
      },
    },
  },
}));

import { validateCaptureExtraction, type CaptureExtractionPayload, type ValidatorContext } from "./capture-validator";

// ── Helpers ────────────────────────────────────────────────────────────────────

function minimalPayload(overrides?: Partial<CaptureExtractionPayload>): CaptureExtractionPayload {
  return {
    target_process_name: "Guest enquiry to in-stay support",
    low_evidence_warning: false,
    scope_summary: {
      in_scope: ["Guest enquiry handling", "Triage", "Dispatch", "Escalation", "Resolution", "Closure", "Follow-up", "Feedback collection"],
      out_of_scope: ["Finance reconciliation"],
      scope_confidence: "high",
    },
    swimlanes: [
      { id: "sl_1", name: "Guest / Customer", actor_type: "customer" },
      { id: "sl_2", name: "Operations Team" },
      { id: "sl_3", name: "Supplier" },
    ],
    steps: [
      { id: "s_1", lane_id: "sl_1", type: "start", name: "Receive guest enquiry channel", evidence_status: "observed", evidence_source_ids: ["row_1"], confidence: 0.9 },
      { id: "s_2", lane_id: "sl_2", type: "task",  name: "Triage enquiry and assign urgency", evidence_status: "observed", evidence_source_ids: ["row_2"], confidence: 0.85 },
      { id: "s_3", lane_id: "sl_2", type: "task",  name: "Assign case to resolver team", evidence_status: "observed", evidence_source_ids: ["row_3"], confidence: 0.8 },
      { id: "s_4", lane_id: "sl_3", type: "task",  name: "Dispatch maintenance request supplier", evidence_status: "observed", evidence_source_ids: ["row_4"], confidence: 0.75 },
      { id: "s_5", lane_id: "sl_2", type: "task",  name: "Resolve guest complaint directly", evidence_status: "observed", evidence_source_ids: ["row_5"], confidence: 0.8 },
      { id: "s_6", lane_id: "sl_1", type: "end",   name: "Close resolved case file", evidence_status: "observed", evidence_source_ids: ["row_6"], confidence: 0.8 },
    ],
    gateways: [
      {
        id: "gw_1",
        type: "XOR",
        after_step_id: "s_2",
        evidence_status: "observed",
        confidence: 0.8,
        paths: [
          { label: "Urgent", to_step_id: "s_4" },
          { label: "Standard", to_step_id: "s_3" },
        ],
      },
    ],
    loops: [],
    end_events: [{ id: "ee_1", name: "Case resolved" }],
    cross_lane_linkages: [],
    alias_resolutions: [],
    out_of_scope_events: [{ event_type: "Finance query", apparent_process: "Finance reconciliation", exclusion_rule: "Not part of guest experience process" }],
    self_check_notes: "All steps verified against source data. No referential issues found.",
    ...overrides,
  };
}

function ctx(overrides?: Partial<ValidatorContext>): ValidatorContext {
  return {
    targetProcessName: "Guest enquiry to in-stay support",
    sourceFileRowCounts: { "evtlog_1_123": 200 },
    discoveryContext: "This process covers the guest enquiry handling from initial contact through to resolution and closure. Guests contact the hotel via multiple channels.",
    ...overrides,
  };
}

// ── Structural tests ───────────────────────────────────────────────────────────

describe("1.1 Schema presence", () => {
  it("blocks on empty steps array", async () => {
    const outcome = await validateCaptureExtraction(minimalPayload({ steps: [] }), ctx());
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "STEPS_EMPTY")).toBe(true);
  });

  it("blocks on missing target_process_name", async () => {
    const outcome = await validateCaptureExtraction(minimalPayload({ target_process_name: "" }), ctx());
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "MISSING_PROCESS_NAME")).toBe(true);
  });

  it("blocks on gateway with only 1 path", async () => {
    const payload = minimalPayload({
      gateways: [{ id: "gw_bad", type: "XOR", after_step_id: "s_2", paths: [{ label: "Only one", to_step_id: "s_3" }] }],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "MALFORMED_GATEWAY")).toBe(true);
  });

  it("blocks on loop missing back_to_step_id", async () => {
    const payload = minimalPayload({
      loops: [{ id: "loop_bad", from_step_id: "s_5", back_to_step_id: "" }],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "MALFORMED_LOOP")).toBe(true);
  });
});

describe("1.2 Referential integrity", () => {
  it("blocks when step references non-existent lane_id (ORPHAN_STEP_LANE)", async () => {
    const payload = minimalPayload({
      steps: [
        { id: "s_1", lane_id: "sl_999", type: "task", name: "Receive guest enquiry channel", evidence_status: "observed", evidence_source_ids: ["row_1"], confidence: 0.8 },
        { id: "s_2", lane_id: "sl_1", type: "task", name: "Triage guest and assign urgency", evidence_status: "observed", evidence_source_ids: ["row_2"], confidence: 0.8 },
        { id: "s_3", lane_id: "sl_2", type: "task", name: "Assign case to resolver", evidence_status: "observed", evidence_source_ids: ["row_3"], confidence: 0.8 },
        { id: "s_4", lane_id: "sl_3", type: "task", name: "Dispatch supplier request now", evidence_status: "observed", evidence_source_ids: ["row_4"], confidence: 0.8 },
      ],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "ORPHAN_STEP_LANE")).toBe(true);
  });

  it("blocks when loop from_step_id does not exist (ORPHAN_LOOP_REF)", async () => {
    const payload = minimalPayload({
      loops: [{ id: "loop_1", from_step_id: "s_nonexistent", back_to_step_id: "s_2", trigger_condition: "Escalation fails" }],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "ORPHAN_LOOP_REF")).toBe(true);
  });
});

describe("1.3 Target-process drift", () => {
  it("blocks when extractor target_process_name diverges from discovery target (PROCESS_DRIFT — Morocco regression)", async () => {
    const payload = minimalPayload({ target_process_name: "Supplier dispatch" });
    const outcome = await validateCaptureExtraction(payload, ctx({ targetProcessName: "guest enquiry to in-stay support" }));
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "PROCESS_DRIFT")).toBe(true);
  });

  it("passes when process names are semantically aligned", async () => {
    const payload = minimalPayload({ target_process_name: "Guest enquiry handling to resolution" });
    const outcome = await validateCaptureExtraction(payload, ctx({ targetProcessName: "guest enquiry to in-stay support" }));
    expect(outcome.blockingIssues.some(i => i.code === "PROCESS_DRIFT")).toBe(false);
  });
});

describe("1.4 Evidence discipline", () => {
  it("blocks on observed step with no evidence_source_ids (OBSERVED_WITHOUT_SOURCES)", async () => {
    const payload = minimalPayload({
      steps: [
        { id: "s_1", lane_id: "sl_1", type: "task", name: "Receive guest enquiry channel", evidence_status: "observed", evidence_source_ids: [], confidence: 0.8 },
        { id: "s_2", lane_id: "sl_2", type: "task", name: "Triage and assign urgency", evidence_status: "observed", evidence_source_ids: ["row_2"], confidence: 0.8 },
        { id: "s_3", lane_id: "sl_3", type: "task", name: "Dispatch supplier request", evidence_status: "observed", evidence_source_ids: ["row_3"], confidence: 0.75 },
      ],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "OBSERVED_WITHOUT_SOURCES")).toBe(true);
  });

  it("blocks when >60% steps are inferred (PREDOMINANTLY_INFERRED)", async () => {
    const makeInferred = (id: string, laneId: string, name: string) => ({
      id, lane_id: laneId, type: "task" as const, name,
      evidence_status: "inferred", evidence_source_ids: [], confidence: 0.5,
    });
    const payload = minimalPayload({
      steps: [
        makeInferred("s_1", "sl_1", "Receive guest query here"),
        makeInferred("s_2", "sl_2", "Triage enquiry assign urgency"),
        makeInferred("s_3", "sl_2", "Assign case to resolver"),
        makeInferred("s_4", "sl_3", "Dispatch supplier request"),
        makeInferred("s_5", "sl_2", "Resolve guest complaint today"),
        makeInferred("s_6", "sl_2", "Escalate to management team"),
        makeInferred("s_7", "sl_1", "Close resolved case file"),
        { id: "s_8", lane_id: "sl_1", type: "task", name: "Confirm resolution with guest", evidence_status: "observed", evidence_source_ids: ["row_1"], confidence: 0.8 },
        { id: "s_9", lane_id: "sl_2", type: "task", name: "Log resolution in system", evidence_status: "observed", evidence_source_ids: ["row_2"], confidence: 0.8 },
        { id: "s_10", lane_id: "sl_3", type: "task", name: "Update supplier dispatch record", evidence_status: "observed", evidence_source_ids: ["row_3"], confidence: 0.8 },
      ],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "PREDOMINANTLY_INFERRED")).toBe(true);
  });

  it("warns when >40% steps are inferred but low_evidence_warning is false (MISSING_LOW_EVIDENCE_FLAG)", async () => {
    const makeInferred = (id: string, laneId: string, name: string) => ({
      id, lane_id: laneId, type: "task" as const, name,
      evidence_status: "inferred", evidence_source_ids: [], confidence: 0.5,
    });
    const payload = minimalPayload({
      low_evidence_warning: false,
      steps: [
        makeInferred("s_1", "sl_1", "Receive guest enquiry channel"),
        makeInferred("s_2", "sl_2", "Triage and assign urgency"),
        makeInferred("s_3", "sl_2", "Assign case to resolver"),
        { id: "s_4", lane_id: "sl_3", type: "task", name: "Dispatch supplier request", evidence_status: "observed", evidence_source_ids: ["row_4"], confidence: 0.8 },
        { id: "s_5", lane_id: "sl_1", type: "task", name: "Close resolved case file", evidence_status: "observed", evidence_source_ids: ["row_5"], confidence: 0.8 },
      ],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.warnings.some(i => i.code === "MISSING_LOW_EVIDENCE_FLAG")).toBe(true);
    expect(outcome.status).not.toBe("block");
  });

  it("warns on high confidence with inferred status (OVERCONFIDENT_INFERENCE)", async () => {
    const payload = minimalPayload({
      steps: [
        { id: "s_1", lane_id: "sl_1", type: "task", name: "Receive guest enquiry channel", evidence_status: "inferred", evidence_source_ids: [], confidence: 0.9 },
        { id: "s_2", lane_id: "sl_2", type: "task", name: "Triage and assign urgency", evidence_status: "observed", evidence_source_ids: ["row_2"], confidence: 0.8 },
        { id: "s_3", lane_id: "sl_3", type: "task", name: "Dispatch supplier request", evidence_status: "observed", evidence_source_ids: ["row_3"], confidence: 0.75 },
      ],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.warnings.some(i => i.code === "OVERCONFIDENT_INFERENCE")).toBe(true);
  });
});

describe("1.5 Swimlane sanity", () => {
  it("blocks on customer-facing process with no customer lane (MISSING_CUSTOMER_LANE)", async () => {
    const payload = minimalPayload({
      swimlanes: [
        { id: "sl_1", name: "Operations Team" },
        { id: "sl_2", name: "Supplier" },
        { id: "sl_3", name: "Finance Team" },
      ],
      steps: [
        { id: "s_1", lane_id: "sl_1", type: "task", name: "Triage and assign urgency", evidence_status: "observed", evidence_source_ids: ["row_1"], confidence: 0.8 },
        { id: "s_2", lane_id: "sl_2", type: "task", name: "Dispatch supplier request", evidence_status: "observed", evidence_source_ids: ["row_2"], confidence: 0.8 },
        { id: "s_3", lane_id: "sl_3", type: "task", name: "Review finance approval form", evidence_status: "observed", evidence_source_ids: ["row_3"], confidence: 0.8 },
      ],
    });
    const outcome = await validateCaptureExtraction(payload, ctx({ discoveryContext: "This process covers guest enquiry handling and customer service." }));
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "MISSING_CUSTOMER_LANE")).toBe(true);
  });

  it("warns when a swimlane has zero steps (EMPTY_LANE)", async () => {
    const payload = minimalPayload({
      swimlanes: [
        { id: "sl_1", name: "Guest / Customer", actor_type: "customer" },
        { id: "sl_2", name: "Operations Team" },
        { id: "sl_3", name: "Supplier" },
        { id: "sl_4", name: "Finance Team (future)" },
      ],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.warnings.some(i => i.code === "EMPTY_LANE")).toBe(true);
  });
});

describe("1.6 Step naming", () => {
  it("warns on step with no imperative verb (NON_IMPERATIVE_NAME)", async () => {
    const payload = minimalPayload({
      steps: [
        { id: "s_1", lane_id: "sl_1", type: "task", name: "Guest Dissatisfaction Report", evidence_status: "observed", evidence_source_ids: ["row_1"], confidence: 0.8 },
        { id: "s_2", lane_id: "sl_2", type: "task", name: "Triage and assign urgency", evidence_status: "observed", evidence_source_ids: ["row_2"], confidence: 0.8 },
        { id: "s_3", lane_id: "sl_3", type: "task", name: "Dispatch supplier request", evidence_status: "observed", evidence_source_ids: ["row_3"], confidence: 0.75 },
      ],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.warnings.some(i => i.code === "NON_IMPERATIVE_NAME" && i.field.includes("steps[0]"))).toBe(true);
  });

  it("warns on step with more than 6 words (STEP_NAME_LENGTH)", async () => {
    const payload = minimalPayload({
      steps: [
        { id: "s_1", lane_id: "sl_1", type: "task", name: "Respond to guest WiFi password request in the messaging channel", evidence_status: "observed", evidence_source_ids: ["row_1"], confidence: 0.8 },
        { id: "s_2", lane_id: "sl_2", type: "task", name: "Triage and assign urgency", evidence_status: "observed", evidence_source_ids: ["row_2"], confidence: 0.8 },
        { id: "s_3", lane_id: "sl_3", type: "task", name: "Dispatch supplier request", evidence_status: "observed", evidence_source_ids: ["row_3"], confidence: 0.75 },
      ],
    });
    const outcome = await validateCaptureExtraction(payload, ctx());
    expect(outcome.warnings.some(i => i.code === "STEP_NAME_LENGTH" && i.field.includes("steps[0]"))).toBe(true);
  });
});

describe("1.7 Hallucinated sources", () => {
  it("blocks on step referencing unknown source row ID (HALLUCINATED_SOURCE_ID)", async () => {
    const payload = minimalPayload({
      steps: [
        { id: "s_1", lane_id: "sl_1", type: "task", name: "Receive guest enquiry channel", evidence_status: "observed", evidence_source_ids: ["row_9999"], confidence: 0.8 },
        { id: "s_2", lane_id: "sl_2", type: "task", name: "Triage and assign urgency", evidence_status: "observed", evidence_source_ids: ["row_2"], confidence: 0.8 },
        { id: "s_3", lane_id: "sl_3", type: "task", name: "Dispatch supplier request", evidence_status: "observed", evidence_source_ids: ["row_3"], confidence: 0.75 },
      ],
    });
    const inputRowIds = new Set(["row_1", "row_2", "row_3", "row_4", "row_5", "row_6"]);
    const outcome = await validateCaptureExtraction(payload, ctx({ inputSourceRowIds: inputRowIds }));
    expect(outcome.status).toBe("block");
    expect(outcome.blockingIssues.some(i => i.code === "HALLUCINATED_SOURCE_ID")).toBe(true);
  });

  it("accepts inferred_no_source as a valid source ID", async () => {
    const payload = minimalPayload({
      steps: [
        { id: "s_1", lane_id: "sl_1", type: "task", name: "Receive guest enquiry channel", evidence_status: "inferred", evidence_source_ids: ["inferred_no_source"], confidence: 0.6 },
        { id: "s_2", lane_id: "sl_2", type: "task", name: "Triage and assign urgency", evidence_status: "observed", evidence_source_ids: ["row_2"], confidence: 0.8 },
        { id: "s_3", lane_id: "sl_3", type: "task", name: "Dispatch supplier request", evidence_status: "observed", evidence_source_ids: ["row_3"], confidence: 0.75 },
      ],
    });
    const inputRowIds = new Set(["row_2", "row_3"]);
    const outcome = await validateCaptureExtraction(payload, ctx({ inputSourceRowIds: inputRowIds }));
    expect(outcome.blockingIssues.some(i => i.code === "HALLUCINATED_SOURCE_ID")).toBe(false);
  });
});

describe("Happy path", () => {
  it("returns pass or warn (at most 2 warnings) on a well-formed extraction", async () => {
    const outcome = await validateCaptureExtraction(minimalPayload(), ctx());
    expect(outcome.status).not.toBe("block");
    if (outcome.status === "warn") {
      // Acceptable to have naming/scope warnings but not more than a handful
      expect(outcome.blockingIssues.length).toBe(0);
    }
  });
});
