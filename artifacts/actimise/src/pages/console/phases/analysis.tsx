import { useState, useEffect } from "react";
import { useGetAnalysis, useGetEngagement, useGetProcessSteps } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { PhaseClientVisibilityPanel } from "@/components/PhaseClientVisibilityPanel";
import { SmartNextStep } from "@/components/SmartNextStep";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { StalenessAlert } from "@/components/StalenessAlert";
import { MarkdownContent } from "@/components/MarkdownContent";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useAnalytics } from "@/hooks/use-analytics";
import { apiFetch, ApiError } from "@/lib/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Play, ChevronRight, AlertTriangle, TrendingDown, Zap, CheckCircle2,
  HelpCircle, Target, Layers, ArrowRight, Info, Eye, EyeOff, AlertCircle,
  Link2, Unlink, Database, FileText, User, Search, ChevronDown, ChevronUp,
  Loader2, Tag, GitMerge, LayoutList, Clock, Activity, Route, ArrowUpDown,
  Repeat, Settings, ShieldCheck, XCircle, BarChart3, Users, Copy, Send, BookOpen, Pencil, X, Plus, Minus, RotateCcw, ExternalLink
} from "lucide-react";
import { TraceabilityChainPanel } from "@/components/TraceabilityChainPanel";
import { AnnotationButton } from "@/components/AnnotationButton";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { ConsultantAssistPanel } from "@/components/ConsultantAssistPanel";

interface Props { params: { engId: string } }

function ConfidencePill({ level }: { level: "high" | "medium" | "low" }) {
  const config = {
    high:   { label: "High confidence", icon: CheckCircle2, color: "text-green-600",  bg: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30" },
    medium: { label: "Partially evidenced", icon: HelpCircle, color: "text-amber-600", bg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" },
    low:    { label: "Needs validation", icon: AlertTriangle, color: "text-red-500",   bg: "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30" },
  }[level];
  const Icon = config.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border", config.bg, config.color)}>
      <Icon className="h-3 w-3" />
      {config.label}
    </span>
  );
}

function SeverityBadge({ severity }: { severity?: string | null }) {
  if (!severity) return null;
  const config: Record<string, { label: string; color: string }> = {
    critical: { label: "Critical", color: "bg-red-600 text-white" },
    high:     { label: "High",     color: "bg-orange-500 text-white" },
    medium:   { label: "Medium",   color: "bg-yellow-500 text-white" },
    low:      { label: "Low",      color: "bg-slate-400 text-white" },
  };
  const c = config[severity.toLowerCase()] ?? { label: severity, color: "bg-slate-300 text-slate-800" };
  return (
    <span className={cn("inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide", c.color)}>
      {c.label}
    </span>
  );
}

function EvidenceLevelPill({ confidenceLevel }: { confidenceLevel?: string | null }) {
  if (!confidenceLevel) return null;
  const config: Record<string, { label: string; icon: any; color: string; bg: string }> = {
    proven:     { label: "Proven",     icon: CheckCircle2,  color: "text-green-700 dark:text-green-400",  bg: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30" },
    likely:     { label: "Likely",     icon: HelpCircle,    color: "text-amber-700 dark:text-amber-400",  bg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" },
    hypothesis: { label: "Hypothesis", icon: AlertTriangle, color: "text-red-600 dark:text-red-400",      bg: "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30" },
  };
  const c = config[confidenceLevel.toLowerCase()] ?? config.hypothesis;
  const Icon = c.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border", c.bg, c.color)}>
      <Icon className="h-3 w-3" />
      {c.label}
    </span>
  );
}

// ── Visual 5-Whys Chain Renderer ─────────────────────────────────────────────
function WhyChainRenderer({ whyChain }: { whyChain: string }) {
  const lines = whyChain
    .split(/\n/)
    .map(l => l.trim())
    .filter(l => l.length > 0);

  // Parse numbered steps: "1. ...", "Why 1: ...", etc.
  const steps = lines.map(l => l.replace(/^(why\s*\d+[:.]?\s*|\d+[.)]\s*)/i, "").trim()).filter(Boolean);

  if (steps.length === 0) {
    return <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed">{whyChain}</p>;
  }

  const nodeColors = [
    "bg-amber-500/10 border-amber-400/40 text-amber-800 dark:text-amber-300",
    "bg-orange-500/10 border-orange-400/40 text-orange-800 dark:text-orange-300",
    "bg-red-500/10 border-red-400/40 text-red-800 dark:text-red-300",
    "bg-red-600/10 border-red-500/40 text-red-900 dark:text-red-300",
    "bg-red-700/10 border-red-600/40 text-red-900 dark:text-red-400",
  ];

  return (
    <div className="space-y-1">
      {steps.map((step, i) => {
        const isLast = i === steps.length - 1;
        const isFirst = i === 0;
        const colorClass = nodeColors[Math.min(i, nodeColors.length - 1)];
        return (
          <div key={i} className="flex items-start gap-2">
            <div className="flex flex-col items-center shrink-0">
              <div className={cn("flex items-center justify-center w-6 h-6 rounded-full border-2 text-[10px] font-bold shrink-0 mt-0.5", colorClass)}>
                {isFirst ? "!" : isLast ? "✕" : i}
              </div>
              {!isLast && <div className="w-0.5 h-3 bg-slate-300 dark:bg-slate-600 my-0.5" />}
            </div>
            <div className={cn("flex-1 rounded-md border px-2.5 py-1.5 text-xs leading-relaxed", colorClass)}>
              {isFirst && <span className="text-[10px] font-bold uppercase tracking-wide opacity-60 block mb-0.5">Observable Symptom</span>}
              {isLast && <span className="text-[10px] font-bold uppercase tracking-wide opacity-60 block mb-0.5">Root Cause</span>}
              {!isFirst && !isLast && <span className="text-[10px] font-bold uppercase tracking-wide opacity-60 block mb-0.5">Why {i}</span>}
              {step}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Root Cause Category Badge ─────────────────────────────────────────────────
const RC_CATEGORY_CONFIG: Record<string, { label: string; color: string }> = {
  ownership_ambiguity:      { label: "Ownership Ambiguity",       color: "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-400/30" },
  too_many_handoffs:        { label: "Too Many Handoffs",         color: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-400/30" },
  duplicate_data_entry:     { label: "Duplicate Data Entry",      color: "bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-400/30" },
  poor_system_integration:  { label: "Poor System Integration",   color: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-400/30" },
  weak_standardisation:     { label: "Weak Standardisation",      color: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-400/30" },
  badly_placed_controls:    { label: "Badly Placed Controls",     color: "bg-pink-500/10 text-pink-700 dark:text-pink-400 border-pink-400/30" },
  poor_exception_handling:  { label: "Poor Exception Handling",   color: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-400/30" },
  upstream_data_quality:    { label: "Upstream Data Quality",     color: "bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-400/30" },
  hidden_wait_states:       { label: "Hidden Wait States",        color: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400 border-yellow-400/30" },
  fragmented_communication: { label: "Fragmented Communication",  color: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-400/30" },
};

function RootCauseCategoryBadge({ category }: { category?: string | null }) {
  if (!category) return null;
  const cfg = RC_CATEGORY_CONFIG[category];
  if (!cfg) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border", cfg.color)}>
      <Tag className="h-2.5 w-2.5" />
      {cfg.label}
    </span>
  );
}

function OpportunityEstimateTypeBadge({ type }: { type?: string | null }) {
  if (!type) return null;
  const config: Record<string, { label: string; color: string; icon: any }> = {
    directional_estimate: { label: "Directional estimate", color: "bg-sky-50 dark:bg-sky-500/10 border-sky-200 dark:border-sky-500/30 text-sky-700 dark:text-sky-400", icon: TrendingDown },
    assumption_based:     { label: "Assumption-based",    color: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400", icon: HelpCircle },
    not_available:        { label: "Not yet sized",       color: "bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400", icon: AlertCircle },
  };
  const c = config[type] ?? config.directional_estimate;
  const Icon = c.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border uppercase tracking-wide", c.color)}>
      <Icon className="h-3 w-3" />
      {c.label}
    </span>
  );
}

type BcProvenance = "captured" | "baseline_metric" | "step_timing" | "consultant_assumption" | "client_confirmed";
type BcInputKey =
  | "annualCaseVolume"
  | "monthlyCaseVolume"
  | "loadedHourlyCost"
  | "currentManualMinutesPerCase"
  | "avoidableMinutesPerCase"
  | "reworkRatePercent"
  | "avoidableReworkMinutesPerCase"
  | "dropOffRatePercent"
  | "recoveredCasesPerYear"
  | "contributionPerRecoveredCase"
  | "implementationCost"
  | "engagementCost";

const BC_INPUT_FIELDS: Array<{ key: BcInputKey; label: string; hint: string; unit?: string; optional?: boolean }> = [
  { key: "annualCaseVolume", label: "Annual case volume", hint: "Cases, applications or transactions per year" },
  { key: "monthlyCaseVolume", label: "Monthly case volume", hint: "Optional if annual volume is known", optional: true },
  { key: "loadedHourlyCost", label: "Loaded hourly cost", hint: "Blended staff cost including on-costs", unit: "GBP/hour" },
  { key: "currentManualMinutesPerCase", label: "Current manual minutes", hint: "Baseline manual effort per case", unit: "mins", optional: true },
  { key: "avoidableMinutesPerCase", label: "Avoidable minutes", hint: "Validated time the proposed changes remove per case", unit: "mins" },
  { key: "reworkRatePercent", label: "Rework rate", hint: "Share of cases needing avoidable rework", unit: "%", optional: true },
  { key: "avoidableReworkMinutesPerCase", label: "Avoidable rework minutes", hint: "Extra minutes removed on affected cases", unit: "mins", optional: true },
  { key: "dropOffRatePercent", label: "Drop-off rate", hint: "Shown separately from cost savings", unit: "%", optional: true },
  { key: "recoveredCasesPerYear", label: "Recovered cases", hint: "Expected recovered cases per year", optional: true },
  { key: "contributionPerRecoveredCase", label: "Contribution per recovered case", hint: "Revenue/contribution opportunity, not cost saving", unit: "GBP", optional: true },
  { key: "implementationCost", label: "Implementation cost", hint: "Used for ROI/payback only", unit: "GBP", optional: true },
  { key: "engagementCost", label: "Engagement cost", hint: "Used for ROI/payback only", unit: "GBP", optional: true },
];

const BC_PROVENANCE_OPTIONS: Array<{ value: BcProvenance; label: string }> = [
  { value: "captured", label: "Captured" },
  { value: "baseline_metric", label: "Baseline metric" },
  { value: "step_timing", label: "Step timing" },
  { value: "consultant_assumption", label: "Consultant assumption" },
  { value: "client_confirmed", label: "Client confirmed" },
];

function parseBusinessCase(raw: string | null): Record<string, any> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function formatCurrency(value: unknown): string {
  const num = typeof value === "number" ? value : null;
  if (num == null || !Number.isFinite(num)) return "Not calculated";
  return `£${Math.round(num).toLocaleString("en-GB")}`;
}

function formatMetric(value: unknown, suffix = ""): string {
  const num = typeof value === "number" ? value : null;
  if (num == null || !Number.isFinite(num)) return "Not calculated";
  return `${num.toLocaleString("en-GB", { maximumFractionDigits: 1 })}${suffix}`;
}

function BusinessCaseCard({ raw }: { raw: string | null }) {
  if (!raw) return null;
  const parsed = parseBusinessCase(raw);

  if (!parsed || typeof parsed !== "object") {
    return (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-primary" />
            <CardTitle className="text-base">Business Case Estimate</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm whitespace-pre-line leading-relaxed">{raw}</p>
        </CardContent>
      </Card>
    );
  }

  const typeConfig: Record<string, { label: string; color: string; icon: any }> = {
    quantified:        { label: "Quantified estimate", color: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400", icon: CheckCircle2 },
    scenario:          { label: "Scenario estimate",   color: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400", icon: HelpCircle },
    insufficient_data: { label: "Insufficient data",  color: "bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400", icon: AlertCircle },
  };
  const confidenceConfig: Record<string, { label: string; color: string }> = {
    high:   { label: "High confidence",   color: "text-green-700 dark:text-green-400" },
    medium: { label: "Medium confidence", color: "text-amber-700 dark:text-amber-400" },
    low:    { label: "Low confidence",    color: "text-red-600 dark:text-red-400" },
  };
  const estimateType = parsed.estimateType ?? "insufficient_data";
  const tc = typeConfig[estimateType] ?? typeConfig.insufficient_data;
  const TypeIcon = tc.icon;
  const cc = confidenceConfig[parsed.confidence ?? "low"];
  const totals = parsed.calculator?.totals ?? null;
  const publishStatus = parsed.calculator?.publishStatus ?? "draft";

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-primary" />
            <CardTitle className="text-base">Business Case Estimate</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            <span className={cn("inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border", tc.color)}>
              <TypeIcon className="h-3 w-3" />
              {tc.label}
            </span>
            {parsed.confidence && <span className={cn("text-xs font-medium", cc.color)}>{cc.label}</span>}
            <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full border", {
              "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400": publishStatus === "published",
              "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400": publishStatus === "needs_validation",
              "bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400": publishStatus === "draft",
            })}>
              {publishStatus === "published" ? "Client-published" : publishStatus === "needs_validation" ? "Needs validation" : "Internal draft"}
            </span>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {totals && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Gross annual benefit</p>
              <p className="text-lg font-bold">{formatCurrency(totals.grossAnnualBenefit)}</p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Labour saving</p>
              <p className="text-lg font-bold">{formatCurrency(totals.labourSavingAnnual)}</p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Rework saving</p>
              <p className="text-lg font-bold">{formatCurrency(totals.reworkSavingAnnual)}</p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Payback / ROI</p>
              <p className="text-sm font-bold">
                {totals.paybackMonths != null ? `${formatMetric(totals.paybackMonths)} months` : "Not calculated"}
                {totals.roiPercent != null ? ` · ${formatMetric(totals.roiPercent, "%")}` : ""}
              </p>
            </div>
          </div>
        )}
        {parsed.estimateSummary && (
          <div className="rounded-lg border bg-muted/30 p-3.5">
            <p className="text-sm leading-relaxed whitespace-pre-line">{parsed.estimateSummary}</p>
          </div>
        )}
        {Array.isArray(parsed.missingInputs) && parsed.missingInputs.length > 0 && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3">
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1.5 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" /> Missing inputs — needed to quantify this estimate
            </p>
            <ul className="space-y-0.5">
              {(parsed.missingInputs as string[]).map((inp: string, i: number) => (
                <li key={i} className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <span className="w-1 h-1 rounded-full bg-amber-400 shrink-0" />{inp}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Array.isArray(parsed.observedInputs) && parsed.observedInputs.length > 0 && (
            <div className="rounded-lg border p-3 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-green-600" /> Observed inputs</p>
              {(parsed.observedInputs as string[]).map((inp: string, i: number) => (
                <p key={i} className="text-xs text-muted-foreground">{inp}</p>
              ))}
            </div>
          )}
          {Array.isArray(parsed.assumedInputs) && parsed.assumedInputs.length > 0 && (
            <div className="rounded-lg border p-3 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground flex items-center gap-1"><HelpCircle className="h-3 w-3 text-amber-600" /> Assumed inputs</p>
              {(parsed.assumedInputs as string[]).map((inp: string, i: number) => (
                <p key={i} className="text-xs text-muted-foreground">{inp}</p>
              ))}
            </div>
          )}
        </div>
        {parsed.workings && (
          <details className="group">
            <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
              <ChevronDown className="h-3 w-3 group-open:rotate-180 transition-transform" /> Show workings / formula
            </summary>
            <div className="mt-2 rounded-lg border bg-slate-50 dark:bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed">{parsed.workings}</p>
            </div>
          </details>
        )}
        {parsed.validationNote && (
          <p className="text-xs text-muted-foreground border-t pt-3 italic">{parsed.validationNote}</p>
        )}
      </CardContent>
    </Card>
  );
}

function BusinessCaseCalculatorPanel({
  engId,
  token,
  raw,
  onSaved,
}: {
  engId: number;
  token: string | null;
  raw: string | null;
  onSaved: () => Promise<any>;
}) {
  const { toast } = useToast();
  const parsed = parseBusinessCase(raw);
  const [inputs, setInputs] = useState<Record<string, any>>({});
  const [savingStatus, setSavingStatus] = useState<string | null>(null);

  useEffect(() => {
    setInputs(parsed?.calculator?.inputs ?? {});
  }, [raw]);

  const updateInput = (key: BcInputKey, patch: Record<string, any>) => {
    setInputs(prev => {
      const existing = prev[key] ?? { value: null, provenance: "consultant_assumption" };
      return { ...prev, [key]: { ...existing, ...patch } };
    });
  };

  const loadCapturedValues = async () => {
    if (!token) return;
    setSavingStatus("prefill");
    try {
      const estimate = await apiFetch<any>(`/analysis/${engId}/business-case`, token);
      setInputs(estimate?.calculator?.inputs ?? {});
      toast({ title: "Captured values loaded", description: "Review the inputs, then save or publish the estimate." });
    } catch (err: any) {
      toast({ title: "Could not load captured values", description: err.message, variant: "destructive" });
    } finally {
      setSavingStatus(null);
    }
  };

  const saveCalculator = async (publishStatus: "draft" | "needs_validation" | "published") => {
    if (!token) return;
    setSavingStatus(publishStatus);
    try {
      await apiFetch<any>(`/analysis/${engId}/business-case`, token, {
        method: "PATCH",
        body: JSON.stringify({ inputs, publishStatus }),
      });
      await onSaved();
      toast({
        title: publishStatus === "published" ? "Client estimate published" : "Business case saved",
        description: publishStatus === "published"
          ? "The client will only see the formula-based estimate and its factual basis."
          : "The calculator remains internal until you publish it.",
      });
    } catch (err: any) {
      toast({ title: "Could not save business case", description: err.message, variant: "destructive" });
    } finally {
      setSavingStatus(null);
    }
  };

  return (
    <Card className="border-blue-200 dark:border-blue-500/30">
      <CardHeader>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Target className="h-4 w-4 text-blue-600" />
              Business Case Calculator
            </CardTitle>
            <CardDescription>
              Use factual inputs and explicit provenance. Client-facing savings are published only from this calculator.
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={loadCapturedValues} disabled={!!savingStatus}>
            {savingStatus === "prefill" ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Database className="h-3.5 w-3.5 mr-1.5" />}
            Use captured values
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {BC_INPUT_FIELDS.map(field => {
            const input = inputs[field.key] ?? {};
            return (
              <div key={field.key} className="rounded-lg border bg-muted/20 p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Label className="text-xs font-semibold">{field.label}{field.optional ? "" : " *"}</Label>
                    <p className="text-[11px] text-muted-foreground">{field.hint}</p>
                  </div>
                  {field.unit && <Badge variant="secondary" className="text-[10px]">{field.unit}</Badge>}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_180px] gap-2">
                  <Input
                    type="number"
                    value={input.value ?? ""}
                    placeholder="Not captured"
                    onChange={event => updateInput(field.key, {
                      value: event.target.value === "" ? null : Number(event.target.value),
                    })}
                  />
                  <Select
                    value={input.provenance ?? "consultant_assumption"}
                    onValueChange={(value) => updateInput(field.key, { provenance: value as BcProvenance })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {BC_PROVENANCE_OPTIONS.map(option => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {input.sourceNote && (
                  <p className="text-[11px] text-muted-foreground truncate">Source: {input.sourceNote}</p>
                )}
              </div>
            );
          })}
        </div>

        <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
          Labour saving, rework saving and drop-off/revenue opportunity are calculated separately. Drop-off recovery is never presented as labour cost saving.
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => saveCalculator("draft")} disabled={!!savingStatus}>
            {savingStatus === "draft" ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
            Save internal draft
          </Button>
          <Button variant="outline" onClick={() => saveCalculator("needs_validation")} disabled={!!savingStatus}>
            {savingStatus === "needs_validation" ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
            Mark needs validation
          </Button>
          <Button onClick={() => saveCalculator("published")} disabled={!!savingStatus}>
            {savingStatus === "published" ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />}
            Publish client estimate
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function EvidenceBasisBanner({ result }: { result: any }) {
  const inputs: string[] = [];
  if (result.bottleneckCount > 0) inputs.push(`${result.bottleneckCount} bottleneck step${result.bottleneckCount !== 1 ? "s" : ""} identified`);
  if (result.reworkCount > 0) inputs.push(`${result.reworkCount} rework or loop step${result.reworkCount !== 1 ? "s" : ""} detected`);
  if (result.totalCycleTimeMinutes) inputs.push(`${result.totalCycleTimeMinutes}min estimated cycle time`);
  if (result.valueAddRatio !== null && result.valueAddRatio !== undefined) inputs.push(`${Math.round(result.valueAddRatio * 100)}% of steps estimated as value-adding`);

  if (inputs.length === 0) return null;

  return (
    <div className="flex items-start gap-3 p-3 bg-slate-50 dark:bg-muted/30 border border-slate-200 dark:border-slate-700 rounded-lg">
      <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
      <div>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Score basis — what this is calculated from</p>
        <ul className="space-y-0.5">
          {inputs.map(inp => (
            <li key={inp} className="text-xs text-slate-600 flex items-center gap-1.5">
              <span className="w-1 h-1 rounded-full bg-slate-400 shrink-0" />
              {inp}
            </li>
          ))}
        </ul>
        <p className="text-[10px] text-muted-foreground mt-1.5">Based on process steps captured in Phase 2 and discovery data from Phase 1. Confidence increases with more captured steps and confirmed evidence.</p>
      </div>
    </div>
  );
}

function KeyObservationsList({ content }: { content: string }) {
  try {
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed)) {
      return (
        <ul className="space-y-2.5">
          {parsed.map((obs: string, i: number) => (
            <li key={i} className="flex items-start gap-2.5 text-sm">
              <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
              <span>{obs}</span>
            </li>
          ))}
        </ul>
      );
    }
  } catch {}
  return <MarkdownContent content={content} className="text-sm" />;
}

function AutomationOpportunitiesList({ content }: { content: string }) {
  try {
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed)) {
      return (
        <div className="space-y-3">
          {parsed.map((item: any, i: number) => {
            if (typeof item === "string") {
              return (
                <div key={i} className="flex items-start gap-2.5 text-sm">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-purple-500 shrink-0" />
                  <span>{item}</span>
                </div>
              );
            }
            return (
              <div key={i} className="rounded-md border bg-muted/20 px-3 py-2.5 space-y-1">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{item.step}</p>
                <p className="text-sm">{item.opportunity}</p>
              </div>
            );
          })}
        </div>
      );
    }
  } catch {}
  return <MarkdownContent content={content} className="text-sm" />;
}

export default function AnalysisPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token, user } = useAuth();
  const isAdmin = user?.role === "actimise_admin";
  const { toast } = useToast();
  const { track } = useAnalytics();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetAnalysis(engId);
  const { data: engagement } = useGetEngagement(engId);
  const [running, setRunning] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [showTracePanel, setShowTracePanel] = useState<boolean | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [releasingReport, setReleasingReport] = useState(false);
  const [reportReleased, setReportReleased] = useState<boolean | null>(null);
  const [visibilityStatus, setVisibilityStatus] = useState<any>(null);
  const [gateBlocked, setGateBlocked] = useState<{ reasons: string[]; actions: string[] } | null>(null);
  const [overriding, setOverriding] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [savingField, setSavingField] = useState(false);

  const refreshVisibilityStatus = async () => {
    try {
      const status = await apiFetch<any>(`/analysis/${engId}/visibility`, token);
      setVisibilityStatus(status);
      setReportReleased(!!status.reportReleased);
    } catch {
      setVisibilityStatus(null);
    }
  };

  // Proposal state (Part 10C)
  const [proposal, setProposal] = useState<any>(null);
  const [generatingProposal, setGeneratingProposal] = useState(false);
  const [showProposalModal, setShowProposalModal] = useState(false);

  // Follow-on suggestion (Part 4)
  const [followOnSuggestion, setFollowOnSuggestion] = useState<string | null>(null);
  const [loadingFollowOn, setLoadingFollowOn] = useState(false);
  const [showFollowOnModal, setShowFollowOnModal] = useState(false);

  const saveAnalysisField = async (field: string) => {
    setSavingField(true);
    try {
      await apiFetch<any>(`/analysis/${engId}/result`, token, {
        method: "PATCH",
        body: JSON.stringify({ [field]: editDraft }),
      });
      await refetch();
      setEditingField(null);
      toast({ title: "Saved" });
    } catch (err: any) {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    } finally { setSavingField(false); }
  };

  const handleSuggestFollowOn = async () => {
    setLoadingFollowOn(true);
    try {
      const res = await apiFetch<{ suggestion: string }>(`/engagements/${engId}/suggest-followon`, token, { method: "POST" });
      setFollowOnSuggestion(res.suggestion);
      setShowFollowOnModal(true);
    } catch (err: any) {
      toast({ title: "Failed to generate suggestion", description: err.message, variant: "destructive" });
    } finally { setLoadingFollowOn(false); }
  };

  // Hypothesis questions open state (per root cause id)
  const [hypothesisQsOpen, setHypothesisQsOpen] = useState<Set<number>>(new Set());

  // Evidence drilldown state (per root cause id)
  const [evidencePanelIds, setEvidencePanelIds] = useState<Set<number>>(new Set());
  const [evidenceData, setEvidenceData] = useState<Record<number, { linkedSources: any[]; availableSources: any[]; linkedIds: number[] }>>({});
  const [loadingEvidenceIds, setLoadingEvidenceIds] = useState<Set<number>>(new Set());
  const [linkingEvidenceId, setLinkingEvidenceId] = useState<number | null>(null);

  // Root cause inline editing
  const [editingRc, setEditingRc] = useState<any | null>(null);
  const [editRcForm, setEditRcForm] = useState<Record<string, string>>({});
  const [savingRc, setSavingRc] = useState(false);
  const [showAddRcDialog, setShowAddRcDialog] = useState(false);
  const [addRcForm, setAddRcForm] = useState({ title: "", description: "", severity: "medium", confidenceLevel: "hypothesis", category: "" });
  const [savingNewRc, setSavingNewRc] = useState(false);

  const openEditRc = (rc: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingRc(rc);
    setEditRcForm({ title: rc.title ?? "", description: rc.description ?? "", severity: rc.severity ?? "", confidenceLevel: rc.confidenceLevel ?? "", category: rc.category ?? "", impactedKpi: rc.impactedKpi ?? "", opportunitySize: rc.opportunitySize ?? "" });
  };

  const saveEditRc = async () => {
    if (!editingRc) return;
    setSavingRc(true);
    try {
      await apiFetch(`/analysis/${engId}/root-causes/${editingRc.id}`, token, {
        method: "PATCH", body: JSON.stringify(editRcForm),
      });
      toast({ title: "Root cause updated" });
      setEditingRc(null);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    } finally { setSavingRc(false); }
  };

  const deleteRc = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Delete this root cause?")) return;
    try {
      await apiFetch(`/analysis/${engId}/root-causes/${id}`, token, { method: "DELETE" });
      await refetch();
    } catch { toast({ title: "Failed", variant: "destructive" }); }
  };

  const toggleExcludeRc = async (rc: any, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiFetch(`/analysis/${engId}/root-causes/${rc.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ excludedFromReport: !rc.excludedFromReport }),
      });
      toast({ title: rc.excludedFromReport ? "Root cause included in report" : "Root cause excluded from report" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const saveNewRc = async () => {
    if (!addRcForm.title.trim()) return;
    setSavingNewRc(true);
    try {
      await apiFetch(`/analysis/${engId}/root-causes`, token, {
        method: "POST", body: JSON.stringify(addRcForm),
      });
      toast({ title: "Root cause added" });
      setShowAddRcDialog(false);
      setAddRcForm({ title: "", description: "", severity: "medium", confidenceLevel: "hypothesis", category: "" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setSavingNewRc(false); }
  };

  const { data: stepsData } = useGetProcessSteps(engId, { layer: "asis" });
  const asisSteps: any[] = (stepsData as any) ?? [];
  const [asIsLayer, setAsIsLayer] = useState<"executive" | "operational" | "evidence" | "diagnostic">("executive");

  const result = (data as any)?.result;
  const rawRootCauses: any[] = (data as any)?.rootCauses ?? [];
  const hiddenSections: string[] = result?.hiddenSections ?? [];
  const [togglingSection, setTogglingSection] = useState<string | null>(null);
  const toggleSection = async (sectionId: string) => {
    if (!result || togglingSection) return;
    setTogglingSection(sectionId);
    try {
      const next = hiddenSections.includes(sectionId)
        ? hiddenSections.filter((s: string) => s !== sectionId)
        : [...hiddenSections, sectionId];
      await apiFetch(`/analysis/${engId}/result`, token, {
        method: "PATCH",
        body: JSON.stringify({ hiddenSections: next }),
      });
      await refetch();
      await refreshVisibilityStatus();
    } catch (err: any) {
      toast({ title: "Failed to update visibility", description: err.message, variant: "destructive" });
    } finally {
      setTogglingSection(null);
    }
  };
  const rootCauses = [...rawRootCauses].sort((a, b) => {
    const ao = typeof a.sortOrder === "number" ? a.sortOrder : 999;
    const bo = typeof b.sortOrder === "number" ? b.sortOrder : 999;
    return ao - bo;
  });
  const analysisIncomplete = !!result && (
    visibilityStatus ? !visibilityStatus.analysisComplete : (
      rootCauses.length === 0 ||
      !result.whatWeFoundSummary ||
      !result.keyObservations ||
      !result.businessCaseEstimate ||
      !result.benchmarkComparison
    )
  );

  const toggleExpand = (id: number) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      const opening = !prev.has(id);
      next.has(id) ? next.delete(id) : next.add(id);
      if (opening) track({ type: "root_cause_viewed", engagementId: engId, rootCauseId: id });
      return next;
    });
  };

  const loadEvidence = async (rcId: number) => {
    if (evidenceData[rcId]) {
      setEvidencePanelIds(prev => {
        const next = new Set(prev);
        next.has(rcId) ? next.delete(rcId) : next.add(rcId);
        return next;
      });
      return;
    }
    setLoadingEvidenceIds(prev => new Set([...prev, rcId]));
    try {
      const r = await apiFetch<any>(`/analysis/${engId}/root-causes/${rcId}/evidence`, token);
      setEvidenceData(prev => ({ ...prev, [rcId]: r }));
      setEvidencePanelIds(prev => new Set([...prev, rcId]));
    } catch {}
    setLoadingEvidenceIds(prev => { const s = new Set(prev); s.delete(rcId); return s; });
  };

  const toggleEvidenceLink = async (rcId: number, sourceId: number) => {
    const current = evidenceData[rcId];
    if (!current) return;
    setLinkingEvidenceId(sourceId);
    const isLinked = current.linkedIds.includes(sourceId);
    const newIds = isLinked
      ? current.linkedIds.filter(id => id !== sourceId)
      : [...current.linkedIds, sourceId];
    try {
      await apiFetch(`/analysis/${engId}/root-causes/${rcId}/evidence/link`, token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ linkedEvidenceIds: newIds }),
      });
      const r = await apiFetch<any>(`/analysis/${engId}/root-causes/${rcId}/evidence`, token);
      setEvidenceData(prev => ({ ...prev, [rcId]: r }));
    } catch {}
    setLinkingEvidenceId(null);
  };

  useEffect(() => {
    apiFetch<any>(`/engagements/${engId}/post-diagnostic-proposal`, token)
      .then(r => { if (r) setProposal(r); })
      .catch(() => {});
    apiFetch<{ released: boolean }>(`/analysis/${engId}/release`, token)
      .then(r => setReportReleased(r.released))
      .catch(() => setReportReleased(false));
    refreshVisibilityStatus();
  }, [engId, token]);

  const releaseReport = async (doRelease: boolean) => {
    setReleasingReport(true);
    try {
      const r = await apiFetch<{ released: boolean }>(`/analysis/${engId}/release`, token, {
        method: "POST",
        body: JSON.stringify({ release: doRelease }),
      });
      setReportReleased(r.released);
      await refreshVisibilityStatus();
      toast({ title: doRelease ? "Report released to client" : "Report pulled back from client" });
    } catch (err: any) {
      const message = err instanceof ApiError ? (err.data?.message ?? err.message) : err.message;
      toast({ title: "Could not update report visibility", description: message, variant: "destructive" });
    } finally { setReleasingReport(false); }
  };

  const generateProposal = async () => {
    setGeneratingProposal(true);
    try {
      const result = await apiFetch<any>(`/engagements/${engId}/post-diagnostic-proposal/generate`, token, { method: "POST" });
      setProposal(result);
      setShowProposalModal(true);
      toast({ title: "Proposal generated" });
    } catch (err: any) {
      toast({ title: "Failed to generate proposal", description: err.message, variant: "destructive" });
    } finally { setGeneratingProposal(false); }
  };

  const runAnalysis = async () => {
    setRunning(true);
    try {
      await apiFetch(`/analysis/${engId}/run`, token, { method: "POST" });
      toast({ title: "Analysis complete" });
      await refetch();
      await refreshVisibilityStatus();
    } catch (err: any) {
      if (err.message === "insufficient_data") {
        toast({
          title: "Not enough data to analyse",
          description: "Please add at least one process step, upload a transcript, or enter client context before running the analysis.",
          variant: "destructive",
          duration: 8000,
        });
      } else {
        const message = err instanceof ApiError ? (err.data?.message ?? err.message) : err.message;
        toast({ title: "Analysis failed", description: message, variant: "destructive" });
      }
    } finally { setRunning(false); }
  };

  const repairDiagnose = async () => {
    setRepairing(true);
    try {
      await apiFetch(`/analysis/${engId}/repair`, token, { method: "POST" });
      toast({ title: "Diagnose repaired", description: "Root causes and client report sections were rebuilt from captured evidence." });
      await refetch();
      await refreshVisibilityStatus();
    } catch (err: any) {
      const message = err instanceof ApiError ? (err.data?.message ?? err.message) : err.message;
      toast({ title: "Repair failed", description: message, variant: "destructive" });
    } finally { setRepairing(false); }
  };

  const advancePhase = async (override = false) => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, {
        method: "POST",
        body: override ? JSON.stringify({ override: true }) : undefined,
      });
      setGateBlocked(null);
      setLocation(`/console/engagement/${engId}/design`);
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 422 && err.data?.blocked) {
        setGateBlocked({ reasons: err.data.reasons ?? [], actions: err.data.actions ?? [] });
      } else {
        toast({ title: "Failed", description: err.message, variant: "destructive" });
      }
    } finally { setAdvancing(false); setOverriding(false); }
  };

  const overrideGate = async () => {
    setOverriding(true);
    await advancePhase(true);
  };

  const releaseToClient = async () => {
    setReleasing(true);
    try {
      if (result && !reportReleased) {
        await apiFetch(`/analysis/${engId}/release`, token, {
          method: "POST",
          body: JSON.stringify({ release: true }),
        });
        setReportReleased(true);
      }
      await apiFetch(`/engagements/${engId}/release-phase-to-client`, token, { method: "POST" });
      toast({ title: "Phase released", description: "Diagnose phase is now visible to the client." });
      await refetch();
      await refreshVisibilityStatus();
    } catch (err: any) {
      const message = err instanceof ApiError ? (err.data?.message ?? err.message) : err.message;
      toast({ title: "Could not release Diagnose", description: message, variant: "destructive" });
    } finally { setReleasing(false); }
  };

  const [revoking, setRevoking] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [confirmRevert, setConfirmRevert] = useState(false);
  const revokeFromClient = async () => {
    setRevoking(true);
    try {
      await apiFetch(`/engagements/${engId}/revoke-phase-from-client`, token, { method: "POST" });
      toast({ title: "Phase pulled back", description: "Diagnose phase is no longer visible to the client." });
      await refetch();
      await refreshVisibilityStatus();
    } catch (err: any) {
      toast({ title: err.message || "Could not pull back", variant: "destructive" });
    } finally { setRevoking(false); }
  };
  const revertPhase = async () => {
    setReverting(true);
    try {
      await apiFetch(`/engagements/${engId}/revert-phase`, token, { method: "POST" });
      toast({ title: "Phase reverted", description: "Engagement moved back to Diagnose." });
      setConfirmRevert(false);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to revert", description: err.message, variant: "destructive" });
    } finally { setReverting(false); }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 3: Diagnose" phaseKey="analysis">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const categoryColors: Record<string, string> = {
    process:    "bg-blue-100 text-blue-800 dark:text-blue-300",
    technology: "bg-purple-100 text-purple-800 dark:text-purple-300",
    people:     "bg-green-100 text-green-800 dark:text-green-300",
    governance: "bg-amber-100 text-amber-800 dark:text-amber-300",
  };

  const getConfidenceLevel = (rc: any, index: number): "high" | "medium" | "low" => {
    if (rc.confidenceScore !== undefined && rc.confidenceScore !== null) {
      if (rc.confidenceScore >= 0.75) return "high";
      if (rc.confidenceScore >= 0.4) return "medium";
      return "low";
    }
    return index === 0 ? "high" : index <= 2 ? "medium" : "low";
  };

  const confStyle = (level: "high" | "medium" | "low") => ({
    high:   { icon: CheckCircle2, color: "text-green-600", bg: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30" },
    medium: { icon: HelpCircle,   color: "text-amber-600", bg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" },
    low:    { icon: AlertTriangle, color: "text-red-500",  bg: "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30" },
  }[level]);

  const analysisRunAt: Date | null = result?.updatedAt
    ? new Date(result.updatedAt)
    : result?.createdAt
    ? new Date(result.createdAt)
    : null;

  const latestStepUpdate: Date | null = asisSteps.length > 0
    ? new Date(Math.max(...asisSteps.map((s: any) => new Date(s.updatedAt ?? s.createdAt ?? 0).getTime())))
    : null;

  const stepsModifiedSinceAnalysis = !!(analysisRunAt && latestStepUpdate && latestStepUpdate > analysisRunAt);

  const daysAgoAnalysis = analysisRunAt
    ? Math.floor((Date.now() - analysisRunAt.getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const clientVisibilityBlockers: string[] = visibilityStatus?.blockers ?? [];
  const clientDiagnosisVisible = !!visibilityStatus?.clientVisibleResult && clientVisibilityBlockers.length === 0;

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 3: Diagnose" phaseKey="analysis">
      <div className="space-y-4">
        <StalenessAlert engagementId={engId} phase="analysis" onRerun={isAdmin ? runAnalysis : undefined} rerunLabel="Re-run diagnostic analysis" />

        {stepsModifiedSinceAnalysis && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3">
            <div className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Process steps have been updated since the last analysis run — consider re-running to reflect the latest captured data.
            </div>
            {isAdmin && (
              <Button size="sm" variant="outline" onClick={runAnalysis} disabled={running} className="shrink-0 border-amber-400/50 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10">
                Re-run analysis
              </Button>
            )}
          </div>
        )}

        <PhaseClientVisibilityPanel phase="analysis" engId={engId} compact />

        {visibilityStatus && (
          <div className={cn(
            "rounded-lg border px-4 py-3 text-sm",
            clientDiagnosisVisible
              ? "border-green-500/30 bg-green-500/10 text-green-800 dark:text-green-300"
              : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
          )}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {clientDiagnosisVisible ? "Client Diagnose is visible" : "Client Diagnose has visibility blockers"}
                </p>
                <p className="text-xs mt-0.5 opacity-90">
                  Phase: {visibilityStatus.phaseReleased ? "released" : "not released"} · Report: {visibilityStatus.reportReleased ? "released" : "not released"} · Root causes visible: {visibilityStatus.visibleRootCauseCount ?? 0}/{visibilityStatus.rootCauseCount ?? 0}
                </p>
                {clientVisibilityBlockers.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {clientVisibilityBlockers.map((blocker, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-xs">
                        <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                        <span>{blocker}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 h-8 text-xs gap-1.5"
                onClick={() => window.open(`/portal/engagement/${engId}/analysis?preview=1`, "_blank")}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Preview filtered view
              </Button>
            </div>
          </div>
        )}

        <SmartNextStep
          phaseKey="analysis"
          steps={[
            {
              id: "run-analysis",
              condition: !result,
              emoji: "🔍",
              priority: "urgent",
              title: "Run the diagnostic analysis",
              description: "This phase analyses your captured process steps and discovery data to identify root causes of inefficiency. Make sure you have at least 5 process steps recorded in Phase 2 before running.",
              tip: "The more steps and evidence you have captured, the higher the confidence in the findings.",
              actionLabel: "Run Analysis",
              onAction: runAnalysis,
            },
            {
              id: "review-results",
              condition: analysisIncomplete,
              emoji: "🧐",
              title: "Analysis incomplete — re-run recommended",
              description: "The previous run did not produce a complete diagnostic pack. Repair Diagnose to rebuild the missing client summary, root causes, business case, and benchmark context from captured evidence.",
              actionLabel: "Repair Diagnose",
              onAction: repairDiagnose,
            },
            {
              id: "all-done",
              condition: !!result && !analysisIncomplete && rootCauses.length > 0,
              emoji: "✅",
              title: "Analysis complete",
              description: `Found ${rootCauses.length} root cause${rootCauses.length === 1 ? "" : "s"}. Review each one, note any marked as 'Needs validation', and advance to Design when ready.`,
            },
          ]}
        />

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex flex-col gap-0.5">
            <p className="text-muted-foreground text-sm">Evidence-backed analysis of captured process data</p>
            {analysisRunAt !== null ? (
              <p className="text-xs text-muted-foreground">Analysis last run: {daysAgoAnalysis === 0 ? "today" : `${daysAgoAnalysis} day${daysAgoAnalysis === 1 ? "" : "s"} ago`}</p>
            ) : (
              <p className="text-xs text-amber-600 dark:text-amber-400">Analysis not yet run</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {result && (
              <Button variant="outline" onClick={() => proposal ? setShowProposalModal(true) : generateProposal()} disabled={generatingProposal} className="gap-2">
                <BookOpen className={cn("h-4 w-4", generatingProposal && "animate-pulse")} />
                {generatingProposal ? "Generating…" : proposal ? "View Proposal" : "Generate Proposal"}
              </Button>
            )}
            {result ? (
              isAdmin && (
                <>
                  {analysisIncomplete && (
                    <Button variant="outline" onClick={repairDiagnose} disabled={repairing || running}>
                      <RotateCcw className={cn("h-4 w-4 mr-2", repairing && "animate-spin")} />
                      {repairing ? "Repairing…" : "Repair Diagnose"}
                    </Button>
                  )}
                  <Button onClick={runAnalysis} disabled={running || repairing}>
                    <Play className={cn("h-4 w-4 mr-2", running && "animate-pulse")} />
                    {running ? "Analysing…" : "Re-run Analysis"}
                  </Button>
                </>
              )
            ) : (
              <Button onClick={runAnalysis} disabled={running}>
                <Play className={cn("h-4 w-4 mr-2", running && "animate-pulse")} />
                {running ? "Analysing…" : "Run Analysis"}
              </Button>
            )}
          </div>
        </div>

        {running && (
          <Card>
            <CardContent className="pt-6 text-center py-12">
              <div className="animate-spin h-8 w-8 rounded-full border-4 border-primary border-t-transparent mx-auto mb-4" />
              <p className="font-medium">Running diagnostic analysis…</p>
              <p className="text-sm text-muted-foreground">Reviewing process steps, evidence, discovery data, and market research</p>
            </CardContent>
          </Card>
        )}

        {!result && !running && (
          <div className="text-center py-16 border-2 border-dashed rounded-lg text-muted-foreground">
            <TrendingDown className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p className="font-medium">No analysis run yet</p>
            <p className="text-sm">Run the diagnostic analysis to identify process inefficiencies and root causes</p>
          </div>
        )}

        {result && !running && (
          <div className="space-y-4">
            <AiDraftBanner />

            {analysisIncomplete && (
              <div className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3">
                <div className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium">This diagnostic report is incomplete.</p>
                    <p className="text-xs mt-0.5">The old run saved partial output without enough findings. Re-run analysis to regenerate a complete BA-grade report from the captured evidence.</p>
                  </div>
                </div>
                {isAdmin && (
                  <Button size="sm" variant="outline" onClick={repairDiagnose} disabled={repairing || running} className="shrink-0 border-amber-400/50 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10">
                    <RotateCcw className={cn("h-3.5 w-3.5 mr-1.5", repairing && "animate-spin")} />
                    {repairing ? "Repairing…" : "Repair Diagnose"}
                  </Button>
                )}
              </div>
            )}

            {/* What We Found — Client Summary (Part 1D) */}
            {result.whatWeFoundSummary && (
              <Card className="border-blue-200 dark:border-blue-500/30 bg-blue-50/50 dark:bg-blue-500/5">
                <CardHeader className="pb-2 pt-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <CardTitle className="text-base text-blue-800 dark:text-blue-300">What We Found — Client Summary</CardTitle>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-500/20"
                        onClick={() => navigator.clipboard?.writeText(result.whatWeFoundSummary).then(() => toast({ title: "Copied to clipboard" }))}>
                        <Copy className="h-3 w-3" /> Copy
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-500/20"
                        onClick={() => proposal ? setShowProposalModal(true) : generateProposal()} disabled={generatingProposal}>
                        <Send className="h-3 w-3" /> {generatingProposal ? "Generating…" : proposal ? "View Proposal" : "Generate Proposal"}
                      </Button>
                    </div>
                  </div>
                  <CardDescription>Plain-English summary written for the client — visible in their portal view</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex justify-end mb-2">
                    {editingField !== "whatWeFoundSummary" ? (
                      <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-500/20" onClick={() => { setEditDraft(result.whatWeFoundSummary); setEditingField("whatWeFoundSummary"); }}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                    ) : (
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingField(null)} disabled={savingField}><X className="h-3.5 w-3.5" /> Cancel</Button>
                        <Button size="sm" className="h-7 text-xs gap-1" onClick={() => saveAnalysisField("whatWeFoundSummary")} disabled={savingField}>{savingField ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save</Button>
                      </div>
                    )}
                  </div>
                  {editingField === "whatWeFoundSummary" ? (
                    <Textarea value={editDraft} onChange={e => setEditDraft(e.target.value)} className="min-h-[200px] text-sm font-mono" />
                  ) : (
                    <MarkdownContent content={result.whatWeFoundSummary} className="text-sm text-blue-900 dark:text-blue-200" />
                  )}
                </CardContent>
              </Card>
            )}

            {result.dataQualityWarning && (
              <div className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg text-sm text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span>{result.dataQualityWarning}</span>
              </div>
            )}

            {/* Data Quality Gaps (Part 5) */}
            {result.dataQualityGaps && (() => {
              let gaps: any[] = [];
              try { gaps = typeof result.dataQualityGaps === "string" ? JSON.parse(result.dataQualityGaps) : result.dataQualityGaps; } catch {}
              if (!Array.isArray(gaps) || gaps.length === 0) return null;
              return (
                <Card className="border-orange-200 dark:border-orange-500/30 bg-orange-50/40 dark:bg-orange-500/5">
                  <CardHeader className="pb-2 pt-4">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                      <CardTitle className="text-sm text-orange-800 dark:text-orange-300">Data Quality Gaps — {gaps.length} identified</CardTitle>
                    </div>
                    <CardDescription>Issues that may reduce analysis accuracy. Resolve these before presenting findings to the client.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {gaps.map((gap: any, i: number) => (
                      <div key={i} className="flex items-start gap-2 text-sm">
                        <span className="mt-0.5 shrink-0 text-orange-500">•</span>
                        <span className="text-orange-800 dark:text-orange-200">{typeof gap === "string" ? gap : gap.description ?? JSON.stringify(gap)}</span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              );
            })()}

            {/* Follow-on Suggestion (Part 4) */}
            <div className="flex justify-end">
              <Button variant="outline" size="sm" className="gap-2" onClick={handleSuggestFollowOn} disabled={loadingFollowOn}>
                {loadingFollowOn ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                {loadingFollowOn ? "Generating…" : "Suggest follow-on engagement"}
              </Button>
            </div>

            {/* Decision Summary */}
            {rootCauses.length > 0 && (() => {
              const topThree = rootCauses.slice(0, 3);
              return (
                <Card className="border-primary/30 bg-primary/5">
                  <CardHeader className="pb-2 pt-4 px-4">
                    <div className="flex items-center gap-2">
                      <Target className="h-4 w-4 text-primary" />
                      <CardTitle className="text-base text-primary">Decision Summary</CardTitle>
                    </div>
                    <CardDescription>Top findings by confidence — ready for client discussion and sign-off</CardDescription>
                  </CardHeader>
                  <CardContent className="px-4 pb-4 space-y-2.5">
                    {topThree.map((rc: any, i: number) => {
                      const level = getConfidenceLevel(rc, i);
                      return (
                        <div key={rc.id} className="flex items-start gap-3 bg-white dark:bg-card border border-primary/15 rounded-lg p-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-white text-xs font-bold mt-0.5">
                            {i + 1}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold">{rc.title}</p>
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{rc.description}</p>
                            <div className="flex items-center gap-2 mt-1.5">
                              {rc.category && (
                                <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", categoryColors[rc.category] ?? "bg-gray-100 text-gray-800")}>
                                  {rc.category}
                                </span>
                              )}
                              <ConfidencePill level={level} />
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 text-primary/40 shrink-0 mt-0.5" />
                        </div>
                      );
                    })}
                    {result.keyObservations && (
                      <div className="pt-1.5 text-xs text-muted-foreground border-t">
                        <span className="font-medium text-foreground">What to address first: </span>
                        {result.keyObservations.split(/\.\s+/)[0]}.
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })()}

            {/* Overall Assessment */}
            {(() => {
              const score = result.inefficiencyScore;
              const hasScore = score !== null && score !== undefined;
              const scoreColor = !hasScore ? "text-muted-foreground" : score >= 70 ? "text-red-600 dark:text-red-400" : score >= 40 ? "text-amber-600 dark:text-amber-400" : "text-green-600 dark:text-green-400";
              const borderColor = !hasScore ? "" : score >= 70 ? "border-red-200 dark:border-red-500/30" : score >= 40 ? "border-amber-200 dark:border-amber-500/30" : "border-green-200 dark:border-green-500/30";
              const scoreLabel = !hasScore ? "" : score >= 70 ? "High inefficiency" : score >= 40 ? "Moderate inefficiency" : "Low inefficiency";
              const barColor = !hasScore ? "" : score >= 70 ? "[&>div]:bg-red-500" : score >= 40 ? "[&>div]:bg-amber-500" : "[&>div]:bg-green-500";
              return (
                <Card className={cn("border-2", borderColor)}>
                  <CardContent className="pt-5">
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div>
                        <p className="font-semibold text-base">Overall Assessment</p>
                        <p className="text-xs text-muted-foreground mt-0.5">Process health indicator · 0 = efficient · 100 = highly inefficient</p>
                      </div>
                      <div className="text-right shrink-0">
                        {hasScore ? (
                          <>
                            <div className="flex items-baseline gap-1 justify-end">
                              <span className={cn("text-5xl font-black tabular-nums", scoreColor)}>{score}</span>
                              <span className="text-lg text-muted-foreground font-medium">/ 100</span>
                            </div>
                            <p className={cn("text-xs font-semibold mt-0.5", scoreColor)}>{scoreLabel}</p>
                          </>
                        ) : (
                          <span className="text-muted-foreground text-sm">Not scored</span>
                        )}
                      </div>
                    </div>
                    {hasScore && <Progress value={score} className={cn("h-3 mb-4 rounded-full", barColor)} />}
                    <EvidenceBasisBanner result={result} />
                    {result.inefficiencyExplanation && (
                      <div className="mt-4 rounded-lg border bg-muted/30 p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">What this score means for you</p>
                        <p className="text-sm text-muted-foreground leading-relaxed">{result.inefficiencyExplanation}</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })()}

            {/* Computed metrics */}
            {(result.totalCycleTimeMinutes || result.valueAddRatio !== null) && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: "Cycle Time", value: result.totalCycleTimeMinutes ? `${result.totalCycleTimeMinutes}m` : null, note: "Estimated total" },
                  { label: "Value-Add", value: result.valueAddRatio !== null && result.valueAddRatio !== undefined ? `${Math.round(result.valueAddRatio * 100)}%` : null, note: "Steps adding value" },
                  { label: "Bottlenecks", value: result.bottleneckCount !== null ? result.bottleneckCount : null, note: "Steps causing delay" },
                  { label: "Rework Loops", value: result.reworkCount !== null ? result.reworkCount : null, note: "Steps with rework" },
                ].filter(m => m.value !== null && m.value !== undefined).map(m => (
                  <Card key={m.label}>
                    <CardContent className="pt-3 pb-3 text-center">
                      <p className="text-2xl font-bold">{m.value}</p>
                      <p className="text-xs font-medium text-foreground">{m.label}</p>
                      <p className="text-[10px] text-muted-foreground">{m.note}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Key observations */}
            {result.keyObservations && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Key Observations</CardTitle>
                  <CardDescription>What the analysis found — review critically before accepting</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex justify-end mb-2">
                    {editingField !== "keyObservations" ? (
                      <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs" onClick={() => { setEditDraft(result.keyObservations); setEditingField("keyObservations"); }}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                    ) : (
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingField(null)} disabled={savingField}><X className="h-3.5 w-3.5" /> Cancel</Button>
                        <Button size="sm" className="h-7 text-xs gap-1" onClick={() => saveAnalysisField("keyObservations")} disabled={savingField}>{savingField ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save</Button>
                      </div>
                    )}
                  </div>
                  {editingField === "keyObservations" ? (
                    <Textarea value={editDraft} onChange={e => setEditDraft(e.target.value)} className="min-h-[200px] text-sm font-mono" />
                  ) : (
                    <KeyObservationsList content={result.keyObservations} />
                  )}
                </CardContent>
              </Card>
            )}

            {/* Automation opportunities */}
            {result.automationOpportunities && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Zap className="h-4 w-4 text-purple-500" /> Automation Opportunities
                  </CardTitle>
                  <CardDescription>Steps or activities that may be suitable for automation — validate with the team before committing</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex justify-end mb-2">
                    {editingField !== "automationOpportunities" ? (
                      <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs" onClick={() => { setEditDraft(result.automationOpportunities); setEditingField("automationOpportunities"); }}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                    ) : (
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingField(null)} disabled={savingField}><X className="h-3.5 w-3.5" /> Cancel</Button>
                        <Button size="sm" className="h-7 text-xs gap-1" onClick={() => saveAnalysisField("automationOpportunities")} disabled={savingField}>{savingField ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save</Button>
                      </div>
                    )}
                  </div>
                  {editingField === "automationOpportunities" ? (
                    <Textarea value={editDraft} onChange={e => setEditDraft(e.target.value)} className="min-h-[200px] text-sm font-mono" />
                  ) : (
                    <AutomationOpportunitiesList content={result.automationOpportunities} />
                  )}
                </CardContent>
              </Card>
            )}

            {/* Business case */}
            <BusinessCaseCard raw={result.businessCaseEstimate ?? null} />
            <BusinessCaseCalculatorPanel
              engId={engId}
              token={token}
              raw={result.businessCaseEstimate ?? null}
              onSaved={async () => { await refetch(); await refreshVisibilityStatus(); }}
            />

            {/* Benchmark comparison */}
            {result.benchmarkComparison && (
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">Benchmark Comparison</CardTitle>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
                      <AlertCircle className="h-3 w-3" /> Process metrics only — no external data
                    </span>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex justify-end mb-2">
                    {editingField !== "benchmarkComparison" ? (
                      <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs" onClick={() => { setEditDraft(result.benchmarkComparison); setEditingField("benchmarkComparison"); }}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                    ) : (
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingField(null)} disabled={savingField}><X className="h-3.5 w-3.5" /> Cancel</Button>
                        <Button size="sm" className="h-7 text-xs gap-1" onClick={() => saveAnalysisField("benchmarkComparison")} disabled={savingField}>{savingField ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save</Button>
                      </div>
                    )}
                  </div>
                  {editingField === "benchmarkComparison" ? (
                    <Textarea value={editDraft} onChange={e => setEditDraft(e.target.value)} className="min-h-[200px] text-sm font-mono" />
                  ) : (
                    <MarkdownContent content={result.benchmarkComparison} className="text-sm" />
                  )}
                </CardContent>
              </Card>
            )}

            {/* ── AS-IS Process Review — 4 Layer View ─────────────────────────── */}
            {asisSteps.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-primary" />
                    <CardTitle className="text-base">AS-IS Process Review</CardTitle>
                  </div>
                  <CardDescription>
                    Four distinct review layers — switch between views to interrogate the process from different angles
                  </CardDescription>
                  {/* Layer switcher */}
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {([
                      { id: "executive",   label: "Executive",   icon: Target,      desc: "Leadership summary" },
                      { id: "operational", label: "Operational", icon: Route,       desc: "Full process detail" },
                      { id: "evidence",    label: "Evidence",    icon: Database,    desc: "Per-step confidence" },
                      { id: "diagnostic",  label: "Diagnostic",  icon: Activity,    desc: "Issues & flags" },
                    ] as const).map(layer => (
                      <button
                        key={layer.id}
                        onClick={() => { setAsIsLayer(layer.id); track({ type: "analysis_tab_switched", engagementId: engId, tab: layer.id }); }}
                        className={cn(
                          "inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors",
                          asIsLayer === layer.id
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-muted/50 text-muted-foreground border-border hover:bg-muted"
                        )}
                      >
                        <layer.icon className="h-3 w-3" />
                        {layer.label}
                        <span className={cn("text-[10px]", asIsLayer === layer.id ? "opacity-70" : "opacity-50")}>— {layer.desc}</span>
                      </button>
                    ))}
                  </div>
                </CardHeader>

                <CardContent className="pt-0">
                  {/* ── EXECUTIVE LAYER ── */}
                  {asIsLayer === "executive" && (() => {
                    const bottlenecks = asisSteps.filter((s: any) => s.isBottleneck);
                    const rework = asisSteps.filter((s: any) => s.isRework);
                    const manuals = asisSteps.filter((s: any) => s.stepClass === "manual");
                    const nonValueAdd = asisSteps.filter((s: any) => !s.isValueAdd && s.stepType !== "start" && s.stepType !== "end");
                    const topWait = [...asisSteps].sort((a: any, b: any) => (b.waitTimeMinutes ?? 0) - (a.waitTimeMinutes ?? 0)).slice(0, 3);
                    const displaySteps = asisSteps
                      .filter((s: any) => s.stepType !== "start" && s.stepType !== "end")
                      .slice(0, 15);
                    return (
                      <div className="space-y-5">
                        {/* Summary stats */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                          {[
                            { label: "Total Steps", value: asisSteps.filter((s: any) => s.stepType !== "start" && s.stepType !== "end").length, note: "Content steps mapped", color: "text-foreground" },
                            { label: "Bottlenecks", value: bottlenecks.length, note: "Steps causing delay", color: bottlenecks.length > 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground" },
                            { label: "Rework Loops", value: rework.length, note: "Repetition identified", color: rework.length > 0 ? "text-orange-600 dark:text-orange-400" : "text-muted-foreground" },
                            { label: "Manual Steps", value: manuals.length, note: `${asisSteps.length > 0 ? Math.round(manuals.length / asisSteps.length * 100) : 0}% of total`, color: manuals.length > asisSteps.length * 0.5 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground" },
                          ].map(m => (
                            <div key={m.label} className="rounded-lg border bg-muted/30 p-3 text-center">
                              <p className={cn("text-2xl font-bold tabular-nums", m.color)}>{m.value}</p>
                              <p className="text-xs font-medium">{m.label}</p>
                              <p className="text-[10px] text-muted-foreground">{m.note}</p>
                            </div>
                          ))}
                        </div>

                        {/* Biggest wait states */}
                        {topWait.some((s: any) => s.waitTimeMinutes > 0) && (
                          <div>
                            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5" /> Highest Wait States
                            </p>
                            <div className="space-y-1.5">
                              {topWait.filter((s: any) => s.waitTimeMinutes > 0).map((s: any) => (
                                <div key={s.id} className="flex items-center gap-3 text-sm">
                                  <span className="flex-1 truncate font-medium">{s.stepName}</span>
                                  <span className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-2 py-0.5 rounded-full shrink-0">
                                    {s.waitTimeMinutes}m wait
                                  </span>
                                  {s.ownerRole && <span className="text-xs text-muted-foreground shrink-0">{s.ownerRole}</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Main process flow — simplified */}
                        <div>
                          <p className="text-xs font-bold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
                            <ArrowRight className="h-3.5 w-3.5" /> Main Process Flow ({displaySteps.length} steps)
                          </p>
                          <div className="flex flex-col gap-1.5">
                            {displaySteps.map((s: any, i: number) => (
                              <div key={s.id} className={cn(
                                "flex items-start gap-2.5 rounded-md border px-3 py-2",
                                s.isBottleneck ? "border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10" :
                                s.isRework ? "border-orange-200 dark:border-orange-500/30 bg-orange-50 dark:bg-orange-500/10" :
                                !s.isValueAdd ? "border-slate-200 dark:border-slate-700 bg-muted/30" :
                                "border-border bg-background"
                              )}>
                                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-bold mt-0.5">{i + 1}</span>
                                <div className="flex-1 min-w-0">
                                  <span className="text-sm font-medium">{s.stepName}</span>
                                  {(s.ownerRole || s.swimlane) && (
                                    <span className="text-[10px] text-muted-foreground ml-1.5">— {s.ownerRole ?? s.swimlane}</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {s.isBottleneck && <span className="text-[10px] text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-500/20 px-1.5 py-0.5 rounded font-semibold">BOTTLENECK</span>}
                                  {s.isRework && <span className="text-[10px] text-orange-700 dark:text-orange-300 bg-orange-100 dark:bg-orange-500/20 px-1.5 py-0.5 rounded font-semibold">REWORK</span>}
                                  {s.handleTimeMinutes > 0 && <span className="text-[10px] text-muted-foreground">{s.handleTimeMinutes}m</span>}
                                </div>
                              </div>
                            ))}
                          </div>
                          {nonValueAdd.length > 0 && (
                            <p className="text-xs text-muted-foreground mt-2 pl-1">
                              {nonValueAdd.length} of {displaySteps.length} steps do not directly add value to the process output
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* ── OPERATIONAL LAYER ── */}
                  {asIsLayer === "operational" && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground mb-3">
                        Detailed operational view — each step with role, system, controls, decision points, and path type
                      </p>
                      {asisSteps.map((s: any, i: number) => (
                        <div key={s.id} className={cn(
                          "rounded-lg border p-3 space-y-2",
                          s.pathType === "exception" ? "border-orange-200 dark:border-orange-500/30 bg-orange-50/50 dark:bg-orange-500/5" :
                          s.pathType === "rework" ? "border-red-200 dark:border-red-500/30 bg-red-50/50 dark:bg-red-500/5" :
                          "border-border"
                        )}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-bold mt-0.5">{i + 1}</span>
                              <div>
                                <span className="text-sm font-semibold">{s.stepName}</span>
                                {s.description && <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{s.description}</p>}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1 shrink-0">
                              {s.stepType === "decision" && <span className="text-[10px] bg-yellow-100 dark:bg-yellow-500/20 text-yellow-800 dark:text-yellow-300 px-1.5 py-0.5 rounded font-semibold">DECISION</span>}
                              {s.stepType === "control" && <span className="text-[10px] bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 px-1.5 py-0.5 rounded font-semibold">CONTROL</span>}
                              {s.pathType === "exception" && <span className="text-[10px] bg-orange-100 dark:bg-orange-500/20 text-orange-800 dark:text-orange-300 px-1.5 py-0.5 rounded font-semibold">EXCEPTION</span>}
                              {s.pathType === "rework" && <span className="text-[10px] bg-red-100 dark:bg-red-500/20 text-red-800 dark:text-red-300 px-1.5 py-0.5 rounded font-semibold">REWORK</span>}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground pl-7">
                            {(s.ownerRole || s.swimlane) && (
                              <span className="flex items-center gap-1"><User className="h-3 w-3" />{s.ownerRole ?? s.swimlane}</span>
                            )}
                            {s.systemTool && (
                              <span className="flex items-center gap-1"><Database className="h-3 w-3" />{s.systemTool}</span>
                            )}
                            {s.stepClass && (
                              <span className="flex items-center gap-1"><Settings className="h-3 w-3 opacity-60" />{s.stepClass}</span>
                            )}
                            {s.handleTimeMinutes > 0 && (
                              <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{s.handleTimeMinutes}m handle</span>
                            )}
                            {s.waitTimeMinutes > 0 && (
                              <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400"><ArrowUpDown className="h-3 w-3" />{s.waitTimeMinutes}m wait</span>
                            )}
                          </div>
                          {s.painPoints && (
                            <div className="pl-7">
                              <p className="text-[10px] font-bold uppercase tracking-wide text-red-600 dark:text-red-400 mb-0.5">Pain Points</p>
                              <p className="text-xs text-muted-foreground leading-relaxed">{s.painPoints}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* ── EVIDENCE LAYER ── */}
                  {asIsLayer === "evidence" && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground mb-3">
                        Evidence view — per-step confidence assessment based on captured data, timing, and source attribution
                      </p>
                      {asisSteps.filter((s: any) => s.stepType !== "start" && s.stepType !== "end").map((s: any) => {
                        const hasSource = !!(s.evidenceSource?.trim());
                        const hasTiming = s.handleTimeMinutes > 0 || s.waitTimeMinutes > 0;
                        const hasOwner = !!(s.ownerRole?.trim() || s.swimlane?.trim());
                        const hasSystem = !!(s.systemTool?.trim());
                        const hasPainPoints = !!(s.painPoints?.trim());
                        const evidenceCount = [hasSource, hasTiming, hasOwner, hasSystem, hasPainPoints].filter(Boolean).length;
                        const confidence = evidenceCount >= 4 ? "high" : evidenceCount >= 2 ? "medium" : "low";
                        const confConfig = {
                          high:   { label: "Observed", color: "text-green-700 dark:text-green-400", bg: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30" },
                          medium: { label: "Partially Evidenced", color: "text-amber-700 dark:text-amber-400", bg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" },
                          low:    { label: "Inferred", color: "text-red-600 dark:text-red-400", bg: "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30" },
                        }[confidence];
                        return (
                          <div key={s.id} className="rounded-lg border border-border p-3">
                            <div className="flex items-start justify-between gap-2 mb-2">
                              <span className="text-sm font-medium">{s.stepName}</span>
                              <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0", confConfig.bg, confConfig.color)}>
                                {confConfig.label}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                              {[
                                { label: "Owner", ok: hasOwner, value: s.ownerRole ?? s.swimlane, icon: User },
                                { label: "System", ok: hasSystem, value: s.systemTool, icon: Database },
                                { label: "Timing", ok: hasTiming, value: hasTiming ? `${(s.handleTimeMinutes ?? 0) + (s.waitTimeMinutes ?? 0)}m total` : null, icon: Clock },
                                { label: "Source", ok: hasSource, value: s.evidenceSource, icon: FileText },
                                { label: "Pain Points", ok: hasPainPoints, value: hasPainPoints ? "Documented" : null, icon: AlertTriangle },
                              ].map(attr => (
                                <div key={attr.label} className={cn(
                                  "rounded-md border p-2 text-center",
                                  attr.ok ? "border-green-200 dark:border-green-500/30 bg-green-50/50 dark:bg-green-500/5" : "border-dashed border-slate-200 dark:border-slate-700 bg-muted/20"
                                )}>
                                  {attr.ok ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-green-600 dark:text-green-400 mx-auto mb-1" />
                                  ) : (
                                    <XCircle className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600 mx-auto mb-1" />
                                  )}
                                  <p className="text-[10px] font-semibold text-foreground">{attr.label}</p>
                                  {attr.ok && attr.value && (
                                    <p className="text-[9px] text-muted-foreground truncate mt-0.5" title={String(attr.value)}>{attr.value}</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* ── DIAGNOSTIC LAYER ── */}
                  {asIsLayer === "diagnostic" && (() => {
                    const flagGroups = [
                      {
                        id: "bottleneck", label: "Bottlenecks", icon: AlertTriangle,
                        color: "border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10",
                        badge: "bg-red-100 dark:bg-red-500/20 text-red-800 dark:text-red-300",
                        steps: asisSteps.filter((s: any) => s.isBottleneck),
                        desc: "Steps that slow the process and accumulate work — primary targets for redesign",
                      },
                      {
                        id: "rework", label: "Rework Loops", icon: Repeat,
                        color: "border-orange-200 dark:border-orange-500/30 bg-orange-50 dark:bg-orange-500/10",
                        badge: "bg-orange-100 dark:bg-orange-500/20 text-orange-800 dark:text-orange-300",
                        steps: asisSteps.filter((s: any) => s.isRework || s.pathType === "rework"),
                        desc: "Steps where work is repeated or sent back — each occurrence adds cost and time",
                      },
                      {
                        id: "manual", label: "Manual-Only Steps", icon: User,
                        color: "border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10",
                        badge: "bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300",
                        steps: asisSteps.filter((s: any) => s.stepClass === "manual" && s.stepType !== "start" && s.stepType !== "end"),
                        desc: "Steps performed entirely by hand — highest automation and error risk",
                      },
                      {
                        id: "automation", label: "Automation Candidates", icon: Zap,
                        color: "border-purple-200 dark:border-purple-500/30 bg-purple-50 dark:bg-purple-500/10",
                        badge: "bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300",
                        steps: asisSteps.filter((s: any) => s.isAutomationCandidate),
                        desc: "Steps flagged as suitable for automation — validate with the team before committing",
                      },
                      {
                        id: "control", label: "Controls & Approvals", icon: ShieldCheck,
                        color: "border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10",
                        badge: "bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300",
                        steps: asisSteps.filter((s: any) => s.stepType === "control" || s.stepType === "approval"),
                        desc: "Control and approval steps — assess whether each is necessary and appropriately placed",
                      },
                      {
                        id: "wait", label: "High-Wait Steps", icon: Clock,
                        color: "border-yellow-200 dark:border-yellow-500/30 bg-yellow-50 dark:bg-yellow-500/10",
                        badge: "bg-yellow-100 dark:bg-yellow-500/20 text-yellow-800 dark:text-yellow-300",
                        steps: asisSteps.filter((s: any) => (s.waitTimeMinutes ?? 0) >= 60),
                        desc: "Steps with waiting time over 60 minutes — significant drag on cycle time",
                      },
                    ].filter(g => g.steps.length > 0);

                    return (
                      <div className="space-y-4">
                        <p className="text-xs text-muted-foreground">
                          Diagnostic overlay — issues and flags identified across {asisSteps.length} AS-IS steps. Use this view to prioritise root cause investigation.
                        </p>
                        {flagGroups.length === 0 && (
                          <div className="text-center py-8 text-muted-foreground text-sm">
                            No issues flagged yet — ensure step attributes (bottleneck, rework, automation flags) are set when mapping process steps
                          </div>
                        )}
                        {flagGroups.map(g => (
                          <div key={g.id} className={cn("rounded-lg border p-4", g.color)}>
                            <div className="flex items-center gap-2 mb-2">
                              <g.icon className="h-4 w-4 shrink-0" />
                              <span className="text-sm font-semibold">{g.label}</span>
                              <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full", g.badge)}>{g.steps.length}</span>
                            </div>
                            <p className="text-xs text-muted-foreground mb-3">{g.desc}</p>
                            <div className="flex flex-wrap gap-2">
                              {g.steps.map((s: any) => (
                                <div key={s.id} className="flex items-center gap-1.5 bg-white/80 dark:bg-card/80 border border-current/10 rounded-md px-2.5 py-1.5">
                                  <span className="text-xs font-medium">{s.stepName}</span>
                                  {(s.handleTimeMinutes > 0 || s.waitTimeMinutes > 0) && (
                                    <span className="text-[10px] text-muted-foreground">
                                      {s.handleTimeMinutes > 0 ? `${s.handleTimeMinutes}m` : ""}{s.waitTimeMinutes > 0 ? ` +${s.waitTimeMinutes}m wait` : ""}
                                    </span>
                                  )}
                                  {s.ownerRole && <span className="text-[10px] text-muted-foreground">· {s.ownerRole}</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </CardContent>
              </Card>
            )}

            {/* Root causes */}
            {rootCauses.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4 text-muted-foreground" />
                      <CardTitle className="text-base">Root Causes ({rootCauses.length})</CardTitle>
                    </div>
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setShowAddRcDialog(true)}>
                      <Plus className="h-3.5 w-3.5" />Add Root Cause
                    </Button>
                  </div>
                  <CardDescription>Ranked by evidence strength — confidence level and opportunity sizing shown on each finding</CardDescription>
                </CardHeader>
                <CardContent>
                  {/* Legend */}
                  <div className="flex gap-2 mb-4 flex-wrap">
                    <div className="flex items-center gap-1.5 text-xs text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 px-2.5 py-1 rounded-full">
                      <CheckCircle2 className="h-3 w-3" /><span>Proven — well-evidenced</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-2.5 py-1 rounded-full">
                      <HelpCircle className="h-3 w-3" /><span>Likely — partially evidenced</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-red-600 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-2.5 py-1 rounded-full">
                      <AlertTriangle className="h-3 w-3" /><span>Hypothesis — validate before acting</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {rootCauses.map((rc: any, i: number) => {
                      const level = getConfidenceLevel(rc, i);
                      const style = confStyle(level);
                      const ConfIcon = style.icon;
                      const isExpanded = expandedIds.has(rc.id);

                      return (
                        <div key={rc.id} className={cn("border rounded-lg overflow-hidden", style.bg, rc.excludedFromReport && "opacity-60 border-dashed")}>
                          <div className="flex items-start">
                            <button
                              className="flex-1 flex items-start gap-3 p-3 text-left min-w-0"
                              onClick={() => toggleExpand(rc.id)}
                            >
                              <ConfIcon className={cn("h-4 w-4 shrink-0 mt-0.5", style.color)} />
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <SeverityBadge severity={rc.severity} />
                                  <span className="text-sm font-medium">{i + 1}. {rc.title}</span>
                                  {rc.excludedFromReport && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border bg-slate-100 dark:bg-slate-700 border-slate-300 dark:border-slate-500 text-slate-500 dark:text-slate-400">
                                      <EyeOff className="h-2.5 w-2.5" />Excluded from report
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                  {rc.category && (
                                    <span className={cn("text-xs px-1.5 py-0.5 rounded-full capitalize", categoryColors[rc.category] ?? "bg-gray-100 text-gray-800")}>
                                      {rc.category}
                                    </span>
                                  )}
                                  {rc.impactedKpi && (
                                    <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600 px-2 py-0.5 rounded-full">
                                      <TrendingDown className="h-3 w-3" /> {rc.impactedKpi}
                                    </span>
                                  )}
                                  {rc.confidenceLevel
                                    ? <EvidenceLevelPill confidenceLevel={rc.confidenceLevel} />
                                    : <ConfidencePill level={level} />
                                  }
                                  {rc.clientFeedbackResponse && (
                                    <span className={cn(
                                      "inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border",
                                      rc.clientFeedbackResponse === "accurate"   ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400" :
                                      rc.clientFeedbackResponse === "partial"    ? "bg-amber-50  dark:bg-amber-500/10  border-amber-200  dark:border-amber-500/30  text-amber-700  dark:text-amber-400"  :
                                                                                   "bg-red-50    dark:bg-red-500/10    border-red-200    dark:border-red-500/30    text-red-700    dark:text-red-400"
                                    )}>
                                      {rc.clientFeedbackResponse === "accurate" ? <CheckCircle2 className="h-2.5 w-2.5" /> : rc.clientFeedbackResponse === "partial" ? <Minus className="h-2.5 w-2.5" /> : <XCircle className="h-2.5 w-2.5" />}
                                      Client: {rc.clientFeedbackResponse === "accurate" ? "Accurate" : rc.clientFeedbackResponse === "partial" ? "Partial" : "Disputed"}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="shrink-0 mt-0.5">
                                {isExpanded ? <EyeOff className="h-3.5 w-3.5 text-muted-foreground" /> : <Eye className="h-3.5 w-3.5 text-muted-foreground" />}
                              </div>
                            </button>
                            <div className="flex items-center gap-0.5 p-2 shrink-0 mt-1">
                              <button onClick={(e) => openEditRc(rc, e)} className="h-6 w-6 flex items-center justify-center rounded hover:bg-black/10 text-muted-foreground hover:text-foreground" title="Edit root cause">
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={(e) => toggleExcludeRc(rc, e)}
                                className={cn("h-6 w-6 flex items-center justify-center rounded hover:bg-black/10", rc.excludedFromReport ? "text-amber-500 hover:text-amber-600" : "text-muted-foreground hover:text-foreground")}
                                title={rc.excludedFromReport ? "Include in report" : "Exclude from report"}
                              >
                                {rc.excludedFromReport ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                              </button>
                              <button onClick={(e) => deleteRc(rc.id, e)} className="h-6 w-6 flex items-center justify-center rounded hover:bg-red-50 dark:hover:bg-red-500/10 text-muted-foreground hover:text-red-600" title="Delete root cause">
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="px-4 pb-4 pt-2 border-t border-current/10 space-y-3">

                              {/* ── Causal Chain Flow ─────────────────────────── */}
                              {(rc.symptomDescription || rc.impactedKpi || rc.expectedKpiEffect) && (() => {
                                const chainNodes = [
                                  rc.symptomDescription ? { label: "Observable Symptom", value: rc.symptomDescription, color: "bg-amber-500/10 border-amber-400/40 text-amber-800 dark:text-amber-300", dot: "bg-amber-400" } : null,
                                  (rc.linkedCanonicalStepKeys?.length > 0 || rc.linkedStepNames) ? {
                                    label: "Affected Steps",
                                    value: (Array.isArray(rc.linkedCanonicalStepKeys) && rc.linkedCanonicalStepKeys.length > 0)
                                      ? rc.linkedCanonicalStepKeys.slice(0, 2).join(", ") + (rc.linkedCanonicalStepKeys.length > 2 ? ` +${rc.linkedCanonicalStepKeys.length - 2}` : "")
                                      : rc.linkedStepNames?.split(",").slice(0, 2).join(", ") ?? "",
                                    color: "bg-violet-500/10 border-violet-400/40 text-violet-800 dark:text-violet-300",
                                    dot: "bg-violet-400",
                                  } : null,
                                  rc.impactedKpi ? { label: "KPI Degraded", value: rc.impactedKpi, color: "bg-slate-500/10 border-slate-400/40 text-slate-700 dark:text-slate-300", dot: "bg-slate-400" } : null,
                                  rc.expectedKpiEffect ? { label: "Expected Improvement", value: rc.expectedKpiEffect.length > 90 ? rc.expectedKpiEffect.slice(0, 87) + "…" : rc.expectedKpiEffect, color: "bg-emerald-500/10 border-emerald-400/40 text-emerald-800 dark:text-emerald-300", dot: "bg-emerald-400" } : null,
                                  rc.confidenceLevel ? {
                                    label: "Evidence Level",
                                    value: rc.confidenceLevel === "proven" ? "Proven — well-evidenced" : rc.confidenceLevel === "likely" ? "Likely — partially supported" : "Hypothesis — validate before acting",
                                    color: rc.confidenceLevel === "proven" ? "bg-green-500/10 border-green-400/40 text-green-800 dark:text-green-300" : rc.confidenceLevel === "likely" ? "bg-amber-500/10 border-amber-400/40 text-amber-800 dark:text-amber-300" : "bg-red-500/10 border-red-400/40 text-red-800 dark:text-red-300",
                                    dot: rc.confidenceLevel === "proven" ? "bg-green-400" : rc.confidenceLevel === "likely" ? "bg-amber-400" : "bg-red-400",
                                  } : null,
                                ].filter(Boolean) as { label: string; value: string; color: string; dot: string }[];
                                if (chainNodes.length < 2) return null;
                                return (
                                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-card/60 p-3">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2.5 flex items-center gap-1.5">
                                      <GitMerge className="h-3 w-3" />Causal Chain
                                    </p>
                                    <div className="flex flex-col gap-1">
                                      {chainNodes.map((node, ni) => (
                                        <div key={ni} className="flex items-start gap-2">
                                          <div className="flex flex-col items-center shrink-0 pt-0.5">
                                            <div className={cn("w-2 h-2 rounded-full shrink-0", node.dot)} />
                                            {ni < chainNodes.length - 1 && (
                                              <div className="w-0.5 h-3 bg-slate-200 dark:bg-slate-700 my-0.5" />
                                            )}
                                          </div>
                                          <div className={cn("flex-1 rounded border px-2 py-1 mb-0.5", node.color)}>
                                            <span className="text-[9px] font-bold uppercase tracking-widest block opacity-60 leading-none mb-0.5">{node.label}</span>
                                            <span className="text-xs leading-snug">{node.value}</span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                );
                              })()}

                              {/* Observable symptom banner */}
                              {rc.symptomDescription && (
                                <div className="flex items-start gap-2.5 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg">
                                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                  <div>
                                    <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400 mb-0.5">Observable Symptom</p>
                                    <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">{rc.symptomDescription}</p>
                                  </div>
                                </div>
                              )}

                              {/* Root cause category + impacted KPI */}
                              <div className="flex flex-wrap gap-1.5 items-center">
                                <RootCauseCategoryBadge category={rc.rootCauseCategory} />
                                {rc.impactedKpi && (
                                  <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600 px-2 py-0.5 rounded-full">
                                    <TrendingDown className="h-3 w-3" /> {rc.impactedKpi}
                                  </span>
                                )}
                                {rc.linkedStepNames && (
                                  rc.linkedStepNames.split(",").map((s: string) => s.trim()).filter(Boolean).map((s: string, si: number) => (
                                    <span key={si} className="inline-flex items-center gap-1 text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-600">
                                      <LayoutList className="h-2.5 w-2.5 opacity-60" />{s}
                                    </span>
                                  ))
                                )}
                              </div>

                              {/* Description */}
                              <p className="text-sm text-muted-foreground leading-relaxed">{rc.description}</p>

                              {/* Opportunity size */}
                              {rc.opportunitySize && (
                                <div className="flex items-start gap-2.5 p-3 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-lg">
                                  <TrendingDown className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                  <div className="flex-1 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <p className="text-xs font-semibold text-blue-800 dark:text-blue-300">Opportunity</p>
                                      <OpportunityEstimateTypeBadge type={rc.opportunityEstimateType} />
                                    </div>
                                    <p className="text-xs text-blue-700 dark:text-blue-400 leading-relaxed">{rc.opportunitySize}</p>
                                  </div>
                                </div>
                              )}

                              {/* Expected KPI effect */}
                              {rc.expectedKpiEffect && (
                                <div className="flex items-start gap-2.5 p-3 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-lg">
                                  <TrendingDown className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 rotate-180" />
                                  <div>
                                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 mb-0.5">Expected KPI Effect if Resolved</p>
                                    <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">{rc.expectedKpiEffect}</p>
                                  </div>
                                </div>
                              )}

                              {/* 2B — Regulatory implication */}
                              {rc.regulatoryImplication && (
                                <div className="flex items-start gap-2.5 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg">
                                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                  <div>
                                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-0.5">Regulatory Note</p>
                                    <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">{rc.regulatoryImplication}</p>
                                  </div>
                                </div>
                              )}

                              {/* Canonical step keys from AI */}
                              {Array.isArray(rc.linkedCanonicalStepKeys) && rc.linkedCanonicalStepKeys.length > 0 && (
                                <div>
                                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1.5">Implicated Process Steps</p>
                                  <div className="flex flex-wrap gap-1">
                                    {(rc.linkedCanonicalStepKeys as string[]).map((s, si) => (
                                      <span key={si} className="inline-flex items-center gap-1 text-xs bg-violet-50 dark:bg-violet-500/10 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30 px-2 py-0.5 rounded-full">
                                        <LayoutList className="h-2.5 w-2.5 opacity-60" />{s}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* 2C — Hypothesis validation questions */}
                              {rc.confidenceLevel === "hypothesis" && rc.hypothesisQuestions && (() => {
                                let qs: string[] = [];
                                try { qs = JSON.parse(rc.hypothesisQuestions); } catch { qs = []; }
                                if (!qs.length) return null;
                                const isOpen = hypothesisQsOpen.has(rc.id);
                                return (
                                  <div className="rounded-lg border border-violet-200 dark:border-violet-500/30 overflow-hidden">
                                    <button
                                      onClick={() => setHypothesisQsOpen(s => { const n = new Set(s); isOpen ? n.delete(rc.id) : n.add(rc.id); return n; })}
                                      className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-violet-50 dark:bg-violet-500/10 text-left hover:bg-violet-100 dark:hover:bg-violet-500/20 transition-colors"
                                    >
                                      <span className="flex items-center gap-2 text-xs font-semibold text-violet-800 dark:text-violet-300">
                                        <HelpCircle className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                                        How to validate this hypothesis
                                      </span>
                                      {isOpen ? <ChevronUp className="h-3.5 w-3.5 text-violet-500" /> : <ChevronDown className="h-3.5 w-3.5 text-violet-500" />}
                                    </button>
                                    {isOpen && (
                                      <ul className="px-3 py-2.5 space-y-2 bg-white dark:bg-card/60">
                                        {qs.map((q, qi) => (
                                          <li key={qi} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                            <span className="shrink-0 font-bold text-violet-600 dark:text-violet-400 mt-0.5">{qi + 1}.</span>
                                            {q}
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* 5 Whys — visual chain */}
                              {rc.whyChain && (
                                <div className="bg-white dark:bg-card/60 rounded-md p-3 border border-slate-200 dark:border-slate-700">
                                  <p className="text-xs font-semibold text-muted-foreground mb-2.5 flex items-center gap-1.5">
                                    <GitMerge className="h-3.5 w-3.5" />5 Whys Chain
                                  </p>
                                  <WhyChainRenderer whyChain={rc.whyChain} />
                                </div>
                              )}

                              {/* Evidence Drilldown */}
                              <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                                <button
                                  className="w-full flex items-center justify-between px-3 py-2.5 bg-slate-50 dark:bg-muted/30 text-left hover:bg-slate-100 dark:hover:bg-muted/50 transition-colors"
                                  onClick={() => loadEvidence(rc.id)}
                                >
                                  <div className="flex items-center gap-2">
                                    <Link2 className="h-3.5 w-3.5 text-slate-500" />
                                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Evidence Sources</span>
                                    {evidenceData[rc.id]?.linkedIds?.length ? (
                                      <span className="text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded-full font-medium">
                                        {evidenceData[rc.id].linkedIds.length} linked
                                      </span>
                                    ) : null}
                                  </div>
                                  {loadingEvidenceIds.has(rc.id) ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                                  ) : evidencePanelIds.has(rc.id) ? (
                                    <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                                  )}
                                </button>

                                {evidencePanelIds.has(rc.id) && evidenceData[rc.id] && (
                                  <div className="p-3 space-y-3">
                                    {/* Linked sources */}
                                    {evidenceData[rc.id].linkedSources.length > 0 ? (
                                      <div>
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-green-700 dark:text-green-400 mb-1.5">Linked Evidence ({evidenceData[rc.id].linkedSources.length})</p>
                                        <div className="space-y-1.5">
                                          {evidenceData[rc.id].linkedSources.map((s: any) => (
                                            <div key={s.id} className="flex items-center justify-between gap-2 p-2 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 rounded-md">
                                              <div className="flex items-center gap-2 min-w-0">
                                                <FileText className="h-3.5 w-3.5 text-green-600 shrink-0" />
                                                <div className="min-w-0">
                                                  <p className="text-xs font-medium truncate">{s.sourceName || s.fileName}</p>
                                                  <p className="text-[10px] text-muted-foreground capitalize">{s.sourceType?.replace(/_/g, " ")}</p>
                                                </div>
                                              </div>
                                              <button
                                                onClick={() => toggleEvidenceLink(rc.id, s.id)}
                                                disabled={linkingEvidenceId === s.id}
                                                className="shrink-0 text-[10px] text-red-600 dark:text-red-400 hover:underline flex items-center gap-1"
                                              >
                                                {linkingEvidenceId === s.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Unlink className="h-3 w-3" />}
                                                Unlink
                                              </button>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    ) : (
                                      <p className="text-xs text-muted-foreground">No evidence sources linked yet. Link sources below to build the evidence trail for this root cause.</p>
                                    )}

                                    {/* Available sources to link */}
                                    {evidenceData[rc.id].availableSources.length > 0 && (
                                      <div>
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1.5">Available Sources — click to link</p>
                                        <div className="space-y-1.5">
                                          {evidenceData[rc.id].availableSources.map((s: any) => (
                                            <div key={s.id} className="flex items-center justify-between gap-2 p-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-md">
                                              <div className="flex items-center gap-2 min-w-0">
                                                <Database className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                                <div className="min-w-0">
                                                  <p className="text-xs font-medium truncate">{s.sourceName || s.fileName}</p>
                                                  <p className="text-[10px] text-muted-foreground capitalize">{s.sourceType?.replace(/_/g, " ")}</p>
                                                </div>
                                              </div>
                                              <button
                                                onClick={() => toggleEvidenceLink(rc.id, s.id)}
                                                disabled={linkingEvidenceId === s.id}
                                                className="shrink-0 text-[10px] text-primary hover:underline flex items-center gap-1"
                                              >
                                                {linkingEvidenceId === s.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Link2 className="h-3 w-3" />}
                                                Link
                                              </button>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    {evidenceData[rc.id].availableSources.length === 0 && evidenceData[rc.id].linkedSources.length === 0 && (
                                      <p className="text-xs text-muted-foreground text-center py-2">No evidence sources uploaded yet. Add sources in the Capture phase.</p>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Known vs Unknown */}
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                <div className="bg-green-50 dark:bg-green-500/10 border border-green-100 dark:border-green-500/20 rounded-md p-2.5">
                                  <div className="flex items-center gap-1.5 mb-1.5">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                                    <p className="text-xs font-semibold text-green-800 dark:text-green-300">What we know</p>
                                  </div>
                                  <p className="text-xs text-green-700 dark:text-green-400">
                                    {level === "high"
                                      ? "This finding is supported by multiple captured process steps and discovery data."
                                      : level === "medium"
                                      ? "This finding is supported by some evidence from the captured process steps."
                                      : "This finding is based on patterns observed in the process, but requires additional validation."}
                                  </p>
                                </div>
                                <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 rounded-md p-2.5">
                                  <div className="flex items-center gap-1.5 mb-1.5">
                                    <HelpCircle className="h-3.5 w-3.5 text-amber-600" />
                                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">What's uncertain</p>
                                  </div>
                                  <p className="text-xs text-amber-700 dark:text-amber-400">
                                    {level === "high"
                                      ? "Frequency and full business impact require validation with the team before committing."
                                      : level === "medium"
                                      ? "Root cause link needs further investigation. Verify with process owners before proceeding."
                                      : "This is an AI inference based on limited evidence. Validate with stakeholders before accepting."}
                                  </p>
                                </div>
                              </div>

                              {level === "low" && (
                                <div className="flex items-start gap-2 p-2.5 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-md text-xs text-red-700 dark:text-red-400">
                                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                  <span><strong>Action required:</strong> This finding needs validation with process owners before it can be used to justify recommendations. Do not advance to Design until this is confirmed or ruled out.</span>
                                </div>
                              )}

                              <div className="flex justify-end pt-1">
                                <AnnotationButton engId={engId} targetType="root_cause" targetId={rc.id} />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* Traceability Chain — hidden until recommendations exist in Design */}
        {showTracePanel !== false && (
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <GitMerge className="h-4 w-4 text-muted-foreground" />
                <CardTitle className="text-base">Traceability Chain</CardTitle>
              </div>
              <CardDescription>
                Evidence → Root Cause → Recommendation → SOP → Expected KPI Effect. Chains are built as Design progresses.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TraceabilityChainPanel engId={engId} hideWhenEmpty onData={setShowTracePanel} />
            </CardContent>
          </Card>
        )}

        {/* Interactive section visibility — controls what client sees in report */}
        {result && (
          <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/20 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="text-sm font-medium text-blue-900 dark:text-blue-200">Client visibility — Report sections</span>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1.5 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 shrink-0"
                onClick={() => window.open(`/portal/engagement/${engId}/analysis?preview=1`, "_blank")}
              >
                <ExternalLink className="h-3 w-3" />
                Preview as client
              </Button>
            </div>
            <p className="text-xs text-blue-700/70 dark:text-blue-400/70">Toggle the eye icon to hide or show each section for the client. Hidden sections are marked grey.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {([
                { id: "assessment", label: "Overall Assessment", desc: "Inefficiency score & explanation" },
                { id: "findings", label: "Key Findings", desc: "Summary & key observations" },
                { id: "root_causes", label: "Root Causes", desc: "All root cause findings" },
                { id: "automation", label: "Automation Opportunities", desc: "Process automation ops" },
                { id: "bizcase", label: "Business Case", desc: "ROI estimates & impact" },
                { id: "context", label: "Industry Context", desc: "Benchmark comparisons" },
              ] as const).map(({ id, label, desc }) => {
                const isHidden = hiddenSections.includes(id);
                const isToggling = togglingSection === id;
                return (
                  <div
                    key={id}
                    className={`flex items-center justify-between gap-2 rounded-md px-3 py-2 border transition-colors ${isHidden ? "border-slate-200 dark:border-slate-700 bg-white/40 dark:bg-slate-800/30" : "border-green-200 dark:border-green-800/50 bg-green-50/60 dark:bg-green-900/10"}`}
                  >
                    <div className="min-w-0">
                      <p className={`text-xs font-medium truncate ${isHidden ? "text-slate-400 dark:text-slate-500 line-through" : "text-slate-700 dark:text-slate-300"}`}>{label}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">{desc}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className={`h-6 w-6 p-0 shrink-0 rounded-full ${isHidden ? "text-slate-400 hover:text-green-600 hover:bg-green-100 dark:hover:bg-green-900/30" : "text-green-600 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"}`}
                      onClick={() => toggleSection(id)}
                      disabled={!!togglingSection}
                      title={isHidden ? "Show to client" : "Hide from client"}
                    >
                      {isToggling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                );
              })}
            </div>
            {hiddenSections.length > 0 && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                <EyeOff className="h-3 w-3 shrink-0" />
                {hiddenSections.length} section{hiddenSections.length > 1 ? "s" : ""} hidden from client
              </p>
            )}
          </div>
        )}
        {!result && <PhaseClientVisibilityPanel phase="analysis" engId={engId} />}

        <div className="flex items-center justify-between pt-4 border-t gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Report-level release — controls whether the client can see the diagnostic report */}
            {result && (
              reportReleased ? (
                <>
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <Eye className="h-3.5 w-3.5 text-green-500" />Report visible to client
                  </span>
                  <Button variant="outline" size="sm" onClick={() => releaseReport(false)} disabled={releasingReport}
                    className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
                    {releasingReport ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <EyeOff className="h-3.5 w-3.5" />}
                    Hide report from client
                  </Button>
                </>
              ) : (
                <Button variant="default" onClick={() => releaseReport(true)} disabled={releasingReport} className="gap-2">
                  {releasingReport ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                  Release Report to Client
                </Button>
              )
            )}
            {/* Phase-level release — unlocks the Diagnose phase in the client portal */}
            <Button variant="outline" onClick={releaseToClient}
              disabled={releasing || (engagement as any)?.clientVisiblePhase >= 3}
              className="gap-2">
              <Users className="h-4 w-4" />
              {releasing ? "Releasing…" : (engagement as any)?.clientVisiblePhase >= 3 ? "Phase released to client" : "Release Phase to Client"}
            </Button>
            {(engagement as any)?.clientVisiblePhase >= 3 && (
              <>
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />Client can see this phase
                </span>
                <Button variant="outline" size="sm" onClick={revokeFromClient} disabled={revoking} className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
                  {revoking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <EyeOff className="h-3.5 w-3.5" />}
                  Pull back
                </Button>
              </>
            )}
          </div>
          {(engagement as any)?.currentPhase > 3 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground border rounded px-2 py-1">✓ Diagnose complete</span>
              {!confirmRevert ? (
                <Button variant="ghost" size="sm" onClick={() => setConfirmRevert(true)} className="h-7 text-xs text-destructive/70 hover:text-destructive hover:bg-destructive/10 gap-1">
                  <RotateCcw className="h-3 w-3" />Revert
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-destructive font-medium">Revert to Diagnose?</span>
                  <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={revertPhase} disabled={reverting}>
                    {reverting ? <Loader2 className="h-3 w-3 animate-spin" /> : "Yes, revert"}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmRevert(false)}>Cancel</Button>
                </div>
              )}
            </div>
          ) : (
            <Button onClick={() => advancePhase()} disabled={advancing}>
              {advancing ? "Advancing…" : "Complete Diagnose → Design"}
              {!advancing && <ChevronRight className="h-4 w-4 ml-2" />}
            </Button>
          )}
        </div>
      </div>

      {/* Post-Diagnostic Proposal Modal (Part 10C) */}
      <Dialog open={showProposalModal} onOpenChange={setShowProposalModal}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" />
              Post-Diagnostic Proposal
            </DialogTitle>
            <DialogDescription>
              Draft proposal document for the client — review, edit in your word processor, then mark as sent.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {proposal?.content ? (
              <div className="rounded-lg border border-border bg-muted/20 p-5">
                <p className="text-sm leading-relaxed whitespace-pre-line font-serif">{proposal.content}</p>
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <p>No proposal content yet — generate one using the button above.</p>
              </div>
            )}
            {proposal?.markedSentAt && (
              <div className="flex items-center gap-2 text-xs text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 rounded-lg px-3 py-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                Marked as sent on {new Date(proposal.markedSentAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
              </div>
            )}
          </div>
          <DialogFooter className="gap-2 flex-wrap">
            <Button variant="outline" onClick={generateProposal} disabled={generatingProposal} className="gap-2">
              <Play className={cn("h-4 w-4", generatingProposal && "animate-pulse")} />
              {generatingProposal ? "Regenerating…" : "Regenerate"}
            </Button>
            {proposal?.content && (
              <Button variant="outline" onClick={() => navigator.clipboard?.writeText(proposal.content).then(() => toast({ title: "Copied to clipboard" }))} className="gap-2">
                <Copy className="h-4 w-4" /> Copy Text
              </Button>
            )}
            {proposal && !proposal.markedSentAt && (
              <Button onClick={async () => {
                try {
                  const result = await apiFetch<any>(`/engagements/${engId}/post-diagnostic-proposal`, token, {
                    method: "PATCH",
                    body: JSON.stringify({ markedSentAt: new Date().toISOString(), isDraft: false }),
                  });
                  setProposal(result);
                  toast({ title: "Marked as sent" });
                } catch (err: any) {
                  toast({ title: "Failed", description: err.message, variant: "destructive" });
                }
              }} className="gap-2">
                <Send className="h-4 w-4" /> Mark as Sent
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Follow-on Suggestion Modal (Part 4) */}
      <Dialog open={showFollowOnModal} onOpenChange={open => { if (!open) setShowFollowOnModal(false); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-primary" />
              Follow-on Engagement Suggestion
            </DialogTitle>
            <DialogDescription>
              Recommended follow-on engagement based on findings from this programme.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border bg-muted/30 p-4 text-sm whitespace-pre-line leading-relaxed text-foreground">
            {followOnSuggestion ?? "No suggestion available."}
          </div>
          <DialogFooter>
            {followOnSuggestion && (
              <Button variant="outline" className="gap-2" onClick={() => navigator.clipboard?.writeText(followOnSuggestion).then(() => toast({ title: "Copied to clipboard" }))}>
                <Copy className="h-4 w-4" /> Copy
              </Button>
            )}
            <Button onClick={() => setShowFollowOnModal(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Phase Gate Blocker Dialog */}
      <Dialog open={!!gateBlocked} onOpenChange={open => { if (!open) setGateBlocked(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
              Phase Gate — Requirements Not Met
            </DialogTitle>
            <DialogDescription>
              The following criteria must be met before advancing to the Design phase. You may override as the consultant.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {gateBlocked?.reasons.length ? (
              <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-500/5 p-3 space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-red-700 dark:text-red-400">Blockers</p>
                {gateBlocked.reasons.map((r, i) => (
                  <div key={i} className="flex items-start gap-2 text-sm text-red-800 dark:text-red-300">
                    <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <span>{r}</span>
                  </div>
                ))}
              </div>
            ) : null}
            {gateBlocked?.actions.length ? (
              <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">Recommended Actions</p>
                {gateBlocked.actions.map((a, i) => (
                  <div key={i} className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
                    <ChevronRight className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <span>{a}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setGateBlocked(null)}>Go Back</Button>
            <Button variant="destructive" onClick={overrideGate} disabled={overriding || advancing}>
              {overriding ? "Overriding…" : "Override Gate & Advance"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Root Cause Dialog */}
      <Dialog open={!!editingRc} onOpenChange={(open) => { if (!open) setEditingRc(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Root Cause</DialogTitle>
            <DialogDescription>Update the details for this root cause finding.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div>
              <Label className="text-xs font-medium">Title</Label>
              <Input className="mt-1" value={editRcForm.title} onChange={e => setEditRcForm(f => ({ ...f, title: e.target.value }))} />
            </div>
            <div>
              <Label className="text-xs font-medium">Description</Label>
              <Textarea className="mt-1 min-h-[80px]" value={editRcForm.description} onChange={e => setEditRcForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">Severity</Label>
                <Select value={editRcForm.severity} onValueChange={v => setEditRcForm(f => ({ ...f, severity: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["critical","high","medium","low"].map(s => <SelectItem key={s} value={s} className="text-xs capitalize">{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-medium">Category</Label>
                <Select value={editRcForm.category} onValueChange={v => setEditRcForm(f => ({ ...f, category: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["process","people","technology","data","governance","other"].map(c => <SelectItem key={c} value={c} className="text-xs capitalize">{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs font-medium">Impacted KPI</Label>
              <Input className="mt-1" value={editRcForm.impactedKpi} onChange={e => setEditRcForm(f => ({ ...f, impactedKpi: e.target.value }))} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setEditingRc(null)}>Cancel</Button>
            <Button onClick={saveEditRc} disabled={savingRc}>
              {savingRc ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Saving…</> : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Root Cause Dialog */}
      <Dialog open={showAddRcDialog} onOpenChange={setShowAddRcDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Root Cause</DialogTitle>
            <DialogDescription>Manually add a new root cause finding to this analysis.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div>
              <Label className="text-xs font-medium">Title <span className="text-red-500">*</span></Label>
              <Input className="mt-1" placeholder="e.g. Manual handoff delays between teams" value={addRcForm.title} onChange={e => setAddRcForm(f => ({ ...f, title: e.target.value }))} />
            </div>
            <div>
              <Label className="text-xs font-medium">Description</Label>
              <Textarea className="mt-1 min-h-[70px]" placeholder="Describe the root cause in detail…" value={addRcForm.description} onChange={e => setAddRcForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">Severity</Label>
                <Select value={addRcForm.severity} onValueChange={v => setAddRcForm(f => ({ ...f, severity: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["critical","high","medium","low"].map(s => <SelectItem key={s} value={s} className="text-xs capitalize">{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-medium">Category</Label>
                <Select value={addRcForm.category} onValueChange={v => setAddRcForm(f => ({ ...f, category: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["process","people","technology","data","governance","other"].map(c => <SelectItem key={c} value={c} className="text-xs capitalize">{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs font-medium">Impacted KPI</Label>
              <Input className="mt-1" placeholder="e.g. Cycle time" value={addRcForm.impactedKpi} onChange={e => setAddRcForm(f => ({ ...f, impactedKpi: e.target.value }))} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setShowAddRcDialog(false)}>Cancel</Button>
            <Button onClick={saveNewRc} disabled={savingRc || !addRcForm.title.trim()}>
              {savingRc ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Adding…</> : "Add Root Cause"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConsultantAssistPanel engId={engId} token={token} engagementName={(engagement as any)?.title} currentPhase="analyse" />
    </EngagementLayout>
  );
}
