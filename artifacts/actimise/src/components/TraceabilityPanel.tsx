import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, ChevronRight, AlertCircle, CheckCircle2, CircleDot, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TraceabilityChain } from "@/lib/traceability-types";

interface TraceabilityPanelProps {
  engagementId: number;
  /** Show a condensed view suitable for embedding in a page section */
  compact?: boolean;
}

function statusIcon(status: "full" | "partial" | "none") {
  if (status === "full") return <CheckCircle2 className="h-4 w-4 text-green-600" />;
  if (status === "partial") return <CircleDot className="h-4 w-4 text-amber-500" />;
  return <AlertCircle className="h-4 w-4 text-slate-400" />;
}

function statusBadge(status: "full" | "partial" | "none") {
  const map = {
    full: "bg-green-100 text-green-800 border-green-200",
    partial: "bg-amber-100 text-amber-800 border-amber-200",
    none: "bg-slate-100 text-slate-500 border-slate-200",
  };
  const label = { full: "Full trace", partial: "Partial", none: "Unlinked" };
  return (
    <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border", map[status])}>
      {statusIcon(status)}
      {label[status]}
    </span>
  );
}

function ChainCard({ chain, defaultOpen = false }: { chain: TraceabilityChain; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="border rounded-lg bg-white shadow-sm overflow-hidden">
        <CollapsibleTrigger asChild>
          <button className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 transition-colors">
            <span className="mt-0.5">{statusIcon(chain.traceabilityStatus)}</span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-slate-800 truncate">{chain.recommendation.title}</span>
                {chain.recommendation.priority && (
                  <Badge variant="outline" className="text-xs shrink-0 capitalize">{chain.recommendation.priority}</Badge>
                )}
                {statusBadge(chain.traceabilityStatus)}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{chain.traceabilitySummary}</p>
            </div>
            {open ? <ChevronDown className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" /> : <ChevronRight className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />}
          </button>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <div className="px-4 pb-4 pt-1 border-t bg-slate-50 space-y-3">
            {/* Chain diagram */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-600">
              {chain.rootCause ? (
                <>
                  <span className="px-2 py-1 rounded bg-red-100 text-red-700">Root Cause</span>
                  <ArrowRight className="h-3 w-3 text-slate-400" />
                </>
              ) : (
                <span className="px-2 py-1 rounded bg-slate-200 text-slate-500 italic">No root cause linked</span>
              )}
              <span className="px-2 py-1 rounded bg-blue-100 text-blue-700">Recommendation</span>
              {chain.linkedSops.length > 0 && (
                <>
                  <ArrowRight className="h-3 w-3 text-slate-400" />
                  <span className="px-2 py-1 rounded bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300">{chain.linkedSops.length} SOP{chain.linkedSops.length > 1 ? "s" : ""}</span>
                </>
              )}
              {chain.kpiEffect && (
                <>
                  <ArrowRight className="h-3 w-3 text-slate-400" />
                  <span className="px-2 py-1 rounded bg-green-100 text-green-700">KPI Impact</span>
                </>
              )}
            </div>

            {/* Root cause detail */}
            {chain.rootCause && (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 space-y-1">
                <p className="text-xs font-semibold text-red-700 uppercase tracking-wide">Root Cause</p>
                <p className="text-sm font-medium text-slate-800">{chain.rootCause.title}</p>
                {chain.rootCause.severity && (
                  <p className="text-xs text-slate-500">Severity: <span className="font-medium capitalize">{chain.rootCause.severity}</span></p>
                )}
                {chain.rootCause.impactedKpi && (
                  <p className="text-xs text-slate-500">Impacted KPI: <span className="font-medium">{chain.rootCause.impactedKpi}</span></p>
                )}
                {chain.rootCause.expectedKpiEffect && (
                  <p className="text-xs text-slate-500">Expected effect: <span className="font-medium">{chain.rootCause.expectedKpiEffect}</span></p>
                )}
              </div>
            )}

            {/* Recommendation detail */}
            <div className="rounded-md border border-blue-200 bg-blue-50 p-3 space-y-1">
              <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Recommendation</p>
              {chain.recommendation.category && (
                <p className="text-xs text-slate-500">Category: <span className="font-medium">{chain.recommendation.category}</span></p>
              )}
              {chain.recommendation.expectedBenefit && (
                <p className="text-xs text-slate-600">{chain.recommendation.expectedBenefit}</p>
              )}
              {chain.recommendation.expectedKpiEffect && (
                <p className="text-xs text-slate-500">Expected KPI effect: <span className="font-medium text-green-700">{chain.recommendation.expectedKpiEffect}</span></p>
              )}
              {chain.evidenceIds.length > 0 && (
                <p className="text-xs text-slate-500">{chain.evidenceIds.length} evidence item{chain.evidenceIds.length > 1 ? "s" : ""} linked</p>
              )}
            </div>

            {/* SOPs */}
            {chain.linkedSops.length > 0 && (
              <div className="rounded-md border border-purple-200 bg-purple-50 p-3 space-y-1">
                <p className="text-xs font-semibold text-purple-700 uppercase tracking-wide">Operationalised by SOPs</p>
                <ul className="space-y-1">
                  {chain.linkedSops.map(sop => (
                    <li key={sop.id} className="flex items-center gap-2 text-xs text-slate-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-purple-400 shrink-0" />
                      {sop.stepName}
                      {sop.traceabilityStatus && (
                        <span className={cn("ml-auto text-[10px] px-1.5 py-0.5 rounded font-medium", sop.traceabilityStatus === "full" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700")}>
                          {sop.traceabilityStatus}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Traceability note */}
            <p className="text-xs text-slate-500 italic">{chain.traceabilitySummary}</p>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

export function TraceabilityPanel({ engagementId, compact = false }: TraceabilityPanelProps) {
  const { data, isLoading, isError } = useQuery<{ engagementId: number; chains: TraceabilityChain[] }>({
    queryKey: ["traceability", engagementId],
    queryFn: async () => {
      const res = await fetch(getApiUrl(`/api/design/${engagementId}/traceability`), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load traceability data");
      return res.json();
    },
    staleTime: 1000 * 60 * 5,
  });

  if (isLoading) {
    return (
      <div className="space-y-2 animate-pulse">
        {[1, 2, 3].map(i => <div key={i} className="h-14 rounded-lg bg-slate-100" />)}
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500 text-center">
        Traceability data is not yet available.
      </div>
    );
  }

  const chains = data.chains ?? [];
  const fullCount = chains.filter(c => c.traceabilityStatus === "full").length;
  const partialCount = chains.filter(c => c.traceabilityStatus === "partial").length;
  const noneCount = chains.filter(c => c.traceabilityStatus === "none").length;

  if (chains.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500 text-center">
        No recommendations to trace yet. Traceability chains will appear once the Design phase is complete.
      </div>
    );
  }

  return (
    <div className={cn("space-y-3", compact && "space-y-2")}>
      {/* Summary row */}
      {!compact && (
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="flex items-center gap-1.5 text-green-700">
            <CheckCircle2 className="h-4 w-4" />{fullCount} fully traced
          </span>
          <span className="flex items-center gap-1.5 text-amber-600">
            <CircleDot className="h-4 w-4" />{partialCount} partial
          </span>
          <span className="flex items-center gap-1.5 text-slate-400">
            <AlertCircle className="h-4 w-4" />{noneCount} unlinked
          </span>
        </div>
      )}

      {chains.map((chain, idx) => (
        <ChainCard key={chain.recommendation.id} chain={chain} defaultOpen={idx === 0 && !compact} />
      ))}
    </div>
  );
}
