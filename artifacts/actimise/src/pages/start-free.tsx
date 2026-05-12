import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Loader2, CheckCircle2, ArrowRight, ArrowLeft, Sparkles, Shield, BarChart3, MessageSquare, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { apiUrl, fetchWithTimeout, isAbortError, PUBLIC_FORM_TIMEOUT_MESSAGE } from "@/lib/api";

interface FormData {
  name: string;
  email: string;
  companyName: string;
  role: string;
}

const ROLES = [
  "CEO / MD",
  "COO / Operations Director",
  "Head of Compliance",
  "Head of Finance",
  "Process / Quality Manager",
  "IT / Technology Lead",
  "Consultant (external)",
  "Other",
];

const STEPS = ["Your name", "Email address", "Organisation", "Your role"];

const FEATURES = [
  { icon: MessageSquare, title: "AI discovery interview", desc: "15–20 minute guided conversation with Alex, your AI consultant" },
  { icon: BarChart3, title: "Process health score", desc: "Instant 0–100 score showing how mature and well-defined your process is" },
  { icon: AlertCircle, title: "Gap analysis", desc: "Specific gaps identified in your process — ownership, data, regulatory exposure" },
  { icon: Shield, title: "FCA-compliant framework", desc: "Built specifically for UK financial services firms" },
];

export default function StartFreePage() {
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormData>({ name: "", email: "", companyName: "", role: "" });
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const update = (field: keyof FormData, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setFieldError(null);
  };

  const validateStep = (): string | null => {
    if (step === 0 && !form.name.trim()) return "Please enter your name.";
    if (step === 1) {
      if (!form.email.trim()) return "Please enter your email address.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return "Please enter a valid email address.";
    }
    if (step === 2 && !form.companyName.trim()) return "Please enter your organisation name.";
    if (step === 3 && !form.role) return "Please select your role.";
    return null;
  };

  const handleNext = () => {
    const err = validateStep();
    if (err) { setFieldError(err); return; }
    if (step < 3) { setStep(s => s + 1); }
    else { handleSubmit(); }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setFieldError(null);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        companyName: form.companyName.trim(),
        role: form.role.trim(),
      };
      const res = await fetchWithTimeout(apiUrl("/trial/start"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setFieldError(body.error ?? "An account already exists for this email. Sign in, reset your password, or contact info@actimise.co.uk.");
        setStep(1);
        return;
      }
      if (!res.ok) {
        const fieldErrors = body.fieldErrors as Partial<Record<keyof FormData, string[]>> | undefined;
        const firstField = fieldErrors && (Object.keys(fieldErrors) as (keyof FormData)[]).find(key => fieldErrors[key]?.[0]);
        if (firstField) {
          const stepByField: Record<keyof FormData, number> = { name: 0, email: 1, companyName: 2, role: 3 };
          setStep(stepByField[firstField]);
          setFieldError(fieldErrors[firstField]?.[0] ?? body.error ?? "Please check this field.");
          return;
        }
        throw new Error(body.error ?? `Server error (${res.status})`);
      }
      setDone(true);
    } catch (err: any) {
      toast({
        title: "Something went wrong",
        description: isAbortError(err) ? PUBLIC_FORM_TIMEOUT_MESSAGE : err.message,
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleNext();
  };

  if (done) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md text-center space-y-6">
          <div className="h-20 w-20 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center mx-auto">
            <CheckCircle2 className="h-10 w-10 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Request received, {form.name.split(" ")[0]}.</h1>
            <p className="text-slate-300 mt-2 leading-relaxed">
              We have your free trial request for <span className="text-white font-medium">{form.companyName}</span>. An Actimise admin will review it and send your secure invitation link to <span className="text-white font-medium">{form.email}</span>.
            </p>
          </div>
          <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 text-left space-y-3">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">What happens next</p>
            {[ 
              "We review the request and create your trial workspace",
              "You receive an invitation link to set your own password",
              "You enter the client portal and start your process discovery",
              "Your consultant can then review and release the diagnostic outputs",
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-3">
                <span className="h-5 w-5 rounded-full bg-blue-500/20 border border-blue-500/30 text-blue-400 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
                <p className="text-sm text-slate-300">{item}</p>
              </div>
            ))}
          </div>
          <a
            href="/"
            className="inline-flex items-center justify-center gap-2 w-full px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
          >
            Go to login
          </a>
          <p className="text-xs text-slate-500">Need help? Contact us at <a href="mailto:info@actimise.co.uk" className="text-blue-400 hover:underline">info@actimise.co.uk</a></p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid lg:grid-cols-2 gap-8 items-center">

        {/* Left: branding + features */}
        <div className="hidden lg:block space-y-8">
          <div>
            <div className="flex items-center gap-2 mb-6">
              <div className="h-8 w-8 rounded-lg bg-blue-500 flex items-center justify-center">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
              <span className="text-white font-bold text-lg">Actimise</span>
            </div>
            <h1 className="text-3xl font-bold text-white leading-tight">
              Get your free<br />process health score
            </h1>
            <p className="text-slate-400 mt-3 leading-relaxed">
              Request a guided process diagnostic workspace. Once approved, you can complete discovery and receive a reviewed process health score — no credit card, no commitment.
            </p>
          </div>
          <div className="space-y-4">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="flex items-start gap-3">
                <div className="h-8 w-8 rounded-lg bg-blue-500/15 border border-blue-500/20 flex items-center justify-center shrink-0">
                  <Icon className="h-4 w-4 text-blue-400" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{title}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{desc}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            By continuing you agree to our Terms of Service and Privacy Policy. Your data is processed in accordance with UK GDPR.
          </p>
        </div>

        {/* Right: step wizard */}
        <div>
          <Card className="border-slate-700 bg-slate-800/80 backdrop-blur-sm shadow-2xl">
            <CardContent className="p-6 space-y-6">

              {/* Progress dots */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  {STEPS.map((_, i) => (
                    <div
                      key={i}
                      className={cn(
                        "h-1.5 rounded-full transition-all duration-300 flex-1",
                        i <= step ? "bg-blue-500" : "bg-slate-600"
                      )}
                    />
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">Step {step + 1} of {STEPS.length}</p>
              </div>

              {/* Step label */}
              <div>
                <h2 className="text-lg font-bold text-white">{STEPS[step]}</h2>
              </div>

              {/* Step content */}
              {step === 0 && (
                <div className="space-y-1.5">
                  <Label className="text-slate-300 text-sm">Full name</Label>
                  <Input
                    autoFocus
                    value={form.name}
                    onChange={e => update("name", e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. Jane Smith"
                    className="bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 focus:border-blue-500"
                  />
                </div>
              )}

              {step === 1 && (
                <div className="space-y-1.5">
                  <Label className="text-slate-300 text-sm">Work email address</Label>
                  <Input
                    autoFocus
                    type="email"
                    value={form.email}
                    onChange={e => update("email", e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="jane@yourcompany.co.uk"
                    className="bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 focus:border-blue-500"
                  />
                </div>
              )}

              {step === 2 && (
                <div className="space-y-1.5">
                  <Label className="text-slate-300 text-sm">Organisation name</Label>
                  <Input
                    autoFocus
                    value={form.companyName}
                    onChange={e => update("companyName", e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. Horizon Financial Ltd"
                    className="bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 focus:border-blue-500"
                  />
                </div>
              )}

              {step === 3 && (
                <div className="space-y-2">
                  <Label className="text-slate-300 text-sm">Your role</Label>
                  <div className="grid grid-cols-1 gap-2">
                    {ROLES.map(role => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => update("role", role)}
                        className={cn(
                          "w-full text-left px-3 py-2.5 rounded-lg border text-sm transition-all",
                          form.role === role
                            ? "border-blue-500 bg-blue-500/15 text-white font-medium"
                            : "border-slate-600 bg-slate-700/50 text-slate-300 hover:border-slate-500 hover:text-white"
                        )}
                      >
                        {role}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Validation error */}
              {fieldError && (
                <p className="text-sm text-red-400 -mt-2">{fieldError}</p>
              )}

              {/* Navigation */}
              <div className="flex gap-3 pt-1">
                {step > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="flex-none text-slate-400 hover:text-white hover:bg-slate-700 gap-1.5"
                    onClick={() => { setStep(s => s - 1); setFieldError(null); }}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={handleNext}
                  disabled={submitting}
                  className="flex-1 gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  {submitting ? (
                    <><Loader2 className="h-4 w-4 animate-spin" />Sending request...</>
                  ) : step < 3 ? (
                    <>Continue <ArrowRight className="h-4 w-4" /></>
                  ) : (
                    <>Request free trial <Sparkles className="h-4 w-4" /></>
                  )}
                </Button>
              </div>

              {/* Mobile legal */}
              <p className="text-[10px] text-slate-600 lg:hidden text-center">
                No credit card required · UK GDPR compliant · Cancel anytime
              </p>
            </CardContent>
          </Card>

          {/* Mobile: already have an account */}
          <p className="text-center text-sm text-slate-500 mt-4">
            Already have an account?{" "}
            <a href="/" className="text-blue-400 hover:text-blue-300 hover:underline">Sign in</a>
          </p>
        </div>
      </div>
    </div>
  );
}
