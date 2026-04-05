import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { RefreshCw, BookOpen, Users, Shield, Layers } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

export default function PortalEnablePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/enable/${engId}`, token);
      setData(d);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  const generateContent = async () => {
    setGenerating(true);
    try {
      await apiFetch(`/enable/${engId}/generate`, token, { method: "POST" });
      toast({ title: "Enablement content created", description: "SOPs, training materials and governance model are ready." });
      await load();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(false); }
  };

  const sops = data?.sops ?? [];
  const governance = data?.governance;
  const training = data?.training ?? [];

  const hasContent = sops.length > 0 || governance || training.length > 0;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="enable">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="enable">
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 6: Enable</h1>
            <p className="text-muted-foreground mt-1">
              Prepare your team for the changes — standard operating procedures, training materials, and governance model.
            </p>
          </div>
          <Button onClick={generateContent} disabled={generating} className="shrink-0">
            <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
            {generating ? "Creating..." : hasContent ? "Regenerate" : "Generate Content"}
          </Button>
        </div>

        {!hasContent ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p className="font-semibold text-lg mb-2">Enablement content not yet created</p>
              <p className="text-sm mb-6 max-w-md mx-auto">
                Complete the Plan phase first, then generate your SOPs, training materials and governance framework.
              </p>
              <Button size="lg" onClick={generateContent} disabled={generating}>
                {generating ? "Creating enablement content..." : "Create Enablement Pack"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            <AiDraftBanner clientFacing />

            {/* SOPs */}
            {sops.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Layers className="h-5 w-5" /> Standard Operating Procedures</CardTitle>
                  <CardDescription>Step-by-step guides for the new process</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {sops.map((sop: any) => (
                    <div key={sop.id} className="p-4 border rounded-lg space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold">{sop.title}</p>
                        {sop.version && <Badge variant="outline" className="shrink-0 text-xs">v{sop.version}</Badge>}
                      </div>
                      {sop.purpose && <p className="text-sm text-muted-foreground">{sop.purpose}</p>}
                      {sop.steps && (
                        <div className="mt-3">
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Steps</p>
                          <p className="text-sm whitespace-pre-line">{sop.steps}</p>
                        </div>
                      )}
                      {sop.owner && <p className="text-xs text-muted-foreground mt-2">Owner: {sop.owner}</p>}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Training */}
            {training.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><BookOpen className="h-5 w-5" /> Training Materials</CardTitle>
                  <CardDescription>Resources to help your team learn the new ways of working</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {training.map((t: any) => (
                    <div key={t.id} className="p-3 border rounded-lg">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium">{t.title}</p>
                          {t.description && <p className="text-sm text-muted-foreground mt-0.5">{t.description}</p>}
                        </div>
                        <div className="flex gap-1 shrink-0">
                          {t.audience && <Badge variant="outline" className="text-xs">{t.audience}</Badge>}
                          {t.format && <Badge variant="secondary" className="text-xs">{t.format}</Badge>}
                        </div>
                      </div>
                      {t.content && <p className="text-sm mt-2 whitespace-pre-line">{t.content}</p>}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Governance */}
            {governance && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Shield className="h-5 w-5" /> Governance Model</CardTitle>
                  <CardDescription>How the process will be owned and managed going forward</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {governance.ownershipStructure && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Ownership</p>
                      <p className="text-sm whitespace-pre-line">{governance.ownershipStructure}</p>
                    </div>
                  )}
                  {governance.reviewCadence && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Review Cadence</p>
                      <p className="text-sm whitespace-pre-line">{governance.reviewCadence}</p>
                    </div>
                  )}
                  {governance.escalationPath && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Escalation Path</p>
                      <p className="text-sm whitespace-pre-line">{governance.escalationPath}</p>
                    </div>
                  )}
                  {governance.kpis && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">KPIs to Monitor</p>
                      <p className="text-sm whitespace-pre-line">{governance.kpis}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </PortalEngagementLayout>
  );
}
