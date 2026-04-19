import { Router } from "express";
import { db } from "@workspace/db";
import { pipelineProspectsTable, engagementsTable, organisationsTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { requireConsultant } from "../lib/auth";
import { z } from "zod";

const router = Router();

const CreateProspectBody = z.object({
  companyName: z.string().min(1).max(300),
  organisationId: z.number().int().optional(),
  contactName: z.string().max(200).optional(),
  contactEmail: z.string().email().max(300).optional(),
  sector: z.string().max(100).optional(),
  estimatedValue: z.number().int().min(0).optional(),
  stage: z.enum(["prospect", "proposal_sent", "negotiating", "won", "lost"]).default("prospect"),
  notes: z.string().max(5000).optional(),
});

const UpdateProspectBody = z.object({
  companyName: z.string().min(1).max(300).optional(),
  contactName: z.string().max(200).optional().nullable(),
  contactEmail: z.string().max(300).optional().nullable(),
  sector: z.string().max(100).optional().nullable(),
  estimatedValue: z.number().int().min(0).optional().nullable(),
  stage: z.enum(["prospect", "proposal_sent", "negotiating", "won", "lost"]).optional(),
  notes: z.string().max(5000).optional().nullable(),
  lostReason: z.string().max(1000).optional().nullable(),
  organisationId: z.number().int().optional().nullable(),
});

router.get("/pipeline", requireConsultant, async (req, res): Promise<void> => {
  const prospects = await db
    .select()
    .from(pipelineProspectsTable)
    .orderBy(desc(pipelineProspectsTable.createdAt));
  res.json(prospects);
});

router.post("/pipeline", requireConsultant, async (req, res): Promise<void> => {
  const parsed = CreateProspectBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const user = req.user!;
  const [prospect] = await db.insert(pipelineProspectsTable).values({
    ...parsed.data,
    organisationId: parsed.data.organisationId ?? null,
    contactName: parsed.data.contactName ?? null,
    contactEmail: parsed.data.contactEmail ?? null,
    sector: parsed.data.sector ?? null,
    estimatedValue: parsed.data.estimatedValue ?? null,
    notes: parsed.data.notes ?? null,
    createdBy: user.userId,
    stageChangedAt: new Date(),
  }).returning();
  res.status(201).json(prospect);
});

router.patch("/pipeline/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  const parsed = UpdateProspectBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const updateData: Record<string, any> = { ...parsed.data };
  if (parsed.data.stage !== undefined) {
    updateData.stageChangedAt = new Date();
  }

  const [prospect] = await db.update(pipelineProspectsTable).set(updateData).where(eq(pipelineProspectsTable.id, id)).returning();
  if (!prospect) { res.status(404).json({ error: "Not found" }); return; }
  res.json(prospect);
});

router.delete("/pipeline/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  await db.delete(pipelineProspectsTable).where(eq(pipelineProspectsTable.id, id));
  res.json({ success: true });
});

router.post("/pipeline/:id/convert", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  const user = req.user!;

  const [prospect] = await db.select().from(pipelineProspectsTable).where(eq(pipelineProspectsTable.id, id));
  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }

  // Mark as won
  await db.update(pipelineProspectsTable).set({ stage: "won", stageChangedAt: new Date() }).where(eq(pipelineProspectsTable.id, id));

  // Find or create organisation
  let orgId = prospect.organisationId;
  if (!orgId) {
    const [org] = await db.insert(organisationsTable).values({
      name: prospect.companyName,
      sector: prospect.sector ?? null,
    }).returning();
    orgId = org.id;
  }

  // Create engagement
  const [eng] = await db.insert(engagementsTable).values({
    title: `${prospect.companyName} — Process Improvement`,
    organisationId: orgId,
    leadConsultantId: user.userId,
    status: "active",
    currentPhase: 1,
  }).returning();

  res.json({ success: true, engagementId: eng.id, organisationId: orgId });
});

export default router;
