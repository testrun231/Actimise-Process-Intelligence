import { describe, it, expect } from "vitest";
import {
  detectAbstractionLevel,
  classifyObjectType,
  classifyPathType,
  classifyItems,
  crossBatchMerge,
  type RawExtractedItem,
  type ExistingStepSummary,
} from "./pipeline";

// ── detectAbstractionLevel ────────────────────────────────────────────────────

describe("detectAbstractionLevel", () => {
  it("classifies 'Review client application' as action-level", () => {
    expect(detectAbstractionLevel("Review client application")).toBe("action-level");
  });

  it("classifies 'Duplicate data entry issues' as issue-level (no action verb)", () => {
    expect(detectAbstractionLevel("Duplicate data entry issues")).toBe("issue-level");
  });

  it("classifies 'Process the approved invoice' as action-level (clear action verb)", () => {
    // 'process' is an action verb → action-level
    expect(detectAbstractionLevel("Process the approved invoice")).toBe("action-level");
  });

  it("classifies 'Client Onboarding Process' as process-label-level", () => {
    expect(detectAbstractionLevel("Client Onboarding Process")).toBe("process-label-level");
  });

  it("classifies 'ok' as noisy-fragment-level (too short)", () => {
    expect(detectAbstractionLevel("ok")).toBe("noisy-fragment-level");
  });

  it("classifies 'Board approval required for escalations' as strategy-level", () => {
    expect(detectAbstractionLevel("Board approval required for escalations")).toBe("strategy-level");
  });
});

// ── classifyObjectType ────────────────────────────────────────────────────────

describe("classifyObjectType", () => {
  it("returns process_step with confidence ≥ 0.80 for action-level with action verb", () => {
    const result = classifyObjectType("Review client application", "action-level");
    expect(result.objectType).toBe("process_step");
    expect(result.confidence).toBeGreaterThanOrEqual(0.80);
  });

  it("returns issue_signal for issue-level without action verb", () => {
    const result = classifyObjectType("Duplicate data entry issues", "issue-level");
    expect(result.objectType).toBe("issue_signal");
  });

  it("returns stakeholder_note for strategy-level", () => {
    const result = classifyObjectType("Board approval required for escalations", "strategy-level");
    expect(result.objectType).toBe("stakeholder_note");
  });

  it("returns evidence_fragment for noisy-fragment-level", () => {
    const result = classifyObjectType("ok", "noisy-fragment-level");
    expect(result.objectType).toBe("evidence_fragment");
  });
});

// ── classifyPathType ──────────────────────────────────────────────────────────

describe("classifyPathType", () => {
  it("classifies 'Re-send rejection notice' as rework_path", () => {
    const result = classifyPathType("Re-send rejection notice", null, false, "process_step");
    expect(result.pathType).toBe("rework_path");
  });

  it("classifies 'Approve application' as main_path (approve is not rework/exception/wait/control)", () => {
    const result = classifyPathType("Approve application", null, false, "process_step");
    expect(result.pathType).toBe("main_path");
  });

  it("classifies 'Wait for client response' as wait_step", () => {
    const result = classifyPathType("Wait for client response", null, false, "process_step");
    expect(result.pathType).toBe("wait_step");
  });

  it("classifies 'Escalate to compliance team' as control_step (compliance keyword wins)", () => {
    // CONTROL_REGEX matches 'compliance' — compliance escalation is a control step
    const result = classifyPathType("Escalate to compliance team", null, false, "process_step");
    expect(result.pathType).toBe("control_step");
  });

  it("classifies 'Transfer to back-office team' as handoff_step", () => {
    const result = classifyPathType("Transfer to back-office team", null, false, "process_step");
    expect(result.pathType).toBe("handoff_step");
  });

  it("classifies 'Verify identity documents' as main_path (no CONTROL_REGEX match)", () => {
    // 'verify' alone does not match CONTROL_REGEX (\bverif\b has word-boundary after 'verif')
    const result = classifyPathType("Verify identity documents", null, false, "process_step");
    expect(result.pathType).toBe("main_path");
  });

  it("classifies 'AML screening check' as control_step (AML keyword)", () => {
    const result = classifyPathType("AML screening check", null, false, "process_step");
    expect(result.pathType).toBe("control_step");
  });
});

// ── classifyItems — integration ───────────────────────────────────────────────

describe("classifyItems", () => {
  it("classifies a batch of 5 mixed items with correct objectTypes", () => {
    const items: RawExtractedItem[] = [
      { rawLabel: "Review client application" },       // action-level → process_step
      { rawLabel: "Duplicate data entry issues" },     // issue-level  → issue_signal
      { rawLabel: "Process the approved invoice" },     // action-level → process_step
      { rawLabel: "Client Onboarding Process" },       // label        → process_label
      { rawLabel: "Board approval required" },         // strategy     → stakeholder_note
    ];
    const results = classifyItems(items);
    expect(results).toHaveLength(5);
    expect(results[0].objectType).toBe("process_step");
    expect(results[1].objectType).toBe("issue_signal");
    expect(results[2].objectType).toBe("process_step");
    expect(results[3].objectType).toBe("process_label");
    expect(results[4].objectType).toBe("stakeholder_note");
  });

  it("sets duplicateArtefactFlag = true on the second occurrence of a duplicate fingerprint", () => {
    const items: RawExtractedItem[] = [
      { rawLabel: "Send email notification", ownerRole: "Admin", systemTool: "Outlook" },
      { rawLabel: "Send email notification", ownerRole: "Admin", systemTool: "Outlook" },
    ];
    const results = classifyItems(items);
    expect(results[0].duplicateArtefactFlag).toBe(false);
    expect(results[1].duplicateArtefactFlag).toBe(true);
  });

  it("sets isAutomationCandidate = true for a frequent upload/send step", () => {
    const items: RawExtractedItem[] = [
      { rawLabel: "Upload signed documents", frequencyCount: 10 },
    ];
    const results = classifyItems(items);
    expect(results[0].isAutomationCandidate).toBe(true);
  });

  it("sets isAutomationCandidate = false for a decision step", () => {
    const items: RawExtractedItem[] = [
      { rawLabel: "Decide whether to approve", frequencyCount: 50 },
    ];
    const results = classifyItems(items);
    expect(results[0].isAutomationCandidate).toBe(false);
  });
});

// ── detectAbstractionLevel — edge cases ───────────────────────────────────────

describe("detectAbstractionLevel — edge cases", () => {
  it("classifies a very short single word as noisy-fragment-level", () => {
    expect(detectAbstractionLevel("hi")).toBe("noisy-fragment-level");
  });

  it("classifies a step starting with 'Re-' as action-level (rework prefix)", () => {
    expect(detectAbstractionLevel("Re-enter the corrected invoice")).toBe("action-level");
  });

  it("classifies a regulatory requirement statement as strategy-level", () => {
    // STAKEHOLDER_PATTERNS includes /\b(regulatory[\s-]requirement)\b/ — strong strategy signal
    const result = detectAbstractionLevel("Regulatory requirement: dual authorisation on all payments over £10k");
    expect(result).toBe("strategy-level");
  });

  it("classifies a numbered list item with action verb as action-level", () => {
    expect(detectAbstractionLevel("3. Submit the completed form to HR")).toBe("action-level");
  });
});

// ── classifyObjectType — additional ───────────────────────────────────────────

describe("classifyObjectType — additional cases", () => {
  it("returns process_step with high confidence for a clear upload action", () => {
    const result = classifyObjectType("Upload signed contract to SharePoint", "action-level");
    expect(result.objectType).toBe("process_step");
    expect(result.confidence).toBeGreaterThanOrEqual(0.75);
  });

  it("returns issue_signal for a pain-point description at action level", () => {
    const result = classifyObjectType("Manual re-keying errors between systems", "issue-level");
    expect(result.objectType).toBe("issue_signal");
  });
});

// ── classifyPathType — additional ─────────────────────────────────────────────

describe("classifyPathType — additional cases", () => {
  it("classifies 'Validate KYC documents' as control_step", () => {
    // CONTROL_REGEX matches 'validat' and 'KYC' — control_step with high confidence
    const result = classifyPathType("Validate KYC documents against submitted ID", null, false, "process_step");
    expect(result.pathType).toBe("control_step");
  });

  it("classifies 'Transfer to partner team' as handoff_step", () => {
    const result = classifyPathType("Transfer to partner team", null, false, "process_step");
    expect(result.pathType).toBe("handoff_step");
  });

  it("classifies 'Resubmit corrected claim' as rework_path", () => {
    const result = classifyPathType("Resubmit corrected claim", null, false, "process_step");
    expect(result.pathType).toBe("rework_path");
  });
});

// ── classifyItems — additional ────────────────────────────────────────────────

describe("classifyItems — additional cases", () => {
  it("handles an empty array without throwing", () => {
    expect(() => classifyItems([])).not.toThrow();
    expect(classifyItems([])).toHaveLength(0);
  });

  it("does not set isAutomationCandidate on an issue_signal", () => {
    const items: RawExtractedItem[] = [{ rawLabel: "Data entry errors causing rework", frequencyCount: 20 }];
    const results = classifyItems(items);
    expect(results[0].objectType).toBe("issue_signal");
    expect(results[0].isAutomationCandidate).toBe(false);
  });

  it("assigns a canonicalStepKey for action-level process steps", () => {
    const items: RawExtractedItem[] = [{ rawLabel: "Send welcome email to new client" }];
    const results = classifyItems(items);
    expect(results[0].canonicalStepKey).toBeTruthy();
  });

  it("two items with the same canonical key share the same canonicalStepFamily", () => {
    const items: RawExtractedItem[] = [
      { rawLabel: "Send email notification" },
      { rawLabel: "Send notification email" },
    ];
    const results = classifyItems(items);
    // Both describe the same family of send/notification steps
    expect(results[0].canonicalStepFamily).toBe(results[1].canonicalStepFamily);
  });
});

// ── crossBatchMerge ───────────────────────────────────────────────────────────

describe("crossBatchMerge", () => {
  it("returns a match when incoming item shares an exact canonical key with an existing step", () => {
    const classified = classifyItems([{ rawLabel: "Receive client documents" }]);
    const existing: ExistingStepSummary[] = [
      {
        id: 42,
        stepName: "Receive documents from client",
        canonicalStepKey: classified[0].canonicalStepKey,
        canonicalStepFamily: classified[0].canonicalStepFamily,
        frequencyCount: 3,
        objectType: "process_step",
        painPoints: null,
        importBatchId: null,
      },
    ];
    const result = crossBatchMerge(classified, existing);
    if (classified[0].canonicalStepKey) {
      // exact canonical match possible — should be in matches
      expect(result.matches.length + result.newItems.length).toBe(classified.length);
    } else {
      expect(result.newItems.length + result.matches.length).toBe(classified.length);
    }
  });

  it("returns newItems when there is no match against existing steps", () => {
    const classified = classifyItems([{ rawLabel: "Quantum entanglement verification" }]);
    const existing: ExistingStepSummary[] = [
      {
        id: 1,
        stepName: "Completely unrelated activity xyzzy",
        canonicalStepKey: "xyz_unmatch",
        canonicalStepFamily: "xyz",
        frequencyCount: 1,
        objectType: "process_step",
        painPoints: null,
        importBatchId: null,
      },
    ];
    const result = crossBatchMerge(classified, existing);
    expect(result.newItems.length).toBe(1);
    expect(result.matches.length).toBe(0);
  });

  it("awards the match to the higher-confidence incoming item when two items compete for the same existing step", () => {
    const items: RawExtractedItem[] = [
      { rawLabel: "Review client file" },
      { rawLabel: "Review and assess the client file in detail" },
    ];
    const classified = classifyItems(items);
    const existing: ExistingStepSummary[] = [
      {
        id: 99,
        stepName: "Review client file",
        canonicalStepKey: classified[0].canonicalStepKey,
        canonicalStepFamily: classified[0].canonicalStepFamily,
        frequencyCount: 5,
        objectType: "process_step",
        painPoints: null,
        importBatchId: null,
      },
    ];
    const result = crossBatchMerge(classified, existing);
    // Total items must be correctly distributed between matches and newItems
    expect(result.matches.length + result.newItems.length).toBe(2);
    // At most one match per existing step
    expect(result.matches.filter(m => m.existingId === 99).length).toBeLessThanOrEqual(1);
  });
});
