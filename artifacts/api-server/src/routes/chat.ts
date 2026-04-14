import { Router } from "express";
import { db } from "@workspace/db";
import {
  engagementsTable,
  clientContextTable,
  processStepsTable,
  discoveryMessagesTable,
  discoverySessionsTable,
  marketResearchTable,
} from "@workspace/db";
import { eq, asc } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { streamText } from "../lib/ai";
import { decryptFields, decryptMany } from "../lib/crypto";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const CTX_FIELDS = ["businessDescription","sector","companySize","geography","targetProcess","problemStatement","systemsInUse","previousAttempts","constraints","successCriteria","painPoints"] as const;
const RESEARCH_FIELDS = ["sectorBenchmarks","bestPractices","regulatoryContext","technologyLandscape"] as const;
const STEP_FIELDS = ["stepName","description","painPoints","inputs","outputs"] as const;
const MSG_FIELDS = ["content"] as const;

async function buildEngagementContext(engId: number): Promise<string> {
  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId));
  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const rawResearch = await db.select().from(marketResearchTable).where(eq(marketResearchTable.engagementId, engId));
  const marketResearch = rawResearch[0] ? decryptFields(rawResearch[0], RESEARCH_FIELDS) : null;
  const rawSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const steps = decryptMany(rawSteps, STEP_FIELDS);
  const asiSteps = steps.filter(s => s.layer === "asis").sort((a, b) => a.sortOrder - b.sortOrder);

  const [discoverySession] = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId));
  let discoveryTranscript = "";
  if (discoverySession) {
    const rawMsgs = await db.select().from(discoveryMessagesTable).where(eq(discoveryMessagesTable.sessionId, discoverySession.id)).orderBy(asc(discoveryMessagesTable.createdAt));
    const msgs = decryptMany(rawMsgs, MSG_FIELDS);
    discoveryTranscript = msgs.slice(-20).map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n");
  }

  const parts: string[] = [];
  if (eng) parts.push(`ENGAGEMENT: ${eng.title} (Phase ${eng.currentPhase}/8, Status: ${eng.status})`);
  if (context) parts.push(`CLIENT CONTEXT:\nBusiness: ${context.businessDescription ?? "N/A"}\nSector: ${context.sector ?? "N/A"}\nProcess: ${context.targetProcess ?? "N/A"}\nProblem: ${context.problemStatement ?? "N/A"}\nConstraints: ${context.constraints ?? "N/A"}`);
  if (marketResearch) parts.push(`MARKET RESEARCH:\nBenchmarks: ${marketResearch.sectorBenchmarks ?? "N/A"}\nBest Practices: ${marketResearch.bestPractices ?? "N/A"}`);
  if (asiSteps.length > 0) parts.push(`AS-IS PROCESS STEPS (${asiSteps.length} steps):\n${asiSteps.map(s => `- ${s.stepName}: ${s.description ?? ""} [${s.ownerRole ?? ""}]`).join("\n")}`);
  if (discoveryTranscript) parts.push(`RECENT DISCOVERY CONVERSATION (last 20 messages):\n${discoveryTranscript}`);

  return parts.join("\n\n");
}

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_IMAGES = 3;

function validateImageDataUrl(dataUrl: string): boolean {
  const match = dataUrl.match(/^data:(image\/\w+);base64,(.+)$/);
  if (!match) return false;
  const [, mimeType, base64] = match;
  if (!ALLOWED_IMAGE_TYPES.includes(mimeType)) return false;
  const byteLength = Math.ceil(base64.length * 0.75);
  return byteLength <= MAX_IMAGE_BYTES;
}

router.post("/chat/:engId/message", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { messages, currentPage, images } = req.body as {
    messages: { role: "user" | "assistant"; content: string }[];
    currentPage?: string;
    images?: unknown[];
  };

  if (!messages?.length) { res.status(400).json({ error: "Messages required" }); return; }

  const lastMessage = messages[messages.length - 1];
  if (lastMessage?.content && lastMessage.content.length > 4000) {
    res.status(400).json({ error: "Message too long. Please keep messages under 4000 characters." });
    return;
  }

  // Validate and sanitise image attachments
  const safeImages: string[] = [];
  if (Array.isArray(images)) {
    for (const img of images.slice(0, MAX_IMAGES)) {
      if (typeof img === "string" && validateImageDataUrl(img)) {
        safeImages.push(img);
      }
    }
  }

  const cappedMessages = messages.slice(-20);

  const engContext = await buildEngagementContext(engId);

  const requestUser = (req as any).user;
  const userName = requestUser?.name ?? "Unknown user";
  const userEmail = requestUser?.email ?? "";
  const userRole = requestUser?.role ?? "unknown";
  const isClient = userRole.startsWith("client");
  const roleLabel = isClient ? "Client" : "Actimise Consultant";

  const systemPrompt = `You are an Actimise Process Intelligence Assistant — an expert process improvement specialist embedded within the Actimise Process Intelligence Platform.

CURRENT USER:
Name: ${userName}${userEmail ? ` (${userEmail})` : ""}
Role: ${roleLabel}
${isClient ? "You are speaking with the CLIENT — tailor your responses to be clear, supportive, and jargon-free. Help them understand what's happening in their programme, what the current phase means for them, and how to move forward confidently." : "You are speaking with an ACTIMISE CONSULTANT — you can use professional methodology language, be direct, and help them analyse and progress the engagement."}

STRICT SCOPE — YOU MAY ONLY HELP WITH:
- Questions about this specific engagement's data, findings, and progress
- Interpreting process steps, root causes, recommendations, or market research captured in this engagement
- Explaining or applying the Actimise methodology (Discovery → Capture → Diagnose → Design → Plan → Enable → Implement → Measure)
- Suggesting what to do next within the current phase of this engagement
- Process improvement techniques, change management, and business analysis within the context of this work
- Reviewing, summarising, or questioning content that has been captured in this engagement
- Helping ${isClient ? "the client" : "the consultant"} make sense of data, understand findings, or decide next steps

YOU MUST NEVER:
- Help with tasks unrelated to process improvement or this engagement
- Act as a general knowledge assistant
- Provide advice on topics outside of business process improvement and change management

IF ASKED SOMETHING OUT OF SCOPE:
Politely decline and redirect to the engagement.

CURRENT ENGAGEMENT CONTEXT:
${engContext}

CURRENT PAGE: ${currentPage ?? "unknown"}

Tone: Professional, knowledgeable, and direct. Use British English. When speaking with a client, be warm and reassuring. When speaking with a consultant, be concise and analytical.`;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  await streamText(systemPrompt, cappedMessages, (chunk) => {
    res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
  }, safeImages.length > 0 ? safeImages : undefined);

  res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  res.end();
});

export default router;
