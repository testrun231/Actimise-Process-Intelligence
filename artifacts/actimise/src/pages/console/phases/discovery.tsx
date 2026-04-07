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
import { MessageSquare, UserCheck, BarChart2, Globe, RefreshCw, Plus, Trash2, ChevronRight } from "lucide-react";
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
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Client Context</CardTitle>
                  <CardDescription>Extracted from discovery interview</CardDescription>
                </div>
                {session && (
                  <Button variant="outline" size="sm" onClick={extractContext} disabled={extracting}>
                    <RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />
                    Re-extract
                  </Button>
                )}
              </CardHeader>
              <CardContent>
                {!context ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <p>No context extracted yet. Complete the discovery interview first.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      ["Business Description", context.businessDescription],
                      ["Sector", context.sector],
                      ["Company Size", context.companySize],
                      ["Geography", context.geography],
                      ["Target Process", context.targetProcess],
                      ["Problem Statement", context.problemStatement],
                      ["Systems in Use", context.systemsInUse],
                      ["Previous Attempts", context.previousAttempts],
                      ["Constraints", context.constraints],
                      ["Success Criteria", context.successCriteria],
                      ["Pain Points", context.painPoints],
                    ].map(([label, value]) => value ? (
                      <div key={label as string} className="space-y-1">
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
                        <p className="text-sm">{value}</p>
                      </div>
                    ) : null)}
                  </div>
                )}
              </CardContent>
            </Card>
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
