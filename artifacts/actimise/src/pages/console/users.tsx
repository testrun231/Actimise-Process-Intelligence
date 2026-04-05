import { useState, useEffect } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Users, Plus, Pencil, Trash2, Loader2, Search, Shield, UserCheck, Eye,
  Building2, AlertTriangle, Lock, Mail, Copy, Check, KeyRound, RefreshCw
} from "lucide-react";
import { cn } from "@/lib/utils";

interface User {
  id: number;
  email: string;
  name: string;
  role: string;
  organisationId: number | null;
  createdAt: string;
}

interface Organisation {
  id: number;
  name: string;
}

const ROLES = [
  { value: "actimise_admin", label: "Actimise Admin", color: "bg-red-100 text-red-700", icon: Shield },
  { value: "actimise_consultant", label: "Consultant", color: "bg-blue-100 text-blue-700", icon: UserCheck },
  { value: "client_owner", label: "Client Owner", color: "bg-green-100 text-green-700", icon: Building2 },
  { value: "client_viewer", label: "Client Viewer", color: "bg-slate-100 text-slate-600", icon: Eye },
];

const getRoleInfo = (role: string) => ROLES.find(r => r.value === role) ?? { label: role, color: "bg-slate-100 text-slate-600", icon: Users };

export default function UsersPage() {
  const { token, user: currentUser } = useAuth();
  const { toast } = useToast();
  const isAdmin = currentUser?.role === "actimise_admin";

  const [users, setUsers] = useState<User[]>([]);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  // Create
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [autoGenPassword, setAutoGenPassword] = useState(true);
  const [newRole, setNewRole] = useState("actimise_consultant");
  const [newOrgId, setNewOrgId] = useState("none");

  // Invite credentials dialog
  const [inviteCredentials, setInviteCredentials] = useState<{ name: string; email: string; password: string; role: string } | null>(null);
  const [copied, setCopied] = useState<"email" | "password" | "all" | null>(null);

  // Edit
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<User & { password?: string }>>({});
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [newEditPassword, setNewEditPassword] = useState("");

  // Delete
  const [deleteUser, setDeleteUser] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [userData, orgData] = await Promise.all([
        apiFetch<User[]>("/users", token),
        apiFetch<Organisation[]>("/organisations", token),
      ]);
      setUsers(userData);
      setOrgs(orgData);
    } catch (err: any) {
      toast({ title: "Failed to load users", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const orgName = (id: number | null) => id ? (orgs.find(o => o.id === id)?.name ?? "Unknown Org") : null;

  const filtered = users.filter(u => {
    const matchSearch = !search || u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase());
    const matchRole = roleFilter === "all" || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  const roleCounts = ROLES.map(r => ({ ...r, count: users.filter(u => u.role === r.value).length }));

  const copyToClipboard = (text: string, field: "email" | "password" | "all") => {
    navigator.clipboard.writeText(text);
    setCopied(field);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleCreate = async () => {
    if (!newName.trim() || !newEmail.trim()) return;
    if (!autoGenPassword && !newPassword) return;
    setCreating(true);
    try {
      const result = await apiFetch<User & { tempPassword?: string }>("/users", token, {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          ...(autoGenPassword ? {} : { password: newPassword }),
          role: newRole,
          organisationId: newOrgId === "none" ? null : parseInt(newOrgId, 10),
        }),
      });
      setUsers(prev => [...prev, result].sort((a, b) => a.name.localeCompare(b.name)));
      setNewName(""); setNewEmail(""); setNewPassword(""); setAutoGenPassword(true); setNewRole("actimise_consultant"); setNewOrgId("none");
      setShowCreate(false);
      // Show the credentials — either the admin-set password or the auto-generated one
      const passwordToShow = result.tempPassword ?? (autoGenPassword ? "(set by admin)" : newPassword);
      setInviteCredentials({ name: result.name, email: result.email, password: passwordToShow, role: result.role });
    } catch (err: any) {
      toast({ title: "Failed to create user", description: err.message, variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const handleSave = async () => {
    if (!editUser) return;
    setSaving(true);
    try {
      const body: Record<string, any> = {
        name: editDraft.name,
        email: editDraft.email,
        role: editDraft.role,
        organisationId: editDraft.organisationId === null ? null : editDraft.organisationId,
      };
      if (newEditPassword) body.password = newEditPassword;
      const updated = await apiFetch<User>(`/users/${editUser.id}`, token, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
      toast({ title: "User updated" });
      setEditUser(null); setNewEditPassword("");
    } catch (err: any) {
      toast({ title: "Failed to update user", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteUser) return;
    setDeleting(true);
    try {
      await apiFetch(`/users/${deleteUser.id}`, token, { method: "DELETE" });
      setUsers(prev => prev.filter(u => u.id !== deleteUser.id));
      toast({ title: `"${deleteUser.name}" deleted` });
      setDeleteUser(null);
    } catch (err: any) {
      toast({ title: "Failed to delete user", description: err.message, variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ConsoleLayout title="Users">
      {/* ── Role Stats ────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {roleCounts.map(({ value, label, color, icon: Icon, count }) => (
          <Card key={value} className="cursor-pointer hover:shadow-sm transition-shadow" onClick={() => setRoleFilter(roleFilter === value ? "all" : value)}>
            <CardContent className="pt-5">
              <div className="flex items-center gap-3">
                <div className={cn("h-10 w-10 rounded-lg flex items-center justify-center", color.replace("text-", "").split(" ")[0] + "/20")}>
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

      {/* ── Toolbar ───────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by name or email..."
            className="pl-9"
          />
        </div>
        <Select value={roleFilter} onValueChange={setRoleFilter}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="All roles" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Roles</SelectItem>
            {ROLES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button onClick={() => setShowCreate(true)} className="gap-2 shrink-0">
          <Plus className="h-4 w-4" />New User
        </Button>
      </div>

      {/* ── Users Table ───────────────────────────────────────────────────── */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 border-2 border-dashed rounded-xl text-muted-foreground">
          <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium text-lg">No users found</p>
          <p className="text-sm mt-1">{users.length === 0 ? "Create the first user to get started." : "Try adjusting your search or filters."}</p>
          {users.length === 0 && (
            <Button onClick={() => setShowCreate(true)} className="mt-4 gap-2">
              <Plus className="h-4 w-4" />Create User
            </Button>
          )}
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
              {filtered.map(u => {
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
                          <div className="sm:hidden mt-1">
                            <Badge className={cn("text-xs border-0", roleInfo.color)}>{roleInfo.label}</Badge>
                          </div>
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
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell text-xs text-muted-foreground">
                      {new Date(u.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <button
                          type="button"
                          onClick={() => { setEditUser(u); setEditDraft({ ...u }); setNewEditPassword(""); }}
                          className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground"
                          title="Edit"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {isAdmin && !isSelf && (
                          <button
                            type="button"
                            onClick={() => setDeleteUser(u)}
                            className="h-7 w-7 flex items-center justify-center rounded hover:bg-red-100 text-red-500"
                            title="Delete"
                          >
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
        </div>
      )}

      {/* ── Create Dialog ─────────────────────────────────────────────────── */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />Create New User
            </DialogTitle>
            <DialogDescription>Add a consultant, admin, or client user to the platform.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label className="text-xs">Full Name *</Label>
                <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Jane Smith" className="mt-0.5" autoFocus />
              </div>
              <div className="col-span-2">
                <Label className="text-xs">Email Address *</Label>
                <div className="relative mt-0.5">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="jane@client.com" className="pl-9" type="email" />
                </div>
              </div>
              <div className="col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <Label className="text-xs">Password</Label>
                  <button
                    type="button"
                    onClick={() => { setAutoGenPassword(p => !p); setNewPassword(""); }}
                    className={cn("text-xs flex items-center gap-1 px-2 py-0.5 rounded-full border transition-colors", autoGenPassword ? "bg-green-50 border-green-300 text-green-700" : "border-muted text-muted-foreground")}
                  >
                    <RefreshCw className="h-3 w-3" />{autoGenPassword ? "Auto-generate (recommended)" : "Set manually"}
                  </button>
                </div>
                {autoGenPassword ? (
                  <div className="flex items-center gap-2 border rounded-md px-3 py-2 bg-green-50 text-sm text-green-800">
                    <KeyRound className="h-4 w-4 shrink-0" />
                    <span>A secure random password will be generated and shown to you after creation.</span>
                  </div>
                ) : (
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      type={showPassword ? "text" : "password"}
                      className="pl-9 pr-10"
                    />
                    <button type="button" onClick={() => setShowPassword(p => !p)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      <Eye className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
              <div>
                <Label className="text-xs">Role *</Label>
                <Select value={newRole} onValueChange={setNewRole}>
                  <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Organisation</Label>
                <Select value={newOrgId} onValueChange={setNewOrgId}>
                  <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— None —</SelectItem>
                    {orgs.map(o => <SelectItem key={o.id} value={String(o.id)}>{o.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded p-3 text-xs text-blue-800">
              <p className="font-semibold mb-1">Role guide:</p>
              <p>• <strong>Actimise Admin</strong> — full platform access, manage users &amp; orgs</p>
              <p>• <strong>Consultant</strong> — manage engagements, run all phases</p>
              <p>• <strong>Client Owner</strong> — portal access, approve deliverables</p>
              <p>• <strong>Client Viewer</strong> — portal read-only access</p>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="button" onClick={handleCreate} disabled={creating || !newName.trim() || !newEmail.trim() || (!autoGenPassword && !newPassword)}>
              {creating ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Creating...</> : "Create User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Invite Credentials Dialog ─────────────────────────────────────── */}
      <Dialog open={!!inviteCredentials} onOpenChange={open => { if (!open) { setInviteCredentials(null); setCopied(null); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-green-600" />User Created — Share Credentials
            </DialogTitle>
            <DialogDescription>
              <strong>{inviteCredentials?.name}</strong> has been added. Share these login credentials with them directly — this is the only time the password is shown.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
              ⚠️ <strong>Copy and share these credentials now.</strong> The password cannot be retrieved again — you can reset it later from the Users page if needed.
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 p-3 border rounded-lg bg-muted/30">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground mb-0.5">Email</p>
                  <p className="font-mono text-sm font-medium truncate">{inviteCredentials?.email}</p>
                </div>
                <button type="button" onClick={() => copyToClipboard(inviteCredentials?.email ?? "", "email")} className="shrink-0 p-1.5 rounded hover:bg-muted">
                  {copied === "email" ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4 text-muted-foreground" />}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 p-3 border rounded-lg bg-muted/30">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground mb-0.5">Password</p>
                  <p className="font-mono text-sm font-bold tracking-wide">{inviteCredentials?.password}</p>
                </div>
                <button type="button" onClick={() => copyToClipboard(inviteCredentials?.password ?? "", "password")} className="shrink-0 p-1.5 rounded hover:bg-muted">
                  {copied === "password" ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4 text-muted-foreground" />}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 p-3 border rounded-lg bg-muted/30">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground mb-0.5">Role</p>
                  <p className="text-sm">{getRoleInfo(inviteCredentials?.role ?? "").label}</p>
                </div>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full gap-2"
              onClick={() => {
                copyToClipboard(`Login to Actimise\nEmail: ${inviteCredentials?.email}\nPassword: ${inviteCredentials?.password}`, "all");
              }}
            >
              {copied === "all" ? <><Check className="h-4 w-4 text-green-600" />Copied!</> : <><Copy className="h-4 w-4" />Copy All Credentials</>}
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => { setInviteCredentials(null); setCopied(null); }}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit Dialog ───────────────────────────────────────────────────── */}
      <Dialog open={!!editUser} onOpenChange={open => { if (!open) setEditUser(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-primary" />Edit User
            </DialogTitle>
            <DialogDescription>Update user details. Leave password blank to keep it unchanged.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Full Name</Label>
              <Input value={editDraft.name ?? ""} onChange={e => setEditDraft(d => ({ ...d, name: e.target.value }))} className="mt-0.5" />
            </div>
            <div>
              <Label className="text-xs">Email Address</Label>
              <div className="relative mt-0.5">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input value={editDraft.email ?? ""} onChange={e => setEditDraft(d => ({ ...d, email: e.target.value }))} className="pl-9" type="email" />
              </div>
            </div>
            <div>
              <Label className="text-xs">New Password <span className="text-muted-foreground">(leave blank to keep)</span></Label>
              <div className="relative mt-0.5">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={newEditPassword}
                  onChange={e => setNewEditPassword(e.target.value)}
                  placeholder="Enter new password..."
                  type={showPassword ? "text" : "password"}
                  className="pl-9 pr-10"
                />
                <button type="button" onClick={() => setShowPassword(p => !p)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                  <Eye className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Role</Label>
                <Select value={editDraft.role ?? "actimise_consultant"} onValueChange={v => setEditDraft(d => ({ ...d, role: v }))}>
                  <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Organisation</Label>
                <Select
                  value={editDraft.organisationId ? String(editDraft.organisationId) : "none"}
                  onValueChange={v => setEditDraft(d => ({ ...d, organisationId: v === "none" ? null : parseInt(v, 10) }))}
                >
                  <SelectTrigger className="mt-0.5 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— None —</SelectItem>
                    {orgs.map(o => <SelectItem key={o.id} value={String(o.id)}>{o.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setEditUser(null)}>Cancel</Button>
            <Button type="button" onClick={handleSave} disabled={saving}>
              {saving ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Saving...</> : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirm ────────────────────────────────────────────────── */}
      <Dialog open={!!deleteUser} onOpenChange={open => { if (!open) setDeleteUser(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete User?</DialogTitle>
            <DialogDescription>
              This will permanently delete <strong>{deleteUser?.name}</strong> ({deleteUser?.email}). This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>The user will lose all access immediately. Any engagement assignments will be unaffected.</span>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDeleteUser(null)}>Cancel</Button>
            <Button type="button" variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Deleting...</> : "Delete User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConsoleLayout>
  );
}
