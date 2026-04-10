import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CheckCircle2, Target, TrendingUp } from "lucide-react";

export type ApproachType = "lean" | "practical" | "optimal";

interface ApproachMeta {
  label: string;
  tagline: string;
  effort: string;
  effortColor: string;
  icon: React.ReactNode;
  accentColor: string;
  accentBg: string;
  triggerSelected: string;
  design: string;
  enable: string;
  implement: string;
  measure: string;
  bullets: string[];
}

const APPROACH_META: Record<ApproachType, ApproachMeta> = {
  lean: {
    label: "Lean",
    tagline: "Governance & Clarity",
    effort: "Low effort",
    effortColor: "bg-teal-100 text-teal-800 dark:bg-teal-500/10 dark:text-teal-300 border-teal-200 dark:border-teal-500/30",
    icon: <CheckCircle2 className="h-4 w-4" />,
    accentColor: "text-teal-700 dark:text-teal-400",
    accentBg: "bg-teal-600 dark:bg-teal-400",
    triggerSelected: "data-[state=active]:text-teal-700 dark:data-[state=active]:text-teal-400 data-[state=active]:border-b-teal-600",
    design:    "Fix ownership, eliminate redundant steps, add governance checkpoints. No new technology procurement — works entirely with what you already have.",
    enable:    "Lightweight SOPs focused on role clarity and handoff ownership. Simple one-pagers, clear RACI accountability. Low training burden — mostly awareness sessions rather than formal courses.",
    implement: "Minimal disruption. Changes roll out in 2–4 weeks using existing tools and team. No new system integrations or procurement required.",
    measure:   "Track governance adherence, error-rate reduction, and handoff quality. Simple before/after metrics. Low reporting overhead — a monthly check-in is sufficient.",
    bullets:   ["No new technology required", "Fastest to implement (2–4 weeks)", "Focuses on ownership & governance", "Best when budget is limited or risk appetite is low"],
  },
  practical: {
    label: "Practical",
    tagline: "Sensible Redesign",
    effort: "Medium effort",
    effortColor: "bg-blue-100 text-blue-800 dark:bg-blue-500/10 dark:text-blue-300 border-blue-200 dark:border-blue-500/30",
    icon: <Target className="h-4 w-4" />,
    accentColor: "text-blue-700 dark:text-blue-400",
    accentBg: "bg-blue-600 dark:bg-blue-400",
    triggerSelected: "data-[state=active]:text-blue-700 dark:data-[state=active]:text-blue-400 data-[state=active]:border-b-blue-600",
    design:    "Targeted automation and process improvements using mostly existing systems. Pragmatic balance between change effort and efficiency gain — addresses the top root causes without a full transformation.",
    enable:    "Comprehensive SOPs with step-by-step procedures. Role-specific training for all affected teams. Governance framework with clear escalation paths and a named process owner.",
    implement: "Phased rollout over 6–12 weeks. Mix of quick wins in the first month and medium-term changes. Structured project tracking with regular status reviews.",
    measure:   "KPIs across efficiency, quality, and cost. Full ROI calculation against implementation costs. 30/60/90-day post-implementation reviews compared against the pre-change baseline.",
    bullets:   ["Balanced effort-to-value ratio", "Targets root causes directly", "Uses existing systems where possible", "Recommended starting point for most engagements"],
  },
  optimal: {
    label: "Optimal",
    tagline: "Best Future State",
    effort: "High effort",
    effortColor: "bg-purple-100 text-purple-800 dark:bg-purple-500/10 dark:text-purple-300 border-purple-200 dark:border-purple-500/30",
    icon: <TrendingUp className="h-4 w-4" />,
    accentColor: "text-purple-700 dark:text-purple-400",
    accentBg: "bg-purple-600 dark:bg-purple-400",
    triggerSelected: "data-[state=active]:text-purple-700 dark:data-[state=active]:text-purple-400 data-[state=active]:border-b-purple-600",
    design:    "Maximum efficiency with best-practice tooling. Full automation where viable, end-to-end process redesign. Highest implementation effort but greatest long-term return and competitive differentiation.",
    enable:    "Full procedure library with role-specific training paths. E-learning modules, facilitator guides, and a structured change communication plan. Governance board with executive sponsorship.",
    implement: "3–6 month structured programme. Formal change management plan, stakeholder communication workstream, and dedicated project management. Executive steering group required.",
    measure:   "Comprehensive performance dashboard. Benchmark comparison against industry peers. Executive reporting pack. Full business-case validation at 90 days and 6 months.",
    bullets:   ["Maximum long-term return", "Full automation potential realised", "Requires dedicated change management", "Best for complex or high-volume processes with executive buy-in"],
  },
};

interface Props {
  phase: "design" | "enable" | "implement" | "measure";
  selectedApproach: ApproachType | null;
  onSelect?: (approach: ApproachType) => void;
  saving?: boolean;
  mode?: "select" | "view";
}

export function ProgrammeApproach({ phase, selectedApproach, onSelect, saving, mode = "view" }: Props) {
  const approaches: ApproachType[] = ["lean", "practical", "optimal"];

  // Controlled active tab — starts on lean, then jumps to selectedApproach once it loads
  const [activeTab, setActiveTab] = useState<ApproachType>(selectedApproach ?? "lean");
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (!initialized && selectedApproach) {
      setActiveTab(selectedApproach);
      setInitialized(true);
    }
  }, [selectedApproach, initialized]);

  return (
    <Tabs value={activeTab} onValueChange={v => setActiveTab(v as ApproachType)}>
      <TabsList className="w-full grid grid-cols-3 h-auto p-0 bg-transparent border-b rounded-none gap-0">
        {approaches.map(opt => {
          const meta = APPROACH_META[opt];
          const isSelected = selectedApproach === opt;
          return (
            <TabsTrigger
              key={opt}
              value={opt}
              className={cn(
                "flex items-center gap-1.5 rounded-none border-b-2 border-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none pb-2 text-sm font-medium text-muted-foreground data-[state=active]:text-foreground transition-colors",
                meta.triggerSelected,
              )}
            >
              <span className={cn("transition-colors", isSelected ? meta.accentColor : "")}>{meta.icon}</span>
              <span>{meta.label}</span>
              {isSelected && (
                <Badge className="ml-1 text-[9px] px-1 py-0 h-3.5 bg-primary text-primary-foreground leading-none">
                  Selected
                </Badge>
              )}
            </TabsTrigger>
          );
        })}
      </TabsList>

      {approaches.map(opt => {
        const meta = APPROACH_META[opt];
        const isSelected = selectedApproach === opt;
        return (
          <TabsContent key={opt} value={opt} className="mt-4 space-y-4">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="space-y-1 flex-1">
                <div className="flex items-center gap-2">
                  <span className={meta.accentColor}>{meta.icon}</span>
                  <p className={cn("font-semibold text-sm", meta.accentColor)}>{meta.label} — {meta.tagline}</p>
                  <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0 border", meta.effortColor)}>
                    {meta.effort}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">{meta[phase]}</p>
              </div>
              {mode === "select" && onSelect && (
                <Button
                  size="sm"
                  variant={isSelected ? "default" : "outline"}
                  className="shrink-0"
                  onClick={() => onSelect(opt)}
                  disabled={saving}
                >
                  {isSelected ? "✓ Selected" : "Select this approach"}
                </Button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {meta.bullets.map((b, i) => (
                <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                  <span className={cn("mt-1 shrink-0 h-1.5 w-1.5 rounded-full", isSelected ? meta.accentBg : "bg-muted-foreground/40")} />
                  {b}
                </div>
              ))}
            </div>

            {!isSelected && mode === "view" && (
              <p className="text-xs text-muted-foreground italic border-t pt-2">
                This is not the selected approach for this engagement. The selected approach is shown highlighted in the tab above.
              </p>
            )}
          </TabsContent>
        );
      })}
    </Tabs>
  );
}
