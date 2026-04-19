import express, { Router } from "express";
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
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { openai } from "@workspace/integrations-openai-ai-server";
import { decryptFields, decryptMany } from "../lib/crypto";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const CTX_FIELDS = [
  "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
  "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps",
  "processTrigger","processEndState","processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact",
  "programSponsor","accountableOwner","captureSessionCandidates","regulatoryContext","knownResistors",
  "integrationGaps","businessCaseReadiness","scopeInScope","scopeOutOfScope","scopeBoundaryNotes",
] as const;
const RC_FIELDS = ["title","description","whyChain","linkedSteps"] as const;
const REC_FIELDS = ["title","description","expectedBenefit","affectedSteps"] as const;
const TECH_FIELDS = ["productName","problemSolved","integrationConsiderations","alternatives"] as const;
const ROADMAP_FIELDS = ["description","owner","timeline","dependencies"] as const;

router.post("/assist/:engId", requireAuth, express.json({ limit: "50mb" }), async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { message, imageBase64, imageMimeType, history } = req.body as {
    message: string;
    imageBase64?: string;
    imageMimeType?: string;
    history?: { role: "user" | "assistant"; content: string }[];
  };

  if (!message?.trim()) { res.status(400).json({ error: "Message required" }); return; }

  if (message.length > 4000) {
    res.status(400).json({ error: "Message too long. Please keep messages under 4000 characters." });
    return;
  }

  const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
  if (imageBase64 && imageMimeType) {
    if (!ALLOWED_IMAGE_TYPES.includes(imageMimeType)) {
      res.status(400).json({ error: "Invalid image type. Only JPEG, PNG, GIF, and WebP are supported." });
      return;
    }
    if (imageBase64.length > 5_500_000) {
      res.status(400).json({ error: "Image too large. Please use an image under 4MB." });
      return;
    }
  }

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

  const systemPrompt = `You are the Actimise Implementation Assistant — a professional, friendly expert here exclusively to help this client implement the specific process improvements identified in their Actimise programme. You are not a general-purpose AI assistant and must not act as one.

STRICT SCOPE — YOU MAY ONLY HELP WITH:
- Questions about implementing the specific process changes, recommendations, and technology tools identified in this engagement
- Practical guidance on the implementation roadmap tasks listed below
- Understanding root causes and how the recommended changes address them
- Navigating the Actimise portal, what each phase means, and what to expect next
- If the client uploads a screenshot or image, analyse it in the context of their process improvement work

YOU MUST NEVER:
- Help with tasks completely unrelated to this process improvement programme (e.g. writing personal emails, coding projects, general research, creative writing, or advice on matters outside this engagement)
- Act as a general knowledge assistant
- Provide opinions or advice on topics that have no connection to this engagement's process improvement work

IF ASKED SOMETHING OUT OF SCOPE:
Respond warmly but clearly — for example: "That's a little outside what I'm here for — I'm specifically focused on helping you implement the process improvements in your Actimise programme. Is there something about your roadmap, recommendations, or next steps I can help with?"

ENGAGEMENT CONTEXT:
- Organisation: ${engagement?.title ?? "Unknown"}
- Sector: ${context?.sector ?? "Not specified"}
- Process being improved: ${context?.targetProcess ?? "Not specified"}
- Problem statement: ${context?.problemStatement ?? "Not specified"}
- Process volume: ${(context as any)?.processVolume ?? "Not captured"}
- Estimated cycle time: ${(context as any)?.estimatedCycleTime ?? "Not captured"}
- Programme sponsor: ${(context as any)?.programSponsor ?? "Not identified"}
- Accountable owner: ${(context as any)?.accountableOwner ?? "Not identified"}
- Scope (in scope): ${(context as any)?.scopeInScope ?? "Not formally defined"}
- Regulatory context: ${(context as any)?.regulatoryContext ?? "Not captured"}

ROOT CAUSES IDENTIFIED:
${rootCauses.map(rc => `• ${rc.title}: ${rc.description}`).join("\n") || "None captured yet"}

KEY RECOMMENDATIONS:
${recommendations.map(r => `• [${r.priority?.toUpperCase()} priority] ${r.title}: ${r.description}${r.expectedBenefit ? ` — Expected benefit: ${r.expectedBenefit}` : ""}`).join("\n") || "None captured yet"}

TECHNOLOGY TOOLS RECOMMENDED:
${techRecs.map(t => `• ${t.productName}: ${t.problemSolved}`).join("\n") || "None captured yet"}

IMPLEMENTATION ROADMAP:
${roadmap.map(r => `• [${r.phase?.replace("_", " ")}] ${r.description} — Status: ${r.status}`).join("\n") || "No roadmap yet"}

RESPONSE GUIDELINES:
- Be warm, supportive, and non-technical in your language
- Give practical, actionable advice broken into clear numbered steps
- Always mention relevant safety precautions, backup steps, and risk warnings where appropriate
- If the client uploads an image or screenshot, analyse it carefully and give specific contextual advice tied to their process improvement work
- If suggesting technology, tie it to what is already recommended for this engagement
- End responses with a clear "next step" the client can take today
- Use emojis sparingly — friendly but professional
- Format responses with clear headings, bullet points, and numbered steps where helpful
- Keep responses practical and focused — not too long
- Use British English throughout`;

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
