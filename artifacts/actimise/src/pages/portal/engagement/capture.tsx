import { useState, useEffect, useRef, useCallback } from "react";
import readXlsxFile from "read-excel-file";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { PhaseGuide } from "@/components/PhaseGuide";
import { EventLogExportGuide } from "@/components/EventLogExportGuide";
import { SmartNextStep } from "@/components/SmartNextStep";
import { ProcessMapDiagram } from "@/components/ProcessMapDiagram";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, apiUrl } from "@/lib/api";
import {
  Plus, Trash2, Pencil, AlertTriangle, Cpu, LayoutList,
  Monitor, Mic, Square, RefreshCw, Upload, GitMerge,
  ArrowRight, FileSpreadsheet, Info, CheckCircle2, Sparkles,
  ChevronUp, ChevronDown, Link2, X, Loader2, User, Server, FileText,
  GripVertical, ListFilter, Check, Database, Hash, BarChart3,
  Layers, Activity, Zap, ShieldAlert, Tag
} from "lucide-react";
import { cn } from "@/lib/utils";

interface ImportQueueItem {
  id: string;
  fileName: string;
  sourceSystem: string;
  rawText: string;
  rowCount: number;
  format: string;
  status: "pending" | "processing" | "done" | "error";
  result?: any;
  error?: string;
  validationOutcome?: {
    blockingIssues: Array<{ code: string; field: string; message: string; suggestion?: string }>;
    warnings: Array<{ code: string; field: string; message: string; suggestion?: string }>;
    summary: string;
  } | null;
}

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
  const [blob, setBlob] = useState<Blob | null>(null);
  const recognitionRef = useRef<any>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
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
    setTranscript(""); setScreenshots([]); setDuration(0); setBlob(null); finalTranscriptRef.current = "";
    mediaChunksRef.current = [];
    try {
      let recStream: MediaStream | null = null;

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
        recStream = new MediaStream([
          ...screenStream.getVideoTracks(),
          ...(audioStreamRef.current?.getAudioTracks() ?? []),
        ]);
      } else {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioStreamRef.current = mic;
        startSpeech();
        recStream = mic;
      }

      // Start MediaRecorder to capture the actual file
      try {
        const isAudio = mode === "audio";
        const mimeType = isAudio
          ? (MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/ogg")
          : (MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm");
        const mr = new MediaRecorder(recStream!, { mimeType });
        mr.ondataavailable = (e) => { if (e.data.size > 0) mediaChunksRef.current.push(e.data); };
        mr.onstop = () => {
          const finalMime = isAudio ? "audio/webm" : "video/webm";
          setBlob(new Blob(mediaChunksRef.current, { type: finalMime }));
        };
        mr.start(1000);
        mediaRecorderRef.current = mr;
      } catch { /* MediaRecorder not supported — screenshots + transcript still work */ }

      setRecording(true);
      timerRef.current = setInterval(() => setDuration(d => d + 1), 1000);
    } catch (err: any) {
      if (err.name !== "NotAllowedError") throw err;
    }
  }, [mode, startSpeech]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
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

  const reset = useCallback(() => { stop(); setTranscript(""); setScreenshots([]); setDuration(0); setBlob(null); }, [stop]);
  const clearBlob = useCallback(() => setBlob(null), []);
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  return { mode, setMode, recording, transcript, duration, fmt, screenshots, start, stop, reset, blob, clearBlob };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const STEP_CLASS_COLORS: Record<string, string> = {
  value_add: "bg-green-100 text-green-800 dark:text-green-300 border-green-200 dark:border-green-500/30",
  non_value_add: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  necessary_waste: "bg-blue-100 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-500/30",
  waste: "bg-red-100 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30",
  manual: "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
  automated: "bg-purple-100 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-500/30",
  decision: "bg-orange-100 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-500/30",
};

const STEP_CLASS_LABELS: Record<string, string> = {
  value_add: "Value Add", non_value_add: "Non-Value Add",
  necessary_waste: "Necessary Waste", waste: "Waste",
  manual: "Manual", automated: "Automated", decision: "Decision", review: "Review",
};

const GRAY_PILL = "text-xs px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-muted/30 text-slate-600 shrink-0";

const OT_LABEL: Record<string, string> = {
  issue_signal:       "Issue",
  change_observation: "Change",
  stakeholder_note:   "Stakeholder",
  process_label:      "Label",
  evidence_fragment:  "Fragment",
  unknown:            "Unknown",
};

function StepCard({
  step, idx, onEdit, onDelete, linkedStepName,
  isDragging, isDragOver, onDragStart, onHoverDuringDrag, onDrop, onDragEnd
}: {
  step: any; idx: number;
  onEdit: () => void; onDelete: () => void;
  linkedStepName?: string;
  isDragging: boolean;
  isDragOver: boolean;
  onDragStart: () => void;
  onHoverDuringDrag: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
}) {
  return (
    <div>
      {/* Drop insert indicator — animated line appears above the drop target */}
      <div className={cn(
        "rounded-full transition-all duration-150",
        isDragOver && !isDragging ? "h-0.5 bg-primary my-1 mx-2" : "h-0 my-0 mx-2",
      )} />

      <div
        draggable
        onDragStart={onDragStart}
        onDragOver={e => { e.preventDefault(); onHoverDuringDrag(); }}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
        className={cn(
          "flex gap-2 items-start p-3 border rounded-lg bg-card transition-all",
          isDragging ? "opacity-40 border-dashed border-primary/40 scale-[0.99]" : "hover:shadow-sm hover:border-border/80",
        )}
      >
        {/* Drag handle */}
        <div className="shrink-0 mt-0.5 cursor-grab active:cursor-grabbing text-muted-foreground/30 hover:text-muted-foreground/60 transition-colors touch-none">
          <GripVertical className="h-4 w-4" />
        </div>

        {/* Step number */}
        <div className="shrink-0 w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary mt-0.5">
          {idx + 1}
        </div>

        <div className="flex-1 min-w-0">
          {/* Name + badges row */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="font-semibold text-sm leading-snug">{step.stepName.charAt(0).toUpperCase() + step.stepName.slice(1)}</p>

            {step.stepClass && (
              <span className={GRAY_PILL}>{STEP_CLASS_LABELS[step.stepClass] ?? step.stepClass}</span>
            )}

            {step.isBottleneck && (
              <span className="text-xs px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 inline-flex items-center gap-1 shrink-0">
                <AlertTriangle className="h-2.5 w-2.5" />Bottleneck
              </span>
            )}

            {step.isAutomationCandidate && (
              <span className="text-xs px-2 py-0.5 rounded-full border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 inline-flex items-center gap-1 shrink-0">
                <Cpu className="h-2.5 w-2.5" />Can Automate
              </span>
            )}

            {step.aiGenerated && (
              <span className={GRAY_PILL}>Actimise</span>
            )}

            {step.objectType && step.objectType !== "process_step" && OT_LABEL[step.objectType] && (
              <span title={step.classificationReason ?? undefined} className={GRAY_PILL}>
                {OT_LABEL[step.objectType]}
              </span>
            )}
          </div>

          {/* Description */}
          {step.description && (
            <p className="text-sm text-muted-foreground mt-0.5 leading-snug">{step.description}</p>
          )}

          {/* Metadata line */}
          {(step.ownerRole || step.systemTool || step.swimlane || step.handleTimeMinutes || linkedStepName) && (
            <div className="flex gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
              {step.ownerRole && <span>👤 {step.ownerRole}</span>}
              {step.systemTool && <span>🖥 {step.systemTool}</span>}
              {step.swimlane && step.swimlane !== step.ownerRole && <span>🏊 {step.swimlane}</span>}
              {step.handleTimeMinutes && <span>⏱ {step.handleTimeMinutes} min</span>}
              {linkedStepName && (
                <span className="text-blue-600 font-medium flex items-center gap-1">
                  <Link2 className="h-3 w-3" />Links to: {linkedStepName}
                </span>
              )}
            </div>
          )}

          {/* Pain points */}
          {step.painPoints && (
            <p className="text-xs text-amber-600 mt-0.5">⚠ {step.painPoints}</p>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex gap-0.5 shrink-0">
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={onDelete}>
            <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function PortalCapturePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const recorder = useRecorder();
  const fileUploadRef = useRef<HTMLInputElement>(null);

  // Core data — sessions are just labels; steps is the authoritative flat list
  const [sessions, setSessions] = useState<any[]>([]);
  const [allSteps, setAllSteps] = useState<any[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [analysing, setAnalysing] = useState(false);
  const [analysisSummary, setAnalysisSummary] = useState<any>(null);
  const [processContext, setProcessContext] = useState("");

  // Dialogs
  const [showNewSession, setShowNewSession] = useState(false);
  const [showAddStep, setShowAddStep] = useState(false);
  const [editingStep, setEditingStep] = useState<any>(null);
  const [newSessionName, setNewSessionName] = useState("");

  // Event log import
  const [importQueue, setImportQueue] = useState<ImportQueueItem[]>([]);
  const [csvImporting, setCsvImporting] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);

  // Object-type view tab
  const [objectViewTab, setObjectViewTab] = useState<"process_step" | "exception" | "issue_signal" | "all">("process_step");

  // Batch import preview / confirmation
  interface BatchFilePreview {
    previewId: string;
    fileName: string;
    summary: string;
    newItems: Array<{ stepName: string; objectType: string }>;
    matches: Array<{ existingId: number; existingName: string; incomingName: string; matchMethod: string; confidence: number }>;
    pipeline: Record<string, number>;
  }
  const [batchPreview, setBatchPreview] = useState<{ files: BatchFilePreview[] } | null>(null);
  const [excludedNewSteps, setExcludedNewSteps] = useState<Set<string>>(new Set());
  const [disputedMatchIds, setDisputedMatchIds] = useState<Set<string>>(new Set());
  const [applyingImport, setApplyingImport] = useState(false);

  // Recordings
  const [recordings, setRecordings] = useState<any[]>([]);
  const [uploadingRecording, setUploadingRecording] = useState(false);
  const [savingRecording, setSavingRecording] = useState(false);
  const [playingRecordingId, setPlayingRecordingId] = useState<number | null>(null);

  // AS-IS breakdown toggle
  const [showAsIsBreakdown, setShowAsIsBreakdown] = useState(true);

  // AS-IS map client visibility (controlled by consultant)
  const [asIsMapClientVisible, setAsIsMapClientVisible] = useState<boolean | null>(null);

  // Client notes per step
  const [clientNoteTexts, setClientNoteTexts] = useState<Record<number, string>>({});
  const [editingNoteStepId, setEditingNoteStepId] = useState<number | null>(null);
  const [savingNoteStepId, setSavingNoteStepId] = useState<number | null>(null);

  // Drag-to-reorder
  const [draggedStepId, setDraggedStepId] = useState<number | null>(null);
  const [dragOverStepId, setDragOverStepId] = useState<number | null>(null);

  // Custom process area view
  const [customSelectedIds, setCustomSelectedIds] = useState<Set<number>>(new Set());
  const [showCustomPicker, setShowCustomPicker] = useState(false);

  const [stepForm, setStepForm] = useState({
    stepName: "", description: "", ownerRole: "", systemTool: "", swimlane: "",
    stepClass: "manual", stepType: "task",
    isBottleneck: false, isRework: false, isAutomationCandidate: false, isValueAdd: true,
    painPoints: "", inputs: "", outputs: "", handleTimeMinutes: "",
    linkedStepId: "" as string, // cross-area link
  });

  // ── Load ───────────────────────────────────────────────────────────────────

  const load = async () => {
    try {
      const [d, vis] = await Promise.all([
        apiFetch<{ sessions: any[]; steps: any[] }>(`/capture/${engId}`, token),
        apiFetch<{ clientVisible: boolean }>(`/capture/${engId}/asis-map/visibility`, token).catch(() => ({ clientVisible: false })),
      ]);
      setSessions(d.sessions ?? []);
      const asisSteps = (d.steps ?? []).filter((s: any) => s.layer === "asis");
      setAllSteps(asisSteps);
      // Pre-populate client note texts from loaded steps
      const noteMap: Record<number, string> = {};
      for (const s of asisSteps) { if (s.clientNotes) noteMap[s.id] = s.clientNotes; }
      setClientNoteTexts(noteMap);
      setAsIsMapClientVisible(vis.clientVisible);
    } catch { } finally { setLoading(false); }
  };

  const refreshVisibility = useCallback(async () => {
    try {
      const vis = await apiFetch<{ clientVisible: boolean }>(`/capture/${engId}/asis-map/visibility`, token);
      setAsIsMapClientVisible(vis.clientVisible);
    } catch { }
  }, [engId, token]);

  const saveClientNote = async (stepId: number) => {
    if (!token || !engId) return;
    setSavingNoteStepId(stepId);
    try {
      const noteText = clientNoteTexts[stepId] ?? "";
      await apiFetch(`/capture/${engId}/steps/${stepId}`, token, {
        method: "PATCH",
        body: JSON.stringify({ clientNotes: noteText || null }),
      });
      setAllSteps(prev => prev.map(s => s.id === stepId ? { ...s, clientNotes: noteText || null } : s));
      setEditingNoteStepId(null);
      toast({ title: "Note saved", description: "Your note has been saved and shared with your consultant." });
    } catch {
      toast({ title: "Failed to save note", variant: "destructive" });
    } finally {
      setSavingNoteStepId(null);
    }
  };

  useEffect(() => { load(); }, [engId, token]);

  // Re-check visibility whenever the browser tab comes back into focus, and
  // poll every 30 s so the client sees a release without needing a full refresh.
  useEffect(() => {
    const onFocus = () => refreshVisibility();
    const onVisChange = () => { if (document.visibilityState === "visible") refreshVisibility(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisChange);
    const interval = setInterval(refreshVisibility, 30_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisChange);
      clearInterval(interval);
    };
  }, [refreshVisibility]);

  // ── Recordings ─────────────────────────────────────────────────────────────

  const loadRecordings = async () => {
    try {
      const rows = await apiFetch<any[]>(`/recordings/${engId}`, token);
      setRecordings(rows ?? []);
    } catch { }
  };

  useEffect(() => { loadRecordings(); }, [engId, token]);

  const uploadRecordingBlob = async (blobToSave: Blob, durationSeconds: number) => {
    setSavingRecording(true);
    const ext = recorder.mode === "audio" ? "webm" : "webm";
    const name = `recording-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.${ext}`;
    try {
      const { uploadURL } = await apiFetch<any>(`/recordings/${engId}/request-url`, token, {
        method: "POST",
        body: JSON.stringify({
          name,
          size: blobToSave.size,
          contentType: blobToSave.type || "video/webm",
          recordingType: recorder.mode,
          durationSeconds: Math.round(durationSeconds),
          label: name,
        }),
      });
      await fetch(uploadURL, {
        method: "PUT",
        body: blobToSave,
        headers: { "Content-Type": blobToSave.type || "video/webm" },
      });
      toast({ title: "Recording saved", description: "Your recording is now attached to this engagement." });
      recorder.clearBlob();
      await loadRecordings();
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setSavingRecording(false);
    }
  };

  const uploadFileRecording = async (file: File) => {
    // Client-side security check
    const ALLOWED_MIME = new Set([
      "video/webm", "video/mp4", "video/ogg", "video/quicktime", "video/x-msvideo",
      "audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav",
      "audio/aac", "audio/flac",
    ]);
    const ALLOWED_EXT = new Set(["webm","mp4","ogv","mov","avi","ogg","mp3","wav","aac","flac","m4a"]);
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!ALLOWED_MIME.has(file.type) || !ALLOWED_EXT.has(ext)) {
      toast({ title: "File type not accepted", description: "Only video and audio files are allowed (MP4, WebM, MP3, WAV, etc.)", variant: "destructive" });
      return;
    }
    const MAX_SIZE = 2 * 1024 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      toast({ title: "File too large", description: "Maximum file size is 2 GB.", variant: "destructive" });
      return;
    }
    setUploadingRecording(true);
    try {
      const { uploadURL } = await apiFetch<any>(`/recordings/${engId}/request-url`, token, {
        method: "POST",
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          contentType: file.type,
          recordingType: "upload",
          label: file.name,
        }),
      });
      await fetch(uploadURL, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type },
      });
      toast({ title: "File uploaded", description: `${file.name} attached to this engagement.` });
      await loadRecordings();
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploadingRecording(false);
    }
  };

  const deleteRecording = async (id: number) => {
    try {
      await apiFetch(`/recordings/${engId}/${id}`, token, { method: "DELETE" });
      setPlayingRecordingId(prev => prev === id ? null : prev);
      await loadRecordings();
    } catch { }
  };

  // ── Derived: steps to show ─────────────────────────────────────────────────

  const displayedSteps = activeSessionId === null
    ? allSteps  // "All Steps" view
    : allSteps.filter(s => s.captureSessionId === activeSessionId);

  // Object-type breakdowns for tabs
  const processStepItems = displayedSteps.filter((s: any) => !s.objectType || s.objectType === "process_step");
  const exceptionItems   = displayedSteps.filter((s: any) => s.pathType === "exception" || s.pathType === "rework" || s.isRework);
  const issueItems       = displayedSteps.filter((s: any) => s.objectType === "issue_signal");

  const viewedSteps: any[] = (() => {
    switch (objectViewTab) {
      case "process_step": return processStepItems;
      case "exception":    return exceptionItems;
      case "issue_signal": return issueItems;
      case "all":          return displayedSteps;
      default:             return processStepItems;
    }
  })();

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
      setActiveSessionId(s.id);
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
      linkedStepId: stepForm.linkedStepId ? parseInt(stepForm.linkedStepId) : null,
      captureSessionId: activeSessionId ?? null,
      layer: "asis",
      sortOrder: editingStep ? editingStep.sortOrder : allSteps.length,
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

  const moveStep = async (stepId: number, direction: "up" | "down") => {
    const showing = activeSessionId === null ? allSteps
      : activeSessionId === -1 ? allSteps.filter(s => !s.captureSessionId)
      : allSteps.filter(s => s.captureSessionId === activeSessionId);

    const idx = showing.findIndex(s => s.id === stepId);
    if (idx === -1) return;
    const newIdx = direction === "up" ? idx - 1 : idx + 1;
    if (newIdx < 0 || newIdx >= showing.length) return;

    const reordered = [...showing];
    [reordered[idx], reordered[newIdx]] = [reordered[newIdx], reordered[idx]];

    // Optimistic update
    const newAll = allSteps.map(s => {
      const pos = reordered.findIndex(r => r.id === s.id);
      return pos !== -1 ? { ...s, sortOrder: pos } : s;
    }).sort((a, b) => a.sortOrder - b.sortOrder);
    setAllSteps(newAll);

    try {
      await apiFetch(`/capture/${engId}/steps/reorder`, token, {
        method: "PATCH",
        body: JSON.stringify({ orderedIds: reordered.map(s => s.id) }),
      });
    } catch { await load(); }
  };

  // ── Drag-drop reorder ──────────────────────────────────────────────────────

  const handleDragDrop = async (targetId: number) => {
    if (!draggedStepId || draggedStepId === targetId) return;
    const showing = activeSessionId === null ? allSteps
      : activeSessionId === -1 ? allSteps.filter(s => !s.captureSessionId)
      : activeSessionId === -2 ? allSteps.filter(s => customSelectedIds.has(s.id))
      : allSteps.filter(s => s.captureSessionId === activeSessionId);

    const srcIdx = showing.findIndex(s => s.id === draggedStepId);
    const tgtIdx = showing.findIndex(s => s.id === targetId);
    if (srcIdx === -1 || tgtIdx === -1) return;

    const reordered = [...showing];
    const [moved] = reordered.splice(srcIdx, 1);
    reordered.splice(tgtIdx, 0, moved);

    const newAll = allSteps.map(s => {
      const pos = reordered.findIndex(r => r.id === s.id);
      return pos !== -1 ? { ...s, sortOrder: pos } : s;
    }).sort((a, b) => a.sortOrder - b.sortOrder);
    setAllSteps(newAll);

    try {
      await apiFetch(`/capture/${engId}/steps/reorder`, token, {
        method: "PATCH",
        body: JSON.stringify({ orderedIds: reordered.map(s => s.id) }),
      });
    } catch { await load(); }
  };

  const openEditStep = (step: any) => {
    setStepForm({
      stepName: step.stepName, description: step.description ?? "", ownerRole: step.ownerRole ?? "",
      systemTool: step.systemTool ?? "", swimlane: step.swimlane ?? "",
      stepClass: step.stepClass ?? "manual", stepType: step.stepType ?? "task",
      isBottleneck: step.isBottleneck, isRework: step.isRework, isAutomationCandidate: step.isAutomationCandidate,
      isValueAdd: step.isValueAdd, painPoints: step.painPoints ?? "", inputs: step.inputs ?? "",
      outputs: step.outputs ?? "", handleTimeMinutes: step.handleTimeMinutes?.toString() ?? "",
      linkedStepId: step.linkedStepId?.toString() ?? "",
    });
    setEditingStep(step); setShowAddStep(true);
  };

  const resetStepForm = () => setStepForm({
    stepName: "", description: "", ownerRole: "", systemTool: "", swimlane: "",
    stepClass: "manual", stepType: "task",
    isBottleneck: false, isRework: false, isAutomationCandidate: false, isValueAdd: true,
    painPoints: "", inputs: "", outputs: "", handleTimeMinutes: "", linkedStepId: "",
  });

  // ── Screen recording analysis ──────────────────────────────────────────────

  const analyseRecording = async () => {
    if (!recorder.screenshots.length && !recorder.transcript.trim()) {
      toast({ title: "Nothing to analyse", description: "Record your screen first.", variant: "destructive" });
      return;
    }
    setAnalysing(true);
    try {
      const body: any = { sessionId: activeSessionId };
      if (recorder.screenshots.length > 0) body.screenshots = recorder.screenshots;
      if (recorder.transcript.trim()) body.transcript = recorder.transcript;
      if (processContext.trim()) body.processContext = processContext.trim();
      const result = await apiFetch<any>(`/capture/${engId}/analyse-screenshots`, token, {
        method: "POST", body: JSON.stringify(body),
      });
      setAnalysisSummary(result);
      toast({ title: `${result.steps?.length ?? 0} steps extracted from recording` });
      recorder.reset();
      await load();
    } catch (err: any) {
      toast({ title: "Analysis failed", description: err.message, variant: "destructive" });
    } finally { setAnalysing(false); }
  };

  // ── Event log import (multi-file, multi-format) ────────────────────────────

  const detectFormat = (fileName: string): string => {
    const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
    if (ext === "xlsx" || ext === "xls") return "Excel";
    if (ext === "json") return "JSON";
    if (ext === "xes") return "XES";
    if (ext === "xml") return "XML";
    return "CSV";
  };

  const guessSourceSystem = (fileName: string): string => {
    const lower = fileName.toLowerCase();
    if (lower.includes("sap")) return "SAP";
    if (lower.includes("salesforce") || lower.includes("sfdc")) return "Salesforce";
    if (lower.includes("servicenow") || lower.includes("snow")) return "ServiceNow";
    if (lower.includes("dynamics") || lower.includes("d365")) return "Microsoft Dynamics";
    if (lower.includes("zoho")) return "Zoho";
    if (lower.includes("jira")) return "Jira";
    if (lower.includes("hubspot")) return "HubSpot";
    if (lower.includes("netsuite")) return "NetSuite";
    if (lower.includes("oracle")) return "Oracle";
    return "";
  };

  const fileToText = async (file: File): Promise<{ text: string; rowCount: number }> => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

    if (ext === "xlsx" || ext === "xls") {
      const rows = await readXlsxFile(file);
      const csv = rows.map(row => row.map(cell => String(cell ?? "")).join(",")).join("\n");
      return { text: csv, rowCount: Math.max(0, rows.length - 1) };
    }

    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = e => {
        const text = String(e.target?.result ?? "");
        const rows = text.split("\n").filter(l => l.trim()).length - 1;
        resolve({ text, rowCount: Math.max(0, rows) });
      };
      reader.readAsText(file);
    });
  };

  const addFilesToQueue = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    const newItems: ImportQueueItem[] = [];
    for (const file of arr) {
      const format = detectFormat(file.name);
      const { text, rowCount } = await fileToText(file);
      newItems.push({
        id: `${Date.now()}-${Math.random()}`,
        fileName: file.name,
        sourceSystem: guessSourceSystem(file.name),
        rawText: text,
        rowCount,
        format,
        status: "pending",
      });
    }
    setImportQueue(prev => [...prev, ...newItems]);
  };

  const addPasteToQueue = () => {
    if (!pasteText.trim()) return;
    const rows = pasteText.split("\n").filter(l => l.trim()).length - 1;
    setImportQueue(prev => [...prev, {
      id: `paste-${Date.now()}`,
      fileName: "Pasted data",
      sourceSystem: "",
      rawText: pasteText,
      rowCount: Math.max(0, rows),
      format: "CSV",
      status: "pending",
    }]);
    setPasteText("");
  };

  const removeFromQueue = (id: string) => setImportQueue(prev => prev.filter(i => i.id !== id));

  const updateQueueItem = (id: string, updates: Partial<ImportQueueItem>) =>
    setImportQueue(prev => prev.map(i => i.id === id ? { ...i, ...updates } : i));

  // Upgrade A: run ONE extraction across ALL pending sources (batch-atomic)
  const runImportAll = async () => {
    const pending = importQueue.filter(i => i.status === "pending");
    if (!pending.length) return;
    setCsvImporting(true);
    pending.forEach(item => updateQueueItem(item.id, { status: "processing" }));

    try {
      const result = await apiFetch<any>(`/capture/${engId}/import-event-log/batch`, token, {
        method: "POST",
        body: JSON.stringify({
          sources: pending.map(item => ({
            csvText: item.rawText,
            fileName: item.fileName,
            sourceSystem: item.sourceSystem || item.fileName,
          })),
          sessionId: activeSessionId,
        }),
      });

      // Mark all as done
      pending.forEach(item => updateQueueItem(item.id, { status: "done", result }));

      // Single combined preview
      setBatchPreview({
        files: [{
          previewId: result.previewId,
          fileName: `${pending.length} source${pending.length !== 1 ? "s" : ""} (${pending.map(i => i.fileName).join(", ")})`,
          summary: result.rowStats ?? "",
          newItems: result.preview?.newItems ?? [],
          matches: result.preview?.matches ?? [],
          pipeline: result.pipeline ?? {},
        }],
      });
      setExcludedNewSteps(new Set());
      setDisputedMatchIds(new Set());
    } catch (err: any) {
      const validationOutcome = err?.data?.validationOutcome ?? null;
      pending.forEach(item => updateQueueItem(item.id, { status: "error", error: err.message, validationOutcome }));
    } finally {
      setCsvImporting(false);
    }
  };

  const retryQueueItem = async (item: ImportQueueItem) => {
    if (csvImporting) return;
    updateQueueItem(item.id, { status: "processing", error: undefined, validationOutcome: null });
    setCsvImporting(true);
    try {
      // Retry using the batch endpoint (even for a single source, for consistency)
      const result = await apiFetch<any>(`/capture/${engId}/import-event-log/batch`, token, {
        method: "POST",
        body: JSON.stringify({
          sources: [{ csvText: item.rawText, fileName: item.fileName, sourceSystem: item.sourceSystem || item.fileName }],
          sessionId: activeSessionId,
        }),
      });
      updateQueueItem(item.id, { status: "done", result });
      setBatchPreview(prev => {
        const newFile = {
          previewId: result.previewId,
          fileName: item.fileName,
          summary: result.rowStats ?? "",
          newItems: result.preview?.newItems ?? [],
          matches: result.preview?.matches ?? [],
          pipeline: result.pipeline ?? {},
        };
        if (!prev) return { files: [newFile] };
        const already = prev.files.some(f => f.fileName === item.fileName);
        return { files: already ? prev.files.map(f => f.fileName === item.fileName ? newFile : f) : [...prev.files, newFile] };
      });
    } catch (err: any) {
      const validationOutcome = err?.data?.validationOutcome ?? null;
      updateQueueItem(item.id, { status: "error", error: err.message, validationOutcome });
    } finally {
      setCsvImporting(false);
    }
  };

  const applyBatchImport = async () => {
    if (!batchPreview) return;
    setApplyingImport(true);
    let totalInserted = 0, totalUpdated = 0;
    try {
      for (const file of batchPreview.files) {
        const excludeStepNames = file.newItems
          .filter(item => excludedNewSteps.has(`${file.previewId}||${item.stepName}`))
          .map(item => item.stepName);
        const forceNewMatchIds = file.matches
          .filter(m => disputedMatchIds.has(`${file.previewId}||${m.existingId}`))
          .map(m => m.existingId);
        const result = await apiFetch<any>(`/capture/${engId}/import-event-log/apply`, token, {
          method: "POST",
          body: JSON.stringify({ previewId: file.previewId, excludeStepNames, forceNewMatchIds }),
        });
        totalInserted += result.applied?.inserted ?? 0;
        totalUpdated += result.applied?.updated ?? 0;
      }
      await load();
      toast({
        title: "Import applied",
        description: `${totalInserted} steps added${totalUpdated ? ` · ${totalUpdated} existing steps updated` : ""}`,
      });
      setBatchPreview(null);
    } catch (err: any) {
      toast({ title: "Failed to apply import", description: err.message, variant: "destructive" });
    } finally {
      setApplyingImport(false);
    }
  };

  // AS-IS map renders directly from allSteps — no AI generation needed

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="capture">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  const bottlenecks = allSteps.filter(s => s.isBottleneck).length;
  const automationCandidates = allSteps.filter(s => s.isAutomationCandidate).length;

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="capture">
      <div className="space-y-5">
        <PhaseGuide phaseKey="capture" />
        <SmartNextStep
          phaseKey="portal-capture"
          steps={[
            {
              id: "no-steps",
              condition: allSteps.length === 0,
              emoji: "📹",
              priority: "urgent",
              title: "Record or describe your process",
              description: "This phase is about mapping out how your process actually works today — step by step. The easiest way to start is to click Record and walk through your process on screen while talking out loud, just as you'd explain it to a new team member.",
              tip: "Don't have time to record? You can also import a spreadsheet or data file from your systems, or type each step in manually. All three options work — use whichever is easiest for you.",
            },
            {
              id: "few-steps",
              condition: allSteps.length > 0 && allSteps.length < 5,
              emoji: "✍️",
              title: "Keep going — add more steps",
              description: `You've captured ${allSteps.length} step${allSteps.length === 1 ? "" : "s"} so far. Try to capture every step in the process, even the small ones — the more complete the picture, the better the recommendations will be.`,
              tip: "Include steps that seem obvious or simple. Things like 'receive email', 'check spreadsheet', or 'get manager approval' are all important.",
            },
            {
              id: "has-steps",
              condition: allSteps.length >= 5,
              emoji: "✅",
              title: "Great process capture!",
              description: `You have ${allSteps.length} steps documented. Switch to the Map tab to see your process as a visual flow diagram. When you're happy with it, your consultant will move you on to the next phase.`,
            },
          ]}
        />
        <div>
          <h1 className="text-2xl font-bold">Phase 2: Process Capture</h1>
          <p className="text-muted-foreground mt-1">
            Document your current process — record your screen, import system data, or add steps manually.
          </p>
        </div>

        <Tabs defaultValue="steps">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="steps" className="gap-1 text-xs sm:text-sm">
              <LayoutList className="h-3.5 w-3.5" /> Steps
              {allSteps.length > 0 && <Badge variant="secondary" className="ml-1 h-4 px-1 text-[10px]">{allSteps.length}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="record" className="gap-1 text-xs sm:text-sm">
              <Monitor className="h-3.5 w-3.5" /> Record
            </TabsTrigger>
            <TabsTrigger value="import" className="gap-1 text-xs sm:text-sm">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Import
            </TabsTrigger>
            <TabsTrigger value="map" className="gap-1 text-xs sm:text-sm">
              <GitMerge className="h-3.5 w-3.5" /> AS-IS Map
            </TabsTrigger>
          </TabsList>

          {/* ── STEPS TAB ─────────────────────────────────────────────────── */}
          <TabsContent value="steps" className="mt-4 space-y-4">
            {allSteps.length > 0 && (
              <div className="flex gap-2 flex-wrap">
                <Badge variant="outline">{allSteps.length} steps total</Badge>
                {bottlenecks > 0 && <Badge variant="outline" className="text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30"><AlertTriangle className="h-3 w-3 mr-1" />{bottlenecks} bottlenecks</Badge>}
                {automationCandidates > 0 && <Badge variant="outline" className="text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-500/30"><Cpu className="h-3 w-3 mr-1" />{automationCandidates} to automate</Badge>}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Session sidebar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">Process Areas</p>
                  <Button size="sm" variant="outline" onClick={() => setShowNewSession(true)}><Plus className="h-3.5 w-3.5" /></Button>
                </div>

                {/* "All Steps" view */}
                <button onClick={() => setActiveSessionId(null)}
                  className={cn("w-full text-left p-3 rounded-lg border text-sm transition-colors",
                    activeSessionId === null ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"
                  )}>
                  <p className="font-medium">All Steps</p>
                  <p className={cn("text-xs mt-0.5", activeSessionId === null ? "text-primary-foreground/70" : "text-muted-foreground")}>
                    {allSteps.length} steps
                  </p>
                </button>

                {sessions.map((s: any) => (
                  <button key={s.id} onClick={() => setActiveSessionId(s.id)}
                    className={cn("w-full text-left p-3 rounded-lg border text-sm transition-colors",
                      activeSessionId === s.id ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"
                    )}>
                    <p className="font-medium truncate">{s.name}</p>
                    <p className={cn("text-xs mt-0.5", activeSessionId === s.id ? "text-primary-foreground/70" : "text-muted-foreground")}>
                      {allSteps.filter(st => st.captureSessionId === s.id).length} steps
                    </p>
                  </button>
                ))}

                {allSteps.filter(s => !s.captureSessionId).length > 0 && (
                  <button onClick={() => setActiveSessionId(-1)}
                    className={cn("w-full text-left p-3 rounded-lg border text-sm transition-colors",
                      activeSessionId === -1 ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted border-dashed"
                    )}>
                    <p className="font-medium">Imported / Unassigned</p>
                    <p className={cn("text-xs mt-0.5", activeSessionId === -1 ? "text-primary-foreground/70" : "text-muted-foreground")}>
                      {allSteps.filter(s => !s.captureSessionId).length} steps
                    </p>
                  </button>
                )}

                {/* Custom view */}
                {allSteps.length > 0 && (
                  <div className={cn("w-full rounded-lg border text-sm transition-colors overflow-hidden",
                    activeSessionId === -2 ? "border-primary" : "border-dashed hover:bg-muted"
                  )}>
                    <button onClick={() => setActiveSessionId(-2)}
                      className={cn("w-full text-left p-3",
                        activeSessionId === -2 ? "bg-primary text-primary-foreground" : ""
                      )}>
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium flex items-center gap-1.5">
                            <ListFilter className="h-3.5 w-3.5 shrink-0" /> Custom View
                          </p>
                          <p className={cn("text-xs mt-0.5", activeSessionId === -2 ? "text-primary-foreground/70" : "text-muted-foreground")}>
                            {customSelectedIds.size} selected
                          </p>
                        </div>
                      </div>
                    </button>
                    <button
                      onClick={() => setShowCustomPicker(true)}
                      className={cn("w-full text-center text-xs py-1.5 border-t transition-colors",
                        activeSessionId === -2
                          ? "border-primary/30 text-primary-foreground/70 bg-primary/80 hover:bg-primary/90"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}>
                      Pick steps…
                    </button>
                  </div>
                )}
              </div>

              {/* Steps list */}
              <div className="md:col-span-3">
                {(() => {
                  const showing = activeSessionId === -1
                    ? allSteps.filter(s => !s.captureSessionId)
                    : activeSessionId === -2
                      ? allSteps.filter(s => customSelectedIds.has(s.id))
                      : activeSessionId === null
                        ? allSteps
                        : allSteps.filter(s => s.captureSessionId === activeSessionId);

                  if (activeSessionId === -2 && customSelectedIds.size === 0) return (
                    <Card>
                      <CardContent className="py-10 text-center">
                        <ListFilter className="h-8 w-8 mx-auto mb-2 opacity-40" />
                        <p className="font-medium mb-1">No steps selected yet</p>
                        <p className="text-sm text-muted-foreground mb-4">
                          Click "Pick steps…" to choose individual steps from any process area.
                        </p>
                        <Button variant="outline" onClick={() => setShowCustomPicker(true)}>
                          <ListFilter className="h-4 w-4 mr-2" />Pick Steps
                        </Button>
                      </CardContent>
                    </Card>
                  );

                  if (showing.length === 0) return (
                    <Card>
                      <CardContent className="py-10 text-center">
                        <LayoutList className="h-8 w-8 mx-auto mb-2 opacity-40" />
                        <p className="font-medium mb-1">No steps here yet</p>
                        <p className="text-sm text-muted-foreground mb-4">
                          Add steps manually, or use Record / Import to capture automatically
                        </p>
                        <Button onClick={() => { resetStepForm(); setShowAddStep(true); }}>
                          <Plus className="h-4 w-4 mr-2" />Add First Step
                        </Button>
                      </CardContent>
                    </Card>
                  );

                  return (
                    <div className="space-y-3">
                      {activeSessionId === -2 && (
                        <div className="flex items-center justify-between px-1">
                          <p className="text-xs text-muted-foreground">
                            Showing {showing.length} selected step{showing.length !== 1 ? "s" : ""} — drag to reorder within this view
                          </p>
                          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowCustomPicker(true)}>
                            <ListFilter className="h-3.5 w-3.5 mr-1" />Edit selection
                          </Button>
                        </div>
                      )}
                      {activeSessionId !== -2 && (
                        <Button variant="outline" size="sm" onClick={() => { resetStepForm(); setShowAddStep(true); }}>
                          <Plus className="h-4 w-4 mr-2" />Add Step
                        </Button>
                      )}
                      <div className="flex flex-col gap-2">
                        {showing.map((step: any, idx: number) => (
                          <StepCard
                            key={step.id}
                            step={step}
                            idx={idx}
                            onEdit={() => openEditStep(step)}
                            onDelete={() => deleteStep(step.id)}
                            isDragging={draggedStepId === step.id}
                            isDragOver={dragOverStepId === step.id && draggedStepId !== step.id}
                            onDragStart={() => setDraggedStepId(step.id)}
                            onHoverDuringDrag={() => setDragOverStepId(step.id)}
                            onDrop={() => { handleDragDrop(step.id); setDraggedStepId(null); setDragOverStepId(null); }}
                            onDragEnd={() => { setDraggedStepId(null); setDragOverStepId(null); }}
                            linkedStepName={step.linkedStepId ? allSteps.find(s => s.id === step.linkedStepId)?.stepName : undefined}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </TabsContent>

          {/* ── RECORD TAB ────────────────────────────────────────────────── */}
          <TabsContent value="record" className="mt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Monitor className="h-5 w-5" /> Screen & Audio Recording</CardTitle>
                <CardDescription>
                  Walk through your process on screen. Actimise watches what you do and which systems you use, then automatically extracts every step.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { value: "screen+audio" as RecordMode, label: "Screen + Voice", icon: "🖥️🎙️", desc: "Best — Actimise sees and hears everything" },
                    { value: "screen" as RecordMode, label: "Screen Only", icon: "🖥️", desc: "Actimise analyses screen visuals only" },
                    { value: "audio" as RecordMode, label: "Voice Only", icon: "🎙️", desc: "Describe your process out loud" },
                  ] as const).map(opt => (
                    <button key={opt.value} onClick={() => recorder.setMode(opt.value)} disabled={recorder.recording}
                      className={cn("p-3 rounded-lg border-2 text-left transition-all", recorder.mode === opt.value ? "border-primary bg-primary/5" : "border-muted hover:border-primary/30")}>
                      <p className="text-lg mb-1">{opt.icon}</p>
                      <p className="font-medium text-sm">{opt.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
                    </button>
                  ))}
                </div>

                {sessions.length > 0 && (
                  <div>
                    <Label className="text-sm">Assign to process area (optional)</Label>
                    <Select value={activeSessionId?.toString() ?? "none"} onValueChange={v => setActiveSessionId(v === "none" ? null : parseInt(v))}>
                      <SelectTrigger className="mt-1"><SelectValue placeholder="Select area" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No specific area</SelectItem>
                        {sessions.map((s: any) => <SelectItem key={s.id} value={s.id.toString()}>{s.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* Process context — shown before recording starts */}
                {!recorder.recording && !recorder.screenshots.length && !recorder.transcript && (
                  <div className="space-y-1.5">
                    <Label htmlFor="process-context" className="flex items-center gap-1.5 text-sm font-medium">
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                      What are you about to record? <span className="text-muted-foreground font-normal">(optional but recommended)</span>
                    </Label>
                    <Textarea
                      id="process-context"
                      placeholder="e.g. I'm walking through how we onboard a new client — starting with receiving the intake form in Gmail, then creating the contact in Zoho CRM, then running ID checks manually via email..."
                      value={processContext}
                      onChange={e => setProcessContext(e.target.value)}
                      rows={3}
                      className="text-sm resize-none"
                    />
                    <p className="text-xs text-muted-foreground">
                      This helps Actimise understand what it's seeing — which system, what role, what the intent of each screen is.
                    </p>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  {!recorder.recording ? (
                    <Button onClick={recorder.start} size="lg" className="gap-2">
                      {recorder.mode !== "audio" ? <Monitor className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      Start Recording
                    </Button>
                  ) : (
                    <Button onClick={recorder.stop} size="lg" variant="destructive" className="gap-2">
                      <Square className="h-4 w-4" /> Stop — {recorder.fmt(recorder.duration)}
                    </Button>
                  )}
                  {(recorder.screenshots.length > 0 || recorder.transcript) && !recorder.recording && (
                    <Button variant="outline" onClick={() => { recorder.reset(); setProcessContext(""); }}>Reset</Button>
                  )}
                </div>

                {recorder.recording && (
                  <div className="space-y-2">
                    {recorder.mode !== "audio" && (
                      <div className="flex items-center gap-2 text-sm text-green-600 font-medium">
                        <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                        {recorder.screenshots.length} screenshots captured — Actimise will analyse all of them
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

                {!recorder.recording && (recorder.screenshots.length > 0 || recorder.transcript) && (
                  <div className="space-y-3 p-4 bg-muted/20 rounded-lg border">
                    <div className="flex items-center gap-4 text-sm flex-wrap">
                      {recorder.screenshots.length > 0 && <span className="flex items-center gap-1.5"><Monitor className="h-4 w-4 text-primary" />{recorder.screenshots.length} screenshots</span>}
                      {recorder.transcript && <span className="flex items-center gap-1.5"><Mic className="h-4 w-4 text-primary" />{recorder.transcript.split(" ").length} words transcribed</span>}
                      {recorder.blob && <span className="flex items-center gap-1.5 text-green-600"><CheckCircle2 className="h-4 w-4" />Recording ready ({(recorder.blob.size / (1024*1024)).toFixed(1)} MB)</span>}
                      <span className="text-muted-foreground">Duration: {recorder.fmt(recorder.duration)}</span>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      <Button onClick={analyseRecording} disabled={analysing} className="flex-1">
                        <RefreshCw className={cn("h-4 w-4 mr-2", analysing && "animate-spin")} />
                        {analysing ? "Extracting steps..." : "Analyse — Extract Steps"}
                      </Button>
                      {recorder.blob && (
                        <Button variant="outline" onClick={() => uploadRecordingBlob(recorder.blob!, recorder.duration)} disabled={savingRecording} className="flex-1 gap-2">
                          {savingRecording ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                          {savingRecording ? "Saving..." : "Save Recording"}
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                {analysisSummary && (
                  <div className="space-y-2 p-3 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 rounded-lg">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-green-600" />
                      <p className="text-sm font-semibold text-green-800 dark:text-green-300">{analysisSummary.steps?.length ?? 0} steps extracted</p>
                    </div>
                    {analysisSummary.processName && <p className="text-sm font-medium">Process: {analysisSummary.processName}</p>}
                    {analysisSummary.summary && <p className="text-sm text-muted-foreground">{analysisSummary.summary}</p>}
                    {analysisSummary.systemsIdentified?.length > 0 && (
                      <div className="flex gap-1 flex-wrap items-center">
                        <span className="text-xs text-muted-foreground">Systems detected:</span>
                        {analysisSummary.systemsIdentified.map((s: string) => <Badge key={s} variant="outline" className="text-xs">{s}</Badge>)}
                      </div>
                    )}
                    {analysisSummary.observedPainPoints && <p className="text-xs text-amber-700 dark:text-amber-400">Pain points: {analysisSummary.observedPainPoints}</p>}
                    <p className="text-xs text-muted-foreground">Steps are now visible in the Steps tab. Review and edit them there.</p>
                  </div>
                )}

                <div className="p-3 bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-lg">
                  <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 mb-1.5">Tips for best results</p>
                  <ul className="text-xs text-blue-700 dark:text-blue-400 space-y-1">
                    <li>• Narrate what you're doing: "Now I open the finance system and search for the invoice..."</li>
                    <li>• Click deliberately — Actimise captures a screenshot every 5 seconds</li>
                    <li>• Mention who normally performs each step if it's not you</li>
                    <li>• Describe pain points: "This step usually takes two days because approvals go via email..."</li>
                  </ul>
                </div>
              </CardContent>
            </Card>

            {/* ── Upload pre-recorded file ─────────────────────────────────── */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base"><Upload className="h-4 w-4" /> Upload a Pre-Recorded File</CardTitle>
                <CardDescription className="text-xs">
                  Already recorded a walkthrough on your phone or laptop? Upload it here. Accepted: MP4, WebM, MOV, MP3, WAV, OGG (max 2 GB).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div
                  className={cn(
                    "border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors",
                    uploadingRecording ? "opacity-50 pointer-events-none" : "hover:border-primary/50",
                  )}
                  onClick={() => fileUploadRef.current?.click()}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => {
                    e.preventDefault();
                    const f = e.dataTransfer.files[0];
                    if (f) uploadFileRecording(f);
                  }}
                >
                  {uploadingRecording ? (
                    <div className="flex flex-col items-center gap-2">
                      <Loader2 className="h-7 w-7 animate-spin text-primary" />
                      <p className="text-sm text-muted-foreground">Uploading…</p>
                    </div>
                  ) : (
                    <>
                      <Upload className="h-7 w-7 mx-auto mb-2 text-muted-foreground opacity-50" />
                      <p className="text-sm font-medium">Drop file here or click to browse</p>
                      <p className="text-xs text-muted-foreground mt-1">Video or audio files only — checked for safety before upload</p>
                    </>
                  )}
                  <input
                    ref={fileUploadRef}
                    type="file"
                    className="hidden"
                    accept="video/*,audio/*,.mp4,.webm,.mov,.avi,.ogg,.mp3,.wav,.aac,.flac,.m4a"
                    onChange={e => { const f = e.target.files?.[0]; if (f) { uploadFileRecording(f); e.target.value = ""; } }}
                  />
                </div>
              </CardContent>
            </Card>

            {/* ── Saved recordings list ─────────────────────────────────────── */}
            {recordings.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileText className="h-4 w-4" /> Saved Recordings
                    <Badge variant="secondary" className="ml-auto">{recordings.length}</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {recordings.map((rec: any) => {
                    const isPlaying = playingRecordingId === rec.id;
                    const isAudio = rec.mimeType?.startsWith("audio/");
                    const sizeMB = rec.fileSizeBytes ? (rec.fileSizeBytes / (1024 * 1024)).toFixed(1) : "?";
                    const fmtDur = (s: number) => s ? `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}` : "";
                    const typeLabel: Record<string, string> = { "screen+audio": "Screen + Voice", screen: "Screen", audio: "Voice", upload: "Uploaded" };
                    const streamUrl = apiUrl(`/recordings/${engId}/stream/${rec.id}`);
                    return (
                      <div key={rec.id} className="border rounded-lg p-3 space-y-2">
                        <div className="flex items-start gap-2">
                          <div className="mt-0.5">
                            {isAudio ? <Mic className="h-4 w-4 text-primary" /> : <Monitor className="h-4 w-4 text-primary" />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{rec.label}</p>
                            <div className="flex gap-2 flex-wrap mt-0.5">
                              <span className="text-xs text-muted-foreground">{typeLabel[rec.recordingType] ?? rec.recordingType}</span>
                              <span className="text-xs text-muted-foreground">{sizeMB} MB</span>
                              {rec.durationSeconds > 0 && <span className="text-xs text-muted-foreground">{fmtDur(rec.durationSeconds)}</span>}
                              <span className="text-xs text-muted-foreground">{new Date(rec.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                            </div>
                          </div>
                          <div className="flex gap-1 shrink-0">
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs"
                              onClick={() => setPlayingRecordingId(isPlaying ? null : rec.id)}>
                              {isPlaying ? "Hide" : "Play"}
                            </Button>
                            <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => deleteRecording(rec.id)}>
                              <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                            </Button>
                          </div>
                        </div>
                        {isPlaying && (
                          <div className="rounded overflow-hidden bg-black">
                            {isAudio ? (
                              <audio controls src={streamUrl} className="w-full" />
                            ) : (
                              <video controls src={streamUrl} className="w-full max-h-64" />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* ── IMPORT TAB ────────────────────────────────────────────────── */}
          <TabsContent value="import" className="mt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><FileSpreadsheet className="h-5 w-5" /> Event Log Import</CardTitle>
                <CardDescription>
                  Import activity logs from any business system. Actimise reads real transaction data to build an accurate process map — not relying on memory.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">

                {/* Info panel */}
                <div className="p-3 bg-muted/30 rounded-lg border space-y-2">
                  <p className="text-sm font-semibold flex items-center gap-2"><Info className="h-4 w-4" /> What to export</p>
                  <p className="text-sm text-muted-foreground">Export any activity or transaction log — each row is one event (e.g. one invoice touched by one person at one time). Import from multiple systems at once.</p>
                  <p className="text-xs font-mono bg-background px-2 py-1.5 rounded border text-muted-foreground">
                    CaseID, Activity, Timestamp, Resource<br />
                    INV-001, Submit Invoice, 2024-01-15 09:12, Alice<br />
                    INV-001, Manager Approval, 2024-01-15 14:30, Bob
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {["CSV", "Excel (.xlsx/.xls)", "JSON", "XML", "XES (process mining)"].map(f => (
                      <Badge key={f} variant="secondary" className="text-xs">{f}</Badge>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">Works with SAP, Salesforce, ServiceNow, Dynamics 365, Zoho, Jira, HubSpot, and any system that logs activity history.</p>
                </div>

                {/* Event log export guide */}
                <EventLogExportGuide />

                {/* Drop zone */}
                <div
                  className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
                  onClick={() => importInputRef.current?.click()}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => { e.preventDefault(); if (e.dataTransfer.files.length) addFilesToQueue(e.dataTransfer.files); }}
                >
                  <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground opacity-50" />
                  <p className="text-sm font-medium">Drop files here or click to browse</p>
                  <p className="text-xs text-muted-foreground mt-1">Select multiple files from different systems — each will be imported separately</p>
                  <input
                    ref={importInputRef}
                    type="file"
                    multiple
                    accept=".csv,.txt,.xlsx,.xls,.json,.xml,.xes"
                    className="hidden"
                    onChange={e => { if (e.target.files?.length) addFilesToQueue(e.target.files); e.target.value = ""; }}
                  />
                </div>

                {/* Paste */}
                <div className="space-y-1.5">
                  <Label className="text-sm">Or paste data directly</Label>
                  <Textarea
                    placeholder="Paste CSV, JSON, or XML here..."
                    value={pasteText}
                    onChange={e => setPasteText(e.target.value)}
                    rows={4}
                    className="font-mono text-xs resize-y"
                  />
                  {pasteText.trim() && (
                    <Button variant="outline" size="sm" onClick={addPasteToQueue}>
                      <Plus className="h-3.5 w-3.5 mr-1.5" /> Add to import queue
                    </Button>
                  )}
                </div>

                {/* Queue */}
                {importQueue.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold">{importQueue.length} file{importQueue.length > 1 ? "s" : ""} queued</p>
                      <Button
                        variant="ghost" size="sm"
                        onClick={() => setImportQueue(prev => prev.filter(i => i.status !== "pending"))}
                        className="text-xs text-muted-foreground"
                      >Clear pending</Button>
                    </div>

                    {importQueue.map(item => (
                      <div key={item.id} className={cn(
                        "rounded-lg border p-3 space-y-2",
                        item.status === "done" && "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30",
                        item.status === "error" && "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30",
                        item.status === "processing" && "bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30",
                        item.status === "pending" && "bg-background",
                      )}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {item.status === "processing" && <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0" />}
                            {item.status === "done" && <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />}
                            {item.status === "error" && <AlertTriangle className="h-4 w-4 text-red-500 shrink-0" />}
                            {item.status === "pending" && <FileSpreadsheet className="h-4 w-4 text-muted-foreground shrink-0" />}
                            <span className="text-sm font-medium truncate">{item.fileName}</span>
                            <Badge variant="outline" className="text-xs shrink-0">{item.format}</Badge>
                            <span className="text-xs text-muted-foreground shrink-0">{item.rowCount.toLocaleString()} rows</span>
                          </div>
                          {item.status === "pending" && (
                            <Button variant="ghost" size="sm" className="h-6 w-6 p-0 shrink-0" onClick={() => removeFromQueue(item.id)}>
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>

                        {item.status === "pending" && (
                          <div className="flex items-center gap-2">
                            <Label className="text-xs shrink-0 text-muted-foreground">Source system:</Label>
                            <Input
                              className="h-7 text-xs"
                              placeholder="e.g. SAP, Salesforce, Zoho CRM..."
                              value={item.sourceSystem}
                              onChange={e => updateQueueItem(item.id, { sourceSystem: e.target.value })}
                            />
                          </div>
                        )}

                        {item.status === "done" && item.result && (() => {
                          const r = item.result;
                          const stepCount = r.steps?.length ?? 0;
                          const stats = r.stats ?? {};
                          const cols = r.columnsDetected ?? {};
                          const colNames = Object.keys(cols).filter(Boolean);
                          const rowsAnalysed = r.rowsAnalysed ?? 0;
                          const totalRows = r.totalRowsInFile ?? 0;
                          const truncated = r.truncated ?? false;
                          const parseBullets = (text: unknown): string[] => {
                            if (Array.isArray(text)) return text.map(String).filter(Boolean);
                            if (typeof text !== "string") return text != null ? [String(text)] : [];
                            return text.split(/\n|(?<=\.)\s+(?=[•\-\d])/).map(l => l.replace(/^[•\-]\s*/, "").trim()).filter(Boolean);
                          };
                          return (
                            <div className="space-y-3 pt-1">
                              {/* Process name + step count */}
                              <div className="flex items-start gap-3">
                                <div className="flex-1 min-w-0">
                                  {r.processName && <p className="font-semibold text-sm text-green-900 dark:text-green-200 leading-snug">{r.processName}</p>}
                                  <div className="flex flex-wrap items-center gap-2 mt-1">
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-800 dark:text-green-300 border border-green-200 dark:border-green-500/30">
                                      <CheckCircle2 className="h-3 w-3" />{stepCount} steps extracted
                                    </span>
                                    {truncated && (
                                      <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30">
                                        <Info className="h-3 w-3" />{rowsAnalysed.toLocaleString()} of {totalRows.toLocaleString()} rows sampled
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Stats chips */}
                              {(stats.totalCases > 0 || stats.totalEvents > 0 || stats.uniqueActivities > 0) && (
                                <div className="flex flex-wrap gap-2">
                                  {stats.totalCases > 0 && (
                                    <div className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300">
                                      <Layers className="h-3.5 w-3.5 shrink-0" />
                                      <span className="font-semibold">{Number(stats.totalCases).toLocaleString()}</span><span className="text-blue-600">cases</span>
                                    </div>
                                  )}
                                  {stats.totalEvents > 0 && (
                                    <div className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/30 text-violet-800 dark:text-violet-300">
                                      <Activity className="h-3.5 w-3.5 shrink-0" />
                                      <span className="font-semibold">{Number(stats.totalEvents).toLocaleString()}</span><span className="text-violet-600">events</span>
                                    </div>
                                  )}
                                  {stats.uniqueActivities > 0 && (
                                    <div className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-500/10 border border-teal-200 text-teal-800 dark:text-teal-300">
                                      <Tag className="h-3.5 w-3.5 shrink-0" />
                                      <span className="font-semibold">{stats.uniqueActivities}</span><span className="text-teal-600">activity types</span>
                                    </div>
                                  )}
                                  {stats.avgCycleDays && (
                                    <div className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/30 text-orange-800 dark:text-orange-300">
                                      <BarChart3 className="h-3.5 w-3.5 shrink-0" />
                                      <span className="font-semibold">{stats.avgCycleDays}d</span><span className="text-orange-600">avg cycle</span>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Detected columns */}
                              {colNames.length > 0 && (
                                <div className="space-y-1">
                                  <p className="text-xs font-medium text-muted-foreground flex items-center gap-1"><Database className="h-3 w-3" />Columns detected</p>
                                  <div className="flex flex-wrap gap-1">
                                    {colNames.slice(0, 10).map(col => (
                                      <span key={col} className="text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-muted/50 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-mono">{col}</span>
                                    ))}
                                    {colNames.length > 10 && <span className="text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-muted/50 text-slate-500">+{colNames.length - 10} more</span>}
                                  </div>
                                </div>
                              )}

                              {/* Summary */}
                              {r.summary && (
                                <div className="space-y-1">
                                  <p className="text-xs font-semibold text-foreground flex items-center gap-1.5"><Zap className="h-3.5 w-3.5 text-amber-500" />Actimise Summary</p>
                                  <p className="text-xs text-muted-foreground leading-relaxed">{r.summary}</p>
                                </div>
                              )}

                              {/* Key insights */}
                              {r.keyInsights && (
                                <div className="space-y-1.5">
                                  <p className="text-xs font-semibold text-foreground flex items-center gap-1.5"><BarChart3 className="h-3.5 w-3.5 text-blue-500" />Key Findings</p>
                                  <ul className="space-y-1">
                                    {parseBullets(r.keyInsights).map((line, i) => (
                                      <li key={i} className="flex items-start gap-1.5 text-xs text-muted-foreground">
                                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0 mt-1.5" />
                                        <span className="leading-relaxed">{line}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {/* Warnings */}
                              {r.warnings && (
                                <div className="rounded-md bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3 py-2.5 space-y-1.5">
                                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5"><ShieldAlert className="h-3.5 w-3.5" />Data Quality Notices</p>
                                  <ul className="space-y-1">
                                    {parseBullets(r.warnings).map((line, i) => (
                                      <li key={i} className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                                        <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
                                        <span className="leading-relaxed">{line}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {item.status === "error" && (
                          <div className="space-y-3">
                            {item.validationOutcome ? (
                              <>
                                <div className="rounded-md bg-red-50 dark:bg-red-500/5 border border-red-200 dark:border-red-500/20 px-3 py-2.5 space-y-2">
                                  <p className="text-xs font-semibold text-red-700 dark:text-red-400">
                                    Extraction failed quality checks — {item.validationOutcome.blockingIssues.length} issue{item.validationOutcome.blockingIssues.length !== 1 ? "s" : ""} prevented it from being saved
                                  </p>
                                  <ul className="space-y-2">
                                    {item.validationOutcome.blockingIssues.map((iss, i) => (
                                      <li key={i} className="space-y-0.5">
                                        <p className="text-xs text-red-700 dark:text-red-300 leading-snug">{iss.message}</p>
                                        {iss.suggestion && (
                                          <p className="text-xs text-red-500 dark:text-red-400/70 italic leading-snug">Suggestion: {iss.suggestion}</p>
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  This can happen when the file doesn't contain enough clear process evidence, or when the data belongs to a different process. Try adding more context in the Session Notes, or upload a more detailed log file.
                                </p>
                              </>
                            ) : (
                              <p className="text-xs text-red-600 dark:text-red-400">{item.error ?? "Import failed"}</p>
                            )}
                            <div className="flex items-center gap-2 flex-wrap">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-1.5 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10"
                                onClick={() => retryQueueItem(item)}
                                disabled={csvImporting}
                              >
                                <RefreshCw className="h-3 w-3" />
                                Retry this file
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs gap-1.5 text-muted-foreground"
                                onClick={() => removeFromQueue(item.id)}
                                disabled={csvImporting}
                              >
                                <X className="h-3 w-3" />
                                Remove
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}

                    {importQueue.some(i => i.status === "pending") && (
                      <Button onClick={runImportAll} disabled={csvImporting} className="w-full">
                        <RefreshCw className={cn("h-4 w-4 mr-2", csvImporting && "animate-spin")} />
                        {csvImporting
                          ? `Analysing ${importQueue.find(i => i.status === "processing")?.fileName ?? "data"}...`
                          : `Import & Analyse ${importQueue.filter(i => i.status === "pending").length} file${importQueue.filter(i => i.status === "pending").length > 1 ? "s" : ""}`}
                      </Button>
                    )}

                    {importQueue.every(i => i.status === "done" || i.status === "error") && (
                      <div className="space-y-2">
                        <p className="text-sm font-medium text-green-700 dark:text-green-400">Steps are now visible in the Steps tab — review and edit them, then generate your AS-IS map.</p>
                        <Button variant="outline" size="sm" onClick={() => setImportQueue([])}>Import more files</Button>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── MAP TAB ───────────────────────────────────────────────────── */}
          <TabsContent value="map" className="mt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <GitMerge className="h-5 w-5" /> AS-IS Process Map
                </CardTitle>
                <CardDescription>
                  Professional swimlane diagram — auto-rendered from your captured steps. Roles appear as swim lanes; tasks, decisions and events use BPMN notation.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {asIsMapClientVisible !== true ? (
                  <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 py-16 px-8 gap-4">
                    <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    <div className="text-center">
                      <p className="text-sm font-semibold text-slate-600">Under review</p>
                      <p className="text-xs text-slate-400 mt-1 max-w-xs">Your consultant is reviewing the AS-IS map before sharing it with you.</p>
                    </div>
                  </div>
                ) : allSteps.length === 0 ? (
                  <div className="text-center py-14 text-muted-foreground">
                    <GitMerge className="h-12 w-12 mx-auto mb-3 opacity-20" />
                    <p className="font-medium">Map released — steps will appear here once captured</p>
                    <p className="text-sm mt-1">Your consultant is building the step-by-step breakdown. Check back shortly.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span>{allSteps.length} steps across {[...new Set(allSteps.map(s => s.swimlane || s.ownerRole || "General"))].length} swim lane(s)</span>
                      {allSteps.filter(s => s.isBottleneck).length > 0 && (
                        <span className="text-red-500 font-medium">⚠ {allSteps.filter(s => s.isBottleneck).length} bottleneck(s)</span>
                      )}
                      {allSteps.filter(s => s.isAutomationCandidate).length > 0 && (
                        <span className="text-purple-600 font-medium">⚡ {allSteps.filter(s => s.isAutomationCandidate).length} automation candidate(s)</span>
                      )}
                    </div>
                    <ProcessMapDiagram steps={processStepItems} title="AS-IS Process Map" layer="asis" />

                    {/* ── Object-type view tabs ──────────────────────────────── */}
                    <div className="flex flex-wrap gap-1 p-1 bg-muted/40 rounded-lg">
                      {([
                        { key: "process_step", label: "As-Is Steps", count: processStepItems.length },
                        { key: "exception",    label: "Exceptions",  count: exceptionItems.length   },
                        { key: "issue_signal", label: "Issues",      count: issueItems.length        },
                        { key: "all",          label: "All",         count: displayedSteps.length    },
                      ] as const).map(tab => (
                        <button
                          key={tab.key}
                          onClick={() => setObjectViewTab(tab.key)}
                          className={cn(
                            "flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium transition-all",
                            objectViewTab === tab.key
                              ? "bg-background shadow-sm text-foreground"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <span>{tab.label}</span>
                          {tab.count > 0 && (
                            <span className={cn(
                              "text-xs font-bold",
                              tab.key === "issue_signal" && tab.count > 0 ? "text-red-600" :
                              tab.key === "exception" && tab.count > 0 ? "text-amber-600" :
                              "text-primary"
                            )}>{tab.count}</span>
                          )}
                        </button>
                      ))}
                    </div>

                    {/* ── AS-IS Process Walkthrough ─────────────────────────── */}
                    {(() => {
                      const contentSteps = viewedSteps.filter((s: any) => s.stepType !== "start" && s.stepType !== "end");
                      if (contentSteps.length === 0) return null;
                      return (
                        <Card>
                          <CardHeader className="pb-3 cursor-pointer select-none" onClick={() => setShowAsIsBreakdown(b => !b)}>
                            <div className="flex items-center justify-between">
                              <div>
                                <CardTitle className="text-base flex items-center gap-2">
                                  <FileText className="h-4 w-4 text-primary" /> How the Process Currently Works
                                </CardTitle>
                                <CardDescription className="text-xs mt-0.5">
                                  Step-by-step walkthrough of the current AS-IS process — who does what, which systems are involved, and where the pain points are
                                </CardDescription>
                              </div>
                              {showAsIsBreakdown
                                ? <ChevronUp className="h-4 w-4 text-muted-foreground" />
                                : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                            </div>
                          </CardHeader>

                          {showAsIsBreakdown && (
                            <CardContent className="space-y-3 pt-0">
                              {contentSteps.map((step: any, idx: number) => {
                                const isBottleneck = step.isBottleneck;
                                const isRework = step.isRework;
                                const isAuto = step.isAutomationCandidate;
                                const isManual = step.stepClass === "manual" || !step.stepClass;
                                return (
                                  <div key={step.id} className={cn(
                                    "rounded-lg border p-4 space-y-3",
                                    isBottleneck ? "border-red-200 dark:border-red-500/30 bg-red-500/10" : isRework ? "border-amber-200 dark:border-amber-500/30 bg-amber-500/10" : "bg-muted/20"
                                  )}>
                                    {/* Header */}
                                    <div className="flex items-start gap-3">
                                      <div className={cn(
                                        "shrink-0 w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center mt-0.5",
                                        isBottleneck ? "bg-red-100 text-red-700 dark:text-red-400" : isRework ? "bg-amber-100 text-amber-700 dark:text-amber-400" : "bg-primary/10 text-primary"
                                      )}>
                                        {idx + 1}
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                          <p className="font-semibold text-sm">{step.stepName}</p>
                                          {isBottleneck && (
                                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:text-red-400 font-medium">
                                              <AlertTriangle className="h-2.5 w-2.5" /> Bottleneck
                                            </span>
                                          )}
                                          {isRework && (
                                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:text-amber-400 font-medium">
                                              ↩ Rework
                                            </span>
                                          )}
                                          {isAuto && (
                                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 dark:text-purple-400 font-medium">
                                              <Cpu className="h-2.5 w-2.5" /> Can Automate
                                            </span>
                                          )}
                                          {isManual && !isAuto && (
                                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-muted/50 text-slate-600 font-medium">
                                              Manual
                                            </span>
                                          )}
                                        </div>
                                        {(step.ownerRole || step.swimlane) && (
                                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
                                            <User className="h-3 w-3" />
                                            <span>{[step.swimlane, step.ownerRole].filter(Boolean).join(" · ")}</span>
                                          </div>
                                        )}
                                        {step.description && (
                                          <div className="space-y-1">
                                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">What happens</p>
                                            <p className="text-sm leading-relaxed">{step.description}</p>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {/* System + pain points */}
                                    <div className="flex flex-col gap-2 pl-10">
                                      {step.systemTool && (
                                        <div className="flex items-center gap-2">
                                          <Server className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                          <span className="text-xs text-muted-foreground font-medium">System used:</span>
                                          <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-medium">
                                            {step.systemTool}
                                          </span>
                                        </div>
                                      )}
                                      {!step.systemTool && (
                                        <div className="flex items-center gap-2">
                                          <Server className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0" />
                                          <span className="text-xs text-muted-foreground">No system — done manually</span>
                                        </div>
                                      )}
                                      {step.painPoints && (
                                        <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 rounded-md px-3 py-2">
                                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                                          <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">{step.painPoints}</p>
                                        </div>
                                      )}
                                    </div>

                                    {/* ── Client note ──────────────────────────── */}
                                    <div className="pl-10 pt-1">
                                      {editingNoteStepId === step.id ? (
                                        <div className="space-y-2">
                                          <Textarea
                                            autoFocus
                                            rows={3}
                                            placeholder="Add your note — additional context, corrections or questions for your consultant…"
                                            className="text-xs resize-none"
                                            value={clientNoteTexts[step.id] ?? ""}
                                            onChange={e => setClientNoteTexts(prev => ({ ...prev, [step.id]: e.target.value }))}
                                          />
                                          <div className="flex items-center gap-2">
                                            <Button
                                              size="sm"
                                              className="h-7 text-xs"
                                              disabled={savingNoteStepId === step.id}
                                              onClick={() => saveClientNote(step.id)}
                                            >
                                              {savingNoteStepId === step.id ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Check className="h-3 w-3 mr-1" />}
                                              Save note
                                            </Button>
                                            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setEditingNoteStepId(null); setClientNoteTexts(prev => ({ ...prev, [step.id]: step.clientNotes ?? "" })); }}>Cancel</Button>
                                          </div>
                                        </div>
                                      ) : (step.clientNotes || clientNoteTexts[step.id]) ? (
                                        <div
                                          className="flex items-start gap-2 bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-md px-3 py-2 cursor-pointer group"
                                          onClick={() => setEditingNoteStepId(step.id)}
                                        >
                                          <Info className="h-3.5 w-3.5 text-blue-500 shrink-0 mt-0.5" />
                                          <div className="flex-1 min-w-0">
                                            <p className="text-xs text-blue-800 dark:text-blue-300 leading-relaxed">{step.clientNotes ?? clientNoteTexts[step.id]}</p>
                                            <p className="text-xs text-blue-400 mt-1 group-hover:text-blue-500">Click to edit your note</p>
                                          </div>
                                        </div>
                                      ) : (
                                        <button
                                          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors"
                                          onClick={() => setEditingNoteStepId(step.id)}
                                        >
                                          <Plus className="h-3 w-3" /> Add a note for your consultant
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}

                              {/* Summary stats */}
                              <div className="rounded-lg border bg-muted/20 p-4 grid grid-cols-2 gap-3 text-center">
                                <div>
                                  <p className="text-lg font-bold text-amber-600">{allSteps.filter(s => s.isBottleneck).length}</p>
                                  <p className="text-xs text-muted-foreground">Bottlenecks</p>
                                </div>
                                <div>
                                  <p className="text-lg font-bold text-purple-600">{allSteps.filter(s => s.isAutomationCandidate).length}</p>
                                  <p className="text-xs text-muted-foreground">Steps to Automate</p>
                                </div>
                              </div>
                            </CardContent>
                          )}
                        </Card>
                      );
                    })()}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Custom View Picker Dialog */}
        <Dialog open={showCustomPicker} onOpenChange={setShowCustomPicker}>
          <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><ListFilter className="h-4 w-4" /> Custom View — Pick Steps</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground -mt-1">
              Select individual steps from any process area to build a custom view. Useful when a process spans multiple areas or when steps were captured under the wrong area.
            </p>
            <div className="space-y-3 mt-2">
              {/* Group by area */}
              {[
                { label: "All Steps (unfiltered)", steps: allSteps },
              ].flatMap(() => {
                // Build area groups
                const groups: { name: string; steps: any[] }[] = [];
                const areaMap = new Map<string, any[]>();
                for (const s of allSteps) {
                  const areaName = sessions.find((se: any) => se.id === s.captureSessionId)?.name ?? "Imported / Unassigned";
                  if (!areaMap.has(areaName)) areaMap.set(areaName, []);
                  areaMap.get(areaName)!.push(s);
                }
                areaMap.forEach((steps, name) => groups.push({ name, steps }));
                return groups;
              }).map(group => (
                <div key={group.name}>
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{group.name}</p>
                    <div className="flex gap-2">
                      <button className="text-xs text-primary hover:underline" onClick={() => {
                        setCustomSelectedIds(prev => {
                          const next = new Set(prev);
                          group.steps.forEach(s => next.add(s.id));
                          return next;
                        });
                      }}>All</button>
                      <button className="text-xs text-muted-foreground hover:underline" onClick={() => {
                        setCustomSelectedIds(prev => {
                          const next = new Set(prev);
                          group.steps.forEach(s => next.delete(s.id));
                          return next;
                        });
                      }}>None</button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    {group.steps.map((step: any) => {
                      const selected = customSelectedIds.has(step.id);
                      return (
                        <button
                          key={step.id}
                          onClick={() => setCustomSelectedIds(prev => {
                            const next = new Set(prev);
                            selected ? next.delete(step.id) : next.add(step.id);
                            return next;
                          })}
                          className={cn(
                            "w-full flex items-center gap-2.5 p-2.5 rounded-lg border text-left text-sm transition-colors",
                            selected ? "bg-primary/5 border-primary text-foreground" : "hover:bg-muted border-transparent"
                          )}
                        >
                          <div className={cn(
                            "shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center transition-colors",
                            selected ? "bg-primary border-primary" : "border-muted-foreground/40"
                          )}>
                            {selected && <Check className="h-3 w-3 text-primary-foreground" />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium truncate">{step.stepName}</p>
                            {(step.ownerRole || step.swimlane) && (
                              <p className="text-xs text-muted-foreground">{step.swimlane || step.ownerRole}</p>
                            )}
                          </div>
                          {step.isBottleneck && <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <DialogFooter className="mt-2">
              <div className="flex items-center justify-between w-full gap-3">
                <Button variant="ghost" size="sm" className="text-xs text-muted-foreground"
                  onClick={() => setCustomSelectedIds(new Set())}>
                  Clear all
                </Button>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setShowCustomPicker(false)}>Cancel</Button>
                  <Button onClick={() => {
                    setShowCustomPicker(false);
                    if (customSelectedIds.size > 0) setActiveSessionId(-2);
                  }}>
                    Apply ({customSelectedIds.size} selected)
                  </Button>
                </div>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>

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
                <Input placeholder="e.g. Finance manager approves invoice" value={stepForm.stepName}
                  onChange={e => setStepForm(f => ({ ...f, stepName: e.target.value }))} className="mt-1" autoFocus />
              </div>
              <div>
                <Label>Description</Label>
                <Textarea placeholder="What happens? What triggers it? What does it produce?" value={stepForm.description}
                  onChange={e => setStepForm(f => ({ ...f, description: e.target.value }))} rows={3} className="mt-1 resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Who performs this?</Label>
                  <Input placeholder="e.g. Finance Manager" value={stepForm.ownerRole}
                    onChange={e => setStepForm(f => ({ ...f, ownerRole: e.target.value }))} className="mt-1" />
                </div>
                <div>
                  <Label>System / Tool used</Label>
                  <Input placeholder="e.g. SAP, Outlook, Excel" value={stepForm.systemTool}
                    onChange={e => setStepForm(f => ({ ...f, systemTool: e.target.value }))} className="mt-1" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Classification</Label>
                  <Select value={stepForm.stepClass} onValueChange={v => setStepForm(f => ({ ...f, stepClass: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="value_add">Value Add</SelectItem>
                      <SelectItem value="non_value_add">Non-Value Add</SelectItem>
                      <SelectItem value="necessary_waste">Necessary Waste</SelectItem>
                      <SelectItem value="waste">Waste</SelectItem>
                      <SelectItem value="manual">Manual</SelectItem>
                      <SelectItem value="automated">Automated</SelectItem>
                      <SelectItem value="decision">Decision</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Step Type</Label>
                  <Select value={stepForm.stepType} onValueChange={v => setStepForm(f => ({ ...f, stepType: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="task">Task</SelectItem>
                      <SelectItem value="decision">Decision / Gateway</SelectItem>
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
                  <Input type="number" placeholder="e.g. 15" value={stepForm.handleTimeMinutes}
                    onChange={e => setStepForm(f => ({ ...f, handleTimeMinutes: e.target.value }))} className="mt-1" />
                </div>
                <div>
                  <Label>Department / Swimlane</Label>
                  <Input placeholder="e.g. Finance, Operations" value={stepForm.swimlane}
                    onChange={e => setStepForm(f => ({ ...f, swimlane: e.target.value }))} className="mt-1" />
                </div>
              </div>
              <div>
                <Label>Pain Points / Issues with this step</Label>
                <Textarea placeholder="What goes wrong? What causes delays or errors?" value={stepForm.painPoints}
                  onChange={e => setStepForm(f => ({ ...f, painPoints: e.target.value }))} rows={2} className="mt-1 resize-none" />
              </div>
              {/* Cross-area link */}
              <div className="pt-2 border-t">
                <Label className="flex items-center gap-1.5"><Link2 className="h-3.5 w-3.5" /> Links to another step (cross-area connection)</Label>
                <p className="text-xs text-muted-foreground mt-0.5 mb-1.5">Optional — shows a connection arrow in the process map to a step in a different area.</p>
                <Select
                  value={stepForm.linkedStepId || "none"}
                  onValueChange={v => setStepForm(f => ({ ...f, linkedStepId: v === "none" ? "" : v }))}
                >
                  <SelectTrigger><SelectValue placeholder="No cross-area link" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No cross-area link</SelectItem>
                    {allSteps
                      .filter(s => !editingStep || s.id !== editingStep.id)
                      .map(s => (
                        <SelectItem key={s.id} value={s.id.toString()}>
                          {s.stepName}{s.swimlane ? ` (${s.swimlane})` : s.ownerRole ? ` (${s.ownerRole})` : ""}
                        </SelectItem>
                      ))
                    }
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-3 pt-2 border-t">
                <p className="text-sm font-medium text-muted-foreground">Flags</p>
                {[
                  { key: "isBottleneck", label: "This step is a bottleneck", desc: "It causes delays or queues" },
                  { key: "isRework", label: "Involves rework or corrections", desc: "Things often need to be redone" },
                  { key: "isAutomationCandidate", label: "Could be automated", desc: "Repetitive, rule-based, high volume" },
                ].map(({ key, label, desc }) => (
                  <div key={key} className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm">{label}</p>
                      <p className="text-xs text-muted-foreground">{desc}</p>
                    </div>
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

        {/* ── Batch Import Review Dialog ───────────────────────────────────── */}
        {batchPreview && (() => {
          const allNew = batchPreview.files.flatMap(f => f.newItems.map(item => ({ ...item, previewId: f.previewId, fileName: f.fileName })));
          const allMatches = batchPreview.files.flatMap(f => f.matches.map(m => ({ ...m, previewId: f.previewId, fileName: f.fileName })));
          const acceptedNew = allNew.filter(item => !excludedNewSteps.has(`${item.previewId}||${item.stepName}`));
          const acceptedMatches = allMatches.filter(m => !disputedMatchIds.has(`${m.previewId}||${m.existingId}`));
          const disputedAsNew = allMatches.filter(m => disputedMatchIds.has(`${m.previewId}||${m.existingId}`));
          const totalWillAdd = acceptedNew.length + disputedAsNew.length;
          const totalWillUpdate = acceptedMatches.length;

          const toggleNew = (previewId: string, stepName: string) => {
            const key = `${previewId}||${stepName}`;
            setExcludedNewSteps(prev => {
              const next = new Set(prev);
              next.has(key) ? next.delete(key) : next.add(key);
              return next;
            });
          };
          const toggleMatch = (previewId: string, existingId: number) => {
            const key = `${previewId}||${existingId}`;
            setDisputedMatchIds(prev => {
              const next = new Set(prev);
              next.has(key) ? next.delete(key) : next.add(key);
              return next;
            });
          };

          return (
            <Dialog open onOpenChange={open => { if (!open && !applyingImport) setBatchPreview(null); }}>
              <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                    Review import — {batchPreview.files.length} {batchPreview.files.length === 1 ? "file" : "files"}
                  </DialogTitle>
                  <DialogDescription>
                    We've analysed your data and matched it against your existing process. Review each item below — untick anything you don't want to add, or change how matched steps are handled.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-5">
                  {/* Summary bar */}
                  <div className="grid grid-cols-3 gap-3 text-center">
                    {[
                      { label: "Will be added", value: totalWillAdd, cls: "text-primary" },
                      { label: "Will update existing", value: totalWillUpdate, cls: "text-amber-600" },
                      { label: "Files processed", value: batchPreview.files.length, cls: "text-muted-foreground" },
                    ].map(s => (
                      <div key={s.label} className="rounded-lg border p-3">
                        <p className={cn("text-xl font-bold", s.cls)}>{s.value}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>

                  {/* New steps — with per-item checkboxes */}
                  {allNew.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold">New steps to add ({acceptedNew.length} of {allNew.length} selected)</p>
                        <button
                          className="text-xs text-primary underline underline-offset-2"
                          onClick={() => {
                            const allKeys = allNew.map(i => `${i.previewId}||${i.stepName}`);
                            const allExcluded = allKeys.every(k => excludedNewSteps.has(k));
                            setExcludedNewSteps(allExcluded ? new Set() : new Set(allKeys));
                          }}
                        >
                          {allNew.every(i => excludedNewSteps.has(`${i.previewId}||${i.stepName}`)) ? "Select all" : "Deselect all"}
                        </button>
                      </div>
                      <div className="rounded-lg border divide-y text-sm max-h-52 overflow-y-auto">
                        {allNew.map((item, i) => {
                          const key = `${item.previewId}||${item.stepName}`;
                          const excluded = excludedNewSteps.has(key);
                          return (
                            <label key={i} className={cn("flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-muted/40 transition-colors", excluded && "opacity-50")}>
                              <input type="checkbox" checked={!excluded} onChange={() => toggleNew(item.previewId, item.stepName)} className="accent-primary shrink-0" />
                              <span className="flex-1 truncate">{item.stepName.charAt(0).toUpperCase() + item.stepName.slice(1)}</span>
                              {batchPreview.files.length > 1 && (
                                <span className="text-xs text-muted-foreground shrink-0 truncate max-w-[120px]">{item.fileName}</span>
                              )}
                              {item.objectType && item.objectType !== "process_step" && (
                                <span className={cn("px-1.5 py-0.5 rounded text-xs font-medium shrink-0",
                                  item.objectType === "issue_signal" ? "bg-red-100 text-red-700 dark:text-red-400" :
                                  item.objectType === "change_observation" ? "bg-sky-100 text-sky-700" :
                                  "bg-slate-100 dark:bg-muted/50 text-slate-500"
                                )}>
                                  {item.objectType === "issue_signal" ? "Issue" : item.objectType === "change_observation" ? "Change" : item.objectType}
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Matched steps — with dispute toggle */}
                  {allMatches.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                        Matched existing steps — decide what to do with each
                      </p>
                      <p className="text-xs text-muted-foreground -mt-1">
                        The system thinks these incoming steps are the same as ones already in your model. If it's wrong, choose "Add as new" to create a separate entry.
                      </p>
                      <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 divide-y divide-amber-100">
                        {allMatches.map((m, i) => {
                          const disputed = disputedMatchIds.has(`${m.previewId}||${m.existingId}`);
                          return (
                            <div key={i} className="px-3 py-2.5 space-y-1.5">
                              <div className="flex items-start gap-2 flex-wrap">
                                <div className="flex-1 min-w-0">
                                  <span className="text-xs font-medium text-foreground">{m.existingName.charAt(0).toUpperCase() + m.existingName.slice(1)}</span>
                                  {m.incomingName !== m.existingName && (
                                    <span className="text-xs text-muted-foreground ml-1.5">← "{m.incomingName}"</span>
                                  )}
                                </div>
                                <span className={cn("text-xs px-1.5 py-0.5 rounded font-medium shrink-0",
                                  m.matchMethod === "exact_canonical" ? "bg-green-100 text-green-700 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:text-amber-400"
                                )}>
                                  {m.confidence}% match
                                </span>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => disputed && toggleMatch(m.previewId, m.existingId)}
                                  className={cn("text-xs px-2.5 py-1 rounded border transition-colors",
                                    !disputed ? "bg-primary text-white border-primary" : "bg-white dark:bg-card text-muted-foreground border-border hover:border-primary/50"
                                  )}
                                >Update existing</button>
                                <button
                                  onClick={() => !disputed && toggleMatch(m.previewId, m.existingId)}
                                  className={cn("text-xs px-2.5 py-1 rounded border transition-colors",
                                    disputed ? "bg-primary text-white border-primary" : "bg-white dark:bg-card text-muted-foreground border-border hover:border-primary/50"
                                  )}
                                >Add as new</button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {allNew.length === 0 && allMatches.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-4 border rounded-lg">
                      No new or matching process steps were found. Your model may already be up to date, or the files may not contain process data.
                    </p>
                  )}
                </div>

                <DialogFooter className="mt-2">
                  <Button variant="ghost" onClick={() => setBatchPreview(null)} disabled={applyingImport}>Cancel</Button>
                  <Button onClick={applyBatchImport} disabled={applyingImport || (totalWillAdd === 0 && totalWillUpdate === 0)} className="gap-2">
                    {applyingImport
                      ? <><Loader2 className="h-4 w-4 animate-spin" />Applying...</>
                      : <><CheckCircle2 className="h-4 w-4" />Confirm &amp; apply ({totalWillAdd + totalWillUpdate})</>
                    }
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          );
        })()}
      </div>
    </PortalEngagementLayout>
  );
}
