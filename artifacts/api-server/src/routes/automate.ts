import { Router } from "express";
import { eq, asc } from "drizzle-orm";
import {
  db,
  engagementsTable,
  processStepsTable,
  recommendationsTable,
  clientContextTable,
  analysisResultsTable,
} from "@workspace/db";
import { requireAuth } from "../lib/auth";
import { generateText, extractJsonObject } from "../lib/ai";
import { decryptMany, decryptFields } from "../lib/crypto";

const router = Router();

const STEP_FIELDS = ["stepName", "description", "ownerRole", "systemTool", "swimlane", "painPoints", "inputs", "outputs"] as const;
const REC_FIELDS = ["title", "description", "rationale", "category"] as const;
const CTX_FIELDS = ["businessDescription", "sector", "systemsInUse", "targetProcess", "problemStatement", "painPoints", "companySize", "geography"] as const;
const ANALYSIS_FIELDS = ["inefficiencyExplanation", "keyObservations", "automationOpportunities", "businessCaseEstimate"] as const;

// Build full context string from engagement data
function buildContext(
  engagement: any,
  ctx: any,
  systems: string[],
  asisSteps: any[],
  tobeSteps: any[],
  recommendations: any[],
  analysis: any,
): string {
  const stepsToDescribe = tobeSteps.length > 0 ? tobeSteps : asisSteps;
  const label = tobeSteps.length > 0 ? "TO-BE (future)" : "AS-IS (current)";

  return `ENGAGEMENT: ${engagement.title}
ORGANISATION: ${engagement.organisationName ?? "Not specified"}
SECTOR: ${ctx?.sector ?? "Not specified"}
COMPANY SIZE: ${ctx?.companySize ?? "Not specified"}
GEOGRAPHY: ${ctx?.geography ?? "Not specified"}
TARGET PROCESS: ${ctx?.targetProcess ?? "Not specified"}
PROBLEM STATEMENT: ${ctx?.problemStatement ?? "Not specified"}
BUSINESS DESCRIPTION: ${ctx?.businessDescription ?? "Not specified"}
PAIN POINTS: ${ctx?.painPoints ?? "Not specified"}
SYSTEMS CURRENTLY IN USE: ${systems.length > 0 ? systems.join(", ") : "Not specified"}

${label} PROCESS STEPS (${stepsToDescribe.length} total):
${stepsToDescribe.map((s: any, i: number) =>
  `  ${i + 1}. ${s.stepName}${s.systemTool ? ` [System: ${s.systemTool}]` : ""}${s.ownerRole ? ` [Owner: ${s.ownerRole}]` : ""}${s.description ? ` — ${s.description}` : ""}${s.painPoints ? ` | Pain: ${s.painPoints}` : ""}`
).join("\n")}

KEY RECOMMENDATIONS (${recommendations.length} total):
${recommendations.map((r: any) => `  - ${r.title}${r.category ? ` [${r.category}]` : ""}: ${r.description ?? ""}`).join("\n") || "  None yet"}

${analysis ? `ANALYSIS INSIGHTS:
  Automation opportunities: ${analysis.automationOpportunities ?? ""}
  Key observations: ${analysis.keyObservations ?? ""}
  Business case: ${analysis.businessCaseEstimate ?? ""}` : ""}`;
}

// GET context needed for blueprint generation
router.get("/automate/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId, 10);

  const [engagement] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId)).limit(1);
  if (!engagement) { res.status(404).json({ error: "Engagement not found" }); return; }

  const rawSteps = await db.select().from(processStepsTable)
    .where(eq(processStepsTable.engagementId, engId))
    .orderBy(asc(processStepsTable.sortOrder));
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const rawCtx = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)).limit(1);
  const rawAnalysis = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)).limit(1);

  const tobeSteps = decryptMany(rawSteps.filter(s => s.layer === "tobe"), STEP_FIELDS as any);
  const asisSteps = decryptMany(rawSteps.filter(s => s.layer === "asis"), STEP_FIELDS as any);
  const recommendations = decryptMany(rawRecs, REC_FIELDS as any);
  const ctx = rawCtx[0] ? decryptFields(rawCtx[0], CTX_FIELDS as any) : null;
  const analysis = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS as any) : null;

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
    analysis,
    systems,
    hasTobeSteps: tobeSteps.length > 0,
    totalSteps: tobeSteps.length > 0 ? tobeSteps.length : asisSteps.length,
    totalRecs: recommendations.length,
  });
});

// POST recommend best platform based on engagement context
router.post("/automate/:engId/recommend-platform", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId, 10);

  const [engagement] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId)).limit(1);
  if (!engagement) { res.status(404).json({ error: "Not found" }); return; }

  const rawSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)).orderBy(asc(processStepsTable.sortOrder));
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const rawCtx = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)).limit(1);
  const rawAnalysis = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)).limit(1);

  const tobeSteps = decryptMany(rawSteps.filter(s => s.layer === "tobe"), STEP_FIELDS as any);
  const asisSteps = decryptMany(rawSteps.filter(s => s.layer === "asis"), STEP_FIELDS as any);
  const recommendations = decryptMany(rawRecs, REC_FIELDS as any);
  const ctx = rawCtx[0] ? decryptFields(rawCtx[0], CTX_FIELDS as any) : null;
  const analysis = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS as any) : null;

  const systemsFromCtx = ctx?.systemsInUse
    ? String(ctx.systemsInUse).split(/,|;|\n/).map((s: string) => s.trim()).filter(Boolean)
    : [];
  const systemsFromSteps = [...new Set([
    ...asisSteps.map((s: any) => s.systemTool).filter(Boolean),
    ...tobeSteps.map((s: any) => s.systemTool).filter(Boolean),
  ])];
  const systems = [...new Set([...systemsFromSteps, ...systemsFromCtx])];

  const contextBlock = buildContext(engagement, ctx, systems, asisSteps, tobeSteps, recommendations, analysis);

  const systemPrompt = `You are an automation platform expert with deep knowledge of Make, Zapier, n8n, Microsoft Power Automate, and Workato. You analyse real engagement data from a process improvement consultancy and provide specific, data-driven platform recommendations. You always return valid JSON only — no markdown, no commentary, no code fences.`;

  const userPrompt = `Based on the following real engagement data, recommend the single best automation platform for this client. Your recommendation must be based on their specific systems, sector, company size, process complexity, and technical maturity.

${contextBlock}

RECOMMENDATION INSTRUCTIONS:
- Analyse the systems in use — are they compatible with each platform's native connectors?
- Consider the sector and likely IT maturity
- Consider process complexity (number of steps, number of systems involved)
- Prefer non-technical-friendly platforms for operations/non-IT teams
- Make Power Automate top pick ONLY if Microsoft 365/Azure systems dominate their stack
- n8n is only appropriate if they have internal IT capability to self-host
- Be specific about WHY this client's data drives your recommendation

Return ONLY this valid JSON object:
{
  "topPick": "make|zapier|n8n|powerautomate|workato",
  "reasoning": "2-3 sentence plain English explanation referencing their specific systems, sector, and process — e.g. 'Given your use of [System] and [System] across a [sector] organisation of [size], [Platform] offers native connectors for both...'",
  "platforms": [
    {
      "id": "make",
      "name": "Make",
      "tagline": "Visual automation for complex workflows",
      "fit": "excellent|good|fair|poor",
      "fitReason": "1-2 sentences specific to this client's systems and situation",
      "bestFor": "brief phrase",
      "difficulty": "beginner|intermediate|advanced",
      "estimatedSetupTime": "e.g. 2-4 hours",
      "keyStrengths": ["strength referencing this client", "strength referencing this client", "general strength"],
      "limitations": ["limitation relevant to this client"]
    },
    {
      "id": "zapier",
      "name": "Zapier",
      "tagline": "Simple automation for everyday apps",
      "fit": "excellent|good|fair|poor",
      "fitReason": "1-2 sentences specific to this client",
      "bestFor": "brief phrase",
      "difficulty": "beginner|intermediate|advanced",
      "estimatedSetupTime": "e.g. 1-2 hours",
      "keyStrengths": ["strength1", "strength2", "strength3"],
      "limitations": ["limitation1"]
    },
    {
      "id": "n8n",
      "name": "n8n",
      "tagline": "Open-source automation with full control",
      "fit": "excellent|good|fair|poor",
      "fitReason": "1-2 sentences specific to this client",
      "bestFor": "brief phrase",
      "difficulty": "beginner|intermediate|advanced",
      "estimatedSetupTime": "e.g. 4-8 hours",
      "keyStrengths": ["strength1", "strength2", "strength3"],
      "limitations": ["limitation1"]
    },
    {
      "id": "powerautomate",
      "name": "Power Automate",
      "tagline": "Best for Microsoft 365 environments",
      "fit": "excellent|good|fair|poor",
      "fitReason": "1-2 sentences specific to this client",
      "bestFor": "brief phrase",
      "difficulty": "beginner|intermediate|advanced",
      "estimatedSetupTime": "e.g. 2-3 hours",
      "keyStrengths": ["strength1", "strength2", "strength3"],
      "limitations": ["limitation1"]
    },
    {
      "id": "workato",
      "name": "Workato",
      "tagline": "Enterprise-grade integration platform",
      "fit": "excellent|good|fair|poor",
      "fitReason": "1-2 sentences specific to this client",
      "bestFor": "brief phrase",
      "difficulty": "beginner|intermediate|advanced",
      "estimatedSetupTime": "e.g. 3-6 hours",
      "keyStrengths": ["strength1", "strength2", "strength3"],
      "limitations": ["limitation1"]
    }
  ]
}

Include ALL 5 platforms in the array. The "topPick" must be one of: make, zapier, n8n, powerautomate, workato.`;

  try {
    const raw = await generateText(systemPrompt, userPrompt);
    const result = extractJsonObject(raw);
    if (!result) { res.status(500).json({ error: "Could not parse recommendation" }); return; }
    res.json(JSON.parse(result));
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

  const rawSteps = await db.select().from(processStepsTable)
    .where(eq(processStepsTable.engagementId, engId))
    .orderBy(asc(processStepsTable.sortOrder));
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const rawCtx = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)).limit(1);
  const rawAnalysis = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)).limit(1);

  const tobeSteps = decryptMany(rawSteps.filter(s => s.layer === "tobe"), STEP_FIELDS as any);
  const asisSteps = decryptMany(rawSteps.filter(s => s.layer === "asis"), STEP_FIELDS as any);
  const recommendations = decryptMany(rawRecs, REC_FIELDS as any);
  const ctx = rawCtx[0] ? decryptFields(rawCtx[0], CTX_FIELDS as any) : null;
  const analysis = rawAnalysis[0] ? decryptFields(rawAnalysis[0], ANALYSIS_FIELDS as any) : null;

  const systemsFromCtx = ctx?.systemsInUse
    ? String(ctx.systemsInUse).split(/,|;|\n/).map((s: string) => s.trim()).filter(Boolean)
    : [];
  const systemsFromSteps = [...new Set([
    ...asisSteps.map((s: any) => s.systemTool).filter(Boolean),
    ...tobeSteps.map((s: any) => s.systemTool).filter(Boolean),
  ])];
  const systems = [...new Set([...systemsFromSteps, ...systemsFromCtx])];

  const stepsToUse = tobeSteps.length > 0 ? tobeSteps : asisSteps;
  const contextBlock = buildContext(engagement, ctx, systems, asisSteps, tobeSteps, recommendations, analysis);

  const pName = platformName ?? platform;

  const systemPrompt = `You are an expert ${pName} automation consultant creating practical, client-ready automation blueprints. Your blueprints are written for non-technical business users who know their process but need clear guidance to implement it. You always return valid JSON only — no markdown, no code fences, no commentary outside the JSON.`;

  const userPrompt = `Create a comprehensive, production-ready ${pName} automation blueprint for the following process improvement engagement. The client is non-technical — write all instructions in plain business English.

${contextBlock}

BLUEPRINT REQUIREMENTS:
- Create a blueprint that automates the most impactful steps in this specific process
- Every module must connect to a REAL system from their stack (or a logical integration)
- All setup steps must be specific to ${pName} — use real feature names, menu paths, and settings
- The checklist must be comprehensive so they can safely go live
- Pitfalls must be specific to this client's systems and sector, not generic

Return ONLY this valid JSON object (no markdown, no code fences):
{
  "workflowName": "Short descriptive name for this automation (e.g. 'Invoice Approval to ERP Sync')",
  "description": "2-3 sentence plain English description: what problem this solves, what it automates, and what the outcome is",
  "trigger": {
    "type": "webhook|schedule|email|form|database|manual|app-event",
    "description": "Plain English: what event or condition starts this automation running",
    "platformSpecific": "Exactly how to configure this trigger in ${pName} — specific menu, setting, or field name"
  },
  "modules": [
    {
      "step": 1,
      "name": "Module name (action being taken)",
      "app": "Name of the system or app this connects to",
      "action": "Specific action: e.g. 'Watch for new rows', 'Create record', 'Send notification'",
      "description": "Plain English: what this module does and why it matters in this process",
      "platformSpecific": "Specific ${pName} configuration: module name, key fields to map, or settings to configure",
      "dataMapping": "Key data that flows in or out of this module (field names or data types)"
    }
  ],
  "estimatedModules": 7,
  "complexity": "simple|moderate|complex",
  "estimatedSetupTime": "realistic time estimate e.g. '3-5 hours'",
  "prerequisiteAccess": [
    "Access or account needed before starting (be specific, e.g. 'Admin access to Salesforce to create a Connected App')",
    "Access or account needed (list at least 3-5 items)"
  ],
  "setupGuide": [
    {
      "step": 1,
      "title": "Short action-oriented step title",
      "instruction": "Detailed plain-English instruction — where to click, what to enter, what the result should look like. Be specific to ${pName}.",
      "tip": "Optional: a helpful tip, warning, or common mistake to avoid at this step"
    }
  ],
  "testingChecklist": [
    "Specific test to run before going live (at least 8 items)",
    "Another specific test..."
  ],
  "commonPitfalls": [
    "Specific pitfall relevant to this client's systems or sector, with advice on how to avoid it (at least 5 items)",
    "Another pitfall..."
  ]
}

QUANTITY REQUIREMENTS (these are MINIMUM counts — do not produce fewer):
- modules array: minimum 6 items, ideally 7-10 based on the number of process steps
- setupGuide array: minimum 8 items covering the full setup from account creation to testing
- testingChecklist array: minimum 8 items
- commonPitfalls array: minimum 5 items
- prerequisiteAccess array: minimum 4 items

The blueprint must cover ALL the key process steps listed above. Do not truncate or skip steps.`;

  try {
    const raw = await generateText(systemPrompt, userPrompt, 12000);
    const result = extractJsonObject(raw);
    if (!result) { res.status(500).json({ error: "Could not parse blueprint" }); return; }
    res.json(JSON.parse(result));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
