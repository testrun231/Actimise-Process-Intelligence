import { Router } from "express";
import { db } from "@workspace/db";
import {
  settingsTable, usersTable, passwordResetTokensTable,
  organisationsTable, engagementsTable, engagementAccessTable,
  discoverySessionsTable, clientContextTable, stakeholdersTable, baselineMetricsTable,
  processContextTable, captureSessionsTable, processStepsTable,
  analysisResultsTable, rootCausesTable,
  recommendationsTable, techRecommendationsTable, changeImpactsTable,
  roadmapItemsTable, risksTable, decisionsTable, successMetricsTable,
  sopEntriesTable, governanceModelTable, trainingMaterialsTable,
  issuesTable,
  postImplReviewsTable, roiSummaryTable, measureReportsTable,
} from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireConsultant, requireAdmin, hashPassword } from "../lib/auth";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { emailHttpStatus, getEmailDiagnostics, probeEmailTransports, sendEmailDiagnosticsTest } from "../lib/email";
import { getAiRuntimeDiagnostics } from "../lib/ai";

const router = Router();

function normaliseAiModelSetting(value: unknown): unknown {
  if (value === "gpt-5.2" || value === "gpt-5.2-mini") return "gpt-5.4";
  return value;
}

router.get("/settings/brand", async (_req, res): Promise<void> => {
  try {
    const [settings] = await db.select().from(settingsTable);
    if (!settings) {
      res.json({
        brandName: "Actimise",
        brandLogoUrl: null,
        brandPrimaryColour: "#1c3967",
        brandAccentColour: "#ffd427",
        brandPortalWelcomeMessage: null,
        brandHideActimiseName: false,
      });
      return;
    }
    res.json({
      brandName: settings.brandName,
      brandLogoUrl: settings.brandLogoUrl,
      brandPrimaryColour: settings.brandPrimaryColour,
      brandAccentColour: settings.brandAccentColour,
      brandPortalWelcomeMessage: settings.brandPortalWelcomeMessage,
      brandHideActimiseName: settings.brandHideActimiseName,
      trialBookingUrl: settings.trialBookingUrl,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/settings", requireConsultant, async (_req, res): Promise<void> => {
  try {
    const [settings] = await db.select().from(settingsTable);
    if (!settings) {
      const [created] = await db.insert(settingsTable).values({}).returning();
      res.json(created);
      return;
    }
    // Mask sensitive tokens before returning
    const safe = {
      ...settings,
      telegramBotToken: settings.telegramBotToken ? "••••••••" : null,
    };
    res.json(safe);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/settings", requireConsultant, async (req, res): Promise<void> => {
  try {
    const { platformName, aiModelText, aiModelVision, slackWebhookUrl, telegramBotToken, telegramChatId, notifyOnNewIssue } = req.body;
    const existing = await db.select().from(settingsTable);
    const updates: Record<string, unknown> = {};
    if (platformName !== undefined) updates.platformName = platformName;
    if (aiModelText !== undefined) updates.aiModelText = normaliseAiModelSetting(aiModelText);
    if (aiModelVision !== undefined) updates.aiModelVision = normaliseAiModelSetting(aiModelVision);
    if (slackWebhookUrl !== undefined) {
      if (slackWebhookUrl && !slackWebhookUrl.startsWith("https://hooks.slack.com/")) {
        res.status(400).json({ error: "Slack webhook URL must start with https://hooks.slack.com/" });
        return;
      }
      updates.slackWebhookUrl = slackWebhookUrl || null;
    }
    if (telegramBotToken !== undefined && telegramBotToken !== "••••••••") updates.telegramBotToken = telegramBotToken || null;
    if (telegramChatId !== undefined) updates.telegramChatId = telegramChatId || null;
    if (notifyOnNewIssue !== undefined) updates.notifyOnNewIssue = Boolean(notifyOnNewIssue);
    if (req.body.notifyEmailNewIntake !== undefined) updates.notifyEmailNewIntake = Boolean(req.body.notifyEmailNewIntake);
    if (req.body.notifyEmailEngagementRequest !== undefined) updates.notifyEmailEngagementRequest = Boolean(req.body.notifyEmailEngagementRequest);
    if (req.body.notifyEmailPhaseAdvancement !== undefined) updates.notifyEmailPhaseAdvancement = Boolean(req.body.notifyEmailPhaseAdvancement);
    if (req.body.notifySlackNewIntake !== undefined) updates.notifySlackNewIntake = Boolean(req.body.notifySlackNewIntake);
    if (req.body.notifySlackEngagementRequest !== undefined) updates.notifySlackEngagementRequest = Boolean(req.body.notifySlackEngagementRequest);
    if (req.body.notifySlackPhaseAdvancement !== undefined) updates.notifySlackPhaseAdvancement = Boolean(req.body.notifySlackPhaseAdvancement);
    if (req.body.notifySlackNewIssue !== undefined) updates.notifySlackNewIssue = Boolean(req.body.notifySlackNewIssue);
    if (req.body.nudgesEnabled !== undefined) updates.nudgesEnabled = Boolean(req.body.nudgesEnabled);
    if (req.body.nudgeLoginEnabled !== undefined) updates.nudgeLoginEnabled = Boolean(req.body.nudgeLoginEnabled);
    if (req.body.nudgeAnalysisEnabled !== undefined) updates.nudgeAnalysisEnabled = Boolean(req.body.nudgeAnalysisEnabled);
    if (req.body.nudgePhaseStallEnabled !== undefined) updates.nudgePhaseStallEnabled = Boolean(req.body.nudgePhaseStallEnabled);
    if (req.body.brandName !== undefined) updates.brandName = req.body.brandName || "Actimise";
    if (req.body.brandLogoUrl !== undefined) updates.brandLogoUrl = req.body.brandLogoUrl || null;
    if (req.body.brandPrimaryColour !== undefined) updates.brandPrimaryColour = req.body.brandPrimaryColour || "#1c3967";
    if (req.body.brandAccentColour !== undefined) updates.brandAccentColour = req.body.brandAccentColour || "#ffd427";
    if (req.body.brandEmailFromName !== undefined) updates.brandEmailFromName = req.body.brandEmailFromName || "Actimise";
    if (req.body.brandEmailFromAddress !== undefined) updates.brandEmailFromAddress = req.body.brandEmailFromAddress || null;
    if (req.body.brandPortalWelcomeMessage !== undefined) updates.brandPortalWelcomeMessage = req.body.brandPortalWelcomeMessage || null;
    if (req.body.brandHideActimiseName !== undefined) updates.brandHideActimiseName = Boolean(req.body.brandHideActimiseName);
    if (req.body.trialBookingUrl !== undefined) updates.trialBookingUrl = req.body.trialBookingUrl || null;

    let result;
    if (existing[0]) {
      [result] = await db.update(settingsTable).set(updates).where(eq(settingsTable.id, existing[0].id)).returning();
    } else {
      [result] = await db.insert(settingsTable).values(updates as any).returning();
    }
    const safe = { ...result, telegramBotToken: result?.telegramBotToken ? "••••••••" : null };
    res.json(safe);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Test Slack webhook
router.post("/settings/test-slack", requireConsultant, async (_req, res): Promise<void> => {
  try {
    const [settings] = await db.select().from(settingsTable);
    if (!settings?.slackWebhookUrl) { res.status(400).json({ error: "No Slack webhook URL configured" }); return; }
    const url = settings.slackWebhookUrl;
    if (!url.startsWith("https://hooks.slack.com/")) {
      res.status(400).json({ error: "Invalid Slack webhook URL" });
      return;
    }
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "✅ Actimise — Slack integration test successful." }),
    });
    if (!resp.ok) { res.status(500).json({ error: `Slack returned ${resp.status}` }); return; }
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/settings/email-status", requireAdmin, async (_req, res): Promise<void> => {
  const diagnostics = getEmailDiagnostics();
  if (!diagnostics.configured) {
    res.json({
      ...diagnostics,
      verified: false,
      probes: [],
      error: "SMTP credentials are not configured in Railway environment variables.",
    });
    return;
  }

  const probes = await probeEmailTransports();
  const configuredProbe = probes[0];
  const verification = {
    sent: Boolean(configuredProbe?.ok),
    code: configuredProbe?.code,
    error: configuredProbe?.error,
  };
  res.status(verification.sent ? 200 : emailHttpStatus(verification)).json({
    ...diagnostics,
    probes,
    verified: verification.sent,
    error: verification.sent ? undefined : verification.error,
    code: verification.sent ? undefined : verification.code,
  });
});

router.post("/settings/email-test", requireAdmin, async (req, res): Promise<void> => {
  const toEmail = typeof req.body?.toEmail === "string" && req.body.toEmail.trim()
    ? req.body.toEmail.trim()
    : req.user?.email;
  if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
    res.status(400).json({ error: "Please provide a valid test email address." });
    return;
  }

  const result = await sendEmailDiagnosticsTest({
    toEmail,
    requestedBy: req.user?.email,
  });
  if (!result.sent) {
    res.status(emailHttpStatus(result)).json({
      sent: false,
      error: result.error,
      code: result.code,
      diagnostics: getEmailDiagnostics(),
    });
    return;
  }
  res.json({ sent: true, toEmail });
});

router.get("/settings/ai-status", requireAdmin, async (_req, res): Promise<void> => {
  try {
    res.json(await getAiRuntimeDiagnostics());
  } catch (err: any) {
    res.status(500).json({
      error: err?.message ?? "Could not read AI runtime diagnostics.",
      code: "AI_DIAGNOSTICS_FAILED",
    });
  }
});

// Password reset — generate a cryptographically secure reset link for a user
router.post("/settings/reset-password/:userId", requireConsultant, async (req, res): Promise<void> => {
  const userId = parseInt(Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId, 10);
  const { newPassword } = req.body as { newPassword?: string };
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (!user) { res.status(404).json({ error: "User not found" }); return; }
    if (newPassword) {
      const passwordHash = await hashPassword(newPassword);
      await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, userId));
      res.json({ ok: true, message: `Password reset for ${user.email}` });
    } else {
      // Generate a cryptographically secure token and store it in the DB
      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
      await db.insert(passwordResetTokensTable).values({ userId, token, expiresAt });
      res.json({ ok: true, resetUrl: `/portal/accept-invite?token=${token}&reset=1`, message: `Share this link with ${user.name} to let them set a new password.` });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/settings/seed-admin", async (req, res): Promise<void> => {
  const adminKey = process.env.ADMIN_SEED_KEY;
  if (!adminKey) {
    res.status(503).json({ error: "Seed endpoint is not configured" });
    return;
  }

  const { email, name, password, adminKey: providedKey } = req.body as { email: string; name: string; password: string; adminKey: string };
  if (providedKey !== adminKey) {
    res.status(403).json({ error: "Invalid admin key" });
    return;
  }

  // In production, disappear after first admin is created
  if (process.env.NODE_ENV === "production") {
    const [existingAdmin] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.role, "actimise_admin"));
    if (existingAdmin) { res.status(404).json({ error: "Not found" }); return; }
  }

  const existing = await db.select().from(usersTable).where(eq(usersTable.email, email));
  if (existing[0]) { res.json({ message: "User already exists", user: { id: existing[0].id, email: existing[0].email, role: existing[0].role } }); return; }
  const passwordHash = await hashPassword(password || "Actimise2024!");
  const [user] = await db.insert(usersTable).values({
    email: email || "info@actimise.co.uk",
    name: name || "Actimise Admin",
    passwordHash,
    role: "actimise_admin",
  }).returning({ id: usersTable.id, email: usersTable.email, name: usersTable.name, role: usersTable.role });
  res.status(201).json({ user });
});

// ── Demo Seed ────────────────────────────────────────────────────────────────
router.post("/settings/seed-demo", requireAdmin, async (req: any, res): Promise<void> => {
  try {
    const log: string[] = [];
    const hashPw = (plain: string) => bcrypt.hash(plain, 12);

    // 1. Organisation
    let [org] = await db.select().from(organisationsTable).where(eq(organisationsTable.name, "Thornfield Financial Services"));
    if (!org) {
      [org] = await db.insert(organisationsTable).values({ name: "Thornfield Financial Services", sector: "Financial Services", country: "United Kingdom", size: "500-999" }).returning();
      log.push("Created organisation");
    } else { log.push("Organisation already exists"); }

    // 2. Users
    let [consultant] = await db.select().from(usersTable).where(eq(usersTable.email, "fhtfc7@gmail.com"));
    if (!consultant) {
      [consultant] = await db.insert(usersTable).values({ email: "fhtfc7@gmail.com", name: "Actimise Admin", passwordHash: await hashPw("actimise2024"), role: "actimise_consultant", onboarded: true, tokenVersion: 0 }).returning();
      log.push("Created consultant user");
    } else { log.push("Consultant user already exists"); }

    let [client] = await db.select().from(usersTable).where(eq(usersTable.email, "client@demo.com"));
    if (!client) {
      [client] = await db.insert(usersTable).values({ email: "client@demo.com", name: "Sarah Thompson", passwordHash: await hashPw("client2024"), role: "client", organisationId: org.id, jobTitle: "Head of Client Operations", onboarded: true, tokenVersion: 0 }).returning();
      log.push("Created client user");
    } else { log.push("Client user already exists"); }

    // 3. Engagement
    let [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.title, "Client Onboarding Process Improvement"));
    if (!eng) {
      [eng] = await db.insert(engagementsTable).values({ title: "Client Onboarding Process Improvement", description: "End-to-end review and redesign of the retail client onboarding journey.", status: "active", currentPhase: 8, organisationId: org.id, leadConsultantId: consultant.id }).returning();
      log.push("Created engagement");
    } else {
      if (eng.currentPhase < 8) { await db.update(engagementsTable).set({ currentPhase: 8 }).where(eq(engagementsTable.id, eng.id)); }
      log.push("Engagement already exists");
    }

    // Engagement access
    const accessRows = await db.select().from(engagementAccessTable).where(eq(engagementAccessTable.engagementId, eng.id));
    if (!accessRows.some(r => r.userId === consultant.id)) {
      await db.insert(engagementAccessTable).values({ engagementId: eng.id, userId: consultant.id, role: "lead_consultant" });
    }
    if (!accessRows.some(r => r.userId === client.id)) {
      await db.insert(engagementAccessTable).values({ engagementId: eng.id, userId: client.id, role: "client_viewer" });
    }

    // Phase 1 — Discovery
    const [existingDs] = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, eng.id));
    let dsId: number;
    if (!existingDs) {
      const [ds] = await db.insert(discoverySessionsTable).values({ engagementId: eng.id, status: "complete" }).returning();
      dsId = ds.id; log.push("Created discovery session");
    } else { dsId = existingDs.id; log.push("Discovery session exists"); }

    const [existingCtx] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, eng.id));
    if (!existingCtx) {
      await db.insert(clientContextTable).values({ engagementId: eng.id, businessDescription: "Thornfield Financial Services is a mid-size UK retail bank offering current accounts, savings products, personal loans, and mortgage services to approximately 180,000 customers across the North of England.", sector: "Financial Services — Retail Banking", companySize: "500-999", geography: "United Kingdom (North of England)", targetProcess: "Retail Client Onboarding", problemStatement: "The current onboarding process takes an average of 7.4 working days end-to-end — well above the 5-day industry benchmark. 38% of applications arrive with missing documents, and the first-pass KYC rate is only 61%.", systemsInUse: "Salesforce CRM, Finacle Core Banking, DocuSign, SmartSearch KYC, Microsoft Outlook, Shared Drive", previousAttempts: "Attempted a partial digitisation in 2021 (DocuSign rollout) but adoption was inconsistent across branches.", constraints: "IT change freeze Q4 2024. Compliance must approve any changes to KYC workflow. Budget ceiling of £350k for technology investment.", successCriteria: "Reduce onboarding time to ≤5 working days. Reduce document drop-off rate to <20%. Achieve KYC first-pass rate of >80%. Improve client NPS to ≥50.", painPoints: "Manual data re-entry between systems causing errors; KYC delays averaging 3.2 days; high application drop-off during document submission (38%); inconsistent communication to clients.", knownGaps: "No digital document portal for clients. No automated SLA monitoring. No structured escalation workflow for KYC failures." } as any);
      log.push("Created client context");
    } else { log.push("Client context exists"); }

    const existingSH = await db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, eng.id));
    if (existingSH.length === 0) {
      const stakeholders = [
        { name: "Sarah Thompson", role: "Head of Client Operations", influenceLevel: "high", interestLevel: "high", stance: "champion", engagementApproach: "Lead sponsor — keep closely informed, involve in all key decisions." },
        { name: "James Hargreaves", role: "Compliance Manager", influenceLevel: "high", interestLevel: "medium", stance: "sceptic", engagementApproach: "Key gatekeeper for any KYC workflow changes. Address compliance concerns first." },
        { name: "Priya Mehta", role: "Senior KYC Analyst", influenceLevel: "medium", interestLevel: "high", stance: "champion", engagementApproach: "Subject matter expert on KYC process. Include in process mapping workshops." },
        { name: "David Chen", role: "IT Project Manager", influenceLevel: "high", interestLevel: "medium", stance: "neutral", engagementApproach: "Controls the IT delivery roadmap. Needs detailed technical specs before committing resources." },
      ];
      for (const sh of stakeholders) { await db.insert(stakeholdersTable).values({ engagementId: eng.id, ...sh }); }
      log.push(`Created ${stakeholders.length} stakeholders`);
    } else { log.push(`${existingSH.length} stakeholders exist`); }

    const existingBM = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, eng.id));
    if (existingBM.length === 0) {
      const metrics = [
        { metricName: "End-to-end onboarding time", currentValue: "7.4", unit: "working days", notes: "Average across all completed onboardings Q1–Q3 2024." },
        { metricName: "Document drop-off rate", currentValue: "38", unit: "%", notes: "% of applications that arrive with at least one missing document." },
        { metricName: "KYC first-pass rate", currentValue: "61", unit: "%", notes: "% of applications that pass KYC screening without manual escalation." },
        { metricName: "Client NPS (onboarding)", currentValue: "32", unit: "NPS score", notes: "Net Promoter Score measured via post-onboarding survey." },
        { metricName: "Data entry error rate", currentValue: "18", unit: "%", notes: "% of Finacle data entries requiring correction." },
      ];
      for (const m of metrics) { await db.insert(baselineMetricsTable).values({ engagementId: eng.id, ...m }); }
      log.push(`Created ${metrics.length} baseline metrics`);
    } else { log.push(`${existingBM.length} baseline metrics exist`); }

    // Phase 2 — Capture
    const [existingPCtx] = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, eng.id));
    if (!existingPCtx) {
      await db.insert(processContextTable).values({ engagementId: eng.id, processName: "Retail Client Onboarding", processDescription: "The end-to-end process of onboarding a new retail client from initial enquiry through to account activation.", caseObject: "Client Application", processTrigger: "New client submits onboarding enquiry form online or in branch", endState: "Client account is active and client completes first transaction", successOutcome: "Client fully onboarded within 5 working days, KYC approved, account active", teamsInvolved: "Client Services, Compliance, Operations, IT", systemsInUse: "Salesforce CRM, Finacle Core Banking, DocuSign, SmartSearch KYC, Outlook", knownPainPoints: "Manual data re-entry between systems, KYC delays averaging 3.2 days, high application drop-off during document submission (38%)", normalPathSummary: "Enquiry → Application Form → Document Collection → KYC Check → Compliance Review → Account Creation → Welcome Pack → Activation", exceptionPathSummary: "If KYC fails: escalate to senior compliance → PEP check → enhanced due diligence → decision.", inScope: "Initial enquiry, application form, document collection, KYC, compliance sign-off, account creation, welcome communication, activation", outOfScope: "Post-activation account management, product cross-sell, adviser allocation", hasExceptionPath: true, captureStatus: "active" } as any);
      log.push("Created process context");
    } else { log.push("Process context exists"); }

    const [existingSession] = await db.select().from(captureSessionsTable).where(eq(captureSessionsTable.engagementId, eng.id));
    let sessionId = existingSession?.id;
    if (!existingSession) {
      const [session] = await db.insert(captureSessionsTable).values({ engagementId: eng.id, name: "Client Services Workshop — Onboarding End-to-End", type: "manual", processAreaFocus: "Full onboarding journey: enquiry to activation", recordedByUserId: consultant.id, recordedByName: "Actimise Admin", status: "complete", sortOrder: 0 } as any).returning();
      sessionId = session.id; log.push("Created capture session");
    } else { log.push("Capture session exists"); }

    const existingSteps = await db.select().from(processStepsTable).where(and(eq(processStepsTable.engagementId, eng.id), eq(processStepsTable.layer, "asis")));
    if (existingSteps.length === 0) {
      const asisSteps = [
        { stepName: "Receive client enquiry", description: "Client submits online enquiry form or contacts branch. Form data is logged into Salesforce CRM manually.", ownerRole: "Client Services Advisor", systemTool: "Salesforce CRM", stepClass: "manual", stepType: "task", swimlane: "Client Services", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: true, painPoints: "Online form data not auto-imported to CRM; advisors manually re-key all fields (avg 12 min per application)", sortOrder: 0 },
        { stepName: "Send application pack", description: "Advisor emails the full application pack including personal details form, identification checklist, and terms & conditions.", ownerRole: "Client Services Advisor", systemTool: "Outlook, DocuSign", stepClass: "manual", stepType: "task", swimlane: "Client Services", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: true, painPoints: "Pack is a static PDF; no digital completion available for all sections.", sortOrder: 1 },
        { stepName: "Receive completed application", description: "Client returns completed forms and identity documents. Advisor checks for completeness.", ownerRole: "Client Services Advisor", systemTool: "Outlook, Shared Drive", stepClass: "manual", stepType: "task", swimlane: "Client Services", isBottleneck: true, isRework: false, isValueAdd: false, isAutomationCandidate: false, painPoints: "38% of applications arrive with missing documents. No automated chase.", sortOrder: 2 },
        { stepName: "Chase missing documents", description: "If documents are incomplete, advisor sends up to three manual chase emails at 3-day intervals.", ownerRole: "Client Services Advisor", systemTool: "Outlook", stepClass: "manual", stepType: "task", swimlane: "Client Services", isBottleneck: false, isRework: true, isValueAdd: false, isAutomationCandidate: true, painPoints: "Entirely manual, prone to being forgotten. No tracking in CRM.", sortOrder: 3 },
        { stepName: "Data entry to core banking", description: "Advisor manually re-keys all client personal details from the completed application form into the Finacle core banking system.", ownerRole: "Client Services Advisor", systemTool: "Finacle Core Banking", stepClass: "manual", stepType: "task", swimlane: "Operations", isBottleneck: true, isRework: false, isValueAdd: false, isAutomationCandidate: true, painPoints: "18% of entries contain data entry errors requiring correction. Average re-entry time 25 min per application.", sortOrder: 4 },
        { stepName: "Submit KYC check", description: "Compliance team submits client identity documents to SmartSearch KYC platform for automated screening.", ownerRole: "KYC Analyst", systemTool: "SmartSearch KYC", stepClass: "system", stepType: "task", swimlane: "Compliance", isBottleneck: true, isRework: false, isValueAdd: true, isAutomationCandidate: false, painPoints: "KYC result often arrives 1–3 days later. No SLA tracking. Analysts must poll SmartSearch manually.", sortOrder: 5 },
        { stepName: "Review KYC result", description: "KYC Analyst reviews SmartSearch result. If passed, progresses to compliance sign-off. If flagged, escalates.", ownerRole: "KYC Analyst", systemTool: "SmartSearch KYC, Outlook", stepClass: "manual", stepType: "decision", swimlane: "Compliance", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, painPoints: "39% of cases flagged for manual review. No structured escalation workflow.", sortOrder: 6 },
        { stepName: "Compliance manager sign-off", description: "Compliance Manager reviews the completed application and KYC result, then provides formal sign-off.", ownerRole: "Compliance Manager", systemTool: "Outlook, Shared Drive", stepClass: "manual", stepType: "task", swimlane: "Compliance", isBottleneck: true, isRework: false, isValueAdd: true, isAutomationCandidate: false, painPoints: "Sign-off performed via email; no audit trail. Manager often has 30+ pending sign-offs queued.", sortOrder: 7 },
        { stepName: "Create account in core banking", description: "Operations team creates the live client account in Finacle, assigns account number, and sets product configuration.", ownerRole: "Operations Analyst", systemTool: "Finacle Core Banking", stepClass: "manual", stepType: "task", swimlane: "Operations", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: true, painPoints: "Could be automated once compliance sign-off is confirmed, but currently a manual step.", sortOrder: 8 },
        { stepName: "Send welcome pack and activate", description: "Client Services sends the welcome pack and account is set to active.", ownerRole: "Client Services Advisor", systemTool: "Outlook, Finacle Core Banking", stepClass: "manual", stepType: "task", swimlane: "Client Services", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: true, painPoints: "Welcome pack is generic; no personalisation.", sortOrder: 9 },
      ];
      for (const step of asisSteps) { await db.insert(processStepsTable).values({ engagementId: eng.id, captureSessionId: sessionId ?? null, layer: "asis", aiGenerated: false, evidenceSource: "workshop", stepStatus: "confirmed", evidenceStatus: "confirmed", ...step } as any); }
      log.push(`Created ${asisSteps.length} AS-IS steps`);
    } else { log.push(`${existingSteps.length} AS-IS steps exist`); }

    const existingTobe = await db.select().from(processStepsTable).where(and(eq(processStepsTable.engagementId, eng.id), eq(processStepsTable.layer, "tobe")));
    if (existingTobe.length === 0) {
      const tobeSteps = [
        { stepName: "Digital enquiry captured automatically", description: "Online enquiry form data is automatically ingested into Salesforce CRM via API integration.", ownerRole: "System (Salesforce)", systemTool: "Salesforce CRM, Digital Form API", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 0 },
        { stepName: "Automated application pack sent", description: "CRM triggers DocuSign envelope automatically upon lead creation.", ownerRole: "System (DocuSign)", systemTool: "Salesforce CRM, DocuSign", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 1 },
        { stepName: "Document submission portal", description: "Client completes and submits all documents via secure digital portal. System performs real-time completeness check.", ownerRole: "Client (self-service)", systemTool: "Client Portal, DocuSign", stepClass: "system", stepType: "task", swimlane: "Client", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 2 },
        { stepName: "Automated document chase (if incomplete)", description: "System sends automated chase at 24h, 48h, and 72h intervals if documents remain incomplete.", ownerRole: "System (CRM automation)", systemTool: "Salesforce CRM", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: false, isAutomationCandidate: false, sortOrder: 3 },
        { stepName: "API-driven data sync to core banking", description: "Completed and validated application data is automatically synced to Finacle via API. No manual re-entry required.", ownerRole: "System (Integration Layer)", systemTool: "Finacle API, Integration Middleware", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 4 },
        { stepName: "Automated KYC submission and monitoring", description: "SmartSearch KYC is triggered automatically upon successful data sync. Webhook receives result within minutes.", ownerRole: "System (SmartSearch API)", systemTool: "SmartSearch KYC API, Integration Middleware", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 5 },
        { stepName: "Structured KYC review workflow", description: "All KYC results handled via a structured Salesforce workflow with clear SLAs, audit trail, and escalation rules.", ownerRole: "KYC Analyst", systemTool: "Salesforce CRM, SmartSearch KYC", stepClass: "manual", stepType: "decision", swimlane: "Compliance", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 6 },
        { stepName: "Digital compliance sign-off with audit trail", description: "Compliance Manager reviews and approves via structured Salesforce task. Full audit trail captured.", ownerRole: "Compliance Manager", systemTool: "Salesforce CRM", stepClass: "manual", stepType: "task", swimlane: "Compliance", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 7 },
        { stepName: "Auto-provisioned account creation", description: "Upon compliance sign-off, Finacle account creation is triggered automatically via API.", ownerRole: "System (Finacle API)", systemTool: "Finacle Core Banking API", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 8 },
        { stepName: "Personalised welcome and digital activation", description: "Automated personalised welcome email sent immediately. Follow-up SMS confirmation. NPS survey triggered at Day 5.", ownerRole: "System (CRM + Comms)", systemTool: "Salesforce CRM, Email Platform", stepClass: "system", stepType: "task", swimlane: "System", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, sortOrder: 9 },
      ];
      for (const step of tobeSteps) { await db.insert(processStepsTable).values({ engagementId: eng.id, layer: "tobe", aiGenerated: true, evidenceSource: "design_workshop", stepStatus: "confirmed", evidenceStatus: "confirmed", ...step } as any); }
      log.push(`Created ${tobeSteps.length} TO-BE steps`);
    } else { log.push(`${existingTobe.length} TO-BE steps exist`); }

    // Phase 3 — Diagnose
    const [existingAR] = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, eng.id));
    if (!existingAR) {
      await db.insert(analysisResultsTable).values({ engagementId: eng.id, inefficiencyScore: 68, inefficiencyExplanation: "The onboarding process scores 68/100 on the Actimise Inefficiency Index. The primary drivers are duplicate data entry across three systems, a 38% document incompleteness rate generating significant rework, and a sequential compliance review process that creates bottlenecks.", keyObservations: "1. Manual data re-entry between Salesforce, DocuSign, and Finacle accounts for an estimated 35% of total cycle time.\n2. The document completeness problem is upstream — clients are not given clear guidance on what is required before submission.\n3. KYC first-pass rate of 61% suggests a data quality problem at point of submission.\n4. Compliance sign-off is serialised through a single manager with no backup process.", automationOpportunities: "1. CRM-to-Finacle API integration — eliminates manual data entry\n2. Automated document completeness check with real-time client feedback portal\n3. SmartSearch KYC webhook integration — eliminates manual polling\n4. Automated chase workflow in CRM\n5. Auto-provisioning of accounts on compliance sign-off", businessCaseEstimate: "Conservative estimate: £180k–£220k annual benefit. Total estimated benefit: £220k–£280k p.a. against one-time implementation cost of £280k–£350k. Payback period: 14–18 months.", totalCycleTimeMinutes: 10656, totalHandleTimeMinutes: 4320, totalWaitTimeMinutes: 6336, valueAddRatio: 0.41, manualStepRatio: 0.70, bottleneckCount: 4, reworkCount: 2, isDraft: false } as any);
      log.push("Created analysis results");
    } else { log.push("Analysis results exist"); }

    const existingRC = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, eng.id));
    if (existingRC.length === 0) {
      const rootCauses = [
        { title: "Fragmented system landscape with no integration layer", description: "Salesforce CRM, DocuSign, and Finacle Core Banking operate as isolated silos. Client data entered in one system is not propagated automatically.", category: "system_integration", severity: "critical", confidenceLevel: "proven", impactedKpi: "End-to-end cycle time, Data entry error rate", opportunitySize: "High — eliminating manual re-entry estimated to save 25 min per case and reduce error rate from 18% to <3%.", sortOrder: 0 },
        { title: "Upstream document collection failure — no structured client guidance", description: "The application pack does not enforce document completeness before submission. Clients receive a static PDF checklist with no real-time validation.", category: "process_design", severity: "high", confidenceLevel: "proven", impactedKpi: "Document drop-off rate, End-to-end cycle time", opportunitySize: "High — a digital document portal estimated to reduce drop-off from 38% to <15%.", sortOrder: 1 },
        { title: "KYC process lacks structured escalation workflow and SLA monitoring", description: "The KYC review and escalation process is managed entirely through email and manual polling.", category: "governance", severity: "high", confidenceLevel: "proven", impactedKpi: "KYC first-pass rate, End-to-end cycle time", opportunitySize: "Medium-High — SmartSearch webhook integration is low-effort with high impact.", sortOrder: 2 },
        { title: "Compliance sign-off is single-threaded through one manager", description: "All compliance sign-offs route through the Compliance Manager as a single approver with no structured delegation.", category: "ownership_governance", severity: "medium", confidenceLevel: "proven", impactedKpi: "End-to-end cycle time, Compliance sign-off wait time", opportunitySize: "Medium — structured digital approval workflow estimated to reduce compliance sign-off wait time by 60–70%.", sortOrder: 3 },
      ];
      for (const rc of rootCauses) { await db.insert(rootCausesTable).values({ engagementId: eng.id, ...rc } as any); }
      log.push(`Created ${rootCauses.length} root causes`);
    } else { log.push(`${existingRC.length} root causes exist`); }

    // Phase 4 — Design
    const existingRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, eng.id));
    if (existingRecs.length === 0) {
      const recs = [
        { title: "Implement CRM-to-Finacle API Integration", description: "Build a real-time API integration between Salesforce CRM and Finacle Core Banking to eliminate manual data re-entry.", priority: "high", effort: "high", impact: "high", category: "automation", expectedBenefit: "Eliminate 25 min of manual data entry per case; reduce data entry error rate from 18% to <3%.", isDraft: false },
        { title: "Deploy a Digital Document Collection Portal", description: "Replace the static PDF application pack with a guided digital portal that enforces document completeness in real-time.", priority: "high", effort: "high", impact: "high", category: "digitise", expectedBenefit: "Reduce document drop-off from 38% to <15%; recover ~200 additional completions per year.", isDraft: false },
        { title: "Integrate SmartSearch KYC via Webhook API", description: "Replace manual SmartSearch polling with a server-side webhook integration. KYC results are automatically received within minutes.", priority: "high", effort: "low", impact: "high", category: "automation", expectedBenefit: "Reduce KYC stage duration from 3.2 days to <4 hours; eliminate manual polling.", isDraft: false },
        { title: "Digitalise Compliance Sign-Off with Structured Workflow", description: "Implement a Salesforce-based compliance approval workflow with delegation rules, SLA monitoring, and automated escalation.", priority: "medium", effort: "medium", impact: "medium", category: "governance", expectedBenefit: "Reduce compliance sign-off stage from avg 1.5 days to <4 hours; full audit trail for FCA.", isDraft: false },
        { title: "Automate Document Chase and Status Communications", description: "Implement automated CRM-driven chase workflow that sends personalised reminders at 24h, 48h, and 72h intervals.", priority: "medium", effort: "low", impact: "medium", category: "automation", expectedBenefit: "Eliminate manual chase process; reduce drop-off rate; improve NPS from 32 to ≥50.", isDraft: false },
      ];
      for (const r of recs) { await db.insert(recommendationsTable).values({ engagementId: eng.id, ...r } as any); }
      log.push(`Created ${recs.length} recommendations`);
    } else { log.push(`${existingRecs.length} recommendations exist`); }

    const existingTech = await db.select().from(techRecommendationsTable).where(eq(techRecommendationsTable.engagementId, eng.id));
    if (existingTech.length === 0) {
      const tech = [
        { productName: "MuleSoft Anypoint Platform", problemSolved: "API integration between Salesforce, Finacle, SmartSearch, and DocuSign.", implementationComplexity: "high", priceTier: "enterprise", businessRelevance: "Directly addresses the single largest inefficiency driver — fragmented system landscape.", isDraft: false },
        { productName: "Encompass for SmartSearch Integration", problemSolved: "Automated KYC submission and real-time result webhook integration with SmartSearch.", implementationComplexity: "low", priceTier: "mid", businessRelevance: "Addresses KYC bottleneck directly. Quick-win opportunity — can be deployed in 4–8 weeks.", isDraft: false },
      ];
      for (const t of tech) { await db.insert(techRecommendationsTable).values({ engagementId: eng.id, ...t } as any); }
      log.push(`Created ${tech.length} tech recommendations`);
    } else { log.push(`${existingTech.length} tech recommendations exist`); }

    const existingCI = await db.select().from(changeImpactsTable).where(eq(changeImpactsTable.engagementId, eng.id));
    if (existingCI.length === 0) {
      const impacts = [
        { area: "Client Services Team", description: "Advisor role shifts from data entry and manual chasing to exception management and relationship support.", impactLevel: "high", affectedRoles: "Client Services Advisors (approx. 24 FTE)", mitigationActions: "Structured role re-design workshop (Month 2). Positive framing: advisors freed to focus on complex cases." },
        { area: "Compliance Team", description: "KYC Analyst role changes from manual polling to structured exception review and quality assurance.", impactLevel: "medium", affectedRoles: "KYC Analysts (6 FTE), Compliance Manager", mitigationActions: "Compliance sign-off workflow training (Month 3). Delegation policy update required." },
        { area: "IT Department", description: "Significant new integration and portal development workload. Finacle API configuration requires specialist resource.", impactLevel: "high", affectedRoles: "IT Project Manager, 2–3 developers", mitigationActions: "Engage David Chen in Month 1 to plan around Q4 freeze. Consider external SI resource for MuleSoft." },
      ];
      for (const ci of impacts) { await db.insert(changeImpactsTable).values({ engagementId: eng.id, ...ci } as any); }
      log.push(`Created ${impacts.length} change impacts`);
    } else { log.push(`${existingCI.length} change impacts exist`); }

    // Phase 5 — Plan
    const existingRM = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, eng.id));
    if (existingRM.length === 0) {
      const roadmapItems = [
        { description: "SmartSearch KYC webhook integration", phase: "quick_wins", owner: "IT / David Chen", timeline: "Weeks 1–4", impactLevel: "high", effortLevel: "low", status: "completed", sortOrder: 0 },
        { description: "Automated CRM document chase workflow", phase: "quick_wins", owner: "IT / Salesforce Admin", timeline: "Weeks 3–6", impactLevel: "medium", effortLevel: "low", status: "completed", sortOrder: 1 },
        { description: "Digital compliance sign-off workflow (Salesforce)", phase: "quick_wins", owner: "IT / Compliance", timeline: "Weeks 5–10", impactLevel: "medium", effortLevel: "medium", status: "in_progress", sortOrder: 2 },
        { description: "MuleSoft CRM-to-Finacle API integration", phase: "structural_changes", owner: "IT / MuleSoft SI Partner", timeline: "Months 3–7", impactLevel: "high", effortLevel: "high", status: "planned", sortOrder: 3 },
        { description: "Digital document collection portal", phase: "structural_changes", owner: "IT / Product", timeline: "Months 4–9", impactLevel: "high", effortLevel: "high", status: "planned", sortOrder: 4 },
        { description: "Personalised welcome automation and NPS trigger", phase: "optimisation", owner: "Client Services / CRM Team", timeline: "Month 8", impactLevel: "medium", effortLevel: "low", status: "planned", sortOrder: 5 },
      ];
      for (const item of roadmapItems) { await db.insert(roadmapItemsTable).values({ engagementId: eng.id, ...item } as any); }
      log.push(`Created ${roadmapItems.length} roadmap items`);
    } else { log.push(`${existingRM.length} roadmap items exist`); }

    const existingRisks = await db.select().from(risksTable).where(eq(risksTable.engagementId, eng.id));
    if (existingRisks.length === 0) {
      const risks = [
        { title: "IT Q4 change freeze delays CRM-Finacle integration", description: "The IT department has a mandated change freeze from October–December 2024.", category: "delivery", likelihood: 3, impact: 4, riskScore: 12, mitigationAction: "Accelerate MuleSoft vendor selection to Month 1.", owner: "Sarah Thompson", status: "open" },
        { title: "Compliance Manager (James Hargreaves) blocks KYC workflow changes", description: "James Hargreaves has expressed scepticism about changes to the KYC and compliance sign-off process.", category: "stakeholder", likelihood: 2, impact: 5, riskScore: 10, mitigationAction: "Share compliance workflow design with James in Month 1.", owner: "Sarah Thompson / Actimise", status: "open" },
        { title: "Finacle API licencing constraints", description: "Finacle Core Banking may not support the required API endpoints under the current licencing agreement.", category: "technical", likelihood: 2, impact: 3, riskScore: 6, mitigationAction: "IT to confirm Finacle API licencing terms with vendor by end of Month 1.", owner: "David Chen", status: "open" },
      ];
      for (const r of risks) { await db.insert(risksTable).values({ engagementId: eng.id, ...r } as any); }
      log.push(`Created ${risks.length} risks`);
    } else { log.push(`${existingRisks.length} risks exist`); }

    const existingDec = await db.select().from(decisionsTable).where(eq(decisionsTable.engagementId, eng.id));
    if (existingDec.length === 0) {
      const decisions = [
        { decision: "MuleSoft selected as the integration platform over Azure Integration Services and Boomi", rationale: "MuleSoft provides pre-built Finacle and Salesforce connectors, reducing implementation risk and timeline.", decisionMaker: "Sarah Thompson / David Chen", relatedPhase: 5 },
        { decision: "Phase implementation in two tracks: Quick Wins (Weeks 1–10) and Structural Changes (Months 3–9)", rationale: "Sequencing to deliver quick wins first provides visible early value and builds stakeholder confidence.", decisionMaker: "Sarah Thompson / James Hargreaves / David Chen", relatedPhase: 5 },
      ];
      for (const d of decisions) { await db.insert(decisionsTable).values({ engagementId: eng.id, ...d } as any); }
      log.push(`Created ${decisions.length} decisions`);
    } else { log.push(`${existingDec.length} decisions exist`); }

    const existingSM = await db.select().from(successMetricsTable).where(eq(successMetricsTable.engagementId, eng.id));
    if (existingSM.length === 0) {
      const metrics = [
        { metricName: "End-to-end onboarding time", currentValue: "7.4", targetValue: "≤5", unit: "working days", deadline: "Month 9" },
        { metricName: "Document drop-off rate", currentValue: "38%", targetValue: "<15%", unit: "%", deadline: "Month 6" },
        { metricName: "KYC first-pass rate", currentValue: "61%", targetValue: ">80%", unit: "%", deadline: "Month 3" },
        { metricName: "Client NPS (onboarding)", currentValue: "32", targetValue: "≥50", unit: "NPS", deadline: "Month 12" },
        { metricName: "Data entry error rate", currentValue: "18%", targetValue: "<3%", unit: "%", deadline: "Month 8" },
      ];
      for (const m of metrics) { await db.insert(successMetricsTable).values({ engagementId: eng.id, ...m } as any); }
      log.push(`Created ${metrics.length} success metrics`);
    } else { log.push(`${existingSM.length} success metrics exist`); }

    // Phase 6 — Enable
    const existingSOP = await db.select().from(sopEntriesTable).where(eq(sopEntriesTable.engagementId, eng.id));
    if (existingSOP.length === 0) {
      const sops = [
        { stepName: "Digital Document Collection Portal — Advisor Guidance", purpose: "Define the standard process for guiding clients through the digital document submission portal.", scope: "All new retail client onboarding applications submitted via the digital portal.", procedure: "1. Verify client receives portal invitation.\n2. If client reports not receiving invitation: re-send via CRM.\n3. Monitor portal completion dashboard. At 24h/48h/72h: automated chase emails sent by system.\n4. If client submits with exceptions: review exception in CRM.\n5. At 7 days without completion: CRM triggers abandonment workflow.", isDraft: false },
        { stepName: "KYC Result Processing — Structured Escalation Workflow", purpose: "Define the standard process for reviewing KYC results received via webhook.", scope: "All KYC results received from SmartSearch KYC system via webhook integration.", procedure: "1. Review KYC task in Salesforce compliance dashboard.\n2. PASS: Update application status to KYC Cleared.\n3. STANDARD FAIL: Request client resubmission via portal.\n4. PEP/SANCTIONS FLAG: Immediately escalate to Compliance Manager.\n5. EDD REQUIRED: Assign EDD task to Tier 2 Analyst.", isDraft: false },
      ];
      for (const sop of sops) { await db.insert(sopEntriesTable).values({ engagementId: eng.id, ...sop } as any); }
      log.push(`Created ${sops.length} SOP entries`);
    } else { log.push(`${existingSOP.length} SOP entries exist`); }

    const [existingGov] = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, eng.id));
    if (!existingGov) {
      await db.insert(governanceModelTable).values({ engagementId: eng.id, processOwner: "Head of Client Operations — Sarah Thompson", reviewCadence: "Monthly KPI review (first Monday of each month). Quarterly deep-dive with Compliance Manager.", kpis: "1. End-to-end onboarding time (target: ≤5 days)\n2. Document completeness rate (target: >85%)\n3. KYC first-pass rate (target: >80%)\n4. Client NPS (target: ≥50)\n5. Data entry error rate (target: <3%)", governanceStructure: "Process Owner: Sarah Thompson. KPI Reporting: CRM Dashboard — automated monthly report. Compliance Oversight: James Hargreaves — quarterly review.", isDraft: false } as any);
      log.push("Created governance model");
    } else { log.push("Governance model exists"); }

    const existingTM = await db.select().from(trainingMaterialsTable).where(eq(trainingMaterialsTable.engagementId, eng.id));
    if (existingTM.length === 0) {
      const training = [
        { role: "Client Services Advisor", type: "quick_reference", title: "New Onboarding Process — Quick Reference Guide", content: "## What's Changed\n\n**BEFORE:** You manually re-entered client data into Finacle. You chased missing documents by email.\n\n**NOW:** Data flows automatically. The system sends document chases. You get real-time KYC status in your CRM dashboard.\n\n## Your New Day-to-Day\n\n1. **Enquiry received** → System auto-creates CRM lead and sends portal invite.\n2. **Document submission** → Monitor your dashboard. System sends automated chases.\n3. **KYC submitted automatically** → Result appears in CRM within 4 hours.\n4. **Account created** → System provisions account in Finacle automatically.", isDraft: false },
        { role: "KYC Analyst", type: "process_guide", title: "Structured KYC Review — Salesforce Compliance Workflow Guide", content: "## Key Change\n\nYou no longer need to manually check SmartSearch. KYC results arrive automatically in your Salesforce compliance dashboard.\n\n## Your Workflow\n\n### For PASS results:\n1. Open KYC Review task in Salesforce\n2. Verify result summary matches client record\n3. Click 'Confirm KYC Clear'\n\n### For PEP / SANCTIONS FLAG:\n1. **Do not proceed without Compliance Manager authorisation**\n2. Click 'Escalate — PEP/Sanctions' in Salesforce\n3. SLA: Manager must be notified within **1 hour**", isDraft: false },
      ];
      for (const t of training) { await db.insert(trainingMaterialsTable).values({ engagementId: eng.id, ...t } as any); }
      log.push(`Created ${training.length} training materials`);
    } else { log.push(`${existingTM.length} training materials exist`); }

    // Phase 7 — Implement
    const existingIssues = await db.select().from(issuesTable).where(eq(issuesTable.engagementId, eng.id));
    if (existingIssues.length === 0) {
      const issues = [
        { title: "SmartSearch webhook SSL certificate mismatch", description: "SmartSearch webhook delivery failing due to SSL certificate mismatch on the Thornfield integration middleware endpoint.", status: "resolved", owner: "David Chen (IT PM)" },
        { title: "Salesforce compliance workflow — delegation rule not applying to EDD cases", description: "The delegation rule for Compliance Manager absence is not routing EDD cases to the designated backup.", status: "resolved", owner: "Salesforce Admin / James Hargreaves" },
        { title: "Document portal: mobile upload failure on iOS Safari", description: "Clients using Safari on iPhone are unable to upload documents via the portal — file picker fails silently.", status: "open", owner: "IT / Digital Portal Team" },
      ];
      for (const issue of issues) { await db.insert(issuesTable).values({ engagementId: eng.id, ...issue } as any); }
      log.push(`Created ${issues.length} implementation issues`);
    } else { log.push(`${existingIssues.length} implementation issues exist`); }

    // Phase 8 — Measure
    const existingPIR = await db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, eng.id));
    if (existingPIR.length === 0) {
      await db.insert(postImplReviewsTable).values({ engagementId: eng.id, reviewPeriod: "Day 90 Review", reviewDate: "2025-03-15", actualMetrics: "End-to-end onboarding time: 5.8 days (↓ from 7.4). KYC first-pass rate: 78% (↑ from 61%). Document drop-off rate: 22% (↓ from 38%). Client NPS: 44 (↑ from 32).", whatIsWorking: "1. KYC webhook integration — KYC stage duration down from 3.2 days to 6 hours.\n2. Automated document chase workflow has significantly reduced advisor manual workload.\n3. Salesforce compliance sign-off dashboard has improved visibility.\n4. Client feedback on digital portal is strongly positive.", whatIsNotWorking: "1. iOS Safari document upload issue — affecting mobile users.\n2. MuleSoft integration delayed to Month 9 due to IT change freeze.\n3. Document portal not yet fully rolled out — only 40% of onboardings using digital portal.", adjustmentsRequired: "1. Prioritise iOS Safari fix — target resolution by Week 2.\n2. Increase digital portal rollout pace — target 90% adoption by end of Month 6." } as any);
      log.push("Created post-implementation review");
    } else { log.push("Post-implementation review exists"); }

    const [existingROI] = await db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, eng.id));
    if (!existingROI) {
      await db.insert(roiSummaryTable).values({ engagementId: eng.id, actualImprovementAchieved: "Cycle time reduced from 7.4 to 5.8 working days (22% reduction at Day 90). KYC stage reduced from 3.2 days to 6 hours (81% reduction).", costAvoided: 142000, timeSaved: 2640, implementationCost: 285000, engagementCost: 68000, roiPercentage: -60, roiNarrative: "At Day 90, the programme has delivered £142k of annualised cost avoidance. Full ROI achievement (estimated 14–18 month payback) is contingent on delivery of the CRM-Finacle API integration." } as any);
      log.push("Created ROI summary");
    } else { log.push("ROI summary exists"); }

    const existingMR = await db.select().from(measureReportsTable).where(eq(measureReportsTable.engagementId, eng.id));
    if (existingMR.length === 0) {
      await db.insert(measureReportsTable).values({ engagementId: eng.id, isDraft: false, content: `# Client Onboarding Process Improvement — Day 90 Measurement Report\n\n**Prepared by:** Actimise Process Intelligence\n**Client:** Thornfield Financial Services\n**Report Date:** 15 March 2025\n\n---\n\n## Executive Summary\n\nThe programme has delivered significant improvements within its first 90 days. The SmartSearch KYC webhook integration reduced KYC stage duration by 81%, from 3.2 working days to 6 hours.\n\n## Key Metrics at Day 90\n\n| Metric | Baseline | Day 90 Actual | Target | Status |\n|---|---|---|---|---|\n| End-to-end onboarding time | 7.4 days | 5.8 days | ≤5 days | 🟡 On trajectory |\n| KYC first-pass rate | 61% | 78% | >80% | 🟡 On trajectory |\n| Document drop-off rate | 38% | 22% | <15% | 🟡 On trajectory |\n| Client NPS (onboarding) | 32 | 44 | ≥50 | 🟡 On trajectory |\n| Data entry error rate | 18% | 14% | <3% | 🔴 Below trajectory (CRM-Finacle integration pending) |\n\n---\n\n*Report prepared using Actimise Process Intelligence Platform.*` } as any);
      log.push("Created measure report");
    } else { log.push("Measure report exists"); }

    res.json({
      ok: true,
      message: "Demo seed complete — Thornfield Financial Services (8-phase engagement)",
      details: {
        organisation: "Thornfield Financial Services",
        engagement: "Client Onboarding Process Improvement",
        credentials: {
          consultant: { email: "fhtfc7@gmail.com", password: "actimise2024" },
          client: { email: "client@demo.com", password: "client2024" },
        },
        log,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/settings/security-status", requireAdmin, async (_req, res): Promise<void> => {
  const checks: Array<{
    label: string;
    detail: string;
    status: "active" | "warning" | "error";
    note?: string;
  }> = [];

  // 1. Data Encryption — verify ENCRYPTION_KEY validity and round-trip
  (() => {
    const key = process.env.ENCRYPTION_KEY ?? "";
    if (key.length !== 64 || !/^[0-9a-fA-F]+$/.test(key)) {
      checks.push({
        label: "Data Encryption",
        detail: "AES-256-GCM at rest for all client data",
        status: "error",
        note: "ENCRYPTION_KEY is missing or invalid — sensitive data is NOT encrypted at rest.",
      });
      return;
    }
    // Round-trip test
    try {
      const keyBuf = Buffer.from(key, "hex");
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", keyBuf, iv);
      const enc = Buffer.concat([cipher.update("test", "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      const decipher = crypto.createDecipheriv("aes-256-gcm", keyBuf, iv);
      decipher.setAuthTag(tag);
      const dec = Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
      if (dec !== "test") throw new Error("round-trip mismatch");
      checks.push({
        label: "Data Encryption",
        detail: "AES-256-GCM at rest for all client data",
        status: "active",
        note: "ENCRYPTION_KEY verified — round-trip encrypt/decrypt passed.",
      });
    } catch {
      checks.push({
        label: "Data Encryption",
        detail: "AES-256-GCM at rest for all client data",
        status: "error",
        note: "ENCRYPTION_KEY is set but failed the round-trip test.",
      });
    }
  })();

  // 2. Authentication — SESSION_SECRET strength check
  (() => {
    const secret = process.env.SESSION_SECRET ?? "";
    const weakFallback = "actimise-dev-secret-key-change-in-production";
    if (!secret || secret === weakFallback) {
      checks.push({
        label: "Authentication",
        detail: "JWT with 7-day expiry, bcrypt password hashing",
        status: process.env.NODE_ENV === "production" ? "error" : "warning",
        note: process.env.NODE_ENV === "production"
          ? "SESSION_SECRET is not set — JWT signing is insecure."
          : "SESSION_SECRET is using the weak development fallback. Set it before deploying.",
      });
      return;
    }
    if (secret.length < 32) {
      checks.push({
        label: "Authentication",
        detail: "JWT with 7-day expiry, bcrypt password hashing",
        status: "warning",
        note: `SESSION_SECRET is set but short (${secret.length} chars). Recommend 32+ characters.`,
      });
      return;
    }
    checks.push({
      label: "Authentication",
      detail: "JWT with 7-day expiry, bcrypt password hashing",
      status: "active",
      note: `SESSION_SECRET is set (${secret.length} chars). JWT signing and bcrypt hashing active.`,
    });
  })();

  // 3. Transport Security — TLS via production frontend/API domains
(() => {
  const publicAppUrl = process.env.PUBLIC_APP_URL ?? process.env.APP_URL ?? "";
  const publicApiUrl = process.env.PUBLIC_API_URL ?? "";
  const inProd = process.env.NODE_ENV === "production";

  const hasHttpsAppUrl = publicAppUrl.startsWith("https://");
  const hasHttpsApiUrl = publicApiUrl.startsWith("https://");

  if (!inProd) {
    checks.push({
      label: "Transport Security",
      detail: "TLS enforced on all production connections",
      status: "warning",
      note: "Running in development mode. Local HTTP is acceptable for testing, but production must use HTTPS.",
    });
    return;
  }

  if (hasHttpsAppUrl && hasHttpsApiUrl) {
    checks.push({
      label: "Transport Security",
      detail: "TLS enforced on all production connections",
      status: "active",
      note: `Production URLs are HTTPS: app=${publicAppUrl}, api=${publicApiUrl}.`,
    });
  } else {
    checks.push({
      label: "Transport Security",
      detail: "TLS enforced on all production connections",
      status: "warning",
      note: "PUBLIC_APP_URL and PUBLIC_API_URL should both be set to HTTPS production domains before launch.",
    });
  }
})();

  // 4. Access Control — verify DB is reachable (RBAC depends on it)
  try {
    await db.select({ id: usersTable.id }).from(usersTable).limit(1);
    checks.push({
      label: "Access Control",
      detail: "Role-based access (Admin / Consultant / Client Owner / Viewer)",
      status: "active",
      note: "Database reachable — JWT token-version revocation and RBAC middleware are active.",
    });
  } catch {
    checks.push({
      label: "Access Control",
      detail: "Role-based access (Admin / Consultant / Client Owner / Viewer)",
      status: "error",
      note: "Database unreachable — token revocation checks cannot be performed.",
    });
  }

  res.json({ checks, checkedAt: new Date().toISOString() });
});

export default router;
