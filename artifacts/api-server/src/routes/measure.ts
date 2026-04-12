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
} from "@workspace/db";
import { eq, asc, desc, count, and } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { sendReportReadyNotification } from "../lib/email";
import { generateText, extractJsonObject } from "../lib/ai";
import { fetchSelectedApproach, buildApproachBlock, markPhaseGeneratedApproach } from "../lib/approach";
import { CreatePostImplReviewBody } from "@workspace/api-zod";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const REVIEW_FIELDS = ["actualMetrics","whatIsWorking","whatIsNotWorking","adjustmentsRequired","implementationFeedback"] as const;
const ROI_FIELDS = ["actualImprovementAchieved","roiNarrative"] as const;
const REPORT_FIELDS = ["content"] as const;
const METRIC_FIELDS = ["metricName","currentValue","notes"] as const;
const ROADMAP_FIELDS = ["description","owner","timeline","dependencies"] as const;
const REC_FIELDS = ["title","description","expectedBenefit","affectedSteps"] as const;
const CTX_FIELDS = ["businessDescription","sector","companySize","geography","targetProcess","problemStatement","systemsInUse","previousAttempts","constraints","successCriteria","painPoints"] as const;

router.get("/measure/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [reviews, [roiSummary], reports, baselineMetrics, roadmapItems] = await Promise.all([
    db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId)).orderBy(asc(postImplReviewsTable.reviewDate)),
    db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId)),
    db.select().from(measureReportsTable).where(eq(measureReportsTable.engagementId, engId)).orderBy(desc(measureReportsTable.generatedAt)),
    db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
    db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)),
  ]);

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
    roiSummary: roiSummary ? decryptFields(roiSummary, ROI_FIELDS) : null,
    reports: decryptMany(reports, REPORT_FIELDS),
    baselineMetrics: decryptMany(baselineMetrics, METRIC_FIELDS),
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

  const { implementationCost, engagementCost } = req.body as { implementationCost?: number; engagementCost?: number };

  const prompt = `You are a senior management consultant with 50 years of experience validating business cases for process improvement programmes. Use British English throughout.
${measureApproachBlock}

Calculate ROI and business outcomes for this process improvement engagement. Frame the ROI analysis strictly according to the programme approach above.

BASELINE METRICS:
${JSON.stringify(baseline)}

POST-IMPLEMENTATION REVIEWS:
${JSON.stringify(reviews)}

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
  "actualImprovementAchieved": "<specific improvements achieved with evidence>",
  "costAvoided": <number or null>,
  "timeSaved": <hours per year number or null>,
  "roiPercentage": <number or null>,
  "roiNarrative": "<executive narrative of the ROI and value delivered>"
}

Show your working. If costs are not provided, make reasonable assumptions and state them.`;

  const raw = await generateText("You are a management consultant calculating ROI.", prompt);

  let roi: Record<string, unknown> = {};
  try {
    const jsonStr = extractJsonObject(raw);
    if (jsonStr) roi = JSON.parse(jsonStr);
  } catch { }

  const plainRoi = {
    ...roi,
    implementationCost: implementationCost ?? null,
    engagementCost: engagementCost ?? null,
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

  const selectedApproach = await fetchSelectedApproach(engId);
  const measureApproachBlock = selectedApproach ? buildApproachBlock(selectedApproach, "measure") : "";

  const rawReviews = await db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId));
  const reviews = decryptMany(rawReviews, REVIEW_FIELDS);
  const rawRoi = await db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId));
  const roiSummary = rawRoi[0] ? decryptFields(rawRoi[0], ROI_FIELDS) : null;
  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const rawRoadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);

  const prompt = `You are a senior management consultant with 50 years of experience writing executive-level reports for process improvement programmes. Use British English throughout.
${measureApproachBlock}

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

Write a professional executive report (800-1200 words) covering:
1. Executive Summary
2. Process Changes Implemented
3. Business Outcomes Achieved
4. Return on Investment
5. Lessons Learned
6. Ongoing Recommendations

Format as clear prose with section headings. Be specific about results achieved.`;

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

export default router;
