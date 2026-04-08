import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Search, BarChart2, Lightbulb, Map, BookOpen,
  Rocket, TrendingUp, ArrowRight, CheckCircle2, ChevronRight,
  Zap, Users, Shield
} from "lucide-react";

const PHASES = [
  { num: 1, key: "discovery", label: "Discovery", icon: Search, color: "bg-violet-100 text-violet-700", border: "border-violet-200", desc: "We get under the skin of your business — your processes, pain points, and goals." },
  { num: 2, key: "capture", label: "Capture", icon: BarChart2, color: "bg-blue-100 text-blue-700", border: "border-blue-200", desc: "We map exactly how your process runs today, step by step." },
  { num: 3, key: "analysis", label: "Diagnose", icon: Lightbulb, color: "bg-cyan-100 text-cyan-700", border: "border-cyan-200", desc: "We pinpoint the root causes of delays, waste, and friction." },
  { num: 4, key: "design", label: "Design", icon: Map, color: "bg-teal-100 text-teal-700", border: "border-teal-200", desc: "We design the improved future-state process with your team." },
  { num: 5, key: "plan", label: "Plan", icon: BookOpen, color: "bg-green-100 text-green-700", border: "border-green-200", desc: "We create a clear, costed roadmap to get from here to there." },
  { num: 6, key: "enable", label: "Enable", icon: Users, color: "bg-yellow-100 text-yellow-700", border: "border-yellow-200", desc: "We prepare your people, systems, and governance for change." },
  { num: 7, key: "implement", label: "Implement", icon: Rocket, color: "bg-orange-100 text-orange-700", border: "border-orange-200", desc: "The new process goes live with structured transition support." },
  { num: 8, key: "measure", label: "Measure", icon: TrendingUp, color: "bg-red-100 text-red-700", border: "border-red-200", desc: "We track performance and embed continuous improvement." },
];

const BENEFITS = [
  { icon: Zap, title: "One shared platform", body: "All engagement data, findings, and decisions in one place — accessible to you and your consultant in real time." },
  { icon: CheckCircle2, title: "Total transparency", body: "You'll always know where you are in the programme, what's been done, and what comes next." },
  { icon: Shield, title: "Secure by design", body: "All your data is encrypted at rest. Only your team and your consultant can access your engagement." },
];

export default function WelcomePage() {
  const { user, token } = useAuth();
  const [, setLocation] = useLocation();
  const [activePhase, setActivePhase] = useState(0);
  const [marking, setMarking] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setActivePhase(p => (p + 1) % PHASES.length);
    }, 2400);
    return () => clearInterval(timer);
  }, []);

  const handleGetStarted = async () => {
    setMarking(true);
    try {
      await apiFetch("/users/me/onboard", token, { method: "PATCH" });
    } catch {}
    setLocation("/portal");
  };

  const firstName = user?.name?.split(" ")[0] ?? "there";

  return (
    <div className="min-h-screen bg-slate-950 text-white overflow-x-hidden">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-slate-950/80 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
              <span className="text-primary-foreground font-bold text-sm">A</span>
            </div>
            <span className="font-semibold text-base tracking-tight">Actimise</span>
          </div>
          <button
            onClick={handleGetStarted}
            className="text-sm text-white/50 hover:text-white/80 transition-colors flex items-center gap-1"
          >
            Skip intro <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-20 pb-16 text-center">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary/80 bg-primary/10 border border-primary/20 px-4 py-1.5 rounded-full mb-8">
          <Zap className="h-3 w-3" /> Process Intelligence Platform
        </div>
        <h1 className="text-5xl sm:text-6xl font-bold tracking-tight mb-6 leading-tight">
          Welcome to Actimise,<br />
          <span className="text-primary">{firstName}.</span>
        </h1>
        <p className="text-lg text-white/60 max-w-2xl mx-auto mb-10 leading-relaxed">
          You've been invited to a structured process improvement programme. This platform is where your journey unfolds — from discovery all the way through to measurable results.
        </p>
        <Button
          size="lg"
          onClick={handleGetStarted}
          disabled={marking}
          className="h-12 px-8 text-base font-semibold rounded-xl gap-2"
        >
          {marking ? "Getting started…" : "Enter your portal"}
          <ArrowRight className="h-4 w-4" />
        </Button>
        <p className="mt-4 text-xs text-white/30">Takes less than a minute to get oriented</p>
      </section>

      {/* The journey — interactive phase timeline */}
      <section className="max-w-6xl mx-auto px-6 pb-20">
        <div className="text-center mb-10">
          <h2 className="text-2xl font-semibold mb-2">Your 8-phase journey</h2>
          <p className="text-white/50 text-sm">Each phase builds on the last — together they deliver lasting change.</p>
        </div>

        {/* Phase row */}
        <div className="flex gap-2 mb-8 overflow-x-auto pb-2 justify-center flex-wrap">
          {PHASES.map((phase, i) => {
            const Icon = phase.icon;
            const isActive = i === activePhase;
            return (
              <button
                key={phase.key}
                onClick={() => setActivePhase(i)}
                className={cn(
                  "flex flex-col items-center gap-1.5 px-3 py-3 rounded-xl border transition-all duration-200 min-w-[72px]",
                  isActive
                    ? "bg-white/10 border-white/30 scale-105"
                    : "bg-white/5 border-white/10 hover:bg-white/8 hover:border-white/20"
                )}
              >
                <div className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold transition-colors",
                  isActive ? "bg-primary text-primary-foreground" : "bg-white/10 text-white/60"
                )}>
                  {phase.num}
                </div>
                <span className={cn("text-xs font-medium", isActive ? "text-white" : "text-white/50")}>
                  {phase.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active phase detail */}
        {(() => {
          const p = PHASES[activePhase];
          const Icon = p.icon;
          return (
            <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm p-8 text-center transition-all duration-300 max-w-xl mx-auto">
              <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mx-auto mb-4">
                <Icon className="h-7 w-7 text-primary" />
              </div>
              <div className="text-xs font-semibold uppercase tracking-widest text-white/40 mb-2">Phase {p.num}</div>
              <h3 className="text-xl font-semibold mb-3">{p.label}</h3>
              <p className="text-white/60 leading-relaxed">{p.desc}</p>
            </div>
          );
        })()}
      </section>

      {/* Benefits */}
      <section className="border-t border-white/10">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="text-center mb-12">
            <h2 className="text-2xl font-semibold mb-2">What to expect</h2>
            <p className="text-white/50 text-sm">This isn't a reporting portal. It's your active workspace throughout the programme.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {BENEFITS.map(b => {
              const Icon = b.icon;
              return (
                <div key={b.title} className="rounded-2xl border border-white/10 bg-white/5 p-7">
                  <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center mb-4">
                    <Icon className="h-5 w-5 text-primary" />
                  </div>
                  <h3 className="font-semibold mb-2 text-base">{b.title}</h3>
                  <p className="text-white/50 text-sm leading-relaxed">{b.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-white/10 bg-white/3">
        <div className="max-w-xl mx-auto px-6 py-20 text-center">
          <h2 className="text-2xl font-semibold mb-3">Ready to begin?</h2>
          <p className="text-white/50 text-sm mb-8">Your consultant has set up your engagement. Head in and take a look around.</p>
          <Button
            size="lg"
            onClick={handleGetStarted}
            disabled={marking}
            className="h-12 px-10 text-base font-semibold rounded-xl gap-2"
          >
            Enter your portal
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </section>
    </div>
  );
}
