import { useState, useEffect } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Users, Briefcase, Clock, TrendingUp, RefreshCw, Edit2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocation } from "wouter";

const PHASE_NAMES = ["", "Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];

interface ConsultantCapacity {
  id: number;
  name: string;
  email: string;
  role: string;
  weekStart: string;
  bookedHours: number;
  targetHours: number;
  status: "available" | "at_capacity" | "overloaded";
  activeEngagementCount: number;
  capacityId: number | null;
  capacityNotes: string | null;
  engagements: Array<{ id: number; title: string; currentPhase: number }>;
}

const STATUS_CONFIG = {
  available:   { label: "Available",   cls: "bg-green-100 text-green-700 dark:text-green-400 dark:bg-green-900/30", bar: "bg-green-500" },
  at_capacity: { label: "At Capacity", cls: "bg-amber-100 text-amber-700 dark:text-amber-400 dark:bg-amber-900/30", bar: "bg-amber-500" },
  overloaded:  { label: "Overloaded",  cls: "bg-red-100 text-red-700 dark:text-red-400 dark:bg-red-900/30",   bar: "bg-red-500" },
};

function CapacityBar({ booked, target }: { booked: number; target: number }) {
  const pct = target > 0 ? Math.min((booked / target) * 100, 120) : 0;
  const colour = pct >= 100 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-green-500";
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{booked.toFixed(1)}h booked</span>
        <span>{target}h target</span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div className={cn("h-full rounded-full transition-all", colour)} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
    </div>
  );
}

export default function TeamCapacityPage() {
  const { token, user } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const isAdmin = user?.role === "actimise_admin";

  const [consultants, setConsultants] = useState<ConsultantCapacity[]>([]);
  const [loading, setLoading] = useState(true);
  const [editTarget, setEditTarget] = useState<ConsultantCapacity | null>(null);
  const [newTarget, setNewTarget] = useState("40");
  const [newNotes, setNewNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Reassign dialog
  const [reassignEng, setReassignEng] = useState<{ id: number; title: string } | null>(null);
  const [reassignTo, setReassignTo] = useState("");
  const [reassigning, setReassigning] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<ConsultantCapacity[]>("/consultants/capacity", token);
      setConsultants(data);
    } catch (err: any) {
      toast({ title: "Failed to load capacity data", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleSaveTarget = async () => {
    if (!editTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/consultants/${editTarget.id}/capacity`, token, {
        method: "PATCH",
        body: JSON.stringify({ targetHours: parseFloat(newTarget), notes: newNotes }),
      });
      toast({ title: "Capacity updated" });
      setEditTarget(null);
      load();
    } catch (err: any) {
      toast({ title: "Failed to update capacity", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleReassign = async () => {
    if (!reassignEng || !reassignTo) return;
    setReassigning(true);
    try {
      await apiFetch(`/engagements/${reassignEng.id}/lead-consultant`, token, {
        method: "PATCH",
        body: JSON.stringify({ leadConsultantId: parseInt(reassignTo) }),
      });
      toast({ title: "Lead consultant reassigned" });
      setReassignEng(null);
      load();
    } catch (err: any) {
      toast({ title: "Failed to reassign", description: err.message, variant: "destructive" });
    } finally {
      setReassigning(false);
    }
  };

  return (
    <ConsoleLayout title="Team Capacity">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Team Capacity</h1>
            <p className="text-muted-foreground text-sm mt-0.5">Current week workload across the consultant team</p>
          </div>
          <Button variant="outline" onClick={load} className="gap-2">
            <RefreshCw className="h-4 w-4" />Refresh
          </Button>
        </div>

        {loading ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-56" />)}
          </div>
        ) : consultants.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">No consultants found.</CardContent></Card>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {consultants.map(c => {
              const sc = STATUS_CONFIG[c.status];
              return (
                <Card key={c.id} className="relative">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">{c.name}</CardTitle>
                        <CardDescription className="text-xs mt-0.5">{c.email}</CardDescription>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge className={cn("text-xs border-0", sc.cls)}>{sc.label}</Badge>
                        {isAdmin && (
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => {
                            setEditTarget(c);
                            setNewTarget(String(c.targetHours));
                            setNewNotes(c.capacityNotes ?? "");
                          }}>
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <CapacityBar booked={c.bookedHours} target={c.targetHours} />

                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-2 bg-muted/40 rounded-lg text-center">
                        <p className="text-lg font-bold">{c.activeEngagementCount}</p>
                        <p className="text-xs text-muted-foreground">Active Engagements</p>
                      </div>
                      <div className="p-2 bg-muted/40 rounded-lg text-center">
                        <p className="text-lg font-bold">{c.bookedHours.toFixed(1)}h</p>
                        <p className="text-xs text-muted-foreground">This Week</p>
                      </div>
                    </div>

                    {c.engagements.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Engagements</p>
                        {c.engagements.map(eng => (
                          <div key={eng.id} className="flex items-center justify-between py-1.5 border-b last:border-0 gap-2">
                            <button
                              className="text-xs font-medium text-left hover:underline truncate flex-1"
                              onClick={() => setLocation(`/console/engagement/${eng.id}/discovery`)}
                            >
                              {eng.title}
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Badge variant="outline" className="text-xs px-1.5">
                                {PHASE_NAMES[eng.currentPhase] ?? `Phase ${eng.currentPhase}`}
                              </Badge>
                              {isAdmin && (
                                <Button variant="ghost" size="sm" className="h-6 text-xs px-1"
                                  onClick={() => setReassignEng({ id: eng.id, title: eng.title })}>
                                  Reassign
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Target Hours Dialog */}
      <Dialog open={!!editTarget} onOpenChange={open => !open && setEditTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Set Capacity — {editTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>Target Hours This Week</Label>
              <Input className="mt-1.5" type="number" value={newTarget} onChange={e => setNewTarget(e.target.value)} min={1} max={80} />
            </div>
            <div>
              <Label>Notes (optional)</Label>
              <Input className="mt-1.5" value={newNotes} onChange={e => setNewNotes(e.target.value)} placeholder="e.g. On leave Thursday" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button onClick={handleSaveTarget} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reassign Lead Consultant Dialog */}
      <Dialog open={!!reassignEng} onOpenChange={open => !open && setReassignEng(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reassign Lead — {reassignEng?.title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <Label>New Lead Consultant</Label>
            <Select value={reassignTo} onValueChange={setReassignTo}>
              <SelectTrigger><SelectValue placeholder="Select consultant..." /></SelectTrigger>
              <SelectContent>
                {consultants.map(c => (
                  <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReassignEng(null)}>Cancel</Button>
            <Button onClick={handleReassign} disabled={reassigning || !reassignTo}>{reassigning ? "Saving..." : "Reassign"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConsoleLayout>
  );
}
