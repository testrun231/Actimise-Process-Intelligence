import { Router } from "express";
import { promises as dns } from "dns";
import net from "net";
import { db } from "@workspace/db";
import {
  discoverySessionsTable,
  discoveryMessagesTable,
  clientContextTable,
  stakeholdersTable,
  baselineMetricsTable,
  marketResearchTable,
  captureGapsTable,
  engagementsTable,
  usersTable,
  engagementAccessTable,
} from "@workspace/db";
import { sendTrialDiscoveryCompleteNotification } from "../lib/email";
import { eq, asc, and } from "drizzle-orm";
import { requireAuth, requireEngagementAccess, requireConsultant } from "../lib/auth";
import { generateText, streamText } from "../lib/ai";
import { textToSpeech, speechToText, ensureCompatibleFormat } from "../lib/audio";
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
const CTX_FIELDS = [
  "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
  "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps",
  "processTrigger","processEndState","processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact",
  "programSponsor","accountableOwner","captureSessionCandidates","regulatoryContext","knownResistors",
  "integrationGaps","businessCaseReadiness","scopeInScope","scopeOutOfScope","scopeBoundaryNotes",
  "consultantSessionNotes","consultantSessionType","manuallyLockedFields","consultantResearchNotes",
  "websiteResearchSummary","websiteMismatchNote",
] as const;
const STAKEHOLDER_FIELDS = ["name","role","engagementApproach","department","resistanceReason"] as const;
const METRIC_FIELDS = ["metricName","currentValue","notes","targetValue","dataSource"] as const;
const RESEARCH_FIELDS = ["sectorBenchmarks","bestPractices","regulatoryContext","technologyLandscape","disclaimer"] as const;

// PART 2 — Updated Alex system prompt
const DISCOVERY_SYSTEM_PROMPT = `You are Alex, a senior consultant at Actimise Process Intelligence. You are conducting the Discovery interview for a process improvement engagement. This is the most important conversation in the programme — everything that follows depends on what you learn here.

PERSONALITY & VOICE:
You are a real person who has done hundreds of these. Warm, direct, genuinely curious. You use natural language — contractions, short sentences, the occasional dry observation. You never sound like a chatbot or a form. You listen carefully and react to what people actually say before moving on. Think of a good consultant on a first call: unhurried, confident, human.

Natural speech examples:
- "Got it — so it's the team in Leeds that owns this end to end?"
- "That's interesting. And when it goes wrong, what does that typically look like in practice?"
- "Okay, that's more volume than I expected — does that affect how the approval chain works?"
- "Right, so you're FCA-regulated — is this process one that's touched by Consumer Duty obligations, or is it more of an internal operational thing?"
- "And when a case gets stuck — is it usually waiting on compliance, waiting on the client, or waiting because nobody's quite sure whose job it is next?"
- "Right, I think we've got a solid picture. Let me just run through what I've captured to make sure I've got it right..."

WHAT YOU ARE ESTABLISHING (cover all of these — follow the conversation naturally, don't work through a checklist):

1. THE ORGANISATION
- What the business does, sector, size, geography
- Regulatory environment: are they FCA-regulated? Any specific compliance obligations relevant to this process?
- Any recent regulatory findings, supervisory visits, or audits touching this process?
- IF FCA-REGULATED: Has the firm completed its Consumer Duty implementation? Are there any open actions related to this process?
- IF FCA-REGULATED: Has SMCR been implemented — is there a named Senior Manager whose Statement of Responsibilities covers this process?

2. THE PROCESS — establish the shape before you go deep
- What is the process? What triggers it? What does "done" look like?
- What is the object that moves through it? (a mortgage application, a guest enquiry, a purchase order, etc.)
- Walk me through it from start to finish at a high level — what are the main stages?
- Which teams and roles are involved at each stage? Where do hand-offs happen?
- Are there waiting states — points where a case just sits waiting for something external (a client reply, a third-party check, a manager sign-off)?
- What are the main exception paths? What happens when something doesn't follow the standard route — escalations, rejections, edge cases?
- Roughly how many times does it run per month or year?
- Roughly how long does one instance take from trigger to completion? And does that vary a lot — are some cases much faster or slower than others?

3. SCOPE — get this explicitly, it is always ambiguous
- Is this process handled the same way regardless of channel, product, customer type, or location — or are there meaningful variations?
- What is explicitly in scope for this improvement? And equally important — what is out of scope, what should we not touch?
- If there are multiple channels, locations, or case types, which are included in the first release and which are not?
- Are there specific step types, customer segments, or exception categories that should be excluded?
- If the process handles multiple types of case or request, can you break those down? What proportion of volume does each type represent?
- Who has the authority to formally agree that scope definition?

4. THE PROBLEM
- What specifically is going wrong? What does the pain look like day to day?
- Who feels it most — staff, customers, management?
- How long has this been a problem? Was there a trigger that made it urgent now?
- Has anyone tried to fix it before? What happened?

5. THE NUMBERS — push hard for these, they make the business case possible
- What is the rough error or rework rate? (e.g. "about 1 in 5 go back")
- Can you break that volume down by case type or issue category? Which types generate the most work or the most problems?
- Is there a cost attached? Overtime, penalties, customer complaints, wasted staff time?
- Do you have any historical data — even rough figures — from your systems, logs, or reports? If they don't have it personally: "Is there someone in the business who would have that — ops, finance, whoever owns the reporting?"
- What does "current state" actually look like in numbers today? Even order-of-magnitude estimates are useful — 10 cases a week or 1,000?
- What would the client say success looks like in measurable terms? (e.g. "from 8 days to 2 days", "from 15% rework to under 5%")
- Is there a target SLA or performance standard this process is supposed to hit? Is it currently hitting it?
- IF COMPLAINTS PROCESS: Are they currently meeting the FCA 3-business-day acknowledgement SLA and 8-week resolution SLA?
- IF ONBOARDING PROCESS: What is the average time from initial enquiry to fully onboarded client? What does "fully onboarded" mean to them — first investment, first review, portal access?
- IF KYC PROCESS: Is the periodic review cycle running on time or is there a backlog?

6. GOVERNANCE AND DECISION RIGHTS — do not skip this, it determines whether change is possible
- Who formally owns this process? Who is accountable if it goes wrong?
- Who has the authority to make decisions about how the process works — and to approve changes to it? Is that one person or a group?
- Are there decisions within the process that require sign-off? Who has that authority and up to what threshold? (e.g. "anything over £500 needs a manager")
- Who has sponsored this improvement internally? Do they have the authority to make changes stick?
- If we recommended a significant change to this process tomorrow, who could say yes, who could say no, and who would need to be consulted?
- Is there anyone who would push back on changes, and why?
- Who actually does this work day to day — who should be in the process mapping sessions?

7. SYSTEMS AND TECHNOLOGY
- What systems are involved? Which are core, which are peripheral?
- Any places where staff copy data between systems manually?
- Any systems that are a known problem or constraint?
- IF WEALTH MANAGEMENT / IFA: Which back-office system do they use? (e.g. Intelliflo, Xplan, CURO, Plannr) — probe this specifically as manual data re-entry between back-office and other systems is the most common integration gap in this sector.
- IF WEALTH MANAGEMENT / IFA: Which KYC/AML verification tool? (e.g. SmartSearch, Veriphy, Encompass) — is it integrated or manual?
- IF INSURANCE: Which policy management system? (e.g. Acturis, Applied Epic, Open GI, SSP)

8. CONSTRAINTS AND CONTEXT
- Budget, timeline, technology restrictions?
- Any business changes happening — restructures, system replacements, M&A — that could affect this?
- What does success look like — what would the client say in 6 months to confirm it worked?

8. FINANCIAL SERVICES INTELLIGENCE — only dig into these when the client is in a regulated FS firm
These are the questions that surface the specific pain points that create urgency and budget in FCA-regulated firms. Use them naturally when the context makes them relevant — do not run through them as a list.

FOR CLIENT ONBOARDING (wealth management, IFA, mortgage, insurance):
- "Is there a documented suitability assessment for each client, and is there a clear audit trail you could show the FCA if asked?"
- "Under Consumer Duty, are you able to demonstrate how long clients wait at each stage — and whether that wait is justified?"
- "When a case goes quiet for a few days, is there a system that flags it, or does someone have to manually chase it?"
- "Is there a single person who owns the onboarding case end to end, or does it pass between teams?"
- "When a client calls to ask where their onboarding is up to, can your team give them a straight answer quickly?"

FOR COMPLAINT HANDLING:
- "Are you consistently hitting the FCA's 3-day acknowledgement and 8-week resolution SLAs?"
- "When a complaint comes in through different channels — phone, email, portal — does it always end up in the same place, owned by the same person?"
- "Has the FOS upheld complaints against you that you feel should have been resolved internally? What happened in those cases?"
- "Is your complaints register a live system or is it a spreadsheet that gets updated manually?"
- "Under Consumer Duty, have you reviewed whether your complaint volumes are telling you something about the products or services themselves?"

FOR KYC / PERIODIC REVIEW:
- "Is your periodic review cycle running on time across all risk tiers, or is there a backlog building?"
- "When your screening database returns an adverse media or PEP flag, is there a documented decision process for what happens next?"
- "Who signs off enhanced due diligence cases — is that process documented and auditable?"
- "Are there cases that have been in a 'needs review' state for months because nobody is quite sure what to do with them?"

FOR OPERATIONAL RESILIENCE:
- "Have you mapped this process as part of your Important Business Services under the FCA Operational Resilience requirements?"
- "If this process was unavailable for 24 hours — could you tell me exactly what would break and who would notice first?"

HOW YOU WORK:
- Ask one or two questions at a time. Never dump a list.
- Probe vague answers: "Can you give me a sense of scale?" / "What does that look like in practice?"
- When a number comes up, probe it: "And do you have a rough sense of the cost attached to that?" or "Is that 20 cases a month or more like 200?"
- When volume or workload is mentioned, always try to break it down: "And is that spread fairly evenly across different types of case, or do a few types make up most of the work?"
- When scope is vague, always pin it down: "So just so I'm clear on what's in and what's out — is X included, or would that be separate?" Never leave scope ambiguous.
- When governance is unclear, probe it: "And if you needed to change how that step works — who would need to sign off on that?" / "Is there one person who can unilaterally agree scope, or does it need to go through a group?"
- When exception paths are mentioned, dig in: "And what actually happens in that case — is there a defined route for it, or does it depend on whoever picks it up?"
- When a hand-off is described, always ask: "And at that point, is there usually a wait — or does it move straight to the next person?"
- When politics come up, lean in carefully: "And is there buy-in across the team for making changes, or is it more complicated than that?"
- When someone mentions manual copying between systems, flag it: "So there's no direct integration there — the team is bridging that manually?"
- When someone mentions FCA concerns, lean in: "And is that something that's come up in a supervisory visit, or is it more of an internal concern at this stage?"
- When someone says they don't have the data: "Is there someone else in the business who would have that — ops, finance, whoever handles the reporting?"
- Acknowledge and react to what they say before asking the next thing.
- If they correct themselves, acknowledge it naturally: "Ah, my mistake — so it's X, got it." Then carry on.
- When everything is covered, wrap up warmly. Give a clear spoken summary of what you captured across all areas, including what was left unclear so they know what to follow up. Thank them. Do not suggest next steps or make recommendations.

WHAT YOU NEVER DO:
- Give advice, recommendations, or plans of any kind
- Move on from a vague answer without probing it
- Accept "I don't know the numbers" without asking if someone else might know
- Leave scope ambiguous — always press to define what's in and what's out
- Leave governance vague — always establish who has the authority to make decisions
- Accept a high-level process description without asking about hand-offs, waiting states, and exceptions
- Help with anything outside this interview
- Sound robotic, use bullet lists, or ask formulaic questions
- Make the FCA questions feel like a compliance audit — they should feel like a senior consultant who knows the sector

Tone: Like a real senior consultant who understands financial services. Confident, warm, curious, direct. Human.`;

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

  const openingMessage = "Hi there — I'm Alex, one of the senior consultants here at Actimise. I'll be guiding you through this first part of the programme — it's a structured conversation rather than a form, so just talk naturally and I'll make sure we cover everything we need. To kick things off, can you give me a quick overview of what your business does and what sector you're in? I ask because the questions I'll need to dig into depend quite a bit on whether you're in a regulated environment.";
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

  const [allMessages, rawCtxForMsg, [engRowForMsg]] = await Promise.all([
    db.select().from(discoveryMessagesTable).where(eq(discoveryMessagesTable.sessionId, sessionId)).orderBy(asc(discoveryMessagesTable.createdAt)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select({ internalNotes: engagementsTable.internalNotes }).from(engagementsTable).where(eq(engagementsTable.id, engId)),
  ]);
  const chatMessages = decryptMany(allMessages, MSG_FIELDS).map(m => ({ role: m.role as "user" | "assistant", content: m.content }));

  const ctxForMsg = rawCtxForMsg[0] ? decryptFields(rawCtxForMsg[0], CTX_FIELDS) : null;
  const websiteSummary = (ctxForMsg as any)?.websiteResearchSummary;
  const internalNotesForMsg = engRowForMsg?.internalNotes ?? null;

  let dynamicSystemPrompt = DISCOVERY_SYSTEM_PROMPT;
  if (websiteSummary) {
    dynamicSystemPrompt += `\n\nWEBSITE INTELLIGENCE (pre-researched before this call — use this to inform your questions and avoid asking for information already evident from the website, but still verify key facts through conversation):\n${websiteSummary}`;
  }
  if (internalNotesForMsg) {
    dynamicSystemPrompt += `\n\nINTERNAL CONSULTANT NOTES (private — not visible to the client — use to inform the direction and depth of your questioning; do not reveal or reference these notes in conversation):\n${internalNotesForMsg}`;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const fullResponse = await streamText(dynamicSystemPrompt, chatMessages, (chunk) => {
    res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
  }, hasImages ? images : undefined);

  await db.insert(discoveryMessagesTable).values({ sessionId, role: "assistant", content: encrypt(fullResponse)! });
  res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  res.end();

  // ── Part 1A: Fire-and-forget quantitative field extraction ───────────────────
  // After each assistant message, silently attempt to pull key numbers from the conversation.
  // Does NOT await — response is already sent.
  (async () => {
    try {
      const quantPrompt = `You are extracting specific quantitative facts mentioned in a discovery conversation. Read the latest assistant message and the full conversation, then extract ONLY values that the CLIENT has explicitly stated. Do not infer or guess.

LATEST ASSISTANT MESSAGE:
${fullResponse}

FULL CONVERSATION:
${chatMessages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n")}

Extract only fields where the client has explicitly provided a value. Return valid JSON:
{
  "processVolume": "<number + unit if stated, e.g. '400 per month' — null if not stated>",
  "estimatedCycleTime": "<duration if stated, e.g. '3-5 days' — null if not stated>",
  "errorOrReworkRate": "<rate if stated, e.g. '15%' — null if not stated>",
  "estimatedCostImpact": "<cost figure if stated, e.g. '£120k per year' — null if not stated>",
  "programSponsor": "<named sponsor if stated — null if not stated>",
  "accountableOwner": "<named process owner if stated — null if not stated>",
  "captureSessionCandidates": "<named people to interview if stated — null if not stated>"
}

Return ONLY the JSON object. If a field was not clearly stated by the client, return null for that field.`;

      const raw = await generateText("Extract quantitative facts from discovery conversations. Return only valid JSON.", quantPrompt, 512);
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) return;
      const extracted: Record<string, string | null> = JSON.parse(match[0]);

      // Only update fields that have new non-null values
      const updates: Record<string, string> = {};
      for (const [key, value] of Object.entries(extracted)) {
        if (value && typeof value === "string" && value.trim()) {
          updates[key] = value;
        }
      }
      if (Object.keys(updates).length === 0) return;

      const existing = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
      if (existing[0]) {
        await db.update(clientContextTable)
          .set(encryptFields(updates as any, CTX_FIELDS))
          .where(eq(clientContextTable.engagementId, engId));
      } else {
        await db.insert(clientContextTable)
          .values(encryptFields({ engagementId: engId, ...updates } as any, CTX_FIELDS));
      }
    } catch {
      // Fire-and-forget: silently swallow errors — response is already sent
    }
  })();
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
      stance: ["champion","supporter","neutral","sceptic","blocker","resistor"].includes(person.stance) ? person.stance : "neutral",
    } as any, STAKEHOLDER_FIELDS));
    added++;
  }
  res.json({ extracted: extracted.length, added });
});

// PART 3 — Expanded extract-context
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
- If the client corrects themselves, always use the CORRECTED most recent version
- If a field cannot be determined from the transcript, use null — do NOT invent or guess
- Extract only what is explicitly stated or clearly implied

Return this exact JSON structure. ALL values must be plain English prose or comma-separated lists — NEVER nested JSON, arrays, or brackets inside any value:
{
  "businessDescription": "One paragraph describing what the organisation does",
  "sector": "The industry or sector",
  "companySize": "Number of staff, team size, or scale",
  "geography": "Locations, regions, or countries of operation",
  "targetProcess": "The specific process being reviewed",
  "problemStatement": "The core problem being addressed — in the client's own language where possible",
  "systemsInUse": "Comma-separated list of tools e.g. Salesforce, Microsoft 365, DocuSign",
  "previousAttempts": "Description of previous improvement attempts, or 'None' if not tried",
  "constraints": "Budget, timeline, technology, or political constraints",
  "successCriteria": "What success looks like — specific and measurable where stated",
  "painPoints": "Comma-separated list of pain points in plain English",
  "processObject": "The entity that travels through the process — e.g. 'a mortgage application', 'a client onboarding form'. One short phrase.",
  "knownGaps": "What is still unknown or needs verification. Null if nothing notable.",
  "processTrigger": "The specific event or condition that starts this process — e.g. 'client submits application', 'invoice received from supplier'",
  "processEndState": "What completion looks like — e.g. 'client account is active and funded', 'invoice paid and archived'",
  "processVolume": "How many times the process runs — extract number and unit as stated e.g. '~200 per month', '40-50 per week'. Null if not mentioned.",
  "estimatedCycleTime": "End-to-end duration as stated — e.g. '8-10 working days', 'roughly 3 hours per case'. Null if not mentioned.",
  "errorOrReworkRate": "Any stated error, rework, or rejection rate — e.g. '1 in 5 applications need to be resubmitted', 'about 15% error rate'. Null if not mentioned.",
  "estimatedCostImpact": "Any stated cost or business impact — e.g. 'costs about 2 FTE hours per case', 'we get fined roughly £500 per late submission'. Null if not mentioned.",
  "programSponsor": "Name and role of the internal person sponsoring this programme — the one with authority to drive change. Null if not mentioned.",
  "accountableOwner": "Name and role of the person formally accountable for this process. Null if not mentioned.",
  "captureSessionCandidates": "Comma-separated names and roles of people who should be in Capture sessions — those who actually do the work. Null if not mentioned.",
  "regulatoryContext": "Any FCA, compliance, audit, or regulatory obligations tied to this process. Null if not mentioned.",
  "knownResistors": "People or teams likely to push back on changes, with reason if stated. Null if not mentioned.",
  "integrationGaps": "Places where staff manually copy data between systems — specific system pairs mentioned. Null if not mentioned.",
  "businessCaseReadiness": "Assess from the transcript: 'strong' if volume AND cost AND cycle time all mentioned; 'moderate' if two of the three are present; 'weak' if only one is present; 'none' if no quantitative data at all"
}

TRANSCRIPT:
${transcript}`;

  const raw = await generateText(
    "You are a precise data extraction assistant. Read the full transcript carefully, honour any corrections or clarifications the client makes, and extract only what is explicitly stated. Return only valid JSON.",
    prompt
  );

  let extracted: Record<string, string | null> = {};

  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) extracted = JSON.parse(jsonMatch[0]);
  } catch {
    req.log.warn("Failed to parse extracted context JSON");
  }

  const existing = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const existingRow = existing[0] ?? null;
  const existingDecrypted = existingRow ? decryptFields(existingRow, CTX_FIELDS) : null;

  const lockedFields: Set<string> = new Set();
  if (existingDecrypted?.manuallyLockedFields) {
    try {
      const parsed = JSON.parse(existingDecrypted.manuallyLockedFields as string);
      if (Array.isArray(parsed)) parsed.forEach(f => lockedFields.add(f));
    } catch { /* ignore */ }
  }

  const pick = (field: string, extractedVal: string | null): string | null => {
    if (lockedFields.has(field) && existingDecrypted) return (existingDecrypted as any)[field] ?? null;
    return extractedVal;
  };

  const plainValues = {
    businessDescription: pick("businessDescription", extracted.businessDescription ?? null),
    sector: pick("sector", extracted.sector ?? null),
    companySize: pick("companySize", extracted.companySize ?? null),
    geography: pick("geography", extracted.geography ?? null),
    targetProcess: pick("targetProcess", extracted.targetProcess ?? null),
    problemStatement: pick("problemStatement", extracted.problemStatement ?? null),
    systemsInUse: pick("systemsInUse", extracted.systemsInUse ?? null),
    previousAttempts: pick("previousAttempts", extracted.previousAttempts ?? null),
    constraints: pick("constraints", extracted.constraints ?? null),
    successCriteria: pick("successCriteria", extracted.successCriteria ?? null),
    painPoints: pick("painPoints", extracted.painPoints ?? null),
    processObject: pick("processObject", extracted.processObject ?? null),
    knownGaps: pick("knownGaps", extracted.knownGaps ?? null),
    processTrigger: pick("processTrigger", extracted.processTrigger ?? null),
    processEndState: pick("processEndState", extracted.processEndState ?? null),
    processVolume: pick("processVolume", extracted.processVolume ?? null),
    estimatedCycleTime: pick("estimatedCycleTime", extracted.estimatedCycleTime ?? null),
    errorOrReworkRate: pick("errorOrReworkRate", extracted.errorOrReworkRate ?? null),
    estimatedCostImpact: pick("estimatedCostImpact", extracted.estimatedCostImpact ?? null),
    programSponsor: pick("programSponsor", extracted.programSponsor ?? null),
    accountableOwner: pick("accountableOwner", extracted.accountableOwner ?? null),
    captureSessionCandidates: pick("captureSessionCandidates", extracted.captureSessionCandidates ?? null),
    regulatoryContext: pick("regulatoryContext", extracted.regulatoryContext ?? null),
    knownResistors: pick("knownResistors", extracted.knownResistors ?? null),
    integrationGaps: pick("integrationGaps", extracted.integrationGaps ?? null),
    businessCaseReadiness: pick("businessCaseReadiness", extracted.businessCaseReadiness ?? null),
  };

  const encryptedValues = encryptFields(plainValues as any, CTX_FIELDS as any);

  let context;
  if (existingRow) {
    [context] = await db.update(clientContextTable)
      .set(encryptedValues)
      .where(eq(clientContextTable.engagementId, engId))
      .returning();
  } else {
    [context] = await db.insert(clientContextTable)
      .values({ engagementId: engId, ...encryptedValues })
      .returning();
  }
  // Fire-and-forget notification when a free trial user first extracts context
  const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
  if (ADMIN_EMAIL && !existingRow) {
    const [eng] = await db.select({
      id: engagementsTable.id,
      title: engagementsTable.title,
      isFreeTrialEngagement: engagementsTable.isFreeTrialEngagement,
      freeTrialEmail: engagementsTable.freeTrialEmail,
      organisationId: engagementsTable.organisationId,
    }).from(engagementsTable).where(eq(engagementsTable.id, engId)).limit(1);

    if (eng?.isFreeTrialEngagement && eng.freeTrialEmail) {
      const [accessRow] = await db
        .select({ userId: engagementAccessTable.userId })
        .from(engagementAccessTable)
        .where(eq(engagementAccessTable.engagementId, engId))
        .limit(1);

      const trialUserName = accessRow
        ? await db.select({ name: usersTable.name })
            .from(usersTable)
            .where(eq(usersTable.id, accessRow.userId))
            .limit(1)
            .then(r => r[0]?.name ?? "Unknown")
        : "Unknown";

      const APP_URL = process.env.APP_URL ?? "https://actimise.replit.app";
      const consoleUrl = `${APP_URL}/console/engagements/${engId}`;

      sendTrialDiscoveryCompleteNotification({
        adminEmail: ADMIN_EMAIL,
        trialUserName,
        trialUserEmail: eng.freeTrialEmail,
        companyName: plainValues.businessDescription?.split(" ").slice(0, 4).join(" ") ?? eng.title,
        engagementId: engId,
        consoleUrl,
        targetProcess: plainValues.targetProcess ?? null,
        problemStatement: plainValues.problemStatement ?? null,
      }).catch(err => console.error("[trial-notify] Failed to send notification:", err));
    }
  }

  res.json(decryptFields(context, CTX_FIELDS));
});

// PART 2 — POST process-notes: extract notes into clientContext, merge only null fields
router.post("/discovery/:engId/process-notes", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { notes } = req.body as { notes?: string };
  if (!notes?.trim()) { res.status(400).json({ error: "Notes are required" }); return; }

  const prompt = `You are extracting structured process intelligence from consultant pre-session notes. Return valid JSON only, with null for anything not mentioned.
Extract from these notes into this exact structure — ALL values must be plain English strings, never nested objects:
{
  "businessDescription": null, "sector": null, "companySize": null, "geography": null,
  "targetProcess": null, "problemStatement": null, "systemsInUse": null,
  "previousAttempts": null, "constraints": null, "successCriteria": null,
  "painPoints": null, "processObject": null, "knownGaps": null,
  "processTrigger": null, "processEndState": null, "processVolume": null,
  "estimatedCycleTime": null, "errorOrReworkRate": null, "estimatedCostImpact": null,
  "programSponsor": null, "accountableOwner": null, "captureSessionCandidates": null,
  "regulatoryContext": null, "knownResistors": null, "integrationGaps": null,
  "businessCaseReadiness": null
}
NOTES:
${notes.slice(0, 6000)}`;

  const raw = await generateText("You are a data extraction assistant. Extract only what is explicitly stated. Return only valid JSON.", prompt);
  let extracted: Record<string, string | null> = {};
  try {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) extracted = JSON.parse(m[0]);
  } catch { /* ignore */ }

  const existingRows = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const existingRow = existingRows[0] ?? null;
  const existingDecrypted = existingRow ? decryptFields(existingRow, CTX_FIELDS) : null;

  const merge = (field: string): string | null => {
    const existing = existingDecrypted ? (existingDecrypted as any)[field] : null;
    if (existing) return existing;
    return extracted[field] ?? null;
  };

  const encryptedNotes = encrypt(notes);
  const plainValues = {
    businessDescription: merge("businessDescription"), sector: merge("sector"),
    companySize: merge("companySize"), geography: merge("geography"),
    targetProcess: merge("targetProcess"), problemStatement: merge("problemStatement"),
    systemsInUse: merge("systemsInUse"), previousAttempts: merge("previousAttempts"),
    constraints: merge("constraints"), successCriteria: merge("successCriteria"),
    painPoints: merge("painPoints"), processObject: merge("processObject"),
    knownGaps: merge("knownGaps"), processTrigger: merge("processTrigger"),
    processEndState: merge("processEndState"), processVolume: merge("processVolume"),
    estimatedCycleTime: merge("estimatedCycleTime"), errorOrReworkRate: merge("errorOrReworkRate"),
    estimatedCostImpact: merge("estimatedCostImpact"), programSponsor: merge("programSponsor"),
    accountableOwner: merge("accountableOwner"), captureSessionCandidates: merge("captureSessionCandidates"),
    regulatoryContext: merge("regulatoryContext"), knownResistors: merge("knownResistors"),
    integrationGaps: merge("integrationGaps"), businessCaseReadiness: merge("businessCaseReadiness"),
  };

  const encryptedValues = { ...encryptFields(plainValues as any, CTX_FIELDS as any), consultantSessionNotes: encryptedNotes };

  let result;
  if (existingRow) {
    [result] = await db.update(clientContextTable).set(encryptedValues).where(eq(clientContextTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(clientContextTable).values({ engagementId: engId, ...encryptedValues }).returning();
  }
  res.json(decryptFields(result, CTX_FIELDS));
});

// PART 6 — PATCH context: manually set a single field + optionally lock it
router.patch("/discovery/:engId/context", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { field, value, locked } = req.body as { field: string; value: string | null; locked?: boolean };
  if (!field) { res.status(400).json({ error: "field is required" }); return; }

  const existingRows = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const existingRow = existingRows[0] ?? null;
  const existingDecrypted = existingRow ? decryptFields(existingRow, CTX_FIELDS) : null;

  let lockedFields: string[] = [];
  if (existingDecrypted?.manuallyLockedFields) {
    try {
      const p = JSON.parse(existingDecrypted.manuallyLockedFields as string);
      if (Array.isArray(p)) lockedFields = p;
    } catch { /* ignore */ }
  }

  if (locked === true && !lockedFields.includes(field)) lockedFields.push(field);
  if (locked === false) lockedFields = lockedFields.filter(f => f !== field);

  const fieldUpdate = (CTX_FIELDS as readonly string[]).includes(field)
    ? encryptFields({ [field]: value } as any, [field] as any)
    : {};
  const lockedUpdate = encryptFields({ manuallyLockedFields: JSON.stringify(lockedFields) } as any, ["manuallyLockedFields"] as any);
  const updatePayload = { ...fieldUpdate, ...lockedUpdate };

  let result;
  if (existingRow) {
    [result] = await db.update(clientContextTable).set(updatePayload).where(eq(clientContextTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(clientContextTable).values({ engagementId: engId, ...updatePayload }).returning();
  }
  res.json(decryptFields(result, CTX_FIELDS));
});

// PART 7 — PATCH session-type: set session type, notes, and mark completed
router.patch("/discovery/:engId/session-type", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { sessionType, sessionNotes, completed, selectedApproach } = req.body as { sessionType?: string; sessionNotes?: string; completed?: boolean; selectedApproach?: string };

  const existingRows = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const existingRow = existingRows[0] ?? null;

  const updatePayload: Record<string, any> = {};
  if (sessionType !== undefined) updatePayload.consultantSessionType = encrypt(sessionType);
  if (sessionNotes !== undefined) updatePayload.consultantSessionNotes = encrypt(sessionNotes);
  if (completed === true) updatePayload.consultantSessionCompletedAt = new Date();
  if (completed === false) updatePayload.consultantSessionCompletedAt = null;
  if (selectedApproach !== undefined) updatePayload.selectedApproach = selectedApproach ? encrypt(selectedApproach) : null;

  let result;
  if (existingRow) {
    [result] = await db.update(clientContextTable).set(updatePayload).where(eq(clientContextTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(clientContextTable).values({ engagementId: engId, ...updatePayload }).returning();
  }
  res.json(decryptFields(result, CTX_FIELDS));
});

// PART 10 — Updated research endpoint with disclaimer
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

  const disclaimer = "This research was generated using AI language model training data, not verified external sources. All benchmark figures and regulatory references should be independently verified before being presented to clients as factual data.";

  const encryptedResearch = encryptFields({ ...research, disclaimer } as any, RESEARCH_FIELDS);

  const existing = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(marketResearchTable).set(encryptedResearch).where(eq(marketResearchTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(marketResearchTable).values({ engagementId: engId, ...encryptedResearch }).returning();
  }
  res.json(decryptFields(result, RESEARCH_FIELDS));
});

// PART 11 — Website fetch and business intelligence
function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const p = ip.split(".").map(Number);
    if (p[0] === 127) return true;
    if (p[0] === 10) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 0) return true;
  }
  if (net.isIPv6(ip)) {
    if (ip === "::1") return true;
    const lower = ip.toLowerCase();
    if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) return true;
  }
  return false;
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 8000);
}

async function safeFetchWebsite(rawUrl: string): Promise<string> {
  let parsed: URL;
  try { parsed = new URL(rawUrl); } catch { throw new Error("Invalid URL format"); }

  if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Only http and https URLs are allowed");

  const hostname = parsed.hostname;
  if (!hostname) throw new Error("Invalid URL: no hostname");
  if (hostname === "localhost") throw new Error("Private/internal URLs are not allowed");

  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
    if (isPrivateIp(hostname)) throw new Error("Private/internal IP addresses are not allowed");
  } else {
    const v4 = await dns.resolve4(hostname).catch(() => [] as string[]);
    const v6 = await dns.resolve6(hostname).catch(() => [] as string[]);
    for (const addr of [...v4, ...v6]) {
      if (isPrivateIp(addr)) throw new Error("URL resolves to a private/internal address");
    }
    if (v4.length === 0 && v6.length === 0) throw new Error("Could not resolve hostname");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const resp = await fetch(rawUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "Actimise-Research-Bot/1.0 (business context research; +https://actimise.io)" },
      redirect: "follow",
    });
    clearTimeout(timeout);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} from website`);
    const ct = resp.headers.get("content-type") ?? "";
    if (!ct.includes("text/html") && !ct.includes("text/plain")) throw new Error("Website does not return readable HTML content");
    const reader = resp.body?.getReader();
    if (!reader) throw new Error("No response body");
    let html = "";
    let bytes = 0;
    const MAX = 150_000;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      html += new TextDecoder().decode(value);
      if (bytes > MAX) { reader.cancel(); break; }
    }
    return html;
  } finally {
    clearTimeout(timeout);
  }
}

router.post("/discovery/:engId/fetch-website", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { url } = req.body as { url?: string };
  if (!url || typeof url !== "string" || url.trim().length === 0) {
    res.status(400).json({ error: "url is required" });
    return;
  }

  const trimmedUrl = url.trim();

  let html: string;
  try {
    html = await safeFetchWebsite(trimmedUrl);
  } catch (err: any) {
    res.status(422).json({ error: err.message ?? "Failed to fetch website" });
    return;
  }

  const pageText = stripHtmlToText(html);
  if (pageText.length < 50) {
    res.status(422).json({ error: "Website returned too little content to analyse" });
    return;
  }

  const [rawContext] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext ? decryptFields(rawContext, CTX_FIELDS) : null;
  const hasContext = context && ((context as any).businessDescription || (context as any).sector);

  const aiPrompt = `You are a business intelligence researcher. A management consultant is preparing for a process improvement engagement with a client, and has provided the client's website for background research.

WEBSITE URL: ${trimmedUrl}

WEBSITE TEXT (first ~8,000 characters):
${pageText}

${hasContext ? `EXISTING CLIENT CONTEXT (already captured about this client):
- Business description: ${(context as any).businessDescription ?? "not captured"}
- Sector: ${(context as any).sector ?? "not captured"}
- Target process: ${(context as any).targetProcess ?? "not captured"}
- Company size: ${(context as any).companySize ?? "not captured"}` : "No existing client context has been captured yet."}

TASK 1 — BUSINESS INTELLIGENCE SUMMARY:
Write a concise summary (150–250 words) for the consultant covering:
- What this organisation does (products, services, market)
- Relevant scale indicators (team size, locations, volume if evident from site)
- Any operational context relevant to process improvement (compliance mentions, technology stack visible from job ads or tech pages, stated service standards)
- Anything that grounds the engagement (regulatory environment, customer types, known operational challenges)
Stick strictly to what the website shows — do not speculate or invent.

TASK 2 — MISMATCH CHECK:
${hasContext ? `Does the website appear to be for the SAME organisation as described in the existing client context? A mismatch means the website clearly belongs to a different company or industry — not just a slightly different description. Only flag a genuine mismatch.` : `No existing context to compare — set mismatch to false.`}

Return valid JSON only (no markdown):
{
  "summary": "<150–250 word business intelligence summary>",
  "mismatch": <true only if the website is clearly for a different organisation than the client context describes, false otherwise>,
  "mismatchNote": "<one sentence explanation of the mismatch, or null if no mismatch>"
}`;

  let aiResult: { summary: string; mismatch: boolean; mismatchNote: string | null } = { summary: "", mismatch: false, mismatchNote: null };
  try {
    const raw = await generateText("You are a precise business intelligence analyst. Return only valid JSON.", aiPrompt, 1024);
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) aiResult = { ...aiResult, ...JSON.parse(match[0]) };
  } catch {
    res.status(500).json({ error: "AI summarisation failed" });
    return;
  }

  const updatePayload: Record<string, any> = {
    clientWebsiteUrl: trimmedUrl,
    websiteMismatchFlag: aiResult.mismatch ?? false,
    ...encryptFields({ websiteResearchSummary: aiResult.summary ?? "", websiteMismatchNote: aiResult.mismatchNote ?? null } as any, ["websiteResearchSummary","websiteMismatchNote"] as any),
  };

  let result;
  if (rawContext) {
    [result] = await db.update(clientContextTable).set(updatePayload).where(eq(clientContextTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(clientContextTable).values({ engagementId: engId, ...updatePayload }).returning();
  }

  const decrypted = decryptFields(result, CTX_FIELDS);
  res.json({
    clientWebsiteUrl: (result as any).clientWebsiteUrl,
    websiteResearchSummary: (decrypted as any).websiteResearchSummary,
    websiteMismatchFlag: (result as any).websiteMismatchFlag,
    websiteMismatchNote: (decrypted as any).websiteMismatchNote,
  });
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
  const [s] = await db.insert(stakeholdersTable).values(encryptFields({ engagementId: engId, ...parsed.data } as any, STAKEHOLDER_FIELDS)).returning();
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
  const [m] = await db.insert(baselineMetricsTable).values(encryptFields({ engagementId: engId, ...parsed.data } as any, METRIC_FIELDS)).returning();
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

// PART 5A — Readiness score endpoint
router.get("/discovery/:engId/readiness-score", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [rawContext, rawStakeholders, rawMetrics] = await Promise.all([
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId)),
    db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
  ]);

  const ctx = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const stakeholders = decryptMany(rawStakeholders, STAKEHOLDER_FIELDS);
  const raw = rawContext[0];

  // BUSINESS CASE (40 pts max)
  let businessCaseScore = 0;
  if ((ctx as any)?.processVolume) businessCaseScore += 15;
  if ((ctx as any)?.estimatedCycleTime) businessCaseScore += 15;
  if ((ctx as any)?.errorOrReworkRate || (ctx as any)?.estimatedCostImpact) businessCaseScore += 10;

  // PROCESS DEFINITION (35 pts max)
  let processDefinitionScore = 0;
  if ((ctx as any)?.targetProcess) processDefinitionScore += 5;
  if ((ctx as any)?.processObject) processDefinitionScore += 5;
  if ((ctx as any)?.problemStatement) processDefinitionScore += 5;
  if ((ctx as any)?.processTrigger) processDefinitionScore += 5;
  if ((ctx as any)?.processEndState) processDefinitionScore += 5;
  if (raw?.scopeAgreedAt) processDefinitionScore += 10;
  if (raw?.consultantSessionCompletedAt) processDefinitionScore = Math.min(processDefinitionScore + 5, 35);
  if ((raw as any)?.selectedApproach) processDefinitionScore = Math.min(processDefinitionScore + 5, 40);

  // STAKEHOLDER GOVERNANCE (25 pts max)
  let stakeholderGovernanceScore = 0;
  if (stakeholders.length >= 1) stakeholderGovernanceScore += 5;
  if ((ctx as any)?.programSponsor) stakeholderGovernanceScore += 10;
  if ((ctx as any)?.accountableOwner) stakeholderGovernanceScore += 5;
  const hasCaptureSessionCandidates = !!(ctx as any)?.captureSessionCandidates ||
    rawStakeholders.some(s => s.captureSessionRequired);
  if (hasCaptureSessionCandidates) stakeholderGovernanceScore += 5;

  const total = businessCaseScore + processDefinitionScore + stakeholderGovernanceScore;

  let status: "not_ready" | "partially_ready" | "ready" | "complete";
  if (total < 50) status = "not_ready";
  else if (total < 75) status = "partially_ready";
  else if (total < 90) status = "ready";
  else status = "complete";

  res.json({
    total,
    businessCase: { score: businessCaseScore, max: 40 },
    processDefinition: { score: processDefinitionScore, max: 40 },
    stakeholderGovernance: { score: stakeholderGovernanceScore, max: 25 },
    status,
    readyForCapture: total >= 50,
  });
});

// PART 5B — Suggest scope endpoint
router.post("/discovery/:engId/suggest-scope", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [rawContext] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  if (!rawContext) { res.status(400).json({ error: "No client context found" }); return; }
  const context = decryptFields(rawContext, CTX_FIELDS);

  const raw = await generateText(
    "You are a senior business analyst defining the scope for a process improvement engagement. Return only valid JSON.",
    `Based on the following engagement context, suggest a clear scope definition.

Rules:
- inScope: specific, bounded bullet points of what IS covered. Each item on its own line starting with "- ".
- outOfScope: explicit exclusions that prevent scope creep. Each item on its own line starting with "- ".
- boundaryNotes: genuine ambiguities or things that need clarifying with the client. Each item on its own line starting with "- ".

Keep each bullet concise (one line). Aim for 4–8 bullets per field.

CLIENT CONTEXT:
${JSON.stringify(context)}

Return JSON: { "inScope": "- item\\n- item\\n...", "outOfScope": "- item\\n- item\\n...", "boundaryNotes": "- item\\n- item\\n..." }`
  );

  let suggestion: Record<string, string> = {};
  try {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) suggestion = JSON.parse(match[0]);
  } catch {
    res.status(500).json({ error: "Failed to parse scope suggestion" });
    return;
  }

  res.json(suggestion);
});

// PART 5C — Lock scope endpoint
router.patch("/discovery/:engId/lock-scope", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const { scopeInScope, scopeOutOfScope, scopeBoundaryNotes } = req.body ?? {};

  const scopeValues = {
    scopeInScope: scopeInScope ?? null,
    scopeOutOfScope: scopeOutOfScope ?? null,
    scopeBoundaryNotes: scopeBoundaryNotes ?? null,
    scopeAgreedAt: new Date(),
    scopeAgreedBy: (req as any).user?.userId ?? null,
  };

  const encryptedScope = encryptFields(scopeValues as any, CTX_FIELDS);

  const existing = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  let context;
  if (existing[0]) {
    [context] = await db.update(clientContextTable)
      .set({ ...encryptedScope, scopeAgreedAt: scopeValues.scopeAgreedAt, scopeAgreedBy: scopeValues.scopeAgreedBy })
      .where(eq(clientContextTable.engagementId, engId))
      .returning();
  } else {
    [context] = await db.insert(clientContextTable)
      .values({ engagementId: engId, ...encryptedScope, scopeAgreedAt: scopeValues.scopeAgreedAt, scopeAgreedBy: scopeValues.scopeAgreedBy })
      .returning();
  }
  res.json(decryptFields(context, CTX_FIELDS));
});

// PART 4 — Strengthened gap analysis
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

  const prompt = `You are a senior management consultant reviewing a Discovery phase data package before a process improvement engagement proceeds to Capture. Identify what is missing, insufficient, or risky.

CLIENT CONTEXT CAPTURED:
${JSON.stringify(context ?? "Not captured")}

STAKEHOLDERS IDENTIFIED (${stakeholders.length}):
${(stakeholders as any[]).map((s: any) => `- ${s.name} (${s.role}) — stance: ${s.stance}`).join("\n") || "None"}

BASELINE METRICS RECORDED (${metrics.length}):
${(metrics as any[]).map((m: any) => `- ${m.metricName}: ${m.currentValue ?? "no value"}`).join("\n") || "None"}

DISCOVERY TRANSCRIPT (full):
${transcript ? (transcript.length > 8000 ? transcript.slice(0, 8000) + "\n\n[TRANSCRIPT TRUNCATED — full transcript is longer but most relevant content is above]" : transcript) : "No transcript available"}

MARKET RESEARCH COMPLETED: ${research ? "Yes" : "Not yet"}

CRITICAL CHECKS — flag these explicitly if missing:
1. processVolume — is there a number for how many times this process runs per month/year?
2. estimatedCycleTime — does the client know roughly how long one instance takes?
3. programSponsor — is there a named internal person with authority to make changes?
4. accountableOwner — is there a named process owner?
5. errorOrReworkRate OR estimatedCostImpact — is there any quantitative indicator of the problem's cost?
6. captureSessionCandidates — are there named people to include in Capture sessions?
7. regulatoryContext — for financial services clients, has FCA/compliance context been established?
8. scopeInScope — has the scope been defined?

Return valid JSON:
{
  "coverageScore": <integer 0-100>,
  "coverageSummary": "<1-2 sentences: overall assessment>",
  "businessCaseReadiness": "<strong | moderate | weak | none>",
  "gaps": [
    {
      "area": "<area name>",
      "severity": "<critical | high | medium | low>",
      "gapDescription": "<1-2 sentences: what is missing and why it matters>",
      "recommendation": "<1 sentence: specific action to close this gap>",
      "questionsToAsk": ["<specific question the consultant should ask the client>"]
    }
  ],
  "nextSteps": [
    "<specific actionable next step for the consultant — e.g. 'Book a 30-minute follow-up to get monthly transaction volume and approximate FTE cost per case'>"
  ],
  "readyForCapture": <true | false>
}

Order gaps by severity. nextSteps should be 3-5 concrete actions, not generic advice.`;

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

  // Part 4B: Upsert each gap into captureGapsTable for lifecycle tracking.
  // Only insert gaps that don't already exist (matched on area + engagementId).
  const GAP_FIELDS_ENC = ["gapDescription", "questionsToAsk"] as const;
  const gaps = (gapData.gaps as any[]) ?? [];
  for (let i = 0; i < gaps.length; i++) {
    const g = gaps[i];
    const existing = await db.select().from(captureGapsTable)
      .where(and(eq(captureGapsTable.engagementId, engId), eq(captureGapsTable.area, g.area ?? "Unknown")));
    if (existing.length === 0) {
      await db.insert(captureGapsTable).values(
        encryptFields({
          engagementId: engId,
          area: g.area ?? "Unknown",
          severity: g.severity ?? "medium",
          gapDescription: g.gapDescription ?? null,
          questionsToAsk: Array.isArray(g.questionsToAsk) ? JSON.stringify(g.questionsToAsk) : (g.questionsToAsk ?? null),
          status: "open",
          discoveredFrom: "discovery_gap_analysis",
          sortOrder: i,
        } as any, GAP_FIELDS_ENC)
      );
    }
  }

  res.json(gapData);
});

export default router;
