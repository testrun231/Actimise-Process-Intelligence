import { useState } from "react";
import { useGetCapture, useGetEngagement } from "@workspace/api-client-react";
import { EngagementLayout } from "@/components/EngagementLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Plus, ChevronRight, Clock, AlertTriangle, RefreshCw, Trash2 } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Props { params: { engId: string } }

const STEP_CLASSES = ["manual", "automated", "semi-automated", "decision"];
const STEP_TYPES = ["task", "decision", "start", "end", "subprocess"];

export default function CapturePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data, isLoading, refetch } = useGetCapture(engId);
  const { data: engagement } = useGetEngagement(engId);
  const [advancing, setAdvancing] = useState(false);
  const [showAddStep, setShowAddStep] = useState(false);
  const [activeLayer, setActiveLayer] = useState<"asis" | "tobe">("asis");

  const [stepForm, setStepForm] = useState({
    stepName: "", description: "", ownerRole: "", systemTool: "",
    stepClass: "manual", stepType: "task", handleTimeMinutes: "",
    waitTimeMinutes: "", isBottleneck: false, isRework: false,
    isValueAdd: true, isAutomationCandidate: false, painPoints: "",
    layer: "asis" as "asis" | "tobe",
  });

  const steps = ((data as any)?.steps ?? []).filter((s: any) => s.layer === activeLayer);

  const addStep = async () => {
    if (!stepForm.stepName) { toast({ title: "Step name required", variant: "destructive" }); return; }
    try {
      await apiFetch(`/capture/${engId}/steps`, token, {
        method: "POST",
        body: JSON.stringify({
          ...stepForm,
          layer: activeLayer,
          handleTimeMinutes: stepForm.handleTimeMinutes ? parseFloat(stepForm.handleTimeMinutes) : null,
          waitTimeMinutes: stepForm.waitTimeMinutes ? parseFloat(stepForm.waitTimeMinutes) : null,
        }),
      });
      setShowAddStep(false);
      setStepForm({ stepName: "", description: "", ownerRole: "", systemTool: "", stepClass: "manual", stepType: "task", handleTimeMinutes: "", waitTimeMinutes: "", isBottleneck: false, isRework: false, isValueAdd: true, isAutomationCandidate: false, painPoints: "", layer: "asis" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const deleteStep = async (stepId: number) => {
    try {
      await apiFetch(`/capture/${engId}/steps/${stepId}`, token, { method: "DELETE" });
      await refetch();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const advancePhase = async () => {
    setAdvancing(true);
    try {
      await apiFetch(`/engagements/${engId}/advance-phase`, token, { method: "POST" });
      setLocation(`/console/engagement/${engId}/analysis`);
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setAdvancing(false);
    }
  };

  const totalCycleTime = steps.reduce((sum: number, s: any) => sum + (s.handleTimeMinutes ?? 0) + (s.waitTimeMinutes ?? 0), 0);
  const valueAddSteps = steps.filter((s: any) => s.isValueAdd).length;
  const bottlenecks = steps.filter((s: any) => s.isBottleneck).length;

  if (isLoading) return (
    <EngagementLayout engagementId={engId} phaseName="Phase 2: Capture" phaseKey="capture">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </EngagementLayout>
  );

  return (
    <EngagementLayout engagementId={engId} phaseName="Phase 2: Capture" phaseKey="capture">
      <div className="space-y-4">
        <Tabs value={activeLayer} onValueChange={v => setActiveLayer(v as "asis" | "tobe")}>
          <div className="flex items-center justify-between">
            <TabsList>
              <TabsTrigger value="asis">As-Is Process</TabsTrigger>
              <TabsTrigger value="tobe">To-Be Process</TabsTrigger>
            </TabsList>
            <Button size="sm" onClick={() => setShowAddStep(true)}>
              <Plus className="h-4 w-4 mr-2" /> Add Step
            </Button>
          </div>

          {["asis", "tobe"].map(layer => (
            <TabsContent key={layer} value={layer} className="mt-4 space-y-4">
              {/* Summary metrics */}
              {steps.length > 0 && (
                <div className="grid grid-cols-3 gap-3">
                  <Card>
                    <CardContent className="pt-3 pb-3 text-center">
                      <p className="text-2xl font-bold">{steps.length}</p>
                      <p className="text-xs text-muted-foreground">Steps</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-3 pb-3 text-center">
                      <p className="text-2xl font-bold">{totalCycleTime.toFixed(0)}</p>
                      <p className="text-xs text-muted-foreground">Total min</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-3 pb-3 text-center">
                      <p className="text-2xl font-bold text-amber-600">{bottlenecks}</p>
                      <p className="text-xs text-muted-foreground">Bottlenecks</p>
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* Steps list */}
              {steps.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground border-2 border-dashed rounded-lg">
                  <p className="font-medium">No steps captured yet</p>
                  <p className="text-sm">Add process steps to map the {layer === "asis" ? "current" : "target"} state</p>
                  <Button className="mt-3" onClick={() => setShowAddStep(true)}>
                    <Plus className="h-4 w-4 mr-2" /> Add First Step
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {steps.map((step: any, idx: number) => (
                    <div key={step.id} className="flex items-start gap-3 p-3 border rounded-lg hover:bg-muted/30 transition-colors">
                      <div className="flex-shrink-0 h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-bold">
                        {idx + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium">{step.stepName}</span>
                          <Badge variant="outline" className="text-xs">{step.stepClass}</Badge>
                          {step.isBottleneck && <Badge className="text-xs bg-red-100 text-red-800">Bottleneck</Badge>}
                          {step.isRework && <Badge className="text-xs bg-orange-100 text-orange-800">Rework</Badge>}
                          {step.isAutomationCandidate && <Badge className="text-xs bg-purple-100 text-purple-800">Automate</Badge>}
                          {!step.isValueAdd && <Badge className="text-xs bg-gray-100 text-gray-600">Non-VA</Badge>}
                        </div>
                        {step.ownerRole && <p className="text-xs text-muted-foreground mt-1">{step.ownerRole} · {step.systemTool || "Manual"}</p>}
                        {(step.handleTimeMinutes || step.waitTimeMinutes) && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {step.handleTimeMinutes ? `Handle: ${step.handleTimeMinutes}min` : ""}
                            {step.waitTimeMinutes ? ` Wait: ${step.waitTimeMinutes}min` : ""}
                          </p>
                        )}
                      </div>
                      <button onClick={() => deleteStep(step.id)} className="text-muted-foreground hover:text-destructive">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>

        {/* Add Step form */}
        {showAddStep && (
          <Card>
            <CardHeader>
              <CardTitle>Add Process Step</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Step Name *</Label>
                  <Input value={stepForm.stepName} onChange={e => setStepForm(f => ({ ...f, stepName: e.target.value }))} className="mt-1" placeholder="e.g. Review invoice" />
                </div>
                <div>
                  <Label>Owner Role</Label>
                  <Input value={stepForm.ownerRole} onChange={e => setStepForm(f => ({ ...f, ownerRole: e.target.value }))} className="mt-1" placeholder="e.g. Finance Manager" />
                </div>
                <div>
                  <Label>System / Tool</Label>
                  <Input value={stepForm.systemTool} onChange={e => setStepForm(f => ({ ...f, systemTool: e.target.value }))} className="mt-1" placeholder="e.g. SAP, Excel, Email" />
                </div>
                <div>
                  <Label>Step Class</Label>
                  <Select value={stepForm.stepClass} onValueChange={v => setStepForm(f => ({ ...f, stepClass: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>{STEP_CLASSES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Handle Time (min)</Label>
                  <Input type="number" value={stepForm.handleTimeMinutes} onChange={e => setStepForm(f => ({ ...f, handleTimeMinutes: e.target.value }))} className="mt-1" placeholder="0" />
                </div>
                <div>
                  <Label>Wait Time (min)</Label>
                  <Input type="number" value={stepForm.waitTimeMinutes} onChange={e => setStepForm(f => ({ ...f, waitTimeMinutes: e.target.value }))} className="mt-1" placeholder="0" />
                </div>
              </div>
              <div>
                <Label>Pain Points</Label>
                <Input value={stepForm.painPoints} onChange={e => setStepForm(f => ({ ...f, painPoints: e.target.value }))} className="mt-1" placeholder="Describe any problems with this step..." />
              </div>
              <div className="flex flex-wrap gap-4">
                {[
                  { key: "isBottleneck", label: "Bottleneck" },
                  { key: "isRework", label: "Rework / Correction" },
                  { key: "isValueAdd", label: "Value-Add" },
                  { key: "isAutomationCandidate", label: "Automation Candidate" },
                ].map(({ key, label }) => (
                  <div key={key} className="flex items-center gap-2">
                    <Checkbox
                      id={key}
                      checked={(stepForm as any)[key]}
                      onCheckedChange={checked => setStepForm(f => ({ ...f, [key]: !!checked }))}
                    />
                    <label htmlFor={key} className="text-sm cursor-pointer">{label}</label>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Button onClick={addStep}>Add Step</Button>
                <Button variant="outline" onClick={() => setShowAddStep(false)}>Cancel</Button>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex justify-end pt-4 border-t">
          <Button onClick={advancePhase} disabled={advancing || (engagement as any)?.currentPhase > 2}>
            {(engagement as any)?.currentPhase > 2 ? "Already Advanced" : advancing ? "Advancing..." : "Complete Capture → Diagnose"}
            {!advancing && (engagement as any)?.currentPhase === 2 && <ChevronRight className="h-4 w-4 ml-2" />}
          </Button>
        </div>
      </div>
    </EngagementLayout>
  );
}
