import { Router } from "express";
import { db } from "@workspace/db";
import {
  roadmapItemsTable,
  risksTable,
  decisionsTable,
  successMetricsTable,
  recommendationsTable,
  analysisResultsTable,
  clientContextTable,
} from "@workspace/db";

import { eq, asc } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { generateText } from "../lib/ai";
import { CreateRiskBody, UpdateRiskBody, CreateDecisionBody, CreateSuccessMetricBody } from "@workspace/api-zod";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";

const router = Router();

const ROADMAP_FIELDS = ["description","owner","timeline","dependencies"] as const;
const RISK_FIELDS = ["title","description","mitigationAction","owner","linkedChange"] as const;
const DECISION_FIELDS = ["title","description","rationale","outcome"] as const;
const METRIC_FIELDS = ["metricName","target","unit","notes"] as const;
const REC_FIELDS = ["title","description","expectedBenefit","affectedSteps"] as const;
const ANALYSIS_FIELDS = ["inefficiencyExplanation","keyObservations","automationOpportunities","businessCaseEstimate","benchmarkComparison","dataQualityWarning","technicalDetail"] as const;
const CTX_FIELDS = ["businessDescription","sector","companySize","geography","targetProcess","problemStatement","systemsInUse","previousAttempts","constraints","successCriteria","painPoints"] as const;

router.get("/plan/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const roadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)).orderBy(asc(roadmapItemsTable.sortOrder));
  const risks = await db.select().from(risksTable).where(eq(risksTable.engagementId, engId)).orderBy(asc(risksTable.riskScore));
  const decisions = await db.select().from(decisionsTable).where(eq(decisionsTable.engagementId, engId)).orderBy(asc(decisionsTable.createdAt));
  const successMetrics = await db.select().from(successMetricsTable).where(eq(successMetricsTable.engagementId, engId));
  res.json({
    roadmap: decryptMany(roadmap, ROADMAP_FIELDS),
    risks: decryptMany(risks, RISK_FIELDS),
    decisions: decryptMany(decisions, DECISION_FIELDS),
    successMetrics: decryptMany(successMetrics, METRIC_FIELDS),
  });
});

router.post("/plan/:engId/roadmap/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const rawAnalysis = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  const analysis = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS) : null;
  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;

  const prompt = `Generate an implementation roadmap with three phases: Quick Wins (0-30 days), Medium Term (1-3 months), Long Term (3-6 months).

RECOMMENDATIONS:
${JSON.stringify(recommendations)}

ANALYSIS RESULTS:
${JSON.stringify(analysis)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

Return valid JSON array. Each item in this format:
[
  {
    "description": "<specific task or initiative>",
    "phase": "<quick_wins|medium_term|long_term>",
    "owner": "<role responsible>",
    "timeline": "<e.g. Week 1-2, Month 2>",
    "impactLevel": "<high|medium|low>",
    "effortLevel": "<high|medium|low>",
    "dependencies": "<what must happen first or null>"
  }
]

Generate 12-18 specific items. Each must:
- Be a concrete, actionable task
- Link back to a recommendation or analysis finding
- Be sequenced logically with dependencies noted`;

  const raw = await generateText("You are a programme manager with process improvement expertise.", prompt);

  let items: Array<Record<string, unknown>> = [];
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) items = JSON.parse(jsonMatch[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));
  const inserted = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const plainItem = {
      engagementId: engId,
      description: (item.description as string) ?? "Task",
      phase: (item.phase as string) ?? "quick_wins",
      owner: (item.owner as string) ?? null,
      timeline: (item.timeline as string) ?? null,
      impactLevel: (item.impactLevel as string) ?? "medium",
      effortLevel: (item.effortLevel as string) ?? "medium",
      dependencies: (item.dependencies as string) ?? null,
      status: "planned",
      sortOrder: i,
    };
    const [entry] = await db.insert(roadmapItemsTable).values(encryptFields(plainItem as any, ROADMAP_FIELDS)).returning();
    inserted.push(decryptFields(entry, ROADMAP_FIELDS));
  }
  res.json(inserted);
});

router.patch("/plan/:engId/roadmap/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { description, phase, owner, timeline, impactLevel, effortLevel, dependencies, status } = req.body;
  const updates: Record<string, unknown> = {};
  if (description !== undefined) updates.description = description;
  if (phase !== undefined) updates.phase = phase;
  if (owner !== undefined) updates.owner = owner;
  if (timeline !== undefined) updates.timeline = timeline;
  if (impactLevel !== undefined) updates.impactLevel = impactLevel;
  if (effortLevel !== undefined) updates.effortLevel = effortLevel;
  if (dependencies !== undefined) updates.dependencies = dependencies;
  if (status !== undefined) updates.status = status;
  const [item] = await db.update(roadmapItemsTable).set(encryptFields(updates as any, ROADMAP_FIELDS)).where(eq(roadmapItemsTable.id, id)).returning();
  if (!item) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(item, ROADMAP_FIELDS));
});

router.delete("/plan/:engId/roadmap/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(roadmapItemsTable).where(eq(roadmapItemsTable.id, id));
  res.sendStatus(204);
});

router.post("/plan/:engId/risks/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const rawRoadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);
  const rawAnalysis = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  const analysis = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS) : null;
  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;

  if (recommendations.length === 0 && roadmap.length === 0) {
    res.status(400).json({ error: "Generate a roadmap first before auto-generating risks." });
    return;
  }

  const prompt = `You are a senior management consultant and risk specialist. Generate a comprehensive risk register for this process improvement programme.

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

RECOMMENDATIONS BEING IMPLEMENTED:
${JSON.stringify(recommendations)}

IMPLEMENTATION ROADMAP:
${JSON.stringify(roadmap)}

ANALYSIS SUMMARY:
${JSON.stringify(analysis ? { inefficiencyScore: analysis.inefficiencyScore, bottleneckCount: analysis.bottleneckCount, reworkCount: analysis.reworkCount } : "Not available")}

Generate 8-14 specific risks covering people, process, technology, and change management dimensions. Each risk must be:
- Specifically tied to one or more recommendations or roadmap items in this engagement
- Realistic given the client context (sector, organisation size, process type)
- Written in British English
- Actionable in its mitigation strategy

Return a valid JSON array only:
[
  {
    "title": "<concise risk title>",
    "description": "<what the risk is and how it arises from the specific changes being made>",
    "category": "<people|process|technology|change_management|data|compliance>",
    "likelihood": <1-5>,
    "impact": <1-5>,
    "mitigationAction": "<specific, actionable mitigation steps>",
    "owner": "<role responsible for managing this risk>",
    "linkedChange": "<which recommendation or roadmap item this risk relates to>"
  }
]

Risk scoring guide: 1=very unlikely/negligible, 5=near certain/catastrophic
Ensure a spread of risk types — do not cluster all risks around one theme.`;

  const raw = await generateText("You are a senior risk and programme management consultant. Use British English.", prompt);

  let items: Array<Record<string, unknown>> = [];
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) items = JSON.parse(jsonMatch[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(risksTable).where(eq(risksTable.engagementId, engId));
  const inserted = [];
  for (const item of items) {
    const likelihood = Math.min(5, Math.max(1, (item.likelihood as number) ?? 3));
    const impact = Math.min(5, Math.max(1, (item.impact as number) ?? 3));
    const plainRisk = {
      engagementId: engId,
      title: (item.title as string) ?? "Risk",
      description: (item.description as string) ?? "",
      category: (item.category as string) ?? "process",
      likelihood,
      impact,
      riskScore: likelihood * impact,
      mitigationAction: (item.mitigationAction as string) ?? null,
      owner: (item.owner as string) ?? null,
      linkedChange: (item.linkedChange as string) ?? null,
      status: "open",
    };
    const [entry] = await db.insert(risksTable).values(encryptFields(plainRisk as any, RISK_FIELDS)).returning();
    inserted.push(decryptFields(entry, RISK_FIELDS));
  }
  res.json(inserted);
});

router.post("/plan/:engId/risks", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateRiskBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const data = parsed.data;
  const riskScore = (data.likelihood ?? 3) * (data.impact ?? 3);
  const [risk] = await db.insert(risksTable).values(encryptFields({ engagementId: engId, ...data, riskScore } as any, RISK_FIELDS)).returning();
  res.status(201).json(decryptFields(risk, RISK_FIELDS));
});

router.patch("/plan/:engId/risks/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateRiskBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const data = parsed.data;
  const updates: Record<string, unknown> = { ...data };
  if (data.likelihood !== undefined || data.impact !== undefined) {
    const existing = await db.select().from(risksTable).where(eq(risksTable.id, id));
    const l = data.likelihood ?? existing[0]?.likelihood ?? 3;
    const i = data.impact ?? existing[0]?.impact ?? 3;
    updates.riskScore = l * i;
  }
  const [risk] = await db.update(risksTable).set(encryptFields(updates as any, RISK_FIELDS)).where(eq(risksTable.id, id)).returning();
  if (!risk) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(risk, RISK_FIELDS));
});

router.delete("/plan/:engId/risks/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(risksTable).where(eq(risksTable.id, id));
  res.sendStatus(204);
});

router.post("/plan/:engId/decisions", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateDecisionBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [d] = await db.insert(decisionsTable).values(encryptFields({ engagementId: engId, ...parsed.data } as any, DECISION_FIELDS)).returning();
  res.status(201).json(decryptFields(d, DECISION_FIELDS));
});

router.post("/plan/:engId/success-metrics", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateSuccessMetricBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [m] = await db.insert(successMetricsTable).values(encryptFields({ engagementId: engId, ...parsed.data } as any, METRIC_FIELDS)).returning();
  res.status(201).json(decryptFields(m, METRIC_FIELDS));
});

export default router;
