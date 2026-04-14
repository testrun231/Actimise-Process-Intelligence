import { useState, useEffect } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Library, ChevronDown, ChevronRight, Search, BookOpen,
  BarChart3, Lightbulb, AlertTriangle
} from "lucide-react";
import { cn } from "@/lib/utils";

interface ProcessPattern {
  id: number;
  name: string;
  sector: string;
  processType: string;
  commonRootCauses: Array<{ category: string; frequency: number }> | null;
  commonRecommendations: Array<{ type: string; frequency: number }> | null;
  typicalCycleTimeRange: string | null;
  typicalStepCount: string | null;
  sampleSize: number;
  isPublic: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  processName?: string | null;
}

const SECTOR_COLORS: Record<string, string> = {
  finance: "bg-blue-100 text-blue-700 dark:text-blue-300",
  healthcare: "bg-green-100 text-green-700 dark:text-green-300",
  manufacturing: "bg-amber-100 text-amber-700 dark:text-amber-300",
  hr: "bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300",
  logistics: "bg-orange-100 text-orange-700 dark:text-orange-300",
  "cross-sector": "bg-slate-100 text-slate-700 dark:text-slate-300",
};

export function ProcessLibrarySidebar({ open, onClose, processName }: Props) {
  const { token } = useAuth();
  const [patterns, setPatterns] = useState<ProcessPattern[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    apiFetch<ProcessPattern[]>("/process-library", token)
      .then(data => setPatterns(data ?? []))
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, [open, token]);

  const toggle = (id: number) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const filtered = patterns.filter(p => {
    const q = search.toLowerCase();
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sector.toLowerCase().includes(q) ||
      p.processType.toLowerCase().includes(q)
    );
  });

  return (
    <Sheet open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <SheetContent side="right" className="w-[420px] sm:w-[480px] flex flex-col p-0">
        <SheetHeader className="px-5 pt-5 pb-3 border-b shrink-0">
          <SheetTitle className="flex items-center gap-2">
            <Library className="h-4 w-4 text-primary" />Process Library
          </SheetTitle>
          <SheetDescription>
            Aggregated patterns from completed engagements.
            {processName && <span className="ml-1 font-medium text-foreground">Capturing: {processName}</span>}
          </SheetDescription>
          <div className="relative mt-2">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search patterns…"
              className="pl-8 text-sm h-8"
            />
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
          {loading && (
            <div className="space-y-3">
              {[...Array(4)].map((_, i) => (
                <Skeleton key={i} className="h-16 w-full rounded-lg" />
              ))}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-lg text-sm text-red-700 dark:text-red-400">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              {error}
            </div>
          )}

          {!loading && !error && filtered.length === 0 && (
            <div className="text-center py-12 text-muted-foreground">
              <BookOpen className="h-8 w-8 mx-auto mb-2 opacity-30" />
              <p className="text-sm font-medium">
                {search ? "No patterns match your search." : "No process patterns in the library yet."}
              </p>
              {!search && (
                <p className="text-xs mt-1">Patterns are built automatically from completed engagements. Complete at least 3 similar engagements to generate a pattern.</p>
              )}
            </div>
          )}

          {filtered.map(pattern => {
            const isOpen = expandedIds.has(pattern.id);
            const rootCauses = pattern.commonRootCauses ?? [];
            const recommendations = pattern.commonRecommendations ?? [];
            return (
              <div key={pattern.id} className="border rounded-lg overflow-hidden">
                <button
                  className="w-full flex items-start gap-3 p-3 text-left hover:bg-muted/40 transition-colors"
                  onClick={() => toggle(pattern.id)}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium capitalize">{pattern.name.replace(/_/g, " ")}</p>
                      <span className={cn("text-xs px-1.5 py-0.5 rounded-full capitalize", SECTOR_COLORS[pattern.sector] ?? "bg-slate-100 text-slate-700")}>
                        {pattern.sector}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                      {pattern.typicalStepCount && <span>{pattern.typicalStepCount}</span>}
                      {pattern.typicalCycleTimeRange && <span>• {pattern.typicalCycleTimeRange}</span>}
                      <span>• {pattern.sampleSize} engagement{pattern.sampleSize !== 1 ? "s" : ""}</span>
                    </div>
                  </div>
                  {isOpen
                    ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                    : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                  }
                </button>

                {isOpen && (
                  <div className="border-t bg-muted/20 px-3 pb-3 pt-2 space-y-3">
                    {rootCauses.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1.5">
                          <AlertTriangle className="h-3 w-3" />Common Root Causes
                        </p>
                        <div className="space-y-1">
                          {rootCauses.slice(0, 5).map((rc, i) => (
                            <div key={i} className="flex items-center justify-between text-xs">
                              <span className="capitalize">{rc.category.replace(/_/g, " ")}</span>
                              <div className="flex items-center gap-1.5">
                                <div className="h-1.5 rounded-full bg-red-400/60" style={{ width: `${Math.min(60, rc.frequency * 8)}px` }} />
                                <span className="text-muted-foreground">{rc.frequency}×</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {recommendations.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1.5">
                          <Lightbulb className="h-3 w-3" />Common Recommendations
                        </p>
                        <div className="space-y-1">
                          {recommendations.slice(0, 5).map((rec, i) => (
                            <div key={i} className="flex items-center justify-between text-xs">
                              <span className="capitalize">{rec.type.replace(/_/g, " ")}</span>
                              <div className="flex items-center gap-1.5">
                                <div className="h-1.5 rounded-full bg-blue-400/60" style={{ width: `${Math.min(60, rec.frequency * 8)}px` }} />
                                <span className="text-muted-foreground">{rec.frequency}×</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {rootCauses.length === 0 && recommendations.length === 0 && (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                        <BarChart3 className="h-3.5 w-3.5" />
                        Pattern data not yet aggregated for this process type.
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}
