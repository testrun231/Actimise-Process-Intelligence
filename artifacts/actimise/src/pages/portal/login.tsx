import React, { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Mail, Lock, ArrowRight, MonitorPlay, Copy, Check } from "lucide-react";

const BRAND_NAVY = "hsl(217 57% 12%)";
const BRAND_NAVY_MID = "hsl(217 54% 18%)";
const BRAND_YELLOW = "#ffd427";

const DEMO_EMAIL = "client@demo.com";
const DEMO_PASSWORD = "client2024";

export default function PortalLogin() {
  const [, setLocation] = useLocation();
  const { login: setAuth } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showcaseMode, setShowcaseMode] = useState(false);
  const [copiedField, setCopiedField] = useState<"email" | "password" | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("showcase") === "true") {
      setShowcaseMode(true);
      setEmail(DEMO_EMAIL);
      setPassword(DEMO_PASSWORD);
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
    setError(null);
    setLoading(true);
    try {
      const response = await apiFetch<{ user: any }>("/auth/login", null, {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      if (response.user.role.startsWith("actimise_")) {
        setError("Consultant accounts must use the Actimise Console to sign in.");
        return;
      }
      setAuth(response.user);
      if (!response.user.onboarded) {
        setLocation("/portal/welcome");
      } else {
        setLocation("/portal");
      }
    } catch (err: any) {
      setError(err.message ?? "Invalid email or password. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex" style={{ background: BRAND_NAVY }}>

      {/* ── Left branding panel ── */}
      <div
        className="hidden lg:flex lg:w-[55%] flex-col justify-between p-14 relative overflow-hidden"
        style={{ background: `linear-gradient(160deg, hsl(217 60% 10%) 0%, ${BRAND_NAVY_MID} 100%)` }}
      >
        {/* Geometric grid overlay */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <svg width="100%" height="100%" className="opacity-[0.04]" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
                <path d="M 48 0 L 0 0 0 48" fill="none" stroke="white" strokeWidth="0.5"/>
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid)" />
          </svg>
          {/* Accent glow top-left */}
          <div className="absolute -top-32 -left-32 w-[500px] h-[500px] rounded-full opacity-[0.12]"
            style={{ background: `radial-gradient(circle, hsl(217 70% 45%) 0%, transparent 70%)` }} />
          {/* Yellow accent bottom-right */}
          <div className="absolute bottom-20 right-10 w-48 h-48 rounded-full opacity-[0.06]"
            style={{ background: `radial-gradient(circle, ${BRAND_YELLOW} 0%, transparent 70%)` }} />
        </div>

        {/* Logo */}
        <div className="relative">
          <img
            src={`${import.meta.env.BASE_URL}actimise-logo.png`}
            alt="Actimise"
            className="h-10 w-auto object-contain"
            style={{ filter: "drop-shadow(0 1px 4px rgba(0,0,0,0.3))" }}
          />
        </div>

        {/* Hero text */}
        <div className="relative space-y-8">
          <div className="space-y-4">
            <p className="text-xs font-bold tracking-[0.2em] uppercase" style={{ color: BRAND_YELLOW }}>
              Client Portal
            </p>
            <h1 className="font-black text-white leading-[1.06]" style={{ fontSize: "clamp(2.6rem, 3.5vw, 3.4rem)" }}>
              Your process<br />improvement journey<br />starts here.
            </h1>
            <div className="w-12 h-1 rounded-full" style={{ background: BRAND_YELLOW }} />
          </div>

          <p className="text-white/50 text-sm leading-relaxed max-w-xs">
            Real-time visibility into your programme —<br />every phase, every finding, every decision.
          </p>

          {/* Stats */}
          <div className="flex gap-0 pt-2">
            {[
              { val: "8", label: "Programme phases" },
              { val: "360°", label: "Process visibility" },
              { val: "Live", label: "Progress tracking" },
            ].map(({ val, label }, i) => (
              <div key={label} className={`flex-1 ${i > 0 ? "border-l border-white/10 pl-5" : "pr-5"}`}>
                <p className="text-white font-black text-2xl tracking-tight">{val}</p>
                <p className="text-white/35 text-xs mt-0.5">{label}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-white/15 text-xs">© {new Date().getFullYear()} Actimise. All rights reserved.</p>
      </div>

      {/* ── Right login panel ── */}
      <div
        className="flex-1 flex flex-col items-center justify-center px-6 py-12 relative"
        style={{ background: BRAND_NAVY }}
      >
        {/* Subtle vertical separator line */}
        <div className="absolute left-0 top-1/4 bottom-1/4 w-px hidden lg:block" style={{ background: "linear-gradient(to bottom, transparent, rgba(255,255,255,0.06), transparent)" }} />

        {/* Mobile logo */}
        <div className="mb-10 lg:hidden">
          <img
            src={`${import.meta.env.BASE_URL}actimise-logo.png`}
            alt="Actimise"
            className="h-8 w-auto object-contain"
          />
        </div>

        <div className="w-full max-w-[360px]">
          {/* Showcase mode banner */}
          {showcaseMode && (
            <div className="mb-6 rounded-xl border border-yellow-400/30 bg-yellow-400/10 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <MonitorPlay className="h-4 w-4 shrink-0" style={{ color: BRAND_YELLOW }} />
                <p className="text-sm font-semibold" style={{ color: BRAND_YELLOW }}>Demo Showcase Mode</p>
              </div>
              <p className="text-xs text-white/50">Credentials are pre-filled. Click Sign In to begin the showcase.</p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between rounded-lg bg-white/[0.06] px-3 py-2">
                  <div>
                    <p className="text-[10px] text-white/30 uppercase tracking-wide">Email</p>
                    <p className="text-xs font-mono text-white/80">{DEMO_EMAIL}</p>
                  </div>
                  <button onClick={() => copyField("email")} className="text-white/30 hover:text-white/60 transition-colors p-1">
                    {copiedField === "email" ? <Check className="h-3.5 w-3.5 text-green-400" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-white/[0.06] px-3 py-2">
                  <div>
                    <p className="text-[10px] text-white/30 uppercase tracking-wide">Password</p>
                    <p className="text-xs font-mono text-white/80">{DEMO_PASSWORD}</p>
                  </div>
                  <button onClick={() => copyField("password")} className="text-white/30 hover:text-white/60 transition-colors p-1">
                    {copiedField === "password" ? <Check className="h-3.5 w-3.5 text-green-400" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Form header */}
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-white tracking-tight">Sign in</h2>
            <p className="text-white/40 text-sm mt-1">Access your client portal</p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-white/60 text-xs font-medium tracking-wide uppercase">Email address</Label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/25" />
                <Input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="pl-10 h-11 bg-white/[0.06] border-white/10 text-white placeholder:text-white/20 focus-visible:border-white/30 focus-visible:ring-0 rounded-xl"
                  required
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-white/60 text-xs font-medium tracking-wide uppercase">Password</Label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/25" />
                <Input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="pl-10 h-11 bg-white/[0.06] border-white/10 text-white placeholder:text-white/20 focus-visible:border-white/30 focus-visible:ring-0 rounded-xl"
                  required
                  autoComplete="current-password"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-3.5 py-3">
                <span className="shrink-0 mt-0.5">⚠</span>
                <span>{error}</span>
              </div>
            )}

            <div className="pt-1">
              <Button
                type="submit"
                disabled={loading}
                className="w-full h-12 font-bold text-base gap-2 border-0 rounded-xl shadow-lg transition-all hover:brightness-105 active:scale-[0.99]"
                style={{ background: BRAND_YELLOW, color: "#1c3967" }}
              >
                {loading
                  ? <><Loader2 className="h-4 w-4 animate-spin" />Signing in…</>
                  : <>Sign In <ArrowRight className="h-4 w-4" /></>
                }
              </Button>
            </div>
          </form>

          <div className="mt-8 space-y-3 text-center">
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-white/8" />
              <span className="text-white/20 text-xs">or</span>
              <div className="flex-1 h-px bg-white/8" />
            </div>
            <button
              onClick={() => setLocation("/start")}
              className="w-full h-11 rounded-xl font-semibold text-sm border transition-all hover:bg-white/10"
              style={{ borderColor: BRAND_YELLOW + "40", color: BRAND_YELLOW }}
            >
              Start Your Process Review →
            </button>
            <p className="text-white/30 text-xs">
              Already have an account?{" "}
              <button
                onClick={() => setLocation("/request-access")}
                className="font-semibold transition-colors"
                style={{ color: BRAND_YELLOW + "bb" }}
                onMouseOver={e => (e.currentTarget.style.color = BRAND_YELLOW)}
                onMouseOut={e => (e.currentTarget.style.color = BRAND_YELLOW + "bb")}
              >
                Request access
              </button>
            </p>
            <p className="text-white/20 text-xs">
              Consultant?{" "}
              <button
                onClick={() => setLocation("/console/login")}
                className="text-white/35 hover:text-white/55 transition-colors"
              >
                Use the Console instead
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
