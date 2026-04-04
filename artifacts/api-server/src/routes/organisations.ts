import { Router } from "express";
import { db } from "@workspace/db";
import { organisationsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireConsultant } from "../lib/auth";
import { CreateOrganisationBody } from "@workspace/api-zod";

const router = Router();

router.get("/organisations", requireConsultant, async (_req, res): Promise<void> => {
  const orgs = await db.select().from(organisationsTable).orderBy(organisationsTable.name);
  res.json(orgs);
});

router.post("/organisations", requireConsultant, async (req, res): Promise<void> => {
  const parsed = CreateOrganisationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [org] = await db.insert(organisationsTable).values(parsed.data).returning();
  res.status(201).json(org);
});

router.get("/organisations/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [org] = await db.select().from(organisationsTable).where(eq(organisationsTable.id, id));
  if (!org) { res.status(404).json({ error: "Not found" }); return; }
  res.json(org);
});

router.patch("/organisations/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { name, sector, country, size } = req.body;
  const [org] = await db.update(organisationsTable).set({ name, sector, country, size }).where(eq(organisationsTable.id, id)).returning();
  if (!org) { res.status(404).json({ error: "Not found" }); return; }
  res.json(org);
});

router.delete("/organisations/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(organisationsTable).where(eq(organisationsTable.id, id));
  res.json({ success: true });
});

export default router;
