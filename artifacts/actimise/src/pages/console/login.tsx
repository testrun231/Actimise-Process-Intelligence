import React, { useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { ArrowRight, Loader2, BarChart3, Users2, Layers } from "lucide-react";

export default function ConsoleLogin() {
  const [, setLocation] = useLocation();
  const { login: setAuth } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await apiFetch<{ token: string; user: any }>(
        "/auth/login",
        null,
        {
          method: "POST",
          body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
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
      setAuth(response.token, response.user);
      setLocation("/console");
      toast({ title: "Welcome back", description: "Successfully logged in." });
    } catch (error: any) {
      toast({
        title: "Login failed",
        description: error.message || "Invalid credentials",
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
        <div className="relative flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg flex items-center justify-center"
            style={{ background: "hsl(217 57% 36%)" }}>
            <span className="text-white font-bold text-base leading-none">A</span>
          </div>
          <span className="text-white font-semibold text-lg tracking-tight">Actimise</span>
          <span className="text-xs text-white/40 font-medium tracking-widest uppercase ml-1 mt-0.5">Console</span>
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
          <div className="flex items-center gap-2 mb-10 lg:hidden">
            <div className="h-8 w-8 rounded-lg flex items-center justify-center"
              style={{ background: "hsl(217 57% 36%)" }}>
              <span className="text-white font-bold text-sm">A</span>
            </div>
            <span className="font-semibold">Actimise Console</span>
          </div>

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
                className="h-10"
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
                className="h-10"
              />
            </div>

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
        </div>
      </div>
    </div>
  );
}
