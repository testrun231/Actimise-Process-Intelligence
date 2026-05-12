import { useState, useEffect, useRef } from "react";
import { useGeneration } from "@/context/generation";
import { EngagementLayout } from "@/components/EngagementLayout";
import { PhaseClientVisibilityPanel } from "@/components/PhaseClientVisibilityPanel";
import { SmartNextStep } from "@/components/SmartNextStep";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { StalenessAlert } from "@/components/StalenessAlert";
import { MarkdownContent } from "@/components/MarkdownContent";
import { ProcessMapDiagram, type ProcessGraphEdge } from "@/components/ProcessMapDiagram";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, ApiError } from "@/lib/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Play, ChevronRight, Lightbulb, Monitor, Users, AlertTriangle,
  GitMerge, Wand2, History, RotateCcw, Zap, TrendingUp, Clock,
  CheckCircle2, ArrowRight, Target, Cpu, AlertCircle, Globe,
  Building2, BarChart3, Star, Search, ExternalLink, Layers, Loader2, EyeOff, Pencil, X,
  Trash2, Plus, RefreshCw, LayoutGrid, List, ThumbsUp, ThumbsDown, Minus, XCircle,
  ClipboardList, FileText, Printer, Server, User, TriangleAlert
} from "lucide-react";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";
import { TraceabilityPanel } from "@/components/TraceabilityPanel";
import { AnnotationButton } from "@/components/AnnotationButton";
import { useGetEngagement } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { ConsultantAssistPanel } from "@/components/ConsultantAssistPanel";
import { printDesignSop } from "@/lib/print-sop";

function parseListField(s: string): string[] {
  if (!s) return [];
  const t = s.trim();
  if (t.startsWith("[")) {
    try { const a = JSON.parse(t); if (Array.isArray(a)) return a.map(String).filter(Boolean); } catch {}
  }
  if (t.startsWith("{") && t.endsWith("}")) {
    const inner = t.slice(1, -1);
    const items = inner.match(/"[^"]*"|[^,]+/g) ?? [];
    return items.map(x => x.trim().replace(/^"|"$/g, "")).filter(Boolean);
  }
  return t.split(/,\s*/).filter(Boolean);
}

function normaliseMitigations(s: string): string {
  const items = parseListField(s);
  if (items.length <= 1 && !s.startsWith("{") && !s.startsWith("[")) return s;
  return items.map(x => x.startsWith("- ") ? x : `- ${x}`).join("\n");
}

interface Props { params: { engId: string } }

const PRIORITY_COLORS: Record<string, string> = {
  high: "bg-red-100 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30",
  medium: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  low: "bg-green-100 text-green-800 dark:text-green-300 border-green-200 dark:border-green-500/30",
};

const EFFORT_COLORS: Record<string, string> = {
  low: "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400",
  medium: "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400",
  high: "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400",
};

const IMPACT_COLORS: Record<string, string> = {
  high: "bg-blue-100 text-blue-800 dark:text-blue-300",
  medium: "bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400",
  low: "bg-slate-50 dark:bg-muted/30 text-slate-600",
};

const CATEGORY_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  automation:    { label: "Automation",    color: "bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300", icon: <Zap className="h-3 w-3" /> },
  elimination:   { label: "Elimination",   color: "bg-red-100 text-red-700 dark:text-red-400",       icon: <AlertCircle className="h-3 w-3" /> },
  consolidation: { label: "Consolidation", color: "bg-orange-100 text-orange-800 dark:text-orange-300", icon: <GitMerge className="h-3 w-3" /> },
  resequence:    { label: "Resequence",    color: "bg-cyan-100 text-cyan-800",     icon: <ArrowRight className="h-3 w-3" /> },
  digitise:      { label: "Digitise",      color: "bg-blue-100 text-blue-800 dark:text-blue-300",     icon: <Cpu className="h-3 w-3" /> },
  governance:    { label: "Governance",    color: "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300",   icon: <Target className="h-3 w-3" /> },
  standardise:   { label: "Standardise",   color: "bg-teal-100 text-teal-800 dark:text-teal-300",     icon: <CheckCircle2 className="h-3 w-3" /> },
};

export default function DesignPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data: _engagementQuery } = useGetEngagement(engId);
  const iterInputRef = useRef<HTMLTextAreaElement>(null);

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState<string | null>(null);
  const { start: genStart, finish: genFinish, isActive: genActive, subscribe: genSubscribe } = useGeneration();
  const genKey = `console:${engId}:design`;
  const [advancing, setAdvancing] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [gateBlocked, setGateBlocked] = useState<{ reasons: string[]; actions: string[] } | null>(null);
  const [overriding, setOverriding] = useState(false);
  const [asiSteps, setAsiSteps] = useState<any[]>([]);
  const [tobeSteps, setTobeSteps] = useState<any[]>([]);
  const [tobeGraphEdges, setTobeGraphEdges] = useState<ProcessGraphEdge[]>([]);
  const [iterations, setIterations] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [iterating, setIterating] = useState(false);
  const [currentPhase, setCurrentPhase] = useState<number | null>(null);
  const [engagement, setEngagement] = useState<any>(null);
  const [options, setOptions] = useState<{ lean: any; practical: any; optimal: any }>({ lean: null, practical: null, optimal: null });
  const [activeOption, setActiveOption] = useState<"lean" | "practical" | "optimal">("lean");
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [clientPreference, setClientPreference] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);
  const [editingMiField, setEditingMiField] = useState<string | null>(null);
  const [miEditDraft, setMiEditDraft] = useState("");
  const [savingMiField, setSavingMiField] = useState(false);
  const [editingTobeStep, setEditingTobeStep] = useState<number | null>(null);
  const [tobeStepDraft, setTobeStepDraft] = useState<{ stepName: string; description: string }>({ stepName: "", description: "" });
  const [savingTobeStep, setSavingTobeStep] = useState(false);
  const [tobeManuallyModified, setTobeManuallyModified] = useState(false);
  const [addingTobeStep, setAddingTobeStep] = useState(false);
  const [deletingTobeStepId, setDeletingTobeStepId] = useState<number | null>(null);
  const [syncingAi, setSyncingAi] = useState(false);
  const [editingRec, setEditingRec] = useState<any | null>(null);
  const [editRecForm, setEditRecForm] = useState<Record<string, string>>({});
  const [savingRec, setSavingRec] = useState(false);
  const [showAddRecDialog, setShowAddRecDialog] = useState(false);
  const [addRecForm, setAddRecForm] = useState({ title: "", description: "", priority: "medium", effort: "medium", impact: "medium", expectedBenefit: "" });
  const [designPackageStatus, setDesignPackageStatus] = useState<any>(null);

  // 3A/3B/3C new state
  const [rootCauses, setRootCauses] = useState<any[]>([]);
  const [recViewMode, setRecViewMode] = useState<"list" | "matrix">("list");
  const [clientFlaggedOnly, setClientFlaggedOnly] = useState(false);

  // SOP state
  const [sop, setSop] = useState<any>(null);
  const sopKey = `console:${engId}:design:sop`;
  const generatingSop = genActive(sopKey);

  const openEditRec = (r: any) => {
    setEditRecForm({ title: r.title ?? "", description: r.description ?? "", priority: r.priority ?? "medium", effort: r.effort ?? "medium", impact: r.impact ?? "medium", expectedBenefit: r.expectedBenefit ?? "" });
    setEditingRec(r);
  };
  const saveEditRec = async () => {
    if (!editingRec) return;
    setSavingRec(true);
    try {
      await apiFetch(`/design/${engId}/recommendations/${editingRec.id}`, token, { method: "PATCH", body: JSON.stringify(editRecForm) });
      setEditingRec(null);
      loadAll();
    } finally { setSavingRec(false); }
  };
  const deleteRec = async (id: number) => {
    if (!confirm("Delete this recommendation?")) return;
    await apiFetch(`/design/${engId}/recommendations/${id}`, token, { method: "DELETE" });
    loadAll();
  };
  const saveNewRec = async () => {
    if (!addRecForm.title.trim()) return;
    setSavingRec(true);
    try {
      await apiFetch(`/design/${engId}/recommendations`, token, { method: "POST", body: JSON.stringify(addRecForm) });
      setShowAddRecDialog(false);
      setAddRecForm({ title: "", description: "", priority: "medium", effort: "medium", impact: "medium", expectedBenefit: "" });
      loadAll();
    } finally { setSavingRec(false); }
  };

  const loadTobeGraph = async () => {
    try {
      const graph = await apiFetch<{ edges: ProcessGraphEdge[] }>(`/capture/${engId}/process-graph?layer=tobe`, token);
      setTobeGraphEdges(graph?.edges ?? []);
    } catch {
      setTobeGraphEdges([]);
    }
  };

  const loadAll = async () => {
    try {
      const [d, mapData, eng, opts, stepsData, rcData, approachData, sopData, graphData] = await Promise.all([
        apiFetch<any>(`/design/${engId}`, token),
        apiFetch<any>(`/design/${engId}/tobe-map`, token).catch(() => ({ steps: [], iterations: [] })),
        apiFetch<any>(`/engagements/${engId}`, token).catch(() => null),
        apiFetch<any>(`/design/${engId}/tobe-map/options`, token).catch(() => ({ lean: null, practical: null, optimal: null })),
        apiFetch<any>(`/capture/${engId}/steps`, token).catch(() => []),
        apiFetch<any>(`/analysis/${engId}/root-causes`, token).catch(() => []),
        apiFetch<any>(`/design/${engId}/selected-approach`, token).catch(() => null),
        apiFetch<any>(`/design/${engId}/sop`, token).catch(() => null),
        apiFetch<{ edges: ProcessGraphEdge[] }>(`/capture/${engId}/process-graph?layer=tobe`, token).catch(() => ({ edges: [] })),
      ]);
      setData(d);
      setTobeSteps(mapData?.steps ?? []);
      setIterations(mapData?.iterations ?? []);
      setAsiSteps(Array.isArray(stepsData) ? stepsData : (stepsData?.steps ?? []));
      setRootCauses(Array.isArray(rcData) ? rcData : []);
      if (eng?.currentPhase) setCurrentPhase(eng.currentPhase);
      if (eng) setEngagement(eng);
      setOptions(opts ?? { lean: null, practical: null, optimal: null });
      if (d?.selectedApproach) setSelectedApproach(d.selectedApproach as ApproachType);
      if (d?.generatedWithApproach) setGeneratedWithApproach(d.generatedWithApproach as ApproachType);
      if (approachData?.clientApproachPreference) setClientPreference(approachData.clientApproachPreference as ApproachType);
      setSop(sopData);
      setTobeGraphEdges(graphData?.edges ?? []);
    } finally { setLoading(false); }
  };

  const generateSop = async () => {
    genStart(sopKey, "design", "SOP");
    try {
      const result = await apiFetch<any>(`/design/${engId}/sop/generate`, token, { method: "POST" });
      setSop(result);
      toast({ title: "SOP generated" });
    } catch (err: any) {
      toast({ title: "SOP generation failed", description: err.message, variant: "destructive" });
    } finally { genFinish(sopKey); }
  };

  const printSop = () => { if (sop) printDesignSop(sop); };

  useEffect(() => { loadAll(); }, [engId, token]);

  useEffect(() => {
    if (genActive(genKey)) {
      setGenerating("active");
      return genSubscribe(genKey, () => { setGenerating(null); loadAll(); });
    }
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const generate = async (type: string) => {
    setGenerating(type);
    genStart(genKey, "design", type === "recommendations" ? "Design Package" : type.charAt(0).toUpperCase() + type.slice(1));
    try {
      const endpoints: Record<string, string> = {
        recommendations: `/design/${engId}/design-package/generate`,
        raci: `/design/${engId}/raci/generate`,
        changeImpact: `/design/${engId}/change-impact/generate`,
        marketIntelligence: `/design/${engId}/market-intelligence/generate`,
      };
      const result = await apiFetch<any>(endpoints[type], token, { method: "POST" });
      if (type === "recommendations") {
        setDesignPackageStatus(result);
        setData((prev: any) => ({
          ...(prev ?? {}),
          recommendations: result?.recommendations ?? prev?.recommendations ?? [],
          techRecommendations: result?.techRecommendations ?? prev?.techRecommendations ?? [],
          raciMatrix: result?.raciMatrix ?? prev?.raciMatrix ?? [],
          changeImpacts: result?.changeImpacts ?? prev?.changeImpacts ?? [],
          marketIntelligence: result?.marketIntelligence ?? prev?.marketIntelligence ?? null,
          selectedApproach: result?.selectedApproach ?? prev?.selectedApproach ?? selectedApproach,
          generatedWithApproach: result?.selectedApproach ?? prev?.generatedWithApproach ?? selectedApproach,
        }));
        if (Array.isArray(result?.tobeMap?.steps)) setTobeSteps(result.tobeMap.steps);
        if (result?.sop !== undefined) setSop(result.sop);
        if (result?.selectedApproach) setGeneratedWithApproach(result.selectedApproach as ApproachType);
        toast({
          title: result?.status === "complete" ? "Design package generated" : "Design package partially generated",
          description: result?.blockers?.length ? `Needs attention: ${result.blockers.join(", ")}` : "Recommendations and design artefacts are ready to review.",
        });
      } else {
        toast({ title: "Generated successfully" });
      }
      await loadAll();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(null); genFinish(genKey); }
  };

  const generateTobeMap = async () => {
    setGenerating("tobeMap");
    genStart(genKey, "design", "TO-BE Map");
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/generate`, token, { method: "POST" });
      setTobeSteps(result?.steps ?? []);
      setIterations(result?.iterations ?? []);
      await loadTobeGraph();
      toast({ title: "TO-BE map generated" });
    } catch (err: any) {
      toast({ title: "TO-BE map failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(null); genFinish(genKey); }
  };

  const generateOption = async (optionType: "lean" | "practical" | "optimal") => {
    setGenerating(`option-${optionType}`);
    genStart(genKey, "design", `${optionType.charAt(0).toUpperCase() + optionType.slice(1)} Option`);
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/generate-option`, token, {
        method: "POST",
        body: JSON.stringify({ optionType }),
      });
      setOptions(prev => ({ ...prev, [optionType]: result }));
      toast({ title: `${optionType.charAt(0).toUpperCase() + optionType.slice(1)} option generated` });
    } catch (err: any) {
      toast({ title: "Option generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(null); genFinish(genKey); }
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
      setTobeManuallyModified(false);
      await loadTobeGraph();
      toast({ title: "Map refined" });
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
      await loadTobeGraph();
      toast({ title: "Version restored", description: label });
    } catch (err: any) {
      toast({ title: "Restore failed", description: err.message, variant: "destructive" });
    }
  };

  const saveTobeStep = async (stepId: number) => {
    setSavingTobeStep(true);
    try {
      await apiFetch(`/capture/${engId}/steps/${stepId}`, token, {
        method: "PATCH",
        body: JSON.stringify({ stepName: tobeStepDraft.stepName, description: tobeStepDraft.description }),
      });
      setTobeSteps(prev => prev.map(s => s.id === stepId ? { ...s, stepName: tobeStepDraft.stepName, description: tobeStepDraft.description } : s));
      setEditingTobeStep(null);
      setTobeManuallyModified(true);
      await loadTobeGraph();
      toast({ title: "Step saved" });
    } catch (err: any) {
      toast({ title: "Failed to save step", description: err.message, variant: "destructive" });
    } finally { setSavingTobeStep(false); }
  };

  const addTobeStep = async () => {
    setAddingTobeStep(true);
    try {
      const newStep = await apiFetch<any>(`/design/${engId}/tobe-map/steps`, token, {
        method: "POST",
        body: JSON.stringify({ stepName: "New Step", description: "" }),
      });
      setTobeSteps(prev => [...prev, newStep]);
      setTobeManuallyModified(true);
      setEditingTobeStep(newStep.id);
      setTobeStepDraft({ stepName: "New Step", description: "" });
      await loadTobeGraph();
      toast({ title: "Step added", description: "Rename it and save, then sync AI when done." });
    } catch (err: any) {
      toast({ title: "Failed to add step", description: err.message, variant: "destructive" });
    } finally { setAddingTobeStep(false); }
  };

  const deleteTobeStep = async (stepId: number) => {
    setDeletingTobeStepId(stepId);
    try {
      await apiFetch(`/design/${engId}/tobe-map/steps/${stepId}`, token, { method: "DELETE" });
      setTobeSteps(prev => prev.filter(s => s.id !== stepId));
      setTobeManuallyModified(true);
      await loadTobeGraph();
      toast({ title: "Step removed" });
    } catch (err: any) {
      toast({ title: "Failed to remove step", description: err.message, variant: "destructive" });
    } finally { setDeletingTobeStepId(null); }
  };

  const syncAiWithManualChanges = async () => {
    const stepList = tobeSteps.map((s, i) => `${i + 1}. ${s.stepName}`).join("\n");
    const syncInstruction = `The TO-BE process map has been manually updated. The current confirmed steps are:\n${stepList}\n\nPlease review the entire TO-BE process map and ensure it is internally consistent. Do not change the step names or order — only adjust descriptions and properties to reflect the confirmed step list. Return the steps as-is with any corrected descriptions.`;
    setSyncingAi(true);
    setInstruction(syncInstruction);
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/iterate`, token, {
        method: "POST",
        body: JSON.stringify({ instruction: syncInstruction }),
      });
      if (result?.steps) setTobeSteps(result.steps);
      if (result?.iteration) setIterations(prev => [...prev, result.iteration]);
      setTobeManuallyModified(false);
      setInstruction("");
      await loadTobeGraph();
      toast({ title: "AI synced", description: "Recommendations and map updated to reflect your manual changes." });
    } catch (err: any) {
      toast({ title: "AI sync failed", description: err.message, variant: "destructive" });
    } finally { setSyncingAi(false); }
  };

  const saveMiField = async (field: string) => {
    setSavingMiField(true);
    try {
      const updated = await apiFetch<any>(`/design/${engId}/market-intelligence`, token, {
        method: "PATCH",
        body: JSON.stringify({ [field]: miEditDraft }),
      });
      setData((d: any) => ({ ...d, marketIntelligence: { ...(d?.marketIntelligence ?? {}), ...updated } }));
      setEditingMiField(null);
      toast({ title: "Saved" });
    } catch (err: any) {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    } finally { setSavingMiField(false); }
  };

  const selectApproach = async (approach: ApproachType) => {
    setSavingApproach(true);
    try {
      await apiFetch(`/design/${engId}/selected-approach`, token, {
        method: "PATCH",
        body: JSON.stringify({ selectedApproach: approach }),
      });
      setSelectedApproach(approach);
      toast({ title: `${approach.charAt(0).toUpperCase() + approach.slice(1)} approach selected` });
    } catch (err: any) {
      toast({ title: "Failed to save approach", description: err.message, variant: "destructive" });
    } finally { setSavingApproach(false); }
  };

  const advancePhase = async (override = false) => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, {
        method: "POST",
        body: override ? JSON.stringify({ override: true }) : undefined,
      });
      setGateBlocked(null);
      setLocation(`/console/engagement/${engId}/plan`);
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

  const releaseToClient = async () => {
    setReleasing(true);
    try {
      await apiFetch(`/engagements/${engId}/release-phase-to-client`, token, { method: "POST" });
      toast({ title: "Phase released", description: "Design phase is now visible to the client." });
      await loadAll();
    } catch (err: any) {
      toast({ title: err.message || "Already released", variant: "destructive" });
    } finally { setReleasing(false); }
  };

  const [revoking, setRevoking] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [confirmRevert, setConfirmRevert] = useState(false);
  const revokeFromClient = async () => {
    setRevoking(true);
    try {
      await apiFetch(`/engagements/${engId}/revoke-phase-from-client`, token, { method: "POST" });
      toast({ title: "Phase pulled back", description: "Design phase is no longer visible to the client." });
      await loadAll();
    } catch (err: any) {
      toast({ title: err.message || "Could not pull back", variant: "destructive" });
    } finally { setRevoking(false); }
  };
  const revertPhase = async () => {
    setReverting(true);
    try {
      await apiFetch(`/engagements/${engId}/revert-phase`, token, { method: "POST" });
      toast({ title: "Phase reverted", description: "Engagement moved back to Design." });
      setConfirmRevert(false);
      await loadAll();
    } catch (err: any) {
      toast({ title: "Failed to revert", description: err.message, variant: "destructive" });
    } finally { setReverting(false); }
  };

  const recommendations = data?.recommendations ?? [];
  const techRecs = data?.techRecommendations ?? [];
  const raciMatrix = data?.raciMatrix ?? [];
  const changeImpacts = data?.changeImpacts ?? [];
  const marketIntelligence = data?.marketIntelligence ?? null;
  const tobeAutoCount = tobeSteps.filter(s => s.isAutomationCandidate).length;
  const tobeEdgeSummary = tobeGraphEdges.reduce((acc, edge) => {
    const path = String(edge.pathType ?? "main").toLowerCase();
    if (path.includes("exception")) acc.exception += 1;
    else if (path.includes("rework") || String(edge.edgeType ?? "").toLowerCase().includes("loop")) acc.rework += 1;
    else if (path.includes("drop")) acc.dropoff += 1;
    else if (path.includes("escal")) acc.escalation += 1;
    else acc.main += 1;
    return acc;
  }, { main: 0, exception: 0, rework: 0, escalation: 0, dropoff: 0 });
  const asisHasExceptionEvidence = asiSteps.some((step: any) => {
    const text = `${step.stepName ?? ""} ${step.description ?? ""} ${step.pathType ?? ""} ${step.exceptions ?? ""}`.toLowerCase();
    return Boolean(step.isRework || step.exceptions || /exception|rework|drop|missing|edd|escalat|chase|waiting|no response/.test(text));
  });
  const tobeHasBranchEdges = tobeEdgeSummary.exception + tobeEdgeSummary.rework + tobeEdgeSummary.escalation + tobeEdgeSummary.dropoff > 0;
  const designPackageReadiness = [
    { key: "recommendations", label: "Recommendations", count: recommendations.length, ready: recommendations.length > 0, note: "process, governance, people and automation actions" },
    { key: "technology", label: "Technology", count: techRecs.length, ready: selectedApproach === "lean" ? true : techRecs.length > 0, note: selectedApproach === "lean" ? "optional for Lean" : "proportionate tooling options" },
    { key: "market", label: "Market context", count: marketIntelligence ? 1 : 0, ready: !!marketIntelligence, note: "evidence-safe industry context" },
    { key: "raci", label: "RACI", count: raciMatrix.length, ready: raciMatrix.length > 0, note: "roles and ownership" },
    { key: "change", label: "Change impact", count: changeImpacts.length, ready: changeImpacts.length > 0, note: "people, process and governance impacts" },
    { key: "tobe", label: "TO-BE map", count: tobeSteps.length, ready: tobeSteps.length > 0, note: "future-state flow" },
    { key: "sop", label: "SOP", count: sop ? 1 : 0, ready: !!sop, note: tobeSteps.length === 0 ? "needs TO-BE map first" : "staff-ready procedure" },
  ];
  const designPackageReadyCount = designPackageReadiness.filter(s => s.ready).length;

  if (loading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 4: Design" phaseKey="design">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 4: Design" phaseKey="design">
      <div className="space-y-4">
        <StalenessAlert engagementId={engId} phase="design" />

        {/* ── Programme Approach ── */}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Programme Approach</p>
          {selectedApproach && generatedWithApproach && generatedWithApproach !== selectedApproach && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>
                Content was generated using the <strong className="capitalize">{generatedWithApproach}</strong> approach, but you have now selected <strong className="capitalize">{selectedApproach}</strong>.
                Regenerate recommendations to apply the updated approach.
              </span>
            </div>
          )}
          <ProgrammeApproach
            phase="design"
            selectedApproach={selectedApproach}
            onSelect={selectApproach}
            clientPreference={clientPreference}
            saving={savingApproach}
          />
        </div>

        <PhaseClientVisibilityPanel phase="design" engId={engId} compact />

        <SmartNextStep
          phaseKey="design"
          steps={[
            {
              id: "no-recommendations",
              condition: recommendations.length === 0,
              emoji: "💡",
              priority: "urgent",
              title: "Generate your full design package",
              description: "This phase designs the improved version of your process. Start by clicking 'Generate full design package' — Actimise will produce recommendations, ownership, change impact, market context, TO-BE flow and SOP drafts from the evidence captured so far.",
              tip: "The package is grouped into process, technology, people, governance and implementation artefacts. You can edit or regenerate any section.",
            },
            {
              id: "no-tobe-map",
              condition: recommendations.length > 0 && tobeSteps.length === 0,
              emoji: "🗺️",
              title: "Complete the remaining design artefacts",
              description: `You have ${recommendations.length} recommendation${recommendations.length === 1 ? "" : "s"}. Use Generate full design package again to repair missing sections, or switch to the TO-BE Map tab for a targeted map generation.`,
            },
            {
              id: "all-done",
              condition: recommendations.length > 0 && tobeSteps.length > 0,
              emoji: "✅",
              title: "Design phase looking great!",
              description: `You have ${recommendations.length} recommendation${recommendations.length === 1 ? "" : "s"} and a TO-BE process map. Review them, then advance to the Plan phase.`,
            },
          ]}
        />
        <Card className="border-primary/20">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" /> Design package status
                </CardTitle>
                <CardDescription>
                  {designPackageReadyCount} of {designPackageReadiness.length} sections ready for the selected <span className="capitalize">{selectedApproach}</span> approach.
                  {designPackageStatus?.status && <span className="ml-1">Last generation: {designPackageStatus.status}.</span>}
                </CardDescription>
              </div>
              <Button onClick={() => generate("recommendations")} disabled={!!generating} className="shrink-0">
                <Play className={cn("h-4 w-4 mr-2", generating === "recommendations" && "animate-pulse")} />
                {generating === "recommendations" ? "Generating package..." : "Generate full design package"}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {designPackageReadiness.map(section => (
                <div
                  key={section.key}
                  className={cn(
                    "rounded-lg border p-3 min-h-[86px]",
                    section.ready
                      ? "bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25"
                      : "bg-muted/30 border-border"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold leading-tight">{section.label}</p>
                      <p className="text-xs text-muted-foreground mt-1 leading-snug">{section.note}</p>
                    </div>
                    {section.ready
                      ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                      : <AlertCircle className="h-4 w-4 text-amber-500 shrink-0" />}
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    {section.ready ? `${section.count} item${section.count === 1 ? "" : "s"} ready` : "Missing or awaiting prerequisite"}
                  </p>
                </div>
              ))}
            </div>
            {designPackageStatus?.blockers?.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                Needs attention: {designPackageStatus.blockers.join(", ")}
              </div>
            )}
          </CardContent>
        </Card>
        <Tabs defaultValue="recommendations">
          <TabsList>
            <TabsTrigger value="recommendations">
              Recommendations
              {recommendations.length > 0 && <span className="ml-1.5 text-xs bg-primary/10 text-primary rounded-full px-1.5">{recommendations.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="tech">Technology</TabsTrigger>
            <TabsTrigger value="market" className="gap-1">
              <Globe className="h-3.5 w-3.5" />Market Intelligence
            </TabsTrigger>
            <TabsTrigger value="raci">RACI Matrix</TabsTrigger>
            <TabsTrigger value="change">Change Impact</TabsTrigger>
            <TabsTrigger value="delta" className="gap-1.5">
              <TrendingUp className="h-3.5 w-3.5" />AS-IS vs TO-BE
            </TabsTrigger>
            <TabsTrigger value="tobe" className="gap-1.5">
              <GitMerge className="h-3.5 w-3.5" />TO-BE Map
              {tobeSteps.length > 0 && <span className="ml-1 text-xs bg-primary/10 text-primary rounded-full px-1.5">{tobeSteps.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="sop" className="gap-1.5">
              <ClipboardList className="h-3.5 w-3.5" />SOP
              {sop && <span className="ml-1 text-xs bg-green-100 text-green-700 dark:text-green-400 rounded-full px-1.5">v{sop.version}</span>}
            </TabsTrigger>
          </TabsList>

          {/* ── RECOMMENDATIONS ─────────────────────────────────────────────── */}
          <TabsContent value="recommendations" className="mt-4 space-y-4">
            <div className="flex justify-between items-center gap-2 flex-wrap">
              <p className="text-sm text-muted-foreground">AI-generated process improvement recommendations</p>
              <div className="flex gap-2 shrink-0 flex-wrap">
                {recommendations.length > 0 && (
                  <>
                    <button
                      onClick={() => setClientFlaggedOnly(v => !v)}
                      className={cn("h-8 text-xs px-2.5 rounded-md border font-medium flex items-center gap-1.5 transition-colors",
                        clientFlaggedOnly ? "bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-500/20 dark:border-amber-500/40 dark:text-amber-300" : "border-input bg-background text-muted-foreground hover:text-foreground")}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />Client-flagged only
                    </button>
                    <div className="flex border border-input rounded-md overflow-hidden h-8">
                      <button onClick={() => setRecViewMode("list")} className={cn("px-2.5 flex items-center gap-1 text-xs transition-colors", recViewMode === "list" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground")}><List className="h-3.5 w-3.5" /></button>
                      <button onClick={() => setRecViewMode("matrix")} className={cn("px-2.5 flex items-center gap-1 text-xs transition-colors", recViewMode === "matrix" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground")}><LayoutGrid className="h-3.5 w-3.5" /></button>
                    </div>
                  </>
                )}
                <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => setShowAddRecDialog(true)}>
                  <Plus className="h-3.5 w-3.5" />Add
                </Button>
                <Button size="sm" onClick={() => generate("recommendations")} disabled={!!generating}>
                  <Play className={cn("h-4 w-4 mr-2", generating === "recommendations" && "animate-pulse")} />
                  {generating === "recommendations" ? "Generating package..." : recommendations.length ? "Repair package" : "Generate full package"}
                </Button>
              </div>
            </div>
            {recommendations.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Lightbulb className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No recommendations yet. Complete the Diagnose phase first, then generate the full Design package.</p>
              </div>
            ) : (() => {
              const blockedRecs = recommendations.filter((r: any) => r.clientApprovalStatus === "blocked");
              const displayRecs = clientFlaggedOnly
                ? recommendations.filter((r: any) => r.clientApprovalStatus === "concern" || r.clientApprovalStatus === "blocked")
                : recommendations;

              // 3B — matrix view
              if (recViewMode === "matrix") {
                const EFFORT_X: Record<string, number> = { low: 22, medium: 50, high: 78 };
                const IMPACT_Y: Record<string, number> = { high: 22, medium: 50, low: 78 };
                return (
                  <div className="space-y-3">
                    {blockedRecs.length > 0 && (
                      <div className="flex items-start gap-2.5 p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-lg">
                        <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-semibold text-red-800 dark:text-red-300">Delivery risk — {blockedRecs.length} recommendation{blockedRecs.length > 1 ? "s" : ""} blocked by client</p>
                          <p className="text-xs text-red-700 dark:text-red-400 mt-0.5">{blockedRecs.map((r: any) => r.title).join(" · ")}</p>
                        </div>
                      </div>
                    )}
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm">Effort / Impact Matrix</CardTitle>
                        <CardDescription className="text-xs">Each recommendation plotted by effort (X) and impact (Y). Quick Wins are the priority — low effort, high impact.</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="relative rounded-lg overflow-hidden border" style={{ height: 360 }}>
                          {/* Quadrant backgrounds */}
                          <div className="absolute inset-0 grid grid-cols-2 grid-rows-2 pointer-events-none">
                            <div className="bg-emerald-50/80 dark:bg-emerald-500/10 border-b border-r border-slate-200 dark:border-slate-700 flex items-start p-2">
                              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">⚡ Quick Wins</span>
                            </div>
                            <div className="bg-blue-50/80 dark:bg-blue-500/10 border-b border-slate-200 dark:border-slate-700 flex items-start p-2">
                              <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">🚀 Major Projects</span>
                            </div>
                            <div className="bg-slate-50/80 dark:bg-muted/20 border-r border-slate-200 dark:border-slate-700 flex items-start p-2">
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Fill-Ins</span>
                            </div>
                            <div className="bg-red-50/60 dark:bg-red-500/5 flex items-start p-2">
                              <span className="text-[11px] font-semibold text-red-500 dark:text-red-400">Thankless Tasks</span>
                            </div>
                          </div>
                          {/* Axis labels */}
                          <div className="absolute bottom-1 left-16 right-4 flex justify-between pointer-events-none">
                            <span className="text-[10px] text-muted-foreground">← Low effort</span>
                            <span className="text-[10px] text-muted-foreground">High effort →</span>
                          </div>
                          <div className="absolute left-1 top-4 bottom-8 flex flex-col justify-between pointer-events-none" style={{ writingMode: "vertical-rl" }}>
                            <span className="text-[10px] text-muted-foreground rotate-180">High impact ↑</span>
                            <span className="text-[10px] text-muted-foreground rotate-180">↓ Low impact</span>
                          </div>
                          {/* Dots */}
                          {displayRecs.map((r: any, idx: number) => {
                            const x = EFFORT_X[r.effort] ?? 50;
                            const y = IMPACT_Y[r.impact] ?? 50;
                            const jitterX = ((r.id * 7) % 10) - 5;
                            const jitterY = ((r.id * 13) % 10) - 5;
                            return (
                              <div
                                key={r.id}
                                style={{ position: "absolute", left: `${Math.max(8, Math.min(92, x + jitterX))}%`, top: `${Math.max(8, Math.min(88, y + jitterY))}%`, transform: "translate(-50%,-50%)", zIndex: 10 }}
                                title={r.title}
                                className="flex items-center gap-1 px-2 py-1 bg-white dark:bg-card border border-slate-300 dark:border-slate-600 rounded-full text-[11px] font-medium shadow-sm max-w-[160px] cursor-default"
                              >
                                <span className="w-4 h-4 rounded-full bg-primary/20 text-primary text-[9px] font-bold flex items-center justify-center shrink-0">{idx + 1}</span>
                                <span className="truncate">{r.title}</span>
                                {r.clientApprovalStatus === "blocked" && <XCircle className="h-3 w-3 text-red-500 shrink-0" />}
                                {r.clientApprovalStatus === "concern" && <AlertTriangle className="h-3 w-3 text-amber-500 shrink-0" />}
                                {r.clientApprovalStatus === "agreed" && <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />}
                              </div>
                            );
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                );
              }

              return (
                <div className="space-y-3">
                  <AiDraftBanner />
                  {blockedRecs.length > 0 && (
                    <div className="flex items-start gap-2.5 p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-lg">
                      <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold text-red-800 dark:text-red-300">Delivery risk — {blockedRecs.length} recommendation{blockedRecs.length > 1 ? "s" : ""} blocked by client</p>
                        <p className="text-xs text-red-700 dark:text-red-400 mt-0.5">{blockedRecs.map((r: any) => r.title).join(" · ")} — address these in the next session before advancing to Plan.</p>
                      </div>
                    </div>
                  )}
                  {clientFlaggedOnly && displayRecs.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground text-sm border-2 border-dashed rounded-lg">No client-flagged items yet</div>
                  )}
                  {["high", "medium", "low"].map(priority => {
                    const group = displayRecs.filter((r: any) => r.priority === priority);
                    if (group.length === 0) return null;
                    return (
                      <div key={priority}>
                        <div className="flex items-center gap-2 mb-2">
                          <span className={cn("text-xs font-semibold px-2.5 py-0.5 rounded-full capitalize border", PRIORITY_COLORS[priority])}>{priority} priority</span>
                        </div>
                        <div className="space-y-2">
                          {group.map((r: any, i: number) => {
                            const cat = CATEGORY_CONFIG[r.category] ?? null;
                            const isBlocked = r.clientApprovalStatus === "blocked";
                            return (
                              <Card key={r.id} className={cn("border-l-4", isBlocked && "ring-1 ring-red-400 dark:ring-red-500/50")} style={{ borderLeftColor: isBlocked ? "#dc2626" : priority === "high" ? "#dc2626" : priority === "medium" ? "#d97706" : "#16a34a" }}>
                                <CardContent className="pt-4">
                                  {isBlocked && (
                                    <div className="flex items-center gap-1.5 mb-2 text-xs font-semibold text-red-700 dark:text-red-400">
                                      <XCircle className="h-3.5 w-3.5" />Blocked by client — delivery risk
                                    </div>
                                  )}
                                  <div className="flex items-start gap-3">
                                    <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-bold flex-shrink-0 mt-0.5">
                                      {i + 1}
                                    </div>
                                    <div className="flex-1">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <p className="font-medium">{r.title}</p>
                                        {r.clientApprovalStatus && (
                                          <span className={cn("inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border",
                                            r.clientApprovalStatus === "agreed"  ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400" :
                                            r.clientApprovalStatus === "concern" ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400" :
                                                                                   "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400"
                                          )}>
                                            {r.clientApprovalStatus === "agreed" ? <ThumbsUp className="h-2.5 w-2.5" /> : r.clientApprovalStatus === "concern" ? <Minus className="h-2.5 w-2.5" /> : <XCircle className="h-2.5 w-2.5" />}
                                            Client: {r.clientApprovalStatus === "agreed" ? "Agreed" : r.clientApprovalStatus === "concern" ? "Concern" : "Blocked"}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-sm text-muted-foreground mt-1">{r.description}</p>
                                      {r.clientApprovalNote && (
                                        <p className="text-xs text-muted-foreground mt-1 italic">Client note: "{r.clientApprovalNote}"</p>
                                      )}
                                      <div className="flex gap-2 mt-2 flex-wrap items-center">
                                        {cat && (
                                          <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", cat.color)}>
                                            {cat.icon} {cat.label}
                                          </span>
                                        )}
                                        <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", EFFORT_COLORS[r.effort] ?? "bg-gray-100 text-gray-700")}>
                                          <Clock className="h-3 w-3" /> {r.effort ?? "?"} effort
                                        </span>
                                        <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", IMPACT_COLORS[r.impact] ?? "bg-gray-100 text-gray-700")}>
                                          <TrendingUp className="h-3 w-3" /> {r.impact ?? "?"} impact
                                        </span>
                                        {r.implementationCategory && (() => {
                                          const implCatColors: Record<string, string> = {
                                            quick_fix: "bg-green-100 text-green-700 dark:text-green-400",
                                            restructure: "bg-blue-100 text-blue-700 dark:text-blue-400",
                                            technology_change: "bg-purple-100 text-purple-700 dark:text-purple-400",
                                            governance_change: "bg-amber-100 text-amber-700 dark:text-amber-400",
                                          };
                                          const implCatLabels: Record<string, string> = {
                                            quick_fix: "Quick Fix",
                                            restructure: "Restructure",
                                            technology_change: "Tech Change",
                                            governance_change: "Governance",
                                          };
                                          return (
                                            <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", implCatColors[r.implementationCategory] ?? "bg-gray-100 text-gray-700")}>
                                              {implCatLabels[r.implementationCategory] ?? r.implementationCategory}
                                            </span>
                                          );
                                        })()}
                                        {r.quickWinEligible && (
                                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-emerald-100 text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                                            ⚡ Quick Win
                                          </span>
                                        )}
                                      </div>
                                      {/* Traceability: Finding → Decision → Benefit */}
                                      <div className="mt-3 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden text-xs">
                                        <div className="bg-slate-50 dark:bg-muted/30 px-3 py-1.5 border-b">
                                          <span className="font-semibold text-slate-600 uppercase tracking-wider text-[10px]">Traceability</span>
                                        </div>
                                        <div className="divide-y">
                                          {r.affectedSteps && (
                                            <div className="flex items-start gap-2.5 px-3 py-2">
                                              <span className="bg-red-100 text-red-700 dark:text-red-400 font-semibold px-1.5 py-0.5 rounded text-[10px] shrink-0 mt-0.5">FINDING</span>
                                              <p className="text-muted-foreground">{r.affectedSteps}</p>
                                            </div>
                                          )}
                                          <div className="flex items-start gap-2.5 px-3 py-2">
                                            <span className="bg-blue-100 text-blue-700 dark:text-blue-400 font-semibold px-1.5 py-0.5 rounded text-[10px] shrink-0 mt-0.5">DESIGN</span>
                                            <p className="text-foreground font-medium">{r.title}</p>
                                          </div>
                                          {r.expectedBenefit && (
                                            <div className="flex items-start gap-2.5 px-3 py-2 bg-green-50 dark:bg-green-500/10">
                                              <span className="bg-green-200 text-green-800 dark:text-green-300 font-semibold px-1.5 py-0.5 rounded text-[10px] shrink-0 mt-0.5">BENEFIT</span>
                                              <p className="text-green-700 dark:text-green-400 font-medium">{r.expectedBenefit}</p>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex justify-between items-center mt-2">
                                    <AnnotationButton engId={engId} targetType="recommendation" targetId={r.id} />
                                    <div className="flex gap-1">
                                      <button onClick={() => openEditRec(r)} className="h-6 w-6 flex items-center justify-center rounded hover:bg-black/10 text-muted-foreground hover:text-foreground" title="Edit recommendation">
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                      <button onClick={() => deleteRec(r.id)} className="h-6 w-6 flex items-center justify-center rounded hover:bg-red-50 dark:hover:bg-red-500/10 text-muted-foreground hover:text-red-600" title="Delete recommendation">
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </CardContent>
                              </Card>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </TabsContent>

          {/* ── TECH RECOMMENDATIONS ────────────────────────────────────────── */}
          <TabsContent value="tech" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">AI-recommended technology solutions calibrated to the selected approach. Regenerated automatically when recommendations are generated.</p>
            </div>
            {techRecs.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Monitor className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium">No technology recommendations yet</p>
                <p className="text-sm mt-1">Generate recommendations based on root causes and process improvements</p>
              </div>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner message="AI Draft — Technology recommendations require independent validation before presentation to the client." />
                {techRecs.map((t: any, idx: number) => {
                  const complexityColor = t.implementationComplexity === "high" ? "bg-red-100 text-red-700 dark:text-red-400" : t.implementationComplexity === "medium" ? "bg-amber-100 text-amber-700 dark:text-amber-400" : "bg-green-100 text-green-700 dark:text-green-400";
                  const tierColor = t.priceTier === "enterprise" ? "bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400" : t.priceTier === "mid-market" ? "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400" : t.priceTier === "open-source" ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400" : "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300";
                  return (
                    <Card key={t.id} className="overflow-hidden">
                      <div className="border-l-4 border-l-primary">
                        <CardHeader className="pb-2 pt-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Monitor className="h-4 w-4 text-primary shrink-0" />
                              <CardTitle className="text-base">{t.productName}</CardTitle>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                              <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", complexityColor)}>
                                {t.implementationComplexity} complexity
                              </span>
                              {t.priceTier && (
                                <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", tierColor)}>
                                  {t.priceTier}
                                </span>
                              )}
                              {t.procurementComplexity && (() => {
                                const procColor: Record<string, string> = {
                                  standard: "bg-green-100 text-green-700 dark:text-green-400",
                                  tender_required: "bg-amber-100 text-amber-700 dark:text-amber-400",
                                  framework_agreement: "bg-blue-100 text-blue-700 dark:text-blue-400",
                                  board_approval: "bg-red-100 text-red-700 dark:text-red-400",
                                };
                                const procLabel: Record<string, string> = {
                                  standard: "Standard procurement",
                                  tender_required: "Tender required",
                                  framework_agreement: "Framework agreement",
                                  board_approval: "Board approval needed",
                                };
                                return (
                                  <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", procColor[t.procurementComplexity] ?? "bg-gray-100 text-gray-700")}>
                                    {procLabel[t.procurementComplexity] ?? t.procurementComplexity}
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3 pb-4">
                          {t.problemSolved && (
                            <div>
                              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Why we recommend this</p>
                              <p className="text-sm text-foreground leading-relaxed">{t.problemSolved}</p>
                            </div>
                          )}
                          {t.businessRelevance && (
                            <div>
                              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Where it fits</p>
                              <p className="text-sm text-foreground/80 leading-relaxed">{t.businessRelevance}</p>
                            </div>
                          )}
                          {t.keyFeatures && (
                            <div>
                              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">What it does</p>
                              <div className="flex flex-wrap gap-1.5">
                                {t.keyFeatures.split(",").map((f: string, fi: number) => f.trim() && (
                                  <span key={fi} className="px-2 py-0.5 bg-muted text-foreground text-xs rounded-full font-medium">{f.trim()}</span>
                                ))}
                              </div>
                            </div>
                          )}
                          {t.integrationConsiderations && (
                            <div className="rounded-md bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 px-3 py-2">
                              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-0.5">Integration considerations</p>
                              <p className="text-xs text-amber-700 dark:text-amber-400">{t.integrationConsiderations}</p>
                            </div>
                          )}
                          {t.alternatives && (
                            <div className="rounded-md bg-slate-50 dark:bg-muted/30 border border-slate-100 dark:border-slate-800 px-3 py-2">
                              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-0.5">Alternatives to consider</p>
                              <p className="text-xs text-slate-600 dark:text-slate-400">{t.alternatives}</p>
                            </div>
                          )}
                          {t.regulatoryNote && (
                            <div className="rounded-md bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 px-3 py-2 flex items-start gap-2">
                              <span className="text-xs font-bold text-blue-700 dark:text-blue-400 shrink-0 mt-0.5">⚖</span>
                              <div>
                                <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 mb-0.5">Regulatory / Compliance Note</p>
                                <p className="text-xs text-blue-600 dark:text-blue-300">{t.regulatoryNote}</p>
                              </div>
                            </div>
                          )}
                        </CardContent>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ── MARKET INTELLIGENCE ─────────────────────────────────────────── */}
          <TabsContent value="market" className="mt-4 space-y-4">
            <div className="flex justify-between items-center gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Industry context, best practices, and gap analysis. External benchmarks and competitor data require verified research to be supplied first.</p>
              </div>
              <Button size="sm" onClick={() => generate("marketIntelligence")} disabled={!!generating} className="shrink-0">
                <Play className={cn("h-4 w-4 mr-2", generating === "marketIntelligence" && "animate-pulse")} />
                {generating === "marketIntelligence" ? "Generating..." : marketIntelligence ? "Regenerate" : "Generate"}
              </Button>
            </div>
            {!marketIntelligence ? (
              <div className="text-center py-16 border-2 border-dashed rounded-lg text-muted-foreground">
                <Globe className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium">No market context yet</p>
                <p className="text-sm mt-1 max-w-sm mx-auto">Generates industry context and best practices. External benchmark data and competitor intelligence require verified research to be attached to this engagement first.</p>
                <Button variant="outline" className="mt-4" onClick={() => generate("marketIntelligence")} disabled={!!generating}>
                  Generate Market Context
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start gap-3 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Evidence status</p>
                    <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">Industry context and best practices are based on established frameworks and process logic. Sections marked <strong>Benchmark data not supplied</strong> or <strong>Competitor intelligence not supplied</strong> indicate that external research data has not been provided — do not present these sections as verified market data to clients.</p>
                  </div>
                </div>

                {/* Industry Context */}
                {marketIntelligence.industryContext && (
                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-blue-600" /> Industry Context
                        </CardTitle>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-400">
                          Qualitative context
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="flex justify-end mb-2">
                        {editingMiField !== "industryContext" ? (
                          <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs" onClick={() => { setMiEditDraft(marketIntelligence.industryContext); setEditingMiField("industryContext"); }}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                        ) : (
                          <div className="flex gap-1">
                            <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingMiField(null)} disabled={savingMiField}><X className="h-3.5 w-3.5" /> Cancel</Button>
                            <Button size="sm" className="h-7 text-xs gap-1" onClick={() => saveMiField("industryContext")} disabled={savingMiField}>{savingMiField ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save</Button>
                          </div>
                        )}
                      </div>
                      {editingMiField === "industryContext" ? (
                        <Textarea value={miEditDraft} onChange={e => setMiEditDraft(e.target.value)} className="min-h-[220px] text-sm font-mono" />
                      ) : (
                        <MarkdownContent content={marketIntelligence.industryContext} className="text-sm" />
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Benchmarks */}
                {marketIntelligence.benchmarks && (
                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <CardTitle className="text-base flex items-center gap-2">
                          <BarChart3 className="h-4 w-4 text-emerald-600" /> Performance Benchmarks
                        </CardTitle>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400">
                          <AlertCircle className="h-3 w-3" /> See content for data status
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="flex justify-end mb-2">
                        {editingMiField !== "benchmarks" ? (
                          <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs" onClick={() => { setMiEditDraft(marketIntelligence.benchmarks); setEditingMiField("benchmarks"); }}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                        ) : (
                          <div className="flex gap-1">
                            <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingMiField(null)} disabled={savingMiField}><X className="h-3.5 w-3.5" /> Cancel</Button>
                            <Button size="sm" className="h-7 text-xs gap-1" onClick={() => saveMiField("benchmarks")} disabled={savingMiField}>{savingMiField ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save</Button>
                          </div>
                        )}
                      </div>
                      {editingMiField === "benchmarks" ? (
                        <Textarea value={miEditDraft} onChange={e => setMiEditDraft(e.target.value)} className="min-h-[220px] text-sm font-mono" />
                      ) : (
                        <div className="bg-slate-50 dark:bg-muted/30 rounded-lg p-3 border"><MarkdownContent content={marketIntelligence.benchmarks} className="text-sm" /></div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Competitor Practices */}
                {marketIntelligence.competitorPractices && (
                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Search className="h-4 w-4 text-amber-600" /> Competitor & Peer Practices
                        </CardTitle>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400">
                          <AlertCircle className="h-3 w-3" /> See content for data status
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="flex justify-end mb-2">
                        {editingMiField !== "competitorPractices" ? (
                          <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs" onClick={() => { setMiEditDraft(marketIntelligence.competitorPractices); setEditingMiField("competitorPractices"); }}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                        ) : (
                          <div className="flex gap-1">
                            <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingMiField(null)} disabled={savingMiField}><X className="h-3.5 w-3.5" /> Cancel</Button>
                            <Button size="sm" className="h-7 text-xs gap-1" onClick={() => saveMiField("competitorPractices")} disabled={savingMiField}>{savingMiField ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save</Button>
                          </div>
                        )}
                      </div>
                      {editingMiField === "competitorPractices" ? (
                        <Textarea value={miEditDraft} onChange={e => setMiEditDraft(e.target.value)} className="min-h-[220px] text-sm font-mono" />
                      ) : (
                        <MarkdownContent content={marketIntelligence.competitorPractices} className="text-sm" />
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Best Practices */}
                {marketIntelligence.bestPractices && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Star className="h-4 w-4 text-violet-600" /> Industry Best Practices
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="flex justify-end mb-2">
                        {editingMiField !== "bestPractices" ? (
                          <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs" onClick={() => { setMiEditDraft(marketIntelligence.bestPractices); setEditingMiField("bestPractices"); }}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                        ) : (
                          <div className="flex gap-1">
                            <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingMiField(null)} disabled={savingMiField}><X className="h-3.5 w-3.5" /> Cancel</Button>
                            <Button size="sm" className="h-7 text-xs gap-1" onClick={() => saveMiField("bestPractices")} disabled={savingMiField}>{savingMiField ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save</Button>
                          </div>
                        )}
                      </div>
                      {editingMiField === "bestPractices" ? (
                        <Textarea value={miEditDraft} onChange={e => setMiEditDraft(e.target.value)} className="min-h-[220px] text-sm font-mono" />
                      ) : (
                        <MarkdownContent content={marketIntelligence.bestPractices} className="text-sm" />
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Gaps */}
                {marketIntelligence.gaps && (
                  <Card className="border-amber-200 dark:border-amber-500/30">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 text-amber-600" /> Identified Gaps vs. Best Practice
                      </CardTitle>
                      <CardDescription>Based on root causes and client context — gap sizing is qualitative unless verified benchmark data was supplied</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="flex justify-end mb-2">
                        {editingMiField !== "gaps" ? (
                          <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs" onClick={() => { setMiEditDraft(marketIntelligence.gaps); setEditingMiField("gaps"); }}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                        ) : (
                          <div className="flex gap-1">
                            <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingMiField(null)} disabled={savingMiField}><X className="h-3.5 w-3.5" /> Cancel</Button>
                            <Button size="sm" className="h-7 text-xs gap-1" onClick={() => saveMiField("gaps")} disabled={savingMiField}>{savingMiField ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save</Button>
                          </div>
                        )}
                      </div>
                      {editingMiField === "gaps" ? (
                        <Textarea value={miEditDraft} onChange={e => setMiEditDraft(e.target.value)} className="min-h-[220px] text-sm font-mono" />
                      ) : (
                        <div className="bg-amber-50 dark:bg-amber-500/10 rounded-lg p-3 border border-amber-100 dark:border-amber-500/20"><MarkdownContent content={marketIntelligence.gaps} className="text-sm" /></div>
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </TabsContent>

          {/* ── RACI MATRIX ─────────────────────────────────────────────────── */}
          <TabsContent value="raci" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Roles and responsibilities matrix</p>
              <Button size="sm" onClick={() => generate("raci")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "raci" && "animate-pulse")} />
                {generating === "raci" ? "Generating..." : raciMatrix.length ? "Regenerate" : "Generate RACI"}
              </Button>
            </div>
            {raciMatrix.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No RACI matrix yet</p>
              </div>
            ) : (
              <div className="space-y-2">
                <AiDraftBanner />
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th className="text-left p-3 font-medium">Process Step</th>
                        <th className="text-left p-3 font-medium">Responsible</th>
                        <th className="text-left p-3 font-medium">Accountable</th>
                        <th className="text-left p-3 font-medium">Consulted</th>
                        <th className="text-left p-3 font-medium">Informed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {raciMatrix.map((r: any, i: number) => (
                        <tr key={r.id} className={cn("border-t", i % 2 === 0 ? "" : "bg-muted/30")}>
                          <td className="p-3 font-medium">{r.processStep}</td>
                          <td className="p-3 text-muted-foreground">{r.responsible ?? "-"}</td>
                          <td className="p-3 text-muted-foreground">{r.accountable ?? "-"}</td>
                          <td className="p-3 text-muted-foreground">{r.consulted ?? "-"}</td>
                          <td className="p-3 text-muted-foreground">{r.informed ?? "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </TabsContent>

          {/* ── CHANGE IMPACT ────────────────────────────────────────────────── */}
          <TabsContent value="change" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Change impact assessment</p>
              <Button size="sm" onClick={() => generate("changeImpact")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "changeImpact" && "animate-pulse")} />
                {generating === "changeImpact" ? "Generating..." : changeImpacts.length ? "Regenerate" : "Generate Change Impact"}
              </Button>
            </div>
            {changeImpacts.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <AlertTriangle className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No change impact assessment yet</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner />
                {changeImpacts.map((ci: any) => (
                  <Card key={ci.id}>
                    <CardContent className="pt-4">
                      <div className="flex items-start gap-3">
                        <span className={cn("text-xs px-2 py-1 rounded-full font-medium flex-shrink-0 border capitalize", PRIORITY_COLORS[ci.impactLevel])}>
                          {ci.impactLevel}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{ci.area}</p>
                          <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{ci.description}</p>
                          {ci.affectedRoles && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {parseListField(ci.affectedRoles).map((r, i) => (
                                <span key={i} className="px-2 py-0.5 bg-slate-100 dark:bg-muted/50 text-slate-600 text-xs rounded-full font-medium">{r}</span>
                              ))}
                            </div>
                          )}
                          {ci.mitigationActions && (
                            <div className="mt-3 px-3 pt-2.5 pb-1 bg-green-50 dark:bg-green-500/10 border border-green-100 dark:border-green-500/20 rounded-lg">
                              <p className="text-xs font-semibold text-green-700 dark:text-green-400 uppercase tracking-wide mb-1.5">Mitigation Actions</p>
                              <div className="text-green-800 dark:text-green-300">
                                <MarkdownContent content={normaliseMitigations(ci.mitigationActions)} className="text-xs" />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── AS-IS vs TO-BE DELTA ────────────────────────────────────────── */}
          <TabsContent value="delta" className="mt-4 space-y-4">
            {(() => {
              const latestIter = iterations[iterations.length - 1];
              const hasDelta = latestIter && (
                latestIter.deltaStepsAdded != null ||
                latestIter.deltaStepsRemoved != null ||
                latestIter.deltaStepsAutomated != null
              );
              const asiContent = asiSteps.filter(s => s.stepType !== "start" && s.stepType !== "end");
              const tobeContent = tobeSteps.filter(s => s.stepType !== "start" && s.stepType !== "end");
              if (asiContent.length === 0 && tobeContent.length === 0) {
                return (
                  <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                    <TrendingUp className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p>No process data yet. Complete the Capture and Design phases first.</p>
                  </div>
                );
              }
              const asiNames = new Set(asiContent.map(s => (s.stepName ?? "").toLowerCase().trim()));
              const tobeNames = new Set(tobeContent.map(s => (s.stepName ?? "").toLowerCase().trim()));
              const removed  = asiContent.filter(s => !tobeNames.has((s.stepName ?? "").toLowerCase().trim()));
              const added    = tobeContent.filter(s => !asiNames.has((s.stepName ?? "").toLowerCase().trim()));
              const automated = tobeContent.filter(s => s.isAutomationCandidate && asiNames.has((s.stepName ?? "").toLowerCase().trim()));
              return (
                <div className="space-y-4">
                  {/* Headline metrics */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { label: "AS-IS Steps", value: asiContent.length, color: "text-slate-700 dark:text-slate-300", bg: "bg-slate-500/5 border-slate-200 dark:border-slate-500/30" },
                      { label: "TO-BE Steps", value: tobeContent.length, color: "text-blue-700 dark:text-blue-300", bg: "bg-blue-500/5 border-blue-200 dark:border-blue-500/30" },
                      { label: "Steps Removed", value: hasDelta ? (latestIter.deltaStepsRemoved ?? removed.length) : removed.length, color: "text-red-700 dark:text-red-400", bg: "bg-red-500/5 border-red-200 dark:border-red-500/30" },
                      { label: "Steps Automated", value: hasDelta ? (latestIter.deltaStepsAutomated ?? automated.length) : automated.length, color: "text-purple-700 dark:text-purple-400", bg: "bg-purple-500/5 border-purple-200 dark:border-purple-500/30" },
                    ].map(m => (
                      <div key={m.label} className={`rounded-lg border p-3 ${m.bg}`}>
                        <p className="text-2xl font-bold font-mono">{m.value}</p>
                        <p className={`text-xs font-medium mt-0.5 ${m.color}`}>{m.label}</p>
                      </div>
                    ))}
                  </div>
                  {hasDelta && latestIter.deltaEstimatedCycleTimeReduction && (
                    <div className="flex items-center gap-2.5 rounded-lg border border-green-200 dark:border-green-500/30 bg-green-500/5 px-3.5 py-2.5 text-sm text-green-800 dark:text-green-300">
                      <Clock className="h-4 w-4 shrink-0" />
                      <span><strong>Estimated cycle time reduction:</strong> {latestIter.deltaEstimatedCycleTimeReduction}</span>
                    </div>
                  )}
                  {/* Extended delta metrics */}
                  {hasDelta && latestIter.deltaModel && (() => {
                    const dm = latestIter.deltaModel as Record<string, any>;
                    const fc = dm.fieldConfidence as Record<string, string> | undefined;
                    const confidenceBadge = (field: string) => {
                      const c = fc?.[field];
                      if (!c) return null;
                      const styles = c === "measured"
                        ? "bg-green-500/10 text-green-700 dark:text-green-400 border-green-300 dark:border-green-500/30"
                        : c === "estimated"
                        ? "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-500/30"
                        : "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-500/30";
                      return <span className={`text-[10px] border rounded-full px-1.5 py-px font-medium ${styles}`}>{c.replace("_", " ")}</span>;
                    };
                    const rows = [
                      { label: "Handoffs Reduced", value: latestIter.deltaHandoffsReduced ?? 0, field: "handoffsReduced", icon: "→" },
                      { label: "Rework Loops Removed", value: latestIter.deltaReworkLoopsRemoved ?? 0, field: "reworkLoopsRemoved", icon: "↩" },
                      { label: "Wait States Removed", value: latestIter.deltaWaitStatesRemoved ?? 0, field: "waitStatesRemoved", icon: "⏸" },
                      { label: "Waits Reduced (incl. handoffs)", value: dm.waitsReduced ?? 0, field: "waitsReduced", icon: "⏱" },
                      { label: "Controls Added", value: latestIter.deltaControlsAdded ?? 0, field: "controlsMoved", icon: "✓" },
                      { label: "Controls Repositioned", value: dm.controlsMoved ?? 0, field: "controlsMoved", icon: "⇄" },
                    ].filter(r => r.value > 0);
                    return (
                      <div className="space-y-3">
                        {rows.length > 0 && (
                          <Card>
                            <CardHeader className="pb-2">
                              <CardTitle className="text-sm font-semibold">Process Improvement Metrics</CardTitle>
                              <CardDescription className="text-xs">Per-field measurement confidence shown inline</CardDescription>
                            </CardHeader>
                            <CardContent>
                              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                                {rows.map(r => (
                                  <div key={r.label} className="flex flex-col gap-1 rounded-lg bg-muted/40 border p-2.5">
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="text-lg font-bold font-mono">{r.icon} {r.value}</span>
                                      {confidenceBadge(r.field)}
                                    </div>
                                    <p className="text-xs text-muted-foreground leading-tight">{r.label}</p>
                                  </div>
                                ))}
                              </div>
                            </CardContent>
                          </Card>
                        )}
                        {(dm.estimatedTouchReduction || dm.estimatedQualityUplift || dm.estimatedRiskReduction) && (
                          <Card>
                            <CardHeader className="pb-2">
                              <CardTitle className="text-sm font-semibold">Impact Estimates</CardTitle>
                              <CardDescription className="text-xs">Assumption-based projections derived from step analysis</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-2">
                              {dm.estimatedTouchReduction && (
                                <div className="flex items-center justify-between gap-2 text-sm">
                                  <span className="text-muted-foreground">Manual touch reduction</span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-medium">{dm.estimatedTouchReduction}</span>
                                    {confidenceBadge("touchReduction")}
                                  </div>
                                </div>
                              )}
                              {dm.estimatedQualityUplift && (
                                <div className="flex items-center justify-between gap-2 text-sm">
                                  <span className="text-muted-foreground">Quality uplift</span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-medium">{dm.estimatedQualityUplift}</span>
                                    {confidenceBadge("qualityUplift")}
                                  </div>
                                </div>
                              )}
                              {dm.estimatedRiskReduction && (
                                <div className="flex items-center justify-between gap-2 text-sm">
                                  <span className="text-muted-foreground">Risk reduction</span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-medium">{dm.estimatedRiskReduction}</span>
                                    {confidenceBadge("riskReduction")}
                                  </div>
                                </div>
                              )}
                            </CardContent>
                          </Card>
                        )}
                      </div>
                    );
                  })()}
                  {/* Side-by-side step lists */}
                  <div className="grid md:grid-cols-2 gap-4">
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">AS-IS Process ({asiContent.length} steps)</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-1.5">
                        {asiContent.map((s, i) => {
                          const inTobe = tobeNames.has((s.stepName ?? "").toLowerCase().trim());
                          return (
                            <div key={s.id} className={`flex items-start gap-2.5 rounded-md px-2.5 py-1.5 text-sm ${inTobe ? "bg-muted/30" : "bg-red-500/5 border border-red-200 dark:border-red-500/20"}`}>
                              <span className="text-xs text-muted-foreground w-4 shrink-0 mt-0.5">{i + 1}</span>
                              <div className="flex-1 min-w-0">
                                <p className="font-medium leading-tight">{s.stepName}</p>
                                {s.actor && <p className="text-xs text-muted-foreground">{s.actor}</p>}
                              </div>
                              {!inTobe && <Badge variant="outline" className="text-xs border-red-300 text-red-600 dark:text-red-400 shrink-0">Removed</Badge>}
                            </div>
                          );
                        })}
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">TO-BE Process ({tobeContent.length} steps)</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-1.5">
                        {tobeContent.map((s, i) => {
                          const isNew = !asiNames.has((s.stepName ?? "").toLowerCase().trim());
                          const isAuto = s.isAutomationCandidate;
                          return (
                            <div key={s.id} className={`flex items-start gap-2.5 rounded-md px-2.5 py-1.5 text-sm ${isNew ? "bg-blue-500/5 border border-blue-200 dark:border-blue-500/20" : "bg-muted/30"}`}>
                              <span className="text-xs text-muted-foreground w-4 shrink-0 mt-0.5">{i + 1}</span>
                              <div className="flex-1 min-w-0">
                                <p className="font-medium leading-tight">{s.stepName}</p>
                                {s.systemTool && <p className="text-xs text-muted-foreground">{s.systemTool}</p>}
                                {s.improvementNote && <p className="text-xs text-muted-foreground/70 line-clamp-1 mt-0.5">{s.improvementNote}</p>}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {isNew && <Badge variant="outline" className="text-xs border-blue-300 text-blue-600 dark:text-blue-400">New</Badge>}
                                {isAuto && <Badge variant="outline" className="text-xs border-purple-300 text-purple-600 dark:text-purple-400"><Zap className="h-2.5 w-2.5 mr-0.5" />Auto</Badge>}
                              </div>
                            </div>
                          );
                        })}
                      </CardContent>
                    </Card>
                  </div>
                  {/* Removed steps summary */}
                  {removed.length > 0 && (
                    <Card className="border-red-200 dark:border-red-500/30">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-semibold text-red-700 dark:text-red-400">Steps Eliminated ({removed.length})</CardTitle>
                        <CardDescription>These AS-IS steps have no equivalent in the TO-BE design and will be removed.</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="flex flex-wrap gap-2">
                          {removed.map(s => (
                            <span key={s.id} className="inline-flex items-center gap-1 text-xs rounded-full bg-red-500/10 text-red-700 dark:text-red-400 px-2.5 py-0.5 border border-red-200 dark:border-red-500/30">
                              {s.stepName}
                            </span>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  )}
                  {/* New steps summary */}
                  {added.length > 0 && (
                    <Card className="border-blue-200 dark:border-blue-500/30">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-semibold text-blue-700 dark:text-blue-400">New Steps Introduced ({added.length})</CardTitle>
                        <CardDescription>These TO-BE steps address root causes or introduce new capabilities not present in the AS-IS process.</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="flex flex-wrap gap-2">
                          {added.map(s => (
                            <span key={s.id} className="inline-flex items-center gap-1 text-xs rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-400 px-2.5 py-0.5 border border-blue-200 dark:border-blue-500/30">
                              {s.stepName}
                            </span>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  )}
                </div>
              );
            })()}
          </TabsContent>

          {/* ── TO-BE MAP ───────────────────────────────────────────────────── */}
          <TabsContent value="tobe" className="mt-4 space-y-4">
            {tobeSteps.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <GitMerge className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium">No TO-BE map generated yet</p>
                <p className="text-sm">Complete the Capture phase with AS-IS steps, then generate the optimised TO-BE map here</p>
                <Button variant="outline" className="mt-3" onClick={generateTobeMap} disabled={!!generating}>Generate Now</Button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-4 text-sm text-muted-foreground flex-wrap">
                    <span className="font-medium text-foreground">{tobeSteps.length} steps</span>
                    {tobeAutoCount > 0 && <span className="text-purple-600 font-medium flex items-center gap-1"><Zap className="h-3.5 w-3.5" /> {tobeAutoCount} automated</span>}
                    {iterations.length > 0 && <span>{iterations.length} version{iterations.length !== 1 ? "s" : ""}</span>}
                  </div>
                  <div className="flex gap-2">
                    {iterations.length > 0 && (
                      <Button variant="outline" size="sm" onClick={() => setShowHistory(!showHistory)}>
                        <History className="h-4 w-4 mr-1.5" /> History
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={generateTobeMap} disabled={!!generating}>
                      <GitMerge className={cn("h-4 w-4 mr-1.5", generating === "tobeMap" && "animate-spin")} />
                      Regenerate
                    </Button>
                  </div>
                </div>

                <AiDraftBanner message="AI-generated TO-BE map — validate with client before finalising." />

                {/* 3C — Root cause coverage */}
                {rootCauses.length > 0 && (() => {
                  const tobeText = tobeSteps
                    .map(s => `${s.stepName ?? ""} ${s.description ?? ""} ${s.improvementNotes ?? ""}`)
                    .join(" ")
                    .toLowerCase();
                  const coverage = rootCauses.map((rc: any) => {
                    const key = (rc.title ?? "").toLowerCase().trim().slice(0, 25);
                    return { ...rc, covered: key.length > 3 && tobeText.includes(key) };
                  });
                  const coveredCount = coverage.filter((c: any) => c.covered).length;
                  return (
                    <Card>
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-sm flex items-center gap-2">
                            <Target className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                            Root Cause Coverage
                          </CardTitle>
                          <span className={cn("text-sm font-bold", coveredCount === rootCauses.length ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")}>
                            {coveredCount} / {rootCauses.length} addressed
                          </span>
                        </div>
                        <CardDescription className="text-xs">
                          Checks that each root cause identified in the Diagnose phase has at least one TO-BE step addressing it.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="p-0">
                        <div className="divide-y">
                          {coverage.map((rc: any) => (
                            <div key={rc.id} className={cn("flex items-start gap-2.5 px-4 py-3", !rc.covered && "bg-amber-50/40 dark:bg-amber-500/5")}>
                              {rc.covered
                                ? <CheckCircle2 className="h-4 w-4 text-emerald-500 dark:text-emerald-400 shrink-0 mt-0.5" />
                                : <AlertTriangle className="h-4 w-4 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
                              }
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-foreground">{rc.title}</p>
                                {!rc.covered && (
                                  <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                                    This root cause has no corresponding TO-BE step — your design may not fully resolve it
                                  </p>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })()}

                {/* ── Manual edit conflict warning ──────────────────────────── */}
                {tobeManuallyModified && (
                  <div className="rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4 flex items-start gap-3">
                    <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Steps manually changed — AI content may be out of sync</p>
                      <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                        Recommendations, SOPs, technology suggestions, RACI, and change impacts were generated from the previous step list. Click <strong>Sync AI</strong> to update everything to match your current steps.
                      </p>
                    </div>
                    <Button size="sm" onClick={syncAiWithManualChanges} disabled={syncingAi} className="shrink-0 bg-amber-600 hover:bg-amber-700 text-white gap-1.5">
                      {syncingAi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      {syncingAi ? "Syncing…" : "Sync AI"}
                    </Button>
                  </div>
                )}

                <div className="flex gap-4">
                  <div className="flex-1 min-w-0 space-y-4">
                    <div className="rounded-lg border bg-card p-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="outline" className="gap-1">
                          <ArrowRight className="h-3 w-3" /> Main {tobeEdgeSummary.main}
                        </Badge>
                        <Badge variant="outline" className="gap-1 border-amber-400/50 text-amber-600 dark:text-amber-300">
                          <AlertTriangle className="h-3 w-3" /> Exceptions {tobeEdgeSummary.exception}
                        </Badge>
                        <Badge variant="outline" className="gap-1 border-orange-400/50 text-orange-600 dark:text-orange-300">
                          <RefreshCw className="h-3 w-3" /> Rework {tobeEdgeSummary.rework}
                        </Badge>
                        <Badge variant="outline" className="gap-1 border-violet-400/50 text-violet-600 dark:text-violet-300">
                          <TriangleAlert className="h-3 w-3" /> Escalation {tobeEdgeSummary.escalation}
                        </Badge>
                        <Badge variant="outline" className="gap-1 border-red-400/50 text-red-600 dark:text-red-300">
                          <XCircle className="h-3 w-3" /> Drop-off {tobeEdgeSummary.dropoff}
                        </Badge>
                      </div>
                      {asisHasExceptionEvidence && !tobeHasBranchEdges && (
                        <div className="mt-2 rounded-md border border-amber-300/60 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                          AS-IS evidence contains exceptions, rework or drop-off, but this TO-BE map has no branch connectors yet. Regenerate the TO-BE map or full design package to repair the future-state paths.
                        </div>
                      )}
                    </div>
                    <ProcessMapDiagram steps={tobeSteps} edges={tobeGraphEdges} title="TO-BE Process Map" layer="tobe" />

                    {/* TO-BE Step Editor */}
                    <Card>
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <div>
                            <CardTitle className="text-sm flex items-center gap-2">
                              <Layers className="h-4 w-4" /> Step Details
                            </CardTitle>
                            <CardDescription className="text-xs mt-0.5">Edit any step using the pencil icon, delete with the bin, or add new steps below</CardDescription>
                          </div>
                          <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs" onClick={addTobeStep} disabled={addingTobeStep}>
                            {addingTobeStep ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                            Add Step
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="p-0">
                        <div className="divide-y">
                          {tobeSteps.map((step, idx) => (
                            <div key={step.id} className="px-4 py-3">
                              {editingTobeStep === step.id ? (
                                <div className="space-y-2">
                                  <div className="flex items-center gap-2 mb-1">
                                    <span className="text-[10px] text-muted-foreground font-medium w-5 text-center">{idx + 1}</span>
                                    <input
                                      className="flex-1 h-8 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                      value={tobeStepDraft.stepName}
                                      onChange={e => setTobeStepDraft(d => ({ ...d, stepName: e.target.value }))}
                                      placeholder="Step name…"
                                    />
                                    <div className="flex gap-1 shrink-0">
                                      <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingTobeStep(null)} disabled={savingTobeStep}><X className="h-3.5 w-3.5" /></Button>
                                      <Button size="sm" className="h-7 text-xs gap-1" onClick={() => saveTobeStep(step.id)} disabled={savingTobeStep}>
                                        {savingTobeStep ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save
                                      </Button>
                                    </div>
                                  </div>
                                  <Textarea
                                    value={tobeStepDraft.description}
                                    onChange={e => setTobeStepDraft(d => ({ ...d, description: e.target.value }))}
                                    className="text-xs min-h-[80px] ml-7"
                                    placeholder="Description…"
                                  />
                                </div>
                              ) : (
                                <div className="flex items-start gap-2 group">
                                  <span className="text-[10px] text-muted-foreground font-medium w-5 text-center shrink-0 mt-1">{idx + 1}</span>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium leading-snug">{step.stepName}</p>
                                    {step.description && <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{step.description}</p>}
                                    {step.isAutomationCandidate && <span className="inline-flex items-center gap-1 text-[10px] text-purple-600 font-medium mt-1"><Zap className="h-3 w-3" /> Automation candidate</span>}
                                  </div>
                                  <div className="flex gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                                      onClick={() => { setTobeStepDraft({ stepName: step.stepName ?? "", description: step.description ?? "" }); setEditingTobeStep(step.id); }}>
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                      onClick={() => deleteTobeStep(step.id)} disabled={deletingTobeStepId === step.id}>
                                      {deletingTobeStepId === step.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                                    </Button>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="px-4 py-3 border-t">
                          <Button variant="ghost" size="sm" className="w-full gap-1.5 text-muted-foreground hover:text-foreground h-8 text-xs border border-dashed" onClick={addTobeStep} disabled={addingTobeStep}>
                            {addingTobeStep ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                            Add step to map
                          </Button>
                        </div>
                      </CardContent>
                    </Card>

                    {/* AI Iteration panel */}
                    <Card className="border-dashed border-2 border-primary/30">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-sm flex items-center gap-2">
                          <Wand2 className="h-4 w-4 text-primary" /> Refine with AI
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Tell AI how to improve this map — targeted changes applied to the current version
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
                        <div className="flex gap-2 flex-wrap pt-1">
                          {["Remove all bottlenecks", "Add automated notifications", "Eliminate rework loops", "Add parallel processing"].map(s => (
                            <button key={s} onClick={() => setInstruction(s)}
                              className="text-xs px-2.5 py-1 rounded-full border border-primary/20 text-primary/80 hover:bg-primary/5 transition-colors">
                              {s}
                            </button>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  {showHistory && iterations.length > 0 && (
                    <div className="w-72 shrink-0">
                      <Card className="h-fit sticky top-4">
                        <CardHeader className="pb-3">
                          <CardTitle className="text-sm flex items-center gap-2"><History className="h-4 w-4" /> Version History</CardTitle>
                          <CardDescription className="text-xs">{iterations.length} saved versions</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-2 max-h-[60vh] overflow-y-auto">
                          {[...iterations].reverse().map((iter: any) => {
                            const stats = iter.statsSummary as any;
                            return (
                              <div key={iter.id} className="p-3 border rounded-lg text-xs space-y-1.5">
                                <p className="font-semibold text-sm leading-tight">{iter.label ?? `v${iter.versionNumber}`}</p>
                                {iter.notes && <p className="text-muted-foreground leading-snug">{iter.notes}</p>}
                                {stats && (
                                  <div className="flex gap-3 text-muted-foreground">
                                    <span>{stats.stepsTotal} steps</span>
                                    {stats.autoCount > 0 && <span className="text-purple-600">⚡ {stats.autoCount}</span>}
                                  </div>
                                )}
                                {iter.prompt && <p className="italic text-muted-foreground truncate" title={iter.prompt}>"{iter.prompt}"</p>}
                                <Button size="sm" variant="outline" className="w-full h-7 text-xs"
                                  onClick={() => restoreIteration(iter.id, iter.label ?? `v${iter.versionNumber}`)}>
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

            {/* ── Three TO-BE Design Options ── always visible ── */}
            <Card className="border-2 border-primary/20">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Star className="h-4 w-4 text-primary" /> Design Options
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Three alternative TO-BE designs — generate each to compare approaches before committing to one
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {/* Option selector — plain buttons so switching is fully controlled */}
                    <div className="flex gap-1.5 p-1 bg-muted rounded-lg mb-4">
                      {(["lean", "practical", "optimal"] as const).map(opt => {
                        const icons = { lean: <CheckCircle2 className="h-3 w-3" />, practical: <Target className="h-3 w-3" />, optimal: <TrendingUp className="h-3 w-3" /> };
                        const isActive = activeOption === opt;
                        const isThisGenerating = generating === `option-${opt}`;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => { if (!generating) setActiveOption(opt); }}
                            disabled={!!generating}
                            title={generating ? "Please wait for generation to finish" : undefined}
                            className={cn(
                              "flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition-all select-none",
                              isActive
                                ? "bg-background text-foreground shadow-sm"
                                : "text-muted-foreground",
                              generating
                                ? "cursor-not-allowed opacity-50"
                                : "hover:text-foreground"
                            )}
                          >
                            {isThisGenerating ? <Loader2 className="h-3 w-3 animate-spin" /> : icons[opt]}
                            {opt.charAt(0).toUpperCase() + opt.slice(1)}
                          </button>
                        );
                      })}
                    </div>

                    {/* Option content — rendered directly, not inside Radix Tabs */}
                    {(["lean", "practical", "optimal"] as const).map(opt => {
                      if (opt !== activeOption) return null;
                      const optionMeta = {
                        lean:      { label: "Lean — Governance & Clarity",   desc: "Minimal change. Fix ownership, eliminate redundant steps, add governance. No new procurement.",    color: "text-teal-700 dark:text-teal-400" },
                        practical: { label: "Practical — Sensible Redesign", desc: "Targeted automation and operational improvements using mostly existing systems.",                   color: "text-blue-700 dark:text-blue-400" },
                        optimal:   { label: "Optimal — Best Future State",   desc: "Maximum efficiency with appropriate tooling. Best-practice design. Highest implementation effort.", color: "text-purple-700 dark:text-purple-400" },
                      }[opt];
                      const iter = options[opt];
                      const steps: any[] = iter?.steps ?? [];
                      const autoCount = steps.filter((s: any) => s.isAutomationCandidate).length;
                      const isGenerating = generating === `option-${opt}`;

                      return (
                        <div key={opt} className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className={cn("text-sm font-semibold", optionMeta.color)}>{optionMeta.label}</p>
                              <p className="text-xs text-muted-foreground mt-0.5">{optionMeta.desc}</p>
                            </div>
                            <Button size="sm" variant={iter ? "outline" : "default"} onClick={() => generateOption(opt)} disabled={!!generating}>
                              <GitMerge className={cn("h-3.5 w-3.5 mr-1.5", isGenerating && "animate-spin")} />
                              {isGenerating ? "Generating…" : iter ? "Regenerate" : "Generate"}
                            </Button>
                          </div>

                          {!iter ? (
                            <div className="text-center py-8 border-2 border-dashed rounded-lg text-muted-foreground text-sm">
                              Click Generate to produce the {optionMeta.label} design
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                                <span><span className="font-medium text-foreground">{steps.length}</span> steps</span>
                                {autoCount > 0 && <span className="text-purple-600 font-medium flex items-center gap-1"><Zap className="h-3 w-3" /> {autoCount} automated</span>}
                                <span className="text-muted-foreground">{new Date(iter.createdAt).toLocaleDateString("en-GB")}</span>
                              </div>
                              <div className="max-h-72 overflow-y-auto border rounded-lg divide-y">
                                {steps.filter((s: any) => s.stepType !== "start" && s.stepType !== "end").map((s: any, si: number) => (
                                  <div key={si} className="flex items-start gap-2.5 p-2.5 text-xs hover:bg-muted/30 transition-colors">
                                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                                      {si + 1}
                                    </span>
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-medium">{s.stepName}</span>
                                        {s.isAutomationCandidate && <Zap className="h-3 w-3 text-purple-500 shrink-0" />}
                                        {s.systemTool && <span className="text-muted-foreground">· {s.systemTool}</span>}
                                      </div>
                                      {s.improvementNote && <p className="text-muted-foreground mt-0.5 leading-tight line-clamp-2">{s.improvementNote}</p>}
                                    </div>
                                  </div>
                                ))}
                              </div>
                              {iter.notes && <p className="text-xs text-muted-foreground">{iter.notes}</p>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
          </TabsContent>

          {/* ── SOP TAB ─────────────────────────────────────────────────────── */}
          <TabsContent value="sop" className="mt-4 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="font-semibold">Standard Operating Procedure</h2>
                <p className="text-sm text-muted-foreground">
                  Generated from your TO-BE process map. Generate the TO-BE map first, then create the SOP here.
                </p>
              </div>
              <div className="flex gap-2">
                {sop && (
                  <Button variant="outline" onClick={printSop} size="sm">
                    <Printer className="h-4 w-4 mr-2" /> Print / Export PDF
                  </Button>
                )}
                <Button onClick={generateSop} disabled={generatingSop} size="sm">
                  <RefreshCw className={cn("h-4 w-4 mr-2", generatingSop && "animate-spin")} />
                  {generatingSop ? "Generating SOP..." : sop ? "Regenerate" : "Generate SOP"}
                </Button>
              </div>
            </div>

            {!sop && !generatingSop && (
              <Card>
                <CardContent className="py-16 text-center text-muted-foreground">
                  <ClipboardList className="h-12 w-12 mx-auto mb-4 opacity-30" />
                  <p className="font-semibold text-lg mb-2">No SOP yet</p>
                  <p className="text-sm mb-6 max-w-md mx-auto">
                    First generate your TO-BE map, then click "Generate SOP" above. Actimise will write step-by-step staff instructions from your future-state process.
                  </p>
                  <Button size="lg" onClick={generateSop} disabled={generatingSop || tobeSteps.length === 0}>
                    Generate SOP
                  </Button>
                  {tobeSteps.length === 0 && (
                    <p className="text-xs text-muted-foreground mt-3">Generate the TO-BE map first to unlock SOP generation.</p>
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
                  <div className="border rounded-lg overflow-hidden shadow-sm bg-card">
                    {/* Title header */}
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
                      <span>Actimise — consultant copy</span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </TabsContent>

        </Tabs>

        {/* Traceability */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <GitMerge className="h-4 w-4 text-indigo-500" /> Traceability
            </CardTitle>
            <CardDescription className="mt-0.5">
              How each recommendation links back to a diagnosed root cause and forward to SOPs and KPI outcomes
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TraceabilityPanel engagementId={engId} compact />
          </CardContent>
        </Card>

        <PhaseClientVisibilityPanel phase="design" engId={engId} />

        <div className="flex items-center justify-between pt-4 border-t gap-3">
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={releaseToClient}
              disabled={releasing || (engagement as any)?.clientVisiblePhase >= 4}
              className="gap-2">
              <Users className="h-4 w-4" />
              {releasing ? "Releasing…" : (engagement as any)?.clientVisiblePhase >= 4 ? "Released to client" : "Release to Client"}
            </Button>
            {(engagement as any)?.clientVisiblePhase >= 4 && (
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
          {currentPhase !== null && currentPhase > 4 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground border rounded px-2 py-1">✓ Design complete</span>
              {!confirmRevert ? (
                <Button variant="ghost" size="sm" onClick={() => setConfirmRevert(true)} className="h-7 text-xs text-destructive/70 hover:text-destructive hover:bg-destructive/10 gap-1">
                  <RotateCcw className="h-3 w-3" />Revert
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-destructive font-medium">Revert to Design?</span>
                  <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={revertPhase} disabled={reverting}>
                    {reverting ? <Loader2 className="h-3 w-3 animate-spin" /> : "Yes, revert"}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmRevert(false)}>Cancel</Button>
                </div>
              )}
            </div>
          ) : (
            <Button onClick={() => advancePhase()} disabled={advancing}>
              {advancing ? "Advancing..." : "Complete Design → Plan"}
              {!advancing && <ChevronRight className="h-4 w-4 ml-2" />}
            </Button>
          )}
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
              The following criteria must be met before advancing to the Plan phase. You may override as the consultant.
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

      {/* Edit Recommendation Dialog */}
      <Dialog open={!!editingRec} onOpenChange={(open) => { if (!open) setEditingRec(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Recommendation</DialogTitle>
            <DialogDescription>Update the details for this recommendation.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div>
              <Label className="text-xs font-medium">Title</Label>
              <Input className="mt-1" value={editRecForm.title} onChange={e => setEditRecForm(f => ({ ...f, title: e.target.value }))} />
            </div>
            <div>
              <Label className="text-xs font-medium">Description</Label>
              <Textarea className="mt-1 min-h-[80px]" value={editRecForm.description} onChange={e => setEditRecForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-medium">Priority</Label>
                <Select value={editRecForm.priority} onValueChange={v => setEditRecForm(f => ({ ...f, priority: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["high","medium","low"].map(p => <SelectItem key={p} value={p} className="text-xs capitalize">{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-medium">Effort</Label>
                <Select value={editRecForm.effort} onValueChange={v => setEditRecForm(f => ({ ...f, effort: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["low","medium","high"].map(p => <SelectItem key={p} value={p} className="text-xs capitalize">{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-medium">Impact</Label>
                <Select value={editRecForm.impact} onValueChange={v => setEditRecForm(f => ({ ...f, impact: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["low","medium","high"].map(p => <SelectItem key={p} value={p} className="text-xs capitalize">{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs font-medium">Expected Benefit</Label>
              <Input className="mt-1" placeholder="e.g. 30% reduction in processing time" value={editRecForm.expectedBenefit} onChange={e => setEditRecForm(f => ({ ...f, expectedBenefit: e.target.value }))} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setEditingRec(null)}>Cancel</Button>
            <Button onClick={saveEditRec} disabled={savingRec}>
              {savingRec ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Saving…</> : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Recommendation Dialog */}
      <Dialog open={showAddRecDialog} onOpenChange={setShowAddRecDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Recommendation</DialogTitle>
            <DialogDescription>Manually add a new improvement recommendation.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div>
              <Label className="text-xs font-medium">Title <span className="text-red-500">*</span></Label>
              <Input className="mt-1" placeholder="e.g. Automate approval notifications" value={addRecForm.title} onChange={e => setAddRecForm(f => ({ ...f, title: e.target.value }))} />
            </div>
            <div>
              <Label className="text-xs font-medium">Description</Label>
              <Textarea className="mt-1 min-h-[70px]" placeholder="Describe the recommendation…" value={addRecForm.description} onChange={e => setAddRecForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-medium">Priority</Label>
                <Select value={addRecForm.priority} onValueChange={v => setAddRecForm(f => ({ ...f, priority: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["high","medium","low"].map(p => <SelectItem key={p} value={p} className="text-xs capitalize">{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-medium">Effort</Label>
                <Select value={addRecForm.effort} onValueChange={v => setAddRecForm(f => ({ ...f, effort: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["low","medium","high"].map(p => <SelectItem key={p} value={p} className="text-xs capitalize">{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-medium">Impact</Label>
                <Select value={addRecForm.impact} onValueChange={v => setAddRecForm(f => ({ ...f, impact: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["low","medium","high"].map(p => <SelectItem key={p} value={p} className="text-xs capitalize">{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs font-medium">Expected Benefit</Label>
              <Input className="mt-1" placeholder="e.g. 30% reduction in processing time" value={addRecForm.expectedBenefit} onChange={e => setAddRecForm(f => ({ ...f, expectedBenefit: e.target.value }))} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setShowAddRecDialog(false)}>Cancel</Button>
            <Button onClick={saveNewRec} disabled={savingRec || !addRecForm.title.trim()}>
              {savingRec ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Adding…</> : "Add Recommendation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConsultantAssistPanel engId={engId} token={token} engagementName={(engagement as any)?.title} currentPhase="design" />
    </EngagementLayout>
  );
}
