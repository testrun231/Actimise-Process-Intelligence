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
      "Stakeholder interviews scheduled with 6 participants",
      "Current-state process map created (43 steps identified)",
      "Process owner: Sarah Chen, Operations Director",
      "Engagement scope defined: Purchase-to-Pay workflow",
      "3 pain point categories identified",
      "Documentation baseline captured",
    ],
    metrics: [{ label: "Steps mapped", value: 43 }, { label: "Stakeholders", value: 6 }, { label: "Pain points", value: 3 }],
    summary: "Full process landscape mapped across 6 departments",
  },
  {
    num: 2, key: "capture", label: "Capture",
    color: "bg-blue-500", lightColor: "bg-blue-50 dark:bg-blue-500/10", borderColor: "border-blue-200 dark:border-blue-500/30", textColor: "text-blue-700 dark:text-blue-300",
    icon: FileText,
    events: [
      "Transaction data extracted: 12 months, 8,400 records",
      "Average cycle time: 14.2 days (target: 5 days)",
      "Manual touch-points: 18 of 43 steps require manual action",
      "Error rate: 4.7% of invoices require rework",
      "Cost per transaction: £67.40",
      "Bottleneck identified at approval gateway (Step 21)",
    ],
    metrics: [{ label: "Records", value: 8400 }, { label: "Avg days", value: 14.2 }, { label: "Error rate", value: "4.7%" }],
    summary: "12 months of transactional data captured and profiled",
  },
  {
    num: 3, key: "diagnose", label: "Diagnose",
    color: "bg-amber-500", lightColor: "bg-amber-50 dark:bg-amber-500/10", borderColor: "border-amber-200 dark:border-amber-500/30", textColor: "text-amber-700 dark:text-amber-300",
    icon: AlertTriangle,
    events: [
      "Root cause analysis: Approval bottleneck = no delegation rules",
      "Rework loop identified at data validation (Step 8–12)",
      "System mismatch: ERP vs procurement tool (duplicate entry)",
      "Missing SLA enforcement at 3 gateway points",
      "AI analysis flagged 2 redundant approval steps",
      "Waste quantified: 34% of cycle time is non-value-adding",
    ],
    metrics: [{ label: "Root causes", value: 4 }, { label: "Waste %", value: "34%" }, { label: "Redundant steps", value: 7 }],
    summary: "4 root causes isolated — approval bottleneck is primary driver",
  },
  {
    num: 4, key: "design", label: "Design",
    color: "bg-violet-500", lightColor: "bg-violet-50 dark:bg-violet-500/10", borderColor: "border-violet-200 dark:border-violet-500/30", textColor: "text-violet-700 dark:text-violet-300",
    icon: Lightbulb,
    events: [
      "Future-state process designed: 28 steps (vs 43 current)",
      "Automated approval routing for invoices < £5,000",
      "3-tier delegation matrix defined and approved",
      "ERP integration blueprint created — single data entry point",
      "Real-time exception dashboard designed",
      "Target cycle time: 3.8 days (−73% improvement)",
    ],
    metrics: [{ label: "New steps", value: 28 }, { label: "Target days", value: 3.8 }, { label: "Auto-routed %", value: "64%" }],
    summary: "Future-state design cuts cycle time by 73% and 15 manual steps",
  },
  {
    num: 5, key: "plan", label: "Plan",
    color: "bg-green-500", lightColor: "bg-green-50 dark:bg-green-500/10", borderColor: "border-green-200 dark:border-green-500/30", textColor: "text-green-700 dark:text-green-300",
    icon: Target,
    events: [
      "12-week implementation roadmap approved",
      "Phase 1: Delegation matrix + SLA rules (weeks 1–3)",
      "Phase 2: ERP-procurement integration (weeks 4–8)",
      "Phase 3: Automation + dashboard go-live (weeks 9–12)",
      "Change management plan: 22 staff to train",
      "Benefits case signed off: £340K annualised saving",
    ],
    metrics: [{ label: "Weeks", value: 12 }, { label: "Staff trained", value: 22 }, { label: "Annual saving", value: "£340K" }],
    summary: "12-week roadmap with £340K annualised benefit signed off",
  },
  {
    num: 6, key: "enable", label: "Enable",
    color: "bg-orange-500", lightColor: "bg-orange-50 dark:bg-orange-500/10", borderColor: "border-orange-200 dark:border-orange-500/30", textColor: "text-orange-700 dark:text-orange-300",
    icon: Users,
    events: [
      "22 staff trained on new process and approval rules",
      "Training completion rate: 100% (week 2)",
      "Process documentation published to intranet",
      "Super-user network established (4 champions)",
      "SLA dashboards live and communicated to finance team",
      "Parallel run initiated — new process alongside old",
    ],
    metrics: [{ label: "Trained", value: 22 }, { label: "Champions", value: 4 }, { label: "Completion", value: "100%" }],
    summary: "Full team trained, champions in place, parallel run begun",
  },
  {
    num: 7, key: "implement", label: "Implement",
    color: "bg-rose-500", lightColor: "bg-rose-50 dark:bg-rose-500/10", borderColor: "border-rose-200 dark:border-rose-500/30", textColor: "text-rose-700 dark:text-rose-300",
    icon: Hammer,
    events: [
      "Week 1: Delegation rules live — approval time −58%",
      "Week 4: ERP integration deployed — no duplicate entries",
      "Week 6: Exception dashboard adopted by 100% of approvers",
      "Week 9: Automation routing handling 61% of invoices",
      "Cutover complete — old process retired",
      "Live cycle time: 4.1 days (target was 3.8, 71% improvement)",
    ],
    metrics: [{ label: "Cycle days", value: 4.1 }, { label: "Auto-routed", value: "61%" }, { label: "Improvement", value: "71%" }],
    summary: "Process live — 71% cycle time reduction achieved in week 10",
  },
  {
    num: 8, key: "measure", label: "Measure",
    color: "bg-emerald-500", lightColor: "bg-emerald-50 dark:bg-emerald-500/10", borderColor: "border-emerald-200 dark:border-emerald-500/30", textColor: "text-emerald-700 dark:text-emerald-300",
    icon: BarChart3,
    events: [
      "Month 1 post-go-live: Cycle time 4.1 days (vs 14.2 baseline)",
      "Error rate: 0.9% (vs 4.7% baseline) — 81% reduction",
      "Cost per transaction: £31.20 (vs £67.40 baseline) — 54% down",
      "Annualised saving on track: £322K (vs £340K forecast)",
      "Staff satisfaction: 8.4/10 — process is clear and faster",
      "Continuous improvement log opened — 3 ideas submitted",
    ],
    metrics: [{ label: "Cycle days", value: 4.1 }, { label: "Error rate", value: "0.9%" }, { label: "Cost/tx", value: "£31.20" }],
    summary: "Engagement complete — £322K run-rate saving delivered",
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
            <p className="font-semibold">Acme Manufacturing Ltd — Purchase-to-Pay Process Improvement</p>
            <p className="text-sm text-muted-foreground mt-0.5">Finance Operations · Lead consultant: James Whitfield · 12-week engagement</p>
            <div className="flex items-center gap-4 mt-2 flex-wrap">
              <span className="text-xs text-muted-foreground flex items-center gap-1"><Users className="h-3 w-3" />22 stakeholders</span>
              <span className="text-xs text-muted-foreground flex items-center gap-1"><TrendingUp className="h-3 w-3" />£340K target saving</span>
              <span className="text-xs text-muted-foreground flex items-center gap-1"><Zap className="h-3 w-3" />73% cycle time reduction goal</span>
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
                <p className="font-bold text-lg text-emerald-900 dark:text-emerald-200 mb-1">Engagement complete — outstanding results</p>
                <p className="text-sm text-emerald-800 dark:text-emerald-300 mb-4">
                  Acme Manufacturing's Purchase-to-Pay process has been transformed across all 8 phases of the Actimise methodology.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: "Cycle time", before: "14.2 days", after: "4.1 days", delta: "−71%" },
                    { label: "Error rate", before: "4.7%", after: "0.9%", delta: "−81%" },
                    { label: "Cost/tx", before: "£67.40", after: "£31.20", delta: "−54%" },
                    { label: "Annual saving", before: "—", after: "£322K", delta: "on track" },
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
