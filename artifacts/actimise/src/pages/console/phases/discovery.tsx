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
import {
  MessageSquare, UserCheck, BarChart2, Globe, RefreshCw, Plus, Trash2,
  ChevronRight, Cpu, Flame, HelpCircle, Database, CheckCircle2, AlertCircle,
  Building2, Bot, Info, AlertTriangle, XCircle, Send, Users
} from "lucide-react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { ConsultantAssistPanel } from "@/components/ConsultantAssistPanel";

interface DiscoveryPageProps { params: { engId: string } }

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

function CoverageBar({ label, done, detail }: { label: string; done: boolean; detail: string }) {
  return (
    <div className="flex items-start gap-2.5 py-1.5">
      {done
        ? <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
        : <XCircle className="h-4 w-4 text-slate-300 shrink-0 mt-0.5" />}
      <div className="flex-1 min-w-0">
        <span className={cn("text-sm font-medium", done ? "text-foreground" : "text-muted-foreground")}>{label}</span>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </div>
    </div>
  );
}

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
  const [streamedResponse, setStreamedResponse] = useState("");
  const [chatMessages, setChatMessages] = useState<{ role: string; content: string }[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Stakeholder dialog
  const [showStakeholderDialog, setShowStakeholderDialog] = useState(false);
  const [stakeholderForm, setStakeholderForm] = useState({ name: "", role: "", influenceLevel: "medium", interestLevel: "medium", stance: "neutral" });
  const [savingStakeholder, setSavingStakeholder] = useState(false);

  // Metric dialog
  const [showMetricDialog, setShowMetricDialog] = useState(false);
  const [metricForm, setMetricForm] = useState({ metricName: "", currentValue: "", unit: "", notes: "" });
  const [savingMetric, setSavingMetric] = useState(false);

  // Coverage gap analysis
  const [analysingGaps, setAnalysingGaps] = useState(false);
  const [gapAnalysis, setGapAnalysis] = useState<any>(null);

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
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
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
      toast({ title: "Phase released", description: "Discovery is now visible to the client. They'll receive an email notification." });
      await refetch();
    } catch (err: any) {
      toast({ title: err.message || "Already released", variant: "destructive" });
    } finally { setReleasing(false); }
  };

  const saveStakeholder = async () => {
    if (!stakeholderForm.name.trim() || !stakeholderForm.role.trim()) return;
    setSavingStakeholder(true);
    try {
      await apiFetch(`/discovery/${engId}/stakeholders`, token, {
        method: "POST",
        body: JSON.stringify(stakeholderForm),
      });
      setShowStakeholderDialog(false);
      setStakeholderForm({ name: "", role: "", influenceLevel: "medium", interestLevel: "medium", stance: "neutral" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingStakeholder(false); }
  };

  const saveMetric = async () => {
    if (!metricForm.metricName.trim()) return;
    setSavingMetric(true);
    try {
      await apiFetch(`/discovery/${engId}/baseline-metrics`, token, {
        method: "POST",
        body: JSON.stringify(metricForm),
      });
      setShowMetricDialog(false);
      setMetricForm({ metricName: "", currentValue: "", unit: "", notes: "" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingMetric(false); }
  };

  const deleteStakeholder = async (id: number) => {
    try {
      await apiFetch(`/discovery/${engId}/stakeholders/${id}`, token, { method: "DELETE" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const deleteMetric = async (id: number) => {
    try {
      await apiFetch(`/discovery/${engId}/baseline-metrics/${id}`, token, { method: "DELETE" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const runGapAnalysis = async () => {
    setAnalysingGaps(true);
    try {
      const result = await apiFetch<any>(`/discovery/${engId}/analyse-gaps`, token, { method: "POST" });
      setGapAnalysis(result);
      toast({ title: "Coverage analysis complete", description: "Gaps have been identified and saved." });
    } catch (err: any) {
      toast({ title: "Gap analysis failed", description: err.message, variant: "destructive" });
    } finally { setAnalysingGaps(false); }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 1: Discovery" phaseKey="discovery">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  // Discovery coverage dimensions
  const coverageDimensions = context ? [
    { label: "Target process identified", done: !!context.targetProcess, detail: context.targetProcess || "Not captured" },
    { label: "Organisation understood", done: !!(context.sector || context.companySize), detail: context.sector ? `${context.sector}${context.companySize ? `, ${context.companySize}` : ""}` : "Not captured" },
    { label: "Stakeholders mapped", done: stakeholders.length > 0, detail: stakeholders.length > 0 ? `${stakeholders.length} stakeholder${stakeholders.length !== 1 ? "s" : ""} identified` : "No stakeholders added" },
    { label: "Systems in use", done: !!(context.systemsInUse), detail: context.systemsInUse || "Not captured" },
    { label: "Pain points captured", done: !!(context.painPoints), detail: context.painPoints ? "Pain points recorded" : "Not captured" },
    { label: "Baseline metrics available", done: metrics.length > 0, detail: metrics.length > 0 ? `${metrics.length} metric${metrics.length !== 1 ? "s" : ""} recorded` : "No metrics added" },
    { label: "Gaps & unknowns noted", done: !!(context as any).knownGaps, detail: (context as any).knownGaps ? "Gaps identified" : "Not captured" },
  ] : [];
  const coverageScore = coverageDimensions.filter(d => d.done).length;
  const coveragePct = context ? Math.round((coverageScore / coverageDimensions.length) * 100) : 0;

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
              description: "The first step is a structured AI-guided interview. Answer questions about your organisation and the process you want to improve. Be as specific as possible — the quality of everything downstream depends on this.",
              tip: "The interview typically takes 15–20 minutes. The AI will lead the conversation — you just answer honestly.",
            },
            {
              id: "few-messages",
              condition: !!session && chatMessages.length < 6,
              emoji: "🗣️",
              priority: "urgent",
              title: "Keep the conversation going",
              description: "Your interview has started. Keep answering the AI's questions with full sentences. Think of it as briefing a consultant on day one.",
            },
            {
              id: "extract-context",
              condition: !!session && chatMessages.length >= 6 && !context,
              emoji: "📋",
              title: "Extract the key facts from your interview",
              description: "You've had a substantive conversation. Click 'Extract Context' below to pull out the structured facts — this feeds every downstream phase.",
            },
            {
              id: "add-stakeholders",
              condition: !!context && stakeholders.length === 0,
              emoji: "👥",
              title: "Add your key stakeholders",
              description: "Context saved. Now add the people involved in this process — anyone who does a step, approves something, or is affected by the outcome.",
            },
            {
              id: "all-done",
              condition: !!context && stakeholders.length > 0,
              emoji: "✅",
              title: "Discovery is looking great!",
              description: `You have context captured and ${stakeholders.length} stakeholder${stakeholders.length === 1 ? "" : "s"} added. Review the Coverage card below, then advance to Capture when ready.`,
            },
          ]}
        />

        <Tabs defaultValue="interview">
          <TabsList>
            <TabsTrigger value="interview" className="gap-2"><MessageSquare className="h-4 w-4" />Interview</TabsTrigger>
            <TabsTrigger value="context" className="gap-2"><UserCheck className="h-4 w-4" />Context</TabsTrigger>
            <TabsTrigger value="stakeholders" className="gap-2">
              <UserCheck className="h-4 w-4" />Stakeholders
              {stakeholders.length > 0 && <span className="text-xs bg-primary/10 text-primary rounded-full px-1.5 ml-0.5">{stakeholders.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="metrics" className="gap-2">
              <BarChart2 className="h-4 w-4" />Metrics
              {metrics.length > 0 && <span className="text-xs bg-primary/10 text-primary rounded-full px-1.5 ml-0.5">{metrics.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="research" className="gap-2"><Globe className="h-4 w-4" />Research</TabsTrigger>
          </TabsList>

          {/* INTERVIEW TAB */}
          <TabsContent value="interview" className="mt-4">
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
                      <Button variant="outline" onClick={extractContext} disabled={extracting}>
                        <RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />
                        {extracting ? "Extracting…" : "Extract Context from Interview"}
                      </Button>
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
                <p className="text-sm text-muted-foreground">7 dimensions extracted from the discovery interview</p>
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
                <p className="text-sm">Complete the discovery interview first, then extract context</p>
              </div>
            ) : (
              <div className="space-y-3">

                {/* Discovery Coverage */}
                <Card className={cn("border", coveragePct === 100 ? "border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10" : coveragePct >= 70 ? "border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10" : "border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10")}>
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <p className="text-sm font-semibold">Discovery Coverage</p>
                        <p className="text-xs text-muted-foreground mt-0.5">How complete is the information captured so far</p>
                      </div>
                      <div className="text-right">
                        <p className={cn("text-2xl font-bold", coveragePct === 100 ? "text-emerald-700 dark:text-emerald-400" : coveragePct >= 70 ? "text-amber-700 dark:text-amber-400" : "text-red-600")}>{coveragePct}%</p>
                        <p className="text-xs text-muted-foreground">{coverageScore}/{coverageDimensions.length} dimensions</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-0 divide-y md:divide-y-0">
                      {coverageDimensions.map(d => (
                        <CoverageBar key={d.label} label={d.label} done={d.done} detail={d.detail} />
                      ))}
                    </div>
                    {coveragePct < 100 && (
                      <div className="mt-3 pt-3 border-t flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>Incomplete discovery reduces confidence in downstream analysis. Fill the missing dimensions above before advancing to Capture.</span>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Source legend */}
                <div className="flex items-center gap-3 flex-wrap px-1">
                  <span className="text-xs text-muted-foreground font-medium">Data source:</span>
                  {(["interview", "inferred", "confirmed", "missing"] as const).map(s => <SourceBadge key={s} source={s} />)}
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
                      {context.targetProcess && (
                        <div>
                          <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Target process</p>
                          <p className="font-medium">{context.targetProcess}</p>
                        </div>
                      )}
                      {(context as any).processObject && (
                        <div>
                          <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">What flows through it</p>
                          <p className="font-medium">{(context as any).processObject}</p>
                        </div>
                      )}
                      {context.problemStatement && (
                        <div className="col-span-2">
                          <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Problem statement</p>
                          <p>{context.problemStatement}</p>
                        </div>
                      )}
                      {context.successCriteria && (
                        <div className="col-span-2 bg-slate-50 dark:bg-muted/30 rounded-lg p-2.5">
                          <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Success criteria</p>
                          <p className="text-sm">{context.successCriteria}</p>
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
                            <span className="font-medium text-blue-900 dark:text-blue-200">{s.name}</span>
                            <span className="text-blue-600">·</span>
                            <span className="text-blue-700 dark:text-blue-400">{s.role}</span>
                            {s.stance === "champion" && <CheckCircle2 className="h-3 w-3 text-green-500" />}
                            {s.stance === "blocker" && <AlertCircle className="h-3 w-3 text-red-500" />}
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
                    <div className="space-y-2 text-sm">
                      {(context as any).knownGaps ? (
                        <ul className="space-y-1.5">
                          {(context as any).knownGaps.split(/,\s*|\n/).filter(Boolean).map((g: string, i: number) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="text-amber-500 mt-0.5 shrink-0">?</span>
                              <span>{g.trim()}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {context.constraints && (
                        <div className="mt-2 p-2.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 rounded-lg">
                          <p className="text-xs font-medium text-amber-800 dark:text-amber-300 mb-1">Constraints identified</p>
                          <p className="text-xs text-amber-700 dark:text-amber-400">{context.constraints}</p>
                        </div>
                      )}
                      {context.previousAttempts && context.previousAttempts !== "None" && (
                        <div className="mt-2 p-2.5 bg-slate-50 dark:bg-muted/30 border border-slate-100 dark:border-slate-800 rounded-lg">
                          <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Previous improvement attempts</p>
                          <p className="text-xs text-slate-600">{context.previousAttempts}</p>
                        </div>
                      )}
                      {!(context as any).knownGaps && !context.constraints && (
                        <p className="text-muted-foreground italic">No gaps or constraints identified — consider re-extracting or adding manually</p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </TabsContent>

          {/* STAKEHOLDERS TAB */}
          <TabsContent value="stakeholders" className="mt-4">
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
                        neutral: "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300",
                        resistant: "bg-amber-100 text-amber-800 dark:text-amber-300",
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
                            <p className="font-medium text-sm">{s.name}</p>
                            <p className="text-xs text-muted-foreground">{s.role}</p>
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

          {/* METRICS TAB */}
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
                      <div key={m.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-slate-50 dark:hover:bg-muted/30 dark:bg-muted/30 transition-colors">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm">{m.metricName}</p>
                          {m.notes && <p className="text-xs text-muted-foreground">{m.notes}</p>}
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <p className="text-lg font-bold">{m.currentValue ?? "—"}</p>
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
          <TabsContent value="research" className="mt-4">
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
                    <AiDraftBanner />
                    {[
                      ["Sector Benchmarks", research.sectorBenchmarks],
                      ["Best Practices", research.bestPractices],
                      ["Regulatory Context", research.regulatoryContext],
                      ["Technology Landscape", research.technologyLandscape],
                    ].map(([label, value]) => value ? (
                      <div key={label as string} className="border-b pb-4 last:border-0">
                        <h4 className="font-medium text-sm mb-2">{label}</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-line">{value}</p>
                      </div>
                    ) : null)}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Coverage Gaps Analysis Card */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Coverage Gap Analysis
              </CardTitle>
              <CardDescription>
                AI-powered review of what's missing from your discovery pack before moving to analysis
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
                    : "Click 'Analyse Gaps' to get an AI review of your discovery completeness and identify what to capture before analysis."}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Coverage score */}
                <div className="flex items-center gap-4 p-4 rounded-xl border bg-slate-50 dark:bg-muted/30">
                  <div className="text-center min-w-[80px]">
                    <p className={cn("text-4xl font-bold", (gapAnalysis.coverageScore ?? 0) >= 75 ? "text-emerald-600 dark:text-emerald-400" : (gapAnalysis.coverageScore ?? 0) >= 50 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400")}>
                      {gapAnalysis.coverageScore ?? "—"}
                    </p>
                    <p className="text-xs text-muted-foreground">/ 100</p>
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold mb-1">Discovery Completeness</p>
                    {gapAnalysis.coverageSummary && <p className="text-sm text-muted-foreground leading-relaxed">{gapAnalysis.coverageSummary}</p>}
                    <div className="mt-2">
                      {gapAnalysis.readyForAnalysis
                        ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-3.5 w-3.5" /> Ready for analysis phase</span>
                        : <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400"><AlertTriangle className="h-3.5 w-3.5" /> Not yet ready for analysis</span>}
                    </div>
                  </div>
                </div>
                {/* Gaps list */}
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
                            <div className="mt-2 space-y-1">
                              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">Ask the client:</p>
                              {gap.questionsToAsk.map((q: string, qi: number) => (
                                <div key={qi} className="flex items-start gap-1.5 text-xs text-slate-700 dark:text-slate-300 italic">
                                  <HelpCircle className="h-3 w-3 text-blue-500 shrink-0 mt-0.5" />
                                  <span>{q}</span>
                                </div>
                              ))}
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
              disabled={releasing || (engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase}
              className="gap-2"
            >
              <Users className="h-4 w-4" />
              {releasing ? "Releasing…" : (engagement as any)?.clientVisiblePhase >= 1 && (engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase
                ? "Released to client"
                : "Release to Client"
              }
            </Button>
            {(engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                Client can see this phase
              </span>
            )}
          </div>
          <Button onClick={() => advancePhase()} disabled={advancing || (engagement as any)?.currentPhase > 1}>
            {(engagement as any)?.currentPhase > 1 ? "Already Advanced" : advancing ? "Advancing…" : "Complete Discovery → Capture"}
            {!advancing && (engagement as any)?.currentPhase === 1 && <ChevronRight className="h-4 w-4 ml-2" />}
          </Button>
        </div>
      </div>

      {/* Add Stakeholder Dialog */}
      <Dialog open={showStakeholderDialog} onOpenChange={setShowStakeholderDialog}>
        <DialogContent className="sm:max-w-md">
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
                    <SelectItem value="neutral">Neutral</SelectItem>
                    <SelectItem value="resistant">Resistant</SelectItem>
                    <SelectItem value="blocker">Blocker</SelectItem>
                  </SelectContent>
                </Select>
              </div>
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

      {/* Add Metric Dialog */}
      <Dialog open={showMetricDialog} onOpenChange={setShowMetricDialog}>
        <DialogContent className="sm:max-w-md">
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
              <Label>Notes</Label>
              <Input
                placeholder="Optional: data source, caveats, etc."
                value={metricForm.notes}
                onChange={e => setMetricForm(f => ({ ...f, notes: e.target.value }))}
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
      />
    </EngagementLayout>
  );
}
