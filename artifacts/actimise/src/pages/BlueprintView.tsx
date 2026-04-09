import { useEffect, useState } from "react";
import { useRoute } from "wouter";
import { apiUrl } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Loader2, Download, ShieldCheck, ExternalLink, AlertTriangle,
  BookOpen, Layers, ListChecks, Info, Zap, ChevronRight, Clock,
  CheckCircle2, CircleDot, Check, FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";

const PLATFORM_META: Record<string, { logo: string; colour: string; accentBg: string; accentText: string; signupUrl: string; docsUrl: string; compliance: string[] }> = {
  make: { logo: "🔷", colour: "border-violet-300 dark:border-violet-700", accentBg: "bg-violet-50 dark:bg-violet-950/20", accentText: "text-violet-700 dark:text-violet-300", signupUrl: "https://www.make.com/en/register", docsUrl: "https://www.make.com/en/help/", compliance: ["ISO 27001", "SOC 2 Type II", "GDPR"] },
  zapier: { logo: "⚡", colour: "border-orange-300 dark:border-orange-700", accentBg: "bg-orange-50 dark:bg-orange-950/20", accentText: "text-orange-700 dark:text-orange-300", signupUrl: "https://zapier.com/sign-up", docsUrl: "https://help.zapier.com/", compliance: ["SOC 2 Type II", "GDPR"] },
  n8n: { logo: "🔴", colour: "border-red-300 dark:border-red-700", accentBg: "bg-red-50 dark:bg-red-950/20", accentText: "text-red-700 dark:text-red-300", signupUrl: "https://n8n.io/", docsUrl: "https://docs.n8n.io/", compliance: ["GDPR", "Self-hostable"] },
  powerautomate: { logo: "🪟", colour: "border-blue-300 dark:border-blue-700", accentBg: "bg-blue-50 dark:bg-blue-950/20", accentText: "text-blue-700 dark:text-blue-300", signupUrl: "https://make.powerautomate.com/", docsUrl: "https://learn.microsoft.com/en-us/power-automate/", compliance: ["ISO 27001", "SOC 2", "GDPR", "FedRAMP"] },
  workato: { logo: "🔶", colour: "border-amber-300 dark:border-amber-700", accentBg: "bg-amber-50 dark:bg-amber-950/20", accentText: "text-amber-700 dark:text-amber-300", signupUrl: "https://www.workato.com/", docsUrl: "https://docs.workato.com/", compliance: ["SOC 2 Type II", "ISO 27001", "GDPR", "HIPAA"] },
};

// Render text with **bold** markers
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

async function downloadPdf(data: any) {
  const { jsPDF } = await import("jspdf");
  const b = data.blueprint;
  const p = data.platformName ?? "Unknown Platform";
  const doc = new jsPDF({ orientation: "p", unit: "mm", format: "a4" });

  const PW = 210, PH = 297;
  const ML = 15, MR = 15, MT = 15;
  const CW = PW - ML - MR;
  const NAVY: [number, number, number] = [39, 79, 143];
  const YELLOW: [number, number, number] = [255, 212, 39];
  const DARK: [number, number, number] = [30, 30, 40];
  const MID: [number, number, number] = [80, 90, 110];
  const LIGHT_BG: [number, number, number] = [245, 247, 252];
  const TIP_BG: [number, number, number] = [255, 248, 220];
  let y = MT;

  function checkPage(needed = 10) {
    if (y + needed > PH - 15) { doc.addPage(); y = MT; }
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
  function sectionHeader(title: string) {
    checkPage(14);
    doc.setFillColor(...NAVY);
    doc.rect(ML, y, CW, 9, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(title.toUpperCase(), ML + 4, y + 6);
    doc.setTextColor(...DARK); y += 13;
  }
  function bodyText(text: string, indent = 0, size = 9, color: [number,number,number] = DARK) {
    doc.setFont("helvetica", "normal"); doc.setFontSize(size); doc.setTextColor(...color);
    const wrapped = doc.splitTextToSize(strip(text), CW - indent);
    wrapped.forEach((line: string) => { checkPage(5); doc.text(line, ML + indent, y); y += 5; });
  }
  function bulletItem(text: string, indent = 4) {
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...DARK);
    const wrapped = doc.splitTextToSize(strip(text), CW - indent - 5);
    checkPage(5);
    doc.text("\u2022", ML + indent, y);
    wrapped.forEach((line: string) => { checkPage(5); doc.text(line, ML + indent + 5, y); y += 5; });
  }

  // Cover header
  doc.setFillColor(...NAVY); doc.rect(0, 0, PW, 42, "F");
  doc.setFillColor(...YELLOW); doc.rect(0, 42, PW, 2, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(...YELLOW);
  doc.text("ACTIMISE PROCESS INTELLIGENCE", ML, 12);
  doc.setFontSize(16); doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(strip(b.workflowName ?? "Automation Blueprint"), CW - 10);
  doc.text(titleLines, ML, 23);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(180, 200, 230);
  const sub = [p, b.complexity ? `${b.complexity} complexity` : null, b.estimatedSetupTime ? `Est. setup: ${b.estimatedSetupTime}` : null, data.engagementTitle ? `Engagement: ${data.engagementTitle}` : null].filter(Boolean).join("  \u2022  ");
  doc.text(sub, ML, 38);
  y = 52;

  // Overview
  sectionHeader("Overview");
  if (b.description) bodyText(b.description, 4); y += 4;

  // Trigger
  if (b.trigger) {
    sectionHeader("Trigger");
    if (b.trigger.description) bodyText(b.trigger.description, 4);
    if (b.trigger.platformSpecific) {
      y += 2;
      doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...NAVY);
      doc.text(`How to set this up in ${p}:`, ML + 4, y); y += 5;
      strip(b.trigger.platformSpecific).split(/(?=\d+\.\s)/).forEach(s => { if (s.trim()) bodyText(s.trim(), 8, 8, MID); });
    }
    y += 4;
  }

  // Prerequisites
  if (b.prerequisiteAccess?.length) {
    sectionHeader("Before You Start \u2014 Prerequisites");
    b.prerequisiteAccess.forEach((req: string) => { bulletItem(req); y += 1; }); y += 4;
  }

  // Modules
  if (b.modules?.length) {
    sectionHeader("Automation Modules");
    b.modules.forEach((mod: any, i: number) => {
      checkPage(20);
      doc.setFillColor(...LIGHT_BG); doc.rect(ML, y - 1, CW, 1, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY);
      doc.text(`${mod.step ?? i + 1}. ${strip(mod.name)}`, ML + 4, y + 5); y += 8;
      if (mod.app) { doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...NAVY); doc.text("App:", ML + 4, y); doc.setFont("helvetica", "normal"); doc.setTextColor(...DARK); doc.text(strip(mod.app), ML + 20, y); y += 5; }
      if (mod.action) { doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...NAVY); doc.text("Action:", ML + 4, y); doc.setFont("helvetica", "normal"); doc.setTextColor(...DARK); doc.text(strip(mod.action), ML + 20, y); y += 5; }
      if (mod.description) bodyText(mod.description, 4, 9, MID);
      y += 3;
    }); y += 2;
  }

  // Setup guide
  if (b.setupGuide?.length) {
    sectionHeader("Step-by-Step Setup Guide");
    b.setupGuide.forEach((step: any, i: number) => {
      checkPage(20);
      doc.setFillColor(...LIGHT_BG); doc.rect(ML, y - 1, CW, 8, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY);
      doc.text(`Step ${step.step ?? i + 1}: ${strip(step.title)}`, ML + 4, y + 5); y += 10;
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
            doc.splitTextToSize(clean, CW - 20).forEach((line: string) => { checkPage(5); doc.text(line, ML + 14, y); y += 5; });
          } else { bodyText(clean, 8, 9); }
          y += 1;
        });
      }
      if (step.tip) {
        checkPage(12);
        const tipLines = doc.splitTextToSize("Tip: " + strip(step.tip), CW - 12);
        doc.setFillColor(...TIP_BG); doc.rect(ML + 4, y, CW - 4, tipLines.length * 5 + 4, "F");
        doc.setFont("helvetica", "italic"); doc.setFontSize(8); doc.setTextColor(120, 80, 0);
        tipLines.forEach((line: string) => { y += 5; doc.text(line, ML + 8, y); }); y += 4;
      }
      y += 5;
    });
  }

  // Testing checklist
  if (b.testingChecklist?.length) {
    sectionHeader("Go-Live Testing Checklist");
    b.testingChecklist.forEach((item: string) => {
      checkPage(7);
      doc.setFillColor(230, 240, 255); doc.rect(ML + 4, y - 3, 5, 5, "F");
      doc.setDrawColor(...NAVY); doc.rect(ML + 4, y - 3, 5, 5);
      bodyText(item, 12); y += 1;
    }); y += 4;
  }

  // Common pitfalls
  if (b.commonPitfalls?.length) {
    sectionHeader("Common Pitfalls to Avoid");
    b.commonPitfalls.forEach((pit: string) => {
      checkPage(8);
      const lines = doc.splitTextToSize(strip(pit), CW - 14);
      doc.setFillColor(255, 240, 240); doc.rect(ML + 4, y - 3, CW - 4, lines.length * 5 + 4, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(180, 30, 30);
      doc.text("!", ML + 7, y + 1);
      doc.setFont("helvetica", "normal"); doc.setTextColor(...DARK);
      lines.forEach((line: string) => { checkPage(5); doc.text(line, ML + 14, y); y += 5; }); y += 4;
    });
  }

  // Footer on every page
  const totalPages = doc.internal.pages.length - 1;
  for (let pg = 1; pg <= totalPages; pg++) {
    doc.setPage(pg);
    doc.setFillColor(...NAVY); doc.rect(0, PH - 10, PW, 10, "F");
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(180, 200, 230);
    doc.text("Actimise Process Intelligence  \u2022  actimise.co.uk  \u2022  Confidential", ML, PH - 4);
    doc.text(`Page ${pg} of ${totalPages}`, PW - MR - 20, PH - 4);
  }

  doc.save(`${strip(b.workflowName ?? "blueprint").replace(/[^a-z0-9]/gi, "_").toLowerCase()}_guide.pdf`);
}

export default function BlueprintViewPage() {
  const [, params] = useRoute("/blueprint/:token");
  const token = params?.token;

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedStep, setExpandedStep] = useState<number | null>(0);
  const [expandedModule, setExpandedModule] = useState<number | null>(null);
  const [checkedItems, setCheckedItems] = useState<Set<number>>(new Set());

  const toggleCheck = (i: number) => {
    setCheckedItems(prev => { const next = new Set(prev); next.has(i) ? next.delete(i) : next.add(i); return next; });
  };

  const downloadImportFile = (d: any) => {
    if (!d?.blueprint?.platformImportJson) return;
    const content = typeof d.blueprint.platformImportJson === "string"
      ? d.blueprint.platformImportJson
      : JSON.stringify(d.blueprint.platformImportJson, null, 2);
    const blob = new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(d.blueprint.workflowName ?? "blueprint").replace(/[^a-z0-9]/gi, "_").toLowerCase()}_${d.platformId ?? "import"}.json`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (!token) return;
    fetch(apiUrl(`/shared-blueprint/${token}`))
      .then(r => {
        if (!r.ok) return r.json().then(e => { throw new Error(e.error ?? "Not found"); });
        return r.json();
      })
      .then(setData)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <p className="text-sm text-muted-foreground">Loading blueprint…</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center space-y-3 max-w-sm px-4">
          <AlertTriangle className="h-10 w-10 text-amber-500 mx-auto" />
          <h1 className="font-bold text-lg">Blueprint not found</h1>
          <p className="text-sm text-muted-foreground">{error ?? "This link may have expired or been removed."}</p>
        </div>
      </div>
    );
  }

  const blueprint = data.blueprint;
  const platformId = data.platformId ?? "";
  const platformMeta = PLATFORM_META[platformId];

  const COMPLEXITY_COLOUR: Record<string, string> = {
    simple: "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400 border-green-200 dark:border-green-500/30",
    moderate: "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30",
    complex: "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/30",
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Top bar */}
      <header className="border-b bg-card sticky top-0 z-40">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded bg-primary flex items-center justify-center shrink-0">
              <span className="text-primary-foreground font-bold text-xs">A</span>
            </div>
            <span className="font-semibold text-sm hidden sm:block">Actimise Process Intelligence</span>
          </div>
          <div className="flex items-center gap-2">
            {data?.blueprint?.platformImportJson && (
              <Button size="sm" variant="default" className="gap-2" onClick={() => downloadImportFile(data)}>
                <Download className="h-3.5 w-3.5" />
                Import file
              </Button>
            )}
            <Button size="sm" variant="outline" className="gap-2" onClick={() => downloadPdf(data)}>
              <FileText className="h-3.5 w-3.5" />
              Guide (PDF)
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-5">
        {/* Blueprint header card */}
        <div className={cn("rounded-xl border p-5 space-y-3", platformMeta?.accentBg ?? "bg-muted/20", platformMeta?.colour ?? "border-border")}>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="space-y-1">
              {data.engagementTitle && (
                <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">{data.engagementTitle}</p>
              )}
              <h1 className="text-xl font-bold leading-tight">{blueprint.workflowName}</h1>
              <p className="text-sm text-muted-foreground leading-relaxed mt-1">{blueprint.description}</p>
            </div>
            {platformMeta && (
              <span className="text-3xl shrink-0">{platformMeta.logo}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {data.platformName && (
              <Badge variant="outline" className={cn("text-xs", platformMeta?.accentText)}>
                {data.platformName}
              </Badge>
            )}
            {blueprint.complexity && (
              <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium capitalize", COMPLEXITY_COLOUR[blueprint.complexity])}>
                {blueprint.complexity} complexity
              </span>
            )}
            {blueprint.estimatedSetupTime && (
              <span className="text-xs px-2 py-0.5 rounded-full border bg-muted/30 text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" />{blueprint.estimatedSetupTime}
              </span>
            )}
          </div>
          {platformMeta?.compliance && (
            <div className="flex items-center gap-1 flex-wrap">
              <ShieldCheck className="h-3 w-3 text-emerald-600 shrink-0" />
              {platformMeta.compliance.map(c => (
                <span key={c} className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">{c}</span>
              ))}
            </div>
          )}
        </div>

        {/* Trigger */}
        {blueprint.trigger && (
          <Card>
            <CardContent className="pt-4 pb-4 space-y-2">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-primary" />
                <p className="font-semibold text-sm">Trigger — what starts this automation</p>
              </div>
              <p className="text-sm text-foreground">{blueprint.trigger.description}</p>
              {blueprint.trigger.platformSpecific && (
                <div className={cn("p-3 rounded-md border mt-2 space-y-1.5", platformMeta?.accentBg ?? "bg-muted/20")}>
                  <p className={cn("text-xs font-semibold mb-2", platformMeta?.accentText)}>{data.platformName} — how to set up the trigger:</p>
                  {blueprint.trigger.platformSpecific.split(/[\n→]|\d+\.\s+/).filter((p: string) => p.trim().length > 0).map((part: string, pi: number) => (
                    <div key={pi} className="flex items-start gap-2">
                      <span className="h-4 w-4 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">{pi + 1}</span>
                      <span className="text-xs text-foreground leading-relaxed"><BoldText text={part.trim()} /></span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Prerequisites */}
        {blueprint.prerequisiteAccess?.length > 0 && (
          <div className="rounded-lg border bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 p-4 space-y-2">
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" /> Before you start — access and accounts you'll need
            </p>
            <ul className="space-y-1.5">
              {blueprint.prerequisiteAccess.map((req: string, i: number) => (
                <li key={i} className="flex items-start gap-1.5 text-sm text-amber-800 dark:text-amber-300">
                  <CircleDot className="h-3.5 w-3.5 shrink-0 mt-0.5" /><span>{req}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Tabs */}
        <Tabs defaultValue="guide">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="guide" className="text-xs gap-1">
              <BookOpen className="h-3.5 w-3.5" /><span className="hidden sm:inline">Setup guide</span><span className="sm:hidden">Guide</span>
            </TabsTrigger>
            <TabsTrigger value="modules" className="text-xs gap-1">
              <Layers className="h-3.5 w-3.5" />Modules
            </TabsTrigger>
            <TabsTrigger value="checklist" className="text-xs gap-1">
              <ListChecks className="h-3.5 w-3.5" /><span className="hidden sm:inline">Checklist</span><span className="sm:hidden">Check</span>
            </TabsTrigger>
            <TabsTrigger value="pitfalls" className="text-xs gap-1">
              <Info className="h-3.5 w-3.5" />Pitfalls
            </TabsTrigger>
          </TabsList>

          {/* Setup guide */}
          <TabsContent value="guide" className="mt-4 space-y-3">
            {blueprint.setupGuide?.map((step: any, i: number) => {
              const isOpen = expandedStep === i;
              return (
                <div key={i} className="rounded-lg border bg-card overflow-hidden">
                  <button
                    onClick={() => setExpandedStep(isOpen ? null : i)}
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
                              <span className="text-sm text-foreground leading-relaxed"><BoldText text={sub.replace(/^\d+\.\s*/, "")} /></span>
                            </li>
                          ))}
                        </ol>
                      )}
                      {!step.substeps?.length && step.instruction && (
                        <p className="text-sm text-foreground leading-relaxed">{step.instruction}</p>
                      )}
                      {step.tip && (
                        <div className="flex items-start gap-2 p-2.5 rounded-md bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20">
                          <Info className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                          <p className="text-xs text-blue-800 dark:text-blue-300"><BoldText text={step.tip} /></p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {platformMeta && (
              <div className={cn("rounded-lg border p-3 flex flex-col sm:flex-row gap-2", platformMeta.accentBg, platformMeta.colour)}>
                <a href={platformMeta.signupUrl} target="_blank" rel="noopener noreferrer" className={cn("flex-1 flex items-center justify-center gap-2 text-sm font-medium py-2 px-3 rounded-lg bg-background border hover:shadow-sm transition-all", platformMeta.accentText)}>
                  <ExternalLink className="h-3.5 w-3.5" />Open {data.platformName}
                </a>
                <a href={platformMeta.docsUrl} target="_blank" rel="noopener noreferrer" className="flex-1 flex items-center justify-center gap-2 text-sm font-medium py-2 px-3 rounded-lg bg-background border text-muted-foreground hover:text-foreground hover:shadow-sm transition-all">
                  <BookOpen className="h-3.5 w-3.5" />{data.platformName} docs
                </a>
              </div>
            )}
          </TabsContent>

          {/* Modules */}
          <TabsContent value="modules" className="mt-4 space-y-3">
            <p className="text-sm text-muted-foreground">These are the automation modules (steps) that make up your workflow in {data.platformName}.</p>
            {data.platformId === "make" && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p><strong>Why does each step say "HTTP"?</strong> Make's canvas displays these as "HTTP (legacy)" — this is simply the module's display name. It is a fully supported Make module and works in every Make account. Each step uses HTTP to call the app's API directly, which is the most reliable way to import a ready-made scenario without connector errors. The label in each step above (e.g. "Zoho CRM — Create lead") tells you what it actually does. After importing, you configure each step by adding an authorisation token from the relevant app — see the Import guide tab for credential instructions per service.</p>
                </div>
              </div>
            )}
            {data.platformId === "n8n" && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-800 dark:text-blue-300 leading-relaxed">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <p><strong>About these nodes:</strong> Your workflow uses native n8n nodes for apps like Slack, Gmail, Google Drive, HubSpot, Salesforce, Teams, and Outlook — these import with proper branding and connect to your accounts through n8n's secure Credentials panel. Nodes labelled "HTTP Request" are used for apps without a native n8n node (e.g. Zoho CRM, DocuSign) and require a manual API token in their Authorization header. Click each node after importing and follow the credential prompt.</p>
              </div>
            )}
            {data.platformId === "powerautomate" && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-800 dark:text-blue-300 leading-relaxed">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <p><strong>About these steps:</strong> Your flow uses Microsoft's official connectors (Teams, SharePoint, Office 365, Salesforce, HubSpot, DocuSign). During import, Power Automate will prompt you to sign in to each connector — your credentials are stored securely by Microsoft. Steps labelled "HTTP" are used for apps without a native Power Automate connector (e.g. Zoho CRM, Xero) and require a Bearer token in their Authorization header.</p>
              </div>
            )}
            {blueprint.modules?.map((mod: any, i: number) => {
              const isOpen = expandedModule === i;
              return (
                <div key={i} className="rounded-lg border bg-card overflow-hidden">
                  <button onClick={() => setExpandedModule(isOpen ? null : i)} className="w-full flex items-center gap-3 p-3.5 text-left hover:bg-muted/30 transition-colors">
                    <span className="h-6 w-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0">{mod.step ?? i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm">{mod.name}</p>
                      <p className="text-xs text-muted-foreground">{mod.app} · {mod.action}</p>
                    </div>
                    <ChevronRight className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform", isOpen && "rotate-90")} />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 border-t pt-3 space-y-2">
                      <p className="text-sm text-foreground leading-relaxed">{mod.description}</p>
                      {mod.platformSpecific && (
                        <div className={cn("text-xs p-2.5 rounded-md border", platformMeta?.accentBg ?? "bg-muted/20")}>
                          <span className={cn("font-semibold", platformMeta?.accentText)}>{data.platformName} setup: </span>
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

          {/* Checklist */}
          <TabsContent value="checklist" className="mt-4 space-y-3">
            <div className="rounded-lg border bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 p-3">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" /> Before going live — test thoroughly with dummy data first
              </p>
            </div>
            {checkedItems.size > 0 && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{checkedItems.size} of {blueprint.testingChecklist?.length ?? 0} completed</span>
                {checkedItems.size === blueprint.testingChecklist?.length && (
                  <span className="text-green-600 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" /> All checks passed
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
                    isChecked ? "bg-green-50 dark:bg-green-500/10 border-green-300 dark:border-green-500/40" : "bg-card border-border hover:bg-muted/30"
                  )}
                >
                  <div className={cn("h-5 w-5 rounded border-2 shrink-0 mt-0.5 flex items-center justify-center transition-colors", isChecked ? "border-green-500 bg-green-500" : "border-primary/30")}>
                    {isChecked && <Check className="h-3 w-3 text-white" />}
                  </div>
                  <p className={cn("text-sm leading-relaxed", isChecked ? "line-through text-muted-foreground" : "text-foreground")}>
                    <BoldText text={item} />
                  </p>
                </button>
              );
            })}
          </TabsContent>

          {/* Pitfalls */}
          <TabsContent value="pitfalls" className="mt-4 space-y-3">
            <p className="text-sm font-semibold">Common pitfalls to avoid</p>
            {blueprint.commonPitfalls?.map((pitfall: string, i: number) => (
              <div key={i} className="flex items-start gap-3 p-3 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-sm text-amber-800 dark:text-amber-300 leading-relaxed"><BoldText text={pitfall} /></p>
              </div>
            ))}
          </TabsContent>
        </Tabs>

        {/* Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <Button variant="outline" className="gap-2 w-full sm:w-auto" onClick={() => downloadPdf(data)}>
            <Download className="h-4 w-4" />
            Download Guide (PDF)
          </Button>
          <p className="text-xs text-muted-foreground text-center">
            Generated by <a href="https://actimise.co.uk" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline font-medium">Actimise Process Intelligence</a>
            {data.expiresAt && ` · Link expires ${new Date(data.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}
          </p>
        </div>

        <div className="flex items-start gap-2 p-3 rounded-lg bg-muted/30 border text-xs text-muted-foreground">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <p><strong>Disclaimer:</strong> This blueprint is AI-assisted and intended as a guide only. Always test in a sandbox environment with dummy data and involve qualified technical staff before going live.</p>
        </div>
      </main>
    </div>
  );
}
