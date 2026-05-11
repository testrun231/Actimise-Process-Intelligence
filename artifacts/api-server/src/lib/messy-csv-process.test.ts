import { describe, expect, it } from "vitest";
import {
  buildGraphEdgeDraftsFromPayload,
  buildTraceBasedMessyCsvExtraction,
  detectMessyCsvColumnRoles,
  parseCsvRow,
} from "./messy-csv-process";

const messyOnboardingCsv = `case_id,event_order,timestamp,swimlane,actor_role,system,activity,input_received,status,exception_flag,exception_type,next_activity,handoff_to,wait_time,touch_time_minutes,rework_count,document_type,client_segment,risk_level,ubo_count,notes,evidence_source
COB-001,1,2026-01-02T09:00:00Z,Client,Client,Email,Submit onboarding request,Email request,New,N,,Create Zoho case,Operations,0,6,0,Application,SME,Low,0,New client request,email
COB-001,2,2026-01-02T09:08:00Z,Operations,Onboarding Analyst,Zoho CRM,Create Zoho case,Request,New,N,,Send documents,Client,0,8,0,Application,SME,Low,0,Case created,zoho
COB-001,3,2026-01-02T09:20:00Z,Client,Client,Email,Send documents,Document pack,Received,N,,Check document pack,Operations,12,15,0,Documents,SME,Low,0,Documents received,email
COB-001,4,2026-01-02T10:00:00Z,Operations,Onboarding Analyst,Zoho CRM,Check document pack,Document pack,Complete,N,,Run credit bureau check,Risk,0,20,0,Documents,SME,Low,0,Pack complete,zoho
COB-001,5,2026-01-02T10:25:00Z,Risk,Risk Analyst,Credit Bureau,Run credit bureau check,Case,Passed,N,,Approve onboarding,Operations,0,12,0,Credit,SME,Low,0,Credit passed,credit
COB-001,6,2026-01-02T10:45:00Z,Operations,Onboarding Manager,Zoho CRM,Approve onboarding,Checks,Approved,N,,Open account and notify client,Operations,0,10,0,Approval,SME,Low,0,Approved,zoho
COB-001,7,2026-01-02T11:00:00Z,Operations,Onboarding Analyst,Core Banking,Open account and notify client,Approval,Completed,N,,END,Client,0,10,0,Account,SME,Low,0,Account opened,core
COB-002,1,2026-01-03T09:00:00Z,Client,Client,Email,Submit onboarding request,Email request,New,N,,Create Zoho case,Operations,0,5,0,Application,SME,Low,0,New request,email
COB-002,2,2026-01-03T09:06:00Z,Operations,Onboarding Analyst,Zoho CRM,Create Zoho case,Request,New,N,,Send documents,Client,0,7,0,Application,SME,Low,0,Case created,zoho
COB-002,3,2026-01-03T09:10:00Z,Client,Client,Email,Send documents,Partial pack,Received,Y,Missing documents,Check document pack,Operations,20,10,0,Documents,SME,Low,0,Missing address proof,email
COB-002,4,2026-01-03T09:40:00Z,Operations,Onboarding Analyst,Zoho CRM,Check document pack,Partial pack,Incomplete,Y,Missing documents,Request missing documents,Client,0,15,1,Documents,SME,Low,0,Pack incomplete,zoho
COB-002,5,2026-01-03T10:00:00Z,Operations,Onboarding Analyst,Email,Request missing documents,Missing address proof,Waiting,Y,Missing documents,Chase client response,Client,120,8,1,Documents,SME,Low,0,Client asked for proof,email
COB-002,6,2026-01-04T10:00:00Z,Operations,Onboarding Analyst,Email,Manual follow-up,No response,Waiting,Y,No response,Final chase before closure,Client,1440,8,1,Documents,SME,Low,0,Manual chase,email
COB-002,7,2026-01-05T10:00:00Z,Operations,Onboarding Analyst,Email,Final chase before closure,No response,No response,Y,No response,Close case as drop-off,Operations,1440,5,1,Documents,SME,Low,0,Final chase,email
COB-002,8,2026-01-06T10:00:00Z,Operations,Onboarding Analyst,Zoho CRM,Close case as drop-off,No response,Dropped,Y,Drop-off,END,Operations,0,5,1,Documents,SME,Low,0,Closed as drop-off,zoho
COB-003,1,2026-01-04T09:00:00Z,Client,Client,Email,Submit onboarding request,Email request,New,N,,Create Zoho case,Operations,0,6,0,Application,Enterprise,High,2,New high-risk client,email
COB-003,2,2026-01-04T09:08:00Z,Operations,Onboarding Analyst,Zoho CRM,Create Zoho case,Request,New,N,,Send documents,Client,0,8,0,Application,Enterprise,High,2,Case created,zoho
COB-003,3,2026-01-04T09:20:00Z,Client,Client,Email,Send documents,Document pack,Received,N,,Initial doc check,Operations,12,15,0,Documents,Enterprise,High,2,Documents received,email
COB-003,4,2026-01-04T10:00:00Z,Operations,Onboarding Analyst,Zoho CRM,Initial doc check,Document pack,Complete,N,,Run credit bureau check,Risk,0,20,0,Documents,Enterprise,High,2,Pack complete,zoho
COB-003,5,2026-01-04T10:25:00Z,Risk,Risk Analyst,Credit Bureau,Run credit bureau check,Case,Refer,N,EDD required,Ad hoc UBO decision,Compliance,0,12,0,Credit,Enterprise,High,2,Refer to EDD,credit
COB-003,6,2026-01-04T10:45:00Z,Compliance,Compliance Officer,Zoho CRM,Ad hoc UBO decision,High risk,EDD Required,Y,EDD required,Request UBO docs,Client,0,10,0,UBO,Enterprise,High,2,UBO docs needed,zoho
COB-003,7,2026-01-04T11:00:00Z,Compliance,Compliance Officer,Email,Request UBO docs,UBO request,Waiting,Y,EDD required,Review UBO pack,Client,240,10,0,UBO,Enterprise,High,2,Requested UBO,email
COB-003,8,2026-01-05T11:00:00Z,Compliance,Compliance Officer,Zoho CRM,Review UBO pack,UBO pack,Complete,Y,EDD required,Enhanced due diligence review,Compliance,0,30,0,UBO,Enterprise,High,2,UBO complete,zoho
COB-003,9,2026-01-05T12:00:00Z,Compliance,Compliance Officer,Screening Tool,Enhanced due diligence review,Case,Approved,Y,EDD required,CEO sign-off,CEO,0,60,0,EDD,Enterprise,High,2,EDD approved,screening
COB-003,10,2026-01-05T14:00:00Z,Leadership,CEO,Email,CEO sign-off,EDD approval,Signed,N,,Open account and notify client,Operations,0,10,0,Approval,Enterprise,High,2,Signed off,email
COB-003,11,2026-01-05T14:20:00Z,Operations,Onboarding Analyst,Core Banking,Open account and notify client,Approval,Completed,N,,END,Client,0,10,0,Account,Enterprise,High,2,Account opened,core
cob004,99,2026-01-07T09:00:00Z,Unknown,Unknown,Unknown,UNKNOWN,,Unknown,Y,Unclear,,Unknown,0,0,0,,Unknown,Unknown,0,Garbage row,unknown`;

describe("messy CSV trace extraction", () => {
  it("uses the activity column and ignores event_order as a process activity", () => {
    const headers = parseCsvRow(messyOnboardingCsv.split(/\r?\n/)[0]);
    const roles = detectMessyCsvColumnRoles(headers);

    expect(headers[roles.activityIdx]).toBe("activity");
    expect(headers[roles.eventOrderIdx]).toBe("event_order");
    expect(roles.ignoredActivityCandidates).toContain("event_order");
  });

  it("creates professional journey steps instead of one step per event_order value", () => {
    const result = buildTraceBasedMessyCsvExtraction({
      fileName: "actimise_client_onboarding_messy_swimlane_exceptions.csv",
      csvText: messyOnboardingCsv,
      targetProcessName: "Client onboarding",
    });

    expect(result).not.toBeNull();
    const steps = (result!.payload.steps as Array<{ name: string }>) ?? [];
    const names = steps.map((step) => step.name);

    expect(names).toEqual(expect.arrayContaining([
      "Submit onboarding request",
      "Create Zoho case",
      "Check document pack",
      "Request missing documents",
      "Run credit bureau check",
      "Perform EDD review",
      "Secure CEO sign-off",
      "Open account and notify client",
      "Close drop-off case",
    ]));
    expect(names.some((name) => /handle client onboarding \d+/i.test(name))).toBe(false);
    expect((result!.payload.unplaced_events as any[]).length).toBeGreaterThan(0);
  });

  it("emits graph edge drafts for main flow, exceptions, rework, EDD, and drop-off", () => {
    const result = buildTraceBasedMessyCsvExtraction({
      fileName: "actimise_client_onboarding_messy_swimlane_exceptions.csv",
      csvText: messyOnboardingCsv,
      targetProcessName: "Client onboarding",
    });

    const edges = buildGraphEdgeDraftsFromPayload(result!.payload);
    expect(edges.some((edge) => edge.edgeType === "decision_path" && edge.label === "Missing / incomplete")).toBe(true);
    expect(edges.some((edge) => edge.edgeType === "loop_back" && edge.pathType === "rework")).toBe(true);
    expect(edges.some((edge) => edge.pathType === "escalation" && edge.label === "EDD required")).toBe(true);
    expect(edges.some((edge) => edge.edgeType === "termination" && edge.pathType === "dropoff")).toBe(true);
    expect(edges.some((edge) => edge.fromSourceStepId === "s_event_order" || edge.toSourceStepId === "s_event_order")).toBe(false);
  });
});
