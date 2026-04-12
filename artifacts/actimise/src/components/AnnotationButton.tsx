import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { MessageSquarePlus, MessageSquare, Loader2, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Annotation {
  id: number;
  userId: number;
  userName: string;
  targetType: string;
  targetId: number;
  annotation: string;
  isClientVisible: boolean;
  createdAt: string;
}

interface Props {
  engId: number;
  targetType: "root_cause" | "recommendation" | "step" | "roadmap_item";
  targetId: number;
  className?: string;
}

export function AnnotationButton({ engId, targetType, targetId, className }: Props) {
  const { token, user } = useAuth();
  const { toast } = useToast();
  const isConsultant = user?.role === "actimise_admin" || user?.role === "actimise_consultant";

  const [allAnnotations, setAllAnnotations] = useState<Annotation[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [isVisible, setIsVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const myAnnotations = allAnnotations.filter(
    a => a.targetType === targetType && a.targetId === targetId
  );

  const loadAnnotations = async () => {
    if (!isConsultant) return;
    try {
      const data = await apiFetch<Annotation[]>(`/engagements/${engId}/annotations`, token);
      setAllAnnotations(data);
    } catch {}
  };

  useEffect(() => {
    if (open) loadAnnotations();
  }, [open]);

  const handleSave = async () => {
    if (!text.trim()) return;
    setSaving(true);
    try {
      if (editingId !== null) {
        const updated = await apiFetch<Annotation>(`/annotations/${editingId}`, token, {
          method: "PATCH",
          body: JSON.stringify({ annotation: text.trim(), isClientVisible: isVisible }),
        });
        setAllAnnotations(prev => prev.map(a => a.id === editingId ? updated : a));
        toast({ title: "Note updated" });
      } else {
        const created = await apiFetch<Annotation>(`/engagements/${engId}/annotations`, token, {
          method: "POST",
          body: JSON.stringify({ targetType, targetId, annotation: text.trim(), isClientVisible: isVisible }),
        });
        setAllAnnotations(prev => [...prev, created]);
        toast({ title: "Note saved" });
      }
      setText(""); setIsVisible(false); setEditingId(null);
    } catch (err: any) {
      toast({ title: "Failed to save note", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/annotations/${id}`, token, { method: "DELETE" });
      setAllAnnotations(prev => prev.filter(a => a.id !== id));
      toast({ title: "Note deleted" });
    } catch (err: any) {
      toast({ title: "Failed to delete", description: err.message, variant: "destructive" });
    }
  };

  const startEdit = (a: Annotation) => {
    setEditingId(a.id);
    setText(a.annotation);
    setIsVisible(a.isClientVisible);
  };

  if (!isConsultant) return null;

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className={cn("h-7 gap-1.5 text-xs text-muted-foreground hover:text-foreground", className)}
        onClick={() => setOpen(true)}
      >
        {myAnnotations.length > 0
          ? <><MessageSquare className="h-3.5 w-3.5" />{myAnnotations.length} note{myAnnotations.length !== 1 ? "s" : ""}</>
          : <><MessageSquarePlus className="h-3.5 w-3.5" />Add Note</>}
      </Button>

      <Dialog open={open} onOpenChange={o => { setOpen(o); if (!o) { setText(""); setIsVisible(false); setEditingId(null); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Consultant Notes</DialogTitle>
          </DialogHeader>

          {/* Existing notes */}
          {myAnnotations.length > 0 && (
            <div className="space-y-2 mb-2 max-h-48 overflow-y-auto">
              {myAnnotations.map(a => (
                <div key={a.id} className="p-3 border rounded-lg space-y-1.5 bg-muted/30">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm leading-relaxed">{a.annotation}</p>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => startEdit(a)}>
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => handleDelete(a.id)}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {a.isClientVisible && (
                      <Badge className="text-xs border-0 bg-blue-100 text-blue-700 dark:text-blue-400 dark:bg-blue-900/30">
                        Client visible
                      </Badge>
                    )}
                    <span className="text-xs text-muted-foreground">{new Date(a.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add / edit note */}
          <div className="space-y-3">
            <Textarea
              rows={3}
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder={editingId !== null ? "Edit note..." : "Add a professional note about this finding..."}
              className="text-sm"
            />
            <div className="flex items-center gap-2">
              <Switch id="visible" checked={isVisible} onCheckedChange={setIsVisible} />
              <Label htmlFor="visible" className="text-sm cursor-pointer">Visible to client</Label>
            </div>
          </div>

          <DialogFooter>
            {editingId !== null && (
              <Button variant="ghost" onClick={() => { setEditingId(null); setText(""); setIsVisible(false); }}>
                Cancel edit
              </Button>
            )}
            <Button variant="outline" onClick={() => setOpen(false)}>Close</Button>
            <Button onClick={handleSave} disabled={saving || !text.trim()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {editingId !== null ? "Update" : "Save Note"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// Portal-side: renders client-visible annotations
export function ClientAnnotations({ engId, targetType, targetId }: { engId: number; targetType: string; targetId: number }) {
  const { token } = useAuth();
  const [annotations, setAnnotations] = useState<Annotation[]>([]);

  useEffect(() => {
    apiFetch<Annotation[]>(`/engagements/${engId}/annotations/visible`, token)
      .then(data => setAnnotations(data.filter(a => a.targetType === targetType && a.targetId === targetId)))
      .catch(() => {});
  }, [engId, targetType, targetId]);

  if (annotations.length === 0) return null;

  return (
    <div className="space-y-2 mt-3">
      {annotations.map(a => (
        <div key={a.id} className="pl-3 border-l-2 border-primary/40 bg-primary/5 rounded-r-lg py-2 pr-3">
          <p className="text-sm italic">{a.annotation}</p>
          <p className="text-xs text-muted-foreground mt-1">
            Consultant note — {a.userName} · {new Date(a.createdAt).toLocaleDateString()}
          </p>
        </div>
      ))}
    </div>
  );
}
