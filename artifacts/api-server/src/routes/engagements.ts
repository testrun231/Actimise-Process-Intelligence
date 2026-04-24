import { Router } from "express";
import { db } from "@workspace/db";
import {
  engagementsTable, engagementAccessTable, organisationsTable, usersTable,
  engagementPresenceTable, engagementActivityTable,
  processContextTable, processStepsTable, rootCausesTable, tobeIterationsTable,
  evidenceSourcesTable, evidenceConflictsTable, analysisResultsTable, asisSnapshotTable,
  proposalsTable, clientContextTable, stakeholdersTable, baselineMetricsTable,
  phaseFeedbackTable,
  roadmapItemsTable, sopDocumentsTable, governanceModelTable, trainingMaterialsTable,
  sopEntriesTable, postImplReviewsTable, roiSummaryTable, measureReportsTable,
  recommendationsTable, techRecommendationsTable,
  postDiagnosticProposalsTable, risksTable, clientIssuesTable,
} from "@workspace/db";
import { decryptMany, decryptFields, encryptFields } from "../lib/crypto";
import { eq, and, sql, desc, inArray, gt } from "drizzle-orm";
import { requireAuth, requireConsultant, incrementTokenVersion } from "../lib/auth";
import { checkAiRateLimit } from "../lib/ai-rate-limit";
import { logActivity } from "../lib/activity";
import { sendPhaseAdvancedNotification, sendEngagementCompleteNotification, sendTrialReminderEmail } from "../lib/email";
import { postToSlack, getNotifySettings } from "../lib/slack";
import { CreateEngagementBody, UpdateEngagementBody, SetEngagementPhaseBody, AddEngagementAccessBody } from "@workspace/api-zod";
import { generateText } from "../lib/ai";
import { fetchSelectedApproach } from "../lib/approach";
import { z } from "zod";

const router = Router();

function baseQuery() {
  return db
    .select({
      id: engagementsTable.id,
      title: engagementsTable.title,
      description: engagementsTable.description,
      status: engagementsTable.status,
      currentPhase: engagementsTable.currentPhase,
      organisationId: engagementsTable.organisationId,
      organisationName: organisationsTable.name,
      organisationSector: organisationsTable.sector,
      leadConsultantId: engagementsTable.leadConsultantId,
      leadConsultantName: usersTable.name,
      parentEngagementId: engagementsTable.parentEngagementId,
      clientCanAdvancePhase: engagementsTable.clientCanAdvancePhase,
      clientVisiblePhase: engagementsTable.clientVisiblePhase,
      deliveryMode: engagementsTable.deliveryMode,
      autoReleaseEnabled: engagementsTable.autoReleaseEnabled,
      isFreeTrialEngagement: engagementsTable.isFreeTrialEngagement,
      freeTrialEmail: engagementsTable.freeTrialEmail,
      deliveryModeChangedAt: engagementsTable.deliveryModeChangedAt,
      deliveryModePreviousValue: engagementsTable.deliveryModePreviousValue,
      phaseReviewRequestedAt: engagementsTable.phaseReviewRequestedAt,
      phaseReviewRequestedBy: engagementsTable.phaseReviewRequestedBy,
      quotedFee: engagementsTable.quotedFee,
      createdAt: engagementsTable.createdAt,
      updatedAt: engagementsTable.updatedAt,
      userEmails: sql<string | null>`(SELECT string_agg(u.email, ',' ORDER BY u.email) FROM engagement_access ea JOIN users u ON ea.user_id = u.id WHERE ea.engagement_id = ${engagementsTable.id})`,
      feedbackAvg: sql<number | null>`(SELECT ROUND(AVG(rating)::numeric, 1) FROM phase_feedback WHERE engagement_id = ${engagementsTable.id})`,
      clientEngagementScore: sql<number>`(LEAST(100,
        CASE WHEN EXISTS(SELECT 1 FROM stakeholders WHERE engagement_id = ${engagementsTable.id}) THEN 15 ELSE 0 END +
        CASE WHEN EXISTS(SELECT 1 FROM client_context WHERE engagement_id = ${engagementsTable.id} AND business_description IS NOT NULL) THEN 20 ELSE 0 END +
        CASE WHEN EXISTS(SELECT 1 FROM root_causes WHERE engagement_id = ${engagementsTable.id} AND client_feedback_response IS NOT NULL) THEN 15 ELSE 0 END +
        CASE WHEN EXISTS(SELECT 1 FROM recommendations WHERE engagement_id = ${engagementsTable.id} AND client_approval_status = 'agreed') THEN 15 ELSE 0 END +
        CASE WHEN EXISTS(SELECT 1 FROM baseline_metrics WHERE engagement_id = ${engagementsTable.id}) THEN 10 ELSE 0 END +
        CASE WHEN EXISTS(SELECT 1 FROM post_impl_reviews WHERE engagement_id = ${engagementsTable.id}) THEN 10 ELSE 0 END +
        CASE WHEN (SELECT COUNT(*) FROM engagement_access ea JOIN users u ON ea.user_id = u.id WHERE ea.engagement_id = ${engagementsTable.id} AND u.role IN ('client_owner', 'client_viewer')) > 1 THEN 5 ELSE 0 END
      ))`,
    })
    .from(engagementsTable)
    .leftJoin(organisationsTable, eq(engagementsTable.organisationId, organisationsTable.id))
    .leftJoin(usersTable, eq(engagementsTable.leadConsultantId, usersTable.id));
}

async function getAccessUsers(engagementId: number) {
  return db.select({
    id: usersTable.id,
    name: usersTable.name,
    email: usersTable.email,
    role: usersTable.role,
    accessRole: engagementAccessTable.role,
    organisationId: usersTable.organisationId,
  })
    .from(engagementAccessTable)
    .innerJoin(usersTable, eq(engagementAccessTable.userId, usersTable.id))
    .where(eq(engagementAccessTable.engagementId, engagementId));
}

router.get("/engagements", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;
  let engagements;
  if (user.role === "actimise_admin") {
    // Admins see all engagements
    engagements = await baseQuery().orderBy(desc(engagementsTable.updatedAt));
  } else if (user.role === "actimise_consultant") {
    // Consultants only see engagements they lead
    engagements = await baseQuery()
      .where(eq(engagementsTable.leadConsultantId, user.userId))
      .orderBy(desc(engagementsTable.updatedAt));
  } else {
    const access = await db.select({ engagementId: engagementAccessTable.engagementId })
      .from(engagementAccessTable)
      .where(eq(engagementAccessTable.userId, user.userId));
    const ids = access.map(a => a.engagementId);
    if (ids.length === 0) { res.json([]); return; }
    engagements = await baseQuery()
      .where(inArray(engagementsTable.id, ids))
      .orderBy(desc(engagementsTable.updatedAt));
  }

  // Attach sub-engagement counts and access user counts
  const ids = engagements.map(e => e.id);
  const subCounts: Record<number, number> = {};
  const accessCounts: Record<number, number> = {};

  if (ids.length > 0) {
    const subs = await db.select({ parentEngagementId: engagementsTable.parentEngagementId })
      .from(engagementsTable)
      .where(sql`${engagementsTable.parentEngagementId} = ANY(ARRAY[${sql.join(ids.map(id => sql`${id}`), sql`, `)}]::int[])`);
    subs.forEach(s => {
      if (s.parentEngagementId) subCounts[s.parentEngagementId] = (subCounts[s.parentEngagementId] ?? 0) + 1;
    });

    const accesses = await db.select({
      engagementId: engagementAccessTable.engagementId,
      userId: engagementAccessTable.userId,
    }).from(engagementAccessTable)
      .where(sql`${engagementAccessTable.engagementId} = ANY(ARRAY[${sql.join(ids.map(id => sql`${id}`), sql`, `)}]::int[])`);
    accesses.forEach(a => {
      accessCounts[a.engagementId] = (accessCounts[a.engagementId] ?? 0) + 1;
    });
  }

  res.json(engagements.map(e => ({
    ...e,
    subEngagementCount: subCounts[e.id] ?? 0,
    accessUserCount: accessCounts[e.id] ?? 0,
  })));
});

router.get("/engagements/dashboard", requireConsultant, async (req, res): Promise<void> => {
  const user = req.user!;
  let engagements;
  if (user.role === "actimise_admin") {
    engagements = await db.select().from(engagementsTable);
  } else {
    // Consultants see stats only for their own engagements
    engagements = await db.select().from(engagementsTable)
      .where(eq(engagementsTable.leadConsultantId, user.userId));
  }
  const total = engagements.length;
  const active = engagements.filter(e => e.status === "active").length;
  const byPhase = Array.from({ length: 8 }, (_, i) => ({
    phase: i + 1,
    count: engagements.filter(e => e.currentPhase === i + 1).length,
  }));
  res.json({ total, active, byPhase });
});

// Self-service: portal clients create their own engagement (max 10)
router.post("/portal/engagements", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;

  // Count how many engagements this user owns
  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(engagementAccessTable)
    .where(and(
      eq(engagementAccessTable.userId, user.userId),
      eq(engagementAccessTable.role, "client_owner")
    ));
  const count = countRow?.count ?? 0;
  if (count >= 10) {
    res.status(400).json({ error: "You have reached the maximum of 10 engagements. Please contact your consultant to discuss your options." });
    return;
  }

  const body = z.object({
    companyName: z.string().min(1),
    sector: z.string().optional().nullable(),
    country: z.string().optional().nullable(),
    size: z.string().optional().nullable(),
    title: z.string().optional().nullable(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Company name is required." }); return; }

  const { companyName, sector, country, size, title } = body.data;

  // Wrap org + engagement + access creation in a transaction to prevent partial state.
  const eng = await db.transaction(async (tx) => {
    const [org] = await tx.insert(organisationsTable).values({
      name: companyName.trim(),
      sector: sector ?? null,
      country: country ?? null,
      size: size ?? null,
    }).returning();

    const engTitle = title?.trim() || `${companyName.trim()} — Process Improvement Programme`;
    const [eng] = await tx.insert(engagementsTable).values({
      title: engTitle,
      organisationId: org.id,
      leadConsultantId: null,
      // Safe defaults for client-created engagements:
      // clients cannot advance phases without consultant sign-off,
      // no auto-release, and delivery is always reviewed mode.
      clientCanAdvancePhase: false,
      deliveryMode: "reviewed",
      autoReleaseEnabled: false,
    }).returning();

    await tx.insert(engagementAccessTable).values({
      engagementId: eng.id,
      userId: user.userId,
      role: "client_owner",
    });

    await tx.update(usersTable)
      .set({ organisationId: org.id })
      .where(and(eq(usersTable.id, user.userId), sql`${usersTable.organisationId} IS NULL`));

    return eng;
  });

  const result = await baseQuery().where(eq(engagementsTable.id, eng.id));
  res.status(201).json({ ...result[0], engagementCount: count + 1 });
});

// Get count of self-created engagements for current user
router.get("/portal/engagements/count", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;
  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(engagementAccessTable)
    .where(and(
      eq(engagementAccessTable.userId, user.userId),
      eq(engagementAccessTable.role, "client_owner")
    ));
  res.json({ count: countRow?.count ?? 0, max: 10 });
});

router.post("/engagements", requireConsultant, async (req, res): Promise<void> => {
  const body = z.object({
    title: z.string().min(1),
    description: z.string().optional().nullable(),
    organisationId: z.number(),
    parentEngagementId: z.number().optional().nullable(),
    clientCanAdvancePhase: z.boolean().optional(),
    isFreeTrialEngagement: z.boolean().optional(),
    freeTrialEmail: z.string().email().optional().nullable(),
    userIds: z.array(z.object({ userId: z.number(), role: z.string() })).optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  const { userIds, ...data } = body.data;
  const [eng] = await db.insert(engagementsTable).values({
    title: data.title,
    description: data.description ?? null,
    organisationId: data.organisationId,
    parentEngagementId: data.parentEngagementId ?? null,
    leadConsultantId: req.user!.userId,
    clientCanAdvancePhase: data.clientCanAdvancePhase ?? false,
    isFreeTrialEngagement: data.isFreeTrialEngagement ?? false,
    freeTrialEmail: data.freeTrialEmail ?? null,
  }).returning();

  // Grant access to specified users
  if (userIds && userIds.length > 0) {
    await db.insert(engagementAccessTable).values(
      userIds.map(u => ({ engagementId: eng.id, userId: u.userId, role: u.role }))
    );
  }

  const result = await baseQuery().where(eq(engagementsTable.id, eng.id));
  res.status(201).json(result[0]);
});

router.get("/engagements/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;
  const result = await baseQuery().where(eq(engagementsTable.id, id));
  if (!result[0]) { res.status(404).json({ error: "Not found" }); return; }

  // Consultants may only view their own engagements
  if (user.role === "actimise_consultant" && result[0].leadConsultantId !== user.userId) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  // Portal clients must have access
  if (!["actimise_admin", "actimise_consultant"].includes(user.role)) {
    const [access] = await db.select({ id: engagementAccessTable.id })
      .from(engagementAccessTable)
      .where(and(eq(engagementAccessTable.engagementId, id), eq(engagementAccessTable.userId, user.userId)));
    if (!access) { res.status(403).json({ error: "Forbidden" }); return; }
  }

  const [accessUsers, subEngagements] = await Promise.all([
    getAccessUsers(id),
    baseQuery().where(eq(engagementsTable.parentEngagementId, id)).orderBy(engagementsTable.createdAt),
  ]);

  res.json({ ...result[0], accessUsers, subEngagements });
});

router.patch("/engagements/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  // Consultants may only update engagements they lead
  if (user.role === "actimise_consultant") {
    const [eng] = await db.select({ leadConsultantId: engagementsTable.leadConsultantId })
      .from(engagementsTable).where(eq(engagementsTable.id, id));
    if (!eng) { res.status(404).json({ error: "Not found" }); return; }
    if (eng.leadConsultantId !== user.userId) { res.status(403).json({ error: "Forbidden" }); return; }
  }

  const body = z.object({
    title: z.string().min(1).optional(),
    description: z.string().nullable().optional(),
    status: z.string().optional(),
    leadConsultantId: z.number().nullable().optional(),
    parentEngagementId: z.number().nullable().optional(),
    clientCanAdvancePhase: z.boolean().optional(),
    deliveryMode: z.enum(["reviewed", "live"]).optional(),
    autoReleaseEnabled: z.boolean().optional(),
    quotedFee: z.number().int().positive().nullable().optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  const { deliveryMode, ...rest } = body.data;

  // Build update payload; if deliveryMode is changing, record audit trail
  type UpdatePayload = {
    title?: string;
    description?: string | null;
    status?: string;
    leadConsultantId?: number | null;
    parentEngagementId?: number | null;
    clientCanAdvancePhase?: boolean;
    autoReleaseEnabled?: boolean;
    deliveryMode?: string;
    deliveryModeChangedAt?: Date;
    deliveryModeChangedBy?: number;
    deliveryModePreviousValue?: string;
    quotedFee?: number | null;
  };
  const updatePayload: UpdatePayload = { ...rest };
  if (deliveryMode !== undefined) {
    const [current] = await db.select({ deliveryMode: engagementsTable.deliveryMode })
      .from(engagementsTable).where(eq(engagementsTable.id, id));
    if (current && current.deliveryMode !== deliveryMode) {
      updatePayload.deliveryMode = deliveryMode;
      updatePayload.deliveryModeChangedAt = new Date();
      updatePayload.deliveryModeChangedBy = req.user!.userId;
      updatePayload.deliveryModePreviousValue = current.deliveryMode;
    } else {
      updatePayload.deliveryMode = deliveryMode;
    }
  }

  await db.update(engagementsTable).set(updatePayload).where(eq(engagementsTable.id, id));
  const result = await baseQuery().where(eq(engagementsTable.id, id));
  if (!result[0]) { res.status(404).json({ error: "Not found" }); return; }
  res.json(result[0]);
});

const PHASE_LABELS = ["", "Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];

// ── Gate check logic per phase transition ──────────────────────────────────────
async function checkPhaseGate(engId: number, fromPhase: number): Promise<{ blocked: boolean; reasons: string[]; actions: string[] }> {
  const reasons: string[] = [];
  const actions: string[] = [];

  if (fromPhase === 1) {
    // Discovery → Capture: Full PDP minimums — process must be meaningfully described and scoped
    const [ctx] = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId));
    const missing: string[] = [];
    if (!ctx?.processName?.trim()) missing.push("process name");
    if (!ctx?.processTrigger?.trim()) missing.push("trigger event (what starts the process)");
    if (!ctx?.endState?.trim()) missing.push("end state (what does done look like)");
    if (!ctx?.caseObject?.trim()) missing.push("process object (the entity that flows through this process — e.g. client, invoice, claim)");
    if (missing.length > 0) {
      reasons.push(`Process Definition Pack is incomplete — missing: ${missing.join(", ")}`);
      actions.push("Open the Context tab and complete the missing Process Definition Pack fields before starting capture");
    }
    // Require at least one role or team identified
    if (!ctx?.teamsInvolved?.trim() && !ctx?.rolesInvolved?.trim()) {
      reasons.push("No teams or roles have been identified — the process needs at least one named role or team before capture begins");
      actions.push("In the Context tab, add the roles or teams involved in this process");
    }
    // Require scope boundaries OR in-scope defined
    if (!ctx?.scopeBoundaries?.trim() && !ctx?.inScope?.trim()) {
      reasons.push("Scope is not yet defined — capture must be bounded before fieldwork begins");
      actions.push("In the Context tab, define what is in scope and what is out of scope for this process");
    }
    // Require accountable owner
    if (!ctx?.accountableOwner?.trim()) {
      reasons.push("No accountable owner identified — who is responsible for this process end-to-end must be named before capture starts");
      actions.push("In the Context tab, fill in the Accountable Owner field in the Process Definition Pack");
    }

    // Discovery readiness score check (inline computation)
    const [rawDiscCtx, rawStakeholders] = await Promise.all([
      db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
      db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId)),
    ]);
    const discCtx = rawDiscCtx[0];
    const CTX_FIELDS_GATE = [
      "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
      "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps",
      "processTrigger","processEndState","processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact",
      "programSponsor","accountableOwner","captureSessionCandidates","regulatoryContext","knownResistors",
      "integrationGaps","businessCaseReadiness","scopeInScope","scopeOutOfScope","scopeBoundaryNotes",
    ] as const;
    const decCtx = discCtx ? decryptFields(discCtx as any, CTX_FIELDS_GATE as any) : null;

    // Business case (40 pts)
    let bcs = 0;
    if ((decCtx as any)?.processVolume) bcs += 15;
    if ((decCtx as any)?.estimatedCycleTime) bcs += 15;
    if ((decCtx as any)?.errorOrReworkRate || (decCtx as any)?.estimatedCostImpact) bcs += 10;

    // Process definition (35 pts)
    let pds = 0;
    if ((decCtx as any)?.targetProcess) pds += 5;
    if ((decCtx as any)?.processObject) pds += 5;
    if ((decCtx as any)?.problemStatement) pds += 5;
    if ((decCtx as any)?.processTrigger) pds += 5;
    if ((decCtx as any)?.processEndState) pds += 5;
    if (discCtx?.scopeAgreedAt) pds += 10;

    // Stakeholder governance (25 pts)
    let sgs = 0;
    if (rawStakeholders.length >= 1) sgs += 5;
    if ((decCtx as any)?.programSponsor) sgs += 10;
    if ((decCtx as any)?.accountableOwner) sgs += 5;
    const hasCandidates = !!(decCtx as any)?.captureSessionCandidates || rawStakeholders.some(s => s.captureSessionRequired);
    if (hasCandidates) sgs += 5;

    const readinessTotal = bcs + pds + sgs;

    if (readinessTotal < 50) {
      const zeroPointFields = [];
      if (!((decCtx as any)?.processVolume)) zeroPointFields.push("processVolume");
      if (!((decCtx as any)?.estimatedCycleTime)) zeroPointFields.push("estimatedCycleTime");
      if (!((decCtx as any)?.programSponsor)) zeroPointFields.push("programSponsor");
      if (!((decCtx as any)?.errorOrReworkRate) && !((decCtx as any)?.estimatedCostImpact)) zeroPointFields.push("errorOrReworkRate/estimatedCostImpact");
      reasons.push(
        `Discovery readiness is ${readinessTotal}/100. Critical gaps: ${zeroPointFields.join(", ")}. Address these before starting Capture to ensure the analysis can produce a quantified business case.`
      );
      actions.push("Return to the Discovery phase and complete the missing quantitative information (volume, cycle time, sponsor, cost/error data) before advancing to Capture");
    }
  }

  if (fromPhase === 2) {
    // Capture → Diagnose: must reach at least "Ready for AS-IS" evidence state
    const [[ctx], allSteps, rawSources, rawConflicts] = await Promise.all([
      db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)),
      db.select().from(processStepsTable)
        .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis"))),
      db.select({ id: sql<number>`id`, sourceType: evidenceSourcesTable.sourceType })
        .from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId)),
      db.select({ id: sql<number>`id`, status: evidenceConflictsTable.status })
        .from(evidenceConflictsTable).where(eq(evidenceConflictsTable.engagementId, engId)),
    ]);

    const contentSteps = allSteps.filter(s => s.stepType !== "start" && s.stepType !== "end");
    const openConflicts = rawConflicts.filter((c: any) => c.status === "open").length;
    const uniqueRoles = new Set(allSteps.map(s => s.swimlane ?? s.ownerRole).filter(Boolean)).size;
    const hasAnyRoles = uniqueRoles >= 1 || !!(ctx?.rolesInvolved?.trim()) || !!(ctx?.teamsInvolved?.trim());
    const hasScopeBoundary = !!(ctx?.scopeBoundaries?.trim() || (ctx?.inScope?.trim() && ctx?.outOfScope?.trim()));
    const hasRoleContext = !!(ctx?.rolesInvolved?.trim() || ctx?.teamsInvolved?.trim() || uniqueRoles >= 1);
    const hasSystemContext = !!(ctx?.systemsInUse?.trim() || ctx?.manualToolsUsed?.trim());
    const isProperlyScoped = !!(ctx?.caseObject?.trim() && ctx?.processTrigger?.trim() && ctx?.endState?.trim()) && hasScopeBoundary && hasRoleContext && hasSystemContext;

    // ── Inline readiness state check (mirrors capture.ts conditions) ──────────
    const hasCoreDefinition = !!(ctx?.processName?.trim() && ctx?.processTrigger?.trim() && ctx?.endState?.trim() && ctx?.caseObject?.trim());
    if (!hasCoreDefinition) {
      reasons.push("Process Definition Pack is missing core fields — process name, trigger, end state, and process object are all required");
      actions.push("Return to the Context tab and complete the core Process Definition Pack fields");
    }
    if (!isProperlyScoped) {
      if (!hasScopeBoundary) {
        reasons.push("Scope boundaries are not defined — what is inside and outside this process must be explicitly stated before analysis");
        actions.push("In the Context tab, fill in Scope Boundaries or the In Scope / Out of Scope fields");
      } else if (!hasRoleContext) {
        reasons.push("Scope is not properly defined — roles or teams must be identified as part of a complete scope");
        actions.push("Add the roles or teams involved in this process in the Context tab");
      } else if (!hasSystemContext) {
        reasons.push("Scope is not properly defined — the systems or manual tools used in this process must be identified");
        actions.push("Add systems used or manual tools in the Context tab to complete the scope definition");
      }
    }
    if (contentSteps.length < 5) {
      reasons.push(`Only ${contentSteps.length} AS-IS content step${contentSteps.length !== 1 ? "s" : ""} captured — minimum 5 required for a meaningful root cause diagnostic`);
      actions.push(`Map at least ${5 - contentSteps.length} more process steps in the AS-IS map before running analysis`);
    }
    if (rawSources.length === 0) {
      reasons.push("No evidence sources have been added — analysis requires at least one captured evidence source (session, file, or note)");
      actions.push("Add an evidence source in the Sources tab — upload a process log, add a capture session, or paste a text note");
    }
    if (openConflicts > 3) {
      reasons.push(`${openConflicts} unresolved evidence conflicts — resolve or dismiss conflicts before running analysis`);
      actions.push("In the Sources tab, review and resolve the open evidence conflicts");
    }
    if (!hasAnyRoles) {
      reasons.push("No roles have been identified — at least one role or team must be named to produce a meaningful analysis");
      actions.push("Assign swimlanes or owner roles to process steps, or list the roles involved in the Context tab");
    }
    // Persisted readiness state must be at least "Ready for AS-IS" — strict label check, no score fallback
    const storedState = ctx?.captureStrengthLabel ?? null;
    const isReadyState = storedState === "Ready for AS-IS" || storedState === "High Confidence";
    if (!isReadyState) {
      reasons.push(
        storedState
          ? `Capture readiness state is "${storedState}" — must reach "Ready for AS-IS" or above before analysis can begin`
          : "Capture readiness has not been assessed — run the readiness check in the Sessions tab to evaluate whether capture is sufficiently complete"
      );
      actions.push("Open the Sessions tab and run the capture readiness check, then address any flagged gaps before proceeding");
    }
  }

  if (fromPhase === 3) {
    // Diagnose → Design: root causes must be meaningfully evidenced, symptoms documented, and AS-IS snapshot generated
    const [rcs, [analysisResult], [asisSnapshot]] = await Promise.all([
      db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
      db.select({ id: analysisResultsTable.id }).from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
      db.select({ id: asisSnapshotTable.id }).from(asisSnapshotTable).where(eq(asisSnapshotTable.engagementId, engId)),
    ]);

    if (rcs.length === 0) {
      reasons.push("No root causes have been identified — run the diagnostic analysis before designing the future state");
      actions.push("Go to the Diagnose tab and run the root cause analysis");
    } else {
      // Analysis results must be present
      if (!analysisResult) {
        reasons.push("No analysis has been run — the diagnostic analysis must be executed before design work can begin");
        actions.push("In the Diagnose tab, click 'Run Analysis' to generate the diagnostic report");
      }
      // At least 2 root causes with observable symptom descriptions
      const withSymptom = rcs.filter(rc => rc.symptomDescription?.trim());
      if (withSymptom.length < 1) {
        reasons.push("No root causes include an observable symptom description — re-run the analysis to generate findings with documented observable symptoms");
        actions.push("In the Diagnose tab, run or re-run the analysis to produce root causes with observable symptom descriptions");
      } else if (withSymptom.length < 2) {
        reasons.push(`Only ${withSymptom.length} root cause has a documented observable symptom — at least 2 are needed for a credible diagnostic before designing the future state`);
        actions.push("In the Diagnose tab, re-run the analysis or manually add symptom descriptions to root causes");
      }
      // At least one must be linked to evidence or steps
      const evidenceBacked = rcs.filter(rc => {
        const ids = rc.linkedEvidenceIds as any;
        const names = rc.linkedStepNames?.trim();
        const keys = rc.linkedCanonicalStepKeys as any;
        return (Array.isArray(ids) && ids.length > 0) || !!names || (Array.isArray(keys) && keys.length > 0);
      });
      if (evidenceBacked.length === 0) {
        reasons.push("No root causes are linked to process steps or evidence — at least one finding must trace back to specific process steps");
        actions.push("In the Diagnose tab, expand a root cause and confirm it is linked to evidence sources or affected process steps");
      }
      // At least one high/critical root cause must exist
      const significantRcs = rcs.filter(rc => rc.severity && ["critical","high"].includes(rc.severity));
      if (significantRcs.length === 0) {
        reasons.push("No root causes are classified as High or Critical severity — re-run or review the analysis to ensure findings are properly prioritised");
        actions.push("Re-run the diagnostic analysis to generate severity-classified root causes, or manually set severity on existing findings");
      }
      // AS-IS snapshot must have been generated (confirms the 4-layer review was completed)
      if (!asisSnapshot) {
        reasons.push("The AS-IS process snapshot has not been generated — generate the AS-IS snapshot in the Capture tab to confirm the current-state review is complete");
        actions.push("In the Capture tab, generate the AS-IS Process Snapshot before advancing to Design");
      }
    }
  }

  if (fromPhase === 4) {
    // Design → Plan: TO-BE must be substantive with delta AND impact assumptions
    const [iters, [ctx], [analysisForPlan]] = await Promise.all([
      db.select().from(tobeIterationsTable).where(eq(tobeIterationsTable.engagementId, engId)),
      db.select({ approach: processContextTable.selectedApproach }).from(processContextTable).where(eq(processContextTable.engagementId, engId)),
      db.select({ businessCaseEstimate: analysisResultsTable.businessCaseEstimate }).from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
    ]);

    if (iters.length === 0) {
      reasons.push("No TO-BE process design has been generated — design the future state before planning implementation");
      actions.push("Go to the Design tab and generate at least one TO-BE process option");
    } else {
      // Selected approach must be set
      if (!ctx?.approach) {
        reasons.push("No approach has been selected (Lean / Practical / Optimal) — select your preferred TO-BE design option before planning");
        actions.push("In the Design tab, review the three TO-BE options and select the preferred approach");
      }
      // Delta metrics must be present — use actual DB columns (deltaWaitStatesRemoved / deltaHandoffsReduced)
      const withDelta = iters.filter(i =>
        (i.deltaStepsRemoved ?? 0) > 0 ||
        (i.deltaStepsAutomated ?? 0) > 0 ||
        (i.deltaHandoffsReduced ?? 0) > 0 ||
        (i.deltaWaitStatesRemoved ?? 0) > 0 ||
        (i.deltaReworkLoopsRemoved ?? 0) > 0
      );
      if (withDelta.length === 0) {
        reasons.push("The TO-BE design does not show measurable improvement over the AS-IS — regenerate the design to compute delta metrics (steps removed, handoffs reduced, waits reduced)");
        actions.push("In the Design tab, regenerate the TO-BE map to produce a design with quantified delta over the AS-IS process");
      }
      // Impact assumptions: business case estimate must exist
      const hasBizCase = !!(analysisForPlan?.businessCaseEstimate);
      if (!hasBizCase) {
        reasons.push("No impact assumptions are present — the business case estimate must be generated before planning can be justified");
        actions.push("In the Diagnose tab, ensure analysis has been run and includes a business case estimate before proceeding to planning");
      }
      // At least one iteration should have quantified wait reduction, handoff reduction, or automation reasoning
      const withReasoning = iters.filter(i =>
        (i.deltaWaitStatesRemoved ?? 0) > 0 ||
        (i.deltaHandoffsReduced ?? 0) > 0 ||
        (i.deltaStepsAutomated ?? 0) > 0
      );
      if (withReasoning.length === 0 && iters.length > 0) {
        reasons.push("No implementation reasoning is present in the design — at least one delta dimension (waits reduced, handoffs reduced, or steps automated) must be quantified");
        actions.push("In the Design tab, regenerate the TO-BE design to ensure delta metrics are computed before advancing to planning");
      }
    }
  }

  if (fromPhase === 5) {
    // Plan → Enable
    const [roadmapItems, risks] = await Promise.all([
      db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)),
      db.select().from(risksTable).where(eq(risksTable.engagementId, engId)),
    ]);
    if (roadmapItems.length < 6) {
      reasons.push(`Only ${roadmapItems.length} roadmap item${roadmapItems.length !== 1 ? "s" : ""} — at least 6 are required before enabling the programme with the client`);
      actions.push("Open the Plan phase and add roadmap items until you have at least 6, covering all key workstreams");
    }
    const hasQuickWin = roadmapItems.some(i => (i as any).phase === "quick_wins");
    if (!hasQuickWin) {
      reasons.push("No quick-win items in the roadmap — at least one item must be tagged to the quick_wins phase to give the client early momentum");
      actions.push("In the Plan phase, mark at least one roadmap item as a quick win to demonstrate early value");
    }
    if (risks.length < 2) {
      reasons.push(`Only ${risks.length} risk${risks.length !== 1 ? "s" : ""} documented — at least 2 risks must be captured before starting the Enable phase`);
      actions.push("In the Plan phase, document at least 2 risks (including mitigations) before progressing to Enable");
    }
  }

  if (fromPhase === 6) {
    // Enable → Implement
    const [sopEntries, [governance]] = await Promise.all([
      db.select().from(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId)),
      db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId)),
    ]);
    if (sopEntries.length < 2) {
      reasons.push(`Only ${sopEntries.length} SOP${sopEntries.length !== 1 ? "s" : ""} — at least 2 SOPs must be written before implementation begins`);
      actions.push("In the Enable phase, create at least 2 SOPs covering the key changed processes");
    }
    const [eng] = await db.select({ deliveryMode: engagementsTable.deliveryMode }).from(engagementsTable).where(eq(engagementsTable.id, engId));
    if (eng?.deliveryMode === "reviewed") {
      const releasedSops = sopEntries.filter(s => s.isDraft === false);
      if (releasedSops.length === 0) {
        reasons.push("No SOPs have been released to the client — in reviewed mode, at least one SOP must be published before implementation starts");
        actions.push("In the Enable phase, publish at least one SOP to the client portal before advancing to Implement");
      }
    }
    if (!governance) {
      reasons.push("No governance model has been defined — a governance model must exist before implementation begins");
      actions.push("In the Enable phase, generate or complete the governance model before progressing to Implement");
    }
  }

  if (fromPhase === 7) {
    // Implement → Measure
    const [roadmapItems, issues] = await Promise.all([
      db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)),
      db.select().from(clientIssuesTable).where(eq(clientIssuesTable.engagementId, engId)),
    ]);
    if (roadmapItems.length > 0) {
      const completedCount = roadmapItems.filter(i => (i as any).status === "complete").length;
      const pctComplete = Math.round((completedCount / roadmapItems.length) * 100);
      if (pctComplete < 60) {
        reasons.push(`Only ${pctComplete}% of roadmap items are complete — minimum 60% required before moving to Measure`);
        actions.push(`Complete at least ${Math.ceil(roadmapItems.length * 0.6) - completedCount} more roadmap item${Math.ceil(roadmapItems.length * 0.6) - completedCount !== 1 ? "s" : ""} before progressing to the Measure phase`);
      }
    }
    if (issues.length === 0) {
      reasons.push("No implementation issues have been logged — add at least one issue to confirm active management of the implementation");
      actions.push("In the Implement phase, log at least one issue (even if resolved) to confirm the implementation is being actively managed");
    }
  }

  return { blocked: reasons.length > 0, reasons, actions };
}

router.post("/engagements/:id/advance-phase", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { override = false } = (req.body ?? {}) as { override?: boolean };

  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, id));
  if (!eng) { res.status(404).json({ error: "Not found" }); return; }
  if (eng.currentPhase >= 8) { res.status(400).json({ error: "Already at final phase" }); return; }

  // Run gate check (consultants can override with explicit flag)
  if (!override) {
    const gate = await checkPhaseGate(id, eng.currentPhase);
    if (gate.blocked) {
      res.status(422).json({ blocked: true, fromPhase: eng.currentPhase, reasons: gate.reasons, actions: gate.actions });
      return;
    }
  }

  const newPhase = Math.min(eng.currentPhase + 1, 8);

  // Override advances also push clientVisiblePhase forward so the client portal unlocks immediately.
  // Non-override advances leave clientVisiblePhase untouched — consultant must release separately.
  const clientVisiblePhaseUpdate = override && eng.clientVisiblePhase < newPhase
    ? { clientVisiblePhase: newPhase }
    : {};

  await db.update(engagementsTable)
    .set({ currentPhase: newPhase, phaseReviewRequestedAt: null, phaseReviewRequestedBy: null, ...clientVisiblePhaseUpdate })
    .where(eq(engagementsTable.id, id));

  // Part 7C: When advancing Discovery → Capture (phase 1 → 2), copy clientContext.selectedApproach to processContext
  if (eng.currentPhase === 1) {
    const [clientCtx] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, id));
    if ((clientCtx as any)?.selectedApproach) {
      const [existingProcCtx] = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, id));
      if (existingProcCtx) {
        await db.update(processContextTable).set({ selectedApproach: (clientCtx as any).selectedApproach } as any).where(eq(processContextTable.engagementId, id));
      } else {
        await db.insert(processContextTable).values({ engagementId: id, selectedApproach: (clientCtx as any).selectedApproach } as any);
      }
    }
  }

  const user = req.user!;
  const [userRow] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, user.userId));
  await logActivity({
    engagementId: id, userId: user.userId, userName: userRow?.name ?? user.email,
    action: "phase_advanced",
    detail: override
      ? `[Override] Moved from Phase ${eng.currentPhase}: ${PHASE_LABELS[eng.currentPhase]} to Phase ${newPhase}: ${PHASE_LABELS[newPhase]}`
      : `Moved from Phase ${eng.currentPhase}: ${PHASE_LABELS[eng.currentPhase]} to Phase ${newPhase}: ${PHASE_LABELS[newPhase]}`,
  });

  const result = await baseQuery().where(eq(engagementsTable.id, id));

  // Fire-and-forget Slack notification for phase advancement
  getNotifySettings().then(settings => {
    if (settings.notifySlackPhaseAdvancement) {
      const engTitle = (result[0] as any)?.title ?? `Engagement #${id}`;
      postToSlack(
        `📈 *Phase advanced* — "${engTitle}" moved to Phase ${newPhase}: ${PHASE_LABELS[newPhase]}${override ? " _(override)_" : ""}`
      ).catch(() => {});
    }
  }).catch(() => {});

  res.json(result[0]);
});

// Consultant releases the current phase to the client (sets clientVisiblePhase = currentPhase + 1)
router.post("/engagements/:id/release-phase-to-client", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, id));
  if (!eng) { res.status(404).json({ error: "Not found" }); return; }

  const targetPhase = eng.currentPhase;
  if (eng.clientVisiblePhase >= targetPhase) {
    res.status(400).json({ error: "Client can already see this phase or beyond." }); return;
  }

  await db.update(engagementsTable)
    .set({ clientVisiblePhase: targetPhase })
    .where(eq(engagementsTable.id, id));

  const [userRow] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, user.userId));
  await logActivity({
    engagementId: id, userId: user.userId, userName: userRow?.name ?? user.email,
    action: "phase_released",
    detail: `Released Phase ${targetPhase}: ${PHASE_LABELS[targetPhase]} to client`,
  });

  const result = await baseQuery().where(eq(engagementsTable.id, id));
  res.json(result[0]);

  // Fire-and-forget: email client users that a new phase has been released
  const advancerName = userRow?.name ?? user.email;
  const portalBase = process.env.APP_URL ?? "https://actimise.replit.app";
  const prevPhase = eng.clientVisiblePhase;
  getAccessUsers(id).then(accessUsers => {
    const clientUsers = accessUsers.filter(u => !["actimise_admin", "actimise_consultant"].includes(u.role));
    for (const u of clientUsers) {
      if (u.email) {
        sendPhaseAdvancedNotification({
          toEmail: u.email,
          toName: u.name ?? undefined,
          engagementTitle: eng.title,
          fromPhase: prevPhase,
          toPhase: targetPhase,
          advancedByName: advancerName,
          portalUrl: `${portalBase}/portal`,
        }).catch(() => {});
      }
    }
  }).catch(() => {});
});

// Consultant pulls a phase back from the client (decrements clientVisiblePhase by 1)
router.post("/engagements/:id/revoke-phase-from-client", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, id));
  if (!eng) { res.status(404).json({ error: "Not found" }); return; }

  if (eng.clientVisiblePhase < 2) {
    res.status(400).json({ error: "No released phase to revoke." }); return;
  }

  const newPhase = eng.clientVisiblePhase - 1;

  await db.update(engagementsTable)
    .set({ clientVisiblePhase: newPhase })
    .where(eq(engagementsTable.id, id));

  const [userRow] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, user.userId));
  await logActivity({
    engagementId: id, userId: user.userId, userName: userRow?.name ?? user.email,
    action: "phase_revoked",
    detail: `Pulled back Phase ${eng.clientVisiblePhase}: ${PHASE_LABELS[eng.clientVisiblePhase]} from client view`,
  });

  const result = await baseQuery().where(eq(engagementsTable.id, id));
  res.json(result[0]);
});

// Consultant reverts the current phase back by one step
router.post("/engagements/:id/revert-phase", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, id));
  if (!eng) { res.status(404).json({ error: "Not found" }); return; }
  if (eng.currentPhase <= 1) { res.status(400).json({ error: "Already at the first phase." }); return; }

  const newPhase = eng.currentPhase - 1;
  // Cap clientVisiblePhase so the client doesn't see a phase the consultant has walked back
  const newClientVisiblePhase = Math.min(eng.clientVisiblePhase, newPhase);

  await db.update(engagementsTable)
    .set({ currentPhase: newPhase, clientVisiblePhase: newClientVisiblePhase, phaseReviewRequestedAt: null, phaseReviewRequestedBy: null })
    .where(eq(engagementsTable.id, id));

  const [userRow] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, user.userId));
  await logActivity({
    engagementId: id, userId: user.userId, userName: userRow?.name ?? user.email,
    action: "phase_reverted",
    detail: `Reverted from Phase ${eng.currentPhase}: ${PHASE_LABELS[eng.currentPhase]} back to Phase ${newPhase}: ${PHASE_LABELS[newPhase]}`,
  });

  const result = await baseQuery().where(eq(engagementsTable.id, id));
  res.json(result[0]);
});

// Client-initiated phase advancement — blocked for consultant-led (reviewed) engagements
router.post("/engagements/:id/client-advance-phase", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  // Verify the user has access to this engagement
  const isConsultant = ["actimise_admin", "actimise_consultant"].includes(user.role);
  if (!isConsultant) {
    const access = await db.select().from(engagementAccessTable)
      .where(and(eq(engagementAccessTable.engagementId, id), eq(engagementAccessTable.userId, user.userId)));
    if (access.length === 0) { res.status(403).json({ error: "No access to this engagement" }); return; }
  }

  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, id));
  if (!eng) { res.status(404).json({ error: "Not found" }); return; }
  if (eng.currentPhase >= 8) { res.status(400).json({ error: "Already at final phase" }); return; }

  // Block client self-advancement for consultant-led (reviewed) engagements
  if (!isConsultant && (eng.deliveryMode === "reviewed" || !eng.clientCanAdvancePhase)) {
    res.status(403).json({ requiresSignOff: true, error: "This engagement uses consultant-led delivery. Phase advancement is controlled by your consultant." });
    return;
  }

  // Run gate check (clients cannot override — gate is enforced)
  const gate = await checkPhaseGate(id, eng.currentPhase);
  if (gate.blocked) {
    res.status(422).json({ blocked: true, fromPhase: eng.currentPhase, reasons: gate.reasons, actions: gate.actions });
    return;
  }

  const newPhase = eng.currentPhase + 1;
  await db.update(engagementsTable).set({ currentPhase: newPhase }).where(eq(engagementsTable.id, id));

  const [userRow] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, user.userId));
  await logActivity({
    engagementId: id, userId: user.userId, userName: userRow?.name ?? user.email,
    action: "phase_advanced",
    detail: `Moved from Phase ${eng.currentPhase}: ${PHASE_LABELS[eng.currentPhase]} to Phase ${newPhase}: ${PHASE_LABELS[newPhase]}`,
  });

  const result = await baseQuery().where(eq(engagementsTable.id, id));
  res.json(result[0]);
});

// Client requests a phase review from their consultant
router.post("/engagements/:id/request-phase-review", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  // Must be a client user
  const isConsultant = ["actimise_admin", "actimise_consultant"].includes(user.role);
  if (isConsultant) {
    res.status(400).json({ error: "Consultants do not request reviews — they advance phases directly." }); return;
  }

  // Verify access
  const access = await db.select().from(engagementAccessTable)
    .where(and(eq(engagementAccessTable.engagementId, id), eq(engagementAccessTable.userId, user.userId)));
  if (access.length === 0) { res.status(403).json({ error: "No access to this engagement" }); return; }

  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, id));
  if (!eng) { res.status(404).json({ error: "Not found" }); return; }

  await db.update(engagementsTable)
    .set({ phaseReviewRequestedAt: new Date(), phaseReviewRequestedBy: user.userId })
    .where(eq(engagementsTable.id, id));

  const [userRow] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, user.userId));
  await logActivity({
    engagementId: id, userId: user.userId, userName: userRow?.name ?? user.email,
    action: "phase_review_requested",
    detail: `Requested consultant review for Phase ${eng.currentPhase}: ${PHASE_LABELS[eng.currentPhase]}`,
  });

  const result = await baseQuery().where(eq(engagementsTable.id, id));
  res.json(result[0]);
});

// Consultant dismisses a phase review request (without advancing — e.g. more work needed)
router.post("/engagements/:id/dismiss-phase-review", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.update(engagementsTable)
    .set({ phaseReviewRequestedAt: null, phaseReviewRequestedBy: null })
    .where(eq(engagementsTable.id, id));
  const result = await baseQuery().where(eq(engagementsTable.id, id));
  res.json(result[0]);
});

// List pending invitations for an engagement (consultant only)
router.get("/engagements/:id/invitations", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { invitationsTable } = await import("@workspace/db");
  const invites = await db.select().from(invitationsTable)
    .where(eq(invitationsTable.engagementId, id));
  res.json(invites);
});

router.post("/engagements/:id/set-phase", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const parsed = SetEngagementPhaseBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  await db.update(engagementsTable).set({ currentPhase: parsed.data.phase }).where(eq(engagementsTable.id, id));
  const result = await baseQuery().where(eq(engagementsTable.id, id));
  if (!result[0]) { res.status(404).json({ error: "Not found" }); return; }
  res.json(result[0]);
});

// ── Access management ──────────────────────────────────────────────────────

router.get("/engagements/:id/access", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const users = await getAccessUsers(id);
  res.json(users);
});

router.post("/engagements/:id/access", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const body = z.object({ userId: z.number(), role: z.string() }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  // Upsert — remove existing and re-add
  await db.delete(engagementAccessTable)
    .where(and(eq(engagementAccessTable.engagementId, engId), eq(engagementAccessTable.userId, body.data.userId)));
  const [access] = await db.insert(engagementAccessTable).values({ engagementId: engId, ...body.data }).returning();
  res.json(access);
});

router.delete("/engagements/:id/access/:userId", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const userId = parseInt(Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId, 10);
  await db.delete(engagementAccessTable)
    .where(and(eq(engagementAccessTable.engagementId, engId), eq(engagementAccessTable.userId, userId)));
  // Revoke all live tokens for the removed user so they lose access immediately.
  await incrementTokenVersion(userId);
  res.sendStatus(204);
});

// ── Presence / live session tracking ──────────────────────────────────────────

// Heartbeat — called every 20s from the portal while a user is viewing an engagement
router.post("/engagements/:id/presence/heartbeat", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;
  const { phase } = z.object({ phase: z.string().optional() }).parse(req.body);

  const [userRow] = await db.select({ name: usersTable.name })
    .from(usersTable).where(eq(usersTable.id, user.userId));
  const userName = userRow?.name ?? user.email;

  // Upsert presence row — one per (engagementId, userId)
  await db
    .insert(engagementPresenceTable)
    .values({ engagementId: id, userId: user.userId, userName, currentPhase: phase ?? null, lastSeen: new Date() })
    .onConflictDoUpdate({
      target: [engagementPresenceTable.engagementId, engagementPresenceTable.userId],
      set: { userName, currentPhase: phase ?? null, lastSeen: new Date() },
    });

  res.sendStatus(204);
});

// Get who is currently active (last seen within 2 minutes)
router.get("/engagements/:id/presence", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;
  const cutoff = new Date(Date.now() - 2 * 60 * 1000); // 2 minutes ago

  const active = await db
    .select()
    .from(engagementPresenceTable)
    .where(and(eq(engagementPresenceTable.engagementId, id), gt(engagementPresenceTable.lastSeen, cutoff)));

  // Others = everyone except current user
  const others = active.filter(p => p.userId !== user.userId);

  // Recent activity (last 50 events)
  const activity = await db
    .select()
    .from(engagementActivityTable)
    .where(eq(engagementActivityTable.engagementId, id))
    .orderBy(desc(engagementActivityTable.createdAt))
    .limit(50);

  res.json({ active, others, activity });
});

// Clear stale presence (called when user explicitly leaves)
router.delete("/engagements/:id/presence", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;
  await db.delete(engagementPresenceTable)
    .where(and(eq(engagementPresenceTable.engagementId, id), eq(engagementPresenceTable.userId, user.userId)));
  res.sendStatus(204);
});

// ── Workspace Team & Roles ───────────────────────────────────────────────────

const VALID_WORKSPACE_ROLES = ["owner", "admin", "editor", "reviewer", "viewer"] as const;

// GET /engagements/:id/team — list all members with their workspace roles
router.get("/engagements/:id/team", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const members = await db
    .select({
      id: engagementAccessTable.id,
      userId: engagementAccessTable.userId,
      engagementId: engagementAccessTable.engagementId,
      role: engagementAccessTable.role,
      email: usersTable.email,
      name: usersTable.name,
      globalRole: usersTable.role,
    })
    .from(engagementAccessTable)
    .innerJoin(usersTable, eq(engagementAccessTable.userId, usersTable.id))
    .where(eq(engagementAccessTable.engagementId, engId))
    .orderBy(usersTable.name);
  res.json({ members });
});

// PATCH /engagements/:id/team/:userId/role — update workspace role
router.patch("/engagements/:id/team/:userId/role", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const userId = parseInt(Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId, 10);
  const { role } = req.body as { role: string };
  if (!VALID_WORKSPACE_ROLES.includes(role as any)) {
    res.status(400).json({ error: `Invalid role. Must be one of: ${VALID_WORKSPACE_ROLES.join(", ")}` });
    return;
  }
  const [updated] = await db
    .update(engagementAccessTable)
    .set({ role })
    .where(and(eq(engagementAccessTable.engagementId, engId), eq(engagementAccessTable.userId, userId)))
    .returning({ id: engagementAccessTable.id });
  if (!updated) {
    res.status(404).json({ error: "Team member not found in this engagement" });
    return;
  }
  res.json({ success: true, role });
});

// ── Proposal generation ────────────────────────────────────────────────────
router.post("/engagements/:engId/proposal/generate", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId, req.user!.role)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." }); return;
  }
  try {
    const [engagement] = await baseQuery().where(eq(engagementsTable.id, engId));
    if (!engagement) { res.status(404).json({ error: "Engagement not found" }); return; }
    const [clientCtx] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
    const [processCtx] = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId));
    const stakeholders = await db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId));
    const metrics = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId));

    const approach = processCtx?.selectedApproach ?? "Practical";
    const approachDescriptions: Record<string, string> = {
      lean: "Lean — rapid, targeted improvements with minimal disruption, typically 4–6 weeks",
      practical: "Practical — balanced approach mixing quick wins and structured improvements, typically 8–12 weeks",
      optimal: "Optimal — comprehensive end-to-end transformation with full implementation support, typically 12–20 weeks",
    };
    const approachDesc = approachDescriptions[approach.toLowerCase()] ?? approach;

    const contextData = [
      `Engagement: ${engagement.title}`,
      `Organisation: ${engagement.organisationName ?? "Unknown"}`,
      `Sector: ${clientCtx?.sector ?? "Not specified"}`,
      `Company size: ${clientCtx?.companySize ?? "Not specified"}`,
      `Geography: ${clientCtx?.geography ?? "Not specified"}`,
      `Target process: ${clientCtx?.targetProcess ?? processCtx?.processName ?? "Not specified"}`,
      `Problem statement: ${clientCtx?.problemStatement ?? "Not specified"}`,
      `Pain points: ${clientCtx?.painPoints ?? "Not specified"}`,
      `Success criteria: ${clientCtx?.successCriteria ?? "Not specified"}`,
      `Constraints: ${clientCtx?.constraints ?? "Not specified"}`,
      `Systems in use: ${clientCtx?.systemsInUse ?? "Not specified"}`,
      `Selected approach: ${approachDesc}`,
      stakeholders.length > 0 ? `Key stakeholders: ${stakeholders.map(s => `${s.name} (${s.role})`).join(", ")}` : "",
      metrics.length > 0 ? `Baseline metrics: ${metrics.map(m => `${m.metricName}: ${m.currentValue ?? "TBC"} ${m.unit ?? ""}`).join("; ")}` : "",
    ].filter(Boolean).join("\n");

    const systemPrompt = `You are a senior management consultant writing a professional client proposal. Use British English. Write in a warm, direct consulting voice — clear and specific, not corporate. The proposal must feel written specifically for this client. Format with clear headings and professional paragraph structure.`;

    const userPrompt = `Write a complete client proposal for this engagement. Use this exact structure with these 8 section headings:

# 1. Executive Summary
What Actimise proposes, why now, and what success looks like for this specific client. Keep to 3–4 sentences. Be specific, not generic.

# 2. Our Understanding of Your Situation
Mirror back the client's situation: sector, company size, target process, problem statement, constraints, success criteria. Use the client's own language. Make them feel genuinely heard. Reference specific details from the context below.

# 3. Our Approach
Explain the selected approach, why it suits THIS client specifically, and what it means in practice for their team and timeline.

# 4. Programme Phases
For each of the 8 phases, one sentence on what happens plus estimated duration calibrated to the approach (Lean = shorter, Optimal = longer):
- Phase 1: Discovery
- Phase 2: Capture
- Phase 3: Diagnose
- Phase 4: Design
- Phase 5: Plan
- Phase 6: Enable
- Phase 7: Implement
- Phase 8: Measure

# 5. What We Need From You
Specific asks: stakeholder time, process access, session scheduling, document sharing. Be practical and honest.

# 6. Investment

| Item | Fee |
|------|-----|
| Engagement Fee | [CONSULTANT TO COMPLETE] |
| Expenses | [CONSULTANT TO COMPLETE] |
| Total | [CONSULTANT TO COMPLETE] |

Payment terms: [CONSULTANT TO COMPLETE]

# 7. Why Actimise
Four punchy differentiators:
1. Rigorous evidence-based methodology — not generic advice
2. Actimise-powered delivery 3x faster than traditional consulting
3. Transparent client portal — you see everything as it's found
4. Findings backed by process data, not just interviews

# 8. Next Steps
Clear call to action to sign and return. Include a signature line placeholder.

---

Additional requirement: In Section 2 (Our Understanding of Your Situation), specifically name each stakeholder listed in the client context by name and role, and reference any baseline metrics by their exact name and current value. Write Section 2 as if you have studied this client specifically — the client should read it and think "they really listened", not "this could be for anyone".

CLIENT CONTEXT:
${contextData}`;

    const content = await generateText(systemPrompt, userPrompt, 4096);
    const [proposal] = await db.insert(proposalsTable).values({
      engagementId: engId,
      content,
    }).returning();
    await logActivity(engId, req.user!.userId, req.user!.name ?? req.user!.email, "content_generated", "Proposal generated");
    res.json(proposal);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/engagements/:engId/proposal", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  try {
    const [proposal] = await db.select().from(proposalsTable)
      .where(eq(proposalsTable.engagementId, engId))
      .orderBy(desc(proposalsTable.generatedAt))
      .limit(1);
    if (!proposal) { res.status(404).json({ error: "No proposal found" }); return; }
    res.json(proposal);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/engagements/:engId/proposal/:proposalId", requireConsultant, async (req, res): Promise<void> => {
  const proposalId = parseInt(Array.isArray(req.params.proposalId) ? req.params.proposalId[0] : req.params.proposalId, 10);
  const { content } = req.body as { content: string };
  if (!content?.trim()) { res.status(400).json({ error: "content is required" }); return; }
  try {
    const [updated] = await db.update(proposalsTable)
      .set({ content: content.trim(), isDraft: false })
      .where(eq(proposalsTable.id, proposalId))
      .returning();
    if (!updated) { res.status(404).json({ error: "Proposal not found" }); return; }
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ── Engagement completion ───────────────────────────────────────────────────
router.post("/engagements/:engId/complete", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  try {
    const [engagement] = await baseQuery().where(eq(engagementsTable.id, engId));
    if (!engagement) { res.status(404).json({ error: "Engagement not found" }); return; }
    if (engagement.status !== "active") { res.status(400).json({ error: "Engagement is not active" }); return; }

    const { override = false } = (req.body ?? {}) as { override?: boolean; completionSummary?: string };

    if (!override) {
      const [reviews, roiSummaryRows, finalReports, thirtyDayReviews] = await Promise.all([
        db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId)),
        db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId)),
        db.select().from(measureReportsTable).where(and(eq(measureReportsTable.engagementId, engId), eq(measureReportsTable.isDraft, false))),
        db.select().from(postImplReviewsTable).where(and(eq(postImplReviewsTable.engagementId, engId), eq(postImplReviewsTable.reviewType, "30_day"))),
      ]);
      const roi = roiSummaryRows[0];
      const missing: string[] = [];
      if (reviews.length === 0) missing.push("At least one post-implementation review must be completed");
      if (!roi || (!roi.costAvoided && !roi.roiNarrative)) missing.push("ROI must be calculated — open the Measure phase and run the ROI calculation");
      if (finalReports.length === 0) missing.push("A final report must be generated and published (mark as final in the Measure phase)");
      if (thirtyDayReviews.length === 0) missing.push("A 30-day post-implementation review must be recorded");
      if (missing.length > 0) {
        res.status(422).json({ blocked: true, missing, message: "Engagement cannot be marked complete until all delivery requirements are met." });
        return;
      }
    }

    const [clientCtx] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
    const [processCtx] = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId));

    const summaryPrompt = `Write a 3–4 sentence completion summary for a process improvement engagement. Be warm, specific, and outcome-focused. Use British English. No bullet points — flowing prose only.

Engagement: ${engagement.title}
Organisation: ${engagement.organisationName ?? "Unknown"}
Target process: ${clientCtx?.targetProcess ?? processCtx?.processName ?? "Not specified"}
Problem addressed: ${clientCtx?.problemStatement ?? "Not specified"}
Success criteria: ${clientCtx?.successCriteria ?? "Not specified"}

Summarise: what was delivered, primary improvements made, and headline outcomes achieved.`;

    const completionSummary = await generateText(
      "You are a senior management consultant writing a concise programme completion summary. Use British English. Be specific and outcome-focused.",
      summaryPrompt,
      512
    );

    const [updated] = await db.update(engagementsTable)
      .set({ status: "complete", completionSummary })
      .where(eq(engagementsTable.id, engId))
      .returning();

    await logActivity(engId, req.user!.userId, req.user!.name ?? req.user!.email, "engagement_completed", `Engagement marked complete by ${req.user!.name ?? req.user!.email}`);

    res.json({ ...updated, completionSummary });

    // Fire-and-forget: rebuild benchmark database from completed engagement
    fetch(`${process.env.API_BASE_URL ?? "http://localhost:8080"}/api/admin/benchmarks/update`, {
      method: "POST",
      headers: {
        authorization: req.headers.authorization ?? "",
        cookie: req.headers.cookie ?? "",
      },
    }).catch(() => {});

    // Fire-and-forget: send completion emails to all portal users
    const portalBase = process.env.APP_URL ?? "https://actimise.replit.app";
    const accessUsers = await getAccessUsers(engId);
    const portalUsers = accessUsers.filter(u => ["client_owner", "client_viewer"].includes(u.role));
    for (const u of portalUsers) {
      sendEngagementCompleteNotification({
        toEmail: u.email,
        toName: u.name ?? undefined,
        engagementTitle: engagement.title,
        orgName: engagement.organisationName ?? "",
        completionSummary,
        portalUrl: `${portalBase}/portal`,
      }).catch(() => {});
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ── Sub-engagements ────────────────────────────────────────────────────────
router.get("/engagements/:id/sub-engagements", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;
  const isConsultant = ["actimise_admin", "actimise_consultant"].includes(user.role);
  if (!isConsultant) {
    const [access] = await db.select({ id: engagementAccessTable.id })
      .from(engagementAccessTable)
      .where(and(
        eq(engagementAccessTable.engagementId, id),
        eq(engagementAccessTable.userId, user.userId),
      ));
    if (!access) { res.status(403).json({ error: "Forbidden" }); return; }
  }
  const children = await baseQuery().where(eq(engagementsTable.parentEngagementId, id));
  res.json(children);
});

// ── Activity log (portal-visible events) ────────────────────────────────────
const PORTAL_ACTIONS = [
  "phase_advanced", "phase_released", "phase_review_requested",
  "engagement_completed", "report_ready", "issue_resolved",
  "sop_generated", "artefact_released",
];

router.get("/engagements/:engId/activity", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  try {
    const user = req.user!;
    const isConsultant = ["actimise_admin", "actimise_consultant"].includes(user.role);
    if (!isConsultant) {
      const [access] = await db.select({ id: engagementAccessTable.id })
        .from(engagementAccessTable)
        .where(and(
          eq(engagementAccessTable.engagementId, engId),
          eq(engagementAccessTable.userId, user.userId),
        ));
      if (!access) { res.status(403).json({ error: "Forbidden" }); return; }
    }

    const whereClause = isConsultant
      ? eq(engagementActivityTable.engagementId, engId)
      : and(
          eq(engagementActivityTable.engagementId, engId),
          inArray(engagementActivityTable.action, PORTAL_ACTIONS),
        );

    const entries = await db.select().from(engagementActivityTable)
      .where(whereClause)
      .orderBy(desc(engagementActivityTable.createdAt))
      .limit(100);

    res.json(entries);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ── Bulk data export (GDPR right to portability) ─────────────────────────────
router.get("/engagements/:engId/export", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  try {
    const user = req.user!;
    const isConsultant = ["actimise_admin", "actimise_consultant"].includes(user.role);
    if (!isConsultant) {
      const [access] = await db.select({ id: engagementAccessTable.id })
        .from(engagementAccessTable)
        .where(and(
          eq(engagementAccessTable.engagementId, engId),
          eq(engagementAccessTable.userId, user.userId),
        ));
      if (!access) { res.status(403).json({ error: "Forbidden" }); return; }
    }

    const [engagement] = await baseQuery().where(eq(engagementsTable.id, engId));
    if (!engagement) { res.status(404).json({ error: "Engagement not found" }); return; }

    const [clientCtx] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
    const stakeholders = await db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId));
    const metrics = await db.select().from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId));

    const processStepsRaw = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
    const steps = decryptMany(processStepsRaw, ["title", "description"] as any);

    const rootCausesRaw = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
    const rootCauses = decryptMany(rootCausesRaw, ["title", "description"] as any);

    const recsRaw = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
    const recommendations = decryptMany(recsRaw, ["title", "description"] as any);

    const techRecsRaw = await db.select().from(techRecommendationsTable).where(eq(techRecommendationsTable.engagementId, engId));
    const techRecommendations = decryptMany(techRecsRaw, ["title", "description"] as any);

    const roadmapItems = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));

    const sopsRaw = await db.select().from(sopDocumentsTable).where(eq(sopDocumentsTable.engagementId, engId));
    const sops = decryptMany(sopsRaw, ["title", "content"] as any);

    const sopEntriesRaw = await db.select().from(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId));
    const sopEntries = decryptMany(sopEntriesRaw, ["title", "description"] as any);

    const [governance] = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId));

    const trainingRaw = await db.select().from(trainingMaterialsTable).where(eq(trainingMaterialsTable.engagementId, engId));
    const training = decryptMany(trainingRaw, ["title", "content"] as any);

    const postImplReviews = await db.select().from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId));
    const [roiSummary] = await db.select().from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId));
    const measureReports = await db.select().from(measureReportsTable).where(eq(measureReportsTable.engagementId, engId));

    const [proposal] = await db.select().from(proposalsTable)
      .where(eq(proposalsTable.engagementId, engId))
      .orderBy(desc(proposalsTable.generatedAt))
      .limit(1);

    await logActivity(engId, user.userId, user.name ?? user.email, "data_exported", `Client data export downloaded by ${user.name ?? user.email}`);

    res.setHeader("Content-Disposition", `attachment; filename="actimise-engagement-${engId}-export.json"`);
    res.setHeader("Content-Type", "application/json");
    res.json({
      exportedAt: new Date().toISOString(),
      engagement,
      phases: {
        discovery: { clientContext: clientCtx, stakeholders, baselineMetrics: metrics },
        capture: { processSteps: steps },
        analysis: { rootCauses },
        design: { recommendations, techRecommendations },
        plan: { roadmapItems },
        enable: { sops, sopEntries, governance, training },
        implement: { postImplReviews },
        measure: { roiSummary: roiSummary ?? null, measureReports },
      },
      proposal: proposal ?? null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ── Feedback summary for engagement header ──────────────────────────────────
router.get("/engagements/:engId/feedback-summary", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  try {
    const all = await db.select().from(phaseFeedbackTable).where(eq(phaseFeedbackTable.engagementId, engId));
    const totalResponses = all.length;
    const averageRating = totalResponses > 0
      ? parseFloat((all.reduce((s, f) => s + f.rating, 0) / totalResponses).toFixed(1))
      : null;
    const poorPhases = all.filter(f => f.rating <= 2).map(f => f.phase);
    res.json({ averageRating, totalResponses, poorPhases });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ── Post-diagnostic proposal ─────────────────────────────────────────────────
const PROPOSAL_CONTENT_FIELDS = ["content"] as const;
const DIAG_CTX_FIELDS = [
  "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
  "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject",
  "programSponsor","accountableOwner","regulatoryContext","scopeInScope","scopeOutOfScope",
] as const;
const DIAG_RC_FIELDS = ["title","description","opportunitySize","expectedKpiEffect"] as const;
const DIAG_ANALYSIS_FIELDS = ["inefficiencyExplanation","businessCaseEstimate","whatWeFoundSummary"] as const;

router.post("/engagements/:engId/post-diagnostic-proposal/generate", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId, req.user!.role)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }
  try {
    const [selectedApproach, rawCtx, rawRootCauses, rawAnalysis, rawRecs] = await Promise.all([
      fetchSelectedApproach(engId),
      db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
      db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
      db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, engId)),
      db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    ]);
    const context = rawCtx[0] ? decryptFields(rawCtx[0], DIAG_CTX_FIELDS) : null;
    const rootCauses = decryptMany(rawRootCauses, DIAG_RC_FIELDS);
    const analysis = rawAnalysis[0] ? decryptFields(rawAnalysis[0], DIAG_ANALYSIS_FIELDS) : null;
    const recommendations = decryptMany(rawRecs, ["title","description","expectedBenefit"] as any);

    const prompt = `You are a senior management consultant. Write a post-diagnostic proposal — a concise document sent to the client after the diagnostic phase to propose the full implementation engagement.

EVIDENCE INTEGRITY: Use only figures and findings from the data below. Do not invent statistics.

CLIENT CONTEXT: ${JSON.stringify(context)}
INEFFICIENCY SCORE: ${(rawAnalysis[0] as any)?.inefficiencyScore ?? "Not yet calculated"}/100
WHAT WE FOUND: ${(analysis as any)?.whatWeFoundSummary ?? "Diagnostic not yet complete"}
ROOT CAUSES IDENTIFIED: ${JSON.stringify(rootCauses.map(rc => ({ title: rc.title, severity: (rc as any).severity, opportunitySize: (rc as any).opportunitySize })))}
BUSINESS CASE ESTIMATE: ${JSON.stringify((analysis as any)?.businessCaseEstimate ?? "Not yet calculated")}
RECOMMENDATIONS (if generated): ${recommendations.length > 0 ? JSON.stringify(recommendations.map(r => ({ title: r.title, expectedBenefit: (r as any).expectedBenefit }))) : "Design phase not yet complete"}
PROPOSED APPROACH: ${selectedApproach ?? "To be agreed"}

Write a 600-900 word proposal document covering:
1. What We Found (3-4 sentences: the headline finding, written directly to the client)
2. The Root Causes (brief summary of the 2-3 most significant root causes in plain English)
3. What We Propose (the recommended approach and why it fits their situation)
4. Expected Outcomes (the quantified or directional benefits — use exact language from the business case estimate, no invented figures)
5. Our Proposed Next Steps (practical next steps: Capture sessions, timeline, what they need to make available)
6. Investment (placeholder text: 'The fee for this engagement is [TO BE CONFIRMED]. We will confirm the exact scope and fee within [X] working days.')

Write in a professional but human tone — like a letter from a senior consultant, not a marketing brochure. Use British English. Address the client directly ('your organisation', 'your team'). Do not use consultant jargon.`;

    const content = await generateText("You are a senior management consultant writing a client-facing proposal.", prompt, 2048);

    const existing = await db.select().from(postDiagnosticProposalsTable).where(eq(postDiagnosticProposalsTable.engagementId, engId));
    let result;
    if (existing[0]) {
      [result] = await db.update(postDiagnosticProposalsTable)
        .set(encryptFields({ content, isDraft: true } as any, PROPOSAL_CONTENT_FIELDS))
        .where(eq(postDiagnosticProposalsTable.engagementId, engId)).returning();
    } else {
      [result] = await db.insert(postDiagnosticProposalsTable)
        .values(encryptFields({ engagementId: engId, content, isDraft: true } as any, PROPOSAL_CONTENT_FIELDS))
        .returning();
    }
    res.json(decryptFields(result, PROPOSAL_CONTENT_FIELDS));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /engagements/:engId/suggest-followon ──────────────────────────────
router.post("/engagements/:engId/suggest-followon", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [eng] = await db.select().from(engagementsTable).where(eq(engagementsTable.id, engId));
  if (!eng) { res.status(404).json({ error: "Not found" }); return; }

  const CTX_FIELDS_LOCAL = ["problemStatement","targetProcess","painPoints","scopeOutOfScope","businessCaseReadiness"] as const;
  const RC_FIELDS_LOCAL = ["title","description"] as const;
  const [rawCtx] = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const ctx = rawCtx ? decryptFields(rawCtx, CTX_FIELDS_LOCAL) : null;
  const rawRCs = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  const rcs = decryptMany(rawRCs, RC_FIELDS_LOCAL);

  const unresolvedRCs = rawRCs.filter((rc: any) => rc.confidenceLevel !== "proven" || rcs.length === 0);
  const rcSummary = rcs.slice(0, 6).map((rc: any, i: number) => `${i + 1}. ${rc.title}: ${rc.description}`).join("\n");

  const prompt = `You are a senior consulting business development director. Based on this completed process improvement engagement, suggest ONE specific follow-on engagement opportunity for this client. Name the specific process or problem area, explain why it is a natural next step from what was just completed, and state the headline business case in one sentence. Write 2–3 sentences as a briefing for the consultant — not a sales pitch. Use British English.

Engagement title: ${eng.title}
Process/problem: ${(ctx as any)?.targetProcess ?? "Not specified"}
Original pain points: ${(ctx as any)?.painPoints ?? "Not specified"}
Out-of-scope areas (potential candidates): ${(ctx as any)?.scopeOutOfScope ?? "None documented"}
Root causes identified (${rcs.length}):
${rcSummary || "None documented"}
Unresolved/hypothesis root causes: ${unresolvedRCs.length}`;

  try {
    const suggestion = await generateText(
      "You are a senior consulting business development director. Use British English.",
      prompt,
      300
    );
    res.json({ suggestion: suggestion.trim() });
  } catch {
    res.status(500).json({ error: "Failed to generate suggestion" });
  }
});

router.get("/engagements/:engId/post-diagnostic-proposal", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [proposal] = await db.select().from(postDiagnosticProposalsTable).where(eq(postDiagnosticProposalsTable.engagementId, engId));
  if (!proposal) { res.json(null); return; }
  res.json(decryptFields(proposal, PROPOSAL_CONTENT_FIELDS));
});

router.post("/engagements/create-trial-for-user", requireConsultant, async (req, res): Promise<void> => {
  const { userId } = req.body;
  if (!userId) { res.status(400).json({ error: "userId is required" }); return; }
  try {
    const [user] = await db
      .select({ id: usersTable.id, name: usersTable.name, email: usersTable.email, organisationId: usersTable.organisationId })
      .from(usersTable)
      .where(eq(usersTable.id, Number(userId)))
      .limit(1);
    if (!user) { res.status(404).json({ error: "User not found" }); return; }
    if (!user.organisationId) { res.status(400).json({ error: "User has no organisation assigned. Set an organisation first." }); return; }

    const [org] = await db
      .select({ id: organisationsTable.id, name: organisationsTable.name })
      .from(organisationsTable)
      .where(eq(organisationsTable.id, user.organisationId))
      .limit(1);
    if (!org) { res.status(404).json({ error: "Organisation not found" }); return; }

    const [engagement] = await db
      .insert(engagementsTable)
      .values({
        title: `${org.name} — Free Process Diagnostic`,
        status: "active",
        currentPhase: 1,
        isFreeTrialEngagement: true,
        freeTrialEmail: user.email,
        organisationId: user.organisationId,
        deliveryMode: "reviewed",
        autoReleaseEnabled: false,
        clientCanAdvancePhase: false,
        clientVisiblePhase: 1,
      })
      .returning();

    await db.insert(engagementAccessTable).values({
      engagementId: engagement.id,
      userId: user.id,
      role: "client_owner",
    });

    await logActivity(engagement.id, (req as any).user?.id, "trial_created", `Free trial engagement created for ${user.email}`);
    res.status(201).json(engagement);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/engagements/:engId/upgrade-trial", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  try {
    const [eng] = await db
      .select()
      .from(engagementsTable)
      .where(eq(engagementsTable.id, engId))
      .limit(1);
    if (!eng) { res.status(404).json({ error: "Engagement not found" }); return; }
    if (!eng.isFreeTrialEngagement) { res.status(400).json({ error: "This engagement is not a free trial" }); return; }

    const [updated] = await db
      .update(engagementsTable)
      .set({ isFreeTrialEngagement: false })
      .where(eq(engagementsTable.id, engId))
      .returning();

    await logActivity(engId, (req as any).user?.id, "trial_upgraded", "Free trial upgraded to full engagement");
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/engagements/:engId/trial-reminder", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  try {
    const [eng] = await db
      .select({ id: engagementsTable.id, title: engagementsTable.title, freeTrialEmail: engagementsTable.freeTrialEmail, isFreeTrialEngagement: engagementsTable.isFreeTrialEngagement })
      .from(engagementsTable)
      .where(eq(engagementsTable.id, engId))
      .limit(1);
    if (!eng) { res.status(404).json({ error: "Engagement not found" }); return; }
    if (!eng.isFreeTrialEngagement || !eng.freeTrialEmail) { res.status(400).json({ error: "This engagement is not a free trial" }); return; }

    const trialUser = await db
      .select({ id: usersTable.id, name: usersTable.name, email: usersTable.email, organisationId: usersTable.organisationId })
      .from(usersTable)
      .where(eq(usersTable.email, eng.freeTrialEmail))
      .limit(1);

    if (!trialUser[0]) { res.status(404).json({ error: "Trial user not found" }); return; }

    const org = trialUser[0].organisationId
      ? await db.select({ name: organisationsTable.name }).from(organisationsTable).where(eq(organisationsTable.id, trialUser[0].organisationId)).limit(1)
      : [];

    const appUrl = process.env.APP_URL && process.env.APP_URL !== "https://actimise.replit.app"
      ? process.env.APP_URL
      : process.env.REPLIT_DEV_DOMAIN
        ? `https://${process.env.REPLIT_DEV_DOMAIN}`
        : "https://actimise.replit.app";

    await sendTrialReminderEmail({
      to: eng.freeTrialEmail,
      name: trialUser[0].name,
      companyName: org[0]?.name ?? "your organisation",
      portalUrl: `${appUrl}/portal/login`,
    });

    res.json({ sent: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/engagements/:engId/post-diagnostic-proposal", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { content, markedSentAt, isDraft } = req.body as { content?: string; markedSentAt?: string; isDraft?: boolean };
  const existing = await db.select().from(postDiagnosticProposalsTable).where(eq(postDiagnosticProposalsTable.engagementId, engId));
  const updateData: Record<string, unknown> = {};
  if (content !== undefined) updateData.content = content;
  if (markedSentAt !== undefined) updateData.markedSentAt = markedSentAt ? new Date(markedSentAt) : null;
  if (isDraft !== undefined) updateData.isDraft = isDraft;
  let result;
  if (existing[0]) {
    [result] = await db.update(postDiagnosticProposalsTable)
      .set(encryptFields(updateData as any, PROPOSAL_CONTENT_FIELDS))
      .where(eq(postDiagnosticProposalsTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(postDiagnosticProposalsTable)
      .values(encryptFields({ engagementId: engId, ...updateData } as any, PROPOSAL_CONTENT_FIELDS))
      .returning();
  }
  res.json(decryptFields(result!, PROPOSAL_CONTENT_FIELDS));
});

// 8A — Per-phase health overview for a single engagement
router.get("/engagements/:engId/health-overview", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(req.params.engId as string, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [
    [eng],
    ctx,
    stakeholders,
    processSteps,
    rootCauses,
    recommendations,
    roadmapItems,
    sopDocs,
    trainingMats,
    [govModel],
    postImplReviews,
    [roiSummary],
    [measureReport],
    baselineMetrics,
    accessRows,
  ] = await Promise.all([
    db.select({ currentPhase: engagementsTable.currentPhase, title: engagementsTable.title }).from(engagementsTable).where(eq(engagementsTable.id, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select({ id: stakeholdersTable.id }).from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId)),
    db.select({ id: processStepsTable.id }).from(processStepsTable).where(eq(processStepsTable.engagementId, engId)),
    db.select({ id: rootCausesTable.id, confidenceLevel: rootCausesTable.confidenceLevel, clientFeedbackResponse: rootCausesTable.clientFeedbackResponse }).from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
    db.select({ id: recommendationsTable.id, clientApprovalStatus: recommendationsTable.clientApprovalStatus, isDraft: recommendationsTable.isDraft }).from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    db.select({ id: roadmapItemsTable.id, status: roadmapItemsTable.status }).from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)),
    db.select({ id: sopDocumentsTable.id }).from(sopDocumentsTable).where(eq(sopDocumentsTable.engagementId, engId)),
    db.select({ id: trainingMaterialsTable.id }).from(trainingMaterialsTable).where(eq(trainingMaterialsTable.engagementId, engId)),
    db.select({ id: governanceModelTable.id }).from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId)),
    db.select({ id: postImplReviewsTable.id }).from(postImplReviewsTable).where(eq(postImplReviewsTable.engagementId, engId)),
    db.select({ id: roiSummaryTable.id }).from(roiSummaryTable).where(eq(roiSummaryTable.engagementId, engId)),
    db.select({ id: measureReportsTable.id }).from(measureReportsTable).where(eq(measureReportsTable.engagementId, engId)),
    db.select({ id: baselineMetricsTable.id }).from(baselineMetricsTable).where(eq(baselineMetricsTable.engagementId, engId)),
    db.select({ id: engagementAccessTable.id }).from(engagementAccessTable).where(eq(engagementAccessTable.engagementId, engId)),
  ]);

  if (!eng) { res.status(404).json({ error: "Not found" }); return; }

  const ctxRow = ctx[0];
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const contextFields = ["businessDescription", "targetProcess", "problemStatement", "successCriteria", "knownGaps"] as const;
  const contextFilled = ctxRow ? contextFields.filter(f => (ctxRow as any)[f]).length : 0;
  const contextGaps = contextFields.filter(f => !ctxRow || !(ctxRow as any)[f]);

  const rcWithClientFeedback = rootCauses.filter(rc => rc.clientFeedbackResponse).length;
  const rcHighConfidence = rootCauses.filter(rc => rc.confidenceLevel === "proven" || rc.confidenceLevel === "likely").length;

  const publishedRecs = recommendations.filter(r => !r.isDraft);
  const approvedRecs = publishedRecs.filter(r => r.clientApprovalStatus === "agreed").length;
  const concernRecs = publishedRecs.filter(r => r.clientApprovalStatus === "concern" || r.clientApprovalStatus === "blocked").length;
  const pendingRecs = publishedRecs.length - approvedRecs - concernRecs;

  const roadmapDone = roadmapItems.filter(r => r.status === "complete" || r.status === "done").length;
  const roadmapBlocked = roadmapItems.filter(r => r.status === "blocked").length;
  const roadmapInProgress = roadmapItems.filter(r => r.status === "in_progress").length;

  // Client engagement score (same 7 signals as baseQuery)
  const contextFullyFilled = ctxRow && contextFields.every(f => (ctxRow as any)[f]);

  const FIELD_LABELS: Record<string, string> = {
    businessDescription: "business description",
    targetProcess: "target process",
    problemStatement: "problem statement",
    successCriteria: "success criteria",
    knownGaps: "known gaps",
  };

  const clientEngagementSignals = [
    {
      label: "Stakeholders added",
      points: 15,
      achieved: stakeholders.length > 0,
      earned: stakeholders.length > 0 ? 15 : 0,
      evidence: stakeholders.length > 0
        ? `${stakeholders.length} stakeholder${stakeholders.length === 1 ? "" : "s"} mapped`
        : "No stakeholders added yet — add key contacts in the Discovery phase",
    },
    {
      label: "Discovery context filled",
      points: 20,
      achieved: !!contextFullyFilled,
      earned: contextFullyFilled ? 20 : 0,
      evidence: contextFullyFilled
        ? `All ${contextFields.length} key context fields completed`
        : contextFilled > 0
          ? `${contextFilled}/${contextFields.length} fields completed — missing: ${contextGaps.map(f => FIELD_LABELS[f] ?? f).join(", ")}`
          : "No context captured yet — run the AI interview or extract context",
    },
    {
      label: "Root cause feedback given",
      points: 15,
      achieved: rcWithClientFeedback > 0,
      earned: rcWithClientFeedback > 0 ? 15 : 0,
      evidence: rcWithClientFeedback > 0
        ? `${rcWithClientFeedback} of ${rootCauses.length} root cause${rootCauses.length === 1 ? "" : "s"} reviewed by client`
        : rootCauses.length > 0
          ? `${rootCauses.length} root cause${rootCauses.length === 1 ? "" : "s"} identified but no client feedback given yet`
          : "No root causes identified yet — complete the Analysis phase",
    },
    {
      label: "Recommendations agreed",
      points: 15,
      achieved: approvedRecs > 0,
      earned: approvedRecs > 0 ? 15 : 0,
      evidence: approvedRecs > 0
        ? `${approvedRecs} recommendation${approvedRecs === 1 ? "" : "s"} agreed${concernRecs > 0 ? `, ${concernRecs} raised concern${concernRecs === 1 ? "" : "s"}` : ""}${pendingRecs > 0 ? `, ${pendingRecs} awaiting response` : ""}`
        : publishedRecs.length > 0
          ? `${publishedRecs.length} recommendation${publishedRecs.length === 1 ? "" : "s"} published — none agreed by client yet`
          : "No recommendations published yet — complete the Design phase",
    },
    {
      label: "Baseline metrics added",
      points: 10,
      achieved: baselineMetrics.length > 0,
      earned: baselineMetrics.length > 0 ? 10 : 0,
      evidence: baselineMetrics.length > 0
        ? `${baselineMetrics.length} baseline metric${baselineMetrics.length === 1 ? "" : "s"} recorded`
        : "No baseline metrics added yet — record current performance in Discovery",
    },
    {
      label: "Post-implementation review done",
      points: 10,
      achieved: postImplReviews.length > 0,
      earned: postImplReviews.length > 0 ? 10 : 0,
      evidence: postImplReviews.length > 0
        ? `${postImplReviews.length} post-implementation review${postImplReviews.length === 1 ? "" : "s"} completed`
        : "No post-implementation review yet — complete after changes are live",
    },
    {
      label: "Multiple client users",
      points: 5,
      achieved: accessRows.length > 1,
      earned: accessRows.length > 1 ? 5 : 0,
      evidence: accessRows.length > 1
        ? `${accessRows.length} users with portal access`
        : accessRows.length === 1
          ? "Only 1 user with access — invite additional stakeholders via the portal"
          : "No client users with portal access yet",
    },
  ];

  const clientEngagementScore = clientEngagementSignals.reduce((sum, s) => sum + s.earned, 0);

  // Weekly update recency
  const wuRows = await db.execute(
    sql`SELECT COUNT(*)::int AS count, MAX(created_at) AS last_at FROM implement_weekly_updates WHERE engagement_id = ${engId}`
  ) as any;
  const wuRow = Array.isArray(wuRows) ? wuRows[0] : (wuRows?.rows?.[0]);
  const weeklyUpdateCount = Number(wuRow?.count ?? 0);
  const weeklyUpdateLastAt = wuRow?.last_at ? new Date(wuRow.last_at) : null;
  const weeklyUpdateRecent = weeklyUpdateLastAt ? weeklyUpdateLastAt > sevenDaysAgo : false;

  res.json({
    currentPhase: eng.currentPhase,
    title: eng.title,
    clientEngagementScore,
    clientEngagementSignals,
    phases: {
      discovery: {
        stakeholderCount: stakeholders.length,
        contextFieldsFilled: contextFilled,
        contextFieldsTotal: contextFields.length,
        contextGaps,
        hasContext: !!ctxRow,
      },
      capture: {
        stepCount: processSteps.length,
      },
      analyse: {
        rootCauseCount: rootCauses.length,
        rcHighConfidence,
        rcWithClientFeedback,
      },
      design: {
        publishedCount: publishedRecs.length,
        approvedCount: approvedRecs,
        concernCount: concernRecs,
        pendingFeedback: pendingRecs,
      },
      plan: {
        roadmapTotal: roadmapItems.length,
        roadmapDone,
        roadmapBlocked,
        roadmapInProgress,
      },
      enable: {
        sopCount: sopDocs.length,
        trainingCount: trainingMats.length,
        governanceAssigned: !!govModel,
      },
      implement: {
        weeklyUpdateCount,
        weeklyUpdateRecent,
        weeklyUpdateLastAt: weeklyUpdateLastAt?.toISOString() ?? null,
      },
      measure: {
        reviewCount: postImplReviews.length,
        roiCalculated: !!roiSummary,
        reportDelivered: !!measureReport,
      },
    },
  });
});

// ── Internal notes — consultant-only read/write ──────────────────────────────
router.get("/engagements/:id/internal-notes", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  const [eng] = await db.select({ id: engagementsTable.id, internalNotes: engagementsTable.internalNotes, leadConsultantId: engagementsTable.leadConsultantId })
    .from(engagementsTable).where(eq(engagementsTable.id, id));
  if (!eng) { res.status(404).json({ error: "Not found" }); return; }
  if (user.role === "actimise_consultant" && eng.leadConsultantId !== user.userId) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  res.json({ internalNotes: eng.internalNotes ?? "" });
});

router.patch("/engagements/:id/internal-notes", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  const [eng] = await db.select({ id: engagementsTable.id, leadConsultantId: engagementsTable.leadConsultantId })
    .from(engagementsTable).where(eq(engagementsTable.id, id));
  if (!eng) { res.status(404).json({ error: "Not found" }); return; }
  if (user.role === "actimise_consultant" && eng.leadConsultantId !== user.userId) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const body = z.object({ internalNotes: z.string().max(10000) }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  const [updated] = await db.update(engagementsTable)
    .set({ internalNotes: body.data.internalNotes || null })
    .where(eq(engagementsTable.id, id))
    .returning({ internalNotes: engagementsTable.internalNotes });

  res.json({ internalNotes: updated.internalNotes ?? "" });
});

export default router;
