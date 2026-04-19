import { useState, useEffect } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useLocation } from "wouter";
import { apiFetch } from "@/lib/api";
import {
  TrendingUp, Plus, Loader2, ChevronRight, Building2, User, PoundSterling,
  Tag, Clock, ArrowRight, Trophy, X
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Prospect {
  id: number;
  companyName: string;
  contactName: string | null;
  contactEmail: string | null;
  sector: string | null;
  estimatedValue: number | null;
  stage: string;
  stageChangedAt: string;
  lostReason: string | null;
  notes: string | null;
  createdAt: string;
  organisationId: number | null;
}

interface Organisation {
  id: number;
  name: string;
}

const STAGES = [
  { key: "prospect", label: "Prospect", color: "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700" },
  { key: "proposal_sent", label: "Proposal Sent", color: "bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800" },
  { key: "negotiating", label: "Negotiating", color: "bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800" },
  { key: "won", label: "Won", color: "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800" },
  { key: "lost", label: "Lost", color: "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800" },
];

const STAGE_BADGE: Record<string, string> = {
  prospect: "bg-slate-100 text-slate-700",
  proposal_sent: "bg-blue-100 text-blue-700",
  negotiating: "bg-amber-100 text-amber-700",
  won: "bg-green-100 text-green-700",
  lost: "bg-red-100 text-red-700",
};

const SECTORS = [
  "Financial Services", "Healthcare", "Manufacturing", "Retail & Consumer",
  "Technology", "Energy & Utilities", "Public Sector", "Professional Services",
  "Transport & Logistics", "Construction & Real Estate", "Education", "Other",
];

function daysInStage(stageChangedAt: string): number {
  return Math.floor((Date.now() - new Date(stageChangedAt).getTime()) / (1000 * 60 * 60 * 24));
}

function formatValue(pence: number): string {
  const pounds = pence / 100;
  if (pounds >= 1000) return `£${(pounds / 1000).toFixed(1)}k`;
  return `£${pounds.toLocaleString("en-GB")}`;
}

export default function PipelinePage() {
  const { token } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [loading, setLoading] = useState(true);

  // Create dialog
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newCompany, setNewCompany] = useState("");
  const [newContact, setNewContact] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newSector, setNewSector] = useState("none");
  const [newValue, setNewValue] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [newOrgId, setNewOrgId] = useState("none");

  // Move dialog
  const [moveProspect, setMoveProspect] = useState<Prospect | null>(null);
  const [moveStage, setMoveStage] = useState("");
  const [moveLostReason, setMoveLostReason] = useState("");
  const [moving, setMoving] = useState(false);

  // Convert
  const [converting, setConverting] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [data, orgs] = await Promise.all([
        apiFetch<Prospect[]>("/pipeline", token),
        apiFetch<any[]>("/organisations", token).catch(() => []),
      ]);
      setProspects(data);
      setOrganisations(Array.isArray(orgs) ? orgs.map((o: any) => ({ id: o.id, name: o.name })) : []);
    } catch (err: any) {
      toast({ title: "Failed to load pipeline", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async () => {
    if (!newCompany.trim()) return;
    setCreating(true);
    try {
      const p = await apiFetch<Prospect>("/pipeline", token, {
        method: "POST",
        body: JSON.stringify({
          companyName: newCompany.trim(),
          contactName: newContact.trim() || undefined,
          contactEmail: newEmail.trim() || undefined,
          sector: newSector === "none" ? undefined : newSector,
          estimatedValue: newValue ? Math.round(parseFloat(newValue) * 100) : undefined,
          notes: newNotes.trim() || undefined,
          organisationId: newOrgId !== "none" ? parseInt(newOrgId) : undefined,
        }),
      });
      setProspects(prev => [p, ...prev]);
      toast({ title: `${p.companyName} added to pipeline` });
      setShowCreate(false);
      setNewCompany(""); setNewContact(""); setNewEmail(""); setNewSector("none"); setNewValue(""); setNewNotes(""); setNewOrgId("none");
    } catch (err: any) {
      toast({ title: "Failed to add prospect", description: err.message, variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const handleMove = async () => {
    if (!moveProspect || !moveStage) return;
    setMoving(true);
    try {
      const updated = await apiFetch<Prospect>(`/pipeline/${moveProspect.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ stage: moveStage, lostReason: moveLostReason || null }),
      });
      setProspects(prev => prev.map(p => p.id === updated.id ? updated : p));
      toast({ title: `Moved to ${STAGES.find(s => s.key === moveStage)?.label}` });
      setMoveProspect(null); setMoveStage(""); setMoveLostReason("");
    } catch (err: any) {
      toast({ title: "Failed to move prospect", description: err.message, variant: "destructive" });
    } finally {
      setMoving(false);
    }
  };

  const handleConvert = async (id: number) => {
    setConverting(id);
    try {
      const result = await apiFetch<any>(`/pipeline/${id}/convert`, token, { method: "POST" });
      toast({ title: "Converted to engagement", description: "Navigating to new engagement..." });
      setTimeout(() => setLocation(`/console/engagements`), 800);
    } catch (err: any) {
      toast({ title: "Failed to convert", description: err.message, variant: "destructive" });
    } finally {
      setConverting(null);
    }
  };

  const activeProspects = prospects.filter(p => p.stage !== "won" && p.stage !== "lost");
  const totalValue = activeProspects.reduce((sum, p) => sum + (p.estimatedValue ?? 0), 0);
  const wonCount = prospects.filter(p => p.stage === "won").length;
  const lostCount = prospects.filter(p => p.stage === "lost").length;
  const winRate = wonCount + lostCount > 0 ? Math.round((wonCount / (wonCount + lostCount)) * 100) : 0;

  return (
    <ConsoleLayout title="Pipeline">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <TrendingUp className="h-6 w-6 text-primary" />
              Pipeline
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">Track prospects from first contact to won engagement</p>
          </div>
          <Button onClick={() => setShowCreate(true)} className="gap-2">
            <Plus className="h-4 w-4" />
            Add prospect
          </Button>
        </div>

        {/* Stats bar */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Active prospects", value: activeProspects.length.toString() },
            { label: "Pipeline value", value: totalValue > 0 ? formatValue(totalValue) : "—" },
            { label: "Win rate", value: wonCount + lostCount > 0 ? `${winRate}%` : "—" },
            { label: "Won total", value: wonCount.toString() },
          ].map(stat => (
            <Card key={stat.label} className="p-4">
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              <p className="text-xl font-bold text-foreground mt-0.5">{stat.value}</p>
            </Card>
          ))}
        </div>

        {/* Kanban board */}
        {loading ? (
          <div className="flex items-center justify-center h-48 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading pipeline...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3 overflow-x-auto">
            {STAGES.map(stage => {
              const cols = prospects.filter(p => p.stage === stage.key);
              return (
                <div key={stage.key} className={cn("rounded-xl border p-3 min-w-[200px]", stage.color)}>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-semibold text-foreground">{stage.label}</p>
                    <Badge variant="outline" className="text-xs">{cols.length}</Badge>
                  </div>
                  <div className="space-y-2">
                    {cols.map(p => (
                      <div key={p.id} className="bg-card rounded-lg border p-3 shadow-sm space-y-2">
                        <div className="flex items-start justify-between gap-1">
                          <p className="text-sm font-semibold text-foreground leading-snug">{p.companyName}</p>
                          {p.estimatedValue && (
                            <span className="text-xs font-bold text-primary shrink-0">{formatValue(p.estimatedValue)}</span>
                          )}
                        </div>
                        {p.contactName && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <User className="h-3 w-3" />{p.contactName}
                          </p>
                        )}
                        {p.organisationId && (() => {
                          const org = organisations.find(o => o.id === p.organisationId);
                          return org ? (
                            <p className="text-xs text-muted-foreground flex items-center gap-1">
                              <Building2 className="h-3 w-3" />{org.name}
                            </p>
                          ) : null;
                        })()}
                        {p.sector && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0">{p.sector}</Badge>
                        )}
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {daysInStage(p.stageChangedAt)}d in stage
                        </p>
                        <div className="flex gap-1 pt-1">
                          {stage.key !== "won" && stage.key !== "lost" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-6 px-2 flex-1"
                              onClick={() => { setMoveProspect(p); setMoveStage(""); }}
                            >
                              Move <ArrowRight className="h-3 w-3 ml-1" />
                            </Button>
                          )}
                          {stage.key === "won" && (
                            <Button
                              size="sm"
                              className="text-xs h-6 px-2 flex-1 gap-1"
                              onClick={() => handleConvert(p.id)}
                              disabled={converting === p.id}
                            >
                              {converting === p.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trophy className="h-3 w-3" />}
                              Convert
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                    {cols.length === 0 && (
                      <p className="text-xs text-muted-foreground text-center py-4">No prospects</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Create dialog */}
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Add Prospect</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>Company name *</Label>
                <Input value={newCompany} onChange={e => setNewCompany(e.target.value)} placeholder="Acme Ltd" className="mt-1" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Contact name</Label>
                  <Input value={newContact} onChange={e => setNewContact(e.target.value)} placeholder="Jane Smith" className="mt-1" />
                </div>
                <div>
                  <Label>Contact email</Label>
                  <Input value={newEmail} onChange={e => setNewEmail(e.target.value)} type="email" placeholder="jane@acme.com" className="mt-1" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Sector</Label>
                  <Select value={newSector} onValueChange={setNewSector}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not specified</SelectItem>
                      {SECTORS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Est. value (£)</Label>
                  <Input value={newValue} onChange={e => setNewValue(e.target.value)} type="number" min="0" placeholder="25000" className="mt-1" />
                </div>
              </div>
              <div>
                <Label>Notes</Label>
                <Input value={newNotes} onChange={e => setNewNotes(e.target.value)} placeholder="Key context..." className="mt-1" />
              </div>
              {organisations.length > 0 && (
                <div>
                  <Label>Link to existing organisation</Label>
                  <Select value={newOrgId} onValueChange={setNewOrgId}>
                    <SelectTrigger className="mt-1"><SelectValue placeholder="None (create new)" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {organisations.map(o => <SelectItem key={o.id} value={String(o.id)}>{o.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button onClick={handleCreate} disabled={creating || !newCompany.trim()}>
                {creating && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Add to pipeline
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Move dialog */}
        <Dialog open={!!moveProspect} onOpenChange={open => { if (!open) { setMoveProspect(null); setMoveStage(""); setMoveLostReason(""); } }}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Move — {moveProspect?.companyName}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>Move to stage</Label>
                <Select value={moveStage} onValueChange={setMoveStage}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Select stage..." /></SelectTrigger>
                  <SelectContent>
                    {STAGES.filter(s => s.key !== moveProspect?.stage).map(s => (
                      <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {moveStage === "lost" && (
                <div>
                  <Label>Lost reason</Label>
                  <Input value={moveLostReason} onChange={e => setMoveLostReason(e.target.value)} placeholder="e.g. Budget constraints, chose competitor" className="mt-1" />
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setMoveProspect(null)}>Cancel</Button>
              <Button onClick={handleMove} disabled={moving || !moveStage}>
                {moving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Move
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </ConsoleLayout>
  );
}
