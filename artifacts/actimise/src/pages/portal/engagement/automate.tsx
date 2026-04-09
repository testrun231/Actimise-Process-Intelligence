import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Zap, AlertTriangle, Info, ChevronDown, ChevronRight, Check,
  Sparkles, Loader2, Copy, ExternalLink, CheckCircle2, Shield,
  Clock, Layers, Settings, ListChecks, BookOpen, FlaskConical,
  ArrowRight, Star, CircleDot, X,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

// ── Platform definitions ────────────────────────────────────────────────────

const PLATFORMS = [
  {
    id: "make",
    name: "Make",
    fullName: "Make (formerly Integromat)",
    logo: "🔷",
    tagline: "Visual automation for complex workflows",
    docsUrl: "https://www.make.com/en/help/",
    signupUrl: "https://www.make.com/en/register",
    colour: "border-violet-300 dark:border-violet-700",
    accentBg: "bg-violet-50 dark:bg-violet-950/20",
    accentText: "text-violet-700 dark:text-violet-300",
  },
  {
    id: "zapier",
    name: "Zapier",
    fullName: "Zapier",
    logo: "⚡",
    tagline: "Simple automation for everyday apps",
    docsUrl: "https://help.zapier.com/",
    signupUrl: "https://zapier.com/sign-up",
    colour: "border-orange-300 dark:border-orange-700",
    accentBg: "bg-orange-50 dark:bg-orange-950/20",
    accentText: "text-orange-700 dark:text-orange-300",
  },
  {
    id: "n8n",
    name: "n8n",
    fullName: "n8n",
    logo: "🔴",
    tagline: "Open-source automation with full control",
    docsUrl: "https://docs.n8n.io/",
    signupUrl: "https://n8n.io/",
    colour: "border-red-300 dark:border-red-700",
    accentBg: "bg-red-50 dark:bg-red-950/20",
    accentText: "text-red-700 dark:text-red-300",
  },
  {
    id: "powerautomate",
    name: "Power Automate",
    fullName: "Microsoft Power Automate",
    logo: "🪟",
    tagline: "Best for Microsoft 365 environments",
    docsUrl: "https://learn.microsoft.com/en-us/power-automate/",
    signupUrl: "https://make.powerautomate.com/",
    colour: "border-blue-300 dark:border-blue-700",
    accentBg: "bg-blue-50 dark:bg-blue-950/20",
    accentText: "text-blue-700 dark:text-blue-300",
  },
  {
    id: "workato",
    name: "Workato",
    fullName: "Workato",
    logo: "🔶",
    tagline: "Enterprise-grade integration platform",
    docsUrl: "https://docs.workato.com/",
    signupUrl: "https://www.workato.com/",
    colour: "border-amber-300 dark:border-amber-700",
    accentBg: "bg-amber-50 dark:bg-amber-950/20",
    accentText: "text-amber-700 dark:text-amber-300",
  },
];

const FIT_COLOURS: Record<string, string> = {
  excellent: "text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30",
  good: "text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30",
  fair: "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30",
  poor: "text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30",
};

const DIFFICULTY_COLOURS: Record<string, string> = {
  beginner: "text-green-700 dark:text-green-400",
  intermediate: "text-amber-700 dark:text-amber-400",
  advanced: "text-red-700 dark:text-red-400",
};

const COMPLEXITY_LABEL: Record<string, string> = {
  simple: "Simple",
  moderate: "Moderate",
  complex: "Complex",
};

const COMPLEXITY_COLOUR: Record<string, string> = {
  simple: "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400 border-green-200 dark:border-green-500/30",
  moderate: "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30",
  complex: "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/30",
};

// ── Beta disclaimer ─────────────────────────────────────────────────────────

const DISCLAIMER_DISMISSED_KEY = "actimise_automate_disclaimer_dismissed";

function BetaDisclaimer({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="rounded-xl border-2 border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/20 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <div>
            <span className="font-bold text-amber-800 dark:text-amber-200 text-sm">Beta Feature</span>
            <span className="ml-2 text-xs px-1.5 py-0.5 rounded-full bg-amber-200 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-semibold">BETA</span>
          </div>
        </div>
        <button onClick={onDismiss} className="text-amber-500 hover:text-amber-800 dark:hover:text-amber-200 transition-colors shrink-0">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="text-sm text-amber-800 dark:text-amber-300 space-y-2 leading-relaxed">
        <p>
          <strong>This is a beta feature — use it as a starting point, not a final solution.</strong> The blueprints generated here are AI-assisted guides to help you get started on your automation platform. They are not tested configurations and will require review and adjustment by someone familiar with your systems.
        </p>
        <p>
          <strong>Actimise accepts no responsibility or liability</strong> for any errors, data loss, system disruption, or unintended consequences arising from implementing automations based on this output. By using this feature you acknowledge you are responsible for testing thoroughly in a safe environment before going live.
        </p>
        <div className="flex items-start gap-2 pt-1">
          <Shield className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs">
            <strong>Best practice reminder:</strong> Always test automations in a sandbox or staging environment. Ensure you have a rollback plan before making live changes. Back up any data that could be affected. Never automate critical processes without thorough human review and sign-off.
          </p>
        </div>
      </div>
      <Button
        size="sm"
        variant="outline"
        onClick={onDismiss}
        className="border-amber-400 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-800/20 w-full"
      >
        I understand — continue
      </Button>
    </div>
  );
}

// ── Main component ──────────────────────────────────────────────────────────

export default function PortalAutomatePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [context, setContext] = useState<any>(null);
  const [loadingContext, setLoadingContext] = useState(true);
  const [showDisclaimer, setShowDisclaimer] = useState(true);

  const [recommendations, setRecommendations] = useState<any>(null);
  const [loadingRecs, setLoadingRecs] = useState(false);

  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null);
  const [blueprint, setBlueprint] = useState<any>(null);
  const [loadingBlueprint, setLoadingBlueprint] = useState(false);

  const [expandedModule, setExpandedModule] = useState<number | null>(null);
  const [expandedSetupStep, setExpandedSetupStep] = useState<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const dismissed = sessionStorage.getItem(DISCLAIMER_DISMISSED_KEY);
    if (dismissed === "true") setShowDisclaimer(false);
  }, []);

  useEffect(() => {
    apiFetch<any>(`/automate/${engId}`, token)
      .then(setContext)
      .catch(() => {})
      .finally(() => setLoadingContext(false));
  }, [engId, token]);

  const handleDismissDisclaimer = () => {
    sessionStorage.setItem(DISCLAIMER_DISMISSED_KEY, "true");
    setShowDisclaimer(false);
  };

  const handleGetRecommendations = async () => {
    setLoadingRecs(true);
    try {
      const result = await apiFetch<any>(`/automate/${engId}/recommend-platform`, token, { method: "POST" });
      setRecommendations(result);
    } catch (err: any) {
      toast({ title: "Could not get recommendations", description: err.message, variant: "destructive" });
    } finally {
      setLoadingRecs(false);
    }
  };

  const handleGenerateBlueprint = async () => {
    if (!selectedPlatform) return;
    const platform = PLATFORMS.find(p => p.id === selectedPlatform);
    setLoadingBlueprint(true);
    setBlueprint(null);
    try {
      const result = await apiFetch<any>(`/automate/${engId}/generate`, token, {
        method: "POST",
        body: JSON.stringify({ platform: selectedPlatform, platformName: platform?.fullName }),
      });
      setBlueprint(result);
      setExpandedModule(null);
      setExpandedSetupStep(null);
    } catch (err: any) {
      toast({ title: "Could not generate blueprint", description: err.message, variant: "destructive" });
    } finally {
      setLoadingBlueprint(false);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    });
  };

  const activePlatformDef = PLATFORMS.find(p => p.id === selectedPlatform);
  const activePlatformRec = recommendations?.platforms?.find((p: any) => p.id === selectedPlatform);

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="automate">
      <div className="space-y-5 max-w-4xl">

        {/* Header */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl font-bold">Automation Builder</h1>
            <Badge variant="outline" className="border-amber-400 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 gap-1">
              <FlaskConical className="h-3 w-3" /> Beta
            </Badge>
          </div>
          <p className="text-muted-foreground">
            Generate a ready-to-use automation blueprint based on your TO-BE process design. We recommend a platform, then create a step-by-step build guide tailored to your systems.
          </p>
        </div>

        {/* Beta disclaimer */}
        {showDisclaimer && <BetaDisclaimer onDismiss={handleDismissDisclaimer} />}

        {/* Context summary */}
        {loadingContext ? (
          <Skeleton className="h-16 w-full" />
        ) : context && (
          <div className="flex flex-wrap gap-3">
            {context.systems?.length > 0 && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-card text-sm">
                <Layers className="h-4 w-4 text-primary shrink-0" />
                <span className="text-muted-foreground text-xs">Systems detected:</span>
                <span className="font-medium">{context.systems.slice(0, 4).join(", ")}{context.systems.length > 4 ? ` +${context.systems.length - 4}` : ""}</span>
              </div>
            )}
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-card text-sm">
              <ListChecks className="h-4 w-4 text-primary shrink-0" />
              <span className="text-muted-foreground text-xs">Process steps:</span>
              <span className="font-medium">
                {context.hasTobeSteps ? `${context.tobeSteps?.length} TO-BE steps` : `${context.asisSteps?.length} AS-IS steps`}
              </span>
            </div>
            {!context.hasTobeSteps && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                <span className="text-xs text-amber-800 dark:text-amber-300">No TO-BE design yet — using AS-IS steps. Complete Phase 4 (Design) first for best results.</span>
              </div>
            )}
          </div>
        )}

        {/* ── Step 1: Platform recommendation ─────────────────────────── */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0">1</span>
                  Choose your automation platform
                </CardTitle>
                <CardDescription className="mt-1">
                  Tell us about your setup and we'll recommend the best platform for your situation, or pick one you already use.
                </CardDescription>
              </div>
              {!recommendations && (
                <Button onClick={handleGetRecommendations} disabled={loadingRecs} className="shrink-0 gap-2">
                  {loadingRecs ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {loadingRecs ? "Analysing..." : "Get recommendation"}
                </Button>
              )}
              {recommendations && (
                <Button variant="outline" size="sm" onClick={handleGetRecommendations} disabled={loadingRecs} className="shrink-0 gap-2 text-xs">
                  {loadingRecs ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Refresh
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">

            {/* AI top pick banner */}
            {recommendations?.topPick && (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-primary/5 border border-primary/20">
                <Star className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Recommended: {PLATFORMS.find(p => p.id === recommendations.topPick)?.name ?? recommendations.topPick}
                  </p>
                  <p className="text-sm text-muted-foreground mt-0.5">{recommendations.reasoning}</p>
                </div>
              </div>
            )}

            {/* Platform cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PLATFORMS.map(platform => {
                const rec = recommendations?.platforms?.find((p: any) => p.id === platform.id);
                const isSelected = selectedPlatform === platform.id;
                const isTopPick = recommendations?.topPick === platform.id;

                return (
                  <button
                    key={platform.id}
                    onClick={() => { setSelectedPlatform(platform.id); setBlueprint(null); }}
                    className={cn(
                      "w-full text-left rounded-xl border-2 p-4 transition-all space-y-2",
                      isSelected
                        ? "border-primary bg-primary/5 shadow-sm"
                        : `${platform.colour} ${platform.accentBg} hover:shadow-sm`
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">{platform.logo}</span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="font-semibold text-sm">{platform.name}</p>
                            {isTopPick && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground font-semibold">TOP PICK</span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">{rec?.tagline ?? platform.tagline}</p>
                        </div>
                      </div>
                      {isSelected && (
                        <div className="h-5 w-5 rounded-full bg-primary flex items-center justify-center shrink-0">
                          <Check className="h-3 w-3 text-primary-foreground" />
                        </div>
                      )}
                    </div>

                    {rec && (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium capitalize", FIT_COLOURS[rec.fit])}>
                            {rec.fit} fit
                          </span>
                          <span className={cn("text-xs font-medium capitalize", DIFFICULTY_COLOURS[rec.difficulty])}>
                            {rec.difficulty}
                          </span>
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Clock className="h-3 w-3" />{rec.estimatedSetupTime}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground leading-snug">{rec.fitReason}</p>
                        {rec.keyStrengths && (
                          <div className="flex flex-wrap gap-1">
                            {rec.keyStrengths.slice(0, 2).map((s: string, i: number) => (
                              <span key={i} className="text-xs px-1.5 py-0.5 rounded bg-background/60 border text-muted-foreground">{s}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {!rec && (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <ExternalLink className="h-3 w-3" />
                        <span>{platform.tagline}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedPlatform && (
              <div className="flex items-center gap-3 pt-1">
                <div className="flex-1 h-px bg-border" />
                <p className="text-xs text-muted-foreground shrink-0">
                  {activePlatformDef?.name} selected
                </p>
                <div className="flex-1 h-px bg-border" />
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Step 2: Generate blueprint ─────────────────────────────── */}
        {selectedPlatform && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0">2</span>
                    Generate automation blueprint
                  </CardTitle>
                  <CardDescription className="mt-1">
                    AI will create a detailed {activePlatformDef?.name} blueprint based on your process design and systems.
                  </CardDescription>
                </div>
                <Button
                  onClick={handleGenerateBlueprint}
                  disabled={loadingBlueprint}
                  className="shrink-0 gap-2"
                >
                  {loadingBlueprint
                    ? <><Loader2 className="h-4 w-4 animate-spin" /> Generating...</>
                    : <><Zap className="h-4 w-4" /> {blueprint ? "Regenerate" : "Generate blueprint"}</>
                  }
                </Button>
              </div>
            </CardHeader>

            {loadingBlueprint && (
              <CardContent className="space-y-3">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </CardContent>
            )}

            {blueprint && !loadingBlueprint && (
              <CardContent className="space-y-4">
                {/* Blueprint header */}
                <div className={cn("rounded-xl border p-4 space-y-2", activePlatformDef?.accentBg, activePlatformDef?.colour)}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-base">{blueprint.workflowName}</p>
                      <p className="text-sm text-muted-foreground mt-0.5 leading-relaxed">{blueprint.description}</p>
                    </div>
                    <button
                      onClick={() => copyText(blueprint.workflowName, "name")}
                      className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {copied === "name" ? <CheckCircle2 className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {blueprint.complexity && (
                      <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium", COMPLEXITY_COLOUR[blueprint.complexity])}>
                        {COMPLEXITY_LABEL[blueprint.complexity] ?? blueprint.complexity} complexity
                      </span>
                    )}
                    {blueprint.estimatedSetupTime && (
                      <span className="text-xs px-2 py-0.5 rounded-full border bg-muted/30 text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" />{blueprint.estimatedSetupTime} to set up
                      </span>
                    )}
                    {blueprint.estimatedModules && (
                      <span className="text-xs px-2 py-0.5 rounded-full border bg-muted/30 text-muted-foreground flex items-center gap-1">
                        <Layers className="h-3 w-3" />{blueprint.estimatedModules} modules
                      </span>
                    )}
                  </div>
                </div>

                {/* Tabs */}
                <Tabs defaultValue="guide">
                  <TabsList className="grid w-full grid-cols-4">
                    <TabsTrigger value="guide" className="text-xs gap-1">
                      <BookOpen className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Setup guide</span>
                      <span className="sm:hidden">Guide</span>
                    </TabsTrigger>
                    <TabsTrigger value="modules" className="text-xs gap-1">
                      <Layers className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Modules</span>
                      <span className="sm:hidden">Modules</span>
                    </TabsTrigger>
                    <TabsTrigger value="checklist" className="text-xs gap-1">
                      <ListChecks className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Checklist</span>
                      <span className="sm:hidden">Check</span>
                    </TabsTrigger>
                    <TabsTrigger value="info" className="text-xs gap-1">
                      <Info className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Pitfalls</span>
                      <span className="sm:hidden">Info</span>
                    </TabsTrigger>
                  </TabsList>

                  {/* ── Setup guide ── */}
                  <TabsContent value="guide" className="mt-4 space-y-3">
                    {/* Trigger */}
                    {blueprint.trigger && (
                      <div className="rounded-lg border bg-card p-4 space-y-1.5">
                        <div className="flex items-center gap-2 mb-2">
                          <Zap className="h-4 w-4 text-primary" />
                          <p className="font-semibold text-sm">Trigger — what starts the automation</p>
                        </div>
                        <p className="text-sm text-foreground">{blueprint.trigger.description}</p>
                        {blueprint.trigger.platformSpecific && (
                          <div className={cn("text-xs p-2 rounded-md mt-2", activePlatformDef?.accentBg, "border")}>
                            <span className={cn("font-semibold", activePlatformDef?.accentText)}>{activePlatformDef?.name}: </span>
                            <span className="text-muted-foreground">{blueprint.trigger.platformSpecific}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Prerequisites */}
                    {blueprint.prerequisiteAccess?.length > 0 && (
                      <div className="rounded-lg border bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 p-3 space-y-2">
                        <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5" /> Before you start — access you'll need
                        </p>
                        <ul className="space-y-1">
                          {blueprint.prerequisiteAccess.map((req: string, i: number) => (
                            <li key={i} className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                              <CircleDot className="h-3 w-3 shrink-0 mt-0.5" />{req}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Step-by-step guide */}
                    {blueprint.setupGuide?.map((step: any, i: number) => {
                      const isOpen = expandedSetupStep === i;
                      return (
                        <div key={i} className="rounded-lg border bg-card overflow-hidden">
                          <button
                            onClick={() => setExpandedSetupStep(isOpen ? null : i)}
                            className="w-full flex items-start gap-3 p-4 text-left hover:bg-muted/30 transition-colors"
                          >
                            <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                              {step.step ?? i + 1}
                            </span>
                            <p className="font-medium text-sm flex-1">{step.title}</p>
                            <ChevronRight className={cn("h-4 w-4 text-muted-foreground shrink-0 mt-0.5 transition-transform", isOpen && "rotate-90")} />
                          </button>
                          {isOpen && (
                            <div className="px-4 pb-4 border-t pt-3 space-y-2">
                              <p className="text-sm text-foreground leading-relaxed">{step.instruction}</p>
                              {step.tip && (
                                <div className="flex items-start gap-2 p-2.5 rounded-md bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20">
                                  <Info className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                  <p className="text-xs text-blue-800 dark:text-blue-300">{step.tip}</p>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Platform links */}
                    {activePlatformDef && (
                      <div className={cn("rounded-lg border p-3 flex flex-col sm:flex-row gap-2", activePlatformDef.accentBg, activePlatformDef.colour)}>
                        <a
                          href={activePlatformDef.signupUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn("flex-1 flex items-center justify-center gap-2 text-sm font-medium py-2 px-3 rounded-lg bg-background border hover:shadow-sm transition-all", activePlatformDef.accentText)}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open {activePlatformDef.name}
                        </a>
                        <a
                          href={activePlatformDef.docsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 flex items-center justify-center gap-2 text-sm font-medium py-2 px-3 rounded-lg bg-background border text-muted-foreground hover:text-foreground hover:shadow-sm transition-all"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          {activePlatformDef.name} docs
                        </a>
                      </div>
                    )}
                  </TabsContent>

                  {/* ── Modules tab ── */}
                  <TabsContent value="modules" className="mt-4 space-y-3">
                    <p className="text-sm text-muted-foreground">
                      These are the automation modules (steps) that make up your workflow in {activePlatformDef?.name}. Each module connects to a system or performs an action.
                    </p>
                    {blueprint.modules?.map((mod: any, i: number) => {
                      const isOpen = expandedModule === i;
                      return (
                        <div key={i} className="rounded-lg border bg-card overflow-hidden">
                          <button
                            onClick={() => setExpandedModule(isOpen ? null : i)}
                            className="w-full flex items-center gap-3 p-3.5 text-left hover:bg-muted/30 transition-colors"
                          >
                            <span className="h-6 w-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                              {mod.step ?? i + 1}
                            </span>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-sm">{mod.name}</p>
                              <p className="text-xs text-muted-foreground">{mod.app} · {mod.action}</p>
                            </div>
                            <ChevronDown className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform", isOpen && "rotate-180")} />
                          </button>
                          {isOpen && (
                            <div className="px-4 pb-4 border-t pt-3 space-y-2">
                              <p className="text-sm text-foreground leading-relaxed">{mod.description}</p>
                              {mod.platformSpecific && (
                                <div className={cn("text-xs p-2.5 rounded-md border", activePlatformDef?.accentBg)}>
                                  <span className={cn("font-semibold", activePlatformDef?.accentText)}>{activePlatformDef?.name} note: </span>
                                  <span className="text-muted-foreground">{mod.platformSpecific}</span>
                                </div>
                              )}
                              {mod.dataMapping && (
                                <div className="text-xs p-2.5 rounded-md border bg-muted/20">
                                  <span className="font-semibold text-muted-foreground">Data: </span>
                                  <span className="text-foreground">{mod.dataMapping}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </TabsContent>

                  {/* ── Testing checklist ── */}
                  <TabsContent value="checklist" className="mt-4">
                    <div className="space-y-3">
                      <div className="rounded-lg border bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 p-3">
                        <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 mb-1">
                          <Shield className="h-3.5 w-3.5" /> Before going live — test thoroughly
                        </p>
                        <p className="text-xs text-amber-700 dark:text-amber-400">
                          Run each test in a sandbox or with dummy data first. Never test automations on live production data until you're confident they work correctly.
                        </p>
                      </div>
                      {blueprint.testingChecklist?.map((item: string, i: number) => (
                        <div key={i} className="flex items-start gap-3 p-3 rounded-lg border bg-card">
                          <div className="h-5 w-5 rounded border-2 border-primary/30 shrink-0 mt-0.5" />
                          <p className="text-sm text-foreground leading-relaxed">{item}</p>
                        </div>
                      ))}
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full gap-2"
                        onClick={() => copyText(
                          blueprint.testingChecklist?.map((c: string, i: number) => `${i + 1}. ${c}`).join("\n") ?? "",
                          "checklist"
                        )}
                      >
                        {copied === "checklist" ? <CheckCircle2 className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                        Copy checklist
                      </Button>
                    </div>
                  </TabsContent>

                  {/* ── Pitfalls ── */}
                  <TabsContent value="info" className="mt-4 space-y-3">
                    <p className="text-sm font-semibold">Common pitfalls to avoid</p>
                    {blueprint.commonPitfalls?.map((pitfall: string, i: number) => (
                      <div key={i} className="flex items-start gap-3 p-3 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10">
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <p className="text-sm text-amber-800 dark:text-amber-300 leading-relaxed">{pitfall}</p>
                      </div>
                    ))}
                    <div className="rounded-lg border p-4 bg-muted/20 space-y-2">
                      <p className="text-sm font-semibold flex items-center gap-2">
                        <Settings className="h-4 w-4 text-primary" /> Need expert help?
                      </p>
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        If this automation involves your core business systems (ERP, CRM, finance), we strongly recommend involving a {activePlatformDef?.name}-certified developer or your IT team before going live. This blueprint is a starting point — not a finished, tested configuration.
                      </p>
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            )}
          </Card>
        )}

        {/* ── What's next prompt ─────────────────────────────────────── */}
        {blueprint && (
          <div className="rounded-xl border-2 border-green-200 dark:border-green-700 bg-green-50 dark:bg-green-950/20 p-4 space-y-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />
              <p className="font-semibold text-sm text-green-800 dark:text-green-300">Blueprint ready — next steps</p>
            </div>
            <ol className="space-y-1.5">
              {[
                `Sign up for or log in to ${activePlatformDef?.name}`,
                "Create a new scenario / workflow / Zap",
                "Follow the Setup Guide tab step-by-step",
                "Test with dummy data using the Checklist tab",
                "Get sign-off from your IT team or a relevant developer before going live",
              ].map((step, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-green-800 dark:text-green-300">
                  <span className="h-5 w-5 rounded-full bg-green-200 dark:bg-green-700 text-green-800 dark:text-green-200 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  {step}
                  {i === 0 && activePlatformDef && (
                    <a
                      href={activePlatformDef.signupUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-1 text-green-700 dark:text-green-400 hover:underline inline-flex items-center gap-0.5"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </a>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Disclaimer footer */}
        <div className="flex items-start gap-2 p-3 rounded-lg bg-muted/30 border text-xs text-muted-foreground">
          <Shield className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <p>
            <strong>Beta disclaimer:</strong> Blueprints generated here are AI-assisted guides only. Actimise accepts no liability for outcomes resulting from their implementation. Always test in a sandbox environment, back up your data, and involve qualified technical staff before going live. Follow your organisation's change management processes.
          </p>
        </div>

      </div>
    </PortalEngagementLayout>
  );
}
