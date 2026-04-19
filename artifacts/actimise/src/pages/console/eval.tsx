import { useState, useEffect } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  FlaskConical, Play, CheckCircle2, XCircle, Loader2, Clock,
  Target, BarChart3, ChevronDown, ChevronUp, Trash2, Brain, TrendingUp
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, CartesianGrid,
} from "recharts";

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

const CAT_META: Record<string, { label: string; color: string; bg: string }> = {
  step_extraction:   { label: "Step Extraction",   color: "text-blue-700 dark:text-blue-300",   bg: "bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/20" },
  actor_detection:   { label: "Actor Detection",   color: "text-violet-700 dark:text-violet-300", bg: "bg-violet-50 dark:bg-violet-500/10 border-violet-200 dark:border-violet-500/20" },
  system_detection:  { label: "System Detection",  color: "text-teal-700 dark:text-teal-300",   bg: "bg-teal-50 dark:bg-teal-500/10 border-teal-200 dark:border-teal-500/20" },
  exception_recall:  { label: "Exception Recall",  color: "text-amber-700 dark:text-amber-300",  bg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20" },
  confidence_honesty:{ label: "Confidence Honesty",color: "text-slate-700 dark:text-slate-300",  bg: "bg-slate-50 dark:bg-muted/50 border-slate-200 dark:border-muted" },
};

function scoreColor(s: number) {
  return s >= 80 ? "text-green-600 dark:text-green-400" : s >= 60 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400";
}

function ScoreRing({ score }: { score: number }) {
  const color = score >= 80 ? "#22c55e" : score >= 60 ? "#f59e0b" : "#ef4444";
  const r = 20; const circ = 2 * Math.PI * r;
  return (
    <svg width="56" height="56" viewBox="0 0 56 56">
      <circle cx="28" cy="28" r={r} fill="none" stroke="currentColor" strokeWidth="4" className="text-muted/20" />
      <circle cx="28" cy="28" r={r} fill="none" stroke={color} strokeWidth="4"
        strokeDasharray={circ} strokeDashoffset={circ * (1 - score / 100)}
        strokeLinecap="round" transform="rotate(-90 28 28)" />
      <text x="28" y="33" textAnchor="middle" fontSize="12" fontWeight="bold" fill={color}>{score}%</text>
    </svg>
  );
}

function FieldComparison({ expected, actual }: { expected: Record<string, any>; actual: Record<string, any> }) {
  return (
    <div className="mt-3 rounded-lg border overflow-hidden text-xs">
      <div className="grid grid-cols-[120px_1fr_1fr_60px] bg-muted/50 px-3 py-1.5 font-semibold text-muted-foreground uppercase tracking-wide gap-2">
        <span>Field</span>
        <span>Expected</span>
        <span>AI output</span>
        <span className="text-right">Match</span>
      </div>
      {Object.entries(expected).map(([key, exp]) => {
        const got = actual?.[key];
        let match = false;
        if (typeof exp === "number") match = Math.abs((got ?? 0) - exp) <= 1;
        else if (typeof exp === "boolean") match = got === exp;
        else if (Array.isArray(exp)) {
          const gotArr: string[] = Array.isArray(got) ? got.map((s: string) => s.toLowerCase()) : [];
          const expArr = exp.map((s: string) => s.toLowerCase());
          match = expArr.filter(e => gotArr.some(a => a.includes(e.split(" ")[0]))).length / expArr.length >= 0.7;
        } else if (typeof exp === "string") match = got === exp;

        const fmtVal = (v: any) => {
          if (v === undefined || v === null) return <span className="text-muted-foreground/50 italic">—</span>;
          if (Array.isArray(v)) return <span>{v.join(", ") || <span className="italic text-muted-foreground/50">empty</span>}</span>;
          return String(v);
        };

        return (
          <div key={key} className={cn("grid grid-cols-[120px_1fr_1fr_60px] px-3 py-2 gap-2 border-t items-start", match ? "bg-green-500/5" : "bg-red-500/5")}>
            <span className="font-mono text-muted-foreground">{key}</span>
            <span className="text-foreground/80 font-medium">{fmtVal(exp)}</span>
            <span className={match ? "text-foreground/80" : "text-red-600 dark:text-red-400 font-medium"}>{fmtVal(got)}</span>
            <div className="text-right">
              {match
                ? <CheckCircle2 className="h-3.5 w-3.5 text-green-500 ml-auto" />
                : <XCircle className="h-3.5 w-3.5 text-red-500 ml-auto" />
              }
            </div>
          </div>
        );
      })}
    </div>
  );
}

function HowToCard() {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-violet-200 dark:border-violet-500/30 bg-violet-50/60 dark:bg-violet-500/5">
      <button
        className="w-full flex items-center justify-between px-4 py-3 text-left"
        onClick={() => setOpen(v => !v)}
      >
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-violet-600 shrink-0" />
          <span className="text-sm font-semibold text-violet-800 dark:text-violet-300">How to use the AI Evaluation Suite</span>
        </div>
        {open ? <ChevronUp className="h-4 w-4 text-violet-500" /> : <ChevronDown className="h-4 w-4 text-violet-500" />}
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3 text-sm text-violet-900 dark:text-violet-200">
          <p>The evaluation suite benchmarks the AI's process-analysis classification against ground-truth test cases. It gives you confidence that the model is correctly identifying steps, actors, systems, and exceptions from real process descriptions.</p>
          <ol className="list-decimal list-inside space-y-1.5 text-sm">
            <li><span className="font-medium">Add test cases</span> — scroll to the Test Library and add real process descriptions with known expected outputs (steps, actors, systems, exceptions, confidence).</li>
            <li><span className="font-medium">Run the evaluation</span> — click "Run All Tests". The AI processes each case and compares its output against the expected ground truth, scoring each field individually.</li>
            <li><span className="font-medium">Review results</span> — check the overall score and category breakdown. A score ≥80% across all categories indicates the model is working well. Investigate failures in the Field-by-Field tab.</li>
            <li><span className="font-medium">Iterate</span> — if a category scores below 60%, add more test cases for that category and check for prompt/model issues. Re-run after any model or prompt changes.</li>
            <li><span className="font-medium">Maintain history</span> — past runs are saved in the History table. Track score trends over time using the trend chart.</li>
          </ol>
          <p className="text-xs text-violet-700 dark:text-violet-400">
            <span className="font-semibold">Scoring:</span> Each field is compared individually. Array fields (steps, actors, etc.) use an overlap ratio. Overall score = mean across all field comparisons in the run. ≥80% = pass.
          </p>
        </div>
      )}
    </div>
  );
}

export default function EvalPage() {
  const { token } = useAuth();
  const { toast } = useToast();
  const [cases, setCases] = useState<TestCase[]>([]);
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [latestRun, setLatestRun] = useState<{ run: EvalRun; results: EvalResult[] } | null>(null);
  const [expandedRun, setExpandedRun] = useState<number | null>(null);
  const [runResults, setRunResults] = useState<Record<number, EvalResult[]>>({});
  const [expandedResult, setExpandedResult] = useState<number | null>(null);
  const [expandedCase, setExpandedCase] = useState<number | null>(null);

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
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const handleRun = async () => {
    setRunning(true);
    setLatestRun(null);
    try {
      const res = await apiFetch<{ run: EvalRun; results: EvalResult[] }>("/eval/run", token, {
        method: "POST",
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

  const toggleHistoryRun = async (runId: number) => {
    if (expandedRun === runId) { setExpandedRun(null); return; }
    setExpandedRun(runId);
    if (runResults[runId]) return;
    try {
      const res = await apiFetch<{ results: EvalResult[] }>(`/eval/runs/${runId}/results`, token);
      setRunResults(prev => ({ ...prev, [runId]: res.results }));
    } catch {}
  };

  const deleteCase = async (id: number) => {
    await apiFetch(`/eval/test-cases/${id}`, token, { method: "DELETE" });
    setCases(prev => prev.filter(c => c.id !== id));
  };

  const categories = [...new Set(cases.map(c => c.category))].sort();

  const categoryScores = latestRun ? (() => {
    const map: Record<string, number[]> = {};
    for (const r of latestRun.results) {
      if (!r.category) continue;
      if (!map[r.category]) map[r.category] = [];
      map[r.category].push(r.score ?? 0);
    }
    return Object.entries(map).map(([cat, scores]) => ({
      cat,
      avg: Math.round(scores.reduce((s, x) => s + x, 0) / scores.length),
      passed: scores.filter((s, i) => (latestRun.results.filter(r => r.category === cat)[i]?.passed)).length,
      total: scores.length,
    }));
  })() : [];

  return (
    <ConsoleLayout>
      <div className="max-w-6xl mx-auto space-y-6 py-6 px-4">

        {/* ── Header ── */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-violet-600/15 flex items-center justify-center">
                <FlaskConical className="h-4.5 w-4.5 text-violet-600" />
              </div>
              AI Evaluation Suite
            </h1>
            <p className="text-sm text-muted-foreground mt-1.5 max-w-xl">
              Benchmark the AI's accuracy against known process descriptions. Each test case has a ground-truth expected output — the model is scored field by field.
            </p>
          </div>
          <Button
            onClick={handleRun}
            disabled={running || loading}
            size="lg"
            className="gap-2 bg-violet-600 hover:bg-violet-700 text-white shadow-sm"
          >
            {running
              ? <><Loader2 className="h-4 w-4 animate-spin" />Running evaluation…</>
              : <><Play className="h-4 w-4" />Run All Tests</>
            }
          </Button>
        </div>

        {/* ── How to use card ── */}
        <HowToCard />

        {/* ── Running indicator ── */}
        {running && (
          <div className="rounded-xl border border-violet-200 dark:border-violet-500/30 bg-violet-50 dark:bg-violet-500/10 p-4 flex items-center gap-3">
            <Loader2 className="h-5 w-5 text-violet-600 animate-spin shrink-0" />
            <div>
              <p className="font-semibold text-violet-700 dark:text-violet-300 text-sm">Evaluation in progress</p>
              <p className="text-violet-600/70 dark:text-violet-400/70 text-xs mt-0.5">
                Sending {cases.length} test cases to the AI and comparing results field by field…
              </p>
            </div>
          </div>
        )}

        {/* ── Latest run results ── */}
        {latestRun && (
          <div className="space-y-4">
            {/* Overall score bar */}
            <div className="rounded-xl border-2 border-violet-200 dark:border-violet-500/30 bg-card overflow-hidden">
              <div className="flex items-center gap-6 p-5 border-b border-violet-200/60 dark:border-violet-500/20">
                <ScoreRing score={latestRun.run.overallScore ?? 0} />
                <div className="flex-1">
                  <p className="font-bold text-lg text-foreground">Latest Results</p>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {latestRun.run.passed}/{latestRun.run.totalCases} tests passed &middot; {latestRun.run.label}
                  </p>
                </div>
                <div className="flex gap-4 text-center">
                  <div>
                    <p className="text-2xl font-black text-green-600 dark:text-green-400">{latestRun.run.passed}</p>
                    <p className="text-xs text-muted-foreground">Passed</p>
                  </div>
                  <div>
                    <p className="text-2xl font-black text-red-600 dark:text-red-400">{latestRun.run.failed}</p>
                    <p className="text-xs text-muted-foreground">Failed</p>
                  </div>
                </div>
              </div>

              {/* Category scores */}
              {categoryScores.length > 0 && (
                <div className="grid grid-cols-2 md:grid-cols-5 divide-x divide-y md:divide-y-0 border-b border-violet-200/60 dark:border-violet-500/20">
                  {categoryScores.map(({ cat, avg }) => {
                    const meta = CAT_META[cat];
                    return (
                      <div key={cat} className="p-3 text-center">
                        <p className={cn("text-xl font-black", scoreColor(avg))}>{avg}%</p>
                        <p className="text-[10px] font-medium text-muted-foreground mt-0.5 leading-tight">{meta?.label ?? cat}</p>
                        <div className="h-1.5 bg-muted/50 rounded-full mt-2 overflow-hidden">
                          <div className={cn("h-full rounded-full", avg >= 80 ? "bg-green-500" : avg >= 60 ? "bg-amber-500" : "bg-red-500")}
                            style={{ width: `${avg}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Individual results */}
              <div className="divide-y">
                {latestRun.results.map(r => {
                  const meta = CAT_META[r.category ?? ""];
                  const isExpanded = expandedResult === r.id;
                  return (
                    <div key={r.id}>
                      <button
                        onClick={() => setExpandedResult(isExpanded ? null : r.id)}
                        className="w-full flex items-center gap-3 px-5 py-3 hover:bg-muted/30 transition-colors text-left"
                      >
                        {r.passed
                          ? <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                          : <XCircle className="h-4 w-4 text-red-500 shrink-0" />
                        }
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">{r.testCaseName}</span>
                            {meta && (
                              <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-medium border", meta.bg, meta.color)}>
                                {meta.label}
                              </span>
                            )}
                          </div>
                          {r.failureReason && !isExpanded && (
                            <p className="text-xs text-red-600 dark:text-red-400 mt-0.5 truncate">{r.failureReason}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={cn("text-sm font-bold tabular-nums", scoreColor(r.score ?? 0))}>{r.score}%</span>
                          {isExpanded ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-5 pb-4 space-y-3 border-t bg-muted/10">
                          {r.failureReason && (
                            <div className="mt-3 text-xs text-red-700 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                              <span className="font-semibold">Failure reason: </span>{r.failureReason}
                            </div>
                          )}
                          {r.actualOutput && Object.keys(r.actualOutput).length > 0 && (
                            <FieldComparison
                              expected={cases.find(c => c.id === r.testCaseId)?.expectedOutput ?? {}}
                              actual={r.actualOutput}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ── Test Cases ── */}
          <div className="lg:col-span-2 space-y-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-2">
              <Target className="h-4 w-4" />
              Test Cases ({cases.length})
            </h2>

            {loading ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)
            ) : (
              categories.map(cat => {
                const meta = CAT_META[cat];
                return (
                  <div key={cat} className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className={cn("text-[11px] font-bold px-2.5 py-1 rounded-full border uppercase tracking-wide", meta?.bg ?? "bg-muted", meta?.color ?? "")}>
                        {meta?.label ?? cat}
                      </span>
                      <span className="text-xs text-muted-foreground">{cases.filter(c => c.category === cat).length} cases</span>
                    </div>
                    {cases.filter(c => c.category === cat).map(tc => {
                      const isOpen = expandedCase === tc.id;
                      return (
                        <Card key={tc.id} className="border rounded-xl overflow-hidden">
                          <button
                            className="w-full text-left"
                            onClick={() => setExpandedCase(isOpen ? null : tc.id)}
                          >
                            <CardContent className="p-4">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-semibold text-foreground">{tc.name}</p>
                                  {tc.description && (
                                    <p className="text-xs text-muted-foreground mt-0.5">{tc.description}</p>
                                  )}
                                  <p className="text-xs text-muted-foreground/60 mt-2 italic leading-relaxed line-clamp-2">
                                    "{tc.inputText.slice(0, 180)}{tc.inputText.length > 180 ? "…" : ""}"
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <Button
                                    size="icon" variant="ghost"
                                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                    onClick={e => { e.stopPropagation(); deleteCase(tc.id); }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                  {isOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                                </div>
                              </div>
                            </CardContent>
                          </button>
                          {isOpen && (
                            <div className="border-t bg-muted/30 px-4 py-3 space-y-2">
                              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Expected output</p>
                              <div className="grid grid-cols-2 gap-2">
                                {Object.entries(tc.expectedOutput).map(([k, v]) => (
                                  <div key={k} className="bg-card border rounded-lg px-3 py-2">
                                    <p className="text-[10px] font-mono text-muted-foreground">{k}</p>
                                    <p className="text-xs font-semibold text-foreground mt-0.5">
                                      {Array.isArray(v) ? v.join(", ") : String(v)}
                                    </p>
                                  </div>
                                ))}
                              </div>
                              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground pt-1">Full input text</p>
                              <p className="text-xs text-muted-foreground leading-relaxed italic">{tc.inputText}</p>
                            </div>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>

          {/* ── Run History ── */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-2">
              <Clock className="h-4 w-4" />
              Run History
            </h2>

            {/* Trend chart — only show when there are 2+ runs */}
            {runs.length >= 2 && (() => {
              const chartData = [...runs].reverse().map((r, i) => ({
                label: r.label ? r.label.replace(/^Run\s+/, "").slice(0, 12) : `#${i + 1}`,
                score: r.overallScore ?? 0,
                passed: r.passed ?? 0,
                total: r.totalCases ?? 0,
              }));
              const scores = chartData.map(d => d.score);
              const minScore = Math.min(...scores);
              const maxScore = Math.max(...scores);
              const trend = scores[scores.length - 1] - scores[0];
              return (
                <Card className="border rounded-xl overflow-hidden">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Score trend</span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                        <span>Low: <strong className={cn(minScore < 60 ? "text-red-500" : "text-foreground")}>{minScore}%</strong></span>
                        <span>High: <strong className={cn(maxScore >= 80 ? "text-green-500" : "text-foreground")}>{maxScore}%</strong></span>
                        <span className={cn("font-bold", trend >= 0 ? "text-green-500" : "text-red-500")}>
                          {trend >= 0 ? "+" : ""}{trend}% overall
                        </span>
                      </div>
                    </div>
                    <ResponsiveContainer width="100%" height={110}>
                      <LineChart data={chartData} margin={{ top: 4, right: 4, bottom: 4, left: -20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.5} />
                        <XAxis dataKey="label" tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                        <ReferenceLine y={70} stroke="#f59e0b" strokeDasharray="4 2" strokeWidth={1} label={{ value: "Pass", fontSize: 9, fill: "#f59e0b", position: "insideTopRight" }} />
                        <Tooltip
                          contentStyle={{ fontSize: 11, borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--background))", color: "hsl(var(--foreground))" }}
                          formatter={(value: number, name: string) => [`${value}%`, "Overall score"]}
                          labelStyle={{ fontWeight: 600 }}
                        />
                        <Line
                          type="monotone" dataKey="score" stroke="#7c3aed" strokeWidth={2}
                          dot={(props: any) => {
                            const { cx, cy, payload } = props;
                            const color = payload.score >= 80 ? "#22c55e" : payload.score >= 60 ? "#f59e0b" : "#ef4444";
                            return <circle key={`dot-${cx}-${cy}`} cx={cx} cy={cy} r={4} fill={color} stroke="#fff" strokeWidth={1.5} />;
                          }}
                          activeDot={{ r: 5, strokeWidth: 2 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              );
            })()}

            {runs.length === 0 && !loading && (
              <div className="text-center py-8 text-muted-foreground">
                <FlaskConical className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">No runs yet.</p>
                <p className="text-xs mt-1">Click Run All Tests to benchmark the AI.</p>
              </div>
            )}
            {runs.map(run => {
              const isOpen = expandedRun === run.id;
              const results = runResults[run.id] ?? [];
              return (
                <Card key={run.id} className={cn("border rounded-xl overflow-hidden cursor-pointer hover:shadow-sm transition-all", isOpen && "ring-1 ring-violet-300 dark:ring-violet-500/50")}>
                  <button className="w-full text-left" onClick={() => toggleHistoryRun(run.id)}>
                    <CardContent className="p-3">
                      <div className="flex items-center gap-3">
                        <div className="shrink-0 w-10 h-10 rounded-full flex items-center justify-center" style={{
                          background: (run.overallScore ?? 0) >= 80 ? "rgba(34,197,94,0.1)" : (run.overallScore ?? 0) >= 60 ? "rgba(245,158,11,0.1)" : "rgba(239,68,68,0.1)"
                        }}>
                          <span className={cn("text-sm font-black tabular-nums", scoreColor(run.overallScore ?? 0))}>
                            {run.overallScore ?? "—"}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">{run.label ?? "Unnamed Run"}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {new Date(run.runAt).toLocaleString("en-GB")} &middot; {run.passed}/{run.totalCases} passed
                          </p>
                        </div>
                        {isOpen ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                      </div>
                    </CardContent>
                  </button>
                  {isOpen && (
                    <div className="border-t px-3 py-2 space-y-1 bg-muted/20">
                      {results.length === 0 && <p className="text-xs text-muted-foreground italic py-2">Loading results…</p>}
                      {results.map(r => (
                        <div key={r.id} className="flex items-center gap-2 py-1">
                          {r.passed
                            ? <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />
                            : <XCircle className="h-3.5 w-3.5 text-red-500 shrink-0" />
                          }
                          <span className="flex-1 text-xs text-foreground/80 truncate">{r.testCaseName}</span>
                          <span className={cn("text-xs font-bold tabular-nums shrink-0", scoreColor(r.score ?? 0))}>{r.score}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>

        {/* ── How it works ── */}
        <Card className="border bg-muted/20 rounded-xl">
          <CardContent className="p-5 flex items-start gap-4">
            <div className="h-9 w-9 rounded-lg bg-slate-500/10 flex items-center justify-center shrink-0">
              <Brain className="h-4 w-4 text-slate-500" />
            </div>
            <div className="space-y-2 text-sm">
              <p className="font-semibold text-foreground">How scoring works</p>
              <div className="text-muted-foreground space-y-1 text-xs leading-relaxed">
                <p>Each test case has a ground-truth expected output. The AI is given the same input and its response is compared field by field:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li><strong>Numbers</strong> — exact match with ±1 tolerance (e.g. step count)</li>
                  <li><strong>Booleans</strong> — exact match (e.g. hasDecision, hasRework)</li>
                  <li><strong>Arrays</strong> — keyword overlap ≥ 70% counts as a pass (e.g. actor names, system names)</li>
                  <li><strong>Strings</strong> — exact value match (e.g. confidence level)</li>
                </ul>
                <p className="pt-1">A test case scores ≥ 70% overall to count as a <strong>pass</strong>. Overall suite score is the average across all cases.</p>
              </div>
              <div className="flex gap-4 pt-1">
                {[
                  { label: "Step Extraction", desc: "step names, types, count" },
                  { label: "Actor Detection", desc: "roles and actors" },
                  { label: "System Detection", desc: "tools and platforms" },
                  { label: "Exception Recall", desc: "edge cases and rework" },
                  { label: "Confidence Honesty", desc: "uncertainty flagging" },
                ].map(({ label, desc }) => (
                  <div key={label} className="text-xs">
                    <p className="font-semibold text-foreground">{label}</p>
                    <p className="text-muted-foreground">{desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

      </div>
    </ConsoleLayout>
  );
}
