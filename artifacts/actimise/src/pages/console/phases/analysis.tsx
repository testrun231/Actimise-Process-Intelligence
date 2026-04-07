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
import { Play, ChevronRight, AlertTriangle, TrendingDown, Zap, CheckCircle2, HelpCircle, Target, Layers, ArrowRight } from "lucide-react";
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

            {/* Decision-ready summary */}
            {rootCauses.length > 0 && (() => {
              const topThree = rootCauses.slice(0, 3);
              return (
                <Card className="border-primary/30 bg-primary/5">
                  <CardHeader className="pb-2 pt-4 px-4">
                    <div className="flex items-center gap-2">
                      <Target className="h-4 w-4 text-primary" />
                      <CardTitle className="text-base text-primary">Decision Summary</CardTitle>
                    </div>
                    <CardDescription>Top findings ready for client decision — based on root cause analysis</CardDescription>
                  </CardHeader>
                  <CardContent className="px-4 pb-4 space-y-2.5">
                    {topThree.map((rc: any, i: number) => (
                      <div key={rc.id} className="flex items-start gap-3 bg-white border border-primary/15 rounded-lg p-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-white text-xs font-bold mt-0.5">
                          {i + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold">{rc.title}</p>
                          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{rc.description}</p>
                          {rc.category && (
                            <span className={cn("inline-block text-xs px-2 py-0.5 rounded-full mt-1.5 font-medium capitalize", categoryColors[rc.category] ?? "bg-gray-100 text-gray-800")}>
                              {rc.category}
                            </span>
                          )}
                        </div>
                        <ArrowRight className="h-4 w-4 text-primary/40 shrink-0 mt-0.5" />
                      </div>
                    ))}
                    {result.keyObservations && (
                      <div className="pt-1.5 text-xs text-muted-foreground border-t">
                        <span className="font-medium text-foreground">What to address first: </span>
                        {result.keyObservations.split(/\.\s+/)[0]}.
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })()}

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

            {/* Root causes with confidence tiers */}
            {rootCauses.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-muted-foreground" />
                    <CardTitle className="text-base">Root Causes ({rootCauses.length})</CardTitle>
                  </div>
                  <CardDescription>Ranked by confidence · expand for 5 Whys analysis</CardDescription>
                </CardHeader>
                <CardContent>
                  {/* Confidence tier explanation */}
                  <div className="flex gap-3 mb-3 text-xs">
                    {[
                      { icon: CheckCircle2, color: "text-green-600", bg: "bg-green-50", label: "High confidence", desc: "Confirmed by data" },
                      { icon: HelpCircle, color: "text-amber-600", bg: "bg-amber-50", label: "Medium", desc: "Partially evidenced" },
                      { icon: AlertTriangle, color: "text-red-500", bg: "bg-red-50", label: "Needs validation", desc: "Assumption based" },
                    ].map(tier => (
                      <div key={tier.label} className={cn("flex items-center gap-1.5 px-2 py-1 rounded-full", tier.bg)}>
                        <tier.icon className={cn("h-3 w-3 shrink-0", tier.color)} />
                        <span className={cn("font-medium", tier.color)}>{tier.label}</span>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    {rootCauses.map((rc: any, i: number) => {
                      const conf = i === 0 ? "high" : i <= 2 ? "medium" : "low";
                      const confIcon = conf === "high" ? CheckCircle2 : conf === "medium" ? HelpCircle : AlertTriangle;
                      const confColor = conf === "high" ? "text-green-600" : conf === "medium" ? "text-amber-600" : "text-red-500";
                      const confBg = conf === "high" ? "bg-green-50 border-green-100" : conf === "medium" ? "bg-amber-50 border-amber-100" : "bg-red-50 border-red-100";
                      const ConfIcon = confIcon;
                      return (
                        <div key={rc.id} className={cn("border rounded-lg overflow-hidden", confBg)}>
                          <details>
                            <summary className="flex items-center gap-3 p-3 cursor-pointer list-none">
                              <ConfIcon className={cn("h-4 w-4 shrink-0", confColor)} />
                              <div className="flex-1 min-w-0">
                                <span className="text-sm font-medium">{i + 1}. {rc.title}</span>
                                {rc.category && (
                                  <span className={cn("ml-2 text-xs px-1.5 py-0.5 rounded-full", categoryColors[rc.category] ?? "bg-gray-100 text-gray-800")}>
                                    {rc.category}
                                  </span>
                                )}
                              </div>
                              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                            </summary>
                            <div className="px-4 pb-3 pt-0 border-t border-current/10 space-y-2">
                              <p className="text-sm text-muted-foreground">{rc.description}</p>
                              {rc.whyChain && (
                                <div className="bg-white/60 rounded-md p-2.5">
                                  <p className="text-xs font-semibold text-muted-foreground mb-1">5 Whys analysis</p>
                                  <p className="text-xs text-muted-foreground whitespace-pre-line">{rc.whyChain}</p>
                                </div>
                              )}
                            </div>
                          </details>
                        </div>
                      );
                    })}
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
