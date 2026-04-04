import { Router } from "express";
import { db } from "@workspace/db";
import {
  captureSessionsTable,
  processStepsTable,
  processMapsTable,
  captureTranscriptsTable,
  captureProceduresTable,
  clientContextTable,
  marketResearchTable,
  discoveryMessagesTable,
  discoverySessionsTable,
} from "@workspace/db";
import { eq, and, asc } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { CreateCaptureSessionBody, CreateProcessStepBody, UpdateProcessStepBody } from "@workspace/api-zod";
import { sql } from "drizzle-orm";
import { generateText } from "../lib/ai";

const router = Router();

router.get("/capture/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const sessions = await db.select().from(captureSessionsTable).where(eq(captureSessionsTable.engagementId, engId)).orderBy(asc(captureSessionsTable.sortOrder));

  const sessionIds = sessions.map(s => s.id);
  let stepCounts: Record<number, number> = {};
  if (sessionIds.length > 0) {
    const counts = await db
      .select({ sessionId: processStepsTable.captureSessionId, count: sql<number>`count(*)::int` })
      .from(processStepsTable)
      .where(sql`${processStepsTable.captureSessionId} = ANY(ARRAY[${sql.join(sessionIds.map(id => sql`${id}`), sql`, `)}]::int[])`)
      .groupBy(processStepsTable.captureSessionId);
    counts.forEach(c => { if (c.sessionId) stepCounts[c.sessionId] = c.count; });
  }

  const sessionsWithCounts = sessions.map(s => ({ ...s, stepCount: stepCounts[s.id] ?? 0 }));
  const steps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)).orderBy(asc(processStepsTable.sortOrder));
  res.json({ sessions: sessionsWithCounts, steps });
});

router.post("/capture/:engId/sessions", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateCaptureSessionBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const existing = await db.select().from(captureSessionsTable).where(eq(captureSessionsTable.engagementId, engId));
  const sortOrder = existing.length;

  const [session] = await db.insert(captureSessionsTable).values({ engagementId: engId, ...parsed.data, status: "complete", sortOrder }).returning();
  res.status(201).json({ ...session, stepCount: 0 });
});

router.put("/capture/:engId/sessions/reorder", requireAuth, async (req, res): Promise<void> => {
  const { ids } = req.body as { ids: number[] };
  for (let i = 0; i < ids.length; i++) {
    await db.update(captureSessionsTable).set({ sortOrder: i }).where(eq(captureSessionsTable.id, ids[i]));
  }
  res.json({ ok: true });
});

router.delete("/capture/:engId/sessions/:sessionId", requireAuth, async (req, res): Promise<void> => {
  const sessionId = parseInt(Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId, 10);
  await db.delete(captureSessionsTable).where(eq(captureSessionsTable.id, sessionId));
  res.sendStatus(204);
});

router.get("/capture/:engId/steps", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const layer = req.query.layer as string | undefined;

  let steps;
  if (layer) {
    steps = await db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, layer)))
      .orderBy(asc(processStepsTable.sortOrder));
  } else {
    steps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)).orderBy(asc(processStepsTable.sortOrder));
  }
  res.json(steps);
});

router.post("/capture/:engId/steps", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateProcessStepBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const existing = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, parsed.data.layer ?? "asis")));
  const sortOrder = parsed.data.sortOrder ?? existing.length;

  const [step] = await db.insert(processStepsTable).values({ engagementId: engId, ...parsed.data, sortOrder }).returning();
  res.status(201).json(step);
});

router.patch("/capture/:engId/steps/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateProcessStepBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [step] = await db.update(processStepsTable).set(parsed.data).where(eq(processStepsTable.id, id)).returning();
  if (!step) { res.status(404).json({ error: "Not found" }); return; }
  res.json(step);
});

router.delete("/capture/:engId/steps/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(processStepsTable).where(eq(processStepsTable.id, id));
  res.sendStatus(204);
});

router.put("/capture/:engId/steps/reorder", requireAuth, async (req, res): Promise<void> => {
  const { ids } = req.body as { ids: number[] };
  for (let i = 0; i < ids.length; i++) {
    await db.update(processStepsTable).set({ sortOrder: i }).where(eq(processStepsTable.id, ids[i]));
  }
  res.json({ ok: true });
});

// ── AI: Process transcript from video recording ──────────────────────────────

router.post("/capture/:engId/process-from-transcript", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { transcript, sessionId } = req.body as { transcript: string; sessionId?: number };

  if (!transcript) { res.status(400).json({ error: "Transcript required" }); return; }

  // Store the raw transcript
  const [transcriptRecord] = await db.insert(captureTranscriptsTable).values({
    engagementId: engId,
    captureSessionId: sessionId ?? null,
    rawTranscript: transcript,
  }).returning();

  // Get discovery context to enrich the extraction
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const contextStr = context ? `Target process: ${context.targetProcess ?? "N/A"}\nSector: ${context.sector ?? "N/A"}\nProblem: ${context.problemStatement ?? "N/A"}` : "";

  const prompt = `You are analysing a video recording transcript of a business process walkthrough. Extract structured process steps with timestamps.

${contextStr ? `CLIENT CONTEXT:\n${contextStr}\n\n` : ""}TRANSCRIPT:
${transcript}

Return valid JSON with this structure:
{
  "steps": [
    {
      "stepName": "Step name (short, action-oriented)",
      "description": "What happens in this step",
      "timestamp": "MM:SS from transcript if available, else null",
      "ownerRole": "Who performs this step",
      "systemTool": "System or tool used",
      "stepClass": "manual|automated|decision|review",
      "stepType": "task|decision|start|end|subprocess",
      "isBottleneck": false,
      "isRework": false,
      "isValueAdd": true,
      "isAutomationCandidate": false,
      "painPoints": "Pain points mentioned",
      "inputs": "What is needed to start",
      "outputs": "What is produced",
      "handleTimeMinutes": null,
      "swimlane": "department or role swimlane"
    }
  ],
  "processName": "Overall process name",
  "summary": "Brief summary of the process captured"
}

Extract ALL steps mentioned. Be thorough. Assign realistic step types. Mark any mentioned pain points or rework.`;

  const raw = await generateText(
    "You are a process analyst expert. Extract business process steps accurately from transcripts. Return only valid JSON.",
    prompt,
    8192
  );

  let extracted: { steps: Record<string, unknown>[]; processName: string; summary: string } = { steps: [], processName: "", summary: "" };
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) extracted = JSON.parse(jsonMatch[0]);
  } catch {
    req.log.warn("Failed to parse extracted steps JSON");
  }

  // Update transcript with processed steps
  await db.update(captureTranscriptsTable).set({ processedStepsJson: JSON.stringify(extracted) }).where(eq(captureTranscriptsTable.id, transcriptRecord.id));

  // Auto-insert steps into processStepsTable
  const insertedSteps = [];
  const existingSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  let sortOrder = existingSteps.filter(s => s.layer === "asis").length;

  for (const step of extracted.steps ?? []) {
    const [inserted] = await db.insert(processStepsTable).values({
      engagementId: engId,
      captureSessionId: sessionId ?? null,
      layer: "asis",
      stepName: String(step.stepName ?? "Unnamed step"),
      description: step.description ? String(step.description) : null,
      ownerRole: step.ownerRole ? String(step.ownerRole) : null,
      systemTool: step.systemTool ? String(step.systemTool) : null,
      stepClass: String(step.stepClass ?? "manual"),
      stepType: String(step.stepType ?? "task"),
      isBottleneck: Boolean(step.isBottleneck),
      isRework: Boolean(step.isRework),
      isValueAdd: step.isValueAdd !== false,
      isAutomationCandidate: Boolean(step.isAutomationCandidate),
      painPoints: step.painPoints ? String(step.painPoints) : null,
      inputs: step.inputs ? String(step.inputs) : null,
      outputs: step.outputs ? String(step.outputs) : null,
      swimlane: step.swimlane ? String(step.swimlane) : null,
      sortOrder: sortOrder++,
    }).returning();
    insertedSteps.push(inserted);
  }

  res.json({ transcript: transcriptRecord, steps: insertedSteps, summary: extracted.summary, processName: extracted.processName });
});

// ── AI: Generate AS-IS process map ──────────────────────────────────────────

router.post("/capture/:engId/asis-map/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const steps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));

  if (steps.length === 0) { res.status(400).json({ error: "No AS-IS steps captured yet" }); return; }

  const stepsText = steps.map((s, i) => `${i + 1}. [${s.swimlane ?? s.ownerRole ?? "Process"}] ${s.stepName}${s.stepType === "decision" ? " (DECISION)" : ""}${s.isBottleneck ? " ⚠️BOTTLENECK" : ""}${s.isRework ? " 🔄REWORK" : ""}: ${s.description ?? ""}`).join("\n");

  const prompt = `Generate a Mermaid flowchart diagram for this AS-IS business process.

PROCESS STEPS:
${stepsText}

Requirements:
- Use Mermaid flowchart TD syntax
- Use swimlane subgraphs (one per role/department)
- Use correct shapes: rectangles for tasks, diamonds for decisions, rounded for start/end
- Show the flow with arrows
- Mark bottlenecks with a red stroke or comment
- Keep node IDs short (step1, step2, etc.)
- Maximum 50 nodes
- Return ONLY the Mermaid syntax, no markdown fences, no explanation

Example format:
flowchart TD
    subgraph Finance
        step1[Invoice Received]
        step2{Approve?}
    end
    step1 --> step2`;

  const raw = await generateText(
    "You are a process mapping expert. Generate valid Mermaid flowchart diagrams. Return only the Mermaid syntax.",
    prompt,
    4096
  );

  // Clean the response — remove markdown fences if present
  const mermaidSyntax = raw.replace(/^```(?:mermaid)?\n?/gm, "").replace(/```$/gm, "").trim();

  // Store the map
  const existing = await db.select().from(processMapsTable).where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "asis")));
  let map;
  if (existing[0]) {
    [map] = await db.update(processMapsTable).set({ mermaidSyntax, updatedAt: new Date() }).where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "asis"))).returning();
  } else {
    [map] = await db.insert(processMapsTable).values({ engagementId: engId, layer: "asis", mermaidSyntax, description: `AS-IS Process Map for engagement ${engId}` }).returning();
  }

  res.json(map);
});

router.get("/capture/:engId/asis-map", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [map] = await db.select().from(processMapsTable).where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "asis")));
  res.json(map ?? null);
});

// ── AI: Generate market research enhanced with capture data ──────────────────

router.post("/capture/:engId/market-research/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const steps = await db.select().from(processStepsTable).where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis"))).orderBy(asc(processStepsTable.sortOrder));

  const painPoints = steps.filter(s => s.painPoints).map(s => `${s.stepName}: ${s.painPoints}`).join("\n");
  const bottlenecks = steps.filter(s => s.isBottleneck).map(s => s.stepName).join(", ");
  const automationCandidates = steps.filter(s => s.isAutomationCandidate).map(s => s.stepName).join(", ");

  const prompt = `Generate comprehensive market research for a process improvement engagement.

CLIENT CONTEXT:
${context ? JSON.stringify({ sector: context.sector, targetProcess: context.targetProcess, problemStatement: context.problemStatement, systemsInUse: context.systemsInUse, companySize: context.companySize }) : "No context captured yet"}

PROCESS INTELLIGENCE:
- Total steps: ${steps.length}
- Pain points identified: ${painPoints || "None yet"}
- Bottlenecks: ${bottlenecks || "None identified"}
- Automation candidates: ${automationCandidates || "None identified"}
- Systems in use: ${[...new Set(steps.filter(s => s.systemTool).map(s => s.systemTool))].join(", ") || "Unknown"}

Return valid JSON:
{
  "sectorBenchmarks": "Key performance benchmarks for this sector/process type with specific numbers",
  "bestPractices": "Top 5-7 established best practices for this process type",
  "regulatoryContext": "Relevant regulations, compliance standards and audit requirements",
  "technologyLandscape": "Leading technologies and vendors for automating/improving this process, with notes on fit",
  "competitorApproaches": "How leading organisations in this sector handle this process",
  "improvementOpportunities": "Specific improvement opportunities identified from the process data above",
  "estimatedImprovementPotential": "Estimated % improvement potential for time, cost, error rate"
}`;

  const raw = await generateText(
    "You are a market research and management consulting expert with deep sector knowledge. Be specific, evidence-based, and reference real benchmarks where possible.",
    prompt,
    8192
  );

  let research: Record<string, string | null> = {};
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) research = JSON.parse(jsonMatch[0]);
  } catch {
    research = { sectorBenchmarks: raw, bestPractices: null, regulatoryContext: null, technologyLandscape: null };
  }

  const existing = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(marketResearchTable).set(research).where(eq(marketResearchTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(marketResearchTable).values({ engagementId: engId, ...research }).returning();
  }
  res.json(result);
});

// ── AI: Generate procedures from process steps ───────────────────────────────

router.post("/capture/:engId/procedures/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const steps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));

  if (steps.length === 0) { res.status(400).json({ error: "No process steps to generate procedures from" }); return; }

  const stepsText = steps.map((s, i) => JSON.stringify({
    num: i + 1, stepName: s.stepName, description: s.description, ownerRole: s.ownerRole, systemTool: s.systemTool, inputs: s.inputs, outputs: s.outputs, painPoints: s.painPoints
  })).join("\n");

  const prompt = `Generate detailed work procedures for each process step.

PROCESS STEPS:
${stepsText}

For each step, create a procedure. Return valid JSON array:
[
  {
    "processStep": "Step name",
    "procedure": "Detailed step-by-step procedure text (numbered list, practical instructions)",
    "role": "Who performs this",
    "tools": "Tools/systems needed",
    "inputs": "What is needed before starting",
    "outputs": "What is produced/delivered"
  }
]

Be practical and specific. Include decision criteria, common errors to avoid, and quality checks.`;

  const raw = await generateText(
    "You are a business process analyst and technical writer creating practical work procedures.",
    prompt,
    8192
  );

  let procedures: Record<string, string>[] = [];
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) procedures = JSON.parse(jsonMatch[0]);
  } catch {
    req.log.warn("Failed to parse procedures JSON");
  }

  // Clear existing and re-insert
  await db.delete(captureProceduresTable).where(eq(captureProceduresTable.engagementId, engId));
  const inserted = [];
  for (const p of procedures) {
    const [proc] = await db.insert(captureProceduresTable).values({
      engagementId: engId,
      processStep: p.processStep ?? "Unknown",
      procedure: p.procedure ?? "",
      role: p.role ?? null,
      tools: p.tools ?? null,
      inputs: p.inputs ?? null,
      outputs: p.outputs ?? null,
    }).returning();
    inserted.push(proc);
  }

  res.json(inserted);
});

router.get("/capture/:engId/procedures", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const procedures = await db.select().from(captureProceduresTable).where(eq(captureProceduresTable.engagementId, engId));
  res.json(procedures);
});

// ── AI: Generate TO-BE map ───────────────────────────────────────────────────

router.get("/design/:engId/tobe-map", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [map] = await db.select().from(processMapsTable).where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "tobe")));
  res.json(map ?? null);
});

router.post("/design/:engId/tobe-map/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const asiSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));

  const tobeSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "tobe")))
    .orderBy(asc(processStepsTable.sortOrder));

  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const [marketResearch] = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));

  const stepsToMap = tobeSteps.length > 0 ? tobeSteps : asiSteps;
  const stepsText = stepsToMap.map((s, i) => `${i + 1}. [${s.swimlane ?? s.ownerRole ?? "Process"}] ${s.stepName}${s.isAutomationCandidate ? " ⚡AUTOMATED" : ""}${s.stepType === "decision" ? " (DECISION)" : ""}: ${s.description ?? ""}`).join("\n");

  const prompt = `Generate a Mermaid flowchart for the TO-BE (future state) business process.

${context ? `TARGET PROCESS: ${context.targetProcess ?? "N/A"}\nSUCCESS CRITERIA: ${context.successCriteria ?? "N/A"}` : ""}
${marketResearch?.bestPractices ? `BEST PRACTICES TO INCORPORATE:\n${marketResearch.bestPractices}` : ""}

${tobeSteps.length > 0 ? "TO-BE STEPS:" : "AS-IS STEPS (improve these for the TO-BE state):"}
${stepsText}

Generate an IMPROVED future-state process map that:
- Eliminates bottlenecks and rework loops
- Shows automation where marked
- Reduces steps where possible
- Incorporates best practices
- Uses Mermaid flowchart TD syntax with swimlane subgraphs
- Shows BEFORE/AFTER improvements in comments if significant changes

Return ONLY the Mermaid syntax, no markdown fences, no explanation.`;

  const raw = await generateText(
    "You are a process improvement expert. Generate optimised future-state Mermaid flowcharts. Return only Mermaid syntax.",
    prompt,
    4096
  );

  const mermaidSyntax = raw.replace(/^```(?:mermaid)?\n?/gm, "").replace(/```$/gm, "").trim();

  const existing = await db.select().from(processMapsTable).where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "tobe")));
  let map;
  if (existing[0]) {
    [map] = await db.update(processMapsTable).set({ mermaidSyntax, updatedAt: new Date() }).where(and(eq(processMapsTable.engagementId, engId), eq(processMapsTable.layer, "tobe"))).returning();
  } else {
    [map] = await db.insert(processMapsTable).values({ engagementId: engId, layer: "tobe", mermaidSyntax, description: `TO-BE Process Map for engagement ${engId}` }).returning();
  }

  res.json(map);
});

export default router;
