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
  processStepsTable,
  planReadinessTable,
  rootCausesTable,
  artefactReleasesTable,
  engagementsTable,
} from "@workspace/db";

import { eq, asc, and, ne } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { generateText, extractJsonObject, extractJsonArray } from "../lib/ai";
import { fetchSelectedApproach, buildApproachBlock, markPhaseGeneratedApproach } from "../lib/approach";
import { CreateRiskBody, UpdateRiskBody, CreateDecisionBody, CreateSuccessMetricBody } from "@workspace/api-zod";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";
import { checkAiRateLimit } from "../lib/ai-rate-limit";
import { isClientVisible } from "../lib/release-policy";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const ROADMAP_FIELDS = ["description","owner","timeline","dependencies","linkedRootCauseTitle"] as const;
const RISK_FIELDS = ["title","description","mitigationAction","owner"] as const;
const DECISION_FIELDS = ["decision","rationale","alternativesConsidered","decisionMaker"] as const;
const METRIC_FIELDS = ["metricName","currentValue","targetValue","unit"] as const;
const REC_FIELDS = ["title","description","expectedBenefit","affectedSteps"] as const;
const ANALYSIS_FIELDS = ["inefficiencyExplanation","keyObservations","automationOpportunities","businessCaseEstimate","benchmarkComparison","dataQualityWarning","technicalDetail"] as const;
const CTX_FIELDS = [
  "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
  "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps",
  "processTrigger","processEndState","processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact",
  "programSponsor","accountableOwner","captureSessionCandidates","regulatoryContext","knownResistors",
  "integrationGaps","businessCaseReadiness","scopeInScope","scopeOutOfScope","scopeBoundaryNotes",
] as const;
const STEP_FIELDS = ["stepName","ownerRole","swimlane","description","systemTool","painPoints"] as const;
const READINESS_FIELDS = ["readinessSummary"] as const;

// ── GET plan (roadmap items for the Implement phase) ─────────────────────────
router.get("/plan/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const user = req.user!;
  const isConsultant = ["actimise_admin","actimise_consultant"].includes(user.role);

  const [roadmap, risks, decisions, successMetrics] = await Promise.all([
    db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)).orderBy(asc(roadmapItemsTable.sortOrder)),
    db.select().from(risksTable).where(eq(risksTable.engagementId, engId)).orderBy(asc(risksTable.riskScore)),
    db.select().from(decisionsTable).where(eq(decisionsTable.engagementId, engId)).orderBy(asc(decisionsTable.createdAt)),
    db.select().from(successMetricsTable).where(eq(successMetricsTable.engagementId, engId)),
  ]);

  let filteredRoadmap = roadmap;
  let filteredRisks = risks;
  if (!isConsultant) {
    const [[eng], releases] = await Promise.all([
      db.select({ deliveryMode: engagementsTable.deliveryMode, clientVisiblePhase: engagementsTable.clientVisiblePhase })
        .from(engagementsTable).where(eq(engagementsTable.id, engId)),
      db.select().from(artefactReleasesTable).where(eq(artefactReleasesTable.engagementId, engId)),
    ]);
    const planPhaseReleased = (eng?.clientVisiblePhase ?? 0) >= 5;
    if (!planPhaseReleased) {
      const isReviewedMode = eng?.deliveryMode === "reviewed";
      if (isReviewedMode) {
        const releaseMap = new Map(releases.map(r => [`${r.artefactType}:${r.artefactId}`, r]));
        filteredRoadmap = roadmap.filter(item => isClientVisible(false, releaseMap.get(`roadmap:${item.id}`) ?? null));
        filteredRisks = risks.filter(item => isClientVisible(false, releaseMap.get(`risk:${item.id}`) ?? null));
      }
    }
    // if planPhaseReleased, show all items — no per-artefact filtering needed
  }

  res.json({
    roadmap: decryptMany(filteredRoadmap, ROADMAP_FIELDS),
    risks: decryptMany(filteredRisks, RISK_FIELDS),
    decisions: decryptMany(decisions, DECISION_FIELDS),
    successMetrics: decryptMany(successMetrics, METRIC_FIELDS),
  });
});

// ── GET readiness plan ────────────────────────────────────────────────────────
router.get("/plan/:engId/readiness", requireAuth, async (req, res): Promise<void> => {
  try {
    const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
    const rows = await db.select().from(planReadinessTable).where(eq(planReadinessTable.engagementId, engId));
    if (!rows[0]) { res.json(null); return; }
    const row = rows[0];
    res.json({
      ...row,
      readinessSummary: row.readinessSummary
        ? (row.readinessSummary.startsWith("enc:v1:") ? decryptFields({ readinessSummary: row.readinessSummary } as any, READINESS_FIELDS).readinessSummary : row.readinessSummary)
        : null,
    });
  } catch (err: any) {
    console.error("Plan readiness GET error:", err);
    res.status(500).json({ error: err?.message ?? "Failed to fetch readiness plan" });
  }
});

// ── POST generate readiness plan ─────────────────────────────────────────────
router.post("/plan/:engId/readiness/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  try {
    const [selectedApproach, rawRecs, rawAnalysis, rawContext, rawSteps] = await Promise.all([
      fetchSelectedApproach(engId),
      db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
      db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
      db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
      db.select().from(processStepsTable)
        .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")))
        .orderBy(asc(processStepsTable.sortOrder)),
    ]);

    const recommendations = decryptMany(rawRecs, REC_FIELDS);
    const analysis = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS) : null;
    const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
    const tobeSteps = decryptMany(rawSteps, STEP_FIELDS);

    const planApproachBlock = selectedApproach ? buildApproachBlock(selectedApproach, "plan") : "";

    const prompt = `You are a senior management consultant with 30 years' experience delivering process improvement programmes. Use British English throughout.
${planApproachBlock}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

ANALYSIS RESULTS:
${analysis ? JSON.stringify({ inefficiencyScore: analysis.inefficiencyScore, bottleneckCount: analysis.bottleneckCount, reworkCount: analysis.reworkCount, keyObservations: analysis.keyObservations }) : "Not available"}

RECOMMENDATIONS TO IMPLEMENT:
${recommendations.map(r => `- ${r.title}: ${r.description}`).join("\n") || "None generated yet"}

TO-BE STEPS:
${tobeSteps.length > 0 ? tobeSteps.slice(0, 10).map(s => `${s.stepName} (${s.swimlane ?? s.ownerRole ?? "General"})`).join(", ") : "Not yet designed"}

Generate a detailed Change Readiness Plan calibrated to the selected programme approach above. The readinessSummary must be 4-6 sentences — a frank, consultant-quality narrative about whether this organisation and process are ready for change, what the biggest risks are, and what the critical success factors are. Write for a business audience.

Return ONLY a valid JSON object:
{
  "readinessSummary": "<4-6 sentence frank assessment of change readiness — opportunities, challenges, critical success factors>",
  "readinessScore": <integer 0-100 representing overall readiness>,
  "dimensions": [
    {
      "area": "People & Culture",
      "score": <0-100>,
      "status": "<ready|needs_work|at_risk>",
      "narrative": "<2-3 sentences assessing readiness in this dimension>",
      "actions": ["<specific action>", "<specific action>"]
    },
    {
      "area": "Process Maturity",
      "score": <0-100>,
      "status": "<ready|needs_work|at_risk>",
      "narrative": "<2-3 sentences>",
      "actions": ["<specific action>"]
    },
    {
      "area": "Technology & Systems",
      "score": <0-100>,
      "status": "<ready|needs_work|at_risk>",
      "narrative": "<2-3 sentences>",
      "actions": ["<specific action>"]
    },
    {
      "area": "Leadership & Sponsorship",
      "score": <0-100>,
      "status": "<ready|needs_work|at_risk>",
      "narrative": "<2-3 sentences>",
      "actions": ["<specific action>"]
    }
  ],
  "preconditions": [
    {
      "text": "<specific thing that must be in place before implementation starts>",
      "category": "<people|process|technology|governance>",
      "priority": "<critical|high|medium>",
      "done": false
    }
  ],
  "quickWins": [
    {
      "action": "<specific, concrete action that can be started in the next 1-2 weeks>",
      "owner": "<role responsible>",
      "timeframe": "<e.g. Week 1, Days 1-3>",
      "benefit": "<what this achieves immediately>",
      "effort": "<low|medium>"
    }
  ],
  "stakeholderImpacts": [
    {
      "role": "<job title or department>",
      "impactLevel": "<high|medium|low>",
      "impactType": "<positive|negative|mixed>",
      "description": "<what changes for them and why it matters>",
      "engagementAction": "<what needs to happen to bring them on board>"
    }
  ]
}

Rules:
- Produce exactly 4 dimensions (People & Culture, Process Maturity, Technology & Systems, Leadership & Sponsorship)
- Produce 5-8 preconditions
- Produce 4-6 quick wins (genuinely achievable in week 1-2, NOT the full implementation roadmap)
- Produce 3-6 stakeholder impact entries
- Be specific to this client and process — no generic text
- Quick wins must be distinct from the full implementation roadmap`;

    const raw = await generateText("You are a change readiness and programme planning expert. Return only valid JSON.", prompt, 4096);

    const jsonStr = extractJsonObject(raw);
    if (!jsonStr) { res.status(500).json({ error: "AI did not return valid JSON" }); return; }

    let parsed: any;
    try { parsed = JSON.parse(jsonStr); }
    catch { res.status(500).json({ error: "Failed to parse AI response" }); return; }

    const plainRecord = {
      engagementId: engId,
      readinessSummary: (parsed.readinessSummary as string) ?? null,
      readinessScore: typeof parsed.readinessScore === "number" ? Math.min(100, Math.max(0, parsed.readinessScore)) : null,
      dimensions: (parsed.dimensions ?? []) as any,
      preconditions: (parsed.preconditions ?? []) as any,
      quickWins: (parsed.quickWins ?? []) as any,
      stakeholderImpacts: (parsed.stakeholderImpacts ?? []) as any,
    };

    const encrypted = {
      ...plainRecord,
      readinessSummary: plainRecord.readinessSummary
        ? encryptFields({ readinessSummary: plainRecord.readinessSummary } as any, READINESS_FIELDS).readinessSummary
        : null,
    };

    await db.delete(planReadinessTable).where(eq(planReadinessTable.engagementId, engId));
    const [row] = await db.insert(planReadinessTable).values(encrypted).returning();

    await markPhaseGeneratedApproach(engId, "plan", selectedApproach);
    res.json({
      ...row,
      readinessSummary: plainRecord.readinessSummary,
    });
  } catch (err: any) {
    console.error("Plan readiness generate error:", err);
    res.status(500).json({ error: err?.message ?? "Failed to generate readiness plan" });
  }
});

// ── PATCH precondition done state ──────────────────────────────────────────────
router.patch("/plan/:engId/readiness/precondition/:idx", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const idx = parseInt(Array.isArray(req.params.idx) ? req.params.idx[0] : req.params.idx, 10);
  const { done } = req.body as { done: boolean };

  const rows = await db.select().from(planReadinessTable).where(eq(planReadinessTable.engagementId, engId));
  if (!rows[0]) { res.status(404).json({ error: "Readiness plan not found" }); return; }

  const preconditions = (rows[0].preconditions as any[]) ?? [];
  if (preconditions[idx]) preconditions[idx].done = Boolean(done);

  const [updated] = await db.update(planReadinessTable)
    .set({ preconditions: preconditions as any })
    .where(eq(planReadinessTable.engagementId, engId))
    .returning();

  res.json(updated);
});

// ── Roadmap CRUD (used by Implement phase) ────────────────────────────────────
router.post("/plan/:engId/roadmap/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." }); return;
  }

  const [selectedApproach, rawRecs, rawAnalysis, rawContext, rawRootCausesRoadmap] = await Promise.all([
    fetchSelectedApproach(engId),
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
  ]);
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const analysis = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS) : null;
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const rootCausesRoadmap = decryptMany(rawRootCausesRoadmap, ["title","description","severity","opportunitySize","expectedKpiEffect"] as const);
  const planApproachBlock = selectedApproach ? buildApproachBlock(selectedApproach, "plan") : "";

  const prompt = `Generate an implementation roadmap. The timeline, phases, and number of tasks MUST reflect the selected programme approach below.
${planApproachBlock}

RECOMMENDATIONS:
${JSON.stringify(recommendations)}

ANALYSIS RESULTS:
${JSON.stringify(analysis)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

ROOT CAUSES BEING ADDRESSED (use these to anchor roadmap items — each task should trace back to resolving a root cause):
${JSON.stringify(rootCausesRoadmap.map(rc => ({ title: rc.title, severity: (rc as any).severity, opportunity: (rc as any).opportunitySize })))}

Return valid JSON array. Each item in this format:
[
  {
    "description": "<specific task or initiative>",
    "phase": "<quick_wins|medium_term|long_term>",
    "owner": "<role responsible>",
    "timeline": "<e.g. Week 1-2, Month 2>",
    "impactLevel": "<high|medium|low>",
    "effortLevel": "<high|medium|low>",
    "dependencies": "<what must happen first or null>",
    "linkedRootCauseTitle": "<title of the root cause this task most directly addresses — copy exactly from the ROOT CAUSES list above, or null if it's a governance/admin task>"
  }
]

Generate 12-18 specific items. Each must:
- Be a concrete, actionable task
- Link back to a recommendation or analysis finding
- Be sequenced logically with dependencies noted`;

  const raw = await generateText("You are a programme manager with process improvement expertise.", prompt);

  let items: Array<Record<string, unknown>> = [];
  try {
    const jsonStr = extractJsonArray(raw);
    if (jsonStr) items = JSON.parse(jsonStr);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  // Preserve manually-added tasks; only delete AI-generated ones
  const manualItems = await db.select().from(roadmapItemsTable).where(
    and(eq(roadmapItemsTable.engagementId, engId), eq(roadmapItemsTable.source, "manual"))
  );
  await db.delete(roadmapItemsTable).where(
    and(eq(roadmapItemsTable.engagementId, engId), ne(roadmapItemsTable.source, "manual"))
  );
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
      linkedRootCauseTitle: (item.linkedRootCauseTitle as string) ?? null,
      status: "planned",
      source: "ai",
      sortOrder: i,
    };
    const [entry] = await db.insert(roadmapItemsTable).values(encryptFields(plainItem as any, ROADMAP_FIELDS)).returning();
    inserted.push(decryptFields(entry, ROADMAP_FIELDS));
  }
  await markPhaseGeneratedApproach(engId, "plan", selectedApproach);
  res.json({ items: inserted, preservedManualCount: manualItems.length });
});

router.post("/plan/:engId/roadmap", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { description, phase, owner, timeline, impactLevel, effortLevel, dependencies } = req.body;
  if (!description?.trim()) { res.status(400).json({ error: "description is required" }); return; }
  const existing = await db.select({ id: roadmapItemsTable.id }).from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));
  const plainItem = {
    engagementId: engId,
    description: description.trim(),
    phase: phase ?? "medium_term",
    impactLevel: impactLevel ?? "medium",
    effortLevel: effortLevel ?? "medium",
    owner: owner ?? null,
    timeline: timeline ?? null,
    dependencies: dependencies ?? null,
    source: "manual",
    sortOrder: existing.length,
    status: "not_started",
  };
  const [entry] = await db.insert(roadmapItemsTable).values(encryptFields(plainItem as any, ROADMAP_FIELDS)).returning();
  res.status(201).json(decryptFields(entry, ROADMAP_FIELDS));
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

// ── Risks CRUD ────────────────────────────────────────────────────────────────
router.post("/plan/:engId/risks/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." }); return;
  }

  const [selectedApproach, rawRecs, rawRoadmap, rawAnalysis, rawContext] = await Promise.all([
    fetchSelectedApproach(engId),
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)),
    db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
  ]);
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);
  const analysis = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS) : null;
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const planApproachBlock = selectedApproach ? buildApproachBlock(selectedApproach, "plan") : "";

  if (recommendations.length === 0 && roadmap.length === 0) {
    res.status(400).json({ error: "Generate a roadmap first before auto-generating risks." });
    return;
  }

  const prompt = `You are a senior management consultant and risk specialist. Generate a risk register calibrated to the selected programme approach. The risks, their categories, and mitigations MUST reflect the approach selected.
${planApproachBlock}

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
    const jsonStr = extractJsonArray(raw);
    if (jsonStr) items = JSON.parse(jsonStr);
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
  await markPhaseGeneratedApproach(engId, "plan", selectedApproach);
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
