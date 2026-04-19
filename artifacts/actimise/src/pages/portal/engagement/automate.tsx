import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Zap, AlertTriangle, Info, ChevronDown, ChevronRight, Check,
  Sparkles, Loader2, Copy, ExternalLink, CheckCircle2, Shield,
  Clock, Layers, Settings, ListChecks, BookOpen, FileText,
  ArrowRight, Star, CircleDot, ShieldCheck, MessageSquare,
  Download, Share2, Link2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AUTOMATION_DISCLAIMER_TEXT, AUTOMATION_DISCLAIMER_VERSION } from "@/components/DisclaimerModal";

interface Props { params: { engId: string } }

// ── Helpers ─────────────────────────────────────────────────────────────────

function BoldText({ text }: { text: string }) {
  const parts = text.split(/\*\*([^*]+)\*\*/g);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? <strong key={i} className="font-semibold text-foreground">{part}</strong> : <span key={i}>{part}</span>
      )}
    </>
  );
}

async function downloadPdf(blueprint: any, platformName: string, engagementTitle?: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "p", unit: "mm", format: "a4" });

  const PW = 210, PH = 297;
  const ML = 15, MR = 15, MT = 15;
  const CW = PW - ML - MR; // 180mm content width
  const NAVY: [number, number, number] = [39, 79, 143];
  const YELLOW: [number, number, number] = [255, 212, 39];
  const DARK: [number, number, number] = [30, 30, 40];
  const MID: [number, number, number] = [80, 90, 110];
  const LIGHT_BG: [number, number, number] = [245, 247, 252];
  const TIP_BG: [number, number, number] = [255, 248, 220];

  let y = MT;
  let page = 1;

  function checkPage(needed = 10) {
    if (y + needed > PH - 15) { doc.addPage(); y = MT; page++; }
  }

  function strip(text: string) {
    return (text ?? "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/`([^`\n]+)`/g, "$1")
      .replace(/→/g, "->")
      .replace(/←/g, "<-")
      .replace(/↔/g, "<->")
      .replace(/[""]/g, '"')
      .replace(/['']/g, "'")
      .replace(/…/g, "...")
      .replace(/–/g, "-")
      .replace(/—/g, "--")
      .replace(/•/g, "-")
      .replace(/✓/g, "Yes")
      .replace(/✗/g, "No")
      .replace(/≥/g, ">=")
      .replace(/≤/g, "<=")
      .replace(/\u00a0/g, " ");
  }

  function sectionHeader(title: string, icon = "") {
    checkPage(14);
    doc.setFillColor(...NAVY);
    doc.rect(ML, y, CW, 9, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text((icon ? icon + "  " : "") + title.toUpperCase(), ML + 4, y + 6);
    doc.setTextColor(...DARK);
    y += 13;
  }

  function bodyText(text: string, indent = 0, size = 9, color: [number,number,number] = DARK) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const wrapped = doc.splitTextToSize(strip(text), CW - indent);
    wrapped.forEach((line: string) => {
      checkPage(5);
      doc.text(line, ML + indent, y);
      y += 5;
    });
  }

  function bulletItem(text: string, bullet = "\u2022", indent = 4, size = 9) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    doc.setTextColor(...DARK);
    const wrapped = doc.splitTextToSize(strip(text), CW - indent - 5);
    checkPage(5);
    doc.text(bullet, ML + indent, y);
    wrapped.forEach((line: string, li: number) => {
      checkPage(5);
      doc.text(line, ML + indent + 5, y);
      y += 5;
    });
  }

  function labelValue(label: string, value: string) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(label + ":", ML + 4, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...DARK);
    const wrapped = doc.splitTextToSize(strip(value), CW - 40);
    doc.text(wrapped[0] ?? "", ML + 38, y);
    y += 5;
    if (wrapped.length > 1) {
      wrapped.slice(1).forEach((l: string) => { checkPage(5); doc.text(l, ML + 38, y); y += 5; });
    }
  }

  // ── Cover header ─────────────────────────────────────────────────────────
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, PW, 42, "F");
  doc.setFillColor(...YELLOW);
  doc.rect(0, 42, PW, 2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...YELLOW);
  doc.text("ACTIMISE PROCESS INTELLIGENCE", ML, 12);

  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  const title = strip(blueprint.workflowName ?? "Automation Blueprint");
  const titleLines = doc.splitTextToSize(title, CW - 10);
  doc.text(titleLines, ML, 23);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(180, 200, 230);
  const subtitle = [
    platformName,
    blueprint.complexity ? `${blueprint.complexity.charAt(0).toUpperCase() + blueprint.complexity.slice(1)} complexity` : null,
    blueprint.estimatedSetupTime ? `Est. setup: ${blueprint.estimatedSetupTime}` : null,
    engagementTitle ? `Engagement: ${engagementTitle}` : null,
  ].filter(Boolean).join("  \u2022  ");
  doc.text(subtitle, ML, 38);
  y = 52;

  // ── Overview ─────────────────────────────────────────────────────────────
  sectionHeader("Overview");
  if (blueprint.description) bodyText(blueprint.description, 4);
  y += 4;

  // ── Trigger ──────────────────────────────────────────────────────────────
  if (blueprint.trigger) {
    sectionHeader("Trigger");
    if (blueprint.trigger.description) bodyText(blueprint.trigger.description, 4);
    if (blueprint.trigger.platformSpecific) {
      y += 2;
      doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...NAVY);
      doc.text(`How to set this up in ${platformName}:`, ML + 4, y); y += 5;
      const steps = strip(blueprint.trigger.platformSpecific).split(/(?=\d+\.\s)/);
      steps.forEach(s => { if (s.trim()) bodyText(s.trim(), 8, 8, MID); });
    }
    y += 4;
  }

  // ── Prerequisites ─────────────────────────────────────────────────────────
  if (blueprint.prerequisiteAccess?.length) {
    sectionHeader("Before You Start — Prerequisites");
    blueprint.prerequisiteAccess.forEach((req: string) => { bulletItem(req, "\u2022", 4); y += 1; });
    y += 4;
  }

  // ── Modules ───────────────────────────────────────────────────────────────
  if (blueprint.modules?.length) {
    sectionHeader("Automation Modules");
    blueprint.modules.forEach((mod: any, i: number) => {
      checkPage(22);
      doc.setFillColor(...LIGHT_BG);
      const blockStart = y;
      doc.rect(ML, y - 1, CW, 1, "F");

      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY);
      doc.text(`${mod.step ?? i + 1}. ${strip(mod.name)}`, ML + 4, y + 5); y += 8;

      if (mod.app || mod.action) {
        labelValue("App", mod.app ?? ""); labelValue("Action", mod.action ?? "");
      }
      if (mod.description) bodyText(mod.description, 4, 9, MID);
      if (mod.dataMapping) { y += 1; doc.setFont("helvetica", "italic"); doc.setFontSize(8); doc.setTextColor(...MID); bodyText(`Data: ${mod.dataMapping}`, 4, 8, MID); }
      y += 3;
    });
    y += 2;
  }

  // ── Step-by-step setup guide ──────────────────────────────────────────────
  if (blueprint.setupGuide?.length) {
    sectionHeader("Step-by-Step Setup Guide");
    blueprint.setupGuide.forEach((step: any, i: number) => {
      checkPage(20);
      doc.setFillColor(...LIGHT_BG);
      doc.rect(ML, y - 1, CW, 8, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY);
      doc.text(`Step ${step.step ?? i + 1}: ${strip(step.title)}`, ML + 4, y + 5);
      y += 10;

      if (step.instruction) bodyText(step.instruction, 4, 9, MID);
      if (step.substeps?.length) {
        step.substeps.forEach((sub: string) => {
          const clean = strip(sub).replace(/^\d+\.\s*/, "");
          const num = sub.match(/^(\d+)\./)?.[1] ?? "";
          if (num) {
            checkPage(6);
            doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...NAVY);
            doc.text(`${num}.`, ML + 8, y);
            doc.setFont("helvetica", "normal"); doc.setTextColor(...DARK);
            const wrapped = doc.splitTextToSize(clean, CW - 20);
            wrapped.forEach((line: string) => { checkPage(5); doc.text(line, ML + 14, y); y += 5; });
          } else {
            bodyText(clean, 8, 9);
          }
          y += 1;
        });
      }
      if (step.tip) {
        checkPage(12);
        doc.setFillColor(...TIP_BG);
        const tipLines = doc.splitTextToSize("Tip: " + strip(step.tip), CW - 12);
        doc.rect(ML + 4, y, CW - 4, tipLines.length * 5 + 4, "F");
        doc.setFont("helvetica", "italic"); doc.setFontSize(8); doc.setTextColor(120, 80, 0);
        tipLines.forEach((line: string) => { y += 5; doc.text(line, ML + 8, y); });
        y += 4;
      }
      y += 5;
    });
  }

  // ── Testing checklist ─────────────────────────────────────────────────────
  if (blueprint.testingChecklist?.length) {
    sectionHeader("Go-Live Testing Checklist");
    blueprint.testingChecklist.forEach((item: string) => {
      checkPage(7);
      doc.setFillColor(230, 240, 255);
      doc.rect(ML + 4, y - 3, 5, 5, "F");
      doc.setDrawColor(...NAVY); doc.rect(ML + 4, y - 3, 5, 5);
      bodyText(item, 12);
      y += 1;
    });
    y += 4;
  }

  // ── Common pitfalls ───────────────────────────────────────────────────────
  if (blueprint.commonPitfalls?.length) {
    sectionHeader("Common Pitfalls to Avoid");
    blueprint.commonPitfalls.forEach((p: string) => {
      checkPage(8);
      doc.setFillColor(255, 240, 240);
      const lines = doc.splitTextToSize(strip(p), CW - 14);
      doc.rect(ML + 4, y - 3, CW - 4, lines.length * 5 + 4, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(180, 30, 30);
      doc.text("!", ML + 7, y + 1);
      doc.setFont("helvetica", "normal"); doc.setTextColor(...DARK);
      lines.forEach((line: string) => { checkPage(5); doc.text(line, ML + 14, y); y += 5; });
      y += 4;
    });
  }

  // ── Footer on all pages ───────────────────────────────────────────────────
  const totalPages = doc.internal.pages.length - 1;
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFillColor(...NAVY);
    doc.rect(0, PH - 10, PW, 10, "F");
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(180, 200, 230);
    doc.text("Actimise Process Intelligence  \u2022  Confidential", ML, PH - 4);
    doc.text(`Page ${p} of ${totalPages}`, PW - MR - 20, PH - 4);
  }

  const filename = `${strip(blueprint.workflowName ?? "blueprint").replace(/[^a-z0-9]/gi, "_").toLowerCase()}_guide.pdf`;
  doc.save(filename);
}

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
    compliance: ["ISO 27001", "SOC 2 Type II", "GDPR", "EU data residency"],
    dataNote: "Data processed on Make's EU/US servers (configurable). Business data not used for training.",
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
    compliance: ["SOC 2 Type II", "GDPR", "CCPA"],
    dataNote: "Data processed via Zapier's encrypted infrastructure. Workflow data not shared with third parties.",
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
    compliance: ["GDPR", "Self-hostable", "Open source"],
    dataNote: "Can be fully self-hosted — your data never leaves your infrastructure. Cloud version is also available.",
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
    compliance: ["ISO 27001", "SOC 2", "GDPR", "FedRAMP", "Microsoft Trust Center"],
    dataNote: "Part of Microsoft's enterprise compliance framework. Data stays within your Microsoft 365 tenant.",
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
    compliance: ["SOC 2 Type II", "ISO 27001", "GDPR", "HIPAA"],
    dataNote: "Enterprise-grade security with role-based access controls. Used by Fortune 500 companies.",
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

// ── Automation disclaimer gate ───────────────────────────────────────────────

function AutomationDisclaimerGate({
  open,
  onAccept,
  onCancel,
  loading,
}: {
  open: boolean;
  onAccept: (name: string) => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const [scrolledToBottom, setScrolledToBottom] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [signerName, setSignerName] = useState("");

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 20) setScrolledToBottom(true);
  };

  const canProceed = scrolledToBottom && agreed && signerName.trim().length >= 2 && !loading;

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        className="max-w-3xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden"
        onPointerDownOutside={e => e.preventDefault()}
        onEscapeKeyDown={e => e.preventDefault()}
      >
        <div className="px-6 pt-6 pb-4 border-b shrink-0">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5 text-lg">
              <div className="h-8 w-8 rounded-lg bg-violet-500/10 flex items-center justify-center shrink-0">
                <Zap className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              </div>
              Automation Builder — Liability Waiver
            </DialogTitle>
            <DialogDescription className="mt-1">
              Before using the Automation Builder you must read and sign this disclaimer. AI-generated blueprints require expert review before implementation — please read carefully.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex-1 overflow-hidden px-6 py-4">
          <div
            className="h-72 overflow-y-auto rounded-lg border bg-muted/30 p-4 text-xs font-mono leading-relaxed text-muted-foreground whitespace-pre-wrap"
            onScroll={handleScroll}
          >
            {AUTOMATION_DISCLAIMER_TEXT}
          </div>
          {!scrolledToBottom ? (
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-2 flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              Please scroll to the bottom to read the full disclaimer before proceeding.
            </p>
          ) : (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-2 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              You have read the full disclaimer.
            </p>
          )}
        </div>

        <div className="px-6 pb-6 space-y-4 border-t pt-4 shrink-0">
          <div className="flex items-start gap-3">
            <Checkbox
              id="auto-agree"
              checked={agreed}
              onCheckedChange={v => setAgreed(v === true)}
              disabled={!scrolledToBottom}
              className="mt-0.5"
            />
            <Label htmlFor="auto-agree" className={cn("text-sm leading-relaxed cursor-pointer", !scrolledToBottom && "text-muted-foreground")}>
              I confirm I have read and understood this disclaimer, I agree to be bound by its terms, and I will not implement any automation in a production environment without thorough expert review and testing.
            </Label>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="auto-signer-name" className="text-sm font-medium">
              Full Legal Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="auto-signer-name"
              value={signerName}
              onChange={e => setSignerName(e.target.value)}
              placeholder="Type your full legal name to sign"
              disabled={!agreed}
              className={cn(!agreed && "opacity-50")}
            />
            <p className="text-xs text-muted-foreground">
              Your typed name constitutes a valid electronic signature. This will be permanently recorded with your email, role, timestamp, and IP address.
            </p>
          </div>

          <div className="flex gap-3 pt-1">
            <Button variant="outline" onClick={onCancel} disabled={loading} className="flex-1">
              Cancel — go back
            </Button>
            <Button onClick={() => onAccept(signerName.trim())} disabled={!canProceed} className="flex-1">
              {loading ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Signing…</> : "I Agree & Continue"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Main component ──────────────────────────────────────────────────────────

export default function PortalAutomatePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token, user } = useAuth();
  const { toast } = useToast();
  const [, navigate] = useLocation();

  const isConsultantRole = ["actimise_admin", "actimise_consultant"].includes(user?.role ?? "");
  useEffect(() => {
    if (!isConsultantRole) {
      navigate(`/portal/engagement/${engId}/capture`);
    }
  }, [isConsultantRole, engId, navigate]);

  const [context, setContext] = useState<any>(null);
  const [loadingContext, setLoadingContext] = useState(true);

  // null = checking, false = gate open (unsigned), true = signed
  const [disclaimerSigned, setDisclaimerSigned] = useState<boolean | null>(null);
  const [signingDisclaimer, setSigningDisclaimer] = useState(false);

  const [recommendations, setRecommendations] = useState<any>(null);
  const [loadingRecs, setLoadingRecs] = useState(false);

  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null);
  const [blueprint, setBlueprint] = useState<any>(null);
  const [loadingBlueprint, setLoadingBlueprint] = useState(false);

  const [expandedModule, setExpandedModule] = useState<number | null>(null);
  const [expandedSetupStep, setExpandedSetupStep] = useState<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Set<number>>(new Set());
  const [importGuideOpen, setImportGuideOpen] = useState(false);

  // Check whether the user has already signed the automation disclaimer
  useEffect(() => {
    apiFetch<{ signed: boolean }>(`/disclaimers/check/${engId}?type=automation`, token)
      .then(r => setDisclaimerSigned(r.signed))
      .catch(() => setDisclaimerSigned(false));
  }, [engId, token]);

  useEffect(() => {
    apiFetch<any>(`/automate/${engId}`, token)
      .then(setContext)
      .catch(() => {})
      .finally(() => setLoadingContext(false));
  }, [engId, token]);

  const handleSignDisclaimer = async (signerName: string) => {
    setSigningDisclaimer(true);
    try {
      await apiFetch("/disclaimers", token, {
        method: "POST",
        body: JSON.stringify({
          engagementId: engId,
          signerName,
          disclaimerVersion: AUTOMATION_DISCLAIMER_VERSION,
          disclaimerType: "automation",
        }),
      });
      setDisclaimerSigned(true);
    } catch (err: any) {
      toast({ title: "Could not sign disclaimer", description: err.message, variant: "destructive" });
    } finally {
      setSigningDisclaimer(false);
    }
  };

  const handleGetRecommendations = async () => {
    setLoadingRecs(true);
    try {
      const result = await apiFetch<any>(`/automate/${engId}/recommend-platform`, token, { method: "POST" });
      setRecommendations(result);
      // Automatically pre-select the AI's top pick
      if (result?.topPick) {
        setSelectedPlatform(result.topPick);
        setBlueprint(null);
      }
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

  // Reset checklist when a new blueprint loads
  useEffect(() => { setCheckedItems(new Set()); }, [blueprint]);

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    });
  };

  const toggleCheck = (i: number) => {
    setCheckedItems(prev => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
  };

  const downloadImportFile = () => {
    if (!blueprint?.platformImportJson) return;
    const content = typeof blueprint.platformImportJson === "string"
      ? blueprint.platformImportJson
      : JSON.stringify(blueprint.platformImportJson, null, 2);
    const ext = ["make", "n8n", "powerautomate", "workato"].includes(selectedPlatform ?? "") ? "json" : "json";
    const blob = new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(blueprint.workflowName ?? "blueprint").replace(/[^a-z0-9]/gi, "_").toLowerCase()}_${selectedPlatform ?? "import"}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleShare = async () => {
    if (!blueprint || !token) return;
    setSharing(true);
    try {
      const result = await apiFetch<{ token: string; shareUrl: string }>(
        `/automate/${engId}/share`,
        token,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            blueprint,
            platformId: selectedPlatform,
            platformName: activePlatformDef?.name,
            engagementTitle: context?.title,
          }),
        }
      );
      const fullUrl = `${window.location.origin}${result.shareUrl}`;
      setShareUrl(fullUrl);
      setShareDialogOpen(true);
    } catch {
      toast({ title: "Could not create share link", description: "Please try again.", variant: "destructive" });
    } finally {
      setSharing(false);
    }
  };

  const activePlatformDef = PLATFORMS.find(p => p.id === selectedPlatform);
  const activePlatformRec = recommendations?.platforms?.find((p: any) => p.id === selectedPlatform);

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="automate">
      {/* Blocking disclaimer gate — shown until signed */}
      {disclaimerSigned === false && (
        <AutomationDisclaimerGate
          open={true}
          onAccept={handleSignDisclaimer}
          onCancel={() => {
            // Go back to wherever they came from; fall back to portal dashboard
            if (window.history.length > 1) {
              window.history.back();
            } else {
              navigate("/portal");
            }
          }}
          loading={signingDisclaimer}
        />
      )}

      <div className="space-y-5 max-w-4xl">

        {/* Header */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl font-bold">Automation Builder</h1>
            <Badge variant="outline" className="border-amber-400 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 gap-1">
              <Zap className="h-3 w-3" /> Beta
            </Badge>
          </div>
          <p className="text-muted-foreground">
            Generate a ready-to-use automation blueprint based on your TO-BE process design. We recommend a platform, then create a step-by-step build guide tailored to your systems.
          </p>
        </div>

        {/* Disclaimer checking state */}
        {disclaimerSigned === null && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking authorisation…
          </div>
        )}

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

        {/* ── Data safety & compliance banner ───────────────────────── */}
        <div className="rounded-xl border bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 p-3 flex items-start gap-3">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Your data is safe</p>
            <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
              All recommended platforms are independently security-certified (SOC 2 / ISO 27001) and GDPR compliant. Your process data is used only to generate this blueprint — it is never sent to or stored by any automation platform. Use the <strong>Ask Actimise</strong> button at any point if you have questions.
            </p>
          </div>
        </div>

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

                    {/* Compliance badges */}
                    <div className="flex items-center gap-1 flex-wrap pt-0.5">
                      <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      {platform.compliance.map((cert: string) => (
                        <span key={cert} className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                          {cert}
                        </span>
                      ))}
                    </div>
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
                    Actimise will create a detailed {activePlatformDef?.name} blueprint based on your process design and systems.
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
                  {/* Share / Download actions */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {blueprint.platformImportJson && (
                      <Button
                        size="sm"
                        variant="default"
                        className="gap-1.5 text-xs h-7 px-2.5"
                        onClick={() => { downloadImportFile(); setImportGuideOpen(true); }}
                      >
                        <Download className="h-3 w-3" />
                        Import file
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 text-xs h-7 px-2.5"
                      onClick={() => downloadPdf(blueprint, activePlatformDef?.name ?? selectedPlatform ?? "Unknown", context?.title)}
                    >
                      <FileText className="h-3 w-3" />
                      Download guide (PDF)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 text-xs h-7 px-2.5"
                      onClick={handleShare}
                      disabled={sharing}
                    >
                      {sharing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Share2 className="h-3 w-3" />}
                      Share link
                    </Button>
                    {blueprint.platformImportJson && (
                      <button
                        onClick={() => setImportGuideOpen(true)}
                        className="text-xs text-primary hover:underline flex items-center gap-1 font-medium"
                      >
                        <Info className="h-3 w-3" />
                        How to import
                      </button>
                    )}
                  </div>
                </div>

                {/* Share link dialog */}
                <Dialog open={shareDialogOpen} onOpenChange={setShareDialogOpen}>
                  <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                      <DialogTitle className="flex items-center gap-2">
                        <Link2 className="h-4 w-4 text-primary" />
                        Share this blueprint
                      </DialogTitle>
                      <DialogDescription>
                        Anyone with this link can view the blueprint. The link expires in 90 days.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Input
                          readOnly
                          value={shareUrl ?? ""}
                          className="text-xs font-mono"
                          onClick={e => (e.target as HTMLInputElement).select()}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="shrink-0 gap-1.5"
                          onClick={() => { if (shareUrl) copyText(shareUrl, "shareUrl"); }}
                        >
                          {copied === "shareUrl" ? <><CheckCircle2 className="h-3.5 w-3.5 text-green-500" /> Copied</> : <><Copy className="h-3.5 w-3.5" /> Copy</>}
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        This is a read-only public link — the viewer does not need an Actimise account.
                      </p>
                    </div>
                  </DialogContent>
                </Dialog>

                {/* Import guide dialog */}
                {(() => {
                  const IMPORT_GUIDES: Record<string, { title: string; fileType: string; canImport: boolean; explanation: string; steps: string[]; tips: string[] }> = {
                    make: {
                      title: "How to import your Make scenario",
                      fileType: "JSON (.json)",
                      canImport: true,
                      explanation: "Your blueprint uses Make's built-in Webhook and HTTP modules to connect to external apps. Think of each HTTP step as Make making an API call on your behalf — like a browser request, but automated. After importing, each step just needs the right authorisation token from the relevant app. This approach works in every Make account with no extra connectors required.",
                      steps: [
                        "Click **Import file** above (or Re-download below) to save the `.json` file to your computer",
                        "Log in to **make.com** and click **Scenarios** in the left sidebar",
                        "Click the **three-dot menu (⋮)** in the top-right corner of the Scenarios page and select **Import Blueprint**",
                        "Click **Browse**, select the `.json` file, then click **Save** — the scenario canvas loads with all steps visible",
                        "Click the first module (the **Webhook**), then click **Add** — Make gives you a unique webhook URL. Copy it and configure your trigger system (e.g. Zoho, your CRM, or a form) to send data to that URL",
                        "Work through each **HTTP** module from left to right. Click each one, find the **Headers** section, and set the **Authorization** header value to the API token for that service (see Credential tips below)",
                        "Click **Run once** — Make will wait for an incoming webhook. Send a test record from your trigger system to fire it",
                        "Check each step shows a green tick and sensible data in the output panel. Fix any red steps before going live",
                        "Once all steps pass, click the **ON/OFF toggle** at the bottom-left to activate the scenario",
                      ],
                      tips: [
                        "**Why does it say 'HTTP (legacy)'?** Make's canvas labels the HTTP module as 'HTTP (legacy)' — this is just the display name. It is a fully supported, reliable module. The label in each step (e.g. 'Zoho CRM — Create lead') describes what it actually does.",
                        "**Zoho CRM token**: Go to accounts.zoho.eu (or accounts.zoho.com) → click your profile → **Manage Profiles** → **Developer Space** → **OAuth Apps**. Generate a Self Client token with the scope `ZohoCRM.modules.ALL`. Paste this as: `Zoho-oauthtoken YOUR_TOKEN`.",
                        "**Slack token**: Go to api.slack.com/apps → **Create New App** → **From scratch**. Under **OAuth & Permissions**, add the scope `chat:write`. Click **Install to Workspace** and copy the **Bot User OAuth Token** (starts with `xoxb-`). Paste as: `Bearer xoxb-your-token-here`.",
                        "**DocuSign token**: Log in at developers.docusign.com (or your DocuSign account) → **Admin** → **Apps and Keys** → generate an access token. Paste as: `Bearer YOUR_ACCESS_TOKEN`.",
                        "**Gmail / Google Drive**: Create a service account or OAuth app at console.cloud.google.com → enable the Gmail/Drive API → generate an access token. Paste as: `Bearer YOUR_ACCESS_TOKEN`.",
                        "**Microsoft Teams / Office 365**: Register an app at portal.azure.com → **Azure Active Directory** → **App registrations**. Use the resulting access token: `Bearer YOUR_ACCESS_TOKEN`.",
                        "Tokens expire — if a step stops working in future, regenerate the token and paste the new value into the relevant HTTP module's Authorization header.",
                      ],
                    },
                    n8n: {
                      title: "How to import your n8n workflow",
                      fileType: "JSON (.json)",
                      canImport: true,
                      explanation: "Your workflow uses native n8n nodes for popular apps like Slack, Gmail, Google Sheets, HubSpot, Salesforce, Microsoft Teams, and Outlook. These nodes appear with proper app branding and connect to your accounts through n8n's secure Credentials panel — no manual API tokens to paste. For apps without a native n8n node (such as Zoho CRM or DocuSign), the workflow uses n8n's HTTP Request node with the real API endpoint.",
                      steps: [
                        "Click **Import file** above to download the `.json` file to your computer",
                        "Log in to your n8n instance (cloud at app.n8n.cloud or your self-hosted URL)",
                        "Click the **+** button or **New Workflow** to open a blank canvas",
                        "Click the **three-dot menu (⋮)** in the top toolbar → **Import from File**",
                        "Select the `.json` file — the workflow canvas loads with all nodes connected",
                        "Nodes with a **red warning banner** need credentials. Click each one in turn",
                        "In the node panel, click the **Credential** dropdown → **Create New Credential** → sign in to the relevant app (Google, Slack, HubSpot, etc.)",
                        "For **HTTP Request** nodes (used for Zoho CRM, DocuSign, etc.): click the node, find the Authorization header field, and paste the API token for that service",
                        "Click **Test Workflow** in the top toolbar — n8n runs the workflow with sample data and shows the output at each node",
                        "Once all nodes show green, click **Activate** (the toggle top-right) to turn the workflow on",
                      ],
                      tips: [
                        "Credentials in n8n are stored securely and shared — once you connect your Slack or Google account, every workflow can reuse it without signing in again.",
                        "**Zoho CRM (HTTP Request node)**: Generate a Zoho OAuth token at accounts.zoho.eu → **Developer Space** → **OAuth Apps**. In the HTTP Request node, set the Authorization header value to: `Zoho-oauthtoken YOUR_TOKEN`.",
                        "**DocuSign (HTTP Request node)**: Get an access token from developers.docusign.com → **Apps and Keys**. Set Authorization header to: `Bearer YOUR_ACCESS_TOKEN`.",
                        "If a node shows 'unknown node type', your n8n version may need updating. Check n8n.io for the latest version — native nodes for Slack, Gmail, HubSpot, Salesforce and Teams are built in.",
                        "Use the execution log (left sidebar → **Executions**) to see exactly where a failed run went wrong and what data was present at each step.",
                      ],
                    },
                    powerautomate: {
                      title: "How to import your Power Automate flow",
                      fileType: "JSON (.json)",
                      canImport: true,
                      explanation: "Your flow uses Microsoft's official connectors for Teams, SharePoint, Office 365, Salesforce, HubSpot, and other apps. During import, Power Automate prompts you to sign in to each connector separately — your credentials are stored securely by Microsoft. For apps without a native connector (such as Zoho CRM or Xero), the flow uses Power Automate's built-in HTTP action with the real API endpoint. The trigger is 'When an HTTP request is received', which means any system can start the flow by sending data to the generated URL.",
                      steps: [
                        "Click **Import file** above to download the `.json` file to your computer",
                        "Log in at **make.powerautomate.com** with your Microsoft 365 account",
                        "Click **My flows** in the left sidebar",
                        "Click **Import** in the top toolbar → **Import Package (Legacy)**",
                        "Click **Upload** and select the `.json` file — a summary of connections appears",
                        "For each connection listed, click **Select during import** and sign in to the relevant app (Microsoft 365, Teams, Salesforce, etc.)",
                        "Click **Import** — the flow appears in My flows",
                        "Open the flow and click **Edit** → scroll to the trigger step and copy the **HTTP POST URL** that Power Automate generates. Configure your trigger system to POST to this URL.",
                        "For any **HTTP** steps (Zoho CRM, Xero, etc.): expand the step, find the **Headers** section, and add an Authorization header with the API token for that service",
                        "Click **Test** → **Manually** → **Run flow** to run a test, then confirm the flow is turned on",
                      ],
                      tips: [
                        "**Premium connectors** (Salesforce, DocuSign, SAP) require a Power Automate Premium licence (per-user or per-flow). Check your Microsoft 365 licence before building.",
                        "**Zoho CRM (HTTP step)**: Generate an OAuth token at accounts.zoho.eu → **Developer Space** → **OAuth Apps**. Add it to the HTTP step's Authorization header as: `Zoho-oauthtoken YOUR_TOKEN`.",
                        "**Xero / QuickBooks (HTTP step)**: Use the OAuth 2.0 access token from Xero Developer (developer.xero.com) or QuickBooks Developer portal. Set Authorization to: `Bearer YOUR_ACCESS_TOKEN`.",
                        "If a connector shows an error during import, try creating a new connection manually in **Data** → **Connections** first, then re-import.",
                        "Power Automate saves run history for every execution — open the flow and click **28 day run history** to see success/failure details for each step.",
                      ],
                    },
                    workato: {
                      title: "How to import your Workato recipe",
                      fileType: "JSON (.json)",
                      canImport: true,
                      explanation: "Your recipe uses Workato's native app connectors (Zoho CRM, Slack, Google Drive, DocuSign, etc.). When you import it, Workato will ask you to connect each app via OAuth — you sign in to each app rather than pasting manual tokens. Workato stores these connections centrally and reuses them across all your recipes.",
                      steps: [
                        "Click **Import file** above to download the `.json` file to your computer",
                        "Log in to **app.workato.com**",
                        "Click **Projects** in the left sidebar → open or create a project folder for this engagement",
                        "Click the **Import** button (top-right of the project view) → **Import from file**",
                        "Select the `.json` file — the recipe loads with all steps shown",
                        "Workato highlights any steps with unconnected apps. Click each highlighted step",
                        "Click **Connect** next to the app name — a sign-in window opens. Log in to that app to authorise Workato",
                        "Repeat for each unconnected app in the recipe",
                        "Click **Test recipe** and select a real sample record from the trigger app to run a full end-to-end test",
                        "Review the job log — every step shows the data it sent and received. Fix any errors, then click **Start recipe**",
                      ],
                      tips: [
                        "Workato connections are reusable — once you connect Zoho CRM or Slack, every recipe in your account can use that same connection without signing in again.",
                        "Use Workato's **job log** (left sidebar → **Jobs**) to see exactly what data passed through each step. This is the fastest way to debug issues.",
                        "If a step shows 'app not found', check your Workato plan — some connectors require a higher tier. Contact Workato support to confirm which connectors are included.",
                        "Workato supports **lookup tables** and **custom connectors** — if an app in your recipe doesn't have a native connector, Workato's support team can help build one.",
                      ],
                    },
                    zapier: {
                      title: "Building your Zap in Zapier",
                      fileType: "Reference guide (manual setup needed)",
                      canImport: false,
                      explanation: "Zapier does not support JSON import — each Zap must be built manually step by step in Zapier's visual builder. The downloaded file is a detailed build guide: it lists the exact trigger app, trigger event, action apps, action events, and the data mappings between each step. Follow it like a recipe while working through Zapier's UI.",
                      steps: [
                        "Download the reference file and open it alongside Zapier in your browser",
                        "Log in to **zapier.com** and click **Create Zap**",
                        "**Set up the Trigger**: search for the app listed in the file under 'trigger.app', then select the event listed under 'trigger.event'",
                        "Click **Sign in to [App]** and authorise your account, then set up any trigger filters the file specifies",
                        "Click **Test trigger** — Zapier loads recent records from the app as sample data",
                        "Click **+** to add the first Action step. Search for the app listed under 'actions[0].app' and select the event listed under 'actions[0].event'",
                        "Sign in to the action app, then map fields using the 'fieldMappings' section of the file — click each Zapier field and select the matching data from the trigger",
                        "Click **Test action** to verify the step runs correctly with sample data",
                        "Repeat for each subsequent action step in the file",
                        "Click **Publish Zap** once all steps are tested and working",
                      ],
                      tips: [
                        "Zapier doesn't support JSON import — the downloaded file is purely a reference guide to follow while building manually.",
                        "**Multi-step Zaps** (more than one action) require a Zapier paid plan. Check zapier.com/pricing before building.",
                        "Use Zapier's **Zap history** (left sidebar) to see whether each run succeeded and what data was processed — this is the main debugging tool.",
                        "If a field mapping shows 'no data', go back to the trigger step and click **Load more samples** — Zapier needs a real historical record to use as test data.",
                        "Zapier has a native Zoho CRM integration (search 'Zoho CRM' in the app picker) — no API tokens needed. Same for Slack, Gmail, DocuSign, Google Sheets, and most common apps.",
                      ],
                    },
                  };
                  const guide = IMPORT_GUIDES[selectedPlatform ?? ""] ?? IMPORT_GUIDES["zapier"];
                  return (
                    <Dialog open={importGuideOpen} onOpenChange={setImportGuideOpen}>
                      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
                        <DialogHeader>
                          <DialogTitle className="flex items-center gap-2">
                            <Download className="h-4 w-4 text-primary" />
                            {guide.title}
                          </DialogTitle>
                          <DialogDescription>
                            {guide.canImport
                              ? `Download the ${guide.fileType} file and follow these steps to import it into ${activePlatformDef?.name}.`
                              : `Zapier doesn't support direct import. Use the downloaded file as a reference while building your Zap manually.`}
                          </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4">
                          {guide.explanation && (
                            <div className="p-3 rounded-lg bg-muted/50 border text-xs text-foreground/80 leading-relaxed">
                              {guide.explanation}
                            </div>
                          )}
                          {guide.canImport && (
                            <div className="flex items-center gap-2 p-3 rounded-lg bg-primary/5 border border-primary/20">
                              <FileText className="h-4 w-4 text-primary shrink-0" />
                              <div>
                                <p className="text-xs font-semibold text-foreground">File type: {guide.fileType}</p>
                                <p className="text-xs text-muted-foreground">The file is already downloading — check your Downloads folder.</p>
                              </div>
                              <Button size="sm" variant="outline" className="ml-auto gap-1.5 shrink-0 text-xs h-7" onClick={downloadImportFile}>
                                <Download className="h-3 w-3" />
                                Re-download
                              </Button>
                            </div>
                          )}
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Step-by-step instructions</p>
                            <ol className="space-y-2.5">
                              {guide.steps.map((step, si) => (
                                <li key={si} className="flex items-start gap-2.5">
                                  <span className="h-5 w-5 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{si + 1}</span>
                                  <span className="text-sm text-foreground leading-relaxed"><BoldText text={step} /></span>
                                </li>
                              ))}
                            </ol>
                          </div>
                          {guide.tips.length > 0 && (
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tips</p>
                              {guide.tips.map((tip, ti) => (
                                <div key={ti} className="flex items-start gap-2 p-2.5 rounded-md bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20">
                                  <Info className="h-3.5 w-3.5 text-blue-600 shrink-0 mt-0.5" />
                                  <p className="text-xs text-blue-800 dark:text-blue-300 leading-relaxed"><BoldText text={tip} /></p>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="flex items-start gap-2 p-3 rounded-md bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                            <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                              Always test with dummy data before going live. Involve your IT team or a qualified developer if this automation touches core business systems.
                            </p>
                          </div>
                        </div>
                      </DialogContent>
                    </Dialog>
                  );
                })()}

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
                          <div className={cn("text-sm p-3 rounded-md mt-2 space-y-1.5 leading-relaxed", activePlatformDef?.accentBg ?? "bg-muted/20", "border")}>
                            <p className={cn("text-xs font-semibold mb-2", activePlatformDef?.accentText)}>{activePlatformDef?.name} — how to set up the trigger:</p>
                            {blueprint.trigger.platformSpecific.split(/[\n→]|\d+\.\s+/).filter((p: string) => p.trim().length > 0).map((part: string, pi: number) => (
                              <div key={pi} className="flex items-start gap-2">
                                <span className="h-4 w-4 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">{pi + 1}</span>
                                <span className="text-xs text-foreground"><BoldText text={part.trim()} /></span>
                              </div>
                            ))}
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
                            <div className="px-4 pb-4 border-t pt-3 space-y-3">
                              {step.instruction && (
                                <p className="text-sm text-muted-foreground leading-relaxed italic">{step.instruction}</p>
                              )}
                              {step.substeps?.length > 0 && (
                                <ol className="space-y-2">
                                  {step.substeps.map((sub: string, si: number) => (
                                    <li key={si} className="flex items-start gap-2.5">
                                      <span className="h-5 w-5 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{si + 1}</span>
                                      <span className="text-sm text-foreground leading-relaxed">
                                        <BoldText text={sub.replace(/^\d+\.\s*/, "")} />
                                      </span>
                                    </li>
                                  ))}
                                </ol>
                              )}
                              {step.tip && (
                                <div className="flex items-start gap-2 p-2.5 rounded-md bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20">
                                  <Info className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                  <p className="text-xs text-blue-800 dark:text-blue-300"><BoldText text={step.tip} /></p>
                                </div>
                              )}
                              <button
                                onClick={() => window.dispatchEvent(new CustomEvent("actimise:open-chat", {
                                  detail: { message: `I need help with Step ${step.step ?? i + 1} of setting up ${activePlatformDef?.name}: "${step.title}". ${step.instruction ?? ""}` }
                                }))}
                                className="flex items-center gap-1.5 text-xs text-primary hover:underline font-medium"
                              >
                                <MessageSquare className="h-3 w-3" />
                                Ask Actimise about this step
                              </button>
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
                      {checkedItems.size > 0 && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">{checkedItems.size} of {blueprint.testingChecklist?.length ?? 0} completed</span>
                          {checkedItems.size === blueprint.testingChecklist?.length && (
                            <span className="text-green-600 dark:text-green-400 font-semibold flex items-center gap-1">
                              <CheckCircle2 className="h-3.5 w-3.5" /> All checks passed — ready to go live
                            </span>
                          )}
                        </div>
                      )}
                      {blueprint.testingChecklist?.map((item: string, i: number) => {
                        const isChecked = checkedItems.has(i);
                        return (
                          <button
                            key={i}
                            onClick={() => toggleCheck(i)}
                            className={cn(
                              "w-full flex items-start gap-3 p-3 rounded-lg border text-left transition-all",
                              isChecked
                                ? "bg-green-50 dark:bg-green-500/10 border-green-300 dark:border-green-500/40"
                                : "bg-card border-border hover:bg-muted/30"
                            )}
                          >
                            <div className={cn(
                              "h-5 w-5 rounded border-2 shrink-0 mt-0.5 flex items-center justify-center transition-colors",
                              isChecked ? "border-green-500 bg-green-500" : "border-primary/30"
                            )}>
                              {isChecked && <Check className="h-3 w-3 text-white" />}
                            </div>
                            <p className={cn(
                              "text-sm leading-relaxed text-left transition-colors",
                              isChecked ? "line-through text-muted-foreground" : "text-foreground"
                            )}>
                              <BoldText text={item} />
                            </p>
                          </button>
                        );
                      })}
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
