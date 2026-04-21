import { useState, useEffect, useRef, useCallback } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Play, Pause, RotateCcw, ChevronRight, CheckCircle2, Clock,
  Clapperboard, Zap, TrendingUp, AlertTriangle, Search, Target,
  Lightbulb, Hammer, BarChart3, Users, FileText, ArrowRight,
  Activity, Loader2, Star, Shield, BookOpen, Award, Brain
} from "lucide-react";

const PHASES = [
  {
    num: 1, key: "discovery", label: "Discovery",
    color: "bg-slate-500", lightColor: "bg-slate-50 dark:bg-slate-500/10", borderColor: "border-slate-200 dark:border-slate-500/30", textColor: "text-slate-700 dark:text-slate-300",
    icon: Search,
    events: [
      "Alex (AI consultant) opened the Discovery interview — Business Overview section completed with 3 context fields",
      "Stakeholder interviews conducted: Head of Operations, Compliance Manager, Mortgage Advisor, IT Lead (4 participants mapped)",
      "Engagement scope defined: Residential Mortgage Application — enquiry through to formal offer",
      "6 baseline metrics captured: end-to-end cycle time (34 days), document drop-off (41%), advisor rework rate (28%), cost-per-application (£312), first-submission pass rate (54%), NPS (32)",
      "Benchmark gap confirmed: industry median 21 days — Castleton running 62% slower",
      "Client engagement score reaches 65/100 — stakeholders, context and baseline metrics all logged",
    ],
    metrics: [{ label: "Baseline days", value: 34 }, { label: "Stakeholders", value: 4 }, { label: "Doc drop-off", value: "41%" }],
    summary: "Scope confirmed — 34-day mortgage application vs 21-day benchmark; 6 metrics baselined",
  },
  {
    num: 2, key: "capture", label: "Capture",
    color: "bg-blue-500", lightColor: "bg-blue-50 dark:bg-blue-500/10", borderColor: "border-blue-200 dark:border-blue-500/30", textColor: "text-blue-700 dark:text-blue-300",
    icon: FileText,
    events: [
      "Two-hour workshop: 14-step AS-IS process mapped in the process capture board",
      "Step timings recorded — 9 of 14 steps flagged non-value-adding (64% waste ratio)",
      "3 bottlenecks identified: document chase, manual credit checks, underwriter sign-off queue",
      "2 rework loops: incomplete submissions returned to advisors (avg 3.2 days re-work per case)",
      "Alex (AI consultant) active in Capture — suggested 2 missing handoff steps mid-session",
      "TO-BE sketch created: 11 steps, all 3 bottlenecks addressed, rework loops eliminated",
    ],
    metrics: [{ label: "AS-IS steps", value: 14 }, { label: "Bottlenecks", value: 3 }, { label: "Value-add", value: "36%" }],
    summary: "14-step process mapped — 64% of cycle time is non-value-adding waste",
  },
  {
    num: 3, key: "diagnose", label: "Analyse",
    color: "bg-amber-500", lightColor: "bg-amber-50 dark:bg-amber-500/10", borderColor: "border-amber-200 dark:border-amber-500/30", textColor: "text-amber-700 dark:text-amber-300",
    icon: AlertTriangle,
    events: [
      "AI analysis generated — inefficiency score 74/100 driven by process fragmentation and manual intervention",
      "Business case computed directly from baseline metrics: £312 cost-per-app × 4,200 applications = £1.31M annual cost base",
      "RC1 (critical): No integration between CRM, document portal, and core banking — data re-keyed at 6 steps",
      "RC2 (high): Document checklist not enforced at submission — 41% arrive incomplete",
      "RC3 (high): Credit bureau checks triggered manually — advisors poll system every 4 hours",
      "RC4 (medium): Underwriter capacity unmanaged — single sign-off queue, no triage by risk tier",
      "Market research benchmarks loaded — best-practice lenders processing in 14–18 days with eSign + Open Banking",
      "Proposal generated referencing all 6 baseline metrics by name and value — client signed off 3 Feb",
    ],
    metrics: [{ label: "Root causes", value: 4 }, { label: "Inefficiency score", value: "74/100" }, { label: "Waste %", value: "64%" }],
    summary: "4 root causes confirmed — business case grounded in £1.31M annual cost base",
  },
  {
    num: 4, key: "design", label: "Design",
    color: "bg-violet-500", lightColor: "bg-violet-50 dark:bg-violet-500/10", borderColor: "border-violet-200 dark:border-violet-500/30", textColor: "text-violet-700 dark:text-violet-300",
    icon: Lightbulb,
    events: [
      "6 recommendations designed — 4 quick wins, 2 structural changes",
      "Quick win ⚡: Automated document completeness check at portal submission (RC2)",
      "Quick win ⚡: Credit bureau API webhook — eliminates manual polling (RC3)",
      "Quick win ⚡: Risk-tiered underwriter triage dashboard (RC4)",
      "Quick win ⚡: eSign integration for mortgage offer documents — removes postal delay",
      "Structural: Open Banking data pull at application stage — replaces manual income docs (RC1, complex)",
      "Structural: CRM-to-core-banking integration via middleware — requires IT procurement (RC1)",
      "Delta metrics computed: −3 steps, −2 handoffs, −5 rework loops vs AS-IS. Recommendations approved by client.",
    ],
    metrics: [{ label: "Recommendations", value: 6 }, { label: "Quick wins", value: 4 }, { label: "Steps removed", value: 3 }],
    summary: "Practical approach confirmed — 4 quick wins deliverable before Q2 IT freeze",
  },
  {
    num: 5, key: "plan", label: "Plan",
    color: "bg-green-500", lightColor: "bg-green-50 dark:bg-green-500/10", borderColor: "border-green-200 dark:border-green-500/30", textColor: "text-green-700 dark:text-green-300",
    icon: Target,
    events: [
      "8-item implementation roadmap created and approved — quick wins (Weeks 1–8), structural (Months 3–10)",
      "Roadmap notes added for 3 items: IT procurement dependency noted; FCA notification required for Open Banking",
      "Risk: Q3 IT freeze may delay middleware — escalation owner assigned (Tom Barker, IT Director)",
      "6 success metrics defined: cycle time, first-submission pass rate, advisor rework, cost-per-application, NPS, underwriter queue depth",
      "Investment: £418k total (£336k implementation + £82k engagement)",
      "Projected annual saving: £290k–£380k p.a. — payback Month 12–16",
    ],
    metrics: [{ label: "Roadmap items", value: 8 }, { label: "Investment", value: "£418k" }, { label: "Payback", value: "~14 mo" }],
    summary: "10-month phased roadmap approved — quick wins start March 2025",
  },
  {
    num: 6, key: "enable", label: "Enable",
    color: "bg-orange-500", lightColor: "bg-orange-50 dark:bg-orange-500/10", borderColor: "border-orange-200 dark:border-orange-500/30", textColor: "text-orange-700 dark:text-orange-300",
    icon: Users,
    events: [
      "Change management plan created — 2-wave delivery, Practical approach",
      "Mortgage Advisors: 90-min session — new submission portal walk-through, completion checklist",
      "Underwriters: 60-min session — triage dashboard, risk-tier workflow, SLA expectations",
      "3 SOPs published: document submission guide, credit check escalation, underwriter triage protocol",
      "Governance model set: Rachel Okafor (Head of Ops) as process owner, fortnightly KPI reviews",
      "Super-user: James Patel (Senior Mortgage Advisor) designated as Wave 1 champion",
    ],
    metrics: [{ label: "Staff trained", value: 42 }, { label: "SOPs", value: 3 }, { label: "Champions", value: 2 }],
    summary: "Team ready — training complete, 3 SOPs live, governance confirmed",
  },
  {
    num: 7, key: "implement", label: "Implement",
    color: "bg-rose-500", lightColor: "bg-rose-50 dark:bg-rose-500/10", borderColor: "border-rose-200 dark:border-rose-500/30", textColor: "text-rose-700 dark:text-rose-300",
    icon: Hammer,
    events: [
      "Week 2: Document completeness check live — drop-off rate falls from 41% to 19% in first week",
      "Week 4: Credit bureau webhook active — manual polling eliminated; advisor time saved 1.1 hrs/case",
      "Week 7: Underwriter triage dashboard deployed — queue depth drops from 47 cases to avg 11",
      "Week 5 portal update: 'Webhook live — SSL cert issue resolved Day 3. Advisor NPS already moving.'",
      "Week 9: eSign integration complete — offer-to-acceptance postal lag eliminated (−4 days)",
      "Month 4: Open Banking pilot — 200 applications processed, income verification time −80%",
      "Issue raised: mobile upload failure on older Android — tracked, resolved Week 11",
      "Week 12 portal update: 'Android fix deployed. All 4 quick wins fully stable in production.'",
    ],
    metrics: [{ label: "Cycle time", value: "19 days" }, { label: "Drop-off", value: "19%" }, { label: "Quick wins", value: "4/4" }],
    summary: "All 4 quick wins live and stable — cycle time down from 34 to 19 days",
  },
  {
    num: 8, key: "measure", label: "Measure",
    color: "bg-emerald-500", lightColor: "bg-emerald-50 dark:bg-emerald-500/10", borderColor: "border-emerald-200 dark:border-emerald-500/30", textColor: "text-emerald-700 dark:text-emerald-300",
    icon: BarChart3,
    events: [
      "Day 90 review: cycle time 19 days (↓ from 34) · first-submission pass 81% (↑ from 54%) · NPS 51 (↑ from 32)",
      "KPI trend charts generated — all 6 baseline metrics plotted baseline → Day 30 → Day 60 → Day 90",
      "Cost-per-application: £187 (↓ from £312) — 40% reduction driven by advisor rework elimination",
      "RC1 & RC2 fully resolved — RC3 & RC4 marked resolved with evidence in final report",
      "Annualised saving: £314k · ROI trajectory: 41% over 2 years · payback Month 13",
      "Engagement health overview: all 8 phases green · client engagement score 91/100",
      "Completion certificate generated and shared with Rachel Okafor (Head of Operations)",
      "Final report issued with root-cause resolution table — all 4 causes evidenced as addressed",
    ],
    metrics: [{ label: "Saving p.a.", value: "£314k" }, { label: "NPS", value: "51" }, { label: "2-yr ROI", value: "41%" }],
    summary: "Day 90: £314k p.a. saving confirmed — all root causes resolved, engagement complete",
  },
];

const FEATURES = [
  { icon: Brain, label: "AI Consultant", desc: "Alex guides every phase" },
  { icon: BarChart3, label: "Baseline metrics", desc: "6 KPIs tracked baseline → actuals" },
  { icon: TrendingUp, label: "KPI trend charts", desc: "Visual improvement over time" },
  { icon: Activity, label: "Health overview", desc: "Live 8-phase status dashboard" },
  { icon: Star, label: "Engagement score", desc: "91/100 at programme close" },
  { icon: Shield, label: "Root-cause tracking", desc: "All 4 causes evidenced resolved" },
  { icon: BookOpen, label: "Portal updates", desc: "12 weekly client check-ins" },
  { icon: Award, label: "Completion certificate", desc: "Auto-generated at programme close" },
];

const SPEED_OPTIONS = [
  { label: "0.5×", ms: 2400 },
  { label: "1×", ms: 1200 },
  { label: "2×", ms: 600 },
  { label: "4×", ms: 300 },
];

type SimState = "idle" | "running" | "paused" | "complete";

export default function DemoPage() {
  const [simState, setSimState] = useState<SimState>("idle");
  const [speedIdx, setSpeedIdx] = useState(1);
  const [currentPhase, setCurrentPhase] = useState(0);
  const [visibleEvents, setVisibleEvents] = useState<Record<number, number>>({});
  const [completedPhases, setCompletedPhases] = useState<number[]>([]);
  const [tick, setTick] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const speed = SPEED_OPTIONS[speedIdx];

  const reset = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setSimState("idle");
    setCurrentPhase(0);
    setVisibleEvents({});
    setCompletedPhases([]);
    setTick(0);
  }, []);

  useEffect(() => {
    if (simState !== "running") return;
    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(() => {
      const phase = PHASES[currentPhase];
      if (!phase) { setSimState("complete"); return; }
      const shown = visibleEvents[currentPhase] ?? 0;
      if (shown < phase.events.length) {
        setVisibleEvents(prev => ({ ...prev, [currentPhase]: shown + 1 }));
        setTick(t => t + 1);
      } else {
        setCompletedPhases(prev => [...prev, currentPhase]);
        if (currentPhase < PHASES.length - 1) {
          setCurrentPhase(p => p + 1);
          setTick(t => t + 1);
        } else {
          setSimState("complete");
        }
      }
    }, speed.ms);

    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [simState, tick, currentPhase, visibleEvents, speed.ms]);

  useEffect(() => {
    if (simState === "running") {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [visibleEvents, simState]);

  const handleStart = () => {
    if (simState === "idle" || simState === "complete") {
      reset();
      setTimeout(() => setSimState("running"), 50);
    } else if (simState === "running") {
      setSimState("paused");
    } else if (simState === "paused") {
      setSimState("running");
      setTick(t => t + 1);
    }
  };

  const isRunning = simState === "running";
  const isComplete = simState === "complete";
  const hasStarted = simState !== "idle";

  return (
    <ConsoleLayout title="Demo Run">
      <div className="max-w-5xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Clapperboard className="h-5 w-5 text-primary" />
              <h1 className="text-xl font-bold">Engagement Demo Run</h1>
              <Badge variant="outline" className="text-xs bg-primary/5 border-primary/20 text-primary">Admin only</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Simulate a complete Actimise engagement through all 8 phases with live data. Use this to demonstrate the methodology to stakeholders.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <div className="flex items-center gap-1 border rounded-lg p-0.5 bg-muted/40">
              {SPEED_OPTIONS.map((s, i) => (
                <button
                  key={s.label}
                  onClick={() => setSpeedIdx(i)}
                  className={cn(
                    "px-2.5 py-1 text-xs font-medium rounded-md transition-colors",
                    speedIdx === i ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={reset} className="gap-1.5">
              <RotateCcw className="h-3.5 w-3.5" />Reset
            </Button>
            <Button
              size="sm"
              onClick={handleStart}
              className={cn("gap-1.5 min-w-24", isComplete && "bg-emerald-600 hover:bg-emerald-700")}
            >
              {isRunning ? (
                <><Pause className="h-3.5 w-3.5" />Pause</>
              ) : isComplete ? (
                <><CheckCircle2 className="h-3.5 w-3.5" />Complete</>
              ) : simState === "paused" ? (
                <><Play className="h-3.5 w-3.5" />Resume</>
              ) : (
                <><Play className="h-3.5 w-3.5" />Start Demo</>
              )}
            </Button>
          </div>
        </div>

        {/* Scenario card */}
        <div className="rounded-xl border bg-card p-4 flex items-start gap-4">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <Activity className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold">Castleton Building Society — Residential Mortgage Application Process</p>
            <p className="text-sm text-muted-foreground mt-0.5">Retail Financial Services · Lead: Actimise Process Intelligence · 10-month engagement</p>
            <div className="flex items-center gap-4 mt-2 flex-wrap">
              <span className="text-xs text-muted-foreground flex items-center gap-1"><Users className="h-3 w-3" />4 stakeholders · 42 staff trained</span>
              <span className="text-xs text-muted-foreground flex items-center gap-1"><TrendingUp className="h-3 w-3" />£314K saving p.a.</span>
              <span className="text-xs text-muted-foreground flex items-center gap-1"><Zap className="h-3 w-3" />34 days → 19 days (−44%)</span>
            </div>
          </div>
          <Badge className={cn(
            "shrink-0 text-xs border-0",
            isComplete ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300" :
            isRunning ? "bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300" :
            "bg-slate-100 text-slate-600 dark:bg-muted dark:text-muted-foreground"
          )}>
            {isComplete ? "Complete" : isRunning ? "In progress" : simState === "paused" ? "Paused" : "Not started"}
          </Badge>
        </div>

        {/* Feature highlights strip */}
        <div className="rounded-xl border bg-muted/30 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2.5 px-1">Platform features showcased in this engagement</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {FEATURES.map(f => {
              const Icon = f.icon;
              return (
                <div key={f.label} className="flex items-start gap-2 bg-card rounded-lg border p-2.5">
                  <Icon className="h-3.5 w-3.5 text-primary mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium leading-tight">{f.label}</p>
                    <p className="text-[10px] text-muted-foreground leading-tight mt-0.5">{f.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Phase timeline */}
        <div className="space-y-0">
          {PHASES.map((phase, idx) => {
            const PhaseIcon = phase.icon;
            const isActive = idx === currentPhase && hasStarted;
            const isDone = completedPhases.includes(idx);
            const isFuture = !hasStarted || (idx > currentPhase && !isDone);
            const shownCount = visibleEvents[idx] ?? 0;

            return (
              <div key={phase.key} className={cn("relative", idx < PHASES.length - 1 && "pb-0")}>
                {idx < PHASES.length - 1 && (
                  <div className={cn(
                    "absolute left-[19px] top-10 w-0.5 h-full z-0 transition-colors duration-700",
                    isDone ? phase.color : "bg-border"
                  )} style={{ height: "calc(100% - 2.5rem)" }} />
                )}

                <div className={cn(
                  "relative z-10 flex gap-4 p-4 rounded-xl border transition-all duration-500 mb-3",
                  isDone ? cn(phase.lightColor, phase.borderColor) :
                  isActive ? cn(phase.lightColor, "border-2", phase.borderColor, "shadow-sm") :
                  "border-border bg-card opacity-40"
                )}>
                  <div className={cn(
                    "w-10 h-10 rounded-full flex items-center justify-center shrink-0 font-bold text-sm transition-all duration-500",
                    isDone ? cn(phase.color, "text-white") :
                    isActive ? cn(phase.color, "text-white animate-pulse") :
                    "bg-muted text-muted-foreground"
                  )}>
                    {isDone ? <CheckCircle2 className="h-5 w-5" /> :
                     isActive && isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> :
                     <span>{phase.num}</span>}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2">
                        <PhaseIcon className={cn("h-4 w-4", isDone || isActive ? phase.textColor : "text-muted-foreground")} />
                        <p className={cn("font-semibold text-sm", isDone || isActive ? "" : "text-muted-foreground")}>
                          Phase {phase.num}: {phase.label}
                        </p>
                      </div>
                      {(isDone || isActive) && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {phase.metrics.map(m => (
                            <span key={m.label} className={cn("text-xs px-2 py-0.5 rounded-full font-medium", phase.lightColor, phase.textColor)}>
                              {m.value} {m.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {(isActive || isDone) && shownCount > 0 && (
                      <div className="space-y-1 mt-2">
                        {phase.events.slice(0, shownCount).map((evt, ei) => (
                          <div
                            key={ei}
                            className={cn(
                              "flex items-start gap-2 text-xs py-1 px-2.5 rounded-lg transition-all duration-300",
                              ei === shownCount - 1 && isActive && !isDone
                                ? cn("font-medium", phase.lightColor)
                                : "text-muted-foreground"
                            )}
                          >
                            {ei === shownCount - 1 && isActive && !isDone
                              ? <ArrowRight className={cn("h-3 w-3 mt-0.5 shrink-0", phase.textColor)} />
                              : <CheckCircle2 className="h-3 w-3 mt-0.5 shrink-0 text-emerald-500" />}
                            {evt}
                          </div>
                        ))}
                      </div>
                    )}

                    {isDone && (
                      <div className={cn("mt-2 flex items-center gap-2 text-xs font-medium", phase.textColor)}>
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        {phase.summary}
                      </div>
                    )}

                    {isActive && !isDone && (
                      <div className="mt-2.5">
                        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                          <div
                            className={cn("h-full rounded-full transition-all duration-500", phase.color)}
                            style={{ width: `${Math.round((shownCount / phase.events.length) * 100)}%` }}
                          />
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-1">{shownCount} / {phase.events.length} activities complete</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          <div ref={bottomRef} />
        </div>

        {/* Completion summary */}
        {isComplete && (
          <div className="rounded-2xl border-2 border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 p-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center shrink-0">
                <Award className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="flex-1">
                <p className="font-bold text-lg text-emerald-900 dark:text-emerald-200 mb-1">Engagement complete — all targets achieved</p>
                <p className="text-sm text-emerald-800 dark:text-emerald-300 mb-4">
                  Castleton Building Society's mortgage application process has been transformed across all 8 phases. Completion certificate issued. Engagement score: 91/100.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                  {[
                    { label: "Cycle time", before: "34 days", after: "19 days", delta: "−44%" },
                    { label: "Doc drop-off", before: "41%", after: "9%", delta: "−78%" },
                    { label: "Annual saving", before: "—", after: "£314K", delta: "p.a." },
                    { label: "2-year ROI", before: "—", after: "+41%", delta: "on track" },
                  ].map(stat => (
                    <div key={stat.label} className="bg-white dark:bg-emerald-900/20 rounded-lg p-3 border border-emerald-200 dark:border-emerald-500/30">
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">{stat.label}</p>
                      <p className="text-lg font-bold text-emerald-900 dark:text-emerald-200 mt-0.5">{stat.after}</p>
                      <div className="flex items-center gap-1 mt-0.5">
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 line-through">{stat.before}</span>
                        <Badge className="text-[10px] bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-0 px-1.5 py-0">{stat.delta}</Badge>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                  {[
                    { label: "NPS", before: "32", after: "51" },
                    { label: "1st-pass rate", before: "54%", after: "81%" },
                    { label: "Cost / application", before: "£312", after: "£187" },
                    { label: "Engagement score", before: "65", after: "91/100" },
                  ].map(stat => (
                    <div key={stat.label} className="bg-white dark:bg-emerald-900/20 rounded-lg p-2.5 border border-emerald-200 dark:border-emerald-500/30">
                      <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-medium">{stat.label}</p>
                      <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200 mt-0.5">{stat.after}</p>
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400 line-through">{stat.before}</p>
                    </div>
                  ))}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={reset}
                  className="gap-2 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" />Run Again
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Idle placeholder */}
        {!hasStarted && (
          <div className="text-center py-6 text-muted-foreground">
            <Clock className="h-8 w-8 mx-auto mb-2 opacity-30" />
            <p className="text-sm font-medium">Press Start Demo to begin the simulation</p>
            <p className="text-xs mt-1 opacity-70">Runs a realistic 10-month engagement across all 8 phases — every platform feature is showcased</p>
          </div>
        )}
      </div>
    </ConsoleLayout>
  );
}
