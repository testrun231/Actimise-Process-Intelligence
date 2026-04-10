import { useState } from "react";
import { useGetAnalysis, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { SmartNextStep } from "@/components/SmartNextStep";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { StalenessAlert } from "@/components/StalenessAlert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, ApiError } from "@/lib/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Play, ChevronRight, AlertTriangle, TrendingDown, Zap, CheckCircle2,
  HelpCircle, Target, Layers, ArrowRight, Info, Eye, EyeOff, AlertCircle,
  Link2, Unlink, Database, FileText, User, Search, ChevronDown, ChevronUp,
  Loader2, Tag, GitMerge, LayoutList
} from "lucide-react";
import { EvidenceChain } from "@/components/EvidenceChain";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

function ConfidencePill({ level }: { level: "high" | "medium" | "low" }) {
  const config = {
    high:   { label: "High confidence", icon: CheckCircle2, color: "text-green-600",  bg: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30" },
    medium: { label: "Partially evidenced", icon: HelpCircle, color: "text-amber-600", bg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" },
    low:    { label: "Needs validation", icon: AlertTriangle, color: "text-red-500",   bg: "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30" },
  }[level];
  const Icon = config.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border", config.bg, config.color)}>
      <Icon className="h-3 w-3" />
      {config.label}
    </span>
  );
}

function SeverityBadge({ severity }: { severity?: string | null }) {
  if (!severity) return null;
  const config: Record<string, { label: string; color: string }> = {
    critical: { label: "Critical", color: "bg-red-600 text-white" },
    high:     { label: "High",     color: "bg-orange-500 text-white" },
    medium:   { label: "Medium",   color: "bg-yellow-500 text-white" },
    low:      { label: "Low",      color: "bg-slate-400 text-white" },
  };
  const c = config[severity.toLowerCase()] ?? { label: severity, color: "bg-slate-300 text-slate-800" };
  return (
    <span className={cn("inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide", c.color)}>
      {c.label}
    </span>
  );
}

function EvidenceLevelPill({ confidenceLevel }: { confidenceLevel?: string | null }) {
  if (!confidenceLevel) return null;
  const config: Record<string, { label: string; icon: any; color: string; bg: string }> = {
    proven:     { label: "Proven",     icon: CheckCircle2,  color: "text-green-700 dark:text-green-400",  bg: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30" },
    likely:     { label: "Likely",     icon: HelpCircle,    color: "text-amber-700 dark:text-amber-400",  bg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" },
    hypothesis: { label: "Hypothesis", icon: AlertTriangle, color: "text-red-600 dark:text-red-400",      bg: "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30" },
  };
  const c = config[confidenceLevel.toLowerCase()] ?? config.hypothesis;
  const Icon = c.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border", c.bg, c.color)}>
      <Icon className="h-3 w-3" />
      {c.label}
    </span>
  );
}

// ── Visual 5-Whys Chain Renderer ─────────────────────────────────────────────
function WhyChainRenderer({ whyChain }: { whyChain: string }) {
  const lines = whyChain
    .split(/\n/)
    .map(l => l.trim())
    .filter(l => l.length > 0);

  // Parse numbered steps: "1. ...", "Why 1: ...", etc.
  const steps = lines.map(l => l.replace(/^(why\s*\d+[:.]?\s*|\d+[.)]\s*)/i, "").trim()).filter(Boolean);

  if (steps.length === 0) {
    return <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed">{whyChain}</p>;
  }

  const nodeColors = [
    "bg-amber-500/10 border-amber-400/40 text-amber-800 dark:text-amber-300",
    "bg-orange-500/10 border-orange-400/40 text-orange-800 dark:text-orange-300",
    "bg-red-500/10 border-red-400/40 text-red-800 dark:text-red-300",
    "bg-red-600/10 border-red-500/40 text-red-900 dark:text-red-300",
    "bg-red-700/10 border-red-600/40 text-red-900 dark:text-red-400",
  ];

  return (
    <div className="space-y-1">
      {steps.map((step, i) => {
        const isLast = i === steps.length - 1;
        const isFirst = i === 0;
        const colorClass = nodeColors[Math.min(i, nodeColors.length - 1)];
        return (
          <div key={i} className="flex items-start gap-2">
            <div className="flex flex-col items-center shrink-0">
              <div className={cn("flex items-center justify-center w-6 h-6 rounded-full border-2 text-[10px] font-bold shrink-0 mt-0.5", colorClass)}>
                {isFirst ? "!" : isLast ? "✕" : i}
              </div>
              {!isLast && <div className="w-0.5 h-3 bg-slate-300 dark:bg-slate-600 my-0.5" />}
            </div>
            <div className={cn("flex-1 rounded-md border px-2.5 py-1.5 text-xs leading-relaxed", colorClass)}>
              {isFirst && <span className="text-[10px] font-bold uppercase tracking-wide opacity-60 block mb-0.5">Observable Symptom</span>}
              {isLast && <span className="text-[10px] font-bold uppercase tracking-wide opacity-60 block mb-0.5">Root Cause</span>}
              {!isFirst && !isLast && <span className="text-[10px] font-bold uppercase tracking-wide opacity-60 block mb-0.5">Why {i}</span>}
              {step}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Root Cause Category Badge ─────────────────────────────────────────────────
const RC_CATEGORY_CONFIG: Record<string, { label: string; color: string }> = {
  ownership_ambiguity:      { label: "Ownership Ambiguity",       color: "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-400/30" },
  too_many_handoffs:        { label: "Too Many Handoffs",         color: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-400/30" },
  duplicate_data_entry:     { label: "Duplicate Data Entry",      color: "bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-400/30" },
  poor_system_integration:  { label: "Poor System Integration",   color: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-400/30" },
  weak_standardisation:     { label: "Weak Standardisation",      color: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-400/30" },
  badly_placed_controls:    { label: "Badly Placed Controls",     color: "bg-pink-500/10 text-pink-700 dark:text-pink-400 border-pink-400/30" },
  poor_exception_handling:  { label: "Poor Exception Handling",   color: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-400/30" },
  upstream_data_quality:    { label: "Upstream Data Quality",     color: "bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-400/30" },
  hidden_wait_states:       { label: "Hidden Wait States",        color: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400 border-yellow-400/30" },
  fragmented_communication: { label: "Fragmented Communication",  color: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-400/30" },
};

function RootCauseCategoryBadge({ category }: { category?: string | null }) {
  if (!category) return null;
  const cfg = RC_CATEGORY_CONFIG[category];
  if (!cfg) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border", cfg.color)}>
      <Tag className="h-2.5 w-2.5" />
      {cfg.label}
    </span>
  );
}

function EvidenceBasisBanner({ result }: { result: any }) {
  const inputs: string[] = [];
  if (result.bottleneckCount > 0) inputs.push(`${result.bottleneckCount} bottleneck step${result.bottleneckCount !== 1 ? "s" : ""} identified`);
  if (result.reworkCount > 0) inputs.push(`${result.reworkCount} rework or loop step${result.reworkCount !== 1 ? "s" : ""} detected`);
  if (result.totalCycleTimeMinutes) inputs.push(`${result.totalCycleTimeMinutes}min estimated cycle time`);
  if (result.valueAddRatio !== null && result.valueAddRatio !== undefined) inputs.push(`${Math.round(result.valueAddRatio * 100)}% of steps estimated as value-adding`);

  if (inputs.length === 0) return null;

  return (
    <div className="flex items-start gap-3 p-3 bg-slate-50 dark:bg-muted/30 border border-slate-200 dark:border-slate-700 rounded-lg">
      <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
      <div>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Score basis — what this is calculated from</p>
        <ul className="space-y-0.5">
          {inputs.map(inp => (
            <li key={inp} className="text-xs text-slate-600 flex items-center gap-1.5">
              <span className="w-1 h-1 rounded-full bg-slate-400 shrink-0" />
              {inp}
            </li>
          ))}
        </ul>
        <p className="text-[10px] text-muted-foreground mt-1.5">Based on process steps captured in Phase 2 and discovery data from Phase 1. Confidence increases with more captured steps and confirmed evidence.</p>
      </div>
    </div>
  );
}

export default function AnalysisPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetAnalysis(engId);
  const { data: engagement } = useGetEngagement(engId);
  const [running, setRunning] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [gateBlocked, setGateBlocked] = useState<{ reasons: string[]; actions: string[] } | null>(null);
  const [overriding, setOverriding] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  // Evidence drilldown state (per root cause id)
  const [evidencePanelIds, setEvidencePanelIds] = useState<Set<number>>(new Set());
  const [evidenceData, setEvidenceData] = useState<Record<number, { linkedSources: any[]; availableSources: any[]; linkedIds: number[] }>>({});
  const [loadingEvidenceIds, setLoadingEvidenceIds] = useState<Set<number>>(new Set());
  const [linkingEvidenceId, setLinkingEvidenceId] = useState<number | null>(null);

  const result = (data as any)?.result;
  const rawRootCauses: any[] = (data as any)?.rootCauses ?? [];
  const rootCauses = [...rawRootCauses].sort((a, b) => {
    const ao = typeof a.sortOrder === "number" ? a.sortOrder : 999;
    const bo = typeof b.sortOrder === "number" ? b.sortOrder : 999;
    return ao - bo;
  });

  const toggleExpand = (id: number) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const loadEvidence = async (rcId: number) => {
    if (evidenceData[rcId]) {
      setEvidencePanelIds(prev => {
        const next = new Set(prev);
        next.has(rcId) ? next.delete(rcId) : next.add(rcId);
        return next;
      });
      return;
    }
    setLoadingEvidenceIds(prev => new Set([...prev, rcId]));
    try {
      const r = await apiFetch<any>(`/analysis/${engId}/root-causes/${rcId}/evidence`, token);
      setEvidenceData(prev => ({ ...prev, [rcId]: r }));
      setEvidencePanelIds(prev => new Set([...prev, rcId]));
    } catch {}
    setLoadingEvidenceIds(prev => { const s = new Set(prev); s.delete(rcId); return s; });
  };

  const toggleEvidenceLink = async (rcId: number, sourceId: number) => {
    const current = evidenceData[rcId];
    if (!current) return;
    setLinkingEvidenceId(sourceId);
    const isLinked = current.linkedIds.includes(sourceId);
    const newIds = isLinked
      ? current.linkedIds.filter(id => id !== sourceId)
      : [...current.linkedIds, sourceId];
    try {
      await apiFetch(`/analysis/${engId}/root-causes/${rcId}/evidence/link`, token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ linkedEvidenceIds: newIds }),
      });
      const r = await apiFetch<any>(`/analysis/${engId}/root-causes/${rcId}/evidence`, token);
      setEvidenceData(prev => ({ ...prev, [rcId]: r }));
    } catch {}
    setLinkingEvidenceId(null);
  };

  const runAnalysis = async () => {
    setRunning(true);
    try {
      await apiFetch(`/analysis/${engId}/run`, token, { method: "POST" });
      toast({ title: "Analysis complete" });
      await refetch();
    } catch (err: any) {
      if (err.message === "insufficient_data") {
        toast({
          title: "Not enough data to analyse",
          description: "Please add at least one process step, upload a transcript, or enter client context before running the analysis.",
          variant: "destructive",
          duration: 8000,
        });
      } else {
        toast({ title: "Analysis failed", description: err.message, variant: "destructive" });
      }
    } finally { setRunning(false); }
  };

  const advancePhase = async (override = false) => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, {
        method: "POST",
        body: override ? JSON.stringify({ override: true }) : undefined,
      });
      setGateBlocked(null);
      setLocation(`/console/engagement/${engId}/design`);
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 422 && err.data?.blocked) {
        setGateBlocked({ reasons: err.data.reasons ?? [], actions: err.data.actions ?? [] });
      } else {
        toast({ title: "Failed", description: err.message, variant: "destructive" });
      }
    } finally { setAdvancing(false); setOverriding(false); }
  };

  const overrideGate = async () => {
    setOverriding(true);
    await advancePhase(true);
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 3: Diagnose" phaseKey="analysis">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const categoryColors: Record<string, string> = {
    process:    "bg-blue-100 text-blue-800 dark:text-blue-300",
    technology: "bg-purple-100 text-purple-800 dark:text-purple-300",
    people:     "bg-green-100 text-green-800 dark:text-green-300",
    governance: "bg-amber-100 text-amber-800 dark:text-amber-300",
  };

  const getConfidenceLevel = (rc: any, index: number): "high" | "medium" | "low" => {
    if (rc.confidenceScore !== undefined && rc.confidenceScore !== null) {
      if (rc.confidenceScore >= 0.75) return "high";
      if (rc.confidenceScore >= 0.4) return "medium";
      return "low";
    }
    return index === 0 ? "high" : index <= 2 ? "medium" : "low";
  };

  const confStyle = (level: "high" | "medium" | "low") => ({
    high:   { icon: CheckCircle2, color: "text-green-600", bg: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30" },
    medium: { icon: HelpCircle,   color: "text-amber-600", bg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" },
    low:    { icon: AlertTriangle, color: "text-red-500",  bg: "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30" },
  }[level]);

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 3: Diagnose" phaseKey="analysis">
      <div className="space-y-4">
        <StalenessAlert engagementId={engId} phase="analysis" onRerun={runAnalysis} rerunLabel="Re-run diagnostic analysis" />
        <SmartNextStep
          phaseKey="analysis"
          steps={[
            {
              id: "run-analysis",
              condition: !result,
              emoji: "🔍",
              priority: "urgent",
              title: "Run the diagnostic analysis",
              description: "This phase analyses your captured process steps and discovery data to identify root causes of inefficiency. Make sure you have at least 5 process steps recorded in Phase 2 before running.",
              tip: "The more steps and evidence you have captured, the higher the confidence in the findings.",
              actionLabel: "Run Analysis",
              onAction: runAnalysis,
            },
            {
              id: "review-results",
              condition: !!result && rootCauses.length === 0,
              emoji: "🧐",
              title: "Analysis complete — review your findings",
              description: "Your process has been analysed. Review the findings below, check the confidence levels, and advance to Design when you're satisfied.",
            },
            {
              id: "all-done",
              condition: !!result && rootCauses.length > 0,
              emoji: "✅",
              title: "Analysis complete",
              description: `Found ${rootCauses.length} root cause${rootCauses.length === 1 ? "" : "s"}. Review each one, note any marked as 'Needs validation', and advance to Design when ready.`,
            },
          ]}
        />

        <div className="flex items-center justify-between">
          <p className="text-muted-foreground text-sm">Evidence-backed analysis of captured process data</p>
          <Button onClick={runAnalysis} disabled={running}>
            <Play className={cn("h-4 w-4 mr-2", running && "animate-pulse")} />
            {running ? "Analysing…" : result ? "Re-run Analysis" : "Run Analysis"}
          </Button>
        </div>

        {running && (
          <Card>
            <CardContent className="pt-6 text-center py-12">
              <div className="animate-spin h-8 w-8 rounded-full border-4 border-primary border-t-transparent mx-auto mb-4" />
              <p className="font-medium">Running diagnostic analysis…</p>
              <p className="text-sm text-muted-foreground">Reviewing process steps, evidence, discovery data, and market research</p>
            </CardContent>
          </Card>
        )}

        {!result && !running && (
          <div className="text-center py-16 border-2 border-dashed rounded-lg text-muted-foreground">
            <TrendingDown className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p className="font-medium">No analysis run yet</p>
            <p className="text-sm">Run the diagnostic analysis to identify process inefficiencies and root causes</p>
          </div>
        )}

        {result && !running && (
          <div className="space-y-4">
            <AiDraftBanner />

            {result.dataQualityWarning && (
              <div className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg text-sm text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span>{result.dataQualityWarning}</span>
              </div>
            )}

            {/* Decision Summary */}
            {rootCauses.length > 0 && (() => {
              const topThree = rootCauses.slice(0, 3);
              return (
                <Card className="border-primary/30 bg-primary/5">
                  <CardHeader className="pb-2 pt-4 px-4">
                    <div className="flex items-center gap-2">
                      <Target className="h-4 w-4 text-primary" />
                      <CardTitle className="text-base text-primary">Decision Summary</CardTitle>
                    </div>
                    <CardDescription>Top findings by confidence — ready for client discussion and sign-off</CardDescription>
                  </CardHeader>
                  <CardContent className="px-4 pb-4 space-y-2.5">
                    {topThree.map((rc: any, i: number) => {
                      const level = getConfidenceLevel(rc, i);
                      return (
                        <div key={rc.id} className="flex items-start gap-3 bg-white dark:bg-card border border-primary/15 rounded-lg p-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-white text-xs font-bold mt-0.5">
                            {i + 1}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold">{rc.title}</p>
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{rc.description}</p>
                            <div className="flex items-center gap-2 mt-1.5">
                              {rc.category && (
                                <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", categoryColors[rc.category] ?? "bg-gray-100 text-gray-800")}>
                                  {rc.category}
                                </span>
                              )}
                              <ConfidencePill level={level} />
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 text-primary/40 shrink-0 mt-0.5" />
                        </div>
                      );
                    })}
                    {result.keyObservations && (
                      <div className="pt-1.5 text-xs text-muted-foreground border-t">
                        <span className="font-medium text-foreground">What to address first: </span>
                        {result.keyObservations.split(/\.\s+/)[0]}.
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })()}

            {/* Overall Assessment */}
            {(() => {
              const score = result.inefficiencyScore;
              const hasScore = score !== null && score !== undefined;
              const scoreColor = !hasScore ? "text-muted-foreground" : score >= 70 ? "text-red-600 dark:text-red-400" : score >= 40 ? "text-amber-600 dark:text-amber-400" : "text-green-600 dark:text-green-400";
              const borderColor = !hasScore ? "" : score >= 70 ? "border-red-200 dark:border-red-500/30" : score >= 40 ? "border-amber-200 dark:border-amber-500/30" : "border-green-200 dark:border-green-500/30";
              const scoreLabel = !hasScore ? "" : score >= 70 ? "High inefficiency" : score >= 40 ? "Moderate inefficiency" : "Low inefficiency";
              const barColor = !hasScore ? "" : score >= 70 ? "[&>div]:bg-red-500" : score >= 40 ? "[&>div]:bg-amber-500" : "[&>div]:bg-green-500";
              return (
                <Card className={cn("border-2", borderColor)}>
                  <CardContent className="pt-5">
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div>
                        <p className="font-semibold text-base">Overall Assessment</p>
                        <p className="text-xs text-muted-foreground mt-0.5">Process health indicator · 0 = efficient · 100 = highly inefficient</p>
                      </div>
                      <div className="text-right shrink-0">
                        {hasScore ? (
                          <>
                            <div className="flex items-baseline gap-1 justify-end">
                              <span className={cn("text-5xl font-black tabular-nums", scoreColor)}>{score}</span>
                              <span className="text-lg text-muted-foreground font-medium">/ 100</span>
                            </div>
                            <p className={cn("text-xs font-semibold mt-0.5", scoreColor)}>{scoreLabel}</p>
                          </>
                        ) : (
                          <span className="text-muted-foreground text-sm">Not scored</span>
                        )}
                      </div>
                    </div>
                    {hasScore && <Progress value={score} className={cn("h-3 mb-4 rounded-full", barColor)} />}
                    <EvidenceBasisBanner result={result} />
                    {result.inefficiencyExplanation && (
                      <div className="mt-4 rounded-lg border bg-muted/30 p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">What this score means for you</p>
                        <p className="text-sm text-muted-foreground leading-relaxed">{result.inefficiencyExplanation}</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })()}

            {/* Computed metrics */}
            {(result.totalCycleTimeMinutes || result.valueAddRatio !== null) && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: "Cycle Time", value: result.totalCycleTimeMinutes ? `${result.totalCycleTimeMinutes}m` : null, note: "Estimated total" },
                  { label: "Value-Add", value: result.valueAddRatio !== null && result.valueAddRatio !== undefined ? `${Math.round(result.valueAddRatio * 100)}%` : null, note: "Steps adding value" },
                  { label: "Bottlenecks", value: result.bottleneckCount !== null ? result.bottleneckCount : null, note: "Steps causing delay" },
                  { label: "Rework Loops", value: result.reworkCount !== null ? result.reworkCount : null, note: "Steps with rework" },
                ].filter(m => m.value !== null && m.value !== undefined).map(m => (
                  <Card key={m.label}>
                    <CardContent className="pt-3 pb-3 text-center">
                      <p className="text-2xl font-bold">{m.value}</p>
                      <p className="text-xs font-medium text-foreground">{m.label}</p>
                      <p className="text-[10px] text-muted-foreground">{m.note}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Key observations */}
            {result.keyObservations && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Key Observations</CardTitle>
                  <CardDescription>What the analysis found — review critically before accepting</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm whitespace-pre-line leading-relaxed">{result.keyObservations}</p>
                </CardContent>
              </Card>
            )}

            {/* Automation opportunities */}
            {result.automationOpportunities && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Zap className="h-4 w-4 text-purple-500" /> Automation Opportunities
                  </CardTitle>
                  <CardDescription>Steps or activities that may be suitable for automation — validate with the team before committing</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm whitespace-pre-line leading-relaxed">{result.automationOpportunities}</p>
                </CardContent>
              </Card>
            )}

            {/* Business case */}
            {result.businessCaseEstimate && (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <Target className="h-4 w-4 text-primary" />
                    <CardTitle className="text-base">Business Case Estimate</CardTitle>
                  </div>
                  <CardDescription>Indicative — based on your process data, sector benchmarks, and typical improvement rates from comparable engagements. These represent potential value over 12 months once improvements are fully embedded — treat them as a direction of travel, not a guarantee.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-lg border bg-muted/30 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">How to read these figures</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">Your consultant will refine them as the Design and Plan phases progress — treat them as a direction of travel, not a guarantee.</p>
                  </div>
                  <p className="text-sm whitespace-pre-line leading-relaxed">{result.businessCaseEstimate}</p>
                </CardContent>
              </Card>
            )}

            {/* Benchmark comparison */}
            {result.benchmarkComparison && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Benchmark Comparison</CardTitle>
                  <CardDescription>Sector benchmarks are AI-generated approximations — not verified data</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm whitespace-pre-line leading-relaxed">{result.benchmarkComparison}</p>
                </CardContent>
              </Card>
            )}

            {/* Root causes */}
            {rootCauses.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-muted-foreground" />
                    <CardTitle className="text-base">Root Causes ({rootCauses.length})</CardTitle>
                  </div>
                  <CardDescription>Ranked by evidence strength — confidence level shown on each finding</CardDescription>
                </CardHeader>
                <CardContent>
                  {/* Legend */}
                  <div className="flex gap-2 mb-4 flex-wrap">
                    <div className="flex items-center gap-1.5 text-xs text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 px-2.5 py-1 rounded-full">
                      <CheckCircle2 className="h-3 w-3" /><span>Proven — well-evidenced</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-2.5 py-1 rounded-full">
                      <HelpCircle className="h-3 w-3" /><span>Likely — partially evidenced</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-red-600 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-2.5 py-1 rounded-full">
                      <AlertTriangle className="h-3 w-3" /><span>Hypothesis — validate before acting</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {rootCauses.map((rc: any, i: number) => {
                      const level = getConfidenceLevel(rc, i);
                      const style = confStyle(level);
                      const ConfIcon = style.icon;
                      const isExpanded = expandedIds.has(rc.id);

                      return (
                        <div key={rc.id} className={cn("border rounded-lg overflow-hidden", style.bg)}>
                          <button
                            className="w-full flex items-start gap-3 p-3 text-left"
                            onClick={() => toggleExpand(rc.id)}
                          >
                            <ConfIcon className={cn("h-4 w-4 shrink-0 mt-0.5", style.color)} />
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <SeverityBadge severity={rc.severity} />
                                <span className="text-sm font-medium">{i + 1}. {rc.title}</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                {rc.category && (
                                  <span className={cn("text-xs px-1.5 py-0.5 rounded-full capitalize", categoryColors[rc.category] ?? "bg-gray-100 text-gray-800")}>
                                    {rc.category}
                                  </span>
                                )}
                                {rc.impactedKpi && (
                                  <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600 px-2 py-0.5 rounded-full">
                                    <TrendingDown className="h-3 w-3" /> {rc.impactedKpi}
                                  </span>
                                )}
                                {rc.confidenceLevel
                                  ? <EvidenceLevelPill confidenceLevel={rc.confidenceLevel} />
                                  : <ConfidencePill level={level} />
                                }
                              </div>
                            </div>
                            <div className="shrink-0 mt-0.5">
                              {isExpanded ? <EyeOff className="h-3.5 w-3.5 text-muted-foreground" /> : <Eye className="h-3.5 w-3.5 text-muted-foreground" />}
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="px-4 pb-4 pt-2 border-t border-current/10 space-y-3">

                              {/* Observable symptom banner */}
                              {rc.symptomDescription && (
                                <div className="flex items-start gap-2.5 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg">
                                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                  <div>
                                    <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400 mb-0.5">Observable Symptom</p>
                                    <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">{rc.symptomDescription}</p>
                                  </div>
                                </div>
                              )}

                              {/* Root cause category + impacted KPI */}
                              <div className="flex flex-wrap gap-1.5 items-center">
                                <RootCauseCategoryBadge category={rc.rootCauseCategory} />
                                {rc.impactedKpi && (
                                  <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600 px-2 py-0.5 rounded-full">
                                    <TrendingDown className="h-3 w-3" /> {rc.impactedKpi}
                                  </span>
                                )}
                                {rc.linkedStepNames && (
                                  rc.linkedStepNames.split(",").map((s: string) => s.trim()).filter(Boolean).map((s: string, si: number) => (
                                    <span key={si} className="inline-flex items-center gap-1 text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-600">
                                      <LayoutList className="h-2.5 w-2.5 opacity-60" />{s}
                                    </span>
                                  ))
                                )}
                              </div>

                              {/* Description */}
                              <p className="text-sm text-muted-foreground leading-relaxed">{rc.description}</p>

                              {/* Opportunity size */}
                              {rc.opportunitySize && (
                                <div className="flex items-start gap-2.5 p-3 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-lg">
                                  <TrendingDown className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                  <div>
                                    <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 mb-0.5">Opportunity</p>
                                    <p className="text-xs text-blue-700 dark:text-blue-400 leading-relaxed">{rc.opportunitySize}</p>
                                  </div>
                                </div>
                              )}

                              {/* Expected KPI effect */}
                              {rc.expectedKpiEffect && (
                                <div className="flex items-start gap-2.5 p-3 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-lg">
                                  <TrendingDown className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 rotate-180" />
                                  <div>
                                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 mb-0.5">Expected KPI Effect if Resolved</p>
                                    <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">{rc.expectedKpiEffect}</p>
                                  </div>
                                </div>
                              )}

                              {/* Canonical step keys from AI */}
                              {Array.isArray(rc.linkedCanonicalStepKeys) && rc.linkedCanonicalStepKeys.length > 0 && (
                                <div>
                                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1.5">Implicated Process Steps</p>
                                  <div className="flex flex-wrap gap-1">
                                    {(rc.linkedCanonicalStepKeys as string[]).map((s, si) => (
                                      <span key={si} className="inline-flex items-center gap-1 text-xs bg-violet-50 dark:bg-violet-500/10 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30 px-2 py-0.5 rounded-full">
                                        <LayoutList className="h-2.5 w-2.5 opacity-60" />{s}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* 5 Whys — visual chain */}
                              {rc.whyChain && (
                                <div className="bg-white dark:bg-card/60 rounded-md p-3 border border-slate-200 dark:border-slate-700">
                                  <p className="text-xs font-semibold text-muted-foreground mb-2.5 flex items-center gap-1.5">
                                    <GitMerge className="h-3.5 w-3.5" />5 Whys Chain
                                  </p>
                                  <WhyChainRenderer whyChain={rc.whyChain} />
                                </div>
                              )}

                              {/* Evidence Drilldown */}
                              <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                                <button
                                  className="w-full flex items-center justify-between px-3 py-2.5 bg-slate-50 dark:bg-muted/30 text-left hover:bg-slate-100 dark:hover:bg-muted/50 transition-colors"
                                  onClick={() => loadEvidence(rc.id)}
                                >
                                  <div className="flex items-center gap-2">
                                    <Link2 className="h-3.5 w-3.5 text-slate-500" />
                                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Evidence Sources</span>
                                    {evidenceData[rc.id]?.linkedIds?.length ? (
                                      <span className="text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded-full font-medium">
                                        {evidenceData[rc.id].linkedIds.length} linked
                                      </span>
                                    ) : null}
                                  </div>
                                  {loadingEvidenceIds.has(rc.id) ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                                  ) : evidencePanelIds.has(rc.id) ? (
                                    <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                                  )}
                                </button>

                                {evidencePanelIds.has(rc.id) && evidenceData[rc.id] && (
                                  <div className="p-3 space-y-3">
                                    {/* Linked sources */}
                                    {evidenceData[rc.id].linkedSources.length > 0 ? (
                                      <div>
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-green-700 dark:text-green-400 mb-1.5">Linked Evidence ({evidenceData[rc.id].linkedSources.length})</p>
                                        <div className="space-y-1.5">
                                          {evidenceData[rc.id].linkedSources.map((s: any) => (
                                            <div key={s.id} className="flex items-center justify-between gap-2 p-2 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 rounded-md">
                                              <div className="flex items-center gap-2 min-w-0">
                                                <FileText className="h-3.5 w-3.5 text-green-600 shrink-0" />
                                                <div className="min-w-0">
                                                  <p className="text-xs font-medium truncate">{s.sourceName || s.fileName}</p>
                                                  <p className="text-[10px] text-muted-foreground capitalize">{s.sourceType?.replace(/_/g, " ")}</p>
                                                </div>
                                              </div>
                                              <button
                                                onClick={() => toggleEvidenceLink(rc.id, s.id)}
                                                disabled={linkingEvidenceId === s.id}
                                                className="shrink-0 text-[10px] text-red-600 dark:text-red-400 hover:underline flex items-center gap-1"
                                              >
                                                {linkingEvidenceId === s.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Unlink className="h-3 w-3" />}
                                                Unlink
                                              </button>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    ) : (
                                      <p className="text-xs text-muted-foreground">No evidence sources linked yet. Link sources below to build the evidence trail for this root cause.</p>
                                    )}

                                    {/* Available sources to link */}
                                    {evidenceData[rc.id].availableSources.length > 0 && (
                                      <div>
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1.5">Available Sources — click to link</p>
                                        <div className="space-y-1.5">
                                          {evidenceData[rc.id].availableSources.map((s: any) => (
                                            <div key={s.id} className="flex items-center justify-between gap-2 p-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-md">
                                              <div className="flex items-center gap-2 min-w-0">
                                                <Database className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                                <div className="min-w-0">
                                                  <p className="text-xs font-medium truncate">{s.sourceName || s.fileName}</p>
                                                  <p className="text-[10px] text-muted-foreground capitalize">{s.sourceType?.replace(/_/g, " ")}</p>
                                                </div>
                                              </div>
                                              <button
                                                onClick={() => toggleEvidenceLink(rc.id, s.id)}
                                                disabled={linkingEvidenceId === s.id}
                                                className="shrink-0 text-[10px] text-primary hover:underline flex items-center gap-1"
                                              >
                                                {linkingEvidenceId === s.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Link2 className="h-3 w-3" />}
                                                Link
                                              </button>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    {evidenceData[rc.id].availableSources.length === 0 && evidenceData[rc.id].linkedSources.length === 0 && (
                                      <p className="text-xs text-muted-foreground text-center py-2">No evidence sources uploaded yet. Add sources in the Capture phase.</p>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Known vs Unknown */}
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                <div className="bg-green-50 dark:bg-green-500/10 border border-green-100 dark:border-green-500/20 rounded-md p-2.5">
                                  <div className="flex items-center gap-1.5 mb-1.5">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                                    <p className="text-xs font-semibold text-green-800 dark:text-green-300">What we know</p>
                                  </div>
                                  <p className="text-xs text-green-700 dark:text-green-400">
                                    {level === "high"
                                      ? "This finding is supported by multiple captured process steps and discovery data."
                                      : level === "medium"
                                      ? "This finding is supported by some evidence from the captured process steps."
                                      : "This finding is based on patterns observed in the process, but requires additional validation."}
                                  </p>
                                </div>
                                <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 rounded-md p-2.5">
                                  <div className="flex items-center gap-1.5 mb-1.5">
                                    <HelpCircle className="h-3.5 w-3.5 text-amber-600" />
                                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">What's uncertain</p>
                                  </div>
                                  <p className="text-xs text-amber-700 dark:text-amber-400">
                                    {level === "high"
                                      ? "Frequency and full business impact require validation with the team before committing."
                                      : level === "medium"
                                      ? "Root cause link needs further investigation. Verify with process owners before proceeding."
                                      : "This is an AI inference based on limited evidence. Validate with stakeholders before accepting."}
                                  </p>
                                </div>
                              </div>

                              {level === "low" && (
                                <div className="flex items-start gap-2 p-2.5 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-md text-xs text-red-700 dark:text-red-400">
                                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                  <span><strong>Action required:</strong> This finding needs validation with process owners before it can be used to justify recommendations. Do not advance to Design until this is confirmed or ruled out.</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        <div className="flex justify-end pt-4 border-t">
          <Button onClick={() => advancePhase()} disabled={advancing || (engagement as any)?.currentPhase > 3}>
            {(engagement as any)?.currentPhase > 3 ? "Already Advanced" : advancing ? "Advancing…" : "Complete Diagnose → Design"}
            {!advancing && (engagement as any)?.currentPhase === 3 && <ChevronRight className="h-4 w-4 ml-2" />}
          </Button>
        </div>
      </div>

      {/* Phase Gate Blocker Dialog */}
      <Dialog open={!!gateBlocked} onOpenChange={open => { if (!open) setGateBlocked(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
              Phase Gate — Requirements Not Met
            </DialogTitle>
            <DialogDescription>
              The following criteria must be met before advancing to the Design phase. You may override as the consultant.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {gateBlocked?.reasons.length ? (
              <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-500/5 p-3 space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-red-700 dark:text-red-400">Blockers</p>
                {gateBlocked.reasons.map((r, i) => (
                  <div key={i} className="flex items-start gap-2 text-sm text-red-800 dark:text-red-300">
                    <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <span>{r}</span>
                  </div>
                ))}
              </div>
            ) : null}
            {gateBlocked?.actions.length ? (
              <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">Recommended Actions</p>
                {gateBlocked.actions.map((a, i) => (
                  <div key={i} className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
                    <ChevronRight className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <span>{a}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setGateBlocked(null)}>Go Back</Button>
            <Button variant="destructive" onClick={overrideGate} disabled={overriding || advancing}>
              {overriding ? "Overriding…" : "Override Gate & Advance"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </EngagementLayout>
  );
}
