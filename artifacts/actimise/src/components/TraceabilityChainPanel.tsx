import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { CheckCircle2, HelpCircle, AlertTriangle, ArrowRight, Link2, Unlink, FileText, GitMerge } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";

interface TraceChain {
  recommendation: { id: number; title: string; category: string | null };
  rootCause: { id: number; title: string; confidenceLevel: string | null } | null;
  linkedSops: Array<{ id: number; stepName: string; traceabilityStatus: string }>;
  kpiEffect: string | null;
  traceabilityStatus: "full" | "partial" | "none";
  traceabilitySummary: string;
}

const STATUS_CONFIG = {
  full:    { label: "Full traceability",    icon: CheckCircle2,  color: "text-green-600 dark:text-green-400",  bg: "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/30" },
  partial: { label: "Partial traceability", icon: HelpCircle,    color: "text-amber-600 dark:text-amber-400",  bg: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" },
  none:    { label: "Not yet linked",       icon: Unlink,         color: "text-slate-500 dark:text-slate-400",  bg: "bg-slate-100 dark:bg-muted/40 border-slate-200 dark:border-slate-600" },
};

const CONFIDENCE_CONFIG: Record<string, { label: string; color: string }> = {
  proven:     { label: "Proven",     color: "text-green-700 dark:text-green-400" },
  likely:     { label: "Likely",     color: "text-amber-700 dark:text-amber-400" },
  hypothesis: { label: "Hypothesis", color: "text-red-600 dark:text-red-400" },
};

function ChainNode({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-md border bg-muted/30 px-3 py-2 min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-0.5">{label}</p>
      <p className="text-xs font-medium text-foreground leading-snug">{value}</p>
      {sub && <p className="text-[10px] text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

function TraceChainRow({ chain }: { chain: TraceChain }) {
  const [open, setOpen] = useState(false);
  const sc = STATUS_CONFIG[chain.traceabilityStatus];
  const StatusIcon = sc.icon;
  const confCfg = chain.rootCause?.confidenceLevel ? CONFIDENCE_CONFIG[chain.rootCause.confidenceLevel] : null;

  return (
    <div className="border rounded-lg overflow-hidden">
      <button
        className="w-full flex items-center gap-3 px-3 py-2.5 bg-slate-50 dark:bg-muted/30 hover:bg-slate-100 dark:hover:bg-muted/50 transition-colors text-left"
        onClick={() => setOpen(o => !o)}
      >
        <span className={cn("inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-semibold shrink-0", sc.bg, sc.color)}>
          <StatusIcon className="h-2.5 w-2.5" />
          {sc.label}
        </span>
        <span className="text-xs font-medium flex-1 min-w-0 truncate">{chain.recommendation.title}</span>
        <span className={cn("text-[10px] rotate-90 transition-transform", open && "rotate-[270deg]")}>▸</span>
      </button>
      {open && (
        <div className="px-3 pb-3 pt-2 space-y-3">
          <p className="text-xs text-muted-foreground italic">{chain.traceabilitySummary}</p>
          <div className="flex flex-wrap items-start gap-2">
            {chain.rootCause ? (
              <ChainNode
                label="Root Cause"
                value={chain.rootCause.title}
                sub={confCfg ? confCfg.label : undefined}
              />
            ) : (
              <div className="rounded-md border border-dashed border-slate-300 dark:border-slate-600 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-0.5">Root Cause</p>
                <p className="text-xs text-muted-foreground">Not yet linked</p>
              </div>
            )}
            <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0 mt-3" />
            <ChainNode label="Recommendation" value={chain.recommendation.title} sub={chain.recommendation.category ?? undefined} />
            {chain.linkedSops.length > 0 && (
              <>
                <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0 mt-3" />
                <div className="space-y-1">
                  {chain.linkedSops.map(sop => (
                    <ChainNode key={sop.id} label="SOP Step" value={sop.stepName} sub={sop.traceabilityStatus} />
                  ))}
                </div>
              </>
            )}
            {chain.kpiEffect && (
              <>
                <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0 mt-3" />
                <ChainNode label="Expected KPI Effect" value={chain.kpiEffect} />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface TraceabilityChainPanelProps {
  engId: number;
  className?: string;
  hideWhenEmpty?: boolean;
  onData?: (hasData: boolean) => void;
}

export function TraceabilityChainPanel({ engId, className, hideWhenEmpty = false, onData }: TraceabilityChainPanelProps) {
  const { token } = useAuth();
  const [chains, setChains] = useState<TraceChain[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ chains: TraceChain[] }>(`/design/${engId}/traceability`, token)
      .then(r => {
        setChains(r.chains);
        onData?.(r.chains.length > 0);
      })
      .catch(() => {
        setChains([]);
        onData?.(false);
      })
      .finally(() => setLoading(false));
  }, [engId, token]);

  if (loading) return (
    <div className={cn("space-y-2", className)}>
      {[1,2,3].map(i => (
        <div key={i} className="h-10 bg-muted/40 rounded-lg animate-pulse" />
      ))}
    </div>
  );

  if (!chains || chains.length === 0) {
    if (hideWhenEmpty) return null;
    return (
      <div className={cn("py-8 text-center text-muted-foreground border rounded-lg", className)}>
        <GitMerge className="h-8 w-8 mx-auto mb-2 opacity-30" />
        <p className="text-sm font-medium">No traceability chains yet</p>
        <p className="text-xs mt-1 max-w-xs mx-auto">Generate recommendations in the Design phase to build the evidence chain.</p>
      </div>
    );
  }

  const full = chains.filter(c => c.traceabilityStatus === "full").length;
  const partial = chains.filter(c => c.traceabilityStatus === "partial").length;
  const none = chains.filter(c => c.traceabilityStatus === "none").length;

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-green-500" /> {full} full</span>
        <span className="flex items-center gap-1"><HelpCircle className="h-3 w-3 text-amber-500" /> {partial} partial</span>
        <span className="flex items-center gap-1"><Unlink className="h-3 w-3 text-slate-400" /> {none} unlinked</span>
      </div>
      <div className="space-y-2">
        {chains.map((chain, i) => (
          <TraceChainRow key={chain.recommendation.id ?? i} chain={chain} />
        ))}
      </div>
      <p className="text-[10px] text-muted-foreground">
        Traceability chain: Evidence → Root Cause → Recommendation → SOP Steps → Expected KPI Effect
      </p>
    </div>
  );
}
