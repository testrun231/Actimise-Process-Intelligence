import { Router } from "express";
import { db } from "@workspace/db";
import {
  sopEntriesTable,
  governanceModelTable,
  trainingMaterialsTable,
  processStepsTable,
  clientContextTable,
  recommendationsTable,
  roadmapItemsTable,
  rootCausesTable,
  engagementsTable,
  artefactReleasesTable,
  changeManagementPlanTable,
  stakeholdersTable,
  sopVersionsTable,
} from "@workspace/db";
import { eq, asc } from "drizzle-orm";
import { requireAuth, requireEngagementAccess, requireConsultant } from "../lib/auth";
import { generateText, extractJsonObject, extractJsonArray } from "../lib/ai";
import { fetchSelectedApproach, buildApproachBlock, buildSopApproachBlock, markPhaseGeneratedApproach } from "../lib/approach";
import { encryptFields, decryptFields, decryptMany } from "../lib/crypto";
import { checkAiRateLimit } from "../lib/ai-rate-limit";
import { isClientVisible } from "../lib/release-policy";

const router = Router();

// Apply auth to all routes; check per-engagement access for any :engId param.
router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

const SOP_FIELDS = ["stepName","purpose","scope","rolesAndResponsibilities","trigger","requiredInputs","procedure","decisionRules","qualityChecks","approvalRules","exceptionHandling","escalationPath","context"] as const;
const GOV_FIELDS = ["processOwner","reviewCadence","kpis","governanceStructure","escalationRoutes","day30Checkpoints","day60Checkpoints","day90Checkpoints"] as const;
const TRAINING_FIELDS = ["role","title","content"] as const;
const STEP_FIELDS = ["stepName","description","painPoints","inputs","outputs"] as const;
const CTX_FIELDS = [
  "businessDescription","sector","companySize","geography","targetProcess","problemStatement",
  "systemsInUse","previousAttempts","constraints","successCriteria","painPoints","processObject","knownGaps",
  "processTrigger","processEndState","processVolume","estimatedCycleTime","errorOrReworkRate","estimatedCostImpact",
  "programSponsor","accountableOwner","captureSessionCandidates","regulatoryContext","knownResistors",
  "integrationGaps","businessCaseReadiness","scopeInScope","scopeOutOfScope","scopeBoundaryNotes",
] as const;
const REC_FIELDS = ["title","description","expectedBenefit","affectedSteps"] as const;
const RC_FIELDS = ["title","description","whyChain","opportunitySize","expectedKpiEffect","linkedStepNames","rootCauseCategory","severity"] as const;
const ROADMAP_FIELDS = ["description","owner","timeline","dependencies"] as const;

router.get("/enable/:engId", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const user = req.user!;
  const isConsultant = ["actimise_admin","actimise_consultant"].includes(user.role);

  const [sops, governance, trainingMaterials, stakeholders] = await Promise.all([
    db.select().from(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId)).orderBy(asc(sopEntriesTable.id)),
    db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId)).then(rows => rows[0] ?? null),
    db.select().from(trainingMaterialsTable).where(eq(trainingMaterialsTable.engagementId, engId)).orderBy(asc(trainingMaterialsTable.id)),
    db.select({ id: stakeholdersTable.id, name: stakeholdersTable.name, role: stakeholdersTable.role }).from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId)).orderBy(asc(stakeholdersTable.id)),
  ]);

  let filteredSops = sops;
  let filteredTraining = trainingMaterials;
  if (!isConsultant) {
    const [eng, releases] = await Promise.all([
      db.select({ deliveryMode: engagementsTable.deliveryMode }).from(engagementsTable).where(eq(engagementsTable.id, engId)),
      db.select().from(artefactReleasesTable).where(eq(artefactReleasesTable.engagementId, engId)),
    ]);
    const isReviewedMode = eng[0]?.deliveryMode === "reviewed";
    if (isReviewedMode) {
      const releaseMap = new Map(releases.map(r => [`${r.artefactType}:${r.artefactId}`, r]));
      filteredSops = sops.filter(item => isClientVisible(false, releaseMap.get(`sop:${item.id}`) ?? null));
      filteredTraining = trainingMaterials.filter(item => isClientVisible(false, releaseMap.get(`training_material:${item.id}`) ?? null));
    }
  }

  res.json({
    sops: decryptMany(filteredSops, SOP_FIELDS),
    governance: governance ? decryptFields(governance, GOV_FIELDS) : null,
    trainingMaterials: decryptMany(filteredTraining, TRAINING_FIELDS),
    stakeholders,
  });
});

router.post("/enable/:engId/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId, req.user!.role)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." }); return;
  }

  const selectedApproach = await fetchSelectedApproach(engId);
  const enableApproachBlock = selectedApproach ? buildApproachBlock(selectedApproach, "enable") : "";
  const sopApproachBlock = selectedApproach ? buildSopApproachBlock(selectedApproach) : "";

  const rawSteps = await db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId));
  const steps = decryptMany(rawSteps, STEP_FIELDS);
  const tobe = steps.filter(s => s.layer === "tobe");
  const asis = steps.filter(s => s.layer === "asis");
  const targetSteps = tobe.length > 0 ? tobe : asis;
  const rawContext = await db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId));
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const rawRecs = await db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId));
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const rawRoadmap = await db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId));
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);
  const rawRootCauses = await db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId));
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);

  const rootCauseContextBlock = rootCauses.length > 0
    ? `ROOT CAUSES BEING ADDRESSED BY THIS PROGRAMME:\n${rootCauses.map(rc => `- [${(rc as any).severity?.toUpperCase() ?? "MEDIUM"} severity] ${rc.title}: ${rc.description}${(rc as any).whyChain ? `\n  Why-chain: ${(rc as any).whyChain}` : ""}${(rc as any).opportunitySize ? `\n  Opportunity: ${(rc as any).opportunitySize}` : ""}`).join("\n")}`
    : "";

  const hasSteps = targetSteps.length > 0;
  const sopContext = hasSteps
    ? `PROCESS STEPS TO CREATE SOPs FOR:\n${JSON.stringify(targetSteps)}`
    : `No process steps have been captured yet. Instead, generate SOPs based on the recommendations below — create one SOP per key recommendation or logical workstream.\n\nRECOMMENDATIONS:\n${JSON.stringify(recommendations)}\n\nROADMAP ITEMS:\n${JSON.stringify(roadmap)}`;

  const sopPrompt = `You are a senior process documentation specialist with 50 years of BA experience. Generate professional, industry-standard SOPs. Use British English throughout. Always generate at least 3–5 SOPs.
${enableApproachBlock}
${sopApproachBlock}

${sopContext}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}
${(context as any)?.regulatoryContext ? `\nREGULATORY REQUIREMENTS (SOPs must include compliance steps for these obligations):\n${(context as any).regulatoryContext}\n\nCOMPLIANCE REQUIREMENT: The regulatory context for this engagement includes the above. Where any SOP step touches a regulated activity, the procedure must explicitly reference the relevant obligation and the control that satisfies it.` : ""}

${rootCauseContextBlock ? rootCauseContextBlock + "\n\nIMPORTANT: Each SOP must include a 'context' field that explains which root cause(s) this procedure addresses and what improvement it delivers. Reference the root cause title and opportunity size where relevant." : ""}

Return a JSON array. Each SOP must be highly specific, role-named, and actionable:
[
  {
    "processStepId": null,
    "stepName": "<clear, specific name for this procedure>",
    "context": "<1-2 sentences: which root cause(s) this SOP addresses and what improvement it delivers — reference root cause titles from above; or 'Supports standardisation of the future-state process' if no direct root cause link>",
    "purpose": "<why this procedure exists — business rationale in 1-2 sentences>",
    "scope": "<what is in scope and explicitly what is out of scope>",
    "rolesAndResponsibilities": "<specific named roles and what each does — use RACI language>",
    "trigger": "<the specific event or condition that starts this procedure>",
    "requiredInputs": "<documents, data, system states required before starting>",
    "procedure": "<numbered sub-steps: 1. Do X\\n2. Check Y\\n3. Approve Z — be precise, minimum 5 steps>",
    "decisionRules": "<clear decision criteria: IF condition THEN action>",
    "qualityChecks": "<specific verification steps and acceptance criteria>",
    "approvalRules": "<who must approve what, under what conditions>",
    "exceptionHandling": "<what to do when things go wrong — specific scenarios>",
    "escalationPath": "<named roles and time thresholds for escalation>"
  }
]`;

  const sopRaw = await generateText("You are a process documentation expert. Use British English.", sopPrompt);
  let sops: Array<Record<string, unknown>> = [];
  try {
    const m = extractJsonArray(sopRaw);
    if (m) sops = JSON.parse(m);
  } catch { }

  // Build a step-name → recommendation lookup for traceability linkage
  const recsByStepName = new Map<string, typeof recommendations[number][]>();
  for (const rec of recommendations) {
    const affected = ((rec as any).affectedSteps ?? "").split(",").map((s: string) => s.trim().toLowerCase()).filter(Boolean);
    for (const stepKey of affected) {
      if (!recsByStepName.has(stepKey)) recsByStepName.set(stepKey, []);
      recsByStepName.get(stepKey)!.push(rec);
    }
  }

  await db.delete(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId));
  const insertedSops = [];
  for (const sop of sops) {
    const sopName = ((sop.stepName as string) ?? "").toLowerCase();
    // Find recommendations that mention this SOP's step name
    const matchedRecs = recommendations.filter(rec => {
      const affected = ((rec as any).affectedSteps ?? "").toLowerCase();
      return sopName && affected.includes(sopName.split(" ").slice(0, 3).join(" "));
    });
    const recsByKeyword = matchedRecs.length > 0 ? matchedRecs : [];
    const linkedRecIds = recsByKeyword.map(r => (r as any).id).filter(Boolean) as number[];
    const linkedRcIds = [...new Set(recsByKeyword.map(r => (r as any).linkedRootCauseId).filter(Boolean))] as number[];

    // Derive traceability status for this SOP
    const traceabilityStatus: "full" | "partial" | "none" =
      linkedRecIds.length > 0 && linkedRcIds.length > 0 ? "full"
      : linkedRecIds.length > 0 || linkedRcIds.length > 0 ? "partial"
      : "none";
    const traceabilityNote = traceabilityStatus === "full"
      ? `Operationalises ${linkedRecIds.length} recommendation(s) addressing ${linkedRcIds.length} root cause(s)`
      : traceabilityStatus === "partial"
      ? linkedRecIds.length > 0
        ? `Derived from recommendation(s); root cause link not yet fully confirmed`
        : `Operationalised from TO-BE design; diagnosis link incomplete`
      : "Operationalised from future-state process; diagnosis linkage not yet confirmed";

    const plainSop = {
      engagementId: engId,
      processStepId: (sop.processStepId as number | null) ?? null,
      stepName: (sop.stepName as string) ?? "Step",
      purpose: (sop.purpose as string) ?? null,
      scope: (sop.scope as string) ?? null,
      rolesAndResponsibilities: (sop.rolesAndResponsibilities as string) ?? null,
      trigger: (sop.trigger as string) ?? null,
      requiredInputs: (sop.requiredInputs as string) ?? null,
      procedure: (sop.procedure as string) ?? null,
      decisionRules: (sop.decisionRules as string) ?? null,
      qualityChecks: (sop.qualityChecks as string) ?? null,
      approvalRules: (sop.approvalRules as string) ?? null,
      exceptionHandling: (sop.exceptionHandling as string) ?? null,
      escalationPath: (sop.escalationPath as string) ?? null,
      context: (sop.context as string) ?? null,
      linkedRecommendationIds: linkedRecIds.length > 0 ? linkedRecIds : null,
      linkedRootCauseIds: linkedRcIds.length > 0 ? linkedRcIds : null,
      traceabilityNote,
      traceabilityStatus,
      isDraft: true,
    };
    const [entry] = await db.insert(sopEntriesTable).values(encryptFields(plainSop as any, SOP_FIELDS)).returning();
    insertedSops.push(decryptFields(entry, SOP_FIELDS));
  }

  const govPrompt = `Generate a structured governance framework for sustainable process ownership. Use British English throughout.
${enableApproachBlock}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

IMPLEMENTED CHANGES:
${JSON.stringify(recommendations)}

IMPLEMENTATION ROADMAP:
${JSON.stringify(roadmap)}

Return valid JSON (not an array). Be specific, structured, and use named roles from the context:
{
  "processOwner": "<specific named role with authority and accountability>",
  "reviewCadence": "<structured cadence: Daily: [what/who/duration]. Weekly: [what/who/duration]. Monthly: [what/who/duration]. Quarterly: [what/who/duration]>",
  "kpis": "<pipe-separated KPIs with targets: KPI Name: target | KPI Name: target>",
  "governanceStructure": "<steering committee, process council structure — who sits on it, quorum, mandate>",
  "escalationRoutes": "<tiered escalation: Level 1: [role] for [issue type] within [timeframe]. Level 2: [role] for [issue type] within [timeframe]>",
  "day30Checkpoints": "<specific items to review at 30 days — named metrics, named owners>",
  "day60Checkpoints": "<specific items to review at 60 days — named metrics, named owners>",
  "day90Checkpoints": "<specific items to review at 90 days — named metrics, named owners>"
}`;

  const govRaw = await generateText("You are a process governance expert. Use British English.", govPrompt);
  let gov: Record<string, string | null> = {};
  try {
    const m = extractJsonObject(govRaw);
    if (m) gov = JSON.parse(m);
  } catch { }

  const existingGov = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId));
  if (existingGov[0]) {
    await db.update(governanceModelTable).set(encryptFields({ ...gov, isDraft: true } as any, GOV_FIELDS)).where(eq(governanceModelTable.engagementId, engId));
  } else {
    await db.insert(governanceModelTable).values(encryptFields({ engagementId: engId, ...gov, isDraft: true } as any, GOV_FIELDS));
  }

  const trainingPrompt = `Generate structured, professional training materials based on the SOPs and client context. Use British English throughout.
${enableApproachBlock}
Produce materials calibrated to the programme approach above. The type and depth of training must match the approach:
1. A CLIENT-FACING quick reference guide (clear, jargon-free, practical steps)
2. A CONSULTANT/FACILITATOR guide (deeper context, facilitation notes, Q&A prep, change management tips)

SOPS GENERATED:
${JSON.stringify(insertedSops)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

Return valid JSON array:
[
  {
    "role": "<role name>",
    "type": "<quick_reference|facilitator_guide|e_learning>",
    "audience": "<client|consultant>",
    "title": "<descriptive material title>",
    "content": "<full structured content of the material — include headings, numbered steps, key points, and examples>"
  }
]

Include at minimum: a quick_reference for each process role (audience: client), and a facilitator_guide for the process owner (audience: consultant).`;

  const trainingRaw = await generateText("You are a training and organisational development expert. Use British English.", trainingPrompt);
  let materials: Array<Record<string, unknown>> = [];
  try {
    const m = extractJsonArray(trainingRaw);
    if (m) materials = JSON.parse(m);
  } catch { }

  await db.delete(trainingMaterialsTable).where(eq(trainingMaterialsTable.engagementId, engId));
  const insertedTraining = [];
  for (const mat of materials) {
    const plainMat = {
      engagementId: engId,
      role: (mat.role as string) ?? "All Staff",
      type: (mat.type as string) ?? "quick_reference",
      title: (mat.title as string) ?? "Training Material",
      content: (mat.content as string) ?? null,
      isDraft: true,
    };
    const [entry] = await db.insert(trainingMaterialsTable).values(encryptFields(plainMat as any, TRAINING_FIELDS)).returning();
    insertedTraining.push(decryptFields(entry, TRAINING_FIELDS));
  }

  const [finalGov] = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId));
  await markPhaseGeneratedApproach(engId, "enable", selectedApproach);
  res.json({
    sops: insertedSops,
    governance: finalGov ? decryptFields(finalGov, GOV_FIELDS) : null,
    trainingMaterials: insertedTraining,
  });
});

router.post("/enable/:engId/sops/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [selectedApproach, rawSteps, rawContext, rawRecs, rawRoadmap, rawRootCauses] = await Promise.all([
    fetchSelectedApproach(engId),
    db.select().from(processStepsTable).where(eq(processStepsTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
  ]);
  const steps = decryptMany(rawSteps, STEP_FIELDS);
  const tobe = steps.filter(s => s.layer === "tobe");
  const asis = steps.filter(s => s.layer === "asis");
  const targetSteps = tobe.length > 0 ? tobe : asis;
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);
  const { buildSopApproachBlock } = await import("../lib/approach");
  const sopApproachBlock = selectedApproach ? buildSopApproachBlock(selectedApproach) : "";

  const hasSteps = targetSteps.length > 0;
  const sopContext = hasSteps
    ? `PROCESS STEPS TO DOCUMENT:\n${JSON.stringify(targetSteps)}`
    : `No process steps have been captured yet. Generate SOPs based on the recommendations and roadmap — create one SOP per key recommendation or logical workstream.\n\nRECOMMENDATIONS:\n${JSON.stringify(recommendations)}\n\nROADMAP ITEMS:\n${JSON.stringify(roadmap)}`;

  const rootCauseBlock = rootCauses.length > 0
    ? `ROOT CAUSES BEING ADDRESSED:\n${rootCauses.map(rc => `- [${(rc as any).severity?.toUpperCase() ?? "MEDIUM"}] ${rc.title}: ${rc.description}`).join("\n")}\n\nIMPORTANT: Each SOP must include a 'context' field explaining which root cause(s) it addresses and what improvement it delivers.\n`
    : "";

  const prompt = `You are a senior process documentation specialist. Generate professional, industry-standard SOPs. Use British English throughout. Always generate at least 3–5 SOPs.
${sopApproachBlock}

${sopContext}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

${rootCauseBlock}
Return a JSON array. Each SOP must be highly specific, role-named, and actionable:
[
  {
    "processStepId": <step id or null>,
    "stepName": "<clear, specific name for this procedure>",
    "context": "<1-2 sentences: which root cause(s) this SOP addresses and what improvement it delivers>",
    "purpose": "<why this procedure exists — business rationale in 1-2 sentences>",
    "scope": "<what is in scope and explicitly what is out of scope>",
    "rolesAndResponsibilities": "<specific named roles and what each does — use RACI language>",
    "trigger": "<the specific event or condition that starts this procedure>",
    "requiredInputs": "<documents, data, system states required before starting>",
    "procedure": "<numbered sub-steps: 1. Do X\\n2. Check Y\\n3. Approve Z — be precise, minimum 5 steps>",
    "decisionRules": "<clear decision criteria: IF condition THEN action>",
    "qualityChecks": "<specific verification steps and acceptance criteria>",
    "approvalRules": "<who must approve what, under what conditions>",
    "exceptionHandling": "<what to do when things go wrong — specific scenarios>",
    "escalationPath": "<named roles and time thresholds for escalation>"
  }
]

Be highly specific. Use exact role names from the context. Number all procedure sub-steps.`;

  const raw = await generateText("You are a business process documentation expert.", prompt);

  let sops: Array<Record<string, unknown>> = [];
  try {
    const jsonStr = extractJsonArray(raw);
    if (jsonStr) sops = JSON.parse(jsonStr);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId));
  const inserted = [];
  for (const sop of sops) {
    const plainSop = {
      engagementId: engId,
      processStepId: (sop.processStepId as number | null) ?? null,
      stepName: (sop.stepName as string) ?? "Step",
      purpose: (sop.purpose as string) ?? null,
      scope: (sop.scope as string) ?? null,
      rolesAndResponsibilities: (sop.rolesAndResponsibilities as string) ?? null,
      trigger: (sop.trigger as string) ?? null,
      requiredInputs: (sop.requiredInputs as string) ?? null,
      procedure: (sop.procedure as string) ?? null,
      decisionRules: (sop.decisionRules as string) ?? null,
      qualityChecks: (sop.qualityChecks as string) ?? null,
      approvalRules: (sop.approvalRules as string) ?? null,
      exceptionHandling: (sop.exceptionHandling as string) ?? null,
      escalationPath: (sop.escalationPath as string) ?? null,
      context: (sop.context as string) ?? null,
      isDraft: true,
    };
    const [entry] = await db.insert(sopEntriesTable).values(encryptFields(plainSop as any, SOP_FIELDS)).returning();
    inserted.push(decryptFields(entry, SOP_FIELDS));
  }
  res.json(inserted);
});

router.patch("/enable/:engId/sops/:id", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;
  const [current] = await db.select().from(sopEntriesTable).where(eq(sopEntriesTable.id, id));
  if (!current) { res.status(404).json({ error: "Not found" }); return; }
  if (current.procedure) {
    await db.insert(sopVersionsTable).values({
      sopId: id,
      engagementId: engId,
      procedure: current.procedure,
      changedBy: user.userId,
      changedByName: user.name ?? user.email ?? "Unknown",
    });
  }
  const [sop] = await db.update(sopEntriesTable).set(encryptFields(req.body as any, SOP_FIELDS)).where(eq(sopEntriesTable.id, id)).returning();
  res.json(decryptFields(sop, SOP_FIELDS));
});

router.get("/enable/:engId/sops/:id/versions", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const versions = await db.select().from(sopVersionsTable).where(eq(sopVersionsTable.sopId, id)).orderBy(asc(sopVersionsTable.changedAt));
  res.json(versions.reverse());
});

router.post("/enable/:engId/sops/:id/restore", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const { procedure } = req.body as { procedure: string };
  const user = req.user!;
  const [current] = await db.select().from(sopEntriesTable).where(eq(sopEntriesTable.id, id));
  if (!current) { res.status(404).json({ error: "Not found" }); return; }
  if (current.procedure) {
    await db.insert(sopVersionsTable).values({
      sopId: id, engagementId: engId, procedure: current.procedure,
      changedBy: user.userId, changedByName: user.name ?? user.email ?? "Unknown",
    });
  }
  const [sop] = await db.update(sopEntriesTable).set(encryptFields({ procedure } as any, SOP_FIELDS)).where(eq(sopEntriesTable.id, id)).returning();
  res.json(decryptFields(sop, SOP_FIELDS));
});

router.post("/enable/:engId/governance/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [selectedApproach, rawContext, rawRecs, rawRoadmap] = await Promise.all([
    fetchSelectedApproach(engId),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    db.select().from(roadmapItemsTable).where(eq(roadmapItemsTable.engagementId, engId)),
  ]);
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const roadmap = decryptMany(rawRoadmap, ROADMAP_FIELDS);
  const { buildSopApproachBlock } = await import("../lib/approach");
  const enableApproachBlock = selectedApproach ? buildSopApproachBlock(selectedApproach) : "";

  const sponsorRef = (context as any)?.programSponsor ? `Programme Sponsor: ${(context as any).programSponsor}` : null;
  const ownerRef = (context as any)?.accountableOwner ? `Accountable Process Owner: ${(context as any).accountableOwner}` : null;

  const prompt = `Generate a governance model calibrated to the programme approach specified below. The governance structure, review cadence, and KPI depth MUST match the approach.
${enableApproachBlock}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}
${sponsorRef ? `\nNAMED INDIVIDUALS FROM DISCOVERY:\n${sponsorRef}${ownerRef ? "\n" + ownerRef : ""}\n\nCRITICAL: The processOwner field in your response MUST use the exact name and role from the Accountable Process Owner above if provided. Do not invent a generic title if a real name has been provided. The programme sponsor should be named in the escalation and steering governance where relevant.` : ""}
${(context as any)?.regulatoryContext ? `\nREGULATORY ESCALATION: The regulatory context for this engagement is: ${(context as any).regulatoryContext}. The escalationRoutes field must include a compliance/regulatory escalation path specifically referencing this context.` : ""}

IMPLEMENTED CHANGES:
${JSON.stringify(recommendations)}

ROADMAP:
${JSON.stringify(roadmap)}

Return valid JSON (not an array):
{
  "processOwner": "<specific role or position>",
  "reviewCadence": "<how often to review process performance>",
  "kpis": "<key performance indicators to track, with targets>",
  "governanceStructure": "<steering committee, process council, or other governance body>",
  "escalationRoutes": "<step-by-step escalation process>",
  "day30Checkpoints": "<what to review at 30 days>",
  "day60Checkpoints": "<what to review at 60 days>",
  "day90Checkpoints": "<what to review at 90 days>"
}`;

  const raw = await generateText("You are a process governance expert.", prompt);

  let gov: Record<string, string | null> = {};
  try {
    const jsonStr = extractJsonObject(raw);
    if (jsonStr) gov = JSON.parse(jsonStr);
  } catch { }

  const existing = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(governanceModelTable).set(encryptFields({ ...gov, isDraft: true } as any, GOV_FIELDS)).where(eq(governanceModelTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(governanceModelTable).values(encryptFields({ engagementId: engId, ...gov, isDraft: true } as any, GOV_FIELDS)).returning();
  }
  res.json(decryptFields(result, GOV_FIELDS));
});

router.patch("/enable/:engId/governance", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const existing = await db.select().from(governanceModelTable).where(eq(governanceModelTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(governanceModelTable).set(encryptFields(req.body as any, GOV_FIELDS)).where(eq(governanceModelTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(governanceModelTable).values(encryptFields({ engagementId: engId, ...req.body } as any, GOV_FIELDS)).returning();
  }
  res.json(decryptFields(result!, GOV_FIELDS));
});

router.post("/enable/:engId/training/generate", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);

  const [selectedApproach, rawSops, rawContext] = await Promise.all([
    fetchSelectedApproach(engId),
    db.select().from(sopEntriesTable).where(eq(sopEntriesTable.engagementId, engId)),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
  ]);
  const sops = decryptMany(rawSops, SOP_FIELDS);
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const { buildSopApproachBlock } = await import("../lib/approach");
  const trainingApproachBlock = selectedApproach ? buildSopApproachBlock(selectedApproach) : "";

  const prompt = `Generate training materials calibrated to the programme approach below. The type, depth, and format of materials MUST match the training style defined for this approach.
${trainingApproachBlock}

SOPS:
${JSON.stringify(sops)}

CLIENT CONTEXT:
${JSON.stringify(context ?? "Not available")}

Return valid JSON array. For each unique role in the SOPs, generate:
[
  {
    "role": "<role name>",
    "type": "<quick_reference|e-learning|facilitator_guide>",
    "title": "<material title>",
    "content": "<full content of the training material>"
  }
]

Include at minimum: a quick reference guide for each role, and a facilitator guide for the process owner.`;

  const raw = await generateText("You are a training and development expert.", prompt);

  let materials: Array<Record<string, unknown>> = [];
  try {
    const jsonStr = extractJsonArray(raw);
    if (jsonStr) materials = JSON.parse(jsonStr);
  } catch {
    res.status(500).json({ error: "Failed to parse AI response" });
    return;
  }

  await db.delete(trainingMaterialsTable).where(eq(trainingMaterialsTable.engagementId, engId));
  const inserted = [];
  for (const m of materials) {
    const plainMat = {
      engagementId: engId,
      role: (m.role as string) ?? "All Staff",
      type: (m.type as string) ?? "quick_reference",
      title: (m.title as string) ?? "Training Material",
      content: (m.content as string) ?? null,
      isDraft: true,
    };
    const [entry] = await db.insert(trainingMaterialsTable).values(encryptFields(plainMat as any, TRAINING_FIELDS)).returning();
    inserted.push(decryptFields(entry, TRAINING_FIELDS));
  }
  res.json(inserted);
});

router.patch("/enable/:engId/training/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [m] = await db.update(trainingMaterialsTable).set(encryptFields(req.body as any, TRAINING_FIELDS)).where(eq(trainingMaterialsTable.id, id)).returning();
  if (!m) { res.status(404).json({ error: "Not found" }); return; }
  res.json(decryptFields(m, TRAINING_FIELDS));
});

// Change Management Plan
const PLAN_FIELDS = ["planContent"] as const;

router.post("/enable/:engId/change-management/generate", requireConsultant, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  if (!checkAiRateLimit(engId, req.user!.userId, req.user!.role)) {
    res.status(429).json({ error: "Too many AI generations. Please wait before generating again." });
    return;
  }

  const [selectedApproach, rawContext, rawRecs, rawRootCauses, rawStakeholders] = await Promise.all([
    fetchSelectedApproach(engId),
    db.select().from(clientContextTable).where(eq(clientContextTable.engagementId, engId)),
    db.select().from(recommendationsTable).where(eq(recommendationsTable.engagementId, engId)),
    db.select().from(rootCausesTable).where(eq(rootCausesTable.engagementId, engId)),
    db.select().from(stakeholdersTable).where(eq(stakeholdersTable.engagementId, engId)),
  ]);
  const context = rawContext[0] ? decryptFields(rawContext[0], CTX_FIELDS) : null;
  const recommendations = decryptMany(rawRecs, REC_FIELDS);
  const rootCauses = decryptMany(rawRootCauses, RC_FIELDS);
  const stakeholders = rawStakeholders;

  const prompt = `You are a change management specialist. Generate a stakeholder communication plan for this process improvement programme.

APPROACH: ${selectedApproach ?? "Not specified"}
CLIENT CONTEXT: ${JSON.stringify(context)}
STAKEHOLDERS: ${JSON.stringify(stakeholders)}
KNOWN RESISTORS: ${(context as any)?.knownResistors ?? "None identified"}
PROGRAMME SPONSOR: ${(context as any)?.programSponsor ?? "Not identified"}
ACCOUNTABLE OWNER: ${(context as any)?.accountableOwner ?? "Not identified"}
ROOT CAUSES: ${JSON.stringify(rootCauses.map(rc => ({ title: rc.title, severity: (rc as any).severity })))}
KEY RECOMMENDATIONS: ${JSON.stringify(recommendations.map(r => ({ title: r.title, category: (r as any).category, changeManagementRisk: (r as any).changeManagementRisk })))}

Generate a change management communication plan. For LEAN: produce a 1-page communication note covering: who to brief, what to tell them, and when. For PRACTICAL/OPTIMAL: produce a structured plan covering:
1. Stakeholder communication sequence — who to tell first, second, third, and why
2. Key messages for each stakeholder group (especially sceptics and blockers — address their specific concerns)
3. Communication timeline aligned to the implementation roadmap
4. Resistance management — specific approaches for each known resistor
5. Success signals — what behaviours and reactions indicate change is landing well

Return as plain prose with clear headings. Use British English. Write it as a document the consultant can hand to the programme sponsor.`;

  const planContent = await generateText("You are a change management specialist.", prompt, 2048);

  const existing = await db.select().from(changeManagementPlanTable).where(eq(changeManagementPlanTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(changeManagementPlanTable)
      .set(encryptFields({ planContent, approach: selectedApproach, isDraft: true } as any, PLAN_FIELDS))
      .where(eq(changeManagementPlanTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(changeManagementPlanTable)
      .values(encryptFields({ engagementId: engId, planContent, approach: selectedApproach, isDraft: true } as any, PLAN_FIELDS))
      .returning();
  }
  res.json(decryptFields(result, PLAN_FIELDS));
});

router.get("/enable/:engId/change-management", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const [plan] = await db.select().from(changeManagementPlanTable).where(eq(changeManagementPlanTable.engagementId, engId));
  if (!plan) { res.json(null); return; }
  res.json(decryptFields(plan, PLAN_FIELDS));
});

router.patch("/enable/:engId/change-management", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const { planContent } = req.body as { planContent?: string };
  const existing = await db.select().from(changeManagementPlanTable).where(eq(changeManagementPlanTable.engagementId, engId));
  let result;
  if (existing[0]) {
    [result] = await db.update(changeManagementPlanTable)
      .set(encryptFields({ planContent, isDraft: false } as any, PLAN_FIELDS))
      .where(eq(changeManagementPlanTable.engagementId, engId)).returning();
  } else {
    [result] = await db.insert(changeManagementPlanTable)
      .values(encryptFields({ engagementId: engId, planContent, isDraft: false } as any, PLAN_FIELDS))
      .returning();
  }
  res.json(decryptFields(result!, PLAN_FIELDS));
});

export default router;
