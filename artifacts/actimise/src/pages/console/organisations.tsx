import { useState, useEffect } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Building2, Plus, Pencil, Trash2, Loader2, Search, Globe, Users, Briefcase,
  CheckCircle2, AlertTriangle, ChevronRight, BarChart2, Mail, Phone, User, StickyNote,
  X, UserPlus, ChevronLeft, Shield, UserCheck, Eye as EyeIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Organisation {
  id: number;
  name: string;
  sector: string | null;
  country: string | null;
  size: string | null;
  primaryContactName: string | null;
  primaryContactRole: string | null;
  primaryContactEmail: string | null;
  primaryContactPhone: string | null;
  relationshipNotes: string | null;
  nextActionNote: string | null;
  lastContactedAt: string | null;
  nextActionDate: string | null;
  createdAt: string;
}

interface Engagement {
  id: number;
  organisationId: number | null;
  currentPhase?: number;
}

interface OrgUser {
  id: number;
  name: string;
  email: string;
  role: string;
  organisationId: number | null;
}

const ORG_USER_ROLE_LABELS: Record<string, { label: string; icon: typeof User }> = {
  actimise_admin: { label: "Admin", icon: Shield },
  actimise_consultant: { label: "Consultant", icon: UserCheck },
  client_owner: { label: "Client Owner", icon: Building2 },
  client_viewer: { label: "Client Viewer", icon: EyeIcon },
};

const ORGS_PAGE_SIZE = 12;

const SECTORS = [
  "none", "Financial Services", "Healthcare", "Manufacturing", "Retail & Consumer",
  "Technology", "Energy & Utilities", "Public Sector", "Professional Services",
  "Transport & Logistics", "Construction & Real Estate", "Education", "Media & Entertainment",
  "Telecoms", "Pharma & Life Sciences", "Other",
];

const ORG_SIZES = ["none", "1–10", "11–50", "51–200", "201–500", "501–1,000", "1,001–5,000", "5,000+"];

const COUNTRIES = [
  "none", "United Kingdom", "United States", "Germany", "France", "Netherlands",
  "Australia", "Canada", "Singapore", "UAE", "Ireland", "Other",
];

const SECTOR_COLORS: Record<string, string> = {
  "Financial Services": "bg-blue-100 text-blue-700 dark:text-blue-400",
  "Healthcare": "bg-green-100 text-green-700 dark:text-green-400",
  "Manufacturing": "bg-orange-100 text-orange-700",
  "Technology": "bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300",
  "Public Sector": "bg-sky-100 text-sky-700",
  "Energy & Utilities": "bg-yellow-100 text-yellow-700",
  "Professional Services": "bg-rose-100 text-rose-700",
};

export default function OrganisationsPage() {
  const { token } = useAuth();
  const { toast } = useToast();

  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sectorFilter, setSectorFilter] = useState("all");

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSector, setNewSector] = useState("none");
  const [newCountry, setNewCountry] = useState("none");
  const [newSize, setNewSize] = useState("none");

  // Edit
  const [editOrg, setEditOrg] = useState<Organisation | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<Organisation>>({});
  const [saving, setSaving] = useState(false);

  // Delete confirm
  const [deleteOrg, setDeleteOrg] = useState<Organisation | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Members panel
  const [allUsers, setAllUsers] = useState<OrgUser[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [memberQ, setMemberQ] = useState("");
  const [showAddMember, setShowAddMember] = useState(false);
  const [removingMemberId, setRemovingMemberId] = useState<number | null>(null);
  const [addingMemberId, setAddingMemberId] = useState<number | null>(null);

  // Pagination
  const [orgsPage, setOrgsPage] = useState(1);

  const load = async () => {
    setLoading(true);
    try {
      const [orgData, engData] = await Promise.all([
        apiFetch<Organisation[]>("/organisations", token),
        apiFetch<Engagement[]>("/engagements", token),
      ]);
      setOrgs(orgData);
      setEngagements(engData);
    } catch (err: any) {
      toast({ title: "Failed to load organisations", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);
  useEffect(() => { setOrgsPage(1); }, [search, sectorFilter]);

  const openEdit = async (org: Organisation) => {
    setEditOrg(org);
    setEditDraft({ ...org });
    setMemberQ("");
    setShowAddMember(false);
    setLoadingMembers(true);
    try {
      const users = await apiFetch<OrgUser[]>("/users", token);
      setAllUsers(users);
    } catch { /* swallow — members just won't show */ }
    finally { setLoadingMembers(false); }
  };

  const handleRemoveMember = async (userId: number) => {
    setRemovingMemberId(userId);
    try {
      await apiFetch(`/users/${userId}`, token, { method: "PATCH", body: JSON.stringify({ organisationId: null }) });
      setAllUsers(prev => prev.map(u => u.id === userId ? { ...u, organisationId: null } : u));
    } catch (err: any) {
      toast({ title: "Failed to remove member", description: err.message, variant: "destructive" });
    } finally { setRemovingMemberId(null); }
  };

  const handleAddMember = async (userId: number) => {
    if (!editOrg) return;
    setAddingMemberId(userId);
    try {
      await apiFetch(`/users/${userId}`, token, { method: "PATCH", body: JSON.stringify({ organisationId: editOrg.id }) });
      setAllUsers(prev => prev.map(u => u.id === userId ? { ...u, organisationId: editOrg.id } : u));
      setMemberQ("");
      setShowAddMember(false);
    } catch (err: any) {
      toast({ title: "Failed to add member", description: err.message, variant: "destructive" });
    } finally { setAddingMemberId(null); }
  };

  const engCount = (orgId: number) => engagements.filter(e => e.organisationId === orgId).length;

  const filtered = orgs.filter(o => {
    const matchSearch = !search || o.name.toLowerCase().includes(search.toLowerCase()) || o.sector?.toLowerCase().includes(search.toLowerCase());
    const matchSector = sectorFilter === "all" || o.sector === sectorFilter;
    return matchSearch && matchSector;
  });
  const totalOrgPages = Math.ceil(filtered.length / ORGS_PAGE_SIZE);
  const pagedOrgs = filtered.slice((orgsPage - 1) * ORGS_PAGE_SIZE, orgsPage * ORGS_PAGE_SIZE);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const org = await apiFetch<Organisation>("/organisations", token, {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          sector: newSector === "none" ? null : newSector,
          country: newCountry === "none" ? null : newCountry,
          size: newSize === "none" ? null : newSize,
        }),
      });
      setOrgs(prev => [...prev, org].sort((a, b) => a.name.localeCompare(b.name)));
      toast({ title: `Organisation "${org.name}" created` });
      setNewName(""); setNewSector("none"); setNewCountry("none"); setNewSize("none");
      setShowCreate(false);
    } catch (err: any) {
      toast({ title: "Failed to create organisation", description: err.message, variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const handleSave = async () => {
    if (!editOrg) return;
    setSaving(true);
    try {
      const updated = await apiFetch<Organisation>(`/organisations/${editOrg.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({
          name: editDraft.name,
          sector: editDraft.sector === "none" ? null : editDraft.sector,
          country: editDraft.country === "none" ? null : editDraft.country,
          size: editDraft.size === "none" ? null : editDraft.size,
          primaryContactName: editDraft.primaryContactName ?? null,
          primaryContactRole: editDraft.primaryContactRole ?? null,
          primaryContactEmail: editDraft.primaryContactEmail ?? null,
          primaryContactPhone: editDraft.primaryContactPhone ?? null,
          relationshipNotes: editDraft.relationshipNotes ?? null,
          nextActionNote: editDraft.nextActionNote ?? null,
        }),
      });
      setOrgs(prev => prev.map(o => o.id === updated.id ? updated : o));
      toast({ title: "Organisation updated" });
      setEditOrg(null);
    } catch (err: any) {
      toast({ title: "Failed to update", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteOrg) return;
    setDeleting(true);
    try {
      await apiFetch(`/organisations/${deleteOrg.id}`, token, { method: "DELETE" });
      setOrgs(prev => prev.filter(o => o.id !== deleteOrg.id));
      toast({ title: `"${deleteOrg.name}" deleted` });
      setDeleteOrg(null);
    } catch (err: any) {
      toast({ title: "Failed to delete", description: err.message, variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  const sectorCounts = orgs.reduce<Record<string, number>>((acc, o) => {
    const s = o.sector ?? "Unknown";
    acc[s] = (acc[s] ?? 0) + 1;
    return acc;
  }, {});

  const topSectors = Object.entries(sectorCounts).sort(([, a], [, b]) => b - a).slice(0, 3);

  return (
    <ConsoleLayout title="Organisations">
      {/* ── Stats ─────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Building2 className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{orgs.length}</p>
                <p className="text-xs text-muted-foreground">Total Organisations</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-blue-50 dark:bg-blue-500/10 flex items-center justify-center">
                <Briefcase className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{engagements.length}</p>
                <p className="text-xs text-muted-foreground">Total Engagements</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-green-50 dark:bg-green-500/10 flex items-center justify-center">
                <BarChart2 className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{Object.keys(sectorCounts).length}</p>
                <p className="text-xs text-muted-foreground">Sectors Covered</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground font-medium mb-2">Top Sectors</p>
              {topSectors.length === 0 ? (
                <p className="text-xs text-muted-foreground">None yet</p>
              ) : topSectors.map(([sector, count]) => (
                <div key={sector} className="flex items-center justify-between text-xs">
                  <span className="truncate text-muted-foreground">{sector}</span>
                  <Badge variant="secondary" className="text-xs">{count}</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Client Mix Chart ──────────────────────────────────────────────── */}
      {orgs.length > 0 && Object.keys(sectorCounts).length > 0 && (
        <Card className="mb-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <BarChart2 className="h-4 w-4 text-primary" />
              Client Mix by Sector
            </CardTitle>
            <CardDescription>Distribution of {orgs.length} organisation{orgs.length !== 1 ? "s" : ""} across sectors</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {Object.entries(sectorCounts).sort(([, a], [, b]) => b - a).map(([sector, count]) => {
                const pct = Math.round((count / orgs.length) * 100);
                const color = SECTOR_COLORS[sector] ?? "bg-slate-100 dark:bg-muted/50 text-slate-600";
                const barColor = color.includes("blue") ? "bg-blue-400" : color.includes("green") ? "bg-green-400" : color.includes("violet") ? "bg-violet-400" : color.includes("orange") ? "bg-orange-400" : color.includes("sky") ? "bg-sky-400" : color.includes("yellow") ? "bg-yellow-400" : color.includes("rose") ? "bg-rose-400" : "bg-slate-400";
                return (
                  <div key={sector} className="flex items-center gap-3">
                    <div className="w-40 shrink-0">
                      <span className="text-xs text-muted-foreground truncate block">{sector}</span>
                    </div>
                    <div className="flex-1 bg-muted rounded-full h-2">
                      <div className={cn("h-2 rounded-full", barColor)} style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-center gap-2 shrink-0 w-20 justify-end">
                      <span className="text-xs font-medium">{count}</span>
                      <span className="text-xs text-muted-foreground">({pct}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Toolbar ───────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search organisations..."
            className="pl-9"
          />
        </div>
        <Select value={sectorFilter} onValueChange={setSectorFilter}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="All sectors" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sectors</SelectItem>
            {SECTORS.filter(s => s !== "none").map(s => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={() => setShowCreate(true)} className="gap-2 shrink-0">
          <Plus className="h-4 w-4" />
          New Organisation
        </Button>
      </div>

      {/* ── Organisation Grid ─────────────────────────────────────────────── */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 border-2 border-dashed rounded-xl text-muted-foreground">
          <Building2 className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium text-lg">No organisations found</p>
          <p className="text-sm mt-1">{orgs.length === 0 ? "Create your first client organisation to get started." : "Try adjusting your search or filters."}</p>
          {orgs.length === 0 && (
            <Button onClick={() => setShowCreate(true)} className="mt-4 gap-2">
              <Plus className="h-4 w-4" />Create Organisation
            </Button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pagedOrgs.map(org => {
            const count = engCount(org.id);
            const sectorColor = SECTOR_COLORS[org.sector ?? ""] ?? "bg-slate-100 dark:bg-muted/50 text-slate-600";
            return (
              <Card key={org.id} className="group hover:shadow-md transition-shadow">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <Building2 className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <CardTitle className="text-base truncate">{org.name}</CardTitle>
                        {org.country && (
                          <div className="flex items-center gap-1 mt-0.5">
                            <Globe className="h-3 w-3 text-muted-foreground" />
                            <span className="text-xs text-muted-foreground">{org.country}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-2">
                      <button
                        type="button"
                        onClick={() => openEdit(org)}
                        className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteOrg(org)}
                        className="h-7 w-7 flex items-center justify-center rounded hover:bg-red-100 dark:bg-red-500/15 text-red-500"
                        title={count > 0 ? "Has active engagements" : "Delete"}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {org.sector && (
                      <Badge className={cn("text-xs border-0", sectorColor)}>{org.sector}</Badge>
                    )}
                    {org.size && (
                      <Badge variant="outline" className="text-xs">
                        <Users className="h-3 w-3 mr-1" />{org.size}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Briefcase className="h-3.5 w-3.5" />
                      <span>{count} engagement{count !== 1 ? "s" : ""}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      Added {new Date(org.createdAt).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}
                    </span>
                  </div>
                  {org.primaryContactName && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <User className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{org.primaryContactName}{org.primaryContactRole ? ` · ${org.primaryContactRole}` : ""}</span>
                    </div>
                  )}
                  {org.nextActionNote && (
                    <div className="flex items-start gap-1.5 text-xs text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10 rounded px-2 py-1">
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span className="line-clamp-1">{org.nextActionNote}</span>
                    </div>
                  )}
                  {count > 0 && (() => {
                    const orgEngs = engagements.filter(e => e.organisationId === org.id);
                    const maxPhase = Math.max(...orgEngs.map((e: any) => e.currentPhase ?? 0));
                    const hasAnalysis = maxPhase >= 3;
                    return (
                      <div className={cn("flex items-center gap-1.5 text-xs rounded px-2 py-1", hasAnalysis ? "text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10" : "text-muted-foreground bg-muted/50")}>
                        {hasAnalysis ? <CheckCircle2 className="h-3.5 w-3.5" /> : <BarChart2 className="h-3.5 w-3.5" />}
                        {hasAnalysis ? "Analysis complete" : "Analysis pending"}
                      </div>
                    );
                  })()}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {totalOrgPages > 1 && filtered.length > 0 && (
        <div className="flex items-center justify-between mt-4">
          <p className="text-xs text-muted-foreground">
            Showing {(orgsPage - 1) * ORGS_PAGE_SIZE + 1}–{Math.min(orgsPage * ORGS_PAGE_SIZE, filtered.length)} of {filtered.length} organisations
          </p>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="outline" onClick={() => setOrgsPage(p => p - 1)} disabled={orgsPage === 1} className="h-7 w-7 p-0">
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="text-xs text-muted-foreground px-2">{orgsPage} / {totalOrgPages}</span>
            <Button size="sm" variant="outline" onClick={() => setOrgsPage(p => p + 1)} disabled={orgsPage === totalOrgPages} className="h-7 w-7 p-0">
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* ── Create Dialog ─────────────────────────────────────────────────── */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" />New Organisation
            </DialogTitle>
            <DialogDescription>Add a new client organisation to the platform.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Organisation Name *</Label>
              <Input
                value={newName}
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") handleCreate(); }}
                placeholder="e.g. Acme Corp, NHS Trust, Barclays"
                className="mt-0.5"
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Sector</Label>
                <Select value={newSector} onValueChange={setNewSector}>
                  <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SECTORS.map(s => <SelectItem key={s} value={s}>{s === "none" ? "— Select sector —" : s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Country</Label>
                <Select value={newCountry} onValueChange={setNewCountry}>
                  <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {COUNTRIES.map(c => <SelectItem key={c} value={c}>{c === "none" ? "— Select country —" : c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs">Organisation Size</Label>
              <Select value={newSize} onValueChange={setNewSize}>
                <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ORG_SIZES.map(s => <SelectItem key={s} value={s}>{s === "none" ? "— Select size —" : `${s} employees`}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="button" onClick={handleCreate} disabled={creating || !newName.trim()}>
              {creating ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Creating...</> : "Create Organisation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit Dialog ───────────────────────────────────────────────────── */}
      <Dialog open={!!editOrg} onOpenChange={open => { if (!open) setEditOrg(null); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-primary" />Edit Organisation
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Basic info */}
            <div>
              <Label className="text-xs">Organisation Name *</Label>
              <Input value={editDraft.name ?? ""} onChange={e => setEditDraft(d => ({ ...d, name: e.target.value }))} className="mt-0.5" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Sector</Label>
                <Select value={editDraft.sector ?? "none"} onValueChange={v => setEditDraft(d => ({ ...d, sector: v }))}>
                  <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>{SECTORS.map(s => <SelectItem key={s} value={s}>{s === "none" ? "— None —" : s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Country</Label>
                <Select value={editDraft.country ?? "none"} onValueChange={v => setEditDraft(d => ({ ...d, country: v }))}>
                  <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>{COUNTRIES.map(c => <SelectItem key={c} value={c}>{c === "none" ? "— None —" : c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs">Organisation Size</Label>
              <Select value={editDraft.size ?? "none"} onValueChange={v => setEditDraft(d => ({ ...d, size: v }))}>
                <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{ORG_SIZES.map(s => <SelectItem key={s} value={s}>{s === "none" ? "— None —" : `${s} employees`}</SelectItem>)}</SelectContent>
              </Select>
            </div>

            <Separator />
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <User className="h-3.5 w-3.5" />Primary Contact
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Name</Label>
                <Input value={editDraft.primaryContactName ?? ""} onChange={e => setEditDraft(d => ({ ...d, primaryContactName: e.target.value }))} placeholder="Jane Smith" className="mt-0.5" />
              </div>
              <div>
                <Label className="text-xs">Role / Title</Label>
                <Input value={editDraft.primaryContactRole ?? ""} onChange={e => setEditDraft(d => ({ ...d, primaryContactRole: e.target.value }))} placeholder="Operations Director" className="mt-0.5" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs flex items-center gap-1"><Mail className="h-3 w-3" />Email</Label>
                <Input value={editDraft.primaryContactEmail ?? ""} onChange={e => setEditDraft(d => ({ ...d, primaryContactEmail: e.target.value }))} type="email" placeholder="jane@example.com" className="mt-0.5" />
              </div>
              <div>
                <Label className="text-xs flex items-center gap-1"><Phone className="h-3 w-3" />Phone</Label>
                <Input value={editDraft.primaryContactPhone ?? ""} onChange={e => setEditDraft(d => ({ ...d, primaryContactPhone: e.target.value }))} placeholder="+44 7700 000000" className="mt-0.5" />
              </div>
            </div>

            <Separator />
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <StickyNote className="h-3.5 w-3.5" />Relationship Notes
            </p>
            <div>
              <Label className="text-xs">Relationship notes</Label>
              <Textarea value={editDraft.relationshipNotes ?? ""} onChange={e => setEditDraft(d => ({ ...d, relationshipNotes: e.target.value }))} placeholder="Key context about this client relationship..." className="mt-0.5 text-sm" rows={2} />
            </div>
            <div>
              <Label className="text-xs">Next action</Label>
              <Input value={editDraft.nextActionNote ?? ""} onChange={e => setEditDraft(d => ({ ...d, nextActionNote: e.target.value }))} placeholder="e.g. Send renewal proposal by end of month" className="mt-0.5" />
            </div>

            <Separator />
            {/* Members panel */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />Members
                </p>
                <Button
                  type="button" size="sm" variant="outline"
                  className="h-7 gap-1.5 text-xs"
                  onClick={() => { setShowAddMember(p => !p); setMemberQ(""); }}
                >
                  <UserPlus className="h-3.5 w-3.5" />Add
                </Button>
              </div>

              {/* Add-member search */}
              {showAddMember && (() => {
                const addable = allUsers.filter(u =>
                  u.organisationId !== editOrg?.id &&
                  (memberQ === "" || u.name.toLowerCase().includes(memberQ.toLowerCase()) || u.email.toLowerCase().includes(memberQ.toLowerCase()))
                );
                return (
                  <div className="mb-3 border rounded-lg bg-muted/30">
                    <div className="p-2 border-b">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          value={memberQ}
                          onChange={e => setMemberQ(e.target.value)}
                          placeholder="Search users to add…"
                          className="h-8 pl-8 text-sm"
                          autoFocus
                        />
                      </div>
                    </div>
                    <div className="max-h-36 overflow-y-auto py-1">
                      {addable.length === 0 ? (
                        <p className="px-3 py-2 text-xs text-muted-foreground italic">
                          {memberQ ? "No users match" : "All users are already in this organisation"}
                        </p>
                      ) : addable.map(u => {
                        const roleInfo = ORG_USER_ROLE_LABELS[u.role] ?? { label: u.role, icon: User };
                        const RoleIcon = roleInfo.icon;
                        return (
                          <button
                            key={u.id}
                            type="button"
                            disabled={addingMemberId === u.id}
                            onClick={() => handleAddMember(u.id)}
                            className="w-full flex items-center gap-3 px-3 py-2 hover:bg-muted text-sm text-left"
                          >
                            <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center text-xs font-semibold text-primary shrink-0">
                              {u.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="font-medium truncate text-xs">{u.name}</p>
                              <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0 text-muted-foreground">
                              <RoleIcon className="h-3 w-3" />
                              <span className="text-xs">{roleInfo.label}</span>
                            </div>
                            {addingMemberId === u.id && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Current members list */}
              {loadingMembers ? (
                <div className="flex items-center gap-2 py-3 text-muted-foreground text-xs">
                  <Loader2 className="h-4 w-4 animate-spin" />Loading members…
                </div>
              ) : (() => {
                const members = allUsers.filter(u => u.organisationId === editOrg?.id);
                return members.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2 italic">No users assigned to this organisation yet.</p>
                ) : (
                  <div className="space-y-1">
                    {members.map(u => {
                      const roleInfo = ORG_USER_ROLE_LABELS[u.role] ?? { label: u.role, icon: User };
                      const RoleIcon = roleInfo.icon;
                      return (
                        <div key={u.id} className="flex items-center gap-3 py-1.5 px-2 rounded hover:bg-muted/50 group">
                          <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center text-xs font-semibold text-primary shrink-0">
                            {u.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium truncate">{u.name}</p>
                            <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                          </div>
                          <div className="flex items-center gap-1 text-muted-foreground shrink-0">
                            <RoleIcon className="h-3 w-3" />
                            <span className="text-xs">{roleInfo.label}</span>
                          </div>
                          <button
                            type="button"
                            title="Remove from organisation"
                            disabled={removingMemberId === u.id}
                            onClick={() => handleRemoveMember(u.id)}
                            className="h-6 w-6 flex items-center justify-center rounded hover:bg-red-100 dark:hover:bg-red-500/15 text-muted-foreground hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            {removingMemberId === u.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setEditOrg(null)}>Cancel</Button>
            <Button type="button" onClick={handleSave} disabled={saving || !editDraft.name?.trim()}>
              {saving ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Saving...</> : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirm ────────────────────────────────────────────────── */}
      <Dialog open={!!deleteOrg} onOpenChange={open => { if (!open) setDeleteOrg(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Organisation?</DialogTitle>
            <DialogDescription>
              This will permanently delete <strong>{deleteOrg?.name}</strong>.
              {deleteOrg && engCount(deleteOrg.id) > 0 && (
                <span className="flex items-center gap-1.5 mt-2 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded p-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  This organisation has {engCount(deleteOrg.id)} engagement(s). Those will lose their organisation link.
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDeleteOrg(null)}>Cancel</Button>
            <Button type="button" variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Deleting...</> : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConsoleLayout>
  );
}
