import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import {
  CheckCircle2, AlertTriangle, Clock, ChevronDown, ChevronUp,
  Activity, TrendingUp, Shield, Zap, Flag, ArrowRight
} from "lucide-react";

const PHASE_NAMES = ["", "Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];

interface HealthSignal {
  key: string;
  label: string;
  status: "ok" | "warn" | "block" | "info";
  detail?: string;
}

interface Props {
  engagementId: number;
  engagement: {
    status: string;
    currentPhase: number;
    updatedAt?: string;
    clientCanAdvancePhase?: boolean;
    title?: string;
  };
}

function statusIcon(s: HealthSignal["status"]) {
  if (s === "ok") return <CheckCircle2 className="h-3.5 w-3.5 text-green-600 dark:text-green-400 shrink-0" />;
  if (s === "warn") return <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />;
  if (s === "block") return <Flag className="h-3.5 w-3.5 text-red-500 shrink-0" />;
  return <Activity className="h-3.5 w-3.5 text-blue-500 shrink-0" />;
}

function statusDot(s: HealthSignal["status"]) {
  return s === "ok" ? "bg-green-500" : s === "warn" ? "bg-amber-500" : s === "block" ? "bg-red-500" : "bg-blue-400";
}

function computeImplHealth(roadmap: any[], issues: any[], weeklyUpdates: any[]): number {
  let score = 100;
  roadmap.filter(r => r.status === "blocked").forEach(() => { score -= 15; });
  issues.filter(i => i.status === "open").forEach((i: any) => {
    if (i.priority === "critical") score -= 20;
    else if (i.priority === "high") score -= 10;
    else if (i.priority === "medium") score -= 5;
  });
  if (weeklyUpdates.length > 0) {
    const latestDate = new Date(weeklyUpdates[0].weekStarting);
    const daysSince = Math.floor((Date.now() - latestDate.getTime()) / 86400000);
    if (daysSince >= 7) score -= 10;
  } else if (roadmap.length > 0) { score -= 10; }
  const now = new Date();
  roadmap.forEach((r: any) => {
    if (r.status === "complete") return;
    const match = r.timeline?.match(/(\d{4}-\d{2}-\d{2})/);
    if (match && new Date(match[1]) < now) score -= 8;
  });
  return Math.max(0, Math.min(100, score));
}

export function EngagementHealthPanel({ engagementId, engagement }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [issueCount, setIssueCount] = useState<number | null>(null);
  const [implHealth, setImplHealth] = useState<number | null>(null);
  const { token } = useAuth();

  useEffect(() => {
    // Fetch open issue count for this engagement
    apiFetch<{ issues: any[] }>(`/engagements/${engagementId}/issues?status=open&limit=1`, token)
      .then((data) => {
        setIssueCount(data?.issues?.length ?? 0);
      })
      .catch(() => setIssueCount(null));
  }, [engagementId, token]);

  useEffect(() => {
    if (engagement.currentPhase !== 7) return;
    apiFetch<{ roadmap: any[]; issues: any[]; weeklyUpdates: any[] }>(`/implement/${engagementId}`, token)
      .then(d => {
        if (!d) return;
        setImplHealth(computeImplHealth(d.roadmap ?? [], d.issues ?? [], d.weeklyUpdates ?? []));
      })
      .catch(() => {});
  }, [engagementId, token, engagement.currentPhase]);

  const signals: HealthSignal[] = [];

  // Phase progress
  const phase = engagement.currentPhase ?? 0;
  const phaseName = PHASE_NAMES[phase] ?? `Phase ${phase}`;
  signals.push({
    key: "phase",
    label: `Phase ${phase}/8 — ${phaseName}`,
    status: phase >= 8 ? "ok" : "info",
  });

  // Engagement status
  if (engagement.status === "paused") {
    signals.push({ key: "status", label: "Engagement paused", status: "warn", detail: "Work is on hold — update the status when ready to resume." });
  } else if (engagement.status === "complete") {
    signals.push({ key: "status", label: "Engagement complete", status: "ok" });
  } else {
    signals.push({ key: "status", label: "Active", status: "ok" });
  }

  // Staleness check
  if (engagement.updatedAt) {
    const daysSince = Math.floor((Date.now() - new Date(engagement.updatedAt).getTime()) / 86400000);
    if (daysSince >= 14) {
      signals.push({
        key: "stale",
        label: `No updates in ${daysSince} day${daysSince !== 1 ? "s" : ""}`,
        status: daysSince >= 30 ? "block" : "warn",
        detail: "Consider reviewing progress or marking the engagement paused.",
      });
    } else if (daysSince >= 3) {
      signals.push({ key: "stale", label: `Last updated ${daysSince}d ago`, status: "info" });
    }
  }

  // Client phase advance
  if (engagement.clientCanAdvancePhase) {
    signals.push({
      key: "client_advance",
      label: "Client can advance phase",
      status: "info",
      detail: "The client portal will show a phase advancement option.",
    });
  }

  // Open issues
  if (issueCount !== null) {
    if (issueCount > 0) {
      signals.push({
        key: "issues",
        label: `${issueCount} unresolved issue${issueCount !== 1 ? "s" : ""}`,
        status: issueCount >= 3 ? "warn" : "info",
        detail: "Open issues may indicate blockers or areas needing consultant attention.",
      });
    }
  }

  // 6C — Implementation health (only when in implement phase)
  if (implHealth !== null) {
    const label = implHealth >= 80 ? "On track" : implHealth >= 50 ? "Needs attention" : "At risk";
    signals.push({
      key: "impl_health",
      label: `Implementation health: ${implHealth}/100 — ${label}`,
      status: implHealth >= 80 ? "ok" : implHealth >= 50 ? "warn" : "block",
      detail: implHealth < 80 ? "Blocked items, open issues, or overdue tasks are reducing the health score." : undefined,
    });
  }

  // Next best action
  const nextAction = (() => {
    if (engagement.status === "paused") return "Resume or update the engagement status.";
    if (phase === 1) return "Complete Discovery intake with the client.";
    if (phase === 2) return "Capture process evidence — sessions, uploads, or AI extraction.";
    if (phase === 3) return "Run diagnosis: review root causes and process analysis.";
    if (phase === 4) return "Produce the to-be process design and align with stakeholders.";
    if (phase === 5) return "Finalise the implementation plan with priorities and owners.";
    if (phase === 6) return "Run enablement activities — training, SOPs, change readiness.";
    if (phase === 7) return "Track implementation progress and resolve outstanding items.";
    if (phase === 8) return "Measure outcomes against baseline. Consider a final review.";
    return "Review engagement progress and determine next steps.";
  })();

  const worstStatus = signals.some(s => s.status === "block")
    ? "block"
    : signals.some(s => s.status === "warn")
    ? "warn"
    : "ok";

  return (
    <div className={cn(
      "rounded-lg border text-xs transition-all",
      worstStatus === "block" ? "border-red-200 bg-red-50/50 dark:border-red-500/30 dark:bg-red-500/5" :
      worstStatus === "warn" ? "border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/5" :
      "border-slate-200 bg-slate-50/50 dark:border-slate-700 dark:bg-muted/20"
    )}>
      {/* Compact summary bar — always visible */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left"
      >
        <div className="flex items-center gap-2 flex-wrap">
          <Shield className={cn("h-3.5 w-3.5 shrink-0", worstStatus === "block" ? "text-red-500" : worstStatus === "warn" ? "text-amber-500" : "text-green-500")} />
          <span className="font-medium text-slate-700 dark:text-slate-300">Health</span>
          <div className="flex items-center gap-1">
            {signals.map(s => (
              <span key={s.key} className={cn("h-2 w-2 rounded-full", statusDot(s.status))} title={s.label} />
            ))}
          </div>
          {worstStatus === "ok" && <span className="text-green-700 dark:text-green-400">All signals clear</span>}
          {worstStatus === "warn" && <span className="text-amber-700 dark:text-amber-400">Some areas need attention</span>}
          {worstStatus === "block" && <span className="text-red-700 dark:text-red-400">Blockers detected</span>}
        </div>
        <span className="text-muted-foreground shrink-0">
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </span>
      </button>

      {/* Expanded detail view */}
      {expanded && (
        <div className="border-t px-3 py-2.5 space-y-2">
          <div className="space-y-1.5">
            {signals.map(s => (
              <div key={s.key} className="flex items-start gap-2">
                {statusIcon(s.status)}
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-700 dark:text-slate-300">{s.label}</p>
                  {s.detail && <p className="text-muted-foreground mt-0.5 leading-relaxed">{s.detail}</p>}
                </div>
              </div>
            ))}
          </div>

          {/* Next best action */}
          <div className="border-t pt-2 flex items-start gap-2">
            <ArrowRight className="h-3.5 w-3.5 text-blue-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-slate-700 dark:text-slate-300 mb-0.5">Next step</p>
              <p className="text-muted-foreground leading-relaxed">{nextAction}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
