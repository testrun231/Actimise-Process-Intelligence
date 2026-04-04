import { Router } from "express";
import { db } from "@workspace/db";
import { issuesTable, roadmapItemsTable } from "@workspace/db";
import { eq, asc, desc } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { CreateIssueBody } from "@workspace/api-zod";

const router = Router();

router.get("/implement/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const roadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)).orderBy(asc(roadmapItemsTable.sortOrder));
  const issues = await db.select().from(issuesTable).where(eq(issuesTable.engagementId, engId)).orderBy(desc(issuesTable.createdAt));
  const byStatus: Record<string, number> = {};
  roadmap.forEach(r => { byStatus[r.status] = (byStatus[r.status] || 0) + 1; });
  const total = roadmap.length;
  const complete = byStatus["complete"] ?? 0;
  const inProgress = byStatus["in_progress"] ?? 0;
  const planned = byStatus["planned"] ?? 0;
  const progress = total > 0 ? Math.round((complete / total) * 100) : 0;
  res.json({ roadmap, issues, summary: { total, complete, inProgress, planned, progress } });
});

router.patch("/implement/:engId/roadmap/:id/status", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { status } = req.body;
  const [item] = await db.update(roadmapItemsTable).set({ status }).where(eq(roadmapItemsTable.id, id)).returning();
  if (!item) { res.status(404).json({ error: "Not found" }); return; }
  res.json(item);
});

router.get("/implement/:engId/issues", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const issues = await db.select().from(issuesTable).where(eq(issuesTable.engagementId, engId)).orderBy(desc(issuesTable.createdAt));
  res.json(issues);
});

router.post("/implement/:engId/issues", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateIssueBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [issue] = await db.insert(issuesTable).values({ engagementId: engId, ...parsed.data }).returning();
  res.status(201).json(issue);
});

router.patch("/implement/:engId/issues/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { title, description, status, owner, linkedRoadmapItemId } = req.body;
  const updates: Record<string, unknown> = {};
  if (title !== undefined) updates.title = title;
  if (description !== undefined) updates.description = description;
  if (status !== undefined) updates.status = status;
  if (owner !== undefined) updates.owner = owner;
  if (linkedRoadmapItemId !== undefined) updates.linkedRoadmapItemId = linkedRoadmapItemId;
  const [issue] = await db.update(issuesTable).set(updates).where(eq(issuesTable.id, id)).returning();
  if (!issue) { res.status(404).json({ error: "Not found" }); return; }
  res.json(issue);
});

router.delete("/implement/:engId/issues/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(issuesTable).where(eq(issuesTable.id, id));
  res.sendStatus(204);
});

export default router;
