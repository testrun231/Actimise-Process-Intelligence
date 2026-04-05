import { useState, useEffect, useRef, useCallback } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { MermaidChart } from "@/components/MermaidChart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Plus, Trash2, Pencil, AlertTriangle, Cpu, LayoutList,
  Monitor, Mic, Square, RefreshCw, Upload, GitMerge,
  ArrowRight, FileSpreadsheet, Info, CheckCircle2
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

// ── Screen/Audio Recorder Hook ────────────────────────────────────────────────

type RecordMode = "screen+audio" | "screen" | "audio";

function captureScaledScreenshot(video: HTMLVideoElement, canvas: HTMLCanvasElement): string {
  const MAX_W = 1024;
  const scale = video.videoWidth > MAX_W ? MAX_W / video.videoWidth : 1;
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.35);
}

function useRecorder() {
  const [mode, setMode] = useState<RecordMode>("screen+audio");
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [duration, setDuration] = useState(0);
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const recognitionRef = useRef<any>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const screenIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const finalTranscriptRef = useRef("");

  const startSpeech = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR(); r.continuous = true; r.interimResults = true; r.lang = "en-GB";
    recognitionRef.current = r;
    finalTranscriptRef.current = "";
    r.onresult = (e: any) => {
      let final = finalTranscriptRef.current;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) { final += e.results[i][0].transcript + " "; finalTranscriptRef.current = final; }
      }
      setTranscript(final);
    };
    r.onerror = () => {};
    try { r.start(); } catch {}
  }, []);

  const start = useCallback(async () => {
    setTranscript(""); setScreenshots([]); setDuration(0); finalTranscriptRef.current = "";
    try {
      if (mode === "screen" || mode === "screen+audio") {
        const screenStream = await (navigator.mediaDevices as any).getDisplayMedia({
          video: { frameRate: 2, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        screenStreamRef.current = screenStream;
        const video = document.createElement("video");
        video.srcObject = screenStream; video.muted = true;
        await video.play();
        videoRef.current = video;
        canvasRef.current = document.createElement("canvas");
        screenIntervalRef.current = setInterval(() => {
          if (!videoRef.current || !canvasRef.current || !videoRef.current.videoWidth) return;
          const shot = captureScaledScreenshot(videoRef.current, canvasRef.current);
          if (shot) setScreenshots(prev => [...prev, shot]);
        }, 5000);
        screenStream.getVideoTracks()[0]?.addEventListener("ended", stop);
        if (mode === "screen+audio") {
          try {
            const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
            audioStreamRef.current = mic;
          } catch {}
          startSpeech();
        }
      } else {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioStreamRef.current = mic;
        startSpeech();
      }
      setRecording(true);
      timerRef.current = setInterval(() => setDuration(d => d + 1), 1000);
    } catch (err: any) {
      if (err.name !== "NotAllowedError") throw err;
    }
  }, [mode, startSpeech]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    screenStreamRef.current?.getTracks().forEach(t => t.stop());
    audioStreamRef.current?.getTracks().forEach(t => t.stop());
    if (timerRef.current) clearInterval(timerRef.current);
    if (screenIntervalRef.current) clearInterval(screenIntervalRef.current);
    if (videoRef.current && canvasRef.current && videoRef.current.videoWidth > 0) {
      const shot = captureScaledScreenshot(videoRef.current, canvasRef.current);
      if (shot) setScreenshots(prev => [...prev, shot]);
    }
    screenStreamRef.current = null; audioStreamRef.current = null;
    setRecording(false);
  }, []);

  const reset = useCallback(() => { stop(); setTranscript(""); setScreenshots([]); setDuration(0); }, [stop]);
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  return { mode, setMode, recording, transcript, duration, fmt, screenshots, start, stop, reset };
}

// ── Step class colours ────────────────────────────────────────────────────────

const STEP_CLASS_COLORS: Record<string, string> = {
  value_add: "bg-green-100 text-green-800 border-green-200",
  non_value_add: "bg-amber-100 text-amber-800 border-amber-200",
  necessary_waste: "bg-blue-100 text-blue-800 border-blue-200",
  waste: "bg-red-100 text-red-800 border-red-200",
  manual: "bg-slate-100 text-slate-700 border-slate-200",
  automated: "bg-purple-100 text-purple-800 border-purple-200",
  decision: "bg-orange-100 text-orange-800 border-orange-200",
};

const STEP_CLASS_LABELS: Record<string, string> = {
  value_add: "Value Add", non_value_add: "Non-Value Add",
  necessary_waste: "Necessary Waste", waste: "Waste",
  manual: "Manual", automated: "Automated", decision: "Decision", review: "Review",
};

// ── Main component ────────────────────────────────────────────────────────────

export default function PortalCapturePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const recorder = useRecorder();

  const [sessions, setSessions] = useState<any[]>([]);
  const [activeSession, setActiveSession] = useState<any>(null);
  const [steps, setSteps] = useState<any[]>([]);
  const [asIsMap, setAsIsMap] = useState<{ mermaidSyntax: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [analysing, setAnalysing] = useState(false);
  const [generatingMap, setGeneratingMap] = useState(false);
  const [analysisSummary, setAnalysisSummary] = useState<any>(null);

  // Dialogs
  const [showNewSession, setShowNewSession] = useState(false);
  const [showAddStep, setShowAddStep] = useState(false);
  const [editingStep, setEditingStep] = useState<any>(null);
  const [newSessionName, setNewSessionName] = useState("");

  // CSV import state
  const [csvText, setCsvText] = useState("");
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<any>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const [stepForm, setStepForm] = useState({
    stepName: "", description: "", ownerRole: "", systemTool: "",
    stepClass: "value_add", stepType: "task",
    isBottleneck: false, isRework: false, isAutomationCandidate: false, isValueAdd: true,
    painPoints: "", inputs: "", outputs: "", handleTimeMinutes: "",
  });

  // ── Load data ──────────────────────────────────────────────────────────────

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/capture/${engId}`, token);
      setSessions(d.sessions ?? []);
      if (d.sessions?.length > 0 && !activeSession) {
        const first = d.sessions[0];
        setActiveSession(first);
        setSteps(first.steps ?? []);
      } else if (activeSession) {
        const refreshed = d.sessions?.find((s: any) => s.id === activeSession.id);
        if (refreshed) { setActiveSession(refreshed); setSteps(refreshed.steps ?? []); }
      }
    } catch { } finally { setLoading(false); }
  };

  const loadMap = async () => {
    try {
      const m = await apiFetch<any>(`/capture/${engId}/asis-map`, token);
      setAsIsMap(m);
    } catch { }
  };

  useEffect(() => { load(); loadMap(); }, [engId, token]);

  // ── Sessions ───────────────────────────────────────────────────────────────

  const createSession = async () => {
    if (!newSessionName.trim()) return;
    try {
      const s = await apiFetch<any>(`/capture/${engId}/sessions`, token, {
        method: "POST",
        body: JSON.stringify({ name: newSessionName.trim(), type: "manual" }),
      });
      setShowNewSession(false);
      setNewSessionName("");
      await load();
      setActiveSession(s);
      setSteps([]);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  // ── Steps CRUD ─────────────────────────────────────────────────────────────

  const saveStep = async () => {
    if (!stepForm.stepName.trim()) return;
    const body = {
      ...stepForm,
      handleTimeMinutes: stepForm.handleTimeMinutes ? parseInt(stepForm.handleTimeMinutes) : null,
      captureSessionId: activeSession?.id ?? null,
      layer: "asis",
      sortOrder: editingStep ? editingStep.sortOrder : steps.length,
    };
    try {
      if (editingStep) {
        await apiFetch(`/capture/${engId}/steps/${editingStep.id}`, token, { method: "PATCH", body: JSON.stringify(body) });
      } else {
        await apiFetch(`/capture/${engId}/steps`, token, { method: "POST", body: JSON.stringify(body) });
      }
      setShowAddStep(false); setEditingStep(null); resetStepForm();
      await load();
    } catch (err: any) {
      toast({ title: "Failed to save step", description: err.message, variant: "destructive" });
    }
  };

  const deleteStep = async (id: number) => {
    try {
      await apiFetch(`/capture/${engId}/steps/${id}`, token, { method: "DELETE" });
      await load();
    } catch { }
  };

  const openEditStep = (step: any) => {
    setStepForm({
      stepName: step.stepName, description: step.description ?? "", ownerRole: step.ownerRole ?? "",
      systemTool: step.systemTool ?? "", stepClass: step.stepClass ?? "value_add", stepType: step.stepType ?? "task",
      isBottleneck: step.isBottleneck, isRework: step.isRework, isAutomationCandidate: step.isAutomationCandidate,
      isValueAdd: step.isValueAdd, painPoints: step.painPoints ?? "", inputs: step.inputs ?? "",
      outputs: step.outputs ?? "", handleTimeMinutes: step.handleTimeMinutes?.toString() ?? "",
    });
    setEditingStep(step); setShowAddStep(true);
  };

  const resetStepForm = () => setStepForm({
    stepName: "", description: "", ownerRole: "", systemTool: "",
    stepClass: "value_add", stepType: "task",
    isBottleneck: false, isRework: false, isAutomationCandidate: false, isValueAdd: true,
    painPoints: "", inputs: "", outputs: "", handleTimeMinutes: "",
  });

  // ── Screen recording analysis ──────────────────────────────────────────────

  const analyseRecording = async () => {
    if (!recorder.screenshots.length && !recorder.transcript.trim()) {
      toast({ title: "Nothing to analyse", description: "Record your screen first.", variant: "destructive" });
      return;
    }
    setAnalysing(true);
    try {
      const body: any = { sessionId: activeSession?.id };
      if (recorder.screenshots.length > 0) body.screenshots = recorder.screenshots;
      if (recorder.transcript.trim()) body.transcript = recorder.transcript;

      const result = await apiFetch<any>(`/capture/${engId}/analyse-screenshots`, token, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setAnalysisSummary(result);
      toast({
        title: `${result.steps?.length ?? 0} steps extracted`,
        description: result.summary ? result.summary.slice(0, 100) : "Process steps captured from recording.",
      });
      recorder.reset();
      await load();
    } catch (err: any) {
      toast({ title: "Analysis failed", description: err.message, variant: "destructive" });
    } finally { setAnalysing(false); }
  };

  // ── CSV import ─────────────────────────────────────────────────────────────

  const handleCsvFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = e => setCsvText(String(e.target?.result ?? ""));
    reader.readAsText(file);
  };

  const importCsv = async () => {
    if (!csvText.trim()) return;
    setCsvImporting(true);
    try {
      const result = await apiFetch<any>(`/capture/${engId}/import-event-log`, token, {
        method: "POST",
        body: JSON.stringify({ csvText, sessionId: activeSession?.id }),
      });
      setCsvResult(result);
      toast({ title: `${result.steps?.length ?? 0} process steps imported`, description: result.summary });
      setCsvText("");
      await load();
    } catch (err: any) {
      toast({ title: "Import failed", description: err.message, variant: "destructive" });
    } finally { setCsvImporting(false); }
  };

  // ── AS-IS map ──────────────────────────────────────────────────────────────

  const generateAsIsMap = async () => {
    setGeneratingMap(true);
    try {
      const m = await apiFetch<any>(`/capture/${engId}/asis-map/generate`, token, { method: "POST" });
      setAsIsMap(m);
      toast({ title: "AS-IS map generated" });
    } catch (err: any) {
      toast({ title: "Map generation failed", description: err.message, variant: "destructive" });
    } finally { setGeneratingMap(false); }
  };

  // ── Computed ───────────────────────────────────────────────────────────────

  const allSteps = sessions.flatMap((s: any) => s.steps ?? []);
  const bottlenecks = allSteps.filter(s => s.isBottleneck).length;
  const automationCandidates = allSteps.filter(s => s.isAutomationCandidate).length;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="capture">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="capture">
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Phase 2: Process Capture</h1>
          <p className="text-muted-foreground mt-1">
            Document your current process — record your screen, import system data, or add steps manually. The AI extracts and organises everything for you.
          </p>
        </div>

        <Tabs defaultValue="steps">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="steps" className="gap-1.5 text-xs sm:text-sm">
              <LayoutList className="h-3.5 w-3.5" /><span className="hidden sm:inline">Steps</span><span className="sm:hidden">Steps</span>
            </TabsTrigger>
            <TabsTrigger value="record" className="gap-1.5 text-xs sm:text-sm">
              <Monitor className="h-3.5 w-3.5" /><span className="hidden sm:inline">Record</span><span className="sm:hidden">Record</span>
            </TabsTrigger>
            <TabsTrigger value="import" className="gap-1.5 text-xs sm:text-sm">
              <FileSpreadsheet className="h-3.5 w-3.5" /><span className="hidden sm:inline">Import Data</span><span className="sm:hidden">Import</span>
            </TabsTrigger>
            <TabsTrigger value="map" className="gap-1.5 text-xs sm:text-sm">
              <GitMerge className="h-3.5 w-3.5" /><span className="hidden sm:inline">AS-IS Map</span><span className="sm:hidden">Map</span>
            </TabsTrigger>
          </TabsList>

          {/* ── STEPS TAB ─────────────────────────────────────────────────── */}
          <TabsContent value="steps" className="mt-4 space-y-4">
            {/* Summary */}
            {allSteps.length > 0 && (
              <div className="flex gap-2 flex-wrap">
                <Badge variant="outline">{allSteps.length} steps total</Badge>
                {bottlenecks > 0 && <Badge variant="outline" className="text-amber-700 border-amber-200"><AlertTriangle className="h-3 w-3 mr-1" />{bottlenecks} bottlenecks</Badge>}
                {automationCandidates > 0 && <Badge variant="outline" className="text-blue-700 border-blue-200"><Cpu className="h-3 w-3 mr-1" />{automationCandidates} automation candidates</Badge>}
              </div>
            )}

            {/* Sessions + steps grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Session list */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">Process Areas</p>
                  <Button size="sm" variant="outline" onClick={() => setShowNewSession(true)}><Plus className="h-3.5 w-3.5" /></Button>
                </div>
                {sessions.length === 0 ? (
                  <Button className="w-full" size="sm" onClick={() => setShowNewSession(true)}>
                    <Plus className="h-4 w-4 mr-2" /> New Area
                  </Button>
                ) : (
                  sessions.map((s: any) => (
                    <button key={s.id} onClick={() => { setActiveSession(s); setSteps(s.steps ?? []); }}
                      className={cn("w-full text-left p-3 rounded-lg border text-sm transition-colors",
                        activeSession?.id === s.id ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"
                      )}>
                      <p className="font-medium truncate">{s.name}</p>
                      <p className={cn("text-xs mt-0.5", activeSession?.id === s.id ? "text-primary-foreground/70" : "text-muted-foreground")}>
                        {s.stepCount ?? 0} steps
                      </p>
                    </button>
                  ))
                )}
              </div>

              {/* Steps */}
              <div className="md:col-span-3 space-y-2">
                {!activeSession ? (
                  <Card><CardContent className="py-10 text-center text-muted-foreground">
                    <LayoutList className="h-8 w-8 mx-auto mb-2 opacity-40" />
                    <p>Select or create a process area</p>
                    <Button className="mt-3" onClick={() => setShowNewSession(true)}><Plus className="h-4 w-4 mr-2" />Create Area</Button>
                  </CardContent></Card>
                ) : steps.length === 0 ? (
                  <Card><CardContent className="py-10 text-center">
                    <p className="font-medium mb-1">No steps yet in "{activeSession.name}"</p>
                    <p className="text-sm text-muted-foreground mb-4">Add each step — or use Record/Import to capture automatically</p>
                    <Button onClick={() => { resetStepForm(); setShowAddStep(true); }}><Plus className="h-4 w-4 mr-2" />Add First Step</Button>
                  </CardContent></Card>
                ) : (
                  steps.map((step: any, idx: number) => (
                    <div key={step.id} className="flex gap-3 items-start p-3 border rounded-lg bg-card hover:shadow-sm">
                      <div className="shrink-0 w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground mt-0.5">{idx + 1}</div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start gap-2 flex-wrap">
                          <p className="font-medium">{step.stepName}</p>
                          <span className={cn("text-xs px-2 py-0.5 rounded-full border", STEP_CLASS_COLORS[step.stepClass] ?? "bg-gray-100 text-gray-700")}>
                            {STEP_CLASS_LABELS[step.stepClass] ?? step.stepClass}
                          </span>
                          {step.isBottleneck && <Badge variant="outline" className="text-amber-700 border-amber-200 text-xs"><AlertTriangle className="h-2.5 w-2.5 mr-1" />Bottleneck</Badge>}
                          {step.isAutomationCandidate && <Badge variant="outline" className="text-blue-700 border-blue-200 text-xs"><Cpu className="h-2.5 w-2.5 mr-1" />Automate</Badge>}
                          {step.aiGenerated && <Badge variant="secondary" className="text-xs">AI</Badge>}
                        </div>
                        {step.description && <p className="text-sm text-muted-foreground mt-1">{step.description}</p>}
                        <div className="flex gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                          {step.ownerRole && <span>Owner: {step.ownerRole}</span>}
                          {step.systemTool && <span>System: {step.systemTool}</span>}
                          {step.swimlane && step.swimlane !== step.ownerRole && <span>Lane: {step.swimlane}</span>}
                          {step.handleTimeMinutes && <span>Time: {step.handleTimeMinutes} min</span>}
                        </div>
                        {step.painPoints && <p className="text-xs text-amber-600 mt-1">⚠ {step.painPoints}</p>}
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <Button variant="ghost" size="sm" onClick={() => openEditStep(step)}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="sm" onClick={() => deleteStep(step.id)}><Trash2 className="h-3.5 w-3.5 text-muted-foreground" /></Button>
                      </div>
                    </div>
                  ))
                )}
                {activeSession && (
                  <Button variant="outline" size="sm" onClick={() => { resetStepForm(); setShowAddStep(true); }}>
                    <Plus className="h-4 w-4 mr-2" />Add Step
                  </Button>
                )}
              </div>
            </div>
          </TabsContent>

          {/* ── RECORD TAB ────────────────────────────────────────────────── */}
          <TabsContent value="record" className="mt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Monitor className="h-5 w-5" /> Screen & Audio Recording</CardTitle>
                <CardDescription>
                  Walk through your process on screen. The AI watches what you do, which systems you use, and listens to your commentary — then automatically extracts every step.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Mode selection */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: "screen+audio" as RecordMode, label: "Screen + Voice", icon: "🖥️🎙️", desc: "Best — AI sees and hears everything" },
                    { value: "screen" as RecordMode, label: "Screen Only", icon: "🖥️", desc: "AI analyses screen visuals only" },
                    { value: "audio" as RecordMode, label: "Voice Only", icon: "🎙️", desc: "Describe your process out loud" },
                  ].map(opt => (
                    <button key={opt.value} onClick={() => recorder.setMode(opt.value)} disabled={recorder.recording}
                      className={cn("p-3 rounded-lg border-2 text-left transition-all", recorder.mode === opt.value ? "border-primary bg-primary/5" : "border-muted hover:border-primary/30")}>
                      <p className="text-lg mb-1">{opt.icon}</p>
                      <p className="font-medium text-sm">{opt.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
                    </button>
                  ))}
                </div>

                {/* Process area selection */}
                {sessions.length > 0 && (
                  <div>
                    <Label className="text-sm">Assign to process area (optional)</Label>
                    <Select value={activeSession?.id?.toString() ?? "none"} onValueChange={v => {
                      if (v === "none") { setActiveSession(null); setSteps([]); }
                      else {
                        const s = sessions.find((s: any) => s.id === parseInt(v));
                        if (s) { setActiveSession(s); setSteps(s.steps ?? []); }
                      }
                    }}>
                      <SelectTrigger className="mt-1"><SelectValue placeholder="Select process area" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No area (create steps globally)</SelectItem>
                        {sessions.map((s: any) => <SelectItem key={s.id} value={s.id.toString()}>{s.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* Recording controls */}
                <div className="flex items-center gap-3">
                  {!recorder.recording ? (
                    <Button onClick={recorder.start} size="lg" className="gap-2">
                      {recorder.mode === "screen+audio" || recorder.mode === "screen" ? <Monitor className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      Start Recording
                    </Button>
                  ) : (
                    <Button onClick={recorder.stop} size="lg" variant="destructive" className="gap-2">
                      <Square className="h-4 w-4" /> Stop — {recorder.fmt(recorder.duration)}
                    </Button>
                  )}
                  {(recorder.screenshots.length > 0 || recorder.transcript) && !recorder.recording && (
                    <Button variant="outline" onClick={recorder.reset}>Reset</Button>
                  )}
                </div>

                {/* Live feedback */}
                {recorder.recording && (
                  <div className="space-y-2">
                    {(recorder.mode === "screen" || recorder.mode === "screen+audio") && (
                      <div className="flex items-center gap-2 text-sm text-green-600">
                        <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                        {recorder.screenshots.length} screenshots captured
                      </div>
                    )}
                    {recorder.transcript && (
                      <div className="p-3 bg-muted/30 rounded-lg text-sm max-h-28 overflow-y-auto">
                        <p className="text-xs font-semibold text-muted-foreground mb-1">Live transcript:</p>
                        {recorder.transcript}
                      </div>
                    )}
                  </div>
                )}

                {/* Post-recording summary */}
                {!recorder.recording && (recorder.screenshots.length > 0 || recorder.transcript) && (
                  <div className="space-y-3 p-4 bg-muted/20 rounded-lg border">
                    <div className="flex items-center gap-4 text-sm">
                      {recorder.screenshots.length > 0 && (
                        <span className="flex items-center gap-1.5"><Monitor className="h-4 w-4 text-primary" />{recorder.screenshots.length} screenshots</span>
                      )}
                      {recorder.transcript && (
                        <span className="flex items-center gap-1.5"><Mic className="h-4 w-4 text-primary" />{recorder.transcript.split(" ").length} words</span>
                      )}
                      <span className="text-muted-foreground">Duration: {recorder.fmt(recorder.duration)}</span>
                    </div>
                    {recorder.transcript && (
                      <div className="text-xs text-muted-foreground bg-background p-2 rounded border max-h-24 overflow-y-auto">
                        {recorder.transcript}
                      </div>
                    )}
                    <Button onClick={analyseRecording} disabled={analysing} className="w-full">
                      <RefreshCw className={cn("h-4 w-4 mr-2", analysing && "animate-spin")} />
                      {analysing ? "AI is extracting process steps..." : "Analyse with AI — Extract Steps"}
                    </Button>
                  </div>
                )}

                {/* Analysis result */}
                {analysisSummary && (
                  <div className="space-y-2 p-3 bg-green-50 border border-green-200 rounded-lg">
                    <AiDraftBanner />
                    <p className="text-sm font-semibold text-green-800">{analysisSummary.steps?.length ?? 0} steps extracted</p>
                    {analysisSummary.processName && <p className="text-sm font-medium">Process: {analysisSummary.processName}</p>}
                    {analysisSummary.summary && <p className="text-sm text-muted-foreground">{analysisSummary.summary}</p>}
                    {analysisSummary.systemsIdentified?.length > 0 && (
                      <div className="flex gap-1 flex-wrap">
                        <span className="text-xs text-muted-foreground">Systems detected:</span>
                        {analysisSummary.systemsIdentified.map((s: string) => (
                          <Badge key={s} variant="outline" className="text-xs">{s}</Badge>
                        ))}
                      </div>
                    )}
                    {analysisSummary.observedPainPoints && (
                      <p className="text-xs text-amber-700">⚠ Pain points: {analysisSummary.observedPainPoints}</p>
                    )}
                    <p className="text-xs text-muted-foreground">Steps have been added to the Steps tab. Review and edit them there.</p>
                  </div>
                )}

                {/* Tips */}
                <div className="p-3 bg-blue-50 border border-blue-100 rounded-lg">
                  <p className="text-xs font-semibold text-blue-800 mb-1.5">Tips for best results</p>
                  <ul className="text-xs text-blue-700 space-y-1">
                    <li>• Narrate what you're doing as you go: "Now I open SAP and search for the invoice..."</li>
                    <li>• Click slowly and deliberately on each screen — the AI captures a screenshot every 5 seconds</li>
                    <li>• Mention who normally does each step if it's not you</li>
                    <li>• Point out pain points: "This step takes ages because..."</li>
                    <li>• The AI detects the system name, platform, and URL from the screen</li>
                  </ul>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── IMPORT TAB ────────────────────────────────────────────────── */}
          <TabsContent value="import" className="mt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><FileSpreadsheet className="h-5 w-5" /> Event Log / System Data Import</CardTitle>
                <CardDescription>
                  Import a CSV event log from your business systems. This creates highly accurate process maps from real transaction data.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-3 bg-muted/30 rounded-lg border space-y-2">
                  <p className="text-sm font-semibold flex items-center gap-2"><Info className="h-4 w-4" /> What is an event log?</p>
                  <p className="text-sm text-muted-foreground">
                    An event log records every transaction in your system — each row is an event with a case ID (e.g. invoice number), activity name, timestamp, and optionally the person who did it.
                  </p>
                  <p className="text-xs text-muted-foreground font-mono bg-background px-2 py-1 rounded border">
                    CaseID, Activity, Timestamp, Resource<br />
                    INV-001, Submit Invoice, 2024-01-15 09:12, Alice<br />
                    INV-001, Approve Invoice, 2024-01-15 14:30, Bob Manager
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Compatible with exports from: SAP, Salesforce, ServiceNow, Celonis, Microsoft Dynamics, Excel, and any system that logs activities.
                  </p>
                </div>

                {/* File upload */}
                <div
                  className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
                  onClick={() => csvInputRef.current?.click()}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleCsvFile(f); }}
                >
                  <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground opacity-50" />
                  <p className="text-sm font-medium">Drop CSV file here or click to browse</p>
                  <p className="text-xs text-muted-foreground mt-1">Supports .csv files up to ~50,000 rows</p>
                  <input ref={csvInputRef} type="file" accept=".csv,.txt" className="hidden"
                    onChange={e => { const f = e.target.files?.[0]; if (f) handleCsvFile(f); }} />
                </div>

                {/* Or paste */}
                <div>
                  <Label className="text-sm">Or paste CSV data directly</Label>
                  <Textarea
                    placeholder="Paste your CSV data here..."
                    value={csvText}
                    onChange={e => setCsvText(e.target.value)}
                    rows={6}
                    className="mt-1 font-mono text-xs resize-y"
                  />
                </div>

                {csvText && (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">
                      {csvText.split("\n").length} rows detected · {csvText.length.toLocaleString()} characters
                      {csvText.length > 15000 && " (will be sampled — first 15,000 characters used for analysis)"}
                    </p>
                    <Button onClick={importCsv} disabled={csvImporting} className="w-full">
                      <RefreshCw className={cn("h-4 w-4 mr-2", csvImporting && "animate-spin")} />
                      {csvImporting ? "AI is analysing your event log..." : "Import & Analyse with AI"}
                    </Button>
                  </div>
                )}

                {/* Import result */}
                {csvResult && (
                  <div className="space-y-3 p-4 bg-green-50 border border-green-200 rounded-lg">
                    <AiDraftBanner />
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-green-600" />
                      <p className="font-semibold text-green-800">{csvResult.steps?.length ?? 0} process steps extracted</p>
                    </div>
                    {csvResult.processName && <p className="text-sm font-medium">Process: {csvResult.processName}</p>}
                    {csvResult.stats && (
                      <div className="grid grid-cols-3 gap-2 text-center">
                        {csvResult.stats.totalCases && <div className="p-2 bg-white rounded border"><p className="text-lg font-bold">{csvResult.stats.totalCases.toLocaleString()}</p><p className="text-xs text-muted-foreground">Cases</p></div>}
                        {csvResult.stats.totalEvents && <div className="p-2 bg-white rounded border"><p className="text-lg font-bold">{csvResult.stats.totalEvents.toLocaleString()}</p><p className="text-xs text-muted-foreground">Events</p></div>}
                        {csvResult.stats.uniqueActivities && <div className="p-2 bg-white rounded border"><p className="text-lg font-bold">{csvResult.stats.uniqueActivities}</p><p className="text-xs text-muted-foreground">Activities</p></div>}
                      </div>
                    )}
                    {csvResult.columnsDetected && (
                      <div className="text-xs text-muted-foreground">
                        Columns mapped: {Object.entries(csvResult.columnsDetected).filter(([, v]) => v).map(([k, v]) => `${k}="${v}"`).join(" · ")}
                      </div>
                    )}
                    {csvResult.summary && <p className="text-sm text-muted-foreground">{csvResult.summary}</p>}
                    {csvResult.keyInsights && <p className="text-sm">{csvResult.keyInsights}</p>}
                    {csvResult.warnings && <p className="text-xs text-amber-600">⚠ {csvResult.warnings}</p>}
                    <p className="text-xs text-muted-foreground">Steps are now in the Steps tab. Edit or refine them as needed.</p>
                    <Button variant="outline" size="sm" onClick={() => setCsvResult(null)}>Import Another File</Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── MAP TAB ───────────────────────────────────────────────────── */}
          <TabsContent value="map" className="mt-4 space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><GitMerge className="h-5 w-5" /> AS-IS Process Map</CardTitle>
                  <CardDescription>
                    AI-generated swimlane flowchart of your current process — standard BPMN notation with roles, decisions, and flow
                  </CardDescription>
                </div>
                <Button onClick={generateAsIsMap} disabled={generatingMap || allSteps.length === 0} variant={asIsMap ? "outline" : "default"}>
                  <RefreshCw className={cn("h-4 w-4 mr-2", generatingMap && "animate-spin")} />
                  {generatingMap ? "Generating..." : asIsMap ? "Regenerate" : "Generate Map"}
                </Button>
              </CardHeader>
              <CardContent>
                {allSteps.length === 0 ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <GitMerge className="h-10 w-10 mx-auto mb-3 opacity-30" />
                    <p className="font-medium">No steps captured yet</p>
                    <p className="text-sm">Add process steps first (via Steps, Record, or Import), then generate your map</p>
                  </div>
                ) : !asIsMap ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <GitMerge className="h-10 w-10 mx-auto mb-3 opacity-30" />
                    <p className="font-medium">{allSteps.length} steps captured — ready to map</p>
                    <p className="text-sm mb-4">Generate your AS-IS process map to see the full picture</p>
                    <Button onClick={generateAsIsMap} disabled={generatingMap}>
                      {generatingMap ? "Generating..." : "Generate AS-IS Map"}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <AiDraftBanner />
                    <p className="text-xs text-muted-foreground">
                      BPMN swimlane flowchart — shapes: rectangles = tasks, diamonds = decisions, rounded = start/end.
                      Regenerate after adding more steps.
                    </p>
                    <div className="border rounded-lg p-4 overflow-auto bg-white min-h-64">
                      <MermaidChart syntax={asIsMap.mermaidSyntax} />
                    </div>
                    <details className="text-xs">
                      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">View diagram source</summary>
                      <pre className="mt-2 p-3 bg-muted rounded text-xs overflow-auto whitespace-pre-wrap">{asIsMap.mermaidSyntax}</pre>
                    </details>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* New Session Dialog */}
        <Dialog open={showNewSession} onOpenChange={setShowNewSession}>
          <DialogContent>
            <DialogHeader><DialogTitle>New Process Area</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <Label>Name this process area</Label>
              <Input placeholder="e.g. Invoice Approval, Customer Onboarding, Month-End Close"
                value={newSessionName} onChange={e => setNewSessionName(e.target.value)}
                onKeyDown={e => e.key === "Enter" && createSession()} autoFocus />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowNewSession(false)}>Cancel</Button>
              <Button onClick={createSession} disabled={!newSessionName.trim()}>Create</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add/Edit Step Dialog */}
        <Dialog open={showAddStep} onOpenChange={o => { setShowAddStep(o); if (!o) { setEditingStep(null); resetStepForm(); } }}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>{editingStep ? "Edit Step" : "Add Process Step"}</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>Step Name *</Label>
                <Input placeholder="e.g. Manager approves invoice" value={stepForm.stepName} onChange={e => setStepForm(f => ({ ...f, stepName: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>Description</Label>
                <Textarea placeholder="What happens? Who does it? What triggers it?" value={stepForm.description} onChange={e => setStepForm(f => ({ ...f, description: e.target.value }))} rows={3} className="mt-1 resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Who performs this?</Label>
                  <Input placeholder="e.g. Finance Manager" value={stepForm.ownerRole} onChange={e => setStepForm(f => ({ ...f, ownerRole: e.target.value }))} className="mt-1" />
                </div>
                <div>
                  <Label>System / Tool used</Label>
                  <Input placeholder="e.g. SAP, Email, Excel" value={stepForm.systemTool} onChange={e => setStepForm(f => ({ ...f, systemTool: e.target.value }))} className="mt-1" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Step Classification</Label>
                  <Select value={stepForm.stepClass} onValueChange={v => setStepForm(f => ({ ...f, stepClass: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="value_add">Value Add</SelectItem>
                      <SelectItem value="non_value_add">Non-Value Add</SelectItem>
                      <SelectItem value="necessary_waste">Necessary Waste</SelectItem>
                      <SelectItem value="waste">Waste</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Step Type</Label>
                  <Select value={stepForm.stepType} onValueChange={v => setStepForm(f => ({ ...f, stepType: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="task">Task</SelectItem>
                      <SelectItem value="decision">Decision</SelectItem>
                      <SelectItem value="subprocess">Sub-process</SelectItem>
                      <SelectItem value="start">Start Event</SelectItem>
                      <SelectItem value="end">End Event</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Time to complete (minutes)</Label>
                  <Input type="number" placeholder="e.g. 15" value={stepForm.handleTimeMinutes} onChange={e => setStepForm(f => ({ ...f, handleTimeMinutes: e.target.value }))} className="mt-1" />
                </div>
                <div>
                  <Label>Department / Lane</Label>
                  <Input placeholder="e.g. Finance, Operations" value={(stepForm as any).swimlane ?? ""} onChange={e => setStepForm(f => ({ ...f, swimlane: e.target.value } as any))} className="mt-1" />
                </div>
              </div>
              <div>
                <Label>Pain Points / Issues</Label>
                <Textarea placeholder="What goes wrong here? What causes delays or errors?" value={stepForm.painPoints} onChange={e => setStepForm(f => ({ ...f, painPoints: e.target.value }))} rows={2} className="mt-1 resize-none" />
              </div>
              <div className="space-y-3 pt-2 border-t">
                <p className="text-sm font-medium">Flags</p>
                {[
                  { key: "isBottleneck", label: "This step is a bottleneck", icon: AlertTriangle },
                  { key: "isRework", label: "This step involves rework or corrections", icon: ArrowRight },
                  { key: "isAutomationCandidate", label: "This step could be automated", icon: Cpu },
                ].map(({ key, label, icon: Icon }) => (
                  <div key={key} className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm"><Icon className="h-4 w-4 text-muted-foreground" />{label}</div>
                    <Switch checked={(stepForm as any)[key]} onCheckedChange={v => setStepForm(f => ({ ...f, [key]: v }))} />
                  </div>
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowAddStep(false); setEditingStep(null); resetStepForm(); }}>Cancel</Button>
              <Button onClick={saveStep} disabled={!stepForm.stepName.trim()}>{editingStep ? "Save Changes" : "Add Step"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PortalEngagementLayout>
  );
}
