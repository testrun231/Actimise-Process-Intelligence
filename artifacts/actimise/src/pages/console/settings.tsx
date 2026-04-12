import { useState, useEffect } from "react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Settings, Save, Loader2, Bot, Slack, Bell, ShieldCheck, AlertTriangle,
  CheckCircle2, Info, Zap, Send, Palette, FlaskConical, Play, Copy, MonitorPlay, ExternalLink
} from "lucide-react";
import { cn } from "@/lib/utils";

interface PlatformSettings {
  id: number;
  platformName: string;
  aiModelText: string;
  aiModelVision: string;
  slackWebhookUrl: string | null;
  telegramBotToken: string | null;
  telegramChatId: string | null;
  notifyOnNewIssue: boolean;
  nudgesEnabled: boolean;
  nudgeLoginEnabled: boolean;
  nudgeAnalysisEnabled: boolean;
  nudgePhaseStallEnabled: boolean;
  brandPrimaryColour: string | null;
  brandAccentColour: string | null;
  brandLogoUrl: string | null;
  brandPortalWelcomeMessage: string | null;
}

const AI_MODELS = [
  { value: "gpt-4o", label: "GPT-4o (Recommended)" },
  { value: "gpt-4o-mini", label: "GPT-4o Mini (Faster)" },
  { value: "gpt-5.2", label: "GPT-5.2 (Latest)" },
];

export default function SettingsPage() {
  const { token, user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "actimise_admin";

  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingSlack, setTestingSlack] = useState(false);

  // Form state
  const [platformName, setPlatformName] = useState("");
  const [aiModelText, setAiModelText] = useState("gpt-4o");
  const [aiModelVision, setAiModelVision] = useState("gpt-4o");
  const [slackWebhookUrl, setSlackWebhookUrl] = useState("");
  const [telegramBotToken, setTelegramBotToken] = useState("");
  const [telegramChatId, setTelegramChatId] = useState("");
  const [notifyOnNewIssue, setNotifyOnNewIssue] = useState(false);
  const [nudgesEnabled, setNudgesEnabled] = useState(true);
  const [nudgeLoginEnabled, setNudgeLoginEnabled] = useState(true);
  const [nudgeAnalysisEnabled, setNudgeAnalysisEnabled] = useState(true);
  const [nudgePhaseStallEnabled, setNudgePhaseStallEnabled] = useState(true);

  // Branding
  const [brandPrimaryColour, setBrandPrimaryColour] = useState("#1c3967");
  const [brandAccentColour, setBrandAccentColour] = useState("#ffd427");
  const [brandLogoUrl, setBrandLogoUrl] = useState("");
  const [brandPortalWelcomeMessage, setBrandPortalWelcomeMessage] = useState("");

  // Demo seed
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [seedResult, setSeedResult] = useState<{ credentials?: { consultant: { email: string; password: string }; client: { email: string; password: string } }; log?: string[] } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<PlatformSettings>("/settings", token);
      setSettings(data);
      setPlatformName(data.platformName);
      setAiModelText(data.aiModelText);
      setAiModelVision(data.aiModelVision);
      setSlackWebhookUrl(data.slackWebhookUrl ?? "");
      setTelegramBotToken(data.telegramBotToken ?? "");
      setTelegramChatId(data.telegramChatId ?? "");
      setNotifyOnNewIssue(data.notifyOnNewIssue);
      setNudgesEnabled(data.nudgesEnabled ?? true);
      setNudgeLoginEnabled(data.nudgeLoginEnabled ?? true);
      setNudgeAnalysisEnabled(data.nudgeAnalysisEnabled ?? true);
      setNudgePhaseStallEnabled(data.nudgePhaseStallEnabled ?? true);
      setBrandPrimaryColour(data.brandPrimaryColour ?? "#1c3967");
      setBrandAccentColour(data.brandAccentColour ?? "#ffd427");
      setBrandLogoUrl(data.brandLogoUrl ?? "");
      setBrandPortalWelcomeMessage(data.brandPortalWelcomeMessage ?? "");
    } catch (err: any) {
      toast({ title: "Failed to load settings", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await apiFetch<PlatformSettings>("/settings", token, {
        method: "PATCH",
        body: JSON.stringify({
          platformName: platformName.trim() || "Actimise Process Intelligence",
          aiModelText,
          aiModelVision,
          slackWebhookUrl: slackWebhookUrl.trim() || null,
          telegramBotToken: telegramBotToken.trim() || null,
          telegramChatId: telegramChatId.trim() || null,
          notifyOnNewIssue,
          nudgesEnabled,
          nudgeLoginEnabled,
          nudgeAnalysisEnabled,
          nudgePhaseStallEnabled,
          brandPrimaryColour: brandPrimaryColour || null,
          brandAccentColour: brandAccentColour || null,
          brandLogoUrl: brandLogoUrl.trim() || null,
          brandPortalWelcomeMessage: brandPortalWelcomeMessage.trim() || null,
        }),
      });
      setSettings(updated);
      toast({ title: "Settings saved", description: "Platform settings have been updated." });
    } catch (err: any) {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleTestSlack = async () => {
    setTestingSlack(true);
    try {
      await apiFetch("/settings/test-slack", token, { method: "POST" });
      toast({ title: "Slack test sent", description: "Check your Slack channel for the test message." });
    } catch (err: any) {
      toast({ title: "Slack test failed", description: err.message, variant: "destructive" });
    } finally {
      setTestingSlack(false);
    }
  };

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    setSeedResult(null);
    try {
      const data = await apiFetch<any>("/settings/seed-demo", token, { method: "POST" });
      setSeedResult(data.details);
      toast({ title: "Demo data loaded", description: "Thornfield Financial Services demo is ready." });
    } catch (err: any) {
      toast({ title: "Seed failed", description: err.message, variant: "destructive" });
    } finally {
      setSeedingDemo(false);
    }
  };

  if (loading) {
    return (
      <ConsoleLayout title="Settings">
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </ConsoleLayout>
    );
  }

  return (
    <ConsoleLayout title="Settings">
      <div className="max-w-3xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Platform Settings</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Configure the Actimise platform and integrations.</p>
          </div>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </div>

        {!isAdmin && (
          <div className="flex items-center gap-2 p-3 border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 rounded-lg text-sm text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Only Actimise Admins can modify platform settings. You can view settings but cannot save changes.
          </div>
        )}

        {/* ── Platform ────────────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Settings className="h-4 w-4 text-primary" />Platform
            </CardTitle>
            <CardDescription>General platform configuration and branding.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label className="text-sm font-medium">Platform Name</Label>
              <Input
                value={platformName}
                onChange={e => setPlatformName(e.target.value)}
                placeholder="Actimise Process Intelligence"
                className="mt-1.5"
                disabled={!isAdmin}
              />
              <p className="text-xs text-muted-foreground mt-1">Shown in the portal header and client-facing pages.</p>
            </div>
          </CardContent>
        </Card>

        {/* ── Branding ────────────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Palette className="h-4 w-4 text-primary" />White-Label Branding
            </CardTitle>
            <CardDescription>Customise the client portal colours, logo, and title.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-medium">Primary Colour</Label>
                <div className="flex items-center gap-2 mt-1.5">
                  <input
                    type="color"
                    value={brandPrimaryColour}
                    onChange={e => setBrandPrimaryColour(e.target.value)}
                    disabled={!isAdmin}
                    className="h-9 w-14 rounded border cursor-pointer disabled:opacity-50"
                  />
                  <Input
                    value={brandPrimaryColour}
                    onChange={e => setBrandPrimaryColour(e.target.value)}
                    placeholder="#1c3967"
                    className="font-mono text-sm"
                    disabled={!isAdmin}
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-1">Used for buttons and key actions in the portal.</p>
              </div>
              <div>
                <Label className="text-sm font-medium">Accent Colour</Label>
                <div className="flex items-center gap-2 mt-1.5">
                  <input
                    type="color"
                    value={brandAccentColour}
                    onChange={e => setBrandAccentColour(e.target.value)}
                    disabled={!isAdmin}
                    className="h-9 w-14 rounded border cursor-pointer disabled:opacity-50"
                  />
                  <Input
                    value={brandAccentColour}
                    onChange={e => setBrandAccentColour(e.target.value)}
                    placeholder="#ffd427"
                    className="font-mono text-sm"
                    disabled={!isAdmin}
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-1">Secondary highlight colour.</p>
              </div>
            </div>
            <div>
              <Label className="text-sm font-medium">Portal Welcome Message</Label>
              <Input
                value={brandPortalWelcomeMessage}
                onChange={e => setBrandPortalWelcomeMessage(e.target.value)}
                placeholder="e.g. Welcome to your ACME Process Insights portal"
                className="mt-1.5"
                disabled={!isAdmin}
              />
              <p className="text-xs text-muted-foreground mt-1">Optional welcome message shown at the top of the client portal.</p>
            </div>
            <div>
              <Label className="text-sm font-medium">Logo URL</Label>
              <Input
                value={brandLogoUrl}
                onChange={e => setBrandLogoUrl(e.target.value)}
                placeholder="https://example.com/logo.png"
                className="mt-1.5"
                disabled={!isAdmin}
              />
              <p className="text-xs text-muted-foreground mt-1">Public URL for your logo image (PNG/SVG, max 200×60 recommended).</p>
            </div>
            {brandLogoUrl && (
              <div className="p-3 border rounded-lg bg-muted/30 flex items-center gap-3">
                <img src={brandLogoUrl} alt="Brand logo preview" className="h-8 max-w-[120px] object-contain" onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                <p className="text-xs text-muted-foreground">Logo preview — ensure the URL is publicly accessible.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── AI Models ───────────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bot className="h-4 w-4 text-primary" />AI Models
            </CardTitle>
            <CardDescription>Configure which OpenAI models are used for analysis and vision tasks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-medium">Text / Analysis Model</Label>
                <Select value={aiModelText} onValueChange={setAiModelText} disabled={!isAdmin}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AI_MODELS.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">Used for all AI generation across phases.</p>
              </div>
              <div>
                <Label className="text-sm font-medium">Vision Model</Label>
                <Select value={aiModelVision} onValueChange={setAiModelVision} disabled={!isAdmin}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AI_MODELS.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">Used for process map and image analysis.</p>
              </div>
            </div>
            <div className="flex items-start gap-2 p-3 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-lg text-xs text-blue-800 dark:text-blue-300">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <span>Model changes apply to all new AI generation requests. Existing generated content is not affected.</span>
            </div>
          </CardContent>
        </Card>

        {/* ── Notifications ───────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-primary" />Notifications
            </CardTitle>
            <CardDescription>Configure Slack notifications when clients raise issues.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Notify toggle */}
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Notify on new issues</p>
                <p className="text-xs text-muted-foreground">Send a Slack message whenever a client raises a new issue.</p>
              </div>
              <Switch
                checked={notifyOnNewIssue}
                onCheckedChange={setNotifyOnNewIssue}
                disabled={!isAdmin}
              />
            </div>
            <Separator />
            {/* Slack */}
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Slack className="h-4 w-4 text-[#4A154B]" />
                <Label className="text-sm font-medium">Slack Webhook URL</Label>
                {settings?.slackWebhookUrl && (
                  <Badge className="text-xs bg-green-100 text-green-700 dark:text-green-400 border-0 gap-1">
                    <CheckCircle2 className="h-3 w-3" />Configured
                  </Badge>
                )}
              </div>
              <div className="flex gap-2">
                <Input
                  value={slackWebhookUrl}
                  onChange={e => setSlackWebhookUrl(e.target.value)}
                  placeholder="https://hooks.slack.com/services/..."
                  className="flex-1 font-mono text-xs"
                  disabled={!isAdmin}
                />
                {settings?.slackWebhookUrl && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleTestSlack}
                    disabled={testingSlack || !isAdmin}
                    className="gap-1.5 shrink-0"
                  >
                    {testingSlack ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Test
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Create an incoming webhook in your Slack workspace and paste the URL here.
              </p>
            </div>
            <Separator />
            {/* Telegram */}
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Zap className="h-4 w-4 text-[#2AABEE]" />
                <Label className="text-sm font-medium">Telegram (optional)</Label>
                {settings?.telegramBotToken && (
                  <Badge className="text-xs bg-green-100 text-green-700 dark:text-green-400 border-0 gap-1">
                    <CheckCircle2 className="h-3 w-3" />Configured
                  </Badge>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-muted-foreground">Bot Token</Label>
                  <Input
                    value={telegramBotToken}
                    onChange={e => setTelegramBotToken(e.target.value)}
                    placeholder="123456789:ABC..."
                    className="mt-1 font-mono text-xs"
                    type="password"
                    disabled={!isAdmin}
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Chat ID</Label>
                  <Input
                    value={telegramChatId}
                    onChange={e => setTelegramChatId(e.target.value)}
                    placeholder="-100123456789"
                    className="mt-1 font-mono text-xs"
                    disabled={!isAdmin}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Create a bot via @BotFather and add it to your group or channel to receive notifications.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* ── Nudge Settings ──────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-primary" />Client Nudge Settings
            </CardTitle>
            <CardDescription>Automated emails that pull inactive clients back into their engagement.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Enable automated nudges</p>
                <p className="text-xs text-muted-foreground">Master toggle — disabling this stops all automated nudge emails.</p>
              </div>
              <Switch checked={nudgesEnabled} onCheckedChange={setNudgesEnabled} disabled={!isAdmin} />
            </div>
            <Separator />
            {[
              { key: "nudgeLoginEnabled", label: "Login nudge (14 days)", desc: "Sent when a client hasn't logged in for 14+ days.", value: nudgeLoginEnabled, set: setNudgeLoginEnabled },
              { key: "nudgeAnalysisEnabled", label: "Analysis ready nudge (7 days)", desc: "Sent when analysis has been ready 7+ days with no portal view.", value: nudgeAnalysisEnabled, set: setNudgeAnalysisEnabled },
              { key: "nudgePhaseStallEnabled", label: "Phase stall nudge (21 days)", desc: "Sent when the engagement hasn't advanced in 21+ days.", value: nudgePhaseStallEnabled, set: setNudgePhaseStallEnabled },
            ].map(item => (
              <div key={item.key} className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.desc}</p>
                </div>
                <Switch checked={item.value} onCheckedChange={item.set} disabled={!isAdmin || !nudgesEnabled} />
              </div>
            ))}
          </CardContent>
        </Card>

        {/* ── Demo Data ───────────────────────────────────────────────────── */}
        {isAdmin && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <FlaskConical className="h-4 w-4 text-primary" />Demo Data
              </CardTitle>
              <CardDescription>
                Load the Thornfield Financial Services demo engagement — a fully-populated 8-phase example showing the complete process intelligence workflow. Safe to run multiple times (idempotent).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border bg-muted/40 p-4 space-y-2">
                <p className="text-sm font-medium">What gets created</p>
                <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-4">
                  <li>Organisation: <span className="font-medium text-foreground">Thornfield Financial Services</span></li>
                  <li>Engagement: <span className="font-medium text-foreground">Client Onboarding Process Improvement</span> (Phase 8 — all phases populated)</li>
                  <li>2 demo users: consultant &amp; client with pre-set credentials</li>
                  <li>Full 8-phase data: discovery, capture (10 AS-IS + 10 TO-BE steps), diagnosis, design, plan, enable, implement, measure</li>
                </ul>
              </div>

              {seedResult && (
                <div className="rounded-lg border border-green-200 bg-green-50 dark:bg-green-950/20 dark:border-green-900 p-4 space-y-3">
                  <p className="text-sm font-semibold text-green-800 dark:text-green-400 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" />Demo data loaded successfully
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    {seedResult.credentials && (
                      <>
                        <div className="rounded-md border bg-white dark:bg-background p-3 space-y-1">
                          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Consultant login</p>
                          <p className="text-sm font-mono">{seedResult.credentials.consultant.email}</p>
                          <p className="text-sm font-mono text-muted-foreground">{seedResult.credentials.consultant.password}</p>
                          <p className="text-xs text-muted-foreground">Login at <span className="font-medium">/console/login</span></p>
                        </div>
                        <div className="rounded-md border bg-white dark:bg-background p-3 space-y-1">
                          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Client login</p>
                          <p className="text-sm font-mono">{seedResult.credentials.client.email}</p>
                          <p className="text-sm font-mono text-muted-foreground">{seedResult.credentials.client.password}</p>
                          <p className="text-xs text-muted-foreground">Login at <span className="font-medium">/portal/login</span></p>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <div className="text-xs text-muted-foreground">
                  Existing data is preserved — this will not delete or overwrite anything.
                </div>
                <Button onClick={handleSeedDemo} disabled={seedingDemo} className="gap-2">
                  {seedingDemo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  {seedingDemo ? "Loading demo..." : "Load Demo Data"}
                </Button>
              </div>

              <div className="border-t pt-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium flex items-center gap-2">
                      <MonitorPlay className="h-4 w-4 text-primary" />Run Showcase
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Open the client portal or consultant console in a new tab — the demo credentials are pre-loaded so you can walk a client through the platform instantly.
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => window.open(`${window.location.origin}/console/login?showcase=true`, "_blank")}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />Consultant View
                    </Button>
                    <Button
                      size="sm"
                      className="gap-1.5"
                      onClick={() => window.open(`${window.location.origin}/portal/login?showcase=true`, "_blank")}
                    >
                      <MonitorPlay className="h-3.5 w-3.5" />Client Showcase
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── Security ────────────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 w-4 text-primary" />Security
            </CardTitle>
            <CardDescription>Platform security information and compliance status.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              { label: "Data Encryption", detail: "AES-256-GCM at rest for all client data", status: "active" },
              { label: "Authentication", detail: "JWT with 7-day expiry, bcrypt password hashing", status: "active" },
              { label: "Transport Security", detail: "TLS enforced on all connections", status: "active" },
              { label: "Access Control", detail: "Role-based access (Admin / Consultant / Client Owner / Viewer)", status: "active" },
            ].map(item => (
              <div key={item.label} className="flex items-center justify-between p-3 border rounded-lg">
                <div>
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.detail}</p>
                </div>
                <Badge className={cn("text-xs border-0 gap-1", item.status === "active" ? "bg-green-100 text-green-700 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:text-amber-400")}>
                  <CheckCircle2 className="h-3 w-3" />Active
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving || !isAdmin} className="gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </div>
    </ConsoleLayout>
  );
}
