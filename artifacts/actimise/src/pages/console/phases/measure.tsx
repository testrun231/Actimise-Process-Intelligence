import { useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useGeneration } from "@/context/generation";
import { SmartNextStep } from "@/components/SmartNextStep";
import { StalenessAlert } from "@/components/StalenessAlert";
import { useGetMeasure, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Play, TrendingUp, FileBarChart, Plus, AlertTriangle, Send, RotateCcw, CheckCircle2, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";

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
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [reportDelivered, setReportDelivered] = useState(false);
  const [deliveringReport, setDeliveringReport] = useState(false);

  useEffect(() => {
    apiFetch<any>(`/design/${engId}/selected-approach`, token)
      .then(r => {
        if (r?.selectedApproach) setSelectedApproach(r.selectedApproach as ApproachType);
        if (r?.measureGeneratedWithApproach) setGeneratedWithApproach(r.measureGeneratedWithApproach as ApproachType);
      })
      .catch(() => {});
  }, [engId, token]);

  useEffect(() => {
    apiFetch<any>(`/report/${engId}/status`, token)
      .then(r => { if (typeof r?.released === "boolean") setReportDelivered(r.released); })
      .catch(() => {});
  }, [engId, token]);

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

  const [reviewForm, setReviewForm] = useState({
    reviewType: "30-day", reviewPeriod: "", reviewDate: "", actualMetrics: "", whatIsWorking: "", whatIsNotWorking: "", adjustmentsRequired: "", implementationFeedback: "", overallSatisfactionRating: "" as string, rootCauseResolutionNotes: "",
  });

  const [roiForm, setRoiForm] = useState({ implementationCost: "", engagementCost: "" });

  const addReview = async () => {
    if (!reviewForm.reviewPeriod || !reviewForm.reviewDate) {
      toast({ title: "Review period and date required", variant: "destructive" });
      return;
    }
    try {
      await apiFetch(`/measure/${engId}/reviews`, token, { method: "POST", body: JSON.stringify(reviewForm) });
      setAddingReview(false);
      setReviewForm({ reviewType: "30-day", reviewPeriod: "", reviewDate: "", actualMetrics: "", whatIsWorking: "", whatIsNotWorking: "", adjustmentsRequired: "", implementationFeedback: "", overallSatisfactionRating: "", rootCauseResolutionNotes: "" });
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
          <ProgrammeApproach phase="measure" selectedApproach={selectedApproach} onSelect={selectApproach} saving={savingApproach || !!generating} />
        </div>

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
                  <div>
                    <Label>Actual Metrics Measured</Label>
                    <Textarea value={reviewForm.actualMetrics} onChange={e => setReviewForm(f => ({ ...f, actualMetrics: e.target.value }))} className="mt-1" rows={2} placeholder="What were the actual measured improvements? Compare to your baseline where possible." />
                  </div>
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
                    <Label>Root Cause Resolution Status</Label>
                    <Textarea value={reviewForm.rootCauseResolutionNotes} onChange={e => setReviewForm(f => ({ ...f, rootCauseResolutionNotes: e.target.value }))} className="mt-1" rows={2} placeholder="For each root cause identified in the Diagnose phase, note whether it has been resolved, partially resolved, or remains open." />
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={addReview}>Save Review</Button>
                    <Button variant="outline" onClick={() => setAddingReview(false)}>Cancel</Button>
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
                        {review.actualMetrics && (
                          <div className="rounded-lg border bg-muted/20 p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Actual Metrics</p>
                            <p className="text-sm leading-relaxed">{review.actualMetrics}</p>
                          </div>
                        )}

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

                        {review.rootCauseResolutionNotes && (
                          <div className="flex gap-3 rounded-lg border bg-muted/20 p-3">
                            <ShieldCheck className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">Root Cause Resolution</p>
                              <p className="text-sm leading-relaxed whitespace-pre-line">{review.rootCauseResolutionNotes}</p>
                            </div>
                          </div>
                        )}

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
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Generate executive outcomes report</p>
              <Button onClick={generateReport} disabled={!!generating}>
                <FileBarChart className={cn("h-4 w-4 mr-2", generating === "report" && "animate-pulse")} />
                {generating === "report" ? "Generating..." : reports.length ? "Regenerate Report" : "Generate Report"}
              </Button>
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
                  <CardContent className="pt-4 pb-4">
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
                              <p className="text-xs text-muted-foreground mt-0.5">Review the report above, then click "Deliver to Client" when you are ready to publish it. The client will be notified by email.</p>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        {reportDelivered ? (
                          <Button size="sm" variant="outline" onClick={revokeReport} disabled={deliveringReport}>
                            <RotateCcw className="h-4 w-4 mr-2" />
                            {deliveringReport ? "Withdrawing..." : "Withdraw Report"}
                          </Button>
                        ) : (
                          <Button size="sm" onClick={deliverReport} disabled={deliveringReport}>
                            <Send className="h-4 w-4 mr-2" />
                            {deliveringReport ? "Delivering..." : "Deliver to Client"}
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-6 pb-6">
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
                  </CardContent>
                </Card>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </EngagementLayout>
  );
}
