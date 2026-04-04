import { Router } from "express";
import { db } from "@workspace/db";
import { engagementsTable, engagementAccessTable, organisationsTable, usersTable } from "@workspace/db";
import { eq, and, sql, desc } from "drizzle-orm";
import { requireAuth, requireConsultant } from "../lib/auth";
import { CreateEngagementBody, UpdateEngagementBody, SetEngagementPhaseBody, AddEngagementAccessBody } from "@workspace/api-zod";

const router = Router();

function withOrgAndConsultant() {
  return db
    .select({
      id: engagementsTable.id,
      title: engagementsTable.title,
      description: engagementsTable.description,
      status: engagementsTable.status,
      currentPhase: engagementsTable.currentPhase,
      organisationId: engagementsTable.organisationId,
      organisationName: organisationsTable.name,
      leadConsultantId: engagementsTable.leadConsultantId,
      leadConsultantName: usersTable.name,
      createdAt: engagementsTable.createdAt,
      updatedAt: engagementsTable.updatedAt,
    })
    .from(engagementsTable)
    .leftJoin(organisationsTable, eq(engagementsTable.organisationId, organisationsTable.id))
    .leftJoin(usersTable, eq(engagementsTable.leadConsultantId, usersTable.id));
}

router.get("/engagements", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;
  let engagements;
  if (["actimise_admin", "actimise_consultant"].includes(user.role)) {
    engagements = await withOrgAndConsultant().orderBy(desc(engagementsTable.updatedAt));
  } else {
    const access = await db.select({ engagementId: engagementAccessTable.engagementId })
      .from(engagementAccessTable)
      .where(eq(engagementAccessTable.userId, user.userId));
    const ids = access.map(a => a.engagementId);
    if (ids.length === 0) { res.json([]); return; }
    engagements = await withOrgAndConsultant()
      .where(sql`${engagementsTable.id} = ANY(ARRAY[${sql.join(ids.map(id => sql`${id}`), sql`, `)}]::int[])`)
      .orderBy(desc(engagementsTable.updatedAt));
  }
  res.json(engagements);
});

router.get("/engagements/dashboard", requireConsultant, async (_req, res): Promise<void> => {
  const engagements = await db.select().from(engagementsTable);
  const total = engagements.length;
  const active = engagements.filter(e => e.status === "active").length;
  const completed = engagements.filter(e => e.status === "complete").length;
  const orgs = await db.select({ id: organisationsTable.id }).from(organisationsTable);
  const recent = await withOrgAndConsultant().orderBy(desc(engagementsTable.updatedAt)).limit(5);
  const phases: Record<number, number> = {};
  engagements.forEach(e => { phases[e.currentPhase] = (phases[e.currentPhase] || 0) + 1; });
  const phaseBreakdown = Object.entries(phases).map(([p, c]) => ({ phase: parseInt(p), count: c }));
  res.json({
    totalEngagements: total,
    activeEngagements: active,
    completedEngagements: completed,
    totalOrganisations: orgs.length,
    recentEngagements: recent,
    phaseBreakdown,
  });
});

router.post("/engagements", requireConsultant, async (req, res): Promise<void> => {
  const parsed = CreateEngagementBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [eng] = await db.insert(engagementsTable).values({ ...parsed.data, leadConsultantId: req.user!.userId }).returning();
  const full = await withOrgAndConsultant().where(eq(engagementsTable.id, eng.id));
  res.status(201).json(full[0] ?? eng);
});

router.get("/engagements/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const result = await withOrgAndConsultant().where(eq(engagementsTable.id, id));
  if (!result[0]) { res.status(404).json({ error: "Not found" }); return; }
  res.json(result[0]);
});

router.patch("/engagements/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateEngagementBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  await db.update(engagementsTable).set(parsed.data).where(eq(engagementsTable.id, id));
  const result = await withOrgAndConsultant().where(eq(engagementsTable.id, id));
  if (!result[0]) { res.status(404).json({ error: "Not found" }); return; }
  res.json(result[0]);
});

router.post("/engagements/:id/advance-phase", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, id));
  if (!eng) { res.status(404).json({ error: "Not found" }); return; }
  const newPhase = Math.min(eng.currentPhase + 1, 8);
  await db.update(engagementsTable).set({ currentPhase: newPhase }).where(eq(engagementsTable.id, id));
  const result = await withOrgAndConsultant().where(eq(engagementsTable.id, id));
  res.json(result[0]);
});

router.post("/engagements/:id/set-phase", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = SetEngagementPhaseBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  await db.update(engagementsTable).set({ currentPhase: parsed.data.phase }).where(eq(engagementsTable.id, id));
  const result = await withOrgAndConsultant().where(eq(engagementsTable.id, id));
  if (!result[0]) { res.status(404).json({ error: "Not found" }); return; }
  res.json(result[0]);
});

router.post("/engagements/:id/access", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = AddEngagementAccessBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [access] = await db.insert(engagementAccessTable).values({ engagementId: engId, ...parsed.data }).returning();
  res.json(access);
});

router.delete("/engagements/:id/access/:userId", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const userId = parseInt(Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId, 10);
  await db.delete(engagementAccessTable)
    .where(and(eq(engagementAccessTable.engagementId, engId), eq(engagementAccessTable.userId, userId)));
  res.sendStatus(204);
});

export default router;
