import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { RefreshCw, Lightbulb, Cpu, CheckCircle2 } from "lucide-react";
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
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/design/${engId}`, token);
      setData(d);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  const generateDesign = async () => {
    setGenerating(true);
    try {
      await apiFetch(`/design/${engId}/generate`, token, { method: "POST" });
      toast({ title: "Future state designed", description: "AI has created your improvement recommendations." });
      await load();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(false); }
  };

  const recommendations = data?.recommendations ?? [];
  const techRecommendations = data?.techRecommendations ?? [];
  const futureStateDescription = data?.futureStateDescription;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="design">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="design">
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 4: Design</h1>
            <p className="text-muted-foreground mt-1">
              Based on your process analysis, AI designs the improved future state — what your process will look like after improvements.
            </p>
          </div>
          <Button onClick={generateDesign} disabled={generating} className="shrink-0">
            <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
            {generating ? "Designing..." : recommendations.length > 0 ? "Regenerate" : "Design Future State"}
          </Button>
        </div>

        {recommendations.length === 0 && !futureStateDescription ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <Lightbulb className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p className="font-semibold text-lg mb-2">Future state not yet designed</p>
              <p className="text-sm mb-6 max-w-md mx-auto">
                Complete the Diagnose phase first, then click below to generate your improvement recommendations.
              </p>
              <Button size="lg" onClick={generateDesign} disabled={generating}>
                {generating ? "Designing your future state..." : "Design Future State"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            <AiDraftBanner />

            {futureStateDescription && (
              <Card>
                <CardHeader>
                  <CardTitle>Future State Vision</CardTitle>
                  <CardDescription>What your improved process will look like</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed whitespace-pre-line">{futureStateDescription}</p>
                </CardContent>
              </Card>
            )}

            {recommendations.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-green-500" /> Process Improvements</CardTitle>
                  <CardDescription>{recommendations.length} recommendations for your process</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {recommendations.map((rec: any, idx: number) => (
                    <div key={rec.id} className="p-4 border rounded-lg space-y-2">
                      <div className="flex items-start gap-3">
                        <span className="shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center mt-0.5">{idx + 1}</span>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold">{rec.title}</p>
                          {rec.description && <p className="text-sm text-muted-foreground mt-1">{rec.description}</p>}
                          <div className="flex gap-2 mt-2 flex-wrap">
                            {rec.effort && <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", EFFORT_COLORS[rec.effort] ?? "bg-gray-100 text-gray-700")}>{rec.effort} effort</span>}
                            {rec.impact && <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", IMPACT_COLORS[rec.impact] ?? "bg-gray-100 text-gray-700")}>{rec.impact} impact</span>}
                            {rec.category && <Badge variant="outline" className="text-xs capitalize">{rec.category}</Badge>}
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
            )}

            {techRecommendations.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Cpu className="h-5 w-5 text-blue-500" /> Technology Recommendations</CardTitle>
                  <CardDescription>Tools and systems to support your improvements</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {techRecommendations.map((tech: any) => (
                    <div key={tech.id} className="p-3 border rounded-lg">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium">{tech.toolName}</p>
                          {tech.purpose && <p className="text-sm text-muted-foreground mt-0.5">{tech.purpose}</p>}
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
      </div>
    </PortalEngagementLayout>
  );
}
