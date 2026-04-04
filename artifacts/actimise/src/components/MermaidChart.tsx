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

export function MermaidChart({ syntax, className }: MermaidChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const idRef = useRef(`mermaid-${++mermaidId}`);

  useEffect(() => {
    if (!ref.current || !syntax?.trim()) return;

    setError(null);
    const id = idRef.current;

    mermaid.render(id, syntax).then(({ svg }) => {
      if (ref.current) ref.current.innerHTML = svg;
    }).catch((err) => {
      setError(String(err?.message ?? "Invalid diagram syntax"));
    });
  }, [syntax]);

  if (error) {
    return (
      <div className="p-4 border border-red-200 rounded bg-red-50 text-red-700 text-sm">
        <p className="font-medium mb-1">Diagram render error</p>
        <p className="text-xs font-mono">{error}</p>
        <details className="mt-2">
          <summary className="cursor-pointer text-xs">View raw syntax</summary>
          <pre className="mt-1 text-xs overflow-auto whitespace-pre-wrap">{syntax}</pre>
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
