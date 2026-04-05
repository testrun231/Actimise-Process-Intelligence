import { useMemo } from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ProcessStep {
  id: number;
  stepName: string;
  stepType: string;         // task | decision | start | end | subprocess
  stepClass: string;
  ownerRole?: string | null;
  swimlane?: string | null;
  systemTool?: string | null;
  description?: string | null;
  isBottleneck: boolean;
  isRework: boolean;
  isAutomationCandidate: boolean;
  isValueAdd: boolean;
  painPoints?: string | null;
  sortOrder: number;
  linkedStepId?: number | null;  // cross-area connection
}

interface ProcessMapDiagramProps {
  steps: ProcessStep[];
  title?: string;
  layer?: "asis" | "tobe";
}

// ── Layout constants ──────────────────────────────────────────────────────────

const HEADER_W = 136;    // Swimlane label column width
const STEP_W   = 154;    // Task node width
const STEP_H   = 60;     // Task node height
const DEC_R    = 40;     // Decision diamond half-size
const EVT_R    = 26;     // Start/end event radius
const COL_W    = STEP_W + 52; // Column pitch (step + gap)
const LANE_H   = 120;    // Height of each swim lane
const TOP_BAR  = 44;     // Title bar height
const FONT_SM  = 10;
const FONT_MD  = 11.5;

// ── Color palette ─────────────────────────────────────────────────────────────

const C = {
  // Step type colours
  task:       { bg: "#EFF6FF", border: "#3B82F6", text: "#1E3A8A", header: "#3B82F6" },
  decision:   { bg: "#FFFBEB", border: "#F59E0B", text: "#78350F", header: "#F59E0B" },
  start:      { bg: "#D1FAE5", border: "#10B981", text: "#064E3B", header: "#10B981" },
  end:        { bg: "#FEE2E2", border: "#EF4444", text: "#7F1D1D", header: "#EF4444" },
  subprocess: { bg: "#F5F3FF", border: "#8B5CF6", text: "#4C1D95", header: "#8B5CF6" },
  // Lanes
  laneEven:     "#F8FAFD",
  laneOdd:      "#FFFFFF",
  laneHeader:   "#1E3A5F",
  laneBorder:   "#D1D5DB",
  titleBar:     "#1E3A5F",
  // Indicators
  bottleneck:   "#EF4444",
  rework:       "#F97316",
  automation:   "#8B5CF6",
  noValue:      "#9CA3AF",
  // Canvas
  bg:           "#F1F5F9",
  arrowDefault: "#6B7280",
};

// ── Helper: wrap text ─────────────────────────────────────────────────────────

function wrapText(text: string, maxChars = 18): string[] {
  if (text.length <= maxChars) return [text];
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length > maxChars && line) {
      lines.push(line.trim());
      line = word;
    } else {
      line = (line + " " + word).trim();
    }
    if (lines.length === 2) { line = ""; break; }
  }
  if (line) lines.push(line.trim().length > maxChars ? line.trim().slice(0, maxChars - 1) + "…" : line.trim());
  return lines.slice(0, 2);
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ArrowMarker({ id, color }: { id: string; color: string }) {
  return (
    <marker id={id} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
      <path d="M0,0 L0,8 L8,4 z" fill={color} />
    </marker>
  );
}

function TaskNode({ x, y, step, idx }: { x: number; y: number; step: ProcessStep; idx: number }) {
  const type = step.stepType as keyof typeof C;
  const col = C[type] ?? C.task;
  const lines = wrapText(step.stepName);
  const hasWarn = step.isBottleneck;
  const hasPurple = step.isAutomationCandidate;
  const strokeW = hasWarn ? 2.5 : 1.5;
  const stroke = hasWarn ? C.bottleneck : col.border;

  return (
    <g transform={`translate(${x - STEP_W / 2}, ${y - STEP_H / 2})`}>
      {/* Drop shadow */}
      <rect x="2" y="3" width={STEP_W} height={STEP_H} rx="7" fill="rgba(0,0,0,0.07)" />
      {/* Body */}
      <rect width={STEP_W} height={STEP_H} rx="7" fill={col.bg} stroke={stroke} strokeWidth={strokeW} />
      {/* Top colour band */}
      <rect width={STEP_W} height="5" rx="5" fill={col.header} />
      <rect y="3" width={STEP_W} height="2" fill={col.header} />
      {/* Step number */}
      <text x="8" y="21" fontSize="9" fill={col.header} fontWeight="700" fontFamily="Inter,system-ui,sans-serif">{idx + 1}</text>
      {/* Step name */}
      {lines.map((ln, i) => (
        <text key={i} x={STEP_W / 2} y={lines.length === 1 ? STEP_H / 2 + 4 : 28 + i * 14}
          textAnchor="middle" fontSize={FONT_MD} fontWeight="600"
          fill={col.text} fontFamily="Inter,system-ui,sans-serif">{ln}</text>
      ))}
      {/* System tool label */}
      {step.systemTool && (
        <text x={STEP_W / 2} y={STEP_H - 6} textAnchor="middle" fontSize={FONT_SM - 1} fill={col.border}
          fontFamily="Inter,system-ui,sans-serif" opacity="0.85">{step.systemTool}</text>
      )}
      {/* Bottleneck badge */}
      {step.isBottleneck && (
        <g transform={`translate(${STEP_W - 14}, 9)`}>
          <circle r="7" fill={C.bottleneck} />
          <text x="0" y="4" textAnchor="middle" fontSize="9" fill="white" fontWeight="700">!</text>
        </g>
      )}
      {/* Automation badge */}
      {step.isAutomationCandidate && !step.isBottleneck && (
        <g transform={`translate(${STEP_W - 14}, 9)`}>
          <circle r="7" fill={C.automation} />
          <text x="0" y="4" textAnchor="middle" fontSize="9" fill="white">⚡</text>
        </g>
      )}
      {/* Rework badge */}
      {step.isRework && (
        <g transform={`translate(${step.isBottleneck || step.isAutomationCandidate ? STEP_W - 28 : STEP_W - 14}, 9)`}>
          <circle r="7" fill={C.rework} />
          <text x="0" y="4" textAnchor="middle" fontSize="9" fill="white">↺</text>
        </g>
      )}
    </g>
  );
}

function DecisionNode({ x, y, step, idx }: { x: number; y: number; step: ProcessStep; idx: number }) {
  const col = C.decision;
  const lines = wrapText(step.stepName, 14);
  const r = DEC_R;
  const pts = `${x},${y - r} ${x + r * 1.35},${y} ${x},${y + r} ${x - r * 1.35},${y}`;
  return (
    <g>
      <polygon points={pts.replace(/(\d+),(\d+)/g, (_, px, py) => `${+px + 1},${+py + 2}`)} fill="rgba(0,0,0,0.07)" />
      <polygon points={pts} fill={col.bg} stroke={step.isBottleneck ? C.bottleneck : col.border} strokeWidth={step.isBottleneck ? 2.5 : 1.5} />
      {lines.map((ln, i) => (
        <text key={i} x={x} y={y + (lines.length === 1 ? 4 : -5 + i * 13)}
          textAnchor="middle" fontSize={FONT_SM} fontWeight="700"
          fill={col.text} fontFamily="Inter,system-ui,sans-serif">{ln}</text>
      ))}
      <text x={x} y={y + r + 14} textAnchor="middle" fontSize="9" fill={col.header} fontFamily="Inter,system-ui,sans-serif" fontWeight="600">{idx + 1}</text>
    </g>
  );
}

function EventNode({ x, y, step, isStart }: { x: number; y: number; step: ProcessStep; isStart: boolean }) {
  const col = isStart ? C.start : C.end;
  const r = EVT_R;
  return (
    <g>
      <circle cx={x + 1} cy={y + 2} r={r} fill="rgba(0,0,0,0.08)" />
      <circle cx={x} cy={y} r={r} fill={col.bg} stroke={col.border} strokeWidth="2" />
      {!isStart && <circle cx={x} cy={y} r={r - 5} fill="none" stroke={col.border} strokeWidth="1.5" />}
      <text x={x} y={y + 4} textAnchor="middle" fontSize="14" fill={col.text}>{isStart ? "▶" : "■"}</text>
    </g>
  );
}

// ── Arrow path calculator ─────────────────────────────────────────────────────

function arrowPath(
  srcX: number, srcY: number,
  tgtX: number, tgtY: number,
  srcType: string, tgtType: string
): string {
  // Source exit point — right side of shape
  const sx = srcType === "decision" ? srcX + DEC_R * 1.35 : srcType === "start" ? srcX + EVT_R : srcX + STEP_W / 2;
  const sy = srcY;
  // Target entry point — left side of shape
  const tx = tgtType === "decision" ? tgtX - DEC_R * 1.35 : tgtType === "end" ? tgtX - EVT_R : tgtX - STEP_W / 2;
  const ty = tgtY;

  // Same-lane: straight horizontal line
  if (Math.abs(sy - ty) < 4) {
    return `M ${sx} ${sy} L ${tx} ${ty}`;
  }

  // Cross-lane: cubic bezier
  const mid = (sx + tx) / 2;
  return `M ${sx} ${sy} C ${mid} ${sy} ${mid} ${ty} ${tx} ${ty}`;
}

// ── Main diagram component ────────────────────────────────────────────────────

export function ProcessMapDiagram({ steps, title = "Process Map", layer = "asis" }: ProcessMapDiagramProps) {
  const sorted = useMemo(() =>
    [...steps].sort((a, b) => a.sortOrder - b.sortOrder), [steps]);

  const lanes = useMemo(() => {
    const names: string[] = [];
    for (const s of sorted) {
      const lane = s.swimlane || s.ownerRole || "General";
      if (!names.includes(lane)) names.push(lane);
    }
    return names;
  }, [sorted]);

  const laneOf = (s: ProcessStep) => s.swimlane || s.ownerRole || "General";

  const colOf = (s: ProcessStep) => sorted.findIndex(x => x.id === s.id);

  const xOf = (col: number) => HEADER_W + col * COL_W + COL_W / 2;
  const yOf = (laneIdx: number) => TOP_BAR + laneIdx * LANE_H + LANE_H / 2;

  const totalW = HEADER_W + sorted.length * COL_W + 40;
  const totalH = TOP_BAR + lanes.length * LANE_H + 16;

  const laneColors = ["#EEF4FC", "#F6F9FE", "#EEF4FC", "#F6F9FE", "#EEF4FC"];

  const isLabelNarrow = HEADER_W < 90;

  return (
    <div className="overflow-auto rounded-lg border bg-white shadow-sm">
      <svg
        width={totalW}
        height={totalH}
        style={{ display: "block", background: "#F1F5F9", minWidth: 480 }}
        fontFamily="Inter, system-ui, sans-serif"
      >
        <defs>
          <ArrowMarker id="arrow-default" color={C.arrowDefault} />
          <ArrowMarker id="arrow-bottleneck" color={C.bottleneck} />
          <ArrowMarker id="arrow-crosslink" color="#3B82F6" />
          <filter id="dropshadow" x="-10%" y="-10%" width="120%" height="130%">
            <feDropShadow dx="0" dy="1" stdDeviation="2" floodColor="rgba(0,0,0,0.12)" />
          </filter>
        </defs>

        {/* Title bar */}
        <rect x="0" y="0" width={totalW} height={TOP_BAR} fill={C.titleBar} />
        <text x={HEADER_W + 12} y={TOP_BAR / 2 + 6} fontSize="14" fontWeight="700" fill="white">
          {title}
        </text>
        {/* Layer badge */}
        <rect x={totalW - 90} y="10" width="76" height="24" rx="4"
          fill={layer === "tobe" ? "#10B981" : "#F59E0B"} />
        <text x={totalW - 52} y="27" textAnchor="middle" fontSize="11" fontWeight="700" fill="white">
          {layer === "tobe" ? "TO-BE" : "AS-IS"}
        </text>

        {/* Swim lanes */}
        {lanes.map((lane, li) => {
          const laneY = TOP_BAR + li * LANE_H;
          return (
            <g key={lane}>
              {/* Lane background */}
              <rect x={0} y={laneY} width={totalW} height={LANE_H}
                fill={laneColors[li % laneColors.length]} />
              {/* Lane header */}
              <rect x={0} y={laneY} width={HEADER_W} height={LANE_H} fill={C.laneHeader} />
              {/* Lane name — rotated text for narrow headers */}
              <text
                x={HEADER_W / 2}
                y={laneY + LANE_H / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="11.5"
                fontWeight="700"
                fill="white"
                transform={lane.length > 14 ? `rotate(-30, ${HEADER_W / 2}, ${laneY + LANE_H / 2})` : undefined}
              >
                {lane.length > 20 ? lane.slice(0, 18) + "…" : lane}
              </text>
              {/* Lane border bottom */}
              <line x1={0} y1={laneY + LANE_H} x2={totalW} y2={laneY + LANE_H}
                stroke={C.laneBorder} strokeWidth="1" />
              {/* Header border right */}
              <line x1={HEADER_W} y1={laneY} x2={HEADER_W} y2={laneY + LANE_H}
                stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
            </g>
          );
        })}

        {/* Outer border */}
        <rect x="0" y={TOP_BAR} width={totalW} height={totalH - TOP_BAR}
          fill="none" stroke={C.laneBorder} strokeWidth="1.5" />
        {/* Header border right (full height) */}
        <rect x="0" y={TOP_BAR} width={HEADER_W} height={totalH - TOP_BAR}
          fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1" />

        {/* Column grid lines */}
        {sorted.map((_, ci) => (
          <line key={ci} x1={HEADER_W + ci * COL_W} y1={TOP_BAR}
            x2={HEADER_W + ci * COL_W} y2={totalH}
            stroke={C.laneBorder} strokeWidth="0.5" strokeDasharray="4 6" opacity="0.4" />
        ))}

        {/* Arrows (draw behind nodes) */}
        {sorted.map((step, si) => {
          if (si >= sorted.length - 1) return null;
          const next = sorted[si + 1];
          const srcType = step.stepType;
          const tgtType = next.stepType;
          const srcLi = lanes.indexOf(laneOf(step));
          const tgtLi = lanes.indexOf(laneOf(next));
          const sx = xOf(si);
          const sy = yOf(srcLi);
          const tx = xOf(si + 1);
          const ty = yOf(tgtLi);
          const path = arrowPath(sx, sy, tx, ty, srcType, tgtType);
          const markerId = step.isBottleneck ? "url(#arrow-bottleneck)" : "url(#arrow-default)";
          const strokeColor = step.isBottleneck ? C.bottleneck : C.arrowDefault;
          return (
            <path key={step.id} d={path} fill="none" stroke={strokeColor}
              strokeWidth={step.isBottleneck ? 2 : 1.5}
              strokeDasharray={step.isBottleneck ? "5 3" : undefined}
              markerEnd={markerId} />
          );
        })}

        {/* Cross-area link arrows (dashed blue) */}
        {sorted.map((step) => {
          if (!step.linkedStepId) return null;
          const target = sorted.find(s => s.id === step.linkedStepId);
          if (!target) return null;
          const si = sorted.indexOf(step);
          const ti = sorted.indexOf(target);
          const srcLi = lanes.indexOf(laneOf(step));
          const tgtLi = lanes.indexOf(laneOf(target));
          const sx = xOf(si);
          const sy = yOf(srcLi);
          const tx = xOf(ti);
          const ty = yOf(tgtLi);
          // Draw from bottom of source to top of target
          const srcExit = sy + STEP_H / 2 + 4;
          const tgtEntry = ty - STEP_H / 2 - 4;
          const midY = (srcExit + tgtEntry) / 2;
          const d = `M ${sx} ${srcExit} C ${sx} ${midY} ${tx} ${midY} ${tx} ${tgtEntry}`;
          return (
            <path key={`cross-${step.id}-${target.id}`}
              d={d} fill="none" stroke="#3B82F6" strokeWidth="1.5"
              strokeDasharray="6 4" markerEnd="url(#arrow-crosslink)" opacity="0.8" />
          );
        })}

        {/* Step nodes (draw on top of arrows) */}
        {sorted.map((step, si) => {
          const laneIdx = lanes.indexOf(laneOf(step));
          const x = xOf(si);
          const y = yOf(laneIdx);
          const type = step.stepType;

          if (type === "start") return <EventNode key={step.id} x={x} y={y} step={step} isStart={true} />;
          if (type === "end") return <EventNode key={step.id} x={x} y={y} step={step} isStart={false} />;
          if (type === "decision") return <DecisionNode key={step.id} x={x} y={y} step={step} idx={si} />;
          return <TaskNode key={step.id} x={x} y={y} step={step} idx={si} />;
        })}

        {/* Legend */}
        <g transform={`translate(${HEADER_W + 8}, ${totalH - 2})`}>
          {[
            { color: C.task.border, label: "Task" },
            { color: C.decision.border, label: "Decision" },
            { color: C.start.border, label: "Start/End" },
            { color: C.bottleneck, label: "Bottleneck !" },
            { color: C.automation, label: "Can Automate ⚡" },
          ].map(({ color, label }, i) => (
            <g key={label} transform={`translate(${i * 130}, 0)`}>
              <rect width="10" height="10" y="-8" rx="2" fill={color} opacity="0.85" />
              <text x="14" y="1" fontSize="9" fill="#6B7280">{label}</text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
