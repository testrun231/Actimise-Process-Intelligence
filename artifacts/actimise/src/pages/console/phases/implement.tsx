import { useState, useEffect } from "react";
import { SmartNextStep } from "@/components/SmartNextStep";
import { StalenessAlert } from "@/components/StalenessAlert";
import { useGetImplement, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { PhaseClientVisibilityPanel } from "@/components/PhaseClientVisibilityPanel";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { ChevronRight, CheckCircle2, Circle, Clock, AlertCircle, Plus, Zap, TrendingUp, Milestone, Layers, AlertTriangle, XCircle, Users, EyeOff, Loader2 } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";

interface Props { params: { engId: string } }

const STATUS_ICONS: Record<string, React.ReactNode> = {
  planned: <Circle className="h-4 w-4 text-muted-foreground" />,
  in_progress: <Clock className="h-4 w-4 text-blue-500" />,
  complete: <CheckCircle2 className="h-4 w-4 text-green-500" />,
  blocked: <AlertCircle className="h-4 w-4 text-red-500" />,
};

const STATUS_LABELS = ["planned", "in_progress", "complete", "blocked"];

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
  const [savingApproach, setSavingApproach] = useState(false);

  useEffect(() => {
    apiFetch<any>(`/design/${engId}/selected-approach`, token)
      .then(r => { if (r?.selectedApproach) setSelectedApproach(r.selectedApproach as ApproachType); })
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

  const roadmap = (data as any)?.roadmap ?? [];
  const issues = (data as any)?.issues ?? [];
  const summary = (data as any)?.summary ?? { total: 0, complete: 0, inProgress: 0, planned: 0, progress: 0 };

  const updateStatus = async (itemId: number, status: string) => {
    setUpdatingId(itemId);
    try {
      await apiFetch(`/implement/${engId}/roadmap/${itemId}/status`, token, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setUpdatingId(null);
    }
  };

  const addIssue = async () => {
    const title = prompt("Issue title?");
    const description = prompt("Describe the issue:");
    if (!title || !description) return;
    try {
      await apiFetch(`/implement/${engId}/issues`, token, {
        method: "POST",
        body: JSON.stringify({ title, description }),
      });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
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

  const revokeFromClient = async () => {
    setRevoking(true);
    try {
      await apiFetch(`/engagements/${engId}/revoke-phase-from-client`, token, { method: "POST" });
      toast({ title: "Phase pulled back", description: "Implement phase is no longer visible to the client." });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to pull back", description: err.message, variant: "destructive" });
    } finally { setRevoking(false); }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 7: Implement" phaseKey="implement">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const PHASE_CONFIG: Record<string, { label: string; sublabel: string; color: string; headerBg: string; dot: string; icon: React.ReactNode }> = {
    quick_wins: {
      label: "Quick Wins",
      sublabel: "0–30 days",
      color: "border-l-emerald-500",
      headerBg: "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30",
      dot: "bg-emerald-50 dark:bg-emerald-500/100",
      icon: <Zap className="h-4 w-4 text-emerald-600" />,
    },
    medium_term: {
      label: "Medium Term",
      sublabel: "1–3 months",
      color: "border-l-amber-500",
      headerBg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30",
      dot: "bg-amber-50 dark:bg-amber-500/100",
      icon: <TrendingUp className="h-4 w-4 text-amber-600" />,
    },
    long_term: {
      label: "Long Term",
      sublabel: "3–6 months",
      color: "border-l-blue-500",
      headerBg: "bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30",
      dot: "bg-blue-50 dark:bg-blue-500/100",
      icon: <Milestone className="h-4 w-4 text-blue-600" />,
    },
  };

  const byPhase = ["quick_wins", "medium_term", "long_term"].map(p => ({
    phase: p,
    config: PHASE_CONFIG[p],
    items: roadmap.filter((r: any) => r.phase === p),
    complete: roadmap.filter((r: any) => r.phase === p && r.status === "complete").length,
  }));

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 7: Implement" phaseKey="implement">
      <div className="space-y-4">
        <StalenessAlert engagementId={engId} phase="implement" />

        {/* ── Programme Approach Context ── */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-0.5">Programme Approach</p>
          <ProgrammeApproach phase="implement" selectedApproach={selectedApproach} onSelect={selectApproach} saving={savingApproach} />
        </div>

        <PhaseClientVisibilityPanel phase="implement" engId={engId} compact />

        <SmartNextStep
          phaseKey="implement"
          steps={[
            {
              id: "no-roadmap",
              condition: roadmap.length === 0,
              emoji: "📋",
              priority: "urgent",
              title: "Your roadmap hasn't been generated yet",
              description: "There are no tasks to track yet — this usually means the Plan phase hasn't been completed. Go back to Phase 5 (Plan) and generate your roadmap first, then return here to start tracking progress.",
            },
            {
              id: "all-planned",
              condition: roadmap.length > 0 && summary.inProgress === 0 && summary.complete === 0,
              emoji: "🚀",
              priority: "urgent",
              title: "Time to start implementing!",
              description: `You have ${roadmap.length} task${roadmap.length === 1 ? "" : "s"} ready to go. Start with the Quick Wins — these are the easiest changes with immediate impact. Update each task's status as you work through them.`,
              tip: "Click on any task to update its status. Move it to 'In Progress' when you start working on it, and 'Complete' when it's done.",
            },
            {
              id: "in-progress",
              condition: roadmap.length > 0 && summary.inProgress > 0 && summary.progress < 100,
              emoji: "⚡",
              title: "Implementation underway!",
              description: `${summary.inProgress} task${summary.inProgress === 1 ? " is" : "s are"} in progress and ${summary.complete} completed. If anything is blocking progress, use the Issues tab to flag it — your consultant will be notified.`,
            },
            {
              id: "all-done",
              condition: summary.progress === 100,
              emoji: "🎉",
              title: "All tasks complete!",
              description: "Excellent work — all implementation tasks are done. Advance to the Measure phase to prove the improvements are working.",
            },
          ]}
        />
        {/* Progress summary */}
        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center justify-between mb-2">
              <p className="font-medium">Implementation Progress</p>
              <p className="text-2xl font-bold text-primary">{summary.progress}%</p>
            </div>
            <Progress value={summary.progress} className="h-3 mb-3" />
            <div className="flex gap-4 text-sm text-muted-foreground">
              <span>{summary.complete} complete</span>
              <span>{summary.inProgress} in progress</span>
              <span>{summary.planned} planned</span>
              <span>{summary.total} total</span>
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="roadmap">
          <TabsList>
            <TabsTrigger value="roadmap">Roadmap Tracker</TabsTrigger>
            <TabsTrigger value="issues">Issues ({issues.length})</TabsTrigger>
          </TabsList>

          {/* ROADMAP TRACKER */}
          <TabsContent value="roadmap" className="mt-4 space-y-5">
            {byPhase.map(({ phase, config, items, complete }) => (
              <div key={phase}>
                <div className={cn("flex items-center justify-between p-3 rounded-lg border mb-3", config.headerBg)}>
                  <div className="flex items-center gap-2">
                    {config.icon}
                    <div>
                      <span className="font-semibold text-sm">{config.label}</span>
                      <span className="text-xs text-muted-foreground ml-2">{config.sublabel}</span>
                    </div>
                  </div>
                  {items.length > 0 && (
                    <span className="text-xs text-muted-foreground font-medium">{complete}/{items.length} done</span>
                  )}
                </div>
                {items.length === 0 ? (
                  <p className="text-sm text-muted-foreground italic pl-2">No items in this phase</p>
                ) : (
                  <div className="space-y-2 pl-1">
                    {items.map((item: any) => (
                      <div key={item.id} className={cn("flex items-center gap-3 p-3 border-l-4 rounded-r-lg bg-white dark:bg-card hover:bg-muted/20 transition-colors", config.color, item.status === "complete" && "opacity-60")}>
                        <div className="flex-shrink-0">{STATUS_ICONS[item.status] ?? STATUS_ICONS.planned}</div>
                        <div className="flex-1 min-w-0">
                          <p className={cn("text-sm font-medium", item.status === "complete" && "line-through text-muted-foreground")}>{item.description}</p>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 flex-wrap">
                            {item.owner && <span>{item.owner}</span>}
                            {item.timeline && <span>· {item.timeline}</span>}
                            {item.impactLevel && (
                              <span className={cn(
                                "px-1.5 py-0.5 rounded-full",
                                item.impactLevel === "high" ? "bg-red-100 text-red-700 dark:text-red-400" : item.impactLevel === "medium" ? "bg-amber-100 text-amber-700 dark:text-amber-400" : "bg-green-100 text-green-700 dark:text-green-400"
                              )}>
                                {item.impactLevel} impact
                              </span>
                            )}
                          </div>
                        </div>
                        <Select
                          value={item.status}
                          onValueChange={v => updateStatus(item.id, v)}
                          disabled={updatingId === item.id}
                        >
                          <SelectTrigger className="w-32 h-7 text-xs shrink-0">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {STATUS_LABELS.map(s => <SelectItem key={s} value={s} className="text-xs">{s.replace(/_/g, " ")}</SelectItem>)}
                          </SelectContent>
                        </Select>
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
              <Button size="sm" onClick={addIssue}>
                <Plus className="h-4 w-4 mr-2" /> Log Issue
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
                  <Card key={issue.id}>
                    <CardContent className="pt-4">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <p className="font-medium">{issue.title}</p>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-xs",
                                issue.status === "open" ? "bg-red-50 dark:bg-red-500/10 text-red-800 dark:text-red-300 border-red-300" : "bg-green-50 dark:bg-green-500/10 text-green-800 dark:text-green-300 border-green-300"
                              )}
                            >
                              {issue.status}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">{issue.description}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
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

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={releaseToClient}
                disabled={releasing || (engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase}
                className="gap-2">
                <Users className="h-4 w-4" />
                {releasing ? "Releasing…" : (engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase ? "Released to client" : "Release to Client"}
              </Button>
              {(engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />Client can see this phase
                </span>
              )}
              {(engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase && (
                <Button variant="outline" size="sm" onClick={revokeFromClient} disabled={revoking} className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
                  {revoking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <EyeOff className="h-3.5 w-3.5" />}
                  Pull back
                </Button>
              )}
            </div>
            <Button onClick={() => advancePhase()} disabled={advancing || (engagement as any)?.currentPhase > 7}>
              {(engagement as any)?.currentPhase > 7 ? "Already Advanced" : advancing ? "Advancing..." : "Complete Implement → Measure"}
              {!advancing && (engagement as any)?.currentPhase === 7 && <ChevronRight className="h-4 w-4 ml-2" />}
            </Button>
          </div>
        </div>
      </div>
    </EngagementLayout>
  );
}
