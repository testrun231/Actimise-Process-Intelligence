import React, { useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Mail, Lock, ArrowRight } from "lucide-react";

export default function PortalLogin() {
  const [, setLocation] = useLocation();
  const { login: setAuth } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await apiFetch<{ token: string; user: any }>("/auth/login", null, {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      if (response.user.role.startsWith("actimise_")) {
        setError("Consultant accounts must use the Actimise Console to sign in.");
        return;
      }
      setAuth(response.token, response.user);
      // Redirect to welcome page if not yet onboarded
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
    <div className="min-h-screen flex" style={{ background: "hsl(217 57% 12%)" }}>
      {/* Left panel — branding */}
      <div
        className="hidden lg:flex lg:w-[52%] flex-col justify-between p-12 relative overflow-hidden"
        style={{ background: "linear-gradient(145deg, hsl(217 57% 12%) 0%, hsl(217 50% 19%) 100%)" }}
      >
        {/* Decorative glow */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-40 -left-20 w-80 h-80 rounded-full opacity-[0.08]"
            style={{ background: "radial-gradient(circle, hsl(217 57% 36%) 0%, transparent 70%)" }} />
          <div className="absolute bottom-0 right-0 w-64 h-64 rounded-full opacity-[0.05]"
            style={{ background: "radial-gradient(circle, hsl(217 57% 36%) 0%, transparent 70%)" }} />
        </div>

        <div className="relative flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg flex items-center justify-center"
            style={{ background: "hsl(217 57% 36%)" }}>
            <span className="text-white font-bold text-sm">A</span>
          </div>
          <span className="text-white font-semibold text-base tracking-tight">Actimise</span>
        </div>

        <div className="relative space-y-5">
          <div>
            <p className="text-xs font-medium tracking-widest uppercase mb-4" style={{ color: "hsl(48 95% 65%)" }}>Client Portal</p>
            <p className="text-4xl font-bold text-white leading-tight">
              Your process<br />improvement<br />journey starts here.
            </p>
          </div>
          <p className="text-white/45 text-sm leading-relaxed max-w-sm">
            Real-time visibility into your programme — every phase, every finding, every decision.
          </p>

          <div className="flex gap-8 pt-2">
            {[["8", "Programme phases"], ["360°", "Process view"], ["Live", "Progress tracking"]].map(([val, desc]) => (
              <div key={desc}>
                <p className="text-white font-bold text-lg">{val}</p>
                <p className="text-white/35 text-xs">{desc}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-white/20 text-xs">© {new Date().getFullYear()} Actimise. All rights reserved.</p>
      </div>

      {/* Right panel — login form */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12" style={{ background: "hsl(217 57% 12%)" }}>
        {/* Mobile logo */}
        <div className="flex items-center gap-2 mb-10 lg:hidden">
          <div className="h-8 w-8 rounded-lg flex items-center justify-center" style={{ background: "hsl(217 57% 36%)" }}>
            <span className="text-white font-bold text-sm">A</span>
          </div>
          <span className="text-white font-semibold text-base tracking-tight">Actimise</span>
        </div>

        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-bold text-white mb-1 tracking-tight">Sign in</h1>
          <p className="text-white/40 text-sm mb-8">Access your client portal</p>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-white/70 text-xs">Email address</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/30" />
                <Input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="pl-9 bg-white/5 border-white/15 text-white placeholder:text-white/25 focus-visible:border-primary/60"
                  required
                  autoComplete="email"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-white/70 text-xs">Password</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/30" />
                <Input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="pl-9 bg-white/5 border-white/15 text-white placeholder:text-white/25 focus-visible:border-primary/60"
                  required
                  autoComplete="current-password"
                />
              </div>
            </div>

            {error && (
              <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <Button type="submit" disabled={loading} className="w-full h-11 font-semibold gap-2 border-0" style={{ background: "#ffd427", color: "#1c3967" }}>
              {loading ? <><Loader2 className="h-4 w-4 animate-spin" />Signing in…</> : <>Sign In <ArrowRight className="h-4 w-4" /></>}
            </Button>
          </form>

          <div className="mt-8 space-y-3 text-center">
            <p className="text-white/30 text-xs">
              Don't have an account?{" "}
              <button
                onClick={() => setLocation("/request-access")}
                className="text-primary hover:text-primary/80 transition-colors font-medium"
              >
                Request access
              </button>
            </p>
            <p className="text-white/20 text-xs">
              Consultant?{" "}
              <button
                onClick={() => setLocation("/console/login")}
                className="text-white/40 hover:text-white/60 transition-colors"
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
