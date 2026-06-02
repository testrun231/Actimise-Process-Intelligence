import { describe, expect, it } from "vitest";
import {
  buildBusinessCaseEstimate,
  clientSafeBusinessCase,
  deriveBusinessCaseInputsFromEvidence,
} from "./business-case-calculator";

describe("business-case-calculator", () => {
  it("prefills captured volume, hourly cost, timing and rates from evidence", () => {
    const inputs = deriveBusinessCaseInputsFromEvidence({
      steps: [
        { stepClass: "manual", handleTimeMinutes: 15 },
        { stepClass: "manual", handleTimeMinutes: 10 },
        { stepClass: "automated", handleTimeMinutes: 2 },
      ],
      metrics: [
        { metricName: "Loaded hourly cost per FTE", currentValue: "GBP 35" },
        { metricName: "Error rate", currentValue: "12%" },
      ],
      context: { processVolume: "100 cases per month" },
    });

    expect(inputs.annualCaseVolume?.value).toBe(1200);
    expect(inputs.monthlyCaseVolume?.value).toBe(100);
    expect(inputs.loadedHourlyCost?.value).toBe(35);
    expect(inputs.currentManualMinutesPerCase?.value).toBe(25);
    expect(inputs.reworkRatePercent?.value).toBe(12);
  });

  it("calculates labour saving and investment metrics only from supplied inputs", () => {
    const estimate = buildBusinessCaseEstimate({
      steps: [],
      metrics: [],
      context: null,
      processName: "Client onboarding",
      existingInputs: {
        annualCaseVolume: { value: 1200, provenance: "client_confirmed" },
        loadedHourlyCost: { value: 35, provenance: "client_confirmed" },
        avoidableMinutesPerCase: { value: 10, provenance: "client_confirmed" },
        implementationCost: { value: 10000, provenance: "consultant_assumption" },
        engagementCost: { value: 5000, provenance: "consultant_assumption" },
      },
      publishStatus: "published",
    });

    expect(estimate.calculator.totals.timeSavedHoursAnnual).toBe(200);
    expect(estimate.calculator.totals.labourSavingAnnual).toBe(7000);
    expect(estimate.calculator.totals.grossAnnualBenefit).toBe(7000);
    expect(estimate.calculator.totals.totalInvestment).toBe(15000);
    expect(estimate.calculator.totals.roiPercent).toBe(-53.3);
    expect(estimate.estimateType).toBe("scenario");
    expect(estimate.assumedInputs.join(" ")).toContain("Implementation cost");
  });

  it("does not produce a savings figure when core factual inputs are missing", () => {
    const estimate = buildBusinessCaseEstimate({
      steps: [{ stepClass: "manual", handleTimeMinutes: 20 }],
      metrics: [],
      context: null,
      processName: "Complaints",
    });

    expect(estimate.estimateType).toBe("insufficient_data");
    expect(estimate.calculator.totals.grossAnnualBenefit).toBeNull();
    expect(estimate.missingInputs).toContain("Annual or monthly case volume");
    expect(estimate.missingInputs).toContain("Loaded hourly cost or blended FTE cost");
    expect(estimate.missingInputs).toContain("Validated avoidable minutes per case");
  });

  it("hides unpublished calculator savings from the client payload", () => {
    const estimate = buildBusinessCaseEstimate({
      steps: [],
      metrics: [],
      context: null,
      existingInputs: {
        annualCaseVolume: { value: 1200, provenance: "client_confirmed" },
        loadedHourlyCost: { value: 35, provenance: "client_confirmed" },
        avoidableMinutesPerCase: { value: 10, provenance: "consultant_assumption" },
      },
      publishStatus: "draft",
    });

    const safe = JSON.parse(clientSafeBusinessCase(JSON.stringify(estimate)) ?? "{}");
    expect(safe.estimateType).toBe("insufficient_data");
    expect(safe.calculator.totals.grossAnnualBenefit).toBeNull();
    expect(safe.estimateSummary).toContain("not yet quantified");
  });

  it("replaces legacy narrative savings with a client-safe missing-input state", () => {
    const safe = JSON.parse(clientSafeBusinessCase("Conservative estimate: GBP 180k annual benefit") ?? "{}");
    expect(safe.estimateType).toBe("insufficient_data");
    expect(safe.estimateSummary).toContain("not yet quantified");
    expect(safe.workings).toContain("calculator");
  });
});
