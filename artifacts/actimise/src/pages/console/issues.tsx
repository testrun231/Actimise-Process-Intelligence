import { useState, useEffect } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  AlertTriangle, Search, Loader2, CheckCircle2, Clock, ChevronDown,
  Building2, User, Calendar, MessageSquare, Filter, RefreshCw, Eye
} from "lucide-react";
import { cn } from "@/lib/utils";

interface IssueItem {
  id: number;
  engagementId: number;
  engagementTitle: string | null;
  raisedByName: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  resolution: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

const PRIORITY_CONFIG: Record<string, { label: string; color: string; dot: string }> = {
  low: { label: "Low", color: "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300", dot: "bg-slate-400" },
  medium: { label: "Medium", color: "bg-amber-100 text-amber-700 dark:text-amber-400", dot: "bg-amber-400" },
  high: { label: "High", color: "bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-400", dot: "bg-red-50 dark:bg-red-500/100" },
};

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: any }> = {
  open: { label: "Open", color: "bg-blue-100 text-blue-700 dark:text-blue-400", icon: Clock },
  in_progress: { label: "In Progress", color: "bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300", icon: RefreshCw },
  resolved: { label: "Resolved", color: "bg-green-100 text-green-700 dark:text-green-400", icon: CheckCircle2 },
};

export default function IssuesPage() {
  const { token } = useAuth();
  const { toast } = useToast();

  const [issues, setIssues] = useState<IssueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");

  const [viewIssue, setViewIssue] = useState<IssueItem | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [resolution, setResolution] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<IssueItem[]>("/issues", token);
      setIssues(data);
    } catch (err: any) {
      toast({ title: "Failed to load issues", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = issues.filter(i => {
    const matchSearch = !search ||
      i.title.toLowerCase().includes(search.toLowerCase()) ||
      i.raisedByName.toLowerCase().includes(search.toLowerCase()) ||
      (i.engagementTitle ?? "").toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "all" || i.status === statusFilter;
    const matchPriority = priorityFilter === "all" || i.priority === priorityFilter;
    return matchSearch && matchStatus && matchPriority;
  });

  const handleUpdateStatus = async (issue: IssueItem, newStatus: string) => {
    setUpdatingId(issue.id);
    try {
      const body: any = { status: newStatus };
      if (newStatus === "resolved" && resolution.trim()) body.resolution = resolution.trim();
      const updated = await apiFetch<IssueItem>(`/issues/${issue.id}`, token, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setIssues(prev => prev.map(i => i.id === updated.id ? { ...i, ...updated } : i));
      if (viewIssue?.id === issue.id) setViewIssue({ ...viewIssue, ...updated });
      toast({ title: `Issue ${newStatus === "resolved" ? "resolved" : "updated"}` });
      if (newStatus === "resolved") setResolution("");
    } catch (err: any) {
      toast({ title: "Failed to update issue", description: err.message, variant: "destructive" });
    } finally {
      setUpdatingId(null);
    }
  };

  const openCount = issues.filter(i => i.status === "open").length;
  const inProgressCount = issues.filter(i => i.status === "in_progress").length;
  const resolvedCount = issues.filter(i => i.status === "resolved").length;
  const highPriorityCount = issues.filter(i => i.priority === "high" && i.status !== "resolved").length;

  return (
    <ConsoleLayout title="Issues">
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Client Issues</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Track and resolve issues raised by clients across all engagements.</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Open", count: openCount, color: "bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400", dotColor: "bg-blue-50 dark:bg-blue-500/100" },
            { label: "In Progress", count: inProgressCount, color: "bg-violet-50 text-violet-700", dotColor: "bg-violet-500" },
            { label: "Resolved", count: resolvedCount, color: "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400", dotColor: "bg-green-50 dark:bg-green-500/100" },
            { label: "High Priority Open", count: highPriorityCount, color: "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400", dotColor: "bg-red-50 dark:bg-red-500/100" },
          ].map(stat => (
            <Card key={stat.label} className="border-0 shadow-none bg-muted/40">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-3">
                  <div className={cn("h-9 w-9 rounded-lg flex items-center justify-center", stat.color)}>
                    <span className="text-lg font-bold">{stat.count}</span>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">{stat.label}</p>
                    <div className="flex items-center gap-1 mt-0.5">
                      <div className={cn("h-2 w-2 rounded-full", stat.dotColor)} />
                      <span className="text-xs font-medium">{stat.count === 1 ? "issue" : "issues"}</span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by title, person, or engagement..."
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-36">
              <Filter className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="resolved">Resolved</SelectItem>
            </SelectContent>
          </Select>
          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="w-full sm:w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priorities</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="low">Low</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={load} title="Refresh">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>

        {/* Issues list */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 border-2 border-dashed rounded-xl text-muted-foreground">
            <MessageSquare className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium text-lg">{issues.length === 0 ? "No issues raised yet" : "No matching issues"}</p>
            <p className="text-sm mt-1">{issues.length === 0 ? "Client issues will appear here when raised from the portal." : "Try adjusting your filters."}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map(issue => {
              const pConfig = PRIORITY_CONFIG[issue.priority] ?? PRIORITY_CONFIG.medium;
              const sConfig = STATUS_CONFIG[issue.status] ?? STATUS_CONFIG.open;
              const SIcon = sConfig.icon;
              return (
                <Card key={issue.id} className="group hover:shadow-sm transition-all">
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div className={cn("h-2.5 w-2.5 rounded-full mt-2 shrink-0", pConfig.dot)} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-semibold text-sm truncate">{issue.title}</p>
                              <Badge className={cn("text-xs border-0 gap-1", sConfig.color)}>
                                <SIcon className="h-3 w-3" />{sConfig.label}
                              </Badge>
                              <Badge className={cn("text-xs border-0", pConfig.color)}>{pConfig.label}</Badge>
                            </div>
                            <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                              <span className="flex items-center gap-1">
                                <Building2 className="h-3 w-3" />{issue.engagementTitle ?? "Unknown Engagement"}
                              </span>
                              <span className="flex items-center gap-1">
                                <User className="h-3 w-3" />{issue.raisedByName}
                              </span>
                              <span className="flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {new Date(issue.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2">{issue.description}</p>
                            {issue.status === "resolved" && issue.resolution && (
                              <p className="text-xs text-green-700 dark:text-green-400 mt-1.5 line-clamp-1 flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" />Resolution: {issue.resolution}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => { setViewIssue(issue); setResolution(issue.resolution ?? ""); }}
                              className="h-7 px-2 text-xs gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <Eye className="h-3.5 w-3.5" />View
                            </Button>
                            {issue.status !== "resolved" && (
                              <Select
                                value={issue.status}
                                onValueChange={val => handleUpdateStatus(issue, val)}
                                disabled={updatingId === issue.id}
                              >
                                <SelectTrigger className="h-7 text-xs w-32 opacity-0 group-hover:opacity-100 transition-opacity">
                                  <SelectValue />
                                  {updatingId === issue.id && <Loader2 className="h-3 w-3 animate-spin ml-1" />}
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="open">Open</SelectItem>
                                  <SelectItem value="in_progress">In Progress</SelectItem>
                                  <SelectItem value="resolved">Resolved</SelectItem>
                                </SelectContent>
                              </Select>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* ── View / Resolve Dialog ──────────────────────────────────────────── */}
      <Dialog open={!!viewIssue} onOpenChange={open => { if (!open) setViewIssue(null); }}>
        <DialogContent className="max-w-lg">
          {viewIssue && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 leading-tight">
                  <AlertTriangle className={cn("h-5 w-5 shrink-0", viewIssue.priority === "high" ? "text-red-500" : viewIssue.priority === "medium" ? "text-amber-500" : "text-slate-400")} />
                  {viewIssue.title}
                </DialogTitle>
                <DialogDescription className="space-y-1">
                  <span className="flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5" />{viewIssue.engagementTitle ?? "Unknown engagement"}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5" />Raised by {viewIssue.raisedByName} on {new Date(viewIssue.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
                  </span>
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="flex gap-2">
                  <Badge className={cn("text-xs border-0 gap-1", STATUS_CONFIG[viewIssue.status]?.color)}>
                    {STATUS_CONFIG[viewIssue.status]?.label ?? viewIssue.status}
                  </Badge>
                  <Badge className={cn("text-xs border-0", PRIORITY_CONFIG[viewIssue.priority]?.color)}>
                    {PRIORITY_CONFIG[viewIssue.priority]?.label ?? viewIssue.priority} Priority
                  </Badge>
                </div>

                <div className="p-3 bg-muted/40 rounded-lg text-sm leading-relaxed whitespace-pre-wrap">
                  {viewIssue.description}
                </div>

                {viewIssue.status === "resolved" ? (
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-green-700 dark:text-green-400 flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" />Resolved by {viewIssue.resolvedByName}
                    </p>
                    {viewIssue.resolution && (
                      <div className="p-3 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 rounded-lg text-sm text-green-900 dark:text-green-200">
                        {viewIssue.resolution}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 border-t pt-3">
                    <p className="text-sm font-medium">Resolve this issue</p>
                    <div>
                      <Label className="text-xs">Resolution note (optional)</Label>
                      <Textarea
                        value={resolution}
                        onChange={e => setResolution(e.target.value)}
                        placeholder="Describe how this was resolved or what action was taken..."
                        rows={3}
                        className="mt-1 text-sm resize-none"
                      />
                    </div>
                    <div className="flex gap-2">
                      {viewIssue.status === "open" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleUpdateStatus(viewIssue, "in_progress")}
                          disabled={updatingId === viewIssue.id}
                          className="gap-1.5"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />Mark In Progress
                        </Button>
                      )}
                      <Button
                        size="sm"
                        onClick={() => handleUpdateStatus(viewIssue, "resolved")}
                        disabled={updatingId === viewIssue.id}
                        className="gap-1.5 bg-green-600 hover:bg-green-700 text-white"
                      >
                        {updatingId === viewIssue.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        Mark Resolved
                      </Button>
                    </div>
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setViewIssue(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </ConsoleLayout>
  );
}
