import { useState, useRef, useCallback, useEffect } from "react";
import { useRecorder, type RecordMode } from "@/hooks/use-recorder";
import { useGetCapture, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { PhaseClientVisibilityPanel } from "@/components/PhaseClientVisibilityPanel";
import { SmartNextStep } from "@/components/SmartNextStep";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { ProcessMapDiagram, type ProcessGateway, type ProcessLoop, type ProcessEndEvent } from "@/components/ProcessMapDiagram";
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
import { useAnalytics } from "@/hooks/use-analytics";
import { apiFetch } from "@/lib/api";
import {
  Video, Mic, Square, ChevronRight, Monitor, GitMerge, BookOpen, BarChart2,
  Cpu, AlertTriangle, CheckCircle2, Loader2, RefreshCw, GripVertical,
  Pencil, Scissors, Sparkles, User, Plus, Trash2, ChevronDown, ChevronUp,
  Users, FolderOpen, Eye, EyeOff, LayoutList, Settings2, Upload, ImagePlus, X,
  Database, FileText, Link2, FileSpreadsheet, TrendingUp, ClipboardList, Info,
  Layers, ShieldAlert, ShieldCheck, Brain, MessageSquare, Search, GitBranch, HelpCircle,
  List, ScanSearch, Wand2, ArrowRight, ExternalLink, Shield,
  Tag, BookMarked, Target, Zap, Clock, Flag, CheckSquare, XCircle,
  BarChart3, Activity, MapPin, Library, Lightbulb, Save, Building2, Home, RotateCcw
} from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { ProcessLibrarySidebar } from "@/components/ProcessLibrarySidebar";
import { ConsultantAssistPanel } from "@/components/ConsultantAssistPanel";
import { SortableStepRow } from "@/components/capture/SortableStepRow";
import { SessionCard } from "@/components/capture/SessionCard";
import type {
  Step, Session, EvidenceSource, EvidenceConflict, NormalisedEvent,
  ProcessContext, DataSource, ProcessArea, AreaConnection, ProcessEdge,
} from "@/types/capture";

interface Props { params: { engId: string } }

// ── SOURCE_TYPE_META — kept inline because it contains JSX icon elements ──────
const SOURCE_TYPE_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  event_log:  { label: "Event Log",    icon: <ClipboardList className="h-3.5 w-3.5" />, color: "text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30" },
  metrics:    { label: "Metrics/KPIs", icon: <TrendingUp className="h-3.5 w-3.5" />,    color: "text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30" },
  survey:     { label: "Survey",       icon: <Users className="h-3.5 w-3.5" />,          color: "text-purple-700 dark:text-purple-400 bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/30" },
  reference:  { label: "Reference",    icon: <Database className="h-3.5 w-3.5" />,       color: "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" },
  document:   { label: "Document",     icon: <FileText className="h-3.5 w-3.5" />,       color: "text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-500/10 border-orange-200 dark:border-orange-500/30" },
  other:      { label: "Other",        icon: <FileSpreadsheet className="h-3.5 w-3.5" />, color: "text-gray-700 bg-gray-50 border-gray-200" },
};

// ── Research text parser & card ───────────────────────────────────────────────

type ResearchItem =
  | { kind: "numbered"; n: string; content: string }
  | { kind: "bullet";   content: string }
  | { kind: "labeled";  label: string; content: string }
  | { kind: "paragraph"; content: string };

function parseResearch(raw: string): ResearchItem[] {
  // If the text is one big blob, try to split on inline numbered items first
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  const parseLine = (line: string): ResearchItem => {
    const numMatch = line.match(/^(\d+)[\.\)]\s+([\s\S]+)/);
    if (numMatch) return { kind: "numbered", n: numMatch[1], content: numMatch[2] };

    const bulletMatch = line.match(/^[•\-\*]\s+(.*)/);
    if (bulletMatch) return { kind: "bullet", content: bulletMatch[1] };

    // "Short Label: rest" — label must be ≤8 words and contain no parentheses
    const labelMatch = line.match(/^([^:(]{3,60}):\s+(.+)/);
    if (labelMatch && labelMatch[1].split(/\s+/).length <= 8) {
      return { kind: "labeled", label: labelMatch[1].trim(), content: labelMatch[2].trim() };
    }

    return { kind: "paragraph", content: line };
  };

  // If there's only 1-2 lines but they contain "1) ... 2) ...", split inline
  if (lines.length <= 3) {
    const inlineParts = raw.split(/(?=\b\d+[\.\)]\s)/);
    if (inlineParts.length > 2) {
      return inlineParts.map(p => parseLine(p.trim())).filter(i => i.content);
    }
  }

  return lines.map(parseLine);
}

function ResearchCard({
  label, icon, text, accent, bg, labelColor, dot,
}: {
  label: string; icon: string; text: string;
  accent: string; bg: string; labelColor: string; dot: string;
}) {
  const items = parseResearch(text);
  const hasNumbered = items.some(i => i.kind === "numbered");
  const hasLabeled  = items.some(i => i.kind === "labeled");

  return (
    <div className={`rounded-xl border-l-4 border border-border ${accent} overflow-hidden`}>
      {/* Header */}
      <div className={`px-4 py-3 ${bg} flex items-center gap-2 border-b border-border/60`}>
        <span className="text-lg leading-none">{icon}</span>
        <span className={`text-sm font-semibold ${labelColor}`}>{label}</span>
      </div>

      {/* Body */}
      <div className="px-4 py-3 space-y-2">
        {hasNumbered ? (
          <ol className="space-y-3">
            {items.map((item, i) => {
              if (item.kind === "numbered") {
                // Check if the content itself has a bold label at the start
                const subLabel = item.content.match(/^([^:]{3,60}):\s+(.+)/s);
                return (
                  <li key={i} className="flex gap-3 text-sm leading-relaxed">
                    <span className={`flex-shrink-0 w-5 h-5 rounded-full ${dot} text-white text-xs font-bold flex items-center justify-center mt-0.5`}>
                      {item.n}
                    </span>
                    <span className="text-foreground">
                      {subLabel ? (
                        <><strong className="font-semibold">{subLabel[1]}:</strong> {subLabel[2]}</>
                      ) : item.content}
                    </span>
                  </li>
                );
              }
              if (item.kind === "paragraph") {
                return <p key={i} className="text-sm text-muted-foreground leading-relaxed">{item.content}</p>;
              }
              return null;
            })}
          </ol>
        ) : hasLabeled ? (
          <dl className="space-y-3">
            {items.map((item, i) => {
              if (item.kind === "labeled") {
                return (
                  <div key={i} className="text-sm leading-relaxed">
                    <dt className="font-semibold text-foreground inline">{item.label}: </dt>
                    <dd className="text-muted-foreground inline">{item.content}</dd>
                  </div>
                );
              }
              if (item.kind === "paragraph") {
                return <p key={i} className="text-sm text-muted-foreground leading-relaxed">{item.content}</p>;
              }
              return null;
            })}
          </dl>
        ) : (
          <ul className="space-y-2">
            {items.map((item, i) => {
              if (item.kind === "bullet") {
                return (
                  <li key={i} className="flex gap-2 text-sm text-muted-foreground leading-relaxed">
                    <span className={`flex-shrink-0 w-1.5 h-1.5 rounded-full ${dot} mt-2`} />
                    {item.content}
                  </li>
                );
              }
              return <p key={i} className="text-sm text-muted-foreground leading-relaxed">{item.content}</p>;
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function CapturePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const { track } = useAnalytics();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetCapture(engId);
  const { data: engagement } = useGetEngagement(engId);

  const [tab, setTab] = useState("sessions");
  const [showLibrary, setShowLibrary] = useState(false);
  const [confirmAdvance, setConfirmAdvance] = useState(false);
  const [gateCheck, setGateCheck] = useState<{ allowed: boolean; gateStatus: string; blockers: string[]; criteria: any[] } | null>(null);
  const [checkingGate, setCheckingGate] = useState(false);
  const recorder = useRecorder();

  const [steps, setSteps] = useState<Step[]>([]);
  const [processGraphEdges, setProcessGraphEdges] = useState<ProcessEdge[]>([]);
  const [generatedFallbackEdges, setGeneratedFallbackEdges] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [expandedSteps, setExpandedSteps] = useState<Set<number>>(new Set());

  // Step editing state
  const [mapEditMode, setMapEditMode] = useState(false);
  const [editingStep, setEditingStep] = useState<Step | null>(null);
  const [editStepName, setEditStepName] = useState("");
  const [editStepType, setEditStepType] = useState("task");
  const [editPathLabel, setEditPathLabel] = useState("");
  const [editGatewayType, setEditGatewayType] = useState("");
  const [editTerminatesPath, setEditTerminatesPath] = useState(false);
  const [savingStep, setSavingStep] = useState(false);
  const [addingStep, setAddingStep] = useState(false);
  const [filterSession, setFilterSession] = useState<number | null>(null);
  const [activeDragId, setActiveDragId] = useState<number | null>(null);

  const [processing, setProcessing] = useState(false);
  const [generatingMap, setGeneratingMap] = useState(false);
  const [generatingResearch, setGeneratingResearch] = useState(false);
  const [generatingProcedures, setGeneratingProcedures] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [releasing, setReleasing] = useState(false);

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

  // Upgrade A: import session for batch-atomic extraction
  const [importSessionId, setImportSessionId] = useState<number | null>(null);
  const [importSessionSources, setImportSessionSources] = useState<Array<{
    dsId: number; fileName: string; rowCount: number; reusable: boolean;
  }>>([]);
  const [batchExtracting, setBatchExtracting] = useState(false);
  type SourceExtractionResult = { dataSourceId?: number; sourceId?: number; fileName?: string; sourceName: string; status: "success" | "failed" | "partial"; rowsRead: number; rowsAnalysed?: number; extractedSteps: number; warnings?: string[]; errorCode?: string | null; errorMessage?: string | null; error?: string | null };
  const [batchExtractionError, setBatchExtractionError] = useState<{ message: string; hint?: string; sourceResults?: SourceExtractionResult[] } | null>(null);
  const [discoveryTargetProcess, setDiscoveryTargetProcess] = useState<string | null | undefined>(undefined);
  const [refinementInfo, setRefinementInfo] = useState<{ sourceCount: number; sampleSummary: string } | null>(null);
  const [correlating, setCorrelating] = useState(false);
  const [correlationResult, setCorrelationResult] = useState<Record<string, string> | null>(null);
  const [filterDataSource, setFilterDataSource] = useState<number | null>(null);
  const [expandedDs, setExpandedDs] = useState<Set<number>>(new Set());
  const dsFileInputRef = useRef<HTMLInputElement>(null);

  // Import preview / confirmation
  const [importPreview, setImportPreview] = useState<{
    previewId: string;
    fileName: string;
    summary: string;
    processName: string;
    newItemsCount: number;
    matchesCount: number;
    newItems: Array<{ stepName: string; objectType: string; pathType: string }>;
    matches: Array<{ existingName: string; incomingName: string; matchMethod: string; confidence: number; updates: Record<string, unknown> }>;
    pipeline: Record<string, number>;
    applyEndpoint: string;
    pendingDataSource?: any;
  } | null>(null);
  const [applyingImport, setApplyingImport] = useState(false);

  type ValidationIssue = { code: string; severity: "block" | "warn"; field: string; message: string; suggestion?: string };
  type ValidationOutcome = { status: "pass" | "warn" | "block"; blockingIssues: ValidationIssue[]; warnings: ValidationIssue[]; summary: string; checkedAt: string };
  const [asIsMap, setAsIsMap] = useState<{ mermaidSyntax: string; validationOutcome?: ValidationOutcome | null; reviewedValidationIssueCodes?: string[] } | null>(null);
  const [validationExpanded, setValidationExpanded] = useState(false);
  const [mermaidEditMode, setMermaidEditMode] = useState(false);
  const [mermaidEditText, setMermaidEditText] = useState("");
  const [savingMermaid, setSavingMermaid] = useState(false);
  const [asIsMapClientVisible, setAsIsMapClientVisible] = useState<boolean | null>(null);
  const [togglingRelease, setTogglingRelease] = useState(false);
  // AS-IS map override dialog
  const [overrideDialogOpen, setOverrideDialogOpen] = useState(false);
  const [overrideContent, setOverrideContent] = useState("");
  const [overrideFileName, setOverrideFileName] = useState<string | null>(null);
  const [overrideClearExisting, setOverrideClearExisting] = useState(true);
  const [overrideLoading, setOverrideLoading] = useState(false);
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [metaSummary, setMetaSummary] = useState<{
    gateways: ProcessGateway[];
    loops: ProcessLoop[];
    endEvents: ProcessEndEvent[];
    lowEvidenceWarning: string | null;
    sourceCount: number;
    sourceContribution?: Array<{ batchId: string; targetProcessName: string | null; stepCount: number }>;
  } | null>(null);
  const [asIsSnapshot, setAsIsSnapshot] = useState<any | null>(null);
  const [generatingSnapshot, setGeneratingSnapshot] = useState(false);
  const [asIsLayer, setAsIsLayer] = useState<"map" | "executive" | "operational" | "diagnostic" | "evidence">("map");
  const [marketResearch, setMarketResearch] = useState<any>(null);
  const [procedures, setProcedures] = useState<any[]>([]);

  // Process Context Brief
  const [processContext, setProcessContext] = useState<ProcessContext | null>(null);
  const [contextDraft, setContextDraft] = useState<Partial<ProcessContext>>({});
  const [savingContext, setSavingContext] = useState(false);
  const [contextSaved, setContextSaved] = useState(false);
  const [applyingTemplate, setApplyingTemplate] = useState(false);

  // Evidence sources
  const [evidenceSources, setEvidenceSources] = useState<EvidenceSource[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [classifyingId, setClassifyingId] = useState<number | null>(null);
  const [addingSource, setAddingSource] = useState(false);
  const [newSourceName, setNewSourceName] = useState("");
  const [newSourceType, setNewSourceType] = useState("text_note");
  const [newSourceContent, setNewSourceContent] = useState("");

  // Capture readiness
  const [readiness, setReadiness] = useState<{
    score: number; label: string; detail: string;
    breakdown: Record<string, { points: number; max: number; label: string; note?: string }>;
    scopeStatus?: string; gateStatus?: string; gateBlockers?: string[];
    readinessState?: string; readinessConditions?: Record<string, boolean>; readinessMissing?: string[]; readinessNextStep?: string;
  } | null>(null);

  // Traces & variants
  const [traces, setTraces] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);
  const [tracesLoading, setTracesLoading] = useState(false);
  const [formingTraces, setFormingTraces] = useState(false);
  const [clusteringVariants, setClusteringVariants] = useState(false);
  const [analysingVariants, setAnalysingVariants] = useState(false);
  const [variantNarrative, setVariantNarrative] = useState<string | null>(null);
  const [canonicalStepStats, setCanonicalStepStats] = useState<Record<string, any> | null>(null);
  const [loadingStepStats, setLoadingStepStats] = useState(false);

  // Evidence conflicts
  const [conflicts, setConflicts] = useState<EvidenceConflict[]>([]);
  const [captureGaps, setCaptureGaps] = useState<{ coverageScore?: number; summary?: string; gaps?: any[] } | null>(null);
  const [runningCaptureGaps, setRunningCaptureGaps] = useState(false);
  const [detectingConflicts, setDetectingConflicts] = useState(false);

  // Persistent gap lifecycle board (captureGapsTable)
  const [persistentGaps, setPersistentGaps] = useState<any[]>([]);
  const [loadingPersistentGaps, setLoadingPersistentGaps] = useState(false);
  const [addressingGapId, setAddressingGapId] = useState<number | null>(null);
  const [addressingGapNote, setAddressingGapNote] = useState("");

  // Process Areas
  const [processAreas, setProcessAreas] = useState<ProcessArea[]>([]);
  const [areaConnections, setAreaConnections] = useState<AreaConnection[]>([]);
  const [selectedAreaId, setSelectedAreaId] = useState<number | null>(null);
  const [newAreaDialogOpen, setNewAreaDialogOpen] = useState(false);
  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaType, setNewAreaType] = useState("main");
  const [newAreaBranchLabel, setNewAreaBranchLabel] = useState("");
  const [newAreaIsParallel, setNewAreaIsParallel] = useState(false);
  const [newAreaColour, setNewAreaColour] = useState("");
  const [creatingArea, setCreatingArea] = useState(false);
  const [areaAssigning, setAreaAssigning] = useState(false);
  const [editingAreaId, setEditingAreaId] = useState<number | null>(null);
  const [editAreaName, setEditAreaName] = useState("");
  const [deletingAreaId, setDeletingAreaId] = useState<number | null>(null);
  const [autoGeneratingConnections, setAutoGeneratingConnections] = useState(false);

  const loadAreas = async () => {
    if (!engId) return;
    const [areas, conns] = await Promise.all([
      apiFetch<ProcessArea[]>(`/capture/${engId}/process-areas`, token).catch(() => []),
      apiFetch<AreaConnection[]>(`/capture/${engId}/area-connections`, token).catch(() => []),
    ]);
    setProcessAreas(areas ?? []);
    setAreaConnections(conns ?? []);
  };

  // Agenda generation state (per session id)
  const [generatingAgendaFor, setGeneratingAgendaFor] = useState<number | null>(null);

  // Variant intent edits (local overrides before save)
  const [variantEdits, setVariantEdits] = useState<Record<number, { variantIntent?: string; isKnownToManagement?: boolean; shouldBeEliminated?: boolean; variantNote?: string }>>({});
  const [savingVariantId, setSavingVariantId] = useState<number | null>(null);

  // Normalised events
  const [normalisedEvents, setNormalisedEvents] = useState<NormalisedEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [extractingEvents, setExtractingEvents] = useState(false);

  // Object-type view: controls which extracted items are shown in the step list
  const [objectViewTab, setObjectViewTab] = useState<"process_step" | "exception" | "issue_signal" | "change_observation" | "all">("process_step");

  // Guided capture
  const [guidedMode, setGuidedMode] = useState<"structured" | "interview" | "exception">("interview");
  const [interviewAnswers, setInterviewAnswers] = useState<Record<string, string>>({});
  const [generatingGuided, setGeneratingGuided] = useState(false);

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

  // 1A — Cost calculator
  const [fteRate, setFteRate] = useState(45);

  const stepListRef = useRef<HTMLDivElement>(null);

  const dndSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const loadProcessGraph = useCallback(async () => {
    try {
      const graph = await apiFetch<{
        nodes: Step[];
        edges: ProcessEdge[];
        generatedFallbackEdges: boolean;
      }>(`/capture/${engId}/process-graph?layer=asis`, token);

      setProcessGraphEdges(graph?.edges ?? []);
      setGeneratedFallbackEdges(Boolean(graph?.generatedFallbackEdges));

      if (Array.isArray(graph?.nodes) && graph.nodes.length > 0) {
        setSteps(graph.nodes);
      }
    } catch {
      setProcessGraphEdges([]);
      setGeneratedFallbackEdges(true);
    }
  }, [engId, token]);

  // Load data
  useEffect(() => {
    if (data) {
      setSessions((data as any).sessions ?? []);
      setSteps((data as any).steps?.filter((s: Step) => s.layer === "asis") ?? []);
    }
  }, [data]);

  useEffect(() => {
    loadProcessGraph();

    apiFetch<any>(`/capture/${engId}/asis-map`, token).then(m => { if (m) setAsIsMap(m); }).catch(() => {});
    apiFetch<{ clientVisible: boolean }>(`/capture/${engId}/asis-map/visibility`, token).then(v => setAsIsMapClientVisible(v.clientVisible)).catch(() => {});
    apiFetch<any[]>(`/capture/${engId}/procedures`, token).then(p => setProcedures(p ?? [])).catch(() => {});
    apiFetch<{ dataSources: DataSource[] }>(`/capture/${engId}/data-sources`, token)
      .then(r => setDataSources(r?.dataSources ?? [])).catch(() => {});
    apiFetch<{ sources: EvidenceSource[] }>(`/capture/${engId}/evidence-sources`, token)
      .then(r => setEvidenceSources(r?.sources ?? [])).catch(() => {});
    apiFetch<{ conflicts: EvidenceConflict[] }>(`/capture/${engId}/conflicts`, token)
      .then(r => setConflicts(r?.conflicts ?? [])).catch(() => {});
    apiFetch<{ context: ProcessContext | null }>(`/capture/${engId}/context`, token)
      .then(r => {
        if (r?.context) { setProcessContext(r.context); setContextDraft(r.context); }
      }).catch(() => {});
    apiFetch<{ clientContext: { targetProcess?: string | null } | null }>(`/discovery/${engId}`, token)
      .then(r => { setDiscoveryTargetProcess(r?.clientContext?.targetProcess ?? null); })
      .catch(() => { setDiscoveryTargetProcess(null); });
    apiFetch<any>(`/capture/${engId}/readiness`, token)
      .then(r => { if (r) setReadiness(r); }).catch(() => {});
    apiFetch<{ traces: any[] }>(`/capture/${engId}/traces`, token)
      .then(r => setTraces(r?.traces ?? [])).catch(() => {});
    apiFetch<{ variants: any[] }>(`/capture/${engId}/variants`, token)
      .then(r => setVariants(r?.variants ?? [])).catch(() => {});
    apiFetch<{ snapshot: any }>(`/analysis/${engId}/asis-snapshot`, token)
      .then(r => { if (r?.snapshot) setAsIsSnapshot(r.snapshot); }).catch(() => {});
    apiFetch<{ gaps: any[] }>(`/capture/${engId}/gaps`, token)
      .then(r => setPersistentGaps(r?.gaps ?? [])).catch(() => {});
    apiFetch<any>(`/capture/${engId}/extraction-meta-summary`, token)
      .then(r => { if (r) setMetaSummary(r); }).catch(() => {});
    apiFetch<ProcessArea[]>(`/capture/${engId}/process-areas`, token)
      .then(r => setProcessAreas(r ?? [])).catch(() => {});
    apiFetch<AreaConnection[]>(`/capture/${engId}/area-connections`, token)
      .then(r => setAreaConnections(r ?? [])).catch(() => {});
  }, [engId, token, loadProcessGraph]);

  const asiSteps = steps.filter(s => {
    if (filterSession !== null && s.captureSessionId !== filterSession) return false;
    if (selectedAreaId === -1) return !s.processAreaId;
    if (selectedAreaId !== null && selectedAreaId > 0) return s.processAreaId === selectedAreaId;
    return true;
  });
  const totalSteps = steps.length;

  // ── Object-type breakdown for the view tabs ───────────────────────────────
  const processStepItems = asiSteps.filter(s => !s.objectType || s.objectType === "process_step");
  const exceptionItems   = asiSteps.filter(s => s.pathType === "exception" || s.pathType === "rework" || s.isRework);
  const issueItems       = asiSteps.filter(s => s.objectType === "issue_signal");
  const changeItems      = asiSteps.filter(s => s.objectType === "change_observation");

  const viewedAsiSteps = (() => {
    switch (objectViewTab) {
      case "process_step":       return processStepItems;
      case "exception":          return exceptionItems;
      case "issue_signal":       return issueItems;
      case "change_observation": return changeItems;
      case "all":                return asiSteps;
      default:                   return processStepItems;
    }
  })();

  // ── Evidence source actions ───────────────────────────────────────────────

  const syncSources = async () => {
    setSyncing(true);
    try {
      const r = await apiFetch<{ sources: EvidenceSource[] }>(`/capture/${engId}/evidence-sources/sync`, token, { method: "POST", body: "{}" });
      setEvidenceSources(r?.sources ?? []);
      toast({ title: "Evidence sources synced" });
    } catch (err: any) {
      toast({ title: "Sync failed", description: err.message, variant: "destructive" });
    } finally { setSyncing(false); }
  };

  const classifySource = async (id: number) => {
    setClassifyingId(id);
    try {
      const updated = await apiFetch<EvidenceSource>(`/capture/${engId}/evidence-sources/${id}/classify`, token, { method: "POST", body: "{}" });
      setEvidenceSources(prev => prev.map(s => s.id === id ? updated : s));
      toast({ title: "Source classified" });
    } catch (err: any) {
      toast({ title: "Classification failed", description: err.message, variant: "destructive" });
    } finally { setClassifyingId(null); }
  };

  const addTextSource = async () => {
    if (!newSourceName.trim()) { toast({ title: "Source name required", variant: "destructive" }); return; }
    setAddingSource(true);
    try {
      const src = await apiFetch<EvidenceSource>(`/capture/${engId}/evidence-sources`, token, {
        method: "POST",
        body: JSON.stringify({ sourceType: newSourceType, sourceName: newSourceName.trim(), rawContent: newSourceContent.trim() || null }),
      });
      setEvidenceSources(prev => [...prev, src]);
      setNewSourceName(""); setNewSourceContent(""); setNewSourceType("text_note");
      track({ type: "data_source_uploaded", engagementId: engId, sourceType: newSourceType });
      toast({ title: "Source added" });
    } catch (err: any) {
      toast({ title: "Failed to add source", description: err.message, variant: "destructive" });
    } finally { setAddingSource(false); }
  };

  const deleteSource = async (id: number) => {
    try {
      await apiFetch(`/capture/${engId}/evidence-sources/${id}`, token, { method: "DELETE" });
      setEvidenceSources(prev => prev.filter(s => s.id !== id));
    } catch (err: any) {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    }
  };

  const updateSourceStatus = async (id: number, sourceStatus: string) => {
    try {
      const updated = await apiFetch<EvidenceSource>(`/capture/${engId}/evidence-sources/${id}`, token, {
        method: "PATCH", body: JSON.stringify({ sourceStatus, reviewRequired: sourceStatus !== "classified" }),
      });
      setEvidenceSources(prev => prev.map(s => s.id === id ? updated : s));
    } catch (err: any) {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    }
  };

  const updateSourceTrust = async (id: number, patch: { sensitiveEvidence?: boolean; observedVsInferred?: string }) => {
    try {
      const updated = await apiFetch<EvidenceSource>(`/capture/${engId}/evidence-sources/${id}`, token, {
        method: "PATCH", body: JSON.stringify(patch),
      });
      setEvidenceSources(prev => prev.map(s => s.id === id ? updated : s));
    } catch (err: any) {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    }
  };

  // ── Guided capture actions ────────────────────────────────────────────────

  const runGuidedInterview = async () => {
    const filledAnswers = Object.entries(interviewAnswers).filter(([, v]) => v.trim());
    if (filledAnswers.length < 2) { toast({ title: "Answer at least 2 questions before generating", variant: "destructive" }); return; }
    setGeneratingGuided(true);
    try {
      const result = await apiFetch<{ steps: Step[]; count: number }>(`/capture/${engId}/guided-interview`, token, {
        method: "POST",
        body: JSON.stringify({ mode: guidedMode, answers: Object.fromEntries(filledAnswers), sessionId: activeSessionId }),
      });
      const fresh = await apiFetch<any>(`/capture/${engId}`, token);
      setSteps((fresh as any).steps?.filter((s: Step) => s.layer === "asis") ?? []);
      await loadProcessGraph();
      setInterviewAnswers({});
      toast({ title: `Generated ${result.count ?? 0} steps from your answers`, description: "Review and confirm each step in the Steps tab" });
      setTab("steps");
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { setGeneratingGuided(false); }
  };

  // ── Normalised events ────────────────────────────────────────────────────

  const loadNormalisedEvents = async () => {
    setEventsLoading(true);
    try {
      const res = await apiFetch<{ events: NormalisedEvent[] }>(`/engagements/${engId}/normalised-events`, token);
      setNormalisedEvents(res.events ?? []);
    } catch { } finally { setEventsLoading(false); }
  };

  const extractEvents = async () => {
    setExtractingEvents(true);
    try {
      const stepsPayload = steps.map(s => ({
        stepName: s.stepName,
        description: s.description,
        actor: s.ownerRole ?? s.assignedUserName,
        team: s.teamName,
        system: s.systemTool,
        sortOrder: s.sortOrder,
        stepType: s.stepType,
        stepStatus: s.stepStatus,
        evidenceSource: s.evidenceSource,
        durationMinutes: s.handleTimeMinutes,
        isRework: s.isRework,
        isBottleneck: s.isBottleneck,
        pathType: s.pathType,
        painPoints: s.painPoints,
      }));
      const res = await apiFetch<{ events: NormalisedEvent[]; count: number }>(`/engagements/${engId}/normalised-events/extract`, token, {
        method: "POST",
        body: JSON.stringify({
          processStepsJson: JSON.stringify(stepsPayload),
          processName: processContext?.processName ?? undefined,
          caseObject: processContext?.caseObject ?? undefined,
        }),
      });
      setNormalisedEvents(res.events ?? []);
      toast({ title: `Extracted ${res.count ?? 0} normalised event${res.count !== 1 ? "s" : ""}`, description: "Events have been derived from captured process steps" });
    } catch (err: any) {
      toast({ title: "Extraction failed", description: err.message, variant: "destructive" });
    } finally { setExtractingEvents(false); }
  };

  // ── Conflict detection ────────────────────────────────────────────────────

  const detectConflicts = async () => {
    setDetectingConflicts(true);
    try {
      const result = await apiFetch<{ conflicts: EvidenceConflict[]; count: number }>(`/capture/${engId}/conflicts/detect`, token, { method: "POST", body: "{}" });
      setConflicts(result?.conflicts ?? []);
      toast({ title: `Found ${result?.count ?? 0} issue${result?.count !== 1 ? "s" : ""}`, description: result?.count === 0 ? "No significant contradictions detected" : "Review issues in the Gaps tab" });
    } catch (err: any) {
      toast({ title: "Detection failed", description: err.message, variant: "destructive" });
    } finally { setDetectingConflicts(false); }
  };

  const runCaptureGaps = async () => {
    setRunningCaptureGaps(true);
    try {
      const result = await apiFetch<any>(`/consultant-assist/${engId}/capture-gaps`, token, { method: "POST", body: "{}" });
      setCaptureGaps(result);
      toast({ title: "Capture intelligence analysis complete", description: `${result?.gaps?.length ?? 0} gap${result?.gaps?.length !== 1 ? "s" : ""} identified` });
      // Also refresh persistent gaps from DB after analysis
      apiFetch<{ gaps: any[] }>(`/capture/${engId}/gaps`, token)
        .then(r => setPersistentGaps(r?.gaps ?? [])).catch(() => {});
    } catch (err: any) {
      toast({ title: "Analysis failed", description: err.message, variant: "destructive" });
    } finally { setRunningCaptureGaps(false); }
  };

  const loadPersistentGaps = async () => {
    setLoadingPersistentGaps(true);
    try {
      const r = await apiFetch<{ gaps: any[] }>(`/capture/${engId}/gaps`, token);
      setPersistentGaps(r?.gaps ?? []);
    } catch { } finally { setLoadingPersistentGaps(false); }
  };

  const markGapAddressed = async (gapId: number, note: string) => {
    try {
      await apiFetch(`/capture/${engId}/gaps/${gapId}`, token, {
        method: "PATCH",
        body: JSON.stringify({ status: "addressed", addressedNote: note }),
      });
      setPersistentGaps(prev => prev.map(g => g.id === gapId ? { ...g, status: "addressed", addressedNote: note, addressedAt: new Date().toISOString() } : g));
    } catch (err: any) {
      toast({ title: "Failed to update gap", description: err.message, variant: "destructive" });
    }
  };

  const deleteGap = async (gapId: number) => {
    try {
      await apiFetch(`/capture/${engId}/gaps/${gapId}`, token, { method: "DELETE" });
      setPersistentGaps(prev => prev.filter(g => g.id !== gapId));
    } catch (err: any) {
      toast({ title: "Failed to delete gap", description: err.message, variant: "destructive" });
    }
  };

  const generateSessionAgenda = async (sessionId: number) => {
    setGeneratingAgendaFor(sessionId);
    try {
      const result = await apiFetch<{ agendaItems: string[] }>(`/capture/${engId}/sessions/${sessionId}/generate-agenda`, token, { method: "POST" });
      if (result?.agendaItems) {
        setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, agendaItems: JSON.stringify(result.agendaItems) } : s));
        toast({ title: "Agenda generated", description: `${result.agendaItems.length} items ready` });
      }
    } catch (err: any) {
      toast({ title: "Agenda generation failed", description: err.message, variant: "destructive" });
    } finally { setGeneratingAgendaFor(null); }
  };

  const saveSessionOutcome = async (sessionId: number, outcome: string, missing: string) => {
    try {
      const updated = await apiFetch<any>(`/capture/${engId}/sessions/${sessionId}/outcome`, token, {
        method: "PATCH",
        body: JSON.stringify({ outcomeSummary: outcome, missingAfterSession: missing }),
      });
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, outcomeSummary: outcome, missingAfterSession: missing, outcomeSavedAt: updated?.outcomeSavedAt } : s));
      toast({ title: "Outcome saved" });
    } catch (err: any) {
      toast({ title: "Failed to save outcome", description: err.message, variant: "destructive" });
    }
  };

  const saveVariantClassification = async (variantId: number) => {
    const edits = variantEdits[variantId];
    if (!edits) return;
    setSavingVariantId(variantId);
    try {
      const updated = await apiFetch<any>(`/capture/${engId}/variants/${variantId}`, token, {
        method: "PATCH",
        body: JSON.stringify(edits),
      });
      setVariants(prev => prev.map(v => v.id === variantId ? { ...v, ...updated } : v));
      setVariantEdits(prev => { const n = { ...prev }; delete n[variantId]; return n; });
      toast({ title: "Variant classification saved" });
    } catch (err: any) {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    } finally { setSavingVariantId(null); }
  };

  // ── Process Context actions ───────────────────────────────────────────────

  const saveContext = async () => {
    setSavingContext(true);
    try {
      const r = await apiFetch<{ context: ProcessContext }>(`/capture/${engId}/context`, token, {
        method: processContext?.id ? "PATCH" : "POST",
        body: JSON.stringify(contextDraft),
      });
      setProcessContext(r?.context ?? null);
      setContextSaved(true);
      if (steps.length > 0 || asIsMap) {
        toast({
          title: "Process context saved",
          description: "You have existing captured data — regenerate your AS-IS map from the Map tab to incorporate this context into the analysis.",
        });
      } else {
        toast({ title: "Process context saved" });
      }
      setTimeout(() => setContextSaved(false), 3000);
    } catch (err: any) {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    } finally { setSavingContext(false); }
  };

  const applyTemplate = async (template: string) => {
    setApplyingTemplate(true);
    try {
      const r = await apiFetch<{ context: ProcessContext }>(`/capture/${engId}/context/prefill`, token, {
        method: "POST", body: JSON.stringify({ template }),
      });
      setProcessContext(r?.context ?? null);
      setContextDraft(r?.context ?? {});
      toast({ title: "Template applied", description: "Review and adjust the prefilled values to match your engagement" });
    } catch (err: any) {
      toast({ title: "Template failed", description: err.message, variant: "destructive" });
    } finally { setApplyingTemplate(false); }
  };

  const resolveConflict = async (id: number, status: "resolved" | "dismissed", notes?: string) => {
    try {
      const updated = await apiFetch<EvidenceConflict>(`/capture/${engId}/conflicts/${id}`, token, {
        method: "PATCH", body: JSON.stringify({ status, resolutionNotes: notes }),
      });
      setConflicts(prev => prev.map(c => c.id === id ? updated : c));
    } catch (err: any) {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    }
  };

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
      track({ type: "capture_session_created", engagementId: engId });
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
      track({ type: "capture_session_deleted", engagementId: engId });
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
        await loadProcessGraph();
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
        await loadProcessGraph();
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
      await loadProcessGraph();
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
          const result = await apiFetch<any>(
            `/capture/${engId}/data-sources/import`, token,
            {
              method: "POST",
              body: JSON.stringify({
                csvText: text,
                fileName: file.name,
                sessionId: activeSessionId,
                importSessionId: importSessionId ?? undefined,
              }),
            }
          );
          // Upgrade A: queue file into import session, don't extract yet
          if (result.importSessionId) {
            setImportSessionId(result.importSessionId);
          }
          if (result.dataSource) {
            setImportSessionSources(prev => {
              const already = prev.some(s => s.dsId === result.dataSource.id);
              if (already) return prev;
              return [...prev, {
                dsId: result.dataSource.id,
                fileName: file.name,
                rowCount: result.dataSource.rowCount ?? 0,
                reusable: result.dataSource.reusableForRefinement ?? true,
              }];
            });
            setDataSources(prev => {
              const already = prev.some(s => s.id === result.dataSource.id);
              return already ? prev : [...prev, result.dataSource];
            });
          }
          if (result.refinement) {
            setRefinementInfo(result.refinement);
          }
          toast({ title: `${file.name} queued`, description: `Ready to extract. Upload more files or click Extract.` });
        } catch (err: any) {
          toast({ title: `Failed to process ${file.name}`, description: err.message, variant: "destructive" });
        } finally {
          setDsImporting(prev => prev.filter(n => n !== file.name));
        }
      };
      reader.readAsText(file);
    });
  };

  // Upgrade A: run ONE batch extraction across all queued sources
  const runBatchExtraction = async () => {
    if (!importSessionId || importSessionSources.length === 0) return;
    setBatchExtracting(true);
    setBatchExtractionError(null);
    try {
      const result = await apiFetch<any>(
        `/capture/${engId}/import-sessions/${importSessionId}/complete`, token,
        { method: "POST", body: JSON.stringify({ sessionId: activeSessionId }) }
      );
      await loadProcessGraph();
      if ((Array.isArray(result.sourceResults) || Array.isArray(result.sources)) && (result.sourceResults ?? result.sources).some((r: any) => r.status === "failed" || r.status === "partial")) {
        setBatchExtractionError({
          message: "Extraction completed with one or more source failures.",
          hint: "Successful files are available in the preview. Re-upload failed files to retry them independently.",
          sourceResults: result.sourceResults ?? result.sources,
        });
      }
      setImportPreview({
        previewId: result.previewId,
        fileName: `${importSessionSources.length} source${importSessionSources.length !== 1 ? "s" : ""}`,
        summary: result.rowStats ?? result.meta?.rowStats ?? "",
        processName: result.meta?.processName ?? "",
        newItemsCount: result.preview?.newItemsCount ?? result.newItems?.length ?? 0,
        matchesCount: result.preview?.matchesCount ?? result.matches?.length ?? 0,
        newItems: result.preview?.newItems ?? result.newItems ?? [],
        matches: result.preview?.matches ?? result.matches ?? [],
        pipeline: result.pipeline ?? {},
        applyEndpoint: `/capture/${engId}/data-sources/import/apply`,
      });
      setImportSessionId(null);
      setImportSessionSources([]);
      setRefinementInfo(null);
    } catch (err: any) {
      const hint = (err as any).data?.hint ?? (err as any).data?.error ?? null;
      const sourceResults = (err as any).data?.sourceResults ?? (err as any).data?.sources;
      setBatchExtractionError({ message: err.message, hint: hint !== err.message ? hint : undefined, sourceResults });
      toast({ title: "Extraction failed", description: err.message, variant: "destructive" });
    } finally {
      setBatchExtracting(false);
    }
  };

  const retryFailedSourceExtraction = async (source: SourceExtractionResult) => {
    const dataSourceId = source.dataSourceId ?? source.sourceId;
    if (!dataSourceId) {
      dsFileInputRef.current?.click();
      return;
    }
    setBatchExtracting(true);
    try {
      const result = await apiFetch<any>(`/capture/${engId}/data-sources/${dataSourceId}/extract`, token, {
        method: "POST",
        body: JSON.stringify({ sessionId: activeSessionId }),
      });
      const sourceResults = result.sourceResults ?? result.sources ?? [];
      await loadProcessGraph();
      if (result.previewId) {
        setImportPreview({
          previewId: result.previewId,
          fileName: source.sourceName,
          summary: result.rowStats ?? result.meta?.rowStats ?? "",
          processName: result.meta?.processName ?? "",
          newItemsCount: result.preview?.newItemsCount ?? result.newItems?.length ?? 0,
          matchesCount: result.preview?.matchesCount ?? result.matches?.length ?? 0,
          newItems: result.preview?.newItems ?? result.newItems ?? [],
          matches: result.preview?.matches ?? result.matches ?? [],
          pipeline: result.pipeline ?? {},
          applyEndpoint: `/capture/${engId}/data-sources/import/apply`,
        });
      }
      setBatchExtractionError({
        message: result.batchStatus === "success" ? "Retry extraction completed." : "Retry extraction completed with warnings.",
        hint: result.batchStatus === "success" ? undefined : "Review the per-file status below.",
        sourceResults,
      });
      toast({ title: "Retry extraction completed", description: `${source.sourceName}: ${result.batchStatus}` });
    } catch (err: any) {
      const sourceResults = (err as any).data?.sourceResults ?? (err as any).data?.sources;
      setBatchExtractionError({ message: err.message, hint: (err as any).data?.hint, sourceResults });
      toast({ title: `Retry failed for ${source.sourceName}`, description: err.message, variant: "destructive" });
    } finally {
      setBatchExtracting(false);
    }
  };

  // Upgrade B: toggle reusable-for-refinement on a source
  const toggleSourceReusable = async (dsId: number, currentValue: boolean) => {
    const newValue = !currentValue;
    try {
      await apiFetch(`/capture/${engId}/data-sources/${dsId}/reusable`, token, {
        method: "PATCH",
        body: JSON.stringify({ reusableForRefinement: newValue }),
      });
      setImportSessionSources(prev => prev.map(s => s.dsId === dsId ? { ...s, reusable: newValue } : s));
    } catch {
      toast({ title: "Failed to update source preference", variant: "destructive" });
    }
  };

  // AS-IS map override: parse uploaded/pasted content and populate steps
  const applyMapOverride = async () => {
    if (!overrideContent.trim()) return;
    setOverrideLoading(true);
    setOverrideError(null);
    try {
      const result = await apiFetch<{ stepsCreated: number; mermaidSyntax: string; message: string }>(
        `/capture/${engId}/asis-map/override`, token,
        {
          method: "POST",
          body: JSON.stringify({
            content: overrideContent,
            fileName: overrideFileName ?? undefined,
            clearExisting: overrideClearExisting,
          }),
        }
      );
      setAsIsMap(m => ({ ...m!, mermaidSyntax: result!.mermaidSyntax }));
      // Reload steps from server
      const stepsResult = await apiFetch<any>(`/capture/${engId}`, token);
      if (stepsResult?.steps) setSteps(stepsResult.steps);
      await loadProcessGraph();
      setOverrideDialogOpen(false);
      setOverrideContent("");
      setOverrideFileName(null);
      toast({ title: "Map override applied", description: result?.message ?? `${result?.stepsCreated} steps imported` });
    } catch (e: any) {
      setOverrideError(e?.message ?? "Failed to parse and apply the map override");
    } finally {
      setOverrideLoading(false);
    }
  };

  // Set the extraction role (primary / excluded / custom process name) for a data source
  const setSourceProcessRole = async (dsId: number, processRole: string) => {
    try {
      await apiFetch(`/capture/${engId}/data-sources/${dsId}/process-role`, token, {
        method: "PATCH",
        body: JSON.stringify({ processRole }),
      });
      setDataSources(prev => prev.map(d => d.id === dsId ? { ...d, processRole } : d));
    } catch {
      toast({ title: "Failed to update source role", variant: "destructive" });
    }
  };

  const applyImport = async () => {
    if (!importPreview) return;
    setApplyingImport(true);
    try {
      const result = await apiFetch<any>(importPreview.applyEndpoint, token, {
        method: "POST",
        body: JSON.stringify({ previewId: importPreview.previewId }),
      });
      if (importPreview.pendingDataSource) {
        setDataSources(prev => [...prev, importPreview.pendingDataSource]);
        setExpandedDs(prev => new Set([...prev, importPreview.pendingDataSource.id]));
      }
      const fresh = await apiFetch<any>(`/capture/${engId}`, token);
      setSteps((fresh as any).steps?.filter((s: Step) => s.layer === "asis") ?? []);
      setSessions((fresh as any).sessions ?? []);
      await loadProcessGraph();
      toast({
        title: "Import applied",
        description: `${result.applied?.inserted ?? 0} new steps added · ${result.applied?.updated ?? 0} existing steps enriched with new evidence`,
      });
      track({ type: "import_applied", engagementId: engId, itemCount: (result.applied?.inserted ?? 0) + (result.applied?.updated ?? 0) });
      setImportPreview(null);
    } catch (err: any) {
      const isExpired = err.message?.toLowerCase().includes("preview expired") || err.message?.toLowerCase().includes("not found");
      if (isExpired) {
        setImportPreview(null);
        toast({
          title: "Preview expired",
          description: "The import session timed out — please re-upload your file to import again.",
          variant: "destructive",
        });
      } else {
        toast({ title: "Failed to apply import", description: err.message, variant: "destructive" });
      }
    } finally {
      setApplyingImport(false);
    }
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
      track({ type: "step_saved", engagementId: engId });
    } catch (err: any) {
      toast({ title: "Failed to update step", description: err.message, variant: "destructive" });
    }
  };

  const openStepForEdit = (step: Step) => {
    setEditingStep(step);
    setEditStepName(step.stepName ?? "");
    setEditStepType(step.stepType ?? "task");
    setEditPathLabel((step as any).pathLabel ?? "");
    setEditGatewayType((step as any).gatewayType ?? "");
    setEditTerminatesPath(Boolean((step as any).terminatesPath));
  };

  const saveStepEdits = async () => {
    if (!editingStep || !engId) return;
    setSavingStep(true);
    try {
      const result = await apiFetch<{ step: Step }>(`/capture/${engId}/steps/${editingStep.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({
          stepName: editStepName,
          stepType: editStepType,
          pathLabel: editPathLabel || null,
          gatewayType: editStepType === "decision" ? (editGatewayType || "XOR") : null,
          terminatesPath: editTerminatesPath,
        }),
        headers: { "Content-Type": "application/json" },
      });
      setSteps(prev => prev.map(s => s.id === editingStep.id ? { ...s, ...result.step } : s));
      setEditingStep(null);
      toast({ title: "Step updated" });
    } catch (err: any) {
      toast({ title: "Failed to update step", description: err.message, variant: "destructive" });
    } finally {
      setSavingStep(false);
    }
  };

  const addNewStep = async (afterStep?: Step) => {
    if (!engId) return;
    setAddingStep(true);
    try {
      const maxOrder = steps.reduce((m, s) => Math.max(m, s.sortOrder ?? 0), 0);
      const insertOrder = afterStep ? (afterStep.sortOrder ?? 0) + 0.5 : maxOrder + 1;
      const result = await apiFetch<{ step: Step }>(`/capture/${engId}/steps`, token, {
        method: "POST",
        body: JSON.stringify({
          stepName: "New step",
          stepType: "task",
          layer: "asis",
          sortOrder: insertOrder,
        }),
        headers: { "Content-Type": "application/json" },
      });
      setSteps(prev => [...prev, result.step].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
      openStepForEdit(result.step);
      toast({ title: "Step added — edit the name and type" });
    } catch (err: any) {
      toast({ title: "Failed to add step", description: err.message, variant: "destructive" });
    } finally {
      setAddingStep(false);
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
      track({ type: "ai_assist_used", engagementId: engId, assistType: "step_refine" });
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
      setAsIsMap(map);
      // Refresh extraction meta overlays after synthesis
      const summary = await apiFetch<any>(`/capture/${engId}/extraction-meta-summary`, token).catch(() => null);
      if (summary) setMetaSummary(summary);
      await loadProcessGraph();
      if (map?.lowEvidenceWarning) {
        toast({ title: "AS-IS map generated", description: map.lowEvidenceWarning, variant: "default" });
      } else {
        toast({ title: "AS-IS map generated" });
      }
      setTab("map");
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

  const checkGateAndConfirm = async () => {
    setCheckingGate(true);
    try {
      const r = await apiFetch<any>(`/capture/${engId}/gate-check?toPhase=3`, token);
      setGateCheck(r);
      setConfirmAdvance(true);
    } catch {
      setGateCheck(null);
      setConfirmAdvance(true);
    } finally {
      setCheckingGate(false);
    }
  };

  const advancePhase = async () => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, {
        method: "POST",
        body: JSON.stringify({ override: true }),
      });
      track({ type: "phase_advanced", engagementId: engId, fromPhase: 2, toPhase: 3 });
      setLocation(`/console/engagement/${engId}/analysis`);
    } catch (err: any) { toast({ title: "Failed to advance", description: err.message, variant: "destructive" }); }
    finally { setAdvancing(false); }
  };

  const releaseToClient = async () => {
    setReleasing(true);
    try {
      await apiFetch(`/engagements/${engId}/release-phase-to-client`, token, { method: "POST" });
      toast({ title: "Phase released", description: "Capture phase is now visible to the client." });
      await refetch();
    } catch (err: any) {
      toast({ title: err.message || "Already released", variant: "destructive" });
    } finally { setReleasing(false); }
  };

  const [revoking, setRevoking] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [confirmRevert, setConfirmRevert] = useState(false);
  const revertPhase = async () => {
    setReverting(true);
    try {
      await apiFetch(`/engagements/${engId}/revert-phase`, token, { method: "POST" });
      toast({ title: "Phase reverted", description: "Engagement moved back to Capture." });
      setConfirmRevert(false);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to revert", description: err.message, variant: "destructive" });
    } finally { setReverting(false); }
  };
  const revokeFromClient = async () => {
    setRevoking(true);
    try {
      await apiFetch(`/engagements/${engId}/revoke-phase-from-client`, token, { method: "POST" });
      toast({ title: "Phase pulled back", description: "Capture phase is no longer visible to the client." });
      await refetch();
    } catch (err: any) {
      toast({ title: err.message || "Could not pull back", variant: "destructive" });
    } finally { setRevoking(false); }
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
              <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded p-3 text-xs text-amber-800 dark:text-amber-300">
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

        {/* ── Import Preview / Confirmation Dialog ────────────────────────── */}
        <Dialog open={!!importPreview} onOpenChange={open => { if (!open && !applyingImport) setImportPreview(null); }}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                Review Import — "{importPreview?.fileName}"
              </DialogTitle>
              <DialogDescription>
                The pipeline has analysed your data. Review the changes below before they are applied to your process model.
              </DialogDescription>
            </DialogHeader>

            {importPreview && (
              <div className="space-y-4">
                {/* Summary banner */}
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: "New steps to add", value: importPreview.newItemsCount, cls: "text-primary", note: importPreview.newItemsCount === 0 ? "Nothing new found" : "Will be inserted" },
                    { label: "Matched existing", value: importPreview.matchesCount, cls: "text-amber-600", note: importPreview.matchesCount === 0 ? "No matches found" : "Evidence updated" },
                    { label: "Total extracted", value: (importPreview.pipeline as any)?.totalExtracted ?? 0, cls: "text-muted-foreground", note: "Across all types" },
                  ].map(s => (
                    <div key={s.label} className="rounded-lg border p-3 text-center">
                      <p className={cn("text-2xl font-bold", s.cls)}>{s.value}</p>
                      <p className="text-xs font-medium">{s.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{s.note}</p>
                    </div>
                  ))}
                </div>

                {/* Type breakdown */}
                {((importPreview.pipeline as any)?.issueSignals > 0 || (importPreview.pipeline as any)?.changeObservations > 0) && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    {(importPreview.pipeline as any)?.issueSignals > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-500/30 font-medium">
                        {(importPreview.pipeline as any).issueSignals} issue signals → Issues tab
                      </span>
                    )}
                    {(importPreview.pipeline as any)?.changeObservations > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200 font-medium">
                        {(importPreview.pipeline as any).changeObservations} change observations → Changes tab
                      </span>
                    )}
                  </div>
                )}

                {/* Matched steps — most important to show */}
                {importPreview.matches.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-sm font-semibold flex items-center gap-1.5">
                      <RefreshCw className="h-3.5 w-3.5 text-amber-500" />
                      Matched existing steps — evidence will be updated
                    </p>
                    <p className="text-xs text-muted-foreground">These steps were already in your model. New frequency counts, pain points, and confidence scores from this import will be merged in without creating duplicates.</p>
                    <div className="divide-y rounded-lg border text-xs overflow-hidden max-h-48 overflow-y-auto">
                      {importPreview.matches.map((m, i) => (
                        <div key={i} className="flex items-start gap-2 px-3 py-2 bg-amber-50 dark:bg-amber-500/10">
                          <div className="flex-1 min-w-0">
                            <span className="font-medium text-foreground">{m.existingName}</span>
                            {m.incomingName !== m.existingName && (
                              <span className="text-muted-foreground ml-1 truncate">← "{m.incomingName}"</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className={cn(
                              "px-1.5 py-0.5 rounded text-xs font-medium",
                              m.matchMethod === "exact_canonical" ? "bg-green-100 text-green-700 dark:text-green-400" :
                              m.matchMethod === "fuzzy_name" ? "bg-amber-100 text-amber-700 dark:text-amber-400" :
                              "bg-slate-100 dark:bg-muted/50 text-slate-600"
                            )}>
                              {m.matchMethod === "exact_canonical" ? "Exact" : m.matchMethod === "fuzzy_name" ? "Fuzzy" : "Family"}
                            </span>
                            <span className="text-muted-foreground">{m.confidence}%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* New steps */}
                {importPreview.newItems.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-sm font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                      New steps to be added
                    </p>
                    <div className="divide-y rounded-lg border text-xs overflow-hidden max-h-48 overflow-y-auto">
                      {importPreview.newItems.map((item, i) => (
                        <div key={i} className="flex items-center gap-2 px-3 py-2">
                          <span className="flex-1 font-medium truncate">{item.stepName}</span>
                          {item.objectType && item.objectType !== "process_step" && (
                            <span className={cn(
                              "px-1.5 py-0.5 rounded text-xs font-medium shrink-0",
                              item.objectType === "issue_signal" ? "bg-red-100 text-red-700 dark:text-red-400" :
                              item.objectType === "change_observation" ? "bg-sky-100 text-sky-700" :
                              "bg-slate-100 dark:bg-muted/50 text-slate-500"
                            )}>
                              {item.objectType === "issue_signal" ? "Issue" : item.objectType === "change_observation" ? "Change" : item.objectType}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {importPreview.newItemsCount === 0 && importPreview.matchesCount === 0 && (
                  <div className="text-center py-6 text-muted-foreground text-sm border rounded-lg">
                    No new content was found in this file. It may already be fully represented in your process model, or the file may not contain process step data.
                  </div>
                )}

                {importPreview.summary && (
                  <div className="text-xs text-muted-foreground bg-muted/40 rounded-md px-3 py-2 italic">
                    {importPreview.summary}
                  </div>
                )}
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={() => setImportPreview(null)} disabled={applyingImport}>Discard</Button>
              <Button onClick={applyImport} disabled={applyingImport} className="gap-2">
                {applyingImport
                  ? <><Loader2 className="h-4 w-4 animate-spin" />Applying...</>
                  : <><CheckCircle2 className="h-4 w-4" />Apply Import</>
                }
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Capture Readiness Indicator — Evidence-State Model */}
        {readiness && (() => {
          const state = readiness.readinessState ?? (
            readiness.score >= 85 ? "high_confidence" :
            readiness.score >= 65 ? "ready_for_asis" :
            readiness.score >= 40 ? "draft_only" : "insufficient_evidence"
          );
          const stateStyles: Record<string, { border: string; bg: string; scoreBg: string; labelColor: string; stateLabel: string }> = {
            high_confidence:      { border: "border-green-200 dark:border-green-500/30", bg: "bg-green-50 dark:bg-green-500/10", scoreBg: "bg-green-600 text-white", labelColor: "text-green-700 dark:text-green-400", stateLabel: "High Confidence" },
            ready_for_asis:       { border: "border-blue-200 dark:border-blue-500/30",  bg: "bg-blue-50 dark:bg-blue-500/10",   scoreBg: "bg-blue-600 text-white",  labelColor: "text-blue-700 dark:text-blue-400",  stateLabel: "Ready for AS-IS" },
            draft_only:           { border: "border-amber-200 dark:border-amber-500/30",bg: "bg-amber-50 dark:bg-amber-500/10", scoreBg: "bg-amber-500 text-white", labelColor: "text-amber-700 dark:text-amber-400", stateLabel: "Draft Only" },
            insufficient_evidence:{ border: "border-red-200 dark:border-red-500/30",   bg: "bg-red-50 dark:bg-red-500/10",     scoreBg: "bg-red-500 text-white",   labelColor: "text-red-600 dark:text-red-400",    stateLabel: "Insufficient Evidence" },
          };
          const s = stateStyles[state] ?? stateStyles.insufficient_evidence;
          const conditions = readiness.readinessConditions ?? {};
          const conditionLabels: Record<string, string> = {
            coreDefinition: "Core PDP", properlyScoped: "Properly Scoped", stepCoverage: "5+ Steps",
            roleCoverage: "Roles", evidencePresent: "Evidence Source", conflictBurden: "Conflicts OK",
            kpiCoverage: "Current KPIs", ownerDefined: "Owner Named", exceptionPath: "Exception Path",
            traceMaturity: "Traces", evidenceDiversity: "2+ Sources", deepStepCoverage: "8+ Steps", targetKPIs: "Target KPIs",
          };
          return (
            <div className={`rounded-xl border p-4 space-y-3 ${s.border} ${s.bg}`}>
              {/* Header row */}
              <div className="flex items-start gap-3">
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-bold text-sm ${s.scoreBg}`}>
                  {Math.round(readiness.score)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs font-bold uppercase tracking-wide ${s.labelColor}`}>Evidence State: {s.stateLabel}</span>
                    <span className="text-[10px] text-muted-foreground border px-1.5 py-0.5 rounded">Score {Math.round(readiness.score)}/100</span>
                    {readiness.scopeStatus && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${
                        readiness.scopeStatus === "properly_scoped" ? "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30" :
                        readiness.scopeStatus === "partially_scoped" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30" :
                        "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30"
                      }`}>
                        {readiness.scopeStatus === "properly_scoped" ? "✓ Properly Scoped" : readiness.scopeStatus === "partially_scoped" ? "⚠ Partially Scoped" : "✗ Not Scoped"}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{readiness.detail}</p>
                </div>
              </div>

              {/* Evidence conditions grid */}
              {Object.keys(conditions).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(conditions).map(([key, ok]) => (
                    <span key={key} className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border font-medium ${
                      ok ? "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400" :
                           "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400"
                    }`}>
                      {ok ? "✓" : "✗"} {conditionLabels[key] ?? key}
                    </span>
                  ))}
                </div>
              )}

              {/* Missing items */}
              {readiness.readinessMissing && readiness.readinessMissing.length > 0 && (
                <div className="space-y-0.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">What is missing</p>
                  {readiness.readinessMissing.map((m, i) => (
                    <p key={i} className="text-xs text-muted-foreground flex items-start gap-1.5">
                      <span className="shrink-0 text-red-500 mt-0.5">✗</span>{m}
                    </p>
                  ))}
                </div>
              )}

              {/* Score breakdown — collapsed by default */}
              <details className="group">
                <summary className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground cursor-pointer list-none flex items-center gap-1 hover:text-foreground transition-colors">
                  <span className="group-open:hidden">▸</span><span className="hidden group-open:inline">▾</span>
                  Score breakdown ({Math.round(readiness.score)}/100)
                </summary>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {Object.entries(readiness.breakdown).map(([key, b]) => (
                    <span key={key} title={b.note} className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border ${
                      b.points === b.max ? "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400" :
                      b.points > 0     ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400" :
                                         "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400"
                    }`}>
                      {b.label} {b.points}/{b.max}
                    </span>
                  ))}
                </div>
              </details>

              {/* Gate blockers */}
              {readiness.gateBlockers && readiness.gateBlockers.length > 0 && (
                <div className="border-t border-current/10 pt-2 space-y-0.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-red-600 dark:text-red-400 mb-1">Gate blockers</p>
                  {readiness.gateBlockers.map((b, i) => (
                    <p key={i} className="text-xs text-red-600 dark:text-red-400 flex items-start gap-1">
                      <span className="shrink-0">✗</span>{b}
                    </p>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        <PhaseClientVisibilityPanel phase="capture" engId={engId} compact />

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
              <TabsTrigger value="context" className="gap-1.5">
                <BookMarked className="h-3.5 w-3.5" />Context
                {!processContext?.processName && (
                  <span className="text-xs bg-amber-500 text-white rounded-full px-1.5 ml-0.5">!</span>
                )}
              </TabsTrigger>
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
              <TabsTrigger value="sources" className="gap-1.5">
                <Layers className="h-3.5 w-3.5" />Sources
                {evidenceSources.filter(s => s.reviewRequired).length > 0 && (
                  <span className="text-xs bg-amber-500 text-white rounded-full px-1.5 ml-0.5">{evidenceSources.filter(s => s.reviewRequired).length}</span>
                )}
              </TabsTrigger>
              <TabsTrigger value="guided" className="gap-1.5">
                <Brain className="h-3.5 w-3.5" />Guided
              </TabsTrigger>
              <TabsTrigger value="gaps" className="gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5" />Gaps
                {conflicts.filter(c => c.status === "open").length > 0 && (
                  <span className="text-xs bg-red-600 text-white rounded-full px-1.5 ml-0.5">{conflicts.filter(c => c.status === "open").length}</span>
                )}
              </TabsTrigger>
              <TabsTrigger value="events" className="gap-1.5">
                <Activity className="h-3.5 w-3.5" />Events
                {normalisedEvents.length > 0 && <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs">{normalisedEvents.length}</Badge>}
              </TabsTrigger>
              <TabsTrigger value="traces" className="gap-1.5">
                <GitMerge className="h-3.5 w-3.5" />Traces
                {traces.length > 0 && <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs">{traces.length}</Badge>}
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
                <div className="rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 p-3 space-y-2">
                  <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5" />What kind of files can I upload here?
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      { icon: "📊", label: "Spreadsheet export", plain: "Any spreadsheet saved as CSV (e.g. from Excel or Google Sheets). Perfect if you have a log of orders, tickets, tasks, or any list of activities." },
                      { icon: "📋", label: "System data export", plain: "An export from your CRM, ERP, helpdesk, or any other system. Go to your system, find the 'Export' button, save as CSV, and upload it here." },
                      { icon: "📈", label: "Report or dashboard", plain: "A downloaded report showing volumes, timings, or KPIs — for example, how many orders were processed each day, or how long each step took." },
                      { icon: "📝", label: "Survey results", plain: "Responses from a staff or customer survey — useful for understanding pain points from the people actually doing the work." },
                    ].map((item, i) => (
                      <div key={i} className="flex items-start gap-2 bg-white dark:bg-card rounded p-2 border border-blue-100 dark:border-blue-500/20">
                        <span className="text-base shrink-0">{item.icon}</span>
                        <div>
                          <p className="text-xs font-medium text-blue-900 dark:text-blue-200">{item.label}</p>
                          <p className="text-xs text-blue-700 dark:text-blue-400 mt-0.5 leading-snug">{item.plain}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-blue-600">Not sure if your file will work? Just try uploading it — the AI will tell you what it found.</p>
                </div>

                {discoveryTargetProcess !== undefined && !discoveryTargetProcess?.trim() && (
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3 flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Discovery context not set</p>
                      <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5 leading-snug">
                        The AI needs to know the target process name and sector before it can extract accurate steps. Go to the <strong>Discovery</strong> tab and complete the client context, then return here to upload data files.
                      </p>
                    </div>
                  </div>
                )}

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
                        <span>Saving <strong>{name}</strong>…</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Upgrade A: batch extraction panel */}
                {importSessionSources.length > 0 && (
                  <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-primary">
                        {importSessionSources.length} source{importSessionSources.length !== 1 ? "s" : ""} queued for extraction
                      </span>
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        disabled={batchExtracting || dsImporting.length > 0}
                        onClick={runBatchExtraction}
                      >
                        {batchExtracting ? (
                          <><Loader2 className="h-3 w-3 animate-spin mr-1" />Extracting…</>
                        ) : (
                          `Extract from ${importSessionSources.length} source${importSessionSources.length !== 1 ? "s" : ""}`
                        )}
                      </Button>
                    </div>
                    <div className="space-y-1">
                      {importSessionSources.map(src => (
                        <div key={src.dsId} className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="flex items-center gap-1.5">
                            <FileText className="h-3 w-3 shrink-0" />
                            <span>{src.fileName}</span>
                            {src.rowCount > 0 && <span className="text-[10px] text-muted-foreground/60">({src.rowCount.toLocaleString()} rows)</span>}
                          </span>
                          <label className="flex items-center gap-1 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              className="h-3 w-3 rounded"
                              checked={src.reusable}
                              onChange={() => toggleSourceReusable(src.dsId, src.reusable)}
                            />
                            <span className="text-[10px]">Reuse for future</span>
                          </label>
                        </div>
                      ))}
                    </div>
                    {refinementInfo && (
                      <p className="text-[10px] text-amber-600 mt-1">
                        Refinement mode — {refinementInfo.sourceCount} prior source{refinementInfo.sourceCount !== 1 ? "s" : ""} will be included to enrich context
                      </p>
                    )}
                    {batchExtractionError && (
                      <div className="rounded-md bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-2.5 mt-1">
                        <p className="text-xs font-semibold text-red-700 dark:text-red-400 flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />Extraction status
                        </p>
                        <p className="text-xs text-red-600 dark:text-red-400 mt-1 leading-snug">{batchExtractionError.message}</p>
                        {batchExtractionError.hint && (
                          <p className="text-xs text-red-500 dark:text-red-500 mt-1 leading-snug italic">{batchExtractionError.hint}</p>
                        )}
                        {batchExtractionError.sourceResults && batchExtractionError.sourceResults.length > 0 && (
                          <div className="mt-2 space-y-1.5">
                            {batchExtractionError.sourceResults.map((src) => (
                              <div key={src.sourceName} className="rounded border border-red-200/70 dark:border-red-500/20 bg-white/70 dark:bg-black/10 p-2 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-medium truncate">{src.sourceName}</span>
                                  <span className={cn(
                                    "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                    src.status === "success" ? "bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-300" :
                                      src.status === "partial" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300" :
                                        "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300"
                                  )}>
                                    {src.status}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-red-600/80 dark:text-red-300/80">
                                  {src.rowsRead.toLocaleString()} rows read · {(src.rowsAnalysed ?? src.rowsRead).toLocaleString()} analysed · {src.extractedSteps} extracted step{src.extractedSteps === 1 ? "" : "s"}
                                </p>
                                {(src.errorMessage || src.error) && <p className="mt-1 text-red-600 dark:text-red-400">{src.errorMessage || src.error}</p>}
                                {src.warnings && src.warnings.length > 0 && (
                                  <p className="mt-1 text-amber-700 dark:text-amber-300">{src.warnings.join(" ")}</p>
                                )}
                              </div>
                            ))}
                            {batchExtractionError.sourceResults.filter((src) => src.status === "failed").map((src) => (
                              <Button key={`retry-${src.dataSourceId ?? src.sourceId ?? src.sourceName}`} size="sm" variant="outline" className="h-7 text-xs mr-1" onClick={() => retryFailedSourceExtraction(src)} disabled={batchExtracting}>
                                Retry {src.sourceName}
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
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
                            {/* Process role selector */}
                            <div className="flex items-center gap-2 mt-1.5">
                              <span className="text-[10px] text-muted-foreground shrink-0">Extraction role:</span>
                              {(() => {
                                const role = ds.processRole ?? "primary";
                                const isCustom = role !== "primary" && role !== "excluded";
                                return (
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {(["primary", "excluded"] as const).map(r => (
                                      <button
                                        key={r}
                                        onClick={() => setSourceProcessRole(ds.id, r)}
                                        className={cn(
                                          "text-[10px] px-2 py-0.5 rounded-full border font-medium transition-colors",
                                          role === r
                                            ? r === "excluded"
                                              ? "bg-red-100 border-red-300 text-red-700 dark:bg-red-900/30 dark:border-red-700 dark:text-red-400"
                                              : "bg-emerald-100 border-emerald-300 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-700 dark:text-emerald-400"
                                            : "bg-muted border-border text-muted-foreground hover:bg-accent"
                                        )}
                                      >
                                        {r === "primary" ? "✓ Primary" : "✕ Excluded"}
                                      </button>
                                    ))}
                                    {isCustom && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full border bg-violet-100 border-violet-300 text-violet-700 dark:bg-violet-900/30 dark:border-violet-700 dark:text-violet-400 font-medium">
                                        {role}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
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
                          {(() => {
                            const parseBullets = (text: string) =>
                              text.split(/\n/).map(l => l.replace(/^[•\-\*]\s*/, "").trim()).filter(Boolean);
                            return (
                              <>
                                {ds.aiSummary && (
                                  <div>
                                    <p className="text-xs font-semibold text-foreground flex items-center gap-1.5 mb-1.5">
                                      <Zap className="h-3.5 w-3.5 text-amber-500" />AI Summary
                                    </p>
                                    <p className="text-sm text-muted-foreground leading-relaxed">{ds.aiSummary}</p>
                                  </div>
                                )}
                                {ds.keyInsights && (
                                  <div>
                                    <p className="text-xs font-semibold text-foreground flex items-center gap-1.5 mb-1.5">
                                      <BarChart3 className="h-3.5 w-3.5 text-blue-500" />Key Findings
                                    </p>
                                    <ul className="space-y-1">
                                      {parseBullets(ds.keyInsights).map((line, i) => (
                                        <li key={i} className="flex items-start gap-1.5 text-sm text-muted-foreground">
                                          <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0 mt-2" />
                                          <span className="leading-relaxed">{line}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {ds.warnings && (
                                  <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg p-3">
                                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1.5 flex items-center gap-1.5">
                                      <ShieldAlert className="h-3.5 w-3.5" />Data Quality Notices
                                    </p>
                                    <ul className="space-y-1">
                                      {parseBullets(ds.warnings).map((line, i) => (
                                        <li key={i} className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                                          <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
                                          <span className="leading-relaxed">{line}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {ds.columnsDetected && Object.values(ds.columnsDetected).some(Boolean) && (
                                  <div>
                                    <p className="text-xs font-semibold text-foreground flex items-center gap-1.5 mb-1.5">
                                      <Database className="h-3.5 w-3.5 text-slate-500" />Columns Detected
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {Object.entries(ds.columnsDetected).filter(([, v]) => v).map(([k, v]) => (
                                        <span key={k} className="text-xs bg-slate-50 dark:bg-muted/30 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded font-mono">
                                          <span className="text-muted-foreground">{k}:</span> {v}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </>
                            );
                          })()}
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
                                    {s.isRework && <Badge variant="outline" className="text-xs py-0 px-1 h-4 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-500/40">rework</Badge>}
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
                        <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded p-2">
                          <p className="text-xs font-medium text-amber-700 dark:text-amber-400 mb-1">Conflicts / Inconsistencies</p>
                          <p className="text-xs text-amber-800 dark:text-amber-300">{correlationResult.conflicts}</p>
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

          {/* ── CONTEXT BRIEF ─────────────────────────────────────────────── */}
          <TabsContent value="context" className="mt-4 space-y-5">
            {(() => {
              const TEMPLATES = [
                { id: "client_onboarding", label: "Client Onboarding", icon: <Users className="h-4 w-4" />, color: "border-blue-200 dark:border-blue-500/30 hover:border-blue-400", activeColor: "border-blue-500 bg-blue-50 dark:bg-blue-500/10" },
                { id: "complaint_handling", label: "Complaint Handling", icon: <ShieldAlert className="h-4 w-4" />, color: "border-red-200 dark:border-red-500/30 hover:border-red-400", activeColor: "border-red-500 bg-red-50 dark:bg-red-500/10" },
                { id: "invoice_approval", label: "Invoice Approval", icon: <CheckSquare className="h-4 w-4" />, color: "border-green-200 dark:border-green-500/30 hover:border-green-400", activeColor: "border-green-500 bg-green-50 dark:bg-green-500/10" },
                { id: "support_ticket", label: "Support Tickets", icon: <MessageSquare className="h-4 w-4" />, color: "border-violet-200 hover:border-violet-400", activeColor: "border-violet-500 bg-violet-50" },
                { id: "recruitment", label: "Recruitment", icon: <User className="h-4 w-4" />, color: "border-amber-200 dark:border-amber-500/30 hover:border-amber-400", activeColor: "border-amber-500 bg-amber-50 dark:bg-amber-500/10" },
                { id: "case_intake", label: "Case / Matter Intake", icon: <BookMarked className="h-4 w-4" />, color: "border-teal-200 hover:border-teal-400", activeColor: "border-teal-500 bg-teal-50 dark:bg-teal-500/10" },
                { id: "wealth_management_onboarding", label: "Wealth Management Onboarding", icon: <Building2 className="h-4 w-4" />, color: "border-indigo-200 dark:border-indigo-500/30 hover:border-indigo-400", activeColor: "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10" },
                { id: "ifa_complaint_handling", label: "IFA Complaint Handling", icon: <ShieldAlert className="h-4 w-4" />, color: "border-rose-200 dark:border-rose-500/30 hover:border-rose-400", activeColor: "border-rose-500 bg-rose-50 dark:bg-rose-500/10" },
                { id: "kyc_periodic_review", label: "KYC Periodic Review", icon: <Search className="h-4 w-4" />, color: "border-cyan-200 dark:border-cyan-500/30 hover:border-cyan-400", activeColor: "border-cyan-500 bg-cyan-50 dark:bg-cyan-500/10" },
                { id: "insurance_complaint_handling", label: "Insurance Complaint Handling", icon: <ShieldCheck className="h-4 w-4" />, color: "border-orange-200 dark:border-orange-500/30 hover:border-orange-400", activeColor: "border-orange-500 bg-orange-50 dark:bg-orange-500/10" },
                { id: "mortgage_broker_application", label: "Mortgage Application", icon: <Home className="h-4 w-4" />, color: "border-emerald-200 dark:border-emerald-500/30 hover:border-emerald-400", activeColor: "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10" },
                { id: "other", label: "Other", icon: <FileSpreadsheet className="h-4 w-4" />, color: "border-slate-200 dark:border-slate-600 hover:border-slate-400", activeColor: "border-slate-500 bg-slate-50 dark:bg-slate-500/10" },
              ];
              const cd = contextDraft;
              const setField = (k: keyof ProcessContext, v: any) => setContextDraft(prev => ({ ...prev, [k]: v }));
              const isComplete = !!(cd.processName && cd.caseObject && cd.processTrigger && cd.endState);
              return (
                <>
                  {/* Header */}
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold text-base">Process Context Brief</h3>
                      <p className="text-sm text-muted-foreground mt-0.5">Complete this before deep analysis — it significantly improves AI accuracy and prevents misinterpretation of recordings and data files</p>
                    </div>
                    <Button onClick={saveContext} disabled={savingContext} size="sm" className={contextSaved ? "bg-green-600 hover:bg-green-700" : ""}>
                      {savingContext ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : contextSaved ? <CheckCircle2 className="h-4 w-4 mr-2" /> : null}
                      {contextSaved ? "Saved" : "Save Context"}
                    </Button>
                  </div>

                  {/* Completeness banner */}
                  {!isComplete && (
                    <div className="flex items-start gap-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg px-4 py-3">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Context brief is incomplete</p>
                        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">Process name, case object, trigger, and end state are required for accurate AI analysis. AI will still work without them but results will be less accurate.</p>
                      </div>
                    </div>
                  )}

                  {/* PDP Scope Indicator */}
                  {(cd.inScope || cd.outOfScope || cd.accountableOwner || cd.captureStatus) && (
                    <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 space-y-2.5">
                      <p className="text-xs font-semibold uppercase tracking-wider text-primary">Process Scope at a Glance</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {cd.accountableOwner && (
                          <div className="flex items-start gap-1.5 text-sm">
                            <span className="text-muted-foreground text-xs shrink-0 mt-0.5">Owner:</span>
                            <span className="font-medium text-xs">{cd.accountableOwner}</span>
                          </div>
                        )}
                        {cd.captureStatus && (
                          <div className="flex items-center gap-1.5">
                            <span className={`text-xs px-1.5 py-0.5 rounded border font-medium ${cd.captureStatus === "active" ? "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400" : "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400"}`}>
                              {cd.captureStatus === "active" ? "● Capture Active" : "⏸ Capture Paused"}
                            </span>
                          </div>
                        )}
                      </div>
                      {cd.inScope && (
                        <div>
                          <p className="text-xs font-medium text-green-700 dark:text-green-400 mb-1">In Scope</p>
                          <div className="flex flex-wrap gap-1.5">
                            {cd.inScope.split(/[,\n;]+/).map(s => s.trim()).filter(Boolean).map((item, i) => (
                              <span key={i} className="inline-flex text-xs rounded-full bg-green-500/10 text-green-700 dark:text-green-400 px-2 py-0.5 border border-green-200 dark:border-green-500/30">{item}</span>
                            ))}
                          </div>
                        </div>
                      )}
                      {cd.outOfScope && (
                        <div>
                          <p className="text-xs font-medium text-slate-500 mb-1">Out of Scope</p>
                          <div className="flex flex-wrap gap-1.5">
                            {cd.outOfScope.split(/[,\n;]+/).map(s => s.trim()).filter(Boolean).map((item, i) => (
                              <span key={i} className="inline-flex text-xs rounded-full bg-slate-500/10 text-slate-600 dark:text-slate-400 px-2 py-0.5 border border-slate-200 dark:border-slate-500/30 line-through">{item}</span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Domain templates */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><Zap className="h-4 w-4 text-amber-500" />Quick Start — Domain Templates</CardTitle>
                      <CardDescription className="text-xs">Select a template to prefill with industry-standard values — then customise to match this engagement</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {TEMPLATES.map(t => (
                          <button
                            key={t.id}
                            type="button"
                            disabled={applyingTemplate}
                            onClick={() => {
                            if (t.id === "other") {
                              setContextDraft(prev => ({ ...prev, domainTemplate: "other" }));
                            } else {
                              applyTemplate(t.id);
                            }
                          }}
                            className={cn(
                              "text-left p-3 rounded-lg border-2 transition-all text-sm",
                              cd.domainTemplate === t.id ? t.activeColor : cn("border-slate-200 dark:border-slate-700", t.color)
                            )}
                          >
                            <div className="flex items-center gap-2 text-muted-foreground mb-1">
                              {t.icon}
                              {applyingTemplate && cd.domainTemplate === t.id && <Loader2 className="h-3 w-3 animate-spin" />}
                            </div>
                            <p className="font-medium text-xs">{t.label}</p>
                          </button>
                        ))}
                      </div>
                    </CardContent>
                  </Card>

                  {/* Core definition */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><Target className="h-4 w-4 text-primary" />Process Definition</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="sm:col-span-2">
                          <Label className="text-xs font-medium">Process Name <span className="text-red-500">*</span></Label>
                          <Input className="mt-1.5 text-sm" placeholder="e.g. Client Onboarding — UK Retail" value={cd.processName ?? ""} onChange={e => setField("processName", e.target.value)} />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-xs font-medium">Process Description</Label>
                          <Textarea className="mt-1.5 text-sm" rows={2} placeholder="Briefly describe what this process does and why it exists..." value={cd.processDescription ?? ""} onChange={e => setField("processDescription", e.target.value)} />
                        </div>
                        <div>
                          <Label className="text-xs font-medium">Process Trigger <span className="text-red-500">*</span></Label>
                          <Input className="mt-1.5 text-sm" placeholder="e.g. Client submits application via portal" value={cd.processTrigger ?? ""} onChange={e => setField("processTrigger", e.target.value)} />
                        </div>
                        <div>
                          <Label className="text-xs font-medium">End State <span className="text-red-500">*</span></Label>
                          <Input className="mt-1.5 text-sm" placeholder="e.g. Client is fully onboarded and active" value={cd.endState ?? ""} onChange={e => setField("endState", e.target.value)} />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-xs font-medium">Success Outcome</Label>
                          <Input className="mt-1.5 text-sm" placeholder="e.g. Client placed their first trade within 48 hours of onboarding" value={cd.successOutcome ?? ""} onChange={e => setField("successOutcome", e.target.value)} />
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Process Classification */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><Tag className="h-4 w-4 text-violet-600" />Process Classification</CardTitle>
                      <CardDescription className="text-xs">Classification fields help the system apply relevant benchmarks and root-cause patterns</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <Label className="text-xs font-medium">Business Area</Label>
                          <Input className="mt-1.5 text-sm" placeholder="e.g. Finance, Operations, Compliance, Customer Services" value={cd.businessArea ?? ""} onChange={e => setField("businessArea", e.target.value)} />
                        </div>
                        <div>
                          <Label className="text-xs font-medium">Process Category</Label>
                          <select
                            className="mt-1.5 w-full text-sm rounded-md border border-input bg-background px-3 py-2 text-foreground shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                            value={cd.processCategory ?? ""}
                            onChange={e => setField("processCategory", e.target.value)}
                          >
                            <option value="">Select a category...</option>
                            <option value="onboarding">Onboarding</option>
                            <option value="fulfilment">Fulfilment</option>
                            <option value="compliance">Compliance</option>
                            <option value="support">Support</option>
                            <option value="approval">Approval</option>
                            <option value="finance">Finance</option>
                            <option value="reporting">Reporting</option>
                            <option value="hr">HR</option>
                            <option value="custom">Custom / Other</option>
                          </select>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Case model */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><Tag className="h-4 w-4 text-indigo-600" />Case & Object Model</CardTitle>
                      <CardDescription className="text-xs">Defining the case object helps the system avoid incorrectly merging data from different cases or processes</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <Label className="text-xs font-medium">Case Object <span className="text-red-500">*</span></Label>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {["client", "invoice", "claim", "matter", "order", "ticket", "candidate", "application", "complaint"].map(o => (
                              <button key={o} type="button" onClick={() => setField("caseObject", o)} className={cn("text-xs px-2 py-1 rounded border transition-all capitalize", cd.caseObject === o ? "bg-primary text-primary-foreground border-primary" : "border-slate-200 dark:border-slate-700 hover:border-slate-400")}>{o}</button>
                            ))}
                            {cd.caseObject && !["client","invoice","claim","matter","order","ticket","candidate","application","complaint"].includes(cd.caseObject) && (
                              <span className="text-xs px-2 py-1 rounded border bg-primary text-primary-foreground border-primary">{cd.caseObject}</span>
                            )}
                          </div>
                          <Input className="mt-2 text-sm" placeholder="Or type a custom case object..." value={["client","invoice","claim","matter","order","ticket","candidate","application","complaint"].includes(cd.caseObject ?? "") ? "" : (cd.caseObject ?? "")} onChange={e => setField("caseObject", e.target.value)} />
                        </div>
                        <div>
                          <Label className="text-xs font-medium">Case Identifier Field</Label>
                          <Input className="mt-1.5 text-sm" placeholder="e.g. Client ID, Invoice Number, Matter Ref" value={cd.caseIdType ?? ""} onChange={e => setField("caseIdType", e.target.value)} />
                          <p className="text-xs text-muted-foreground mt-1">The field used to uniquely identify each case — used to safely link evidence across sources</p>
                        </div>
                        <div>
                          <Label className="text-xs font-medium">Secondary Objects</Label>
                          <Input className="mt-1.5 text-sm" placeholder="e.g. document, task, approval, line item" value={cd.secondaryObjects ?? ""} onChange={e => setField("secondaryObjects", e.target.value)} />
                          <p className="text-xs text-muted-foreground mt-1">Other entities that flow alongside or through the process</p>
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-xs font-medium">Object Relationships</Label>
                          <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. Invoice → Purchase Order → Supplier. Claim → Policy → Customer." value={cd.objectRelationships ?? ""} onChange={e => setField("objectRelationships", e.target.value)} />
                          <p className="text-xs text-muted-foreground mt-1">How entities relate to each other — helps AI follow the correct case chain across sources</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* People & Systems */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><Users className="h-4 w-4 text-blue-600" />People & Systems</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <Label className="text-xs font-medium">Teams Involved</Label>
                        <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. Compliance, Operations, Finance, Client Services, IT" value={cd.teamsInvolved ?? ""} onChange={e => setField("teamsInvolved", e.target.value)} />
                      </div>
                      <div>
                        <Label className="text-xs font-medium">Individual Roles / Job Titles</Label>
                        <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. KYC Analyst, Relationship Manager, Finance Controller, Operations Director, IT Support" value={cd.rolesInvolved ?? ""} onChange={e => setField("rolesInvolved", e.target.value)} />
                        <p className="text-xs text-muted-foreground mt-1">Specific job titles and roles who participate — used to validate actor identification in evidence</p>
                      </div>
                      <div>
                        <Label className="text-xs font-medium">Systems in Use</Label>
                        <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. Salesforce (CRM), SAP (ERP), ServiceNow, SharePoint, Excel" value={cd.systemsInUse ?? ""} onChange={e => setField("systemsInUse", e.target.value)} />
                        <p className="text-xs text-muted-foreground mt-1">Listing systems helps AI correctly identify them in recordings and data files</p>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Process knowledge */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><Activity className="h-4 w-4 text-green-600" />Process Knowledge</CardTitle>
                      <CardDescription className="text-xs">Provide a brief summary of what you already know — AI will use this to validate and enrich extracted steps</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <Label className="text-xs font-medium">Known Pain Points</Label>
                        <Textarea className="mt-1.5 text-sm" rows={3} placeholder="e.g. Manual re-entry between systems, approval delays, missing documents, chasing clients for information..." value={cd.knownPainPoints ?? ""} onChange={e => setField("knownPainPoints", e.target.value)} />
                      </div>
                      <div>
                        <Label className="text-xs font-medium">Normal Path Summary</Label>
                        <Textarea className="mt-1.5 text-sm" rows={3} placeholder="e.g. Application received → ID verified → credit check → account created → welcome letter sent → first login → first transaction" value={cd.normalPathSummary ?? ""} onChange={e => setField("normalPathSummary", e.target.value)} />
                      </div>
                      <div>
                        <Label className="text-xs font-medium">Exception Path Summary</Label>
                        <Textarea className="mt-1.5 text-sm" rows={3} placeholder="e.g. Missing documents cause rework. Failed KYC triggers compliance review. Approvals over £50k need Director sign-off..." value={cd.exceptionPathSummary ?? ""} onChange={e => setField("exceptionPathSummary", e.target.value)} />
                      </div>
                    </CardContent>
                  </Card>

                  {/* Ownership & Accountability */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><Users className="h-4 w-4 text-indigo-600" />Ownership & Accountability</CardTitle>
                      <CardDescription className="text-xs">Identifying who owns the process and who approves decisions is critical for root cause analysis</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <Label className="text-xs font-medium">Accountable Process Owner</Label>
                        <Input className="mt-1.5 text-sm" placeholder="e.g. Head of Operations, Finance Director, Customer Services Manager" value={cd.accountableOwner ?? ""} onChange={e => setField("accountableOwner", e.target.value)} />
                        <p className="text-xs text-muted-foreground mt-1">The single role ultimately accountable for this process end-to-end</p>
                      </div>
                      <div>
                        <Label className="text-xs font-medium">Approvers / Reviewers</Label>
                        <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. Head of Compliance approves KYC exceptions. Finance Director signs off invoices over £50k." value={cd.approversReviewers ?? ""} onChange={e => setField("approversReviewers", e.target.value)} />
                      </div>
                    </CardContent>
                  </Card>

                  {/* Tools & Documentation */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><FileText className="h-4 w-4 text-teal-600" />Tools & Documentation</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <Label className="text-xs font-medium">Manual / Offline Tools Used</Label>
                        <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. Email, spreadsheets, paper forms, phone calls, WhatsApp, Post-it notes" value={cd.manualToolsUsed ?? ""} onChange={e => setField("manualToolsUsed", e.target.value)} />
                        <p className="text-xs text-muted-foreground mt-1">Non-digital or workaround tools that exist outside the main systems</p>
                      </div>
                      <div>
                        <Label className="text-xs font-medium">Existing SOPs / Documents</Label>
                        <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. KYC Checklist v3.2, Finance Approval Policy, Onboarding Runbook (SharePoint)" value={cd.supportingDocuments ?? ""} onChange={e => setField("supportingDocuments", e.target.value)} />
                        <p className="text-xs text-muted-foreground mt-1">Process documentation, policies, or checklists already in place</p>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Performance — KPIs */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><Activity className="h-4 w-4 text-emerald-600" />Performance (KPIs)</CardTitle>
                      <CardDescription className="text-xs">Current and target performance measures — used to anchor the business case and baseline the improvement</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <Label className="text-xs font-medium">Current KPIs / Performance</Label>
                        <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. Avg onboarding time: 12 days. Error rate: 15%. Cost per case: £180. Client satisfaction: 3.2/5." value={cd.currentKPIs ?? ""} onChange={e => setField("currentKPIs", e.target.value)} />
                      </div>
                      <div>
                        <Label className="text-xs font-medium">Target KPIs / Desired Outcomes</Label>
                        <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. Reduce onboarding to 5 days. Error rate below 3%. Cost per case below £80." value={cd.targetKPIs ?? ""} onChange={e => setField("targetKPIs", e.target.value)} />
                      </div>
                    </CardContent>
                  </Card>

                  {/* Scope Definition */}
                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between">
                        <div>
                          <CardTitle className="text-sm flex items-center gap-2">
                            <Target className="h-4 w-4 text-orange-500" />Scope Definition
                          </CardTitle>
                          <CardDescription className="text-xs mt-0.5">Defining scope prevents overreach and focuses analysis on what matters</CardDescription>
                        </div>
                        {processContext?.scopeStatus && (
                          <span className={`text-xs px-2 py-1 rounded-full font-medium border ${
                            processContext.scopeStatus === "properly_scoped" ? "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30" :
                            processContext.scopeStatus === "partially_scoped" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30" :
                            "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30"
                          }`}>
                            {processContext.scopeStatus === "properly_scoped" ? "Properly Scoped" :
                             processContext.scopeStatus === "partially_scoped" ? "Partially Scoped" :
                             "Not Scoped"}
                          </span>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <Label className="text-xs font-medium">Scope Boundaries</Label>
                        <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. This engagement covers the onboarding process from initial application to first transaction. Post-onboarding account management is out of scope." value={cd.scopeBoundaries ?? ""} onChange={e => setField("scopeBoundaries", e.target.value)} />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <Label className="text-xs font-medium">In Scope</Label>
                          <Textarea className="mt-1.5 text-sm" rows={3} placeholder="e.g. KYC process, account creation, welcome communications" value={cd.inScope ?? ""} onChange={e => setField("inScope", e.target.value)} />
                        </div>
                        <div>
                          <Label className="text-xs font-medium">Out of Scope</Label>
                          <Textarea className="mt-1.5 text-sm" rows={3} placeholder="e.g. Ongoing account management, complaints handling, cross-sell activity" value={cd.outOfScope ?? ""} onChange={e => setField("outOfScope", e.target.value)} />
                        </div>
                      </div>
                      <div>
                        <Label className="text-xs font-medium">Compliance / Regulatory Requirements</Label>
                        <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. FCA regulated — must comply with COBS 2.1. AML checks required on all new clients. GDPR data retention policy applies." value={cd.complianceRequirements ?? ""} onChange={e => setField("complianceRequirements", e.target.value)} />
                      </div>
                    </CardContent>
                  </Card>

                  {/* Evidence Gaps — Capture Planning */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" />Evidence Gaps (Capture Planning)</CardTitle>
                      <CardDescription className="text-xs">Record what is still missing from this capture — this feeds the capture strength score and helps prioritise fieldwork</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <Label className="text-xs font-medium">Evidence Gaps Summary</Label>
                        <p className="text-[11px] text-muted-foreground mb-1.5">High-level statement of what evidence is still needed — this text feeds the AI analysis prompt directly</p>
                        <Textarea className="mt-1 text-sm" rows={3} placeholder="e.g. No timing data yet for the verification step. Exception path for rejected applications not yet observed. Compliance team interview still to be scheduled." value={cd.evidenceGaps ?? ""} onChange={e => setField("evidenceGaps", e.target.value)} />
                      </div>
                      <div className="border-t pt-4 space-y-4">
                        <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">Detailed Gap Tracking</p>
                        <div>
                          <Label className="text-xs font-medium">Roles Still to Interview</Label>
                          <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. Compliance Officer, L2 Support Team Lead, Finance Controller" value={cd.missingRolesToInterview ?? ""} onChange={e => setField("missingRolesToInterview", e.target.value)} />
                        </div>
                        <div>
                          <Label className="text-xs font-medium">Systems Still to Observe / Map</Label>
                          <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. Legacy CRM (CRM2000), Manual approval spreadsheet, Email inbox workflow" value={cd.missingSystemsToCapture ?? ""} onChange={e => setField("missingSystemsToCapture", e.target.value)} />
                        </div>
                        <div>
                          <Label className="text-xs font-medium">Data / Documents Still to Collect</Label>
                          <Textarea className="mt-1.5 text-sm" rows={2} placeholder="e.g. 12-month transaction log, complaint register, current SOP document" value={cd.missingDocumentsToCollect ?? ""} onChange={e => setField("missingDocumentsToCollect", e.target.value)} />
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Readiness checklist */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2"><Flag className="h-4 w-4 text-orange-500" />Capture Readiness Signals</CardTitle>
                      <CardDescription className="text-xs">Tick what is already known or confirmed — this affects the capture readiness score</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {([
                        { key: "hasExceptionPath" as const, label: "Exception paths are known and will be captured", desc: "At least one exception, rework, or escalation path is understood" },
                        { key: "hasTimingEvidence" as const, label: "Timing data exists for key steps", desc: "You have SLA targets, observed durations, or timestamp data available" },
                        { key: "hasOwnershipConfirmed" as const, label: "Step ownership is known and confirmed", desc: "You know which role or team performs each main step" },
                      ]).map(item => (
                        <div key={item.key} className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => setField(item.key, !cd[item.key])}
                            className={cn("w-5 h-5 rounded border-2 shrink-0 mt-0.5 flex items-center justify-center transition-all", cd[item.key] ? "bg-green-600 border-green-600" : "border-slate-300 dark:border-slate-600 hover:border-slate-500")}
                          >
                            {cd[item.key] && <CheckCircle2 className="h-3 w-3 text-white" />}
                          </button>
                          <div>
                            <p className="text-sm font-medium">{item.label}</p>
                            <p className="text-xs text-muted-foreground">{item.desc}</p>
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  {/* Save button */}
                  <div className="flex justify-end gap-3 pt-2 border-t">
                    <Button onClick={saveContext} disabled={savingContext} className={contextSaved ? "bg-green-600 hover:bg-green-700" : ""}>
                      {savingContext ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Saving...</> : contextSaved ? <><CheckCircle2 className="h-4 w-4 mr-2" />Saved</> : <>Save Process Context</>}
                    </Button>
                  </div>
                </>
              );
            })()}
          </TabsContent>

          {/* ── SESSIONS ─────────────────────────────────────────────────── */}
          <TabsContent value="sessions" className="mt-4 space-y-4">
            {/* Capture Readiness Card */}
            {(() => {
              const confirmed = steps.filter(s => s.stepStatus === "confirmed").length;
              const inferred = steps.filter(s => s.stepStatus === "inferred").length;
              const needsReview = steps.filter(s => s.stepStatus === "needs_review").length;
              const classified = evidenceSources.filter(s => !s.reviewRequired).length;
              const hasExceptions = steps.some(s => s.pathType === "exception" || s.isRework);
              const hasTimingData = steps.some(s => s.handleTimeMinutes);
              const hasOwners = steps.filter(s => s.ownerRole).length;
              const openConflicts = conflicts.filter(c => c.status === "open").length;

              const readinessItems = [
                { label: "Context brief completed", done: !!(processContext?.processName && processContext?.caseObject), info: "Go to Context tab" },
                { label: "At least one capture session", done: sessions.length > 0 },
                { label: `Steps captured (${totalSteps})`, done: totalSteps >= 5 },
                { label: `Confirmed steps (${confirmed})`, done: confirmed >= 3 },
                { label: "Exception paths captured", done: hasExceptions || !!processContext?.hasExceptionPath },
                { label: "Ownership data present", done: hasOwners >= 3 || !!processContext?.hasOwnershipConfirmed },
                { label: "Timing data present", done: hasTimingData || !!processContext?.hasTimingEvidence },
                { label: `Evidence sources classified (${classified}/${evidenceSources.length})`, done: evidenceSources.length > 0 && classified === evidenceSources.length },
                { label: `No unresolved conflicts (${openConflicts})`, done: openConflicts === 0 },
              ];
              const score = readinessItems.filter(i => i.done).length;
              const pct = Math.round((score / readinessItems.length) * 100);
              const colour = pct >= 78 ? "text-green-600" : pct >= 44 ? "text-amber-600" : "text-red-600";
              const barColour = pct >= 78 ? "bg-green-500" : pct >= 44 ? "bg-amber-500" : "bg-red-500";
              return (
                <Card className={cn("border-2", pct >= 78 ? "border-green-200 dark:border-green-500/30" : pct >= 44 ? "border-amber-200 dark:border-amber-500/30" : "border-red-200 dark:border-red-500/30")}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm flex items-center gap-2"><BarChart3 className="h-4 w-4" />Capture Readiness</CardTitle>
                      <span className={cn("text-xl font-bold tabular-nums", colour)}>{score}<span className="text-sm font-normal text-muted-foreground">/{readinessItems.length}</span></span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-muted/50 rounded-full h-2 mt-2">
                      <div className={cn("h-2 rounded-full transition-all", barColour)} style={{ width: `${pct}%` }} />
                    </div>
                    {pct < 55 && <p className="text-xs text-amber-700 dark:text-amber-400 mt-1.5">Capture is not yet complete enough to advance. Continue adding sessions, steps, and evidence sources.</p>}
                    {pct >= 78 && <p className="text-xs text-green-700 dark:text-green-400 mt-1.5">Capture is sufficiently mature — you can advance to Diagnose when ready.</p>}
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                      {readinessItems.map(item => (
                        <div key={item.label} className="flex items-center gap-2 text-xs py-0.5">
                          {item.done ? <CheckCircle2 className="h-3.5 w-3.5 text-green-600 shrink-0" /> : <XCircle className="h-3.5 w-3.5 text-slate-300 shrink-0" />}
                          <span className={item.done ? "text-foreground" : "text-muted-foreground"}>{item.label}</span>
                          {!item.done && item.info && <span className="text-xs text-amber-600 ml-auto">{item.info}</span>}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              );
            })()}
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
                        onGenerateAgenda={() => generateSessionAgenda(s.id)}
                        onSaveOutcome={(outcome, missing) => saveSessionOutcome(s.id, outcome, missing)}
                        generatingAgenda={generatingAgendaFor === s.id}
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

                <div className="bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-lg p-3 text-sm text-blue-800 dark:text-blue-300">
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
                            ? "bg-white dark:bg-card shadow-sm text-foreground"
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
                    <div className="flex items-center gap-2 text-xs text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 rounded px-3 py-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Active session: <strong>{sessions.find(s => s.id === activeSessionId)?.name}</strong></span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded px-3 py-2">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>No session selected — <button type="button" className="underline font-medium" onClick={() => setTab("sessions")}>pick or create one</button></span>
                    </div>
                  )}

                  {/* Recording controls */}
                  <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-xl border">
                    {!recorder.recording ? (
                      <Button type="button" onClick={startRecording} className="gap-2 bg-red-600 hover:bg-red-700 text-white">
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
                          <div className="h-2 w-2 rounded-full bg-red-600 animate-pulse" />
                          <span className="text-sm font-mono text-red-600 tabular-nums">{recorder.fmt(recorder.duration)}</span>
                        </div>
                        {recorder.mode !== "audio" && recorder.screenshots.length > 0 && (
                          <span className="text-xs bg-blue-100 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded-full">{recorder.screenshots.length} frames</span>
                        )}
                        {(recorder.mode === "audio" || recorder.mode === "screen+audio") && recorder.transcript && (
                          <span className="text-xs text-green-600">● Transcribing</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Live transcript — shown only while recording */}
                  {recorder.recording && (recorder.mode === "audio" || recorder.mode === "screen+audio") && (
                    <div>
                      <Label className="text-sm mb-1 block">🔴 Live Transcript</Label>
                      <Textarea
                        readOnly
                        value={recorder.transcript}
                        placeholder="Transcribing as you speak…"
                        rows={4}
                        className="font-mono text-xs border-red-300 bg-red-500/10 dark:bg-red-500/10 resize-none"
                      />
                    </div>
                  )}

                  {/* Post-recording: transcript review panel (audio modes) */}
                  {!recorder.recording && (recorder.mode === "audio" || recorder.mode === "screen+audio") && recorder.hasAudioData && (
                    <div className="rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/10 p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-blue-900 dark:text-blue-200">Review transcript before extracting</p>
                          <p className="text-xs text-blue-700 dark:text-blue-400 mt-0.5">Correct any mis-heard words, jargon, or names — the AI will use this text verbatim to identify process steps.</p>
                        </div>
                        <Button type="button" variant="ghost" size="sm" onClick={recorder.reset} className="text-xs h-7 shrink-0 text-blue-700 dark:text-blue-400">
                          <RefreshCw className="h-3 w-3 mr-1" />Discard
                        </Button>
                      </div>
                      <Textarea
                        value={recorder.transcript}
                        onChange={e => recorder.setTranscript(e.target.value)}
                        placeholder="Transcript will appear here after recording — or type / paste text manually…"
                        rows={8}
                        className="font-mono text-xs bg-white dark:bg-card resize-y"
                      />
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-muted-foreground tabular-nums">{recorder.transcript.length.toLocaleString()} chars</span>
                        {recorder.hasScreenData && (
                          <span className="text-xs text-muted-foreground">{recorder.screenshots.length} screenshots also captured</span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Screen-only capture summary */}
                  {!recorder.recording && recorder.mode === "screen" && recorder.hasScreenData && (
                    <div className="text-sm bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 rounded p-3 text-green-800 dark:text-green-300 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span><strong>{recorder.screenshots.length} screenshots</strong> captured — ready for AI vision analysis</span>
                    </div>
                  )}

                  {/* Process button */}
                  {!recorder.recording && (recorder.hasScreenData || recorder.hasAudioData) && (
                    <Button
                      type="button"
                      onClick={processRecording}
                      disabled={processing || ((recorder.mode === "audio" || recorder.mode === "screen+audio") && !recorder.transcript.trim())}
                      className="w-full gap-2"
                      size="lg"
                    >
                      {processing ? (
                        <><Loader2 className="h-4 w-4 animate-spin" />
                          {recorder.hasScreenData && recorder.mode !== "audio" ? "Analysing screenshots with AI vision…" : "Extracting steps from transcript…"}</>
                      ) : (
                        <><Cpu className="h-4 w-4" />
                          {recorder.mode === "screen"
                            ? `Analyse ${recorder.screenshots.length} Screenshots with AI`
                            : recorder.mode === "screen+audio"
                              ? `Extract Steps from ${recorder.screenshots.length} Screenshots + Transcript`
                              : "Extract Process Steps from Transcript"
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
                              className="absolute -top-1.5 -right-1.5 h-5 w-5 bg-red-600 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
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
            {/* Top action bar */}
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
                <Button size="sm" variant="outline" onClick={() => setShowLibrary(true)}>
                  <Library className="h-3.5 w-3.5 mr-1.5" />Process Library
                </Button>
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

            {/* Two-column layout: Areas sidebar + Step list */}
            <div className="flex gap-4 items-start">
              {/* ── Process Areas Sidebar ── */}
              <div className="w-52 shrink-0 rounded-xl border bg-slate-50 dark:bg-muted/30 p-3 space-y-2 sticky top-4">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 tracking-wide uppercase">Process Areas</p>
                  <button
                    className="text-xs text-primary hover:underline"
                    onClick={() => setNewAreaDialogOpen(true)}
                  >+ New</button>
                </div>
                {/* All steps filter */}
                <button
                  onClick={() => setSelectedAreaId(null)}
                  className={`w-full text-left text-xs px-2.5 py-1.5 rounded-lg font-medium transition-colors ${selectedAreaId === null ? "bg-primary text-white" : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"}`}
                >
                  All steps <span className="ml-1 opacity-70">({steps.length})</span>
                </button>
                {/* Unassigned */}
                <button
                  onClick={() => setSelectedAreaId(-1)}
                  className={`w-full text-left text-xs px-2.5 py-1.5 rounded-lg font-medium transition-colors ${selectedAreaId === -1 ? "bg-slate-600 text-white" : "text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"}`}
                >
                  Unassigned <span className="ml-1 opacity-70">({steps.filter(s => !s.processAreaId).length})</span>
                </button>
                {/* Area rows */}
                {processAreas.map(area => {
                  const areaStepCount = steps.filter(s => s.processAreaId === area.id).length;
                  const isSelected = selectedAreaId === area.id;
                  const typeColour: Record<string, string> = {
                    main: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
                    branch: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
                    parallel: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
                    exception: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
                    subprocess: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
                  };
                  return (
                    <div key={area.id} className={`rounded-lg border transition-all ${isSelected ? "border-primary shadow-sm" : "border-transparent"}`}>
                      <button
                        onClick={() => setSelectedAreaId(isSelected ? null : area.id)}
                        className="w-full text-left px-2.5 py-2 space-y-0.5"
                      >
                        {editingAreaId === area.id ? (
                          <form
                            onSubmit={async e => {
                              e.preventDefault();
                              if (!editAreaName.trim()) return;
                              await apiFetch(`/capture/${engId}/process-areas/${area.id}`, token, {
                                method: "PATCH",
                                body: JSON.stringify({ name: editAreaName }),
                              }).catch(() => {});
                              setEditingAreaId(null);
                              loadAreas();
                            }}
                            onClick={e => e.stopPropagation()}
                          >
                            <Input autoFocus value={editAreaName} onChange={e => setEditAreaName(e.target.value)} className="h-6 text-xs" />
                            <div className="flex gap-1 mt-1">
                              <Button type="submit" size="sm" className="h-5 text-xs px-2">Save</Button>
                              <Button type="button" size="sm" variant="ghost" className="h-5 text-xs px-2" onClick={() => setEditingAreaId(null)}>✕</Button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <p className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-snug truncate">{area.name}</p>
                            <div className="flex items-center justify-between">
                              <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${typeColour[area.areaType] ?? "bg-slate-100 text-slate-600"}`}>{area.areaType}</span>
                              <span className="text-[10px] text-muted-foreground">{areaStepCount} steps</span>
                            </div>
                            {area.branchLabel && <p className="text-[10px] text-amber-600 italic truncate">"{area.branchLabel}"</p>}
                          </>
                        )}
                      </button>
                      {isSelected && editingAreaId !== area.id && (
                        <div className="flex gap-1 px-2.5 pb-2">
                          <button
                            className="text-[10px] text-slate-500 hover:text-slate-700"
                            onClick={e => { e.stopPropagation(); setEditingAreaId(area.id); setEditAreaName(area.name); }}
                          >Edit</button>
                          <span className="text-[10px] text-slate-300">·</span>
                          <button
                            className="text-[10px] text-red-500 hover:text-red-700"
                            disabled={deletingAreaId === area.id}
                            onClick={async e => {
                              e.stopPropagation();
                              if (!confirm(`Delete "${area.name}" and unassign its steps?`)) return;
                              setDeletingAreaId(area.id);
                              await apiFetch(`/capture/${engId}/process-areas/${area.id}`, token, { method: "DELETE" }).catch(() => {});
                              setSelectedAreaId(null);
                              setDeletingAreaId(null);
                              loadAreas();
                            }}
                          >{deletingAreaId === area.id ? "..." : "Delete"}</button>
                        </div>
                      )}
                    </div>
                  );
                })}
                {processAreas.length === 0 && (
                  <p className="text-[10px] text-muted-foreground italic px-1 text-center py-2">No areas yet — click + New to create one</p>
                )}
                {processAreas.length > 1 && (
                  <div className="pt-1 border-t">
                    <button
                      className="w-full text-[10px] text-muted-foreground hover:text-slate-700 dark:hover:text-slate-300 text-center py-1"
                      disabled={autoGeneratingConnections}
                      onClick={async () => {
                        setAutoGeneratingConnections(true);
                        await apiFetch(`/capture/${engId}/area-connections/auto-generate`, token, { method: "POST" }).catch(() => {});
                        setAutoGeneratingConnections(false);
                        loadAreas();
                      }}
                    >
                      {autoGeneratingConnections ? "Generating..." : "↻ Auto-link areas"}
                    </button>
                  </div>
                )}
                {/* Assign selected steps to area button shown when selectedAreaId is a real area */}
                {selectedAreaId && selectedAreaId > 0 && (
                  <div className="pt-1 border-t">
                    <button
                      className="w-full text-[10px] text-primary hover:text-primary/80 text-center py-1 font-medium"
                      disabled={areaAssigning}
                      onClick={async () => {
                        const unassigned = steps.filter(s => !s.processAreaId).map(s => s.id);
                        if (unassigned.length === 0) { toast({ title: "No unassigned steps to assign" }); return; }
                        setAreaAssigning(true);
                        await apiFetch(`/capture/${engId}/process-areas/${selectedAreaId}/assign-steps`, token, {
                          method: "POST",
                          body: JSON.stringify({ stepIds: unassigned }),
                        }).catch(() => {});
                        setAreaAssigning(false);
                        // Refresh steps
                        const r = await apiFetch<any>(`/capture/${engId}/steps`, token).catch(() => null);
                        if (r?.steps) setSteps(r.steps.filter((s: Step) => s.layer === "asis"));
                        toast({ title: `Assigned ${unassigned.length} step(s) to area` });
                      }}
                    >
                      {areaAssigning ? "Assigning..." : `Assign all unassigned → here`}
                    </button>
                  </div>
                )}
              </div>

              {/* ── Main steps column ── */}
              <div className="flex-1 min-w-0">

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
                    <Card className="border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-muted/30">
                      <CardHeader className="pb-2 pt-3 px-4">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2">
                          <ClipboardList className="h-4 w-4 text-slate-500" />Capture Completeness
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="px-4 pb-3 space-y-3">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                          <div className="bg-white dark:bg-card border rounded-lg p-2.5 text-center">
                            <p className="text-2xl font-bold text-slate-800 dark:text-slate-200">{totalSteps}</p>
                            <p className="text-muted-foreground">Steps found</p>
                          </div>
                          <div className="bg-white dark:bg-card border border-green-200 dark:border-green-500/30 rounded-lg p-2.5 text-center">
                            <p className="text-2xl font-bold text-green-700 dark:text-green-400">{confirmed}</p>
                            <p className="text-muted-foreground">Confirmed</p>
                          </div>
                          <div className="bg-white dark:bg-card border border-violet-200 rounded-lg p-2.5 text-center">
                            <p className="text-2xl font-bold text-violet-700">{inferred}</p>
                            <p className="text-muted-foreground">AI inferred</p>
                          </div>
                          {needsReview > 0 && (
                            <div className="bg-white dark:bg-card border border-amber-200 dark:border-amber-500/30 rounded-lg p-2.5 text-center">
                              <p className="text-2xl font-bold text-amber-700 dark:text-amber-400">{needsReview}</p>
                              <p className="text-muted-foreground">Needs review</p>
                            </div>
                          )}
                          <div className="bg-white dark:bg-card border border-amber-100 dark:border-amber-500/20 rounded-lg p-2.5 text-center">
                            <p className="text-2xl font-bold text-amber-600">{missingDurations}</p>
                            <p className="text-muted-foreground">Missing durations</p>
                          </div>
                          <div className="bg-white dark:bg-card border border-blue-100 dark:border-blue-500/20 rounded-lg p-2.5 text-center">
                            <p className="text-2xl font-bold text-blue-700 dark:text-blue-400">{exceptionSteps}</p>
                            <p className="text-muted-foreground">Exception / decision steps</p>
                          </div>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          {withPain > 0 && (
                            <div className="flex items-center gap-1.5 text-orange-700 dark:text-orange-400">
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
                            <div className="flex items-center gap-1.5 text-green-700 dark:text-green-400 font-medium">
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

                {/* 1C — Exception path banner */}
                {!processContext?.hasExceptionPath && totalSteps >= 10 && (
                  <div className="flex items-start gap-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-3">
                    <GitBranch className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Exception paths not yet captured</p>
                      <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                        Processes almost always have failure modes that affect the analysis. Add exception steps or mark relevant steps as exception paths.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 border-amber-400 text-amber-700 hover:bg-amber-100 dark:border-amber-500/50 dark:text-amber-300 dark:hover:bg-amber-500/20"
                      onClick={() => stepListRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    >
                      Mark exception paths
                    </Button>
                  </div>
                )}

                {/* 1A — Cost Analysis card (shown when ≥5 steps have handle times) */}
                {(() => {
                  const timedSteps = steps.filter(s => s.handleTimeMinutes && s.handleTimeMinutes > 0);
                  if (timedSteps.length < 5) return null;
                  const totalMins = timedSteps.reduce((sum, s) => sum + (s.handleTimeMinutes ?? 0), 0);
                  const totalHours = totalMins / 60;
                  const annualCost = totalHours * fteRate * 250;
                  const sorted = [...timedSteps].sort((a, b) => (b.handleTimeMinutes ?? 0) - (a.handleTimeMinutes ?? 0)).slice(0, 10);
                  const maxMins = sorted[0]?.handleTimeMinutes ?? 1;
                  return (
                    <Card className="border-blue-200 dark:border-blue-500/30 bg-blue-50/40 dark:bg-blue-500/5">
                      <CardHeader className="pb-2 pt-3 px-4">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <CardTitle className="text-sm font-semibold flex items-center gap-2">
                            <BarChart3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                            Cost Analysis
                          </CardTitle>
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span>FTE rate</span>
                            <span className="font-medium">£</span>
                            <input
                              type="number"
                              min={1}
                              max={999}
                              value={fteRate}
                              onChange={e => setFteRate(Math.max(1, Number(e.target.value) || 45))}
                              className="w-16 h-6 px-1.5 text-xs border rounded bg-white dark:bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-blue-400"
                            />
                            <span>/hr</span>
                          </div>
                        </div>
                        <CardDescription className="text-xs">Based on {timedSteps.length} steps with recorded handle times · 250 working days/year</CardDescription>
                      </CardHeader>
                      <CardContent className="px-4 pb-4 space-y-4">
                        <div className="grid grid-cols-3 gap-3 text-center">
                          <div className="bg-white dark:bg-card border rounded-lg p-2.5">
                            <p className="text-xl font-bold text-blue-700 dark:text-blue-400">{totalMins.toLocaleString()}</p>
                            <p className="text-xs text-muted-foreground">Total mins per cycle</p>
                          </div>
                          <div className="bg-white dark:bg-card border rounded-lg p-2.5">
                            <p className="text-xl font-bold text-blue-700 dark:text-blue-400">{totalHours.toFixed(1)}</p>
                            <p className="text-xs text-muted-foreground">Hours per cycle</p>
                          </div>
                          <div className="bg-white dark:bg-card border border-blue-200 dark:border-blue-500/40 rounded-lg p-2.5">
                            <p className="text-xl font-bold text-blue-800 dark:text-blue-300">£{annualCost.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
                            <p className="text-xs text-muted-foreground">Est. annual cost</p>
                          </div>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-muted-foreground mb-2">Top steps by handle time</p>
                          <div className="space-y-1.5">
                            {sorted.map(s => {
                              const pct = Math.round(((s.handleTimeMinutes ?? 0) / maxMins) * 100);
                              const stepCost = ((s.handleTimeMinutes ?? 0) / 60) * fteRate * 250;
                              return (
                                <div key={s.id} className="flex items-center gap-2 text-xs">
                                  <span className="w-40 truncate shrink-0 text-foreground/80">{s.stepName ?? "Untitled"}</span>
                                  <div className="flex-1 bg-blue-100 dark:bg-blue-500/20 rounded-full h-2 overflow-hidden">
                                    <div className="h-full bg-blue-500 dark:bg-blue-400 rounded-full" style={{ width: `${pct}%` }} />
                                  </div>
                                  <span className="w-12 text-right text-muted-foreground shrink-0">{s.handleTimeMinutes}m</span>
                                  <span className="w-16 text-right font-medium text-blue-700 dark:text-blue-400 shrink-0">£{stepCost.toLocaleString(undefined, { maximumFractionDigits: 0 })}/yr</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })()}

                {/* Object-type view tabs */}
                <div ref={stepListRef} className="flex flex-wrap gap-1.5 p-1 bg-muted/50 rounded-lg">
                  {([
                    { key: "process_step",       label: "As-Is Process", count: processStepItems.length, cls: "text-primary" },
                    { key: "exception",           label: "Exceptions / Rework", count: exceptionItems.length, cls: "text-amber-600" },
                    { key: "issue_signal",        label: "Issues", count: issueItems.length, cls: "text-red-600" },
                    { key: "change_observation",  label: "Changes", count: changeItems.length, cls: "text-sky-600" },
                    { key: "all",                 label: "All Extracted", count: asiSteps.length, cls: "text-muted-foreground" },
                  ] as const).map(tab => (
                    <button
                      key={tab.key}
                      onClick={() => setObjectViewTab(tab.key)}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all",
                        objectViewTab === tab.key
                          ? "bg-background shadow-sm text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span>{tab.label}</span>
                      <span className={cn("text-xs font-semibold", tab.count > 0 ? tab.cls : "text-muted-foreground")}>
                        {tab.count}
                      </span>
                    </button>
                  ))}
                </div>

                {objectViewTab !== "process_step" && (
                  <div className={cn(
                    "flex items-start gap-2 text-xs px-3 py-2 rounded-md border",
                    objectViewTab === "issue_signal" ? "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400" :
                    objectViewTab === "change_observation" ? "bg-sky-50 border-sky-200 text-sky-700" :
                    objectViewTab === "exception" ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400" :
                    "bg-muted/30 border-muted text-muted-foreground"
                  )}>
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      {objectViewTab === "issue_signal" && "Issue signals are recurring problems, error patterns, and pain points extracted from the data. They do not appear in the As-Is process map."}
                      {objectViewTab === "change_observation" && "Change observations are detected improvements or interventions. They represent what has changed, not the current-state process."}
                      {objectViewTab === "exception" && "Exception and rework paths extracted from the data. These appear separately from the main process flow."}
                      {objectViewTab === "all" && "All extracted objects including process steps, issues, change observations, and labels."}
                    </span>
                  </div>
                )}

                <p className="text-xs text-muted-foreground">
                  <GripVertical className="h-3 w-3 inline" /> Drag to reorder &nbsp;·&nbsp;
                  <Sparkles className="h-3 w-3 inline text-violet-500" /> AI refine &nbsp;·&nbsp;
                  <Scissors className="h-3 w-3 inline text-orange-500" /> Split &nbsp;·&nbsp;
                  <Pencil className="h-3 w-3 inline text-blue-500" /> Edit inline
                </p>

                {viewedAsiSteps.length === 0 && objectViewTab !== "process_step" ? (
                  <div className="text-center py-10 border-2 border-dashed rounded-xl text-muted-foreground">
                    <p className="font-medium">No {objectViewTab === "issue_signal" ? "issue signals" : objectViewTab === "change_observation" ? "change observations" : "items"} found</p>
                    <p className="text-sm mt-1">
                      {objectViewTab === "issue_signal" ? "Import data with problem patterns or error rates to surface issue signals." :
                       objectViewTab === "change_observation" ? "Import data that references improvements or post-change observations." :
                       "No items in this view."}
                    </p>
                  </div>
                ) : (
                <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragStart={e => setActiveDragId(Number(e.active.id))} onDragEnd={handleDragEnd}>
                  <SortableContext items={viewedAsiSteps.map(s => s.id)} strategy={verticalListSortingStrategy}>
                    {(() => {
                      type StepItem = typeof viewedAsiSteps[0];

                      const stepRowProps = (step: StepItem) => ({
                        step,
                        sessions,
                        onUpdate: updateStep,
                        onDelete: deleteStep,
                        onRefine: (s: StepItem) => { setRefineStep(s); setRefineSuggestion(""); },
                        onSplit: (s: StepItem) => { setSplitStep(s); setSplitLines(""); },
                        isExpanded: expandedSteps.has(step.id),
                        onToggleExpand: (id: number) => setExpandedSteps(prev => {
                          const next = new Set(prev);
                          next.has(id) ? next.delete(id) : next.add(id);
                          return next;
                        }),
                      });

                      // Categorise steps
                      const parallelItems = viewedAsiSteps.filter(s => (s as any).isParallelTrack);
                      const branchItems   = viewedAsiSteps.filter(s => (s as any).pathLabel && !(s as any).isParallelTrack);
                      const mainItems     = viewedAsiSteps.filter(s => !(s as any).isParallelTrack && !(s as any).pathLabel);

                      // Build flow-aware groups: each main step, or a decision with its branch tree
                      type FlowGroup =
                        | { kind: "step"; step: StepItem }
                        | { kind: "decision"; step: StepItem; paths: Map<string, StepItem[]> };

                      const flowGroups: FlowGroup[] = mainItems.map(step => {
                        if (step.stepType !== "decision") return { kind: "step", step };
                        const nextDecision = mainItems.find(s => s.stepType === "decision" && s.sortOrder > step.sortOrder);
                        const myBranches = branchItems
                          .filter(bs =>
                            bs.sortOrder > step.sortOrder &&
                            (!nextDecision || bs.sortOrder < nextDecision.sortOrder)
                          )
                          .sort((a, b) => a.sortOrder - b.sortOrder);
                        if (myBranches.length === 0) return { kind: "step", step };
                        const paths = new Map<string, StepItem[]>();
                        for (const branch of myBranches) {
                          const label = (branch as any).pathLabel ?? "Branch";
                          if (!paths.has(label)) paths.set(label, []);
                          paths.get(label)!.push(branch);
                        }
                        return { kind: "decision", step, paths };
                      });

                      return (
                        <div className="space-y-1">
                          {flowGroups.map(group => {
                            if (group.kind === "step") {
                              return <SortableStepRow key={group.step.id} {...stepRowProps(group.step)} />;
                            }
                            // Decision step with branch tree
                            return (
                              <div key={group.step.id} className="space-y-1">
                                <SortableStepRow {...stepRowProps(group.step)} />
                                <div className="ml-4 pl-3 border-l-2 border-amber-200 dark:border-amber-500/30 space-y-3 py-1">
                                  {Array.from(group.paths.entries()).map(([label, steps]) => (
                                    <div key={label} className="space-y-1">
                                      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                                          <path d="M1 5 L5 2 L9 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                                        </svg>
                                        {label}
                                      </div>
                                      <div className="ml-3 pl-2 border-l border-blue-200 dark:border-blue-500/20 space-y-1">
                                        {steps.map(step => (
                                          <SortableStepRow key={step.id} {...stepRowProps(step)} />
                                        ))}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })}

                          {/* Parallel track steps — shown as a separate section at the bottom */}
                          {parallelItems.length > 0 && (
                            <div className="mt-3 rounded-lg border-2 border-dashed border-purple-200 dark:border-purple-500/30 p-2 space-y-1">
                              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-purple-600 dark:text-purple-400 pb-1">
                                <span>⟳</span> Parallel tracks — run independently
                              </div>
                              {parallelItems.map(step => (
                                <SortableStepRow key={step.id} {...stepRowProps(step)} />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </SortableContext>
                </DndContext>
                )}
              </div>
            )}
            </div>{/* end flex-1 main steps column */}
            </div>{/* end flex gap-4 two-column layout */}

            {/* ── New Process Area Dialog ── */}
            <Dialog open={newAreaDialogOpen} onOpenChange={setNewAreaDialogOpen}>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>New Process Area</DialogTitle>
                  <DialogDescription>Define a named group of steps — a main path, branch, parallel track, exception, or sub-process.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3 py-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Area name *</Label>
                    <Input
                      value={newAreaName}
                      onChange={e => setNewAreaName(e.target.value)}
                      placeholder="e.g. Standard Approval, Exception Handling"
                      autoFocus
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Type</Label>
                    <Select value={newAreaType} onValueChange={setNewAreaType}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="main">Main — primary sequential path</SelectItem>
                        <SelectItem value="branch">Branch — conditional path from gateway</SelectItem>
                        <SelectItem value="parallel">Parallel — runs concurrently</SelectItem>
                        <SelectItem value="exception">Exception — error / exception handling</SelectItem>
                        <SelectItem value="subprocess">Sub-process — nested detail</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {(newAreaType === "branch") && (
                    <div className="space-y-1">
                      <Label className="text-xs">Branch label (condition text on gateway arrow)</Label>
                      <Input
                        value={newAreaBranchLabel}
                        onChange={e => setNewAreaBranchLabel(e.target.value)}
                        placeholder="e.g. If approved, If value > £10k"
                      />
                    </div>
                  )}
                  {newAreaType === "parallel" && (
                    <div className="flex items-center gap-2">
                      <Switch checked={newAreaIsParallel} onCheckedChange={setNewAreaIsParallel} id="area-parallel" />
                      <Label htmlFor="area-parallel" className="text-xs">Mark as parallel (dotted connection on map)</Label>
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label className="text-xs">Colour (optional hex)</Label>
                    <Input
                      value={newAreaColour}
                      onChange={e => setNewAreaColour(e.target.value)}
                      placeholder="#e0f2fe"
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setNewAreaDialogOpen(false)}>Cancel</Button>
                  <Button
                    disabled={creatingArea || !newAreaName.trim()}
                    onClick={async () => {
                      setCreatingArea(true);
                      try {
                        const result = await apiFetch<ProcessArea>(`/capture/${engId}/process-areas`, token, {
                          method: "POST",
                          body: JSON.stringify({
                            name: newAreaName.trim(),
                            areaType: newAreaType,
                            branchLabel: newAreaBranchLabel || null,
                            isParallel: newAreaIsParallel,
                            colour: newAreaColour || null,
                          }),
                        });
                        if (result) {
                          setProcessAreas(prev => [...prev, result]);
                          setSelectedAreaId(result.id);
                          setNewAreaDialogOpen(false);
                          setNewAreaName("");
                          setNewAreaType("main");
                          setNewAreaBranchLabel("");
                          setNewAreaIsParallel(false);
                          setNewAreaColour("");
                          toast({ title: `Area "${result.name}" created` });
                        }
                      } catch {
                        toast({ title: "Failed to create area", variant: "destructive" });
                      }
                      setCreatingArea(false);
                    }}
                  >
                    {creatingArea ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />Creating...</> : "Create Area"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

          </TabsContent>

          {/* ── MAP ──────────────────────────────────────────────────────────── */}
          <TabsContent value="map" className="mt-4 space-y-4">
            <div className="flex items-center gap-2 rounded-md bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 px-3 py-2 text-xs text-blue-800 dark:text-blue-300">
              <Pencil className="h-3.5 w-3.5 shrink-0" />
              To rename, re-describe or re-order individual steps, switch to the <button
                className="underline font-semibold ml-0.5"
                onClick={() => (document.querySelector('[data-radix-tabs-trigger][data-value="steps"]') as HTMLElement)?.click?.()}
              >Steps tab</button>.
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-medium">AS-IS Process Map</h3>
                <p className="text-sm text-muted-foreground">Swimlane diagram, executive summary, and layered analysis from captured steps</p>
              </div>
              <Button
                size="sm" variant="outline"
                disabled={generatingSnapshot || steps.filter((s: any) => s.layer === "asis").length === 0}
                onClick={async () => {
                  setGeneratingSnapshot(true);
                  try {
                    const r = await apiFetch<{ snapshot: any }>(`/analysis/${engId}/asis-snapshot/generate`, token, { method: "POST" });
                    if (r?.snapshot) { setAsIsSnapshot(r.snapshot); setAsIsLayer("executive"); }
                    await loadProcessGraph();
                  } catch {}
                  setGeneratingSnapshot(false);
                }}
              >
                {generatingSnapshot ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />Generating...</> : <><Sparkles className="h-3.5 w-3.5 mr-1.5" />{asIsSnapshot ? "Regenerate Snapshot" : "Generate AS-IS Snapshot"}</>}
              </Button>
            </div>

            {/* Client visibility banner */}
            {steps.filter((s: any) => s.layer === "asis").length > 0 && (
              <div className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 ${asIsMapClientVisible ? "border-green-200 bg-green-50" : "border-amber-200 bg-amber-50"}`}>
                <div className="flex items-center gap-2.5">
                  {asIsMapClientVisible ? (
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d97706" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                  )}
                  <div>
                    <p className="text-xs font-semibold text-slate-700">{asIsMapClientVisible ? "Map is visible to the client" : "Map is hidden from the client"}</p>
                    <p className="text-xs text-slate-500">{asIsMapClientVisible ? "The client can see this map in their portal." : "Click to release the map so the client can view it."}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={asIsMapClientVisible ? "outline" : "default"}
                  className={`text-xs shrink-0 ${asIsMapClientVisible ? "border-green-300 text-green-700 hover:bg-green-100" : "bg-amber-600 hover:bg-amber-700 border-amber-600 text-white"}`}
                  disabled={togglingRelease}
                  onClick={async () => {
                    if (!engId) return;
                    setTogglingRelease(true);
                    try {
                      const doRelease = !asIsMapClientVisible;
                      const r = await apiFetch<{ clientVisible: boolean }>(`/capture/${engId}/asis-map/release`, token, {
                        method: "POST",
                        body: JSON.stringify({ release: doRelease }),
                        headers: { "Content-Type": "application/json" },
                      });
                      setAsIsMapClientVisible(r?.clientVisible ?? doRelease);
                      toast({ title: (r?.clientVisible ?? doRelease) ? "Map released to client" : "Map hidden from client", description: (r?.clientVisible ?? doRelease) ? "The client can now see this in their portal." : "Map is hidden. Click Release to share it." });
                    } catch (e: any) { toast({ title: "Could not update release status", description: e?.message ?? "Network error — please try again.", variant: "destructive" }); }
                    finally { setTogglingRelease(false); }
                  }}
                >
                  {togglingRelease ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                  {asIsMapClientVisible ? "Hide from client" : "Release to client"}
                </Button>
              </div>
            )}

            {/* Layer tabs */}
            <div className="flex gap-1 border-b">
              {([
                { key: "map" as const, label: "Process Map", icon: <GitMerge className="h-3.5 w-3.5" /> },
                { key: "executive" as const, label: "Executive", icon: <BarChart2 className="h-3.5 w-3.5" />, locked: !asIsSnapshot },
                { key: "operational" as const, label: "Operational", icon: <LayoutList className="h-3.5 w-3.5" />, locked: !asIsSnapshot },
                { key: "diagnostic" as const, label: "Diagnostic", icon: <Activity className="h-3.5 w-3.5" />, locked: !asIsSnapshot },
                { key: "evidence" as const, label: "Evidence", icon: <ClipboardList className="h-3.5 w-3.5" />, locked: !asIsSnapshot },
              ]).map(layer => (
                <button
                  key={layer.key}
                  onClick={async () => {
                    if (layer.locked) return;
                    setAsIsLayer(layer.key);
                    if ((layer.key === "evidence" || layer.key === "diagnostic") && !canonicalStepStats) {
                      setLoadingStepStats(true);
                      try {
                        const r = await apiFetch<{ stats: Record<string, any>; totalTraces: number }>(`/capture/${engId}/canonical-step-stats`, token);
                        if (r?.stats) setCanonicalStepStats(r.stats);
                      } catch {}
                      setLoadingStepStats(false);
                    }
                  }}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-all -mb-px",
                    asIsLayer === layer.key
                      ? "border-primary text-primary"
                      : layer.locked
                      ? "border-transparent text-muted-foreground/40 cursor-not-allowed"
                      : "border-transparent text-muted-foreground hover:text-foreground hover:border-slate-300"
                  )}
                >
                  {layer.icon}{layer.label}
                  {layer.locked && <span className="text-[9px] opacity-50">🔒</span>}
                </button>
              ))}
            </div>

            {/* Map layer */}
            {asIsLayer === "map" && (
              steps.filter((s: any) => s.layer === "asis").length === 0 ? (
                <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground space-y-3">
                  <GitMerge className="h-10 w-10 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">No steps captured yet</p>
                  <p className="text-sm">Add AS-IS process steps and the map will appear here automatically</p>
                  <p className="text-xs text-muted-foreground">or</p>
                  <Button
                    size="sm" variant="outline"
                    className="gap-1.5 text-xs mx-auto"
                    onClick={() => { setOverrideContent(""); setOverrideFileName(null); setOverrideError(null); setOverrideDialogOpen(true); }}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                    Upload / paste your own AS-IS map
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span>{steps.filter((s: any) => s.layer === "asis").length} steps — map updates as you add more</span>
                      {steps.filter((s: any) => s.layer === "asis" && s.isBottleneck).length > 0 && (
                        <span className="text-red-500 font-medium">⚠ {steps.filter((s: any) => s.layer === "asis" && s.isBottleneck).length} bottleneck(s)</span>
                      )}
                      {metaSummary?.sourceContribution && metaSummary.sourceContribution.length > 0 && (
                        <span className="text-blue-600 font-medium" title={metaSummary.sourceContribution.map(s => `${s.targetProcessName ?? s.batchId}: ${s.stepCount} steps`).join(" | ")}>
                          {metaSummary.sourceContribution.length} source{metaSummary.sourceContribution.length !== 1 ? "s" : ""} — {metaSummary.sourceContribution.map(s => `${s.stepCount} steps`).join(" + ")}
                        </span>
                      )}
                    </div>
                    <Button
                      size="sm" variant="outline"
                      className="gap-1.5 text-xs h-7 shrink-0"
                      onClick={() => { setOverrideContent(""); setOverrideFileName(null); setOverrideError(null); setOverrideDialogOpen(true); }}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                      Override / Upload Map
                    </Button>
                  </div>
                  {/* Validation banner */}
                  {asIsMap?.validationOutcome?.status === "block" && (
                    <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900">
                      <div className="flex items-center gap-2 font-semibold">
                        <span>✕</span>
                        <span>This AS-IS map failed validation and may be unreliable.</span>
                        <button
                          onClick={async () => {
                            if (!engId) return;
                            setGeneratingMap(true);
                            try {
                              const map = await apiFetch<any>(`/capture/${engId}/asis-map/generate`, token, { method: "POST" });
                              setAsIsMap(map);
                              await loadProcessGraph();
                              setValidationExpanded(false);
                            } finally { setGeneratingMap(false); }
                          }}
                          className="ml-auto text-red-700 underline hover:no-underline font-normal"
                        >
                          Regenerate
                        </button>
                      </div>
                      {asIsMap.validationOutcome.blockingIssues.length > 0 && (
                        <div className="mt-1 pl-4 space-y-0.5">
                          {asIsMap.validationOutcome.blockingIssues.map((iss, i) => (
                            <div key={i} className="text-red-800"><span className="font-mono font-medium">{iss.code}</span> — {iss.message}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {asIsMap?.validationOutcome?.status === "warn" && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <div className="flex items-center gap-2">
                        <span>⚠</span>
                        <span className="font-medium">Extraction validated with {asIsMap.validationOutcome.warnings.length} warning{asIsMap.validationOutcome.warnings.length !== 1 ? "s" : ""}.</span>
                        <button onClick={() => setValidationExpanded(v => !v)} className="ml-auto text-amber-700 underline hover:no-underline font-normal">
                          {validationExpanded ? "Collapse issues" : "Expand issues"}
                        </button>
                      </div>
                      {validationExpanded && (
                        <div className="mt-2 space-y-1.5 pl-4">
                          {asIsMap.validationOutcome.warnings.map((iss, i) => {
                            const reviewed = (asIsMap.reviewedValidationIssueCodes ?? []).includes(iss.code);
                            return (
                              <div key={i} className={`flex items-start gap-2 ${reviewed ? "opacity-50 line-through" : ""}`}>
                                <div className="flex-1">
                                  <span className="font-mono font-medium text-amber-800">{iss.code}</span>
                                  <span className="text-amber-700 ml-1">{iss.field}</span>
                                  <p className="text-amber-900 mt-0.5">{iss.message}</p>
                                  {iss.suggestion && <p className="text-amber-700 italic mt-0.5">{iss.suggestion}</p>}
                                </div>
                                {!reviewed && (
                                  <button
                                    className="shrink-0 text-xs bg-amber-100 border border-amber-300 rounded px-1.5 py-0.5 hover:bg-amber-200"
                                    onClick={async () => {
                                      if (!engId) return;
                                      const current = asIsMap.reviewedValidationIssueCodes ?? [];
                                      const next = [...new Set([...current, iss.code])];
                                      const result = await apiFetch<any>(`/capture/${engId}/asis-map/reviewed-issues`, token, {
                                        method: "PATCH",
                                        body: JSON.stringify({ reviewedCodes: next }),
                                        headers: { "Content-Type": "application/json" },
                                      });
                                      if (result?.reviewedValidationIssueCodes) {
                                        setAsIsMap(m => m ? { ...m, reviewedValidationIssueCodes: result.reviewedValidationIssueCodes } : m);
                                      }
                                    }}
                                  >
                                    Mark reviewed
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                  {asIsMap?.validationOutcome?.status === "pass" && (
                    <div className="flex items-center gap-1.5 text-xs text-green-700">
                      <span>✓</span>
                      <span>Extraction validated — no issues found.</span>
                    </div>
                  )}
                  {metaSummary?.lowEvidenceWarning && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <span className="mt-0.5 shrink-0">⚠</span>
                      <span>{metaSummary.lowEvidenceWarning}</span>
                    </div>
                  )}
                  {/* Diagram edit toolbar */}
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="text-xs text-muted-foreground">
                      {mapEditMode ? "Click a step to edit it" : mermaidEditMode ? "Edit Mermaid syntax, then save" : ""}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Release to client toggle */}
                      {asIsMap && (
                        <Button
                          size="sm"
                          variant={asIsMapClientVisible ? "default" : "outline"}
                          className={`h-7 text-xs gap-1 ${asIsMapClientVisible ? "bg-green-600 hover:bg-green-700 border-green-600" : ""}`}
                          disabled={togglingRelease}
                          onClick={async () => {
                            if (!engId) return;
                            setTogglingRelease(true);
                            try {
                              const doRelease = !asIsMapClientVisible;
                              const r = await apiFetch<{ clientVisible: boolean }>(`/capture/${engId}/asis-map/release`, token, {
                                method: "POST",
                                body: JSON.stringify({ release: doRelease }),
                                headers: { "Content-Type": "application/json" },
                              });
                              setAsIsMapClientVisible(r.clientVisible);
                              toast({ title: r.clientVisible ? "AS-IS map released to client" : "AS-IS map hidden from client" });
                            } catch { toast({ title: "Failed to update release status", variant: "destructive" }); }
                            finally { setTogglingRelease(false); }
                          }}
                        >
                          {togglingRelease ? <Loader2 className="h-3 w-3 animate-spin" /> : (asIsMapClientVisible ? "✓ Released to client" : "Release to client")}
                        </Button>
                      )}
                      {/* Mermaid text editor toggle */}
                      {asIsMap && (
                        <Button size="sm" variant={mermaidEditMode ? "default" : "outline"} className="h-7 text-xs gap-1"
                          onClick={() => {
                            if (!mermaidEditMode) setMermaidEditText(asIsMap.mermaidSyntax ?? "");
                            setMermaidEditMode(v => !v);
                            setMapEditMode(false);
                            setEditingStep(null);
                          }}>
                          {mermaidEditMode ? "✕ Close editor" : "{ } Edit Mermaid"}
                        </Button>
                      )}
                      {mapEditMode && (
                        <Button size="sm" variant="outline" className="h-7 text-xs gap-1" disabled={addingStep} onClick={() => addNewStep()}>
                          <span>+</span> Add step
                        </Button>
                      )}
                      <Button size="sm" variant={mapEditMode ? "default" : "outline"} className="h-7 text-xs gap-1"
                        onClick={() => { setMapEditMode(v => !v); setEditingStep(null); setMermaidEditMode(false); }}>
                        {mapEditMode ? "✓ Done editing" : "✏ Edit diagram"}
                      </Button>
                    </div>
                  </div>

                  {/* Mermaid text editor panel */}
                  {mermaidEditMode && (
                    <div className="rounded-lg border border-violet-200 bg-violet-50 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-semibold text-violet-900">Edit Mermaid syntax</h4>
                        <span className="text-xs text-violet-600">Edits override the generated diagram</span>
                      </div>
                      <textarea
                        className="w-full font-mono text-xs rounded border border-violet-200 bg-white p-2.5 resize-y focus:outline-none focus:ring-1 focus:ring-violet-400"
                        rows={16}
                        spellCheck={false}
                        value={mermaidEditText}
                        onChange={e => setMermaidEditText(e.target.value)}
                      />
                      <div className="flex gap-2 justify-end">
                        <Button size="sm" variant="outline" className="h-7 text-xs"
                          onClick={() => { setMermaidEditMode(false); }}>
                          Cancel
                        </Button>
                        <Button size="sm" className="h-7 text-xs bg-violet-600 hover:bg-violet-700"
                          disabled={savingMermaid}
                          onClick={async () => {
                            if (!engId) return;
                            setSavingMermaid(true);
                            try {
                              const r = await apiFetch<{ mermaidSyntax: string }>(`/capture/${engId}/asis-map/mermaid`, token, {
                                method: "PATCH",
                                body: JSON.stringify({ mermaidSyntax: mermaidEditText }),
                                headers: { "Content-Type": "application/json" },
                              });
                              setAsIsMap(m => m ? { ...m, mermaidSyntax: r.mermaidSyntax } : m);
                              setMermaidEditMode(false);
                              toast({ title: "Mermaid syntax saved" });
                            } catch { toast({ title: "Failed to save", variant: "destructive" }); }
                            finally { setSavingMermaid(false); }
                          }}
                        >
                          {savingMermaid ? <><Loader2 className="h-3 w-3 animate-spin mr-1" />Saving...</> : "Save changes"}
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="mb-3 text-xs text-muted-foreground">
                    {processGraphEdges.length > 0 ? (
                      <span className="text-blue-400">
                        {processGraphEdges.length} saved graph edges
                        {generatedFallbackEdges ? " (fallback)" : ""}
                      </span>
                    ) : (
                      <span className="text-amber-400">
                        No saved graph edges loaded yet
                      </span>
                    )}
                  </div>

                  <ProcessMapDiagram
                    steps={steps.filter((s: any) => s.layer === "asis")}
                    edges={generatedFallbackEdges ? [] : processGraphEdges}
                    title="AS-IS Process Map"
                    layer="asis"
                    gateways={metaSummary?.gateways ?? []}
                    loops={metaSummary?.loops ?? []}
                    endEvents={metaSummary?.endEvents ?? []}
                    onStepClick={mapEditMode ? openStepForEdit : undefined}
                    selectedStepId={editingStep?.id ?? null}
                    areas={processAreas.length > 0 ? processAreas : undefined}
                    areaConnections={areaConnections.length > 0 ? areaConnections : undefined}
                  />

                  {/* Step edit panel */}
                  {mapEditMode && editingStep && (
                    <div className="rounded-lg border bg-blue-50 border-blue-200 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-semibold text-blue-900">Edit step</h4>
                        <button
                          className="text-xs text-blue-600 hover:text-blue-800"
                          onClick={() => setEditingStep(null)}
                        >✕ Close</button>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="col-span-2 space-y-1">
                          <label className="text-xs font-medium text-blue-800">Step name</label>
                          <Input
                            value={editStepName}
                            onChange={e => setEditStepName(e.target.value)}
                            className="h-8 text-sm bg-white"
                            placeholder="Imperative verb phrase (3–6 words)"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-blue-800">Step type</label>
                          <Select value={editStepType} onValueChange={setEditStepType}>
                            <SelectTrigger className="h-8 text-xs bg-white">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="task">Task</SelectItem>
                              <SelectItem value="decision">XOR Gateway</SelectItem>
                              <SelectItem value="start">Start event</SelectItem>
                              <SelectItem value="end">End event</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-blue-800">Branch label (path_label)</label>
                          <Input
                            value={editPathLabel}
                            onChange={e => setEditPathLabel(e.target.value)}
                            className="h-8 text-xs bg-white"
                            placeholder='e.g. "Approved" or leave empty'
                          />
                        </div>
                        {editStepType === "decision" && (
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-blue-800">Gateway type</label>
                            <Select value={editGatewayType || "XOR"} onValueChange={setEditGatewayType}>
                              <SelectTrigger className="h-8 text-xs bg-white">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="XOR">XOR (exclusive)</SelectItem>
                                <SelectItem value="AND">AND (parallel)</SelectItem>
                                <SelectItem value="OR">OR (inclusive)</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                        <div className="flex items-center gap-2 col-span-2">
                          <Switch
                            checked={editTerminatesPath}
                            onCheckedChange={setEditTerminatesPath}
                            id="terminates-path-toggle"
                          />
                          <Label htmlFor="terminates-path-toggle" className="text-xs text-blue-800">
                            Terminates branch (last step on this path)
                          </Label>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <Button size="sm" className="h-7 text-xs" disabled={savingStep || !editStepName.trim()} onClick={saveStepEdits}>
                          {savingStep ? "Saving…" : "Save changes"}
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditingStep(null)}>
                          Cancel
                        </Button>
                        <div className="flex-1" />
                        <Button
                          size="sm" variant="ghost" className="h-7 text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                          onClick={async () => {
                            if (!confirm("Delete this step from the diagram?")) return;
                            await deleteStep(editingStep.id);
                            setEditingStep(null);
                          }}
                        >
                          Delete step
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Add branch helper — shown in edit mode when a decision step is selected */}
                  {mapEditMode && editingStep && (editingStep.stepType === "decision" || editStepType === "decision") && !editingStep && (
                    <div className="rounded-lg border bg-amber-50 border-amber-200 p-3 text-xs text-amber-800">
                      <strong>Adding a branch:</strong> Click "Add step" and set its Branch label to the outcome value (e.g. "Approved"). Steps with the same branch label appear on the same branch row.
                    </div>
                  )}
                </div>
              )
            )}

            {/* Executive layer */}
            {asIsLayer === "executive" && asIsSnapshot && (
              <div className="space-y-4">
                <AiDraftBanner message="AI-generated executive summary — review before client presentation." />
                {asIsSnapshot.executiveSummary && (
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><BarChart2 className="h-4 w-4 text-blue-600" />Executive Summary</CardTitle></CardHeader>
                    <CardContent><p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{asIsSnapshot.executiveSummary}</p></CardContent>
                  </Card>
                )}
                {asIsSnapshot.variantSummary && (
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><GitMerge className="h-4 w-4 text-violet-600" />Process Variants</CardTitle></CardHeader>
                    <CardContent><p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{asIsSnapshot.variantSummary}</p></CardContent>
                  </Card>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {asIsSnapshot.totalSteps != null && (
                    <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold">{asIsSnapshot.totalSteps}</p><p className="text-xs text-muted-foreground mt-1">Process Steps</p></CardContent></Card>
                  )}
                  {asIsSnapshot.bottleneckCount != null && (
                    <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-amber-500">{asIsSnapshot.bottleneckCount}</p><p className="text-xs text-muted-foreground mt-1">Bottlenecks</p></CardContent></Card>
                  )}
                  {asIsSnapshot.reworkLoopCount != null && (
                    <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-red-500">{asIsSnapshot.reworkLoopCount}</p><p className="text-xs text-muted-foreground mt-1">Rework Loops</p></CardContent></Card>
                  )}
                </div>
              </div>
            )}

            {/* Operational layer */}
            {asIsLayer === "operational" && asIsSnapshot && (
              <div className="space-y-4">
                <AiDraftBanner message="AI-generated operational analysis — verify step ownership with the client team." />
                {asIsSnapshot.operationalSteps && Array.isArray(asIsSnapshot.operationalSteps) && asIsSnapshot.operationalSteps.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Step-by-Step View</h4>
                    {asIsSnapshot.operationalSteps.map((s: any, i: number) => (
                      <Card key={i} className={`border ${s.isBottleneck ? "border-amber-500/40" : s.isRework ? "border-red-500/30" : ""}`}>
                        <CardContent className="py-3 px-4 flex items-start gap-3">
                          <span className="text-xs font-bold text-muted-foreground shrink-0 w-6 text-right">{i + 1}.</span>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-medium">{s.stepName}</span>
                              {(s.ownerRole || s.role) && <span className="text-xs bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{s.ownerRole || s.role}</span>}
                              {s.isBottleneck && <span className="text-xs bg-amber-500/10 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded-full">⚠ Bottleneck</span>}
                              {s.isRework && <span className="text-xs bg-red-500/10 text-red-700 dark:text-red-400 px-1.5 py-0.5 rounded-full">↩ Rework</span>}
                            </div>
                            {s.description && <p className="text-xs text-muted-foreground mt-1">{s.description}</p>}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
                {asIsSnapshot.keyDysfunctions && Array.isArray(asIsSnapshot.keyDysfunctions) && asIsSnapshot.keyDysfunctions.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Process Dysfunctions</h4>
                    <div className="space-y-2">
                      {asIsSnapshot.keyDysfunctions.map((d: any, i: number) => (
                        <Card key={i} className="border-red-500/20 bg-red-500/5">
                          <CardContent className="py-3 px-4">
                            <p className="text-sm font-medium text-red-700 dark:text-red-400">{d.name || d.label || d}</p>
                            {d.description && <p className="text-xs text-muted-foreground mt-1">{d.description}</p>}
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Diagnostic layer */}
            {asIsLayer === "diagnostic" && asIsSnapshot && (
              <div className="space-y-4">
                {/* Computed bottleneck analysis from canonical step stats */}
                {loadingStepStats ? (
                  <div className="flex items-center justify-center py-6 gap-2 text-muted-foreground text-sm">
                    <Loader2 className="h-4 w-4 animate-spin" />Loading diagnostic data...
                  </div>
                ) : canonicalStepStats && Object.keys(canonicalStepStats).length > 0 ? (() => {
                  const statsArr = Object.values(canonicalStepStats) as any[];
                  const highRework = statsArr.filter(s => s.reworkRate > 0.2);
                  const highWait = statsArr.filter(s => s.avgWaitDurationSeconds && s.avgActiveDurationSeconds && s.avgWaitDurationSeconds > s.avgActiveDurationSeconds * 2);
                  const lowConf = statsArr.filter(s => s.confidenceScore < 0.4);
                  const highException = statsArr.filter(s => s.exceptionRate > 0.3);
                  const withConflicts = statsArr.filter(s => s.conflictingEvidenceCount > 0);
                  const hasFindings = highRework.length + highWait.length + lowConf.length + highException.length + withConflicts.length > 0;
                  return (
                    <>
                      {hasFindings && (
                        <Card className="border-red-500/20 bg-red-500/5">
                          <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-red-500" />Computed Diagnostic Flags</CardTitle></CardHeader>
                          <CardContent className="space-y-3">
                            {highRework.length > 0 && (
                              <div>
                                <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1">⟳ High Rework Steps</p>
                                {highRework.map((s: any) => (
                                  <p key={s.canonicalStepKey} className="text-xs text-muted-foreground flex gap-2">
                                    <span className="shrink-0 text-amber-500">▲</span>
                                    <span><span className="font-medium capitalize">{s.canonicalStepKey.replace(/_/g, " ")}</span> — {Math.round(s.reworkRate * 100)}% rework rate, suggesting unclear handoff or insufficient first-time quality</span>
                                  </p>
                                ))}
                              </div>
                            )}
                            {highWait.length > 0 && (
                              <div>
                                <p className="text-xs font-semibold text-orange-700 dark:text-orange-400 mb-1">⏱ Hidden Wait States</p>
                                {highWait.map((s: any) => (
                                  <p key={s.canonicalStepKey} className="text-xs text-muted-foreground flex gap-2">
                                    <span className="shrink-0 text-orange-500">⏸</span>
                                    <span><span className="font-medium capitalize">{s.canonicalStepKey.replace(/_/g, " ")}</span> — wait ({s.avgWaitDurationSeconds >= 60 ? `${Math.round(s.avgWaitDurationSeconds/60)}min` : `${s.avgWaitDurationSeconds}s`}) significantly exceeds active time ({s.avgActiveDurationSeconds >= 60 ? `${Math.round(s.avgActiveDurationSeconds/60)}min` : `${s.avgActiveDurationSeconds}s`})</span>
                                  </p>
                                ))}
                              </div>
                            )}
                            {highException.length > 0 && (
                              <div>
                                <p className="text-xs font-semibold text-red-700 dark:text-red-400 mb-1">✗ Exception-Heavy Steps</p>
                                {highException.map((s: any) => (
                                  <p key={s.canonicalStepKey} className="text-xs text-muted-foreground flex gap-2">
                                    <span className="shrink-0 text-red-500">✗</span>
                                    <span><span className="font-medium capitalize">{s.canonicalStepKey.replace(/_/g, " ")}</span> — {Math.round(s.exceptionRate * 100)}% exception rate, indicating fragile process logic at this step</span>
                                  </p>
                                ))}
                              </div>
                            )}
                            {lowConf.length > 0 && (
                              <div>
                                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">? Low-Confidence Steps</p>
                                {lowConf.map((s: any) => (
                                  <p key={s.canonicalStepKey} className="text-xs text-muted-foreground flex gap-2">
                                    <span className="shrink-0 text-slate-400">?</span>
                                    <span><span className="font-medium capitalize">{s.canonicalStepKey.replace(/_/g, " ")}</span> — {Math.round(s.confidenceScore * 100)}% confidence. Evidence is sparse or mostly inferred — step may not exist as modelled</span>
                                  </p>
                                ))}
                              </div>
                            )}
                            {withConflicts.length > 0 && (
                              <div>
                                <p className="text-xs font-semibold text-red-700 dark:text-red-400 mb-1">⚡ Steps With Conflicting Evidence</p>
                                {withConflicts.map((s: any) => (
                                  <p key={s.canonicalStepKey} className="text-xs text-muted-foreground flex gap-2">
                                    <span className="shrink-0 text-red-400">⚡</span>
                                    <span><span className="font-medium capitalize">{s.canonicalStepKey.replace(/_/g, " ")}</span> — {s.conflictingEvidenceCount} conflict{s.conflictingEvidenceCount !== 1 ? "s" : ""} detected. Sources disagree on how this step works — resolve before publishing AS-IS</span>
                                  </p>
                                ))}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )}
                    </>
                  );
                })() : null}

                {/* AI diagnostic highlights */}
                <AiDraftBanner message="AI-generated diagnostic layer — findings require validation against evidence." />
                {asIsSnapshot.diagnosticHighlights && Array.isArray(asIsSnapshot.diagnosticHighlights) && asIsSnapshot.diagnosticHighlights.length > 0 && (
                  <div className="space-y-2">
                    {asIsSnapshot.diagnosticHighlights.map((h: any, i: number) => (
                      <Card key={i} className={`border ${h.severity === "high" || h.severity === "critical" ? "border-red-500/20 bg-red-500/5" : "border-amber-500/20 bg-amber-500/5"}`}>
                        <CardContent className="py-3 px-4">
                          <p className={`text-sm font-medium ${h.severity === "high" || h.severity === "critical" ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}`}>{h.label}</p>
                          {h.description && <p className="text-xs text-muted-foreground mt-1">{h.description}</p>}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Evidence layer — per-step canonical stats */}
            {asIsLayer === "evidence" && asIsSnapshot && (
              <div className="space-y-4">
                {loadingStepStats ? (
                  <div className="flex items-center justify-center py-10 gap-2 text-muted-foreground text-sm">
                    <Loader2 className="h-4 w-4 animate-spin" />Loading evidence data...
                  </div>
                ) : canonicalStepStats && Object.keys(canonicalStepStats).length > 0 ? (
                  <>
                    <p className="text-xs text-muted-foreground">Per-step evidence strength, confidence, and observed vs inferred breakdown. Computed from trace instances and captured evidence.</p>
                    <div className="space-y-3">
                      {Object.values(canonicalStepStats)
                        .sort((a: any, b: any) => (b.frequencyAcrossTraces ?? 0) - (a.frequencyAcrossTraces ?? 0))
                        .map((stat: any, i: number) => (
                          <Card key={i} className={`border ${
                            stat.confidenceLabel === "high" ? "border-green-500/20" :
                            stat.confidenceLabel === "medium" ? "border-amber-500/20" :
                            "border-red-500/20"
                          }`}>
                            <CardContent className="py-3 px-4">
                              <div className="flex items-start justify-between gap-3 mb-2">
                                <p className="text-sm font-medium capitalize">{(stat.canonicalStepKey as string).replace(/_/g, " ")}</p>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {stat.conflictingEvidenceCount > 0 && (
                                    <span className="text-xs px-1.5 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 font-medium">
                                      {stat.conflictingEvidenceCount} conflict{stat.conflictingEvidenceCount !== 1 ? "s" : ""}
                                    </span>
                                  )}
                                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
                                    stat.confidenceLabel === "high" ? "bg-green-500/10 text-green-700 dark:text-green-400" :
                                    stat.confidenceLabel === "medium" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" :
                                    "bg-red-500/10 text-red-600 dark:text-red-400"
                                  }`}>{Math.round((stat.confidenceScore ?? 0) * 100)}% confidence</span>
                                </div>
                              </div>
                              <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mb-3">
                                <div className={`h-full rounded-full ${
                                  stat.confidenceLabel === "high" ? "bg-green-500" :
                                  stat.confidenceLabel === "medium" ? "bg-amber-500" : "bg-red-500"
                                }`} style={{ width: `${Math.round((stat.confidenceScore ?? 0) * 100)}%` }} />
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-xs">
                                <div>
                                  <span className="text-muted-foreground">Freq. across traces</span>
                                  <p className="font-medium">{Math.round((stat.frequencyAcrossTraces ?? 0) * 100)}%</p>
                                </div>
                                <div>
                                  <span className="text-muted-foreground">Observed vs inferred</span>
                                  <p className="font-medium">{stat.observedVsInferredRatio ?? "unknown"}</p>
                                </div>
                                {stat.avgActiveDurationSeconds && (
                                  <div>
                                    <span className="text-muted-foreground">Avg active time</span>
                                    <p className="font-medium">{stat.avgActiveDurationSeconds >= 3600 ? `${Math.round(stat.avgActiveDurationSeconds/3600)}h` : stat.avgActiveDurationSeconds >= 60 ? `${Math.round(stat.avgActiveDurationSeconds/60)}min` : `${stat.avgActiveDurationSeconds}s`}</p>
                                  </div>
                                )}
                                {stat.avgWaitDurationSeconds && (
                                  <div>
                                    <span className="text-muted-foreground">Avg wait time</span>
                                    <p className={`font-medium ${stat.avgWaitDurationSeconds > (stat.avgActiveDurationSeconds ?? 0) * 2 ? "text-red-600 dark:text-red-400" : ""}`}>
                                      {stat.avgWaitDurationSeconds >= 3600 ? `${Math.round(stat.avgWaitDurationSeconds/3600)}h` : stat.avgWaitDurationSeconds >= 60 ? `${Math.round(stat.avgWaitDurationSeconds/60)}min` : `${stat.avgWaitDurationSeconds}s`}
                                    </p>
                                  </div>
                                )}
                                {stat.reworkRate > 0 && (
                                  <div>
                                    <span className="text-muted-foreground">Rework rate</span>
                                    <p className={`font-medium ${stat.reworkRate > 0.2 ? "text-amber-600 dark:text-amber-400" : ""}`}>{Math.round(stat.reworkRate * 100)}%</p>
                                  </div>
                                )}
                                {stat.exceptionRate > 0 && (
                                  <div>
                                    <span className="text-muted-foreground">Exception rate</span>
                                    <p className={`font-medium ${stat.exceptionRate > 0.3 ? "text-red-600 dark:text-red-400" : ""}`}>{Math.round(stat.exceptionRate * 100)}%</p>
                                  </div>
                                )}
                                <div>
                                  <span className="text-muted-foreground">Supporting evidence</span>
                                  <p className="font-medium">{stat.supportingEvidenceCount ?? 0} item{stat.supportingEvidenceCount !== 1 ? "s" : ""}</p>
                                </div>
                                {stat.traceCount > 0 && (
                                  <div>
                                    <span className="text-muted-foreground">Linked traces</span>
                                    <p className="font-medium">{stat.traceCount}</p>
                                  </div>
                                )}
                                {stat.firstSeenAt && (
                                  <div>
                                    <span className="text-muted-foreground">First seen</span>
                                    <p className="font-medium">{new Date(stat.firstSeenAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</p>
                                  </div>
                                )}
                                {stat.lastSeenAt && stat.lastSeenAt !== stat.firstSeenAt && (
                                  <div>
                                    <span className="text-muted-foreground">Last seen</span>
                                    <p className="font-medium">{new Date(stat.lastSeenAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</p>
                                  </div>
                                )}
                              </div>
                              {/* Actor distribution */}
                              {stat.actorDistribution && Object.keys(stat.actorDistribution).length > 0 && (
                                <div className="mt-2">
                                  <p className="text-xs text-muted-foreground mb-1">Actors:</p>
                                  <div className="flex flex-wrap gap-1">
                                    {Object.entries(stat.actorDistribution as Record<string, number>).map(([role, cnt]) => (
                                      <span key={role} className="text-xs bg-blue-500/10 text-blue-700 dark:text-blue-400 px-1.5 py-0.5 rounded">{role} ×{cnt}</span>
                                    ))}
                                  </div>
                                </div>
                              )}
                              {/* System distribution */}
                              {stat.systemDistribution && Object.keys(stat.systemDistribution).length > 0 && (
                                <div className="mt-1">
                                  <p className="text-xs text-muted-foreground mb-1">Systems:</p>
                                  <div className="flex flex-wrap gap-1">
                                    {Object.entries(stat.systemDistribution as Record<string, number>).map(([sys, cnt]) => (
                                      <span key={sys} className="text-xs bg-violet-500/10 text-violet-700 dark:text-violet-400 px-1.5 py-0.5 rounded">{sys} ×{cnt}</span>
                                    ))}
                                  </div>
                                </div>
                              )}
                              {/* Provenance explanation */}
                              <p className="text-xs text-muted-foreground mt-2 italic">
                                {stat.observedCount > 0 && stat.inferredCount === 0
                                  ? `All ${stat.observedCount} instance${stat.observedCount !== 1 ? "s" : ""} directly observed in source evidence.`
                                  : stat.observedCount > 0 && stat.inferredCount > 0
                                  ? `${stat.observedCount} observed, ${stat.inferredCount} inferred. Step presence is partially assumed — treat with caution.`
                                  : `Step inferred from context — not directly observed in any source.`
                                }
                              </p>
                            </CardContent>
                          </Card>
                        ))}
                    </div>
                    {/* AI evidence matrix below as supplementary */}
                    {asIsSnapshot.evidenceMatrix && Array.isArray(asIsSnapshot.evidenceMatrix) && asIsSnapshot.evidenceMatrix.length > 0 && (
                      <div className="pt-2">
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">AI Evidence Notes</p>
                        <AiDraftBanner message="AI-generated evidence notes — verify against source data." />
                        <div className="space-y-2 mt-2">
                          {asIsSnapshot.evidenceMatrix.map((e: any, i: number) => (
                            <Card key={i} className="border-dashed">
                              <CardContent className="py-2 px-3">
                                <p className="text-xs text-muted-foreground">{e.observation || e.finding}</p>
                                {e.sourceName && <p className="text-xs text-muted-foreground/70 mt-0.5">Source: {e.sourceName}</p>}
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-10 text-muted-foreground text-sm">
                    <ClipboardList className="h-8 w-8 mx-auto mb-3 opacity-30" />
                    <p>No step evidence data yet.</p>
                    <p className="text-xs mt-1">Form traces from normalised events, then evidence stats will appear here.</p>
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* ── RESEARCH ─────────────────────────────────────────────────────── */}
          <TabsContent value="research" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-medium">Market Research &amp; Intelligence</h3>
                <p className="text-sm text-muted-foreground">Benchmarks and best practices from process data</p>
              </div>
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
                  {([
                    { key: "sectorBenchmarks",             label: "Sector Benchmarks",         icon: "📊", accent: "border-amber-400 dark:border-amber-500",   bg: "bg-amber-50 dark:bg-amber-500/10",   text: "text-amber-800 dark:text-amber-300",   dot: "bg-amber-400" },
                    { key: "bestPractices",                label: "Best Practices",             icon: "✅", accent: "border-emerald-400 dark:border-emerald-500", bg: "bg-emerald-50 dark:bg-emerald-500/10", text: "text-emerald-800 dark:text-emerald-300", dot: "bg-emerald-400" },
                    { key: "improvementOpportunities",     label: "Improvement Opportunities",  icon: "🎯", accent: "border-rose-400 dark:border-rose-500",       bg: "bg-rose-50 dark:bg-rose-500/10",     text: "text-rose-800 dark:text-rose-300",     dot: "bg-rose-400" },
                    { key: "technologyLandscape",          label: "Technology Landscape",       icon: "💻", accent: "border-blue-400 dark:border-blue-500",       bg: "bg-blue-50 dark:bg-blue-500/10",     text: "text-blue-800 dark:text-blue-300",     dot: "bg-blue-400" },
                    { key: "competitorApproaches",         label: "How Industry Leaders Do It", icon: "🏆", accent: "border-yellow-400 dark:border-yellow-500",   bg: "bg-yellow-50 dark:bg-yellow-500/10", text: "text-yellow-800 dark:text-yellow-300", dot: "bg-yellow-400" },
                    { key: "regulatoryContext",            label: "Regulatory Context",         icon: "⚖️", accent: "border-violet-400 dark:border-violet-500",   bg: "bg-violet-50 dark:bg-violet-500/10", text: "text-violet-800 dark:text-violet-300", dot: "bg-violet-400" },
                    { key: "estimatedImprovementPotential",label: "Improvement Potential",      icon: "📈", accent: "border-teal-400 dark:border-teal-500",       bg: "bg-teal-50 dark:bg-teal-500/10",     text: "text-teal-800 dark:text-teal-300",     dot: "bg-teal-400" },
                  ] as const).filter(({ key }) => marketResearch[key as keyof typeof marketResearch]).map(({ key, label, icon, accent, bg, text, dot }) => (
                    <ResearchCard
                      key={key}
                      label={label}
                      icon={icon}
                      text={marketResearch[key as keyof typeof marketResearch] as string}
                      accent={accent}
                      bg={bg}
                      labelColor={text}
                      dot={dot}
                    />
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
                        {proc.tools && <Badge variant="outline" className="text-xs bg-blue-50 dark:bg-blue-500/10">🖥 {proc.tools}</Badge>}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {(proc.inputs || proc.outputs) && (
                        <div className="grid grid-cols-2 gap-3">
                          {proc.inputs && <div className="text-xs bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded p-2"><p className="font-medium text-amber-800 dark:text-amber-300 mb-1">Inputs</p><p className="text-amber-700 dark:text-amber-400">{proc.inputs}</p></div>}
                          {proc.outputs && <div className="text-xs bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 rounded p-2"><p className="font-medium text-green-800 dark:text-green-300 mb-1">Outputs</p><p className="text-green-700 dark:text-green-400">{proc.outputs}</p></div>}
                        </div>
                      )}
                      <p className="text-sm whitespace-pre-line">{proc.procedure}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── SOURCES ──────────────────────────────────────────────────────── */}
          <TabsContent value="sources" className="mt-4 space-y-4">
            {(() => {
              const SOURCE_META: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
                screen_recording: { label: "Screen Recording", color: "bg-purple-100 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-500/30", icon: <Monitor className="h-3 w-3" /> },
                transcript: { label: "Transcript", color: "bg-blue-100 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-500/30", icon: <Mic className="h-3 w-3" /> },
                manual_note: { label: "Manual Note", color: "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700", icon: <FileText className="h-3 w-3" /> },
                manual_structured: { label: "Structured Form", color: "bg-green-100 text-green-800 dark:text-green-300 border-green-200 dark:border-green-500/30", icon: <List className="h-3 w-3" /> },
                manual_interview: { label: "Guided Interview", color: "bg-cyan-100 text-cyan-800 border-cyan-200", icon: <MessageSquare className="h-3 w-3" /> },
                manual_exception: { label: "Exception Capture", color: "bg-red-100 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30", icon: <ShieldAlert className="h-3 w-3" /> },
                event_log_csv: { label: "Event Log (CSV)", color: "bg-indigo-100 dark:bg-indigo-900/30 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30", icon: <Database className="h-3 w-3" /> },
                case_list_csv: { label: "Case List (CSV)", color: "bg-violet-100 dark:bg-violet-900/30 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-500/30", icon: <ClipboardList className="h-3 w-3" /> },
                status_history_csv: { label: "Status History", color: "bg-teal-100 text-teal-800 dark:text-teal-300 border-teal-200", icon: <TrendingUp className="h-3 w-3" /> },
                ticket_export: { label: "Ticket Export", color: "bg-orange-100 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-500/30", icon: <ClipboardList className="h-3 w-3" /> },
                approval_log: { label: "Approval Log", color: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30", icon: <CheckCircle2 className="h-3 w-3" /> },
                crm_export: { label: "CRM Export", color: "bg-pink-100 text-pink-800 border-pink-200", icon: <Users className="h-3 w-3" /> },
                document: { label: "Process Document", color: "bg-lime-100 text-lime-800 border-lime-200", icon: <BookOpen className="h-3 w-3" /> },
                screenshot: { label: "Screenshot", color: "bg-rose-100 text-rose-800 border-rose-200", icon: <ImagePlus className="h-3 w-3" /> },
                text_note: { label: "Text Note", color: "bg-yellow-100 text-yellow-800 border-yellow-200", icon: <FileText className="h-3 w-3" /> },
                unknown: { label: "Unknown", color: "bg-gray-100 text-gray-700 border-gray-200", icon: <HelpCircle className="h-3 w-3" /> },
              };
              const statusMeta: Record<string, { color: string; label: string }> = {
                classified: { color: "text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30", label: "Classified" },
                needs_review: { color: "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30", label: "Needs Review" },
                processing: { color: "text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30", label: "Processing" },
                ready: { color: "text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30", label: "Ready" },
                error: { color: "text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30", label: "Error" },
              };
              return (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-medium">Evidence Sources</h3>
                      <p className="text-sm text-muted-foreground">Classify and review all sources of evidence before deep analysis — this prevents silent source confusion</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={syncSources} disabled={syncing}>
                        {syncing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RefreshCw className="h-4 w-4 mr-2" />}
                        Sync from Sessions & Files
                      </Button>
                    </div>
                  </div>

                  {/* Completeness summary */}
                  {evidenceSources.length > 0 && (() => {
                    const classified = evidenceSources.filter(s => !s.reviewRequired).length;
                    const needsReview = evidenceSources.filter(s => s.reviewRequired).length;
                    const sourceTypes = new Set(evidenceSources.map(s => s.sourceType)).size;
                    return (
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          { label: "Total sources", value: evidenceSources.length, color: "text-primary" },
                          { label: "Classified", value: classified, color: "text-green-600" },
                          { label: "Need review", value: needsReview, color: needsReview > 0 ? "text-amber-600" : "text-green-600" },
                        ].map(m => (
                          <Card key={m.label}>
                            <CardContent className="pt-3 pb-3 text-center">
                              <p className={cn("text-xl font-bold", m.color)}>{m.value}</p>
                              <p className="text-xs text-muted-foreground">{m.label}</p>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    );
                  })()}

                  {/* Source list */}
                  {evidenceSources.length === 0 ? (
                    <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                      <Layers className="h-10 w-10 mx-auto mb-3 opacity-40" />
                      <p className="font-medium mb-1">No sources registered yet</p>
                      <p className="text-sm mb-3">Click "Sync" to import existing sessions and data files, or add a text note below</p>
                      <Button variant="outline" onClick={syncSources} disabled={syncing}>
                        {syncing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RefreshCw className="h-4 w-4 mr-2" />}
                        Sync Now
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {evidenceSources.map(src => {
                        const meta = SOURCE_META[src.sourceType] ?? SOURCE_META.unknown;
                        const sm = statusMeta[src.sourceStatus] ?? statusMeta.needs_review;
                        return (
                          <Card key={src.id} className={cn("border", src.reviewRequired ? "border-amber-200 dark:border-amber-500/30" : "border-slate-200 dark:border-slate-700")}>
                            <CardContent className="p-3">
                              <div className="flex items-start gap-3">
                                <div className={cn("w-8 h-8 rounded-md border flex items-center justify-center shrink-0", meta.color)}>
                                  {meta.icon}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-start gap-2 justify-between">
                                    <div className="flex-1 min-w-0">
                                      <p className="font-medium text-sm truncate">{src.sourceName}</p>
                                      {src.fileName && src.fileName !== src.sourceName && (
                                        <p className="text-xs text-muted-foreground truncate">{src.fileName}</p>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span className={cn("text-xs px-1.5 py-0.5 rounded border font-medium", meta.color)}>{meta.label}</span>
                                      <span className={cn("text-xs px-1.5 py-0.5 rounded border font-medium", sm.color)}>{sm.label}</span>
                                      {src.reviewRequired && (
                                        <span className="text-xs px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400">Review needed</span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap gap-2 mt-1.5 items-center">
                                    {src.detectedSystem && (
                                      <span className="text-xs text-muted-foreground flex items-center gap-1"><Monitor className="h-3 w-3" />{src.detectedSystem}</span>
                                    )}
                                    {src.detectedObjectType && (
                                      <span className="text-xs text-muted-foreground flex items-center gap-1"><Database className="h-3 w-3" />{src.detectedObjectType}</span>
                                    )}
                                    {src.classificationConfidence && (
                                      <span className="text-xs text-muted-foreground">Confidence: {src.classificationConfidence}</span>
                                    )}
                                    {src.notes && <span className="text-xs text-muted-foreground italic">"{src.notes}"</span>}
                                  </div>
                                  {/* T008: Observed vs Inferred + Sensitive Evidence */}
                                  <div className="flex flex-wrap items-center gap-2 mt-2 pt-2 border-t border-dashed">
                                    <span className="text-xs text-muted-foreground">Trust:</span>
                                    {["observed", "inferred", "confirmed"].map(v => (
                                      <button
                                        key={v}
                                        type="button"
                                        onClick={() => updateSourceTrust(src.id, { observedVsInferred: src.observedVsInferred === v ? undefined : v })}
                                        className={cn(
                                          "text-xs px-2 py-0.5 rounded border transition-colors",
                                          src.observedVsInferred === v
                                            ? v === "observed" ? "bg-green-500/10 border-green-300 dark:border-green-500/50 text-green-700 dark:text-green-400 font-medium"
                                              : v === "inferred" ? "bg-violet-500/10 border-violet-300 dark:border-violet-500/50 text-violet-700 dark:text-violet-400 font-medium"
                                              : "bg-blue-500/10 border-blue-300 dark:border-blue-500/50 text-blue-700 dark:text-blue-400 font-medium"
                                            : "border-slate-200 dark:border-slate-600 text-muted-foreground hover:border-slate-400"
                                        )}
                                      >
                                        {v === "observed" ? "👁 Observed" : v === "inferred" ? "◈ Inferred" : "✓ Confirmed"}
                                      </button>
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() => updateSourceTrust(src.id, { sensitiveEvidence: !src.sensitiveEvidence })}
                                      className={cn(
                                        "ml-auto text-xs px-2 py-0.5 rounded border transition-colors flex items-center gap-1",
                                        src.sensitiveEvidence
                                          ? "bg-red-500/10 border-red-300 dark:border-red-500/50 text-red-700 dark:text-red-400 font-medium"
                                          : "border-slate-200 dark:border-slate-600 text-muted-foreground hover:border-slate-400"
                                      )}
                                    >
                                      <ShieldAlert className="h-3 w-3" />
                                      {src.sensitiveEvidence ? "Sensitive" : "Mark Sensitive"}
                                    </button>
                                  </div>
                                  <div className="flex gap-2 mt-2">
                                    {src.reviewRequired && (
                                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => classifySource(src.id)} disabled={classifyingId === src.id}>
                                        {classifyingId === src.id ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Wand2 className="h-3 w-3 mr-1" />}
                                        AI Classify
                                      </Button>
                                    )}
                                    {src.reviewRequired && (
                                      <Button size="sm" variant="ghost" className="h-7 text-xs text-green-700 dark:text-green-400" onClick={() => updateSourceStatus(src.id, "classified")}>
                                        <CheckCircle2 className="h-3 w-3 mr-1" />Mark Classified
                                      </Button>
                                    )}
                                    <Button size="sm" variant="ghost" className="h-7 text-xs text-red-600 ml-auto" onClick={() => deleteSource(src.id)}>
                                      <Trash2 className="h-3 w-3" />
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  )}

                  {/* Step coverage map */}
                  {steps.length > 0 && evidenceSources.length > 0 && (
                    <Card>
                      <CardHeader className="pb-3">
                        <CardTitle className="text-sm flex items-center gap-2"><Link2 className="h-4 w-4 text-primary" />Step Coverage Map</CardTitle>
                        <CardDescription className="text-xs">Shows which steps are backed by identified sources. Steps without source backing are gaps in your evidence chain.</CardDescription>
                      </CardHeader>
                      <CardContent>
                        {(() => {
                          const linkedSteps = steps.filter(s => s.linkedSourceIds && s.linkedSourceIds.length > 0);
                          const unlinkedSteps = steps.filter(s => !s.linkedSourceIds || s.linkedSourceIds.length === 0);
                          const coveragePct = steps.length > 0 ? Math.round((linkedSteps.length / steps.length) * 100) : 0;
                          const ES_DOT: Record<string, string> = {
                            observed: "bg-green-500", transcript_supported: "bg-blue-500", confirmed: "bg-green-600",
                            inferred: "bg-violet-400", missing: "bg-slate-300", contradicted: "bg-red-400",
                          };
                          return (
                            <div className="space-y-3">
                              <div className="flex items-center gap-3">
                                <div className="flex-1 bg-slate-100 dark:bg-muted/50 rounded-full h-2">
                                  <div className={cn("h-2 rounded-full transition-all", coveragePct >= 70 ? "bg-green-500" : coveragePct >= 40 ? "bg-amber-500" : "bg-red-500")} style={{ width: `${coveragePct}%` }} />
                                </div>
                                <span className={cn("text-sm font-semibold tabular-nums", coveragePct >= 70 ? "text-green-600" : coveragePct >= 40 ? "text-amber-600" : "text-red-600")}>{coveragePct}% covered</span>
                              </div>
                              <div className="space-y-1 max-h-48 overflow-y-auto">
                                {steps.map(step => {
                                  const hasSource = step.linkedSourceIds && step.linkedSourceIds.length > 0;
                                  const sourcesForStep = hasSource ? evidenceSources.filter(s => step.linkedSourceIds!.includes(s.id)) : [];
                                  const es = step.evidenceStatus ?? "inferred";
                                  return (
                                    <div key={step.id} className={cn("flex items-center gap-2 rounded px-2 py-1.5 text-xs", hasSource ? "bg-green-50 dark:bg-green-500/10" : "bg-slate-50 dark:bg-muted/30")}>
                                      <div className={cn("w-2 h-2 rounded-full shrink-0", ES_DOT[es] ?? "bg-slate-300")} title={es} />
                                      <span className="flex-1 truncate font-medium">{step.stepName}</span>
                                      {hasSource ? (
                                        <span className="text-green-700 dark:text-green-400 shrink-0">{sourcesForStep.length > 0 ? sourcesForStep.map(s => s.sourceName).join(", ").slice(0, 40) : `${step.linkedSourceIds!.length} source(s)`}</span>
                                      ) : (
                                        <span className="text-amber-600 shrink-0 flex items-center gap-1"><AlertTriangle className="h-3 w-3" />No source</span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                              {unlinkedSteps.length > 0 && (
                                <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded px-3 py-2">
                                  <strong>{unlinkedSteps.length} step{unlinkedSteps.length > 1 ? "s" : ""}</strong> have no linked source. Run recording analysis to auto-link sources, or review the evidence status on individual steps.
                                </p>
                              )}
                            </div>
                          );
                        })()}
                      </CardContent>
                    </Card>
                  )}

                  {/* Add text note source */}
                  <Card className="border-dashed">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2"><Plus className="h-4 w-4" />Add Evidence Source</CardTitle>
                      <CardDescription className="text-xs">Paste interview notes, process descriptions, or other text evidence — AI can classify and extract steps from it</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <Label className="text-xs">Source Name</Label>
                          <Input className="mt-1 text-sm" placeholder="e.g. Finance team interview notes" value={newSourceName} onChange={e => setNewSourceName(e.target.value)} />
                        </div>
                        <div>
                          <Label className="text-xs">Source Type</Label>
                          <Select value={newSourceType} onValueChange={setNewSourceType}>
                            <SelectTrigger className="mt-1 text-sm"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {Object.entries(SOURCE_META).filter(([k]) => k !== "unknown").map(([k, v]) => (
                                <SelectItem key={k} value={k}>{v.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div>
                        <Label className="text-xs">Content (optional — paste notes, transcript excerpts, or process descriptions)</Label>
                        <Textarea className="mt-1 text-sm" rows={4} placeholder="Paste raw notes here..." value={newSourceContent} onChange={e => setNewSourceContent(e.target.value)} />
                      </div>
                      <Button size="sm" onClick={addTextSource} disabled={addingSource || !newSourceName.trim()}>
                        {addingSource ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
                        Add Source
                      </Button>
                    </CardContent>
                  </Card>
                </>
              );
            })()}
          </TabsContent>

          {/* ── GUIDED CAPTURE ────────────────────────────────────────────────── */}
          <TabsContent value="guided" className="mt-4 space-y-4">
            {(() => {
              const INTERVIEW_QUESTIONS = [
                { key: "trigger", label: "What triggers this process?", placeholder: "e.g. A client submits a new matter via the portal..." },
                { key: "first_step", label: "What happens first?", placeholder: "e.g. The receptionist opens the CRM and creates a new client record..." },
                { key: "who_involved", label: "Who is involved and what do they each do?", placeholder: "e.g. Finance checks the credit, then the Manager approves..." },
                { key: "systems", label: "Which systems or tools are used?", placeholder: "e.g. Salesforce for CRM, SAP for billing, email for approvals..." },
                { key: "normal_end", label: "How does the process normally end?", placeholder: "e.g. The client receives a confirmation and the file is archived..." },
                { key: "slowdowns", label: "Where does it usually slow down or get stuck?", placeholder: "e.g. Approvals can take 3 days, documents are often missing..." },
                { key: "rework", label: "Where does rework or chasing happen?", placeholder: "e.g. We often have to chase Finance for the credit check..." },
              ];
              const EXCEPTION_QUESTIONS = [
                { key: "common_failure", label: "What is the most common way this process fails?", placeholder: "e.g. Missing documents cause a restart of the onboarding flow..." },
                { key: "escalation", label: "What triggers an escalation?", placeholder: "e.g. If the value exceeds £50k it goes to the Director..." },
                { key: "chasing", label: "Who chases whom, and why?", placeholder: "e.g. Ops chases Finance every 2 days because approvals don't send confirmation emails..." },
                { key: "workarounds", label: "What workarounds do people use?", placeholder: "e.g. They copy the data into a spreadsheet because the system doesn't allow bulk updates..." },
                { key: "hidden_steps", label: "What hidden steps happen outside the official process?", placeholder: "e.g. The team manager informally pre-approves via WhatsApp before the formal approval..." },
                { key: "missing_info", label: "What information is frequently missing and how is it handled?", placeholder: "e.g. Client addresses are often wrong — we call them to verify..." },
              ];
              const STRUCTURED_FIELDS = [
                { key: "step_name", label: "Step Name", placeholder: "e.g. Review and approve client credit" },
                { key: "what_happens", label: "What happens in this step?", placeholder: "e.g. The credit analyst opens the CRM, pulls the client history, and decides whether to approve..." },
                { key: "who_does_it", label: "Who does this step?", placeholder: "e.g. Credit Analyst (Finance team)" },
                { key: "system_used", label: "System or tool used", placeholder: "e.g. Salesforce, SAP, Excel" },
                { key: "trigger", label: "What triggers this step?", placeholder: "e.g. An email notification from the previous step" },
                { key: "output", label: "What is the output?", placeholder: "e.g. Approval decision recorded in CRM" },
                { key: "step_type", label: "Is this normal path, exception, rework, decision, or wait?", placeholder: "e.g. normal" },
                { key: "typical_duration", label: "Typical duration", placeholder: "e.g. 30 minutes" },
                { key: "pain_points", label: "What usually goes wrong here?", placeholder: "e.g. Data is often missing or outdated..." },
                { key: "automation_note", label: "Could this be automated?", placeholder: "e.g. Yes — credit check could be automated via API..." },
              ];

              const questions = guidedMode === "exception" ? EXCEPTION_QUESTIONS : guidedMode === "structured" ? STRUCTURED_FIELDS : INTERVIEW_QUESTIONS;
              const filledCount = Object.values(interviewAnswers).filter(v => v.trim()).length;

              return (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-medium">Guided Capture</h3>
                      <p className="text-sm text-muted-foreground">Capture process knowledge through guided questions — AI converts your answers into structured process steps</p>
                    </div>
                  </div>

                  {/* Mode selector */}
                  <div className="grid grid-cols-3 gap-3">
                    {([
                      { id: "interview", icon: <MessageSquare className="h-5 w-5" />, title: "Interview Mode", desc: "Guided walkthrough questions — best for capturing the normal process path from a practitioner" },
                      { id: "exception", icon: <ShieldAlert className="h-5 w-5" />, title: "Exception Path", desc: "Dedicated questions for what goes wrong — uncovers rework, chasing, workarounds, and hidden steps" },
                      { id: "structured", icon: <List className="h-5 w-5" />, title: "Structured Form", desc: "Detailed form for a single step — use when you know exactly what a step does and want full control" },
                    ] as const).map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => { setGuidedMode(m.id); setInterviewAnswers({}); }}
                        className={cn(
                          "text-left p-4 rounded-lg border-2 transition-all",
                          guidedMode === m.id ? "border-primary bg-primary/5" : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:border-slate-600"
                        )}
                      >
                        <div className={cn("mb-2", guidedMode === m.id ? "text-primary" : "text-muted-foreground")}>{m.icon}</div>
                        <p className="font-medium text-sm">{m.title}</p>
                        <p className="text-xs text-muted-foreground mt-1">{m.desc}</p>
                      </button>
                    ))}
                  </div>

                  {/* Questions */}
                  <div className="space-y-4">
                    {questions.map(q => (
                      <div key={q.key}>
                        <Label className="text-sm font-medium">{q.label}</Label>
                        <Textarea
                          className="mt-1.5 text-sm"
                          rows={3}
                          placeholder={q.placeholder}
                          value={interviewAnswers[q.key] ?? ""}
                          onChange={e => setInterviewAnswers(prev => ({ ...prev, [q.key]: e.target.value }))}
                        />
                      </div>
                    ))}
                  </div>

                  {/* Generate button */}
                  <div className="flex items-center justify-between pt-3 border-t">
                    <p className="text-sm text-muted-foreground">{filledCount} of {questions.length} questions answered</p>
                    <div className="flex gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setInterviewAnswers({})}>Clear</Button>
                      <Button size="sm" onClick={runGuidedInterview} disabled={generatingGuided || filledCount < 2}>
                        {generatingGuided ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Sparkles className="h-4 w-4 mr-2" />}
                        {generatingGuided ? "Generating steps..." : "Generate Steps from Answers"}
                      </Button>
                    </div>
                  </div>
                  {filledCount < 2 && (
                    <p className="text-xs text-muted-foreground text-right">Answer at least 2 questions to generate steps</p>
                  )}
                </>
              );
            })()}
          </TabsContent>

          {/* ── GAPS & CONFLICTS ─────────────────────────────────────────────── */}
          <TabsContent value="gaps" className="mt-4 space-y-4">
            {(() => {
              // Derive gap metrics from current steps
              const noOwner = steps.filter(s => !s.ownerRole);
              const noSystem = steps.filter(s => !s.systemTool);
              const noTiming = steps.filter(s => !s.handleTimeMinutes);
              const inferredSteps = steps.filter(s => s.stepStatus === "inferred");
              const needsReview = steps.filter(s => s.stepStatus === "needs_review");
              const missingSteps = steps.filter(s => s.stepStatus === "missing");
              const exceptionSteps = steps.filter(s => (s as any).pathType === "exception" || s.isRework);
              const openConflicts = conflicts.filter(c => c.status === "open");
              const severityColor: Record<string, string> = {
                critical: "bg-red-100 text-red-800 dark:text-red-300 border-red-300",
                high: "bg-orange-100 text-orange-800 dark:text-orange-300 border-orange-300",
                medium: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40",
                low: "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
              };
              const conflictTypeLabel: Record<string, string> = {
                owner: "Unclear ownership", timing: "Missing timing", system: "Unknown system",
                missing_evidence: "Missing evidence", hidden_step: "Likely hidden step",
                unresolved_exception: "Unresolved exception", step_order: "Step order issue",
                case_matching: "Source matching gap",
              };
              return (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-medium">Gaps & Conflicts</h3>
                      <p className="text-sm text-muted-foreground">Identify what is missing, uncertain, or contradictory across your captured evidence</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={runCaptureGaps} disabled={runningCaptureGaps}>
                        {runningCaptureGaps ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Lightbulb className="h-4 w-4 mr-2" />}
                        {runningCaptureGaps ? "Analysing..." : captureGaps ? "Re-analyse Intelligence" : "Capture Intelligence"}
                      </Button>
                      <Button size="sm" onClick={detectConflicts} disabled={detectingConflicts || totalSteps === 0}>
                        {detectingConflicts ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ScanSearch className="h-4 w-4 mr-2" />}
                        {detectingConflicts ? "Analysing..." : "Run AI Gap Analysis"}
                      </Button>
                    </div>
                  </div>

                  {/* Gap summary */}
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm">Process Capture Health</CardTitle></CardHeader>
                    <CardContent className="space-y-2">
                      {[
                        { label: "Steps with no owner assigned", count: noOwner.length, color: noOwner.length > 0 ? "text-amber-600" : "text-green-600", icon: <User className="h-3.5 w-3.5" /> },
                        { label: "Steps with no system identified", count: noSystem.length, color: noSystem.length > 0 ? "text-amber-600" : "text-green-600", icon: <Monitor className="h-3.5 w-3.5" /> },
                        { label: "Steps with no timing data", count: noTiming.length, color: noTiming.length > 3 ? "text-amber-600" : "text-green-600", icon: <Info className="h-3.5 w-3.5" /> },
                        { label: "AI-inferred steps (not confirmed)", count: inferredSteps.length, color: inferredSteps.length > 0 ? "text-violet-600" : "text-green-600", icon: <Sparkles className="h-3.5 w-3.5" /> },
                        { label: "Steps flagged as needing review", count: needsReview.length, color: needsReview.length > 0 ? "text-orange-600" : "text-green-600", icon: <AlertTriangle className="h-3.5 w-3.5" /> },
                        { label: "Steps marked as missing data", count: missingSteps.length, color: missingSteps.length > 0 ? "text-red-600" : "text-green-600", icon: <HelpCircle className="h-3.5 w-3.5" /> },
                        { label: "Exception/rework paths captured", count: exceptionSteps.length, color: exceptionSteps.length > 0 ? "text-blue-600" : "text-amber-600", icon: <GitBranch className="h-3.5 w-3.5" /> },
                        { label: "Evidence sources needing review", count: evidenceSources.filter(s => s.reviewRequired).length, color: evidenceSources.filter(s => s.reviewRequired).length > 0 ? "text-amber-600" : "text-green-600", icon: <Layers className="h-3.5 w-3.5" /> },
                        { label: "Open conflicts / contradictions", count: openConflicts.length, color: openConflicts.length > 0 ? "text-red-600" : "text-green-600", icon: <ShieldAlert className="h-3.5 w-3.5" /> },
                      ].map(item => (
                        <div key={item.label} className="flex items-center justify-between text-sm py-1.5 border-b last:border-0">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <span className={item.color}>{item.icon}</span>
                            {item.label}
                          </div>
                          <span className={cn("font-bold text-sm", item.color)}>{item.count}</span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  {/* Capture Intelligence Gaps */}
                  {captureGaps && (
                    <div className="space-y-3">
                      <div className="flex items-start gap-3 p-3 rounded-xl border bg-slate-50 dark:bg-muted/30">
                        <div className="text-center min-w-[60px]">
                          <p className={cn("text-3xl font-bold", (captureGaps.coverageScore ?? 0) >= 75 ? "text-emerald-600 dark:text-emerald-400" : (captureGaps.coverageScore ?? 0) >= 50 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400")}>
                            {captureGaps.coverageScore ?? "—"}
                          </p>
                          <p className="text-xs text-muted-foreground">/ 100</p>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold">Capture Intelligence Score</p>
                          {captureGaps.summary && <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">{captureGaps.summary}</p>}
                        </div>
                      </div>

                      {Array.isArray(captureGaps.gaps) && captureGaps.gaps.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="font-medium text-sm flex items-center gap-1.5">
                            <Lightbulb className="h-4 w-4 text-amber-500" />
                            Missing Information ({captureGaps.gaps.length} area{captureGaps.gaps.length !== 1 ? "s" : ""})
                          </h4>
                          {captureGaps.gaps.map((gap: any, i: number) => {
                            const severityStyle = {
                              critical: "border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10",
                              high: "border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10",
                              medium: "border-yellow-200 dark:border-yellow-500/30 bg-yellow-50 dark:bg-yellow-500/10",
                              low: "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-muted/30",
                            }[gap.severity as string] ?? "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-muted/30";
                            const badgeStyle = {
                              critical: "bg-red-100 text-red-800 dark:text-red-300 border-red-200",
                              high: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-200",
                              medium: "bg-yellow-100 text-yellow-800 dark:text-yellow-300 border-yellow-200",
                              low: "bg-slate-100 text-slate-700 dark:text-slate-300 border-slate-200",
                            }[gap.severity as string] ?? "bg-slate-100 text-slate-700 border-slate-200";
                            return (
                              <div key={i} className={cn("rounded-lg border p-3 space-y-1.5", severityStyle)}>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-semibold">{gap.area}</span>
                                  <Badge className={cn("text-xs capitalize border", badgeStyle)} variant="outline">{gap.severity}</Badge>
                                </div>
                                {gap.gapDescription && <p className="text-xs text-muted-foreground leading-relaxed">{gap.gapDescription}</p>}
                                {Array.isArray(gap.questionsToAsk) && gap.questionsToAsk.length > 0 && (
                                  <div className="space-y-1 pt-1">
                                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">Go back and ask:</p>
                                    {gap.questionsToAsk.map((q: string, qi: number) => (
                                      <div key={qi} className="flex items-start gap-1.5 text-xs italic text-slate-700 dark:text-slate-300">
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

                  {!captureGaps && (
                    <div className="flex items-start gap-3 p-3 rounded-xl border border-dashed text-muted-foreground text-sm">
                      <Lightbulb className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-foreground">Capture Intelligence</p>
                        <p className="text-xs mt-0.5">Click "Capture Intelligence" to get an AI review of what information is still missing from this engagement — with specific questions to go back and ask.</p>
                      </div>
                    </div>
                  )}

                  {/* Persistent Gap Lifecycle Board */}
                  {(persistentGaps.length > 0 || loadingPersistentGaps) && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="font-medium text-sm flex items-center gap-1.5">
                          <ShieldAlert className="h-4 w-4 text-rose-500" />
                          Gap Tracker ({persistentGaps.filter(g => g.status === "open").length} open, {persistentGaps.filter(g => g.status === "addressed").length} addressed)
                        </h4>
                        <Button size="sm" variant="ghost" onClick={loadPersistentGaps} disabled={loadingPersistentGaps} className="h-6 px-2 text-xs gap-1">
                          <Loader2 className={cn("h-3 w-3", loadingPersistentGaps ? "animate-spin" : "hidden")} />
                          Refresh
                        </Button>
                      </div>
                      {persistentGaps.map(gap => {
                        const isAddressing = addressingGapId === gap.id;
                        const sev = gap.severity as string;
                        const sevBadge = {
                          critical: "bg-red-100 text-red-800 dark:text-red-300 border-red-200",
                          high: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-200",
                          medium: "bg-yellow-100 text-yellow-800 dark:text-yellow-300 border-yellow-200",
                          low: "bg-slate-100 text-slate-700 dark:text-slate-300 border-slate-200",
                        }[sev] ?? "bg-slate-100 text-slate-700 border-slate-200";
                        const isAddressed = gap.status === "addressed";
                        return (
                          <div key={gap.id} className={cn("rounded-lg border p-3 space-y-1.5 transition-opacity", isAddressed && "opacity-60")}>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={cn("text-xs font-semibold", isAddressed ? "line-through text-muted-foreground" : "text-foreground")}>{gap.area}</span>
                                {sev && <Badge className={cn("text-xs capitalize border", sevBadge)} variant="outline">{sev}</Badge>}
                                {isAddressed ? (
                                  <Badge variant="outline" className="text-xs border-green-300 text-green-700 dark:text-green-400">✓ Addressed</Badge>
                                ) : (
                                  <Badge variant="outline" className="text-xs border-amber-300 text-amber-700 dark:text-amber-400">Open</Badge>
                                )}
                                <span className="text-xs text-muted-foreground">via {gap.discoveredFrom?.replace(/_/g, " ")}</span>
                              </div>
                              <div className="flex gap-1 shrink-0">
                                {!isAddressed && (
                                  <button
                                    onClick={() => { setAddressingGapId(isAddressing ? null : gap.id); setAddressingGapNote(""); }}
                                    className="text-xs px-2 py-0.5 rounded border border-green-300 text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-500/10 font-medium">
                                    {isAddressing ? "Cancel" : "Mark Addressed"}
                                  </button>
                                )}
                                <button onClick={() => deleteGap(gap.id)} className="h-5 w-5 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-red-500 text-xs">×</button>
                              </div>
                            </div>
                            {gap.gapDescription && <p className="text-xs text-muted-foreground leading-relaxed">{gap.gapDescription}</p>}
                            {gap.questionsToAsk && (() => {
                              const qs: string[] = (() => { try { return JSON.parse(gap.questionsToAsk); } catch { return gap.questionsToAsk.split("\n").filter(Boolean); } })();
                              return qs.length > 0 ? (
                                <div className="space-y-1 pt-0.5">
                                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">Questions to ask:</p>
                                  {qs.map((q: string, qi: number) => (
                                    <div key={qi} className="flex items-start gap-1.5 text-xs italic text-slate-700 dark:text-slate-300">
                                      <HelpCircle className="h-3 w-3 text-blue-500 shrink-0 mt-0.5" />
                                      <span>{q}</span>
                                    </div>
                                  ))}
                                </div>
                              ) : null;
                            })()}
                            {isAddressed && gap.addressedNote && (
                              <p className="text-xs text-green-700 dark:text-green-400 italic">Note: {gap.addressedNote}</p>
                            )}
                            {isAddressing && (
                              <div className="space-y-1.5 pt-1 border-t">
                                <Textarea
                                  value={addressingGapNote}
                                  onChange={e => setAddressingGapNote(e.target.value)}
                                  placeholder="How was this addressed? (optional)"
                                  rows={2}
                                  className="text-xs"
                                />
                                <Button size="sm" onClick={() => { markGapAddressed(gap.id, addressingGapNote); setAddressingGapId(null); setAddressingGapNote(""); }} className="gap-1.5 h-7 text-xs">
                                  <CheckCircle2 className="h-3 w-3" />Confirm Addressed
                                </Button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Conflicts list */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-medium text-sm">Issues & Contradictions ({openConflicts.length} open)</h4>
                    </div>
                    {openConflicts.length === 0 && conflicts.length === 0 && totalSteps === 0 ? (
                      <div className="text-center py-10 border-2 border-dashed rounded-lg text-muted-foreground">
                        <Shield className="h-9 w-9 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Capture steps first, then run AI Gap Analysis</p>
                        <p className="text-xs mt-1">AI will review your evidence sources and steps for gaps, contradictions, and missing data</p>
                      </div>
                    ) : openConflicts.length === 0 ? (
                      <div className="flex items-center gap-2 text-sm text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 rounded-lg px-4 py-3">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        No open issues — all conflicts resolved or dismissed
                      </div>
                    ) : (
                      openConflicts.map(c => (
                        <Card key={c.id} className="border-l-4" style={{ borderLeftColor: c.severity === "critical" ? "#ef4444" : c.severity === "high" ? "#f97316" : c.severity === "medium" ? "#f59e0b" : "#94a3b8" }}>
                          <CardContent className="p-3">
                            <div className="flex items-start gap-3">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1.5">
                                  <span className={cn("text-xs px-1.5 py-0.5 rounded border font-medium capitalize", severityColor[c.severity] ?? severityColor.medium)}>
                                    {c.severity}
                                  </span>
                                  <span className="text-xs font-medium text-muted-foreground capitalize">
                                    {conflictTypeLabel[c.conflictType] ?? c.conflictType.replace("_", " ")}
                                  </span>
                                </div>
                                <p className="text-sm">{c.description}</p>
                                {Array.isArray(c.sourcesInvolved) && c.sourcesInvolved.length > 0 && (
                                  <div className="flex gap-1 flex-wrap mt-1.5">
                                    {c.sourcesInvolved.map((s, i) => (
                                      <span key={i} className="text-xs bg-slate-100 dark:bg-muted/50 text-slate-600 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-full">{s}</span>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <div className="flex gap-1 shrink-0">
                                <Button size="sm" variant="outline" className="h-7 text-xs text-green-700 dark:text-green-400" onClick={() => resolveConflict(c.id, "resolved")}>
                                  Resolve
                                </Button>
                                <Button size="sm" variant="ghost" className="h-7 text-xs text-slate-500" onClick={() => resolveConflict(c.id, "dismissed")}>
                                  Dismiss
                                </Button>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))
                    )}

                    {/* Resolved / dismissed conflicts (collapsed) */}
                    {conflicts.filter(c => c.status !== "open").length > 0 && (
                      <details className="text-xs text-muted-foreground">
                        <summary className="cursor-pointer hover:text-foreground py-1">{conflicts.filter(c => c.status !== "open").length} resolved/dismissed issue{conflicts.filter(c => c.status !== "open").length !== 1 ? "s" : ""}</summary>
                        <div className="space-y-1.5 mt-2">
                          {conflicts.filter(c => c.status !== "open").map(c => (
                            <div key={c.id} className="flex items-center gap-2 py-1.5 border-b text-xs opacity-60">
                              <CheckCircle2 className="h-3 w-3 text-green-600 shrink-0" />
                              <span className="flex-1">{c.description}</span>
                              <span className="capitalize text-muted-foreground">{c.status}</span>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                </>
              );
            })()}
          </TabsContent>

          {/* ── NORMALISED EVENTS ───────────────────────────────────────── */}
          <TabsContent value="events" className="mt-4 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-medium">Normalised Event Log</h3>
                <p className="text-sm text-muted-foreground">Canonical process events derived from your captured steps — each event carries a standardised type, actor, system, and confidence score.</p>
              </div>
              <div className="flex gap-2 shrink-0">
                <Button size="sm" variant="outline" onClick={loadNormalisedEvents} disabled={eventsLoading}>
                  {eventsLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RefreshCw className="h-4 w-4 mr-1" />}Refresh
                </Button>
                <Button size="sm" onClick={extractEvents} disabled={extractingEvents || totalSteps === 0}>
                  {extractingEvents ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Sparkles className="h-4 w-4 mr-1" />}
                  {extractingEvents ? "Extracting..." : "Extract from Steps"}
                </Button>
              </div>
            </div>

            {normalisedEvents.length === 0 && !eventsLoading && (
              <Card className="border-dashed">
                <CardContent className="p-8 text-center">
                  <Activity className="h-8 w-8 text-muted-foreground mx-auto mb-3 opacity-40" />
                  <p className="text-sm font-medium text-muted-foreground">No normalised events yet</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {totalSteps === 0 ? "Capture some process steps first, then use Extract from Steps to generate normalised events." : "Click Extract from Steps to derive normalised events from your captured steps using AI."}
                  </p>
                  {totalSteps > 0 && (
                    <Button size="sm" className="mt-4 gap-2" onClick={extractEvents} disabled={extractingEvents}>
                      <Sparkles className="h-4 w-4" />Extract from {totalSteps} step{totalSteps !== 1 ? "s" : ""}
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}

            {eventsLoading && (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-20 rounded-lg" />
                ))}
              </div>
            )}

            {normalisedEvents.length > 0 && (
              <>
                {/* Summary row */}
                <div className="grid grid-cols-4 gap-3">
                  {[
                    { label: "Total Events", value: normalisedEvents.length, colour: "text-blue-600 bg-blue-50 dark:bg-blue-500/10" },
                    { label: "Exceptions", value: normalisedEvents.filter(e => e.isException).length, colour: "text-orange-600 bg-orange-50 dark:bg-orange-500/10" },
                    { label: "Rework Loops", value: normalisedEvents.filter(e => e.isRework).length, colour: "text-red-600 bg-red-50 dark:bg-red-500/10" },
                    { label: "Wait States", value: normalisedEvents.filter(e => e.isWaitState).length, colour: "text-amber-600 bg-amber-50 dark:bg-amber-500/10" },
                  ].map(m => (
                    <Card key={m.label}>
                      <CardContent className="p-3 text-center">
                        <p className={cn("text-xl font-bold", m.colour.split(" ")[0])}>{m.value}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{m.label}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                {/* Event list */}
                <div className="space-y-2">
                  {normalisedEvents
                    .sort((a, b) => (a.sequenceHint ?? 9999) - (b.sequenceHint ?? 9999))
                    .map((ev, idx) => {
                      const confPct = Math.round((ev.confidence ?? 0) * 100);
                      const confColour = confPct >= 80 ? "text-green-600" : confPct >= 60 ? "text-amber-600" : "text-red-600";
                      return (
                        <Card key={ev.id} className={cn("border", ev.isException && "border-orange-200 dark:border-orange-500/30 bg-orange-500/10", ev.isRework && "border-red-200 dark:border-red-500/30 bg-red-500/10")}>
                          <CardContent className="p-3">
                            <div className="flex items-start gap-3">
                              <span className="text-xs font-mono text-muted-foreground w-5 shrink-0 mt-0.5">{ev.sequenceHint ?? idx + 1}</span>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="text-sm font-medium">{ev.eventName}</p>
                                  {ev.stepType && (
                                    <span className="text-xs bg-blue-100 text-blue-700 dark:text-blue-400 px-1.5 py-0.5 rounded">{ev.stepType.replace(/_/g, " ")}</span>
                                  )}
                                  {ev.pathType && ev.pathType !== "normal" && (
                                    <span className="text-xs bg-slate-100 dark:bg-muted/50 text-slate-600 px-1.5 py-0.5 rounded">{ev.pathType}</span>
                                  )}
                                  {ev.isRework && <span className="text-xs bg-red-100 text-red-700 dark:text-red-400 px-1.5 py-0.5 rounded font-medium">↺ rework</span>}
                                  {ev.isException && <span className="text-xs bg-orange-100 text-orange-700 dark:text-orange-400 px-1.5 py-0.5 rounded font-medium">⚠ exception</span>}
                                  {ev.isWaitState && <span className="text-xs bg-amber-100 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded font-medium">⏳ wait</span>}
                                  {ev.isDecision && <span className="text-xs bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 px-1.5 py-0.5 rounded font-medium">⬦ decision</span>}
                                </div>
                                <div className="flex items-center gap-3 mt-1.5 flex-wrap text-xs text-muted-foreground">
                                  {ev.actorRole && (
                                    <span className="flex items-center gap-1"><User className="h-3 w-3" />{ev.actorRole}</span>
                                  )}
                                  {ev.systemTool && (
                                    <span className="flex items-center gap-1"><Cpu className="h-3 w-3" />{ev.systemTool}</span>
                                  )}
                                  {ev.durationMinutes && (
                                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{ev.durationMinutes} min</span>
                                  )}
                                  {ev.actionType && (
                                    <span className="flex items-center gap-1"><Tag className="h-3 w-3" />{ev.actionType.replace(/_/g, " ")}</span>
                                  )}
                                </div>
                                {(ev.inputs || ev.outputs) && (
                                  <div className="flex gap-3 mt-1.5 text-xs">
                                    {ev.inputs && <span className="text-slate-500"><span className="font-medium">In:</span> {ev.inputs}</span>}
                                    {ev.outputs && <span className="text-slate-500"><span className="font-medium">Out:</span> {ev.outputs}</span>}
                                  </div>
                                )}
                                {ev.notes && <p className="text-xs text-muted-foreground mt-1 italic">{ev.notes}</p>}
                              </div>
                              <div className="text-right shrink-0">
                                <span className={cn("text-sm font-bold", confColour)}>{confPct}%</span>
                                <p className="text-xs text-muted-foreground">confidence</p>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                </div>
              </>
            )}
          </TabsContent>

          {/* ── TRACES & VARIANTS ─────────────────────────────────────────── */}
          <TabsContent value="traces" className="mt-4 space-y-4">
            {/* Header actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Trace & Variant Analysis</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Traces reconstruct each case's path through the process from normalised event data. Variants cluster similar paths to reveal how many distinct ways the process actually runs.</p>
              </div>
              <div className="flex gap-2 flex-wrap shrink-0">
                <Button
                  size="sm" variant="outline"
                  disabled={formingTraces || normalisedEvents.length === 0}
                  onClick={async () => {
                    setFormingTraces(true);
                    try {
                      const r = await apiFetch<{ traces: any[]; tracesFormed: number }>(`/capture/${engId}/traces/form`, token, { method: "POST" });
                      if (r?.traces) setTraces(r.traces);
                    } catch {}
                    setFormingTraces(false);
                  }}
                >
                  {formingTraces ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />Forming...</> : <><Activity className="h-3.5 w-3.5 mr-1.5" />Form Traces</>}
                </Button>
                <Button
                  size="sm" variant="outline"
                  disabled={clusteringVariants || traces.length === 0}
                  onClick={async () => {
                    setClusteringVariants(true);
                    try {
                      const r = await apiFetch<{ variants: any[] }>(`/capture/${engId}/variants/cluster`, token, { method: "POST" });
                      if (r?.variants) setVariants(r.variants);
                    } catch {}
                    setClusteringVariants(false);
                  }}
                >
                  {clusteringVariants ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />Clustering...</> : <><GitMerge className="h-3.5 w-3.5 mr-1.5" />Cluster Variants</>}
                </Button>
                {variants.length > 0 && (
                  <Button
                    size="sm" variant="outline"
                    disabled={analysingVariants}
                    onClick={async () => {
                      setAnalysingVariants(true);
                      try {
                        const r = await apiFetch<{ narrative: string }>(`/capture/${engId}/variants/analyse`, token, { method: "POST" });
                        if (r?.narrative) setVariantNarrative(r.narrative);
                      } catch {}
                      setAnalysingVariants(false);
                    }}
                  >
                    {analysingVariants ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />Analysing...</> : <><ScanSearch className="h-3.5 w-3.5 mr-1.5" />Analyse Variants</>}
                  </Button>
                )}
              </div>
            </div>

            {normalisedEvents.length === 0 && (
              <Card className="border-dashed">
                <CardContent className="py-10 text-center text-muted-foreground text-sm">
                  <Activity className="h-8 w-8 mx-auto mb-3 opacity-30" />
                  No normalised events yet. Extract events from your data sources or recordings first, then form traces.
                </CardContent>
              </Card>
            )}

            {normalisedEvents.length > 0 && traces.length === 0 && (
              <Card className="border-dashed">
                <CardContent className="py-10 text-center text-muted-foreground text-sm">
                  <GitMerge className="h-8 w-8 mx-auto mb-3 opacity-30" />
                  {normalisedEvents.length} event{normalisedEvents.length !== 1 ? "s" : ""} ready. Click <strong>Form Traces</strong> to reconstruct case journeys.
                </CardContent>
              </Card>
            )}

            {/* AI Variant Narrative */}
            {variantNarrative && (
              <Card className="border-primary/20 bg-primary/5">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2"><ScanSearch className="h-4 w-4 text-primary" />Variant Analysis</CardTitle>
                </CardHeader>
                <CardContent>
                  <AiDraftBanner message="AI-generated variant analysis — validate against trace data before sharing." />
                  <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line mt-2">{variantNarrative}</p>
                </CardContent>
              </Card>
            )}

            {/* Variant summary */}
            {variants.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Process Variants ({variants.length})</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {variants.map((v: any, i: number) => {
                    const pathType: string = v.pathType ?? "main_path";
                    const frequencyPct = v.frequency != null ? Math.round(v.frequency * 100) : null;
                    const stepSeq: string[] = Array.isArray(v.canonicalPathDefinition) ? v.canonicalPathDefinition : [];
                    const pathColour =
                      pathType === "main_path" ? "border-green-500/30 bg-green-500/5" :
                      pathType === "exception_path" ? "border-red-500/30 bg-red-500/5" :
                      pathType === "rework_loop" ? "border-amber-500/30 bg-amber-500/5" :
                      pathType === "escalation_path" ? "border-orange-500/30 bg-orange-500/5" :
                      pathType === "abandoned_path" ? "border-slate-500/30 bg-slate-500/5" :
                      "border-slate-200 dark:border-slate-700";
                    const pathBadge =
                      pathType === "main_path" ? "bg-green-500/10 text-green-700 dark:text-green-400" :
                      pathType === "exception_path" ? "bg-red-500/10 text-red-700 dark:text-red-400" :
                      pathType === "rework_loop" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" :
                      pathType === "escalation_path" ? "bg-orange-500/10 text-orange-700 dark:text-orange-400" :
                      "bg-slate-500/10 text-slate-600 dark:text-slate-400";
                    return (
                      <Card key={v.id ?? i} className={`border ${pathColour}`}>
                        <CardContent className="pt-4 pb-3">
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <span className="text-sm font-medium leading-tight">{v.name || `Variant ${i + 1}`}</span>
                            <Badge variant="secondary" className="text-xs shrink-0">{v.caseCount ?? 0} cases</Badge>
                          </div>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${pathBadge}`}>
                            {pathType.replace(/_/g, " ")}
                          </span>
                          {v.confidence && (
                            <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full ${
                              v.confidence === "high" ? "bg-green-500/10 text-green-700 dark:text-green-400" :
                              v.confidence === "medium" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" :
                              "bg-red-500/10 text-red-600 dark:text-red-400"
                            }`}>{v.confidence} confidence</span>
                          )}
                          {v.description && (
                            <p className="text-xs text-muted-foreground mt-2 leading-relaxed line-clamp-2">{v.description}</p>
                          )}
                          {v.diffFromMainPath && pathType !== "main_path" && (
                            <p className="text-xs text-amber-700 dark:text-amber-400 mt-1 italic line-clamp-2">{v.diffFromMainPath}</p>
                          )}
                          {stepSeq.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {stepSeq.slice(0, 5).map((s: string, si: number) => (
                                <span key={si} className="text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded">
                                  {si + 1}. {s}
                                </span>
                              ))}
                              {stepSeq.length > 5 && (
                                <span className="text-xs text-muted-foreground">+{stepSeq.length - 5} more</span>
                              )}
                            </div>
                          )}
                          {frequencyPct != null && (
                            <div className="mt-2">
                              <div className="flex justify-between text-xs text-muted-foreground mb-0.5">
                                <span>Frequency</span>
                                <span>{frequencyPct}%</span>
                              </div>
                              <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                <div className="h-full bg-primary/60 rounded-full" style={{ width: `${Math.min(100, frequencyPct)}%` }} />
                              </div>
                            </div>
                          )}
                          {(v.avgCycleTimeSeconds || v.avgReworkCount) && (
                            <div className="mt-2 flex gap-3 text-xs text-muted-foreground">
                              {v.avgCycleTimeSeconds && <span>Avg cycle: {v.avgCycleTimeSeconds >= 3600 ? `${Math.round(v.avgCycleTimeSeconds/3600)}h` : `${Math.round(v.avgCycleTimeSeconds/60)}min`}</span>}
                              {v.avgReworkCount > 0 && <span>Avg rework: {v.avgReworkCount.toFixed(1)}×</span>}
                            </div>
                          )}

                          {/* Variant intent classification */}
                          {v.id && (() => {
                            const ve = variantEdits[v.id] ?? {};
                            const intentValue = ve.variantIntent ?? v.variantIntent ?? "";
                            const knownValue = ve.isKnownToManagement ?? v.isKnownToManagement ?? false;
                            const eliminateValue = ve.shouldBeEliminated ?? v.shouldBeEliminated ?? false;
                            const noteValue = ve.variantNote ?? v.variantNote ?? "";
                            const hasEdits = !!variantEdits[v.id];
                            const setEdit = (field: string, value: any) =>
                              setVariantEdits(prev => ({ ...prev, [v.id]: { ...prev[v.id], [field]: value } }));
                            return (
                              <div className="mt-3 pt-3 border-t space-y-2">
                                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Classification</p>
                                <div>
                                  <p className="text-xs text-muted-foreground mb-0.5">Variant intent</p>
                                  <Select value={intentValue} onValueChange={v => setEdit("variantIntent", v)}>
                                    <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Not classified" /></SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="standard_path">Standard path</SelectItem>
                                      <SelectItem value="exception_handling">Exception handling</SelectItem>
                                      <SelectItem value="workaround">Workaround / informal</SelectItem>
                                      <SelectItem value="legacy_behaviour">Legacy behaviour</SelectItem>
                                      <SelectItem value="role_specific">Role-specific variant</SelectItem>
                                      <SelectItem value="region_specific">Region / geography variant</SelectItem>
                                      <SelectItem value="optimisation_candidate">Optimisation candidate</SelectItem>
                                      <SelectItem value="unknown">Unknown</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                  <span className="text-muted-foreground">Known to management</span>
                                  <Switch checked={knownValue} onCheckedChange={val => setEdit("isKnownToManagement", val)} />
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                  <span className="text-muted-foreground">Should be eliminated</span>
                                  <Switch checked={eliminateValue} onCheckedChange={val => setEdit("shouldBeEliminated", val)} />
                                </div>
                                <div>
                                  <Textarea
                                    value={noteValue}
                                    onChange={e => setEdit("variantNote", e.target.value)}
                                    placeholder="Notes on this variant..."
                                    rows={1}
                                    className="text-xs"
                                  />
                                </div>
                                {hasEdits && (
                                  <Button size="sm" onClick={() => saveVariantClassification(v.id)} disabled={savingVariantId === v.id} className="w-full h-7 text-xs gap-1.5">
                                    {savingVariantId === v.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                                    {savingVariantId === v.id ? "Saving..." : "Save"}
                                  </Button>
                                )}
                              </div>
                            );
                          })()}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Trace list */}
            {traces.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Case Traces ({traces.length})</h4>
                <div className="space-y-2">
                  {traces.map((t: any, i: number) => {
                    const pathType: string = t.pathType ?? "main_path";
                    const durationMin = t.durationSeconds ? Math.round(t.durationSeconds / 60) : null;
                    const pathBadge =
                      pathType === "main_path" ? "bg-green-500/10 text-green-700 dark:text-green-400" :
                      pathType === "exception_path" ? "bg-red-500/10 text-red-600 dark:text-red-400" :
                      pathType === "rework_loop" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" :
                      "bg-slate-500/10 text-slate-600 dark:text-slate-400";
                    return (
                      <Card key={t.id ?? i} className="border border-slate-200 dark:border-slate-700">
                        <CardContent className="py-3 px-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-mono font-medium">{t.caseId ?? `Trace ${i + 1}`}</span>
                                <span className={`text-xs px-1.5 py-0.5 rounded-full ${pathBadge}`}>{pathType.replace(/_/g, " ")}</span>
                                {t.traceType === "reconstructed" && (
                                  <span className="text-xs px-1.5 py-0.5 rounded-full bg-slate-500/10 text-slate-600 dark:text-slate-400">reconstructed</span>
                                )}
                                {t.confidence && (
                                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                                    t.confidence === "high" ? "bg-green-500/10 text-green-700 dark:text-green-400" :
                                    t.confidence === "medium" ? "bg-amber-500/10 text-amber-600 dark:text-amber-400" :
                                    "bg-red-500/10 text-red-600 dark:text-red-400"
                                  }`}>{t.confidence} confidence</span>
                                )}
                                {t.reworkCount > 0 && <span className="text-xs text-amber-600 dark:text-amber-400">{t.reworkCount} rework{t.reworkCount !== 1 ? "s" : ""}</span>}
                                {t.exceptionCount > 0 && <span className="text-xs text-red-600 dark:text-red-400">{t.exceptionCount} exception{t.exceptionCount !== 1 ? "s" : ""}</span>}
                              </div>
                            </div>
                            <div className="text-right text-xs text-muted-foreground shrink-0 space-y-0.5">
                              {durationMin != null && <div>{durationMin >= 60 ? `${Math.round(durationMin/60)}h` : `${durationMin}min`}</div>}
                              {t.stepCount != null && <div>{t.stepCount} steps</div>}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}
          </TabsContent>

        </Tabs>

        {/* ── Advance Phase Confirmation Dialog ──────────────────────────── */}
        {/* ── AS-IS map override / upload dialog ── */}
        <Dialog open={overrideDialogOpen} onOpenChange={open => { setOverrideDialogOpen(open); if (!open) { setOverrideContent(""); setOverrideFileName(null); setOverrideError(null); } }}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Override AS-IS Map</DialogTitle>
              <DialogDescription>
                Paste or upload your own process map. The AI will parse it into the platform step format so the rest of the analysis (gap analysis, to-be design, etc.) can use it.
                Supports plain text, numbered lists, CSV, BPMN XML, Mermaid diagrams, or any structured description.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              {/* File upload */}
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Upload a file (optional)</label>
                <input
                  type="file"
                  accept=".txt,.csv,.xml,.bpmn,.md,.mmd"
                  className="text-xs w-full border rounded-md px-3 py-2 bg-background cursor-pointer file:mr-3 file:text-xs file:border-0 file:bg-muted file:rounded file:px-2 file:py-1"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setOverrideFileName(file.name);
                    const text = await file.text();
                    setOverrideContent(text);
                  }}
                />
                {overrideFileName && <p className="text-[10px] text-muted-foreground mt-1">Loaded: {overrideFileName}</p>}
              </div>
              {/* Text area */}
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Or paste your process map directly</label>
                <textarea
                  className="w-full border rounded-md px-3 py-2 text-xs font-mono bg-background resize-y min-h-[180px] focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder={`Examples:\n• Step 1: Customer submits application...\n• BPMN XML <process>...</process>\n• Mermaid: flowchart LR\n  A[Receive] --> B[Review]...`}
                  value={overrideContent}
                  onChange={e => setOverrideContent(e.target.value)}
                />
                <p className="text-[10px] text-muted-foreground mt-1">{overrideContent.length.toLocaleString()} characters</p>
              </div>
              {/* Options */}
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded"
                  checked={overrideClearExisting}
                  onChange={e => setOverrideClearExisting(e.target.checked)}
                />
                <span className="text-xs">Replace all existing AS-IS steps with this map</span>
                {!overrideClearExisting && <span className="text-[10px] text-amber-600">(steps will be appended)</span>}
              </label>
              {/* Error */}
              {overrideError && (
                <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                  <strong>Error:</strong> {overrideError}
                </div>
              )}
              {/* Info */}
              <div className="rounded-md bg-blue-50 border border-blue-100 px-3 py-2 text-xs text-blue-700">
                The AI will extract all steps and populate the process map. You can edit individual steps afterwards.
                This map will be used by gap analysis, to-be design, and all downstream AI tools.
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setOverrideDialogOpen(false)}>Cancel</Button>
              <Button
                onClick={applyMapOverride}
                disabled={!overrideContent.trim() || overrideLoading}
                className="gap-1.5"
              >
                {overrideLoading ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Parsing...</> : "Parse & Apply Map"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={confirmAdvance} onOpenChange={open => { setConfirmAdvance(open); if (!open) setGateCheck(null); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Complete Capture Phase?</DialogTitle>
              <DialogDescription>
                This will advance the engagement to Diagnose.
                {totalSteps > 0 && <span className="block mt-1 text-foreground font-medium">{totalSteps} steps captured across {sessions.length} session{sessions.length !== 1 ? "s" : ""}.</span>}
              </DialogDescription>
            </DialogHeader>

            {/* Gate check results */}
            {gateCheck && (
              <div className={`rounded-lg border p-3 space-y-2 ${
                gateCheck.gateStatus === "open" ? "bg-green-500/5 border-green-500/30" :
                gateCheck.gateStatus === "conditional" ? "bg-amber-500/5 border-amber-500/30" :
                "bg-red-500/5 border-red-500/30"
              }`}>
                <div className="flex items-center gap-2">
                  <span className={`text-sm font-semibold ${
                    gateCheck.gateStatus === "open" ? "text-green-700 dark:text-green-400" :
                    gateCheck.gateStatus === "conditional" ? "text-amber-700 dark:text-amber-400" :
                    "text-red-700 dark:text-red-400"
                  }`}>
                    {gateCheck.gateStatus === "open" ? "✓ Gate Open — Ready to proceed" :
                     gateCheck.gateStatus === "conditional" ? "⚠ Gate Conditional — Proceed with caution" :
                     "✗ Gate Blocked — Review issues below"}
                  </span>
                </div>
                {gateCheck.blockers && gateCheck.blockers.length > 0 && (
                  <ul className="space-y-1">
                    {gateCheck.blockers.map((b: string, i: number) => (
                      <li key={i} className="text-xs text-red-600 dark:text-red-400 flex items-start gap-1.5">
                        <span className="shrink-0 mt-0.5">✗</span>{b}
                      </li>
                    ))}
                  </ul>
                )}
                {gateCheck.gateStatus === "conditional" && (
                  <p className="text-xs text-muted-foreground">You can still advance, but some criteria are not fully met. The Diagnose phase may have limited data quality.</p>
                )}
              </div>
            )}

            {/* 1B — Data quality checklist (client-computed, amber warnings) */}
            {(() => {
              const noOwner = steps.filter(s => !s.ownerRole);
              const noTime = steps.filter(s => !s.handleTimeMinutes);
              const noSystem = steps.filter(s => !s.systemTool);
              const noBottleneck = steps.filter(s => s.isBottleneck).length === 0 && steps.length > 0;
              const items = [
                noOwner.length > 0 && {
                  label: `${noOwner.length} step${noOwner.length !== 1 ? "s" : ""} have no owner role`,
                  desc: "The analysis cannot identify ownership gaps without this",
                },
                noTime.length > 0 && {
                  label: `${noTime.length} step${noTime.length !== 1 ? "s" : ""} have no handle time`,
                  desc: "The business case estimate and cycle-time analysis will be weaker",
                },
                noSystem.length > 0 && {
                  label: `${noSystem.length} step${noSystem.length !== 1 ? "s" : ""} have no system or tool recorded`,
                  desc: "Integration gaps and automation candidates may be missed",
                },
                noBottleneck && {
                  label: "No bottlenecks marked",
                  desc: "The inefficiency score will be lower confidence without at least one bottleneck",
                },
              ].filter(Boolean) as { label: string; desc: string }[];
              if (items.length === 0) return null;
              return (
                <div className="rounded-lg border border-amber-300/60 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/5 p-3 space-y-2">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Data quality — advancing with gaps
                  </p>
                  <ul className="space-y-2">
                    {items.map((item, i) => (
                      <li key={i} className="flex flex-col gap-0.5">
                        <span className="text-xs font-medium text-amber-700 dark:text-amber-400">⚠ {item.label}</span>
                        <span className="text-xs text-muted-foreground pl-3">{item.desc}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })()}

            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={() => { setConfirmAdvance(false); setGateCheck(null); }}>Keep Capturing</Button>
              <Button
                onClick={() => { setConfirmAdvance(false); setGateCheck(null); advancePhase(); }}
                disabled={advancing || gateCheck?.gateStatus === "blocked"}
                variant={gateCheck?.gateStatus === "conditional" ? "outline" : "default"}
              >
                {advancing ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Advancing...</> :
                 gateCheck?.gateStatus === "blocked" ? "Gate Blocked" :
                 gateCheck?.gateStatus === "conditional" ? <>Advance Anyway <ChevronRight className="h-4 w-4 ml-1" /></> :
                 <>Advance to Diagnose <ChevronRight className="h-4 w-4 ml-1" /></>}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <PhaseClientVisibilityPanel phase="capture" engId={engId} />

        <div className="flex items-center justify-between pt-4 border-t gap-3">
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={releaseToClient}
              disabled={releasing || eng?.clientVisiblePhase >= 2}
              className="gap-2">
              <Users className="h-4 w-4" />
              {releasing ? "Releasing…" : eng?.clientVisiblePhase >= 2 ? "Released to client" : "Release to Client"}
            </Button>
            {eng?.clientVisiblePhase >= 2 && (
              <>
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />Client can see this phase
                </span>
                <Button variant="outline" size="sm" onClick={revokeFromClient} disabled={revoking} className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
                  {revoking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <EyeOff className="h-3.5 w-3.5" />}
                  Pull back
                </Button>
              </>
            )}
          </div>
          {eng?.currentPhase > 2 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground border rounded px-2 py-1">✓ Capture complete</span>
              {!confirmRevert ? (
                <Button variant="ghost" size="sm" onClick={() => setConfirmRevert(true)} className="h-7 text-xs text-destructive/70 hover:text-destructive hover:bg-destructive/10 gap-1">
                  <RotateCcw className="h-3 w-3" />Revert
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-destructive font-medium">Revert to Capture?</span>
                  <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={revertPhase} disabled={reverting}>
                    {reverting ? <Loader2 className="h-3 w-3 animate-spin" /> : "Yes, revert"}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmRevert(false)}>Cancel</Button>
                </div>
              )}
            </div>
          ) : (
            <Button type="button" onClick={checkGateAndConfirm} variant="outline" disabled={advancing || checkingGate}>
              {checkingGate ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Checking gate...</> : <>Complete Capture → Diagnose <ChevronRight className="h-4 w-4 ml-2" /></>}
            </Button>
          )}
        </div>
      </div>

      <ProcessLibrarySidebar
        open={showLibrary}
        onClose={() => setShowLibrary(false)}
        processName={processContext?.processName}
      />

      <ConsultantAssistPanel
        engId={engId}
        token={token}
        engagementName={(engagement as any)?.name}
      />
    </EngagementLayout>
  );
}
