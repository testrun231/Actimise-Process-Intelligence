import { useEffect, useRef, useState } from "react";
import mermaid from "mermaid";

mermaid.initialize({
  startOnLoad: false,
  theme: "default",
  flowchart: { useMaxWidth: true, htmlLabels: true },
  securityLevel: "loose",
});

let mermaidId = 0;

interface MermaidChartProps {
  syntax: string;
  className?: string;
  showLegend?: boolean;
}

/**
 * Sanitizes Mermaid flowchart syntax to fix common AI-generated issues:
 * - Parentheses inside task node labels ([...])
 * - Special characters that break the parser
 * - Preserves gateway diamonds {}, end-event double-parens (()), and loop dashed arrows
 */
function sanitizeMermaid(raw: string): string {
  const lines = raw.split("\n");

  const fixedLines = lines.map(line => {
    const trimmed = line.trim();

    // Skip empty, comment, and structural keyword lines
    if (
      !trimmed ||
      trimmed.startsWith("%%") ||
      /^(flowchart|graph|subgraph|end|style|classDef|class|linkStyle|direction)\b/.test(trimmed) ||
      trimmed === "end"
    ) {
      return line;
    }

    let fixed = line;

    // Fix unquoted square-bracket task labels that contain special chars
    // e.g. someId[Label (extra)] → someId["Label extra"]
    // Do NOT touch double-paren end events: someId(("text")) — leave alone
    fixed = fixed.replace(/(\w[\w\s]*)\[([^"\[\]\n]+)\]/g, (_match, nodeId, label) => {
      if (/[(){}%#<>]/.test(label)) {
        const clean = label.replace(/[(){}%#<>]/g, " ").replace(/\s+/g, " ").trim();
        return `${nodeId}["${clean}"]`;
      }
      return _match;
    });

    // Fix unquoted gateway diamond labels that contain parens
    // e.g. gw1{Label (Decision)} → gw1{"Label Decision"}
    fixed = fixed.replace(/(\w[\w\s]*)\{([^"{\}\n]+)\}/g, (_match, nodeId, label) => {
      if (/[()%#<>]/.test(label)) {
        const clean = label.replace(/[()%#<>]/g, " ").replace(/\s+/g, " ").trim();
        return `${nodeId}{"${clean}"}`;
      }
      return _match;
    });

    // Fix arrow labels: -->|label text (thing)|
    fixed = fixed.replace(/\|([^|\n]+)\|/g, (_match, label) => {
      if (/[(){}%#<>]/.test(label)) {
        const clean = label.replace(/[(){}%#<>]/g, " ").replace(/\s+/g, " ").trim();
        return `|${clean}|`;
      }
      return _match;
    });

    // Fix dashed loop arrow label strings that contain parens
    // e.g.: s5 -. "Supplier (no-reply)" .-> s3
    fixed = fixed.replace(/(-\.\s*")([^"]+)("\s*\.->)/, (_m, pre, label, post) => {
      const clean = label.replace(/[(){}%#<>]/g, " ").replace(/\s+/g, " ").trim();
      return `${pre}${clean}${post}`;
    });

    return fixed;
  });

  return fixedLines.join("\n");
}

const LEGEND_ITEMS = [
  { shape: "[ ]", label: "Task", color: "#3B82F6", bg: "#EFF6FF" },
  { shape: "{ }", label: "Gateway", color: "#F59E0B", bg: "#FFFBEB" },
  { shape: "(( ))", label: "End event", color: "#EF4444", bg: "#FEF2F2" },
  { shape: "-.", label: "Loop / retry", color: "#F97316", bg: "#FFF7ED" },
  { shape: "!", label: "Volume bottleneck", color: "#DC2626", bg: "#FEF2F2" },
  { shape: "P", label: "Ownership bottleneck", color: "#7C3AED", bg: "#F5F3FF" },
  { shape: "⚡", label: "Automation candidate", color: "#059669", bg: "#ECFDF5" },
  { shape: "~", label: "Evidence gap", color: "#9CA3AF", bg: "#F9FAFB" },
];

function DiagramLegend() {
  return (
    <div className="flex flex-wrap gap-2 mt-2 px-1">
      {LEGEND_ITEMS.map(item => (
        <div
          key={item.label}
          className="flex items-center gap-1.5 text-xs rounded-md border px-2 py-1"
          style={{ borderColor: item.color + "55", background: item.bg, color: item.color }}
        >
          <span className="font-mono font-bold text-[10px]">{item.shape}</span>
          <span className="text-gray-600">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

export function MermaidChart({ syntax, className, showLegend = false }: MermaidChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [sanitizedSyntax, setSanitizedSyntax] = useState<string>("");
  const idRef = useRef(`mermaid-${++mermaidId}`);

  useEffect(() => {
    if (!syntax?.trim()) return;
    const cleaned = sanitizeMermaid(syntax);
    setSanitizedSyntax(cleaned);
  }, [syntax]);

  useEffect(() => {
    if (!ref.current || !sanitizedSyntax?.trim()) return;

    setError(null);
    const id = idRef.current;

    mermaid.render(id, sanitizedSyntax).then(({ svg }) => {
      if (ref.current) ref.current.innerHTML = svg;
    }).catch((err) => {
      setError(String(err?.message ?? "Diagram could not be rendered"));
    });
  }, [sanitizedSyntax]);

  if (error) {
    return (
      <div className="space-y-2">
        <div className="p-4 border border-red-200 dark:border-red-500/30 rounded bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 text-sm space-y-2">
          <p className="font-medium">The diagram could not be rendered</p>
          <p className="text-xs">Try regenerating the map — this usually resolves the issue.</p>
          <details>
            <summary className="cursor-pointer text-xs text-red-500">Technical details</summary>
            <p className="mt-1 text-xs font-mono text-red-600">{error}</p>
            <pre className="mt-1 text-xs overflow-auto whitespace-pre-wrap bg-red-100 p-2 rounded">{sanitizedSyntax}</pre>
          </details>
        </div>
        {showLegend && <DiagramLegend />}
      </div>
    );
  }

  return (
    <div>
      <div
        ref={ref}
        className={className}
        style={{ minHeight: 100, overflow: "auto" }}
      />
      {showLegend && <DiagramLegend />}
    </div>
  );
}
