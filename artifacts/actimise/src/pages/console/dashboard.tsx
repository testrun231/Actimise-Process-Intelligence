import { useLocation } from "wouter";
import { useGetEngagementsDashboard, useGetEngagements } from "@workspace/api-client-react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, TrendingUp, Briefcase, Building2, CheckCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const PHASE_NAMES = ["", "Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];
const STATUS_COLORS: Record<string, string> = {
  active: "bg-green-100 text-green-800 dark:text-green-300",
  complete: "bg-blue-100 text-blue-800 dark:text-blue-300",
  paused: "bg-amber-100 text-amber-800 dark:text-amber-300",
  cancelled: "bg-red-100 dark:bg-red-500/15 text-red-800 dark:text-red-300",
};

export default function ConsoleDashboard() {
  const [, setLocation] = useLocation();
  const { data: dashboard, isLoading: dashLoading } = useGetEngagementsDashboard();
  const { data: engagements, isLoading: engLoading } = useGetEngagements();

  const isLoading = dashLoading || engLoading;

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

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: "Total", value: dashboard?.totalEngagements, icon: Briefcase, color: "bg-primary/10 text-primary" },
            { label: "Active", value: dashboard?.activeEngagements, icon: TrendingUp, color: "bg-green-100 text-green-600" },
            { label: "Complete", value: dashboard?.completedEngagements, icon: CheckCircle, color: "bg-blue-100 text-blue-600" },
            { label: "Clients", value: dashboard?.totalOrganisations, icon: Building2, color: "bg-purple-100 text-purple-600" },
          ].map(stat => (
            <Card key={stat.label}>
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
