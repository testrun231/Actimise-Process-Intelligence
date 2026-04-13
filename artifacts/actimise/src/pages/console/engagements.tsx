import { useState, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Plus, Search, Briefcase, Users, Link2, ChevronRight, Loader2,
  UserPlus, X, Building2, Layers, Shield, UserCheck, Eye, GitMerge,
  Mail, Copy, CheckCheck, ExternalLink, Lock
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const PHASE_NAMES = ["", "Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];
const PHASE_COLORS = ["", "bg-slate-100 dark:bg-muted/50", "bg-blue-100", "bg-amber-100", "bg-violet-100", "bg-green-100", "bg-orange-100", "bg-rose-100", "bg-emerald-100"];

function engHealth(eng: { status: string; updatedAt: string }): { dot: string; label: string } | null {
  if (eng.status !== "active") return null;
  const days = (Date.now() - new Date(eng.updatedAt).getTime()) / 86400000;
  if (days <= 14) return { dot: "bg-green-500", label: "On track — active within the last 14 days" };
  if (days <= 21) return { dot: "bg-amber-400", label: `Needs attention — no activity for ${Math.round(days)} days` };
  return { dot: "bg-red-500", label: `At risk — no activity for ${Math.round(days)} days` };
}

const STATUS_COLORS: Record<string, string> = {
  active: "bg-green-100 text-green-800 dark:text-green-300",
  complete: "bg-blue-100 text-blue-800 dark:text-blue-300",
  paused: "bg-amber-100 text-amber-800 dark:text-amber-300",
  cancelled: "bg-red-100 dark:bg-red-500/15 text-red-800 dark:text-red-300",
};

const ROLE_ICONS: Record<string, any> = {
  actimise_admin: Shield, actimise_consultant: UserCheck, client_owner: Building2, client_viewer: Eye,
};
const ROLE_COLORS: Record<string, string> = {
  actimise_admin: "bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-400", actimise_consultant: "bg-blue-100 text-blue-700 dark:text-blue-400",
  client_owner: "bg-green-100 text-green-700 dark:text-green-400", client_viewer: "bg-slate-100 dark:bg-muted/50 text-slate-600",
};
const ACCESS_ROLE_OPTIONS = [
  { value: "lead_consultant", label: "Lead Consultant" },
  { value: "consultant", label: "Consultant" },
  { value: "client_owner", label: "Client Owner" },
  { value: "client_viewer", label: "Client Viewer" },
];

interface EngagementListItem {
  id: number; title: string; description: string | null; status: string;
  currentPhase: number; organisationId: number; organisationName: string | null;
  leadConsultantId: number | null; leadConsultantName: string | null;
  parentEngagementId: number | null; subEngagementCount: number; accessUserCount: number;
  clientCanAdvancePhase: boolean;
  createdAt: string; updatedAt: string;
}

interface AccessUser {
  id: number; name: string; email: string; role: string; accessRole: string;
}

interface AllUser {
  id: number; name: string; email: string; role: string; organisationId: number | null;
}

export default function EngagementsPage() {
  const [, setLocation] = useLocation();
  const { token } = useAuth();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [orgFilter, setOrgFilter] = useState("all");
  const [leadFilter, setLeadFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"all" | "parent">("all");

  const [engagements, setEngagements] = useState<EngagementListItem[]>([]);
  const [allUsers, setAllUsers] = useState<AllUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [managingEng, setManagingEng] = useState<EngagementListItem | null>(null);
  const [accessUsers, setAccessUsers] = useState<AccessUser[]>([]);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [addingUser, setAddingUser] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState("none");
  const [selectedAccessRole, setSelectedAccessRole] = useState("consultant");
  const [removingUserId, setRemovingUserId] = useState<number | null>(null);

  // Invite by email
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("client_owner");
  const [sendingInvite, setSendingInvite] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [updatingPhaseControl, setUpdatingPhaseControl] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [engs, users] = await Promise.all([
        apiFetch<EngagementListItem[]>("/engagements", token),
        apiFetch<AllUser[]>("/users", token),
      ]);
      setEngagements(engs);
      setAllUsers(users);
    } catch (err: any) {
      toast({ title: "Failed to load", description: err.message, variant: "destructive" });
    } finally { setLoading(false); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const loadAccess = async (engId: number) => {
    setLoadingAccess(true);
    try {
      const users = await apiFetch<AccessUser[]>(`/engagements/${engId}/access`, token);
      setAccessUsers(users);
    } catch { /* silent */ } finally { setLoadingAccess(false); }
  };

  const openManage = (eng: EngagementListItem) => {
    setManagingEng(eng); setAccessUsers([]);
    setSelectedUserId("none"); setSelectedAccessRole("consultant");
    setInviteEmail(""); setInviteLink(null); setCopied(false);
    loadAccess(eng.id);
  };

  const handleTogglePhaseControlInline = async (eng: EngagementListItem, value: boolean) => {
    try {
      const updated = await apiFetch<EngagementListItem>(`/engagements/${eng.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ clientCanAdvancePhase: value }),
      });
      setEngagements(prev => prev.map(e => e.id === eng.id ? { ...e, clientCanAdvancePhase: updated.clientCanAdvancePhase } : e));
      toast({ title: value ? "Self-advance on" : "Admin review on", description: value ? "Client can advance phases independently." : "Client will require admin approval to advance." });
    } catch (err: any) {
      toast({ title: "Failed to update", description: err.message, variant: "destructive" });
    }
  };

  const handleTogglePhaseControl = async (value: boolean) => {
    if (!managingEng) return;
    setUpdatingPhaseControl(true);
    try {
      const updated = await apiFetch<EngagementListItem>(`/engagements/${managingEng.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ clientCanAdvancePhase: value }),
      });
      setManagingEng(updated);
      setEngagements(prev => prev.map(e => e.id === managingEng.id ? { ...e, clientCanAdvancePhase: updated.clientCanAdvancePhase } : e));
      toast({ title: value ? "Client self-advance enabled" : "Consultant sign-off required", description: value ? "Clients can now advance phases themselves." : "Phase advancement now requires your sign-off." });
    } catch (err: any) {
      toast({ title: "Failed to update setting", description: err.message, variant: "destructive" });
    } finally { setUpdatingPhaseControl(false); }
  };

  const handleSendInvite = async () => {
    if (!managingEng || !inviteEmail.trim()) return;
    setSendingInvite(true);
    try {
      const result = await apiFetch<any>("/invitations", token, {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole, engagementId: managingEng.id }),
      });
      const fullUrl = `${window.location.origin}${result.inviteUrl}`;
      setInviteLink(fullUrl);
      setInviteEmail("");
      toast({ title: "Invite link generated", description: "Share this link with the client to give them access." });
    } catch (err: any) {
      toast({ title: "Failed to create invite", description: err.message, variant: "destructive" });
    } finally { setSendingInvite(false); }
  };

  const copyInviteLink = () => {
    if (!inviteLink) return;
    navigator.clipboard.writeText(inviteLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAddUser = async () => {
    if (!managingEng || selectedUserId === "none") return;
    setAddingUser(true);
    try {
      await apiFetch(`/engagements/${managingEng.id}/access`, token, {
        method: "POST",
        body: JSON.stringify({ userId: parseInt(selectedUserId, 10), role: selectedAccessRole }),
      });
      await loadAccess(managingEng.id);
      setSelectedUserId("none");
      setEngagements(prev => prev.map(e => e.id === managingEng.id ? { ...e, accessUserCount: e.accessUserCount + 1 } : e));
      toast({ title: "User added to engagement" });
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setAddingUser(false); }
  };

  const handleRemoveUser = async (userId: number) => {
    if (!managingEng) return;
    setRemovingUserId(userId);
    try {
      await apiFetch(`/engagements/${managingEng.id}/access/${userId}`, token, { method: "DELETE" });
      setAccessUsers(prev => prev.filter(u => u.id !== userId));
      setEngagements(prev => prev.map(e => e.id === managingEng.id ? { ...e, accessUserCount: Math.max(0, e.accessUserCount - 1) } : e));
      toast({ title: "User removed" });
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally { setRemovingUserId(null); }
  };

  const parentEngagements = engagements.filter(e => !e.parentEngagementId);
  const subEngagements = engagements.filter(e => !!e.parentEngagementId);
  const displayList = viewMode === "parent" ? parentEngagements : engagements;

  const filtered = displayList.filter(e => {
    const matchSearch = !search || e.title.toLowerCase().includes(search.toLowerCase()) || (e.organisationName ?? "").toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "all"
      || e.status === statusFilter
      || (statusFilter === "not_started" && e.currentPhase <= 1 && e.status === "active");
    const matchOrg = orgFilter === "all" || (e.organisationName ?? "") === orgFilter;
    const matchLead = leadFilter === "all" || (e.leadConsultantName ?? "None") === leadFilter;
    return matchSearch && matchStatus && matchOrg && matchLead;
  });

  const uniqueOrgs = Array.from(new Set(engagements.map(e => e.organisationName ?? "").filter(Boolean))).sort();
  const uniqueLeads = Array.from(new Set(engagements.map(e => e.leadConsultantName ?? "None"))).sort();

  const usersNotYetAdded = allUsers.filter(u => !accessUsers.find(a => a.id === u.id));
  const totalActive = engagements.filter(e => e.status === "active").length;
  const totalComplete = engagements.filter(e => e.status === "complete").length;

  return (
    <ConsoleLayout title="Engagements">
      <div className="space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold">Engagements</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {engagements.length} total · {totalActive} active · {totalComplete} complete · {subEngagements.length} sub-engagements
            </p>
          </div>
          <Button onClick={() => setLocation("/console/engagements/new")} className="gap-2 shrink-0">
            <Plus className="h-4 w-4" />New Engagement
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by title or organisation..." className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="not_started">Not Started</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="paused">Paused</SelectItem>
              <SelectItem value="complete">Complete</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
          {uniqueOrgs.length > 1 && (
            <Select value={orgFilter} onValueChange={setOrgFilter}>
              <SelectTrigger className="w-full sm:w-44">
                <Building2 className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                <SelectValue placeholder="All Orgs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Organisations</SelectItem>
                {uniqueOrgs.map(org => <SelectItem key={org} value={org}>{org}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          {uniqueLeads.length > 1 && (
            <Select value={leadFilter} onValueChange={setLeadFilter}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="All Leads" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Lead Consultants</SelectItem>
                {uniqueLeads.map(lead => <SelectItem key={lead} value={lead}>{lead}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <div className="flex gap-1 border rounded-lg p-1 bg-muted/20 shrink-0">
            <button type="button" onClick={() => setViewMode("all")} className={cn("px-3 py-1 text-xs rounded-md font-medium transition-colors", viewMode === "all" ? "bg-white dark:bg-card shadow-sm" : "text-muted-foreground")}>
              All ({engagements.length})
            </button>
            <button type="button" onClick={() => setViewMode("parent")} className={cn("px-3 py-1 text-xs rounded-md font-medium transition-colors", viewMode === "parent" ? "bg-white dark:bg-card shadow-sm" : "text-muted-foreground")}>
              Top-level ({parentEngagements.length})
            </button>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
            <Briefcase className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p className="font-medium">{search || statusFilter !== "all" ? "No matching engagements" : "No engagements yet"}</p>
            {!search && statusFilter === "all" && (
              <Button className="mt-4 gap-2" onClick={() => setLocation("/console/engagements/new")}>
                <Plus className="h-4 w-4" />Create First Engagement
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map(eng => {
              const children = subEngagements.filter(s => s.parentEngagementId === eng.id);
              const parentTitle = eng.parentEngagementId ? engagements.find(e => e.id === eng.parentEngagementId)?.title : null;
              return (
                <Card key={eng.id} className="group hover:shadow-md transition-all cursor-pointer" onClick={() => setLocation(`/console/engagement/${eng.id}/discovery`)}>
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div className={cn("h-10 w-10 rounded-lg flex items-center justify-center text-sm font-bold shrink-0 mt-0.5", PHASE_COLORS[eng.currentPhase] ?? "bg-slate-100 dark:bg-muted/50")}>
                        {eng.currentPhase}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {eng.parentEngagementId && <Layers className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                              <h3 className="font-semibold truncate">{eng.title}</h3>
                              <Badge className={cn("text-xs border-0 shrink-0", STATUS_COLORS[eng.status] ?? "bg-gray-100 text-gray-700")}>{eng.status}</Badge>
                              {(() => { const h = engHealth(eng); return h ? <div title={h.label} className={cn("h-2 w-2 rounded-full shrink-0 cursor-help", h.dot)} /> : null; })()}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 text-sm text-muted-foreground flex-wrap">
                              <span className="flex items-center gap-1"><Building2 className="h-3 w-3" />{eng.organisationName ?? "No org"}</span>
                              {parentTitle && (
                                <span className="flex items-center gap-1 text-xs bg-violet-50 text-violet-700 px-2 py-0.5 rounded">
                                  <GitMerge className="h-3 w-3" />Part of: {parentTitle}
                                </span>
                              )}
                              {eng.leadConsultantName && <span className="hidden sm:inline text-xs">Lead: {eng.leadConsultantName}</span>}
                              {eng.description && <span className="hidden md:inline truncate max-w-40 text-xs">· {eng.description}</span>}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0" onClick={e => e.stopPropagation()}>
                            <span className="text-xs font-medium text-muted-foreground hidden sm:block">{PHASE_NAMES[eng.currentPhase]}</span>
                            {eng.accessUserCount > 0 && (
                              <div className="flex -space-x-1">
                                {Array.from({ length: Math.min(eng.accessUserCount, 3) }).map((_, i) => (
                                  <div key={i} className="h-6 w-6 rounded-full bg-primary/20 border-2 border-white flex items-center justify-center text-xs font-semibold text-primary">{i + 1}</div>
                                ))}
                                {eng.accessUserCount > 3 && (
                                  <div className="h-6 w-6 rounded-full bg-muted border-2 border-white flex items-center justify-center text-xs text-muted-foreground">+{eng.accessUserCount - 3}</div>
                                )}
                              </div>
                            )}
                            {eng.subEngagementCount > 0 && (
                              <Badge variant="outline" className="text-xs gap-1 hidden sm:flex">
                                <Layers className="h-3 w-3" />{eng.subEngagementCount}
                              </Badge>
                            )}
                            {/* Admin review inline toggle */}
                            <button
                              type="button"
                              title={eng.clientCanAdvancePhase ? "Admin review off — click to require admin sign-off" : "Admin review on — click to allow client to self-advance"}
                              onClick={() => handleTogglePhaseControlInline(eng, !eng.clientCanAdvancePhase)}
                              className={cn(
                                "h-7 px-2 text-xs flex items-center gap-1 rounded border transition-colors",
                                eng.clientCanAdvancePhase
                                  ? "border-muted text-muted-foreground hover:border-amber-300 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-500/10 opacity-0 group-hover:opacity-100"
                                  : "border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-500/20"
                              )}
                            >
                              <Lock className="h-3 w-3" />
                              <span className="hidden sm:inline">{eng.clientCanAdvancePhase ? "Review off" : "Review on"}</span>
                            </button>
                            <button type="button" onClick={() => openManage(eng)} className="h-7 px-2 text-xs flex items-center gap-1 rounded border hover:bg-muted text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
                              <UserPlus className="h-3.5 w-3.5" />Users
                            </button>
                            <button type="button" onClick={() => setLocation(`/console/engagements/new?parent=${eng.id}`)} className="h-7 px-2 text-xs flex items-center gap-1 rounded border hover:bg-muted text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
                              <Link2 className="h-3.5 w-3.5" />Sub
                            </button>
                            <ChevronRight className="h-4 w-4 text-muted-foreground/40" />
                          </div>
                        </div>
                        {children.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {children.map(c => (
                              <button key={c.id} type="button" onClick={e => { e.stopPropagation(); setLocation(`/console/engagement/${c.id}/discovery`); }} className={cn("flex items-center gap-1.5 text-xs px-2 py-1 rounded-md border hover:shadow-sm transition-shadow", PHASE_COLORS[c.currentPhase] ?? "bg-slate-50 dark:bg-muted/30")}>
                                <Layers className="h-3 w-3" />{c.title} <span className="opacity-60">(Phase {c.currentPhase})</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Manage Access Dialog ──────────────────────────────────────────── */}
      <Dialog open={!!managingEng} onOpenChange={open => { if (!open) setManagingEng(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-primary" />Manage Access</DialogTitle>
            <DialogDescription>Control who can see and work on <strong>{managingEng?.title}</strong>. Client users added here will see this engagement in their portal.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-52 overflow-y-auto">
            {loadingAccess ? (
              <div className="flex items-center justify-center py-4"><Loader2 className="h-5 w-5 animate-spin" /></div>
            ) : accessUsers.length === 0 ? (
              <div className="text-center py-4 text-sm text-muted-foreground border-2 border-dashed rounded-lg">
                <Users className="h-6 w-6 mx-auto mb-1 opacity-30" />No users assigned yet
              </div>
            ) : accessUsers.map(u => (
              <div key={u.id} className="flex items-center justify-between p-2.5 border rounded-lg hover:bg-muted/30">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={cn("h-8 w-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0", ROLE_COLORS[u.role] ?? "bg-slate-100 dark:bg-muted/50 text-slate-600")}>
                    {u.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{u.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="outline" className="text-xs">{u.accessRole.replace(/_/g, " ")}</Badge>
                  <button type="button" onClick={() => handleRemoveUser(u.id)} disabled={removingUserId === u.id} className="h-6 w-6 flex items-center justify-center rounded hover:bg-red-100 dark:bg-red-500/15 text-red-500 disabled:opacity-50">
                    {removingUserId === u.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
          {/* Invite by email */}
          <div className="border-t pt-3 space-y-2">
            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" />Invite a new client by email</p>
            <div className="flex gap-2">
              <Input
                type="email"
                placeholder="client@company.com"
                value={inviteEmail}
                onChange={e => setInviteEmail(e.target.value)}
                className="flex-1 text-sm h-9"
                onKeyDown={e => e.key === "Enter" && handleSendInvite()}
              />
              <Select value={inviteRole} onValueChange={setInviteRole}>
                <SelectTrigger className="w-36 text-sm h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="client_owner">Client Owner</SelectItem>
                  <SelectItem value="client_viewer">Client Viewer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="button" onClick={handleSendInvite} disabled={sendingInvite || !inviteEmail.trim()} className="w-full gap-2" size="sm" variant="secondary">
              {sendingInvite ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Generating...</> : <><Link2 className="h-3.5 w-3.5" />Generate Invite Link</>}
            </Button>
            {inviteLink && (
              <div className="bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 rounded-lg p-2.5 space-y-1.5">
                <p className="text-xs font-medium text-green-800 dark:text-green-300">Invite link ready — share this with the client:</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs bg-white dark:bg-card border rounded px-2 py-1 text-green-900 dark:text-green-200 truncate">{inviteLink}</code>
                  <button type="button" onClick={copyInviteLink} className="h-7 w-7 flex items-center justify-center rounded border bg-white dark:bg-card hover:bg-green-50 dark:hover:bg-green-500/10 dark:bg-green-500/10 text-green-700 dark:text-green-400 shrink-0">
                    {copied ? <CheckCheck className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <p className="text-xs text-green-700 dark:text-green-400">The client will set up their password when they click this link. Access is granted automatically.</p>
              </div>
            )}
          </div>

          {/* Add existing user */}
          <div className="border-t pt-3 space-y-2">
            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5"><UserPlus className="h-3.5 w-3.5" />Add an existing user</p>
            <div className="flex gap-2">
              <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                <SelectTrigger className="flex-1 text-sm h-9"><SelectValue placeholder="Select user..." /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Select user —</SelectItem>
                  {usersNotYetAdded.map(u => <SelectItem key={u.id} value={String(u.id)}>{u.name} ({u.email})</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={selectedAccessRole} onValueChange={setSelectedAccessRole}>
                <SelectTrigger className="w-36 text-sm h-9"><SelectValue /></SelectTrigger>
                <SelectContent>{ACCESS_ROLE_OPTIONS.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Button type="button" onClick={handleAddUser} disabled={addingUser || selectedUserId === "none"} className="w-full gap-2" size="sm">
              {addingUser ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Adding...</> : <><UserPlus className="h-3.5 w-3.5" />Add to Engagement</>}
            </Button>
          </div>
          <div className="bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded p-2.5 text-xs text-blue-800 dark:text-blue-300">
            <strong>Roles:</strong> Lead Consultant / Consultant = full access · Client Owner = portal + approvals · Client Viewer = read-only portal
          </div>

          {/* Phase advancement control */}
          <div className="border-t pt-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="mt-0.5 h-7 w-7 rounded-full bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center shrink-0">
                  <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                </div>
                <div>
                  <p className="text-xs font-medium leading-tight">Client self-advance phases</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    {managingEng?.clientCanAdvancePhase
                      ? "Clients can advance phases without your sign-off."
                      : "Phase advancement requires your sign-off. Clients see an 'awaiting consultant' message."}
                  </p>
                </div>
              </div>
              <Switch
                checked={managingEng?.clientCanAdvancePhase ?? true}
                onCheckedChange={handleTogglePhaseControl}
                disabled={updatingPhaseControl}
                className="shrink-0 mt-0.5"
              />
            </div>
          </div>

          <DialogFooter><Button type="button" variant="ghost" onClick={() => setManagingEng(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </ConsoleLayout>
  );
}
