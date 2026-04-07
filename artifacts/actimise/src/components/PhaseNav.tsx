import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { CheckCircle2, Circle } from "lucide-react";

const PHASES = [
  { num: 1, name: "Discovery", path: "discovery" },
  { num: 2, name: "Capture", path: "capture" },
  { num: 3, name: "Diagnose", path: "analysis" },
  { num: 4, name: "Design", path: "design" },
  { num: 5, name: "Plan", path: "plan" },
  { num: 6, name: "Enable", path: "enable" },
  { num: 7, name: "Implement", path: "implement" },
  { num: 8, name: "Measure", path: "measure" },
];

interface PhaseNavProps {
  engagementId: number;
  currentPhase: number;
  activePath: string;
}

export function PhaseNav({ engagementId, currentPhase, activePath }: PhaseNavProps) {
  const [, setLocation] = useLocation();

  return (
    <div className="flex items-center gap-1 overflow-x-auto pb-1">
      {PHASES.map((phase, idx) => {
        const isComplete = phase.num < currentPhase;
        const isCurrent = phase.num === currentPhase;
        const isActive = activePath.includes(phase.path);
        const isAccessible = phase.num <= currentPhase;

        return (
          <div key={phase.num} className="flex items-center">
            {idx > 0 && (
              <div className={cn("h-px w-4 flex-shrink-0", isComplete ? "bg-primary" : "bg-muted")} />
            )}
            <button
              onClick={() => isAccessible && setLocation(`/console/engagement/${engagementId}/${phase.path}`)}
              disabled={!isAccessible}
              className={cn(
                "relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all",
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : isComplete
                  ? "bg-primary/10 text-primary hover:bg-primary/20"
                  : isCurrent
                  ? "bg-primary/10 text-primary border-2 border-primary/50 hover:bg-primary/20 guide-pulse"
                  : "text-muted-foreground cursor-not-allowed opacity-50"
              )}
            >
              {isComplete ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : isCurrent && !isActive ? (
                <span className="h-3 w-3 rounded-full border-2 border-primary flex items-center justify-center">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                </span>
              ) : (
                <Circle className="h-3 w-3" />
              )}
              <span className="hidden sm:inline">{phase.name}</span>
              <span className="sm:hidden">{phase.num}</span>
              {isCurrent && !isActive && (
                <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
