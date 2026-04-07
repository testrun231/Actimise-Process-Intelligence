import { useState } from "react";
import { useGetPlan, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { SmartNextStep } from "@/components/SmartNextStep";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Play, ChevronRight, Map, ShieldAlert, Sliders, Wand2, AlertTriangle, CheckCircle2, Zap, Clock, User, GitBranch, ChevronDown } from "lucide-react";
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
  const [generatingRisks, setGeneratingRisks] = useState(false);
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

  const generateRisks = async () => {
    setGeneratingRisks(true);
    try {
      await apiFetch(`/plan/${engId}/risks/generate`, token, { method: "POST" });
      toast({ title: "Risk register generated", description: "Risks linked to each recommendation and roadmap item." });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setGeneratingRisks(false);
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
        <SmartNextStep
          phaseKey="plan"
          steps={[
            {
              id: "no-roadmap",
              condition: roadmap.length === 0,
              emoji: "🗓️",
              priority: "urgent",
              title: "Generate your implementation roadmap",
              description: "The plan phase turns your recommendations into a timed action list. Click 'Generate Roadmap' and the AI will create a prioritised list of changes — split into quick wins (this month), medium term (1–3 months), and longer-term improvements.",
              tip: "Quick wins are things that can be done immediately with little cost. These are a great way to show early progress to your team.",
            },
            {
              id: "no-risks",
              condition: roadmap.length > 0 && risks.length === 0,
              emoji: "⚠️",
              title: "Identify your risks",
              description: `You have ${roadmap.length} roadmap item${roadmap.length === 1 ? "" : "s"}. Now switch to the Risks tab and generate your risk register — this lists the things that could get in the way of the plan, and what you'll do about each one.`,
            },
            {
              id: "all-done",
              condition: roadmap.length > 0 && risks.length > 0,
              emoji: "✅",
              title: "Plan is ready!",
              description: `You have a roadmap and ${risks.length} risk${risks.length === 1 ? "" : "s"} identified. Review everything, then advance to the Enable phase.`,
            },
          ]}
        />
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
                {/* Quick Wins callout */}
                {roadmap.filter((i: any) => i.phase === "quick_wins" || i.impactLevel === "high" && i.effortLevel === "low").length > 0 && (
                  <div className="flex items-start gap-3 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <Zap className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-emerald-800">Quick Wins available</p>
                      <p className="text-xs text-emerald-700 mt-0.5">
                        {roadmap.filter((i: any) => i.phase === "quick_wins" || (i.impactLevel === "high" && i.effortLevel === "low")).length} item{roadmap.filter((i: any) => i.phase === "quick_wins").length !== 1 ? "s" : ""} can be started immediately — high impact, low effort. Tackle these first to build momentum.
                      </p>
                    </div>
                  </div>
                )}
                {roadmapByPhase.map(({ phase, label, items }) => (
                  <div key={phase}>
                    <div className="flex items-center gap-2 mb-3">
                      <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider">{label}</h3>
                      <span className="bg-slate-100 text-slate-600 text-xs font-medium px-2 py-0.5 rounded-full">{items.length}</span>
                      {phase === "quick_wins" && <span className="bg-emerald-100 text-emerald-700 text-xs font-medium px-2 py-0.5 rounded-full flex items-center gap-1"><Zap className="h-3 w-3" />Start now</span>}
                    </div>
                    {items.length === 0 ? (
                      <p className="text-sm text-muted-foreground italic">No items in this phase</p>
                    ) : (
                      <div className="space-y-2">
                        {items.map((item: any, i: number) => (
                          <details key={item.id} className="group">
                            <summary className={cn("flex items-start gap-3 pl-3 border-l-4 p-3 rounded-r-lg bg-muted/30 cursor-pointer list-none", IMPACT_COLORS[item.impactLevel] ?? "border-l-gray-300")}>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="text-sm font-medium">{item.description}</p>
                                  {item.impactLevel === "high" && item.effortLevel === "low" && (
                                    <span className="bg-emerald-100 text-emerald-700 text-xs font-medium px-1.5 py-0.5 rounded flex items-center gap-0.5">
                                      <Zap className="h-2.5 w-2.5" />Quick Win
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 mt-1.5 text-xs text-muted-foreground flex-wrap">
                                  {item.owner && (
                                    <span className="flex items-center gap-1"><User className="h-3 w-3" />{item.owner}</span>
                                  )}
                                  {item.timeline && (
                                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{item.timeline}</span>
                                  )}
                                  <span className={cn("px-1.5 py-0.5 rounded text-xs font-medium capitalize",
                                    item.impactLevel === "high" ? "bg-red-100 text-red-700" :
                                    item.impactLevel === "medium" ? "bg-amber-100 text-amber-700" : "bg-green-100 text-green-700"
                                  )}>{item.impactLevel} impact</span>
                                  <span className={cn("px-1.5 py-0.5 rounded text-xs font-medium capitalize",
                                    item.effortLevel === "high" ? "bg-red-100 text-red-700" :
                                    item.effortLevel === "medium" ? "bg-amber-100 text-amber-700" : "bg-green-100 text-green-700"
                                  )}>{item.effortLevel} effort</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 ml-2 shrink-0">
                                <Badge variant="outline" className="text-xs capitalize">{item.status?.replace("_", " ")}</Badge>
                                <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
                              </div>
                            </summary>
                            <div className={cn("ml-3 mt-0 pl-4 border-l-4 py-3 space-y-2 text-xs rounded-r-lg bg-white", IMPACT_COLORS[item.impactLevel] ?? "border-l-gray-300")}>
                              {item.dependencies && (
                                <div className="flex items-start gap-1.5 text-amber-700 bg-amber-50 border border-amber-100 rounded p-2">
                                  <GitBranch className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                  <div>
                                    <p className="font-semibold mb-0.5">Preconditions / depends on</p>
                                    <p>{item.dependencies}</p>
                                  </div>
                                </div>
                              )}
                              <div className="grid grid-cols-2 gap-2">
                                {item.owner && <div><p className="text-muted-foreground">Accountable owner</p><p className="font-medium">{item.owner}</p></div>}
                                {item.timeline && <div><p className="text-muted-foreground">Target timeline</p><p className="font-medium">{item.timeline}</p></div>}
                                <div><p className="text-muted-foreground">Expected impact</p><p className="font-medium capitalize">{item.impactLevel}</p></div>
                                <div><p className="text-muted-foreground">Delivery effort</p><p className="font-medium capitalize">{item.effortLevel}</p></div>
                              </div>
                            </div>
                          </details>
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
            <div className="flex justify-between items-center gap-3">
              <p className="text-sm text-muted-foreground">Risk register — auto-generated and linked to each recommendation and roadmap item</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={addRisk} disabled={generatingRisks}>
                  <Play className="h-4 w-4 mr-2" />Add Manual
                </Button>
                <Button size="sm" onClick={generateRisks} disabled={generatingRisks || roadmap.length === 0}>
                  <Wand2 className={cn("h-4 w-4 mr-2", generatingRisks && "animate-pulse")} />
                  {generatingRisks ? "Generating..." : risks.length ? "Regenerate Risks" : "Auto-Generate Risks"}
                </Button>
              </div>
            </div>
            {risks.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <ShieldAlert className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium mb-1">No risks logged</p>
                <p className="text-xs mb-4">{roadmap.length === 0 ? "Generate a roadmap first, then auto-generate risks." : "Click 'Auto-Generate Risks' to create AI-linked risks for each recommendation."}</p>
                {roadmap.length > 0 && (
                  <Button onClick={generateRisks} disabled={generatingRisks}>
                    <Wand2 className="h-4 w-4 mr-2" />Auto-Generate Risks
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {(() => {
                  const critical = risks.filter((r: any) => r.riskScore >= 15);
                  const high = risks.filter((r: any) => r.riskScore >= 9 && r.riskScore < 15);
                  const moderate = risks.filter((r: any) => r.riskScore < 9);
                  const groups = [
                    { label: "Critical Risk", colour: "bg-red-50 border-red-200", dot: "bg-red-500", items: critical },
                    { label: "High Risk", colour: "bg-amber-50 border-amber-200", dot: "bg-amber-500", items: high },
                    { label: "Moderate Risk", colour: "bg-green-50 border-green-200", dot: "bg-green-500", items: moderate },
                  ].filter(g => g.items.length > 0);
                  return groups.map(group => (
                    <div key={group.label}>
                      <div className="flex items-center gap-2 mb-2">
                        <div className={cn("w-2 h-2 rounded-full", group.dot)} />
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</span>
                        <span className="text-xs text-muted-foreground">({group.items.length})</span>
                      </div>
                      <div className="space-y-2">
                        {group.items.sort((a: any, b: any) => b.riskScore - a.riskScore).map((risk: any) => (
                          <Card key={risk.id} className={cn("border", group.colour)}>
                            <CardContent className="pt-4 pb-3">
                              <div className="flex items-start gap-3">
                                <div className="flex-shrink-0 text-center min-w-[48px]">
                                  <div className={cn(
                                    "text-lg font-bold leading-none",
                                    risk.riskScore >= 15 ? "text-red-600" : risk.riskScore >= 9 ? "text-amber-600" : "text-green-600"
                                  )}>{risk.riskScore}</div>
                                  <div className="text-xs text-muted-foreground">{risk.likelihood}×{risk.impact}</div>
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap mb-1">
                                    <p className="font-medium text-sm">{risk.title}</p>
                                    {risk.category && (
                                      <Badge variant="outline" className="text-xs capitalize">{risk.category.replace(/_/g, " ")}</Badge>
                                    )}
                                    {risk.owner && (
                                      <span className="text-xs text-muted-foreground">Owner: {risk.owner}</span>
                                    )}
                                  </div>
                                  <p className="text-sm text-muted-foreground">{risk.description}</p>
                                  {risk.mitigationAction && (
                                    <div className="mt-2 p-2.5 bg-blue-50 border border-blue-100 rounded-md">
                                      <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide mb-1">Mitigation</p>
                                      <p className="text-xs text-blue-800 leading-relaxed">{risk.mitigationAction}</p>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </div>
                  ));
                })()}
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
