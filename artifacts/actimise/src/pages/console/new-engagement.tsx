import { useState } from "react";
import { useLocation } from "wouter";
import { useGetOrganisations } from "@workspace/api-client-react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Plus, Building2 } from "lucide-react";

export default function NewEngagementPage() {
  const [, setLocation] = useLocation();
  const { token } = useAuth();
  const { toast } = useToast();
  const { data: orgs } = useGetOrganisations();
  const [loading, setLoading] = useState(false);
  const [showNewOrg, setShowNewOrg] = useState(false);

  const [form, setForm] = useState({
    title: "",
    description: "",
    organisationId: "",
  });

  const [orgForm, setOrgForm] = useState({
    name: "",
    sector: "",
    country: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title || !form.organisationId) {
      toast({ title: "Required fields missing", description: "Title and organisation are required.", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const eng = await apiFetch<{ id: number }>("/engagements", token, {
        method: "POST",
        body: JSON.stringify({ title: form.title, description: form.description || null, organisationId: parseInt(form.organisationId) }),
      });
      toast({ title: "Engagement created", description: "Starting in Discovery phase." });
      setLocation(`/console/engagement/${eng.id}/discovery`);
    } catch (err: any) {
      toast({ title: "Failed to create", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleCreateOrg = async () => {
    if (!orgForm.name) { toast({ title: "Organisation name required", variant: "destructive" }); return; }
    try {
      const org = await apiFetch<{ id: number; name: string }>("/organisations", token, {
        method: "POST",
        body: JSON.stringify(orgForm),
      });
      setForm(f => ({ ...f, organisationId: org.id.toString() }));
      setShowNewOrg(false);
      toast({ title: "Organisation created" });
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  return (
    <ConsoleLayout title="New Engagement">
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold">New Engagement</h1>
          <p className="text-muted-foreground">Start a new process intelligence engagement</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Engagement Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="title">Engagement Title *</Label>
                <Input
                  id="title"
                  placeholder="e.g. Accounts Payable Process Review"
                  value={form.title}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  placeholder="Brief description of the engagement scope..."
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  className="mt-1"
                  rows={3}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Client Organisation</CardTitle>
              <CardDescription>Select an existing client or create a new one</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!showNewOrg ? (
                <div className="space-y-3">
                  <div>
                    <Label>Organisation *</Label>
                    <Select value={form.organisationId} onValueChange={v => setForm(f => ({ ...f, organisationId: v }))}>
                      <SelectTrigger className="mt-1">
                        <SelectValue placeholder="Select organisation..." />
                      </SelectTrigger>
                      <SelectContent>
                        {(orgs as any[] | undefined)?.map((org: any) => (
                          <SelectItem key={org.id} value={org.id.toString()}>
                            <div className="flex items-center gap-2">
                              <Building2 className="h-3 w-3" />
                              {org.name}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowNewOrg(true)}>
                    <Plus className="h-4 w-4 mr-2" /> Create New Organisation
                  </Button>
                </div>
              ) : (
                <div className="space-y-3 p-4 bg-muted/50 rounded-lg">
                  <p className="text-sm font-medium">New Organisation</p>
                  <div>
                    <Label>Name *</Label>
                    <Input value={orgForm.name} onChange={e => setOrgForm(f => ({ ...f, name: e.target.value }))} className="mt-1" placeholder="Company name" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Sector</Label>
                      <Input value={orgForm.sector} onChange={e => setOrgForm(f => ({ ...f, sector: e.target.value }))} className="mt-1" placeholder="e.g. Financial Services" />
                    </div>
                    <div>
                      <Label>Country</Label>
                      <Input value={orgForm.country} onChange={e => setOrgForm(f => ({ ...f, country: e.target.value }))} className="mt-1" placeholder="e.g. UK" />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" onClick={handleCreateOrg}>Create Organisation</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowNewOrg(false)}>Cancel</Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex gap-3">
            <Button type="submit" disabled={loading}>
              {loading ? "Creating..." : "Create Engagement"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setLocation("/console/engagements")}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </ConsoleLayout>
  );
}
