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
  CheckCircle2, Info, Zap, Send, Palette, Copy, Mail, Database, RefreshCw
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
  notifyEmailNewIntake: boolean;
  notifyEmailEngagementRequest: boolean;
  notifyEmailPhaseAdvancement: boolean;
  notifySlackNewIntake: boolean;
  notifySlackEngagementRequest: boolean;
  notifySlackPhaseAdvancement: boolean;
  notifySlackNewIssue: boolean;
  nudgesEnabled: boolean;
  nudgeLoginEnabled: boolean;
  nudgeAnalysisEnabled: boolean;
  nudgePhaseStallEnabled: boolean;
  brandPrimaryColour: string | null;
  brandAccentColour: string | null;
  brandLogoUrl: string | null;
  brandPortalWelcomeMessage: string | null;
  trialBookingUrl: string | null;
}

interface EmailStatus {
  configured: boolean;
  verified?: boolean;
  host: string;
  port: number;
  secure: boolean;
  from: string;
  replyTo: string | null;
  smtpUser: string | null;
  appUrl: string;
  timeoutMs: number;
  resolvedFrom: Record<string, string>;
  missing: string[];
  error?: string;
  code?: string;
  recommendation?: string;
  probes?: Array<{
    label: string;
    host: string;
    port: number;
    secure: boolean;
    ok: boolean;
    code?: string;
    error?: string;
    recommendation?: string;
  }>;
}

interface AiStatus {
  selectedProvider: "anthropic" | "openai";
  selectedModel: string;
  selectedModelSource: "override" | "settings" | "environment";
  environmentModel: string | null;
  environmentModelSource: string | null;
  openAiModel: string | null;
  openAiModelSource: string | null;
  openAiApiKeyConfigured: boolean;
  openAiApiKeySource: string | null;
  openAiBaseUrlConfigured: boolean;
  openAiBaseUrlSource: string | null;
  anthropicApiKeyConfigured: boolean;
  anthropicApiKeySource: string | null;
  validatorModel: string;
  missing: string[];
}

const AI_MODELS = [
  { value: "gpt-5.4", label: "OpenAI · GPT-5.4 (Azure/OpenAI deployment)" },
  { value: "claude-sonnet-4-5-20250929", label: "Anthropic · Claude Sonnet 4.5" },
  { value: "claude-haiku-4-5-20251001", label: "Anthropic · Claude Haiku 4.5 (Faster)" },
  { value: "gpt-4o", label: "OpenAI · GPT-4o (Compatible)" },
  { value: "gpt-4o-mini", label: "OpenAI · GPT-4o Mini (Faster)" },
];

function normaliseAiModelValue(value: string | null | undefined): string {
  if (value === "gpt-5.2" || value === "gpt-5.2-mini") return "gpt-5.4";
  return value || "gpt-5.4";
}

function EvalQualityCard({ token, apiFetch: fetch_ }: { token: string | null; apiFetch: typeof apiFetch }) {
  const { toast } = useToast();
  const [run, setRun] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    fetch_<any[]>("/eval/runs?limit=1", token).then(data => {
      setRun(Array.isArray(data) && data.length > 0 ? data[0] : null);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const handleRunQuick = async () => {
    setRunning(true);
    try {
      const result = await fetch_<any>("/eval/run", token, { method: "POST", body: JSON.stringify({ label: "Quick check from Settings" }) });
      setRun(result);
      toast({ title: "Quick check complete", description: `Score: ${result?.overallScore ?? "—"}%` });
    } catch (err: any) {
      toast({ title: "Run failed", description: err.message, variant: "destructive" });
    } finally {
      setRunning(false);
    }
  };

  const score = run?.overallScore ?? null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Zap className="h-4 w-4 text-primary" />AI Quality
        </CardTitle>
        <CardDescription>Last AI step-classification evaluation run. Run a quick check to verify the pipeline is performing correctly.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : run ? (
          <div className="flex items-center gap-6">
            <div>
              <p className="text-3xl font-bold tabular-nums" style={{ color: score !== null && score >= 80 ? "#16a34a" : score !== null && score >= 60 ? "#d97706" : "#dc2626" }}>
                {score ?? "—"}%
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {score !== null && score >= 80 ? "Classification working well" : score !== null && score >= 60 ? "Some categories need attention" : "Classification degraded"}
              </p>
            </div>
            <div className="space-y-1 text-sm">
              <p className="text-muted-foreground">Last run: <span className="text-foreground font-medium">{new Date(run.runAt).toLocaleDateString("en-GB")}</span></p>
              {run.passed !== undefined && <p className="text-muted-foreground">Pass / fail: <span className="text-green-600 font-medium">{run.passed}</span> / <span className="text-red-600 font-medium">{run.failed}</span></p>}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No evaluation runs yet.</p>
        )}
        <Button variant="outline" size="sm" onClick={handleRunQuick} disabled={running} className="gap-2">
          {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
          {running ? "Running..." : "Run quick check"}
        </Button>
        {running && <p className="text-xs text-muted-foreground">This may take 30–60 seconds. The result will appear when done.</p>}
      </CardContent>
    </Card>
  );
}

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
  const [aiModelText, setAiModelText] = useState("gpt-5.4");
  const [aiModelVision, setAiModelVision] = useState("gpt-5.4");
  const [legacyAiModelDetected, setLegacyAiModelDetected] = useState(false);
  const [slackWebhookUrl, setSlackWebhookUrl] = useState("");
  const [telegramBotToken, setTelegramBotToken] = useState("");
  const [telegramChatId, setTelegramChatId] = useState("");
  const [notifyOnNewIssue, setNotifyOnNewIssue] = useState(false);
  const [notifyEmailNewIntake, setNotifyEmailNewIntake] = useState(true);
  const [notifyEmailEngagementRequest, setNotifyEmailEngagementRequest] = useState(true);
  const [notifyEmailPhaseAdvancement, setNotifyEmailPhaseAdvancement] = useState(false);
  const [notifySlackNewIntake, setNotifySlackNewIntake] = useState(false);
  const [notifySlackEngagementRequest, setNotifySlackEngagementRequest] = useState(false);
  const [notifySlackPhaseAdvancement, setNotifySlackPhaseAdvancement] = useState(false);
  const [notifySlackNewIssue, setNotifySlackNewIssue] = useState(false);
  const [nudgesEnabled, setNudgesEnabled] = useState(true);
  const [nudgeLoginEnabled, setNudgeLoginEnabled] = useState(true);
  const [nudgeAnalysisEnabled, setNudgeAnalysisEnabled] = useState(true);
  const [nudgePhaseStallEnabled, setNudgePhaseStallEnabled] = useState(true);
  const [emailStatus, setEmailStatus] = useState<EmailStatus | null>(null);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailTesting, setEmailTesting] = useState(false);
  const [emailTestTo, setEmailTestTo] = useState(user?.email ?? "");
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [aiStatusLoading, setAiStatusLoading] = useState(false);

  // Security status (admin only)
  type SecurityCheck = { label: string; detail: string; status: "active" | "warning" | "error"; note?: string };
  const [securityChecks, setSecurityChecks] = useState<SecurityCheck[]>([]);
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityCheckedAt, setSecurityCheckedAt] = useState<string | null>(null);

  const fetchSecurityStatus = () => {
    if (!isAdmin) return;
    setSecurityLoading(true);
    apiFetch<{ checks: SecurityCheck[]; checkedAt: string }>("/settings/security-status", token)
      .then(data => { setSecurityChecks(data.checks); setSecurityCheckedAt(data.checkedAt); })
      .catch(() => {})
      .finally(() => setSecurityLoading(false));
  };

  const fetchEmailStatus = async () => {
    if (!isAdmin) return;
    setEmailLoading(true);
    try {
      const data = await apiFetch<EmailStatus>("/settings/email-status", token);
      setEmailStatus(data);
    } catch (err: any) {
      if (err?.data?.host) setEmailStatus(err.data as EmailStatus);
      else toast({ title: "Email status failed", description: err.message, variant: "destructive" });
    } finally {
      setEmailLoading(false);
    }
  };

  const handleTestEmail = async () => {
    setEmailTesting(true);
    try {
      const result = await apiFetch<{ sent: boolean; toEmail: string }>("/settings/email-test", token, {
        method: "POST",
        body: JSON.stringify({ toEmail: emailTestTo.trim() || user?.email }),
      });
      toast({ title: "Test email sent", description: `Delivered to ${result.toEmail}.` });
      await fetchEmailStatus();
    } catch (err: any) {
      if (err?.data?.diagnostics) setEmailStatus({ ...(err.data.diagnostics as EmailStatus), verified: false, error: err.data.error, code: err.data.code });
      toast({ title: "Test email failed", description: err.message, variant: "destructive" });
    } finally {
      setEmailTesting(false);
    }
  };

  const fetchAiStatus = async () => {
    if (!isAdmin) return;
    setAiStatusLoading(true);
    try {
      const data = await apiFetch<AiStatus>("/settings/ai-status", token);
      setAiStatus(data);
    } catch (err: any) {
      toast({ title: "AI status failed", description: err.message, variant: "destructive" });
    } finally {
      setAiStatusLoading(false);
    }
  };

  // Benchmark data (admin only)
  const [benchmarks, setBenchmarks] = useState<any[]>([]);
  const [benchmarkLoading, setBenchmarkLoading] = useState(false);
  const [benchmarkRebuilding, setBenchmarkRebuilding] = useState(false);

  // Branding
  const [brandPrimaryColour, setBrandPrimaryColour] = useState("#1c3967");
  const [brandAccentColour, setBrandAccentColour] = useState("#ffd427");
  const [brandLogoUrl, setBrandLogoUrl] = useState("");
  const [brandPortalWelcomeMessage, setBrandPortalWelcomeMessage] = useState("");
  const [trialBookingUrl, setTrialBookingUrl] = useState("");


  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<PlatformSettings>("/settings", token);
      setSettings(data);
      setPlatformName(data.platformName);
      setLegacyAiModelDetected([data.aiModelText, data.aiModelVision].some(value => value === "gpt-5.2" || value === "gpt-5.2-mini"));
      setAiModelText(normaliseAiModelValue(data.aiModelText));
      setAiModelVision(normaliseAiModelValue(data.aiModelVision));
      setSlackWebhookUrl(data.slackWebhookUrl ?? "");
      setTelegramBotToken(data.telegramBotToken ?? "");
      setTelegramChatId(data.telegramChatId ?? "");
      setNotifyOnNewIssue(data.notifyOnNewIssue);
      setNotifyEmailNewIntake(data.notifyEmailNewIntake ?? true);
      setNotifyEmailEngagementRequest(data.notifyEmailEngagementRequest ?? true);
      setNotifyEmailPhaseAdvancement(data.notifyEmailPhaseAdvancement ?? false);
      setNotifySlackNewIntake(data.notifySlackNewIntake ?? false);
      setNotifySlackEngagementRequest(data.notifySlackEngagementRequest ?? false);
      setNotifySlackPhaseAdvancement(data.notifySlackPhaseAdvancement ?? false);
      setNotifySlackNewIssue(data.notifySlackNewIssue ?? false);
      setNudgesEnabled(data.nudgesEnabled ?? true);
      setNudgeLoginEnabled(data.nudgeLoginEnabled ?? true);
      setNudgeAnalysisEnabled(data.nudgeAnalysisEnabled ?? true);
      setNudgePhaseStallEnabled(data.nudgePhaseStallEnabled ?? true);
      setBrandPrimaryColour(data.brandPrimaryColour ?? "#1c3967");
      setBrandAccentColour(data.brandAccentColour ?? "#ffd427");
      setBrandLogoUrl(data.brandLogoUrl ?? "");
      setBrandPortalWelcomeMessage(data.brandPortalWelcomeMessage ?? "");
      setTrialBookingUrl(data.trialBookingUrl ?? "");
    } catch (err: any) {
      toast({ title: "Failed to load settings", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (user?.email && !emailTestTo) setEmailTestTo(user.email);
  }, [user?.email, emailTestTo]);

  useEffect(() => {
    if (!isAdmin) return;
    setBenchmarkLoading(true);
    apiFetch<any[]>("/benchmarks", token).then(data => {
      setBenchmarks(data ?? []);
    }).catch(() => {}).finally(() => setBenchmarkLoading(false));
    fetchSecurityStatus();
    fetchEmailStatus();
    fetchAiStatus();
  }, [isAdmin]);

  const handleRebuildBenchmarks = async () => {
    setBenchmarkRebuilding(true);
    try {
      const result = await apiFetch<any>("/admin/benchmarks/update", token, { method: "POST" });
      toast({ title: `Rebuilt ${result.recordsUpdated} record${result.recordsUpdated !== 1 ? "s" : ""} from ${result.engagementsProcessed} completed engagement${result.engagementsProcessed !== 1 ? "s" : ""}` });
      const data = await apiFetch<any[]>("/benchmarks", token);
      setBenchmarks(data ?? []);
    } catch (err: any) {
      toast({ title: "Rebuild failed", description: err.message, variant: "destructive" });
    } finally {
      setBenchmarkRebuilding(false);
    }
  };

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
          notifyEmailNewIntake,
          notifyEmailEngagementRequest,
          notifyEmailPhaseAdvancement,
          notifySlackNewIntake,
          notifySlackEngagementRequest,
          notifySlackPhaseAdvancement,
          notifySlackNewIssue,
          nudgesEnabled,
          nudgeLoginEnabled,
          nudgeAnalysisEnabled,
          nudgePhaseStallEnabled,
          brandPrimaryColour: brandPrimaryColour || null,
          brandAccentColour: brandAccentColour || null,
          brandLogoUrl: brandLogoUrl.trim() || null,
          brandPortalWelcomeMessage: brandPortalWelcomeMessage.trim() || null,
          trialBookingUrl: trialBookingUrl.trim() || null,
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
            <div className="border-t pt-4">
              <Label className="text-sm font-medium">Free Trial Booking URL</Label>
              <Input
                value={trialBookingUrl}
                onChange={e => setTrialBookingUrl(e.target.value)}
                placeholder="https://calendly.com/yourname/consultation"
                className="mt-1.5"
                disabled={!isAdmin}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Link shown to free-trial clients to book a paid consultation (Calendly, Cal.com, etc.). Shown as the CTA button in their discovery portal.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* ── AI Models ───────────────────────────────────────────────────── */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Bot className="h-4 w-4 text-primary" />
            <h2 className="text-base font-semibold">AI Models</h2>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Configure the default AI models for new requests. Provider API keys stay in Railway environment variables on the API service; this setting only chooses which configured model to use.
          </p>
          {legacyAiModelDetected && (
            <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              This workspace was using the old GPT-5.2 label. It has been upgraded on screen to GPT-5.4; save settings to persist the new deployment name.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Left — Text / Analysis */}
            <Card className="border-l-4 border-l-primary">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Bot className="h-4 w-4 text-primary" />
                  Text &amp; Analysis
                </CardTitle>
                <CardDescription className="text-xs">
                  Used by the shared generation pipeline for discovery, analysis, reports, and written outputs across phases.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Select value={aiModelText} onValueChange={setAiModelText} disabled={!isAdmin}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AI_MODELS.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-2">Currently: <span className="font-medium text-foreground">{AI_MODELS.find(m => m.value === aiModelText)?.label ?? aiModelText}</span></p>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Requires the matching Railway API variable: <span className="font-mono">AI_INTEGRATIONS_OPENAI_API_KEY</span> or <span className="font-mono">OPENAI_API_KEY</span> for OpenAI/Azure, or <span className="font-mono">ANTHROPIC_API_KEY</span> for Anthropic.
                </p>
              </CardContent>
            </Card>

            {/* Right — Vision */}
            <Card className="border-l-4 border-l-violet-500">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Bot className="h-4 w-4 text-violet-500" />
                  Vision &amp; Image Analysis
                </CardTitle>
                <CardDescription className="text-xs">
                  Preferred model for image-aware analysis. Some specialist capture routes may still use pinned models until migrated.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Select value={aiModelVision} onValueChange={setAiModelVision} disabled={!isAdmin}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AI_MODELS.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-2">Currently: <span className="font-medium text-foreground">{AI_MODELS.find(m => m.value === aiModelVision)?.label ?? aiModelVision}</span></p>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Image-capable shared flows use this preference when possible; specialist capture OCR routes may still use pinned OpenAI calls.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* AI Health - admin only */}
        {isAdmin && (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Bot className="h-4 w-4 text-primary" />AI Health
                  </CardTitle>
                  <CardDescription>
                    Live AI runtime diagnostics from the API service. API keys are only checked for presence and are never shown.
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={fetchAiStatus} disabled={aiStatusLoading} className="gap-1.5 shrink-0">
                  {aiStatusLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  {aiStatusLoading ? "Checking..." : "Check now"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {aiStatusLoading && !aiStatus ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                  <Loader2 className="h-4 w-4 animate-spin" />Checking AI runtime configuration...
                </div>
              ) : !aiStatus ? (
                <p className="text-sm text-muted-foreground">No AI status loaded yet.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Badge className={cn("border-0 gap-1", aiStatus.selectedProvider === "openai" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" : "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300")}>
                      <Bot className="h-3 w-3" />
                      {aiStatus.selectedProvider === "openai" ? "OpenAI / Azure" : "Anthropic"}
                    </Badge>
                    <Badge className={cn("border-0 gap-1", aiStatus.missing.length === 0 ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400")}>
                      {aiStatus.missing.length === 0 ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                      {aiStatus.missing.length === 0 ? "Ready" : "Missing config"}
                    </Badge>
                    <Badge variant="outline">Model source: {aiStatus.selectedModelSource}</Badge>
                  </div>

                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
                    {[
                      ["Selected model", aiStatus.selectedModel],
                      ["Environment model", aiStatus.environmentModel ?? "Not set"],
                      ["OpenAI model env", aiStatus.openAiModel ?? "Not set"],
                      ["OpenAI/Azure key", aiStatus.openAiApiKeyConfigured ? `Configured via ${aiStatus.openAiApiKeySource}` : "Not configured"],
                      ["OpenAI/Azure base URL", aiStatus.openAiBaseUrlConfigured ? `Configured via ${aiStatus.openAiBaseUrlSource}` : "Not configured"],
                      ["Anthropic key", aiStatus.anthropicApiKeyConfigured ? `Configured via ${aiStatus.anthropicApiKeySource}` : "Not configured"],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg border bg-muted/30 px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
                        <p className="mt-0.5 truncate font-mono text-xs">{value}</p>
                      </div>
                    ))}
                  </div>

                  {aiStatus.missing.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                      <p className="font-medium">Missing Railway variables</p>
                      <p className="mt-1 text-xs">{aiStatus.missing.join(", ")}</p>
                    </div>
                  )}

                  <div className="rounded-lg border bg-muted/30 px-3 py-3 text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">Azure/OpenAI Railway values for the current setup</p>
                    <p className="mt-1 font-mono">AI_MODEL_PRIMARY=gpt-5.4</p>
                    <p className="font-mono">AI_INTEGRATIONS_OPENAI_BASE_URL=https://actimise-portal.services.ai.azure.com/openai/v1/</p>
                    <p className="font-mono">AI_INTEGRATIONS_OPENAI_MODEL=gpt-5.4</p>
                    <p className="mt-2">Keep the API key in Railway only. Do not put provider keys in frontend variables.</p>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── Notifications ───────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-primary" />Notifications
            </CardTitle>
            <CardDescription>
              Choose which events trigger email and Slack alerts. Configure your Slack webhook below to enable Slack notifications.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">

            {/* Slack webhook config */}
            <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Slack className="h-4 w-4 text-[#4A154B]" />
                <Label className="text-sm font-semibold">Slack Webhook URL</Label>
                {settings?.slackWebhookUrl && (
                  <Badge className="text-xs bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 border-0 gap-1">
                    <CheckCircle2 className="h-3 w-3" />Connected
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
              <p className="text-xs text-muted-foreground">
                Create an incoming webhook in your Slack workspace. Go to <strong>api.slack.com/apps</strong> → Your App → Incoming Webhooks.
              </p>
            </div>

            <Separator />

            {/* Per-event notification matrix */}
            <div>
              <div className="grid grid-cols-[1fr_auto_auto] gap-x-6 gap-y-3 items-center">
                {/* Header row */}
                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Event</div>
                <div className="flex items-center gap-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-14 justify-center">
                  <Mail className="h-3.5 w-3.5" />Email
                </div>
                <div className="flex items-center gap-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-14 justify-center">
                  <Slack className="h-3 w-3" />Slack
                </div>

                {/* Intake form submission */}
                <div>
                  <p className="text-sm font-medium">New intake request</p>
                  <p className="text-xs text-muted-foreground">Someone submits the public "Start your journey" form</p>
                </div>
                <div className="flex justify-center">
                  <Switch checked={notifyEmailNewIntake} onCheckedChange={setNotifyEmailNewIntake} disabled={!isAdmin} />
                </div>
                <div className="flex justify-center">
                  <Switch checked={notifySlackNewIntake} onCheckedChange={setNotifySlackNewIntake} disabled={!isAdmin || !settings?.slackWebhookUrl} />
                </div>

                <div className="col-span-3 border-t" />

                {/* Engagement request */}
                <div>
                  <p className="text-sm font-medium">Engagement request from client portal</p>
                  <p className="text-xs text-muted-foreground">An existing client requests a new engagement</p>
                </div>
                <div className="flex justify-center">
                  <Switch checked={notifyEmailEngagementRequest} onCheckedChange={setNotifyEmailEngagementRequest} disabled={!isAdmin} />
                </div>
                <div className="flex justify-center">
                  <Switch checked={notifySlackEngagementRequest} onCheckedChange={setNotifySlackEngagementRequest} disabled={!isAdmin || !settings?.slackWebhookUrl} />
                </div>

                <div className="col-span-3 border-t" />

                {/* Phase advancement */}
                <div>
                  <p className="text-sm font-medium">Phase approved by client</p>
                  <p className="text-xs text-muted-foreground">Client signs off a phase — engagement advances to the next stage</p>
                </div>
                <div className="flex justify-center">
                  <Switch checked={notifyEmailPhaseAdvancement} onCheckedChange={setNotifyEmailPhaseAdvancement} disabled={!isAdmin} />
                </div>
                <div className="flex justify-center">
                  <Switch checked={notifySlackPhaseAdvancement} onCheckedChange={setNotifySlackPhaseAdvancement} disabled={!isAdmin || !settings?.slackWebhookUrl} />
                </div>

                <div className="col-span-3 border-t" />

                {/* New issue */}
                <div>
                  <p className="text-sm font-medium">New issue raised by client</p>
                  <p className="text-xs text-muted-foreground">Client logs an issue or escalation</p>
                </div>
                <div className="flex justify-center">
                  <Switch checked={notifyOnNewIssue} onCheckedChange={setNotifyOnNewIssue} disabled={!isAdmin} />
                </div>
                <div className="flex justify-center">
                  <Switch checked={notifySlackNewIssue} onCheckedChange={setNotifySlackNewIssue} disabled={!isAdmin || !settings?.slackWebhookUrl} />
                </div>
              </div>

              {!settings?.slackWebhookUrl && (
                <p className="text-xs text-muted-foreground mt-4 flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 shrink-0" />
                  Slack columns are disabled until you configure a webhook URL above and save.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* ── Email Health — admin only ───────────────────────────────────── */}
        {isAdmin && (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Mail className="h-4 w-4 text-primary" />Email Health
                  </CardTitle>
                  <CardDescription>
                    Live SMTP diagnostics from the current Railway runtime. Secrets are never shown.
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={fetchEmailStatus} disabled={emailLoading} className="gap-1.5 shrink-0">
                  {emailLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  {emailLoading ? "Checking..." : "Check now"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {emailLoading && !emailStatus ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                  <Loader2 className="h-4 w-4 animate-spin" />Checking SMTP configuration...
                </div>
              ) : !emailStatus ? (
                <p className="text-sm text-muted-foreground">No email status loaded yet.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Badge className={cn("border-0 gap-1", emailStatus.configured ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400")}>
                      {emailStatus.configured ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                      {emailStatus.configured ? "Configured" : "Missing config"}
                    </Badge>
                    <Badge className={cn("border-0 gap-1", emailStatus.verified ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400")}>
                      {emailStatus.verified ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                      {emailStatus.verified ? "Provider verified" : "Not verified"}
                    </Badge>
                    <Badge variant="outline">{emailStatus.secure ? "SSL/TLS" : "STARTTLS"} on port {emailStatus.port}</Badge>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3 text-sm">
                    {[
                      ["SMTP host", `${emailStatus.host}:${emailStatus.port}`],
                      ["SMTP user", emailStatus.smtpUser ?? "Not configured"],
                      ["From", emailStatus.from],
                      ["Reply-to", emailStatus.replyTo ?? "Not configured"],
                      ["Public app URL", emailStatus.appUrl],
                      ["Timeout", `${emailStatus.timeoutMs}ms`],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg border bg-muted/30 px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
                        <p className="mt-0.5 truncate font-mono text-xs">{value}</p>
                      </div>
                    ))}
                  </div>

                  {emailStatus.missing.length > 0 && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                      <p className="font-medium">Missing Railway variables</p>
                      <p className="mt-1 text-xs">{emailStatus.missing.join(", ")}</p>
                    </div>
                  )}

                  {emailStatus.error && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                      <p className="font-medium">{emailStatus.code ?? "Provider error"}</p>
                      <p className="mt-1 text-xs">{emailStatus.error}</p>
                    </div>
                  )}

                  {emailStatus.probes && emailStatus.probes.length > 0 && (
                    <div className="rounded-lg border bg-muted/30 px-3 py-3 space-y-2">
                      <p className="text-sm font-medium">SMTP connection probes</p>
                      <div className="space-y-2">
                        {emailStatus.probes.map((probe) => (
                          <div key={`${probe.host}:${probe.port}:${probe.secure}`} className="rounded-md border bg-background/60 px-3 py-2 text-xs">
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <p className="font-semibold text-sm">{probe.label}</p>
                                <p className="font-mono text-muted-foreground">{probe.host}:{probe.port} · {probe.secure ? "SSL/TLS" : "STARTTLS"}</p>
                              </div>
                              <Badge className={cn("border-0 gap-1 shrink-0", probe.ok ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400")}>
                                {probe.ok ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                                {probe.ok ? "Connected" : "Failed"}
                              </Badge>
                            </div>
                            {!probe.ok && (
                              <div className="mt-2 text-muted-foreground">
                                <p>{probe.error ?? probe.code ?? "SMTP probe failed."}</p>
                                {probe.recommendation && <p className="mt-1 font-medium text-amber-700 dark:text-amber-300">{probe.recommendation}</p>}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="rounded-lg border bg-muted/30 px-3 py-3 space-y-3">
                    <div>
                      <p className="text-sm font-medium">Railway / Zoho recommended values</p>
                      <div className="mt-2 grid sm:grid-cols-2 gap-2 text-xs">
                        {[
                          ["ZOHO_SMTP_HOST", "smtppro.zoho.com"],
                          ["ZOHO_SMTP_PORT", "465"],
                          ["ZOHO_SMTP_USER", "info@actimise.co.uk"],
                          ["ZOHO_SMTP_PASS", "Zoho app-specific password"],
                          ["Fallback port", "587 with ZOHO_SMTP_SECURE=false"],
                          ["SMTP_TIMEOUT_MS", "20000 if Railway/Zoho is slow"],
                        ].map(([label, value]) => (
                          <div key={label} className="rounded border bg-background/60 px-2 py-1.5">
                            <span className="font-mono text-muted-foreground">{label}</span>
                            <span className="block font-medium">{value}</span>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground mt-2">
                        Neon stores app data only. These SMTP variables must be set on the Railway API service, then redeployed.
                      </p>
                      {(emailStatus.recommendation || emailStatus.probes?.some(p => p.recommendation)) && (
                        <p className="text-xs font-medium text-amber-700 dark:text-amber-300 mt-2">
                          {emailStatus.recommendation ?? emailStatus.probes?.find(p => p.recommendation)?.recommendation}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        value={emailTestTo}
                        onChange={e => setEmailTestTo(e.target.value)}
                        placeholder="Send test to..."
                        className="sm:flex-1"
                        type="email"
                      />
                      <Button type="button" onClick={handleTestEmail} disabled={emailTesting || !emailTestTo.trim()} className="gap-2 sm:w-auto">
                        {emailTesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        {emailTesting ? "Sending..." : "Send test email"}
                      </Button>
                    </div>
                    {Object.keys(emailStatus.resolvedFrom).length > 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        Resolved from: {Object.entries(emailStatus.resolvedFrom).map(([key, value]) => `${key}=${value}`).join(", ")}
                      </p>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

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

        {/* ── Email Sequence Admin UI — admin only ────────────────────────── */}
        {isAdmin && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="h-4 w-4 text-primary" />Client Email Sequences
              </CardTitle>
              <CardDescription>Automated emails sent to clients at each stage of their programme journey.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-0">
              {[
                {
                  stage: "Invitation accepted",
                  phase: "Phase 1 — Discovery",
                  email: "Programme welcome email",
                  subject: '"Your Actimise programme has started"',
                  detail: "Sent immediately when a client accepts their invitation and creates an account. Contains week-1 expectations, 4 preparation items, and portal link.",
                  trigger: "Automatic",
                  condition: "On account creation via invite link",
                  active: true,
                },
                {
                  stage: "3 days into Discovery",
                  phase: "Phase 1 — Discovery",
                  email: "Discovery reminder",
                  subject: '"Your Discovery interview is waiting — 15 minutes is all it takes"',
                  detail: "Sent to client_owner users if no discovery session has been started 3+ days after engagement creation. Respects 14-day nudge lockout to avoid repeat sends.",
                  trigger: "Daily scheduler",
                  condition: "Phase 1, no discovery session, engagement ≥3 days old, not already sent",
                  active: nudgesEnabled,
                },
                {
                  stage: "14+ days since last login",
                  phase: "Any active phase",
                  email: "Stale login nudge",
                  subject: '"We have updates on your programme"',
                  detail: "Sent when a client user hasn't logged in for 14+ days. Controlled by the login nudge toggle.",
                  trigger: "Daily scheduler",
                  condition: `User.updatedAt < 14 days ago, nudge not sent in last 14 days`,
                  active: nudgesEnabled && nudgeLoginEnabled,
                },
                {
                  stage: "7+ days since analysis ready",
                  phase: "Phase 2 — Diagnose",
                  email: "Analysis ready nudge",
                  subject: '"Your process diagnosis is ready"',
                  detail: "Sent when an analysis result has existed for 7+ days and the client hasn't viewed it. Controlled by the analysis nudge toggle.",
                  trigger: "Daily scheduler",
                  condition: "Analysis exists, updatedAt < 7 days ago, nudge not sent in last 14 days",
                  active: nudgesEnabled && nudgeAnalysisEnabled,
                },
                {
                  stage: "21+ days without phase advance",
                  phase: "Any active phase",
                  email: "Phase stall nudge",
                  subject: '"Your programme needs your attention"',
                  detail: "Sent when the engagement phase hasn't advanced for 21+ days. Controlled by the phase stall toggle.",
                  trigger: "Daily scheduler",
                  condition: "Engagement.updatedAt < 21 days ago, nudge not sent in last 14 days",
                  active: nudgesEnabled && nudgePhaseStallEnabled,
                },
                {
                  stage: "Programme marked complete",
                  phase: "Phase 8 — Measure",
                  email: "Programme complete notification",
                  subject: '"Your Actimise programme is complete"',
                  detail: "Sent to all engagement access users when a consultant marks the engagement as complete.",
                  trigger: "Manual action",
                  condition: "POST /engagements/:id/complete called by consultant",
                  active: true,
                },
              ].map((row, i) => (
                <div key={i} className={cn("py-4", i > 0 && "border-t")}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="outline" className="text-[10px] shrink-0">{row.phase}</Badge>
                        <p className="text-sm font-semibold text-foreground">{row.email}</p>
                        <span className={cn("inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full font-medium", row.active ? "bg-green-100 text-green-700 dark:text-green-400" : "bg-muted text-muted-foreground")}>
                          {row.active ? <CheckCircle2 className="h-2.5 w-2.5" /> : <AlertTriangle className="h-2.5 w-2.5" />}
                          {row.active ? "Active" : "Disabled"}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 font-mono">{row.subject}</p>
                      <p className="text-xs text-muted-foreground mt-1">{row.detail}</p>
                      <div className="flex gap-3 mt-2 flex-wrap">
                        <span className="text-[10px] text-muted-foreground">
                          <span className="font-medium">Trigger:</span> {row.trigger}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          <span className="font-medium">Condition:</span> {row.condition}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              <div className="pt-4 border-t">
                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 shrink-0" />
                  SMTP credentials (ZOHO_SMTP_USER, ZOHO_SMTP_PASS) must be set in environment secrets for email delivery to work. Nudge emails respect the master toggle and individual toggles above.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── AI Quality card — admin only ────────────────────────────────── */}
        {isAdmin && (
          <EvalQualityCard token={token} apiFetch={apiFetch} />
        )}

        {/* ── Security ────────────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-primary" />Security
                </CardTitle>
                <CardDescription className="mt-1">
                  Live security checks run against your current environment configuration.
                  {securityCheckedAt && !securityLoading && (
                    <span className="ml-1 text-muted-foreground/70">
                      Last checked {new Date(securityCheckedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.
                    </span>
                  )}
                </CardDescription>
              </div>
              {isAdmin && (
                <Button variant="outline" size="sm" onClick={fetchSecurityStatus} disabled={securityLoading} className="gap-1.5 shrink-0 ml-4 mt-0.5">
                  {securityLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  {securityLoading ? "Checking…" : "Check now"}
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {securityLoading && securityChecks.length === 0 ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                <Loader2 className="h-4 w-4 animate-spin" />Running security checks…
              </div>
            ) : securityChecks.length === 0 ? (
              <p className="text-sm text-muted-foreground">No checks loaded yet.</p>
            ) : (
              securityChecks.map(item => (
                <div key={item.label} className="p-3 border rounded-lg space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">{item.label}</p>
                      <p className="text-xs text-muted-foreground">{item.detail}</p>
                    </div>
                    {item.status === "active" ? (
                      <Badge className="text-xs border-0 gap-1 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 shrink-0 ml-3">
                        <CheckCircle2 className="h-3 w-3" />Active
                      </Badge>
                    ) : item.status === "warning" ? (
                      <Badge className="text-xs border-0 gap-1 bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 shrink-0 ml-3">
                        <AlertTriangle className="h-3 w-3" />Warning
                      </Badge>
                    ) : (
                      <Badge className="text-xs border-0 gap-1 bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 shrink-0 ml-3">
                        <AlertTriangle className="h-3 w-3" />Error
                      </Badge>
                    )}
                  </div>
                  {item.note && (
                    <p className={cn(
                      "text-xs flex items-start gap-1.5 rounded px-2 py-1.5",
                      item.status === "active" ? "text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/20" :
                      item.status === "warning" ? "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20" :
                      "text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/20"
                    )}>
                      <Info className="h-3 w-3 mt-0.5 shrink-0" />
                      {item.note}
                    </p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Benchmark Database — admin only */}
        {isAdmin && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Database className="h-4 w-4 text-primary" />
                Benchmark Database
              </CardTitle>
              <CardDescription>
                Aggregated anonymised data from completed engagements used to calibrate diagnostic analysis.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {benchmarkLoading ? (
                <p className="text-sm text-muted-foreground">Loading...</p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    {benchmarks.length} record{benchmarks.length !== 1 ? "s" : ""} across{" "}
                    {new Set(benchmarks.map(b => b.sector)).size} sector{new Set(benchmarks.map(b => b.sector)).size !== 1 ? "s" : ""}.
                    {benchmarks.length > 0 && (() => {
                      const latest = benchmarks.reduce((a, b) => (new Date(a.lastUpdated) > new Date(b.lastUpdated) ? a : b), benchmarks[0]);
                      return ` Last updated ${new Date(latest.lastUpdated).toLocaleDateString("en-GB")}.`;
                    })()}
                  </p>
                  {benchmarks.length > 0 && (
                    <div className="border rounded-lg overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/50">
                          <tr>
                            <th className="text-left px-3 py-2 font-medium">Sector</th>
                            <th className="text-left px-3 py-2 font-medium">Process type</th>
                            <th className="text-right px-3 py-2 font-medium">Sample</th>
                            <th className="text-right px-3 py-2 font-medium">Avg score</th>
                            <th className="text-right px-3 py-2 font-medium">Updated</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...benchmarks]
                            .sort((a, b) => new Date(b.lastUpdated).getTime() - new Date(a.lastUpdated).getTime())
                            .slice(0, 10)
                            .map((b, i) => (
                              <tr key={i} className="border-t">
                                <td className="px-3 py-2 text-foreground">{b.sector}</td>
                                <td className="px-3 py-2 text-muted-foreground truncate max-w-32">{b.processType}</td>
                                <td className="px-3 py-2 text-right">{b.sampleSize}</td>
                                <td className="px-3 py-2 text-right">{b.avgInefficiencyScore ?? "—"}</td>
                                <td className="px-3 py-2 text-right text-muted-foreground">{new Date(b.lastUpdated).toLocaleDateString("en-GB")}</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div className="flex items-center gap-3">
                    <Button variant="outline" size="sm" className="gap-2" onClick={handleRebuildBenchmarks} disabled={benchmarkRebuilding}>
                      {benchmarkRebuilding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      Rebuild from completed engagements
                    </Button>
                    <p className="text-xs text-muted-foreground">Rebuilt automatically when an engagement is marked complete.</p>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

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
