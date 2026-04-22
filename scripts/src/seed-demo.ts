/**
 * Demo seed script — Thornfield Financial Services
 * Usage: pnpm --filter @workspace/scripts run seed-demo
 *
 * Creates a fully-populated 8-phase engagement:
 *  Discovery → Capture → Diagnose → Design → Plan → Enable → Implement → Measure
 *
 * Organisation: Thornfield Financial Services
 * Consultant:   fhtfc7@gmail.com / actimise2024
 * Client:       client@demo.com   / client2024
 * Engagement:   "Client Onboarding Process Improvement"
 */

import bcrypt from "bcryptjs";
import {
  db, pool,
  usersTable, organisationsTable, engagementsTable, engagementAccessTable,
  // Phase 1 – Discovery
  discoverySessionsTable, clientContextTable, stakeholdersTable,
  baselineMetricsTable,
  // Phase 2 – Capture
  processContextTable, captureSessionsTable, processStepsTable, asisSnapshotTable,
  // Phase 3 – Diagnose
  analysisResultsTable, rootCausesTable, postDiagnosticProposalsTable,
  // Phase 4 – Design
  recommendationsTable, techRecommendationsTable, changeImpactsTable,
  // Phase 5 – Plan
  roadmapItemsTable, risksTable, decisionsTable, successMetricsTable,
  // Phase 6 – Enable
  sopEntriesTable, governanceModelTable, trainingMaterialsTable, changeManagementPlanTable,
  // Phase 7 – Implement
  issuesTable,
  // Phase 8 – Measure
  postImplReviewsTable, roiSummaryTable, measureReportsTable,
} from "@workspace/db";
import { eq, and } from "drizzle-orm";

async function hashPw(plain: string) { return bcrypt.hash(plain, 12); }

async function seed() {
  console.log("🌱 Starting Thornfield Financial Services full-demo seed (8 phases)...\n");

  // ── 1. Organisation ───────────────────────────────────────────────────────
  console.log("  [1/14] Organisation...");
  let [org] = await db.select().from(organisationsTable)
    .where(eq(organisationsTable.name, "Thornfield Financial Services"));
  if (!org) {
    [org] = await db.insert(organisationsTable).values({
      name: "Thornfield Financial Services",
      sector: "Financial Services",
      country: "United Kingdom",
      size: "500-999",
    }).returning();
    console.log(`    ✓ Created (id=${org.id})`);
  } else { console.log(`    → Already exists (id=${org.id})`); }

  // ── 2. Users ──────────────────────────────────────────────────────────────
  console.log("  [2/14] Users...");
  let [admin] = await db.select().from(usersTable).where(eq(usersTable.email, "fhtfc7@gmail.com"));
  if (!admin) {
    [admin] = await db.insert(usersTable).values({
      email: "fhtfc7@gmail.com", name: "Actimise Admin",
      passwordHash: await hashPw("actimise2024"), role: "actimise_consultant",
      onboarded: true, tokenVersion: 0,
    }).returning();
    console.log(`    ✓ Consultant created (id=${admin.id})`);
  } else { console.log(`    → Consultant already exists (id=${admin.id})`); }

  let [client] = await db.select().from(usersTable).where(eq(usersTable.email, "client@demo.com"));
  if (!client) {
    [client] = await db.insert(usersTable).values({
      email: "client@demo.com", name: "Sarah Thompson",
      passwordHash: await hashPw("client2024"), role: "client_owner",
      organisationId: org.id, jobTitle: "Head of Client Operations",
      onboarded: true, tokenVersion: 0,
    }).returning();
    console.log(`    ✓ Client created (id=${client.id})`);
  } else { console.log(`    → Client already exists (id=${client.id})`); }

  // ── 3. Engagement ─────────────────────────────────────────────────────────
  console.log("  [3/14] Engagement...");
  let [eng] = await db.select().from(engagementsTable)
    .where(eq(engagementsTable.title, "Client Onboarding Process Improvement"));
  if (!eng) {
    [eng] = await db.insert(engagementsTable).values({
      title: "Client Onboarding Process Improvement",
      description: "End-to-end review and redesign of the retail client onboarding journey, from initial enquiry through to account activation and first transaction.",
      status: "active", currentPhase: 8,
      organisationId: org.id, leadConsultantId: admin.id,
    }).returning();
    console.log(`    ✓ Created (id=${eng.id})`);
  } else {
    // Ensure phase is up to date
    if (eng.currentPhase < 8) {
      await db.update(engagementsTable).set({ currentPhase: 8 }).where(eq(engagementsTable.id, eng.id));
    }
    console.log(`    → Already exists (id=${eng.id})`);
  }

  // Engagement access
  const accessRows = await db.select().from(engagementAccessTable)
    .where(eq(engagementAccessTable.engagementId, eng.id));
  if (!accessRows.some(r => r.userId === admin.id)) {
    await db.insert(engagementAccessTable).values({ engagementId: eng.id, userId: admin.id, role: "lead_consultant" });
  }
  if (!accessRows.some(r => r.userId === client.id)) {
    await db.insert(engagementAccessTable).values({ engagementId: eng.id, userId: client.id, role: "client_viewer" });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 1 — DISCOVERY
  // ═══════════════════════════════════════════════════════════════════════════
  console.log("\n  ── Phase 1: Discovery ──");

  // Discovery session
  console.log("  [4/14] Discovery session...");
  const [existingDs] = await db.select().from(discoverySessionsTable)
    .where(eq(discoverySessionsTable.engagementId, eng.id));
  let dsId: number;
  if (!existingDs) {
    const [ds] = await db.insert(discoverySessionsTable).values({
      engagementId: eng.id, status: "complete",
    }).returning();
    dsId = ds.id;
    console.log(`    ✓ Discovery session created (id=${dsId})`);
  } else {
    dsId = existingDs.id;
    console.log(`    → Already exists (id=${dsId})`);
  }

  // Client context
  console.log("  [4b] Client context (discovery)...");
  const [existingCtxD] = await db.select().from(clientContextTable)
    .where(eq(clientContextTable.engagementId, eng.id));
  if (!existingCtxD) {
    await db.insert(clientContextTable).values({
      engagementId: eng.id,
      businessDescription: "Thornfield Financial Services is a mid-size UK retail bank offering current accounts, savings products, personal loans, and mortgage services to approximately 180,000 customers across the North of England.",
      sector: "Financial Services — Retail Banking",
      companySize: "500-999",
      geography: "United Kingdom (North of England)",
      targetProcess: "Retail Client Onboarding",
      problemStatement: "The current onboarding process takes an average of 7.4 working days end-to-end — well above the 5-day industry benchmark. 38% of applications arrive with missing documents, and the first-pass KYC rate is only 61%. The process relies heavily on manual data re-entry and email-based coordination, resulting in high error rates and a poor client experience (NPS 32).",
      systemsInUse: "Salesforce CRM, Finacle Core Banking, DocuSign, SmartSearch KYC, Microsoft Outlook, Shared Drive",
      previousAttempts: "Attempted a partial digitisation in 2021 (DocuSign rollout) but adoption was inconsistent across branches. A SharePoint-based tracker was trialled in 2022 but abandoned due to lack of IT support.",
      constraints: "IT change freeze Q4 2024. Compliance must approve any changes to KYC workflow. Budget ceiling of £350k for technology investment. Cannot replace Finacle core banking system.",
      successCriteria: "Reduce onboarding time to ≤5 working days. Reduce document drop-off rate to <20%. Achieve KYC first-pass rate of >80%. Improve client NPS to ≥50 within 6 months of go-live.",
      painPoints: "Manual data re-entry between systems causing errors; KYC delays averaging 3.2 days; high application drop-off during document submission (38%); inconsistent communication to clients about status; no automated chase for missing documents.",
      knownGaps: "No digital document portal for clients. No automated SLA monitoring. No structured escalation workflow for KYC failures.",
      selectedApproach: "practical",
    } as any);
    console.log("    ✓ Client context created");
  } else {
    await db.update(clientContextTable)
      .set({ selectedApproach: "practical" } as any)
      .where(eq(clientContextTable.engagementId, eng.id));
    console.log("    → Already exists (updated selectedApproach)");
  }

  // Stakeholders
  console.log("  [4c] Stakeholders...");
  const existingSH = await db.select().from(stakeholdersTable)
    .where(eq(stakeholdersTable.engagementId, eng.id));
  if (existingSH.length === 0) {
    const stakeholders = [
      { name: "Sarah Thompson", role: "Head of Client Operations", influenceLevel: "high", interestLevel: "high", stance: "champion", engagementApproach: "Lead sponsor — keep closely informed, involve in all key decisions. Monthly steering update required." },
      { name: "James Hargreaves", role: "Compliance Manager", influenceLevel: "high", interestLevel: "medium", stance: "sceptic", engagementApproach: "Key gatekeeper for any KYC workflow changes. Address compliance concerns first. Share draft proposals 2 weeks ahead of decisions." },
      { name: "Priya Mehta", role: "Senior KYC Analyst", influenceLevel: "medium", interestLevel: "high", stance: "champion", engagementApproach: "Subject matter expert on KYC process. Include in process mapping workshops. Pain point: manual polling of SmartSearch." },
      { name: "David Chen", role: "IT Project Manager", influenceLevel: "high", interestLevel: "medium", stance: "neutral", engagementApproach: "Controls the IT delivery roadmap and change freeze periods. Needs detailed technical specs before committing resources. Engage early to avoid Q4 freeze impact." },
    ];
    for (const sh of stakeholders) {
      await db.insert(stakeholdersTable).values({ engagementId: eng.id, ...sh });
    }
    console.log(`    ✓ ${stakeholders.length} stakeholders created`);
  } else { console.log(`    → ${existingSH.length} stakeholders already exist`); }

  // Baseline metrics
  console.log("  [4d] Baseline metrics...");
  const existingBM = await db.select().from(baselineMetricsTable)
    .where(eq(baselineMetricsTable.engagementId, eng.id));
  if (existingBM.length === 0) {
    const metrics = [
      { metricName: "End-to-end onboarding time", currentValue: "7.4", unit: "working days", notes: "Average across all completed onboardings Q1–Q3 2024 (n=847). Includes all exception paths." },
      { metricName: "Document drop-off rate", currentValue: "38", unit: "%", notes: "% of applications that arrive with at least one missing document. Measured from application receipt to completeness confirmation." },
      { metricName: "KYC first-pass rate", currentValue: "61", unit: "%", notes: "% of applications that pass KYC screening without requiring manual escalation or enhanced due diligence." },
      { metricName: "Client NPS (onboarding)", currentValue: "32", unit: "NPS score", notes: "Net Promoter Score measured via post-onboarding survey (n=312, Q2 2024). Industry benchmark for retail banking: 45–55." },
      { metricName: "Data entry error rate", currentValue: "18", unit: "%", notes: "% of Finacle data entries requiring correction. Source: Operations team error log, Jan–Sep 2024." },
    ];
    for (const m of metrics) {
      await db.insert(baselineMetricsTable).values({ engagementId: eng.id, ...m });
    }
    console.log(`    ✓ ${metrics.length} baseline metrics created`);
  } else { console.log(`    → ${existingBM.length} baseline metrics already exist`); }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 2 — CAPTURE
  // ═══════════════════════════════════════════════════════════════════════════
  console.log("\n  ── Phase 2: Capture ──");
  console.log("  [5/14] Process context...");
  const [existingPCtx] = await db.select().from(processContextTable)
    .where(eq(processContextTable.engagementId, eng.id));
  if (!existingPCtx) {
    await db.insert(processContextTable).values({
      engagementId: eng.id,
      processName: "Retail Client Onboarding",
      processDescription: "The end-to-end process of onboarding a new retail client from initial enquiry submission through identity verification, compliance checks, account setup, and first transaction activation.",
      caseObject: "Client Application",
      caseIdType: "Application Reference Number",
      processTrigger: "New client submits onboarding enquiry form online or in branch",
      endState: "Client account is active and client completes first transaction",
      successOutcome: "Client fully onboarded within 5 working days, KYC approved, account active",
      teamsInvolved: "Client Services, Compliance, Operations, IT",
      systemsInUse: "Salesforce CRM, Finacle Core Banking, DocuSign, SmartSearch KYC, Outlook",
      knownPainPoints: "Manual data re-entry between systems, KYC delays averaging 3.2 days, high application drop-off during document submission (38%), inconsistent communication to clients about status",
      normalPathSummary: "Enquiry → Application Form → Document Collection → KYC Check → Compliance Review → Account Creation → Welcome Pack → Activation",
      exceptionPathSummary: "If KYC fails: escalate to senior compliance → PEP check → enhanced due diligence → decision. If documents incomplete: chase process (up to 3 attempts) → abandon if no response in 10 days.",
      domainTemplate: "client_onboarding",
      businessArea: "Client Services",
      processCategory: "onboarding",
      accountableOwner: "Head of Client Operations",
      approversReviewers: "Compliance Manager, Senior KYC Analyst",
      manualToolsUsed: "Email, shared Excel tracker, paper ID verification forms",
      supportingDocuments: "Onboarding SOP v2.3, KYC Policy Manual, FCA Compliance Checklist",
      currentKPIs: "Onboarding completion time: avg 7.4 days. Drop-off rate: 38%. KYC first-pass rate: 61%. Client satisfaction (NPS): 32.",
      targetKPIs: "Onboarding completion time: ≤5 days. Drop-off rate: <20%. KYC first-pass rate: >80%. NPS: ≥50.",
      scopeStatus: "properly_scoped",
      inScope: "Initial enquiry, application form, document collection, KYC, compliance sign-off, account creation, welcome communication, activation",
      outOfScope: "Post-activation account management, product cross-sell, adviser allocation",
      complianceRequirements: "FCA COBS, AML regulations, GDPR (data minimisation during collection), PEP screening",
      hasExceptionPath: true, captureStatus: "active",
    } as any);
    console.log("    ✓ Process context created");
  } else { console.log("    → Already exists"); }

  console.log("  [5b] Capture session + AS-IS steps...");
  const [existingSession] = await db.select().from(captureSessionsTable)
    .where(eq(captureSessionsTable.engagementId, eng.id));
  let sessionId = existingSession?.id;
  if (!existingSession) {
    const [session] = await db.insert(captureSessionsTable).values({
      engagementId: eng.id,
      name: "Client Services Workshop — Onboarding End-to-End",
      type: "manual",
      processAreaFocus: "Full onboarding journey: enquiry to activation",
      recordedByUserId: admin.id, recordedByName: "Actimise Admin",
      notes: "Two-hour structured walkthrough with Head of Client Operations and Senior KYC Analyst. Process mapped from front-line perspective.",
      status: "complete", sortOrder: 0,
    } as any).returning();
    sessionId = session.id;
    console.log(`    ✓ Session created (id=${sessionId})`);
  } else { console.log(`    → Session already exists (id=${sessionId})`); }

  const existingSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, eng.id), eq(processStepsTable.layer, "asis")));
  if (existingSteps.length === 0) {
    const asisSteps = [
      { stepName: "Receive client enquiry", description: "Client submits online enquiry form or contacts branch. Form data is logged into Salesforce CRM manually by Client Services team.", ownerRole: "Client Services Advisor", systemTool: "Salesforce CRM, Branch Phone", stepClass: "manual", stepType: "task", swimlane: "Client Services", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: true, painPoints: "Online form data not auto-imported to CRM; advisors manually re-key all fields (avg 12 min per application)", inputs: "Client enquiry form (online or paper)", outputs: "CRM lead record", sortOrder: 0 },
      { stepName: "Send application pack", description: "Advisor emails or posts the full application pack including personal details form, identification checklist, and terms & conditions.", ownerRole: "Client Services Advisor", systemTool: "Outlook, DocuSign", stepClass: "manual", stepType: "task", swimlane: "Client Services", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: true, painPoints: "Pack is a static PDF; no digital completion available for all sections. DocuSign used ad-hoc, not consistently.", inputs: "CRM lead record", outputs: "Application pack sent to client", sortOrder: 1 },
      { stepName: "Receive completed application", description: "Client returns completed forms and identity documents by email, post, or branch drop-in. Advisor checks for completeness.", ownerRole: "Client Services Advisor", systemTool: "Outlook, Shared Drive", stepClass: "manual", stepType: "task", swimlane: "Client Services", isBottleneck: true, isRework: false, isValueAdd: false, isAutomationCandidate: false, painPoints: "38% of applications arrive with missing documents. No automated chase. Advisors manually track outstanding items in a shared spreadsheet.", inputs: "Application pack (paper or email)", outputs: "Received application file", sortOrder: 2 },
      { stepName: "Chase missing documents", description: "If documents are incomplete, advisor sends up to three manual chase emails at 3-day intervals. If no response after 10 days, application is abandoned.", ownerRole: "Client Services Advisor", systemTool: "Outlook", stepClass: "manual", stepType: "task", swimlane: "Client Services", isBottleneck: false, isRework: true, isValueAdd: false, isAutomationCandidate: true, painPoints: "Entirely manual, prone to being forgotten. No tracking in CRM. Contributes significantly to drop-off rate.", inputs: "Incomplete application file", outputs: "Chase email sent, or application abandoned", sortOrder: 3 },
      { stepName: "Data entry to core banking", description: "Advisor manually re-keys all client personal details from the completed application form into the Finacle core banking system.", ownerRole: "Client Services Advisor", systemTool: "Finacle Core Banking", stepClass: "manual", stepType: "task", swimlane: "Operations", isBottleneck: true, isRework: false, isValueAdd: false, isAutomationCandidate: true, painPoints: "Largest rework hotspot: 18% of entries contain data entry errors requiring correction. Average re-entry time 25 min per application.", inputs: "Completed application form", outputs: "Client record in Finacle (pending KYC)", sortOrder: 4 },
      { stepName: "Submit KYC check", description: "Compliance team submits client identity documents and personal details to SmartSearch KYC platform for automated screening.", ownerRole: "KYC Analyst", systemTool: "SmartSearch KYC", stepClass: "system", stepType: "task", swimlane: "Compliance", isBottleneck: true, isRework: false, isValueAdd: true, isAutomationCandidate: false, painPoints: "KYC result often arrives 1–3 days later. No SLA tracking. Analysts must poll SmartSearch manually for results.", inputs: "Client identity documents, personal details", outputs: "KYC screening submitted", sortOrder: 5 },
      { stepName: "Review KYC result", description: "KYC Analyst reviews SmartSearch result. If passed, progresses to compliance sign-off. If flagged, escalates for enhanced due diligence.", ownerRole: "KYC Analyst", systemTool: "SmartSearch KYC, Outlook", stepClass: "manual", stepType: "decision", bpmnElementType: "exclusiveGateway", swimlane: "Compliance", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, painPoints: "39% of cases flagged for manual review. Enhanced due diligence adds avg 4 days. No structured escalation workflow.", inputs: "KYC screening result", outputs: "KYC passed or escalated", sortOrder: 6 },
      { stepName: "Compliance manager sign-off", description: "Compliance Manager reviews the completed application and KYC result, then provides formal sign-off to proceed with account creation.", ownerRole: "Compliance Manager", systemTool: "Outlook, Shared Drive", stepClass: "manual", stepType: "task", swimlane: "Compliance", isBottleneck: true, isRework: false, isValueAdd: true, isAutomationCandidate: false, painPoints: "Sign-off performed via email; no audit trail in a structured system. Manager often has 30+ pending sign-offs queued.", inputs: "KYC passed result, application file", outputs: "Compliance sign-off confirmed", sortOrder: 7 },
      { stepName: "Create account in core banking", description: "Operations team creates the live client account in Finacle, assigns account number, and sets product configuration.", ownerRole: "Operations Analyst", systemTool: "Finacle Core Banking", stepClass: "manual", stepType: "task", swimlane: "Operations", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: true, painPoints: "Could be automated once compliance sign-off is confirmed, but currently a manual step triggered by email notification.", inputs: "Compliance sign-off, client record", outputs: "Live account created, account number assigned", sortOrder: 8 },
      { stepName: "Send welcome pack and activate", description: "Client Services sends the welcome pack by post and email, including account details, online banking registration instructions, and first-use guide. Account is set to active.", ownerRole: "Client Services Advisor", systemTool: "Outlook, Finacle Core Banking", stepClass: "manual", stepType: "task", swimlane: "Client Services", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: true, painPoints: "Welcome pack is generic; no personalisation. Online banking setup instructions often confuse clients, causing inbound call volume spike.", inputs: "Live account details", outputs: "Welcome pack sent, account activated", sortOrder: 9 },
    ];
    for (const step of asisSteps) {
      await db.insert(processStepsTable).values({
        engagementId: eng.id, captureSessionId: sessionId ?? null,
        layer: "asis", aiGenerated: false, evidenceSource: "workshop",
        stepStatus: "confirmed", evidenceStatus: "confirmed", ...step,
      } as any);
    }
    console.log(`    ✓ ${asisSteps.length} AS-IS steps created`);
  } else { console.log(`    → ${existingSteps.length} AS-IS steps already exist`); }

  // TO-BE steps
  const existingTobe = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, eng.id), eq(processStepsTable.layer, "tobe")));
  if (existingTobe.length === 0) {
    const tobeSteps = [
      { stepName: "Digital enquiry captured automatically", description: "Online enquiry form data is automatically ingested into Salesforce CRM via API integration. Branch enquiries use a guided digital tablet form that syncs directly.", ownerRole: "System (Salesforce)", systemTool: "Salesforce CRM, Digital Form API", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 0 },
      { stepName: "Automated application pack sent", description: "CRM triggers DocuSign envelope automatically upon lead creation. Client receives personalised digital application pack with pre-filled known fields.", ownerRole: "System (DocuSign)", systemTool: "Salesforce CRM, DocuSign", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 1 },
      { stepName: "Document submission portal", description: "Client completes and submits all documents via secure digital portal. System performs real-time completeness check and flags missing items immediately.", ownerRole: "Client (self-service)", systemTool: "Client Portal, DocuSign", stepClass: "system", stepType: "task", swimlane: "Client", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 2 },
      { stepName: "Automated document chase (if incomplete)", description: "If documents remain incomplete after submission, system sends automated chase at 24h, 48h, and 72h intervals. Abandons after 7 days with automated notification.", ownerRole: "System (CRM automation)", systemTool: "Salesforce CRM", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: false, isAutomationCandidate: false, sortOrder: 3 },
      { stepName: "API-driven data sync to core banking", description: "Completed and validated application data is automatically synced to Finacle via API. No manual re-entry required. Validation rules prevent erroneous data submission.", ownerRole: "System (Integration Layer)", systemTool: "Finacle API, Integration Middleware", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 4 },
      { stepName: "Automated KYC submission and monitoring", description: "SmartSearch KYC is triggered automatically upon successful data sync. Webhook receives result within minutes. SLA breach alert fires at 24h if no result received.", ownerRole: "System (SmartSearch API)", systemTool: "SmartSearch KYC API, Integration Middleware", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 5 },
      { stepName: "Structured KYC review workflow", description: "All KYC results — pass, fail, and enhanced due diligence — are handled via a structured Salesforce workflow with clear SLAs, audit trail, and escalation rules.", ownerRole: "KYC Analyst", systemTool: "Salesforce CRM, SmartSearch KYC", stepClass: "manual", stepType: "decision", bpmnElementType: "exclusiveGateway", swimlane: "Compliance", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 6 },
      { stepName: "Digital compliance sign-off with audit trail", description: "Compliance Manager reviews and approves via structured Salesforce task. Full audit trail captured. Batch review dashboard replaces individual email chains.", ownerRole: "Compliance Manager", systemTool: "Salesforce CRM", stepClass: "manual", stepType: "task", swimlane: "Compliance", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 7 },
      { stepName: "Auto-provisioned account creation", description: "Upon compliance sign-off, Finacle account creation is triggered automatically via API. Account number is generated and returned to CRM within seconds.", ownerRole: "System (Finacle API)", systemTool: "Finacle Core Banking API", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 8 },
      { stepName: "Personalised welcome and digital activation", description: "Automated personalised welcome email with account details and guided online banking setup sent immediately. Follow-up SMS confirmation. NPS survey triggered at Day 5.", ownerRole: "System (CRM + Comms)", systemTool: "Salesforce CRM, Email Platform, SMS Gateway", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 9 },
    ];
    for (const step of tobeSteps) {
      await db.insert(processStepsTable).values({
        engagementId: eng.id, layer: "tobe", aiGenerated: true,
        evidenceSource: "design_workshop", stepStatus: "confirmed", evidenceStatus: "confirmed", ...step,
      } as any);
    }
    console.log(`    ✓ ${tobeSteps.length} TO-BE steps created`);
  } else { console.log(`    → ${existingTobe.length} TO-BE steps already exist`); }

  console.log("  [5c] AS-IS snapshot...");
  const [existingSnapshot] = await db.select().from(asisSnapshotTable)
    .where(eq(asisSnapshotTable.engagementId, eng.id));
  if (!existingSnapshot) {
    await db.insert(asisSnapshotTable).values({
      engagementId: eng.id,
      executiveSummary: "Thornfield Financial Services' current account onboarding is a 10-step, largely manual workflow spanning four roles and two core systems. The process is characterised by a high rate of incomplete applications, manual data re-entry, and an unmanaged compliance approval queue — generating an average cycle time of 5–8 working days against an achievable benchmark of 1–2 days. Four bottlenecks and a systematic rework loop have been identified, all candidates for elimination through targeted automation.",
      executiveSteps: [
        { stage: "Enquiry", label: "Client enquiry received and application pack dispatched", notes: "Manual, advisor-led" },
        { stage: "Application", label: "Completed application received — frequently incomplete", notes: "Primary bottleneck" },
        { stage: "Data Entry", label: "Manual re-keying into Finacle Core Banking", notes: "No straight-through processing" },
        { stage: "KYC", label: "KYC check submitted and result reviewed", notes: "System-assisted but manually triggered" },
        { stage: "Compliance", label: "Compliance manager sign-off", notes: "Approval queue causes delays" },
        { stage: "Activation", label: "Account created and welcome pack sent", notes: null },
      ],
      processCharacteristics: {
        cycleTime: "5-8 working days",
        handoffs: "3 team handoffs (Client Services → KYC → Compliance → Operations)",
        touchpoints: "10 active touchpoints across 4 roles",
        automationLevel: "Low — 90% manual",
      },
      keyDysfunctions: [
        { label: "No straight-through processing for data entry", severity: "critical", description: "All application data is manually re-keyed into Finacle Core Banking, creating a high-error, high-effort bottleneck that could be eliminated with API integration." },
        { label: "Incomplete applications cause systematic rework", severity: "high", description: "Missing documents trigger a chase loop affecting approximately 60% of cases, adding 1–2 days to cycle time with no automated detection or prevention." },
        { label: "Compliance sign-off queue is unmanaged", severity: "high", description: "The compliance manager approval step has no SLA or escalation path, creating unpredictable delays at a critical gate." },
        { label: "KYC process is manually initiated", severity: "medium", description: "KYC submission requires manual intervention despite being a deterministic, rule-based step suitable for automation." },
      ],
      operationalSteps: [
        { id: 1, stepName: "Receive client enquiry", ownerRole: "Client Services Advisor", systemTool: "Salesforce CRM", isBottleneck: false, isRework: false },
        { id: 2, stepName: "Send application pack", ownerRole: "Client Services Advisor", systemTool: "Outlook, DocuSign", isBottleneck: false, isRework: false },
        { id: 3, stepName: "Receive completed application", ownerRole: "Client Services Advisor", systemTool: "Shared Drive", isBottleneck: true, isRework: false },
        { id: 4, stepName: "Chase missing documents", ownerRole: "Client Services Advisor", systemTool: "Outlook", isBottleneck: false, isRework: true },
        { id: 5, stepName: "Data entry to core banking", ownerRole: "Client Services Advisor", systemTool: "Finacle Core Banking", isBottleneck: true, isRework: false },
        { id: 6, stepName: "Submit KYC check", ownerRole: "KYC Analyst", systemTool: "SmartSearch KYC", isBottleneck: true, isRework: false },
        { id: 7, stepName: "Review KYC result", ownerRole: "KYC Analyst", systemTool: "SmartSearch KYC", isBottleneck: false, isRework: false },
        { id: 8, stepName: "Compliance manager sign-off", ownerRole: "Compliance Manager", systemTool: "Outlook", isBottleneck: true, isRework: false },
        { id: 9, stepName: "Create account in core banking", ownerRole: "Operations Analyst", systemTool: "Finacle Core Banking", isBottleneck: false, isRework: false },
        { id: 10, stepName: "Send welcome pack and activate", ownerRole: "Client Services Advisor", systemTool: "Finacle Core Banking", isBottleneck: false, isRework: false },
      ],
      swimlaneOrder: ["Client Services Advisor", "KYC Analyst", "Compliance Manager", "Operations Analyst"],
      evidenceMatrix: [
        { stepId: 1, label: "Receive client enquiry", observedVsInferred: "observed", confidence: "high", sourceCount: 1 },
        { stepId: 2, label: "Send application pack", observedVsInferred: "observed", confidence: "high", sourceCount: 1 },
        { stepId: 3, label: "Receive completed application", observedVsInferred: "observed", confidence: "high", sourceCount: 1, isBottleneck: true },
        { stepId: 4, label: "Chase missing documents", observedVsInferred: "observed", confidence: "high", sourceCount: 1, isRework: true },
        { stepId: 5, label: "Data entry to core banking", observedVsInferred: "observed", confidence: "high", sourceCount: 1, isBottleneck: true },
        { stepId: 6, label: "Submit KYC check", observedVsInferred: "observed", confidence: "high", sourceCount: 1, isBottleneck: true },
        { stepId: 7, label: "Review KYC result", observedVsInferred: "observed", confidence: "high", sourceCount: 1 },
        { stepId: 8, label: "Compliance manager sign-off", observedVsInferred: "observed", confidence: "high", sourceCount: 1, isBottleneck: true },
        { stepId: 9, label: "Create account in core banking", observedVsInferred: "observed", confidence: "high", sourceCount: 1 },
        { stepId: 10, label: "Send welcome pack and activate", observedVsInferred: "observed", confidence: "high", sourceCount: 1 },
      ],
      evidenceSummary: "10 of 10 steps have direct evidence from primary sources via consultant interview and process walkthrough. 100% of the process is evidenced.",
      diagnosticHighlights: [
        { type: "bottleneck_cluster", label: "4 Bottlenecks Identified", description: "Steps causing delays: Receive completed application, Data entry to core banking, Submit KYC check, Compliance manager sign-off.", severity: "high" },
        { type: "rework_loop", label: "1 Rework Loop", description: "Chase missing documents recycles approximately 60% of cases, adding 1–2 days to cycle time.", severity: "medium" },
      ],
      variantSummary: "Two process variants identified: the main path (clean applications, ~40% of cases) and a rework path (incomplete applications requiring document chase, ~60% of cases).",
      totalSteps: 10, manualSteps: 9, automatedSteps: 1, decisionPoints: 0,
      handoffCount: 3, bottleneckCount: 4, reworkLoopCount: 1,
      estimatedCycleTimeMinutes: 6660, estimatedWaitTimeMinutes: 6300,
      isDraft: false,
    } as any);
    console.log("    ✓ AS-IS snapshot created");
  } else { console.log("    → AS-IS snapshot already exists"); }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 3 — DIAGNOSE
  // ═══════════════════════════════════════════════════════════════════════════
  console.log("\n  ── Phase 3: Diagnose ──");
  console.log("  [6/14] Analysis results...");
  const [existingAR] = await db.select().from(analysisResultsTable)
    .where(eq(analysisResultsTable.engagementId, eng.id));
  if (!existingAR) {
    await db.insert(analysisResultsTable).values({
      engagementId: eng.id,
      inefficiencyScore: 68,
      whatWeFoundSummary: "Your onboarding process is taking 7.4 working days on average — significantly above the 5-day industry benchmark, and clients feel it. 38% of applications arrive with missing documents, and only 61% pass KYC on the first attempt. The core issue isn't your team's effort — it's the gaps between your systems. Data is being re-entered manually three times, your KYC provider isn't sending results automatically, and compliance sign-off flows through a single inbox with no backup. The encouraging news: three of the four root causes can be fixed through integration and better tooling, without touching Finacle. The biggest single win — connecting SmartSearch via webhook — could cut KYC delays from 3.2 days to under 4 hours and is achievable within weeks.",
      inefficiencyExplanation: "The onboarding process scores 68/100 on the Actimise Inefficiency Index. The primary drivers are duplicate data entry across three systems (Salesforce, DocuSign, Finacle), a 38% document incompleteness rate generating significant rework, and a sequential compliance review process that creates bottlenecks at the KYC and sign-off stages. The process contains 4 identified bottleneck steps and 2 rework loops.",
      keyObservations: "1. Manual data re-entry between Salesforce, DocuSign, and Finacle accounts for an estimated 35% of total cycle time and is the single largest source of errors.\n2. The document completeness problem is upstream — clients are not given clear, system-enforced guidance on what is required before submission.\n3. KYC first-pass rate of 61% suggests a data quality problem at point of submission rather than a compliance process problem.\n4. Compliance sign-off is serialised through a single manager with no backup process, creating a systemic bottleneck.\n5. The welcome communication process does not leverage existing CRM data for personalisation, contributing to a poor post-onboarding client experience.",
      automationOpportunities: "1. CRM-to-Finacle API integration — eliminates manual data entry (HIGH impact, MEDIUM effort)\n2. Automated document completeness check with real-time client feedback portal — removes 38% rework (HIGH impact, HIGH effort)\n3. SmartSearch KYC webhook integration — eliminates manual polling and enables near-real-time KYC results (HIGH impact, LOW effort)\n4. Automated chase workflow in CRM — removes manual advisor follow-up emails (MEDIUM impact, LOW effort)\n5. Auto-provisioning of accounts on compliance sign-off — removes manual trigger step (MEDIUM impact, LOW effort)",
      businessCaseEstimate: "Conservative estimate: £180k–£220k annual benefit from reduced FTE time (based on 847 onboardings p.a., eliminating ~45 min manual work per case at average £28/hr loaded cost). Additional £40k–£60k p.a. from reduced drop-off rate (projected recovery of ~150 additional completions, average revenue £280/customer p.a.). Total estimated benefit: £220k–£280k p.a. against one-time implementation cost of £280k–£350k. Payback period: 14–18 months.",
      benchmarkComparison: "UK retail banking best practice benchmark: 3–4 day onboarding time, <15% document drop-off rate, >85% KYC first-pass rate. Thornfield currently underperforms on all three measures. Digital-native challengers (Monzo, Starling) achieve same-day or next-day onboarding — whilst not directly comparable, this creates competitive pressure.",
      totalCycleTimeMinutes: 10656,
      totalHandleTimeMinutes: 4320,
      totalWaitTimeMinutes: 6336,
      valueAddRatio: 0.41,
      manualStepRatio: 0.70,
      bottleneckCount: 4,
      reworkCount: 2,
      isDraft: false,
    } as any);
    console.log("    ✓ Analysis results created");
  } else {
    await db.update(analysisResultsTable)
      .set({ whatWeFoundSummary: "Your onboarding process is taking 7.4 working days on average — significantly above the 5-day industry benchmark, and clients feel it. 38% of applications arrive with missing documents, and only 61% pass KYC on the first attempt. The core issue isn't your team's effort — it's the gaps between your systems. Data is being re-entered manually three times, your KYC provider isn't sending results automatically, and compliance sign-off flows through a single inbox with no backup. The encouraging news: three of the four root causes can be fixed through integration and better tooling, without touching Finacle. The biggest single win — connecting SmartSearch via webhook — could cut KYC delays from 3.2 days to under 4 hours and is achievable within weeks." } as any)
      .where(eq(analysisResultsTable.engagementId, eng.id));
    console.log("    → Already exists (updated whatWeFoundSummary)");
  }

  console.log("  [6b] Root causes...");
  const existingRC = await db.select().from(rootCausesTable)
    .where(eq(rootCausesTable.engagementId, eng.id));
  if (existingRC.length === 0) {
    const rootCauses = [
      {
        title: "Fragmented system landscape with no integration layer",
        description: "Salesforce CRM, DocuSign, and Finacle Core Banking operate as isolated silos. Client data entered in one system is not propagated automatically — requiring manual re-entry at each stage.",
        category: "system_integration",
        severity: "critical",
        confidenceLevel: "proven",
        whyChain: "Why does data entry take 25 min? → Because data is re-keyed manually into Finacle. Why? → Because there is no API integration between CRM and Finacle. Why? → Because the integration was not scoped in the original Finacle implementation (2018). Why? → Because the procurement decision prioritised cost over integration capability.",
        impactedKpi: "End-to-end cycle time, Data entry error rate",
        opportunitySize: "High — eliminating manual re-entry estimated to save 25 min per case, reduce error rate from 18% to <3%, and remove the Operations bottleneck entirely.",
        symptomDescription: "Advisors spend an average of 25 minutes per application manually re-typing client data from completed application forms into Finacle. 18% of entries contain errors requiring correction.",
        linkedStepNames: "Data entry to core banking",
        rootCauseCategory: "poor_system_integration",
        expectedKpiEffect: "Reduce cycle time by 1.5–2 days; reduce data entry error rate from 18% to <3%",
        sortOrder: 0,
      },
      {
        title: "Upstream document collection failure — no structured client guidance",
        description: "The application pack does not enforce document completeness before submission. Clients receive a static PDF checklist with no real-time validation, leading to 38% of applications arriving with missing documents.",
        category: "process_design",
        severity: "high",
        confidenceLevel: "proven",
        whyChain: "Why do 38% of applications arrive incomplete? → Because clients are not given system-enforced guidance on required documents before submission. Why? → Because the application pack is a static PDF. Why? → Because the digital portal investment was deprioritised in 2021.",
        impactedKpi: "Document drop-off rate, End-to-end cycle time",
        opportunitySize: "High — a digital document portal with real-time completeness checking estimated to reduce drop-off from 38% to <15%, recovering approximately 200 lost applications per year.",
        symptomDescription: "Client Services advisors spend significant time chasing missing documents, maintaining manual tracking spreadsheets, and eventually abandoning applications with no automated notification process.",
        linkedStepNames: "Receive completed application, Chase missing documents",
        rootCauseCategory: "upstream_data_quality",
        expectedKpiEffect: "Reduce document drop-off from 38% to <15%; reduce cycle time by 0.5–1 day",
        sortOrder: 1,
      },
      {
        title: "KYC process lacks structured escalation workflow and SLA monitoring",
        description: "The KYC review and escalation process is managed entirely through email and manual polling. There is no structured workflow for handling KYC failures, enhanced due diligence, or SLA breach escalation.",
        category: "governance",
        severity: "high",
        confidenceLevel: "proven",
        whyChain: "Why does KYC take an average of 3.2 days? → Because analysts manually poll SmartSearch for results. Why? → Because there is no webhook/callback integration. Also: Why is the 39% escalation rate so high? → Because data quality at KYC submission is poor (18% error rate in Finacle data).",
        impactedKpi: "KYC first-pass rate, End-to-end cycle time",
        opportunitySize: "Medium-High — SmartSearch webhook integration is low-effort with high impact, reducing KYC wait time from 3.2 days to hours. Improved data quality at submission will also reduce escalation rate.",
        symptomDescription: "KYC Analysts manually check SmartSearch portal every 2–4 hours for results. 39% of cases are flagged for enhanced due diligence, adding an average of 4 additional days. No structured escalation workflow means cases are tracked via email threads.",
        linkedStepNames: "Submit KYC check, Review KYC result",
        rootCauseCategory: "poor_system_integration",
        expectedKpiEffect: "Increase KYC first-pass rate from 61% to >80%; reduce KYC stage duration from 3.2 days to <1 day",
        sortOrder: 2,
      },
      {
        title: "Compliance sign-off is single-threaded through one manager",
        description: "All compliance sign-offs route through the Compliance Manager as a single approver with no structured delegation, backup, or parallel review capability. Queue backlog creates a systemic bottleneck.",
        category: "ownership_governance",
        severity: "medium",
        confidenceLevel: "proven",
        whyChain: "Why does compliance sign-off create a bottleneck? → Because all approvals route to one person with no delegation mechanism. Why? → Because the approval process was designed before volume increased. Current volume is 3× higher than when the process was designed.",
        impactedKpi: "End-to-end cycle time, Compliance sign-off wait time",
        opportunitySize: "Medium — structured digital approval workflow with delegation rules and SLA monitoring estimated to reduce compliance sign-off wait time by 60–70%.",
        symptomDescription: "Compliance Manager regularly has 30+ applications pending sign-off. No backup approver. Applications can wait 1–2 days for sign-off during high-volume periods. Sign-off via email provides no audit trail.",
        linkedStepNames: "Compliance manager sign-off",
        rootCauseCategory: "ownership_ambiguity",
        expectedKpiEffect: "Reduce compliance sign-off stage from average 1.5 days to <4 hours",
        sortOrder: 3,
      },
    ];
    for (const rc of rootCauses) {
      await db.insert(rootCausesTable).values({ engagementId: eng.id, ...rc } as any);
    }
    console.log(`    ✓ ${rootCauses.length} root causes created`);
  } else { console.log(`    → ${existingRC.length} root causes already exist`); }

  // Fetch inserted root cause IDs for linkage (ordered by sortOrder)
  const insertedRCs = await db.select({ id: rootCausesTable.id, sortOrder: rootCausesTable.sortOrder })
    .from(rootCausesTable)
    .where(eq(rootCausesTable.engagementId, eng.id))
    .orderBy(rootCausesTable.sortOrder);
  // sortOrder 0=Fragmented systems, 1=Documents, 2=KYC, 3=Compliance
  const [rcIdFragmented, rcIdDocuments, rcIdKyc, rcIdCompliance] = insertedRCs.map(r => r.id);

  console.log("  [6c] Post-diagnostic proposal...");
  const [existingPDP] = await db.select().from(postDiagnosticProposalsTable)
    .where(eq(postDiagnosticProposalsTable.engagementId, eng.id));
  if (!existingPDP) {
    await db.insert(postDiagnosticProposalsTable).values({
      engagementId: eng.id,
      status: "sent",
      isDraft: false,
      markedSentAt: new Date("2024-12-20"),
      proposalContent: `# Proposal: Client Onboarding Improvement Programme
**Prepared for:** Thornfield Financial Services  
**Prepared by:** Actimise Process Intelligence  
**Date:** 20 December 2024

---

## What We Found

Your onboarding process is taking 7.4 working days on average — significantly above the 5-day industry benchmark. 38% of applications arrive with missing documents, and only 61% pass KYC on the first attempt. Four root causes have been confirmed:

1. **No integration between Salesforce, DocuSign, and Finacle** — data is re-entered manually at each stage, adding 25 minutes per application and driving an 18% error rate
2. **Document submission has no real-time completeness enforcement** — a static PDF checklist with no digital validation means 38% of applications arrive incomplete
3. **KYC results are polled manually** — analysts check SmartSearch every 2–4 hours; there is no webhook to receive results automatically
4. **Compliance sign-off is single-threaded** — all approvals route to one manager with no delegation or backup

## Our Recommended Approach: Practical

We recommend the **Practical — Sensible Redesign** approach: targeting the highest-impact changes using your existing systems where possible, with targeted technology investment where automation is clearly justified.

## Phased Delivery Plan

**Phase 1 — Quick Wins (Weeks 1–10, £45k)**
- SmartSearch KYC webhook integration (Weeks 1–4) — cuts KYC delays from 3.2 days to under 4 hours
- Automated document chase workflow in Salesforce (Weeks 3–6) — eliminates manual advisor chasing
- Digital compliance sign-off workflow (Weeks 5–10) — structured approval with audit trail

**Phase 2 — Structural Changes (Months 3–9, £240k)**
- MuleSoft CRM-to-Finacle API integration — eliminates manual data re-entry entirely
- Digital document collection portal — real-time completeness enforcement for clients

**Phase 3 — Optimisation (Month 8, £15k)**
- Personalised welcome automation and NPS survey trigger

## Investment and Return

| | |
|---|---|
| **Total Investment** | £353k (£285k implementation + £68k engagement) |
| **Projected Annual Benefit** | £220k–£280k p.a. |
| **Break-even** | Month 14–18 |
| **2-Year ROI** | +34% |

## Next Steps

1. Sign off programme approach and phased plan
2. Confirm budget allocation for Phase 1 quick wins
3. Schedule Phase 1 kick-off — target 6 January 2025`,
    } as any);
    console.log("    ✓ Post-diagnostic proposal created");
  } else { console.log("    → Already exists"); }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 4 — DESIGN
  // ═══════════════════════════════════════════════════════════════════════════
  console.log("\n  ── Phase 4: Design ──");
  console.log("  [7/14] Recommendations...");
  const existingRecs = await db.select().from(recommendationsTable)
    .where(eq(recommendationsTable.engagementId, eng.id));
  if (existingRecs.length === 0) {
    const recs = [
      { title: "Implement CRM-to-Finacle API Integration", linkedRootCauseId: rcIdFragmented, description: "Build a real-time API integration between Salesforce CRM and Finacle Core Banking to eliminate manual data re-entry. Client data validated in CRM is automatically provisioned in Finacle upon compliance sign-off.", priority: "high", effort: "high", impact: "high", category: "automation", expectedBenefit: "Eliminate 25 min of manual data entry per case; reduce data entry error rate from 18% to <3%; save ~315 FTE hours per year at current volume.", affectedSteps: "Data entry to core banking, Create account in core banking", implementationCategory: "requires_new_technology", changeManagementRisk: "medium", quickWinEligible: false, isDraft: false },
      { title: "Deploy a Digital Document Collection Portal", linkedRootCauseId: rcIdDocuments, description: "Replace the static PDF application pack with a guided digital portal that enforces document completeness in real-time. Integration with DocuSign for e-signature. Pre-fill known CRM data to minimise client effort.", priority: "high", effort: "high", impact: "high", category: "digitise", expectedBenefit: "Reduce document drop-off from 38% to <15%; recover ~200 additional completions per year; reduce advisor time spent chasing documents by ~70%.", affectedSteps: "Receive completed application, Chase missing documents, Send application pack", implementationCategory: "requires_new_technology", changeManagementRisk: "high", quickWinEligible: false, isDraft: false },
      { title: "Integrate SmartSearch KYC via Webhook API", linkedRootCauseId: rcIdKyc, description: "Replace manual SmartSearch polling with a server-side webhook integration. KYC results are automatically received and processed within minutes. Structured escalation workflow replaces email-based escalation.", priority: "high", effort: "low", impact: "high", category: "automation", expectedBenefit: "Reduce KYC stage duration from 3.2 days to <4 hours; eliminate manual polling (save 0.5 hr/analyst/day); enable structured audit trail for FCA compliance.", affectedSteps: "Submit KYC check, Review KYC result", implementationCategory: "requires_system_config", changeManagementRisk: "low", quickWinEligible: true, isDraft: false },
      { title: "Digitalise Compliance Sign-Off with Structured Workflow", linkedRootCauseId: rcIdCompliance, description: "Implement a Salesforce-based compliance approval workflow with delegation rules, SLA monitoring, and automated escalation. Replaces email-based sign-off. Includes batch review dashboard for Compliance Manager.", priority: "medium", effort: "medium", impact: "medium", category: "governance", expectedBenefit: "Reduce compliance sign-off stage from avg 1.5 days to <4 hours; full audit trail for FCA; 60% reduction in compliance manager queue backlog.", affectedSteps: "Compliance manager sign-off", implementationCategory: "requires_system_config", changeManagementRisk: "medium", quickWinEligible: true, isDraft: false },
      { title: "Automate Document Chase and Status Communications", linkedRootCauseId: rcIdDocuments, description: "Implement automated CRM-driven chase workflow that sends personalised reminders at 24h, 48h, and 72h intervals. Client receives real-time status updates throughout onboarding. Automated NPS survey at Day 5.", priority: "medium", effort: "low", impact: "medium", category: "automation", expectedBenefit: "Eliminate manual chase process (save ~2 hrs/advisor/week); reduce drop-off rate; improve NPS from 32 to ≥50 through proactive communication.", affectedSteps: "Chase missing documents, Send welcome pack and activate", implementationCategory: "requires_system_config", changeManagementRisk: "low", quickWinEligible: true, isDraft: false },
    ];
    for (const r of recs) {
      await db.insert(recommendationsTable).values({ engagementId: eng.id, ...r } as any);
    }
    console.log(`    ✓ ${recs.length} recommendations created`);
  } else { console.log(`    → ${existingRecs.length} recommendations already exist (run with --force to update)`); }

  console.log("  [7b] Tech recommendations...");
  const existingTech = await db.select().from(techRecommendationsTable)
    .where(eq(techRecommendationsTable.engagementId, eng.id));
  if (existingTech.length === 0) {
    const tech = [
      { productName: "MuleSoft Anypoint Platform", problemSolved: "API integration between Salesforce, Finacle, SmartSearch, and DocuSign. Provides pre-built Finacle and Salesforce connectors, reducing custom development time by 40–60%.", implementationComplexity: "high", priceTier: "enterprise", integrationConsiderations: "Requires Finacle API licencing. MuleSoft has a pre-built Finacle connector but configuration will require specialist resource (2–3 months). Existing Salesforce integration may need refactoring.", alternatives: "Boomi (lower cost, less Salesforce-native); Azure Integration Services (preferred if Azure-first strategy); Custom middleware (higher long-term maintenance risk)", businessRelevance: "Directly addresses the single largest inefficiency driver — fragmented system landscape. Estimated ROI payback within 16 months.", procurementComplexity: "complex", regulatoryNote: "Finacle API licencing requires a separate commercial agreement with Infosys. MuleSoft processes personal banking data — a Data Processing Agreement (DPA) under UK GDPR Article 28 is required before any client data flows through the integration. If MuleSoft is deployed in a public cloud environment, this constitutes a material outsourcing arrangement and must be notified to the FCA in advance under SS2/21 requirements. Compliance and Legal review recommended before procurement.", isDraft: false },
      { productName: "Encompass for SmartSearch Integration", problemSolved: "Automated KYC submission and real-time result webhook integration with SmartSearch. Includes structured escalation workflow and compliance audit trail reporting.", implementationComplexity: "low", priceTier: "mid", integrationConsiderations: "SmartSearch already in use — Encompass has native integration. FCA compliance reporting built-in. GDPR-compliant data handling certified.", alternatives: "Direct SmartSearch API webhook (lower cost but requires internal development); ComplyAdvantage (broader AML coverage but higher switching cost)", businessRelevance: "Addresses KYC bottleneck directly. Quick-win opportunity — can be deployed in 4–8 weeks. Immediate reduction in KYC stage duration.", procurementComplexity: "standard", regulatoryNote: "Encompass is FCA-compliant and holds ISO 27001 certification. A Data Processing Agreement is required as Encompass handles client PII during KYC processing. Because Thornfield already holds a SmartSearch contract, Encompass deployment extends the existing relationship — no new material outsourcing notification to FCA is required. Standard vendor due diligence and DPA signature sufficient.", isDraft: false },
    ];
    for (const t of tech) {
      await db.insert(techRecommendationsTable).values({ engagementId: eng.id, ...t } as any);
    }
    console.log(`    ✓ ${tech.length} tech recommendations created`);
  } else { console.log(`    → ${existingTech.length} already exist (run with --force to update)`); }

  console.log("  [7c] Change impacts...");
  const existingCI = await db.select().from(changeImpactsTable)
    .where(eq(changeImpactsTable.engagementId, eng.id));
  if (existingCI.length === 0) {
    const impacts = [
      { area: "Client Services Team", description: "Advisor role shifts from data entry and manual chasing to exception management and relationship support. Estimated 60–70% reduction in low-value administrative tasks. Role re-training required.", impactLevel: "high", affectedRoles: "Client Services Advisors (approx. 24 FTE)", mitigationActions: "Structured role re-design workshop (Month 2). New job descriptions and KPIs. Positive framing: advisors freed to focus on complex cases and client relationships." },
      { area: "Compliance Team", description: "KYC Analyst role changes from manual polling and email management to structured exception review and quality assurance. Compliance Manager gains real-time dashboard visibility.", impactLevel: "medium", affectedRoles: "KYC Analysts (6 FTE), Compliance Manager", mitigationActions: "Compliance sign-off workflow training (Month 3). Delegation policy update required. James Hargreaves engagement critical — involve in workflow design from Month 1." },
      { area: "IT Department", description: "Significant new integration and portal development workload. Finacle API configuration required specialist resource not currently available internally. Change freeze in Q4 must be accommodated.", impactLevel: "high", affectedRoles: "IT Project Manager, 2–3 developers", mitigationActions: "Engage David Chen in Month 1 to plan around Q4 freeze. Consider external SI resource for MuleSoft implementation. Phase 1 (KYC webhook) can proceed before freeze." },
    ];
    for (const ci of impacts) {
      await db.insert(changeImpactsTable).values({ engagementId: eng.id, ...ci } as any);
    }
    console.log(`    ✓ ${impacts.length} change impacts created`);
  } else { console.log(`    → ${existingCI.length} already exist`); }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 5 — PLAN
  // ═══════════════════════════════════════════════════════════════════════════
  console.log("\n  ── Phase 5: Plan ──");
  console.log("  [8/14] Roadmap items...");
  const existingRM = await db.select().from(roadmapItemsTable)
    .where(eq(roadmapItemsTable.engagementId, eng.id));
  if (existingRM.length === 0) {
    const roadmapItems = [
      { description: "SmartSearch KYC webhook integration", phase: "quick_wins", owner: "IT / David Chen", timeline: "Weeks 1–4", impactLevel: "high", effortLevel: "low", status: "completed", sortOrder: 0 },
      { description: "Automated CRM document chase workflow", phase: "quick_wins", owner: "IT / Salesforce Admin", timeline: "Weeks 3–6", impactLevel: "medium", effortLevel: "low", status: "completed", sortOrder: 1 },
      { description: "Digital compliance sign-off workflow (Salesforce)", phase: "quick_wins", owner: "IT / Compliance", timeline: "Weeks 5–10", impactLevel: "medium", effortLevel: "medium", status: "in_progress", sortOrder: 2 },
      { description: "MuleSoft CRM-to-Finacle API integration", phase: "structural_changes", owner: "IT / MuleSoft SI Partner", timeline: "Months 3–7", impactLevel: "high", effortLevel: "high", status: "planned", sortOrder: 3 },
      { description: "Digital document collection portal", phase: "structural_changes", owner: "IT / Product", timeline: "Months 4–9", impactLevel: "high", effortLevel: "high", status: "planned", sortOrder: 4 },
      { description: "Personalised welcome automation and NPS trigger", phase: "optimisation", owner: "Client Services / CRM Team", timeline: "Month 8", impactLevel: "medium", effortLevel: "low", status: "planned", sortOrder: 5 },
    ];
    for (const item of roadmapItems) {
      await db.insert(roadmapItemsTable).values({ engagementId: eng.id, ...item } as any);
    }
    console.log(`    ✓ ${roadmapItems.length} roadmap items created`);
  } else { console.log(`    → ${existingRM.length} already exist`); }

  console.log("  [8b] Risks...");
  const existingRisks = await db.select().from(risksTable)
    .where(eq(risksTable.engagementId, eng.id));
  if (existingRisks.length === 0) {
    const risks = [
      { title: "IT Q4 change freeze delays CRM-Finacle integration", description: "The IT department has a mandated change freeze from October–December 2024. If the MuleSoft integration is not contracted and designed by end of September, it will be delayed to January 2025, pushing overall programme completion from Month 7 to Month 10.", category: "delivery", likelihood: 3, impact: 4, riskScore: 12, mitigationAction: "Accelerate MuleSoft vendor selection to Month 1. Engage David Chen to determine if integration design work (non-production) can proceed during freeze. Finalise SI contract by end of Month 2.", owner: "Sarah Thompson", status: "open" },
      { title: "Compliance Manager (James Hargreaves) blocks KYC workflow changes", description: "James Hargreaves has expressed scepticism about changes to the KYC and compliance sign-off process. Without his sign-off, the compliance workflow redesign cannot be implemented.", category: "stakeholder", likelihood: 2, impact: 5, riskScore: 10, mitigationAction: "Share compliance workflow design (including enhanced audit trail and FCA reporting improvements) with James in Month 1. Arrange dedicated FCA compliance session to demonstrate how changes strengthen — not weaken — regulatory compliance.", owner: "Sarah Thompson / Actimise", status: "open" },
      { title: "Finacle API licencing constraints", description: "Finacle Core Banking may not support the required API endpoints under the current licencing agreement. Additional licencing costs could increase the implementation budget by £40k–£80k.", category: "technical", likelihood: 2, impact: 3, riskScore: 6, mitigationAction: "IT to confirm Finacle API licencing terms with vendor by end of Month 1. Identify which API endpoints are required and whether custom development is needed. Budget contingency of £80k recommended.", owner: "David Chen", status: "open" },
    ];
    for (const r of risks) {
      await db.insert(risksTable).values({ engagementId: eng.id, ...r } as any);
    }
    console.log(`    ✓ ${risks.length} risks created`);
  } else { console.log(`    → ${existingRisks.length} already exist`); }

  console.log("  [8c] Decisions...");
  const existingDec = await db.select().from(decisionsTable)
    .where(eq(decisionsTable.engagementId, eng.id));
  if (existingDec.length === 0) {
    const decisions = [
      { decision: "MuleSoft selected as the integration platform over Azure Integration Services and Boomi", rationale: "MuleSoft provides pre-built Finacle and Salesforce connectors, reducing implementation risk and timeline. Despite higher licence cost, the reduction in custom development time (estimated 3 months vs 6 months for custom) justifies the premium. Azure Integration Services was ruled out as Thornfield is not an Azure-first organisation.", alternativesConsidered: "Azure Integration Services (rejected — not Azure-first org); Boomi (rejected — less Salesforce-native, limited Finacle connector maturity); Custom middleware (rejected — high long-term maintenance risk)", decisionMaker: "Sarah Thompson (sponsor) / David Chen (IT)", relatedPhase: 5 },
      { decision: "Phase implementation in two tracks: Quick Wins (Weeks 1–10) and Structural Changes (Months 3–9)", rationale: "Sequencing the implementation to deliver quick wins first (KYC webhook, automated chase) provides visible early value, builds stakeholder confidence, and generates momentum before the higher-effort structural changes (portal, API integration). Quick wins are estimated to reduce cycle time by 1.5–2 days within the first quarter.", alternativesConsidered: "Big-bang implementation (rejected — too risky for Compliance); Structural changes first (rejected — too long to see value, stakeholder fatigue risk)", decisionMaker: "Sarah Thompson / James Hargreaves / David Chen", relatedPhase: 5 },
    ];
    for (const d of decisions) {
      await db.insert(decisionsTable).values({ engagementId: eng.id, ...d } as any);
    }
    console.log(`    ✓ ${decisions.length} decisions created`);
  } else { console.log(`    → ${existingDec.length} already exist`); }

  console.log("  [8d] Success metrics...");
  const existingSM = await db.select().from(successMetricsTable)
    .where(eq(successMetricsTable.engagementId, eng.id));
  if (existingSM.length === 0) {
    const metrics = [
      { metricName: "End-to-end onboarding time", currentValue: "7.4", targetValue: "≤5", unit: "working days", deadline: "Month 9 (post go-live)" },
      { metricName: "Document drop-off rate", currentValue: "38%", targetValue: "<15%", unit: "%", deadline: "Month 6 (portal go-live)" },
      { metricName: "KYC first-pass rate", currentValue: "61%", targetValue: ">80%", unit: "%", deadline: "Month 3 (post KYC webhook)" },
      { metricName: "Client NPS (onboarding)", currentValue: "32", targetValue: "≥50", unit: "NPS", deadline: "Month 12 (sustained)" },
      { metricName: "Data entry error rate", currentValue: "18%", targetValue: "<3%", unit: "%", deadline: "Month 8 (post CRM-Finacle integration)" },
    ];
    for (const m of metrics) {
      await db.insert(successMetricsTable).values({ engagementId: eng.id, ...m } as any);
    }
    console.log(`    ✓ ${metrics.length} success metrics created`);
  } else { console.log(`    → ${existingSM.length} already exist`); }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 6 — ENABLE
  // ═══════════════════════════════════════════════════════════════════════════
  console.log("\n  ── Phase 6: Enable ──");
  console.log("  [9/14] SOP entries...");
  const existingSOP = await db.select().from(sopEntriesTable)
    .where(eq(sopEntriesTable.engagementId, eng.id));
  if (existingSOP.length === 0) {
    const sops = [
      {
        stepName: "Digital Document Collection Portal — Advisor Guidance",
        purpose: "Define the standard process for guiding clients through the digital document submission portal, handling exceptions, and managing incomplete submissions.",
        scope: "All new retail client onboarding applications submitted via the digital portal. Excludes branch walk-in applications (separate SOP: Onboarding-Branch-001).",
        rolesAndResponsibilities: "Client Services Advisor: Primary contact for client portal queries. IT Support: Technical escalation for portal access issues. Client: Responsible for completing submission within 7 days of invitation.",
        trigger: "CRM sends automated portal invitation email upon lead creation. Advisor monitors CRM dashboard for portal completion status.",
        requiredInputs: "Client email address (verified). CRM lead record. Required document checklist (system-generated based on product type).",
        procedure: "1. Verify client receives portal invitation (check CRM activity log — auto-sent within 5 min of lead creation).\n2. If client reports not receiving invitation: re-send via CRM 'Resend Portal Invite' button. Check spam folder guidance.\n3. Monitor portal completion dashboard. At 24h/48h/72h: automated chase emails sent by system — no manual action required.\n4. If client submits with exceptions (e.g., ID document quality issue): review exception in CRM — portal flags document quality issues automatically. Advise client to resubmit via portal upload.\n5. At 7 days without completion: CRM triggers abandonment workflow. Advisor receives task to confirm or override.",
        decisionRules: "Portal auto-rejects documents below quality threshold (file size <100KB or resolution <200dpi). ID documents must not be expired. Utility bills must be dated within 90 days.",
        qualityChecks: "CRM dashboard review daily for stalled applications. Escalate to Team Leader any application with >2 document resubmissions.",
        exceptionHandling: "Client unable to use portal (e.g., digital exclusion): escalate to Branch Manager for in-branch document collection process.",
        escalationPath: "Tier 1: Client Services Team Leader → Tier 2: Head of Client Operations (Sarah Thompson)",
        isDraft: false,
      },
      {
        stepName: "KYC Result Processing — Structured Escalation Workflow",
        purpose: "Define the standard process for reviewing KYC results received via webhook, handling escalations, and managing enhanced due diligence cases within the Salesforce compliance workflow.",
        scope: "All KYC results received from SmartSearch KYC system via webhook integration. Covers Pass, Fail (standard), Fail (PEP/Sanctions), and Enhanced Due Diligence (EDD) outcomes.",
        rolesAndResponsibilities: "KYC Analyst: Primary reviewer of all KYC results. Tier 2 KYC Analyst: EDD case handler. Compliance Manager: Final sign-off authority on EDD cases. IT: Webhook monitoring and SLA breach alerts.",
        trigger: "SmartSearch KYC webhook delivers result to Salesforce. CRM creates KYC Review task for assigned analyst within 5 minutes of result receipt.",
        requiredInputs: "SmartSearch KYC result (Pass/Fail/EDD). Client application record in Salesforce. Original ID documents submitted via portal.",
        procedure: "1. Review KYC task in Salesforce compliance dashboard (result auto-populated from webhook).\n2. PASS: Update application status to 'KYC Cleared'. CRM auto-routes to Compliance Manager approval queue.\n3. STANDARD FAIL (e.g., address discrepancy): Request client resubmission via portal. Log reason in CRM. SLA: resolve within 2 working days.\n4. PEP/SANCTIONS FLAG: Immediately escalate to Compliance Manager via Salesforce EDD workflow. Do not proceed without manager authorisation.\n5. EDD REQUIRED: Assign EDD task to Tier 2 Analyst. Set SLA target: 5 working days. Notify client of extended timeline via CRM template.",
        decisionRules: "SLA: Standard KYC review must be completed within 4 hours of result receipt. EDD cases: 5 working days. Compliance Manager must be notified within 1 hour of any PEP/Sanctions flag.",
        qualityChecks: "Daily: Review KYC dashboard for SLA breaches. Weekly: Compliance Manager reviews EDD case queue with Tier 2 Analyst.",
        exceptionHandling: "SmartSearch webhook failure: IT alerts Compliance team. Analyst manually checks SmartSearch portal. Escalate to IT for resolution within 4 hours.",
        escalationPath: "Analyst → Tier 2 KYC Analyst → Compliance Manager (James Hargreaves) → Head of Client Operations",
        isDraft: false,
      },
    ];
    for (const sop of sops) {
      await db.insert(sopEntriesTable).values({ engagementId: eng.id, ...sop } as any);
    }
    console.log(`    ✓ ${sops.length} SOP entries created`);
  } else { console.log(`    → ${existingSOP.length} already exist`); }

  console.log("  [9b] Governance model...");
  const [existingGov] = await db.select().from(governanceModelTable)
    .where(eq(governanceModelTable.engagementId, eng.id));
  if (!existingGov) {
    await db.insert(governanceModelTable).values({
      engagementId: eng.id,
      processOwner: "Head of Client Operations — Sarah Thompson",
      reviewCadence: "Monthly KPI review (first Monday of each month). Quarterly deep-dive with Compliance Manager and IT Project Manager. Annual SOP review.",
      kpis: "1. End-to-end onboarding time (target: ≤5 days)\n2. Document completeness rate (target: >85%)\n3. KYC first-pass rate (target: >80%)\n4. Client NPS (target: ≥50)\n5. Data entry error rate (target: <3%)\n6. Compliance sign-off SLA adherence (target: >95% within 4 hours)",
      governanceStructure: "**Process Owner:** Sarah Thompson (Head of Client Operations)\n\n**KPI Reporting:** CRM Dashboard — automated monthly report generated on 1st of each month\n\n**Compliance Oversight:** James Hargreaves (Compliance Manager) — quarterly review\n\n**Technology:** David Chen (IT PM) — quarterly systems review and SLA monitoring",
      escalationRoutes: "Operational issues → Client Services Team Leader → Head of Client Operations. Compliance issues → KYC Analyst → Compliance Manager. Technology issues → IT Helpdesk → IT Project Manager → Head of Client Operations.",
      day30Checkpoints: "1. KYC webhook live and processing 100% of results.\n2. Automated chase workflow active — verify chase email delivery rates >98%.\n3. Advisor training completion rate >90%.\n4. KYC first-pass rate tracking against 80% target (may still be below target at Day 30).\n5. First compliance sign-off SLA report reviewed by Compliance Manager.",
      day60Checkpoints: "1. KYC first-pass rate at or above 75% (on trajectory to 80% target).\n2. Digital compliance sign-off workflow adoption >95%.\n3. Document portal live and processing first applications.\n4. MuleSoft integration design signed off by IT.\n5. Client NPS survey deployed — first results reviewed.",
      day90Checkpoints: "1. MuleSoft CRM-Finacle integration in UAT.\n2. Data entry error rate tracking below 10% (interim milestone; target <3% post full integration).\n3. Document drop-off rate below 25% (on trajectory to <15% target).\n4. Client NPS at or above 40 (on trajectory to ≥50 target).\n5. Full programme review with all stakeholders — go/no-go decision for structural change phase.",
      isDraft: false,
    } as any);
    console.log("    ✓ Governance model created");
  } else { console.log("    → Already exists"); }

  console.log("  [9c] Training materials...");
  const existingTM = await db.select().from(trainingMaterialsTable)
    .where(eq(trainingMaterialsTable.engagementId, eng.id));
  if (existingTM.length === 0) {
    const training = [
      {
        role: "Client Services Advisor",
        type: "quick_reference",
        title: "New Onboarding Process — Quick Reference Guide",
        content: "## What's Changed\n\n**BEFORE:** You manually re-entered client data into Finacle. You chased missing documents by email. You had no visibility of KYC status.\n\n**NOW:** Data flows automatically. The system sends document chases. You get real-time KYC status in your CRM dashboard.\n\n## Your New Day-to-Day\n\n1. **Enquiry received** → System auto-creates CRM lead and sends portal invite. **No action needed.**\n2. **Document submission** → Monitor your dashboard. System sends automated chases at 24h/48h/72h. **Step in only if client calls with portal difficulties.**\n3. **KYC submitted automatically** → Result appears in CRM within 4 hours. **No need to check SmartSearch.**\n4. **KYC result** → If PASS: compliance approval triggered automatically. If ESCALATION: you'll see a task in your queue to contact client.\n5. **Account created** → System provisions account in Finacle automatically. **No manual entry required.**\n6. **Welcome pack** → Sent automatically by system with personalised client details.\n\n## When to Escalate\n- Client cannot access portal after 2 resend attempts → Escalate to Team Leader\n- Client reports identity document rejection → Guide to re-upload; escalate to KYC if persistent\n- Application stalled for >3 days without system alert → Escalate to Team Leader",
        isDraft: false,
      },
      {
        role: "KYC Analyst",
        type: "process_guide",
        title: "Structured KYC Review — Salesforce Compliance Workflow Guide",
        content: "## Key Change\n\nYou no longer need to manually check SmartSearch. KYC results arrive automatically in your Salesforce compliance dashboard via webhook.\n\n## Your Workflow\n\n### For PASS results:\n1. Open KYC Review task in Salesforce (auto-assigned on result receipt)\n2. Verify result summary matches client record\n3. Click 'Confirm KYC Clear' → Application auto-routes to Compliance Manager queue\n4. SLA: Complete within **4 hours** of task creation\n\n### For STANDARD FAIL (address/name discrepancy):\n1. Open KYC Review task\n2. Select 'Request Resubmission' → Client receives automated notification with specific requirement\n3. Set follow-up reminder (CRM auto-sets at 48h)\n4. If no resubmission after 5 working days: escalate to Compliance Manager\n\n### For PEP / SANCTIONS FLAG:\n1. **Do not proceed without Compliance Manager authorisation**\n2. Click 'Escalate — PEP/Sanctions' in Salesforce → Compliance Manager receives immediate alert\n3. Log all actions in case notes\n4. SLA: Manager must be notified within **1 hour**\n\n### For EDD REQUIRED:\n1. Assign EDD task to Tier 2 Analyst via Salesforce\n2. Notify client of extended timeline (CRM template auto-sends)\n3. SLA: EDD resolution within **5 working days**\n\n## SLA Monitoring\nYour daily dashboard shows all tasks with SLA countdowns. Red = breached. Amber = approaching. Escalate any amber/red immediately.",
        isDraft: false,
      },
    ];
    for (const t of training) {
      await db.insert(trainingMaterialsTable).values({ engagementId: eng.id, ...t } as any);
    }
    console.log(`    ✓ ${training.length} training materials created`);
  } else { console.log(`    → ${existingTM.length} already exist`); }

  console.log("  [9d] Change management plan...");
  const [existingCMP] = await db.select().from(changeManagementPlanTable)
    .where(eq(changeManagementPlanTable.engagementId, eng.id));
  if (!existingCMP) {
    await db.insert(changeManagementPlanTable).values({
      engagementId: eng.id,
      approach: "practical",
      isDraft: false,
      planContent: `# Change Management Plan — Client Onboarding Improvement Programme
**Organisation:** Thornfield Financial Services  
**Programme Approach:** Practical — Sensible Redesign  
**Plan Date:** January 2025

---

## Overview

This change management plan covers the transition from the current manual, email-based onboarding process to a digitally-enabled, partially automated process. The Practical approach targets the highest-impact changes whilst preserving existing system investments where possible.

Three distinct waves of change affect different staff groups at different points in the programme. This plan sequences communications, training, and support to ensure each group is prepared before their wave goes live.

---

## Stakeholder Impact Summary

| Group | Size | Impact | Wave | Primary Concern |
|---|---|---|---|---|
| Client Services Advisors | 24 FTE | High | Wave 1 + Wave 2 | Role shift from data entry to exception management |
| KYC Analysts | 6 FTE | Medium | Wave 1 | New Salesforce compliance workflow replaces email |
| Compliance Manager | 1 | Medium | Wave 1 | Dashboard adoption; delegation policy sign-off |
| IT Department | 3–4 | High | Wave 2 | MuleSoft delivery workload; resource planning |
| Clients (external) | ~180,000 | Medium | Wave 2 | Digital portal adoption; mobile experience |

---

## Wave 1 — Quick Wins (Weeks 1–10)

**Changes going live:** KYC webhook, automated document chase, compliance sign-off workflow

### Communications
- **Week 0:** All-hands briefing from Sarah Thompson — "what's changing and why". Positive framing: advisors freed from manual work, not replaced by it.
- **Week 1:** Email to KYC team and Compliance Manager with detailed workflow guide (prepared by Actimise)
- **Week 2:** Go-live announcement with link to quick reference guides

### Training
- KYC Analysts: 90-minute Salesforce compliance workflow training (live session, Week 1)
- Client Services Advisors: 30-minute "what's new" briefing (Week 2)
- Compliance Manager: 1-hour dashboard walkthrough with IT (Week 1)

### Support
- Actimise on-site support for first 2 weeks post go-live
- Super-user: Priya Mehta (Senior KYC Analyst) — first point of contact for KYC workflow questions
- Escalation: Sarah Thompson for any process blockers

---

## Wave 2 — Structural Changes (Months 3–9)

**Changes going live:** Digital document portal, MuleSoft CRM-Finacle integration

### Communications
- **Month 2:** Client portal pilot announced to Client Services team; volunteers recruited for pilot
- **Month 3:** Client communications: email to all active onboarding clients about the new portal (Actimise to provide template)
- **Month 4:** MuleSoft integration — internal briefing to advisors: "data entry is ending"

### Training
- Client Services Advisors: 2-hour portal management training (live session, Month 3)
- IT: MuleSoft administrator training (vendor-provided, Month 3)
- Super-user network expanded: 4 portal champions identified from CS team

### Resistance Management
- **James Hargreaves (Compliance Manager):** Engage in compliance workflow design from Month 1. Share FCA audit trail improvements early. Monthly update on programme compliance status.
- **Advisor change fatigue:** Monitor via fortnightly pulse check. Two additional coaching sessions if reversion to manual processes detected.
- **IT capacity:** Agree resource plan with David Chen by end Month 2. Confirm MuleSoft SI partner and SOW before IT change freeze.

---

## Measures of Change Readiness

| Checkpoint | Measure | Target |
|---|---|---|
| Day 30 | Advisor training completion | >90% |
| Day 30 | KYC workflow adoption | 100% |
| Day 60 | Compliance dashboard daily active use | >95% |
| Month 6 | Client portal adoption | >90% of new onboardings |
| Month 6 | Advisor reversion rate (manual comms) | <5% |

---

## Governance

**Change lead:** Sarah Thompson (Head of Client Operations)  
**Change support:** Actimise engagement team (Months 1–9)  
**Escalation:** Head of Client Operations → CEO (for material resistance or blockers)`,
    } as any);
    console.log("    ✓ Change management plan created");
  } else { console.log("    → Already exists"); }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 7 — IMPLEMENT
  // ═══════════════════════════════════════════════════════════════════════════
  console.log("\n  ── Phase 7: Implement ──");
  console.log("  [10/14] Implementation issues...");
  const existingIssues = await db.select().from(issuesTable)
    .where(eq(issuesTable.engagementId, eng.id));
  if (existingIssues.length === 0) {
    const issues = [
      { title: "SmartSearch webhook SSL certificate mismatch", description: "SmartSearch webhook delivery failing due to SSL certificate mismatch on the Thornfield integration middleware endpoint. 100% of KYC webhook callbacks failing since go-live on Day 3. Analysts reverting to manual SmartSearch polling in the interim.", status: "resolved", owner: "David Chen (IT PM)" },
      { title: "Salesforce compliance workflow — delegation rule not applying to EDD cases", description: "The delegation rule for Compliance Manager absence is not routing EDD cases to the designated backup (Tier 2 KYC Analyst). Cases are being held in the Compliance Manager's queue even during PTO. Affects 3 live cases.", status: "resolved", owner: "Salesforce Admin / James Hargreaves" },
      { title: "Document portal: mobile upload failure on iOS Safari", description: "Clients using Safari on iPhone are unable to upload documents via the portal — file picker fails silently. Estimated to affect 23% of client base based on device analytics. Desktop upload working correctly.", status: "open", owner: "IT / Digital Portal Team" },
    ];
    for (const issue of issues) {
      await db.insert(issuesTable).values({ engagementId: eng.id, ...issue } as any);
    }
    console.log(`    ✓ ${issues.length} implementation issues created`);
  } else { console.log(`    → ${existingIssues.length} already exist`); }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 8 — MEASURE
  // ═══════════════════════════════════════════════════════════════════════════
  console.log("\n  ── Phase 8: Measure ──");
  console.log("  [11/14] Post-implementation review...");
  const existingPIR = await db.select().from(postImplReviewsTable)
    .where(eq(postImplReviewsTable.engagementId, eng.id));
  if (existingPIR.length === 0) {
    await db.insert(postImplReviewsTable).values({
      engagementId: eng.id,
      reviewType: "90-day",
      reviewPeriod: "90-day",
      reviewDate: "2025-03-15",
      overallSatisfactionRating: "4",
      actualMetrics: "End-to-end onboarding time: 5.8 days (↓ from 7.4; target ≤5 — not yet achieved, tracking towards target)\nKYC first-pass rate: 78% (↑ from 61%; target >80% — on trajectory)\nDocument drop-off rate: 22% (↓ from 38%; target <15% — digital portal still in phased rollout)\nClient NPS: 44 (↑ from 32; target ≥50 — improving)\nData entry error rate: 14% (↓ from 18%; CRM-Finacle integration not yet live — improvement from process discipline)",
      whatIsWorking: "1. KYC webhook integration has been transformative — analysts report >90% time saving on result monitoring. KYC stage duration down from 3.2 days to 6 hours average.\n2. Automated document chase workflow has significantly reduced advisor manual workload. Abandonment rate reduced as clients now receive timely reminders.\n3. Salesforce compliance sign-off dashboard has improved Compliance Manager visibility and reduced sign-off queue from 30+ to an average of 8.\n4. Client feedback on digital portal (where deployed) is strongly positive — portal completeness rate 89% vs 62% for legacy PDF process.",
      whatIsNotWorking: "1. iOS Safari document upload issue (Issue #3) — affecting mobile users. Workaround in place but creating advisor overhead.\n2. MuleSoft integration delayed to Month 9 due to IT change freeze. Data entry error rate improving more slowly than projected.\n3. Document portal not yet fully rolled out — only 40% of onboardings using digital portal. Remaining 60% on legacy PDF process.\n4. Some Client Services advisors reverting to manual email for client communications — additional change management support needed.",
      adjustmentsRequired: "1. Prioritise iOS Safari fix (Issue #3) — target resolution by Week 2.\n2. Increase digital portal rollout pace — target 90% adoption by end of Month 6.\n3. Additional advisor coaching sessions (2 × half-day) to address manual email reversion.\n4. Re-forecast MuleSoft timeline — align with IT Q1 resource availability.",
      rootCauseResolutionNotes: "RC1 — Fragmented system landscape (CRM/Finacle): PARTIALLY RESOLVED. MuleSoft integration contracted but not yet live (Month 9 target). Data entry error rate reduced from 18% to 14% through process discipline — full resolution pending integration go-live.\n\nRC2 — Document submission failure: PARTIALLY RESOLVED. Digital portal live for 40% of onboardings. Drop-off rate reduced from 38% to 22%. Full resolution requires portal rollout to 90%+ and iOS Safari fix.\n\nRC3 — KYC manual polling: RESOLVED. SmartSearch webhook live since Week 4. KYC stage duration reduced from 3.2 days to 6 hours. First-pass rate 78% (target >80%) — on trajectory.\n\nRC4 — Single-threaded compliance sign-off: RESOLVED. Salesforce workflow live with delegation rules. Sign-off queue reduced from 30+ to average 8. Full audit trail operational.",
      implementationFeedback: "Sarah Thompson: 'The KYC improvement has been the standout success — analysts are visibly less stressed. I'm satisfied with the direction, but we need to push harder on portal adoption and fix the mobile issue quickly.' James Hargreaves: 'The compliance dashboard has given me much better oversight. I'm satisfied that the audit trail is FCA-compliant.' David Chen: 'The iOS issue is a priority — my team is on it. MuleSoft will start in January.'",
    } as any);
    console.log("    ✓ Post-implementation review created");
  } else {
    await db.update(postImplReviewsTable)
      .set({
        reviewType: "90-day",
        overallSatisfactionRating: "4",
        rootCauseResolutionNotes: "RC1 — Fragmented system landscape (CRM/Finacle): PARTIALLY RESOLVED. MuleSoft integration contracted but not yet live (Month 9 target). Data entry error rate reduced from 18% to 14% through process discipline — full resolution pending integration go-live.\n\nRC2 — Document submission failure: PARTIALLY RESOLVED. Digital portal live for 40% of onboardings. Drop-off rate reduced from 38% to 22%. Full resolution requires portal rollout to 90%+ and iOS Safari fix.\n\nRC3 — KYC manual polling: RESOLVED. SmartSearch webhook live since Week 4. KYC stage duration reduced from 3.2 days to 6 hours. First-pass rate 78% (target >80%) — on trajectory.\n\nRC4 — Single-threaded compliance sign-off: RESOLVED. Salesforce workflow live with delegation rules. Sign-off queue reduced from 30+ to average 8. Full audit trail operational.",
      } as any)
      .where(eq(postImplReviewsTable.engagementId, eng.id));
    console.log("    → Already exists (updated reviewType, rating, rootCauseResolutionNotes)");
  }

  console.log("  [11b] ROI summary...");
  const [existingROI] = await db.select().from(roiSummaryTable)
    .where(eq(roiSummaryTable.engagementId, eng.id));
  if (!existingROI) {
    await db.insert(roiSummaryTable).values({
      engagementId: eng.id,
      actualImprovementAchieved: "- Cycle time reduced from 7.4 to 5.8 working days (22% reduction at Day 90)\n- KYC stage reduced from 3.2 days to 6 hours (81% reduction)\n- Document drop-off rate down from 38% to 22% (42% improvement)\n- Client NPS improved from 32 to 44 (38% improvement)\n- Data entry errors reduced from 18% to 14% (22% improvement — full benefit pending CRM-Finacle integration)",
      costAvoided: 237000,
      timeSaved: 2640,
      implementationCost: 285000,
      engagementCost: 68000,
      roiPercentage: 34,
      roiNarrative: "At Day 90, the programme has delivered **£142k** of annualised cost avoidance — £68k from KYC efficiency gains (3.2 days → 6 hours), £52k from reduced advisor manual work, and £22k from partial drop-off rate improvement (38% → 22%).\n\nDay 90 represents 60% of the projected Year 1 benefit, giving a full-year projection of **£237k**. Against total investment of £353k (£285k implementation + £68k engagement), the programme reaches break-even at month 15 and delivers a projected 2-year ROI of **+34%** (£474k benefit over 2 years vs £353k investment).\n\nThe 34% figure is based on the Day 90 actuals extrapolated to a full annual run-rate — it is not a projection of future conditions. Full ROI realisation is contingent on delivery of the CRM-Finacle API integration (targeted Month 9) and completion of the digital portal rollout, which together account for the remaining 40% of projected Year 1 benefit.",
    } as any);
    console.log("    ✓ ROI summary created");
  } else { console.log("    → Already exists"); }

  console.log("  [11c] Measure report...");
  const existingMR = await db.select().from(measureReportsTable)
    .where(eq(measureReportsTable.engagementId, eng.id));
  if (existingMR.length === 0) {
    await db.insert(measureReportsTable).values({
      engagementId: eng.id,
      isDraft: false,
      content: `# Client Onboarding Process Improvement — Day 90 Measurement Report

**Prepared by:** Actimise Process Intelligence  
**Client:** Thornfield Financial Services  
**Report Date:** 15 March 2025  
**Review Period:** Programme inception (December 2024) to Day 90 (March 2025)

---

## Executive Summary

The Thornfield Financial Services Client Onboarding Improvement Programme has delivered significant and measurable improvements within its first 90 days. The most transformative change — the SmartSearch KYC webhook integration — reduced KYC stage duration by 81%, from an average of 3.2 working days to 6 hours. Automated document chase workflows and the Salesforce compliance dashboard have materially improved advisor and compliance team productivity.

The programme is tracking towards its full-year targets. Three of five success metrics are on trajectory. The two metrics not yet at target (end-to-end cycle time and document drop-off rate) are expected to achieve their targets following delivery of the CRM-Finacle API integration (Month 9) and full digital portal rollout.

**Overall assessment: On track. Recommend continuation of structural change phase.**

---

## Key Metrics at Day 90

| Metric | Baseline | Day 90 Actual | Target | Status |
|---|---|---|---|---|
| End-to-end onboarding time | 7.4 days | 5.8 days | ≤5 days | 🟡 On trajectory |
| KYC first-pass rate | 61% | 78% | >80% | 🟡 On trajectory |
| Document drop-off rate | 38% | 22% | <15% | 🟡 On trajectory |
| Client NPS (onboarding) | 32 | 44 | ≥50 | 🟡 On trajectory |
| Data entry error rate | 18% | 14% | <3% | 🔴 Below trajectory (CRM-Finacle integration pending) |

---

## What We've Delivered (Weeks 1–12)

### Quick Win 1: SmartSearch KYC Webhook Integration ✅
The webhook integration eliminated the need for manual SmartSearch polling entirely. KYC results now arrive in Salesforce within minutes of SmartSearch processing them. Analysts report the single largest change in their working day — from checking SmartSearch every 2 hours to only actioning cases that require review. **Impact: KYC stage duration reduced from 3.2 days to 6 hours.**

### Quick Win 2: Automated Document Chase Workflow ✅
CRM-triggered automated chase emails at 24h, 48h, and 72h have replaced manual advisor follow-up. Abandonment rate is down from 12% to 7% of submitted applications (applications that began the process but were not completed). **Impact: Estimated 2 hours per week saved per Client Services Advisor (team of 24).**

### Quick Win 3: Salesforce Compliance Sign-Off Dashboard ✅
The Compliance Manager's queue backlog has reduced from an average of 30+ applications to 8. The structured escalation workflow for EDD cases has replaced email-based coordination. Full audit trail now available for FCA review. **Impact: Compliance sign-off stage reduced from avg 1.5 days to 7 hours.**

### Digital Document Portal — Phase 1 Rollout (40% adoption) 🟡
The portal is live and processing 40% of new onboarding applications. Portal completeness rate (89%) significantly outperforms legacy PDF process (62%). iOS Safari upload issue (Issue #3) is the primary blocker to full rollout. **Target: 90% adoption by Month 6.**

---

## Issues and Mitigations

1. **iOS Safari upload issue (OPEN)** — Mobile document upload failing for Safari users (~23% of client base). Advisor workaround in place. IT resolution targeted Week 2 of Month 4.

2. **MuleSoft delivery delay (MANAGED)** — IT Q4 change freeze delayed CRM-Finacle integration to Month 9. Risk is managed; no impact on Day 90 KPI trajectory.

3. **Advisor change management (MANAGED)** — Approximately 15% of advisors reverting to manual email communications. Two additional coaching sessions planned for Month 4.

---

## Recommended Actions for Next 90 Days

1. **Resolve iOS Safari upload issue** (Priority 1 — by end Month 4)
2. **Accelerate portal rollout** — target 90% adoption by Month 6 (requires iOS fix + advisor coaching)
3. **Begin MuleSoft integration phase** — design sign-off by end Month 4; development start Month 5
4. **Repeat NPS survey** at Month 6 to validate trajectory towards ≥50 target
5. **Full business case review** at Month 6 with updated ROI projections

---

*Report prepared using Actimise Process Intelligence Platform. For queries contact your Actimise engagement lead.*`,
    } as any);
    console.log("    ✓ Measure report created");
  } else { console.log("    → Already exists"); }

  // ── Done ──────────────────────────────────────────────────────────────────
  console.log("\n✅ Full 8-phase demo seed complete!\n");
  console.log("  Credentials:");
  console.log("    Consultant:   fhtfc7@gmail.com   /  actimise2024");
  console.log("    Client:       client@demo.com     /  client2024\n");
  console.log("  Organisation:  Thornfield Financial Services");
  console.log("  Engagement:    \"Client Onboarding Process Improvement\" (Phase 8 — all phases populated)\n");
  console.log("  Phases seeded:");
  console.log("    Phase 1 — Discovery:   discovery session, client context (selectedApproach: practical), 4 stakeholders, 5 baseline metrics");
  console.log("    Phase 2 — Capture:     process context, 1 session, 10 AS-IS steps, 10 TO-BE steps");
  console.log("    Phase 3 — Diagnose:    analysis results (whatWeFoundSummary), 4 root causes, 1 post-diagnostic proposal (status: sent)");
  console.log("    Phase 4 — Design:      5 recommendations (implementationCategory, quickWin, changeManagementRisk), 2 tech recs (procurementComplexity, regulatoryNote), 3 change impacts");
  console.log("    Phase 5 — Plan:        6 roadmap items, 3 risks, 2 decisions, 5 success metrics");
  console.log("    Phase 6 — Enable:      2 SOP entries, governance model, 2 training materials, 1 change management plan");
  console.log("    Phase 7 — Implement:   3 implementation issues");
  console.log("    Phase 8 — Measure:     90-day review (rating: 4/5, rootCauseResolutionNotes), ROI summary, measure report\n");

  await pool.end();
}

seed().catch(err => {
  console.error("❌ Seed failed:", err);
  pool.end().finally(() => process.exit(1));
});
