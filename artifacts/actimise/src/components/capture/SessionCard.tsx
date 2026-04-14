import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Mic, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Session } from "@/types/capture";

export function SessionCard({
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
          <button type="button" onClick={e => { e.stopPropagation(); onStartRecording(); }} title="Record for this session" className="h-7 px-2 flex items-center gap-1 text-xs rounded hover:bg-green-100 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-500/30">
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

