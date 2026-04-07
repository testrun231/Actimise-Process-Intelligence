import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { PhaseGuide } from "@/components/PhaseGuide";
import { MarkdownContent } from "@/components/MarkdownContent";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  RefreshCw, BookOpen, Shield, Layers, ChevronDown,
  Target, Users, Calendar, Clock, ArrowUp, CheckCircle2,
  Play, FileText, Download, ChevronLeft, ChevronRight,
  Printer, TriangleAlert, User
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

function ProcedureSteps({ text }: { text: string }) {
  const lines = text.split(/\n/).map(s => s.trim()).filter(Boolean);
  return (
    <div className="space-y-2.5">
      {lines.map((line, i) => {
        const match = line.match(/^(\d+)\.\s*(.*)/);
        if (match) {
          return (
            <div key={i} className="flex gap-3">
              <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold">{match[1]}</div>
              <p className="text-sm leading-relaxed pt-0.5">{match[2]}</p>
            </div>
          );
        }
        return <p key={i} className="text-sm leading-relaxed">{line}</p>;
      })}
    </div>
  );
}

function SopReader({ sops }: { sops: any[] }) {
  const [idx, setIdx] = useState(0);
  const sop = sops[Math.min(idx, sops.length - 1)];
  const label = (i: number) => `SOP ${String(i + 1).padStart(2, "0")}`;

  return (
    <div className="space-y-0">
      {/* Print styles — only the reader content shows when printing */}
      <style>{`
        @media print {
          body > *:not(#sop-reader-print) { display: none !important; }
          #sop-reader-print { display: block !important; position: fixed; inset: 0; background: white; padding: 2cm; font-size: 11pt; }
          .sop-no-print { display: none !important; }
        }
      `}</style>

      {/* ── Pill navigator + Print button ── */}
      <div className="sop-no-print flex items-center gap-2 mb-0 overflow-x-auto pb-1 scrollbar-hide">
        <div className="flex gap-1.5 flex-1 min-w-0 flex-wrap">
          {sops.map((s, i) => (
            <button
              key={i}
              onClick={() => setIdx(i)}
              className={cn(
                "shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors whitespace-nowrap",
                i === idx
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-muted text-muted-foreground border-border hover:bg-muted/80"
              )}
            >
              {label(i)}
            </button>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0 gap-1.5"
          onClick={() => window.print()}
        >
          <Printer className="h-3.5 w-3.5" /> Print PDF
        </Button>
      </div>

      {/* ── SOP content panel ── */}
      <div id="sop-reader-print">
        <Card className="border rounded-xl shadow-sm overflow-hidden">
          {/* Header bar */}
          <div className="bg-slate-900 text-white px-6 py-4 flex items-start justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400 font-semibold uppercase tracking-widest mb-1">{label(idx)}</p>
              <h3 className="text-base font-bold leading-snug">{sop.stepName}</h3>
            </div>
            <div className="sop-no-print flex items-center gap-1 shrink-0 mt-1">
              <span className="text-xs text-slate-400">{idx + 1} of {sops.length}</span>
            </div>
          </div>

          <CardContent className="px-6 py-5 space-y-5">
            {/* Purpose */}
            {sop.purpose && (
              <div className="p-4 bg-primary/5 border border-primary/10 rounded-lg">
                <p className="text-[11px] font-bold uppercase tracking-widest text-primary mb-2">Purpose</p>
                <p className="text-sm leading-relaxed">{sop.purpose}</p>
              </div>
            )}

            {/* Two-column: Trigger + Scope */}
            {(sop.trigger || sop.scope) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {sop.trigger && (
                  <div className="p-3 rounded-lg border bg-muted/30">
                    <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">This step starts when</p>
                    <p className="text-sm leading-relaxed">{sop.trigger}</p>
                  </div>
                )}
                {sop.scope && (
                  <div className="p-3 rounded-lg border bg-muted/30">
                    <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">Scope</p>
                    <p className="text-sm leading-relaxed">{sop.scope}</p>
                  </div>
                )}
              </div>
            )}

            {/* Roles */}
            {sop.rolesAndResponsibilities && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <User className="h-3.5 w-3.5 text-muted-foreground" />
                  <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Roles & Responsibilities</p>
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-line pl-5">{sop.rolesAndResponsibilities}</p>
              </div>
            )}

            {/* Required inputs */}
            {sop.requiredInputs && (
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-2">Required Before Starting</p>
                <p className="text-sm leading-relaxed text-muted-foreground">{sop.requiredInputs}</p>
              </div>
            )}

            {/* Divider */}
            {sop.procedure && <div className="border-t" />}

            {/* Step-by-step procedure */}
            {sop.procedure && (
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-3">Step-by-Step Procedure</p>
                <ProcedureSteps text={sop.procedure} />
              </div>
            )}

            {/* Quality checks + Escalation side by side */}
            {(sop.qualityChecks || sop.escalationPath) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                {sop.qualityChecks && (
                  <div className="p-3.5 bg-green-50 border border-green-100 rounded-lg">
                    <div className="flex items-center gap-1.5 mb-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                      <p className="text-[11px] font-bold uppercase tracking-widest text-green-700">Quality Checks</p>
                    </div>
                    <p className="text-sm text-green-800 leading-relaxed">{sop.qualityChecks}</p>
                  </div>
                )}
                {sop.escalationPath && (
                  <div className="p-3.5 bg-amber-50 border border-amber-100 rounded-lg">
                    <div className="flex items-center gap-1.5 mb-2">
                      <TriangleAlert className="h-3.5 w-3.5 text-amber-600" />
                      <p className="text-[11px] font-bold uppercase tracking-widest text-amber-700">Escalation</p>
                    </div>
                    <p className="text-sm text-amber-800 leading-relaxed">{sop.escalationPath}</p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Prev / Next navigation ── */}
      <div className="sop-no-print flex items-center justify-between pt-3 px-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={idx === 0}
          onClick={() => setIdx(i => i - 1)}
          className="gap-1.5"
        >
          <ChevronLeft className="h-4 w-4" />
          {idx > 0 ? <span className="truncate max-w-[160px] hidden sm:block">{label(idx - 1)}</span> : "Previous"}
        </Button>
        <div className="flex gap-1.5">
          {sops.map((_, i) => (
            <button
              key={i}
              onClick={() => setIdx(i)}
              className={cn(
                "w-1.5 h-1.5 rounded-full transition-all",
                i === idx ? "bg-primary w-4" : "bg-muted-foreground/30 hover:bg-muted-foreground/60"
              )}
            />
          ))}
        </div>
        <Button
          variant="ghost"
          size="sm"
          disabled={idx === sops.length - 1}
          onClick={() => setIdx(i => i + 1)}
          className="gap-1.5"
        >
          {idx < sops.length - 1 ? <span className="truncate max-w-[160px] hidden sm:block">{label(idx + 1)}</span> : "Next"}
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function parseKpis(raw: string): string[] {
  // Split on pipe | or newline, trim, filter empty
  const parts = raw.split(/\||\n/).map(s => s.trim()).filter(Boolean);
  return parts;
}

function parseEscalationLevels(raw: string): { level: string; detail: string }[] {
  // Try to detect "Level N: ..." patterns
  const levelRegex = /Level\s+(\d+)[:\s]+([^]*?)(?=Level\s+\d+|$)/gi;
  const results: { level: string; detail: string }[] = [];
  let match;
  while ((match = levelRegex.exec(raw)) !== null) {
    results.push({ level: `Level ${match[1]}`, detail: match[2].trim() });
  }
  if (results.length > 0) return results;
  // Fallback: split on sentences starting with capital after full stop
  return raw.split(/\.\s+(?=[A-Z])/).filter(Boolean).map((s, i) => ({
    level: `Step ${i + 1}`,
    detail: s.trim(),
  }));
}

function parseCheckpointItems(raw: string): string[] {
  if (!raw) return [];
  // Split on numbered items like "1) " or "1. "
  const items = raw.split(/\d+[.)]\s+/).map(s => s.trim()).filter(Boolean);
  return items.length > 1 ? items : [raw];
}

function GovernanceSummary({ governance }: { governance: any }) {
  const freqColors: Record<string, string> = {
    Daily: "bg-blue-100 text-blue-700 border-blue-200",
    Weekly: "bg-violet-100 text-violet-700 border-violet-200",
    Monthly: "bg-amber-100 text-amber-700 border-amber-200",
    Quarterly: "bg-emerald-100 text-emerald-700 border-emerald-200",
  };

  const escalationLevelColors = [
    "border-l-blue-400 bg-blue-50",
    "border-l-amber-400 bg-amber-50",
    "border-l-orange-400 bg-orange-50",
    "border-l-red-400 bg-red-50",
  ];

  return (
    <div className="space-y-6">
      {governance.processOwner && (
        <div className="flex items-center gap-4 p-4 bg-slate-900 text-white rounded-xl">
          <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-0.5">Process Owner</p>
            <p className="font-semibold">{governance.processOwner}</p>
          </div>
        </div>
      )}

      {governance.reviewCadence && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Calendar className="h-4 w-4 text-slate-500" />
            <p className="text-sm font-semibold text-slate-700">Review Schedule</p>
          </div>
          <div className="space-y-2">
            {governance.reviewCadence.split(/\.\s+(?=[A-Z])/).map((line: string, i: number) => {
              const colonIdx = line.indexOf(":");
              const freq = colonIdx > -1 ? line.substring(0, colonIdx).trim() : "";
              const detail = colonIdx > -1 ? line.substring(colonIdx + 1).trim() : line;
              const colorClass = freqColors[freq] ?? "bg-slate-100 text-slate-700 border-slate-200";
              return (
                <div key={i} className="flex items-start gap-3 p-3.5 border rounded-lg bg-white shadow-sm">
                  {freq && (
                    <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full border flex-shrink-0 mt-0.5", colorClass)}>
                      {freq}
                    </span>
                  )}
                  <p className="text-sm text-slate-600 leading-relaxed">{detail}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {governance.kpis && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Target className="h-4 w-4 text-slate-500" />
            <p className="text-sm font-semibold text-slate-700">KPIs to Track</p>
          </div>
          <div className="space-y-2">
            {parseKpis(governance.kpis).map((kpi, i) => (
              <div key={i} className="flex items-start gap-3 p-3 bg-white border rounded-lg shadow-sm">
                <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <CheckCircle2 className="h-3 w-3 text-primary" />
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">{kpi}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {governance.escalationRoutes && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <ArrowUp className="h-4 w-4 text-slate-500" />
            <p className="text-sm font-semibold text-slate-700">If Something Goes Wrong</p>
          </div>
          <div className="space-y-2">
            {parseEscalationLevels(governance.escalationRoutes).map(({ level, detail }, i) => (
              <div key={i} className={cn("flex items-start gap-3 p-3.5 border-l-4 rounded-r-lg", escalationLevelColors[i] ?? "border-l-slate-400 bg-slate-50")}>
                <div className="flex-shrink-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{level}</span>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">{detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {(governance.day30Checkpoints || governance.day60Checkpoints || governance.day90Checkpoints) && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Clock className="h-4 w-4 text-slate-500" />
            <p className="text-sm font-semibold text-slate-700">Review Milestones</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { label: "30 Days", value: governance.day30Checkpoints, accent: "border-t-blue-400", badge: "bg-blue-100 text-blue-700" },
              { label: "60 Days", value: governance.day60Checkpoints, accent: "border-t-violet-400", badge: "bg-violet-100 text-violet-700" },
              { label: "90 Days", value: governance.day90Checkpoints, accent: "border-t-emerald-400", badge: "bg-emerald-100 text-emerald-700" },
            ].map(({ label, value, accent, badge }) => (
              <Card key={label} className={cn("border-t-4 shadow-sm", accent)}>
                <CardHeader className="pb-2 pt-3 px-4">
                  <span className={cn("text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full w-fit", badge)}>{label}</span>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  {value ? (
                    <ul className="space-y-2">
                      {parseCheckpointItems(value).map((item, j) => (
                        <li key={j} className="flex items-start gap-2 text-sm text-slate-600">
                          <span className="flex-shrink-0 w-4 h-4 rounded-full bg-slate-200 text-slate-600 text-xs flex items-center justify-center mt-0.5 font-semibold">{j + 1}</span>
                          <span className="leading-relaxed">{item}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground italic">Not yet defined</p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TrainingItem({ material }: { material: any }) {
  const [expanded, setExpanded] = useState(false);
  const typeLabel: Record<string, string> = {
    quick_reference: "Quick Reference",
    facilitator_guide: "Facilitator Guide",
    e_learning: "E-Learning",
    "e-learning": "E-Learning",
  };
  return (
    <div className="border rounded-lg overflow-hidden">
      <button
        className="w-full flex items-start justify-between gap-3 p-4 text-left hover:bg-slate-50 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
            <BookOpen className="h-4 w-4 text-primary" />
          </div>
          <div>
            <p className="font-medium text-sm">{material.title}</p>
            <div className="flex gap-1.5 mt-1 flex-wrap">
              <Badge variant="outline" className="text-xs">{material.role}</Badge>
              <Badge variant="outline" className="text-xs">{typeLabel[material.type] ?? material.type}</Badge>
            </div>
          </div>
        </div>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform flex-shrink-0 mt-1", expanded && "rotate-180")} />
      </button>
      {expanded && material.content && (
        <div className="px-4 pb-5 border-t bg-slate-50/50 pt-4">
          <MarkdownContent content={material.content} />
        </div>
      )}
    </div>
  );
}

export default function PortalEnablePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/enable/${engId}`, token);
      setData(d);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  const generateContent = async () => {
    setGenerating(true);
    try {
      await apiFetch(`/enable/${engId}/generate`, token, { method: "POST" });
      toast({ title: "Enablement pack created", description: "SOPs, governance framework and training materials are ready." });
      await load();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(false); }
  };

  const sops = data?.sops ?? [];
  const governance = data?.governance;
  const training = data?.trainingMaterials ?? [];
  const clientTraining = training.filter((m: any) => m.audience !== "consultant");
  const otherTraining = training.filter((m: any) => m.audience === "consultant" || clientTraining.length === 0);

  const hasContent = sops.length > 0 || governance || training.length > 0;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="enable">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="enable">
      <div className="space-y-5">
        <PhaseGuide phaseKey="enable" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 6: Enable</h1>
            <p className="text-muted-foreground mt-1">
              Your team enablement pack — procedures, governance framework and training materials to support the new ways of working.
            </p>
          </div>
          <Button onClick={generateContent} disabled={generating} className="shrink-0">
            <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
            {generating ? "Generating pack..." : hasContent ? "Regenerate" : "Generate Enablement Pack"}
          </Button>
        </div>

        {!hasContent ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p className="font-semibold text-lg mb-2">Enablement pack not yet created</p>
              <p className="text-sm mb-6 max-w-md mx-auto">
                Your consultant will generate your SOPs, training materials and governance framework after the Plan phase is complete.
              </p>
              <Button size="lg" onClick={generateContent} disabled={generating}>
                {generating ? "Creating enablement pack..." : "Create Enablement Pack"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            <AiDraftBanner clientFacing />

            {/* SOPs */}
            {sops.length > 0 && (
              <div>
                <div className="flex items-center gap-3 mb-1">
                  <div className="flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold shrink-0">1</div>
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-slate-500" />
                    <h2 className="text-base font-semibold">Standard Operating Procedures</h2>
                    <Badge variant="outline" className="text-xs">{sops.length} procedures</Badge>
                  </div>
                  <div className="flex-1 h-px bg-border ml-2" />
                </div>
                <p className="text-sm text-muted-foreground mb-4 pl-10">
                  Navigate between procedures using the pills below. Use the arrows to step through in order, or jump directly to any SOP. Print exports the currently open procedure.
                </p>
                <SopReader sops={sops} />
              </div>
            )}

            {/* Governance */}
            {governance && (
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold shrink-0">2</div>
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-slate-500" />
                    <h2 className="text-base font-semibold">Governance Framework</h2>
                  </div>
                  <div className="flex-1 h-px bg-border ml-2" />
                </div>
                <p className="text-sm text-muted-foreground mb-4">How the process will be owned, monitored and managed on an ongoing basis.</p>
                <GovernanceSummary governance={governance} />
              </div>
            )}

            {/* Training */}
            {training.length > 0 && (
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold shrink-0">{sops.length > 0 && governance ? 3 : sops.length > 0 || governance ? 2 : 1}</div>
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-slate-500" />
                    <h2 className="text-base font-semibold">Training Materials</h2>
                  </div>
                  <div className="flex-1 h-px bg-border ml-2" />
                </div>
                <p className="text-sm text-muted-foreground mb-4">Role-specific guides to help your team learn the new process.</p>
                <div className="space-y-2">
                  {(clientTraining.length > 0 ? clientTraining : training).map((t: any) => (
                    <TrainingItem key={t.id} material={t} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </PortalEngagementLayout>
  );
}
