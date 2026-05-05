import { useMemo, useState } from "react";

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
  linkedStepId?: number | null;
  waitTimeMinutes?: number | null;
  handleTimeMinutes?: number | null;
  branchLabels?: { primary: string; alternate: string } | null;
  ownershipBottleneck?: boolean;
  evidenceGapFlag?: boolean;
  reworkRate?: number | null;
  isParallelTrack?: boolean | null;
  pathLabel?: string | null;
  terminatesPath?: boolean | null;
  parentGatewayStepId?: number | null;
}

// ── Extraction-meta overlay types ─────────────────────────────────────────────

export interface ProcessGateway {
  id: string;
  type: "XOR" | "AND" | "OR" | string;
  description?: string | null;
  afterStepDbId: number | null;
  afterStepName?: string | null;
  paths: Array<{ label: string; toStepDbId: number | null; toStepName?: string | null }>;
}

export interface ProcessLoop {
  id: string;
  fromStepDbId: number | null;
  backToStepDbId: number | null;
  fromStepName?: string | null;
  backToStepName?: string | null;
  triggerCondition?: string | null;
  observedFrequency?: string | null;
}

export interface ProcessEndEvent {
  id: string;
  name: string;
  description?: string | null;
  afterStepDbId: number | null;
  afterStepName?: string | null;
}

// ── Process Area types (for area-level map) ────────────────────────────────────
export interface ProcessAreaNode {
  id: number;
  name: string;
  description?: string | null;
  areaType: string;
  branchLabel?: string | null;
  sortOrder: number;
  colour?: string | null;
  isParallel: boolean;
}

export interface AreaConnectionEdge {
  id: number;
  fromAreaId: number;
  toAreaId: number;
  connectionType: string;
  label?: string | null;
  sortOrder: number;
}

export interface ProcessGraphEdge {
  id: number;
  engagementId: number;
  layer: "asis" | "tobe" | string;

  fromStepId?: number | null;
  toStepId?: number | null;

  label?: string | null;
  condition?: string | null;

  pathType: string;
  edgeType: string;

  confidence?: number | null;
  evidenceStatus?: string | null;
  notes?: string | null;
}

interface ProcessMapDiagramProps {
  steps: ProcessStep[];
  edges?: ProcessGraphEdge[];
  title?: string;
  layer?: "asis" | "tobe";
  gateways?: ProcessGateway[];
  loops?: ProcessLoop[];
  endEvents?: ProcessEndEvent[];
  onStepClick?: (step: ProcessStep) => void;
  selectedStepId?: number | null;
  areas?: ProcessAreaNode[];
  areaConnections?: AreaConnectionEdge[];
  stepCountPerArea?: Record<number, number>;
}

// ── Layout constants ──────────────────────────────────────────────────────────

const HEADER_W = 140;
const STEP_W   = 154;
const STEP_H   = 64;
const DEC_R    = 38;       // Gateway diamond half-size
const EVT_R    = 26;       // Start/end event radius
const COL_W    = STEP_W + 54;
const LANE_H   = 128;
const TOP_BAR  = 44;
const LEGEND_H = 22;
const LOOP_AREA_H = 52;    // Extra height below lanes for loop arc overlays
const FONT_SM  = 10;
const FONT_MD  = 11.5;

// ── Color palette ─────────────────────────────────────────────────────────────

const C = {
  task:       { bg: "#EFF6FF", border: "#3B82F6", text: "#1E3A8A", header: "#3B82F6" },
  decision:   { bg: "#FFFBEB", border: "#F59E0B", text: "#78350F", header: "#F59E0B" },
  parallel:   { bg: "#EEF2FF", border: "#6366F1", text: "#312E81", header: "#6366F1" },
  start:      { bg: "#ECFDF5", border: "#10B981", text: "#064E3B", header: "#10B981" },
  end:        { bg: "#FEF2F2", border: "#EF4444", text: "#7F1D1D", header: "#EF4444" },
  subprocess: { bg: "#F5F3FF", border: "#8B5CF6", text: "#4C1D95", header: "#8B5CF6" },
  message:    { bg: "#EFF6FF", border: "#0EA5E9", text: "#0C4A6E", header: "#0EA5E9" },
  timer:      { bg: "#FFF7ED", border: "#F97316", text: "#7C2D12", header: "#F97316" },
  laneEven:   "#F0F4FA",
  laneOdd:    "#FFFFFF",
  laneHeader: "#1E3A5F",
  laneBorder: "#D1D5DB",
  titleBar:   "#1E3A5F",
  bottleneck:          "#EF4444",
  ownershipBottleneck: "#7C3AED",
  evidenceGap:         "#9CA3AF",
  rework:              "#F97316",
  automation:          "#8B5CF6",
  arrowDefault:        "#6B7280",
  fanIn:               "#0EA5E9",
  bg:                  "#F1F5F9",
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function toTitleCase(text: string): string {
  if (!text) return text;
  return text.replace(/\b\w/g, c => c.toUpperCase());
}

function truncateTool(tool: string, maxChars = 22): string {
  if (!tool) return "";
  if (tool.length <= maxChars) return tool;
  return tool.slice(0, maxChars - 1) + "…";
}

function wrapText(text: string, maxChars = 22): string[] {
  const t = toTitleCase(text);
  if (t.length <= maxChars) return [t];
  const words = t.split(" ");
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

// Infer visual BPMN type from step data (used for TO-BE enrichment)
function inferVisualType(step: ProcessStep, layer: "asis" | "tobe"): string {
  if (step.stepType === "start") return "start";
  if (step.stepType === "end") return "end";
  if (step.stepType === "subprocess") return "subprocess";
  if (step.stepType === "decision") {
    // Check for parallel gateway hint
    const txt = ((step.stepName ?? "") + " " + (step.description ?? "")).toLowerCase();
    if (layer === "tobe" && /\b(parallel|concurrent|simultaneous|fork|split|join|and gateway)\b/.test(txt)) return "parallel";
    return "decision";
  }
  // Task — for TO-BE check for specialised event types
  if (layer === "tobe") {
    const txt = ((step.stepName ?? "") + " " + (step.description ?? "") + " " + (step.systemTool ?? "")).toLowerCase();
    if (/\b(email|notification|message|notify|send|receive|alert|webhook)\b/.test(txt)) return "message";
    if (/\b(wait|timer|scheduled|schedule|delay|timeout|every \d|daily|weekly|monthly|interval|trigger at)\b/.test(txt)) return "timer";
  }
  return "task";
}

// ── Arrow marker ──────────────────────────────────────────────────────────────

function ArrowMarker({ id, color }: { id: string; color: string }) {
  return (
    <marker id={id} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
      <path d="M0,0 L0,8 L8,4 z" fill={color} />
    </marker>
  );
}

// ── BPMN: Start Event ─────────────────────────────────────────────────────────
// Simplified start — small pill badge, no BPMN circle

function StartEventNode({ x, y }: { x: number; y: number }) {
  const w = 42; const h = 20;
  return (
    <g>
      <rect x={x - w / 2 + 1} y={y - h / 2 + 2} width={w} height={h} rx="10" fill="rgba(0,0,0,0.07)" />
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx="10" fill={C.start.bg} stroke={C.start.border} strokeWidth="1.5" />
      <text x={x} y={y + 4} textAnchor="middle" fontSize="9" fill={C.start.border}
        fontFamily="Inter,system-ui,sans-serif" fontWeight="700">Start</text>
    </g>
  );
}

// Simplified end — small pill badge, no BPMN circle

function EndEventNode({ x, y }: { x: number; y: number }) {
  const w = 42; const h = 20;
  return (
    <g>
      <rect x={x - w / 2 + 1} y={y - h / 2 + 2} width={w} height={h} rx="10" fill="rgba(0,0,0,0.07)" />
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx="10" fill={C.end.bg} stroke={C.end.border} strokeWidth="2" />
      <text x={x} y={y + 4} textAnchor="middle" fontSize="9" fill={C.end.border}
        fontFamily="Inter,system-ui,sans-serif" fontWeight="700">End</text>
    </g>
  );
}

// ── BPMN: Intermediate Event (Message) ────────────────────────────────────────
// Double circle with envelope icon inside

function MessageEventNode({ x, y, step, idx }: { x: number; y: number; step: ProcessStep; idx: number }) {
  const r = EVT_R;
  const col = C.message;
  const lines = wrapText(step.stepName);
  return (
    <g>
      <circle cx={x + 1} cy={y + 2} r={r} fill="rgba(0,0,0,0.07)" />
      {/* Outer ring */}
      <circle cx={x} cy={y} r={r} fill={col.bg} stroke={col.border} strokeWidth="1.5" />
      {/* Inner ring — double-circle = intermediate event */}
      <circle cx={x} cy={y} r={r - 4} fill="none" stroke={col.border} strokeWidth="1.5" />
      {/* Envelope icon */}
      <rect x={x - 10} y={y - 7} width="20" height="13" rx="1.5" fill="none" stroke={col.border} strokeWidth="1.3" />
      <polyline points={`${x - 10},${y - 7} ${x},${y - 1} ${x + 10},${y - 7}`} fill="none" stroke={col.border} strokeWidth="1.3" />
      {/* Step number + label */}
      <text x={x} y={y + r + 13} textAnchor="middle" fontSize="9" fill={col.header}
        fontFamily="Inter,system-ui,sans-serif" fontWeight="600">{idx + 1}. {lines[0]}</text>
    </g>
  );
}

// ── BPMN: Intermediate Event (Timer) ─────────────────────────────────────────
// Double circle with clock face

function TimerEventNode({ x, y, step, idx }: { x: number; y: number; step: ProcessStep; idx: number }) {
  const r = EVT_R;
  const col = C.timer;
  const lines = wrapText(step.stepName);
  return (
    <g>
      <circle cx={x + 1} cy={y + 2} r={r} fill="rgba(0,0,0,0.07)" />
      <circle cx={x} cy={y} r={r} fill={col.bg} stroke={col.border} strokeWidth="1.5" />
      <circle cx={x} cy={y} r={r - 4} fill="none" stroke={col.border} strokeWidth="1.5" />
      {/* Clock ticks */}
      {[0, 90, 180, 270].map(deg => {
        const rad = (deg * Math.PI) / 180;
        const inner = r - 9;
        const outer = r - 6;
        return (
          <line key={deg}
            x1={x + inner * Math.sin(rad)} y1={y - inner * Math.cos(rad)}
            x2={x + outer * Math.sin(rad)} y2={y - outer * Math.cos(rad)}
            stroke={col.border} strokeWidth="1.5" />
        );
      })}
      {/* Clock hands */}
      <line x1={x} y1={y} x2={x} y2={y - (r - 11)} stroke={col.border} strokeWidth="1.5" />
      <line x1={x} y1={y} x2={x + (r - 13)} y2={y} stroke={col.border} strokeWidth="1.5" />
      <text x={x} y={y + r + 13} textAnchor="middle" fontSize="9" fill={col.header}
        fontFamily="Inter,system-ui,sans-serif" fontWeight="600">{idx + 1}. {lines[0]}</text>
    </g>
  );
}

// ── Decision step — rendered as a rounded rectangle (no BPMN diamond) ─────────

function ExclusiveGatewayNode({ x, y, step, idx }: { x: number; y: number; step: ProcessStep; idx: number }) {
  const col = C.decision;
  const w = STEP_W; const h = STEP_H;
  const lines = wrapText(step.stepName);
  const strokeColor = step.isBottleneck ? C.bottleneck : col.border;
  const strokeW = step.isBottleneck ? 2.5 : 1.5;
  return (
    <g transform={`translate(${x - w / 2}, ${y - h / 2})`}>
      <rect x="2" y="3" width={w} height={h} rx="7" fill="rgba(0,0,0,0.07)" />
      <rect width={w} height={h} rx="7" fill={col.bg} stroke={strokeColor} strokeWidth={strokeW} />
      <rect width={w} height="5" rx="5" fill={col.header} />
      <rect y="3" width={w} height="2" fill={col.header} />
      <text x="9" y="22" fontSize="9" fill={col.header} fontWeight="700" fontFamily="Inter,system-ui,sans-serif">{idx + 1}</text>
      {/* Small branch icon */}
      <text x={w - 12} y="22" fontSize="10" fill={col.header} fontWeight="700" fontFamily="Inter,system-ui,sans-serif">⟁</text>
      {lines.map((ln, i) => (
        <text key={i} x={w / 2} y={lines.length === 1 ? h / 2 + 5 : 29 + i * 14}
          textAnchor="middle" fontSize={FONT_MD} fontWeight="600"
          fill={col.text} fontFamily="Inter,system-ui,sans-serif">{ln}</text>
      ))}
    </g>
  );
}

// ── Parallel step — styled rectangle with different colour ─────────────────────

function ParallelGatewayNode({ x, y, step, idx }: { x: number; y: number; step: ProcessStep; idx: number }) {
  const col = C.parallel;
  const w = STEP_W; const h = STEP_H;
  const lines = wrapText(step.stepName);
  return (
    <g transform={`translate(${x - w / 2}, ${y - h / 2})`}>
      <rect x="2" y="3" width={w} height={h} rx="7" fill="rgba(0,0,0,0.07)" />
      <rect width={w} height={h} rx="7" fill={col.bg} stroke={col.border} strokeWidth="1.5" />
      <rect width={w} height="5" rx="5" fill={col.header} />
      <rect y="3" width={w} height="2" fill={col.header} />
      <text x="9" y="22" fontSize="9" fill={col.header} fontWeight="700" fontFamily="Inter,system-ui,sans-serif">{idx + 1}</text>
      {lines.map((ln, i) => (
        <text key={i} x={w / 2} y={lines.length === 1 ? h / 2 + 5 : 29 + i * 14}
          textAnchor="middle" fontSize={FONT_MD} fontWeight="600"
          fill={col.text} fontFamily="Inter,system-ui,sans-serif">{ln}</text>
      ))}
    </g>
  );
}

// ── BPMN: Task ────────────────────────────────────────────────────────────────

function TaskNode({ x, y, step, idx }: { x: number; y: number; step: ProcessStep; idx: number }) {
  const col = C.task;
  const lines = wrapText(step.stepName);
  const isOwnerBN  = Boolean(step.ownershipBottleneck);
  const isVolBN    = step.isBottleneck;
  const isEvGap    = Boolean(step.evidenceGapFlag);

  // Priority: volume bottleneck (red) > ownership bottleneck (purple) > normal
  const strokeColor = isVolBN ? C.bottleneck : isOwnerBN ? C.ownershipBottleneck : col.border;
  const strokeW     = (isVolBN || isOwnerBN) ? 2.5 : 1.5;
  const dashArray   = isEvGap ? "6 3" : undefined;
  const clipId = `clip-task-${step.id}`;

  // Badge layout: up to 3 badge positions at top-right
  const badges: Array<{ fill: string; symbol: string }> = [];
  if (isVolBN)  badges.push({ fill: C.bottleneck, symbol: "!" });
  if (isOwnerBN && !isVolBN) badges.push({ fill: C.ownershipBottleneck, symbol: "P" });
  if (step.isAutomationCandidate && !isVolBN && !isOwnerBN) badges.push({ fill: C.automation, symbol: "⚡" });
  if (step.isRework) badges.push({ fill: C.rework, symbol: "↺" });
  if (isEvGap)  badges.push({ fill: C.evidenceGap, symbol: "?" });

  return (
    <g transform={`translate(${x - STEP_W / 2}, ${y - STEP_H / 2})`}>
      <clipPath id={clipId}>
        <rect x="3" y="3" width={STEP_W - 6} height={STEP_H - 6} rx="5" />
      </clipPath>
      {/* Drop shadow */}
      <rect x="2" y="3" width={STEP_W} height={STEP_H} rx="7" fill="rgba(0,0,0,0.07)" />
      {/* Body */}
      <rect width={STEP_W} height={STEP_H} rx="7" fill={col.bg}
        stroke={strokeColor} strokeWidth={strokeW} strokeDasharray={dashArray} />
      {/* Top colour band */}
      <rect width={STEP_W} height="5" rx="5" fill={col.header} />
      <rect y="3" width={STEP_W} height="2" fill={col.header} />
      {/* Step number */}
      <text x="9" y="22" fontSize="9" fill={col.header} fontWeight="700" fontFamily="Inter,system-ui,sans-serif">{idx + 1}</text>
      {/* Step name */}
      {lines.map((ln, i) => (
        <text key={i} x={STEP_W / 2} y={lines.length === 1 ? STEP_H / 2 + 5 : 29 + i * 14}
          textAnchor="middle" fontSize={FONT_MD} fontWeight="600"
          fill={col.text} fontFamily="Inter,system-ui,sans-serif">{ln}</text>
      ))}
      {/* System tool label */}
      {step.systemTool && (
        <text x={STEP_W / 2} y={STEP_H - 9} textAnchor="middle" fontSize={FONT_SM - 1} fill={col.border}
          fontFamily="Inter,system-ui,sans-serif" opacity="0.85"
          clipPath={`url(#${clipId})`}>{truncateTool(step.systemTool)}</text>
      )}
      {/* Badges (right-to-left so first is outermost) */}
      {badges.map((b, bi) => (
        <g key={bi} transform={`translate(${STEP_W - 14 - bi * 16}, 9)`}>
          <circle r="7" fill={b.fill} />
          <text x="0" y="4" textAnchor="middle" fontSize="9" fill="white" fontWeight="700">{b.symbol}</text>
        </g>
      ))}
    </g>
  );
}

// ── BPMN: Sub-process ────────────────────────────────────────────────────────
// Like a task but with thick border and [+] marker at bottom centre

function SubprocessNode({ x, y, step, idx }: { x: number; y: number; step: ProcessStep; idx: number }) {
  const col = C.subprocess;
  const lines = wrapText(step.stepName);
  const bw = 16; const bh = 10;

  return (
    <g transform={`translate(${x - STEP_W / 2}, ${y - STEP_H / 2})`}>
      <rect x="2" y="3" width={STEP_W} height={STEP_H} rx="7" fill="rgba(0,0,0,0.07)" />
      <rect width={STEP_W} height={STEP_H} rx="7" fill={col.bg} stroke={col.border} strokeWidth="2" />
      <rect width={STEP_W} height="5" rx="5" fill={col.header} />
      <rect y="3" width={STEP_W} height="2" fill={col.header} />
      <text x="9" y="22" fontSize="9" fill={col.header} fontWeight="700" fontFamily="Inter,system-ui,sans-serif">{idx + 1}</text>
      {lines.map((ln, i) => (
        <text key={i} x={STEP_W / 2} y={lines.length === 1 ? STEP_H / 2 + 2 : 27 + i * 13}
          textAnchor="middle" fontSize={FONT_MD} fontWeight="600"
          fill={col.text} fontFamily="Inter,system-ui,sans-serif">{ln}</text>
      ))}
      {/* [+] marker at bottom centre */}
      <rect x={STEP_W / 2 - bw / 2} y={STEP_H - bh - 2} width={bw} height={bh} rx="2"
        fill="white" stroke={col.border} strokeWidth="1.2" />
      <line x1={STEP_W / 2} y1={STEP_H - bh - 2 + 2} x2={STEP_W / 2} y2={STEP_H - 4} stroke={col.border} strokeWidth="1.2" />
      <line x1={STEP_W / 2 - bw / 2 + 3} y1={STEP_H - bh / 2 - 2} x2={STEP_W / 2 + bw / 2 - 3} y2={STEP_H - bh / 2 - 2} stroke={col.border} strokeWidth="1.2" />
    </g>
  );
}

// ── Arrow path ────────────────────────────────────────────────────────────────

function arrowPath(sx: number, sy: number, tx: number, ty: number, srcType: string, tgtType: string): string {
  const srcX = srcType === "decision" || srcType === "parallel" ? sx + DEC_R * 1.3
    : (srcType === "start" || srcType === "message" || srcType === "timer") ? sx + EVT_R : sx + STEP_W / 2;
  const tgtX = tgtType === "decision" || tgtType === "parallel" ? tx - DEC_R * 1.3
    : (tgtType === "end" || tgtType === "message" || tgtType === "timer") ? tx - EVT_R : tx - STEP_W / 2;

  if (Math.abs(sy - ty) < 4) return `M ${srcX} ${sy} L ${tgtX} ${ty}`;
  const mid = (srcX + tgtX) / 2;
  return `M ${srcX} ${sy} C ${mid} ${sy} ${mid} ${ty} ${tgtX} ${ty}`;
}

// ── Saved graph edge overlay ──────────────────────────────────────────────────

function graphEdgeColour(edge: ProcessGraphEdge): string {
  const pathType = String(edge.pathType ?? "").toLowerCase();
  const edgeType = String(edge.edgeType ?? "").toLowerCase();

  if (pathType === "dropoff" || edgeType === "termination") return "#EF4444";
  if (pathType === "escalation" || edgeType === "escalation") return "#7C3AED";
  if (pathType === "rework" || edgeType === "loop_back") return "#F97316";
  if (pathType === "exception") return "#F59E0B";
  if (pathType === "handoff" || edgeType === "handoff") return "#0EA5E9";
  if (pathType === "parallel" || edgeType === "parallel") return "#6366F1";

  return C.arrowDefault;
}

function graphEdgeDash(edge: ProcessGraphEdge): string | undefined {
  const pathType = String(edge.pathType ?? "").toLowerCase();
  const edgeType = String(edge.edgeType ?? "").toLowerCase();

  if (pathType === "exception") return "6 4";
  if (pathType === "handoff" || edgeType === "handoff") return "4 3";
  if (pathType === "parallel" || edgeType === "parallel") return "2 4";
  if (edge.evidenceStatus === "inferred") return "5 3";

  return undefined;
}

function getStepLane(step: ProcessStep): string {
  return step.swimlane || step.ownerRole || "Unassigned";
}

function buildGraphPositions(steps: ProcessStep[]) {
  const sorted = [...steps].sort((a, b) => {
    const aOrder = Number(a.sortOrder ?? 0);
    const bOrder = Number(b.sortOrder ?? 0);
    return aOrder - bOrder;
  });

  const lanes = Array.from(new Set(sorted.map(getStepLane)));

  const laneIndexByName = new Map<string, number>();
  lanes.forEach((lane, index) => laneIndexByName.set(lane, index));

  const positions: Record<number, { x: number; y: number; visualType: string; order: number }> = {};

  sorted.forEach((step, index) => {
    const laneName = getStepLane(step);
    const laneIndex = laneIndexByName.get(laneName) ?? 0;

    positions[step.id] = {
      x: HEADER_W + index * COL_W + COL_W / 2,
      y: TOP_BAR + laneIndex * LANE_H + LANE_H / 2,
      visualType: inferVisualType(step, "asis"),
      order: index,
    };
  });

  return positions;
}

function graphEdgePath(
  source: { x: number; y: number; visualType: string; order: number },
  target: { x: number; y: number; visualType: string; order: number },
  edge: ProcessGraphEdge,
): string {
  const sx =
    source.visualType === "decision" || source.visualType === "parallel"
      ? source.x + DEC_R * 1.3
      : source.visualType === "start" || source.visualType === "message" || source.visualType === "timer"
        ? source.x + EVT_R
        : source.x + STEP_W / 2;

  const tx =
    target.visualType === "decision" || target.visualType === "parallel"
      ? target.x - DEC_R * 1.3
      : target.visualType === "end" || target.visualType === "message" || target.visualType === "timer"
        ? target.x - EVT_R
        : target.x - STEP_W / 2;

  const sy = source.y;
  const ty = target.y;

  const isLoopBack =
    edge.edgeType === "loop_back" ||
    edge.pathType === "rework" ||
    target.order < source.order;

  if (isLoopBack) {
    const lift = Math.max(70, Math.abs(source.order - target.order) * 16);
    return `M ${sx} ${sy} C ${sx + 40} ${sy + lift} ${tx - 40} ${ty + lift} ${tx} ${ty}`;
  }

  if (Math.abs(sy - ty) < 4) {
    return `M ${sx} ${sy} L ${tx} ${ty}`;
  }

  const midX = (sx + tx) / 2;
  return `M ${sx} ${sy} C ${midX} ${sy} ${midX} ${ty} ${tx} ${ty}`;
}

function GraphEdgeOverlay({
  steps,
  edges,
}: {
  steps: ProcessStep[];
  edges: ProcessGraphEdge[];
}) {
  const positions = useMemo(() => buildGraphPositions(steps), [steps]);

  const drawableEdges = useMemo(() => {
    return edges.filter((edge) => {
      if (!edge.fromStepId || !edge.toStepId) return false;
      return Boolean(positions[edge.fromStepId] && positions[edge.toStepId]);
    });
  }, [edges, positions]);

  if (drawableEdges.length === 0) return null;

  return (
    <g className="process-graph-edge-overlay">
      <defs>
        {drawableEdges.map((edge) => {
          const colour = graphEdgeColour(edge);
          return (
            <marker
              key={`graph-arrow-${edge.id}`}
              id={`graph-arrow-${edge.id}`}
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,0 L0,8 L8,4 z" fill={colour} />
            </marker>
          );
        })}
      </defs>

      {drawableEdges.map((edge) => {
        const source = positions[edge.fromStepId!];
        const target = positions[edge.toStepId!];
        const colour = graphEdgeColour(edge);
        const dash = graphEdgeDash(edge);
        const path = graphEdgePath(source, target, edge);

        const label = edge.label || edge.condition;
        const labelX = (source.x + target.x) / 2;
        const labelY = (source.y + target.y) / 2 - 8;

        return (
          <g key={`graph-edge-${edge.id}`}>
            <path
              d={path}
              fill="none"
              stroke={colour}
              strokeWidth={edge.edgeType === "loop_back" ? 2.2 : 1.8}
              strokeDasharray={dash}
              opacity={0.9}
              markerEnd={`url(#graph-arrow-${edge.id})`}
            />

            {label && (
              <g>
                <rect
                  x={labelX - Math.min(90, label.length * 3.5)}
                  y={labelY - 13}
                  width={Math.min(180, Math.max(36, label.length * 7))}
                  height={18}
                  rx={9}
                  fill="white"
                  stroke={colour}
                  strokeWidth={1}
                  opacity={0.96}
                />
                <text
                  x={labelX}
                  y={labelY}
                  textAnchor="middle"
                  fontSize="9"
                  fill={colour}
                  fontFamily="Inter,system-ui,sans-serif"
                  fontWeight="700"
                >
                  {label.length > 22 ? `${label.slice(0, 21)}…` : label}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────

// ── Area-level map component ──────────────────────────────────────────────────
const AREA_BOX_W = 200;
const AREA_BOX_H = 80;
const AREA_GAP_X = 60;
const AREA_GAP_Y = 60;
const AREA_COLS  = 3; // columns in grid layout

const AREA_TYPE_COLOURS: Record<string, { bg: string; border: string; text: string; badge: string }> = {
  main:       { bg: "#EFF6FF", border: "#3B82F6", text: "#1E3A8A", badge: "#3B82F6" },
  branch:     { bg: "#FFFBEB", border: "#F59E0B", text: "#78350F", badge: "#F59E0B" },
  parallel:   { bg: "#EEF2FF", border: "#6366F1", text: "#312E81", badge: "#6366F1" },
  exception:  { bg: "#FEF2F2", border: "#EF4444", text: "#7F1D1D", badge: "#EF4444" },
  subprocess: { bg: "#F5F3FF", border: "#8B5CF6", text: "#4C1D95", badge: "#8B5CF6" },
};

function AreaLevelMap({ areas, connections, stepCountPerArea, title }: {
  areas: ProcessAreaNode[];
  connections: AreaConnectionEdge[];
  stepCountPerArea: Record<number, number>;
  title: string;
}) {
  const sorted = useMemo(() => [...areas].sort((a, b) => a.sortOrder - b.sortOrder), [areas]);

  // Position each area in a flowing grid
  const positions = useMemo(() => {
    const pos: Record<number, { x: number; y: number }> = {};
    sorted.forEach((area, i) => {
      const col = i % AREA_COLS;
      const row = Math.floor(i / AREA_COLS);
      pos[area.id] = {
        x: 20 + col * (AREA_BOX_W + AREA_GAP_X),
        y: 60 + row * (AREA_BOX_H + AREA_GAP_Y),
      };
    });
    return pos;
  }, [sorted]);

  const rows = Math.ceil(sorted.length / AREA_COLS);
  const svgW = 20 + AREA_COLS * (AREA_BOX_W + AREA_GAP_X) + 20;
  const svgH = 60 + rows * (AREA_BOX_H + AREA_GAP_Y) + 20;

  if (sorted.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground text-sm">
        No process areas defined yet. Create areas from the Steps tab sidebar.
      </div>
    );
  }

  return (
    <div className="rounded-xl border bg-white dark:bg-card overflow-x-auto">
      <div className="px-4 py-3 border-b flex items-center gap-2">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-primary"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
        <span className="text-sm font-semibold">{title} — Area Architecture</span>
        <span className="text-xs text-muted-foreground ml-1">({sorted.length} areas, {connections.length} connections)</span>
      </div>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} className="block" style={{ minWidth: svgW }}>
        <defs>
          <marker id="area-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L0,6 L8,3 z" fill="#6B7280" />
          </marker>
          <marker id="area-arrow-branch" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L0,6 L8,3 z" fill="#F59E0B" />
          </marker>
          <marker id="area-arrow-parallel" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L0,6 L8,3 z" fill="#6366F1" />
          </marker>
        </defs>

        {/* Connections */}
        {connections.map(conn => {
          const fromPos = positions[conn.fromAreaId];
          const toPos = positions[conn.toAreaId];
          if (!fromPos || !toPos) return null;
          const fx = fromPos.x + AREA_BOX_W / 2;
          const fy = fromPos.y + AREA_BOX_H / 2;
          const tx = toPos.x + AREA_BOX_W / 2;
          const ty = toPos.y + AREA_BOX_H / 2;
          const midX = (fx + tx) / 2;
          const midY = (fy + ty) / 2;
          const isDotted = conn.connectionType === "parallel";
          const arrowColour = conn.connectionType === "branch" ? "#F59E0B" : conn.connectionType === "parallel" ? "#6366F1" : "#6B7280";
          const markerId = conn.connectionType === "branch" ? "area-arrow-branch" : conn.connectionType === "parallel" ? "area-arrow-parallel" : "area-arrow";
          return (
            <g key={conn.id}>
              <line
                x1={fx} y1={fy} x2={tx} y2={ty}
                stroke={arrowColour}
                strokeWidth={1.8}
                strokeDasharray={isDotted ? "5,3" : undefined}
                markerEnd={`url(#${markerId})`}
              />
              {conn.label && (
                <text x={midX} y={midY - 5} textAnchor="middle" fontSize={9} fill={arrowColour} fontWeight="600">
                  {conn.label.length > 20 ? conn.label.slice(0, 20) + "…" : conn.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Area boxes */}
        {sorted.map(area => {
          const pos = positions[area.id];
          if (!pos) return null;
          const colour = AREA_TYPE_COLOURS[area.areaType] ?? AREA_TYPE_COLOURS.main;
          const fillBg = area.colour ?? colour.bg;
          const stepCount = stepCountPerArea[area.id] ?? 0;
          return (
            <g key={area.id}>
              <rect
                x={pos.x} y={pos.y}
                width={AREA_BOX_W} height={AREA_BOX_H}
                rx={8}
                fill={fillBg}
                stroke={colour.border}
                strokeWidth={2}
              />
              {/* Type badge */}
              <rect x={pos.x + 8} y={pos.y + 8} width={50} height={14} rx={4} fill={colour.badge} />
              <text x={pos.x + 33} y={pos.y + 19} textAnchor="middle" fontSize={8} fill="#fff" fontWeight="700" textDecoration="uppercase">
                {area.areaType}
              </text>
              {/* Name */}
              <text x={pos.x + AREA_BOX_W / 2} y={pos.y + 36} textAnchor="middle" fontSize={11} fill={colour.text} fontWeight="700">
                {area.name.length > 22 ? area.name.slice(0, 22) + "…" : area.name}
              </text>
              {/* Branch label */}
              {area.branchLabel && (
                <text x={pos.x + AREA_BOX_W / 2} y={pos.y + 50} textAnchor="middle" fontSize={8.5} fill="#78350F" fontStyle="italic">
                  {`"${area.branchLabel.slice(0, 24)}"`}
                </text>
              )}
              {/* Step count */}
              <text x={pos.x + AREA_BOX_W / 2} y={pos.y + AREA_BOX_H - 10} textAnchor="middle" fontSize={9} fill={colour.text} opacity={0.7}>
                {stepCount} step{stepCount !== 1 ? "s" : ""}
                {area.isParallel ? " · parallel" : ""}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ProcessMapDiagram({ steps, edges = [], title = "Process Map", layer = "asis", gateways = [], loops = [], endEvents = [], onStepClick, selectedStepId, areas, areaConnections, stepCountPerArea }: ProcessMapDiagramProps) {
  const sorted = useMemo(() => {
    const base = [...steps].sort((a, b) => a.sortOrder - b.sortOrder);

    // Consolidate multiple End nodes into one — keep only the LAST End node.
    // Branch paths each get an End node from extraction, but they should all
    // converge to a single shared End node on the map.
    const endNodes = base.filter(s =>
      s.stepType === "end" ||
      s.bpmnElementType === "endEvent" ||
      /^end$/i.test(s.stepName?.trim() ?? "")
    );

    if (endNodes.length <= 1) return base;

    const lastEnd = endNodes[endNodes.length - 1];
    return base.filter(s => {
      const isEnd = s.stepType === "end" ||
        s.bpmnElementType === "endEvent" ||
        /^end$/i.test(s.stepName?.trim() ?? "");
      return !isEnd || s.id === lastEnd.id;
    });
  }, [steps]);

  const visualTypes = useMemo(() =>
    sorted.map(s => inferVisualType(s, layer)), [sorted, layer]);

  const lanes = useMemo(() => {
    const names: string[] = [];
    for (const s of sorted) {
      const lane = s.swimlane || s.ownerRole || "General";
      if (!names.includes(lane)) names.push(lane);
    }
    return names;
  }, [sorted]);

  const laneOf = (s: ProcessStep) => s.swimlane || s.ownerRole || "General";

  const xOf = (col: number) => HEADER_W + col * COL_W + COL_W / 2;
  const yOf = (li: number) => TOP_BAR + li * LANE_H + LANE_H / 2;

  // ── Layout engine + explicit flow graph ────────────────────────────────────
  // Produces:
  //   stepLayout      — Map<id, {col, row}>         node positions
  //   flowConnections — Array<{from, to, label?}>   explicit arrows
  //   extraLanes      — string[]  virtual lane labels for branch rows that
  //                     exceed the swimlane count (e.g. "Via: Accepted")
  //
  // Design:
  //  • All branches from a gateway land at the SAME column, different rows.
  //  • Rows are allocated sequentially per branch — if two paths share the same
  //    swimlane they get adjacent rows to avoid overlap.
  //  • Fan-in arrows to the merge step are only drawn when the last step of a
  //    branch does NOT have terminatesPath=true (diverging-only branches are
  //    left without a merge arrow).
  //  • Extra rows beyond the swimlane count are given the branch's path label
  //    as a virtual lane header.
  const { stepLayout, flowConnections, extraLanes } = useMemo(() => {
    const layout = new Map<number, { col: number; row: number }>();
    const conns: Array<{ from: number; to: number; label?: string }> = [];
    const extraLaneMap = new Map<number, string>(); // row index → label

    const parallelStepsArr = sorted.filter(s => s.isParallelTrack);
    const branchStepsArr   = sorted.filter(s => s.pathLabel && !s.isParallelTrack);
    const mainFlowSteps    = sorted.filter(s => !s.isParallelTrack && !s.pathLabel);

    // Build decision → paths map
    const decisionPaths = new Map<number, Map<string, ProcessStep[]>>();
    for (const mStep of mainFlowSteps) {
      if (mStep.stepType !== "decision") continue;
      const mIdx = mainFlowSteps.indexOf(mStep);
      const nextDecision = mainFlowSteps.slice(mIdx + 1).find(s => s.stepType === "decision");
      const myBranches = branchStepsArr
        .filter(bs =>
          bs.sortOrder > mStep.sortOrder &&
          (!nextDecision || bs.sortOrder < nextDecision.sortOrder)
        )
        .sort((a, b) => a.sortOrder - b.sortOrder);
      if (myBranches.length === 0) continue;
      const pathMap = new Map<string, ProcessStep[]>();
      for (const branch of myBranches) {
        const label = branch.pathLabel ?? "Branch";
        if (!pathMap.has(label)) pathMap.set(label, []);
        pathMap.get(label)!.push(branch);
      }
      decisionPaths.set(mStep.id, pathMap);
    }

    // Walk main flow steps, expanding columns for branches inline
    let col = 0;
    for (let i = 0; i < mainFlowSteps.length; i++) {
      const step = mainFlowSteps[i];
      const li = lanes.indexOf(laneOf(step));
      layout.set(step.id, { col, row: li < 0 ? 0 : li });

      const myPaths = decisionPaths.get(step.id);
      if (myPaths) {
        const branchStartCol = col + 1;
        const pathsArr = Array.from(myPaths.values());
        const maxLen = pathsArr.reduce((m, p) => Math.max(m, p.length), 0);

        // Allocate a unique row per branch path.
        // Start from the decision step's row; if a path's swimlane matches a
        // previous allocation, bump it down to the next free row.
        const usedRows = new Set<number>();
        const pathRowMap = new Map<string, number>();
        const decisionRow = li < 0 ? 0 : li;
        let nextFreeRow = decisionRow;

        for (const [label, path] of myPaths) {
          const firstStepLane = laneOf(path[0]);
          const preferredRow = Math.max(
            lanes.indexOf(firstStepLane) < 0 ? decisionRow : lanes.indexOf(firstStepLane),
            nextFreeRow,
          );
          let assignedRow = preferredRow;
          while (usedRows.has(assignedRow)) assignedRow++;
          usedRows.add(assignedRow);
          pathRowMap.set(label, assignedRow);
          nextFreeRow = assignedRow + 1;

          // Register an extra lane label if this row exceeds the swimlane array
          if (assignedRow >= lanes.length) {
            extraLaneMap.set(assignedRow, label);
          }
        }

        for (const [, path] of myPaths) {
          const label = path[0]?.pathLabel ?? "Branch";
          const branchRow = pathRowMap.get(label) ?? decisionRow;

          for (let pi = 0; pi < path.length; pi++) {
            layout.set(path[pi].id, { col: branchStartCol + pi, row: branchRow });
          }

          // Fan-out: decision → first step of each path
          if (path.length > 0) {
            conns.push({ from: step.id, to: path[0].id, label: path[0].pathLabel ?? undefined });
          }
          // Within path: sequential arrows
          for (let pi = 0; pi < path.length - 1; pi++) {
            conns.push({ from: path[pi].id, to: path[pi + 1].id });
          }
          // Fan-in arrow only when the branch re-joins (last step doesn't terminate)
          const lastStep = path[path.length - 1];
          const mergeStep = mainFlowSteps[i + 1];
          if (mergeStep && path.length > 0 && !lastStep?.terminatesPath) {
            conns.push({ from: lastStep.id, to: mergeStep.id });
          }
        }
        col = branchStartCol + maxLen;
      } else {
        col++;
        if (i < mainFlowSteps.length - 1) {
          conns.push({ from: step.id, to: mainFlowSteps[i + 1].id });
        }
      }
    }

    // Parallel steps — dedicated extra row after all swimlanes
    const maxRow = Math.max(lanes.length - 1, ...Array.from(layout.values()).map(v => v.row));
    const parallelRow = maxRow + 1;
    const mainCols = mainFlowSteps.map(s => layout.get(s.id)?.col ?? 0);
    const midCol = mainCols.length > 0
      ? Math.floor((Math.min(...mainCols) + Math.max(...mainCols)) / 2)
      : 0;
    for (let i = 0; i < parallelStepsArr.length; i++) {
      layout.set(parallelStepsArr[i].id, { col: midCol + i, row: parallelRow });
    }

    // Collect extra lane labels in row order
    const extraLanesArr: string[] = [];
    const extraRowsSorted = Array.from(extraLaneMap.keys()).sort((a, b) => a - b);
    for (const row of extraRowsSorted) {
      extraLanesArr.push(extraLaneMap.get(row)!);
    }

    return { stepLayout: layout, flowConnections: conns, extraLanes: extraLanesArr };
  }, [sorted, lanes]);

  const totalCols = useMemo(() => {
    const cols = Array.from(stepLayout.values()).map(v => v.col);
    return cols.length > 0 ? Math.max(...cols) + 1 : sorted.length;
  }, [stepLayout, sorted]);

  const parallelSteps = sorted.filter(s => s.isParallelTrack);
  // allLanes = base swimlanes + any virtual branch-overflow lanes + optional parallel track
  const allLanes = [
    ...lanes,
    ...extraLanes,
    ...(parallelSteps.length > 0 ? ["Parallel Track"] : []),
  ];

  const totalW = HEADER_W + totalCols * COL_W + 40;
  const hasLoopOverlays = loops.length > 0;
  const totalH = TOP_BAR + allLanes.length * LANE_H + LEGEND_H + 12 + (hasLoopOverlays ? LOOP_AREA_H : 0);
  const lanesBottom = TOP_BAR + allLanes.length * LANE_H;

  // Lookup helpers for overlay rendering
  // colOf now returns the layout column for a step id (used by loop overlays)
  const colOf = (dbId: number | null) => dbId == null ? -1 : (stepLayout.get(dbId)?.col ?? -1);

  const laneColors = ["#EEF4FC", "#F6F9FE", "#EEF4FC", "#F6F9FE", "#EEF4FC", "#EEF4FC"];

  // Legend items
  const legendItems = useMemo(() => {
    const base = [
      { color: C.task.border, label: "Task" },
      { color: C.decision.border, label: "XOR Gateway" },
      { color: C.start.border, label: "Start" },
      { color: C.end.border, label: "End" },
      { color: C.bottleneck, label: "Bottleneck !" },
      { color: C.automation, label: "Auto ⚡" },
    ];
    if (layer === "tobe") {
      if (visualTypes.includes("parallel")) base.push({ color: C.parallel.border, label: "Parallel +" });
      if (visualTypes.includes("message")) base.push({ color: C.message.border, label: "Message ✉" });
      if (visualTypes.includes("timer")) base.push({ color: C.timer.border, label: "Timer ⏱" });
      if (visualTypes.includes("subprocess")) base.push({ color: C.subprocess.border, label: "Sub-process" });
    }
    return base;
  }, [layer, visualTypes]);

  const hasSpecialEvents = layer === "tobe" &&
    (visualTypes.includes("message") || visualTypes.includes("timer") || visualTypes.includes("parallel"));

  const [showLegend, setShowLegend] = useState(false);

  // Build legend entries for the HTML panel
  const htmlLegend = useMemo(() => {
    const entries: Array<{ shape: "circle" | "circle-thick" | "rect" | "diamond" | "event"; color: string; marker?: string; label: string; desc: string }> = [
      { shape: "circle", color: C.start.border, label: "Start event", desc: "First step of the process — thin circle" },
      { shape: "circle-thick", color: C.end.border, label: "End event", desc: "Final step — thick circle with filled centre" },
      { shape: "rect", color: C.task.border, label: "Task", desc: "Standard process activity or manual step" },
      { shape: "diamond", color: C.decision.border, marker: "×", label: "Exclusive Gateway (XOR)", desc: "Decision point — exactly one path is taken based on a condition (Yes/No, Approved/Rejected). The × is standard BPMN 2.0 notation." },
    ];
    if (layer === "tobe") {
      if (visualTypes.includes("parallel"))   entries.push({ shape: "diamond", color: C.parallel.border, marker: "+", label: "Parallel Gateway (AND)", desc: "Multiple steps happen simultaneously" });
      if (visualTypes.includes("message"))    entries.push({ shape: "event", color: C.message.border, label: "Message event", desc: "Communication between systems (email, webhook, notification)" });
      if (visualTypes.includes("timer"))      entries.push({ shape: "event", color: C.timer.border,   label: "Timer event", desc: "Automated or scheduled trigger (wait, interval, date-based)" });
      if (visualTypes.includes("subprocess")) entries.push({ shape: "rect", color: C.subprocess.border, label: "Sub-process", desc: "A complex activity that contains its own sub-steps" });
    }
    return entries;
  }, [layer, visualTypes]);

  const badgeLegend = [
    { color: C.bottleneck,          symbol: "!",  label: "Volume bottleneck",    desc: "High-volume step causing delays or queues" },
    { color: C.ownershipBottleneck, symbol: "P",  label: "Ownership bottleneck", desc: "One actor handles a disproportionate share" },
    { color: C.automation,          symbol: "⚡", label: "Automation candidate", desc: "Can be or is automated in the future state" },
    { color: C.rework,              symbol: "↺",  label: "Rework / loop",        desc: "Step is part of a rework loop or exception path" },
    { color: C.evidenceGap,         symbol: "?",  label: "Evidence gap",         desc: "Thin or contradictory evidence — confidence capped" },
  ];

  // Compute step count per area for the area-level map
  const computedStepCountPerArea = useMemo(() => {
    const counts: Record<number, number> = {};
    if (areas && areas.length > 0) {
      for (const step of steps) {
        if ((step as any).processAreaId) {
          const aId = (step as any).processAreaId as number;
          counts[aId] = (counts[aId] ?? 0) + 1;
        }
      }
    }
    return counts;
  }, [areas, steps]);

  return (
    <div className="space-y-4">
    {/* Area architecture map */}
    {areas && areas.length > 0 && (
      <AreaLevelMap
        areas={areas}
        connections={areaConnections ?? []}
        stepCountPerArea={stepCountPerArea ?? computedStepCountPerArea}
        title={title}
      />
    )}
    <div className="space-y-2">
    {/* Map key toggle */}
    <div className="flex items-center justify-end">
      <button
        onClick={() => setShowLegend(v => !v)}
        className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border bg-card hover:bg-muted transition-colors shadow-sm font-medium text-muted-foreground"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="shrink-0">
          <polygon points="7,1 13,7 7,13 1,7" fill="#FFF7ED" stroke="#F59E0B" strokeWidth="1.5"/>
          <text x="7" y="10" textAnchor="middle" fontSize="7" fill="#F59E0B" fontWeight="700">×</text>
        </svg>
        {showLegend ? "Hide map key" : "Show map key"}
      </button>
    </div>

    <div className="flex gap-3 items-start">
    <div className="overflow-auto rounded-lg border bg-card shadow-sm flex-1 min-w-0">
      <svg width={totalW} height={totalH}
        style={{ display: "block", background: C.bg, minWidth: 480 }}
        fontFamily="Inter, system-ui, sans-serif">
        <defs>
          <ArrowMarker id="arrow-default" color={C.arrowDefault} />
          <ArrowMarker id="arrow-bottleneck" color={C.bottleneck} />
          <ArrowMarker id="arrow-ownership" color={C.ownershipBottleneck} />
          <ArrowMarker id="arrow-rework" color={C.rework} />
          <ArrowMarker id="arrow-crosslink" color="#3B82F6" />
          <ArrowMarker id="arrow-message" color={C.message.border} />
          <ArrowMarker id="arrow-parallel" color={C.parallel.border} />
          <ArrowMarker id="arrow-fanin" color={C.fanIn} />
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

        {/* Pool outline (BPMN pool = the whole diagram area) */}
        <rect x="0" y={TOP_BAR} width={totalW} height={allLanes.length * LANE_H}
          fill="none" stroke={C.laneBorder} strokeWidth="1.5" />

        {/* Swim lanes */}
        {allLanes.map((lane, li) => {
          const laneY = TOP_BAR + li * LANE_H;
          const isParallelLane = lane === "Parallel Track";
          // Extra branch-overflow lanes sit beyond the base swimlanes
          const isExtraLane = !isParallelLane && li >= lanes.length;
          const bgFill = isParallelLane ? "#EEF2FF"
            : isExtraLane ? "#FFFBEB"
            : laneColors[li % laneColors.length];
          const headerFill = isParallelLane ? "#6366F1"
            : isExtraLane ? "#D97706"
            : C.laneHeader;
          return (
            <g key={`lane-${li}`}>
              <rect x={0} y={laneY} width={totalW} height={LANE_H} fill={bgFill} />
              {isExtraLane && (
                <rect x={0} y={laneY} width={totalW} height={LANE_H}
                  fill="none" stroke="#F59E0B" strokeWidth="1" strokeDasharray="6 4" opacity="0.5" />
              )}
              {/* Lane header column */}
              <rect x={0} y={laneY} width={HEADER_W} height={LANE_H} fill={headerFill} />
              {isExtraLane && (
                <text x={HEADER_W / 2} y={laneY + 13} textAnchor="middle"
                  fontSize="8" fill="rgba(255,255,255,0.7)" fontStyle="italic">
                  via
                </text>
              )}
              <text x={HEADER_W / 2} y={laneY + (isExtraLane ? LANE_H / 2 + 5 : LANE_H / 2)}
                textAnchor="middle" dominantBaseline="middle"
                fontSize="11.5" fontWeight="700" fill="white"
                transform={lane.length > 14 ? `rotate(-30, ${HEADER_W / 2}, ${laneY + LANE_H / 2})` : undefined}>
                {lane.length > 20 ? lane.slice(0, 18) + "…" : lane}
              </text>
              <line x1={0} y1={laneY + LANE_H} x2={totalW} y2={laneY + LANE_H}
                stroke={C.laneBorder} strokeWidth="1" />
              <line x1={HEADER_W} y1={laneY} x2={HEADER_W} y2={laneY + LANE_H}
                stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
            </g>
          );
        })}

        {/* Column grid lines */}
        {Array.from({ length: totalCols }, (_, ci) => (
          <line key={ci} x1={HEADER_W + ci * COL_W} y1={TOP_BAR}
            x2={HEADER_W + ci * COL_W} y2={TOP_BAR + allLanes.length * LANE_H}
            stroke={C.laneBorder} strokeWidth="0.5" strokeDasharray="4 6" opacity="0.35" />
        ))}

        {/* Saved process graph edges from process_edges */}
        <GraphEdgeOverlay steps={steps} edges={edges} />

        {/* Sequence flow arrows — drawn from explicit connection graph */}
        {edges.length === 0 && flowConnections.map((conn, ci) => {
          const fromStep = sorted.find(s => s.id === conn.from);
          const toStep   = sorted.find(s => s.id === conn.to);
          if (!fromStep || !toStep) return null;
          const posA = stepLayout.get(conn.from);
          const posB = stepLayout.get(conn.to);
          if (!posA || !posB) return null;
          const fromSi = sorted.indexOf(fromStep);
          const toSi   = sorted.indexOf(toStep);
          const vt     = visualTypes[fromSi] ?? "task";
          const vtNext = visualTypes[toSi]   ?? "task";
          const sx = xOf(posA.col);
          const sy = yOf(posA.row);
          const tx = xOf(posB.col);
          const ty = yOf(posB.row);
          const path = arrowPath(sx, sy, tx, ty, vt, vtNext);
          const isMsg   = vt === "message";
          const isRw    = fromStep.isRework;
          const isOBN   = Boolean(fromStep.ownershipBottleneck);
          // Fan-in: a branch step rejoining the main flow (it has a pathLabel, the target does not)
          const isFanIn = !!(fromStep.pathLabel && !toStep.pathLabel);
          const markerId = fromStep.isBottleneck
            ? "url(#arrow-bottleneck)"
            : isOBN    ? "url(#arrow-ownership)"
            : isRw     ? "url(#arrow-rework)"
            : isMsg    ? "url(#arrow-message)"
            : isFanIn  ? "url(#arrow-fanin)"
            : "url(#arrow-default)";
          const strokeColor = fromStep.isBottleneck ? C.bottleneck
            : isOBN   ? C.ownershipBottleneck
            : isRw    ? C.rework
            : isMsg   ? C.message.border
            : isFanIn ? C.fanIn
            : C.arrowDefault;
          const midX  = (sx + tx) / 2;
          const midY2 = (sy + ty) / 2;
          return (
            <g key={`conn-${ci}`}>
              <path d={path} fill="none" stroke={strokeColor}
                strokeWidth={(fromStep.isBottleneck || isOBN) ? 2 : 1.5}
                strokeDasharray={fromStep.isBottleneck ? "5 3" : isRw ? "4 2" : isMsg ? "6 3" : isFanIn ? "5 3" : undefined}
                markerEnd={markerId} />
              {conn.label && (
                <g>
                  <rect x={midX - 22} y={midY2 - 9} width={44} height={13} rx="3"
                    fill="#FEF9C3" stroke="#F59E0B" strokeWidth="0.8" opacity="0.95" />
                  <text x={midX} y={midY2 + 1} textAnchor="middle" fontSize="8"
                    fill="#78350F" fontFamily="Inter,system-ui,sans-serif" fontWeight="600">
                    {conn.label.slice(0, 14)}
                  </text>
                </g>
              )}
              {isFanIn && (
                <g>
                  <rect x={midX - 16} y={midY2 - 8} width={32} height={12} rx="3"
                    fill="#E0F2FE" stroke={C.fanIn} strokeWidth="0.8" opacity="0.9" />
                  <text x={midX} y={midY2 + 1} textAnchor="middle" fontSize="7.5"
                    fill="#0369A1" fontFamily="Inter,system-ui,sans-serif" fontWeight="600">
                    rejoins
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Dotted arrows from first main-flow step to parallel track steps */}
        {parallelSteps.map(ps => {
          const firstMainStep = sorted.find(s => !s.isParallelTrack);
          if (!firstMainStep) return null;
          const srcPos = stepLayout.get(firstMainStep.id);
          const tgtPos = stepLayout.get(ps.id);
          if (!srcPos || !tgtPos) return null;
          const sx = xOf(srcPos.col);
          const sy = yOf(srcPos.row) + STEP_H / 2 + 4;
          const tx = xOf(tgtPos.col);
          const ty = yOf(tgtPos.row) - STEP_H / 2 - 4;
          const midY = (sy + ty) / 2;
          return (
            <path key={`parallel-${ps.id}`}
              d={`M ${sx} ${sy} C ${sx} ${midY} ${tx} ${midY} ${tx} ${ty}`}
              fill="none" stroke="#6366F1" strokeWidth="1.5" strokeDasharray="6 4"
              markerEnd="url(#arrow-parallel)" opacity="0.7" />
          );
        })}

        {/* Cross-area link arrows (dashed blue – alternate decision branches) */}
        {sorted.map((step, si) => {
          if (!step.linkedStepId) return null;
          const linkedStep = sorted.find(s => s.id === step.linkedStepId);
          if (!linkedStep) return null;
          const isDecision = visualTypes[si] === "decision";
          const altLabel = (isDecision && step.branchLabels?.alternate) ? step.branchLabels.alternate : null;
          const posA = stepLayout.get(step.id);
          const posB = stepLayout.get(linkedStep.id);
          if (!posA || !posB) return null;
          const sx = xOf(posA.col); const sy = yOf(posA.row);
          const tx = xOf(posB.col); const ty = yOf(posB.row);
          const srcExit = sy + STEP_H / 2 + 4;
          const tgtEntry = ty - STEP_H / 2 - 4;
          const midY = (srcExit + tgtEntry) / 2;
          const midX = (sx + tx) / 2;
          return (
            <g key={`cross-${step.id}`}>
              <path
                d={`M ${sx} ${srcExit} C ${sx} ${midY} ${tx} ${midY} ${tx} ${tgtEntry}`}
                fill="none" stroke="#3B82F6" strokeWidth="1.5" strokeDasharray="6 4"
                markerEnd="url(#arrow-crosslink)" opacity="0.8" />
              {altLabel && (
                <g>
                  <rect x={midX - 20} y={midY - 9} width={40} height={13} rx="3"
                    fill="#EFF6FF" stroke="#3B82F6" strokeWidth="0.8" opacity="0.95" />
                  <text x={midX} y={midY + 1} textAnchor="middle" fontSize="8.5"
                    fill="#1E3A8A" fontFamily="Inter,system-ui,sans-serif" fontWeight="600">
                    {altLabel}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Draw arrows from dangling branch steps to the shared End node.
            A "dangling" step is one that has no natural successor in the sorted
            array (i.e. it's the last step on a branch path). Without this pass,
            those steps would show no outgoing arrow to the End node. */}
        {(() => {
          const endNode = sorted.find(s =>
            s.stepType === "end" ||
            s.bpmnElementType === "endEvent" ||
            /^end$/i.test(s.stepName?.trim() ?? "")
          );
          if (!endNode) return null;

          const endIdx = sorted.indexOf(endNode);
          const endPos = stepLayout.get(endNode.id);
          if (!endPos) return null;
          const tx = xOf(endPos.col);
          const ty = yOf(endPos.row);

          return sorted.map((step, si) => {
            if (step.id === endNode.id) return null;
            // The step immediately before End already gets an arrow from flowConnections
            if (si === endIdx - 1) return null;
            // If the next step is not the End node this step has a natural successor
            const nextStep = sorted[si + 1];
            if (nextStep && nextStep.id !== endNode.id) return null;
            // Skip start events — they never flow to End
            if (step.stepType === "start" || step.bpmnElementType === "startEvent") return null;

            const pos = stepLayout.get(step.id);
            if (!pos) return null;
            const sx = xOf(pos.col);
            const sy = yOf(pos.row);
            const vt = visualTypes[si];
            const path = arrowPath(sx, sy, tx, ty, vt, "end");

            return (
              <path key={`end-arrow-${step.id}`}
                d={path}
                fill="none"
                stroke={C.arrowDefault}
                strokeWidth="1.5"
                opacity="0.5"
                markerEnd="url(#arrow-default)"
              />
            );
          });
        })()}

        {/* Step nodes — positions from layout engine */}
        {sorted.map((step, si) => {
          const pos = stepLayout.get(step.id);
          if (!pos) return null;
          const x = xOf(pos.col);
          const y = yOf(pos.row);
          const vt = visualTypes[si];
          const isSelected = selectedStepId === step.id;
          const clickable = !!onStepClick;

          const selectionRing = isSelected ? (
            <rect
              x={x - STEP_W / 2 - 5} y={y - STEP_H / 2 - 5}
              width={STEP_W + 10} height={STEP_H + 10}
              rx="10" fill="none" stroke="#3B82F6" strokeWidth="2.5"
              strokeDasharray="5 3"
            />
          ) : null;

          const clickArea = clickable ? (
            <rect
              x={x - STEP_W / 2 - 8} y={y - STEP_H / 2 - 8}
              width={STEP_W + 16} height={STEP_H + 16}
              rx="12" fill="transparent"
              style={{ cursor: "pointer" }}
              onClick={() => onStepClick(step)}
            />
          ) : null;

          return (
            <g key={step.id}>
              {selectionRing}
              {vt === "start"      ? <StartEventNode x={x} y={y} /> :
               vt === "end"        ? <EndEventNode x={x} y={y} /> :
               vt === "decision"   ? <ExclusiveGatewayNode x={x} y={y} step={step} idx={si} /> :
               vt === "parallel"   ? <ParallelGatewayNode x={x} y={y} step={step} idx={si} /> :
               vt === "subprocess" ? <SubprocessNode x={x} y={y} step={step} idx={si} /> :
               vt === "message"    ? <MessageEventNode x={x} y={y} step={step} idx={si} /> :
               vt === "timer"      ? <TimerEventNode x={x} y={y} step={step} idx={si} /> :
                                     <TaskNode x={x} y={y} step={step} idx={si} />}
              {clickArea}
            </g>
          );
        })}

        {/* ── Gateway overlays (from extraction meta) ── */}
        {gateways.map((gw) => {
          const afterStep = gw.afterStepDbId != null ? sorted.find(s => s.id === gw.afterStepDbId) : null;
          if (!afterStep) return null;
          const afterPos = stepLayout.get(afterStep.id);
          if (!afterPos) return null;
          const cx = xOf(afterPos.col) + COL_W / 2;
          const cy = yOf(afterPos.row) - LANE_H * 0.28;
          const r = 9;
          const afterSortIdx = sorted.indexOf(afterStep);
          const nextMainStep = sorted[afterSortIdx + 1];
          const altPath = gw.paths.find(p => p.toStepDbId != null && p.toStepDbId !== nextMainStep?.id);
          const altStep = altPath?.toStepDbId != null ? sorted.find(s => s.id === altPath.toStepDbId) : null;
          const altPos = altStep ? stepLayout.get(altStep.id) : null;
          return (
            <g key={`gw-overlay-${gw.id}`}>
              {/* Alternate path arrow + label */}
              {altPath && altPos && (() => {
                const atx = xOf(altPos.col);
                const aty = yOf(altPos.row);
                const midX = (cx + atx) / 2;
                const midY = Math.max(cy, aty) + 28;
                return (
                  <g>
                    <path d={`M ${cx} ${cy + r} C ${cx} ${midY} ${atx} ${midY} ${atx} ${aty - STEP_H * 0.4}`}
                      fill="none" stroke="#F59E0B" strokeWidth="1.2" strokeDasharray="4 3"
                      markerEnd="url(#arrow-bottleneck)" opacity="0.75" />
                    {altPath.label && (
                      <text x={midX} y={midY - 3} textAnchor="middle" fontSize="7.5" fill="#92400E" fontWeight="600">
                        {altPath.label.slice(0, 12)}
                      </text>
                    )}
                  </g>
                );
              })()}
            </g>
          );
        })}

        {/* ── Loop overlays (from extraction meta) — drawn below swimlane area ── */}
        {loops.map((loop, li_idx) => {
          const fromCol = colOf(loop.fromStepDbId);
          const backCol = colOf(loop.backToStepDbId);
          if (fromCol < 0 || backCol < 0 || fromCol <= backCol) return null;
          const fx = xOf(fromCol);
          const bx = xOf(backCol);
          const loopY = lanesBottom + 10 + li_idx * 18;
          const arcMid = loopY + 24;
          const midX = (fx + bx) / 2;
          const label = loop.triggerCondition
            ? loop.triggerCondition.slice(0, 28) + (loop.triggerCondition.length > 28 ? "…" : "")
            : (loop.observedFrequency ? `(${loop.observedFrequency})` : "");
          return (
            <g key={`loop-overlay-${loop.id}`}>
              {/* Vertical drop from fromStep */}
              <line x1={fx} y1={lanesBottom} x2={fx} y2={loopY} stroke="#F97316" strokeWidth="1.2" strokeDasharray="3 2" opacity="0.7" />
              {/* Arc across to backStep */}
              <path d={`M ${fx} ${loopY} C ${fx} ${arcMid} ${bx} ${arcMid} ${bx} ${loopY}`}
                fill="none" stroke="#F97316" strokeWidth="1.4" strokeDasharray="5 3"
                markerEnd="url(#arrow-rework)" opacity="0.8" />
              {/* Vertical rise to backStep */}
              <line x1={bx} y1={loopY} x2={bx} y2={lanesBottom} stroke="#F97316" strokeWidth="1.2" strokeDasharray="3 2" opacity="0.7" />
              {/* Label */}
              {label && (
                <g>
                  <rect x={midX - 44} y={arcMid - 10} width={88} height={12} rx="3"
                    fill="white" stroke="#F97316" strokeWidth="0.8" opacity="0.9" />
                  <text x={midX} y={arcMid - 1} textAnchor="middle" fontSize="7.5" fill="#9A3412" fontWeight="500">
                    {label}
                  </text>
                </g>
              )}
              {/* Loop icon */}
              <text x={midX} y={arcMid + 14} textAnchor="middle" fontSize="8" fill="#F97316">↺</text>
            </g>
          );
        })}

        {/* ── End-event overlays (from extraction meta) ── */}
        {endEvents.map((ee) => {
          const afterStep = ee.afterStepDbId != null ? sorted.find(s => s.id === ee.afterStepDbId) : null;
          if (!afterStep) return null;
          const afterPos = stepLayout.get(afterStep.id);
          if (!afterPos) return null;
          const ex = xOf(afterPos.col) + STEP_W * 0.52 + 18;
          const ey = yOf(afterPos.row);
          const er = 9;
          return (
            <g key={`ee-overlay-${ee.id}`} title={ee.description ?? ee.name}>
              {/* Terminal circle: double ring with filled centre */}
              <circle cx={ex} cy={ey} r={er + 2} fill="#FEE2E2" stroke="#EF4444" strokeWidth="2.5" />
              <circle cx={ex} cy={ey} r={er * 0.45} fill="#EF4444" />
              {/* Label */}
              <text x={ex + er + 4} y={ey + 3.5} fontSize="8" fill="#7F1D1D" fontWeight="600">
                {(ee.name ?? "End").slice(0, 14)}
              </text>
            </g>
          );
        })}

        {/* Legend */}
        <rect x="0" y={TOP_BAR + allLanes.length * LANE_H} width={totalW} height={LEGEND_H + 12}
          fill="#F8FAFC" />
        <line x1="0" y1={TOP_BAR + allLanes.length * LANE_H} x2={totalW} y2={TOP_BAR + allLanes.length * LANE_H}
          stroke={C.laneBorder} strokeWidth="1" />
        <g transform={`translate(${HEADER_W + 8}, ${TOP_BAR + allLanes.length * LANE_H + 6})`}>
          {legendItems.map(({ color, label }, i) => (
            <g key={label} transform={`translate(${i * 118}, 0)`}>
              <rect width="10" height="10" rx="2" fill={color} opacity="0.85" />
              <text x="14" y="9" fontSize="9" fill="#6B7280" fontFamily="Inter,system-ui,sans-serif">{label}</text>
            </g>
          ))}
        </g>

        {/* BPMN note for special events on TO-BE */}
        {hasSpecialEvents && (
          <text x={totalW - 8} y={TOP_BAR + allLanes.length * LANE_H + 12}
            textAnchor="end" fontSize="8.5" fill="#9CA3AF" fontFamily="Inter,system-ui,sans-serif">
            BPMN 2.0 notation
          </text>
        )}
      </svg>
    </div>

    {/* ── HTML legend panel ──────────────────────────────────────────────────── */}
    {showLegend && <div className="shrink-0 w-52 rounded-lg border bg-card shadow-sm p-3 space-y-3 self-start sticky top-2 text-xs">
      <p className="font-semibold text-[11px] uppercase tracking-wider text-muted-foreground pb-1 border-b">
        {layer === "tobe" ? "BPMN 2.0 Notation" : "Map Symbols"}
      </p>

      <div className="space-y-2.5">
        {htmlLegend.map((entry) => (
          <div key={entry.label} className="flex items-start gap-2">
            {/* Mini symbol */}
            <div className="shrink-0 w-7 h-7 flex items-center justify-center">
              <svg width="28" height="28">
                {entry.shape === "circle" && (
                  <g>
                    <circle cx="14" cy="14" r="9" fill={entry.color + "22"} stroke={entry.color} strokeWidth="1.5" />
                    <circle cx="14" cy="14" r="3" fill={entry.color} />
                  </g>
                )}
                {entry.shape === "circle-thick" && (
                  <g>
                    <circle cx="14" cy="14" r="9" fill={entry.color + "22"} stroke={entry.color} strokeWidth="3" />
                    <circle cx="14" cy="14" r="4.5" fill={entry.color} />
                  </g>
                )}
                {entry.shape === "rect" && (
                  <rect x="3" y="6" width="22" height="15" rx="3" fill={entry.color + "22"} stroke={entry.color} strokeWidth="1.5" />
                )}
                {entry.shape === "diamond" && (
                  <g>
                    <polygon points="14,3 25,14 14,25 3,14" fill={entry.color + "22"} stroke={entry.color} strokeWidth="1.5" />
                    <text x="14" y="18" textAnchor="middle" fontSize="10" fill={entry.color} fontWeight="700">{entry.marker}</text>
                  </g>
                )}
                {entry.shape === "event" && (
                  <g>
                    <circle cx="14" cy="14" r="9" fill={entry.color + "22"} stroke={entry.color} strokeWidth="1.5" />
                    <circle cx="14" cy="14" r="6" fill="none" stroke={entry.color} strokeWidth="1.2" />
                  </g>
                )}
              </svg>
            </div>
            <div className="flex-1 min-w-0 pt-0.5">
              <p className="font-semibold text-foreground leading-tight">{entry.label}</p>
              <p className="text-muted-foreground leading-snug mt-0.5">{entry.desc}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Badge legend */}
      <div className="border-t pt-2.5 space-y-2">
        <p className="font-semibold text-[10px] uppercase tracking-wider text-muted-foreground">Step badges</p>
        {badgeLegend.map((b) => (
          <div key={b.label} className="flex items-start gap-2">
            <div className="shrink-0 w-7 h-7 flex items-center justify-center">
              <div className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold text-white" style={{ background: b.color }}>
                {b.symbol}
              </div>
            </div>
            <div className="flex-1 min-w-0 pt-0.5">
              <p className="font-semibold text-foreground">{b.label}</p>
              <p className="text-muted-foreground leading-snug">{b.desc}</p>
            </div>
          </div>
        ))}
      </div>

      {layer === "tobe" && (
        <p className="text-[10px] text-muted-foreground border-t pt-2 leading-relaxed">
          Symbols follow the BPMN 2.0 international standard for business process modelling.
        </p>
      )}
    </div>}
    </div>
    </div>
    </div>
  );
}
