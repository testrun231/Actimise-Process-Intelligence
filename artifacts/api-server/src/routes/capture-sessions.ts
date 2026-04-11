/**
 * Session and basic step CRUD routes for the capture phase.
 * Mounted by capture.ts (index).
 */
import { Router } from "express";
import { db } from "@workspace/db";
import {
  captureSessionsTable,
  processStepsTable,
} from "@workspace/db";
import { eq, and, asc, sql } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { CreateProcessStepBody, UpdateProcessStepBody } from "@workspace/api-zod";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";
import { z } from "zod";
import { SESSION_FIELDS, STEP_FIELDS } from "./capture-helpers";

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
  const parsed = UpdateProcessStepBody.safeParse(req.body);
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
  const { stepName, description, ownerRole, assignedUserId, assignedUserName, systemTool, stepClass, stepType, swimlane, bpmnElementType, handleTimeMinutes, waitTimeMinutes, isBottleneck, isRework, isValueAdd, isAutomationCandidate, painPoints, inputs, outputs, stage, captureSessionId } = req.body as Record<string, any>;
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
