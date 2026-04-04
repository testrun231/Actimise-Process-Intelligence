import { Router } from "express";
import { db } from "@workspace/db";
import { captureSessionsTable, processStepsTable } from "@workspace/db";
import { eq, and, asc } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { CreateCaptureSessionBody, CreateProcessStepBody, UpdateProcessStepBody } from "@workspace/api-zod";
import { sql } from "drizzle-orm";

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

export default router;
