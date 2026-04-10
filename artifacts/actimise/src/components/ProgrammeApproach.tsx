import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Target, TrendingUp, Loader2 } from "lucide-react";

export type ApproachType = "lean" | "practical" | "optimal";

interface ApproachMeta {
  label: string;
  tagline: string;
  effort: string;
  accentColor: string;
  accentBg: string;
  accentBorder: string;
  accentHeader: string;
  effortBadge: string;
  icon: React.ReactNode;
  design: string;
  enable: string;
  implement: string;
  plan: string;
  measure: string;
  bullets: string[];
}

const APPROACH_META: Record<ApproachType, ApproachMeta> = {
  lean: {
    label: "Lean",
    tagline: "Governance & Clarity",
    effort: "Low effort",
    accentColor: "text-teal-700 dark:text-teal-400",
    accentBg: "bg-teal-50 dark:bg-teal-500/10",
    accentBorder: "border-teal-400 dark:border-teal-500",
    accentHeader: "bg-teal-50 dark:bg-teal-500/15",
    effortBadge: "bg-teal-100 text-teal-800 dark:bg-teal-500/10 dark:text-teal-300 border-teal-200 dark:border-teal-500/30",
    icon: <CheckCircle2 className="h-4 w-4" />,
    design: "Fix ownership, eliminate redundant steps, add governance checkpoints. No new technology procurement — works entirely with what you already have.",
    enable: "Lightweight SOPs focused on role clarity and handoff ownership. Simple one-pagers, clear RACI accountability. Low training burden — mostly awareness sessions rather than formal courses.",
    plan: "A simple prioritised action list with named owners and two-to-four week delivery sprints. Uses existing team capacity — no dedicated project resource required.",
    implement: "Minimal disruption. Changes roll out in 2–4 weeks using existing tools and team. No new system integrations or procurement required.",
    measure: "Track governance adherence, error-rate reduction, and handoff quality. Simple before/after metrics. Low reporting overhead — a monthly check-in is sufficient.",
    bullets: ["No new technology or procurement", "Fastest to deliver — 2 to 4 weeks", "Focuses on ownership and governance", "Ideal when budget is limited or risk appetite is low"],
  },
  practical: {
    label: "Practical",
    tagline: "Sensible Redesign",
    effort: "Medium effort",
    accentColor: "text-blue-700 dark:text-blue-400",
    accentBg: "bg-blue-50 dark:bg-blue-500/10",
    accentBorder: "border-blue-400 dark:border-blue-500",
    accentHeader: "bg-blue-50 dark:bg-blue-500/15",
    effortBadge: "bg-blue-100 text-blue-800 dark:bg-blue-500/10 dark:text-blue-300 border-blue-200 dark:border-blue-500/30",
    icon: <Target className="h-4 w-4" />,
    design: "Targeted automation and process improvements using mostly existing systems. Pragmatic balance between change effort and efficiency gain — addresses the top root causes without a full transformation.",
    enable: "Comprehensive SOPs with step-by-step procedures. Role-specific training for all affected teams. Governance framework with clear escalation paths and a named process owner.",
    plan: "A phased 12-week roadmap — quick wins in month one, structural changes in months two and three. Includes a RAID log, named owners per workstream, and regular steering check-ins.",
    implement: "Phased rollout over 6–12 weeks. Mix of quick wins in the first month and medium-term changes. Structured project tracking with regular status reviews.",
    measure: "KPIs across efficiency, quality, and cost. Full ROI calculation against implementation costs. 30/60/90-day post-implementation reviews compared against the pre-change baseline.",
    bullets: ["Balanced effort-to-value ratio", "Targets root causes directly", "Uses existing systems where possible", "The recommended starting point for most engagements"],
  },
  optimal: {
    label: "Optimal",
    tagline: "Best Future State",
    effort: "High effort",
    accentColor: "text-purple-700 dark:text-purple-400",
    accentBg: "bg-purple-50 dark:bg-purple-500/10",
    accentBorder: "border-purple-400 dark:border-purple-500",
    accentHeader: "bg-purple-50 dark:bg-purple-500/15",
    effortBadge: "bg-purple-100 text-purple-800 dark:bg-purple-500/10 dark:text-purple-300 border-purple-200 dark:border-purple-500/30",
    icon: <TrendingUp className="h-4 w-4" />,
    design: "Maximum efficiency with best-practice tooling. Full automation where viable, end-to-end process redesign. Highest implementation effort but greatest long-term return and competitive differentiation.",
    enable: "Full procedure library with role-specific training paths. E-learning modules, facilitator guides, and a structured change communication plan. Governance board with executive sponsorship.",
    plan: "A full programme plan with named workstreams, executive steering group, milestone gates, and a dedicated PMO track. Formal change management woven into every phase.",
    implement: "3–6 month structured programme. Formal change management plan, stakeholder communication workstream, and dedicated project management. Executive steering group required.",
    measure: "Comprehensive performance dashboard. Benchmark comparison against industry peers. Executive reporting pack. Full business-case validation at 90 days and 6 months.",
    bullets: ["Maximum long-term return on investment", "Full automation potential realised", "Requires dedicated change management resource", "Best for complex or high-volume processes with executive buy-in"],
  },
};

interface Props {
  phase: "design" | "enable" | "implement" | "plan" | "measure";
  selectedApproach: ApproachType | null;
  onSelect?: (approach: ApproachType) => void;
  saving?: boolean;
  mode?: "select" | "view";
}

export function ProgrammeApproach({ phase, selectedApproach, onSelect, saving, mode = "view" }: Props) {
  const approaches: ApproachType[] = ["lean", "practical", "optimal"];
  const [browsing, setBrowsing] = useState<ApproachType | null>(null);

  // Reset browsing state when selected approach changes
  useEffect(() => {
    setBrowsing(null);
  }, [selectedApproach]);

  const focusedApproach = browsing ?? selectedApproach ?? "practical";

  // ── SELECT MODE (consultant design page) ──────────────────────────────────
  if (mode === "select") {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {approaches.map(opt => {
            const meta = APPROACH_META[opt];
            const isSelected = selectedApproach === opt;
            return (
              <div
                key={opt}
                className={cn(
                  "relative rounded-xl border-2 overflow-hidden flex flex-col transition-all cursor-pointer group",
                  isSelected
                    ? `${meta.accentBorder} shadow-md`
                    : "border-border hover:border-border/80 hover:shadow-sm"
                )}
                onClick={() => !saving && onSelect && onSelect(opt)}
              >
                {/* Header */}
                <div className={cn("px-4 pt-4 pb-3", isSelected ? meta.accentHeader : "bg-muted/20")}>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className={isSelected ? meta.accentColor : "text-muted-foreground"}>
                        {meta.icon}
                      </span>
                      <span className={cn("font-bold text-sm", isSelected ? meta.accentColor : "text-foreground")}>
                        {meta.label}
                      </span>
                    </div>
                    {isSelected && (
                      <Badge className="text-[10px] px-1.5 py-0 h-4 bg-primary text-primary-foreground leading-none shrink-0">
                        ✓ Selected
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground font-medium">{meta.tagline}</p>
                  <span className={cn("inline-flex mt-1.5 text-[10px] px-2 py-0.5 rounded-full border font-semibold", meta.effortBadge)}>
                    {meta.effort}
                  </span>
                </div>

                {/* Description */}
                <div className="px-4 py-3 flex-1 space-y-3">
                  <p className="text-xs text-muted-foreground leading-relaxed">{meta[phase]}</p>

                  <div className="space-y-1.5">
                    {meta.bullets.map((b, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                        <span className={cn("mt-1.5 shrink-0 h-1.5 w-1.5 rounded-full", isSelected ? meta.accentColor.replace("text-", "bg-").split(" ")[0] : "bg-muted-foreground/30")} />
                        {b}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Select button */}
                <div className="px-4 pb-4 pt-2 border-t border-border/40">
                  <Button
                    size="sm"
                    variant={isSelected ? "default" : "outline"}
                    className={cn(
                      "w-full text-xs font-semibold",
                      !isSelected && "group-hover:border-primary/50"
                    )}
                    onClick={e => { e.stopPropagation(); !saving && onSelect && onSelect(opt); }}
                    disabled={saving}
                  >
                    {saving && selectedApproach === opt
                      ? <><Loader2 className="h-3 w-3 animate-spin mr-1" />Saving…</>
                      : isSelected
                        ? "✓ This approach is selected"
                        : "Select this approach"
                    }
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
        {selectedApproach && (
          <p className="text-xs text-muted-foreground">
            The <span className="font-semibold text-foreground">{APPROACH_META[selectedApproach].label}</span> approach is selected. All AI-generated content across Design, Enable, Implement, and Measure will be calibrated to this approach. You can change it at any time — just regenerate the relevant sections afterwards.
          </p>
        )}
        {!selectedApproach && (
          <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
            No approach selected yet. Choose one above to unlock approach-specific AI generation across all phases.
          </p>
        )}
      </div>
    );
  }

  // ── VIEW MODE (portal and non-design console pages) ────────────────────────
  const selected = selectedApproach ? APPROACH_META[selectedApproach] : null;
  const focused = APPROACH_META[focusedApproach];

  return (
    <div className="space-y-3">
      {/* Approach selector tabs */}
      <div className="flex gap-2 flex-wrap">
        {approaches.map(opt => {
          const meta = APPROACH_META[opt];
          const isSelected = selectedApproach === opt;
          const isFocused = focusedApproach === opt;
          return (
            <button
              key={opt}
              onClick={() => setBrowsing(opt === browsing ? null : opt)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all",
                isSelected
                  ? `${meta.accentBorder} ${meta.accentBg} ${meta.accentColor} shadow-sm`
                  : isFocused
                    ? "border-border bg-muted text-foreground"
                    : "border-transparent bg-muted/40 text-muted-foreground hover:bg-muted"
              )}
            >
              <span>{meta.icon}</span>
              {meta.label}
              {isSelected && (
                <Badge className="ml-0.5 text-[8px] px-1 py-0 h-3.5 bg-primary text-primary-foreground leading-none">
                  Selected
                </Badge>
              )}
            </button>
          );
        })}
      </div>

      {/* Focused approach card */}
      <div className={cn(
        "rounded-xl border-2 overflow-hidden",
        selectedApproach === focusedApproach && focused
          ? `${focused.accentBorder}`
          : "border-border/60"
      )}>
        <div className={cn(
          "px-4 pt-4 pb-3",
          selectedApproach === focusedApproach ? focused.accentHeader : "bg-muted/20"
        )}>
          <div className="flex items-center gap-2 flex-wrap">
            <span className={selectedApproach === focusedApproach ? focused.accentColor : "text-muted-foreground"}>
              {focused.icon}
            </span>
            <span className={cn("font-bold text-sm", selectedApproach === focusedApproach ? focused.accentColor : "text-foreground")}>
              {focused.label} — {focused.tagline}
            </span>
            <span className={cn("text-[10px] px-2 py-0.5 rounded-full border font-semibold", focused.effortBadge)}>
              {focused.effort}
            </span>
            {selectedApproach !== focusedApproach && (
              <span className="text-[10px] text-muted-foreground italic ml-1">
                (browsing — not selected)
              </span>
            )}
          </div>
        </div>

        <div className="px-4 py-3 space-y-3 bg-card">
          <p className="text-sm text-muted-foreground leading-relaxed">{focused[phase]}</p>
          <div className="grid grid-cols-2 gap-2">
            {focused.bullets.map((b, i) => (
              <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                <span className={cn(
                  "mt-1.5 shrink-0 h-1.5 w-1.5 rounded-full",
                  selectedApproach === focusedApproach
                    ? focused.accentColor.replace("text-", "bg-").split(" ")[0]
                    : "bg-muted-foreground/30"
                )} />
                {b}
              </div>
            ))}
          </div>
        </div>
      </div>

      {!selectedApproach && (
        <p className="text-xs text-muted-foreground italic">
          No approach has been selected for this engagement yet — ask your consultant to choose one in the Design phase.
        </p>
      )}
    </div>
  );
}
