import { Router, json as expressJson } from "express";
import { db } from "@workspace/db";
import {
  engagementsTable,
  clientContextTable,
  marketResearchTable,
  processStepsTable,
  recommendationsTable,
  techRecommendationsTable,
  rootCausesTable,
  analysisResultsTable,
  changeImpactsTable,
  tobeIterationsTable,
  processContextTable,
  artefactReleasesTable,
  engagementAccessTable,
  usersTable,
  measureReportsTable,
} from "@workspace/db";
import { eq, and, asc } from "drizzle-orm";
import { requireAuth, requireConsultant, requireEngagementAccess } from "../lib/auth";
import { decryptFields, decryptMany } from "../lib/crypto";
import { asyncRoute } from "../lib/router";
import { isClientVisible, getDefaultArtefactPolicy } from "../lib/release-policy";
import { logActivity } from "../lib/activity";
import { sendReportReadyNotification } from "../lib/email";
import { postToSlack, getNotifySettings } from "../lib/slack";

const router = Router();

const APP_URL = process.env.APP_URL ?? (process.env.REPLIT_DEV_DOMAIN
  ? `https://${process.env.REPLIT_DEV_DOMAIN}`
  : "https://actimise.replit.app");

router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const STEP_FIELDS = ["stepName","description","painPoints","inputs","outputs"] as const;
const CTX_FIELDS = ["businessDescription","sector","companySize","geography","targetProcess","problemStatement","systemsInUse","previousAttempts","constraints","successCriteria","painPoints"] as const;
const RESEARCH_FIELDS = ["sectorBenchmarks","bestPractices","regulatoryContext","technologyLandscape"] as const;
const ANALYSIS_FIELDS = ["inefficiencyExplanation","keyObservations","automationOpportunities","businessCaseEstimate","benchmarkComparison","dataQualityWarning","technicalDetail"] as const;
const REC_FIELDS = ["title","description","expectedBenefit","affectedSteps"] as const;
const TECH_FIELDS = ["productName","problemSolved","integrationConsiderations","alternatives"] as const;
const RC_FIELDS = ["title","description","whyChain","linkedSteps"] as const;
const CI_FIELDS = ["area","description","affectedRoles","mitigationActions"] as const;

async function getReportRelease(engId: number) {
  const [release] = await db
    .select()
    .from(artefactReleasesTable)
    .where(and(
      eq(artefactReleasesTable.engagementId, engId),
      eq(artefactReleasesTable.artefactType, "report"),
      eq(artefactReleasesTable.artefactId, engId),
    ));
  return release ?? null;
}

// ── GET /report/:engId/status ─────────────────────────────────────────────────
// Returns whether the report has been released to the client.
router.get("/report/:engId/status", asyncRoute(async (req, res) => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const user = req.user!;
  const isConsultant = user.role === "actimise_admin" || user.role === "actimise_consultant";
  if (isConsultant) {
    const release = await getReportRelease(engId);
    res.json({ released: release ? isClientVisible(null, release) : false, release: release ?? null });
    return;
  }
  const release = await getReportRelease(engId);
  res.json({ released: release ? isClientVisible(null, release) : false });
}));

// ── POST /report/:engId/deliver ───────────────────────────────────────────────
// Consultant: releases the final report to the client portal and emails them.
router.post("/report/:engId/deliver", requireConsultant, asyncRoute(async (req, res) => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const user = req.user!;

  const [eng] = await db.select({ id: engagementsTable.id, title: engagementsTable.title })
    .from(engagementsTable).where(eq(engagementsTable.id, engId));
  if (!eng) { res.status(404).json({ error: "Engagement not found" }); return; }

  await db
    .insert(artefactReleasesTable)
    .values({
      engagementId: engId,
      artefactType: "report",
      artefactId: engId,
      status: "released",
      visibility: "client",
      ...getDefaultArtefactPolicy("report"),
      releasedAt: new Date(),
      releasedBy: user.userId,
      revokedAt: null,
      revokedBy: null,
    })
    .onConflictDoUpdate({
      target: [artefactReleasesTable.engagementId, artefactReleasesTable.artefactType, artefactReleasesTable.artefactId],
      set: {
        status: "released",
        visibility: "client",
        releasedAt: new Date(),
        releasedBy: user.userId,
        revokedAt: null,
        revokedBy: null,
        updatedAt: new Date(),
      },
    });

  const [userRow] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, user.userId));
  await logActivity({
    engagementId: engId,
    userId: user.userId,
    userName: userRow?.name ?? user.email,
    action: "artefact_released",
    detail: `Final report delivered to client portal for "${eng.title}"`,
  });

  // Notify all client-role users on this engagement by email
  const accessRows = await db
    .select({ userId: engagementAccessTable.userId })
    .from(engagementAccessTable)
    .where(eq(engagementAccessTable.engagementId, engId));

  for (const row of accessRows) {
    const [clientUser] = await db
      .select({ email: usersTable.email, name: usersTable.name, role: usersTable.role })
      .from(usersTable).where(eq(usersTable.id, row.userId));
    if (clientUser && (clientUser.role === "client" || clientUser.role === "client_viewer")) {
      sendReportReadyNotification({
        toEmail: clientUser.email,
        toName: clientUser.name ?? clientUser.email,
        engagementTitle: eng.title,
        reportType: "Final Process Improvement Report",
        portalUrl: `${APP_URL}/portal/engagement/${engId}/report`,
      }).catch(() => {});
    }
  }

  // Slack notification
  const settings = await getNotifySettings();
  if (settings.notifySlackPhaseAdvancement) {
    postToSlack(`📄 *Final report delivered* — "${eng.title}" is now visible to the client portal.`).catch(() => {});
  }

  const release = await getReportRelease(engId);
  res.json({ success: true, release });
}));

// ── POST /report/:engId/revoke ────────────────────────────────────────────────
// Consultant: pulls the report back from the client portal.
router.post("/report/:engId/revoke", requireConsultant, asyncRoute(async (req, res) => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const user = req.user!;

  await db
    .insert(artefactReleasesTable)
    .values({
      engagementId: engId,
      artefactType: "report",
      artefactId: engId,
      status: "reviewed",
      visibility: "internal",
      ...getDefaultArtefactPolicy("report"),
      revokedAt: new Date(),
      revokedBy: user.userId,
    })
    .onConflictDoUpdate({
      target: [artefactReleasesTable.engagementId, artefactReleasesTable.artefactType, artefactReleasesTable.artefactId],
      set: {
        status: "reviewed",
        visibility: "internal",
        revokedAt: new Date(),
        revokedBy: user.userId,
        updatedAt: new Date(),
      },
    });

  const [userRow] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, user.userId));
  await logActivity({
    engagementId: engId,
    userId: user.userId,
    userName: userRow?.name ?? user.email,
    action: "artefact_revoked",
    detail: `Final report withdrawn from client portal`,
  });

  res.json({ success: true });
}));

// ── POST /report/:engId/override ─────────────────────────────────────────────
// Consultant uploads a custom report file (PDF, DOCX, etc.) as base64.
// Once uploaded, clients see a download button instead of (or alongside) the AI report.
router.post("/report/:engId/override", expressJson({ limit: "20mb" }), requireConsultant, asyncRoute(async (req, res) => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { base64, fileName, mimeType } = req.body as {
    base64: string;
    fileName: string;
    mimeType: string;
  };
  if (!base64 || !fileName) {
    res.status(400).json({ error: "base64 and fileName are required" });
    return;
  }
  // Validate size: ~10 MB max (base64 is ~1.33x raw, so 10 MB raw → ~13.3 MB base64)
  if (base64.length > 14_000_000) {
    res.status(413).json({ error: "File too large — maximum 10 MB" });
    return;
  }

  const [existing] = await db.select({ id: measureReportsTable.id })
    .from(measureReportsTable)
    .where(eq(measureReportsTable.engagementId, engId));

  const overrideData = {
    overrideBase64: base64,
    overrideFileName: fileName,
    overrideMimeType: mimeType ?? "application/octet-stream",
    overrideUploadedAt: new Date(),
  };

  if (existing) {
    await db.update(measureReportsTable)
      .set(overrideData)
      .where(eq(measureReportsTable.id, existing.id));
  } else {
    // No AI-generated report yet — create a stub record so we can store the override
    await db.insert(measureReportsTable)
      .values({ engagementId: engId, content: "", isDraft: true, ...overrideData });
  }

  res.json({ success: true, fileName, mimeType });
}));

// ── DELETE /report/:engId/override ───────────────────────────────────────────
// Removes the custom report override, reverting to the AI-generated report.
router.delete("/report/:engId/override", requireConsultant, asyncRoute(async (req, res) => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  await db.update(measureReportsTable)
    .set({ overrideBase64: null, overrideFileName: null, overrideMimeType: null, overrideUploadedAt: null })
    .where(eq(measureReportsTable.engagementId, engId));
  res.json({ success: true });
}));

// ── GET /report/:engId/override-file ─────────────────────────────────────────
// Serves the uploaded custom report file for download.
router.get("/report/:engId/override-file", requireAuth, asyncRoute(async (req, res) => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const user = req.user!;
  const isConsultant = user.role === "actimise_admin" || user.role === "actimise_consultant";

  // Clients must have a released report to download
  if (!isConsultant) {
    const release = await getReportRelease(engId);
    if (!isClientVisible(null, release)) {
      res.status(423).json({ locked: true });
      return;
    }
  }

  const [report] = await db.select({
    overrideBase64: measureReportsTable.overrideBase64,
    overrideFileName: measureReportsTable.overrideFileName,
    overrideMimeType: measureReportsTable.overrideMimeType,
  }).from(measureReportsTable).where(eq(measureReportsTable.engagementId, engId));

  if (!report?.overrideBase64) {
    res.status(404).json({ error: "No custom report file uploaded" });
    return;
  }

  const buffer = Buffer.from(report.overrideBase64, "base64");
  const mime = report.overrideMimeType ?? "application/octet-stream";
  const safeName = (report.overrideFileName ?? "report").replace(/[^a-zA-Z0-9._-]/g, "_");

  res.setHeader("Content-Type", mime);
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  res.setHeader("Content-Length", buffer.length);
  res.send(buffer);
}));

// ── GET /report/:engId ────────────────────────────────────────────────────────
router.get("/report/:engId", requireAuth, asyncRoute(async (req, res) => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const user = req.user!;
  const isConsultant = user.role === "actimise_admin" || user.role === "actimise_consultant";

  // If the requester is a client, check the report release gate
  if (!isConsultant) {
    const release = await getReportRelease(engId);
    if (!isClientVisible(null, release)) {
      res.status(423).json({ locked: true, message: "The final report has not yet been published. Your consultant will notify you when it is ready." });
      return;
    }
  }

  const [
    [engagement],
    [rawContext],
    [rawMarketResearch],
    [rawAnalysis],
    rawAsiSteps,
    rawTobeSteps,
    rawRecommendations,
    rawTechRecommendations,
    rawRootCauses,
    rawChangeImpacts,
    tobeIterations,
    [processCtx],
    [reportRow],
  ] = await Promise.all([
    db.select().from(engagementsTable).where(eq(engagementsTable.id, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId)),
    db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
    db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
      .orderBy(asc(processStepsTable.sortOrder)),
    db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")))
      .orderBy(asc(processStepsTable.sortOrder)),
    db.select().from(recommendationsTable)
      .where(eq(recommendationsTable.engagementId, engId))
      .orderBy(asc(recommendationsTable.createdAt)),
    db.select().from(techRecommendationsTable)
      .where(eq(techRecommendationsTable.engagementId, engId)),
    db.select().from(rootCausesTable)
      .where(eq(rootCausesTable.engagementId, engId)),
    db.select().from(changeImpactsTable)
      .where(eq(changeImpactsTable.engagementId, engId)),
    db.select().from(tobeIterationsTable)
      .where(eq(tobeIterationsTable.engagementId, engId))
      .orderBy(asc(tobeIterationsTable.versionNumber)),
    db.select({ selectedApproach: processContextTable.selectedApproach }).from(processContextTable).where(eq(processContextTable.engagementId, engId)),
    db.select({
      overrideFileName: measureReportsTable.overrideFileName,
      overrideMimeType: measureReportsTable.overrideMimeType,
      overrideUploadedAt: measureReportsTable.overrideUploadedAt,
    }).from(measureReportsTable).where(eq(measureReportsTable.engagementId, engId)),
  ]);

  if (!engagement) { res.status(404).json({ error: "Engagement not found" }); return; }

  const context = rawContext ? decryptFields(rawContext, CTX_FIELDS) : null;
  const marketResearch = rawMarketResearch ? decryptFields(rawMarketResearch, RESEARCH_FIELDS) : null;
  const analysis = rawAnalysis ? decryptFields(rawAnalysis, ANALYSIS_FIELDS) : null;
  const asiSteps = decryptMany(rawAsiSteps, STEP_FIELDS);
  const tobeSteps = decryptMany(rawTobeSteps, STEP_FIELDS);
  const recommendations = decryptMany(rawRecommendations, REC_FIELDS);
  const techRecommendations = decryptMany(rawTechRecommendations, TECH_FIELDS);
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);
  const changeImpacts = decryptMany(rawChangeImpacts, CI_FIELDS);

  const bottlenecks = asiSteps.filter(s => s.isBottleneck);
  const reworkSteps = asiSteps.filter(s => s.isRework);
  const automationCandidates = asiSteps.filter(s => s.isAutomationCandidate);
  const tobeAutoCount = tobeSteps.filter(s => s.isAutomationCandidate).length;
  const highPriorityRecs = recommendations.filter(r => (r as any).priority === "high").length;

  const stats = {
    asiStepCount: asiSteps.length,
    tobeStepCount: tobeSteps.length,
    stepsEliminated: Math.max(0, asiSteps.length - tobeSteps.length),
    bottleneckCount: bottlenecks.length,
    reworkCount: reworkSteps.length,
    automationCandidateCount: automationCandidates.length,
    tobeAutoCount,
    recommendationCount: recommendations.length,
    highPriorityRecs,
    hasTobeMap: tobeSteps.length > 0,
    hasMarketResearch: !!marketResearch,
  };

  res.json({
    engagement,
    context: context ?? null,
    marketResearch: marketResearch ?? null,
    analysis: analysis ?? null,
    asiSteps,
    tobeSteps,
    recommendations,
    techRecommendations,
    rootCauses,
    changeImpacts,
    tobeIterations,
    stats,
    selectedApproach: processCtx?.selectedApproach ?? null,
    generatedAt: new Date().toISOString(),
    // Custom report override metadata (no base64 here — client downloads via override-file endpoint)
    hasOverride: !!(reportRow?.overrideFileName),
    overrideFileName: reportRow?.overrideFileName ?? null,
    overrideMimeType: reportRow?.overrideMimeType ?? null,
    overrideUploadedAt: reportRow?.overrideUploadedAt ?? null,
  });
}));

export default router;
