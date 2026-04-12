import { Router } from "express";
import { db } from "@workspace/db";
import {
  tracesTable,
  traceStepInstancesTable,
  variantsTable,
  normalisedEventsTable,
  processStepsTable,
  processContextTable,
  evidenceConflictsTable,
} from "@workspace/db";
import { eq, and, asc, desc } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { generateText } from "../lib/ai";
import { decryptFields } from "../lib/crypto";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const PROC_CTX_FIELDS = ["processName", "caseObject", "processTrigger", "endState"] as const;

// ── GET traces for engagement ─────────────────────────────────────────────────
router.get("/capture/:engId/traces", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement ID" }); return; }

  const traces = await db.select().from(tracesTable)
    .where(eq(tracesTable.engagementId, engId))
    .orderBy(desc(tracesTable.createdAt));

  // Optionally load step instances if requested
  const includeSteps = req.query.includeSteps === "true";
  if (!includeSteps) {
    res.json({ traces });
    return;
  }

  const allStepInstances = await db.select().from(traceStepInstancesTable)
    .where(eq(traceStepInstancesTable.engagementId, engId))
    .orderBy(asc(traceStepInstancesTable.sequenceNumber));

  const stepsByTrace = allStepInstances.reduce<Record<number, typeof allStepInstances>>((acc, step) => {
    if (!acc[step.traceId]) acc[step.traceId] = [];
    acc[step.traceId].push(step);
    return acc;
  }, {});

  res.json({ traces: traces.map(t => ({ ...t, steps: stepsByTrace[t.id] ?? [] })) });
});

// ── GET single trace with step instances ──────────────────────────────────────
router.get("/capture/:engId/traces/:traceId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  const traceId = parseInt(req.params.traceId as string, 10);
  if (isNaN(engId) || isNaN(traceId)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [trace] = await db.select().from(tracesTable)
    .where(and(eq(tracesTable.id, traceId), eq(tracesTable.engagementId, engId)));
  if (!trace) { res.status(404).json({ error: "Trace not found" }); return; }

  const steps = await db.select().from(traceStepInstancesTable)
    .where(eq(traceStepInstancesTable.traceId, traceId))
    .orderBy(asc(traceStepInstancesTable.sequenceNumber));

  res.json({ trace: { ...trace, steps } });
});

// ── POST create trace manually ────────────────────────────────────────────────
router.post("/capture/:engId/traces", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement ID" }); return; }

  const {
    caseId, traceType = "observed", pathType = "main_path", notes,
    confidence = "medium", isPrimaryPathCandidate = false,
  } = req.body as any;

  const [trace] = await db.insert(tracesTable).values({
    engagementId: engId,
    caseId,
    traceType,
    pathType,
    notes,
    confidence,
    isPrimaryPathCandidate,
  }).returning();

  res.status(201).json({ trace });
});

// ── PATCH update trace ────────────────────────────────────────────────────────
router.patch("/capture/:engId/traces/:traceId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  const traceId = parseInt(req.params.traceId as string, 10);
  if (isNaN(engId) || isNaN(traceId)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const { pathType, notes, confidence, isPrimaryPathCandidate, variantId } = req.body as any;
  const updateData: Record<string, any> = {};
  if (pathType !== undefined) updateData.pathType = pathType;
  if (notes !== undefined) updateData.notes = notes;
  if (confidence !== undefined) updateData.confidence = confidence;
  if (isPrimaryPathCandidate !== undefined) updateData.isPrimaryPathCandidate = isPrimaryPathCandidate;
  if (variantId !== undefined) updateData.variantId = variantId;

  const [updated] = await db.update(tracesTable)
    .set(updateData)
    .where(and(eq(tracesTable.id, traceId), eq(tracesTable.engagementId, engId)))
    .returning();

  if (!updated) { res.status(404).json({ error: "Trace not found" }); return; }
  res.json({ trace: updated });
});

// ── DELETE trace ──────────────────────────────────────────────────────────────
router.delete("/capture/:engId/traces/:traceId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  const traceId = parseInt(req.params.traceId as string, 10);
  if (isNaN(engId) || isNaN(traceId)) { res.status(400).json({ error: "Invalid ID" }); return; }

  await db.delete(traceStepInstancesTable).where(eq(traceStepInstancesTable.traceId, traceId));
  await db.delete(tracesTable)
    .where(and(eq(tracesTable.id, traceId), eq(tracesTable.engagementId, engId)));
  res.json({ ok: true });
});

// ── POST auto-form traces from normalisedEvents ───────────────────────────────
// Groups normalisedEvents by caseId, creates one Trace per unique case,
// and creates TraceStepInstances from the ordered events.
router.post("/capture/:engId/traces/form", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement ID" }); return; }

  const events = await db.select().from(normalisedEventsTable)
    .where(eq(normalisedEventsTable.engagementId, engId))
    .orderBy(asc(normalisedEventsTable.sequenceHint));

  if (!events.length) {
    res.status(400).json({ error: "No normalised events available to form traces from" });
    return;
  }

  // Group events by caseId (null caseIds go into a shared "observed" trace)
  const byCaseId = new Map<string, typeof events>();
  for (const ev of events) {
    const key = ev.caseId ?? "_shared_";
    if (!byCaseId.has(key)) byCaseId.set(key, []);
    byCaseId.get(key)!.push(ev);
  }

  // Only create traces for cases that have at least 2 events
  const validCases = [...byCaseId.entries()].filter(([, evs]) => evs.length >= 2);
  if (!validCases.length) {
    // Create a single reconstructed trace from all events
    validCases.push(["_all_", events]);
  }

  // Delete existing auto-formed traces (keep manually created ones)
  await db.delete(tracesTable)
    .where(and(eq(tracesTable.engagementId, engId), eq(tracesTable.traceType, "observed")));

  const createdTraces: any[] = [];

  for (const [caseId, caseEvents] of validCases) {
    // Determine path type from event flags
    const hasRework = caseEvents.some(e => e.isRework);
    const hasException = caseEvents.some(e => e.isException);
    const pathType = hasException ? "exception_path" : hasRework ? "rework_loop" : "main_path";

    // Timing
    const sorted = [...caseEvents].sort((a, b) => {
      if (a.timestampStart && b.timestampStart) return new Date(a.timestampStart).getTime() - new Date(b.timestampStart).getTime();
      return (a.sequenceHint ?? 0) - (b.sequenceHint ?? 0);
    });
    const startTime = sorted[0]?.timestampStart ?? null;
    const endTime = sorted[sorted.length - 1]?.timestampEnd ?? null;
    const durationSeconds = startTime && endTime
      ? Math.round((new Date(endTime).getTime() - new Date(startTime).getTime()) / 1000)
      : null;

    const [trace] = await db.insert(tracesTable).values({
      engagementId: engId,
      caseId: caseId === "_shared_" || caseId === "_all_" ? null : caseId,
      traceType: caseId === "_all_" ? "reconstructed" : "observed",
      pathType,
      startTime: startTime ? new Date(startTime) : undefined,
      endTime: endTime ? new Date(endTime) : undefined,
      durationSeconds: durationSeconds ?? undefined,
      confidence: "medium",
      stepCount: caseEvents.length,
      reworkCount: caseEvents.filter(e => e.isRework).length,
      exceptionCount: caseEvents.filter(e => e.isException).length,
      waitStateCount: caseEvents.filter(e => e.isWaitState).length,
      decisionCount: caseEvents.filter(e => e.isDecision).length,
      sourceNormalisedEventIds: caseEvents.map(e => e.id),
    }).returning();

    // Create step instances
    const stepInstances = sorted.map((ev, idx) => ({
      traceId: trace.id,
      engagementId: engId,
      sequenceNumber: idx + 1,
      label: ev.activityName,
      actorRole: ev.team ?? ev.actor ?? undefined,
      actorName: ev.actor ?? undefined,
      systemName: ev.system ?? undefined,
      startTime: ev.timestampStart ? new Date(ev.timestampStart) : undefined,
      endTime: ev.timestampEnd ? new Date(ev.timestampEnd) : undefined,
      activeDurationSeconds: ev.durationSeconds ?? undefined,
      isDecision: ev.isDecision ?? false,
      isRework: ev.isRework ?? false,
      isException: ev.isException ?? false,
      isWaitState: ev.isWaitState ?? false,
      linkedNormalisedEventId: ev.id,
      sourceType: "observed" as const,
      confidence: (ev.confidence as string) ?? "medium",
      notes: ev.notes ?? undefined,
    }));

    if (stepInstances.length) {
      await db.insert(traceStepInstancesTable).values(stepInstances);
    }

    createdTraces.push({ ...trace, stepCount: stepInstances.length });
  }

  res.json({
    ok: true,
    tracesFormed: createdTraces.length,
    traces: createdTraces,
  });
});

// ── GET variants for engagement ───────────────────────────────────────────────
router.get("/capture/:engId/variants", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement ID" }); return; }

  const variants = await db.select().from(variantsTable)
    .where(eq(variantsTable.engagementId, engId))
    .orderBy(desc(variantsTable.frequency));

  res.json({ variants });
});

// ── POST cluster traces into variants ────────────────────────────────────────
// Groups traces by pathType, computes aggregate statistics, creates/replaces variants.
router.post("/capture/:engId/variants/cluster", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement ID" }); return; }

  const [traces, rawCtx] = await Promise.all([
    db.select().from(tracesTable).where(eq(tracesTable.engagementId, engId)),
    db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)),
  ]);

  if (!traces.length) {
    res.status(400).json({ error: "No traces available to cluster. Form traces first." });
    return;
  }

  const ctx = rawCtx[0] ? decryptFields(rawCtx[0], PROC_CTX_FIELDS) : null;
  const totalTraces = traces.length;

  // Group traces by pathType
  const byPathType = new Map<string, typeof traces>();
  for (const t of traces) {
    const key = t.pathType ?? "main_path";
    if (!byPathType.has(key)) byPathType.set(key, []);
    byPathType.get(key)!.push(t);
  }

  // Delete existing variants (replace on cluster)
  await db.delete(variantsTable).where(eq(variantsTable.engagementId, engId));
  // Unlink all traces from variants
  await db.update(tracesTable).set({ variantId: null }).where(eq(tracesTable.engagementId, engId));

  const PATH_TYPE_NAMES: Record<string, string> = {
    main_path: "Main Path",
    exception_path: "Exception Path",
    rework_loop: "Rework Loop",
    escalation_path: "Escalation Path",
    abandoned_path: "Abandoned Path",
    approval_heavy_path: "Approval-Heavy Path",
    wait_state_path: "Wait-State Path",
  };

  const createdVariants: any[] = [];

  for (const [pathType, pathTraces] of byPathType.entries()) {
    const count = pathTraces.length;
    const frequency = count / totalTraces;

    const avgCycleTime = pathTraces.filter(t => t.durationSeconds).reduce((sum, t) => sum + (t.durationSeconds ?? 0), 0) / Math.max(1, pathTraces.filter(t => t.durationSeconds).length);
    const avgRework = pathTraces.reduce((sum, t) => sum + (t.reworkCount ?? 0), 0) / count;
    const avgException = pathTraces.reduce((sum, t) => sum + (t.exceptionCount ?? 0), 0) / count;

    const name = PATH_TYPE_NAMES[pathType] ?? pathType;
    const description = pathType === "main_path"
      ? `The standard path followed by ${Math.round(frequency * 100)}% of ${ctx?.caseObject ?? "cases"}. This is the nominal flow.`
      : `${name} — affects ${Math.round(frequency * 100)}% of ${ctx?.caseObject ?? "cases"}.`;

    const [variant] = await db.insert(variantsTable).values({
      engagementId: engId,
      name,
      description,
      pathType,
      frequency,
      caseCount: count,
      avgCycleTimeSeconds: avgCycleTime > 0 ? Math.round(avgCycleTime) : undefined,
      avgReworkCount: avgRework,
      avgExceptionCount: avgException,
      traceIds: pathTraces.map(t => t.id),
      confidence: count >= 3 ? "high" : count >= 2 ? "medium" : "low",
      diffFromMainPath: pathType !== "main_path"
        ? `Deviates from main path due to ${pathType.replace(/_/g, " ")} conditions.`
        : undefined,
    }).returning();

    // Link traces to this variant
    for (const t of pathTraces) {
      await db.update(tracesTable)
        .set({ variantId: variant.id, isPrimaryPathCandidate: pathType === "main_path" })
        .where(eq(tracesTable.id, t.id));
    }

    const maturityScore = count >= 4 ? 3 : count >= 2 ? 2 : 1;
    const maturityLabel = count >= 4
      ? "High — well-evidenced path"
      : count >= 2
        ? "Medium — partially evidenced"
        : "Low — single case only";
    createdVariants.push({ ...variant, traceCount: count, maturityScore, maturityLabel });
  }

  res.json({ ok: true, variants: createdVariants });
});

// ── POST AI-generate variant analysis narrative ────────────────────────────────
router.post("/capture/:engId/variants/analyse", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement ID" }); return; }

  const [variants, rawCtx, steps] = await Promise.all([
    db.select().from(variantsTable).where(eq(variantsTable.engagementId, engId)).orderBy(desc(variantsTable.frequency)),
    db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)),
    db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis"))),
  ]);

  const ctx = rawCtx[0] ? decryptFields(rawCtx[0], PROC_CTX_FIELDS) : null;

  if (!variants.length) {
    res.status(400).json({ error: "No variants found. Run clustering first." });
    return;
  }

  const variantsSummary = variants.map(v =>
    `- **${v.name}** (${Math.round((v.frequency ?? 0) * 100)}% of cases, ${v.caseCount} cases): ${v.description ?? ""}`
  ).join("\n");

  const systemPrompt = `You are an expert process analyst generating a variant analysis narrative for a business process intelligence platform. Be precise, professional, and insight-driven. British English. No fluff.`;

  const userPrompt = `Process: ${ctx?.processName ?? "Unknown process"}
Case object: ${ctx?.caseObject ?? "case"}

Identified variants:
${variantsSummary}

Total process steps captured: ${steps.length}

Write a concise variant analysis narrative (3–5 paragraphs) covering:
1. What the main path looks like and how confident we are in it
2. What the exception/rework variants reveal about process fragility  
3. What the variant distribution tells us about the process's hidden complexity
4. Key diagnostic questions the variants raise (what we still need to understand)

Be specific and analytical. Reference the variants by name. Do not pad. British English.`;

  const narrative = await generateText(systemPrompt, userPrompt, 600);

  res.json({ narrative });
});

// ── GET canonical step statistics (aggregated from trace step instances) ─────
router.get("/capture/:engId/canonical-step-stats", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement ID" }); return; }

  const [allStepInstances, allTraces, allSteps, allConflicts] = await Promise.all([
    db.select().from(traceStepInstancesTable).where(eq(traceStepInstancesTable.engagementId, engId)),
    db.select().from(tracesTable).where(eq(tracesTable.engagementId, engId)),
    db.select().from(processStepsTable)
      .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis"))),
    db.select().from(evidenceConflictsTable).where(eq(evidenceConflictsTable.engagementId, engId)),
  ]);

  const totalTraces = Math.max(allTraces.length, 1);

  // Group trace step instances by canonicalStepKey
  const byKey = new Map<string, typeof allStepInstances>();
  for (const si of allStepInstances) {
    const key = si.canonicalStepKey ?? si.label ?? "unknown";
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key)!.push(si);
  }

  // Also gather stats from raw process steps for steps not in traces
  const stepsByKey = new Map<string, typeof allSteps>();
  for (const s of allSteps) {
    const key = s.canonicalStepKey ?? s.stepName ?? "unknown";
    if (!stepsByKey.has(key)) stepsByKey.set(key, []);
    stepsByKey.get(key)!.push(s);
  }

  const allKeys = new Set([...byKey.keys(), ...stepsByKey.keys()]);
  const stats: Record<string, any> = {};

  for (const key of allKeys) {
    const instances = byKey.get(key) ?? [];
    const rawSteps = stepsByKey.get(key) ?? [];

    // Actor distribution from trace instances + raw steps
    const actorCounts: Record<string, number> = {};
    for (const si of instances) {
      if (si.actorRole) actorCounts[si.actorRole] = (actorCounts[si.actorRole] ?? 0) + 1;
    }
    for (const s of rawSteps) {
      const role = s.swimlane ?? s.ownerRole;
      if (role) actorCounts[role] = (actorCounts[role] ?? 0) + 1;
    }

    // System distribution
    const sysCounts: Record<string, number> = {};
    for (const si of instances) {
      if (si.systemName) sysCounts[si.systemName] = (sysCounts[si.systemName] ?? 0) + 1;
    }
    for (const s of rawSteps) {
      if (s.systemTool) sysCounts[s.systemTool] = (sysCounts[s.systemTool] ?? 0) + 1;
    }

    // Timing
    const activeDurations = instances.filter(si => si.activeDurationSeconds).map(si => si.activeDurationSeconds!);
    const waitDurations = instances.filter(si => si.waitDurationSeconds).map(si => si.waitDurationSeconds!);
    const rawHandleTimes = rawSteps.filter(s => s.handleTimeMinutes).map(s => s.handleTimeMinutes! * 60);
    const rawWaitTimes = rawSteps.filter(s => s.waitTimeMinutes).map(s => s.waitTimeMinutes! * 60);

    const allActive = [...activeDurations, ...rawHandleTimes];
    const allWait = [...waitDurations, ...rawWaitTimes];
    const avgActiveDuration = allActive.length > 0 ? allActive.reduce((a, b) => a + b, 0) / allActive.length : null;
    const avgWaitDuration = allWait.length > 0 ? allWait.reduce((a, b) => a + b, 0) / allWait.length : null;

    // Rates
    const totalInstances = Math.max(instances.length, rawSteps.length, 1);
    const reworkCount = instances.filter(si => si.isRework).length + rawSteps.filter(s => s.isRework).length;
    const exceptionCount = instances.filter(si => si.isException).length;
    const reworkRate = reworkCount / totalInstances;
    const exceptionRate = exceptionCount / totalInstances;

    // Frequency across traces (what % of traces include this step)
    const traceIdsWithStep = new Set(instances.map(si => si.traceId));
    const frequencyAcrossTraces = traceIdsWithStep.size / totalTraces;

    // Evidence count (from raw process steps)
    const supportingEvidenceCount = rawSteps.reduce((sum, s) => {
      const ids = s.linkedSourceIds as any;
      return sum + (Array.isArray(ids) ? ids.length : 0);
    }, 0);
    const observedCount = rawSteps.filter(s => ["observed", "transcript_supported", "confirmed"].includes(s.evidenceStatus ?? "")).length;
    const inferredCount = rawSteps.filter(s => ["inferred", "needs_review"].includes(s.evidenceStatus ?? "")).length;

    // Conflicting evidence count — conflicts where relatedStepId or canonicalStepKey matches
    const stepIds = rawSteps.map(s => s.id);
    const conflictingEvidenceCount = allConflicts.filter(c => {
      if (c.relatedStepId && stepIds.includes(c.relatedStepId)) return true;
      // Check description for step name mentions as fallback
      const desc = (c.description ?? "").toLowerCase();
      return rawSteps.some(s => s.stepName && desc.includes(s.stepName.toLowerCase()));
    }).length;

    // Timestamps — first and last seen
    const timestamps = instances
      .filter(si => si.startTime)
      .map(si => new Date(si.startTime!).getTime());
    const firstSeenAt = timestamps.length > 0 ? new Date(Math.min(...timestamps)).toISOString() : null;
    const lastSeenAt = timestamps.length > 0 ? new Date(Math.max(...timestamps)).toISOString() : null;

    // Confidence score: weighted blend
    const sourceDiversityScore = Math.min(1, Object.keys(sysCounts).length * 0.2 + supportingEvidenceCount * 0.1);
    const traceFrequencyScore = Math.min(1, frequencyAcrossTraces);
    const evidenceDirectnessScore = totalInstances > 0 ? observedCount / totalInstances : 0.3;
    const reworkPenalty = Math.min(0.3, reworkRate * 0.5);
    const confidenceScore = Math.max(0.1, Math.min(1,
      0.35 * traceFrequencyScore +
      0.25 * sourceDiversityScore +
      0.25 * evidenceDirectnessScore +
      0.15 * Math.min(1, totalInstances / 5) -
      reworkPenalty
    ));

    stats[key] = {
      canonicalStepKey: key,
      frequencyAcrossTraces: Math.round(frequencyAcrossTraces * 100) / 100,
      traceCount: traceIdsWithStep.size,
      instanceCount: instances.length + rawSteps.length,
      actorDistribution: actorCounts,
      systemDistribution: sysCounts,
      avgActiveDurationSeconds: avgActiveDuration ? Math.round(avgActiveDuration) : null,
      avgWaitDurationSeconds: avgWaitDuration ? Math.round(avgWaitDuration) : null,
      reworkRate: Math.round(reworkRate * 100) / 100,
      exceptionRate: Math.round(exceptionRate * 100) / 100,
      supportingEvidenceCount,
      observedCount,
      inferredCount,
      conflictingEvidenceCount,
      firstSeenAt,
      lastSeenAt,
      observedVsInferredRatio: totalInstances > 0 ? `${Math.round(observedCount / totalInstances * 100)}% observed` : "unknown",
      confidenceScore: Math.round(confidenceScore * 100) / 100,
      confidenceLabel: confidenceScore >= 0.75 ? "high" : confidenceScore >= 0.5 ? "medium" : "low",
    };
  }

  res.json({ stats, totalTraces, totalStepKeys: allKeys.size });
});

export default router;
