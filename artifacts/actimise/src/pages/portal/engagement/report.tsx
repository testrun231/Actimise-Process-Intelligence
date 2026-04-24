import { useState, useEffect, useCallback } from "react";
import { ProcessMapDiagram } from "@/components/ProcessMapDiagram";
import { MarkdownContent } from "@/components/MarkdownContent";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useAnalytics } from "@/hooks/use-analytics";
import { apiFetch, ApiError } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Printer, ArrowLeft, TrendingUp, Clock, AlertTriangle, Zap, CheckCircle2, Target, RefreshCw, Loader2, BarChart2, Globe, Lock } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const PRIORITY_BAR: Record<string, string> = {
  high: "bg-red-50 dark:bg-red-500/100",
  medium: "bg-amber-50 dark:bg-amber-500/100",
  low: "bg-green-50 dark:bg-green-500/100",
};

const CATEGORY_LABELS: Record<string, string> = {
  automation: "Automation",
  elimination: "Elimination",
  consolidation: "Consolidation",
  resequence: "Resequence",
  digitise: "Digitise",
  governance: "Governance",
  standardise: "Standardise",
};

function parseListField(s: string): string[] {
  if (!s) return [];
  const t = s.trim();
  if (t.startsWith("[")) {
    try { const a = JSON.parse(t); if (Array.isArray(a)) return a.map(String).filter(Boolean); } catch {}
  }
  if (t.startsWith("{") && t.endsWith("}")) {
    const inner = t.slice(1, -1);
    const items = inner.match(/"[^"]*"|[^,]+/g) ?? [];
    return items.map(x => x.trim().replace(/^"|"$/g, "")).filter(Boolean);
  }
  return t.split(/,\s*/).filter(Boolean);
}

function normaliseMitigations(s: string): string {
  const items = parseListField(s);
  if (items.length <= 1 && !s.startsWith("{") && !s.startsWith("[")) return s;
  return items.map(x => x.startsWith("- ") ? x : `- ${x}`).join("\n");
}

function FormattedMarketText({ text, numbered = false, vendorStyle = false, textClass = "text-sm leading-relaxed" }: {
  text: string; numbered?: boolean; vendorStyle?: boolean; textClass?: string;
}) {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const intro: string[] = [];
  const items: string[] = [];
  let inItems = false;

  for (const line of lines) {
    const isDash = line.startsWith("- ");
    const isNumbered = /^\d+[).\s]/.test(line);
    if (isDash || isNumbered) { inItems = true; items.push(line.replace(/^[-\d]+[).\s]+/, "").trim()); }
    else if (!inItems) { intro.push(line); }
    else { items.push(line); }
  }

  const renderItem = (item: string, i: number) => {
    if (vendorStyle) {
      const colonIdx = item.indexOf(": ");
      if (colonIdx > 0) {
        const label = item.slice(0, colonIdx);
        const rest = item.slice(colonIdx + 2);
        return (
          <li key={i} className="text-sm leading-relaxed">
            <span className="font-semibold">{label}:</span>{" "}{rest}
          </li>
        );
      }
    }
    return <li key={i} className={textClass}>{item}</li>;
  };

  if (items.length === 0) {
    return <p className={textClass}>{text}</p>;
  }

  return (
    <div className="space-y-2">
      {intro.length > 0 && <p className={textClass}>{intro.join(" ")}</p>}
      {numbered ? (
        <ol className="list-decimal pl-5 space-y-2">{items.map(renderItem)}</ol>
      ) : (
        <ul className="space-y-2">{items.map((item, i) => (
          <li key={i} className="flex items-start gap-2">
            <span className="mt-1.5 shrink-0 w-1.5 h-1.5 rounded-full bg-current opacity-50" />
            {vendorStyle ? (() => {
              const colonIdx = item.indexOf(": ");
              if (colonIdx > 0) {
                const label = item.slice(0, colonIdx);
                const rest = item.slice(colonIdx + 2);
                return <span className={textClass}><span className="font-semibold">{label}:</span>{" "}{rest}</span>;
              }
              return <span className={textClass}>{item}</span>;
            })() : <span className={textClass}>{item}</span>}
          </li>
        ))}</ul>
      )}
    </div>
  );
}

function Section({ id, title, children, className }: { id?: string; title: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={cn("print-section mb-10", className)}>
      <h2 className="text-xl font-bold text-foreground border-b-2 border-primary pb-2 mb-5">{title}</h2>
      {children}
    </section>
  );
}

function StatBox({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <div className="bg-card rounded-lg border p-4 text-center shadow-sm">
      <p className={cn("text-3xl font-bold", color ?? "text-primary")}>{value}</p>
      <p className="text-sm font-medium text-foreground mt-1">{label}</p>
      {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

export default function EngagementReportPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token, user } = useAuth();
  const { track } = useAnalytics();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [regenerating, setRegenerating] = useState<string | null>(null);

  const isConsultant = user?.role === "actimise_admin" || user?.role === "actimise_consultant";

  const loadReport = useCallback(() => {
    setLoading(true);
    setLocked(false);
    apiFetch<any>(`/report/${engId}`, token)
      .then((d) => {
        setData(d);
        track({ type: "report_viewed", engagementId: engId });
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 423) {
          setLocked(true);
        }
      })
      .finally(() => setLoading(false));
  }, [engId, token]);

  useEffect(() => { loadReport(); }, [loadReport]);

  const handleRegenerate = async (section: string) => {
    setRegenerating(section);
    try {
      let endpoint = "";
      if (section === "market") endpoint = `/design/${engId}/market-intelligence/generate`;
      else if (section === "change") endpoint = `/design/${engId}/change-impact/generate`;
      else if (section === "recs") endpoint = `/design/${engId}/recommendations/generate`;
      if (endpoint) {
        await apiFetch(endpoint, token, { method: "POST" });
        toast({ title: "Section regenerated", description: "Report data has been updated." });
      }
      loadReport();
    } catch (err: any) {
      toast({ title: "Regeneration failed", description: err.message, variant: "destructive" });
    } finally {
      setRegenerating(null);
    }
  };

  if (loading) return (
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-40 w-full" />)}
    </div>
  );

  if (locked) return (
    <div className="flex flex-col items-center justify-center min-h-screen gap-6 px-4 text-center">
      <div className="rounded-full bg-muted p-6">
        <Lock className="h-12 w-12 text-muted-foreground" />
      </div>
      <div className="space-y-2">
        <h2 className="text-2xl font-semibold">Report Not Yet Available</h2>
        <p className="text-muted-foreground max-w-md">
          Your final process improvement report is being prepared. Your consultant will publish it to your portal and notify you as soon as it is ready.
        </p>
      </div>
      <Button variant="outline" onClick={() => setLocation("/portal")}>
        <ArrowLeft className="h-4 w-4 mr-2" /> Back to Portal
      </Button>
    </div>
  );

  if (!data) return (
    <div className="flex items-center justify-center min-h-screen text-muted-foreground">
      Report data not available
    </div>
  );

  const { engagement, context, marketResearch, analysis, asiSteps, tobeSteps, recommendations, techRecommendations, rootCauses, changeImpacts, stats, selectedApproach } = data;

  const highRecs = recommendations.filter((r: any) => r.priority === "high");
  const medRecs = recommendations.filter((r: any) => r.priority === "medium");
  const lowRecs = recommendations.filter((r: any) => r.priority === "low");

  const engagementName = engagement?.name ?? "Process Improvement Engagement";
  const reportDate = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  return (
    <>
      {/* Print CSS */}
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .print-section { break-inside: avoid; page-break-inside: avoid; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .page-break { page-break-before: always; }
        }
      `}</style>

      {/* Toolbar */}
      <div className="no-print sticky top-0 z-10 bg-card border-b px-6 py-3 flex items-center justify-between shadow-sm gap-3 flex-wrap">
        <Button variant="ghost" size="sm" onClick={() => setLocation(`/portal/engagement/${engId}/design`)}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Design
        </Button>
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm text-muted-foreground font-medium hidden md:block">{engagementName} — Process Improvement Report</p>
          {/* Refresh button — always available */}
          <Button
            variant="outline"
            size="sm"
            onClick={loadReport}
            disabled={!!regenerating || loading}
            className="gap-1.5"
          >
            <RefreshCw className={cn("h-4 w-4", loading ? "animate-spin" : "")} />
            Refresh
          </Button>
          {/* Consultant-only regeneration controls */}
          {isConsultant && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleRegenerate("market")}
                disabled={!!regenerating}
                className="gap-1.5 text-blue-700 dark:text-blue-400 border-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 dark:bg-blue-500/10 dark:hover:bg-blue-50 dark:hover:bg-blue-500/10 dark:bg-blue-500/10 dark:bg-blue-50 dark:bg-blue-500/10"
                title="Regenerate market intelligence section"
              >
                {regenerating === "market" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                Regen Market
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleRegenerate("change")}
                disabled={!!regenerating}
                className="gap-1.5 text-violet-700 border-violet-300 hover:bg-violet-50"
                title="Regenerate change impact analysis"
              >
                {regenerating === "change" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BarChart2 className="h-3.5 w-3.5" />}
                Regen Change Impact
              </Button>
            </>
          )}
          {data?.hasOverride && (
            <a
              href={`/api/report/${engId}/override-file`}
              download={data.overrideFileName ?? "Final-Report"}
              className="inline-flex items-center gap-2 text-sm font-medium px-3 py-1.5 rounded-md border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors no-print"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              Download Report
            </a>
          )}
          <Button onClick={() => window.print()} size="sm">
            <Printer className="h-4 w-4 mr-2" /> Print / Save PDF
          </Button>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-8 py-10 space-y-2" style={{ fontFamily: "Inter, system-ui, sans-serif" }}>

        {/* ── COVER PAGE ───────────────────────────────────────────────────── */}
        <div className="pb-8 border-b-4 border-primary mb-10">
          <div className="inline-block bg-primary text-white text-xs font-bold px-3 py-1 rounded-full mb-5 tracking-wider">CONFIDENTIAL</div>
          <h1 className="text-4xl font-bold text-foreground leading-tight mb-2">
            Process Improvement Report
          </h1>
          <p className="text-2xl text-muted-foreground font-light mb-6">{engagementName}</p>
          <div className="grid grid-cols-2 gap-x-8 gap-y-1.5 text-sm text-muted-foreground max-w-md">
            {context?.targetProcess && <p><span className="font-semibold text-foreground">Process:</span> {context.targetProcess}</p>}
            {context?.sector && <p><span className="font-semibold text-foreground">Sector:</span> {context.sector}</p>}
            <p><span className="font-semibold text-foreground">Report Date:</span> {reportDate}</p>
            <p><span className="font-semibold text-foreground">Prepared by:</span> Actimise Process Intelligence</p>
          </div>
        </div>

        {/* ── EXECUTIVE SUMMARY ────────────────────────────────────────────── */}
        <Section id="executive-summary" title="Executive Summary">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
            <StatBox label="Steps in Current Process" value={stats.asiStepCount} />
            <StatBox label="Bottlenecks Identified" value={stats.bottleneckCount} color="text-red-600" />
            <StatBox label="Automation Opportunities" value={stats.automationCandidateCount} color="text-purple-600" />
            <StatBox label="Recommendations" value={stats.recommendationCount} color="text-primary" />
          </div>

          {stats.hasTobeMap && (
            <div className="grid grid-cols-3 gap-4 mb-6">
              <StatBox label="Optimised Steps" value={stats.tobeStepCount} sub="TO-BE process" color="text-green-600" />
              <StatBox label="Steps Simplified" value={Math.max(0, stats.stepsEliminated)} sub={stats.stepsEliminated > 0 ? "eliminated or merged" : "steps retained"} color="text-green-600" />
              <StatBox label="Automated in TO-BE" value={stats.tobeAutoCount} sub="steps automated" color="text-purple-600" />
            </div>
          )}

          {context?.problemStatement && (
            <div className="bg-muted/40 border rounded-lg p-4">
              <p className="text-sm font-semibold text-foreground mb-1">Problem Statement</p>
              <p className="text-muted-foreground leading-relaxed">{context.problemStatement}</p>
            </div>
          )}

          {context?.successCriteria && (
            <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-4 mt-3">
              <p className="text-sm font-semibold  mb-1">Success Criteria</p>
              <p className="text-emerald-700 dark:text-emerald-300 leading-relaxed">{context.successCriteria}</p>
            </div>
          )}
        </Section>

        {/* ── BUSINESS CONTEXT ─────────────────────────────────────────────── */}
        {context && (
          <Section id="business-context" title="Business Context">
            <div className="grid grid-cols-2 gap-4">
              {[
                { label: "Business Description", value: context.businessDescription },
                { label: "Sector", value: context.sector },
                { label: "Company Size", value: context.companySize },
                { label: "Geography", value: context.geography },
                { label: "Systems in Use", value: context.systemsInUse },
                { label: "Constraints", value: context.constraints },
              ].filter(x => x.value).map(({ label, value }) => (
                <div key={label} className="bg-card border rounded-lg p-4">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">{label}</p>
                  <p className="text-foreground text-sm leading-relaxed">{value}</p>
                </div>
              ))}
            </div>
            {context.painPoints && (
              <div className="mt-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-500/25 rounded-lg p-4">
                <p className="text-sm font-semibold  mb-1 flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" /> Reported Pain Points
                </p>
                <p className="text-amber-700 dark:text-amber-300 text-sm leading-relaxed">{context.painPoints}</p>
              </div>
            )}
          </Section>
        )}

        {/* ── PROGRAMME APPROACH ───────────────────────────────────────────── */}
        <Section id="programme-approach" title="Programme Approach">
          {(() => {
            const APPROACHES = [
              {
                key: "lean",
                label: "Lean",
                tagline: "Governance & Clarity",
                effort: "Low effort",
                effortColor: "text-teal-700 dark:text-teal-300",
                effortBg: "bg-teal-50 dark:bg-teal-500/10 border-teal-200 dark:border-teal-500/20",
                accentBg: "bg-teal-600",
                headerBg: "bg-teal-50 dark:bg-teal-500/10",
                ringColor: "ring-teal-400",
                design: "Fix ownership, eliminate redundant steps, add governance checkpoints. No new technology procurement — works entirely with what you already have.",
                enable: "Lightweight SOPs focused on role clarity and handoff ownership. Simple one-pagers, clear RACI accountability. Low training burden — mostly awareness sessions.",
                implement: "Minimal disruption. Changes roll out in 2–4 weeks using existing tools and team. No new system integrations or procurement required.",
                measure: "Track governance adherence, error-rate reduction, and handoff quality. Simple before/after metrics. A monthly check-in is sufficient.",
                bullets: ["No new technology required", "Fastest to implement (2–4 weeks)", "Focuses on ownership & governance", "Best when budget is limited or risk appetite is low"],
              },
              {
                key: "practical",
                label: "Practical",
                tagline: "Sensible Redesign",
                effort: "Medium effort",
                effortColor: "text-blue-700 dark:text-blue-300",
                effortBg: "bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/20",
                accentBg: "bg-blue-600",
                headerBg: "bg-blue-50 dark:bg-blue-500/10",
                ringColor: "ring-blue-400",
                design: "Targeted automation and process improvements using mostly existing systems. Pragmatic balance between change effort and efficiency gain — addresses top root causes without a full transformation.",
                enable: "Comprehensive SOPs with step-by-step procedures. Role-specific training for all affected teams. Governance framework with clear escalation paths and a named process owner.",
                implement: "Phased rollout over 6–12 weeks. Mix of quick wins in the first month and medium-term changes. Structured project tracking with regular status reviews.",
                measure: "KPIs across efficiency, quality, and cost. Full ROI calculation against implementation costs. 30/60/90-day post-implementation reviews against the pre-change baseline.",
                bullets: ["Balanced effort-to-value ratio", "Targets root causes directly", "Uses existing systems where possible", "Recommended starting point for most engagements"],
              },
              {
                key: "optimal",
                label: "Optimal",
                tagline: "Best Future State",
                effort: "High effort",
                effortColor: "text-purple-700 dark:text-purple-300",
                effortBg: "bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/20",
                accentBg: "bg-purple-600",
                headerBg: "bg-purple-50 dark:bg-purple-500/10",
                ringColor: "ring-purple-400",
                design: "Maximum efficiency with best-practice tooling. Full automation where viable, end-to-end process redesign. Highest implementation effort but greatest long-term return.",
                enable: "Full procedure library with role-specific training paths. E-learning modules, facilitator guides, and a structured change communication plan. Governance board with executive sponsorship.",
                implement: "3–6 month structured programme. Formal change management plan, stakeholder communication workstream, and dedicated project management. Executive steering group required.",
                measure: "Comprehensive performance dashboard. Benchmark comparison against industry peers. Executive reporting pack. Full business-case validation at 90 days and 6 months.",
                bullets: ["Maximum long-term return", "Full automation potential realised", "Requires dedicated change management", "Best for complex or high-volume processes with executive buy-in"],
              },
            ];
            const selected = APPROACHES.find(a => a.key === selectedApproach) ?? null;
            return (
              <div className="space-y-6">
                {selected ? (
                  <div className="flex items-start gap-3 bg-primary/5 border-2 border-primary/25 rounded-xl p-5">
                    <div className="shrink-0 h-9 w-9 rounded-full bg-primary flex items-center justify-center">
                      <CheckCircle2 className="h-5 w-5 text-white" />
                    </div>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-primary mb-0.5">Selected approach</p>
                      <p className="font-bold text-lg text-foreground">{selected.label} — {selected.tagline}</p>
                      <p className="text-sm text-muted-foreground mt-1 leading-relaxed max-w-2xl">
                        This approach was selected by your consultant during the Design phase and shapes how all subsequent phases — Enable, Implement, and Measure — have been framed and delivered.
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground italic">No programme approach has been selected for this engagement.</p>
                )}

                <p className="text-sm text-muted-foreground leading-relaxed">
                  The three approaches below represent different levels of ambition and investment. Understanding all three helps you see what was considered and why the selected approach was chosen.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {APPROACHES.map(ap => {
                    const isSelected = ap.key === selectedApproach;
                    return (
                      <div key={ap.key} className={cn(
                        "rounded-xl border-2 overflow-hidden transition-all",
                        isSelected ? `ring-2 ${ap.ringColor} border-transparent shadow-lg` : "border-border/60"
                      )}>
                        {/* Card header */}
                        <div className={cn("px-4 pt-4 pb-3 flex items-start justify-between gap-2", isSelected ? ap.headerBg : "bg-muted/30")}>
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <p className="font-bold text-sm text-foreground">{ap.label}</p>
                              {isSelected && (
                                <Badge className="text-[9px] px-1.5 py-0 h-4 bg-primary text-primary-foreground leading-none">
                                  Selected
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">{ap.tagline}</p>
                          </div>
                          <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full border", ap.effortBg, ap.effortColor)}>
                            {ap.effort}
                          </span>
                        </div>

                        {/* Phase breakdown */}
                        <div className="px-4 pt-3 pb-4 space-y-3 bg-card">
                          {[
                            { label: "Design", text: ap.design },
                            { label: "Enable", text: ap.enable },
                            { label: "Implement", text: ap.implement },
                            { label: "Measure", text: ap.measure },
                          ].map(({ label, text }) => (
                            <div key={label}>
                              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-0.5">{label}</p>
                              <p className="text-xs text-foreground/80 leading-relaxed">{text}</p>
                            </div>
                          ))}

                          <div className="pt-2 border-t space-y-1.5">
                            {ap.bullets.map((b, i) => (
                              <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                                <span className={cn("mt-1.5 shrink-0 h-1.5 w-1.5 rounded-full", isSelected ? ap.accentBg : "bg-muted-foreground/30")} />
                                {b}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </Section>

        {/* ── AS-IS PROCESS ────────────────────────────────────────────────── */}
        {asiSteps.length > 0 && (
          <Section id="asis-process" title="Current Process (AS-IS)">
            <p className="text-muted-foreground text-sm mb-4 leading-relaxed">
              The following process map shows the current state of the process as documented during the capture phase.
              Each step has been categorised and reviewed for bottlenecks, rework loops, and automation potential.
            </p>
            <ProcessMapDiagram steps={asiSteps} title="AS-IS Process Map" layer="asis" />

            {/* Key issues table */}
            <div className="mt-6 space-y-4">
              {asiSteps.filter((s: any) => s.isBottleneck).length > 0 && (
                <div>
                  <h3 className="text-sm font-bold  mb-2 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" /> Bottlenecks ({asiSteps.filter((s: any) => s.isBottleneck).length})
                  </h3>
                  <div className="space-y-1.5">
                    {asiSteps.filter((s: any) => s.isBottleneck).map((s: any) => (
                      <div key={s.id} className="flex items-start gap-3 text-sm border rounded-lg p-3 bg-red-50 dark:bg-red-500/10">
                        <span className="font-semibold  shrink-0">{s.stepName}</span>
                        <span className="text-red-600 dark:text-red-400">{s.painPoints || s.description || "Causes delays or queues in the process"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {asiSteps.filter((s: any) => s.isRework).length > 0 && (
                <div>
                  <h3 className="text-sm font-bold  mb-2 flex items-center gap-1.5">
                    ↺ Rework Loops ({asiSteps.filter((s: any) => s.isRework).length})
                  </h3>
                  <div className="space-y-1.5">
                    {asiSteps.filter((s: any) => s.isRework).map((s: any) => (
                      <div key={s.id} className="flex items-start gap-3 text-sm border rounded-lg p-3 bg-orange-50 dark:bg-orange-500/10">
                        <span className="font-semibold  shrink-0">{s.stepName}</span>
                        <span className="text-orange-600 dark:text-orange-400">{s.painPoints || s.description || "Work is frequently corrected or repeated"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {asiSteps.filter((s: any) => s.isAutomationCandidate).length > 0 && (
                <div>
                  <h3 className="text-sm font-bold  mb-2 flex items-center gap-1.5">
                    <Zap className="h-4 w-4" /> Automation Opportunities ({asiSteps.filter((s: any) => s.isAutomationCandidate).length})
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {asiSteps.filter((s: any) => s.isAutomationCandidate).map((s: any) => (
                      <span key={s.id} className="text-xs px-2.5 py-1 rounded-full bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/25 font-medium">
                        {s.stepName}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Section>
        )}

        {/* ── MARKET RESEARCH ──────────────────────────────────────────────── */}
        {marketResearch && (
          <Section id="market-research" title="Market Research & Benchmarks" className="page-break">
            <p className="text-muted-foreground text-sm mb-5 leading-relaxed">
              The following market intelligence has been gathered to contextualise this engagement — providing sector benchmarks,
              regulatory context, and technology landscape to inform our recommendations.
            </p>
            <div className="space-y-4">
              {marketResearch.sectorBenchmarks && (
                <div className="bg-blue-50 dark:bg-blue-500/10 border border-blue-500/25 rounded-lg p-5">
                  <h3 className="font-bold text-blue-800 dark:text-blue-300 mb-3 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4" /> Sector Benchmarks
                  </h3>
                  <div className="text-blue-800 dark:text-blue-300 dark:text-blue-200">
                    <FormattedMarketText text={marketResearch.sectorBenchmarks} textClass="text-sm leading-relaxed" />
                  </div>
                </div>
              )}
              {marketResearch.bestPractices && (
                <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-5">
                  <h3 className="font-bold  mb-3 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" /> Industry Best Practices
                  </h3>
                  <div className="text-emerald-800 dark:text-emerald-300 dark:text-emerald-200">
                    <FormattedMarketText text={marketResearch.bestPractices} numbered textClass="text-sm leading-relaxed" />
                  </div>
                </div>
              )}
              {marketResearch.regulatoryContext && (
                <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-500/25 rounded-lg p-5">
                  <h3 className="font-bold text-amber-800 dark:text-amber-300 mb-3 flex items-center gap-2">
                    <Target className="h-4 w-4" /> Regulatory Context
                  </h3>
                  <div className="text-amber-800 dark:text-amber-300 dark:text-amber-200">
                    <FormattedMarketText text={marketResearch.regulatoryContext} textClass="text-sm leading-relaxed" />
                  </div>
                </div>
              )}
              {marketResearch.technologyLandscape && (
                <div className="bg-muted/40 border rounded-lg p-5">
                  <h3 className="font-bold text-foreground mb-3">Technology Landscape</h3>
                  <div className="text-muted-foreground">
                    <FormattedMarketText text={marketResearch.technologyLandscape} vendorStyle textClass="text-sm leading-relaxed" />
                  </div>
                </div>
              )}
            </div>
          </Section>
        )}

        {/* ── ROOT CAUSES ──────────────────────────────────────────────────── */}
        {rootCauses.length > 0 && (
          <Section id="root-causes" title="Root Cause Analysis">
            <p className="text-muted-foreground text-sm mb-4 leading-relaxed">
              The following root causes have been identified through structured analysis of the process data and stakeholder input.
            </p>
            <div className="space-y-3">
              {rootCauses.map((rc: any, i: number) => (
                <div key={rc.id} className="flex gap-4 border rounded-lg p-4">
                  <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0 text-sm">{i + 1}</div>
                  <div>
                    <p className="font-semibold text-foreground">{rc.title ?? rc.description}</p>
                    {rc.description && rc.title && <p className="text-sm text-muted-foreground mt-1">{rc.description}</p>}
                    {rc.category && <span className="inline-block mt-1.5 text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground capitalize">{rc.category}</span>}
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* ── RECOMMENDATIONS ──────────────────────────────────────────────── */}
        {recommendations.length > 0 && (
          <Section id="recommendations" title="Recommended Improvements" className="page-break">
            <p className="text-muted-foreground text-sm mb-5 leading-relaxed">
              These recommendations are ranked by priority and impact. Each is directly linked to an identified issue
              and includes the expected benefit and the steps it addresses.
            </p>

            {[{ label: "High Priority", recs: highRecs, color: "#dc2626" },
              { label: "Medium Priority", recs: medRecs, color: "#d97706" },
              { label: "Lower Priority", recs: lowRecs, color: "#16a34a" }]
              .filter(g => g.recs.length > 0)
              .map(({ label, recs, color }) => (
                <div key={label} className="mb-6">
                  <h3 className="text-sm font-bold mb-3 flex items-center gap-2" style={{ color }}>
                    <span className="w-2 h-2 rounded-full inline-block" style={{ background: color }} />
                    {label} ({recs.length})
                  </h3>
                  <div className="space-y-3">
                    {recs.map((rec: any, i: number) => (
                      <div key={rec.id} className="border rounded-lg overflow-hidden">
                        <div className="h-1" style={{ background: color }} />
                        <div className="p-4">
                          <div className="flex items-start gap-3">
                            <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 text-white mt-0.5"
                              style={{ background: color }}>
                              {i + 1}
                            </span>
                            <div className="flex-1">
                              <p className="font-semibold text-foreground">{rec.title}</p>
                              <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{rec.description}</p>
                              <div className="flex gap-2 flex-wrap mt-2">
                                {rec.category && (
                                  <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">
                                    {CATEGORY_LABELS[rec.category] ?? rec.category}
                                  </span>
                                )}
                                <span className="text-xs px-2 py-0.5 rounded-full bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300">
                                  <Clock className="h-3 w-3 inline mr-1" />{rec.effort} effort
                                </span>
                                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300">
                                  <TrendingUp className="h-3 w-3 inline mr-1" />{rec.impact} impact
                                </span>
                              </div>
                              {rec.expectedBenefit && (
                                <div className="mt-2.5 flex items-start gap-1.5 bg-emerald-50 dark:bg-emerald-500/10 rounded-md px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300 font-medium">
                                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                                  <span>{rec.expectedBenefit}</span>
                                </div>
                              )}
                              {rec.affectedSteps && (
                                <p className="text-xs text-muted-foreground mt-2">
                                  <span className="font-medium">Affects:</span> {rec.affectedSteps}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
          </Section>
        )}

        {/* ── BEFORE vs AFTER COMPARISON ──────────────────────────────────── */}
        {recommendations.length > 0 && (
          <Section id="comparison" title="Before & After — Improvement by Improvement">
            <p className="text-muted-foreground text-sm mb-6 leading-relaxed">
              Each improvement is shown side-by-side: the current problem on the left, and what changes — and the
              specific benefit gained — on the right.
            </p>
            <div className="space-y-5">
              {recommendations.map((rec: any, i: number) => {
                const priorityColor =
                  rec.priority === "high" ? { bar: "#dc2626", bg: "bg-red-50 dark:bg-red-500/10", border: "border-red-500/25", text: "", badge: "bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300" } :
                  rec.priority === "medium" ? { bar: "#d97706", bg: "bg-amber-50 dark:bg-amber-500/10", border: "border-amber-500/25", text: "", badge: "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300" } :
                  { bar: "#16a34a", bg: "bg-emerald-50 dark:bg-emerald-500/10", border: "border-emerald-500/25", text: "", badge: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" };

                // Match affected steps from both AS-IS and TO-BE lists
                const affectedNames = rec.affectedSteps
                  ? rec.affectedSteps.split(/[,;]+/).map((s: string) => s.trim().toLowerCase()).filter(Boolean)
                  : [];
                const matchedAsis = affectedNames.length > 0
                  ? asiSteps.filter((s: any) => affectedNames.some((n: string) => s.stepName.toLowerCase().includes(n) || n.includes(s.stepName.toLowerCase())))
                  : [];
                const matchedTobe = affectedNames.length > 0
                  ? tobeSteps.filter((s: any) => affectedNames.some((n: string) => s.stepName.toLowerCase().includes(n) || n.includes(s.stepName.toLowerCase())))
                  : [];

                return (
                  <div key={rec.id} className="rounded-xl border overflow-hidden shadow-sm">
                    {/* Header bar */}
                    <div className="h-1.5" style={{ background: priorityColor.bar }} />
                    <div className="px-4 pt-3 pb-2 bg-muted/30 border-b flex items-center gap-3 flex-wrap">
                      <span className="text-xs px-2 py-0.5 rounded-full font-bold capitalize" style={{ background: priorityColor.bar + "22", color: priorityColor.bar }}>
                        {rec.priority} priority
                      </span>
                      {rec.category && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">
                          {CATEGORY_LABELS[rec.category] ?? rec.category}
                        </span>
                      )}
                      <span className="text-sm font-bold text-foreground">#{i + 1} {rec.title}</span>
                    </div>

                    {/* Before / After columns */}
                    <div className="grid grid-cols-2 divide-x">
                      {/* BEFORE */}
                      <div className="p-4 bg-red-50 dark:bg-red-500/10">
                        <div className="flex items-center gap-1.5 mb-3">
                          <span className="w-5 h-5 rounded-full bg-red-50 dark:bg-red-500/100 text-white flex items-center justify-center text-xs font-bold shrink-0">✕</span>
                          <span className="text-xs font-bold  uppercase tracking-wide">Before (Current State)</span>
                        </div>
                        <p className="text-sm text-muted-foreground leading-relaxed">{rec.description}</p>
                        {(matchedAsis.length > 0 || rec.affectedSteps) && (
                          <div className="mt-3">
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Affected steps today</p>
                            {matchedAsis.length > 0 ? (
                              <div className="space-y-1">
                                {matchedAsis.map((s: any) => (
                                  <div key={s.id} className="text-xs flex items-start gap-1.5 text-muted-foreground">
                                    <span className="w-1.5 h-1.5 rounded-full bg-red-400 mt-1.5 shrink-0" />
                                    <span>
                                      <span className="font-medium">{s.stepName}</span>
                                      {(s.isBottleneck || s.isRework) && (
                                        <span className="ml-1 text-red-500 dark:text-red-400">{s.isBottleneck ? "⚡ bottleneck" : ""}{s.isRework ? " ↺ rework" : ""}</span>
                                      )}
                                      {s.painPoints && <span className="text-muted-foreground ml-1">— {s.painPoints}</span>}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : rec.affectedSteps ? (
                              <p className="text-xs text-muted-foreground italic">{rec.affectedSteps}</p>
                            ) : null}
                          </div>
                        )}
                      </div>

                      {/* AFTER */}
                      <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10">
                        <div className="flex items-center gap-1.5 mb-3">
                          <span className="w-5 h-5 rounded-full bg-green-50 dark:bg-green-500/100 text-white flex items-center justify-center text-xs font-bold shrink-0">✓</span>
                          <span className="text-xs font-bold  uppercase tracking-wide">After (Future State)</span>
                        </div>

                        {/* What changes */}
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {CATEGORY_LABELS[rec.category] === "Automation"
                            ? `This step will be automated — removing manual effort and eliminating the potential for human error.`
                            : CATEGORY_LABELS[rec.category] === "Elimination"
                            ? `This step will be removed from the process entirely — reducing cycle time and complexity.`
                            : CATEGORY_LABELS[rec.category] === "Consolidation"
                            ? `Multiple steps are merged into a single streamlined step — reducing handoffs and wait time.`
                            : CATEGORY_LABELS[rec.category] === "Resequence"
                            ? `Steps are reordered to remove blocking dependencies and improve flow.`
                            : CATEGORY_LABELS[rec.category] === "Digitise"
                            ? `Manual paper or email-based work is replaced with a digital system — creating an audit trail and faster processing.`
                            : CATEGORY_LABELS[rec.category] === "Standardise"
                            ? `A consistent, repeatable way of working is established — reducing variation and errors.`
                            : `This change is applied to the process, eliminating the identified problem.`
                          }
                        </p>

                        {matchedTobe.length > 0 && (
                          <div className="mt-3">
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">In the new process</p>
                            <div className="space-y-1">
                              {matchedTobe.map((s: any) => (
                                <div key={s.id} className="text-xs flex items-start gap-1.5 text-muted-foreground">
                                  <span className="w-1.5 h-1.5 rounded-full bg-green-400 mt-1.5 shrink-0" />
                                  <span>
                                    <span className="font-medium">{s.stepName}</span>
                                    {s.isAutomationCandidate && <span className="ml-1 text-purple-600 dark:text-purple-400">⚡ automated</span>}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Expected benefit */}
                        {rec.expectedBenefit && (
                          <div className="mt-3 flex items-start gap-2 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-500/30 rounded-lg px-3 py-2.5">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                            <div>
                              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 dark:text-emerald-200 mb-0.5">Expected Benefit</p>
                              <p className="text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">{rec.expectedBenefit}</p>
                            </div>
                          </div>
                        )}

                        {/* Effort / Impact chips */}
                        <div className="flex gap-2 mt-3">
                          <span className="text-xs px-2 py-1 rounded-md bg-card border text-muted-foreground">
                            <Clock className="h-3 w-3 inline mr-1" />{rec.effort} effort
                          </span>
                          <span className="text-xs px-2 py-1 rounded-md bg-card border text-muted-foreground">
                            <TrendingUp className="h-3 w-3 inline mr-1" />{rec.impact} impact
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>
        )}

        {/* ── TO-BE PROCESS ────────────────────────────────────────────────── */}
        {tobeSteps.length > 0 && (
          <Section id="tobe-process" title="Future State Process (TO-BE)" className="page-break">
            <p className="text-muted-foreground text-sm mb-4 leading-relaxed">
              The optimised future-state process incorporates all recommended improvements — removing waste, automating
              repetitive steps, and resequencing for efficiency. This is the target state to implement.
            </p>

            <div className="grid grid-cols-3 gap-3 mb-5">
              <div className="text-center bg-emerald-50 dark:bg-emerald-500/10 rounded-lg p-3 border border-emerald-500/25">
                <p className="text-2xl font-bold ">{tobeSteps.length}</p>
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5">Optimised steps</p>
              </div>
              <div className="text-center bg-purple-50 dark:bg-purple-500/10 rounded-lg p-3 border border-purple-500/25">
                <p className="text-2xl font-bold ">{stats.tobeAutoCount}</p>
                <p className="text-xs text-purple-600 dark:text-purple-400 mt-0.5">Automated steps</p>
              </div>
              <div className="text-center bg-blue-50 dark:bg-blue-500/10 rounded-lg p-3 border border-blue-500/25">
                <p className="text-2xl font-bold ">{Math.max(0, stats.asiStepCount - stats.tobeStepCount)}</p>
                <p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5">Steps simplified</p>
              </div>
            </div>

            <ProcessMapDiagram steps={tobeSteps} title="TO-BE Process Map" layer="tobe" />

            {/* Step-by-step comparison table */}
            {tobeSteps.length > 0 && (
              <div className="mt-6">
                <h3 className="text-sm font-bold text-foreground mb-3">TO-BE Step Summary</h3>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="text-left p-3 font-semibold text-muted-foreground">#</th>
                        <th className="text-left p-3 font-semibold text-muted-foreground">Step</th>
                        <th className="text-left p-3 font-semibold text-muted-foreground">Who</th>
                        <th className="text-left p-3 font-semibold text-muted-foreground">System</th>
                        <th className="text-left p-3 font-semibold text-muted-foreground">Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tobeSteps.map((s: any, i: number) => (
                        <tr key={s.id} className="border-t">
                          <td className="p-3 text-muted-foreground">{i + 1}</td>
                          <td className="p-3 font-medium text-foreground">{s.stepName}</td>
                          <td className="p-3 text-muted-foreground">{s.ownerRole ?? s.swimlane ?? "—"}</td>
                          <td className="p-3 text-muted-foreground">{s.systemTool ?? "—"}</td>
                          <td className="p-3">
                            {s.isAutomationCandidate
                              ? <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/15 ">⚡ Automated</span>
                              : <span className="text-xs text-muted-foreground capitalize">{s.stepClass ?? s.stepType}</span>
                            }
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </Section>
        )}

        {/* ── TECHNOLOGY RECOMMENDATIONS ───────────────────────────────────── */}
        {techRecommendations.length > 0 && (
          <Section id="tech-tools" title="Technology Recommendations">
            <p className="text-muted-foreground text-sm mb-4 leading-relaxed">
              These tools and platforms have been selected specifically for this organisation's sector, size, and existing systems.
            </p>
            <div className="space-y-3">
              {techRecommendations.map((t: any, i: number) => (
                <div key={t.id} className="flex gap-4 border rounded-lg p-4">
                  <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-500/15  flex items-center justify-center font-bold shrink-0 text-sm">{i + 1}</div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-foreground">{t.toolName ?? t.productName}</p>
                      {t.category && <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground capitalize">{t.category}</span>}
                    </div>
                    {t.purpose && <p className="text-sm text-muted-foreground mt-1">{t.purpose}</p>}
                    {t.rationale && <p className="text-sm mt-1 text-muted-foreground">{t.rationale}</p>}
                    {t.estimatedCost && <p className="text-xs text-muted-foreground mt-2">Estimated cost: {t.estimatedCost}</p>}
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* ── CHANGE IMPACT ────────────────────────────────────────────────── */}
        {changeImpacts.length > 0 && (
          <Section id="change-impact" title="Change Impact Assessment">
            <p className="text-muted-foreground text-sm mb-4 leading-relaxed">
              Implementing these changes will have the following impacts across the organisation. Mitigation actions are provided for each.
            </p>
            <div className="space-y-3">
              {changeImpacts.map((ci: any) => (
                <div key={ci.id} className="border rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <span className={cn("text-xs px-2 py-1 rounded-full font-semibold shrink-0 capitalize",
                      ci.impactLevel === "high" ? "bg-red-100 text-red-700 dark:text-red-400 dark:bg-red-900/40 dark:text-red-300" :
                      ci.impactLevel === "medium" ? "bg-amber-100 text-amber-700 dark:text-amber-400 dark:bg-amber-900/40 dark:text-amber-300" : "bg-green-100 text-green-700 dark:text-green-400 dark:bg-green-900/40 dark:text-green-300"
                    )}>{ci.impactLevel}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-foreground">{ci.area}</p>
                      <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{ci.description}</p>
                      {ci.affectedRoles && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {parseListField(ci.affectedRoles).map((r, i) => (
                            <span key={i} className="px-2 py-0.5 bg-muted text-muted-foreground text-xs rounded-full font-medium">{r}</span>
                          ))}
                        </div>
                      )}
                      {ci.mitigationActions && (
                        <div className="mt-3 px-3 pt-2.5 pb-1 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-500/20 rounded-lg">
                          <p className="text-xs font-semibold  uppercase tracking-wide mb-1.5">Mitigation Actions</p>
                          <div className="">
                            <MarkdownContent content={normaliseMitigations(ci.mitigationActions)} className="text-xs" />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* ── FOOTER ───────────────────────────────────────────────────────── */}
        <div className="pt-8 border-t mt-12 text-xs text-muted-foreground flex items-center justify-between">
          <p>Generated by Actimise Process Intelligence · {reportDate}</p>
          <p>CONFIDENTIAL — Not for redistribution</p>
        </div>
      </div>
    </>
  );
}
