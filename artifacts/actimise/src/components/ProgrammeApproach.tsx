import { useState } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Target, TrendingUp, Loader2, ChevronDown, ChevronRight } from "lucide-react";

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
    accentColor: "text-teal-600 dark:text-teal-400",
    accentBg: "bg-teal-50 dark:bg-teal-500/10",
    accentBorder: "border-teal-400 dark:border-teal-500",
    accentHeader: "bg-teal-50/60 dark:bg-teal-500/10",
    effortBadge: "bg-teal-100 text-teal-800 dark:bg-teal-500/10 dark:text-teal-300 border border-teal-200 dark:border-teal-500/30",
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    design: "Fix ownership, eliminate redundant steps, add governance checkpoints. No new technology procurement — works entirely with what you already have. Fast to deliver, low cost, low disruption.",
    enable: "Lightweight SOPs focused on role clarity and handoff ownership. Simple one-pagers and quick reference cards. Brief awareness sessions rather than formal courses — low training burden.",
    plan: "A simple prioritised action list with named owners and 2–4 week delivery sprints. Uses existing team capacity — no dedicated project resource required.",
    implement: "Minimal disruption. Changes roll out in 2–4 weeks using existing tools and team. No new system integrations or procurement required.",
    measure: "Simple before/after KPIs: error-rate reduction, handoff quality, governance adherence. Monthly check-in is sufficient. No complex dashboard or reporting infrastructure required.",
    bullets: ["No new technology or procurement", "Fastest to deliver — 2 to 4 weeks", "Focuses on ownership and governance", "Ideal when budget is limited or risk appetite is low"],
  },
  practical: {
    label: "Practical",
    tagline: "Sensible Redesign",
    effort: "Medium effort",
    accentColor: "text-blue-600 dark:text-blue-400",
    accentBg: "bg-blue-50 dark:bg-blue-500/10",
    accentBorder: "border-blue-400 dark:border-blue-500",
    accentHeader: "bg-blue-50/60 dark:bg-blue-500/10",
    effortBadge: "bg-blue-100 text-blue-800 dark:bg-blue-500/10 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30",
    icon: <Target className="h-3.5 w-3.5" />,
    design: "Targeted automation and process improvements using mostly existing systems. Pragmatic balance between change effort and efficiency gain — addresses the top root causes without a full transformation.",
    enable: "Comprehensive SOPs with step-by-step procedures. Role-specific training for all affected teams. Governance framework with clear escalation paths and a named process owner.",
    plan: "A phased 12-week roadmap — quick wins in month one, structural changes in months two and three. Includes a RAID log, named owners per workstream, and regular steering check-ins.",
    implement: "Phased rollout over 6–12 weeks. Mix of quick wins in the first month and medium-term changes. Structured project tracking with regular status reviews.",
    measure: "KPIs across efficiency, quality, and cost. Full ROI calculation. 30/60/90-day post-implementation reviews compared against the pre-change baseline.",
    bullets: ["Balanced effort-to-value ratio", "Targets root causes directly", "Uses existing systems where possible", "The recommended starting point for most engagements"],
  },
  optimal: {
    label: "Optimal",
    tagline: "Best Future State",
    effort: "High effort",
    accentColor: "text-purple-600 dark:text-purple-400",
    accentBg: "bg-purple-50 dark:bg-purple-500/10",
    accentBorder: "border-purple-400 dark:border-purple-500",
    accentHeader: "bg-purple-50/60 dark:bg-purple-500/10",
    effortBadge: "bg-purple-100 text-purple-800 dark:bg-purple-500/10 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30",
    icon: <TrendingUp className="h-3.5 w-3.5" />,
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
}

export function ProgrammeApproach({ phase, selectedApproach, onSelect, saving }: Props) {
  const approaches: ApproachType[] = ["lean", "practical", "optimal"];
  const [open, setOpen] = useState(true);
  const [browsing, setBrowsing] = useState<ApproachType | null>(null);

  const focusedApproach: ApproachType = browsing ?? selectedApproach ?? "lean";
  const focused = APPROACH_META[focusedApproach];
  const isCurrentlySelected = focusedApproach === selectedApproach;
  const canSelect = !!onSelect;

  return (
    <div className="rounded-xl border border-border overflow-hidden">
      {/* Header — always visible, clickable to collapse */}
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 bg-card hover:bg-muted/30 transition-colors text-left"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {open
            ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
            : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
          }
          <div className="min-w-0">
            <p className="font-semibold text-sm text-foreground">Programme Approach</p>
            <p className="text-xs text-muted-foreground truncate">
              {selectedApproach
                ? `${APPROACH_META[selectedApproach].label} — ${APPROACH_META[selectedApproach].tagline} selected`
                : canSelect
                  ? "Choose your implementation strategy below"
                  : "No approach selected yet"
              }
            </p>
          </div>
        </div>
        {selectedApproach && (
          <Badge className={cn("text-[10px] px-2 py-0.5 shrink-0 ml-2", APPROACH_META[selectedApproach].effortBadge)}>
            {APPROACH_META[selectedApproach].label}
          </Badge>
        )}
      </button>

      {/* Collapsible body */}
      {open && (
        <div className="border-t border-border bg-card/50 p-4 space-y-3">

          {/* Approach tabs */}
          <div className="flex gap-2 flex-wrap">
            {approaches.map(opt => {
              const meta = APPROACH_META[opt];
              const isSelected = selectedApproach === opt;
              const isFocused = focusedApproach === opt;
              return (
                <button
                  key={opt}
                  onClick={() => setBrowsing(isFocused && !isSelected ? null : opt)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all",
                    isSelected
                      ? cn(meta.accentBorder, meta.accentBg, meta.accentColor)
                      : isFocused
                        ? "border-border bg-muted text-foreground"
                        : "border-transparent bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <span className={isSelected || isFocused ? "" : "opacity-60"}>{meta.icon}</span>
                  {meta.label}
                  {isSelected && (
                    <Badge className="ml-0.5 text-[8px] px-1 py-0 h-3.5 bg-primary text-primary-foreground leading-none">
                      ✓
                    </Badge>
                  )}
                </button>
              );
            })}
          </div>

          {/* Focused approach card */}
          <div className={cn(
            "rounded-lg border overflow-hidden transition-all",
            isCurrentlySelected ? focused.accentBorder : "border-border/70"
          )}>
            {/* Card header */}
            <div className={cn("px-4 py-2.5 flex items-center gap-2 flex-wrap", isCurrentlySelected ? focused.accentHeader : "bg-muted/20")}>
              <span className={isCurrentlySelected ? focused.accentColor : "text-muted-foreground"}>
                {focused.icon}
              </span>
              <span className={cn("font-semibold text-sm", isCurrentlySelected ? focused.accentColor : "text-foreground")}>
                {focused.label} — {focused.tagline}
              </span>
              <span className={cn("text-[10px] px-2 py-0.5 rounded-full font-semibold", focused.effortBadge)}>
                {focused.effort}
              </span>
              {!isCurrentlySelected && browsing && (
                <span className="text-[10px] text-muted-foreground italic">browsing — not selected</span>
              )}
            </div>

            {/* Card body */}
            <div className="px-4 py-3 space-y-3 bg-card">
              <p className="text-sm text-muted-foreground leading-relaxed">{focused[phase]}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {focused.bullets.map((b, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                    <span className={cn(
                      "mt-1.5 shrink-0 h-1.5 w-1.5 rounded-full",
                      isCurrentlySelected
                        ? focused.accentColor.replace("text-", "bg-").split(" ")[0]
                        : "bg-muted-foreground/30"
                    )} />
                    {b}
                  </div>
                ))}
              </div>

              {/* Select button — only shown when onSelect is provided and this approach is not already selected */}
              {canSelect && !isCurrentlySelected && (
                <div className="pt-1 border-t border-border/40">
                  <Button
                    size="sm"
                    variant="outline"
                    className={cn("text-xs font-semibold", focused.accentColor, focused.accentBorder)}
                    onClick={() => onSelect(focusedApproach)}
                    disabled={saving}
                  >
                    {saving
                      ? <><Loader2 className="h-3 w-3 animate-spin mr-1.5" />Saving…</>
                      : <>Select {focused.label} approach</>
                    }
                  </Button>
                </div>
              )}

              {canSelect && isCurrentlySelected && (
                <div className="pt-1 border-t border-border/40">
                  <p className={cn("text-xs font-semibold flex items-center gap-1.5", focused.accentColor)}>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {focused.label} is your selected approach — all AI content is calibrated to this.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Footer hint */}
          {!selectedApproach && (
            <p className="text-xs text-muted-foreground">
              {canSelect
                ? "Select an approach above — it shapes the timeline, depth, and tools used across every phase of your programme."
                : "No approach has been selected for this engagement yet."
              }
            </p>
          )}
          {selectedApproach && !canSelect && (
            <p className="text-xs text-muted-foreground">
              Click the tabs above to explore what each approach means for this phase.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
