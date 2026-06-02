import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { PhaseGuide } from "@/components/PhaseGuide";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { StalenessAlert } from "@/components/StalenessAlert";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, ApiError } from "@/lib/api";
import {
  RefreshCw, BarChart2, AlertCircle, CheckCircle2,
  Zap, TrendingDown, DollarSign, BarChart, FlaskConical,
  FileText, Search, Layers, ChevronDown, ChevronUp,
  HelpCircle, AlertTriangle, Target, Info, Download,
  ThumbsUp, ThumbsDown, Minus, Loader2, Eye, EyeOff,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { PageSectionNav } from "@/components/PageSectionNav";
import { MarkdownContent } from "@/components/MarkdownContent";
import { PhaseApprovalCard } from "@/components/PhaseApprovalCard";
import { ClientAnnotations } from "@/components/AnnotationButton";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

type View = "overview" | "technical";

function parseList<T = string>(raw: string | null | undefined): T[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as T[];
  } catch { }
  return null;
}

function parseTechDetail(raw: string | null | undefined): Record<string, any> | null {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

const CATEGORY_META: Record<string, { label: string; colour: string }> = {
  process:    { label: "Process",    colour: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300 border-orange-200 dark:border-orange-500/40" },
  technology: { label: "Technology", colour: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-200 dark:border-blue-500/40" },
  people:     { label: "People",     colour: "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border-purple-200 dark:border-purple-500/40" },
  governance: { label: "Governance", colour: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-red-200 dark:border-red-500/40" },
};

function ScoreBadge({ score }: { score: number }) {
  const level = score >= 70
    ? { label: "High inefficiency",     bar: "bg-red-500",     badge: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-red-200 dark:border-red-500/40" }
    : score >= 40
    ? { label: "Moderate inefficiency", bar: "bg-amber-500",   badge: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-amber-200 dark:border-amber-500/40" }
    : { label: "Low inefficiency",      bar: "bg-emerald-500", badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/40" };
  return (
    <div className="space-y-3">
      <div className="flex items-end gap-3">
        <span className="text-5xl font-bold tracking-tight">{Math.round(score)}</span>
        <span className="text-xl text-muted-foreground mb-1.5">/ 100</span>
        <Badge className={cn("mb-1.5 ml-auto text-sm px-3 py-1 border", level.badge)} variant="outline">
          {level.label}
        </Badge>
      </div>
      <div className="h-2.5 bg-slate-100 dark:bg-muted/50 rounded-full overflow-hidden">
        <div className={cn("h-full rounded-full transition-all", level.bar)} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

function ReportSection({ number, icon, title, children, id }: {
  number: number; icon: React.ReactNode; title: string; children: React.ReactNode; id?: string;
}) {
  return (
    <div id={id} className="scroll-mt-4">
      <div className="flex items-center gap-3 mb-4">
        <div className="flex items-center justify-center w-7 h-7 rounded-full bg-slate-600 dark:bg-slate-500 text-white text-xs font-bold shrink-0">
          {number}
        </div>
        <div className="flex items-center gap-2">{icon}<h2 className="text-base font-semibold">{title}</h2></div>
        <Separator className="flex-1 ml-2" />
      </div>
      {children}
    </div>
  );
}

function Expandable({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border rounded-lg overflow-hidden">
      <button
        className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-left bg-slate-50 dark:bg-muted/30 hover:bg-slate-100 dark:hover:bg-muted/50 dark:bg-muted/50 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        {label}
        {open ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
      </button>
      {open && <div className="px-4 py-3 text-sm leading-relaxed">{children}</div>}
    </div>
  );
}

// ─── Business case visual card (handles both structured JSON and legacy text) ──

const BC_TYPE_CONFIG: Record<string, { label: string; colour: string; icon: typeof CheckCircle2 }> = {
  quantified:        { label: "Quantified estimate", colour: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400", icon: CheckCircle2 },
  scenario:          { label: "Scenario estimate",   colour: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400", icon: HelpCircle },
  insufficient_data: { label: "Insufficient data",  colour: "bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400", icon: AlertCircle },
};

const INPUT_LABELS: Record<string, string> = {
  "step handle-time data": "Step handle-time data",
  "step wait-time data": "Step wait-time data",
  "total cycle time": "Total cycle time",
  "process volume from discovery": "Process volume",
  "estimated cycle time from discovery": "Estimated cycle time",
  "cost/rework indicator from discovery": "Cost/rework indicator",
  "annual/monthly transaction or case volume": "Case volume",
  "loaded hourly cost or fte cost rate": "Loaded cost rate",
  "error or rework frequency with associated cost": "Rework cost",
};

function cleanInputText(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function titleiseInputLabel(label: string): string {
  const cleaned = cleanInputText(label).replace(/[-_]/g, " ").replace(/\bfte\b/gi, "FTE");
  const known = INPUT_LABELS[cleaned.toLowerCase()];
  if (known) return known;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function parseBusinessInput(input: unknown): { label: string; value?: string } {
  const raw = cleanInputText(input);
  if (!raw) return { label: "" };
  const colon = raw.match(/^([^:]{3,70}):\s*(.+)$/);
  if (colon) return { label: titleiseInputLabel(colon[1]), value: colon[2] };
  const bracket = raw.match(/^(.+?)\s*\(([^)]+)\)$/);
  if (bracket) return { label: titleiseInputLabel(bracket[1]), value: bracket[2] };
  const counted = raw.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
  if (counted) return { label: titleiseInputLabel(counted[2]), value: counted[1] };
  return { label: titleiseInputLabel(raw) };
}

function BusinessInputGrid({ title, items, tone }: { title: string; items: unknown[]; tone: "observed" | "assumed" }) {
  const parsed = items.map(parseBusinessInput).filter(item => item.label);
  if (parsed.length === 0) return null;
  const isObserved = tone === "observed";
  const Icon = isObserved ? CheckCircle2 : HelpCircle;
  const accent = isObserved
    ? "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
    : "border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300";

  return (
    <div className="rounded-xl border bg-card/60 p-3.5 space-y-3">
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
        <Icon className={cn("h-3.5 w-3.5", isObserved ? "text-emerald-600" : "text-amber-600")} />
        {title}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {parsed.map((item, i) => (
          <div key={`${item.label}-${i}`} className={cn("rounded-lg border px-3 py-2", accent)}>
            <p className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{item.label}</p>
            <p className="text-sm leading-snug text-foreground dark:text-slate-100 mt-0.5">{item.value ?? "Captured"}</p>
          </div>
        ))}
      </div>
    </div>
  );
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

  let parsed: Record<string, any> | null = null;
  try { parsed = JSON.parse(raw); } catch {}

  if (!parsed || typeof parsed !== "object") {
    return (
      <Card>
        <CardContent className="pt-5">
          <p className="text-sm leading-relaxed whitespace-pre-line">{raw}</p>
        </CardContent>
      </Card>
    );
  }

  const estimateType: string = parsed.estimateType ?? "insufficient_data";
  const tc = BC_TYPE_CONFIG[estimateType] ?? BC_TYPE_CONFIG.insufficient_data;
  const TypeIcon = tc.icon;
  const isInsufficient = estimateType === "insufficient_data";
  const totals = parsed.calculator?.totals ?? null;
  const isPublished = parsed.calculator?.publishStatus === "published";

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className={cn("inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border", tc.colour)}>
          <TypeIcon className="h-3 w-3" />
          {tc.label}
        </span>
        {parsed.confidence && (
          <span className={cn("text-xs font-medium", {
            "text-green-700 dark:text-green-400": parsed.confidence === "high",
            "text-amber-700 dark:text-amber-400": parsed.confidence === "medium",
            "text-red-600 dark:text-red-400": parsed.confidence === "low",
          })}>
            {parsed.confidence === "high" ? "High confidence" : parsed.confidence === "medium" ? "Medium confidence" : "Low confidence"}
          </span>
        )}
      </div>

      {parsed.estimateSummary && (
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-sm leading-relaxed whitespace-pre-line">{parsed.estimateSummary}</p>
          </CardContent>
        </Card>
      )}

      {isPublished && totals && totals.grossAnnualBenefit != null && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Card>
            <CardContent className="pt-4 pb-4">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Estimated annual cost saving</p>
              <p className="text-2xl font-bold mt-1">{formatCurrency(totals.grossAnnualBenefit)}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-4">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Time saved</p>
              <p className="text-2xl font-bold mt-1">{formatMetric(totals.timeSavedHoursAnnual)} hrs/year</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-4">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Payback / ROI</p>
              <p className="text-lg font-bold mt-1">
                {totals.paybackMonths != null ? `${formatMetric(totals.paybackMonths)} months` : "Not calculated"}
                {totals.roiPercent != null ? ` · ${formatMetric(totals.roiPercent, "%")}` : ""}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {isInsufficient && Array.isArray(parsed.missingInputs) && parsed.missingInputs.length > 0 && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3.5">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-2 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" /> Additional data needed to quantify this estimate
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

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {Array.isArray(parsed.observedInputs) && parsed.observedInputs.length > 0 && (
          <BusinessInputGrid title="Observed inputs" items={parsed.observedInputs} tone="observed" />
        )}
        {Array.isArray(parsed.assumedInputs) && parsed.assumedInputs.length > 0 && (
          <BusinessInputGrid title="Assumed inputs" items={parsed.assumedInputs} tone="assumed" />
        )}
      </div>

      {parsed.workings && !isInsufficient && (
        <details className="group">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
            <ChevronDown className="h-3 w-3 group-open:rotate-180 transition-transform" /> Show workings
          </summary>
          <div className="mt-2 rounded-lg border bg-slate-50 dark:bg-muted/30 p-3">
            <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed">{parsed.workings}</p>
          </div>
        </details>
      )}

      {parsed.validationNote && (
        <p className="text-xs text-muted-foreground border-t pt-3 italic">{parsed.validationNote}</p>
      )}
    </div>
  );
}

function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+(?=[A-Z])/).map(s => s.trim()).filter(Boolean);
}

function tryParseIndustryJson(raw: string): any | null {
  const cleaned = raw
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .replace(/^[\s"']+|[\s"']+$/g, "")
    .trim();
  const direct = (() => {
    try { return JSON.parse(cleaned); } catch { return null; }
  })();
  if (direct) return direct;
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
}

function flattenIndustryStrings(value: unknown, parentKey = ""): Array<{ key: string; text: string }> {
  if (typeof value === "string") {
    const text = value.replace(/\s+/g, " ").trim();
    return text ? [{ key: parentKey, text }] : [];
  }
  if (Array.isArray(value)) return value.flatMap(item => flattenIndustryStrings(item, parentKey));
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
      flattenIndustryStrings(child, key)
    );
  }
  return [];
}

const INDUSTRY_RELEVANCE_TERMS = [
  "your", "current", "onboarding", "client", "customer", "kyc", "aml", "ubo", "edd",
  "document", "exception", "drop-off", "cycle", "days", "wait", "manual", "automation",
  "cost", "fte", "compliance", "regulatory",
];

function scoreIndustryItem(item: { key: string; text: string }): number {
  const haystack = `${item.key} ${item.text}`.toLowerCase();
  let score = 0;
  for (const term of INDUSTRY_RELEVANCE_TERMS) if (haystack.includes(term)) score += 2;
  if (/your|current|client|onboarding|exception|document|kyc|edd/i.test(item.text)) score += 4;
  if (/\d/.test(item.text)) score += 1;
  if (/vendor|vendors|platforms|reported|studies|penalties/i.test(haystack)) score -= 2;
  if (item.text.length > 260) score -= 2;
  return score;
}

function cleanIndustryItem(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/^[,;:.\s]+|[,;:\s]+$/g, "")
    .replace(/^"+|"+$/g, "")
    .trim();
}

function curateIndustryContext(raw: string): { headline: string; items: string[] } {
  const parsed = tryParseIndustryJson(raw);
  const intro = raw.slice(0, raw.indexOf("{") > 0 ? raw.indexOf("{") : raw.length)
    .replace(/```json/gi, "")
    .replace(/[`"{}]/g, "")
    .trim();
  const candidates = parsed
    ? flattenIndustryStrings(parsed)
    : splitSentences(raw).map(text => ({ key: "", text }));

  const seen = new Set<string>();
  const items = candidates
    .map(item => ({ ...item, text: cleanIndustryItem(item.text), score: scoreIndustryItem(item) }))
    .filter(item => item.text.length > 24 && item.score > 0)
    .sort((a, b) => b.score - a.score)
    .filter(item => {
      const key = item.text.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6)
    .map(item => item.text);

  const fallbackItems = items.length > 0 ? items : splitSentences(raw).map(cleanIndustryItem).filter(s => s.length > 24).slice(0, 4);
  return {
    headline: intro || "Relevant industry context for this process.",
    items: fallbackItems,
  };
}

function IndustryContextCard({ text }: { text: string }) {
  const { headline, items } = curateIndustryContext(text);

  return (
    <div className="space-y-3">
      <div className="rounded-xl border-l-4 border-primary bg-primary/5 px-5 py-4">
        <p className="text-sm font-medium text-foreground leading-relaxed">
          {headline}
        </p>
      </div>
      {items.length > 0 && (
        <Card>
          <CardContent className="pt-5">
            <ul className="space-y-3">
              {items.map((b, i) => (
                <li key={i} className="flex items-start gap-3">
                  <BarChart2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <p className="text-sm leading-relaxed text-foreground/90">{b}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ─── Overview view ────────────────────────────────────────────────────────────

function OverviewView({ result, rootCauses, clientSummary, engId, token, isClient, onRefresh }: {
  result: any; rootCauses: any[]; clientSummary?: string | null; engId: number; token: string | null; isClient: boolean; onRefresh: () => void;
}) {
  const { toast } = useToast();

  const toggleExcludeRc = async (rc: any) => {
    try {
      await apiFetch(`/analysis/${engId}/root-causes/${rc.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ excludedFromReport: !rc.excludedFromReport }),
      });
      toast({ title: rc.excludedFromReport ? "Root cause included in report" : "Root cause excluded from report" });
      onRefresh();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };
  const hiddenSections: string[] = (result as any)?.hiddenSections ?? [];
  const observations: string[] | null = parseList<string>(result.keyObservations);
  const autoOps: Array<{ step: string; opportunity: string }> | null =
    parseList<{ step: string; opportunity: string }>(result.automationOpportunities);
  let sectionNum = 0;
  const n = () => ++sectionNum;

  // 2A — per-root-cause feedback state
  const [feedbackMap, setFeedbackMap] = useState<Record<number, { response?: string; comment: string; open: boolean; submitting: boolean }>>({});
  const selectResponse = (rcId: number, response: string) => {
    setFeedbackMap(m => ({ ...m, [rcId]: { comment: "", ...m[rcId], response, open: true } }));
  };
  const submitFeedback = async (rcId: number) => {
    const fb = feedbackMap[rcId];
    if (!fb?.response) return;
    setFeedbackMap(m => ({ ...m, [rcId]: { ...m[rcId], submitting: true } }));
    try {
      await apiFetch(`/analysis/${engId}/root-causes/${rcId}/client-feedback`, token, {
        method: "POST",
        body: JSON.stringify({ response: fb.response, comment: fb.comment || null }),
      });
      setFeedbackMap(m => ({ ...m, [rcId]: { ...m[rcId], submitting: false, open: false } }));
      toast({ title: "Thank you — your response has been recorded." });
    } catch {
      setFeedbackMap(m => ({ ...m, [rcId]: { ...m[rcId], submitting: false } }));
      toast({ title: "Could not save response", variant: "destructive" });
    }
  };

  return (
    <div className="space-y-8">
      <PageSectionNav sections={[
        { id: "analysis-assessment", label: "Assessment" },
        { id: "analysis-findings", label: "Findings" },
        { id: "analysis-causes", label: "Root Causes" },
        { id: "analysis-automation", label: "Automation" },
        { id: "analysis-bizcase", label: "Business Case" },
        { id: "analysis-context", label: "Industry" },
      ].filter(s => {
        const key = s.id === "analysis-causes" ? "root_causes" : s.id.replace("analysis-", "");
        return !hiddenSections.includes(key);
      })} />

      {/* What We Found — AI plain-English summary */}
      {!hiddenSections.includes("findings") && clientSummary && (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10 p-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
            <h2 className="text-sm font-bold uppercase tracking-widest text-blue-700 dark:text-blue-400">What We Found</h2>
          </div>
          <MarkdownContent content={clientSummary} className="[&_p]:text-sm [&_p]:leading-relaxed [&_p]:text-blue-900 [&_p]:dark:text-blue-200 [&_strong]:text-blue-900 [&_strong]:dark:text-blue-100 [&_strong]:font-semibold" />
        </div>
      )}

      {/* Score */}
      {!hiddenSections.includes("assessment") && (
      <ReportSection id="analysis-assessment" number={n()} icon={<BarChart className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Overall Assessment">
        <Card>
          <CardContent className="pt-6 space-y-4">
            {result.inefficiencyScore != null && <ScoreBadge score={result.inefficiencyScore} />}
            {result.inefficiencyExplanation && (
              <p className="text-sm leading-relaxed text-muted-foreground">{result.inefficiencyExplanation}</p>
            )}
            {result.inefficiencyScore != null && (
              <div className="rounded-xl border-l-4 border-blue-400 bg-blue-50 dark:bg-blue-500/10 px-4 py-3">
                <p className="text-xs font-bold uppercase tracking-widest text-blue-700 dark:text-blue-400 mb-1">What this score means for you</p>
                <p className="text-sm text-blue-900 dark:text-blue-200 leading-relaxed">
                  {result.inefficiencyScore >= 70
                    ? "A score above 70 indicates significant process friction. Problems are compounding — each inefficiency creates downstream delays and workarounds. The root causes below point to where structural change will have the greatest impact."
                    : result.inefficiencyScore >= 40
                    ? "A score in the moderate range means your process has functional elements, but specific steps are creating disproportionate friction. Targeted fixes — rather than a full overhaul — are likely the right approach."
                    : "A score below 40 is a positive sign. Your process is relatively well-structured. The analysis below focuses on specific optimisations rather than broad reform — incremental gains will add up quickly here."}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </ReportSection>
      )}

      {/* Key findings */}
      {!hiddenSections.includes("findings") && (observations || result.keyObservations) && (
        <ReportSection id="analysis-findings" number={n()} icon={<CheckCircle2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Key Findings">
          <Card>
            <CardContent className="pt-5">
              {observations ? (
                <ol className="space-y-3">
                  {observations.map((obs, i) => (
                    <li key={i} className="flex gap-3 items-start">
                      <span className="flex-shrink-0 w-6 h-6 rounded-full bg-slate-100 dark:bg-muted/50 text-slate-600 dark:text-slate-400 text-xs font-semibold flex items-center justify-center mt-0.5">
                        {i + 1}
                      </span>
                      <p className="text-sm leading-relaxed pt-0.5">{obs}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <MarkdownContent content={result.keyObservations ?? ""} />
              )}
            </CardContent>
          </Card>
        </ReportSection>
      )}

      {/* Root causes */}
      {!hiddenSections.includes("root_causes") && rootCauses.length > 0 && (
        <ReportSection id="analysis-causes" number={n()} icon={<TrendingDown className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Root Causes">
          <div className="space-y-3">
            <div className="rounded-xl border bg-amber-50 dark:bg-amber-500/10 border-amber-100 dark:border-amber-500/20 px-4 py-3">
              <p className="text-xs font-bold uppercase tracking-widest text-amber-700 dark:text-amber-400 mb-1">Why root causes matter</p>
              <p className="text-sm text-amber-900 dark:text-amber-200 leading-relaxed">
                Fixing a symptom without addressing its root cause typically leads to the same problem recurring. Your consultant has prioritised these to focus improvement effort where it will have the most lasting impact. The Design phase will address each one directly.
              </p>
            </div>
            {rootCauses.map((rc: any, i: number) => {
              const cat = CATEGORY_META[rc.category?.toLowerCase()] ?? null;
              const oppTypeConfig: Record<string, { label: string; colour: string }> = {
                directional_estimate: { label: "Directional estimate", colour: "bg-sky-50 dark:bg-sky-500/10 border-sky-200 dark:border-sky-500/30 text-sky-700 dark:text-sky-400" },
                assumption_based:     { label: "Assumption-based",    colour: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400" },
                not_available:        { label: "Not yet sized",       colour: "bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400" },
              };
              const oppType = rc.opportunityEstimateType ? (oppTypeConfig[rc.opportunityEstimateType] ?? null) : null;
              return (
                <Card key={rc.id ?? i} className={rc.excludedFromReport ? "opacity-60 border-dashed" : ""}>
                  <CardContent className="pt-5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
                        <h3 className="font-semibold text-sm">{rc.title}</h3>
                        {cat && (
                          <Badge className={cn("text-xs border", cat.colour)} variant="outline">{cat.label}</Badge>
                        )}
                        {oppType && (
                          <span className={cn("inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full border uppercase tracking-wide", oppType.colour)}>
                            {oppType.label}
                          </span>
                        )}
                        {!isClient && rc.excludedFromReport && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border bg-slate-100 dark:bg-slate-700 border-slate-300 dark:border-slate-500 text-slate-500 dark:text-slate-400">
                            <EyeOff className="h-2.5 w-2.5" />Excluded from report
                          </span>
                        )}
                      </div>
                      {!isClient && (
                        <button
                          onClick={() => toggleExcludeRc(rc)}
                          className={cn("shrink-0 h-6 w-6 flex items-center justify-center rounded hover:bg-black/10 transition-colors", rc.excludedFromReport ? "text-amber-500 hover:text-amber-600" : "text-muted-foreground hover:text-foreground")}
                          title={rc.excludedFromReport ? "Include in report" : "Exclude from report"}
                        >
                          {rc.excludedFromReport ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                      )}
                    </div>
                    {rc.description && <p className="text-sm text-muted-foreground leading-relaxed">{rc.description}</p>}
                    {rc.opportunitySize && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-muted/30 border rounded-md px-2.5 py-1.5 leading-relaxed">
                        <span className="font-semibold">Opportunity: </span>{rc.opportunitySize}
                      </p>
                    )}
                    {rc.linkedSteps && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-600 dark:text-slate-400">Affected steps: </span>{rc.linkedSteps}
                      </p>
                    )}

                    {/* 2B — Regulatory implication */}
                    {rc.regulatoryImplication && (
                      <div className="flex items-start gap-2 p-2.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400 mb-0.5">Regulatory note</p>
                          <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">{rc.regulatoryImplication}</p>
                        </div>
                      </div>
                    )}

                    {/* 2A — Client validation */}
                    {(() => {
                      const fb = feedbackMap[rc.id];
                      const saved = rc.clientFeedbackResponse as string | undefined;
                      const current = fb?.response ?? saved;
                      const isOpen = fb?.open ?? false;
                      const BTNS = [
                        { key: "accurate",   label: "Yes, this is accurate",    Icon: ThumbsUp,   sel: "ring-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300", idle: "border-slate-200 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-muted/40 text-slate-600 dark:text-slate-400" },
                        { key: "partial",    label: "Partially right",          Icon: Minus,      sel: "ring-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-300",     idle: "border-slate-200 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-muted/40 text-slate-600 dark:text-slate-400" },
                        { key: "inaccurate", label: "This doesn't match",       Icon: ThumbsDown, sel: "ring-red-400 bg-red-50 dark:bg-red-500/10 border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300",           idle: "border-slate-200 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-muted/40 text-slate-600 dark:text-slate-400" },
                      ];
                      return (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-700/50 space-y-2">
                          {saved && !isOpen ? (
                            <div className="flex items-center gap-2">
                              <span className={cn("text-xs font-medium", saved === "accurate" ? "text-emerald-700 dark:text-emerald-400" : saved === "partial" ? "text-amber-700 dark:text-amber-400" : "text-red-700 dark:text-red-400")}>
                                {saved === "accurate" ? "✓ You marked this as accurate" : saved === "partial" ? "~ Marked as partially right" : "✗ Marked as not matching"}
                              </span>
                              <button onClick={() => setFeedbackMap(m => ({ ...m, [rc.id]: { response: saved, comment: "", open: true, submitting: false } }))} className="text-[10px] text-muted-foreground hover:underline">Change</button>
                            </div>
                          ) : (
                            <>
                              <p className="text-[10px] font-medium text-muted-foreground">Does this resonate?</p>
                              <div className="flex flex-wrap gap-1.5">
                                {BTNS.map(({ key, label, Icon }) => (
                                  <button
                                    key={key}
                                    onClick={() => selectResponse(rc.id, key)}
                                    className={cn("flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-colors", current === key ? BTNS.find(b => b.key === key)!.sel + " ring-2 ring-offset-1" : BTNS.find(b => b.key === key)!.idle)}
                                  >
                                    <Icon className="h-3 w-3" />{label}
                                  </button>
                                ))}
                              </div>
                              {current && (
                                <div className="space-y-2">
                                  <Textarea
                                    value={fb?.comment ?? ""}
                                    onChange={e => setFeedbackMap(m => ({ ...m, [rc.id]: { ...m[rc.id]!, comment: e.target.value } }))}
                                    placeholder="Tell us more (optional) — any context helps your consultant understand your perspective"
                                    rows={2}
                                    className="text-xs resize-none"
                                  />
                                  <div className="flex gap-2">
                                    <Button size="sm" onClick={() => submitFeedback(rc.id)} disabled={fb?.submitting}>
                                      {fb?.submitting ? <><Loader2 className="h-3 w-3 animate-spin mr-1" />Saving…</> : "Save response"}
                                    </Button>
                                    {isOpen && saved && (
                                      <Button size="sm" variant="ghost" onClick={() => setFeedbackMap(m => ({ ...m, [rc.id]: { ...m[rc.id]!, open: false } }))}>Cancel</Button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </ReportSection>
      )}

      {/* Automation opportunities */}
      {(autoOps || result.automationOpportunities) && (
        <ReportSection id="analysis-automation" number={n()} icon={<Zap className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Automation Opportunities">
          {autoOps ? (
            <div className="space-y-2">
              {autoOps.map((op, i) => (
                <Card key={i}>
                  <CardContent className="pt-4 pb-4 flex gap-3 items-start">
                    <div className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-50 dark:bg-blue-500/10 text-blue-600 flex items-center justify-center mt-0.5">
                      <Zap className="h-3 w-3" />
                    </div>
                    <div>
                      <p className="text-sm font-medium mb-0.5">{op.step.replace(/\b\w/g, c => c.toUpperCase())}</p>
                      <p className="text-sm text-muted-foreground leading-relaxed">{op.opportunity}</p>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card><CardContent className="pt-5">
              <MarkdownContent content={result.automationOpportunities ?? ""} />
            </CardContent></Card>
          )}
        </ReportSection>
      )}

      {/* Business case */}
      {result.businessCaseEstimate && (
        <ReportSection id="analysis-bizcase" number={n()} icon={<DollarSign className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Business Case">
          {(() => {
            let bcParsed: Record<string, any> | null = null;
            try { bcParsed = JSON.parse(result.businessCaseEstimate); } catch {}
            const isInsufficient = !bcParsed || bcParsed.estimateType === "insufficient_data";
            return (
              <div className="space-y-3">
                {!isInsufficient && (
                  <div className="rounded-xl border bg-emerald-50 dark:bg-emerald-500/10 border-emerald-100 dark:border-emerald-500/20 px-4 py-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-400 mb-1">How to read these figures</p>
                    <p className="text-sm text-emerald-900 dark:text-emerald-200 leading-relaxed">
                      These estimates are built from your captured process data — step timings, baseline metrics, and any assumptions your consultant has documented. The inputs used and any assumptions are listed below each estimate. Your consultant will refine these as the engagement progresses.
                    </p>
                  </div>
                )}
                {isInsufficient && (
                  <div className="rounded-xl border bg-slate-50 dark:bg-muted/30 border-slate-200 dark:border-slate-700 px-4 py-3 flex items-start gap-3">
                    <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      The business case will be quantified once additional process data — such as transaction volumes and cost rates — is captured. The information below shows what is currently available and what is still needed.
                    </p>
                  </div>
                )}
                <BusinessCaseCard raw={result.businessCaseEstimate ?? null} />
              </div>
            );
          })()}
        </ReportSection>
      )}

      {/* Benchmark comparison */}
      {result.benchmarkComparison && (
        <ReportSection id="analysis-context" number={n()} icon={<BarChart2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Industry Context">
          <IndustryContextCard text={result.benchmarkComparison} />
        </ReportSection>
      )}
    </div>
  );
}

// ─── Technical view ───────────────────────────────────────────────────────────

function TechnicalView({ result, rootCauses }: { result: any; rootCauses: any[] }) {
  const tech = parseTechDetail(result.technicalDetail);
  const autoOps: Array<{ step: string; opportunity: string }> | null =
    parseList<{ step: string; opportunity: string }>(result.automationOpportunities);

  if (!tech) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          <FlaskConical className="h-10 w-10 mx-auto mb-3 opacity-25" />
          <p className="font-medium">Technical detail not available</p>
          <p className="text-sm mt-1">Re-run the analysis to generate a technical breakdown.</p>
        </CardContent>
      </Card>
    );
  }

  let sectionNum = 0;
  const n = () => ++sectionNum;

  const autoEvidence: any[] = tech.automationEvidence ?? [];
  const obsEvidence: any[] = tech.observationEvidence ?? [];
  const rcDetail: any[] = tech.rootCauseDetail ?? [];

  return (
    <div className="space-y-8">

      {/* Metrics breakdown */}
      {tech.metricsBreakdown && (
        <ReportSection number={n()} icon={<BarChart className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Process Metrics Breakdown">
          <Card>
            <CardContent className="pt-5 space-y-4">
              {/* Metric chips */}
              {(result.totalCycleTimeMinutes || result.valueAddRatio != null || result.manualStepRatio != null) && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {result.totalCycleTimeMinutes > 0 && (
                    <div className="bg-slate-50 dark:bg-muted/30 border rounded-lg p-3 text-center">
                      <div className="text-xs text-muted-foreground mb-1">Total Cycle Time</div>
                      <div className="font-bold">{result.totalCycleTimeMinutes} min</div>
                    </div>
                  )}
                  {result.totalHandleTimeMinutes > 0 && (
                    <div className="bg-slate-50 dark:bg-muted/30 border rounded-lg p-3 text-center">
                      <div className="text-xs text-muted-foreground mb-1">Handle Time</div>
                      <div className="font-bold">{result.totalHandleTimeMinutes} min</div>
                    </div>
                  )}
                  {result.totalWaitTimeMinutes > 0 && (
                    <div className="bg-slate-50 dark:bg-muted/30 border rounded-lg p-3 text-center">
                      <div className="text-xs text-muted-foreground mb-1">Wait Time</div>
                      <div className="font-bold">{result.totalWaitTimeMinutes} min</div>
                    </div>
                  )}
                  {result.valueAddRatio != null && (
                    <div className="bg-slate-50 dark:bg-muted/30 border rounded-lg p-3 text-center">
                      <div className="text-xs text-muted-foreground mb-1">Value-Add Ratio</div>
                      <div className="font-bold">{Math.round(result.valueAddRatio * 100)}%</div>
                    </div>
                  )}
                  {result.manualStepRatio != null && (
                    <div className="bg-slate-50 dark:bg-muted/30 border rounded-lg p-3 text-center">
                      <div className="text-xs text-muted-foreground mb-1">Manual Steps</div>
                      <div className="font-bold">{Math.round(result.manualStepRatio * 100)}%</div>
                    </div>
                  )}
                  {result.bottleneckCount != null && (
                    <div className="bg-slate-50 dark:bg-muted/30 border rounded-lg p-3 text-center">
                      <div className="text-xs text-muted-foreground mb-1">Bottlenecks</div>
                      <div className="font-bold">{result.bottleneckCount}</div>
                    </div>
                  )}
                  {result.reworkCount != null && (
                    <div className="bg-slate-50 dark:bg-muted/30 border rounded-lg p-3 text-center">
                      <div className="text-xs text-muted-foreground mb-1">Rework Steps</div>
                      <div className="font-bold">{result.reworkCount}</div>
                    </div>
                  )}
                </div>
              )}
              <p className="text-sm leading-relaxed text-muted-foreground">{tech.metricsBreakdown}</p>
            </CardContent>
          </Card>
        </ReportSection>
      )}

      {/* Findings with evidence */}
      {obsEvidence.length > 0 && (
        <ReportSection number={n()} icon={<Search className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Findings — Supporting Evidence">
          <div className="space-y-2">
            {obsEvidence.map((obs: any, i: number) => (
              <Expandable key={i} label={obs.observation ?? `Finding ${i + 1}`}>
                <div className="space-y-3">
                  {obs.evidence && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Evidence</p>
                      <p className="text-sm leading-relaxed">{obs.evidence}</p>
                    </div>
                  )}
                  {obs.methodology && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Methodology</p>
                      <p className="text-sm leading-relaxed text-muted-foreground">{obs.methodology}</p>
                    </div>
                  )}
                </div>
              </Expandable>
            ))}
          </div>
        </ReportSection>
      )}

      {/* Root cause deep dive */}
      {rcDetail.length > 0 && (
        <ReportSection number={n()} icon={<TrendingDown className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Root Cause Analysis — 5 Whys">
          <div className="space-y-2">
            {rcDetail.map((rc: any, i: number) => {
              const summary = rootCauses.find(r => r.title === rc.title);
              const cat = summary?.category ? CATEGORY_META[summary.category.toLowerCase()] : null;
              return (
                <Expandable key={i} label={rc.title ?? `Root Cause ${i + 1}`}>
                  <div className="space-y-4">
                    {cat && (
                      <Badge className={cn("text-xs border", cat.colour)} variant="outline">{cat.label}</Badge>
                    )}
                    {rc.whyChain && (
                      <div>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">5-Why Chain</p>
                        <div className="space-y-2">
                          {rc.whyChain
                            .split(/(?=\d+\.\s)/)
                            .map((s: string) => s.trim())
                            .filter(Boolean)
                            .map((line: string, j: number) => {
                              const match = line.match(/^(\d+)\.\s*(.*)/s);
                              if (!match) return <p key={j} className="text-sm leading-relaxed text-muted-foreground">{line}</p>;
                              return (
                                <div key={j} className="flex gap-3">
                                  <div className="flex-shrink-0 w-6 h-6 rounded-full bg-slate-100 dark:bg-muted/50 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs font-bold text-slate-600 dark:text-slate-400">
                                    {match[1]}
                                  </div>
                                  <p className="text-sm leading-relaxed pt-0.5">{match[2]}</p>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}
                    {rc.dataEvidence && (
                      <div>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Data Evidence</p>
                        <p className="text-sm leading-relaxed text-muted-foreground">{rc.dataEvidence}</p>
                      </div>
                    )}
                    {rc.linkedSteps && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-600 dark:text-slate-400">Affected steps: </span>{rc.linkedSteps}
                      </p>
                    )}
                  </div>
                </Expandable>
              );
            })}
          </div>
        </ReportSection>
      )}

      {/* Automation evidence */}
      {(autoEvidence.length > 0 || (autoOps && autoOps.length > 0)) && (
        <ReportSection number={n()} icon={<Zap className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Automation Analysis">
          <div className="space-y-2">
            {(autoEvidence.length > 0 ? autoEvidence : (autoOps ?? [])).map((op: any, i: number) => (
              <Expandable key={i} label={op.step ?? `Opportunity ${i + 1}`}>
                <div className="space-y-3">
                  {op.indicators && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Automation Indicators</p>
                      <p className="text-sm leading-relaxed">{op.indicators}</p>
                    </div>
                  )}
                  {op.implementationApproach && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Implementation Approach</p>
                      <p className="text-sm leading-relaxed">{op.implementationApproach}</p>
                    </div>
                  )}
                  {op.estimatedBenefit && (
                    <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20 rounded-md px-3 py-2">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide mb-1">Estimated Benefit</p>
                      <p className="text-sm text-emerald-800 dark:text-emerald-300">{op.estimatedBenefit}</p>
                    </div>
                  )}
                  {op.opportunity && !op.indicators && (
                    <p className="text-sm leading-relaxed">{op.opportunity}</p>
                  )}
                </div>
              </Expandable>
            ))}
          </div>
        </ReportSection>
      )}

      {/* Business case workings */}
      {tech.businessCaseWorkings && (
        <ReportSection number={n()} icon={<DollarSign className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Business Case — Full Workings">
          <Card>
            <CardContent className="pt-5">
              <MarkdownContent content={tech.businessCaseWorkings} />
            </CardContent>
          </Card>
        </ReportSection>
      )}

      {/* Data quality */}
      {tech.dataQualityAssessment && (
        <ReportSection number={n()} icon={<Layers className="h-4 w-4 text-slate-500 dark:text-slate-400" />} title="Data Quality Assessment">
          <Card>
            <CardContent className="pt-5">
              <p className="text-sm leading-relaxed">{tech.dataQualityAssessment}</p>
            </CardContent>
          </Card>
        </ReportSection>
      )}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function PortalAnalysisPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token, user } = useAuth();
  const isPreviewMode = ["actimise_admin", "actimise_consultant"].includes(user?.role ?? "") && new URLSearchParams(window.location.search).get("preview") === "1";
  const isClient = isPreviewMode || ["client_owner", "client_viewer", "client"].includes(user?.role ?? "");
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [analysing, setAnalysing] = useState(false);
  const [view, setView] = useState<View>("overview");
  const [clientSummary, setClientSummary] = useState<string | null>(null);
  const clientApiSuffix = isPreviewMode ? "?preview=1" : "";

  const loadClientSummary = async () => {
    try {
      const s = await apiFetch<{ summary: string | null }>(`/analysis/${engId}/client-summary${clientApiSuffix}`, token);
      setClientSummary(s.summary ?? null);
    } catch { }
  };

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/analysis/${engId}${clientApiSuffix}`, token);
      setData(d);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); loadClientSummary(); }, [engId, token, clientApiSuffix]);

  const runAnalysis = async () => {
    setAnalysing(true);
    try {
      await apiFetch(`/analysis/${engId}/run`, token, { method: "POST" });
      toast({ title: "Analysis complete", description: "Your diagnostic report is ready." });
      await Promise.all([load(), loadClientSummary()]);
    } catch (err: any) {
      const message = err instanceof ApiError ? (err.data?.message ?? err.message) : err.message;
      toast({ title: "Analysis failed", description: message, variant: "destructive" });
    } finally { setAnalysing(false); }
  };

  const result = data?.result;
  const rootCauses: any[] = data?.rootCauses ?? [];
  const visibility = data?.visibility;
  const visiblePayloadIncomplete =
    rootCauses.length === 0 ||
    !result?.whatWeFoundSummary ||
    !result?.keyObservations ||
    !result?.businessCaseEstimate ||
    !result?.benchmarkComparison;
  const analysisIncomplete = !!result && (
    isClient
      ? (visibility ? !visibility.clientVisibleComplete : visiblePayloadIncomplete)
      : (visibility ? !visibility.analysisComplete : visiblePayloadIncomplete)
  );

  const [exportingPdf, setExportingPdf] = useState(false);
  const handleExportPdf = async () => {
    if (!result) return;
    setExportingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ orientation: "p", unit: "mm", format: "a4" });
      const w = doc.internal.pageSize.getWidth();
      let y = 20;
      const line = (txt: string, size = 10, bold = false, extra = 6) => {
        doc.setFontSize(size); doc.setFont("helvetica", bold ? "bold" : "normal");
        const lines = doc.splitTextToSize(txt, w - 30);
        doc.text(lines, 15, y); y += lines.length * (size * 0.45) + extra;
        if (y > 270) { doc.addPage(); y = 20; }
      };
      line("Process Diagnostic Report", 18, true, 8);
      line(`Inefficiency Score: ${result.inefficiencyScore ?? "—"}/100`, 12, false, 6);
      if (result.whatWeFoundSummary) { line("Summary", 13, true, 4); line(result.whatWeFoundSummary, 10); }
      if (result.topOpportunities) { line("Top Opportunities", 13, true, 4); line(result.topOpportunities, 10); }
      if (rootCauses.length > 0) {
        line("Root Causes", 13, true, 4);
        rootCauses.slice(0, 10).forEach(rc => line(`• ${rc.description ?? ""}`, 10, false, 4));
      }
      doc.save(`process-diagnostic-report.pdf`);
      toast({ title: "PDF downloaded" });
    } catch (err: any) {
      toast({ title: "PDF export failed", description: err.message, variant: "destructive" });
    } finally { setExportingPdf(false); }
  };

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="analysis">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="analysis">
      <div className="space-y-6">
        <StalenessAlert engagementId={engId} phase="analysis" />
        <PhaseGuide phaseKey="analysis" />

        {/* Page header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold">Process Diagnostic Report</h1>
            <p className="text-muted-foreground mt-1 text-sm">
              A structured review of your current process — identifying what's working, what isn't, and where the greatest opportunities for improvement lie.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {result && !analysisIncomplete && (
              <Button
                variant="outline"
                className="shrink-0 gap-2"
                onClick={handleExportPdf}
                disabled={exportingPdf}
              >
                <Download className="h-4 w-4" />
                {exportingPdf ? "Exporting…" : "Download PDF"}
              </Button>
            )}
            {!isClient && (
              <Button
                onClick={runAnalysis}
                disabled={analysing}
                variant={result ? "outline" : "default"}
                className="shrink-0"
              >
                <RefreshCw className={cn("h-4 w-4 mr-2", analysing && "animate-spin")} />
                {analysing ? "Analysing…" : result ? "Re-run analysis" : "Run Analysis"}
              </Button>
            )}
          </div>
        </div>

        {/* Data quality notice */}
        {result?.dataQualityWarning && (
          <div className="flex items-start gap-2.5 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg text-sm text-amber-800 dark:text-amber-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
            <span>{result.dataQualityWarning}. Ensure all process steps have been captured and the discovery interview is complete for a more thorough report.</span>
          </div>
        )}

        {/* Empty state */}
        {!result ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <BarChart2 className="h-12 w-12 mx-auto mb-4 opacity-25" />
              {isClient ? (
                <>
                  <p className="font-semibold text-lg mb-2 text-foreground">Your report is being prepared</p>
                  <p className="text-sm max-w-md mx-auto">
                    Your consultant is working on your diagnostic report. It will appear here once it's ready.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-lg mb-2 text-foreground">No report generated yet</p>
                  <p className="text-sm mb-6 max-w-md mx-auto">
                    Once you've completed the discovery interview and added your process steps, click below to generate your diagnostic report.
                  </p>
                  <Button onClick={runAnalysis} disabled={analysing} size="lg">
                    <RefreshCw className={cn("h-4 w-4 mr-2", analysing && "animate-spin")} />
                    {analysing ? "Analysing your process…" : "Generate Report"}
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            <AiDraftBanner clientFacing />

            {analysisIncomplete && (
              <Card className="border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10">
                <CardContent className="py-8 text-center">
                  <AlertTriangle className="h-9 w-9 mx-auto mb-3 text-amber-600 dark:text-amber-400" />
                  <p className="font-semibold text-lg mb-2 text-foreground">
                    {isClient ? "Your report is being finalised" : "Diagnostic report incomplete"}
                  </p>
                  <p className="text-sm text-muted-foreground max-w-xl mx-auto">
                    {isClient
                      ? "Your consultant is refreshing the analysis so the findings, root causes and business case are complete before you review them."
                      : "The previous analysis run saved partial output. Re-run the analysis to regenerate the full report from captured evidence."}
                  </p>
                  {!isClient && (
                    <Button onClick={runAnalysis} disabled={analysing} className="mt-5">
                      <RefreshCw className={cn("h-4 w-4 mr-2", analysing && "animate-spin")} />
                      {analysing ? "Analysing..." : "Re-run Analysis"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}

            {!analysisIncomplete && (
              <>

            {/* What We Found — client-facing summary */}
            {(rootCauses.length > 0 || result?.inefficiencyScore != null) && (() => {
              const topObservations: string[] = parseList<string>(result?.keyObservations)?.slice(0, 3) ?? [];
              const sevCounts = rootCauses.reduce((acc: Record<string, number>, rc: any) => {
                const s = rc.severity ?? "medium";
                acc[s] = (acc[s] ?? 0) + 1;
                return acc;
              }, {});
              const criticalOrHigh = (sevCounts.critical ?? 0) + (sevCounts.high ?? 0);
              return (
                <div className="rounded-2xl border border-slate-200 dark:border-border bg-slate-50 dark:bg-muted/20 p-5 space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h2 className="text-base font-bold tracking-tight">What We Found</h2>
                    <div className="flex items-center gap-2 flex-wrap">
                      {rootCauses.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/40">
                          {rootCauses.length} root cause{rootCauses.length !== 1 ? "s" : ""} identified
                        </span>
                      )}
                      {criticalOrHigh > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-500/40">
                          {criticalOrHigh} high-priority
                        </span>
                      )}
                    </div>
                  </div>
                  {topObservations.length > 0 && (
                    <ul className="space-y-2">
                      {topObservations.map((obs, i) => (
                        <li key={i} className="flex items-start gap-2.5">
                          <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-slate-500 dark:bg-slate-400 shrink-0" />
                          <p className="text-sm text-foreground/90 leading-relaxed">{obs}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {rootCauses.length > 0 && (
                    <div className="pt-1 border-t border-slate-200 dark:border-border">
                      <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">Primary issues identified</p>
                      <div className="flex flex-wrap gap-2">
                        {rootCauses.slice(0, 5).map((rc: any, i: number) => {
                          const sev = rc.severity ?? "medium";
                          const colour = sev === "critical" ? "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-red-200 dark:border-red-500/40"
                            : sev === "high" ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-amber-200 dark:border-amber-500/40"
                            : sev === "medium" ? "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300 border-yellow-200 dark:border-yellow-500/40"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700";
                          return (
                            <span key={i} className={cn("inline-flex items-center text-xs font-medium px-2.5 py-1 rounded-full border", colour)}>
                              {rc.title}
                            </span>
                          );
                        })}
                        {rootCauses.length > 5 && (
                          <span className="inline-flex items-center text-xs text-muted-foreground px-2.5 py-1">
                            +{rootCauses.length - 5} more
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Scroll down or use the Executive Summary view for the full report. The Design phase will present specific recommendations to address each root cause.
                  </p>
                </div>
              );
            })()}

            {/* View toggle */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-muted/50 rounded-lg w-fit">
              <button
                onClick={() => setView("overview")}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all",
                  view === "overview"
                    ? "bg-white dark:bg-card shadow-sm text-slate-900 dark:text-slate-100"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                )}
              >
                <FileText className="h-4 w-4" />
                Executive Summary
              </button>
              <button
                onClick={() => setView("technical")}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all",
                  view === "technical"
                    ? "bg-white dark:bg-card shadow-sm text-slate-900 dark:text-slate-100"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                )}
              >
                <FlaskConical className="h-4 w-4" />
                Technical Breakdown
              </button>
            </div>

            {/* View description */}
            <p className="text-xs text-muted-foreground -mt-3">
              {view === "overview"
                ? "A concise summary of findings, root causes, and opportunities — suitable for leadership and stakeholders."
                : "Full supporting evidence, 5-why chains, automation implementation detail, and business case workings — for analysts and project teams."}
            </p>

            {view === "overview"
              ? <OverviewView result={result} rootCauses={rootCauses} clientSummary={clientSummary} engId={engId} token={token} isClient={isClient} onRefresh={load} />
              : <TechnicalView result={result} rootCauses={rootCauses} />
            }

            {/* Phase approval */}
            {result && <PhaseApprovalCard engId={engId} phase={3} className="mt-6" />}
              </>
            )}
          </div>
        )}
      </div>
    </PortalEngagementLayout>
  );
}
