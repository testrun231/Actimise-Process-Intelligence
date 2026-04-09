import { cn } from "@/lib/utils";
import { CheckCircle2, HelpCircle, AlertTriangle, Database, User, Monitor, FileText } from "lucide-react";

interface EvidenceItem {
  label: string;
  source: "confirmed" | "inferred" | "imported" | "manual";
  value: string;
  confidence?: "high" | "medium" | "low";
  note?: string;
}

interface EvidenceChainProps {
  items: EvidenceItem[];
  title?: string;
  compact?: boolean;
  className?: string;
}

const SOURCE_CONFIG: Record<string, { icon: typeof CheckCircle2; label: string; bg: string; text: string; border: string }> = {
  confirmed: { icon: CheckCircle2, label: "Confirmed", bg: "bg-green-50 dark:bg-green-500/10", text: "text-green-700 dark:text-green-400", border: "border-green-200 dark:border-green-500/30" },
  inferred: { icon: HelpCircle, label: "AI inferred", bg: "bg-violet-50", text: "text-violet-700", border: "border-violet-200" },
  imported: { icon: Database, label: "Imported data", bg: "bg-blue-50 dark:bg-blue-500/10", text: "text-blue-700 dark:text-blue-400", border: "border-blue-200 dark:border-blue-500/30" },
  manual: { icon: User, label: "Manual entry", bg: "bg-slate-50 dark:bg-muted/30", text: "text-slate-600", border: "border-slate-200 dark:border-slate-700" },
};

const CONFIDENCE_CONFIG = {
  high: { color: "text-green-600", bg: "bg-green-50 dark:bg-green-500/10", label: "High confidence" },
  medium: { color: "text-amber-600", bg: "bg-amber-50 dark:bg-amber-500/10", label: "Medium confidence" },
  low: { color: "text-red-500", bg: "bg-red-50 dark:bg-red-500/10", label: "Needs validation" },
};

export function EvidenceChain({ items, title = "Evidence Chain", compact = false, className }: EvidenceChainProps) {
  if (items.length === 0) return null;

  return (
    <div className={cn("rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden", className)}>
      <div className="bg-slate-50 dark:bg-muted/30 px-3 py-2 border-b border-slate-200 dark:border-slate-700 flex items-center gap-1.5">
        <FileText className="h-3.5 w-3.5 text-slate-500" />
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</span>
      </div>
      <div className="divide-y divide-slate-100">
        {items.map((item, i) => {
          const cfg = SOURCE_CONFIG[item.source] ?? SOURCE_CONFIG.manual;
          const confCfg = item.confidence ? CONFIDENCE_CONFIG[item.confidence] : null;
          const Icon = cfg.icon;
          return (
            <div key={i} className={cn("flex items-start gap-3 px-3 py-2.5", compact && "py-1.5")}>
              <div className={cn("flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-xs font-medium shrink-0 mt-0.5", cfg.bg, cfg.text, cfg.border)}>
                <Icon className="h-2.5 w-2.5" />
                {!compact && <span>{cfg.label}</span>}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-xs text-muted-foreground">{item.label}: </span>
                <span className="text-xs font-medium text-foreground">{item.value}</span>
                {item.note && <span className="text-xs text-muted-foreground ml-1">({item.note})</span>}
              </div>
              {confCfg && (
                <span className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0", confCfg.bg, confCfg.color)}>
                  {confCfg.label}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
