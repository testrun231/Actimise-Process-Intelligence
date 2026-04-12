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
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { generateText, extractJsonObject } from "../lib/ai";
import { decryptMany, decryptFields } from "../lib/crypto";
import { rateLimit } from "express-rate-limit";

const router = Router();

router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: "Too many requests. Please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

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
  const engId = parseInt(req.params.engId as string, 10);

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
    engagement: { id: engagement.id, title: engagement.title, organisationId: engagement.organisationId },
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
  const engId = parseInt(req.params.engId as string, 10);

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
  const engId = parseInt(req.params.engId as string, 10);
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

  // Build platform-specific import JSON instructions
  const importJsonInstructions: Record<string, string> = {
    make: `"platformImportJson": Generate a valid Make.com scenario blueprint JSON that the client can import directly via Scenarios → ⋮ → Import Blueprint.

CRITICAL — MODULE RESTRICTIONS:
Make.com validates module identifiers AND version numbers on import. To guarantee a working import, you MUST use ONLY these confirmed modules with their exact version numbers:

ALLOWED MODULES — ONLY THESE TWO ARE CONFIRMED TO IMPORT WITHOUT ERRORS:
1. "gateway:CustomWebHook"  version 1  — the trigger. Always use this as the first and only trigger module.
2. "http:ActionSendData"    version 3  — use for EVERY step after the trigger (API calls, variable logic, delays — everything).

DO NOT USE ANY OTHER MODULE IDENTIFIERS. The following all cause "Module Not Found" on import and are BANNED:
- tools:SetVariable, tools:GetVariable, flow:Router, builtin:BasicSleep — DO NOT USE
- zohocrm:*, gmail:*, slack:*, googledrive:*, docusign:*, salesforce:*, hubspot:*, or any app-specific connector — DO NOT USE
Every step after the webhook trigger MUST be "http:ActionSendData" version 3. Use the body/url fields to pass data between steps using {{N.body.field}} references.

HTTP MODULE PATTERNS — use these real REST API endpoints in the mapper "url" field:
- Zoho CRM create record:  "https://www.zohoapis.eu/crm/v3/Leads"  (POST)
- Zoho CRM update record:  "https://www.zohoapis.eu/crm/v3/Leads/{{moduleId}}"  (PUT)
- Zoho CRM search:        "https://www.zohoapis.eu/crm/v3/Leads/search?criteria=..."  (GET)
- Slack post message:     "https://slack.com/api/chat.postMessage"  (POST, body: {"channel":"#channel","text":"..."})
- Gmail send:             "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"  (POST)
- Google Drive folder:    "https://www.googleapis.com/drive/v3/files"  (POST, body: {"name":"...","mimeType":"application/vnd.google-apps.folder"})
- DocuSign envelope:      "https://{{accountId}}.docusign.net/restapi/v2.1/accounts/{{accountId}}/envelopes"  (POST)
- Salesforce create:      "https://{{instance}}.salesforce.com/services/data/v57.0/sobjects/Lead/"  (POST)
- HubSpot create contact: "https://api.hubapi.com/crm/v3/objects/contacts"  (POST)
- Xero invoice:           "https://api.xero.com/api.xro/2.0/Invoices"  (POST)
- QuickBooks invoice:     "https://quickbooks.api.intuit.com/v3/company/{{realmId}}/invoice"  (POST)
- Generic webhook/HTTP:   use the actual API endpoint URL for the service

JSON SCHEMA — use this exact structure. Do not add extra top-level keys:
{
  "name": "<workflowName>",
  "flow": [
    {
      "id": 1,
      "module": "gateway:CustomWebHook",
      "version": 1,
      "label": "<App Name> — <trigger description e.g. 'Zoho CRM — New record received'>",
      "parameters": { "hook": 0, "maxResults": 1 },
      "mapper": {},
      "metadata": { "designer": { "x": 0, "y": 0 }, "restore": { "parameters": { "hook": { "label": "Scenario Webhook" } } } }
    },
    {
      "id": 2,
      "module": "http:ActionSendData",
      "version": 3,
      "label": "<Descriptive action name e.g. 'Zoho CRM — Get record' or 'Slack — Post notification'>",
      "parameters": { "handleErrors": false, "useNewZLibDecompression": true },
      "mapper": {
        "url": "<real API endpoint URL for this action>",
        "method": "POST",
        "headers": [{ "name": "Authorization", "value": "Bearer <token>" }, { "name": "Content-Type", "value": "application/json" }],
        "bodyType": "raw",
        "contentType": "application/json",
        "body": "{\"field\": \"{{1.body.field}}\"}"
      },
      "metadata": { "designer": { "x": 300, "y": 0 }, "restore": {} }
    }
  ],
  "metadata": { "instant": true, "version": 1, "scenario": { "roundtrips": 1, "maxErrors": 3, "autoCommit": true, "autoCommitTriggerLast": true, "sequential": false, "confidential": false, "dataloss": false, "dlq": false, "freshVariables": false }, "designer": { "orphans": [] }, "zone": "eu1.make.com" }
}

CRITICAL LABELLING RULE: Every module MUST have a descriptive "label" field at the top level of the module object (same level as "module" and "version"). Labels must clearly name the app and action being performed (e.g. "Zoho CRM — Watch new leads", "Google Drive — Create client folder", "DocuSign — Send engagement letter", "Slack — Notify team"). These labels appear on the Make.com canvas so the scenario is immediately understandable.
POSITIONING: Space each module 300px apart on x-axis (x: 0, 300, 600, 900...). Set y: 0 for all.
DATA REFERENCES: Reference output of module N using {{N.body.fieldName}} syntax for HTTP response bodies (e.g. {{2.body.id}} for the id field from module 2's response).
NOTE for setup instructions: In platformSpecific fields for each module, explain which API token/credential to paste into the Authorization header for that specific service (Zoho OAuth token, Slack Bot token xoxb-..., DocuSign access token, etc.).`,
    n8n: `"platformImportJson": Generate a valid n8n workflow JSON. n8n is open source — use NATIVE app nodes where they exist (branded icons, built-in credential forms). Fall back to httpRequest ONLY for apps with no native node.

TRIGGER (always use this):
"n8n-nodes-base.webhook" typeVersion 1 — parameters: { "httpMethod": "POST", "path": "<unique-kebab-slug>", "responseMode": "onReceived" }

NATIVE APP NODES — use these exact types/versions for the listed apps:
Slack post message:         "n8n-nodes-base.slack"            typeVersion 2  — { "resource": "message", "operation": "post", "select": "channel", "channelId": { "__rl": true, "value": "CHANNEL_ID", "mode": "id" }, "text": "<message>" }
Gmail send email:           "n8n-nodes-base.gmail"            typeVersion 2  — { "operation": "send", "sendTo": "<email>", "subject": "<subject>", "message": "<body>", "options": {} }
Google Sheets append row:   "n8n-nodes-base.googleSheets"    typeVersion 4  — { "operation": "appendOrUpdate", "documentId": { "__rl": true, "value": "SHEET_ID", "mode": "id" }, "sheetName": { "__rl": true, "value": "Sheet1", "mode": "name" }, "columns": { "mappingMode": "autoMapInputData" }, "options": {} }
Google Drive create folder: "n8n-nodes-base.googleDrive"     typeVersion 3  — { "resource": "folder", "operation": "create", "name": "<folder name>", "folderId": { "__rl": true, "value": "root", "mode": "id" }, "options": {} }
HubSpot create contact:     "n8n-nodes-base.hubspot"          typeVersion 2  — { "resource": "contact", "operation": "create", "additionalFields": {} }
Salesforce create record:   "n8n-nodes-base.salesforce"       typeVersion 1  — { "resource": "lead", "operation": "create" }
MS Teams post message:      "n8n-nodes-base.microsoftTeams"   typeVersion 2  — { "resource": "channel", "operation": "post", "teamId": { "__rl": true, "value": "TEAM_ID", "mode": "id" }, "channelId": { "__rl": true, "value": "CHANNEL_ID", "mode": "id" }, "message": "<message>" }
MS Outlook send email:      "n8n-nodes-base.microsoftOutlook" typeVersion 2  — { "resource": "message", "operation": "send", "sendTo": "<email>", "subject": "<subject>", "bodyContent": "<body>" }
Airtable create record:     "n8n-nodes-base.airtable"         typeVersion 2  — { "resource": "record", "operation": "create", "base": { "__rl": true, "value": "BASE_ID", "mode": "id" }, "table": { "__rl": true, "value": "TABLE_NAME", "mode": "name" }, "fieldsUi": { "fieldValues": [] } }

UTILITY NODES:
Set fields:      "n8n-nodes-base.set"  typeVersion 3 — { "mode": "manual", "fields": { "values": [{ "name": "<field>", "value": "<value or ={{ $json.field }}>" }] } }
IF condition:    "n8n-nodes-base.if"   typeVersion 2 — { "conditions": { "conditions": [{ "leftValue": "={{ $json.field }}", "rightValue": "value", "operator": { "type": "string", "operation": "equals" } }], "combinator": "and" }, "options": {} }
JavaScript code: "n8n-nodes-base.code" typeVersion 2 — { "jsCode": "return items;", "mode": "runOnceForAllItems" }

USE httpRequest (typeVersion 4) ONLY for apps with no native node: Zoho CRM, DocuSign, Xero, QuickBooks, SharePoint, ComplyCube, custom APIs.
httpRequest params: { "method": "POST", "url": "<real REST API endpoint>", "sendHeaders": true, "headerParameters": { "parameters": [{ "name": "Authorization", "value": "Bearer <token>" }, { "name": "Content-Type", "value": "application/json" }] }, "sendBody": true, "bodyParameters": { "parameters": [{ "name": "<field>", "value": "<value>" }] } }

RULES: Every node must have id (UUID v4), name (descriptive), type, typeVersion, position [x,y]. Do NOT include a credentials field — users add them after import. Webhook at [250,300], space other nodes 250px apart on x-axis, all at y=300 unless branching (branch down at y+300).
{ "name": "<workflowName>", "nodes": [{ "parameters": {}, "id": "<uuidv4>", "name": "<Descriptive Node Name>", "type": "n8n-nodes-base.<type>", "typeVersion": <n>, "position": [x, y] }], "connections": { "<NodeName>": { "main": [[{ "node": "<NextNodeName>", "type": "main", "index": 0 }]] } }, "pinData": {}, "active": false, "settings": { "executionOrder": "v1" }, "versionId": "<uuidv4>", "meta": { "templateCredsSetupCompleted": false } }`,

    powerautomate: `"platformImportJson": Generate a Power Automate flow JSON. Use the "When an HTTP request is received" trigger (always reliable) with documented Microsoft connector actions.
TRIGGER: type "Request", kind "Http" — always works without a connector.
CONFIRMED ACTION CONNECTORS (connectionName : operationId : key parameters):
Office 365 email:    "shared_office365"         : "SendEmailV2"              : { "emailMessage/To": "<email>", "emailMessage/Subject": "<subject>", "emailMessage/Body": "<body>" }
Teams message:       "shared_teams"             : "PostMessageToConversation" : { "poster": "Flow bot", "location": "Channel", "body/content": "<message>", "groupId": "<team id>", "channelId": "<channel id>" }
SharePoint create:   "shared_sharepointonline"  : "PostItem"                 : { "dataset": "<site url>", "table": "<list name>", "item": { "<field>": "<value>" } }
SharePoint get:      "shared_sharepointonline"  : "GetItem"                  : { "dataset": "<site url>", "table": "<list name>", "id": "<item id>" }
Salesforce create:   "shared_salesforce"        : "PostItem_V2"              : { "entityName": "Lead", "item": { "<field>": "<value>" } }
HubSpot contact:     "shared_hubspot"           : "CreateContact"            : { "properties": [{ "property": "<name>", "value": "<value>" }] }
DocuSign envelope:   "shared_docusign"          : "CreateAndSendEnvelope"    : { "accountId": "<account id>", "envelopeDefinition": { "emailSubject": "<subject>", "status": "sent" } }
Slack message:       "shared_slack"             : "PostMessage"              : { "channel": "<channel>", "text": "<message>" }
Excel add row:       "shared_excelonlinebusiness": "AddARow"                 : { "source": "me", "drive": "<drive>", "file": "<file id>", "table": "<table name>", "item": { "<field>": "<value>" } }
HTTP (for Zoho CRM, Xero, QuickBooks, and any unlisted app): use type "Http" with { "method": "POST", "uri": "<API endpoint>", "headers": { "Authorization": "Bearer <token>", "Content-Type": "application/json" }, "body": "<json string>" }
SCHEMA: { "definition": { "$schema": "https://schema.management.azure.com/schemas/2016-06-01/Microsoft.Logic.json", "contentVersion": "1.0.0.0", "triggers": { "manual": { "type": "Request", "kind": "Http", "inputs": { "schema": {} } } }, "actions": { "<ActionName>": { "type": "ApiConnection", "inputs": { "host": { "connectionName": "<shared_xxx>", "operationId": "<operationId>", "apiId": "/providers/Microsoft.PowerApps/apis/<shared_xxx>" }, "parameters": {}, "authentication": "@parameters('$authentication')" }, "runAfter": {} } } }, "connectionReferences": { "<shared_xxx>": { "runtimeSource": "embedded", "connection": { "connectionReferenceLogicalName": "<shared_xxx>" }, "api": { "name": "<shared_xxx>" } } }, "parameters": { "$authentication": { "defaultValue": {}, "type": "SecureObject" }, "$connections": { "defaultValue": {}, "type": "Object" } } }`,

    workato: `"platformImportJson": Generate a Workato recipe JSON. Use confirmed Workato app and action slugs.
CONFIRMED APP SLUGS: "zoho_crm" | "slack" | "google_drive" | "google_sheets" | "gmail" | "docusign" | "salesforce" | "hubspot" | "microsoft_teams" | "outlook_365" | "sharepoint" | "xero" | "quickbooks" | "airtable" | "pipedrive" | "zendesk" | "servicenow"
COMMON TRIGGER SLUGS: "new_record" | "updated_record" | "new_lead" | "new_contact" | "new_opportunity" | "webhook" | "new_email" | "scheduled"
COMMON ACTION SLUGS: "create_record" | "update_record" | "search_records" | "create_contact" | "update_contact" | "send_message" | "send_email" | "create_folder" | "upload_file" | "send_envelope" | "create_invoice"
DATA REFERENCES: Use {{ trigger.<field> }} or {{ step_N.<field> }} syntax.
{ "name": "<recipeName>", "description": "<description>", "trigger": { "app": "<app_slug>", "trigger": "<trigger_slug>", "input": { "<field>": "<value>" } }, "steps": [{ "step": 1, "app": "<app_slug>", "action": "<action_slug>", "name": "<Descriptive step name>", "input": { "<field>": "<value or {{ trigger.field_name }}>" } }] }`,

    zapier: `"platformImportJson": { "note": "Zapier does not support direct JSON import — each Zap must be built manually step by step in the Zapier UI. This file is a structured build guide.", "zapTemplate": { "name": "<workflowName>", "trigger": { "app": "<App Name>", "event": "<Trigger Event>", "setup": "<Exact steps and field mappings to configure the trigger>" }, "actions": [{ "step": 1, "app": "<App Name>", "event": "<Action Event>", "name": "<Descriptive action name>", "setup": "<Exact steps to configure this action>", "fieldMappings": [{ "field": "<Zapier field label>", "value": "<what to map here - from trigger or previous step>" }] }] }, "buildInstructions": "Follow each action step in order. Click Test after each step before continuing." }`,
  };

  const importJsonInstruction = importJsonInstructions[platform] ?? importJsonInstructions["zapier"];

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
- platformImportJson MUST be a real, valid, importable JSON for ${pName} — not placeholder text

Return ONLY this valid JSON object (no markdown, no code fences):
{
  "workflowName": "Short descriptive name for this automation (e.g. 'New Lead → CRM → Notify Team')",
  "description": "2-3 sentence plain English description: what problem this solves, what it automates, and what the outcome is for this specific client",
  "trigger": {
    "type": "webhook|schedule|email|form|database|manual|app-event",
    "description": "Plain English: what event starts this automation. Name the exact system and action (e.g. 'When a new row is added to the Zoho CRM Leads module')",
    "platformSpecific": "Numbered steps to configure this trigger in ${pName}. Write as: 1. Open ${pName} → 2. Click **Scenarios** → 3. Search for **Zoho CRM** → 4. Select **Watch Records**. Use **bold** for UI elements."
  },
  "modules": [
    {
      "step": 1,
      "name": "Module name (the action being taken)",
      "app": "Exact app name as it appears in ${pName}",
      "action": "Exact action name: e.g. 'Watch Records', 'Create Record', 'Send Email'",
      "description": "Plain English: what this module does in the context of this client's process",
      "platformSpecific": "Exact ${pName} configuration — which module to search for, which action to pick, key fields to fill in. Use **bold** for UI element names.",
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
        "1. Go to ${pName === "Make" ? "make.com" : pName.toLowerCase().replace(/\\s/g, "") + ".com"} and sign in with your work email",
        "2. Click the blue **Create a new scenario** button in the top-right corner",
        "3. You will see a blank canvas — click the large **+** circle in the centre",
        "4. Continue with at least 4 numbered sub-steps — include what the user clicks, types, selects, and what they see after each action"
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
  ],
  ${importJsonInstruction}
}

QUANTITY REQUIREMENTS (MINIMUM counts — do not produce fewer):
- modules array: minimum 6 items, ideally 7-10
- setupGuide array: minimum 8 items — cover sign-up, connections, trigger, each module, testing, and going live
- Each setupGuide item MUST have a "substeps" array with minimum 4 numbered sub-steps written as exact UI actions
- testingChecklist array: minimum 8 items
- commonPitfalls array: minimum 5 items
- prerequisiteAccess array: minimum 4 items

CRITICAL FORMATTING:
- substeps must be numbered action-by-action instructions like a recipe. Include what the user clicks, types, selects, and what they see on screen
- Use **bold** (double asterisks) around UI element names in all text fields (trigger.platformSpecific, substeps, module.platformSpecific, tips)
- platformImportJson MUST be a structurally valid, importable JSON object for ${pName} — include real app/module identifiers from their tech stack`;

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
  const engId = parseInt(req.params.engId as string, 10);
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
router.get("/shared-blueprint/:token", publicLimiter, async (req, res): Promise<void> => {
  const token = req.params.token as string;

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
