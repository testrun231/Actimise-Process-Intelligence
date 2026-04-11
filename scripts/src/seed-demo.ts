/**
 * Demo seed script — Thornfield Financial Services
 * Usage: pnpm --filter @workspace/scripts run seed-demo
 *
 * Creates:
 *  - Organisation: Thornfield Financial Services
 *  - Admin consultant: fhtfc7@gmail.com / actimise2024
 *  - Demo client:    client@demo.com   / client2024
 *  - Engagement:     "Client Onboarding Process Improvement" (Phase 2)
 *  - Process context, 1 capture session, 10 sample steps
 */

import bcrypt from "bcryptjs";
import {
  db,
  pool,
  usersTable,
  organisationsTable,
  engagementsTable,
  engagementAccessTable,
  processContextTable,
  captureSessionsTable,
  processStepsTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";

async function hashPw(plain: string) {
  return bcrypt.hash(plain, 12);
}

async function seed() {
  console.log("🌱 Starting Thornfield Financial Services demo seed...\n");

  // ── 1. Organisation ───────────────────────────────────────────────────────
  console.log("  Creating organisation...");
  let [org] = await db
    .select()
    .from(organisationsTable)
    .where(eq(organisationsTable.name, "Thornfield Financial Services"));

  if (!org) {
    [org] = await db.insert(organisationsTable).values({
      name: "Thornfield Financial Services",
      sector: "Financial Services",
      country: "United Kingdom",
      size: "500-999",
    }).returning();
    console.log(`  ✓ Organisation created (id=${org.id})`);
  } else {
    console.log(`  → Organisation already exists (id=${org.id})`);
  }

  // ── 2. Admin consultant ───────────────────────────────────────────────────
  console.log("  Creating admin consultant...");
  let [admin] = await db.select().from(usersTable).where(eq(usersTable.email, "fhtfc7@gmail.com"));

  if (!admin) {
    [admin] = await db.insert(usersTable).values({
      email: "fhtfc7@gmail.com",
      name: "Actimise Admin",
      passwordHash: await hashPw("actimise2024"),
      role: "actimise_consultant",
      onboarded: true,
      tokenVersion: 0,
    }).returning();
    console.log(`  ✓ Admin created (id=${admin.id})`);
  } else {
    console.log(`  → Admin already exists (id=${admin.id})`);
  }

  // ── 3. Demo client user ───────────────────────────────────────────────────
  console.log("  Creating demo client user...");
  let [client] = await db.select().from(usersTable).where(eq(usersTable.email, "client@demo.com"));

  if (!client) {
    [client] = await db.insert(usersTable).values({
      email: "client@demo.com",
      name: "Sarah Thompson",
      passwordHash: await hashPw("client2024"),
      role: "client",
      organisationId: org.id,
      jobTitle: "Head of Client Operations",
      onboarded: true,
      tokenVersion: 0,
    }).returning();
    console.log(`  ✓ Client user created (id=${client.id})`);
  } else {
    console.log(`  → Client user already exists (id=${client.id})`);
  }

  // ── 4. Engagement ─────────────────────────────────────────────────────────
  console.log("  Creating engagement...");
  let [eng] = await db
    .select()
    .from(engagementsTable)
    .where(eq(engagementsTable.title, "Client Onboarding Process Improvement"));

  if (!eng) {
    [eng] = await db.insert(engagementsTable).values({
      title: "Client Onboarding Process Improvement",
      description: "End-to-end review and redesign of the retail client onboarding journey, from initial enquiry through to account activation and first transaction.",
      status: "active",
      currentPhase: 2,
      organisationId: org.id,
      leadConsultantId: admin.id,
    }).returning();
    console.log(`  ✓ Engagement created (id=${eng.id})`);
  } else {
    console.log(`  → Engagement already exists (id=${eng.id})`);
  }

  // ── 5. Engagement access ──────────────────────────────────────────────────
  console.log("  Granting engagement access...");
  const accessRows = await db
    .select()
    .from(engagementAccessTable)
    .where(eq(engagementAccessTable.engagementId, eng.id));

  const hasAdmin = accessRows.some(r => r.userId === admin.id);
  const hasClient = accessRows.some(r => r.userId === client.id);

  if (!hasAdmin) {
    await db.insert(engagementAccessTable).values({
      engagementId: eng.id,
      userId: admin.id,
      role: "lead_consultant",
    });
    console.log("  ✓ Admin access granted");
  } else {
    console.log("  → Admin access already exists");
  }

  if (!hasClient) {
    await db.insert(engagementAccessTable).values({
      engagementId: eng.id,
      userId: client.id,
      role: "client_viewer",
    });
    console.log("  ✓ Client access granted");
  } else {
    console.log("  → Client access already exists");
  }

  // ── 6. Process context ────────────────────────────────────────────────────
  console.log("  Creating process context...");
  const [existingCtx] = await db
    .select()
    .from(processContextTable)
    .where(eq(processContextTable.engagementId, eng.id));

  if (!existingCtx) {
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
      hasExceptionPath: true,
      captureStatus: "active",
    } as any);
    console.log("  ✓ Process context created");
  } else {
    console.log("  → Process context already exists");
  }

  // ── 7. Capture session ────────────────────────────────────────────────────
  console.log("  Creating capture session...");
  const [existingSession] = await db
    .select()
    .from(captureSessionsTable)
    .where(eq(captureSessionsTable.engagementId, eng.id));

  let sessionId = existingSession?.id;

  if (!existingSession) {
    const [session] = await db.insert(captureSessionsTable).values({
      engagementId: eng.id,
      name: "Client Services Workshop — Onboarding End-to-End",
      type: "manual",
      processAreaFocus: "Full onboarding journey: enquiry to activation",
      recordedByUserId: admin.id,
      recordedByName: "Actimise Admin",
      notes: "Two-hour structured walkthrough with Head of Client Operations and Senior KYC Analyst. Process mapped from front-line perspective.",
      status: "complete",
      sortOrder: 0,
    } as any).returning();
    sessionId = session.id;
    console.log(`  ✓ Capture session created (id=${sessionId})`);
  } else {
    console.log(`  → Capture session already exists (id=${sessionId})`);
  }

  // ── 8. Process steps ──────────────────────────────────────────────────────
  console.log("  Creating process steps...");
  const existingSteps = await db
    .select()
    .from(processStepsTable)
    .where(eq(processStepsTable.engagementId, eng.id));

  if (existingSteps.length === 0) {
    const steps = [
      {
        stepName: "Receive client enquiry",
        description: "Client submits online enquiry form or contacts branch. Form data is logged into Salesforce CRM manually by Client Services team.",
        ownerRole: "Client Services Advisor",
        systemTool: "Salesforce CRM, Branch Phone",
        stepClass: "manual",
        stepType: "task",
        swimlane: "Client Services",
        isBottleneck: false,
        isRework: false,
        isValueAdd: true,
        isAutomationCandidate: true,
        painPoints: "Online form data not auto-imported to CRM; advisors manually re-key all fields (avg 12 min per application)",
        inputs: "Client enquiry form (online or paper)",
        outputs: "CRM lead record",
        sortOrder: 0,
      },
      {
        stepName: "Send application pack",
        description: "Advisor emails or posts the full application pack including personal details form, identification checklist, and terms & conditions.",
        ownerRole: "Client Services Advisor",
        systemTool: "Outlook, DocuSign",
        stepClass: "manual",
        stepType: "task",
        swimlane: "Client Services",
        isBottleneck: false,
        isRework: false,
        isValueAdd: true,
        isAutomationCandidate: true,
        painPoints: "Pack is a static PDF; no digital completion available for all sections. DocuSign used ad-hoc, not consistently.",
        inputs: "CRM lead record",
        outputs: "Application pack sent to client",
        sortOrder: 1,
      },
      {
        stepName: "Receive completed application",
        description: "Client returns completed forms and identity documents by email, post, or branch drop-in. Advisor checks for completeness.",
        ownerRole: "Client Services Advisor",
        systemTool: "Outlook, Shared Drive",
        stepClass: "manual",
        stepType: "task",
        swimlane: "Client Services",
        isBottleneck: true,
        isRework: false,
        isValueAdd: false,
        isAutomationCandidate: false,
        painPoints: "38% of applications arrive with missing documents. No automated chase. Advisors manually track outstanding items in a shared spreadsheet.",
        inputs: "Application pack (paper or email)",
        outputs: "Received application file",
        sortOrder: 2,
      },
      {
        stepName: "Chase missing documents",
        description: "If documents are incomplete, advisor sends up to three manual chase emails at 3-day intervals. If no response after 10 days, application is abandoned.",
        ownerRole: "Client Services Advisor",
        systemTool: "Outlook",
        stepClass: "manual",
        stepType: "task",
        swimlane: "Client Services",
        isBottleneck: false,
        isRework: true,
        isValueAdd: false,
        isAutomationCandidate: true,
        painPoints: "Entirely manual, prone to being forgotten. No tracking in CRM. Contributes significantly to drop-off rate.",
        inputs: "Incomplete application file",
        outputs: "Chase email sent, or application abandoned",
        sortOrder: 3,
      },
      {
        stepName: "Data entry to core banking",
        description: "Advisor manually re-keys all client personal details from the completed application form into the Finacle core banking system.",
        ownerRole: "Client Services Advisor",
        systemTool: "Finacle Core Banking",
        stepClass: "manual",
        stepType: "task",
        swimlane: "Operations",
        isBottleneck: true,
        isRework: false,
        isValueAdd: false,
        isAutomationCandidate: true,
        painPoints: "Largest rework hotspot: 18% of entries contain data entry errors requiring correction. Average re-entry time 25 min per application.",
        inputs: "Completed application form",
        outputs: "Client record in Finacle (pending KYC)",
        sortOrder: 4,
      },
      {
        stepName: "Submit KYC check",
        description: "Compliance team submits client identity documents and personal details to SmartSearch KYC platform for automated screening.",
        ownerRole: "KYC Analyst",
        systemTool: "SmartSearch KYC",
        stepClass: "system",
        stepType: "task",
        swimlane: "Compliance",
        isBottleneck: true,
        isRework: false,
        isValueAdd: true,
        isAutomationCandidate: false,
        painPoints: "KYC result often arrives 1–3 days later. No SLA tracking. Analysts must poll SmartSearch manually for results.",
        inputs: "Client identity documents, personal details",
        outputs: "KYC screening submitted",
        sortOrder: 5,
      },
      {
        stepName: "Review KYC result",
        description: "KYC Analyst reviews SmartSearch result. If passed, progresses to compliance sign-off. If flagged, escalates for enhanced due diligence.",
        ownerRole: "KYC Analyst",
        systemTool: "SmartSearch KYC, Outlook",
        stepClass: "manual",
        stepType: "decision",
        bpmnElementType: "exclusiveGateway",
        swimlane: "Compliance",
        isBottleneck: false,
        isRework: false,
        isValueAdd: true,
        isAutomationCandidate: false,
        painPoints: "39% of cases flagged for manual review. Enhanced due diligence adds avg 4 days. No structured escalation workflow.",
        inputs: "KYC screening result",
        outputs: "KYC passed or escalated",
        sortOrder: 6,
      },
      {
        stepName: "Compliance manager sign-off",
        description: "Compliance Manager reviews the completed application and KYC result, then provides formal sign-off to proceed with account creation.",
        ownerRole: "Compliance Manager",
        systemTool: "Outlook, Shared Drive",
        stepClass: "manual",
        stepType: "task",
        swimlane: "Compliance",
        isBottleneck: true,
        isRework: false,
        isValueAdd: true,
        isAutomationCandidate: false,
        painPoints: "Sign-off performed via email; no audit trail in a structured system. Manager often has 30+ pending sign-offs queued.",
        inputs: "KYC passed result, application file",
        outputs: "Compliance sign-off confirmed",
        sortOrder: 7,
      },
      {
        stepName: "Create account in core banking",
        description: "Operations team creates the live client account in Finacle, assigns account number, and sets product configuration.",
        ownerRole: "Operations Analyst",
        systemTool: "Finacle Core Banking",
        stepClass: "manual",
        stepType: "task",
        swimlane: "Operations",
        isBottleneck: false,
        isRework: false,
        isValueAdd: true,
        isAutomationCandidate: true,
        painPoints: "Could be automated once compliance sign-off is confirmed, but currently a manual step triggered by email notification.",
        inputs: "Compliance sign-off, client record",
        outputs: "Live account created, account number assigned",
        sortOrder: 8,
      },
      {
        stepName: "Send welcome pack and activate",
        description: "Client Services sends the welcome pack by post and email, including account details, online banking registration instructions, and first-use guide. Account is set to active.",
        ownerRole: "Client Services Advisor",
        systemTool: "Outlook, Finacle Core Banking",
        stepClass: "manual",
        stepType: "task",
        swimlane: "Client Services",
        isBottleneck: false,
        isRework: false,
        isValueAdd: true,
        isAutomationCandidate: true,
        painPoints: "Welcome pack is generic; no personalisation. Online banking setup instructions often confuse clients, causing inbound call volume spike.",
        inputs: "Live account details",
        outputs: "Welcome pack sent, account activated",
        sortOrder: 9,
      },
    ];

    for (const step of steps) {
      await db.insert(processStepsTable).values({
        engagementId: eng.id,
        captureSessionId: sessionId ?? null,
        layer: "asis",
        aiGenerated: false,
        evidenceSource: "workshop",
        stepStatus: "confirmed",
        evidenceStatus: "confirmed",
        ...step,
      } as any);
    }
    console.log(`  ✓ ${steps.length} process steps created`);
  } else {
    console.log(`  → ${existingSteps.length} process steps already exist`);
  }

  // ── Done ──────────────────────────────────────────────────────────────────
  console.log("\n✅ Demo seed complete!\n");
  console.log("  Credentials:");
  console.log("    Consultant:  fhtfc7@gmail.com   /  actimise2024");
  console.log("    Client:      client@demo.com     /  client2024\n");
  console.log("  Engagement:  \"Client Onboarding Process Improvement\" (Phase 2)");
  console.log("  Organisation: Thornfield Financial Services\n");

  await pool.end();
}

seed().catch(err => {
  console.error("❌ Seed failed:", err);
  pool.end().finally(() => process.exit(1));
});
