import { useState, useEffect } from "react";
import { useGetDesign, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { ProcessMapDiagram } from "@/components/ProcessMapDiagram";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Play, ChevronRight, Lightbulb, Monitor, Users, AlertTriangle, GitMerge, Loader2 } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const PRIORITY_COLORS: Record<string, string> = {
  high: "bg-red-100 text-red-800",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-green-100 text-green-800",
};

export default function DesignPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetDesign(engId);
  const { data: engagement } = useGetEngagement(engId);
  const [generating, setGenerating] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [tobeSteps, setTobeSteps] = useState<any[]>([]);

  const recommendations = (data as any)?.recommendations ?? [];
  const techRecs = (data as any)?.techRecommendations ?? [];
  const raciMatrix = (data as any)?.raciMatrix ?? [];
  const changeImpacts = (data as any)?.changeImpacts ?? [];

  useEffect(() => {
    apiFetch<any>(`/design/${engId}/tobe-map`, token).then(m => { setTobeSteps(m?.steps ?? []); }).catch(() => {});
  }, [engId, token]);

  const generate = async (type: string) => {
    setGenerating(type);
    try {
      const endpoints: Record<string, string> = {
        recommendations: `/design/${engId}/recommendations/generate`,
        techRecs: `/design/${engId}/tech-recommendations/generate`,
        raci: `/design/${engId}/raci/generate`,
        changeImpact: `/design/${engId}/change-impact/generate`,
      };
      await apiFetch(endpoints[type], token, { method: "POST" });
      toast({ title: "Generated successfully" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally {
      setGenerating(null);
    }
  };

  const generateTobeMap = async () => {
    setGenerating("tobeMap");
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/generate`, token, { method: "POST" });
      setTobeSteps(result?.steps ?? []);
      toast({ title: "TO-BE map generated" });
    } catch (err: any) {
      toast({ title: "TO-BE map failed", description: err.message, variant: "destructive" });
    } finally {
      setGenerating(null);
    }
  };

  const advancePhase = async () => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, { method: "POST" });
      setLocation(`/console/engagement/${engId}/plan`);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setAdvancing(false);
    }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 4: Design" phaseKey="design">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 4: Design" phaseKey="design">
      <div className="space-y-4">
        <Tabs defaultValue="recommendations">
          <TabsList>
            <TabsTrigger value="recommendations">Recommendations</TabsTrigger>
            <TabsTrigger value="tech">Technology</TabsTrigger>
            <TabsTrigger value="raci">RACI Matrix</TabsTrigger>
            <TabsTrigger value="change">Change Impact</TabsTrigger>
            <TabsTrigger value="tobe" className="gap-1.5"><GitMerge className="h-3.5 w-3.5" />TO-BE Map</TabsTrigger>
          </TabsList>

          {/* RECOMMENDATIONS */}
          <TabsContent value="recommendations" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">AI-generated process improvement recommendations</p>
              <Button size="sm" onClick={() => generate("recommendations")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "recommendations" && "animate-pulse")} />
                {generating === "recommendations" ? "Generating..." : recommendations.length ? "Regenerate" : "Generate Recommendations"}
              </Button>
            </div>
            {recommendations.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Lightbulb className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No recommendations yet. Complete the Diagnose phase first, then generate recommendations.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner />
                {recommendations.map((r: any, i: number) => (
                  <Card key={r.id}>
                    <CardContent className="pt-4">
                      <div className="flex items-start gap-3">
                        <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-bold flex-shrink-0 mt-0.5">
                          {i + 1}
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <p className="font-medium">{r.title}</p>
                            <span className={cn("text-xs px-2 py-0.5 rounded-full", PRIORITY_COLORS[r.priority])}>
                              {r.priority}
                            </span>
                            <span className="text-xs text-muted-foreground">Effort: {r.effort}</span>
                          </div>
                          <p className="text-sm text-muted-foreground">{r.description}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* TECH RECOMMENDATIONS */}
          <TabsContent value="tech" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">AI-recommended technology solutions</p>
              <Button size="sm" onClick={() => generate("techRecs")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "techRecs" && "animate-pulse")} />
                {generating === "techRecs" ? "Generating..." : techRecs.length ? "Regenerate" : "Generate Tech Recs"}
              </Button>
            </div>
            {techRecs.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Monitor className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No technology recommendations yet</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner message="AI Draft — Technology recommendations require independent validation before presentation to the client." />
                {techRecs.map((t: any) => (
                  <Card key={t.id}>
                    <CardContent className="pt-4">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <p className="font-semibold">{t.productName}</p>
                            {t.priceTier && <Badge variant="outline" className="text-xs">{t.priceTier}</Badge>}
                            <Badge variant="outline" className="text-xs">{t.implementationComplexity} complexity</Badge>
                          </div>
                          <p className="text-sm text-muted-foreground mb-2">{t.problemSolved}</p>
                          {t.integrationConsiderations && (
                            <p className="text-xs text-muted-foreground">Integration: {t.integrationConsiderations}</p>
                          )}
                          {t.alternatives && (
                            <p className="text-xs text-muted-foreground">Alternatives: {t.alternatives}</p>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* RACI MATRIX */}
          <TabsContent value="raci" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Roles and responsibilities matrix</p>
              <Button size="sm" onClick={() => generate("raci")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "raci" && "animate-pulse")} />
                {generating === "raci" ? "Generating..." : raciMatrix.length ? "Regenerate" : "Generate RACI"}
              </Button>
            </div>
            {raciMatrix.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No RACI matrix yet</p>
              </div>
            ) : (
              <div className="space-y-2">
                <AiDraftBanner />
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th className="text-left p-3 font-medium">Process Step</th>
                        <th className="text-left p-3 font-medium">Responsible</th>
                        <th className="text-left p-3 font-medium">Accountable</th>
                        <th className="text-left p-3 font-medium">Consulted</th>
                        <th className="text-left p-3 font-medium">Informed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {raciMatrix.map((r: any, i: number) => (
                        <tr key={r.id} className={cn("border-t", i % 2 === 0 ? "" : "bg-muted/30")}>
                          <td className="p-3 font-medium">{r.processStep}</td>
                          <td className="p-3 text-muted-foreground">{r.responsible ?? "-"}</td>
                          <td className="p-3 text-muted-foreground">{r.accountable ?? "-"}</td>
                          <td className="p-3 text-muted-foreground">{r.consulted ?? "-"}</td>
                          <td className="p-3 text-muted-foreground">{r.informed ?? "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </TabsContent>

          {/* CHANGE IMPACT */}
          <TabsContent value="change" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Change impact assessment</p>
              <Button size="sm" onClick={() => generate("changeImpact")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "changeImpact" && "animate-pulse")} />
                {generating === "changeImpact" ? "Generating..." : changeImpacts.length ? "Regenerate" : "Generate Change Impact"}
              </Button>
            </div>
            {changeImpacts.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <AlertTriangle className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No change impact assessment yet</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner />
                {changeImpacts.map((ci: any) => (
                  <Card key={ci.id}>
                    <CardContent className="pt-4">
                      <div className="flex items-start gap-3">
                        <span className={cn("text-xs px-2 py-1 rounded-full font-medium flex-shrink-0", PRIORITY_COLORS[ci.impactLevel])}>
                          {ci.impactLevel}
                        </span>
                        <div>
                          <p className="font-medium">{ci.area}</p>
                          <p className="text-sm text-muted-foreground mt-1">{ci.description}</p>
                          {ci.affectedRoles && <p className="text-xs text-muted-foreground mt-1">Affected: {ci.affectedRoles}</p>}
                          {ci.mitigationActions && (
                            <div className="mt-2 p-2 bg-green-50 rounded text-xs text-green-800">
                              Mitigation: {ci.mitigationActions}
                            </div>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
          {/* TO-BE MAP */}
          <TabsContent value="tobe" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <p className="font-medium">TO-BE Process Map</p>
                <p className="text-sm text-muted-foreground">Optimised future-state process, incorporating recommendations and best practices</p>
              </div>
              <Button size="sm" onClick={generateTobeMap} disabled={!!generating}>
                {generating === "tobeMap" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <GitMerge className="h-4 w-4 mr-2" />}
                {generating === "tobeMap" ? "Generating..." : tobeSteps.length > 0 ? "Regenerate" : "Generate TO-BE Map"}
              </Button>
            </div>

            {tobeSteps.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <GitMerge className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium">No TO-BE map generated yet</p>
                <p className="text-sm">Complete the Capture phase with AS-IS steps, then generate the optimised TO-BE map here</p>
                <Button variant="outline" className="mt-3" onClick={generateTobeMap} disabled={!!generating}>Generate Now</Button>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner message="AI-generated TO-BE map — validate with client before finalising." />
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span>{tobeSteps.length} optimised steps</span>
                  {tobeSteps.filter(s => s.isAutomationCandidate).length > 0 && (
                    <span className="text-purple-600 font-medium">⚡ {tobeSteps.filter(s => s.isAutomationCandidate).length} automated</span>
                  )}
                </div>
                <ProcessMapDiagram steps={tobeSteps} title="TO-BE Process Map" layer="tobe" />
              </div>
            )}
          </TabsContent>
        </Tabs>

        <div className="flex justify-end pt-4 border-t">
          <Button onClick={advancePhase} disabled={advancing || (engagement as any)?.currentPhase > 4}>
            {(engagement as any)?.currentPhase > 4 ? "Already Advanced" : advancing ? "Advancing..." : "Complete Design → Plan"}
            {!advancing && (engagement as any)?.currentPhase === 4 && <ChevronRight className="h-4 w-4 ml-2" />}
          </Button>
        </div>
      </div>
    </EngagementLayout>
  );
}
