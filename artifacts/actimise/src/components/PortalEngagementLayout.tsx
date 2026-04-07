import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  LogOut, ChevronLeft, CheckCircle2, Circle, Lock, Bot,
  ChevronRight, Shield, AlertTriangle, X
} from "lucide-react";
import { cn } from "@/lib/utils";
import { GlobalChat } from "@/components/GlobalChat";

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

interface PortalEngagementLayoutProps {
  engagementId: number;
  phaseKey: string;
  children: React.ReactNode;
}

interface Engagement {
  id: number;
  title: string;
  currentPhase: number;
  status: string;
  organisationName: string | null;
}

export function PortalEngagementLayout({ engagementId, phaseKey, children }: PortalEngagementLayoutProps) {
  const [, setLocation] = useLocation();
  const { user, token, logout } = useAuth();
  const [engagement, setEngagement] = useState<Engagement | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [showAdvanceConfirm, setShowAdvanceConfirm] = useState(false);

  const loadEngagement = () => {
    if (!token) return;
    apiFetch<Engagement>(`/engagements/${engagementId}`, token).then(setEngagement).catch(() => {});
  };

  useEffect(() => { loadEngagement(); }, [engagementId, token]);

  const handleLogout = () => { logout(); setLocation("/portal/login"); };

  const currentPhase = engagement?.currentPhase ?? 1;
  const activePhaseIdx = PHASES.findIndex(p => p.key === phaseKey);
  const activePhaseNum = activePhaseIdx + 1;
  const progressPct = Math.round(((currentPhase - 1) / 7) * 100);

  // Client can advance if they're viewing the current active phase and it's not the last
  const isCurrentPhase = activePhaseNum === currentPhase;
  const canAdvance = isCurrentPhase && currentPhase < 8;
  const currentPhaseData = PHASES.find(p => p.num === currentPhase);
  const nextPhaseData = PHASES.find(p => p.num === currentPhase + 1);

  const advancePhase = async () => {
    setAdvancing(true);
    setShowAdvanceConfirm(false);
    try {
      const updated = await apiFetch<Engagement>(`/engagements/${engagementId}/client-advance-phase`, token, { method: "POST" });
      setEngagement(updated);
      if (nextPhaseData) {
        setLocation(`/portal/engagement/${engagementId}/${nextPhaseData.key}`);
      }
    } catch (err: any) {
      // silent
    } finally {
      setAdvancing(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top header */}
      <header className="border-b bg-card sticky top-0 z-40">
        <div className="flex items-center h-14 px-4 gap-3">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/portal")} className="shrink-0">
            <ChevronLeft className="h-4 w-4 mr-1" />
            <span className="hidden sm:inline">Engagements</span>
          </Button>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="h-6 w-6 rounded bg-primary flex items-center justify-center shrink-0">
              <span className="text-primary-foreground font-bold text-xs">A</span>
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-sm truncate">{engagement?.title ?? "Loading..."}</p>
              {engagement?.organisationName && (
                <p className="text-xs text-muted-foreground truncate hidden sm:block">{engagement.organisationName}</p>
              )}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 text-sm text-muted-foreground">
              <Progress value={progressPct} className="h-1.5 w-24" />
              <span className="text-xs">{progressPct}%</span>
            </div>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Phase sidebar */}
        <aside className="hidden lg:flex w-56 flex-col border-r bg-muted/20 shrink-0 sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto">
          <div className="p-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Programme Phases</p>
            <nav className="space-y-1">
              {PHASES.map((phase) => {
                const isComplete = phase.num < currentPhase;
                const isCurrent = phase.num === currentPhase;
                const isLocked = phase.num > currentPhase;
                const isActive = phase.key === phaseKey;

                return (
                  <button
                    key={phase.key}
                    onClick={() => {
                      if (!isLocked) setLocation(`/portal/engagement/${engagementId}/${phase.key}`);
                    }}
                    disabled={isLocked}
                    className={cn(
                      "w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors text-sm",
                      isActive ? "bg-primary text-primary-foreground" :
                      isLocked ? "opacity-40 cursor-not-allowed" :
                      "hover:bg-muted cursor-pointer text-foreground"
                    )}
                  >
                    <div className="shrink-0 mt-0.5">
                      {isComplete ? (
                        <CheckCircle2 className={cn("h-4 w-4", isActive ? "text-primary-foreground" : "text-green-500")} />
                      ) : isLocked ? (
                        <Lock className="h-4 w-4" />
                      ) : (
                        <Circle className={cn("h-4 w-4", isActive ? "text-primary-foreground" : isCurrent ? "text-primary" : "")} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className={cn("font-medium leading-tight", isActive ? "text-primary-foreground" : "")}>
                        {phase.num}. {phase.label}
                      </p>
                      <p className={cn("text-xs leading-tight mt-0.5", isActive ? "text-primary-foreground/70" : "text-muted-foreground")}>
                        {phase.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </nav>

            {/* AI Assistant button */}
            <div className="mt-4 pt-4 border-t">
              <button
                onClick={() => setLocation(`/portal/engagement/${engagementId}/assist`)}
                className={cn(
                  "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors text-sm",
                  phaseKey === "assist"
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-muted cursor-pointer text-foreground"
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
            </div>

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
        <main className="flex-1 min-w-0 p-4 md:p-6 max-w-4xl">
          {children}

          {/* ── Phase advancement footer ── */}
          {canAdvance && nextPhaseData && (
            <div className="mt-8 rounded-xl border-2 border-dashed border-primary/20 bg-primary/5 p-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                    <ChevronRight className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm mb-0.5">Ready to move to Phase {currentPhase + 1}: {nextPhaseData.label}?</p>
                    <p className="text-xs text-muted-foreground leading-relaxed max-w-md">
                      When you feel this phase is complete, you can advance at any time. The AI Guide and assistant remain available throughout.
                    </p>
                  </div>
                </div>
                <Button
                  onClick={() => setShowAdvanceConfirm(true)}
                  disabled={advancing}
                  className="shrink-0 gap-2"
                >
                  {advancing ? "Advancing…" : `Move to ${nextPhaseData.label}`}
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ── Advance confirmation overlay ── */}
      {showAdvanceConfirm && nextPhaseData && currentPhaseData && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-amber-50 border-b border-amber-100 px-6 py-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                <p className="font-semibold text-amber-900">Before you continue</p>
              </div>
              <button onClick={() => setShowAdvanceConfirm(false)} className="text-amber-600 hover:text-amber-900">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <p className="text-sm leading-relaxed text-slate-700">
                You're about to move from <strong>Phase {currentPhaseData.num}: {currentPhaseData.label}</strong> to <strong>Phase {nextPhaseData.num}: {nextPhaseData.label}</strong>.
              </p>
              {currentPhaseData.nextHint && (
                <div className="p-3.5 bg-amber-50 border border-amber-100 rounded-lg">
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-700 mb-1.5">Please check before proceeding</p>
                  <p className="text-sm text-amber-800 leading-relaxed">{currentPhaseData.nextHint}</p>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                If any information is incomplete or not yet reviewed, the outputs in the next phase may be less accurate. You can always return to previous phases to review content.
              </p>
              <div className="flex gap-3 pt-1">
                <Button variant="outline" onClick={() => setShowAdvanceConfirm(false)} className="flex-1">
                  Go back and review
                </Button>
                <Button onClick={advancePhase} disabled={advancing} className="flex-1">
                  {advancing ? "Advancing…" : `Yes, move to ${nextPhaseData.label}`}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <GlobalChat engagementId={engagementId} />
    </div>
  );
}
