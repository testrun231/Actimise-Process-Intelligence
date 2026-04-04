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
