import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { PhaseGuide } from "@/components/PhaseGuide";
import { StalenessAlert } from "@/components/StalenessAlert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  CheckCircle2, Clock, AlertCircle, Plus, Rocket,
  Zap, TrendingUp, Milestone, CalendarDays,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PageSectionNav } from "@/components/PageSectionNav";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";

interface Props { params: { engId: string } }

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  planned:     { bg: "bg-muted",                                                     text: "text-muted-foreground",  label: "Planned" },
  in_progress: { bg: "bg-blue-100 dark:bg-blue-900/40",                             text: "text-blue-700 dark:text-blue-400 dark:text-blue-300",    label: "In Progress" },
  complete:    { bg: "bg-emerald-100 dark:bg-emerald-900/40",                        text: "text-emerald-700 dark:text-emerald-400 dark:text-emerald-300", label: "Complete" },
  blocked:     { bg: "bg-red-100 dark:bg-red-900/40",                               text: "text-red-700 dark:text-red-400 dark:text-red-300",      label: "Blocked" },
};

const PHASE_CONFIG: Record<string, { label: string; sublabel: string; headerBg: string; borderColor: string; icon: React.ReactNode }> = {
  quick_wins: {
    label: "Quick Wins",
    sublabel: "0–30 days",
    headerBg: "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-500/25 dark:bg-emerald-50 dark:bg-emerald-500/15",
    borderColor: "border-l-emerald-500",
    icon: <Zap className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
  },
  medium_term: {
    label: "Medium Term",
    sublabel: "1–3 months",
    headerBg: "bg-amber-50 dark:bg-amber-500/10 border-amber-500/25 dark:bg-amber-50 dark:bg-amber-500/15",
    borderColor: "border-l-amber-500",
    icon: <TrendingUp className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
  },
  long_term: {
    label: "Long Term",
    sublabel: "3–6 months",
    headerBg: "bg-blue-50 dark:bg-blue-500/10 border-blue-500/25 dark:bg-blue-50 dark:bg-blue-500/15",
    borderColor: "border-l-blue-500",
    icon: <Milestone className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
  },
};

const CLIENT_ROLES = ["client", "client_owner", "client_viewer"];

export default function PortalImplementPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token, user } = useAuth();
  const { toast } = useToast();
  const isClient = CLIENT_ROLES.includes(user?.role ?? "");

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showIssue, setShowIssue] = useState(false);
  const [issueForm, setIssueForm] = useState({ title: "", description: "", severity: "medium", category: "process" });
  const [savingIssue, setSavingIssue] = useState(false);
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [clientPreference, setClientPreference] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [savingRecommend, setSavingRecommend] = useState(false);
  const [weeklyUpdates, setWeeklyUpdates] = useState<any[]>([]);

  const load = async () => {
    try {
      const [d, updates] = await Promise.all([
        apiFetch<any>(`/implement/${engId}`, token),
        apiFetch<any[]>(`/implement/${engId}/weekly-updates`, token).catch(() => []),
      ]);
      setData(d);
      setWeeklyUpdates(updates ?? []);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);
  useEffect(() => {
    apiFetch<any>(`/design/${engId}/selected-approach`, token)
      .then(r => {
        if (r?.selectedApproach) setSelectedApproach(r.selectedApproach as ApproachType);
        if (r?.clientApproachPreference) setClientPreference(r.clientApproachPreference as ApproachType);
      })
      .catch(() => {});
  }, [engId, token]);

  const selectApproach = async (approach: ApproachType) => {
    setSavingApproach(true);
    try {
      await apiFetch(`/design/${engId}/selected-approach`, token, {
        method: "PATCH",
        body: JSON.stringify({ selectedApproach: approach }),
      });
      setSelectedApproach(approach);
    } catch (err: any) {
      toast({ title: "Failed to save approach", description: err.message, variant: "destructive" });
    } finally { setSavingApproach(false); }
  };

  const recommendApproach = async (approach: ApproachType) => {
    setSavingRecommend(true);
    try {
      await apiFetch(`/design/${engId}/client-approach-preference`, token, {
        method: "PATCH",
        body: JSON.stringify({ clientApproachPreference: approach }),
      });
      setClientPreference(approach);
      toast({ title: "Recommendation saved", description: "Your consultant will see your preferred approach." });
    } catch (err: any) {
      toast({ title: "Failed to save recommendation", description: err.message, variant: "destructive" });
    } finally { setSavingRecommend(false); }
  };

  const updateTaskStatus = async (taskId: number, status: string) => {
    try {
      await apiFetch(`/implement/${engId}/roadmap/${taskId}/status`, token, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to update", description: err.message, variant: "destructive" });
    }
  };

  const raiseIssue = async () => {
    if (!issueForm.title.trim()) return;
    setSavingIssue(true);
    try {
      await apiFetch(`/implement/${engId}/issues`, token, {
        method: "POST",
        body: JSON.stringify(issueForm),
      });
      toast({ title: "Issue raised", description: "Your consultant has been notified." });
      setShowIssue(false);
      setIssueForm({ title: "", description: "", severity: "medium", category: "process" });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to raise issue", description: err.message, variant: "destructive" });
    } finally { setSavingIssue(false); }
  };

  const roadmap = data?.roadmap ?? [];
  const issues = data?.issues ?? [];
  const progress = data?.summary?.progress ?? 0;
  const complete = data?.summary?.complete ?? 0;
  const inProgress = data?.summary?.inProgress ?? 0;

  const byPhase = ["quick_wins", "medium_term", "long_term"].map(p => ({
    phase: p,
    config: PHASE_CONFIG[p],
    items: roadmap.filter((r: any) => r.phase === p),
    complete: roadmap.filter((r: any) => r.phase === p && r.status === "complete").length,
  }));

  const hasPhaseGrouping = byPhase.some(g => g.items.length > 0);

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="implement">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="implement">
      <div className="space-y-5">
        <StalenessAlert engagementId={engId} phase="implement" />
        <PhaseGuide phaseKey="implement" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 7: Implement</h1>
            <p className="text-muted-foreground mt-1">
              Track your progress. Update tasks as you complete them and raise an issue if you hit an obstacle.
            </p>
          </div>
          {roadmap.length > 0 && (
            <Button variant="outline" onClick={() => setShowIssue(true)} className="shrink-0">
              <AlertCircle className="h-4 w-4 mr-2" /> Raise Issue
            </Button>
          )}
        </div>

        {/* ── Programme Approach ── */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-0.5">Programme Approach</p>
          <ProgrammeApproach
            phase="implement"
            selectedApproach={selectedApproach}
            onSelect={isClient ? undefined : selectApproach}
            onRecommend={isClient ? recommendApproach : undefined}
            clientPreference={clientPreference}
            saving={savingApproach}
            savingRecommend={savingRecommend}
          />
        </div>

        {/* ── Latest Weekly Update ── */}
        {weeklyUpdates.length > 0 && (() => {
          const latest = weeklyUpdates[0];
          return (
            <Card className="border-l-4 border-l-primary/60">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-primary" />
                  <CardTitle className="text-sm font-semibold text-primary">
                    Latest Update — W/C {new Date(latest.weekStarting).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  </CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 pb-4">
                {latest.completedThisWeek && (
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">Completed this week</p>
                    <p className="text-sm whitespace-pre-line">{latest.completedThisWeek}</p>
                  </div>
                )}
                {latest.nextWeek && (
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">Planned for next week</p>
                    <p className="text-sm whitespace-pre-line">{latest.nextWeek}</p>
                  </div>
                )}
                {latest.blockers && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400 mb-1">Blockers</p>
                    <p className="text-sm text-amber-800 dark:text-amber-300 whitespace-pre-line">{latest.blockers}</p>
                  </div>
                )}
                {/* 6B — Blocked roadmap items with notes */}
                {(() => {
                  const blockedItems = roadmap.filter((r: any) => r.status === "blocked");
                  if (blockedItems.length === 0) return null;
                  return (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-red-600 dark:text-red-400">Blocked Tasks</p>
                      {blockedItems.map((r: any) => (
                        <div key={r.id} className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-2.5">
                          <AlertCircle className="h-3.5 w-3.5 text-red-500 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-red-800 dark:text-red-300">{r.description}</p>
                            {r.notes && <p className="text-xs text-red-600 dark:text-red-400 mt-0.5">{r.notes}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          );
        })()}

        {roadmap.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <Rocket className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p className="font-semibold text-lg mb-2">Your roadmap is on its way</p>
              <p className="text-sm max-w-sm mx-auto">
                Your implementation roadmap will appear here once your consultant has built it in the Plan phase. You'll be notified when it's ready.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-5">
            <PageSectionNav sections={[
              { id: "impl-progress", label: "Progress" },
              { id: "impl-tasks", label: "Tasks" },
              { id: "impl-issues", label: "Issues" },
            ]} />
            {/* Progress summary */}
            <Card id="impl-progress" className="scroll-mt-4">
              <CardContent className="pt-5 pb-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <span className="text-sm font-semibold">{complete} of {roadmap.length} tasks complete</span>
                    {inProgress > 0 && <span className="text-xs text-muted-foreground ml-2">· {inProgress} in progress</span>}
                  </div>
                  <span className="text-2xl font-bold text-primary">{progress}%</span>
                </div>
                <Progress value={progress} className="h-2.5" />
                <div className="flex gap-4 mt-3 text-xs text-muted-foreground">
                  {byPhase.filter(g => g.items.length > 0).map(g => (
                    <span key={g.phase}>
                      <span className="font-medium">{g.config?.label}:</span> {g.complete}/{g.items.length}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Tasks grouped by phase */}
            <div id="impl-tasks" className="scroll-mt-4" />
            {hasPhaseGrouping ? (
              byPhase.filter(g => g.items.length > 0).map(({ phase, config, items, complete: phaseComplete }) => (
                <div key={phase}>
                  <div className={cn("flex items-center justify-between p-3 rounded-lg border mb-3", config.headerBg)}>
                    <div className="flex items-center gap-2">
                      {config.icon}
                      <span className="font-semibold text-sm">{config.label}</span>
                      <span className="text-xs text-muted-foreground">{config.sublabel}</span>
                    </div>
                    <span className="text-xs text-muted-foreground font-medium">{phaseComplete}/{items.length} done</span>
                  </div>
                  <div className="space-y-2 pl-1">
                    {items.map((item: any) => {
                      const style = STATUS_STYLES[item.status] ?? STATUS_STYLES.planned;
                      return (
                        <div key={item.id} className={cn("flex gap-3 items-start p-3.5 border-l-4 rounded-r-xl bg-card border border-l-4", config.borderColor, item.status === "complete" && "opacity-60")}>
                          <button
                            onClick={() => {
                              const next = item.status === "planned" ? "in_progress" : item.status === "in_progress" ? "complete" : "planned";
                              updateTaskStatus(item.id, next);
                            }}
                            className="shrink-0 mt-0.5 hover:opacity-70 transition-opacity"
                          >
                            {item.status === "complete"
                              ? <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                              : item.status === "in_progress"
                              ? <Clock className="h-5 w-5 text-blue-500" />
                              : <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30 hover:border-primary transition-colors" />}
                          </button>
                          <div className="flex-1 min-w-0">
                            <p className={cn("font-medium text-sm", item.status === "complete" && "line-through text-muted-foreground")}>
                              {item.title ?? item.description}
                            </p>
                            {item.description && item.title && (
                              <p className="text-sm text-muted-foreground mt-0.5">{item.description}</p>
                            )}
                            <div className="flex gap-3 mt-1 text-xs text-muted-foreground flex-wrap items-center">
                              {item.owner && <span>Owner: {item.owner}</span>}
                              {item.targetDate && <span>Target: {new Date(item.targetDate).toLocaleDateString()}</span>}
                              {item.timeline && !item.targetDate && <span>{item.timeline}</span>}
                              <span className={cn("px-2 py-0.5 rounded-full font-medium", style.bg, style.text)}>{style.label}</span>
                            </div>
                          </div>
                          <Select value={item.status} onValueChange={v => updateTaskStatus(item.id, v)}>
                            <SelectTrigger className="w-28 h-7 text-xs shrink-0">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="planned">Planned</SelectItem>
                              <SelectItem value="in_progress">In Progress</SelectItem>
                              <SelectItem value="complete">Complete</SelectItem>
                              <SelectItem value="blocked">Blocked</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : (
              <Card>
                <CardContent className="space-y-2 pt-4">
                  {roadmap.map((item: any) => {
                    const style = STATUS_STYLES[item.status] ?? STATUS_STYLES.planned;
                    return (
                      <div key={item.id} className="flex gap-3 items-start p-3 border rounded-xl">
                        <button
                          onClick={() => {
                            const next = item.status === "planned" ? "in_progress" : item.status === "in_progress" ? "complete" : "planned";
                            updateTaskStatus(item.id, next);
                          }}
                          className="shrink-0 mt-0.5 hover:opacity-70 transition-opacity"
                        >
                          {item.status === "complete"
                            ? <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                            : item.status === "in_progress"
                            ? <Clock className="h-5 w-5 text-blue-500" />
                            : <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30" />}
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className={cn("font-medium text-sm", item.status === "complete" && "line-through text-muted-foreground")}>
                            {item.title ?? item.description}
                          </p>
                          {item.owner && <p className="text-xs text-muted-foreground mt-0.5">Owner: {item.owner}</p>}
                        </div>
                        <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium shrink-0", style.bg, style.text)}>{style.label}</span>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            )}

            {/* Issues */}
            {issues.length > 0 && (
              <Card id="impl-issues" className="scroll-mt-4">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base"><AlertCircle className="h-4 w-4 text-amber-500" /> Issues Raised</CardTitle>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setShowIssue(true)}><Plus className="h-4 w-4 mr-1" /> Raise Issue</Button>
                </CardHeader>
                <CardContent className="space-y-2">
                  {issues.map((issue: any) => (
                    <div key={issue.id} className="p-3 border rounded-lg">
                      <div className="flex items-start gap-2">
                        <div className="flex-1">
                          <p className="font-medium text-sm">{issue.title}</p>
                          {issue.description && <p className="text-sm text-muted-foreground mt-0.5">{issue.description}</p>}
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <Badge variant="outline" className={cn("text-xs capitalize",
                            issue.severity === "critical" ? "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/30" :
                            issue.severity === "high" ? "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30" : ""
                          )}>{issue.severity}</Badge>
                          <Badge variant={issue.status === "resolved" ? "default" : "secondary"} className="text-xs capitalize">{issue.status}</Badge>
                        </div>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {issues.length === 0 && (
              <div className="flex items-center justify-between p-3 border rounded-lg bg-muted/30">
                <span className="text-sm text-muted-foreground">Hit an obstacle? Raise an issue and your consultant will be notified.</span>
                <Button size="sm" variant="outline" onClick={() => setShowIssue(true)}>
                  <AlertCircle className="h-4 w-4 mr-2" />Raise Issue
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Raise Issue Dialog */}
        <Dialog open={showIssue} onOpenChange={setShowIssue}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Raise an Issue</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>Issue Title *</Label>
                <Input placeholder="Brief description of the issue" value={issueForm.title} onChange={e => setIssueForm(f => ({ ...f, title: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>Details</Label>
                <Textarea placeholder="What's happening? What impact is it having?" value={issueForm.description} onChange={e => setIssueForm(f => ({ ...f, description: e.target.value }))} rows={3} className="mt-1 resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Severity</Label>
                  <Select value={issueForm.severity} onValueChange={v => setIssueForm(f => ({ ...f, severity: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="critical">Critical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Category</Label>
                  <Select value={issueForm.category} onValueChange={v => setIssueForm(f => ({ ...f, category: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="process">Process</SelectItem>
                      <SelectItem value="technology">Technology</SelectItem>
                      <SelectItem value="people">People</SelectItem>
                      <SelectItem value="resource">Resource</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowIssue(false)}>Cancel</Button>
              <Button onClick={raiseIssue} disabled={savingIssue || !issueForm.title.trim()}>
                {savingIssue ? "Raising..." : "Raise Issue"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PortalEngagementLayout>
  );
}
