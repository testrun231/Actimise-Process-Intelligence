import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { PageSectionNav } from "@/components/PageSectionNav";
import { PhaseGuide } from "@/components/PhaseGuide";
import { StalenessAlert } from "@/components/StalenessAlert";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { RefreshCw, TrendingUp, BarChart2, Plus, Star } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

export default function PortalMeasurePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [reviewForm, setReviewForm] = useState({ title: "", executiveSummary: "", lessonsLearned: "", nextSteps: "", overallRating: "good" });
  const [savingReview, setSavingReview] = useState(false);

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/measure/${engId}`, token);
      setData(d);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  const generateRoi = async () => {
    setGenerating(true);
    try {
      await apiFetch(`/measure/${engId}/roi/calculate`, token, { method: "POST" });
      toast({ title: "ROI analysis complete" });
      await load();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(false); }
  };

  const submitReview = async () => {
    if (!reviewForm.title.trim()) return;
    setSavingReview(true);
    try {
      await apiFetch(`/measure/${engId}/reviews`, token, {
        method: "POST",
        body: JSON.stringify(reviewForm),
      });
      toast({ title: "Review submitted", description: "Thank you for your feedback." });
      setShowReview(false);
      await load();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingReview(false); }
  };

  const roi = data?.roi;
  const reviews = data?.reviews ?? [];
  const reports = data?.reports ?? [];
  const baselineMetrics = data?.baselineMetrics ?? [];

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="measure">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="measure">
      <div className="space-y-5">
        <StalenessAlert engagementId={engId} phase="measure" />
        <PhaseGuide phaseKey="measure" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 8: Measure</h1>
            <p className="text-muted-foreground mt-1">
              Track the benefits delivered by your improvements and capture the lessons learned.
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button variant="outline" onClick={() => setShowReview(true)}>
              <Star className="h-4 w-4 mr-2" /> Submit Review
            </Button>
            <Button onClick={generateRoi} disabled={generating}>
              <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
              {generating ? "Calculating..." : roi ? "Recalculate ROI" : "Calculate ROI"}
            </Button>
          </div>
        </div>

        <PageSectionNav sections={[
          { id: "measure-before-after", label: "Before & After" },
          { id: "measure-roi", label: "ROI" },
          { id: "measure-reviews", label: "Reviews" },
        ]} />

        {/* Baseline metrics comparison */}
        {baselineMetrics.length > 0 && (
          <Card id="measure-before-after" className="scroll-mt-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><BarChart2 className="h-5 w-5" /> Before & After</CardTitle>
              <CardDescription>How your metrics have changed since the start of this engagement</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {baselineMetrics.map((m: any) => (
                <div key={m.id} className="flex items-center justify-between p-3 border rounded-lg">
                  <div>
                    <p className="font-medium">{m.metricName}</p>
                    <p className="text-sm text-muted-foreground">Baseline: {m.currentValue} {m.unit}</p>
                  </div>
                  {m.targetValue ? (
                    <div className="text-right">
                      <p className="text-lg font-bold text-green-600">{m.targetValue}</p>
                      <p className="text-xs text-muted-foreground">Target {m.unit}</p>
                    </div>
                  ) : (
                    <Badge variant="outline" className="text-xs">No target set</Badge>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* ROI */}
        {roi ? (
          <Card id="measure-roi" className="scroll-mt-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><TrendingUp className="h-5 w-5 text-green-500" /> Return on Investment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <AiDraftBanner clientFacing />
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {roi.totalBenefitValue && (
                  <div className="p-3 bg-green-50 rounded-lg text-center">
                    <p className="text-2xl font-bold text-green-700">{roi.totalBenefitValue}</p>
                    <p className="text-xs text-green-600 mt-1">Total Benefit</p>
                  </div>
                )}
                {roi.roiPercentage && (
                  <div className="p-3 bg-blue-50 rounded-lg text-center">
                    <p className="text-2xl font-bold text-blue-700">{roi.roiPercentage}%</p>
                    <p className="text-xs text-blue-600 mt-1">ROI</p>
                  </div>
                )}
                {roi.paybackPeriod && (
                  <div className="p-3 bg-purple-50 rounded-lg text-center">
                    <p className="text-2xl font-bold text-purple-700">{roi.paybackPeriod}</p>
                    <p className="text-xs text-purple-600 mt-1">Payback Period</p>
                  </div>
                )}
              </div>
              {roi.summary && <MarkdownContent content={roi.summary} />}
              {roi.qualitativeBenefits && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Qualitative Benefits</p>
                  <MarkdownContent content={roi.qualitativeBenefits} />
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-muted-foreground">
              <TrendingUp className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="font-medium">ROI not yet calculated</p>
              <p className="text-sm mt-1">Click "Calculate ROI" to generate your benefits analysis</p>
            </CardContent>
          </Card>
        )}

        {/* Reviews */}
        {reviews.length > 0 && (
          <Card id="measure-reviews" className="scroll-mt-4">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2"><Star className="h-5 w-5 text-amber-500" /> Post-Implementation Reviews</CardTitle>
              </div>
              <Button variant="outline" size="sm" onClick={() => setShowReview(true)}><Plus className="h-4 w-4 mr-1" /> Add Review</Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {reviews.map((r: any) => (
                <div key={r.id} className="p-4 border rounded-lg space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{r.title}</p>
                    {r.overallRating && <Badge variant="outline" className="capitalize text-xs shrink-0">{r.overallRating}</Badge>}
                  </div>
                  {r.executiveSummary && <p className="text-sm text-muted-foreground">{r.executiveSummary}</p>}
                  {r.lessonsLearned && (
                    <div className="pt-2">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Lessons Learned</p>
                      <p className="text-sm">{r.lessonsLearned}</p>
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Submit Review Dialog */}
        <Dialog open={showReview} onOpenChange={setShowReview}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Post-Implementation Review</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>Review Title *</Label>
                <Input placeholder="e.g. 3-Month Post-Implementation Review" value={reviewForm.title} onChange={e => setReviewForm(f => ({ ...f, title: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>Overall Rating</Label>
                <Select value={reviewForm.overallRating} onValueChange={v => setReviewForm(f => ({ ...f, overallRating: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="excellent">Excellent</SelectItem>
                    <SelectItem value="good">Good</SelectItem>
                    <SelectItem value="satisfactory">Satisfactory</SelectItem>
                    <SelectItem value="needs_improvement">Needs Improvement</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Executive Summary</Label>
                <Textarea placeholder="How did the implementation go overall?" value={reviewForm.executiveSummary} onChange={e => setReviewForm(f => ({ ...f, executiveSummary: e.target.value }))} rows={3} className="mt-1 resize-none" />
              </div>
              <div>
                <Label>Lessons Learned</Label>
                <Textarea placeholder="What worked well? What would you do differently?" value={reviewForm.lessonsLearned} onChange={e => setReviewForm(f => ({ ...f, lessonsLearned: e.target.value }))} rows={3} className="mt-1 resize-none" />
              </div>
              <div>
                <Label>Next Steps</Label>
                <Textarea placeholder="What are the recommended next steps?" value={reviewForm.nextSteps} onChange={e => setReviewForm(f => ({ ...f, nextSteps: e.target.value }))} rows={2} className="mt-1 resize-none" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowReview(false)}>Cancel</Button>
              <Button onClick={submitReview} disabled={savingReview || !reviewForm.title.trim()}>
                {savingReview ? "Submitting..." : "Submit Review"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PortalEngagementLayout>
  );
}
