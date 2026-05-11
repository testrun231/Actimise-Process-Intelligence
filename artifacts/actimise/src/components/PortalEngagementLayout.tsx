import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { LegalFooter } from "@/components/LegalFooter";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  LogOut, ChevronLeft, CheckCircle2, Circle, Lock, Bot,
  ChevronRight, Shield, AlertTriangle, X, History,
  Users, Clock, UserCircle2, ArrowRightLeft, FileText, Flag, Loader2,
  UserPlus, Mail, Copy, Check, MailCheck, MailX, Sun, Moon, Zap, Star,
  Eye, Settings, ArrowRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/Logo";
import { GlobalChat } from "@/components/GlobalChat";
import { Glossary, GlossarySidebarTrigger } from "@/components/Glossary";
import { useToast } from "@/hooks/use-toast";
import { useDarkMode } from "@/hooks/use-dark-mode";
import { DisclaimerModal, DISCLAIMER_VERSION } from "@/components/DisclaimerModal";
import { useGeneration } from "@/context/generation";

const PHASES = [
  { key: "discovery",  label: "Discovery",  num: 1, desc: "Understand your process",  nextHint: "Make sure you've completed the discovery questionnaire and the AI has generated your problem statement." },
  { key: "capture",    label: "Capture",    num: 2, desc: "Map your current state",    nextHint: "Ensure you've mapped all the key steps in your process swimlane and reviewed the walkthrough summary." },
  { key: "analysis",   label: "Diagnose",   num: 3, desc: "Identify problems",          nextHint: "Review the full diagnosis output and confirm the pain points reflect your real experience." },
  { key: "design",     label: "Design",     num: 4, desc: "Shape the future state",    nextHint: "Confirm the TO-BE process map accurately reflects the future state you want to achieve." },
  { key: "plan",       label: "Plan",       num: 5, desc: "Build your roadmap",         nextHint: "Review all roadmap tasks and milestones. Ensure owners and timelines are correct before moving to Enable." },
  { key: "enable",     label: "Enable",     num: 6, desc: "Prepare for change",        nextHint: "Review all SOPs, governance cards and training materials before moving to implementation." },
  { key: "implement",  label: "Implement",  num: 7, desc: "Execute the changes",       nextHint: "Update task statuses regularly. Move forward only when your Quick Wins phase is underway." },
  { key: "measure",    label: "Measure",    num: 8, desc: "Track the benefits",         nextHint: "" },
];

const ACTION_LABELS: Record<string, string> = {
  phase_advanced:          "Phase advanced",
  phase_released:          "Phase made available",
  phase_review_requested:  "Review requested",
  engagement_completed:    "Programme complete",
  task_updated:            "Task status updated",
  issue_raised:            "Issue raised",
  issue_resolved:          "Issue resolved",
  report_ready:            "Report ready",
  sop_generated:           "SOPs generated",
  artefact_released:       "Content released to your portal",
  content_generated:       "Content generated",
  session_started:         "Session started",
  data_exported:           "Data export downloaded",
};

const ACTION_CATEGORY: Record<string, "milestone" | "content" | "review" | "default"> = {
  phase_advanced:         "milestone",
  phase_released:         "milestone",
  engagement_completed:   "milestone",
  report_ready:           "content",
  sop_generated:          "content",
  artefact_released:      "content",
  phase_review_requested: "review",
  issue_resolved:         "review",
};

function initials(name: string) {
  return name.split(" ").map(p => p[0]).join("").toUpperCase().slice(0, 2);
}

function timeAgo(ts: string) {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  const hrs = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  if (hrs < 24) return `${hrs}h ago`;
  return `${days}d ago`;
}

interface PortalEngagementLayoutProps {
  engagementId: number;
  phaseKey: string;
  children: React.ReactNode;
}

interface Engagement {
  id: number;
  title: string;
  currentPhase: number;
  clientVisiblePhase: number;
  status: string;
  organisationName: string | null;
  clientCanAdvancePhase: boolean;
  deliveryMode: string | null;
  phaseReviewRequestedAt: string | null;
  isFreeTrialEngagement: boolean;
}

interface PresenceUser {
  id: number;
  userId: number;
  userName: string;
  currentPhase: string | null;
  lastSeen: string;
}

interface ActivityEvent {
  id: number;
  userId: number;
  userName: string;
  action: string;
  detail: string | null;
  createdAt: string;
}

export function PortalEngagementLayout({ engagementId, phaseKey, children }: PortalEngagementLayoutProps) {
  const [, setLocation] = useLocation();
  const { user, token, logout } = useAuth();
  const { toast } = useToast();
  const { isDark, toggle: toggleDark } = useDarkMode();
  const [engagement, setEngagement] = useState<Engagement | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [showAdvanceConfirm, setShowAdvanceConfirm] = useState(false);
  const [showSignOffInfo, setShowSignOffInfo] = useState(false);

  // Presence & activity state
  const [others, setOthers] = useState<PresenceUser[]>([]);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [showLockWarning, setShowLockWarning] = useState(false);
  const [lockDismissed, setLockDismissed] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  // Disclaimer gate state
  const [trialBookingUrl, setTrialBookingUrl] = useState<string | null>(null);
  const [showContactInfo, setShowContactInfo] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);
  const [disclaimerChecked, setDisclaimerChecked] = useState(false);
  const [showDisclaimerGate, setShowDisclaimerGate] = useState(false);
  const [disclaimerSigning, setDisclaimerSigning] = useState(false);

  // Raise issue state
  const [showIssueDialog, setShowIssueDialog] = useState(false);
  const [issueTitle, setIssueTitle] = useState("");
  const [issueDescription, setIssueDescription] = useState("");
  const [issuePriority, setIssuePriority] = useState("medium");
  const [submittingIssue, setSubmittingIssue] = useState(false);

  // Satisfaction feedback state
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState(0);
  const [feedbackHover, setFeedbackHover] = useState(0);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);

  // Phase review request state
  const [requestingReview, setRequestingReview] = useState(false);


  // Generation persistence — read from global GenerationProvider
  const { active: activeGenerations } = useGeneration();

  // Programme activity state (filtered events for portal)
  const [programmeActivity, setProgrammeActivity] = useState<ActivityEvent[]>([]);
  const [programmeActivityLoaded, setProgrammeActivityLoaded] = useState(false);

  // Invite collaborator state
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [invEmail, setInvEmail] = useState("");
  const [invName, setInvName] = useState("");
  const [invMessage, setInvMessage] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] = useState<{ url: string; emailSent: boolean } | null>(null);
  const [invCopied, setInvCopied] = useState(false);

  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const feedbackStorageKey = `actimise-feedback-${engagementId}`;

  useEffect(() => {
    if (!phaseKey || !engagementId) return;
    // Only show once per engagement — if already seen/submitted, never show again
    if (localStorage.getItem(feedbackStorageKey)) return;
    // Show after the client has spent 45 seconds on the Design phase (first meaningful view)
    if (phaseKey !== "design") return;
    feedbackTimerRef.current = setTimeout(() => {
      setShowFeedbackModal(true);
    }, 45000);
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, [phaseKey, engagementId]); // eslint-disable-line react-hooks/exhaustive-deps

  const submitFeedback = async (skip = false) => {
    if (skip) {
      localStorage.setItem(feedbackStorageKey, "skipped");
      setShowFeedbackModal(false);
      return;
    }
    if (feedbackRating === 0) return;
    setFeedbackSubmitting(true);
    try {
      const phaseNum = PHASES.findIndex(p => p.key === phaseKey) + 1;
      await apiFetch(`/engagements/${engagementId}/feedback`, token, {
        method: "POST",
        body: JSON.stringify({ phase: phaseNum, rating: feedbackRating, comment: feedbackComment.trim() || null }),
      });
      localStorage.setItem(feedbackStorageKey, "done");
      setShowFeedbackModal(false);
      setFeedbackRating(0);
      setFeedbackComment("");
      toast({ title: "Thank you for your feedback!" });
    } catch {
      toast({ title: "Couldn't save feedback — please try again.", variant: "destructive" });
    } finally {
      setFeedbackSubmitting(false);
    }
  };

  const loadEngagement = () => {
    apiFetch<Engagement>(`/engagements/${engagementId}`, token).then(setEngagement).catch(() => {});
  };

  // Fetch presence + activity
  const fetchPresence = useCallback(async () => {
    try {
      const data = await apiFetch<{ others: PresenceUser[]; activity: ActivityEvent[] }>(
        `/engagements/${engagementId}/presence`, token
      );
      setOthers(data.others ?? []);
      setActivity(data.activity ?? []);
      if ((data.others ?? []).length > 0 && !lockDismissed) {
        setShowLockWarning(true);
      }
    } catch { /* silent */ }
  }, [engagementId, token, lockDismissed]);

  // Send heartbeat
  const sendHeartbeat = useCallback(async () => {
    try {
      await apiFetch(`/engagements/${engagementId}/presence/heartbeat`, token, {
        method: "POST",
        body: JSON.stringify({ phase: phaseKey }),
      });
    } catch { /* silent */ }
  }, [engagementId, token, phaseKey]);

  // Clear presence on unmount / page leave
  const clearPresence = useCallback(async () => {
    try {
      await apiFetch(`/engagements/${engagementId}/presence`, token, { method: "DELETE" });
    } catch { /* silent */ }
  }, [engagementId, token]);

  useEffect(() => { loadEngagement(); }, [engagementId, token]);

  // Fetch trial booking URL from brand settings once we know it's a trial
  useEffect(() => {
    if (engagement?.isFreeTrialEngagement) {
      apiFetch<any>("/settings/brand", null)
        .then(brand => { if (brand?.trialBookingUrl) setTrialBookingUrl(brand.trialBookingUrl); })
        .catch(() => {});
    }
  }, [engagement?.isFreeTrialEngagement]);

  // Check if this user has signed the disclaimer for this engagement.
  // Fail-closed: if the check errors, show the gate — this ensures every user
  // (including invited collaborators) must sign before accessing any engagement content.
  useEffect(() => {
    if (!engagementId) return;
    apiFetch<{ signed: boolean }>(`/disclaimers/check/${engagementId}`, token)
      .then(result => {
        setDisclaimerChecked(true);
        if (!result.signed) {
          setShowDisclaimerGate(true);
        }
      })
      .catch(() => {
        // Show gate on error — do not grant access without a confirmed signature
        setDisclaimerChecked(true);
        setShowDisclaimerGate(true);
      });
  }, [engagementId, token]);

  useEffect(() => {
    // Immediate heartbeat + presence fetch
    sendHeartbeat();
    fetchPresence();
    // Repeat every 20 seconds
    heartbeatRef.current = setInterval(() => {
      sendHeartbeat();
      fetchPresence();
    }, 20_000);

    // Cleanup on unmount
    return () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      clearPresence();
    };
  }, [engagementId, token, phaseKey]);

  // Also clear presence on browser close/navigate away
  useEffect(() => {
    const handle = () => clearPresence();
    window.addEventListener("beforeunload", handle);
    return () => window.removeEventListener("beforeunload", handle);
  }, [clearPresence]);

  const handleLogout = () => { logout(); setLocation("/portal/login"); };


  const openProgrammeActivity = async () => {
    setShowHistory(true);
    if (!programmeActivityLoaded) {
      try {
        const data = await apiFetch<ActivityEvent[]>(`/engagements/${engagementId}/activity`, token);
        setProgrammeActivity(data ?? []);
        setProgrammeActivityLoaded(true);
      } catch { /* silent */ }
    }
  };

  const handleDisclaimerAccept = async (signerName: string) => {
    setDisclaimerSigning(true);
    try {
      await apiFetch("/disclaimers", token, {
        method: "POST",
        body: JSON.stringify({
          engagementId,
          signerName,
          disclaimerVersion: DISCLAIMER_VERSION,
        }),
      });
      setShowDisclaimerGate(false);
    } catch (err: any) {
      toast({ title: "Could not record signature", description: err.message, variant: "destructive" });
    } finally {
      setDisclaimerSigning(false);
    }
  };

  const handleSendCollaboratorInvite = async () => {
    if (!invEmail.trim()) return;
    setInviting(true);
    try {
      const result = await apiFetch<{ inviteUrl: string; emailSent: boolean }>(
        `/engagements/${engagementId}/invite-collaborator`, token, {
          method: "POST",
          body: JSON.stringify({ email: invEmail.trim().toLowerCase(), inviteeName: invName.trim() || undefined, message: invMessage.trim() || undefined }),
        }
      );
      setInviteResult({ url: result.inviteUrl, emailSent: result.emailSent });
      setInvEmail(""); setInvName(""); setInvMessage("");
    } catch (err: any) {
      toast({ title: "Failed to send invite", description: err.message, variant: "destructive" });
    } finally { setInviting(false); }
  };

  const handleSubmitIssue = async () => {
    if (!issueTitle.trim() || !issueDescription.trim()) return;
    setSubmittingIssue(true);
    try {
      await apiFetch(`/engagements/${engagementId}/issues`, token, {
        method: "POST",
        body: JSON.stringify({ title: issueTitle.trim(), description: issueDescription.trim(), priority: issuePriority }),
      });
      toast({ title: "Issue raised", description: "Your issue has been submitted and our team will be in touch." });
      setShowIssueDialog(false);
      setIssueTitle(""); setIssueDescription(""); setIssuePriority("medium");
    } catch (err: any) {
      toast({ title: "Failed to raise issue", description: err.message, variant: "destructive" });
    } finally {
      setSubmittingIssue(false);
    }
  };

  const consultantPhase = engagement?.currentPhase ?? 1;
  const isConsultantRole = ["actimise_admin", "actimise_consultant"].includes(user?.role ?? "");
  const isPreviewMode = isConsultantRole && new URLSearchParams(window.location.search).get("preview") === "1";
  const isClientRole = isPreviewMode || ["client_owner", "client_viewer", "client"].includes(user?.role ?? "");
  const isFreeTrialEngagement = engagement?.isFreeTrialEngagement ?? false;
  const isReviewedMode = engagement?.deliveryMode === "reviewed" || engagement?.deliveryMode == null;
  // In reviewed mode, clients see up to clientVisiblePhase; otherwise up to consultantPhase
  const clientVisiblePhase = engagement?.clientVisiblePhase ?? 1;
  const currentPhase = isClientRole ? clientVisiblePhase : consultantPhase;
  const activePhaseIdx = PHASES.findIndex(p => p.key === phaseKey);
  const activePhaseNum = activePhaseIdx + 1;

  // Free trial clients may see only phases that have been explicitly released.
  useEffect(() => {
    if (isFreeTrialEngagement && isClientRole && activePhaseNum > clientVisiblePhase) {
      setLocation(`/portal/engagement/${engagementId}/discovery`);
    }
  }, [isFreeTrialEngagement, isClientRole, activePhaseNum, clientVisiblePhase, engagementId]);
  const progressPct = Math.round(((currentPhase - 1) / 7) * 100);

  const isCurrentPhase = activePhaseNum === currentPhase;
  const clientSignOffRequired = isClientRole && (isReviewedMode || engagement?.clientCanAdvancePhase === false);
  const canAdvance = isCurrentPhase && currentPhase < 8;
  const currentPhaseData = PHASES.find(p => p.num === currentPhase);
  const nextPhaseData = PHASES.find(p => p.num === currentPhase + 1);

  const handleRequestReview = async () => {
    setRequestingReview(true);
    try {
      const updated = await apiFetch<Engagement>(`/engagements/${engagementId}/request-phase-review`, token, { method: "POST" });
      setEngagement(updated);
      toast({ title: "Review requested", description: "Your consultant has been notified and will review your progress." });
    } catch {
      toast({ title: "Could not send review request", description: "Please try again.", variant: "destructive" });
    } finally {
      setRequestingReview(false);
    }
  };

  const advancePhase = async () => {
    setAdvancing(true);
    setShowAdvanceConfirm(false);
    try {
      const updated = await apiFetch<Engagement>(`/engagements/${engagementId}/client-advance-phase`, token, { method: "POST" });
      setEngagement(updated);
      await fetchPresence(); // refresh activity after advancing
      if (nextPhaseData) {
        setLocation(`/portal/engagement/${engagementId}/${nextPhaseData.key}`);
      }
    } catch { /* silent */ } finally { setAdvancing(false); }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Disclaimer gate — shown to every user (including invited collaborators) before they can access this engagement */}
      <DisclaimerModal
        open={showDisclaimerGate}
        onAccept={handleDisclaimerAccept}
        onCancel={() => {
          if (window.history.length > 1) {
            window.history.back();
          } else {
            setLocation(isConsultantRole ? "/console/engagements" : "/portal");
          }
        }}
        loading={disclaimerSigning}
      />

      {isPreviewMode && (
        <div className="bg-amber-500 text-white text-center py-2 px-4 text-sm font-medium flex items-center justify-center gap-2 sticky top-0 z-50">
          <Eye className="h-4 w-4 shrink-0" />
          <span>Consultant preview — you are viewing this page exactly as your client would see it</span>
          <button
            onClick={() => window.close()}
            className="ml-3 underline text-white/90 hover:text-white text-xs"
          >
            Close preview
          </button>
        </div>
      )}

      {/* Top header */}
      <header className="border-b bg-card sticky top-0 z-40">
        <div className="flex items-center h-14 px-4 gap-3">
          <Button variant="ghost" size="sm" onClick={() => setLocation(isConsultantRole ? "/console/engagements" : "/portal")} className="shrink-0">
            <ChevronLeft className="h-4 w-4 mr-1" />
            <span className="hidden sm:inline">Engagements</span>
          </Button>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Logo className="h-5 w-auto object-contain shrink-0 hidden sm:block" />
            <img
              src={`${import.meta.env.BASE_URL}favicon.png`}
              alt="A"
              className="h-6 w-6 object-contain rounded shrink-0 sm:hidden"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold text-sm truncate">{engagement?.title ?? "Loading…"}</p>
                {isFreeTrialEngagement && (
                  <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                    FREE TRIAL
                  </span>
                )}
              </div>
              {engagement?.organisationName && (
                <p className="text-xs text-muted-foreground truncate hidden sm:block">{engagement.organisationName}</p>
              )}
            </div>
          </div>

          {/* Presence indicators */}
          {others.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5">
              {others.slice(0, 3).map((u) => (
                <div
                  key={u.userId}
                  title={`${u.userName} is viewing this engagement`}
                  className="w-7 h-7 rounded-full bg-amber-100 border-2 border-amber-400 flex items-center justify-center text-[10px] font-bold text-amber-800 dark:text-amber-300 cursor-default"
                >
                  {initials(u.userName)}
                </div>
              ))}
              {others.length > 3 && (
                <span className="text-xs text-amber-700 dark:text-amber-400 font-medium">+{others.length - 3}</span>
              )}
            </div>
          )}

          <div className="ml-auto flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-2 text-sm text-muted-foreground">
              <Progress value={progressPct} className="h-1.5 w-24" />
              <span className="text-xs">{progressPct}%</span>
            </div>
            {/* Invite Collaborator button */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => { setShowInviteDialog(true); setInviteResult(null); }}
              className="gap-1.5 hidden sm:flex"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Invite
            </Button>
            <Button variant="ghost" size="sm" onClick={() => { setShowInviteDialog(true); setInviteResult(null); }} className="sm:hidden" title="Invite Collaborator">
              <UserPlus className="h-4 w-4" />
            </Button>
            {/* Raise Issue button */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowIssueDialog(true)}
              className="gap-1.5 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-500/40 hover:bg-amber-50 dark:bg-amber-500/10 hidden sm:flex"
            >
              <Flag className="h-3.5 w-3.5" />
              Raise Issue
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setShowIssueDialog(true)} className="sm:hidden" title="Raise Issue">
              <Flag className="h-4 w-4 text-amber-600" />
            </Button>
            {/* Programme Activity button */}
            <Button variant="ghost" size="sm" onClick={openProgrammeActivity} title="View programme activity">
              <History className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleDark}
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="text-muted-foreground hover:text-foreground"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button
              variant="ghost" size="sm"
              onClick={() => setLocation("/portal/settings")}
              title="Account settings"
              className="text-muted-foreground hover:text-foreground"
            >
              <Settings className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Concurrent user warning banner */}
      {showLockWarning && !lockDismissed && others.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-500/10 border-b border-amber-200 dark:border-amber-500/30 px-4 py-2.5 flex items-start gap-3">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-amber-900">
              {others.length === 1
                ? `${others[0].userName} is currently viewing this engagement`
                : `${others.map(o => o.userName).join(", ")} are currently viewing this engagement`}
            </p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
              To avoid conflicting changes, we recommend only one person works in an engagement at a time.
            </p>
          </div>
          <button
            onClick={() => { setShowLockWarning(false); setLockDismissed(true); }}
            className="shrink-0 text-amber-600 hover:text-amber-900 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex flex-1">
        {/* Phase sidebar */}
        <aside className="hidden lg:flex w-56 flex-col border-r bg-muted/20 shrink-0 sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto">
          <div className="p-4">
            {activeGenerations.length > 0 && (
              <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3 py-2.5 mb-3">
                <Loader2 className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0 animate-spin" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 leading-tight">AI Generating…</p>
                  {activeGenerations.map(g => (
                    <p key={g.key} className="text-[10px] text-amber-700 dark:text-amber-400 capitalize leading-tight mt-0.5">{g.label}</p>
                  ))}
                  <p className="text-[10px] text-amber-600/70 dark:text-amber-400/60 mt-1">Please wait before switching phase</p>
                </div>
              </div>
            )}
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Programme Phases</p>
            <nav className="space-y-1">
              {PHASES.map((phase) => {
                const isComplete = phase.num < currentPhase;
                const isCurrent = phase.num === currentPhase;
                const isLocked = phase.num > currentPhase;
                const isTrialLocked = isFreeTrialEngagement && isClientRole && phase.num > 1;
                const isActive = phase.key === phaseKey;
                const isDisabled = isLocked || isTrialLocked;

                // Check if any other user is on this phase
                const othersHere = others.filter(o => o.currentPhase === phase.key);

                return (
                  <button
                    key={phase.key}
                    onClick={() => { if (!isDisabled) setLocation(`/portal/engagement/${engagementId}/${phase.key}`); }}
                    disabled={isDisabled}
                    title={isTrialLocked ? "Upgrade to full engagement to access this phase" : undefined}
                    className={cn(
                      "w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors text-sm",
                      isActive ? "bg-primary text-primary-foreground" :
                      isDisabled ? "opacity-40 cursor-not-allowed" :
                      "hover:bg-muted cursor-pointer text-foreground"
                    )}
                  >
                    <div className="shrink-0 mt-0.5">
                      {isComplete && !isTrialLocked ? (
                        <CheckCircle2 className={cn("h-4 w-4", isActive ? "text-primary-foreground" : "text-green-500")} />
                      ) : isDisabled ? (
                        <Lock className="h-4 w-4" />
                      ) : (
                        <Circle className={cn("h-4 w-4", isActive ? "text-primary-foreground" : isCurrent ? "text-primary" : "")} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={cn("font-medium leading-tight", isActive ? "text-primary-foreground" : "")}>
                        {phase.num}. {phase.label}
                      </p>
                      <p className={cn("text-xs leading-tight mt-0.5", isActive ? "text-primary-foreground/70" : "text-muted-foreground")}>
                        {phase.desc}
                      </p>
                    </div>
                    {/* Presence dot for users on this phase */}
                    {othersHere.length > 0 && (
                      <div className="shrink-0 w-2 h-2 rounded-full bg-amber-400 mt-1.5" title={`${othersHere.map(o => o.userName).join(", ")} here`} />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Trial booking CTA — shown in sidebar for free trial users */}
            {isFreeTrialEngagement && isClientRole && (
              <div className="mt-4 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 leading-tight">Ready to unlock the full diagnostic?</p>
                  <p className="text-xs text-amber-700 dark:text-amber-400 mt-1 leading-relaxed">Root causes, business case, and a tailored improvement roadmap.</p>
                </div>
                {trialBookingUrl ? (
                  <a
                    href={trialBookingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors"
                  >
                    Book a consultation <ArrowRight className="h-3 w-3" />
                  </a>
                ) : showContactInfo ? (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-white dark:bg-amber-950/30 px-3 py-2.5 space-y-1.5">
                    <p className="text-xs text-amber-800 dark:text-amber-300 font-medium">Email us to book:</p>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-amber-900 dark:text-amber-200 font-mono truncate flex-1">info@actimise.co.uk</span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText("info@actimise.co.uk").then(() => {
                            setEmailCopied(true);
                            setTimeout(() => setEmailCopied(false), 2000);
                          });
                        }}
                        className="shrink-0 text-amber-600 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-200 transition-colors"
                        title="Copy email"
                      >
                        {emailCopied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    <button
                      onClick={() => setShowContactInfo(false)}
                      className="text-xs text-amber-500 dark:text-amber-500 hover:text-amber-700 underline underline-offset-2"
                    >
                      Close
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowContactInfo(true)}
                    className="flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors"
                  >
                    Get in touch <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}

            {/* AI Assistant button */}
            <div className="mt-4 pt-4 border-t space-y-1">
              <button
                onClick={() => setLocation(`/portal/engagement/${engagementId}/assist`)}
                className={cn(
                  "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors text-sm",
                  phaseKey === "assist" ? "bg-primary text-primary-foreground" : "hover:bg-muted cursor-pointer text-foreground"
                )}
              >
                <Bot className={cn("h-4 w-4 shrink-0", phaseKey === "assist" ? "text-primary-foreground" : "text-primary")} />
                <div>
                  <p className="font-medium leading-tight">AI Assistant</p>
                  <p className={cn("text-xs leading-tight mt-0.5", phaseKey === "assist" ? "text-primary-foreground/70" : "text-muted-foreground")}>
                    Implementation guidance
                  </p>
                </div>
              </button>

              {/* Glossary link */}
              <GlossarySidebarTrigger />

              {/* Automation Builder — admins and consultants only */}
              {isConsultantRole && (
                <button
                  onClick={() => setLocation(`/portal/engagement/${engagementId}/automate`)}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors text-sm",
                    phaseKey === "automate" ? "bg-primary text-primary-foreground" : "hover:bg-muted cursor-pointer text-foreground"
                  )}
                >
                  <Zap className={cn("h-4 w-4 shrink-0", phaseKey === "automate" ? "text-primary-foreground" : "text-violet-500")} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="font-medium leading-tight">Automation Builder</p>
                      <span className="text-[9px] px-1 py-0.5 rounded-sm bg-amber-200 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold shrink-0">BETA</span>
                    </div>
                    <p className={cn("text-xs leading-tight mt-0.5", phaseKey === "automate" ? "text-primary-foreground/70" : "text-muted-foreground")}>
                      Make, Zapier, n8n blueprints
                    </p>
                  </div>
                </button>
              )}

              {/* Final Report link — visible once Plan phase reached */}
              {currentPhase >= 5 && (
                <button
                  onClick={() => setLocation(`/portal/engagement/${engagementId}/report`)}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors text-sm",
                    phaseKey === "report" ? "bg-primary text-primary-foreground" : "hover:bg-muted cursor-pointer text-foreground"
                  )}
                >
                  <FileText className={cn("h-4 w-4 shrink-0", phaseKey === "report" ? "text-primary-foreground" : "text-emerald-600")} />
                  <div>
                    <p className="font-medium leading-tight">Final Report</p>
                    <p className={cn("text-xs leading-tight mt-0.5", phaseKey === "report" ? "text-primary-foreground/70" : "text-muted-foreground")}>
                      Download full programme report
                    </p>
                  </div>
                </button>
              )}
            </div>

            {/* Active users in sidebar */}
            {others.length > 0 && (
              <div className="mt-4 pt-4 border-t space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-600">Also viewing</p>
                {others.map(u => (
                  <div key={u.userId} className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-amber-100 border border-amber-300 dark:border-amber-500/40 flex items-center justify-center text-[9px] font-bold text-amber-800 dark:text-amber-300 shrink-0">
                      {initials(u.userName)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{u.userName}</p>
                      {u.currentPhase && (
                        <p className="text-[10px] text-muted-foreground capitalize">{u.currentPhase}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Security micro-badge */}
            <div className="mt-4 pt-4 border-t">
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <Shield className="h-3 w-3 text-emerald-500 shrink-0" />
                <span>TLS encrypted · Data not shared</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 min-w-0 p-4 md:p-6">
          {children}

          {/* Phase advancement footer */}
          {canAdvance && nextPhaseData && (
            <>
              {/* Review-requested confirmation banner */}
              {clientSignOffRequired && engagement?.phaseReviewRequestedAt && (
                <div className="mt-8 rounded-xl border-2 border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-5">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center shrink-0 mt-0.5">
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm text-emerald-900 dark:text-emerald-200 mb-0.5">
                        Review requested — your consultant is on it
                      </p>
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed max-w-md">
                        You've completed <strong>Phase {currentPhase}: {currentPhaseData?.label}</strong> — well done! Your Actimise consultant has been notified and will review your progress before unlocking <strong>Phase {currentPhase + 1}: {nextPhaseData.label}</strong>. No further action needed from you right now.
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowSignOffInfo(true)}
                      className="shrink-0 text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 hover:bg-emerald-100 dark:hover:bg-emerald-500/20"
                    >
                      Learn more
                    </Button>
                  </div>
                </div>
              )}

              {/* Phase advancement card */}
              {!engagement?.phaseReviewRequestedAt && (
                <div className={cn(
                  "mt-8 rounded-xl border-2 p-5",
                  clientSignOffRequired
                    ? "border-dashed border-muted-foreground/20 bg-muted/30"
                    : "border-dashed border-primary/20 bg-primary/5"
                )}>
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-start gap-3">
                      <div className={cn(
                        "w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                        clientSignOffRequired ? "bg-muted" : "bg-primary/10"
                      )}>
                        {clientSignOffRequired
                          ? <Lock className="h-4 w-4 text-muted-foreground" />
                          : <ChevronRight className="h-5 w-5 text-primary" />
                        }
                      </div>
                      <div>
                        <p className="font-semibold text-sm mb-0.5">
                          {clientSignOffRequired
                            ? `Ready for Phase ${currentPhase + 1}: ${nextPhaseData.label}?`
                            : `Ready to move to Phase ${currentPhase + 1}: ${nextPhaseData.label}?`
                          }
                        </p>
                        <p className="text-xs text-muted-foreground leading-relaxed max-w-md">
                          {clientSignOffRequired
                            ? "When you feel this phase is complete, let your consultant know — they'll review your work and unlock the next phase."
                            : "When you feel this phase is complete, you can advance at any time. The AI Guide and assistant remain available throughout."
                          }
                        </p>
                      </div>
                    </div>
                    {clientSignOffRequired ? (
                      <Button
                        onClick={handleRequestReview}
                        disabled={requestingReview}
                        className="shrink-0 gap-2"
                      >
                        {requestingReview ? (
                          <><Loader2 className="h-4 w-4 animate-spin" />Requesting…</>
                        ) : (
                          <><CheckCircle2 className="h-4 w-4" />Request Phase Review</>
                        )}
                      </Button>
                    ) : (
                      <Button onClick={() => setShowAdvanceConfirm(true)} disabled={advancing} className="shrink-0 gap-2">
                        {advancing ? "Advancing…" : `Move to ${nextPhaseData.label}`}
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Consultant sign-off required — friendly info dialog */}
      {showSignOffInfo && nextPhaseData && currentPhaseData && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border">
            <div className="px-6 pt-6 pb-2 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <Shield className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="font-semibold text-base">Almost there!</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Phase {currentPhaseData.num}: {currentPhaseData.label} → Phase {nextPhaseData.num}: {nextPhaseData.label}</p>
                </div>
              </div>
              <button onClick={() => setShowSignOffInfo(false)} className="text-muted-foreground hover:opacity-70 mt-1">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-3">
              <p className="text-sm leading-relaxed text-foreground">
                You've done the work for <strong>Phase {currentPhaseData.num}: {currentPhaseData.label}</strong> — well done! 🎉
              </p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Your Actimise consultant is keeping an eye on your progress and will review this phase before opening <strong>Phase {nextPhaseData.num}: {nextPhaseData.label}</strong>. This short check-in ensures everything is on track and you're set up for success.
              </p>
              <div className="rounded-lg bg-muted/50 border px-4 py-3">
                <p className="text-xs text-muted-foreground leading-relaxed">
                  <strong className="text-foreground">No action needed from you.</strong> You'll receive a notification as soon as the next phase is unlocked. In the meantime, feel free to revisit any earlier phase content.
                </p>
              </div>
            </div>
            <div className="px-6 pb-5">
              <Button className="w-full" onClick={() => setShowSignOffInfo(false)}>Got it, thanks</Button>
            </div>
          </div>
        </div>
      )}

      {/* Advance confirmation overlay */}
      {showAdvanceConfirm && nextPhaseData && currentPhaseData && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border">
            <div className="bg-amber-50 dark:bg-amber-500/10 border-b border-amber-500/20 px-6 py-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <p className="font-semibold text-amber-900 dark:text-amber-300">Before you continue</p>
              </div>
              <button onClick={() => setShowAdvanceConfirm(false)} className="text-amber-600 dark:text-amber-400 hover:opacity-70">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <p className="text-sm leading-relaxed text-foreground">
                You're about to move from <strong>Phase {currentPhaseData.num}: {currentPhaseData.label}</strong> to <strong>Phase {nextPhaseData.num}: {nextPhaseData.label}</strong>.
              </p>
              {currentPhaseData.nextHint && (
                <div className="p-3.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-500/20 rounded-lg">
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-700 dark:text-amber-400 mb-1.5">Please check before proceeding</p>
                  <p className="text-sm text-amber-800 dark:text-amber-300 leading-relaxed">{currentPhaseData.nextHint}</p>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                You can always return to previous phases to review content.
              </p>
              <div className="flex gap-3 pt-1">
                <Button variant="outline" onClick={() => setShowAdvanceConfirm(false)} className="flex-1">Go back and review</Button>
                <Button onClick={advancePhase} disabled={advancing} className="flex-1">
                  {advancing ? "Advancing…" : `Yes, move to ${nextPhaseData.label}`}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Activity History panel */}
      {showHistory && (
        <>
          <div className="fixed inset-0 z-40 bg-black/20 backdrop-blur-sm" onClick={() => setShowHistory(false)} />
          <aside className="fixed right-0 top-0 h-full z-50 w-[400px] max-w-[calc(100vw-2rem)] bg-card border-l shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
            <div className="flex items-center justify-between px-5 py-4 border-b bg-slate-900 text-white shrink-0">
              <div className="flex items-center gap-2.5">
                <History className="h-4 w-4 text-white/70" />
                <div>
                  <p className="font-semibold text-sm">Programme Activity</p>
                  <p className="text-[11px] text-white/50">Key events in this engagement</p>
                </div>
              </div>
              <button onClick={() => setShowHistory(false)} className="w-7 h-7 rounded-full bg-white dark:bg-card/10 hover:bg-white dark:bg-card/20 flex items-center justify-center transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {programmeActivity.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                  <History className="h-8 w-8 mb-3 opacity-30" />
                  <p className="text-sm">No activity recorded yet</p>
                  <p className="text-xs mt-1 opacity-70">Activity is logged as the team progresses.</p>
                </div>
              ) : (
                <div className="p-4 space-y-3">
                  {programmeActivity.map((evt, i) => {
                    const isFirst = i === 0;
                    const isPhaseChange = evt.action === "phase_advanced" || evt.action === "engagement_completed";
                    return (
                      <div key={evt.id} className={cn(
                        "relative pl-8",
                        i < programmeActivity.length - 1 && "pb-3"
                      )}>
                        {/* Timeline line */}
                        {i < programmeActivity.length - 1 && (
                          <div className="absolute left-[11px] top-6 bottom-0 w-px bg-border" />
                        )}
                        {/* Dot */}
                        {(() => {
                          const cat = ACTION_CATEGORY[evt.action] ?? "default";
                          const dotCls = cat === "milestone" ? "border-primary text-primary" : cat === "content" ? "border-purple-500 text-purple-500" : cat === "review" ? "border-amber-500 text-amber-500" : isFirst ? "border-emerald-500 text-emerald-500" : "border-muted-foreground/40 text-muted-foreground";
                          return (
                            <div className={cn("absolute left-0 top-1 w-5 h-5 rounded-full flex items-center justify-center border-2 bg-card shrink-0", dotCls)}>
                              {cat === "milestone" ? <ArrowRightLeft className="h-2.5 w-2.5" /> : cat === "content" ? <FileText className="h-2.5 w-2.5" /> : <Clock className="h-2.5 w-2.5" />}
                            </div>
                          );
                        })()}
                        {/* Content */}
                        {(() => {
                          const cat = ACTION_CATEGORY[evt.action] ?? "default";
                          const cardCls = cat === "milestone" ? "bg-primary/5 border-primary/20" : cat === "content" ? "bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/20" : "bg-card";
                          const labelCls = cat === "milestone" ? "text-primary" : cat === "content" ? "text-purple-700 dark:text-purple-400" : cat === "review" ? "text-amber-700 dark:text-amber-400" : "text-foreground";
                          const absDate = new Date(evt.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
                          return (
                            <div className={cn("p-3 rounded-lg border text-sm", cardCls)}>
                              <div className="flex items-start justify-between gap-2 mb-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center text-[9px] font-bold text-muted-foreground shrink-0">
                                    {initials(evt.userName)}
                                  </div>
                                  <span className="font-medium text-xs truncate">{evt.userName}</span>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className="text-[10px] text-muted-foreground whitespace-nowrap">{timeAgo(evt.createdAt)}</p>
                                  <p className="text-[9px] text-muted-foreground/60 whitespace-nowrap">{absDate}</p>
                                </div>
                              </div>
                              <p className={cn("text-xs font-semibold mb-0.5", labelCls)}>
                                {ACTION_LABELS[evt.action] ?? evt.action}
                              </p>
                              {evt.detail && (
                                <p className="text-xs text-muted-foreground leading-relaxed">{evt.detail}</p>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t bg-muted/40 shrink-0">
              <p className="text-[10px] text-muted-foreground text-center">
                Showing the last {programmeActivity.length} programme events · Data encrypted at rest
              </p>
            </div>
          </aside>
        </>
      )}

      <GlobalChat engagementId={engagementId} />
      <Glossary />

      {/* ── Invite Collaborator Dialog ───────────────────────────────────────── */}
      <Dialog open={showInviteDialog} onOpenChange={open => { if (!open) { setShowInviteDialog(false); setInviteResult(null); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary" />Invite a Collaborator
            </DialogTitle>
            <DialogDescription>
              Invite someone to join this engagement. They'll receive a link to set up their account.
            </DialogDescription>
          </DialogHeader>
          {inviteResult ? (
            <div className="space-y-4">
              <div className={cn("flex items-start gap-3 p-3 rounded-lg border text-sm", inviteResult.emailSent ? "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-800 dark:text-green-300" : "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300")}>
                {inviteResult.emailSent
                  ? <><MailCheck className="h-5 w-5 shrink-0 mt-0.5" /><div><p className="font-semibold">Invitation sent</p><p className="text-xs mt-0.5">The invitation email has been delivered.</p></div></>
                  : <><MailX className="h-5 w-5 shrink-0 mt-0.5" /><div><p className="font-semibold">Share this link manually</p><p className="text-xs mt-0.5">Copy the link below and send it to your collaborator.</p></div></>}
              </div>
              <div>
                <Label className="text-xs">Invite link</Label>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex-1 font-mono text-xs bg-muted px-3 py-2 rounded border truncate">{window.location.origin + inviteResult.url}</div>
                  <button
                    type="button"
                    onClick={() => { navigator.clipboard.writeText(window.location.origin + inviteResult.url); setInvCopied(true); setTimeout(() => setInvCopied(false), 2000); }}
                    className="p-2 rounded border hover:bg-muted shrink-0"
                  >
                    {invCopied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4 text-muted-foreground" />}
                  </button>
                </div>
              </div>
              <DialogFooter>
                <Button onClick={() => { setShowInviteDialog(false); setInviteResult(null); }}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                <div>
                  <Label className="text-xs">Email address *</Label>
                  <div className="relative mt-1">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input value={invEmail} onChange={e => setInvEmail(e.target.value)} placeholder="colleague@company.com" className="pl-9" type="email" autoFocus />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Their name (optional)</Label>
                  <Input value={invName} onChange={e => setInvName(e.target.value)} placeholder="Jane Smith" className="mt-1" />
                </div>
                <div>
                  <Label className="text-xs">Personal message (optional)</Label>
                  <Textarea value={invMessage} onChange={e => setInvMessage(e.target.value)} placeholder="Add a note to include in their invitation email…" className="mt-1 resize-none h-16 text-sm" />
                </div>
                <div className="bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-lg p-3 text-xs text-blue-700 dark:text-blue-400">
                  <p>They'll receive an invitation to set up their own account and access this engagement.</p>
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setShowInviteDialog(false)}>Cancel</Button>
                <Button type="button" onClick={handleSendCollaboratorInvite} disabled={inviting || !invEmail.trim()} className="gap-2">
                  {inviting ? <><Loader2 className="h-4 w-4 animate-spin" />Sending…</> : <><UserPlus className="h-4 w-4" />Send Invite</>}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Raise Issue Dialog ──────────────────────────────────────────────── */}
      <Dialog open={showIssueDialog} onOpenChange={open => { if (!open) setShowIssueDialog(false); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Flag className="h-5 w-5 text-amber-600" />Raise an Issue
            </DialogTitle>
            <DialogDescription>
              Flag a concern, blocker, or question about this engagement. Our consulting team will respond promptly.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="text-sm font-medium">Issue Title *</Label>
              <Input
                value={issueTitle}
                onChange={e => setIssueTitle(e.target.value)}
                placeholder="Brief description of the issue..."
                className="mt-1.5"
                autoFocus
              />
            </div>
            <div>
              <Label className="text-sm font-medium">Description *</Label>
              <Textarea
                value={issueDescription}
                onChange={e => setIssueDescription(e.target.value)}
                placeholder="Please describe the issue in detail — what happened, when it occurred, and how it's affecting you..."
                rows={4}
                className="mt-1.5 resize-none text-sm"
              />
            </div>
            <div>
              <Label className="text-sm font-medium">Priority</Label>
              <Select value={issuePriority} onValueChange={setIssuePriority}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low — Minor concern or question</SelectItem>
                  <SelectItem value="medium">Medium — Needs attention soon</SelectItem>
                  <SelectItem value="high">High — Blocking progress</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg p-3 text-xs text-amber-800 dark:text-amber-300">
              <strong>Note:</strong> Your issue will be reviewed by your Actimise consulting team and we will contact you to resolve it as quickly as possible.
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowIssueDialog(false)}>Cancel</Button>
            <Button
              onClick={handleSubmitIssue}
              disabled={submittingIssue || !issueTitle.trim() || !issueDescription.trim()}
              className="gap-2 bg-amber-600 hover:bg-amber-700 text-white"
            >
              {submittingIssue ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flag className="h-4 w-4" />}
              {submittingIssue ? "Submitting..." : "Submit Issue"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Satisfaction pulse feedback modal */}
      <Dialog open={showFeedbackModal} onOpenChange={open => { if (!open) submitFeedback(true); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>How is your programme going?</DialogTitle>
            <DialogDescription>
              Your feedback helps us improve. This only takes 10 seconds.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <p className="text-sm font-medium mb-2">How satisfied are you with this phase?</p>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map(star => (
                  <button
                    key={star}
                    onMouseEnter={() => setFeedbackHover(star)}
                    onMouseLeave={() => setFeedbackHover(0)}
                    onClick={() => setFeedbackRating(star)}
                    className="p-1 transition-transform hover:scale-110"
                  >
                    <Star
                      className={cn(
                        "h-8 w-8 transition-colors",
                        (feedbackHover || feedbackRating) >= star
                          ? "text-amber-400 fill-amber-400"
                          : "text-muted-foreground"
                      )}
                    />
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {feedbackRating === 0 ? "Click to rate" :
                 feedbackRating === 1 ? "Very dissatisfied" :
                 feedbackRating === 2 ? "Dissatisfied" :
                 feedbackRating === 3 ? "Neutral" :
                 feedbackRating === 4 ? "Satisfied" : "Very satisfied"}
              </p>
            </div>
            <div>
              <Label className="text-sm font-medium">Any comments? (optional)</Label>
              <Textarea
                value={feedbackComment}
                onChange={e => setFeedbackComment(e.target.value)}
                placeholder="What's going well? What could be better?"
                rows={3}
                className="mt-1.5 text-sm resize-none"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" size="sm" onClick={() => submitFeedback(true)} disabled={feedbackSubmitting}>
              Skip
            </Button>
            <Button
              onClick={() => submitFeedback(false)}
              disabled={feedbackRating === 0 || feedbackSubmitting}
              className="gap-2"
            >
              {feedbackSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit Feedback
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LegalFooter />
    </div>
  );
}
