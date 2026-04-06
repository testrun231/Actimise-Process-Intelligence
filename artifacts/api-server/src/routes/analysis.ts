import { Router } from "express";
import { db } from "@workspace/db";
import {
  analysisResultsTable,
  rootCausesTable,
  processStepsTable,
  clientContextTable,
  baselineMetricsTable,
  discoverySessionsTable,
  discoveryMessagesTable,
  marketResearchTable,
  engagementsTable,
} from "@workspace/db";
import { eq, asc } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { generateText } from "../lib/ai";
import { CreateRootCauseBody, UpdateRootCauseBody } from "@workspace/api-zod";

const router = Router();

router.get("/analysis/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [result] = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  const rootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)).orderBy(asc(rootCausesTable.createdAt));
  res.json({ result: result ?? null, rootCauses });
});

router.post("/analysis/:engId/run", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  // Gather all upstream data
  const steps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const asisSteps = steps.filter(s => s.layer === "asis");
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const metrics = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId));
  const [session] = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId));
  let transcript = "";
  if (session) {
    const messages = await db.select().from(discoveryMessagesTable).where(eq(discoveryMessagesTable.sessionId, session.id)).orderBy(asc(discoveryMessagesTable.createdAt));
    transcript = messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
  }
  const [research] = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));

  // Compute hard metrics
  let totalCycleTime = 0;
  let totalHandleTime = 0;
  let totalWaitTime = 0;
  let valueAddCount = 0;
  let manualCount = 0;
  let bottleneckCount = 0;
  let reworkCount = 0;

  asisSteps.forEach(s => {
    totalHandleTime += s.handleTimeMinutes ?? 0;
    totalWaitTime += s.waitTimeMinutes ?? 0;
    if (s.isValueAdd) valueAddCount++;
    if (s.stepClass === "manual") manualCount++;
    if (s.isBottleneck) bottleneckCount++;
    if (s.isRework) reworkCount++;
  });
  totalCycleTime = totalHandleTime + totalWaitTime;

  const valueAddRatio = asisSteps.length > 0 ? valueAddCount / asisSteps.length : null;
  const manualStepRatio = asisSteps.length > 0 ? manualCount / asisSteps.length : null;

  // Build data quality warning
  const warnings: string[] = [];
  if (!context) warnings.push("No discovery context extracted");
  if (asisSteps.length === 0) warnings.push("No As-Is process steps captured");
  if (metrics.length === 0) warnings.push("No baseline metrics recorded");
  if (!transcript) warnings.push("No discovery interview transcript");
  const dataQualityWarning = warnings.length > 0 ? `Data quality issues: ${warnings.join("; ")}` : null;

  const stepsJson = JSON.stringify(asisSteps.map(s => ({
    name: s.stepName,
    description: s.description,
    owner: s.ownerRole,
    system: s.systemTool,
    class: s.stepClass,
    type: s.stepType,
    handleTime: s.handleTimeMinutes,
    waitTime: s.waitTimeMinutes,
    isBottleneck: s.isBottleneck,
    isRework: s.isRework,
    isValueAdd: s.isValueAdd,
    isAutomationCandidate: s.isAutomationCandidate,
    painPoints: s.painPoints,
  })), null, 2);

  const computedMetrics = {
    totalCycleTimeMinutes: totalCycleTime,
    totalHandleTimeMinutes: totalHandleTime,
    totalWaitTimeMinutes: totalWaitTime,
    valueAddRatio,
    manualStepRatio,
    bottleneckCount,
    reworkCount,
    stepCount: asisSteps.length,
  };

  const prompt = `You are a senior management consultant writing a formal process diagnostic report for a client.

LANGUAGE RULES — strictly enforced:
- Write in plain, professional business English only
- NEVER reference JSON field names, schema properties, or variable names (e.g. never write "isBottleneck", "manualStepRatio", "reworkCount", "handleTimeMinutes" — translate them to human language instead)
- NEVER include brackets, curly braces, code notation, or raw data dumps in text fields
- Where a step is flagged as a bottleneck, say "the [Step Name] step is a bottleneck" — not "isBottleneck: true"
- Where 50% of steps are manual, say "half of the process steps are performed manually" — not "manualStepRatio = 0.5"
- Be concise and direct — this is read by business stakeholders, not developers
- Where data is missing or insufficient, say so in one plain sentence

COMPUTED PROCESS METRICS:
${JSON.stringify(computedMetrics, null, 2)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not provided")}

BASELINE METRICS:
${JSON.stringify(metrics.length > 0 ? metrics : "None recorded")}

DISCOVERY TRANSCRIPT:
${transcript || "No transcript available"}

AS-IS PROCESS STEPS (${asisSteps.length} steps):
${stepsJson}

MARKET RESEARCH:
${JSON.stringify(research ?? "Not available")}

Return valid JSON with this exact structure. All text must be clean business English — no field names, no JSON notation, no code:
{
  "inefficiencyScore": <integer 0-100, higher = more inefficient>,
  "inefficiencyExplanation": "<2-3 plain-English sentences explaining the score — cite step names and specific observations, no field names>",
  "keyObservations": [
    "<observation 1 — one clear sentence citing a specific step or pattern>",
    "<observation 2>",
    "<observation 3 — up to 6 total>"
  ],
  "automationOpportunities": [
    {
      "step": "<step name>",
      "opportunity": "<one concise sentence describing what to automate and the expected benefit>"
    }
  ],
  "businessCaseEstimate": "<2-3 sentences giving a plain-English indicative value and rationale. State assumptions. If insufficient data, say so plainly.>",
  "benchmarkComparison": "<1-2 sentences comparing to sector norms if research is available, otherwise one sentence stating it is not available for this engagement>",
  "rootCauses": [
    {
      "title": "<short root cause title — max 8 words>",
      "description": "<2-3 plain-English sentences describing the root cause and why it matters>",
      "linkedSteps": "<comma-separated step names most affected>",
      "category": "<one of: process / technology / people / governance>"
    }
  ]
}`;

  const raw = await generateText("You are a management consultant AI. Produce grounded, evidence-based analysis.", prompt);

  let analysisData: Record<string, unknown> = {};
  let rootCauses: Array<Record<string, string>> = [];
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      analysisData = JSON.parse(jsonMatch[0]);
      rootCauses = (analysisData.rootCauses as Array<Record<string, string>>) ?? [];
      delete analysisData.rootCauses;
    }
  } catch {
    analysisData = { keyObservations: raw };
  }

  // Serialize list fields — new format returns arrays, store as JSON strings so the schema stays unchanged
  const rawObservations = analysisData.keyObservations;
  const keyObservationsStr = Array.isArray(rawObservations)
    ? JSON.stringify(rawObservations)
    : typeof rawObservations === "string" ? rawObservations : null;

  const rawAuto = analysisData.automationOpportunities;
  const automationOpportunitiesStr = Array.isArray(rawAuto)
    ? JSON.stringify(rawAuto)
    : typeof rawAuto === "string" ? rawAuto : null;

  const resultValues = {
    engagementId: engId,
    inefficiencyScore: typeof analysisData.inefficiencyScore === "number" ? analysisData.inefficiencyScore : null,
    inefficiencyExplanation: (analysisData.inefficiencyExplanation as string) ?? null,
    keyObservations: keyObservationsStr,
    automationOpportunities: automationOpportunitiesStr,
    businessCaseEstimate: (analysisData.businessCaseEstimate as string) ?? null,
    benchmarkComparison: (analysisData.benchmarkComparison as string) ?? null,
    totalCycleTimeMinutes: totalCycleTime || null,
    totalHandleTimeMinutes: totalHandleTime || null,
    totalWaitTimeMinutes: totalWaitTime || null,
    valueAddRatio,
    manualStepRatio,
    bottleneckCount,
    reworkCount,
    dataQualityWarning,
    isDraft: true,
  };

  const existing = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(analysisResultsTable).set(resultValues).where(eq(analysisResultsTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(analysisResultsTable).values(resultValues).returning();
  }

  // Upsert root causes
  await db.delete(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  for (const rc of rootCauses) {
    await db.insert(rootCausesTable).values({
      engagementId: engId,
      title: rc.title ?? "Root Cause",
      description: rc.description ?? "",
      whyChain: rc.whyChain ?? null,
      linkedSteps: rc.linkedSteps ?? null,
      category: rc.category ?? null,
    });
  }

  res.json(result);
});

router.get("/analysis/:engId/root-causes", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const rcs = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)).orderBy(asc(rootCausesTable.createdAt));
  res.json(rcs);
});

router.post("/analysis/:engId/root-causes", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateRootCauseBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rc] = await db.insert(rootCausesTable).values({ engagementId: engId, ...parsed.data }).returning();
  res.status(201).json(rc);
});

router.patch("/analysis/:engId/root-causes/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateRootCauseBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rc] = await db.update(rootCausesTable).set(parsed.data).where(eq(rootCausesTable.id, id)).returning();
  if (!rc) { res.status(404).json({ error: "Not found" }); return; }
  res.json(rc);
});

router.delete("/analysis/:engId/root-causes/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(rootCausesTable).where(eq(rootCausesTable.id, id));
  res.sendStatus(204);
});

export default router;
