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
import { MessageSquare, UserCheck, BarChart2, Globe, RefreshCw, Plus, Trash2, ChevronRight, Cpu, Flame, HelpCircle, Database, CheckCircle2, AlertCircle, Building2 } from "lucide-react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

interface DiscoveryPageProps { params: { engId: string } }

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
  const [streamedResponse, setStreamedResponse] = useState("");
  const [chatMessages, setChatMessages] = useState<{ role: string; content: string }[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [sessionStarted, setSessionStarted] = useState(false);

  const session = (data as any)?.session;
  const context = (data as any)?.clientContext;
  const stakeholders = (data as any)?.stakeholders ?? [];
  const metrics = (data as any)?.baselineMetrics ?? [];
  const research = (data as any)?.marketResearch;

  useEffect(() => {
    if (session?.messages) {
      setChatMessages(session.messages);
    }
  }, [session?.messages?.length]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, streamedResponse]);

  const startSession = async () => {
    try {
      const s = await apiFetch<any>(`/discovery/${engId}/session/start`, token, { method: "POST" });
      setChatMessages(s.messages ?? []);
      setSessionStarted(true);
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
        const lines = text.split("\n");
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const data = JSON.parse(line.slice(6));
            if (data.content) {
              fullContent += data.content;
              setStreamedResponse(fullContent);
            }
            if (data.done) {
              setChatMessages(prev => [...prev, { role: "assistant", content: fullContent }]);
              setStreamedResponse("");
            }
          }
        }
      }
    } catch (err: any) {
      toast({ title: "Send failed", description: err.message, variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  const extractContext = async () => {
    setExtracting(true);
    try {
      await apiFetch(`/discovery/${engId}/extract-context`, token, { method: "POST" });
      toast({ title: "Context extracted", description: "Client context has been updated." });
      await refetch();
    } catch (err: any) {
      toast({ title: "Extraction failed", description: err.message, variant: "destructive" });
    } finally {
      setExtracting(false);
    }
  };

  const runResearch = async () => {
    setResearching(true);
    try {
      await apiFetch(`/discovery/${engId}/research`, token, { method: "POST" });
      toast({ title: "Research complete" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Research failed", description: err.message, variant: "destructive" });
    } finally {
      setResearching(false);
    }
  };

  const advancePhase = async () => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, { method: "POST" });
      toast({ title: "Advanced to Capture phase" });
      setLocation(`/console/engagement/${engId}/capture`);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setAdvancing(false);
    }
  };

  const addStakeholder = async () => {
    const name = prompt("Stakeholder name?");
    const role = prompt("Their role?");
    if (!name || !role) return;
    try {
      await apiFetch(`/discovery/${engId}/stakeholders`, token, {
        method: "POST",
        body: JSON.stringify({ name, role, influenceLevel: "medium", interestLevel: "medium", stance: "neutral" }),
      });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const addMetric = async () => {
    const metricName = prompt("Metric name? (e.g. Process cycle time)");
    const currentValue = prompt("Current value?");
    const unit = prompt("Unit? (e.g. minutes, %)");
    if (!metricName) return;
    try {
      await apiFetch(`/discovery/${engId}/baseline-metrics`, token, {
        method: "POST",
        body: JSON.stringify({ metricName, currentValue, unit }),
      });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 1: Discovery" phaseKey="discovery">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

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
              description: "The first thing to do is start the AI-guided discovery interview. This is a friendly conversation where you answer questions about your organisation and the process you want to improve. There are no wrong answers — just be honest about how things work today.",
              tip: "The interview usually takes 15–20 minutes. The AI will ask the questions — you just need to answer them as fully as you can.",
            },
            {
              id: "few-messages",
              condition: !!session && chatMessages.length < 6,
              emoji: "🗣️",
              priority: "urgent",
              title: "Keep the conversation going",
              description: "Your interview has started — great! Keep answering the AI's questions. The more detail you give, the better the analysis will be later. Try to give full sentences rather than one-word answers.",
              tip: "Think of it like briefing a consultant on your first day. What would they need to know to understand your business and this process?",
            },
            {
              id: "extract-context",
              condition: !!session && chatMessages.length >= 6 && !context,
              emoji: "📋",
              title: "Extract the key facts from your interview",
              description: "You've had a good conversation! Scroll down and click 'Extract Context from Interview' — this automatically pulls out the key facts so they're saved and ready for the next phases.",
            },
            {
              id: "add-stakeholders",
              condition: !!context && stakeholders.length === 0,
              emoji: "👥",
              title: "Add your key stakeholders",
              description: "Context saved — well done! Now switch to the Stakeholders tab and add the people involved in this process. A stakeholder is anyone who does a step, approves something, or is affected by the outcome.",
            },
            {
              id: "all-done",
              condition: !!context && stakeholders.length > 0,
              emoji: "✅",
              title: "Discovery is looking great!",
              description: `You have context captured and ${stakeholders.length} stakeholder${stakeholders.length === 1 ? "" : "s"} added. When you're ready, advance to the Capture phase.`,
            },
          ]}
        />
        <Tabs defaultValue="interview">
          <TabsList>
            <TabsTrigger value="interview" className="gap-2"><MessageSquare className="h-4 w-4" />Interview</TabsTrigger>
            <TabsTrigger value="context" className="gap-2"><UserCheck className="h-4 w-4" />Context</TabsTrigger>
            <TabsTrigger value="stakeholders" className="gap-2"><UserCheck className="h-4 w-4" />Stakeholders</TabsTrigger>
            <TabsTrigger value="metrics" className="gap-2"><BarChart2 className="h-4 w-4" />Metrics</TabsTrigger>
            <TabsTrigger value="research" className="gap-2"><Globe className="h-4 w-4" />Research</TabsTrigger>
          </TabsList>

          {/* INTERVIEW TAB */}
          <TabsContent value="interview" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>AI Discovery Interview</CardTitle>
                <CardDescription>
                  Conduct a structured AI-guided interview to capture client context and process information.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!session ? (
                  <div className="text-center py-8">
                    <MessageSquare className="h-10 w-10 mx-auto mb-3 text-muted-foreground opacity-50" />
                    <p className="font-medium mb-2">No interview session started</p>
                    <p className="text-sm text-muted-foreground mb-4">Start an AI-guided discovery interview with the client</p>
                    <Button onClick={startSession}>Start Discovery Interview</Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="h-96 overflow-y-auto border rounded-lg p-4 bg-muted/20 space-y-3">
                      {chatMessages.map((msg, i) => (
                        <div key={i} className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}>
                          <div className={cn(
                            "max-w-[80%] rounded-lg p-3 text-sm",
                            msg.role === "user"
                              ? "bg-primary text-primary-foreground"
                              : "bg-background border"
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
                        placeholder="Type your response..."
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
                        {extracting ? "Extracting..." : "Extract Context from Interview"}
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

                {/* 1 – The Process */}
                <Card className="border-l-4 border-l-primary">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <Cpu className="h-3.5 w-3.5 text-primary" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">1. The Process</p>
                        <p className="text-xs text-muted-foreground">What is being analysed and what flows through it</p>
                      </div>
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
                    </div>
                  </CardContent>
                </Card>

                {/* 2 – The Organisation */}
                <Card className="border-l-4 border-l-slate-300">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                        <Building2 className="h-3.5 w-3.5 text-slate-600" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">2. The Organisation</p>
                        <p className="text-xs text-muted-foreground">Who they are and where they operate</p>
                      </div>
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
                      <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center shrink-0">
                        <UserCheck className="h-3.5 w-3.5 text-blue-600" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">3. Who's Involved</p>
                        <p className="text-xs text-muted-foreground">People who touch the process</p>
                      </div>
                    </div>
                    {stakeholders.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {stakeholders.slice(0, 8).map((s: any) => (
                          <div key={s.id} className="flex items-center gap-1.5 bg-blue-50 border border-blue-200 rounded-full px-2.5 py-1 text-xs">
                            <span className="font-medium text-blue-900">{s.name}</span>
                            <span className="text-blue-600">·</span>
                            <span className="text-blue-700">{s.role}</span>
                            {s.stance === "champion" && <CheckCircle2 className="h-3 w-3 text-green-500" />}
                            {s.stance === "blocker" && <AlertCircle className="h-3 w-3 text-red-500" />}
                          </div>
                        ))}
                        {stakeholders.length > 8 && (
                          <span className="text-xs text-muted-foreground px-2 py-1">+{stakeholders.length - 8} more → see Stakeholders tab</span>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No stakeholders extracted yet — see the Stakeholders tab to add them</p>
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
                      <div>
                        <p className="text-sm font-semibold">4. Systems in Use</p>
                        <p className="text-xs text-muted-foreground">Tools and platforms involved in the process</p>
                      </div>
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
                      <p className="text-sm text-muted-foreground">Not yet captured</p>
                    )}
                  </CardContent>
                </Card>

                {/* 5 – Pain Observed */}
                <Card className="border-l-4 border-l-red-400">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
                        <Flame className="h-3.5 w-3.5 text-red-500" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">5. Pain Observed</p>
                        <p className="text-xs text-muted-foreground">Known problems and friction points</p>
                      </div>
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
                      <p className="text-sm text-muted-foreground">No pain points extracted yet</p>
                    )}
                  </CardContent>
                </Card>

                {/* 6 – Data Available */}
                <Card className="border-l-4 border-l-green-400">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-green-50 flex items-center justify-center shrink-0">
                        <BarChart2 className="h-3.5 w-3.5 text-green-600" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">6. Data Available</p>
                        <p className="text-xs text-muted-foreground">Baseline metrics and data sources mentioned</p>
                      </div>
                    </div>
                    {metrics.length > 0 ? (
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                        {metrics.slice(0, 6).map((m: any) => (
                          <div key={m.id} className="bg-green-50 border border-green-100 rounded-lg p-2 text-xs">
                            <p className="font-semibold text-green-900">{m.currentValue ?? "—"} {m.unit}</p>
                            <p className="text-green-700">{m.metricName}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No baseline metrics captured yet — see the Metrics tab</p>
                    )}
                  </CardContent>
                </Card>

                {/* 7 – Unknown / Gaps */}
                <Card className="border-l-4 border-l-amber-400">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-7 h-7 rounded-lg bg-amber-50 flex items-center justify-center shrink-0">
                        <HelpCircle className="h-3.5 w-3.5 text-amber-600" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">7. What's Still Unknown</p>
                        <p className="text-xs text-muted-foreground">Gaps, assumptions, and items needing verification</p>
                      </div>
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
                        <div className="mt-2 p-2.5 bg-amber-50 border border-amber-100 rounded-lg">
                          <p className="text-xs font-medium text-amber-800 mb-1">Constraints</p>
                          <p className="text-xs text-amber-700">{context.constraints}</p>
                        </div>
                      )}
                      {context.previousAttempts && context.previousAttempts !== "None" && (
                        <div className="mt-2 p-2.5 bg-slate-50 border border-slate-100 rounded-lg">
                          <p className="text-xs font-medium text-slate-700 mb-1">Previous improvement attempts</p>
                          <p className="text-xs text-slate-600">{context.previousAttempts}</p>
                        </div>
                      )}
                      {!(context as any).knownGaps && !context.constraints && (
                        <p className="text-muted-foreground">No gaps or constraints identified yet</p>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Success Criteria */}
                {context.successCriteria && (
                  <Card className="border-slate-200 bg-slate-50">
                    <CardContent className="pt-4 pb-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Success Criteria</p>
                      <p className="text-sm">{context.successCriteria}</p>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </TabsContent>

          {/* STAKEHOLDERS TAB */}
          <TabsContent value="stakeholders" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Stakeholder Map</CardTitle>
                  <CardDescription>{stakeholders.length} stakeholders identified</CardDescription>
                </div>
                <Button size="sm" onClick={addStakeholder}>
                  <Plus className="h-4 w-4 mr-2" /> Add Stakeholder
                </Button>
              </CardHeader>
              <CardContent>
                {stakeholders.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <p>No stakeholders added yet</p>
                    <Button variant="outline" className="mt-3" onClick={addStakeholder}>
                      <Plus className="h-4 w-4 mr-2" /> Add First Stakeholder
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {stakeholders.map((s: any) => (
                      <div key={s.id} className="flex items-center justify-between p-3 border rounded-lg">
                        <div>
                          <p className="font-medium">{s.name}</p>
                          <p className="text-sm text-muted-foreground">{s.role}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline">{s.influenceLevel} influence</Badge>
                          <Badge variant="outline">{s.stance}</Badge>
                        </div>
                      </div>
                    ))}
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
                  <CardDescription>Current performance before any changes</CardDescription>
                </div>
                <Button size="sm" onClick={addMetric}>
                  <Plus className="h-4 w-4 mr-2" /> Add Metric
                </Button>
              </CardHeader>
              <CardContent>
                {metrics.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <p>No baseline metrics recorded</p>
                    <Button variant="outline" className="mt-3" onClick={addMetric}>
                      <Plus className="h-4 w-4 mr-2" /> Record First Metric
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {metrics.map((m: any) => (
                      <div key={m.id} className="flex items-center justify-between p-3 border rounded-lg">
                        <div>
                          <p className="font-medium">{m.metricName}</p>
                          {m.notes && <p className="text-sm text-muted-foreground">{m.notes}</p>}
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-bold">{m.currentValue}</p>
                          <p className="text-xs text-muted-foreground">{m.unit}</p>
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
                  <CardDescription>AI-generated sector benchmarks and best practices</CardDescription>
                </div>
                <Button size="sm" onClick={runResearch} disabled={researching}>
                  <Globe className={cn("h-4 w-4 mr-2", researching && "animate-spin")} />
                  {researching ? "Researching..." : research ? "Re-run" : "Run Research"}
                </Button>
              </CardHeader>
              <CardContent>
                {!research ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Globe className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p>No market research generated yet</p>
                    <p className="text-sm">Extract client context first, then run research</p>
                    <Button className="mt-3" onClick={runResearch} disabled={researching}>
                      {researching ? "Researching..." : "Run Market Research"}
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
                      <div key={label as string}>
                        <h4 className="font-medium mb-2">{label}</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-line">{value}</p>
                      </div>
                    ) : null)}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Advance Phase */}
        <div className="flex justify-end pt-4 border-t">
          <Button onClick={advancePhase} disabled={advancing || (engagement as any)?.currentPhase > 1}>
            {(engagement as any)?.currentPhase > 1 ? "Already Advanced" : advancing ? "Advancing..." : "Complete Discovery → Capture"}
            {!advancing && (engagement as any)?.currentPhase === 1 && <ChevronRight className="h-4 w-4 ml-2" />}
          </Button>
        </div>
      </div>
    </EngagementLayout>
  );
}
