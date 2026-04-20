import { useState, useEffect } from "react";
import { useParams } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { EngagementLayout } from "@/components/EngagementLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Pencil, Trash2, Clock, PoundSterling, CheckCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const PHASES = ["Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];

interface TimeEntry {
  id: number;
  engagementId: number;
  userId: number;
  date: string;
  hours: string;
  description: string;
  phase: string | null;
  billable: boolean;
  createdAt: string;
}

interface TimeSummary {
  totalHours: number;
  billableHours: number;
  byPhase: { phase: string; hours: number }[];
  hourlyRate: number | null;
  estimatedRevenue: number | null;
}

export default function TimePage() {
  const { engId } = useParams();
  const engagementId = parseInt(engId!, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [summary, setSummary] = useState<TimeSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [quotedFee, setQuotedFee] = useState<number | null>(null);
  const [quotedFeeInput, setQuotedFeeInput] = useState("");
  const [savingFee, setSavingFee] = useState(false);

  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [hours, setHours] = useState("");
  const [description, setDescription] = useState("");
  const [phase, setPhase] = useState<string>("__none__");
  const [billable, setBillable] = useState(true);
  const [saving, setSaving] = useState(false);

  const [editDate, setEditDate] = useState("");
  const [editHours, setEditHours] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPhase, setEditPhase] = useState("__none__");
  const [editBillable, setEditBillable] = useState(true);
  const [editSaving, setEditSaving] = useState(false);

  const load = async () => {
    try {
      const [e, s, eng] = await Promise.all([
        apiFetch<TimeEntry[]>(`/engagements/${engagementId}/time-entries`, token),
        apiFetch<TimeSummary>(`/engagements/${engagementId}/time-summary`, token),
        apiFetch<any>(`/engagements/${engagementId}`, token),
      ]);
      setEntries(e);
      setSummary(s);
      const fee = eng?.quotedFee ?? null;
      setQuotedFee(fee);
      setQuotedFeeInput(fee != null ? String(Math.round(fee / 100)) : "");
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  };

  const saveQuotedFee = async () => {
    const val = quotedFeeInput.trim() === "" ? null : parseInt(quotedFeeInput, 10);
    if (val !== null && (isNaN(val) || val <= 0)) {
      toast({ title: "Enter a valid fee amount", variant: "destructive" }); return;
    }
    setSavingFee(true);
    try {
      await apiFetch(`/engagements/${engagementId}`, token, {
        method: "PATCH",
        body: JSON.stringify({ quotedFee: val !== null ? val * 100 : null }),
      });
      setQuotedFee(val !== null ? val * 100 : null);
      toast({ title: "Quoted fee saved" });
    } catch (err: any) {
      toast({ title: "Failed to save fee", description: err.message, variant: "destructive" });
    } finally {
      setSavingFee(false);
    }
  };

  useEffect(() => { load(); }, [engagementId, token]);

  const handleAdd = async () => {
    if (!hours || !description.trim()) {
      toast({ title: "Date, hours and description are required", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/engagements/${engagementId}/time-entries`, token, {
        method: "POST",
        body: JSON.stringify({ date, hours: parseFloat(hours), description, phase: phase === "__none__" ? null : phase, billable }),
      });
      setHours(""); setDescription(""); setPhase("__none__"); setBillable(true);
      await load();
      toast({ title: "Time entry logged" });
    } catch (err: any) {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (e: TimeEntry) => {
    setEditingId(e.id);
    setEditDate(e.date);
    setEditHours(e.hours);
    setEditDescription(e.description);
    setEditPhase(e.phase ?? "__none__");
    setEditBillable(e.billable);
  };

  const saveEdit = async (id: number) => {
    setEditSaving(true);
    try {
      await apiFetch(`/time-entries/${id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ date: editDate, hours: parseFloat(editHours), description: editDescription, phase: editPhase === "__none__" ? null : editPhase, billable: editBillable }),
      });
      setEditingId(null);
      await load();
      toast({ title: "Entry updated" });
    } catch (err: any) {
      toast({ title: "Failed to update", description: err.message, variant: "destructive" });
    } finally {
      setEditSaving(false);
    }
  };

  const deleteEntry = async (id: number) => {
    try {
      await apiFetch(`/time-entries/${id}`, token, { method: "DELETE" });
      await load();
      toast({ title: "Entry deleted" });
    } catch (err: any) {
      toast({ title: "Failed to delete", description: err.message, variant: "destructive" });
    }
  };

  const maxPhaseHours = summary ? Math.max(...(summary.byPhase.map(p => p.hours)), 0.1) : 1;

  return (
    <EngagementLayout engagementId={engagementId} phaseName="Time Tracking" phaseKey="time">
      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground py-12 justify-center">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Financials card */}
          {(() => {
            const hourlyRatePence = summary?.hourlyRate != null ? summary.hourlyRate * 100 : null;
            const timeAtRatePence = hourlyRatePence != null && summary != null ? Math.round(summary.billableHours * hourlyRatePence) : null;
            const margin = quotedFee != null && timeAtRatePence != null && quotedFee > 0
              ? Math.round(((quotedFee - timeAtRatePence) / quotedFee) * 100)
              : null;
            const marginColor = margin == null ? "" : margin >= 40 ? "bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-300" : margin >= 20 ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300" : "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300";
            const marginLabel = margin == null ? "" : margin >= 40 ? "Healthy" : margin >= 20 ? "Watch" : "At risk";
            return (
              <Card className="border-2">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <PoundSterling className="h-4 w-4 text-amber-600" /> Financials
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-4 items-end">
                    <div className="flex-1 min-w-40">
                      <label className="text-xs text-muted-foreground mb-1 block">Quoted fee (£)</label>
                      <div className="flex gap-2">
                        <Input
                          type="number"
                          placeholder="e.g. 8500"
                          value={quotedFeeInput}
                          onChange={e => setQuotedFeeInput(e.target.value)}
                          className="max-w-40"
                        />
                        <Button size="sm" variant="outline" onClick={saveQuotedFee} disabled={savingFee}>
                          {savingFee ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
                        </Button>
                      </div>
                    </div>
                    {timeAtRatePence != null && (
                      <div className="shrink-0">
                        <p className="text-xs text-muted-foreground mb-0.5">Time cost</p>
                        <p className="font-semibold text-sm">£{(timeAtRatePence / 100).toLocaleString("en-GB", { minimumFractionDigits: 0 })}</p>
                      </div>
                    )}
                    {margin != null && (
                      <div className="shrink-0">
                        <p className="text-xs text-muted-foreground mb-0.5">Implied margin</p>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-lg">{margin}%</p>
                          <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", marginColor)}>{marginLabel}</span>
                        </div>
                      </div>
                    )}
                  </div>
                  {quotedFee == null ? (
                    <p className="text-xs text-amber-600 dark:text-amber-400">Set a quoted fee to track margin</p>
                  ) : timeAtRatePence == null ? (
                    <p className="text-xs text-muted-foreground">Set your hourly rate in Settings to calculate margin</p>
                  ) : null}
                  <p className="text-xs text-muted-foreground border-t pt-2">Internal estimate based on logged hours and your hourly rate. Not visible to clients.</p>
                </CardContent>
              </Card>
            );
          })()}

          {/* Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-blue-100 dark:bg-blue-500/10 flex items-center justify-center">
                    <Clock className="h-4.5 w-4.5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Total Hours</p>
                    <p className="text-2xl font-bold">{summary?.totalHours ?? 0}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-green-100 dark:bg-green-500/10 flex items-center justify-center">
                    <CheckCircle className="h-4.5 w-4.5 text-green-600 dark:text-green-400" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Billable Hours</p>
                    <p className="text-2xl font-bold">{summary?.billableHours ?? 0}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-amber-100 dark:bg-amber-500/10 flex items-center justify-center">
                    <PoundSterling className="h-4.5 w-4.5 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Est. Revenue</p>
                    <p className="text-2xl font-bold">
                      {summary?.estimatedRevenue != null
                        ? `£${summary.estimatedRevenue.toLocaleString("en-GB", { minimumFractionDigits: 0 })}`
                        : summary?.hourlyRate == null
                        ? <span className="text-sm text-muted-foreground">Set rate in Settings</span>
                        : "—"}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* By phase bar */}
          {summary && summary.byPhase.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Hours by Phase</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {summary.byPhase.map(p => (
                  <div key={p.phase} className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground w-24 shrink-0 truncate">{p.phase}</span>
                    <div className="flex-1 bg-muted rounded-full h-2">
                      <div
                        className="bg-primary rounded-full h-2 transition-all"
                        style={{ width: `${(p.hours / maxPhaseHours) * 100}%` }}
                      />
                    </div>
                    <span className="text-xs font-medium w-12 text-right">{p.hours}h</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Log time form */}
            <Card className="lg:col-span-1">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Log Time</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Date</Label>
                  <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="text-sm" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Hours</Label>
                  <Input type="number" step="0.25" min="0.25" max="24" value={hours} onChange={e => setHours(e.target.value)} placeholder="e.g. 2.5" className="text-sm" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Description</Label>
                  <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="What did you work on?" rows={2} className="text-sm resize-none" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Phase (optional)</Label>
                  <Select value={phase} onValueChange={setPhase}>
                    <SelectTrigger className="text-sm">
                      <SelectValue placeholder="Select phase..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Unallocated</SelectItem>
                      {PHASES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={billable} onCheckedChange={setBillable} />
                  <Label className="text-xs">Billable</Label>
                </div>
                <Button className="w-full" onClick={handleAdd} disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Log Entry
                </Button>
              </CardContent>
            </Card>

            {/* Entries table */}
            <div className="lg:col-span-2 space-y-2">
              {entries.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center text-muted-foreground">
                    <Clock className="h-10 w-10 mx-auto mb-3 opacity-20" />
                    <p className="font-medium">No time entries yet</p>
                    <p className="text-sm mt-1">Use the form to log your first entry.</p>
                  </CardContent>
                </Card>
              ) : entries.map(entry => (
                <Card key={entry.id} className="overflow-hidden">
                  {editingId === entry.id ? (
                    <CardContent className="py-3 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-xs">Date</Label>
                          <Input type="date" value={editDate} onChange={e => setEditDate(e.target.value)} className="text-sm mt-0.5" />
                        </div>
                        <div>
                          <Label className="text-xs">Hours</Label>
                          <Input type="number" step="0.25" value={editHours} onChange={e => setEditHours(e.target.value)} className="text-sm mt-0.5" />
                        </div>
                      </div>
                      <div>
                        <Label className="text-xs">Description</Label>
                        <Textarea value={editDescription} onChange={e => setEditDescription(e.target.value)} rows={2} className="text-sm mt-0.5 resize-none" />
                      </div>
                      <div className="grid grid-cols-2 gap-2 items-end">
                        <div>
                          <Label className="text-xs">Phase</Label>
                          <Select value={editPhase} onValueChange={setEditPhase}>
                            <SelectTrigger className="text-sm mt-0.5">
                              <SelectValue placeholder="Unallocated" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">Unallocated</SelectItem>
                              {PHASES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="flex items-center gap-2 pb-0.5">
                          <Switch checked={editBillable} onCheckedChange={setEditBillable} />
                          <Label className="text-xs">Billable</Label>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => saveEdit(entry.id)} disabled={editSaving}>
                          {editSaving && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}Save
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>Cancel</Button>
                      </div>
                    </CardContent>
                  ) : (
                    <CardContent className="py-3 flex items-start gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs text-muted-foreground">{entry.date}</span>
                          <span className="text-xs font-semibold text-primary">{entry.hours}h</span>
                          {entry.phase && <span className="text-xs bg-muted px-1.5 py-0.5 rounded">{entry.phase}</span>}
                          {!entry.billable && <span className="text-xs bg-amber-100 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded">Non-billable</span>}
                        </div>
                        <p className="text-sm mt-1 text-muted-foreground">{entry.description}</p>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <Button size="sm" variant="ghost" onClick={() => startEdit(entry)} className="h-7 w-7 p-0">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => deleteEntry(entry.id)} className="h-7 w-7 p-0 text-destructive hover:text-destructive">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </CardContent>
                  )}
                </Card>
              ))}
            </div>
          </div>
        </div>
      )}
    </EngagementLayout>
  );
}
