import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { CheckCircle2, Clock, AlertCircle, Plus, Rocket } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

const STATUS_COLORS: Record<string, string> = {
  planned: "bg-slate-100 text-slate-700",
  in_progress: "bg-blue-100 text-blue-700",
  complete: "bg-green-100 text-green-700",
  blocked: "bg-red-100 text-red-700",
};

export default function PortalImplementPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showIssue, setShowIssue] = useState(false);
  const [issueForm, setIssueForm] = useState({ title: "", description: "", severity: "medium", category: "process" });
  const [savingIssue, setSavingIssue] = useState(false);

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/implement/${engId}`, token);
      setData(d);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  const updateTaskStatus = async (taskId: number, status: string) => {
    try {
      await apiFetch(`/implement/${engId}/roadmap/${taskId}/status`, token, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to update", description: err.message, variant: "destructive" });
    }
  };

  const raiseIssue = async () => {
    if (!issueForm.title.trim()) return;
    setSavingIssue(true);
    try {
      await apiFetch(`/implement/${engId}/issues`, token, {
        method: "POST",
        body: JSON.stringify(issueForm),
      });
      toast({ title: "Issue raised", description: "Your consultant has been notified." });
      setShowIssue(false);
      setIssueForm({ title: "", description: "", severity: "medium", category: "process" });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to raise issue", description: err.message, variant: "destructive" });
    } finally { setSavingIssue(false); }
  };

  const roadmap = data?.roadmap ?? [];
  const issues = data?.issues ?? [];
  const progress = data?.progress ?? 0;
  const complete = data?.complete ?? 0;
  const inProgress = data?.inProgress ?? 0;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="implement">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="implement">
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 7: Implement</h1>
            <p className="text-muted-foreground mt-1">
              Track your implementation progress. Update tasks as you complete them and raise issues if you hit obstacles.
            </p>
          </div>
          <Button variant="outline" onClick={() => setShowIssue(true)} className="shrink-0">
            <AlertCircle className="h-4 w-4 mr-2" /> Raise Issue
          </Button>
        </div>

        {roadmap.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <Rocket className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p className="font-semibold text-lg mb-2">No implementation plan yet</p>
              <p className="text-sm">Complete the Plan phase to generate your implementation roadmap.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {/* Progress */}
            <Card>
              <CardContent className="pt-4">
                <div className="flex justify-between text-sm mb-2">
                  <span className="font-medium">{complete} of {roadmap.length} tasks complete</span>
                  <span className="text-muted-foreground">{inProgress} in progress</span>
                </div>
                <Progress value={progress} className="h-2.5" />
                <p className="text-xs text-muted-foreground mt-1">{progress}% complete</p>
              </CardContent>
            </Card>

            {/* Tasks */}
            <Card>
              <CardHeader>
                <CardTitle>Implementation Tasks</CardTitle>
                <CardDescription>Click a task to update its status</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {roadmap.map((item: any) => (
                  <div key={item.id} className="flex gap-3 items-start p-3 border rounded-lg">
                    <button
                      onClick={() => {
                        const next = item.status === "planned" ? "in_progress" : item.status === "in_progress" ? "complete" : "planned";
                        updateTaskStatus(item.id, next);
                      }}
                      className="shrink-0 mt-0.5 hover:opacity-70 transition-opacity"
                    >
                      {item.status === "complete"
                        ? <CheckCircle2 className="h-5 w-5 text-green-500" />
                        : item.status === "in_progress"
                        ? <Clock className="h-5 w-5 text-blue-500" />
                        : <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30 hover:border-primary transition-colors" />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-2 flex-wrap">
                        <p className={cn("font-medium", item.status === "complete" && "line-through text-muted-foreground")}>
                          {item.title}
                        </p>
                        <span className={cn("text-xs px-2 py-0.5 rounded-full capitalize", STATUS_COLORS[item.status] ?? "bg-gray-100")}>
                          {item.status?.replace("_", " ")}
                        </span>
                      </div>
                      {item.description && <p className="text-sm text-muted-foreground mt-1">{item.description}</p>}
                      <div className="flex gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                        {item.owner && <span>Owner: {item.owner}</span>}
                        {item.targetDate && <span>Target: {new Date(item.targetDate).toLocaleDateString()}</span>}
                      </div>
                    </div>
                    <Select value={item.status} onValueChange={v => updateTaskStatus(item.id, v)}>
                      <SelectTrigger className="w-32 h-7 text-xs shrink-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="planned">Planned</SelectItem>
                        <SelectItem value="in_progress">In Progress</SelectItem>
                        <SelectItem value="complete">Complete</SelectItem>
                        <SelectItem value="blocked">Blocked</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Issues */}
            {issues.length > 0 && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="flex items-center gap-2"><AlertCircle className="h-5 w-5 text-amber-500" /> Issues</CardTitle>
                    <CardDescription>{issues.length} issue{issues.length !== 1 ? "s" : ""} raised</CardDescription>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setShowIssue(true)}><Plus className="h-4 w-4 mr-1" /> Raise</Button>
                </CardHeader>
                <CardContent className="space-y-2">
                  {issues.map((issue: any) => (
                    <div key={issue.id} className="p-3 border rounded-lg">
                      <div className="flex items-start gap-2">
                        <div className="flex-1">
                          <p className="font-medium">{issue.title}</p>
                          {issue.description && <p className="text-sm text-muted-foreground mt-0.5">{issue.description}</p>}
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <Badge variant="outline" className="text-xs capitalize">{issue.severity}</Badge>
                          <Badge variant={issue.status === "resolved" ? "default" : "secondary"} className="text-xs capitalize">{issue.status}</Badge>
                        </div>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* Raise Issue Dialog */}
        <Dialog open={showIssue} onOpenChange={setShowIssue}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Raise an Issue</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>Issue Title *</Label>
                <Input placeholder="Brief description of the issue" value={issueForm.title} onChange={e => setIssueForm(f => ({ ...f, title: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>Details</Label>
                <Textarea placeholder="What's happening? What impact is it having?" value={issueForm.description} onChange={e => setIssueForm(f => ({ ...f, description: e.target.value }))} rows={3} className="mt-1 resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Severity</Label>
                  <Select value={issueForm.severity} onValueChange={v => setIssueForm(f => ({ ...f, severity: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="critical">Critical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Category</Label>
                  <Select value={issueForm.category} onValueChange={v => setIssueForm(f => ({ ...f, category: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="process">Process</SelectItem>
                      <SelectItem value="technology">Technology</SelectItem>
                      <SelectItem value="people">People</SelectItem>
                      <SelectItem value="resource">Resource</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowIssue(false)}>Cancel</Button>
              <Button onClick={raiseIssue} disabled={savingIssue || !issueForm.title.trim()}>
                {savingIssue ? "Raising..." : "Raise Issue"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PortalEngagementLayout>
  );
}
