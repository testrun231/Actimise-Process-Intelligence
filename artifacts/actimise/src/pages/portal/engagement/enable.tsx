import { useState, useEffect, useRef } from "react";
import { useGeneration } from "@/context/generation";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { StalenessAlert } from "@/components/StalenessAlert";
import { PhaseGuide } from "@/components/PhaseGuide";
import { MarkdownContent } from "@/components/MarkdownContent";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  RefreshCw, BookOpen, Shield, Layers, ChevronDown,
  Target, Users, Calendar, Clock, ArrowUp, CheckCircle2,
  FileText, Printer, TriangleAlert, User, Download, UserCheck
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PageSectionNav } from "@/components/PageSectionNav";
import { printEnableSop, printAllEnableSops, printTrainingMaterials } from "@/lib/print-sop";
import { ProgrammeApproach, type ApproachType } from "@/components/ProgrammeApproach";
import { TraceabilityPanel } from "@/components/TraceabilityPanel";
import { GitMerge } from "lucide-react";

interface Props { params: { engId: string } }

// ── Text sanitiser — replaces programmer-style operators with readable equivalents ──
function sanitiseText(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/<=/g, "\u2264")   // ≤
    .replace(/>=/g, "\u2265")   // ≥
    .replace(/!=/g, "\u2260")   // ≠
    .replace(/ -> /g, " \u2192 ") // →
    .replace(/ => /g, " \u21D2 "); // ⇒
}

// ── Procedure renderer ─────────────────────────────────────────────────────────
function ProcedureSteps({ text }: { text: string }) {
  const lines = sanitiseText(text).split(/\n/).map(s => s.trim()).filter(Boolean);
  return (
    <div className="space-y-2.5">
      {lines.map((line, i) => {
        const match = line.match(/^(\d+)\.\s*(.*)/);
        if (match) {
          return (
            <div key={i} className="flex gap-3">
              <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold">{match[1]}</div>
              <p className="text-sm leading-relaxed pt-0.5 break-words min-w-0 flex-1">{match[2]}</p>
            </div>
          );
        }
        return <p key={i} className="text-sm leading-relaxed break-words">{line}</p>;
      })}
    </div>
  );
}

// ── Collapsible top-level section block ────────────────────────────────────────
function SectionBlock({
  num, icon, title, badge, description, children, defaultOpen = true, id,
}: {
  num: number; icon: React.ReactNode; title: string;
  badge?: React.ReactNode; description?: string;
  children: React.ReactNode; defaultOpen?: boolean; id?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div id={id} className="rounded-xl border bg-white dark:bg-card shadow-sm overflow-hidden scroll-mt-4">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 px-5 py-4 hover:bg-slate-50 dark:hover:bg-muted/30 dark:bg-muted/30 transition-colors text-left"
      >
        <div className="flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold shrink-0">
          {num}
        </div>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {icon}
          <h2 className="text-base font-semibold truncate">{title}</h2>
          {badge}
        </div>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open && (
        <div className="border-t px-5 pb-5 pt-4 animate-in fade-in duration-150">
          {description && (
            <p className="text-sm text-muted-foreground mb-4">{description}</p>
          )}
          {children}
        </div>
      )}
    </div>
  );
}

// ── SOP accent colours ─────────────────────────────────────────────────────────
const SOP_ACCENTS = [
  { ring: "ring-blue-400",   icon: "bg-blue-100 text-blue-600",   header: "bg-blue-600"   },
  { ring: "ring-violet-400", icon: "bg-violet-100 text-violet-600", header: "bg-violet-700" },
  { ring: "ring-emerald-400",icon: "bg-emerald-100 text-emerald-600", header: "bg-emerald-700" },
  { ring: "ring-amber-400",  icon: "bg-amber-100 text-amber-600", header: "bg-amber-600"   },
  { ring: "ring-rose-400",   icon: "bg-rose-100 text-rose-600",   header: "bg-rose-600"    },
  { ring: "ring-cyan-400",   icon: "bg-cyan-100 text-cyan-600",   header: "bg-cyan-600"    },
  { ring: "ring-indigo-400", icon: "bg-indigo-100 text-indigo-600", header: "bg-indigo-700" },
  { ring: "ring-teal-400",   icon: "bg-teal-100 text-teal-600",   header: "bg-teal-700"    },
];

function SopDetailPanel({ sop, idx, total, accent, onClose }: {
  sop: any; idx: number; total: number;
  accent: typeof SOP_ACCENTS[number];
  onClose: () => void;
}) {
  const label = `SOP ${String(idx + 1).padStart(2, "0")}`;
  return (
    <div className="rounded-xl border shadow-md overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
      <div className={cn("text-white px-6 py-4 flex items-start justify-between gap-4", accent.header)}>
        <div className="min-w-0">
          <p className="text-xs text-white/60 font-semibold uppercase tracking-widest mb-1">{label} · {idx + 1} of {total}</p>
          <h3 className="text-base font-bold leading-snug break-words">{sanitiseText(sop.stepName)}</h3>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button size="sm" variant="outline" className="bg-white dark:bg-card/10 border-white/20 text-white hover:bg-white dark:bg-card/20 h-8 gap-1.5"
            onClick={() => printEnableSop(sop, idx, total)}>
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </Button>
          <button onClick={onClose}
            className="w-7 h-7 rounded-full bg-white dark:bg-card/10 hover:bg-white dark:bg-card/20 flex items-center justify-center transition-colors">
            <span className="text-sm font-bold leading-none">×</span>
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-card px-6 py-5 space-y-5">
        {sop.purpose && (
          <div className="p-4 bg-slate-50 dark:bg-muted/30 border rounded-lg">
            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-2">Purpose</p>
            <p className="text-sm leading-relaxed break-words">{sanitiseText(sop.purpose)}</p>
          </div>
        )}
        {(sop.trigger || sop.scope) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {sop.trigger && (
              <div className="p-3 rounded-lg border bg-muted/20">
                <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">This step starts when</p>
                <p className="text-sm leading-relaxed break-words">{sanitiseText(sop.trigger)}</p>
              </div>
            )}
            {sop.scope && (
              <div className="p-3 rounded-lg border bg-muted/20">
                <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">Scope</p>
                <p className="text-sm leading-relaxed break-words">{sanitiseText(sop.scope)}</p>
              </div>
            )}
          </div>
        )}
        {sop.rolesAndResponsibilities && (
          <div>
            <div className="flex items-center gap-2 mb-2">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
              <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Roles &amp; Responsibilities</p>
            </div>
            <div className="pl-5"><MarkdownContent content={sanitiseText(sop.rolesAndResponsibilities)} /></div>
          </div>
        )}
        {sop.requiredInputs && (
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">Required Before Starting</p>
            <p className="text-sm text-muted-foreground leading-relaxed break-words">{sanitiseText(sop.requiredInputs)}</p>
          </div>
        )}
        {sop.procedure && <div className="border-t" />}
        {sop.procedure && (
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-3">Step-by-Step Procedure</p>
            <ProcedureSteps text={sop.procedure} />
          </div>
        )}
        {(sop.qualityChecks || sop.escalationPath) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {sop.qualityChecks && (
              <div className="p-3.5 bg-green-50 dark:bg-green-500/10 border border-green-100 dark:border-green-500/20 rounded-lg">
                <div className="flex items-center gap-1.5 mb-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                  <p className="text-[11px] font-bold uppercase tracking-widest text-green-700 dark:text-green-400">Quality Checks</p>
                </div>
                <p className="text-sm text-green-800 dark:text-green-300 leading-relaxed break-words">{sanitiseText(sop.qualityChecks)}</p>
              </div>
            )}
            {sop.escalationPath && (
              <div className="p-3.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 rounded-lg">
                <div className="flex items-center gap-1.5 mb-2">
                  <TriangleAlert className="h-3.5 w-3.5 text-amber-600" />
                  <p className="text-[11px] font-bold uppercase tracking-widest text-amber-700 dark:text-amber-400">Escalation</p>
                </div>
                <p className="text-sm text-amber-800 dark:text-amber-300 leading-relaxed break-words">{sanitiseText(sop.escalationPath)}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SopGrid({ sops }: { sops: any[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const toggle = (i: number) => setSelected(prev => prev === i ? null : i);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {sops.map((sop, i) => {
          const accent = SOP_ACCENTS[i % SOP_ACCENTS.length];
          const isSelected = selected === i;
          const label = `SOP ${String(i + 1).padStart(2, "0")}`;
          const raw = sanitiseText(sop.purpose ?? sop.scope ?? "");
          const preview = raw.length > 120 ? raw.slice(0, 117) + "…" : raw;
          return (
            <button
              key={sop.id ?? i}
              onClick={() => toggle(i)}
              className={cn(
                "text-left rounded-xl border p-4 transition-all hover:shadow-md group",
                isSelected ? `ring-2 shadow-md ${accent.ring} bg-white dark:bg-card` : "bg-white dark:bg-card hover:border-slate-300 dark:border-slate-600"
              )}
            >
              <div className="flex items-start justify-between mb-3">
                <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", accent.icon)}>
                  <FileText className="h-5 w-5" />
                </div>
                <span className={cn(
                  "text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full",
                  isSelected ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                )}>{label}</span>
              </div>
              <p className="font-semibold text-sm leading-snug mb-2 group-hover:text-primary transition-colors break-words">
                {sanitiseText(sop.stepName)}
              </p>
              {preview && (
                <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">{preview}</p>
              )}
              <div className={cn(
                "mt-3 flex items-center gap-1 text-xs font-semibold transition-colors",
                isSelected ? "text-primary" : "text-muted-foreground"
              )}>
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", isSelected && "rotate-180")} />
                {isSelected ? "Close" : "View procedure"}
              </div>
            </button>
          );
        })}
      </div>
      {selected !== null && (
        <SopDetailPanel
          sop={sops[selected]}
          idx={selected}
          total={sops.length}
          accent={SOP_ACCENTS[selected % SOP_ACCENTS.length]}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

// ── Governance helpers ─────────────────────────────────────────────────────────
function parseKpis(raw: string): string[] {
  return raw.split(/\||\n/).map(s => sanitiseText(s.trim())).filter(Boolean);
}

function parseEscalationLevels(raw: string): { level: string; detail: string }[] {
  const levelRegex = /Level\s+(\d+)[:\s]+([^]*?)(?=Level\s+\d+|$)/gi;
  const results: { level: string; detail: string }[] = [];
  let match;
  while ((match = levelRegex.exec(raw)) !== null) {
    results.push({ level: `Level ${match[1]}`, detail: sanitiseText(match[2].trim()) });
  }
  if (results.length > 0) return results;
  return raw.split(/\.\s+(?=[A-Z])/).filter(Boolean).map((s, i) => ({
    level: `Step ${i + 1}`,
    detail: sanitiseText(s.trim()),
  }));
}

function parseCheckpointItems(raw: string): string[] {
  if (!raw) return [];
  // Try newline-based numbered list first
  const byLine = raw.split(/\n/).map(s => s.trim()).filter(Boolean);
  const numberedLines = byLine.filter(l => /^\d+[.)]\s/.test(l));
  if (numberedLines.length > 1) {
    return numberedLines.map(l => sanitiseText(l.replace(/^\d+[.)]\s+/, "").trim()));
  }
  // Inline numbered pattern: split on ". N) " or ". N. "
  const parts = raw.split(/\.\s+(?=\d+[.)]\s)/).map(s => sanitiseText(s.replace(/^\d+[.)]\s+/, "").trim())).filter(Boolean);
  if (parts.length > 1) return parts;
  // Try splitting on "; " as fallback
  const bySemi = raw.split(/;\s+(?=[A-Z])/).map(s => sanitiseText(s.trim())).filter(Boolean);
  if (bySemi.length > 1) return bySemi;
  return [sanitiseText(raw.trim())];
}

// ── Shared expandable info card ────────────────────────────────────────────────
function InfoCard({
  icon, iconBg, title, summary, isOpen, onClick, children,
}: {
  icon: React.ReactNode; iconBg: string;
  title: string; summary: string;
  isOpen: boolean; onClick: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <button
        onClick={onClick}
        className={cn(
          "w-full text-left rounded-xl border p-4 transition-all hover:shadow-md bg-white dark:bg-card",
          isOpen ? "ring-2 ring-primary/25 border-primary/30 shadow-md" : "hover:border-slate-300 dark:border-slate-600"
        )}
      >
        <div className="flex items-start gap-3">
          <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", iconBg)}>
            {icon}
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm mb-0.5">{title}</p>
            <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">{summary}</p>
          </div>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground mt-1 shrink-0 transition-transform duration-200", isOpen && "rotate-180")} />
        </div>
        <div className={cn("mt-3 text-xs font-semibold flex items-center gap-1 transition-colors",
          isOpen ? "text-primary" : "text-muted-foreground")}>
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", isOpen && "rotate-180")} />
          {isOpen ? "Collapse" : "View details"}
        </div>
      </button>
      {isOpen && children && (
        <div className="mt-2 rounded-xl border bg-white dark:bg-card shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          {children}
        </div>
      )}
    </div>
  );
}

// ── Governance sub-panels ──────────────────────────────────────────────────────
const FREQ_STYLES: Record<string, { pill: string }> = {
  Daily:     { pill: "bg-blue-100 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-500/30"   },
  Weekly:    { pill: "bg-violet-100 text-violet-700 border-violet-200" },
  Monthly:   { pill: "bg-amber-100 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30"   },
  Quarterly: { pill: "bg-emerald-100 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30" },
};

const ESCALATION_STYLES = [
  { border: "border-l-blue-400",   bg: "bg-blue-50 dark:bg-blue-500/10",   badge: "bg-blue-100 text-blue-700 dark:text-blue-400"   },
  { border: "border-l-amber-400",  bg: "bg-amber-50 dark:bg-amber-500/10",  badge: "bg-amber-100 text-amber-700 dark:text-amber-400"  },
  { border: "border-l-orange-400", bg: "bg-orange-50 dark:bg-orange-500/10", badge: "bg-orange-100 text-orange-700 dark:text-orange-400" },
  { border: "border-l-red-400",    bg: "bg-red-50 dark:bg-red-500/10",    badge: "bg-red-100 text-red-700 dark:text-red-400"     },
];

function ReviewSchedulePanel({ raw }: { raw: string }) {
  const entries = sanitiseText(raw).split(/\.\s+(?=[A-Z])/).filter(Boolean).map(line => {
    const colonIdx = line.indexOf(":");
    const freq = colonIdx > -1 ? line.substring(0, colonIdx).trim() : "";
    const detail = colonIdx > -1 ? line.substring(colonIdx + 1).trim() : line;
    return { freq, detail };
  });
  return (
    <div className="p-5 space-y-3">
      {entries.map(({ freq, detail }, i) => {
        const s = FREQ_STYLES[freq];
        return (
          <div key={i} className="flex items-start gap-3 p-3.5 border rounded-lg bg-slate-50 dark:bg-muted/30">
            {freq && s ? (
              <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full border shrink-0 mt-0.5", s.pill)}>{freq}</span>
            ) : (
              <span className="w-2 h-2 rounded-full bg-slate-400 mt-2 shrink-0" />
            )}
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed break-words min-w-0 flex-1">{detail}</p>
          </div>
        );
      })}
    </div>
  );
}

function KpiPanel({ raw }: { raw: string }) {
  const kpis = parseKpis(raw);
  return (
    <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
      {kpis.map((kpi, i) => (
        <div key={i} className="flex items-start gap-2.5 p-3.5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20 rounded-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed break-words min-w-0 flex-1">{kpi}</p>
        </div>
      ))}
    </div>
  );
}

function EscalationPanel({ raw }: { raw: string }) {
  const levels = parseEscalationLevels(raw);
  return (
    <div className="p-5 space-y-2">
      {levels.map(({ level, detail }, i) => {
        const s = ESCALATION_STYLES[i] ?? { border: "border-l-slate-400", bg: "bg-slate-50 dark:bg-muted/30", badge: "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300" };
        return (
          <div key={i} className={cn("flex items-start gap-3 pl-4 pr-4 py-3 border-l-4 rounded-r-lg", s.border, s.bg)}>
            <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full shrink-0 mt-0.5 whitespace-nowrap", s.badge)}>{level}</span>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed break-words min-w-0 flex-1">{detail}</p>
          </div>
        );
      })}
    </div>
  );
}

function MilestonesPanel({ governance }: { governance: any }) {
  const tiers = [
    { label: "30 Days", value: governance.day30Checkpoints, topBorder: "border-t-blue-400",   badge: "bg-blue-100 text-blue-700 dark:text-blue-400",    num: "bg-blue-200 text-blue-800 dark:text-blue-300"   },
    { label: "60 Days", value: governance.day60Checkpoints, topBorder: "border-t-violet-400", badge: "bg-violet-100 text-violet-700", num: "bg-violet-200 text-violet-800" },
    { label: "90 Days", value: governance.day90Checkpoints, topBorder: "border-t-emerald-400",badge: "bg-emerald-100 text-emerald-700 dark:text-emerald-400",num: "bg-emerald-200 text-emerald-800 dark:text-emerald-300"},
  ];
  return (
    <div className="p-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {tiers.map(({ label, value, topBorder, badge, num }) => (
          <div key={label} className={cn("rounded-xl border-t-4 border shadow-sm overflow-hidden min-w-0", topBorder)}>
            <div className="px-4 pt-3 pb-2 border-b bg-slate-50 dark:bg-muted/30">
              <span className={cn("text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full", badge)}>{label}</span>
            </div>
            <div className="px-4 py-4">
              {value ? (
                <ul className="space-y-3">
                  {parseCheckpointItems(value).map((item, j) => (
                    <li key={j} className="flex items-start gap-2 min-w-0">
                      <span className={cn("shrink-0 w-5 h-5 rounded-full text-xs flex items-center justify-center font-semibold mt-0.5", num)}>{j + 1}</span>
                      <span className="text-sm leading-relaxed text-slate-600 break-words min-w-0 flex-1">{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground italic">Not yet defined</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function GovernanceSummary({ governance }: { governance: any }) {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (key: string) => setOpen(prev => prev === key ? null : key);

  const hasMilestones = governance.day30Checkpoints || governance.day60Checkpoints || governance.day90Checkpoints;

  const cadenceCount = governance.reviewCadence
    ? governance.reviewCadence.split(/\.\s+(?=[A-Z])/).filter(Boolean).length
    : 0;
  const kpiCount = governance.kpis ? parseKpis(governance.kpis).length : 0;
  const escCount = governance.escalationRoutes ? parseEscalationLevels(governance.escalationRoutes).length : 0;

  return (
    <div className="space-y-5">
      {/* Process Owner */}
      {governance.processOwner && (
        <div className="flex items-start gap-4 p-4 bg-slate-900 text-white rounded-xl shadow">
          <div className="w-11 h-11 rounded-full bg-white dark:bg-card/10 flex items-center justify-center shrink-0">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-slate-400 uppercase tracking-widest font-semibold mb-0.5">Process Owner</p>
            <p className="font-semibold text-sm leading-snug break-words">{sanitiseText(governance.processOwner)}</p>
          </div>
        </div>
      )}

      {/* 5C — Owner Assignments */}
      {governance.ownerAssignments && (() => {
        let assignments: Record<string, string> = {};
        try { assignments = JSON.parse(governance.ownerAssignments); } catch { return null; }
        const entries = Object.entries(assignments).filter(([, v]) => v);
        if (entries.length === 0) return null;
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {entries.map(([role, name]) => (
              <div key={role} className="flex items-center gap-3 p-3 border rounded-lg bg-muted/20">
                <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-muted/50 flex items-center justify-center flex-shrink-0">
                  <UserCheck className="h-4 w-4 text-slate-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{role}</p>
                  <p className="text-sm font-medium truncate">{name}</p>
                </div>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Governance Structure */}
      {governance.governanceStructure && (
        <InfoCard
          icon={<Layers className="h-5 w-5" />}
          iconBg="bg-indigo-100 text-indigo-600"
          title="Governance Structure"
          summary={sanitiseText(governance.governanceStructure.length > 120
            ? governance.governanceStructure.slice(0, 117) + "…"
            : governance.governanceStructure)}
          isOpen={open === "structure"}
          onClick={() => toggle("structure")}
        >
          <div className="p-5">
            <MarkdownContent content={sanitiseText(governance.governanceStructure)} />
          </div>
        </InfoCard>
      )}

      {/* 3-col card row */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {governance.reviewCadence && (
            <InfoCard
              icon={<Calendar className="h-5 w-5" />}
              iconBg="bg-blue-100 text-blue-600"
              title="Review Schedule"
              summary={`${cadenceCount} review cadence${cadenceCount !== 1 ? "s" : ""} — daily, weekly and monthly check-ins`}
              isOpen={open === "cadence"}
              onClick={() => toggle("cadence")}
            />
          )}
          {governance.kpis && (
            <InfoCard
              icon={<Target className="h-5 w-5" />}
              iconBg="bg-emerald-100 text-emerald-600"
              title="KPIs to Track"
              summary={`${kpiCount} key performance indicator${kpiCount !== 1 ? "s" : ""} to measure process health`}
              isOpen={open === "kpis"}
              onClick={() => toggle("kpis")}
            />
          )}
          {governance.escalationRoutes && (
            <InfoCard
              icon={<ArrowUp className="h-5 w-5" />}
              iconBg="bg-rose-100 text-rose-600"
              title="Escalation Routes"
              summary={`${escCount}-level escalation path — who to contact when issues arise`}
              isOpen={open === "escalation"}
              onClick={() => toggle("escalation")}
            />
          )}
        </div>

        {/* Full-width expanded panels */}
        {open === "cadence" && governance.reviewCadence && (
          <div className="rounded-xl border bg-white dark:bg-card shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
            <div className="flex items-center justify-between px-5 py-3 border-b bg-blue-50 dark:bg-blue-500/10">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-blue-600" />
                <p className="font-semibold text-sm text-blue-900 dark:text-blue-200">Review Schedule</p>
              </div>
              <button onClick={() => setOpen(null)} className="w-6 h-6 rounded-full bg-blue-100 hover:bg-blue-200 flex items-center justify-center transition-colors text-blue-700 dark:text-blue-400 font-bold text-sm">×</button>
            </div>
            <ReviewSchedulePanel raw={governance.reviewCadence} />
          </div>
        )}
        {open === "kpis" && governance.kpis && (
          <div className="rounded-xl border bg-white dark:bg-card shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
            <div className="flex items-center justify-between px-5 py-3 border-b bg-emerald-50 dark:bg-emerald-500/10">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-emerald-600" />
                <p className="font-semibold text-sm text-emerald-900">KPIs to Track</p>
              </div>
              <button onClick={() => setOpen(null)} className="w-6 h-6 rounded-full bg-emerald-100 hover:bg-emerald-200 flex items-center justify-center transition-colors text-emerald-700 dark:text-emerald-400 font-bold text-sm">×</button>
            </div>
            <KpiPanel raw={governance.kpis} />
          </div>
        )}
        {open === "escalation" && governance.escalationRoutes && (
          <div className="rounded-xl border bg-white dark:bg-card shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
            <div className="flex items-center justify-between px-5 py-3 border-b bg-rose-50 dark:bg-rose-500/10">
              <div className="flex items-center gap-2">
                <ArrowUp className="h-4 w-4 text-rose-600" />
                <p className="font-semibold text-sm text-rose-900">Escalation Routes</p>
              </div>
              <button onClick={() => setOpen(null)} className="w-6 h-6 rounded-full bg-rose-100 hover:bg-rose-200 flex items-center justify-center transition-colors text-rose-700 font-bold text-sm">×</button>
            </div>
            <EscalationPanel raw={governance.escalationRoutes} />
          </div>
        )}
      </div>

      {/* Review Milestones */}
      {hasMilestones && (
        <InfoCard
          icon={<Clock className="h-5 w-5" />}
          iconBg="bg-amber-100 text-amber-600"
          title="Review Milestones"
          summary="30-, 60- and 90-day checkpoints to measure adoption and embed the new process"
          isOpen={open === "milestones"}
          onClick={() => toggle("milestones")}
        >
          <MilestonesPanel governance={governance} />
        </InfoCard>
      )}
    </div>
  );
}

// ── Training card grid ─────────────────────────────────────────────────────────
const TRAINING_ACCENTS = [
  { ring: "ring-sky-400",    icon: "bg-sky-100 text-sky-600",       header: "bg-sky-700"     },
  { ring: "ring-violet-400", icon: "bg-violet-100 text-violet-600", header: "bg-violet-700"  },
  { ring: "ring-teal-400",   icon: "bg-teal-100 text-teal-600",     header: "bg-teal-700"    },
  { ring: "ring-amber-400",  icon: "bg-amber-100 text-amber-600",   header: "bg-amber-600"   },
  { ring: "ring-rose-400",   icon: "bg-rose-100 text-rose-600",     header: "bg-rose-600"    },
  { ring: "ring-indigo-400", icon: "bg-indigo-100 text-indigo-600", header: "bg-indigo-700"  },
];

const TYPE_LABELS: Record<string, string> = {
  quick_reference: "Quick Reference",
  facilitator_guide: "Facilitator Guide",
  e_learning: "E-Learning",
  "e-learning": "E-Learning",
};

function TrainingDetailPanel({ material, idx, total, accent, onClose }: {
  material: any; idx: number; total: number;
  accent: typeof TRAINING_ACCENTS[number];
  onClose: () => void;
}) {
  const typeLabel = TYPE_LABELS[material.type] ?? material.type;
  return (
    <div className="rounded-xl border shadow-md overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
      <div className={cn("text-white px-6 py-4 flex items-start justify-between gap-4", accent.header)}>
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs text-white/60 font-semibold uppercase tracking-widest">{typeLabel}</span>
            {material.role && <span className="text-xs bg-white dark:bg-card/15 px-2 py-0.5 rounded-full">{material.role}</span>}
          </div>
          <h3 className="text-base font-bold leading-snug break-words">{sanitiseText(material.title)}</h3>
        </div>
        <button onClick={onClose}
          className="w-7 h-7 rounded-full bg-white dark:bg-card/10 hover:bg-white dark:bg-card/20 flex items-center justify-center transition-colors shrink-0">
          <span className="text-sm font-bold leading-none">×</span>
        </button>
      </div>
      <div className="bg-white dark:bg-card px-6 py-5">
        {material.content
          ? <MarkdownContent content={material.content} />
          : <p className="text-sm text-muted-foreground italic">No content available.</p>
        }
      </div>
    </div>
  );
}

function TrainingGrid({ materials }: { materials: any[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const toggle = (i: number) => setSelected(prev => prev === i ? null : i);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {materials.map((m, i) => {
          const accent = TRAINING_ACCENTS[i % TRAINING_ACCENTS.length];
          const isSelected = selected === i;
          const typeLabel = TYPE_LABELS[m.type] ?? m.type;
          const raw = sanitiseText(m.content?.replace(/[#*`]/g, "") ?? "");
          const preview = raw.length > 120 ? raw.slice(0, 117) + "…" : raw;
          return (
            <button
              key={m.id ?? i}
              onClick={() => toggle(i)}
              className={cn(
                "text-left rounded-xl border p-4 transition-all hover:shadow-md group bg-white dark:bg-card",
                isSelected ? `ring-2 shadow-md ${accent.ring}` : "hover:border-slate-300 dark:border-slate-600"
              )}
            >
              <div className="flex items-start justify-between mb-3">
                <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", accent.icon)}>
                  <BookOpen className="h-5 w-5" />
                </div>
                <span className={cn(
                  "text-[11px] font-bold px-2 py-0.5 rounded-full border",
                  isSelected ? "bg-primary/10 text-primary border-primary/20" : "bg-muted text-muted-foreground border-transparent"
                )}>{typeLabel}</span>
              </div>
              <p className="font-semibold text-sm leading-snug mb-1.5 group-hover:text-primary transition-colors break-words">{sanitiseText(m.title)}</p>
              {m.role && <p className="text-[11px] text-muted-foreground font-medium mb-2">Role: {m.role}</p>}
              {preview && <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">{preview}</p>}
              <div className={cn("mt-3 flex items-center gap-1 text-xs font-semibold transition-colors",
                isSelected ? "text-primary" : "text-muted-foreground")}>
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", isSelected && "rotate-180")} />
                {isSelected ? "Close" : "Open module"}
              </div>
            </button>
          );
        })}
      </div>
      {selected !== null && (
        <TrainingDetailPanel
          material={materials[selected]}
          idx={selected}
          total={materials.length}
          accent={TRAINING_ACCENTS[selected % TRAINING_ACCENTS.length]}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────
const CLIENT_ROLES = ["client", "client_owner", "client_viewer"];

export default function PortalEnablePage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token, user } = useAuth();
  const { toast } = useToast();
  const isClient = CLIENT_ROLES.includes(user?.role ?? "");

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const { start: genStart, finish: genFinish, isActive: genActive, subscribe: genSubscribe } = useGeneration();
  const genKey = `portal:${engId}:enable`;
  const generating = genActive(genKey);
  const [selectedApproach, setSelectedApproach] = useState<ApproachType | null>(null);
  const [clientPreference, setClientPreference] = useState<ApproachType | null>(null);
  const [generatedWithApproach, setGeneratedWithApproach] = useState<ApproachType | null>(null);
  const [savingApproach, setSavingApproach] = useState(false);
  const [savingRecommend, setSavingRecommend] = useState(false);

  const load = async () => {
    try {
      const d = await apiFetch<any>(`/enable/${engId}`, token);
      setData(d);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);

  useEffect(() => {
    if (genActive(genKey)) return genSubscribe(genKey, load);
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    apiFetch<any>(`/design/${engId}/selected-approach`, token)
      .then(r => {
        if (r?.selectedApproach) setSelectedApproach(r.selectedApproach as ApproachType);
        if (r?.clientApproachPreference) setClientPreference(r.clientApproachPreference as ApproachType);
        if (r?.enableGeneratedWithApproach) setGeneratedWithApproach(r.enableGeneratedWithApproach as ApproachType);
      })
      .catch(() => {});
  }, [engId, token]);

  const selectApproach = async (approach: ApproachType) => {
    setSavingApproach(true);
    try {
      await apiFetch(`/design/${engId}/selected-approach`, token, {
        method: "PATCH",
        body: JSON.stringify({ selectedApproach: approach }),
      });
      setSelectedApproach(approach);
    } catch (err: any) {
      toast({ title: "Failed to save approach", description: err.message, variant: "destructive" });
    } finally { setSavingApproach(false); }
  };

  const recommendApproach = async (approach: ApproachType) => {
    setSavingRecommend(true);
    try {
      await apiFetch(`/design/${engId}/client-approach-preference`, token, {
        method: "PATCH",
        body: JSON.stringify({ clientApproachPreference: approach }),
      });
      setClientPreference(approach);
      toast({ title: "Recommendation saved", description: "Your consultant will see your preferred approach." });
    } catch (err: any) {
      toast({ title: "Failed to save recommendation", description: err.message, variant: "destructive" });
    } finally { setSavingRecommend(false); }
  };

  const generateContent = async () => {
    genStart(genKey, "enable", "Enablement Pack");
    try {
      await apiFetch(`/enable/${engId}/generate`, token, { method: "POST" });
      toast({ title: "Enablement pack created", description: "SOPs, governance framework and training materials are ready." });
      setGeneratedWithApproach(selectedApproach);
      await load();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { genFinish(genKey); }
  };

  const sops = data?.sops ?? [];
  const governance = data?.governance;
  const training = data?.trainingMaterials ?? [];
  const clientTraining = training.filter((m: any) => m.audience !== "consultant");
  const [changePlan, setChangePlan] = useState<any>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ orientation: "p", unit: "mm", format: "a4" });
      const w = doc.internal.pageSize.getWidth();
      let y = 20;
      const line = (txt: string, size = 10, bold = false, extra = 6) => {
        doc.setFontSize(size); doc.setFont("helvetica", bold ? "bold" : "normal");
        const lines = doc.splitTextToSize(txt, w - 30);
        doc.text(lines, 15, y); y += lines.length * (size * 0.45) + extra;
        if (y > 270) { doc.addPage(); y = 20; }
      };
      line("Phase 6: Enable — Enablement Pack", 18, true, 8);
      const sops = data?.sops ?? [];
      const training = data?.training ?? [];
      if (sops.length > 0) {
        line("Standard Operating Procedures", 13, true, 4);
        sops.slice(0, 10).forEach((s: any) => { line(`${s.title ?? "SOP"}`, 11, true, 2); if (s.content) line(s.content.slice(0, 400), 9, false, 4); });
      }
      if (training.length > 0) {
        line("Training Materials", 13, true, 4);
        training.slice(0, 5).forEach((t: any) => { line(`${t.title ?? "Training"}`, 11, true, 2); if (t.content) line(t.content.slice(0, 400), 9, false, 4); });
      }
      doc.save("enablement-pack.pdf");
      toast({ title: "PDF downloaded" });
    } catch (err: any) {
      toast({ title: "PDF export failed", description: err.message, variant: "destructive" });
    } finally { setExportingPdf(false); }
  };
  useEffect(() => {
    apiFetch<any>(`/enable/${engId}/change-management`, token)
      .then(d => { if (d?.planContent) setChangePlan(d); })
      .catch(() => {});
  }, [engId, token]);
  const hasContent = sops.length > 0 || governance || training.length > 0;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="enable">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  let sectionNum = 0;

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="enable">
      <div className="space-y-5">
        <StalenessAlert engagementId={engId} phase="enable" />
        <PhaseGuide phaseKey="enable" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 6: Enable</h1>
            <p className="text-muted-foreground mt-1">
              Your team enablement pack — procedures, governance framework and training materials to support the new ways of working.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {hasContent && (
              <Button variant="outline" className="gap-2" onClick={handleExportPdf} disabled={exportingPdf}>
                <Download className="h-4 w-4" />
                {exportingPdf ? "Exporting…" : "Download PDF"}
              </Button>
            )}
            {!isClient && (
              <Button onClick={generateContent} disabled={generating}>
                <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
                {generating ? "Generating pack…" : hasContent ? "Regenerate" : "Generate Enablement Pack"}
              </Button>
            )}
          </div>
        </div>

        {/* ── Programme Approach ── */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-0.5">Programme Approach</p>
          {generatedWithApproach && selectedApproach && generatedWithApproach !== selectedApproach && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
              <TriangleAlert className="h-4 w-4 mt-0.5 shrink-0" />
              <p>Your enablement pack (SOPs, governance, training) was generated using the <strong className="capitalize">{generatedWithApproach}</strong> approach, but <strong className="capitalize">{selectedApproach}</strong> is now selected. Ask your consultant to regenerate the pack to align with the updated approach.</p>
            </div>
          )}
          <ProgrammeApproach
            phase="enable"
            selectedApproach={selectedApproach}
            onSelect={isClient ? undefined : selectApproach}
            onRecommend={isClient ? recommendApproach : undefined}
            clientPreference={clientPreference}
            saving={savingApproach || generating}
            savingRecommend={savingRecommend}
          />
        </div>

        {!hasContent ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p className="font-semibold text-lg mb-2">Your enablement materials are being prepared</p>
              <p className="text-sm max-w-md mx-auto">
                Your Standard Operating Procedures, governance framework, and training materials will appear here once your consultant has generated them in the Enable phase. These give your team everything they need to work in the new way.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            <AiDraftBanner clientFacing />
            <PageSectionNav sections={[
              { id: "enable-sops", label: "SOPs" },
              { id: "enable-governance", label: "Governance" },
              { id: "enable-training", label: "Training" },
              ...(changePlan ? [{ id: "enable-comms-plan", label: "Communication Plan" }] : []),
              { id: "enable-traceability", label: "Traceability" },
            ]} />

            {/* 1. SOPs */}
            {sops.length > 0 && (
              <SectionBlock
                id="enable-sops"
                num={++sectionNum}
                icon={<Layers className="h-4 w-4 text-slate-500" />}
                title="Standard Operating Procedures"
                badge={<Badge variant="outline" className="text-xs ml-1">{sops.length} procedure{sops.length !== 1 ? "s" : ""}</Badge>}
                description="Each card shows what the procedure covers. Click any card to expand the full step-by-step instructions inline."
              >
                <div className="flex justify-end mb-3">
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => printAllEnableSops(sops)}>
                    <Printer className="h-3.5 w-3.5" />
                    Print All SOPs
                  </Button>
                </div>
                <SopGrid sops={sops} />
              </SectionBlock>
            )}

            {/* 2. Governance */}
            {governance && (
              <SectionBlock
                id="enable-governance"
                num={++sectionNum}
                icon={<Shield className="h-4 w-4 text-slate-500" />}
                title="Governance Framework"
                description="How the process will be owned, monitored and managed. Click any card to expand the full detail."
              >
                <GovernanceSummary governance={governance} />
              </SectionBlock>
            )}

            {/* 3. Training */}
            {training.length > 0 && (
              <SectionBlock
                id="enable-training"
                num={++sectionNum}
                icon={<BookOpen className="h-4 w-4 text-slate-500" />}
                title="Training Materials"
                badge={<Badge variant="outline" className="text-xs ml-1">{training.length} module{training.length !== 1 ? "s" : ""}</Badge>}
                description="Each card shows the role and format. Click to open the full module inline."
              >
                <div className="flex justify-end mb-3">
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 text-xs"
                    onClick={() => printTrainingMaterials(clientTraining.length > 0 ? clientTraining : training)}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Export Training PDF
                  </Button>
                </div>
                <TrainingGrid materials={clientTraining.length > 0 ? clientTraining : training} />
              </SectionBlock>
            )}

            {/* Communication Plan (Part 5D) */}
            {changePlan?.planContent && (
              <SectionBlock
                id="enable-comms-plan"
                num={++sectionNum}
                icon={<Users className="h-4 w-4 text-slate-500" />}
                title="Communication Plan"
                description="How the programme changes will be communicated to your team — key messages, sequence, and what to expect."
              >
                <div className="rounded-lg border bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/20 p-4 mb-4">
                  <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wide mb-1">From your consultant team</p>
                  <p className="text-xs text-blue-600 dark:text-blue-300">This plan explains how changes will be communicated across your organisation. If you have questions about the approach, please contact your consultant.</p>
                </div>
                <div className="prose prose-sm dark:prose-invert max-w-none
                  prose-headings:font-semibold prose-headings:tracking-tight
                  prose-h1:text-lg prose-h2:text-base prose-h3:text-sm
                  prose-p:leading-relaxed prose-p:text-foreground
                  prose-strong:font-semibold prose-li:leading-relaxed">
                  <MarkdownContent content={changePlan.planContent} />
                </div>
              </SectionBlock>
            )}

            {/* Traceability */}
            <div id="enable-traceability" className="scroll-mt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <GitMerge className="h-4 w-4 text-indigo-500" /> Traceability
                  </CardTitle>
                  <CardDescription className="mt-0.5">
                    How each recommendation links back to a diagnosed root cause and forward to SOPs and KPI outcomes
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <TraceabilityPanel engagementId={engId} compact />
                </CardContent>
              </Card>
            </div>

          </div>
        )}
      </div>
    </PortalEngagementLayout>
  );
}
