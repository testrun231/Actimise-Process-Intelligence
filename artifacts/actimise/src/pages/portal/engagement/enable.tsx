import { useState, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { PhaseGuide } from "@/components/PhaseGuide";
import { MarkdownContent } from "@/components/MarkdownContent";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  RefreshCw, BookOpen, Shield, Layers, ChevronDown,
  Target, Users, Calendar, Clock, ArrowUp, CheckCircle2,
  Play, FileText, Download, ChevronLeft, ChevronRight,
  Printer, TriangleAlert, User
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

function ProcedureSteps({ text }: { text: string }) {
  const lines = text.split(/\n/).map(s => s.trim()).filter(Boolean);
  return (
    <div className="space-y-2.5">
      {lines.map((line, i) => {
        const match = line.match(/^(\d+)\.\s*(.*)/);
        if (match) {
          return (
            <div key={i} className="flex gap-3">
              <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold">{match[1]}</div>
              <p className="text-sm leading-relaxed pt-0.5">{match[2]}</p>
            </div>
          );
        }
        return <p key={i} className="text-sm leading-relaxed">{line}</p>;
      })}
    </div>
  );
}

// Accent colours cycling for SOP cards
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
      <style>{`
        @media print {
          body > *:not(#sop-detail-print) { display: none !important; }
          #sop-detail-print { display: block !important; position: fixed; inset: 0; background: white; padding: 2cm; }
          .sop-no-print { display: none !important; }
        }
      `}</style>

      {/* Header */}
      <div className={cn("text-white px-6 py-4 flex items-start justify-between gap-4", accent.header)}>
        <div>
          <p className="text-xs text-white/60 font-semibold uppercase tracking-widest mb-1">{label} · {idx + 1} of {total}</p>
          <h3 className="text-base font-bold leading-snug">{sop.stepName}</h3>
        </div>
        <div className="sop-no-print flex items-center gap-2 shrink-0">
          <Button size="sm" variant="outline" className="bg-white/10 border-white/20 text-white hover:bg-white/20 h-8 gap-1.5"
            onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
          <button onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors">
            <span className="text-sm font-bold leading-none">×</span>
          </button>
        </div>
      </div>

      <div id="sop-detail-print" className="bg-white px-6 py-5 space-y-5">
        {/* Purpose */}
        {sop.purpose && (
          <div className="p-4 bg-slate-50 border rounded-lg">
            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-2">Purpose</p>
            <p className="text-sm leading-relaxed">{sop.purpose}</p>
          </div>
        )}

        {/* Trigger + Scope */}
        {(sop.trigger || sop.scope) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {sop.trigger && (
              <div className="p-3 rounded-lg border bg-muted/20">
                <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">This step starts when</p>
                <p className="text-sm leading-relaxed">{sop.trigger}</p>
              </div>
            )}
            {sop.scope && (
              <div className="p-3 rounded-lg border bg-muted/20">
                <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">Scope</p>
                <p className="text-sm leading-relaxed">{sop.scope}</p>
              </div>
            )}
          </div>
        )}

        {/* Roles */}
        {sop.rolesAndResponsibilities && (
          <div>
            <div className="flex items-center gap-2 mb-2">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
              <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Roles & Responsibilities</p>
            </div>
            <p className="text-sm leading-relaxed whitespace-pre-line pl-5">{sop.rolesAndResponsibilities}</p>
          </div>
        )}

        {/* Required inputs */}
        {sop.requiredInputs && (
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">Required Before Starting</p>
            <p className="text-sm text-muted-foreground leading-relaxed">{sop.requiredInputs}</p>
          </div>
        )}

        {sop.procedure && <div className="border-t" />}

        {/* Step-by-step */}
        {sop.procedure && (
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-3">Step-by-Step Procedure</p>
            <ProcedureSteps text={sop.procedure} />
          </div>
        )}

        {/* Quality + Escalation */}
        {(sop.qualityChecks || sop.escalationPath) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {sop.qualityChecks && (
              <div className="p-3.5 bg-green-50 border border-green-100 rounded-lg">
                <div className="flex items-center gap-1.5 mb-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                  <p className="text-[11px] font-bold uppercase tracking-widest text-green-700">Quality Checks</p>
                </div>
                <p className="text-sm text-green-800 leading-relaxed">{sop.qualityChecks}</p>
              </div>
            )}
            {sop.escalationPath && (
              <div className="p-3.5 bg-amber-50 border border-amber-100 rounded-lg">
                <div className="flex items-center gap-1.5 mb-2">
                  <TriangleAlert className="h-3.5 w-3.5 text-amber-600" />
                  <p className="text-[11px] font-bold uppercase tracking-widest text-amber-700">Escalation</p>
                </div>
                <p className="text-sm text-amber-800 leading-relaxed">{sop.escalationPath}</p>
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
      {/* ── Card grid ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {sops.map((sop, i) => {
          const accent = SOP_ACCENTS[i % SOP_ACCENTS.length];
          const isSelected = selected === i;
          const label = `SOP ${String(i + 1).padStart(2, "0")}`;
          // Truncate purpose to ~120 chars for the preview
          const preview = sop.purpose
            ? (sop.purpose.length > 120 ? sop.purpose.slice(0, 117) + "…" : sop.purpose)
            : sop.scope ?? "";

          return (
            <button
              key={sop.id ?? i}
              onClick={() => toggle(i)}
              className={cn(
                "text-left rounded-xl border p-4 transition-all hover:shadow-md group",
                isSelected
                  ? `ring-2 shadow-md ${accent.ring} bg-white`
                  : "bg-white hover:border-slate-300"
              )}
            >
              {/* Icon + number */}
              <div className="flex items-start justify-between mb-3">
                <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", accent.icon)}>
                  <FileText className="h-5 w-5" />
                </div>
                <span className={cn(
                  "text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full",
                  isSelected ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                )}>
                  {label}
                </span>
              </div>

              {/* Title */}
              <p className="font-semibold text-sm leading-snug mb-2 group-hover:text-primary transition-colors">
                {sop.stepName}
              </p>

              {/* Purpose preview */}
              {preview && (
                <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">{preview}</p>
              )}

              {/* Open indicator */}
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

      {/* ── Expanded detail panel — appears below grid when a card is selected ── */}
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

function parseKpis(raw: string): string[] {
  // Split on pipe | or newline, trim, filter empty
  const parts = raw.split(/\||\n/).map(s => s.trim()).filter(Boolean);
  return parts;
}

function parseEscalationLevels(raw: string): { level: string; detail: string }[] {
  // Try to detect "Level N: ..." patterns
  const levelRegex = /Level\s+(\d+)[:\s]+([^]*?)(?=Level\s+\d+|$)/gi;
  const results: { level: string; detail: string }[] = [];
  let match;
  while ((match = levelRegex.exec(raw)) !== null) {
    results.push({ level: `Level ${match[1]}`, detail: match[2].trim() });
  }
  if (results.length > 0) return results;
  // Fallback: split on sentences starting with capital after full stop
  return raw.split(/\.\s+(?=[A-Z])/).filter(Boolean).map((s, i) => ({
    level: `Step ${i + 1}`,
    detail: s.trim(),
  }));
}

function parseCheckpointItems(raw: string): string[] {
  if (!raw) return [];
  // Split on numbered items like "1) " or "1. "
  const items = raw.split(/\d+[.)]\s+/).map(s => s.trim()).filter(Boolean);
  return items.length > 1 ? items : [raw];
}

// ─── Shared expandable info card ────────────────────────────────────────────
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
          "w-full text-left rounded-xl border p-4 transition-all hover:shadow-md bg-white",
          isOpen ? "ring-2 ring-primary/25 border-primary/30 shadow-md" : "hover:border-slate-300"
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
        <div className="mt-2 rounded-xl border bg-white shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          {children}
        </div>
      )}
    </div>
  );
}

// ─── Governance section ──────────────────────────────────────────────────────
const FREQ_STYLES: Record<string, { pill: string; dot: string }> = {
  Daily:     { pill: "bg-blue-100 text-blue-700 border-blue-200",   dot: "bg-blue-500"   },
  Weekly:    { pill: "bg-violet-100 text-violet-700 border-violet-200", dot: "bg-violet-500" },
  Monthly:   { pill: "bg-amber-100 text-amber-700 border-amber-200",   dot: "bg-amber-500"  },
  Quarterly: { pill: "bg-emerald-100 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
};

const ESCALATION_STYLES = [
  { border: "border-l-blue-400",   bg: "bg-blue-50",   badge: "bg-blue-100 text-blue-700"   },
  { border: "border-l-amber-400",  bg: "bg-amber-50",  badge: "bg-amber-100 text-amber-700"  },
  { border: "border-l-orange-400", bg: "bg-orange-50", badge: "bg-orange-100 text-orange-700" },
  { border: "border-l-red-400",    bg: "bg-red-50",    badge: "bg-red-100 text-red-700"     },
];

function ReviewSchedulePanel({ raw }: { raw: string }) {
  const entries = raw.split(/\.\s+(?=[A-Z])/).filter(Boolean).map(line => {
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
          <div key={i} className="flex items-start gap-3 p-3.5 border rounded-lg bg-slate-50">
            {freq && s ? (
              <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full border shrink-0 mt-0.5", s.pill)}>{freq}</span>
            ) : (
              <span className="w-2 h-2 rounded-full bg-slate-400 mt-2 shrink-0" />
            )}
            <p className="text-sm text-slate-700 leading-relaxed">{detail}</p>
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
        <div key={i} className="flex items-start gap-2.5 p-3.5 bg-emerald-50 border border-emerald-100 rounded-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          <p className="text-sm text-slate-700 leading-relaxed">{kpi}</p>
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
        const s = ESCALATION_STYLES[i] ?? { border: "border-l-slate-400", bg: "bg-slate-50", badge: "bg-slate-100 text-slate-700" };
        return (
          <div key={i} className={cn("flex items-start gap-3 pl-4 pr-4 py-3 border-l-4 rounded-r-lg", s.border, s.bg)}>
            <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full shrink-0 mt-0.5", s.badge)}>{level}</span>
            <p className="text-sm text-slate-700 leading-relaxed">{detail}</p>
          </div>
        );
      })}
    </div>
  );
}

function MilestonesPanel({ governance }: { governance: any }) {
  const tiers = [
    { label: "30 Days", value: governance.day30Checkpoints, topBorder: "border-t-blue-400",   badge: "bg-blue-100 text-blue-700",    num: "bg-blue-200 text-blue-800"   },
    { label: "60 Days", value: governance.day60Checkpoints, topBorder: "border-t-violet-400", badge: "bg-violet-100 text-violet-700", num: "bg-violet-200 text-violet-800" },
    { label: "90 Days", value: governance.day90Checkpoints, topBorder: "border-t-emerald-400",badge: "bg-emerald-100 text-emerald-700",num: "bg-emerald-200 text-emerald-800"},
  ];
  return (
    <div className="p-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {tiers.map(({ label, value, topBorder, badge, num }) => (
          <div key={label} className={cn("rounded-xl border-t-4 border border-b border-x shadow-sm overflow-hidden", topBorder)}>
            <div className="px-4 pt-3 pb-2">
              <span className={cn("text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full", badge)}>{label}</span>
            </div>
            <div className="px-4 pb-4">
              {value ? (
                <ul className="space-y-2 mt-1">
                  {parseCheckpointItems(value).map((item, j) => (
                    <li key={j} className="flex items-start gap-2 text-sm text-slate-600">
                      <span className={cn("shrink-0 w-5 h-5 rounded-full text-xs flex items-center justify-center font-semibold mt-0.5", num)}>{j + 1}</span>
                      <span className="leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground italic mt-2">Not yet defined</p>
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

  // Build summary snippets for card previews
  const cadenceCount = governance.reviewCadence
    ? governance.reviewCadence.split(/\.\s+(?=[A-Z])/).filter(Boolean).length
    : 0;
  const kpiCount = governance.kpis ? parseKpis(governance.kpis).length : 0;
  const escCount = governance.escalationRoutes ? parseEscalationLevels(governance.escalationRoutes).length : 0;

  return (
    <div className="space-y-5">
      {/* Process Owner — always visible, prominent */}
      {governance.processOwner && (
        <div className="flex items-center gap-4 p-4 bg-slate-900 text-white rounded-xl shadow">
          <div className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center shrink-0">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] text-slate-400 uppercase tracking-widest font-semibold mb-0.5">Process Owner</p>
            <p className="font-semibold text-sm leading-snug">{governance.processOwner}</p>
          </div>
        </div>
      )}

      {/* Governance Structure summary */}
      {governance.governanceStructure && (
        <InfoCard
          icon={<Layers className="h-5 w-5" />}
          iconBg="bg-indigo-100 text-indigo-600"
          title="Governance Structure"
          summary={governance.governanceStructure.length > 120
            ? governance.governanceStructure.slice(0, 117) + "…"
            : governance.governanceStructure}
          isOpen={open === "structure"}
          onClick={() => toggle("structure")}
        >
          <div className="p-5">
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{governance.governanceStructure}</p>
          </div>
        </InfoCard>
      )}

      {/* 3-col info card row — buttons only; expanded panel renders BELOW at full width */}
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

        {/* Full-width expanded detail — renders below the grid, not inside a column */}
        {open === "cadence" && governance.reviewCadence && (
          <div className="rounded-xl border bg-white shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
            <div className="flex items-center justify-between px-5 py-3 border-b bg-blue-50">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-blue-600" />
                <p className="font-semibold text-sm text-blue-900">Review Schedule</p>
              </div>
              <button onClick={() => setOpen(null)} className="w-6 h-6 rounded-full bg-blue-100 hover:bg-blue-200 flex items-center justify-center transition-colors text-blue-700 font-bold text-sm">×</button>
            </div>
            <ReviewSchedulePanel raw={governance.reviewCadence} />
          </div>
        )}
        {open === "kpis" && governance.kpis && (
          <div className="rounded-xl border bg-white shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
            <div className="flex items-center justify-between px-5 py-3 border-b bg-emerald-50">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-emerald-600" />
                <p className="font-semibold text-sm text-emerald-900">KPIs to Track</p>
              </div>
              <button onClick={() => setOpen(null)} className="w-6 h-6 rounded-full bg-emerald-100 hover:bg-emerald-200 flex items-center justify-center transition-colors text-emerald-700 font-bold text-sm">×</button>
            </div>
            <KpiPanel raw={governance.kpis} />
          </div>
        )}
        {open === "escalation" && governance.escalationRoutes && (
          <div className="rounded-xl border bg-white shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
            <div className="flex items-center justify-between px-5 py-3 border-b bg-rose-50">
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

      {/* Review Milestones — full-width collapsible */}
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

// ─── Training card grid (mirrors SopGrid pattern) ────────────────────────────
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
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs text-white/60 font-semibold uppercase tracking-widest">{typeLabel}</span>
            {material.role && (
              <span className="text-xs bg-white/15 px-2 py-0.5 rounded-full">{material.role}</span>
            )}
          </div>
          <h3 className="text-base font-bold leading-snug">{material.title}</h3>
        </div>
        <button onClick={onClose}
          className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors shrink-0">
          <span className="text-sm font-bold leading-none">×</span>
        </button>
      </div>
      <div className="bg-white px-6 py-5">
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
          const preview = m.content
            ? (m.content.length > 120 ? m.content.replace(/[#*`]/g, "").slice(0, 117) + "…" : m.content.replace(/[#*`]/g, ""))
            : "";
          return (
            <button
              key={m.id ?? i}
              onClick={() => toggle(i)}
              className={cn(
                "text-left rounded-xl border p-4 transition-all hover:shadow-md group bg-white",
                isSelected ? `ring-2 shadow-md ${accent.ring}` : "hover:border-slate-300"
              )}
            >
              <div className="flex items-start justify-between mb-3">
                <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", accent.icon)}>
                  <BookOpen className="h-5 w-5" />
                </div>
                <span className={cn(
                  "text-[11px] font-bold px-2 py-0.5 rounded-full border",
                  isSelected ? "bg-primary/10 text-primary border-primary/20" : "bg-muted text-muted-foreground border-transparent"
                )}>
                  {typeLabel}
                </span>
              </div>
              <p className="font-semibold text-sm leading-snug mb-1.5 group-hover:text-primary transition-colors">{m.title}</p>
              {m.role && (
                <p className="text-[11px] text-muted-foreground font-medium mb-2">Role: {m.role}</p>
              )}
              {preview && (
                <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">{preview}</p>
              )}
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
      toast({ title: "Enablement pack created", description: "SOPs, governance framework and training materials are ready." });
      await load();
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally { setGenerating(false); }
  };

  const sops = data?.sops ?? [];
  const governance = data?.governance;
  const training = data?.trainingMaterials ?? [];
  const clientTraining = training.filter((m: any) => m.audience !== "consultant");
  const otherTraining = training.filter((m: any) => m.audience === "consultant" || clientTraining.length === 0);

  const hasContent = sops.length > 0 || governance || training.length > 0;

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="enable">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="enable">
      <div className="space-y-5">
        <PhaseGuide phaseKey="enable" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Phase 6: Enable</h1>
            <p className="text-muted-foreground mt-1">
              Your team enablement pack — procedures, governance framework and training materials to support the new ways of working.
            </p>
          </div>
          <Button onClick={generateContent} disabled={generating} className="shrink-0">
            <RefreshCw className={cn("h-4 w-4 mr-2", generating && "animate-spin")} />
            {generating ? "Generating pack..." : hasContent ? "Regenerate" : "Generate Enablement Pack"}
          </Button>
        </div>

        {!hasContent ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p className="font-semibold text-lg mb-2">Enablement pack not yet created</p>
              <p className="text-sm mb-6 max-w-md mx-auto">
                Your consultant will generate your SOPs, training materials and governance framework after the Plan phase is complete.
              </p>
              <Button size="lg" onClick={generateContent} disabled={generating}>
                {generating ? "Creating enablement pack..." : "Create Enablement Pack"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            <AiDraftBanner clientFacing />

            {/* SOPs */}
            {sops.length > 0 && (
              <div>
                <div className="flex items-center gap-3 mb-1">
                  <div className="flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold shrink-0">1</div>
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-slate-500" />
                    <h2 className="text-base font-semibold">Standard Operating Procedures</h2>
                    <Badge variant="outline" className="text-xs">{sops.length} procedures</Badge>
                  </div>
                  <div className="flex-1 h-px bg-border ml-2" />
                </div>
                <p className="text-sm text-muted-foreground mb-4 pl-10">
                  Each card shows what the procedure covers. Click any card to expand the full step-by-step instructions inline.
                </p>
                <SopGrid sops={sops} />
              </div>
            )}

            {/* Governance */}
            {governance && (
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold shrink-0">2</div>
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-slate-500" />
                    <h2 className="text-base font-semibold">Governance Framework</h2>
                  </div>
                  <div className="flex-1 h-px bg-border ml-2" />
                </div>
                <p className="text-sm text-muted-foreground mb-4 pl-10">
                  How the process will be owned, monitored and managed. Click any card to expand the full detail.
                </p>
                <GovernanceSummary governance={governance} />
              </div>
            )}

            {/* Training */}
            {training.length > 0 && (
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold shrink-0">{sops.length > 0 && governance ? 3 : sops.length > 0 || governance ? 2 : 1}</div>
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-slate-500" />
                    <h2 className="text-base font-semibold">Training Materials</h2>
                  </div>
                  <div className="flex-1 h-px bg-border ml-2" />
                </div>
                <p className="text-sm text-muted-foreground mb-4 pl-10">
                  Each card shows the role and format. Click to open the full module inline.
                </p>
                <TrainingGrid materials={clientTraining.length > 0 ? clientTraining : training} />
              </div>
            )}
          </div>
        )}
      </div>
    </PortalEngagementLayout>
  );
}
