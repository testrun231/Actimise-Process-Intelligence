import { useState } from "react";
import { useGetImplement, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { ChevronRight, CheckCircle2, Circle, Clock, AlertCircle, Plus } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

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
  const [updatingId, setUpdatingId] = useState<number | null>(null);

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

  const advancePhase = async () => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, { method: "POST" });
      setLocation(`/console/engagement/${engId}/measure`);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setAdvancing(false);
    }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 7: Implement" phaseKey="implement">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const PHASE_NAMES: Record<string, string> = {
    quick_wins: "Quick Wins",
    medium_term: "Medium Term",
    long_term: "Long Term",
  };

  const byPhase = ["quick_wins", "medium_term", "long_term"].map(p => ({
    phase: p,
    label: PHASE_NAMES[p],
    items: roadmap.filter((r: any) => r.phase === p),
  }));

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 7: Implement" phaseKey="implement">
      <div className="space-y-4">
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
          <TabsContent value="roadmap" className="mt-4 space-y-6">
            {byPhase.map(({ phase, label, items }) => (
              <div key={phase}>
                <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider mb-3">{label}</h3>
                {items.length === 0 ? (
                  <p className="text-sm text-muted-foreground italic">No items in this phase</p>
                ) : (
                  <div className="space-y-2">
                    {items.map((item: any) => (
                      <div key={item.id} className="flex items-center gap-3 p-3 border rounded-lg hover:bg-muted/30 transition-colors">
                        <div className="flex-shrink-0">{STATUS_ICONS[item.status] ?? STATUS_ICONS.planned}</div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{item.description}</p>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                            {item.owner && <span>{item.owner}</span>}
                            {item.timeline && <span>· {item.timeline}</span>}
                          </div>
                        </div>
                        <Select
                          value={item.status}
                          onValueChange={v => updateStatus(item.id, v)}
                          disabled={updatingId === item.id}
                        >
                          <SelectTrigger className="w-32 h-7 text-xs">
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
                                issue.status === "open" ? "bg-red-50 text-red-800 border-red-300" : "bg-green-50 text-green-800 border-green-300"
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

        <div className="flex justify-end pt-4 border-t">
          <Button onClick={advancePhase} disabled={advancing || (engagement as any)?.currentPhase > 7}>
            {(engagement as any)?.currentPhase > 7 ? "Already Advanced" : advancing ? "Advancing..." : "Complete Implement → Measure"}
            {!advancing && (engagement as any)?.currentPhase === 7 && <ChevronRight className="h-4 w-4 ml-2" />}
          </Button>
        </div>
      </div>
    </EngagementLayout>
  );
}
