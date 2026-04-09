import { useState, useEffect } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  FlaskConical, Play, CheckCircle2, XCircle, Loader2, RefreshCw,
  ChevronDown, ChevronUp, Target, BarChart3, Clock, AlertTriangle,
  Plus, Trash2, Brain, Sparkles
} from "lucide-react";
import { cn } from "@/lib/utils";

interface TestCase {
  id: number; category: string; name: string; description?: string;
  inputText: string; expectedOutput: Record<string, any>; active: boolean;
}

interface EvalRun {
  id: number; label?: string; runAt: string; totalCases?: number;
  passed?: number; failed?: number; overallScore?: number; modelUsed?: string;
}

interface EvalResult {
  id: number; runId: number; testCaseId?: number; category?: string;
  testCaseName?: string; actualOutput?: Record<string, any>; score?: number;
  passed?: boolean; failureReason?: string; modelUsed?: string;
}

const CATEGORY_COLOURS: Record<string, string> = {
  step_extraction: "bg-blue-100 text-blue-800 dark:text-blue-300",
  actor_detection: "bg-purple-100 text-purple-800",
  system_detection: "bg-teal-100 text-teal-800",
  exception_recall: "bg-orange-100 text-orange-800",
  confidence_honesty: "bg-slate-100 dark:bg-muted/50 text-slate-800 dark:text-slate-200",
};

const scoreColour = (s: number) =>
  s >= 80 ? "text-green-600" : s >= 60 ? "text-amber-600" : "text-red-600";

export default function EvalPage() {
  const { token } = useAuth();
  const { toast } = useToast();
  const [cases, setCases] = useState<TestCase[]>([]);
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);
  const [running, setRunning] = useState(false);
  const [expandedRun, setExpandedRun] = useState<number | null>(null);
  const [runResults, setRunResults] = useState<Record<number, EvalResult[]>>({});
  const [loadingResults, setLoadingResults] = useState<Record<number, boolean>>({});
  const [latestRun, setLatestRun] = useState<{ run: EvalRun; results: EvalResult[] } | null>(null);

  const load = async () => {
    try {
      const [casesRes, runsRes] = await Promise.all([
        apiFetch<{ cases: TestCase[] }>("/eval/test-cases", token),
        apiFetch<{ runs: EvalRun[] }>("/eval/runs", token),
      ]);
      setCases(casesRes.cases);
      setRuns(runsRes.runs);
    } catch (err: any) {
      toast({ title: "Failed to load eval data", description: err.message, variant: "destructive" });
    } finally { setLoadingCases(false); }
  };

  useEffect(() => { load(); }, []);

  const handleRun = async () => {
    setRunning(true);
    setLatestRun(null);
    try {
      const res = await apiFetch<{ run: EvalRun; results: EvalResult[] }>("/eval/run", token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: `Run ${new Date().toLocaleString("en-GB")}` }),
      });
      setLatestRun(res);
      setRuns(prev => [res.run, ...prev]);
      toast({
        title: `Eval complete — ${res.run.overallScore}% overall`,
        description: `${res.run.passed}/${res.run.totalCases} test cases passed`,
      });
    } catch (err: any) {
      toast({ title: "Eval run failed", description: err.message, variant: "destructive" });
    } finally { setRunning(false); }
  };

  const toggleRun = async (runId: number) => {
    if (expandedRun === runId) { setExpandedRun(null); return; }
    setExpandedRun(runId);
    if (runResults[runId]) return;
    setLoadingResults(prev => ({ ...prev, [runId]: true }));
    try {
      const res = await apiFetch<{ results: EvalResult[] }>(`/eval/runs/${runId}/results`, token);
      setRunResults(prev => ({ ...prev, [runId]: res.results }));
    } catch { } finally { setLoadingResults(prev => ({ ...prev, [runId]: false })); }
  };

  const deleteCase = async (id: number) => {
    await apiFetch(`/eval/test-cases/${id}`, token, { method: "DELETE" });
    setCases(prev => prev.filter(c => c.id !== id));
  };

  const categories = [...new Set(cases.map(c => c.category))].sort();

  return (
    <ConsoleLayout>
      <div className="max-w-5xl mx-auto space-y-6 py-6 px-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <FlaskConical className="h-6 w-6 text-violet-600" />
              AI Evaluation Framework
            </h1>
            <p className="text-muted-foreground mt-1">
              Test AI extraction accuracy against known process descriptions. Run the suite to benchmark model performance across step extraction, actor detection, system detection, and exception recall.
            </p>
          </div>
          <Button onClick={handleRun} disabled={running || loadingCases} className="gap-2 shrink-0">
            {running ? <><Loader2 className="h-4 w-4 animate-spin" />Running...</> : <><Play className="h-4 w-4" />Run All Tests</>}
          </Button>
        </div>

        {/* Latest run inline results */}
        {latestRun && (
          <Card className="border-violet-200 bg-violet-50/40">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-violet-600" />Latest Run Results
                </CardTitle>
                <div className="flex items-center gap-3">
                  <span className={cn("text-2xl font-bold", scoreColour(latestRun.run.overallScore ?? 0))}>
                    {latestRun.run.overallScore}%
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {latestRun.run.passed}/{latestRun.run.totalCases} passed
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {latestRun.results.map(r => (
                <div key={r.id} className="bg-white dark:bg-card rounded-lg border p-3 flex items-start gap-3">
                  {r.passed
                    ? <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0 mt-0.5" />
                    : <XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                  }
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium">{r.testCaseName}</span>
                      <span className={cn("text-xs px-1.5 py-0.5 rounded-full font-medium", CATEGORY_COLOURS[r.category ?? ""] ?? "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300")}>
                        {r.category?.replace("_", " ")}
                      </span>
                      <span className={cn("text-sm font-bold ml-auto", scoreColour(r.score ?? 0))}>{r.score}%</span>
                    </div>
                    {r.failureReason && (
                      <p className="text-xs text-red-600 mt-1">{r.failureReason}</p>
                    )}
                    {r.actualOutput && Object.keys(r.actualOutput).length > 0 && (
                      <div className="text-xs text-muted-foreground mt-1 font-mono bg-slate-50 dark:bg-muted/30 rounded px-2 py-1 truncate">
                        {JSON.stringify(r.actualOutput).slice(0, 200)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Test Cases */}
          <div className="lg:col-span-2 space-y-4">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide flex items-center gap-2">
              <Target className="h-4 w-4 text-muted-foreground" />
              Test Cases ({cases.length})
            </h2>
            {loadingCases ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-lg" />)
            ) : (
              categories.map(cat => (
                <div key={cat}>
                  <p className={cn("text-xs font-semibold px-2 py-1 rounded-md inline-block mb-2", CATEGORY_COLOURS[cat] ?? "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300")}>
                    {cat.replace(/_/g, " ").toUpperCase()}
                  </p>
                  <div className="space-y-2">
                    {cases.filter(c => c.category === cat).map(tc => (
                      <Card key={tc.id} className="border">
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium">{tc.name}</p>
                              {tc.description && <p className="text-xs text-muted-foreground mt-0.5">{tc.description}</p>}
                              <p className="text-xs text-slate-500 mt-2 leading-relaxed line-clamp-2 italic">
                                "{tc.inputText.slice(0, 160)}{tc.inputText.length > 160 ? "…" : ""}"
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1">
                                {Object.entries(tc.expectedOutput).map(([k, v]) => (
                                  <span key={k} className="text-xs bg-slate-100 dark:bg-muted/50 text-slate-600 px-1.5 py-0.5 rounded font-mono">
                                    {k}: {Array.isArray(v) ? `[${v.length}]` : String(v)}
                                  </span>
                                ))}
                              </div>
                            </div>
                            <Button
                              size="icon" variant="ghost"
                              className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                              onClick={() => deleteCase(tc.id)}
                              title="Remove test case"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Previous Runs */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide flex items-center gap-2">
              <Clock className="h-4 w-4 text-muted-foreground" />
              Run History
            </h2>
            {runs.length === 0 && !loadingCases && (
              <p className="text-sm text-muted-foreground">No runs yet. Click Run All Tests to start.</p>
            )}
            {runs.map(run => (
              <Card key={run.id} className={cn("cursor-pointer border transition-shadow hover:shadow-sm", expandedRun === run.id && "border-violet-300")}>
                <CardContent className="p-3">
                  <div className="flex items-center justify-between gap-2" onClick={() => toggleRun(run.id)}>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{run.label ?? "Unnamed Run"}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(run.runAt).toLocaleString("en-GB")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={cn("text-sm font-bold", scoreColour(run.overallScore ?? 0))}>
                        {run.overallScore ?? "—"}%
                      </span>
                      <Badge variant="outline" className="text-xs">
                        {run.passed}/{run.totalCases}
                      </Badge>
                      {expandedRun === run.id ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
                    </div>
                  </div>

                  {expandedRun === run.id && (
                    <div className="mt-3 space-y-1.5 border-t pt-3">
                      {loadingResults[run.id] ? (
                        Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-6" />)
                      ) : (
                        (runResults[run.id] ?? []).map(r => (
                          <div key={r.id} className="flex items-center gap-2 text-xs">
                            {r.passed
                              ? <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />
                              : <XCircle className="h-3.5 w-3.5 text-red-500 shrink-0" />
                            }
                            <span className="flex-1 truncate text-muted-foreground">{r.testCaseName}</span>
                            <span className={cn("font-medium", scoreColour(r.score ?? 0))}>{r.score}%</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        {/* Accuracy breakdown by category */}
        {latestRun && latestRun.results.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-muted-foreground" />Accuracy by Category
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {[...new Set(latestRun.results.map(r => r.category ?? ""))].filter(Boolean).map(cat => {
                  const catResults = latestRun.results.filter(r => r.category === cat);
                  const avg = Math.round(catResults.reduce((s, r) => s + (r.score ?? 0), 0) / catResults.length);
                  return (
                    <div key={cat}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className={cn("px-1.5 py-0.5 rounded font-medium", CATEGORY_COLOURS[cat] ?? "bg-slate-100 dark:bg-muted/50")}>
                          {cat.replace(/_/g, " ")}
                        </span>
                        <span className={cn("font-bold", scoreColour(avg))}>{avg}%</span>
                      </div>
                      <div className="h-2 bg-slate-100 dark:bg-muted/50 rounded-full overflow-hidden">
                        <div
                          className={cn("h-full rounded-full transition-all", avg >= 80 ? "bg-green-50 dark:bg-green-500/100" : avg >= 60 ? "bg-amber-50 dark:bg-amber-500/100" : "bg-red-50 dark:bg-red-500/100")}
                          style={{ width: `${avg}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        <Card className="border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-muted/30">
          <CardContent className="p-4 flex items-start gap-3">
            <Brain className="h-5 w-5 text-slate-500 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-slate-700 dark:text-slate-300">How scoring works</p>
              <p>Each test case has an expected output. The AI is given the same input and its output is compared field-by-field. Numeric fields allow ±1 tolerance. Arrays are matched by keyword overlap. A score ≥70% counts as a pass.</p>
              <p>Categories: <span className="font-medium">Step Extraction</span> — step names and types; <span className="font-medium">Actor Detection</span> — distinct roles; <span className="font-medium">System Detection</span> — tools mentioned; <span className="font-medium">Exception Recall</span> — edge cases; <span className="font-medium">Confidence Honesty</span> — uncertainty handling.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </ConsoleLayout>
  );
}
