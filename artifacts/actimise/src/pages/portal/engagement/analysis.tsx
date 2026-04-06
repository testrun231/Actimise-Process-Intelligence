import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  RefreshCw, AlertTriangle, TrendingDown, Lightbulb,
  BarChart2, Target, Clock, Zap, AlertCircle, Layers,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const CATEGORY_COLORS: Record<string, string> = {
  process: "bg-orange-100 text-orange-800 border-orange-200",
  technology: "bg-blue-100 text-blue-800 border-blue-200",
  people: "bg-purple-100 text-purple-800 border-purple-200",
  governance: "bg-red-100 text-red-800 border-red-200",
};

function MetricChip({ label, value, sub }: { label: string; value: string | number | null; sub?: string }) {
  if (value == null || value === "") return null;
  return (
    <div className="bg-slate-50 border rounded-lg p-3 text-center">
      <div className="text-xs text-muted-foreground mb-1">{label}</div>
      <div className="text-xl font-bold text-slate-800">{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-0.5">{sub}</div>}
    </div>
  );
}

function Section({ icon, title, description, children }: {
  icon: React.ReactNode; title: string; description?: string; children: React.ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">{icon}{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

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

  // API returns { result, rootCauses }
  const result = data?.result;
  const rootCauses: any[] = data?.rootCauses ?? [];

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="analysis">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  const ineffScore = result?.inefficiencyScore;
  const scoreColor = ineffScore == null ? "bg-slate-200"
    : ineffScore >= 70 ? "bg-red-500"
    : ineffScore >= 40 ? "bg-amber-500"
    : "bg-green-500";

  const fmtMins = (m: number | null) => {
    if (m == null || m === 0) return null;
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    const rem = Math.round(m % 60);
    return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
  };

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="analysis">
      <div className="space-y-5">

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 3: Diagnose</h1>
            <p className="text-muted-foreground mt-1">
              AI analyses your captured process to identify inefficiencies, root causes, and improvement opportunities.
            </p>
          </div>
          <Button onClick={runAnalysis} disabled={analysing} className="shrink-0">
            <RefreshCw className={cn("h-4 w-4 mr-2", analysing && "animate-spin")} />
            {analysing ? "Analysing..." : result ? "Re-analyse" : "Run Analysis"}
          </Button>
        </div>

        {/* Data quality warning */}
        {result?.dataQualityWarning && (
          <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
            <span>{result.dataQualityWarning}</span>
          </div>
        )}

        {!result ? (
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

            {/* Inefficiency Score */}
            {ineffScore != null && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Target className="h-5 w-5 text-slate-600" />
                    Process Inefficiency Score
                  </CardTitle>
                  <CardDescription>Higher score = more room to improve</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-end gap-3">
                    <span className="text-4xl font-bold">{Math.round(ineffScore)}</span>
                    <span className="text-muted-foreground mb-1">/ 100</span>
                    <Badge
                      className={cn("mb-1 ml-auto", ineffScore >= 70 ? "bg-red-100 text-red-800 border-red-200" : ineffScore >= 40 ? "bg-amber-100 text-amber-800 border-amber-200" : "bg-green-100 text-green-800 border-green-200")}
                      variant="outline"
                    >
                      {ineffScore >= 70 ? "High" : ineffScore >= 40 ? "Medium" : "Low"} inefficiency
                    </Badge>
                  </div>
                  <Progress value={ineffScore} className={cn("h-2.5", scoreColor)} />
                  {result.inefficiencyExplanation && (
                    <p className="text-sm text-muted-foreground pt-1 leading-relaxed">{result.inefficiencyExplanation}</p>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Computed metrics row */}
            {(result.totalCycleTimeMinutes || result.totalHandleTimeMinutes || result.totalWaitTimeMinutes || result.valueAddRatio != null) && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <MetricChip label="Total Cycle Time" value={fmtMins(result.totalCycleTimeMinutes)} />
                <MetricChip label="Handle Time" value={fmtMins(result.totalHandleTimeMinutes)} />
                <MetricChip label="Wait Time" value={fmtMins(result.totalWaitTimeMinutes)} />
                {result.valueAddRatio != null && (
                  <MetricChip label="Value-Add Ratio" value={`${Math.round(result.valueAddRatio * 100)}%`} sub="of steps add value" />
                )}
              </div>
            )}

            {/* Key observations */}
            {result.keyObservations && (
              <Section
                icon={<AlertTriangle className="h-5 w-5 text-amber-500" />}
                title="Key Observations"
                description="What the AI found by reviewing your process, interview, and data"
              >
                <p className="text-sm leading-relaxed whitespace-pre-line">{result.keyObservations}</p>
              </Section>
            )}

            {/* Automation opportunities */}
            {result.automationOpportunities && (
              <Section
                icon={<Zap className="h-5 w-5 text-blue-500" />}
                title="Automation Opportunities"
                description="Steps and tasks that could be automated to save time and reduce errors"
              >
                <p className="text-sm leading-relaxed whitespace-pre-line">{result.automationOpportunities}</p>
              </Section>
            )}

            {/* Root causes */}
            {rootCauses.length > 0 && (
              <Section
                icon={<TrendingDown className="h-5 w-5 text-red-500" />}
                title="Root Causes"
                description="The underlying reasons why your process isn't performing as well as it could"
              >
                <div className="space-y-3">
                  {rootCauses.map((rc: any) => (
                    <div key={rc.id} className="p-3 border rounded-lg">
                      <div className="flex items-start gap-3">
                        {rc.category && (
                          <span className={cn("text-xs px-2 py-0.5 rounded-full border shrink-0 mt-0.5 capitalize", CATEGORY_COLORS[rc.category] ?? "bg-gray-100 border-gray-200")}>
                            {rc.category}
                          </span>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="font-medium">{rc.title}</p>
                          {rc.description && <p className="text-sm text-muted-foreground mt-1">{rc.description}</p>}
                          {rc.whyChain && (
                            <div className="mt-2 p-2 bg-slate-50 rounded text-xs text-slate-600 leading-relaxed">
                              <span className="font-medium">Why chain: </span>{rc.whyChain}
                            </div>
                          )}
                          {rc.linkedSteps && (
                            <p className="text-xs text-muted-foreground mt-1.5">
                              <span className="font-medium">Linked steps:</span> {rc.linkedSteps}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {/* Business case */}
            {result.businessCaseEstimate && (
              <Section
                icon={<Lightbulb className="h-5 w-5 text-green-500" />}
                title="Business Case Estimate"
                description="Indicative value of addressing the identified inefficiencies"
              >
                <p className="text-sm leading-relaxed whitespace-pre-line">{result.businessCaseEstimate}</p>
              </Section>
            )}

            {/* Benchmark comparison */}
            {result.benchmarkComparison && (
              <Section
                icon={<Layers className="h-5 w-5 text-violet-500" />}
                title="Industry Benchmark Comparison"
                description="How your process compares to sector norms"
              >
                <p className="text-sm leading-relaxed whitespace-pre-line">{result.benchmarkComparison}</p>
              </Section>
            )}
          </div>
        )}
      </div>
    </PortalEngagementLayout>
  );
}
