import { useState, useEffect, useRef } from "react";
import { useGeneration } from "@/context/generation";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { PhaseGuide } from "@/components/PhaseGuide";
import { StalenessAlert } from "@/components/StalenessAlert";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { MarkdownContent } from "@/components/MarkdownContent";
import { RefreshCw, TrendingUp, BarChart2, CheckCircle2, AlertCircle, AlertTriangle, Clock, Plus, Star, CheckSquare, Activity, Target, Download } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";

interface Props { params: { engId: string } }

function FormattedText({ text, className }: { text: string; className?: string }) {
  const numberedListPattern = /^\s*\d+\.\s/m;
  if (numberedListPattern.test(text)) {
    const parts = text.split(/(?=\d+\.\s)/).map(s => s.trim()).filter(Boolean);
    return (
      <ol className={cn("list-none space-y-1", className)}>
        {parts.map((item, i) => {
          const match = item.match(/^(\d+)\.\s+([\s\S]*)$/);
          return match ? (
            <li key={i} className="flex gap-1.5">
              <span className="font-semibold shrink-0">{match[1]}.</span>
              <span>{match[2]}</span>
            </li>
          ) : <li key={i}>{item}</li>;
        })}
      </ol>
    );
  }
  return (
    <p className={cn("whitespace-pre-line", className)}>{text}</p>
  );
}

function ReviewTitle({ period }: { period: string }) {
  const normalised = period.replace(/\breview\b/gi, "").trim().replace(/\s+/g, " ");
  return <>{normalised} Review</>;
}

export default function PortalMeasurePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const { start: genStart, finish: genFinish, isActive: genActive, subscribe: genSubscribe } = useGeneration();
  const genKey = `portal:${engId}:measure`;
  const generating = genActive(genKey);
  const [showReview, setShowReview] = useState(false);
  const [reviewForm, setReviewForm] = useState({
    reviewPeriod: "30-day",
    reviewDate: new Date().toISOString().split("T")[0],
    actualMetrics: "",
    whatIsWorking: "",
    whatIsNotWorking: "",
    adjustmentsRequired: "",
    implementationFeedback: "",
  });
  const [savingReview, setSavingReview] = useState(false);
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ orientation: "p", unit: "mm", format: "a4" });
      const w = doc.internal.pageSize.getWidth();
      let y = 20;
      const line = (txt: string, size = 10, bold = false, extra = 6) => {
        doc.setFontSize(size); doc.setFont("helvetica", bold ? "bold" : "normal");
        const lines = doc.splitTextToSize(txt, w - 30);
        doc.text(lines, 15, y); y += lines.length * (size * 0.45) + extra;
        if (y > 270) { doc.addPage(); y = 20; }
      };
      line("Phase 8: Measure — Outcomes Report", 18, true, 8);
      const roiSummary = data?.roiSummary;
      if (roiSummary) { line("ROI Summary", 13, true, 4); line(roiSummary.slice(0, 800), 10); }
      const outcomes = data?.outcomes ?? [];
      if (outcomes.length > 0) {
        line("Outcomes", 13, true, 4);
        outcomes.slice(0, 10).forEach((o: any) => line(`• ${o.description ?? ""}`, 10, false, 3));
      }
      const reviews = data?.reviews ?? [];
      if (reviews.length > 0) {
        line("Check-ins", 13, true, 4);
        reviews.slice(0, 5).forEach((r: any) => line(`${r.reviewedAt ? new Date(r.reviewedAt).toLocaleDateString("en-GB") : ""}: ${r.notes ?? ""}`, 9, false, 3));
      }
      doc.save("outcomes-report.pdf");
      toast({ title: "PDF downloaded" });
    } catch (err: any) {
      toast({ title: "PDF export failed", description: err.message, variant: "destructive" });
    } finally { setExportingPdf(false); }
  };

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/measure/${engId}`, token);
      setData(d);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  useEffect(() => {
    if (genActive(genKey)) return genSubscribe(genKey, load);
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    apiFetch<any>(`/design/${engId}/selected-approach`, token)
      .then(r => {
        if (r?.selectedApproach) setSelectedApproach(r.selectedApproach as ApproachType);
        if (r?.measureGeneratedWithApproach) setGeneratedWithApproach(r.measureGeneratedWithApproach as ApproachType);
      })
      .catch(() => {});
  }, [engId, token]);

  const selectApproach = async (approach: ApproachType) => {
    setSavingApproach(true);
    try {
      await apiFetch(`/design/${engId}/selected-approach`, token, {
        method: "PATCH",
        body: JSON.stringify({ selectedApproach: approach }),
      });
      setSelectedApproach(approach);
    } catch (err: any) {
      toast({ title: "Failed to save approach", description: err.message, variant: "destructive" });
    } finally { setSavingApproach(false); }
  };

  const generateRoi = async () => {
    genStart(genKey, "measure", "ROI Analysis");
    try {
      await apiFetch(`/measure/${engId}/roi/calculate`, token, { method: "POST" });
      toast({ title: "ROI analysis complete" });
      setGeneratedWithApproach(selectedApproach);
      await load();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { genFinish(genKey); }
  };

  const submitReview = async () => {
    if (!reviewForm.reviewPeriod || !reviewForm.reviewDate) {
      toast({ title: "Review period and date are required", variant: "destructive" });
      return;
    }
    setSavingReview(true);
    try {
      await apiFetch(`/measure/${engId}/reviews`, token, {
        method: "POST",
        body: JSON.stringify(reviewForm),
      });
      toast({ title: "Review submitted", description: "Thank you for your feedback." });
      setShowReview(false);
      setReviewForm({
        reviewPeriod: "30-day",
        reviewDate: new Date().toISOString().split("T")[0],
        actualMetrics: "",
        whatIsWorking: "",
        whatIsNotWorking: "",
        adjustmentsRequired: "",
        implementationFeedback: "",
      });
      await load();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingReview(false); }
  };

  const roiSummary = data?.roiSummary;
  const reviews = data?.reviews ?? [];
  const baselineMetrics = data?.baselineMetrics ?? [];
  const processStats = data?.processStats;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="measure">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  const roadmapPct = processStats?.roadmapTotal > 0
    ? Math.round((processStats.roadmapComplete / processStats.roadmapTotal) * 100)
    : 0;

  const issuePct = processStats?.totalIssues > 0
    ? Math.round((processStats.resolvedIssues / processStats.totalIssues) * 100)
    : 0;

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="measure">
      <div className="space-y-5">
        <StalenessAlert engagementId={engId} phase="measure" />
        <PhaseGuide phaseKey="measure" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 8: Measure</h1>
            <p className="text-muted-foreground mt-1">
              Quantify the outcomes of your improvement programme — what changed, what it's worth, and what comes next.
            </p>
          </div>
          <div className="flex gap-2 shrink-0 flex-wrap">
            <Button variant="outline" onClick={() => setShowReview(true)}>
              <Plus className="h-4 w-4 mr-2" /> Add Check-in
            </Button>
            {roiSummary && (
              <Button variant="outline" className="gap-2" onClick={handleExportPdf} disabled={exportingPdf}>
                <Download className="h-4 w-4" />
                {exportingPdf ? "Exporting…" : "Download PDF"}
              </Button>
            )}
            <Button onClick={generateRoi} disabled={generating}>
              <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
              {generating ? "Calculating..." : roiSummary ? "Recalculate ROI" : "Calculate ROI"}
            </Button>
          </div>
        </div>

        {/* ── Programme Approach ── */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-0.5">Programme Approach</p>
          {generatedWithApproach && selectedApproach && generatedWithApproach !== selectedApproach && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <p>Your outcomes report and ROI analysis were generated using the <strong className="capitalize">{generatedWithApproach}</strong> approach, but <strong className="capitalize">{selectedApproach}</strong> is now selected. Ask your consultant to regenerate the reports to reflect the updated approach.</p>
            </div>
          )}
          <ProgrammeApproach phase="measure" selectedApproach={selectedApproach} onSelect={selectApproach} saving={savingApproach || generating} />
        </div>

        {/* Programme Progress at a Glance */}
        {processStats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card>
              <CardContent className="pt-4 pb-3 text-center">
                <Activity className="h-5 w-5 mx-auto mb-1 text-blue-500" />
                <p className="text-2xl font-bold">{processStats.stepsCaptured}</p>
                <p className="text-xs text-muted-foreground">Process steps mapped</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs text-muted-foreground">Improvements delivered</p>
                  <CheckSquare className="h-4 w-4 text-green-500" />
                </div>
                <p className="text-2xl font-bold">{processStats.roadmapComplete}<span className="text-base font-normal text-muted-foreground">/{processStats.roadmapTotal}</span></p>
                <Progress value={roadmapPct} className="h-1.5 mt-1" />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs text-muted-foreground">Issues resolved</p>
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                </div>
                <p className="text-2xl font-bold">{processStats.resolvedIssues}<span className="text-base font-normal text-muted-foreground">/{processStats.totalIssues}</span></p>
                <Progress value={issuePct} className="h-1.5 mt-1" />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-3 text-center">
                <Star className="h-5 w-5 mx-auto mb-1 text-amber-500" />
                <p className="text-2xl font-bold">{reviews.length}</p>
                <p className="text-xs text-muted-foreground">Check-in reviews</p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Before & After — baseline metrics */}
        {baselineMetrics.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><BarChart2 className="h-5 w-5" /> Baseline Metrics</CardTitle>
              <CardDescription>The metrics recorded at the start of this engagement — your benchmark for measuring improvement</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {baselineMetrics.map((m: any) => (
                <div key={m.id} className="flex items-center justify-between p-3 border rounded-lg">
                  <div>
                    <p className="font-medium">{m.metricName}</p>
                    {m.notes && <p className="text-xs text-muted-foreground mt-0.5">{m.notes}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold text-primary">{m.currentValue ?? "—"}{m.unit ? ` ${m.unit}` : ""}</p>
                    <p className="text-xs text-muted-foreground">Baseline</p>
                  </div>
                </div>
              ))}
              <p className="text-xs text-muted-foreground pt-1">
                Use your post-implementation check-ins below to record actuals against these baselines.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Roadmap — what was implemented */}
        {processStats?.roadmapItems?.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><CheckSquare className="h-5 w-5" /> Improvement Delivery</CardTitle>
              <CardDescription>Planned changes and their current delivery status</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {processStats.roadmapItems.map((item: any) => (
                <div key={item.id} className="flex items-start gap-3 p-3 border rounded-lg">
                  {item.status === "complete" ? (
                    <CheckCircle2 className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                  ) : item.status === "in_progress" ? (
                    <Clock className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{item.description || item.title}</p>
                    {item.owner && <p className="text-xs text-muted-foreground mt-0.5">Owner: {item.owner}</p>}
                  </div>
                  <Badge
                    variant="outline"
                    className={cn("text-xs shrink-0 capitalize", {
                      "border-green-400 text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10": item.status === "complete",
                      "border-amber-400 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10": item.status === "in_progress",
                    })}
                  >
                    {item.status?.replace("_", " ") ?? "planned"}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* ROI Summary */}
        {roiSummary ? (
          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="flex items-center gap-2"><TrendingUp className="h-5 w-5 text-green-500" /> Return on Investment</CardTitle>
                {roiSummary.attributionType && (
                  <span className={cn("inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 mt-0.5 uppercase tracking-wide", {
                    "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400": roiSummary.attributionType === "direct",
                    "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400": roiSummary.attributionType === "contributory",
                    "bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400": roiSummary.attributionType === "inferred",
                  })}>
                    {roiSummary.attributionType === "direct" ? "Directly measured" : roiSummary.attributionType === "contributory" ? "Contributory" : "Estimated / Inferred"}
                  </span>
                )}
              </div>
              {roiSummary.attributionType && (
                <p className="text-xs text-muted-foreground mt-1.5">
                  {roiSummary.attributionType === "direct"
                    ? "These figures are derived directly from post-implementation reviews with actual measured data."
                    : roiSummary.attributionType === "contributory"
                    ? "This programme contributed to these outcomes alongside other factors — figures are partially attributed to this engagement."
                    : "Post-implementation reviews are not yet complete. These figures are projections based on planned changes."}
                </p>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <AiDraftBanner clientFacing />
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {roiSummary.roiPercentage != null && (
                  <div className="p-3 bg-green-50 dark:bg-green-500/10 dark:bg-green-950/30 rounded-lg text-center">
                    <p className="text-2xl font-bold">{roiSummary.roiPercentage}%</p>
                    <p className="text-xs text-green-600 dark:text-green-500 mt-1">ROI</p>
                  </div>
                )}
                {roiSummary.costAvoided != null && (
                  <div className="p-3 bg-blue-50 dark:bg-blue-500/10 dark:bg-blue-950/30 rounded-lg text-center">
                    <p className="text-2xl font-bold text-blue-700 dark:text-blue-400">£{Number(roiSummary.costAvoided).toLocaleString()}</p>
                    <p className="text-xs text-blue-600 dark:text-blue-500 mt-1">Cost avoided</p>
                  </div>
                )}
                {roiSummary.timeSaved != null && (
                  <div className="p-3 bg-amber-50 dark:bg-amber-500/10 dark:bg-amber-950/30 rounded-lg text-center">
                    <p className="text-2xl font-bold">{Number(roiSummary.timeSaved).toLocaleString()}</p>
                    <p className="text-xs text-amber-600 dark:text-amber-500 mt-1">Hours/year saved</p>
                  </div>
                )}
              </div>
              {roiSummary.roiNarrative && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Summary</p>
                  <MarkdownContent content={roiSummary.roiNarrative} />
                </div>
              )}
              {roiSummary.actualImprovementAchieved && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Improvements achieved</p>
                  <MarkdownContent content={roiSummary.actualImprovementAchieved} />
                </div>
              )}
              {(() => {
                let resolution: Array<{ rootCause: string; resolved: string; evidence: string; kpiDelta: string }> | null = null;
                if (roiSummary.rootCauseResolutionSummary) {
                  try { resolution = JSON.parse(roiSummary.rootCauseResolutionSummary); } catch {}
                }
                if (!resolution || resolution.length === 0) return null;
                const statusConfig: Record<string, { label: string; colour: string }> = {
                  fully:    { label: "Resolved",     colour: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400" },
                  partially: { label: "Partially",   colour: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400" },
                  not_yet:  { label: "Not yet",      colour: "bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-400" },
                };
                return (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Root Cause Resolution</p>
                    <div className="space-y-2">
                      {resolution.map((item, i) => {
                        const sc = statusConfig[item.resolved] ?? statusConfig.not_yet;
                        return (
                          <div key={i} className="border rounded-lg p-3 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-medium">{item.rootCause}</span>
                              <span className={cn("inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded-full border", sc.colour)}>
                                {sc.label}
                              </span>
                            </div>
                            {item.evidence && <p className="text-xs text-muted-foreground">{item.evidence}</p>}
                            {item.kpiDelta && item.kpiDelta !== "Not yet measured" && (
                              <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">{item.kpiDelta}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-muted-foreground">
              <TrendingUp className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="font-medium">ROI analysis not yet available</p>
              <p className="text-sm mt-1 max-w-sm mx-auto">Your outcomes and ROI data will appear here as your consultant logs post-implementation results.</p>
            </CardContent>
          </Card>
        )}

        {/* Post-implementation reviews */}
        {reviews.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-muted-foreground">
              <Star className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="font-medium">No check-in reviews yet</p>
              <p className="text-sm mt-1 max-w-sm mx-auto">Your 30, 60, and 90-day post-implementation reviews will appear here as your consultant records progress against your original goals.</p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2"><Star className="h-5 w-5 text-amber-500" /> Check-in Reviews</CardTitle>
                <CardDescription>30 / 60 / 90-day post-implementation snapshots</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => setShowReview(true)}><Plus className="h-4 w-4 mr-1" /> Add</Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {reviews.map((r: any) => (
                <div key={r.id} className="p-4 border rounded-lg space-y-3">
                  <p className="font-semibold text-base">
                    <ReviewTitle period={r.reviewPeriod} /> — {r.reviewDate}
                  </p>
                  {r.actualMetrics && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Actual metrics measured</p>
                      <FormattedText text={r.actualMetrics} className="text-sm leading-relaxed" />
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {r.whatIsWorking && (
                      <div className="p-3 bg-green-50 dark:bg-green-950/30 rounded border border-green-100 dark:border-green-900/40">
                        <p className="text-xs font-semibold text-green-800 dark:text-green-400 mb-2">Working well</p>
                        <FormattedText text={r.whatIsWorking} className="text-xs text-green-700 dark:text-green-300" />
                      </div>
                    )}
                    {r.whatIsNotWorking && (
                      <div className="p-3 bg-red-50 dark:bg-red-950/30 rounded border border-red-100 dark:border-red-900/40">
                        <p className="text-xs font-semibold text-red-700 dark:text-red-400 mb-2">Still a problem</p>
                        <FormattedText text={r.whatIsNotWorking} className="text-xs text-red-700 dark:text-red-300" />
                      </div>
                    )}
                    {r.adjustmentsRequired && (
                      <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded border border-amber-100 dark:border-amber-900/40">
                        <p className="text-xs font-semibold text-amber-800 dark:text-amber-400 mb-2">Adjustments needed</p>
                        <FormattedText text={r.adjustmentsRequired} className="text-xs text-amber-700 dark:text-amber-300" />
                      </div>
                    )}
                  </div>
                  {r.implementationFeedback && (
                    <div className="border-t pt-3 space-y-1">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Stakeholder feedback</p>
                      <FormattedText text={r.implementationFeedback} className="text-sm text-muted-foreground italic" />
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}


        {/* Submit Review Dialog */}
        <Dialog open={showReview} onOpenChange={setShowReview}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Post-Implementation Check-in</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Check-in period *</Label>
                  <Select value={reviewForm.reviewPeriod} onValueChange={v => setReviewForm(f => ({ ...f, reviewPeriod: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="30-day">30-day</SelectItem>
                      <SelectItem value="60-day">60-day</SelectItem>
                      <SelectItem value="90-day">90-day</SelectItem>
                      <SelectItem value="6-month">6-month</SelectItem>
                      <SelectItem value="12-month">12-month</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Date *</Label>
                  <Input type="date" value={reviewForm.reviewDate} onChange={e => setReviewForm(f => ({ ...f, reviewDate: e.target.value }))} className="mt-1" />
                </div>
              </div>
              <div>
                <Label>Actual metrics measured</Label>
                <Textarea
                  placeholder="e.g. Processing time reduced from 4 hours to 1.5 hours. Error rate dropped from 12% to 3%."
                  value={reviewForm.actualMetrics}
                  onChange={e => setReviewForm(f => ({ ...f, actualMetrics: e.target.value }))}
                  rows={3} className="mt-1 resize-none"
                />
              </div>
              <div>
                <Label>What's working well</Label>
                <Textarea
                  placeholder="Which improvements have had the most positive impact?"
                  value={reviewForm.whatIsWorking}
                  onChange={e => setReviewForm(f => ({ ...f, whatIsWorking: e.target.value }))}
                  rows={2} className="mt-1 resize-none"
                />
              </div>
              <div>
                <Label>What's still a problem</Label>
                <Textarea
                  placeholder="Any issues that haven't been fully resolved yet?"
                  value={reviewForm.whatIsNotWorking}
                  onChange={e => setReviewForm(f => ({ ...f, whatIsNotWorking: e.target.value }))}
                  rows={2} className="mt-1 resize-none"
                />
              </div>
              <div>
                <Label>Adjustments required</Label>
                <Textarea
                  placeholder="Any tweaks or additional changes needed?"
                  value={reviewForm.adjustmentsRequired}
                  onChange={e => setReviewForm(f => ({ ...f, adjustmentsRequired: e.target.value }))}
                  rows={2} className="mt-1 resize-none"
                />
              </div>
              <div>
                <Label>Overall feedback</Label>
                <Textarea
                  placeholder="Any general comments on how the improvement programme has gone?"
                  value={reviewForm.implementationFeedback}
                  onChange={e => setReviewForm(f => ({ ...f, implementationFeedback: e.target.value }))}
                  rows={2} className="mt-1 resize-none"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowReview(false)}>Cancel</Button>
              <Button onClick={submitReview} disabled={savingReview || !reviewForm.reviewPeriod || !reviewForm.reviewDate}>
                {savingReview ? "Submitting..." : "Submit Check-in"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PortalEngagementLayout>
  );
}
