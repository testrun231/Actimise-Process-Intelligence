import { useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useGeneration } from "@/context/generation";
import { SmartNextStep } from "@/components/SmartNextStep";
import { StalenessAlert } from "@/components/StalenessAlert";
import { useGetMeasure, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { PhaseClientVisibilityPanel } from "@/components/PhaseClientVisibilityPanel";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Play, TrendingUp, FileBarChart, Plus, AlertTriangle, Send, RotateCcw, CheckCircle2, ShieldCheck, Star, ClipboardList, X, EyeOff, Loader2, Users, ChevronRight, Award, Pencil } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";
import { ConsultantAssistPanel } from "@/components/ConsultantAssistPanel";

const REVIEW_TYPE_META: Record<string, { label: string; colorClass: string }> = {
  "30-day":  { label: "30-Day Check-in",        colorClass: "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300" },
  "60-day":  { label: "60-Day Review",           colorClass: "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300" },
  "90-day":  { label: "90-Day Review",           colorClass: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300" },
  "final":   { label: "Final Sign-off Review",   colorClass: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300" },
};

const SATISFACTION_LABELS = ["", "Poor", "Below expectations", "Met expectations", "Good", "Excellent"];

function StarRating({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map(n => (
        <svg key={n} className={cn("h-4 w-4", n <= rating ? "fill-amber-400 text-amber-400" : "fill-muted text-muted")} viewBox="0 0 20 20">
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
        </svg>
      ))}
      <span className="text-xs text-muted-foreground ml-0.5">{SATISFACTION_LABELS[rating]}</span>
    </div>
  );
}

interface Props { params: { engId: string } }

export default function MeasurePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const { data, isLoading, refetch } = useGetMeasure(engId);
  const [generating, setGenerating] = useState<string | null>(null);
  const { start: genStart, finish: genFinish, isActive: genActive, subscribe: genSubscribe } = useGeneration();
  const genKey = `console:${engId}:measure`;
  const [addingReview, setAddingReview] = useState(false);
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [clientPreference, setClientPreference] = useState<ApproachType | null>(null);
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [reportDelivered, setReportDelivered] = useState(false);
  const [deliveringReport, setDeliveringReport] = useState(false);
  const [revoking, setRevoking] = useState(false);
  // Report inline editing
  const [editingReport, setEditingReport] = useState(false);
  const [editReportContent, setEditReportContent] = useState("");
  const [savingReportEdit, setSavingReportEdit] = useState(false);
  // Report override
  const [overrideFileName, setOverrideFileName] = useState<string | null>(null);
  const [overrideMimeType, setOverrideMimeType] = useState<string | null>(null);
  const [uploadingOverride, setUploadingOverride] = useState(false);
  const [removingOverride, setRemovingOverride] = useState(false);
  const [generatingCert, setGeneratingCert] = useState(false);
  const [showCertDialog, setShowCertDialog] = useState(false);
  const [certFields, setCertFields] = useState({ orgName: "", processName: "", startDate: "", endDate: "", outcomes: "", issuedBy: "Actimise Process Intelligence" });
  const { data: engagement } = useGetEngagement(engId);

  useEffect(() => {
    apiFetch<any>(`/design/${engId}/selected-approach`, token)
      .then(r => {
        if (r?.selectedApproach) setSelectedApproach(r.selectedApproach as ApproachType);
        if (r?.clientApproachPreference) setClientPreference(r.clientApproachPreference as ApproachType);
        if (r?.measureGeneratedWithApproach) setGeneratedWithApproach(r.measureGeneratedWithApproach as ApproachType);
      })
      .catch(() => {});
  }, [engId, token]);

  useEffect(() => {
    apiFetch<any>(`/report/${engId}/status`, token)
      .then(r => {
        if (typeof r?.released === "boolean") setReportDelivered(r.released);
      })
      .catch(() => {});
    // Also fetch override info from the report endpoint (consultant can see it)
    apiFetch<any>(`/report/${engId}`, token)
      .then(r => {
        if (r?.overrideFileName) { setOverrideFileName(r.overrideFileName); setOverrideMimeType(r.overrideMimeType); }
      })
      .catch(() => {});
  }, [engId, token]);

  const uploadCustomReport = async (file: File) => {
    setUploadingOverride(true);
    try {
      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = (e) => {
          const result = e.target?.result as string;
          resolve(result.split(",")[1] ?? ""); // strip the data:...;base64, prefix
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await apiFetch(`/report/${engId}/override`, token, {
        method: "POST",
        body: JSON.stringify({ base64, fileName: file.name, mimeType: file.type || "application/octet-stream" }),
      });
      setOverrideFileName(file.name);
      setOverrideMimeType(file.type || "application/octet-stream");
      toast({ title: "Custom report uploaded", description: `"${file.name}" will be available for client download when the report is released.` });
    } catch (e: any) {
      toast({ title: "Upload failed", description: e?.message ?? "Could not upload the file", variant: "destructive" });
    } finally {
      setUploadingOverride(false);
    }
  };

  const removeCustomReport = async () => {
    setRemovingOverride(true);
    try {
      await apiFetch(`/report/${engId}/override`, token, { method: "DELETE" });
      setOverrideFileName(null);
      setOverrideMimeType(null);
      toast({ title: "Custom report removed", description: "The AI-generated report will be shown to the client." });
    } catch (e: any) {
      toast({ title: "Failed to remove override", description: e?.message, variant: "destructive" });
    } finally {
      setRemovingOverride(false);
    }
  };

  const deliverReport = async () => {
    setDeliveringReport(true);
    try {
      await apiFetch(`/report/${engId}/deliver`, token, { method: "POST" });
      setReportDelivered(true);
      toast({ title: "Report delivered", description: "The final report is now visible in the client portal. They have been notified by email." });
    } catch (err: any) {
      toast({ title: "Failed to deliver report", description: err.message, variant: "destructive" });
    } finally {
      setDeliveringReport(false);
    }
  };

  const revokeFromClient = async () => {
    setRevoking(true);
    try {
      await apiFetch(`/engagements/${engId}/revoke-phase-from-client`, token, { method: "POST" });
      toast({ title: "Phase pulled back", description: "Measure phase is no longer visible to the client." });
    } catch (err: any) {
      toast({ title: "Failed to pull back", description: err.message, variant: "destructive" });
    } finally { setRevoking(false); }
  };

  const revokeReport = async () => {
    setDeliveringReport(true);
    try {
      await apiFetch(`/report/${engId}/revoke`, token, { method: "POST" });
      setReportDelivered(false);
      toast({ title: "Report withdrawn", description: "The report has been removed from the client portal." });
    } catch (err: any) {
      toast({ title: "Failed to withdraw report", description: err.message, variant: "destructive" });
    } finally {
      setDeliveringReport(false);
    }
  };

  const startEditReport = () => {
    const report = ((data as any)?.reports ?? [])[0];
    if (!report) return;
    setEditReportContent(report.content ?? "");
    setEditingReport(true);
  };

  const cancelEditReport = () => {
    setEditingReport(false);
    setEditReportContent("");
  };

  const saveReportEdit = async () => {
    const report = ((data as any)?.reports ?? [])[0];
    if (!report || !editReportContent.trim()) return;
    setSavingReportEdit(true);
    try {
      await apiFetch(`/measure/${engId}/report/${report.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ content: editReportContent }),
      });
      await refetch();
      setEditingReport(false);
      setEditReportContent("");
      toast({ title: "Report updated", description: "Your changes have been saved." });
    } catch (err: any) {
      toast({ title: "Failed to save changes", description: err.message, variant: "destructive" });
    } finally {
      setSavingReportEdit(false); }
  };

  const openCertDialog = () => {
    const roiSummary = (data as any)?.roiSummary;
    const eng = engagement as any;
    const rawStart = eng?.createdAt ? new Date(eng.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
    const rawEnd = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    const rawOutcomes = roiSummary?.actualImprovementAchieved
      ? String(roiSummary.actualImprovementAchieved).replace(/^-\s*/gm, "• ").replace(/\*\*/g, "")
      : "";
    setCertFields({
      orgName: eng?.organisationName ?? "",
      processName: eng?.title ?? "",
      startDate: rawStart,
      endDate: rawEnd,
      outcomes: rawOutcomes,
      issuedBy: "Actimise Process Intelligence",
    });
    setShowCertDialog(true);
  };

  const downloadCertificate = async (overrides?: typeof certFields) => {
    setGeneratingCert(true);
    try {
      const body = overrides ?? {};
      const response = await fetch(`/api/engagements/${engId}/certificate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error("Failed to generate certificate");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `actimise-certificate.pdf`; a.click();
      URL.revokeObjectURL(url);
      toast({ title: "Certificate downloaded" });
      setShowCertDialog(false);
    } catch (err: any) {
      toast({ title: "Certificate failed", description: err.message, variant: "destructive" });
    } finally { setGeneratingCert(false); }
  };

  useEffect(() => {
    if (genActive(genKey)) {
      setGenerating("active");
      return genSubscribe(genKey, () => { setGenerating(null); refetch(); });
    }
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

  const reviews = (data as any)?.reviews ?? [];
  const roiSummary = (data as any)?.roiSummary;
  const reports = (data as any)?.reports ?? [];
  const baselineMetrics: any[] = (data as any)?.baselineMetrics ?? [];
  const rootCauses: any[] = (data as any)?.rootCauses ?? [];

  const emptyMetricRows = () => baselineMetrics.map((m: any) => ({
    metricName: m.metricName ?? "",
    baselineValue: m.currentValue ?? "",
    unit: m.unit ?? "",
    currentValue: "",
  }));

  const emptyRcRows = () => rootCauses.map((rc: any) => ({
    rootCauseTitle: rc.title ?? "",
    status: "not_yet",
    evidence: "",
  }));

  const [metricActualRows, setMetricActualRows] = useState<Array<{ metricName: string; baselineValue: string; unit: string; currentValue: string }>>([]);
  const [rcResolutionRows, setRcResolutionRows] = useState<Array<{ rootCauseTitle: string; status: string; evidence: string }>>([]);

  useEffect(() => {
    if (baselineMetrics.length > 0 && metricActualRows.length === 0) setMetricActualRows(emptyMetricRows());
  }, [baselineMetrics.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (rootCauses.length > 0 && rcResolutionRows.length === 0) setRcResolutionRows(emptyRcRows());
  }, [rootCauses.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const resetReviewForm = () => {
    setReviewForm({ reviewType: "30-day", reviewPeriod: "", reviewDate: "", whatIsWorking: "", whatIsNotWorking: "", adjustmentsRequired: "", implementationFeedback: "", overallSatisfactionRating: "", consultantNotes: "" });
    setMetricActualRows(emptyMetricRows());
    setRcResolutionRows(emptyRcRows());
  };

  const [reviewForm, setReviewForm] = useState({
    reviewType: "30-day", reviewPeriod: "", reviewDate: "", whatIsWorking: "", whatIsNotWorking: "", adjustmentsRequired: "", implementationFeedback: "", overallSatisfactionRating: "" as string, consultantNotes: "",
  });

  const [roiForm, setRoiForm] = useState({ implementationCost: "", engagementCost: "" });

  const addReview = async () => {
    if (!reviewForm.reviewDate) {
      toast({ title: "Review date required", variant: "destructive" });
      return;
    }
    const filledMetrics = metricActualRows.filter(r => r.currentValue);
    const payload = {
      ...reviewForm,
      reviewPeriod: reviewForm.reviewType,
      metricActuals: filledMetrics.length > 0
        ? JSON.stringify(filledMetrics.map(r => ({ metricName: r.metricName, baselineValue: r.baselineValue, currentValue: r.currentValue, unit: r.unit })))
        : undefined,
      rootCauseResolutions: rcResolutionRows.length > 0
        ? JSON.stringify(rcResolutionRows.map(r => ({ rootCauseTitle: r.rootCauseTitle, status: r.status, evidence: r.evidence })))
        : undefined,
    };
    try {
      await apiFetch(`/measure/${engId}/reviews`, token, { method: "POST", body: JSON.stringify(payload) });
      setAddingReview(false);
      resetReviewForm();
      toast({ title: "Review added" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const calculateRoi = async () => {
    setGenerating("roi");
    genStart(genKey, "measure", "ROI Calculation");
    try {
      await apiFetch(`/measure/${engId}/roi/calculate`, token, {
        method: "POST",
        body: JSON.stringify({
          implementationCost: roiForm.implementationCost ? parseFloat(roiForm.implementationCost) : null,
          engagementCost: roiForm.engagementCost ? parseFloat(roiForm.engagementCost) : null,
        }),
      });
      toast({ title: "ROI calculated" });
      setGeneratedWithApproach(selectedApproach);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setGenerating(null);
      genFinish(genKey);
    }
  };

  const generateReport = async () => {
    setGenerating("report");
    genStart(genKey, "measure", "Outcomes Report");
    try {
      await apiFetch(`/measure/${engId}/report/generate`, token, { method: "POST" });
      toast({ title: "Report generated" });
      setGeneratedWithApproach(selectedApproach);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setGenerating(null);
      genFinish(genKey);
    }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 8: Measure" phaseKey="measure">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 8: Measure" phaseKey="measure">
      <div className="space-y-4">
        <StalenessAlert engagementId={engId} phase="measure" />

        {/* ── Programme Approach Context ── */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-0.5">Programme Approach</p>
          {generatedWithApproach && selectedApproach && generatedWithApproach !== selectedApproach && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <p>Measure content was generated using the <strong className="capitalize">{generatedWithApproach}</strong> approach, but <strong className="capitalize">{selectedApproach}</strong> is now selected. Regenerate the ROI analysis or outcomes report to reflect the updated approach.</p>
            </div>
          )}
          <ProgrammeApproach phase="measure" selectedApproach={selectedApproach} onSelect={selectApproach} clientPreference={clientPreference} saving={savingApproach || !!generating} />
        </div>

        <PhaseClientVisibilityPanel phase="measure" engId={engId} compact />

        <SmartNextStep
          phaseKey="measure"
          steps={[
            {
              id: "no-reviews",
              condition: reviews.length === 0,
              emoji: "📊",
              priority: "urgent",
              title: "Log your first post-implementation review",
              description: "Now that changes have been made, it's time to measure whether they worked. Click 'Add Review' to record your 30-day check-in — compare how things are working now versus how they were before.",
              tip: "A review is just a snapshot of how the process is performing. Record what's improved, what's still a problem, and any new issues that have come up.",
            },
            {
              id: "no-roi",
              condition: reviews.length > 0 && !roiSummary,
              emoji: "💰",
              title: "Calculate your return on investment",
              description: `You have ${reviews.length} review${reviews.length === 1 ? "" : "s"} logged. Now switch to the ROI tab to calculate the financial value of the improvements — this shows the business case was justified.`,
            },
            {
              id: "no-report",
              condition: reviews.length > 0 && !!roiSummary && reports.length === 0,
              emoji: "📝",
              title: "Generate your final programme report",
              description: "Nearly done! Switch to the Report tab and generate your final summary — this documents everything achieved during the programme, ready to share with stakeholders.",
            },
            {
              id: "all-done",
              condition: reports.length > 0,
              emoji: "🏆",
              title: "Programme complete!",
              description: "Congratulations — you have reviews, ROI, and a final report. The improvement programme is complete. Download the report to share with your team and stakeholders.",
            },
          ]}
        />
        {/* ── Programme Completion Checklist (Part 9B) ── */}
        {(() => {
          const has30Day = reviews.some((r: any) => ["30-day", "30_day"].includes(r.reviewType ?? r.reviewPeriod ?? ""));
          const hasRoi = !!roiSummary;
          const hasFinalReport = reportDelivered;
          const hasSatisfaction = reviews.some((r: any) => r.overallSatisfactionRating && parseInt(r.overallSatisfactionRating) > 0);
          const items = [
            { label: "30-day post-implementation review completed", done: has30Day },
            { label: "ROI calculated", done: hasRoi },
            { label: "Final report generated and published to client", done: hasFinalReport },
            { label: "Client satisfaction rating recorded", done: hasSatisfaction },
          ];
          const doneCount = items.filter(i => i.done).length;
          const allDone = doneCount === items.length;
          return (
            <Card className={cn("border", allDone ? "border-emerald-500/40 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5")}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-4">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ClipboardList className="h-4 w-4" /> Programme Completion Checklist
                  </CardTitle>
                  <span className={cn("text-sm font-semibold", allDone ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
                    {doneCount}/{items.length} requirements met
                  </span>
                </div>
              </CardHeader>
              <CardContent className="pt-0 space-y-2">
                {items.map(item => (
                  <div key={item.label} className="flex items-center gap-2.5">
                    {item.done
                      ? <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      : <X className="h-4 w-4 text-red-500 shrink-0" />}
                    <span className={cn("text-sm", item.done ? "text-foreground" : "text-muted-foreground")}>{item.label}</span>
                  </div>
                ))}
                {!allDone && (
                  <p className="text-xs text-muted-foreground pt-1">Complete all four requirements before marking this engagement as complete.</p>
                )}
              </CardContent>
            </Card>
          );
        })()}

        <Tabs defaultValue="reviews">
          <TabsList>
            <TabsTrigger value="reviews">Reviews</TabsTrigger>
            <TabsTrigger value="roi">ROI</TabsTrigger>
            <TabsTrigger value="report">Report</TabsTrigger>
          </TabsList>

          {/* REVIEWS */}
          <TabsContent value="reviews" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">30/60/90 day post-implementation reviews</p>
              <Button size="sm" onClick={() => setAddingReview(!addingReview)}>
                <Plus className="h-4 w-4 mr-2" /> Add Review
              </Button>
            </div>

            {addingReview && (
              <Card>
                <CardHeader><CardTitle className="text-base">New Post-Implementation Review</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <Label>Review Type</Label>
                      <select
                        value={reviewForm.reviewType}
                        onChange={e => setReviewForm(f => ({ ...f, reviewType: e.target.value, reviewPeriod: e.target.value }))}
                        className="mt-1 w-full border border-input bg-background rounded-md px-3 py-2 text-sm"
                      >
                        <option value="30-day">30-Day Check-in</option>
                        <option value="60-day">60-Day Review</option>
                        <option value="90-day">90-Day Review</option>
                        <option value="final">Final Sign-off Review</option>
                      </select>
                    </div>
                    <div>
                      <Label>Review Date</Label>
                      <Input type="date" value={reviewForm.reviewDate} onChange={e => setReviewForm(f => ({ ...f, reviewDate: e.target.value }))} className="mt-1" />
                    </div>
                    <div>
                      <Label>Client Satisfaction (1–5)</Label>
                      <div className="flex gap-1.5 mt-2">
                        {[1, 2, 3, 4, 5].map(n => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setReviewForm(f => ({ ...f, overallSatisfactionRating: String(n) }))}
                            className={cn(
                              "w-8 h-8 rounded-full text-sm font-semibold border transition-colors",
                              reviewForm.overallSatisfactionRating === String(n)
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-background border-border hover:bg-muted"
                            )}
                          >
                            {n}
                          </button>
                        ))}
                        {reviewForm.overallSatisfactionRating && (
                          <span className="text-xs text-muted-foreground self-center ml-1">
                            {["", "Poor", "Below expectations", "Met expectations", "Good", "Excellent"][parseInt(reviewForm.overallSatisfactionRating)]}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* ── Per-metric actuals ── */}
                  {metricActualRows.length > 0 && (
                    <div>
                      <Label className="flex items-center gap-1.5 mb-2"><TrendingUp className="h-3.5 w-3.5 text-muted-foreground" /> Metric Actuals</Label>
                      <div className="rounded-lg border overflow-hidden">
                        <table className="w-full text-sm">
                          <thead className="bg-muted/50">
                            <tr>
                              <th className="text-left px-3 py-2 font-medium text-muted-foreground">Metric</th>
                              <th className="text-left px-3 py-2 font-medium text-muted-foreground">Baseline</th>
                              <th className="text-left px-3 py-2 font-medium text-muted-foreground">Current Actual</th>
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
                    </div>
                  )}

                  {/* ── Per root-cause resolution ── */}
                  {rcResolutionRows.length > 0 && (
                    <div>
                      <Label className="flex items-center gap-1.5 mb-2"><ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" /> Root Cause Resolution Status</Label>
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
                                <option value="not_yet">Not yet resolved</option>
                                <option value="partially_resolved">Partially resolved</option>
                                <option value="resolved">Resolved</option>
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

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <Label>What's Working</Label>
                      <Textarea value={reviewForm.whatIsWorking} onChange={e => setReviewForm(f => ({ ...f, whatIsWorking: e.target.value }))} className="mt-1" rows={3} />
                    </div>
                    <div>
                      <Label>What's Not Working</Label>
                      <Textarea value={reviewForm.whatIsNotWorking} onChange={e => setReviewForm(f => ({ ...f, whatIsNotWorking: e.target.value }))} className="mt-1" rows={3} />
                    </div>
                    <div>
                      <Label>Adjustments Required</Label>
                      <Textarea value={reviewForm.adjustmentsRequired} onChange={e => setReviewForm(f => ({ ...f, adjustmentsRequired: e.target.value }))} className="mt-1" rows={3} />
                    </div>
                  </div>
                  <div>
                    <Label>Consultant Notes</Label>
                    <Textarea value={reviewForm.consultantNotes} onChange={e => setReviewForm(f => ({ ...f, consultantNotes: e.target.value }))} className="mt-1" rows={2} placeholder="Internal notes for the programme record — not shown to the client." />
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={addReview}>Save Review</Button>
                    <Button variant="outline" onClick={() => { setAddingReview(false); resetReviewForm(); }}>Cancel</Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {reviews.length === 0 && !addingReview ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <TrendingUp className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No reviews added yet</p>
                <p className="text-sm">Add post-implementation reviews at 30, 60, and 90 days</p>
              </div>
            ) : (
              <div className="space-y-4">
                {reviews.map((review: any) => {
                  const typeMeta = REVIEW_TYPE_META[review.reviewType ?? review.reviewPeriod] ?? { label: review.reviewPeriod ?? "Review", colorClass: "bg-muted text-muted-foreground" };
                  const rating = review.overallSatisfactionRating ? parseInt(review.overallSatisfactionRating) : null;
                  const hasColumns = review.whatIsWorking || review.whatIsNotWorking || review.adjustmentsRequired;
                  return (
                    <Card key={review.id} className="overflow-hidden">
                      <CardHeader className="pb-3 border-b bg-muted/30">
                        <div className="flex items-start justify-between gap-4 flex-wrap">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", typeMeta.colorClass)}>
                                {typeMeta.label}
                              </span>
                              {review.reviewDate && (
                                <span className="text-xs text-muted-foreground">{review.reviewDate}</span>
                              )}
                            </div>
                            {rating !== null && !isNaN(rating) && rating > 0 && (
                              <StarRating rating={rating} />
                            )}
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="pt-4 space-y-4">
                        {review.metricActuals ? (() => {
                          let rows: any[] = [];
                          try { rows = JSON.parse(review.metricActuals); } catch {}
                          return rows.length > 0 ? (
                            <div className="rounded-lg border bg-muted/20 p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Metric Actuals</p>
                              <div className="space-y-1.5">
                                {rows.map((m: any, mi: number) => (
                                  <div key={mi} className="flex items-center gap-3 text-sm">
                                    <span className="font-medium min-w-0 flex-1">{m.metricName}{m.unit ? ` (${m.unit})` : ""}</span>
                                    <span className="text-muted-foreground shrink-0">Was: {m.baselineValue || "—"}</span>
                                    <span className="text-primary font-semibold shrink-0">Now: {m.currentValue}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : null;
                        })() : review.actualMetrics ? (
                          <div className="rounded-lg border bg-muted/20 p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Actual Metrics</p>
                            <p className="text-sm leading-relaxed">{review.actualMetrics}</p>
                          </div>
                        ) : null}

                        {hasColumns && (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            {review.whatIsWorking && (
                              <div className="rounded-lg border border-green-200 dark:border-green-800/40 bg-green-50 dark:bg-green-500/8 p-3">
                                <p className="text-xs font-semibold text-green-700 dark:text-green-400 mb-2 flex items-center gap-1.5">
                                  <span className="h-1.5 w-1.5 rounded-full bg-green-500 inline-block" /> Working
                                </p>
                                <p className="text-sm text-green-800 dark:text-green-300 leading-relaxed whitespace-pre-line">{review.whatIsWorking}</p>
                              </div>
                            )}
                            {review.whatIsNotWorking && (
                              <div className="rounded-lg border border-red-200 dark:border-red-800/40 bg-red-50 dark:bg-red-500/8 p-3">
                                <p className="text-xs font-semibold text-red-700 dark:text-red-400 mb-2 flex items-center gap-1.5">
                                  <span className="h-1.5 w-1.5 rounded-full bg-red-500 inline-block" /> Not Working
                                </p>
                                <p className="text-sm text-red-800 dark:text-red-300 leading-relaxed whitespace-pre-line">{review.whatIsNotWorking}</p>
                              </div>
                            )}
                            {review.adjustmentsRequired && (
                              <div className="rounded-lg border border-amber-200 dark:border-amber-800/40 bg-amber-50 dark:bg-amber-500/8 p-3">
                                <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-2 flex items-center gap-1.5">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 inline-block" /> Adjustments
                                </p>
                                <p className="text-sm text-amber-800 dark:text-amber-300 leading-relaxed whitespace-pre-line">{review.adjustmentsRequired}</p>
                              </div>
                            )}
                          </div>
                        )}

                        {review.rootCauseResolutions ? (() => {
                          let parsed: any[] = [];
                          try { parsed = JSON.parse(review.rootCauseResolutions); } catch {}
                          const STATUS_META: Record<string, { label: string; cls: string }> = {
                            resolved: { label: "Resolved", cls: "bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-300" },
                            partially_resolved: { label: "Partially resolved", cls: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300" },
                            not_yet: { label: "Not yet resolved", cls: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300" },
                          };
                          return parsed.length > 0 ? (
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5"><ShieldCheck className="h-3 w-3" /> Root Cause Resolution</p>
                              <div className="space-y-2">
                                {parsed.map((rc: any, ri: number) => {
                                  const meta = STATUS_META[rc.status] ?? STATUS_META.not_yet;
                                  return (
                                    <div key={ri} className="flex items-start gap-2 rounded-lg border bg-muted/10 p-2.5">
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
                          ) : null;
                        })() : review.rootCauseResolutionNotes ? (
                          <div className="flex gap-3 rounded-lg border bg-muted/20 p-3">
                            <ShieldCheck className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">Root Cause Resolution</p>
                              <p className="text-sm leading-relaxed whitespace-pre-line">{review.rootCauseResolutionNotes}</p>
                            </div>
                          </div>
                        ) : null}

                        {review.implementationFeedback && (
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">Implementation Feedback</p>
                            <p className="text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{review.implementationFeedback}</p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
            {/* 7A — Metric trend charts */}
            {(() => {
              const reviewsWithActuals = reviews.filter((r: any) => {
                try { return r.metricActuals && JSON.parse(r.metricActuals).length > 0; } catch { return false; }
              });
              if (reviewsWithActuals.length < 2) return null;

              const PERIOD_LABELS: Record<string, string> = {
                "30-day": "30 day", "30_day": "30 day",
                "60-day": "60 day", "60_day": "60 day",
                "90-day": "90 day", "90_day": "90 day",
                "final":  "Final",
              };

              const metricMap: Record<string, Array<{ label: string; value: number }>> = {};
              baselineMetrics.forEach((m: any) => {
                const v = parseFloat(m.currentValue);
                if (!isNaN(v)) {
                  metricMap[m.metricName] = [{ label: "Baseline", value: v }];
                }
              });
              reviewsWithActuals.forEach((r: any) => {
                const label = PERIOD_LABELS[r.reviewType ?? r.reviewPeriod ?? ""] ?? (r.reviewDate ?? "Review");
                let rows: any[] = [];
                try { rows = JSON.parse(r.metricActuals); } catch {}
                rows.forEach((row: any) => {
                  const v = parseFloat(row.currentValue);
                  if (!isNaN(v)) {
                    if (!metricMap[row.metricName]) metricMap[row.metricName] = [];
                    if (!metricMap[row.metricName].some(p => p.label === label)) {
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
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-base"><TrendingUp className="h-4 w-4 text-primary" /> Metric Trends</CardTitle>
                    <CardDescription>Metric improvement from baseline through post-implementation reviews</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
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
          </TabsContent>

          {/* ROI */}
          <TabsContent value="roi" className="mt-4 space-y-4">
            <Card>
              <CardHeader><CardTitle>ROI Calculator</CardTitle><CardDescription>Calculate return on investment</CardDescription></CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Implementation Cost (£)</Label>
                    <Input type="number" value={roiForm.implementationCost} onChange={e => setRoiForm(f => ({ ...f, implementationCost: e.target.value }))} className="mt-1" placeholder="Optional" />
                  </div>
                  <div>
                    <Label>Engagement Cost (£)</Label>
                    <Input type="number" value={roiForm.engagementCost} onChange={e => setRoiForm(f => ({ ...f, engagementCost: e.target.value }))} className="mt-1" placeholder="Optional" />
                  </div>
                </div>
                <Button onClick={calculateRoi} disabled={!!generating}>
                  <Play className={cn("h-4 w-4 mr-2", generating === "roi" && "animate-pulse")} />
                  {generating === "roi" ? "Calculating..." : roiSummary ? "Recalculate ROI" : "Calculate ROI"}
                </Button>
              </CardContent>
            </Card>

            {roiSummary && (
              <div className="space-y-4">
                <AiDraftBanner />
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    { label: "ROI", value: roiSummary.roiPercentage !== null ? `${roiSummary.roiPercentage?.toFixed(0)}%` : null },
                    { label: "Cost Avoided", value: roiSummary.costAvoided !== null ? `£${roiSummary.costAvoided?.toLocaleString()}` : null },
                    { label: "Time Saved (hrs/yr)", value: roiSummary.timeSaved?.toFixed(0) },
                    { label: "Impl. Cost", value: roiSummary.implementationCost !== null ? `£${roiSummary.implementationCost?.toLocaleString()}` : null },
                  ].filter(m => m.value).map(m => (
                    <Card key={m.label}>
                      <CardContent className="pt-3 pb-3 text-center">
                        <p className="text-2xl font-bold text-primary">{m.value}</p>
                        <p className="text-xs text-muted-foreground">{m.label}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                {roiSummary.roiNarrative && (
                  <Card>
                    <CardHeader><CardTitle className="text-base">ROI Narrative</CardTitle></CardHeader>
                    <CardContent><p className="text-sm whitespace-pre-line">{roiSummary.roiNarrative}</p></CardContent>
                  </Card>
                )}
                {roiSummary.actualImprovementAchieved && (
                  <Card>
                    <CardHeader><CardTitle className="text-base">Improvements Achieved</CardTitle></CardHeader>
                    <CardContent><p className="text-sm whitespace-pre-line">{roiSummary.actualImprovementAchieved}</p></CardContent>
                  </Card>
                )}
              </div>
            )}
          </TabsContent>

          {/* REPORT */}
          <TabsContent value="report" className="mt-4 space-y-4">
            <div className="flex justify-between items-center gap-3 flex-wrap">
              <p className="text-sm text-muted-foreground">Generate executive outcomes report</p>
              <div className="flex gap-2 shrink-0 flex-wrap">
                <Button onClick={generateReport} disabled={!!generating}>
                  <FileBarChart className={cn("h-4 w-4 mr-2", generating === "report" && "animate-pulse")} />
                  {generating === "report" ? "Generating..." : reports.length ? "Regenerate Report" : "Generate Report"}
                </Button>
                <Button variant="outline" onClick={openCertDialog} disabled={generatingCert}>
                  {generatingCert ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Award className="h-4 w-4 mr-2" />}
                  {generatingCert ? "Generating..." : "Completion Certificate"}
                </Button>
              </div>
            </div>
            {reports.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <FileBarChart className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No report generated yet</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner message="AI Draft Report — For Consultant Review before client delivery." />

                {/* Delivery control */}
                <Card className={cn("border", reportDelivered ? "border-green-500/40 bg-green-500/5" : "border-amber-500/30 bg-amber-500/5")}>
                  <CardContent className="pt-4 pb-4 space-y-3">
                    <div className="flex items-center justify-between gap-4 flex-wrap">
                      <div className="flex items-start gap-3">
                        {reportDelivered
                          ? <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400 mt-0.5 shrink-0" />
                          : <Send className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />}
                        <div>
                          {reportDelivered ? (
                            <>
                              <p className="text-sm font-semibold text-green-700 dark:text-green-400">Report published to client portal</p>
                              <p className="text-xs text-muted-foreground mt-0.5">The client can now view the full report in their portal. They were notified by email.</p>
                            </>
                          ) : (
                            <>
                              <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">Report not yet delivered to client</p>
                              <p className="text-xs text-muted-foreground mt-0.5">Review the report above, then click "Release to Client" when ready. The client will be notified by email.</p>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        {reportDelivered ? (
                          <Button size="sm" variant="outline" onClick={revokeReport} disabled={deliveringReport || revoking}>
                            <RotateCcw className="h-4 w-4 mr-2" />
                            {revoking ? "Withdrawing..." : "Withdraw from Client"}
                          </Button>
                        ) : (
                          <Button size="sm" onClick={deliverReport} disabled={deliveringReport}>
                            <Send className="h-4 w-4 mr-2" />
                            {deliveringReport ? "Releasing..." : "Release to Client"}
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Custom report upload */}
                    <div className="border-t pt-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-medium">Custom report file</p>
                          <p className="text-[10px] text-muted-foreground">Upload your own PDF or document to give the client a polished download, alongside or instead of the AI report.</p>
                        </div>
                      </div>
                      {overrideFileName ? (
                        <div className="flex items-center gap-2 rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 px-3 py-2">
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600 shrink-0"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                          <span className="text-xs text-blue-800 dark:text-blue-300 font-medium flex-1 truncate">{overrideFileName}</span>
                          <Button
                            size="sm" variant="ghost"
                            className="h-6 px-2 text-[10px] text-red-600 hover:text-red-700 hover:bg-red-50 shrink-0"
                            onClick={removeCustomReport}
                            disabled={removingOverride}
                          >
                            {removingOverride ? "Removing..." : "Remove"}
                          </Button>
                        </div>
                      ) : (
                        <label className={cn(
                          "flex items-center gap-2 text-xs cursor-pointer rounded-md border border-dashed px-3 py-2 transition-colors",
                          uploadingOverride ? "opacity-50 pointer-events-none" : "hover:bg-accent"
                        )}>
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                          {uploadingOverride ? "Uploading..." : "Upload custom report (PDF, DOCX, etc. — max 10 MB)"}
                          <input
                            type="file"
                            className="sr-only"
                            accept=".pdf,.doc,.docx,.pptx,.xlsx,.txt,.html"
                            onChange={e => { const f = e.target.files?.[0]; if (f) uploadCustomReport(f); e.target.value = ""; }}
                          />
                        </label>
                      )}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2 pt-4 flex flex-row items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-sm font-semibold">Report Content</CardTitle>
                      <CardDescription className="text-xs mt-0.5">
                        {editingReport ? "Edit the report below — supports Markdown formatting." : "Review the AI-generated content. Click Edit to make changes before releasing to the client."}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {editingReport ? (
                        <>
                          <Button size="sm" variant="outline" onClick={cancelEditReport} disabled={savingReportEdit} className="h-7 text-xs">
                            Cancel
                          </Button>
                          <Button size="sm" onClick={saveReportEdit} disabled={savingReportEdit || !editReportContent.trim()} className="h-7 text-xs gap-1.5">
                            {savingReportEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                            {savingReportEdit ? "Saving…" : "Save Changes"}
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" variant="outline" onClick={startEditReport} className="h-7 text-xs gap-1.5">
                          <Pencil className="h-3.5 w-3.5" />Edit Report
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="pt-2 pb-6">
                    {editingReport ? (
                      <Textarea
                        value={editReportContent}
                        onChange={e => setEditReportContent(e.target.value)}
                        className="min-h-[600px] font-mono text-xs leading-relaxed resize-y"
                        placeholder="Report content in Markdown format…"
                      />
                    ) : (
                      <div className="prose prose-sm dark:prose-invert max-w-none
                        prose-headings:font-semibold prose-headings:tracking-tight
                        prose-h1:text-xl prose-h2:text-lg prose-h2:border-b prose-h2:pb-2 prose-h3:text-base
                        prose-p:leading-relaxed prose-p:text-foreground
                        prose-strong:text-foreground prose-strong:font-semibold
                        prose-li:text-foreground prose-li:leading-relaxed
                        prose-table:text-sm prose-thead:bg-muted/50 prose-th:font-semibold
                        prose-td:align-top prose-tr:border-b
                        prose-hr:border-border
                        prose-a:text-primary">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {reports[0].content}
                        </ReactMarkdown>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </TabsContent>
        </Tabs>

        <PhaseClientVisibilityPanel phase="measure" engId={engId} />

        <div className="flex items-center justify-between pt-4 border-t gap-3">
          <div className="flex items-center gap-2">
            <Button variant="outline" className="gap-2"
              disabled={(engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase}
              onClick={async () => {
                try {
                  await apiFetch(`/engagements/${engId}/release-phase-to-client`, token, { method: "POST" });
                  toast({ title: "Phase released", description: "Measure phase is now visible to the client." });
                } catch (err: any) {
                  toast({ title: err.message || "Already released", variant: "destructive" });
                }
              }}>
              <Users className="h-4 w-4" />
              {(engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase ? "Released to client" : "Release to Client"}
            </Button>
            {(engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />Client can see this phase
              </span>
            )}
            {(engagement as any)?.clientVisiblePhase >= (engagement as any)?.currentPhase && (
              <Button variant="outline" size="sm" onClick={revokeFromClient} disabled={revoking} className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
                {revoking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <EyeOff className="h-3.5 w-3.5" />}
                Pull back
              </Button>
            )}
          </div>
          <span className="text-xs text-muted-foreground">Measure is the final phase</span>
        </div>
      </div>
      <ConsultantAssistPanel engId={engId} token={token} engagementName={(engagement as any)?.title} currentPhase="measure" />

      {/* Certificate editor dialog */}
      <Dialog open={showCertDialog} onOpenChange={setShowCertDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Award className="h-5 w-5 text-primary" />
              Completion Certificate
            </DialogTitle>
            <p className="text-sm text-muted-foreground">Review and edit the certificate fields before downloading. Changes here only affect the PDF — no data is saved.</p>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Organisation name</Label>
                <Input value={certFields.orgName} onChange={e => setCertFields(f => ({ ...f, orgName: e.target.value }))} placeholder="Thornfield Financial Services" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Process / programme name</Label>
                <Input value={certFields.processName} onChange={e => setCertFields(f => ({ ...f, processName: e.target.value }))} placeholder="Client Onboarding" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Programme start date</Label>
                <Input value={certFields.startDate} onChange={e => setCertFields(f => ({ ...f, startDate: e.target.value }))} placeholder="1 December 2024" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Completion date</Label>
                <Input value={certFields.endDate} onChange={e => setCertFields(f => ({ ...f, endDate: e.target.value }))} placeholder="22 April 2026" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Key outcomes achieved</Label>
              <Textarea
                rows={5}
                value={certFields.outcomes}
                onChange={e => setCertFields(f => ({ ...f, outcomes: e.target.value }))}
                placeholder="• Cycle time reduced by 22%&#10;• KYC stage reduced by 81%&#10;• ..."
                className="text-sm resize-none"
              />
              <p className="text-[11px] text-muted-foreground">Shown in the Key Outcomes Achieved section of the certificate.</p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Issued by</Label>
              <Input value={certFields.issuedBy} onChange={e => setCertFields(f => ({ ...f, issuedBy: e.target.value }))} placeholder="Actimise Process Intelligence" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCertDialog(false)}>Cancel</Button>
            <Button onClick={() => downloadCertificate(certFields)} disabled={generatingCert}>
              {generatingCert ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Generating…</> : <><Award className="h-4 w-4 mr-2" />Download Certificate</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </EngagementLayout>
  );
}
