import { cn } from "@/lib/utils";

interface Props {
  content: string;
  className?: string;
}

function parseMarkdown(text: string): React.ReactNode[] {
  const lines = text.split("\n");
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  const inlineFormat = (line: string): React.ReactNode => {
    const parts: React.ReactNode[] = [];
    const regex = /(\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`)/g;
    let last = 0;
    let match;
    let k = 0;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > last) parts.push(line.slice(last, match.index));
      if (match[2]) parts.push(<strong key={k++}>{match[2]}</strong>);
      else if (match[3]) parts.push(<em key={k++}>{match[3]}</em>);
      else if (match[4]) parts.push(<code key={k++} className="bg-slate-100 text-slate-800 px-1 py-0.5 rounded text-xs font-mono">{match[4]}</code>);
      last = match.index + match[0].length;
    }
    if (last < line.length) parts.push(line.slice(last));
    return parts.length === 1 ? parts[0] : <>{parts}</>;
  };

  const splitCells = (row: string) =>
    row
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());

  const isTableRow = (l: string) => l.trim().startsWith("|") && l.trim().endsWith("|");
  const isSeparatorRow = (l: string) => /^\|[\s|:\-]+\|$/.test(l.trim());

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) { i++; continue; }

    if (trimmed.startsWith("### ")) {
      nodes.push(
        <h3 key={key++} className="text-sm font-bold text-foreground mt-4 mb-1.5 first:mt-0">
          {inlineFormat(trimmed.slice(4))}
        </h3>
      );
      i++;
    } else if (trimmed.startsWith("## ")) {
      nodes.push(
        <h2 key={key++} className="text-base font-semibold text-foreground mt-5 mb-2 first:mt-0 pb-1 border-b border-border">
          {inlineFormat(trimmed.slice(3))}
        </h2>
      );
      i++;
    } else if (trimmed.startsWith("# ")) {
      nodes.push(
        <h1 key={key++} className="text-lg font-bold text-foreground mt-5 mb-2 first:mt-0">
          {inlineFormat(trimmed.slice(2))}
        </h1>
      );
      i++;
    } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("* "))) {
        items.push(
          <li key={items.length} className="text-sm text-foreground leading-relaxed">
            {inlineFormat(lines[i].trim().slice(2))}
          </li>
        );
        i++;
      }
      nodes.push(<ul key={key++} className="list-disc list-inside space-y-1 my-2 pl-1">{items}</ul>);
    } else if (/^\d+\.\s/.test(trimmed)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
        items.push(
          <li key={items.length} className="text-sm text-foreground leading-relaxed">
            {inlineFormat(lines[i].trim().replace(/^\d+\.\s/, ""))}
          </li>
        );
        i++;
      }
      nodes.push(<ol key={key++} className="list-decimal list-inside space-y-1 my-2 pl-1">{items}</ol>);
    } else if (trimmed.startsWith("---") || trimmed.startsWith("***")) {
      nodes.push(<hr key={key++} className="my-3 border-border" />);
      i++;
    } else if (trimmed.startsWith("> ")) {
      nodes.push(
        <blockquote key={key++} className="border-l-4 border-primary/40 pl-3 py-0.5 my-2 text-sm text-muted-foreground italic">
          {inlineFormat(trimmed.slice(2))}
        </blockquote>
      );
      i++;
    } else if (isTableRow(trimmed)) {
      const tableLines: string[] = [];
      while (i < lines.length && isTableRow(lines[i].trim())) {
        tableLines.push(lines[i]);
        i++;
      }
      const headerCells = splitCells(tableLines[0]);
      const hasSeparator = tableLines.length > 1 && isSeparatorRow(tableLines[1]);
      const bodyRows = hasSeparator ? tableLines.slice(2) : tableLines.slice(1);
      nodes.push(
        <div key={key++} className="my-3 overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-muted/50">
                {headerCells.map((cell, ci) => (
                  <th
                    key={ci}
                    className="px-3 py-2 text-left font-semibold text-foreground border-b border-border whitespace-nowrap"
                  >
                    {inlineFormat(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => {
                const cells = splitCells(row);
                return (
                  <tr key={ri} className="border-b border-border last:border-b-0 even:bg-muted/20">
                    {cells.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2 text-foreground align-top">
                        {inlineFormat(cell)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    } else {
      nodes.push(
        <p key={key++} className="text-sm text-foreground leading-relaxed">
          {inlineFormat(trimmed)}
        </p>
      );
      i++;
    }
  }

  return nodes;
}

export function MarkdownContent({ content, className }: Props) {
  if (!content) return null;
  return (
    <div className={cn("space-y-1.5", className)}>
      {parseMarkdown(content)}
    </div>
  );
}
