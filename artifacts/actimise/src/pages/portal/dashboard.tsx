import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { LogOut, Briefcase, ArrowRight, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

const PHASE_KEYS = ["", "discovery", "capture", "analysis", "design", "plan", "enable", "implement", "measure"];
const PHASE_NAMES = ["", "Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];

const STATUS_COLORS: Record<string, string> = {
  active: "bg-green-100 text-green-800",
  complete: "bg-blue-100 text-blue-800",
  paused: "bg-amber-100 text-amber-800",
};

interface Engagement {
  id: number;
  title: string;
  description: string | null;
  status: string;
  currentPhase: number;
  organisationName: string | null;
  leadConsultantName: string | null;
}

export default function PortalDashboard() {
  const [, setLocation] = useLocation();
  const { user, token, logout } = useAuth();
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    apiFetch<Engagement[]>("/engagements", token)
      .then(setEngagements)
      .catch(() => setEngagements([]))
      .finally(() => setLoading(false));
  }, [token]);

  const handleLogout = () => {
    logout();
    setLocation("/portal/login");
  };

  const openEngagement = (eng: Engagement) => {
    const phaseKey = PHASE_KEYS[eng.currentPhase] ?? "discovery";
    setLocation(`/portal/engagement/${eng.id}/${phaseKey}`);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-40">
        <div className="flex items-center h-14 px-4 gap-4 max-w-5xl mx-auto">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded bg-primary flex items-center justify-center">
              <span className="text-primary-foreground font-bold text-sm">A</span>
            </div>
            <span className="font-semibold tracking-tight">Actimise</span>
            <span className="text-muted-foreground text-sm hidden sm:block">Client Portal</span>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium">{user?.name}</p>
              <p className="text-xs text-muted-foreground">{user?.email}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 md:p-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold">Your Engagements</h1>
          <p className="text-muted-foreground">Track and contribute to your process improvement programme</p>
        </div>

        {loading ? (
          <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-44 w-full" />)}</div>
        ) : engagements.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <Briefcase className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p className="font-medium">No engagements yet</p>
            <p className="text-sm">Your Actimise consultant will add you to an engagement</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {engagements.map((eng) => {
              const progressPct = Math.round(((eng.currentPhase - 1) / 7) * 100);
              const currentPhaseName = PHASE_NAMES[eng.currentPhase] ?? "Discovery";

              return (
                <Card
                  key={eng.id}
                  className="hover:shadow-md transition-all cursor-pointer border-2 hover:border-primary/30"
                  onClick={() => openEngagement(eng)}
                >
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-start justify-between mb-4 gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <h3 className="font-semibold text-lg">{eng.title}</h3>
                          <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", STATUS_COLORS[eng.status] ?? "bg-gray-100 text-gray-800")}>
                            {eng.status}
                          </span>
                        </div>
                        {eng.description && <p className="text-sm text-muted-foreground">{eng.description}</p>}
                        {eng.organisationName && <p className="text-xs text-muted-foreground mt-0.5">{eng.organisationName}</p>}
                      </div>
                      <Button
                        size="sm"
                        className="shrink-0 gap-1.5"
                        onClick={(e) => { e.stopPropagation(); openEngagement(eng); }}
                      >
                        {eng.status === "complete" ? "View" : "Enter"}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    {/* Progress */}
                    <div className="space-y-2 mb-4">
                      <div className="flex justify-between text-sm">
                        <span className="font-medium text-primary">Currently in: Phase {eng.currentPhase} — {currentPhaseName}</span>
                        <span className="text-muted-foreground">{progressPct}%</span>
                      </div>
                      <Progress value={progressPct} className="h-2" />
                    </div>

                    {/* Phase pills */}
                    <div className="flex gap-1.5 flex-wrap">
                      {PHASE_NAMES.slice(1).map((phase, idx) => {
                        const phaseNum = idx + 1;
                        const isComplete = phaseNum < eng.currentPhase;
                        const isCurrent = phaseNum === eng.currentPhase;
                        return (
                          <button
                            key={phase}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (phaseNum <= eng.currentPhase) {
                                setLocation(`/portal/engagement/${eng.id}/${PHASE_KEYS[phaseNum]}`);
                              }
                            }}
                            disabled={phaseNum > eng.currentPhase}
                            className={cn(
                              "text-xs px-2.5 py-1 rounded-full flex items-center gap-1 transition-colors",
                              isComplete
                                ? "bg-primary/10 text-primary hover:bg-primary/20 cursor-pointer"
                                : isCurrent
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground cursor-not-allowed opacity-50"
                            )}
                          >
                            {isComplete && <CheckCircle2 className="h-3 w-3" />}
                            {phase}
                          </button>
                        );
                      })}
                    </div>

                    {eng.leadConsultantName && (
                      <p className="text-xs text-muted-foreground mt-3">Lead consultant: {eng.leadConsultantName}</p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
