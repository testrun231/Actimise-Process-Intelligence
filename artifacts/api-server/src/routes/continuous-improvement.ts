import { Router } from "express";
import { db } from "@workspace/db";
import { continuousImprovementTable, engagementsTable, rootCausesTable, recommendationsTable as designRecommendationsTable, analysisResultsTable, engagementAccessTable } from "@workspace/db";
import { eq, asc, and } from "drizzle-orm";
import { requireAuth, requireConsultant, requireEngagementAccess } from "../lib/auth";
import { generateText } from "../lib/ai";
import { decryptFields, decryptMany } from "../lib/crypto";
import { checkAiRateLimit } from "../lib/ai-rate-limit";

const ANALYSIS_FIELDS = ["inefficiencyExplanation", "keyObservations", "automationOpportunities", "businessCaseEstimate"] as const;
const RC_FIELDS = ["title", "description", "whyChain"] as const;
const REC_FIELDS = ["title", "description"] as const;

const router = Router();

router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

router.get("/engagements/:engId/ci-items", async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  try {
    const items = await db.select().from(continuousImprovementTable)
      .where(eq(continuousImprovementTable.engagementId, engId))
      .orderBy(asc(continuousImprovementTable.createdAt));
    res.json(items);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/engagements/:engId/ci-items", async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  const user = req.user!;
  const { title, description, category = "improvement_idea", status = "open", priority = "medium" } = req.body as {
    title: string; description: string; category?: string; status?: string; priority?: string;
  };
  if (!title?.trim() || !description?.trim()) {
    res.status(400).json({ error: "title and description are required" });
    return;
  }
  try {
    const [item] = await db.insert(continuousImprovementTable).values({
      engagementId: engId,
      title: title.trim(),
      description: description.trim(),
      category,
      status,
      priority,
      createdBy: user.userId,
    }).returning();
    res.status(201).json(item);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/ci-items/:id", async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  const user = req.user!;
  const { title, description, category, status, priority } = req.body as {
    title?: string; description?: string; category?: string; status?: string; priority?: string;
  };
  try {
    const [existing] = await db.select().from(continuousImprovementTable)
      .where(eq(continuousImprovementTable.id, id));
    if (!existing) { res.status(404).json({ error: "Item not found" }); return; }

    const isConsultant = ["actimise_admin", "actimise_consultant"].includes(user.role);
    if (!isConsultant) {
      const [access] = await db.select({ id: engagementAccessTable.id })
        .from(engagementAccessTable)
        .where(and(
          eq(engagementAccessTable.engagementId, existing.engagementId),
          eq(engagementAccessTable.userId, user.userId),
        ));
      if (!access) { res.status(403).json({ error: "Forbidden" }); return; }
    }

    const updates: Record<string, unknown> = {};
    if (title !== undefined) updates.title = title.trim();
    if (description !== undefined) updates.description = description.trim();
    if (category !== undefined) updates.category = category;
    if (status !== undefined) updates.status = status;
    if (priority !== undefined) updates.priority = priority;
    const [updated] = await db.update(continuousImprovementTable).set(updates)
      .where(eq(continuousImprovementTable.id, id)).returning();
    if (!updated) { res.status(404).json({ error: "Item not found" }); return; }
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/ci-items/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  const user = req.user!;
  try {
    const [existing] = await db.select().from(continuousImprovementTable)
      .where(eq(continuousImprovementTable.id, id));
    if (!existing) { res.status(404).json({ error: "Item not found" }); return; }

    const isAdmin = user.role === "actimise_admin";
    if (!isAdmin) {
      const [access] = await db.select({ id: engagementAccessTable.id })
        .from(engagementAccessTable)
        .where(and(
          eq(engagementAccessTable.engagementId, existing.engagementId),
          eq(engagementAccessTable.userId, user.userId),
        ));
      if (!access) { res.status(403).json({ error: "Forbidden" }); return; }
    }

    await db.delete(continuousImprovementTable).where(eq(continuousImprovementTable.id, id));
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/engagements/:engId/ci-items/generate", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  if (!checkAiRateLimit(engId, req.user!.userId, req.user!.role)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." }); return;
  }
  try {
    const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId));
    if (!eng) { res.status(404).json({ error: "Engagement not found" }); return; }

    const [analysisRaw] = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId));
    const analysis = analysisRaw ? decryptFields(analysisRaw, ANALYSIS_FIELDS) : null;

    const rootCausesRaw = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
    const rootCauses = decryptMany(rootCausesRaw, RC_FIELDS);

    const recsRaw = await db.select().from(designRecommendationsTable).where(eq(designRecommendationsTable.engagementId, engId)).catch(() => []);
    const recommendations = decryptMany(recsRaw, REC_FIELDS);

    const userPrompt = `Engagement: "${eng.title}"
${analysis ? `Key observations: ${analysis.keyObservations ?? ""}
Automation opportunities: ${analysis.automationOpportunities ?? ""}` : ""}
Root causes identified: ${rootCauses.map((rc: any) => rc.title).join(", ") || "None recorded"}
Recommendations made: ${recommendations.map((r: any) => r.title).join(", ") || "None recorded"}

Generate 5-8 specific, actionable continuous improvement items for the next 6 months. Focus on:
- Monitoring key metrics for drift
- Identifying second-wave improvements not in the original scope
- Early warning signals to watch for
- Quick wins that emerged during implementation
- Each item should be achievable by the client team without consultant support

Return as JSON array:
[{ "title": "string", "description": "string (2-3 sentences)", "category": "kpi_monitoring|improvement_idea|risk_flag|quick_win", "priority": "high|medium|low" }]`;

    const systemPrompt = "You are a senior process improvement consultant writing a 6-month continuous improvement agenda for a client. Return only valid JSON.";
    const raw = await generateText(systemPrompt, userPrompt);
    let items: any[] = [];
    try {
      const match = raw.match(/\[[\s\S]*\]/);
      if (match) items = JSON.parse(match[0]);
    } catch {
      res.status(500).json({ error: "Failed to parse AI response" });
      return;
    }

    const inserted = await Promise.all(items.slice(0, 8).map(item =>
      db.insert(continuousImprovementTable).values({
        engagementId: engId,
        title: String(item.title ?? "Improvement item").slice(0, 200),
        description: String(item.description ?? "").slice(0, 2000),
        category: ["kpi_monitoring", "improvement_idea", "risk_flag", "quick_win"].includes(item.category) ? item.category : "improvement_idea",
        priority: ["high", "medium", "low"].includes(item.priority) ? item.priority : "medium",
        status: "open",
        createdBy: req.user!.userId,
      }).returning()
    ));

    res.status(201).json(inserted.map(r => r[0]));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
