import { describe, expect, it } from "vitest";
import { buildCsvActivityFallbackItems, buildCsvIntelligenceSummary } from "./csv-activity-fallback";
import { classifyItems } from "./pipeline";

const exampleCsv = `case_id,activity,owner,system,outcome,duration_minutes
A1,Receive application,Front Office,Portal,received,5
A1,Check documents,Operations,DMS,complete,12
A1,Request missing documents,Operations,Email,missing documents,8
A1,Validate identity,Compliance,KYC,passed,20
A1,Risk score application,Risk,Rules Engine,amber,14
A1,Manager approval,Manager,Workflow,approved,9
A1,Create account,Operations,Core Banking,created,10
A1,Send welcome pack,Front Office,Email,sent,3
A2,Receive application,Front Office,Portal,received,4
A2,Check documents,Operations,DMS,complete,11
A2,Validate identity,Compliance,KYC,passed,18
A2,Risk score application,Risk,Rules Engine,green,13
A2,Manager approval,Manager,Workflow,approved,8
A2,Create account,Operations,Core Banking,created,9
A2,Send welcome pack,Front Office,Email,sent,2`;

describe("CSV activity fallback", () => {
  it("derives one process-step candidate per observed CSV activity", () => {
    const summary = buildCsvIntelligenceSummary("onboarding.csv", exampleCsv);
    expect(summary.rowCount).toBe(15);
    expect(summary.activityCandidates.map((a) => a.label)).toEqual([
      "Receive application",
      "Check documents",
      "Request missing documents",
      "Validate identity",
      "Risk score application",
      "Manager approval",
      "Create account",
      "Send welcome pack",
    ]);

    const fallbackItems = buildCsvActivityFallbackItems(summary, "batch_test", [
      { rawLabel: "Receive application", hint: "action", abstractionHint: "action-level" },
    ]);
    const classifiedSteps = classifyItems(fallbackItems).filter((item) => item.objectType === "process_step");
    expect(fallbackItems).toHaveLength(7);
    expect(classifiedSteps.length).toBeGreaterThanOrEqual(6);
    expect(classifiedSteps.map((item) => item.stepName)).toContain("Validate identity");
    expect(fallbackItems.find((item) => item.rawLabel === "Check documents")?.frequencyCount).toBe(2);
  });
});
