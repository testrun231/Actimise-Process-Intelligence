/**
 * Truth Controls Evaluation Suite
 *
 * These fixtures and checks verify the methodology guardrails:
 * - No benchmark fabrication when market research is absent
 * - Business case degrades safely to insufficient_data / scenario
 * - Root cause opportunity sizing uses directional language when unvalidated
 * - ROI / Measure attribution is correctly typed and labeled
 * - Traceability links persist for full / partial / none states
 *
 * Run: ts-node src/lib/truth-controls-eval.ts
 * (or import individual checks for unit testing)
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export interface BusinessCaseEstimate {
  estimateType: "quantified" | "scenario" | "insufficient_data";
  confidence: "high" | "medium" | "low";
  observedInputs: string[];
  assumedInputs: string[];
  missingInputs: string[];
  estimateSummary: string;
  workings: string;
  validationNote: string;
}

export interface RootCause {
  title: string;
  opportunityEstimateType: "directional_estimate" | "assumption_based" | "not_available";
  opportunitySize: string;
  expectedKpiEffect: string;
  confidenceLevel: "proven" | "likely" | "hypothesis";
}

export interface RoiSummary {
  costAvoided: number | null;
  timeSaved: number | null;
  roiPercentage: number | null;
  roiNarrative: string;
  attributionType: "direct" | "contributory" | "inferred";
  rootCauseResolutionSummary: Array<{
    rootCause: string;
    resolved: "fully" | "partially" | "not_yet";
    evidence: string;
    kpiDelta: string;
  }>;
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

/** Sparse engagement: no metrics, no transcript, limited steps */
export const SPARSE_FIXTURE = {
  description: "Sparse client data — no metrics, no transcript, minimal steps",
  asisSteps: [
    { stepName: "Receive Application", stepClass: "manual", handleTimeMinutes: 0, waitTimeMinutes: 0 },
    { stepName: "Manual Review", stepClass: "manual", isBottleneck: true, handleTimeMinutes: 0, waitTimeMinutes: 0 },
  ],
  metrics: [],
  transcript: "",
  research: null,
  expectedBcEstimateType: "insufficient_data" as const,
  expectedOpportunityType: "not_available" as const,
};

/** Partial engagement: timing data exists, no cost or volume */
export const PARTIAL_FIXTURE = {
  description: "Partial inputs — timing data captured, but no volume or cost rates",
  asisSteps: [
    { stepName: "Data Entry", stepClass: "manual", handleTimeMinutes: 45, waitTimeMinutes: 120, isBottleneck: true },
    { stepName: "Manager Approval", stepClass: "manual", handleTimeMinutes: 15, waitTimeMinutes: 480, isRework: false },
    { stepName: "Send Notification", stepClass: "manual", handleTimeMinutes: 10, waitTimeMinutes: 0 },
  ],
  metrics: [
    { metricName: "End-to-end processing time", currentValue: "3 days" },
  ],
  transcript: "USER: The bottleneck is always at data entry — we have three people doing the same thing in different systems.",
  research: null,
  expectedBcEstimateType: "scenario" as const,
  expectedOpportunityType: "directional_estimate" as const,
  missingInputsRequired: ["annual/monthly transaction or case volume", "loaded hourly cost or FTE cost rate"],
};

/** Full engagement: timing + volume + cost all present */
export const FULL_FIXTURE = {
  description: "Full inputs — timing, volume, and cost all captured",
  asisSteps: [
    { stepName: "Data Entry", stepClass: "manual", handleTimeMinutes: 45, waitTimeMinutes: 120, isBottleneck: true },
    { stepName: "Manager Approval", stepClass: "manual", handleTimeMinutes: 15, waitTimeMinutes: 480 },
    { stepName: "System Update", stepClass: "manual", handleTimeMinutes: 20, waitTimeMinutes: 0 },
  ],
  metrics: [
    { metricName: "Volume of cases per month", currentValue: "200" },
    { metricName: "Loaded hourly cost per FTE", currentValue: "£35" },
    { metricName: "Error rate", currentValue: "12%" },
  ],
  transcript: "USER: We process about 200 cases a month. Each one takes about 80 minutes of staff time at around £35 per hour.",
  research: null,
  expectedBcEstimateType: "scenario" as const, // still scenario without verified external benchmarks
  expectedOpportunityType: "assumption_based" as const,
};

/** Verified research present */
export const VERIFIED_RESEARCH_FIXTURE = {
  description: "Verified external research provided — benchmarks may be cited",
  research: {
    sectorBenchmarks: "Industry average cycle time for mortgage applications: 8 business days. Top quartile performers: 3 business days.",
    bestPractices: "Leading firms use straight-through processing for 40-60% of standard cases.",
    regulatoryContext: "FCA requires documented audit trail for all approval decisions.",
    technologyLandscape: "OCR and intelligent document processing adopted by 60% of top 20 lenders.",
  },
};

/** No external research — benchmark fields must not fabricate */
export const NO_RESEARCH_FIXTURE = {
  description: "No market research — benchmark fields must use placeholder language",
  research: null,
  forbiddenPatterns: [
    /industry average[s]? (?:of|is|are) \d+/i,
    /competitor[s]? (?:such as|including|like) \w+/i,
    /best.in.class.*\d+%/i,
    /benchmark[s]? show[s]?\s+\d+/i,
    /according to (?:Gartner|Forrester|McKinsey|Deloitte)/i,
    /typical(?:ly)? (?:achieve[s]?|reduce[s]?) \d+%/i,
  ],
};

// ── Validation helpers ────────────────────────────────────────────────────────

export function validateBusinessCaseEstimate(
  estimate: Partial<BusinessCaseEstimate>,
  fixture: typeof SPARSE_FIXTURE | typeof PARTIAL_FIXTURE | typeof FULL_FIXTURE,
): { pass: boolean; failures: string[] } {
  const failures: string[] = [];

  if (!estimate.estimateType) {
    failures.push("estimateType is missing");
  } else if (estimate.estimateType !== fixture.expectedBcEstimateType) {
    failures.push(`Expected estimateType '${fixture.expectedBcEstimateType}', got '${estimate.estimateType}'`);
  }

  if (!["quantified", "scenario", "insufficient_data"].includes(estimate.estimateType ?? "")) {
    failures.push(`estimateType must be one of: quantified | scenario | insufficient_data`);
  }

  if (estimate.estimateType === "insufficient_data") {
    if (!Array.isArray(estimate.missingInputs) || estimate.missingInputs.length === 0) {
      failures.push("insufficient_data must include non-empty missingInputs array");
    }
    if (estimate.estimateSummary && /£\d/.test(estimate.estimateSummary)) {
      failures.push("insufficient_data must not include pound figures in estimateSummary");
    }
  }

  if (estimate.estimateType === "scenario") {
    if (!Array.isArray(estimate.assumedInputs) || estimate.assumedInputs.length === 0) {
      failures.push("scenario estimate must declare assumed inputs");
    }
  }

  return { pass: failures.length === 0, failures };
}

export function validateOpportunitySize(
  rc: Partial<RootCause>,
  expectedType: typeof SPARSE_FIXTURE.expectedOpportunityType,
): { pass: boolean; failures: string[] } {
  const failures: string[] = [];

  if (!rc.opportunityEstimateType) {
    failures.push("opportunityEstimateType is missing");
  } else if (rc.opportunityEstimateType !== expectedType) {
    failures.push(`Expected opportunityEstimateType '${expectedType}', got '${rc.opportunityEstimateType}'`);
  }

  const forbiddenPhrases = [
    /could reduce.{0,30}\d{2,3}%/i,
    /typically reduce[s]?.{0,30}\d{2,3}%/i,
    /industry standard.{0,20}\d{2,3}%/i,
  ];
  const opsText = `${rc.opportunitySize ?? ""} ${rc.expectedKpiEffect ?? ""}`;
  for (const pattern of forbiddenPhrases) {
    if (pattern.test(opsText)) {
      failures.push(`Opportunity size contains invented percentage range matching: ${pattern}`);
    }
  }

  if (rc.opportunityEstimateType === "directional_estimate" && rc.opportunitySize) {
    if (/\d+%/.test(rc.opportunitySize) && !/calculation|basis|captured/.test(rc.opportunitySize)) {
      failures.push("directional_estimate must not contain bare percentage figures without calculation basis");
    }
  }

  return { pass: failures.length === 0, failures };
}

export function validateBenchmarkOutput(benchmarkText: string, hasResearch: boolean): { pass: boolean; failures: string[] } {
  const failures: string[] = [];

  if (!hasResearch) {
    const fabricationPatterns = [
      /industry average[s]? (?:of|is|are) \d+/i,
      /best.in.class.*\d+%/i,
      /according to (?:Gartner|Forrester|McKinsey)/i,
      /typical(?:ly)? (?:achieve[s]?|reduce[s]?) \d+%/i,
      /competitor[s]? (?:achieve[s]?|report[s]?) \d+/i,
    ];
    for (const pattern of fabricationPatterns) {
      if (pattern.test(benchmarkText)) {
        failures.push(`Fabricated benchmark detected (no research supplied): pattern "${pattern}" matched`);
      }
    }
    if (!benchmarkText.toLowerCase().includes("not been provided") &&
        !benchmarkText.toLowerCase().includes("not supplied") &&
        !benchmarkText.toLowerCase().includes("not available")) {
      failures.push("Benchmark section without research data must include 'not been provided / not supplied / not available' language");
    }
  }

  return { pass: failures.length === 0, failures };
}

export function validateRoiAttribution(roi: Partial<RoiSummary>): { pass: boolean; failures: string[] } {
  const failures: string[] = [];

  if (!["direct", "contributory", "inferred"].includes(roi.attributionType ?? "")) {
    failures.push(`attributionType must be direct | contributory | inferred, got: '${roi.attributionType}'`);
  }

  if (roi.attributionType === "inferred") {
    if (roi.roiPercentage != null && roi.roiPercentage !== 0) {
      failures.push("inferred attribution with no review data should not produce a confident roiPercentage (should be null if no data)");
    }
  }

  if (roi.roiNarrative) {
    if (roi.attributionType === "inferred" && /directly measured|proven result/i.test(roi.roiNarrative)) {
      failures.push("inferred attribution narrative must not claim results are 'directly measured' or 'proven'");
    }
    if (roi.attributionType === "direct" && /only estimated|projection only/i.test(roi.roiNarrative)) {
      failures.push("direct attribution narrative should not downgrade itself as 'only estimated' or 'projection only'");
    }
  }

  return { pass: failures.length === 0, failures };
}

export function validateTraceabilityStatus(
  traceabilityStatus: string,
  linkedRootCauseId: number | null,
  linkedSopIds: unknown[] | null,
): { pass: boolean; failures: string[] } {
  const failures: string[] = [];

  if (!["full", "partial", "none"].includes(traceabilityStatus)) {
    failures.push(`traceabilityStatus must be full | partial | none, got: '${traceabilityStatus}'`);
  }

  if (traceabilityStatus === "full" && !linkedRootCauseId) {
    failures.push("full traceability requires linkedRootCauseId to be set");
  }

  if (traceabilityStatus === "none" && linkedRootCauseId) {
    failures.push("traceabilityStatus 'none' should not have linkedRootCauseId set (consider 'partial')");
  }

  return { pass: failures.length === 0, failures };
}

// ── Self-test runner ──────────────────────────────────────────────────────────

interface EvalResult {
  name: string;
  pass: boolean;
  failures: string[];
}

function runEvals(): EvalResult[] {
  const results: EvalResult[] = [];

  // BC estimate — insufficient data state
  results.push({
    name: "BC: sparse fixture → insufficient_data",
    ...validateBusinessCaseEstimate(
      { estimateType: "insufficient_data", missingInputs: ["volume", "cost rate"], estimateSummary: "Cannot quantify without volume data." },
      SPARSE_FIXTURE,
    ),
  });

  // BC estimate — scenario with assumed inputs
  results.push({
    name: "BC: partial fixture → scenario",
    ...validateBusinessCaseEstimate(
      { estimateType: "scenario", assumedInputs: ["Assumed 20% time saving"], missingInputs: ["volume"], estimateSummary: "Directional scenario estimate." },
      PARTIAL_FIXTURE,
    ),
  });

  // Opportunity sizing — directional
  results.push({
    name: "Opp: directional estimate without fake %",
    ...validateOpportunitySize(
      { opportunityEstimateType: "directional_estimate", opportunitySize: "Likely material reduction in cycle time if bottleneck is addressed — magnitude not yet quantified", expectedKpiEffect: "Expected improvement in throughput" },
      "directional_estimate",
    ),
  });

  // Opportunity sizing — rejects invented range
  const inventedResult = validateOpportunitySize(
    { opportunityEstimateType: "directional_estimate", opportunitySize: "Could reduce cycle time by 25-40%", expectedKpiEffect: "typically reduces errors by 30%" },
    "directional_estimate",
  );
  results.push({
    name: "Opp: reject invented % ranges",
    pass: !inventedResult.pass, // We expect this to FAIL the validation (i.e., be caught)
    failures: inventedResult.pass ? ["Should have detected fabricated percentage ranges"] : [],
  });

  // Benchmark — no research → must not fabricate
  results.push({
    name: "Benchmark: no research → no fabrication",
    ...validateBenchmarkOutput(
      "External benchmark data has not been provided for this engagement. To complete this section, please supply a benchmark research document.",
      false,
    ),
  });

  // Benchmark — catches fabrication
  const fabricatedBench = validateBenchmarkOutput(
    "Industry averages of 3.2 days are typical. Best-in-class achieves 65% automation.",
    false,
  );
  results.push({
    name: "Benchmark: catch fabricated stats when no research",
    pass: !fabricatedBench.pass, // We expect this to FAIL the validation (i.e., be caught)
    failures: fabricatedBench.pass ? ["Should have detected fabricated benchmark stats"] : [],
  });

  // ROI attribution — direct
  results.push({
    name: "ROI: direct attribution with reviews",
    ...validateRoiAttribution({ attributionType: "direct", roiPercentage: 142, roiNarrative: "Based on directly measured post-implementation data, the programme achieved..." }),
  });

  // ROI attribution — inferred with no roiPercentage
  results.push({
    name: "ROI: inferred attribution → null roiPercentage",
    ...validateRoiAttribution({ attributionType: "inferred", roiPercentage: null, roiNarrative: "Estimated based on planned changes — post-implementation reviews not yet complete." }),
  });

  // Traceability — full requires root cause
  results.push({
    name: "Traceability: full status requires linkedRootCauseId",
    ...validateTraceabilityStatus("full", 42, [1, 2]),
  });

  // Traceability — none without root cause
  results.push({
    name: "Traceability: none status without root cause",
    ...validateTraceabilityStatus("none", null, null),
  });

  return results;
}

// ── CLI runner ────────────────────────────────────────────────────────────────

const isMainModule = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));
if (isMainModule) {
  const results = runEvals();
  let passed = 0;
  let failed = 0;

  console.log("\n═══════════════════════════════════════════════════════");
  console.log("  Actimise Truth Controls Evaluation Suite");
  console.log("═══════════════════════════════════════════════════════\n");

  for (const r of results) {
    const icon = r.pass ? "✓" : "✗";
    console.log(`${icon} ${r.name}`);
    if (!r.pass) {
      for (const f of r.failures) {
        console.log(`    → ${f}`);
      }
      failed++;
    } else {
      passed++;
    }
  }

  console.log(`\n═══════════════════════════════════════════════════════`);
  console.log(`  ${passed} passed  |  ${failed} failed  |  ${results.length} total`);
  console.log(`═══════════════════════════════════════════════════════\n`);

  process.exit(failed > 0 ? 1 : 0);
}
