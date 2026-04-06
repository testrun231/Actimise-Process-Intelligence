import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { LogOut, ChevronLeft, CheckCircle2, Circle, Lock, Bot } from "lucide-react";
import { cn } from "@/lib/utils";
import { GlobalChat } from "@/components/GlobalChat";

const PHASES = [
  { key: "discovery",  label: "Discovery",  num: 1, desc: "Understand your process" },
  { key: "capture",    label: "Capture",    num: 2, desc: "Map your current state" },
  { key: "analysis",   label: "Diagnose",   num: 3, desc: "Identify problems" },
  { key: "design",     label: "Design",     num: 4, desc: "Shape the future state" },
  { key: "plan",       label: "Plan",       num: 5, desc: "Build your roadmap" },
  { key: "enable",     label: "Enable",     num: 6, desc: "Prepare for change" },
  { key: "implement",  label: "Implement",  num: 7, desc: "Execute the changes" },
  { key: "measure",    label: "Measure",    num: 8, desc: "Track the benefits" },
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
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!token) return;
    apiFetch<Engagement>(`/engagements/${engagementId}`, token).then(setEngagement).catch(() => {});
  }, [engagementId, token]);

  const handleLogout = () => { logout(); setLocation("/portal/login"); };

  const currentPhase = engagement?.currentPhase ?? 1;
  const activePhaseIdx = PHASES.findIndex(p => p.key === phaseKey);
  const progressPct = Math.round(((currentPhase - 1) / 7) * 100);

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
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 min-w-0 p-4 md:p-6 max-w-4xl">
          {children}
        </main>
      </div>

      <GlobalChat engagementId={engagementId} />
    </div>
  );
}
