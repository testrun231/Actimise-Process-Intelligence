import { useState, useEffect, useRef, useCallback } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Play, Pause, RotateCcw, ChevronRight, CheckCircle2, Clock,
  Clapperboard, Zap, TrendingUp, AlertTriangle, Search, Target,
  Lightbulb, Hammer, BarChart3, Users, FileText, ArrowRight,
  Activity, Loader2
} from "lucide-react";

const PHASES = [
  {
    num: 1, key: "discovery", label: "Discovery",
    color: "bg-slate-500", lightColor: "bg-slate-50 dark:bg-slate-500/10", borderColor: "border-slate-200 dark:border-slate-500/30", textColor: "text-slate-700 dark:text-slate-300",
    icon: Search,
    events: [
      "Stakeholder interviews with 4 key participants (Head of Ops, Compliance, KYC, IT)",
      "Engagement scope defined: Retail Client Onboarding — enquiry to account activation",
      "Baseline measured: 7.4 day average onboarding time (benchmark: 5 days)",
      "38% of applications arrive with missing documents — manual chase process identified",
      "KYC first-pass rate: 61% — 39% require manual escalation",
      "5 baseline metrics captured; discovery approach set to Practical",
    ],
    metrics: [{ label: "Baseline days", value: 7.4 }, { label: "Stakeholders", value: 4 }, { label: "Drop-off rate", value: "38%" }],
    summary: "Engagement scoped — 7.4 day onboarding vs 5-day benchmark confirmed",
  },
  {
    num: 2, key: "capture", label: "Capture",
    color: "bg-blue-500", lightColor: "bg-blue-50 dark:bg-blue-500/10", borderColor: "border-blue-200 dark:border-blue-500/30", textColor: "text-blue-700 dark:text-blue-300",
    icon: FileText,
    events: [
      "Two-hour workshop with Head of Client Operations and Senior KYC Analyst",
      "AS-IS process mapped: 10 steps, 4 bottlenecks, 2 rework loops identified",
      "Manual data re-entry at 7 of 10 steps — 25 min per application in Finacle",
      "KYC manual polling: analysts check SmartSearch every 2–4 hours for results",
      "TO-BE process designed: 10 steps, all bottlenecks removed via automation",
      "Value-add ratio: 41% (59% of cycle time is non-value-adding waste)",
    ],
    metrics: [{ label: "AS-IS steps", value: 10 }, { label: "Bottlenecks", value: 4 }, { label: "Value-add", value: "41%" }],
    summary: "10-step process mapped — 59% of cycle time is non-value-adding",
  },
  {
    num: 3, key: "diagnose", label: "Diagnose",
    color: "bg-amber-500", lightColor: "bg-amber-50 dark:bg-amber-500/10", borderColor: "border-amber-200 dark:border-amber-500/30", textColor: "text-amber-700 dark:text-amber-300",
    icon: AlertTriangle,
    events: [
      "Inefficiency score: 68/100 — driven by system fragmentation and rework",
      "RC1: No integration between Salesforce, DocuSign, and Finacle (critical)",
      "RC2: Document submission has no real-time completeness enforcement (high)",
      "RC3: KYC results polled manually — no webhook from SmartSearch (high)",
      "RC4: Compliance sign-off single-threaded through one manager (medium)",
      "Post-diagnostic proposal prepared and sent to Thornfield — signed off 20 Dec",
    ],
    metrics: [{ label: "Root causes", value: 4 }, { label: "Inefficiency score", value: "68/100" }, { label: "Waste %", value: "59%" }],
    summary: "4 root causes confirmed — 3 fixable without replacing core banking system",
  },
  {
    num: 4, key: "design", label: "Design",
    color: "bg-violet-500", lightColor: "bg-violet-50 dark:bg-violet-500/10", borderColor: "border-violet-200 dark:border-violet-500/30", textColor: "text-violet-700 dark:text-violet-300",
    icon: Lightbulb,
    events: [
      "5 recommendations designed — 3 quick wins, 2 structural changes",
      "Quick win ⚡: SmartSearch KYC webhook (low effort, high impact)",
      "Quick win ⚡: Automated document chase in Salesforce CRM",
      "Quick win ⚡: Digital compliance sign-off workflow with delegation rules",
      "Structural: MuleSoft CRM-to-Finacle API integration (tech change — complex procurement)",
      "Structural: Digital document collection portal — FCA/GDPR review flagged for MuleSoft",
    ],
    metrics: [{ label: "Recommendations", value: 5 }, { label: "Quick wins", value: 3 }, { label: "Tech recs", value: 2 }],
    summary: "Practical approach confirmed — 3 quick wins deliverable before IT freeze",
  },
  {
    num: 5, key: "plan", label: "Plan",
    color: "bg-green-500", lightColor: "bg-green-50 dark:bg-green-500/10", borderColor: "border-green-200 dark:border-green-500/30", textColor: "text-green-700 dark:text-green-300",
    icon: Target,
    events: [
      "6-item roadmap approved: quick wins (Weeks 1–10), structural (Months 3–9)",
      "Risk: IT Q4 freeze delays MuleSoft — James Hargreaves engagement risk flagged",
      "5 success metrics defined — cycle time, drop-off rate, KYC rate, NPS, error rate",
      "Investment: £353k total (£285k implementation + £68k engagement)",
      "Projected annual benefit: £220k–£280k p.a. — payback Month 14–18",
      "Phase 1 kick-off scheduled: 6 January 2025",
    ],
    metrics: [{ label: "Roadmap items", value: 6 }, { label: "Investment", value: "£353k" }, { label: "Payback", value: "~15 mo" }],
    summary: "9-month phased roadmap approved — quick wins start January 2025",
  },
  {
    num: 6, key: "enable", label: "Enable",
    color: "bg-orange-500", lightColor: "bg-orange-50 dark:bg-orange-500/10", borderColor: "border-orange-200 dark:border-orange-500/30", textColor: "text-orange-700 dark:text-orange-300",
    icon: Users,
    events: [
      "Change management plan created — 2-wave delivery structure (Practical approach)",
      "KYC Analysts: 90-min Salesforce compliance workflow training (Week 1)",
      "Client Services Advisors: 30-min 'what's new' briefing — role shift framing",
      "2 SOPs published: digital document portal guide, KYC escalation workflow",
      "Governance model set: Sarah Thompson as process owner, monthly KPI reviews",
      "Super-user: Priya Mehta (Senior KYC Analyst) designated as Wave 1 champion",
    ],
    metrics: [{ label: "Staff briefed", value: 30 }, { label: "SOPs", value: 2 }, { label: "Champions", value: 1 }],
    summary: "Team ready — training complete, SOPs live, governance structure in place",
  },
  {
    num: 7, key: "implement", label: "Implement",
    color: "bg-rose-500", lightColor: "bg-rose-50 dark:bg-rose-500/10", borderColor: "border-rose-200 dark:border-rose-500/30", textColor: "text-rose-700 dark:text-rose-300",
    icon: Hammer,
    events: [
      "Week 4: SmartSearch KYC webhook live — SSL issue resolved on Day 3",
      "Week 6: Automated document chase active — abandonment rate drops from 12% to 7%",
      "Week 10: Compliance sign-off dashboard live — queue from 30+ to average 8",
      "Month 4: Digital document portal in phased rollout (40% adoption)",
      "Issue open: iOS Safari upload failure — affects ~23% of client base",
      "MuleSoft delayed to Month 9 due to IT Q4 freeze — risk managed",
    ],
    metrics: [{ label: "KYC stage", value: "6 hrs" }, { label: "Issues open", value: 1 }, { label: "Portal adoption", value: "40%" }],
    summary: "3 quick wins live — KYC time cut from 3.2 days to 6 hours",
  },
  {
    num: 8, key: "measure", label: "Measure",
    color: "bg-emerald-500", lightColor: "bg-emerald-50 dark:bg-emerald-500/10", borderColor: "border-emerald-200 dark:border-emerald-500/30", textColor: "text-emerald-700 dark:text-emerald-300",
    icon: BarChart3,
    events: [
      "Day 90 review logged — client satisfaction rated 4/5 (Good)",
      "Onboarding time: 5.8 days (↓ from 7.4) — on trajectory to ≤5 day target",
      "KYC first-pass rate: 78% (↑ from 61%) — on trajectory to >80% target",
      "Document drop-off: 22% (↓ from 38%) — portal rollout to accelerate",
      "Cost avoided: £237k annualised — ROI projected at 34% over 2 years",
      "Root cause resolution: 2 of 4 fully resolved, 2 partially resolved",
    ],
    metrics: [{ label: "Cost avoided", value: "£237k" }, { label: "Satisfaction", value: "4/5" }, { label: "2-yr ROI", value: "34%" }],
    summary: "Day 90: £237k cost avoided — programme on track, iOS fix and MuleSoft remaining",
  },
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

  const advance = useCallback(() => {
    setTick(t => t + 1);
  }, []);

  useEffect(() => {
    if (simState !== "running") return;
    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(() => {
      const phase = PHASES[currentPhase];
      if (!phase) {
        setSimState("complete");
        return;
      }
      const shown = visibleEvents[currentPhase] ?? 0;
      if (shown < phase.events.length) {
        setVisibleEvents(prev => ({ ...prev, [currentPhase]: shown + 1 }));
        setTick(t => t + 1);
      } else {
        // Phase done — move to next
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
            {/* Speed control */}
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
            <p className="font-semibold">Thornfield Financial Services — Client Onboarding Process Improvement</p>
            <p className="text-sm text-muted-foreground mt-0.5">Retail Banking · Lead: Actimise Process Intelligence · 9-month engagement</p>
            <div className="flex items-center gap-4 mt-2 flex-wrap">
              <span className="text-xs text-muted-foreground flex items-center gap-1"><Users className="h-3 w-3" />4 stakeholders</span>
              <span className="text-xs text-muted-foreground flex items-center gap-1"><TrendingUp className="h-3 w-3" />£237K cost avoided</span>
              <span className="text-xs text-muted-foreground flex items-center gap-1"><Zap className="h-3 w-3" />KYC: 3.2 days → 6 hours</span>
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
                {/* Connector line */}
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
                  {/* Phase number / icon */}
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

                    {/* Events feed */}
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

                    {/* Summary on complete */}
                    {isDone && (
                      <div className={cn("mt-2 flex items-center gap-2 text-xs font-medium", phase.textColor)}>
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        {phase.summary}
                      </div>
                    )}

                    {/* Progress bar */}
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

        {/* Summary on complete */}
        {isComplete && (
          <div className="rounded-2xl border-2 border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 p-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center shrink-0">
                <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="flex-1">
                <p className="font-bold text-lg text-emerald-900 dark:text-emerald-200 mb-1">Engagement complete — strong early results</p>
                <p className="text-sm text-emerald-800 dark:text-emerald-300 mb-4">
                  Thornfield Financial Services' client onboarding process has been transformed across all 8 phases of the Actimise methodology.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: "Onboarding time", before: "7.4 days", after: "5.8 days", delta: "−22%" },
                    { label: "KYC stage", before: "3.2 days", after: "6 hours", delta: "−81%" },
                    { label: "Cost avoided", before: "—", after: "£237K", delta: "p.a." },
                    { label: "2-year ROI", before: "—", after: "+34%", delta: "on track" },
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
                <Button
                  variant="outline"
                  size="sm"
                  onClick={reset}
                  className="mt-4 gap-2 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/20"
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
            <p className="text-xs mt-1 opacity-70">The demo runs a realistic 8-phase engagement with live data appearing at each stage</p>
          </div>
        )}
      </div>
    </ConsoleLayout>
  );
}
