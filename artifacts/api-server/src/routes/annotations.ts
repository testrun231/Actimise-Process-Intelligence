import { Router } from "express";
import { db } from "@workspace/db";
import { consultantAnnotationsTable, usersTable } from "@workspace/db";
import { eq, and, asc } from "drizzle-orm";
import { requireConsultant, requireEngagementAccess, requireAuth } from "../lib/auth";

const router = Router();

router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

router.get("/engagements/:engId/annotations", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  try {
    const rows = await db.select({
      id: consultantAnnotationsTable.id,
      engagementId: consultantAnnotationsTable.engagementId,
      userId: consultantAnnotationsTable.userId,
      userName: usersTable.name,
      targetType: consultantAnnotationsTable.targetType,
      targetId: consultantAnnotationsTable.targetId,
      annotation: consultantAnnotationsTable.annotation,
      isClientVisible: consultantAnnotationsTable.isClientVisible,
      createdAt: consultantAnnotationsTable.createdAt,
      updatedAt: consultantAnnotationsTable.updatedAt,
    }).from(consultantAnnotationsTable)
      .innerJoin(usersTable, eq(usersTable.id, consultantAnnotationsTable.userId))
      .where(eq(consultantAnnotationsTable.engagementId, engId))
      .orderBy(asc(consultantAnnotationsTable.createdAt));
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Portal-visible annotations for a specific engagement (public annotations only)
router.get("/engagements/:engId/annotations/visible", async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  try {
    const rows = await db.select({
      id: consultantAnnotationsTable.id,
      userId: consultantAnnotationsTable.userId,
      userName: usersTable.name,
      targetType: consultantAnnotationsTable.targetType,
      targetId: consultantAnnotationsTable.targetId,
      annotation: consultantAnnotationsTable.annotation,
      isClientVisible: consultantAnnotationsTable.isClientVisible,
      createdAt: consultantAnnotationsTable.createdAt,
    }).from(consultantAnnotationsTable)
      .innerJoin(usersTable, eq(usersTable.id, consultantAnnotationsTable.userId))
      .where(and(
        eq(consultantAnnotationsTable.engagementId, engId),
        eq(consultantAnnotationsTable.isClientVisible, true),
      ))
      .orderBy(asc(consultantAnnotationsTable.createdAt));
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/engagements/:engId/annotations", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  const user = req.user!;
  const { targetType, targetId, annotation, isClientVisible = false } = req.body as {
    targetType: string; targetId: number; annotation: string; isClientVisible?: boolean;
  };
  if (!targetType || !targetId || !annotation?.trim()) {
    res.status(400).json({ error: "targetType, targetId, and annotation are required" });
    return;
  }
  const validTypes = ["root_cause", "recommendation", "step", "roadmap_item"];
  if (!validTypes.includes(targetType)) {
    res.status(400).json({ error: `targetType must be one of: ${validTypes.join(", ")}` });
    return;
  }
  try {
    const [item] = await db.insert(consultantAnnotationsTable).values({
      engagementId: engId,
      userId: user.userId,
      targetType,
      targetId,
      annotation: annotation.trim().slice(0, 5000),
      isClientVisible: Boolean(isClientVisible),
    }).returning();
    res.status(201).json(item);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/annotations/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  const user = req.user!;
  const { annotation, isClientVisible } = req.body as { annotation?: string; isClientVisible?: boolean };
  try {
    const [existing] = await db.select().from(consultantAnnotationsTable)
      .where(eq(consultantAnnotationsTable.id, id));
    if (!existing) { res.status(404).json({ error: "Annotation not found" }); return; }
    if (existing.userId !== user.userId && user.role !== "actimise_admin") {
      res.status(403).json({ error: "Forbidden" }); return;
    }
    const updates: Record<string, unknown> = {};
    if (annotation !== undefined) updates.annotation = annotation.trim().slice(0, 5000);
    if (isClientVisible !== undefined) updates.isClientVisible = Boolean(isClientVisible);
    const [updated] = await db.update(consultantAnnotationsTable).set(updates)
      .where(eq(consultantAnnotationsTable.id, id)).returning();
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/annotations/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  const user = req.user!;
  try {
    const [existing] = await db.select().from(consultantAnnotationsTable)
      .where(eq(consultantAnnotationsTable.id, id));
    if (!existing) { res.status(404).json({ error: "Annotation not found" }); return; }
    if (existing.userId !== user.userId && user.role !== "actimise_admin") {
      res.status(403).json({ error: "Forbidden" }); return;
    }
    await db.delete(consultantAnnotationsTable).where(eq(consultantAnnotationsTable.id, id));
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
