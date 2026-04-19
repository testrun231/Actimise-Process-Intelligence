import { useState } from "react";
import { Eye, EyeOff, ExternalLink, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";

const PHASE_VISIBILITY: Record<string, { clientSees: string[]; consultantOnly: string[] }> = {
  discovery: {
    clientSees: ["Problem statement", "Process scope overview", "Discovery questionnaire"],
    consultantOnly: ["Internal briefing notes", "Raw questionnaire data", "Discovery session recordings"],
  },
  capture: {
    clientSees: ["AS-IS process map", "Step-by-step walkthrough", "Evidence review form"],
    consultantOnly: ["Capture sessions & recordings", "Raw event logs", "Step scoring & AI analysis", "Process traces"],
  },
  analysis: {
    clientSees: ["Inefficiency score", "What we found summary", "Key observations", "Root causes", "Automation opportunities"],
    consultantOnly: ["Benchmark comparisons", "Diagnostic layers", "AI evidence tagging", "Internal notes"],
  },
  design: {
    clientSees: ["TO-BE process map", "Recommendations", "SOPs & standard procedures", "Market intelligence"],
    consultantOnly: ["AI iteration panel", "Programme approach config", "Automation design details"],
  },
  plan: {
    clientSees: ["Roadmap & milestones", "Project timeline", "RACI ownership matrix", "Risks & mitigations"],
    consultantOnly: ["Internal planning notes", "Milestone status controls"],
  },
  enable: {
    clientSees: ["Change management plan", "Training materials", "Governance structure"],
    consultantOnly: ["Enable gate controls", "Internal review checklist"],
  },
  implement: {
    clientSees: ["Implementation tasks & status", "Progress tracker", "Quick wins log", "Issue log"],
    consultantOnly: ["Task management controls", "Consultant dashboard"],
  },
  measure: {
    clientSees: ["KPI outcomes", "ROI analysis", "Benefits realisation summary", "Final report"],
    consultantOnly: ["Report generation controls", "Measurement config"],
  },
};

interface Props {
  phase: string;
  engId: string | number;
  compact?: boolean;
}

export function PhaseClientVisibilityPanel({ phase, engId, compact }: Props) {
  const info = PHASE_VISIBILITY[phase];
  const [expanded, setExpanded] = useState(false);
  if (!info) return null;

  const previewUrl = `/portal/engagement/${engId}/${phase}?preview=1`;

  if (compact) {
    return (
      <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/20">
        <button
          className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left"
          onClick={() => setExpanded(v => !v)}
        >
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Eye className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="text-xs font-semibold text-blue-900 dark:text-blue-200">Client visibility</span>
            <span className="text-xs text-blue-700 dark:text-blue-400 truncate hidden sm:block">
              Client sees: {info.clientSees.slice(0, 2).join(", ")}{info.clientSees.length > 2 ? ` +${info.clientSees.length - 2} more` : ""}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="ghost"
              className="h-6 text-[11px] gap-1 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 px-2"
              onClick={e => { e.stopPropagation(); window.open(previewUrl, "_blank"); }}
            >
              <ExternalLink className="h-3 w-3" />
              Preview as client
            </Button>
            {expanded ? <ChevronUp className="h-3.5 w-3.5 text-blue-500" /> : <ChevronDown className="h-3.5 w-3.5 text-blue-500" />}
          </div>
        </button>

        {expanded && (
          <div className="px-4 pb-3 border-t border-blue-200 dark:border-blue-800 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <p className="text-xs font-semibold text-green-700 dark:text-green-400 mb-1.5 flex items-center gap-1.5">
                <Eye className="h-3 w-3" /> Visible to client
              </p>
              <ul className="space-y-1">
                {info.clientSees.map(item => (
                  <li key={item} className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1.5">
                <EyeOff className="h-3 w-3" /> Consultant only
              </p>
              <ul className="space-y-1">
                {info.consultantOnly.map(item => (
                  <li key={item} className="text-xs text-slate-500 dark:text-slate-500 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/20 p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="text-sm font-medium text-blue-900 dark:text-blue-200">Client visibility for this phase</span>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs gap-1.5 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 shrink-0"
          onClick={() => window.open(previewUrl, "_blank")}
        >
          <ExternalLink className="h-3 w-3" />
          Preview as client
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <p className="text-xs font-semibold text-green-700 dark:text-green-400 mb-2 flex items-center gap-1.5">
            <Eye className="h-3 w-3" /> Visible to client
          </p>
          <ul className="space-y-1">
            {info.clientSees.map(item => (
              <li key={item} className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 flex items-center gap-1.5">
            <EyeOff className="h-3 w-3" /> Consultant only
          </p>
          <ul className="space-y-1">
            {info.consultantOnly.map(item => (
              <li key={item} className="text-xs text-slate-500 dark:text-slate-500 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
