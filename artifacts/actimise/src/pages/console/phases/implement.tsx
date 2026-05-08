import { useState, useEffect } from "react";
import { SmartNextStep } from "@/components/SmartNextStep";
import { TraceabilityPanel } from "@/components/TraceabilityPanel";
import { useGetImplement, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { PhaseClientVisibilityPanel } from "@/components/PhaseClientVisibilityPanel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  ChevronRight, CheckCircle2, Circle, Clock, AlertCircle, Plus, Zap, TrendingUp,
  Milestone, AlertTriangle, XCircle, Users, EyeOff, Loader2, CalendarDays, Pencil, Trash2, FileText,
  Sparkles, StickyNote, Activity, RotateCcw, UserCheck, Info,
} from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";
import { ConsultantAssistPanel } from "@/components/ConsultantAssistPanel";

interface Props { params: { engId: string } }

const STATUS_ICONS: Record<string, React.ReactNode> = {
  planned: <Circle className="h-4 w-4 text-muted-foreground" />,
  in_progress: <Clock className="h-4 w-4 text-blue-500" />,
  complete: <CheckCircle2 className="h-4 w-4 text-green-500" />,
  blocked: <AlertCircle className="h-4 w-4 text-red-500" />,
};

const STATUS_LABELS = ["planned", "in_progress", "complete", "blocked"];

const PRIORITY_COLORS: Record<string, string> = {
  low:      "bg-slate-100 text-slate-700 dark:text-slate-300 border-slate-200",
  medium:   "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30",
  high:     "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/30",
  critical: "bg-red-600 text-white border-red-600",
};

function toLocalDate(iso: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function thisMonday() {
  const d = new Date();
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return d.toISOString().split("T")[0];
}

export default function ImplementPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetImplement(engId);
  const { data: engagement } = useGetEngagement(engId);
  const [advancing, setAdvancing] = useState(false);
  const [gateError, setGateError] = useState<{ reasons: string[]; actions: string[] } | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [clientPreference, setClientPreference] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);

  // Issue dialog
  const [showIssueDialog, setShowIssueDialog] = useState(false);
  const [issueForm, setIssueForm] = useState({ title: "", description: "", owner: "", priority: "medium", assignee: "", dueDate: "" });
  const [savingIssue, setSavingIssue] = useState(false);

  // Resolve dialog
  const [resolvingIssue, setResolvingIssue] = useState<any | null>(null);
  const [resolveNote, setResolveNote] = useState("");
  const [savingResolve, setSavingResolve] = useState(false);

  // Weekly update dialog
  const [weeklyUpdates, setWeeklyUpdates] = useState<any[]>([]);
  const [showUpdateDialog, setShowUpdateDialog] = useState(false);
  const [updateForm, setUpdateForm] = useState({ weekStarting: thisMonday(), completedThisWeek: "", nextWeek: "", blockers: "" });
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [editingUpdate, setEditingUpdate] = useState<any | null>(null);
  const [draftingUpdate, setDraftingUpdate] = useState(false);
  // 6B — pending status note: when changing to blocked/complete ask for note
  const [pendingStatusNote, setPendingStatusNote] = useState<{ itemId: number; status: string; notes: string } | null>(null);

  // Add Task dialog
  const [showAddTask, setShowAddTask] = useState(false);
  const [addTaskPhase, setAddTaskPhase] = useState<string>("quick_wins");
  const [taskForm, setTaskForm] = useState({ description: "", owner: "", timeline: "", impactLevel: "medium" });
  const [savingTask, setSavingTask] = useState(false);

  // Edit task dialog
  const [editingTask, setEditingTask] = useState<any | null>(null);
  const [editTaskForm, setEditTaskForm] = useState({ description: "", owner: "", timeline: "", impactLevel: "medium", phase: "quick_wins" });
  const [savingEditTask, setSavingEditTask] = useState(false);

  useEffect(() => {
    apiFetch<any>(`/design/${engId}/selected-approach`, token)
      .then(r => {
        if (r?.selectedApproach) setSelectedApproach(r.selectedApproach as ApproachType);
        if (r?.clientApproachPreference) setClientPreference(r.clientApproachPreference as ApproachType);
      })
      .catch(() => {});
    apiFetch<any[]>(`/implement/${engId}/weekly-updates`, token)
      .then(r => setWeeklyUpdates(r ?? []))
      .catch(() => {});
  }, [engId, token]);

  const selectApproach = async (approach: ApproachType) => {
    setSavingApproach(true);
    try {
      await apiFetch(`/design/${engId}/selected-approach`, token, {
        method: "PATCH", body: JSON.stringify({ selectedApproach: approach }),
      });
      setSelectedApproach(approach);
    } catch (err: any) {
      toast({ title: "Failed to save approach", description: err.message, variant: "destructive" });
    } finally { setSavingApproach(false); }
  };

  const roadmap = (data as any)?.roadmap ?? [];
  const issues = (data as any)?.issues ?? [];
  const summary = (data as any)?.summary ?? { total: 0, complete: 0, inProgress: 0, planned: 0, blocked: 0, progress: 0 };

  // 6C — Implementation health score
  const healthScore = (() => {
    if (roadmap.length === 0 && issues.length === 0) return null;
    let score = 100;
    const blockedItems = roadmap.filter((r: any) => r.status === "blocked");
    score -= blockedItems.length * 15;
    const openIssues = issues.filter((i: any) => i.status === "open");
    openIssues.forEach((i: any) => {
      if (i.priority === "critical") score -= 20;
      else if (i.priority === "high") score -= 10;
      else if (i.priority === "medium") score -= 5;
    });
    // No weekly update in 7+ days
    if (weeklyUpdates.length > 0) {
      const latestDate = new Date(weeklyUpdates[0].weekStarting);
      const daysSince = Math.floor((Date.now() - latestDate.getTime()) / 86400000);
      if (daysSince >= 7) score -= 10;
    } else if (roadmap.length > 0) {
      score -= 10;
    }
    // Overdue: timeline has a date string that has passed and status != complete
    const now = new Date();
    roadmap.forEach((r: any) => {
      if (r.status === "complete") return;
      if (!r.timeline) return;
      const match = r.timeline.match(/(\d{4}-\d{2}-\d{2})/);
      if (match) {
        const deadline = new Date(match[1]);
        if (deadline < now) score -= 8;
      }
    });
    return Math.max(0, Math.min(100, score));
  })();
  const healthLabel = healthScore === null ? null : healthScore >= 80 ? "On track" : healthScore >= 50 ? "Needs attention" : "At risk";
  const healthColor = healthScore === null ? "" : healthScore >= 80 ? "text-green-600 dark:text-green-400" : healthScore >= 50 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400";
  const healthBg = healthScore === null ? "" : healthScore >= 80 ? "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30" : healthScore >= 50 ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" : "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30";

  const doUpdateStatus = async (itemId: number, status: string, notes?: string) => {
    setUpdatingId(itemId);
    try {
      await apiFetch(`/implement/${engId}/roadmap/${itemId}/status`, token, {
        method: "PATCH", body: JSON.stringify({ status, notes }),
      });
      setPendingStatusNote(null);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setUpdatingId(null); }
  };

  const handleStatusChange = (itemId: number, status: string) => {
    if (status === "blocked" || status === "complete") {
      setPendingStatusNote({ itemId, status, notes: "" });
    } else {
      doUpdateStatus(itemId, status);
    }
  };

  const draftUpdate = async () => {
    setDraftingUpdate(true);
    try {
      const draft = await apiFetch<{ completedThisWeek: string; nextWeek: string; blockers: string }>(
        `/implement/${engId}/weekly-updates/draft`, token, { method: "POST" }
      );
      setUpdateForm(f => ({
        ...f,
        completedThisWeek: draft.completedThisWeek || f.completedThisWeek,
        nextWeek: draft.nextWeek || f.nextWeek,
        blockers: draft.blockers || f.blockers,
      }));
      toast({ title: "Draft generated", description: "Review and edit before saving." });
    } catch (err: any) {
      toast({ title: "Draft failed", description: err.message, variant: "destructive" });
    } finally { setDraftingUpdate(false); }
  };

  const openIssueDialog = () => {
    setIssueForm({ title: "", description: "", owner: "", priority: "medium", assignee: "", dueDate: "" });
    setShowIssueDialog(true);
  };

  const saveIssue = async () => {
    if (!issueForm.title.trim()) return;
    setSavingIssue(true);
    try {
      await apiFetch(`/implement/${engId}/issues`, token, {
        method: "POST",
        body: JSON.stringify(issueForm),
      });
      toast({ title: "Issue logged" });
      setShowIssueDialog(false);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingIssue(false); }
  };

  const openResolve = (issue: any) => {
    setResolvingIssue(issue);
    setResolveNote(issue.resolutionNote ?? "");
  };

  const saveResolve = async () => {
    if (!resolvingIssue) return;
    setSavingResolve(true);
    try {
      await apiFetch(`/implement/${engId}/issues/${resolvingIssue.id}`, token, {
        method: "PATCH", body: JSON.stringify({ status: "resolved", resolutionNote: resolveNote }),
      });
      toast({ title: "Issue resolved" });
      setResolvingIssue(null);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingResolve(false); }
  };

  const reopenIssue = async (issue: any) => {
    try {
      await apiFetch(`/implement/${engId}/issues/${issue.id}`, token, {
        method: "PATCH", body: JSON.stringify({ status: "open" }),
      });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const deleteIssue = async (id: number) => {
    if (!confirm("Delete this issue?")) return;
    try {
      await apiFetch(`/implement/${engId}/issues/${id}`, token, { method: "DELETE" });
      await refetch();
    } catch { toast({ title: "Failed to delete", variant: "destructive" }); }
  };

  const openUpdateDialog = (existing?: any) => {
    if (existing) {
      setEditingUpdate(existing);
      setUpdateForm({ weekStarting: existing.weekStarting, completedThisWeek: existing.completedThisWeek ?? "", nextWeek: existing.nextWeek ?? "", blockers: existing.blockers ?? "" });
    } else {
      setEditingUpdate(null);
      setUpdateForm({ weekStarting: thisMonday(), completedThisWeek: "", nextWeek: "", blockers: "" });
    }
    setShowUpdateDialog(true);
  };

  const saveUpdate = async () => {
    if (!updateForm.weekStarting) return;
    setSavingUpdate(true);
    try {
      if (editingUpdate) {
        const updated = await apiFetch<any>(`/implement/${engId}/weekly-updates/${editingUpdate.id}`, token, {
          method: "PATCH", body: JSON.stringify(updateForm),
        });
        setWeeklyUpdates(prev => prev.map(u => u.id === updated.id ? updated : u));
      } else {
        const created = await apiFetch<any>(`/implement/${engId}/weekly-updates`, token, {
          method: "POST", body: JSON.stringify(updateForm),
        });
        setWeeklyUpdates(prev => [created, ...prev]);
      }
      toast({ title: editingUpdate ? "Update saved" : "Weekly update added" });
      setShowUpdateDialog(false);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingUpdate(false); }
  };

  const deleteUpdate = async (id: number) => {
    try {
      await apiFetch(`/implement/${engId}/weekly-updates/${id}`, token, { method: "DELETE" });
      setWeeklyUpdates(prev => prev.filter(u => u.id !== id));
    } catch { toast({ title: "Failed", variant: "destructive" }); }
  };

  const advancePhase = async (override = false) => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, {
        method: "POST", body: JSON.stringify({ override }),
      });
      setGateError(null);
      setLocation(`/console/engagement/${engId}/measure`);
    } catch (err: any) {
      if (err?.status === 422 && err?.data?.blocked) {
        setGateError({ reasons: err.data.reasons ?? [], actions: err.data.actions ?? [] });
      } else {
        toast({ title: "Failed", description: err.message, variant: "destructive" });
      }
    } finally { setAdvancing(false); }
  };

  const releaseToClient = async () => {
    setReleasing(true);
    try {
      await apiFetch(`/engagements/${engId}/release-phase-to-client`, token, { method: "POST" });
      toast({ title: "Phase released", description: "Implement phase is now visible to the client." });
      await refetch();
    } catch (err: any) {
      toast({ title: err.message || "Already released", variant: "destructive" });
    } finally { setReleasing(false); }
  };

  const [reverting, setReverting] = useState(false);
  const [confirmRevert, setConfirmRevert] = useState(false);
  const revertPhase = async () => {
    setReverting(true);
    try {
      await apiFetch(`/engagements/${engId}/revert-phase`, token, { method: "POST" });
      toast({ title: "Phase reverted", description: "Engagement moved back to Implement." });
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
      toast({ title: "Phase pulled back" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setRevoking(false); }
  };

  const openAddTask = (phase: string) => {
    setAddTaskPhase(phase);
    setTaskForm({ description: "", owner: "", timeline: "", impactLevel: "medium" });
    setShowAddTask(true);
  };

  const saveTask = async () => {
    if (!taskForm.description.trim()) return;
    setSavingTask(true);
    try {
      await apiFetch(`/implement/${engId}/roadmap`, token, {
        method: "POST",
        body: JSON.stringify({ ...taskForm, phase: addTaskPhase }),
      });
      toast({ title: "Task added" });
      setShowAddTask(false);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingTask(false); }
  };

  const openEditTask = (item: any) => {
    setEditingTask(item);
    setEditTaskForm({ description: item.description ?? "", owner: item.owner ?? "", timeline: item.timeline ?? "", impactLevel: item.impactLevel ?? "medium", phase: item.phase ?? "quick_wins" });
  };

  const saveEditTask = async () => {
    if (!editingTask || !editTaskForm.description.trim()) return;
    setSavingEditTask(true);
    try {
      await apiFetch(`/implement/${engId}/roadmap/${editingTask.id}`, token, {
        method: "PATCH",
        body: JSON.stringify(editTaskForm),
      });
      toast({ title: "Task updated" });
      setEditingTask(null);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingEditTask(false); }
  };

  const deleteRoadmapItem = async (id: number) => {
    if (!confirm("Remove this task?")) return;
    try {
      await apiFetch(`/implement/${engId}/roadmap/${id}`, token, { method: "DELETE" });
      await refetch();
    } catch { toast({ title: "Failed to delete", variant: "destructive" }); }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 7: Implement" phaseKey="implement">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const PHASE_CONFIG: Record<string, { label: string; sublabel: string; color: string; headerBg: string; icon: React.ReactNode }> = {
    quick_wins: {
      label: "Quick Wins", sublabel: "0–30 days", color: "border-l-emerald-500",
      headerBg: "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30",
      icon: <Zap className="h-4 w-4 text-emerald-600" />,
    },
    medium_term: {
      label: "Medium Term", sublabel: "1–3 months", color: "border-l-amber-500",
      headerBg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30",
      icon: <TrendingUp className="h-4 w-4 text-amber-600" />,
    },
    long_term: {
      label: "Long Term", sublabel: "3–6 months", color: "border-l-blue-500",
      headerBg: "bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30",
      icon: <Milestone className="h-4 w-4 text-blue-600" />,
    },
  };

  const byPhase = ["quick_wins", "medium_term", "long_term"].map(p => ({
    phase: p, config: PHASE_CONFIG[p],
    items: roadmap.filter((r: any) => r.phase === p),
    complete: roadmap.filter((r: any) => r.phase === p && r.status === "complete").length,
  }));

  const latestUpdate = weeklyUpdates[0];

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 7: Implement" phaseKey="implement">
      <div className="space-y-4">
        {/* ── Programme Approach ── */}
        <div className="space-y-2">
          <p className="text[11px] font-semibold uppercase tracking-wider text-muted-foreground px-0.5">Programme Approach</p>
          <ProgrammeApproach phase="implement" selectedApproach={selectedApproach} onSelect={selectApproach} clientPreference={clientPreference} saving={savingApproach} />
        </div>

        <TraceabilityPanel engagementId={engId} compact />

        <PhaseClientVisibilityPanel phase="implement" engId={engId} compact />

        <SmartNextStep
          phaseKey="implement"
          steps={[
            {
              id: "no-roadmap", condition: roadmap.length === 0, emoji: "📋", priority: "urgent",
              title: "Your roadmap hasn't been generated yet",
              description: "There are no tasks to track yet — go back to Phase 5 (Plan) and generate your roadmap first.",
            },
            {
              id: "all-planned", condition: roadmap.length > 0 && summary.inProgress === 0 && summary.complete === 0, emoji: "🚀", priority: "urgent",
              title: "Time to start implementing!",
              description: `You have ${roadmap.length} task${roadmap.length === 1 ? "" : "s"} ready. Start with Quick Wins — update each task's status as you work through them.`,
              tip: "Click the status dropdown on any task to move it to 'In Progress' when you start.",
            },
            {
              id: "in-progress", condition: roadmap.length > 0 && summary.inProgress > 0 && summary.progress < 100, emoji: "⚡",
              title: "Implementation underway!",
              description: `${summary.inProgress} task${summary.inProgress === 1 ? " is" : "s are"} in progress, ${summary.complete} completed. Use the Issues tab to flag blockers.`,
            },
            {
              id: "all-done", condition: summary.progress === 100, emoji: "🎉",
              title: "All tasks complete!",
              description: "Excellent — all implementation tasks are done. Advance to the Measure phase to prove the improvements are working.",
            },
          ]}
        />

        {/* ── Weekly Update Highlight ── */}
        <Card className="border-l-4 border-l-primary">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">Weekly Progress Update</CardTitle>
            </div>
            <div className="flex gap-2">
              {latestUpdate && (
                <Button size="sm" variant="ghost" onClick={() => openUpdateDialog(latestUpdate)} className="h-7 text-xs gap-1">
                  <Pencil className="h-3.5 w-3.5" />Edit
                </Button>
              )}
              <Button size="sm" onClick={() => openUpdateDialog()} className="h-7 text-xs gap-1">
                <Plus className="h-3.5 w-3.5" />Add Update
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {weeklyUpdates.length === 0 ? (
              <p className="text-sm text-muted-foreground">No weekly updates yet. Add your first update to keep stakeholders informed.</p>
            ) : (
              <div className="space-y-4">
                {latestUpdate && (
                  <div className="rounded-lg border bg-muted/30 p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-primary">W/C {toLocalDate(latestUpdate.weekStarting)}</span>
                      <button onClick={() => deleteUpdate(latestUpdate.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                    {latestUpdate.completedThisWeek && (
                      <div><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">Completed this week</p><p className="text-sm whitespace-pre-line">{latestUpdate.completedThisWeek}</p></div>
                    )}
                    {latestUpdate.nextWeek && (
                      <div><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">Next week</p><p className="text-sm whitespace-pre-line">{latestUpdate.nextWeek}</p></div>
                    )}
                    {latestUpdate.blockers && (
                      <div className="p-2 rounded bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400 mb-1">Blockers</p>
                        <p className="text-sm text-amber-800 dark:text-amber-300 whitespace-pre-line">{latestUpdate.blockers}</p>
                      </div>
                    )}
                  </div>
                )}
                {weeklyUpdates.length > 1 && (
                  <p className="text-xs text-muted-foreground">+{weeklyUpdates.length - 1} earlier update{weeklyUpdates.length - 1 > 1 ? "s" : ""}</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Progress summary + 6C Health score */}
        <Card>
          <CardContent className="pt-4">
            <div className="flex items-start gap-4 flex-wrap">
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-2">
                  <p className="font-medium">Implementation Progress</p>
                  <p className="text-2xl font-bold text-primary">{summary.progress}%</p>
                </div>
                <Progress value={summary.progress} className="h-3 mb-3" />
                <div className="flex gap-4 text-sm text-muted-foreground flex-wrap">
                  <span>{summary.complete} complete</span>
                  <span>{summary.inProgress} in progress</span>
                  <span>{summary.planned} planned</span>
                  {(summary.blocked ?? 0) > 0 && <span className="text-red-500">{summary.blocked} blocked</span>}
                  <span>{summary.total} total</span>
                </div>
              </div>
              {healthScore !== null && (
                <div className={cn("flex items-center gap-3 rounded-lg border px-4 py-2.5 shrink-0", healthBg)}>
                  <Activity className={cn("h-5 w-5 shrink-0", healthColor)} />
                  <div className="text-right">
                    <p className={cn("text-2xl font-bold leading-none", healthColor)}>{healthScore}</p>
                    <p className={cn("text-xs font-semibold mt-0.5", healthColor)}>{healthLabel}</p>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="roadmap">
          <TabsList>
            <TabsTrigger value="roadmap">Roadmap Tracker</TabsTrigger>
            <TabsTrigger value="issues">
              Issues
              {issues.filter((i: any) => i.status === "open").length > 0 && (
                <span className="ml-1.5 text-xs bg-red-100 text-red-700 dark:text-red-400 rounded-full px-1.5">
                  {issues.filter((i: any) => i.status === "open").length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="updates">
              Updates
              {weeklyUpdates.length > 0 && (
                <span className="ml-1.5 text-xs bg-primary/10 text-primary rounded-full px-1.5">{weeklyUpdates.length}</span>
              )}
            </TabsTrigger>
          </TabsList>

          {/* ROADMAP TRACKER */}
          <TabsContent value="roadmap" className="mt-4 space-y-5">
            {(() => { const manualCount = roadmap.filter((r: any) => r.source === "manual").length; return manualCount > 0 ? (
              <div className="flex items-start gap-2.5 p-3 rounded-lg border border-violet-200 bg-violet-50 dark:border-violet-500/30 dark:bg-violet-500/10 text-sm text-violet-800 dark:text-violet-300">
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
                <p><strong>{manualCount} manually-added task{manualCount === 1 ? "" : "s"}</strong> in this roadmap. These are protected — if the roadmap is regenerated from the Plan phase, only system-generated tasks will be replaced. Your manual tasks will be kept.</p>
              </div>
            ) : null; })()}
            {byPhase.map(({ phase, config, items, complete }) => (
              <div key={phase}>
                <div className={cn("p-3 rounded-lg border mb-3", config.headerBg)}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      {config.icon}
                      <div>
                        <span className="font-semibold text-sm">{config.label}</span>
                        <span className="text-xs text-muted-foreground ml-2">{config.sublabel}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {items.length > 0 && (
                        <span className="text-xs text-muted-foreground font-medium">{complete}/{items.length} done</span>
                      )}
                      <Button size="sm" variant="outline" className="h-6 text-xs gap-1 px-2" onClick={() => openAddTask(phase)}>
                        <Plus className="h-3 w-3" />Add task
                      </Button>
                    </div>
                  </div>
                  {items.length > 0 && (
                    <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div className="h-full rounded-full bg-current opacity-60 transition-all" style={{ width: `${Math.round((complete / items.length) * 100)}%` }} />
                    </div>
                  )}
                </div>
                {items.length === 0 ? (
                  <button onClick={() => openAddTask(phase)} className="w-full text-sm text-muted-foreground italic border-2 border-dashed rounded-lg py-3 hover:border-primary/40 hover:text-primary transition-colors flex items-center justify-center gap-1.5">
                    <Plus className="h-3.5 w-3.5" />Add your first task
                  </button>
                ) : (
                  <div className="space-y-2 pl-1">
                    {items.map((item: any) => (
                      <div key={item.id} className="space-y-1">
                        <div className={cn("flex items-center gap-3 p-3 border-l-4 rounded-r-lg bg-white dark:bg-card hover:bg-muted/20 transition-colors group", config.color, item.status === "complete" && "opacity-60")}>
                          <div className="flex-shrink-0">{STATUS_ICONS[item.status] ?? STATUS_ICONS.planned}</div>
                          <div className="flex-1 min-w-0">
                            <p className={cn("text-sm font-medium", item.status === "complete" && "line-through text-muted-foreground")}>{item.description}</p>
                            <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 flex-wrap">
                              {item.owner && <span>{item.owner}</span>}
                              {item.timeline && <span>· {item.timeline}</span>}
                              {item.impactLevel && (
                                <span className={cn("px-1.5 py-0.5 rounded-full", item.impactLevel === "high" ? "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400" : item.impactLevel === "medium" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400" : "bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-400")}>
                                  {item.impactLevel} impact
                                </span>
                              )}
                              {item.source === "manual" && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-400 font-medium" title="Manually added — will not be overwritten when the roadmap is regenerated">
                                  <UserCheck className="h-2.5 w-2.5" />manually added
                                </span>
                              )}
                            </div>
                            {item.notes && pendingStatusNote?.itemId !== item.id && (
                              <div className="flex items-start gap-1.5 mt-1.5">
                                <StickyNote className="h-3 w-3 text-muted-foreground shrink-0 mt-0.5" />
                                <p className="text-xs text-muted-foreground italic">{item.notes}</p>
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button onClick={() => openEditTask(item)} className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground">
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button onClick={() => deleteRoadmapItem(item.id)} className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <Select value={item.status} onValueChange={v => handleStatusChange(item.id, v)} disabled={updatingId === item.id}>
                            <SelectTrigger className="w-32 h-7 text-xs shrink-0"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {STATUS_LABELS.map(s => <SelectItem key={s} value={s} className="text-xs">{s.replace(/_/g, " ")}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                        {pendingStatusNote?.itemId === item.id && (
                          <div className="ml-4 rounded-lg border border-dashed bg-muted/20 p-3 space-y-2">
                            <p className="text-xs font-semibold text-muted-foreground">
                              {pendingStatusNote.status === "blocked" ? "Why is this blocked? (recommended)" : "Add a completion note (optional)"}
                            </p>
                            <Textarea
                              className="resize-none text-sm"
                              rows={2}
                              autoFocus
                              placeholder={pendingStatusNote.status === "blocked" ? "What's causing the block?" : "What was completed / what happened?"}
                              value={pendingStatusNote.notes}
                              onChange={e => setPendingStatusNote(p => p ? { ...p, notes: e.target.value } : p)}
                            />
                            <div className="flex gap-2">
                              <Button size="sm" className="h-7 text-xs" disabled={updatingId === item.id}
                                onClick={() => doUpdateStatus(item.id, pendingStatusNote.status, pendingStatusNote.notes || undefined)}>
                                {updatingId === item.id ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                                Save
                              </Button>
                              <Button size="sm" variant="ghost" className="h-7 text-xs"
                                onClick={() => doUpdateStatus(item.id, pendingStatusNote.status)}>
                                Skip
                              </Button>
                              <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground"
                                onClick={() => setPendingStatusNote(null)}>
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </TabsContent>

          {/* ISSUES */}
          <TabsContent value="issues" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Track blockers and issues during implementation</p>
              <Button size="sm" onClick={openIssueDialog}>
                <Plus className="h-4 w-4 mr-2" />Log Issue
              </Button>
            </div>
            {issues.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <CheckCircle2 className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No issues logged — good sign!</p>
              </div>
            ) : (
              <div className="space-y-3">
                {issues.map((issue: any) => (
                  <Card key={issue.id} className={cn(issue.status === "resolved" && "opacity-70")}>
                    <CardContent className="pt-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-medium">{issue.title}</p>
                            <Badge variant="outline" className={cn("text-xs capitalize", issue.status === "open" ? "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/30" : "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400 border-green-200 dark:border-green-500/30")}>
                              {issue.status}
                            </Badge>
                            {issue.priority && issue.priority !== "medium" && (
                              <Badge variant="outline" className={cn("text-xs capitalize", PRIORITY_COLORS[issue.priority])}>
                                {issue.priority}
                              </Badge>
                            )}
                          </div>
                          {issue.description && <p className="text-sm text-muted-foreground mt-1">{issue.description}</p>}
                          <div className="flex gap-3 mt-1.5 text-xs text-muted-foreground flex-wrap">
                            {issue.assignee && <span>Assignee: {issue.assignee}</span>}
                            {issue.owner && issue.owner !== issue.assignee && <span>Owner: {issue.owner}</span>}
                            {issue.dueDate && <span className="flex items-center gap-1"><CalendarDays className="h-3 w-3" />Due: {toLocalDate(issue.dueDate)}</span>}
                          </div>
                          {issue.status === "resolved" && issue.resolutionNote && (
                            <div className="mt-2 p-2 rounded bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30">
                              <p className="text-xs text-green-700 dark:text-green-400"><strong>Resolution:</strong> {issue.resolutionNote}</p>
                            </div>
                          )}
                        </div>
                        <div className="flex gap-1 shrink-0">
                          {issue.status === "open" && (
                            <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-green-700 border-green-300 hover:bg-green-50" onClick={() => openResolve(issue)}>
                              <CheckCircle2 className="h-3.5 w-3.5" />Resolve
                            </Button>
                          )}
                          {issue.status === "resolved" && (
                            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => reopenIssue(issue)}>Reopen</Button>
                          )}
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive" onClick={() => deleteIssue(issue.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* UPDATES */}
          <TabsContent value="updates" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Weekly progress updates shared with stakeholders</p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => openUpdateDialog()} className="h-8 gap-1">
                  <Plus className="h-3.5 w-3.5" />Add Update
                </Button>
              </div>
            </div>
            {weeklyUpdates.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <CalendarDays className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No weekly updates yet. Add your first update to keep stakeholders informed.</p>
              </div>
            ) : (
              <div className="relative space-y-0 pl-6">
                <div className="absolute left-2 top-0 bottom-0 w-px bg-border" />
                {weeklyUpdates.map((u: any, idx: number) => (
                  <div key={u.id} className="relative pb-5">
                    <div className="absolute -left-4 top-1.5 w-2.5 h-2.5 rounded-full border-2 border-primary bg-background" />
                    <div className="rounded-lg border bg-card p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-primary">W/C {toLocalDate(u.weekStarting)}</span>
                          {idx === 0 && <Badge className="text-[10px] px-1.5 py-0.5 h-4">Latest</Badge>}
                        </div>
                        <div className="flex gap-1">
                          <button onClick={() => openUpdateDialog(u)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"><Pencil className="h-3 w-3" /></button>
                          <button onClick={() => deleteUpdate(u.id)} className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"><Trash2 className="h-3 w-3" /></button>
                        </div>
                      </div>
                      {u.completedThisWeek && (
                        <div><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">Completed</p><p className="text-sm whitespace-pre-line">{u.completedThisWeek}</p></div>
                      )}
                      {u.nextWeek && (
                        <div><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">Next week</p><p className="text-sm whitespace-pre-line">{u.nextWeek}</p></div>
                      )}
                      {u.blockers && (
                        <div className="p-2 rounded bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400 mb-1">Blockers</p>
                          <p className="text-sm text-amber-800 dark:text-amber-300 whitespace-pre-line">{u.blockers}</p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

        <PhaseClientVisibilityPanel phase="implement" engId={engId} />

        <div className="flex justify-end pt-4 border-t">
          {/* Gate Error Dialog */}
          <Dialog open={!!gateError} onOpenChange={() => setGateError(null)}>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-amber-500" />Implement phase requirements not met
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <ul className="space-y-2">
                  {gateError?.reasons.map((r, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm"><XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />{r}</li>
                  ))}
                </ul>
                {gateError?.actions && gateError.actions.length > 0 && (
                  <div className="rounded-lg bg-muted p-3 space-y-1">
                    {gateError.actions.map((a, i) => <p key={i} className="text-xs text-muted-foreground">→ {a}</p>)}
                  </div>
                )}
              </div>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setGateError(null)}>Go back</Button>
                <Button variant="destructive" onClick={() => { setGateError(null); advancePhase(true); }} disabled={advancing}>Advance anyway</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <div className="flex items-center justify-between gap-3 w-full">
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={releaseToClient}
                disabled={releasing || (engagement as any)?.clientVisiblePhase >= 7}
                className="gap-2">
                <Users className="h-4 w-4" />
                {releasing ? "Releasing…" : (engagement as any)?.clientVisiblePhase >= 7 ? "Released to client" : "Release to Client"}
              </Button>
              {(engagement as any)?.clientVisiblePhase >= 7 && (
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
            {(engagement as any)?.currentPhase > 7 ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground border rounded px-2 py-1">✓ Implement complete</span>
                {!confirmRevert ? (
                  <Button variant="ghost" size="sm" onClick={() => setConfirmRevert(true)} className="h-7 text-xs text-destructive/70 hover:text-destructive hover:bg-destructive/10 gap-1">
                    <RotateCcw className="h-3 w-3" />Revert
                  </Button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-destructive font-medium">Revert to Implement?</span>
                    <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={revertPhase} disabled={reverting}>
                      {reverting ? <Loader2 className="h-3 w-3 animate-spin" /> : "Yes, revert"}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmRevert(false)}>Cancel</Button>
                  </div>
                )}
              </div>
            ) : (
              <Button onClick={() => advancePhase()} disabled={advancing}>
                {advancing ? "Advancing..." : "Complete Implement → Measure"}
                {!advancing && <ChevronRight className="h-4 w-4 ml-2" />}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* ── Log Issue Dialog ── */}
      <Dialog open={showIssueDialog} onOpenChange={setShowIssueDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><AlertCircle className="h-5 w-5 text-amber-500" />Log Issue</DialogTitle>
            <DialogDescription>Record a blocker or issue encountered during implementation.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Title *</Label>
              <Input className="mt-1" placeholder="Brief description of the issue" value={issueForm.title} onChange={e => setIssueForm(f => ({ ...f, title: e.target.value }))} />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea className="mt-1 resize-none" rows={3} placeholder="What's blocking progress? What impact is it having?" value={issueForm.description} onChange={e => setIssueForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Priority</Label>
                <Select value={issueForm.priority} onValueChange={v => setIssueForm(f => ({ ...f, priority: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["low","medium","high","critical"].map(p => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Due Date</Label>
                <Input className="mt-1" type="date" value={issueForm.dueDate} onChange={e => setIssueForm(f => ({ ...f, dueDate: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Owner</Label>
                <Input className="mt-1" placeholder="Who raised this?" value={issueForm.owner} onChange={e => setIssueForm(f => ({ ...f, owner: e.target.value }))} />
              </div>
              <div>
                <Label>Assignee</Label>
                <Input className="mt-1" placeholder="Who will resolve it?" value={issueForm.assignee} onChange={e => setIssueForm(f => ({ ...f, assignee: e.target.value }))} />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowIssueDialog(false)}>Cancel</Button>
            <Button onClick={saveIssue} disabled={savingIssue || !issueForm.title.trim()}>
              {savingIssue ? "Saving…" : "Log Issue"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Resolve Issue Dialog ── */}
      <Dialog open={!!resolvingIssue} onOpenChange={open => { if (!open) setResolvingIssue(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-green-500" />Resolve Issue</DialogTitle>
            <DialogDescription>{resolvingIssue?.title}</DialogDescription>
          </DialogHeader>
          <div>
            <Label>Resolution Note</Label>
            <Textarea className="mt-1 resize-none" rows={3} placeholder="How was this resolved? What was done?" value={resolveNote} onChange={e => setResolveNote(e.target.value)} />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setResolvingIssue(null)}>Cancel</Button>
            <Button onClick={saveResolve} disabled={savingResolve}>
              {savingResolve ? "Resolving…" : "Mark Resolved"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Weekly Update Dialog ── */}
      <Dialog open={showUpdateDialog} onOpenChange={setShowUpdateDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" />{editingUpdate ? "Edit Weekly Update" : "Add Weekly Update"}</DialogTitle>
            <DialogDescription>Summarise progress for stakeholders and flag any blockers.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {/* 6A — Draft from roadmap */}
            <div className="flex justify-end">
              <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs" onClick={draftUpdate} disabled={draftingUpdate}>
                {draftingUpdate ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3 text-primary" />}
                Draft from roadmap
              </Button>
            </div>
            <div>
              <Label>Week commencing *</Label>
              <Input type="date" className="mt-1" value={updateForm.weekStarting} onChange={e => setUpdateForm(f => ({ ...f, weekStarting: e.target.value }))} />
            </div>
            <div>
              <Label>Completed this week</Label>
              <Textarea className="mt-1 resize-none" rows={3} placeholder="What was accomplished? Which tasks moved forward?" value={updateForm.completedThisWeek} onChange={e => setUpdateForm(f => ({ ...f, completedThisWeek: e.target.value }))} />
            </div>
            <div>
              <Label>Planned for next week</Label>
              <Textarea className="mt-1 resize-none" rows={3} placeholder="What's on the agenda for next week?" value={updateForm.nextWeek} onChange={e => setUpdateForm(f => ({ ...f, nextWeek: e.target.value }))} />
            </div>
            <div>
              <Label>Blockers</Label>
              <Textarea className="mt-1 resize-none" rows={2} placeholder="Any issues, blockers, or escalations?" value={updateForm.blockers} onChange={e => setUpdateForm(f => ({ ...f, blockers: e.target.value }))} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowUpdateDialog(false)}>Cancel</Button>
            <Button onClick={saveUpdate} disabled={savingUpdate || !updateForm.weekStarting}>
              {savingUpdate ? "Saving…" : "Save Update"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* ── Add Task Dialog ── */}
      <Dialog open={showAddTask} onOpenChange={setShowAddTask}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5 text-primary" />
              Add Task — {PHASE_CONFIG[addTaskPhase]?.label ?? addTaskPhase}
            </DialogTitle>
            <DialogDescription>Add a custom task to the roadmap for this phase.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Task description *</Label>
              <Textarea className="mt-1 resize-none text-sm" rows={2} autoFocus placeholder="What needs to be done?" value={taskForm.description} onChange={e => setTaskForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Owner</Label>
                <Input className="mt-1 text-sm" placeholder="Who owns this?" value={taskForm.owner} onChange={e => setTaskForm(f => ({ ...f, owner: e.target.value }))} />
              </div>
              <div>
                <Label>Timeline</Label>
                <Input className="mt-1 text-sm" placeholder="e.g. Week 3" value={taskForm.timeline} onChange={e => setTaskForm(f => ({ ...f, timeline: e.target.value }))} />
              </div>
            </div>
            <div>
              <Label>Impact level</Label>
              <Select value={taskForm.impactLevel} onValueChange={v => setTaskForm(f => ({ ...f, impactLevel: v }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["low","medium","high"].map(l => <SelectItem key={l} value={l} className="capitalize">{l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowAddTask(false)}>Cancel</Button>
            <Button onClick={saveTask} disabled={savingTask || !taskForm.description.trim()}>
              {savingTask ? "Adding…" : "Add Task"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit Task Dialog ── */}
      <Dialog open={!!editingTask} onOpenChange={open => { if (!open) setEditingTask(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-primary" />Edit Task
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Description *</Label>
              <Textarea className="mt-1 resize-none text-sm" rows={2} value={editTaskForm.description} onChange={e => setEditTaskForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Owner</Label>
                <Input className="mt-1 text-sm" value={editTaskForm.owner} onChange={e => setEditTaskForm(f => ({ ...f, owner: e.target.value }))} />
              </div>
              <div>
                <Label>Timeline</Label>
                <Input className="mt-1 text-sm" value={editTaskForm.timeline} onChange={e => setEditTaskForm(f => ({ ...f, timeline: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Phase</Label>
                <Select value={editTaskForm.phase} onValueChange={v => setEditTaskForm(f => ({ ...f, phase: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="quick_wins">Quick Wins (0–30 days)</SelectItem>
                    <SelectItem value="medium_term">Medium Term (1–3 months)</SelectItem>
                    <SelectItem value="long_term">Long Term (3–6 months)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Impact level</Label>
                <Select value={editTaskForm.impactLevel} onValueChange={v => setEditTaskForm(f => ({ ...f, impactLevel: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["low","medium","high"].map(l => <SelectItem key={l} value={l} className="capitalize">{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEditingTask(null)}>Cancel</Button>
            <Button onClick={saveEditTask} disabled={savingEditTask || !editTaskForm.description.trim()}>
              {savingEditTask ? "Saving…" : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConsultantAssistPanel engId={engId} token={token} engagementName={(engagement as any)?.title} currentPhase="implement" />
    </EngagementLayout>
  );
}
