import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { CheckCircle2, ChevronRight, ChevronLeft, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const BRAND_NAVY = "hsl(217 57% 12%)";
const BRAND_YELLOW = "#ffd427";

const SECTORS = [
  "Accounting & Finance", "Agriculture", "Construction", "Education",
  "Energy & Utilities", "Financial Services", "Government & Public Sector",
  "Healthcare & Life Sciences", "Hospitality & Tourism", "Insurance",
  "Legal", "Logistics & Supply Chain", "Manufacturing", "Media & Entertainment",
  "Non-profit", "Professional Services", "Real Estate", "Retail",
  "Technology", "Telecoms", "Transport", "Other",
];

const ORG_SIZES = [
  "1–10 employees", "11–50 employees", "51–200 employees",
  "201–500 employees", "501–1,000 employees", "1,000+ employees",
];

const URGENCY_OPTIONS = [
  { value: "immediate", label: "Immediate — this needs fixing now" },
  { value: "this_quarter", label: "This quarter — priority for next 3 months" },
  { value: "this_year", label: "This year — exploring and planning" },
];

const STEPS = ["Your Organisation", "The Process", "Contact", "Confirm"];

export default function StartPage() {
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    // Step 1
    company: "", sector: "", companySize: "", country: "",
    // Step 2
    targetProcess: "", problemStatement: "", urgency: "",
    // Step 3
    name: "", jobTitle: "", email: "", phone: "",
    // Step 4
    consentGiven: false,
  });

  const set = (field: string, value: string | boolean) => setForm(f => ({ ...f, [field]: value }));

  const canNext = () => {
    if (step === 0) return !!(form.company.trim() && form.sector && form.companySize);
    if (step === 1) return !!(form.targetProcess.trim() && form.problemStatement.trim() && form.urgency);
    if (step === 2) return !!(form.name.trim() && form.jobTitle.trim() && form.email.trim());
    return form.consentGiven;
  };

  const handleSubmit = async () => {
    if (!canNext()) return;
    setSubmitting(true);
    try {
      await apiFetch("/intake", null, {
        method: "POST",
        body: JSON.stringify({ ...form }),
      });
      setSubmitted(true);
    } catch (err: any) {
      toast({ title: "Submission failed", description: err.message ?? "Please try again.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6" style={{ background: BRAND_NAVY }}>
        <div className="max-w-md w-full bg-white rounded-2xl shadow-2xl p-8 text-center space-y-4">
          <div className="mx-auto h-16 w-16 rounded-full flex items-center justify-center" style={{ background: BRAND_YELLOW }}>
            <CheckCircle2 className="h-8 w-8" style={{ color: BRAND_NAVY }} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Thank you!</h1>
          <p className="text-slate-600 leading-relaxed">
            We've received your request and will be in touch within 1 business day to schedule your first session.
          </p>
          <p className="text-slate-500 text-sm">
            Check your email for a confirmation from info@actimise.co.uk.
          </p>
          <a
            href="/portal/login"
            className="inline-block mt-2 text-sm font-medium underline"
            style={{ color: BRAND_NAVY }}
          >
            Already have an account? Sign in
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: BRAND_NAVY }}>
      {/* Header */}
      <div className="px-6 py-5 flex items-center gap-3">
        <img src="/actimise-logo.png" alt="Actimise" className="h-8 w-auto object-contain" />
      </div>

      {/* Form card */}
      <div className="flex-1 flex items-center justify-center px-4 pb-12">
        <div className="w-full max-w-lg">
          {/* Progress */}
          <div className="flex items-center gap-2 mb-6">
            {STEPS.map((s, i) => (
              <div key={i} className="flex items-center gap-2 flex-1">
                <div className={cn(
                  "h-2 flex-1 rounded-full transition-all",
                  i <= step ? "bg-yellow-400" : "bg-white/20"
                )} />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1 mb-6">
            {STEPS.map((s, i) => (
              <span key={i} className={cn(
                "text-xs flex-1 text-center",
                i === step ? "text-yellow-400 font-semibold" : "text-white/40"
              )}>
                {s}
              </span>
            ))}
          </div>

          <div className="bg-white rounded-2xl shadow-2xl p-8 space-y-5">
            {step === 0 && (
              <>
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Tell us about your organisation</h1>
                  <p className="text-sm text-slate-500 mt-1">This helps us match you with the right expertise</p>
                </div>
                <div className="space-y-4">
                  <div>
                    <Label>Company name *</Label>
                    <Input className="mt-1 bg-white text-slate-900 border-slate-200 placeholder:text-slate-400" placeholder="e.g. Meridian Financial" value={form.company} onChange={e => set("company", e.target.value)} />
                  </div>
                  <div>
                    <Label>Sector *</Label>
                    <Select value={form.sector} onValueChange={v => set("sector", v)}>
                      <SelectTrigger className="mt-1 bg-white text-slate-900 border-slate-200"><SelectValue placeholder="Select your sector..." /></SelectTrigger>
                      <SelectContent>{SECTORS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Company size *</Label>
                      <Select value={form.companySize} onValueChange={v => set("companySize", v)}>
                        <SelectTrigger className="mt-1 bg-white text-slate-900 border-slate-200"><SelectValue placeholder="Size..." /></SelectTrigger>
                        <SelectContent>{ORG_SIZES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Country</Label>
                      <Input className="mt-1 bg-white text-slate-900 border-slate-200 placeholder:text-slate-400" placeholder="e.g. United Kingdom" value={form.country} onChange={e => set("country", e.target.value)} />
                    </div>
                  </div>
                </div>
              </>
            )}

            {step === 1 && (
              <>
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Tell us about the process</h1>
                  <p className="text-sm text-slate-500 mt-1">What are you looking to improve?</p>
                </div>
                <div className="space-y-4">
                  <div>
                    <Label>What process do you want to improve? *</Label>
                    <Input className="mt-1 bg-white text-slate-900 border-slate-200 placeholder:text-slate-400" placeholder="e.g. Client onboarding, invoice processing, customer complaint handling" value={form.targetProcess} onChange={e => set("targetProcess", e.target.value)} />
                  </div>
                  <div>
                    <Label>What's the main problem? *</Label>
                    <Textarea className="mt-1 bg-white text-slate-900 border-slate-200 placeholder:text-slate-400" placeholder="Describe what's going wrong, what impact it's having, and what a good outcome would look like..." rows={4} value={form.problemStatement} onChange={e => set("problemStatement", e.target.value)} />
                  </div>
                  <div>
                    <Label>How urgent is this? *</Label>
                    <Select value={form.urgency} onValueChange={v => set("urgency", v)}>
                      <SelectTrigger className="mt-1 bg-white text-slate-900 border-slate-200"><SelectValue placeholder="Select urgency..." /></SelectTrigger>
                      <SelectContent>{URGENCY_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Your contact details</h1>
                  <p className="text-sm text-slate-500 mt-1">Who should we get in touch with?</p>
                </div>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Full name *</Label>
                      <Input className="mt-1 bg-white text-slate-900 border-slate-200 placeholder:text-slate-400" placeholder="Your name" value={form.name} onChange={e => set("name", e.target.value)} />
                    </div>
                    <div>
                      <Label>Job title *</Label>
                      <Input className="mt-1 bg-white text-slate-900 border-slate-200 placeholder:text-slate-400" placeholder="e.g. Operations Director" value={form.jobTitle} onChange={e => set("jobTitle", e.target.value)} />
                    </div>
                  </div>
                  <div>
                    <Label>Work email *</Label>
                    <Input className="mt-1 bg-white text-slate-900 border-slate-200 placeholder:text-slate-400" type="email" placeholder="your@company.com" value={form.email} onChange={e => set("email", e.target.value)} />
                  </div>
                  <div>
                    <Label>Phone number <span className="text-slate-400">(optional)</span></Label>
                    <Input className="mt-1 bg-white text-slate-900 border-slate-200 placeholder:text-slate-400" type="tel" placeholder="+44 20 1234 5678" value={form.phone} onChange={e => set("phone", e.target.value)} />
                  </div>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Almost done</h1>
                  <p className="text-sm text-slate-500 mt-1">Review your details and confirm</p>
                </div>
                <div className="space-y-2 text-sm rounded-xl bg-slate-50 border p-4">
                  <div className="flex justify-between"><span className="text-slate-500">Company</span><span className="font-medium">{form.company}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Sector</span><span className="font-medium">{form.sector}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Process</span><span className="font-medium max-w-[60%] text-right">{form.targetProcess}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Contact</span><span className="font-medium">{form.name}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Email</span><span className="font-medium">{form.email}</span></div>
                </div>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-yellow-400"
                    checked={form.consentGiven}
                    onChange={e => set("consentGiven", e.target.checked)}
                  />
                  <span className="text-sm text-slate-600 leading-relaxed">
                    I agree to Actimise's{" "}
                    <a href="#" className="underline text-slate-800">Terms of Service</a> and{" "}
                    <a href="#" className="underline text-slate-800">Privacy Policy</a>. I understand that my data will be used to scope and deliver a process improvement programme.
                  </span>
                </label>
              </>
            )}

            <div className="flex justify-between pt-2">
              {step > 0 ? (
                <Button variant="outline" onClick={() => setStep(s => s - 1)}>
                  <ChevronLeft className="h-4 w-4 mr-1" />Back
                </Button>
              ) : (
                <a href="/portal/login" className="text-sm text-slate-500 hover:text-slate-700 underline self-center">
                  Already have an account?
                </a>
              )}
              {step < 3 ? (
                <Button disabled={!canNext()} onClick={() => setStep(s => s + 1)} style={{ background: BRAND_YELLOW, color: BRAND_NAVY }}>
                  Next<ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              ) : (
                <Button disabled={!canNext() || submitting} onClick={handleSubmit} style={{ background: BRAND_YELLOW, color: BRAND_NAVY }}>
                  {submitting ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Submitting…</> : <>Start My Process Review<ChevronRight className="h-4 w-4 ml-1" /></>}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
