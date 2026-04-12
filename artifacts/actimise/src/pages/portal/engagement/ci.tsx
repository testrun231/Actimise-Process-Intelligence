import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  RefreshCw, TrendingUp, CheckCircle2, Circle, AlertTriangle,
  Zap, Eye, Plus, Wand2, Loader2, BarChart2, ChevronRight
} from "lucide-react";
import { Link } from "wouter";

interface Props { params: { engId: string } }

interface CIItem {
  id: number;
  engagementId: number;
  title: string;
  description: string;
  category: string;
  status: string;
  priority: string;
  createdAt: string;
}

const CATEGORY_CONFIG: Record<string, { label: string; icon: React.ReactNode; colour: string }> = {
  kpi_monitoring: { label: "KPI Monitoring",    icon: <BarChart2 className="h-3.5 w-3.5" />, colour: "bg-blue-100 text-blue-700 dark:text-blue-400 dark:bg-blue-900/30" },
  improvement_idea: { label: "Improvement Idea", icon: <TrendingUp className="h-3.5 w-3.5" />, colour: "bg-purple-100 text-purple-700 dark:text-purple-400 dark:bg-purple-900/30" },
  risk_flag:      { label: "Risk Flag",          icon: <AlertTriangle className="h-3.5 w-3.5" />, colour: "bg-amber-100 text-amber-700 dark:text-amber-400 dark:bg-amber-900/30" },
  quick_win:      { label: "Quick Win",          icon: <Zap className="h-3.5 w-3.5" />, colour: "bg-green-100 text-green-700 dark:text-green-400 dark:bg-green-900/30" },
};

const PRIORITY_COLOUR: Record<string, string> = {
  high:   "bg-red-100 text-red-700 dark:text-red-400 dark:bg-red-900/30",
  medium: "bg-amber-100 text-amber-700 dark:text-amber-400 dark:bg-amber-900/30",
  low:    "bg-muted text-muted-foreground",
};

const STATUS_ORDER = ["open", "in_progress", "complete"];
const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In Progress", complete: "Complete" };

export default function PortalCIPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token, user } = useAuth();
  const { toast } = useToast();
  const isConsultant = user?.role === "actimise_admin" || user?.role === "actimise_consultant";
  const isOwner = user?.role === "client_owner" || isConsultant;

  const [items, setItems] = useState<CIItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [addTitle, setAddTitle] = useState("");
  const [addDesc, setAddDesc] = useState("");
  const [addCategory, setAddCategory] = useState("improvement_idea");
  const [addPriority, setAddPriority] = useState("medium");
  const [adding, setAdding] = useState(false);

  const load = async () => {
    try {
      const data = await apiFetch<CIItem[]>(`/engagements/${engId}/ci-items`, token);
      setItems(data);
    } catch (err: any) {
      toast({ title: "Failed to load", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [engId]);

  const handleStatusChange = async (id: number, status: string) => {
    try {
      const updated = await apiFetch<CIItem>(`/ci-items/${id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setItems(prev => prev.map(i => i.id === id ? updated : i));
    } catch (err: any) {
      toast({ title: "Failed to update", description: err.message, variant: "destructive" });
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const generated = await apiFetch<CIItem[]>(`/engagements/${engId}/ci-items/generate`, token, { method: "POST" });
      setItems(prev => [...prev, ...generated]);
      toast({ title: `${generated.length} items generated`, description: "AI has created your continuous improvement agenda." });
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally {
      setGenerating(false);
    }
  };

  const handleAdd = async () => {
    if (!addTitle.trim() || !addDesc.trim()) return;
    setAdding(true);
    try {
      const item = await apiFetch<CIItem>(`/engagements/${engId}/ci-items`, token, {
        method: "POST",
        body: JSON.stringify({ title: addTitle.trim(), description: addDesc.trim(), category: addCategory, priority: addPriority }),
      });
      setItems(prev => [...prev, item]);
      setShowAdd(false);
      setAddTitle(""); setAddDesc("");
      toast({ title: "Item added" });
    } catch (err: any) {
      toast({ title: "Failed to add", description: err.message, variant: "destructive" });
    } finally {
      setAdding(false);
    }
  };

  const open = items.filter(i => i.status === "open");
  const inProgress = items.filter(i => i.status === "in_progress");
  const complete = items.filter(i => i.status === "complete");

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="ci">
      <div className="space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Continuous Improvement</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Your 6-month improvement agenda — track progress and add new ideas as your process evolves.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isConsultant && (
              <Button variant="outline" onClick={handleGenerate} disabled={generating} className="gap-2">
                {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                {generating ? "Generating..." : "Generate AI Agenda"}
              </Button>
            )}
            {isOwner && (
              <Button onClick={() => setShowAdd(true)} className="gap-2">
                <Plus className="h-4 w-4" />Add Item
              </Button>
            )}
          </div>
        </div>

        {/* Summary pills */}
        {!loading && items.length > 0 && (
          <div className="flex gap-3 flex-wrap">
            {[
              { label: "Open", count: open.length, colour: "bg-muted" },
              { label: "In Progress", count: inProgress.length, colour: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" },
              { label: "Complete", count: complete.length, colour: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300" },
            ].map(s => (
              <div key={s.label} className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium", s.colour)}>
                <span>{s.count}</span><span>{s.label}</span>
              </div>
            ))}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-24" />)}
          </div>
        ) : items.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center space-y-4">
              <TrendingUp className="h-10 w-10 text-muted-foreground mx-auto" />
              <div>
                <p className="font-medium">No improvement items yet</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {isConsultant ? "Generate an AI improvement agenda or add items manually." : "Your consultant will generate your improvement agenda shortly."}
                </p>
              </div>
              {isConsultant && (
                <Button onClick={handleGenerate} disabled={generating} className="gap-2">
                  <Wand2 className="h-4 w-4" />{generating ? "Generating..." : "Generate AI Agenda"}
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {items.sort((a, b) => {
              const si = STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
              if (si !== 0) return si;
              const pi = ["high","medium","low"].indexOf(a.priority) - ["high","medium","low"].indexOf(b.priority);
              return pi;
            }).map(item => {
              const cat = CATEGORY_CONFIG[item.category] ?? CATEGORY_CONFIG.improvement_idea;
              const isComplete = item.status === "complete";
              return (
                <Card key={item.id} className={cn(isComplete && "opacity-60")}>
                  <CardContent className="py-4 flex items-start gap-4">
                    <button
                      onClick={() => isOwner ? handleStatusChange(item.id, item.status === "complete" ? "open" : item.status === "in_progress" ? "complete" : "in_progress") : undefined}
                      className={cn("mt-0.5 shrink-0", isOwner && "hover:opacity-70 transition-opacity")}
                      disabled={!isOwner}
                    >
                      {isComplete
                        ? <CheckCircle2 className="h-5 w-5 text-green-600" />
                        : item.status === "in_progress"
                        ? <Circle className="h-5 w-5 text-amber-500" />
                        : <Circle className="h-5 w-5 text-muted-foreground" />}
                    </button>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className={cn("font-medium text-sm leading-snug", isComplete && "line-through text-muted-foreground")}>{item.title}</p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge className={cn("text-xs border-0 gap-1", cat.colour)}>
                            {cat.icon}{cat.label}
                          </Badge>
                          <Badge className={cn("text-xs border-0", PRIORITY_COLOUR[item.priority])}>
                            {item.priority}
                          </Badge>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">{item.description}</p>
                      {isOwner && item.status !== "complete" && (
                        <div className="flex items-center gap-2 pt-1">
                          <Select value={item.status} onValueChange={v => handleStatusChange(item.id, v)}>
                            <SelectTrigger className="h-6 text-xs w-32">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {STATUS_ORDER.map(s => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* CTA */}
        <Card className="bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20">
          <CardContent className="py-6 flex items-center justify-between gap-4">
            <div>
              <p className="font-semibold">Ready for your next process improvement?</p>
              <p className="text-sm text-muted-foreground mt-0.5">Start a new engagement to tackle another area of your organisation.</p>
            </div>
            <Link href="/start">
              <Button className="gap-2 shrink-0">
                Start New Engagement <ChevronRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Add Item Dialog */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Improvement Item</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>Title</Label>
              <Input className="mt-1.5" value={addTitle} onChange={e => setAddTitle(e.target.value)} placeholder="e.g. Monitor invoice cycle time weekly" />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea className="mt-1.5" rows={3} value={addDesc} onChange={e => setAddDesc(e.target.value)} placeholder="Describe the improvement item..." />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Category</Label>
                <Select value={addCategory} onValueChange={setAddCategory}>
                  <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="kpi_monitoring">KPI Monitoring</SelectItem>
                    <SelectItem value="improvement_idea">Improvement Idea</SelectItem>
                    <SelectItem value="risk_flag">Risk Flag</SelectItem>
                    <SelectItem value="quick_win">Quick Win</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Priority</Label>
                <Select value={addPriority} onValueChange={setAddPriority}>
                  <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={handleAdd} disabled={adding || !addTitle.trim() || !addDesc.trim()}>
              {adding ? "Adding..." : "Add Item"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PortalEngagementLayout>
  );
}
