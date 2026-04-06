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
  Mic, Volume2, VolumeX, Send, Sparkles, CheckCircle2,
  Brain, Loader2, PhoneOff, Phone
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

// ────────────────────────────────────────────────────────────────────────────
// Interview progress topics
// ────────────────────────────────────────────────────────────────────────────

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

// ────────────────────────────────────────────────────────────────────────────
// Markdown-lite renderer
// ────────────────────────────────────────────────────────────────────────────

function renderMessage(text: string) {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    const parsed = line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    if (line.match(/^[-•]\s/)) return <li key={i} className="ml-4 list-disc" dangerouslySetInnerHTML={{ __html: parsed.replace(/^[-•]\s/, "") }} />;
    if (!line.trim()) return <div key={i} className="h-2" />;
    return <p key={i} dangerouslySetInnerHTML={{ __html: parsed }} />;
  });
}

// ────────────────────────────────────────────────────────────────────────────
// VAD — Voice Activity Detection  (Web Audio API)
// ────────────────────────────────────────────────────────────────────────────

type VoicePhase = "idle" | "listening" | "user_speaking" | "processing" | "ai_speaking";

interface VADConfig {
  speechThreshold?: number;    // RMS level (0-255) to start recording. Default 18
  silenceDuration?: number;    // ms of silence before sending. Default 1500
  minSpeechMs?: number;        // min speech duration before we consider it real. Default 350
  interruptThreshold?: number; // RMS to interrupt AI speaking. Default 22
}

function useVAD(config: VADConfig = {}) {
  const {
    speechThreshold = 18,
    silenceDuration = 1500,
    minSpeechMs = 350,
    interruptThreshold = 22,
  } = config;

  const [phase, setPhase] = useState<VoicePhase>("idle");
  const phaseRef = useRef<VoicePhase>("idle");

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const rafRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechStartRef = useRef<number | null>(null);

  const onSpeechEndRef = useRef<((blob: Blob) => void) | null>(null);
  const onInterruptRef = useRef<(() => void) | null>(null);

  const setPhaseSync = (p: VoicePhase) => { phaseRef.current = p; setPhase(p); };

  const getVolume = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return 0;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    return data.reduce((a, b) => a + b, 0) / data.length;
  }, []);

  const startRecorder = useCallback((stream: MediaStream) => {
    const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t));
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    recorderRef.current = recorder;
    chunksRef.current = [];
    recorder.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
    recorder.start(100);
  }, []);

  const stopRecorder = useCallback((): Promise<Blob> =>
    new Promise(resolve => {
      const rec = recorderRef.current;
      if (!rec || rec.state !== "recording") { resolve(new Blob()); return; }
      rec.onstop = () => resolve(new Blob(chunksRef.current, { type: rec.mimeType ?? "audio/webm" }));
      rec.stop();
    }), []);

  const vadLoop = useCallback(() => {
    const vol = getVolume();
    const currentPhase = phaseRef.current;

    if (currentPhase === "listening") {
      if (vol >= speechThreshold) {
        // Start recording
        const stream = streamRef.current;
        if (stream) {
          startRecorder(stream);
          speechStartRef.current = Date.now();
          setPhaseSync("user_speaking");
        }
      }
    } else if (currentPhase === "user_speaking") {
      if (vol < speechThreshold) {
        // Start silence timer if not already running
        if (!silenceTimerRef.current) {
          silenceTimerRef.current = setTimeout(async () => {
            silenceTimerRef.current = null;
            const speechDuration = speechStartRef.current ? Date.now() - speechStartRef.current : 0;
            speechStartRef.current = null;
            if (speechDuration < minSpeechMs) {
              // Too short — noise burst, go back to listening
              await stopRecorder();
              setPhaseSync("listening");
            } else {
              // Real speech — finalise and send
              const blob = await stopRecorder();
              setPhaseSync("processing");
              onSpeechEndRef.current?.(blob);
            }
          }, silenceDuration);
        }
      } else {
        // Still speaking — cancel any pending silence timer
        if (silenceTimerRef.current) {
          clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = null;
        }
      }
    } else if (currentPhase === "ai_speaking") {
      // Check for interruption
      if (vol >= interruptThreshold) {
        onInterruptRef.current?.();
      }
    }

    rafRef.current = requestAnimationFrame(vadLoop);
  }, [getVolume, speechThreshold, silenceDuration, minSpeechMs, interruptThreshold, startRecorder, stopRecorder]);

  const startListening = useCallback(async (
    onSpeechEnd: (blob: Blob) => void,
    onInterrupt: () => void
  ) => {
    onSpeechEndRef.current = onSpeechEnd;
    onInterruptRef.current = onInterrupt;

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    streamRef.current = stream;

    const ctx = new AudioContext();
    audioCtxRef.current = ctx;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyserRef.current = analyser;

    const source = ctx.createMediaStreamSource(stream);
    source.connect(analyser);

    setPhaseSync("listening");
    rafRef.current = requestAnimationFrame(vadLoop);
  }, [vadLoop]);

  const stopListening = useCallback(async () => {
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
    recorderRef.current?.stop();
    recorderRef.current = null;
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close();
    audioCtxRef.current = null;
    analyserRef.current = null;
    setPhaseSync("idle");
  }, []);

  const setPhaseExternal = useCallback((p: VoicePhase) => setPhaseSync(p), []);

  useEffect(() => () => { stopListening(); }, [stopListening]);

  return { phase, setPhase: setPhaseExternal, startListening, stopListening };
}

// ────────────────────────────────────────────────────────────────────────────
// Animated orb for voice conversation UI
// ────────────────────────────────────────────────────────────────────────────

const ORB_KEYFRAMES = `
@keyframes breathe { 0%,100%{transform:scale(1);opacity:0.7} 50%{transform:scale(1.08);opacity:1} }
@keyframes pulse-fast { 0%,100%{transform:scale(1);opacity:0.8} 50%{transform:scale(1.18);opacity:1} }
@keyframes spin-ring { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
@keyframes ripple { 0%{transform:scale(1);opacity:0.6} 100%{transform:scale(2.2);opacity:0} }
`;

function VoiceOrb({ phase }: { phase: VoicePhase }) {
  const colors = {
    idle: "bg-slate-300",
    listening: "bg-blue-500",
    user_speaking: "bg-emerald-500",
    processing: "bg-amber-500",
    ai_speaking: "bg-violet-600",
  };

  const labels = {
    idle: "Starting...",
    listening: "Listening...",
    user_speaking: "Speaking...",
    processing: "Thinking...",
    ai_speaking: "Alex is speaking",
  };

  const glows = {
    idle: "shadow-slate-300",
    listening: "shadow-blue-400",
    user_speaking: "shadow-emerald-400",
    processing: "shadow-amber-400",
    ai_speaking: "shadow-violet-500",
  };

  return (
    <div className="flex flex-col items-center gap-6">
      <style>{ORB_KEYFRAMES}</style>
      <div className="relative flex items-center justify-center w-36 h-36">
        {/* Ripple rings for ai_speaking */}
        {phase === "ai_speaking" && (
          <>
            <div className={cn("absolute w-full h-full rounded-full bg-violet-400 opacity-0")} style={{ animation: "ripple 1.8s ease-out infinite" }} />
            <div className={cn("absolute w-full h-full rounded-full bg-violet-400 opacity-0")} style={{ animation: "ripple 1.8s ease-out 0.6s infinite" }} />
            <div className={cn("absolute w-full h-full rounded-full bg-violet-400 opacity-0")} style={{ animation: "ripple 1.8s ease-out 1.2s infinite" }} />
          </>
        )}

        {/* Processing ring */}
        {phase === "processing" && (
          <div className="absolute w-full h-full rounded-full border-4 border-amber-300 border-t-amber-600" style={{ animation: "spin-ring 1s linear infinite" }} />
        )}

        {/* Listening rings */}
        {phase === "listening" && (
          <>
            <div className="absolute w-full h-full rounded-full border-2 border-blue-300/40" style={{ animation: "ripple 3s ease-out infinite" }} />
            <div className="absolute w-full h-full rounded-full border-2 border-blue-300/30" style={{ animation: "ripple 3s ease-out 1.5s infinite" }} />
          </>
        )}

        {/* Main orb */}
        <div className={cn(
          "w-24 h-24 rounded-full shadow-2xl flex items-center justify-center text-white font-bold text-3xl",
          colors[phase],
          phase === "ai_speaking" ? "shadow-violet-500" : glows[phase]
        )} style={{
          animation: phase === "listening" ? "breathe 2.5s ease-in-out infinite" :
            phase === "user_speaking" ? "pulse-fast 0.7s ease-in-out infinite" : "none",
          boxShadow: phase !== "idle" ? `0 0 40px 10px var(--orb-glow, currentColor)` : undefined,
        }}>
          {phase === "listening" && <Mic className="h-10 w-10 opacity-90" />}
          {phase === "user_speaking" && <Mic className="h-10 w-10" />}
          {phase === "processing" && <Loader2 className="h-10 w-10 animate-spin" />}
          {phase === "ai_speaking" && <Volume2 className="h-10 w-10" />}
          {phase === "idle" && <span className="text-2xl">A</span>}
        </div>
      </div>

      <div className="text-center">
        <p className="text-lg font-semibold text-slate-700">{labels[phase]}</p>
        {phase === "listening" && <p className="text-sm text-slate-400 mt-1">Start speaking whenever you're ready</p>}
        {phase === "user_speaking" && <p className="text-sm text-emerald-600 mt-1">I'm hearing you — keep going</p>}
        {phase === "processing" && <p className="text-sm text-amber-600 mt-1">Processing your response...</p>}
        {phase === "ai_speaking" && <p className="text-sm text-violet-500 mt-1">You can interrupt at any time</p>}
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Main component
// ────────────────────────────────────────────────────────────────────────────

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
  const [activeTab, setActiveTab] = useState("interview");

  // Voice conversation state
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [lastUserTranscript, setLastUserTranscript] = useState("");
  const [currentAiText, setCurrentAiText] = useState("");
  const vadAbortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Dialogs
  const [stakeholderDialog, setStakeholderDialog] = useState(false);
  const [stakeholderForm, setStakeholderForm] = useState({ name: "", role: "", influenceLevel: "medium", interestLevel: "medium", stance: "neutral" });
  const [metricDialog, setMetricDialog] = useState(false);
  const [metricForm, setMetricForm] = useState({ metricName: "", currentValue: "", unit: "", notes: "" });

  const chatEndRef = useRef<HTMLDivElement>(null);

  const { phase, setPhase, startListening, stopListening } = useVAD({
    speechThreshold: 16,
    silenceDuration: 1400,
    minSpeechMs: 300,
    interruptThreshold: 20,
  });

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/discovery/${engId}`, token);
      setData(d);
      if (d?.session?.messages) setChatMessages(d.session.messages.map((m: any) => ({ ...m })));
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatMessages, streamedResponse]);

  // Cleanup voice session on unmount
  useEffect(() => () => { stopVoiceSession(); }, []);

  const session = data?.session;
  const context = data?.clientContext;
  const stakeholders = data?.stakeholders ?? [];
  const metrics = data?.baselineMetrics ?? [];
  const covered = detectCoveredTopics(chatMessages);
  const progressPct = Math.round((covered.size / TOPICS.length) * 100);

  // ── Voice turn handler ────────────────────────────────────────────────────

  const handleVoiceTurn = useCallback(async (audioBlob: Blob) => {
    if (!session) return;
    const abortCtrl = new AbortController();
    vadAbortRef.current = abortCtrl;
    setCurrentAiText("");

    try {
      const res = await fetch(apiUrl(`/discovery/${engId}/voice-turn?sessionId=${session.id}`), {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}`, "Content-Type": audioBlob.type || "audio/webm" },
        body: audioBlob,
        signal: abortCtrl.signal,
      });

      if (!res.ok || !res.body) { setPhase("listening"); return; }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let fullText = "";
      let userMsg = "";

      while (true) {
        const { done, value } = await reader.read();
        if (abortCtrl.signal.aborted) break;
        if (done) break;

        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const evt = JSON.parse(line.slice(6));

            if (evt.type === "user_transcript") {
              userMsg = evt.text;
              setLastUserTranscript(evt.text);
              setChatMessages(prev => [...prev, { role: "user", content: evt.text, ts: Date.now() }]);
            }

            if (evt.type === "response_chunk") {
              fullText += evt.text;
              setCurrentAiText(fullText);
            }

            if (evt.type === "audio") {
              // Finalise AI text in chat
              if (fullText) {
                setChatMessages(prev => [...prev, { role: "assistant", content: fullText, ts: Date.now() }]);
                setCurrentAiText("");
              }

              if (!abortCtrl.signal.aborted) {
                // Play the audio
                setPhase("ai_speaking");
                const binaryStr = atob(evt.data);
                const bytes = new Uint8Array(binaryStr.length);
                for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
                const blob = new Blob([bytes], { type: "audio/mpeg" });
                const url = URL.createObjectURL(blob);
                const audio = new Audio(url);
                audioRef.current = audio;

                await new Promise<void>(resolve => {
                  audio.onended = () => { URL.revokeObjectURL(url); resolve(); };
                  audio.onerror = () => { URL.revokeObjectURL(url); resolve(); };
                  audio.play().catch(() => resolve());
                });

                // After audio finishes (not interrupted), go back to listening
                if (!abortCtrl.signal.aborted) setPhase("listening");
              }
            }

            if (evt.done) {
              // If no audio was sent, just finalise
              if (fullText && !abortCtrl.signal.aborted) {
                setChatMessages(prev => {
                  // Avoid duplicate if already added when audio arrived
                  const last = prev[prev.length - 1];
                  if (last?.role === "assistant" && last.content === fullText) return prev;
                  return [...prev, { role: "assistant", content: fullText, ts: Date.now() }];
                });
                setCurrentAiText("");
                if (!abortCtrl.signal.aborted) setPhase("listening");
              }
            }
          } catch { }
        }
      }

      await reader.cancel().catch(() => {});
    } catch (err: any) {
      if (err.name !== "AbortError") {
        toast({ title: "Voice turn failed", description: err.message, variant: "destructive" });
        setPhase("listening");
      }
    }
  }, [session, engId, token, setPhase, toast]);

  // ── Interrupt handler ─────────────────────────────────────────────────────

  const handleInterrupt = useCallback(() => {
    // Stop audio immediately
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    // Abort any pending voice-turn request
    vadAbortRef.current?.abort();
    // Go to speaking state — VAD will handle recording
    setPhase("user_speaking");
  }, [setPhase]);

  // ── Start / stop voice session ─────────────────────────────────────────────

  const startVoiceSession = async () => {
    if (!session) return;
    try {
      await startListening(handleVoiceTurn, handleInterrupt);
      setVoiceOpen(true);
      setLastUserTranscript("");
      setCurrentAiText("");
    } catch {
      toast({ title: "Microphone access needed", description: "Please allow microphone access to use voice mode.", variant: "destructive" });
    }
  };

  const stopVoiceSession = useCallback(async () => {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    vadAbortRef.current?.abort();
    await stopListening();
    setVoiceOpen(false);
    setCurrentAiText("");
    // Reload to sync messages
    await load();
  }, [stopListening]);

  // ── Text chat ─────────────────────────────────────────────────────────────

  const sendMessage = async () => {
    if (!message.trim() || !session) return;
    const text = message.trim();
    setMessage("");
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
              if (d.done) { setChatMessages(prev => [...prev, { role: "assistant", content: full, ts: Date.now() }]); setStreamedResponse(""); }
            } catch { }
          }
        }
      }
    } catch (err: any) {
      toast({ title: "Send failed", description: err.message, variant: "destructive" });
    } finally { setSending(false); }
  };

  // ── Extract context ────────────────────────────────────────────────────────

  const extractContext = async () => {
    setExtracting(true);
    try {
      await apiFetch(`/discovery/${engId}/extract-context`, token, { method: "POST" });
      toast({ title: "Summary saved" });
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
        toast({ title: `${res.added} ${res.added === 1 ? "person" : "people"} added` });
        await load();
        setActiveTab("stakeholders");
      } else {
        toast({ title: "No new people found", description: "Name people in your conversation to add them automatically." });
      }
    } catch {
      toast({ title: "Could not extract people", variant: "destructive" });
    } finally { setExtractingStakeholders(false); }
  };

  // ── Stakeholder dialog ─────────────────────────────────────────────────────

  const addStakeholder = async () => {
    if (!stakeholderForm.name.trim()) return;
    try {
      await apiFetch(`/discovery/${engId}/stakeholders`, token, { method: "POST", body: JSON.stringify(stakeholderForm) });
      setStakeholderDialog(false);
      setStakeholderForm({ name: "", role: "", influenceLevel: "medium", interestLevel: "medium", stance: "neutral" });
      await load();
    } catch (err: any) { toast({ title: "Failed to add", description: err.message, variant: "destructive" }); }
  };

  const deleteStakeholder = async (id: number) => {
    await apiFetch(`/discovery/${engId}/stakeholders/${id}`, token, { method: "DELETE" });
    await load();
  };

  // ── Metric dialog ──────────────────────────────────────────────────────────

  const addMetric = async () => {
    if (!metricForm.metricName.trim()) return;
    try {
      await apiFetch(`/discovery/${engId}/baseline-metrics`, token, { method: "POST", body: JSON.stringify(metricForm) });
      setMetricDialog(false);
      setMetricForm({ metricName: "", currentValue: "", unit: "", notes: "" });
      await load();
    } catch (err: any) { toast({ title: "Failed to add metric", description: err.message, variant: "destructive" }); }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="discovery">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="discovery">
      {/* ── Stakeholder dialog ─────────────────────────────────────────────── */}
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
                  <SelectContent><SelectItem value="high">High</SelectItem><SelectItem value="medium">Medium</SelectItem><SelectItem value="low">Low</SelectItem></SelectContent>
                </Select>
              </div>
              <div>
                <Label>Stance</Label>
                <Select value={stakeholderForm.stance} onValueChange={v => setStakeholderForm(f => ({ ...f, stance: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="champion">Champion</SelectItem><SelectItem value="supporter">Supporter</SelectItem>
                    <SelectItem value="neutral">Neutral</SelectItem><SelectItem value="sceptic">Sceptic</SelectItem><SelectItem value="blocker">Blocker</SelectItem>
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

      {/* ── Metric dialog ──────────────────────────────────────────────────── */}
      <Dialog open={metricDialog} onOpenChange={setMetricDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Record a Metric</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>What are you measuring?</Label><Input className="mt-1" placeholder="e.g. Invoice processing time" value={metricForm.metricName} onChange={e => setMetricForm(f => ({ ...f, metricName: e.target.value }))} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Current Value</Label><Input className="mt-1" placeholder="e.g. 3" value={metricForm.currentValue} onChange={e => setMetricForm(f => ({ ...f, currentValue: e.target.value }))} /></div>
              <div><Label>Unit</Label><Input className="mt-1" placeholder="e.g. days, %, minutes" value={metricForm.unit} onChange={e => setMetricForm(f => ({ ...f, unit: e.target.value }))} /></div>
            </div>
            <div><Label>Notes (optional)</Label><Input className="mt-1" placeholder="Any context" value={metricForm.notes} onChange={e => setMetricForm(f => ({ ...f, notes: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMetricDialog(false)}>Cancel</Button>
            <Button onClick={addMetric} disabled={!metricForm.metricName.trim()}>Add Metric</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Voice conversation overlay ─────────────────────────────────────── */}
      {voiceOpen && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-slate-950/95 backdrop-blur-md p-8">
          {/* Top: session info */}
          <div className="flex items-center gap-3 text-white">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center font-bold text-sm">A</div>
            <div>
              <p className="font-semibold">Alex — Discovery Interview</p>
              <p className="text-xs text-slate-400">{chatMessages.length} messages so far</p>
            </div>
          </div>

          {/* Centre: orb */}
          <VoiceOrb phase={phase} />

          {/* Transcript area */}
          <div className="w-full max-w-xl space-y-3 text-center">
            {lastUserTranscript && (
              <div className="bg-white/10 rounded-2xl px-5 py-3 text-white/80 text-sm text-left">
                <p className="text-xs text-white/40 mb-1 uppercase tracking-widest font-semibold">You said</p>
                <p>{lastUserTranscript}</p>
              </div>
            )}
            {currentAiText && (
              <div className="bg-violet-600/20 border border-violet-500/30 rounded-2xl px-5 py-3 text-white text-sm text-left">
                <p className="text-xs text-violet-300 mb-1 uppercase tracking-widest font-semibold">Alex</p>
                <p className="leading-relaxed">{currentAiText}<span className="inline-block w-1.5 h-4 bg-violet-400 ml-1 animate-pulse rounded-sm align-middle" /></p>
              </div>
            )}
          </div>

          {/* Bottom: end button */}
          <Button
            variant="outline"
            onClick={stopVoiceSession}
            className="border-red-500/50 text-red-400 hover:bg-red-500/10 hover:text-red-300 gap-2 text-base px-8 py-4"
          >
            <PhoneOff className="h-5 w-5" />
            End Conversation
          </Button>
        </div>
      )}

      {/* ── Main page ─────────────────────────────────────────────────────── */}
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
                  covered.has(t.key) ? "bg-green-100 text-green-700 border border-green-200" : "bg-slate-100 text-slate-400 border border-slate-200"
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

          {/* ── INTERVIEW TAB ────────────────────────────────────────────── */}
          <TabsContent value="interview" className="mt-4">
            {!session ? (
              <div className="text-center py-16 bg-white border rounded-xl shadow-sm">
                <div className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center mx-auto mb-4 shadow-lg">
                  <span className="text-white font-bold text-2xl">A</span>
                </div>
                <p className="font-bold text-xl mb-2">Ready to start your discovery?</p>
                <p className="text-sm text-muted-foreground mb-8 max-w-sm mx-auto">
                  Alex, your AI Business Analyst, will guide you through a structured interview. You can speak naturally or type — usually takes 15–30 minutes.
                </p>
                <Button size="lg" onClick={async () => {
                  const s = await apiFetch<any>(`/discovery/${engId}/session/start`, token, { method: "POST" });
                  setChatMessages((s.messages ?? []).map((m: any) => ({ ...m })));
                  await load();
                }}>
                  Begin Interview
                </Button>
              </div>
            ) : (
              <div className="bg-white border rounded-xl shadow-sm overflow-hidden">
                {/* Chat header with voice button */}
                <div className="border-b px-5 py-3 flex items-center justify-between bg-slate-50">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-sm font-bold shadow-sm">A</div>
                    <div>
                      <p className="font-semibold text-slate-800 text-sm">Alex — AI Business Analyst</p>
                      <p className="text-xs text-slate-400">{sending ? "Thinking..." : "Ready"}</p>
                    </div>
                  </div>
                  <Button
                    onClick={startVoiceSession}
                    className="gap-2 bg-gradient-to-r from-blue-600 to-indigo-700 hover:from-blue-700 hover:to-indigo-800 text-white shadow-sm"
                    size="sm"
                  >
                    <Phone className="h-4 w-4" />
                    Start Voice Conversation
                  </Button>
                </div>

                {/* Messages */}
                <div className="h-[460px] overflow-y-auto px-5 py-5 space-y-5 bg-slate-50/40">
                  {chatMessages.map((msg, i) => (
                    <div key={i} className={cn("flex gap-3", msg.role === "user" ? "justify-end" : "justify-start")}>
                      {msg.role === "assistant" && (
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5 shadow-sm">A</div>
                      )}
                      <div className={cn(
                        "max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed",
                        msg.role === "user"
                          ? "bg-primary text-primary-foreground rounded-tr-sm shadow-sm"
                          : "bg-white border rounded-tl-sm shadow-sm text-slate-700"
                      )}>
                        {msg.role === "assistant" ? (
                          <div className="space-y-1">{renderMessage(msg.content)}</div>
                        ) : msg.content}
                      </div>
                      {msg.role === "user" && (
                        <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 text-xs font-bold shrink-0 mt-0.5">You</div>
                      )}
                    </div>
                  ))}

                  {/* Streaming response */}
                  {streamedResponse && (
                    <div className="flex gap-3 justify-start">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5 shadow-sm">A</div>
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

                {/* Text input */}
                <div className="border-t px-4 py-3 bg-white">
                  <div className="flex gap-2 items-end">
                    <Textarea
                      placeholder="Type your answer... (Enter to send, Shift+Enter for new line)"
                      value={message}
                      onChange={e => setMessage(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                      rows={2}
                      className="resize-none flex-1 text-sm"
                      disabled={sending}
                    />
                    <Button size="icon" onClick={sendMessage} disabled={sending || !message.trim()} className="h-10 w-10 shrink-0">
                      <Send className="h-4 w-4" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    Or use <span className="font-medium text-primary">Start Voice Conversation</span> to speak naturally with Alex
                  </p>
                </div>

                {/* Action bar */}
                {chatMessages.length > 4 && (
                  <div className="border-t px-4 py-3 bg-slate-50 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={extractContext} disabled={extracting} className="gap-1.5">
                      <RefreshCw className={cn("h-3.5 w-3.5", extracting && "animate-spin")} />
                      {extracting ? "Saving..." : "Save Summary"}
                    </Button>
                    <Button variant="outline" size="sm" onClick={extractStakeholders} disabled={extractingStakeholders} className="gap-1.5">
                      <Users className={cn("h-3.5 w-3.5", extractingStakeholders && "animate-spin")} />
                      {extractingStakeholders ? "Finding..." : "Find People"}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* ── CONTEXT SUMMARY ──────────────────────────────────────────── */}
          <TabsContent value="context" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><Brain className="h-5 w-5 text-primary" /> Discovery Summary</CardTitle>
                  <CardDescription>What we know about your organisation so far</CardDescription>
                </div>
                {session && <Button variant="outline" size="sm" onClick={extractContext} disabled={extracting}><RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />Refresh</Button>}
              </CardHeader>
              <CardContent>
                {!context ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Brain className="h-10 w-10 mx-auto mb-3 opacity-30" />
                    <p className="font-medium">No summary yet</p>
                    <p className="text-sm mb-4">Complete the interview then click "Save Summary".</p>
                    {session && <Button variant="outline" onClick={extractContext} disabled={extracting}><RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />Generate Now</Button>}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <AiDraftBanner clientFacing />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                      {[
                        ["Business Overview", context.businessDescription], ["Sector", context.sector],
                        ["Company Size", context.companySize], ["Geography", context.geography],
                        ["Target Process", context.targetProcess], ["Problem Statement", context.problemStatement],
                        ["Systems & Tools", context.systemsInUse], ["Previous Attempts", context.previousAttempts],
                        ["Constraints", context.constraints], ["Success Criteria", context.successCriteria], ["Pain Points", context.painPoints],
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

          {/* ── STAKEHOLDERS ─────────────────────────────────────────────── */}
          <TabsContent value="stakeholders" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-primary" /> Key People</CardTitle>
                  <CardDescription>Everyone involved in or affected by this process</CardDescription>
                </div>
                <div className="flex gap-2">
                  {session && chatMessages.length > 3 && (
                    <Button size="sm" variant="outline" onClick={extractStakeholders} disabled={extractingStakeholders} className="gap-1.5">
                      <Sparkles className={cn("h-3.5 w-3.5", extractingStakeholders && "animate-spin")} />Find from Interview
                    </Button>
                  )}
                  <Button size="sm" onClick={() => setStakeholderDialog(true)}><Plus className="h-4 w-4 mr-1" />Add Person</Button>
                </div>
              </CardHeader>
              <CardContent>
                {stakeholders.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground">
                    <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p className="font-medium">No people added yet</p>
                    <p className="text-sm mb-4">Mention people by name in the interview and click "Find from Interview" to add them automatically.</p>
                    <Button variant="outline" onClick={() => setStakeholderDialog(true)}><Plus className="h-4 w-4 mr-2" />Add First Person</Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {stakeholders.map((s: any) => (
                      <div key={s.id} className="flex items-center justify-between p-3 border rounded-lg bg-white hover:bg-slate-50 transition-colors">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-slate-100 border flex items-center justify-center text-slate-600 font-bold text-sm shrink-0">{s.name.charAt(0).toUpperCase()}</div>
                          <div><p className="font-medium text-slate-800">{s.name}</p><p className="text-sm text-muted-foreground">{s.role}</p></div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={cn("capitalize text-xs",
                            s.stance === "champion" ? "border-green-400 text-green-700 bg-green-50" :
                            s.stance === "blocker" ? "border-red-400 text-red-700 bg-red-50" :
                            s.stance === "sceptic" ? "border-amber-400 text-amber-700 bg-amber-50" : ""
                          )}>{s.stance}</Badge>
                          <Badge variant="outline" className="capitalize text-xs">{s.influenceLevel} influence</Badge>
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => deleteStakeholder(s.id)}><Trash2 className="h-3.5 w-3.5 text-muted-foreground" /></Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── METRICS ──────────────────────────────────────────────────── */}
          <TabsContent value="metrics" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><BarChart2 className="h-5 w-5 text-primary" /> Baseline Metrics</CardTitle>
                  <CardDescription>How the process performs today — your "before" benchmark</CardDescription>
                </div>
                <Button size="sm" onClick={() => setMetricDialog(true)}><Plus className="h-4 w-4 mr-1" />Add Metric</Button>
              </CardHeader>
              <CardContent>
                {metrics.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground">
                    <BarChart2 className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p className="font-medium">No metrics recorded yet</p>
                    <p className="text-sm mb-4">Record measurable data about the current process — time, cost, error rate, volume.</p>
                    <Button variant="outline" onClick={() => setMetricDialog(true)}><Plus className="h-4 w-4 mr-2" />Record First Metric</Button>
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
