import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  RefreshCw, BarChart2, AlertCircle, CheckCircle2,
  Zap, TrendingDown, DollarSign, BarChart,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

// Parse a field that may be a JSON array or a plain string
function parseList<T = string>(raw: string | null | undefined): T[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as T[];
  } catch { }
  return null;
}

const CATEGORY_META: Record<string, { label: string; color: string }> = {
  process:    { label: "Process",    color: "bg-orange-100 text-orange-800 border-orange-200" },
  technology: { label: "Technology", color: "bg-blue-100 text-blue-800 border-blue-200" },
  people:     { label: "People",     color: "bg-purple-100 text-purple-800 border-purple-200" },
  governance: { label: "Governance", color: "bg-red-100 text-red-800 border-red-200" },
};

function ScoreBadge({ score }: { score: number }) {
  const level = score >= 70 ? { label: "High", bg: "bg-red-500", badge: "bg-red-100 text-red-800 border-red-200" }
    : score >= 40 ? { label: "Medium", bg: "bg-amber-500", badge: "bg-amber-100 text-amber-800 border-amber-200" }
    : { label: "Low", bg: "bg-emerald-500", badge: "bg-emerald-100 text-emerald-800 border-emerald-200" };
  return (
    <div className="space-y-3">
      <div className="flex items-end gap-3">
        <span className="text-5xl font-bold tracking-tight">{Math.round(score)}</span>
        <span className="text-xl text-muted-foreground mb-1.5">/ 100</span>
        <Badge className={cn("mb-1.5 ml-auto text-sm px-3 py-1 border", level.badge)} variant="outline">
          {level.label} inefficiency
        </Badge>
      </div>
      {/* Progress bar */}
      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
        <div className={cn("h-full rounded-full transition-all", level.bg)} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

function ReportSection({ number, icon, title, children }: {
  number: number; icon: React.ReactNode; title: string; children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-4">
        <div className="flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold shrink-0">
          {number}
        </div>
        <div className="flex items-center gap-2">
          {icon}
          <h2 className="text-base font-semibold">{title}</h2>
        </div>
        <Separator className="flex-1 ml-2" />
      </div>
      {children}
    </div>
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
      toast({ title: "Analysis complete", description: "Your diagnostic report is ready." });
      await load();
    } catch (err: any) {
      toast({ title: "Analysis failed", description: err.message, variant: "destructive" });
    } finally { setAnalysing(false); }
  };

  const result = data?.result;
  const rootCauses: any[] = data?.rootCauses ?? [];

  // Parse structured list fields
  const observations: string[] | null = parseList<string>(result?.keyObservations);
  const autoOps: Array<{ step: string; opportunity: string }> | null =
    parseList<{ step: string; opportunity: string }>(result?.automationOpportunities);

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="analysis">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="analysis">
      <div className="space-y-6">

        {/* Page header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Process Diagnostic Report</h1>
            <p className="text-muted-foreground mt-1 text-sm">
              A structured review of your current process — identifying what's working, what isn't, and where the greatest opportunities for improvement lie.
            </p>
          </div>
          <Button onClick={runAnalysis} disabled={analysing} variant={result ? "outline" : "default"} className="shrink-0">
            <RefreshCw className={cn("h-4 w-4 mr-2", analysing && "animate-spin")} />
            {analysing ? "Analysing..." : result ? "Re-run analysis" : "Run Analysis"}
          </Button>
        </div>

        {/* Data quality notice */}
        {result?.dataQualityWarning && (
          <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
            <span>{result.dataQualityWarning}. For a more complete analysis, ensure all process steps have been captured and the discovery interview is finished.</span>
          </div>
        )}

        {/* Empty state */}
        {!result ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <BarChart2 className="h-12 w-12 mx-auto mb-4 opacity-25" />
              <p className="font-semibold text-lg mb-2 text-foreground">No report yet</p>
              <p className="text-sm mb-6 max-w-md mx-auto">
                Once you've completed the Discovery interview and added your process steps in Phase 2, click below to generate your diagnostic report.
              </p>
              <Button onClick={runAnalysis} disabled={analysing} size="lg">
                <RefreshCw className={cn("h-4 w-4 mr-2", analysing && "animate-spin")} />
                {analysing ? "Analysing your process..." : "Generate Report"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-8">
            <AiDraftBanner clientFacing />

            {/* ── Section 1: Inefficiency Score ───────────────────── */}
            <ReportSection number={1} icon={<BarChart className="h-4 w-4 text-slate-500" />} title="Overall Assessment">
              <Card>
                <CardContent className="pt-6 space-y-4">
                  {result.inefficiencyScore != null && (
                    <ScoreBadge score={result.inefficiencyScore} />
                  )}
                  {result.inefficiencyExplanation && (
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {result.inefficiencyExplanation}
                    </p>
                  )}
                </CardContent>
              </Card>
            </ReportSection>

            {/* ── Section 2: Key Findings ─────────────────────────── */}
            {(observations || result.keyObservations) && (
              <ReportSection number={2} icon={<CheckCircle2 className="h-4 w-4 text-slate-500" />} title="Key Findings">
                <Card>
                  <CardContent className="pt-5">
                    {observations ? (
                      <ol className="space-y-3">
                        {observations.map((obs, i) => (
                          <li key={i} className="flex gap-3 items-start">
                            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold flex items-center justify-center mt-0.5">
                              {i + 1}
                            </span>
                            <p className="text-sm leading-relaxed pt-0.5">{obs}</p>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="text-sm leading-relaxed whitespace-pre-line">{result.keyObservations}</p>
                    )}
                  </CardContent>
                </Card>
              </ReportSection>
            )}

            {/* ── Section 3: Root Causes ──────────────────────────── */}
            {rootCauses.length > 0 && (
              <ReportSection number={3} icon={<TrendingDown className="h-4 w-4 text-slate-500" />} title="Root Causes">
                <div className="space-y-3">
                  {rootCauses.map((rc: any, i: number) => {
                    const cat = CATEGORY_META[rc.category?.toLowerCase()] ?? null;
                    return (
                      <Card key={rc.id ?? i} className="overflow-hidden">
                        <CardContent className="pt-5">
                          <div className="flex items-start gap-3">
                            <div className="flex-1 min-w-0 space-y-1.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-semibold text-sm">{rc.title}</h3>
                                {cat && (
                                  <Badge className={cn("text-xs border", cat.color)} variant="outline">
                                    {cat.label}
                                  </Badge>
                                )}
                              </div>
                              {rc.description && (
                                <p className="text-sm text-muted-foreground leading-relaxed">{rc.description}</p>
                              )}
                              {rc.linkedSteps && (
                                <p className="text-xs text-slate-500 pt-1">
                                  <span className="font-medium text-slate-600">Affected steps: </span>
                                  {rc.linkedSteps}
                                </p>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </ReportSection>
            )}

            {/* ── Section 4: Automation Opportunities ────────────── */}
            {(autoOps || result.automationOpportunities) && (
              <ReportSection number={4} icon={<Zap className="h-4 w-4 text-slate-500" />} title="Automation Opportunities">
                {autoOps ? (
                  <div className="space-y-2">
                    {autoOps.map((op, i) => (
                      <Card key={i}>
                        <CardContent className="pt-4 pb-4 flex gap-3 items-start">
                          <div className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mt-0.5">
                            <Zap className="h-3 w-3" />
                          </div>
                          <div>
                            <p className="text-sm font-medium mb-0.5">{op.step}</p>
                            <p className="text-sm text-muted-foreground leading-relaxed">{op.opportunity}</p>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                ) : (
                  <Card>
                    <CardContent className="pt-5">
                      <p className="text-sm leading-relaxed whitespace-pre-line">{result.automationOpportunities}</p>
                    </CardContent>
                  </Card>
                )}
              </ReportSection>
            )}

            {/* ── Section 5: Business Case ────────────────────────── */}
            {result.businessCaseEstimate && (
              <ReportSection number={5} icon={<DollarSign className="h-4 w-4 text-slate-500" />} title="Business Case">
                <Card>
                  <CardContent className="pt-5">
                    <p className="text-sm leading-relaxed">{result.businessCaseEstimate}</p>
                  </CardContent>
                </Card>
              </ReportSection>
            )}

            {/* ── Section 6: Benchmark Comparison ─────────────────── */}
            {result.benchmarkComparison && (
              <ReportSection number={6} icon={<BarChart2 className="h-4 w-4 text-slate-500" />} title="Industry Context">
                <Card>
                  <CardContent className="pt-5">
                    <p className="text-sm leading-relaxed">{result.benchmarkComparison}</p>
                  </CardContent>
                </Card>
              </ReportSection>
            )}

          </div>
        )}
      </div>
    </PortalEngagementLayout>
  );
}
