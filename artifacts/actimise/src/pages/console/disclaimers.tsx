import { useState, useEffect } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Shield, Search, FileText, Download, User, Calendar, Globe, Briefcase, CheckCircle2, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { DISCLAIMER_TEXT, AUTOMATION_DISCLAIMER_TEXT } from "@/components/DisclaimerModal";

interface DisclaimerRecord {
  id: number;
  engagementId: number | null;
  engagementTitle: string | null;
  userId: number;
  userName: string | null;
  signerName: string;
  signerEmail: string;
  signerRole: string | null;
  disclaimerVersion: string;
  disclaimerType: string | null;
  ipAddress: string | null;
  signedAt: string;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function roleLabel(role: string | null) {
  if (!role) return "Unknown";
  return {
    actimise_admin: "Actimise Admin",
    actimise_consultant: "Consultant",
    client_owner: "Client Owner",
    client_viewer: "Client Viewer",
  }[role] ?? role;
}

export default function DisclaimersPage() {
  const { token } = useAuth();
  const [records, setRecords] = useState<DisclaimerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<DisclaimerRecord | null>(null);

  useEffect(() => {
    apiFetch<DisclaimerRecord[]>("/disclaimers", token)
      .then(setRecords)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);

  const filtered = records.filter(r => {
    const q = search.toLowerCase();
    return (
      r.signerName.toLowerCase().includes(q) ||
      r.signerEmail.toLowerCase().includes(q) ||
      (r.engagementTitle ?? "").toLowerCase().includes(q) ||
      (r.userName ?? "").toLowerCase().includes(q)
    );
  });

  const handleExportCsv = () => {
    const cols = ["ID", "Signed At", "Signer Name", "Signer Email", "Account Name", "Role", "Engagement", "Type", "Disclaimer Version", "IP Address"];
    const rows = filtered.map(r => [
      r.id,
      formatDate(r.signedAt),
      r.signerName,
      r.signerEmail,
      r.userName ?? "",
      roleLabel(r.signerRole),
      r.engagementTitle ?? "(unlinked)",
      r.disclaimerType === "automation" ? "Automation Builder" : "Engagement",
      r.disclaimerVersion,
      r.ipAddress ?? "",
    ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(","));
    const csv = [cols.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `actimise-disclaimer-signatures-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <ConsoleLayout title="Disclaimer Signatures">
      <div className="max-w-5xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
                <Shield className="h-4.5 w-4.5 text-primary" />
              </div>
              <h1 className="text-xl font-bold">Disclaimer Signatures</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Legally binding engagement disclaimers signed by clients and consultants. Each record includes signer name, email, IP address, and timestamp.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={loading || filtered.length === 0} className="gap-2 shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-4 gap-4">
          <div className="rounded-lg border bg-card p-4 text-center">
            <p className="text-2xl font-bold text-primary">{records.length}</p>
            <p className="text-xs text-muted-foreground mt-0.5">Total signatures</p>
          </div>
          <div className="rounded-lg border bg-card p-4 text-center">
            <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">
              {records.filter(r => r.disclaimerType !== "automation").length}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">Engagement waivers</p>
          </div>
          <div className="rounded-lg border bg-card p-4 text-center">
            <p className="text-2xl font-bold text-violet-600 dark:text-violet-400">
              {records.filter(r => r.disclaimerType === "automation").length}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">Automation waivers</p>
          </div>
          <div className="rounded-lg border bg-card p-4 text-center">
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {new Set(records.map(r => r.signerEmail)).size}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">Unique signatories</p>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name, email, or engagement…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* Table */}
        <div className="rounded-lg border overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              <Shield className="h-8 w-8 mx-auto mb-3 opacity-30" />
              <p className="font-medium">No signatures found</p>
              <p className="text-sm mt-1">Signatures will appear here when engagements are started.</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b">
                <tr>
                  <th className="text-left p-3 font-semibold text-muted-foreground">Signatory</th>
                  <th className="text-left p-3 font-semibold text-muted-foreground">Engagement</th>
                  <th className="text-left p-3 font-semibold text-muted-foreground">Type</th>
                  <th className="text-left p-3 font-semibold text-muted-foreground">Role</th>
                  <th className="text-left p-3 font-semibold text-muted-foreground">Signed</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => (
                  <tr key={r.id} className="border-t hover:bg-muted/30 transition-colors">
                    <td className="p-3">
                      <div className="font-medium text-foreground">{r.signerName}</div>
                      <div className="text-xs text-muted-foreground">{r.signerEmail}</div>
                    </td>
                    <td className="p-3">
                      {r.engagementTitle ? (
                        <div className="flex items-center gap-1.5 text-foreground">
                          <Briefcase className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="line-clamp-1">{r.engagementTitle}</span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground italic text-xs">Not linked yet</span>
                      )}
                    </td>
                    <td className="p-3">
                      {r.disclaimerType === "automation" ? (
                        <Badge variant="outline" className="text-xs gap-1 border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-400 bg-violet-50 dark:bg-violet-500/10">
                          <Zap className="h-3 w-3" /> Automation
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs gap-1 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10">
                          <Shield className="h-3 w-3" /> Engagement
                        </Badge>
                      )}
                    </td>
                    <td className="p-3">
                      <Badge variant="outline" className="text-xs font-normal capitalize">
                        {roleLabel(r.signerRole)}
                      </Badge>
                    </td>
                    <td className="p-3 text-muted-foreground whitespace-nowrap">
                      {formatDate(r.signedAt)}
                    </td>
                    <td className="p-3">
                      <Button variant="ghost" size="sm" onClick={() => setSelected(r)} className="h-7 text-xs gap-1">
                        <FileText className="h-3.5 w-3.5" /> View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Detail modal */}
      {selected && (
        <Dialog open={!!selected} onOpenChange={() => setSelected(null)}>
          <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden">
            <div className="px-6 pt-6 pb-4 border-b shrink-0">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-primary" />
                  Disclaimer Signature Record #{selected.id}
                </DialogTitle>
              </DialogHeader>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {/* Status badge */}
              <div className="flex items-center gap-2 text-sm bg-emerald-50 dark:bg-emerald-500/100/10 border border-emerald-500/25 rounded-lg px-4 py-3">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-emerald-700 dark:text-emerald-300 font-medium">
                  Disclaimer signed and legally recorded
                </span>
              </div>

              {/* Signatory details */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 flex items-center gap-1.5">
                    <User className="h-3 w-3" /> Signatory
                  </p>
                  <p className="font-semibold text-foreground">{selected.signerName}</p>
                  <p className="text-sm text-muted-foreground">{selected.signerEmail}</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 flex items-center gap-1.5">
                    <Briefcase className="h-3 w-3" /> Engagement
                  </p>
                  <p className="font-semibold text-foreground">{selected.engagementTitle ?? "—"}</p>
                  <p className="text-sm text-muted-foreground">ID: {selected.engagementId ?? "Not linked"}</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 flex items-center gap-1.5">
                    <Calendar className="h-3 w-3" /> Date & Time
                  </p>
                  <p className="font-semibold text-foreground">{formatDate(selected.signedAt)}</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 flex items-center gap-1.5">
                    <Globe className="h-3 w-3" /> IP Address
                  </p>
                  <p className="font-semibold text-foreground font-mono">{selected.ipAddress ?? "Not recorded"}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Account Role</p>
                  <p className="font-medium text-foreground">{roleLabel(selected.signerRole)}</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Disclaimer Version</p>
                  <p className="font-medium text-foreground">v{selected.disclaimerVersion}</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Disclaimer Type</p>
                  <p className="font-medium text-foreground capitalize flex items-center gap-1.5">
                    {selected.disclaimerType === "automation" ? (
                      <><Zap className="h-3.5 w-3.5 text-violet-600" /> Automation Builder</>
                    ) : (
                      <><Shield className="h-3.5 w-3.5 text-blue-600" /> Engagement</>
                    )}
                  </p>
                </div>
              </div>

              {/* The disclaimer text they agreed to */}
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Disclaimer Text (as presented)</p>
                <div className="rounded-lg border bg-muted/30 p-4 text-xs font-mono leading-relaxed text-muted-foreground whitespace-pre-wrap max-h-48 overflow-y-auto">
                  {selected.disclaimerType === "automation" ? AUTOMATION_DISCLAIMER_TEXT : DISCLAIMER_TEXT}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t shrink-0">
              <Button variant="outline" size="sm" onClick={() => setSelected(null)} className="w-full">Close</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </ConsoleLayout>
  );
}
