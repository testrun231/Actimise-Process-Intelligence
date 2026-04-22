import { useState, useEffect, useRef, useCallback } from "react";
import { useGeneration } from "@/context/generation";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { PhaseGuide } from "@/components/PhaseGuide";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { StalenessAlert } from "@/components/StalenessAlert";
import { ProcessMapDiagram } from "@/components/ProcessMapDiagram";
import { PageSectionNav } from "@/components/PageSectionNav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  RefreshCw, Lightbulb, Cpu, CheckCircle2, GitMerge, History,
  Wand2, ChevronRight, RotateCcw, ArrowRight, Zap, TrendingUp,
  Clock, AlertCircle, Target, FileText, User, Server, Sparkles,
  ChevronDown, ChevronUp, Database, Printer, ClipboardList, TriangleAlert,
  ThumbsUp, ThumbsDown, Minus, Loader2,
} from "lucide-react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";
import { printDesignSop } from "@/lib/print-sop";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";
import { PhaseApprovalCard } from "@/components/PhaseApprovalCard";
import { ClientAnnotations } from "@/components/AnnotationButton";
import { TraceabilityPanel } from "@/components/TraceabilityPanel";

interface Props { params: { engId: string } }

const PRIORITY_COLORS: Record<string, string> = {
  high: "bg-red-100 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30",
  medium: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  low: "bg-green-100 text-green-800 dark:text-green-300 border-green-200 dark:border-green-500/30",
};

const EFFORT_COLORS: Record<string, string> = {
  low: "bg-green-100 text-green-800 dark:text-green-300 dark:bg-green-900/40 dark:text-green-300",
  medium: "bg-amber-100 text-amber-800 dark:text-amber-300 dark:bg-amber-900/40 dark:text-amber-300",
  high: "bg-red-100 text-red-800 dark:text-red-300 dark:bg-red-900/40 dark:text-red-300",
};

const IMPACT_COLORS: Record<string, string> = {
  high: "bg-blue-100 text-blue-800 dark:text-blue-300 dark:bg-blue-900/40 dark:text-blue-300",
  medium: "bg-blue-100 text-blue-700 dark:text-blue-400 dark:bg-blue-900/30 dark:text-blue-400",
  low: "bg-muted text-muted-foreground",
};

const CATEGORY_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  automation:     { label: "Automation",    color: "bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300", icon: <Zap className="h-3 w-3" /> },
  elimination:    { label: "Elimination",   color: "bg-red-100 text-red-700 dark:text-red-400",       icon: <AlertCircle className="h-3 w-3" /> },
  consolidation:  { label: "Consolidation", color: "bg-orange-100 text-orange-800 dark:text-orange-300", icon: <GitMerge className="h-3 w-3" /> },
  resequence:     { label: "Resequence",    color: "bg-cyan-100 text-cyan-800",     icon: <ArrowRight className="h-3 w-3" /> },
  digitise:       { label: "Digitise",      color: "bg-blue-100 text-blue-800 dark:text-blue-300",     icon: <Cpu className="h-3 w-3" /> },
  governance:     { label: "Governance",    color: "bg-muted text-foreground",      icon: <Target className="h-3 w-3" /> },
  standardise:    { label: "Standardise",   color: "bg-teal-100 text-teal-800 dark:text-teal-300",     icon: <CheckCircle2 className="h-3 w-3" /> },
};

const CLIENT_ROLES = ["client", "client_owner", "client_viewer"];

export default function PortalDesignPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token, user } = useAuth();
  const { toast } = useToast();
  const isClient = CLIENT_ROLES.includes(user?.role ?? "");
  const iterInputRef = useRef<HTMLTextAreaElement>(null);

  const [data, setData] = useState<any>(null);
  const [tobeSteps, setTobeSteps] = useState<any[]>([]);
  const [asIsSteps, setAsIsSteps] = useState<any[]>([]);
  const [iterations, setIterations] = useState<any[]>([]);
  const [sop, setSop] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const { start: genStart, finish: genFinish, isActive: genActive, subscribe: genSubscribe } = useGeneration();
  const recsKey = `portal:${engId}:design:recs`;
  const mapKey = `portal:${engId}:design:map`;
  const sopKey = `portal:${engId}:design:sop`;
  const generating = genActive(recsKey);
  const generatingMap = genActive(mapKey);
  const generatingSop = genActive(sopKey);
  const [iterating, setIterating] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(true);
  const [instruction, setInstruction] = useState("");
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [clientPreference, setClientPreference] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [savingRecommend, setSavingRecommend] = useState(false);
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);

  // 3A — client approval state per recommendation id
  const [approvalMap, setApprovalMap] = useState<Record<number, { status?: string; note: string; open: boolean; submitting: boolean }>>({});
  const selectApproval = (recId: number, status: string) => {
    setApprovalMap(m => ({ ...m, [recId]: { note: "", ...m[recId], status, open: true } }));
  };
  const submitApproval = async (recId: number) => {
    const a = approvalMap[recId];
    if (!a?.status) return;
    setApprovalMap(m => ({ ...m, [recId]: { ...m[recId], submitting: true } }));
    try {
      await apiFetch(`/design/${engId}/recommendations/${recId}/client-approval`, token, {
        method: "POST",
        body: JSON.stringify({ status: a.status, note: a.note || null }),
      });
      setApprovalMap(m => ({ ...m, [recId]: { ...m[recId], submitting: false, open: false } }));
      toast({ title: "Response saved — thank you." });
      await load();
    } catch {
      setApprovalMap(m => ({ ...m, [recId]: { ...m[recId], submitting: false } }));
      toast({ title: "Could not save — please try again", variant: "destructive" });
    }
  };

  const selectApproach = async (approach: ApproachType) => {
    setSavingApproach(true);
    try {
      await apiFetch(`/design/${engId}/selected-approach`, token, {
        method: "PATCH",
        body: JSON.stringify({ selectedApproach: approach }),
      });
      setSelectedApproach(approach);
      toast({ title: `${approach.charAt(0).toUpperCase() + approach.slice(1)} approach selected`, description: "Regenerate content on each phase to apply this approach." });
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

  const load = async () => {
    try {
      const [d, mapData, captureData, sopData, approachData] = await Promise.all([
        apiFetch<any>(`/design/${engId}`, token),
        apiFetch<any>(`/design/${engId}/tobe-map`, token).catch(() => ({ steps: [], iterations: [] })),
        apiFetch<any>(`/capture/${engId}`, token).catch(() => ({ steps: [] })),
        apiFetch<any>(`/design/${engId}/sop`, token).catch(() => null),
        apiFetch<any>(`/design/${engId}/selected-approach`, token).catch(() => null),
      ]);
      setData(d);
      setTobeSteps(mapData?.steps ?? []);
      setIterations(mapData?.iterations ?? []);
      setAsIsSteps((captureData?.steps ?? []).filter((s: any) => s.layer === "asis"));
      setSop(sopData);
      if (d?.selectedApproach) setSelectedApproach(d.selectedApproach as ApproachType);
      if (d?.generatedWithApproach) setGeneratedWithApproach(d.generatedWithApproach as ApproachType);
      if (approachData?.clientApproachPreference) setClientPreference(approachData.clientApproachPreference as ApproachType);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  // Reconnect to any in-progress generation when this page remounts
  useEffect(() => {
    const unsubs: Array<() => void> = [];
    if (genActive(recsKey)) unsubs.push(genSubscribe(recsKey, load));
    if (genActive(mapKey)) unsubs.push(genSubscribe(mapKey, load));
    if (genActive(sopKey)) unsubs.push(genSubscribe(sopKey, load));
    return () => unsubs.forEach(u => u());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const generateDesign = async () => {
    genStart(recsKey, "design", "Design Improvements");
    try {
      await apiFetch(`/design/${engId}/recommendations/generate`, token, { method: "POST" });
      // Also regenerate tech recs in tandem so both reflect the selected approach
      await apiFetch(`/design/${engId}/tech-recommendations/generate`, token, { method: "POST" }).catch(() => {});
      toast({ title: "Improvements designed", description: "Recommendations and technology suggestions have been updated to reflect the selected approach." });
      await load();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { genFinish(recsKey); }
  };

  const generateTobeMap = async () => {
    genStart(mapKey, "design", "TO-BE Map");
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/generate`, token, { method: "POST" });
      setTobeSteps(result?.steps ?? []);
      setIterations(result?.iterations ?? []);
      toast({ title: "TO-BE map generated", description: "Future state process map is ready." });
    } catch (err: any) {
      toast({ title: "Map generation failed", description: err.message, variant: "destructive" });
    } finally { genFinish(mapKey); }
  };

  const iterateMap = async () => {
    if (!instruction.trim()) return;
    setIterating(true);
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/iterate`, token, {
        method: "POST",
        body: JSON.stringify({ instruction: instruction.trim() }),
      });
      setTobeSteps(result?.steps ?? []);
      setIterations(result?.iterations ?? []);
      setInstruction("");
      toast({ title: "Map refined", description: "TO-BE map updated based on your instruction." });
    } catch (err: any) {
      toast({ title: "Refinement failed", description: err.message, variant: "destructive" });
    } finally { setIterating(false); }
  };

  const restoreIteration = async (iterId: number, label: string) => {
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/iterations/${iterId}/restore`, token, { method: "POST" });
      setTobeSteps(result?.steps ?? []);
      setIterations(result?.iterations ?? []);
      setShowHistory(false);
      toast({ title: "Version restored", description: `Restored: ${label}` });
    } catch (err: any) {
      toast({ title: "Restore failed", description: err.message, variant: "destructive" });
    }
  };

  const generateSop = async () => {
    genStart(sopKey, "design", "SOP");
    try {
      const result = await apiFetch<any>(`/design/${engId}/sop/generate`, token, { method: "POST" });
      setSop(result);
      toast({ title: "SOP generated", description: "Standard Operating Procedure is ready to review and print." });
    } catch (err: any) {
      toast({ title: "SOP generation failed", description: err.message, variant: "destructive" });
    } finally { genFinish(sopKey); }
  };

  const printSop = () => { if (sop) printDesignSop(sop); };

  const recommendations = data?.recommendations ?? [];
  const techRecommendations = data?.techRecommendations ?? [];

  // Stats derived from recommendations
  const highPriority = recommendations.filter((r: any) => r.priority === "high").length;
  const automationRecs = recommendations.filter((r: any) => r.category === "automation").length;
  const eliminations = recommendations.filter((r: any) => r.category === "elimination").length;

  // TOBE stats
  const tobeAutoCount = tobeSteps.filter((s: any) => s.isAutomationCandidate).length;
  const tobeLanes = [...new Set(tobeSteps.map((s: any) => s.swimlane || s.ownerRole || "General"))].length;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="design">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="design">
      <div className="space-y-5">
        <StalenessAlert engagementId={engId} phase="design" />
        <PhaseGuide phaseKey="design" />
        <div>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold">Phase 4: Design</h1>
              <p className="text-muted-foreground mt-1">
                Actimise designs your optimised future state — specific process improvements, automation opportunities, and a visual TO-BE map you can iterate and refine.
              </p>
            </div>
            <Link href={`/portal/engagement/${engId}/report`}>
              <Button variant="outline" size="sm" className="shrink-0 gap-1.5 mt-1">
                <FileText className="h-4 w-4" /> View Full Report
              </Button>
            </Link>
          </div>
        </div>

        {/* ── Programme Approach ── */}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Programme Approach</p>
          {selectedApproach && generatedWithApproach && generatedWithApproach !== selectedApproach && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-800 dark:text-amber-300">
              <TriangleAlert className="h-4 w-4 mt-0.5 shrink-0" />
              <span>
                Content was generated using the <strong className="capitalize">{generatedWithApproach}</strong> approach, but you've now selected <strong className="capitalize">{selectedApproach}</strong>.
                Use the <strong>Design Improvements</strong> button to regenerate everything with the updated approach.
              </span>
            </div>
          )}
          <ProgrammeApproach
            phase="design"
            selectedApproach={selectedApproach}
            onSelect={isClient ? undefined : selectApproach}
            onRecommend={isClient ? recommendApproach : undefined}
            clientPreference={clientPreference}
            saving={savingApproach || generating || generatingMap || generatingSop}
            savingRecommend={savingRecommend}
          />
        </div>

        <Tabs defaultValue="recommendations">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="recommendations" className="gap-1.5">
              <Lightbulb className="h-3.5 w-3.5" /> Improvements
              {recommendations.length > 0 && <span className="ml-1 text-xs bg-primary/10 text-primary rounded-full px-1.5">{recommendations.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="tobe-map" className="gap-1.5">
              <GitMerge className="h-3.5 w-3.5" /> TO-BE Map
              {tobeSteps.length > 0 && <span className="ml-1 text-xs bg-primary/10 text-primary rounded-full px-1.5">{tobeSteps.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="sop" className="gap-1.5">
              <ClipboardList className="h-3.5 w-3.5" /> SOP
              {sop && <span className="ml-1 text-xs bg-green-100 text-green-700 dark:text-green-400 rounded-full px-1.5">v{sop.version}</span>}
            </TabsTrigger>
          </TabsList>

          {/* ── RECOMMENDATIONS ─────────────────────────────────────────────── */}
          <TabsContent value="recommendations" className="mt-4 space-y-4">
            {!isClient && (
              <div className="flex justify-end">
                <Button onClick={generateDesign} disabled={generating}>
                  <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
                  {generating ? "Designing..." : recommendations.length > 0 ? "Regenerate" : "Design Improvements"}
                </Button>
              </div>
            )}

            {recommendations.length > 0 && (
              <div className="rounded-xl border bg-blue-50 dark:bg-blue-500/10 border-blue-100 dark:border-blue-500/20 px-4 py-3 mb-2">
                <p className="text-xs font-bold uppercase tracking-widest text-blue-700 dark:text-blue-400 mb-1">How to use these recommendations</p>
                <p className="text-sm text-blue-900 dark:text-blue-200 leading-relaxed">
                  Each recommendation below is a proposed response to a root cause identified in the Diagnose phase. They are ordered by priority — start with the High priority items, as these typically deliver the most value and unblock everything else. For each one, consider: does this feel right for your team? Too complex to implement now? A better alternative exists? Your feedback shapes the implementation plan.
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-white dark:bg-muted/50 border px-2.5 py-2">
                    <p className="font-semibold text-red-600 mb-0.5">High priority</p>
                    <p className="text-muted-foreground">Address first — these have the greatest impact on the core problem.</p>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-muted/50 border px-2.5 py-2">
                    <p className="font-semibold text-amber-600 mb-0.5">Medium priority</p>
                    <p className="text-muted-foreground">Important but can be sequenced after the high-priority items are underway.</p>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-muted/50 border px-2.5 py-2">
                    <p className="font-semibold text-green-600 mb-0.5">Low priority</p>
                    <p className="text-muted-foreground">Good-to-have improvements — valuable once the foundations are stable.</p>
                  </div>
                </div>
              </div>
            )}

            {recommendations.length === 0 ? (
              <Card>
                <CardContent className="py-16 text-center text-muted-foreground">
                  <Lightbulb className="h-12 w-12 mx-auto mb-4 opacity-30" />
                  <p className="font-semibold text-lg mb-2">Future state not yet designed</p>
                  <p className="text-sm mb-6 max-w-md mx-auto">
                    {isClient
                      ? "Your consultant is working on the process improvement recommendations. They'll appear here once ready."
                      : "Complete the Diagnose phase to identify root causes, then generate specific process improvement recommendations here."}
                  </p>
                  {!isClient && (
                    <Button size="lg" onClick={generateDesign} disabled={generating}>
                      {generating ? "Designing your future state..." : "Design Future State"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner clientFacing />

                <PageSectionNav sections={[
                  { id: "design-improvements", label: "Improvements" },
                  { id: "design-tech-recs", label: "Technology" },
                  { id: "design-traceability", label: "Traceability" },
                ]} />

                {/* Summary stats */}
                <div id="design-improvements" className="scroll-mt-4 grid grid-cols-3 gap-3">
                  <Card className="p-4 text-center">
                    <p className="text-2xl font-bold text-red-600">{highPriority}</p>
                    <p className="text-xs text-muted-foreground mt-1">High Priority</p>
                  </Card>
                  <Card className="p-4 text-center">
                    <p className="text-2xl font-bold text-purple-600">{automationRecs}</p>
                    <p className="text-xs text-muted-foreground mt-1">Automation Recs</p>
                  </Card>
                  <Card className="p-4 text-center">
                    <p className="text-2xl font-bold text-orange-600">{eliminations}</p>
                    <p className="text-xs text-muted-foreground mt-1">Steps to Eliminate</p>
                  </Card>
                </div>

                {/* Grouped by priority */}
                {["high", "medium", "low"].map(priority => {
                  const group = recommendations.filter((r: any) => r.priority === priority);
                  if (group.length === 0) return null;
                  return (
                    <div key={priority}>
                      <div className="flex items-center gap-2 mb-3">
                        <span className={cn("text-xs font-semibold px-2.5 py-0.5 rounded-full capitalize border", PRIORITY_COLORS[priority])}>{priority} priority</span>
                        <span className="text-xs text-muted-foreground">{group.length} recommendation{group.length > 1 ? "s" : ""}</span>
                      </div>
                      <div className="space-y-3">
                        {group.map((rec: any, idx: number) => {
                          const cat = CATEGORY_CONFIG[rec.category] ?? null;
                          return (
                            <Card key={rec.id} className="border-l-4" style={{ borderLeftColor: priority === "high" ? "#dc2626" : priority === "medium" ? "#d97706" : "#16a34a" }}>
                              <CardContent className="p-4">
                                <div className="flex items-start gap-3">
                                  <span className="shrink-0 w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center mt-0.5">
                                    {idx + 1}
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <p className="font-semibold">{rec.title}</p>
                                    {rec.description && <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{rec.description}</p>}

                                    <div className="flex gap-2 mt-3 flex-wrap items-center">
                                      {cat && (
                                        <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", cat.color)}>
                                          {cat.icon} {cat.label}
                                        </span>
                                      )}
                                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", EFFORT_COLORS[rec.effort] ?? "bg-muted text-muted-foreground")}>
                                        <Clock className="h-3 w-3" /> {rec.effort ?? "?"} effort
                                      </span>
                                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", IMPACT_COLORS[rec.impact] ?? "bg-muted text-muted-foreground")}>
                                        <TrendingUp className="h-3 w-3" /> {rec.impact ?? "?"} impact
                                      </span>
                                    </div>

                                    {rec.expectedBenefit && (
                                      <div className="mt-3 flex items-start gap-1.5 text-sm  font-medium bg-emerald-50 dark:bg-emerald-500/10 rounded-md px-3 py-2">
                                        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                                        <span>{rec.expectedBenefit}</span>
                                      </div>
                                    )}

                                    {rec.affectedSteps && (
                                      <p className="text-xs text-muted-foreground mt-2">
                                        <span className="font-medium">Affects:</span> {rec.affectedSteps}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {/* 3A — Client approval */}
                                {(() => {
                                  const a = approvalMap[rec.id];
                                  const saved = rec.clientApprovalStatus as string | undefined;
                                  const current = a?.status ?? saved;
                                  const isOpen = a?.open ?? false;
                                  const needsNote = current === "concern" || current === "blocked";
                                  const BTNS = [
                                    { key: "agreed",  label: "Agreed",    Icon: ThumbsUp,   cls: "border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20" },
                                    { key: "concern", label: "Concern",   Icon: Minus,      cls: "border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20" },
                                    { key: "blocked", label: "Blocked",   Icon: ThumbsDown, cls: "border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20" },
                                  ];
                                  return (
                                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700/50 space-y-2">
                                      {saved && !isOpen ? (
                                        <div className="flex items-center gap-2">
                                          <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-1 rounded-full border",
                                            saved === "agreed"  ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400" :
                                            saved === "concern" ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400" :
                                                                  "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400"
                                          )}>
                                            {saved === "agreed" ? <ThumbsUp className="h-3 w-3" /> : saved === "concern" ? <Minus className="h-3 w-3" /> : <ThumbsDown className="h-3 w-3" />}
                                            {saved === "agreed" ? "✓ Agreed" : saved === "concern" ? "⚠ Concern raised" : "✗ Blocked"}
                                          </span>
                                          <button onClick={() => setApprovalMap(m => ({ ...m, [rec.id]: { status: saved, note: "", open: true, submitting: false } }))} className="text-[10px] text-muted-foreground hover:underline">Change</button>
                                        </div>
                                      ) : (
                                        <>
                                          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Your response</p>
                                          <div className="flex flex-wrap gap-1.5">
                                            {BTNS.map(({ key, label, Icon }) => (
                                              <button
                                                key={key}
                                                onClick={() => selectApproval(rec.id, key)}
                                                className={cn("flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-colors", BTNS.find(b=>b.key===key)!.cls, current === key && "ring-2 ring-offset-1 ring-current")}
                                              >
                                                <Icon className="h-3 w-3" />{label}
                                              </button>
                                            ))}
                                          </div>
                                          {current && needsNote && (
                                            <div className="space-y-2">
                                              <Textarea
                                                value={a?.note ?? ""}
                                                onChange={e => setApprovalMap(m => ({ ...m, [rec.id]: { ...m[rec.id]!, note: e.target.value } }))}
                                                placeholder={current === "concern" ? "What's your concern? (optional — any detail helps your consultant)" : "What's blocking this? (helps your consultant address it in the plan)"}
                                                rows={2}
                                                className="text-xs resize-none"
                                              />
                                              <div className="flex gap-2">
                                                <Button size="sm" onClick={() => submitApproval(rec.id)} disabled={a?.submitting}>
                                                  {a?.submitting ? <><Loader2 className="h-3 w-3 animate-spin mr-1" />Saving…</> : "Save response"}
                                                </Button>
                                                {isOpen && saved && (
                                                  <Button size="sm" variant="ghost" onClick={() => setApprovalMap(m => ({ ...m, [rec.id]: { ...m[rec.id]!, open: false } }))}>Cancel</Button>
                                                )}
                                              </div>
                                            </div>
                                          )}
                                          {current === "agreed" && (
                                            <Button size="sm" onClick={() => submitApproval(rec.id)} disabled={a?.submitting}>
                                              {a?.submitting ? <><Loader2 className="h-3 w-3 animate-spin mr-1" />Saving…</> : "Save response"}
                                            </Button>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  );
                                })()}
                              </CardContent>
                            </Card>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {/* ── Technology Recommendations ─── */}
                <div id="design-tech-recs" className="scroll-mt-4">
                  <Card>
                    <CardHeader>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <CardTitle className="flex items-center gap-2 text-base">
                            <Server className="h-4 w-4 text-blue-500" /> Technology Recommendations
                          </CardTitle>
                          <CardDescription className="mt-0.5">
                            Specific tools matched to your process, sector, and selected approach — regenerated when you run Design Improvements
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {techRecommendations.length === 0 ? (
                        <div className="py-8 text-center text-muted-foreground">
                          <Cpu className="h-8 w-8 mx-auto mb-3 opacity-30" />
                          <p className="text-sm font-medium mb-1">No technology recommendations yet</p>
                          <p className="text-xs max-w-sm mx-auto">
                            Technology recommendations are generated automatically when you run Design Improvements above.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {techRecommendations.map((tech: any, idx: number) => (
                            <div key={tech.id} className="border rounded-xl overflow-hidden bg-card">
                              {/* Header */}
                              <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-3 bg-primary/8 border-b">
                                <div className="flex items-center gap-2.5">
                                  <span className="shrink-0 w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">
                                    {idx + 1}
                                  </span>
                                  <p className="font-semibold text-sm text-foreground">{tech.productName ?? tech.toolName}</p>
                                </div>
                                <div className="flex gap-1.5 shrink-0 flex-wrap justify-end">
                                  {tech.procurementComplexity && (() => {
                                    const procPortalColor: Record<string, string> = {
                                      simple: "bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-300 border-green-200 dark:border-green-500/30",
                                      moderate: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
                                      complex: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300 border-red-200 dark:border-red-500/30",
                                    };
                                    const procPortalLabel: Record<string, string> = { simple: "Simple procurement", moderate: "Moderate procurement", complex: "Complex procurement" };
                                    return (
                                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium border", procPortalColor[tech.procurementComplexity] ?? "bg-muted text-muted-foreground")}>
                                        {procPortalLabel[tech.procurementComplexity] ?? tech.procurementComplexity}
                                      </span>
                                    );
                                  })()}
                                  {tech.implementationComplexity && (
                                    <Badge variant="outline" className="capitalize text-xs">{tech.implementationComplexity} complexity</Badge>
                                  )}
                                  {tech.priceTier && (
                                    <Badge variant="outline" className="capitalize text-xs">{tech.priceTier}</Badge>
                                  )}
                                </div>
                              </div>
                              {/* Body */}
                              <div className="p-4 space-y-3">
                                {tech.problemSolved && (
                                  <div className="bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 rounded-lg px-3 py-2.5">
                                    <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wide mb-1">Why we recommend this</p>
                                    <p className="text-sm text-foreground/90 leading-relaxed">{tech.problemSolved}</p>
                                  </div>
                                )}
                                {tech.businessRelevance && (
                                  <div>
                                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Where it fits for you</p>
                                    <p className="text-sm text-foreground/80 leading-relaxed">{tech.businessRelevance}</p>
                                  </div>
                                )}
                                {tech.keyFeatures && (
                                  <div>
                                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">What it does</p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {tech.keyFeatures.split(",").map((f: string, fi: number) => f.trim() && (
                                        <span key={fi} className="px-2 py-0.5 bg-muted text-foreground text-xs rounded-full font-medium">{f.trim()}</span>
                                      ))}
                                    </div>
                                  </div>
                                )}
                                {tech.regulatoryNote && (
                                  <div className="rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10 px-3 py-2.5">
                                    <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wide mb-1">Regulatory note</p>
                                    <p className="text-xs text-blue-600 dark:text-blue-300 leading-relaxed">{tech.regulatoryNote}</p>
                                  </div>
                                )}
                                {(tech.integrationConsiderations || tech.alternatives) && (
                                  <div className="border-t pt-2.5 space-y-2">
                                    {tech.integrationConsiderations && (
                                      <div className="text-xs text-muted-foreground flex items-start gap-1.5">
                                        <Database className="h-3 w-3 shrink-0 mt-0.5 text-muted-foreground" />
                                        <span><span className="font-medium text-foreground">Connects to:</span> {tech.integrationConsiderations}</span>
                                      </div>
                                    )}
                                    {tech.alternatives && (
                                      <div className="text-xs text-muted-foreground flex items-start gap-1.5">
                                        <span className="font-medium text-foreground shrink-0">Alternatives:</span>
                                        <span>{tech.alternatives}</span>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>

                {/* ── Traceability ─── */}
                <div id="design-traceability" className="scroll-mt-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <GitMerge className="h-4 w-4 text-indigo-500" /> Traceability
                      </CardTitle>
                      <CardDescription className="mt-0.5">
                        How each recommendation links back to a diagnosed root cause, supporting evidence, and forward to SOPs and KPI outcomes
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <TraceabilityPanel engagementId={engId} />
                    </CardContent>
                  </Card>
                </div>

              </div>
            )}
          </TabsContent>

          {/* ── TO-BE MAP ───────────────────────────────────────────────────── */}
          <TabsContent value="tobe-map" className="mt-4 space-y-4">
            {tobeSteps.length === 0 ? (
              <Card>
                <CardContent className="py-16 text-center text-muted-foreground">
                  <GitMerge className="h-12 w-12 mx-auto mb-4 opacity-20" />
                  <p className="font-semibold text-lg mb-2">TO-BE map not yet generated</p>
                  <p className="text-sm mb-6 max-w-md mx-auto">
                    Actimise will design an optimised future-state from your AS-IS steps, diagnosis, and sector best practices — removing waste and surfacing automation.
                  </p>
                  {!isClient && (
                    <Button size="lg" onClick={generateTobeMap} disabled={generatingMap}>
                      <GitMerge className="h-4 w-4 mr-2" />
                      {generatingMap ? "Generating TO-BE map…" : "Generate Future State Map"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Top bar */}
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-4 text-sm text-muted-foreground flex-wrap">
                    <span className="font-medium text-foreground">{tobeSteps.length} steps</span>
                    <span>{tobeLanes} swim lane{tobeLanes !== 1 ? "s" : ""}</span>
                    {tobeAutoCount > 0 && <span className="text-purple-600 font-medium flex items-center gap-1"><Zap className="h-3.5 w-3.5" /> {tobeAutoCount} automated</span>}
                    {iterations.length > 0 && <span className="text-muted-foreground">{iterations.length} version{iterations.length !== 1 ? "s" : ""} saved</span>}
                  </div>
                  <div className="flex gap-2">
                    {iterations.length > 0 && (
                      <Button variant="outline" size="sm" onClick={() => setShowHistory(!showHistory)}>
                        <History className="h-4 w-4 mr-1.5" />
                        History
                      </Button>
                    )}
                    {!isClient && (
                      <Button variant="outline" size="sm" onClick={generateTobeMap} disabled={generatingMap}>
                        <RefreshCw className={cn("h-4 w-4 mr-1.5", generatingMap && "animate-spin")} />
                        Regenerate
                      </Button>
                    )}
                  </div>
                </div>

                <AiDraftBanner clientFacing />

                <div className="flex gap-4">
                  {/* Main map */}
                  <div className="flex-1 min-w-0 space-y-4">
                    <ProcessMapDiagram steps={tobeSteps} title="TO-BE Process Map" layer="tobe" />

                    {/* Process Breakdown */}
                    {(() => {
                      const asIsSysSet = new Set(asIsSteps.map((s: any) => s.systemTool).filter(Boolean).map((t: string) => t.toLowerCase()));
                      const contentSteps = tobeSteps.filter(s => s.stepType !== "start" && s.stepType !== "end");
                      if (contentSteps.length === 0) return null;

                      return (
                        <Card>
                          <CardHeader className="pb-3 cursor-pointer select-none" onClick={() => setShowBreakdown(b => !b)}>
                            <div className="flex items-center justify-between">
                              <div>
                                <CardTitle className="text-base flex items-center gap-2">
                                  <FileText className="h-4 w-4 text-primary" /> Process Walkthrough
                                </CardTitle>
                                <CardDescription className="text-xs mt-0.5">
                                  Step-by-step breakdown of how the future state process works — with systems and improvements
                                </CardDescription>
                              </div>
                              {showBreakdown ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                            </div>
                          </CardHeader>

                          {showBreakdown && (
                            <CardContent className="space-y-3 pt-0">
                              {contentSteps.map((step: any, idx: number) => {
                                const isAuto = step.isAutomationCandidate;
                                const isDecision = step.stepType === "decision";
                                const sysLabel = step.systemTool;
                                // Determine existing vs recommended
                                const sysType: "existing" | "recommended" | null = !sysLabel
                                  ? null
                                  : step.inputs === "suggested"
                                  ? "recommended"
                                  : step.inputs === "existing"
                                  ? "existing"
                                  : asIsSysSet.has(sysLabel.toLowerCase())
                                  ? "existing"
                                  : "recommended";

                                return (
                                  <div key={step.id} className={cn(
                                    "rounded-lg border p-4 space-y-3",
                                    isAuto && "border-purple-500/25 bg-purple-50 dark:bg-purple-500/10",
                                    isDecision && !isAuto && "border-amber-500/25 bg-amber-50 dark:bg-amber-500/10",
                                    !isAuto && !isDecision && "bg-muted/20"
                                  )}>
                                    {/* Header row */}
                                    <div className="flex items-start gap-3">
                                      <div className={cn(
                                        "shrink-0 w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center mt-0.5",
                                        isAuto ? "bg-purple-50 dark:bg-purple-500/20 " : "bg-primary/10 text-primary"
                                      )}>
                                        {idx + 1}
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <div className="flex flex-wrap items-center gap-2 mb-1">
                                          <p className="font-semibold text-sm">{step.stepName}</p>
                                          {isAuto && (
                                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/20  font-medium">
                                              <Zap className="h-3 w-3" /> Automated
                                            </span>
                                          )}
                                          {isDecision && (
                                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 font-medium">
                                              Decision Gate
                                            </span>
                                          )}
                                        </div>

                                        {/* Owner */}
                                        {(step.ownerRole || step.swimlane) && (
                                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
                                            <User className="h-3 w-3" />
                                            <span>{[step.swimlane, step.ownerRole].filter(Boolean).join(" · ")}</span>
                                          </div>
                                        )}

                                        {/* How it works */}
                                        {step.description && (
                                          <div className="space-y-1">
                                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">How it works</p>
                                            <p className="text-sm leading-relaxed">{step.description}</p>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {/* System + Improvement row */}
                                    <div className="flex flex-col gap-2 pl-10">
                                      {/* System */}
                                      {sysLabel && sysType && (
                                        <div className="flex items-center gap-2 flex-wrap">
                                          {sysType === "existing" ? (
                                            <Server className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                          ) : (
                                            <Sparkles className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                                          )}
                                          <span className="text-xs text-muted-foreground font-medium">
                                            {sysType === "existing" ? "System used:" : "Recommended system:"}
                                          </span>
                                          <span className={cn(
                                            "inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full font-medium border",
                                            sysType === "existing"
                                              ? "bg-muted text-foreground border"
                                              : "bg-blue-50 dark:bg-blue-500/10  border-blue-500/25"
                                          )}>
                                            {sysType === "recommended" && <Sparkles className="h-2.5 w-2.5" />}
                                            {sysLabel}
                                            {sysType === "recommended" && <span className="ml-0.5 text-blue-500">· New</span>}
                                          </span>
                                        </div>
                                      )}
                                      {!sysLabel && (
                                        <div className="flex items-center gap-2">
                                          <Database className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
                                          <span className="text-xs text-muted-foreground">No system required</span>
                                        </div>
                                      )}

                                      {/* Improvement note */}
                                      {step.painPoints && (
                                        <div className="flex items-start gap-2 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-500/20 rounded-md px-3 py-2">
                                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                          <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">{step.painPoints}</p>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}

                              {/* Systems summary */}
                              {(() => {
                                const existingSys = contentSteps.filter((s: any) => s.inputs === "existing" || (s.systemTool && asIsSysSet.has(s.systemTool.toLowerCase()))).map((s: any) => s.systemTool).filter(Boolean);
                                const newSys = contentSteps.filter((s: any) => s.inputs === "suggested" || (s.systemTool && !asIsSysSet.has(s.systemTool.toLowerCase()))).map((s: any) => s.systemTool).filter(Boolean);
                                const uniqExisting = [...new Set(existingSys)];
                                const uniqNew = [...new Set(newSys)];
                                if (!uniqExisting.length && !uniqNew.length) return null;
                                return (
                                  <div className="rounded-lg border bg-muted/20 p-4 space-y-3">
                                    <p className="text-sm font-semibold">Systems Summary</p>
                                    {uniqExisting.length > 0 && (
                                      <div>
                                        <p className="text-xs font-medium text-muted-foreground mb-1.5">Existing systems retained</p>
                                        <div className="flex flex-wrap gap-1.5">
                                          {uniqExisting.map(s => (
                                            <span key={s} className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-muted text-foreground border font-medium">
                                              <Server className="h-2.5 w-2.5" /> {s}
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                    {uniqNew.length > 0 && (
                                      <div>
                                        <p className="text-xs font-medium text-muted-foreground mb-1.5">Recommended new systems</p>
                                        <div className="flex flex-wrap gap-1.5">
                                          {uniqNew.map(s => (
                                            <span key={s} className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/10  border border-blue-500/25 font-medium">
                                              <Sparkles className="h-2.5 w-2.5" /> {s}
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </CardContent>
                          )}
                        </Card>
                      );
                    })()}

                    {/* AI Iteration panel — consultant/admin only */}
                    {!isClient && (
                      <Card className="border-dashed border-2 border-primary/30">
                        <CardHeader className="pb-3">
                          <CardTitle className="text-sm flex items-center gap-2">
                            <Wand2 className="h-4 w-4 text-primary" /> Refine Design
                          </CardTitle>
                          <CardDescription className="text-xs">
                            Tell Actimise how to improve this map — e.g. "Remove the approval gate", "Add a QA check after step 4", "Automate the data entry step"
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <Textarea
                            ref={iterInputRef}
                            placeholder="e.g. Remove the approval gate and route directly to fulfilment…"
                            value={instruction}
                            onChange={e => setInstruction(e.target.value)}
                            className="resize-none text-sm"
                            rows={3}
                            onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) iterateMap(); }}
                          />
                          <div className="flex items-center justify-between">
                            <p className="text-xs text-muted-foreground">⌘↵ to submit</p>
                            <Button size="sm" onClick={iterateMap} disabled={iterating || !instruction.trim()}>
                              <Wand2 className={cn("h-3.5 w-3.5 mr-1.5", iterating && "animate-spin")} />
                              {iterating ? "Refining…" : "Refine Map"}
                            </Button>
                          </div>

                          {/* Quick-fire suggestions */}
                          <div className="flex gap-2 flex-wrap pt-1">
                            {[
                              "Remove all bottlenecks",
                              "Add automated notifications",
                              "Eliminate rework loops",
                              "Add parallel processing",
                            ].map(suggestion => (
                              <button
                                key={suggestion}
                                onClick={() => setInstruction(suggestion)}
                                className="text-xs px-2.5 py-1 rounded-full border border-primary/20 text-primary/80 hover:bg-primary/5 transition-colors"
                              >
                                {suggestion}
                              </button>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  </div>

                  {/* Version History sidebar */}
                  {showHistory && iterations.length > 0 && (
                    <div className="w-72 shrink-0">
                      <Card className="h-fit sticky top-4">
                        <CardHeader className="pb-3">
                          <CardTitle className="text-sm flex items-center gap-2">
                            <History className="h-4 w-4" /> Version History
                          </CardTitle>
                          <CardDescription className="text-xs">{iterations.length} saved versions</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-2 max-h-[60vh] overflow-y-auto">
                          {[...iterations].reverse().map((iter: any) => {
                            const stats = iter.statsSummary as any;
                            return (
                              <div key={iter.id} className="p-3 border rounded-lg text-xs space-y-1.5">
                                <div className="flex items-start justify-between gap-1">
                                  <div>
                                    <p className="font-semibold text-sm leading-tight">{iter.label ?? `v${iter.versionNumber}`}</p>
                                    {iter.notes && <p className="text-muted-foreground mt-0.5 leading-snug">{iter.notes}</p>}
                                  </div>
                                </div>
                                {stats && (
                                  <div className="flex gap-3 text-muted-foreground">
                                    <span>{stats.stepsTotal} steps</span>
                                    {stats.autoCount > 0 && <span className="text-purple-600">⚡ {stats.autoCount}</span>}
                                  </div>
                                )}
                                {iter.prompt && (
                                  <p className="italic text-muted-foreground truncate" title={iter.prompt}>"{iter.prompt}"</p>
                                )}
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="w-full h-7 text-xs"
                                  onClick={() => restoreIteration(iter.id, iter.label ?? `v${iter.versionNumber}`)}
                                >
                                  <RotateCcw className="h-3 w-3 mr-1" /> Restore
                                </Button>
                              </div>
                            );
                          })}
                        </CardContent>
                      </Card>
                    </div>
                  )}
                </div>
              </>
            )}
          </TabsContent>

          {/* ── SOP TAB ─────────────────────────────────────────────────────── */}
          <TabsContent value="sop" className="mt-4 space-y-4">

            {/* Toolbar */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold">Standard Operating Procedure</h2>
                <p className="text-sm text-muted-foreground">
                  Generated from your TO-BE process map. Print or save as PDF to distribute to your team.
                </p>
              </div>
              <div className="flex gap-2">
                {sop && (
                  <Button variant="outline" onClick={printSop} size="sm">
                    <Printer className="h-4 w-4 mr-2" /> Print / Export PDF
                  </Button>
                )}
                {!isClient && (
                  <Button onClick={generateSop} disabled={generatingSop} size="sm">
                    <RefreshCw className={cn("h-4 w-4 mr-2", generatingSop && "animate-spin")} />
                    {generatingSop ? "Generating SOP..." : sop ? "Regenerate" : "Generate SOP"}
                  </Button>
                )}
              </div>
            </div>

            {!sop && !generatingSop && (
              <Card>
                <CardContent className="py-16 text-center text-muted-foreground">
                  <ClipboardList className="h-12 w-12 mx-auto mb-4 opacity-30" />
                  <p className="font-semibold text-lg mb-2">No SOP yet</p>
                  <p className="text-sm mb-6 max-w-md mx-auto">
                    First generate your TO-BE map in the previous tab, then generate the SOP here. Actimise will write step-by-step staff instructions from your future process.
                  </p>
                  {!isClient && (
                    <Button size="lg" onClick={generateSop} disabled={generatingSop}>
                      {generatingSop ? "Writing SOP..." : "Generate SOP"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}

            {generatingSop && (
              <Card>
                <CardContent className="py-16 text-center text-muted-foreground">
                  <RefreshCw className="h-8 w-8 mx-auto mb-4 animate-spin opacity-60" />
                  <p className="font-semibold">Writing your SOP...</p>
                  <p className="text-sm mt-1">Actimise is translating your TO-BE process into staff-ready instructions.</p>
                </CardContent>
              </Card>
            )}

            {sop && !generatingSop && (() => {
              const sopSteps: any[] = Array.isArray(sop.steps) ? sop.steps : [];
              return (
                <div id="sop-print-root">
                  {/* ── SOP Document ── */}
                  <div className="border rounded-lg overflow-hidden shadow-sm bg-card">

                    {/* Title header — green banner */}
                    <div className="bg-[#5a7a3a] text-white text-center py-4 px-6">
                      <h1 className="text-xl font-bold tracking-wide">Standard Operating Procedure</h1>
                      <p className="text-sm mt-1 font-medium text-white/90">{sop.processName}</p>
                    </div>

                    {/* Metadata table */}
                    <div className="border-b">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-muted/50 border-b">
                            <th className="text-left px-4 py-2 font-semibold border-r w-1/4">Process Name</th>
                            <th className="text-left px-4 py-2 font-semibold border-r w-1/4">Author</th>
                            <th className="text-left px-4 py-2 font-semibold border-r w-1/4">Approved Date</th>
                            <th className="text-left px-4 py-2 font-semibold w-1/4">Department</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="px-4 py-2 border-r">{sop.processName}</td>
                            <td className="px-4 py-2 border-r text-muted-foreground">{sop.author ?? "—"}</td>
                            <td className="px-4 py-2 border-r">{sop.approvedDate ?? "—"}</td>
                            <td className="px-4 py-2">{sop.department ?? "—"}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* SOP Goal */}
                    {sop.sopGoal && (
                      <div className="border-b">
                        <div className="bg-muted/50 px-4 py-2 border-b">
                          <p className="font-semibold text-sm">SOP Goal</p>
                        </div>
                        <div className="px-4 py-3">
                          <p className="text-sm leading-relaxed">{sop.sopGoal}</p>
                        </div>
                      </div>
                    )}

                    {/* Steps table */}
                    <div className="border-b">
                      <div className="bg-muted/50 px-4 py-2 border-b text-center">
                        <p className="font-semibold text-sm">Standard Procedure — {sop.processName}</p>
                      </div>
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-muted/30 border-b">
                            <th className="text-left px-4 py-2 font-semibold border-r w-24">Step</th>
                            <th className="text-left px-4 py-2 font-semibold">Instructions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sopSteps.map((step: any, idx: number) => (
                            <tr key={idx} className={cn("border-b", idx % 2 === 0 ? "bg-card" : "bg-muted/20")}>
                              <td className="px-4 py-3 border-r align-top">
                                <div className="space-y-1.5">
                                  <p className="font-semibold text-xs whitespace-nowrap">Step {step.stepNumber ?? idx + 1}</p>
                                  {step.role && (
                                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                      <User className="h-2.5 w-2.5 shrink-0" />
                                      <span className="leading-tight">{step.role}</span>
                                    </div>
                                  )}
                                  {step.system && (
                                    <div className="flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400">
                                      <Server className="h-2.5 w-2.5 shrink-0" />
                                      <span className="leading-tight">{step.system}</span>
                                    </div>
                                  )}
                                  {step.isAutomated && (
                                    <span className="inline-flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:text-purple-400 font-medium">
                                      <Zap className="h-2.5 w-2.5" /> Auto
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3 align-top">
                                <p className="font-semibold text-sm mb-1.5">{step.title}</p>
                                <p className="text-sm leading-relaxed text-foreground/80">{step.description}</p>
                                {step.warning && (
                                  <div className="mt-2 flex items-start gap-1.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-500/20 rounded px-2.5 py-1.5">
                                    <TriangleAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                    <p className="text-xs text-amber-800 dark:text-amber-300 leading-snug"><strong>Note:</strong> {step.warning}</p>
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Notes */}
                    {sop.notes && (
                      <div className="px-4 py-4">
                        <p className="font-semibold text-sm mb-2">Notes</p>
                        <div className="text-sm text-foreground/80 space-y-1 leading-relaxed">
                          {sop.notes.split("\n").map((line: string, i: number) => (
                            <p key={i}>{line}</p>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Version footer */}
                    <div className="bg-muted/30 border-t px-4 py-2 flex items-center justify-between text-xs text-muted-foreground">
                      <span>Version {sop.version}</span>
                      <span>Actimise draft — review before distributing to staff</span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </TabsContent>

        </Tabs>

        {/* Phase approval */}
        <PhaseApprovalCard engId={engId} phase={4} className="mt-6" />
      </div>
    </PortalEngagementLayout>
  );
}
