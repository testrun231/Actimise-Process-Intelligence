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
import { requireAuth } from "../lib/auth";
import { streamText } from "../lib/ai";
import { decryptFields, decryptMany } from "../lib/crypto";

const router = Router();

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

router.post("/chat/:engId/message", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { messages, currentPage } = req.body as {
    messages: { role: "user" | "assistant"; content: string }[];
    currentPage?: string;
  };

  if (!messages?.length) { res.status(400).json({ error: "Messages required" }); return; }

  const engContext = await buildEngagementContext(engId);

  const systemPrompt = `You are an expert process improvement consultant assistant embedded in the Actimise Process Intelligence Platform. You are helping a consultant work through an engagement.

CURRENT CONTEXT:
${engContext}

CURRENT PAGE: ${currentPage ?? "unknown"}

Your role:
- Answer questions about the engagement, process, or methodology
- Help interpret data and provide insights
- Suggest next steps based on the current phase
- Explain Actimise methodology (Discovery → Capture → Diagnose → Design → Plan → Enable → Implement → Measure)
- Be concise but thorough
- If you don't know something specific to this engagement, say so clearly
- You have full context of what has been captured so far`;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  await streamText(systemPrompt, messages, (chunk) => {
    res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
  });

  res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  res.end();
});

export default router;
