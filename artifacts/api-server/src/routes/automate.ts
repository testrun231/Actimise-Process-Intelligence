import { Router } from "express";
import { eq, asc } from "drizzle-orm";
import {
  db,
  engagementsTable,
  processStepsTable,
  recommendationsTable,
  clientContextTable,
} from "@workspace/db";
import { requireAuth } from "../lib/auth";
import { generateText, extractJsonObject } from "../lib/ai";
import { decryptMany, decryptFields } from "../lib/crypto";

const router = Router();

const STEP_FIELDS = ["stepName", "description", "ownerRole", "systemTool", "swimlane", "painPoints", "inputs", "outputs"] as const;
const REC_FIELDS = ["title", "description", "rationale", "category"] as const;
const CTX_FIELDS = ["businessDescription", "sector", "systemsInUse", "targetProcess", "problemStatement", "painPoints"] as const;

// GET context needed for blueprint generation
router.get("/automate/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId, 10);

  const [engagement] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId)).limit(1);
  if (!engagement) { res.status(404).json({ error: "Engagement not found" }); return; }

  const rawTobe = await db.select().from(processStepsTable)
    .where(eq(processStepsTable.engagementId, engId))
    .orderBy(asc(processStepsTable.sortOrder));
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const rawCtx = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)).limit(1);

  const tobeSteps = decryptMany(rawTobe.filter(s => s.layer === "tobe"), STEP_FIELDS as any);
  const asisSteps = decryptMany(rawTobe.filter(s => s.layer === "asis"), STEP_FIELDS as any);
  const recommendations = decryptMany(rawRecs, REC_FIELDS as any);
  const ctx = rawCtx[0] ? decryptFields(rawCtx[0], CTX_FIELDS as any) : null;

  const systemsFromSteps = [...new Set([
    ...asisSteps.map((s: any) => s.systemTool).filter(Boolean),
    ...tobeSteps.map((s: any) => s.systemTool).filter(Boolean),
  ])];
  const systemsFromContext = ctx?.systemsInUse
    ? String(ctx.systemsInUse).split(/,|;|\n/).map((s: string) => s.trim()).filter(Boolean)
    : [];
  const systems = [...new Set([...systemsFromSteps, ...systemsFromContext])];

  res.json({
    engagement: { id: engagement.id, title: engagement.title, organisationName: engagement.organisationName },
    tobeSteps,
    asisSteps,
    recommendations,
    context: ctx,
    systems,
    hasTobeSteps: tobeSteps.length > 0,
  });
});

// POST recommend best platform based on engagement context
router.post("/automate/:engId/recommend-platform", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId, 10);

  const [engagement] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId)).limit(1);
  if (!engagement) { res.status(404).json({ error: "Not found" }); return; }

  const rawTobe = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const rawCtx = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)).limit(1);

  const tobeSteps = decryptMany(rawTobe.filter(s => s.layer === "tobe"), STEP_FIELDS as any);
  const asisSteps = decryptMany(rawTobe.filter(s => s.layer === "asis"), STEP_FIELDS as any);
  const recommendations = decryptMany(rawRecs, REC_FIELDS as any);
  const ctx = rawCtx[0] ? decryptFields(rawCtx[0], CTX_FIELDS as any) : null;

  const systemsFromCtx = ctx?.systemsInUse
    ? String(ctx.systemsInUse).split(/,|;|\n/).map((s: string) => s.trim()).filter(Boolean)
    : [];
  const systems = [...new Set([
    ...asisSteps.map((s: any) => s.systemTool).filter(Boolean),
    ...tobeSteps.map((s: any) => s.systemTool).filter(Boolean),
    ...systemsFromCtx,
  ])].filter(Boolean).slice(0, 10);

  const prompt = `You are an automation platform expert advising a process improvement consultancy client.

ENGAGEMENT: ${engagement.title}
ORGANISATION: ${engagement.organisationName ?? "Unknown"}
SYSTEMS IN USE: ${systems.length > 0 ? systems.join(", ") : "Not specified"}
PROCESS STEPS (AS-IS): ${asisSteps.slice(0, 8).map((s: any) => s.stepName).join(", ")}
TO-BE STEPS: ${tobeSteps.slice(0, 8).map((s: any) => s.stepName).join(", ") || "Not yet designed"}
KEY RECOMMENDATIONS: ${recommendations.slice(0, 5).map((r: any) => r.title).join(", ")}

Rate each of these automation platforms for this client's situation. Consider: their systems, technical sophistication (assume non-technical unless evidence suggests otherwise), the complexity of their process, and the integrations they need.

Return ONLY a valid JSON object:
{
  "topPick": "make|zapier|n8n|powerautomate|workato",
  "reasoning": "2-3 sentence plain English explanation of why this is the top pick for THIS specific client",
  "platforms": [
    {
      "id": "make",
      "name": "Make",
      "tagline": "Visual automation for complex workflows",
      "fit": "excellent|good|fair|poor",
      "fitReason": "1-2 sentence reason specific to this client",
      "bestFor": "brief phrase",
      "difficulty": "beginner|intermediate|advanced",
      "estimatedSetupTime": "e.g. 2-4 hours",
      "keyStrengths": ["strength1", "strength2", "strength3"],
      "limitations": ["limitation1"]
    }
  ]
}

Include all 5 platforms: make, zapier, n8n, powerautomate, workato.`;

  try {
    const raw = await generateText(
      "You are an automation platform expert advising a process improvement consultancy client. Return only valid JSON — no markdown, no commentary.",
      prompt,
    );
    const result = extractJsonObject(raw);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST generate automation blueprint for a specific platform
router.post("/automate/:engId/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId, 10);
  const { platform, platformName } = req.body;

  if (!platform) { res.status(400).json({ error: "platform is required" }); return; }

  const [engagement] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId)).limit(1);
  if (!engagement) { res.status(404).json({ error: "Not found" }); return; }

  const rawTobe = await db.select().from(processStepsTable)
    .where(eq(processStepsTable.engagementId, engId))
    .orderBy(asc(processStepsTable.sortOrder));
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));

  const tobeSteps = decryptMany(rawTobe.filter(s => s.layer === "tobe"), STEP_FIELDS as any);
  const asisSteps = decryptMany(rawTobe.filter(s => s.layer === "asis"), STEP_FIELDS as any);
  const recommendations = decryptMany(rawRecs, REC_FIELDS as any);

  const automationRecs = recommendations.filter((r: any) =>
    ["automation", "technology", "digital", "system"].some(kw => (r.category ?? "").toLowerCase().includes(kw))
  );

  const stepsToUse = tobeSteps.length > 0 ? tobeSteps : asisSteps;

  const prompt = `You are an automation expert building a ${platformName ?? platform} blueprint for a process improvement project.

ENGAGEMENT: ${engagement.title}
ORGANISATION: ${engagement.organisationName ?? "Unknown"}

PROCESS STEPS TO AUTOMATE:
${stepsToUse.slice(0, 15).map((s: any, i: number) => `${i + 1}. ${s.stepName}${s.systemTool ? ` (system: ${s.systemTool})` : ""}${s.ownerRole ? ` (owner: ${s.ownerRole})` : ""}${s.description ? ` — ${s.description}` : ""}`).join("\n")}

AUTOMATION RECOMMENDATIONS:
${automationRecs.slice(0, 5).map((r: any) => `- ${r.title}: ${r.description}`).join("\n") || "General process automation"}

TARGET PLATFORM: ${platformName ?? platform}

Generate a detailed, practical automation blueprint for ${platformName ?? platform}. This should be clear enough for a non-technical person to implement with some assistance.

Return ONLY a valid JSON object:
{
  "workflowName": "Name of the automation",
  "description": "Plain English description of what this automation does and what problem it solves",
  "trigger": {
    "type": "webhook|schedule|email|form|database|manual|app-event",
    "description": "What starts this automation in plain English",
    "platformSpecific": "How to set this up in ${platformName ?? platform} specifically"
  },
  "modules": [
    {
      "step": 1,
      "name": "Module or action name",
      "app": "Which app or system this connects to (e.g. Gmail, SAP, Salesforce)",
      "action": "What this module does (e.g. Watch for new rows, Send email, Create record)",
      "description": "Plain English description of this step",
      "platformSpecific": "Specific configuration note for ${platformName ?? platform}",
      "dataMapping": "Key data fields being passed in or out (if relevant)"
    }
  ],
  "estimatedModules": 5,
  "complexity": "simple|moderate|complex",
  "setupGuide": [
    {
      "step": 1,
      "title": "Step title",
      "instruction": "Detailed plain-English instruction",
      "tip": "Optional helpful tip or warning"
    }
  ],
  "testingChecklist": ["Check 1", "Check 2", "Check 3"],
  "commonPitfalls": ["Pitfall 1 with advice", "Pitfall 2 with advice"],
  "estimatedSetupTime": "e.g. 3-5 hours",
  "prerequisiteAccess": ["Access requirement 1", "Access requirement 2"]
}

Make the setupGuide very practical and specific to ${platformName ?? platform}. Assume the user knows their business process but is not a developer.`;

  try {
    const raw = await generateText(
      `You are an automation expert building a ${platformName ?? platform} blueprint for a process improvement project. Return only valid JSON — no markdown, no commentary.`,
      prompt,
    );
    const result = extractJsonObject(raw);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
