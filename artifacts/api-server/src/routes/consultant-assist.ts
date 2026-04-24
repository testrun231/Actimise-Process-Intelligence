import express, { Router } from "express";
import { db } from "@workspace/db";
import {
  clientContextTable,
  stakeholdersTable,
  baselineMetricsTable,
  discoverySessionsTable,
  discoveryMessagesTable,
  processStepsTable,
  processContextTable,
  captureSessionsTable,
  evidenceSourcesTable,
  evidenceConflictsTable,
  engagementsTable,
  captureGapsTable,
} from "@workspace/db";
import { eq, asc, and } from "drizzle-orm";
import { requireAuth, requireEngagementAccess, requireConsultant } from "../lib/auth";
import { generateText, openai } from "../lib/ai";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";
import { checkAiRateLimit } from "../lib/ai-rate-limit";

const router = Router();
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const CTX_FIELDS = [
  "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
  "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps",
  "processTrigger","processEndState","processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact",
  "programSponsor","accountableOwner","captureSessionCandidates","regulatoryContext","knownResistors",
  "integrationGaps","businessCaseReadiness","scopeInScope","scopeOutOfScope","scopeBoundaryNotes",
  "consultantSessionNotes","consultantSessionType","manuallyLockedFields","consultantResearchNotes",
  "websiteResearchSummary","websiteMismatchNote",
] as const;
const STAKEHOLDER_FIELDS = ["name","role"] as const;
const METRIC_FIELDS = ["metricName","currentValue","unit","notes"] as const;
const MSG_FIELDS = ["content"] as const;
const STEP_FIELDS = ["stepName","description","painPoints","inputs","outputs"] as const;
const SOURCE_FIELDS = ["sourceName","sourceType","notes"] as const;
const PROC_CONTEXT_FIELDS = [
  "processName","processDescription","caseObject","caseIdType","processTrigger","endState","successOutcome",
  "teamsInvolved","systemsInUse","knownPainPoints","normalPathSummary","exceptionPathSummary",
  "scopeBoundaries","inScope","outOfScope","evidenceGaps","complianceRequirements",
  "accountableOwner","missingRolesToInterview","missingSystemsToCapture","missingDocumentsToCollect",
] as const;

// ── POST /consultant-assist/:engId ─────────────────────────────────────────
// Consultant AI chat — knows all engagement data, helps identify gaps + suggests edits
router.post(
  "/consultant-assist/:engId",
  requireConsultant,
  express.json({ limit: "10mb" }),
  async (req, res): Promise<void> => {
    const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
    const { message, history } = req.body as {
      message: string;
      history?: { role: "user" | "assistant"; content: string }[];
    };

    if (!message?.trim()) { res.status(400).json({ error: "Message required" }); return; }
    if (message.length > 4000) { res.status(400).json({ error: "Message too long" }); return; }

    const limited = checkAiRateLimit(engId, req.user!.userId, req.user!.role);
    if (!limited) { res.status(429).json({ error: "Rate limit reached" }); return; }

    const [rawContext, rawStakeholders, rawMetrics, rawSessions, rawSrcRows, rawProcCtx, rawEngagement] = await Promise.all([
      db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
      db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId)),
      db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
      db.select().from(captureSessionsTable).where(eq(captureSessionsTable.engagementId, engId)),
      db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId)),
      db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)).limit(1),
      db.select().from(engagementsTable).where(eq(engagementsTable.id, engId)),
    ]);

    const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
    const stakeholders = decryptMany(rawStakeholders, STAKEHOLDER_FIELDS);
    const metrics = decryptMany(rawMetrics, METRIC_FIELDS);
    const evidenceSources = decryptMany(rawSrcRows, SOURCE_FIELDS);
    const procCtx = rawProcCtx[0] ? decryptFields(rawProcCtx[0], PROC_CONTEXT_FIELDS) : null;
    const engagement = rawEngagement[0] ?? null;

    const rawSteps = await db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis")))
      .orderBy(asc(processStepsTable.sortOrder));
    const steps = decryptMany(rawSteps, STEP_FIELDS);

    let discoveryTranscript = "";
    const [rawSession] = await db.select().from(discoverySessionsTable).where(eq(discoverySessionsTable.engagementId, engId));
    if (rawSession) {
      const msgs = await db.select().from(discoveryMessagesTable)
        .where(eq(discoveryMessagesTable.sessionId, rawSession.id))
        .orderBy(asc(discoveryMessagesTable.createdAt));
      const dec = decryptMany(msgs, MSG_FIELDS);
      discoveryTranscript = dec.map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n").slice(0, 3000);
    }

    const systemPrompt = `You are a senior Process Intelligence consultant working at Actimise. You are assisting another Actimise consultant or admin who is managing the "${engagement?.title ?? "this"}" engagement. Use British English throughout.

YOUR ROLE:
- Help identify what information is missing, unclear, or needs enriching across Discovery and Capture phases
- Suggest specific, practical questions the consultant should ask the client to fill gaps
- Help the consultant understand conflicts, inferred steps, and data quality issues
- Suggest specific field values or content the consultant could add or change
- Be concise, direct, and actionable — you are talking to a professional consultant, not the client

ENGAGEMENT DATA AVAILABLE TO YOU:
--- ENGAGEMENT CONTEXT ---
Process volume: ${(context as any)?.processVolume ?? "Not captured"}
Estimated cycle time: ${(context as any)?.estimatedCycleTime ?? "Not captured"}
Error/rework rate: ${(context as any)?.errorOrReworkRate ?? "Not captured"}
Regulatory context: ${(context as any)?.regulatoryContext ?? "Not captured"}
Programme sponsor: ${(context as any)?.programSponsor ?? "⚠️ Not identified"}
Process owner: ${(context as any)?.accountableOwner ?? "Not identified"}
Scope in scope: ${(context as any)?.scopeInScope ?? "⚠️ Not defined"}
Business case readiness: ${(context as any)?.businessCaseReadiness ?? "Unknown"}
${(context as any)?.consultantSessionNotes ? `Consultant session notes (treat as authoritative):\n${(context as any).consultantSessionNotes}` : ""}
${(context as any)?.consultantResearchNotes ? `Consultant research notes (treat as authoritative):\n${(context as any).consultantResearchNotes}` : ""}
${(context as any)?.sector && /financial|wealth|invest|insurance|mortgage|bank|ifa|fund|asset|lending|fintech|broker/i.test((context as any).sector ?? "") ? `
REGULATORY CONTEXT — FINANCIAL SERVICES:
This engagement is for an FCA-regulated firm. When answering consultant questions, apply UK financial services regulatory knowledge. Key frameworks relevant to operational processes in this sector:
- FCA Consumer Duty (PS22/9): firms must demonstrate good outcomes across four areas; consumer support is directly relevant to onboarding and complaint processes
- FCA DISP sourcebook: complaint handling SLAs (3-day acknowledgement, 8-week resolution)
- SMCR: named Senior Managers are personally accountable for process quality in their area
- FCA Operational Resilience: Important Business Services must be mapped and tested
- Money Laundering Regulations 2017: CDD/EDD obligations for KYC processes
- COBS 9: suitability documentation obligations for advice processes

When the consultant asks questions about gaps, risks, or what to establish, frame answers in terms of what would be defensible in an FCA supervisory visit or what a Head of Compliance would want to see documented.
` : ""}
--- DISCOVERY CONTEXT ---
${context ? JSON.stringify(context, null, 2) : "Not yet captured"}

--- STAKEHOLDERS (${stakeholders.length}) ---
${stakeholders.length > 0 ? stakeholders.map(s => `- ${(s as any).name} (${(s as any).role})`).join("\n") : "None captured"}

--- BASELINE METRICS (${metrics.length}) ---
${metrics.length > 0 ? metrics.map(m => `- ${(m as any).metricName}: ${(m as any).currentValue} ${(m as any).unit ?? ""}`).join("\n") : "None captured"}

--- CAPTURE PROCESS CONTEXT ---
${procCtx ? JSON.stringify(procCtx, null, 2) : "Not yet captured"}

--- CAPTURE SESSIONS (${rawSessions.length}) ---
${rawSessions.length > 0 ? rawSessions.map(s => `- ${s.name} (${s.type})`).join("\n") : "None"}

--- EVIDENCE SOURCES (${evidenceSources.length}) ---
${evidenceSources.length > 0 ? evidenceSources.map(s => `- ${(s as any).sourceName ?? "Source"} [${(s as any).sourceType ?? ""}]`).join("\n") : "None"}

--- PROCESS STEPS CAPTURED (${steps.length}) ---
${steps.length > 0 ? steps.slice(0, 20).map((s: any, i: number) => `${i + 1}. ${s.stepName} ${s.ownerRole ? `(owner: ${s.ownerRole})` : "(no owner)"} ${s.stepStatus === "inferred" ? "[INFERRED]" : ""}`).join("\n") : "No steps captured yet"}

--- CONSULTANT SESSION NOTES ---
Session type: ${(context as any)?.consultantSessionType ?? "Not recorded"}
Notes: ${(context as any)?.consultantSessionNotes ? (context as any).consultantSessionNotes.slice(0, 800) : "None recorded"}

--- CONSULTANT RESEARCH VALIDATION NOTES ---
${(context as any)?.consultantResearchNotes ? (context as any).consultantResearchNotes.slice(0, 800) : "None recorded"}

--- DISCOVERY TRANSCRIPT (excerpt) ---
${discoveryTranscript || "No discovery interview conducted yet"}

FORMAT GUIDANCE:
- When suggesting a specific update to a field, use this format: **UPDATE [field name]:** suggested content
- When recommending a question to ask the client, use this format: **ASK:** "question text"
- Keep responses focused and scannable. Use bullet points for lists of gaps or questions.
- For discovery-phase questions, focus on what the consultant needs before the session (not the client interview).

DRAFTING INSTRUCTION:
When a consultant asks you to draft an email to a client, write a meeting agenda, or summarise the current engagement status — produce a complete ready-to-use draft immediately. Do not ask clarifying questions first. Write the draft and offer to adjust it. Consultants are time-pressured and need a starting point, not a dialogue.`;

    const historyMessages = (Array.isArray(history) ? history.slice(-10) : []).map(h => ({
      role: h.role as "user" | "assistant",
      content: h.content,
    }));

    const response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: systemPrompt },
        ...historyMessages,
        { role: "user", content: message },
      ],
      temperature: 0.4,
      max_tokens: 1000,
    });

    const reply = response.choices[0]?.message?.content ?? "I could not generate a response.";
    res.json({ reply });
  }
);

// ── POST /consultant-assist/:engId/capture-gaps ────────────────────────────
// Analyse what key information is still missing from the Capture phase
router.post(
  "/consultant-assist/:engId/capture-gaps",
  requireConsultant,
  express.json({ limit: "2mb" }),
  async (req, res): Promise<void> => {
    const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

    const limited = checkAiRateLimit(engId, req.user!.userId, req.user!.role);
    if (!limited) { res.status(429).json({ error: "Rate limit reached" }); return; }

    const [rawCtx, rawProcCtx, rawSteps, rawSessions, rawSources, rawConflicts, rawDiscCtx, rawStakeholders] = await Promise.all([
      db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
      db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)).limit(1),
      db.select().from(processStepsTable).where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis"))).orderBy(asc(processStepsTable.sortOrder)),
      db.select().from(captureSessionsTable).where(eq(captureSessionsTable.engagementId, engId)),
      db.select().from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId)),
      db.select().from(evidenceConflictsTable).where(and(eq(evidenceConflictsTable.engagementId, engId))),
      db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
      db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId)),
    ]);

    const discoveryCtx = rawDiscCtx[0] ? decryptFields(rawDiscCtx[0], CTX_FIELDS) : null;
    const procCtx = rawProcCtx[0] ? decryptFields(rawProcCtx[0], PROC_CONTEXT_FIELDS) : null;
    const steps = decryptMany(rawSteps, STEP_FIELDS);
    const sources = decryptMany(rawSources, SOURCE_FIELDS);
    const stakeholders = decryptMany(rawStakeholders, STAKEHOLDER_FIELDS);

    const noOwner = rawSteps.filter(s => !(s as any).ownerRole).length;
    const noSystem = rawSteps.filter(s => !(s as any).systemTool).length;
    const noTiming = rawSteps.filter(s => !(s as any).handleTimeMinutes).length;
    const inferred = rawSteps.filter(s => (s as any).stepStatus === "inferred").length;
    const needsReview = rawSteps.filter(s => (s as any).stepStatus === "needs_review").length;
    const openConflicts = rawConflicts.filter(c => (c as any).status === "open").length;

    const prompt = `You are a senior Process Intelligence consultant reviewing the Capture phase data for a process improvement engagement. Identify what information is STILL MISSING that would be needed for a thorough, high-confidence process analysis and diagnosis.

DISCOVERY CONTEXT:
${JSON.stringify(discoveryCtx ?? "Not captured", null, 2)}

STAKEHOLDERS (${stakeholders.length}):
${stakeholders.map((s: any) => `- ${s.name} (${s.role})`).join("\n") || "None"}

CAPTURE PROCESS CONTEXT:
${JSON.stringify(procCtx ?? "Not yet filled", null, 2)}

PROCESS STEPS SUMMARY:
- Total steps captured: ${steps.length}
- Steps with no owner assigned: ${noOwner}
- Steps with no system/tool identified: ${noSystem}
- Steps with no timing data: ${noTiming}
- AI-inferred steps (not yet confirmed): ${inferred}
- Steps flagged as needing review: ${needsReview}
- Open conflicts/contradictions: ${openConflicts}

EVIDENCE SOURCES (${sources.length}):
${sources.length > 0 ? sources.map((s: any) => `- ${s.sourceName ?? "Unnamed"} [${s.sourceType ?? "unknown"}]`).join("\n") : "None uploaded"}

CAPTURE SESSIONS (${rawSessions.length}):
${rawSessions.length > 0 ? rawSessions.map(s => `- ${s.name} (${s.type}) — status: ${s.status}`).join("\n") : "No sessions recorded"}

Analyse what is MISSING or INSUFFICIENT for a comprehensive process intelligence analysis. Consider:
- Are all key process steps documented with enough detail?
- Are roles/owners identified for each step?
- Are the systems used at each step known?
- Are timing/volume/frequency data available?
- Are exception paths and edge cases captured?
- Are all the key people involved interviewed or considered?
- Is the process context (triggers, end states, KPIs) clear?
- Are there specific documents or system logs that should be collected?

Return valid JSON:
{
  "coverageScore": <integer 0-100>,
  "summary": "<2-3 sentences: overall capture completeness and what it means for the next phase>",
  "gaps": [
    {
      "area": "<e.g. 'Step Ownership', 'Exception Paths', 'Timing & Volume Data', 'Systems Documentation', 'Key Interview Missing', 'Process Triggers'>",
      "severity": "<critical | high | medium | low>",
      "gapDescription": "<1-2 sentences: what is missing and why it matters>",
      "questionsToAsk": ["<specific question to ask the client or stakeholder>", "..."]
    }
  ]
}

Focus only on genuine, actionable gaps. Order gaps by severity. Do not flag things already adequately captured.`;

    const raw = await generateText(
      "You are a process improvement consultant assessing capture completeness. Return only valid JSON.",
      prompt
    );

    let gapData: Record<string, unknown> = {};
    try {
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) gapData = JSON.parse(match[0]);
    } catch {
      res.status(500).json({ error: "Failed to parse gap analysis" });
      return;
    }

    // Part 4B: Upsert each gap from capture-gap analysis into captureGapsTable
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
            discoveredFrom: "capture_gap_analysis",
            sortOrder: i,
          } as any, GAP_FIELDS_ENC)
        );
      } else {
        // Update severity if escalated
        const severityOrder: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
        const existingRow = existing[0] as any;
        if ((severityOrder[g.severity] ?? 0) > (severityOrder[existingRow.severity ?? "low"] ?? 0)) {
          await db.update(captureGapsTable)
            .set({ severity: g.severity })
            .where(eq(captureGapsTable.id, existingRow.id));
        }
      }
    }

    res.json(gapData);
  }
);

export default router;
