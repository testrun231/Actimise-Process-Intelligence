import { useState, useEffect, useRef } from "react";
import { useParams } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { EngagementLayout } from "@/components/EngagementLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Loader2, FileText, Edit3, Save, Copy, Check, Printer } from "lucide-react";
import { MarkdownContent } from "@/components/MarkdownContent";

interface Proposal {
  id: number;
  engagementId: number;
  content: string;
  generatedAt: string;
  isDraft: boolean;
}

export default function ProposalPage() {
  const { engId } = useParams();
  const engagementId = parseInt(engId!, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  const load = async () => {
    if (!token) return;
    try {
      const p = await apiFetch<Proposal>(`/engagements/${engagementId}/proposal`, token);
      setProposal(p);
    } catch {
      setProposal(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [engagementId, token]);

  const generate = async () => {
    setGenerating(true);
    try {
      const p = await apiFetch<Proposal>(`/engagements/${engagementId}/proposal/generate`, token, { method: "POST" });
      setProposal(p);
      toast({ title: "Proposal generated" });
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally {
      setGenerating(false);
    }
  };

  const startEdit = () => {
    setEditContent(proposal?.content ?? "");
    setEditing(true);
  };

  const saveEdits = async () => {
    if (!proposal) return;
    setSaving(true);
    try {
      const updated = await apiFetch<Proposal>(`/engagements/${engagementId}/proposal/${proposal.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ content: editContent }),
      });
      setProposal(updated);
      setEditing(false);
      toast({ title: "Proposal saved" });
    } catch (err: any) {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!proposal?.content) return;
    await navigator.clipboard.writeText(proposal.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <EngagementLayout engagementId={engagementId} phaseName="Client Proposal" phaseKey="proposal">
      <style>{`
        @media print {
          body > *:not(.print-area) { display: none !important; }
          .print-area { display: block !important; padding: 40px; }
          .no-print { display: none !important; }
          .print-area h1 { font-size: 24px; margin-bottom: 8px; }
          .print-area h2 { font-size: 18px; margin: 24px 0 8px; }
          .print-area h3 { font-size: 15px; margin: 16px 0 6px; }
          .print-area p { font-size: 13px; line-height: 1.7; margin-bottom: 10px; }
          .print-area table { width: 100%; border-collapse: collapse; font-size: 13px; }
          .print-area td, .print-area th { border: 1px solid #ddd; padding: 6px 10px; }
          .print-header { border-bottom: 2px solid #1c3967; margin-bottom: 32px; padding-bottom: 16px; }
        }
      `}</style>

      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground py-12 justify-center">
          <Loader2 className="h-5 w-5 animate-spin" />Loading...
        </div>
      ) : !proposal ? (
        <Card>
          <CardContent className="py-16 text-center">
            <FileText className="h-12 w-12 mx-auto mb-4 opacity-20" />
            <p className="font-semibold text-lg mb-2">No proposal yet</p>
            <p className="text-sm text-muted-foreground mb-6 max-w-sm mx-auto">
              Actimise will draft a full 8-section proposal using your engagement context, approach, and stakeholder data.
            </p>
            <Button size="lg" onClick={generate} disabled={generating}>
              {generating ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Actimise is drafting your proposal…</>
              ) : (
                <><FileText className="h-4 w-4 mr-2" />Generate Proposal</>
              )}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {/* Action bar */}
          <div className="flex items-center gap-2 flex-wrap no-print">
            <Button variant="outline" size="sm" onClick={generate} disabled={generating} className="gap-1.5">
              {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
              {generating ? "Regenerating…" : "Regenerate"}
            </Button>
            {!editing ? (
              <Button variant="outline" size="sm" onClick={startEdit} className="gap-1.5">
                <Edit3 className="h-3.5 w-3.5" />Edit
              </Button>
            ) : (
              <>
                <Button size="sm" onClick={saveEdits} disabled={saving} className="gap-1.5">
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save Edits
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
              </>
            )}
            {!editing && (
              <>
                <Button variant="outline" size="sm" onClick={handleCopy} className="gap-1.5">
                  {copied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied!" : "Copy"}
                </Button>
                <Button variant="outline" size="sm" onClick={handlePrint} className="gap-1.5">
                  <Printer className="h-3.5 w-3.5" />Print / Save PDF
                </Button>
              </>
            )}
            <span className="text-xs text-muted-foreground ml-auto">
              Generated {new Date(proposal.generatedAt).toLocaleDateString("en-GB")}
              {!proposal.isDraft && " · Saved"}
            </span>
          </div>

          {/* Proposal content */}
          <Card>
            <CardContent className="py-6">
              {editing ? (
                <Textarea
                  value={editContent}
                  onChange={e => setEditContent(e.target.value)}
                  className="min-h-[600px] font-mono text-sm resize-y"
                />
              ) : (
                <div ref={printRef} className="print-area">
                  <div className="print-header hidden print:block mb-8">
                    <h1 className="text-2xl font-bold text-slate-800">Actimise Process Intelligence</h1>
                    <p className="text-sm text-slate-500">Client Proposal · Generated {new Date(proposal.generatedAt).toLocaleDateString("en-GB")}</p>
                  </div>
                  <div className="prose prose-sm dark:prose-invert max-w-none">
                    <MarkdownContent content={proposal.content} />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </EngagementLayout>
  );
}
