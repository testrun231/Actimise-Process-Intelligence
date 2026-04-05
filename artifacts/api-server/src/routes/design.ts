import { Router } from "express";
import { db } from "@workspace/db";
import {
  recommendationsTable,
  techRecommendationsTable,
  raciMatrixTable,
  changeImpactsTable,
  rootCausesTable,
  analysisResultsTable,
  clientContextTable,
  processStepsTable,
} from "@workspace/db";
import { eq, asc } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { generateText } from "../lib/ai";
import {
  CreateRecommendationBody,
  UpdateRecommendationBody,
  CreateTechRecommendationBody,
  UpdateTechRecommendationBody,
} from "@workspace/api-zod";

const router = Router();

router.get("/design/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const recommendations = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)).orderBy(asc(recommendationsTable.createdAt));
  const techRecommendations = await db.select().from(techRecommendationsTable).where(eq(techRecommendationsTable.engagementId, engId)).orderBy(asc(techRecommendationsTable.createdAt));
  const raciMatrix = await db.select().from(raciMatrixTable).where(eq(raciMatrixTable.engagementId, engId));
  const changeImpacts = await db.select().from(changeImpactsTable).where(eq(changeImpactsTable.engagementId, engId));
  res.json({ recommendations, techRecommendations, raciMatrix, changeImpacts });
});

router.post("/design/:engId/recommendations/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const rootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  const [analysis] = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));

  const steps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const asiSteps = steps.filter(s => s.layer === "asis");
  const bottleneckCount = asiSteps.filter(s => s.isBottleneck).length;
  const reworkCount = asiSteps.filter(s => s.isRework).length;
  const automationCandidateCount = asiSteps.filter(s => s.isAutomationCandidate).length;

  const prompt = `You are a senior management consultant with 30 years of BA/process improvement experience.
Generate specific, ranked process improvement recommendations for this engagement.

ROOT CAUSES IDENTIFIED:
${JSON.stringify(rootCauses.map(r => ({ id: r.id, title: (r as any).title ?? (r as any).description ?? String(r) })))}

ANALYSIS SUMMARY:
${JSON.stringify(analysis)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

AS-IS PROCESS FACTS:
- Total steps: ${asiSteps.length}
- Bottlenecks: ${bottleneckCount}
- Rework loops: ${reworkCount}
- Automation candidates: ${automationCandidateCount}

Generate 6-9 specific, actionable recommendations. Return ONLY a valid JSON array:
[
  {
    "title": "Specific action title (max 10 words)",
    "description": "Exactly what changes, how it changes, and why — be specific about the process impact",
    "category": "automation|elimination|consolidation|resequence|digitise|governance|standardise",
    "linkedRootCauseId": <integer id from root causes above, or null>,
    "priority": "high|medium|low",
    "effort": "high|medium|low",
    "impact": "high|medium|low",
    "expectedBenefit": "Quantified expected outcome e.g. 'Removes 3 manual handoffs, saves ~2 hrs/case' or 'Eliminates rework loop affecting 40% of cases'",
    "affectedSteps": "Comma-separated names of specific process steps this addresses"
  }
]

Rules:
- Each recommendation must address a specific root cause or observed issue — no generic advice
- Order by priority (high first), then by impact-to-effort ratio
- category must be exactly one of: automation, elimination, consolidation, resequence, digitise, governance, standardise
- expectedBenefit must be quantified where possible
- Return JSON only, no markdown, no prose`;

  const raw = await generateText("You are a senior process improvement consultant. Return only valid JSON arrays.", prompt, 4096);

  let recs: Array<Record<string, unknown>> = [];
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) recs = JSON.parse(jsonMatch[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const inserted = [];
  for (const r of recs) {
    const [rec] = await db.insert(recommendationsTable).values({
      engagementId: engId,
      title: (r.title as string) ?? "Recommendation",
      description: (r.description as string) ?? "",
      linkedRootCauseId: (r.linkedRootCauseId as number | null) ?? null,
      priority: (r.priority as string) ?? "medium",
      effort: (r.effort as string) ?? "medium",
      impact: (r.impact as string) ?? "medium",
      category: (r.category as string) ?? null,
      expectedBenefit: (r.expectedBenefit as string) ?? null,
      affectedSteps: (r.affectedSteps as string) ?? null,
      isDraft: true,
    }).returning();
    inserted.push(rec);
  }
  res.json(inserted);
});

router.post("/design/:engId/recommendations", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateRecommendationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rec] = await db.insert(recommendationsTable).values({ engagementId: engId, ...parsed.data }).returning();
  res.status(201).json(rec);
});

router.patch("/design/:engId/recommendations/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateRecommendationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rec] = await db.update(recommendationsTable).set(parsed.data).where(eq(recommendationsTable.id, id)).returning();
  if (!rec) { res.status(404).json({ error: "Not found" }); return; }
  res.json(rec);
});

router.delete("/design/:engId/recommendations/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(recommendationsTable).where(eq(recommendationsTable.id, id));
  res.sendStatus(204);
});

// Tech Recommendations
router.post("/design/:engId/tech-recommendations/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const rootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  const recommendations = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const steps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));

  const prompt = `You are a technology consultant recommending specific software tools.

ROOT CAUSES:
${JSON.stringify(rootCauses)}

PROCESS IMPROVEMENT RECOMMENDATIONS:
${JSON.stringify(recommendations)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

AUTOMATION CANDIDATE STEPS:
${JSON.stringify(steps.filter(s => s.isAutomationCandidate))}

Generate 3-6 technology recommendations. Return valid JSON array:
[
  {
    "productName": "<specific product/vendor name>",
    "problemSolved": "<specific problem this technology addresses>",
    "linkedRootCauseId": <id or null>,
    "implementationComplexity": "<high|medium|low>",
    "priceTier": "<enterprise|mid-market|low-cost|open-source>",
    "integrationConsiderations": "<what integrations are needed with existing systems>",
    "alternatives": "<2 alternative products to consider>"
  }
]

Requirements:
- Only recommend real, commercially available products
- Be specific about WHY each tool fits this client's context
- Consider the client's sector and size when recommending`;

  const raw = await generateText("You are a technology consultant.", prompt);

  let techs: Array<Record<string, unknown>> = [];
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) techs = JSON.parse(jsonMatch[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(techRecommendationsTable).where(eq(techRecommendationsTable.engagementId, engId));
  const inserted = [];
  for (const t of techs) {
    const [rec] = await db.insert(techRecommendationsTable).values({
      engagementId: engId,
      productName: (t.productName as string) ?? "Technology",
      problemSolved: (t.problemSolved as string) ?? "",
      linkedRootCauseId: (t.linkedRootCauseId as number | null) ?? null,
      implementationComplexity: (t.implementationComplexity as string) ?? "medium",
      priceTier: (t.priceTier as string) ?? null,
      integrationConsiderations: (t.integrationConsiderations as string) ?? null,
      alternatives: (t.alternatives as string) ?? null,
      isDraft: true,
    }).returning();
    inserted.push(rec);
  }
  res.json(inserted);
});

router.post("/design/:engId/tech-recommendations", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateTechRecommendationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rec] = await db.insert(techRecommendationsTable).values({ engagementId: engId, ...parsed.data }).returning();
  res.status(201).json(rec);
});

router.patch("/design/:engId/tech-recommendations/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateTechRecommendationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rec] = await db.update(techRecommendationsTable).set(parsed.data).where(eq(techRecommendationsTable.id, id)).returning();
  if (!rec) { res.status(404).json({ error: "Not found" }); return; }
  res.json(rec);
});

router.delete("/design/:engId/tech-recommendations/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(techRecommendationsTable).where(eq(techRecommendationsTable.id, id));
  res.sendStatus(204);
});

// RACI Matrix
router.post("/design/:engId/raci/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const steps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));

  const prompt = `Generate a RACI matrix for the redesigned process.

PROCESS STEPS:
${JSON.stringify(steps.map(s => ({ name: s.stepName, owner: s.ownerRole, swimlane: s.swimlane })))}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

Return valid JSON array:
[
  {
    "processStep": "<step name>",
    "responsible": "<role who does the work>",
    "accountable": "<role ultimately accountable>",
    "consulted": "<roles to consult>",
    "informed": "<roles to inform>"
  }
]`;

  const raw = await generateText("You are a process governance expert.", prompt);

  let raci: Array<Record<string, string>> = [];
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) raci = JSON.parse(jsonMatch[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(raciMatrixTable).where(eq(raciMatrixTable.engagementId, engId));
  const inserted = [];
  for (const r of raci) {
    const [entry] = await db.insert(raciMatrixTable).values({
      engagementId: engId,
      processStep: r.processStep ?? "Step",
      responsible: r.responsible ?? null,
      accountable: r.accountable ?? null,
      consulted: r.consulted ?? null,
      informed: r.informed ?? null,
    }).returning();
    inserted.push(entry);
  }
  res.json(inserted);
});

// Change Impact
router.post("/design/:engId/change-impact/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const recommendations = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));

  const prompt = `Analyse the change impacts from the recommendations.

RECOMMENDATIONS:
${JSON.stringify(recommendations)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

Return valid JSON array:
[
  {
    "area": "<area of impact e.g. People, Technology, Process, Culture>",
    "description": "<what changes and how>",
    "impactLevel": "<high|medium|low>",
    "affectedRoles": "<list of roles affected>",
    "mitigationActions": "<concrete actions to manage this change>"
  }
]`;

  const raw = await generateText("You are a change management expert.", prompt);

  let impacts: Array<Record<string, string>> = [];
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) impacts = JSON.parse(jsonMatch[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(changeImpactsTable).where(eq(changeImpactsTable.engagementId, engId));
  const inserted = [];
  for (const ci of impacts) {
    const [entry] = await db.insert(changeImpactsTable).values({
      engagementId: engId,
      area: ci.area ?? "People",
      description: ci.description ?? "",
      impactLevel: ci.impactLevel ?? "medium",
      affectedRoles: ci.affectedRoles ?? null,
      mitigationActions: ci.mitigationActions ?? null,
    }).returning();
    inserted.push(entry);
  }
  res.json(inserted);
});

export default router;
