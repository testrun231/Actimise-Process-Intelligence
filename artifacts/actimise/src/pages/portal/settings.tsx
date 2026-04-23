import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { LegalFooter } from "@/components/LegalFooter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Logo } from "@/components/Logo";
import { useDarkMode } from "@/hooks/use-dark-mode";
import { cn } from "@/lib/utils";
import {
  User, Lock, Shield, LogOut, ChevronLeft,
  Sun, Moon, Loader2, Check, Eye, EyeOff,
  AlertTriangle, CheckCircle2, Briefcase, Mail,
} from "lucide-react";

// ── Password strength ──────────────────────────────────────────────────────────

function scorePassword(pw: string): { score: number; label: string; color: string; barColor: string } {
  if (!pw) return { score: 0, label: "", color: "", barColor: "" };
  let score = 0;
  if (pw.length >= 8)  score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  if (score <= 1) return { score, label: "Weak",      color: "text-red-500",    barColor: "bg-red-400" };
  if (score <= 2) return { score, label: "Fair",      color: "text-amber-500",  barColor: "bg-amber-400" };
  if (score <= 3) return { score, label: "Good",      color: "text-yellow-500", barColor: "bg-yellow-400" };
  if (score <= 4) return { score, label: "Strong",    color: "text-emerald-500",barColor: "bg-emerald-400" };
  return              { score, label: "Very strong", color: "text-emerald-600",barColor: "bg-emerald-500" };
}

function PasswordStrengthBar({ password }: { password: string }) {
  const { score, label, color, barColor } = scorePassword(password);
  if (!password) return null;
  const pct = Math.round((score / 5) * 100);
  return (
    <div className="space-y-1">
      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
        <div
          className={cn("h-full rounded-full transition-all duration-300", barColor)}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className={cn("text-xs font-medium", color)}>{label}</p>
    </div>
  );
}

// ── Tabs ──────────────────────────────────────────────────────────────────────

type Tab = "profile" | "security";

const TABS: { key: Tab; label: string; icon: typeof User }[] = [
  { key: "profile",  label: "Profile",  icon: User  },
  { key: "security", label: "Security", icon: Lock  },
];

// ── Main page ─────────────────────────────────────────────────────────────────

export default function PortalSettings() {
  const { user, logout, updateUser } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { isDark, toggleDark } = useDarkMode();

  const [tab, setTab] = useState<Tab>("profile");

  // Profile
  const [name, setName] = useState(user?.name ?? "");
  const [jobTitle, setJobTitle] = useState((user as any)?.jobTitle ?? "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  // Password
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPw, setSavingPw] = useState(false);

  // Revoke sessions
  const [revoking, setRevoking] = useState(false);
  const [showRevokeConfirm, setShowRevokeConfirm] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name ?? "");
      setJobTitle((user as any).jobTitle ?? "");
    }
  }, [user]);

  const handleLogout = () => { logout(); setLocation("/portal/login"); };

  // ── Save profile ────────────────────────────────────────────────────────────

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { toast({ title: "Name is required", variant: "destructive" }); return; }
    setSavingProfile(true);
    try {
      const updated = await apiFetch<any>("/users/me/profile", null, {
        method: "PATCH",
        body: JSON.stringify({ name: name.trim(), jobTitle: jobTitle.trim() }),
      });
      updateUser({ name: updated.name, ...(updated.jobTitle ? { jobTitle: updated.jobTitle } : {}) } as any);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 3000);
      toast({ title: "Profile updated" });
    } catch (err: any) {
      toast({ title: "Could not update profile", description: err.message, variant: "destructive" });
    } finally {
      setSavingProfile(false);
    }
  };

  // ── Change password ─────────────────────────────────────────────────────────

  const pwStrength = scorePassword(newPw);
  const pwMatch = newPw === confirmPw;

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPw) { toast({ title: "Enter your current password", variant: "destructive" }); return; }
    if (newPw.length < 8) { toast({ title: "Password must be at least 8 characters", variant: "destructive" }); return; }
    if (!pwMatch) { toast({ title: "New passwords do not match", variant: "destructive" }); return; }
    if (pwStrength.score < 2) { toast({ title: "Password is too weak", description: "Use at least 8 characters with a mix of letters and numbers.", variant: "destructive" }); return; }
    setSavingPw(true);
    try {
      await apiFetch("/users/change-password", null, {
        method: "POST",
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      setCurrentPw(""); setNewPw(""); setConfirmPw("");
      toast({ title: "Password changed", description: "Your new password is active." });
    } catch (err: any) {
      const msg = err.message?.toLowerCase?.();
      toast({
        title: "Could not change password",
        description: msg?.includes("incorrect") ? "Your current password is incorrect." : err.message,
        variant: "destructive",
      });
    } finally {
      setSavingPw(false);
    }
  };

  // ── Revoke all sessions ─────────────────────────────────────────────────────

  const handleRevokeAll = async () => {
    setRevoking(true);
    try {
      await apiFetch("/auth/revoke-all-sessions", null, { method: "POST" });
      toast({ title: "Signed out everywhere", description: "All active sessions have been ended." });
      logout();
      setLocation("/portal/login");
    } catch {
      toast({ title: "Something went wrong", variant: "destructive" });
    } finally {
      setRevoking(false);
      setShowRevokeConfirm(false);
    }
  };

  const firstName = user?.name?.split(" ")[0] ?? "there";
  const memberSince = user?.createdAt ? new Date(user.createdAt as any).toLocaleDateString("en-GB", { year: "numeric", month: "long" }) : null;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card sticky top-0 z-40">
        <div className="flex items-center h-14 px-4 gap-4 max-w-4xl mx-auto">
          <button
            onClick={() => setLocation("/portal")}
            className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors text-sm"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Portal</span>
          </button>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2">
            <div className="hidden sm:block shrink-0">
              <Logo className="h-5 w-auto object-contain" />
            </div>
            <span className="text-muted-foreground text-sm">Account Settings</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="ghost" size="sm"
              onClick={toggleDark}
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="text-muted-foreground hover:text-foreground"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button variant="ghost" size="sm" onClick={handleLogout} title="Sign out">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 md:py-10">
        {/* Page title */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold tracking-tight">Account Settings</h1>
          <p className="text-muted-foreground text-sm mt-1">Manage your profile, password, and security preferences.</p>
        </div>

        <div className="flex flex-col md:flex-row gap-8">
          {/* Sidebar nav */}
          <nav className="md:w-52 shrink-0">
            <ul className="flex md:flex-col gap-1 flex-wrap">
              {TABS.map(({ key, label, icon: Icon }) => (
                <li key={key}>
                  <button
                    onClick={() => setTab(key)}
                    className={cn(
                      "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors text-left",
                      tab === key
                        ? "bg-primary/8 text-primary"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {label}
                  </button>
                </li>
              ))}
            </ul>

            {/* Identity card */}
            <div className="mt-6 rounded-xl border bg-muted/30 p-4 space-y-3 hidden md:block">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                <span className="text-primary font-bold text-sm">
                  {user?.name?.split(" ").map(p => p[0]).join("").toUpperCase().slice(0, 2) ?? "?"}
                </span>
              </div>
              <div>
                <p className="text-sm font-semibold truncate">{user?.name ?? "—"}</p>
                <p className="text-xs text-muted-foreground truncate">{user?.email ?? "—"}</p>
                {memberSince && <p className="text-xs text-muted-foreground mt-1">Member since {memberSince}</p>}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Shield className="h-3 w-3 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">Secure session</span>
              </div>
            </div>
          </nav>

          {/* Content */}
          <div className="flex-1 min-w-0 space-y-6">

            {/* ── PROFILE TAB ──────────────────────────────────────────────── */}
            {tab === "profile" && (
              <section className="rounded-xl border bg-card">
                <div className="px-6 py-5 border-b">
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-base font-semibold">Profile Information</h2>
                  </div>
                  <p className="text-sm text-muted-foreground mt-0.5">Update your name and job title visible to your consultant.</p>
                </div>

                <form onSubmit={handleSaveProfile} className="px-6 py-6 space-y-5">
                  {/* Email — read-only */}
                  <div className="space-y-1.5">
                    <Label className="text-sm font-medium flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                      Email address
                      <span className="ml-1 text-xs text-muted-foreground font-normal">(cannot be changed)</span>
                    </Label>
                    <Input
                      value={user?.email ?? ""}
                      readOnly
                      disabled
                      className="bg-muted/50 text-muted-foreground cursor-not-allowed"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="name" className="text-sm font-medium">
                      Full name <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="name"
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="Your full name"
                      maxLength={100}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="jobTitle" className="text-sm font-medium flex items-center gap-1.5">
                      <Briefcase className="h-3.5 w-3.5 text-muted-foreground" />
                      Job title
                      <span className="ml-1 text-xs text-muted-foreground font-normal">(optional)</span>
                    </Label>
                    <Input
                      id="jobTitle"
                      value={jobTitle}
                      onChange={e => setJobTitle(e.target.value)}
                      placeholder="e.g. Head of Operations"
                      maxLength={100}
                    />
                  </div>

                  <div className="pt-1 flex items-center gap-3">
                    <Button type="submit" disabled={savingProfile || !name.trim()} className="gap-2">
                      {savingProfile
                        ? <><Loader2 className="h-4 w-4 animate-spin" />Saving…</>
                        : profileSaved
                          ? <><CheckCircle2 className="h-4 w-4 text-emerald-500" />Saved</>
                          : "Save changes"
                      }
                    </Button>
                    {profileSaved && (
                      <p className="text-sm text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5" />Profile updated
                      </p>
                    )}
                  </div>
                </form>
              </section>
            )}

            {/* ── SECURITY TAB ─────────────────────────────────────────────── */}
            {tab === "security" && (
              <div className="space-y-6">
                {/* Change password card */}
                <section className="rounded-xl border bg-card">
                  <div className="px-6 py-5 border-b">
                    <div className="flex items-center gap-2">
                      <Lock className="h-4 w-4 text-muted-foreground" />
                      <h2 className="text-base font-semibold">Change Password</h2>
                    </div>
                    <p className="text-sm text-muted-foreground mt-0.5">Choose a strong, unique password. At least 8 characters with a mix of letters, numbers and symbols.</p>
                  </div>

                  <form onSubmit={handleChangePassword} className="px-6 py-6 space-y-5" autoComplete="off">
                    {/* Current password */}
                    <div className="space-y-1.5">
                      <Label htmlFor="current-pw" className="text-sm font-medium">Current password</Label>
                      <div className="relative">
                        <Input
                          id="current-pw"
                          type={showCurrent ? "text" : "password"}
                          value={currentPw}
                          onChange={e => setCurrentPw(e.target.value)}
                          placeholder="Your current password"
                          autoComplete="current-password"
                          required
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrent(v => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                          tabIndex={-1}
                        >
                          {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    {/* New password */}
                    <div className="space-y-1.5">
                      <Label htmlFor="new-pw" className="text-sm font-medium">New password</Label>
                      <div className="relative">
                        <Input
                          id="new-pw"
                          type={showNew ? "text" : "password"}
                          value={newPw}
                          onChange={e => setNewPw(e.target.value)}
                          placeholder="At least 8 characters"
                          autoComplete="new-password"
                          required
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNew(v => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                          tabIndex={-1}
                        >
                          {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {newPw && <PasswordStrengthBar password={newPw} />}
                    </div>

                    {/* Confirm password */}
                    <div className="space-y-1.5">
                      <Label htmlFor="confirm-pw" className="text-sm font-medium">Confirm new password</Label>
                      <div className="relative">
                        <Input
                          id="confirm-pw"
                          type={showConfirm ? "text" : "password"}
                          value={confirmPw}
                          onChange={e => setConfirmPw(e.target.value)}
                          placeholder="Repeat your new password"
                          autoComplete="new-password"
                          required
                          className={cn("pr-10", confirmPw && !pwMatch && "border-red-400 focus-visible:ring-red-300")}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirm(v => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                          tabIndex={-1}
                        >
                          {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {confirmPw && !pwMatch && (
                        <p className="text-xs text-red-500 flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3" />Passwords do not match
                        </p>
                      )}
                      {confirmPw && pwMatch && newPw && (
                        <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Check className="h-3 w-3" />Passwords match
                        </p>
                      )}
                    </div>

                    <Button
                      type="submit"
                      disabled={savingPw || !currentPw || !newPw || !confirmPw || !pwMatch || newPw.length < 8}
                      className="gap-2"
                    >
                      {savingPw
                        ? <><Loader2 className="h-4 w-4 animate-spin" />Updating…</>
                        : "Update password"
                      }
                    </Button>
                  </form>
                </section>

                {/* Sessions card */}
                <section className="rounded-xl border bg-card">
                  <div className="px-6 py-5 border-b">
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4 text-muted-foreground" />
                      <h2 className="text-base font-semibold">Active Sessions</h2>
                    </div>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      Sign out from all devices where you're currently logged in. Use this if you've lost a device or suspect your account has been accessed without permission.
                    </p>
                  </div>

                  <div className="px-6 py-6 space-y-4">
                    {/* Current session info */}
                    <div className="flex items-start gap-3 rounded-lg border bg-emerald-50/50 dark:bg-emerald-500/5 border-emerald-200 dark:border-emerald-500/20 px-4 py-3">
                      <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0 mt-1.5 animate-pulse" />
                      <div>
                        <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300">This device — active session</p>
                        <p className="text-xs text-emerald-700/70 dark:text-emerald-400/70 mt-0.5">{user?.email}</p>
                      </div>
                    </div>

                    {/* Revoke all action */}
                    {!showRevokeConfirm ? (
                      <Button
                        variant="outline"
                        onClick={() => setShowRevokeConfirm(true)}
                        className="gap-2 text-red-600 border-red-200 hover:bg-red-50 dark:hover:bg-red-500/10 hover:border-red-300"
                      >
                        <LogOut className="h-4 w-4" />
                        Sign out of all devices
                      </Button>
                    ) : (
                      <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50/50 dark:bg-red-500/5 px-4 py-4 space-y-3">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-red-700 dark:text-red-400">Are you sure?</p>
                            <p className="text-xs text-red-600/70 dark:text-red-400/60 mt-0.5">
                              This will end <strong>all active sessions</strong> immediately, including this one. You'll need to sign in again on every device.
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1.5 text-red-600 border-red-300 hover:bg-red-50"
                            onClick={handleRevokeAll}
                            disabled={revoking}
                          >
                            {revoking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
                            Yes, sign out everywhere
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setShowRevokeConfirm(false)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            )}

          </div>
        </div>
      </main>

      <LegalFooter />
    </div>
  );
}
