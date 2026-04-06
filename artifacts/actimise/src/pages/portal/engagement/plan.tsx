import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { PhaseGuide } from "@/components/PhaseGuide";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { RefreshCw, Calendar, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const STATUS_COLORS: Record<string, string> = {
  planned: "bg-slate-100 text-slate-700",
  in_progress: "bg-blue-100 text-blue-700",
  complete: "bg-green-100 text-green-700",
  blocked: "bg-red-100 text-red-700",
  deferred: "bg-amber-100 text-amber-700",
};

const PRIORITY_COLORS: Record<string, string> = {
  critical: "text-red-600",
  high: "text-orange-600",
  medium: "text-amber-600",
  low: "text-slate-500",
};

export default function PortalPlanPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/plan/${engId}`, token);
      setData(d);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  const generatePlan = async () => {
    setGenerating(true);
    try {
      await apiFetch(`/plan/${engId}/generate`, token, { method: "POST" });
      toast({ title: "Plan generated", description: "Your implementation roadmap is ready." });
      await load();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(false); }
  };

  const roadmap = data?.roadmap ?? [];
  const risks = data?.risks ?? [];
  const decisions = data?.decisions ?? [];
  const successMetrics = data?.successMetrics ?? [];

  const complete = roadmap.filter((r: any) => r.status === "complete").length;
  const inProgress = roadmap.filter((r: any) => r.status === "in_progress").length;
  const progress = roadmap.length > 0 ? Math.round((complete / roadmap.length) * 100) : 0;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="plan">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="plan">
      <div className="space-y-5">
        <PhaseGuide phaseKey="plan" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 5: Plan</h1>
            <p className="text-muted-foreground mt-1">
              Your implementation roadmap — a prioritised list of actions to turn the design into reality.
            </p>
          </div>
          <Button onClick={generatePlan} disabled={generating} className="shrink-0">
            <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
            {generating ? "Planning..." : roadmap.length > 0 ? "Regenerate" : "Generate Plan"}
          </Button>
        </div>

        {roadmap.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <Calendar className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p className="font-semibold text-lg mb-2">No implementation plan yet</p>
              <p className="text-sm mb-6 max-w-md mx-auto">
                Complete the Design phase first, then generate your implementation roadmap.
              </p>
              <Button size="lg" onClick={generatePlan} disabled={generating}>
                {generating ? "Generating your plan..." : "Generate Implementation Plan"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            <AiDraftBanner clientFacing />

            {/* Progress */}
            <Card>
              <CardContent className="pt-4">
                <div className="flex justify-between text-sm mb-2">
                  <span className="font-medium">{complete} of {roadmap.length} actions complete</span>
                  <span className="text-muted-foreground">{inProgress} in progress</span>
                </div>
                <Progress value={progress} className="h-2" />
              </CardContent>
            </Card>

            {/* Roadmap */}
            <Card>
              <CardHeader>
                <CardTitle>Implementation Roadmap</CardTitle>
                <CardDescription>Your prioritised action list</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {roadmap.map((item: any, idx: number) => (
                  <div key={item.id} className="flex gap-3 items-start p-3 border rounded-lg">
                    <div className="shrink-0 mt-0.5">
                      {item.status === "complete"
                        ? <CheckCircle2 className="h-5 w-5 text-green-500" />
                        : item.status === "in_progress"
                        ? <Clock className="h-5 w-5 text-blue-500" />
                        : <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-2 flex-wrap">
                        <p className={cn("font-medium", item.status === "complete" && "line-through text-muted-foreground")}>{item.title}</p>
                        <span className={cn("text-xs px-2 py-0.5 rounded-full capitalize", STATUS_COLORS[item.status] ?? "bg-gray-100")}>
                          {item.status?.replace("_", " ")}
                        </span>
                        {item.priority && (
                          <span className={cn("text-xs font-medium capitalize", PRIORITY_COLORS[item.priority] ?? "")}>
                            {item.priority}
                          </span>
                        )}
                      </div>
                      {item.description && <p className="text-sm text-muted-foreground mt-1">{item.description}</p>}
                      <div className="flex gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                        {item.owner && <span>Owner: {item.owner}</span>}
                        {item.targetDate && <span>Target: {new Date(item.targetDate).toLocaleDateString()}</span>}
                        {item.estimatedDuration && <span>Duration: {item.estimatedDuration}</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Risks */}
            {risks.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-amber-500" /> Risks to Manage</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {risks.map((risk: any) => (
                    <div key={risk.id} className="p-3 border rounded-lg">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium">{risk.description}</p>
                        {risk.severity && <Badge variant="outline" className="shrink-0 capitalize text-xs">{risk.severity}</Badge>}
                      </div>
                      {risk.mitigationStrategy && <p className="text-sm text-muted-foreground mt-1">Mitigation: {risk.mitigationStrategy}</p>}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Success metrics */}
            {successMetrics.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Success Metrics</CardTitle>
                  <CardDescription>How you'll know the plan is working</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {successMetrics.map((m: any) => (
                    <div key={m.id} className="flex items-center justify-between p-3 border rounded-lg">
                      <div>
                        <p className="font-medium">{m.metricName}</p>
                        {m.targetValue && <p className="text-sm text-muted-foreground">Target: {m.targetValue} {m.unit}</p>}
                      </div>
                      {m.currentValue && (
                        <div className="text-right">
                          <p className="text-lg font-bold">{m.currentValue}</p>
                          <p className="text-xs text-muted-foreground">{m.unit}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </PortalEngagementLayout>
  );
}
