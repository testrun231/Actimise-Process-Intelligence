/**
 * Business case input detection — pure, testable functions.
 *
 * Determines whether enough observed/provided data exists to produce a
 * quantified, scenario, or insufficient_data business case estimate.
 *
 * Evidence level rules:
 *  quantified    — volume + cost + cycle time all present
 *  scenario      — timing OR bottleneck data present, but missing volume/cost → assumptions needed
 *  insufficient_data — too sparse to support even a scenario estimate
 */

export interface ProcessStep {
  handleTimeMinutes?: number | null;
  waitTimeMinutes?: number | null;
  isBottleneck?: boolean | null;
  isRework?: boolean | null;
}

export interface BaselineMetric {
  metricName?: string | null;
  currentValue?: string | null;
}

export type BcEstimateType = "quantified" | "scenario" | "insufficient_data";

export interface BcInputAnalysis {
  estimateType: BcEstimateType;
  hasVolumeData: boolean;
  hasCostData: boolean;
  hasTimingData: boolean;
  hasBottleneckData: boolean;
  missingInputs: string[];
  availableInputs: string[];
  totalCycleTimeMinutes: number;
}

/**
 * Analyse available process inputs and determine what quality of business
 * case estimate can be produced without fabricating data.
 */
export function detectBcInputLevel(
  steps: ProcessStep[],
  metrics: BaselineMetric[],
): BcInputAnalysis {
  const availableInputs: string[] = [];
  const missingInputs: string[] = [];

  const stepsWithHandleTime = steps.filter(s => (s.handleTimeMinutes ?? 0) > 0);
  const stepsWithWaitTime = steps.filter(s => (s.waitTimeMinutes ?? 0) > 0);
  const bottleneckCount = steps.filter(s => s.isBottleneck).length;
  const reworkCount = steps.filter(s => s.isRework).length;

  const totalCycleTimeMinutes = steps.reduce(
    (sum, s) => sum + (s.handleTimeMinutes ?? 0) + (s.waitTimeMinutes ?? 0),
    0,
  );

  if (stepsWithHandleTime.length > 0) availableInputs.push("step handle-time data");
  if (stepsWithWaitTime.length > 0) availableInputs.push("step wait-time data");
  if (totalCycleTimeMinutes > 0) availableInputs.push(`total cycle time (${totalCycleTimeMinutes} min)`);
  if (bottleneckCount > 0) availableInputs.push(`${bottleneckCount} bottleneck step(s) identified`);
  if (reworkCount > 0) availableInputs.push(`${reworkCount} rework loop(s) identified`);
  metrics.forEach(m => {
    if (m.metricName && m.currentValue) {
      availableInputs.push(`baseline metric: ${m.metricName} = ${m.currentValue}`);
    }
  });

  const hasVolumeData = metrics.some(m =>
    /volume|count|case|transaction|per.*(month|week|year)/i.test(m.metricName ?? ""),
  );
  const hasCostData = metrics.some(m =>
    /cost|rate|hourly|salary|spend/i.test(m.metricName ?? ""),
  );
  const hasTimingData = stepsWithHandleTime.length > 0 || totalCycleTimeMinutes > 0;
  const hasBottleneckData = bottleneckCount > 0 || reworkCount > 0;

  if (!hasVolumeData) missingInputs.push("annual/monthly transaction or case volume");
  if (!hasCostData) missingInputs.push("loaded hourly cost or FTE cost rate");
  if (!hasCostData && !hasVolumeData) {
    missingInputs.push("error or rework frequency with associated cost");
  }

  // Determine estimate tier
  // canScenario requires ACTUAL measured values — not just structural flags like isBottleneck
  // without timing data; a bottleneck flag without any measured minutes is not sufficient.
  const canQuantify = hasVolumeData && hasCostData && totalCycleTimeMinutes > 0;
  const canScenario = hasTimingData || metrics.length > 0;

  let estimateType: BcEstimateType;
  if (canQuantify) {
    estimateType = "quantified";
  } else if (canScenario) {
    estimateType = "scenario";
  } else {
    estimateType = "insufficient_data";
  }

  return {
    estimateType,
    hasVolumeData,
    hasCostData,
    hasTimingData,
    hasBottleneckData,
    missingInputs: [...new Set(missingInputs)],
    availableInputs: [...new Set(availableInputs)],
    totalCycleTimeMinutes,
  };
}

/**
 * Safe JSON parse for business case estimate fields.
 * Returns null instead of throwing on malformed input — protects UI rendering.
 */
export function parseBcEstimateJson(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Checks whether text contains patterns that indicate benchmark fabrication.
 * Used to validate AI output when no external research data was supplied.
 */
export function detectBenchmarkFabrication(text: string): { fabricated: boolean; patterns: string[] } {
  const fabricationPatterns: Array<[RegExp, string]> = [
    [/industry average[s]? (?:of|is|are) \d+/i, "industry average with specific number"],
    [/best.in.class.*\d+%/i, "best-in-class with percentage"],
    [/according to (?:Gartner|Forrester|McKinsey|Deloitte|IDC|PWC)/i, "named analyst/consulting firm citation"],
    [/typical(?:ly)?.{0,30}(?:achieve[s]?|reduce[s]?|save[s]?).{0,50}\d+%/i, "typical achievement with percentage"],
    [/competitor[s]? (?:achieve[s]?|report[s]?|such as|including) \w+.*\d+/i, "named competitor with metric"],
    [/benchmark[s]? show[s]?\s+\d+/i, "benchmark with specific figure"],
    [/(?:sector|market) (?:norm|average|standard)[s]? (?:of|is|are) \d+/i, "sector norm with figure"],
  ];

  const matched: string[] = [];
  for (const [pattern, label] of fabricationPatterns) {
    if (pattern.test(text)) matched.push(label);
  }

  return { fabricated: matched.length > 0, patterns: matched };
}

/**
 * Validates that a benchmark section correctly signals missing data
 * when no external research has been supplied.
 */
export function benchmarkSectionIsHonest(text: string, hasResearch: boolean): boolean {
  if (hasResearch) return true; // benchmarks are allowed when research exists
  const { fabricated } = detectBenchmarkFabrication(text);
  if (fabricated) return false;
  const honestSignals = [
    "not been provided",
    "not supplied",
    "not available",
    "benchmark data needed",
    "no external research",
    "pending validation",
  ];
  return honestSignals.some(signal => text.toLowerCase().includes(signal));
}
