import { useState, useEffect, useCallback, useRef } from "react";
import { useGeneration } from "@/context/generation";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { PhaseGuide } from "@/components/PhaseGuide";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { StalenessAlert } from "@/components/StalenessAlert";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";
import { PhaseApprovalCard } from "@/components/PhaseApprovalCard";
import { PageSectionNav } from "@/components/PageSectionNav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  RefreshCw, Users, Cpu, GitMerge, Shield,
  CheckCircle2, Circle, Zap, AlertTriangle, Target,
  UserCheck, TrendingUp, ClipboardList, MessageSquare,
  Map, Clock, User, GitBranch, ChevronDown
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const DIM_CONFIG: Record<string, { icon: React.ReactNode; color: string; bg: string }> = {
  "People & Culture":         { icon: <Users className="h-4 w-4" />,     color: "text-blue-600 dark:text-blue-400",   bg: "bg-blue-50 dark:bg-blue-500/10 border-blue-500/20" },
  "Process Maturity":         { icon: <GitMerge className="h-4 w-4" />,  color: "text-amber-600 dark:text-amber-400",  bg: "bg-amber-50 dark:bg-amber-500/10 border-amber-500/20" },
  "Technology & Systems":     { icon: <Cpu className="h-4 w-4" />,       color: "text-purple-600 dark:text-purple-400", bg: "bg-purple-50 dark:bg-purple-500/10 border-purple-500/20" },
  "Leadership & Sponsorship": { icon: <Shield className="h-4 w-4" />,    color: "text-green-600 dark:text-green-400",  bg: "bg-green-50 dark:bg-green-500/10 border-green-500/20" },
};

const STATUS_CONFIG = {
  ready:      { label: "Ready",      bg: "bg-green-100 text-green-800 dark:text-green-300 dark:bg-green-900/40 dark:text-green-300",    dot: "bg-green-50 dark:bg-green-500/100" },
  needs_work: { label: "Needs Work", bg: "bg-amber-100 text-amber-800 dark:text-amber-300 dark:bg-amber-900/40 dark:text-amber-300",    dot: "bg-amber-400" },
  at_risk:    { label: "At Risk",    bg: "bg-red-100 text-red-800 dark:text-red-300 dark:bg-red-900/40 dark:text-red-300",            dot: "bg-red-50 dark:bg-red-500/100" },
};

const IMPACT_CONFIG = {
  high:   "bg-red-100 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800",
  medium: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800",
  low:    "bg-green-100 text-green-800 dark:text-green-300 border-green-200 dark:border-green-500/30 dark:bg-green-900/40 dark:text-green-300 dark:border-green-800",
};

const IMPACT_TYPE_CONFIG = {
  positive: "text-green-700 dark:text-green-400",
  negative: "text-red-600 dark:text-red-400",
  mixed:    "",
};

const PRIORITY_CONFIG = {
  critical: "bg-red-100 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800",
  high:     "bg-orange-100 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-500/30 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-800",
  medium:   "bg-amber-100 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800",
};

const EFFORT_CONFIG = {
  low:    "bg-green-100 text-green-800 dark:text-green-300 dark:bg-green-900/40 dark:text-green-300",
  medium: "bg-amber-100 text-amber-800 dark:text-amber-300 dark:bg-amber-900/40 dark:text-amber-300",
};

const NAV_SECTIONS = [
  { id: "plan-overview",      label: "Overview",        icon: <Target className="h-3 w-3" /> },
  { id: "plan-dimensions",    label: "Dimensions",      icon: <TrendingUp className="h-3 w-3" /> },
  { id: "plan-preconditions", label: "Pre-conditions",  icon: <ClipboardList className="h-3 w-3" /> },
  { id: "plan-quickwins",     label: "Quick Wins",      icon: <Zap className="h-3 w-3" /> },
  { id: "plan-stakeholders",  label: "Stakeholders",    icon: <MessageSquare className="h-3 w-3" /> },
];

function ScoreArc({ score }: { score: number }) {
  const r = 54;
  const stroke = 9;
  const circ = Math.PI * r;
  const arc = (score / 100) * circ;
  const color = score >= 70 ? "#10B981" : score >= 50 ? "#F59E0B" : "#EF4444";
  return (
    <svg width="140" height="80" viewBox="0 0 140 80">
      <path d={`M 14 76 A ${r} ${r} 0 0 1 126 76`} fill="none" stroke="#E5E7EB" strokeWidth={stroke} strokeLinecap="round" />
      <path d={`M 14 76 A ${r} ${r} 0 0 1 126 76`} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${arc} ${circ}`} />
      <text x="70" y="68" textAnchor="middle" fontSize="26" fontWeight="700" fill={color} fontFamily="Inter,sans-serif">{score}</text>
      <text x="70" y="80" textAnchor="middle" fontSize="9" fill="#9CA3AF" fontFamily="Inter,sans-serif">out of 100</text>
    </svg>
  );
}

const CLIENT_ROLES = ["client", "client_owner", "client_viewer"];

export default function PortalPlanPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token, user } = useAuth();
  const { toast } = useToast();
  const isClient = CLIENT_ROLES.includes(user?.role ?? "");

  const [readiness, setReadiness] = useState<any>(null);
  const [roadmap, setRoadmap] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { start: genStart, finish: genFinish, isActive: genActive, subscribe: genSubscribe } = useGeneration();
  const genKey = `portal:${engId}:plan`;
  const generating = genActive(genKey);
  const [togglingIdx, setTogglingIdx] = useState<number | null>(null);
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [clientPreference, setClientPreference] = useState<ApproachType | null>(null);
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [savingRecommend, setSavingRecommend] = useState(false);

  useEffect(() => {
    apiFetch<any>(`/design/${engId}/selected-approach`, token)
      .then(r => {
        if (r?.selectedApproach) setSelectedApproach(r.selectedApproach as ApproachType);
        if (r?.clientApproachPreference) setClientPreference(r.clientApproachPreference as ApproachType);
        if (r?.planGeneratedWithApproach) setGeneratedWithApproach(r.planGeneratedWithApproach as ApproachType);
      })
      .catch(() => {});
  }, [engId, token]);

  const selectApproach = async (approach: ApproachType) => {
    setSavingApproach(true);
    try {
      await apiFetch(`/design/${engId}/selected-approach`, token, {
        method: "PATCH",
        body: JSON.stringify({ selectedApproach: approach }),
      });
      setSelectedApproach(approach);
    } catch (err: any) {
      toast({ title: "Failed to save approach", description: err.message, variant: "destructive" });
    } finally { setSavingApproach(false); }
  };

  const recommendApproach = async (approach: ApproachType) => {
    setSavingRecommend(true);
    try {
      await apiFetch(`/design/${engId}/client-approach-preference`, token, {
        method: "PATCH",
        body: JSON.stringify({ clientApproachPreference: approach }),
      });
      setClientPreference(approach);
      toast({ title: "Recommendation saved", description: "Your consultant will see your preferred approach." });
    } catch (err: any) {
      toast({ title: "Failed to save recommendation", description: err.message, variant: "destructive" });
    } finally { setSavingRecommend(false); }
  };

  const load = useCallback(async () => {
    try {
      const [readinessData, planData] = await Promise.allSettled([
        apiFetch<any>(`/plan/${engId}/readiness`, token),
        apiFetch<any>(`/plan/${engId}`, token),
      ]);
      if (readinessData.status === "fulfilled") setReadiness(readinessData.value);
      if (planData.status === "fulfilled") setRoadmap(planData.value?.roadmap ?? []);
    } catch { } finally { setLoading(false); }
  }, [engId, token]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (genActive(genKey)) return genSubscribe(genKey, load);
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const generate = async () => {
    genStart(genKey, "plan", "Readiness Plan");
    try {
      const d = await apiFetch<any>(`/plan/${engId}/readiness/generate`, token, { method: "POST" });
      setReadiness(d);
      toast({ title: "Readiness plan generated", description: "Your change readiness assessment is ready." });
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { genFinish(genKey); }
  };

  const togglePrecondition = async (idx: number, currentDone: boolean) => {
    if (togglingIdx !== null) return;
    setTogglingIdx(idx);
    try {
      await apiFetch(`/plan/${engId}/readiness/precondition/${idx}`, token, {
        method: "PATCH",
        body: JSON.stringify({ done: !currentDone }),
      });
      setReadiness((prev: any) => {
        if (!prev) return prev;
        const preconditions = [...(prev.preconditions ?? [])];
        preconditions[idx] = { ...preconditions[idx], done: !currentDone };
        return { ...prev, preconditions };
      });
    } catch {
      toast({ title: "Could not update", variant: "destructive" });
    } finally { setTogglingIdx(null); }
  };

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="plan">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  const dimensions: any[] = readiness?.dimensions ?? [];
  const preconditions: any[] = readiness?.preconditions ?? [];
  const quickWins: any[] = readiness?.quickWins ?? [];
  const stakeholders: any[] = readiness?.stakeholderImpacts ?? [];
  const score = readiness?.readinessScore ?? null;
  const doneCount = preconditions.filter(p => p.done).length;

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="plan">
      <div className="space-y-5">
        <StalenessAlert engagementId={engId} phase="plan" />

        {/* Programme Approach */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-0.5">Programme Approach</p>
          {generatedWithApproach && selectedApproach && generatedWithApproach !== selectedApproach && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <p>Your readiness plan was generated using the <strong className="capitalize">{generatedWithApproach}</strong> approach, but <strong className="capitalize">{selectedApproach}</strong> is now selected. Ask your consultant to regenerate the plan to align with the updated approach.</p>
            </div>
          )}
          <ProgrammeApproach
            phase="plan"
            selectedApproach={selectedApproach}
            onSelect={isClient ? undefined : selectApproach}
            onRecommend={isClient ? recommendApproach : undefined}
            clientPreference={clientPreference}
            saving={savingApproach || generating}
            savingRecommend={savingRecommend}
          />
        </div>
        <PhaseGuide phaseKey="plan" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 5: Plan</h1>
            <p className="text-muted-foreground mt-1">
              Change readiness assessment — understand your starting position before implementation begins.
            </p>
          </div>
          {!isClient && (
            <Button onClick={generate} disabled={generating} className="shrink-0">
              <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
              {generating ? "Assessing..." : readiness ? "Regenerate" : "Generate Readiness Plan"}
            </Button>
          )}
        </div>

        {roadmap.length === 0 && !readiness ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <ClipboardList className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p className="font-semibold text-lg mb-2">Your plan is being prepared</p>
              <p className="text-sm max-w-md mx-auto">
                Your implementation roadmap and change readiness plan will appear here once your consultant has generated them. This gives you a clear view of what to address before go-live — and in what order.
              </p>
            </CardContent>
          </Card>
        ) : null}

        {/* ── Implementation Roadmap ─────────────────────────────────────── */}
        {roadmap.length > 0 && (() => {
          const PHASE_LABELS: Record<string, string> = {
            quick_wins: "Quick Wins (0–30 days)",
            medium_term: "Medium Term (1–3 months)",
            long_term: "Long Term (3–6 months)",
          };
          const PHASE_COLORS: Record<string, { border: string; header: string; badge: string }> = {
            quick_wins: { border: "border-emerald-200 dark:border-emerald-500/30", header: "text-emerald-700 dark:text-emerald-400", badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300" },
            medium_term: { border: "border-amber-200 dark:border-amber-500/30", header: "text-amber-700 dark:text-amber-400", badge: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300" },
            long_term: { border: "border-blue-200 dark:border-blue-500/30", header: "text-blue-700 dark:text-blue-400", badge: "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300" },
          };
          const IMPACT_COLORS_ITEM: Record<string, string> = {
            high: "border-l-red-400",
            medium: "border-l-amber-400",
            low: "border-l-green-400",
          };
          const phases = ["quick_wins", "medium_term", "long_term"];
          const quickWinItems = roadmap.filter((i: any) => i.phase === "quick_wins" || (i.impactLevel === "high" && i.effortLevel === "low"));
          return (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Map className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold">Implementation Roadmap</h2>
                <Badge variant="outline" className="ml-auto text-xs font-normal">{roadmap.length} task{roadmap.length !== 1 ? "s" : ""}</Badge>
              </div>

              {quickWinItems.length > 0 && (
                <div className="flex items-start gap-3 p-3.5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl">
                  <Zap className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                      {quickWinItems.length} Quick Win{quickWinItems.length !== 1 ? "s" : ""} identified
                    </p>
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                      High impact, low effort — these are recommended starting points to build early momentum.
                    </p>
                  </div>
                </div>
              )}

              {phases.map(phase => {
                const items = roadmap.filter((i: any) => i.phase === phase);
                if (items.length === 0) return null;
                const cfg = PHASE_COLORS[phase];
                return (
                  <div key={phase}>
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className={cn("text-xs font-semibold uppercase tracking-wider", cfg.header)}>{PHASE_LABELS[phase]}</h3>
                      <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full", cfg.badge)}>{items.length}</span>
                    </div>
                    <div className="space-y-2">
                      {items.map((item: any) => (
                        <details key={item.id} className="group">
                          <summary className={cn(
                            "flex items-start gap-3 pl-3 border-l-4 p-3 rounded-r-lg bg-muted/30 cursor-pointer list-none",
                            IMPACT_COLORS_ITEM[item.impactLevel] ?? "border-l-gray-300"
                          )}>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-medium">{item.description}</p>
                                {item.impactLevel === "high" && item.effortLevel === "low" && (
                                  <span className="bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400 text-xs font-medium px-1.5 py-0.5 rounded flex items-center gap-0.5">
                                    <Zap className="h-2.5 w-2.5" />Quick Win
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 mt-1.5 text-xs text-muted-foreground flex-wrap">
                                {item.owner && <span className="flex items-center gap-1"><User className="h-3 w-3" />{item.owner}</span>}
                                {item.timeline && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{item.timeline}</span>}
                                <span className={cn("px-1.5 py-0.5 rounded text-xs font-medium capitalize",
                                  item.impactLevel === "high" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                                  item.impactLevel === "medium" ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400" : "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                                )}>{item.impactLevel} impact</span>
                              </div>
                            </div>
                            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5 transition-transform group-open:rotate-180" />
                          </summary>
                          <div className={cn(
                            "ml-3 mt-0 pl-4 border-l-4 py-3 space-y-2 text-xs rounded-r-lg bg-card",
                            IMPACT_COLORS_ITEM[item.impactLevel] ?? "border-l-gray-300"
                          )}>
                            {item.dependencies && (
                              <div className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 rounded p-2">
                                <GitBranch className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                <div>
                                  <p className="font-semibold mb-0.5">Preconditions / depends on</p>
                                  <p>{item.dependencies}</p>
                                </div>
                              </div>
                            )}
                            <div className="grid grid-cols-2 gap-2">
                              {item.owner && <div><p className="text-muted-foreground">Accountable owner</p><p className="font-medium">{item.owner}</p></div>}
                              {item.timeline && <div><p className="text-muted-foreground">Target timeline</p><p className="font-medium">{item.timeline}</p></div>}
                              <div><p className="text-muted-foreground">Expected impact</p><p className="font-medium capitalize">{item.impactLevel}</p></div>
                              <div><p className="text-muted-foreground">Delivery effort</p><p className="font-medium capitalize">{item.effortLevel}</p></div>
                            </div>
                          </div>
                        </details>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}

        {readiness ? (
          <div className="space-y-5">
            <AiDraftBanner clientFacing />

            <PageSectionNav sections={
              [
                { id: "plan-overview",      label: "Overview",        icon: <Target className="h-3 w-3" /> },
                dimensions.length > 0 && { id: "plan-dimensions",    label: "Dimensions",      icon: <TrendingUp className="h-3 w-3" /> },
                preconditions.length > 0 && { id: "plan-preconditions", label: "Pre-conditions",  icon: <ClipboardList className="h-3 w-3" /> },
                quickWins.length > 0 && { id: "plan-quickwins",     label: "Quick Wins",      icon: <Zap className="h-3 w-3" /> },
                stakeholders.length > 0 && { id: "plan-stakeholders",  label: "Stakeholders",    icon: <MessageSquare className="h-3 w-3" /> },
              ].filter(Boolean) as any[]
            } />

            {/* ── Overview ──────────────────────────────────────────────────── */}
            <div id="plan-overview" className="scroll-mt-4 space-y-4">

              {/* Score + dimension snapshot row */}
              <Card>
                <CardContent className="p-0">
                  <div className="flex flex-col sm:flex-row items-stretch divide-y sm:divide-y-0 sm:divide-x">
                    {/* Arc + verdict */}
                    <div className="flex flex-col items-center justify-center px-8 py-6 shrink-0 gap-1">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                        Readiness Score
                      </p>
                      {score !== null ? (
                        <>
                          <ScoreArc score={score} />
                          <span className={cn(
                            "mt-2 inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full",
                            score >= 70
                              ? "bg-green-100 text-green-800 dark:text-green-300"
                              : score >= 50
                              ? "bg-amber-100 text-amber-800 dark:text-amber-300"
                              : "bg-red-100 text-red-800 dark:text-red-300"
                          )}>
                            <span className={cn("w-1.5 h-1.5 rounded-full shrink-0",
                              score >= 70 ? "bg-green-50 dark:bg-green-500/100" : score >= 50 ? "bg-amber-400" : "bg-red-50 dark:bg-red-500/100"
                            )} />
                            {score >= 70 ? "Good to proceed" : score >= 50 ? "Proceed with caution" : "Significant preparation needed"}
                          </span>
                        </>
                      ) : (
                        <p className="text-muted-foreground text-sm">Not assessed</p>
                      )}
                    </div>

                    {/* Dimension snapshot */}
                    <div className="flex-1 grid grid-cols-2 divide-x divide-y sm:divide-y-0">
                      {dimensions.slice(0, 4).map((dim: any) => {
                        const cfg = DIM_CONFIG[dim.area] ?? { icon: <Target className="h-4 w-4" />, color: "text-slate-600", bg: "bg-slate-50 dark:bg-muted/30" };
                        const st = STATUS_CONFIG[dim.status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.needs_work;
                        const pct = Math.min(100, Math.max(0, dim.score ?? 0));
                        return (
                          <div key={dim.area} className="px-5 py-4 flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className={cn("flex items-center gap-1.5 text-xs font-semibold", cfg.color)}>
                                {cfg.icon}{dim.area}
                              </span>
                              <span className={cn("text-xs px-1.5 py-0.5 rounded-full font-medium", st.bg)}>
                                {st.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                                <div
                                  className={cn("h-full rounded-full transition-all",
                                    pct >= 70 ? "bg-green-50 dark:bg-green-500/100" : pct >= 50 ? "bg-amber-400" : "bg-red-50 dark:bg-red-500/100"
                                  )}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="text-xs font-medium text-muted-foreground tabular-nums w-8 text-right">
                                {pct}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                      {/* Pre-conditions stat if no dimensions yet */}
                      {dimensions.length === 0 && preconditions.length > 0 && (
                        <div className="col-span-2 flex items-center justify-center px-6 py-4 text-sm text-muted-foreground">
                          <span className="font-medium text-foreground mr-1">{doneCount}/{preconditions.length}</span> pre-conditions met
                        </div>
                      )}
                    </div>

                    {/* Pre-conditions stat (when dimensions also shown) */}
                    {dimensions.length > 0 && preconditions.length > 0 && (
                      <div className="flex flex-col items-center justify-center px-6 py-4 shrink-0 gap-0.5">
                        <p className="text-2xl font-bold tabular-nums">
                          {doneCount}<span className="text-base font-normal text-muted-foreground">/{preconditions.length}</span>
                        </p>
                        <p className="text-xs text-muted-foreground text-center">pre-conditions<br />met</p>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Summary card — full width, formatted */}
              {readiness.readinessSummary && (() => {
                const raw: string = readiness.readinessSummary;
                // Split into sentences for better rendering
                const sentences = raw.match(/[^.!?]+[.!?]+/g)?.map(s => s.trim()).filter(Boolean) ?? [raw];
                const lead = sentences[0] ?? "";
                const rest = sentences.slice(1);
                return (
                  <Card>
                    <CardContent className="p-6">
                      <div className="flex items-center gap-2 mb-4">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Consultant's Assessment
                        </span>
                        <div className="flex-1 h-px bg-border" />
                      </div>
                      {/* Lead sentence */}
                      <p className="text-base font-medium leading-relaxed text-foreground border-l-2 border-primary/40 pl-4 mb-4">
                        {lead}
                      </p>
                      {/* Remaining sentences in two-column grid if long enough */}
                      {rest.length > 0 && (
                        <div className={cn(
                          "text-sm leading-relaxed text-foreground/80 space-y-2",
                          rest.length >= 3 ? "sm:columns-2 sm:gap-6 sm:space-y-0" : ""
                        )}>
                          {rest.map((s, i) => (
                            <p key={i} className={cn(rest.length >= 3 ? "break-inside-avoid mb-2" : "")}>
                              {s}
                            </p>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })()}
            </div>

            {/* ── Dimensions ────────────────────────────────────────────────── */}
            {dimensions.length > 0 && (
              <div id="plan-dimensions" className="scroll-mt-4">
                <h2 className="text-base font-semibold mb-3 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-primary" /> Readiness Dimensions
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {dimensions.map((dim: any) => {
                    const cfg = DIM_CONFIG[dim.area] ?? { icon: <Target className="h-4 w-4" />, color: "text-slate-600", bg: "bg-slate-50 dark:bg-muted/30 border-slate-100 dark:border-slate-800" };
                    const st = STATUS_CONFIG[dim.status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.needs_work;
                    const pct = Math.min(100, Math.max(0, dim.score ?? 0));
                    return (
                      <Card key={dim.area} className={cn("border", cfg.bg)}>
                        <CardHeader className="pb-2 pt-4">
                          <div className="flex items-center justify-between gap-2">
                            <div className={cn("flex items-center gap-2 font-semibold text-sm", cfg.color)}>
                              {cfg.icon} {dim.area}
                            </div>
                            <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", st.bg)}>
                              <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", st.dot)} />
                              {st.label}
                            </span>
                          </div>
                          <div className="mt-2">
                            <div className="flex justify-between text-xs text-muted-foreground mb-1">
                              <span>Score</span><span className="font-medium">{pct}/100</span>
                            </div>
                            <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                              <div className={cn("h-full rounded-full transition-all",
                                pct >= 70 ? "bg-green-50 dark:bg-green-500/100" : pct >= 50 ? "bg-amber-400" : "bg-red-50 dark:bg-red-500/100"
                              )} style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="pt-0 space-y-2">
                          <p className="text-sm text-foreground/80 leading-relaxed">{dim.narrative}</p>
                          {dim.actions?.length > 0 && (
                            <ul className="space-y-1">
                              {dim.actions.map((a: string, i: number) => (
                                <li key={i} className="text-xs text-muted-foreground flex items-start gap-1.5">
                                  <span className={cn("shrink-0 mt-0.5", cfg.color)}>→</span>
                                  <span>{a}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── Pre-conditions ────────────────────────────────────────────── */}
            {preconditions.length > 0 && (
              <div id="plan-preconditions" className="scroll-mt-4">
                <h2 className="text-base font-semibold mb-3 flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-primary" /> Pre-conditions Checklist
                  <Badge variant="outline" className="ml-auto text-xs font-normal">
                    {doneCount}/{preconditions.length} done
                  </Badge>
                </h2>
                <Card>
                  <CardDescription className="px-6 pt-4 pb-1 text-xs">
                    These must be in place before implementation can start. Tick each off as you complete it.
                  </CardDescription>
                  <CardContent className="pt-3 space-y-2">
                    {preconditions.map((pc: any, idx: number) => (
                      <div
                        key={idx}
                        onClick={() => togglePrecondition(idx, pc.done)}
                        className={cn(
                          "flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors",
                          pc.done
                            ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-500/20 opacity-70"
                            : "bg-card hover:bg-muted/30"
                        )}
                      >
                        <div className="shrink-0 mt-0.5">
                          {pc.done
                            ? <CheckCircle2 className="h-5 w-5 text-green-500" />
                            : <Circle className={cn("h-5 w-5", togglingIdx === idx ? "animate-pulse text-muted-foreground" : "text-muted-foreground/50")} />
                          }
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={cn("text-sm font-medium", pc.done && "line-through text-muted-foreground")}>{pc.text}</p>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            {pc.priority && (
                              <span className={cn("text-xs px-1.5 py-0.5 rounded border font-medium capitalize", PRIORITY_CONFIG[pc.priority as keyof typeof PRIORITY_CONFIG] ?? "bg-muted text-muted-foreground")}>
                                {pc.priority}
                              </span>
                            )}
                            {pc.category && (
                              <span className="text-xs text-muted-foreground capitalize">{pc.category}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            )}

            {/* ── Quick Wins ────────────────────────────────────────────────── */}
            {quickWins.length > 0 && (
              <div id="plan-quickwins" className="scroll-mt-4">
                <h2 className="text-base font-semibold mb-3 flex items-center gap-2">
                  <Zap className="h-4 w-4 text-amber-500" /> Quick Wins — Start Now
                </h2>
                <p className="text-sm text-muted-foreground mb-3">
                  These are concrete actions you can start in the next 1–2 weeks, before the full implementation kicks off.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {quickWins.map((qw: any, idx: number) => (
                    <Card key={idx} className="border-amber-500/25 bg-amber-50 dark:bg-amber-500/5">
                      <CardContent className="pt-4 space-y-2">
                        <div className="flex items-start gap-2">
                          <div className="shrink-0 w-6 h-6 rounded-full bg-amber-50 dark:bg-amber-500/20  text-xs font-bold flex items-center justify-center mt-0.5">
                            {idx + 1}
                          </div>
                          <p className="font-semibold text-sm leading-snug">{qw.action}</p>
                        </div>
                        {qw.benefit && (
                          <p className="text-xs text-muted-foreground pl-8">{qw.benefit}</p>
                        )}
                        <div className="flex items-center gap-2 pl-8 flex-wrap">
                          {qw.timeframe && (
                            <span className="text-xs bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded">{qw.timeframe}</span>
                          )}
                          {qw.owner && (
                            <span className="text-xs text-muted-foreground flex items-center gap-1">
                              <UserCheck className="h-3 w-3" /> {qw.owner}
                            </span>
                          )}
                          {qw.effort && (
                            <span className={cn("text-xs px-1.5 py-0.5 rounded capitalize", EFFORT_CONFIG[qw.effort as keyof typeof EFFORT_CONFIG] ?? "bg-muted text-muted-foreground")}>
                              {qw.effort} effort
                            </span>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {/* ── Stakeholders ──────────────────────────────────────────────── */}
            {stakeholders.length > 0 && (
              <div id="plan-stakeholders" className="scroll-mt-4">
                <h2 className="text-base font-semibold mb-3 flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" /> Stakeholder Impact Map
                </h2>
                <p className="text-sm text-muted-foreground mb-3">
                  Who is affected by these changes, and what needs to happen to bring them on board.
                </p>
                <div className="space-y-3">
                  {stakeholders.map((sh: any, idx: number) => (
                    <Card key={idx}>
                      <CardContent className="pt-4">
                        <div className="flex items-start gap-3">
                          <div className="shrink-0 w-8 h-8 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                            <Users className="h-4 w-4" />
                          </div>
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-semibold text-sm">{sh.role}</p>
                              {sh.impactLevel && (
                                <span className={cn("text-xs px-1.5 py-0.5 rounded border font-medium capitalize", IMPACT_CONFIG[sh.impactLevel as keyof typeof IMPACT_CONFIG] ?? "bg-slate-100 dark:bg-muted/50")}>
                                  {sh.impactLevel} impact
                                </span>
                              )}
                              {sh.impactType && (
                                <span className={cn("text-xs font-medium capitalize", IMPACT_TYPE_CONFIG[sh.impactType as keyof typeof IMPACT_TYPE_CONFIG] ?? "text-slate-600")}>
                                  {sh.impactType}
                                </span>
                              )}
                            </div>
                            {sh.description && (
                              <p className="text-sm text-foreground/80">{sh.description}</p>
                            )}
                            {sh.engagementAction && (
                              <div className="flex items-start gap-1.5 text-xs text-muted-foreground bg-muted/40 rounded-md px-3 py-2 mt-2">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-500" />
                                <span><span className="font-medium text-foreground">Action needed:</span> {sh.engagementAction}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}

        {/* Phase approval */}
        <PhaseApprovalCard engId={engId} phase={5} className="mt-6" />
      </div>
    </PortalEngagementLayout>
  );
}
