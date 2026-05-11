import { useState, useEffect } from "react";
import { useLocation, useSearch } from "wouter";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle2, Lock, Eye, EyeOff, Shield, Loader2 } from "lucide-react";

export default function AcceptInvitePage() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const searchParams = new URLSearchParams(search);
  const token = searchParams.get("token") ?? "";
  const isPasswordReset = searchParams.get("reset") === "1";

  const [invite, setInvite] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) { setError(isPasswordReset ? "No reset token found in the link." : "No invitation token found in the link."); setLoading(false); return; }
    apiFetch<any>(`/invitations/${token}${isPasswordReset ? "?reset=1" : ""}`, null)
      .then(setInvite)
      .catch(() => setError(isPasswordReset ? "This reset link is invalid or has expired. Please request a new one." : "This invitation link is invalid or has expired. Please ask your consultant to resend it."))
      .finally(() => setLoading(false));
  }, [token, isPasswordReset]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPasswordReset && !name.trim()) { setError("Please enter your full name."); return; }
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setError(null);
    setSubmitting(true);
    try {
      const result = await apiFetch<any>(`/invitations/${token}/accept${isPasswordReset ? "?reset=1" : ""}`, null, {
        method: "POST",
        body: JSON.stringify(isPasswordReset ? { password } : { name: name.trim(), password }),
      });
      setDone(true);
      const loginPath = result?.loginPath ?? invite?.loginPath ?? "/portal/login";
      setTimeout(() => setLocation(loginPath), isPasswordReset || result?.alreadyExists ? 1500 : 2500);
    } catch (err: any) {
      setError(err.message ?? "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      {/* Header */}
      <div className="flex items-center gap-2 mb-8">
        <div className="h-8 w-8 rounded bg-primary flex items-center justify-center">
          <span className="text-primary-foreground font-bold">A</span>
        </div>
        <span className="font-semibold text-lg tracking-tight">Actimise</span>
      </div>

      <div className="w-full max-w-md space-y-4">
        {loading ? (
          <Card>
            <CardContent className="py-12 text-center">
              <Loader2 className="h-8 w-8 animate-spin mx-auto mb-3 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">{isPasswordReset ? "Verifying your reset link…" : "Verifying your invitation…"}</p>
            </CardContent>
          </Card>
        ) : error && !invite ? (
          <Card>
            <CardContent className="py-12 text-center">
              <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
                <Lock className="h-6 w-6 text-red-500" />
              </div>
              <p className="font-semibold text-base mb-2">{isPasswordReset ? "Reset link unavailable" : "Invitation unavailable"}</p>
              <p className="text-sm text-muted-foreground">{error}</p>
            </CardContent>
          </Card>
        ) : done ? (
          <Card>
            <CardContent className="py-12 text-center">
              <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="h-6 w-6 text-green-600" />
              </div>
              <p className="font-semibold text-base mb-2">{isPasswordReset ? "Password updated successfully" : "Account created successfully"}</p>
              <p className="text-sm text-muted-foreground">Redirecting you to sign in…</p>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardContent className="pt-6 pb-6">
                <div className="text-center mb-6">
                  <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-3">
                    <CheckCircle2 className="h-6 w-6 text-primary" />
                  </div>
                  <h1 className="text-xl font-bold mb-1">{isPasswordReset ? "Reset your password" : "You've been invited"}</h1>
                  <p className="text-sm text-muted-foreground">
                    {isPasswordReset
                      ? "Choose a new password for your Actimise account."
                      : "You've been invited to access an Actimise process improvement engagement. Set up your account below to get started."}
                  </p>
                  {invite?.email && (
                    <div className="mt-3 inline-block bg-slate-100 rounded-full px-3 py-1 text-xs font-medium text-slate-700">
                      {invite.email}
                    </div>
                  )}
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  {!isPasswordReset && (
                    <div>
                      <Label htmlFor="name">Your full name</Label>
                      <Input
                        id="name"
                        placeholder="Jane Smith"
                        value={name}
                        onChange={e => setName(e.target.value)}
                        required
                        className="mt-1"
                      />
                    </div>
                  )}

                  <div>
                    <Label htmlFor="password">{isPasswordReset ? "New password" : "Create a password"}</Label>
                    <div className="relative mt-1">
                      <Input
                        id="password"
                        type={showPw ? "text" : "password"}
                        placeholder="At least 8 characters"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        required
                        className="pr-10"
                      />
                      <button type="button" onClick={() => setShowPw(v => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                        {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="confirm">Confirm password</Label>
                    <Input
                      id="confirm"
                      type="password"
                      placeholder="Repeat your password"
                      value={confirm}
                      onChange={e => setConfirm(e.target.value)}
                      required
                      className="mt-1"
                    />
                  </div>

                  {error && (
                    <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>
                  )}

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting
                      ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />{isPasswordReset ? "Updating password…" : "Creating account…"}</>
                      : isPasswordReset ? "Update password" : "Create my account"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Security note */}
            <div className="flex items-start gap-2.5 p-3.5 bg-white border rounded-xl text-xs text-muted-foreground">
              <Shield className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Your account is protected with bcrypt password hashing. All data is transmitted over TLS encryption and stored securely. Your information is never shared with third parties or used to train AI models.
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
