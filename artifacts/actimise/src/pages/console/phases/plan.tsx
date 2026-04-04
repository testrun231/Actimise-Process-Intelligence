import { useState } from "react";
import { useGetPlan, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Play, ChevronRight, Map, ShieldAlert, Sliders } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const PHASE_LABELS: Record<string, string> = {
  quick_wins: "Quick Wins (0-30d)",
  medium_term: "Medium Term (1-3m)",
  long_term: "Long Term (3-6m)",
};

const IMPACT_COLORS: Record<string, string> = {
  high: "border-l-red-400",
  medium: "border-l-amber-400",
  low: "border-l-green-400",
};

export default function PlanPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetPlan(engId);
  const { data: engagement } = useGetEngagement(engId);
  const [generating, setGenerating] = useState(false);
  const [advancing, setAdvancing] = useState(false);

  const roadmap = (data as any)?.roadmap ?? [];
  const risks = (data as any)?.risks ?? [];
  const decisions = (data as any)?.decisions ?? [];

  const generateRoadmap = async () => {
    setGenerating(true);
    try {
      await apiFetch(`/plan/${engId}/roadmap/generate`, token, { method: "POST" });
      toast({ title: "Roadmap generated" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setGenerating(false);
    }
  };

  const addRisk = async () => {
    const title = prompt("Risk title?");
    const description = prompt("Risk description?");
    if (!title || !description) return;
    try {
      await apiFetch(`/plan/${engId}/risks`, token, {
        method: "POST",
        body: JSON.stringify({ title, description, likelihood: 3, impact: 3 }),
      });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const addDecision = async () => {
    const decision = prompt("Decision made?");
    const rationale = prompt("Rationale?");
    if (!decision) return;
    try {
      await apiFetch(`/plan/${engId}/decisions`, token, {
        method: "POST",
        body: JSON.stringify({ decision, rationale }),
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
      setLocation(`/console/engagement/${engId}/enable`);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setAdvancing(false);
    }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 5: Plan" phaseKey="plan">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const roadmapByPhase = ["quick_wins", "medium_term", "long_term"].map(phase => ({
    phase,
    label: PHASE_LABELS[phase],
    items: roadmap.filter((r: any) => r.phase === phase),
  }));

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 5: Plan" phaseKey="plan">
      <div className="space-y-4">
        <Tabs defaultValue="roadmap">
          <TabsList>
            <TabsTrigger value="roadmap" className="gap-1"><Map className="h-4 w-4" />Roadmap</TabsTrigger>
            <TabsTrigger value="risks" className="gap-1"><ShieldAlert className="h-4 w-4" />Risks</TabsTrigger>
            <TabsTrigger value="decisions" className="gap-1"><Sliders className="h-4 w-4" />Decisions</TabsTrigger>
          </TabsList>

          {/* ROADMAP */}
          <TabsContent value="roadmap" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Implementation roadmap phased by effort and impact</p>
              <Button size="sm" onClick={generateRoadmap} disabled={generating}>
                <Play className={cn("h-4 w-4 mr-2", generating && "animate-pulse")} />
                {generating ? "Generating..." : roadmap.length ? "Regenerate" : "Generate Roadmap"}
              </Button>
            </div>
            {roadmap.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Map className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No roadmap generated yet. Complete Design phase first.</p>
              </div>
            ) : (
              <div className="space-y-6">
                {roadmapByPhase.map(({ phase, label, items }) => (
                  <div key={phase}>
                    <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider mb-3">{label}</h3>
                    {items.length === 0 ? (
                      <p className="text-sm text-muted-foreground italic">No items in this phase</p>
                    ) : (
                      <div className="space-y-2">
                        {items.map((item: any, i: number) => (
                          <div key={item.id} className={cn("pl-3 border-l-4 p-3 rounded-r-lg bg-muted/30", IMPACT_COLORS[item.impactLevel] ?? "border-l-gray-300")}>
                            <div className="flex items-start justify-between">
                              <div className="flex-1">
                                <p className="text-sm font-medium">{item.description}</p>
                                <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                                  {item.owner && <span>Owner: {item.owner}</span>}
                                  {item.timeline && <span>· {item.timeline}</span>}
                                  <span>· Impact: {item.impactLevel}</span>
                                  <span>· Effort: {item.effortLevel}</span>
                                </div>
                                {item.dependencies && (
                                  <p className="text-xs text-muted-foreground mt-1">Depends on: {item.dependencies}</p>
                                )}
                              </div>
                              <Badge variant="outline" className="text-xs ml-2 flex-shrink-0">{item.status}</Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* RISKS */}
          <TabsContent value="risks" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Risk register with likelihood × impact scores</p>
              <Button size="sm" onClick={addRisk}><Play className="h-4 w-4 mr-2" />Add Risk</Button>
            </div>
            {risks.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <ShieldAlert className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No risks logged</p>
                <Button variant="outline" className="mt-3" onClick={addRisk}>Add Risk</Button>
              </div>
            ) : (
              <div className="space-y-3">
                {risks.sort((a: any, b: any) => b.riskScore - a.riskScore).map((risk: any) => (
                  <Card key={risk.id}>
                    <CardContent className="pt-4">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <p className="font-medium">{risk.title}</p>
                            <span className={cn(
                              "text-xs px-2 py-0.5 rounded-full font-bold",
                              risk.riskScore >= 15 ? "bg-red-100 text-red-800" : risk.riskScore >= 9 ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-800"
                            )}>
                              Score: {risk.riskScore}
                            </span>
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">{risk.description}</p>
                          {risk.mitigationAction && (
                            <div className="mt-2 p-2 bg-blue-50 rounded text-xs text-blue-800">
                              Mitigation: {risk.mitigationAction}
                            </div>
                          )}
                        </div>
                        <div className="ml-4 text-center">
                          <p className="text-xs text-muted-foreground">L×I</p>
                          <p className="text-sm">{risk.likelihood}×{risk.impact}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* DECISIONS */}
          <TabsContent value="decisions" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Decision log for this engagement</p>
              <Button size="sm" onClick={addDecision}><Play className="h-4 w-4 mr-2" />Log Decision</Button>
            </div>
            {decisions.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Sliders className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No decisions logged</p>
              </div>
            ) : (
              <div className="space-y-3">
                {decisions.map((d: any) => (
                  <Card key={d.id}>
                    <CardContent className="pt-4">
                      <p className="font-medium">{d.decision}</p>
                      {d.rationale && <p className="text-sm text-muted-foreground mt-1">{d.rationale}</p>}
                      {d.decisionMaker && <p className="text-xs text-muted-foreground mt-1">Decision maker: {d.decisionMaker}</p>}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

        <div className="flex justify-end pt-4 border-t">
          <Button onClick={advancePhase} disabled={advancing || (engagement as any)?.currentPhase > 5}>
            {(engagement as any)?.currentPhase > 5 ? "Already Advanced" : advancing ? "Advancing..." : "Complete Plan → Enable"}
            {!advancing && (engagement as any)?.currentPhase === 5 && <ChevronRight className="h-4 w-4 ml-2" />}
          </Button>
        </div>
      </div>
    </EngagementLayout>
  );
}
