import { Router } from "express";
import { db } from "@workspace/db";
import { organisationsTable, engagementsTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { requireConsultant } from "../lib/auth";
import { CreateOrganisationBody } from "@workspace/api-zod";

const router = Router();

router.get("/organisations", requireConsultant, async (req, res): Promise<void> => {
  const user = req.user!;

  if (user.role === "actimise_admin") {
    const orgs = await db.select().from(organisationsTable).orderBy(organisationsTable.name);
    res.json(orgs);
    return;
  }

  // Consultants see only orgs belonging to their engagements
  const engagements = await db
    .select({ organisationId: engagementsTable.organisationId })
    .from(engagementsTable)
    .where(eq(engagementsTable.leadConsultantId, user.userId));

  const orgIds = [...new Set(
    engagements.map(e => e.organisationId).filter((id): id is number => id !== null)
  )];

  if (orgIds.length === 0) { res.json([]); return; }

  const orgs = await db
    .select()
    .from(organisationsTable)
    .where(inArray(organisationsTable.id, orgIds))
    .orderBy(organisationsTable.name);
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
  const user = req.user!;

  const [org] = await db.select().from(organisationsTable).where(eq(organisationsTable.id, id));
  if (!org) { res.status(404).json({ error: "Not found" }); return; }

  // Consultants can only view orgs linked to their engagements
  if (user.role !== "actimise_admin") {
    const [eng] = await db
      .select({ id: engagementsTable.id })
      .from(engagementsTable)
      .where(eq(engagementsTable.leadConsultantId, user.userId));
    if (!eng) { res.status(403).json({ error: "Forbidden" }); return; }
  }

  res.json(org);
});

router.patch("/organisations/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  // Consultants can only edit orgs for their own engagements
  if (user.role !== "actimise_admin") {
    const [eng] = await db
      .select({ id: engagementsTable.id })
      .from(engagementsTable)
      .where(eq(engagementsTable.leadConsultantId, user.userId));
    if (!eng) { res.status(403).json({ error: "Forbidden" }); return; }
  }

  const {
    name, sector, country, size,
    primaryContactName, primaryContactRole, primaryContactEmail, primaryContactPhone,
    relationshipNotes, nextActionNote, lastContactedAt, nextActionDate,
  } = req.body;
  const updateData: Record<string, any> = { name, sector, country, size };
  if (primaryContactName !== undefined) updateData.primaryContactName = primaryContactName;
  if (primaryContactRole !== undefined) updateData.primaryContactRole = primaryContactRole;
  if (primaryContactEmail !== undefined) updateData.primaryContactEmail = primaryContactEmail;
  if (primaryContactPhone !== undefined) updateData.primaryContactPhone = primaryContactPhone;
  if (relationshipNotes !== undefined) updateData.relationshipNotes = relationshipNotes;
  if (nextActionNote !== undefined) updateData.nextActionNote = nextActionNote;
  if (lastContactedAt !== undefined) updateData.lastContactedAt = lastContactedAt ? new Date(lastContactedAt) : null;
  if (nextActionDate !== undefined) updateData.nextActionDate = nextActionDate ? new Date(nextActionDate) : null;
  const [org] = await db.update(organisationsTable).set(updateData).where(eq(organisationsTable.id, id)).returning();
  if (!org) { res.status(404).json({ error: "Not found" }); return; }
  res.json(org);
});

router.delete("/organisations/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  // Only admins can delete organisations
  if (user.role !== "actimise_admin") {
    res.status(403).json({ error: "Only admins can delete organisations" }); return;
  }

  await db.delete(organisationsTable).where(eq(organisationsTable.id, id));
  res.json({ success: true });
});

export default router;
