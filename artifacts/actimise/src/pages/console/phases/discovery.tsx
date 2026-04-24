import { useState, useRef, useEffect } from "react";
import { useGetDiscovery, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { SmartNextStep } from "@/components/SmartNextStep";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, apiUrl } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  MessageSquare, UserCheck, BarChart2, Globe, RefreshCw, Plus, Trash2,
  ChevronRight, Cpu, Flame, HelpCircle, Database, CheckCircle2, AlertCircle,
  Building2, Bot, Info, AlertTriangle, XCircle, Send, Users, Target,
  Crown, BookOpen, Lock, Unlock, Crosshair, TrendingUp, ArrowRight,
  ClipboardList, Edit2, X, CalendarCheck, CheckCircle, EyeOff, RotateCcw, Loader2
} from "lucide-react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { ConsultantAssistPanel } from "@/components/ConsultantAssistPanel";

interface DiscoveryPageProps { params: { engId: string } }

function ScopeBulletList({ text }: { text: string }) {
  const lines = text.split("\n").map(l => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
  if (!lines.length) return <p className="text-sm text-muted-foreground italic">None specified.</p>;
  return (
    <ul className="space-y-1.5">
      {lines.map((line, i) => (
        <li key={i} className="flex items-start gap-2 text-sm">
          <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-current shrink-0 opacity-50" />
          <span>{line}</span>
        </li>
      ))}
    </ul>
  );
}

function SourceBadge({ source }: { source: "interview" | "confirmed" | "inferred" | "missing" }) {
  const config = {
    interview: { label: "From interview", color: "bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-400" },
    confirmed: { label: "Confirmed", color: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400" },
    inferred: { label: "AI inferred", color: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400" },
    missing:   { label: "Not captured", color: "bg-slate-100 dark:bg-muted/50 border-slate-200 dark:border-slate-700 text-slate-500" },
  }[source];
  return (
    <span className={cn("inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border", config.color)}>
      {source === "inferred" && <Bot className="h-2.5 w-2.5" />}
      {source === "confirmed" && <CheckCircle2 className="h-2.5 w-2.5" />}
      {source === "interview" && <MessageSquare className="h-2.5 w-2.5" />}
      {source === "missing" && <XCircle className="h-2.5 w-2.5" />}
      {config.label}
    </span>
  );
}

const METRIC_CATEGORY_COLORS: Record<string, string> = {
  speed: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  quality: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  cost: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  volume: "bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300",
  compliance: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
  customer: "bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-300",
};

export default function DiscoveryPage({ params }: DiscoveryPageProps) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetDiscovery(engId);
  const { data: engagement } = useGetEngagement(engId);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [researching, setResearching] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [gateError, setGateError] = useState<{ reasons: string[]; actions: string[] } | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [confirmRevert, setConfirmRevert] = useState(false);
  const [streamedResponse, setStreamedResponse] = useState("");
  const [chatMessages, setChatMessages] = useState<{ role: string; content: string }[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Stakeholder dialog
  const [showStakeholderDialog, setShowStakeholderDialog] = useState(false);
  const [stakeholderForm, setStakeholderForm] = useState({
    name: "", role: "", influenceLevel: "medium", interestLevel: "medium", stance: "neutral",
    department: "", captureSessionRequired: false,
    decisionAuthority: "" as string, resistanceReason: "", interviewedInDiscovery: false,
  });
  const [savingStakeholder, setSavingStakeholder] = useState(false);

  // Metric dialog
  const [showMetricDialog, setShowMetricDialog] = useState(false);
  const [metricForm, setMetricForm] = useState({
    metricName: "", currentValue: "", unit: "", notes: "",
    targetValue: "", metricCategory: "" as string, dataSource: "", isEstimate: false,
  });
  const [savingMetric, setSavingMetric] = useState(false);

  // Coverage gap analysis
  const [analysingGaps, setAnalysingGaps] = useState(false);
  const [gapAnalysis, setGapAnalysis] = useState<any>(null);
  const [expandedGaps, setExpandedGaps] = useState<Set<number>>(new Set());

  // Readiness score
  const [readinessScore, setReadinessScore] = useState<any>(null);
  const [loadingReadiness, setLoadingReadiness] = useState(false);

  // Scope tab
  const [scopeForm, setScopeForm] = useState({ scopeInScope: "", scopeOutOfScope: "", scopeBoundaryNotes: "" });
  const [scopeUnlocked, setScopeUnlocked] = useState(false);
  const [suggestingScope, setSuggestingScope] = useState(false);
  const [lockingScope, setLockingScope] = useState(false);

  // NextSteps checklist
  const [nextStepsChecked, setNextStepsChecked] = useState<Record<number, boolean>>({});

  // Consultant context notes (private, feeds AI)
  const [consultantInput, setConsultantInput] = useState("");
  const [processingConsultantInput, setProcessingConsultantInput] = useState(false);
  const [consultantInputSaved, setConsultantInputSaved] = useState(false);

  // Session preparation (Part 1 / Part 7)
  const [sessionType, setSessionType] = useState("");
  const [sessionNotes, setSessionNotes] = useState("");
  const [savingSession, setSavingSession] = useState(false);
  const [processingNotes, setProcessingNotes] = useState(false);
  const [sessionCompleted, setSessionCompleted] = useState(false);
  const [sessionCompletedAt, setSessionCompletedAt] = useState<string | null>(null);
  const [discoveryApproach, setDiscoveryApproach] = useState<string>("");
  const [savingApproach, setSavingApproach] = useState(false);

  // Manually locked fields (Part 4)
  const [lockedFields, setLockedFields] = useState<Set<string>>(new Set());

  // Inline edit (Part 5)
  const [inlineEditField, setInlineEditField] = useState<string | null>(null);
  const [inlineEditValue, setInlineEditValue] = useState("");
  const [savingInline, setSavingInline] = useState(false);

  // Consultant research notes (Part 12)
  const [consultantResearchNotes, setConsultantResearchNotes] = useState("");
  const [savingResearchNotes, setSavingResearchNotes] = useState(false);

  // Website intelligence (Part 13)
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [fetchingWebsite, setFetchingWebsite] = useState(false);
  const [websiteResult, setWebsiteResult] = useState<{
    summary: string; mismatch: boolean; mismatchNote: string | null; url: string;
  } | null>(null);

  const session = (data as any)?.session;
  const context = (data as any)?.clientContext;
  const stakeholders = (data as any)?.stakeholders ?? [];
  const metrics = (data as any)?.baselineMetrics ?? [];
  const research = (data as any)?.marketResearch;

  useEffect(() => {
    if (session?.messages) setChatMessages(session.messages);
  }, [session?.messages?.length]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, streamedResponse]);

  // Load readiness score on mount and when data changes
  useEffect(() => {
    if (context) loadReadinessScore();
  }, [context, stakeholders.length, metrics.length]);

  // Sync scope form with context
  useEffect(() => {
    if (context) {
      setScopeForm({
        scopeInScope: (context as any).scopeInScope ?? "",
        scopeOutOfScope: (context as any).scopeOutOfScope ?? "",
        scopeBoundaryNotes: (context as any).scopeBoundaryNotes ?? "",
      });
    }
  }, [context]);

  // Sync session state from context
  useEffect(() => {
    if (context) {
      setSessionType((context as any).consultantSessionType ?? "");
      setSessionNotes((context as any).consultantSessionNotes ?? "");
      setConsultantResearchNotes((context as any).consultantResearchNotes ?? "");
      setDiscoveryApproach((context as any).selectedApproach ?? "");
      const lockedRaw = (context as any).manuallyLockedFields;
      if (lockedRaw) {
        try { const arr = JSON.parse(lockedRaw); setLockedFields(new Set(Array.isArray(arr) ? arr : [])); }
        catch { setLockedFields(new Set()); }
      } else { setLockedFields(new Set()); }
      if ((context as any).clientWebsiteUrl) {
        setWebsiteUrl((context as any).clientWebsiteUrl);
        if ((context as any).websiteResearchSummary) {
          setWebsiteResult({
            url: (context as any).clientWebsiteUrl,
            summary: (context as any).websiteResearchSummary,
            mismatch: (context as any).websiteMismatchFlag ?? false,
            mismatchNote: (context as any).websiteMismatchNote ?? null,
          });
        }
      }
    }
  }, [context]);

  // Sync consultantSessionCompletedAt
  useEffect(() => {
    const raw = (data as any)?.clientContextRaw;
    if (raw?.consultantSessionCompletedAt) {
      setSessionCompleted(true);
      setSessionCompletedAt(raw.consultantSessionCompletedAt);
    }
  }, [(data as any)?.clientContextRaw]);

  // Pre-load gap analysis from saved knownGaps JSON
  useEffect(() => {
    if (context?.knownGaps && !gapAnalysis) {
      try {
        const parsed = JSON.parse(context.knownGaps);
        if (parsed && (Array.isArray(parsed.gaps) || parsed.coverageScore !== undefined)) {
          setGapAnalysis(parsed);
        }
      } catch { }
    }
  }, [context?.knownGaps]);

  const loadReadinessScore = async () => {
    setLoadingReadiness(true);
    try {
      const score = await apiFetch<any>(`/discovery/${engId}/readiness-score`, token);
      setReadinessScore(score);
    } catch { } finally { setLoadingReadiness(false); }
  };

  const startSession = async () => {
    try {
      const s = await apiFetch<any>(`/discovery/${engId}/session/start`, token, { method: "POST" });
      setChatMessages(s.messages ?? []);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to start session", description: err.message, variant: "destructive" });
    }
  };

  const sendMessage = async () => {
    if (!message.trim() || !session) return;
    const userMsg = message.trim();
    setMessage("");
    setSending(true);
    setStreamedResponse("");
    setChatMessages(prev => [...prev, { role: "user", content: userMsg }]);
    try {
      const res = await fetch(apiUrl(`/discovery/${engId}/session/${session.id}/message`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        },
        credentials: "include",
        body: JSON.stringify({ content: userMsg }),
      });
      if (!res.ok) throw new Error("Failed to send");
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let fullContent = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value);
        for (const line of text.split("\n")) {
          if (line.startsWith("data: ")) {
            const d = JSON.parse(line.slice(6));
            if (d.content) { fullContent += d.content; setStreamedResponse(fullContent); }
            if (d.done) { setChatMessages(prev => [...prev, { role: "assistant", content: fullContent }]); setStreamedResponse(""); }
          }
        }
      }
    } catch (err: any) {
      toast({ title: "Send failed", description: err.message, variant: "destructive" });
    } finally { setSending(false); }
  };

  const extractContext = async () => {
    setExtracting(true);
    try {
      await apiFetch(`/discovery/${engId}/extract-context`, token, { method: "POST" });
      toast({ title: "Context extracted" });
      await refetch();
      loadReadinessScore();
    } catch (err: any) {
      toast({ title: "Extraction failed", description: err.message, variant: "destructive" });
    } finally { setExtracting(false); }
  };

  const runResearch = async () => {
    setResearching(true);
    try {
      await apiFetch(`/discovery/${engId}/research`, token, { method: "POST" });
      toast({ title: "Research complete" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Research failed", description: err.message, variant: "destructive" });
    } finally { setResearching(false); }
  };

  const advancePhase = async (override = false) => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, {
        method: "POST",
        body: JSON.stringify({ override }),
      });
      setGateError(null);
      toast({ title: "Advanced to Capture phase" });
      setLocation(`/console/engagement/${engId}/capture`);
    } catch (err: any) {
      if (err?.status === 422 && err?.data?.blocked) {
        setGateError({ reasons: err.data.reasons ?? [], actions: err.data.actions ?? [] });
      } else {
        toast({ title: "Failed", description: err.message, variant: "destructive" });
      }
    } finally { setAdvancing(false); }
  };

  const releaseToClient = async () => {
    setReleasing(true);
    try {
      await apiFetch(`/engagements/${engId}/release-phase-to-client`, token, { method: "POST" });
      toast({ title: "Phase released", description: "Discovery is now visible to the client." });
      await refetch();
    } catch (err: any) {
      toast({ title: err.message || "Already released", variant: "destructive" });
    } finally { setReleasing(false); }
  };

  const revokeFromClient = async () => {
    setRevoking(true);
    try {
      await apiFetch(`/engagements/${engId}/revoke-phase-from-client`, token, { method: "POST" });
      toast({ title: "Phase pulled back", description: "Discovery is no longer visible to the client." });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to pull back", description: err.message, variant: "destructive" });
    } finally { setRevoking(false); }
  };

  const revertPhase = async () => {
    setReverting(true);
    try {
      await apiFetch(`/engagements/${engId}/revert-phase`, token, { method: "POST" });
      toast({ title: "Phase reverted", description: "Engagement moved back to Discovery." });
      setConfirmRevert(false);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to revert", description: err.message, variant: "destructive" });
    } finally { setReverting(false); }
  };

  const saveStakeholder = async () => {
    if (!stakeholderForm.name.trim() || !stakeholderForm.role.trim()) return;
    setSavingStakeholder(true);
    try {
      const body: any = { ...stakeholderForm };
      if (!body.decisionAuthority) delete body.decisionAuthority;
      await apiFetch(`/discovery/${engId}/stakeholders`, token, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setShowStakeholderDialog(false);
      setStakeholderForm({ name: "", role: "", influenceLevel: "medium", interestLevel: "medium", stance: "neutral", department: "", captureSessionRequired: false, decisionAuthority: "", resistanceReason: "", interviewedInDiscovery: false });
      await refetch();
      loadReadinessScore();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingStakeholder(false); }
  };

  const saveMetric = async () => {
    if (!metricForm.metricName.trim()) return;
    setSavingMetric(true);
    try {
      const body: any = { ...metricForm };
      if (!body.metricCategory) delete body.metricCategory;
      await apiFetch(`/discovery/${engId}/baseline-metrics`, token, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setShowMetricDialog(false);
      setMetricForm({ metricName: "", currentValue: "", unit: "", notes: "", targetValue: "", metricCategory: "", dataSource: "", isEstimate: false });
      await refetch();
      loadReadinessScore();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingMetric(false); }
  };

  const deleteStakeholder = async (id: number) => {
    try {
      await apiFetch(`/discovery/${engId}/stakeholders/${id}`, token, { method: "DELETE" });
      await refetch();
      loadReadinessScore();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const deleteMetric = async (id: number) => {
    try {
      await apiFetch(`/discovery/${engId}/baseline-metrics/${id}`, token, { method: "DELETE" });
      await refetch();
      loadReadinessScore();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const runGapAnalysis = async () => {
    setAnalysingGaps(true);
    try {
      const result = await apiFetch<any>(`/discovery/${engId}/analyse-gaps`, token, { method: "POST" });
      setGapAnalysis(result);
      setNextStepsChecked({});
      toast({ title: "Coverage analysis complete" });
    } catch (err: any) {
      toast({ title: "Gap analysis failed", description: err.message, variant: "destructive" });
    } finally { setAnalysingGaps(false); }
  };

  const suggestScope = async () => {
    setSuggestingScope(true);
    try {
      const result = await apiFetch<any>(`/discovery/${engId}/suggest-scope`, token, { method: "POST" });
      setScopeForm({
        scopeInScope: result.inScope ?? "",
        scopeOutOfScope: result.outOfScope ?? "",
        scopeBoundaryNotes: result.boundaryNotes ?? "",
      });
      toast({ title: "Scope suggested", description: "Review and adjust before locking." });
    } catch (err: any) {
      toast({ title: "Failed to suggest scope", description: err.message, variant: "destructive" });
    } finally { setSuggestingScope(false); }
  };

  const lockScope = async () => {
    setLockingScope(true);
    try {
      await apiFetch(`/discovery/${engId}/lock-scope`, token, {
        method: "PATCH",
        body: JSON.stringify(scopeForm),
      });
      toast({ title: "Scope locked", description: "The process scope has been agreed and locked." });
      setScopeUnlocked(false);
      await refetch();
      loadReadinessScore();
    } catch (err: any) {
      toast({ title: "Failed to lock scope", description: err.message, variant: "destructive" });
    } finally { setLockingScope(false); }
  };

  // Session preparation handlers (Parts 2, 7)
  const saveApproach = async (approach: string) => {
    setSavingApproach(true);
    setDiscoveryApproach(approach);
    try {
      await apiFetch(`/discovery/${engId}/session-type`, token, {
        method: "PATCH",
        body: JSON.stringify({ selectedApproach: approach }),
      });
      toast({ title: "Approach saved" });
      loadReadinessScore();
    } catch (err: any) {
      toast({ title: "Failed to save approach", description: err.message, variant: "destructive" });
    } finally { setSavingApproach(false); }
  };

  const saveSession = async (markCompleted?: boolean) => {
    setSavingSession(true);
    try {
      await apiFetch(`/discovery/${engId}/session-type`, token, {
        method: "PATCH",
        body: JSON.stringify({ sessionType, sessionNotes, completed: markCompleted }),
      });
      if (markCompleted) {
        setSessionCompleted(true);
        setSessionCompletedAt(new Date().toISOString());
      }
      toast({ title: markCompleted ? "Session marked complete" : "Session saved" });
      await refetch();
      loadReadinessScore();
    } catch (err: any) {
      toast({ title: "Failed to save session", description: err.message, variant: "destructive" });
    } finally { setSavingSession(false); }
  };

  const processNotesAI = async () => {
    if (!sessionNotes.trim()) return;
    setProcessingNotes(true);
    try {
      await apiFetch(`/discovery/${engId}/process-notes`, token, {
        method: "POST",
        body: JSON.stringify({ notes: sessionNotes }),
      });
      toast({ title: "Notes extracted", description: "Fields updated where they were previously empty." });
      await refetch();
      loadReadinessScore();
    } catch (err: any) {
      toast({ title: "Extraction failed", description: err.message, variant: "destructive" });
    } finally { setProcessingNotes(false); }
  };

  const processConsultantInput = async () => {
    if (!consultantInput.trim()) return;
    setProcessingConsultantInput(true);
    setConsultantInputSaved(false);
    try {
      await apiFetch(`/discovery/${engId}/process-notes`, token, {
        method: "POST",
        body: JSON.stringify({ notes: consultantInput }),
      });
      toast({ title: "Context updated", description: "The AI has extracted any new information and merged it into the client context." });
      setConsultantInput("");
      setConsultantInputSaved(true);
      await refetch();
      loadReadinessScore();
    } catch (err: any) {
      toast({ title: "Extraction failed", description: err.message, variant: "destructive" });
    } finally { setProcessingConsultantInput(false); }
  };

  // Per-field lock / inline edit handlers (Parts 4, 5, 6)
  const toggleFieldLock = async (field: string) => {
    const nowLocked = !lockedFields.has(field);
    try {
      const result = await apiFetch<any>(`/discovery/${engId}/context`, token, {
        method: "PATCH",
        body: JSON.stringify({ field, value: (context as any)?.[field] ?? null, locked: nowLocked }),
      });
      const lockedRaw = result?.manuallyLockedFields;
      if (lockedRaw) {
        try { setLockedFields(new Set(JSON.parse(lockedRaw))); } catch { /* ignore */ }
      } else { setLockedFields(new Set()); }
    } catch (err: any) {
      toast({ title: "Failed to update lock", description: err.message, variant: "destructive" });
    }
  };

  const startInlineEdit = (field: string) => {
    setInlineEditField(field);
    setInlineEditValue((context as any)?.[field] ?? "");
  };

  const saveInlineEdit = async () => {
    if (!inlineEditField) return;
    setSavingInline(true);
    try {
      await apiFetch(`/discovery/${engId}/context`, token, {
        method: "PATCH",
        body: JSON.stringify({ field: inlineEditField, value: inlineEditValue, locked: lockedFields.has(inlineEditField) }),
      });
      toast({ title: "Field updated" });
      setInlineEditField(null);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to update field", description: err.message, variant: "destructive" });
    } finally { setSavingInline(false); }
  };

  // Research validation notes (Part 12)
  const saveResearchNotes = async () => {
    setSavingResearchNotes(true);
    try {
      await apiFetch(`/discovery/${engId}/context`, token, {
        method: "PATCH",
        body: JSON.stringify({ field: "consultantResearchNotes", value: consultantResearchNotes }),
      });
      toast({ title: "Research notes saved" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    } finally { setSavingResearchNotes(false); }
  };

  const fetchWebsite = async () => {
    if (!websiteUrl.trim()) return;
    setFetchingWebsite(true);
    setWebsiteResult(null);
    try {
      const result = await apiFetch(`/discovery/${engId}/fetch-website`, token, {
        method: "POST",
        body: JSON.stringify({ url: websiteUrl.trim() }),
      });
      setWebsiteResult({
        url: websiteUrl.trim(),
        summary: result.websiteResearchSummary,
        mismatch: result.websiteMismatchFlag,
        mismatchNote: result.websiteMismatchNote,
      });
      toast({ title: "Website researched", description: "Business intelligence summary saved to engagement context." });
      await refetch();
    } catch (err: any) {
      toast({ title: "Could not research website", description: err.message ?? "An error occurred", variant: "destructive" });
    } finally { setFetchingWebsite(false); }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 1: Discovery" phaseKey="discovery">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const scopeAgreedAt = (context as any)?.scopeAgreedAt;
  const scopeIsLocked = !!scopeAgreedAt && !scopeUnlocked;

  // Readiness banner colours
  const readinessTotal = readinessScore?.total ?? 0;
  const readinessStatus = readinessScore?.status ?? "not_ready";
  const readinessBadge = readinessStatus === "complete"
    ? { label: "Discovery complete", cls: "bg-emerald-700 text-white" }
    : readinessStatus === "ready"
    ? { label: "Ready for Capture", cls: "bg-emerald-600 text-white" }
    : readinessStatus === "partially_ready"
    ? { label: "Partially ready", cls: "bg-amber-500 text-white" }
    : { label: "Not ready for Capture", cls: "bg-red-600 text-white" };

  const captureSessionStakeholders = stakeholders.filter((s: any) => s.captureSessionRequired);
  const hasSponsor = stakeholders.some((s: any) => s.decisionAuthority === "sponsor") || !!(context as any)?.programSponsor;

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 1: Discovery" phaseKey="discovery">
      <div className="space-y-4">
        <SmartNextStep
          phaseKey="discovery"
          steps={[
            {
              id: "no-session",
              condition: !session,
              emoji: "💬",
              priority: "urgent",
              title: "Start your discovery interview",
              description: "The first step is a structured AI-guided interview. Answer questions about your organisation and the process you want to improve.",
              tip: "The interview typically takes 15–20 minutes.",
            },
            {
              id: "few-messages",
              condition: !!session && chatMessages.length < 6,
              emoji: "🗣️",
              priority: "urgent",
              title: "Keep the conversation going",
              description: "Your interview has started. Keep answering Alex's questions with full sentences.",
            },
            {
              id: "extract-context",
              condition: !!session && chatMessages.length >= 6 && !context,
              emoji: "📋",
              title: "Extract the key facts from your interview",
              description: "Click 'Re-extract' to pull out structured facts from the conversation.",
            },
            {
              id: "add-stakeholders",
              condition: !!context && stakeholders.length === 0,
              emoji: "👥",
              title: "Add your key stakeholders",
              description: "Context saved. Now add the people involved in this process.",
            },
            {
              id: "all-done",
              condition: !!context && stakeholders.length > 0,
              emoji: "✅",
              title: "Discovery is looking great!",
              description: `You have context captured and ${stakeholders.length} stakeholder${stakeholders.length === 1 ? "" : "s"} added. Check your readiness score and advance when ready.`,
            },
          ]}
        />

        {/* PART 7A — READINESS SCORE BANNER */}
        {context && (
          <Card className="border-2">
            <CardContent className="pt-4 pb-4">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <div className="flex items-center gap-3">
                  <div>
                    <p className="text-sm font-semibold">Discovery Readiness Score</p>
                    <p className="text-xs text-muted-foreground">How ready is this engagement to move to Capture</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className={cn("px-3 py-1 rounded-full text-xs font-semibold", readinessBadge.cls)}>
                    {readinessBadge.label}
                  </span>
                  <div className="text-right">
                    <p className={cn("text-3xl font-bold leading-none", readinessTotal >= 75 ? "text-emerald-600 dark:text-emerald-400" : readinessTotal >= 50 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400")}>
                      {readinessTotal}
                    </p>
                    <p className="text-xs text-muted-foreground">/ 100</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={loadReadinessScore} disabled={loadingReadiness} className="gap-1.5">
                    <RefreshCw className={cn("h-3.5 w-3.5", loadingReadiness && "animate-spin")} />
                    Refresh
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  { label: "Business Case", score: readinessScore?.businessCase?.score ?? 0, max: 40, color: "bg-blue-500" },
                  { label: "Process Definition", score: readinessScore?.processDefinition?.score ?? 0, max: 35, color: "bg-violet-500" },
                  { label: "Stakeholder & Governance", score: readinessScore?.stakeholderGovernance?.score ?? 0, max: 25, color: "bg-emerald-500" },
                ].map(seg => {
                  const pct = Math.round((seg.score / seg.max) * 100);
                  const segColor = pct >= 75 ? seg.color : pct >= 40 ? "bg-amber-500" : "bg-red-500";
                  return (
                    <div key={seg.label} className="space-y-1.5">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-medium text-sm">{seg.label}</span>
                        <span className="text-muted-foreground">{seg.score}/{seg.max}</span>
                      </div>
                      <div className="h-2.5 bg-muted rounded-full overflow-hidden">
                        <div className={cn("h-full rounded-full transition-all", segColor)} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        <Tabs defaultValue={readinessTotal >= 50 ? "interview" : "session"}>
          <TabsList>
            <TabsTrigger value="session" className="gap-2">
              <ClipboardList className="h-4 w-4" />Session Prep
              {sessionCompleted && <CalendarCheck className="h-3 w-3 text-emerald-500 ml-0.5" />}
            </TabsTrigger>
            <TabsTrigger value="consultant-notes" className="gap-2">
              <EyeOff className="h-4 w-4" />Consultant Notes
            </TabsTrigger>
            <TabsTrigger value="interview" className="gap-2"><MessageSquare className="h-4 w-4" />Interview</TabsTrigger>
            <TabsTrigger value="context" className="gap-2"><UserCheck className="h-4 w-4" />Context</TabsTrigger>
            <TabsTrigger value="scope" className="gap-2"><Crosshair className="h-4 w-4" />Scope
              {scopeIsLocked && <Lock className="h-3 w-3 text-emerald-500 ml-0.5" />}
            </TabsTrigger>
            <TabsTrigger value="stakeholders" className="gap-2">
              <Users className="h-4 w-4" />Stakeholders
              {stakeholders.length > 0 && <span className="text-xs bg-primary/10 text-primary rounded-full px-1.5 ml-0.5">{stakeholders.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="metrics" className="gap-2">
              <BarChart2 className="h-4 w-4" />Metrics
              {metrics.length > 0 && <span className="text-xs bg-primary/10 text-primary rounded-full px-1.5 ml-0.5">{metrics.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="research" className="gap-2"><Globe className="h-4 w-4" />Research</TabsTrigger>
          </TabsList>

          {/* SESSION PREPARATION TAB — Part 1 */}
          <TabsContent value="session" className="mt-4">
            <div className="space-y-4">
              {sessionCompleted && (
                <div className="flex items-center gap-2.5 p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10">
                  <CalendarCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">Session completed</p>
                    {sessionCompletedAt && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400">
                        {new Date(sessionCompletedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
                      </p>
                    )}
                  </div>
                  <Button variant="outline" size="sm" className="ml-auto" onClick={() => setSessionCompleted(false)}>
                    Reopen
                  </Button>
                </div>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ClipboardList className="h-5 w-5 text-primary" />
                    Pre-Session Preparation
                  </CardTitle>
                  <CardDescription>Record what you know before meeting the client. AI will extract any fields it can from your notes.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Session type</Label>
                    <Select value={sessionType} onValueChange={setSessionType}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select session type…" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="kick-off-call">Kick-off call</SelectItem>
                        <SelectItem value="discovery-workshop">Discovery workshop</SelectItem>
                        <SelectItem value="desk-review">Desk review</SelectItem>
                        <SelectItem value="stakeholder-interview">Stakeholder interview</SelectItem>
                        <SelectItem value="data-review">Data review</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Part 7B — Programme Approach Selector */}
                  <div className="space-y-2">
                    <Label>Programme Approach</Label>
                    <p className="text-xs text-muted-foreground">Select the delivery approach before Discovery ends — this shapes recommendations and resource planning throughout the programme. You can change it later.</p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-1">
                      {([
                        {
                          id: "lean-tactical",
                          label: "Lean / Tactical",
                          icon: "⚡",
                          desc: "Quick wins and targeted fixes. Minimal disruption. Typically 4–8 weeks.",
                          color: "border-green-300 dark:border-green-500/40 bg-green-50 dark:bg-green-500/10",
                          activeColor: "border-green-500 dark:border-green-400 ring-2 ring-green-400",
                          badge: "bg-green-100 text-green-700 dark:text-green-400",
                        },
                        {
                          id: "practical-improvement",
                          label: "Practical Improvement",
                          icon: "🔧",
                          desc: "Structured redesign with moderate change. Balanced pace. Typically 8–16 weeks.",
                          color: "border-blue-300 dark:border-blue-500/40 bg-blue-50 dark:bg-blue-500/10",
                          activeColor: "border-blue-500 dark:border-blue-400 ring-2 ring-blue-400",
                          badge: "bg-blue-100 text-blue-700 dark:text-blue-400",
                        },
                        {
                          id: "optimal-redesign",
                          label: "Optimal Redesign",
                          icon: "🏗️",
                          desc: "Full process transformation with technology. Highest impact. Typically 12–24 weeks.",
                          color: "border-purple-300 dark:border-purple-500/40 bg-purple-50 dark:bg-purple-500/10",
                          activeColor: "border-purple-500 dark:border-purple-400 ring-2 ring-purple-400",
                          badge: "bg-purple-100 text-purple-700 dark:text-purple-400",
                        },
                      ] as const).map(a => {
                        const isSelected = discoveryApproach === a.id;
                        return (
                          <button
                            key={a.id}
                            type="button"
                            disabled={savingApproach}
                            onClick={() => saveApproach(a.id)}
                            className={cn(
                              "w-full text-left rounded-xl border-2 p-3 transition-all",
                              isSelected ? a.activeColor : cn(a.color, "hover:border-opacity-70")
                            )}
                          >
                            <div className="flex items-center gap-2 mb-1.5">
                              <span className="text-base">{a.icon}</span>
                              <span className="text-sm font-semibold">{a.label}</span>
                              {isSelected && (
                                <span className={cn("ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded-full", a.badge)}>
                                  Selected
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground leading-relaxed">{a.desc}</p>
                          </button>
                        );
                      })}
                    </div>
                    {discoveryApproach && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        ✓ Approach selected — this unlocks +5 readiness points and is carried through the programme
                      </p>
                    )}
                    {!discoveryApproach && (
                      <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                        Select an approach above before advancing to Capture
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label>Pre-session notes</Label>
                    <p className="text-xs text-muted-foreground">What do you already know? Include any context from the sales stage, previous conversations, or desk research. AI will extract structured fields from this.</p>
                    <Textarea
                      placeholder="e.g. Client is a mid-size insurance firm in Manchester. The ops director reached out after a failed RPA attempt last year. They process approx 3000 claims per month and the main pain is the manual triage step which causes a 48h delay…"
                      value={sessionNotes}
                      onChange={e => setSessionNotes(e.target.value)}
                      rows={8}
                      className="resize-none font-mono text-sm"
                    />
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <Button variant="outline" onClick={() => saveSession()} disabled={savingSession}>
                      {savingSession ? <RefreshCw className="h-4 w-4 mr-2 animate-spin" /> : null}
                      Save notes
                    </Button>
                    <Button
                      variant="outline"
                      onClick={processNotesAI}
                      disabled={processingNotes || !sessionNotes.trim()}
                      className="gap-2"
                    >
                      <Bot className={cn("h-4 w-4", processingNotes && "animate-pulse")} />
                      {processingNotes ? "Extracting fields…" : "Extract fields from notes"}
                    </Button>
                    {!sessionCompleted && (
                      <Button
                        onClick={() => saveSession(true)}
                        disabled={savingSession}
                        className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <CalendarCheck className="h-4 w-4" />
                        Mark session complete (+5 readiness pts)
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Dynamic session agenda checklist */}
              {readinessScore && readinessScore.total < 90 && (() => {
                const agendaItems: { icon: string; text: string; priority: "critical" | "high" | "medium" }[] = [];

                if (!readinessScore?.businessCase?.score || readinessScore.businessCase.score < 15) {
                  agendaItems.push({ icon: "🎯", text: "Transaction volume — how many times does this process run per month or year?", priority: "critical" });
                }
                if (!readinessScore?.businessCase?.score || readinessScore.businessCase.score < 30) {
                  agendaItems.push({ icon: "⏱", text: "Cycle time — how long does one instance take from start to finish?", priority: "critical" });
                }
                if (readinessScore?.businessCase?.score < 40) {
                  agendaItems.push({ icon: "💷", text: "Cost or rework indicator — what does this problem cost, even roughly?", priority: "high" });
                }
                if (!(context as any)?.processTrigger) {
                  agendaItems.push({ icon: "▶️", text: "Process trigger — what specific event starts this process?", priority: "high" });
                }
                if (!(context as any)?.processEndState) {
                  agendaItems.push({ icon: "🏁", text: "Process end state — what does 'done' look like for one instance?", priority: "high" });
                }
                if (!(context as any)?.scopeInScope) {
                  agendaItems.push({ icon: "📐", text: "Scope definition — agree what is in and out of scope before Capture begins", priority: "high" });
                }
                if (!(context as any)?.programSponsor && !stakeholders.some((s: any) => s.decisionAuthority === "sponsor")) {
                  agendaItems.push({ icon: "👑", text: "Programme sponsor — who internally has authority to make changes happen?", priority: "critical" });
                }
                if (!(context as any)?.accountableOwner) {
                  agendaItems.push({ icon: "🎯", text: "Process owner — who is formally accountable if this process fails?", priority: "high" });
                }
                if (!(context as any)?.captureSessionCandidates && !stakeholders.some((s: any) => s.captureSessionRequired)) {
                  agendaItems.push({ icon: "👥", text: "Capture session candidates — who actually does this work day to day?", priority: "medium" });
                }
                if (!(context as any)?.regulatoryContext && context?.sector?.toLowerCase().match(/financ|insurance|wealth|invest|bank|fca|mortgage/)) {
                  agendaItems.push({ icon: "⚖️", text: "Regulatory context — what FCA or compliance obligations touch this process?", priority: "high" });
                }

                const sorted = [
                  ...agendaItems.filter(i => i.priority === "critical"),
                  ...agendaItems.filter(i => i.priority === "high"),
                  ...agendaItems.filter(i => i.priority === "medium"),
                ];

                const priorityBadge = (p: "critical" | "high" | "medium") => {
                  if (p === "critical") return <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/30">Critical</span>;
                  if (p === "high") return <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">High</span>;
                  return <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">Medium</span>;
                };

                return (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <ClipboardList className="h-5 w-5 text-amber-600" />
                        What to establish in this session
                        {sorted.length > 0 && (
                          <span className="ml-auto text-xs font-medium text-muted-foreground">{sorted.length} item{sorted.length !== 1 ? "s" : ""} to cover</span>
                        )}
                      </CardTitle>
                      <CardDescription>Based on your current readiness score</CardDescription>
                    </CardHeader>
                    <CardContent>
                      {sorted.length === 0 ? (
                        <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30">
                          <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
                          <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300">All key items covered — you're ready for Capture</p>
                        </div>
                      ) : (
                        <div className="divide-y">
                          {sorted.map((item, i) => (
                            <div key={i} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                              <span className="text-base leading-none mt-0.5 shrink-0">{item.icon}</span>
                              <p className="text-sm flex-1 leading-snug">{item.text}</p>
                              {priorityBadge(item.priority)}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })()}
            </div>
          </TabsContent>

          {/* CONSULTANT NOTES TAB — private context input, not visible to client */}
          <TabsContent value="consultant-notes" className="mt-4">
            <div className="space-y-4">
              {/* Header card */}
              <Card className="border-amber-200/60 dark:border-amber-500/20 bg-amber-50/40 dark:bg-amber-500/5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <EyeOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    Consultant Context Notes
                    <Badge variant="outline" className="ml-1 text-[10px] px-1.5 py-0 h-4 bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30">
                      Not visible to client
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-amber-700/70 dark:text-amber-400/60">
                    Add any information you have gathered outside the interview — from emails, calls, secondary research, client documents, or post-session follow-ups. The AI will extract structured context fields from your notes and merge them into the engagement, filling any gaps left from the interview. These notes are never shown to the client.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Textarea
                    value={consultantInput}
                    onChange={e => { setConsultantInput(e.target.value); setConsultantInputSaved(false); }}
                    placeholder={`Write anything you know about this engagement that would help the AI:\n\n• Context from sales emails or pre-sales calls\n• What the client mentioned informally that wasn't captured in the interview\n• Documents or data the client sent over\n• Your own professional assessment of risks, dynamics, or priorities\n• Corrections to anything the AI misunderstood\n• Names of key people, their roles, or political dynamics\n\nExample: "Client mentioned in a follow-up email that the compliance team is resistant to change — they had a bad experience with a failed system implementation in 2022. The CFO (James Hartley) is the actual sponsor, not the ops director. Volume figure of 800/month was for one region only — total across all regions is approx 3,200/month."`}
                    rows={12}
                    className="resize-y font-mono text-sm bg-white dark:bg-background border-amber-200 dark:border-amber-500/30 focus-visible:ring-amber-400/40"
                  />
                  <div className="flex items-center gap-3 flex-wrap">
                    <Button
                      onClick={processConsultantInput}
                      disabled={processingConsultantInput || !consultantInput.trim()}
                      className="gap-2 bg-amber-600 hover:bg-amber-700 text-white"
                    >
                      <Bot className={cn("h-4 w-4", processingConsultantInput && "animate-pulse")} />
                      {processingConsultantInput ? "Processing…" : "Process with AI"}
                    </Button>
                    {consultantInputSaved && (
                      <span className="flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-4 w-4" />
                        Context updated — new information merged into client context
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    The AI will only fill context fields that are currently empty — it will not overwrite anything that was captured in the interview. After processing, check the <strong>Context</strong> tab to review what was updated.
                  </p>
                </CardContent>
              </Card>

              {/* Show already-captured session notes for reference */}
              {sessionNotes && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2 text-muted-foreground">
                      <ClipboardList className="h-3.5 w-3.5" />
                      Pre-session notes (from Session Prep tab)
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xs text-muted-foreground whitespace-pre-wrap line-clamp-6 font-mono">{sessionNotes}</p>
                    <p className="text-xs text-muted-foreground/60 mt-2 italic">These notes were entered before the session. Use the input above to add anything gathered since.</p>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>

          {/* INTERVIEW TAB */}
          <TabsContent value="interview" className="mt-4 space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
              <div>
                <p className="text-sm font-semibold text-blue-800">One process at a time</p>
                <p className="text-xs text-blue-700 mt-0.5 leading-relaxed">
                  This platform is designed to focus on a single, clearly defined process per engagement. Keeping the scope narrow ensures the analysis stays accurate, the map stays clean, and the recommendations stay actionable. Do not branch into multiple processes — if a second process is identified, capture it as a separate engagement.
                </p>
              </div>
            </div>
            <Card>
              <CardHeader>
                <CardTitle>AI Discovery Interview</CardTitle>
                <CardDescription>A structured conversation to understand your process, organisation, and key problems.</CardDescription>
              </CardHeader>
              <CardContent>
                {!session ? (
                  <div className="text-center py-8">
                    <MessageSquare className="h-10 w-10 mx-auto mb-3 text-muted-foreground opacity-50" />
                    <p className="font-medium mb-2">No interview session started</p>
                    <p className="text-sm text-muted-foreground mb-4">Start an AI-guided discovery interview to capture your process context</p>
                    <Button onClick={startSession}>Start Discovery Interview</Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="h-96 overflow-y-auto border rounded-lg p-4 bg-muted/20 space-y-3">
                      {chatMessages.map((msg, i) => (
                        <div key={i} className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}>
                          <div className={cn(
                            "max-w-[80%] rounded-lg p-3 text-sm",
                            msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-background border"
                          )}>
                            {msg.content}
                          </div>
                        </div>
                      ))}
                      {streamedResponse && (
                        <div className="flex justify-start">
                          <div className="max-w-[80%] rounded-lg p-3 text-sm bg-background border">
                            {streamedResponse}
                            <span className="inline-block w-1 h-4 bg-foreground ml-1 animate-pulse" />
                          </div>
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>
                    <div className="flex gap-2">
                      <Textarea
                        placeholder="Type your answer… (Enter to send, Shift+Enter for new line)"
                        value={message}
                        onChange={e => setMessage(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                        rows={2}
                        className="resize-none"
                        disabled={sending}
                      />
                      <Button onClick={sendMessage} disabled={sending || !message.trim()}>
                        {sending ? "..." : "Send"}
                      </Button>
                    </div>
                    {chatMessages.length > 4 && (
                      <div className="flex gap-2">
                        <Button variant="outline" onClick={extractContext} disabled={extracting}>
                          <RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />
                          {extracting ? "Extracting…" : "Extract Context from Interview"}
                        </Button>
                        <Button variant="outline" onClick={runGapAnalysis} disabled={analysingGaps || !context}>
                          <AlertCircle className={cn("h-4 w-4 mr-2", analysingGaps && "animate-spin")} />
                          {analysingGaps ? "Analysing…" : "Run Coverage Analysis"}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* CONTEXT TAB */}
          <TabsContent value="context" className="mt-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold">Process Intake Model</h3>
                <p className="text-sm text-muted-foreground">10 dimensions extracted from the discovery interview</p>
              </div>
              {session && (
                <Button variant="outline" size="sm" onClick={extractContext} disabled={extracting}>
                  <RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />
                  Re-extract
                </Button>
              )}
            </div>

            {!context ? (
              <div className="text-center py-12 border-2 border-dashed rounded-xl text-muted-foreground">
                <MessageSquare className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No context extracted yet</p>
                <p className="text-sm">Complete the discovery interview or add pre-session notes first, then extract context</p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Part 9 — Consultant session record card */}
                {(sessionType || sessionCompleted) && (
                  <Card className="border-l-4 border-l-emerald-500 bg-emerald-50/30 dark:bg-emerald-500/5">
                    <CardContent className="pt-3 pb-3">
                      <div className="flex items-center gap-2 mb-1.5">
                        <ClipboardList className="h-3.5 w-3.5 text-emerald-600" />
                        <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 uppercase tracking-wide">Consultant Session Record</p>
                        {sessionCompleted && (
                          <span className="ml-auto flex items-center gap-1 text-[10px] font-medium bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 rounded-full px-2 py-0.5">
                            <CalendarCheck className="h-2.5 w-2.5" />
                            Completed {sessionCompletedAt ? new Date(sessionCompletedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""}
                          </span>
                        )}
                      </div>
                      {sessionType && <p className="text-xs text-muted-foreground">Type: <span className="font-medium text-foreground capitalize">{sessionType.replace(/-/g, " ")}</span></p>}
                      {sessionNotes && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{sessionNotes.slice(0, 200)}{sessionNotes.length > 200 ? "…" : ""}</p>}
                    </CardContent>
                  </Card>
                )}

                {/* Source legend */}
                <div className="flex items-center gap-3 flex-wrap px-1">
                  <span className="text-xs text-muted-foreground font-medium">Data source:</span>
                  {(["interview", "inferred", "confirmed", "missing"] as const).map(s => <SourceBadge key={s} source={s} />)}
                  <span className="text-xs text-muted-foreground ml-auto flex items-center gap-1"><Lock className="h-2.5 w-2.5" /> = locked from re-extract</span>
                </div>

                {/* 1 – The Process */}
                <Card className="border-l-4 border-l-primary">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <Cpu className="h-3.5 w-3.5 text-primary" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold">1. The Process</p>
                        <p className="text-xs text-muted-foreground">What is being analysed and what flows through it</p>
                      </div>
                      <SourceBadge source={context.targetProcess ? "interview" : "missing"} />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                      {["targetProcess","problemStatement","successCriteria"].map(field => {
                        const val = (context as any)[field];
                        const label = field === "targetProcess" ? "Target process" : field === "problemStatement" ? "Problem statement" : "Success criteria";
                        const colSpan = field !== "targetProcess" ? "col-span-2" : "";
                        const isLocked = lockedFields.has(field);
                        const isEditing = inlineEditField === field;
                        if (!val && !isEditing) return null;
                        return (
                          <div key={field} className={colSpan}>
                            <div className="flex items-center gap-1 mb-0.5">
                              <p className="text-xs text-muted-foreground uppercase tracking-wider flex-1">{label}</p>
                              <button title={isLocked ? "Unlock field" : "Lock field from re-extract"} onClick={() => toggleFieldLock(field)} className={cn("p-0.5 rounded transition-colors", isLocked ? "text-primary" : "text-muted-foreground hover:text-primary")}>
                                {isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                              </button>
                              <button title="Edit field" onClick={() => isEditing ? setInlineEditField(null) : startInlineEdit(field)} className="p-0.5 rounded text-muted-foreground hover:text-primary transition-colors">
                                {isEditing ? <X className="h-3 w-3" /> : <Edit2 className="h-3 w-3" />}
                              </button>
                            </div>
                            {isEditing ? (
                              <div className="space-y-1.5">
                                <Textarea value={inlineEditValue} onChange={e => setInlineEditValue(e.target.value)} rows={2} className="text-xs resize-none" />
                                <Button size="sm" onClick={saveInlineEdit} disabled={savingInline} className="h-6 text-xs px-2">
                                  {savingInline ? "Saving…" : "Save"}
                                </Button>
                              </div>
                            ) : (
                              <p className={cn("font-medium", field === "successCriteria" && "text-sm bg-slate-50 dark:bg-muted/30 rounded-lg p-2.5 font-normal")}>{val}</p>
                            )}
                          </div>
                        );
                      })}
                      {(context as any).processObject && (
                        <div>
                          <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">What flows through it</p>
                          <p className="font-medium">{(context as any).processObject}</p>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* 2 – The Organisation */}
                <Card className="border-l-4 border-l-slate-300">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-muted/50 flex items-center justify-center shrink-0">
                        <Building2 className="h-3.5 w-3.5 text-slate-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold">2. The Organisation</p>
                        <p className="text-xs text-muted-foreground">Who they are and where they operate</p>
                      </div>
                      <SourceBadge source={(context.sector || context.companySize) ? "interview" : "missing"} />
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                      {context.sector && <div><p className="text-xs text-muted-foreground mb-0.5">Sector</p><p className="font-medium">{context.sector}</p></div>}
                      {context.companySize && <div><p className="text-xs text-muted-foreground mb-0.5">Size</p><p className="font-medium">{context.companySize}</p></div>}
                      {context.geography && <div className="col-span-2"><p className="text-xs text-muted-foreground mb-0.5">Geography</p><p className="font-medium">{context.geography}</p></div>}
                    </div>
                    {context.businessDescription && (
                      <div className="mt-3 pt-3 border-t text-sm">
                        <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Business description</p>
                        <p className="text-muted-foreground">{context.businessDescription}</p>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* 3 – Who's Involved */}
                <Card className="border-l-4 border-l-blue-400">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-500/10 flex items-center justify-center shrink-0">
                        <UserCheck className="h-3.5 w-3.5 text-blue-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold">3. Who's Involved</p>
                        <p className="text-xs text-muted-foreground">People who touch the process</p>
                      </div>
                      <SourceBadge source={stakeholders.length > 0 ? "confirmed" : "missing"} />
                    </div>
                    {stakeholders.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {stakeholders.slice(0, 8).map((s: any) => (
                          <div key={s.id} className="flex items-center gap-1.5 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-full px-2.5 py-1 text-xs">
                            {s.decisionAuthority === "sponsor" && <Crown className="h-3 w-3 text-amber-500" />}
                            {s.decisionAuthority === "process_owner" && <Target className="h-3 w-3 text-blue-600" />}
                            <span className="font-medium text-blue-900 dark:text-blue-200">{s.name}</span>
                            <span className="text-blue-600">·</span>
                            <span className="text-blue-700 dark:text-blue-400">{s.role}</span>
                            {s.stance === "champion" && <CheckCircle2 className="h-3 w-3 text-green-500" />}
                            {(s.stance === "blocker" || s.stance === "sceptic") && <AlertCircle className="h-3 w-3 text-red-500" />}
                          </div>
                        ))}
                        {stakeholders.length > 8 && (
                          <span className="text-xs text-muted-foreground px-2 py-1">+{stakeholders.length - 8} more → see Stakeholders tab</span>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No stakeholders added yet — go to the Stakeholders tab to add them</p>
                    )}
                  </CardContent>
                </Card>

                {/* 4 – Systems in Use */}
                <Card className="border-l-4 border-l-violet-400">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-violet-50 flex items-center justify-center shrink-0">
                        <Database className="h-3.5 w-3.5 text-violet-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold">4. Systems in Use</p>
                        <p className="text-xs text-muted-foreground">Tools and platforms involved in the process</p>
                      </div>
                      <SourceBadge source={context.systemsInUse ? "interview" : "missing"} />
                    </div>
                    {context.systemsInUse ? (
                      <div className="flex flex-wrap gap-1.5">
                        {context.systemsInUse.split(/,\s*/).filter(Boolean).map((sys: string, i: number) => (
                          <span key={i} className="bg-violet-50 border border-violet-200 text-violet-800 text-xs font-medium px-2.5 py-1 rounded-full">
                            {sys.trim()}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground italic">Not captured — re-extract or add manually</p>
                    )}
                  </CardContent>
                </Card>

                {/* 5 – Pain Observed */}
                <Card className="border-l-4 border-l-red-400">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-red-50 dark:bg-red-500/10 flex items-center justify-center shrink-0">
                        <Flame className="h-3.5 w-3.5 text-red-500" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold">5. Pain Observed</p>
                        <p className="text-xs text-muted-foreground">Known problems and friction points</p>
                      </div>
                      <SourceBadge source={context.painPoints ? "interview" : "missing"} />
                    </div>
                    {context.painPoints ? (
                      <ul className="space-y-1.5">
                        {context.painPoints.split(/,\s*|\n/).filter(Boolean).map((p: string, i: number) => (
                          <li key={i} className="flex items-start gap-2 text-sm">
                            <span className="text-red-500 mt-0.5 shrink-0">•</span>
                            <span>{p.trim()}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-muted-foreground italic">No pain points captured yet</p>
                    )}
                  </CardContent>
                </Card>

                {/* 6 – Data Available */}
                <Card className="border-l-4 border-l-green-400">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-green-50 dark:bg-green-500/10 flex items-center justify-center shrink-0">
                        <BarChart2 className="h-3.5 w-3.5 text-green-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold">6. Data Available</p>
                        <p className="text-xs text-muted-foreground">Baseline metrics and performance data provided</p>
                      </div>
                      <SourceBadge source={metrics.length > 0 ? "confirmed" : "missing"} />
                    </div>
                    {metrics.length > 0 ? (
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                        {metrics.slice(0, 6).map((m: any) => (
                          <div key={m.id} className="bg-green-50 dark:bg-green-500/10 border border-green-100 dark:border-green-500/20 rounded-lg p-2 text-xs">
                            <p className="font-semibold text-green-900 dark:text-green-200">{m.currentValue ?? "—"} {m.unit}</p>
                            <p className="text-green-700 dark:text-green-400">{m.metricName}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground italic">No baseline metrics captured yet — see the Metrics tab</p>
                    )}
                  </CardContent>
                </Card>

                {/* 7 – Unknown / Gaps */}
                <Card className="border-l-4 border-l-amber-400">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center shrink-0">
                        <HelpCircle className="h-3.5 w-3.5 text-amber-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold">7. What's Still Unknown</p>
                        <p className="text-xs text-muted-foreground">Gaps, assumptions, and items needing verification</p>
                      </div>
                      <SourceBadge source={(context as any).knownGaps ? "inferred" : "missing"} />
                    </div>
                    <div className="space-y-3 text-sm">
                      {(context as any).knownGaps ? (() => {
                        const SEVERITY_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
                        const SEVERITY_STYLES: Record<string, string> = {
                          critical: "text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-500/20 border-red-200 dark:border-red-500/30",
                          high: "text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-500/20 border-amber-200 dark:border-amber-500/30",
                          medium: "text-yellow-700 dark:text-yellow-300 bg-yellow-100 dark:bg-yellow-500/20 border-yellow-200 dark:border-yellow-500/30",
                          low: "text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-muted/30 border-slate-200 dark:border-slate-700",
                        };
                        let parsed: any = null;
                        try { parsed = JSON.parse((context as any).knownGaps); } catch { }

                        if (parsed && Array.isArray(parsed.gaps) && parsed.gaps.length > 0) {
                          const sorted = [...parsed.gaps].sort((a: any, b: any) =>
                            (SEVERITY_ORDER[a.severity] ?? 4) - (SEVERITY_ORDER[b.severity] ?? 4)
                          );
                          return (
                            <div className="space-y-2.5">
                              {parsed.coverageSummary && (
                                <p className="text-xs text-muted-foreground italic pb-1 border-b">{parsed.coverageSummary}</p>
                              )}
                              {sorted.map((gap: any, i: number) => (
                                <div key={i} className="space-y-1.5">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className={cn("text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded border", SEVERITY_STYLES[gap.severity] ?? SEVERITY_STYLES.low)}>
                                      {gap.severity}
                                    </span>
                                    <span className="text-sm font-semibold">{gap.area}</span>
                                  </div>
                                  {gap.gapDescription && (
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                      <span className="font-medium text-slate-600 dark:text-slate-400">Why it matters: </span>
                                      {gap.gapDescription}
                                    </p>
                                  )}
                                  {gap.recommendation && (
                                    <p className="text-xs leading-relaxed text-blue-700 dark:text-blue-400">
                                      <span className="font-medium">Action: </span>
                                      {gap.recommendation}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        }

                        // Fallback: plain text bullets
                        return (
                          <ul className="space-y-1.5">
                            {(context as any).knownGaps.split(/\n/).filter(Boolean).map((g: string, i: number) => (
                              <li key={i} className="flex items-start gap-2">
                                <span className="text-amber-500 mt-0.5 shrink-0">?</span>
                                <span className="text-xs">{g.trim()}</span>
                              </li>
                            ))}
                          </ul>
                        );
                      })() : null}

                      {context.constraints && (
                        <div className="p-2.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 rounded-lg">
                          <p className="text-xs font-medium text-amber-800 dark:text-amber-300 mb-1">Constraints identified</p>
                          <p className="text-xs text-amber-700 dark:text-amber-400">{context.constraints}</p>
                        </div>
                      )}
                      {context.previousAttempts && context.previousAttempts !== "None" && (
                        <div className="p-2.5 bg-slate-50 dark:bg-muted/30 border border-slate-100 dark:border-slate-800 rounded-lg">
                          <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Previous improvement attempts</p>
                          <p className="text-xs text-slate-600">{context.previousAttempts}</p>
                        </div>
                      )}
                      {!(context as any).knownGaps && !context.constraints && (
                        <p className="text-muted-foreground italic text-xs">No gaps or constraints identified — consider running the Gap Analysis below</p>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* 8 – Process Quantification */}
                <Card className="border-l-4 border-l-green-500">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-green-50 dark:bg-green-500/10 flex items-center justify-center shrink-0">
                        <TrendingUp className="h-3.5 w-3.5 text-green-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold">8. Process Quantification</p>
                        <p className="text-xs text-muted-foreground">Volume, speed, and cost data that enable a business case</p>
                      </div>
                      {(() => {
                        const bcr = (context as any).businessCaseReadiness;
                        if (!bcr || bcr === "none") return <Badge className="bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300">None</Badge>;
                        if (bcr === "weak") return <Badge className="bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300">Weak</Badge>;
                        if (bcr === "moderate") return <Badge className="bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300">Moderate</Badge>;
                        return <Badge className="bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300">Strong</Badge>;
                      })()}
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      {[
                        { label: "Process volume", field: "processVolume" },
                        { label: "Cycle time", field: "estimatedCycleTime" },
                        { label: "Error / rework rate", field: "errorOrReworkRate" },
                        { label: "Estimated cost impact", field: "estimatedCostImpact" },
                      ].map(({ label, field }) => {
                        const value = (context as any)[field];
                        const isLocked = lockedFields.has(field);
                        const isEditing = inlineEditField === field;
                        return (
                          <div key={field}>
                            <div className="flex items-center gap-1 mb-0.5">
                              <p className="text-xs text-muted-foreground flex-1">{label}</p>
                              <button title={isLocked ? "Unlock" : "Lock"} onClick={() => toggleFieldLock(field)} className={cn("p-0.5 rounded transition-colors", isLocked ? "text-primary" : "text-muted-foreground hover:text-primary")}>
                                {isLocked ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
                              </button>
                              <button title="Edit" onClick={() => isEditing ? setInlineEditField(null) : startInlineEdit(field)} className="p-0.5 rounded text-muted-foreground hover:text-primary transition-colors">
                                {isEditing ? <X className="h-2.5 w-2.5" /> : <Edit2 className="h-2.5 w-2.5" />}
                              </button>
                            </div>
                            {isEditing ? (
                              <div className="space-y-1">
                                <Input value={inlineEditValue} onChange={e => setInlineEditValue(e.target.value)} className="h-7 text-xs" />
                                <Button size="sm" onClick={saveInlineEdit} disabled={savingInline} className="h-5 text-xs px-2">
                                  {savingInline ? "…" : "Save"}
                                </Button>
                              </div>
                            ) : (
                              value
                                ? <p className="font-medium">{value}</p>
                                : <span className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-2 py-0.5 rounded-full">Not captured</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {(!(context as any).businessCaseReadiness || (context as any).businessCaseReadiness === "weak" || (context as any).businessCaseReadiness === "none") && (
                      <div className="mt-3 pt-3 border-t flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>Without volume and cost data the business case will be directional only. Push for at least monthly volume and a rough cost per case before Capture.</span>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* 9 – Programme Governance */}
                <Card className="border-l-4 border-l-indigo-500">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center shrink-0">
                        <Crown className="h-3.5 w-3.5 text-indigo-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold">9. Programme Governance</p>
                        <p className="text-xs text-muted-foreground">Sponsor, owner, candidates, and political landscape</p>
                      </div>
                    </div>
                    <div className="space-y-3 text-sm">
                      {[
                        { label: "Programme Sponsor", field: "programSponsor", icon: <Crown className="h-3 w-3 text-amber-500" />, emptyMsg: "No sponsor identified — high risk", emptyColor: "text-red-700 bg-red-50 dark:bg-red-900/20", chipColor: "bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200" },
                        { label: "Accountable Owner", field: "accountableOwner", icon: <Target className="h-3 w-3 text-blue-500" />, emptyMsg: "No owner identified", emptyColor: "text-amber-700 bg-amber-50 dark:bg-amber-900/20", chipColor: "bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-500/30 text-blue-900 dark:text-blue-200" },
                      ].map(({ label, field, icon, emptyMsg, emptyColor, chipColor }) => {
                        const value = (context as any)[field];
                        const isLocked = lockedFields.has(field);
                        const isEditing = inlineEditField === field;
                        return (
                          <div key={field} className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs text-muted-foreground w-36 shrink-0">{label}</span>
                            {isEditing ? (
                              <div className="flex items-center gap-1.5 flex-1">
                                <Input value={inlineEditValue} onChange={e => setInlineEditValue(e.target.value)} className="h-7 text-xs flex-1" />
                                <Button size="sm" onClick={saveInlineEdit} disabled={savingInline} className="h-6 text-xs px-2">{savingInline ? "…" : "Save"}</Button>
                                <button onClick={() => setInlineEditField(null)} className="p-0.5 text-muted-foreground hover:text-red-500"><X className="h-3 w-3" /></button>
                              </div>
                            ) : (
                              value
                                ? <span className={cn("flex items-center gap-1.5 border rounded-full px-2.5 py-0.5 text-xs font-medium", chipColor)}>{icon}{value}</span>
                                : <span className={cn("text-xs px-2 py-0.5 rounded-full", emptyColor)}>{emptyMsg}</span>
                            )}
                            <div className="flex items-center gap-1 ml-auto">
                              <button title={isLocked ? "Unlock" : "Lock"} onClick={() => toggleFieldLock(field)} className={cn("p-0.5 rounded transition-colors", isLocked ? "text-primary" : "text-muted-foreground hover:text-primary")}>
                                {isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                              </button>
                              <button title="Edit" onClick={() => isEditing ? setInlineEditField(null) : startInlineEdit(field)} className="p-0.5 rounded text-muted-foreground hover:text-primary transition-colors">
                                <Edit2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      {(context as any).regulatoryContext && (
                        <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-500/30 rounded-lg">
                          <p className="text-xs font-semibold text-indigo-800 dark:text-indigo-300 mb-1">Regulatory context</p>
                          <p className="text-xs text-indigo-700 dark:text-indigo-400">{(context as any).regulatoryContext}</p>
                        </div>
                      )}
                      {(context as any).knownResistors && (
                        <div className="flex items-start gap-2">
                          <span className="text-xs text-muted-foreground w-36 shrink-0 pt-0.5">Known resistors</span>
                          <div className="flex flex-wrap gap-1">
                            {(context as any).knownResistors.split(/,\s*|\n/).filter(Boolean).map((r: string, i: number) => (
                              <span key={i} className="text-xs bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 rounded-full px-2 py-0.5">
                                ⚠️ {r.trim()}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {(context as any).captureSessionCandidates && (
                        <div className="flex items-start gap-2">
                          <span className="text-xs text-muted-foreground w-36 shrink-0 pt-0.5">Capture candidates</span>
                          <div className="flex flex-wrap gap-1">
                            {(context as any).captureSessionCandidates.split(/,\s*/).filter(Boolean).map((c: string, i: number) => (
                              <span key={i} className="text-xs bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300 rounded-full px-2 py-0.5">
                                {c.trim()}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* 10 – Process Scope */}
                <Card className="border-l-4 border-l-blue-500">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-500/10 flex items-center justify-center shrink-0">
                        <Crosshair className="h-3.5 w-3.5 text-blue-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold">10. Process Scope</p>
                        <p className="text-xs text-muted-foreground">What is explicitly in and out of scope</p>
                      </div>
                      {scopeAgreedAt
                        ? <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 gap-1"><Lock className="h-3 w-3" />Scope agreed</Badge>
                        : null
                      }
                    </div>
                    {scopeAgreedAt ? (
                      <div className="space-y-2 text-sm">
                        {(context as any).scopeInScope && (
                          <div>
                            <p className="text-xs font-medium text-green-700 dark:text-green-400 mb-1">In scope</p>
                            <div className="flex flex-wrap gap-1">
                              {(context as any).scopeInScope.split(/\n/).map((s: string) => s.replace(/^[-•*]\s*/, "").trim()).filter(Boolean).map((s: string, i: number) => (
                                <span key={i} className="text-xs bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-500/30 text-green-800 dark:text-green-300 rounded-full px-2.5 py-0.5">{s}</span>
                              ))}
                            </div>
                          </div>
                        )}
                        {(context as any).scopeOutOfScope && (
                          <div>
                            <p className="text-xs font-medium text-slate-500 mb-1">Out of scope</p>
                            <div className="flex flex-wrap gap-1">
                              {(context as any).scopeOutOfScope.split(/\n/).map((s: string) => s.replace(/^[-•*]\s*/, "").trim()).filter(Boolean).map((s: string, i: number) => (
                                <span key={i} className="text-xs bg-slate-100 dark:bg-muted/50 border border-slate-200 dark:border-slate-700 text-slate-500 line-through rounded-full px-2.5 py-0.5">{s}</span>
                              ))}
                            </div>
                          </div>
                        )}
                        <p className="text-xs text-muted-foreground">Scope agreed {new Date(scopeAgreedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>Scope not yet locked — go to the Scope tab to define and lock the process scope</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </TabsContent>

          {/* PART 7B — SCOPE TAB */}
          <TabsContent value="scope" className="mt-4">
            <div className="space-y-4">
              {scopeIsLocked ? (
                <>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 gap-1.5 text-sm px-3 py-1">
                        <Lock className="h-3.5 w-3.5" />
                        Scope Locked
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {scopeAgreedAt && new Date(scopeAgreedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
                      </span>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => setScopeUnlocked(true)} className="gap-1.5">
                      <Unlock className="h-3.5 w-3.5" />
                      Unlock & Edit
                    </Button>
                  </div>
                  <div className="grid gap-3">
                    {(context as any)?.scopeInScope && (
                      <Card className="border-l-4 border-l-green-500">
                        <CardContent className="pt-4 pb-4">
                          <p className="text-xs font-semibold text-green-700 dark:text-green-400 uppercase tracking-wide mb-2.5">In Scope</p>
                          <ScopeBulletList text={(context as any).scopeInScope} />
                        </CardContent>
                      </Card>
                    )}
                    {(context as any)?.scopeOutOfScope && (
                      <Card className="border-l-4 border-l-red-400">
                        <CardContent className="pt-4 pb-4">
                          <p className="text-xs font-semibold text-red-700 dark:text-red-400 uppercase tracking-wide mb-2.5">Out of Scope</p>
                          <ScopeBulletList text={(context as any).scopeOutOfScope} />
                        </CardContent>
                      </Card>
                    )}
                    {(context as any)?.scopeBoundaryNotes && (
                      <Card className="border-l-4 border-l-amber-400">
                        <CardContent className="pt-4 pb-4">
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide mb-2.5">Boundary Notes &amp; Ambiguities</p>
                          <ScopeBulletList text={(context as any).scopeBoundaryNotes} />
                        </CardContent>
                      </Card>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="text-sm text-amber-800 dark:text-amber-300">
                      Define and lock the process scope before starting Capture. This prevents scope creep and gives you legal protection if the client later disputes what was included.
                    </p>
                  </div>
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label>What's in scope</Label>
                      <Textarea
                        placeholder={"- The end-to-end client onboarding process from application to activation\n- Retail clients only\n- Current-state process mapping and issue taxonomy"}
                        value={scopeForm.scopeInScope}
                        onChange={e => setScopeForm(f => ({ ...f, scopeInScope: e.target.value }))}
                        rows={7}
                        className="font-mono text-sm leading-relaxed"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>What's explicitly out of scope</Label>
                      <Textarea
                        placeholder={"- Business banking clients\n- KYC/AML process (handled by compliance)\n- IT infrastructure changes"}
                        value={scopeForm.scopeOutOfScope}
                        onChange={e => setScopeForm(f => ({ ...f, scopeOutOfScope: e.target.value }))}
                        rows={7}
                        className="font-mono text-sm leading-relaxed"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Boundary notes and ambiguities</Label>
                      <Textarea
                        placeholder={"- Unclear whether document collection falls under compliance or operations — needs clarifying\n- Automation scope TBC with client"}
                        value={scopeForm.scopeBoundaryNotes}
                        onChange={e => setScopeForm(f => ({ ...f, scopeBoundaryNotes: e.target.value }))}
                        rows={5}
                        className="font-mono text-sm leading-relaxed"
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={suggestScope} disabled={suggestingScope || !context} className="gap-1.5">
                        <Bot className={cn("h-4 w-4", suggestingScope && "animate-spin")} />
                        {suggestingScope ? "Suggesting…" : "Suggest Scope"}
                      </Button>
                      <Button onClick={lockScope} disabled={lockingScope || !scopeForm.scopeInScope.trim()} className="gap-1.5">
                        <Lock className="h-4 w-4" />
                        {lockingScope ? "Locking…" : "Lock Scope"}
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </TabsContent>

          {/* PART 7D — STAKEHOLDERS TAB */}
          <TabsContent value="stakeholders" className="mt-4">
            {/* Capture Session Planning card */}
            {captureSessionStakeholders.length > 0 && (
              <Card className="mb-4 border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-600" />
                    People to book for Capture sessions
                  </CardTitle>
                  <CardDescription className="text-xs">
                    These are the people who actually do the work — their Capture session attendance is critical.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="space-y-1.5">
                    {captureSessionStakeholders.map((s: any) => (
                      <div key={s.id} className="flex items-center gap-2 text-sm">
                        <CheckCircle2 className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                        <span className="font-medium">{s.name}</span>
                        <span className="text-muted-foreground">— {s.role}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Sponsorship warning */}
            {!hasSponsor && (
              <div className="mb-4 p-3.5 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-sm text-amber-800 dark:text-amber-300">
                  No programme sponsor identified. Without executive sponsorship, implementation changes often stall. Confirm who has authority to make changes happen.
                </p>
              </div>
            )}

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Stakeholder Map</CardTitle>
                  <CardDescription>
                    {stakeholders.length > 0 ? `${stakeholders.length} stakeholder${stakeholders.length !== 1 ? "s" : ""} identified` : "No stakeholders added yet"}
                  </CardDescription>
                </div>
                <Button size="sm" onClick={() => setShowStakeholderDialog(true)}>
                  <Plus className="h-4 w-4 mr-2" /> Add Stakeholder
                </Button>
              </CardHeader>
              <CardContent>
                {stakeholders.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <UserCheck className="h-10 w-10 mx-auto mb-3 opacity-30" />
                    <p className="font-medium mb-1">No stakeholders added yet</p>
                    <p className="text-sm mb-3">Add the people who are involved in or affected by this process</p>
                    <Button variant="outline" onClick={() => setShowStakeholderDialog(true)}>
                      <Plus className="h-4 w-4 mr-2" /> Add First Stakeholder
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {stakeholders.map((s: any) => {
                      const stanceColors: Record<string, string> = {
                        champion: "bg-green-100 text-green-800 dark:text-green-300",
                        supporter: "bg-emerald-100 text-emerald-800 dark:text-emerald-300",
                        neutral: "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300",
                        sceptic: "bg-amber-100 text-amber-800 dark:text-amber-300",
                        resistor: "bg-amber-100 text-amber-800 dark:text-amber-300",
                        blocker: "bg-red-100 text-red-800 dark:text-red-300",
                      };
                      const influenceColors: Record<string, string> = {
                        high: "bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300",
                        medium: "bg-blue-100 text-blue-800 dark:text-blue-300",
                        low: "bg-slate-100 dark:bg-muted/50 text-slate-600",
                      };
                      return (
                        <div key={s.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-slate-50 dark:hover:bg-muted/30 dark:bg-muted/30 transition-colors">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 mb-0.5">
                              {s.decisionAuthority === "sponsor" && <span title="Programme Sponsor"><Crown className="h-3.5 w-3.5 text-amber-500" /></span>}
                              {s.decisionAuthority === "process_owner" && <span title="Process Owner"><Target className="h-3.5 w-3.5 text-blue-600" /></span>}
                              {(s.stance === "blocker" || s.stance === "sceptic") && <span title={s.resistanceReason || "Blocker/Sceptic"}><AlertTriangle className="h-3.5 w-3.5 text-red-500" /></span>}
                              <p className="font-medium text-sm">{s.name}</p>
                              {s.captureSessionRequired && (
                                <span className="text-[10px] bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 rounded-full px-1.5 py-0.5">Capture</span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">{s.role}</p>
                            {s.department && <p className="text-xs text-muted-foreground/70 mt-0.5">{s.department}</p>}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap justify-end">
                            <Badge className={cn("text-xs capitalize", influenceColors[s.influenceLevel] ?? "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300")}>
                              {s.influenceLevel} influence
                            </Badge>
                            <Badge className={cn("text-xs capitalize", stanceColors[s.stance] ?? "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300")}>
                              {s.stance}
                            </Badge>
                            <button
                              onClick={() => deleteStakeholder(s.id)}
                              className="p-1 text-muted-foreground hover:text-red-500 transition-colors"
                              title="Remove"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* PART 7E — METRICS TAB */}
          <TabsContent value="metrics" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Baseline Metrics</CardTitle>
                  <CardDescription>Current performance measurements before any changes are made</CardDescription>
                </div>
                <Button size="sm" onClick={() => setShowMetricDialog(true)}>
                  <Plus className="h-4 w-4 mr-2" /> Add Metric
                </Button>
              </CardHeader>
              <CardContent>
                {metrics.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <BarChart2 className="h-10 w-10 mx-auto mb-3 opacity-30" />
                    <p className="font-medium mb-1">No baseline metrics recorded</p>
                    <p className="text-sm mb-3">Add current performance data to enable before-and-after comparison</p>
                    <Button variant="outline" onClick={() => setShowMetricDialog(true)}>
                      <Plus className="h-4 w-4 mr-2" /> Record First Metric
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {metrics.map((m: any) => (
                      <div key={m.id} className="flex items-start justify-between p-3 border rounded-lg hover:bg-slate-50 dark:hover:bg-muted/30 dark:bg-muted/30 transition-colors gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-0.5">
                            <p className="font-medium text-sm">{m.metricName}</p>
                            {m.metricCategory && (
                              <span className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded-full capitalize", METRIC_CATEGORY_COLORS[m.metricCategory] ?? "bg-slate-100 text-slate-700")}>
                                {m.metricCategory}
                              </span>
                            )}
                            {m.isEstimate && <span className="text-[10px] text-muted-foreground bg-slate-100 dark:bg-muted/50 rounded-full px-1.5 py-0.5">Est.</span>}
                          </div>
                          {m.notes && <p className="text-xs text-muted-foreground">{m.notes}</p>}
                          {m.dataSource && <p className="text-xs text-muted-foreground italic mt-0.5">Source: {m.dataSource}</p>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            {m.targetValue ? (
                              <div className="flex items-center gap-1 text-sm font-bold">
                                <span>{m.currentValue ?? "—"}</span>
                                <ArrowRight className="h-3.5 w-3.5 text-emerald-500" />
                                <span className="text-emerald-600 dark:text-emerald-400">{m.targetValue}</span>
                              </div>
                            ) : (
                              <p className="text-lg font-bold">{m.currentValue ?? "—"}</p>
                            )}
                            <p className="text-xs text-muted-foreground">{m.unit}</p>
                          </div>
                          <button
                            onClick={() => deleteMetric(m.id)}
                            className="p-1 text-muted-foreground hover:text-red-500 transition-colors"
                            title="Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* RESEARCH TAB */}
          <TabsContent value="research" className="mt-4 space-y-4">

            {/* PART 13 — Website Intelligence Card */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-blue-500" />
                  Client Website Intelligence
                </CardTitle>
                <CardDescription>
                  Enter the client's website to generate a business intelligence summary. The AI will use this to ask better questions and avoid re-covering what's already evident from their public presence.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2">
                  <Input
                    placeholder="https://www.clientcompany.co.uk"
                    value={websiteUrl}
                    onChange={e => setWebsiteUrl(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && !fetchingWebsite && fetchWebsite()}
                    className="flex-1"
                    type="url"
                  />
                  <Button onClick={fetchWebsite} disabled={fetchingWebsite || !websiteUrl.trim()}>
                    {fetchingWebsite
                      ? <><RefreshCw className="h-4 w-4 mr-2 animate-spin" />Researching…</>
                      : <><Globe className="h-4 w-4 mr-2" />{websiteResult ? "Re-research" : "Research"}</>
                    }
                  </Button>
                </div>

                {fetchingWebsite && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground p-3 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30">
                    <RefreshCw className="h-4 w-4 animate-spin text-blue-500 shrink-0" />
                    <span>Fetching website and generating business intelligence summary…</span>
                  </div>
                )}

                {websiteResult && !fetchingWebsite && (
                  <div className="space-y-3">
                    {websiteResult.mismatch && (
                      <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10">
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Website mismatch detected</p>
                          {websiteResult.mismatchNote && (
                            <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">{websiteResult.mismatchNote}</p>
                          )}
                          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">Please verify this is the correct website for this client before continuing.</p>
                        </div>
                      </div>
                    )}
                    <div className={cn(
                      "rounded-lg border p-4 space-y-2",
                      websiteResult.mismatch
                        ? "border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/5"
                        : "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10"
                    )}>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className={cn("h-4 w-4 shrink-0", websiteResult.mismatch ? "text-amber-500" : "text-emerald-500")} />
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Business Intelligence Summary</p>
                        <a href={websiteResult.url} target="_blank" rel="noopener noreferrer" className="ml-auto text-xs text-blue-500 hover:underline truncate max-w-[200px]">{websiteResult.url}</a>
                      </div>
                      <p className="text-sm text-foreground leading-relaxed whitespace-pre-line">{websiteResult.summary}</p>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      This summary has been saved to the engagement and is used by Alex during the interview and by all downstream AI generations.
                    </p>
                  </div>
                )}

                {!websiteResult && !fetchingWebsite && (
                  <div className="text-center py-4 text-muted-foreground">
                    <Globe className="h-8 w-8 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">Enter the client's website above to generate a business intelligence briefing</p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Market Research</CardTitle>
                  <CardDescription>AI-generated sector benchmarks and best practices — review and validate before use</CardDescription>
                </div>
                <Button size="sm" onClick={runResearch} disabled={researching}>
                  <Globe className={cn("h-4 w-4 mr-2", researching && "animate-spin")} />
                  {researching ? "Researching…" : research ? "Re-run" : "Run Research"}
                </Button>
              </CardHeader>
              <CardContent>
                {!research ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Globe className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p className="font-medium mb-1">No market research generated yet</p>
                    <p className="text-sm mb-3">Extract client context first, then run sector research</p>
                    <Button onClick={runResearch} disabled={researching || !context}>
                      {researching ? "Researching…" : "Run Market Research"}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* PART 10 — Disclaimer box */}
                    {research.disclaimer && (
                      <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">{research.disclaimer}</p>
                      </div>
                    )}
                    <AiDraftBanner />
                    {([
                      { label: "Sector Benchmarks",   value: research.sectorBenchmarks,   accent: "border-amber-400 dark:border-amber-500",   bg: "bg-amber-50 dark:bg-amber-500/10",   heading: "text-amber-800 dark:text-amber-300",   dot: "bg-amber-500" },
                      { label: "Best Practices",       value: research.bestPractices,       accent: "border-emerald-400 dark:border-emerald-500", bg: "bg-emerald-50 dark:bg-emerald-500/10", heading: "text-emerald-800 dark:text-emerald-300", dot: "bg-emerald-500" },
                      { label: "Regulatory Context",   value: research.regulatoryContext,   accent: "border-violet-400 dark:border-violet-500",  bg: "bg-violet-50 dark:bg-violet-500/10",   heading: "text-violet-800 dark:text-violet-300",  dot: "bg-violet-500" },
                      { label: "Technology Landscape", value: research.technologyLandscape, accent: "border-blue-400 dark:border-blue-500",     bg: "bg-blue-50 dark:bg-blue-500/10",       heading: "text-blue-800 dark:text-blue-300",     dot: "bg-blue-500" },
                    ] as const).filter(s => s.value).map(({ label, value, accent, bg, heading, dot }) => {
                      const lines = (value as string).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
                      type Item = { kind: "numbered"; n: string; content: string } | { kind: "bullet"; content: string } | { kind: "labeled"; label: string; content: string } | { kind: "paragraph"; content: string };
                      const items: Item[] = lines.map((line): Item => {
                        const num = line.match(/^(\d+)[\.\)]\s+(.+)/s);
                        if (num) return { kind: "numbered", n: num[1], content: num[2] };
                        const bul = line.match(/^[•\-\*]\s+(.*)/);
                        if (bul) return { kind: "bullet", content: bul[1] };
                        const lbl = line.match(/^([^:(]{3,60}):\s+(.+)/);
                        if (lbl && lbl[1].split(/\s+/).length <= 8) return { kind: "labeled", label: lbl[1].trim(), content: lbl[2].trim() };
                        return { kind: "paragraph", content: line };
                      });
                      const hasNumbered = items.some(i => i.kind === "numbered");
                      const hasBullet   = items.some(i => i.kind === "bullet");
                      const hasLabeled  = !hasNumbered && !hasBullet && items.some(i => i.kind === "labeled");
                      return (
                        <div key={label} className={`rounded-xl border-l-4 border border-border overflow-hidden ${accent}`}>
                          <div className={`px-4 py-2.5 ${bg} border-b border-border/50`}>
                            <span className={`text-xs font-bold uppercase tracking-widest ${heading}`}>{label}</span>
                          </div>
                          <div className="px-4 py-3">
                            {hasNumbered ? (
                              <ol className="space-y-3">
                                {items.map((item, i) => {
                                  if (item.kind !== "numbered" && item.kind !== "paragraph") return null;
                                  if (item.kind === "paragraph") return <p key={i} className="text-xs text-muted-foreground italic">{item.content}</p>;
                                  const sub = item.content.match(/^([^:]{3,60}):\s+(.+)/s);
                                  return (
                                    <li key={i} className="flex gap-3 text-sm leading-relaxed">
                                      <span className={`flex-shrink-0 w-5 h-5 rounded-full ${dot} text-white text-xs font-bold flex items-center justify-center mt-0.5`}>{item.n}</span>
                                      <span className="text-foreground">{sub ? <><strong className="font-semibold">{sub[1]}:</strong> {sub[2]}</> : item.content}</span>
                                    </li>
                                  );
                                })}
                              </ol>
                            ) : hasBullet ? (
                              <ul className="space-y-2">
                                {items.map((item, i) => {
                                  if (item.kind === "labeled") return <div key={i} className="text-sm"><span className="font-semibold text-foreground">{item.label}: </span><span className="text-muted-foreground">{item.content}</span></div>;
                                  if (item.kind === "paragraph") return <p key={i} className="text-sm text-muted-foreground">{item.content}</p>;
                                  if (item.kind !== "bullet") return null;
                                  return (
                                    <li key={i} className="flex items-start gap-2 text-sm">
                                      <span className={`flex-shrink-0 w-1.5 h-1.5 rounded-full ${dot} mt-2`} />
                                      <span className="text-foreground leading-relaxed">{item.content}</span>
                                    </li>
                                  );
                                })}
                              </ul>
                            ) : hasLabeled ? (
                              <dl className="space-y-2.5">
                                {items.map((item, i) => {
                                  if (item.kind === "paragraph") return <p key={i} className="text-sm text-muted-foreground">{item.content}</p>;
                                  if (item.kind !== "labeled") return null;
                                  return (
                                    <div key={i} className="text-sm">
                                      <dt className="font-semibold text-foreground inline">{item.label}: </dt>
                                      <dd className="text-muted-foreground inline">{item.content}</dd>
                                    </div>
                                  );
                                })}
                              </dl>
                            ) : (
                              <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">{value as string}</p>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Part 12 — Consultant research validation notes */}
                    <div className={cn("border-t pt-4 space-y-2", consultantResearchNotes && "border-emerald-200 dark:border-emerald-500/30")}>
                      <div>
                        <h4 className="font-medium text-sm mb-0.5 flex items-center gap-2">
                          Consultant Validation Notes
                          {consultantResearchNotes && <span className="text-[10px] font-medium bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 rounded-full px-2 py-0.5">Verified</span>}
                        </h4>
                        <p className="text-xs text-muted-foreground">Correct or override the AI research above. These notes are included in the diagnostic report as authoritative.</p>
                      </div>
                      <Textarea
                        placeholder="e.g. The 12-day benchmark is consistent with our experience. However the 'best in class' 2-day figure is only achievable with full STP — not realistic for this client at this stage…"
                        value={consultantResearchNotes}
                        onChange={e => setConsultantResearchNotes(e.target.value)}
                        rows={5}
                        className={cn("resize-none text-sm", consultantResearchNotes && "border-emerald-400 dark:border-emerald-500 focus-visible:ring-emerald-400")}
                      />
                      <Button size="sm" onClick={saveResearchNotes} disabled={savingResearchNotes} variant="outline">
                        {savingResearchNotes ? <RefreshCw className="h-3.5 w-3.5 mr-2 animate-spin" /> : null}
                        Save validation notes
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* PART 7F — Coverage Gaps Analysis Card (strengthened) */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Coverage Gap Analysis
              </CardTitle>
              <CardDescription>
                AI-powered review of what's missing from your discovery pack before moving to Capture
              </CardDescription>
            </div>
            <Button size="sm" onClick={runGapAnalysis} disabled={analysingGaps || !context}>
              <RefreshCw className={cn("h-4 w-4 mr-2", analysingGaps && "animate-spin")} />
              {analysingGaps ? "Analysing…" : gapAnalysis ? "Re-analyse" : "Analyse Gaps"}
            </Button>
          </CardHeader>
          <CardContent>
            {!gapAnalysis ? (
              <div className="text-center py-6 text-muted-foreground">
                <AlertCircle className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">
                  {!context
                    ? "Complete the discovery interview and extract context before running gap analysis."
                    : "Click 'Analyse Gaps' to get an AI review of your discovery completeness."}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Coverage score + businessCaseReadiness */}
                <div className="flex items-center gap-4 p-4 rounded-xl border bg-slate-50 dark:bg-muted/30">
                  <div className="text-center min-w-[80px]">
                    <p className={cn("text-4xl font-bold", (gapAnalysis.coverageScore ?? 0) >= 75 ? "text-emerald-600 dark:text-emerald-400" : (gapAnalysis.coverageScore ?? 0) >= 50 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400")}>
                      {gapAnalysis.coverageScore ?? "—"}
                    </p>
                    <p className="text-xs text-muted-foreground">/ 100</p>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <p className="text-sm font-semibold">Discovery Completeness</p>
                      {gapAnalysis.businessCaseReadiness && (
                        <Badge className={cn("text-xs capitalize", (({
                          strong: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
                          moderate: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
                          weak: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
                          none: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
                        } as Record<string, string>)[gapAnalysis.businessCaseReadiness] ?? "bg-slate-100 text-slate-700"))}>
                          {gapAnalysis.businessCaseReadiness} business case
                        </Badge>
                      )}
                    </div>
                    {gapAnalysis.coverageSummary && <p className="text-sm text-muted-foreground leading-relaxed">{gapAnalysis.coverageSummary}</p>}
                    <div className="mt-2">
                      {gapAnalysis.readyForCapture
                        ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-3.5 w-3.5" /> Ready for Capture</span>
                        : <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400"><AlertTriangle className="h-3.5 w-3.5" /> Not yet ready for Capture</span>}
                    </div>
                  </div>
                </div>

                {/* Next Steps checklist */}
                {Array.isArray(gapAnalysis.nextSteps) && gapAnalysis.nextSteps.length > 0 && (
                  <div className="p-3.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10">
                    <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 uppercase tracking-wide mb-2">Next Steps</p>
                    <div className="space-y-2">
                      {gapAnalysis.nextSteps.map((step: string, i: number) => (
                        <label key={i} className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={nextStepsChecked[i] ?? false}
                            onChange={() => setNextStepsChecked(prev => ({ ...prev, [i]: !prev[i] }))}
                            className="mt-0.5 h-4 w-4 rounded border-blue-300 text-blue-600"
                          />
                          <span className={cn("text-sm text-blue-900 dark:text-blue-200", nextStepsChecked[i] && "line-through opacity-60")}>{step}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Gaps list grouped by severity */}
                {Array.isArray(gapAnalysis.gaps) && gapAnalysis.gaps.length > 0 && (
                  <div className="space-y-2">
                    {gapAnalysis.gaps.map((gap: any, i: number) => {
                      const severityConfig = {
                        critical: "border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10",
                        high: "border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10",
                        medium: "border-yellow-200 dark:border-yellow-500/30 bg-yellow-50 dark:bg-yellow-500/10",
                        low: "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-muted/30",
                      }[gap.severity as string] ?? "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-muted/30";
                      const badgeConfig = {
                        critical: "bg-red-100 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30",
                        high: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
                        medium: "bg-yellow-100 text-yellow-800 dark:text-yellow-300 border-yellow-200 dark:border-yellow-500/30",
                        low: "bg-slate-100 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
                      }[gap.severity as string] ?? "bg-slate-100 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700";
                      const isExpanded = expandedGaps.has(i);
                      return (
                        <div key={i} className={cn("rounded-lg border p-3 space-y-1", severityConfig)}>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold">{gap.area}</span>
                            <Badge className={cn("text-xs capitalize border", badgeConfig)} variant="outline">{gap.severity}</Badge>
                          </div>
                          {gap.gapDescription && <p className="text-sm text-muted-foreground leading-relaxed">{gap.gapDescription}</p>}
                          {gap.recommendation && (
                            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              <span className="text-blue-700 dark:text-blue-400">Action: </span>{gap.recommendation}
                            </p>
                          )}
                          {Array.isArray(gap.questionsToAsk) && gap.questionsToAsk.length > 0 && (
                            <div className="mt-1">
                              <button
                                className="text-xs text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1"
                                onClick={() => setExpandedGaps(prev => {
                                  const next = new Set(prev);
                                  if (next.has(i)) next.delete(i); else next.add(i);
                                  return next;
                                })}
                              >
                                <HelpCircle className="h-3 w-3" />
                                {isExpanded ? "Hide" : "Show"} questions to ask the client ({gap.questionsToAsk.length})
                              </button>
                              {isExpanded && (
                                <div className="mt-2 space-y-1 pl-4 border-l-2 border-blue-200 dark:border-blue-500/30">
                                  {gap.questionsToAsk.map((q: string, qi: number) => (
                                    <div key={qi} className="flex items-start gap-1.5 text-xs text-slate-700 dark:text-slate-300 italic">
                                      <HelpCircle className="h-3 w-3 text-blue-500 shrink-0 mt-0.5" />
                                      <span>{q}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Gate Error Dialog */}
        <Dialog open={!!gateError} onOpenChange={() => setGateError(null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-500" />
                Discovery is not yet complete
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <p className="text-sm text-muted-foreground">The following requirements are not met:</p>
              <ul className="space-y-2">
                {gateError?.reasons.map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                    {r}
                  </li>
                ))}
              </ul>
              {gateError?.actions && gateError.actions.length > 0 && (
                <div className="rounded-lg bg-muted p-3 space-y-1">
                  {gateError.actions.map((a, i) => (
                    <p key={i} className="text-xs text-muted-foreground">→ {a}</p>
                  ))}
                </div>
              )}
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setGateError(null)}>Go back</Button>
              <Button variant="destructive" onClick={() => { setGateError(null); advancePhase(true); }} disabled={advancing}>
                Advance anyway (override)
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Phase Actions */}
        <div className="flex items-center justify-between pt-4 border-t gap-3">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={releaseToClient}
              disabled={releasing || (engagement as any)?.clientVisiblePhase >= 1}
              className="gap-2"
            >
              <Users className="h-4 w-4" />
              {releasing ? "Releasing…" : (engagement as any)?.clientVisiblePhase >= 1 ? "Released to client" : "Release to Client"}
            </Button>
            {(engagement as any)?.clientVisiblePhase >= 1 && (
              <>
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                  Client can see this phase
                </span>
                <Button variant="outline" size="sm" onClick={revokeFromClient} disabled={revoking} className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
                  {revoking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <EyeOff className="h-3.5 w-3.5" />}
                  Pull back
                </Button>
              </>
            )}
          </div>
          {(engagement as any)?.currentPhase > 1 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground border rounded px-2 py-1">✓ Discovery complete</span>
              {!confirmRevert ? (
                <Button variant="ghost" size="sm" onClick={() => setConfirmRevert(true)} className="h-7 text-xs text-destructive/70 hover:text-destructive hover:bg-destructive/10 gap-1">
                  <RotateCcw className="h-3 w-3" />Revert
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-destructive font-medium">Revert to Discovery?</span>
                  <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={revertPhase} disabled={reverting}>
                    {reverting ? <Loader2 className="h-3 w-3 animate-spin" /> : "Yes, revert"}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmRevert(false)}>Cancel</Button>
                </div>
              )}
            </div>
          ) : (
            <Button onClick={() => advancePhase()} disabled={advancing}>
              {advancing ? "Advancing…" : "Complete Discovery → Capture"}
              {!advancing && <ChevronRight className="h-4 w-4 ml-2" />}
            </Button>
          )}
        </div>
      </div>

      {/* PART 7D — Add Stakeholder Dialog (with new fields) */}
      <Dialog open={showStakeholderDialog} onOpenChange={setShowStakeholderDialog}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Stakeholder</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Full name *</Label>
              <Input
                placeholder="e.g. Sarah Chen"
                value={stakeholderForm.name}
                onChange={e => setStakeholderForm(f => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Role / title *</Label>
              <Input
                placeholder="e.g. Compliance Officer"
                value={stakeholderForm.role}
                onChange={e => setStakeholderForm(f => ({ ...f, role: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Department</Label>
              <Input
                placeholder="e.g. Operations"
                value={stakeholderForm.department}
                onChange={e => setStakeholderForm(f => ({ ...f, department: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Influence level</Label>
                <Select value={stakeholderForm.influenceLevel} onValueChange={v => setStakeholderForm(f => ({ ...f, influenceLevel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Stance</Label>
                <Select value={stakeholderForm.stance} onValueChange={v => setStakeholderForm(f => ({ ...f, stance: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="champion">Champion</SelectItem>
                    <SelectItem value="supporter">Supporter</SelectItem>
                    <SelectItem value="neutral">Neutral</SelectItem>
                    <SelectItem value="sceptic">Sceptic</SelectItem>
                    <SelectItem value="blocker">Blocker</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Role in programme</Label>
              <Select value={stakeholderForm.decisionAuthority || ""} onValueChange={v => setStakeholderForm(f => ({ ...f, decisionAuthority: v }))}>
                <SelectTrigger><SelectValue placeholder="Select role…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sponsor">Sponsor</SelectItem>
                  <SelectItem value="process_owner">Process Owner</SelectItem>
                  <SelectItem value="approver">Approver</SelectItem>
                  <SelectItem value="contributor">Contributor</SelectItem>
                  <SelectItem value="informed">Informed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {(stakeholderForm.stance === "sceptic" || stakeholderForm.stance === "blocker") && (
              <div className="space-y-1.5">
                <Label>Reason for resistance</Label>
                <Input
                  placeholder="e.g. Concerned about increased workload"
                  value={stakeholderForm.resistanceReason}
                  onChange={e => setStakeholderForm(f => ({ ...f, resistanceReason: e.target.value }))}
                />
              </div>
            )}
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Include in Capture sessions</p>
                <p className="text-xs text-muted-foreground">This person actually does the work</p>
              </div>
              <Switch
                checked={stakeholderForm.captureSessionRequired}
                onCheckedChange={v => setStakeholderForm(f => ({ ...f, captureSessionRequired: v }))}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Interviewed in Discovery</p>
                <p className="text-xs text-muted-foreground">Were they part of the discovery session?</p>
              </div>
              <Switch
                checked={stakeholderForm.interviewedInDiscovery}
                onCheckedChange={v => setStakeholderForm(f => ({ ...f, interviewedInDiscovery: v }))}
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setShowStakeholderDialog(false)}>Cancel</Button>
            <Button onClick={saveStakeholder} disabled={savingStakeholder || !stakeholderForm.name.trim() || !stakeholderForm.role.trim()}>
              {savingStakeholder ? "Saving…" : "Add Stakeholder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PART 7E — Add Metric Dialog (with new fields) */}
      <Dialog open={showMetricDialog} onOpenChange={setShowMetricDialog}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Baseline Metric</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Metric name *</Label>
              <Input
                placeholder="e.g. Average process cycle time"
                value={metricForm.metricName}
                onChange={e => setMetricForm(f => ({ ...f, metricName: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Current value</Label>
                <Input
                  placeholder="e.g. 4.5"
                  value={metricForm.currentValue}
                  onChange={e => setMetricForm(f => ({ ...f, currentValue: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Unit</Label>
                <Input
                  placeholder="e.g. days, %, £"
                  value={metricForm.unit}
                  onChange={e => setMetricForm(f => ({ ...f, unit: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Target value (what should this reach?)</Label>
              <Input
                placeholder="e.g. 2"
                value={metricForm.targetValue}
                onChange={e => setMetricForm(f => ({ ...f, targetValue: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={metricForm.metricCategory || ""} onValueChange={v => setMetricForm(f => ({ ...f, metricCategory: v }))}>
                <SelectTrigger><SelectValue placeholder="Select category…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="speed">Speed</SelectItem>
                  <SelectItem value="quality">Quality</SelectItem>
                  <SelectItem value="cost">Cost</SelectItem>
                  <SelectItem value="volume">Volume</SelectItem>
                  <SelectItem value="compliance">Compliance</SelectItem>
                  <SelectItem value="customer">Customer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Where does this data come from?</Label>
              <Input
                placeholder="e.g. Monthly operations report, manual count"
                value={metricForm.dataSource}
                onChange={e => setMetricForm(f => ({ ...f, dataSource: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input
                placeholder="Optional: caveats, context"
                value={metricForm.notes}
                onChange={e => setMetricForm(f => ({ ...f, notes: e.target.value }))}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">This is an estimate</p>
                <p className="text-xs text-muted-foreground">Not a precisely measured figure</p>
              </div>
              <Switch
                checked={metricForm.isEstimate}
                onCheckedChange={v => setMetricForm(f => ({ ...f, isEstimate: v }))}
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setShowMetricDialog(false)}>Cancel</Button>
            <Button onClick={saveMetric} disabled={savingMetric || !metricForm.metricName.trim()}>
              {savingMetric ? "Saving…" : "Add Metric"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConsultantAssistPanel
        engId={engId}
        token={token}
        engagementName={(engagement as any)?.name}
        currentPhase="discovery"
      />
    </EngagementLayout>
  );
}
