import { useState, useEffect, useRef } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { PhaseGuide } from "@/components/PhaseGuide";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { ProcessMapDiagram } from "@/components/ProcessMapDiagram";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  RefreshCw, Lightbulb, Cpu, CheckCircle2, GitMerge, History,
  Wand2, ChevronRight, RotateCcw, ArrowRight, Zap, TrendingUp,
  Clock, AlertCircle, Target, FileText
} from "lucide-react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const PRIORITY_COLORS: Record<string, string> = {
  high: "bg-red-100 text-red-800 border-red-200",
  medium: "bg-amber-100 text-amber-800 border-amber-200",
  low: "bg-green-100 text-green-800 border-green-200",
};

const EFFORT_COLORS: Record<string, string> = {
  low: "bg-green-50 text-green-700",
  medium: "bg-amber-50 text-amber-700",
  high: "bg-red-50 text-red-700",
};

const IMPACT_COLORS: Record<string, string> = {
  high: "bg-blue-100 text-blue-800",
  medium: "bg-blue-50 text-blue-700",
  low: "bg-slate-50 text-slate-600",
};

const CATEGORY_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  automation:     { label: "Automation",    color: "bg-purple-100 text-purple-800", icon: <Zap className="h-3 w-3" /> },
  elimination:    { label: "Elimination",   color: "bg-red-100 text-red-700",       icon: <AlertCircle className="h-3 w-3" /> },
  consolidation:  { label: "Consolidation", color: "bg-orange-100 text-orange-800", icon: <GitMerge className="h-3 w-3" /> },
  resequence:     { label: "Resequence",    color: "bg-cyan-100 text-cyan-800",     icon: <ArrowRight className="h-3 w-3" /> },
  digitise:       { label: "Digitise",      color: "bg-blue-100 text-blue-800",     icon: <Cpu className="h-3 w-3" /> },
  governance:     { label: "Governance",    color: "bg-slate-100 text-slate-700",   icon: <Target className="h-3 w-3" /> },
  standardise:    { label: "Standardise",   color: "bg-teal-100 text-teal-800",     icon: <CheckCircle2 className="h-3 w-3" /> },
};

export default function PortalDesignPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const iterInputRef = useRef<HTMLTextAreaElement>(null);

  const [data, setData] = useState<any>(null);
  const [tobeSteps, setTobeSteps] = useState<any[]>([]);
  const [iterations, setIterations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generatingMap, setGeneratingMap] = useState(false);
  const [iterating, setIterating] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [instruction, setInstruction] = useState("");

  const load = async () => {
    try {
      const [d, mapData] = await Promise.all([
        apiFetch<any>(`/design/${engId}`, token),
        apiFetch<any>(`/design/${engId}/tobe-map`, token).catch(() => ({ steps: [], iterations: [] })),
      ]);
      setData(d);
      setTobeSteps(mapData?.steps ?? []);
      setIterations(mapData?.iterations ?? []);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  const generateDesign = async () => {
    setGenerating(true);
    try {
      await apiFetch(`/design/${engId}/recommendations/generate`, token, { method: "POST" });
      toast({ title: "Improvements designed", description: "AI has created your process improvement recommendations." });
      await load();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(false); }
  };

  const generateTobeMap = async () => {
    setGeneratingMap(true);
    try {
      const result = await apiFetch<any>(`/design/${engId}/tobe-map/generate`, token, { method: "POST" });
      setTobeSteps(result?.steps ?? []);
      setIterations(result?.iterations ?? []);
      toast({ title: "TO-BE map generated", description: "Future state process map is ready." });
    } catch (err: any) {
      toast({ title: "Map generation failed", description: err.message, variant: "destructive" });
    } finally { setGeneratingMap(false); }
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
      toast({ title: "Map refined", description: "TO-BE map updated based on your instruction." });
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
      toast({ title: "Version restored", description: `Restored: ${label}` });
    } catch (err: any) {
      toast({ title: "Restore failed", description: err.message, variant: "destructive" });
    }
  };

  const recommendations = data?.recommendations ?? [];
  const techRecommendations = data?.techRecommendations ?? [];

  // Stats derived from recommendations
  const highPriority = recommendations.filter((r: any) => r.priority === "high").length;
  const automationRecs = recommendations.filter((r: any) => r.category === "automation").length;
  const eliminations = recommendations.filter((r: any) => r.category === "elimination").length;

  // TOBE stats
  const tobeAutoCount = tobeSteps.filter((s: any) => s.isAutomationCandidate).length;
  const tobeLanes = [...new Set(tobeSteps.map((s: any) => s.swimlane || s.ownerRole || "General"))].length;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="design">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="design">
      <div className="space-y-5">
        <PhaseGuide phaseKey="design" />
        <div>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold">Phase 4: Design</h1>
              <p className="text-muted-foreground mt-1">
                AI designs your optimised future state — specific process improvements, automation opportunities, and a visual TO-BE map you can iterate with AI.
              </p>
            </div>
            <Link href={`/portal/engagement/${engId}/report`}>
              <Button variant="outline" size="sm" className="shrink-0 gap-1.5 mt-1">
                <FileText className="h-4 w-4" /> View Full Report
              </Button>
            </Link>
          </div>
        </div>

        <Tabs defaultValue="recommendations">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="recommendations" className="gap-1.5">
              <Lightbulb className="h-3.5 w-3.5" /> Improvements
              {recommendations.length > 0 && <span className="ml-1 text-xs bg-primary/10 text-primary rounded-full px-1.5">{recommendations.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="tobe-map" className="gap-1.5">
              <GitMerge className="h-3.5 w-3.5" /> TO-BE Map
              {tobeSteps.length > 0 && <span className="ml-1 text-xs bg-primary/10 text-primary rounded-full px-1.5">{tobeSteps.length}</span>}
            </TabsTrigger>
          </TabsList>

          {/* ── RECOMMENDATIONS ─────────────────────────────────────────────── */}
          <TabsContent value="recommendations" className="mt-4 space-y-4">
            <div className="flex justify-end">
              <Button onClick={generateDesign} disabled={generating}>
                <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
                {generating ? "Designing..." : recommendations.length > 0 ? "Regenerate" : "Design Improvements"}
              </Button>
            </div>

            {recommendations.length === 0 ? (
              <Card>
                <CardContent className="py-16 text-center text-muted-foreground">
                  <Lightbulb className="h-12 w-12 mx-auto mb-4 opacity-30" />
                  <p className="font-semibold text-lg mb-2">Future state not yet designed</p>
                  <p className="text-sm mb-6 max-w-md mx-auto">
                    Complete the Diagnose phase to identify root causes, then generate specific process improvement recommendations here.
                  </p>
                  <Button size="lg" onClick={generateDesign} disabled={generating}>
                    {generating ? "Designing your future state..." : "Design Future State"}
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner clientFacing />

                {/* Summary stats */}
                <div className="grid grid-cols-3 gap-3">
                  <Card className="p-4 text-center">
                    <p className="text-2xl font-bold text-red-600">{highPriority}</p>
                    <p className="text-xs text-muted-foreground mt-1">High Priority</p>
                  </Card>
                  <Card className="p-4 text-center">
                    <p className="text-2xl font-bold text-purple-600">{automationRecs}</p>
                    <p className="text-xs text-muted-foreground mt-1">Automation Recs</p>
                  </Card>
                  <Card className="p-4 text-center">
                    <p className="text-2xl font-bold text-orange-600">{eliminations}</p>
                    <p className="text-xs text-muted-foreground mt-1">Steps to Eliminate</p>
                  </Card>
                </div>

                {/* Grouped by priority */}
                {["high", "medium", "low"].map(priority => {
                  const group = recommendations.filter((r: any) => r.priority === priority);
                  if (group.length === 0) return null;
                  return (
                    <div key={priority}>
                      <div className="flex items-center gap-2 mb-3">
                        <span className={cn("text-xs font-semibold px-2.5 py-0.5 rounded-full capitalize border", PRIORITY_COLORS[priority])}>{priority} priority</span>
                        <span className="text-xs text-muted-foreground">{group.length} recommendation{group.length > 1 ? "s" : ""}</span>
                      </div>
                      <div className="space-y-3">
                        {group.map((rec: any, idx: number) => {
                          const cat = CATEGORY_CONFIG[rec.category] ?? null;
                          return (
                            <Card key={rec.id} className="border-l-4" style={{ borderLeftColor: priority === "high" ? "#dc2626" : priority === "medium" ? "#d97706" : "#16a34a" }}>
                              <CardContent className="p-4">
                                <div className="flex items-start gap-3">
                                  <span className="shrink-0 w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center mt-0.5">
                                    {idx + 1}
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <p className="font-semibold">{rec.title}</p>
                                    {rec.description && <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{rec.description}</p>}

                                    <div className="flex gap-2 mt-3 flex-wrap items-center">
                                      {cat && (
                                        <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", cat.color)}>
                                          {cat.icon} {cat.label}
                                        </span>
                                      )}
                                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", EFFORT_COLORS[rec.effort] ?? "bg-gray-100 text-gray-700")}>
                                        <Clock className="h-3 w-3" /> {rec.effort ?? "?"} effort
                                      </span>
                                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1", IMPACT_COLORS[rec.impact] ?? "bg-gray-100 text-gray-700")}>
                                        <TrendingUp className="h-3 w-3" /> {rec.impact ?? "?"} impact
                                      </span>
                                    </div>

                                    {rec.expectedBenefit && (
                                      <div className="mt-3 flex items-start gap-1.5 text-sm text-green-700 font-medium bg-green-50 rounded-md px-3 py-2">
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
                              </CardContent>
                            </Card>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {techRecommendations.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base"><Cpu className="h-4 w-4 text-blue-500" /> Technology Recommendations</CardTitle>
                      <CardDescription>Tools matched to your process and sector</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {techRecommendations.map((tech: any) => (
                        <div key={tech.id} className="p-3 border rounded-lg">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-medium">{tech.toolName}</p>
                              {tech.purpose && <p className="text-sm text-muted-foreground mt-0.5">{tech.purpose}</p>}
                              {tech.rationale && <p className="text-sm mt-1">{tech.rationale}</p>}
                            </div>
                            {tech.category && <Badge variant="outline" className="shrink-0 capitalize text-xs">{tech.category}</Badge>}
                          </div>
                          {tech.estimatedCost && <p className="text-xs text-muted-foreground mt-2">Est. cost: {tech.estimatedCost}</p>}
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </TabsContent>

          {/* ── TO-BE MAP ───────────────────────────────────────────────────── */}
          <TabsContent value="tobe-map" className="mt-4 space-y-4">
            {tobeSteps.length === 0 ? (
              <Card>
                <CardContent className="py-16 text-center text-muted-foreground">
                  <GitMerge className="h-12 w-12 mx-auto mb-4 opacity-20" />
                  <p className="font-semibold text-lg mb-2">TO-BE map not yet generated</p>
                  <p className="text-sm mb-6 max-w-md mx-auto">
                    AI will design an optimised future-state from your AS-IS steps, diagnosis, and sector best practices — removing waste and surfacing automation.
                  </p>
                  <Button size="lg" onClick={generateTobeMap} disabled={generatingMap}>
                    <GitMerge className="h-4 w-4 mr-2" />
                    {generatingMap ? "Generating TO-BE map…" : "Generate Future State Map"}
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Top bar */}
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-4 text-sm text-muted-foreground flex-wrap">
                    <span className="font-medium text-foreground">{tobeSteps.length} steps</span>
                    <span>{tobeLanes} swim lane{tobeLanes !== 1 ? "s" : ""}</span>
                    {tobeAutoCount > 0 && <span className="text-purple-600 font-medium flex items-center gap-1"><Zap className="h-3.5 w-3.5" /> {tobeAutoCount} automated</span>}
                    {iterations.length > 0 && <span className="text-muted-foreground">{iterations.length} version{iterations.length !== 1 ? "s" : ""} saved</span>}
                  </div>
                  <div className="flex gap-2">
                    {iterations.length > 0 && (
                      <Button variant="outline" size="sm" onClick={() => setShowHistory(!showHistory)}>
                        <History className="h-4 w-4 mr-1.5" />
                        History
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={generateTobeMap} disabled={generatingMap}>
                      <RefreshCw className={cn("h-4 w-4 mr-1.5", generatingMap && "animate-spin")} />
                      Regenerate
                    </Button>
                  </div>
                </div>

                <AiDraftBanner clientFacing />

                <div className="flex gap-4">
                  {/* Main map */}
                  <div className="flex-1 min-w-0 space-y-4">
                    <ProcessMapDiagram steps={tobeSteps} title="TO-BE Process Map" layer="tobe" />

                    {/* AI Iteration panel */}
                    <Card className="border-dashed border-2 border-primary/30">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-sm flex items-center gap-2">
                          <Wand2 className="h-4 w-4 text-primary" /> Refine with AI
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Tell AI how to improve this map — e.g. "Remove the approval gate", "Add a QA check after step 4", "Automate the data entry step"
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

                        {/* Quick-fire suggestions */}
                        <div className="flex gap-2 flex-wrap pt-1">
                          {[
                            "Remove all bottlenecks",
                            "Add automated notifications",
                            "Eliminate rework loops",
                            "Add parallel processing",
                          ].map(suggestion => (
                            <button
                              key={suggestion}
                              onClick={() => setInstruction(suggestion)}
                              className="text-xs px-2.5 py-1 rounded-full border border-primary/20 text-primary/80 hover:bg-primary/5 transition-colors"
                            >
                              {suggestion}
                            </button>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  {/* Version History sidebar */}
                  {showHistory && iterations.length > 0 && (
                    <div className="w-72 shrink-0">
                      <Card className="h-fit sticky top-4">
                        <CardHeader className="pb-3">
                          <CardTitle className="text-sm flex items-center gap-2">
                            <History className="h-4 w-4" /> Version History
                          </CardTitle>
                          <CardDescription className="text-xs">{iterations.length} saved versions</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-2 max-h-[60vh] overflow-y-auto">
                          {[...iterations].reverse().map((iter: any) => {
                            const stats = iter.statsSummary as any;
                            return (
                              <div key={iter.id} className="p-3 border rounded-lg text-xs space-y-1.5">
                                <div className="flex items-start justify-between gap-1">
                                  <div>
                                    <p className="font-semibold text-sm leading-tight">{iter.label ?? `v${iter.versionNumber}`}</p>
                                    {iter.notes && <p className="text-muted-foreground mt-0.5 leading-snug">{iter.notes}</p>}
                                  </div>
                                </div>
                                {stats && (
                                  <div className="flex gap-3 text-muted-foreground">
                                    <span>{stats.stepsTotal} steps</span>
                                    {stats.autoCount > 0 && <span className="text-purple-600">⚡ {stats.autoCount}</span>}
                                  </div>
                                )}
                                {iter.prompt && (
                                  <p className="italic text-muted-foreground truncate" title={iter.prompt}>"{iter.prompt}"</p>
                                )}
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="w-full h-7 text-xs"
                                  onClick={() => restoreIteration(iter.id, iter.label ?? `v${iter.versionNumber}`)}
                                >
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
          </TabsContent>
        </Tabs>
      </div>
    </PortalEngagementLayout>
  );
}
