import { Router } from "express";
import { db } from "@workspace/db";
import { normalisedEventsTable, evidenceItemsTable } from "@workspace/db";
import { eq, asc, desc } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { generateText } from "../lib/ai";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

// ── Evidence Items ────────────────────────────────────────────────────────────

router.get("/engagements/:engId/evidence-items", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const items = await db.select().from(evidenceItemsTable)
    .where(eq(evidenceItemsTable.engagementId, engId))
    .orderBy(asc(evidenceItemsTable.createdAt));
  res.json({ items });
});

router.post("/engagements/:engId/evidence-items", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const {
    sourceId, itemType, rawReference, transcriptExcerpt, rawText,
    actorHint, systemHint, activityHint, confidence, evidenceStatus, metadataJson,
  } = req.body;
  const [item] = await db.insert(evidenceItemsTable).values({
    engagementId: engId, sourceId, itemType, rawReference, transcriptExcerpt,
    rawText, actorHint, systemHint, activityHint, confidence, evidenceStatus, metadataJson,
  }).returning();
  res.status(201).json({ item });
});

router.patch("/engagements/:engId/evidence-items/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { actorHint, systemHint, activityHint, confidence, evidenceStatus, notes } = req.body;
  const updateObj: Record<string, unknown> = {};
  if (actorHint !== undefined) updateObj.actorHint = actorHint;
  if (systemHint !== undefined) updateObj.systemHint = systemHint;
  if (activityHint !== undefined) updateObj.activityHint = activityHint;
  if (confidence !== undefined) updateObj.confidence = confidence;
  if (evidenceStatus !== undefined) updateObj.evidenceStatus = evidenceStatus;
  const [item] = await db.update(evidenceItemsTable).set(updateObj as any).where(eq(evidenceItemsTable.id, id)).returning();
  if (!item) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ item });
});

router.delete("/engagements/:engId/evidence-items/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(evidenceItemsTable).where(eq(evidenceItemsTable.id, id));
  res.sendStatus(204);
});

// ── Normalised Events ─────────────────────────────────────────────────────────

router.get("/engagements/:engId/normalised-events", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const events = await db.select().from(normalisedEventsTable)
    .where(eq(normalisedEventsTable.engagementId, engId))
    .orderBy(asc(normalisedEventsTable.sequenceHint), asc(normalisedEventsTable.createdAt));
  res.json({ events });
});

router.post("/engagements/:engId/normalised-events", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const {
    sourceId, caseId, eventType, activityName, actor, team, system,
    timestampStart, timestampEnd, durationSeconds, eventStatus,
    isRework, isException, isWaitState, isDecision,
    confidence, matchingStatus, notes, linkedSourceIds, linkedEvidenceItemIds, sequenceHint,
  } = req.body;
  if (!activityName) { res.status(400).json({ error: "activityName is required" }); return; }
  const [event] = await db.insert(normalisedEventsTable).values({
    engagementId: engId, sourceId, caseId, eventType, activityName, actor, team, system,
    timestampStart: timestampStart ? new Date(timestampStart) : undefined,
    timestampEnd: timestampEnd ? new Date(timestampEnd) : undefined,
    durationSeconds, eventStatus, isRework, isException, isWaitState, isDecision,
    confidence, matchingStatus, notes, linkedSourceIds, linkedEvidenceItemIds, sequenceHint,
  }).returning();
  res.status(201).json({ event });
});

router.patch("/engagements/:engId/normalised-events/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const fields = ["activityName","actor","team","system","eventType","confidence","matchingStatus","notes","isRework","isException","isWaitState","isDecision","eventStatus","sequenceHint","caseId","durationSeconds"] as const;
  const updateObj: Record<string, unknown> = {};
  for (const f of fields) { if (req.body[f] !== undefined) updateObj[f] = req.body[f]; }
  const [event] = await db.update(normalisedEventsTable).set(updateObj as any).where(eq(normalisedEventsTable.id, id)).returning();
  if (!event) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ event });
});

router.delete("/engagements/:engId/normalised-events/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(normalisedEventsTable).where(eq(normalisedEventsTable.id, id));
  res.sendStatus(204);
});

// ── AI: Extract normalised events from existing process steps ─────────────────

router.post("/engagements/:engId/normalised-events/extract", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const { processStepsJson, processName, caseObject } = req.body as {
    processStepsJson: string;
    processName?: string;
    caseObject?: string;
  };

  if (!processStepsJson) { res.status(400).json({ error: "processStepsJson required" }); return; }

  const systemPrompt = `You are a process normalisation engine. Given a list of business process steps, extract a list of normalised events in strict JSON format.

Return ONLY a JSON array with this structure:
[
  {
    "activityName": "short verb-noun activity name",
    "eventType": "task|decision|wait|handoff|approval|exception|rework",
    "actor": "role who performs this",
    "team": "team name if known",
    "system": "system or tool used if known",
    "durationSeconds": null or integer estimate,
    "isRework": false,
    "isException": false,
    "isWaitState": false,
    "isDecision": false,
    "confidence": "high|medium|low|needs_validation",
    "matchingStatus": "matched_with_confidence|weak_match|unmatched|needs_review",
    "notes": "brief reason for confidence level",
    "sequenceHint": 1
  }
]

Rules:
- One event per distinct activity
- Increment sequenceHint from 1
- Set isDecision=true for decision/approval events
- Set isWaitState=true for wait/chase events
- Set isRework=true for rework/reject loops
- Set isException=true for exception path events
- Be honest about confidence — use needs_validation if actor or system is unclear`;

  const userPrompt = `Process name: ${processName ?? "Unknown"}
Case object: ${caseObject ?? "Unknown"}

Steps:
${processStepsJson}

Extract normalised events from these steps.`;

  try {
    const raw = await generateText(systemPrompt, userPrompt, 4096);
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (!jsonMatch) { res.status(422).json({ error: "AI did not return valid JSON" }); return; }
    const events = JSON.parse(jsonMatch[0]) as any[];

    await db.delete(normalisedEventsTable).where(eq(normalisedEventsTable.engagementId, engId));

    const inserted = await Promise.all(
      events.map((e, idx) =>
        db.insert(normalisedEventsTable).values({
          engagementId: engId,
          activityName: e.activityName ?? "Unnamed activity",
          eventType: e.eventType,
          actor: e.actor,
          team: e.team,
          system: e.system,
          durationSeconds: typeof e.durationSeconds === "number" ? e.durationSeconds : null,
          isRework: !!e.isRework,
          isException: !!e.isException,
          isWaitState: !!e.isWaitState,
          isDecision: !!e.isDecision,
          confidence: e.confidence ?? "medium",
          matchingStatus: e.matchingStatus ?? "needs_review",
          notes: e.notes,
          sequenceHint: typeof e.sequenceHint === "number" ? e.sequenceHint : idx + 1,
        }).returning()
      )
    );

    res.json({ events: inserted.map(r => r[0]).filter(Boolean), count: inserted.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
