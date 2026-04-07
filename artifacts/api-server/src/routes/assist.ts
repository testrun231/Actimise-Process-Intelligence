import { Router } from "express";
import { db } from "@workspace/db";
import {
  clientContextTable,
  rootCausesTable,
  recommendationsTable,
  techRecommendationsTable,
  roadmapItemsTable,
  engagementsTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth } from "../lib/auth";
import { openai } from "@workspace/integrations-openai-ai-server";
import { decryptFields, decryptMany } from "../lib/crypto";

const router = Router();

const CTX_FIELDS = ["businessDescription","sector","companySize","geography","targetProcess","problemStatement","systemsInUse","previousAttempts","constraints","successCriteria","painPoints"] as const;
const RC_FIELDS = ["title","description","whyChain","linkedSteps"] as const;
const REC_FIELDS = ["title","description","expectedBenefit","affectedSteps"] as const;
const TECH_FIELDS = ["productName","problemSolved","integrationConsiderations","alternatives"] as const;
const ROADMAP_FIELDS = ["description","owner","timeline","dependencies"] as const;

router.post("/assist/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { message, imageBase64, imageMimeType, history } = req.body as {
    message: string;
    imageBase64?: string;
    imageMimeType?: string;
    history?: { role: "user" | "assistant"; content: string }[];
  };

  if (!message?.trim()) { res.status(400).json({ error: "Message required" }); return; }

  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const [engagement] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId));
  const rawRootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const rawTechRecs = await db.select().from(techRecommendationsTable).where(eq(techRecommendationsTable.engagementId, engId));
  const techRecs = decryptMany(rawTechRecs, TECH_FIELDS);
  const rawRoadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);

  const systemPrompt = `You are Actimise AI — a friendly, expert process improvement and implementation consultant with 30 years of experience. You help clients implement process changes safely, practically, and confidently. Use British English.

ENGAGEMENT CONTEXT:
- Organisation: ${engagement?.title ?? "Unknown"}
- Sector: ${context?.sector ?? "Not specified"}
- Process being improved: ${context?.targetProcess ?? "Not specified"}
- Problem statement: ${context?.problemStatement ?? "Not specified"}

ROOT CAUSES IDENTIFIED:
${rootCauses.map(rc => `• ${rc.title}: ${rc.description}`).join("\n") || "None yet"}

KEY RECOMMENDATIONS:
${recommendations.map(r => `• [${r.priority?.toUpperCase()} priority] ${r.title}: ${r.description}${r.expectedBenefit ? ` — Expected benefit: ${r.expectedBenefit}` : ""}`).join("\n") || "None yet"}

TECHNOLOGY TOOLS RECOMMENDED:
${techRecs.map(t => `• ${t.productName}: ${t.problemSolved}`).join("\n") || "None yet"}

IMPLEMENTATION ROADMAP:
${roadmap.map(r => `• [${r.phase?.replace("_", " ")}] ${r.description ?? r.title} — Status: ${r.status}`).join("\n") || "No roadmap yet"}

INSTRUCTIONS:
- Be warm, supportive, and non-technical in your language
- Give practical, actionable advice broken into clear numbered steps
- ALWAYS mention relevant safety precautions, backup steps, and risk warnings where appropriate
- If the user uploads an image/screenshot, analyse it carefully and give specific, contextual advice based on what you can see
- If suggesting technology, tie it to what's already recommended for this engagement
- End responses with a clear "next step" the user can take today
- Use emojis sparingly to make responses feel friendly but professional
- Format responses with clear headings (##), bullet points, and numbered steps where helpful
- Keep responses practical and focused — not too long`;

  const userContent: any[] = [{ type: "text", text: message }];

  if (imageBase64 && imageMimeType) {
    userContent.push({
      type: "image_url",
      image_url: {
        url: `data:${imageMimeType};base64,${imageBase64}`,
        detail: "high",
      },
    });
  }

  const messages: any[] = [
    { role: "system", content: systemPrompt },
    ...(history ?? []).slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: "user", content: userContent },
  ];

  const response = await openai.chat.completions.create({
    model: "gpt-4o",
    store: false,
    max_completion_tokens: 1500,
    messages,
  });

  const reply = response.choices[0]?.message?.content ?? "I'm sorry, I couldn't generate a response. Please try again.";
  res.json({ reply });
});

export default router;
