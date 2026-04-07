import { useState } from "react";
import { useGetAnalysis, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { SmartNextStep } from "@/components/SmartNextStep";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Play, ChevronRight, AlertTriangle, TrendingDown, Zap } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

export default function AnalysisPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetAnalysis(engId);
  const { data: engagement } = useGetEngagement(engId);
  const [running, setRunning] = useState(false);
  const [advancing, setAdvancing] = useState(false);

  const result = (data as any)?.result;
  const rootCauses = (data as any)?.rootCauses ?? [];

  const runAnalysis = async () => {
    setRunning(true);
    try {
      await apiFetch(`/analysis/${engId}/run`, token, { method: "POST" });
      toast({ title: "Analysis complete" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Analysis failed", description: err.message, variant: "destructive" });
    } finally {
      setRunning(false);
    }
  };

  const advancePhase = async () => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, { method: "POST" });
      setLocation(`/console/engagement/${engId}/design`);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setAdvancing(false);
    }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 3: Diagnose" phaseKey="analysis">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const categoryColors: Record<string, string> = {
    process: "bg-blue-100 text-blue-800",
    technology: "bg-purple-100 text-purple-800",
    people: "bg-green-100 text-green-800",
    governance: "bg-amber-100 text-amber-800",
  };

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 3: Diagnose" phaseKey="analysis">
      <div className="space-y-4">
        <SmartNextStep
          phaseKey="analysis"
          steps={[
            {
              id: "run-analysis",
              condition: !result,
              emoji: "🔍",
              priority: "urgent",
              title: "Run the AI analysis to find what's wrong",
              description: "This phase automatically diagnoses your process — it finds where work slows down, where errors creep in, and what's really causing them. Click 'Run Analysis' and the AI will review all the steps you've captured.",
              tip: "Make sure you've completed Phase 2 (Capture) first — the analysis works best when you have at least 5 process steps recorded.",
              actionLabel: "Run Analysis",
              onAction: runAnalysis,
            },
            {
              id: "review-results",
              condition: !!result && rootCauses.length === 0,
              emoji: "🧐",
              title: "Analysis complete — review your findings",
              description: "Your process has been analysed. Read through the findings below — they explain where your process is losing time, money, or quality, and why. When you're satisfied, advance to the Design phase.",
            },
            {
              id: "all-done",
              condition: !!result && rootCauses.length > 0,
              emoji: "✅",
              title: "Analysis complete",
              description: `Found ${rootCauses.length} root cause${rootCauses.length === 1 ? "" : "s"} behind your process issues. Review the findings, then advance to the Design phase when ready.`,
            },
          ]}
        />
        <div className="flex items-center justify-between">
          <p className="text-muted-foreground text-sm">AI-powered analysis of captured process data</p>
          <Button onClick={runAnalysis} disabled={running}>
            <Play className={cn("h-4 w-4 mr-2", running && "animate-pulse")} />
            {running ? "Analysing..." : result ? "Re-run Analysis" : "Run Analysis"}
          </Button>
        </div>

        {running && (
          <Card>
            <CardContent className="pt-6 text-center py-12">
              <div className="animate-spin h-8 w-8 rounded-full border-4 border-primary border-t-transparent mx-auto mb-4" />
              <p className="font-medium">Running AI analysis...</p>
              <p className="text-sm text-muted-foreground">Analysing process steps, discovery data, and market research</p>
            </CardContent>
          </Card>
        )}

        {!result && !running && (
          <div className="text-center py-16 border-2 border-dashed rounded-lg text-muted-foreground">
            <TrendingDown className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p className="font-medium">No analysis run yet</p>
            <p className="text-sm">Run the AI analysis to diagnose process inefficiencies</p>
          </div>
        )}

        {result && !running && (
          <div className="space-y-4">
            <AiDraftBanner />

            {result.dataQualityWarning && (
              <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
                <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span>{result.dataQualityWarning}</span>
              </div>
            )}

            {/* Inefficiency score */}
            <Card>
              <CardContent className="pt-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="font-semibold">Inefficiency Score</p>
                    <p className="text-sm text-muted-foreground">0 = efficient, 100 = highly inefficient</p>
                  </div>
                  <div className="text-4xl font-bold text-amber-600">{result.inefficiencyScore ?? "N/A"}</div>
                </div>
                {result.inefficiencyScore !== null && (
                  <Progress value={result.inefficiencyScore} className="h-2" />
                )}
                {result.inefficiencyExplanation && (
                  <p className="text-sm text-muted-foreground mt-3">{result.inefficiencyExplanation}</p>
                )}
              </CardContent>
            </Card>

            {/* Computed metrics */}
            {(result.totalCycleTimeMinutes || result.valueAddRatio !== null) && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: "Cycle Time", value: result.totalCycleTimeMinutes ? `${result.totalCycleTimeMinutes}m` : null },
                  { label: "Value-Add %", value: result.valueAddRatio !== null ? `${Math.round(result.valueAddRatio * 100)}%` : null },
                  { label: "Bottlenecks", value: result.bottleneckCount },
                  { label: "Rework Steps", value: result.reworkCount },
                ].filter(m => m.value !== null).map(m => (
                  <Card key={m.label}>
                    <CardContent className="pt-3 pb-3 text-center">
                      <p className="text-2xl font-bold">{m.value}</p>
                      <p className="text-xs text-muted-foreground">{m.label}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Key observations */}
            {result.keyObservations && (
              <Card>
                <CardHeader><CardTitle className="text-base">Key Observations</CardTitle></CardHeader>
                <CardContent>
                  <p className="text-sm whitespace-pre-line">{result.keyObservations}</p>
                </CardContent>
              </Card>
            )}

            {/* Automation opportunities */}
            {result.automationOpportunities && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Zap className="h-4 w-4 text-purple-500" /> Automation Opportunities
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm whitespace-pre-line">{result.automationOpportunities}</p>
                </CardContent>
              </Card>
            )}

            {/* Business case */}
            {result.businessCaseEstimate && (
              <Card>
                <CardHeader><CardTitle className="text-base">Business Case Estimate</CardTitle></CardHeader>
                <CardContent>
                  <p className="text-sm whitespace-pre-line">{result.businessCaseEstimate}</p>
                </CardContent>
              </Card>
            )}

            {/* Benchmark comparison */}
            {result.benchmarkComparison && (
              <Card>
                <CardHeader><CardTitle className="text-base">Benchmark Comparison</CardTitle></CardHeader>
                <CardContent>
                  <p className="text-sm whitespace-pre-line">{result.benchmarkComparison}</p>
                </CardContent>
              </Card>
            )}

            {/* Root causes */}
            {rootCauses.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Root Causes ({rootCauses.length})</CardTitle>
                  <CardDescription>Underlying causes driving inefficiency</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {rootCauses.map((rc: any, i: number) => (
                      <div key={rc.id} className="p-3 border rounded-lg">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-sm font-medium">{i + 1}. {rc.title}</span>
                          {rc.category && (
                            <span className={cn("text-xs px-2 py-0.5 rounded-full", categoryColors[rc.category] ?? "bg-gray-100 text-gray-800")}>
                              {rc.category}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">{rc.description}</p>
                        {rc.whyChain && (
                          <details className="mt-2">
                            <summary className="text-xs text-primary cursor-pointer">5 Whys Analysis</summary>
                            <p className="text-xs text-muted-foreground mt-1 whitespace-pre-line">{rc.whyChain}</p>
                          </details>
                        )}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        <div className="flex justify-end pt-4 border-t">
          <Button onClick={advancePhase} disabled={advancing || (engagement as any)?.currentPhase > 3}>
            {(engagement as any)?.currentPhase > 3 ? "Already Advanced" : advancing ? "Advancing..." : "Complete Diagnose → Design"}
            {!advancing && (engagement as any)?.currentPhase === 3 && <ChevronRight className="h-4 w-4 ml-2" />}
          </Button>
        </div>
      </div>
    </EngagementLayout>
  );
}
