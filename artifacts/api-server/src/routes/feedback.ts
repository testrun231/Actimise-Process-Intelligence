import { Router } from "express";
import { db } from "@workspace/db";
import { phaseFeedbackTable } from "@workspace/db";
import { eq, avg, count } from "drizzle-orm";
import { requireAuth, requireConsultant, requireEngagementAccess } from "../lib/auth";

const router = Router();

router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

router.post("/engagements/:engId/feedback", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  const user = req.user!;
  const { phase, rating, comment } = req.body as { phase: number; rating: number; comment?: string };
  if (!phase || !rating || rating < 1 || rating > 5) {
    res.status(400).json({ error: "phase (1-8) and rating (1-5) are required" });
    return;
  }
  try {
    const [feedback] = await db.insert(phaseFeedbackTable).values({
      engagementId: engId,
      userId: user.userId,
      phase,
      rating,
      comment: comment?.trim() || null,
    }).returning();
    res.status(201).json(feedback);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/engagements/:engId/feedback", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  try {
    const feedback = await db.select().from(phaseFeedbackTable).where(eq(phaseFeedbackTable.engagementId, engId));
    res.json(feedback);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/engagements/:engId/feedback/summary", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  try {
    const all = await db.select().from(phaseFeedbackTable).where(eq(phaseFeedbackTable.engagementId, engId));
    const totalResponses = all.length;
    const averageRating = totalResponses > 0
      ? parseFloat((all.reduce((s, f) => s + f.rating, 0) / totalResponses).toFixed(2))
      : null;
    const byPhaseMap: Record<number, number[]> = {};
    for (const f of all) {
      if (!byPhaseMap[f.phase]) byPhaseMap[f.phase] = [];
      byPhaseMap[f.phase].push(f.rating);
    }
    const byPhase = Object.entries(byPhaseMap).map(([phase, ratings]) => ({
      phase: parseInt(phase, 10),
      avgRating: parseFloat((ratings.reduce((s, r) => s + r, 0) / ratings.length).toFixed(2)),
      count: ratings.length,
    }));
    res.json({ averageRating, byPhase, totalResponses });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
