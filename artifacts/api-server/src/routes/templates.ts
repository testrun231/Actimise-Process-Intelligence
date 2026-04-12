import { Router } from "express";
import { db } from "@workspace/db";
import {
  engagementTemplatesTable, engagementsTable, clientContextTable, analysisResultsTable,
  rootCausesTable, processStepsTable, sopDocumentsTable
} from "@workspace/db";
import { eq, or } from "drizzle-orm";
import { requireConsultant } from "../lib/auth";

const router = Router();

// List all templates (own + public)
router.get("/templates", requireConsultant, async (req, res): Promise<void> => {
  const userId = (req as any).user.id;
  const templates = await db.select().from(engagementTemplatesTable)
    .orderBy(engagementTemplatesTable.createdAt);
  const filtered = templates.filter(t => t.createdById === userId || t.isPublic);
  res.json(filtered);
});

// Get single template
router.get("/templates/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [t] = await db.select().from(engagementTemplatesTable).where(eq(engagementTemplatesTable.id, id));
  if (!t) { res.status(404).json({ error: "Not found" }); return; }
  res.json(t);
});

// Create template manually
router.post("/templates", requireConsultant, async (req, res): Promise<void> => {
  const userId = (req as any).user.id;
  const { name, description, sector, processType, templateData } = req.body;
  if (!name?.trim()) { res.status(400).json({ error: "Name is required" }); return; }
  const [t] = await db.insert(engagementTemplatesTable).values({
    name: name.trim(),
    description: description?.trim() || null,
    sector: sector?.trim() || null,
    processType: processType?.trim() || null,
    templateData: templateData ?? null,
    createdById: userId,
    isPublic: req.body.isPublic === true,
  }).returning();
  res.status(201).json(t);
});

// Save engagement as template
router.post("/engagements/:engId/save-as-template", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const userId = (req as any).user.id;
  const { name, description, isPublic } = req.body;
  if (!name?.trim()) { res.status(400).json({ error: "Template name is required" }); return; }

  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId));
  if (!eng) { res.status(404).json({ error: "Engagement not found" }); return; }

  // Gather process context
  const [context] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const [analysis] = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
  const rootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  const steps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const sops = await db.select().from(sopDocumentsTable).where(eq(sopDocumentsTable.engagementId, engId));

  const templateData = {
    processContext: {
      targetProcess: context?.targetProcess ?? null,
      sector: context?.sector ?? null,
      companySize: context?.companySize ?? null,
      systemsInUse: context?.systemsInUse ?? null,
      successCriteria: context?.successCriteria ?? null,
    },
    commonRootCauseTypes: rootCauses.map(rc => ({
      title: rc.title,
      category: rc.category,
      description: rc.description,
    })),
    sopStructure: sops.map(s => ({ title: s.title, objective: (s as any).objective })),
    stepCount: steps.length,
    processType: context?.targetProcess ?? eng.title,
  };

  const [template] = await db.insert(engagementTemplatesTable).values({
    name: name.trim(),
    description: description?.trim() || `Template from engagement: ${eng.title}`,
    sector: context?.sector ?? null,
    processType: context?.targetProcess ?? null,
    templateData,
    createdById: userId,
    isPublic: isPublic === true,
  }).returning();

  res.status(201).json(template);
});

// Apply template to engagement (populate process context)
router.post("/templates/:id/apply/:engId", requireConsultant, async (req, res): Promise<void> => {
  const templateId = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [template] = await db.select().from(engagementTemplatesTable).where(eq(engagementTemplatesTable.id, templateId));
  if (!template) { res.status(404).json({ error: "Template not found" }); return; }

  const td = template.templateData as any;
  const pc = td?.processContext ?? {};

  // Upsert client context with template defaults
  const [existing] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  if (existing) {
    await db.update(clientContextTable).set({
      targetProcess: pc.targetProcess ?? existing.targetProcess,
      sector: pc.sector ?? existing.sector,
      companySize: pc.companySize ?? existing.companySize,
      systemsInUse: pc.systemsInUse ?? existing.systemsInUse,
      successCriteria: pc.successCriteria ?? existing.successCriteria,
    }).where(eq(clientContextTable.engagementId, engId));
  } else {
    await db.insert(clientContextTable).values({
      engagementId: engId,
      targetProcess: pc.targetProcess ?? null,
      sector: pc.sector ?? null,
      companySize: pc.companySize ?? null,
      systemsInUse: pc.systemsInUse ?? null,
      successCriteria: pc.successCriteria ?? null,
    });
  }

  res.json({ ok: true, templateName: template.name });
});

// Delete template (own only)
router.delete("/templates/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const userId = (req as any).user.id;
  const [t] = await db.select().from(engagementTemplatesTable).where(eq(engagementTemplatesTable.id, id));
  if (!t) { res.status(404).json({ error: "Not found" }); return; }
  if (t.createdById !== userId) { res.status(403).json({ error: "Can only delete your own templates" }); return; }
  await db.delete(engagementTemplatesTable).where(eq(engagementTemplatesTable.id, id));
  res.sendStatus(204);
});

export default router;
