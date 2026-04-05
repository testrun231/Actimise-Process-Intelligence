import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Plus, Trash2, Pencil, AlertTriangle, CheckCircle2, Cpu, ArrowRight, LayoutList } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const STEP_CLASS_COLORS: Record<string, string> = {
  value_add: "bg-green-100 text-green-800 border-green-200",
  non_value_add: "bg-amber-100 text-amber-800 border-amber-200",
  necessary_waste: "bg-blue-100 text-blue-800 border-blue-200",
  waste: "bg-red-100 text-red-800 border-red-200",
};

const STEP_CLASS_LABELS: Record<string, string> = {
  value_add: "Value Add",
  non_value_add: "Non-Value Add",
  necessary_waste: "Necessary Waste",
  waste: "Waste",
};

export default function PortalCapturePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<any[]>([]);
  const [activeSession, setActiveSession] = useState<any>(null);
  const [steps, setSteps] = useState<any[]>([]);
  const [showNewSession, setShowNewSession] = useState(false);
  const [showAddStep, setShowAddStep] = useState(false);
  const [editingStep, setEditingStep] = useState<any>(null);
  const [newSessionName, setNewSessionName] = useState("");
  const [stepForm, setStepForm] = useState({
    stepName: "", description: "", ownerRole: "", systemTool: "",
    stepClass: "value_add", stepType: "task",
    isBottleneck: false, isRework: false, isAutomationCandidate: false, isValueAdd: true,
    painPoints: "", inputs: "", outputs: "", handleTimeMinutes: "",
  });

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/capture/${engId}`, token);
      setData(d);
      setSessions(d.sessions ?? []);
      if (d.sessions?.length > 0 && !activeSession) {
        setActiveSession(d.sessions[0]);
        setSteps(d.sessions[0].steps ?? []);
      } else if (activeSession) {
        const refreshed = d.sessions?.find((s: any) => s.id === activeSession.id);
        if (refreshed) { setActiveSession(refreshed); setSteps(refreshed.steps ?? []); }
      }
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  const createSession = async () => {
    if (!newSessionName.trim()) return;
    try {
      const s = await apiFetch<any>(`/capture/${engId}/sessions`, token, {
        method: "POST",
        body: JSON.stringify({ name: newSessionName.trim(), type: "manual" }),
      });
      setShowNewSession(false);
      setNewSessionName("");
      await load();
      setActiveSession(s);
      setSteps([]);
    } catch (err: any) {
      toast({ title: "Failed to create", description: err.message, variant: "destructive" });
    }
  };

  const selectSession = (s: any) => {
    setActiveSession(s);
    setSteps(s.steps ?? []);
  };

  const saveStep = async () => {
    if (!stepForm.stepName.trim() || !activeSession) return;
    const body = {
      ...stepForm,
      handleTimeMinutes: stepForm.handleTimeMinutes ? parseInt(stepForm.handleTimeMinutes) : null,
      captureSessionId: activeSession.id,
      sortOrder: editingStep ? editingStep.sortOrder : steps.length,
    };
    try {
      if (editingStep) {
        await apiFetch(`/capture/${engId}/steps/${editingStep.id}`, token, { method: "PATCH", body: JSON.stringify(body) });
      } else {
        await apiFetch(`/capture/${engId}/steps`, token, { method: "POST", body: JSON.stringify(body) });
      }
      setShowAddStep(false);
      setEditingStep(null);
      resetStepForm();
      await load();
    } catch (err: any) {
      toast({ title: "Failed to save step", description: err.message, variant: "destructive" });
    }
  };

  const deleteStep = async (id: number) => {
    try {
      await apiFetch(`/capture/${engId}/steps/${id}`, token, { method: "DELETE" });
      await load();
    } catch { }
  };

  const openEditStep = (step: any) => {
    setStepForm({
      stepName: step.stepName, description: step.description ?? "", ownerRole: step.ownerRole ?? "",
      systemTool: step.systemTool ?? "", stepClass: step.stepClass, stepType: step.stepType,
      isBottleneck: step.isBottleneck, isRework: step.isRework, isAutomationCandidate: step.isAutomationCandidate,
      isValueAdd: step.isValueAdd, painPoints: step.painPoints ?? "", inputs: step.inputs ?? "",
      outputs: step.outputs ?? "", handleTimeMinutes: step.handleTimeMinutes?.toString() ?? "",
    });
    setEditingStep(step);
    setShowAddStep(true);
  };

  const resetStepForm = () => setStepForm({
    stepName: "", description: "", ownerRole: "", systemTool: "",
    stepClass: "value_add", stepType: "task",
    isBottleneck: false, isRework: false, isAutomationCandidate: false, isValueAdd: true,
    painPoints: "", inputs: "", outputs: "", handleTimeMinutes: "",
  });

  const bottlenecks = steps.filter(s => s.isBottleneck).length;
  const automationCandidates = steps.filter(s => s.isAutomationCandidate).length;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="capture">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="capture">
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Phase 2: Process Capture</h1>
          <p className="text-muted-foreground mt-1">
            Document your current process step by step. Be specific — the more detail you provide, the better the analysis.
          </p>
        </div>

        {/* Sessions sidebar + steps */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {/* Session list */}
          <div className="md:col-span-1 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Process Areas</p>
              <Button size="sm" variant="outline" onClick={() => setShowNewSession(true)}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
            {sessions.length === 0 ? (
              <Card className="p-3 text-center text-sm text-muted-foreground">
                No process areas yet
              </Card>
            ) : (
              sessions.map((s: any) => (
                <button
                  key={s.id}
                  onClick={() => selectSession(s)}
                  className={cn(
                    "w-full text-left p-3 rounded-lg border text-sm transition-colors",
                    activeSession?.id === s.id ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"
                  )}
                >
                  <p className="font-medium truncate">{s.name}</p>
                  <p className={cn("text-xs mt-0.5", activeSession?.id === s.id ? "text-primary-foreground/70" : "text-muted-foreground")}>
                    {s.stepCount ?? 0} steps
                  </p>
                </button>
              ))
            )}
            {sessions.length === 0 && (
              <Button className="w-full" onClick={() => setShowNewSession(true)}>
                <Plus className="h-4 w-4 mr-2" /> Start Capture
              </Button>
            )}
          </div>

          {/* Steps */}
          <div className="md:col-span-3 space-y-3">
            {!activeSession ? (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">
                  <LayoutList className="h-10 w-10 mx-auto mb-3 opacity-40" />
                  <p className="font-medium">Select or create a process area to start capturing steps</p>
                  <Button className="mt-4" onClick={() => setShowNewSession(true)}>
                    <Plus className="h-4 w-4 mr-2" /> Create Process Area
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Summary badges */}
                {steps.length > 0 && (
                  <div className="flex gap-2 flex-wrap">
                    <Badge variant="outline">{steps.length} steps</Badge>
                    {bottlenecks > 0 && <Badge variant="outline" className="text-amber-700 border-amber-200"><AlertTriangle className="h-3 w-3 mr-1" />{bottlenecks} bottlenecks</Badge>}
                    {automationCandidates > 0 && <Badge variant="outline" className="text-blue-700 border-blue-200"><Cpu className="h-3 w-3 mr-1" />{automationCandidates} automation candidates</Badge>}
                  </div>
                )}

                {/* Steps list */}
                {steps.length === 0 ? (
                  <Card>
                    <CardContent className="py-10 text-center">
                      <p className="font-medium mb-2">No steps yet in "{activeSession.name}"</p>
                      <p className="text-sm text-muted-foreground mb-4">Add each step of your process — what happens, who does it, and any tools used</p>
                      <Button onClick={() => { resetStepForm(); setShowAddStep(true); }}>
                        <Plus className="h-4 w-4 mr-2" /> Add First Step
                      </Button>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="space-y-2">
                    {steps.map((step: any, idx: number) => (
                      <div key={step.id} className="flex gap-3 items-start p-3 border rounded-lg bg-card hover:shadow-sm transition-shadow">
                        <div className="shrink-0 w-7 h-7 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground mt-0.5">
                          {idx + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start gap-2 flex-wrap">
                            <p className="font-medium">{step.stepName}</p>
                            <span className={cn("text-xs px-2 py-0.5 rounded-full border", STEP_CLASS_COLORS[step.stepClass] ?? "bg-gray-100 text-gray-700")}>
                              {STEP_CLASS_LABELS[step.stepClass] ?? step.stepClass}
                            </span>
                            {step.isBottleneck && <Badge variant="outline" className="text-amber-700 border-amber-200 text-xs"><AlertTriangle className="h-2.5 w-2.5 mr-1" />Bottleneck</Badge>}
                            {step.isAutomationCandidate && <Badge variant="outline" className="text-blue-700 border-blue-200 text-xs"><Cpu className="h-2.5 w-2.5 mr-1" />Automate</Badge>}
                          </div>
                          {step.description && <p className="text-sm text-muted-foreground mt-1">{step.description}</p>}
                          <div className="flex gap-4 mt-1 text-xs text-muted-foreground flex-wrap">
                            {step.ownerRole && <span>Owner: {step.ownerRole}</span>}
                            {step.systemTool && <span>Tool: {step.systemTool}</span>}
                            {step.handleTimeMinutes && <span>Time: {step.handleTimeMinutes} min</span>}
                          </div>
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <Button variant="ghost" size="sm" onClick={() => openEditStep(step)}><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button variant="ghost" size="sm" onClick={() => deleteStep(step.id)}><Trash2 className="h-3.5 w-3.5 text-muted-foreground" /></Button>
                        </div>
                      </div>
                    ))}
                    <div className="flex gap-2 pt-1">
                      <Button variant="outline" onClick={() => { resetStepForm(); setShowAddStep(true); }}>
                        <Plus className="h-4 w-4 mr-2" /> Add Another Step
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* New Session Dialog */}
        <Dialog open={showNewSession} onOpenChange={setShowNewSession}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New Process Area</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <Label>Name this process area</Label>
              <Input
                placeholder="e.g. Invoice Approval, Customer Onboarding"
                value={newSessionName}
                onChange={e => setNewSessionName(e.target.value)}
                onKeyDown={e => e.key === "Enter" && createSession()}
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowNewSession(false)}>Cancel</Button>
              <Button onClick={createSession} disabled={!newSessionName.trim()}>Create</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add/Edit Step Dialog */}
        <Dialog open={showAddStep} onOpenChange={o => { setShowAddStep(o); if (!o) { setEditingStep(null); resetStepForm(); } }}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingStep ? "Edit Step" : "Add Process Step"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>Step Name *</Label>
                <Input placeholder="e.g. Manager approves invoice" value={stepForm.stepName} onChange={e => setStepForm(f => ({ ...f, stepName: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>Description</Label>
                <Textarea placeholder="What happens in this step? Who does it? Any pain points?" value={stepForm.description} onChange={e => setStepForm(f => ({ ...f, description: e.target.value }))} rows={3} className="mt-1 resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Who does this?</Label>
                  <Input placeholder="e.g. Finance Manager" value={stepForm.ownerRole} onChange={e => setStepForm(f => ({ ...f, ownerRole: e.target.value }))} className="mt-1" />
                </div>
                <div>
                  <Label>System / Tool used</Label>
                  <Input placeholder="e.g. SAP, Email, Spreadsheet" value={stepForm.systemTool} onChange={e => setStepForm(f => ({ ...f, systemTool: e.target.value }))} className="mt-1" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Step Classification</Label>
                  <Select value={stepForm.stepClass} onValueChange={v => setStepForm(f => ({ ...f, stepClass: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="value_add">Value Add</SelectItem>
                      <SelectItem value="non_value_add">Non-Value Add</SelectItem>
                      <SelectItem value="necessary_waste">Necessary Waste</SelectItem>
                      <SelectItem value="waste">Waste</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Time (minutes)</Label>
                  <Input type="number" placeholder="e.g. 15" value={stepForm.handleTimeMinutes} onChange={e => setStepForm(f => ({ ...f, handleTimeMinutes: e.target.value }))} className="mt-1" />
                </div>
              </div>
              <div>
                <Label>Pain Points</Label>
                <Textarea placeholder="What goes wrong here? What causes delays?" value={stepForm.painPoints} onChange={e => setStepForm(f => ({ ...f, painPoints: e.target.value }))} rows={2} className="mt-1 resize-none" />
              </div>
              <div className="space-y-3 pt-2 border-t">
                <p className="text-sm font-medium">Flags</p>
                {[
                  { key: "isBottleneck", label: "This step is a bottleneck", icon: AlertTriangle },
                  { key: "isRework", label: "This step involves rework / corrections", icon: ArrowRight },
                  { key: "isAutomationCandidate", label: "This step could be automated", icon: Cpu },
                ].map(({ key, label, icon: Icon }) => (
                  <div key={key} className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm">
                      <Icon className="h-4 w-4 text-muted-foreground" />
                      {label}
                    </div>
                    <Switch checked={(stepForm as any)[key]} onCheckedChange={v => setStepForm(f => ({ ...f, [key]: v }))} />
                  </div>
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowAddStep(false); setEditingStep(null); resetStepForm(); }}>Cancel</Button>
              <Button onClick={saveStep} disabled={!stepForm.stepName.trim()}>{editingStep ? "Save Changes" : "Add Step"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PortalEngagementLayout>
  );
}
