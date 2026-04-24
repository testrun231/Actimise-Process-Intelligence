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
  tobeMapToolGuidance: string;
  sopDepth: string;
  governanceStyle: string;
  trainingStyle: string;
  roiLens: string;
}> = {
  lean: {
    label: "Lean",
    tagline: "Governance & Clarity",
    philosophy: `The client has chosen a LEAN approach. This means: maximum impact with minimum change. Work entirely within existing systems, tools, and team structures. No new technology procurement whatsoever. No large-scale transformation. Focus on fixing ownership ambiguities, eliminating redundant steps, adding governance checkpoints, and clarifying handoffs. This is the approach for clients with limited budget, limited change appetite, or time-critical delivery. A seasoned consultant would use Lean when the quick wins are obvious and a small number of process governance fixes will yield disproportionate value.`,
    designGuidance: `Design recommendations must be achievable with zero new technology spend. Prioritise: (1) eliminating approval bottlenecks by adjusting authority levels; (2) collapsing redundant handoffs by combining roles; (3) adding lightweight checklists or approval checkpoints using existing tools (email, spreadsheets, existing platforms); (4) documenting ownership with a clear RACI. Avoid any recommendation requiring new system procurement. Every recommendation must be deliverable by the existing team within 2–4 weeks. Priority categories: governance, standardise, elimination, consolidation. Automation and digitise may only appear if they use tools the client is already licensed for.`,
    enableGuidance: `SOPs should be concise, role-named one-page documents. Focus on ownership clarity: who does what, by when, and who to escalate to. Avoid lengthy narratives — use numbered steps, decision tables, and clear IF/THEN rules. Governance framework should be lightweight: monthly check-ins, a named process owner, a simple escalation path. Training should be brief awareness sessions rather than formal courses — a one-page quick reference card per role is ideal. No e-learning or formal training programmes.`,
    implementGuidance: `Roadmap should target 2–4 weeks total delivery. All tasks must use existing tools and team members — no new hires, no procurement. Group changes into: Week 1 (communication and ownership assignments), Week 2 (SOP distribution and awareness sessions), Week 3 (live trial with named process owner oversight), Week 4 (first governance check-in and sign-off). Minimal project management overhead.`,
    measureGuidance: `ROI measurement should be simple and low overhead. Key metrics: error-rate reduction, handoff quality (rework reduction), governance adherence (% of decisions made at the right level). Before/after comparison on 2–3 core KPIs. Monthly check-in is sufficient for reporting. No complex dashboard or reporting infrastructure required. Frame the ROI as cost avoided (time saved by eliminating rework) and quality improvement.`,
    techStance: `CRITICAL — LEAN TECHNOLOGY RULE: Do NOT recommend any new software products, SaaS tools, or platforms that the client does not already use. Technology recommendations must only reference tools the client is already licensed for (from the existing systems list). If automation is mentioned, it must use existing tools only (e.g. Power Automate if M365 is already in use, Google Apps Script if Google Workspace is in use). Do NOT suggest identity verification platforms, new CRM systems, document management tools, or any third-party service that would require new procurement. Any such suggestion is strictly out of scope for a Lean approach and would mislead the client.`,
    tobeMapToolGuidance: `LEAN TOOL RULE — STRICTLY ENFORCED:
- For the "systemTool" field: you MUST use tools from the EXISTING SYSTEMS list above, or leave as "none".
- Do NOT introduce any new tool name not already present in the existing systems list.
- Do NOT recommend specialist platforms, SaaS products, identity verification services, document management systems, or any software requiring new procurement.
- If a step currently uses "none" and no existing system is appropriate, keep it as "none".
- The Lean future state uses better-organised people and existing systems — NOT new technology.
- Set isExistingSystem=true for any existing tool used. isExistingSystem=false is not permitted for a Lean approach.`,
    sopDepth: `Lean SOPs: concise (max 1 page per procedure), focused on role clarity and handoff ownership. Format: trigger → inputs → numbered steps → outputs → escalation. Avoid lengthy narrative. Prioritise coverage (all steps documented) over depth.`,
    governanceStyle: `Lightweight governance: named process owner, monthly review meeting, simple KPI scorecard (3–5 metrics), two-level escalation path. No steering committee or executive board required. Day-30/60/90 checkpoints should be simple pulse-checks, not formal reports.`,
    trainingStyle: `Quick reference cards (one page per role), brief team awareness session (30–60 minutes), no formal courses or e-learning. Facilitator guide is a simple talking-points document.`,
    roiLens: `Frame ROI around: cost of rework eliminated, time saved per case/transaction, reduction in escalations. Use conservative estimates. Avoid speculative large figures. Emphasise speed of payback (typically 4–8 weeks).`,
  },

  practical: {
    label: "Practical",
    tagline: "Sensible Redesign",
    philosophy: `The client has chosen a PRACTICAL approach. This means: targeted, evidence-based improvements using mostly existing systems with selective new tooling where the ROI clearly justifies it. This is the recommended starting point for most engagements. A seasoned consultant would use Practical when root causes are clearly identified, the team has moderate change appetite, and there is appetite for a structured but not exhaustive transformation. Delivers strong value within a 6–12 week window.`,
    designGuidance: `Design recommendations should directly address the top 3–5 root causes with a pragmatic balance of effort and impact. Include a mix of: (1) process redesign (eliminate or consolidate steps); (2) targeted automation using existing or low-cost tools; (3) governance improvements; (4) one or two selective new technology adoptions where clearly justified by ROI and appropriate for the client's sector and size. Recommendations should be ordered by impact-to-effort ratio. Include quick wins (deliverable in weeks 1–4) alongside medium-term changes (weeks 5–12). All categories are in scope: automation, elimination, consolidation, resequence, digitise, governance, standardise.`,
    enableGuidance: `SOPs should be comprehensive and role-specific: step-by-step procedures, clear decision rules, exception handling, and escalation paths. Each SOP should cover a full process or sub-process. Governance framework should include a named process owner, a process council or working group with defined membership, structured 30/60/90-day checkpoints, and a KPI dashboard. Training should be role-specific: a quick reference guide for each role plus a structured facilitator guide for the process owner. Consider a short e-learning module for high-volume roles.`,
    implementGuidance: `Roadmap should run 6–12 weeks. Structure as: Phase 1 (weeks 1–4, quick wins and SOP publication), Phase 2 (weeks 5–8, core changes and system configurations), Phase 3 (weeks 9–12, full deployment, training, and first review). Include formal status reviews every two weeks. Name task owners using generic role titles if actual names are unknown. Track dependencies clearly — some tasks will be blocked by others.`,
    measureGuidance: `Measure KPIs across three dimensions: efficiency (cycle time, throughput), quality (error rate, rework rate, customer satisfaction), and cost (cost per transaction, FTE time savings). Run 30/60/90-day post-implementation reviews with clear before/after comparisons against the baseline. Calculate full ROI including implementation costs. Produce a structured executive summary at 90 days.`,
    techStance: `Technology recommendations must be proportionate to the client's actual size, sector, and operational complexity. Before recommending any tool, ask: does this business genuinely need this level of sophistication?

SCALE FIRST: If the client is a small or mid-sized business (under ~200 staff, or without a dedicated IT function), recommendations must come from the SME-appropriate tier: tools like Zapier, Make, Monday.com, Notion, Jira, HubSpot, Typeform, Airtable, Xero, Calendly, Trello, Slack, Microsoft Lists, or Google Workspace add-ons. These solve real problems affordably and are deployed without enterprise IT involvement.

AVOID OVERKILL: Do NOT recommend enterprise platforms (ServiceNow, Pega, Salesforce Enterprise, MuleSoft, Celonis, UiPath, Blue Prism, Power Pages, Copilot Studio, Boomi, SAP, Oracle) unless the client context explicitly shows enterprise-scale: high transaction volumes (tens of thousands/month), a dedicated IT/procurement team, existing enterprise licences, or a clearly enterprise-grade existing technology stack. Recommending these to an SME is a credibility failure — it signals the consultant hasn't understood the client.

Include 1–3 selective new tool recommendations where clearly ROI-positive and realistic given the client's context. Distinguish clearly between tools already available in existing licences and those requiring new spend.`,
    tobeMapToolGuidance: `PRACTICAL TOOL RULE:
- Strongly prefer tools from the EXISTING SYSTEMS list — use them wherever they are fit for purpose.
- For 1–3 high-impact steps where an existing tool is fundamentally inadequate, you may recommend a specific new tool — but it must be: (a) a commonly available, affordable product appropriate for this client's sector and company size, and (b) clearly justified by a specific process problem.
- Avoid recommending multiple new tools across different steps — be selective.
- Set isExistingSystem=true for tools from the existing list; false only for genuinely new recommendations.`,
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
    techStance: `Technology recommendations should represent the best achievable future state for this specific client — scaled to their actual business size, sector, and complexity. Best-in-class does NOT mean most expensive or most complex; it means the right tool for this client at their stage.

SCALE TO CONTEXT: Read the client profile carefully before selecting tools.
- SME (under ~200 staff, no dedicated IT team): Best-in-class means tools like Zapier, HubSpot, Jira, Typeform, Monday.com, Notion, Xero, or sector-specific SaaS. These are the right recommendation even in an Optimal approach for a small business.
- Mid-market (200–2,000 staff, some IT capability): Consider Salesforce Professional, Zendesk, Power Automate, Dynamics 365, or mid-tier RPA like Automation Anywhere SMB Edition — only if complexity genuinely warrants it.
- Enterprise (2,000+ staff, IT function, procurement team, existing enterprise licences): Enterprise-grade platforms like ServiceNow, Celonis, UiPath, MuleSoft, Pega, or SAP may be appropriate — but still only if the process complexity and volume justify the overhead.

AVOID ENTERPRISE OVERKILL: Recommending ServiceNow, Copilot Studio, Power Pages, MuleSoft, Blue Prism, or Celonis to a 30-person business is a serious credibility failure. It tells the client the consultant hasn't listened. For smaller clients, even under Optimal approach, recommend the smartest achievable tooling — not the most impressive-sounding.

Do not shy away from significant technology investment if the ROI and client scale genuinely justify it. Include build vs. buy analysis and name implementation partners where relevant. Always explain why the recommended tool is right for THIS client specifically.`,
    tobeMapToolGuidance: `OPTIMAL TOOL RULE:
- Design for the best possible future state. Consider replacing or augmenting any existing system where it is a fundamental constraint on process performance.
- Recommend specific, named products appropriate for the client's sector, company size, and process complexity. Choose from best-in-class for the sector.
- Every new tool recommendation must be justified by a specific AS-IS problem it solves.
- Set isExistingSystem=true for tools from the existing list; false for new recommendations.`,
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

export function buildTobeMapApproachBlock(approach: ApproachType): string {
  const brief = APPROACH_CONSULTANT_BRIEF[approach];
  return `
═══════════════════════════════════════════════════════
PROGRAMME APPROACH: ${brief.label.toUpperCase()} — ${brief.tagline}
═══════════════════════════════════════════════════════

PHILOSOPHY:
${brief.philosophy}

DESIGN GUIDANCE FOR THIS PHASE:
${brief.designGuidance}

SYSTEM TOOL RULES FOR THIS TO-BE MAP:
${brief.tobeMapToolGuidance}

YOU MUST: Ensure every process step and every system tool recommendation strictly reflects the ${brief.label} approach. A reviewer should immediately recognise this as a ${brief.label}-aligned future state. Violating the tool rules above is a critical error.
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
