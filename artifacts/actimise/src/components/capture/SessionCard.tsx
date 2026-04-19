import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Mic, Pencil, Trash2, Sparkles, ChevronDown, ChevronUp, CheckSquare, Square, Save, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Session } from "@/types/capture";

export function SessionCard({
  session, onUpdate, onDelete, stepCount, isActive, onActivate, onStartRecording,
  onGenerateAgenda, onSaveOutcome, generatingAgenda,
}: {
  session: Session; onUpdate: (s: Partial<Session>) => void; onDelete: () => void; stepCount: number;
  isActive: boolean; onActivate: () => void; onStartRecording: () => void;
  onGenerateAgenda?: () => Promise<void>;
  onSaveOutcome?: (outcome: string, missing: string) => Promise<void>;
  generatingAgenda?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(session);
  const [showOutcome, setShowOutcome] = useState(false);
  const [outcomeText, setOutcomeText] = useState(session.outcomeSummary ?? "");
  const [missingText, setMissingText] = useState(session.missingAfterSession ?? "");
  const [savingOutcome, setSavingOutcome] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});

  const TYPE_ICONS: Record<string, string> = { audio: "🎙️", screen: "🖥️", "screen+audio": "🖥️🎙️", manual: "✍️", multi: "👥", screen_recording: "🖥️", hybrid: "🖥️🎙️" };

  const agendaList: string[] = (() => {
    if (!session.agendaItems) return [];
    try { return JSON.parse(session.agendaItems); } catch { return session.agendaItems.split("\n").filter(Boolean); }
  })();

  const handleSaveOutcome = async () => {
    if (!onSaveOutcome) return;
    setSavingOutcome(true);
    try { await onSaveOutcome(outcomeText, missingText); } finally { setSavingOutcome(false); }
  };

  return (
    <div className={cn("border rounded-lg p-3 space-y-2 transition-all cursor-pointer", isActive ? "ring-2 ring-primary border-primary bg-primary/5" : "hover:border-muted-foreground/30")} onClick={onActivate}>
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-base">{TYPE_ICONS[session.type] ?? "📁"}</span>
            <p className="font-medium text-sm truncate">{session.name}</p>
            {isActive && <Badge className="text-xs bg-primary/20 text-primary border-primary/30 shrink-0">Active</Badge>}
            {session.outcomeSummary && <Badge variant="outline" className="text-xs text-green-700 dark:text-green-400 border-green-300 dark:border-green-500/30 shrink-0">✓ Outcome saved</Badge>}
          </div>
          {session.processAreaFocus && <p className="text-xs text-muted-foreground mt-0.5 truncate">{session.processAreaFocus}</p>}
          {session.recordedByName && <p className="text-xs text-muted-foreground">By: {session.recordedByName}</p>}
          <div className="flex gap-2 mt-1 flex-wrap">
            <Badge variant="secondary" className="text-xs">{stepCount} steps</Badge>
            <Badge variant="outline" className="text-xs capitalize">{session.status}</Badge>
            {agendaList.length > 0 && <Badge variant="secondary" className="text-xs">{agendaList.length} agenda items</Badge>}
          </div>
        </div>
        <div className="flex gap-1 ml-2 shrink-0" onClick={e => e.stopPropagation()}>
          <button type="button" onClick={e => { e.stopPropagation(); onStartRecording(); }} title="Record for this session" className="h-7 px-2 flex items-center gap-1 text-xs rounded hover:bg-green-100 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-500/30">
            <Mic className="h-3 w-3" />Record
          </button>
          {onGenerateAgenda && (
            <button type="button" onClick={e => { e.stopPropagation(); onGenerateAgenda(); }} disabled={generatingAgenda}
              title="Generate session agenda" className="h-7 px-2 flex items-center gap-1 text-xs rounded hover:bg-violet-100 text-violet-700 dark:text-violet-400 border border-violet-200 dark:border-violet-500/30 disabled:opacity-50">
              {generatingAgenda ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
              Agenda
            </button>
          )}
          <button type="button" onClick={e => { e.stopPropagation(); setShowOutcome(v => !v); }} title="Session outcome"
            className={cn("h-7 w-7 flex items-center justify-center rounded border text-muted-foreground",
              showOutcome ? "bg-blue-50 border-blue-200 text-blue-600" : "hover:bg-muted border-transparent")}>
            {showOutcome ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
          <button type="button" onClick={e => { e.stopPropagation(); setDraft(session); setEditing(!editing); }} className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground">
            <Pencil className="h-3 w-3" />
          </button>
          <button type="button" onClick={e => { e.stopPropagation(); onDelete(); }} className="h-7 w-7 flex items-center justify-center rounded hover:bg-red-100 text-red-500">
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Agenda checklist */}
      {agendaList.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t" onClick={e => e.stopPropagation()}>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Session Agenda</p>
          {agendaList.map((item, idx) => (
            <button key={idx} type="button"
              onClick={() => setCheckedItems(p => ({ ...p, [idx]: !p[idx] }))}
              className="flex items-start gap-2 w-full text-left group">
              {checkedItems[idx]
                ? <CheckSquare className="h-3.5 w-3.5 text-green-600 dark:text-green-400 shrink-0 mt-0.5" />
                : <Square className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5 group-hover:text-foreground" />}
              <span className={cn("text-xs leading-tight", checkedItems[idx] ? "line-through text-muted-foreground" : "text-foreground")}>{item}</span>
            </button>
          ))}
        </div>
      )}

      {/* Outcome panel */}
      {showOutcome && (
        <div className="space-y-2 pt-2 border-t" onClick={e => e.stopPropagation()}>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Session Outcome</p>
          <div>
            <p className="text-xs text-muted-foreground mb-0.5">What was captured / confirmed in this session?</p>
            <Textarea
              value={outcomeText}
              onChange={e => setOutcomeText(e.target.value)}
              placeholder="e.g. Confirmed the invoice receipt sub-process. Captured 12 steps including 3 exception paths."
              rows={2}
              className="text-xs"
            />
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-0.5">What's still missing or needs follow-up?</p>
            <Textarea
              value={missingText}
              onChange={e => setMissingText(e.target.value)}
              placeholder="e.g. Didn't cover the escalation path. No timing data for the approval step yet."
              rows={2}
              className="text-xs"
            />
          </div>
          <Button type="button" size="sm" onClick={handleSaveOutcome} disabled={savingOutcome} className="gap-1.5">
            {savingOutcome ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {savingOutcome ? "Saving..." : "Save Outcome"}
          </Button>
        </div>
      )}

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
