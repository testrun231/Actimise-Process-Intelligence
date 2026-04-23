/**
 * Session and basic step CRUD routes for the capture phase.
 * Mounted by capture.ts (index).
 */
import { Router } from "express";
import { db } from "@workspace/db";
import {
  captureSessionsTable,
  processStepsTable,
  clientContextTable,
  processContextTable,
} from "@workspace/db";
import { eq, and, asc, sql } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { CreateProcessStepBody, UpdateProcessStepBody } from "@workspace/api-zod";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";
import { z } from "zod";
import { generateText } from "../lib/ai";
import { SESSION_FIELDS, STEP_FIELDS, CTX_FIELDS, PROC_CONTEXT_FIELDS } from "./capture-helpers";

const router = Router();

const CreateSessionBody = z.object({
  name: z.string().min(1),
  type: z.enum(["audio", "screen", "manual", "multi", "screen_recording", "hybrid"]).default("manual"),
  processAreaFocus: z.string().optional().nullable(),
  recordedByUserId: z.number().optional().nullable(),
  recordedByName: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

// Apply engagement-level access check for all :engId params in this sub-router.
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

// ── Capture overview ──────────────────────────────────────────────────────────

router.get("/capture/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const rawSessions = await db.select().from(captureSessionsTable).where(eq(captureSessionsTable.engagementId, engId)).orderBy(asc(captureSessionsTable.sortOrder));
  const sessions = decryptMany(rawSessions, SESSION_FIELDS);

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
  const rawSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)).orderBy(asc(processStepsTable.sortOrder));
  const steps = decryptMany(rawSteps, STEP_FIELDS);
  res.json({ sessions: sessionsWithCounts, steps });
});

// ── Session CRUD ──────────────────────────────────────────────────────────────

router.post("/capture/:engId/sessions", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateSessionBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const existing = await db.select().from(captureSessionsTable).where(eq(captureSessionsTable.engagementId, engId));
  const sortOrder = existing.length;

  const [session] = await db.insert(captureSessionsTable).values(encryptFields({
    engagementId: engId,
    name: parsed.data.name,
    type: parsed.data.type,
    processAreaFocus: parsed.data.processAreaFocus ?? null,
    recordedByUserId: parsed.data.recordedByUserId ?? null,
    recordedByName: parsed.data.recordedByName ?? null,
    notes: parsed.data.notes ?? null,
    status: "complete",
    sortOrder,
  } as any, SESSION_FIELDS)).returning();
  res.status(201).json({ ...decryptFields(session, SESSION_FIELDS), stepCount: 0 });
});

router.put("/capture/:engId/sessions/reorder", requireAuth, async (req, res): Promise<void> => {
  const { ids } = req.body as { ids: number[] };
  for (let i = 0; i < ids.length; i++) {
    await db.update(captureSessionsTable).set({ sortOrder: i }).where(eq(captureSessionsTable.id, ids[i]));
  }
  res.json({ ok: true });
});

router.put("/capture/:engId/sessions/:sessionId", requireAuth, async (req, res): Promise<void> => {
  const sessionId = parseInt(Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId, 10);
  const { name, type, status, processAreaFocus, recordedByUserId, recordedByName, notes } = req.body as Record<string, any>;
  const [session] = await db.update(captureSessionsTable).set(encryptFields({
    name, type, status, processAreaFocus,
    recordedByUserId: recordedByUserId ?? null,
    recordedByName: recordedByName ?? null,
    notes: notes ?? null,
  } as any, SESSION_FIELDS)).where(eq(captureSessionsTable.id, sessionId)).returning();
  if (!session) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(session, SESSION_FIELDS));
});

router.delete("/capture/:engId/sessions/:sessionId", requireAuth, async (req, res): Promise<void> => {
  const sessionId = parseInt(Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId, 10);
  await db.delete(captureSessionsTable).where(eq(captureSessionsTable.id, sessionId));
  res.sendStatus(204);
});

// ── Part 2: Session outcome PATCH ─────────────────────────────────────────────
// Save post-session outcome: what was covered, what's still missing
router.patch("/capture/:engId/sessions/:sessionId/outcome", requireAuth, async (req, res): Promise<void> => {
  const sessionId = parseInt(Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId, 10);
  const { outcomeSummary, missingAfterSession, agendaItems } = req.body as Record<string, any>;
  const updateValues: Record<string, any> = {};
  if (outcomeSummary !== undefined) updateValues.outcomeSummary = outcomeSummary ?? null;
  if (missingAfterSession !== undefined) updateValues.missingAfterSession = missingAfterSession ?? null;
  if (agendaItems !== undefined) updateValues.agendaItems = Array.isArray(agendaItems) ? JSON.stringify(agendaItems) : agendaItems;
  if (outcomeSummary !== undefined || missingAfterSession !== undefined) updateValues.outcomeSavedAt = new Date();
  const [session] = await db.update(captureSessionsTable)
    .set(encryptFields(updateValues as any, SESSION_FIELDS))
    .where(eq(captureSessionsTable.id, sessionId))
    .returning();
  if (!session) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(session, SESSION_FIELDS));
});

// ── Part 2: Generate pre-session agenda ───────────────────────────────────────
// AI generates an agenda for the upcoming capture session based on discovery + existing steps
router.post("/capture/:engId/sessions/:sessionId/generate-agenda", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const sessionId = parseInt(Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId, 10);

  const [rawSession, rawCtx, rawProcCtx, rawSteps, allSessions] = await Promise.all([
    db.select().from(captureSessionsTable).where(eq(captureSessionsTable.id, sessionId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)).limit(1),
    db.select().from(processStepsTable).where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis"))).orderBy(asc(processStepsTable.sortOrder)),
    db.select().from(captureSessionsTable).where(eq(captureSessionsTable.engagementId, engId)),
  ]);

  if (!rawSession[0]) { res.status(404).json({ error: "Session not found" }); return; }
  const session = decryptFields(rawSession[0], SESSION_FIELDS);
  const ctx = rawCtx[0] ? decryptFields(rawCtx[0], CTX_FIELDS) : null;
  const procCtx = rawProcCtx[0] ? decryptFields(rawProcCtx[0], PROC_CONTEXT_FIELDS) : null;
  const steps = decryptMany(rawSteps, STEP_FIELDS);

  const completedSessions = (allSessions as any[]).filter(s => s.status === "complete" && s.id !== sessionId);
  const noOwner = steps.filter((s: any) => !s.ownerRole).length;
  const noSystem = steps.filter((s: any) => !s.systemTool).length;
  const noTiming = steps.filter((s: any) => !s.handleTimeMinutes).length;
  const inferred = steps.filter((s: any) => s.evidenceStatus === "inferred" || s.stepStatus === "inferred").length;

  const stepsText = steps.slice(0, 20).map((s: any, i: number) =>
    `${i + 1}. ${s.stepName}${s.ownerRole ? ` [${s.ownerRole}]` : " [no owner]"}${s.systemTool ? ` via ${s.systemTool}` : " [no system]"}${s.handleTimeMinutes ? ` ~${s.handleTimeMinutes}m` : ""}${s.evidenceStatus === "inferred" ? " [INFERRED — not yet confirmed]" : ""}${s.isBottleneck ? " ⚠️bottleneck" : ""}${s.isRework ? " 🔄rework" : ""}`
  ).join("\n");

  const prompt = `You are a senior process improvement consultant preparing a focused agenda for an upcoming capture session. Generate a concise, prioritised agenda that the consultant can use to guide the session.

ENGAGEMENT CONTEXT:
Process: ${(procCtx as any)?.processName ?? (ctx as any)?.targetProcess ?? "Unknown"}
Sector: ${(ctx as any)?.sector ?? "Unknown"}
Problem: ${(ctx as any)?.problemStatement ?? "Not stated"}
Area of focus for this session: ${(session as any).processAreaFocus ?? "General process capture"}
Sessions already completed: ${completedSessions.length}

CURRENT CAPTURE STATE (${steps.length} steps captured):
${stepsText || "No steps captured yet"}
Gaps: ${noOwner} steps with no owner, ${noSystem} with no system, ${noTiming} with no timing, ${inferred} AI-inferred steps still needing confirmation

Return valid JSON:
{
  "agendaItems": [
    {
      "item": "<specific agenda item — what to ask or do>",
      "rationale": "<why this matters for the engagement>",
      "priority": "must|should|nice_to_have"
    }
  ],
  "suggestedDurationMinutes": <integer>,
  "openingQuestion": "<the first question the consultant should ask to get the session started>"
}

Produce 5–8 agenda items. Prioritise filling evidence gaps over re-confirming known information. The agenda must be specific to this engagement.`;

  const raw = await generateText(
    "You are a process improvement consultant generating capture session agendas. Return only valid JSON.",
    prompt, 1500
  );

  let agendaData: Record<string, unknown> = {};
  try {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) agendaData = JSON.parse(match[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse agenda response" });
    return;
  }

  const agendaItems = agendaData.agendaItems as any[] ?? [];
  const [updated] = await db.update(captureSessionsTable)
    .set(encryptFields({ agendaItems: JSON.stringify(agendaItems) } as any, SESSION_FIELDS))
    .where(eq(captureSessionsTable.id, sessionId))
    .returning();

  res.json({
    ...agendaData,
    session: updated ? decryptFields(updated, SESSION_FIELDS) : null,
  });
});

// ── Process step CRUD ─────────────────────────────────────────────────────────

router.get("/capture/:engId/steps", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const layer = req.query.layer as string | undefined;

  let rawSteps;
  if (layer) {
    rawSteps = await db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, layer)))
      .orderBy(asc(processStepsTable.sortOrder));
  } else {
    rawSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)).orderBy(asc(processStepsTable.sortOrder));
  }
  res.json(decryptMany(rawSteps, STEP_FIELDS));
});

router.post("/capture/:engId/steps", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateProcessStepBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const existing = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, parsed.data.layer ?? "asis")));
  const sortOrder = parsed.data.sortOrder ?? existing.length;

  const [step] = await db.insert(processStepsTable).values(encryptFields({ engagementId: engId, ...parsed.data, sortOrder } as any, STEP_FIELDS)).returning();
  res.status(201).json(decryptFields(step, STEP_FIELDS));
});

router.patch("/capture/:engId/steps/reorder", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { orderedIds } = req.body as { orderedIds: number[] };
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    res.status(400).json({ error: "orderedIds array required" }); return;
  }
  for (let i = 0; i < orderedIds.length; i++) {
    await db.update(processStepsTable)
      .set({ sortOrder: i })
      .where(and(eq(processStepsTable.id, orderedIds[i]), eq(processStepsTable.engagementId, engId)));
  }
  const rawSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
    .orderBy(asc(processStepsTable.sortOrder));
  res.json({ steps: decryptMany(rawSteps, STEP_FIELDS) });
});

router.patch("/capture/:engId/steps/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const PartialStepPatch = z.object({
    stepName: z.string().optional(),
    description: z.string().nullable().optional(),
    layer: z.string().optional(),
    stepClass: z.string().optional(),
    stepType: z.string().optional(),
    ownerRole: z.string().nullable().optional(),
    systemTool: z.string().nullable().optional(),
    swimlane: z.string().nullable().optional(),
    stage: z.string().nullable().optional(),
    inputs: z.string().nullable().optional(),
    outputs: z.string().nullable().optional(),
    painPoints: z.string().nullable().optional(),
    bpmnElementType: z.string().nullable().optional(),
    handleTimeMinutes: z.number().nullable().optional(),
    waitTimeMinutes: z.number().nullable().optional(),
    isBottleneck: z.boolean().optional(),
    isRework: z.boolean().optional(),
    isValueAdd: z.boolean().optional(),
    isAutomationCandidate: z.boolean().optional(),
    sortOrder: z.number().optional(),
    classificationDisputed: z.boolean().optional(),
    classificationDisputeNote: z.string().nullable().optional(),
    gatewayType: z.string().nullable().optional(),
    pathLabel: z.string().nullable().optional(),
    parentGatewayStepId: z.number().nullable().optional(),
    isParallelTrack: z.boolean().optional(),
    terminatesPath: z.boolean().optional(),
  });
  const parsed = PartialStepPatch.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [step] = await db.update(processStepsTable).set(encryptFields(parsed.data as any, STEP_FIELDS)).where(eq(processStepsTable.id, id)).returning();
  if (!step) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(step, STEP_FIELDS));
});

router.put("/capture/:engId/steps/reorder", requireAuth, async (req, res): Promise<void> => {
  const { ids } = req.body as { ids: number[] };
  for (let i = 0; i < ids.length; i++) {
    await db.update(processStepsTable).set({ sortOrder: i }).where(eq(processStepsTable.id, ids[i]));
  }
  res.json({ ok: true });
});

router.put("/capture/:engId/steps/:stepId", requireAuth, async (req, res): Promise<void> => {
  const stepId = parseInt(Array.isArray(req.params.stepId) ? req.params.stepId[0] : req.params.stepId, 10);
  const { stepName, description, ownerRole, assignedUserId, assignedUserName, systemTool, stepClass, stepType, swimlane, bpmnElementType, handleTimeMinutes, waitTimeMinutes, isBottleneck, isRework, isValueAdd, isAutomationCandidate, painPoints, inputs, outputs, stage, captureSessionId, gatewayType, pathLabel, parentGatewayStepId, isParallelTrack, terminatesPath } = req.body as Record<string, any>;
  const [step] = await db.update(processStepsTable).set(encryptFields({
    stepName, description, ownerRole,
    assignedUserId: assignedUserId ?? null,
    assignedUserName: assignedUserName ?? null,
    systemTool, stepClass, stepType, swimlane, bpmnElementType,
    handleTimeMinutes: handleTimeMinutes ?? null,
    waitTimeMinutes: waitTimeMinutes ?? null,
    isBottleneck: Boolean(isBottleneck),
    isRework: Boolean(isRework),
    isValueAdd: isValueAdd !== false,
    isAutomationCandidate: Boolean(isAutomationCandidate),
    painPoints, inputs, outputs, stage,
    captureSessionId: captureSessionId ?? null,
    gatewayType: gatewayType ?? null,
    pathLabel: pathLabel ?? null,
    parentGatewayStepId: parentGatewayStepId ?? null,
    isParallelTrack: Boolean(isParallelTrack),
    terminatesPath: Boolean(terminatesPath),
  } as any, STEP_FIELDS)).where(eq(processStepsTable.id, stepId)).returning();
  if (!step) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(step, STEP_FIELDS));
});

router.delete("/capture/:engId/steps/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(processStepsTable).where(eq(processStepsTable.id, id));
  res.sendStatus(204);
});

router.post("/capture/:engId/steps/:stepId/split", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const stepId = parseInt(Array.isArray(req.params.stepId) ? req.params.stepId[0] : req.params.stepId, 10);
  const { newSteps } = req.body as { newSteps: { stepName: string; description?: string; ownerRole?: string }[] };

  if (!newSteps?.length) { res.status(400).json({ error: "newSteps required" }); return; }

  const rawOriginal = await db.select().from(processStepsTable).where(eq(processStepsTable.id, stepId));
  if (!rawOriginal[0]) { res.status(404).json({ error: "Step not found" }); return; }
  const original = decryptFields(rawOriginal[0], STEP_FIELDS);

  const originalIdx = original.sortOrder;
  const inserted = [];
  for (let i = 0; i < newSteps.length; i++) {
    const [newStep] = await db.insert(processStepsTable).values(encryptFields({
      engagementId: engId,
      captureSessionId: original.captureSessionId,
      layer: original.layer,
      stepName: newSteps[i].stepName,
      description: newSteps[i].description ?? null,
      ownerRole: newSteps[i].ownerRole ?? original.ownerRole,
      assignedUserId: original.assignedUserId,
      assignedUserName: original.assignedUserName,
      systemTool: original.systemTool,
      stepClass: original.stepClass,
      swimlane: original.swimlane,
      sortOrder: originalIdx + i,
      aiGenerated: true,
    } as any, STEP_FIELDS)).returning();
    inserted.push(decryptFields(newStep, STEP_FIELDS));
  }

  await db.delete(processStepsTable).where(eq(processStepsTable.id, stepId));

  const allSteps = await db.select().from(processStepsTable)
    .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, original.layer)))
    .orderBy(asc(processStepsTable.sortOrder));
  for (let i = 0; i < allSteps.length; i++) {
    await db.update(processStepsTable).set({ sortOrder: i }).where(eq(processStepsTable.id, allSteps[i].id));
  }

  res.json(inserted);
});

export default router;
