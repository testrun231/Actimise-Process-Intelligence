import { describe, it, expect } from "vitest";

// ── Pure helper functions extracted from the traceability logic ────────────────

type TraceabilityStatus = "full" | "partial" | "none";

function deriveTraceabilityStatus(opts: {
  hasRootCause: boolean;
  hasEvidence: boolean;
  hasSops?: boolean;
}): TraceabilityStatus {
  const { hasRootCause, hasEvidence, hasSops = false } = opts;
  if (hasRootCause && hasEvidence) return "full";
  if (hasRootCause || hasEvidence || hasSops) return "partial";
  return "none";
}

function buildTraceabilitySummary(opts: {
  status: TraceabilityStatus;
  rootCauseTitle?: string | null;
  kpiEffect?: string | null;
}): string {
  const { status, rootCauseTitle, kpiEffect } = opts;
  if (status === "full") {
    return `Addresses "${rootCauseTitle}" · Expected: ${kpiEffect ?? "see root cause"}`;
  }
  if (status === "partial") {
    return rootCauseTitle
      ? `Linked to root cause "${rootCauseTitle}" — supporting evidence or SOP linkage incomplete`
      : "Awaiting diagnosis linkage — root cause not yet confirmed";
  }
  return "Traceability will appear as supporting diagnosis and design links are confirmed.";
}

type SopAttributionType = "full" | "partial" | "none";
function deriveSopTraceabilityStatus(linkedRecIds: number[], linkedRcIds: number[]): SopAttributionType {
  if (linkedRecIds.length > 0 && linkedRcIds.length > 0) return "full";
  if (linkedRecIds.length > 0 || linkedRcIds.length > 0) return "partial";
  return "none";
}

type RoiAttributionType = "direct" | "contributory" | "inferred";
function deriveRoiAttributionType(hasReviews: boolean, hasCostOrTime: boolean): RoiAttributionType {
  if (hasReviews && hasCostOrTime) return "direct";
  if (hasReviews) return "contributory";
  return "inferred";
}

// ── deriveTraceabilityStatus ──────────────────────────────────────────────────

describe("deriveTraceabilityStatus", () => {
  it("returns 'full' when root cause and evidence are both present", () => {
    expect(deriveTraceabilityStatus({ hasRootCause: true, hasEvidence: true })).toBe("full");
  });

  it("returns 'partial' when only root cause is present", () => {
    expect(deriveTraceabilityStatus({ hasRootCause: true, hasEvidence: false })).toBe("partial");
  });

  it("returns 'partial' when only evidence is present (no root cause)", () => {
    expect(deriveTraceabilityStatus({ hasRootCause: false, hasEvidence: true })).toBe("partial");
  });

  it("returns 'partial' when only SOPs are present", () => {
    expect(deriveTraceabilityStatus({ hasRootCause: false, hasEvidence: false, hasSops: true })).toBe("partial");
  });

  it("returns 'none' when all flags are false", () => {
    expect(deriveTraceabilityStatus({ hasRootCause: false, hasEvidence: false, hasSops: false })).toBe("none");
  });

  it("returns 'none' by default when only hasRootCause and hasEvidence are false", () => {
    expect(deriveTraceabilityStatus({ hasRootCause: false, hasEvidence: false })).toBe("none");
  });
});

// ── buildTraceabilitySummary ──────────────────────────────────────────────────

describe("buildTraceabilitySummary", () => {
  it("includes root cause title and KPI effect for full status", () => {
    const result = buildTraceabilitySummary({
      status: "full",
      rootCauseTitle: "Manual re-keying errors",
      kpiEffect: "Reduce error rate from 12% to <2%",
    });
    expect(result).toContain("Manual re-keying errors");
    expect(result).toContain("Reduce error rate");
  });

  it("falls back to 'see root cause' when kpiEffect is null in full status", () => {
    const result = buildTraceabilitySummary({ status: "full", rootCauseTitle: "Bottleneck at approval step", kpiEffect: null });
    expect(result).toContain("see root cause");
  });

  it("includes root cause title in partial status when root cause exists", () => {
    const result = buildTraceabilitySummary({ status: "partial", rootCauseTitle: "Duplicate data entry" });
    expect(result).toContain("Duplicate data entry");
    expect(result).toContain("incomplete");
  });

  it("returns diagnosis-pending message in partial status when no root cause title", () => {
    const result = buildTraceabilitySummary({ status: "partial", rootCauseTitle: null });
    expect(result).toContain("Awaiting diagnosis linkage");
  });

  it("returns placeholder message for none status", () => {
    const result = buildTraceabilitySummary({ status: "none" });
    expect(result).toContain("Traceability will appear");
  });
});

// ── deriveSopTraceabilityStatus ───────────────────────────────────────────────

describe("deriveSopTraceabilityStatus", () => {
  it("returns 'full' when both rec IDs and RC IDs present", () => {
    expect(deriveSopTraceabilityStatus([1, 2], [5])).toBe("full");
  });

  it("returns 'partial' when only rec IDs present", () => {
    expect(deriveSopTraceabilityStatus([1], [])).toBe("partial");
  });

  it("returns 'partial' when only RC IDs present", () => {
    expect(deriveSopTraceabilityStatus([], [3])).toBe("partial");
  });

  it("returns 'none' when both arrays empty", () => {
    expect(deriveSopTraceabilityStatus([], [])).toBe("none");
  });
});

// ── deriveRoiAttributionType ──────────────────────────────────────────────────

describe("deriveRoiAttributionType", () => {
  it("returns 'direct' when reviews and quantified cost/time savings exist", () => {
    expect(deriveRoiAttributionType(true, true)).toBe("direct");
  });

  it("returns 'contributory' when reviews exist but no quantified cost/time savings", () => {
    expect(deriveRoiAttributionType(true, false)).toBe("contributory");
  });

  it("returns 'inferred' when no reviews at all", () => {
    expect(deriveRoiAttributionType(false, false)).toBe("inferred");
    expect(deriveRoiAttributionType(false, true)).toBe("inferred");
  });
});

// ── Partial data tolerance ────────────────────────────────────────────────────

describe("traceability chain with partial/missing data", () => {
  it("correctly handles recommendation with no linkedRootCauseId (unlinked)", () => {
    const rec = { id: 1, title: "Automate invoice entry", linkedRootCauseId: null, linkedEvidenceIds: null, expectedKpiEffect: null };
    const rc = null;
    const evidenceIds: number[] = (rec as any).linkedEvidenceIds ?? (rc as any)?.linkedEvidenceIds ?? [];
    const status = deriveTraceabilityStatus({ hasRootCause: rc !== null, hasEvidence: evidenceIds.length > 0 });
    expect(status).toBe("none");
    expect(evidenceIds).toHaveLength(0);
  });

  it("uses root cause kpiEffect as fallback when recommendation has no expectedKpiEffect", () => {
    const rec = { id: 2, expectedKpiEffect: null };
    const rc = { id: 10, expectedKpiEffect: "Reduce cycle time by 40%" };
    const kpiEffect = (rec as any).expectedKpiEffect ?? (rc as any).expectedKpiEffect ?? null;
    expect(kpiEffect).toBe("Reduce cycle time by 40%");
  });

  it("inherits evidenceIds from root cause when recommendation has none", () => {
    const rec = { linkedEvidenceIds: null };
    const rc = { linkedEvidenceIds: [11, 12, 13] };
    const evidenceIds: number[] = (rec as any).linkedEvidenceIds ?? (rc as any).linkedEvidenceIds ?? [];
    expect(evidenceIds).toEqual([11, 12, 13]);
  });

  it("gracefully handles null SOPs array", () => {
    const sopLinkedRecIds: number[] | null = null;
    const recId = 5;
    const matches = (sopLinkedRecIds ?? []).includes(recId);
    expect(matches).toBe(false);
  });
});

// ── SOP step-name matching heuristic ─────────────────────────────────────────

describe("SOP step-name → recommendation affectedSteps matching", () => {
  const recommendations = [
    { id: 1, title: "Automate invoice data entry", affectedSteps: "Invoice Capture, Data Entry Verification, Manual Keying" },
    { id: 2, title: "Standardise client onboarding", affectedSteps: "Client Onboarding, Application Review" },
  ];

  function matchRecsToSop(sopStepName: string) {
    const sopNameLower = sopStepName.toLowerCase();
    return recommendations.filter(rec => {
      const affected = (rec.affectedSteps ?? "").toLowerCase();
      return sopNameLower && affected.includes(sopNameLower.split(" ").slice(0, 3).join(" "));
    });
  }

  it("matches SOP 'Invoice Capture' (2 words) to invoice recommendation", () => {
    // The first 3 words of "Invoice Capture" → "invoice capture" — present in affectedSteps
    const matches = matchRecsToSop("Invoice Capture");
    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe(1);
  });

  it("matches SOP 'Client Onboarding' (2 words) to onboarding recommendation", () => {
    const matches = matchRecsToSop("Client Onboarding");
    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe(2);
  });

  it("returns empty array for SOP with no matching steps", () => {
    const matches = matchRecsToSop("Escalation Management SOP");
    expect(matches).toHaveLength(0);
  });

  it("is case-insensitive in matching (exact step phrase in lower case)", () => {
    // "application review" appears in rec 2's affectedSteps
    const matches = matchRecsToSop("application review");
    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe(2);
  });
});
