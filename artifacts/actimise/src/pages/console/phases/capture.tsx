import { useState, useRef, useCallback, useEffect } from "react";
import { useGetCapture, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { MermaidChart } from "@/components/MermaidChart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Video, Mic, Square, ChevronRight,
  GitMerge, BookOpen, BarChart2, Cpu, AlertTriangle, CheckCircle2,
  Loader2, RefreshCw
} from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

// ── Video Recorder Hook ──────────────────────────────────────────────────────
function useVideoRecorder() {
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [duration, setDuration] = useState(0);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<any>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const start = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    streamRef.current = stream;
    const rec = new MediaRecorder(stream);
    mediaRef.current = rec;
    rec.start();
    setRecording(true);
    setDuration(0);
    timerRef.current = setInterval(() => setDuration(d => d + 1), 1000);

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SR) {
      const recognition = new SR();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-GB";
      recognitionRef.current = recognition;
      let final = "";
      recognition.onresult = (event: any) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) final += event.results[i][0].transcript + " ";
          else interim += event.results[i][0].transcript;
        }
        setTranscript(final + (interim ? `[${interim}]` : ""));
      };
      recognition.start();
    }
  }, []);

  const stop = useCallback(() => {
    mediaRef.current?.stop();
    recognitionRef.current?.stop();
    streamRef.current?.getTracks().forEach(t => t.stop());
    if (timerRef.current) clearInterval(timerRef.current);
    setRecording(false);
  }, []);

  const reset = useCallback(() => { stop(); setTranscript(""); setDuration(0); }, [stop]);
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  return { recording, transcript, setTranscript, duration, fmt, start, stop, reset };
}

// ── Step Card ────────────────────────────────────────────────────────────────
function StepCard({ step }: { step: any }) {
  return (
    <div className="flex gap-3 p-3 border rounded-lg hover:bg-muted/30">
      <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary text-xs flex items-center justify-center font-bold mt-0.5">
        {step.sortOrder + 1}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium">{step.stepName}</p>
          <div className="flex gap-1 flex-shrink-0">
            {step.isBottleneck && <span className="text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-700">Bottleneck</span>}
            {step.isRework && <span className="text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">Rework</span>}
            {step.isAutomationCandidate && <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">⚡ Automate</span>}
          </div>
        </div>
        {step.description && <p className="text-xs text-muted-foreground mt-0.5">{step.description}</p>}
        <div className="flex gap-3 text-xs text-muted-foreground mt-1 flex-wrap">
          {step.ownerRole && <span>👤 {step.ownerRole}</span>}
          {step.systemTool && <span>🖥 {step.systemTool}</span>}
          {step.handleTimeMinutes && <span>⏱ {step.handleTimeMinutes}m</span>}
        </div>
        {step.painPoints && (
          <div className="mt-1 text-xs bg-red-50 border border-red-100 rounded px-2 py-1 text-red-700">
            ⚠️ {step.painPoints}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────
export default function CapturePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetCapture(engId);
  const { data: engagement } = useGetEngagement(engId);
  const recorder = useVideoRecorder();

  const [tab, setTab] = useState("record");
  const [processing, setProcessing] = useState(false);
  const [generatingMap, setGeneratingMap] = useState(false);
  const [generatingResearch, setGeneratingResearch] = useState(false);
  const [generatingProcedures, setGeneratingProcedures] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [asIsMap, setAsIsMap] = useState<{ mermaidSyntax: string } | null>(null);
  const [marketResearch, setMarketResearch] = useState<any>(null);
  const [procedures, setProcedures] = useState<any[]>([]);

  const steps = (data as any)?.steps ?? [];
  const asiSteps = steps.filter((s: any) => s.layer === "asis");

  useEffect(() => {
    apiFetch<any>(`/capture/${engId}/asis-map`, token).then(m => { if (m) setAsIsMap(m); }).catch(() => {});
    apiFetch<any[]>(`/capture/${engId}/procedures`, token).then(p => setProcedures(p ?? [])).catch(() => {});
  }, [engId, token]);

  const processTranscript = async () => {
    if (!recorder.transcript.trim()) { toast({ title: "No transcript to process", variant: "destructive" }); return; }
    setProcessing(true);
    try {
      const result = await apiFetch<any>(`/capture/${engId}/process-from-transcript`, token, {
        method: "POST",
        body: JSON.stringify({ transcript: recorder.transcript }),
      });
      toast({ title: `Extracted ${result.steps?.length ?? 0} process steps`, description: result.processName ?? "" });
      await refetch();
      recorder.reset();
      setTab("steps");
    } catch (err: any) {
      toast({ title: "Processing failed", description: err.message, variant: "destructive" });
    } finally {
      setProcessing(false);
    }
  };

  const generateMap = async () => {
    setGeneratingMap(true);
    try {
      const map = await apiFetch<any>(`/capture/${engId}/asis-map/generate`, token, { method: "POST" });
      setAsIsMap(map);
      toast({ title: "AS-IS map generated" });
      setTab("map");
    } catch (err: any) {
      toast({ title: "Map generation failed", description: err.message, variant: "destructive" });
    } finally { setGeneratingMap(false); }
  };

  const generateResearch = async () => {
    setGeneratingResearch(true);
    try {
      const r = await apiFetch<any>(`/capture/${engId}/market-research/generate`, token, { method: "POST" });
      setMarketResearch(r);
      toast({ title: "Market research generated" });
      setTab("research");
    } catch (err: any) {
      toast({ title: "Research failed", description: err.message, variant: "destructive" });
    } finally { setGeneratingResearch(false); }
  };

  const generateProcedures = async () => {
    setGeneratingProcedures(true);
    try {
      const p = await apiFetch<any[]>(`/capture/${engId}/procedures/generate`, token, { method: "POST" });
      setProcedures(p ?? []);
      toast({ title: "Procedures generated" });
      setTab("procedures");
    } catch (err: any) {
      toast({ title: "Procedures failed", description: err.message, variant: "destructive" });
    } finally { setGeneratingProcedures(false); }
  };

  const startRecording = async () => {
    try { await recorder.start(); }
    catch (err: any) { toast({ title: "Mic access denied", description: err.message, variant: "destructive" }); }
  };

  const advancePhase = async () => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, { method: "POST" });
      setLocation(`/console/engagement/${engId}/analysis`);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setAdvancing(false); }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 2: Capture" phaseKey="capture">
      <div className="space-y-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  const eng = engagement as any;

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 2: Capture" phaseKey="capture">
      <div className="space-y-4">
        <Tabs value={tab} onValueChange={setTab}>
          <div className="overflow-x-auto">
            <TabsList>
              <TabsTrigger value="record" className="gap-1.5"><Video className="h-3.5 w-3.5" />Record</TabsTrigger>
              <TabsTrigger value="steps" className="gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5" />Steps
                {asiSteps.length > 0 && <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs">{asiSteps.length}</Badge>}
              </TabsTrigger>
              <TabsTrigger value="map" className="gap-1.5"><GitMerge className="h-3.5 w-3.5" />AS-IS Map</TabsTrigger>
              <TabsTrigger value="research" className="gap-1.5"><BarChart2 className="h-3.5 w-3.5" />Market Research</TabsTrigger>
              <TabsTrigger value="procedures" className="gap-1.5">
                <BookOpen className="h-3.5 w-3.5" />Procedures
                {procedures.length > 0 && <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs">{procedures.length}</Badge>}
              </TabsTrigger>
            </TabsList>
          </div>

          {/* ── RECORD ── */}
          <TabsContent value="record" className="mt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Video className="h-5 w-5 text-primary" />AI Process Recording</CardTitle>
                <CardDescription>Walk through the process out loud. The AI will transcribe and extract structured steps automatically.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-4 p-4 bg-muted/50 rounded-xl border">
                  {!recorder.recording ? (
                    <Button onClick={startRecording} className="gap-2 bg-red-500 hover:bg-red-600 text-white">
                      <Mic className="h-4 w-4" /> Start Recording
                    </Button>
                  ) : (
                    <Button onClick={recorder.stop} variant="destructive" className="gap-2 animate-pulse">
                      <Square className="h-4 w-4" /> Stop Recording
                    </Button>
                  )}
                  {recorder.recording && (
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                      <span className="text-sm font-mono text-red-600">{recorder.fmt(recorder.duration)}</span>
                    </div>
                  )}
                </div>

                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-800">
                  <p className="font-medium mb-1">💡 Tips for best results:</p>
                  <ol className="text-xs space-y-0.5 list-decimal list-inside">
                    <li>Describe each step clearly — what you do, who does it, what tools you use</li>
                    <li>Mention pain points and bottlenecks as you describe them</li>
                    <li>You can also type or paste a description directly below</li>
                  </ol>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-medium">
                      {recorder.recording ? "🔴 Live Transcript" : "Transcript"}
                    </label>
                    {!recorder.recording && recorder.transcript && (
                      <Button variant="ghost" size="sm" onClick={recorder.reset} className="text-xs h-7">
                        <RefreshCw className="h-3 w-3 mr-1" /> Clear
                      </Button>
                    )}
                  </div>
                  <Textarea
                    value={recorder.transcript}
                    onChange={e => recorder.setTranscript(e.target.value)}
                    placeholder="Transcript will appear here as you speak, or type a process description manually..."
                    rows={10}
                    className={cn("font-mono text-xs", recorder.recording && "border-red-300 bg-red-50/30")}
                  />
                  {recorder.transcript && <p className="text-xs text-muted-foreground mt-1">{recorder.transcript.split(" ").length} words</p>}
                </div>

                {recorder.transcript && !recorder.recording && (
                  <Button onClick={processTranscript} disabled={processing} className="w-full gap-2" size="lg">
                    {processing ? <><Loader2 className="h-4 w-4 animate-spin" />Extracting steps with AI...</> : <><Cpu className="h-4 w-4" />Extract Process Steps with AI</>}
                  </Button>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── STEPS ── */}
          <TabsContent value="steps" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">{asiSteps.length} AS-IS process steps</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={generateMap} disabled={generatingMap || asiSteps.length === 0}>
                  {generatingMap ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <GitMerge className="h-3.5 w-3.5 mr-1.5" />}
                  {generatingMap ? "Generating..." : "Generate Map"}
                </Button>
                <Button size="sm" variant="outline" onClick={generateProcedures} disabled={generatingProcedures || asiSteps.length === 0}>
                  {generatingProcedures ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <BookOpen className="h-3.5 w-3.5 mr-1.5" />}
                  {generatingProcedures ? "Generating..." : "Generate Procedures"}
                </Button>
              </div>
            </div>

            {asiSteps.length === 0 ? (
              <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
                <Video className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No steps captured yet</p>
                <p className="text-sm">Use the Record tab to walk through the process</p>
                <Button variant="outline" className="mt-3" onClick={() => setTab("record")}>Start Recording</Button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { label: "Total Steps", value: asiSteps.length, icon: CheckCircle2, color: "text-primary" },
                    { label: "Bottlenecks", value: asiSteps.filter((s: any) => s.isBottleneck).length, icon: AlertTriangle, color: "text-red-500" },
                    { label: "Rework Loops", value: asiSteps.filter((s: any) => s.isRework).length, icon: RefreshCw, color: "text-amber-500" },
                    { label: "Auto Candidates", value: asiSteps.filter((s: any) => s.isAutomationCandidate).length, icon: Cpu, color: "text-blue-500" },
                  ].map(stat => (
                    <Card key={stat.label}>
                      <CardContent className="pt-3 pb-3 text-center">
                        <stat.icon className={cn("h-4 w-4 mx-auto mb-1", stat.color)} />
                        <p className="text-lg font-bold">{stat.value}</p>
                        <p className="text-xs text-muted-foreground">{stat.label}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <div className="space-y-2">{asiSteps.map((step: any) => <StepCard key={step.id} step={step} />)}</div>
              </div>
            )}
          </TabsContent>

          {/* ── MAP ── */}
          <TabsContent value="map" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <div><h3 className="font-medium">AS-IS Process Map</h3><p className="text-sm text-muted-foreground">Auto-generated from captured steps</p></div>
              <Button size="sm" onClick={generateMap} disabled={generatingMap || asiSteps.length === 0}>
                {generatingMap ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <GitMerge className="h-4 w-4 mr-2" />}
                {generatingMap ? "Generating..." : asIsMap ? "Regenerate" : "Generate Map"}
              </Button>
            </div>

            {!asIsMap ? (
              <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
                <GitMerge className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No map generated yet</p>
                <p className="text-sm">Capture process steps first, then generate the AS-IS map</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner message="AI-generated process map — review for accuracy before sharing." />
                <Card><CardContent className="pt-4 overflow-auto"><MermaidChart syntax={asIsMap.mermaidSyntax} /></CardContent></Card>
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground">View Mermaid syntax</summary>
                  <pre className="mt-2 p-3 bg-muted rounded text-xs overflow-auto whitespace-pre-wrap">{asIsMap.mermaidSyntax}</pre>
                </details>
              </div>
            )}
          </TabsContent>

          {/* ── RESEARCH ── */}
          <TabsContent value="research" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <div><h3 className="font-medium">Market Research & Intelligence</h3><p className="text-sm text-muted-foreground">Benchmarks and best practices for this process</p></div>
              <Button size="sm" onClick={generateResearch} disabled={generatingResearch}>
                {generatingResearch ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <BarChart2 className="h-4 w-4 mr-2" />}
                {generatingResearch ? "Generating..." : marketResearch ? "Refresh" : "Generate Research"}
              </Button>
            </div>

            {!marketResearch ? (
              <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
                <BarChart2 className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No research generated yet</p>
                <Button variant="outline" className="mt-3" onClick={generateResearch} disabled={generatingResearch}>Generate Now</Button>
              </div>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner message="AI-generated research — validate against primary sources." />
                <div className="grid gap-4">
                  {[
                    { key: "sectorBenchmarks", label: "Sector Benchmarks", icon: "📊" },
                    { key: "bestPractices", label: "Best Practices", icon: "✅" },
                    { key: "improvementOpportunities", label: "Improvement Opportunities", icon: "🎯" },
                    { key: "technologyLandscape", label: "Technology Landscape", icon: "💻" },
                    { key: "competitorApproaches", label: "How Leaders Do It", icon: "🏆" },
                    { key: "regulatoryContext", label: "Regulatory Context", icon: "⚖️" },
                    { key: "estimatedImprovementPotential", label: "Improvement Potential", icon: "📈" },
                  ].filter(({ key }) => marketResearch[key]).map(({ key, label, icon }) => (
                    <Card key={key}>
                      <CardHeader className="pb-2"><CardTitle className="text-sm">{icon} {label}</CardTitle></CardHeader>
                      <CardContent><p className="text-sm text-muted-foreground whitespace-pre-line">{marketResearch[key]}</p></CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          {/* ── PROCEDURES ── */}
          <TabsContent value="procedures" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <div><h3 className="font-medium">Work Procedures</h3><p className="text-sm text-muted-foreground">AI-generated from captured steps</p></div>
              <Button size="sm" onClick={generateProcedures} disabled={generatingProcedures || asiSteps.length === 0}>
                {generatingProcedures ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <BookOpen className="h-4 w-4 mr-2" />}
                {generatingProcedures ? "Generating..." : procedures.length ? "Regenerate" : "Generate"}
              </Button>
            </div>

            {procedures.length === 0 ? (
              <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
                <BookOpen className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No procedures generated yet</p>
                <p className="text-sm">Capture process steps first</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner message="AI Draft Procedures — Review and validate before use as official documentation." />
                {procedures.map((proc: any, i: number) => (
                  <Card key={proc.id ?? i}>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">{proc.processStep}</CardTitle>
                      <div className="flex gap-2 flex-wrap">
                        {proc.role && <Badge variant="outline" className="text-xs">{proc.role}</Badge>}
                        {proc.tools && <Badge variant="outline" className="text-xs bg-blue-50">🖥 {proc.tools}</Badge>}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {(proc.inputs || proc.outputs) && (
                        <div className="grid grid-cols-2 gap-3">
                          {proc.inputs && <div className="text-xs bg-amber-50 border border-amber-200 rounded p-2"><p className="font-medium text-amber-800 mb-1">Inputs</p><p className="text-amber-700">{proc.inputs}</p></div>}
                          {proc.outputs && <div className="text-xs bg-green-50 border border-green-200 rounded p-2"><p className="font-medium text-green-800 mb-1">Outputs</p><p className="text-green-700">{proc.outputs}</p></div>}
                        </div>
                      )}
                      <p className="text-sm whitespace-pre-line">{proc.procedure}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

        <div className="flex justify-end pt-4 border-t">
          <Button onClick={advancePhase} disabled={advancing || eng?.currentPhase > 2}>
            {eng?.currentPhase > 2 ? "Already Advanced" : advancing ? "Advancing..." : <>Complete Capture → Diagnose <ChevronRight className="h-4 w-4 ml-2" /></>}
          </Button>
        </div>
      </div>
    </EngagementLayout>
  );
}
