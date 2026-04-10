import { Router } from "express";
import { db } from "@workspace/db";
import {
  engagementsTable, engagementAccessTable, organisationsTable, usersTable,
  engagementPresenceTable, engagementActivityTable,
  processContextTable, processStepsTable, rootCausesTable, tobeIterationsTable,
  evidenceSourcesTable,
} from "@workspace/db";
import { eq, and, sql, desc, inArray, gt } from "drizzle-orm";
import { requireAuth, requireConsultant } from "../lib/auth";
import { logActivity } from "../lib/activity";
import { CreateEngagementBody, UpdateEngagementBody, SetEngagementPhaseBody, AddEngagementAccessBody } from "@workspace/api-zod";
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
      leadConsultantId: engagementsTable.leadConsultantId,
      leadConsultantName: usersTable.name,
      parentEngagementId: engagementsTable.parentEngagementId,
      createdAt: engagementsTable.createdAt,
      updatedAt: engagementsTable.updatedAt,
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
  if (["actimise_admin", "actimise_consultant"].includes(user.role)) {
    engagements = await baseQuery().orderBy(desc(engagementsTable.updatedAt));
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

router.get("/engagements/dashboard", requireConsultant, async (_req, res): Promise<void> => {
  const engagements = await db.select().from(engagementsTable);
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

  // Create the organisation
  const [org] = await db.insert(organisationsTable).values({
    name: companyName.trim(),
    sector: sector ?? null,
    country: country ?? null,
    size: size ?? null,
  }).returning();

  // Create the engagement
  const engTitle = title?.trim() || `${companyName.trim()} — Process Improvement Programme`;
  const [eng] = await db.insert(engagementsTable).values({
    title: engTitle,
    organisationId: org.id,
    leadConsultantId: null,
  }).returning();

  // Grant this user client_owner access
  await db.insert(engagementAccessTable).values({
    engagementId: eng.id,
    userId: user.userId,
    role: "client_owner",
  });

  // Set user's organisationId if not already set
  await db.update(usersTable)
    .set({ organisationId: org.id })
    .where(and(eq(usersTable.id, user.userId), sql`${usersTable.organisationId} IS NULL`));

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
  const result = await baseQuery().where(eq(engagementsTable.id, id));
  if (!result[0]) { res.status(404).json({ error: "Not found" }); return; }

  const [accessUsers, subEngagements] = await Promise.all([
    getAccessUsers(id),
    baseQuery().where(eq(engagementsTable.parentEngagementId, id)).orderBy(engagementsTable.createdAt),
  ]);

  res.json({ ...result[0], accessUsers, subEngagements });
});

router.patch("/engagements/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const body = z.object({
    title: z.string().min(1).optional(),
    description: z.string().nullable().optional(),
    status: z.string().optional(),
    leadConsultantId: z.number().nullable().optional(),
    parentEngagementId: z.number().nullable().optional(),
  }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }
  await db.update(engagementsTable).set(body.data).where(eq(engagementsTable.id, id));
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
    // Discovery → Capture: PDP minimums — process must be meaningfully described
    const [ctx] = await db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId));
    const missing: string[] = [];
    if (!ctx?.processName?.trim()) missing.push("process name");
    if (!ctx?.processTrigger?.trim()) missing.push("trigger event (what starts the process)");
    if (!ctx?.endState?.trim()) missing.push("end state (what does done look like)");
    if (!ctx?.caseObject?.trim()) missing.push("process object (what flows through the process — e.g. client, invoice, claim)");
    if (missing.length > 0) {
      reasons.push(`Process Definition Pack is incomplete — missing: ${missing.join(", ")}`);
      actions.push("Open the Context tab and complete the missing Process Definition Pack fields before starting capture");
    }
    // Also require at least one role or team identified
    if (ctx && !ctx.teamsInvolved?.trim() && !ctx.rolesInvolved?.trim()) {
      reasons.push("No teams or roles have been identified — the process needs at least one team or role to be described");
      actions.push("In the Context tab, add the teams or roles involved in this process");
    }
  }

  if (fromPhase === 2) {
    // Capture → Diagnose: stronger readiness gates
    const [[ctx], steps, rawSources] = await Promise.all([
      db.select().from(processContextTable).where(eq(processContextTable.engagementId, engId)),
      db.select().from(processStepsTable)
        .where(and(eq(processStepsTable.engagementId, engId), eq(processStepsTable.layer, "asis"))),
      db.select({ id: sql<number>`id`, sourceType: evidenceSourcesTable.sourceType })
        .from(evidenceSourcesTable).where(eq(evidenceSourcesTable.engagementId, engId)),
    ]);

    // PDP core fields
    if (!ctx?.processName?.trim() || !ctx?.processTrigger?.trim() || !ctx?.endState?.trim()) {
      reasons.push("Process Definition Pack is missing core fields — process name, trigger event, and end state are all required");
      actions.push("Return to the Context tab and complete the Process Definition Pack before proceeding");
    }
    // Scope: at least scope boundaries must be defined
    if (!ctx?.scopeBoundaries?.trim() && !ctx?.inScope?.trim()) {
      reasons.push("Scope boundaries have not been defined — what is inside and outside scope must be stated before analysis");
      actions.push("In the Context tab, fill in the Scope Boundaries or In Scope / Out of Scope fields");
    }
    // Steps: minimum 5 meaningful AS-IS steps
    const contentSteps = steps.filter(s => s.stepType !== "start" && s.stepType !== "end");
    if (contentSteps.length < 5) {
      reasons.push(`Only ${contentSteps.length} AS-IS content step(s) captured — minimum 5 required for a meaningful diagnostic`);
      actions.push(`Map at least ${5 - contentSteps.length} more process steps in the AS-IS map before running analysis`);
    }
    // Evidence sources: at least one source must exist
    if (rawSources.length === 0) {
      reasons.push("No evidence sources have been added — analysis requires at least one captured evidence source (session, file, or note)");
      actions.push("Add an evidence source in the Sources tab — upload a process log, add a capture session, or paste a text note");
    }
    // Readiness score minimum
    const score = ctx?.captureStrengthScore ?? 0;
    if (score < 40) {
      reasons.push(`Capture readiness score is ${Math.round(score)}/100 — minimum 40 required for diagnostic analysis. Strengthen evidence depth, step coverage, and context completeness`);
      actions.push("Review the readiness breakdown in the Sessions tab to see which areas need strengthening");
    }
    // Role coverage: at least 2 distinct roles in steps or context
    const uniqueRoles = new Set(steps.map(s => s.swimlane ?? s.ownerRole).filter(Boolean)).size;
    if (uniqueRoles < 2 && !ctx?.teamsInvolved?.trim() && !ctx?.rolesInvolved?.trim()) {
      reasons.push("Role coverage is too thin — at least 2 distinct roles must be identified to produce a meaningful analysis");
      actions.push("Assign owner roles or swimlanes to process steps, or list the roles involved in the Context tab");
    }
  }

  if (fromPhase === 3) {
    // Diagnose → Design: root causes must be meaningful and linked
    const rcs = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
    if (rcs.length === 0) {
      reasons.push("No root causes have been identified — run the diagnostic analysis before designing the future state");
      actions.push("Go to the Diagnose tab and run the root cause analysis");
    } else {
      // At least one must have a symptom description (meaningful, not just auto-generated stub)
      const withSymptom = rcs.filter(rc => rc.symptomDescription?.trim() || rc.whyChain?.trim());
      if (withSymptom.length === 0) {
        reasons.push("Root causes exist but none have supporting symptom descriptions — analysis needs to be run or deepened");
        actions.push("In the Diagnose tab, run or re-run the analysis to generate evidence-backed root causes");
      }
      // At least one must be linked to evidence or steps
      const evidenceBacked = rcs.filter(rc => {
        const ids = rc.linkedEvidenceIds as any;
        const names = rc.linkedStepNames?.trim();
        return (Array.isArray(ids) && ids.length > 0) || !!names;
      });
      if (evidenceBacked.length === 0) {
        reasons.push("No root causes are linked to process steps or evidence — at least one finding must trace back to specific evidence");
        actions.push("In the Diagnose tab, expand a root cause and link it to evidence sources or affected process steps");
      }
      // At least one root cause must have a severity set
      const withSeverity = rcs.filter(rc => rc.severity && ["critical","high","medium"].includes(rc.severity));
      if (withSeverity.length === 0) {
        reasons.push("No root causes have meaningful severity ratings — re-run the analysis to generate properly classified findings");
        actions.push("Re-run the diagnostic analysis to ensure root causes are classified with severity levels");
      }
    }
  }

  if (fromPhase === 4) {
    // Design → Plan: TO-BE option must be substantive
    const iters = await db.select().from(tobeIterationsTable).where(eq(tobeIterationsTable.engagementId, engId));
    if (iters.length === 0) {
      reasons.push("No TO-BE process design has been generated — design the future state before planning implementation");
      actions.push("Go to the Design tab and generate at least one TO-BE process option");
    } else {
      // Selected approach must be set on the context
      const [ctx] = await db.select({ approach: processContextTable.selectedApproach })
        .from(processContextTable).where(eq(processContextTable.engagementId, engId));
      if (!ctx?.approach) {
        reasons.push("No approach has been selected (Lean / Practical / Optimal) — select your preferred TO-BE design option before planning");
        actions.push("In the Design tab, review the three TO-BE options and select the preferred approach");
      }
      // At least one iteration must have meaningful delta
      const withDelta = iters.filter(i => (i.deltaStepsRemoved ?? 0) > 0 || (i.deltaStepsAutomated ?? 0) > 0 || (i.deltaHandoffsReduced ?? 0) > 0);
      if (withDelta.length === 0) {
        reasons.push("The TO-BE design does not yet show measurable improvement over the AS-IS — regenerate the design to compute delta metrics");
        actions.push("In the Design tab, regenerate the TO-BE map to produce a design with quantified improvement over the AS-IS process");
      }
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
  await db.update(engagementsTable).set({ currentPhase: newPhase }).where(eq(engagementsTable.id, id));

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
  res.json(result[0]);
});

// Client-initiated phase advancement (no consultant required — any authenticated user with access)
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

export default router;
