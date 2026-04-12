import { Router } from "express";
import { db } from "@workspace/db";
import { timeEntriesTable, settingsTable } from "@workspace/db";
import { eq, desc, and, sql } from "drizzle-orm";
import { requireConsultant, requireEngagementAccess } from "../lib/auth";

const router = Router();

router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

router.get("/engagements/:engId/time-entries", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  try {
    const entries = await db.select().from(timeEntriesTable)
      .where(eq(timeEntriesTable.engagementId, engId))
      .orderBy(desc(timeEntriesTable.date), desc(timeEntriesTable.createdAt));
    res.json(entries);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/engagements/:engId/time-entries", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  const user = req.user!;
  const { date, hours, description, phase, billable = true } = req.body as {
    date: string; hours: string | number; description: string; phase?: string; billable?: boolean;
  };
  if (!date || !hours || !description?.trim()) {
    res.status(400).json({ error: "date, hours, and description are required" });
    return;
  }
  const hoursNum = parseFloat(String(hours));
  if (isNaN(hoursNum) || hoursNum <= 0 || hoursNum > 24) {
    res.status(400).json({ error: "hours must be a positive number up to 24" });
    return;
  }
  try {
    const [entry] = await db.insert(timeEntriesTable).values({
      engagementId: engId,
      userId: user.userId,
      date,
      hours: String(hoursNum.toFixed(2)),
      description: description.trim(),
      phase: phase ?? null,
      billable,
    }).returning();
    res.status(201).json(entry);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/time-entries/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  const user = req.user!;
  const { date, hours, description, phase, billable } = req.body as {
    date?: string; hours?: string | number; description?: string; phase?: string; billable?: boolean;
  };
  try {
    const [existing] = await db.select().from(timeEntriesTable).where(eq(timeEntriesTable.id, id));
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    if (existing.userId !== user.userId && user.role !== "actimise_admin") {
      res.status(403).json({ error: "Forbidden" }); return;
    }
    const updates: Record<string, unknown> = {};
    if (date) updates.date = date;
    if (hours !== undefined) updates.hours = String(parseFloat(String(hours)).toFixed(2));
    if (description) updates.description = description.trim();
    if (phase !== undefined) updates.phase = phase;
    if (billable !== undefined) updates.billable = billable;
    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No fields to update" }); return;
    }
    const [updated] = await db.update(timeEntriesTable).set(updates as any).where(eq(timeEntriesTable.id, id)).returning();
    if (!updated) { res.status(404).json({ error: "Not found" }); return; }
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/time-entries/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  const user = req.user!;
  try {
    const [existing] = await db.select().from(timeEntriesTable).where(eq(timeEntriesTable.id, id));
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    if (existing.userId !== user.userId && user.role !== "actimise_admin") {
      res.status(403).json({ error: "Forbidden" }); return;
    }
    await db.delete(timeEntriesTable).where(eq(timeEntriesTable.id, id));
    res.status(204).send();
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/engagements/:engId/time-summary", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  try {
    const entries = await db.select().from(timeEntriesTable).where(eq(timeEntriesTable.engagementId, engId));
    const totalHours = entries.reduce((s, e) => s + parseFloat(e.hours ?? "0"), 0);
    const billableHours = entries.filter(e => e.billable).reduce((s, e) => s + parseFloat(e.hours ?? "0"), 0);
    const byPhase: Record<string, number> = {};
    for (const e of entries) {
      const p = e.phase ?? "Unallocated";
      byPhase[p] = (byPhase[p] ?? 0) + parseFloat(e.hours ?? "0");
    }
    const [settings] = await db.select({ hourlyRate: settingsTable.hourlyRate }).from(settingsTable).limit(1);
    const hourlyRate = settings?.hourlyRate ? parseFloat(settings.hourlyRate) : null;
    res.json({
      totalHours: parseFloat(totalHours.toFixed(2)),
      billableHours: parseFloat(billableHours.toFixed(2)),
      byPhase: Object.entries(byPhase).map(([phase, hours]) => ({ phase, hours: parseFloat(hours.toFixed(2)) })),
      hourlyRate,
      estimatedRevenue: hourlyRate ? parseFloat((billableHours * hourlyRate).toFixed(2)) : null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
