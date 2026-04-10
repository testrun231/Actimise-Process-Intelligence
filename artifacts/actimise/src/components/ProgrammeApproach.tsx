import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Target, TrendingUp } from "lucide-react";

export type ApproachType = "lean" | "practical" | "optimal";

interface ApproachMeta {
  label: string;
  tagline: string;
  effort: string;
  effortColor: string;
  icon: React.ReactNode;
  color: string;
  selectedBorder: string;
  selectedBg: string;
  design: string;
  enable: string;
  implement: string;
  measure: string;
  bullets: string[];
}

export const APPROACH_META: Record<ApproachType, ApproachMeta> = {
  lean: {
    label: "Lean",
    tagline: "Governance & Clarity",
    effort: "Low effort",
    effortColor: "bg-teal-100 text-teal-800 dark:bg-teal-500/10 dark:text-teal-300",
    icon: <CheckCircle2 className="h-5 w-5" />,
    color: "text-teal-700 dark:text-teal-400",
    selectedBorder: "border-teal-500",
    selectedBg: "bg-teal-50/50 dark:bg-teal-500/5",
    design: "Fix ownership, eliminate redundant steps, add governance checkpoints. No new technology procurement — works with what you have.",
    enable: "Lightweight SOPs focused on role clarity and handoff ownership. Simple one-pagers, clear RACI. Low training burden — mostly awareness sessions.",
    implement: "Minimal disruption. Changes roll out in 2–4 weeks using existing tools and team. No new system integrations required.",
    measure: "Track governance adherence, error-rate reduction, and handoff quality. Simple before/after metrics. Low reporting overhead.",
    bullets: ["No new technology required", "Fastest to implement", "Focuses on ownership & governance", "Suitable when budget is limited"],
  },
  practical: {
    label: "Practical",
    tagline: "Sensible Redesign",
    effort: "Medium effort",
    effortColor: "bg-blue-100 text-blue-800 dark:bg-blue-500/10 dark:text-blue-300",
    icon: <Target className="h-5 w-5" />,
    color: "text-blue-700 dark:text-blue-400",
    selectedBorder: "border-blue-500",
    selectedBg: "bg-blue-50/50 dark:bg-blue-500/5",
    design: "Targeted automation and process improvements using mostly existing systems. Pragmatic balance between change effort and efficiency gain.",
    enable: "Comprehensive SOPs with step-by-step procedures. Role-specific training for all affected teams. Governance framework with clear escalation paths.",
    implement: "Phased rollout over 6–12 weeks. Mix of quick wins in the first month and medium-term changes. Structured project tracking.",
    measure: "KPIs across efficiency, quality, and cost. Full ROI calculation. 30/60/90-day post-implementation reviews against baseline.",
    bullets: ["Balanced effort-to-value ratio", "Targets root causes directly", "Uses existing systems where possible", "Recommended starting point"],
  },
  optimal: {
    label: "Optimal",
    tagline: "Best Future State",
    effort: "High effort",
    effortColor: "bg-purple-100 text-purple-800 dark:bg-purple-500/10 dark:text-purple-300",
    icon: <TrendingUp className="h-5 w-5" />,
    color: "text-purple-700 dark:text-purple-400",
    selectedBorder: "border-purple-500",
    selectedBg: "bg-purple-50/50 dark:bg-purple-500/5",
    design: "Maximum efficiency with best-practice tooling. Full automation where viable. Highest implementation effort but greatest long-term return.",
    enable: "Full procedure library with role-specific training paths. E-learning modules, facilitator guides, and change communication plan. Governance board.",
    implement: "3–6 month structured programme. Change management plan, stakeholder communication, and dedicated workstreams. Executive steering group.",
    measure: "Comprehensive performance dashboard. Benchmark comparison against industry peers. Executive reporting pack. Full business-case validation.",
    bullets: ["Maximum long-term return", "Full automation potential", "Requires change management", "Best for complex or high-volume processes"],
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

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      {approaches.map(opt => {
        const meta = APPROACH_META[opt];
        const isSelected = selectedApproach === opt;
        return (
          <div
            key={opt}
            className={cn(
              "relative flex flex-col rounded-xl border-2 p-4 transition-all",
              isSelected ? [meta.selectedBorder, meta.selectedBg, "shadow-sm"] : "border-border hover:border-muted-foreground/30",
            )}
          >
            {isSelected && (
              <div className="absolute top-3 right-3">
                <Badge className="text-[10px] px-1.5 py-0 bg-primary text-primary-foreground">Selected</Badge>
              </div>
            )}
            <div className={cn("flex items-center gap-2 mb-2", meta.color)}>
              {meta.icon}
              <div>
                <p className="font-semibold text-sm">{meta.label}</p>
                <p className="text-xs text-muted-foreground">{meta.tagline}</p>
              </div>
            </div>

            <Badge variant="outline" className={cn("text-[10px] w-fit mb-2.5 px-1.5 py-0", meta.effortColor)}>
              {meta.effort}
            </Badge>

            <p className="text-xs text-muted-foreground leading-relaxed mb-3 flex-1">
              {meta[phase]}
            </p>

            <ul className="space-y-1 mb-3">
              {meta.bullets.map((b, i) => (
                <li key={i} className="flex items-start gap-1.5 text-xs text-muted-foreground">
                  <span className={cn("mt-0.5 shrink-0 h-1.5 w-1.5 rounded-full", isSelected ? meta.color.replace("text-", "bg-") : "bg-muted-foreground/40")} />
                  {b}
                </li>
              ))}
            </ul>

            {mode === "select" && onSelect && (
              <Button
                size="sm"
                variant={isSelected ? "default" : "outline"}
                className="w-full h-7 text-xs mt-auto"
                onClick={() => onSelect(opt)}
                disabled={saving}
              >
                {isSelected ? "✓ Selected" : "Select this approach"}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
