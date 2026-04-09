import { Router } from "express";
import { eq, asc, gt } from "drizzle-orm";
import {
  db,
  engagementsTable,
  processStepsTable,
  recommendationsTable,
  clientContextTable,
  analysisResultsTable,
  sharedBlueprintsTable,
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

  const userPrompt = `Create a comprehensive, production-ready ${pName} automation blueprint for the following process improvement engagement. The client is non-technical — every instruction must be written as if guiding a complete beginner through the exact steps on screen.

${contextBlock}

BLUEPRINT REQUIREMENTS:
- Create a blueprint that automates the most impactful steps in this specific process
- Every module must connect to a REAL system from their stack (or a logical integration)
- All setup steps must be hyper-specific to ${pName}: use exact menu names, button labels, and UI paths
- Sub-steps must be numbered and written as "Click X → type Y → you'll see Z"
- The checklist must be comprehensive so they can safely go live
- Pitfalls must be specific to this client's systems and sector

Return ONLY this valid JSON object (no markdown, no code fences):
{
  "workflowName": "Short descriptive name for this automation (e.g. 'New Lead → CRM → Notify Team')",
  "description": "2-3 sentence plain English description: what problem this solves, what it automates, and what the outcome is for this specific client",
  "trigger": {
    "type": "webhook|schedule|email|form|database|manual|app-event",
    "description": "Plain English: what event starts this automation. Name the exact system and action (e.g. 'When a new row is added to the Zoho CRM Leads module')",
    "platformSpecific": "Exact steps to configure this trigger in ${pName} — e.g. '1. In ${pName}, click + → 2. Search for Zoho CRM → 3. Select Watch Records → 4. Choose Leads module'"
  },
  "modules": [
    {
      "step": 1,
      "name": "Module name (the action being taken)",
      "app": "Exact app name as it appears in ${pName}",
      "action": "Exact action name: e.g. 'Watch Records', 'Create Record', 'Send Email'",
      "description": "Plain English: what this module does in the context of this client's process",
      "platformSpecific": "Exact ${pName} configuration — which module to search for, which action to pick, key fields to fill in",
      "dataMapping": "What data flows in/out: e.g. 'Maps Lead Name → Contact Name, Lead Email → Email field'"
    }
  ],
  "estimatedModules": 7,
  "complexity": "simple|moderate|complex",
  "estimatedSetupTime": "realistic time estimate e.g. '3-5 hours'",
  "prerequisiteAccess": [
    "Specific access needed before starting — include account type, permission level, and who to ask (e.g. 'Admin access to Zoho CRM — ask your CRM admin to grant you Administrator role')",
    "Another prerequisite — be specific and actionable (list at least 4 items)"
  ],
  "setupGuide": [
    {
      "step": 1,
      "title": "Short action-oriented title (e.g. 'Sign in to ${pName} and create a new scenario')",
      "instruction": "1-2 sentence intro explaining what this step achieves and why it matters.",
      "substeps": [
        "Numbered sub-step written as an exact UI action: e.g. '1. Go to ${pName === "Make" ? "make.com" : pName.toLowerCase() + ".com"} and sign in with your work email'",
        "'2. Click the blue **Create a new scenario** button in the top-right corner'",
        "'3. You will see a blank canvas — click the large **+** circle in the centre'",
        "Continue for all sub-steps in this section — include what the user should see after each action"
      ],
      "tip": "Optional: a pro tip, warning about a common mistake, or a shortcut specific to ${pName}"
    }
  ],
  "testingChecklist": [
    "Specific test to run before going live — include what to check and what the expected result is (at least 8 items)",
    "Another specific test..."
  ],
  "commonPitfalls": [
    "Specific pitfall relevant to this client's systems/sector — explain WHY it happens and HOW to avoid it (at least 5 items)",
    "Another pitfall..."
  ]
}

QUANTITY REQUIREMENTS (MINIMUM counts — do not produce fewer):
- modules array: minimum 6 items, ideally 7-10
- setupGuide array: minimum 8 items — cover sign-up, connections, trigger, each module, testing, and going live
- Each setupGuide item MUST have a "substeps" array with minimum 4 numbered sub-steps written as exact UI actions
- testingChecklist array: minimum 8 items
- commonPitfalls array: minimum 5 items
- prerequisiteAccess array: minimum 4 items

CRITICAL: substeps must be written as numbered, action-by-action instructions like a recipe. Include what the user clicks, types, selects, and what they should see on screen. Be prescriptive and specific.`;

  try {
    const raw = await generateText(systemPrompt, userPrompt, 12000);
    const result = extractJsonObject(raw);
    if (!result) { res.status(500).json({ error: "Could not parse blueprint" }); return; }
    res.json(JSON.parse(result));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /automate/:engId/share — store a blueprint and return a public share token
router.post("/automate/:engId/share", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId, 10);
  const { blueprint, platformId, platformName, engagementTitle } = req.body;

  if (!blueprint) { res.status(400).json({ error: "blueprint is required" }); return; }

  const [row] = await db.insert(sharedBlueprintsTable).values({
    blueprintJson: JSON.stringify(blueprint),
    platformId: platformId ?? null,
    platformName: platformName ?? null,
    workflowName: blueprint.workflowName ?? null,
    engagementTitle: engagementTitle ?? null,
    // Links expire after 90 days
    expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  }).returning();

  res.status(201).json({ token: row.id, shareUrl: `/blueprint/${row.id}` });
});

// GET /shared-blueprint/:token — public endpoint (no auth) to fetch a shared blueprint
router.get("/shared-blueprint/:token", async (req, res): Promise<void> => {
  const token = req.params.token;

  const [row] = await db.select().from(sharedBlueprintsTable)
    .where(eq(sharedBlueprintsTable.id, token))
    .limit(1);

  if (!row) { res.status(404).json({ error: "Blueprint not found or link has expired" }); return; }

  // Check expiry
  if (row.expiresAt && new Date() > row.expiresAt) {
    res.status(410).json({ error: "This share link has expired" }); return;
  }

  res.json({
    id: row.id,
    platformId: row.platformId,
    platformName: row.platformName,
    workflowName: row.workflowName,
    engagementTitle: row.engagementTitle,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    blueprint: JSON.parse(row.blueprintJson),
  });
});

export default router;
