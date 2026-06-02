export type BusinessCaseProvenance =
  | "captured"
  | "baseline_metric"
  | "step_timing"
  | "consultant_assumption"
  | "client_confirmed";

export type BusinessCasePublishStatus = "draft" | "needs_validation" | "published";
export type BusinessCaseEstimateType = "quantified" | "scenario" | "insufficient_data";

export type BusinessCaseInputKey =
  | "annualCaseVolume"
  | "monthlyCaseVolume"
  | "loadedHourlyCost"
  | "currentManualMinutesPerCase"
  | "avoidableMinutesPerCase"
  | "reworkRatePercent"
  | "avoidableReworkMinutesPerCase"
  | "dropOffRatePercent"
  | "recoveredCasesPerYear"
  | "contributionPerRecoveredCase"
  | "implementationCost"
  | "engagementCost";

export type BusinessCaseInput = {
  value: number | null;
  provenance: BusinessCaseProvenance;
  sourceNote?: string;
};

export type BusinessCaseCalculatorInputs = Partial<Record<BusinessCaseInputKey, BusinessCaseInput>>;

export type BusinessCaseCalculatorModel = {
  version: 1;
  publishStatus: BusinessCasePublishStatus;
  inputs: BusinessCaseCalculatorInputs;
  totals: {
    annualCaseVolume: number | null;
    timeSavedHoursAnnual: number | null;
    labourSavingAnnual: number | null;
    reworkSavingAnnual: number | null;
    revenueOpportunityAnnual: number | null;
    grossAnnualBenefit: number | null;
    totalInvestment: number | null;
    netYearOneBenefit: number | null;
    paybackMonths: number | null;
    roiPercent: number | null;
  };
  formulas: string[];
  missingInputs: string[];
  assumptionInputs: string[];
  clientSummary: string;
  calculatedAt: string;
};

export type StructuredBusinessCaseEstimate = {
  estimateType: BusinessCaseEstimateType;
  confidence: "high" | "medium" | "low";
  observedInputs: string[];
  assumedInputs: string[];
  missingInputs: string[];
  estimateSummary: string;
  workings: string;
  validationNote: string;
  calculator: BusinessCaseCalculatorModel;
};

type EvidenceStep = {
  handleTimeMinutes?: number | null;
  waitTimeMinutes?: number | null;
  stepClass?: string | null;
  isRework?: boolean | null;
};

type EvidenceMetric = {
  metricName?: string | null;
  currentValue?: string | null;
  notes?: string | null;
};

type EvidenceContext = Record<string, any> | null | undefined;

const INPUT_LABELS: Record<BusinessCaseInputKey, string> = {
  annualCaseVolume: "Annual case volume",
  monthlyCaseVolume: "Monthly case volume",
  loadedHourlyCost: "Loaded hourly cost",
  currentManualMinutesPerCase: "Current manual minutes per case",
  avoidableMinutesPerCase: "Avoidable minutes per case",
  reworkRatePercent: "Rework rate",
  avoidableReworkMinutesPerCase: "Avoidable rework minutes per case",
  dropOffRatePercent: "Drop-off rate",
  recoveredCasesPerYear: "Recovered cases per year",
  contributionPerRecoveredCase: "Contribution per recovered case",
  implementationCost: "Implementation cost",
  engagementCost: "Engagement cost",
};

const PROVENANCE_LABELS: Record<BusinessCaseProvenance, string> = {
  captured: "captured",
  baseline_metric: "baseline metric",
  step_timing: "step timing",
  consultant_assumption: "consultant assumption",
  client_confirmed: "client confirmed",
};

function normaliseText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function firstNumber(value: unknown): number | null {
  const raw = normaliseText(value).replace(/,/g, "");
  if (!raw) return null;
  const match = raw.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

function percentNumber(value: unknown): number | null {
  const raw = normaliseText(value);
  const n = firstNumber(raw);
  if (n == null) return null;
  if (/%/.test(raw)) return n;
  if (n > 0 && n <= 1) return n * 100;
  return n;
}

function annualiseVolume(rawValue: unknown): { annual: number | null; monthly: number | null; note?: string } {
  const raw = normaliseText(rawValue).toLowerCase();
  const n = firstNumber(raw);
  if (n == null) return { annual: null, monthly: null };
  if (/per\s*(year|annum|annual|annually)|p\.?a\.?|yearly/.test(raw)) {
    return { annual: n, monthly: Math.round((n / 12) * 100) / 100, note: normaliseText(rawValue) };
  }
  if (/per\s*month|monthly|\/month|pcm/.test(raw)) {
    return { annual: n * 12, monthly: n, note: normaliseText(rawValue) };
  }
  if (/per\s*week|weekly|\/week/.test(raw)) {
    return { annual: n * 52, monthly: Math.round(((n * 52) / 12) * 100) / 100, note: normaliseText(rawValue) };
  }
  if (/per\s*day|daily|\/day/.test(raw)) {
    return { annual: n * 260, monthly: Math.round(((n * 260) / 12) * 100) / 100, note: normaliseText(rawValue) };
  }
  return { annual: n, monthly: Math.round((n / 12) * 100) / 100, note: `${normaliseText(rawValue)} (treated as annual until confirmed)` };
}

function moneyMetric(metric: EvidenceMetric): number | null {
  const haystack = `${metric.metricName ?? ""} ${metric.currentValue ?? ""} ${metric.notes ?? ""}`;
  if (!/(cost|rate|hourly|salary|wage|fte|loaded|gbp|£|\$|eur|usd)/i.test(haystack)) return null;
  return firstNumber(metric.currentValue ?? metric.notes ?? "");
}

function makeInput(value: number | null, provenance: BusinessCaseProvenance, sourceNote?: string): BusinessCaseInput | undefined {
  if (value == null || !Number.isFinite(value)) return undefined;
  return { value, provenance, sourceNote };
}

function getInput(inputs: BusinessCaseCalculatorInputs, key: BusinessCaseInputKey): number | null {
  const value = inputs[key]?.value;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function mergeInputs(base: BusinessCaseCalculatorInputs, override?: BusinessCaseCalculatorInputs): BusinessCaseCalculatorInputs {
  const merged: BusinessCaseCalculatorInputs = { ...base };
  if (!override) return merged;
  for (const [rawKey, rawInput] of Object.entries(override) as Array<[BusinessCaseInputKey, BusinessCaseInput]>) {
    if (!rawInput || rawInput.value === undefined) continue;
    const value = rawInput.value === null ? null : Number(rawInput.value);
    merged[rawKey] = {
      value: Number.isFinite(value as number) ? (value as number) : null,
      provenance: rawInput.provenance ?? "consultant_assumption",
      sourceNote: normaliseText(rawInput.sourceNote) || undefined,
    };
  }
  return merged;
}

function formatMoney(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "not calculated";
  return `GBP ${Math.round(value).toLocaleString("en-GB")}`;
}

function formatNumber(value: number | null, decimals = 0): string {
  if (value == null || !Number.isFinite(value)) return "not calculated";
  return value.toLocaleString("en-GB", { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
}

function rounded(value: number | null, decimals = 0): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function deriveBusinessCaseInputsFromEvidence(args: {
  steps: EvidenceStep[];
  metrics: EvidenceMetric[];
  context?: EvidenceContext;
}): BusinessCaseCalculatorInputs {
  const { steps, metrics, context } = args;
  const inputs: BusinessCaseCalculatorInputs = {};

  const contextVolume = annualiseVolume(context?.processVolume);
  if (contextVolume.annual != null) {
    inputs.annualCaseVolume = makeInput(contextVolume.annual, "captured", contextVolume.note ?? "Discovery process volume");
    inputs.monthlyCaseVolume = makeInput(contextVolume.monthly, "captured", contextVolume.note ?? "Discovery process volume");
  }

  for (const metric of metrics) {
    const name = normaliseText(metric.metricName).toLowerCase();
    const current = metric.currentValue ?? metric.notes ?? "";
    if (!inputs.annualCaseVolume && /volume|count|case|transaction|application/.test(name)) {
      const annual = annualiseVolume(`${current} ${metric.metricName ?? ""}`);
      inputs.annualCaseVolume = makeInput(annual.annual, "baseline_metric", `${metric.metricName}: ${metric.currentValue}`);
      inputs.monthlyCaseVolume = inputs.monthlyCaseVolume ?? makeInput(annual.monthly, "baseline_metric", `${metric.metricName}: ${metric.currentValue}`);
    }
    if (!inputs.loadedHourlyCost) {
      inputs.loadedHourlyCost = makeInput(moneyMetric(metric), "baseline_metric", `${metric.metricName}: ${metric.currentValue}`);
    }
    if (!inputs.reworkRatePercent && /rework|error|exception|failure|defect/.test(name)) {
      inputs.reworkRatePercent = makeInput(percentNumber(current), "baseline_metric", `${metric.metricName}: ${metric.currentValue}`);
    }
    if (!inputs.dropOffRatePercent && /drop.?off|abandon|lost/.test(name)) {
      inputs.dropOffRatePercent = makeInput(percentNumber(current), "baseline_metric", `${metric.metricName}: ${metric.currentValue}`);
    }
  }

  const reworkFromContext = percentNumber(context?.errorOrReworkRate);
  if (!inputs.reworkRatePercent && reworkFromContext != null) {
    inputs.reworkRatePercent = makeInput(reworkFromContext, "captured", `Discovery error/rework rate: ${context?.errorOrReworkRate}`);
  }

  const manualMinutes = steps
    .filter(s => /manual|user/i.test(normaliseText(s.stepClass)) || !normaliseText(s.stepClass))
    .reduce((sum, s) => sum + (Number(s.handleTimeMinutes) || 0), 0);
  if (manualMinutes > 0) {
    inputs.currentManualMinutesPerCase = makeInput(rounded(manualMinutes, 1), "step_timing", "Sum of captured manual AS-IS handle-time minutes");
  }

  return inputs;
}

export function buildBusinessCaseEstimate(args: {
  steps: EvidenceStep[];
  metrics: EvidenceMetric[];
  context?: EvidenceContext;
  existingInputs?: BusinessCaseCalculatorInputs;
  publishStatus?: BusinessCasePublishStatus;
  observedInputs?: string[];
  processName?: string;
}): StructuredBusinessCaseEstimate {
  const evidenceInputs = deriveBusinessCaseInputsFromEvidence({
    steps: args.steps,
    metrics: args.metrics,
    context: args.context,
  });
  const inputs = mergeInputs(evidenceInputs, args.existingInputs);
  const publishStatus = args.publishStatus ?? "draft";

  const annualCases = getInput(inputs, "annualCaseVolume") ?? (getInput(inputs, "monthlyCaseVolume") != null ? getInput(inputs, "monthlyCaseVolume")! * 12 : null);
  const loadedHourlyCost = getInput(inputs, "loadedHourlyCost");
  const avoidableMinutes = getInput(inputs, "avoidableMinutesPerCase");
  const reworkRate = getInput(inputs, "reworkRatePercent");
  const avoidableReworkMinutes = getInput(inputs, "avoidableReworkMinutesPerCase");
  const recoveredCases = getInput(inputs, "recoveredCasesPerYear");
  const contributionPerRecoveredCase = getInput(inputs, "contributionPerRecoveredCase");
  const implementationCost = getInput(inputs, "implementationCost");
  const engagementCost = getInput(inputs, "engagementCost");

  const timeSavedHoursAnnual =
    annualCases != null && avoidableMinutes != null
      ? rounded((annualCases * avoidableMinutes) / 60, 1)
      : null;
  const labourSavingAnnual =
    timeSavedHoursAnnual != null && loadedHourlyCost != null
      ? rounded(timeSavedHoursAnnual * loadedHourlyCost)
      : null;
  const reworkSavingAnnual =
    annualCases != null && loadedHourlyCost != null && reworkRate != null && avoidableReworkMinutes != null
      ? rounded(annualCases * (reworkRate / 100) * (avoidableReworkMinutes / 60) * loadedHourlyCost)
      : null;
  const revenueOpportunityAnnual =
    recoveredCases != null && contributionPerRecoveredCase != null
      ? rounded(recoveredCases * contributionPerRecoveredCase)
      : null;

  const benefitParts = [labourSavingAnnual, reworkSavingAnnual, revenueOpportunityAnnual].filter((n): n is number => n != null && n > 0);
  const grossAnnualBenefit = benefitParts.length > 0 ? rounded(benefitParts.reduce((sum, value) => sum + value, 0)) : null;
  const investmentParts = [implementationCost, engagementCost].filter((n): n is number => n != null && n > 0);
  const totalInvestment = investmentParts.length > 0 ? rounded(investmentParts.reduce((sum, value) => sum + value, 0)) : null;
  const netYearOneBenefit = grossAnnualBenefit != null && totalInvestment != null ? rounded(grossAnnualBenefit - totalInvestment) : null;
  const paybackMonths = grossAnnualBenefit != null && totalInvestment != null && grossAnnualBenefit > 0
    ? rounded(totalInvestment / (grossAnnualBenefit / 12), 1)
    : null;
  const roiPercent = grossAnnualBenefit != null && totalInvestment != null && totalInvestment > 0
    ? rounded(((grossAnnualBenefit - totalInvestment) / totalInvestment) * 100, 1)
    : null;

  const missingInputs: string[] = [];
  if (annualCases == null) missingInputs.push("Annual or monthly case volume");
  if (loadedHourlyCost == null) missingInputs.push("Loaded hourly cost or blended FTE cost");
  if (avoidableMinutes == null) missingInputs.push("Validated avoidable minutes per case");
  if (reworkRate != null && avoidableReworkMinutes == null) missingInputs.push("Avoidable rework minutes per affected case");
  if (recoveredCases != null && contributionPerRecoveredCase == null) missingInputs.push("Contribution per recovered case");

  const assumptionInputs = (Object.entries(inputs) as Array<[BusinessCaseInputKey, BusinessCaseInput]>)
    .filter(([, input]) => input?.value != null && input.provenance === "consultant_assumption")
    .map(([key, input]) => `${INPUT_LABELS[key]}: ${input.value} (${PROVENANCE_LABELS[input.provenance]})`);

  const observedInputs = [
    ...(args.observedInputs ?? []),
    ...(Object.entries(inputs) as Array<[BusinessCaseInputKey, BusinessCaseInput]>)
      .filter(([, input]) => input?.value != null && input.provenance !== "consultant_assumption")
      .map(([key, input]) => `${INPUT_LABELS[key]}: ${input.value} (${PROVENANCE_LABELS[input.provenance]}${input.sourceNote ? ` - ${input.sourceNote}` : ""})`),
  ];

  const formulas = [
    "Labour saving = annual cases x avoidable minutes per case / 60 x loaded hourly cost.",
    "Rework saving = annual cases x rework rate x avoidable rework minutes / 60 x loaded hourly cost.",
    "Revenue opportunity = recovered cases per year x contribution per recovered case.",
    "ROI = (gross annual benefit - implementation and engagement cost) / implementation and engagement cost.",
  ];

  const hasCalculatedBenefit = grossAnnualBenefit != null && grossAnnualBenefit > 0;
  const estimateType: BusinessCaseEstimateType = hasCalculatedBenefit
    ? (assumptionInputs.length > 0 ? "scenario" : "quantified")
    : missingInputs.length > 0 ? "insufficient_data" : "scenario";
  const confidence: "high" | "medium" | "low" = estimateType === "quantified"
    ? "high"
    : estimateType === "scenario" && hasCalculatedBenefit
      ? "medium"
      : "low";

  const processName = args.processName ?? "this process";
  const estimateSummary = hasCalculatedBenefit
    ? `${estimateType === "quantified" ? "Estimated annual cost saving" : "Scenario estimate"} for ${processName}: ${formatMoney(grossAnnualBenefit)} gross annual benefit. Labour cost saving is ${formatMoney(labourSavingAnnual)}${reworkSavingAnnual ? `, rework saving is ${formatMoney(reworkSavingAnnual)}` : ""}${revenueOpportunityAnnual ? `, and revenue/contribution opportunity is ${formatMoney(revenueOpportunityAnnual)}` : ""}.`
    : "Savings are not yet quantified. Capture annual case volume, loaded hourly cost and validated avoidable minutes per case before presenting a financial benefit.";

  const workings = hasCalculatedBenefit
    ? [
        labourSavingAnnual != null
          ? `${formatNumber(annualCases)} annual cases x ${formatNumber(avoidableMinutes, 1)} avoidable minutes / 60 x ${formatMoney(loadedHourlyCost)} hourly cost = ${formatMoney(labourSavingAnnual)} labour saving.`
          : null,
        reworkSavingAnnual != null
          ? `${formatNumber(annualCases)} annual cases x ${formatNumber(reworkRate, 1)}% rework x ${formatNumber(avoidableReworkMinutes, 1)} avoidable rework minutes / 60 x ${formatMoney(loadedHourlyCost)} hourly cost = ${formatMoney(reworkSavingAnnual)} rework saving.`
          : null,
        revenueOpportunityAnnual != null
          ? `${formatNumber(recoveredCases)} recovered cases x ${formatMoney(contributionPerRecoveredCase)} contribution per case = ${formatMoney(revenueOpportunityAnnual)} revenue/contribution opportunity.`
          : null,
        totalInvestment != null
          ? `Investment entered: ${formatMoney(totalInvestment)}. Net year-one benefit: ${formatMoney(netYearOneBenefit)}. Payback: ${paybackMonths != null ? `${paybackMonths} months` : "not calculated"}. ROI: ${roiPercent != null ? `${roiPercent}%` : "not calculated"}.`
          : "ROI and payback are not shown because implementation and engagement costs have not both been supplied.",
      ].filter(Boolean).join("\n")
    : "Formula once data is available: annual cases x avoidable minutes per case / 60 x loaded hourly cost. Add avoided rework and recovered drop-off value only when those inputs are captured or client-confirmed.";

  const clientSummary = publishStatus === "published" && hasCalculatedBenefit
    ? estimateSummary
    : "Savings are not yet quantified. The consultant will publish a factual estimate once the required volume, cost and avoidable-time inputs have been validated.";

  return {
    estimateType,
    confidence,
    observedInputs: [...new Set(observedInputs)].filter(Boolean),
    assumedInputs: assumptionInputs.length > 0
      ? assumptionInputs
      : estimateType === "insufficient_data"
        ? ["No cost saving has been assumed because the required inputs are not fully evidenced."]
        : ["No unsupported improvement percentage has been assumed."],
    missingInputs: [...new Set(missingInputs)],
    estimateSummary,
    workings,
    validationNote: "Validate volume, loaded cost, avoidable time and any rework or drop-off assumptions with the process owner and finance before client commitment.",
    calculator: {
      version: 1,
      publishStatus,
      inputs,
      totals: {
        annualCaseVolume: rounded(annualCases, 1),
        timeSavedHoursAnnual,
        labourSavingAnnual,
        reworkSavingAnnual,
        revenueOpportunityAnnual,
        grossAnnualBenefit,
        totalInvestment,
        netYearOneBenefit,
        paybackMonths,
        roiPercent,
      },
      formulas,
      missingInputs: [...new Set(missingInputs)],
      assumptionInputs,
      clientSummary,
      calculatedAt: new Date().toISOString(),
    },
  };
}

export function parseBusinessCaseEstimate(raw: unknown): Partial<StructuredBusinessCaseEstimate> | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clientSafeBusinessCase(raw: unknown): string | null {
  const parsed = parseBusinessCaseEstimate(raw);
  if (!parsed?.calculator) {
    return JSON.stringify({
      estimateType: "insufficient_data",
      confidence: "low",
      observedInputs: parsed?.observedInputs ?? [],
      assumedInputs: [],
      missingInputs: parsed?.missingInputs ?? [
        "Validated annual or monthly case volume",
        "Loaded hourly cost or blended FTE cost",
        "Validated avoidable minutes per case",
      ],
      estimateSummary: "Savings are not yet quantified. The consultant will publish a factual estimate once the required volume, cost and avoidable-time inputs have been validated.",
      workings: "The client-facing estimate is calculated only from the business case calculator, not from unsupported narrative text.",
      validationNote: "Validate the required inputs with the process owner and finance before client commitment.",
    });
  }
  const calculator = parsed.calculator;
  if (calculator.publishStatus === "published") {
    return JSON.stringify(parsed);
  }
  return JSON.stringify({
    estimateType: "insufficient_data",
    confidence: "low",
    observedInputs: parsed.observedInputs ?? [],
    assumedInputs: [],
    missingInputs: calculator.missingInputs ?? parsed.missingInputs ?? [],
    estimateSummary: calculator.clientSummary,
    workings: "The detailed calculator is still in consultant review and has not been published to the client.",
    validationNote: parsed.validationNote ?? "The financial estimate will be published once inputs are validated.",
    calculator: {
      ...calculator,
      publishStatus: calculator.publishStatus,
      totals: {
        annualCaseVolume: calculator.totals.annualCaseVolume,
        timeSavedHoursAnnual: null,
        labourSavingAnnual: null,
        reworkSavingAnnual: null,
        revenueOpportunityAnnual: null,
        grossAnnualBenefit: null,
        totalInvestment: null,
        netYearOneBenefit: null,
        paybackMonths: null,
        roiPercent: null,
      },
      clientSummary: calculator.clientSummary,
    },
  });
}
