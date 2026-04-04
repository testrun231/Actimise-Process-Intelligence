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
} from "@workspace/db";
import { eq, asc, desc } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { generateText } from "../lib/ai";
import { CreatePostImplReviewBody } from "@workspace/api-zod";

const router = Router();

router.get("/measure/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const reviews = await db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId)).orderBy(asc(postImplReviewsTable.reviewDate));
  const [roiSummary] = await db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId));
  const reports = await db.select().from(measureReportsTable).where(eq(measureReportsTable.engagementId, engId)).orderBy(desc(measureReportsTable.generatedAt));
  res.json({ reviews, roiSummary: roiSummary ?? null, reports });
});

router.post("/measure/:engId/reviews", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreatePostImplReviewBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [review] = await db.insert(postImplReviewsTable).values({ engagementId: engId, ...parsed.data }).returning();
  res.status(201).json(review);
});

router.patch("/measure/:engId/reviews/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [review] = await db.update(postImplReviewsTable).set(req.body).where(eq(postImplReviewsTable.id, id)).returning();
  if (!review) { res.status(404).json({ error: "Not found" }); return; }
  res.json(review);
});

router.post("/measure/:engId/roi/calculate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const reviews = await db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId)).orderBy(asc(postImplReviewsTable.reviewDate));
  const baseline = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId));
  const roadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));
  const recommendations = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const { implementationCost, engagementCost } = req.body as { implementationCost?: number; engagementCost?: number };

  const prompt = `Calculate ROI and business outcomes for this process improvement engagement.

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
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) roi = JSON.parse(jsonMatch[0]);
  } catch {
    roi = { roiNarrative: raw };
  }

  const existing = await db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(roiSummaryTable).set({
      ...roi,
      implementationCost: implementationCost ?? null,
      engagementCost: engagementCost ?? null,
    }).where(eq(roiSummaryTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(roiSummaryTable).values({
      engagementId: engId,
      ...roi,
      implementationCost: implementationCost ?? null,
      engagementCost: engagementCost ?? null,
    }).returning();
  }
  res.json(result);
});

router.post("/measure/:engId/report/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const reviews = await db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId));
  const [roiSummary] = await db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId));
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const recommendations = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const roadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));

  const prompt = `Generate an executive-level implementation outcomes report.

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

  const [report] = await db.insert(measureReportsTable).values({
    engagementId: engId,
    content,
    isDraft: true,
  }).returning();
  res.json(report);
});

export default router;
