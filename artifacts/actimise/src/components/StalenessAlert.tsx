import { useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

type Phase = "analysis" | "design" | "plan" | "enable" | "implement" | "measure";

interface FreshnessData {
  sourceUpdatedAt: string | null;
  discoveryUpdatedAt: string | null;
  captureUpdatedAt: string | null;
  phases: Record<Phase, string | null>;
}

interface StalenessAlertProps {
  engagementId: number;
  phase: Phase;
  onRerun?: () => void;
  rerunLabel?: string;
  className?: string;
}

const PHASE_LABELS: Record<Phase, string> = {
  analysis: "Diagnose analysis",
  design:   "Design SOPs & recommendations",
  plan:     "Plan roadmap & risks",
  enable:   "Enable SOPs & governance",
  implement:"Implementation log",
  measure:  "Measure results",
};

const SOURCE_LABELS: Record<string, string> = {
  discovery: "Discovery",
  capture:   "Capture",
};

function formatRelative(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.round(diffMs / 60_000);
  if (diffMins < 2) return "just now";
  if (diffMins < 60) return `${diffMins} minutes ago`;
  const diffHours = Math.round(diffMins / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? "s" : ""} ago`;
  const diffDays = Math.round(diffHours / 24);
  return `${diffDays} day${diffDays !== 1 ? "s" : ""} ago`;
}

export function StalenessAlert({ engagementId, phase, onRerun, rerunLabel, className }: StalenessAlertProps) {
  const { token } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [stale, setStale] = useState(false);
  const [sourceLabel, setSourceLabel] = useState<string>("");
  const [sourceRelative, setSourceRelative] = useState<string>("");

  const dismissKey = `staleness-dismissed-${engagementId}-${phase}`;

  useEffect(() => {
    // Restore session-level dismissal
    if (sessionStorage.getItem(dismissKey)) {
      setDismissed(true);
      return;
    }

    const t = token || localStorage.getItem("actimise_token");
    if (!t || !engagementId) return;

    apiFetch<FreshnessData>(`/engagements/${engagementId}/freshness`, t)
      .then(data => {
        const phaseTs = data.phases[phase];
        const sourceTs = data.sourceUpdatedAt;
        if (!sourceTs || !phaseTs) return;

        const sourceDate = new Date(sourceTs);
        const phaseDate = new Date(phaseTs);

        if (sourceDate > phaseDate) {
          // Work out which source changed most recently
          const discTs = data.discoveryUpdatedAt ? new Date(data.discoveryUpdatedAt) : null;
          const capTs = data.captureUpdatedAt ? new Date(data.captureUpdatedAt) : null;

          let label = "Source data";
          if (discTs && capTs) {
            label = discTs > capTs ? "Discovery" : "Capture";
          } else if (discTs) {
            label = "Discovery";
          } else if (capTs) {
            label = "Capture";
          }

          setSourceLabel(label);
          setSourceRelative(formatRelative(sourceDate));
          setStale(true);
        }
      })
      .catch(() => {});
  }, [engagementId, phase, token]);

  const handleDismiss = () => {
    sessionStorage.setItem(dismissKey, "1");
    setDismissed(true);
  };

  if (!stale || dismissed) return null;

  return (
    <div className={cn(
      "flex items-start gap-3 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm",
      className
    )}>
      <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-amber-900">
          {sourceLabel} data updated {sourceRelative}
        </p>
        <p className="text-amber-700 dark:text-amber-400 mt-0.5 leading-snug">
          Changes to the {sourceLabel.toLowerCase()} phase may affect the accuracy of{" "}
          <span className="font-medium">{PHASE_LABELS[phase]}</span>.
          {onRerun
            ? " We recommend re-running the analysis to reflect the latest information."
            : " Consider revisiting this phase to ensure results are still accurate."}
        </p>
        {onRerun && (
          <button
            onClick={onRerun}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:text-amber-950 underline underline-offset-2 transition-colors"
          >
            <RefreshCw className="h-3 w-3" />
            {rerunLabel ?? "Re-run analysis"}
          </button>
        )}
      </div>
      <button
        onClick={handleDismiss}
        className="text-amber-400 hover:text-amber-600 transition-colors flex-shrink-0 mt-0.5"
        aria-label="Dismiss"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
