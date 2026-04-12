import { Router } from "express";
import { db } from "@workspace/db";
import {
  engagementTemplatesTable, engagementsTable, clientContextTable, analysisResultsTable,
  rootCausesTable, processStepsTable, sopDocumentsTable
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireConsultant } from "../lib/auth";

const router = Router();

// List all templates (own + public)
router.get("/templates", requireConsultant, async (req, res): Promise<void> => {
  try {
    const userId = req.user!.userId;
    const templates = await db.select().from(engagementTemplatesTable)
      .orderBy(engagementTemplatesTable.createdAt);
    const filtered = templates.filter(t => t.createdById === userId || t.isPublic);
    res.json(filtered);
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "Internal server error" });
  }
});

// Get single template
router.get("/templates/:id", requireConsultant, async (req, res): Promise<void> => {
  try {
    const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
    const [t] = await db.select().from(engagementTemplatesTable).where(eq(engagementTemplatesTable.id, id));
    if (!t) { res.status(404).json({ error: "Not found" }); return; }
    res.json(t);
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "Internal server error" });
  }
});

// Create template manually
router.post("/templates", requireConsultant, async (req, res): Promise<void> => {
  try {
    const userId = req.user!.userId;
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
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "Internal server error" });
  }
});

// Save engagement as template
router.post("/engagements/:engId/save-as-template", requireConsultant, async (req, res): Promise<void> => {
  try {
    const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
    const userId = req.user!.userId;
    const { name, description, isPublic } = req.body;
    if (!name?.trim()) { res.status(400).json({ error: "Template name is required" }); return; }

    const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId));
    if (!eng) { res.status(404).json({ error: "Engagement not found" }); return; }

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
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "Internal server error" });
  }
});

// Apply template to engagement (populate process context)
router.post("/templates/:id/apply/:engId", requireConsultant, async (req, res): Promise<void> => {
  try {
    const templateId = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
    const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

    const [template] = await db.select().from(engagementTemplatesTable).where(eq(engagementTemplatesTable.id, templateId));
    if (!template) { res.status(404).json({ error: "Template not found" }); return; }

    const td = template.templateData as any;
    const pc = td?.processContext ?? {};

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
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "Internal server error" });
  }
});

// Delete template — own templates only, or admin
router.delete("/templates/:id", requireConsultant, async (req, res): Promise<void> => {
  try {
    const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
    const [t] = await db.select().from(engagementTemplatesTable).where(eq(engagementTemplatesTable.id, id));
    if (!t) { res.status(404).json({ error: "Not found" }); return; }
    if (t.createdById !== req.user!.userId && req.user!.role !== "actimise_admin") {
      res.status(403).json({ error: "Forbidden" }); return;
    }
    await db.delete(engagementTemplatesTable).where(eq(engagementTemplatesTable.id, id));
    res.sendStatus(204);
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "Internal server error" });
  }
});

export default router;
