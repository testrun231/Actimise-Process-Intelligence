import { useState, useEffect, useRef, useCallback } from "react";
import { useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import {
  Search, Layers, BarChart2, Lightbulb, Map, Rocket, Wrench, TrendingUp,
  ChevronRight, CheckCircle2, AlertTriangle, Circle, Users, FileText,
  Activity, ShieldCheck, BookOpen, Lock, Save, Loader2,
} from "lucide-react";

interface Props { params: { engId: string } }

const PHASES = [
  { key: "discovery",  num: 1, label: "Discovery",  icon: Search,     path: "discovery",   description: "Capture the client context, stakeholders, and baseline metrics" },
  { key: "capture",   num: 2, label: "Capture",     icon: Layers,     path: "capture",     description: "Map the current-state process with swim-lanes and handoffs" },
  { key: "analyse",   num: 3, label: "Analyse",     icon: BarChart2,  path: "analysis",    description: "Identify root causes of waste and inefficiency" },
  { key: "design",    num: 4, label: "Design",      icon: Lightbulb,  path: "design",      description: "Generate and agree improvement recommendations with the client" },
  { key: "plan",      num: 5, label: "Plan",        icon: Map,        path: "plan",        description: "Build a prioritised implementation roadmap" },
  { key: "enable",    num: 6, label: "Enable",      icon: Rocket,     path: "enable",      description: "Create SOPs, training materials, and governance structures" },
  { key: "implement", num: 7, label: "Implement",   icon: Wrench,     path: "implement",   description: "Track delivery and log weekly progress updates" },
  { key: "measure",   num: 8, label: "Measure",     icon: TrendingUp, path: "measure",     description: "Quantify outcomes, calculate ROI, and deliver the final report" },
] as const;

function phaseStatus(phaseKey: string, currentPhase: number) {
  const phaseNum = PHASES.find(p => p.key === phaseKey)?.num ?? 0;
  if (phaseNum < currentPhase) return "complete";
  if (phaseNum === currentPhase) return "active";
  return "upcoming";
}

function phaseSignals(phaseKey: string, phases: any): Array<{ label: string; status: "ok" | "warn" | "missing" }> {
  const d = phases?.[phaseKey];
  if (!d) return [];
  switch (phaseKey) {
    case "discovery":
      return [
        { label: `${d.contextFieldsFilled}/${d.contextFieldsTotal} context fields`, status: d.contextFieldsFilled >= d.contextFieldsTotal ? "ok" : d.contextFieldsFilled > 0 ? "warn" : "missing" },
        { label: `${d.stakeholderCount} stakeholder${d.stakeholderCount === 1 ? "" : "s"}`, status: d.stakeholderCount >= 2 ? "ok" : d.stakeholderCount > 0 ? "warn" : "missing" },
      ];
    case "capture":
      return [
        { label: `${d.stepCount} process step${d.stepCount === 1 ? "" : "s"} mapped`, status: d.stepCount >= 5 ? "ok" : d.stepCount > 0 ? "warn" : "missing" },
      ];
    case "analyse":
      return [
        { label: `${d.rootCauseCount} root cause${d.rootCauseCount === 1 ? "" : "s"}`, status: d.rootCauseCount >= 3 ? "ok" : d.rootCauseCount > 0 ? "warn" : "missing" },
        { label: `${d.rcWithClientFeedback} with client feedback`, status: d.rcWithClientFeedback > 0 ? "ok" : "warn" },
      ];
    case "design":
      return [
        { label: `${d.publishedCount} recommendation${d.publishedCount === 1 ? "" : "s"} published`, status: d.publishedCount >= 3 ? "ok" : d.publishedCount > 0 ? "warn" : "missing" },
        { label: `${d.approvedCount} agreed by client`, status: d.approvedCount > 0 ? "ok" : "warn" },
      ];
    case "plan":
      return [
        { label: `${d.roadmapTotal} roadmap item${d.roadmapTotal === 1 ? "" : "s"}`, status: d.roadmapTotal >= 3 ? "ok" : d.roadmapTotal > 0 ? "warn" : "missing" },
        ...(d.roadmapBlocked > 0 ? [{ label: `${d.roadmapBlocked} blocked`, status: "warn" as const }] : []),
        ...(d.roadmapDone > 0 ? [{ label: `${d.roadmapDone} complete`, status: "ok" as const }] : []),
      ];
    case "enable":
      return [
        { label: `${d.sopCount} SOP${d.sopCount === 1 ? "" : "s"}`, status: d.sopCount >= 2 ? "ok" : d.sopCount > 0 ? "warn" : "missing" },
        { label: `${d.trainingCount} training material${d.trainingCount === 1 ? "" : "s"}`, status: d.trainingCount > 0 ? "ok" : "warn" },
        { label: d.governanceAssigned ? "Governance assigned" : "No governance model", status: d.governanceAssigned ? "ok" : "warn" },
      ];
    case "implement":
      return [
        { label: `${d.weeklyUpdateCount} weekly update${d.weeklyUpdateCount === 1 ? "" : "s"}`, status: d.weeklyUpdateCount > 0 ? "ok" : "missing" },
        { label: d.weeklyUpdateRecent ? "Updated this week" : "No update this week", status: d.weeklyUpdateRecent ? "ok" : d.weeklyUpdateCount > 0 ? "warn" : "missing" },
      ];
    case "measure":
      return [
        { label: `${d.reviewCount} post-implementation review${d.reviewCount === 1 ? "" : "s"}`, status: d.reviewCount >= 2 ? "ok" : d.reviewCount > 0 ? "warn" : "missing" },
        { label: d.roiCalculated ? "ROI calculated" : "No ROI summary", status: d.roiCalculated ? "ok" : "warn" },
        { label: d.reportDelivered ? "Report delivered" : "Report pending", status: d.reportDelivered ? "ok" : "warn" },
      ];
    default:
      return [];
  }
}

function SignalDot({ status }: { status: "ok" | "warn" | "missing" }) {
  return (
    <span className={cn(
      "inline-block h-2 w-2 rounded-full shrink-0 mt-1",
      status === "ok" ? "bg-emerald-500" : status === "warn" ? "bg-amber-400" : "bg-slate-300 dark:bg-slate-600"
    )} />
  );
}

function scoreColor(score: number) {
  if (score >= 60) return "text-emerald-600 dark:text-emerald-400";
  if (score >= 30) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

function scoreBg(score: number) {
  if (score >= 60) return "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30";
  if (score >= 30) return "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30";
  return "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30";
}


export default function EngagementOverviewPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const [, setLocation] = useLocation();
  const { data: engagement } = useGetEngagement(engId);
  const [overview, setOverview] = useState<any>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [internalNotes, setInternalNotes] = useState("");
  const [notesDirty, setNotesDirty] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!token) {
      setLoadingOverview(false);
      return;
    }
    setLoadingOverview(true);
    apiFetch<any>(`/engagements/${engId}/health-overview`, token)
      .then(d => setOverview(d))
      .catch(() => setOverview(null))
      .finally(() => setLoadingOverview(false));
  }, [engId, token]);

  useEffect(() => {
    if (!token) return;
    apiFetch<{ internalNotes: string }>(`/engagements/${engId}/internal-notes`, token)
      .then(d => setInternalNotes(d.internalNotes ?? ""))
      .catch(() => {});
  }, [engId, token]);

  const saveNotes = useCallback(async (value: string) => {
    if (!token) return;
    setNotesSaving(true);
    setNotesSaved(false);
    try {
      await apiFetch(`/engagements/${engId}/internal-notes`, token, {
        method: "PATCH",
        body: JSON.stringify({ internalNotes: value }),
      });
      setNotesDirty(false);
      setNotesSaved(true);
      setTimeout(() => setNotesSaved(false), 2500);
    } catch {
      // silent — user can retry
    } finally {
      setNotesSaving(false);
    }
  }, [engId, token]);

  const handleNotesChange = (value: string) => {
    setInternalNotes(value);
    setNotesDirty(true);
    setNotesSaved(false);
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => saveNotes(value), 2000);
  };

  const currentPhase = overview?.currentPhase ?? 1;
  const clientScore = overview?.clientEngagementScore ?? 0;

  return (
    <EngagementLayout engagementId={engId} phaseName="Programme Overview" phaseKey="overview">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold">Programme Overview</h1>
            {engagement && <p className="text-muted-foreground mt-0.5">{(engagement as any).title}</p>}
          </div>
          <div className="flex items-center gap-3">
            {/* Client engagement score */}
            {!loadingOverview && (
              <div className={cn("flex flex-col items-center px-4 py-2 rounded-xl border", scoreBg(clientScore))}>
                <span className={cn("text-2xl font-bold tabular-nums leading-none", scoreColor(clientScore))}>{clientScore}</span>
                <span className="text-[10px] text-muted-foreground mt-0.5">Client score</span>
              </div>
            )}
          </div>
        </div>

        {/* Focus area */}
        {!loadingOverview && overview && (() => {
          const signals: string[] = (overview.clientEngagementSignals ?? [])
            .filter((s: any) => !s.achieved)
            .slice(0, 3)
            .map((s: any) => s.evidence);
          const currentPhaseDef = PHASES.find(p => p.num === currentPhase);
          return (
            <div className="rounded-xl border border-primary/20 bg-primary/5 px-5 py-4 space-y-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold">Current focus — {currentPhaseDef?.label ?? "Discovery"} phase</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {currentPhaseDef?.description}
              </p>
              {signals.length > 0 && (
                <div className="pt-1 space-y-1">
                  <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">To improve client engagement</p>
                  {signals.map((s, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <span className="mt-0.5 inline-block h-1.5 w-1.5 rounded-full bg-primary/60 shrink-0" />
                      <span className="text-xs text-foreground/80">{s}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* Phase health grid */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              Phase Health
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loadingOverview ? (
              <div className="p-6 space-y-3">
                {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
              </div>
            ) : (
              <div className="divide-y">
                {PHASES.map(phase => {
                  const status = phaseStatus(phase.key, currentPhase);
                  const signals = phaseSignals(phase.key, overview?.phases);
                  const Icon = phase.icon;
                  const isUpcoming = status === "upcoming";
                  const isActive = status === "active";
                  const isDone = status === "complete";

                  return (
                    <div
                      key={phase.key}
                      className={cn(
                        "flex items-center gap-4 px-5 py-3.5 transition-colors",
                        !isUpcoming && "hover:bg-muted/30 cursor-pointer"
                      )}
                      onClick={() => { if (!isUpcoming) setLocation(`/console/engagement/${engId}/${phase.path}`); }}
                    >
                      {/* Phase number dot */}
                      <div className={cn(
                        "h-8 w-8 rounded-full flex items-center justify-center shrink-0 text-sm font-bold",
                        isDone ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400"
                        : isActive ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                      )}>
                        {isDone ? <CheckCircle2 className="h-4 w-4" /> : phase.num}
                      </div>

                      {/* Phase icon + name */}
                      <div className="flex items-center gap-2 w-32 shrink-0">
                        <Icon className={cn("h-4 w-4 shrink-0", isUpcoming ? "text-muted-foreground" : isActive ? "text-primary" : "text-muted-foreground")} />
                        <span className={cn("text-sm font-medium", isUpcoming ? "text-muted-foreground" : "")}>{phase.label}</span>
                        {isActive && <Badge className="text-[9px] px-1 py-0 h-4 ml-1 bg-primary/10 text-primary border-primary/20 border">Current</Badge>}
                        {isUpcoming && <Badge className="text-[9px] px-1 py-0 h-4 ml-1 bg-muted text-muted-foreground border-0">Upcoming</Badge>}
                      </div>

                      {/* Signals */}
                      <div className="flex-1 flex flex-wrap gap-x-4 gap-y-1">
                        {isUpcoming ? (
                          <span className="text-xs text-muted-foreground">{phase.description}</span>
                        ) : signals.length === 0 ? (
                          <span className="text-xs text-amber-600 dark:text-amber-400">
                            Open this phase to begin capturing data →
                          </span>
                        ) : (
                          signals.map((s, i) => (
                            <div key={i} className="flex items-start gap-1.5">
                              <SignalDot status={s.status} />
                              <span className={cn(
                                "text-xs",
                                s.status === "ok" ? "text-foreground/80" : s.status === "warn" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"
                              )}>{s.label}</span>
                            </div>
                          ))
                        )}
                      </div>

                      {!isUpcoming && <ChevronRight className="h-4 w-4 text-muted-foreground/40 shrink-0" />}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Client engagement score breakdown */}
        {!loadingOverview && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                Client Engagement Score
                <span className={cn("ml-auto text-xl font-bold tabular-nums", scoreColor(clientScore))}>{clientScore}/75</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground mb-4">
                This score reflects how actively the client is participating in the programme. A low score may indicate the client needs prompting to complete discovery, review recommendations, or engage with root causes.
              </p>
              <div className="divide-y divide-border/40">
                {(overview?.clientEngagementSignals ?? []).map((signal: any) => (
                  <div key={signal.label} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className={cn(
                      "inline-block h-2 w-2 rounded-full shrink-0 mt-1.5",
                      signal.achieved ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"
                    )} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className={cn("text-xs font-medium", signal.achieved ? "text-foreground" : "text-muted-foreground")}>
                          {signal.label}
                        </span>
                        <span className={cn(
                          "text-[11px]",
                          signal.achieved ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground/70"
                        )}>
                          {signal.evidence}
                        </span>
                      </div>
                    </div>
                    <span className={cn(
                      "text-xs font-semibold tabular-nums shrink-0",
                      signal.achieved ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground/40"
                    )}>
                      {signal.achieved ? `+${signal.points}` : `0/${signal.points}`}
                    </span>
                  </div>
                ))}
              </div>
              {clientScore < 30 && (
                <div className="mt-4 flex items-start gap-2 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-lg px-3 py-2.5">
                  <AlertTriangle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-red-800 dark:text-red-300">
                    <span className="font-semibold">Low client engagement.</span> Consider reaching out to the client to prompt them to complete their discovery context, add baseline metrics, or review the root causes and recommendations.
                  </p>
                </div>
              )}
              {clientScore >= 30 && clientScore < 60 && (
                <div className="mt-4 flex items-start gap-2 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg px-3 py-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    <span className="font-semibold">Moderate engagement.</span> There are still activities the client hasn't completed. Review the signals above to identify where to focus.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Internal consultant notes */}
        <Card className="border-amber-200/60 dark:border-amber-500/20 bg-amber-50/40 dark:bg-amber-500/5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Internal Notes
              <Badge className="ml-1 text-[10px] px-1.5 py-0 h-4 bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30 border">
                Consultant only
              </Badge>
              <div className="ml-auto flex items-center gap-2">
                {notesSaving && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" /> Saving…
                  </span>
                )}
                {notesSaved && !notesSaving && (
                  <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" /> Saved
                  </span>
                )}
                {notesDirty && !notesSaving && !notesSaved && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-500/10"
                    onClick={() => saveNotes(internalNotes)}
                  >
                    <Save className="h-3 w-3 mr-1" />
                    Save now
                  </Button>
                )}
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-amber-700/70 dark:text-amber-400/60 mb-3">
              These notes are never shown to the client. They are fed into AI analysis and discovery sessions as private context to guide the direction and depth of output.
            </p>
            <Textarea
              value={internalNotes}
              onChange={e => handleNotesChange(e.target.value)}
              placeholder="Add private notes about this engagement — client sensitivities, political dynamics, agreed focus areas, background context, red flags…"
              className="min-h-[140px] resize-y text-sm bg-white dark:bg-background border-amber-200 dark:border-amber-500/30 focus-visible:ring-amber-400/40 placeholder:text-muted-foreground/50"
            />
          </CardContent>
        </Card>

      </div>
    </EngagementLayout>
  );
}
