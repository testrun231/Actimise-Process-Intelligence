import { useState, useEffect } from "react";
import { useGeneration } from "@/context/generation";
import { SmartNextStep } from "@/components/SmartNextStep";
import { StalenessAlert } from "@/components/StalenessAlert";
import { useGetEnable, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { PhaseClientVisibilityPanel } from "@/components/PhaseClientVisibilityPanel";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { MarkdownContent } from "@/components/MarkdownContent";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Play, ChevronRight, FileText, Shield, GraduationCap,
  ChevronDown, Download, Users, Clock, Calendar, Target,
  AlertTriangle, CheckCircle2, ArrowUp, ClipboardCheck, XCircle, Info, Rocket, UserCircle2, Layers, EyeOff, Loader2, Pencil, X,
  History, RotateCcw, UserCheck, GitMerge
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";
import { ConsultantAssistPanel } from "@/components/ConsultantAssistPanel";
import { TraceabilityPanel } from "@/components/TraceabilityPanel";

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

function SopDocument({ sop, onEdit, engId, token, onRefresh }: { sop: any; onEdit?: (sop: any) => void; engId?: number; token?: string | null; onRefresh?: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [versions, setVersions] = useState<any[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const { toast } = useToast();

  const fetchVersions = async () => {
    if (!engId || !token) return;
    setLoadingVersions(true);
    try {
      const v = await apiFetch<any[]>(`/enable/${engId}/sops/${sop.id}/versions`, token);
      setVersions(v ?? []);
    } catch { setVersions([]); }
    finally { setLoadingVersions(false); }
  };

  const openVersions = () => { setShowVersions(true); fetchVersions(); };

  const restore = async (version: any) => {
    if (!engId || !token) return;
    setRestoringId(version.id);
    try {
      await apiFetch(`/enable/${engId}/sops/${sop.id}/restore`, token, { method: "POST", body: JSON.stringify({ procedure: version.procedure }) });
      toast({ title: "Procedure restored" });
      setShowVersions(false);
      onRefresh?.();
    } catch (err: any) { toast({ title: "Restore failed", description: err.message, variant: "destructive" }); }
    finally { setRestoringId(null); }
  };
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
  <>
    <Card className="border-l-4 border-l-slate-700">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <button className="flex items-center gap-3 flex-1 text-left cursor-pointer" onClick={() => setExpanded(!expanded)}>
            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-muted/50 flex items-center justify-center flex-shrink-0 mt-0.5">
              <FileText className="h-4 w-4 text-slate-600" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <CardTitle className="text-sm font-semibold">{sop.stepName}</CardTitle>
                {sop.isDraft && <Badge variant="outline" className="text-xs bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30">Draft</Badge>}
              </div>
              {(sop.context || sop.purpose) && !expanded && (
                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{sop.context || sop.purpose}</p>
              )}
            </div>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {engId && token && (
              <button onClick={(e) => { e.stopPropagation(); openVersions(); }} className="h-6 w-6 flex items-center justify-center rounded hover:bg-black/10 text-muted-foreground hover:text-foreground" title="Version history">
                <History className="h-3.5 w-3.5" />
              </button>
            )}
            {onEdit && (
              <button onClick={(e) => { e.stopPropagation(); onEdit(sop); }} className="h-6 w-6 flex items-center justify-center rounded hover:bg-black/10 text-muted-foreground hover:text-foreground" title="Edit SOP">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            <button onClick={() => setExpanded(!expanded)} className="h-6 w-6 flex items-center justify-center">
              <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", expanded && "rotate-180")} />
            </button>
          </div>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="pt-0 space-y-4">
          {sop.context && (
            <div className="flex items-start gap-2 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 rounded-lg px-3 py-2.5">
              <Info className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wide mb-0.5">Root cause addressed</p>
                <p className="text-xs text-blue-800 dark:text-blue-300 leading-relaxed">{sop.context}</p>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {sections.map(s => (
              <div key={s.label} className="bg-slate-50 dark:bg-muted/30 rounded-lg p-3">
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

    {/* 5A — Version history dialog */}
    <Dialog open={showVersions} onOpenChange={setShowVersions}>
      <DialogContent className="max-w-lg max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-primary" />Version history — {sop.stepName}
          </DialogTitle>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto space-y-2 min-h-0 py-1">
          {loadingVersions ? (
            <div className="flex items-center justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : versions.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No previous versions — edits to the procedure will appear here after the first save.</p>
          ) : versions.map((v) => (
            <div key={v.id} className="border rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{v.changedByName ?? "Unknown"}</span>
                  {" · "}
                  {new Date(v.changedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                </div>
                <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs" disabled={restoringId === v.id}
                  onClick={() => restore(v)}>
                  {restoringId === v.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />}
                  Restore
                </Button>
              </div>
              <p className="text-xs text-muted-foreground bg-muted/30 rounded p-2 line-clamp-4 whitespace-pre-line">{v.procedure}</p>
            </div>
          ))}
        </div>
        <div className="pt-2 border-t">
          <Button variant="ghost" size="sm" onClick={() => setShowVersions(false)}>Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  </>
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
          <div key={i} className="flex items-center justify-between p-2 bg-slate-50 dark:bg-muted/30 rounded-lg border">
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
          <div className="w-10 h-10 rounded-full bg-white dark:bg-card/10 flex items-center justify-center flex-shrink-0">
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
              Daily: "bg-blue-100 text-blue-800 dark:text-blue-300",
              Weekly: "bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300",
              Monthly: "bg-amber-100 text-amber-800 dark:text-amber-300",
              Quarterly: "bg-green-100 text-green-800 dark:text-green-300",
            };
            return (
              <div className="space-y-2">
                {cadenceItems.map((item: any, i: number) => (
                  <div key={i} className="flex items-start gap-3 p-3 border rounded-lg">
                    {item.freq && (
                      <Badge className={cn("flex-shrink-0 text-xs", freqColors[item.freq] ?? "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300")}>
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
                      <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-muted/50 flex items-center justify-center flex-shrink-0 text-xs font-bold text-slate-600">L{i + 1}</div>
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
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const { toast } = useToast();
  const typeLabel: Record<string, string> = {
    quick_reference: "Quick Reference",
    facilitator_guide: "Facilitator Guide",
    e_learning: "E-Learning",
    "e-learning": "E-Learning",
  };
  const audienceColor = material.audience === "consultant" ? "bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-500/30" : "bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-500/30";

  const downloadPdf = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!material.content) { toast({ title: "No content to export" }); return; }
    setDownloadingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const margin = 18;
      const pageWidth = doc.internal.pageSize.getWidth();
      const maxWidth = pageWidth - margin * 2;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.text(material.title ?? "Training Material", margin, 24);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(120, 120, 120);
      doc.text(`${typeLabel[material.type] ?? material.type} · ${material.role}`, margin, 31);
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(10);
      const lines = doc.splitTextToSize(material.content, maxWidth);
      doc.text(lines, margin, 40);
      doc.save(`${(material.title ?? "training").toLowerCase().replace(/\s+/g, "-")}.pdf`);
    } catch (err: any) {
      toast({ title: "PDF export failed", description: err.message, variant: "destructive" });
    } finally {
      setDownloadingPdf(false);
    }
  };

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
              {material.isDraft && <Badge variant="outline" className="text-xs bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30">Draft</Badge>}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button onClick={downloadPdf} disabled={downloadingPdf} title="Download PDF"
              className="h-6 w-6 flex items-center justify-center rounded hover:bg-black/10 text-muted-foreground hover:text-foreground disabled:opacity-50">
              {downloadingPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            </button>
            <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform flex-shrink-0", expanded && "rotate-180")} />
          </div>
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
  const { start: genStart, finish: genFinish, isActive: genActive, subscribe: genSubscribe } = useGeneration();
  const genKey = `console:${engId}:enable`;
  const [advancing, setAdvancing] = useState(false);
  const [gateError, setGateError] = useState<{ reasons: string[]; actions: string[] } | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [clientPreference, setClientPreference] = useState<ApproachType | null>(null);
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [changePlan, setChangePlan] = useState<any>(null);
  const [generatingChangePlan, setGeneratingChangePlan] = useState(false);
  const [editingChangePlan, setEditingChangePlan] = useState(false);
  const [editChangePlanDraft, setEditChangePlanDraft] = useState("");
  const [savingChangePlan, setSavingChangePlan] = useState(false);
  const [editingSop, setEditingSop] = useState<any | null>(null);
  const [editSopForm, setEditSopForm] = useState<Record<string, string>>({});
  const [savingSop, setSavingSop] = useState(false);
  const [ownerAssignments, setOwnerAssignments] = useState<Record<string, string>>({});
  const [savingOwners, setSavingOwners] = useState(false);

  const openEditSop = (sop: any) => {
    setEditSopForm({
      stepName: sop.stepName ?? "",
      purpose: sop.purpose ?? "",
      scope: sop.scope ?? "",
      rolesAndResponsibilities: sop.rolesAndResponsibilities ?? "",
      trigger: sop.trigger ?? "",
      requiredInputs: sop.requiredInputs ?? "",
      procedure: sop.procedure ?? "",
      decisionRules: sop.decisionRules ?? "",
      qualityChecks: sop.qualityChecks ?? "",
      approvalRules: sop.approvalRules ?? "",
      exceptionHandling: sop.exceptionHandling ?? "",
      escalationPath: sop.escalationPath ?? "",
    });
    setEditingSop(sop);
  };
  const saveEditSop = async () => {
    if (!editingSop) return;
    setSavingSop(true);
    try {
      await apiFetch(`/enable/${engId}/sops/${editingSop.id}`, token, { method: "PATCH", body: JSON.stringify(editSopForm) });
      setEditingSop(null);
      refetch();
    } finally { setSavingSop(false); }
  };

  useEffect(() => {
    apiFetch<any>(`/design/${engId}/selected-approach`, token)
      .then(r => {
        if (r?.selectedApproach) setSelectedApproach(r.selectedApproach as ApproachType);
        if (r?.clientApproachPreference) setClientPreference(r.clientApproachPreference as ApproachType);
        if (r?.enableGeneratedWithApproach) setGeneratedWithApproach(r.enableGeneratedWithApproach as ApproachType);
      })
      .catch(() => {});
    apiFetch<any>(`/enable/${engId}/change-management`, token)
      .then(r => { if (r) setChangePlan(r); })
      .catch(() => {});
  }, [engId, token]);

  const generateChangePlan = async () => {
    setGeneratingChangePlan(true);
    try {
      const result = await apiFetch<any>(`/enable/${engId}/change-management/generate`, token, { method: "POST" });
      setChangePlan(result);
      toast({ title: "Change management plan generated" });
    } catch (err: any) {
      toast({ title: "Failed to generate plan", description: err.message, variant: "destructive" });
    } finally { setGeneratingChangePlan(false); }
  };

  const saveChangePlan = async () => {
    setSavingChangePlan(true);
    try {
      const result = await apiFetch<any>(`/enable/${engId}/change-management`, token, {
        method: "PATCH",
        body: JSON.stringify({ planContent: editChangePlanDraft }),
      });
      setChangePlan(result);
      setEditingChangePlan(false);
      toast({ title: "Change management plan saved" });
    } catch (err: any) {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    } finally { setSavingChangePlan(false); }
  };

  useEffect(() => {
    if (genActive(genKey)) {
      setGenerating("active");
      return genSubscribe(genKey, () => { setGenerating(null); refetch(); });
    }
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selectApproach = async (approach: ApproachType) => {
    setSavingApproach(true);
    try {
      await apiFetch(`/design/${engId}/selected-approach`, token, {
        method: "PATCH",
        body: JSON.stringify({ selectedApproach: approach }),
      });
      setSelectedApproach(approach);
    } catch (err: any) {
      toast({ title: "Failed to save approach", description: err.message, variant: "destructive" });
    } finally { setSavingApproach(false); }
  };

  const sops = (data as any)?.sops ?? [];
  const governance = (data as any)?.governance;
  const trainingMaterials = (data as any)?.trainingMaterials ?? [];
  const stakeholders: { id: number; name: string; role: string }[] = (data as any)?.stakeholders ?? [];
  const clientTraining = trainingMaterials.filter((m: any) => m.audience !== "consultant");
  const consultantTraining = trainingMaterials.filter((m: any) => m.audience === "consultant");

  useEffect(() => {
    if (governance?.ownerAssignments) {
      try { setOwnerAssignments(JSON.parse(governance.ownerAssignments)); } catch { /**/ }
    }
  }, [governance?.ownerAssignments]);

  const saveOwnerAssignments = async () => {
    if (!governance) return;
    setSavingOwners(true);
    try {
      await apiFetch(`/enable/${engId}/governance`, token, { method: "PATCH", body: JSON.stringify({ ownerAssignments: JSON.stringify(ownerAssignments) }) });
      toast({ title: "Owner assignments saved" });
      await refetch();
    } catch (err: any) { toast({ title: "Save failed", description: err.message, variant: "destructive" }); }
    finally { setSavingOwners(false); }
  };

  const generate = async (type: string) => {
    setGenerating(type);
    genStart(genKey, "enable", type.charAt(0).toUpperCase() + type.slice(1));
    try {
      const endpoints: Record<string, string> = {
        sops: `/enable/${engId}/sops/generate`,
        governance: `/enable/${engId}/governance/generate`,
        training: `/enable/${engId}/training/generate`,
      };
      await apiFetch(endpoints[type], token, { method: "POST" });
      toast({ title: "Generated successfully" });
      setGeneratedWithApproach(selectedApproach);
      await refetch();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally {
      setGenerating(null);
      genFinish(genKey);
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

  const advancePhase = async (override = false) => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, {
        method: "POST", body: JSON.stringify({ override }),
      });
      setGateError(null);
      setLocation(`/console/engagement/${engId}/implement`);
    } catch (err: any) {
      if (err?.status === 422 && err?.data?.blocked) {
        setGateError({ reasons: err.data.reasons ?? [], actions: err.data.actions ?? [] });
      } else {
        toast({ title: "Failed", description: err.message, variant: "destructive" });
      }
    } finally { setAdvancing(false); }
  };

  const releaseToClient = async () => {
    setReleasing(true);
    try {
      await apiFetch(`/engagements/${engId}/release-phase-to-client`, token, { method: "POST" });
      toast({ title: "Phase released", description: "Enable phase is now visible to the client." });
      await refetch();
    } catch (err: any) {
      toast({ title: err.message || "Already released", variant: "destructive" });
    } finally { setReleasing(false); }
  };

  const [revoking, setRevoking] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [confirmRevert, setConfirmRevert] = useState(false);
  const revokeFromClient = async () => {
    setRevoking(true);
    try {
      await apiFetch(`/engagements/${engId}/revoke-phase-from-client`, token, { method: "POST" });
      toast({ title: "Phase pulled back", description: "Enable phase is no longer visible to the client." });
      await refetch();
    } catch (err: any) {
      toast({ title: err.message || "Could not pull back", variant: "destructive" });
    } finally { setRevoking(false); }
  };
  const revertPhase = async () => {
    setReverting(true);
    try {
      await apiFetch(`/engagements/${engId}/revert-phase`, token, { method: "POST" });
      toast({ title: "Phase reverted", description: "Engagement moved back to Enable." });
      setConfirmRevert(false);
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed to revert", description: err.message, variant: "destructive" });
    } finally { setReverting(false); }
  };

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 6: Enable" phaseKey="enable">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 6: Enable" phaseKey="enable">
      <div className="space-y-4">
        <StalenessAlert engagementId={engId} phase="enable" />

        {/* ── Programme Approach Context ── */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-0.5">Programme Approach</p>
          {generatedWithApproach && selectedApproach && generatedWithApproach !== selectedApproach && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <p>Enablement content (SOPs, governance, training) was generated using the <strong className="capitalize">{generatedWithApproach}</strong> approach, but <strong className="capitalize">{selectedApproach}</strong> is now selected. Click "Generate Enablement Pack" to regenerate with the updated approach.</p>
            </div>
          )}
          <ProgrammeApproach phase="enable" selectedApproach={selectedApproach} onSelect={selectApproach} clientPreference={clientPreference} saving={savingApproach || !!generating} />
        </div>

        <PhaseClientVisibilityPanel phase="enable" engId={engId} compact />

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
        {/* Adoption Readiness Tracker */}
        {(() => {
          const checks = [
            { label: "Standard Operating Procedures written", done: sops.length > 0, detail: sops.length > 0 ? `${sops.length} SOP${sops.length !== 1 ? "s" : ""} generated` : "Generate SOPs in the SOPs tab" },
            { label: "Governance framework defined", done: !!governance, detail: governance ? "Process ownership, cadence, and KPIs set" : "Generate governance in the Governance tab" },
            { label: "Training materials prepared", done: clientTraining.length > 0, detail: clientTraining.length > 0 ? `${clientTraining.length} client-facing material${clientTraining.length !== 1 ? "s" : ""} ready` : "Generate training in the Training tab" },
            { label: "Consultant reference guides available", done: consultantTraining.length > 0, detail: consultantTraining.length > 0 ? `${consultantTraining.length} guide${consultantTraining.length !== 1 ? "s" : ""} generated` : "Generate training to create consultant guides" },
          ];
          const doneCount = checks.filter(c => c.done).length;
          const allDone = doneCount === checks.length;
          return (
            <Card className={cn("border", allDone ? "border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10" : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-muted/30")}>
              <CardContent className="pt-3 pb-3 px-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className={cn("h-4 w-4", allDone ? "text-emerald-600" : "text-slate-500")} />
                    <p className="text-sm font-semibold">{allDone ? "Ready for Go-Live" : "Adoption Readiness"}</p>
                  </div>
                  <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full", allDone ? "bg-emerald-200 text-emerald-800 dark:text-emerald-300" : "bg-slate-200 text-slate-700 dark:text-slate-300")}>
                    {doneCount}/{checks.length} complete
                  </span>
                </div>
                <div className="space-y-1.5">
                  {checks.map(c => (
                    <div key={c.label} className="flex items-start gap-2.5 text-xs">
                      {c.done
                        ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        : <XCircle className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />}
                      <div>
                        <span className={cn("font-medium", c.done ? "text-foreground" : "text-muted-foreground")}>{c.label}</span>
                        <span className={cn("ml-1.5", c.done ? "text-muted-foreground" : "text-amber-600")}>— {c.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>
                {allDone && (
                  <div className="mt-3 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                    <Rocket className="h-3.5 w-3.5" />
                    <span>All readiness checks passed. The team is ready to implement the new process.</span>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })()}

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
            <TabsTrigger value="by-role" className="gap-1.5">
              <UserCircle2 className="h-4 w-4" />By Role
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
                <p className="text-xs max-w-xs mx-auto">Click "Generate SOPs" to create step-by-step procedure documents for your future-state process. Actimise will use your process steps or recommendations if no steps have been captured yet.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AiDraftBanner message="AI-drafted SOPs — review accuracy before client handover. Click each SOP to expand the full procedure." />
                {/* Document index */}
                <div className="border rounded-lg overflow-hidden bg-card">
                  <div className="px-4 py-2.5 border-b bg-muted/40 flex items-center gap-2">
                    <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Document Index — {sops.length} SOP{sops.length !== 1 ? "s" : ""}</span>
                  </div>
                  <div className="divide-y">
                    {sops.map((sop: any, idx: number) => (
                      <div key={sop.id} className="flex items-start gap-3 px-4 py-2.5">
                        <span className="shrink-0 w-5 h-5 rounded-full bg-slate-100 dark:bg-muted/60 text-xs font-bold flex items-center justify-center text-slate-600 mt-0.5">{idx + 1}</span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium leading-tight">{sop.stepName}</p>
                          {sop.purpose && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{sop.purpose}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                {sops.map((sop: any) => <SopDocument key={sop.id} sop={sop} onEdit={openEditSop} engId={engId} token={token} onRefresh={refetch} />)}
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

                {/* 5C — Owner Assignments */}
                {stakeholders.length > 0 && (() => {
                  const govRoles = [
                    "Process Owner",
                    "Governance Lead",
                    "KPI Monitor",
                    "Escalation Authority",
                    "Change Sponsor",
                  ];
                  return (
                    <Card>
                      <CardHeader className="pb-3">
                        <div className="flex items-center gap-2">
                          <UserCheck className="h-4 w-4 text-slate-500" />
                          <CardTitle className="text-sm font-semibold uppercase tracking-wider text-slate-500">Owner Assignments</CardTitle>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">Assign named stakeholders to each governance role</p>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {govRoles.map(role => (
                            <div key={role} className="space-y-1">
                              <Label className="text-xs text-muted-foreground">{role}</Label>
                              <Select value={ownerAssignments[role] ?? ""} onValueChange={v => setOwnerAssignments(prev => ({ ...prev, [role]: v }))}>
                                <SelectTrigger className="h-8 text-sm">
                                  <SelectValue placeholder="Unassigned" />
                                </SelectTrigger>
                                <SelectContent>
                                  {stakeholders.map(s => (
                                    <SelectItem key={s.id} value={s.name}>{s.name} <span className="text-muted-foreground ml-1">({s.role})</span></SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          ))}
                        </div>
                        <div className="pt-1">
                          <Button size="sm" onClick={saveOwnerAssignments} disabled={savingOwners}>
                            {savingOwners ? <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" /> : null}
                            Save Assignments
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })()}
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
                      <div className="w-2 h-2 rounded-full bg-blue-50 dark:bg-blue-500/100" />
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
                      <div className="w-2 h-2 rounded-full bg-purple-50 dark:bg-purple-500/100" />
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
          {/* BY ROLE */}
          <TabsContent value="by-role" className="mt-4 space-y-4">
            <p className="text-sm text-muted-foreground">Aggregated view of training requirements and responsibilities, grouped by role</p>
            {trainingMaterials.length === 0 && sops.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground">
                <UserCircle2 className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="font-medium mb-1">No role data yet</p>
                <p className="text-xs">Generate SOPs and training materials first — this view will then show a per-role summary</p>
              </div>
            ) : (() => {
              const roleMap = new Map<string, { training: any[]; sopNames: string[] }>();
              trainingMaterials.forEach((m: any) => {
                const role = m.role || "General";
                if (!roleMap.has(role)) roleMap.set(role, { training: [], sopNames: [] });
                roleMap.get(role)!.training.push(m);
              });
              sops.forEach((sop: any) => {
                const rolesText = sop.rolesAndResponsibilities || "";
                const roleMentions = Array.from(roleMap.keys()).filter(r =>
                  rolesText.toLowerCase().includes(r.toLowerCase())
                );
                roleMentions.forEach(r => {
                  if (!roleMap.get(r)!.sopNames.includes(sop.stepName)) {
                    roleMap.get(r)!.sopNames.push(sop.stepName);
                  }
                });
              });
              const roles = Array.from(roleMap.entries());
              if (roles.length === 0) {
                return (
                  <div className="text-center py-8 text-muted-foreground">
                    <p>No roles identified yet — generate training materials to populate this view</p>
                  </div>
                );
              }
              return (
                <div className="space-y-3">
                  {roles.map(([role, { training, sopNames }]) => (
                    <Card key={role}>
                      <CardHeader className="pb-2 pt-4">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                            <UserCircle2 className="h-4 w-4 text-primary" />
                          </div>
                          <CardTitle className="text-sm">{role}</CardTitle>
                          <div className="flex gap-1.5 ml-auto">
                            {training.length > 0 && (
                              <span className="text-xs bg-blue-100 text-blue-800 dark:text-blue-300 px-2 py-0.5 rounded-full font-medium">
                                {training.length} training item{training.length !== 1 ? "s" : ""}
                              </span>
                            )}
                            {sopNames.length > 0 && (
                              <span className="text-xs bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded-full font-medium">
                                {sopNames.length} SOP{sopNames.length !== 1 ? "s" : ""}
                              </span>
                            )}
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="pb-4 space-y-3">
                        {sopNames.length > 0 && (
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Process responsibilities</p>
                            <div className="flex flex-wrap gap-1.5">
                              {sopNames.map(name => (
                                <span key={name} className="text-xs bg-slate-50 dark:bg-muted/30 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 px-2.5 py-1 rounded-full">
                                  {name}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {training.length > 0 && (
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Training required</p>
                            <div className="space-y-1.5">
                              {training.map((m: any) => (
                                <div key={m.id} className="flex items-center gap-2 text-xs p-2 bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-lg">
                                  <GraduationCap className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                                  <span className="font-medium text-blue-900 dark:text-blue-200">{m.title}</span>
                                  <span className="text-blue-600 capitalize">{m.type}</span>
                                  {m.audience === "consultant" && (
                                    <span className="ml-auto text-[10px] bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 px-1.5 py-0.5 rounded-full">Consultant</span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {training.length === 0 && sopNames.length > 0 && (
                          <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 px-3 py-2 rounded-md flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            No training materials exist for this role — generate training to fill this gap
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              );
            })()}
          </TabsContent>
        </Tabs>

        {/* Part 5C — Change Management Plan */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base">Change Management Plan</CardTitle>
                </div>
                <p className="text-xs text-muted-foreground mt-1">Stakeholder communications, resistance management, and adoption actions</p>
              </div>
              <Button size="sm" variant="outline" onClick={generateChangePlan} disabled={generatingChangePlan} className="shrink-0">
                <Play className={cn("h-4 w-4 mr-2", generatingChangePlan && "animate-pulse")} />
                {generatingChangePlan ? "Generating…" : changePlan ? "Regenerate Plan" : "Generate Plan"}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {!changePlan ? (
              <div className="text-center py-8 border-2 border-dashed rounded-lg text-muted-foreground">
                <ClipboardCheck className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-medium">No change management plan yet</p>
                <p className="text-xs mt-1">Generate a plan covering stakeholder engagement, communication, and adoption risk</p>
              </div>
            ) : (
              <div className="space-y-4">
                <AiDraftBanner message="AI Draft — Review and edit this plan with the client before using it." />
                {changePlan.planContent && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-muted/20 p-4">
                    <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-200 dark:border-slate-700">
                      <span className="text-xs text-muted-foreground font-medium">Plan content</span>
                      {!editingChangePlan ? (
                        <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs"
                          onClick={() => { setEditChangePlanDraft(changePlan.planContent); setEditingChangePlan(true); }}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                      ) : (
                        <div className="flex gap-1">
                          <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingChangePlan(false)} disabled={savingChangePlan}>
                            <X className="h-3.5 w-3.5" /> Cancel
                          </Button>
                          <Button size="sm" className="h-7 text-xs gap-1" onClick={saveChangePlan} disabled={savingChangePlan}>
                            {savingChangePlan ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Save
                          </Button>
                        </div>
                      )}
                    </div>
                    {editingChangePlan ? (
                      <Textarea
                        value={editChangePlanDraft}
                        onChange={e => setEditChangePlanDraft(e.target.value)}
                        className="min-h-[400px] text-sm font-mono"
                        placeholder="Enter plan content (markdown supported)…"
                      />
                    ) : (
                      <MarkdownContent content={changePlan.planContent} className="text-sm" />
                    )}
                  </div>
                )}
                {changePlan.updatedAt && (
                  <p className="text-xs text-muted-foreground">Last generated: {new Date(changePlan.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Traceability */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <GitMerge className="h-4 w-4 text-indigo-500" /> Traceability
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-0.5">How each recommendation links back to a diagnosed root cause and forward to SOPs and KPI outcomes</p>
          </CardHeader>
          <CardContent>
            <TraceabilityPanel engagementId={engId} compact />
          </CardContent>
        </Card>

        <PhaseClientVisibilityPanel phase="enable" engId={engId} />

        <div className="flex justify-end pt-4 border-t">
          {/* Gate Error Dialog */}
          <Dialog open={!!gateError} onOpenChange={() => setGateError(null)}>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-amber-500" />Enable phase requirements not met
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <ul className="space-y-2">
                  {gateError?.reasons.map((r, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm"><XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />{r}</li>
                  ))}
                </ul>
                {gateError?.actions && gateError.actions.length > 0 && (
                  <div className="rounded-lg bg-muted p-3 space-y-1">
                    {gateError.actions.map((a, i) => <p key={i} className="text-xs text-muted-foreground">→ {a}</p>)}
                  </div>
                )}
              </div>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setGateError(null)}>Go back</Button>
                <Button variant="destructive" onClick={() => { setGateError(null); advancePhase(true); }} disabled={advancing}>Advance anyway</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <div className="flex items-center justify-between gap-3 w-full">
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={releaseToClient}
                disabled={releasing || (engagement as any)?.clientVisiblePhase >= 6}
                className="gap-2">
                <Users className="h-4 w-4" />
                {releasing ? "Releasing…" : (engagement as any)?.clientVisiblePhase >= 6 ? "Released to client" : "Release to Client"}
              </Button>
              {(engagement as any)?.clientVisiblePhase >= 6 && (
                <>
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />Client can see this phase
                  </span>
                  <Button variant="outline" size="sm" onClick={revokeFromClient} disabled={revoking} className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
                    {revoking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <EyeOff className="h-3.5 w-3.5" />}
                    Pull back
                  </Button>
                </>
              )}
            </div>
            {(engagement as any)?.currentPhase > 6 ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground border rounded px-2 py-1">✓ Enable complete</span>
                {!confirmRevert ? (
                  <Button variant="ghost" size="sm" onClick={() => setConfirmRevert(true)} className="h-7 text-xs text-destructive/70 hover:text-destructive hover:bg-destructive/10 gap-1">
                    <RotateCcw className="h-3 w-3" />Revert
                  </Button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-destructive font-medium">Revert to Enable?</span>
                    <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={revertPhase} disabled={reverting}>
                      {reverting ? <Loader2 className="h-3 w-3 animate-spin" /> : "Yes, revert"}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmRevert(false)}>Cancel</Button>
                  </div>
                )}
              </div>
            ) : (
              <Button onClick={() => advancePhase()} disabled={advancing}>
                {advancing ? "Advancing..." : "Complete Enable → Implement"}
                {!advancing && <ChevronRight className="h-4 w-4 ml-2" />}
              </Button>
            )}
          </div>
        </div>
      </div>
      {/* Edit SOP Dialog */}
      <Dialog open={!!editingSop} onOpenChange={(open) => { if (!open) setEditingSop(null); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit SOP — {editingSop?.stepName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div>
              <Label className="text-xs font-medium">SOP Name</Label>
              <Input className="mt-1" value={editSopForm.stepName} onChange={e => setEditSopForm(f => ({ ...f, stepName: e.target.value }))} />
            </div>
            {[
              { key: "purpose", label: "Purpose" },
              { key: "scope", label: "Scope" },
              { key: "rolesAndResponsibilities", label: "Roles & Responsibilities" },
              { key: "trigger", label: "Trigger" },
              { key: "requiredInputs", label: "Required Inputs" },
              { key: "procedure", label: "Procedure (numbered steps)" },
              { key: "decisionRules", label: "Decision Rules" },
              { key: "qualityChecks", label: "Quality Checks" },
              { key: "approvalRules", label: "Approval Rules" },
              { key: "exceptionHandling", label: "Exception Handling" },
              { key: "escalationPath", label: "Escalation Path" },
            ].map(({ key, label }) => (
              <div key={key}>
                <Label className="text-xs font-medium">{label}</Label>
                <Textarea className="mt-1 min-h-[60px]" value={editSopForm[key]} onChange={e => setEditSopForm(f => ({ ...f, [key]: e.target.value }))} />
              </div>
            ))}
          </div>
          <DialogFooter className="gap-2 sticky bottom-0 bg-background pt-2">
            <Button variant="ghost" onClick={() => setEditingSop(null)}>Cancel</Button>
            <Button onClick={saveEditSop} disabled={savingSop}>
              {savingSop ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Saving…</> : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConsultantAssistPanel engId={engId} token={token} engagementName={(engagement as any)?.title} currentPhase="enable" />
    </EngagementLayout>
  );
}
