import { useState, useEffect } from "react";
import { X, ArrowRight, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";

export interface NextStepDef {
  id: string;
  condition: boolean;
  emoji: string;
  title: string;
  description: string;
  tip?: string;
  actionLabel?: string;
  onAction?: () => void;
  priority?: "urgent" | "normal";
  learnMore?: string;
}

interface SmartNextStepProps {
  phaseKey: string;
  steps: NextStepDef[];
  className?: string;
}

export function SmartNextStep({ phaseKey, steps, className }: SmartNextStepProps) {
  const storageKey = `guide-dismissed-${phaseKey}`;
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch { return new Set(); }
  });

  const active = steps.find(s => s.condition && !dismissedIds.has(s.id));

  const dismiss = (id: string) => {
    const next = new Set([...dismissedIds, id]);
    setDismissedIds(next);
    try { sessionStorage.setItem(storageKey, JSON.stringify([...next])); } catch {}
  };

  if (!active) return null;

  const isUrgent = active.priority === "urgent";

  return (
    <div className={cn(
      "rounded-xl border-2 p-4 flex gap-3 items-start relative transition-all",
      isUrgent
        ? "border-amber-400 bg-amber-50 dark:bg-amber-500/10 shadow-[0_0_0_3px_rgba(251,191,36,0.15)]"
        : "border-primary/30 bg-primary/5",
      className
    )}>
      <div className="text-2xl shrink-0 mt-0.5 select-none">{active.emoji}</div>
      <div className="flex-1 min-w-0">
        <p className={cn(
          "font-semibold text-sm",
          isUrgent ? "text-amber-900" : "text-foreground"
        )}>
          {isUrgent && <span className="text-amber-600 mr-1">⚡ Next step: </span>}
          {active.title}
        </p>
        <p className="text-sm mt-1 leading-relaxed text-muted-foreground">{active.description}</p>
        {active.tip && (
          <div className="flex items-start gap-1.5 mt-2 text-xs text-muted-foreground bg-white dark:bg-card/70 rounded px-2 py-1.5 border border-current/10">
            <Lightbulb className="h-3 w-3 shrink-0 mt-0.5 text-amber-500" />
            <span>{active.tip}</span>
          </div>
        )}
        {active.actionLabel && active.onAction && (
          <button
            type="button"
            onClick={active.onAction}
            className={cn(
              "mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
              isUrgent
                ? "bg-amber-50 dark:bg-amber-500/100 hover:bg-amber-600 text-white guide-pulse"
                : "bg-primary hover:bg-primary/90 text-primary-foreground guide-pulse"
            )}
          >
            {active.actionLabel}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => dismiss(active.id)}
        className="shrink-0 h-6 w-6 flex items-center justify-center rounded hover:bg-black/10 text-muted-foreground hover:text-foreground transition-colors"
        aria-label="Dismiss"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
