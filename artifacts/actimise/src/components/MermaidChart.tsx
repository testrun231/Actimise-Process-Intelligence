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
}

/**
 * Sanitizes Mermaid flowchart syntax to fix common AI-generated issues:
 * - Parentheses inside node labels (not allowed in unquoted labels)
 * - Other special characters that break the parser
 * - Wraps problematic labels in quotes which Mermaid handles gracefully
 */
function sanitizeMermaid(raw: string): string {
  const lines = raw.split("\n");

  const fixedLines = lines.map(line => {
    const trimmed = line.trim();

    // Skip comment lines, keyword lines, and empty lines
    if (!trimmed || trimmed.startsWith("%%") || /^(flowchart|graph|subgraph|end|style|classDef|class|linkStyle|direction)\b/.test(trimmed) || trimmed === "end") {
      return line;
    }

    // Fix node labels in [...] and {...} that contain () 
    // Strategy: if a label contains parentheses, quote the entire label and strip the parens
    // Mermaid supports: node["label with spaces"] and node{"label"} for diamonds
    let fixed = line;

    // Fix unquoted square bracket labels: someId[Label text (extra)] → someId["Label text extra"]
    fixed = fixed.replace(/(\w[\w\s]*)\[([^"\[\]\n]+)\]/g, (_match, nodeId, label) => {
      if (/[(){}%#<>]/.test(label)) {
        const clean = label.replace(/[(){}%#<>]/g, " ").replace(/\s+/g, " ").trim();
        return `${nodeId}["${clean}"]`;
      }
      return _match;
    });

    // Fix unquoted diamond labels: someId{Label text (Decision)} → someId{"Label text"}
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

    return fixed;
  });

  return fixedLines.join("\n");
}

export function MermaidChart({ syntax, className }: MermaidChartProps) {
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
      // If sanitized still fails, show a useful error with the cleaned syntax
      setError(String(err?.message ?? "Diagram could not be rendered"));
    });
  }, [sanitizedSyntax]);

  if (error) {
    return (
      <div className="p-4 border border-red-200 dark:border-red-500/30 rounded bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 text-sm space-y-2">
        <p className="font-medium">The diagram could not be rendered</p>
        <p className="text-xs">Try regenerating the map — this usually resolves the issue.</p>
        <details>
          <summary className="cursor-pointer text-xs text-red-500">Technical details</summary>
          <p className="mt-1 text-xs font-mono text-red-600">{error}</p>
          <pre className="mt-1 text-xs overflow-auto whitespace-pre-wrap bg-red-100 p-2 rounded">{sanitizedSyntax}</pre>
        </details>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={className}
      style={{ minHeight: 100, overflow: "auto" }}
    />
  );
}
