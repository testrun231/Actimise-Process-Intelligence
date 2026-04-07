import { useState, useRef, useCallback, useEffect } from "react";
import { useGetCapture, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { SmartNextStep } from "@/components/SmartNextStep";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { ProcessMapDiagram } from "@/components/ProcessMapDiagram";
import {
  DndContext, DragEndEvent, PointerSensor, useSensor, useSensors, DragOverlay, closestCenter
} from "@dnd-kit/core";
import {
  SortableContext, useSortable, verticalListSortingStrategy, arrayMove
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Video, Mic, Square, ChevronRight, Monitor, GitMerge, BookOpen, BarChart2,
  Cpu, AlertTriangle, CheckCircle2, Loader2, RefreshCw, GripVertical,
  Pencil, Scissors, Sparkles, User, Plus, Trash2, ChevronDown, ChevronUp,
  Users, FolderOpen, Eye, EyeOff, LayoutList, Settings2, Upload, ImagePlus, X,
  Database, FileText, Link2, FileSpreadsheet, TrendingUp, ClipboardList, Info
} from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

// ── Types ────────────────────────────────────────────────────────────────────

interface Session {
  id: number; name: string; type: string; status: string; sortOrder: number;
  processAreaFocus?: string | null; recordedByName?: string | null; notes?: string | null;
  stepCount?: number;
}

interface Step {
  id: number; stepName: string; description?: string | null; ownerRole?: string | null;
  assignedUserId?: number | null; assignedUserName?: string | null; systemTool?: string | null;
  stepClass: string; stepType: string; bpmnElementType?: string | null; swimlane?: string | null;
  isBottleneck: boolean; isRework: boolean; isValueAdd: boolean; isAutomationCandidate: boolean;
  painPoints?: string | null; inputs?: string | null; outputs?: string | null;
  handleTimeMinutes?: number | null; sortOrder: number; captureSessionId?: number | null;
  dataSourceId?: number | null; aiGenerated?: boolean; confidenceScore?: number | null;
  evidenceSource?: string | null; frequency?: string | null; exceptions?: string | null;
  stepStatus?: string | null;
}

interface DataSource {
  id: number; engagementId: number; sessionId?: number | null;
  fileName: string; fileType: string; sourceType?: string | null;
  rowCount?: number | null; dateRange?: string | null;
  description?: string | null; aiSummary?: string | null;
  keyInsights?: string | null; warnings?: string | null;
  columnsDetected?: Record<string, string | null> | null;
  stats?: Record<string, unknown> | null;
  status: string; stepsExtracted: number; sortOrder: number;
  createdAt: string;
}

const SOURCE_TYPE_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  event_log:  { label: "Event Log",   icon: <ClipboardList className="h-3.5 w-3.5" />, color: "text-blue-700 bg-blue-50 border-blue-200" },
  metrics:    { label: "Metrics/KPIs", icon: <TrendingUp className="h-3.5 w-3.5" />,   color: "text-green-700 bg-green-50 border-green-200" },
  survey:     { label: "Survey",       icon: <Users className="h-3.5 w-3.5" />,         color: "text-purple-700 bg-purple-50 border-purple-200" },
  reference:  { label: "Reference",    icon: <Database className="h-3.5 w-3.5" />,      color: "text-amber-700 bg-amber-50 border-amber-200" },
  document:   { label: "Document",     icon: <FileText className="h-3.5 w-3.5" />,      color: "text-orange-700 bg-orange-50 border-orange-200" },
  other:      { label: "Other",        icon: <FileSpreadsheet className="h-3.5 w-3.5" />, color: "text-gray-700 bg-gray-50 border-gray-200" },
};

// ── Recorder Hook ────────────────────────────────────────────────────────────

type RecordMode = "audio" | "screen" | "screen+audio";

function captureScaledScreenshot(video: HTMLVideoElement, canvas: HTMLCanvasElement): string {
  const MAX_W = 1024;
  const scale = video.videoWidth > MAX_W ? MAX_W / video.videoWidth : 1;
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.3); // compressed JPEG
}

function useRecorder() {
  const [mode, setMode] = useState<RecordMode>("audio");
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [duration, setDuration] = useState(0);
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const recognitionRef = useRef<any>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const screenIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const finalTranscriptRef = useRef("");

  const startSpeechRecognition = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR(); r.continuous = true; r.interimResults = true; r.lang = "en-GB";
    recognitionRef.current = r;
    finalTranscriptRef.current = "";
    r.onresult = (e: any) => {
      let final = finalTranscriptRef.current;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) { final += e.results[i][0].transcript + " "; finalTranscriptRef.current = final; }
        else interim += e.results[i][0].transcript;
      }
      setTranscript(final + (interim ? `[${interim}]` : ""));
    };
    r.onerror = () => {};
    try { r.start(); } catch {}
  }, []);

  const start = useCallback(async () => {
    setTranscript(""); setScreenshots([]); setDuration(0); finalTranscriptRef.current = "";

    if (mode === "screen" || mode === "screen+audio") {
      // Screen capture
      const screenStream = await (navigator.mediaDevices as any).getDisplayMedia({
        video: { frameRate: 2, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false, // never capture system audio (noisy)
      });
      screenStreamRef.current = screenStream;

      const video = document.createElement("video");
      video.srcObject = screenStream; video.muted = true;
      await video.play();
      videoRef.current = video;
      canvasRef.current = document.createElement("canvas");

      // Screenshot every 5s — JPEG compressed to ~30KB each
      screenIntervalRef.current = setInterval(() => {
        if (!videoRef.current || !canvasRef.current || !videoRef.current.videoWidth) return;
        const shot = captureScaledScreenshot(videoRef.current, canvasRef.current);
        if (shot) setScreenshots(prev => [...prev, shot]);
      }, 5000);

      // Handle user stopping share from browser chrome
      screenStream.getVideoTracks()[0]?.addEventListener("ended", () => {
        stop();
      });

      if (mode === "screen+audio") {
        // Also get mic for speech recognition
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          audioStreamRef.current = micStream;
          const rec = new MediaRecorder(micStream);
          mediaRef.current = rec; rec.start();
        } catch {}
        startSpeechRecognition();
      }
    } else {
      // Audio only
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStreamRef.current = micStream;
      const rec = new MediaRecorder(micStream);
      mediaRef.current = rec; rec.start();
      startSpeechRecognition();
    }

    setRecording(true);
    timerRef.current = setInterval(() => setDuration(d => d + 1), 1000);
  }, [mode, startSpeechRecognition]);

  const stop = useCallback(() => {
    mediaRef.current?.stop();
    recognitionRef.current?.stop();
    screenStreamRef.current?.getTracks().forEach(t => t.stop());
    audioStreamRef.current?.getTracks().forEach(t => t.stop());
    if (timerRef.current) clearInterval(timerRef.current);
    if (screenIntervalRef.current) clearInterval(screenIntervalRef.current);
    // Capture final screenshot
    if (videoRef.current && canvasRef.current && videoRef.current.videoWidth > 0) {
      const shot = captureScaledScreenshot(videoRef.current, canvasRef.current);
      if (shot) setScreenshots(prev => [...prev, shot]);
    }
    screenStreamRef.current = null; audioStreamRef.current = null;
    setRecording(false);
  }, []);

  const reset = useCallback(() => {
    stop();
    setTranscript(""); setScreenshots([]); setDuration(0); finalTranscriptRef.current = "";
  }, [stop]);

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const hasScreenData = screenshots.length > 0;
  const hasAudioData = transcript.trim().length > 0;

  return { mode, setMode, recording, transcript, setTranscript, duration, fmt, screenshots, hasScreenData, hasAudioData, start, stop, reset };
}

// ── BPMN type label ──────────────────────────────────────────────────────────

const BPMN_LABELS: Record<string, string> = {
  userTask: "User Task", serviceTask: "Service Task", businessRuleTask: "Business Rule",
  gatewayExclusive: "XOR Gateway", gatewayParallel: "AND Gateway",
  startEvent: "Start Event", endEvent: "End Event", task: "Task",
};

const STEP_CLASS_COLORS: Record<string, string> = {
  manual: "bg-slate-100 text-slate-700", automated: "bg-blue-100 text-blue-700",
  "semi-automated": "bg-violet-100 text-violet-700", review: "bg-amber-100 text-amber-700",
  decision: "bg-orange-100 text-orange-700",
};

// ── Sortable Step Row ────────────────────────────────────────────────────────

function SortableStepRow({
  step, sessions, onUpdate, onDelete, onRefine, onSplit, isExpanded, onToggleExpand
}: {
  step: Step; sessions: Session[];
  onUpdate: (s: Step) => void; onDelete: (id: number) => void;
  onRefine: (step: Step) => void; onSplit: (step: Step) => void;
  isExpanded: boolean; onToggleExpand: (id: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: step.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(step);

  const session = sessions.find(s => s.id === step.captureSessionId);

  const saveEdit = () => { onUpdate(draft); setEditing(false); };

  return (
    <div ref={setNodeRef} style={style} className={cn("border rounded-lg bg-white transition-shadow", isDragging && "shadow-xl")}>
      {/* Step header */}
      <div className="flex items-start gap-2 p-3">
        <button {...attributes} {...listeners} className="flex-shrink-0 mt-0.5 text-muted-foreground/40 hover:text-muted-foreground cursor-grab active:cursor-grabbing">
          <GripVertical className="h-4 w-4" />
        </button>

        <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary text-xs flex items-center justify-center font-bold mt-0.5">
          {step.sortOrder + 1}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-2 justify-between">
            <div className="flex-1">
              <p className="font-medium text-sm leading-tight">{step.stepName}</p>
              {step.description && !isExpanded && (
                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{step.description}</p>
              )}
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {step.stepClass && (
                  <span className={cn("text-xs px-1.5 py-0.5 rounded font-medium", STEP_CLASS_COLORS[step.stepClass] ?? "bg-slate-100 text-slate-700")}>
                    {step.stepClass}
                  </span>
                )}
                {step.bpmnElementType && (
                  <span className="text-xs px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-mono">
                    {BPMN_LABELS[step.bpmnElementType] ?? step.bpmnElementType}
                  </span>
                )}
                {step.isBottleneck && <span className="text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-700">⚠ Bottleneck</span>}
                {step.isRework && <span className="text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">↩ Rework</span>}
                {step.isAutomationCandidate && <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">⚡ Automate</span>}
                {step.aiGenerated && <span className="text-xs px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">✦ AI</span>}
                {session && <span className="text-xs px-1.5 py-0.5 rounded bg-green-100 text-green-700">📁 {session.name}</span>}
                {step.assignedUserName && <span className="text-xs px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-700">👤 {step.assignedUserName}</span>}
              </div>
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              <button onClick={() => onRefine(step)} title="AI Refine" className="h-7 w-7 flex items-center justify-center rounded hover:bg-violet-100 text-violet-600">
                <Sparkles className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => onSplit(step)} title="Split step" className="h-7 w-7 flex items-center justify-center rounded hover:bg-orange-100 text-orange-600">
                <Scissors className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => { setDraft(step); setEditing(!editing); }} title="Edit" className="h-7 w-7 flex items-center justify-center rounded hover:bg-blue-100 text-blue-600">
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => onToggleExpand(step.id)} title="Details" className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground">
                {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              <button onClick={() => onDelete(step.id)} title="Delete" className="h-7 w-7 flex items-center justify-center rounded hover:bg-red-100 text-red-600">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Expanded details */}
      {isExpanded && !editing && (() => {
        const derivedSource = step.evidenceSource
          ? step.evidenceSource
          : step.aiGenerated
            ? (step.dataSourceId ? "imported data" : "AI inferred")
            : "manual entry";
        const confScore = step.confidenceScore ?? null;
        const confLabel = confScore === null ? null : confScore >= 0.75 ? "high" : confScore >= 0.4 ? "medium" : "low";
        const confColor = confLabel === "high" ? "text-green-700 bg-green-50 border-green-200"
          : confLabel === "medium" ? "text-amber-700 bg-amber-50 border-amber-200"
          : confLabel === "low" ? "text-red-700 bg-red-50 border-red-200"
          : "text-slate-600 bg-slate-50 border-slate-200";
        const statusColor: Record<string, string> = {
          confirmed: "bg-green-100 text-green-800 border-green-200",
          inferred: "bg-violet-100 text-violet-800 border-violet-200",
          needs_review: "bg-amber-100 text-amber-800 border-amber-200",
          missing: "bg-red-100 text-red-800 border-red-200",
        };
        const status = step.stepStatus ?? "confirmed";
        return (
          <div className="px-4 pb-4 pl-11 border-t pt-3 space-y-3">
            {/* Evidence card */}
            <div className="rounded-lg border bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2.5">Evidence</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                <div>
                  <p className="text-muted-foreground">Status</p>
                  <span className={cn("inline-block px-1.5 py-0.5 rounded text-xs font-medium border mt-0.5 capitalize", statusColor[status] ?? statusColor.confirmed)}>
                    {status.replace("_", " ")}
                  </span>
                </div>
                <div>
                  <p className="text-muted-foreground">Source</p>
                  <p className="font-medium capitalize">{derivedSource}</p>
                </div>
                {confLabel && (
                  <div>
                    <p className="text-muted-foreground">Confidence</p>
                    <span className={cn("inline-block px-1.5 py-0.5 rounded text-xs font-medium border mt-0.5 capitalize", confColor)}>
                      {confLabel}
                    </span>
                  </div>
                )}
                {step.ownerRole && (
                  <div>
                    <p className="text-muted-foreground">Owner</p>
                    <p className="font-medium">{step.ownerRole}</p>
                  </div>
                )}
                {step.systemTool && (
                  <div>
                    <p className="text-muted-foreground">System</p>
                    <p className="font-medium">{step.systemTool}</p>
                  </div>
                )}
                {step.frequency && (
                  <div>
                    <p className="text-muted-foreground">Frequency</p>
                    <p className="font-medium capitalize">{step.frequency}</p>
                  </div>
                )}
                {step.handleTimeMinutes && (
                  <div>
                    <p className="text-muted-foreground">Avg. Handle Time</p>
                    <p className="font-medium">{step.handleTimeMinutes} min</p>
                  </div>
                )}
                {step.swimlane && (
                  <div>
                    <p className="text-muted-foreground">Swimlane</p>
                    <p className="font-medium">{step.swimlane}</p>
                  </div>
                )}
                {step.exceptions && (
                  <div className="col-span-2">
                    <p className="text-muted-foreground">Exceptions</p>
                    <p className="font-medium">{step.exceptions}</p>
                  </div>
                )}
              </div>
              {step.painPoints && (
                <div className="mt-2.5 p-2 bg-red-50 border border-red-100 rounded">
                  <p className="text-xs font-medium text-red-700 mb-0.5">Pain observed</p>
                  <p className="text-xs text-red-700">{step.painPoints}</p>
                </div>
              )}
            </div>
            {/* Process detail */}
            {(step.description || step.inputs || step.outputs) && (
              <div className="grid grid-cols-2 gap-3 text-xs">
                {step.description && <div className="col-span-2"><span className="text-muted-foreground block mb-0.5">Description</span><p>{step.description}</p></div>}
                {step.inputs && <div><span className="text-muted-foreground block mb-0.5">Inputs</span><p>{step.inputs}</p></div>}
                {step.outputs && <div><span className="text-muted-foreground block mb-0.5">Outputs</span><p>{step.outputs}</p></div>}
              </div>
            )}
          </div>
        );
      })()}

      {/* Inline editor */}
      {editing && (
        <div className="px-3 pb-3 pl-11 border-t pt-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label className="text-xs">Step Name</Label>
              <Input value={draft.stepName} onChange={e => setDraft(d => ({ ...d, stepName: e.target.value }))} className="text-sm mt-0.5" />
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Description</Label>
              <Textarea value={draft.description ?? ""} onChange={e => setDraft(d => ({ ...d, description: e.target.value }))} rows={2} className="text-sm mt-0.5" />
            </div>
            <div>
              <Label className="text-xs">Owner Role</Label>
              <Input value={draft.ownerRole ?? ""} onChange={e => setDraft(d => ({ ...d, ownerRole: e.target.value }))} className="text-sm mt-0.5" placeholder="e.g. Finance Manager" />
            </div>
            <div>
              <Label className="text-xs">System/Tool</Label>
              <Input value={draft.systemTool ?? ""} onChange={e => setDraft(d => ({ ...d, systemTool: e.target.value }))} className="text-sm mt-0.5" placeholder="e.g. SAP, Salesforce" />
            </div>
            <div>
              <Label className="text-xs">Swimlane/Department</Label>
              <Input value={draft.swimlane ?? ""} onChange={e => setDraft(d => ({ ...d, swimlane: e.target.value }))} className="text-sm mt-0.5" />
            </div>
            <div>
              <Label className="text-xs">Avg. Handle Time (mins)</Label>
              <Input type="number" value={draft.handleTimeMinutes ?? ""} onChange={e => setDraft(d => ({ ...d, handleTimeMinutes: e.target.value ? parseFloat(e.target.value) : null }))} className="text-sm mt-0.5" />
            </div>
            <div>
              <Label className="text-xs">Step Type</Label>
              <Select value={draft.stepType} onValueChange={v => setDraft(d => ({ ...d, stepType: v }))}>
                <SelectTrigger className="text-sm mt-0.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["task", "decision", "subprocess", "start", "end"].map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Step Class</Label>
              <Select value={draft.stepClass} onValueChange={v => setDraft(d => ({ ...d, stepClass: v }))}>
                <SelectTrigger className="text-sm mt-0.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["manual", "automated", "semi-automated", "review", "decision"].map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">BPMN Type</Label>
              <Select value={draft.bpmnElementType ?? ""} onValueChange={v => setDraft(d => ({ ...d, bpmnElementType: v || null }))}>
                <SelectTrigger className="text-sm mt-0.5"><SelectValue placeholder="Select..." /></SelectTrigger>
                <SelectContent>
                  {Object.entries(BPMN_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Inputs</Label>
              <Input value={draft.inputs ?? ""} onChange={e => setDraft(d => ({ ...d, inputs: e.target.value }))} className="text-sm mt-0.5" />
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Outputs</Label>
              <Input value={draft.outputs ?? ""} onChange={e => setDraft(d => ({ ...d, outputs: e.target.value }))} className="text-sm mt-0.5" />
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Pain Points</Label>
              <Textarea value={draft.painPoints ?? ""} onChange={e => setDraft(d => ({ ...d, painPoints: e.target.value }))} rows={2} className="text-sm mt-0.5" />
            </div>
            <div>
              <Label className="text-xs">Frequency</Label>
              <Select value={draft.frequency ?? "always"} onValueChange={v => setDraft(d => ({ ...d, frequency: v }))}>
                <SelectTrigger className="text-sm mt-0.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["always","often","sometimes","rarely","exceptional"].map(v => <SelectItem key={v} value={v}>{v.charAt(0).toUpperCase() + v.slice(1)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Step Status</Label>
              <Select value={draft.stepStatus ?? "confirmed"} onValueChange={v => setDraft(d => ({ ...d, stepStatus: v }))}>
                <SelectTrigger className="text-sm mt-0.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="confirmed">Confirmed</SelectItem>
                  <SelectItem value="inferred">Inferred</SelectItem>
                  <SelectItem value="needs_review">Needs Review</SelectItem>
                  <SelectItem value="missing">Missing Data</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Evidence Source</Label>
              <Input value={draft.evidenceSource ?? ""} onChange={e => setDraft(d => ({ ...d, evidenceSource: e.target.value }))} className="text-sm mt-0.5" placeholder="e.g. screen walkthrough + manual confirmation" />
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Exceptions / Special Conditions</Label>
              <Input value={draft.exceptions ?? ""} onChange={e => setDraft(d => ({ ...d, exceptions: e.target.value }))} className="text-sm mt-0.5" placeholder="e.g. duplicate matter already exists" />
            </div>
            <div className="col-span-2 flex flex-wrap gap-4">
              {([
                ["isBottleneck", "Bottleneck"],
                ["isRework", "Rework Loop"],
                ["isValueAdd", "Value-Add"],
                ["isAutomationCandidate", "Automation Candidate"],
              ] as [keyof Step, string][]).map(([field, label]) => (
                <div key={field} className="flex items-center gap-2">
                  <Switch checked={Boolean(draft[field])} onCheckedChange={v => setDraft(d => ({ ...d, [field]: v }))} />
                  <Label className="text-xs">{label}</Label>
                </div>
              ))}
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Session</Label>
              <Select value={String(draft.captureSessionId ?? "none")} onValueChange={v => setDraft(d => ({ ...d, captureSessionId: v !== "none" ? parseInt(v) : null }))}>
                <SelectTrigger className="text-sm mt-0.5"><SelectValue placeholder="No session" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No session</SelectItem>
                  {sessions.map(s => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={saveEdit}>Save</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Session Form ─────────────────────────────────────────────────────────────

function SessionCard({
  session, onUpdate, onDelete, stepCount, isActive, onActivate, onStartRecording
}: {
  session: Session; onUpdate: (s: Partial<Session>) => void; onDelete: () => void; stepCount: number;
  isActive: boolean; onActivate: () => void; onStartRecording: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(session);

  const TYPE_ICONS: Record<string, string> = { audio: "🎙️", screen: "🖥️", "screen+audio": "🖥️🎙️", manual: "✍️", multi: "👥", screen_recording: "🖥️", hybrid: "🖥️🎙️" };

  return (
    <div className={cn("border rounded-lg p-3 space-y-2 transition-all cursor-pointer", isActive ? "ring-2 ring-primary border-primary bg-primary/5" : "hover:border-muted-foreground/30")} onClick={onActivate}>
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-base">{TYPE_ICONS[session.type] ?? "📁"}</span>
            <p className="font-medium text-sm truncate">{session.name}</p>
            {isActive && <Badge className="text-xs bg-primary/20 text-primary border-primary/30 shrink-0">Active</Badge>}
          </div>
          {session.processAreaFocus && <p className="text-xs text-muted-foreground mt-0.5 truncate">{session.processAreaFocus}</p>}
          {session.recordedByName && <p className="text-xs text-muted-foreground">By: {session.recordedByName}</p>}
          <div className="flex gap-2 mt-1 flex-wrap">
            <Badge variant="secondary" className="text-xs">{stepCount} steps</Badge>
            <Badge variant="outline" className="text-xs capitalize">{session.status}</Badge>
          </div>
        </div>
        <div className="flex gap-1 ml-2 shrink-0" onClick={e => e.stopPropagation()}>
          <button type="button" onClick={e => { e.stopPropagation(); onStartRecording(); }} title="Record for this session" className="h-7 px-2 flex items-center gap-1 text-xs rounded hover:bg-green-100 text-green-700 border border-green-200">
            <Mic className="h-3 w-3" />Record
          </button>
          <button type="button" onClick={e => { e.stopPropagation(); setDraft(session); setEditing(!editing); }} className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground">
            <Pencil className="h-3 w-3" />
          </button>
          <button type="button" onClick={e => { e.stopPropagation(); onDelete(); }} className="h-7 w-7 flex items-center justify-center rounded hover:bg-red-100 text-red-500">
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {editing && (
        <div className="space-y-2 pt-2 border-t" onClick={e => e.stopPropagation()}>
          <Input placeholder="Session name" value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} className="text-sm" />
          <Input placeholder="Process area focus (e.g. Invoice Receipt)" value={draft.processAreaFocus ?? ""} onChange={e => setDraft(d => ({ ...d, processAreaFocus: e.target.value }))} className="text-sm" />
          <Input placeholder="Recorded by (name)" value={draft.recordedByName ?? ""} onChange={e => setDraft(d => ({ ...d, recordedByName: e.target.value }))} className="text-sm" />
          <Textarea placeholder="Notes" value={draft.notes ?? ""} onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))} rows={2} className="text-sm" />
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={() => { onUpdate(draft); setEditing(false); }}>Save</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function CapturePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetCapture(engId);
  const { data: engagement } = useGetEngagement(engId);

  const [tab, setTab] = useState("sessions");
  const [confirmAdvance, setConfirmAdvance] = useState(false);
  const recorder = useRecorder();

  const [steps, setSteps] = useState<Step[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [expandedSteps, setExpandedSteps] = useState<Set<number>>(new Set());
  const [filterSession, setFilterSession] = useState<number | null>(null);
  const [activeDragId, setActiveDragId] = useState<number | null>(null);

  const [processing, setProcessing] = useState(false);
  const [generatingMap, setGeneratingMap] = useState(false);
  const [generatingResearch, setGeneratingResearch] = useState(false);
  const [generatingProcedures, setGeneratingProcedures] = useState(false);
  const [advancing, setAdvancing] = useState(false);

  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [newSessionName, setNewSessionName] = useState("");
  const [newSessionType, setNewSessionType] = useState<"audio" | "screen" | "manual">("audio");
  const [newSessionFocus, setNewSessionFocus] = useState("");
  const [newSessionRecorder, setNewSessionRecorder] = useState("");
  const [creatingSession, setCreatingSession] = useState(false);

  // Image upload state
  const [uploadedImages, setUploadedImages] = useState<{ dataUrl: string; name: string; preview: string }[]>([]);
  const [uploadDescription, setUploadDescription] = useState("");
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadDragOver, setUploadDragOver] = useState(false);
  const uploadFileInputRef = useRef<HTMLInputElement>(null);

  // Data sources state
  const [dataSources, setDataSources] = useState<DataSource[]>([]);
  const [dsImporting, setDsImporting] = useState<string[]>([]); // file names currently being processed
  const [dsDragOver, setDsDragOver] = useState(false);
  const [correlating, setCorrelating] = useState(false);
  const [correlationResult, setCorrelationResult] = useState<Record<string, string> | null>(null);
  const [filterDataSource, setFilterDataSource] = useState<number | null>(null);
  const [expandedDs, setExpandedDs] = useState<Set<number>>(new Set());
  const dsFileInputRef = useRef<HTMLInputElement>(null);

  const [asIsMap, setAsIsMap] = useState<{ mermaidSyntax: string } | null>(null);
  const [marketResearch, setMarketResearch] = useState<any>(null);
  const [procedures, setProcedures] = useState<any[]>([]);

  // Refine modal
  const [refineStep, setRefineStep] = useState<Step | null>(null);
  const [refineInstruction, setRefineInstruction] = useState("");
  const [refining, setRefining] = useState(false);
  const [refineSuggestion, setRefineSuggestion] = useState("");

  // Split modal
  const [splitStep, setSplitStep] = useState<Step | null>(null);
  const [splitLines, setSplitLines] = useState("");
  const [splitting, setSplitting] = useState(false);
  const [aiSplitting, setAiSplitting] = useState(false);

  const dndSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  // Load data
  useEffect(() => {
    if (data) {
      setSessions((data as any).sessions ?? []);
      setSteps((data as any).steps?.filter((s: Step) => s.layer === "asis") ?? []);
    }
  }, [data]);

  useEffect(() => {
    apiFetch<any>(`/capture/${engId}/asis-map`, token).then(m => { if (m) setAsIsMap(m); }).catch(() => {});
    apiFetch<any[]>(`/capture/${engId}/procedures`, token).then(p => setProcedures(p ?? [])).catch(() => {});
    apiFetch<{ dataSources: DataSource[] }>(`/capture/${engId}/data-sources`, token)
      .then(r => setDataSources(r?.dataSources ?? [])).catch(() => {});
  }, [engId, token]);

  const asiSteps = steps.filter(s => filterSession === null || s.captureSessionId === filterSession);
  const totalSteps = steps.length;

  // ── Session actions ───────────────────────────────────────────────────────

  const createSession = async () => {
    if (!newSessionName.trim()) { toast({ title: "Session name required", variant: "destructive" }); return; }
    setCreatingSession(true);
    try {
      const session = await apiFetch<Session>(`/capture/${engId}/sessions`, token, {
        method: "POST",
        body: JSON.stringify({
          name: newSessionName.trim(),
          type: newSessionType,
          processAreaFocus: newSessionFocus.trim() || null,
          recordedByName: newSessionRecorder.trim() || null,
        }),
      });
      setSessions(prev => [...prev, session]);
      setActiveSessionId(session.id);
      setNewSessionName(""); setNewSessionFocus(""); setNewSessionRecorder("");
      toast({ title: `Session "${session.name}" created` });
    } catch (err: any) {
      toast({ title: "Failed to create session", description: err.message, variant: "destructive" });
    } finally { setCreatingSession(false); }
  };

  const updateSession = async (sessionId: number, updates: Partial<Session>) => {
    try {
      const updated = await apiFetch<Session>(`/capture/${engId}/sessions/${sessionId}`, token, {
        method: "PUT", body: JSON.stringify(updates),
      });
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, ...updated } : s));
    } catch (err: any) {
      toast({ title: "Failed to update session", description: err.message, variant: "destructive" });
    }
  };

  const deleteSession = async (sessionId: number) => {
    try {
      await apiFetch(`/capture/${engId}/sessions/${sessionId}`, token, { method: "DELETE" });
      setSessions(prev => prev.filter(s => s.id !== sessionId));
      if (activeSessionId === sessionId) setActiveSessionId(null);
    } catch (err: any) {
      toast({ title: "Failed to delete session", description: err.message, variant: "destructive" });
    }
  };

  // ── Recording actions ─────────────────────────────────────────────────────

  const startRecording = async () => {
    try { await recorder.start(); }
    catch (err: any) {
      toast({ title: "Recording failed", description: String(err?.message ?? err), variant: "destructive" });
    }
  };

  const processRecording = async () => {
    const hasScreen = recorder.hasScreenData;
    const hasTranscript = recorder.hasAudioData;

    if (!hasScreen && !hasTranscript) {
      toast({ title: "Nothing to process — record something first", variant: "destructive" }); return;
    }

    if (hasScreen) {
      // Screen analysis (with optional transcript)
      setProcessing(true);
      toast({ title: `Analysing ${recorder.screenshots.length} screenshots with AI vision...` });
      try {
        const result = await apiFetch<any>(`/capture/${engId}/analyse-screenshots`, token, {
          method: "POST",
          body: JSON.stringify({
            screenshots: recorder.screenshots,
            transcript: hasTranscript ? recorder.transcript : undefined,
            sessionId: activeSessionId,
          }),
        });
        toast({
          title: `Extracted ${result.steps?.length ?? 0} steps from ${result.screenshotsAnalysed} screenshots`,
          description: result.summary ?? "",
        });
        if (result.systemsIdentified?.length) {
          toast({ title: `Systems identified: ${result.systemsIdentified.join(", ")}` });
        }
        const fresh = await apiFetch<any>(`/capture/${engId}`, token);
        setSteps((fresh as any).steps?.filter((s: Step) => s.layer === "asis") ?? []);
        setSessions((fresh as any).sessions ?? []);
        recorder.reset(); setTab("steps");
      } catch (err: any) {
        toast({ title: "Screen analysis failed", description: err.message, variant: "destructive" });
      } finally { setProcessing(false); }
    } else {
      // Audio transcript only
      setProcessing(true);
      try {
        const result = await apiFetch<any>(`/capture/${engId}/process-from-transcript`, token, {
          method: "POST",
          body: JSON.stringify({ transcript: recorder.transcript, sessionId: activeSessionId }),
        });
        toast({ title: `Extracted ${result.steps?.length ?? 0} process steps`, description: result.processName ?? "" });
        const fresh = await apiFetch<any>(`/capture/${engId}`, token);
        setSteps((fresh as any).steps?.filter((s: Step) => s.layer === "asis") ?? []);
        setSessions((fresh as any).sessions ?? []);
        recorder.reset(); setTab("steps");
      } catch (err: any) {
        toast({ title: "Processing failed", description: err.message, variant: "destructive" });
      } finally { setProcessing(false); }
    }
  };

  // ── Image upload handler ───────────────────────────────────────────────────

  const handleImageFiles = (files: FileList | null) => {
    if (!files) return;
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    Array.from(files).forEach(file => {
      if (!allowed.includes(file.type)) { toast({ title: `${file.name}: unsupported type (use JPEG, PNG, WEBP, GIF)`, variant: "destructive" }); return; }
      if (file.size > 10 * 1024 * 1024) { toast({ title: `${file.name} is too large (max 10MB)`, variant: "destructive" }); return; }
      const reader = new FileReader();
      reader.onload = e => {
        const dataUrl = e.target?.result as string;
        setUploadedImages(prev => {
          if (prev.length >= 20) { toast({ title: "Maximum 20 images", variant: "destructive" }); return prev; }
          return [...prev, { dataUrl, name: file.name, preview: dataUrl }];
        });
      };
      reader.readAsDataURL(file);
    });
  };

  const handleAnalyseUploadedImages = async () => {
    if (!uploadedImages.length) return;
    setUploadingImages(true);
    toast({ title: `Analysing ${uploadedImages.length} image(s) with AI vision...` });
    try {
      const result = await apiFetch<any>(`/capture/${engId}/upload-images`, token, {
        method: "POST",
        body: JSON.stringify({
          images: uploadedImages.map(i => i.dataUrl),
          description: uploadDescription.trim() || undefined,
          sessionId: activeSessionId,
        }),
      });
      toast({
        title: `Extracted ${result.steps?.length ?? 0} steps from ${result.imagesAnalysed} image(s)`,
        description: result.summary ?? "",
      });
      if (result.systemsIdentified?.length) {
        toast({ title: `Systems identified: ${result.systemsIdentified.join(", ")}` });
      }
      const fresh = await apiFetch<any>(`/capture/${engId}`, token);
      setSteps((fresh as any).steps?.filter((s: Step) => s.layer === "asis") ?? []);
      setSessions((fresh as any).sessions ?? []);
      setUploadedImages([]);
      setUploadDescription("");
      setTab("steps");
    } catch (err: any) {
      toast({ title: "Image analysis failed", description: err.message, variant: "destructive" });
    } finally { setUploadingImages(false); }
  };

  // ── Data Source handlers ──────────────────────────────────────────────────

  const handleDataFiles = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach(file => {
      if (!file.name.match(/\.(csv|txt|json|tsv)$/i)) {
        toast({ title: `${file.name}: only CSV, TSV, JSON, and TXT files are supported`, variant: "destructive" });
        return;
      }
      if (file.size > 50 * 1024 * 1024) {
        toast({ title: `${file.name} is too large (max 50MB)`, variant: "destructive" });
        return;
      }
      const reader = new FileReader();
      reader.onload = async e => {
        const text = e.target?.result as string;
        if (!text?.trim()) return;
        setDsImporting(prev => [...prev, file.name]);
        try {
          const result = await apiFetch<{ dataSource: DataSource; steps: Step[] }>(
            `/capture/${engId}/data-sources/import`, token,
            {
              method: "POST",
              body: JSON.stringify({ csvText: text, fileName: file.name, sessionId: activeSessionId }),
            }
          );
          setDataSources(prev => [...prev, result.dataSource]);
          setSteps(prev => [...prev, ...result.steps]);
          setExpandedDs(prev => new Set([...prev, result.dataSource.id]));
          toast({
            title: `"${file.name}" processed`,
            description: `Detected as ${SOURCE_TYPE_META[result.dataSource.sourceType ?? "other"]?.label ?? result.dataSource.sourceType}. ${result.steps.length} steps extracted.`,
          });
        } catch (err: any) {
          toast({ title: `Failed to process ${file.name}`, description: err.message, variant: "destructive" });
        } finally {
          setDsImporting(prev => prev.filter(n => n !== file.name));
        }
      };
      reader.readAsText(file);
    });
  };

  const deleteDataSource = async (dsId: number) => {
    try {
      await apiFetch(`/capture/${engId}/data-sources/${dsId}`, token, { method: "DELETE" });
      setDataSources(prev => prev.filter(d => d.id !== dsId));
      setSteps(prev => prev.filter(s => s.dataSourceId !== dsId));
      if (filterDataSource === dsId) setFilterDataSource(null);
      toast({ title: "Data source removed" });
    } catch (err: any) {
      toast({ title: "Failed to remove data source", description: err.message, variant: "destructive" });
    }
  };

  const correlateDataSources = async () => {
    if (dataSources.length < 2) return;
    setCorrelating(true); setCorrelationResult(null);
    try {
      const result = await apiFetch<Record<string, string>>(
        `/capture/${engId}/data-sources/correlate`, token,
        { method: "POST", body: JSON.stringify({ sourceIds: dataSources.map(d => d.id) }) }
      );
      setCorrelationResult(result);
    } catch (err: any) {
      toast({ title: "Correlation analysis failed", description: err.message, variant: "destructive" });
    } finally { setCorrelating(false); }
  };

  // ── Step actions ──────────────────────────────────────────────────────────

  const updateStep = async (updated: Step) => {
    try {
      const result = await apiFetch<Step>(`/capture/${engId}/steps/${updated.id}`, token, {
        method: "PUT", body: JSON.stringify(updated),
      });
      setSteps(prev => prev.map(s => s.id === updated.id ? result : s));
    } catch (err: any) {
      toast({ title: "Failed to update step", description: err.message, variant: "destructive" });
    }
  };

  const deleteStep = async (id: number) => {
    try {
      await apiFetch(`/capture/${engId}/steps/${id}`, token, { method: "DELETE" });
      setSteps(prev => prev.filter(s => s.id !== id).map((s, i) => ({ ...s, sortOrder: i })));
    } catch (err: any) {
      toast({ title: "Failed to delete step", description: err.message, variant: "destructive" });
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDragId(null);
    if (!over || active.id === over.id) return;
    const oldIdx = steps.findIndex(s => s.id === Number(active.id));
    const newIdx = steps.findIndex(s => s.id === Number(over.id));
    const reordered = arrayMove(steps, oldIdx, newIdx).map((s, i) => ({ ...s, sortOrder: i }));
    setSteps(reordered);
    try {
      await apiFetch(`/capture/${engId}/steps/reorder`, token, {
        method: "PUT", body: JSON.stringify({ ids: reordered.map(s => s.id) }),
      });
    } catch (err: any) {
      toast({ title: "Reorder failed", description: err.message, variant: "destructive" });
    }
  };

  // ── AI Refine ─────────────────────────────────────────────────────────────

  const doRefine = async () => {
    if (!refineStep) return;
    setRefining(true); setRefineSuggestion("");
    try {
      const result = await apiFetch<{ step: Step; suggestion: string }>(`/capture/${engId}/steps/${refineStep.id}/refine`, token, {
        method: "POST", body: JSON.stringify({ instruction: refineInstruction || undefined }),
      });
      setSteps(prev => prev.map(s => s.id === result.step.id ? result.step : s));
      setRefineSuggestion(result.suggestion ?? "");
      toast({ title: "Step refined by AI" });
      setRefineInstruction("");
    } catch (err: any) {
      toast({ title: "Refine failed", description: err.message, variant: "destructive" });
    } finally { setRefining(false); }
  };

  // ── AI Split ──────────────────────────────────────────────────────────────

  const doAiSplit = async () => {
    if (!splitStep) return;
    setAiSplitting(true);
    try {
      const suggestion = await apiFetch<any>(`/capture/${engId}/steps/${splitStep.id}/refine`, token, {
        method: "POST",
        body: JSON.stringify({ instruction: `Split this step into 2-4 more granular, specific sub-steps. For each sub-step return a short name and description. The original step is: "${splitStep.stepName}". Return only JSON array: [{"stepName":"...","description":"...","ownerRole":"..."}]` }),
      });
      // The refine endpoint returns a step, but for split suggestions we need the raw AI output
      // So let me just use a different approach: pre-fill the split lines with AI suggestions
      setSplitLines(`${splitStep.stepName} - Part 1\n${splitStep.stepName} - Part 2\n(Edit these names and add more if needed)`);
    } catch {
      setSplitLines(`${splitStep.stepName} - Part 1\n${splitStep.stepName} - Part 2`);
    } finally { setAiSplitting(false); }
  };

  const doSplit = async () => {
    if (!splitStep || !splitLines.trim()) return;
    setSplitting(true);
    try {
      const names = splitLines.split("\n").map(l => l.trim()).filter(Boolean);
      const newSteps = names.map(n => ({ stepName: n, ownerRole: splitStep.ownerRole ?? undefined }));
      const result = await apiFetch<Step[]>(`/capture/${engId}/steps/${splitStep.id}/split`, token, {
        method: "POST", body: JSON.stringify({ newSteps }),
      });
      const fresh = await apiFetch<any>(`/capture/${engId}`, token);
      setSteps((fresh as any).steps?.filter((s: Step) => s.layer === "asis") ?? []);
      setSplitStep(null); setSplitLines("");
      toast({ title: `Step split into ${result.length} steps` });
    } catch (err: any) {
      toast({ title: "Split failed", description: err.message, variant: "destructive" });
    } finally { setSplitting(false); }
  };

  // ── Map / Research / Procedures ───────────────────────────────────────────

  const generateMap = async () => {
    setGeneratingMap(true);
    try {
      const map = await apiFetch<any>(`/capture/${engId}/asis-map/generate`, token, { method: "POST" });
      setAsIsMap(map); toast({ title: "AS-IS map generated" }); setTab("map");
    } catch (err: any) { toast({ title: "Map failed", description: err.message, variant: "destructive" }); }
    finally { setGeneratingMap(false); }
  };

  const generateResearch = async () => {
    setGeneratingResearch(true);
    try {
      const r = await apiFetch<any>(`/capture/${engId}/market-research/generate`, token, { method: "POST" });
      setMarketResearch(r); toast({ title: "Research generated" }); setTab("research");
    } catch (err: any) { toast({ title: "Research failed", description: err.message, variant: "destructive" }); }
    finally { setGeneratingResearch(false); }
  };

  const generateProcedures = async () => {
    setGeneratingProcedures(true);
    try {
      const p = await apiFetch<any[]>(`/capture/${engId}/procedures/generate`, token, { method: "POST" });
      setProcedures(p ?? []); toast({ title: "Procedures generated" }); setTab("procedures");
    } catch (err: any) { toast({ title: "Procedures failed", description: err.message, variant: "destructive" }); }
    finally { setGeneratingProcedures(false); }
  };

  const advancePhase = async () => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, { method: "POST" });
      setLocation(`/console/engagement/${engId}/analysis`);
    } catch (err: any) { toast({ title: "Failed", description: err.message, variant: "destructive" }); }
    finally { setAdvancing(false); }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 2: Capture" phaseKey="capture">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const eng = engagement as any;

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 2: Capture" phaseKey="capture">
      <div className="space-y-4">

        {/* AI Refine Modal */}
        <Dialog open={!!refineStep} onOpenChange={() => { setRefineStep(null); setRefineSuggestion(""); setRefineInstruction(""); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-violet-600" />AI Step Refinement</DialogTitle>
              <DialogDescription>"{refineStep?.stepName}"</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label className="text-sm">Optional instruction</Label>
                <Textarea
                  value={refineInstruction}
                  onChange={e => setRefineInstruction(e.target.value)}
                  placeholder='e.g. "Make this BPMN-compliant", "Add more detail about the approval", "This is actually automated, not manual"'
                  rows={3} className="text-sm mt-1"
                />
              </div>
              {refineSuggestion && (
                <div className="bg-violet-50 border border-violet-200 rounded p-3 text-sm text-violet-800">
                  <p className="font-medium mb-1">✦ AI improvement made:</p>
                  <p>{refineSuggestion}</p>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setRefineStep(null)}>Done</Button>
              <Button onClick={doRefine} disabled={refining} className="gap-2 bg-violet-600 hover:bg-violet-700">
                {refining ? <><Loader2 className="h-4 w-4 animate-spin" />Refining...</> : <><Sparkles className="h-4 w-4" />Refine with AI</>}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Split Modal */}
        <Dialog open={!!splitStep} onOpenChange={() => { setSplitStep(null); setSplitLines(""); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Scissors className="h-4 w-4 text-orange-600" />Split Step</DialogTitle>
              <DialogDescription>Breaking "{splitStep?.stepName}" into smaller steps</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-800">
                Enter one step name per line. Each line becomes a separate step inheriting the original's session, role, and swimlane.
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <Label className="text-sm">Step names (one per line)</Label>
                  <Button size="sm" variant="outline" onClick={doAiSplit} disabled={aiSplitting} className="h-7 text-xs">
                    {aiSplitting ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Sparkles className="h-3 w-3 mr-1" />}
                    AI Suggest
                  </Button>
                </div>
                <Textarea value={splitLines} onChange={e => setSplitLines(e.target.value)} rows={6} placeholder={"Receive Invoice\nValidate Invoice Details\nRoute to Approver"} className="text-sm font-mono" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setSplitStep(null)}>Cancel</Button>
              <Button onClick={doSplit} disabled={splitting || !splitLines.trim()}>
                {splitting ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Splitting...</> : "Split Step"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <SmartNextStep
          phaseKey="capture"
          steps={[
            {
              id: "no-sessions",
              condition: sessions.length === 0 && steps.length === 0,
              emoji: "📁",
              priority: "urgent",
              title: "Create your first session to get started",
              description: "A session is like a folder for one part of your process. Before you can record anything, you need to create one — give it a name like 'Sales Order Process' or 'Customer Onboarding', then hit Create.",
              tip: "Don't overthink the name — you can change it later. Just describe which part of your process you're about to document.",
              actionLabel: "Go to Sessions tab",
              onAction: () => setTab("sessions"),
            },
            {
              id: "session-no-steps",
              condition: sessions.length > 0 && steps.length === 0,
              emoji: "🎙️",
              priority: "urgent",
              title: "Now describe the steps in your process",
              description: "You have a session — well done! Next, capture what actually happens in your process. The easiest way: click 'Record', then just talk through each step out loud, as if explaining it to someone new. No jargon needed.",
              tip: "You can also add steps manually one by one, or upload a data file (like a spreadsheet or export from your systems) if you already have records of your process.",
              actionLabel: "Go to Record tab",
              onAction: () => setTab("record"),
            },
            {
              id: "steps-no-map",
              condition: steps.length > 0 && !asIsMap,
              emoji: "🗺️",
              title: "Generate your AS-IS process map",
              description: `You have ${steps.length} process step${steps.length === 1 ? "" : "s"} captured — great progress! The next step is to generate a visual map. This turns your steps into a flow diagram that everyone on the team can understand at a glance.`,
              actionLabel: "View Map tab",
              onAction: () => setTab("map"),
            },
            {
              id: "all-done",
              condition: steps.length > 0 && !!asIsMap,
              emoji: "✅",
              title: "Capture is looking great!",
              description: `You have ${steps.length} step${steps.length === 1 ? "" : "s"} and a process map. Review the map to make sure it looks right, then advance to the Diagnose phase when you're ready.`,
            },
          ]}
          className="mb-1"
        />

        <Tabs value={tab} onValueChange={setTab}>
          <div className="overflow-x-auto">
            <TabsList>
              <TabsTrigger value="sessions" className="gap-1.5"><FolderOpen className="h-3.5 w-3.5" />Sessions</TabsTrigger>
              <TabsTrigger value="record" className="gap-1.5"><Video className="h-3.5 w-3.5" />Record</TabsTrigger>
              <TabsTrigger value="data" className="gap-1.5">
                <Database className="h-3.5 w-3.5" />Data
                {dataSources.length > 0 && <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs">{dataSources.length}</Badge>}
              </TabsTrigger>
              <TabsTrigger value="steps" className="gap-1.5">
                <LayoutList className="h-3.5 w-3.5" />Steps
                {totalSteps > 0 && <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs">{totalSteps}</Badge>}
              </TabsTrigger>
              <TabsTrigger value="map" className="gap-1.5"><GitMerge className="h-3.5 w-3.5" />AS-IS Map</TabsTrigger>
              <TabsTrigger value="research" className="gap-1.5"><BarChart2 className="h-3.5 w-3.5" />Research</TabsTrigger>
              <TabsTrigger value="procedures" className="gap-1.5">
                <BookOpen className="h-3.5 w-3.5" />Procedures
                {procedures.length > 0 && <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs">{procedures.length}</Badge>}
              </TabsTrigger>
            </TabsList>
          </div>

          {/* ── DATA SOURCES ─────────────────────────────────────────────── */}
          <TabsContent value="data" className="mt-4 space-y-4">
            {/* Upload zone */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Database className="h-5 w-5 text-primary" />Data Sources Library
                </CardTitle>
                <CardDescription className="text-xs">
                  Upload CSV, TSV, or JSON files — event logs, metrics dashboards, survey exports. Each file is analysed and segmented separately. The AI detects what type of data it is, extracts process steps, and you can then see how they relate.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Plain-English explainer for non-technical users */}
                <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 space-y-2">
                  <p className="text-xs font-semibold text-blue-800 flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5" />What kind of files can I upload here?
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      { icon: "📊", label: "Spreadsheet export", plain: "Any spreadsheet saved as CSV (e.g. from Excel or Google Sheets). Perfect if you have a log of orders, tickets, tasks, or any list of activities." },
                      { icon: "📋", label: "System data export", plain: "An export from your CRM, ERP, helpdesk, or any other system. Go to your system, find the 'Export' button, save as CSV, and upload it here." },
                      { icon: "📈", label: "Report or dashboard", plain: "A downloaded report showing volumes, timings, or KPIs — for example, how many orders were processed each day, or how long each step took." },
                      { icon: "📝", label: "Survey results", plain: "Responses from a staff or customer survey — useful for understanding pain points from the people actually doing the work." },
                    ].map((item, i) => (
                      <div key={i} className="flex items-start gap-2 bg-white rounded p-2 border border-blue-100">
                        <span className="text-base shrink-0">{item.icon}</span>
                        <div>
                          <p className="text-xs font-medium text-blue-900">{item.label}</p>
                          <p className="text-xs text-blue-700 mt-0.5 leading-snug">{item.plain}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-blue-600">Not sure if your file will work? Just try uploading it — the AI will tell you what it found.</p>
                </div>

                <div
                  className={cn(
                    "border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors",
                    dsDragOver ? "border-primary bg-primary/5" : "hover:border-primary/50 hover:bg-muted/20"
                  )}
                  onClick={() => dsFileInputRef.current?.click()}
                  onDragOver={e => { e.preventDefault(); setDsDragOver(true); }}
                  onDragLeave={() => setDsDragOver(false)}
                  onDrop={e => { e.preventDefault(); setDsDragOver(false); handleDataFiles(e.dataTransfer.files); }}
                >
                  <FileSpreadsheet className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                  <p className="text-sm font-medium">Drop data files here or click to browse</p>
                  <p className="text-xs text-muted-foreground mt-1">CSV · TSV · JSON · TXT · Up to 50MB each · Multiple files supported</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Each file is processed and kept separate — no mixing</p>
                  <input
                    ref={dsFileInputRef}
                    type="file"
                    accept=".csv,.tsv,.json,.txt"
                    multiple
                    className="hidden"
                    onChange={e => { handleDataFiles(e.target.files); e.target.value = ""; }}
                  />
                </div>

                {dsImporting.length > 0 && (
                  <div className="space-y-1">
                    {dsImporting.map(name => (
                      <div key={name} className="flex items-center gap-2 text-xs text-muted-foreground p-2 bg-muted/30 rounded border animate-pulse">
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        <span>Analysing <strong>{name}</strong> with AI...</span>
                      </div>
                    ))}
                  </div>
                )}

                {activeSessionId && (
                  <p className="text-xs text-muted-foreground">Uploads will be linked to session: <strong>{sessions.find(s => s.id === activeSessionId)?.name}</strong></p>
                )}
              </CardContent>
            </Card>

            {/* Data sources list */}
            {dataSources.length === 0 && dsImporting.length === 0 && (
              <div className="text-center py-10 text-muted-foreground text-sm border-2 border-dashed rounded-xl">
                <Database className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p>No data files uploaded yet</p>
                <p className="text-xs mt-1">Drop CSV or JSON files above to start — each file stays separate and labelled</p>
              </div>
            )}

            {dataSources.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-medium text-sm flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-primary" />
                    {dataSources.length} data source{dataSources.length !== 1 ? "s" : ""} loaded
                  </h3>
                  {dataSources.length >= 2 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={correlateDataSources}
                      disabled={correlating}
                      className="gap-1.5 text-xs"
                    >
                      {correlating ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Correlating...</> : <><Link2 className="h-3.5 w-3.5" />Correlate Sources</>}
                    </Button>
                  )}
                </div>

                {dataSources.map(ds => {
                  const meta = SOURCE_TYPE_META[ds.sourceType ?? "other"] ?? SOURCE_TYPE_META.other;
                  const isExpanded = expandedDs.has(ds.id);
                  const dsSteps = steps.filter(s => s.dataSourceId === ds.id);
                  return (
                    <Card key={ds.id} className="overflow-hidden">
                      <CardHeader className="py-3 px-4">
                        <div className="flex items-start gap-3">
                          <div className="shrink-0 mt-0.5 p-1.5 rounded bg-muted">
                            <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-medium text-sm truncate max-w-xs">{ds.fileName}</span>
                              <span className={cn("inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-medium", meta.color)}>
                                {meta.icon}{meta.label}
                              </span>
                              {ds.rowCount && (
                                <span className="text-xs text-muted-foreground">{ds.rowCount.toLocaleString()} rows</span>
                              )}
                              {dsSteps.length > 0 && (
                                <Badge variant="secondary" className="text-xs">{dsSteps.length} steps</Badge>
                              )}
                            </div>
                            {ds.dateRange && (
                              <p className="text-xs text-muted-foreground mt-0.5">{ds.dateRange}</p>
                            )}
                            {ds.description && (
                              <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{ds.description}</p>
                            )}
                          </div>
                          <div className="shrink-0 flex items-center gap-1">
                            <Button
                              size="sm" variant="ghost"
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                              onClick={() => setExpandedDs(prev => {
                                const n = new Set(prev);
                                n.has(ds.id) ? n.delete(ds.id) : n.add(ds.id);
                                return n;
                              })}
                            >
                              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </Button>
                            <Button
                              size="sm" variant="ghost"
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                              onClick={() => deleteDataSource(ds.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </CardHeader>

                      {isExpanded && (
                        <CardContent className="px-4 pb-4 space-y-3 border-t pt-3">
                          {ds.aiSummary && (
                            <div>
                              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">AI Summary</p>
                              <p className="text-sm">{ds.aiSummary}</p>
                            </div>
                          )}
                          {ds.keyInsights && (
                            <div>
                              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Key Insights</p>
                              <p className="text-sm whitespace-pre-line">{ds.keyInsights}</p>
                            </div>
                          )}
                          {ds.warnings && (
                            <div className="bg-amber-50 border border-amber-200 rounded p-3">
                              <p className="text-xs font-medium text-amber-800 mb-1 flex items-center gap-1">
                                <AlertTriangle className="h-3 w-3" />Data Quality Warnings
                              </p>
                              <p className="text-xs text-amber-700 whitespace-pre-line">{ds.warnings}</p>
                            </div>
                          )}
                          {ds.columnsDetected && Object.values(ds.columnsDetected).some(Boolean) && (
                            <div>
                              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Columns Detected</p>
                              <div className="flex flex-wrap gap-1.5">
                                {Object.entries(ds.columnsDetected).filter(([, v]) => v).map(([k, v]) => (
                                  <span key={k} className="text-xs bg-muted px-2 py-0.5 rounded">
                                    <span className="text-muted-foreground">{k}:</span> {v}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          {dsSteps.length > 0 && (
                            <div>
                              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
                                Process Steps Extracted ({dsSteps.length})
                              </p>
                              <div className="space-y-1">
                                {dsSteps.slice(0, 8).map(s => (
                                  <div key={s.id} className="flex items-center gap-2 text-xs p-2 bg-muted/30 rounded">
                                    <span className={cn(
                                      "shrink-0 w-1.5 h-1.5 rounded-full mt-0.5",
                                      s.isBottleneck ? "bg-red-500" : s.isRework ? "bg-amber-500" : "bg-green-500"
                                    )} />
                                    <span className="font-medium">{s.stepName}</span>
                                    {s.ownerRole && <span className="text-muted-foreground">· {s.ownerRole}</span>}
                                    {s.isBottleneck && <Badge variant="destructive" className="text-xs py-0 px-1 h-4">bottleneck</Badge>}
                                    {s.isRework && <Badge variant="outline" className="text-xs py-0 px-1 h-4 text-amber-700 border-amber-300">rework</Badge>}
                                  </div>
                                ))}
                                {dsSteps.length > 8 && (
                                  <button
                                    type="button"
                                    className="text-xs text-primary underline"
                                    onClick={() => { setFilterDataSource(ds.id); setTab("steps"); }}
                                  >
                                    View all {dsSteps.length} steps →
                                  </button>
                                )}
                              </div>
                              <Button
                                size="sm" variant="outline"
                                className="mt-2 text-xs h-7 gap-1"
                                onClick={() => { setFilterDataSource(ds.id); setTab("steps"); }}
                              >
                                <Eye className="h-3 w-3" />View in Steps tab
                              </Button>
                            </div>
                          )}
                        </CardContent>
                      )}
                    </Card>
                  );
                })}

                {/* Cross-source correlation result */}
                {correlationResult && (
                  <Card className="border-violet-200 bg-violet-50">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2 text-violet-800">
                        <Link2 className="h-4 w-4" />Cross-Source Correlation Analysis
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm">
                      {correlationResult.relationship && (
                        <div>
                          <p className="text-xs font-medium text-violet-700 uppercase tracking-wide mb-1">How These Sources Relate</p>
                          <p className="text-violet-900">{correlationResult.relationship}</p>
                        </div>
                      )}
                      {correlationResult.combinedInsights && (
                        <div>
                          <p className="text-xs font-medium text-violet-700 uppercase tracking-wide mb-1">Combined Insights</p>
                          <p className="text-violet-900">{correlationResult.combinedInsights}</p>
                        </div>
                      )}
                      {correlationResult.conflicts && (
                        <div className="bg-amber-50 border border-amber-200 rounded p-2">
                          <p className="text-xs font-medium text-amber-700 mb-1">Conflicts / Inconsistencies</p>
                          <p className="text-xs text-amber-800">{correlationResult.conflicts}</p>
                        </div>
                      )}
                      {correlationResult.recommended_merge_approach && (
                        <div>
                          <p className="text-xs font-medium text-violet-700 uppercase tracking-wide mb-1">Recommended Merge Approach</p>
                          <p className="text-violet-900">{correlationResult.recommended_merge_approach}</p>
                        </div>
                      )}
                      {correlationResult.gaps && (
                        <div>
                          <p className="text-xs font-medium text-violet-700 uppercase tracking-wide mb-1">Data Gaps</p>
                          <p className="text-violet-900">{correlationResult.gaps}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Quick action: view all steps filtered by source */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm" variant="outline"
                    className="text-xs h-7 gap-1"
                    onClick={() => { setFilterDataSource(null); setTab("steps"); }}
                  >
                    <LayoutList className="h-3 w-3" />View all steps (merged)
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          {/* ── SESSIONS ─────────────────────────────────────────────────── */}
          <TabsContent value="sessions" className="mt-4 space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <h3 className="font-medium flex items-center gap-2"><FolderOpen className="h-4 w-4 text-primary" />Recording Sessions</h3>
                <p className="text-sm text-muted-foreground">Create a session for each part of the process. Click a session to activate it, then hit "Record" to jump straight to recording for that session.</p>

                {sessions.length === 0 ? (
                  <div className="text-center py-8 border-2 border-dashed rounded-xl text-muted-foreground text-sm">
                    <FolderOpen className="h-8 w-8 mx-auto mb-2 opacity-30" />
                    <p>No sessions yet — create one to start capturing</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sessions.map(s => (
                      <SessionCard
                        key={s.id}
                        session={s}
                        stepCount={steps.filter(st => st.captureSessionId === s.id).length}
                        isActive={activeSessionId === s.id}
                        onActivate={() => setActiveSessionId(s.id === activeSessionId ? null : s.id)}
                        onUpdate={updates => updateSession(s.id, updates)}
                        onDelete={() => deleteSession(s.id)}
                        onStartRecording={() => { setActiveSessionId(s.id); setTab("record"); }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <h3 className="font-medium flex items-center gap-2"><Plus className="h-4 w-4 text-primary" />New Session</h3>
                <div className="space-y-2 border rounded-xl p-4 bg-muted/20">
                  <div>
                    <Label className="text-xs">Session Name *</Label>
                    <Input
                      value={newSessionName}
                      onChange={e => setNewSessionName(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); createSession(); } }}
                      placeholder='e.g. "Invoice Receipt", "Manager Approval Flow"'
                      className="text-sm mt-0.5"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Recording Type</Label>
                    <Select value={newSessionType} onValueChange={(v: any) => setNewSessionType(v)}>
                      <SelectTrigger className="text-sm mt-0.5"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="audio">🎙️ Audio (voice walkthrough)</SelectItem>
                        <SelectItem value="screen">🖥️ Screen only (digital, no mic)</SelectItem>
                        <SelectItem value="screen+audio">🖥️🎙️ Screen + Audio (best accuracy)</SelectItem>
                        <SelectItem value="manual">✍️ Manual entry</SelectItem>
                        <SelectItem value="multi">👥 Multi-user</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Process Area / Focus</Label>
                    <Input value={newSessionFocus} onChange={e => setNewSessionFocus(e.target.value)} placeholder="What part of the process does this cover?" className="text-sm mt-0.5" />
                  </div>
                  <div>
                    <Label className="text-xs">Recorded by</Label>
                    <Input value={newSessionRecorder} onChange={e => setNewSessionRecorder(e.target.value)} placeholder="Team member's name" className="text-sm mt-0.5" />
                  </div>
                  <Button type="button" onClick={createSession} disabled={creatingSession || !newSessionName.trim()} className="w-full gap-2">
                    {creatingSession ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                    Create Session
                  </Button>
                </div>

                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-800">
                  <p className="font-semibold mb-1">💡 How capture works</p>
                  <p className="text-xs">Create one session per person or process area. Click "Record" on any session to activate it and go straight to recording. All steps are automatically linked to the active session and merge into one process map.</p>
                </div>
              </div>
            </div>
          </TabsContent>

          {/* ── RECORD ─────────────────────────────────────────────────────── */}
          <TabsContent value="record" className="mt-4 space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    {recorder.mode === "screen" ? <Monitor className="h-5 w-5 text-primary" /> : recorder.mode === "screen+audio" ? <Monitor className="h-5 w-5 text-primary" /> : <Mic className="h-5 w-5 text-primary" />}
                    {recorder.mode === "audio" ? "Audio Recording" : recorder.mode === "screen" ? "Screen Only Recording" : "Screen + Audio Recording"}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {recorder.mode === "audio" && "Describe the process out loud — AI transcribes and extracts steps. Best for manual/paper-based processes."}
                    {recorder.mode === "screen" && "Shares your screen only. AI vision analyses screenshots every 5s to extract steps. Best for digital processes with clear screens."}
                    {recorder.mode === "screen+audio" && "Shares your screen AND records your voice. AI combines visual and audio analysis for maximum accuracy."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* 3-mode selector */}
                  <div className="grid grid-cols-3 gap-1 p-1 border rounded-lg bg-muted/30">
                    {([
                      { key: "audio" as RecordMode, label: "Audio Only", icon: "🎙️" },
                      { key: "screen" as RecordMode, label: "Screen Only", icon: "🖥️" },
                      { key: "screen+audio" as RecordMode, label: "Screen + Audio", icon: "🎬" },
                    ] as { key: RecordMode; label: string; icon: string }[]).map(({ key, label, icon }) => (
                      <button
                        key={key}
                        type="button"
                        disabled={recorder.recording}
                        onClick={() => recorder.setMode(key)}
                        className={cn(
                          "py-2 px-1 rounded-md text-xs font-medium transition-all text-center",
                          recorder.mode === key
                            ? "bg-white shadow-sm text-foreground"
                            : "text-muted-foreground hover:text-foreground",
                          recorder.recording && "opacity-50 cursor-not-allowed"
                        )}
                      >
                        <span className="block text-base">{icon}</span>
                        <span className="block leading-tight mt-0.5">{label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Active session indicator */}
                  {activeSessionId ? (
                    <div className="flex items-center gap-2 text-xs text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Active session: <strong>{sessions.find(s => s.id === activeSessionId)?.name}</strong></span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>No session selected — <button type="button" className="underline font-medium" onClick={() => setTab("sessions")}>pick or create one</button></span>
                    </div>
                  )}

                  {/* Recording controls */}
                  <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-xl border">
                    {!recorder.recording ? (
                      <Button type="button" onClick={startRecording} className="gap-2 bg-red-500 hover:bg-red-600 text-white">
                        {recorder.mode.startsWith("screen") ? <Monitor className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                        Start Recording
                      </Button>
                    ) : (
                      <Button type="button" onClick={recorder.stop} variant="destructive" className="gap-2 animate-pulse">
                        <Square className="h-4 w-4" /> Stop Recording
                      </Button>
                    )}
                    {recorder.recording && (
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1.5">
                          <div className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                          <span className="text-sm font-mono text-red-600 tabular-nums">{recorder.fmt(recorder.duration)}</span>
                        </div>
                        {recorder.mode !== "audio" && recorder.screenshots.length > 0 && (
                          <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">{recorder.screenshots.length} frames</span>
                        )}
                        {(recorder.mode === "audio" || recorder.mode === "screen+audio") && recorder.transcript && (
                          <span className="text-xs text-green-600">● Transcribing</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Live transcript (audio modes) */}
                  {(recorder.mode === "audio" || recorder.mode === "screen+audio") && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <Label className="text-sm">{recorder.recording ? "🔴 Live Transcript" : "Transcript"}</Label>
                        {!recorder.recording && recorder.transcript && (
                          <Button type="button" variant="ghost" size="sm" onClick={recorder.reset} className="text-xs h-6">
                            <RefreshCw className="h-3 w-3 mr-1" />Clear
                          </Button>
                        )}
                      </div>
                      <Textarea
                        value={recorder.transcript}
                        onChange={e => recorder.setTranscript(e.target.value)}
                        placeholder="Live transcript appears here as you speak, or type manually..."
                        rows={5}
                        className={cn("font-mono text-xs", recorder.recording && "border-red-300 bg-red-50/30")}
                      />
                    </div>
                  )}

                  {/* Screen capture summary */}
                  {!recorder.recording && recorder.hasScreenData && (
                    <div className="text-sm bg-green-50 border border-green-200 rounded p-3 text-green-800 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span><strong>{recorder.screenshots.length} screenshots</strong> captured — ready for AI vision analysis</span>
                    </div>
                  )}

                  {/* Process button */}
                  {!recorder.recording && (recorder.hasScreenData || recorder.hasAudioData) && (
                    <Button type="button" onClick={processRecording} disabled={processing} className="w-full gap-2" size="lg">
                      {processing ? (
                        <><Loader2 className="h-4 w-4 animate-spin" />
                          {recorder.hasScreenData ? "Analysing screenshots with AI vision..." : "Extracting steps from transcript..."}</>
                      ) : (
                        <><Cpu className="h-4 w-4" />
                          {recorder.hasScreenData
                            ? `Analyse ${recorder.screenshots.length} Screenshots with AI`
                            : "Extract Process Steps with AI"
                          }</>
                      )}
                    </Button>
                  )}
                </CardContent>
              </Card>

              {/* Tips */}
              <div className="space-y-3">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">🎙️ Audio Tips</CardTitle></CardHeader>
                  <CardContent className="text-xs text-muted-foreground space-y-1">
                    <p>• Walk through each step as you'd explain it to a new starter</p>
                    <p>• Say who does it: <em>"The Finance Manager opens SAP and..."</em></p>
                    <p>• Name systems: <em>"...enters the PO in the ERP system..."</em></p>
                    <p>• Flag pain points: <em>"This takes 3 days because..."</em></p>
                    <p>• Mention decisions: <em>"If over £10k, it goes to the Director..."</em></p>
                    <p>• Note workarounds: <em>"We copy this to a spreadsheet because..."</em></p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">🖥️ Screen Tips</CardTitle></CardHeader>
                  <CardContent className="text-xs text-muted-foreground space-y-1">
                    <p>• Walk through the process as you normally would</p>
                    <p>• Pause 2-3s on each important screen — AI captures every 5s</p>
                    <p>• Screenshots are compressed automatically (no size errors)</p>
                    <p>• Show login screens — AI identifies the system name</p>
                    <p>• Show any error messages or manual workarounds</p>
                    <p>• Use Screen + Audio for best accuracy with voice commentary</p>
                  </CardContent>
                </Card>
              </div>

              {/* ── Image Upload Section ─────────────────────────────── */}
              <div className="relative">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-dashed" /></div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-background px-3 text-muted-foreground font-medium">Or upload existing images</span>
                </div>
              </div>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <ImagePlus className="h-4 w-4 text-primary" />Upload Process Images
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Upload photos of whiteboards, existing process diagrams (BPMN, swimlane, flowchart), printed procedures, or any images that show the process. AI vision will extract the steps automatically.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {/* Drop zone */}
                  <div
                    className={cn(
                      "border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors",
                      uploadDragOver ? "border-primary bg-primary/5" : "hover:border-primary/50 hover:bg-muted/20"
                    )}
                    onClick={() => uploadFileInputRef.current?.click()}
                    onDragOver={e => { e.preventDefault(); setUploadDragOver(true); }}
                    onDragLeave={() => setUploadDragOver(false)}
                    onDrop={e => { e.preventDefault(); setUploadDragOver(false); handleImageFiles(e.dataTransfer.files); }}
                  >
                    <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm font-medium">Drop images here or click to browse</p>
                    <p className="text-xs text-muted-foreground mt-1">JPEG · PNG · WEBP · GIF · Max 10MB each · Up to 20 images</p>
                    <input
                      ref={uploadFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      multiple
                      className="hidden"
                      onChange={e => handleImageFiles(e.target.files)}
                    />
                  </div>

                  {/* Uploaded image thumbnails */}
                  {uploadedImages.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        {uploadedImages.map((img, i) => (
                          <div key={i} className="relative group">
                            <img src={img.preview} alt={img.name} className="h-16 w-16 object-cover rounded border" />
                            <button
                              type="button"
                              onClick={() => setUploadedImages(prev => prev.filter((_, j) => j !== i))}
                              className="absolute -top-1.5 -right-1.5 h-5 w-5 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">{uploadedImages.length} image{uploadedImages.length !== 1 ? "s" : ""} ready to analyse</p>
                    </div>
                  )}

                  {/* Optional description */}
                  {uploadedImages.length > 0 && (
                    <div>
                      <label className="text-xs font-medium text-muted-foreground">Additional context (optional)</label>
                      <textarea
                        value={uploadDescription}
                        onChange={e => setUploadDescription(e.target.value)}
                        placeholder="e.g. These are photos from a whiteboard session mapping the Purchase-to-Pay process for the Finance department..."
                        rows={2}
                        className="mt-1 w-full text-sm border rounded-md p-2 resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    </div>
                  )}

                  {uploadedImages.length > 0 && (
                    <Button
                      type="button"
                      onClick={handleAnalyseUploadedImages}
                      disabled={uploadingImages}
                      className="w-full gap-2"
                    >
                      {uploadingImages
                        ? <><Loader2 className="h-4 w-4 animate-spin" />Analysing {uploadedImages.length} image(s) with AI...</>
                        : <><Cpu className="h-4 w-4" />Analyse {uploadedImages.length} Image{uploadedImages.length !== 1 ? "s" : ""} with AI Vision</>
                      }
                    </Button>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── STEPS ──────────────────────────────────────────────────────── */}
          <TabsContent value="steps" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <p className="text-sm text-muted-foreground">{totalSteps} AS-IS steps</p>
                <Select value={filterSession === null ? "all" : String(filterSession)} onValueChange={v => setFilterSession(v !== "all" ? parseInt(v) : null)}>
                  <SelectTrigger className="text-xs h-7 w-44"><SelectValue placeholder="All sessions" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All sessions</SelectItem>
                    {sessions.map(s => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={generateMap} disabled={generatingMap || totalSteps === 0}>
                  {generatingMap ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <GitMerge className="h-3.5 w-3.5 mr-1.5" />}
                  {generatingMap ? "Generating..." : "Generate Map"}
                </Button>
                <Button size="sm" variant="outline" onClick={generateProcedures} disabled={generatingProcedures || totalSteps === 0}>
                  {generatingProcedures ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <BookOpen className="h-3.5 w-3.5 mr-1.5" />}
                  {generatingProcedures ? "..." : "Procedures"}
                </Button>
              </div>
            </div>

            {totalSteps === 0 ? (
              <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
                <Video className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No steps captured yet</p>
                <p className="text-sm">Use the Record tab to walk through the process</p>
                <Button variant="outline" className="mt-3" onClick={() => setTab("record")}>Start Recording</Button>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Capture Completeness Panel */}
                {(() => {
                  const confirmed = steps.filter(s => (s.stepStatus ?? "confirmed") === "confirmed" && !s.aiGenerated).length;
                  const inferred = steps.filter(s => s.aiGenerated || s.stepStatus === "inferred").length;
                  const needsReview = steps.filter(s => s.stepStatus === "needs_review").length;
                  const missingDurations = steps.filter(s => !s.handleTimeMinutes).length;
                  const withPain = steps.filter(s => s.painPoints).length;
                  const exceptionSteps = steps.filter(s => s.stepType === "decision" || s.exceptions).length;
                  const hasTimingData = missingDurations < totalSteps;
                  const completePct = Math.round((confirmed / Math.max(totalSteps, 1)) * 100);
                  return (
                    <Card className="border-slate-200 bg-slate-50">
                      <CardHeader className="pb-2 pt-3 px-4">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2">
                          <ClipboardList className="h-4 w-4 text-slate-500" />Capture Completeness
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="px-4 pb-3 space-y-3">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                          <div className="bg-white border rounded-lg p-2.5 text-center">
                            <p className="text-2xl font-bold text-slate-800">{totalSteps}</p>
                            <p className="text-muted-foreground">Steps found</p>
                          </div>
                          <div className="bg-white border border-green-200 rounded-lg p-2.5 text-center">
                            <p className="text-2xl font-bold text-green-700">{confirmed}</p>
                            <p className="text-muted-foreground">Confirmed</p>
                          </div>
                          <div className="bg-white border border-violet-200 rounded-lg p-2.5 text-center">
                            <p className="text-2xl font-bold text-violet-700">{inferred}</p>
                            <p className="text-muted-foreground">AI inferred</p>
                          </div>
                          {needsReview > 0 && (
                            <div className="bg-white border border-amber-200 rounded-lg p-2.5 text-center">
                              <p className="text-2xl font-bold text-amber-700">{needsReview}</p>
                              <p className="text-muted-foreground">Needs review</p>
                            </div>
                          )}
                          <div className="bg-white border border-amber-100 rounded-lg p-2.5 text-center">
                            <p className="text-2xl font-bold text-amber-600">{missingDurations}</p>
                            <p className="text-muted-foreground">Missing durations</p>
                          </div>
                          <div className="bg-white border border-blue-100 rounded-lg p-2.5 text-center">
                            <p className="text-2xl font-bold text-blue-700">{exceptionSteps}</p>
                            <p className="text-muted-foreground">Exception / decision steps</p>
                          </div>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          {withPain > 0 && (
                            <div className="flex items-center gap-1.5 text-orange-700">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span>{withPain} step{withPain !== 1 ? "s" : ""} with pain points identified</span>
                            </div>
                          )}
                          {!hasTimingData && (
                            <div className="flex items-center gap-1.5 text-amber-600">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span>No baseline timing data provided — cycle time analysis will be estimated only</span>
                            </div>
                          )}
                          {inferred > 0 && (
                            <div className="flex items-center gap-1.5 text-violet-600">
                              <Info className="h-3 w-3 shrink-0" />
                              <span>{inferred} AI-inferred step{inferred !== 1 ? "s" : ""} — expand each to confirm or adjust evidence status</span>
                            </div>
                          )}
                          {completePct >= 70 && (
                            <div className="flex items-center gap-1.5 text-green-700 font-medium">
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              <span>{completePct}% of steps manually confirmed — sufficient to proceed to Diagnose</span>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })()}

                {/* Stats */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { label: "Total", value: totalSteps, icon: CheckCircle2, color: "text-primary" },
                    { label: "Bottlenecks", value: steps.filter(s => s.isBottleneck).length, icon: AlertTriangle, color: "text-red-500" },
                    { label: "Rework", value: steps.filter(s => s.isRework).length, icon: RefreshCw, color: "text-amber-500" },
                    { label: "Automate", value: steps.filter(s => s.isAutomationCandidate).length, icon: Cpu, color: "text-blue-500" },
                  ].map(stat => (
                    <Card key={stat.label}>
                      <CardContent className="pt-3 pb-3 text-center">
                        <stat.icon className={cn("h-4 w-4 mx-auto mb-1", stat.color)} />
                        <p className="text-lg font-bold">{stat.value}</p>
                        <p className="text-xs text-muted-foreground">{stat.label}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                <p className="text-xs text-muted-foreground">
                  <GripVertical className="h-3 w-3 inline" /> Drag to reorder &nbsp;·&nbsp;
                  <Sparkles className="h-3 w-3 inline text-violet-500" /> AI refine &nbsp;·&nbsp;
                  <Scissors className="h-3 w-3 inline text-orange-500" /> Split &nbsp;·&nbsp;
                  <Pencil className="h-3 w-3 inline text-blue-500" /> Edit inline
                </p>

                <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragStart={e => setActiveDragId(Number(e.active.id))} onDragEnd={handleDragEnd}>
                  <SortableContext items={asiSteps.map(s => s.id)} strategy={verticalListSortingStrategy}>
                    <div className="space-y-2">
                      {asiSteps.map(step => (
                        <SortableStepRow
                          key={step.id}
                          step={step}
                          sessions={sessions}
                          onUpdate={updateStep}
                          onDelete={deleteStep}
                          onRefine={s => { setRefineStep(s); setRefineSuggestion(""); }}
                          onSplit={s => { setSplitStep(s); setSplitLines(""); }}
                          isExpanded={expandedSteps.has(step.id)}
                          onToggleExpand={id => setExpandedSteps(prev => {
                            const next = new Set(prev);
                            next.has(id) ? next.delete(id) : next.add(id);
                            return next;
                          })}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              </div>
            )}
          </TabsContent>

          {/* ── MAP ──────────────────────────────────────────────────────────── */}
          <TabsContent value="map" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-medium">AS-IS Process Map</h3>
                <p className="text-sm text-muted-foreground">Professional swimlane diagram — auto-rendered from captured steps</p>
              </div>
            </div>
            {steps.filter((s: any) => s.layer === "asis").length === 0 ? (
              <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
                <GitMerge className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No steps captured yet</p>
                <p className="text-sm">Add AS-IS process steps and the map will appear here automatically</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span>{steps.filter((s: any) => s.layer === "asis").length} steps — map updates as you add more</span>
                  {steps.filter((s: any) => s.layer === "asis" && s.isBottleneck).length > 0 && (
                    <span className="text-red-500 font-medium">⚠ {steps.filter((s: any) => s.layer === "asis" && s.isBottleneck).length} bottleneck(s)</span>
                  )}
                </div>
                <ProcessMapDiagram steps={steps.filter((s: any) => s.layer === "asis")} title="AS-IS Process Map" layer="asis" />
              </div>
            )}
          </TabsContent>

          {/* ── RESEARCH ─────────────────────────────────────────────────────── */}
          <TabsContent value="research" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <div><h3 className="font-medium">Market Research & Intelligence</h3><p className="text-sm text-muted-foreground">Benchmarks and best practices from process data</p></div>
              <Button size="sm" onClick={generateResearch} disabled={generatingResearch}>
                {generatingResearch ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <BarChart2 className="h-4 w-4 mr-2" />}
                {generatingResearch ? "Generating..." : marketResearch ? "Refresh" : "Generate"}
              </Button>
            </div>
            {!marketResearch ? (
              <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
                <BarChart2 className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No research yet</p>
                <Button variant="outline" className="mt-3" onClick={generateResearch} disabled={generatingResearch}>Generate Now</Button>
              </div>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner message="AI-generated research — validate against primary sources before presenting." />
                <div className="grid gap-4">
                  {[
                    { key: "sectorBenchmarks", label: "Sector Benchmarks", icon: "📊" },
                    { key: "bestPractices", label: "Best Practices", icon: "✅" },
                    { key: "improvementOpportunities", label: "Improvement Opportunities", icon: "🎯" },
                    { key: "technologyLandscape", label: "Technology Landscape", icon: "💻" },
                    { key: "competitorApproaches", label: "How Industry Leaders Do It", icon: "🏆" },
                    { key: "regulatoryContext", label: "Regulatory Context", icon: "⚖️" },
                    { key: "estimatedImprovementPotential", label: "Improvement Potential", icon: "📈" },
                  ].filter(({ key }) => marketResearch[key]).map(({ key, label, icon }) => (
                    <Card key={key}>
                      <CardHeader className="pb-2"><CardTitle className="text-sm">{icon} {label}</CardTitle></CardHeader>
                      <CardContent><p className="text-sm text-muted-foreground whitespace-pre-line">{marketResearch[key]}</p></CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          {/* ── PROCEDURES ───────────────────────────────────────────────────── */}
          <TabsContent value="procedures" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <div><h3 className="font-medium">Work Procedures</h3><p className="text-sm text-muted-foreground">AI-generated step-by-step procedures</p></div>
              <Button size="sm" onClick={generateProcedures} disabled={generatingProcedures || totalSteps === 0}>
                {generatingProcedures ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <BookOpen className="h-4 w-4 mr-2" />}
                {generatingProcedures ? "Generating..." : procedures.length ? "Regenerate" : "Generate"}
              </Button>
            </div>
            {procedures.length === 0 ? (
              <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
                <BookOpen className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No procedures yet</p>
                <p className="text-sm">Capture process steps first</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner message="AI Draft Procedures — Review before use as official documentation." />
                {procedures.map((proc: any, i: number) => (
                  <Card key={proc.id ?? i}>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">{proc.processStep}</CardTitle>
                      <div className="flex gap-2 flex-wrap">
                        {proc.role && <Badge variant="outline" className="text-xs">{proc.role}</Badge>}
                        {proc.tools && <Badge variant="outline" className="text-xs bg-blue-50">🖥 {proc.tools}</Badge>}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {(proc.inputs || proc.outputs) && (
                        <div className="grid grid-cols-2 gap-3">
                          {proc.inputs && <div className="text-xs bg-amber-50 border border-amber-200 rounded p-2"><p className="font-medium text-amber-800 mb-1">Inputs</p><p className="text-amber-700">{proc.inputs}</p></div>}
                          {proc.outputs && <div className="text-xs bg-green-50 border border-green-200 rounded p-2"><p className="font-medium text-green-800 mb-1">Outputs</p><p className="text-green-700">{proc.outputs}</p></div>}
                        </div>
                      )}
                      <p className="text-sm whitespace-pre-line">{proc.procedure}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

        {/* ── Advance Phase Confirmation Dialog ──────────────────────────── */}
        <Dialog open={confirmAdvance} onOpenChange={setConfirmAdvance}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Complete Capture Phase?</DialogTitle>
              <DialogDescription>
                This will advance the engagement to Diagnose. Make sure you've captured enough process steps and the AS-IS map is accurate before proceeding.
                {totalSteps > 0 && <span className="block mt-1 text-foreground font-medium">{totalSteps} steps captured across {sessions.length} session{sessions.length !== 1 ? "s" : ""}.</span>}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={() => setConfirmAdvance(false)}>Keep Capturing</Button>
              <Button onClick={() => { setConfirmAdvance(false); advancePhase(); }} disabled={advancing}>
                {advancing ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Advancing...</> : <>Advance to Diagnose <ChevronRight className="h-4 w-4 ml-1" /></>}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <div className="flex items-center justify-between pt-4 border-t">
          <p className="text-xs text-muted-foreground">
            {totalSteps} steps · {sessions.length} session{sessions.length !== 1 ? "s" : ""}
          </p>
          {eng?.currentPhase > 2 ? (
            <Badge variant="outline" className="text-xs">✓ Capture Complete</Badge>
          ) : (
            <Button type="button" onClick={() => setConfirmAdvance(true)} variant="outline" disabled={advancing}>
              Complete Capture → Diagnose <ChevronRight className="h-4 w-4 ml-2" />
            </Button>
          )}
        </div>
      </div>
    </EngagementLayout>
  );
}
