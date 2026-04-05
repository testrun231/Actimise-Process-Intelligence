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
import { RefreshCw, AlertTriangle, TrendingDown, Lightbulb, BarChart2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const SEVERITY_COLORS: Record<string, string> = {
  critical: "bg-red-100 text-red-800 border-red-200",
  high: "bg-orange-100 text-orange-800 border-orange-200",
  medium: "bg-amber-100 text-amber-800 border-amber-200",
  low: "bg-blue-100 text-blue-800 border-blue-200",
};

export default function PortalAnalysisPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [analysing, setAnalysing] = useState(false);

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/analysis/${engId}`, token);
      setData(d);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  const runAnalysis = async () => {
    setAnalysing(true);
    try {
      await apiFetch(`/analysis/${engId}/run`, token, { method: "POST" });
      toast({ title: "Analysis complete", description: "Your process has been analysed." });
      await load();
    } catch (err: any) {
      toast({ title: "Analysis failed", description: err.message, variant: "destructive" });
    } finally { setAnalysing(false); }
  };

  const analysis = data?.analysis;
  const rootCauses = data?.rootCauses ?? [];

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="analysis">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="analysis">
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 3: Diagnose</h1>
            <p className="text-muted-foreground mt-1">
              AI analyses your captured process to identify inefficiencies, root causes, and improvement opportunities.
            </p>
          </div>
          <Button onClick={runAnalysis} disabled={analysing} className="shrink-0">
            <RefreshCw className={cn("h-4 w-4 mr-2", analysing && "animate-spin")} />
            {analysing ? "Analysing..." : analysis ? "Re-analyse" : "Run Analysis"}
          </Button>
        </div>

        {!analysis ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <BarChart2 className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p className="font-semibold text-lg mb-2">No analysis yet</p>
              <p className="text-sm mb-6 max-w-md mx-auto">
                Make sure you've completed the Discovery interview and captured your process steps, then click Run Analysis to get AI-powered insights.
              </p>
              <Button onClick={runAnalysis} disabled={analysing} size="lg">
                <RefreshCw className={cn("h-4 w-4 mr-2", analysing && "animate-spin")} />
                {analysing ? "Analysing your process..." : "Analyse My Process"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            <AiDraftBanner clientFacing />

            {/* Key findings */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-amber-500" /> Key Findings</CardTitle>
              </CardHeader>
              <CardContent>
                {analysis.keyFindings && (
                  <p className="text-sm leading-relaxed whitespace-pre-line">{analysis.keyFindings}</p>
                )}
              </CardContent>
            </Card>

            {/* Waste analysis */}
            {analysis.wasteAnalysis && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><TrendingDown className="h-5 w-5 text-red-500" /> Waste & Inefficiency</CardTitle>
                  <CardDescription>Where time and resources are being lost</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed whitespace-pre-line">{analysis.wasteAnalysis}</p>
                </CardContent>
              </Card>
            )}

            {/* Automation potential */}
            {analysis.automationPotential && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Lightbulb className="h-5 w-5 text-blue-500" /> Automation Opportunities</CardTitle>
                  <CardDescription>Steps that could be automated to save time and reduce errors</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed whitespace-pre-line">{analysis.automationPotential}</p>
                </CardContent>
              </Card>
            )}

            {/* Root causes */}
            {rootCauses.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Root Causes</CardTitle>
                  <CardDescription>The underlying reasons why your process isn't performing as well as it could</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {rootCauses.map((rc: any) => (
                    <div key={rc.id} className="p-3 border rounded-lg">
                      <div className="flex items-start gap-3">
                        <span className={cn("text-xs px-2 py-0.5 rounded-full border shrink-0 mt-0.5 capitalize", SEVERITY_COLORS[rc.severity] ?? "bg-gray-100")}>
                          {rc.severity}
                        </span>
                        <div>
                          <p className="font-medium">{rc.description}</p>
                          {rc.impact && <p className="text-sm text-muted-foreground mt-1">{rc.impact}</p>}
                        </div>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Recommendations preview */}
            {analysis.recommendations && (
              <Card>
                <CardHeader>
                  <CardTitle>Initial Recommendations</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed whitespace-pre-line">{analysis.recommendations}</p>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </PortalEngagementLayout>
  );
}
