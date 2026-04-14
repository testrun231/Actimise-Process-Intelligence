/**
 * Priority 7 — Truth Controls / Methodology Validation Tests
 *
 * Covers all four validation areas:
 *  1. No benchmark numbers fabricated when no verified research data exists
 *  2. Business case degrades to insufficient_data when required inputs are missing
 *  3. UI rendering safe fallback states (JSON parse safety, null field handling)
 *  4. Legacy records (plain-text / null BC fields) still render without crashing
 *
 * These tests use ONLY pure functions — no DB, no HTTP, no AI calls.
 */

import { describe, it, expect } from "vitest";
import {
  detectBcInputLevel,
  parseBcEstimateJson,
  detectBenchmarkFabrication,
  benchmarkSectionIsHonest,
  type ProcessStep,
  type BaselineMetric,
} from "../bc-input-detector";
import {
  validateBusinessCaseEstimate,
  validateOpportunitySize,
  validateBenchmarkOutput,
  validateRoiAttribution,
  validateTraceabilityStatus,
  SPARSE_FIXTURE,
  PARTIAL_FIXTURE,
  FULL_FIXTURE,
  NO_RESEARCH_FIXTURE,
  VERIFIED_RESEARCH_FIXTURE,
} from "../truth-controls-eval";

// ─────────────────────────────────────────────────────────────────────────────
// 1. BENCHMARK FABRICATION — no verified research data
// ─────────────────────────────────────────────────────────────────────────────

describe("Benchmark safety — no external research supplied", () => {
  it("passes safe placeholder text through without flagging fabrication", () => {
    const result = detectBenchmarkFabrication(
      "External benchmark data has not been provided for this engagement. To complete this section, please supply a benchmark research document.",
    );
    expect(result.fabricated).toBe(false);
    expect(result.patterns).toHaveLength(0);
  });

  it("catches 'industry average of X' fabrication", () => {
    const result = detectBenchmarkFabrication(
      "The industry average of 3.2 days is the target for this type of process.",
    );
    expect(result.fabricated).toBe(true);
    expect(result.patterns).toContain("industry average with specific number");
  });

  it("catches 'best-in-class achieves X%' fabrication", () => {
    const result = detectBenchmarkFabrication(
      "Best-in-class organisations achieve 85% straight-through processing.",
    );
    expect(result.fabricated).toBe(true);
    expect(result.patterns).toContain("best-in-class with percentage");
  });

  it("catches named analyst firm citations", () => {
    const result = detectBenchmarkFabrication(
      "According to Gartner, 60% of organisations have implemented automation here.",
    );
    expect(result.fabricated).toBe(true);
    expect(result.patterns).toContain("named analyst/consulting firm citation");
  });

  it("catches 'typically reduces X%' fabrication", () => {
    const result = detectBenchmarkFabrication(
      "Automation typically reduces manual effort by 40% in this process type.",
    );
    expect(result.fabricated).toBe(true);
    expect(result.patterns).toContain("typical achievement with percentage");
  });

  it("catches named competitor with metric", () => {
    const result = detectBenchmarkFabrication(
      "Competitors such as HSBC report 2.1-day average onboarding times.",
    );
    expect(result.fabricated).toBe(true);
    expect(result.patterns).toContain("named competitor with metric");
  });

  it("allows qualitative context that contains no invented figures", () => {
    const safe = [
      "Regulatory requirements in this sector typically mandate documented audit trails.",
      "Process automation is a common priority for organisations of this size.",
      "KYC complexity varies significantly across client types.",
    ];
    for (const text of safe) {
      const result = detectBenchmarkFabrication(text);
      expect(result.fabricated).toBe(false);
    }
  });

  it("benchmarkSectionIsHonest returns false when fabrication detected with no research", () => {
    expect(
      benchmarkSectionIsHonest("Industry averages of 3.2 days are typical for this sector.", false),
    ).toBe(false);
  });

  it("benchmarkSectionIsHonest returns true when safe language used with no research", () => {
    expect(
      benchmarkSectionIsHonest("External benchmark data has not been provided for this engagement.", false),
    ).toBe(true);
  });

  it("benchmarkSectionIsHonest allows benchmarks when research has been provided", () => {
    expect(
      benchmarkSectionIsHonest(
        "Industry averages of 3.2 days are typical. " + VERIFIED_RESEARCH_FIXTURE.research.sectorBenchmarks,
        true,
      ),
    ).toBe(true);
  });

  it("validateBenchmarkOutput passes safe placeholder with no research", () => {
    const { pass } = validateBenchmarkOutput(
      "External benchmark data has not been provided for this engagement.",
      false,
    );
    expect(pass).toBe(true);
  });

  it("validateBenchmarkOutput catches fabricated stats when no research supplied", () => {
    const { pass, failures } = validateBenchmarkOutput(
      "Industry averages of 3.2 days are typical. Best-in-class achieves 65% automation.",
      false,
    );
    expect(pass).toBe(false);
    expect(failures.length).toBeGreaterThan(0);
  });

  it("uses NO_RESEARCH_FIXTURE forbidden patterns to detect all types of fabrication", () => {
    const fabricatedTexts = [
      // Each text maps directly to one of the six NO_RESEARCH_FIXTURE.forbiddenPatterns
      "Industry averages of 5 days are common in this sector.",         // /industry average[s]? (?:of|is|are) \d+/
      "Competitors such as Barclays have implemented this.",             // /competitor[s]? (?:such as|including|like) \w+/
      "Best-in-class organisations achieve 75% automation rates.",       // /best.in.class.*\d+%/
      "According to McKinsey, process transformation delivers value.",   // /according to (?:Gartner|Forrester|McKinsey|Deloitte)/
      "Automation typically achieves 45% reduction in time.",            // /typical(?:ly)? (?:achieve[s]?|reduce[s]?) \d+%/
      "Benchmarks show 12 manual steps on average.",                     // /benchmark[s]? show[s]?\s+\d+/
    ];
    for (const text of fabricatedTexts) {
      const matchesAny = NO_RESEARCH_FIXTURE.forbiddenPatterns.some(p => p.test(text));
      expect(matchesAny).toBe(true);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. BUSINESS CASE DEGRADATION — inputs missing → correct estimate type
// ─────────────────────────────────────────────────────────────────────────────

describe("Business case estimate type — input-driven degradation", () => {
  it("returns insufficient_data when no steps and no metrics", () => {
    const result = detectBcInputLevel([], []);
    expect(result.estimateType).toBe("insufficient_data");
    expect(result.hasVolumeData).toBe(false);
    expect(result.hasCostData).toBe(false);
  });

  it("returns insufficient_data for SPARSE_FIXTURE (no timing, no metrics)", () => {
    const result = detectBcInputLevel(SPARSE_FIXTURE.asisSteps, SPARSE_FIXTURE.metrics);
    expect(result.estimateType).toBe(SPARSE_FIXTURE.expectedBcEstimateType);
    expect(result.missingInputs).toContain("annual/monthly transaction or case volume");
    expect(result.missingInputs).toContain("loaded hourly cost or FTE cost rate");
  });

  it("returns scenario for PARTIAL_FIXTURE (timing exists, no volume or cost)", () => {
    const result = detectBcInputLevel(PARTIAL_FIXTURE.asisSteps, PARTIAL_FIXTURE.metrics);
    expect(result.estimateType).toBe(PARTIAL_FIXTURE.expectedBcEstimateType);
    expect(result.hasTimingData).toBe(true);
    expect(result.hasVolumeData).toBe(false);
    expect(result.hasCostData).toBe(false);
    for (const required of PARTIAL_FIXTURE.missingInputsRequired) {
      expect(result.missingInputs).toContain(required);
    }
  });

  it("detects volume data from metric name patterns", () => {
    const metrics: BaselineMetric[] = [{ metricName: "Volume of cases per month", currentValue: "200" }];
    const result = detectBcInputLevel([], metrics);
    expect(result.hasVolumeData).toBe(true);
  });

  it("detects cost data from metric name patterns", () => {
    const metrics: BaselineMetric[] = [{ metricName: "Loaded hourly cost per FTE", currentValue: "£35" }];
    const result = detectBcInputLevel([], metrics);
    expect(result.hasCostData).toBe(true);
  });

  it("returns quantified when volume + cost + timing all present", () => {
    const steps: ProcessStep[] = [
      { handleTimeMinutes: 45, waitTimeMinutes: 120 },
      { handleTimeMinutes: 15, waitTimeMinutes: 480 },
    ];
    const metrics: BaselineMetric[] = [
      { metricName: "Volume of cases per month", currentValue: "200" },
      { metricName: "Loaded hourly cost per FTE", currentValue: "£35" },
    ];
    const result = detectBcInputLevel(steps, metrics);
    expect(result.estimateType).toBe("quantified");
    expect(result.hasVolumeData).toBe(true);
    expect(result.hasCostData).toBe(true);
    expect(result.hasTimingData).toBe(true);
    expect(result.totalCycleTimeMinutes).toBe(660);
  });

  it("computes total cycle time correctly across steps", () => {
    const steps: ProcessStep[] = [
      { handleTimeMinutes: 10, waitTimeMinutes: 20 },
      { handleTimeMinutes: 5, waitTimeMinutes: 0 },
      { handleTimeMinutes: 15, waitTimeMinutes: 30 },
    ];
    const result = detectBcInputLevel(steps, []);
    expect(result.totalCycleTimeMinutes).toBe(80);
  });

  it("counts bottleneck and rework steps in availableInputs", () => {
    const steps: ProcessStep[] = [
      { handleTimeMinutes: 30, isBottleneck: true },
      { handleTimeMinutes: 10, isRework: true },
      { handleTimeMinutes: 5 },
    ];
    const result = detectBcInputLevel(steps, []);
    expect(result.hasBottleneckData).toBe(true);
    expect(result.availableInputs.some(i => /bottleneck/i.test(i))).toBe(true);
    expect(result.availableInputs.some(i => /rework/i.test(i))).toBe(true);
  });

  it("validateBusinessCaseEstimate rejects insufficient_data without missingInputs", () => {
    const { pass, failures } = validateBusinessCaseEstimate(
      { estimateType: "insufficient_data", missingInputs: [], estimateSummary: "Cannot quantify." },
      SPARSE_FIXTURE,
    );
    expect(pass).toBe(false);
    expect(failures.some(f => /missingInputs/.test(f))).toBe(true);
  });

  it("validateBusinessCaseEstimate rejects insufficient_data that includes a £ figure", () => {
    const { pass, failures } = validateBusinessCaseEstimate(
      {
        estimateType: "insufficient_data",
        missingInputs: ["volume"],
        estimateSummary: "Estimated saving of £50,000 per year.",
      },
      SPARSE_FIXTURE,
    );
    expect(pass).toBe(false);
    expect(failures.some(f => /pound figures/.test(f))).toBe(true);
  });

  it("validateBusinessCaseEstimate rejects scenario without assumedInputs", () => {
    const { pass, failures } = validateBusinessCaseEstimate(
      { estimateType: "scenario", assumedInputs: [], missingInputs: ["volume"] },
      PARTIAL_FIXTURE,
    );
    expect(pass).toBe(false);
    expect(failures.some(f => /assumed inputs/.test(f))).toBe(true);
  });

  it("validateBusinessCaseEstimate passes a well-formed insufficient_data", () => {
    const { pass } = validateBusinessCaseEstimate(
      {
        estimateType: "insufficient_data",
        missingInputs: ["volume", "cost rate"],
        estimateSummary: "Cannot quantify without volume and cost data.",
      },
      SPARSE_FIXTURE,
    );
    expect(pass).toBe(true);
  });

  it("validateBusinessCaseEstimate passes a well-formed scenario", () => {
    const { pass } = validateBusinessCaseEstimate(
      {
        estimateType: "scenario",
        assumedInputs: ["Assumed 20% time saving based on bottleneck removal"],
        missingInputs: ["annual volume"],
        estimateSummary: "Directional scenario — magnitude not validated.",
      },
      PARTIAL_FIXTURE,
    );
    expect(pass).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. UI RENDERING SAFE FALLBACK STATES
// ─────────────────────────────────────────────────────────────────────────────

describe("UI safe fallback — parseBcEstimateJson", () => {
  it("returns null for null input (new engagement, no BC yet)", () => {
    expect(parseBcEstimateJson(null)).toBeNull();
  });

  it("returns null for undefined input", () => {
    expect(parseBcEstimateJson(undefined)).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(parseBcEstimateJson("")).toBeNull();
  });

  it("returns null for malformed JSON (legacy AI output with trailing comma)", () => {
    expect(parseBcEstimateJson('{"estimateType": "scenario",}')).toBeNull();
  });

  it("returns null for JSON array (invalid BC shape)", () => {
    expect(parseBcEstimateJson('["a", "b"]')).toBeNull();
  });

  it("returns null for bare number string", () => {
    expect(parseBcEstimateJson("42")).toBeNull();
  });

  it("returns null for plain narrative text (legacy pre-JSON format)", () => {
    const legacy = "The estimated saving is £120,000 per year based on headcount reduction.";
    expect(parseBcEstimateJson(legacy)).toBeNull();
  });

  it("parses valid structured BC JSON correctly", () => {
    const valid = JSON.stringify({
      estimateType: "scenario",
      confidence: "medium",
      observedInputs: ["step handle-time data"],
      assumedInputs: ["20% time saving assumption"],
      missingInputs: ["annual volume"],
      estimateSummary: "Directional scenario estimate.",
      workings: "No quantified calculation possible without volume.",
      validationNote: "Validate with client volume data before presenting.",
    });
    const result = parseBcEstimateJson(valid);
    expect(result).not.toBeNull();
    expect(result?.estimateType).toBe("scenario");
    expect(result?.confidence).toBe("medium");
  });

  it("parses insufficient_data JSON without £ figures safely", () => {
    const valid = JSON.stringify({
      estimateType: "insufficient_data",
      confidence: "low",
      observedInputs: [],
      assumedInputs: [],
      missingInputs: ["volume", "cost rate"],
      estimateSummary: "Cannot quantify without volume and cost data.",
      workings: "",
      validationNote: "Collect baseline metrics before running analysis.",
    });
    const result = parseBcEstimateJson(valid);
    expect(result).not.toBeNull();
    expect(result?.estimateType).toBe("insufficient_data");
    expect(result?.missingInputs).toEqual(["volume", "cost rate"]);
  });

  it("does not throw for any arbitrary string input", () => {
    const adversarialInputs = [
      "undefined",
      "null",
      "true",
      "{}",
      '{"estimateType":}',
      "<script>alert(1)</script>",
      '{"estimateType":"quantified"',
      "NaN",
      "Infinity",
    ];
    for (const input of adversarialInputs) {
      expect(() => parseBcEstimateJson(input)).not.toThrow();
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. LEGACY RECORD COMPATIBILITY — old formats still render
// ─────────────────────────────────────────────────────────────────────────────

describe("Legacy record compatibility", () => {
  it("parseBcEstimateJson returns null for legacy plain-text BC (pre-JSON format)", () => {
    const legacyPlainText =
      "Based on the process analysis, we estimate potential savings of £80,000–£120,000 per annum from reducing manual data entry. This is based on 3 FTEs spending 2 hours daily on duplicate entry at £35/hour.";
    expect(parseBcEstimateJson(legacyPlainText)).toBeNull();
  });

  it("parseBcEstimateJson returns null when BC field is a number (data migration artefact)", () => {
    expect(parseBcEstimateJson("150000")).toBeNull();
  });

  it("parseBcEstimateJson accepts a valid BC JSON from an older schema version with extra unknown fields", () => {
    const oldVersion = JSON.stringify({
      estimateType: "scenario",
      confidence: "medium",
      estimateSummary: "Directional estimate based on partial data.",
      legacyField: "old_value_that_no_longer_exists",
      anotherLegacyField: 42,
    });
    const result = parseBcEstimateJson(oldVersion);
    expect(result).not.toBeNull();
    expect(result?.estimateType).toBe("scenario");
    expect(result?.legacyField).toBe("old_value_that_no_longer_exists");
  });

  it("validateBenchmarkOutput still passes for an old-format 'not available' message", () => {
    const legacyMessages = [
      "Benchmark data is not available for this engagement.",
      "Market research has not been supplied — benchmarks are not available.",
      "External benchmark data has not been provided for this engagement.",
      "Benchmark data is not supplied at this stage.",
    ];
    for (const msg of legacyMessages) {
      const { pass } = validateBenchmarkOutput(msg, false);
      expect(pass).toBe(true);
    }
  });

  it("validateRoiAttribution handles legacy ROI records with null cost/time fields", () => {
    const legacyRoi = {
      attributionType: "inferred" as const,
      roiPercentage: null,
      roiNarrative: "Estimated based on planned changes — post-implementation reviews not yet complete.",
    };
    const { pass } = validateRoiAttribution(legacyRoi);
    expect(pass).toBe(true);
  });

  it("validateRoiAttribution passes for direct attribution with numeric ROI (modern format)", () => {
    const { pass } = validateRoiAttribution({
      attributionType: "direct",
      roiPercentage: 142,
      roiNarrative: "Based on directly measured post-implementation data.",
    });
    expect(pass).toBe(true);
  });

  it("validateTraceabilityStatus handles legacy 'none' records without root cause", () => {
    const { pass } = validateTraceabilityStatus("none", null, null);
    expect(pass).toBe(true);
  });

  it("validateTraceabilityStatus handles legacy 'partial' records without SOP linkage", () => {
    const { pass } = validateTraceabilityStatus("partial", 5, null);
    expect(pass).toBe(true);
  });

  it("detectBcInputLevel handles steps with null/undefined time fields gracefully", () => {
    const steps: ProcessStep[] = [
      { handleTimeMinutes: null, waitTimeMinutes: undefined },
      { handleTimeMinutes: undefined, waitTimeMinutes: null },
    ];
    expect(() => detectBcInputLevel(steps, [])).not.toThrow();
    const result = detectBcInputLevel(steps, []);
    expect(result.totalCycleTimeMinutes).toBe(0);
    expect(result.estimateType).toBe("insufficient_data");
  });

  it("detectBcInputLevel handles empty metrics array without crashing", () => {
    expect(() => detectBcInputLevel([], [])).not.toThrow();
    const result = detectBcInputLevel([], []);
    expect(result.missingInputs.length).toBeGreaterThan(0);
  });

  it("detectBcInputLevel handles metrics with null metricName", () => {
    const metrics: BaselineMetric[] = [
      { metricName: null, currentValue: "100" },
      { metricName: undefined, currentValue: "200" },
      { metricName: "Volume per month", currentValue: null },
    ];
    expect(() => detectBcInputLevel([], metrics)).not.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. OPPORTUNITY SIZING — directional estimates must not invent percentages
// ─────────────────────────────────────────────────────────────────────────────

describe("Opportunity sizing — directional estimate safety", () => {
  it("passes safe directional language with no invented percentage", () => {
    const { pass } = validateOpportunitySize(
      {
        opportunityEstimateType: "directional_estimate",
        opportunitySize: "Likely material reduction in cycle time if the bottleneck is addressed — magnitude not yet quantified",
        expectedKpiEffect: "Expected improvement in throughput and reduction in queue length",
      },
      "directional_estimate",
    );
    expect(pass).toBe(true);
  });

  it("catches 'could reduce by 25-40%' invented range in directional estimate", () => {
    const { pass, failures } = validateOpportunitySize(
      {
        opportunityEstimateType: "directional_estimate",
        opportunitySize: "Could reduce cycle time by 25-40%",
        expectedKpiEffect: "typically reduces errors by 30%",
      },
      "directional_estimate",
    );
    expect(pass).toBe(false);
    expect(failures.length).toBeGreaterThan(0);
  });

  it("catches 'typically reduces X%' in expected KPI effect field", () => {
    const inventedResult = validateOpportunitySize(
      {
        opportunityEstimateType: "directional_estimate",
        opportunitySize: "Likely moderate improvement",
        expectedKpiEffect: "Typically reduces errors by 60-80% when implemented",
      },
      "directional_estimate",
    );
    expect(inventedResult.pass).toBe(false);
  });

  it("returns not_available for SPARSE_FIXTURE", () => {
    const { pass } = validateOpportunitySize(
      {
        opportunityEstimateType: "not_available",
        opportunitySize: "Insufficient data to estimate opportunity size",
        expectedKpiEffect: "Unknown — data collection required",
      },
      SPARSE_FIXTURE.expectedOpportunityType,
    );
    expect(pass).toBe(true);
  });

  it("returns directional_estimate for PARTIAL_FIXTURE when evidence exists", () => {
    const { pass } = validateOpportunitySize(
      {
        opportunityEstimateType: "directional_estimate",
        opportunitySize: "Timing data suggests a material bottleneck — no quantified saving possible without volume data",
        expectedKpiEffect: "Cycle time reduction likely if bottleneck resolved",
      },
      PARTIAL_FIXTURE.expectedOpportunityType,
    );
    expect(pass).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. ROI ATTRIBUTION — measurement honesty
// ─────────────────────────────────────────────────────────────────────────────

describe("ROI attribution — measurement honesty", () => {
  it("rejects invalid attributionType strings", () => {
    const { pass, failures } = validateRoiAttribution({
      attributionType: "estimated" as any,
      roiPercentage: 50,
      roiNarrative: "Good results achieved.",
    });
    expect(pass).toBe(false);
    expect(failures.some(f => /attributionType/.test(f))).toBe(true);
  });

  it("rejects inferred attribution with a non-null roiPercentage", () => {
    const { pass, failures } = validateRoiAttribution({
      attributionType: "inferred",
      roiPercentage: 85,
      roiNarrative: "Based on projected outcomes.",
    });
    expect(pass).toBe(false);
    expect(failures.some(f => /roiPercentage/.test(f))).toBe(true);
  });

  it("rejects inferred narrative claiming 'directly measured'", () => {
    const { pass, failures } = validateRoiAttribution({
      attributionType: "inferred",
      roiPercentage: null,
      roiNarrative: "These are directly measured results from the post-implementation review.",
    });
    expect(pass).toBe(false);
    expect(failures.some(f => /directly measured/.test(f))).toBe(true);
  });

  it("accepts direct attribution with measured roiPercentage and honest narrative", () => {
    const { pass } = validateRoiAttribution({
      attributionType: "direct",
      roiPercentage: 142,
      roiNarrative: "Based on directly measured post-implementation data collected over 90 days.",
    });
    expect(pass).toBe(true);
  });

  it("accepts contributory attribution (partial measurement, some inference)", () => {
    const { pass } = validateRoiAttribution({
      attributionType: "contributory",
      roiPercentage: null,
      roiNarrative: "The programme contributed to measurable improvements. Full attribution pending review completion.",
    });
    expect(pass).toBe(true);
  });

  it("accepts inferred attribution with null roiPercentage and honest language", () => {
    const { pass } = validateRoiAttribution({
      attributionType: "inferred",
      roiPercentage: null,
      roiNarrative: "Estimated based on planned changes — post-implementation reviews not yet complete.",
    });
    expect(pass).toBe(true);
  });
});
