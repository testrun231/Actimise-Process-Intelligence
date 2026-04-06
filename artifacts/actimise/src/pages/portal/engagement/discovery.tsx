import { useState, useRef, useEffect, useCallback } from "react";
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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, apiUrl } from "@/lib/api";
import {
  MessageSquare, Users, BarChart2, RefreshCw, Plus, Trash2,
  Mic, MicOff, Volume2, VolumeX, Send, Sparkles, CheckCircle2,
  Brain, ChevronRight, Loader2
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

// ── Interview progress topics ─────────────────────────────────────────────

const TOPICS = [
  { key: "business", label: "Business Overview", keywords: ["sector", "industry", "company", "organisation", "organization", "we do", "we are", "business"] },
  { key: "size", label: "Size & Geography", keywords: ["staff", "employees", "team", "size", "location", "country", "region", "geography", "office"] },
  { key: "process", label: "Target Process", keywords: ["process", "workflow", "procedure", "step", "how we", "currently"] },
  { key: "problem", label: "Problem Statement", keywords: ["problem", "challenge", "issue", "pain", "frustrat", "struggle", "difficult", "slow", "error"] },
  { key: "systems", label: "Systems & Tools", keywords: ["system", "software", "tool", "platform", "excel", "sap", "crm", "erp", "app", "manual"] },
  { key: "people", label: "Stakeholders", keywords: ["team", "manager", "director", "who is", "person", "responsible", "owner", "lead"] },
  { key: "constraints", label: "Constraints", keywords: ["budget", "time", "constraint", "limit", "cannot", "restriction", "regulation", "compliance"] },
  { key: "success", label: "Success Criteria", keywords: ["success", "goal", "target", "improve", "reduce", "increase", "measure", "kpi", "metric"] },
];

function detectCoveredTopics(messages: { role: string; content: string }[]): Set<string> {
  const transcript = messages.map(m => m.content.toLowerCase()).join(" ");
  const covered = new Set<string>();
  for (const topic of TOPICS) {
    if (topic.keywords.some(kw => transcript.includes(kw))) covered.add(topic.key);
  }
  return covered;
}

// ── Markdown-lite renderer ────────────────────────────────────────────────

function renderMessage(text: string) {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    // Bold: **text**
    const parsed = line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    // Bullet
    if (line.match(/^[-•]\s/)) {
      return <li key={i} className="ml-4 list-disc" dangerouslySetInnerHTML={{ __html: parsed.replace(/^[-•]\s/, "") }} />;
    }
    if (!line.trim()) return <div key={i} className="h-2" />;
    return <p key={i} dangerouslySetInnerHTML={{ __html: parsed }} />;
  });
}

// ── Recording hook (inline) ──────────────────────────────────────────────

function useVoiceRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.start(100);
      setIsRecording(true);
    } catch {
      throw new Error("Microphone permission denied");
    }
  }, []);

  const stopRecording = useCallback((): Promise<Blob> => {
    return new Promise(resolve => {
      const recorder = recorderRef.current;
      if (!recorder || recorder.state !== "recording") { resolve(new Blob()); return; }
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType ?? "audio/webm" });
        recorder.stream.getTracks().forEach(t => t.stop());
        setIsRecording(false);
        resolve(blob);
      };
      recorder.stop();
    });
  }, []);

  return { isRecording, startRecording, stopRecording };
}

// ── Main component ────────────────────────────────────────────────────────

export default function PortalDiscoveryPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [streamedResponse, setStreamedResponse] = useState("");
  const [chatMessages, setChatMessages] = useState<{ role: string; content: string; ts?: number }[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [extractingStakeholders, setExtractingStakeholders] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [activeTab, setActiveTab] = useState("interview");

  // Dialogs
  const [stakeholderDialog, setStakeholderDialog] = useState(false);
  const [stakeholderForm, setStakeholderForm] = useState({ name: "", role: "", influenceLevel: "medium", interestLevel: "medium", stance: "neutral" });
  const [metricDialog, setMetricDialog] = useState(false);
  const [metricForm, setMetricForm] = useState({ metricName: "", currentValue: "", unit: "", notes: "" });

  const chatEndRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const { isRecording, startRecording, stopRecording } = useVoiceRecorder();

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/discovery/${engId}`, token);
      setData(d);
      if (d?.session?.messages) setChatMessages(d.session.messages.map((m: any) => ({ ...m, ts: m.createdAt ? new Date(m.createdAt).getTime() : Date.now() })));
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatMessages, streamedResponse]);

  const session = data?.session;
  const context = data?.clientContext;
  const stakeholders = data?.stakeholders ?? [];
  const metrics = data?.baselineMetrics ?? [];
  const covered = detectCoveredTopics(chatMessages);
  const progressPct = Math.round((covered.size / TOPICS.length) * 100);

  // ── TTS playback ────────────────────────────────────────────────────────

  const playTTS = useCallback(async (text: string) => {
    if (!voiceEnabled || !text.trim()) return;
    setIsSpeaking(true);
    try {
      const res = await fetch(apiUrl(`/discovery/${engId}/tts`), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ text: text.slice(0, 600), voice: "nova" }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => { setIsSpeaking(false); URL.revokeObjectURL(url); };
      audio.onerror = () => setIsSpeaking(false);
      await audio.play();
    } catch { setIsSpeaking(false); }
  }, [voiceEnabled, engId, token]);

  const stopSpeaking = () => {
    audioRef.current?.pause();
    setIsSpeaking(false);
  };

  // ── Voice recording ─────────────────────────────────────────────────────

  const handleMicButton = async () => {
    if (isRecording) {
      const blob = await stopRecording();
      if (blob.size < 1000) return;
      setIsTranscribing(true);
      try {
        const res = await fetch(apiUrl(`/discovery/${engId}/transcribe`), {
          method: "POST",
          headers: { "Authorization": `Bearer ${token}`, "Content-Type": blob.type || "audio/webm" },
          body: blob,
        });
        if (res.ok) {
          const { text } = await res.json();
          if (text?.trim()) {
            setMessage(text);
            // Auto-send after short delay
            setTimeout(() => {
              setMessage("");
              setSending(true);
              setStreamedResponse("");
              sendMessageText(text);
            }, 400);
          }
        }
      } catch { toast({ title: "Transcription failed", variant: "destructive" }); }
      finally { setIsTranscribing(false); }
    } else {
      try { await startRecording(); }
      catch { toast({ title: "Microphone access needed", description: "Please allow microphone access in your browser.", variant: "destructive" }); }
    }
  };

  // ── Sending messages ────────────────────────────────────────────────────

  const sendMessageText = async (text: string) => {
    if (!text.trim() || !session) return;
    setChatMessages(prev => [...prev, { role: "user", content: text, ts: Date.now() }]);
    setSending(true);
    setStreamedResponse("");
    try {
      const res = await fetch(apiUrl(`/discovery/${engId}/session/${session.id}/message`), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ content: text }),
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
            try {
              const d = JSON.parse(line.slice(6));
              if (d.content) { full += d.content; setStreamedResponse(full); }
              if (d.done) {
                setChatMessages(prev => [...prev, { role: "assistant", content: full, ts: Date.now() }]);
                setStreamedResponse("");
                if (voiceEnabled) playTTS(full);
              }
            } catch { }
          }
        }
      }
    } catch (err: any) {
      toast({ title: "Send failed", description: err.message, variant: "destructive" });
    } finally { setSending(false); }
  };

  const sendMessage = async () => {
    if (!message.trim() || !session) return;
    const text = message.trim();
    setMessage("");
    await sendMessageText(text);
  };

  // ── Extract context ─────────────────────────────────────────────────────

  const extractContext = async () => {
    setExtracting(true);
    try {
      await apiFetch(`/discovery/${engId}/extract-context`, token, { method: "POST" });
      toast({ title: "Summary saved", description: "Your discovery details have been captured." });
      await load();
    } catch (err: any) {
      toast({ title: "Extraction failed", description: err.message, variant: "destructive" });
    } finally { setExtracting(false); }
  };

  const extractStakeholders = async () => {
    setExtractingStakeholders(true);
    try {
      const res = await apiFetch<any>(`/discovery/${engId}/extract-stakeholders`, token, { method: "POST" });
      if (res.added > 0) {
        toast({ title: `${res.added} ${res.added === 1 ? "person" : "people"} added`, description: "Found and added people from your conversation." });
        await load();
        setActiveTab("stakeholders");
      } else {
        toast({ title: "No new people found", description: "Name people in your conversation to add them automatically." });
      }
    } catch {
      toast({ title: "Could not extract people", variant: "destructive" });
    } finally { setExtractingStakeholders(false); }
  };

  // ── Stakeholder dialog ──────────────────────────────────────────────────

  const addStakeholder = async () => {
    if (!stakeholderForm.name.trim()) return;
    try {
      await apiFetch(`/discovery/${engId}/stakeholders`, token, {
        method: "POST", body: JSON.stringify(stakeholderForm),
      });
      setStakeholderDialog(false);
      setStakeholderForm({ name: "", role: "", influenceLevel: "medium", interestLevel: "medium", stance: "neutral" });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to add", description: err.message, variant: "destructive" });
    }
  };

  const deleteStakeholder = async (id: number) => {
    await apiFetch(`/discovery/${engId}/stakeholders/${id}`, token, { method: "DELETE" });
    await load();
  };

  // ── Metric dialog ──────────────────────────────────────────────────────

  const addMetric = async () => {
    if (!metricForm.metricName.trim()) return;
    try {
      await apiFetch(`/discovery/${engId}/baseline-metrics`, token, {
        method: "POST", body: JSON.stringify(metricForm),
      });
      setMetricDialog(false);
      setMetricForm({ metricName: "", currentValue: "", unit: "", notes: "" });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to add metric", description: err.message, variant: "destructive" });
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="discovery">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="discovery">
      {/* Stakeholder dialog */}
      <Dialog open={stakeholderDialog} onOpenChange={setStakeholderDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add a Person</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>Name</Label><Input className="mt-1" placeholder="e.g. Sarah Johnson" value={stakeholderForm.name} onChange={e => setStakeholderForm(f => ({ ...f, name: e.target.value }))} /></div>
            <div><Label>Role / Title</Label><Input className="mt-1" placeholder="e.g. Finance Manager" value={stakeholderForm.role} onChange={e => setStakeholderForm(f => ({ ...f, role: e.target.value }))} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Influence</Label>
                <Select value={stakeholderForm.influenceLevel} onValueChange={v => setStakeholderForm(f => ({ ...f, influenceLevel: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Stance</Label>
                <Select value={stakeholderForm.stance} onValueChange={v => setStakeholderForm(f => ({ ...f, stance: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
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
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStakeholderDialog(false)}>Cancel</Button>
            <Button onClick={addStakeholder} disabled={!stakeholderForm.name.trim()}>Add Person</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Metric dialog */}
      <Dialog open={metricDialog} onOpenChange={setMetricDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Record a Metric</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>What are you measuring?</Label><Input className="mt-1" placeholder="e.g. Invoice processing time" value={metricForm.metricName} onChange={e => setMetricForm(f => ({ ...f, metricName: e.target.value }))} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Current Value</Label><Input className="mt-1" placeholder="e.g. 3" value={metricForm.currentValue} onChange={e => setMetricForm(f => ({ ...f, currentValue: e.target.value }))} /></div>
              <div><Label>Unit</Label><Input className="mt-1" placeholder="e.g. days, %, minutes" value={metricForm.unit} onChange={e => setMetricForm(f => ({ ...f, unit: e.target.value }))} /></div>
            </div>
            <div><Label>Notes (optional)</Label><Input className="mt-1" placeholder="Any context about this metric" value={metricForm.notes} onChange={e => setMetricForm(f => ({ ...f, notes: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMetricDialog(false)}>Cancel</Button>
            <Button onClick={addMetric} disabled={!metricForm.metricName.trim()}>Add Metric</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold">Phase 1: Discovery</h1>
          <p className="text-muted-foreground mt-1">
            Help us understand your organisation and the process you want to improve. Alex, our AI consultant, will guide you through a structured conversation.
          </p>
        </div>

        {/* Interview progress */}
        {session && chatMessages.length > 0 && (
          <div className="bg-white border rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-slate-700">Interview Progress</p>
              <span className="text-sm font-bold text-primary">{progressPct}%</span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full mb-3 overflow-hidden">
              <div className="h-2 bg-primary rounded-full transition-all duration-500" style={{ width: `${progressPct}%` }} />
            </div>
            <div className="flex flex-wrap gap-2">
              {TOPICS.map(t => (
                <span key={t.key} className={cn(
                  "text-xs px-2 py-1 rounded-full flex items-center gap-1 transition-colors",
                  covered.has(t.key)
                    ? "bg-green-100 text-green-700 border border-green-200"
                    : "bg-slate-100 text-slate-400 border border-slate-200"
                )}>
                  {covered.has(t.key) && <CheckCircle2 className="h-3 w-3" />}
                  {t.label}
                </span>
              ))}
            </div>
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid grid-cols-4">
            <TabsTrigger value="interview" className="gap-1.5"><MessageSquare className="h-4 w-4" />Interview</TabsTrigger>
            <TabsTrigger value="context" className="gap-1.5"><Brain className="h-4 w-4" />Summary</TabsTrigger>
            <TabsTrigger value="stakeholders" className="gap-1.5">
              <Users className="h-4 w-4" />People
              {stakeholders.length > 0 && <span className="ml-1 text-xs bg-primary/10 text-primary rounded-full px-1.5">{stakeholders.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="metrics" className="gap-1.5">
              <BarChart2 className="h-4 w-4" />Metrics
              {metrics.length > 0 && <span className="ml-1 text-xs bg-primary/10 text-primary rounded-full px-1.5">{metrics.length}</span>}
            </TabsTrigger>
          </TabsList>

          {/* ── INTERVIEW ─────────────────────────────────────────────────── */}
          <TabsContent value="interview" className="mt-4">
            {!session ? (
              <div className="text-center py-16 bg-white border rounded-xl shadow-sm">
                <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                  <Sparkles className="h-8 w-8 text-primary" />
                </div>
                <p className="font-bold text-xl mb-2">Ready to start your discovery?</p>
                <p className="text-sm text-muted-foreground mb-8 max-w-sm mx-auto">
                  Alex, your AI Business Analyst, will guide you through a structured interview covering your organisation, process, challenges, and goals. Usually takes 15–30 minutes.
                </p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
                  <Button size="lg" onClick={async () => {
                    const s = await apiFetch<any>(`/discovery/${engId}/session/start`, token, { method: "POST" });
                    setChatMessages((s.messages ?? []).map((m: any) => ({ ...m, ts: Date.now() })));
                    await load();
                    if (voiceEnabled && s.messages?.[0]) setTimeout(() => playTTS(s.messages[0].content), 300);
                  }}>
                    Begin Interview
                  </Button>
                  <Button variant="outline" size="lg" onClick={() => setVoiceEnabled(v => !v)} className="gap-2">
                    {voiceEnabled ? <Volume2 className="h-4 w-4 text-green-600" /> : <VolumeX className="h-4 w-4" />}
                    Voice {voiceEnabled ? "On" : "Off"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground mt-4">Voice mode: Alex will speak responses aloud. You can reply by voice or text.</p>
              </div>
            ) : (
              <div className="bg-white border rounded-xl shadow-sm overflow-hidden">
                {/* Chat header */}
                <div className="border-b px-5 py-3 flex items-center justify-between bg-slate-50">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-sm font-bold shadow-sm">
                      A
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 text-sm">Alex — AI Business Analyst</p>
                      <p className="text-xs text-slate-400">{sending ? "Thinking..." : isSpeaking ? "Speaking..." : "Ready"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {isSpeaking && (
                      <Button size="sm" variant="ghost" onClick={stopSpeaking} className="text-xs gap-1">
                        <VolumeX className="h-3.5 w-3.5" /> Stop
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={voiceEnabled ? "default" : "outline"}
                      onClick={() => setVoiceEnabled(v => !v)}
                      className="gap-1.5 text-xs h-8"
                    >
                      {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                      {voiceEnabled ? "Voice On" : "Voice Off"}
                    </Button>
                  </div>
                </div>

                {/* Messages */}
                <div className="h-[460px] overflow-y-auto px-5 py-5 space-y-5 bg-slate-50/40">
                  {chatMessages.map((msg, i) => (
                    <div key={i} className={cn("flex gap-3", msg.role === "user" ? "justify-end" : "justify-start")}>
                      {msg.role === "assistant" && (
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5 shadow-sm">
                          A
                        </div>
                      )}
                      <div className={cn(
                        "max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed",
                        msg.role === "user"
                          ? "bg-primary text-primary-foreground rounded-tr-sm shadow-sm"
                          : "bg-white border rounded-tl-sm shadow-sm text-slate-700"
                      )}>
                        {msg.role === "assistant" ? (
                          <div className="space-y-1">{renderMessage(msg.content)}</div>
                        ) : (
                          msg.content
                        )}
                      </div>
                      {msg.role === "user" && (
                        <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 text-xs font-bold shrink-0 mt-0.5">
                          You
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Streaming response */}
                  {streamedResponse && (
                    <div className="flex gap-3 justify-start">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5 shadow-sm">
                        A
                      </div>
                      <div className="max-w-[78%] bg-white border rounded-2xl rounded-tl-sm px-4 py-3 text-sm leading-relaxed text-slate-700 shadow-sm">
                        <div className="space-y-1">{renderMessage(streamedResponse)}</div>
                        <span className="inline-block w-1.5 h-4 bg-primary/60 ml-1 animate-pulse rounded-sm" />
                      </div>
                    </div>
                  )}

                  {sending && !streamedResponse && (
                    <div className="flex gap-3 justify-start">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-sm">A</div>
                      <div className="bg-white border rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm flex items-center gap-2 text-slate-400 text-sm">
                        <Loader2 className="h-4 w-4 animate-spin" /> Thinking...
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Input area */}
                <div className="border-t px-4 py-3 bg-white">
                  <div className="flex gap-2 items-end">
                    <Textarea
                      placeholder={isRecording ? "Listening... speak now" : isTranscribing ? "Transcribing..." : "Type your answer... (Enter to send, Shift+Enter for new line)"}
                      value={message}
                      onChange={e => setMessage(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                      rows={2}
                      className="resize-none flex-1 text-sm"
                      disabled={sending || isRecording || isTranscribing}
                    />
                    <div className="flex flex-col gap-2">
                      {/* Mic button */}
                      <Button
                        size="icon"
                        variant={isRecording ? "destructive" : "outline"}
                        onClick={handleMicButton}
                        disabled={sending || isTranscribing}
                        title={isRecording ? "Stop recording" : "Speak your answer"}
                        className={cn("h-10 w-10 shrink-0", isRecording && "animate-pulse")}
                      >
                        {isTranscribing ? <Loader2 className="h-4 w-4 animate-spin" /> : isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      </Button>
                      {/* Send button */}
                      <Button
                        size="icon"
                        onClick={sendMessage}
                        disabled={sending || !message.trim() || isRecording}
                        className="h-10 w-10 shrink-0"
                      >
                        <Send className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  {isRecording && (
                    <div className="flex items-center gap-2 mt-2 text-xs text-red-600">
                      <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                      Recording — tap the mic button again when done speaking
                    </div>
                  )}
                </div>

                {/* Action buttons below chat */}
                {chatMessages.length > 4 && (
                  <div className="border-t px-4 py-3 bg-slate-50 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={extractContext} disabled={extracting} className="gap-1.5">
                      <RefreshCw className={cn("h-3.5 w-3.5", extracting && "animate-spin")} />
                      {extracting ? "Saving..." : "Save Summary"}
                    </Button>
                    <Button variant="outline" size="sm" onClick={extractStakeholders} disabled={extractingStakeholders} className="gap-1.5">
                      <Users className={cn("h-3.5 w-3.5", extractingStakeholders && "animate-spin")} />
                      {extractingStakeholders ? "Finding..." : "Find People from Conversation"}
                    </Button>
                    <ChevronRight className="h-4 w-4 text-muted-foreground self-center ml-auto" />
                    <Button variant="ghost" size="sm" onClick={() => { extractContext(); setActiveTab("context"); }} className="text-xs text-muted-foreground">
                      View Summary →
                    </Button>
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* ── CONTEXT SUMMARY ─────────────────────────────────────────── */}
          <TabsContent value="context" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><Brain className="h-5 w-5 text-primary" /> Discovery Summary</CardTitle>
                  <CardDescription>What we know about your organisation and process so far</CardDescription>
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
                    <Brain className="h-10 w-10 mx-auto mb-3 opacity-30" />
                    <p className="font-medium">No summary yet</p>
                    <p className="text-sm mb-4">Complete the interview then click "Save Summary" to capture what was discussed.</p>
                    {session && (
                      <Button variant="outline" onClick={extractContext} disabled={extracting}>
                        <RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />
                        Generate Summary Now
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <AiDraftBanner clientFacing />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                      {[
                        ["Business Overview", context.businessDescription],
                        ["Sector", context.sector],
                        ["Company Size", context.companySize],
                        ["Geography", context.geography],
                        ["Target Process", context.targetProcess],
                        ["Problem Statement", context.problemStatement],
                        ["Systems & Tools", context.systemsInUse],
                        ["Previous Attempts", context.previousAttempts],
                        ["Constraints", context.constraints],
                        ["Success Criteria", context.successCriteria],
                        ["Pain Points", context.painPoints],
                      ].filter(([, v]) => v).map(([label, value]) => (
                        <div key={label as string} className="p-3 bg-slate-50 rounded-lg border space-y-1">
                          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</p>
                          <p className="text-sm text-slate-700 leading-relaxed">{value}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── STAKEHOLDERS ────────────────────────────────────────────── */}
          <TabsContent value="stakeholders" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-primary" /> Key People</CardTitle>
                  <CardDescription>Everyone who is involved in or affected by this process</CardDescription>
                </div>
                <div className="flex gap-2">
                  {session && chatMessages.length > 3 && (
                    <Button size="sm" variant="outline" onClick={extractStakeholders} disabled={extractingStakeholders} className="gap-1.5">
                      <Sparkles className={cn("h-3.5 w-3.5", extractingStakeholders && "animate-spin")} />
                      Find from Interview
                    </Button>
                  )}
                  <Button size="sm" onClick={() => setStakeholderDialog(true)}>
                    <Plus className="h-4 w-4 mr-1" /> Add Person
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {stakeholders.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground">
                    <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p className="font-medium">No people added yet</p>
                    <p className="text-sm mb-4">Add the key people involved — managers, operators, approvers. Or mention them in the interview and we'll extract them automatically.</p>
                    <Button variant="outline" onClick={() => setStakeholderDialog(true)}><Plus className="h-4 w-4 mr-2" /> Add First Person</Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {stakeholders.map((s: any) => (
                      <div key={s.id} className="flex items-center justify-between p-3 border rounded-lg bg-white hover:bg-slate-50 transition-colors">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-slate-100 border flex items-center justify-center text-slate-600 font-bold text-sm shrink-0">
                            {s.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-medium text-slate-800">{s.name}</p>
                            <p className="text-sm text-muted-foreground">{s.role}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={cn("capitalize text-xs",
                            s.stance === "champion" ? "border-green-400 text-green-700 bg-green-50" :
                            s.stance === "blocker" ? "border-red-400 text-red-700 bg-red-50" :
                            s.stance === "sceptic" ? "border-amber-400 text-amber-700 bg-amber-50" : ""
                          )}>{s.stance}</Badge>
                          <Badge variant="outline" className="capitalize text-xs">{s.influenceLevel} influence</Badge>
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => deleteStakeholder(s.id)}>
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

          {/* ── METRICS ─────────────────────────────────────────────────── */}
          <TabsContent value="metrics" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><BarChart2 className="h-5 w-5 text-primary" /> Baseline Metrics</CardTitle>
                  <CardDescription>Record how the process performs today — these become your benchmark for measuring improvement</CardDescription>
                </div>
                <Button size="sm" onClick={() => setMetricDialog(true)}><Plus className="h-4 w-4 mr-1" /> Add Metric</Button>
              </CardHeader>
              <CardContent>
                {metrics.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground">
                    <BarChart2 className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p className="font-medium">No metrics recorded yet</p>
                    <p className="text-sm mb-4">Record measurable data about the current process — time, cost, error rate, volume. These are your "before" numbers.</p>
                    <Button variant="outline" onClick={() => setMetricDialog(true)}><Plus className="h-4 w-4 mr-2" /> Record First Metric</Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {metrics.map((m: any) => (
                      <div key={m.id} className="flex items-center justify-between p-4 border rounded-lg bg-white hover:bg-slate-50 transition-colors">
                        <div>
                          <p className="font-semibold text-slate-800">{m.metricName}</p>
                          {m.notes && <p className="text-sm text-muted-foreground mt-0.5">{m.notes}</p>}
                        </div>
                        <div className="text-right ml-4">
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
