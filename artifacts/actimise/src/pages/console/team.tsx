import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Users, ShieldCheck, Eye, Pencil, Crown, Shield, Loader2, Info, AlertTriangle, ChevronLeft
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

interface TeamMember {
  id: number; userId: number; engagementId: number; role: string;
  email: string; name?: string; globalRole?: string;
}

const WORKSPACE_ROLES = [
  { value: "owner", label: "Owner", description: "Full control — can manage team, approve mappings, sign off, and delete sources", icon: Crown, colour: "text-amber-600 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" },
  { value: "admin", label: "Admin", description: "Can manage evidence, confirm steps, resolve conflicts, and export outputs", icon: ShieldCheck, colour: "text-violet-600 bg-violet-50 border-violet-200" },
  { value: "editor", label: "Editor", description: "Can upload evidence, add manual steps, and update session data", icon: Pencil, colour: "text-blue-600 bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30" },
  { value: "reviewer", label: "Reviewer", description: "Can review and comment on steps and mappings but cannot edit", icon: Shield, colour: "text-slate-600 bg-slate-50 dark:bg-muted/30 border-slate-200 dark:border-slate-700" },
  { value: "viewer", label: "Viewer", description: "Read-only access — can see all engagement data but cannot make changes", icon: Eye, colour: "text-muted-foreground bg-muted/40 border-border" },
];

const LEGACY_ROLE_MAP: Record<string, string> = {
  client_owner: "owner",
  client_member: "editor",
};

function normaliseRole(role: string): string {
  return LEGACY_ROLE_MAP[role] ?? (WORKSPACE_ROLES.find(r => r.value === role) ? role : "editor");
}

function RoleBadge({ role }: { role: string }) {
  const r = WORKSPACE_ROLES.find(x => x.value === role);
  if (!r) return <Badge variant="outline">{role}</Badge>;
  const Icon = r.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-medium", r.colour)}>
      <Icon className="h-3 w-3" />{r.label}
    </span>
  );
}

export default function TeamPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Record<number, boolean>>({});
  const [pendingRoles, setPendingRoles] = useState<Record<number, string>>({});

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch<{ members: TeamMember[] }>(`/engagements/${engId}/team`, token);
        setMembers(res.members);
        const initial: Record<number, string> = {};
        res.members.forEach(m => { initial[m.id] = normaliseRole(m.role); });
        setPendingRoles(initial);
      } catch (err: any) {
        toast({ title: "Failed to load team", description: err.message, variant: "destructive" });
      } finally { setLoading(false); }
    })();
  }, [engId]);

  const saveRole = async (memberId: number, userId: number, newRole: string) => {
    setSaving(prev => ({ ...prev, [memberId]: true }));
    try {
      await apiFetch(`/engagements/${engId}/team/${userId}/role`, token, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: newRole }),
      });
      setMembers(prev => prev.map(m => m.id === memberId ? { ...m, role: newRole } : m));
      toast({ title: "Role updated" });
    } catch (err: any) {
      toast({ title: "Failed to update role", description: err.message, variant: "destructive" });
    } finally { setSaving(prev => ({ ...prev, [memberId]: false })); }
  };

  return (
    <ConsoleLayout>
      <div className="max-w-3xl mx-auto space-y-6 py-6 px-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setLocation(`/console/engagement/${engId}/capture`)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <Users className="h-6 w-6 text-blue-600" />
              Workspace Team & Roles
            </h1>
            <p className="text-muted-foreground mt-1">
              Manage who has access to this engagement and what they can do. Roles control permissions for evidence upload, step confirmation, conflict resolution, and sign-off.
            </p>
          </div>
        </div>

        {/* Role tiers reference */}
        <Card className="border-slate-200 dark:border-slate-700">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Info className="h-4 w-4 text-muted-foreground" />Role Hierarchy
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            {WORKSPACE_ROLES.map(r => {
              const Icon = r.icon;
              return (
                <div key={r.value} className={cn("rounded-lg border p-3 text-center", r.colour)}>
                  <Icon className="h-4 w-4 mx-auto mb-1" />
                  <p className="text-xs font-semibold">{r.label}</p>
                  <p className="text-xs mt-1 leading-tight opacity-80">{r.description.split(" — ")[0]}</p>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Permissions matrix */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Permissions by Role</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 pr-4 font-medium text-muted-foreground">Action</th>
                  {WORKSPACE_ROLES.map(r => (
                    <th key={r.value} className="py-2 px-2 text-center font-medium">{r.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {[
                  ["Upload evidence", true, true, true, false, false],
                  ["Approve column mappings", true, true, false, false, false],
                  ["Confirm / reject steps", true, true, false, false, false],
                  ["Resolve conflicts", true, true, false, false, false],
                  ["Sign off capture", true, true, false, false, false],
                  ["Delete evidence sources", true, true, false, false, false],
                  ["Manage team members", true, true, false, false, false],
                  ["View all engagement data", true, true, true, true, true],
                  ["Add review comments", true, true, true, true, false],
                ].map(([label, ...perms]) => (
                  <tr key={String(label)}>
                    <td className="py-2 pr-4 text-muted-foreground">{String(label)}</td>
                    {perms.map((allowed, i) => (
                      <td key={i} className="py-2 px-2 text-center">
                        {allowed
                          ? <span className="text-green-600 font-bold">✓</span>
                          : <span className="text-slate-300">—</span>
                        }
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {/* Team members */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
            Current Team ({members.length})
          </h2>
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-lg" />)
          ) : members.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-muted-foreground text-sm">
                No team members have been added to this engagement yet.
              </CardContent>
            </Card>
          ) : (
            members.map(m => {
              const current = normaliseRole(m.role);
              const pending = pendingRoles[m.id] ?? current;
              const changed = pending !== current;
              return (
                <Card key={m.id} className={cn("border", changed && "border-blue-300 bg-blue-50 dark:bg-blue-500/10/30")}>
                  <CardContent className="p-4 flex items-center gap-4">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-slate-600 to-slate-800 flex items-center justify-center text-white text-sm font-bold shrink-0">
                      {(m.name ?? m.email).charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{m.name ?? m.email}</p>
                      <p className="text-xs text-muted-foreground truncate">{m.email}</p>
                      {m.globalRole && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Platform role: <span className="font-medium">{m.globalRole}</span>
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Select
                        value={pending}
                        onValueChange={val => setPendingRoles(prev => ({ ...prev, [m.id]: val }))}
                      >
                        <SelectTrigger className="w-36 h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {WORKSPACE_ROLES.map(r => (
                            <SelectItem key={r.value} value={r.value} className="text-xs">
                              {r.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {changed && (
                        <Button
                          size="sm"
                          className="h-8 text-xs"
                          disabled={saving[m.id]}
                          onClick={() => saveRole(m.id, m.userId, pending)}
                        >
                          {saving[m.id] ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>

        <Card className="border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10">
          <CardContent className="p-4 flex items-start gap-3">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-800 dark:text-amber-300">
              Role changes take effect immediately. Reducing a member from Owner to Viewer will prevent them from uploading evidence or confirming steps on their next page load. Actimise consultants always retain full access regardless of workspace role.
            </p>
          </CardContent>
        </Card>
      </div>
    </ConsoleLayout>
  );
}
