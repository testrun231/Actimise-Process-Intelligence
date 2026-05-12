import { useState, useEffect } from "react";
import { useSearch } from "wouter";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Users, Plus, Pencil, Trash2, Loader2, Search, Shield, UserCheck, Eye,
  Building2, AlertTriangle, Lock, Mail, Copy, Check, KeyRound, RefreshCw,
  Send, Clock, CheckCircle2, XCircle, Link2, MailCheck, MailX, Ban,
  ChevronDown, ChevronLeft, ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface User {
  id: number; email: string; name: string; role: string;
  organisationId: number | null; flowMode: string; createdAt: string;
  isFreeTrialUser?: boolean;
}
interface Organisation { id: number; name: string; }
interface Engagement {
  id: number; title: string;
  organisationId: number | null;
  isFreeTrialEngagement: boolean;
  deliveryMode: string;
  status: string;
}

interface Invitation {
  id: number; email: string; inviteeName: string | null; role: string;
  inviteType: string; engagementId: number | null; status: string;
  emailSent: boolean; createdAt: string; expiresAt: string; message: string | null;
}
interface AccessRequest {
  id: number; name: string; email: string; company: string; jobTitle: string;
  message: string | null; status: string; createdAt: string; reviewedAt: string | null;
}
interface IntakeRequest {
  id: number; company: string; sector: string | null; companySize: string | null;
  country: string | null; targetProcess: string; problemStatement: string;
  urgency: string; name: string; jobTitle: string; email: string;
  phone: string | null; status: string; createdAt: string;
}

const ROLES = [
  { value: "actimise_admin", label: "Actimise Admin", color: "bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-400", icon: Shield },
  { value: "actimise_consultant", label: "Consultant", color: "bg-blue-100 text-blue-700 dark:text-blue-400", icon: UserCheck },
  { value: "client_owner", label: "Client Owner", color: "bg-green-100 text-green-700 dark:text-green-400", icon: Building2 },
  { value: "client_viewer", label: "Client Viewer", color: "bg-slate-100 dark:bg-muted/50 text-slate-600", icon: Eye },
];
const getRoleInfo = (role: string) => ROLES.find(r => r.value === role) ?? { label: role, color: "bg-slate-100 dark:bg-muted/50 text-slate-600", icon: Users };

const STATUS_MAP: Record<string, { label: string; color: string; icon: typeof Clock }> = {
  pending: { label: "Pending", color: "bg-amber-100 text-amber-700 dark:text-amber-400", icon: Clock },
  accepted: { label: "Accepted", color: "bg-green-100 text-green-700 dark:text-green-400", icon: CheckCircle2 },
  revoked: { label: "Revoked", color: "bg-slate-100 dark:bg-muted/50 text-slate-500", icon: Ban },
  approved: { label: "Approved", color: "bg-green-100 text-green-700 dark:text-green-400", icon: CheckCircle2 },
  rejected: { label: "Rejected", color: "bg-red-100 dark:bg-red-500/15 text-red-600", icon: XCircle },
};

const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const fmtDatetime = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function OrgCombobox({ orgs, value, onChange }: { orgs: Organisation[]; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = orgs.find(o => String(o.id) === value);
  const filtered = q ? orgs.filter(o => o.name.toLowerCase().includes(q.toLowerCase())) : orgs;
  return (
    <div className="relative mt-0.5">
      <button
        type="button"
        onClick={() => { setOpen(p => !p); setQ(""); }}
        className="w-full flex items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-muted/30 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 transition-colors"
      >
        <span className={cn("truncate", !selected ? "text-muted-foreground" : "")}>
          {selected ? selected.name : "— None —"}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open ? "rotate-180" : "")} />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover shadow-lg">
          <div className="p-2 border-b">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Search organisations…"
                className="h-8 pl-8 text-sm"
                autoFocus
                onClick={e => e.stopPropagation()}
              />
            </div>
          </div>
          <div className="max-h-52 overflow-y-auto py-1">
            <button
              type="button"
              onClick={() => { onChange("none"); setOpen(false); setQ(""); }}
              className={cn("w-full text-left px-3 py-1.5 text-sm hover:bg-muted text-muted-foreground", value === "none" ? "bg-muted font-medium" : "")}
            >
              — None —
            </button>
            {filtered.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground italic">No organisations found</p>
            ) : filtered.map(o => (
              <button
                type="button"
                key={o.id}
                onClick={() => { onChange(String(o.id)); setOpen(false); setQ(""); }}
                className={cn("w-full text-left px-3 py-1.5 text-sm hover:bg-muted truncate flex items-center gap-2", String(o.id) === value ? "bg-muted font-medium" : "")}
              >
                <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                {o.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const USERS_PAGE_SIZE = 25;

export default function UsersPage() {
  const { token, user: currentUser } = useAuth();
  const { toast } = useToast();
  const search = useSearch();
  const initTab = new URLSearchParams(search).get("tab") === "requests" ? "requests" : "users";
  const isAdmin = currentUser?.role === "actimise_admin";

  const [activeTab, setActiveTab] = useState<"users" | "invitations" | "requests" | "intake">(initTab as any);

  // ── Users state ─────────────────────────────────────────────────────────
  const [users, setUsers] = useState<User[]>([]);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQ, setSearchQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState(""); const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState(""); const [autoGenPassword, setAutoGenPassword] = useState(true);
  const [newRole, setNewRole] = useState("client_owner"); const [newOrgId, setNewOrgId] = useState("none");
  const [newFlowMode, setNewFlowMode] = useState("self_directed");
  const [newEngType, setNewEngType] = useState<"none" | "trial">("none");
  const [engFilter, setEngFilter] = useState("all");
  const [inviteCredentials, setInviteCredentials] = useState<{ name: string; email: string; password: string; role: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<User & { password?: string }>>({});
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [newEditPassword, setNewEditPassword] = useState("");
  const [deleteUser, setDeleteUser] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [usersPage, setUsersPage] = useState(1);

  // ── Invitations state ────────────────────────────────────────────────────
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [invEmail, setInvEmail] = useState(""); const [invName, setInvName] = useState("");
  const [invRole, setInvRole] = useState("client_owner"); const [invEngId, setInvEngId] = useState("none");
  const [invFlowMode, setInvFlowMode] = useState("self_directed");
  const [invMessage, setInvMessage] = useState("");
  const [inviteResult, setInviteResult] = useState<{ url: string; emailSent: boolean; emailError?: string } | null>(null);
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [inviteSearch, setInviteSearch] = useState("");
  const [inviteStatusFilter, setInviteStatusFilter] = useState("all");

  // ── Access Requests state ─────────────────────────────────────────────────
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [approveResult, setApproveResult] = useState<{
    url: string;
    emailSent: boolean;
    name: string;
    emailError?: string;
    organisationId?: number;
    engagementId?: number;
  } | null>(null);
  const [requestSearch, setRequestSearch] = useState("");

  // ── Intake Requests state ─────────────────────────────────────────────────
  const [intakeRequests, setIntakeRequests] = useState<IntakeRequest[]>([]);
  const [loadingIntake, setLoadingIntake] = useState(false);
  const [intakeSearch, setIntakeSearch] = useState("");

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };
  const inviteLink = (url: string) => url.startsWith("http://") || url.startsWith("https://") ? url : `${window.location.origin}${url}`;

  // ── Load ──────────────────────────────────────────────────────────────────
  const loadUsers = async () => {
    setLoading(true);
    try {
      const [userData, orgData, engData] = await Promise.all([
        apiFetch<User[]>("/users", token),
        apiFetch<Organisation[]>("/organisations", token),
        apiFetch<Engagement[]>("/engagements", token),
      ]);
      setUsers(userData); setOrgs(orgData); setEngagements(engData);
    } catch (err: any) {
      toast({ title: "Failed to load users", description: err.message, variant: "destructive" });
    } finally { setLoading(false); }
  };

  const loadInvitations = async () => {
    setLoadingInvites(true);
    try {
      const data = await apiFetch<Invitation[]>("/invitations", token);
      setInvitations(data);
    } catch (err: any) {
      toast({ title: "Failed to load invitations", description: err.message, variant: "destructive" });
    } finally { setLoadingInvites(false); }
  };

  const loadRequests = async () => {
    setLoadingRequests(true);
    try {
      const data = await apiFetch<AccessRequest[]>("/access-requests", token);
      setRequests(data);
    } catch (err: any) {
      toast({ title: "Failed to load requests", description: err.message, variant: "destructive" });
    } finally { setLoadingRequests(false); }
  };

  const loadIntake = async () => {
    setLoadingIntake(true);
    try {
      const data = await apiFetch<IntakeRequest[]>("/intake", token);
      setIntakeRequests(data);
    } catch (err: any) {
      toast({ title: "Failed to load intake requests", description: err.message, variant: "destructive" });
    } finally { setLoadingIntake(false); }
  };

  useEffect(() => { loadUsers(); }, []);
  useEffect(() => { if (activeTab === "invitations" && invitations.length === 0) loadInvitations(); }, [activeTab]);
  useEffect(() => { if (activeTab === "requests" && requests.length === 0) loadRequests(); }, [activeTab]);
  useEffect(() => { if (activeTab === "intake" && intakeRequests.length === 0) loadIntake(); }, [activeTab]);
  useEffect(() => { setUsersPage(1); }, [searchQ, roleFilter]);

  // ── User actions ───────────────────────────────────────────────────────────
  const orgName = (id: number | null) => id ? (orgs.find(o => o.id === id)?.name ?? "Unknown Org") : null;

  const userEngagements = (u: User) => engagements.filter(e => e.organisationId === u.organisationId);

  const filtered = users.filter(u => {
    const matchSearch = !searchQ || u.name.toLowerCase().includes(searchQ.toLowerCase()) || u.email.toLowerCase().includes(searchQ.toLowerCase());
    const matchRole = roleFilter === "all" || u.role === roleFilter;
    if (!matchSearch || !matchRole) return false;
    if (engFilter === "all") return true;
    const uEngs = userEngagements(u);
    if (engFilter === "no-engagement") return uEngs.length === 0;
    if (engFilter === "in-engagement") return uEngs.length > 0;
    if (engFilter === "trial") return uEngs.some(e => e.isFreeTrialEngagement);
    if (engFilter === "self-led") return uEngs.some(e => !e.isFreeTrialEngagement && e.deliveryMode === "self_directed");
    if (engFilter === "full") return uEngs.some(e => !e.isFreeTrialEngagement && e.deliveryMode !== "self_directed");
    return true;
  });
  const roleCounts = ROLES.map(r => ({ ...r, count: users.filter(u => u.role === r.value).length }));
  const totalUserPages = Math.ceil(filtered.length / USERS_PAGE_SIZE);
  const pagedUsers = filtered.slice((usersPage - 1) * USERS_PAGE_SIZE, usersPage * USERS_PAGE_SIZE);

  const handleCreate = async () => {
    if (!newName.trim() || !newEmail.trim()) return;
    if (!autoGenPassword && !newPassword) return;
    setCreating(true);
    try {
      const isClientRole = ["client_owner", "client_viewer"].includes(newRole);
      const result = await apiFetch<User & { tempPassword?: string }>("/users", token, {
        method: "POST",
        body: JSON.stringify({ name: newName.trim(), email: newEmail.trim(), ...(autoGenPassword ? {} : { password: newPassword }), role: newRole, organisationId: newOrgId === "none" ? null : parseInt(newOrgId, 10), ...(isClientRole ? { flowMode: newFlowMode } : {}) }),
      });
      setUsers(prev => [...prev, result].sort((a, b) => a.name.localeCompare(b.name)));

      if (newEngType === "trial" && newRole === "client_owner" && result.id) {
        try {
          const eng = await apiFetch<any>("/engagements/create-trial-for-user", token, {
            method: "POST",
            body: JSON.stringify({ userId: result.id }),
          });
          setEngagements(prev => [...prev, eng]);
          toast({ title: "Free trial engagement created", description: `"${eng.title}" is ready.` });
        } catch (engErr: any) {
          const isNoOrg = engErr.message?.toLowerCase().includes("organisation");
          toast({
            title: "User created",
            description: isNoOrg
              ? "No organisation was set, so the trial engagement wasn't created. Assign an organisation to this user, then use 'Create Trial' from the user list."
              : `Trial engagement could not be created: ${engErr.message}`,
            variant: isNoOrg ? "default" : "destructive",
          });
        }
      }

      setNewName(""); setNewEmail(""); setNewPassword(""); setAutoGenPassword(true); setNewRole("client_owner"); setNewOrgId("none"); setNewFlowMode("self_directed"); setNewEngType("none");
      setShowCreate(false);
      setInviteCredentials({ name: result.name, email: result.email, password: result.tempPassword ?? (autoGenPassword ? "(auto-generated)" : newPassword), role: result.role });
    } catch (err: any) { toast({ title: "Failed to create user", description: err.message, variant: "destructive" }); }
    finally { setCreating(false); }
  };

  const handleSave = async () => {
    if (!editUser) return;
    setSaving(true);
    try {
      const isClientRole = ["client_owner", "client_viewer"].includes(editDraft.role ?? "");
      const body: Record<string, any> = { name: editDraft.name, email: editDraft.email, role: editDraft.role, organisationId: editDraft.organisationId === null ? null : editDraft.organisationId };
      if (newEditPassword) body.password = newEditPassword;
      if (isClientRole && editDraft.flowMode) body.flowMode = editDraft.flowMode;
      const updated = await apiFetch<User>(`/users/${editUser.id}`, token, { method: "PATCH", body: JSON.stringify(body) });
      setUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
      toast({ title: "User updated" });
      setEditUser(null); setNewEditPassword("");
    } catch (err: any) { toast({ title: "Failed to update user", description: err.message, variant: "destructive" }); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteUser) return;
    setDeleting(true);
    try {
      await apiFetch(`/users/${deleteUser.id}`, token, { method: "DELETE" });
      setUsers(prev => prev.filter(u => u.id !== deleteUser.id));
      toast({ title: `"${deleteUser.name}" deleted` });
      setDeleteUser(null);
    } catch (err: any) { toast({ title: "Failed to delete user", description: err.message, variant: "destructive" }); }
    finally { setDeleting(false); }
  };

  // ── Invite actions ─────────────────────────────────────────────────────────
  const handleSendInvite = async () => {
    if (!invEmail.trim()) return;
    setInviting(true);
    try {
      const result = await apiFetch<{ inviteUrl: string; emailSent: boolean; emailError?: string }>("/invitations", token, {
        method: "POST",
        body: JSON.stringify({
          email: invEmail.trim().toLowerCase(), inviteeName: invName.trim() || undefined,
          role: invRole, inviteType: "client", flowMode: invFlowMode,
          engagementId: invEngId !== "none" ? parseInt(invEngId, 10) : undefined,
          message: invMessage.trim() || undefined,
        }),
      });
      setInviteResult({ url: result.inviteUrl, emailSent: result.emailSent });
      await loadInvitations();
      setInvEmail(""); setInvName(""); setInvRole("client_owner"); setInvEngId("none"); setInvMessage(""); setInvFlowMode("self_directed");
    } catch (err: any) { toast({ title: "Failed to send invitation", description: err.message, variant: "destructive" }); }
    finally { setInviting(false); }
  };

  const handleResend = async (id: number) => {
    setResendingId(id);
    try {
      const result = await apiFetch<{ inviteUrl: string; emailSent: boolean; emailError?: string }>(`/invitations/${id}/resend`, token, { method: "POST" });
      toast({ title: result.emailSent ? "Invitation resent by email" : "New invite link generated", description: result.emailSent ? "Email sent to the recipient." : "Copy the new link and share it manually." });
      await loadInvitations();
    } catch (err: any) { toast({ title: "Failed to resend", description: err.message, variant: "destructive" }); }
    finally { setResendingId(null); }
  };

  const handleRevoke = async (id: number) => {
    setRevokingId(id);
    try {
      await apiFetch(`/invitations/${id}`, token, { method: "DELETE" });
      setInvitations(prev => prev.map(inv => inv.id === id ? { ...inv, status: "revoked" } : inv));
      toast({ title: "Invitation revoked" });
    } catch (err: any) { toast({ title: "Failed to revoke", description: err.message, variant: "destructive" }); }
    finally { setRevokingId(null); }
  };

  const filteredInvitations = invitations.filter(inv => {
    const matchSearch = !inviteSearch || inv.email.toLowerCase().includes(inviteSearch.toLowerCase()) || (inv.inviteeName ?? "").toLowerCase().includes(inviteSearch.toLowerCase());
    const matchStatus = inviteStatusFilter === "all" || inv.status === inviteStatusFilter;
    return matchSearch && matchStatus;
  });

  // ── Access request actions ─────────────────────────────────────────────────
  const handleApprove = async (id: number, name: string) => {
    setApprovingId(id);
    try {
      const result = await apiFetch<{
        inviteUrl: string;
        emailSent: boolean;
        emailError?: string;
        organisationId?: number;
        engagementId?: number;
      }>(`/access-requests/${id}/approve`, token, { method: "POST" });
      setRequests(prev => prev.map(r => r.id === id ? { ...r, status: "approved", reviewedAt: new Date().toISOString() } : r));
      setApproveResult({
        url: result.inviteUrl,
        emailSent: result.emailSent,
        emailError: result.emailError,
        organisationId: result.organisationId,
        engagementId: result.engagementId,
        name,
      });
      await loadInvitations();
      await loadUsers();
    } catch (err: any) { toast({ title: "Failed to approve", description: err.message, variant: "destructive" }); }
    finally { setApprovingId(null); }
  };

  const handleReject = async (id: number) => {
    setRejectingId(id);
    try {
      await apiFetch(`/access-requests/${id}/reject`, token, { method: "POST" });
      setRequests(prev => prev.map(r => r.id === id ? { ...r, status: "rejected", reviewedAt: new Date().toISOString() } : r));
      toast({ title: "Request rejected" });
    } catch (err: any) { toast({ title: "Failed to reject", description: err.message, variant: "destructive" }); }
    finally { setRejectingId(null); }
  };

  const filteredRequests = requests.filter(r =>
    !requestSearch || r.name.toLowerCase().includes(requestSearch.toLowerCase()) || r.email.toLowerCase().includes(requestSearch.toLowerCase()) || r.company.toLowerCase().includes(requestSearch.toLowerCase())
  );

  const pendingRequests = requests.filter(r => r.status === "pending").length;
  const filteredIntake = intakeRequests.filter(i =>
    !intakeSearch ||
    i.name.toLowerCase().includes(intakeSearch.toLowerCase()) ||
    i.email.toLowerCase().includes(intakeSearch.toLowerCase()) ||
    i.company.toLowerCase().includes(intakeSearch.toLowerCase()) ||
    i.targetProcess.toLowerCase().includes(intakeSearch.toLowerCase())
  );
    const getEngagementBadge = (u: User) => {
    if (!["client_owner", "client_viewer"].includes(u.role)) return null;
    const orgEngs = engagements.filter(e => e.organisationId === u.organisationId);
    if (orgEngs.length === 0) return null;
    // Prefer active engagement, fall back to any
    const eng = orgEngs.find(e => e.status === "active") ?? orgEngs[0];
    if (eng.isFreeTrialEngagement) {
      return <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 whitespace-nowrap">FREE TRIAL</span>;
    }
    if (eng.deliveryMode === "self_directed") {
      return <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 whitespace-nowrap">Self-led</span>;
    }
    return <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 whitespace-nowrap">Full</span>;
  };

  const URGENCY_LABELS: Record<string, { label: string; color: string }> = {
    immediate: { label: "Immediate", color: "bg-red-100 text-red-700 dark:text-red-400" },
    this_quarter: { label: "This Quarter", color: "bg-amber-100 text-amber-700 dark:text-amber-400" },
    this_year: { label: "This Year", color: "bg-blue-100 text-blue-700 dark:text-blue-400" },
  };

  return (
    <ConsoleLayout title="Users & Access">
      {/* ── Tabs ────────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-1 mb-6 border-b pb-0">
        {[
          { key: "users", label: "Users", count: users.length },
          { key: "invitations", label: "Invitations", count: invitations.filter(i => i.status === "pending").length },
          { key: "requests", label: "Access Requests", count: pendingRequests, badge: pendingRequests > 0 },
          { key: "intake", label: "Intake Forms", count: intakeRequests.filter(i => i.status === "pending").length, badge: false },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={cn(
              "relative flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px",
              activeTab === tab.key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
            {tab.badge && (
              <span className="h-5 min-w-[20px] px-1 rounded-full bg-red-50 dark:bg-red-500/100 text-white text-xs font-bold flex items-center justify-center">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: USERS
      ══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "users" && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {roleCounts.map(({ value, label, color, icon: Icon, count }) => (
              <Card key={value} className="cursor-pointer hover:shadow-sm transition-shadow" onClick={() => setRoleFilter(roleFilter === value ? "all" : value)}>
                <CardContent className="pt-5">
                  <div className="flex items-center gap-3">
                    <div className={cn("h-10 w-10 rounded-lg flex items-center justify-center", color.split(" ")[0] + "/20")}>
                      <Icon className={cn("h-5 w-5", color.split(" ")[1])} />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">{count}</p>
                      <p className="text-xs text-muted-foreground">{label}s</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search by name or email..." className="pl-9" />
            </div>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-full sm:w-40"><SelectValue placeholder="All roles" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Roles</SelectItem>
                {ROLES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={engFilter} onValueChange={v => { setEngFilter(v); setUsersPage(1); }}>
              <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="All engagements" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Engagements</SelectItem>
                <SelectItem value="in-engagement">In an engagement</SelectItem>
                <SelectItem value="no-engagement">No engagement</SelectItem>
                <SelectItem value="trial">Free Trial</SelectItem>
                <SelectItem value="self-led">Self-led</SelectItem>
                <SelectItem value="full">Full engagement</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={() => setShowCreate(true)} className="gap-2 shrink-0"><Plus className="h-4 w-4" />New User</Button>
          </div>
          {loading ? (
            <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20 border-2 border-dashed rounded-xl text-muted-foreground">
              <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium text-lg">No users found</p>
              <p className="text-sm mt-1">{users.length === 0 ? "Create the first user to get started." : "Try adjusting your search or filters."}</p>
            </div>
          ) : (
            <div className="border rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">User</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden sm:table-cell">Role</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Organisation</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden lg:table-cell">Joined</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pagedUsers.map(u => {
                    const roleInfo = getRoleInfo(u.role);
                    const RoleIcon = roleInfo.icon;
                    const isSelf = u.id === (currentUser as any)?.id;
                    return (
                      <tr key={u.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className={cn("h-8 w-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0", roleInfo.color)}>
                              {u.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="font-medium truncate">{u.name}</p>
                                {isSelf && <Badge variant="secondary" className="text-xs px-1.5 py-0">You</Badge>}
                              </div>
                              <p className="text-xs text-muted-foreground truncate flex items-center gap-1">
                                <Mail className="h-3 w-3 shrink-0" />{u.email}
                              </p>
                              {(() => { const badge = getEngagementBadge(u); return badge ? <div className="mt-1">{badge}</div> : null; })()}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell">
                          <div className="flex items-center gap-1.5">
                            <RoleIcon className="h-3.5 w-3.5 text-muted-foreground" />
                            <Badge className={cn("text-xs border-0", roleInfo.color)}>{roleInfo.label}</Badge>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          {orgName(u.organisationId) ? (
                            <div className="flex items-center gap-1.5 text-sm">
                              <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="truncate max-w-32">{orgName(u.organisationId)}</span>
                            </div>
                          ) : <span className="text-muted-foreground text-xs">—</span>}
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell text-xs text-muted-foreground">{fmtDate(u.createdAt)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1 justify-end">
                            <button type="button" onClick={() => { setEditUser(u); setEditDraft({ ...u }); setNewEditPassword(""); }} className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground" title="Edit">
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {isAdmin && !isSelf && (
                              <button type="button" onClick={() => setDeleteUser(u)} className="h-7 w-7 flex items-center justify-center rounded hover:bg-red-100 dark:bg-red-500/15 text-red-500" title="Delete">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {totalUserPages > 1 && (
                <div className="flex items-center justify-between px-4 py-3 border-t bg-muted/30">
                  <p className="text-xs text-muted-foreground">
                    Showing {(usersPage - 1) * USERS_PAGE_SIZE + 1}–{Math.min(usersPage * USERS_PAGE_SIZE, filtered.length)} of {filtered.length} users
                  </p>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="outline" onClick={() => setUsersPage(p => p - 1)} disabled={usersPage === 1} className="h-7 w-7 p-0">
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </Button>
                    <span className="text-xs text-muted-foreground px-2">{usersPage} / {totalUserPages}</span>
                    <Button size="sm" variant="outline" onClick={() => setUsersPage(p => p + 1)} disabled={usersPage === totalUserPages} className="h-7 w-7 p-0">
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: INVITATIONS
      ══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "invitations" && (
        <>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={inviteSearch} onChange={e => setInviteSearch(e.target.value)} placeholder="Search by email or name..." className="pl-9" />
            </div>
            <Select value={inviteStatusFilter} onValueChange={setInviteStatusFilter}>
              <SelectTrigger className="w-full sm:w-40"><SelectValue placeholder="All statuses" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="accepted">Accepted</SelectItem>
                <SelectItem value="revoked">Revoked</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={() => { setShowInvite(true); setInviteResult(null); }} className="gap-2 shrink-0">
              <Send className="h-4 w-4" />Send Invite
            </Button>
          </div>

          {loadingInvites ? (
            <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
          ) : filteredInvitations.length === 0 ? (
            <div className="text-center py-20 border-2 border-dashed rounded-xl text-muted-foreground">
              <Send className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium text-lg">No invitations yet</p>
              <p className="text-sm mt-1">Send an invite to onboard a new client.</p>
              <Button onClick={() => setShowInvite(true)} className="mt-4 gap-2"><Send className="h-4 w-4" />Send Invite</Button>
            </div>
          ) : (
            <div className="border rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Recipient</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden sm:table-cell">Type</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Status</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden lg:table-cell">Sent</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden lg:table-cell">Expires</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredInvitations.map(inv => {
                    const st = STATUS_MAP[inv.status] ?? STATUS_MAP.pending;
                    const StIcon = st.icon;
                    const isExpired = inv.status === "pending" && new Date(inv.expiresAt) < new Date();
                    return (
                      <tr key={inv.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-semibold text-primary shrink-0">
                              {(inv.inviteeName ?? inv.email).charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium truncate">{inv.inviteeName ?? <span className="text-muted-foreground italic">Name not set</span>}</p>
                              <p className="text-xs text-muted-foreground truncate flex items-center gap-1">
                                <Mail className="h-3 w-3 shrink-0" />{inv.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell">
                          <div className="flex items-center gap-1.5">
                            {inv.emailSent
                              ? <MailCheck className="h-3.5 w-3.5 text-green-600" />
                              : <MailX className="h-3.5 w-3.5 text-muted-foreground" />}
                            <span className="text-xs text-muted-foreground capitalize">{inv.inviteType}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <span className={cn("inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium", st.color, isExpired ? "opacity-60" : "")}>
                            <StIcon className="h-3 w-3" />
                            {isExpired ? "Expired" : st.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell text-xs text-muted-foreground">{fmtDate(inv.createdAt)}</td>
                        <td className="px-4 py-3 hidden lg:table-cell text-xs text-muted-foreground">
                          <span className={cn(isExpired ? "text-red-500" : "")}>{fmtDate(inv.expiresAt)}</span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1 justify-end">
                            {inv.status === "pending" && (
                              <>
                                <button
                                  type="button"
                                  title="Resend"
                                  onClick={() => handleResend(inv.id)}
                                  disabled={resendingId === inv.id}
                                  className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground"
                                >
                                  {resendingId === inv.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  title="Revoke"
                                  onClick={() => handleRevoke(inv.id)}
                                  disabled={revokingId === inv.id}
                                  className="h-7 w-7 flex items-center justify-center rounded hover:bg-red-100 dark:bg-red-500/15 text-red-500"
                                >
                                  {revokingId === inv.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: ACCESS REQUESTS
      ══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "requests" && (
        <>
          <div className="flex flex-col sm:flex-row gap-3 mb-4 items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={requestSearch} onChange={e => setRequestSearch(e.target.value)} placeholder="Search by name, email, or company..." className="pl-9" />
            </div>
            <Button variant="outline" onClick={loadRequests} disabled={loadingRequests} className="gap-2 shrink-0">
              <RefreshCw className={cn("h-4 w-4", loadingRequests ? "animate-spin" : "")} />Refresh
            </Button>
          </div>

          {loadingRequests ? (
            <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
          ) : filteredRequests.length === 0 ? (
            <div className="text-center py-20 border-2 border-dashed rounded-xl text-muted-foreground">
              <CheckCircle2 className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium text-lg">No access requests</p>
              <p className="text-sm mt-1">Requests from the public sign-up form will appear here.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRequests.map(r => {
                const st = STATUS_MAP[r.status] ?? STATUS_MAP.pending;
                const StIcon = st.icon;
                const isPending = r.status === "pending";
                return (
                  <Card key={r.id} className={cn("transition-colors", isPending ? "" : "opacity-70")}>
                    <CardContent className="p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-semibold text-primary shrink-0 mt-0.5">
                            {r.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-semibold">{r.name}</p>
                              <span className={cn("inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium", st.color)}>
                                <StIcon className="h-3 w-3" />{st.label}
                              </span>
                            </div>
                            <p className="text-sm text-muted-foreground flex items-center gap-1 mt-0.5">
                              <Mail className="h-3.5 w-3.5 shrink-0" />{r.email}
                            </p>
                            <p className="text-sm text-muted-foreground flex items-center gap-1.5 mt-0.5">
                              <Building2 className="h-3.5 w-3.5 shrink-0" />{r.company} — {r.jobTitle}
                            </p>
                            {r.message && (
                              <p className="mt-2 text-sm italic text-foreground/70 border-l-2 border-muted pl-3">"{r.message}"</p>
                            )}
                            <p className="text-xs text-muted-foreground mt-2">{fmtDatetime(r.createdAt)}</p>
                          </div>
                        </div>
                        {isPending && (
                          <div className="flex gap-2 shrink-0">
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-600 border-red-200 dark:border-red-500/30 hover:bg-red-50 dark:hover:bg-red-500/10 dark:bg-red-500/10 gap-1.5"
                              onClick={() => handleReject(r.id)}
                              disabled={rejectingId === r.id || approvingId === r.id}
                            >
                              {rejectingId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />}
                              Reject
                            </Button>
                            <Button
                              size="sm"
                              className="gap-1.5"
                              onClick={() => handleApprove(r.id, r.name)}
                              disabled={approvingId === r.id || rejectingId === r.id}
                            >
                              {approvingId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                              Approve
                            </Button>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: INTAKE FORMS
      ══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "intake" && (
        <>
          <div className="flex flex-col sm:flex-row gap-3 mb-4 items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={intakeSearch} onChange={e => setIntakeSearch(e.target.value)} placeholder="Search by name, email, company, or process..." className="pl-9" />
            </div>
            <Button variant="outline" onClick={loadIntake} disabled={loadingIntake} className="gap-2 shrink-0">
              <RefreshCw className={cn("h-4 w-4", loadingIntake ? "animate-spin" : "")} />Refresh
            </Button>
          </div>

          {loadingIntake ? (
            <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
          ) : filteredIntake.length === 0 ? (
            <div className="text-center py-20 border-2 border-dashed rounded-xl text-muted-foreground">
              <Send className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium text-lg">No intake submissions yet</p>
              <p className="text-sm mt-1">Submissions from the public process review form will appear here.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredIntake.map(r => {
                const urgency = URGENCY_LABELS[r.urgency] ?? { label: r.urgency, color: "bg-slate-100 text-slate-600" };
                return (
                  <Card key={r.id}>
                    <CardContent className="p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-semibold text-primary shrink-0 mt-0.5">
                            {r.company.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-semibold">{r.company}</p>
                              <span className={cn("inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium", urgency.color)}>
                                {urgency.label}
                              </span>
                              {r.sector && <span className="text-xs text-muted-foreground">{r.sector}</span>}
                              {r.companySize && <span className="text-xs text-muted-foreground">· {r.companySize}</span>}
                            </div>
                            <p className="text-sm font-medium text-foreground/80 mt-1">{r.targetProcess}</p>
                            <p className="text-sm text-muted-foreground mt-0.5 italic">"{r.problemStatement}"</p>
                            <div className="flex items-center gap-4 mt-2">
                              <p className="text-sm text-muted-foreground flex items-center gap-1">
                                <Users className="h-3.5 w-3.5 shrink-0" />{r.name} — {r.jobTitle}
                              </p>
                              <p className="text-sm text-muted-foreground flex items-center gap-1">
                                <Mail className="h-3.5 w-3.5 shrink-0" />{r.email}
                              </p>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">{fmtDatetime(r.createdAt)}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="shrink-0 p-1.5 rounded hover:bg-muted"
                          title="Copy email"
                          onClick={() => copyText(r.email, `intake-${r.id}`)}
                        >
                          {copied === `intake-${r.id}` ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4 text-muted-foreground" />}
                        </button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          DIALOGS
      ══════════════════════════════════════════════════════════════════════ */}

      {/* Send Invite Dialog */}
      <Dialog open={showInvite} onOpenChange={open => { if (!open) { setShowInvite(false); setInviteResult(null); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Send className="h-5 w-5 text-primary" />Send Client Invitation</DialogTitle>
            <DialogDescription>Invite a client to set up their account on the portal.</DialogDescription>
          </DialogHeader>
          {inviteResult ? (
            <div className="space-y-4">
              <div className={cn("flex items-start gap-3 p-3 rounded-lg border text-sm", inviteResult.emailSent ? "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-800 dark:text-green-300" : "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300")}>
                {inviteResult.emailSent
                  ? <><MailCheck className="h-5 w-5 shrink-0 mt-0.5" /><div><p className="font-semibold">Email sent successfully</p><p className="text-xs mt-0.5">The invitation has been delivered to the recipient's inbox.</p></div></>
                  : <><MailX className="h-5 w-5 shrink-0 mt-0.5" /><div><p className="font-semibold">Email not sent</p><p className="text-xs mt-0.5">{inviteResult.emailError ?? "Copy the link below and share it with the client manually."}</p></div></>}
              </div>
              <div>
                <Label className="text-xs">Invite link</Label>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex-1 font-mono text-xs bg-muted px-3 py-2 rounded border truncate">{inviteLink(inviteResult.url)}</div>
                  <button
                    type="button"
                    onClick={() => copyText(inviteLink(inviteResult.url), "invite-url")}
                    className="p-2 rounded border hover:bg-muted shrink-0"
                  >
                    {copied === "invite-url" ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4 text-muted-foreground" />}
                  </button>
                </div>
              </div>
              <DialogFooter>
                <Button onClick={() => { setShowInvite(false); setInviteResult(null); }}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <Label className="text-xs">Email address <span className="text-red-500">*</span></Label>
                    <div className="relative mt-0.5">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input value={invEmail} onChange={e => setInvEmail(e.target.value)} placeholder="client@company.com" className="pl-9" type="email" autoFocus />
                    </div>
                  </div>
                  <div className="col-span-2">
                    <Label className="text-xs">Recipient name (optional)</Label>
                    <Input value={invName} onChange={e => setInvName(e.target.value)} placeholder="Jane Smith" className="mt-0.5" />
                  </div>
                  <div>
                    <Label className="text-xs">Role</Label>
                    <Select value={invRole} onValueChange={setInvRole}>
                      <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="client_owner">Client Owner</SelectItem>
                        <SelectItem value="client_viewer">Client Viewer</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Link to engagement (optional)</Label>
                    <Select value={invEngId} onValueChange={setInvEngId}>
                      <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">— None —</SelectItem>
                        {engagements.map(e => <SelectItem key={e.id} value={String(e.id)}>{e.title}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-2">
                    <Label className="text-xs">Flow Mode</Label>
                    <Select value={invFlowMode} onValueChange={setInvFlowMode}>
                      <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="self_directed">Self-directed — client advances phases independently</SelectItem>
                        <SelectItem value="consultant_led">Consultant-led — admin controls all phase advancement</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-2">
                    <Label className="text-xs">Personal message (optional)</Label>
                    <Textarea value={invMessage} onChange={e => setInvMessage(e.target.value)} placeholder="Add a personal note to include in the invitation email…" className="mt-0.5 resize-none h-20 text-sm" />
                  </div>
                </div>
                <div className="bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-lg p-3 text-xs text-blue-700 dark:text-blue-400">
                  <p>The recipient will receive a link to confirm their account and set a password. The link expires in 7 days.</p>
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setShowInvite(false)}>Cancel</Button>
                <Button type="button" onClick={handleSendInvite} disabled={inviting || !invEmail.trim()} className="gap-2">
                  {inviting ? <><Loader2 className="h-4 w-4 animate-spin" />Sending…</> : <><Send className="h-4 w-4" />Send Invitation</>}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Approve Result Dialog */}
      <Dialog open={!!approveResult} onOpenChange={open => { if (!open) setApproveResult(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-green-600" />Trial Workspace Created</DialogTitle>
            <DialogDescription><strong>{approveResult?.name}</strong> has been approved. The organisation, trial engagement, and invitation are ready.</DialogDescription>
          </DialogHeader>
          <div className={cn("flex items-start gap-3 p-3 rounded-lg border text-sm", approveResult?.emailSent ? "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-800 dark:text-green-300" : "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300")}>
            {approveResult?.emailSent
              ? <><MailCheck className="h-5 w-5 shrink-0 mt-0.5" /><div><p className="font-semibold">Email sent</p><p className="text-xs mt-0.5">The approval email has been sent to the applicant.</p></div></>
              : <><MailX className="h-5 w-5 shrink-0 mt-0.5" /><div><p className="font-semibold">Email not sent — share the link manually</p><p className="text-xs mt-0.5">{approveResult?.emailError ?? "Check Settings → Email Health for SMTP diagnostics."}</p></div></>}
          </div>
          {approveResult && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                {approveResult.organisationId && <div className="rounded border bg-muted/30 px-2 py-1.5"><span className="text-muted-foreground">Org</span> #{approveResult.organisationId}</div>}
                {approveResult.engagementId && <div className="rounded border bg-muted/30 px-2 py-1.5"><span className="text-muted-foreground">Engagement</span> #{approveResult.engagementId}</div>}
              </div>
              <div>
                <Label className="text-xs">Invite link</Label>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex-1 font-mono text-xs bg-muted px-3 py-2 rounded border truncate">{inviteLink(approveResult.url)}</div>
                  <button type="button" onClick={() => copyText(inviteLink(approveResult.url), "approve-url")} className="p-2 rounded border hover:bg-muted shrink-0">
                    {copied === "approve-url" ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4 text-muted-foreground" />}
                  </button>
                </div>
              </div>
            </div>
          )}
          <DialogFooter><Button onClick={() => setApproveResult(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create User Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-primary" />Create New User</DialogTitle>
            <DialogDescription>Add a consultant, admin, or client user directly to the platform.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div><Label className="text-xs">Full Name *</Label><Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Jane Smith" className="mt-0.5" autoFocus /></div>
            <div>
              <Label className="text-xs">Email Address *</Label>
              <div className="relative mt-0.5"><Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="jane@client.com" className="pl-9" type="email" /></div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <Label className="text-xs">Password</Label>
                <button type="button" onClick={() => { setAutoGenPassword(p => !p); setNewPassword(""); }} className={cn("text-xs flex items-center gap-1 px-2 py-0.5 rounded-full border transition-colors", autoGenPassword ? "bg-green-50 dark:bg-green-500/10 border-green-300 dark:border-green-500/40 text-green-700 dark:text-green-400" : "border-muted text-muted-foreground")}>
                  <RefreshCw className="h-3 w-3" />{autoGenPassword ? "Auto-generate" : "Set manually"}
                </button>
              </div>
              {autoGenPassword ? (
                <div className="flex items-center gap-2 border rounded-md px-3 py-2 bg-green-50 dark:bg-green-500/10 text-sm text-green-800 dark:text-green-300"><KeyRound className="h-4 w-4 shrink-0" /><span>A secure random password will be generated and shown after creation.</span></div>
              ) : (
                <div className="relative"><Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Minimum 8 characters" type={showPassword ? "text" : "password"} className="pl-9 pr-10" /><button type="button" onClick={() => setShowPassword(p => !p)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"><Eye className="h-4 w-4" /></button></div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Role *</Label>
                <Select value={newRole} onValueChange={v => { setNewRole(v); if (!["client_owner","client_viewer"].includes(v)) setNewFlowMode("self_directed"); }}><SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger><SelectContent>{ROLES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent></Select>
              </div>
              <div>
                <Label className={cn("text-xs", newEngType === "trial" && newOrgId === "none" ? "text-amber-600 dark:text-amber-400 font-semibold" : "")}>
                  Organisation{newEngType === "trial" ? " *" : ""}
                </Label>
                <div className={cn("mt-0.5 rounded-md", newEngType === "trial" && newOrgId === "none" ? "ring-2 ring-amber-400" : "")}>
                  <OrgCombobox orgs={orgs} value={newOrgId} onChange={setNewOrgId} />
                </div>
              </div>
            </div>
            {newRole === "client_owner" && (
              <div className="border-t pt-3">
                <Label className="text-xs">Engagement setup</Label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {([
                    { value: "none", label: "No engagement yet", desc: "Add to one later" },
                    { value: "trial", label: "Free trial", desc: "Creates a trial engagement" },
                  ] as const).map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setNewEngType(opt.value)}
                      className={cn(
                        "text-left p-3 rounded-lg border text-sm transition-all",
                        newEngType === opt.value
                          ? "border-primary bg-primary/5 text-primary"
                          : "border-muted hover:border-muted-foreground/30"
                      )}
                    >
                      <p className="font-medium text-xs">{opt.label}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{opt.desc}</p>
                    </button>
                  ))}
                </div>
                {newEngType === "trial" && newOrgId === "none" && (
                  <div className="mt-2 flex items-start gap-1.5 rounded-md bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/40 px-3 py-2">
                    <span className="text-amber-600 dark:text-amber-400 text-xs font-medium">⚠ Organisation required</span>
                    <span className="text-amber-700 dark:text-amber-300 text-xs">— select one above so the trial engagement can be created under it.</span>
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button
              type="button"
              onClick={handleCreate}
              disabled={creating || !newName.trim() || !newEmail.trim() || (!autoGenPassword && !newPassword) || (newEngType === "trial" && newOrgId === "none")}
              title={newEngType === "trial" && newOrgId === "none" ? "Select an organisation before creating a trial" : undefined}
            >
              {creating ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Creating…</> : "Create User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Created User Credentials Dialog */}
      <Dialog open={!!inviteCredentials} onOpenChange={open => { if (!open) { setInviteCredentials(null); setCopied(null); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-green-600" />User Created — Share Credentials</DialogTitle>
            <DialogDescription><strong>{inviteCredentials?.name}</strong> has been added. Share these credentials directly — the password is shown once only.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg p-3 text-xs text-amber-800 dark:text-amber-300">⚠️ <strong>Copy these credentials now.</strong> The password cannot be retrieved again.</div>
            {[{ label: "Email", val: inviteCredentials?.email ?? "", key: "ci-email" }, { label: "Password", val: inviteCredentials?.password ?? "", key: "ci-pass", mono: true }].map(f => (
              <div key={f.key} className="flex items-center justify-between gap-2 p-3 border rounded-lg bg-muted/30">
                <div className="min-w-0"><p className="text-xs text-muted-foreground mb-0.5">{f.label}</p><p className={cn("text-sm font-medium truncate", f.mono ? "font-mono tracking-wide font-bold" : "")}>{f.val}</p></div>
                <button type="button" onClick={() => copyText(f.val, f.key)} className="shrink-0 p-1.5 rounded hover:bg-muted">{copied === f.key ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4 text-muted-foreground" />}</button>
              </div>
            ))}
            <Button type="button" variant="outline" className="w-full gap-2" onClick={() => copyText(`Login to Actimise\nEmail: ${inviteCredentials?.email}\nPassword: ${inviteCredentials?.password}`, "ci-all")}>
              {copied === "ci-all" ? <><Check className="h-4 w-4 text-green-600" />Copied!</> : <><Copy className="h-4 w-4" />Copy All</>}
            </Button>
          </div>
          <DialogFooter><Button type="button" onClick={() => { setInviteCredentials(null); setCopied(null); }}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog open={!!editUser} onOpenChange={open => { if (!open) setEditUser(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Pencil className="h-5 w-5 text-primary" />Edit User</DialogTitle><DialogDescription>Update user details. Leave password blank to keep it unchanged.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div><Label className="text-xs">Full Name</Label><Input value={editDraft.name ?? ""} onChange={e => setEditDraft(d => ({ ...d, name: e.target.value }))} className="mt-0.5" /></div>
            <div><Label className="text-xs">Email Address</Label><div className="relative mt-0.5"><Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input value={editDraft.email ?? ""} onChange={e => setEditDraft(d => ({ ...d, email: e.target.value }))} className="pl-9" type="email" /></div></div>
            <div><Label className="text-xs">New Password <span className="text-muted-foreground">(leave blank to keep)</span></Label><div className="relative mt-0.5"><Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input value={newEditPassword} onChange={e => setNewEditPassword(e.target.value)} placeholder="Enter new password..." type={showPassword ? "text" : "password"} className="pl-9 pr-10" /><button type="button" onClick={() => setShowPassword(p => !p)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"><Eye className="h-4 w-4" /></button></div></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label className="text-xs">Role</Label><Select value={editDraft.role ?? "actimise_consultant"} onValueChange={v => setEditDraft(d => ({ ...d, role: v }))}><SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger><SelectContent>{ROLES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent></Select></div>
              <div>
                <Label className="text-xs">Organisation</Label>
                <OrgCombobox
                  orgs={orgs}
                  value={editDraft.organisationId ? String(editDraft.organisationId) : "none"}
                  onChange={v => setEditDraft(d => ({ ...d, organisationId: v === "none" ? null : parseInt(v, 10) }))}
                />
              </div>
            </div>
            {["client_owner", "client_viewer"].includes(editDraft.role ?? "") && (
              <div>
                <Label className="text-xs">Flow Mode</Label>
                <Select value={editDraft.flowMode ?? "self_directed"} onValueChange={v => setEditDraft(d => ({ ...d, flowMode: v }))}>
                  <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="self_directed">Self-directed — client progresses independently</SelectItem>
                    <SelectItem value="consultant_led">Consultant-led — consultant drives phase progression</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setEditUser(null)}>Cancel</Button>
            <Button type="button" onClick={handleSave} disabled={saving}>{saving ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Saving…</> : "Save Changes"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog open={!!deleteUser} onOpenChange={open => { if (!open) setDeleteUser(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Delete User?</DialogTitle><DialogDescription>This will permanently delete <strong>{deleteUser?.name}</strong> ({deleteUser?.email}). This action cannot be undone.</DialogDescription></DialogHeader>
          <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded p-3 text-xs text-amber-800 dark:text-amber-300"><AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" /><span>The user will lose all access immediately. Any engagement assignments will be unaffected.</span></div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDeleteUser(null)}>Cancel</Button>
            <Button type="button" variant="destructive" onClick={handleDelete} disabled={deleting}>{deleting ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Deleting…</> : "Delete User"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConsoleLayout>
  );
}
