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
import { RefreshCw, TrendingUp, BarChart2, CheckCircle2, AlertCircle, AlertTriangle, Clock, Plus, Star, CheckSquare, Activity, Target, Download, ShieldCheck, Award, Loader2 } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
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
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  if (lines.length > 1) {
    return (
      <ul className={cn("space-y-2", className)}>
        {lines.map((line, i) => {
          const colonIdx = line.indexOf(":");
          if (colonIdx > 0 && colonIdx < 60) {
            const label = line.slice(0, colonIdx).trim();
            const value = line.slice(colonIdx + 1).trim();
            return (
              <li key={i} className="flex flex-col gap-0.5 rounded-lg border bg-muted/20 px-3 py-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
                <span className={cn("text-sm text-foreground leading-snug", className)}>{value}</span>
              </li>
            );
          }
          return (
            <li key={i} className={cn("text-sm text-foreground leading-relaxed", className)}>{line}</li>
          );
        })}
      </ul>
    );
  }
  return (
    <p className={cn("whitespace-pre-line text-sm leading-relaxed", className)}>{text}</p>
  );
}

function ReviewTitle({ period }: { period: string }) {
  const normalised = period.replace(/\breview\b/gi, "").trim().replace(/\s+/g, " ");
  return <>{normalised} Review</>;
}

const CLIENT_ROLES = ["client", "client_owner", "client_viewer"];

export default function PortalMeasurePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token, user } = useAuth();
  const { toast } = useToast();
  const isClient = CLIENT_ROLES.includes(user?.role ?? "");

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const { start: genStart, finish: genFinish, isActive: genActive, subscribe: genSubscribe } = useGeneration();
  const genKey = `portal:${engId}:measure`;
  const generating = genActive(genKey);
  const [showReview, setShowReview] = useState(false);
  const [reviewType, setReviewType] = useState("30-day");
  const [reviewDate, setReviewDate] = useState(new Date().toISOString().split("T")[0]);
  const [starRating, setStarRating] = useState(0);
  const [consultantNotes, setConsultantNotes] = useState("");
  const [metricActualRows, setMetricActualRows] = useState<Array<{ metricName: string; baselineValue: string; unit: string; currentValue: string }>>([]);
  const [rcResolutionRows, setRcResolutionRows] = useState<Array<{ rootCauseTitle: string; status: string; evidence: string }>>([]);
  const [formBaselineMetrics, setFormBaselineMetrics] = useState<any[]>([]);
  const [formRootCauses, setFormRootCauses] = useState<any[]>([]);
  const [savingReview, setSavingReview] = useState(false);
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [clientPreference, setClientPreference] = useState<ApproachType | null>(null);
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [savingRecommend, setSavingRecommend] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [generatingCert, setGeneratingCert] = useState(false);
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
      if (roiSummary?.roiNarrative) { line("ROI Summary", 13, true, 4); line(String(roiSummary.roiNarrative).replace(/[*_#`]/g, "").slice(0, 800), 10); }
      if (roiSummary?.actualImprovementAchieved) { line("Improvements Achieved", 13, true, 4); String(roiSummary.actualImprovementAchieved).replace(/^-\s*/gm, "• ").split("\n").slice(0, 8).forEach(l => l.trim() && line(l.trim(), 10, false, 3)); }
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

  const downloadCertificate = async () => {
    setGeneratingCert(true);
    try {
      const response = await fetch(`/api/engagements/${engId}/certificate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Failed to generate certificate");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `actimise-certificate.pdf`; a.click();
      URL.revokeObjectURL(url);
      toast({ title: "Certificate downloaded" });
    } catch (err: any) {
      toast({ title: "Certificate failed", description: err.message, variant: "destructive" });
    } finally { setGeneratingCert(false); }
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
        if (r?.clientApproachPreference) setClientPreference(r.clientApproachPreference as ApproachType);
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

  const recommendApproach = async (approach: ApproachType) => {
    setSavingRecommend(true);
    try {
      await apiFetch(`/design/${engId}/client-approach-preference`, token, {
        method: "PATCH",
        body: JSON.stringify({ clientApproachPreference: approach }),
      });
      setClientPreference(approach);
      toast({ title: "Recommendation saved", description: "Your consultant will see your preferred approach." });
    } catch (err: any) {
      toast({ title: "Failed to save recommendation", description: err.message, variant: "destructive" });
    } finally { setSavingRecommend(false); }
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

  const openReviewDialog = async () => {
    setShowReview(true);
    try {
      const [bm, analysis] = await Promise.all([
        apiFetch<any>(`/discovery/${engId}/baseline-metrics`, token).catch(() => []),
        apiFetch<any>(`/analysis/${engId}`, token).catch(() => null),
      ]);
      const metrics: any[] = Array.isArray(bm) ? bm : (bm?.metrics ?? []);
      const rcs: any[] = analysis?.rootCauses ?? [];
      setFormBaselineMetrics(metrics);
      setFormRootCauses(rcs);
      setMetricActualRows(metrics.map((m: any) => ({ metricName: m.metricName ?? "", baselineValue: m.currentValue ?? "", unit: m.unit ?? "", currentValue: "" })));
      setRcResolutionRows(rcs.map((rc: any) => ({ rootCauseTitle: (rc.title ?? "").slice(0, 60), status: "not_yet", evidence: "" })));
    } catch {}
  };

  const submitReview = async () => {
    if (!reviewType || !reviewDate) {
      toast({ title: "Review type and date are required", variant: "destructive" });
      return;
    }
    setSavingReview(true);
    try {
      const filledMetrics = metricActualRows.filter(r => r.currentValue);
      await apiFetch(`/measure/${engId}/reviews`, token, {
        method: "POST",
        body: JSON.stringify({
          reviewType,
          reviewPeriod: reviewType,
          reviewDate,
          overallSatisfactionRating: starRating > 0 ? String(starRating) : undefined,
          consultantNotes: consultantNotes || undefined,
          metricActuals: filledMetrics.length > 0 ? JSON.stringify(filledMetrics.map(r => ({ metricName: r.metricName, baselineValue: r.baselineValue, currentValue: r.currentValue, unit: r.unit }))) : undefined,
          rootCauseResolutions: rcResolutionRows.length > 0 ? JSON.stringify(rcResolutionRows.map(r => ({ rootCauseTitle: r.rootCauseTitle, status: r.status, evidence: r.evidence }))) : undefined,
        }),
      });
      toast({ title: "Review submitted", description: "Thank you for your feedback." });
      setShowReview(false);
      setReviewType("30-day");
      setReviewDate(new Date().toISOString().split("T")[0]);
      setStarRating(0);
      setConsultantNotes("");
      setMetricActualRows([]);
      setRcResolutionRows([]);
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
            <Button variant="outline" onClick={openReviewDialog}>
              <Plus className="h-4 w-4 mr-2" /> Add Check-in
            </Button>
            {roiSummary && (
              <Button variant="outline" className="gap-2" onClick={handleExportPdf} disabled={exportingPdf}>
                <Download className="h-4 w-4" />
                {exportingPdf ? "Exporting…" : "Download PDF"}
              </Button>
            )}
            {(data?.reports ?? []).length > 0 && (
              <Button variant="outline" className="gap-2" onClick={downloadCertificate} disabled={generatingCert}>
                {generatingCert ? <Loader2 className="h-4 w-4 animate-spin" /> : <Award className="h-4 w-4" />}
                {generatingCert ? "Generating…" : "Completion Certificate"}
              </Button>
            )}
            {!isClient && (
              <Button onClick={generateRoi} disabled={generating}>
                <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
                {generating ? "Calculating..." : roiSummary ? "Recalculate ROI" : "Calculate ROI"}
              </Button>
            )}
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
          <ProgrammeApproach
            phase="measure"
            selectedApproach={selectedApproach}
            onSelect={isClient ? undefined : selectApproach}
            onRecommend={isClient ? recommendApproach : undefined}
            clientPreference={clientPreference}
            saving={savingApproach || generating}
            savingRecommend={savingRecommend}
          />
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
              <Button variant="outline" size="sm" onClick={openReviewDialog}><Plus className="h-4 w-4 mr-1" /> Add</Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {reviews.map((r: any) => {
                const REVIEW_TYPE_META: Record<string, { label: string; colorClass: string }> = {
                  "30-day":  { label: "30-Day Check-in", colorClass: "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300" },
                  "60-day":  { label: "60-Day Review",   colorClass: "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300" },
                  "90-day":  { label: "90-Day Review",   colorClass: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300" },
                  "custom":  { label: "Custom Review",   colorClass: "bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300" },
                };
                const STATUS_META: Record<string, { label: string; cls: string }> = {
                  resolved:           { label: "Fully resolved",      cls: "bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-300" },
                  partially_resolved: { label: "Partially resolved",  cls: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300" },
                  not_yet:            { label: "Not yet addressed",    cls: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300" },
                };
                const typeMeta = REVIEW_TYPE_META[r.reviewType ?? r.reviewPeriod] ?? { label: r.reviewPeriod ?? "Review", colorClass: "bg-muted text-muted-foreground" };
                const rating = r.overallSatisfactionRating ? parseInt(r.overallSatisfactionRating) : null;
                let metricRows: any[] = [];
                try { if (r.metricActuals) metricRows = JSON.parse(r.metricActuals); } catch {}
                let rcRows: any[] = [];
                try { if (r.rootCauseResolutions) rcRows = JSON.parse(r.rootCauseResolutions); } catch {}
                return (
                  <div key={r.id} className="p-4 border rounded-lg space-y-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", typeMeta.colorClass)}>{typeMeta.label}</span>
                      {r.reviewDate && <span className="text-xs text-muted-foreground">{r.reviewDate}</span>}
                      {rating !== null && !isNaN(rating) && rating > 0 && (
                        <div className="flex items-center gap-0.5 ml-1">
                          {[1,2,3,4,5].map(n => (
                            <svg key={n} className={cn("h-3.5 w-3.5", n <= rating ? "fill-amber-400 text-amber-400" : "fill-muted text-muted")} viewBox="0 0 20 20">
                              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                            </svg>
                          ))}
                        </div>
                      )}
                    </div>
                    {metricRows.length > 0 ? (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Metric Actuals</p>
                        <div className="space-y-1 rounded-lg border bg-muted/20 p-3">
                          {metricRows.map((m: any, i: number) => (
                            <div key={i} className="flex items-center gap-3 text-sm">
                              <span className="font-medium flex-1 min-w-0">{m.metricName}{m.unit ? ` (${m.unit})` : ""}</span>
                              <span className="text-muted-foreground shrink-0">{m.baselineValue || "—"} →</span>
                              <span className="text-primary font-semibold shrink-0">{m.currentValue}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : r.actualMetrics ? (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Metrics measured</p>
                        <FormattedText text={r.actualMetrics} className="text-sm leading-relaxed" />
                      </div>
                    ) : null}
                    {rcRows.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1"><ShieldCheck className="h-3 w-3" /> Root Cause Resolution</p>
                        <div className="space-y-1.5">
                          {rcRows.map((rc: any, i: number) => {
                            const meta = STATUS_META[rc.status] ?? STATUS_META.not_yet;
                            return (
                              <div key={i} className="flex items-start gap-2 rounded-lg border bg-muted/10 p-2.5">
                                <span className={cn("shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold", meta.cls)}>{meta.label}</span>
                                <div className="min-w-0">
                                  <p className="text-sm font-medium leading-snug">{rc.rootCauseTitle}</p>
                                  {rc.evidence && <p className="text-xs text-muted-foreground mt-0.5">{rc.evidence}</p>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {r.consultantNotes && (
                      <div className="border-t pt-2">
                        <p className="text-xs text-muted-foreground italic">{r.consultantNotes}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}


        {/* 7A — Metric Trend Charts */}
        {(() => {
          const reviewsWithActuals = reviews.filter((r: any) => {
            try { return r.metricActuals && JSON.parse(r.metricActuals).length > 0; } catch { return false; }
          });
          if (reviewsWithActuals.length < 2) return null;

          const PERIOD_LABELS: Record<string, string> = {
            "30-day": "30 day", "30_day": "30 day",
            "60-day": "60 day", "60_day": "60 day",
            "90-day": "90 day", "90_day": "90 day",
            "final": "Final",
          };

          const metricMap: Record<string, Array<{ label: string; value: number }>> = {};
          baselineMetrics.forEach((m: any) => {
            const v = parseFloat(m.currentValue);
            if (!isNaN(v)) metricMap[m.metricName] = [{ label: "Baseline", value: v }];
          });
          reviewsWithActuals.forEach((r: any) => {
            const label = PERIOD_LABELS[r.reviewType ?? r.reviewPeriod ?? ""] ?? (r.reviewDate ?? "Review");
            let rows: any[] = [];
            try { rows = JSON.parse(r.metricActuals); } catch {}
            rows.forEach((row: any) => {
              const v = parseFloat(row.currentValue);
              if (!isNaN(v)) {
                if (!metricMap[row.metricName]) metricMap[row.metricName] = [];
                if (!metricMap[row.metricName].some((p: any) => p.label === label)) {
                  metricMap[row.metricName].push({ label, value: v });
                }
              }
            });
          });

          const eligibleMetrics = Object.entries(metricMap).filter(([, pts]) => pts.length >= 2);
          if (eligibleMetrics.length === 0) return null;

          const COLOURS = ["#6366f1","#22c55e","#f59e0b","#ef4444","#14b8a6","#f97316"];
          return (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><TrendingUp className="h-5 w-5 text-primary" /> Metric Trends</CardTitle>
                <CardDescription>How your key metrics have moved from baseline through each post-implementation review</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {eligibleMetrics.map(([metricName, points], ci) => {
                  const colour = COLOURS[ci % COLOURS.length];
                  const unit = baselineMetrics.find((m: any) => m.metricName === metricName)?.unit ?? "";
                  return (
                    <div key={metricName}>
                      <p className="text-sm font-medium mb-2">{metricName}{unit ? ` (${unit})` : ""}</p>
                      <ResponsiveContainer width="100%" height={160}>
                        <LineChart data={points} margin={{ top: 4, right: 20, left: 0, bottom: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} width={40} />
                          <Tooltip formatter={(v: any) => [`${v}${unit ? " " + unit : ""}`, metricName]} />
                          <Line type="monotone" dataKey="value" stroke={colour} strokeWidth={2} dot={{ r: 4, fill: colour }} activeDot={{ r: 5 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          );
        })()}

        {/* Submit Review Dialog */}
        <Dialog open={showReview} onOpenChange={setShowReview}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Post-Implementation Check-in</DialogTitle>
            </DialogHeader>
            <div className="space-y-5 max-h-[65vh] overflow-y-auto pr-1">
              {/* Step 1 — Review type + date */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Step 1 — Review type</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Type *</Label>
                    <Select value={reviewType} onValueChange={setReviewType}>
                      <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="30-day">30-day check-in</SelectItem>
                        <SelectItem value="60-day">60-day check-in</SelectItem>
                        <SelectItem value="90-day">90-day review</SelectItem>
                        <SelectItem value="custom">Custom</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Date *</Label>
                    <Input type="date" value={reviewDate} onChange={e => setReviewDate(e.target.value)} className="mt-1" />
                  </div>
                </div>
              </div>

              {/* Step 2 — Metric actuals */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Step 2 — Metric actuals</p>
                {metricActualRows.length > 0 ? (
                  <div className="rounded-lg border overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50">
                        <tr>
                          <th className="text-left px-3 py-2 font-medium text-muted-foreground">Metric</th>
                          <th className="text-left px-3 py-2 font-medium text-muted-foreground">Baseline</th>
                          <th className="text-left px-3 py-2 font-medium text-muted-foreground">Current value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {metricActualRows.map((row, i) => (
                          <tr key={i} className="border-t">
                            <td className="px-3 py-2 font-medium">{row.metricName}{row.unit ? ` (${row.unit})` : ""}</td>
                            <td className="px-3 py-2 text-muted-foreground">{row.baselineValue || "—"}</td>
                            <td className="px-3 py-2">
                              <Input
                                value={row.currentValue}
                                onChange={e => setMetricActualRows(rows => rows.map((r, j) => j === i ? { ...r, currentValue: e.target.value } : r))}
                                placeholder="Enter current value"
                                className="h-8 text-sm"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div>
                    <Label>Describe the improvements measured so far</Label>
                    <Textarea placeholder="e.g. Processing time reduced from 4 hours to 1.5 hours." rows={3} className="mt-1 resize-none" />
                  </div>
                )}
              </div>

              {/* Step 3 — Root cause resolution */}
              {rcResolutionRows.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Step 3 — Root cause resolution</p>
                  <div className="space-y-2">
                    {rcResolutionRows.map((row, i) => (
                      <div key={i} className="rounded-lg border p-3 space-y-2 bg-muted/20">
                        <p className="text-sm font-medium">{row.rootCauseTitle}</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <select
                            value={row.status}
                            onChange={e => setRcResolutionRows(rows => rows.map((r, j) => j === i ? { ...r, status: e.target.value } : r))}
                            className="border border-input bg-background rounded-md px-2 py-1.5 text-sm"
                          >
                            <option value="not_yet">Not yet addressed</option>
                            <option value="partially_resolved">Partially resolved</option>
                            <option value="resolved">Fully resolved</option>
                          </select>
                          <Input
                            value={row.evidence}
                            onChange={e => setRcResolutionRows(rows => rows.map((r, j) => j === i ? { ...r, evidence: e.target.value } : r))}
                            placeholder="Evidence or notes (optional)"
                            className="h-9 text-sm"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 4 — Overall satisfaction */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Step 4 — Overall satisfaction</p>
                <div className="flex gap-2">
                  {[1,2,3,4,5].map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setStarRating(n)}
                      className={cn(
                        "w-9 h-9 rounded-full text-sm font-semibold border transition-colors",
                        starRating === n ? "bg-amber-400 text-white border-amber-400" : "bg-background border-border hover:bg-muted"
                      )}
                    >{n}</button>
                  ))}
                  {starRating > 0 && (
                    <span className="text-xs text-muted-foreground self-center ml-1">
                      {["","Poor","Below expectations","Met expectations","Good","Excellent"][starRating]}
                    </span>
                  )}
                </div>
              </div>

              {/* Step 5 — Consultant notes */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Step 5 — Notes (optional)</p>
                <Textarea
                  placeholder="Any additional observations or context..."
                  value={consultantNotes}
                  onChange={e => setConsultantNotes(e.target.value)}
                  rows={2}
                  className="resize-none"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowReview(false)}>Cancel</Button>
              <Button onClick={submitReview} disabled={savingReview || !reviewType || !reviewDate}>
                {savingReview ? "Submitting..." : "Submit review"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PortalEngagementLayout>
  );
}
