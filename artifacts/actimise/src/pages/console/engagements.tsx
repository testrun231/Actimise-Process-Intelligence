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
  Mail, Copy, CheckCheck, ExternalLink, Lock, Settings2,
  CheckCircle2, SendHorizonal, AlertCircle, Info,
  Zap, BookOpen, FileText, Activity,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const PHASE_NAMES = ["", "Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];
const PHASE_COLORS = ["", "bg-slate-100 dark:bg-muted/50", "bg-blue-100", "bg-amber-100", "bg-violet-100", "bg-green-100", "bg-orange-100", "bg-rose-100", "bg-emerald-100"];

function engHealth(eng: { status: string; updatedAt: string; feedbackAvg?: number | null }): { dot: string; chip: string; label: string; showChip: boolean } | null {
  if (eng.status !== "active") return null;
  const { feedbackAvg } = eng;
  if (feedbackAvg !== null && feedbackAvg !== undefined) {
    if (feedbackAvg < 3.0) return { dot: "bg-red-500", chip: `${feedbackAvg}★`, label: `Client satisfaction at risk — ${feedbackAvg}/5`, showChip: true };
    if (feedbackAvg < 3.5) return { dot: "bg-amber-400", chip: `${feedbackAvg}★`, label: `Low satisfaction — ${feedbackAvg}/5`, showChip: true };
  }
  const days = (Date.now() - new Date(eng.updatedAt).getTime()) / 86400000;
  if (days <= 14) return { dot: "bg-green-500", chip: "", label: "On track — active within the last 14 days", showChip: false };
  if (days <= 21) return {
    dot: "bg-amber-400",
    chip: `${Math.round(days)}d stale`,
    label: `Needs attention — no activity for ${Math.round(days)} days`,
    showChip: true,
  };
  return {
    dot: "bg-red-500",
    chip: `${Math.round(days)}d stale`,
    label: `At risk — no activity for ${Math.round(days)} days`,
    showChip: true,
  };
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
  deliveryMode: string; autoReleaseEnabled: boolean;
  deliveryModeChangedAt: string | null; deliveryModePreviousValue: string | null;
  isFreeTrialEngagement: boolean;
  freeTrialEmail: string | null;
  userEmails: string | null;
  createdAt: string; updatedAt: string;
  feedbackAvg?: number | null;
}

interface ArtefactItem {
  type: string; id: number; label: string; isDraft: boolean | null;
  effectiveStatus: string; effectiveVisibility: string;
  requiresReview: boolean; autoReleaseEligible: boolean;
  release: {
    status: string; visibility: string; requiresReview: boolean; autoReleaseEligible: boolean;
    reviewedAt: string | null; releasedAt: string | null; revokedAt: string | null;
    notes: string | null;
  } | null;
}

interface DeliveryData {
  deliveryMode: string; autoReleaseEnabled: boolean;
  deliveryModeChangedAt: string | null; deliveryModePreviousValue: string | null;
  modeChangedByName: string | null;
  artefacts: ArtefactItem[];
  summary: { total: number; draft: number; reviewed: number; released: number; clientVisible: number; pendingReview: number };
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

  // Delivery settings dialog
  const [deliveryEng, setDeliveryEng] = useState<EngagementListItem | null>(null);
  const [deliveryData, setDeliveryData] = useState<DeliveryData | null>(null);
  const [loadingDelivery, setLoadingDelivery] = useState(false);
  const [updatingDelivery, setUpdatingDelivery] = useState(false);
  const [artefactActioning, setArtefactActioning] = useState<string | null>(null);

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

  const openDelivery = async (eng: EngagementListItem) => {
    setDeliveryEng(eng);
    setDeliveryData(null);
    setLoadingDelivery(true);
    try {
      const data = await apiFetch<DeliveryData>(`/engagements/${eng.id}/artefacts`, token);
      setDeliveryData(data);
    } catch (err: any) {
      toast({ title: "Failed to load delivery data", description: err.message, variant: "destructive" });
    } finally { setLoadingDelivery(false); }
  };

  const handleUpdateDeliverySettings = async (patch: { deliveryMode?: string; autoReleaseEnabled?: boolean }) => {
    if (!deliveryEng) return;
    setUpdatingDelivery(true);
    try {
      const updated = await apiFetch<EngagementListItem>(`/engagements/${deliveryEng.id}`, token, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setDeliveryEng(updated);
      setEngagements(prev => prev.map(e => e.id === deliveryEng.id ? { ...e, ...patch } : e));
      if (patch.deliveryMode) {
        toast({ title: `Mode set to ${patch.deliveryMode === "live" ? "Live" : "Reviewed"}`,
          description: patch.deliveryMode === "live"
            ? "Eligible artefacts can now auto-release to the client portal."
            : "All artefacts will stay internal until reviewed and released." });
        // Refresh artefact data after mode change
        const data = await apiFetch<DeliveryData>(`/engagements/${deliveryEng.id}/artefacts`, token);
        setDeliveryData(data);
      }
    } catch (err: any) {
      toast({ title: "Failed to update", description: err.message, variant: "destructive" });
    } finally { setUpdatingDelivery(false); }
  };

  const handleArtefactAction = async (action: "review" | "release" | "revoke", artefactType: string, artefactId: number) => {
    if (!deliveryEng) return;
    const key = `${action}:${artefactType}:${artefactId}`;
    setArtefactActioning(key);
    try {
      await apiFetch(`/engagements/${deliveryEng.id}/artefacts/${action}`, token, {
        method: "POST",
        body: JSON.stringify({ artefactType, artefactId }),
      });
      const data = await apiFetch<DeliveryData>(`/engagements/${deliveryEng.id}/artefacts`, token);
      setDeliveryData(data);
      toast({ title: action === "review" ? "Marked as reviewed" : action === "release" ? "Released to client portal" : "Revoked from client portal" });
    } catch (err: any) {
      toast({ title: "Action failed", description: err.message, variant: "destructive" });
    } finally { setArtefactActioning(null); }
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
    const q = search.toLowerCase();
    const matchSearch = !search ||
      e.title.toLowerCase().includes(q) ||
      (e.organisationName ?? "").toLowerCase().includes(q) ||
      (e.freeTrialEmail ?? "").toLowerCase().includes(q) ||
      (e.userEmails ?? "").toLowerCase().includes(q);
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
  const totalTrials = engagements.filter(e => e.isFreeTrialEngagement).length;

  const [upgradingTrial, setUpgradingTrial] = useState(false);
  const [sendingReminder, setSendingReminder] = useState(false);

  const handleUpgradeTrial = async (eng: EngagementListItem) => {
    if (!window.confirm(`Upgrade "${eng.title}" from free trial to a full engagement? This cannot be undone.`)) return;
    setUpgradingTrial(true);
    try {
      await apiFetch(`/engagements/${eng.id}/upgrade-trial`, token, { method: "PATCH" });
      setEngagements(prev => prev.map(e => e.id === eng.id ? { ...e, isFreeTrialEngagement: false } : e));
      if (managingEng?.id === eng.id) setManagingEng(prev => prev ? { ...prev, isFreeTrialEngagement: false } : prev);
      toast({ title: "Trial upgraded", description: "This engagement is now a full engagement." });
    } catch (err: any) {
      toast({ title: "Failed to upgrade", description: err.message, variant: "destructive" });
    } finally { setUpgradingTrial(false); }
  };

  const handleSendTrialReminder = async (eng: EngagementListItem) => {
    setSendingReminder(true);
    try {
      await apiFetch(`/engagements/${eng.id}/trial-reminder`, token, { method: "POST" });
      toast({ title: "Reminder sent", description: `A nudge email has been sent to ${eng.freeTrialEmail}.` });
    } catch (err: any) {
      toast({ title: "Failed to send reminder", description: err.message, variant: "destructive" });
    } finally { setSendingReminder(false); }
  };

  return (
    <ConsoleLayout title="Engagements">
      <div className="space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold">Engagements</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {engagements.length} total · {totalActive} active · {totalComplete} complete · {subEngagements.length} sub-engagements{totalTrials > 0 ? ` · ${totalTrials} free trial${totalTrials !== 1 ? "s" : ""}` : ""}
            </p>
          </div>
          <Button onClick={() => setLocation("/console/engagements/new")} className="gap-2 shrink-0">
            <Plus className="h-4 w-4" />New Engagement
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by title, organisation or email..." className="pl-9" />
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
                              {eng.isFreeTrialEngagement && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 shrink-0">FREE TRIAL</span>
                              )}
                              {(() => {
                                const h = engHealth(eng);
                                if (!h) return null;
                                if (h.showChip) return (
                                  <span title={h.label} className={cn(
                                    "inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full border cursor-help",
                                    h.dot === "bg-red-500"
                                      ? "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400"
                                      : "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400"
                                  )}>
                                    <span className={cn("h-1.5 w-1.5 rounded-full", h.dot)} />
                                    {h.chip}
                                  </span>
                                );
                                return <div title={h.label} className={cn("h-2 w-2 rounded-full shrink-0 cursor-help", h.dot)} />;
                              })()}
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
                            {/* Delivery mode badge */}
                            <span className={cn(
                              "h-5 px-1.5 text-[10px] font-medium flex items-center gap-1 rounded",
                              (eng.deliveryMode ?? "reviewed") === "live"
                                ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                : "bg-slate-100 dark:bg-muted/60 text-slate-500 dark:text-slate-400"
                            )}>
                              {(eng.deliveryMode ?? "reviewed") === "live" ? <><Zap className="h-2.5 w-2.5" />Live</> : <>Reviewed</>}
                            </span>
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
                            <button type="button" onClick={e => { e.stopPropagation(); openDelivery(eng); }} className="h-7 px-2 text-xs flex items-center gap-1 rounded border hover:bg-muted text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
                              <Settings2 className="h-3.5 w-3.5" />Delivery
                            </button>
                            {eng.isFreeTrialEngagement && (
                              <button
                                type="button"
                                onClick={e => { e.stopPropagation(); handleUpgradeTrial(eng); }}
                                disabled={upgradingTrial}
                                className="h-7 px-2 text-xs flex items-center gap-1 rounded border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 opacity-0 group-hover:opacity-100 transition-opacity"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />Upgrade
                              </button>
                            )}
                            <button type="button" onClick={() => openManage(eng)} className="h-7 px-2 text-xs flex items-center gap-1 rounded border hover:bg-muted text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
                              <UserPlus className="h-3.5 w-3.5" />Users
                            </button>
                            <button type="button" onClick={() => setLocation(`/console/engagements/new?parent=${eng.id}`)} className="h-7 px-2 text-xs flex items-center gap-1 rounded border hover:bg-muted text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
                              <Link2 className="h-3.5 w-3.5" />Sub
                            </button>
                            <button type="button" onClick={e => { e.stopPropagation(); setLocation(`/console/engagement/${eng.id}/overview`); }} className="h-7 px-2 text-xs flex items-center gap-1 rounded border border-primary/30 hover:bg-primary/10 text-primary opacity-0 group-hover:opacity-100 transition-opacity">
                              <Activity className="h-3.5 w-3.5" />Overview
                            </button>
                            {(eng as any).clientEngagementScore != null && (
                              <span title={`Client engagement score: ${(eng as any).clientEngagementScore}/100`} className={cn(
                                "h-6 px-1.5 text-[10px] font-semibold flex items-center rounded-full border",
                                (eng as any).clientEngagementScore >= 60 ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
                                : (eng as any).clientEngagementScore >= 30 ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400"
                                : "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400"
                              )}>
                                {(eng as any).clientEngagementScore}
                              </span>
                            )}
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

          {/* Free trial actions */}
          {managingEng?.isFreeTrialEngagement && (
            <div className="border-t pt-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">FREE TRIAL</span>
                <p className="text-xs text-muted-foreground">{managingEng.freeTrialEmail}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="flex-1 gap-1.5 text-xs"
                  onClick={() => handleSendTrialReminder(managingEng)}
                  disabled={sendingReminder}
                >
                  {sendingReminder ? <Loader2 className="h-3 w-3 animate-spin" /> : <Mail className="h-3 w-3" />}
                  Send Reminder
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="flex-1 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={() => handleUpgradeTrial(managingEng)}
                  disabled={upgradingTrial}
                >
                  {upgradingTrial ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}
                  Upgrade to Full
                </Button>
              </div>
            </div>
          )}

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
                checked={managingEng?.clientCanAdvancePhase ?? false}
                onCheckedChange={handleTogglePhaseControl}
                disabled={updatingPhaseControl}
                className="shrink-0 mt-0.5"
              />
            </div>
          </div>

          <DialogFooter><Button type="button" variant="ghost" onClick={() => setManagingEng(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delivery Settings Dialog ─────────────────────────────────────── */}
      <Dialog open={!!deliveryEng} onOpenChange={open => { if (!open) setDeliveryEng(null); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-primary" />Delivery Settings
            </DialogTitle>
            <DialogDescription>
              Control how outputs are published and what your client sees for <strong>{deliveryEng?.title}</strong>.
            </DialogDescription>
          </DialogHeader>

          <Tabs defaultValue="settings">
            <TabsList className="w-full grid grid-cols-2">
              <TabsTrigger value="settings">Mode &amp; Controls</TabsTrigger>
              <TabsTrigger value="artefacts">
                Artefact Status
                {deliveryData && deliveryData.summary.pendingReview > 0 && (
                  <span className="ml-1.5 h-4 w-4 rounded-full bg-amber-500 text-white text-[10px] flex items-center justify-center">{deliveryData.summary.pendingReview}</span>
                )}
              </TabsTrigger>
            </TabsList>

            {/* ── Settings tab ── */}
            <TabsContent value="settings" className="space-y-4 pt-3">
              {/* Delivery mode */}
              <div className="rounded-lg border p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">Delivery mode</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Controls how outputs are published and what the client sees</p>
                  </div>
                  {updatingDelivery && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={updatingDelivery}
                    onClick={() => handleUpdateDeliverySettings({ deliveryMode: "reviewed" })}
                    className={cn(
                      "flex flex-col items-start gap-1 p-3 rounded-lg border text-left transition-all",
                      (deliveryEng?.deliveryMode ?? "reviewed") === "reviewed"
                        ? "border-primary bg-primary/5 dark:bg-primary/10"
                        : "border-border hover:border-muted-foreground/40 hover:bg-muted/30"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-slate-600 dark:text-slate-400" />
                      <span className="text-sm font-medium">Reviewed</span>
                      {(deliveryEng?.deliveryMode ?? "reviewed") === "reviewed" && <CheckCircle2 className="h-3.5 w-3.5 text-primary ml-auto" />}
                    </div>
                    <p className="text-xs text-muted-foreground">Outputs stay internal until you review and release them</p>
                  </button>
                  <button
                    type="button"
                    disabled={updatingDelivery}
                    onClick={() => handleUpdateDeliverySettings({ deliveryMode: "live" })}
                    className={cn(
                      "flex flex-col items-start gap-1 p-3 rounded-lg border text-left transition-all",
                      (deliveryEng?.deliveryMode ?? "reviewed") === "live"
                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10"
                        : "border-border hover:border-muted-foreground/40 hover:bg-muted/30"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Zap className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-sm font-medium">Live</span>
                      {(deliveryEng?.deliveryMode ?? "reviewed") === "live" && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 ml-auto" />}
                    </div>
                    <p className="text-xs text-muted-foreground">Eligible outputs can appear automatically in the client portal</p>
                  </button>
                </div>
                {deliveryData?.deliveryModeChangedAt && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Info className="h-3 w-3 shrink-0" />
                    Changed from <strong>{deliveryData.deliveryModePreviousValue}</strong>
                    {deliveryData.modeChangedByName && <> by <strong>{deliveryData.modeChangedByName}</strong></>}
                    {" "}on {new Date(deliveryData.deliveryModeChangedAt).toLocaleDateString()}
                  </p>
                )}
              </div>

              {/* Auto-release control */}
              <div className="rounded-lg border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="mt-0.5 h-7 w-7 rounded-full bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center shrink-0">
                      <SendHorizonal className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div>
                      <p className="text-xs font-medium leading-tight">Auto-release eligible artefacts</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                        {(deliveryEng?.autoReleaseEnabled)
                          ? "Low-risk artefacts marked as auto-release eligible will appear in the client portal automatically in Live mode."
                          : "All artefacts require manual release even if the mode is Live."}
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={deliveryEng?.autoReleaseEnabled ?? false}
                    onCheckedChange={v => handleUpdateDeliverySettings({ autoReleaseEnabled: v })}
                    disabled={updatingDelivery}
                    className="shrink-0 mt-0.5"
                  />
                </div>
              </div>

              {/* Phase advancement control */}
              <div className="rounded-lg border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="mt-0.5 h-7 w-7 rounded-full bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center shrink-0">
                      <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    </div>
                    <div>
                      <p className="text-xs font-medium leading-tight">Client can advance phases</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                        Separate from delivery mode — controls whether clients can move the programme forward without your sign-off.
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={deliveryEng?.clientCanAdvancePhase ?? false}
                    onCheckedChange={async v => {
                      if (!deliveryEng) return;
                      setUpdatingDelivery(true);
                      try {
                        const updated = await apiFetch<EngagementListItem>(`/engagements/${deliveryEng.id}`, token, {
                          method: "PATCH", body: JSON.stringify({ clientCanAdvancePhase: v }),
                        });
                        setDeliveryEng(updated);
                        setEngagements(prev => prev.map(e => e.id === deliveryEng.id ? { ...e, clientCanAdvancePhase: v } : e));
                      } catch (err: any) {
                        toast({ title: "Failed to update", description: err.message, variant: "destructive" });
                      } finally { setUpdatingDelivery(false); }
                    }}
                    disabled={updatingDelivery}
                    className="shrink-0 mt-0.5"
                  />
                </div>
              </div>

              <div className="bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded p-2.5 text-xs text-blue-800 dark:text-blue-300">
                <strong>Reviewed mode:</strong> Consultant-led and curated — client sees "Reviewed by your consultant" labels.<br />
                <strong>Live mode:</strong> Faster and collaborative — client sees "Live update" and "Recently generated" labels.
              </div>
            </TabsContent>

            {/* ── Artefacts tab ── */}
            <TabsContent value="artefacts" className="pt-3 space-y-3">
              {loadingDelivery ? (
                <div className="flex items-center justify-center py-8"><Loader2 className="h-5 w-5 animate-spin" /></div>
              ) : !deliveryData ? (
                <div className="text-center py-6 text-muted-foreground text-sm">No data available</div>
              ) : (
                <>
                  {/* Summary strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: "Draft", value: deliveryData.summary.draft, color: "bg-slate-100 dark:bg-muted/50 text-slate-600 dark:text-slate-400" },
                      { label: "Reviewed", value: deliveryData.summary.reviewed, color: "bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400" },
                      { label: "Released", value: deliveryData.summary.released, color: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
                      { label: "Client visible", value: deliveryData.summary.clientVisible, color: "bg-violet-50 dark:bg-violet-500/10 text-violet-700 dark:text-violet-400" },
                    ].map(s => (
                      <div key={s.label} className={cn("rounded-lg p-2.5 text-center", s.color)}>
                        <p className="text-xl font-bold leading-tight">{s.value}</p>
                        <p className="text-xs mt-0.5 opacity-80">{s.label}</p>
                      </div>
                    ))}
                  </div>

                  {deliveryData.summary.pendingReview > 0 && (
                    <div className="flex items-center gap-2 p-2.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg text-xs text-amber-800 dark:text-amber-300">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span><strong>{deliveryData.summary.pendingReview}</strong> artefact{deliveryData.summary.pendingReview !== 1 ? "s" : ""} awaiting consultant review before they can be released.</span>
                    </div>
                  )}

                  {/* Artefact list */}
                  {deliveryData.artefacts.length === 0 ? (
                    <div className="text-center py-6 border-2 border-dashed rounded-lg text-sm text-muted-foreground">
                      <FileText className="h-7 w-7 mx-auto mb-2 opacity-30" />
                      No artefacts generated yet for this engagement.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto">
                      {deliveryData.artefacts.map(art => {
                        const key = `${art.type}:${art.id}`;
                        const isActioning = artefactActioning?.startsWith(`review:${art.type}:${art.id}`) ||
                          artefactActioning?.startsWith(`release:${art.type}:${art.id}`) ||
                          artefactActioning?.startsWith(`revoke:${art.type}:${art.id}`);
                        return (
                          <div key={key} className="flex items-center justify-between gap-2 p-2.5 border rounded-lg text-sm hover:bg-muted/20">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className={cn("h-2 w-2 rounded-full shrink-0",
                                art.effectiveStatus === "released" ? "bg-emerald-500" :
                                art.effectiveStatus === "reviewed" ? "bg-blue-500" : "bg-slate-300 dark:bg-slate-600"
                              )} />
                              <span className="text-xs truncate text-muted-foreground font-medium">{art.label}</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={cn("text-[10px] px-1.5 py-0.5 rounded font-medium",
                                art.effectiveStatus === "released" ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" :
                                art.effectiveStatus === "reviewed" ? "bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400" :
                                "bg-slate-100 dark:bg-muted/50 text-slate-500 dark:text-slate-400"
                              )}>
                                {art.effectiveStatus}
                              </span>
                              {art.effectiveVisibility === "client" && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-500/15 text-violet-700 dark:text-violet-400 font-medium">client</span>
                              )}
                              {isActioning ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                              ) : (
                                <>
                                  {art.effectiveStatus === "draft" && (
                                    <button type="button" onClick={() => handleArtefactAction("review", art.type, art.id)}
                                      className="h-6 px-2 text-[10px] rounded border hover:bg-blue-50 dark:hover:bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-500/30 font-medium">
                                      Review
                                    </button>
                                  )}
                                  {(art.effectiveStatus === "reviewed" || art.effectiveStatus === "draft") && (
                                    <button type="button" onClick={() => handleArtefactAction("release", art.type, art.id)}
                                      className="h-6 px-2 text-[10px] rounded border hover:bg-emerald-50 dark:hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30 font-medium">
                                      Release
                                    </button>
                                  )}
                                  {art.effectiveStatus === "released" && (
                                    <button type="button" onClick={() => handleArtefactAction("revoke", art.type, art.id)}
                                      className="h-6 px-2 text-[10px] rounded border hover:bg-red-50 dark:hover:bg-red-500/10 text-red-600 dark:text-red-400 border-red-200 dark:border-red-500/30 font-medium">
                                      Revoke
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </TabsContent>
          </Tabs>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDeliveryEng(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConsoleLayout>
  );
}
