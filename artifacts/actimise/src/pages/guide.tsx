import { useState } from "react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";
import {
  ChevronDown, ChevronRight, CheckCircle2, Clock, Users, FileText,
  Mic, BarChart3, Lightbulb, Map, Rocket, GraduationCap, Wrench,
  TrendingUp, AlertTriangle, Info, Star, Zap, Shield, Target,
  MessageSquare, Database, BookOpen, ArrowRight, Play,
} from "lucide-react";

const PHASES = [
  {
    number: 1,
    name: "Discovery",
    icon: Map,
    colour: "bg-violet-500",
    lightBg: "bg-violet-50 dark:bg-violet-500/10",
    border: "border-violet-200 dark:border-violet-500/30",
    text: "text-violet-700 dark:text-violet-300",
    duration: "1–2 weeks",
    description: "We establish context, agree on scope, and set clear objectives. You'll complete a structured intake questionnaire and meet with your Actimise consultant to align on goals.",
    youDo: [
      "Complete the engagement context questionnaire",
      "Identify the process(es) to be analysed",
      "Confirm which systems and teams are involved",
      "Share any existing process documentation",
    ],
  },
  {
    number: 2,
    name: "Capture",
    icon: Mic,
    colour: "bg-blue-500",
    lightBg: "bg-blue-50 dark:bg-blue-500/10",
    border: "border-blue-200 dark:border-blue-500/30",
    text: "text-blue-700 dark:text-blue-300",
    duration: "2–4 weeks",
    description: "Live process recording sessions where team members walk through their work step by step. AI transcribes and structures everything in real time — no notes needed.",
    youDo: [
      "Schedule 45–90 minute sessions with process participants",
      "Walk through each process step live in the session",
      "Explain what you click, who you contact, and what triggers each action",
      "Highlight any exceptions, workarounds, or pain points as you go",
    ],
  },
  {
    number: 3,
    name: "Analysis",
    icon: BarChart3,
    colour: "bg-cyan-500",
    lightBg: "bg-cyan-50 dark:bg-cyan-500/10",
    border: "border-cyan-200 dark:border-cyan-500/30",
    text: "text-cyan-700 dark:text-cyan-300",
    duration: "1–2 weeks",
    description: "AI analyses captured data to surface inefficiencies, bottlenecks, automation opportunities, and risk areas. Your consultant reviews and validates findings with you.",
    youDo: [
      "Review the AI-generated analysis report",
      "Confirm or challenge the findings with your insider knowledge",
      "Provide any missing context the AI couldn't infer",
      "Prioritise which improvements matter most to your team",
    ],
  },
  {
    number: 4,
    name: "Design",
    icon: Lightbulb,
    colour: "bg-amber-500",
    lightBg: "bg-amber-50 dark:bg-amber-500/10",
    border: "border-amber-200 dark:border-amber-500/30",
    text: "text-amber-700 dark:text-amber-300",
    duration: "1–2 weeks",
    description: "Future-state process maps and redesigned workflows are drafted. You collaborate to shape a new way of working that's leaner, clearer, and better suited to your team.",
    youDo: [
      "Review proposed future-state process designs",
      "Flag anything that won't work in your specific context",
      "Approve or request changes to the new workflow maps",
      "Identify stakeholders who need to sign off on changes",
    ],
  },
  {
    number: 5,
    name: "Plan",
    icon: Target,
    colour: "bg-orange-500",
    lightBg: "bg-orange-50 dark:bg-orange-500/10",
    border: "border-orange-200 dark:border-orange-500/30",
    text: "text-orange-700 dark:text-orange-300",
    duration: "1 week",
    description: "A detailed implementation roadmap is built — phased, prioritised, and resourced. Quick wins are separated from longer-term initiatives so you can start delivering value immediately.",
    youDo: [
      "Confirm resource availability for implementation",
      "Review and approve the phased roadmap",
      "Identify any dependencies or blockers",
      "Assign internal owners to each initiative",
    ],
  },
  {
    number: 6,
    name: "Enable",
    icon: GraduationCap,
    colour: "bg-green-500",
    lightBg: "bg-green-50 dark:bg-green-500/10",
    border: "border-green-200 dark:border-green-500/30",
    text: "text-green-700 dark:text-green-300",
    duration: "1–2 weeks",
    description: "Change management planning and training materials are developed. Teams are prepared for the new way of working before anything is switched on.",
    youDo: [
      "Identify which teams and roles are affected",
      "Review training materials and communication plans",
      "Nominate change champions within your organisation",
      "Set up any new tools, permissions, or system configurations",
    ],
  },
  {
    number: 7,
    name: "Implement",
    icon: Wrench,
    colour: "bg-rose-500",
    lightBg: "bg-rose-50 dark:bg-rose-500/10",
    border: "border-rose-200 dark:border-rose-500/30",
    text: "text-rose-700 dark:text-rose-300",
    duration: "2–8 weeks",
    description: "Changes are deployed in controlled phases. Automation blueprints are activated, processes go live, and teams work the new way under monitored conditions.",
    youDo: [
      "Follow the phased rollout plan agreed in Planning",
      "Import and configure automation blueprints (your consultant will guide you)",
      "Run parallel operations during transition to catch issues early",
      "Escalate any blockers to your consultant promptly",
    ],
  },
  {
    number: 8,
    name: "Measure",
    icon: TrendingUp,
    colour: "bg-indigo-500",
    lightBg: "bg-indigo-50 dark:bg-indigo-500/10",
    border: "border-indigo-200 dark:border-indigo-500/30",
    text: "text-indigo-700 dark:text-indigo-300",
    duration: "Ongoing",
    description: "ROI is tracked, metrics are reviewed, and the programme is evaluated against its original objectives. Lessons learned feed into future improvement cycles.",
    youDo: [
      "Provide actual time and cost data post-implementation",
      "Attend the review session to assess outcomes against targets",
      "Share feedback on what worked and what didn't",
      "Identify the next improvement opportunity",
    ],
  },
];

const PREPARE_ITEMS = [
  {
    icon: Users,
    title: "Identify your process participants",
    desc: "Make a list of everyone who touches the process — not just team leads, but the people who actually do the work day to day. Front-line staff often know the most about workarounds, exceptions, and where time is really lost.",
  },
  {
    icon: FileText,
    title: "Gather existing documentation",
    desc: "Collect any SOPs, process maps, flowcharts, or training materials that exist — even informal ones. Out-of-date documentation is still useful as a starting point and helps the AI understand the intended process versus what actually happens.",
  },
  {
    icon: Database,
    title: "List your key systems",
    desc: "Write down every software system, spreadsheet, shared drive, and communication tool involved in the process. Include anything people log into, copy and paste from, or use as a record — even if it feels too small to mention.",
  },
  {
    icon: Clock,
    title: "Note approximate timings",
    desc: "If you have a rough sense of how long each part of the process takes, jot it down. Even estimates are useful — they help the AI calibrate inefficiency scores and identify where time is disproportionately lost.",
  },
  {
    icon: AlertTriangle,
    title: "Flag known pain points",
    desc: "Before your first session, make a mental (or written) note of the things that regularly go wrong, slow things down, or frustrate the team. These are exactly what the process will surface — having them ready means you can be specific.",
  },
  {
    icon: MessageSquare,
    title: "Brief your team",
    desc: "Let participants know what to expect: they'll walk through their work as if demonstrating it to a colleague, and the session is recorded to support AI analysis. Reassure them it is about improving the process, not evaluating individual performance.",
  },
];

const STAKEHOLDER_ROLES = [
  {
    role: "Frontline process staff",
    why: "The most important voice in the room. They know every workaround, every exception, and every informal step that doesn't exist in any document. Without them, the captured process will reflect how management thinks the work happens rather than how it actually does.",
    what: "Walk through the process live, step by step, in their own words. Describe what they click, who they contact, what triggers each action, and what happens when things go wrong.",
    schedule: "One or two dedicated capture sessions per key role. Avoid group sessions for this — individuals speak more candidly alone.",
    icon: "👩‍💼",
    colour: "border-blue-200 dark:border-blue-500/30",
    bg: "bg-blue-50 dark:bg-blue-500/10",
    text: "text-blue-700 dark:text-blue-300",
  },
  {
    role: "Process owners / team managers",
    why: "They understand the intended process, the policy constraints, the performance targets, and the history of why certain decisions were made. They also flag what senior leadership needs to see in any recommended change.",
    what: "Review and validate capture session outputs. Provide context the AI cannot infer — why the process was designed this way, what has been tried before, what is non-negotiable.",
    schedule: "A 45-minute review session after each capture batch, plus sign-off on the future-state design.",
    icon: "👔",
    colour: "border-violet-200 dark:border-violet-500/30",
    bg: "bg-violet-50 dark:bg-violet-500/10",
    text: "text-violet-700 dark:text-violet-300",
  },
  {
    role: "IT / systems administrators",
    why: "They know the actual capabilities and limitations of your systems — not what the vendor claimed, but what actually works in your environment. They can immediately identify whether a proposed automation is feasible or would require costly infrastructure changes.",
    what: "Provide system inventory details, confirm API availability, flag integration constraints, and review automation blueprints before implementation.",
    schedule: "A systems context session early in Discovery, and a technical review session during the Design and Plan phases.",
    icon: "💻",
    colour: "border-cyan-200 dark:border-cyan-500/30",
    bg: "bg-cyan-50 dark:bg-cyan-500/10",
    text: "text-cyan-700 dark:text-cyan-300",
  },
  {
    role: "Compliance / risk / legal",
    why: "Any process that touches data, money, contracts, or regulated activities has constraints that must be surfaced early. Finding out a proposed improvement violates a regulatory requirement during implementation is far more costly than finding out during Design.",
    what: "Review the process scope and flag any regulatory, audit, or contractual requirements that the future-state design must accommodate.",
    schedule: "A brief scope review session in Discovery. A second review of the proposed future-state design before it is finalised.",
    icon: "⚖️",
    colour: "border-amber-200 dark:border-amber-500/30",
    bg: "bg-amber-50 dark:bg-amber-500/10",
    text: "text-amber-700 dark:text-amber-300",
  },
  {
    role: "Finance / commercial stakeholders",
    why: "They can provide the actual cost data — staff hours, error rates, rework costs, penalty clauses — that turns process analysis into a credible business case. They also validate whether the ROI projections in the Measure phase are accurate.",
    what: "Provide current cost baselines, validate the financial assumptions in the analysis report, and confirm post-implementation savings in the Measure phase.",
    schedule: "A data-gathering call during Analysis and a validation session in Measure.",
    icon: "📊",
    colour: "border-green-200 dark:border-green-500/30",
    bg: "bg-green-50 dark:bg-green-500/10",
    text: "text-green-700 dark:text-green-300",
  },
  {
    role: "Executive sponsor",
    why: "A senior stakeholder with decision-making authority who has publicly committed to the programme creates accountability. Their visibility signals to the organisation that this is a serious initiative, not another project that will be deprioritised when things get busy.",
    what: "Review and approve the future-state design and implementation roadmap. Attend the Measure review to assess outcomes against the original business case.",
    schedule: "Kick-off session in Discovery and final review in Measure. Light-touch updates between phases via written summaries.",
    icon: "🏛️",
    colour: "border-rose-200 dark:border-rose-500/30",
    bg: "bg-rose-50 dark:bg-rose-500/10",
    text: "text-rose-700 dark:text-rose-300",
  },
];

const SESSION_PRINCIPLES = [
  {
    title: "Separate sessions produce better data",
    desc: "The most senior person in a group setting shapes the conversation — junior staff defer, moderate their language, and omit the workarounds they know management disapproves of. Run frontline staff sessions without managers present. You will hear a different, more accurate version of the process.",
  },
  {
    title: "Conflicting accounts are data, not a problem",
    desc: "If the manager says the process takes two days and the person doing it says four, that gap is significant. If compliance says approvals are always documented and operations says they often skip it when it's urgent, that is a risk finding. Disagreements between stakeholders reveal the most important improvement opportunities.",
  },
  {
    title: "Include the sceptics",
    desc: "Every team has someone who is unconvinced this process change will work or who has seen similar initiatives fail before. Involve them explicitly rather than working around them. Their objections often contain legitimate constraints that will surface anyway — better to surface them in Discovery than in Implementation.",
  },
  {
    title: "Ask the same questions to different people",
    desc: "Asking 'what happens when an invoice is disputed?' to the accounts payable clerk, their manager, and the supplier-facing team will produce three different answers — all of them partially correct. The AI synthesises these into a more complete picture than any single account provides.",
  },
  {
    title: "Capture handoff moments explicitly",
    desc: "The most error-prone and time-consuming part of most processes is the point where work passes from one person or team to another. Make sure each session explicitly covers: who hands off to you, what they give you, and what you hand off and to whom. These moments are where information is lost and delays accumulate.",
  },
  {
    title: "Let stakeholders review each other's output",
    desc: "After capturing frontline sessions, share the structured output with the process owner for validation before analysis begins. After capturing the process owner's context, share relevant parts with the frontline staff to correct any inaccuracies. Cross-validation between stakeholder groups significantly improves accuracy.",
  },
];

const ACCURACY_TIPS = [
  {
    title: "Describe what you actually do, not what you should do",
    desc: "The most valuable insight comes from the real process, including the workarounds, the 'it depends' steps, and the exceptions. If you have to open a second spreadsheet because the system doesn't have the right field — say so. That is data.",
  },
  {
    title: "Think out loud during capture sessions",
    desc: "As you work through each step, narrate your decisions. 'I'm checking this because sometimes X happens' or 'I always copy this into an email as well because the system doesn't notify them' — these details shape the AI's understanding of the real process.",
  },
  {
    title: "Bring a realistic example",
    desc: "If possible, use a real recent transaction, case, or record during the capture session rather than a made-up example. Real data surfaces the true flow, including the edge cases that generic examples skip.",
  },
  {
    title: "Include the exceptions",
    desc: "Exceptions — the 10% of cases that don't follow the normal flow — often account for 40–60% of process time. Make sure capture sessions cover at least one exception scenario, even if it means scheduling a separate session.",
  },
  {
    title: "Don't filter for your consultant",
    desc: "Mention the things that feel minor or embarrassing — the workaround everyone uses, the step that duplicates work from another team, the system that nobody likes but everyone relies on. These are usually the most important findings.",
  },
  {
    title: "Confirm the AI's output promptly",
    desc: "After each capture session, review the AI-structured steps as soon as possible while the session is fresh in your memory. Corrections made early lead to cleaner analysis and more accurate recommendations.",
  },
];

const FAQS = [
  {
    q: "How long does the full programme take?",
    a: "A typical engagement runs 8–16 weeks from Discovery to Measure, depending on process complexity, the number of participants, and how quickly your team can review and approve outputs. Phases can run concurrently where possible to keep momentum.",
  },
  {
    q: "Do we need technical expertise to participate?",
    a: "No. The process is designed for business users, not IT departments. You describe your work in plain English; the AI and your consultant handle the technical analysis. You only need to know your own process.",
  },
  {
    q: "What happens to our data?",
    a: "All client data is encrypted at rest using AES-256-GCM encryption and transmitted over TLS. Your data is only accessible to your named Actimise consultant and authorised members of your own team. We do not share data between client organisations.",
  },
  {
    q: "What if the AI gets something wrong in the capture?",
    a: "The AI generates a structured draft — your team reviews and corrects it before analysis begins. Nothing moves forward without your confirmation. Errors caught early in Capture prevent compounded inaccuracies in the Analysis phase.",
  },
  {
    q: "Can we include multiple processes in one engagement?",
    a: "Yes. Engagements can cover multiple related processes, and the platform is designed to link related steps across processes. Your consultant will scope this during Discovery to ensure the analysis remains coherent.",
  },
  {
    q: "What if we don't have a clear process map already?",
    a: "That is completely normal and is exactly what the Capture phase is for. Most clients do not have formal process maps — the platform creates them from scratch during the recording sessions. Your team's knowledge is the raw material.",
  },
  {
    q: "How are automation blueprints delivered?",
    a: "Automation blueprints are generated by AI and delivered as importable files (JSON format) for your chosen platform — Make.com, n8n, Power Automate, Workato, or Zapier. Import instructions, credential guides, and testing checklists are included. Your consultant will walk you through the setup.",
  },
  {
    q: "What happens at the end of the engagement?",
    a: "You receive a comprehensive final report covering the as-is analysis, future-state design, implementation outcomes, and measured ROI. This becomes the baseline for your next improvement cycle — process improvement is not a one-off event.",
  },
];

function Accordion({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("border rounded-lg overflow-hidden transition-colors", open ? "border-primary/30" : "border-border")}>
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-muted/30 transition-colors"
      >
        <span className="font-medium text-sm text-foreground">{q}</span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open && (
        <div className="px-5 pb-4 text-sm text-muted-foreground leading-relaxed border-t pt-3">
          {a}
        </div>
      )}
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 mb-2">
      <div className="h-px flex-1 bg-border" />
      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">{children}</span>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

export default function GuidePage() {
  const [activePhase, setActivePhase] = useState<number | null>(null);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* ── Hero ── */}
      <div className="relative overflow-hidden" style={{ background: "linear-gradient(135deg, #274f8f 0%, #1a3a6b 60%, #0f2347 100%)" }}>
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: "radial-gradient(circle at 20% 80%, #ffd427 0%, transparent 50%), radial-gradient(circle at 80% 20%, #ffd427 0%, transparent 40%)" }} />
        <div className="relative max-w-4xl mx-auto px-6 py-16 sm:py-24">
          <div className="flex items-center gap-2 mb-6">
            <div className="h-8 w-8 rounded-lg flex items-center justify-center" style={{ background: "#ffd427" }}>
              <Zap className="h-4 w-4 text-[#274f8f]" />
            </div>
            <span className="text-white/80 text-sm font-medium tracking-wide">Actimise Process Intelligence</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold text-white leading-tight mb-4">
            Your guide to getting the<br />
            <span style={{ color: "#ffd427" }}>most from your engagement</span>
          </h1>
          <p className="text-white/70 text-lg leading-relaxed max-w-2xl mb-8">
            Everything you need to prepare, participate, and get accurate, actionable results from your process improvement programme — written for the people who will actually be in the room.
          </p>
          <div className="flex flex-wrap gap-4">
            <div className="flex items-center gap-2 bg-white/10 rounded-lg px-4 py-2.5 text-sm text-white">
              <Clock className="h-4 w-4 text-[#ffd427]" />
              <span>8–16 week programme</span>
            </div>
            <div className="flex items-center gap-2 bg-white/10 rounded-lg px-4 py-2.5 text-sm text-white">
              <Shield className="h-4 w-4 text-[#ffd427]" />
              <span>AES-256 encrypted</span>
            </div>
            <div className="flex items-center gap-2 bg-white/10 rounded-lg px-4 py-2.5 text-sm text-white">
              <Star className="h-4 w-4 text-[#ffd427]" />
              <span>8-phase methodology</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Contents nav ── */}
      <div className="sticky top-0 z-30 bg-card/95 backdrop-blur border-b">
        <div className="max-w-4xl mx-auto px-6">
          <nav className="flex items-center gap-1 overflow-x-auto py-3 scrollbar-none">
            {[
              { label: "Overview", href: "#overview" },
              { label: "The 8 phases", href: "#phases" },
              { label: "What to prepare", href: "#prepare" },
              { label: "Who to involve", href: "#stakeholders" },
              { label: "Accuracy tips", href: "#accuracy" },
              { label: "FAQs", href: "#faqs" },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="shrink-0 px-3 py-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-12 space-y-20">
        {/* ── Overview ── */}
        <section id="overview">
          <SectionLabel>Overview</SectionLabel>
          <div className="mt-6 space-y-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-3">How the programme works</h2>
              <p className="text-muted-foreground leading-relaxed text-base">
                The Actimise Process Intelligence programme is an 8-phase structured engagement that takes you from an initial understanding of a business process all the way through to measured improvement and automation. It combines live recording sessions with your team, AI-powered analysis, and your consultant's expertise to produce recommendations that reflect your actual working environment — not a textbook version of it.
              </p>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              {[
                {
                  icon: Play,
                  title: "Human-led, AI-powered",
                  desc: "Your team provides the knowledge; AI structures, analyses, and surfaces patterns you might not see yourself. The consultant validates everything before it informs a recommendation.",
                },
                {
                  icon: BookOpen,
                  title: "No jargon, no black boxes",
                  desc: "Every AI output is explained in plain English. You will always be able to see why a recommendation was made and override it if you disagree.",
                },
                {
                  icon: Rocket,
                  title: "From insight to action",
                  desc: "The programme ends with working automation blueprints, trained teams, and measured outcomes — not a slide deck that sits in a folder.",
                },
              ].map((item) => (
                <div key={item.title} className="rounded-xl border bg-card p-5 space-y-2">
                  <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
                    <item.icon className="h-4 w-4 text-primary" />
                  </div>
                  <h3 className="font-semibold text-sm text-foreground">{item.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Phases ── */}
        <section id="phases">
          <SectionLabel>The 8 phases</SectionLabel>
          <div className="mt-6 space-y-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-2">What happens at each stage</h2>
              <p className="text-muted-foreground leading-relaxed">
                Click any phase to see what it involves and what your team will need to do. The programme runs in order, but phases can overlap where your consultant determines it is safe to do so.
              </p>
            </div>

            {/* Phase timeline */}
            <div className="relative space-y-3 mt-6">
              {PHASES.map((phase, index) => {
                const Icon = phase.icon;
                const isActive = activePhase === index;
                return (
                  <div key={phase.number} className="relative">
                    {/* Connector line */}
                    {index < PHASES.length - 1 && (
                      <div className="absolute left-[19px] top-[44px] w-0.5 h-3 bg-border z-10" />
                    )}
                    <div className={cn("rounded-xl border overflow-hidden transition-all duration-200", isActive ? "border-primary/30 shadow-sm" : "border-border hover:border-muted-foreground/30")}>
                      <button
                        onClick={() => setActivePhase(isActive ? null : index)}
                        className="w-full flex items-center gap-4 px-4 py-3.5 text-left hover:bg-muted/20 transition-colors"
                      >
                        <div className={cn("h-9 w-9 rounded-lg flex items-center justify-center shrink-0", phase.colour)}>
                          <Icon className="h-4 w-4 text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-muted-foreground">Phase {phase.number}</span>
                            <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium", phase.lightBg, phase.border, phase.text)}>{phase.duration}</span>
                          </div>
                          <p className="font-semibold text-foreground text-sm">{phase.name}</p>
                        </div>
                        <ChevronDown className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200", isActive && "rotate-180")} />
                      </button>
                      {isActive && (
                        <div className="px-4 pb-4 border-t space-y-4">
                          <p className="text-sm text-muted-foreground leading-relaxed pt-3">{phase.description}</p>
                          <div>
                            <p className="text-xs font-semibold text-foreground mb-2 uppercase tracking-wider">What your team will do</p>
                            <ul className="space-y-2">
                              {phase.youDo.map((item, i) => (
                                <li key={i} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                                  <CheckCircle2 className={cn("h-4 w-4 shrink-0 mt-0.5", phase.text)} />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Phase timeline strip */}
            <div className="mt-6 rounded-xl border bg-card p-4">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Programme overview</p>
              <div className="flex gap-1">
                {PHASES.map((phase) => (
                  <div key={phase.number} className="flex-1 flex flex-col items-center gap-1.5">
                    <div className={cn("h-2 rounded-full w-full", phase.colour)} />
                    <span className="text-[10px] text-muted-foreground font-medium hidden sm:block">{phase.name}</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between mt-2">
                <span className="text-[10px] text-muted-foreground">Week 1</span>
                <span className="text-[10px] text-muted-foreground">Week 8–16</span>
              </div>
            </div>
          </div>
        </section>

        {/* ── What to prepare ── */}
        <section id="prepare">
          <SectionLabel>What to prepare</SectionLabel>
          <div className="mt-6 space-y-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-2">Before your first session</h2>
              <p className="text-muted-foreground leading-relaxed">
                You do not need to arrive with a perfectly documented process — that is what the programme creates. But the more your team can bring to the table, the faster and richer the analysis will be. Here is what makes the biggest difference.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4 mt-2">
              {PREPARE_ITEMS.map((item) => (
                <div key={item.title} className="rounded-xl border bg-card p-5 space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="h-7 w-7 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                      <item.icon className="h-3.5 w-3.5 text-primary" />
                    </div>
                    <h3 className="font-semibold text-sm text-foreground">{item.title}</h3>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed pl-9">{item.desc}</p>
                </div>
              ))}
            </div>

            {/* Checklist callout */}
            <div className="rounded-xl border-2 border-dashed border-primary/30 bg-primary/5 p-5">
              <div className="flex items-start gap-3">
                <div className="h-7 w-7 rounded-md bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                  <Info className="h-3.5 w-3.5 text-primary" />
                </div>
                <div>
                  <p className="font-semibold text-sm text-foreground mb-1">Your consultant will send you a preparation checklist</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    During the Discovery phase, your Actimise consultant will provide a personalised preparation checklist tailored to your process and sector. The items above are a general guide — your checklist will be more specific to your context. Complete it before the first Capture session for the smoothest possible start.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Who to involve ── */}
        <section id="stakeholders">
          <SectionLabel>Who to involve</SectionLabel>
          <div className="mt-6 space-y-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-2">Getting the right people in the room</h2>
              <p className="text-muted-foreground leading-relaxed">
                The breadth and accuracy of a process improvement engagement is directly proportional to the range of people involved. A single source — even a well-informed one — always presents a partial picture. Each stakeholder group sees a different version of the process, and each version contains information the others do not have. Here is who to include and why.
              </p>
            </div>

            {/* Stakeholder role cards */}
            <div className="space-y-3">
              {STAKEHOLDER_ROLES.map((s) => (
                <div key={s.role} className={cn("rounded-xl border p-5 space-y-3", s.colour)}>
                  <div className="flex items-center gap-3">
                    <span className="text-xl">{s.icon}</span>
                    <h3 className="font-semibold text-foreground">{s.role}</h3>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div className={cn("rounded-lg p-3 space-y-1", s.bg)}>
                      <p className={cn("text-xs font-semibold uppercase tracking-wider", s.text)}>Why they matter</p>
                      <p className="text-xs text-muted-foreground leading-relaxed">{s.why}</p>
                    </div>
                    <div className={cn("rounded-lg p-3 space-y-1", s.bg)}>
                      <p className={cn("text-xs font-semibold uppercase tracking-wider", s.text)}>What they contribute</p>
                      <p className="text-xs text-muted-foreground leading-relaxed">{s.what}</p>
                    </div>
                    <div className={cn("rounded-lg p-3 space-y-1", s.bg)}>
                      <p className={cn("text-xs font-semibold uppercase tracking-wider", s.text)}>When to involve them</p>
                      <p className="text-xs text-muted-foreground leading-relaxed">{s.schedule}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Session principles */}
            <div className="mt-2">
              <h3 className="font-semibold text-foreground mb-1">How to structure multi-stakeholder input</h3>
              <p className="text-sm text-muted-foreground leading-relaxed mb-4">
                Involving multiple stakeholders only produces better results if sessions are structured well. Poorly run multi-stakeholder processes can actually introduce bias and groupthink. These six principles make the difference.
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                {SESSION_PRINCIPLES.map((p, i) => (
                  <div key={i} className="rounded-xl border bg-card p-4 space-y-2">
                    <div className="flex items-start gap-3">
                      <div className="h-6 w-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</div>
                      <h4 className="font-semibold text-sm text-foreground leading-tight">{p.title}</h4>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed pl-9">{p.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Who NOT to skip callout */}
            <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-5">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm text-foreground mb-1">The people most likely to be left out — and why that is a mistake</p>
                  <div className="space-y-2 mt-2">
                    {[
                      { who: "The newest team member", why: "They follow the documented process most closely and notice things veterans no longer see — the steps that are unclear, the tools that don't work as described, the information that's hard to find." },
                      { who: "The person everyone goes to when things go wrong", why: "This individual holds an enormous amount of undocumented process knowledge. Their informal role often reveals the biggest gaps in the formal process." },
                      { who: "External partners or customers who touch the process", why: "If a supplier, client, or third-party system is involved at any point, their experience of the handoff is often the source of the longest delays and most errors." },
                    ].map((item, i) => (
                      <div key={i} className="flex items-start gap-2.5 text-xs text-muted-foreground">
                        <ChevronRight className="h-3.5 w-3.5 text-rose-500 shrink-0 mt-0.5" />
                        <span><strong className="text-foreground">{item.who}:</strong> {item.why}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Minimum viable stakeholder set */}
            <div className="rounded-xl border bg-card p-5">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Minimum recommended stakeholder set</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {[
                  { label: "1–2 frontline staff", required: true },
                  { label: "Process owner or team lead", required: true },
                  { label: "IT contact", required: true },
                  { label: "Compliance reviewer", required: false },
                  { label: "Finance contact", required: false },
                  { label: "Executive sponsor", required: false },
                ].map((item) => (
                  <div key={item.label} className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-xs border", item.required ? "bg-primary/5 border-primary/20 text-foreground" : "bg-muted/30 border-border text-muted-foreground")}>
                    {item.required
                      ? <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" />
                      : <div className="h-3.5 w-3.5 rounded-full border-2 border-muted-foreground/40 shrink-0" />}
                    <span>{item.label}</span>
                    {item.required && <span className="ml-auto text-[10px] font-semibold text-primary">Required</span>}
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-3">Required roles must be available before the Capture phase begins. Recommended roles should be identified during Discovery, even if they only participate briefly.</p>
            </div>
          </div>
        </section>

        {/* ── Accuracy tips ── */}
        <section id="accuracy">
          <SectionLabel>Getting the most accurate results</SectionLabel>
          <div className="mt-6 space-y-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-2">Six things that make the biggest difference</h2>
              <p className="text-muted-foreground leading-relaxed">
                The quality of the output depends directly on the quality of the input. These six principles consistently separate engagements with sharp, actionable insights from those that produce vague generalisations.
              </p>
            </div>
            <div className="space-y-3 mt-2">
              {ACCURACY_TIPS.map((tip, i) => (
                <div key={i} className="flex items-start gap-4 rounded-xl border bg-card p-4">
                  <div className="h-8 w-8 rounded-full border-2 border-primary text-primary text-sm font-bold flex items-center justify-center shrink-0">
                    {i + 1}
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h3 className="font-semibold text-sm text-foreground">{tip.title}</h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">{tip.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Session tips callout */}
            <div className="rounded-xl bg-[#274f8f]/5 dark:bg-[#274f8f]/20 border border-[#274f8f]/20 p-5 mt-2">
              <p className="text-xs font-semibold text-foreground uppercase tracking-wider mb-3">Practical session tips</p>
              <div className="grid sm:grid-cols-2 gap-3">
                {[
                  "Keep your screen visible and share it during capture sessions — watching you work is more informative than a verbal description alone",
                  "Have a real in-progress case or transaction open — not a completed one. The uncertainty mid-process reveals more than a clean retrospective",
                  "Invite both the 'official' process follower and the 'pragmatic' workaround user to separate sessions — both versions are valuable",
                  "If something feels too obvious to mention, mention it anyway. The AI cannot make assumptions the way a colleague would",
                ].map((tip, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                    <ChevronRight className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                    <span>{tip}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ── FAQs ── */}
        <section id="faqs">
          <SectionLabel>Frequently asked questions</SectionLabel>
          <div className="mt-6 space-y-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-2">Common questions</h2>
              <p className="text-muted-foreground leading-relaxed">
                Questions from clients who have been through the engagement — answered plainly.
              </p>
            </div>
            <div className="space-y-2 mt-2">
              {FAQS.map((faq) => (
                <Accordion key={faq.q} q={faq.q} a={faq.a} />
              ))}
            </div>
          </div>
        </section>

        {/* ── CTA ── */}
        <div className="rounded-2xl overflow-hidden">
          <div className="relative p-8 sm:p-10 text-center" style={{ background: "linear-gradient(135deg, #274f8f 0%, #1a3a6b 100%)" }}>
            <div className="absolute inset-0 opacity-10" style={{ backgroundImage: "radial-gradient(circle at 50% 100%, #ffd427 0%, transparent 60%)" }} />
            <div className="relative space-y-4 max-w-xl mx-auto">
              <div className="h-12 w-12 rounded-xl mx-auto flex items-center justify-center" style={{ background: "#ffd427" }}>
                <Zap className="h-6 w-6 text-[#274f8f]" />
              </div>
              <h2 className="text-2xl font-bold text-white">Ready to get started?</h2>
              <p className="text-white/70 text-sm leading-relaxed">
                Log in to your client portal to access your engagement, review your current phase, and work through the programme with your consultant.
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <Link href="/portal/login">
                  <button className="flex items-center gap-2 px-6 py-2.5 rounded-lg font-semibold text-sm transition-opacity hover:opacity-90" style={{ background: "#ffd427", color: "#274f8f" }}>
                    Log in to the portal
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </Link>
                <Link href="/request-access">
                  <button className="px-6 py-2.5 rounded-lg font-semibold text-sm text-white border border-white/30 hover:bg-white/10 transition-colors">
                    Request access
                  </button>
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Footer note */}
        <div className="text-center pb-4">
          <p className="text-xs text-muted-foreground">
            Actimise Process Intelligence Platform · All client data is encrypted at rest and in transit · For support, contact your consultant directly
          </p>
        </div>
      </div>
    </div>
  );
}
