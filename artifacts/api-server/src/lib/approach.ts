import { db } from "@workspace/db";
import { processContextTable } from "@workspace/db";
import { eq } from "drizzle-orm";

export type ApproachType = "lean" | "practical" | "optimal";
export type TrackedPhase = "design" | "plan" | "enable" | "implement" | "measure";

const PHASE_COL_MAP: Record<TrackedPhase, keyof typeof processContextTable> = {
  design: "designGeneratedWithApproach" as any,
  plan: "planGeneratedWithApproach" as any,
  enable: "enableGeneratedWithApproach" as any,
  implement: "implementGeneratedWithApproach" as any,
  measure: "measureGeneratedWithApproach" as any,
};

export async function markPhaseGeneratedApproach(engId: number, phase: TrackedPhase, approach: string | null): Promise<void> {
  if (!approach) return;
  const col = PHASE_COL_MAP[phase];
  const setObj: Record<string, string> = {};
  setObj[col as string] = approach;
  const [existing] = await db.select({ id: processContextTable.id }).from(processContextTable).where(eq(processContextTable.engagementId, engId));
  if (existing) {
    await db.update(processContextTable).set(setObj as any).where(eq(processContextTable.engagementId, engId));
  } else {
    await db.insert(processContextTable).values({ engagementId: engId, ...(setObj as any) });
  }
}

export async function fetchApproachContext(engId: number): Promise<{
  selectedApproach: ApproachType | null;
  designGeneratedWithApproach: string | null;
  planGeneratedWithApproach: string | null;
  enableGeneratedWithApproach: string | null;
  implementGeneratedWithApproach: string | null;
  measureGeneratedWithApproach: string | null;
}> {
  const [row] = await db.select({
    selectedApproach: processContextTable.selectedApproach,
    designGeneratedWithApproach: processContextTable.designGeneratedWithApproach,
    planGeneratedWithApproach: processContextTable.planGeneratedWithApproach,
    enableGeneratedWithApproach: processContextTable.enableGeneratedWithApproach,
    implementGeneratedWithApproach: processContextTable.implementGeneratedWithApproach,
    measureGeneratedWithApproach: processContextTable.measureGeneratedWithApproach,
  }).from(processContextTable).where(eq(processContextTable.engagementId, engId));
  const s = row?.selectedApproach;
  return {
    selectedApproach: (s === "lean" || s === "practical" || s === "optimal") ? s : null,
    designGeneratedWithApproach: row?.designGeneratedWithApproach ?? null,
    planGeneratedWithApproach: row?.planGeneratedWithApproach ?? null,
    enableGeneratedWithApproach: row?.enableGeneratedWithApproach ?? null,
    implementGeneratedWithApproach: row?.implementGeneratedWithApproach ?? null,
    measureGeneratedWithApproach: row?.measureGeneratedWithApproach ?? null,
  };
}

export async function fetchSelectedApproach(engId: number): Promise<ApproachType | null> {
  const [row] = await db
    .select({ selectedApproach: processContextTable.selectedApproach })
    .from(processContextTable)
    .where(eq(processContextTable.engagementId, engId));
  const val = row?.selectedApproach;
  if (val === "lean" || val === "practical" || val === "optimal") return val;
  return null;
}

const APPROACH_CONSULTANT_BRIEF: Record<ApproachType, {
  label: string;
  tagline: string;
  philosophy: string;
  designGuidance: string;
  enableGuidance: string;
  implementGuidance: string;
  measureGuidance: string;
  techStance: string;
  sopDepth: string;
  governanceStyle: string;
  trainingStyle: string;
  roiLens: string;
}> = {
  lean: {
    label: "Lean",
    tagline: "Governance & Clarity",
    philosophy: `The client has chosen a LEAN approach. This means: maximum impact with minimum change. Work entirely within existing systems, tools, and team structures. No new technology procurement. No large-scale transformation. Focus on fixing ownership ambiguities, eliminating redundant steps, adding governance checkpoints, and clarifying handoffs. This is the approach for clients with limited budget, limited change appetite, or time-critical delivery. A seasoned consultant would use Lean when the quick wins are obvious and a small number of process governance fixes will yield disproportionate value.`,
    designGuidance: `Design recommendations must be achievable with zero new technology spend. Prioritise: (1) eliminating approval bottlenecks by adjusting authority levels; (2) collapsing redundant handoffs by combining roles; (3) adding lightweight checklists or approval checkpoints using existing tools (email, spreadsheets, existing platforms); (4) documenting ownership with a clear RACI. Avoid any recommendation requiring new system procurement. Every recommendation must be deliverable by the existing team within 2–4 weeks. Priority categories: governance, standardise, elimination, consolidation. Automation and digitise should only appear if they use tools already licensed.`,
    enableGuidance: `SOPs should be concise, role-named one-page documents. Focus on ownership clarity: who does what, by when, and who to escalate to. Avoid lengthy narratives — use numbered steps, decision tables, and clear IF/THEN rules. Governance framework should be lightweight: monthly check-ins, a named process owner, a simple escalation path. Training should be brief awareness sessions rather than formal courses — a one-page quick reference card per role is ideal. No e-learning or formal training programmes.`,
    implementGuidance: `Roadmap should target 2–4 weeks total delivery. All tasks must use existing tools and team members — no new hires, no procurement. Group changes into: Week 1 (communication and ownership assignments), Week 2 (SOP distribution and awareness sessions), Week 3 (live trial with named process owner oversight), Week 4 (first governance check-in and sign-off). Minimal project management overhead.`,
    measureGuidance: `ROI measurement should be simple and low overhead. Key metrics: error-rate reduction, handoff quality (rework reduction), governance adherence (% of decisions made at the right level). Before/after comparison on 2–3 core KPIs. Monthly check-in is sufficient for reporting. No complex dashboard or reporting infrastructure required. Frame the ROI as cost avoided (time saved by eliminating rework) and quality improvement.`,
    techStance: `Technology recommendations must only include tools the client is already licensed for (e.g. Microsoft 365, Google Workspace). Do NOT recommend new software purchases. If automation is mentioned, it must use existing tools (Power Automate within M365, Google Apps Script, or similar). Flag any recommendation that would require procurement as out of scope for this approach.`,
    sopDepth: `Lean SOPs: concise (max 1 page per procedure), focused on role clarity and handoff ownership. Format: trigger → inputs → numbered steps → outputs → escalation. Avoid lengthy narrative. Prioritise coverage (all steps documented) over depth.`,
    governanceStyle: `Lightweight governance: named process owner, monthly review meeting, simple KPI scorecard (3–5 metrics), two-level escalation path. No steering committee or executive board required. Day-30/60/90 checkpoints should be simple pulse-checks, not formal reports.`,
    trainingStyle: `Quick reference cards (one page per role), brief team awareness session (30–60 minutes), no formal courses or e-learning. Facilitator guide is a simple talking-points document.`,
    roiLens: `Frame ROI around: cost of rework eliminated, time saved per case/transaction, reduction in escalations. Use conservative estimates. Avoid speculative large figures. Emphasise speed of payback (typically 4–8 weeks).`,
  },

  practical: {
    label: "Practical",
    tagline: "Sensible Redesign",
    philosophy: `The client has chosen a PRACTICAL approach. This means: targeted, evidence-based improvements using mostly existing systems with selective new tooling where the ROI justifies it. This is the recommended starting point for most engagements. A seasoned consultant would use Practical when root causes are clearly identified, the team has moderate change appetite, and there is appetite for a structured but not exhaustive transformation. Delivers strong value within a 6–12 week window.`,
    designGuidance: `Design recommendations should directly address the top 3–5 root causes with a pragmatic balance of effort and impact. Include a mix of: (1) process redesign (eliminate or consolidate steps); (2) targeted automation using existing or low-cost tools; (3) governance improvements; (4) one or two selective new technology adoptions where clearly justified by ROI. Recommendations should be ordered by impact-to-effort ratio. For automation, name specific tools that are commonly available in the client's sector and budget. Include quick wins (deliverable in weeks 1–4) alongside medium-term changes (weeks 5–12). All categories are in scope: automation, elimination, consolidation, resequence, digitise, governance, standardise.`,
    enableGuidance: `SOPs should be comprehensive and role-specific: step-by-step procedures, clear decision rules, exception handling, and escalation paths. Each SOP should cover a full process or sub-process. Governance framework should include a named process owner, a process council or working group with defined membership, structured 30/60/90-day checkpoints, and a KPI dashboard. Training should be role-specific: a quick reference guide for each role plus a structured facilitator guide for the process owner. Consider a short e-learning module for high-volume roles.`,
    implementGuidance: `Roadmap should run 6–12 weeks. Structure as: Phase 1 (weeks 1–4, quick wins and SOP publication), Phase 2 (weeks 5–8, core changes and system configurations), Phase 3 (weeks 9–12, full deployment, training, and first review). Include formal status reviews every two weeks. Name task owners using generic role titles if actual names are unknown. Track dependencies clearly — some tasks will be blocked by others.`,
    measureGuidance: `Measure KPIs across three dimensions: efficiency (cycle time, throughput), quality (error rate, rework rate, customer satisfaction), and cost (cost per transaction, FTE time savings). Run 30/60/90-day post-implementation reviews with clear before/after comparisons against the baseline. Calculate full ROI including implementation costs. Produce a structured executive summary at 90 days.`,
    techStance: `Technology recommendations should be specific and commercially realistic. Recommend real products by name (e.g. Microsoft Power Automate, UiPath, ServiceNow, Salesforce, Celonis). Include 1–3 selective new tool recommendations where clearly ROI-positive. Distinguish between tools already available in existing licences and those requiring new spend. Avoid speculative enterprise-grade tooling unless client context clearly supports it.`,
    sopDepth: `Practical SOPs: comprehensive and role-specific. Cover trigger, inputs, step-by-step procedure (minimum 5–8 steps), decision rules, quality checks, approval rules, exception handling, and escalation path. 2–4 pages per SOP is appropriate. Prioritise the highest-volume or highest-risk process steps.`,
    governanceStyle: `Structured governance: named process owner with clear mandate, process working group meeting monthly, escalation to senior leadership if required. KPI dashboard covering 5–8 metrics. Day-30/60/90 checkpoints should include: specific items reviewed, named owners, decisions to be made, and sign-off criteria.`,
    trainingStyle: `Role-specific quick reference guides (2–4 pages each), structured facilitator guide for process owner (covering facilitation notes, likely Q&A, and change management tips). Consider a short e-learning module (15–30 mins) for high-volume roles. Training should be scheduled, not ad-hoc.`,
    roiLens: `Calculate ROI using: time savings (hours/year × average FTE cost), error reduction (cost of rework eliminated), quality improvements (customer satisfaction uplift), and cost avoidance. Compare against implementation cost and engagement cost. Produce a payback period. 30/60/90-day review should compare actual vs. projected improvements.`,
  },

  optimal: {
    label: "Optimal",
    tagline: "Best Future State",
    philosophy: `The client has chosen an OPTIMAL approach. This means: the best possible future state without constraint, using best-practice tooling, full automation where viable, and end-to-end process redesign. This approach is for clients with executive buy-in, dedicated change management resources, and a multi-month programme commitment. A seasoned consultant with 50 years of experience would use Optimal when the client has a complex, high-volume, or strategically critical process and the leadership team is committed to transformation. The investment is higher, but so is the competitive differentiation and long-term return.`,
    designGuidance: `Design recommendations should aim for the maximum achievable future state. Include: (1) full end-to-end process redesign, questioning every step; (2) maximum automation — RPA, AI, workflow orchestration — wherever viable; (3) system integration and data architecture improvements; (4) organisation design changes if needed (role consolidation, new capabilities); (5) best-practice benchmarking applied directly to recommendations. Do not constrain recommendations by current technology estate. Reference industry best practices and competitor approaches. Think like a McKinsey or Accenture partner designing the future-state operating model. All categories in scope at highest depth.`,
    enableGuidance: `Produce a full procedure library: a comprehensive SOP for every process step, sub-step, and exception scenario. Governance should include an executive steering board with defined terms of reference, a process council, named process owner with KPIs tied to their performance objectives, and a structured continuous improvement programme. Training should include role-specific e-learning modules, facilitator-led workshops, a structured change communication plan, and manager briefing packs. A formal change management programme is required — name the approach (e.g. ADKAR, Prosci, Kotter).`,
    implementGuidance: `Programme runs 3–6 months with a formal change management plan. Structure as: Discovery/Sign-off (weeks 1–2), Design Freeze (weeks 3–4), Build/Configure (weeks 5–10), User Acceptance Testing (weeks 11–12), Training Rollout (weeks 13–14), Go-Live with Hypercare (weeks 15–16), Stabilisation and Review (weeks 17–24). Executive steering group meets fortnightly. Dedicated project manager required. Stakeholder communication workstream runs throughout.`,
    measureGuidance: `Implement a comprehensive performance dashboard covering all KPIs across efficiency, quality, cost, customer experience, and employee satisfaction. Conduct benchmark comparison against industry peers and best-in-class. Produce an executive reporting pack with trend analysis. Full business-case validation at 90 days and 6 months — actual vs. projected benefits. The ROI narrative should be board-ready: quantified, evidenced, and forward-looking. Include a continuous improvement roadmap for year two.`,
    techStance: `Technology recommendations should represent best-in-class for this sector and process type. Include enterprise automation (UiPath, Automation Anywhere, Blue Prism for RPA; Microsoft Copilot, AWS Bedrock, or similar for AI), process mining (Celonis, Signavio), workflow orchestration (ServiceNow, Pega), and integration platforms (MuleSoft, Boomi). Do not shy away from significant technology investment if the ROI justifies it. Include build vs. buy analysis and reference enterprise licensing models. Name implementation partners where relevant.`,
    sopDepth: `Optimal SOPs: full procedure library — a comprehensive document for every process step, sub-step, and exception. Each SOP should be 4–8 pages, covering: purpose, scope, roles (RACI), trigger, inputs, step-by-step procedure (minimum 10 steps with decision branches), decision rules, quality controls, approval matrix, exception scenarios, escalation with time thresholds, and links to related procedures. Include version control and review date.`,
    governanceStyle: `Executive governance: steering board with C-suite representation, process council with named members and terms of reference, named process owner with performance objectives tied to KPIs, continuous improvement committee meeting monthly. Formal governance charter document. Day-30/60/90 checkpoints are formal governance milestones with executive sign-off and benefits realisation tracking.`,
    trainingStyle: `Full learning programme: e-learning modules (role-specific, 30–60 mins each), facilitator-led workshops (half-day for complex roles), manager briefing packs, change champion network, structured onboarding for new starters. Formal change communication plan covering: awareness, desire, knowledge, ability, reinforcement (ADKAR model). Training effectiveness measured via assessment scores and post-training performance data.`,
    roiLens: `Comprehensive ROI analysis: quantify all benefit streams (time savings, cost avoidance, revenue impact, quality improvement, risk reduction, customer satisfaction). Benchmark against industry peers. Full sensitivity analysis. Produce a board-ready business case validation document at 90 days and 6 months. Include a 3-year benefits projection with NPV and IRR if implementation costs are significant.`,
  },
};

const APPROACH_PLAN_GUIDANCE: Record<ApproachType, string> = {
  lean: `Planning must be fast and lightweight. The implementation roadmap should target 2–4 weeks total. Structure it as a simple prioritised action list: Week 1 (assign ownership, communicate scope), Week 2 (publish SOPs, run awareness sessions), Week 3 (trial period with named process owner oversight), Week 4 (first governance check-in). All tasks must use existing team members — no new hires. No lengthy Gantt charts or formal project management apparatus. Risks should focus on adoption and behaviour change, not technology. Quick wins must be genuinely achievable in days, not weeks.`,
  practical: `Planning should produce a structured, phased 12-week roadmap. Phase 1 (weeks 1–4): quick wins and SOP publication. Phase 2 (weeks 5–8): core process changes and any targeted system configurations. Phase 3 (weeks 9–12): full deployment, role-specific training, and first structured review. Include a RAID log (Risks, Assumptions, Issues, Dependencies). Name task owners by role. Risks should cover people, process, technology, and change management dimensions with realistic likelihood/impact scoring. Quick wins should include specific governance assignments and easy process fixes that create visible momentum.`,
  optimal: `Planning must deliver a full programme plan across 3–6 months. Structure as named workstreams (Process Redesign, Technology Implementation, Change Management, Governance & Compliance, Training & Enablement). Include an executive steering group with fortnightly cadence. Milestone gates should include: Discovery/Sign-off, Design Freeze, Build/Configure, UAT, Training Rollout, Go-Live with Hypercare, Stabilisation and Benefits Realisation. Risks should be comprehensive — covering all dimensions including executive sponsorship, data migration, system integration, and organisational resistance. Change management must be treated as a workstream in its own right, not an afterthought. Quick wins in week 1 should be visible executive commitments that signal the programme is real.`,
};

export function buildApproachBlock(approach: ApproachType, phase: "design" | "enable" | "implement" | "plan" | "measure"): string {
  const brief = APPROACH_CONSULTANT_BRIEF[approach];
  const phaseMap: Record<string, string> = {
    design: brief.designGuidance,
    enable: brief.enableGuidance,
    implement: brief.implementGuidance,
    plan: APPROACH_PLAN_GUIDANCE[approach],
    measure: brief.measureGuidance,
  };
  return `
═══════════════════════════════════════════════════════
PROGRAMME APPROACH: ${brief.label.toUpperCase()} — ${brief.tagline}
═══════════════════════════════════════════════════════

PHILOSOPHY:
${brief.philosophy}

SPECIFIC GUIDANCE FOR THIS ${phase.toUpperCase()} PHASE:
${phaseMap[phase]}

YOU MUST: Ensure ALL your output strictly reflects this approach. Do not mix approaches or default to generic consulting advice. A client reading this output should immediately recognise it as ${brief.label}-aligned.
═══════════════════════════════════════════════════════
`;
}

export function buildTechApproachBlock(approach: ApproachType): string {
  const brief = APPROACH_CONSULTANT_BRIEF[approach];
  return `
═══════════════════════════════════════════════════════
PROGRAMME APPROACH — TECHNOLOGY STANCE: ${brief.label.toUpperCase()}
═══════════════════════════════════════════════════════
${brief.techStance}
═══════════════════════════════════════════════════════
`;
}

export function buildSopApproachBlock(approach: ApproachType): string {
  const brief = APPROACH_CONSULTANT_BRIEF[approach];
  return `
═══════════════════════════════════════════════════════
PROGRAMME APPROACH — SOP DEPTH: ${brief.label.toUpperCase()}
═══════════════════════════════════════════════════════
${brief.sopDepth}

GOVERNANCE STYLE: ${brief.governanceStyle}

TRAINING STYLE: ${brief.trainingStyle}
═══════════════════════════════════════════════════════
`;
}
