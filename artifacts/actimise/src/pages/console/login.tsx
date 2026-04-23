import React, { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { LegalFooter } from "@/components/LegalFooter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { ArrowRight, Loader2, BarChart3, Users2, Layers, MonitorPlay, Copy, Check, ShieldCheck } from "lucide-react";

const DEMO_EMAIL = "fhtfc7@gmail.com";
const DEMO_PASSWORD = "actimise2024";

export default function ConsoleLogin() {
  const [, setLocation] = useLocation();
  const { login: setAuth } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showcaseMode, setShowcaseMode] = useState(false);
  const [copiedField, setCopiedField] = useState<"email" | "password" | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("showcase") === "true") {
      setShowcaseMode(true);
      setEmail(DEMO_EMAIL);
      setPassword(DEMO_PASSWORD);
    }
    const savedRedirect = sessionStorage.getItem("actimise-redirect-after-login");
    if (savedRedirect && (savedRedirect === "/console/login" || savedRedirect.startsWith("/console/login"))) {
      sessionStorage.removeItem("actimise-redirect-after-login");
    }
  }, []);

  const copyField = async (field: "email" | "password") => {
    const value = field === "email" ? DEMO_EMAIL : DEMO_PASSWORD;
    await navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await apiFetch<{ user: any }>(
        "/auth/login",
        null,
        {
          method: "POST",
          body: JSON.stringify({ email: email.trim().toLowerCase(), password, rememberMe }),
        }
      );
      if (!response.user.role.startsWith("actimise_")) {
        toast({
          title: "Access Denied",
          description: "You do not have consultant access.",
          variant: "destructive",
        });
        return;
      }
      setAuth(response.user);
      const redirect = sessionStorage.getItem("actimise-redirect-after-login");
      if (redirect) {
        sessionStorage.removeItem("actimise-redirect-after-login");
        setLocation(redirect);
      } else {
        setLocation("/console");
      }
      toast({ title: "Welcome back", description: "Successfully logged in." });
    } catch (error: any) {
      toast({
        title: "Login failed",
        description: error.status === 429
          ? (error.message || "Too many login attempts. Please try again in 15 minutes.")
          : "Wrong username or password.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* Left — branded panel */}
      <div className="hidden lg:flex lg:w-[52%] flex-col justify-between p-12 relative overflow-hidden"
        style={{ background: "linear-gradient(145deg, hsl(217 57% 12%) 0%, hsl(217 50% 19%) 100%)" }}>

        {/* Subtle geometric accent */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full opacity-[0.06]"
            style={{ background: "radial-gradient(circle, hsl(217 57% 36%) 0%, transparent 70%)" }} />
          <div className="absolute bottom-0 left-0 right-0 h-64 opacity-[0.04]"
            style={{ background: "linear-gradient(to top, hsl(217 57% 36%), transparent)" }} />
        </div>

        {/* Logo */}
        <div className="relative flex items-center gap-2">
          <img
            src={`${import.meta.env.BASE_URL}actimise-logo.png`}
            alt="Actimise"
            className="h-9 w-auto object-contain"
            style={{ filter: "drop-shadow(0 1px 4px rgba(0,0,0,0.3))" }}
          />
          <span className="text-xs text-white/35 font-bold tracking-[0.15em] uppercase mt-0.5">Console</span>
        </div>

        {/* Main copy */}
        <div className="relative space-y-6">
          <div>
            <p className="text-white/50 text-sm font-medium tracking-widest uppercase mb-4">Process Intelligence Platform</p>
            <h1 className="text-white font-bold leading-tight" style={{ fontSize: "2.2rem" }}>
              Deliver programmes<br />that actually land.
            </h1>
            <p className="text-white/55 mt-4 text-base leading-relaxed max-w-sm">
              Manage every engagement phase, track client progress, and generate AI-powered insights — all from one place.
            </p>
          </div>

          {/* Feature hints */}
          <div className="space-y-3">
            {[
              { icon: Layers, label: "8-phase structured delivery" },
              { icon: BarChart3, label: "Real-time readiness scoring" },
              { icon: Users2, label: "Multi-client engagement management" },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-3">
                <div className="h-7 w-7 rounded-md flex items-center justify-center"
                  style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.09)" }}>
                  <Icon className="h-3.5 w-3.5 text-white/70" />
                </div>
                <span className="text-white/60 text-sm">{label}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-white/30 text-xs">© {new Date().getFullYear()} Actimise. All rights reserved.</p>
      </div>

      {/* Right — sign-in form */}
      <div className="flex-1 flex items-center justify-center p-8 bg-white">
        <div className="w-full max-w-sm">
          {/* Mobile logo */}
          <div className="mb-10 lg:hidden">
            <img
              src={`${import.meta.env.BASE_URL}actimise-logo.png`}
              alt="Actimise"
              className="h-8 w-auto object-contain"
            />
          </div>

          {/* Showcase mode banner */}
          {showcaseMode && (
            <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
              <div className="flex items-center gap-2 text-amber-800">
                <MonitorPlay className="h-4 w-4 shrink-0" />
                <p className="text-sm font-semibold">Demo Showcase Mode</p>
              </div>
              <p className="text-xs text-amber-700/70">Consultant credentials are pre-filled. Click Sign In to explore.</p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between rounded-lg bg-amber-100 px-3 py-2">
                  <div>
                    <p className="text-[10px] text-amber-500 uppercase tracking-wide">Email</p>
                    <p className="text-xs font-mono text-amber-900">{DEMO_EMAIL}</p>
                  </div>
                  <button onClick={() => copyField("email")} className="text-amber-400 hover:text-amber-600 transition-colors p-1">
                    {copiedField === "email" ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-amber-100 px-3 py-2">
                  <div>
                    <p className="text-[10px] text-amber-500 uppercase tracking-wide">Password</p>
                    <p className="text-xs font-mono text-amber-900">{DEMO_PASSWORD}</p>
                  </div>
                  <button onClick={() => copyField("password")} className="text-amber-400 hover:text-amber-600 transition-colors p-1">
                    {copiedField === "password" ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="mb-8">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Consultant sign in</h2>
            <p className="text-slate-500 text-sm mt-1.5">Access your team workspace and client engagements.</p>
          </div>

          <form onSubmit={onSubmit} className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-sm font-medium text-slate-700">Email address</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                placeholder="you@actimise.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-10 bg-white text-slate-900 border-slate-200 placeholder:text-slate-400"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-sm font-medium text-slate-700">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-10 bg-white text-slate-900 border-slate-200 placeholder:text-slate-400"
              />
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer select-none group">
              <div
                className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-all flex-shrink-0 ${rememberMe ? "bg-primary border-primary" : "border-slate-300 bg-white group-hover:border-slate-400"}`}
                onClick={() => setRememberMe(v => !v)}
              >
                {rememberMe && <ShieldCheck className="h-3 w-3 text-primary-foreground" />}
              </div>
              <input type="checkbox" className="sr-only" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)} />
              <span className="text-xs text-slate-500">Keep me signed in for 7 days</span>
            </label>

            <Button
              type="submit"
              className="w-full h-10 font-semibold gap-2 border-0"
              disabled={loading}
              style={{ background: "#ffd427", color: "#1c3967" }}
            >
              {loading ? (
                <><Loader2 className="h-4 w-4 animate-spin" />Signing in…</>
              ) : (
                <>Sign In <ArrowRight className="h-4 w-4" /></>
              )}
            </Button>
          </form>

          <p className="text-center text-xs text-slate-400 mt-8">
            Client portal?{" "}
            <button
              type="button"
              onClick={() => setLocation("/portal/login")}
              className="text-slate-600 hover:text-slate-900 underline underline-offset-2 transition-colors"
            >
              Sign in here
            </button>
          </p>

          <div className="mt-6 flex items-center justify-center gap-3 text-[11px]">
            <button type="button" onClick={() => setLocation("/legal/privacy")} className="text-slate-300 hover:text-slate-500 transition-colors">Privacy Policy</button>
            <span className="text-slate-200">&middot;</span>
            <button type="button" onClick={() => setLocation("/legal/terms")} className="text-slate-300 hover:text-slate-500 transition-colors">Terms of Service</button>
            <span className="text-slate-200">&middot;</span>
            <button type="button" onClick={() => setLocation("/legal/cookies")} className="text-slate-300 hover:text-slate-500 transition-colors">Cookie Policy</button>
          </div>
        </div>
      </div>
    </div>
  );
}
