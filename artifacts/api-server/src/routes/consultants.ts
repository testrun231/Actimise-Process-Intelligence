import { Router } from "express";
import { db } from "@workspace/db";
import { usersTable, timeEntriesTable, engagementsTable, engagementAccessTable, consultantCapacityTable } from "@workspace/db";
import { eq, and, sql, desc, gte, lte } from "drizzle-orm";
import { requireConsultant } from "../lib/auth";

const router = Router();

function getWeekStart(d: Date = new Date()): string {
  const dt = new Date(d);
  const day = dt.getUTCDay();
  const diff = dt.getUTCDate() - day + (day === 0 ? -6 : 1);
  dt.setUTCDate(diff);
  return dt.toISOString().slice(0, 10);
}

router.get("/consultants/capacity", requireConsultant, async (_req, res): Promise<void> => {
  try {
    const weekStart = getWeekStart();
    const weekEnd = new Date(weekStart);
    weekEnd.setUTCDate(weekEnd.getUTCDate() + 6);
    const weekEndStr = weekEnd.toISOString().slice(0, 10);

    const consultants = await db.select({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      role: usersTable.role,
    }).from(usersTable)
      .where(sql`${usersTable.role} IN ('actimise_admin', 'actimise_consultant')`);

    const results = await Promise.all(consultants.map(async (c) => {
      // Active engagement count + engagement list
      const activeAccess = await db.select({
        engagementId: engagementAccessTable.engagementId,
      }).from(engagementAccessTable)
        .innerJoin(engagementsTable, eq(engagementsTable.id, engagementAccessTable.engagementId))
        .where(and(
          eq(engagementAccessTable.userId, c.id),
          eq(engagementsTable.status, "active"),
        ));

      const engagementIds = activeAccess.map(a => a.engagementId);

      // Get engagement details
      const engDetails = engagementIds.length > 0
        ? await db.select({
            id: engagementsTable.id,
            title: engagementsTable.title,
            currentPhase: engagementsTable.currentPhase,
          }).from(engagementsTable)
            .where(sql`${engagementsTable.id} = ANY(${engagementIds})`)
        : [];

      // Hours this week from time_entries
      const [timeRow] = await db.select({
        totalHours: sql<number>`COALESCE(SUM(CAST(${timeEntriesTable.hours} AS NUMERIC)), 0)`,
      }).from(timeEntriesTable)
        .where(and(
          eq(timeEntriesTable.userId, c.id),
          gte(timeEntriesTable.date, weekStart),
          lte(timeEntriesTable.date, weekEndStr),
        ));

      // Capacity target for this week
      const [cap] = await db.select().from(consultantCapacityTable)
        .where(and(
          eq(consultantCapacityTable.userId, c.id),
          eq(consultantCapacityTable.weekStartDate, weekStart),
        ));

      const bookedHours = Number(timeRow?.totalHours ?? 0);
      const targetHours = Number(cap?.targetHours ?? 40);
      const ratio = targetHours > 0 ? bookedHours / targetHours : 0;
      const status = ratio >= 1 ? "overloaded" : ratio >= 0.8 ? "at_capacity" : "available";

      return {
        ...c,
        weekStart,
        bookedHours,
        targetHours,
        status,
        activeEngagementCount: engagementIds.length,
        engagements: engDetails,
        capacityId: cap?.id ?? null,
        capacityNotes: cap?.notes ?? null,
      };
    }));

    res.json(results);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/consultants/:id/capacity", requireConsultant, async (req, res): Promise<void> => {
  const userId = parseInt(String(req.params.id), 10);
  const { targetHours, notes, weekStart } = req.body as { targetHours?: number; notes?: string; weekStart?: string };
  if (isNaN(userId)) { res.status(400).json({ error: "Invalid user ID" }); return; }
  const ws = weekStart ?? getWeekStart();
  try {
    const existing = await db.select().from(consultantCapacityTable)
      .where(and(eq(consultantCapacityTable.userId, userId), eq(consultantCapacityTable.weekStartDate, ws)));
    let result;
    if (existing[0]) {
      const updates: Record<string, unknown> = {};
      if (targetHours !== undefined) updates.targetHours = String(targetHours);
      if (notes !== undefined) updates.notes = notes;
      [result] = await db.update(consultantCapacityTable).set(updates)
        .where(eq(consultantCapacityTable.id, existing[0].id)).returning();
    } else {
      [result] = await db.insert(consultantCapacityTable).values({
        userId,
        weekStartDate: ws,
        targetHours: String(targetHours ?? 40),
        notes: notes ?? null,
      }).returning();
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Reassign lead consultant on an engagement
router.patch("/engagements/:engId/lead-consultant", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  const { leadConsultantId } = req.body as { leadConsultantId: number };
  if (isNaN(engId) || !leadConsultantId) { res.status(400).json({ error: "engId and leadConsultantId required" }); return; }
  try {
    const [updated] = await db.update(engagementsTable).set({ leadConsultantId })
      .where(eq(engagementsTable.id, engId)).returning();
    if (!updated) { res.status(404).json({ error: "Engagement not found" }); return; }
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
