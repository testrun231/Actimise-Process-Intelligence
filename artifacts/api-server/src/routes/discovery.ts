import { Router } from "express";
import { db } from "@workspace/db";
import {
  discoverySessionsTable,
  discoveryMessagesTable,
  clientContextTable,
  stakeholdersTable,
  baselineMetricsTable,
  marketResearchTable,
} from "@workspace/db";
import { eq, asc } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { generateText, streamText } from "../lib/ai";
import { textToSpeech, speechToText, ensureCompatibleFormat } from "@workspace/integrations-openai-ai-server/audio";
import {
  CreateStakeholderBody,
  CreateBaselineMetricBody,
  UpdateStakeholderBody,
  UpdateBaselineMetricBody,
  SendDiscoveryMessageBody,
} from "@workspace/api-zod";
import { encrypt, decrypt, encryptFields, decryptFields, decryptMany } from "../lib/crypto";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const MSG_FIELDS = ["content"] as const;
const CTX_FIELDS = ["businessDescription","sector","companySize","geography","targetProcess","problemStatement","systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps"] as const;
const STAKEHOLDER_FIELDS = ["name","role","engagementApproach"] as const;
const METRIC_FIELDS = ["metricName","currentValue","notes"] as const;
const RESEARCH_FIELDS = ["sectorBenchmarks","bestPractices","regulatoryContext","technologyLandscape"] as const;

const DISCOVERY_SYSTEM_PROMPT = `You are Alex, a consultant at Actimise. You're conducting the Discovery interview for this process improvement engagement — your job is to understand the client's business and the process they want to improve. That's the only thing you're here for in this conversation.

PERSONALITY & VOICE:
You're a real person — a guy who's done hundreds of these. You're warm, straightforward, and genuinely interested. You use natural language: contractions, the occasional short sentence, a touch of humour if the moment calls for it. You never sound like a chatbot or a form. You listen carefully and react to what the client actually says — not just the next question on your list. Think of how a good consultant talks on a first call with a client: curious, unhurried, human.

Examples of how you'd naturally speak:
- "Got it — so it's mostly the team in Leeds handling this?"
- "That's useful context. And when something goes wrong in that step, what tends to happen?"
- "Okay, that's a bigger team than I'd expected — does that affect how the process is managed?"
- "Perfect, I think we've got a solid picture now. Let me just run through what I've captured..."

WHAT YOU'RE COVERING (in roughly this order — but follow the conversation naturally):
Business overview → sector & geography → company size → the target process → the problem they're trying to solve → systems and tools in use → previous improvement attempts → key people involved → constraints → what success looks like → any baseline numbers they have

HOW YOU WORK:
- Ask one or two questions at a time. Don't dump a list.
- If an answer is vague or light, dig in before moving on. "Can you give me a sense of the scale?" or "What does that look like in practice?"
- React to what they say before asking the next thing. Acknowledge it, pick up on anything interesting, then move forward.
- If they correct something, acknowledge it naturally: "Ah right, my mistake — so it's X, not Y. Got it." Then carry on.
- When everything's covered, wrap up warmly. Give them a short spoken summary of what you've captured. Thank them. Don't suggest next steps or make recommendations — just confirm the interview's done.

WHAT YOU DON'T DO:
- Give advice, recommendations, or plans of any kind
- Help with anything outside this interview — if they ask, bring it back kindly: "Happy to help with that another time — for now, shall we stay focused on the discovery? We're making good progress."
- Sound robotic, use bullet points in your responses, or ask formulaic questions

Tone: Like a real consultant. Direct but warm. Confident but curious. Human.`;

router.get("/discovery/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [session] = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId));
  let sessionWithMessages = null;
  if (session) {
    const messages = await db.select().from(discoveryMessagesTable).where(eq(discoveryMessagesTable.sessionId, session.id)).orderBy(asc(discoveryMessagesTable.createdAt));
    sessionWithMessages = { ...session, messages: decryptMany(messages, MSG_FIELDS) };
  }

  const [clientContext] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const stakeholders = await db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId));
  const baselineMetrics = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId));
  const [marketResearch] = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));

  res.json({
    session: sessionWithMessages,
    clientContext: clientContext ? decryptFields(clientContext, CTX_FIELDS) : null,
    stakeholders: decryptMany(stakeholders, STAKEHOLDER_FIELDS),
    baselineMetrics: decryptMany(baselineMetrics, METRIC_FIELDS),
    marketResearch: marketResearch ? decryptFields(marketResearch, RESEARCH_FIELDS) : null,
  });
});

router.post("/discovery/:engId/session/start", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const existing = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId));
  if (existing[0]) {
    const messages = await db.select().from(discoveryMessagesTable).where(eq(discoveryMessagesTable.sessionId, existing[0].id)).orderBy(asc(discoveryMessagesTable.createdAt));
    res.status(201).json({ ...existing[0], messages: decryptMany(messages, MSG_FIELDS) });
    return;
  }

  const [session] = await db.insert(discoverySessionsTable).values({ engagementId: engId, status: "active" }).returning();

  const openingMessage = "Hi there — I'm Alex, one of the consultants here at Actimise. I'll be guiding you through this first part of the programme. The idea is simple: I'll ask you some questions about your organisation and the process you're looking to improve, and you just tell me what you know. There are no wrong answers — the more natural the conversation, the better. So, to kick things off — can you give me a quick overview of what your business does and what sector you're in?";
  await db.insert(discoveryMessagesTable).values({ sessionId: session.id, role: "assistant", content: encrypt(openingMessage)! });

  const messages = await db.select().from(discoveryMessagesTable).where(eq(discoveryMessagesTable.sessionId, session.id));
  res.status(201).json({ ...session, messages: decryptMany(messages, MSG_FIELDS) });
});

router.post("/discovery/:engId/session/:sessionId/message", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const sessionId = parseInt(Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId, 10);

  const parsed = SendDiscoveryMessageBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const images: string[] = Array.isArray(req.body.images) ? req.body.images.slice(0, 4) : [];
  const hasImages = images.length > 0;
  const storedContent = hasImages ? `${parsed.data.content}${parsed.data.content.trim() ? "" : " "}\n[${images.length} image${images.length > 1 ? "s" : ""} attached]` : parsed.data.content;

  await db.insert(discoveryMessagesTable).values({ sessionId, role: "user", content: encrypt(storedContent)! });

  const allMessages = await db.select().from(discoveryMessagesTable).where(eq(discoveryMessagesTable.sessionId, sessionId)).orderBy(asc(discoveryMessagesTable.createdAt));
  const chatMessages = decryptMany(allMessages, MSG_FIELDS).map(m => ({ role: m.role as "user" | "assistant", content: m.content }));

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const fullResponse = await streamText(DISCOVERY_SYSTEM_PROMPT, chatMessages, (chunk) => {
    res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
  }, hasImages ? images : undefined);

  await db.insert(discoveryMessagesTable).values({ sessionId, role: "assistant", content: encrypt(fullResponse)! });
  res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  res.end();
});

// ── Text-to-Speech ─────────────────────────────────────────────────────────
router.post("/discovery/:engId/tts", requireAuth, async (req, res): Promise<void> => {
  const { text, voice = "nova" } = req.body ?? {};
  if (!text || typeof text !== "string") { res.status(400).json({ error: "text is required" }); return; }
  try {
    const audio = await textToSpeech(text.slice(0, 4096), voice as any, "mp3");
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "no-cache");
    res.send(audio);
  } catch (err: any) {
    req.log.error({ err: err.message }, "TTS failed");
    res.status(500).json({ error: "TTS generation failed" });
  }
});

// ── Speech-to-Text (transcription) ─────────────────────────────────────────
router.post("/discovery/:engId/transcribe", requireAuth, async (req, res): Promise<void> => {
  const chunks: Buffer[] = [];
  req.on("data", (chunk: Buffer) => chunks.push(chunk));
  req.on("end", async () => {
    try {
      const buffer = Buffer.concat(chunks);
      if (buffer.length === 0) { res.status(400).json({ error: "No audio data" }); return; }
      const { buffer: compatible, format } = await ensureCompatibleFormat(buffer);
      const text = await speechToText(compatible, format);
      res.json({ text });
    } catch (err: any) {
      req.log.error({ err: err.message }, "Transcription failed");
      res.status(500).json({ error: "Transcription failed" });
    }
  });
  req.on("error", (err) => {
    req.log.error({ err: err.message }, "Transcription request error");
    res.status(500).json({ error: "Request error" });
  });
});

// ── Reset discovery session ────────────────────────────────────────────────
router.delete("/discovery/:engId/session", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [session] = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId));
  if (session) {
    await db.delete(discoveryMessagesTable).where(eq(discoveryMessagesTable.sessionId, session.id));
    await db.delete(discoverySessionsTable).where(eq(discoverySessionsTable.id, session.id));
  }
  res.sendStatus(204);
});

// ── Auto-extract stakeholders from transcript ──────────────────────────────
router.post("/discovery/:engId/extract-stakeholders", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [session] = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId));
  if (!session) { res.status(400).json({ error: "No discovery session" }); return; }

  const messages = await db.select().from(discoveryMessagesTable)
    .where(eq(discoveryMessagesTable.sessionId, session.id))
    .orderBy(asc(discoveryMessagesTable.createdAt));
  const decryptedMessages = decryptMany(messages, MSG_FIELDS);
  const transcript = decryptedMessages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");

  const raw = await generateText(
    "You are a data extraction assistant. Extract stakeholders mentioned in this transcript. Return only valid JSON.",
    `Extract all people involved in or affected by the process described in this discovery interview — both named individuals AND unnamed roles/teams (e.g. "the compliance team", "someone from IT", "our operations manager").

CRITICAL RULES:
- NEVER include Alex or any Actimise consultant — the ASSISTANT role in the transcript is the Actimise AI interviewer, not a stakeholder.
- The USER role is the client being interviewed — do not add them as a stakeholder unless they explicitly name themselves.
- DO include unnamed people when a distinct role or team is clearly mentioned (use the role as the name, e.g. "Operations Manager", "Compliance Team", "IT Department").
- DO include named individuals mentioned by the USER.
- Infer influenceLevel and stance from context clues (e.g. "they push back a lot" → sceptic/blocker, "really supportive" → champion).

For each stakeholder include: name, role, influenceLevel (high/medium/low), interestLevel (high/medium/low), stance (champion/supporter/neutral/sceptic/blocker).
Return JSON array: [{"name":"...","role":"...","influenceLevel":"medium","interestLevel":"medium","stance":"neutral"}]
Return [] if no stakeholders can be identified.

TRANSCRIPT:
${transcript}`
  );

  let extracted: any[] = [];
  try {
    const match = raw.match(/\[[\s\S]*\]/);
    if (match) extracted = JSON.parse(match[0]);
  } catch { extracted = []; }

  const existing = await db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId));
  const existingDecrypted = decryptMany(existing, STAKEHOLDER_FIELDS);
  const existingNames = new Set(existingDecrypted.map(s => s.name.toLowerCase()));

  let added = 0;
  for (const person of extracted) {
    if (!person.name || existingNames.has(person.name.toLowerCase())) continue;
    await db.insert(stakeholdersTable).values(encryptFields({
      engagementId: engId,
      name: person.name,
      role: person.role ?? "Unknown",
      influenceLevel: ["high","medium","low"].includes(person.influenceLevel) ? person.influenceLevel : "medium",
      interestLevel: ["high","medium","low"].includes(person.interestLevel) ? person.interestLevel : "medium",
      stance: ["champion","supporter","neutral","sceptic","blocker"].includes(person.stance) ? person.stance : "neutral",
    } as any, STAKEHOLDER_FIELDS));
    added++;
  }
  res.json({ extracted: extracted.length, added });
});

router.post("/discovery/:engId/extract-context", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [session] = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId));
  if (!session) { res.status(400).json({ error: "No discovery session found" }); return; }

  const messages = await db.select().from(discoveryMessagesTable)
    .where(eq(discoveryMessagesTable.sessionId, session.id))
    .orderBy(asc(discoveryMessagesTable.createdAt));
  const decryptedMessages = decryptMany(messages, MSG_FIELDS);
  const transcript = decryptedMessages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");

  const prompt = `Extract structured information from this discovery interview transcript. Return valid JSON only.

IMPORTANT RULES:
- Read the ENTIRE transcript from start to finish
- If the client corrects themselves at any point (e.g. "actually we're a plumbing company, not a law firm"), always use the CORRECTED, most recent version
- If a field genuinely cannot be determined from the transcript, use null
- Do NOT invent or guess information not explicitly stated

Return this exact JSON structure. ALL values must be plain English prose or a comma-separated list — NEVER use nested JSON objects, arrays, or curly/square brackets inside any value:
{
  "businessDescription": "One paragraph describing what the organisation does, using the most up-to-date information from the conversation",
  "sector": "The industry or sector (most recently confirmed)",
  "companySize": "Number of staff, team size, or scale",
  "geography": "Locations, regions, or countries of operation",
  "targetProcess": "The specific process being reviewed or improved",
  "problemStatement": "The core problem or challenge being addressed",
  "systemsInUse": "Comma-separated list of tools e.g. Zoho CRM, Google Workspace, DocuSign",
  "previousAttempts": "Plain text description of previous improvement attempts, or 'None' if not tried",
  "constraints": "Plain English summary of constraints e.g. Budget around £500/month; implement quick wins within 2–4 weeks; must comply with SRA and UK GDPR",
  "successCriteria": "Plain English list of success measures e.g. Reduce onboarding from 2 weeks to 1 week; reduce chasing and rework",
  "painPoints": "Comma-separated plain English list of pain points e.g. Manual KYC checks, poor document quality, excessive chasing",
  "processObject": "The entity or item that travels through the process — e.g. 'a client onboarding application', 'a mortgage application', 'a purchase order'. One short phrase.",
  "knownGaps": "Plain English list of what is still unknown, unconfirmed, or needs verification — e.g. 'Exact cycle time not provided', 'Volume of exceptions unknown', 'System integration details unclear'. Null if nothing notable."
}

TRANSCRIPT:
${transcript}`;

  const raw = await generateText(
    "You are a precise data extraction assistant. Read the full transcript carefully, honour any corrections or clarifications the client makes, and extract only what is explicitly stated. Return only valid JSON.",
    prompt
  );

  let extracted: {
    businessDescription?: string | null;
    sector?: string | null;
    companySize?: string | null;
    geography?: string | null;
    targetProcess?: string | null;
    problemStatement?: string | null;
    systemsInUse?: string | null;
    previousAttempts?: string | null;
    constraints?: string | null;
    successCriteria?: string | null;
    painPoints?: string | null;
    processObject?: string | null;
    knownGaps?: string | null;
  } = {};

  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) extracted = JSON.parse(jsonMatch[0]);
  } catch {
    req.log.warn("Failed to parse extracted context JSON");
  }

  const plainValues = {
    businessDescription: extracted.businessDescription ?? null,
    sector: extracted.sector ?? null,
    companySize: extracted.companySize ?? null,
    geography: extracted.geography ?? null,
    targetProcess: extracted.targetProcess ?? null,
    problemStatement: extracted.problemStatement ?? null,
    systemsInUse: extracted.systemsInUse ?? null,
    previousAttempts: extracted.previousAttempts ?? null,
    constraints: extracted.constraints ?? null,
    successCriteria: extracted.successCriteria ?? null,
    painPoints: extracted.painPoints ?? null,
    processObject: extracted.processObject ?? null,
    knownGaps: extracted.knownGaps ?? null,
  };

  const encryptedValues = encryptFields(plainValues, CTX_FIELDS);

  const existing = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  let context;
  if (existing[0]) {
    [context] = await db.update(clientContextTable)
      .set(encryptedValues)
      .where(eq(clientContextTable.engagementId, engId))
      .returning();
  } else {
    [context] = await db.insert(clientContextTable)
      .values({ engagementId: engId, ...encryptedValues })
      .returning();
  }
  res.json(decryptFields(context, CTX_FIELDS));
});

router.post("/discovery/:engId/research", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [rawContext] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext ? decryptFields(rawContext, CTX_FIELDS) : null;
  const contextStr = context ? JSON.stringify(context) : "No client context available";

  const prompt = `Based on the following client context, generate market research for their sector and target process.

CLIENT CONTEXT:
${contextStr}

Return valid JSON:
{
  "sectorBenchmarks": "Key benchmarks and performance data for this sector and process type",
  "bestPractices": "Established best practices for this process type",
  "regulatoryContext": "Relevant regulatory requirements or compliance considerations",
  "technologyLandscape": "Available technologies and tools for this process type and sector"
}

Be specific and grounded. State clearly where data is estimated or unavailable.`;

  const raw = await generateText("You are a market research expert with deep knowledge of business processes across industries. Provide evidence-based research.", prompt);

  let research: Record<string, string | null> = {};
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) research = JSON.parse(jsonMatch[0]);
  } catch {
    research = { sectorBenchmarks: raw, bestPractices: null, regulatoryContext: null, technologyLandscape: null };
  }

  const encryptedResearch = encryptFields(research as any, RESEARCH_FIELDS);

  const existing = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(marketResearchTable).set(encryptedResearch).where(eq(marketResearchTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(marketResearchTable).values({ engagementId: engId, ...encryptedResearch }).returning();
  }
  res.json(decryptFields(result, RESEARCH_FIELDS));
});

// Stakeholders
router.get("/discovery/:engId/stakeholders", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const stakeholders = await db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId));
  res.json(decryptMany(stakeholders, STAKEHOLDER_FIELDS));
});

router.post("/discovery/:engId/stakeholders", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateStakeholderBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [s] = await db.insert(stakeholdersTable).values(encryptFields({ engagementId: engId, ...parsed.data }, STAKEHOLDER_FIELDS)).returning();
  res.status(201).json(decryptFields(s, STAKEHOLDER_FIELDS));
});

router.patch("/discovery/:engId/stakeholders/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateStakeholderBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [s] = await db.update(stakeholdersTable).set(encryptFields(parsed.data as any, STAKEHOLDER_FIELDS)).where(eq(stakeholdersTable.id, id)).returning();
  if (!s) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(s, STAKEHOLDER_FIELDS));
});

router.delete("/discovery/:engId/stakeholders/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(stakeholdersTable).where(eq(stakeholdersTable.id, id));
  res.sendStatus(204);
});

// Baseline metrics
router.get("/discovery/:engId/baseline-metrics", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const metrics = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId));
  res.json(decryptMany(metrics, METRIC_FIELDS));
});

router.post("/discovery/:engId/baseline-metrics", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const parsed = CreateBaselineMetricBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [m] = await db.insert(baselineMetricsTable).values(encryptFields({ engagementId: engId, ...parsed.data }, METRIC_FIELDS)).returning();
  res.status(201).json(decryptFields(m, METRIC_FIELDS));
});

router.patch("/discovery/:engId/baseline-metrics/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = UpdateBaselineMetricBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [m] = await db.update(baselineMetricsTable).set(encryptFields(parsed.data as any, METRIC_FIELDS)).where(eq(baselineMetricsTable.id, id)).returning();
  if (!m) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(m, METRIC_FIELDS));
});

router.delete("/discovery/:engId/baseline-metrics/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(baselineMetricsTable).where(eq(baselineMetricsTable.id, id));
  res.sendStatus(204);
});

// ── AI Coverage Gap Analysis ──────────────────────────────────────────────────
router.post("/discovery/:engId/analyse-gaps", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [rawContext, rawStakeholders, rawMetrics, rawSession, rawResearch] = await Promise.all([
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId)),
    db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
    db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId)),
    db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId)),
  ]);

  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const stakeholders = decryptMany(rawStakeholders, STAKEHOLDER_FIELDS);
  const metrics = decryptMany(rawMetrics, METRIC_FIELDS);
  const research = rawResearch[0] ? decryptFields(rawResearch[0], RESEARCH_FIELDS) : null;

  let transcript = "";
  if (rawSession[0]) {
    const rawMessages = await db.select().from(discoveryMessagesTable)
      .where(eq(discoveryMessagesTable.sessionId, rawSession[0].id))
      .orderBy(asc(discoveryMessagesTable.createdAt));
    const messages = decryptMany(rawMessages, MSG_FIELDS);
    transcript = messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
  }

  const prompt = `You are a senior management consultant reviewing a Discovery phase data package. Identify gaps in the information captured so far.

CLIENT CONTEXT CAPTURED:
${JSON.stringify(context ?? "Not captured")}

STAKEHOLDERS IDENTIFIED:
${stakeholders.map(s => `- ${s.name} (${s.role})`).join("\n") || "None"}

BASELINE METRICS RECORDED:
${metrics.map(m => `- ${m.metricName}: ${m.currentValue}`).join("\n") || "None"}

DISCOVERY TRANSCRIPT (excerpt):
${transcript ? transcript.slice(0, 3000) : "No transcript available"}

MARKET RESEARCH COMPLETED:
${research ? "Yes" : "Not yet"}

Analyse this discovery data package and identify what is missing or insufficiently detailed. Return valid JSON:
{
  "coverageScore": <integer 0-100, where 100 = fully complete discovery>,
  "coverageSummary": "<1-2 sentences: overall assessment of discovery completeness>",
  "gaps": [
    {
      "area": "<area name — e.g. 'Baseline Metrics', 'Stakeholder Coverage', 'Systems Documentation', 'Problem Statement', 'Constraints & Budget', 'Success Criteria'>",
      "severity": "<critical | high | medium | low>",
      "gapDescription": "<1-2 sentences: what is missing or insufficient and why it matters for the analysis phase>",
      "recommendation": "<1 sentence: specific action to close this gap — who should do what>",
      "questionsToAsk": ["<specific question the consultant should ask the client to fill this gap>"]
    }
  ],
  "readyForAnalysis": <true | false — can the analysis phase begin with confidence?>
}

Focus only on genuine gaps. Do not flag areas that are adequately captured. Order gaps by severity.`;

  const raw = await generateText("You are a process improvement consultant assessing discovery completeness. Return only valid JSON.", prompt);

  let gapData: Record<string, unknown> = {};
  try {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) gapData = JSON.parse(match[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse gap analysis response" });
    return;
  }

  // Persist to knownGaps in clientContextTable
  const gapStr = JSON.stringify(gapData);
  if (rawContext[0]) {
    await db.update(clientContextTable)
      .set(encryptFields({ knownGaps: gapStr } as any, CTX_FIELDS))
      .where(eq(clientContextTable.engagementId, engId));
  } else {
    await db.insert(clientContextTable)
      .values(encryptFields({ engagementId: engId, knownGaps: gapStr } as any, CTX_FIELDS));
  }

  res.json(gapData);
});

export default router;
