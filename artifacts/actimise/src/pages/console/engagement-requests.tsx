import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Clock, CheckCircle2, XCircle, Building2, User, MessageSquare,
  Briefcase, ChevronDown, ChevronUp, ExternalLink, Loader2, FlaskConical, Star, Copy, AlertTriangle, Send,
} from "lucide-react";
import { cn } from "@/lib/utils";

type RequestKind = "portal_engagement" | "free_trial" | "request_access";

interface EngagementRequest {
  id: number;
  requestKind: RequestKind;
  source: string | null;
  companyName: string;
  sector: string | null;
  size: string | null;
  engagementTitle: string | null;
  message: string | null;
  status: string;
  consultantNotes: string | null;
  engagementId: number | null;
  createdAt: string;
  reviewedAt: string | null;
  clientUserId: number | null;
  clientName: string;
  clientEmail: string;
  jobTitle: string | null;
  country?: string | null;
  urgency?: string | null;
  targetProcess?: string | null;
  problemStatement?: string | null;
  invitationId?: number | null;
  inviteUrl?: string | null;
  emailSent?: boolean | null;
  emailError?: string | null;
}

const STATUS_CONFIG = {
  pending: { label: "Pending", color: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300", icon: Clock },
  approved: { label: "Approved", color: "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300", icon: CheckCircle2 },
  rejected: { label: "Rejected", color: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300", icon: XCircle },
};

const SOURCE_CONFIG: Record<RequestKind, { label: string; color: string }> = {
  free_trial: { label: "Free trial", color: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300" },
  request_access: { label: "Request access", color: "bg-cyan-100 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300" },
  portal_engagement: { label: "Portal request", color: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
};

function relativeTime(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export default function EngagementRequestsPage() {
  const { token } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [requests, setRequests] = useState<EngagementRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("pending");

  const [actionDialogOpen, setActionDialogOpen] = useState(false);
  const [actionType, setActionType] = useState<"approve" | "reject">("approve");
  const [selectedRequest, setSelectedRequest] = useState<EngagementRequest | null>(null);
  const [consultantNotes, setConsultantNotes] = useState("");
  const [engagementType, setEngagementType] = useState<"full" | "trial">("full");
  const [actioning, setActioning] = useState(false);
  const [approvalResult, setApprovalResult] = useState<{
    inviteUrl: string;
    emailSent: boolean;
    emailError?: string;
    engagementId?: number;
    organisationId?: number;
    invitationId?: number;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [resendingInvite, setResendingInvite] = useState(false);

  const loadRequests = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<EngagementRequest[]>("/engagement-requests", token);
      setRequests(data ?? []);
    } catch {
      setRequests([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadRequests(); }, [token]);

  const openAction = (req: EngagementRequest, type: "approve" | "reject") => {
    setSelectedRequest(req);
    setActionType(type);
    setConsultantNotes("");
    setEngagementType("full");
    setApprovalResult(null);
    setCopiedInvite(false);
    setResendingInvite(false);
    setActionDialogOpen(true);
  };

  const isPublicRequest = (req: EngagementRequest | null) => req?.requestKind === "free_trial" || req?.requestKind === "request_access";
  const fullInviteUrl = (url: string) => url.startsWith("http://") || url.startsWith("https://") ? url : `${window.location.origin}${url}`;

  const copyInvite = async (url: string) => {
    await navigator.clipboard?.writeText(fullInviteUrl(url));
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const handleResendInvite = async () => {
    if (!approvalResult?.invitationId) return;
    setResendingInvite(true);
    try {
      const result = await apiFetch<{ inviteUrl: string; emailSent: boolean; emailError?: string }>(
        `/invitations/${approvalResult.invitationId}/resend`,
        token,
        { method: "POST" },
      );
      setApprovalResult(prev => prev ? {
        ...prev,
        inviteUrl: result.inviteUrl,
        emailSent: result.emailSent,
        emailError: result.emailError,
      } : prev);
      toast({
        title: result.emailSent ? "Invitation resent" : "Invite link refreshed",
        description: result.emailSent ? "Email sent to the client." : "Email still failed. Copy the refreshed link manually.",
        variant: result.emailSent ? "default" : "destructive",
      });
    } catch (err: any) {
      toast({ title: "Resend failed", description: err.message ?? "Could not resend invitation.", variant: "destructive" });
    } finally {
      setResendingInvite(false);
    }
  };

  const handleAction = async () => {
    if (!selectedRequest) return;
    setActioning(true);
    try {
      const body = JSON.stringify({
        consultantNotes: consultantNotes.trim() || null,
        ...(actionType === "approve" && !isPublicRequest(selectedRequest) ? { engagementType } : {}),
      });
      const result = isPublicRequest(selectedRequest)
        ? await apiFetch<{
            inviteUrl?: string;
            emailSent?: boolean;
            emailError?: string;
            engagementId?: number;
            organisationId?: number;
            invitationId?: number;
          }>(`/access-requests/${selectedRequest.id}/${actionType}`, token, {
            method: "POST",
            body,
          })
        : await apiFetch<{ engagementId?: number }>(`/engagement-requests/${selectedRequest.id}/${actionType}`, token, {
            method: "PATCH",
            body,
          });

      if (actionType === "approve" && isPublicRequest(selectedRequest) && result.inviteUrl) {
        setApprovalResult({
          inviteUrl: result.inviteUrl,
          emailSent: Boolean(result.emailSent),
          emailError: result.emailError,
          engagementId: result.engagementId,
          organisationId: result.organisationId,
          invitationId: result.invitationId,
        });
        await loadRequests();
        return;
      }

      toast({
        title: actionType === "approve" ? "Request approved" : "Request rejected",
        description: actionType === "approve" && isPublicRequest(selectedRequest)
          ? "Trial workspace created."
          : actionType === "approve"
            ? `${engagementType === "trial" ? "Trial" : "Full"} engagement created and the client notified.`
            : "The request has been marked as rejected.",
      });
      setActionDialogOpen(false);
      loadRequests();
    } catch (err: any) {
      toast({ title: "Error", description: err.message ?? "Something went wrong.", variant: "destructive" });
    } finally {
      setActioning(false);
    }
  };

  const pendingCount = requests.filter(r => r.status === "pending").length;
  const filtered = filter === "all" ? requests : requests.filter(r => r.status === filter);
  const selectedIsPublic = isPublicRequest(selectedRequest);

  return (
    <ConsoleLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Requests</h1>
            <p className="text-muted-foreground">Review public trial, access, and client engagement requests</p>
          </div>
          {pendingCount > 0 && (
            <Badge className="bg-amber-100 text-amber-700 text-sm px-3 py-1">
              {pendingCount} pending
            </Badge>
          )}
        </div>

        {/* Filter tabs */}
        <div className="flex gap-2 flex-wrap">
          {(["pending", "all", "approved", "rejected"] as const).map(f => (
            <Button
              key={f}
              size="sm"
              variant={filter === f ? "default" : "outline"}
              onClick={() => setFilter(f)}
              className="capitalize"
            >
              {f === "all" ? "All" : f}
              {f !== "all" && (
                <span className="ml-1.5 text-xs opacity-70">
                  ({requests.filter(r => r.status === f).length})
                </span>
              )}
            </Button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-28 w-full" />)}
          </div>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center">
              <Briefcase className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="font-medium text-muted-foreground">
                {filter === "pending" ? "No pending requests" : `No ${filter} requests`}
              </p>
              {filter === "pending" && (
                <p className="text-sm text-muted-foreground mt-1">Start Free Trial, Request Access, and portal requests will appear here.</p>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map(req => {
              const cfg = STATUS_CONFIG[req.status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.pending;
              const StatusIcon = cfg.icon;
              const sourceCfg = SOURCE_CONFIG[req.requestKind] ?? SOURCE_CONFIG.request_access;
              const rowKey = `${req.requestKind}:${req.id}`;
              const isExpanded = expandedId === rowKey;
              const publicRequest = isPublicRequest(req);

              return (
                <Card key={rowKey} className={cn(
                  "transition-all",
                  req.status === "pending" && "border-amber-200 dark:border-amber-500/20"
                )}>
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-start gap-3">
                      <div className={cn(
                        "h-9 w-9 rounded-lg flex items-center justify-center shrink-0",
                        req.status === "approved" ? "bg-green-100 dark:bg-green-500/15"
                          : req.status === "rejected" ? "bg-red-100 dark:bg-red-500/15"
                          : "bg-amber-100 dark:bg-amber-500/15"
                      )}>
                        <Building2 className={cn(
                          "h-4 w-4",
                          req.status === "approved" ? "text-green-600"
                            : req.status === "rejected" ? "text-red-500"
                            : "text-amber-600"
                        )} />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-semibold">
                              {req.engagementTitle || `${req.companyName} — Process Improvement Programme`}
                              </h3>
                              <Badge className={cn("text-[11px] px-2 py-0.5", sourceCfg.color)}>
                                {sourceCfg.label}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Building2 className="h-3 w-3" />
                                {req.companyName}
                              </div>
                              {req.sector && (
                                <span className="text-xs text-muted-foreground">{req.sector}</span>
                              )}
                              {req.size && (
                                <span className="text-xs text-muted-foreground">{req.size}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full flex items-center gap-1", cfg.color)}>
                              <StatusIcon className="h-3 w-3" />
                              {cfg.label}
                            </span>
                            <span className="text-xs text-muted-foreground">{relativeTime(req.createdAt)}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <User className="h-3 w-3" />
                            {req.clientName} · {req.clientEmail}
                          </div>
                          {req.jobTitle && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                              <Briefcase className="h-3 w-3" />
                              {req.jobTitle}
                            </div>
                          )}
                        </div>

                        {/* Expand/collapse */}
                        <button
                          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground mt-2 transition-colors"
                          onClick={() => setExpandedId(isExpanded ? null : rowKey)}
                        >
                          {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                          {isExpanded ? "Less detail" : "More detail"}
                        </button>

                        {isExpanded && (
                          <div className="mt-3 space-y-2 border-t pt-3">
                            <div className="grid sm:grid-cols-2 gap-2 text-xs text-muted-foreground">
                              <div><span className="font-semibold text-foreground/80">Source:</span> {sourceCfg.label}</div>
                              {req.country && <div><span className="font-semibold text-foreground/80">Country:</span> {req.country}</div>}
                              {req.targetProcess && <div><span className="font-semibold text-foreground/80">Target process:</span> {req.targetProcess}</div>}
                              {req.urgency && <div><span className="font-semibold text-foreground/80">Urgency:</span> {req.urgency}</div>}
                            </div>
                            {req.message && (
                              <div className="flex items-start gap-2">
                                <MessageSquare className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
                                <p className="text-sm text-muted-foreground italic">"{req.message}"</p>
                              </div>
                            )}
                            {req.consultantNotes && (
                              <div className="p-2.5 rounded-lg bg-muted/50 text-xs text-muted-foreground">
                                <span className="font-semibold">Consultant note: </span>{req.consultantNotes}
                              </div>
                            )}
                            {req.engagementId && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-1"
                                onClick={() => setLocation(`/console/engagement/${req.engagementId}/discovery`)}
                              >
                                <ExternalLink className="h-3 w-3" />
                                Open engagement
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {req.status === "pending" && (
                      <div className="flex gap-2 mt-4 pt-3 border-t">
                        <Button
                          size="sm"
                          onClick={() => openAction(req, "approve")}
                          className="gap-1.5 bg-green-600 hover:bg-green-700 text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {publicRequest ? "Approve & Create Trial" : "Approve & Set Up"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openAction(req, "reject")}
                          className="gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Decline
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Action dialog */}
      <Dialog
        open={actionDialogOpen}
        onOpenChange={(open) => {
          setActionDialogOpen(open);
          if (!open) {
            setApprovalResult(null);
            setCopiedInvite(false);
            setResendingInvite(false);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {approvalResult ? "Request approved" : actionType === "approve" ? "Approve Request" : "Decline Request"}
            </DialogTitle>
            <DialogDescription>
              {approvalResult
                ? `A trial workspace and invitation have been created for ${selectedRequest?.companyName}.`
                : actionType === "approve" && selectedIsPublic
                  ? `This will create a trial workspace for ${selectedRequest?.companyName} and generate an invitation link.`
                  : actionType === "approve"
                    ? `This will create an engagement workspace for ${selectedRequest?.companyName} and notify the client.`
                    : `This will mark ${selectedRequest?.clientName}'s request as declined.`}
            </DialogDescription>
          </DialogHeader>

          {approvalResult ? (
            <div className="space-y-4 py-1">
              <div className={cn(
                "rounded-lg border p-3 text-sm",
                approvalResult.emailSent
                  ? "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              )}>
                <div className="flex items-start gap-2">
                  {approvalResult.emailSent ? <CheckCircle2 className="h-4 w-4 mt-0.5" /> : <AlertTriangle className="h-4 w-4 mt-0.5" />}
                  <div>
                    <p className="font-semibold">
                      {approvalResult.emailSent ? "Invitation email sent" : "Invitation created, email not sent"}
                    </p>
                    {!approvalResult.emailSent && (
                      <p className="mt-1 text-xs opacity-90">
                        Copy the invite link below and share it manually. Email detail: {approvalResult.emailError ?? "delivery failed"}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="invite-link">Invitation link</Label>
                <div className="flex gap-2">
                  <Input id="invite-link" readOnly value={fullInviteUrl(approvalResult.inviteUrl)} />
                  <Button type="button" variant="outline" className="gap-2" onClick={() => copyInvite(approvalResult.inviteUrl)}>
                    <Copy className="h-4 w-4" />
                    {copiedInvite ? "Copied" : "Copy"}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
          <div className="space-y-4 py-1">
            {actionType === "approve" && !selectedIsPublic && (
              <div>
                <Label className="text-sm font-medium">Engagement type</Label>
                <RadioGroup
                  value={engagementType}
                  onValueChange={v => setEngagementType(v as "full" | "trial")}
                  className="mt-2 grid grid-cols-2 gap-3"
                >
                  <label
                    htmlFor="type-full"
                    className={cn(
                      "flex flex-col gap-1.5 rounded-lg border p-3 cursor-pointer transition-colors",
                      engagementType === "full"
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-muted-foreground/40"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <RadioGroupItem id="type-full" value="full" />
                      <span className="flex items-center gap-1.5 font-semibold text-sm">
                        <Star className="h-3.5 w-3.5 text-primary" />Full engagement
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-snug pl-5">
                      Complete programme with all phases, full data access and reporting.
                    </p>
                  </label>
                  <label
                    htmlFor="type-trial"
                    className={cn(
                      "flex flex-col gap-1.5 rounded-lg border p-3 cursor-pointer transition-colors",
                      engagementType === "trial"
                        ? "border-amber-400 bg-amber-50 dark:bg-amber-500/10"
                        : "border-border hover:border-muted-foreground/40"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <RadioGroupItem id="type-trial" value="trial" />
                      <span className="flex items-center gap-1.5 font-semibold text-sm">
                        <FlaskConical className="h-3.5 w-3.5 text-amber-600" />Trial
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-snug pl-5">
                      Time-limited or scoped engagement for evaluation purposes.
                    </p>
                  </label>
                </RadioGroup>
              </div>
            )}
            <div>
              <Label htmlFor="notes">
                {actionType === "approve" ? "Note to client" : "Reason"}{" "}
                <span className="text-muted-foreground text-xs font-normal">(optional)</span>
              </Label>
              <Textarea
                id="notes"
                placeholder={
                  actionType === "approve"
                    ? "e.g. Welcome! Your programme has been set up. I'll be in touch shortly to schedule our first session."
                    : "e.g. We are at full capacity at present. We'll be in touch when we can take on new programmes."
                }
                value={consultantNotes}
                onChange={e => setConsultantNotes(e.target.value)}
                rows={3}
                className="mt-1 resize-none"
              />
            </div>
          </div>
          )}

          <DialogFooter>
            {approvalResult ? (
              <>
                {approvalResult.invitationId && (
                  <Button
                    variant="outline"
                    className="gap-2"
                    onClick={handleResendInvite}
                    disabled={resendingInvite}
                  >
                    {resendingInvite ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {resendingInvite ? "Resending..." : "Resend invite email"}
                  </Button>
                )}
                {approvalResult.engagementId && (
                  <Button
                    variant="outline"
                    className="gap-2"
                    onClick={() => setLocation(`/console/engagement/${approvalResult.engagementId}/discovery`)}
                  >
                    <ExternalLink className="h-4 w-4" />
                    Open workspace
                  </Button>
                )}
                <Button onClick={() => setActionDialogOpen(false)}>
                  Done
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setActionDialogOpen(false)} disabled={actioning}>
                  Cancel
                </Button>
                <Button
                  onClick={handleAction}
                  disabled={actioning}
                  className={cn("gap-2", actionType === "approve"
                    ? "bg-green-600 hover:bg-green-700 text-white"
                    : "bg-red-600 hover:bg-red-700 text-white")}
                >
                  {actioning
                    ? <><Loader2 className="h-4 w-4 animate-spin" />{actionType === "approve" ? "Approving…" : "Declining…"}</>
                    : actionType === "approve"
                    ? <>{selectedIsPublic ? <FlaskConical className="h-4 w-4" /> : engagementType === "trial" ? <FlaskConical className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}{selectedIsPublic ? "Approve & Create Trial" : `Approve as ${engagementType === "trial" ? "Trial" : "Full"}`}</>
                    : <><XCircle className="h-4 w-4" />Decline Request</>}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConsoleLayout>
  );
}
