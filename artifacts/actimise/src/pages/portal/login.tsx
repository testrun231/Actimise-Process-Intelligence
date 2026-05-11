import React, { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { LegalFooter } from "@/components/LegalFooter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, apiUrl, fetchWithTimeout, isAbortError, PUBLIC_FORM_TIMEOUT_MESSAGE } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Mail, Lock, ArrowRight, MonitorPlay, Copy, Check, ChevronLeft, ShieldCheck } from "lucide-react";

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
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showcaseMode, setShowcaseMode] = useState(false);
  const [copiedField, setCopiedField] = useState<"email" | "password" | null>(null);

  const [forgotMode, setForgotMode] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotDone, setForgotDone] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("showcase") === "true") {
      setShowcaseMode(true);
      setEmail(DEMO_EMAIL);
      setPassword(DEMO_PASSWORD);
    }
    // Remove any stale redirect that points back to the login page itself
    // (happens when wrong credentials trigger a 401 → redirect loop)
    const savedRedirect = sessionStorage.getItem("actimise-redirect-after-login");
    if (savedRedirect && (savedRedirect === "/portal/login" || savedRedirect.startsWith("/portal/login"))) {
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
    setError(null);
    setLoading(true);
    try {
      const response = await apiFetch<{ user: any }>("/auth/login", null, {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase(), password, rememberMe }),
      });
      const user = response?.user;
      if (!user) {
        setError("Wrong username or password.");
        return;
      }
      if (user.role?.startsWith("actimise_")) {
        setError("Consultant accounts must use the Actimise Console to sign in.");
        return;
      }
      setAuth(user);
      const redirect = sessionStorage.getItem("actimise-redirect-after-login");
      if (redirect) {
        sessionStorage.removeItem("actimise-redirect-after-login");
        setLocation(redirect);
      } else if (!user.onboarded) {
        setLocation("/portal/welcome");
      } else {
        setLocation("/portal");
      }
    } catch (err: any) {
      if (err.status === 429) {
        setError(err.message || "Too many login attempts. Please try again in 15 minutes.");
      } else {
        setError("Wrong username or password.");
      }
    } finally {
      setLoading(false);
    }
  };

  const onForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotLoading(true);
    setForgotError(null);
    try {
      const res = await fetchWithTimeout(apiUrl("/auth/forgot-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "We couldn't send the reset request. Please try again shortly.");
      }
      setForgotDone(true);
    } catch (err: any) {
      setForgotError(
        isAbortError(err)
          ? PUBLIC_FORM_TIMEOUT_MESSAGE
          : err.message ?? "We couldn't send the reset request. Please try again shortly.",
      );
    } finally {
      setForgotLoading(false);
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

          {forgotMode ? (
            /* ── Forgot password panel ── */
            <div>
              <button
                onClick={() => { setForgotMode(false); setForgotDone(false); setForgotEmail(""); setForgotError(null); }}
                className="flex items-center gap-1.5 text-white/40 hover:text-white/70 text-sm mb-8 transition-colors"
              >
                <ChevronLeft className="h-4 w-4" /> Back to sign in
              </button>

              {forgotDone ? (
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-full flex items-center justify-center bg-green-500/10 border border-green-500/20 mb-6">
                    <Check className="h-6 w-6 text-green-400" />
                  </div>
                  <h2 className="text-2xl font-bold text-white tracking-tight">Check your email</h2>
                  <p className="text-white/50 text-sm leading-relaxed">
                    If an account exists for <span className="text-white/70">{forgotEmail}</span>, you'll receive a password reset link shortly. It may take a few minutes to arrive.
                  </p>
                  <button
                    onClick={() => { setForgotMode(false); setForgotDone(false); setForgotEmail(""); setForgotError(null); }}
                    className="mt-4 text-sm font-semibold transition-colors"
                    style={{ color: BRAND_YELLOW }}
                  >
                    Return to sign in →
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-8">
                    <h2 className="text-2xl font-bold text-white tracking-tight">Reset your password</h2>
                    <p className="text-white/40 text-sm mt-1">We'll send a reset link to your email address</p>
                  </div>

                  <form onSubmit={onForgotSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label className="text-white/60 text-xs font-medium tracking-wide uppercase">Email address</Label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/25" />
                        <Input
                          type="email"
                          value={forgotEmail}
                          onChange={e => { setForgotEmail(e.target.value); setForgotError(null); }}
                          placeholder="client@company.com"
                          className="pl-10 h-11 bg-white/[0.06] border-white/10 text-white placeholder:text-white/20 focus-visible:border-white/30 focus-visible:ring-0 rounded-xl"
                          required
                          autoComplete="email"
                        />
                      </div>
                    </div>

                    {forgotError && (
                      <p className="text-red-300 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
                        {forgotError}
                      </p>
                    )}

                    <div className="pt-1">
                      <Button
                        type="submit"
                        disabled={forgotLoading}
                        className="w-full h-12 font-bold text-base gap-2 border-0 rounded-xl shadow-lg transition-all hover:brightness-105 active:scale-[0.99]"
                        style={{ background: BRAND_YELLOW, color: "#1c3967" }}
                      >
                        {forgotLoading
                          ? <><Loader2 className="h-4 w-4 animate-spin" />Sending…</>
                          : <>Send Reset Link <ArrowRight className="h-4 w-4" /></>
                        }
                      </Button>
                    </div>
                  </form>
                </>
              )}
            </div>
          ) : (
            /* ── Main sign-in panel ── */
            <>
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
                  <div className="flex items-center justify-between">
                    <Label className="text-white/60 text-xs font-medium tracking-wide uppercase">Password</Label>
                    <button
                      type="button"
                      onClick={() => { setForgotMode(true); setForgotEmail(email); setForgotError(null); }}
                      className="text-[11px] transition-colors"
                      style={{ color: BRAND_YELLOW + "99" }}
                      onMouseOver={e => (e.currentTarget.style.color = BRAND_YELLOW)}
                      onMouseOut={e => (e.currentTarget.style.color = BRAND_YELLOW + "99")}
                    >
                      Forgot password?
                    </button>
                  </div>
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

                <label className="flex items-center gap-2.5 cursor-pointer select-none group">
                  <div
                    className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-all flex-shrink-0 ${rememberMe ? "border-[#ffd427] bg-[#ffd427]/20" : "border-white/20 bg-white/5 group-hover:border-white/35"}`}
                    onClick={() => setRememberMe(v => !v)}
                  >
                    {rememberMe && <ShieldCheck className="h-3 w-3 text-[#ffd427]" />}
                  </div>
                  <input type="checkbox" className="sr-only" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)} />
                  <span className="text-xs text-white/40">Keep me signed in for 7 days</span>
                </label>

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
                  onClick={() => setLocation("/start-free")}
                  className="w-full h-11 rounded-xl font-semibold text-sm border transition-all hover:bg-white/10"
                  style={{ borderColor: BRAND_YELLOW + "40", color: BRAND_YELLOW }}
                >
                  Start a Free Trial →
                </button>
                <button
                  onClick={() => setLocation("/request-access")}
                  className="w-full h-9 rounded-xl text-sm transition-all hover:bg-white/5"
                  style={{ color: "rgba(255,255,255,0.35)" }}
                >
                  Request Access
                </button>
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
            </>
          )}
        </div>

        {/* Legal footer links */}
        <div className="mt-8 flex items-center gap-3 text-[11px]">
          <button onClick={() => setLocation("/legal/privacy")} className="text-white/25 hover:text-white/50 transition-colors">Privacy Policy</button>
          <span className="text-white/15">&middot;</span>
          <button onClick={() => setLocation("/legal/terms")} className="text-white/25 hover:text-white/50 transition-colors">Terms of Service</button>
          <span className="text-white/15">&middot;</span>
          <button onClick={() => setLocation("/legal/cookies")} className="text-white/25 hover:text-white/50 transition-colors">Cookie Policy</button>
        </div>
      </div>
    </div>
  );
}
