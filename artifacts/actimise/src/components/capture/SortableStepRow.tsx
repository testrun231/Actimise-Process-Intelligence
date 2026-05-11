import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  GripVertical, ChevronDown, ChevronUp, Pencil, Scissors, Sparkles, Trash2,
  HelpCircle, AlertTriangle, CheckCircle2, Brain, Info, Flag, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Step, Session } from "@/types/capture";
import { BPMN_LABELS, STEP_CLASS_COLORS } from "@/types/capture";

export function SortableStepRow({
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
  const [showEvidence, setShowEvidence] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeNote, setDisputeNote] = useState(step.classificationDisputeNote ?? "");

  const session = sessions.find(s => s.id === step.captureSessionId);

  const saveEdit = () => { onUpdate(draft); setEditing(false); };
  const quickFacts = [
    { label: "Path", value: (step as any).pathLabel },
    { label: "Owner", value: step.ownerRole },
    { label: "System", value: step.systemTool },
    { label: "Swimlane", value: step.swimlane },
    { label: "Handle time", value: step.handleTimeMinutes != null ? `${step.handleTimeMinutes} min` : null },
    { label: "Frequency", value: step.frequency },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));

  return (
    <div ref={setNodeRef} style={style} className={cn(
      "border rounded-lg bg-white dark:bg-card transition-shadow",
      isDragging && "shadow-xl",
      step.stepType === "decision" && "border-orange-300 dark:border-orange-500/50 bg-orange-50/30 dark:bg-orange-500/5",
      (step as any).isParallelTrack && "border-dashed border-purple-300 dark:border-purple-500/50 bg-purple-50/20 dark:bg-purple-500/5",
      (step as any).terminatesPath && "border-b-2",
    )}>
      {/* Step header */}
      <div className="flex items-start gap-2 p-3">
        <button {...attributes} {...listeners} className="flex-shrink-0 mt-0.5 text-muted-foreground/40 hover:text-muted-foreground cursor-grab active:cursor-grabbing">
          <GripVertical className="h-4 w-4" />
        </button>

        <div className="flex-shrink-0 flex flex-col items-center gap-0.5">
          {(step as any).pathLabel && (
            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 whitespace-nowrap max-w-[80px] truncate" title={(step as any).pathLabel}>
              ↳ {(step as any).pathLabel}
            </span>
          )}
          {(step as any).isParallelTrack && (
            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 whitespace-nowrap">
              ⟳ Parallel
            </span>
          )}
          <div className={cn(
            "w-6 h-6 rounded-full text-xs flex items-center justify-center font-bold",
            step.stepType === "decision"
              ? "bg-orange-100 dark:bg-orange-500/20 text-orange-700 dark:text-orange-300"
              : (step as any).isParallelTrack
              ? "bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300"
              : "bg-primary/10 text-primary"
          )}>
            {step.stepType === "decision" ? "◇" : step.sortOrder + 1}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm leading-tight break-words">{step.stepName}</p>
              {step.description && !isExpanded && (
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed whitespace-pre-wrap break-words">{step.description}</p>
              )}
              {!isExpanded && quickFacts.length > 0 && (
                <div className="mt-2 grid gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 sm:grid-cols-2 xl:grid-cols-4">
                  {quickFacts.map(fact => (
                    <div key={fact.label} className="min-w-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-muted/30">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{fact.label}</span>
                      <span className="block truncate font-medium" title={fact.value}>{fact.value}</span>
                    </div>
                  ))}
                </div>
              )}
              {!isExpanded && step.exceptions && (
                <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                  <span className="font-semibold">Exceptions: </span>
                  <span className="break-words">{step.exceptions}</span>
                </div>
              )}
              {!isExpanded && step.painPoints && (
                <div className="mt-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
                  <span className="font-semibold">Pain observed: </span>
                  <span className="break-words">{step.painPoints}</span>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {/* Evidence status — always shown */}
                {(() => {
                  const ES_COLORS: Record<string, string> = {
                    observed: "bg-green-100 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-500/30",
                    transcript_supported: "bg-blue-100 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/30",
                    confirmed: "bg-green-100 text-green-800 dark:text-green-300 border border-green-300 font-semibold",
                    inferred: "bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30",
                    mentioned_not_shown: "bg-amber-100 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30",
                    contradicted: "bg-red-100 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-500/30",
                    missing: "bg-slate-100 dark:bg-muted/50 text-slate-600 border border-slate-300 dark:border-slate-600",
                  };
                  const es = step.evidenceStatus ?? "inferred";
                  const label = es === "transcript_supported" ? "Transcript" : es === "mentioned_not_shown" ? "Mentioned" : es.charAt(0).toUpperCase() + es.slice(1);
                  return <span className={cn("text-xs px-1.5 py-0.5 rounded font-medium", ES_COLORS[es] ?? ES_COLORS.inferred)}>{label}</span>;
                })()}
                {/* AI branch confidence badge — shown on decision/gateway steps and branch path steps */}
                {(step.stepType === "decision" || (step as any).pathLabel) && step.confidenceScore != null && (() => {
                  const pct = Math.round(step.confidenceScore * 100);
                  const colorCls = pct >= 80
                    ? "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                    : pct >= 55
                    ? "bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30"
                    : "bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30";
                  const icon = pct >= 80 ? "✓" : pct >= 55 ? "~" : "?";
                  const tooltip = step.stepType === "decision"
                    ? `AI branch inference confidence: ${pct}%`
                    : `AI confidence this step is on the "${(step as any).pathLabel}" branch: ${pct}%`;
                  return (
                    <span className={cn("text-xs px-1.5 py-0.5 rounded font-medium flex items-center gap-0.5", colorCls)} title={tooltip}>
                      <Brain className="h-2.5 w-2.5" />
                      {icon} {pct}%
                    </span>
                  );
                })()}
                {/* Path type */}
                {step.pathType && step.pathType !== "normal" && (() => {
                  const PT_COLORS: Record<string, string> = {
                    exception: "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-500/30", rework: "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30",
                    decision: "bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-500/30", wait: "bg-slate-50 dark:bg-muted/30 text-slate-600 border border-slate-300 dark:border-slate-600",
                    handoff: "bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-400 border border-teal-200",
                  };
                  return <span className={cn("text-xs px-1.5 py-0.5 rounded capitalize", PT_COLORS[step.pathType] ?? "bg-slate-100 dark:bg-muted/50 text-slate-600")}>{step.pathType}</span>;
                })()}
                {step.stepClass && (
                  <span className={cn("text-xs px-1.5 py-0.5 rounded font-medium", STEP_CLASS_COLORS[step.stepClass] ?? "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300")}>
                    {step.stepClass}
                  </span>
                )}
                {step.bpmnElementType && (
                  <span className="text-xs px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-mono">
                    {BPMN_LABELS[step.bpmnElementType] ?? step.bpmnElementType}
                  </span>
                )}
                {step.actionType && <span className="text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-muted/50 text-slate-600 capitalize">{step.actionType.replace("_", " ")}</span>}
                {step.objectType && step.objectType !== "process_step" && (() => {
                  const OT_MAP: Record<string, { label: string; cls: string }> = {
                    issue_signal:       { label: "Issue", cls: "bg-red-100 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-500/30" },
                    change_observation: { label: "Change", cls: "bg-sky-100 text-sky-700 border border-sky-200" },
                    stakeholder_note:   { label: "Stakeholder", cls: "bg-purple-100 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-500/30" },
                    process_label:      { label: "Label", cls: "bg-slate-100 dark:bg-muted/50 text-slate-600 border border-slate-300 dark:border-slate-600" },
                    evidence_fragment:  { label: "Fragment", cls: "bg-orange-100 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-500/30" },
                    unknown:            { label: "Unknown", cls: "bg-gray-100 text-gray-500" },
                  };
                  const ot = OT_MAP[step.objectType];
                  return ot ? <span title={step.classificationReason ?? undefined} className={cn("text-xs px-1.5 py-0.5 rounded font-medium", ot.cls)}>{ot.label}</span> : null;
                })()}
                {step.duplicateArtefactFlag && <span title="Possible duplicate artefact from import" className="text-xs px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-500/30">≈ Dup</span>}
                {step.objectTypeConfidence != null && step.objectTypeConfidence < 0.65 && <span title={`Classification confidence: ${Math.round((step.objectTypeConfidence ?? 0) * 100)}%`} className="text-xs px-1.5 py-0.5 rounded bg-yellow-100 text-yellow-700 border border-yellow-200">⚠ Low conf.</span>}
                {step.isBottleneck && <span className="text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:text-red-400">⚠ Bottleneck</span>}
                {step.ownershipBottleneck && <span className="text-xs px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:text-purple-400">P Ownership bottleneck</span>}
                {step.evidenceGapFlag && <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 dark:text-gray-400 border border-dashed border-gray-400">? Evidence gap</span>}
                {step.isRework && <span className="text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:text-amber-400">↩ Rework</span>}
                {step.isAutomationCandidate && <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:text-blue-400">⚡ Automate</span>}
                {step.stepType === "decision" && step.branchLabels && (
                  <span title={`Primary: "${step.branchLabels.primary}" | Alternate: "${step.branchLabels.alternate}"`}
                    className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-600/30 font-medium">
                    ⬦ {step.branchLabels.primary} / {step.branchLabels.alternate}
                  </span>
                )}
                {step.stepType === "decision" && !step.branchLabels && (
                  <span className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-600/30">
                    ⬦ Decision
                  </span>
                )}
                {step.aiGenerated && <span className="text-xs px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300">✦ AI</span>}
                {step.classificationDisputed && <span title={step.classificationDisputeNote ?? "Classification disputed"} className="text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-500/30 font-medium">⚑ Disputed</span>}
                {(step as any).clientNotes && <span title={(step as any).clientNotes} className="text-xs px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 font-medium">💬 Client note</span>}
                {session && <span className="text-xs px-1.5 py-0.5 rounded bg-green-100 text-green-700 dark:text-green-400">📁 {session.name}</span>}
                {step.teamName && <span className="text-xs px-1.5 py-0.5 rounded bg-teal-100 text-teal-700 dark:text-teal-400">{step.teamName}</span>}
                {step.assignedUserName && <span className="text-xs px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-700">👤 {step.assignedUserName}</span>}
              </div>
            </div>

            <div className="flex items-center justify-end gap-1 flex-shrink-0 flex-wrap sm:flex-nowrap">
              <button onClick={() => onRefine(step)} title="AI Refine" className="h-7 w-7 flex items-center justify-center rounded hover:bg-violet-100 text-violet-600">
                <Sparkles className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => onSplit(step)} title="Split step" className="h-7 w-7 flex items-center justify-center rounded hover:bg-orange-100 text-orange-600">
                <Scissors className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => { setDraft(step); setEditing(!editing); }} title="Edit" className="h-7 w-7 flex items-center justify-center rounded hover:bg-blue-100 text-blue-600">
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setShowEvidence(v => !v)}
                title="Why this step exists"
                className={cn("h-7 w-7 flex items-center justify-center rounded transition-colors",
                  showEvidence ? "bg-blue-100 text-blue-600" : "hover:bg-blue-50 text-muted-foreground hover:text-blue-600")}
              >
                <HelpCircle className="h-3.5 w-3.5" />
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
        const confColor = confLabel === "high" ? "text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30"
          : confLabel === "medium" ? "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30"
          : confLabel === "low" ? "text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30"
          : "text-slate-600 bg-slate-50 dark:bg-muted/30 border-slate-200 dark:border-slate-700";
        const statusColor: Record<string, string> = {
          confirmed: "bg-green-100 text-green-800 dark:text-green-300 border-green-200 dark:border-green-500/30",
          inferred: "bg-violet-100 dark:bg-violet-900/30 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-500/30",
          needs_review: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
          missing: "bg-red-100 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30",
        };
        const status = step.stepStatus ?? "confirmed";
        return (
          <div className="px-4 pb-4 pl-11 border-t pt-3 space-y-3">
            {/* Evidence card */}
            <div className="rounded-lg border bg-slate-50 dark:bg-muted/30 p-3">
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
                <div className="mt-2.5 p-2 bg-red-50 dark:bg-red-500/10 border border-red-100 dark:border-red-500/20 rounded">
                  <p className="text-xs font-medium text-red-700 dark:text-red-400 mb-0.5">Pain observed</p>
                  <p className="text-xs text-red-700 dark:text-red-400">{step.painPoints}</p>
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
            {/* Client note */}
            {(step as any).clientNotes && (
              <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 dark:bg-blue-500/10 dark:border-blue-500/30 px-3 py-2">
                <Info className="h-3.5 w-3.5 text-blue-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 mb-0.5">Client note</p>
                  <p className="text-xs text-blue-800 dark:text-blue-300 leading-relaxed">{(step as any).clientNotes}</p>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Evidence trust panel — shown when the "Why?" button is active */}
      {showEvidence && (() => {
        const es = step.evidenceStatus ?? "inferred";
        const confScore = step.confidenceScore ?? null;
        const confPct = confScore !== null ? Math.round(confScore * 100) : null;
        const confLabel = confPct === null ? null : confPct >= 75 ? "high" : confPct >= 40 ? "medium" : "low";

        const ES_META: Record<string, { label: string; desc: string; color: string }> = {
          observed:            { label: "Observed",           desc: "Directly seen or recorded in captured sessions.", color: "text-green-700 bg-green-50 border-green-200 dark:text-green-400 dark:bg-green-500/10 dark:border-green-500/30" },
          confirmed:           { label: "Confirmed",          desc: "Verified and agreed by a participant or reviewer.", color: "text-green-800 bg-green-50 border-green-300 dark:text-green-300 dark:bg-green-500/10" },
          transcript_supported:{ label: "Transcript-backed",  desc: "Mentioned explicitly in a captured transcript.", color: "text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-400 dark:bg-blue-500/10 dark:border-blue-500/30" },
          mentioned_not_shown: { label: "Mentioned only",     desc: "Referenced verbally but not directly demonstrated.", color: "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-500/10 dark:border-amber-500/30" },
          inferred:            { label: "Inferred",           desc: "Derived by AI from surrounding context — not directly evidenced.", color: "text-violet-700 bg-violet-50 border-violet-200 dark:text-violet-400 dark:bg-violet-500/10" },
          contradicted:        { label: "Contradicted",       desc: "Conflicting evidence exists. Review before relying on this step.", color: "text-red-700 bg-red-50 border-red-200 dark:text-red-400 dark:bg-red-500/10 dark:border-red-500/30" },
          missing:             { label: "Unconfirmed",        desc: "No clear evidence found. This step may be a gap or assumption.", color: "text-slate-600 bg-slate-50 border-slate-300 dark:bg-muted/30 dark:border-slate-600" },
        };

        const esMeta = ES_META[es] ?? ES_META.inferred;

        const OT_LABELS: Record<string, string> = {
          process_step:        "Process step",
          issue_signal:        "Issue / pain point",
          change_observation:  "Change observation",
          stakeholder_note:    "Stakeholder note",
          process_label:       "Process label",
          evidence_fragment:   "Evidence fragment",
          unknown:             "Unknown / unclassified",
        };

        return (
          <div className="border-t bg-slate-50/70 dark:bg-muted/20 px-4 py-3 pl-11 space-y-3">
            <div className="flex items-center gap-2 mb-1">
              <HelpCircle className="h-3.5 w-3.5 text-blue-500 shrink-0" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Why this step exists</p>
            </div>

            {/* Evidence status */}
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Evidence</p>
              <div className={cn("inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded border font-medium", esMeta.color)}>
                {es === "observed" || es === "confirmed" ? <CheckCircle2 className="h-3 w-3" /> :
                 es === "contradicted" ? <AlertTriangle className="h-3 w-3" /> :
                 es === "inferred" ? <Brain className="h-3 w-3" /> :
                 <Info className="h-3 w-3" />}
                {esMeta.label}
              </div>
              <p className="text-xs text-muted-foreground">{esMeta.desc}</p>
            </div>

            {/* Confidence score */}
            {confPct !== null && (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Confidence</p>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={cn("h-full rounded-full transition-all", confLabel === "high" ? "bg-green-500" : confLabel === "medium" ? "bg-amber-500" : "bg-red-400")}
                      style={{ width: `${confPct}%` }}
                    />
                  </div>
                  <span className={cn("text-xs font-medium tabular-nums", confLabel === "high" ? "text-green-700 dark:text-green-400" : confLabel === "medium" ? "text-amber-700 dark:text-amber-400" : "text-red-700 dark:text-red-400")}>
                    {confPct}%
                  </span>
                </div>
              </div>
            )}

            {/* Classification reason */}
            {step.classificationReason && (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Classification reasoning</p>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{step.classificationReason}</p>
              </div>
            )}

            {/* Dispute classification */}
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Classification dispute</p>
              {step.classificationDisputed ? (
                <div className="rounded border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-2 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Flag className="h-3 w-3 text-red-600 dark:text-red-400" />
                      <p className="text-xs font-semibold text-red-700 dark:text-red-400">Classification disputed</p>
                    </div>
                    <button onClick={() => onUpdate({ ...step, classificationDisputed: false, classificationDisputeNote: null })}
                      className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5">
                      <X className="h-3 w-3" />Clear
                    </button>
                  </div>
                  {step.classificationDisputeNote && <p className="text-xs text-red-700 dark:text-red-400 italic">{step.classificationDisputeNote}</p>}
                </div>
              ) : (
                !disputeOpen ? (
                  <button onClick={() => setDisputeOpen(true)}
                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-red-600 dark:hover:text-red-400 transition-colors">
                    <Flag className="h-3 w-3" />Dispute this classification
                  </button>
                ) : (
                  <div className="space-y-1.5 rounded border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-2">
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-400">Why do you disagree? (optional)</p>
                    <Textarea
                      value={disputeNote}
                      onChange={e => setDisputeNote(e.target.value)}
                      placeholder="e.g. This is a process step, not an issue signal — it happens every time."
                      rows={2}
                      className="text-xs"
                    />
                    <div className="flex gap-1.5">
                      <button onClick={() => { onUpdate({ ...step, classificationDisputed: true, classificationDisputeNote: disputeNote || null }); setDisputeOpen(false); }}
                        className="text-xs px-2 py-1 rounded bg-red-600 text-white hover:bg-red-700 font-medium">
                        Flag as Disputed
                      </button>
                      <button onClick={() => setDisputeOpen(false)}
                        className="text-xs px-2 py-1 rounded border hover:bg-muted text-muted-foreground">
                        Cancel
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>

            {/* Object type */}
            {step.objectType && step.objectType !== "process_step" && (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Classified as</p>
                <p className="text-xs font-medium">{OT_LABELS[step.objectType] ?? step.objectType}</p>
                {step.objectTypeConfidence !== null && step.objectTypeConfidence !== undefined && (
                  <p className="text-xs text-muted-foreground">Object classification confidence: {Math.round((step.objectTypeConfidence ?? 0) * 100)}%</p>
                )}
              </div>
            )}

            {/* Linked sources */}
            {step.linkedSourceIds && step.linkedSourceIds.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Source references</p>
                <p className="text-xs text-slate-700 dark:text-slate-300">{step.linkedSourceIds.length} linked evidence source{step.linkedSourceIds.length !== 1 ? "s" : ""}</p>
              </div>
            )}

            {/* Conflicts */}
            {es === "contradicted" && (
              <div className="rounded border border-red-200 bg-red-50 dark:bg-red-500/10 dark:border-red-500/30 p-2.5 space-y-1">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
                  <p className="text-xs font-semibold text-red-700 dark:text-red-400">Conflicting evidence</p>
                </div>
                <p className="text-xs text-red-600 dark:text-red-400">Evidence sources disagree on this step. Review the source material before treating this as confirmed.</p>
              </div>
            )}

            {/* Low confidence warning */}
            {confPct !== null && confPct < 40 && es !== "contradicted" && (
              <div className="rounded border border-amber-200 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 p-2.5">
                <p className="text-xs text-amber-700 dark:text-amber-400">Low confidence — this step is likely inferred from sparse signals. Treat with caution or gather more evidence before presenting.</p>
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
            <div className="col-span-2">
              <Label className="text-xs">Gateway Type</Label>
              <Select value={draft.gatewayType ?? "none"} onValueChange={v => setDraft(d => ({ ...d, gatewayType: v === "none" ? null : v }))}>
                <SelectTrigger className="text-sm mt-0.5"><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None (not a gateway)</SelectItem>
                  <SelectItem value="XOR">XOR — Exclusive (one path)</SelectItem>
                  <SelectItem value="OR">OR — Inclusive (one or more)</SelectItem>
                  <SelectItem value="AND">AND — Parallel (all paths)</SelectItem>
                </SelectContent>
              </Select>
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
            <div className="col-span-2 grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Path Label <span className="text-muted-foreground font-normal">(branch condition leading to this step)</span></Label>
                <Input
                  value={(draft as any).pathLabel ?? ""}
                  onChange={e => setDraft(d => ({ ...d, pathLabel: e.target.value || null } as any))}
                  className="text-sm mt-0.5"
                  placeholder="e.g. Escalate to call, Resolved in writing"
                />
              </div>
              <div className="flex flex-col gap-2 justify-end">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={Boolean((draft as any).isParallelTrack)}
                    onCheckedChange={v => setDraft(d => ({ ...d, isParallelTrack: v } as any))}
                  />
                  <Label className="text-xs">Parallel track <span className="text-muted-foreground font-normal">(runs concurrently, not sequentially)</span></Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={Boolean((draft as any).terminatesPath)}
                    onCheckedChange={v => setDraft(d => ({ ...d, terminatesPath: v } as any))}
                  />
                  <Label className="text-xs">Terminates branch <span className="text-muted-foreground font-normal">(end of this path only)</span></Label>
                </div>
              </div>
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

