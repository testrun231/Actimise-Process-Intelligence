import { Router } from "express";
import { db } from "@workspace/db";
import { issuesTable, roadmapItemsTable, implementWeeklyUpdatesTable, clientDocumentsTable } from "@workspace/db";
import { eq, asc, desc } from "drizzle-orm";
import { requireAuth, requireEngagementAccess, requireConsultant } from "../lib/auth";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";
import { generateText, extractJsonObject } from "../lib/ai";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const ISSUE_FIELDS = ["title","description","owner","assignee","resolutionNote"] as const;
const ROADMAP_FIELDS = ["description","owner","timeline","dependencies","notes"] as const;

router.get("/implement/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const rawRoadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)).orderBy(asc(roadmapItemsTable.sortOrder));
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);
  const rawIssues = await db.select().from(issuesTable).where(eq(issuesTable.engagementId, engId)).orderBy(desc(issuesTable.createdAt));
  const issues = decryptMany(rawIssues, ISSUE_FIELDS);
  const weeklyUpdates = await db.select().from(implementWeeklyUpdatesTable).where(eq(implementWeeklyUpdatesTable.engagementId, engId)).orderBy(desc(implementWeeklyUpdatesTable.weekStarting));
  const byStatus: Record<string, number> = {};
  roadmap.forEach(r => { byStatus[r.status] = (byStatus[r.status] || 0) + 1; });
  const total = roadmap.length;
  const complete = byStatus["complete"] ?? 0;
  const inProgress = byStatus["in_progress"] ?? 0;
  const planned = byStatus["planned"] ?? 0;
  const blocked = byStatus["blocked"] ?? 0;
  const progress = total > 0 ? Math.round((complete / total) * 100) : 0;
  res.json({ roadmap, issues, weeklyUpdates, summary: { total, complete, inProgress, planned, blocked, progress } });
});

router.post("/implement/:engId/roadmap", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { description, phase, owner, timeline, impactLevel, status } = req.body;
  if (!description?.trim()) { res.status(400).json({ error: "Description required" }); return; }
  const maxSort = await db.select({ m: roadmapItemsTable.sortOrder }).from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));
  const nextSort = maxSort.length > 0 ? Math.max(...maxSort.map((r: any) => r.m ?? 0)) + 1 : 1;
  const [item] = await db.insert(roadmapItemsTable).values(
    encryptFields({ engagementId: engId, description, phase: phase ?? "quick_wins", owner: owner ?? "", timeline: timeline ?? "", impactLevel: impactLevel ?? "medium", status: status ?? "planned", source: "manual", sortOrder: nextSort } as any, ROADMAP_FIELDS)
  ).returning();
  res.status(201).json(decryptFields(item, ROADMAP_FIELDS));
});

router.patch("/implement/:engId/roadmap/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { description, owner, timeline, impactLevel, phase } = req.body;
  const update: Record<string, unknown> = {};
  if (description !== undefined) update.description = description;
  if (owner !== undefined) update.owner = owner;
  if (timeline !== undefined) update.timeline = timeline;
  if (impactLevel !== undefined) update.impactLevel = impactLevel;
  if (phase !== undefined) update.phase = phase;
  const [item] = await db.update(roadmapItemsTable).set(encryptFields(update as any, ROADMAP_FIELDS)).where(eq(roadmapItemsTable.id, id)).returning();
  if (!item) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(item, ROADMAP_FIELDS));
});

router.patch("/implement/:engId/roadmap/:id/status", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { status, notes } = req.body;
  const update: Record<string, unknown> = { status };
  if (notes !== undefined) update.notes = notes;
  const [item] = await db.update(roadmapItemsTable).set(encryptFields(update as any, ROADMAP_FIELDS)).where(eq(roadmapItemsTable.id, id)).returning();
  if (!item) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(item, ROADMAP_FIELDS));
});

router.delete("/implement/:engId/roadmap/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(roadmapItemsTable).where(eq(roadmapItemsTable.id, id));
  res.sendStatus(204);
});

router.get("/implement/:engId/issues", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const issues = await db.select().from(issuesTable).where(eq(issuesTable.engagementId, engId)).orderBy(desc(issuesTable.createdAt));
  res.json(decryptMany(issues, ISSUE_FIELDS));
});

router.post("/implement/:engId/issues", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { title, description, owner, priority, assignee, dueDate } = req.body;
  if (!title?.trim()) { res.status(400).json({ error: "Title required" }); return; }
  const [issue] = await db.insert(issuesTable).values(
    encryptFields({ engagementId: engId, title, description: description || "", owner, priority: priority || "medium", assignee, dueDate } as any, ISSUE_FIELDS)
  ).returning();
  res.status(201).json(decryptFields(issue, ISSUE_FIELDS));
});

router.patch("/implement/:engId/issues/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { title, description, status, owner, linkedRoadmapItemId, priority, assignee, dueDate, resolutionNote } = req.body;
  const updates: Record<string, unknown> = {};
  if (title !== undefined) updates.title = title;
  if (description !== undefined) updates.description = description;
  if (status !== undefined) updates.status = status;
  if (owner !== undefined) updates.owner = owner;
  if (linkedRoadmapItemId !== undefined) updates.linkedRoadmapItemId = linkedRoadmapItemId;
  if (priority !== undefined) updates.priority = priority;
  if (assignee !== undefined) updates.assignee = assignee;
  if (dueDate !== undefined) updates.dueDate = dueDate;
  if (resolutionNote !== undefined) updates.resolutionNote = resolutionNote;
  const [issue] = await db.update(issuesTable).set(encryptFields(updates as any, ISSUE_FIELDS)).where(eq(issuesTable.id, id)).returning();
  if (!issue) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(issue, ISSUE_FIELDS));
});

router.delete("/implement/:engId/issues/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(issuesTable).where(eq(issuesTable.id, id));
  res.sendStatus(204);
});

// ── Weekly Updates ─────────────────────────────────────────────────────────────

router.post("/implement/:engId/weekly-updates/draft", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [rawRoadmap, rawIssues] = await Promise.all([
    db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)).orderBy(asc(roadmapItemsTable.sortOrder)),
    db.select().from(issuesTable).where(eq(issuesTable.engagementId, engId)).orderBy(desc(issuesTable.createdAt)),
  ]);
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);
  const issues = decryptMany(rawIssues, ISSUE_FIELDS);
  const recentlyUpdated = roadmap.filter(r => new Date(r.updatedAt) >= sevenDaysAgo);
  const completedThisWeek = recentlyUpdated.filter(r => r.status === "complete");
  const nowInProgress = recentlyUpdated.filter(r => r.status === "in_progress");
  const openBlockers = issues.filter(i => i.status === "open");
  const blockedItems = roadmap.filter(r => r.status === "blocked");

  const prompt = `Based on these implementation activities this week, draft a concise weekly update for a client. Return JSON only with these fields: completedThisWeek (string), nextWeek (string), blockers (string, empty if none).

Completed tasks this week: ${completedThisWeek.map(r => r.description).join("; ") || "None"}
Tasks moved to in-progress: ${nowInProgress.map(r => r.description).join("; ") || "None"}
Blocked roadmap items: ${blockedItems.map(r => `${r.description}${r.notes ? ` — ${r.notes}` : ""}`).join("; ") || "None"}
Open issues/blockers: ${openBlockers.map(i => i.title).join("; ") || "None"}

completedThisWeek should describe what was done in plain English. nextWeek should describe the logical next steps. blockers should summarise any impediments clearly for the client. British English. Concise. No bullet symbols.`;

  const raw = await generateText("You are an implementation programme manager. Return only valid JSON.", prompt, 1024);
  const draft = extractJsonObject(raw) ?? {};
  res.json({ completedThisWeek: draft.completedThisWeek ?? "", nextWeek: draft.nextWeek ?? "", blockers: draft.blockers ?? "" });
});

router.get("/implement/:engId/weekly-updates", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const updates = await db.select().from(implementWeeklyUpdatesTable).where(eq(implementWeeklyUpdatesTable.engagementId, engId)).orderBy(desc(implementWeeklyUpdatesTable.weekStarting));
  res.json(updates);
});

router.post("/implement/:engId/weekly-updates", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { weekStarting, completedThisWeek, nextWeek, blockers } = req.body;
  if (!weekStarting) { res.status(400).json({ error: "weekStarting required" }); return; }
  const userId = (req as any).user?.id ?? null;
  const [update] = await db.insert(implementWeeklyUpdatesTable).values({
    engagementId: engId, weekStarting, completedThisWeek, nextWeek, blockers, createdBy: userId,
  }).returning();
  res.status(201).json(update);
});

router.patch("/implement/:engId/weekly-updates/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { completedThisWeek, nextWeek, blockers } = req.body;
  const updates: Record<string, unknown> = {};
  if (completedThisWeek !== undefined) updates.completedThisWeek = completedThisWeek;
  if (nextWeek !== undefined) updates.nextWeek = nextWeek;
  if (blockers !== undefined) updates.blockers = blockers;
  const [update] = await db.update(implementWeeklyUpdatesTable).set(updates).where(eq(implementWeeklyUpdatesTable.id, id)).returning();
  if (!update) { res.status(404).json({ error: "Not found" }); return; }
  res.json(update);
});

router.delete("/implement/:engId/weekly-updates/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(implementWeeklyUpdatesTable).where(eq(implementWeeklyUpdatesTable.id, id));
  res.sendStatus(204);
});

// ── Client Documents ───────────────────────────────────────────────────────────

router.get("/implement/:engId/client-documents", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const docs = await db.select().from(clientDocumentsTable).where(eq(clientDocumentsTable.engagementId, engId)).orderBy(desc(clientDocumentsTable.uploadedAt));
  res.json(docs.map(d => ({ ...d, content: undefined })));
});

router.post("/implement/:engId/client-documents", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { fileName, fileType, fileSizeBytes, description, content } = req.body;
  if (!fileName || !content) { res.status(400).json({ error: "fileName and content required" }); return; }
  const userId = (req as any).user?.id ?? null;
  const [doc] = await db.insert(clientDocumentsTable).values({
    engagementId: engId, fileName, fileType: fileType || "application/octet-stream", fileSizeBytes: fileSizeBytes || 0, description, content, uploadedBy: userId,
  }).returning();
  res.status(201).json({ ...doc, content: undefined });
});

router.delete("/implement/:engId/client-documents/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(clientDocumentsTable).where(eq(clientDocumentsTable.id, id));
  res.sendStatus(204);
});

export default router;
