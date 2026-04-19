import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useGetEngagementsDashboard, useGetEngagements } from "@workspace/api-client-react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, TrendingUp, Briefcase, Building2, CheckCircle, Bell, ArrowRight, Clock, Activity, AlertTriangle, Star, FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";

const PHASE_NAMES = ["", "Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];
const STATUS_COLORS: Record<string, string> = {
  active: "bg-green-100 text-green-800 dark:text-green-300",
  complete: "bg-blue-100 text-blue-800 dark:text-blue-300",
  paused: "bg-amber-100 text-amber-800 dark:text-amber-300",
  cancelled: "bg-red-100 dark:bg-red-500/15 text-red-800 dark:text-red-300",
};

function timeAgo(ts: string) {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  const hrs = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  if (hrs < 24) return `${hrs}h ago`;
  return `${days}d ago`;
}

export default function ConsoleDashboard() {
  const [, setLocation] = useLocation();
  const { token } = useAuth();
  const { data: dashboard, isLoading: dashLoading } = useGetEngagementsDashboard();
  const { data: engagements, isLoading: engLoading } = useGetEngagements();

  const isLoading = dashLoading || engLoading;

  // Pipeline stat
  const [pipelineCount, setPipelineCount] = useState<number | null>(null);
  // Eval quality
  const [evalScore, setEvalScore] = useState<number | null | undefined>(undefined); // undefined = loading

  useEffect(() => {
    apiFetch<any[]>("/pipeline", token).then(data => {
      setPipelineCount(data.filter((p: any) => p.stage !== "lost").length);
    }).catch(() => setPipelineCount(null));
    apiFetch<any[]>("/eval/runs?limit=1", token).then(data => {
      setEvalScore(Array.isArray(data) && data.length > 0 ? (data[0].overallScore ?? null) : null);
    }).catch(() => setEvalScore(null));
  }, [token]);

  const pendingReviews = ((engagements as any[]) ?? []).filter(
    (e) => e.phaseReviewRequestedAt && e.status === "active"
  );

  const activeEngagements = ((engagements as any[]) ?? []).filter(e => e.status === "active");

  // Compute "Needs attention" items
  interface AttentionItem { id: number; title: string; org: string; priority: "high" | "medium"; reason: string; icon: any }
  const attentionItems: AttentionItem[] = [];
  ((engagements as any[]) ?? []).forEach((e) => {
    if (e.status !== "active") return;
    const daysSince = (Date.now() - new Date(e.updatedAt).getTime()) / 86400000;
    if (e.phaseReviewRequestedAt) {
      attentionItems.push({ id: e.id, title: e.title, org: e.organisationName ?? "", priority: "high", reason: "Phase review requested", icon: Bell });
    } else if (e.feedbackAvg !== null && e.feedbackAvg !== undefined && e.feedbackAvg < 3.5) {
      attentionItems.push({ id: e.id, title: e.title, org: e.organisationName ?? "", priority: "high", reason: `Client satisfaction ${e.feedbackAvg}/5`, icon: Star });
    } else if (daysSince > 21) {
      attentionItems.push({ id: e.id, title: e.title, org: e.organisationName ?? "", priority: "high", reason: `No activity for ${Math.round(daysSince)}d`, icon: AlertTriangle });
    } else if (daysSince > 14) {
      attentionItems.push({ id: e.id, title: e.title, org: e.organisationName ?? "", priority: "medium", reason: `Stalled for ${Math.round(daysSince)}d`, icon: Clock });
    }
  });

  // "Active this month" — active engagements updated in last 30 days
  const thirtyDaysAgo = Date.now() - 30 * 86400000;
  const activeThisMonth = activeEngagements.filter(e => new Date(e.updatedAt).getTime() > thirtyDaysAgo).length;

  return (
    <ConsoleLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
            <p className="text-muted-foreground">Process Intelligence Platform</p>
          </div>
          <Button onClick={() => setLocation("/console/engagements/new")}>
            <Plus className="h-4 w-4 mr-2" />
            New Engagement
          </Button>
        </div>

        {/* Needs attention section */}
        {!isLoading && (
          attentionItems.length === 0 ? (
            <div className="rounded-xl border border-green-200 dark:border-green-500/30 bg-green-50 dark:bg-green-500/5 px-4 py-3 flex items-center gap-3">
              <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400 shrink-0" />
              <p className="text-sm font-medium text-green-800 dark:text-green-300">All engagements on track</p>
            </div>
          ) : (
            <div className="rounded-xl border-2 border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/5 p-4 space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
                <p className="text-sm font-semibold text-red-900 dark:text-red-200">
                  {attentionItems.length === 1 ? "1 engagement needs attention" : `${attentionItems.length} engagements need attention`}
                </p>
              </div>
              {attentionItems.map(item => (
                <button
                  key={`${item.id}-${item.reason}`}
                  onClick={() => setLocation(`/console/engagement/${item.id}/discovery`)}
                  className={cn(
                    "w-full text-left flex items-center justify-between p-3 rounded-lg border transition-colors group",
                    item.priority === "high"
                      ? "bg-white dark:bg-red-500/5 border-red-200 dark:border-red-500/20 hover:bg-red-50 dark:hover:bg-red-500/10"
                      : "bg-white dark:bg-amber-500/5 border-amber-200 dark:border-amber-500/20 hover:bg-amber-50 dark:hover:bg-amber-500/10"
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={cn("w-7 h-7 rounded-full flex items-center justify-center shrink-0", item.priority === "high" ? "bg-red-100 dark:bg-red-500/20" : "bg-amber-100 dark:bg-amber-500/20")}>
                      <item.icon className={cn("h-3.5 w-3.5", item.priority === "high" ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400")} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-sm truncate">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{item.org} · {item.reason}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-2">
                    <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", item.priority === "high" ? "bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300" : "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300")}>
                      {item.priority === "high" ? "High" : "Medium"}
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              ))}
            </div>
          )
        )}

        {/* Pending phase review alert */}
        {!isLoading && pendingReviews.length > 0 && (
          <div className="rounded-xl border-2 border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4">
            <div className="flex items-start gap-3 mb-3">
              <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-500/20 flex items-center justify-center shrink-0">
                <Bell className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <p className="font-semibold text-sm text-amber-900 dark:text-amber-200">
                  {pendingReviews.length === 1
                    ? "1 engagement needs your review"
                    : `${pendingReviews.length} engagements need your review`}
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                  Your clients have completed a phase and are waiting for you to review and progress them.
                </p>
              </div>
            </div>
            <div className="space-y-2">
              {pendingReviews.map((eng: any) => (
                <button
                  key={eng.id}
                  onClick={() => setLocation(`/console/engagement/${eng.id}/${PHASE_NAMES[eng.currentPhase]?.toLowerCase() ?? "discovery"}`)}
                  className="w-full text-left flex items-center justify-between p-3 rounded-lg bg-white dark:bg-amber-500/5 border border-amber-200 dark:border-amber-500/20 hover:bg-amber-50 dark:hover:bg-amber-500/10 transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-500/20 flex items-center justify-center text-amber-800 dark:text-amber-300 text-xs font-bold shrink-0">
                      {eng.currentPhase}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-sm truncate text-amber-900 dark:text-amber-100">{eng.title}</p>
                      <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
                        <span>{eng.organisationName}</span>
                        <span>·</span>
                        <span>Phase {eng.currentPhase}: {PHASE_NAMES[eng.currentPhase]}</span>
                        {eng.phaseReviewRequestedAt && (
                          <>
                            <span>·</span>
                            <Clock className="h-3 w-3 inline" />
                            <span>{timeAgo(eng.phaseReviewRequestedAt)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 ml-2 group-hover:translate-x-0.5 transition-transform" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Eval quality warning */}
        {evalScore !== undefined && (evalScore === null || evalScore < 80) && (
          <div className={cn(
            "rounded-xl border px-4 py-3 flex items-center justify-between gap-3",
            evalScore === null
              ? "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40"
              : "border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10"
          )}>
            <div className="flex items-center gap-2.5">
              <FlaskConical className={cn("h-4 w-4 shrink-0", evalScore === null ? "text-slate-500" : "text-amber-600 dark:text-amber-400")} />
              <p className={cn("text-sm font-medium", evalScore === null ? "text-slate-700 dark:text-slate-300" : "text-amber-800 dark:text-amber-300")}>
                {evalScore === null
                  ? "AI evaluation has never been run — consider running a check to verify classification quality."
                  : `AI classification score is ${evalScore}% — below the 80% quality threshold.`}
              </p>
            </div>
            <Button variant="outline" size="sm" className="shrink-0 text-xs" onClick={() => setLocation("/console/eval")}>
              Go to Eval
            </Button>
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
          {[
            { label: "Total", value: dashboard?.totalEngagements, icon: Briefcase, color: "bg-primary/10 text-primary", onClick: undefined },
            { label: "Active", value: dashboard?.activeEngagements, icon: TrendingUp, color: "bg-green-100 text-green-600", onClick: undefined },
            { label: "Complete", value: dashboard?.completedEngagements, icon: CheckCircle, color: "bg-blue-100 text-blue-600", onClick: undefined },
            { label: "Clients", value: dashboard?.totalOrganisations, icon: Building2, color: "bg-purple-100 text-purple-600", onClick: undefined },
            { label: "Active this month", value: isLoading ? undefined : activeThisMonth, icon: Activity, color: "bg-amber-100 text-amber-600", onClick: undefined },
            { label: "Pipeline", value: pipelineCount ?? 0, icon: TrendingUp, color: "bg-teal-100 text-teal-600", onClick: () => setLocation("/console/pipeline") },
          ].map(stat => (
            <Card key={stat.label} className={stat.onClick ? "cursor-pointer hover:shadow-md transition-shadow" : ""} onClick={stat.onClick}>
              <CardContent className="pt-4">
                <div className="flex items-center gap-3">
                  <div className={cn("h-10 w-10 rounded-lg flex items-center justify-center", stat.color)}>
                    <stat.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">
                      {isLoading ? <Skeleton className="h-7 w-8 inline-block" /> : (stat.value ?? 0)}
                    </p>
                    <p className="text-xs text-muted-foreground">{stat.label}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Engagements</CardTitle>
              <CardDescription>All client engagements</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => setLocation("/console/engagements")}>
              View All
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>
            ) : !engagements?.length ? (
              <div className="text-center py-8 text-muted-foreground">
                <Briefcase className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium">No engagements yet</p>
                <p className="text-sm">Create your first engagement to get started</p>
                <Button className="mt-4" onClick={() => setLocation("/console/engagements/new")}>
                  <Plus className="h-4 w-4 mr-2" /> New Engagement
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {(engagements as any[]).slice(0, 10).map((eng) => (
                  <button
                    key={eng.id}
                    onClick={() => setLocation(`/console/engagement/${eng.id}/discovery`)}
                    className="w-full text-left flex items-center justify-between p-3 rounded-lg border hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium truncate">{eng.title}</p>
                        <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", STATUS_COLORS[eng.status] ?? STATUS_COLORS.active)}>
                          {eng.status}
                        </span>
                        {eng.phaseReviewRequestedAt && (
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 flex items-center gap-1">
                            <Bell className="h-2.5 w-2.5" />
                            Review needed
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground">{eng.organisationName}</p>
                    </div>
                    <div className="ml-4 flex items-center gap-2">
                      <div className="text-right hidden sm:block">
                        <p className="text-xs text-muted-foreground">Phase</p>
                        <p className="text-sm font-medium">{PHASE_NAMES[eng.currentPhase]}</p>
                      </div>
                      <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-bold">
                        {eng.currentPhase}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </ConsoleLayout>
  );
}
