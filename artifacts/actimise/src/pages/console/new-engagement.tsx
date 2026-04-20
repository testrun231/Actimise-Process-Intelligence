import { useState, useEffect } from "react";
import { useLocation, useSearch } from "wouter";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Plus, Building2, Users, Link2, X, Shield, UserCheck, Eye,
  Layers, ChevronRight, Loader2, LayoutTemplate, ChevronDown, Check, Lock, FlaskConical, Search
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { DisclaimerModal, DISCLAIMER_VERSION } from "@/components/DisclaimerModal";

interface Organisation { id: number; name: string; sector: string | null; }
interface Engagement { id: number; title: string; organisationName: string | null; currentPhase: number; }
interface User { id: number; name: string; email: string; role: string; }
interface Template { id: number; name: string; description: string | null; sector: string | null; phaseCount: number; }

const ROLE_COLORS: Record<string, string> = {
  actimise_admin: "bg-red-100 text-red-700", actimise_consultant: "bg-blue-100 text-blue-700",
  client_owner: "bg-green-100 text-green-700", client_viewer: "bg-slate-100 text-slate-600",
};

const ACCESS_ROLE_OPTIONS = [
  { value: "lead_consultant", label: "Lead Consultant" },
  { value: "consultant", label: "Consultant" },
  { value: "client_owner", label: "Client Owner" },
  { value: "client_viewer", label: "Client Viewer" },
];

export default function NewEngagementPage() {
  const [, setLocation] = useLocation();
  const searchStr = useSearch();
  const { token } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [disclaimerSigning, setDisclaimerSigning] = useState(false);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [showNewOrg, setShowNewOrg] = useState(false);

  // Parse ?parent= from URL
  const parentFromUrl = new URLSearchParams(searchStr).get("parent");

  const [form, setForm] = useState({
    title: "",
    description: "",
    organisationId: "",
    parentEngagementId: parentFromUrl ?? "none",
  });
  const [clientCanAdvancePhase, setClientCanAdvancePhase] = useState(false);
  const [isFreeTrialEngagement, setIsFreeTrialEngagement] = useState(false);

  const [orgForm, setOrgForm] = useState({ name: "", sector: "", country: "" });
  const [assignedUsers, setAssignedUsers] = useState<{ userId: number; name: string; email: string; role: string; accessRole: string }[]>([]);
  const [addUserDraft, setAddUserDraft] = useState({ userId: "none", accessRole: "consultant" });

  // Template state
  const [templates, setTemplates] = useState<Template[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [applyingTemplate, setApplyingTemplate] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<Organisation[]>("/organisations", token),
      apiFetch<Engagement[]>("/engagements", token),
      apiFetch<User[]>("/users", token),
    ]).then(([os, engs, us]) => {
      setOrgs(os);
      setEngagements(engs);
      setAllUsers(us);

      // If parent is set, auto-fill the org from parent engagement
      if (parentFromUrl) {
        const parent = engs.find(e => e.id === parseInt(parentFromUrl, 10));
        if (parent) {
          const parentEngObj = os.find(o => o.name === parent.organisationName);
          if (parentEngObj) setForm(f => ({ ...f, organisationId: String(parentEngObj.id) }));
        }
      }
    }).catch(() => {});
  }, [token, parentFromUrl]);

  // Load templates lazily when panel opened
  useEffect(() => {
    if (showTemplates && templates.length === 0) {
      apiFetch<Template[]>("/templates", token).then(setTemplates).catch(() => {});
    }
  }, [showTemplates, token]);

  const parentEng = engagements.find(e => String(e.id) === form.parentEngagementId);
  const usersNotAssigned = allUsers.filter(u => !assignedUsers.find(a => a.userId === u.id));

  const addUserToList = () => {
    if (addUserDraft.userId === "none") return;
    const user = allUsers.find(u => u.id === parseInt(addUserDraft.userId, 10));
    if (!user) return;
    setAssignedUsers(prev => [...prev, {
      userId: user.id, name: user.name, email: user.email, role: user.role,
      accessRole: addUserDraft.accessRole,
    }]);
    setAddUserDraft({ userId: "none", accessRole: "consultant" });
  };

  const handleCreateOrg = async () => {
    if (!orgForm.name) { toast({ title: "Organisation name required", variant: "destructive" }); return; }
    try {
      const org = await apiFetch<{ id: number; name: string }>("/organisations", token, {
        method: "POST", body: JSON.stringify(orgForm),
      });
      setOrgs(prev => [...prev, { ...org, sector: null }]);
      setForm(f => ({ ...f, organisationId: org.id.toString() }));
      setShowNewOrg(false);
      toast({ title: "Organisation created" });
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.organisationId) {
      toast({ title: "Title and organisation are required", variant: "destructive" }); return;
    }
    // Show disclaimer modal before creating
    setShowDisclaimer(true);
  };

  const handleDisclaimerAccept = async (signerName: string) => {
    setDisclaimerSigning(true);
    try {
      const eng = await apiFetch<{ id: number }>("/engagements", token, {
        method: "POST",
        body: JSON.stringify({
          title: form.title.trim(),
          description: form.description.trim() || null,
          organisationId: parseInt(form.organisationId, 10),
          parentEngagementId: form.parentEngagementId !== "none" ? parseInt(form.parentEngagementId, 10) : null,
          clientCanAdvancePhase,
          isFreeTrialEngagement,
          userIds: assignedUsers.map(u => ({ userId: u.userId, role: u.accessRole })),
        }),
      });
      // Save the disclaimer signature linked to this engagement
      await apiFetch("/disclaimers", token, {
        method: "POST",
        body: JSON.stringify({
          engagementId: eng.id,
          signerName,
          disclaimerVersion: DISCLAIMER_VERSION,
        }),
      });
      // Apply template if one was selected
      if (selectedTemplate) {
        setApplyingTemplate(true);
        await apiFetch(`/templates/${selectedTemplate.id}/apply/${eng.id}`, token, { method: "POST" }).catch(() => {});
        setApplyingTemplate(false);
      }
      toast({ title: "Engagement created", description: selectedTemplate ? `Template "${selectedTemplate.name}" applied.` : "Disclaimer signed and recorded." });
      setLocation(`/console/engagement/${eng.id}/discovery`);
    } catch (err: any) {
      toast({ title: "Failed to create", description: err.message, variant: "destructive" });
    } finally {
      setDisclaimerSigning(false);
      setShowDisclaimer(false);
      setLoading(false);
    }
  };

  return (
    <ConsoleLayout title="New Engagement">
      <DisclaimerModal
        open={showDisclaimer}
        onAccept={handleDisclaimerAccept}
        onCancel={() => setShowDisclaimer(false)}
        loading={disclaimerSigning}
      />
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold">New Engagement</h1>
          <p className="text-muted-foreground">Start a new process intelligence engagement or workstream</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* ── Start from Template ──────────────────────────────────────── */}
          <Card className={cn(selectedTemplate ? "ring-2 ring-primary/40" : "")}>
            <button
              type="button"
              className="w-full flex items-center justify-between px-5 py-4 text-left"
              onClick={() => setShowTemplates(s => !s)}
            >
              <div className="flex items-center gap-2.5">
                <LayoutTemplate className="h-5 w-5 text-primary shrink-0" />
                <div>
                  <p className="font-medium text-sm">
                    {selectedTemplate ? `Template: ${selectedTemplate.name}` : "Start from a Template"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {selectedTemplate ? "Click to change or remove template" : "Pre-fill engagement structure from a saved template"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {selectedTemplate && (
                  <button
                    type="button"
                    className="text-xs text-muted-foreground hover:text-destructive underline mr-1"
                    onClick={e => { e.stopPropagation(); setSelectedTemplate(null); }}
                  >
                    Clear
                  </button>
                )}
                <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", showTemplates ? "rotate-180" : "")} />
              </div>
            </button>
            {showTemplates && (
              <CardContent className="border-t pt-4 pb-5">
                {templates.length === 0 ? (
                  <div className="flex items-center justify-center py-6 text-muted-foreground gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="text-sm">Loading templates…</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {templates.map(t => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => { setSelectedTemplate(t); setShowTemplates(false); }}
                        className={cn(
                          "w-full flex items-center justify-between p-3 rounded-lg border text-left transition-colors hover:bg-muted",
                          selectedTemplate?.id === t.id ? "border-primary bg-primary/5" : "border-border"
                        )}
                      >
                        <div>
                          <p className="text-sm font-medium">{t.name}</p>
                          {t.description && <p className="text-xs text-muted-foreground mt-0.5">{t.description}</p>}
                          {t.sector && <Badge className="mt-1 text-xs border-0 bg-blue-100 text-blue-700">{t.sector}</Badge>}
                        </div>
                        {selectedTemplate?.id === t.id && <Check className="h-4 w-4 text-primary shrink-0" />}
                      </button>
                    ))}
                  </div>
                )}
              </CardContent>
            )}
          </Card>

          {/* ── Basic Details ────────────────────────────────────────────── */}
          <Card>
            <CardHeader><CardTitle>Engagement Details</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="title">Engagement Title *</Label>
                <Input
                  id="title" autoFocus
                  placeholder="e.g. Accounts Payable Process Review"
                  value={form.title}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="description">Scope / Description</Label>
                <Textarea
                  id="description"
                  placeholder="Brief description of the engagement scope, objectives, or focus area..."
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  className="mt-1" rows={3}
                />
              </div>
            </CardContent>
          </Card>

          {/* ── Client Organisation ──────────────────────────────────────── */}
          <Card>
            <CardHeader>
              <CardTitle>Client Organisation</CardTitle>
              <CardDescription>Select an existing client or create a new one</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {!showNewOrg ? (
                <>
                  <div>
                    <Label>Organisation *</Label>
                    <Select value={form.organisationId} onValueChange={v => setForm(f => ({ ...f, organisationId: v }))}>
                      <SelectTrigger className="mt-1">
                        <SelectValue placeholder="Select organisation..." />
                      </SelectTrigger>
                      <SelectContent>
                        {orgs.map(org => (
                          <SelectItem key={org.id} value={org.id.toString()}>
                            <div className="flex items-center gap-2">
                              <Building2 className="h-3 w-3" />{org.name}
                              {org.sector && <span className="text-muted-foreground text-xs">({org.sector})</span>}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowNewOrg(true)}>
                    <Plus className="h-4 w-4 mr-2" />Create New Organisation
                  </Button>
                </>
              ) : (
                <div className="space-y-3 p-4 bg-muted/50 rounded-lg border">
                  <p className="text-sm font-medium flex items-center gap-2"><Building2 className="h-4 w-4" />New Organisation</p>
                  <div>
                    <Label className="text-xs">Name *</Label>
                    <Input value={orgForm.name} onChange={e => setOrgForm(f => ({ ...f, name: e.target.value }))} className="mt-0.5" placeholder="Company name" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs">Sector</Label>
                      <Input value={orgForm.sector} onChange={e => setOrgForm(f => ({ ...f, sector: e.target.value }))} className="mt-0.5" placeholder="e.g. Financial Services" />
                    </div>
                    <div>
                      <Label className="text-xs">Country</Label>
                      <Input value={orgForm.country} onChange={e => setOrgForm(f => ({ ...f, country: e.target.value }))} className="mt-0.5" placeholder="e.g. UK" />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" onClick={handleCreateOrg}>Create</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowNewOrg(false)}>Cancel</Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* ── Part of a Larger Programme ───────────────────────────────── */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Link2 className="h-4 w-4 text-primary" />Part of a Programme? <span className="text-sm font-normal text-muted-foreground">(optional)</span></CardTitle>
              <CardDescription>Link this engagement as a sub-workstream of a larger programme. Sub-engagements share the same client organisation but capture separate processes, allowing for a combined cross-process report.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Select value={form.parentEngagementId} onValueChange={v => setForm(f => ({ ...f, parentEngagementId: v }))}>
                <SelectTrigger>
                  <SelectValue placeholder="No parent — standalone engagement" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Standalone engagement —</SelectItem>
                  {engagements.map(e => (
                    <SelectItem key={e.id} value={String(e.id)}>
                      <div className="flex items-center gap-2">
                        <Layers className="h-3 w-3" />{e.title}
                        {e.organisationName && <span className="text-muted-foreground text-xs">({e.organisationName})</span>}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {parentEng && (
                <div className="flex items-center gap-2 text-sm bg-violet-50 border border-violet-200 rounded p-2.5 text-violet-800">
                  <GitMerge className="h-4 w-4 shrink-0" />
                  <span>This will be a sub-engagement of <strong>{parentEng.title}</strong></span>
                </div>
              )}
              {!parentEng && (
                <p className="text-xs text-muted-foreground">
                  Example: A company-wide "Finance Transformation" programme might have sub-engagements for "AP Process", "AR Process", and "Month-End Close" — each captured separately, combined in the programme-level report.
                </p>
              )}
            </CardContent>
          </Card>

          {/* ── Assign Users ─────────────────────────────────────────────── */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Users className="h-4 w-4 text-primary" />Assign Users <span className="text-sm font-normal text-muted-foreground">(optional)</span></CardTitle>
              <CardDescription>Grant consultants and client contacts access from the start. Consultants get full workspace access; client users get portal access to see deliverables.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {assignedUsers.length > 0 && (
                <div className="space-y-1.5">
                  {assignedUsers.map(u => (
                    <div key={u.userId} className="flex items-center justify-between p-2.5 border rounded-lg bg-muted/20">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className={cn("h-7 w-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0", ROLE_COLORS[u.role] ?? "bg-slate-100")}>
                          {u.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{u.name}</p>
                          <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant="outline" className="text-xs">{u.accessRole.replace(/_/g, " ")}</Badge>
                        <button type="button" onClick={() => setAssignedUsers(prev => prev.filter(a => a.userId !== u.userId))} className="h-6 w-6 flex items-center justify-center rounded hover:bg-red-100 text-red-500">
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <UserCombobox
                  users={usersNotAssigned}
                  value={addUserDraft.userId}
                  onChange={v => setAddUserDraft(d => ({ ...d, userId: v }))}
                />
                <Select value={addUserDraft.accessRole} onValueChange={v => setAddUserDraft(d => ({ ...d, accessRole: v }))}>
                  <SelectTrigger className="w-36 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>{ACCESS_ROLE_OPTIONS.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
                </Select>
                <Button type="button" variant="outline" onClick={addUserToList} disabled={addUserDraft.userId === "none"}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* ── Phase Advancement Control ─────────────────────────────────── */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Lock className="h-4 w-4 text-amber-500" />Phase Advancement</CardTitle>
              <CardDescription>Choose whether clients can advance phases on their own, or whether each phase requires your sign-off before the engagement moves forward.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">{clientCanAdvancePhase ? "Client self-advance enabled" : "Consultant sign-off required"}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {clientCanAdvancePhase
                      ? "Clients can move to the next phase whenever they feel ready."
                      : "Clients will see an 'awaiting sign-off' message until you advance the engagement."}
                  </p>
                </div>
                <Switch
                  checked={clientCanAdvancePhase}
                  onCheckedChange={setClientCanAdvancePhase}
                  className="shrink-0 mt-0.5"
                />
              </div>
            </CardContent>
          </Card>

          {/* ── Free Trial ───────────────────────────────────────────────── */}
          <Card className={cn(isFreeTrialEngagement ? "ring-2 ring-amber-400/60 border-amber-300" : "")}>
            <CardContent className="pt-5 pb-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <FlaskConical className={cn("h-5 w-5 mt-0.5 shrink-0", isFreeTrialEngagement ? "text-amber-500" : "text-muted-foreground")} />
                  <div>
                    <p className="text-sm font-medium">Free Trial Engagement</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Mark this engagement as a free trial diagnostic. Trial engagements can be upgraded to full engagements later and will be labelled accordingly.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={isFreeTrialEngagement}
                  onCheckedChange={setIsFreeTrialEngagement}
                  className="shrink-0 mt-0.5"
                />
              </div>
            </CardContent>
          </Card>

          <div className="flex gap-3 pb-4">
            <Button type="submit" disabled={loading} className="gap-2">
              {loading ? <><Loader2 className="h-4 w-4 animate-spin" />Creating...</> : <><ChevronRight className="h-4 w-4" />Create Engagement</>}
            </Button>
            <Button type="button" variant="outline" onClick={() => setLocation("/console/engagements")}>Cancel</Button>
          </div>
        </form>
      </div>
    </ConsoleLayout>
  );
}

function UserCombobox({ users, value, onChange }: { users: User[]; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = users.find(u => String(u.id) === value);
  const filtered = q
    ? users.filter(u => u.name.toLowerCase().includes(q.toLowerCase()) || u.email.toLowerCase().includes(q.toLowerCase()))
    : users;
  return (
    <div className="relative flex-1">
      <button
        type="button"
        onClick={() => { setOpen(p => !p); setQ(""); }}
        className="w-full flex items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-muted/30 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 transition-colors"
      >
        <span className={cn("truncate", !selected ? "text-muted-foreground" : "")}>
          {selected ? `${selected.name} (${selected.email})` : "Search and select a user…"}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform ml-2", open ? "rotate-180" : "")} />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-[260px] rounded-md border bg-popover shadow-lg">
          <div className="p-2 border-b">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Search by name or email…"
                className="h-8 pl-8 text-sm"
                autoFocus
                onClick={e => e.stopPropagation()}
              />
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground italic">No users found</p>
            ) : filtered.map(u => (
              <button
                type="button"
                key={u.id}
                onClick={() => { onChange(String(u.id)); setOpen(false); setQ(""); }}
                className={cn(
                  "w-full text-left px-3 py-2 text-sm hover:bg-muted flex items-center gap-2.5",
                  String(u.id) === value ? "bg-muted font-medium" : ""
                )}
              >
                <div className="h-6 w-6 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center shrink-0">
                  {u.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium">{u.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                </div>
                {String(u.id) === value && <Check className="h-3.5 w-3.5 text-primary ml-auto shrink-0" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Tiny GitMerge icon inline since it may not be in the lucide version installed
function GitMerge({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>
    </svg>
  );
}
