import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { ProcessMapDiagram } from "@/components/ProcessMapDiagram";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { RefreshCw, Lightbulb, Cpu, CheckCircle2, GitMerge } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const EFFORT_COLORS: Record<string, string> = {
  low: "bg-green-100 text-green-800",
  medium: "bg-amber-100 text-amber-800",
  high: "bg-red-100 text-red-800",
};

const IMPACT_COLORS: Record<string, string> = {
  low: "bg-blue-50 text-blue-700",
  medium: "bg-blue-100 text-blue-800",
  high: "bg-blue-200 text-blue-900",
};

export default function PortalDesignPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [tobeSteps, setTobeSteps] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generatingMap, setGeneratingMap] = useState(false);

  const load = async () => {
    try {
      const [d, mapData] = await Promise.all([
        apiFetch<any>(`/design/${engId}`, token),
        apiFetch<any>(`/design/${engId}/tobe-map`, token).catch(() => ({ steps: [] })),
      ]);
      setData(d);
      setTobeSteps(mapData?.steps ?? []);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  const generateDesign = async () => {
    setGenerating(true);
    try {
      await apiFetch(`/design/${engId}/recommendations/generate`, token, { method: "POST" });
      toast({ title: "Improvements designed", description: "AI has created your process improvement recommendations." });
      await load();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(false); }
  };

  const generateTobeMap = async () => {
    setGeneratingMap(true);
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/generate`, token, { method: "POST" });
      setTobeSteps(result?.steps ?? []);
      toast({ title: "TO-BE map generated", description: "Your optimised future state process map is ready." });
    } catch (err: any) {
      toast({ title: "Map generation failed", description: err.message, variant: "destructive" });
    } finally { setGeneratingMap(false); }
  };

  const recommendations = data?.recommendations ?? [];
  const techRecommendations = data?.techRecommendations ?? [];

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="design">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="design">
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Phase 4: Design</h1>
          <p className="text-muted-foreground mt-1">
            AI designs your improved future state based on what was diagnosed — specific improvements, automation opportunities, and a visual TO-BE process map.
          </p>
        </div>

        <Tabs defaultValue="recommendations">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="recommendations" className="gap-1.5">
              <Lightbulb className="h-3.5 w-3.5" /> Improvements
            </TabsTrigger>
            <TabsTrigger value="tobe-map" className="gap-1.5">
              <GitMerge className="h-3.5 w-3.5" /> TO-BE Map
            </TabsTrigger>
          </TabsList>

          {/* RECOMMENDATIONS */}
          <TabsContent value="recommendations" className="mt-4 space-y-4">
            <div className="flex justify-end">
              <Button onClick={generateDesign} disabled={generating}>
                <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
                {generating ? "Designing..." : recommendations.length > 0 ? "Regenerate" : "Design Improvements"}
              </Button>
            </div>

            {recommendations.length === 0 ? (
              <Card>
                <CardContent className="py-16 text-center text-muted-foreground">
                  <Lightbulb className="h-12 w-12 mx-auto mb-4 opacity-30" />
                  <p className="font-semibold text-lg mb-2">Future state not yet designed</p>
                  <p className="text-sm mb-6 max-w-md mx-auto">
                    Complete the Diagnose phase to identify root causes, then generate your improvements here.
                  </p>
                  <Button size="lg" onClick={generateDesign} disabled={generating}>
                    {generating ? "Designing your future state..." : "Design Future State"}
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner clientFacing />
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-green-500" /> Process Improvements</CardTitle>
                    <CardDescription>{recommendations.length} specific recommendations from your process analysis</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {recommendations.map((rec: any, idx: number) => (
                      <div key={rec.id} className="p-4 border rounded-lg space-y-2">
                        <div className="flex items-start gap-3">
                          <span className="shrink-0 w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center mt-0.5">{idx + 1}</span>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold">{rec.title}</p>
                            {rec.description && <p className="text-sm text-muted-foreground mt-1">{rec.description}</p>}
                            <div className="flex gap-2 mt-2 flex-wrap">
                              {rec.effort && <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", EFFORT_COLORS[rec.effort] ?? "bg-gray-100 text-gray-700")}>{rec.effort} effort</span>}
                              {rec.impact && <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", IMPACT_COLORS[rec.impact] ?? "bg-gray-100 text-gray-700")}>{rec.impact} impact</span>}
                              {rec.priority && <Badge variant="outline" className="text-xs capitalize">{rec.priority} priority</Badge>}
                            </div>
                            {rec.expectedBenefit && (
                              <p className="text-sm text-green-700 mt-2 font-medium">Expected: {rec.expectedBenefit}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                {techRecommendations.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2"><Cpu className="h-5 w-5 text-blue-500" /> Technology Recommendations</CardTitle>
                      <CardDescription>Tools to support your improvements — matched to your sector and process</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {techRecommendations.map((tech: any) => (
                        <div key={tech.id} className="p-3 border rounded-lg">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-medium">{tech.toolName}</p>
                              {tech.purpose && <p className="text-sm text-muted-foreground mt-0.5">{tech.purpose}</p>}
                              {tech.rationale && <p className="text-sm mt-1">{tech.rationale}</p>}
                            </div>
                            {tech.category && <Badge variant="outline" className="shrink-0 capitalize text-xs">{tech.category}</Badge>}
                          </div>
                          {tech.estimatedCost && <p className="text-xs text-muted-foreground mt-2">Est. cost: {tech.estimatedCost}</p>}
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </TabsContent>

          {/* TO-BE MAP */}
          <TabsContent value="tobe-map" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 gap-4">
                <div>
                  <CardTitle className="flex items-center gap-2"><GitMerge className="h-5 w-5 text-primary" /> TO-BE Process Map</CardTitle>
                  <CardDescription>
                    AI-generated future state — optimised steps, automation highlighted, bottlenecks removed. Compare with your AS-IS in Phase 2.
                  </CardDescription>
                </div>
                <Button onClick={generateTobeMap} disabled={generatingMap} variant={tobeSteps.length > 0 ? "outline" : "default"} className="shrink-0">
                  <RefreshCw className={cn("h-4 w-4 mr-2", generatingMap && "animate-spin")} />
                  {generatingMap ? "Generating…" : tobeSteps.length > 0 ? "Regenerate" : "Generate TO-BE Map"}
                </Button>
              </CardHeader>
              <CardContent>
                {tobeSteps.length === 0 ? (
                  <div className="text-center py-14 text-muted-foreground">
                    <GitMerge className="h-12 w-12 mx-auto mb-4 opacity-20" />
                    <p className="font-semibold text-lg mb-2">TO-BE map not yet generated</p>
                    <p className="text-sm mb-6 max-w-md mx-auto">
                      AI will design an optimised future state from your AS-IS steps, diagnosis, and sector best practices — removing waste and surfacing automation opportunities.
                    </p>
                    <Button size="lg" onClick={generateTobeMap} disabled={generatingMap}>
                      <GitMerge className="h-4 w-4 mr-2" />
                      {generatingMap ? "Generating TO-BE map…" : "Generate Future State Map"}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <AiDraftBanner clientFacing />
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span>{tobeSteps.length} optimised steps across {[...new Set(tobeSteps.map((s: any) => s.swimlane || s.ownerRole || "General"))].length} swim lane(s)</span>
                      {tobeSteps.filter((s: any) => s.isAutomationCandidate).length > 0 && (
                        <span className="text-purple-600 font-medium">⚡ {tobeSteps.filter((s: any) => s.isAutomationCandidate).length} automated</span>
                      )}
                    </div>
                    <ProcessMapDiagram steps={tobeSteps} title="TO-BE Process Map" layer="tobe" />
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </PortalEngagementLayout>
  );
}
