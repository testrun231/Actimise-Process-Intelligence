import { useState } from "react";
import { useGetEnable, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Play, ChevronRight, FileText, Shield, GraduationCap, ChevronDown } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { useState as useLocalState } from "react";

interface Props { params: { engId: string } }

function SopCard({ sop }: { sop: any }) {
  const [expanded, setExpanded] = useState(false);
  const sections = [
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

  return (
    <Card>
      <CardHeader className="cursor-pointer" onClick={() => setExpanded(!expanded)}>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">{sop.stepName}</CardTitle>
          <div className="flex items-center gap-2">
            {sop.isDraft && <Badge variant="outline" className="text-xs bg-amber-50 text-amber-800 border-amber-300">Draft</Badge>}
            <ChevronDown className={cn("h-4 w-4 transition-transform", expanded && "rotate-180")} />
          </div>
        </div>
      </CardHeader>
      {expanded && (
        <CardContent className="space-y-3 pt-0">
          {sections.map(([label, value]) => (
            <div key={label as string}>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">{label}</p>
              <p className="text-sm whitespace-pre-line">{value}</p>
            </div>
          ))}
        </CardContent>
      )}
    </Card>
  );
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
        <Tabs defaultValue="sops">
          <TabsList>
            <TabsTrigger value="sops" className="gap-1"><FileText className="h-4 w-4" />SOPs</TabsTrigger>
            <TabsTrigger value="governance" className="gap-1"><Shield className="h-4 w-4" />Governance</TabsTrigger>
            <TabsTrigger value="training" className="gap-1"><GraduationCap className="h-4 w-4" />Training</TabsTrigger>
          </TabsList>

          {/* SOPs */}
          <TabsContent value="sops" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Standard Operating Procedures for each process step</p>
              <Button size="sm" onClick={() => generate("sops")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "sops" && "animate-pulse")} />
                {generating === "sops" ? "Generating..." : sops.length ? "Regenerate SOPs" : "Generate All SOPs"}
              </Button>
            </div>
            {sops.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <FileText className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No SOPs generated yet. Ensure process steps are captured first.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner message="AI Draft SOPs — For Consultant Review. Verify accuracy before client handover." />
                {sops.map((sop: any) => <SopCard key={sop.id} sop={sop} />)}
              </div>
            )}
          </TabsContent>

          {/* GOVERNANCE */}
          <TabsContent value="governance" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Process governance model and review cadence</p>
              <Button size="sm" onClick={() => generate("governance")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "governance" && "animate-pulse")} />
                {generating === "governance" ? "Generating..." : governance ? "Regenerate" : "Generate Governance Model"}
              </Button>
            </div>
            {!governance ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <Shield className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No governance model yet</p>
              </div>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner message="AI Draft Governance Model — For Consultant Review." />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    ["Process Owner", governance.processOwner],
                    ["Review Cadence", governance.reviewCadence],
                    ["KPIs", governance.kpis],
                    ["Governance Structure", governance.governanceStructure],
                    ["Escalation Routes", governance.escalationRoutes],
                  ].filter(([_, v]) => v).map(([label, value]) => (
                    <Card key={label as string}>
                      <CardHeader className="pb-2"><CardTitle className="text-sm">{label}</CardTitle></CardHeader>
                      <CardContent><p className="text-sm text-muted-foreground whitespace-pre-line">{value}</p></CardContent>
                    </Card>
                  ))}
                </div>
                {(governance.day30Checkpoints || governance.day60Checkpoints || governance.day90Checkpoints) && (
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      ["30 Day Review", governance.day30Checkpoints],
                      ["60 Day Review", governance.day60Checkpoints],
                      ["90 Day Review", governance.day90Checkpoints],
                    ].map(([label, value]) => (
                      <Card key={label as string}>
                        <CardHeader className="pb-2"><CardTitle className="text-sm text-primary">{label}</CardTitle></CardHeader>
                        <CardContent><p className="text-sm text-muted-foreground whitespace-pre-line">{value ?? "Not defined"}</p></CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* TRAINING */}
          <TabsContent value="training" className="mt-4 space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">Training materials by role</p>
              <Button size="sm" onClick={() => generate("training")} disabled={!!generating}>
                <Play className={cn("h-4 w-4 mr-2", generating === "training" && "animate-pulse")} />
                {generating === "training" ? "Generating..." : trainingMaterials.length ? "Regenerate" : "Generate Training Materials"}
              </Button>
            </div>
            {trainingMaterials.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <GraduationCap className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>No training materials yet. Generate SOPs first.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner message="AI Draft Training Materials — For Consultant Review before delivery." />
                {trainingMaterials.map((m: any) => (
                  <Card key={m.id}>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">{m.title}</CardTitle>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs">{m.role}</Badge>
                          <Badge variant="outline" className="text-xs">{m.type.replace(/_/g, " ")}</Badge>
                          {m.isDraft && <Badge variant="outline" className="text-xs bg-amber-50 text-amber-800 border-amber-300">Draft</Badge>}
                        </div>
                      </div>
                    </CardHeader>
                    {m.content && (
                      <CardContent>
                        <p className="text-sm text-muted-foreground whitespace-pre-line">{m.content}</p>
                      </CardContent>
                    )}
                  </Card>
                ))}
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
