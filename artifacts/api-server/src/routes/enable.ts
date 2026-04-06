import { Router } from "express";
import { db } from "@workspace/db";
import {
  sopEntriesTable,
  governanceModelTable,
  trainingMaterialsTable,
  processStepsTable,
  clientContextTable,
  recommendationsTable,
  roadmapItemsTable,
} from "@workspace/db";
import { eq, asc } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { generateText } from "../lib/ai";

const router = Router();

router.get("/enable/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const sops = await db.select().from(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId)).orderBy(asc(sopEntriesTable.id));
  const [governance] = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId));
  const trainingMaterials = await db.select().from(trainingMaterialsTable).where(eq(trainingMaterialsTable.engagementId, engId)).orderBy(asc(trainingMaterialsTable.id));
  res.json({ sops, governance: governance ?? null, trainingMaterials });
});

// Bulk generate all three (used by portal)
router.post("/enable/:engId/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const steps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const tobe = steps.filter(s => s.layer === "tobe");
  const asis = steps.filter(s => s.layer === "asis");
  const targetSteps = tobe.length > 0 ? tobe : asis;
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const recommendations = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const roadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));

  // Generate SOPs — use process steps if available, otherwise derive from recommendations
  const hasSteps = targetSteps.length > 0;
  const sopContext = hasSteps
    ? `PROCESS STEPS TO CREATE SOPs FOR:\n${JSON.stringify(targetSteps)}`
    : `No process steps have been captured yet. Instead, generate SOPs based on the recommendations below — create one SOP per key recommendation or logical workstream.\n\nRECOMMENDATIONS:\n${JSON.stringify(recommendations)}\n\nROADMAP ITEMS:\n${JSON.stringify(roadmap)}`;

  const sopPrompt = `You are a senior process documentation specialist with 30 years of BA experience. Generate professional, industry-standard SOPs. Use British English throughout. Always generate at least 3–5 SOPs.

${sopContext}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

Return a JSON array. Each SOP must be highly specific, role-named, and actionable:
[
  {
    "processStepId": null,
    "stepName": "<clear, specific name for this procedure>",
    "purpose": "<why this procedure exists — business rationale in 1-2 sentences>",
    "scope": "<what is in scope and explicitly what is out of scope>",
    "rolesAndResponsibilities": "<specific named roles and what each does — use RACI language>",
    "trigger": "<the specific event or condition that starts this procedure>",
    "requiredInputs": "<documents, data, system states required before starting>",
    "procedure": "<numbered sub-steps: 1. Do X\\n2. Check Y\\n3. Approve Z — be precise, minimum 5 steps>",
    "decisionRules": "<clear decision criteria: IF condition THEN action>",
    "qualityChecks": "<specific verification steps and acceptance criteria>",
    "approvalRules": "<who must approve what, under what conditions>",
    "exceptionHandling": "<what to do when things go wrong — specific scenarios>",
    "escalationPath": "<named roles and time thresholds for escalation>"
  }
]`;

  const sopRaw = await generateText("You are a process documentation expert. Use British English.", sopPrompt);
  let sops: Array<Record<string, unknown>> = [];
  try {
    const m = sopRaw.match(/\[[\s\S]*\]/);
    if (m) sops = JSON.parse(m[0]);
  } catch { }

  await db.delete(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId));
  const insertedSops = [];
  for (const sop of sops) {
    const [entry] = await db.insert(sopEntriesTable).values({
      engagementId: engId,
      processStepId: (sop.processStepId as number | null) ?? null,
      stepName: (sop.stepName as string) ?? "Step",
      purpose: (sop.purpose as string) ?? null,
      scope: (sop.scope as string) ?? null,
      rolesAndResponsibilities: (sop.rolesAndResponsibilities as string) ?? null,
      trigger: (sop.trigger as string) ?? null,
      requiredInputs: (sop.requiredInputs as string) ?? null,
      procedure: (sop.procedure as string) ?? null,
      decisionRules: (sop.decisionRules as string) ?? null,
      qualityChecks: (sop.qualityChecks as string) ?? null,
      approvalRules: (sop.approvalRules as string) ?? null,
      exceptionHandling: (sop.exceptionHandling as string) ?? null,
      escalationPath: (sop.escalationPath as string) ?? null,
      isDraft: true,
    }).returning();
    insertedSops.push(entry);
  }

  // Generate Governance
  const govPrompt = `Generate a structured governance framework for sustainable process ownership. Use British English throughout.

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

IMPLEMENTED CHANGES:
${JSON.stringify(recommendations)}

IMPLEMENTATION ROADMAP:
${JSON.stringify(roadmap)}

Return valid JSON (not an array). Be specific, structured, and use named roles from the context:
{
  "processOwner": "<specific named role with authority and accountability>",
  "reviewCadence": "<structured cadence: Daily: [what/who/duration]. Weekly: [what/who/duration]. Monthly: [what/who/duration]. Quarterly: [what/who/duration]>",
  "kpis": "<pipe-separated KPIs with targets: KPI Name: target | KPI Name: target>",
  "governanceStructure": "<steering committee, process council structure — who sits on it, quorum, mandate>",
  "escalationRoutes": "<tiered escalation: Level 1: [role] for [issue type] within [timeframe]. Level 2: [role] for [issue type] within [timeframe]>",
  "day30Checkpoints": "<specific items to review at 30 days — named metrics, named owners>",
  "day60Checkpoints": "<specific items to review at 60 days — named metrics, named owners>",
  "day90Checkpoints": "<specific items to review at 90 days — named metrics, named owners>"
}`;

  const govRaw = await generateText("You are a process governance expert. Use British English.", govPrompt);
  let gov: Record<string, string | null> = {};
  try {
    const m = govRaw.match(/\{[\s\S]*\}/);
    if (m) gov = JSON.parse(m[0]);
  } catch { gov = { governanceStructure: govRaw }; }

  const existing = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId));
  if (existing[0]) {
    await db.update(governanceModelTable).set({ ...gov, isDraft: true }).where(eq(governanceModelTable.engagementId, engId));
  } else {
    await db.insert(governanceModelTable).values({ engagementId: engId, ...gov, isDraft: true });
  }

  // Generate Training
  const trainingPrompt = `Generate structured, professional training materials based on the SOPs and client context. Use British English throughout. 
Produce TWO types of materials for each key role:
1. A CLIENT-FACING quick reference guide (clear, jargon-free, practical steps)
2. A CONSULTANT/FACILITATOR guide (deeper context, facilitation notes, Q&A prep, change management tips)

SOPS GENERATED:
${JSON.stringify(insertedSops)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

Return valid JSON array:
[
  {
    "role": "<role name>",
    "type": "<quick_reference|facilitator_guide|e_learning>",
    "audience": "<client|consultant>",
    "title": "<descriptive material title>",
    "content": "<full structured content of the material — include headings, numbered steps, key points, and examples>"
  }
]

Include at minimum: a quick_reference for each process role (audience: client), and a facilitator_guide for the process owner (audience: consultant).`;

  const trainingRaw = await generateText("You are a training and organisational development expert. Use British English.", trainingPrompt);
  let materials: Array<Record<string, unknown>> = [];
  try {
    const m = trainingRaw.match(/\[[\s\S]*\]/);
    if (m) materials = JSON.parse(m[0]);
  } catch { }

  await db.delete(trainingMaterialsTable).where(eq(trainingMaterialsTable.engagementId, engId));
  const insertedTraining = [];
  for (const mat of materials) {
    const [entry] = await db.insert(trainingMaterialsTable).values({
      engagementId: engId,
      role: (mat.role as string) ?? "All Staff",
      type: (mat.type as string) ?? "quick_reference",
      title: (mat.title as string) ?? "Training Material",
      content: (mat.content as string) ?? null,
      isDraft: true,
    }).returning();
    insertedTraining.push(entry);
  }

  const [finalGov] = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId));
  res.json({ sops: insertedSops, governance: finalGov ?? null, trainingMaterials: insertedTraining });
});

router.post("/enable/:engId/sops/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const steps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const tobe = steps.filter(s => s.layer === "tobe");
  const asis = steps.filter(s => s.layer === "asis");
  const targetSteps = tobe.length > 0 ? tobe : asis;

  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));

  const prompt = `You are a process documentation expert. Generate detailed SOPs for each process step.

PROCESS STEPS TO DOCUMENT:
${JSON.stringify(targetSteps)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

For each step, return a JSON array:
[
  {
    "processStepId": <step id or null>,
    "stepName": "<step name>",
    "purpose": "<why this step exists>",
    "scope": "<what is included/excluded>",
    "rolesAndResponsibilities": "<who does what>",
    "trigger": "<what starts this step>",
    "requiredInputs": "<what must be ready before starting>",
    "procedure": "<numbered list of sub-steps>",
    "decisionRules": "<decision criteria if applicable>",
    "qualityChecks": "<how to verify correctness>",
    "approvalRules": "<what needs approval and who approves>",
    "exceptionHandling": "<what to do if something goes wrong>",
    "escalationPath": "<who to escalate to>"
  }
]

Be highly specific. Use exact role names from the context. Number all procedure sub-steps.`;

  const raw = await generateText("You are a business process documentation expert.", prompt);

  let sops: Array<Record<string, unknown>> = [];
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) sops = JSON.parse(jsonMatch[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId));
  const inserted = [];
  for (const sop of sops) {
    const [entry] = await db.insert(sopEntriesTable).values({
      engagementId: engId,
      processStepId: (sop.processStepId as number | null) ?? null,
      stepName: (sop.stepName as string) ?? "Step",
      purpose: (sop.purpose as string) ?? null,
      scope: (sop.scope as string) ?? null,
      rolesAndResponsibilities: (sop.rolesAndResponsibilities as string) ?? null,
      trigger: (sop.trigger as string) ?? null,
      requiredInputs: (sop.requiredInputs as string) ?? null,
      procedure: (sop.procedure as string) ?? null,
      decisionRules: (sop.decisionRules as string) ?? null,
      qualityChecks: (sop.qualityChecks as string) ?? null,
      approvalRules: (sop.approvalRules as string) ?? null,
      exceptionHandling: (sop.exceptionHandling as string) ?? null,
      escalationPath: (sop.escalationPath as string) ?? null,
      isDraft: true,
    }).returning();
    inserted.push(entry);
  }
  res.json(inserted);
});

router.patch("/enable/:engId/sops/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [sop] = await db.update(sopEntriesTable).set(req.body).where(eq(sopEntriesTable.id, id)).returning();
  if (!sop) { res.status(404).json({ error: "Not found" }); return; }
  res.json(sop);
});

router.post("/enable/:engId/governance/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const recommendations = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const roadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));

  const prompt = `Generate a governance model for sustainable process management.

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

IMPLEMENTED CHANGES:
${JSON.stringify(recommendations)}

ROADMAP:
${JSON.stringify(roadmap)}

Return valid JSON (not an array):
{
  "processOwner": "<specific role or position>",
  "reviewCadence": "<how often to review process performance>",
  "kpis": "<key performance indicators to track, with targets>",
  "governanceStructure": "<steering committee, process council, or other governance body>",
  "escalationRoutes": "<step-by-step escalation process>",
  "day30Checkpoints": "<what to review at 30 days>",
  "day60Checkpoints": "<what to review at 60 days>",
  "day90Checkpoints": "<what to review at 90 days>"
}`;

  const raw = await generateText("You are a process governance expert.", prompt);

  let gov: Record<string, string | null> = {};
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) gov = JSON.parse(jsonMatch[0]);
  } catch {
    gov = { governanceStructure: raw };
  }

  const existing = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(governanceModelTable).set({ ...gov, isDraft: true }).where(eq(governanceModelTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(governanceModelTable).values({ engagementId: engId, ...gov, isDraft: true }).returning();
  }
  res.json(result);
});

router.patch("/enable/:engId/governance", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const existing = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(governanceModelTable).set(req.body).where(eq(governanceModelTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(governanceModelTable).values({ engagementId: engId, ...req.body }).returning();
  }
  res.json(result);
});

router.post("/enable/:engId/training/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const sops = await db.select().from(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId));
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));

  const prompt = `Generate training materials based on the SOPs and client context.

SOPS:
${JSON.stringify(sops)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

Return valid JSON array. For each unique role in the SOPs, generate:
[
  {
    "role": "<role name>",
    "type": "<quick_reference|e-learning|facilitator_guide>",
    "title": "<material title>",
    "content": "<full content of the training material>"
  }
]

Include at minimum: a quick reference guide for each role, and a facilitator guide for the process owner.`;

  const raw = await generateText("You are a training and development expert.", prompt);

  let materials: Array<Record<string, unknown>> = [];
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) materials = JSON.parse(jsonMatch[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(trainingMaterialsTable).where(eq(trainingMaterialsTable.engagementId, engId));
  const inserted = [];
  for (const m of materials) {
    const [entry] = await db.insert(trainingMaterialsTable).values({
      engagementId: engId,
      role: (m.role as string) ?? "All Staff",
      type: (m.type as string) ?? "quick_reference",
      title: (m.title as string) ?? "Training Material",
      content: (m.content as string) ?? null,
      isDraft: true,
    }).returning();
    inserted.push(entry);
  }
  res.json(inserted);
});

router.patch("/enable/:engId/training/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [m] = await db.update(trainingMaterialsTable).set(req.body).where(eq(trainingMaterialsTable.id, id)).returning();
  if (!m) { res.status(404).json({ error: "Not found" }); return; }
  res.json(m);
});

export default router;
