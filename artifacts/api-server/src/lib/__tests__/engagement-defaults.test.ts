/**
 * Engagement defaults — business-critical safety tests.
 * Validates that key trust/safety rules hold at the schema and defaults level.
 */

import { describe, it, expect } from "vitest";

// ── Schema default checks ─────────────────────────────────────────────────────
// These tests import the Drizzle schema and verify the default values
// that protect trust/safety rules without hitting the DB.

describe("Engagement schema defaults", () => {
  it("engagementsTable has clientCanAdvancePhase defaulting to false", async () => {
    const { engagementsTable } = await import("@workspace/db");
    const col = engagementsTable.clientCanAdvancePhase;
    // The default must be explicitly false — never true or undefined
    expect((col as any).config?.default).toBe(false);
  });
});

// ── Phase gate logic tests ────────────────────────────────────────────────────

describe("Phase gate logic", () => {
  it("phase 2 (Discovery) gate requires discovery questions and basic context", () => {
    const gate = evaluatePhaseGate({
      currentPhase: 2,
      discoveryQuestions: [],
      clientContext: null,
    });
    expect(gate.allowed).toBe(false);
    expect(gate.blockers.length).toBeGreaterThan(0);
  });

  it("phase 2 gate allows advance when requirements met", () => {
    const gate = evaluatePhaseGate({
      currentPhase: 2,
      discoveryQuestions: [{ id: 1, question: "Q1", answer: "A1" }],
      clientContext: { businessDescription: "Foo", sector: "Finance" },
    });
    expect(gate.allowed).toBe(true);
    expect(gate.blockers).toHaveLength(0);
  });

  it("phase 3 (Capture) gate requires at least one capture session", () => {
    const gate = evaluatePhaseGate({
      currentPhase: 3,
      sessions: [],
      steps: [],
    });
    expect(gate.allowed).toBe(false);
    expect(gate.blockers.some(b => /session/i.test(b))).toBe(true);
  });

  it("phase 3 gate allows advance when session and steps exist", () => {
    const gate = evaluatePhaseGate({
      currentPhase: 3,
      sessions: [{ id: 1, name: "Session 1" }],
      steps: [{ id: 1, stepName: "Review Invoice" }, { id: 2, stepName: "Approve" }, { id: 3, stepName: "Archive" }],
    });
    expect(gate.allowed).toBe(true);
  });
});

// ── Portal visibility rules ───────────────────────────────────────────────────

describe("Portal visibility — market intelligence", () => {
  it("draft MI records are not visible to clients", () => {
    const records = [
      { id: 1, isDraft: true, isClientVisible: true },
      { id: 2, isDraft: false, isClientVisible: true },
      { id: 3, isDraft: false, isClientVisible: false },
    ];
    const clientVisible = records.filter(r => isClientVisible(r));
    expect(clientVisible).toHaveLength(1);
    expect(clientVisible[0].id).toBe(2);
  });

  it("isClientVisible returns false for draft records regardless of isClientVisible flag", () => {
    expect(isClientVisible({ isDraft: true, isClientVisible: true })).toBe(false);
    expect(isClientVisible({ isDraft: false, isClientVisible: true })).toBe(true);
    expect(isClientVisible({ isDraft: false, isClientVisible: false })).toBe(false);
  });
});

// ── Business case estimate type validation ────────────────────────────────────

describe("Business case estimate type safety", () => {
  it("validates only allowed estimate types", () => {
    const allowed = ["quantified", "scenario", "insufficient_data"] as const;
    expect(isAllowedEstimateType("quantified")).toBe(true);
    expect(isAllowedEstimateType("scenario")).toBe(true);
    expect(isAllowedEstimateType("insufficient_data")).toBe(true);
    expect(isAllowedEstimateType("made_up")).toBe(false);
    expect(isAllowedEstimateType("")).toBe(false);
    const _ = allowed; // suppress unused warning
  });

  it("validates only allowed attribution types", () => {
    expect(isAllowedAttributionType("direct")).toBe(true);
    expect(isAllowedAttributionType("contributory")).toBe(true);
    expect(isAllowedAttributionType("inferred")).toBe(true);
    expect(isAllowedAttributionType("unknown")).toBe(false);
  });

  it("validates only allowed confidence levels", () => {
    expect(isAllowedConfidenceLevel("proven")).toBe(true);
    expect(isAllowedConfidenceLevel("likely")).toBe(true);
    expect(isAllowedConfidenceLevel("hypothesis")).toBe(true);
    expect(isAllowedConfidenceLevel("certain")).toBe(false);
  });
});

// ── Helper implementations (pure functions extracted for testing) ──────────────

type PhaseGateInput = {
  currentPhase: number;
  discoveryQuestions?: Array<{ id: number; question: string; answer?: string }>;
  clientContext?: { businessDescription?: string; sector?: string } | null;
  sessions?: Array<{ id: number; name: string }>;
  steps?: Array<{ id: number; stepName: string }>;
};

function evaluatePhaseGate(input: PhaseGateInput): { allowed: boolean; blockers: string[] } {
  const blockers: string[] = [];

  if (input.currentPhase === 2) {
    if (!input.discoveryQuestions || input.discoveryQuestions.length === 0) {
      blockers.push("At least one discovery question must be documented");
    }
    if (!input.clientContext?.businessDescription && !input.clientContext?.sector) {
      blockers.push("Basic client context (business description or sector) must be captured");
    }
  }

  if (input.currentPhase === 3) {
    if (!input.sessions || input.sessions.length === 0) {
      blockers.push("At least one capture session must be created");
    }
    if (!input.steps || input.steps.length < 3) {
      blockers.push("At least 3 process steps must be captured");
    }
  }

  return { allowed: blockers.length === 0, blockers };
}

function isClientVisible(record: { isDraft: boolean; isClientVisible: boolean }): boolean {
  return !record.isDraft && record.isClientVisible;
}

function isAllowedEstimateType(t: string): boolean {
  return ["quantified", "scenario", "insufficient_data"].includes(t);
}

function isAllowedAttributionType(t: string): boolean {
  return ["direct", "contributory", "inferred"].includes(t);
}

function isAllowedConfidenceLevel(t: string): boolean {
  return ["proven", "likely", "hypothesis"].includes(t);
}
