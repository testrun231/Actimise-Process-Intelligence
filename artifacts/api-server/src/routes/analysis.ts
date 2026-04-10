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
  recommendationsTable,
  techRecommendationsTable,
} from "@workspace/db";
import { eq, asc } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { generateText, extractJsonObject } from "../lib/ai";
import { CreateRootCauseBody, UpdateRootCauseBody } from "@workspace/api-zod";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";

const router = Router();

const ANALYSIS_FIELDS = ["inefficiencyExplanation","keyObservations","automationOpportunities","businessCaseEstimate","benchmarkComparison","dataQualityWarning","technicalDetail"] as const;
const RC_FIELDS = ["title","description","whyChain","linkedSteps","impactedKpi","opportunitySize"] as const;
const CTX_FIELDS = ["businessDescription","sector","companySize","geography","targetProcess","problemStatement","systemsInUse","previousAttempts","constraints","successCriteria","painPoints"] as const;
const MSG_FIELDS = ["content"] as const;
const METRIC_FIELDS = ["metricName","currentValue","notes"] as const;
const RESEARCH_FIELDS = ["sectorBenchmarks","bestPractices","regulatoryContext","technologyLandscape"] as const;
const STEP_FIELDS = ["stepName","description","painPoints","inputs","outputs"] as const;

router.get("/analysis/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [result] = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  const rootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)).orderBy(asc(rootCausesTable.createdAt));
  res.json({
    result: result ? decryptFields(result, ANALYSIS_FIELDS) : null,
    rootCauses: decryptMany(rootCauses, RC_FIELDS),
  });
});

router.post("/analysis/:engId/run", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const rawSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const steps = decryptMany(rawSteps, STEP_FIELDS);
  const asisSteps = steps.filter(s => s.layer === "asis");

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;

  const rawMetrics = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId));
  const metrics = decryptMany(rawMetrics, METRIC_FIELDS);

  const [session] = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId));
  let transcript = "";
  if (session) {
    const rawMessages = await db.select().from(discoveryMessagesTable).where(eq(discoveryMessagesTable.sessionId, session.id)).orderBy(asc(discoveryMessagesTable.createdAt));
    const messages = decryptMany(rawMessages, MSG_FIELDS);
    transcript = messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
  }

  const rawResearch = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));
  const research = rawResearch[0] ? decryptFields(rawResearch[0], RESEARCH_FIELDS) : null;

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

  const warnings: string[] = [];
  if (!context) warnings.push("No discovery context extracted");
  if (asisSteps.length === 0) warnings.push("No As-Is process steps captured");
  if (metrics.length === 0) warnings.push("No baseline metrics recorded");
  if (!transcript) warnings.push("No discovery interview transcript");
  const dataQualityWarning = warnings.length > 0 ? `Data quality issues: ${warnings.join("; ")}` : null;

  // Hard block: refuse to generate if there is literally no substantive data to analyse
  const hasSubstantiveData = asisSteps.length > 0 || (transcript && transcript.length > 50) || context;
  if (!hasSubstantiveData) {
    res.status(422).json({
      error: "insufficient_data",
      message: "The analysis cannot run because no process data has been captured yet. Complete the Capture phase (add process steps) and run a Discovery session before generating the diagnostic report.",
    });
    return;
  }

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

  const prompt = `You are a senior management consultant writing a formal process diagnostic report for a client. You must produce TWO views of the analysis simultaneously: a plain-English executive summary, and a detailed technical breakdown for process analysts and IT stakeholders.

LANGUAGE RULES — strictly enforced for all text fields:
- Write in British English throughout (use "analyse" not "analyze", "optimise" not "optimize", "organisation" not "organization", "recognise" not "recognize", "prioritise" not "prioritize")
- NEVER reference JSON field names, schema properties, or variable names in any text field (never write "isBottleneck: true", "manualStepRatio", "reworkCount", "handleTimeMinutes" — always translate to human language)
- NEVER include raw JSON, brackets, curly braces, or code notation in text fields
- Where a step is flagged as a bottleneck, write "the [Step Name] step is a bottleneck" — not "isBottleneck: true"
- Where 50% of steps are manual, write "half of the process steps are performed manually" — not "manualStepRatio = 0.5"
- Where data is missing, state this clearly in one plain sentence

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

Return valid JSON with this exact structure. All text must be clean British business English:
{
  "inefficiencyScore": <integer 0-100, higher = more inefficient>,
  "inefficiencyExplanation": "<2-3 plain sentences explaining the score — cite specific step names, no field names>",
  "keyObservations": [
    "<observation 1 — one clear sentence citing a specific step or pattern>",
    "<observation 2>",
    "<up to 6 total>"
  ],
  "automationOpportunities": [
    {
      "step": "<step name in Title Case — e.g. 'Send Welcome Email', 'Upload Supporting Documents', 'Copy Client Details Into CRM'>",
      "opportunity": "<one concise sentence describing what to automate and the expected benefit>"
    }
  ],
  "businessCaseEstimate": "<2-3 sentences giving an indicative value and rationale with stated assumptions>",
  "benchmarkComparison": "<1-2 sentences comparing to sector norms, or stating benchmarks are unavailable>",
  "rootCauses": [
    {
      "title": "<short root cause title — max 8 words>",
      "description": "<2-3 plain sentences describing the root cause and why it matters>",
      "linkedSteps": "<comma-separated step names most affected>",
      "category": "<one of: process / technology / people / governance>",
      "severity": "<one of: critical / high / medium / low — how severely this root cause degrades performance>",
      "confidenceLevel": "<one of: proven / likely / hypothesis — how well-evidenced this root cause is>",
      "impactedKpi": "<the primary KPI this root cause degrades, e.g. Cycle time / Error rate / Cost per case / Customer wait time>",
      "opportunitySize": "<a concise, specific statement of what fixing this root cause could deliver, e.g. 'Estimated 35–50% reduction in approval wait time affecting all cases'>",
      "sortOrder": <integer, 0 = highest severity, order by severity then opportunity>
    }
  ],
  "technicalDetail": {
    "metricsBreakdown": "<Detailed paragraph: explain each computed metric with the underlying calculation shown in plain English. Explain what the ratios mean and what they imply about the process. If values are zero or null, explain why (e.g. timing data not yet captured).>",
    "observationEvidence": [
      {
        "observation": "<repeat the key finding>",
        "evidence": "<the specific data points, step attributes, and transcript quotes that support this finding>",
        "methodology": "<how this conclusion was reached — what signals were combined>"
      }
    ],
    "rootCauseDetail": [
      {
        "title": "<same title as in summary>",
        "whyChain": "<Full 5-Whys chain written as numbered steps. Each step must be a complete sentence. Start with the observable symptom and drill to the systemic root cause.>",
        "dataEvidence": "<specific step names, metrics, and transcript quotes that evidence this root cause>",
        "linkedSteps": "<same as summary>"
      }
    ],
    "automationEvidence": [
      {
        "step": "<step name>",
        "indicators": "<what specific attributes of this step make it an automation candidate — be precise>",
        "implementationApproach": "<one paragraph: what tooling or approach would deliver this, what the integration points are, and what the estimated complexity is (low/medium/high)>",
        "estimatedBenefit": "<quantified or qualified benefit statement with stated assumptions>"
      }
    ],
    "businessCaseWorkings": "<Full paragraph with explicit assumptions, calculation methodology, and sensitivity. Show your working. State the confidence level and what additional data would sharpen the estimate.>",
    "dataQualityAssessment": "<Detailed assessment: what data was available, what was missing, how data gaps affected the analysis, and what to capture before the next analysis run to improve confidence.>"
  }
}`;

  const raw = await generateText("You are a management consultant AI. Produce grounded, evidence-based analysis.", prompt);

  let analysisData: Record<string, unknown> = {};
  let rootCauses: Array<Record<string, string>> = [];
  try {
    const jsonStr = extractJsonObject(raw);
    if (jsonStr) {
      analysisData = JSON.parse(jsonStr);
      rootCauses = (analysisData.rootCauses as Array<Record<string, string>>) ?? [];
      delete analysisData.rootCauses;
    }
  } catch {
    // Leave analysisData empty — individual fields will be null
  }

  const rawObservations = analysisData.keyObservations;
  const keyObservationsStr = Array.isArray(rawObservations)
    ? JSON.stringify(rawObservations)
    : typeof rawObservations === "string" ? rawObservations : null;

  const rawAuto = analysisData.automationOpportunities;
  const automationOpportunitiesStr = Array.isArray(rawAuto)
    ? JSON.stringify(rawAuto)
    : typeof rawAuto === "string" ? rawAuto : null;

  const technicalDetailObj = analysisData.technicalDetail ?? null;
  const technicalDetailStr = technicalDetailObj ? JSON.stringify(technicalDetailObj) : null;

  const plainValues = {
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
    technicalDetail: technicalDetailStr,
    isDraft: true,
  };

  const resultValues = encryptFields(plainValues as any, ANALYSIS_FIELDS);

  const existing = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(analysisResultsTable).set(resultValues).where(eq(analysisResultsTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(analysisResultsTable).values(resultValues).returning();
  }

  // Null out FK references in design tables before deleting root causes
  await db.update(recommendationsTable)
    .set({ linkedRootCauseId: null } as any)
    .where(eq(recommendationsTable.engagementId, engId));
  await db.update(techRecommendationsTable)
    .set({ linkedRootCauseId: null } as any)
    .where(eq(techRecommendationsTable.engagementId, engId));
  await db.delete(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  for (let i = 0; i < rootCauses.length; i++) {
    const rc = rootCauses[i];
    await db.insert(rootCausesTable).values(encryptFields({
      engagementId: engId,
      title: rc.title ?? "Root Cause",
      description: rc.description ?? "",
      whyChain: rc.whyChain ?? null,
      linkedSteps: rc.linkedSteps ?? null,
      category: rc.category ?? null,
      severity: rc.severity ?? null,
      confidenceLevel: rc.confidenceLevel ?? null,
      impactedKpi: rc.impactedKpi ?? null,
      opportunitySize: rc.opportunitySize ?? null,
      sortOrder: typeof rc.sortOrder === "number" ? rc.sortOrder : i,
    }, RC_FIELDS));
  }

  res.json(decryptFields(result, ANALYSIS_FIELDS));
});

router.get("/analysis/:engId/root-causes", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const rcs = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)).orderBy(asc(rootCausesTable.createdAt));
  res.json(decryptMany(rcs, RC_FIELDS));
});

router.post("/analysis/:engId/root-causes", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateRootCauseBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rc] = await db.insert(rootCausesTable).values(encryptFields({ engagementId: engId, ...parsed.data }, RC_FIELDS)).returning();
  res.status(201).json(decryptFields(rc, RC_FIELDS));
});

router.patch("/analysis/:engId/root-causes/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateRootCauseBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [rc] = await db.update(rootCausesTable).set(encryptFields(parsed.data as any, RC_FIELDS)).where(eq(rootCausesTable.id, id)).returning();
  if (!rc) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(rc, RC_FIELDS));
});

router.delete("/analysis/:engId/root-causes/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(rootCausesTable).where(eq(rootCausesTable.id, id));
  res.sendStatus(204);
});

export default router;
