import { useState, useEffect } from "react";
import { useGeneration } from "@/context/generation";
import { useGetPlan, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { PhaseClientVisibilityPanel } from "@/components/PhaseClientVisibilityPanel";
import { SmartNextStep } from "@/components/SmartNextStep";
import { StalenessAlert } from "@/components/StalenessAlert";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";
import { AnnotationButton } from "@/components/AnnotationButton";
import { Layers, EyeOff, Loader2, LayoutList, BarChart3, ArrowDown, SortAsc, RotateCcw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Play, ChevronRight, Map, ShieldAlert, Sliders, Wand2, AlertTriangle,
  CheckCircle2, Zap, Clock, User, GitBranch, ChevronDown, Plus, MessageSquare,
  XCircle, Users, Pencil, Trash2
} from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { ConsultantAssistPanel } from "@/components/ConsultantAssistPanel";

// ── 4A helpers ────────────────────────────────────────────────────────────
function parseTimelineWeeks(timeline: string): { start: number; end: number } {
  if (!timeline) return { start: 1, end: 4 };
  const t = timeline.toLowerCase().trim();
  const weekRange = t.match(/weeks?\s*(\d+)\s*[-–]\s*(\d+)/);
  if (weekRange) return { start: parseInt(weekRange[1]), end: parseInt(weekRange[2]) };
  const week = t.match(/weeks?\s*(\d+)/);
  if (week) { const w = parseInt(week[1]); return { start: w, end: w + 1 }; }
  const monthRange = t.match(/months?\s*(\d+)\s*[-–]\s*(\d+)/);
  if (monthRange) return { start: (parseInt(monthRange[1]) - 1) * 4 + 1, end: parseInt(monthRange[2]) * 4 };
  const month = t.match(/months?\s*(\d+)/);
  if (month) { const m = parseInt(month[1]); return { start: (m - 1) * 4 + 1, end: m * 4 }; }
  if (t.includes("immediate") || t.includes("now")) return { start: 1, end: 2 };
  if (t.includes("quarter")) return { start: 1, end: 12 };
  return { start: 1, end: 4 };
}

// ── 4B helpers ────────────────────────────────────────────────────────────
function topoSortRoadmap(items: any[]): any[] {
  const noDep = items.filter(i => !i.dependencies?.trim());
  const hasDep = items.filter(i => !!i.dependencies?.trim());
  return [...noDep, ...hasDep];
}

// ── 4C helpers ────────────────────────────────────────────────────────────
function riskToNum(val: any): number {
  if (typeof val === "number" && val >= 1 && val <= 5) return val;
  if (typeof val === "string") {
    const v = val.toLowerCase();
    if (v.includes("very high") || v.includes("critical")) return 5;
    if (v.includes("high")) return 4;
    if (v.includes("medium") || v.includes("moderate")) return 3;
    if (v.includes("low") && v.includes("very")) return 1;
    if (v.includes("low")) return 2;
  }
  return 3;
}

const HEATMAP_CELL_COLOR = (l: number, i: number): string => {
  const score = l * i;
  if (score >= 16) return "bg-red-500/80 dark:bg-red-600/70";
  if (score >= 9)  return "bg-orange-400/70 dark:bg-orange-500/60";
  if (score >= 4)  return "bg-amber-300/70 dark:bg-amber-400/60";
  return "bg-emerald-200/70 dark:bg-emerald-500/40";
};

interface Props { params: { engId: string } }

const PHASE_LABELS: Record<string, string> = {
  quick_wins:  "Quick Wins (0–30 days)",
  medium_term: "Medium Term (1–3 months)",
  long_term:   "Long Term (3–6 months)",
};

const PHASE_DESCRIPTIONS: Record<string, string> = {
  quick_wins:  "Low-effort, high-impact items that can be started immediately",
  medium_term: "Structural changes requiring planning and resource allocation",
  long_term:   "Strategic improvements with significant lead time",
};

const IMPACT_COLORS: Record<string, string> = {
  high:   "border-l-red-400",
  medium: "border-l-amber-400",
  low:    "border-l-green-400",
};

export default function PlanPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetPlan(engId);
  const { data: engagement } = useGetEngagement(engId);
  const { start: genStart, finish: genFinish, isActive: genActive, subscribe: genSubscribe } = useGeneration();
  const roadmapKey = `console:${engId}:plan:roadmap`;
  const risksKey = `console:${engId}:plan:risks`;
  const generating = genActive(roadmapKey);
  const generatingRisks = genActive(risksKey);
  const [advancing, setAdvancing] = useState(false);
  const [gateError, setGateError] = useState<{ reasons: string[]; actions: string[] } | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [clientPreference, setClientPreference] = useState<ApproachType | null>(null);
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);

  useEffect(() => {
    apiFetch<any>(`/design/${engId}/selected-approach`, token)
      .then(r => {
        if (r?.selectedApproach) setSelectedApproach(r.selectedApproach as ApproachType);
        if (r?.clientApproachPreference) setClientPreference(r.clientApproachPreference as ApproachType);
        if (r?.planGeneratedWithApproach) setGeneratedWithApproach(r.planGeneratedWithApproach as ApproachType);
      })
      .catch(() => {});
  }, [engId, token]);

  useEffect(() => {
    const unsubs: Array<() => void> = [];
    if (genActive(roadmapKey)) unsubs.push(genSubscribe(roadmapKey, refetch));
    if (genActive(risksKey)) unsubs.push(genSubscribe(risksKey, refetch));
    return () => unsubs.forEach(u => u());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

  // 4A/4B view modes
  const [roadmapView, setRoadmapView] = useState<"list" | "timeline">("list");
  const [depSort, setDepSort] = useState(false);
  const [timelineClickItem, setTimelineClickItem] = useState<any>(null);

  // Risk dialog
  const [showRiskDialog, setShowRiskDialog] = useState(false);
  const [riskForm, setRiskForm] = useState({ title: "", description: "", likelihood: "3", impact: "3" });
  const [savingRisk, setSavingRisk] = useState(false);

  // Decision dialog
  const [showDecisionDialog, setShowDecisionDialog] = useState(false);
  const [decisionForm, setDecisionForm] = useState({ decision: "", rationale: "", decisionMaker: "" });
  const [savingDecision, setSavingDecision] = useState(false);

  // Roadmap CRUD
  const BLANK_ROADMAP = { description: "", phase: "medium_term", owner: "", timeline: "", impactLevel: "medium", effortLevel: "medium", dependencies: "" };
  const [showAddRoadmapDialog, setShowAddRoadmapDialog] = useState(false);
  const [addRoadmapForm, setAddRoadmapForm] = useState({ ...BLANK_ROADMAP });
  const [savingAddRoadmap, setSavingAddRoadmap] = useState(false);
  const [editRoadmapItem, setEditRoadmapItem] = useState<any>(null);
  const [editRoadmapForm, setEditRoadmapForm] = useState({ ...BLANK_ROADMAP });
  const [savingEditRoadmap, setSavingEditRoadmap] = useState(false);
  const [deletingRoadmapId, setDeletingRoadmapId] = useState<number | null>(null);

  const roadmap = (data as any)?.roadmap ?? [];
  const risks = (data as any)?.risks ?? [];
  const decisions = (data as any)?.decisions ?? [];

  const generateRoadmap = async () => {
    genStart(roadmapKey, "plan", "Roadmap");
    try {
      const result = await apiFetch(`/plan/${engId}/roadmap/generate`, token, { method: "POST" });
      const preserved = result?.preservedManualCount ?? 0;
      if (preserved > 0) {
        toast({ title: "Roadmap regenerated", description: `${preserved} manually-added task${preserved === 1 ? "" : "s"} were kept and not overwritten.` });
      } else {
        toast({ title: "Roadmap generated" });
      }
      setGeneratedWithApproach(selectedApproach);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { genFinish(roadmapKey); }
  };

  const generateRisks = async () => {
    genStart(risksKey, "plan", "Risk Register");
    try {
      await apiFetch(`/plan/${engId}/risks/generate`, token, { method: "POST" });
      toast({ title: "Risk register generated" });
      setGeneratedWithApproach(selectedApproach);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { genFinish(risksKey); }
  };

  const saveRisk = async () => {
    if (!riskForm.title.trim() || !riskForm.description.trim()) return;
    setSavingRisk(true);
    try {
      await apiFetch(`/plan/${engId}/risks`, token, {
        method: "POST",
        body: JSON.stringify({
          title: riskForm.title,
          description: riskForm.description,
          likelihood: parseInt(riskForm.likelihood),
          impact: parseInt(riskForm.impact),
        }),
      });
      setShowRiskDialog(false);
      setRiskForm({ title: "", description: "", likelihood: "3", impact: "3" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingRisk(false); }
  };

  const saveDecision = async () => {
    if (!decisionForm.decision.trim()) return;
    setSavingDecision(true);
    try {
      await apiFetch(`/plan/${engId}/decisions`, token, {
        method: "POST",
        body: JSON.stringify(decisionForm),
      });
      setShowDecisionDialog(false);
      setDecisionForm({ decision: "", rationale: "", decisionMaker: "" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingDecision(false); }
  };

  const advancePhase = async (override = false) => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, {
        method: "POST",
        body: JSON.stringify({ override }),
      });
      setGateError(null);
      setLocation(`/console/engagement/${engId}/enable`);
    } catch (err: any) {
      if (err?.status === 422 && err?.data?.blocked) {
        setGateError({ reasons: err.data.reasons ?? [], actions: err.data.actions ?? [] });
      } else {
        toast({ title: "Failed", description: err.message, variant: "destructive" });
      }
    } finally { setAdvancing(false); }
  };

  const addRoadmapItem = async () => {
    if (!addRoadmapForm.description.trim()) return;
    setSavingAddRoadmap(true);
    try {
      await apiFetch(`/plan/${engId}/roadmap`, token, { method: "POST", body: JSON.stringify(addRoadmapForm) });
      setShowAddRoadmapDialog(false);
      setAddRoadmapForm({ ...BLANK_ROADMAP });
      await refetch();
      toast({ title: "Roadmap item added" });
    } catch (err: any) {
      toast({ title: "Failed to add item", description: err.message, variant: "destructive" });
    } finally { setSavingAddRoadmap(false); }
  };

  const saveEditRoadmap = async () => {
    if (!editRoadmapItem || !editRoadmapForm.description.trim()) return;
    setSavingEditRoadmap(true);
    try {
      await apiFetch(`/plan/${engId}/roadmap/${editRoadmapItem.id}`, token, { method: "PATCH", body: JSON.stringify(editRoadmapForm) });
      setEditRoadmapItem(null);
      await refetch();
      toast({ title: "Roadmap item updated" });
    } catch (err: any) {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    } finally { setSavingEditRoadmap(false); }
  };

  const deleteRoadmapItem = async (id: number) => {
    setDeletingRoadmapId(id);
    try {
      await apiFetch(`/plan/${engId}/roadmap/${id}`, token, { method: "DELETE" });
      await refetch();
      toast({ title: "Roadmap item deleted" });
    } catch (err: any) {
      toast({ title: "Failed to delete", description: err.message, variant: "destructive" });
    } finally { setDeletingRoadmapId(null); }
  };

  const releaseToClient = async () => {
    setReleasing(true);
    try {
      await apiFetch(`/engagements/${engId}/release-phase-to-client`, token, { method: "POST" });
      toast({ title: "Phase released", description: "Plan is now visible to the client." });
      await refetch();
    } catch (err: any) {
      toast({ title: err.message || "Already released", variant: "destructive" });
    } finally { setReleasing(false); }
  };

  const revokeFromClient = async () => {
    setRevoking(true);
    try {
      await apiFetch(`/engagements/${engId}/revoke-phase-from-client`, token, { method: "POST" });
      toast({ title: "Phase pulled back", description: "Plan is no longer visible to the client." });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to pull back", description: err.message, variant: "destructive" });
    } finally { setRevoking(false); }
  };
  const [reverting, setReverting] = useState(false);
  const [confirmRevert, setConfirmRevert] = useState(false);
  const revertPhase = async () => {
    setReverting(true);
    try {
      await apiFetch(`/engagements/${engId}/revert-phase`, token, { method: "POST" });
      toast({ title: "Phase reverted", description: "Engagement moved back to Plan." });
      setConfirmRevert(false);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to revert", description: err.message, variant: "destructive" });
    } finally { setReverting(false); }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 5: Plan" phaseKey="plan">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const roadmapByPhase = ["quick_wins", "medium_term", "long_term"].map(phase => ({
    phase,
    label: PHASE_LABELS[phase],
    description: PHASE_DESCRIPTIONS[phase],
    items: roadmap.filter((r: any) => r.phase === phase),
  }));

  const quickWins = roadmap.filter((i: any) => i.phase === "quick_wins" || (i.impactLevel === "high" && i.effortLevel === "low"));

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 5: Plan" phaseKey="plan">
      <div className="space-y-4">
        <StalenessAlert engagementId={engId} phase="plan" />

        {/* Programme Approach — informs roadmap framing */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-0.5">Programme Approach</p>
          {generatedWithApproach && selectedApproach && generatedWithApproach !== selectedApproach && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <p>Plan content was generated using the <strong className="capitalize">{generatedWithApproach}</strong> approach, but <strong className="capitalize">{selectedApproach}</strong> is now selected. Regenerate the roadmap and risk register to align with the updated approach.</p>
            </div>
          )}
          <ProgrammeApproach phase="plan" selectedApproach={selectedApproach} onSelect={selectApproach} clientPreference={clientPreference} saving={savingApproach || generating || generatingRisks} />
        </div>
        <PhaseClientVisibilityPanel phase="plan" engId={engId} compact />

        {/* Release to Client — top-of-page shortcut */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="sm"
            onClick={releaseToClient}
            disabled={releasing || (engagement as any)?.clientVisiblePhase >= 5}
            className="gap-1.5"
          >
            <Users className="h-4 w-4" />
            {releasing ? "Releasing…" : (engagement as any)?.clientVisiblePhase >= 5 ? "Released to client" : "Release to Client"}
          </Button>
          {(engagement as any)?.clientVisiblePhase >= 5 && (
            <>
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />Client can see this phase
              </span>
              <Button variant="outline" size="sm" onClick={revokeFromClient} disabled={revoking} className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
                {revoking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <EyeOff className="h-3.5 w-3.5" />}
                Pull back
              </Button>
            </>
          )}
        </div>

        <SmartNextStep
          phaseKey="plan"
          steps={[
            {
              id: "no-roadmap",
              condition: roadmap.length === 0,
              emoji: "🗓️",
              priority: "urgent",
              title: "Generate your implementation roadmap",
              description: "The plan phase turns your recommendations into a timed action list. Click 'Generate Roadmap' and the AI will create a prioritised list of changes — split into quick wins (this month), medium term (1–3 months), and longer-term improvements.",
              tip: "Quick wins are things that can be done immediately with little cost. These are a great way to show early progress to your team.",
            },
            {
              id: "no-risks",
              condition: roadmap.length > 0 && risks.length === 0,
              emoji: "⚠️",
              title: "Identify your risks",
              description: `You have ${roadmap.length} roadmap item${roadmap.length === 1 ? "" : "s"}. Now switch to the Risks tab and generate your risk register — this lists the things that could get in the way of the plan, and what you'll do about each one.`,
            },
            {
              id: "all-done",
              condition: roadmap.length > 0 && risks.length > 0,
              emoji: "✅",
              title: "Plan is ready!",
              description: `You have a roadmap and ${risks.length} risk${risks.length === 1 ? "" : "s"} identified. Review everything, then advance to the Enable phase.`,
            },
          ]}
        />

        <Tabs defaultValue="roadmap">
          <TabsList>
            <TabsTrigger value="roadmap" className="gap-1.5"><Map className="h-4 w-4" />Roadmap</TabsTrigger>
            <TabsTrigger value="risks" className="gap-1.5">
              <ShieldAlert className="h-4 w-4" />Risks
              {risks.length > 0 && <span className="text-xs bg-primary/10 text-primary rounded-full px-1.5 ml-0.5">{risks.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="decisions" className="gap-1.5">
              <Sliders className="h-4 w-4" />Decisions
              {decisions.length > 0 && <span className="text-xs bg-primary/10 text-primary rounded-full px-1.5 ml-0.5">{decisions.length}</span>}
            </TabsTrigger>
          </TabsList>

          {/* ── ROADMAP ──────────────────────────────────────────────────────── */}
          <TabsContent value="roadmap" className="mt-4 space-y-4">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <p className="text-sm text-muted-foreground">Implementation roadmap phased by effort and impact</p>
              <div className="flex items-center gap-2 flex-wrap">
                {roadmap.length > 0 && (
                  <>
                    <div className="flex items-center rounded-lg border overflow-hidden">
                      <button
                        onClick={() => setRoadmapView("list")}
                        className={cn("px-2.5 py-1.5 text-xs flex items-center gap-1.5 transition-colors",
                          roadmapView === "list" ? "bg-primary text-primary-foreground" : "hover:bg-muted text-muted-foreground")}
                      >
                        <LayoutList className="h-3.5 w-3.5" />List
                      </button>
                      <button
                        onClick={() => setRoadmapView("timeline")}
                        className={cn("px-2.5 py-1.5 text-xs flex items-center gap-1.5 transition-colors",
                          roadmapView === "timeline" ? "bg-primary text-primary-foreground" : "hover:bg-muted text-muted-foreground")}
                      >
                        <BarChart3 className="h-3.5 w-3.5" />Timeline
                      </button>
                    </div>
                    {roadmapView === "list" && (
                      <button
                        onClick={() => setDepSort(v => !v)}
                        className={cn("flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border transition-colors",
                          depSort ? "bg-violet-50 dark:bg-violet-500/10 border-violet-300 dark:border-violet-500/40 text-violet-700 dark:text-violet-400" : "hover:bg-muted text-muted-foreground")}
                      >
                        <SortAsc className="h-3.5 w-3.5" />Dependency order
                      </button>
                    )}
                  </>
                )}
                <Button size="sm" variant="outline" onClick={() => { setAddRoadmapForm({ ...BLANK_ROADMAP }); setShowAddRoadmapDialog(true); }} className="gap-1.5">
                  <Plus className="h-4 w-4" />Add Item
                </Button>
                <Button size="sm" onClick={generateRoadmap} disabled={generating}>
                  <Play className={cn("h-4 w-4 mr-2", generating && "animate-pulse")} />
                  {generating ? "Generating…" : roadmap.length ? "Regenerate" : "Generate Roadmap"}
                </Button>
              </div>
            </div>

            {roadmap.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Map className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium mb-1">No roadmap generated yet</p>
                <p className="text-sm">Complete the Design phase first, then generate your roadmap</p>
              </div>
            ) : roadmapView === "timeline" ? (
              /* ── 4A: Timeline / Gantt view ─────────────────────────────── */
              (() => {
                const allWithTime = roadmap.map((item: any) => ({
                  ...item,
                  _weeks: parseTimelineWeeks(item.timeline ?? ""),
                }));
                const maxWeek = Math.max(...allWithTime.map((i: any) => i._weeks.end), 12);
                const phases: { phase: string; label: string; color: string; barColor: string; items: any[] }[] = [
                  { phase: "quick_wins",  label: "Quick Wins",  color: "text-emerald-700 dark:text-emerald-400", barColor: "bg-emerald-500 dark:bg-emerald-600", items: allWithTime.filter((i: any) => i.phase === "quick_wins") },
                  { phase: "medium_term", label: "Medium Term", color: "text-amber-700 dark:text-amber-400",   barColor: "bg-amber-400 dark:bg-amber-500",   items: allWithTime.filter((i: any) => i.phase === "medium_term") },
                  { phase: "long_term",   label: "Long Term",   color: "text-blue-700 dark:text-blue-400",     barColor: "bg-blue-500 dark:bg-blue-600",     items: allWithTime.filter((i: any) => i.phase === "long_term") },
                ];
                const weekLabels: number[] = [];
                for (let w = 1; w <= maxWeek; w += (maxWeek > 16 ? 4 : 2)) weekLabels.push(w);
                return (
                  <Card>
                    <CardHeader className="pb-2 pt-3 px-4">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <BarChart3 className="h-4 w-4 text-primary" />
                        Gantt Timeline
                      </CardTitle>
                      <CardDescription className="text-xs">Click any bar to see item details</CardDescription>
                    </CardHeader>
                    <CardContent className="px-4 pb-4 overflow-x-auto">
                      <div className="min-w-[520px]">
                        {/* Week axis header */}
                        <div className="flex mb-2 ml-40">
                          {weekLabels.map(w => (
                            <div key={w} className="flex-1 text-center text-xs text-muted-foreground border-l border-border/40 pb-1">
                              W{w}
                            </div>
                          ))}
                          <div className="flex-1" />
                        </div>
                        {/* Phase rows */}
                        <div className="space-y-4">
                          {phases.map(({ phase, label, color, barColor, items }) => (
                            <div key={phase}>
                              <p className={cn("text-xs font-semibold uppercase tracking-wider mb-2", color)}>{label}</p>
                              {items.length === 0 ? (
                                <p className="text-xs text-muted-foreground italic pl-1">No items</p>
                              ) : (
                                <div className="space-y-1.5">
                                  {items.map((item: any) => {
                                    const startPct = ((item._weeks.start - 1) / maxWeek) * 100;
                                    const widthPct = Math.max(((item._weeks.end - item._weeks.start + 1) / maxWeek) * 100, 4);
                                    return (
                                      <div key={item.id} className="flex items-center gap-2">
                                        <div className="w-40 shrink-0 text-xs text-foreground/80 truncate text-right pr-2">{item.description}</div>
                                        <div className="flex-1 relative h-7 bg-muted/30 rounded overflow-hidden border border-border/30">
                                          {/* Grid lines */}
                                          {weekLabels.map(w => (
                                            <div key={w} className="absolute top-0 bottom-0 border-l border-border/20" style={{ left: `${((w - 1) / maxWeek) * 100}%` }} />
                                          ))}
                                          <button
                                            onClick={() => setTimelineClickItem(item)}
                                            title={item.description}
                                            className={cn("absolute top-1 bottom-1 rounded text-white text-xs font-medium flex items-center px-2 overflow-hidden hover:opacity-90 transition-opacity", barColor)}
                                            style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                                          >
                                            <span className="truncate">{item.timeline ?? ""}</span>
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                        {/* Legend */}
                        <div className="flex items-center gap-4 mt-4 pt-3 border-t text-xs text-muted-foreground">
                          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-emerald-500 dark:bg-emerald-600" />Quick wins</span>
                          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-amber-400 dark:bg-amber-500" />Medium term</span>
                          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-blue-500 dark:bg-blue-600" />Long term</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })()
            ) : (
              /* ── List view (with optional 4B dep sort) ─────────────────── */
              <div className="space-y-6">
                {/* Quick Wins callout */}
                {quickWins.length > 0 && (
                  <div className="flex items-start gap-3 p-3.5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl">
                    <Zap className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                        {quickWins.length} Quick Win{quickWins.length !== 1 ? "s" : ""} available
                      </p>
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                        High impact, low effort — tackle these first to build early momentum before committing to longer-term structural changes.
                      </p>
                    </div>
                  </div>
                )}

                {/* Roadmap overview bar */}
                <div className="grid grid-cols-3 gap-2">
                  {roadmapByPhase.map(({ phase, label, items }) => (
                    <div key={phase} className={cn(
                      "border rounded-lg p-3 text-center",
                      phase === "quick_wins" ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30" :
                      phase === "medium_term" ? "bg-amber-50 dark:bg-amber-500/10 border-amber-100 dark:border-amber-500/20" :
                      "bg-slate-50 dark:bg-muted/30 border-slate-200 dark:border-slate-700"
                    )}>
                      <p className="text-xl font-bold">{items.length}</p>
                      <p className="text-xs font-medium text-muted-foreground line-clamp-1">{label}</p>
                    </div>
                  ))}
                </div>

                {depSort ? (
                  /* 4B — Dependency-sorted flat list */
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs text-violet-700 dark:text-violet-400 mb-1">
                      <SortAsc className="h-3.5 w-3.5" />Items without dependencies first, then dependent items
                    </div>
                    {topoSortRoadmap(roadmap).map((item: any, idx: number) => (
                      <div key={item.id} className={cn(
                        "flex items-start gap-3 pl-3 border-l-4 p-3 rounded-r-lg bg-muted/30",
                        item.dependencies ? "ml-6 border-violet-300 dark:border-violet-500/50" : IMPACT_COLORS[item.impactLevel] ?? "border-l-gray-300"
                      )}>
                        {item.dependencies && (
                          <ArrowDown className="h-3.5 w-3.5 text-violet-500 shrink-0 mt-0.5" />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs text-muted-foreground font-mono">#{idx + 1}</span>
                            <p className="text-sm font-medium">{item.description}</p>
                            <Badge variant="outline" className="text-xs capitalize">{PHASE_LABELS[item.phase]?.split(" ")[0] ?? item.phase}</Badge>
                          </div>
                          {item.dependencies && (
                            <p className="text-xs text-violet-600 dark:text-violet-400 mt-1 flex items-center gap-1">
                              <GitBranch className="h-3 w-3 shrink-0" />Depends on: {item.dependencies}
                            </p>
                          )}
                          <div className="flex items-center gap-2 mt-1.5 text-xs text-muted-foreground flex-wrap">
                            {item.owner && <span className="flex items-center gap-1"><User className="h-3 w-3" />{item.owner}</span>}
                            {item.timeline && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{item.timeline}</span>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  /* Standard phase-grouped list */
                  roadmapByPhase.map(({ phase, label, description, items }) => (
                    <div key={phase}>
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-semibold text-sm uppercase tracking-wider text-muted-foreground">{label}</h3>
                        <span className="bg-slate-100 dark:bg-muted/50 text-slate-600 text-xs font-medium px-2 py-0.5 rounded-full">{items.length}</span>
                        {phase === "quick_wins" && items.length > 0 && (
                          <span className="bg-emerald-100 text-emerald-700 dark:text-emerald-400 text-xs font-medium px-2 py-0.5 rounded-full flex items-center gap-1">
                            <Zap className="h-3 w-3" />Start now
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mb-3">{description}</p>
                      {items.length === 0 ? (
                        <p className="text-sm text-muted-foreground italic pl-2">No items in this phase</p>
                      ) : (
                        <div className="space-y-2">
                          {items.map((item: any) => (
                            <details key={item.id} className="group">
                              <summary className={cn(
                                "flex items-start gap-3 pl-3 border-l-4 p-3 rounded-r-lg bg-muted/30 cursor-pointer list-none",
                                IMPACT_COLORS[item.impactLevel] ?? "border-l-gray-300"
                              )}>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <p className="text-sm font-medium">{item.description}</p>
                                    {item.impactLevel === "high" && item.effortLevel === "low" && (
                                      <span className="bg-emerald-100 text-emerald-700 dark:text-emerald-400 text-xs font-medium px-1.5 py-0.5 rounded flex items-center gap-0.5">
                                        <Zap className="h-2.5 w-2.5" />Quick Win
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 mt-1.5 text-xs text-muted-foreground flex-wrap">
                                    {item.owner && <span className="flex items-center gap-1"><User className="h-3 w-3" />{item.owner}</span>}
                                    {item.timeline && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{item.timeline}</span>}
                                    <span className={cn("px-1.5 py-0.5 rounded text-xs font-medium capitalize",
                                      item.impactLevel === "high" ? "bg-red-100 text-red-700 dark:text-red-400" :
                                      item.impactLevel === "medium" ? "bg-amber-100 text-amber-700 dark:text-amber-400" : "bg-green-100 text-green-700 dark:text-green-400"
                                    )}>{item.impactLevel} impact</span>
                                    <span className={cn("px-1.5 py-0.5 rounded text-xs font-medium capitalize",
                                      item.effortLevel === "high" ? "bg-red-100 text-red-700 dark:text-red-400" :
                                      item.effortLevel === "medium" ? "bg-amber-100 text-amber-700 dark:text-amber-400" : "bg-green-100 text-green-700 dark:text-green-400"
                                    )}>{item.effortLevel} effort</span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 ml-2 shrink-0">
                                  <Badge variant="outline" className="text-xs capitalize">{item.status?.replace("_", " ")}</Badge>
                                  <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
                                </div>
                              </summary>
                              <div className={cn(
                                "ml-3 mt-0 pl-4 border-l-4 py-3 space-y-2 text-xs rounded-r-lg bg-white dark:bg-card",
                                IMPACT_COLORS[item.impactLevel] ?? "border-l-gray-300"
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
                                <div className="flex justify-end items-center gap-2 pt-1">
                                  <AnnotationButton engId={engId} targetType="roadmap_item" targetId={item.id} />
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 gap-1.5 text-xs px-2"
                                    onClick={() => {
                                      setEditRoadmapItem(item);
                                      setEditRoadmapForm({
                                        description: item.description ?? "",
                                        phase: item.phase ?? "medium_term",
                                        owner: item.owner ?? "",
                                        timeline: item.timeline ?? "",
                                        impactLevel: item.impactLevel ?? "medium",
                                        effortLevel: item.effortLevel ?? "medium",
                                        dependencies: item.dependencies ?? "",
                                      });
                                    }}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />Edit
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 gap-1.5 text-xs px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                    onClick={() => deleteRoadmapItem(item.id)}
                                    disabled={deletingRoadmapId === item.id}
                                  >
                                    {deletingRoadmapId === item.id
                                      ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      : <Trash2 className="h-3.5 w-3.5" />}
                                    Delete
                                  </Button>
                                </div>
                              </div>
                            </details>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* 4A — Timeline item detail dialog */}
            {timelineClickItem && (
              <Dialog open={!!timelineClickItem} onOpenChange={() => setTimelineClickItem(null)}>
                <DialogContent className="max-w-md">
                  <DialogHeader>
                    <DialogTitle className="text-base">{timelineClickItem.description}</DialogTitle>
                    <DialogDescription>{PHASE_LABELS[timelineClickItem.phase] ?? timelineClickItem.phase}</DialogDescription>
                  </DialogHeader>
                  <div className="space-y-2 text-sm">
                    {timelineClickItem.owner && <div><span className="text-muted-foreground">Owner: </span>{timelineClickItem.owner}</div>}
                    {timelineClickItem.timeline && <div><span className="text-muted-foreground">Timeline: </span>{timelineClickItem.timeline}</div>}
                    {timelineClickItem.dependencies && <div><span className="text-muted-foreground">Depends on: </span>{timelineClickItem.dependencies}</div>}
                    <div className="flex gap-3 pt-1">
                      <span className={cn("px-2 py-0.5 rounded text-xs font-medium capitalize",
                        timelineClickItem.impactLevel === "high" ? "bg-red-100 text-red-700" :
                        timelineClickItem.impactLevel === "medium" ? "bg-amber-100 text-amber-700" : "bg-green-100 text-green-700"
                      )}>{timelineClickItem.impactLevel} impact</span>
                      <span className={cn("px-2 py-0.5 rounded text-xs font-medium capitalize",
                        timelineClickItem.effortLevel === "high" ? "bg-red-100 text-red-700" :
                        timelineClickItem.effortLevel === "medium" ? "bg-amber-100 text-amber-700" : "bg-green-100 text-green-700"
                      )}>{timelineClickItem.effortLevel} effort</span>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="ghost" size="sm" onClick={() => setTimelineClickItem(null)}>Close</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </TabsContent>

          {/* ── RISKS ────────────────────────────────────────────────────────── */}
          <TabsContent value="risks" className="mt-4 space-y-4">
            <div className="flex justify-between items-center gap-3">
              <p className="text-sm text-muted-foreground">Risk register — linked to recommendations and roadmap items</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setShowRiskDialog(true)}>
                  <Plus className="h-4 w-4 mr-2" />Add Manual
                </Button>
                <Button size="sm" onClick={generateRisks} disabled={generatingRisks || roadmap.length === 0}>
                  <Wand2 className={cn("h-4 w-4 mr-2", generatingRisks && "animate-pulse")} />
                  {generatingRisks ? "Generating…" : risks.length ? "Regenerate Risks" : "Auto-Generate Risks"}
                </Button>
              </div>
            </div>

            {/* 4C — Risk heat map */}
            {risks.length > 0 && (() => {
              const SIZE = 5;
              const cells: { l: number; i: number; risks: any[] }[] = [];
              for (let l = 1; l <= SIZE; l++) {
                for (let i = 1; i <= SIZE; i++) {
                  cells.push({ l, i, risks: [] });
                }
              }
              for (const r of risks) {
                const l = riskToNum(r.likelihood);
                const i = riskToNum(r.impact);
                const cell = cells.find(c => c.l === l && c.i === i);
                if (cell) cell.risks.push(r);
              }
              return (
                <Card className="overflow-hidden">
                  <CardHeader className="pb-2 pt-3 px-4">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-primary" />
                      Risk Heat Map
                    </CardTitle>
                    <CardDescription className="text-xs">Likelihood (X) vs Impact (Y) · 5×5 grid</CardDescription>
                  </CardHeader>
                  <CardContent className="px-4 pb-4">
                    <div className="flex gap-3 items-start">
                      {/* Y-axis label */}
                      <div className="flex flex-col justify-center h-full">
                        <div className="text-xs text-muted-foreground writing-vertical rotate-180 h-[200px] flex items-center justify-center" style={{ writingMode: "vertical-rl" }}>
                          ↑ Impact
                        </div>
                      </div>
                      <div className="flex-1">
                        {/* Grid (impact rows top=high, likelihood cols left=low) */}
                        <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${SIZE}, 1fr)` }}>
                          {Array.from({ length: SIZE }, (_, rowIdx) => {
                            const impact = SIZE - rowIdx; // 5 at top, 1 at bottom
                            return Array.from({ length: SIZE }, (_, colIdx) => {
                              const likelihood = colIdx + 1;
                              const cell = cells.find(c => c.l === likelihood && c.i === impact)!;
                              return (
                                <div key={`${likelihood}-${impact}`}
                                  className={cn("h-10 rounded-sm flex flex-wrap items-center justify-center gap-0.5 p-0.5 relative group", HEATMAP_CELL_COLOR(likelihood, impact))}
                                  title={cell.risks.map(r => r.title).join(", ")}
                                >
                                  {cell.risks.slice(0, 3).map(r => (
                                    <div key={r.id} className="w-3 h-3 rounded-full bg-white/80 dark:bg-black/40 shadow-sm flex items-center justify-center" title={r.title}>
                                      <span className="text-[7px] font-bold leading-none text-gray-700 dark:text-gray-200">
                                        {(r.title ?? "R").charAt(0).toUpperCase()}
                                      </span>
                                    </div>
                                  ))}
                                  {cell.risks.length > 3 && (
                                    <span className="text-[8px] text-white font-bold">+{cell.risks.length - 3}</span>
                                  )}
                                </div>
                              );
                            });
                          })}
                        </div>
                        {/* X-axis labels */}
                        <div className="grid mt-1" style={{ gridTemplateColumns: `repeat(${SIZE}, 1fr)` }}>
                          {Array.from({ length: SIZE }, (_, i) => (
                            <div key={i} className="text-center text-[10px] text-muted-foreground">{i + 1}</div>
                          ))}
                        </div>
                        <div className="text-center text-xs text-muted-foreground mt-0.5">Likelihood →</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 mt-3 text-[10px] text-muted-foreground flex-wrap">
                      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-emerald-200/70" />Low risk</span>
                      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-amber-300/70" />Moderate</span>
                      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-orange-400/70" />High</span>
                      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-red-500/80" />Critical</span>
                    </div>
                  </CardContent>
                </Card>
              );
            })()}

            {risks.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <ShieldAlert className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium mb-1">No risks logged</p>
                <p className="text-xs mb-4">{roadmap.length === 0 ? "Generate a roadmap first, then auto-generate risks." : "Click 'Auto-Generate Risks' to create AI-linked risks for each recommendation."}</p>
                {roadmap.length > 0 && <Button onClick={generateRisks} disabled={generatingRisks}><Wand2 className="h-4 w-4 mr-2" />Auto-Generate Risks</Button>}
              </div>
            ) : (
              <div className="space-y-3">
                {(() => {
                  const critical = risks.filter((r: any) => r.riskScore >= 15);
                  const high = risks.filter((r: any) => r.riskScore >= 9 && r.riskScore < 15);
                  const moderate = risks.filter((r: any) => r.riskScore < 9);
                  return [
                    { label: "Critical Risk", colour: "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30",     dot: "bg-red-50 dark:bg-red-500/100",    items: critical },
                    { label: "High Risk",     colour: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30", dot: "bg-amber-50 dark:bg-amber-500/100",  items: high },
                    { label: "Moderate Risk", colour: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30", dot: "bg-green-50 dark:bg-green-500/100",  items: moderate },
                  ].filter(g => g.items.length > 0).map(group => (
                    <div key={group.label}>
                      <div className="flex items-center gap-2 mb-2">
                        <div className={cn("w-2 h-2 rounded-full", group.dot)} />
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</span>
                        <span className="text-xs text-muted-foreground">({group.items.length})</span>
                      </div>
                      <div className="space-y-2">
                        {group.items.sort((a: any, b: any) => b.riskScore - a.riskScore).map((risk: any) => (
                          <Card key={risk.id} className={cn("border", group.colour)}>
                            <CardContent className="pt-4 pb-3">
                              <div className="flex items-start gap-3">
                                <div className="flex-shrink-0 text-center min-w-[48px]">
                                  <div className={cn("text-lg font-bold leading-none",
                                    risk.riskScore >= 15 ? "text-red-600" :
                                    risk.riskScore >= 9 ? "text-amber-600" : "text-green-600"
                                  )}>{risk.riskScore}</div>
                                  <div className="text-xs text-muted-foreground">{risk.likelihood}×{risk.impact}</div>
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap mb-1">
                                    <p className="font-medium text-sm">{risk.title}</p>
                                    {risk.category && (
                                      <Badge variant="outline" className="text-xs capitalize">{risk.category.replace(/_/g, " ")}</Badge>
                                    )}
                                  </div>
                                  <p className="text-sm text-muted-foreground">{risk.description}</p>
                                  {risk.mitigationAction && (
                                    <div className="mt-2 p-2.5 bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-md">
                                      <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wide mb-1">Mitigation</p>
                                      <p className="text-xs text-blue-800 dark:text-blue-300 leading-relaxed">{risk.mitigationAction}</p>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            )}
          </TabsContent>

          {/* ── DECISIONS ────────────────────────────────────────────────────── */}
          <TabsContent value="decisions" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <p className="text-sm text-muted-foreground">Decision log — record key choices and their rationale for this engagement</p>
              </div>
              <Button size="sm" onClick={() => setShowDecisionDialog(true)}>
                <Plus className="h-4 w-4 mr-2" />Log Decision
              </Button>
            </div>

            {decisions.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <MessageSquare className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium mb-1">No decisions logged yet</p>
                <p className="text-sm mb-3">Record decisions made during this engagement — approach choices, trade-offs, and scope decisions</p>
                <Button variant="outline" onClick={() => setShowDecisionDialog(true)}>
                  <Plus className="h-4 w-4 mr-2" />Log First Decision
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {decisions.map((d: any, i: number) => (
                  <Card key={d.id}>
                    <CardContent className="pt-4">
                      <div className="flex items-start gap-3">
                        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold mt-0.5">
                          {i + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm">{d.decision}</p>
                          {d.rationale && <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{d.rationale}</p>}
                          <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                            {d.decisionMaker && <span>Decision maker: <strong>{d.decisionMaker}</strong></span>}
                            {d.createdAt && <span>{new Date(d.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>}
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

        {/* Gate Error Dialog */}
        <Dialog open={!!gateError} onOpenChange={() => setGateError(null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-500" />Plan phase requirements not met
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <ul className="space-y-2">
                {gateError?.reasons.map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm"><XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />{r}</li>
                ))}
              </ul>
              {gateError?.actions && gateError.actions.length > 0 && (
                <div className="rounded-lg bg-muted p-3 space-y-1">
                  {gateError.actions.map((a, i) => <p key={i} className="text-xs text-muted-foreground">→ {a}</p>)}
                </div>
              )}
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setGateError(null)}>Go back</Button>
              <Button variant="destructive" onClick={() => { setGateError(null); advancePhase(true); }} disabled={advancing}>Advance anyway</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <PhaseClientVisibilityPanel phase="plan" engId={engId} />

        <div className="flex items-center justify-between pt-4 border-t gap-3">
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={releaseToClient}
              disabled={releasing || (engagement as any)?.clientVisiblePhase >= 5}
              className="gap-2">
              <Users className="h-4 w-4" />
              {releasing ? "Releasing…" : (engagement as any)?.clientVisiblePhase >= 5 ? "Released to client" : "Release to Client"}
            </Button>
            {(engagement as any)?.clientVisiblePhase >= 5 && (
              <>
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />Client can see this phase
                </span>
                <Button variant="outline" size="sm" onClick={revokeFromClient} disabled={revoking} className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
                  {revoking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <EyeOff className="h-3.5 w-3.5" />}
                  Pull back
                </Button>
              </>
            )}
          </div>
          {(engagement as any)?.currentPhase > 5 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground border rounded px-2 py-1">✓ Plan complete</span>
              {!confirmRevert ? (
                <Button variant="ghost" size="sm" onClick={() => setConfirmRevert(true)} className="h-7 text-xs text-destructive/70 hover:text-destructive hover:bg-destructive/10 gap-1">
                  <RotateCcw className="h-3 w-3" />Revert
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-destructive font-medium">Revert to Plan?</span>
                  <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={revertPhase} disabled={reverting}>
                    {reverting ? <Loader2 className="h-3 w-3 animate-spin" /> : "Yes, revert"}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmRevert(false)}>Cancel</Button>
                </div>
              )}
            </div>
          ) : (
            <Button onClick={() => advancePhase()} disabled={advancing}>
              {advancing ? "Advancing…" : "Complete Plan → Enable"}
              {!advancing && <ChevronRight className="h-4 w-4 ml-2" />}
            </Button>
          )}
        </div>
      </div>

      {/* Add Risk Dialog */}
      <Dialog open={showRiskDialog} onOpenChange={setShowRiskDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log a Risk</DialogTitle>
            <DialogDescription>Add a risk that could affect delivery of this plan</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <Label>Risk title *</Label>
              <Input
                placeholder="e.g. Key person dependency on finance manager"
                value={riskForm.title}
                onChange={e => setRiskForm(f => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Description *</Label>
              <Textarea
                placeholder="What could go wrong and what's the consequence?"
                value={riskForm.description}
                onChange={e => setRiskForm(f => ({ ...f, description: e.target.value }))}
                rows={3}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Likelihood (1–5)</Label>
                <Select value={riskForm.likelihood} onValueChange={v => setRiskForm(f => ({ ...f, likelihood: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["1", "2", "3", "4", "5"].map(n => (
                      <SelectItem key={n} value={n}>{n} — {["Very low", "Low", "Medium", "High", "Very high"][parseInt(n) - 1]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Impact (1–5)</Label>
                <Select value={riskForm.impact} onValueChange={v => setRiskForm(f => ({ ...f, impact: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["1", "2", "3", "4", "5"].map(n => (
                      <SelectItem key={n} value={n}>{n} — {["Negligible", "Minor", "Moderate", "Major", "Critical"][parseInt(n) - 1]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {(riskForm.likelihood && riskForm.impact) && (
              <div className="text-xs text-center p-2 bg-muted rounded-md">
                Risk score: <strong>{parseInt(riskForm.likelihood) * parseInt(riskForm.impact)}</strong> / 25
                {parseInt(riskForm.likelihood) * parseInt(riskForm.impact) >= 15 && <span className="text-red-600 ml-1">(Critical)</span>}
                {parseInt(riskForm.likelihood) * parseInt(riskForm.impact) >= 9 && parseInt(riskForm.likelihood) * parseInt(riskForm.impact) < 15 && <span className="text-amber-600 ml-1">(High)</span>}
                {parseInt(riskForm.likelihood) * parseInt(riskForm.impact) < 9 && <span className="text-green-600 ml-1">(Moderate)</span>}
              </div>
            )}
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setShowRiskDialog(false)}>Cancel</Button>
            <Button onClick={saveRisk} disabled={savingRisk || !riskForm.title.trim() || !riskForm.description.trim()}>
              {savingRisk ? "Saving…" : "Add Risk"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Log Decision Dialog */}
      <Dialog open={showDecisionDialog} onOpenChange={setShowDecisionDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log a Decision</DialogTitle>
            <DialogDescription>Record a key decision made during this engagement</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <Label>Decision *</Label>
              <Textarea
                placeholder="What was decided? Be specific — e.g. 'Agreed to prioritise automation of invoice matching over manual verification redesign'"
                value={decisionForm.decision}
                onChange={e => setDecisionForm(f => ({ ...f, decision: e.target.value }))}
                rows={3}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Rationale</Label>
              <Textarea
                placeholder="Why was this the right choice? What alternatives were considered?"
                value={decisionForm.rationale}
                onChange={e => setDecisionForm(f => ({ ...f, rationale: e.target.value }))}
                rows={2}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Decision maker</Label>
              <Input
                placeholder="e.g. Sarah Chen (CFO) and John Smith (Head of Operations)"
                value={decisionForm.decisionMaker}
                onChange={e => setDecisionForm(f => ({ ...f, decisionMaker: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setShowDecisionDialog(false)}>Cancel</Button>
            <Button onClick={saveDecision} disabled={savingDecision || !decisionForm.decision.trim()}>
              {savingDecision ? "Saving…" : "Log Decision"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Add Roadmap Item Dialog */}
      <Dialog open={showAddRoadmapDialog} onOpenChange={setShowAddRoadmapDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Roadmap Item</DialogTitle>
            <DialogDescription>Manually add a task to the implementation roadmap</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <Label>Description *</Label>
              <Textarea placeholder="Describe the task or change to be made…" value={addRoadmapForm.description} onChange={e => setAddRoadmapForm(f => ({ ...f, description: e.target.value }))} rows={2} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Phase</Label>
                <Select value={addRoadmapForm.phase} onValueChange={v => setAddRoadmapForm(f => ({ ...f, phase: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="quick_wins">Quick Wins</SelectItem>
                    <SelectItem value="medium_term">Medium Term</SelectItem>
                    <SelectItem value="long_term">Long Term</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Timeline</Label>
                <Input placeholder="e.g. Week 1–2" value={addRoadmapForm.timeline} onChange={e => setAddRoadmapForm(f => ({ ...f, timeline: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Impact</Label>
                <Select value={addRoadmapForm.impactLevel} onValueChange={v => setAddRoadmapForm(f => ({ ...f, impactLevel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Effort</Label>
                <Select value={addRoadmapForm.effortLevel} onValueChange={v => setAddRoadmapForm(f => ({ ...f, effortLevel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Owner</Label>
              <Input placeholder="e.g. Head of Operations" value={addRoadmapForm.owner} onChange={e => setAddRoadmapForm(f => ({ ...f, owner: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Dependencies / Preconditions</Label>
              <Input placeholder="e.g. Requires CRM migration to be complete" value={addRoadmapForm.dependencies} onChange={e => setAddRoadmapForm(f => ({ ...f, dependencies: e.target.value }))} />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setShowAddRoadmapDialog(false)}>Cancel</Button>
            <Button onClick={addRoadmapItem} disabled={savingAddRoadmap || !addRoadmapForm.description.trim()}>
              {savingAddRoadmap ? "Adding…" : "Add Item"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Roadmap Item Dialog */}
      <Dialog open={!!editRoadmapItem} onOpenChange={v => { if (!v) setEditRoadmapItem(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Roadmap Item</DialogTitle>
            <DialogDescription>Update this roadmap task</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <Label>Description *</Label>
              <Textarea value={editRoadmapForm.description} onChange={e => setEditRoadmapForm(f => ({ ...f, description: e.target.value }))} rows={2} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Phase</Label>
                <Select value={editRoadmapForm.phase} onValueChange={v => setEditRoadmapForm(f => ({ ...f, phase: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="quick_wins">Quick Wins</SelectItem>
                    <SelectItem value="medium_term">Medium Term</SelectItem>
                    <SelectItem value="long_term">Long Term</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Timeline</Label>
                <Input value={editRoadmapForm.timeline} onChange={e => setEditRoadmapForm(f => ({ ...f, timeline: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Impact</Label>
                <Select value={editRoadmapForm.impactLevel} onValueChange={v => setEditRoadmapForm(f => ({ ...f, impactLevel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Effort</Label>
                <Select value={editRoadmapForm.effortLevel} onValueChange={v => setEditRoadmapForm(f => ({ ...f, effortLevel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Owner</Label>
              <Input value={editRoadmapForm.owner} onChange={e => setEditRoadmapForm(f => ({ ...f, owner: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Dependencies / Preconditions</Label>
              <Input value={editRoadmapForm.dependencies} onChange={e => setEditRoadmapForm(f => ({ ...f, dependencies: e.target.value }))} />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setEditRoadmapItem(null)}>Cancel</Button>
            <Button onClick={saveEditRoadmap} disabled={savingEditRoadmap || !editRoadmapForm.description.trim()}>
              {savingEditRoadmap ? "Saving…" : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConsultantAssistPanel engId={engId} token={token} engagementName={(engagement as any)?.title} currentPhase="plan" />
    </EngagementLayout>
  );
}
