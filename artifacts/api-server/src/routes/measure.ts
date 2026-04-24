import { Router } from "express";
import { db } from "@workspace/db";
import {
  postImplReviewsTable,
  roiSummaryTable,
  measureReportsTable,
  baselineMetricsTable,
  roadmapItemsTable,
  recommendationsTable,
  clientContextTable,
  processStepsTable,
  clientIssuesTable,
  engagementsTable,
  engagementAccessTable,
  usersTable,
  rootCausesTable,
  analysisResultsTable,
  artefactReleasesTable,
  organisationsTable,
} from "@workspace/db";
import { eq, asc, desc, count, and } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { isClientVisible } from "../lib/release-policy";
import { sendReportReadyNotification } from "../lib/email";
import { generateText, extractJsonObject } from "../lib/ai";
import { checkAiRateLimit } from "../lib/ai-rate-limit";
import { fetchSelectedApproach, buildApproachBlock, markPhaseGeneratedApproach } from "../lib/approach";
import { CreatePostImplReviewBody } from "@workspace/api-zod";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const REVIEW_FIELDS = ["actualMetrics","whatIsWorking","whatIsNotWorking","adjustmentsRequired","implementationFeedback","metricActuals","rootCauseResolutions","consultantNotes"] as const;
const ROI_FIELDS = ["actualImprovementAchieved","roiNarrative","rootCauseResolutionSummary"] as const;
const RC_FIELDS = ["title","description","opportunitySize","expectedKpiEffect","severity","rootCauseCategory"] as const;
const ANALYSIS_FIELDS = ["inefficiencyExplanation","businessCaseEstimate","benchmarkComparison","totalCycleTimeMinutes","totalHandleTimeMinutes","manualStepRatio","bottleneckCount","reworkCount"] as const;
const REPORT_FIELDS = ["content"] as const;
const METRIC_FIELDS = ["metricName","currentValue","notes"] as const;
const ROADMAP_FIELDS = ["description","owner","timeline","dependencies"] as const;
const REC_FIELDS = ["title","description","expectedBenefit","affectedSteps"] as const;
const CTX_FIELDS = [
  "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
  "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps",
  "processTrigger","processEndState","processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact",
  "programSponsor","accountableOwner","captureSessionCandidates","regulatoryContext","knownResistors",
  "integrationGaps","businessCaseReadiness","scopeInScope","scopeOutOfScope","scopeBoundaryNotes",
] as const;

router.get("/measure/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const user = req.user!;
  const isConsultant = ["actimise_admin","actimise_consultant"].includes(user.role);

  const [reviews, [roiSummary], reports, baselineMetrics, roadmapItems, rawRootCausesGet] = await Promise.all([
    db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId)).orderBy(asc(postImplReviewsTable.reviewDate)),
    db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId)),
    db.select().from(measureReportsTable).where(eq(measureReportsTable.engagementId, engId)).orderBy(desc(measureReportsTable.generatedAt)),
    db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
    db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
  ]);

  let filteredReports = reports;
  // eslint-disable-next-line prefer-const
  let filteredRoiSummary: typeof roiSummary | null = roiSummary ?? null;
  if (!isConsultant) {
    const [eng, releases] = await Promise.all([
      db.select({ deliveryMode: engagementsTable.deliveryMode }).from(engagementsTable).where(eq(engagementsTable.id, engId)),
      db.select().from(artefactReleasesTable).where(eq(artefactReleasesTable.engagementId, engId)),
    ]);
    const isReviewedMode = eng[0]?.deliveryMode === "reviewed";
    if (isReviewedMode) {
      const releaseMap = new Map(releases.map(r => [`${r.artefactType}:${r.artefactId}`, r]));
      filteredReports = reports.filter(r => isClientVisible(r.isDraft, releaseMap.get(`report:${r.id}`) ?? null));
      if (roiSummary && !isClientVisible(false, releaseMap.get(`roi_summary:${roiSummary.id}`) ?? null)) {
        filteredRoiSummary = null;
      }
    }
  }

  // Process stats — tangible counts from the actual captured process
  const [stepCountRow] = await db.select({ count: count() }).from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const [resolvedIssueCountRow] = await db.select({ count: count() }).from(clientIssuesTable).where(and(eq(clientIssuesTable.engagementId, engId), eq(clientIssuesTable.status, "resolved")));
  const [totalIssueCountRow] = await db.select({ count: count() }).from(clientIssuesTable).where(eq(clientIssuesTable.engagementId, engId));

  const roadmapComplete = roadmapItems.filter(r => r.status === "complete").length;
  const roadmapTotal = roadmapItems.length;

  const processStats = {
    stepsCaptured: Number(stepCountRow?.count ?? 0),
    totalIssues: Number(totalIssueCountRow?.count ?? 0),
    resolvedIssues: Number(resolvedIssueCountRow?.count ?? 0),
    roadmapComplete,
    roadmapTotal,
    roadmapItems: decryptMany(roadmapItems, ROADMAP_FIELDS),
  };

  res.json({
    reviews: decryptMany(reviews, REVIEW_FIELDS),
    roiSummary: filteredRoiSummary ? decryptFields(filteredRoiSummary, ROI_FIELDS) : null,
    reports: decryptMany(filteredReports, REPORT_FIELDS),
    baselineMetrics: decryptMany(baselineMetrics, METRIC_FIELDS),
    rootCauses: decryptMany(rawRootCausesGet, RC_FIELDS),
    processStats,
  });
});

router.post("/measure/:engId/reviews", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreatePostImplReviewBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [review] = await db.insert(postImplReviewsTable).values(encryptFields({ engagementId: engId, ...parsed.data } as any, REVIEW_FIELDS)).returning();
  res.status(201).json(decryptFields(review, REVIEW_FIELDS));
});

router.patch("/measure/:engId/reviews/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [review] = await db.update(postImplReviewsTable).set(encryptFields(req.body as any, REVIEW_FIELDS)).where(eq(postImplReviewsTable.id, id)).returning();
  if (!review) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(review, REVIEW_FIELDS));
});

router.post("/measure/:engId/roi/calculate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId, req.user!.role)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." }); return;
  }

  const selectedApproach = await fetchSelectedApproach(engId);
  const measureApproachBlock = selectedApproach ? buildApproachBlock(selectedApproach, "measure") : "";

  const rawReviews = await db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId)).orderBy(asc(postImplReviewsTable.reviewDate));
  const reviews = decryptMany(rawReviews, REVIEW_FIELDS);
  const rawMetrics = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId));
  const baseline = decryptMany(rawMetrics, METRIC_FIELDS);
  const rawRoadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const rawRootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);
  const rawAnalysis = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  const analysisResult = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS) : null;

  const { implementationCost, engagementCost } = req.body as { implementationCost?: number; engagementCost?: number };

  const rootCauseBlock = rootCauses.length > 0
    ? `ROOT CAUSES ORIGINALLY IDENTIFIED (assess which have been resolved by the implemented changes):\n${rootCauses.map(rc => `- [${(rc as any).severity?.toUpperCase() ?? "MEDIUM"}] ${rc.title}: ${rc.description}\n  Opportunity: ${(rc as any).opportunitySize ?? "Not quantified"}\n  Expected KPI effect: ${(rc as any).expectedKpiEffect ?? "Not specified"}`).join("\n")}`
    : "";

  const prompt = `You are a senior management consultant with 50 years of experience validating business cases for process improvement programmes. Use British English throughout.
${measureApproachBlock}

Calculate ROI and business outcomes for this process improvement engagement. Frame the ROI analysis strictly according to the programme approach above. Where possible, tie measured improvements back to the root causes originally identified.

BASELINE METRICS (pre-improvement state):
${JSON.stringify(baseline)}

PRE-IMPROVEMENT ANALYSIS SUMMARY:
${JSON.stringify(analysisResult ?? "Not available")}

${rootCauseBlock}

POST-IMPLEMENTATION REVIEWS (STRUCTURED):
${rawReviews.length > 0 ? rawReviews.map((r: any) => {
  const metricActuals = r.metricActuals ? (() => { try { return JSON.parse(r.metricActuals); } catch { return []; } })() : [];
  const rcResolutions = r.rootCauseResolutions ? (() => { try { return JSON.parse(r.rootCauseResolutions); } catch { return []; } })() : [];
  return `${(r.reviewType ?? r.reviewPeriod ?? "Review").replace("_", "-")} review (${r.reviewDate}):
  Metric actuals: ${metricActuals.map((m: any) => `${m.metricName}: was ${m.baselineValue}, now ${m.currentValue} ${m.unit ?? ""}`).join("; ") || "Not recorded"}
  Root cause resolutions: ${rcResolutions.map((rc: any) => `${rc.rootCauseTitle}: ${rc.status} — ${rc.evidence}`).join("; ") || "Not recorded"}
  Satisfaction: ${r.overallSatisfactionRating ? `${r.overallSatisfactionRating}/5` : "Not rated"}
  What is working: ${r.whatIsWorking ?? "Not recorded"}
  Adjustments required: ${r.adjustmentsRequired ?? "None noted"}`;
}).join("\n\n") : "No reviews recorded"}

IMPLEMENTED CHANGES (roadmap items marked complete):
${JSON.stringify(roadmap.filter(r => r.status === "complete"))}

RECOMMENDATIONS:
${JSON.stringify(recommendations)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

COSTS PROVIDED:
- Implementation cost: ${implementationCost ?? "Not provided"}
- Engagement (consulting) cost: ${engagementCost ?? "Not provided"}

Calculate ROI. Return valid JSON:
{
  "actualImprovementAchieved": "<specific improvements achieved — use only figures from the post-implementation reviews and baseline metrics above>",
  "costAvoided": <derive from review data only — if not quantified in reviews, return null>,
  "timeSaved": <hours per year — derive from review data only — if not stated in reviews, return null>,
  "roiPercentage": <calculate using: ((costAvoided - totalInvestment) / totalInvestment) × 100, where totalInvestment = implementationCost + engagementCost. If costs or benefit figures are missing, return null. Do NOT invent figures.>,
  "roiNarrative": "<executive narrative — cite only figures that appear in the data above. State clearly which figures are measured actuals vs extrapolated from actuals. Explicitly state the attribution type (direct / contributory / inferred) and what it means: 'direct' = figure comes directly from measured post-implementation reviews; 'contributory' = improvement is partially attributable to this programme; 'inferred' = no post-implementation reviews yet, estimate is projection only. Never invent numbers not supported by the provided data.>",
  "rootCauseResolutionSummary": [
    {
      "rootCause": "<root cause title — exactly as listed above>",
      "resolved": "<fully | partially | not_yet — based on review evidence>",
      "evidence": "<1-2 sentences: quote specific figures from the reviews that evidence resolution>",
      "kpiDelta": "<the improvement in the impacted KPI — use only measured figures from the reviews; if not measured, say so explicitly>"
    }
  ]
}

IMPORTANT: Every number in your response must be traceable to the data provided above. If a figure is not in the data, return null for that field rather than estimating. Do not state assumptions as facts.`;

  const raw = await generateText("You are a management consultant calculating ROI.", prompt);

  let roi: Record<string, unknown> = {};
  try {
    const jsonStr = extractJsonObject(raw);
    if (jsonStr) roi = JSON.parse(jsonStr);
  } catch { }

  const rootCauseResolutionStr = Array.isArray((roi as any).rootCauseResolutionSummary)
    ? JSON.stringify((roi as any).rootCauseResolutionSummary)
    : (typeof (roi as any).rootCauseResolutionSummary === "string" ? (roi as any).rootCauseResolutionSummary : null);
  delete (roi as any).rootCauseResolutionSummary;

  // Derive traceability linkage from recommendations already in scope
  const linkedRecIds = rawRecs.map(r => r.id).filter(Boolean) as number[];
  // TO-BE step IDs are stored as JSONB on recommendation rows; gather any that have linkedToBeStepIds set
  const linkedToBeStepIds: string[] = rawRecs.flatMap(r => ((r as any).linkedToBeStepIds as string[] | null) ?? []);
  // Attribution: if we have post-impl reviews with actual metrics, treat as direct
  const hasReviews = rawReviews.length > 0;
  const attributionType: "direct" | "contributory" | "inferred" =
    hasReviews && (roi.costAvoided || roi.timeSaved) ? "direct"
    : hasReviews ? "contributory"
    : "inferred";

  const plainRoi = {
    ...roi,
    rootCauseResolutionSummary: rootCauseResolutionStr,
    implementationCost: implementationCost ?? null,
    engagementCost: engagementCost ?? null,
    linkedRecommendationIds: linkedRecIds.length > 0 ? linkedRecIds : null,
    linkedToBeStepIds: linkedToBeStepIds.length > 0 ? linkedToBeStepIds : null,
    linkedSopIds: null, // populated in backfill when SOP IDs are known
    attributionType,
  };

  const existing = await db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(roiSummaryTable).set(encryptFields(plainRoi as any, ROI_FIELDS)).where(eq(roiSummaryTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(roiSummaryTable).values(encryptFields({ engagementId: engId, ...plainRoi } as any, ROI_FIELDS)).returning();
  }
  await markPhaseGeneratedApproach(engId, "measure", selectedApproach);
  res.json(decryptFields(result, ROI_FIELDS));
});

router.post("/measure/:engId/report/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId, req.user!.role)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." }); return;
  }

  const selectedApproach = await fetchSelectedApproach(engId);
  const measureApproachBlock = selectedApproach ? buildApproachBlock(selectedApproach, "measure") : "";

  const [rawReviews, rawRoi, rawContext, rawRecs, rawRoadmap, rawRootCausesReport] = await Promise.all([
    db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId)),
    db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
  ]);
  const reviews = decryptMany(rawReviews, REVIEW_FIELDS);
  const roiSummary = rawRoi[0] ? decryptFields(rawRoi[0], ROI_FIELDS) : null;
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);
  const rootCausesForReport = decryptMany(rawRootCausesReport, RC_FIELDS);

  const prompt = `You are a senior management consultant with 50 years of experience writing executive-level reports for process improvement programmes. Use British English throughout.
${measureApproachBlock}

EVIDENCE INTEGRITY RULES — STRICTLY ENFORCED:
- NEVER invent figures, percentages, or statistics not present in the data below
- NEVER claim a result as "measured" if it only appears in the ROI summary as null or estimated
- NEVER fabricate improvement percentages or cost savings not stated in the post-implementation reviews or ROI summary
- Every quantified claim must be traceable to a specific figure in the data below
- If the ROI summary shows null for costAvoided or roiPercentage, do NOT invent substitute figures — describe the improvement qualitatively
- Distinguish clearly between: (a) measured outcomes (from reviews), (b) calculated estimates (from ROI summary), and (c) anticipated future benefits
- The attribution type (${roiSummary?.attributionType ?? "inferred"}) must inform your language: use "directly measured" for direct, "contributing to" for contributory, "estimated based on" for inferred
- Write in plain British English — no jargon, no invented precision

Generate an executive-level implementation outcomes report, written in the style and scope appropriate for the programme approach above.

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

RECOMMENDATIONS IMPLEMENTED:
${JSON.stringify(recommendations)}

ROADMAP STATUS:
${JSON.stringify(roadmap)}

POST-IMPLEMENTATION REVIEWS:
${JSON.stringify(reviews)}

ROI SUMMARY:
${JSON.stringify(roiSummary ?? "Not available")}

ORIGINAL ROOT CAUSES DIAGNOSED (use these to frame the outcomes narrative — explicitly address each one):
${rootCausesForReport.length > 0 ? JSON.stringify(rootCausesForReport.map(rc => ({
  title: rc.title,
  severity: (rc as any).severity,
  opportunitySize: (rc as any).opportunitySize,
  expectedKpiEffect: (rc as any).expectedKpiEffect,
}))) : "None recorded"}

ROOT CAUSE RESOLUTION SECTION: The report must include a section titled 'Root Cause Resolution' that lists each root cause originally identified, its resolution status (Resolved / Partially Resolved / Not Yet Resolved), and the evidence from the post-implementation reviews that supports that status. Be explicit about which problems were fixed and which remain. Never omit an unresolved root cause — if it is not resolved, say so clearly and explain what would be needed to resolve it.

Write a professional executive report (800-1200 words) covering:
1. Executive Summary
2. Process Changes Implemented
3. Business Outcomes Achieved — Structure this section around the root causes diagnosed above. For each root cause, state whether it was: fully resolved, partially resolved, or not yet resolved — based on the post-implementation review data and roadmap status. A root cause is "resolved" if the specific symptom it described is no longer occurring according to the reviews. Use only figures from the post-implementation reviews and ROI summary; where figures are null, describe qualitatively. This closes the diagnostic loop from Discovery through to Measure.
4. Root Cause Resolution — For every root cause originally diagnosed, explicitly state: the root cause title, its resolution status (Resolved / Partially Resolved / Not Yet Resolved), the evidence from post-implementation reviews supporting that assessment, and — if not yet resolved — what actions would be required to resolve it. Do not omit any root cause, especially unresolved ones. Clients and boards need to know what is done and what is still outstanding.
5. Return on Investment — state the attribution type (${roiSummary?.attributionType ?? "not yet calculated"}) and what it means for the confidence in the figures
6. Lessons Learned
7. Ongoing Recommendations

Format as clear prose with section headings. Be specific about results achieved but honest about what is measured versus estimated.`;

  const content = await generateText("You are a senior management consultant writing a client-facing report.", prompt);

  const [report] = await db.insert(measureReportsTable).values(encryptFields({
    engagementId: engId,
    content,
    isDraft: true,
  } as any, REPORT_FIELDS)).returning();
  await markPhaseGeneratedApproach(engId, "measure", selectedApproach);
  res.json(decryptFields(report, REPORT_FIELDS));

  // Fire-and-forget: notify all engagement users that a report is ready
  try {
    const [eng] = await db.select({ title: engagementsTable.title }).from(engagementsTable).where(eq(engagementsTable.id, engId));
    const accessUsers = await db
      .select({ email: usersTable.email, name: usersTable.name })
      .from(engagementAccessTable)
      .innerJoin(usersTable, eq(engagementAccessTable.userId, usersTable.id))
      .where(eq(engagementAccessTable.engagementId, engId));
    const portalBase = process.env.APP_URL ?? "https://actimise.replit.app";
    for (const u of accessUsers) {
      if (u.email) {
        sendReportReadyNotification({
          toEmail: u.email,
          toName: u.name ?? undefined,
          engagementTitle: eng?.title ?? "Your engagement",
          reportType: "Implementation Outcomes Report",
          portalUrl: `${portalBase}/portal`,
        }).catch(() => {});
      }
    }
  } catch { }
});

// ── PATCH /measure/:engId/report/:reportId — manually edit report content ────
router.patch("/measure/:engId/report/:reportId", requireAuth, async (req, res): Promise<void> => {
  const reportId = parseInt(req.params.reportId as string, 10);
  const { content } = req.body as { content: string };
  if (!content?.trim()) { res.status(400).json({ error: "Content required" }); return; }
  const [report] = await db.update(measureReportsTable)
    .set(encryptFields({ content, isDraft: false } as any, REPORT_FIELDS))
    .where(eq(measureReportsTable.id, reportId))
    .returning();
  if (!report) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(report, REPORT_FIELDS));
});

// ── PATCH /measure/:engId/roi — manually correct ROI fields ──────────────────
router.patch("/measure/:engId/roi", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { actualImprovementAchieved, costAvoided, timeSaved, roiPercentage, roiNarrative, implementationCost, engagementCost } = req.body;
  const updates: Record<string, unknown> = {};
  if (actualImprovementAchieved !== undefined) updates.actualImprovementAchieved = actualImprovementAchieved;
  if (costAvoided !== undefined) updates.costAvoided = costAvoided;
  if (timeSaved !== undefined) updates.timeSaved = timeSaved;
  if (roiPercentage !== undefined) updates.roiPercentage = roiPercentage;
  if (roiNarrative !== undefined) updates.roiNarrative = roiNarrative;
  if (implementationCost !== undefined) updates.implementationCost = implementationCost;
  if (engagementCost !== undefined) updates.engagementCost = engagementCost;
  const existing = await db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId));
  if (!existing[0]) { res.status(404).json({ error: "ROI summary not found. Generate it first." }); return; }
  const [result] = await db.update(roiSummaryTable)
    .set(encryptFields(updates as any, ROI_FIELDS))
    .where(eq(roiSummaryTable.engagementId, engId))
    .returning();
  res.json(decryptFields(result, ROI_FIELDS));
});

// ── POST /engagements/:engId/certificate — completion certificate PDF ─────────
router.post("/engagements/:engId/certificate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [[eng], rawRoi, rawCtx] = await Promise.all([
    db.select({ id: engagementsTable.id, title: engagementsTable.title, createdAt: engagementsTable.createdAt, organisationId: engagementsTable.organisationId }).from(engagementsTable).where(eq(engagementsTable.id, engId)),
    db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
  ]);

  if (!eng) { res.status(404).json({ error: "Engagement not found" }); return; }

  const [org] = await db.select({ name: organisationsTable.name }).from(organisationsTable).where(eq(organisationsTable.id, eng.organisationId));

  const roiSummary = rawRoi[0] ? decryptFields(rawRoi[0], ROI_FIELDS) : null;
  const context = rawCtx[0] ? decryptFields(rawCtx[0], CTX_FIELDS) : null;

  const body = req.body ?? {};

  const orgName = body.orgName ?? org?.name ?? "the organisation";
  const processName = body.processName ?? (context as any)?.targetProcess ?? eng.title ?? "the process";
  const startDate = body.startDate ?? (eng.createdAt ? new Date(eng.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "programme commencement");
  const endDate = body.endDate ?? new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const outcomes = body.outcomes ?? (roiSummary as any)?.actualImprovementAchieved ?? "the improvements documented in the attached final report";
  const issuedBy = body.issuedBy ?? "Actimise Process Intelligence";

  // Generate PDF with jsPDF (Node.js environment)
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "p", unit: "mm", format: "a4" });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  let y = 0;

  // Border
  doc.setDrawColor(30, 80, 160);
  doc.setLineWidth(2);
  doc.rect(10, 10, w - 20, h - 20);
  doc.setLineWidth(0.5);
  doc.setDrawColor(100, 140, 210);
  doc.rect(13, 13, w - 26, h - 26);

  y = 35;

  // Actimise header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(30, 80, 160);
  doc.text("ACTIMISE", w / 2, y, { align: "center" });
  y += 8;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text("Process Intelligence Programme", w / 2, y, { align: "center" });
  y += 18;

  // Divider
  doc.setDrawColor(30, 80, 160);
  doc.setLineWidth(0.8);
  doc.line(30, y, w - 30, y);
  y += 14;

  // Certificate title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(30, 80, 160);
  doc.text("CERTIFICATE OF PROGRAMME COMPLETION", w / 2, y, { align: "center" });
  y += 18;

  // "This certifies that..."
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(40, 40, 40);
  const certText = `This certifies that`;
  doc.text(certText, w / 2, y, { align: "center" });
  y += 10;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(20, 60, 140);
  const orgLines = doc.splitTextToSize(orgName.toUpperCase(), w - 60);
  doc.text(orgLines, w / 2, y, { align: "center" });
  y += orgLines.length * 7 + 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(40, 40, 40);
  doc.text("has successfully completed the", w / 2, y, { align: "center" });
  y += 8;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(20, 60, 140);
  const procLines = doc.splitTextToSize(`Actimise Process Intelligence Programme for ${processName}`, w - 60);
  doc.text(procLines, w / 2, y, { align: "center" });
  y += procLines.length * 6.5 + 10;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(80, 80, 80);
  doc.text(`Programme period: ${startDate} – ${endDate}`, w / 2, y, { align: "center" });
  y += 18;

  // Divider
  doc.setDrawColor(200, 200, 200);
  doc.setLineWidth(0.4);
  doc.line(30, y, w - 30, y);
  y += 12;

  // Key outcomes
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(30, 80, 160);
  doc.text("KEY OUTCOMES ACHIEVED", w / 2, y, { align: "center" });
  y += 8;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(40, 40, 40);
  const outcomeLines = doc.splitTextToSize(String(outcomes).slice(0, 600), w - 60);
  doc.text(outcomeLines, w / 2, y, { align: "center" });
  y += outcomeLines.length * 5 + 12;

  // Divider
  doc.setDrawColor(200, 200, 200);
  doc.setLineWidth(0.4);
  doc.line(30, y, w - 30, y);
  y += 12;

  // Declaration
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9);
  doc.setTextColor(80, 80, 80);
  const declarationLines = doc.splitTextToSize(
    `"This certifies that ${orgName} has completed the Actimise Process Intelligence Programme for ${processName} and has achieved the improvements documented in the attached final report."`,
    w - 60
  );
  doc.text(declarationLines, w / 2, y, { align: "center" });
  y += declarationLines.length * 5 + 16;

  // Signature block
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(60, 60, 60);
  doc.text(`Issued by ${issuedBy}`, w / 2, y, { align: "center" });
  y += 6;
  doc.text(`Date of issue: ${endDate}`, w / 2, y, { align: "center" });

  const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
  const safeFilename = `actimise-certificate-${orgName.replace(/[^a-z0-9]/gi, "-").toLowerCase()}.pdf`;

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${safeFilename}"`);
  res.send(pdfBuffer);
});

export default router;
