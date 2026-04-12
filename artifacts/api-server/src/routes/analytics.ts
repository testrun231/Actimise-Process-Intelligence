import { Router } from "express";
import { db } from "@workspace/db";
import { usageEventsTable } from "@workspace/db";
import { eq, and, gte, desc } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";

const router = Router();

router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

// Track an event
router.post("/analytics/event", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as any).user.id;
  const userRole = (req as any).user.role;
  const { eventType, engagementId, eventData, sessionId } = req.body;

  if (!eventType || typeof eventType !== "string" || eventType.length > 100) {
    res.status(400).json({ error: "eventType must be a string max 100 chars" }); return;
  }

  await db.insert(usageEventsTable).values({
    userId,
    userRole,
    engagementId: engagementId ?? null,
    eventType,
    eventData: eventData ?? null,
    sessionId: sessionId ?? null,
  });

  res.json({ ok: true });
});

// Get usage stats for an engagement (consultants only)
router.get("/analytics/engagement/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const events = await db.select().from(usageEventsTable)
    .where(and(
      eq(usageEventsTable.engagementId, engId),
      gte(usageEventsTable.createdAt, thirtyDaysAgo)
    ))
    .orderBy(desc(usageEventsTable.createdAt));

  // Last portal login per user
  const userLastSeen: Record<number, string> = {};
  for (const e of events) {
    if (e.userId && e.eventType === "page_view" && !userLastSeen[e.userId]) {
      userLastSeen[e.userId] = e.createdAt.toISOString();
    }
  }

  // Views by phase
  const phaseViews: Record<string, number> = {};
  for (const e of events.filter(ev => ev.eventType === "phase_viewed")) {
    const phase = (e.eventData as any)?.phase ?? "unknown";
    phaseViews[phase] = (phaseViews[phase] ?? 0) + 1;
  }

  const reportViews = events.filter(e => e.eventType === "report_viewed").length;
  const aiAssistUses = events.filter(e => e.eventType === "ai_assist_used").length;

  // Engagement score: unique days in last 30 days / 30 * 100
  const clientEvents = events.filter(e => e.userRole && (e.userRole === "client_owner" || e.userRole === "client_viewer"));
  const uniqueDays = new Set(clientEvents.map(e => e.createdAt.toISOString().slice(0, 10))).size;
  const engagementScore = Math.min(100, Math.round((uniqueDays / 30) * 100));

  res.json({
    userLastSeen,
    phaseViews,
    reportViews,
    aiAssistUses,
    engagementScore,
    uniqueDaysActive: uniqueDays,
    totalEvents: events.length,
  });
});

export default router;
