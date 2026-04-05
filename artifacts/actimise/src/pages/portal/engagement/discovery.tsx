import { useState, useRef, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, apiUrl } from "@/lib/api";
import { MessageSquare, Users, BarChart2, RefreshCw, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

export default function PortalDiscoveryPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [streamedResponse, setStreamedResponse] = useState("");
  const [chatMessages, setChatMessages] = useState<{ role: string; content: string }[]>([]);
  const [extracting, setExtracting] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/discovery/${engId}`, token);
      setData(d);
      if (d?.session?.messages) setChatMessages(d.session.messages);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatMessages, streamedResponse]);

  const session = data?.session;
  const context = data?.clientContext;
  const stakeholders = data?.stakeholders ?? [];
  const metrics = data?.baselineMetrics ?? [];

  const startSession = async () => {
    try {
      const s = await apiFetch<any>(`/discovery/${engId}/session/start`, token, { method: "POST" });
      setChatMessages(s.messages ?? []);
      await load();
    } catch (err: any) {
      toast({ title: "Could not start interview", description: err.message, variant: "destructive" });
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
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of decoder.decode(value).split("\n")) {
          if (line.startsWith("data: ")) {
            const d = JSON.parse(line.slice(6));
            if (d.content) { full += d.content; setStreamedResponse(full); }
            if (d.done) { setChatMessages(prev => [...prev, { role: "assistant", content: full }]); setStreamedResponse(""); }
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
      toast({ title: "Context extracted", description: "Your information has been saved." });
      await load();
    } catch (err: any) {
      toast({ title: "Extraction failed", description: err.message, variant: "destructive" });
    } finally { setExtracting(false); }
  };

  const addStakeholder = async () => {
    const name = prompt("Stakeholder name?");
    const role = prompt("Their role / title?");
    if (!name || !role) return;
    try {
      await apiFetch(`/discovery/${engId}/stakeholders`, token, {
        method: "POST",
        body: JSON.stringify({ name, role, influenceLevel: "medium", interestLevel: "medium", stance: "neutral" }),
      });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to add", description: err.message, variant: "destructive" });
    }
  };

  const deleteStakeholder = async (id: number) => {
    try {
      await apiFetch(`/discovery/${engId}/stakeholders/${id}`, token, { method: "DELETE" });
      await load();
    } catch { }
  };

  const addMetric = async () => {
    const metricName = prompt("What metric do you want to track? (e.g. Invoice processing time)");
    const currentValue = prompt("What is the current value?");
    const unit = prompt("Unit? (e.g. minutes, days, %)");
    if (!metricName) return;
    try {
      await apiFetch(`/discovery/${engId}/baseline-metrics`, token, {
        method: "POST",
        body: JSON.stringify({ metricName, currentValue, unit }),
      });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to add metric", description: err.message, variant: "destructive" });
    }
  };

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="discovery">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="discovery">
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold">Phase 1: Discovery</h1>
          <p className="text-muted-foreground mt-1">
            Help us understand your organisation and the process you want to improve. The AI will guide you through a structured conversation.
          </p>
        </div>

        <Tabs defaultValue="interview">
          <TabsList>
            <TabsTrigger value="interview" className="gap-2"><MessageSquare className="h-4 w-4" />Interview</TabsTrigger>
            <TabsTrigger value="context" className="gap-2"><RefreshCw className="h-4 w-4" />Summary</TabsTrigger>
            <TabsTrigger value="stakeholders" className="gap-2"><Users className="h-4 w-4" />People</TabsTrigger>
            <TabsTrigger value="metrics" className="gap-2"><BarChart2 className="h-4 w-4" />Metrics</TabsTrigger>
          </TabsList>

          {/* INTERVIEW */}
          <TabsContent value="interview" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>AI Discovery Interview</CardTitle>
                <CardDescription>
                  Answer questions about your business and the process you want to improve. Take your time — be as detailed as possible.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!session ? (
                  <div className="text-center py-10">
                    <MessageSquare className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-40" />
                    <p className="font-semibold text-lg mb-2">Ready to start your discovery?</p>
                    <p className="text-sm text-muted-foreground mb-6 max-w-md mx-auto">
                      Our AI consultant will ask you questions about your organisation and the process you want to improve. This usually takes 15–30 minutes.
                    </p>
                    <Button size="lg" onClick={startSession}>Begin Discovery Interview</Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="h-[480px] overflow-y-auto border rounded-lg p-4 bg-muted/10 space-y-4">
                      {chatMessages.map((msg, i) => (
                        <div key={i} className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}>
                          <div className={cn(
                            "max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed",
                            msg.role === "user"
                              ? "bg-primary text-primary-foreground rounded-br-sm"
                              : "bg-background border rounded-bl-sm shadow-sm"
                          )}>
                            {msg.content}
                          </div>
                        </div>
                      ))}
                      {streamedResponse && (
                        <div className="flex justify-start">
                          <div className="max-w-[85%] rounded-2xl rounded-bl-sm px-4 py-3 text-sm leading-relaxed bg-background border shadow-sm">
                            {streamedResponse}
                            <span className="inline-block w-1 h-4 bg-foreground ml-1 animate-pulse" />
                          </div>
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>
                    <div className="flex gap-2">
                      <Textarea
                        placeholder="Type your answer here... (Press Enter to send, Shift+Enter for new line)"
                        value={message}
                        onChange={e => setMessage(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                        rows={3}
                        className="resize-none"
                        disabled={sending}
                      />
                      <Button onClick={sendMessage} disabled={sending || !message.trim()} className="self-end">
                        {sending ? <RefreshCw className="h-4 w-4 animate-spin" /> : "Send"}
                      </Button>
                    </div>
                    {chatMessages.length > 6 && (
                      <Button variant="outline" className="w-full" onClick={extractContext} disabled={extracting}>
                        <RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />
                        {extracting ? "Saving your summary..." : "Save & Extract Summary"}
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* CONTEXT SUMMARY */}
          <TabsContent value="context" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Discovery Summary</CardTitle>
                  <CardDescription>What we've learned about your organisation and process so far</CardDescription>
                </div>
                {session && (
                  <Button variant="outline" size="sm" onClick={extractContext} disabled={extracting}>
                    <RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />
                    Refresh
                  </Button>
                )}
              </CardHeader>
              <CardContent>
                {!context ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <p>No summary yet. Complete the discovery interview and click "Save & Extract Summary".</p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <AiDraftBanner clientFacing />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
                      {[
                        ["Business Overview", context.businessDescription],
                        ["Sector", context.sector],
                        ["Company Size", context.companySize],
                        ["Geography", context.geography],
                        ["Target Process", context.targetProcess],
                        ["Problem Statement", context.problemStatement],
                        ["Systems & Tools in Use", context.systemsInUse],
                        ["Previous Improvement Attempts", context.previousAttempts],
                        ["Constraints", context.constraints],
                        ["Success Criteria", context.successCriteria],
                        ["Pain Points", context.painPoints],
                      ].map(([label, value]) => value ? (
                        <div key={label as string} className="p-3 bg-muted/30 rounded-lg space-y-1">
                          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</p>
                          <p className="text-sm">{value}</p>
                        </div>
                      ) : null)}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* STAKEHOLDERS */}
          <TabsContent value="stakeholders" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Key People</CardTitle>
                  <CardDescription>Who is involved in or affected by this process?</CardDescription>
                </div>
                <Button size="sm" onClick={addStakeholder}>
                  <Plus className="h-4 w-4 mr-2" /> Add Person
                </Button>
              </CardHeader>
              <CardContent>
                {stakeholders.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground">
                    <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p className="font-medium">No people added yet</p>
                    <p className="text-sm mb-4">Add the key people involved in this process — managers, operators, approvers</p>
                    <Button variant="outline" onClick={addStakeholder}><Plus className="h-4 w-4 mr-2" /> Add First Person</Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {stakeholders.map((s: any) => (
                      <div key={s.id} className="flex items-center justify-between p-3 border rounded-lg">
                        <div>
                          <p className="font-medium">{s.name}</p>
                          <p className="text-sm text-muted-foreground">{s.role}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="capitalize">{s.influenceLevel} influence</Badge>
                          <Badge variant="outline" className="capitalize">{s.stance}</Badge>
                          <Button variant="ghost" size="sm" onClick={() => deleteStakeholder(s.id)}>
                            <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* METRICS */}
          <TabsContent value="metrics" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Baseline Metrics</CardTitle>
                  <CardDescription>Record how the process performs today — these become your benchmark</CardDescription>
                </div>
                <Button size="sm" onClick={addMetric}><Plus className="h-4 w-4 mr-2" /> Add Metric</Button>
              </CardHeader>
              <CardContent>
                {metrics.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground">
                    <BarChart2 className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p className="font-medium">No metrics recorded yet</p>
                    <p className="text-sm mb-4">Add measurable data about your current process — time, cost, error rate, volume</p>
                    <Button variant="outline" onClick={addMetric}><Plus className="h-4 w-4 mr-2" /> Record First Metric</Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {metrics.map((m: any) => (
                      <div key={m.id} className="flex items-center justify-between p-4 border rounded-lg bg-muted/20">
                        <div>
                          <p className="font-medium">{m.metricName}</p>
                          {m.notes && <p className="text-sm text-muted-foreground">{m.notes}</p>}
                        </div>
                        <div className="text-right">
                          <p className="text-2xl font-bold text-primary">{m.currentValue}</p>
                          <p className="text-xs text-muted-foreground">{m.unit}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </PortalEngagementLayout>
  );
}
