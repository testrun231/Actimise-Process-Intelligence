import { useState } from "react";
import { ChevronDown, Info, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface PhaseGuideProps {
  phaseKey: string;
  defaultOpen?: boolean;
}

const PHASE_GUIDES: Record<string, {
  title: string;
  tagline: string;
  colour: string;
  whatItMeans: string;
  whatHappens: string[];
  whatYouGet: string;
  jargonBusters?: { term: string; plain: string }[];
}> = {
  discovery: {
    title: "Phase 1: Discovery",
    tagline: "Understanding your world before we start",
    colour: "border-violet-300 bg-violet-50 dark:border-violet-700 dark:bg-violet-950/30",
    whatItMeans: "Before anything else, your consultant needs to fully understand your organisation, your goals, and the process being improved. Think of this as the brief — getting aligned on what we're solving and why it matters.",
    whatHappens: [
      "You share background about your organisation, the team, and the industry you operate in.",
      "You describe the process we'll be working on — what it does, who's involved, and what's currently going wrong.",
      "You define what 'success' looks like at the end of this programme.",
    ],
    whatYouGet: "A shared understanding and agreed scope — so the whole programme is focused on what matters most to your business.",
    jargonBusters: [
      { term: "Engagement", plain: "The name for this improvement programme" },
      { term: "Scope", plain: "What's in and out of the work we're doing" },
    ],
  },
  capture: {
    title: "Phase 2: Capture",
    tagline: "Mapping exactly how things work today",
    colour: "border-blue-300 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/30",
    whatItMeans: "We document every step of your process as it actually happens right now — not how it's supposed to work, but how it really works in practice.",
    whatHappens: [
      "Your team shares each step in the process: what triggers it, who does it, what tools or systems are used, and how long it takes.",
      "We capture pain points, bottlenecks, and anything that causes delays or errors.",
      "The result is your 'AS-IS' process map — a complete picture of the current state.",
    ],
    whatYouGet: "A clear, factual record of your process that everyone agrees on — the foundation for all improvement work.",
    jargonBusters: [
      { term: "AS-IS process", plain: "A step-by-step map of how your process works right now, before any changes" },
      { term: "Bottleneck", plain: "A step where work piles up or slows down, holding up everything after it" },
      { term: "Automation candidate", plain: "A step that could potentially be done by software instead of a person" },
    ],
  },
  analysis: {
    title: "Phase 3: Diagnose",
    tagline: "Finding the real reasons things go wrong",
    colour: "border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/30",
    whatItMeans: "We analyse your process map to find where the problems are really coming from — not just the visible symptoms, but the root causes underneath.",
    whatHappens: [
      "We identify which steps are bottlenecks, which are manual when they could be automated, and which create unnecessary handovers.",
      "For each problem, we dig deeper using structured analysis techniques to find the root cause.",
      "We prioritise which problems will have the biggest impact if solved.",
    ],
    whatYouGet: "A clear list of root causes ranked by impact, with a solid evidence base for the recommendations that follow.",
    jargonBusters: [
      { term: "Root cause", plain: "The underlying reason a problem exists — not just what you can see, but why it's happening" },
      { term: "5-Why analysis", plain: "A technique where we ask 'why?' five times in a row to find the real cause of a problem" },
      { term: "Key observation", plain: "An important finding from the analysis that shapes our recommendations" },
    ],
  },
  design: {
    title: "Phase 4: Design",
    tagline: "Designing your improved future process",
    colour: "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30",
    whatItMeans: "Using what we've learned, we now design what your improved process should look like — your 'TO-BE' state — and recommend specific tools and technology to make it happen.",
    whatHappens: [
      "We produce specific recommendations for improving the process — removing unnecessary steps, automating manual work, fixing governance gaps.",
      "We design the TO-BE process map showing the optimised flow.",
      "We recommend technology tools that would help — such as workflow automation platforms or CRM integrations.",
      "We assess the impact of changes on your team and identify what needs to change.",
    ],
    whatYouGet: "A concrete design for the improved process, a technology shortlist, and a clear picture of what will change and who will be affected.",
    jargonBusters: [
      { term: "TO-BE process", plain: "What your process will look like after the improvements are made" },
      { term: "RACI matrix", plain: "A chart showing who is Responsible, Accountable, Consulted, and Informed for each step" },
      { term: "Change impact", plain: "The effect the new process will have on your team, systems, and ways of working" },
      { term: "Workflow automation", plain: "Using software to automatically carry out repetitive steps without human effort" },
    ],
  },
  plan: {
    title: "Phase 5: Plan",
    tagline: "Building your practical roadmap",
    colour: "border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30",
    whatItMeans: "We turn the design into a clear, prioritised plan — showing exactly what will be done, in what order, by whom, and by when.",
    whatHappens: [
      "We split improvements into three phases: Quick Wins (0–30 days), Medium Term (1–3 months), and Long Term (3–6 months).",
      "We identify the risks that could get in the way and put mitigation plans in place.",
      "We build the business case — the financial benefit of making these changes.",
    ],
    whatYouGet: "A fully scoped roadmap with priorities, owners, timelines, and a risk register — ready to take into delivery.",
    jargonBusters: [
      { term: "Quick win", plain: "An improvement that can be made quickly with minimal effort and immediate benefit" },
      { term: "Risk register", plain: "A list of things that could go wrong, how likely they are, and what we'll do about them" },
      { term: "Business case", plain: "The financial argument for making the changes — what it'll cost vs. what it'll save" },
    ],
  },
  enable: {
    title: "Phase 6: Enable",
    tagline: "Preparing your team for the new way of working",
    colour: "border-blue-300 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/30",
    whatItMeans: "Before changes go live, your team needs to be fully prepared. This phase covers training, updated procedures, and governance so nobody is caught off guard.",
    whatHappens: [
      "New Standard Operating Procedures (SOPs) are written — clear step-by-step guides for the new process.",
      "Training materials are created for each role that will be affected.",
      "A governance framework is put in place so the new process stays on track after we leave.",
      "Review milestones are set so you can check progress at 30, 60, and 90 days.",
    ],
    whatYouGet: "Your team fully briefed and equipped — with the training, procedures, and governance structures needed to succeed.",
    jargonBusters: [
      { term: "SOP", plain: "Standard Operating Procedure — a written step-by-step guide for how to do something correctly" },
      { term: "Governance framework", plain: "The rules, roles, and review meetings that keep the new process running properly over time" },
      { term: "KPI", plain: "Key Performance Indicator — a number that tells you whether the process is working well" },
    ],
  },
  implement: {
    title: "Phase 7: Implement",
    tagline: "Making the changes happen",
    colour: "border-orange-300 bg-orange-50 dark:border-orange-700 dark:bg-orange-950/30",
    whatItMeans: "This is where the plan becomes reality. Changes are made, tasks are tracked, and any blockers are flagged and resolved quickly.",
    whatHappens: [
      "Your team works through the roadmap tasks, completing Quick Wins first.",
      "You update the status of each task here as work progresses.",
      "If anything is blocking progress, you raise an issue and your consultant is notified.",
      "Progress is tracked in real time on this dashboard.",
    ],
    whatYouGet: "A live view of implementation progress, with a clear mechanism for surfacing and resolving blockers quickly.",
    jargonBusters: [
      { term: "Roadmap item", plain: "A specific task or change that needs to be completed as part of the improvement plan" },
      { term: "Blocked", plain: "A task that can't be progressed because something is in the way — flag it and we'll help" },
    ],
  },
  measure: {
    title: "Phase 8: Measure",
    tagline: "Proving the improvements are working",
    colour: "border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950/30",
    whatItMeans: "Once changes are in place, we measure whether they're actually delivering the benefits we planned for. This is how we hold the programme accountable.",
    whatHappens: [
      "We track KPIs before and after the change to prove the improvement.",
      "We review the business case — are the savings or gains materialising?",
      "Any shortfalls are identified and addressed.",
      "You receive a final report summarising the programme outcomes.",
    ],
    whatYouGet: "Evidence that the improvements worked — or a clear view of what still needs attention.",
    jargonBusters: [
      { term: "Baseline", plain: "The measurement of how the process performed before we made any changes" },
      { term: "Benefits realisation", plain: "The process of tracking whether the expected improvements actually happened" },
    ],
  },
};

export function PhaseGuide({ phaseKey, defaultOpen = false }: PhaseGuideProps) {
  const [open, setOpen] = useState(defaultOpen);
  const guide = PHASE_GUIDES[phaseKey];
  if (!guide) return null;

  return (
    <div className={cn("rounded-xl border-2 overflow-hidden mb-5", guide.colour)}>
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-start justify-between gap-4 p-4 text-left hover:brightness-95 transition-all"
      >
        <div className="flex items-start gap-3">
          <HelpCircle className="h-5 w-5 text-primary shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-sm text-foreground">{guide.title}</p>
            <p className="text-sm text-muted-foreground mt-0.5">{guide.tagline}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-muted-foreground font-medium hidden sm:block">{open ? "Hide guide" : "How does this work?"}</span>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </div>
      </button>

      {open && (
        <div className="px-4 pb-5 border-t border-current/10 bg-white/40 dark:bg-black/20 space-y-4 pt-4">
          {/* What it means */}
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1.5">
              <Info className="h-3 w-3" /> What this phase means for you
            </p>
            <p className="text-sm text-foreground leading-relaxed">{guide.whatItMeans}</p>
          </div>

          {/* What happens */}
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">What happens here</p>
            <ul className="space-y-1.5">
              {guide.whatHappens.map((item, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                  <span className="h-5 w-5 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* What you get */}
          <div className="bg-primary/8 rounded-lg px-3 py-2.5 border border-primary/20">
            <p className="text-xs font-bold uppercase tracking-wider text-primary mb-1">What you get out of it</p>
            <p className="text-sm text-foreground leading-relaxed">{guide.whatYouGet}</p>
          </div>

          {/* Jargon busters */}
          {guide.jargonBusters && guide.jargonBusters.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Plain English glossary</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {guide.jargonBusters.map((j, i) => (
                  <div key={i} className="bg-background/50 dark:bg-white/5 rounded-lg px-3 py-2 border">
                    <p className="text-xs font-semibold text-foreground">{j.term}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{j.plain}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
