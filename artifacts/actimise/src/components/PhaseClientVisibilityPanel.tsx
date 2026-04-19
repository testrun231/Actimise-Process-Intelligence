import { Eye, EyeOff, ExternalLink } from "lucide-react";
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
}

export function PhaseClientVisibilityPanel({ phase, engId }: Props) {
  const info = PHASE_VISIBILITY[phase];
  if (!info) return null;

  const previewUrl = `/portal/engagement/${engId}/${phase}?preview=1`;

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
