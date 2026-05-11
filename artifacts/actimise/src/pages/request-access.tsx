import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { CheckCircle2, Loader2, ArrowLeft, Zap } from "lucide-react";
import { useLocation } from "wouter";
import { apiUrl, fetchWithTimeout, isAbortError, PUBLIC_FORM_TIMEOUT_MESSAGE } from "@/lib/api";

export default function RequestAccessPage() {
  const [, setLocation] = useLocation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !email.trim() || !company.trim() || !jobTitle.trim()) {
      setError("Please fill in all required fields.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetchWithTimeout(apiUrl("/access-requests"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: name.trim(), email: email.trim().toLowerCase(), company: company.trim(), jobTitle: jobTitle.trim(), message: message.trim() || undefined }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Something went wrong.");
      }
      setDone(true);
    } catch (err: any) {
      setError(isAbortError(err) ? PUBLIC_FORM_TIMEOUT_MESSAGE : err.message ?? "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      {/* Header */}
      <header className="border-b border-white/10 bg-slate-950">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
              <span className="text-primary-foreground font-bold text-sm">A</span>
            </div>
            <span className="font-semibold text-base tracking-tight">Actimise</span>
          </div>
          <button
            onClick={() => setLocation("/portal/login")}
            className="text-sm text-white/50 hover:text-white/80 transition-colors flex items-center gap-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
          </button>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-lg">
          {done ? (
            <div className="text-center py-10">
              <div className="w-16 h-16 rounded-full bg-green-500/20 border border-green-500/30 flex items-center justify-center mx-auto mb-6">
                <CheckCircle2 className="h-8 w-8 text-green-400" />
              </div>
              <h2 className="text-2xl font-semibold mb-3">Request received</h2>
              <p className="text-white/50 mb-8 leading-relaxed">
                Thanks, <strong className="text-white/80">{name.split(" ")[0]}</strong>. We'll review your request and be in touch at <strong className="text-white/80">{email}</strong> within 1–2 business days.
              </p>
              <button
                onClick={() => setLocation("/portal/login")}
                className="text-sm text-primary hover:text-primary/80 transition-colors"
              >
                Back to sign in
              </button>
            </div>
          ) : (
            <>
              <div className="mb-8">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary/80 bg-primary/10 border border-primary/20 px-3 py-1 rounded-full mb-4">
                  <Zap className="h-3 w-3" /> Request access
                </div>
                <h1 className="text-3xl font-bold tracking-tight mb-2">Get started with Actimise</h1>
                <p className="text-white/50 text-sm leading-relaxed">
                  Fill in the form below and we'll review your request. If you've been invited, use the link in your invitation email instead.
                </p>
              </div>

              <Card className="bg-white/5 border-white/10 text-white">
                <CardContent className="p-6">
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-white/70 text-xs">Full name <span className="text-red-400">*</span></Label>
                        <Input
                          value={name}
                          onChange={e => setName(e.target.value)}
                          placeholder="Jane Smith"
                          className="bg-white/5 border-white/15 text-white placeholder:text-white/30 focus-visible:border-primary/50"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-white/70 text-xs">Work email <span className="text-red-400">*</span></Label>
                        <Input
                          type="email"
                          value={email}
                          onChange={e => setEmail(e.target.value)}
                          placeholder="jane@company.com"
                          className="bg-white/5 border-white/15 text-white placeholder:text-white/30 focus-visible:border-primary/50"
                          required
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-white/70 text-xs">Company <span className="text-red-400">*</span></Label>
                        <Input
                          value={company}
                          onChange={e => setCompany(e.target.value)}
                          placeholder="Acme Ltd"
                          className="bg-white/5 border-white/15 text-white placeholder:text-white/30 focus-visible:border-primary/50"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-white/70 text-xs">Job title <span className="text-red-400">*</span></Label>
                        <Input
                          value={jobTitle}
                          onChange={e => setJobTitle(e.target.value)}
                          placeholder="Operations Director"
                          className="bg-white/5 border-white/15 text-white placeholder:text-white/30 focus-visible:border-primary/50"
                          required
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-white/70 text-xs">Message (optional)</Label>
                      <Textarea
                        value={message}
                        onChange={e => setMessage(e.target.value)}
                        placeholder="Tell us a bit about the process you'd like to improve and what you're hoping to achieve…"
                        className="bg-white/5 border-white/15 text-white placeholder:text-white/30 focus-visible:border-primary/50 resize-none h-24"
                      />
                    </div>

                    {error && (
                      <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                        {error}
                      </p>
                    )}

                    <Button
                      type="submit"
                      disabled={submitting}
                      className="w-full h-11 font-semibold"
                    >
                      {submitting ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Submitting…</> : "Send request"}
                    </Button>

                    <p className="text-center text-xs text-white/30">
                      We typically respond within 1–2 business days.
                    </p>
                  </form>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
