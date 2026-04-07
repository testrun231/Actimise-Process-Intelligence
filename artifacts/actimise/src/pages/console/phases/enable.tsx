import { useState } from "react";
import { SmartNextStep } from "@/components/SmartNextStep";
import { useGetEnable, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Play, ChevronRight, FileText, Shield, GraduationCap,
  ChevronDown, Download, Users, Clock, Calendar, Target,
  AlertTriangle, CheckCircle2, ArrowUp
} from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

function ProcedureSteps({ text }: { text: string }) {
  const lines = text.split(/\n/).map(s => s.trim()).filter(Boolean);
  return (
    <div className="space-y-2">
      {lines.map((line, i) => {
        const match = line.match(/^(\d+)\.\s*(.*)/);
        if (match) {
          return (
            <div key={i} className="flex gap-3">
              <div className="flex-shrink-0 w-6 h-6 rounded-full bg-slate-700 text-white flex items-center justify-center text-xs font-bold">{match[1]}</div>
              <p className="text-sm leading-relaxed pt-0.5">{match[2]}</p>
            </div>
          );
        }
        return <p key={i} className="text-sm leading-relaxed">{line}</p>;
      })}
    </div>
  );
}

function SopDocument({ sop }: { sop: any }) {
  const [expanded, setExpanded] = useState(false);
  const sections = [
    { label: "Purpose", icon: <Target className="h-3.5 w-3.5" />, value: sop.purpose },
    { label: "Scope", icon: <FileText className="h-3.5 w-3.5" />, value: sop.scope },
    { label: "Roles & Responsibilities", icon: <Users className="h-3.5 w-3.5" />, value: sop.rolesAndResponsibilities },
    { label: "Trigger", icon: <Play className="h-3.5 w-3.5" />, value: sop.trigger },
    { label: "Required Inputs", icon: <CheckCircle2 className="h-3.5 w-3.5" />, value: sop.requiredInputs },
  ].filter(s => s.value);

  const fullSections = [
    { label: "Procedure", isProcedure: true, value: sop.procedure },
    { label: "Decision Rules", value: sop.decisionRules },
    { label: "Quality Checks", value: sop.qualityChecks },
    { label: "Approval Rules", value: sop.approvalRules },
    { label: "Exception Handling", icon: <AlertTriangle className="h-3.5 w-3.5" />, value: sop.exceptionHandling },
    { label: "Escalation Path", icon: <ArrowUp className="h-3.5 w-3.5" />, value: sop.escalationPath },
  ].filter(s => s.value);

  return (
    <Card className="border-l-4 border-l-slate-700">
      <CardHeader
        className="cursor-pointer pb-3"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
              <FileText className="h-4 w-4 text-slate-600" />
            </div>
            <div>
              <CardTitle className="text-sm font-semibold">{sop.stepName}</CardTitle>
              {sop.isDraft && <Badge variant="outline" className="text-xs bg-amber-50 text-amber-700 border-amber-200 mt-0.5">Draft</Badge>}
            </div>
          </div>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", expanded && "rotate-180")} />
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="pt-0 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {sections.map(s => (
              <div key={s.label} className="bg-slate-50 rounded-lg p-3">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <span className="text-slate-500">{s.icon}</span>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{s.label}</p>
                </div>
                <p className="text-sm whitespace-pre-line">{s.value}</p>
              </div>
            ))}
          </div>

          {fullSections.map(s => (
            <div key={s.label} className="border-t pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">{s.label}</p>
              {s.isProcedure && s.value ? (
                <ProcedureSteps text={s.value} />
              ) : (
                <p className="text-sm whitespace-pre-line leading-relaxed">{s.value}</p>
              )}
            </div>
          ))}
        </CardContent>
      )}
    </Card>
  );
}

function KpiItem({ text }: { text: string }) {
  const kpis = text.split(/\||\n/).map(s => s.trim()).filter(Boolean);
  if (kpis.length <= 1) {
    return <p className="text-sm whitespace-pre-line">{text}</p>;
  }
  return (
    <div className="grid grid-cols-1 gap-2">
      {kpis.map((kpi, i) => {
        const [name, target] = kpi.split(":").map(s => s.trim());
        return (
          <div key={i} className="flex items-center justify-between p-2 bg-slate-50 rounded-lg border">
            <span className="text-sm font-medium">{name}</span>
            {target && <Badge variant="outline" className="text-xs">{target}</Badge>}
          </div>
        );
      })}
    </div>
  );
}

function GovernanceView({ governance }: { governance: any }) {
  return (
    <div className="space-y-5">
      {governance.processOwner && (
        <div className="flex items-start gap-4 p-4 bg-slate-900 text-white rounded-xl">
          <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Process Owner</p>
            <p className="font-semibold text-lg">{governance.processOwner}</p>
          </div>
        </div>
      )}

      {governance.reviewCadence && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Calendar className="h-4 w-4 text-slate-500" />
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Review Cadence</p>
          </div>
          {(() => {
            const lines = governance.reviewCadence.split(/\.\s+(?=[A-Z])/).map((s: string) => s.trim()).filter(Boolean);
            const cadenceItems = lines.map((line: string) => {
              const colonIdx = line.indexOf(":");
              if (colonIdx === -1) return { freq: "", detail: line };
              return { freq: line.substring(0, colonIdx).trim(), detail: line.substring(colonIdx + 1).trim() };
            });
            const freqColors: Record<string, string> = {
              Daily: "bg-blue-100 text-blue-800",
              Weekly: "bg-purple-100 text-purple-800",
              Monthly: "bg-amber-100 text-amber-800",
              Quarterly: "bg-green-100 text-green-800",
            };
            return (
              <div className="space-y-2">
                {cadenceItems.map((item: any, i: number) => (
                  <div key={i} className="flex items-start gap-3 p-3 border rounded-lg">
                    {item.freq && (
                      <Badge className={cn("flex-shrink-0 text-xs", freqColors[item.freq] ?? "bg-slate-100 text-slate-700")}>
                        {item.freq}
                      </Badge>
                    )}
                    <p className="text-sm text-muted-foreground">{item.detail}</p>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {governance.kpis && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Target className="h-4 w-4 text-slate-500" />
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">KPIs to Monitor</p>
          </div>
          <KpiItem text={governance.kpis} />
        </div>
      )}

      {governance.escalationRoutes && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <ArrowUp className="h-4 w-4 text-slate-500" />
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Escalation Routes</p>
          </div>
          {(() => {
            const levels = governance.escalationRoutes.split(/Level \d+:/).filter(Boolean);
            if (levels.length > 1) {
              return (
                <div className="space-y-2">
                  {levels.map((level: string, i: number) => (
                    <div key={i} className="flex items-start gap-3 p-3 border rounded-lg">
                      <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0 text-xs font-bold text-slate-600">L{i + 1}</div>
                      <p className="text-sm text-muted-foreground">{level.trim()}</p>
                    </div>
                  ))}
                </div>
              );
            }
            return <p className="text-sm whitespace-pre-line">{governance.escalationRoutes}</p>;
          })()}
        </div>
      )}

      {governance.governanceStructure && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Users className="h-4 w-4 text-slate-500" />
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Governance Structure</p>
          </div>
          <p className="text-sm whitespace-pre-line text-muted-foreground">{governance.governanceStructure}</p>
        </div>
      )}

      {(governance.day30Checkpoints || governance.day60Checkpoints || governance.day90Checkpoints) && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Clock className="h-4 w-4 text-slate-500" />
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Review Milestones</p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "30 Days", value: governance.day30Checkpoints, color: "border-t-blue-400" },
              { label: "60 Days", value: governance.day60Checkpoints, color: "border-t-purple-400" },
              { label: "90 Days", value: governance.day90Checkpoints, color: "border-t-green-400" },
            ].map(({ label, value, color }) => (
              <Card key={label} className={cn("border-t-4", color)}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs uppercase tracking-wider text-muted-foreground">{label}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground whitespace-pre-line">{value ?? "Not defined"}</CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TrainingCard({ material }: { material: any }) {
  const [expanded, setExpanded] = useState(false);
  const typeLabel: Record<string, string> = {
    quick_reference: "Quick Reference",
    facilitator_guide: "Facilitator Guide",
    e_learning: "E-Learning",
    "e-learning": "E-Learning",
  };
  const audienceColor = material.audience === "consultant" ? "bg-purple-100 text-purple-800 border-purple-200" : "bg-blue-100 text-blue-800 border-blue-200";

  return (
    <Card>
      <CardHeader className="cursor-pointer pb-3" onClick={() => setExpanded(!expanded)}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1">
            <p className="font-medium text-sm">{material.title}</p>
            <div className="flex gap-1.5 mt-1.5 flex-wrap">
              <Badge variant="outline" className="text-xs">{material.role}</Badge>
              <Badge variant="outline" className="text-xs">{typeLabel[material.type] ?? material.type}</Badge>
              {material.audience && (
                <Badge variant="outline" className={cn("text-xs border", audienceColor)}>
                  {material.audience === "consultant" ? "Consultant Guide" : "Client Facing"}
                </Badge>
              )}
              {material.isDraft && <Badge variant="outline" className="text-xs bg-amber-50 text-amber-700 border-amber-200">Draft</Badge>}
            </div>
          </div>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform flex-shrink-0 mt-1", expanded && "rotate-180")} />
        </div>
      </CardHeader>
      {expanded && material.content && (
        <CardContent className="pt-0">
          <div className="border-t pt-4">
            <p className="text-sm whitespace-pre-line leading-relaxed">{material.content}</p>
          </div>
        </CardContent>
      )}
    </Card>
  );
}

function exportToText(content: string, filename: string) {
  const blob = new Blob([content], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function EnablePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetEnable(engId);
  const { data: engagement } = useGetEngagement(engId);
  const [generating, setGenerating] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState(false);

  const sops = (data as any)?.sops ?? [];
  const governance = (data as any)?.governance;
  const trainingMaterials = (data as any)?.trainingMaterials ?? [];
  const clientTraining = trainingMaterials.filter((m: any) => m.audience !== "consultant");
  const consultantTraining = trainingMaterials.filter((m: any) => m.audience === "consultant");

  const generate = async (type: string) => {
    setGenerating(type);
    try {
      const endpoints: Record<string, string> = {
        sops: `/enable/${engId}/sops/generate`,
        governance: `/enable/${engId}/governance/generate`,
        training: `/enable/${engId}/training/generate`,
      };
      await apiFetch(endpoints[type], token, { method: "POST" });
      toast({ title: "Generated successfully" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally {
      setGenerating(null);
    }
  };

  const exportSops = () => {
    const content = sops.map((sop: any) => {
      const sections = [
        ["STANDARD OPERATING PROCEDURE", sop.stepName],
        ["Purpose", sop.purpose],
        ["Scope", sop.scope],
        ["Roles & Responsibilities", sop.rolesAndResponsibilities],
        ["Trigger", sop.trigger],
        ["Required Inputs", sop.requiredInputs],
        ["Procedure", sop.procedure],
        ["Decision Rules", sop.decisionRules],
        ["Quality Checks", sop.qualityChecks],
        ["Approval Rules", sop.approvalRules],
        ["Exception Handling", sop.exceptionHandling],
        ["Escalation Path", sop.escalationPath],
      ].filter(([_, v]) => v);
      return sections.map(([label, value]) => `${label}\n${"─".repeat(label.length)}\n${value}\n`).join("\n");
    }).join("\n\n" + "═".repeat(60) + "\n\n");
    exportToText(content, `SOPs-Engagement-${engId}.txt`);
  };

  const exportTraining = (materials: any[], filename: string) => {
    const content = materials.map((m: any) =>
      `${m.title}\nRole: ${m.role} | Type: ${m.type}\n${"─".repeat(50)}\n${m.content ?? ""}`
    ).join("\n\n" + "═".repeat(60) + "\n\n");
    exportToText(content, filename);
  };

  const advancePhase = async () => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, { method: "POST" });
      setLocation(`/console/engagement/${engId}/implement`);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setAdvancing(false);
    }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 6: Enable" phaseKey="enable">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 6: Enable" phaseKey="enable">
      <div className="space-y-4">
        <SmartNextStep
          phaseKey="enable"
          steps={[
            {
              id: "no-sops",
              condition: sops.length === 0,
              emoji: "📄",
              priority: "urgent",
              title: "Create your Standard Operating Procedures",
              description: "Before any changes go live, your team needs clear step-by-step guides for the new way of working. Click 'Generate SOPs' — the AI will write a procedure document for each step in your improved process. Think of these as instruction manuals for your team.",
              tip: "An SOP (Standard Operating Procedure) is simply a written guide that explains exactly how to do something correctly, every time.",
            },
            {
              id: "no-governance",
              condition: sops.length > 0 && !governance,
              emoji: "🏛️",
              title: "Set up your governance framework",
              description: `You have ${sops.length} SOP${sops.length === 1 ? "" : "s"} — great! Now switch to the Governance tab to create the review structure that will keep the new process on track after go-live.`,
            },
            {
              id: "no-training",
              condition: sops.length > 0 && !!governance && clientTraining.length === 0,
              emoji: "🎓",
              title: "Create training materials",
              description: "SOPs and governance are in place. The final step is training — switch to the Training tab to generate learning materials for your team so everyone knows what to do under the new process.",
            },
            {
              id: "all-done",
              condition: sops.length > 0 && !!governance && clientTraining.length > 0,
              emoji: "✅",
              title: "Enable phase complete!",
              description: "Your team has SOPs, governance, and training. When everyone is ready, advance to the Implement phase to start making changes.",
            },
          ]}
        />
        <Tabs defaultValue="sops">
          <TabsList>
            <TabsTrigger value="sops" className="gap-1.5">
              <FileText className="h-4 w-4" />SOPs
              {sops.length > 0 && <span className="text-xs bg-primary/10 text-primary rounded-full px-1.5">{sops.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="governance" className="gap-1.5">
              <Shield className="h-4 w-4" />Governance
            </TabsTrigger>
            <TabsTrigger value="training" className="gap-1.5">
              <GraduationCap className="h-4 w-4" />Training
              {trainingMaterials.length > 0 && <span className="text-xs bg-primary/10 text-primary rounded-full px-1.5">{trainingMaterials.length}</span>}
            </TabsTrigger>
          </TabsList>

          {/* SOPs */}
          <TabsContent value="sops" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <p className="text-sm text-muted-foreground">Industry-standard SOPs for each process step</p>
              </div>
              <div className="flex gap-2">
                {sops.length > 0 && (
                  <Button size="sm" variant="outline" onClick={exportSops}>
                    <Download className="h-4 w-4 mr-2" />Export SOPs
                  </Button>
                )}
                <Button size="sm" onClick={() => generate("sops")} disabled={!!generating}>
                  <Play className={cn("h-4 w-4 mr-2", generating === "sops" && "animate-pulse")} />
                  {generating === "sops" ? "Generating..." : sops.length ? "Regenerate" : "Generate SOPs"}
                </Button>
              </div>
            </div>
            {sops.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <FileText className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium mb-1">No SOPs generated yet</p>
                <p className="text-xs">Ensure process steps are captured in the Capture phase, then generate.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner message="AI-drafted SOPs — review accuracy before client handover. Click each SOP to expand the full procedure." />
                {sops.map((sop: any) => <SopDocument key={sop.id} sop={sop} />)}
              </div>
            )}
          </TabsContent>

          {/* GOVERNANCE */}
          <TabsContent value="governance" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Process ownership, review cadence, KPIs and escalation framework</p>
              <Button size="sm" onClick={() => generate("governance")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "governance" && "animate-pulse")} />
                {generating === "governance" ? "Generating..." : governance ? "Regenerate" : "Generate Governance"}
              </Button>
            </div>
            {!governance ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Shield className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium mb-1">No governance model yet</p>
                <p className="text-xs">Generate a governance framework to define ownership, review cadence, and KPIs.</p>
              </div>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner message="AI-drafted governance framework — validate process owner appointments and KPI targets with the client." />
                <GovernanceView governance={governance} />
              </div>
            )}
          </TabsContent>

          {/* TRAINING */}
          <TabsContent value="training" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Training materials — client-facing and consultant guides</p>
              <div className="flex gap-2">
                {trainingMaterials.length > 0 && (
                  <>
                    {clientTraining.length > 0 && (
                      <Button size="sm" variant="outline" onClick={() => exportTraining(clientTraining, `Training-Client-${engId}.txt`)}>
                        <Download className="h-4 w-4 mr-2" />Client Pack
                      </Button>
                    )}
                    {consultantTraining.length > 0 && (
                      <Button size="sm" variant="outline" onClick={() => exportTraining(consultantTraining, `Training-Consultant-${engId}.txt`)}>
                        <Download className="h-4 w-4 mr-2" />Consultant Guide
                      </Button>
                    )}
                  </>
                )}
                <Button size="sm" onClick={() => generate("training")} disabled={!!generating}>
                  <Play className={cn("h-4 w-4 mr-2", generating === "training" && "animate-pulse")} />
                  {generating === "training" ? "Generating..." : trainingMaterials.length ? "Regenerate" : "Generate Training"}
                </Button>
              </div>
            </div>
            {trainingMaterials.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <GraduationCap className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium mb-1">No training materials yet</p>
                <p className="text-xs">Generate SOPs first, then generate training materials.</p>
              </div>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner message="AI-drafted training materials — review before delivery. Export client packs and consultant guides separately." />

                {clientTraining.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-2 h-2 rounded-full bg-blue-500" />
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Client-Facing Materials</p>
                      <span className="text-xs text-muted-foreground">({clientTraining.length})</span>
                    </div>
                    <div className="space-y-2">
                      {clientTraining.map((m: any) => <TrainingCard key={m.id} material={m} />)}
                    </div>
                  </div>
                )}

                {consultantTraining.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-2 h-2 rounded-full bg-purple-500" />
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Consultant Reference Guides</p>
                      <span className="text-xs text-muted-foreground">({consultantTraining.length})</span>
                    </div>
                    <div className="space-y-2">
                      {consultantTraining.map((m: any) => <TrainingCard key={m.id} material={m} />)}
                    </div>
                  </div>
                )}

                {clientTraining.length === 0 && consultantTraining.length === 0 && (
                  <div className="space-y-2">
                    {trainingMaterials.map((m: any) => <TrainingCard key={m.id} material={m} />)}
                  </div>
                )}
              </div>
            )}
          </TabsContent>
        </Tabs>

        <div className="flex justify-end pt-4 border-t">
          <Button onClick={advancePhase} disabled={advancing || (engagement as any)?.currentPhase > 6}>
            {(engagement as any)?.currentPhase > 6 ? "Already Advanced" : advancing ? "Advancing..." : "Complete Enable → Implement"}
            {!advancing && (engagement as any)?.currentPhase === 6 && <ChevronRight className="h-4 w-4 ml-2" />}
          </Button>
        </div>
      </div>
    </EngagementLayout>
  );
}
