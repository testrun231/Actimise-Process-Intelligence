import { useState, useEffect, useRef } from "react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { SmartNextStep } from "@/components/SmartNextStep";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { StalenessAlert } from "@/components/StalenessAlert";
import { MarkdownContent } from "@/components/MarkdownContent";
import { ProcessMapDiagram } from "@/components/ProcessMapDiagram";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Play, ChevronRight, Lightbulb, Monitor, Users, AlertTriangle,
  GitMerge, Wand2, History, RotateCcw, Zap, TrendingUp, Clock,
  CheckCircle2, ArrowRight, Target, Cpu, AlertCircle, Globe,
  Building2, BarChart3, Star, Search, ExternalLink, Layers
} from "lucide-react";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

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

interface Props { params: { engId: string } }

const PRIORITY_COLORS: Record<string, string> = {
  high: "bg-red-100 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30",
  medium: "bg-amber-100 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  low: "bg-green-100 text-green-800 dark:text-green-300 border-green-200 dark:border-green-500/30",
};

const EFFORT_COLORS: Record<string, string> = {
  low: "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400",
  medium: "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400",
  high: "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400",
};

const IMPACT_COLORS: Record<string, string> = {
  high: "bg-blue-100 text-blue-800 dark:text-blue-300",
  medium: "bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400",
  low: "bg-slate-50 dark:bg-muted/30 text-slate-600",
};

const CATEGORY_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  automation:    { label: "Automation",    color: "bg-purple-100 text-purple-800 dark:text-purple-300", icon: <Zap className="h-3 w-3" /> },
  elimination:   { label: "Elimination",   color: "bg-red-100 text-red-700 dark:text-red-400",       icon: <AlertCircle className="h-3 w-3" /> },
  consolidation: { label: "Consolidation", color: "bg-orange-100 text-orange-800 dark:text-orange-300", icon: <GitMerge className="h-3 w-3" /> },
  resequence:    { label: "Resequence",    color: "bg-cyan-100 text-cyan-800",     icon: <ArrowRight className="h-3 w-3" /> },
  digitise:      { label: "Digitise",      color: "bg-blue-100 text-blue-800 dark:text-blue-300",     icon: <Cpu className="h-3 w-3" /> },
  governance:    { label: "Governance",    color: "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300",   icon: <Target className="h-3 w-3" /> },
  standardise:   { label: "Standardise",   color: "bg-teal-100 text-teal-800 dark:text-teal-300",     icon: <CheckCircle2 className="h-3 w-3" /> },
};

export default function DesignPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const iterInputRef = useRef<HTMLTextAreaElement>(null);

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [tobeSteps, setTobeSteps] = useState<any[]>([]);
  const [iterations, setIterations] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [iterating, setIterating] = useState(false);
  const [currentPhase, setCurrentPhase] = useState<number | null>(null);
  const [options, setOptions] = useState<{ lean: any; practical: any; optimal: any }>({ lean: null, practical: null, optimal: null });
  const [activeOption, setActiveOption] = useState<"lean" | "practical" | "optimal">("lean");
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);

  const loadAll = async () => {
    try {
      const [d, mapData, eng, opts] = await Promise.all([
        apiFetch<any>(`/design/${engId}`, token),
        apiFetch<any>(`/design/${engId}/tobe-map`, token).catch(() => ({ steps: [], iterations: [] })),
        apiFetch<any>(`/engagements/${engId}`, token).catch(() => null),
        apiFetch<any>(`/design/${engId}/tobe-map/options`, token).catch(() => ({ lean: null, practical: null, optimal: null })),
      ]);
      setData(d);
      setTobeSteps(mapData?.steps ?? []);
      setIterations(mapData?.iterations ?? []);
      if (eng?.currentPhase) setCurrentPhase(eng.currentPhase);
      setOptions(opts ?? { lean: null, practical: null, optimal: null });
      if (d?.selectedApproach) setSelectedApproach(d.selectedApproach as ApproachType);
      if (d?.generatedWithApproach) setGeneratedWithApproach(d.generatedWithApproach as ApproachType);
    } finally { setLoading(false); }
  };

  useEffect(() => { loadAll(); }, [engId, token]);

  const generate = async (type: string) => {
    setGenerating(type);
    try {
      const endpoints: Record<string, string> = {
        recommendations: `/design/${engId}/recommendations/generate`,
        raci: `/design/${engId}/raci/generate`,
        changeImpact: `/design/${engId}/change-impact/generate`,
        marketIntelligence: `/design/${engId}/market-intelligence/generate`,
      };
      await apiFetch(endpoints[type], token, { method: "POST" });
      if (type === "recommendations") {
        // Also regenerate tech recs alongside recommendations
        await apiFetch(`/design/${engId}/tech-recommendations/generate`, token, { method: "POST" }).catch(() => {});
      }
      toast({ title: "Generated successfully" });
      await loadAll();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(null); }
  };

  const generateTobeMap = async () => {
    setGenerating("tobeMap");
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/generate`, token, { method: "POST" });
      setTobeSteps(result?.steps ?? []);
      setIterations(result?.iterations ?? []);
      toast({ title: "TO-BE map generated" });
    } catch (err: any) {
      toast({ title: "TO-BE map failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(null); }
  };

  const generateOption = async (optionType: "lean" | "practical" | "optimal") => {
    setGenerating(`option-${optionType}`);
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/generate-option`, token, {
        method: "POST",
        body: JSON.stringify({ optionType }),
      });
      setOptions(prev => ({ ...prev, [optionType]: result }));
      toast({ title: `${optionType.charAt(0).toUpperCase() + optionType.slice(1)} option generated` });
    } catch (err: any) {
      toast({ title: "Option generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(null); }
  };

  const iterateMap = async () => {
    if (!instruction.trim()) return;
    setIterating(true);
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/iterate`, token, {
        method: "POST",
        body: JSON.stringify({ instruction: instruction.trim() }),
      });
      setTobeSteps(result?.steps ?? []);
      setIterations(result?.iterations ?? []);
      setInstruction("");
      toast({ title: "Map refined" });
    } catch (err: any) {
      toast({ title: "Refinement failed", description: err.message, variant: "destructive" });
    } finally { setIterating(false); }
  };

  const restoreIteration = async (iterId: number, label: string) => {
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/iterations/${iterId}/restore`, token, { method: "POST" });
      setTobeSteps(result?.steps ?? []);
      setIterations(result?.iterations ?? []);
      setShowHistory(false);
      toast({ title: "Version restored", description: label });
    } catch (err: any) {
      toast({ title: "Restore failed", description: err.message, variant: "destructive" });
    }
  };

  const selectApproach = async (approach: ApproachType) => {
    setSavingApproach(true);
    try {
      await apiFetch(`/design/${engId}/selected-approach`, token, {
        method: "PATCH",
        body: JSON.stringify({ selectedApproach: approach }),
      });
      setSelectedApproach(approach);
      toast({ title: `${approach.charAt(0).toUpperCase() + approach.slice(1)} approach selected` });
    } catch (err: any) {
      toast({ title: "Failed to save approach", description: err.message, variant: "destructive" });
    } finally { setSavingApproach(false); }
  };

  const advancePhase = async () => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, { method: "POST" });
      setLocation(`/console/engagement/${engId}/plan`);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setAdvancing(false); }
  };

  const recommendations = data?.recommendations ?? [];
  const techRecs = data?.techRecommendations ?? [];
  const raciMatrix = data?.raciMatrix ?? [];
  const changeImpacts = data?.changeImpacts ?? [];
  const marketIntelligence = data?.marketIntelligence ?? null;
  const tobeAutoCount = tobeSteps.filter(s => s.isAutomationCandidate).length;

  if (loading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 4: Design" phaseKey="design">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 4: Design" phaseKey="design">
      <div className="space-y-4">
        <StalenessAlert engagementId={engId} phase="design" />

        {/* ── Programme Approach ── */}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Programme Approach</p>
          {selectedApproach && generatedWithApproach && generatedWithApproach !== selectedApproach && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>
                Content was generated using the <strong className="capitalize">{generatedWithApproach}</strong> approach, but you have now selected <strong className="capitalize">{selectedApproach}</strong>.
                Regenerate recommendations to apply the updated approach.
              </span>
            </div>
          )}
          <ProgrammeApproach
            phase="design"
            selectedApproach={selectedApproach}
            onSelect={selectApproach}
            saving={savingApproach}
          />
        </div>

        <SmartNextStep
          phaseKey="design"
          steps={[
            {
              id: "no-recommendations",
              condition: recommendations.length === 0,
              emoji: "💡",
              priority: "urgent",
              title: "Generate your improvement recommendations",
              description: "This phase designs the improved version of your process. Start by clicking 'Generate Recommendations' — the AI will produce a set of specific, practical improvements based on everything captured and diagnosed so far.",
              tip: "Recommendations are grouped into categories like process, technology, people, and governance. You can edit or remove any of them.",
            },
            {
              id: "no-tobe-map",
              condition: recommendations.length > 0 && tobeSteps.length === 0,
              emoji: "🗺️",
              title: "Build your TO-BE process map",
              description: `You have ${recommendations.length} recommendation${recommendations.length === 1 ? "" : "s"} — great! Now switch to the TO-BE Map tab to design what your improved process will look like as a step-by-step flow.`,
            },
            {
              id: "all-done",
              condition: recommendations.length > 0 && tobeSteps.length > 0,
              emoji: "✅",
              title: "Design phase looking great!",
              description: `You have ${recommendations.length} recommendation${recommendations.length === 1 ? "" : "s"} and a TO-BE process map. Review them, then advance to the Plan phase.`,
            },
          ]}
        />
        <Tabs defaultValue="recommendations">
          <TabsList>
            <TabsTrigger value="recommendations">
              Recommendations
              {recommendations.length > 0 && <span className="ml-1.5 text-xs bg-primary/10 text-primary rounded-full px-1.5">{recommendations.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="tech">Technology</TabsTrigger>
            <TabsTrigger value="market" className="gap-1">
              <Globe className="h-3.5 w-3.5" />Market Intelligence
            </TabsTrigger>
            <TabsTrigger value="raci">RACI Matrix</TabsTrigger>
            <TabsTrigger value="change">Change Impact</TabsTrigger>
            <TabsTrigger value="tobe" className="gap-1.5">
              <GitMerge className="h-3.5 w-3.5" />TO-BE Map
              {tobeSteps.length > 0 && <span className="ml-1 text-xs bg-primary/10 text-primary rounded-full px-1.5">{tobeSteps.length}</span>}
            </TabsTrigger>
          </TabsList>

          {/* ── RECOMMENDATIONS ─────────────────────────────────────────────── */}
          <TabsContent value="recommendations" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">AI-generated process improvement recommendations</p>
              <Button size="sm" onClick={() => generate("recommendations")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "recommendations" && "animate-pulse")} />
                {generating === "recommendations" ? "Generating..." : recommendations.length ? "Regenerate" : "Generate Recommendations"}
              </Button>
            </div>
            {recommendations.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Lightbulb className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No recommendations yet. Complete the Diagnose phase first, then generate recommendations.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner />
                {["high", "medium", "low"].map(priority => {
                  const group = recommendations.filter((r: any) => r.priority === priority);
                  if (group.length === 0) return null;
                  return (
                    <div key={priority}>
                      <div className="flex items-center gap-2 mb-2">
                        <span className={cn("text-xs font-semibold px-2.5 py-0.5 rounded-full capitalize border", PRIORITY_COLORS[priority])}>{priority} priority</span>
                      </div>
                      <div className="space-y-2">
                        {group.map((r: any, i: number) => {
                          const cat = CATEGORY_CONFIG[r.category] ?? null;
                          return (
                            <Card key={r.id} className="border-l-4" style={{ borderLeftColor: priority === "high" ? "#dc2626" : priority === "medium" ? "#d97706" : "#16a34a" }}>
                              <CardContent className="pt-4">
                                <div className="flex items-start gap-3">
                                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-bold flex-shrink-0 mt-0.5">
                                    {i + 1}
                                  </div>
                                  <div className="flex-1">
                                    <p className="font-medium">{r.title}</p>
                                    <p className="text-sm text-muted-foreground mt-1">{r.description}</p>
                                    <div className="flex gap-2 mt-2 flex-wrap items-center">
                                      {cat && (
                                        <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", cat.color)}>
                                          {cat.icon} {cat.label}
                                        </span>
                                      )}
                                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", EFFORT_COLORS[r.effort] ?? "bg-gray-100 text-gray-700")}>
                                        <Clock className="h-3 w-3" /> {r.effort ?? "?"} effort
                                      </span>
                                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", IMPACT_COLORS[r.impact] ?? "bg-gray-100 text-gray-700")}>
                                        <TrendingUp className="h-3 w-3" /> {r.impact ?? "?"} impact
                                      </span>
                                    </div>
                                    {/* Traceability: Finding → Decision → Benefit */}
                                    <div className="mt-3 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden text-xs">
                                      <div className="bg-slate-50 dark:bg-muted/30 px-3 py-1.5 border-b">
                                        <span className="font-semibold text-slate-600 uppercase tracking-wider text-[10px]">Traceability</span>
                                      </div>
                                      <div className="divide-y">
                                        {r.affectedSteps && (
                                          <div className="flex items-start gap-2.5 px-3 py-2">
                                            <span className="bg-red-100 text-red-700 dark:text-red-400 font-semibold px-1.5 py-0.5 rounded text-[10px] shrink-0 mt-0.5">FINDING</span>
                                            <p className="text-muted-foreground">{r.affectedSteps}</p>
                                          </div>
                                        )}
                                        <div className="flex items-start gap-2.5 px-3 py-2">
                                          <span className="bg-blue-100 text-blue-700 dark:text-blue-400 font-semibold px-1.5 py-0.5 rounded text-[10px] shrink-0 mt-0.5">DESIGN</span>
                                          <p className="text-foreground font-medium">{r.title}</p>
                                        </div>
                                        {r.expectedBenefit && (
                                          <div className="flex items-start gap-2.5 px-3 py-2 bg-green-50 dark:bg-green-500/10">
                                            <span className="bg-green-200 text-green-800 dark:text-green-300 font-semibold px-1.5 py-0.5 rounded text-[10px] shrink-0 mt-0.5">BENEFIT</span>
                                            <p className="text-green-700 dark:text-green-400 font-medium">{r.expectedBenefit}</p>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ── TECH RECOMMENDATIONS ────────────────────────────────────────── */}
          <TabsContent value="tech" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">AI-recommended technology solutions calibrated to the selected approach. Regenerated automatically when recommendations are generated.</p>
            </div>
            {techRecs.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Monitor className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium">No technology recommendations yet</p>
                <p className="text-sm mt-1">Generate recommendations based on root causes and process improvements</p>
              </div>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner message="AI Draft — Technology recommendations require independent validation before presentation to the client." />
                {techRecs.map((t: any, idx: number) => {
                  const complexityColor = t.implementationComplexity === "high" ? "bg-red-100 text-red-700 dark:text-red-400" : t.implementationComplexity === "medium" ? "bg-amber-100 text-amber-700 dark:text-amber-400" : "bg-green-100 text-green-700 dark:text-green-400";
                  const tierColor = t.priceTier === "enterprise" ? "bg-purple-100 text-purple-700 dark:text-purple-400" : t.priceTier === "mid-market" ? "bg-blue-100 text-blue-700 dark:text-blue-400" : t.priceTier === "open-source" ? "bg-green-100 text-green-700 dark:text-green-400" : "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300";
                  return (
                    <Card key={t.id} className="overflow-hidden">
                      <div className="border-l-4 border-l-primary">
                        <CardHeader className="pb-2 pt-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Monitor className="h-4 w-4 text-primary shrink-0" />
                              <CardTitle className="text-base">{t.productName}</CardTitle>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                              <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", complexityColor)}>
                                {t.implementationComplexity} complexity
                              </span>
                              {t.priceTier && (
                                <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", tierColor)}>
                                  {t.priceTier}
                                </span>
                              )}
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3 pb-4">
                          {t.problemSolved && (
                            <p className="text-sm text-foreground leading-relaxed">{t.problemSolved}</p>
                          )}
                          {t.integrationConsiderations && (
                            <div className="rounded-md bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 px-3 py-2">
                              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-0.5">Integration considerations</p>
                              <p className="text-xs text-amber-700 dark:text-amber-400">{t.integrationConsiderations}</p>
                            </div>
                          )}
                          {t.alternatives && (
                            <div className="rounded-md bg-slate-50 dark:bg-muted/30 border border-slate-100 dark:border-slate-800 px-3 py-2">
                              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-0.5">Alternatives to consider</p>
                              <p className="text-xs text-slate-600">{t.alternatives}</p>
                            </div>
                          )}
                        </CardContent>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ── MARKET INTELLIGENCE ─────────────────────────────────────────── */}
          <TabsContent value="market" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <p className="text-sm text-muted-foreground">Competitor benchmarking, industry best practices, and market gaps</p>
              </div>
              <Button size="sm" onClick={() => generate("marketIntelligence")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "marketIntelligence" && "animate-pulse")} />
                {generating === "marketIntelligence" ? "Generating..." : marketIntelligence ? "Regenerate" : "Generate Market Intelligence"}
              </Button>
            </div>
            {!marketIntelligence ? (
              <div className="text-center py-16 border-2 border-dashed rounded-lg text-muted-foreground">
                <Globe className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium">No market intelligence yet</p>
                <p className="text-sm mt-1">Generate competitor benchmarking and industry best practice analysis</p>
                <Button variant="outline" className="mt-4" onClick={() => generate("marketIntelligence")} disabled={!!generating}>
                  Generate Market Intelligence
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner message="AI Draft — Market intelligence is AI-generated. Validate statistics and competitor data independently before client presentation." />

                {/* Industry Context */}
                {marketIntelligence.industryContext && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-blue-600" /> Industry Context & Market Trends
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-sm leading-relaxed whitespace-pre-line text-foreground">
                        {marketIntelligence.industryContext}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Benchmarks */}
                {marketIntelligence.benchmarks && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <BarChart3 className="h-4 w-4 text-emerald-600" /> Industry Performance Benchmarks
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-sm leading-relaxed whitespace-pre-line font-mono text-foreground bg-slate-50 dark:bg-muted/30 rounded-lg p-3 border">
                        {marketIntelligence.benchmarks}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Competitor Practices */}
                {marketIntelligence.competitorPractices && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Search className="h-4 w-4 text-amber-600" /> Competitor & Peer Practices
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-sm leading-relaxed whitespace-pre-line text-foreground">
                        {marketIntelligence.competitorPractices}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Best Practices */}
                {marketIntelligence.bestPractices && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Star className="h-4 w-4 text-violet-600" /> Industry Best Practices
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-sm leading-relaxed whitespace-pre-line text-foreground">
                        {marketIntelligence.bestPractices}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Gaps */}
                {marketIntelligence.gaps && (
                  <Card className="border-red-200 dark:border-red-500/30">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 text-red-600" /> Client Gaps vs. Market Standard
                      </CardTitle>
                      <CardDescription>Opportunities where this client is behind industry expectations</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="text-sm leading-relaxed whitespace-pre-line text-foreground bg-red-50 dark:bg-red-500/10 rounded-lg p-3 border border-red-100 dark:border-red-500/20">
                        {marketIntelligence.gaps}
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </TabsContent>

          {/* ── RACI MATRIX ─────────────────────────────────────────────────── */}
          <TabsContent value="raci" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Roles and responsibilities matrix</p>
              <Button size="sm" onClick={() => generate("raci")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "raci" && "animate-pulse")} />
                {generating === "raci" ? "Generating..." : raciMatrix.length ? "Regenerate" : "Generate RACI"}
              </Button>
            </div>
            {raciMatrix.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No RACI matrix yet</p>
              </div>
            ) : (
              <div className="space-y-2">
                <AiDraftBanner />
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th className="text-left p-3 font-medium">Process Step</th>
                        <th className="text-left p-3 font-medium">Responsible</th>
                        <th className="text-left p-3 font-medium">Accountable</th>
                        <th className="text-left p-3 font-medium">Consulted</th>
                        <th className="text-left p-3 font-medium">Informed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {raciMatrix.map((r: any, i: number) => (
                        <tr key={r.id} className={cn("border-t", i % 2 === 0 ? "" : "bg-muted/30")}>
                          <td className="p-3 font-medium">{r.processStep}</td>
                          <td className="p-3 text-muted-foreground">{r.responsible ?? "-"}</td>
                          <td className="p-3 text-muted-foreground">{r.accountable ?? "-"}</td>
                          <td className="p-3 text-muted-foreground">{r.consulted ?? "-"}</td>
                          <td className="p-3 text-muted-foreground">{r.informed ?? "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </TabsContent>

          {/* ── CHANGE IMPACT ────────────────────────────────────────────────── */}
          <TabsContent value="change" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Change impact assessment</p>
              <Button size="sm" onClick={() => generate("changeImpact")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "changeImpact" && "animate-pulse")} />
                {generating === "changeImpact" ? "Generating..." : changeImpacts.length ? "Regenerate" : "Generate Change Impact"}
              </Button>
            </div>
            {changeImpacts.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <AlertTriangle className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No change impact assessment yet</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner />
                {changeImpacts.map((ci: any) => (
                  <Card key={ci.id}>
                    <CardContent className="pt-4">
                      <div className="flex items-start gap-3">
                        <span className={cn("text-xs px-2 py-1 rounded-full font-medium flex-shrink-0 border capitalize", PRIORITY_COLORS[ci.impactLevel])}>
                          {ci.impactLevel}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{ci.area}</p>
                          <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{ci.description}</p>
                          {ci.affectedRoles && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {parseListField(ci.affectedRoles).map((r, i) => (
                                <span key={i} className="px-2 py-0.5 bg-slate-100 dark:bg-muted/50 text-slate-600 text-xs rounded-full font-medium">{r}</span>
                              ))}
                            </div>
                          )}
                          {ci.mitigationActions && (
                            <div className="mt-3 px-3 pt-2.5 pb-1 bg-green-50 dark:bg-green-500/10 border border-green-100 dark:border-green-500/20 rounded-lg">
                              <p className="text-xs font-semibold text-green-700 dark:text-green-400 uppercase tracking-wide mb-1.5">Mitigation Actions</p>
                              <div className="text-green-800 dark:text-green-300">
                                <MarkdownContent content={normaliseMitigations(ci.mitigationActions)} className="text-xs" />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── TO-BE MAP ───────────────────────────────────────────────────── */}
          <TabsContent value="tobe" className="mt-4 space-y-4">
            {tobeSteps.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <GitMerge className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium">No TO-BE map generated yet</p>
                <p className="text-sm">Complete the Capture phase with AS-IS steps, then generate the optimised TO-BE map here</p>
                <Button variant="outline" className="mt-3" onClick={generateTobeMap} disabled={!!generating}>Generate Now</Button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-4 text-sm text-muted-foreground flex-wrap">
                    <span className="font-medium text-foreground">{tobeSteps.length} steps</span>
                    {tobeAutoCount > 0 && <span className="text-purple-600 font-medium flex items-center gap-1"><Zap className="h-3.5 w-3.5" /> {tobeAutoCount} automated</span>}
                    {iterations.length > 0 && <span>{iterations.length} version{iterations.length !== 1 ? "s" : ""}</span>}
                  </div>
                  <div className="flex gap-2">
                    {iterations.length > 0 && (
                      <Button variant="outline" size="sm" onClick={() => setShowHistory(!showHistory)}>
                        <History className="h-4 w-4 mr-1.5" /> History
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={generateTobeMap} disabled={!!generating}>
                      <GitMerge className={cn("h-4 w-4 mr-1.5", generating === "tobeMap" && "animate-spin")} />
                      Regenerate
                    </Button>
                  </div>
                </div>

                <AiDraftBanner message="AI-generated TO-BE map — validate with client before finalising." />

                <div className="flex gap-4">
                  <div className="flex-1 min-w-0 space-y-4">
                    <ProcessMapDiagram steps={tobeSteps} title="TO-BE Process Map" layer="tobe" />

                    {/* AI Iteration panel */}
                    <Card className="border-dashed border-2 border-primary/30">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-sm flex items-center gap-2">
                          <Wand2 className="h-4 w-4 text-primary" /> Refine with AI
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Tell AI how to improve this map — targeted changes applied to the current version
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <Textarea
                          ref={iterInputRef}
                          placeholder="e.g. Remove the approval gate and route directly to fulfilment…"
                          value={instruction}
                          onChange={e => setInstruction(e.target.value)}
                          className="resize-none text-sm"
                          rows={3}
                          onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) iterateMap(); }}
                        />
                        <div className="flex items-center justify-between">
                          <p className="text-xs text-muted-foreground">⌘↵ to submit</p>
                          <Button size="sm" onClick={iterateMap} disabled={iterating || !instruction.trim()}>
                            <Wand2 className={cn("h-3.5 w-3.5 mr-1.5", iterating && "animate-spin")} />
                            {iterating ? "Refining…" : "Refine Map"}
                          </Button>
                        </div>
                        <div className="flex gap-2 flex-wrap pt-1">
                          {["Remove all bottlenecks", "Add automated notifications", "Eliminate rework loops", "Add parallel processing"].map(s => (
                            <button key={s} onClick={() => setInstruction(s)}
                              className="text-xs px-2.5 py-1 rounded-full border border-primary/20 text-primary/80 hover:bg-primary/5 transition-colors">
                              {s}
                            </button>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  {showHistory && iterations.length > 0 && (
                    <div className="w-72 shrink-0">
                      <Card className="h-fit sticky top-4">
                        <CardHeader className="pb-3">
                          <CardTitle className="text-sm flex items-center gap-2"><History className="h-4 w-4" /> Version History</CardTitle>
                          <CardDescription className="text-xs">{iterations.length} saved versions</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-2 max-h-[60vh] overflow-y-auto">
                          {[...iterations].reverse().map((iter: any) => {
                            const stats = iter.statsSummary as any;
                            return (
                              <div key={iter.id} className="p-3 border rounded-lg text-xs space-y-1.5">
                                <p className="font-semibold text-sm leading-tight">{iter.label ?? `v${iter.versionNumber}`}</p>
                                {iter.notes && <p className="text-muted-foreground leading-snug">{iter.notes}</p>}
                                {stats && (
                                  <div className="flex gap-3 text-muted-foreground">
                                    <span>{stats.stepsTotal} steps</span>
                                    {stats.autoCount > 0 && <span className="text-purple-600">⚡ {stats.autoCount}</span>}
                                  </div>
                                )}
                                {iter.prompt && <p className="italic text-muted-foreground truncate" title={iter.prompt}>"{iter.prompt}"</p>}
                                <Button size="sm" variant="outline" className="w-full h-7 text-xs"
                                  onClick={() => restoreIteration(iter.id, iter.label ?? `v${iter.versionNumber}`)}>
                                  <RotateCcw className="h-3 w-3 mr-1" /> Restore
                                </Button>
                              </div>
                            );
                          })}
                        </CardContent>
                      </Card>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ── Three TO-BE Design Options ── always visible ── */}
            <Card className="border-2 border-primary/20">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Star className="h-4 w-4 text-primary" /> Design Options
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Three alternative TO-BE designs — generate each to compare approaches before committing to one
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Tabs value={activeOption} onValueChange={v => setActiveOption(v as any)}>
                      <TabsList className="w-full grid grid-cols-3 mb-4">
                        <TabsTrigger value="lean" className="text-xs gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Lean
                        </TabsTrigger>
                        <TabsTrigger value="practical" className="text-xs gap-1">
                          <Target className="h-3 w-3" /> Practical
                        </TabsTrigger>
                        <TabsTrigger value="optimal" className="text-xs gap-1">
                          <TrendingUp className="h-3 w-3" /> Optimal
                        </TabsTrigger>
                      </TabsList>

                      {(["lean", "practical", "optimal"] as const).map(opt => {
                        const optionMeta = {
                          lean:      { label: "Lean — Governance & Clarity",   desc: "Minimal change. Fix ownership, eliminate redundant steps, add governance. No new procurement.",    color: "text-teal-700 dark:text-teal-400" },
                          practical: { label: "Practical — Sensible Redesign", desc: "Targeted automation and operational improvements using mostly existing systems.",                   color: "text-blue-700 dark:text-blue-400" },
                          optimal:   { label: "Optimal — Best Future State",   desc: "Maximum efficiency with appropriate tooling. Best-practice design. Highest implementation effort.", color: "text-purple-700 dark:text-purple-400" },
                        }[opt];
                        const iter = options[opt];
                        const steps: any[] = iter?.steps ?? [];
                        const autoCount = steps.filter((s: any) => s.isAutomationCandidate).length;
                        const isGenerating = generating === `option-${opt}`;

                        return (
                          <TabsContent key={opt} value={opt} className="space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className={cn("text-sm font-semibold", optionMeta.color)}>{optionMeta.label}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{optionMeta.desc}</p>
                              </div>
                              <Button size="sm" variant={iter ? "outline" : "default"} onClick={() => generateOption(opt)} disabled={!!generating}>
                                <GitMerge className={cn("h-3.5 w-3.5 mr-1.5", isGenerating && "animate-spin")} />
                                {isGenerating ? "Generating…" : iter ? "Regenerate" : "Generate"}
                              </Button>
                            </div>

                            {!iter ? (
                              <div className="text-center py-8 border-2 border-dashed rounded-lg text-muted-foreground text-sm">
                                Click Generate to produce the {optionMeta.label} design
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                                  <span><span className="font-medium text-foreground">{steps.length}</span> steps</span>
                                  {autoCount > 0 && <span className="text-purple-600 font-medium flex items-center gap-1"><Zap className="h-3 w-3" /> {autoCount} automated</span>}
                                  <span className="text-muted-foreground">{new Date(iter.createdAt).toLocaleDateString("en-GB")}</span>
                                </div>
                                <div className="max-h-72 overflow-y-auto border rounded-lg divide-y">
                                  {steps.filter((s: any) => s.stepType !== "start" && s.stepType !== "end").map((s: any, si: number) => (
                                    <div key={si} className="flex items-start gap-2.5 p-2.5 text-xs hover:bg-muted/30 transition-colors">
                                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                                        {si + 1}
                                      </span>
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="font-medium">{s.stepName}</span>
                                          {s.isAutomationCandidate && <Zap className="h-3 w-3 text-purple-500 shrink-0" />}
                                          {s.systemTool && <span className="text-muted-foreground">· {s.systemTool}</span>}
                                        </div>
                                        {s.improvementNote && <p className="text-muted-foreground mt-0.5 leading-tight line-clamp-2">{s.improvementNote}</p>}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                                {iter.notes && <p className="text-xs text-muted-foreground">{iter.notes}</p>}
                              </div>
                            )}
                          </TabsContent>
                        );
                      })}
                    </Tabs>
                  </CardContent>
                </Card>
          </TabsContent>
        </Tabs>

        <div className="flex justify-end pt-4 border-t">
          <Button onClick={advancePhase} disabled={advancing || (currentPhase !== null && currentPhase > 4)}>
            {currentPhase !== null && currentPhase > 4 ? "Already Advanced" : advancing ? "Advancing..." : "Complete Design → Plan"}
            {!advancing && (currentPhase === null || currentPhase === 4) && <ChevronRight className="h-4 w-4 ml-2" />}
          </Button>
        </div>
      </div>
    </EngagementLayout>
  );
}
