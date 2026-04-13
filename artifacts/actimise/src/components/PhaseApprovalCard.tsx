import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useAnalytics } from "@/hooks/use-analytics";
import { apiFetch } from "@/lib/api";
import { CheckCircle2, ShieldCheck, Loader2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface PhaseApproval {
  id: number;
  engagementId: number;
  phase: number;
  approvedBy: number;
  approverName: string;
  approvedAt: string;
  approvalNote: string | null;
}

const PHASE_NAMES: Record<number, string> = {
  1: "Discovery", 2: "Capture", 3: "Diagnose", 4: "Design",
  5: "Plan", 6: "Enable", 7: "Implement", 8: "Measure",
};

const NEXT_PHASE: Record<number, string> = {
  3: "Design", 4: "Plan", 5: "Enable",
};

interface Props {
  engId: number;
  phase: number;
  className?: string;
}

export function PhaseApprovalCard({ engId, phase, className }: Props) {
  const { token, user } = useAuth();
  const { track } = useAnalytics();
  const { toast } = useToast();
  const isClientOwner = user?.role === "client_owner";
  const isConsultant = user?.role === "actimise_admin" || user?.role === "actimise_consultant";

  const [approval, setApproval] = useState<PhaseApproval | null>(null);
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState(false);
  const [note, setNote] = useState("");
  const [showForm, setShowForm] = useState(false);

  const phaseName = PHASE_NAMES[phase] ?? `Phase ${phase}`;
  const nextPhase = NEXT_PHASE[phase];

  useEffect(() => {
    apiFetch<PhaseApproval[]>(`/engagements/${engId}/phase-approvals`, token)
      .then(data => {
        const found = data.find(a => a.phase === phase) ?? null;
        setApproval(found);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [engId, phase]);

  const handleApprove = async () => {
    setApproving(true);
    try {
      const result = await apiFetch<PhaseApproval>(`/engagements/${engId}/approve-phase`, token, {
        method: "POST",
        body: JSON.stringify({ phase, approvalNote: note.trim() || undefined }),
      });
      setApproval(result);
      setShowForm(false);
      track({ type: "approval_action", engagementId: engId, action: "phase_approved", phase: `phase_${phase}` });
      toast({ title: `${phaseName} approved`, description: "Your approval has been recorded with a timestamp." });
    } catch (err: any) {
      toast({ title: "Approval failed", description: err.message, variant: "destructive" });
    } finally {
      setApproving(false);
    }
  };

  if (loading) return null;

  // Already approved
  if (approval) {
    return (
      <Card className={cn("border-green-200 dark:border-green-500/30 bg-green-50 dark:bg-green-900/10", className)}>
        <CardContent className="py-4 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" />
          <div>
            <p className="text-sm font-medium text-green-800 dark:text-green-300">
              {phaseName} approved by {approval.approverName}
            </p>
            <p className="text-xs text-green-700 dark:text-green-400 mt-0.5">
              {new Date(approval.approvedAt).toLocaleString()}
              {approval.approvalNote && ` · "${approval.approvalNote}"`}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Consultant view — advisory only
  if (isConsultant) {
    return (
      <Card className={cn("border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-900/5", className)}>
        <CardContent className="py-3 flex items-center gap-3">
          <ShieldCheck className="h-4 w-4 text-amber-600 shrink-0" />
          <p className="text-sm text-amber-700 dark:text-amber-400">
            Awaiting client approval for {phaseName} findings before proceeding to {nextPhase ?? "next phase"}.
          </p>
        </CardContent>
      </Card>
    );
  }

  // Client owner view — can approve
  if (!isClientOwner) return null;

  return (
    <Card className={cn("border-primary/20 bg-primary/5", className)}>
      <CardContent className="py-5 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-primary mt-0.5 shrink-0" />
          <div>
            <p className="font-medium text-sm">Ready to proceed to {nextPhase ?? "next phase"}?</p>
            <p className="text-xs text-muted-foreground mt-1">
              You've reviewed the {phaseName} findings. By approving, you confirm you've had the opportunity to
              review this phase and agree to proceed.
            </p>
          </div>
        </div>

        {showForm ? (
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Optional note</Label>
              <Textarea
                className="mt-1 text-sm"
                rows={2}
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="Any comments about this phase..."
              />
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
              <Button size="sm" onClick={handleApprove} disabled={approving} className="gap-2">
                {approving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                {approving ? "Approving..." : "Approve & Proceed"}
              </Button>
            </div>
          </div>
        ) : (
          <Button className="gap-2" onClick={() => setShowForm(true)}>
            Approve & Proceed to {nextPhase ?? "next phase"}
            <ChevronRight className="h-4 w-4" />
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

// Compact padlock for console engagement header
export function PhaseApprovalStatus({ engId, phase }: { engId: number; phase: number }) {
  const { token } = useAuth();
  const [approved, setApproved] = useState<boolean | null>(null);

  useEffect(() => {
    apiFetch<PhaseApproval[]>(`/engagements/${engId}/phase-approvals`, token)
      .then(data => setApproved(data.some(a => a.phase === phase)))
      .catch(() => setApproved(null));
  }, [engId, phase]);

  if (approved === null) return null;

  return (
    <span
      title={approved ? `Phase ${phase} approved by client` : `Awaiting client approval for phase ${phase}`}
      className={cn(
        "inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full border",
        approved
          ? "bg-green-100 text-green-700 border-green-200 dark:text-green-400 dark:bg-green-900/30 dark:border-green-800"
          : "bg-amber-100 text-amber-700 border-amber-200 dark:text-amber-400 dark:bg-amber-900/30 dark:border-amber-800"
      )}
    >
      {approved ? <CheckCircle2 className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
      {approved ? "Approved" : "Awaiting"}
    </span>
  );
}
