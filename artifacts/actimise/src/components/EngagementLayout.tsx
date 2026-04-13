import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useGetEngagement } from "@workspace/api-client-react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { PhaseNav } from "@/components/PhaseNav";
import { GlobalChat } from "@/components/GlobalChat";
import { EngagementHealthPanel } from "@/components/EngagementHealthPanel";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useAnalytics } from "@/hooks/use-analytics";
import { ChevronLeft, Users, Clock, FileText, CheckCircle, Star, Loader2 } from "lucide-react";
import { GenerationContext, type GenerationEntry } from "@/context/generation";

interface EngagementLayoutProps {
  engagementId: number;
  phaseName: string;
  phaseKey: string;
  children: React.ReactNode;
}

interface FeedbackSummary {
  averageRating: number | null;
  totalResponses: number;
}

export function EngagementLayout({ engagementId, phaseName, phaseKey, children }: EngagementLayoutProps) {
  const [, setLocation] = useLocation();
  const { token } = useAuth();
  const { toast } = useToast();
  const { data: engagement, isLoading, refetch } = useGetEngagement(engagementId);
  const [feedbackSummary, setFeedbackSummary] = useState<FeedbackSummary | null>(null);
  const [showCompleteDialog, setShowCompleteDialog] = useState(false);
  const [completing, setCompleting] = useState(false);

  // Generation persistence
  const [activeGenerations, setActiveGenerations] = useState<GenerationEntry[]>([]);
  const genSubscribersRef = useRef<Map<string, Set<() => void>>>(new Map());

  const startGeneration = useCallback((key: string, phase: string, label: string) => {
    setActiveGenerations(prev => prev.some(g => g.key === key) ? prev : [...prev, { key, phase, label }]);
  }, []);

  const finishGeneration = useCallback((key: string) => {
    setActiveGenerations(prev => prev.filter(g => g.key !== key));
    const subs = genSubscribersRef.current.get(key);
    if (subs) { subs.forEach(cb => cb()); genSubscribersRef.current.delete(key); }
  }, []);

  const isGenerationActive = useCallback((key: string) => {
    return activeGenerations.some(g => g.key === key);
  }, [activeGenerations]);

  const subscribeGeneration = useCallback((key: string, cb: () => void) => {
    const m = genSubscribersRef.current;
    if (!m.has(key)) m.set(key, new Set());
    m.get(key)!.add(cb);
    return () => { m.get(key)?.delete(cb); };
  }, []);

  const generationCtx = useMemo(() => ({
    active: activeGenerations,
    start: startGeneration,
    finish: finishGeneration,
    isActive: isGenerationActive,
    subscribe: subscribeGeneration,
  }), [activeGenerations, startGeneration, finishGeneration, isGenerationActive, subscribeGeneration]);

  useEffect(() => {
    apiFetch<FeedbackSummary>(`/engagements/${engagementId}/feedback-summary`, token)
      .then(setFeedbackSummary)
      .catch(() => {});
  }, [engagementId, token]);

  const handleComplete = async () => {
    setCompleting(true);
    try {
      await apiFetch(`/engagements/${engagementId}/complete`, token, { method: "POST" });
      toast({ title: "Engagement marked complete", description: "A completion summary has been generated and clients notified." });
      setShowCompleteDialog(false);
      refetch();
    } catch (err: any) {
      toast({ title: "Failed to complete engagement", description: err.message, variant: "destructive" });
    } finally {
      setCompleting(false);
    }
  };

  const { track } = useAnalytics();

  // Track phase views for usage analytics
  useEffect(() => {
    if (!engagementId || !phaseKey) return;
    track({ type: "phase_viewed", engagementId, phase: phaseKey });
  }, [engagementId, phaseKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const engagementData = engagement as any;
  const isActive = engagementData?.status === "active";
  const isComplete = engagementData?.status === "complete";

  return (
    <GenerationContext.Provider value={generationCtx}>
    <ConsoleLayout title={isLoading ? "Loading..." : engagementData?.title}>
      <div className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/console/engagements")}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="flex-1 min-w-0">
            {isLoading ? (
              <Skeleton className="h-5 w-48" />
            ) : (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-semibold truncate">{engagementData?.title}</h2>
                  {isComplete && (
                    <span className="text-xs bg-green-100 dark:bg-green-500/10 text-green-700 dark:text-green-400 px-2 py-0.5 rounded-full font-medium">Complete</span>
                  )}
                  {feedbackSummary?.averageRating != null && feedbackSummary.totalResponses > 0 && (
                    <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 px-2 py-0.5 rounded-full">
                      <Star className="h-3 w-3 fill-current" />
                      {feedbackSummary.averageRating.toFixed(1)}
                      <span className="opacity-70">({feedbackSummary.totalResponses})</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{engagementData?.organisationName}</p>
              </>
            )}
          </div>

          {/* Header action buttons */}
          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant="ghost" size="sm"
              className="gap-1.5 text-muted-foreground hover:text-foreground"
              onClick={() => setLocation(`/console/engagement/${engagementId}/time`)}
              title="Time tracking"
            >
              <Clock className="h-4 w-4" />
              <span className="hidden sm:inline text-xs">Time</span>
            </Button>
            <Button
              variant="ghost" size="sm"
              className="gap-1.5 text-muted-foreground hover:text-foreground"
              onClick={() => setLocation(`/console/engagement/${engagementId}/proposal`)}
              title="Client proposal"
            >
              <FileText className="h-4 w-4" />
              <span className="hidden sm:inline text-xs">Proposal</span>
            </Button>
            <Button
              variant="ghost" size="sm"
              className="gap-1.5 text-muted-foreground hover:text-foreground"
              onClick={() => setLocation(`/console/engagement/${engagementId}/team`)}
              title="Manage team & roles"
            >
              <Users className="h-4 w-4" />
              <span className="hidden sm:inline text-xs">Team</span>
            </Button>
            {isActive && !isLoading && (
              <Button
                size="sm"
                className="gap-1.5 bg-green-600 hover:bg-green-700 text-white ml-1"
                onClick={() => setShowCompleteDialog(true)}
                title="Complete engagement"
              >
                <CheckCircle className="h-4 w-4" />
                <span className="hidden sm:inline text-xs">Complete</span>
              </Button>
            )}
          </div>
        </div>

        {activeGenerations.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3 py-2.5">
            <Loader2 className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0 animate-spin" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 leading-tight">AI Generating…</p>
              {activeGenerations.map(g => (
                <p key={g.key} className="text-[10px] text-amber-700 dark:text-amber-400 capitalize leading-tight mt-0.5">{g.label}</p>
              ))}
              <p className="text-[10px] text-amber-600/70 dark:text-amber-400/60 mt-0.5">Please wait — do not switch phases</p>
            </div>
          </div>
        )}

        {!isLoading && engagement && (
          <PhaseNav
            engagementId={engagementId}
            currentPhase={(engagement as any).currentPhase}
            activePath={phaseKey}
          />
        )}

        {!isLoading && engagementData && (
          <EngagementHealthPanel
            engagementId={engagementId}
            engagement={{
              status: engagementData.status,
              currentPhase: engagementData.currentPhase,
              updatedAt: engagementData.updatedAt,
              clientCanAdvancePhase: engagementData.clientCanAdvancePhase,
              title: engagementData.title,
            }}
          />
        )}

        <div>
          <h1 className="text-xl font-bold mb-4">{phaseName}</h1>
          {children}
        </div>
      </div>

      <GlobalChat engagementId={engagementId} />

      {/* Completion confirmation dialog */}
      <Dialog open={showCompleteDialog} onOpenChange={setShowCompleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Complete this engagement?</DialogTitle>
            <DialogDescription>
              Actimise will generate an AI completion summary and send a notification email to all client users. The engagement will be marked complete and no further phase advancement will be possible.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowCompleteDialog(false)} disabled={completing}>
              Cancel
            </Button>
            <Button className="bg-green-600 hover:bg-green-700 text-white gap-2" onClick={handleComplete} disabled={completing}>
              {completing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
              {completing ? "Completing…" : "Yes, complete engagement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConsoleLayout>
    </GenerationContext.Provider>
  );
}
