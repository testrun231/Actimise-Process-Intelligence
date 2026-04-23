import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { LegalFooter } from "@/components/LegalFooter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Search, BarChart2, Lightbulb, Map, BookOpen,
  Rocket, TrendingUp, ArrowRight, CheckCircle2, ChevronRight,
  Zap, Users, Shield, Star,
} from "lucide-react";

const PHASES = [
  { num: 1, key: "discovery", label: "Discovery", icon: Search,      bg: "bg-violet-50", ring: "ring-violet-200", iconColor: "text-violet-600", activeRing: "ring-violet-500", desc: "We get under the skin of your business — your processes, pain points, and goals." },
  { num: 2, key: "capture",   label: "Capture",   icon: BarChart2,   bg: "bg-blue-50",   ring: "ring-blue-200",   iconColor: "text-blue-600",   activeRing: "ring-blue-500",   desc: "We map exactly how your process runs today, step by step." },
  { num: 3, key: "analysis",  label: "Diagnose",  icon: Lightbulb,   bg: "bg-cyan-50",   ring: "ring-cyan-200",   iconColor: "text-cyan-600",   activeRing: "ring-cyan-500",   desc: "We pinpoint the root causes of delays, waste, and friction." },
  { num: 4, key: "design",    label: "Design",    icon: Map,         bg: "bg-teal-50",   ring: "ring-teal-200",   iconColor: "text-teal-600",   activeRing: "ring-teal-500",   desc: "We design the improved future-state process with your team." },
  { num: 5, key: "plan",      label: "Plan",      icon: BookOpen,    bg: "bg-emerald-50",ring: "ring-emerald-200",iconColor: "text-emerald-600",activeRing: "ring-emerald-500",desc: "We create a clear, costed roadmap to get from here to there." },
  { num: 6, key: "enable",    label: "Enable",    icon: Users,       bg: "bg-yellow-50", ring: "ring-yellow-200", iconColor: "text-yellow-600", activeRing: "ring-yellow-500", desc: "We prepare your people, systems, and governance for change." },
  { num: 7, key: "implement", label: "Implement", icon: Rocket,      bg: "bg-orange-50", ring: "ring-orange-200", iconColor: "text-orange-600", activeRing: "ring-orange-500", desc: "The new process goes live with structured transition support." },
  { num: 8, key: "measure",   label: "Measure",   icon: TrendingUp,  bg: "bg-rose-50",   ring: "ring-rose-200",   iconColor: "text-rose-600",   activeRing: "ring-rose-500",   desc: "We track performance and embed continuous improvement." },
];

const BENEFITS = [
  { icon: Zap,          title: "One shared platform",  body: "All engagement data, findings, and decisions in one place — accessible to you and your consultant in real time.", color: "bg-violet-100 text-violet-600" },
  { icon: CheckCircle2, title: "Total transparency",   body: "You'll always know where you are in the programme, what's been done, and what comes next.",                     color: "bg-emerald-100 text-emerald-600" },
  { icon: Shield,       title: "Secure by design",     body: "All your data is encrypted at rest. Only your team and your consultant can access your engagement.",              color: "bg-blue-100 text-blue-600" },
];

export default function WelcomePage() {
  const { user, updateUser } = useAuth();
  const isTrial = (user as any)?.isFreeTrialUser === true;
  const [, setLocation] = useLocation();
  const [activePhase, setActivePhase] = useState(0);
  const [marking, setMarking] = useState(false);
  const [userPicked, setUserPicked] = useState(false);

  useEffect(() => {
    if (userPicked) return;
    const timer = setInterval(() => {
      setActivePhase(p => (p + 1) % PHASES.length);
    }, 2400);
    return () => clearInterval(timer);
  }, [userPicked]);

  const handleGetStarted = async () => {
    if (marking) return;
    setMarking(true);
    // Mark onboarded locally so the dashboard doesn't redirect back optimistically
    updateUser({ onboarded: true } as any);
    // Persist to DB — cookie is sent automatically, no bearer token needed
    const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
    fetch(`${BASE}/api/users/me/onboard`, {
      method: "PATCH",
      credentials: "include",
    }).catch(() => {});
    setLocation("/portal");
  };

  const firstName = user?.name?.split(" ")[0] ?? "there";
  const phase = PHASES[activePhase];
  const PhaseIcon = phase.icon;

  return (
    <div className="min-h-screen bg-slate-50 overflow-x-hidden">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-6 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center shadow-sm">
              <span className="text-primary-foreground font-bold text-sm">A</span>
            </div>
            <span className="font-semibold text-base text-slate-900 tracking-tight">Actimise</span>
          </div>
          <button
            onClick={handleGetStarted}
            className="text-sm text-slate-400 hover:text-slate-600 transition-colors flex items-center gap-1"
          >
            Skip intro <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-16 pb-12 text-center">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary bg-primary/8 border border-primary/20 px-4 py-1.5 rounded-full mb-7">
          <Star className="h-3 w-3 fill-current" /> Process Intelligence Platform
        </div>
        <h1 className="text-5xl sm:text-6xl font-bold tracking-tight mb-5 leading-[1.1] text-slate-900">
          Welcome to Actimise,<br />
          <span className="text-primary">{firstName}.</span>
        </h1>
        <p className="text-lg text-slate-500 max-w-2xl mx-auto mb-10 leading-relaxed">
          {isTrial
            ? "You've started a free process diagnostic with Actimise. Answer a few questions with Alex — our AI consultant — and get your process health score and gap analysis immediately."
            : "You've been invited to a structured process improvement programme. This is where your journey unfolds — from discovery all the way through to measurable results."
          }
        </p>
        <Button
          size="lg"
          onClick={handleGetStarted}
          disabled={marking}
          className="h-12 px-8 text-base font-semibold rounded-xl gap-2 shadow-md shadow-primary/20"
        >
          {marking ? "Getting started…" : isTrial ? "Start my diagnostic" : "Enter your portal"}
          <ArrowRight className="h-4 w-4" />
        </Button>
        <p className="mt-4 text-xs text-slate-400">Takes less than a minute to get oriented</p>
      </section>

      {/* Trial: Meet Alex section */}
      {isTrial && (
        <section className="max-w-2xl mx-auto px-6 pb-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 flex items-center justify-center mx-auto">
              <span className="text-2xl font-bold text-blue-600">A</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-900">Meet Alex</h2>
            <p className="text-slate-500 text-sm leading-relaxed">
              Alex is your Actimise consultant AI. He'll guide you through a structured conversation about the process you want to improve — covering your organisation, the problem, the numbers, and what success looks like. Most people finish in 15–20 minutes.
            </p>
            <div className="flex flex-col gap-2 text-sm text-left bg-slate-50 rounded-xl p-4 border">
              {[
                "No technical knowledge needed — just answer naturally",
                "You can pick up where you left off at any time",
                "Your process health score is generated automatically when done",
                "Book a call after to unlock the full diagnostic findings",
              ].map((item, i) => (
                <div key={i} className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span className="text-slate-600">{item}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Journey section — hidden for trial users */}
      {!isTrial && (
      <section className="max-w-6xl mx-auto px-6 pb-16">
        {/* Decorative divider */}
        <div className="flex items-center gap-4 mb-10">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">Your 8-phase journey</span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>
        <p className="text-center text-sm text-slate-500 mb-8 -mt-6">Each phase builds on the last — together they deliver lasting change.</p>

        {/* Phase pills */}
        <div className="flex gap-2 mb-8 overflow-x-auto pb-2 pt-1 justify-center flex-wrap">
          {PHASES.map((p, i) => {
            const isActive = i === activePhase;
            return (
              <button
                key={p.key}
                onClick={() => { setActivePhase(i); setUserPicked(true); }}
                className={cn(
                  "flex flex-col items-center gap-1.5 px-3.5 py-3 rounded-xl border transition-all duration-200 min-w-[76px] cursor-pointer",
                  isActive
                    ? "bg-white border-primary/40 shadow-lg shadow-primary/10 ring-1 ring-primary/20"
                    : "bg-white border-slate-200 hover:border-slate-300 hover:shadow-sm"
                )}
              >
                <div className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold transition-colors",
                  isActive ? "bg-primary text-white" : "bg-slate-100 text-slate-500"
                )}>
                  {p.num}
                </div>
                <span className={cn("text-xs font-medium", isActive ? "text-slate-900" : "text-slate-500")}>
                  {p.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active phase card */}
        <div className={cn(
          "rounded-2xl border p-8 text-center max-w-lg mx-auto transition-all duration-300 bg-white shadow-sm",
          phase.ring.replace("ring-", "border-").replace("200", "200")
        )}>
          <div className={cn("w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4", phase.bg)}>
            <PhaseIcon className={cn("h-7 w-7", phase.iconColor)} />
          </div>
          <div className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-1.5">Phase {phase.num}</div>
          <h3 className="text-xl font-semibold text-slate-900 mb-3">{phase.label}</h3>
          <p className="text-slate-500 leading-relaxed text-sm">{phase.desc}</p>
        </div>
      </section>
      )}

      {/* Benefits */}
      <section className="bg-white border-t border-slate-200">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <div className="text-center mb-10">
            <h2 className="text-2xl font-semibold text-slate-900 mb-2">What to expect</h2>
            <p className="text-slate-500 text-sm">This isn't a reporting portal. It's your active workspace throughout the programme.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {BENEFITS.map(b => {
              const Icon = b.icon;
              return (
                <div key={b.title} className="rounded-2xl border border-slate-200 bg-slate-50 p-7">
                  <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center mb-4", b.color)}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-semibold text-slate-900 mb-2 text-base">{b.title}</h3>
                  <p className="text-slate-500 text-sm leading-relaxed">{b.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-slate-200 bg-gradient-to-b from-slate-50 to-white">
        <div className="max-w-xl mx-auto px-6 py-16 text-center">
          <h2 className="text-2xl font-semibold text-slate-900 mb-3">Ready to begin?</h2>
          <p className="text-slate-500 text-sm mb-8">Your consultant has set up your engagement. Head in and take a look around.</p>
          <Button
            size="lg"
            onClick={handleGetStarted}
            disabled={marking}
            className="h-12 px-10 text-base font-semibold rounded-xl gap-2 shadow-md shadow-primary/20"
          >
            Enter your portal
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </section>

      <LegalFooter />
    </div>
  );
}
