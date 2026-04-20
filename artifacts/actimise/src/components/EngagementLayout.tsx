import { useState, useEffect } from "react";
import { useGetEngagement, useGetDiscovery } from "@workspace/api-client-react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { PhaseNav } from "@/components/PhaseNav";
import { GlobalChat } from "@/components/GlobalChat";
import { EngagementHealthPanel } from "@/components/EngagementHealthPanel";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useAnalytics } from "@/hooks/use-analytics";
import { ChevronLeft, Users, Clock, FileText, CheckCircle, Star, Loader2, Crown, History, X, ArrowRightLeft } from "lucide-react";
import { useGeneration } from "@/context/generation";
import { cn } from "@/lib/utils";

interface EngagementLayoutProps {
  engagementId: number;
  phaseName: string;
  phaseKey: string;
  children: React.ReactNode;
}

interface FeedbackSummary {
  averageRating: number | null;
  totalResponses: number;
}

interface ActivityEvent {
  id: number;
  engagementId: number;
  userId: number;
  userName: string;
  action: string;
  detail: string | null;
  createdAt: string;
}

const CONSOLE_ACTION_LABELS: Record<string, { label: string; color: string; category: string }> = {
  phase_advanced:          { label: "Phase advanced",               color: "text-primary",                   category: "milestone" },
  phase_released:          { label: "Phase released to client",     color: "text-blue-600 dark:text-blue-400", category: "client" },
  phase_revoked:           { label: "Phase revoked from client",    color: "text-amber-600 dark:text-amber-400", category: "client" },
  phase_review_requested:  { label: "Review requested",             color: "text-purple-600 dark:text-purple-400", category: "review" },
  engagement_completed:    { label: "Engagement completed",         color: "text-green-600 dark:text-green-400", category: "milestone" },
  artefact_reviewed:       { label: "Artefact reviewed",            color: "text-blue-500 dark:text-blue-400", category: "review" },
  artefact_released:       { label: "Released to client portal",   color: "text-green-600 dark:text-green-400", category: "client" },
  artefact_revoked:        { label: "Client access revoked",        color: "text-amber-600 dark:text-amber-400", category: "client" },
  artefact_policy_updated: { label: "Release policy updated",       color: "text-slate-500",                 category: "admin" },
  report_ready:            { label: "Report generated",             color: "text-purple-600 dark:text-purple-400", category: "content" },
  sop_generated:           { label: "SOPs generated",               color: "text-purple-600 dark:text-purple-400", category: "content" },
  content_generated:       { label: "Content generated",            color: "text-indigo-600 dark:text-indigo-400", category: "content" },
  issue_raised:            { label: "Issue raised",                 color: "text-red-600 dark:text-red-400",  category: "issue" },
  issue_resolved:          { label: "Issue resolved",               color: "text-green-600 dark:text-green-400", category: "issue" },
  data_exported:           { label: "Data export downloaded",       color: "text-slate-500",                 category: "admin" },
  task_updated:            { label: "Task updated",                 color: "text-slate-500",                 category: "admin" },
  disclaimer_signed:       { label: "Disclaimer signed",            color: "text-slate-500",                 category: "admin" },
  session_started:         { label: "Session started",              color: "text-slate-400",                 category: "admin" },
};

function actTimeAgo(ts: string) {
  const diff = Date.now() - new Date(ts).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function actInitials(name: string) {
  return name.split(" ").map(p => p[0]).join("").toUpperCase().slice(0, 2);
}

export function EngagementLayout({ engagementId, phaseName, phaseKey, children }: EngagementLayoutProps) {
  const [, setLocation] = useLocation();
  const { token } = useAuth();
  const { toast } = useToast();
  const { data: engagement, isLoading, refetch } = useGetEngagement(engagementId);
  const { data: discoveryData } = useGetDiscovery(engagementId);
  const [feedbackSummary, setFeedbackSummary] = useState<FeedbackSummary | null>(null);
  const [showCompleteDialog, setShowCompleteDialog] = useState(false);
  const [completing, setCompleting] = useState(false);
  const { active: activeGenerations } = useGeneration();
  const [showActivity, setShowActivity] = useState(false);
  const [activityLog, setActivityLog] = useState<ActivityEvent[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);

  const loadActivity = async () => {
    setActivityLoading(true);
    try {
      const data = await apiFetch<ActivityEvent[]>(`/engagements/${engagementId}/activity`, token);
      setActivityLog(data);
    } catch {
      // silent
    } finally {
      setActivityLoading(false);
    }
  };

  useEffect(() => {
    if (showActivity) loadActivity();
  }, [showActivity]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    apiFetch<FeedbackSummary>(`/engagements/${engagementId}/feedback-summary`, token)
      .then(setFeedbackSummary)
      .catch(() => {});
  }, [engagementId, token]);

  const handleComplete = async () => {
    setCompleting(true);
    try {
      await apiFetch(`/engagements/${engagementId}/complete`, token, { method: "POST" });
      toast({ title: "Engagement marked complete", description: "A completion summary has been generated and clients notified." });
      setShowCompleteDialog(false);
      refetch();
    } catch (err: any) {
      toast({ title: "Failed to complete engagement", description: err.message, variant: "destructive" });
    } finally {
      setCompleting(false);
    }
  };

  const { track } = useAnalytics();

  // Track phase views for usage analytics
  useEffect(() => {
    if (!engagementId || !phaseKey) return;
    track({ type: "phase_viewed", engagementId, phase: phaseKey });
  }, [engagementId, phaseKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const engagementData = engagement as any;
  const isActive = engagementData?.status === "active";
  const isComplete = engagementData?.status === "complete";

  return (
    <ConsoleLayout title={isLoading ? "Loading..." : engagementData?.title}>
      <div className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/console/engagements")}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="flex-1 min-w-0">
            {isLoading ? (
              <Skeleton className="h-5 w-48" />
            ) : (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-semibold truncate">{engagementData?.title}</h2>
                  {isComplete && (
                    <span className="text-xs bg-green-100 dark:bg-green-500/10 text-green-700 dark:text-green-400 px-2 py-0.5 rounded-full font-medium">Complete</span>
                  )}
                  {feedbackSummary?.averageRating != null && feedbackSummary.totalResponses > 0 && (
                    <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 px-2 py-0.5 rounded-full">
                      <Star className="h-3 w-3 fill-current" />
                      {feedbackSummary.averageRating.toFixed(1)}
                      <span className="opacity-70">({feedbackSummary.totalResponses})</span>
                    </span>
                  )}
                  {(discoveryData as any)?.context?.programSponsor && (
                    <span className="flex items-center gap-1 text-xs bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 px-2 py-0.5 rounded-full font-medium" title="Programme sponsor">
                      <Crown className="h-3 w-3 text-amber-500 shrink-0" />
                      {(discoveryData as any).context.programSponsor}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{engagementData?.organisationName}</p>
              </>
            )}
          </div>

          {/* Header action buttons */}
          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant="ghost" size="sm"
              className="gap-1.5 text-muted-foreground hover:text-foreground"
              onClick={() => setLocation(`/console/engagement/${engagementId}/time`)}
              title="Time tracking"
            >
              <Clock className="h-4 w-4" />
              <span className="hidden sm:inline text-xs">Time</span>
            </Button>
            <Button
              variant="ghost" size="sm"
              className="gap-1.5 text-muted-foreground hover:text-foreground"
              onClick={() => setLocation(`/console/engagement/${engagementId}/proposal`)}
              title="Client proposal"
            >
              <FileText className="h-4 w-4" />
              <span className="hidden sm:inline text-xs">Proposal</span>
            </Button>
            <Button
              variant="ghost" size="sm"
              className="gap-1.5 text-muted-foreground hover:text-foreground"
              onClick={() => setLocation(`/console/engagement/${engagementId}/team`)}
              title="Manage team & roles"
            >
              <Users className="h-4 w-4" />
              <span className="hidden sm:inline text-xs">Team</span>
            </Button>
            <Button
              variant="ghost" size="sm"
              className={cn("gap-1.5 hover:text-foreground", showActivity ? "text-foreground bg-accent" : "text-muted-foreground")}
              onClick={() => setShowActivity(v => !v)}
              title="Audit / activity log"
            >
              <History className="h-4 w-4" />
              <span className="hidden sm:inline text-xs">Activity</span>
            </Button>
            {isActive && !isLoading && (
              <Button
                size="sm"
                className="gap-1.5 bg-green-600 hover:bg-green-700 text-white ml-1"
                onClick={() => setShowCompleteDialog(true)}
                title="Complete engagement"
              >
                <CheckCircle className="h-4 w-4" />
                <span className="hidden sm:inline text-xs">Complete</span>
              </Button>
            )}
          </div>
        </div>

        {activeGenerations.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3 py-2.5">
            <Loader2 className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0 animate-spin" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 leading-tight">AI Generating…</p>
              {activeGenerations.map(g => (
                <p key={g.key} className="text-[10px] text-amber-700 dark:text-amber-400 capitalize leading-tight mt-0.5">{g.label}</p>
              ))}
              <p className="text-[10px] text-amber-600/70 dark:text-amber-400/60 mt-0.5">Please wait — do not switch phases</p>
            </div>
          </div>
        )}

        {!isLoading && engagement && (
          <PhaseNav
            engagementId={engagementId}
            currentPhase={(engagement as any).currentPhase}
            activePath={phaseKey}
          />
        )}

        {!isLoading && engagementData && (
          <EngagementHealthPanel
            engagementId={engagementId}
            engagement={{
              status: engagementData.status,
              currentPhase: engagementData.currentPhase,
              updatedAt: engagementData.updatedAt,
              clientCanAdvancePhase: engagementData.clientCanAdvancePhase,
              title: engagementData.title,
            }}
          />
        )}

        <div>
          <h1 className="text-xl font-bold mb-4">{phaseName}</h1>
          {children}
        </div>
      </div>

      <GlobalChat engagementId={engagementId} />

      {/* Activity / audit log slide-in panel */}
      {showActivity && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/20 dark:bg-black/40"
            onClick={() => setShowActivity(false)}
          />
          <div className="fixed right-0 top-0 bottom-0 z-50 w-[360px] max-w-full bg-background border-l shadow-xl flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b shrink-0">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-muted-foreground" />
                <h2 className="font-semibold text-sm">Engagement Activity</h2>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1" onClick={loadActivity} disabled={activityLoading}>
                  {activityLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <History className="h-3 w-3" />}
                  Refresh
                </Button>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setShowActivity(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4">
              {activityLoading && activityLog.length === 0 ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : activityLog.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-32 text-center gap-2">
                  <History className="h-6 w-6 text-muted-foreground/40" />
                  <p className="text-sm text-muted-foreground">No activity recorded yet</p>
                </div>
              ) : (
                <div className="relative space-y-3">
                  {activityLog.map((evt, i) => {
                    const meta = CONSOLE_ACTION_LABELS[evt.action] ?? { label: evt.action, color: "text-slate-500", category: "admin" };
                    const isFirst = i === 0;
                    const dotCls =
                      meta.category === "milestone" ? "border-primary text-primary" :
                      meta.category === "client"    ? "border-blue-500 text-blue-500" :
                      meta.category === "content"   ? "border-purple-500 text-purple-500" :
                      meta.category === "review"    ? "border-amber-500 text-amber-500" :
                      meta.category === "issue"     ? "border-red-500 text-red-500" :
                      isFirst                       ? "border-emerald-500 text-emerald-500" :
                                                      "border-muted-foreground/30 text-muted-foreground";
                    const cardCls =
                      meta.category === "milestone" ? "bg-primary/5 border-primary/20" :
                      meta.category === "client"    ? "bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/20" :
                      meta.category === "content"   ? "bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/20" :
                      meta.category === "review"    ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20" :
                      meta.category === "issue"     ? "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20" :
                                                      "bg-card";
                    const absDate = new Date(evt.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
                    return (
                      <div key={evt.id} className="relative pl-7">
                        {i < activityLog.length - 1 && (
                          <div className="absolute left-[11px] top-6 bottom-0 w-px bg-border" />
                        )}
                        <div className={cn("absolute left-0 top-1 w-5 h-5 rounded-full flex items-center justify-center border-2 bg-background shrink-0", dotCls)}>
                          {meta.category === "milestone" ? <ArrowRightLeft className="h-2.5 w-2.5" /> : meta.category === "content" ? <FileText className="h-2.5 w-2.5" /> : <Clock className="h-2.5 w-2.5" />}
                        </div>
                        <div className={cn("p-2.5 rounded-lg border text-sm", cardCls)}>
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center text-[9px] font-bold text-muted-foreground shrink-0">
                                {actInitials(evt.userName)}
                              </div>
                              <span className="font-medium text-xs truncate">{evt.userName}</span>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-[10px] text-muted-foreground whitespace-nowrap">{actTimeAgo(evt.createdAt)}</p>
                              <p className="text-[9px] text-muted-foreground/60 whitespace-nowrap">{absDate}</p>
                            </div>
                          </div>
                          <p className={cn("text-xs font-semibold mb-0.5", meta.color)}>
                            {meta.label}
                          </p>
                          {evt.detail && (
                            <p className="text-xs text-muted-foreground leading-relaxed">{evt.detail}</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="px-4 py-2 border-t shrink-0">
              <p className="text-[10px] text-muted-foreground/60 text-center">Showing up to 100 most recent events. All users visible.</p>
            </div>
          </div>
        </>
      )}

      {/* Completion confirmation dialog */}
      <Dialog open={showCompleteDialog} onOpenChange={setShowCompleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Complete this engagement?</DialogTitle>
            <DialogDescription>
              Actimise will generate an AI completion summary and send a notification email to all client users. The engagement will be marked complete and no further phase advancement will be possible.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowCompleteDialog(false)} disabled={completing}>
              Cancel
            </Button>
            <Button className="bg-green-600 hover:bg-green-700 text-white gap-2" onClick={handleComplete} disabled={completing}>
              {completing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
              {completing ? "Completing…" : "Yes, complete engagement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConsoleLayout>
  );
}
