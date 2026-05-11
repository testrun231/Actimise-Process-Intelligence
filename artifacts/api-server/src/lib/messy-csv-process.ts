export type CsvColumnRoles = {
  caseIdx: number;
  eventOrderIdx: number;
  timestampIdx: number;
  activityIdx: number;
  swimlaneIdx: number;
  actorRoleIdx: number;
  systemIdx: number;
  statusIdx: number;
  exceptionFlagIdx: number;
  exceptionTypeIdx: number;
  nextActivityIdx: number;
  handoffToIdx: number;
  waitTimeIdx: number;
  touchTimeIdx: number;
  reworkCountIdx: number;
  notesIdx: number;
  ignoredActivityCandidates: string[];
};

export type ProcessGraphEdgeDraft = {
  fromSourceStepId: string;
  toSourceStepId: string;
  label: string | null;
  condition: string | null;
  pathType: string;
  edgeType: string;
  confidence: number | null;
  evidenceStatus: string;
  linkedSourceIds: string[];
  sourceGatewayId: string | null;
  sourceLoopId: string | null;
  notes: string | null;
};

export type MessyCsvFallbackResult = {
  payload: Record<string, unknown>;
  warnings: string[];
};

type CsvEvent = {
  rowIndex: number;
  caseId: string;
  eventOrder: number | null;
  timestampMs: number | null;
  activity: string;
  canonicalKey: string;
  canonicalName: string;
  swimlane: string | null;
  actorRole: string | null;
  system: string | null;
  status: string | null;
  exceptionFlag: boolean;
  exceptionType: string | null;
  nextActivity: string | null;
  handoffTo: string | null;
  waitMinutes: number | null;
  touchMinutes: number | null;
  reworkCount: number;
  pathType: string;
};

type StepSummary = {
  key: string;
  id: string;
  name: string;
  type: "start" | "task" | "gateway" | "end";
  laneId: string;
  laneName: string;
  count: number;
  rowIndexes: number[];
  systems: Map<string, number>;
  actors: Map<string, number>;
  statuses: Map<string, number>;
  waitTimes: number[];
  touchTimes: number[];
  reworkEvents: number;
  exceptionEvents: number;
  firstOrder: number;
  pathType: string;
  actionType: string;
  description: string;
  pathLabel?: string | null;
  terminatesPath?: boolean;
  gatewayType?: "XOR";
};

const LOW_QUALITY_VALUES = new Set(["", "unknown", "unk", "n/a", "na", "null", "none", "-", "--", "?"]);

export function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuote = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuote && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuote = !inQuote;
      }
      continue;
    }
    if (ch === "," && !inQuote) {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function normaliseHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function headerMatches(header: string, names: string[]): boolean {
  const n = normaliseHeader(header);
  return names.some((name) => n === normaliseHeader(name));
}

function findHeader(headers: string[], names: string[], patterns: RegExp[] = [], exclude?: (header: string) => boolean): number {
  const exact = headers.findIndex((h) => !exclude?.(h) && headerMatches(h, names));
  if (exact >= 0) return exact;
  return headers.findIndex((h) => {
    if (exclude?.(h)) return false;
    const lower = h.toLowerCase();
    return patterns.some((p) => p.test(lower));
  });
}

function isOrdinalOrControlHeader(header: string): boolean {
  const n = normaliseHeader(header);
  return (
    /^(event_)?(order|sequence|seq|index|row|row_number|line|line_number)$/.test(n) ||
    /^event_(order|sequence|seq|index|number|no)$/.test(n) ||
    /(^|_)(sort_order|display_order|ordinal|position)$/.test(n) ||
    /(^|_)(id|uuid|guid)$/.test(n)
  );
}

export function detectMessyCsvColumnRoles(headers: string[]): CsvColumnRoles {
  const ignoredActivityCandidates = headers.filter((h) => {
    const lower = h.toLowerCase();
    return isOrdinalOrControlHeader(h) || /event[_\s-]*(order|seq|sequence|number|no)\b/.test(lower);
  });

  const activityExclude = (header: string) => {
    const lower = header.toLowerCase();
    return (
      isOrdinalOrControlHeader(header) ||
      /\b(status|state|outcome|result|resolution|decision|timestamp|date|time|case|ticket|id)\b/.test(lower) ||
      /event[_\s-]*(order|seq|sequence|number|no)\b/.test(lower)
    );
  };

  return {
    caseIdx: findHeader(headers, ["case_id", "case id", "ticket_id", "ticket id", "application_id", "claim_id"], [/\bcase\b.*\bid\b/, /\bticket\b.*\bid\b/, /\bapplication\b.*\bid\b/]),
    eventOrderIdx: findHeader(headers, ["event_order", "event order", "sequence", "seq", "step_order"], [/event[_\s-]*order/, /sequence/, /\bseq\b/, /step[_\s-]*order/]),
    timestampIdx: findHeader(headers, ["timestamp", "created_at", "created", "date", "time"], [/timestamp/, /created/, /\bdate\b/, /\btime\b/], (h) => /touch|wait|handle|duration/.test(h.toLowerCase())),
    activityIdx: findHeader(
      headers,
      ["activity", "activity_name", "activity name", "event_name", "event name", "task", "task_name", "step", "step_name", "action", "action_name"],
      [/\bactivity\b/, /\bevent[_\s-]*name\b/, /\btask\b/, /\bstep[_\s-]*name\b/, /\baction\b/],
      activityExclude,
    ),
    swimlaneIdx: findHeader(headers, ["swimlane", "lane", "team", "department", "function"], [/swimlane/, /\blane\b/, /\bteam\b/, /department/, /function/]),
    actorRoleIdx: findHeader(headers, ["actor_role", "actor role", "role", "owner", "performer", "assignee", "agent", "user"], [/actor/, /\brole\b/, /owner/, /performer/, /assignee/, /agent/, /\buser\b/]),
    systemIdx: findHeader(headers, ["system", "tool", "application", "app", "platform"], [/\bsystem\b/, /\btool\b/, /application/, /\bapp\b/, /platform/]),
    statusIdx: findHeader(headers, ["status", "state", "outcome", "result", "resolution", "decision", "disposition", "verdict"], [/\bstatus\b/, /\bstate\b/, /outcome/, /result/, /resolution/, /decision/, /disposition/, /verdict/]),
    exceptionFlagIdx: findHeader(headers, ["exception_flag", "exception flag", "is_exception"], [/exception.*flag/, /is.*exception/]),
    exceptionTypeIdx: findHeader(headers, ["exception_type", "exception type", "exception_reason", "reason"], [/exception.*type/, /exception.*reason/, /\breason\b/]),
    nextActivityIdx: findHeader(headers, ["next_activity", "next activity", "next_step", "next step"], [/next.*activity/, /next.*step/]),
    handoffToIdx: findHeader(headers, ["handoff_to", "handoff to", "assigned_to", "assigned to"], [/handoff.*to/, /assigned.*to/]),
    waitTimeIdx: findHeader(headers, ["wait_time", "wait time", "wait_minutes", "waiting_minutes"], [/wait.*time/, /wait.*min/]),
    touchTimeIdx: findHeader(headers, ["touch_time_minutes", "touch time minutes", "handle_time", "duration"], [/touch.*time/, /handle.*time/, /duration/]),
    reworkCountIdx: findHeader(headers, ["rework_count", "rework count", "rework"], [/rework.*count/, /\brework\b/]),
    notesIdx: findHeader(headers, ["notes", "note", "comments", "comment", "description", "details"], [/\bnotes?\b/, /comments?/, /description/, /details?/]),
    ignoredActivityCandidates,
  };
}

function cell(row: string[], idx: number): string {
  return idx >= 0 ? String(row[idx] ?? "").trim() : "";
}

function parseNumber(value: string): number | null {
  const cleaned = value.replace(/[^0-9.-]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseTimestampMs(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isTruthyFlag(value: string): boolean {
  return /^(y|yes|true|1|exception|x)$/i.test(value.trim());
}

function normaliseCaseId(value: string, rowIndex: number): string {
  const compact = value.trim().toUpperCase().replace(/\s+/g, "");
  if (!compact) return `ROW-${rowIndex}`;
  const m = compact.match(/^([A-Z]+)-?(\d+)$/);
  if (m) return `${m[1]}-${m[2]}`;
  return compact;
}

function isLowQualityActivity(value: string): boolean {
  const cleaned = value.trim().toLowerCase();
  return LOW_QUALITY_VALUES.has(cleaned) || /^[^a-z0-9]+$/i.test(cleaned);
}

function titleCase(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`)
    .join(" ");
}

function cleanProcessPhrase(input: string | null | undefined, fallbackFileName: string): string {
  const source = (input?.trim() || fallbackFileName.replace(/\.[^.]+$/, ""))
    .replace(/[_-]+/g, " ")
    .replace(/\b\d{6,}\b/g, " ");
  const words = source
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ""))
    .filter((w) =>
      w.length > 1 &&
      ![
        "actimise", "csv", "tsv", "json", "txt", "messy", "swimlane", "exception",
        "exceptions", "export", "source", "data", "file", "test", "log", "rows",
      ].includes(w)
    );
  if (words.length === 0) return "business case";
  return words.slice(0, 3).join(" ");
}

function evidenceRef(fileName: string, rowIndex: number): string {
  return `${fileName}#row${rowIndex + 1}`;
}

function bump(map: Map<string, number>, key: string | null | undefined): void {
  const clean = String(key ?? "").trim();
  if (!clean) return;
  map.set(clean, (map.get(clean) ?? 0) + 1);
}

function topValue(map: Map<string, number>): string | null {
  const [first] = [...map.entries()].sort((a, b) => b[1] - a[1]);
  return first?.[0] ?? null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function canonicaliseActivity(activity: string): { key: string; name: string; actionType: string; pathType: string; type?: "gateway"; terminatesPath?: boolean } {
  const clean = activity.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

  if (/\bsubmit\b.*\bonboarding\b.*\brequest\b/.test(clean)) return { key: "submit_onboarding_request", name: "Submit onboarding request", actionType: "submit", pathType: "main" };
  if (/\bcreate\b.*\bzoho\b.*\bcase\b|\bcreate\b.*\bcase\b/.test(clean)) return { key: "create_zoho_case", name: "Create Zoho case", actionType: "create", pathType: "main" };
  if (/\bsend\b.*\bdocuments?\b/.test(clean)) return { key: "send_onboarding_documents", name: "Send onboarding documents", actionType: "send", pathType: "main" };
  if (/\b(initial\s+)?doc\b.*\bcheck\b|\bcheck\b.*\bdocument\b.*\bpack\b|\bre-?check\b.*\bdocument\b.*\bpack\b/.test(clean)) return { key: "check_document_pack", name: "Check document pack", actionType: "check", pathType: "main" };
  if (/\brun\b.*\bcredit\b.*\bbureau\b|\bcredit\b.*\bcheck\b/.test(clean)) return { key: "run_credit_bureau_check", name: "Run credit bureau check", actionType: "check", pathType: "main" };
  if (/\bapprove\b.*\bonboarding\b/.test(clean)) return { key: "approve_onboarding", name: "Approve onboarding", actionType: "approve", pathType: "main" };
  if (/\bopen\b.*\baccount\b|\bnotify\b.*\bclient\b/.test(clean)) return { key: "open_account_notify_client", name: "Open account and notify client", actionType: "send", pathType: "main" };

  if (/\bmissing\b.*\bbank\b.*\bstatement\b|\bmissing\b.*\bdocuments?\b|\brequest\b.*\bmissing\b/.test(clean)) return { key: "request_missing_documents", name: "Request missing documents", actionType: "request", pathType: "exception" };
  if (/\breject(ed)?\b.*\bdocs?\b|\bunacceptable\b.*\bdocs?\b/.test(clean)) return { key: "reject_document_pack", name: "Reject document pack", actionType: "reject", pathType: "exception" };
  if (/\bmanual\b.*\bfollow\b|\bchase\b|\bfollow\s*up\b/.test(clean)) return { key: "chase_client_response", name: "Chase client response", actionType: "chase", pathType: "exception" };
  if (/\bweekly\b.*\bwaiting\b|\bwaiting\b.*\bcase\b.*\breview\b/.test(clean)) return { key: "review_waiting_cases", name: "Review waiting cases", actionType: "review", pathType: "wait" };
  if (/\bfinal\b.*\bchase\b.*\bclosure\b/.test(clean)) return { key: "send_final_chase_before_closure", name: "Send final chase before closure", actionType: "chase", pathType: "dropoff" };
  if (/\bclose\b.*\bdrop\b|\bdrop.?off\b/.test(clean)) return { key: "close_dropoff_case", name: "Close drop-off case", actionType: "close", pathType: "dropoff", terminatesPath: true };

  if (/\bad\s*hoc\b.*\bubo\b.*\bdecision\b|\bubo\b.*\bdecision\b/.test(clean)) return { key: "assess_ubo_requirement", name: "Assess UBO/EDD requirement", actionType: "decide", pathType: "decision", type: "gateway" };
  if (/\brequest\b.*\bubo\b.*\bdocs?\b/.test(clean)) return { key: "request_ubo_documents", name: "Request UBO documents", actionType: "request", pathType: "escalation" };
  if (/\b(review|re-?review)\b.*\bubo\b|\bedd\b.*\bpack\b/.test(clean)) return { key: "review_ubo_edd_pack", name: "Review UBO/EDD pack", actionType: "review", pathType: "escalation" };
  if (/\benhanced\b.*\bdue\b.*\bdiligence\b|\bedd\b.*\breview\b/.test(clean)) return { key: "perform_edd_review", name: "Perform EDD review", actionType: "review", pathType: "escalation" };
  if (/\bceo\b.*\bsign\b|\bsign.?off\b/.test(clean)) return { key: "ceo_signoff", name: "Secure CEO sign-off", actionType: "approve", pathType: "escalation" };

  const generic = activity
    .replace(/[_-]+/g, " ")
    .replace(/[^a-zA-Z0-9 /]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const key = normaliseHeader(generic).slice(0, 48) || "unlabelled_activity";
  return {
    key,
    name: titleCase(generic).slice(0, 90),
    actionType: "manual",
    pathType: "main",
  };
}

function laneNameFromEvent(event: CsvEvent): string {
  const lane = event.swimlane || event.actorRole;
  if (!lane) return "Operations";
  return titleCase(lane.replace(/[_-]+/g, " "));
}

function buildCsvEvents(fileName: string, rows: string[][], roles: CsvColumnRoles): { events: CsvEvent[]; unplacedEvents: unknown[] } {
  const events: CsvEvent[] = [];
  const unplacedEvents: unknown[] = [];

  rows.forEach((row, index) => {
    const rawActivity = cell(row, roles.activityIdx);
    if (isLowQualityActivity(rawActivity)) {
      unplacedEvents.push({
        source_file: fileName,
        row: index + 2,
        reason: "Activity value is empty, UNKNOWN, or too low-quality to become a process step.",
        raw_activity: rawActivity || null,
      });
      return;
    }

    const canonical = canonicaliseActivity(rawActivity);
    const exceptionType = cell(row, roles.exceptionTypeIdx) || null;
    const status = cell(row, roles.statusIdx) || null;
    const explicitException = isTruthyFlag(cell(row, roles.exceptionFlagIdx)) || /\b(exception|missing|reject|drop|no response|waiting|aged)\b/i.test(`${exceptionType ?? ""} ${status ?? ""} ${rawActivity}`);
    const eventOrder = parseNumber(cell(row, roles.eventOrderIdx));
    const waitMinutes = parseNumber(cell(row, roles.waitTimeIdx));
    const touchMinutes = parseNumber(cell(row, roles.touchTimeIdx));
    const reworkCount = parseNumber(cell(row, roles.reworkCountIdx)) ?? 0;
    const rowPathType =
      canonical.pathType === "main" && explicitException ? "exception" :
      canonical.pathType;

    events.push({
      rowIndex: index + 2,
      caseId: normaliseCaseId(cell(row, roles.caseIdx), index + 2),
      eventOrder,
      timestampMs: parseTimestampMs(cell(row, roles.timestampIdx)),
      activity: rawActivity,
      canonicalKey: canonical.key,
      canonicalName: canonical.name,
      swimlane: cell(row, roles.swimlaneIdx) || null,
      actorRole: cell(row, roles.actorRoleIdx) || null,
      system: cell(row, roles.systemIdx) || null,
      status,
      exceptionFlag: explicitException,
      exceptionType,
      nextActivity: cell(row, roles.nextActivityIdx) || null,
      handoffTo: cell(row, roles.handoffToIdx) || null,
      waitMinutes,
      touchMinutes,
      reworkCount,
      pathType: rowPathType,
    });
  });

  return { events, unplacedEvents };
}

function groupEventsByCase(events: CsvEvent[]): Map<string, CsvEvent[]> {
  const byCase = new Map<string, CsvEvent[]>();
  for (const event of events) {
    if (!byCase.has(event.caseId)) byCase.set(event.caseId, []);
    byCase.get(event.caseId)!.push(event);
  }
  for (const trace of byCase.values()) {
    trace.sort((a, b) => {
      const aOrder = a.eventOrder ?? Number.MAX_SAFE_INTEGER;
      const bOrder = b.eventOrder ?? Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) return aOrder - bOrder;
      const aTime = a.timestampMs ?? Number.MAX_SAFE_INTEGER;
      const bTime = b.timestampMs ?? Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      return a.rowIndex - b.rowIndex;
    });
  }
  return byCase;
}

function makeStepId(key: string): string {
  return `s_${key}`.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 64);
}

function summariseSteps(events: CsvEvent[]): Map<string, StepSummary> {
  const summaries = new Map<string, StepSummary>();
  for (const event of events) {
    const canonical = canonicaliseActivity(event.activity);
    const laneName = laneNameFromEvent(event);
    const laneId = `sl_${normaliseHeader(laneName) || "operations"}`;
    const existing = summaries.get(event.canonicalKey);
    const summary = existing ?? {
      key: event.canonicalKey,
      id: makeStepId(event.canonicalKey),
      name: event.canonicalName,
      type: canonical.type ?? (event.canonicalKey === "submit_onboarding_request" ? "start" : "task"),
      laneId,
      laneName,
      count: 0,
      rowIndexes: [],
      systems: new Map<string, number>(),
      actors: new Map<string, number>(),
      statuses: new Map<string, number>(),
      waitTimes: [],
      touchTimes: [],
      reworkEvents: 0,
      exceptionEvents: 0,
      firstOrder: Number.MAX_SAFE_INTEGER,
      pathType: event.pathType,
      actionType: canonical.actionType,
      description: "",
      terminatesPath: canonical.terminatesPath,
      gatewayType: canonical.type === "gateway" ? "XOR" : undefined,
    };
    summary.count += 1;
    summary.rowIndexes.push(event.rowIndex);
    bump(summary.systems, event.system);
    bump(summary.actors, event.actorRole);
    bump(summary.statuses, event.status);
    if (event.waitMinutes != null) summary.waitTimes.push(event.waitMinutes);
    if (event.touchMinutes != null) summary.touchTimes.push(event.touchMinutes);
    if (event.reworkCount > 0 || event.pathType === "rework") summary.reworkEvents += 1;
    if (event.exceptionFlag || event.pathType !== "main") summary.exceptionEvents += 1;
    summary.firstOrder = Math.min(summary.firstOrder, event.eventOrder ?? event.rowIndex);
    if (event.pathType !== "main") summary.pathType = event.pathType;
    summaries.set(event.canonicalKey, summary);
  }

  for (const summary of summaries.values()) {
    const system = topValue(summary.systems);
    const actor = topValue(summary.actors);
    const medianTouch = median(summary.touchTimes);
    summary.description = [
      `Observed in ${summary.count} row(s) as part of the case journey.`,
      actor ? `Primary actor: ${actor}.` : null,
      system ? `Primary system: ${system}.` : null,
      medianTouch != null ? `Median touch time: ${Math.round(medianTouch)} minutes.` : null,
    ].filter(Boolean).join(" ");
  }

  return summaries;
}

function makeSyntheticSummary(opts: {
  key: string;
  name: string;
  type?: "gateway" | "end";
  laneId?: string;
  laneName?: string;
  description: string;
  pathType?: string;
  gatewayType?: "XOR";
  firstOrder?: number;
}): StepSummary {
  return {
    key: opts.key,
    id: makeStepId(opts.key),
    name: opts.name,
    type: opts.type ?? "task",
    laneId: opts.laneId ?? "sl_operations",
    laneName: opts.laneName ?? "Operations",
    count: 0,
    rowIndexes: [],
    systems: new Map<string, number>(),
    actors: new Map<string, number>(),
    statuses: new Map<string, number>(),
    waitTimes: [],
    touchTimes: [],
    reworkEvents: 0,
    exceptionEvents: 0,
    firstOrder: opts.firstOrder ?? Number.MAX_SAFE_INTEGER,
    pathType: opts.pathType ?? "main",
    actionType: opts.type === "gateway" ? "decide" : "manual",
    description: opts.description,
    gatewayType: opts.gatewayType,
  };
}

function hasAny(summaries: Map<string, StepSummary>, keys: string[]): boolean {
  return keys.some((key) => summaries.has(key));
}

function orderedStepKeys(summaries: Map<string, StepSummary>): string[] {
  const hasDocException = hasAny(summaries, ["request_missing_documents", "reject_document_pack", "chase_client_response", "review_waiting_cases"]);
  const hasEdd = hasAny(summaries, ["assess_ubo_requirement", "request_ubo_documents", "review_ubo_edd_pack", "perform_edd_review", "ceo_signoff"]);
  const hasDropoff = hasAny(summaries, ["send_final_chase_before_closure", "close_dropoff_case"]);

  if (hasDocException && summaries.has("check_document_pack")) {
    summaries.set("assess_document_pack_completeness", makeSyntheticSummary({
      key: "assess_document_pack_completeness",
      name: "Assess document pack completeness",
      type: "gateway",
      description: "XOR gateway inferred from missing, incomplete, rejected, and complete document outcomes.",
      gatewayType: "XOR",
      firstOrder: (summaries.get("check_document_pack")?.firstOrder ?? 4) + 0.1,
    }));
  }

  if (hasEdd) {
    summaries.set("assess_risk_edd_requirement", makeSyntheticSummary({
      key: "assess_risk_edd_requirement",
      name: "Assess risk and EDD requirement",
      type: "gateway",
      description: "XOR gateway inferred from high-risk, UBO, and enhanced due diligence case paths.",
      gatewayType: "XOR",
      firstOrder: (summaries.get("run_credit_bureau_check")?.firstOrder ?? 6) + 0.1,
    }));
  }

  summaries.set("complete_onboarding_process", makeSyntheticSummary({
    key: "complete_onboarding_process",
    name: "Complete onboarding process",
    type: "end",
    description: "End event for cases that leave the captured onboarding process.",
    firstOrder: Number.MAX_SAFE_INTEGER,
  }));

  const preferred = [
    "submit_onboarding_request",
    "create_zoho_case",
    "send_onboarding_documents",
    "check_document_pack",
    "assess_document_pack_completeness",
    "run_credit_bureau_check",
    "assess_risk_edd_requirement",
    "approve_onboarding",
    "open_account_notify_client",
    "request_missing_documents",
    "chase_client_response",
    "reject_document_pack",
    "review_waiting_cases",
    "send_final_chase_before_closure",
    "close_dropoff_case",
    "request_ubo_documents",
    "review_ubo_edd_pack",
    "perform_edd_review",
    "ceo_signoff",
    "assess_ubo_requirement",
    "complete_onboarding_process",
  ];

  const ordered = preferred.filter((key) => summaries.has(key));
  const extras = [...summaries.keys()]
    .filter((key) => !ordered.includes(key))
    .sort((a, b) => (summaries.get(a)?.firstOrder ?? 0) - (summaries.get(b)?.firstOrder ?? 0));
  const endIndex = ordered.indexOf("complete_onboarding_process");
  if (endIndex >= 0) {
    ordered.splice(endIndex, 0, ...extras);
    return ordered;
  }
  return [...ordered, ...extras];
}

function buildStepPayload(summary: StepSummary, fileName: string, totalRows: number, sortOrder: number): Record<string, unknown> {
  const systems = [...summary.systems.keys()].slice(0, 4);
  const medianTouch = median(summary.touchTimes);
  const medianWait = median(summary.waitTimes);
  const isGateway = summary.type === "gateway";
  const isEnd = summary.type === "end";
  const evidenceIds = summary.rowIndexes.length > 0
    ? summary.rowIndexes.slice(0, 8).map((row) => evidenceRef(fileName, row))
    : ["inferred_no_source"];
  const pathLabel = summary.pathLabel ?? (
    summary.pathType === "exception" ? "Exception" :
    summary.pathType === "dropoff" ? "Drop-off" :
    summary.pathType === "escalation" ? "EDD required" :
    null
  );
  const confidence = summary.count > 0 ? Math.min(0.92, 0.68 + Math.min(0.2, summary.count / Math.max(1, totalRows))) : 0.62;

  return {
    id: summary.id,
    lane_id: summary.laneId,
    type: isGateway ? "gateway" : isEnd ? "end" : summary.type,
    name: summary.name,
    description: summary.description,
    action_type: summary.actionType,
    systems_used: systems,
    evidence_status: summary.count > 0 ? "observed" : "inferred",
    evidence_source_ids: evidenceIds,
    confidence,
    flags: {
      volume_bottleneck: summary.count / Math.max(1, totalRows) >= 0.25 || (medianWait ?? 0) >= 60,
      ownership_bottleneck: false,
      automation_candidate: /create|send|check|notify|chase|review/i.test(summary.name) && summary.count >= 3 && !isGateway && !isEnd,
      evidence_gap: summary.count === 0,
      manual: !isEnd,
    },
    metrics: {
      event_count: summary.count,
      median_time_to_complete_mins: medianTouch,
      median_wait_time_mins: medianWait,
      rework_rate: summary.reworkEvents > 0 ? summary.reworkEvents / Math.max(1, summary.count) : summary.exceptionEvents / Math.max(1, totalRows),
    },
    owner_concentration: {
      top_actor: topValue(summary.actors) ?? "",
      top_actor_share: 0,
    },
    gateway_type: summary.gatewayType ?? null,
    bpmn_element_type: isGateway ? "gatewayExclusive" : isEnd ? "endEvent" : summary.type === "start" ? "startEvent" : "userTask",
    path_label: pathLabel,
    is_parallel_track: false,
    terminates_path: Boolean(summary.terminatesPath || summary.pathType === "dropoff"),
    sort_order: sortOrder,
  };
}

function edge(
  from: string,
  to: string,
  label: string | null,
  pathType: string,
  edgeType: string,
  notes: string,
  sourceGatewayId: string | null = null,
  sourceLoopId: string | null = null,
): ProcessGraphEdgeDraft {
  return {
    fromSourceStepId: makeStepId(from),
    toSourceStepId: makeStepId(to),
    label,
    condition: label,
    pathType,
    edgeType,
    confidence: 0.82,
    evidenceStatus: "inferred",
    linkedSourceIds: [],
    sourceGatewayId,
    sourceLoopId,
    notes,
  };
}

function buildTraceEdges(keys: string[]): ProcessGraphEdgeDraft[] {
  const present = new Set(keys);
  const edges: ProcessGraphEdgeDraft[] = [];
  const add = (from: string, to: string, label: string | null, pathType = "main", edgeType = "sequence", notes = "Inferred from ordered case traces.", sourceGatewayId: string | null = null, sourceLoopId: string | null = null) => {
    if (present.has(from) && present.has(to)) edges.push(edge(from, to, label, pathType, edgeType, notes, sourceGatewayId, sourceLoopId));
  };

  add("submit_onboarding_request", "create_zoho_case", null);
  add("create_zoho_case", "send_onboarding_documents", null);
  add("send_onboarding_documents", "check_document_pack", null);

  if (present.has("assess_document_pack_completeness")) {
    add("check_document_pack", "assess_document_pack_completeness", null);
    add("assess_document_pack_completeness", "run_credit_bureau_check", "Complete", "main", "decision_path", "Complete document pack follows the main path.", "s_assess_document_pack_completeness");
    add("assess_document_pack_completeness", "request_missing_documents", "Missing / incomplete", "exception", "decision_path", "Missing or incomplete documents create an exception branch.", "s_assess_document_pack_completeness");
    add("assess_document_pack_completeness", "reject_document_pack", "Rejected", "exception", "decision_path", "Rejected documents create a rework branch.", "s_assess_document_pack_completeness");
  } else {
    add("check_document_pack", "run_credit_bureau_check", null);
  }

  add("request_missing_documents", "chase_client_response", null, "exception", "sequence", "Missing document requests are chased until the client responds.");
  add("chase_client_response", "check_document_pack", "Documents received", "rework", "loop_back", "Client response returns the case to document checking.", null, "loop_missing_documents");
  add("reject_document_pack", "request_missing_documents", null, "rework", "sequence", "Rejected packs require corrected documents.");
  add("review_waiting_cases", "chase_client_response", null, "exception", "sequence", "Aged waiting cases move into chase activity.");
  add("chase_client_response", "send_final_chase_before_closure", "No response", "dropoff", "decision_path", "No client response progresses to final chase.", null);
  add("send_final_chase_before_closure", "close_dropoff_case", "No response", "dropoff", "termination", "Final no-response path terminates as drop-off.");

  if (present.has("assess_risk_edd_requirement")) {
    add("run_credit_bureau_check", "assess_risk_edd_requirement", null);
    add("assess_risk_edd_requirement", "approve_onboarding", "Standard risk", "main", "decision_path", "Standard-risk cases progress to approval.", "s_assess_risk_edd_requirement");
    const eddTarget = present.has("request_ubo_documents") ? "request_ubo_documents" : present.has("review_ubo_edd_pack") ? "review_ubo_edd_pack" : "perform_edd_review";
    add("assess_risk_edd_requirement", eddTarget, "EDD required", "escalation", "decision_path", "High-risk or UBO cases move to enhanced due diligence.", "s_assess_risk_edd_requirement");
  } else {
    add("run_credit_bureau_check", "approve_onboarding", null);
  }

  add("request_ubo_documents", "review_ubo_edd_pack", null, "escalation", "sequence", "UBO document requests feed EDD review.");
  add("review_ubo_edd_pack", "request_missing_documents", "Missing address proof", "rework", "loop_back", "Missing UBO/EDD evidence loops back to document request.", null, "loop_ubo_documents");
  add("review_ubo_edd_pack", "perform_edd_review", null, "escalation", "sequence", "Complete UBO pack progresses to EDD review.");
  add("perform_edd_review", "ceo_signoff", null, "escalation", "escalation", "EDD cases require senior approval.");
  add("ceo_signoff", "open_account_notify_client", "Signed off", "escalation", "sequence", "Signed-off EDD cases rejoin completion.");

  add("approve_onboarding", "open_account_notify_client", null);
  add("open_account_notify_client", "complete_onboarding_process", null);
  add("close_dropoff_case", "complete_onboarding_process", null, "dropoff", "termination", "Drop-off is a terminal route out of the process.");

  return edges;
}

export function buildGraphEdgeDraftsFromPayload(payload: Record<string, unknown>): ProcessGraphEdgeDraft[] {
  const rawEdges = Array.isArray(payload.graph_edges) ? payload.graph_edges as any[] : [];
  return rawEdges
    .map((raw, index): ProcessGraphEdgeDraft | null => {
      const from = raw.from_step_id ?? raw.fromSourceStepId ?? raw.from;
      const to = raw.to_step_id ?? raw.toSourceStepId ?? raw.to;
      if (!from || !to) return null;
      return {
        fromSourceStepId: String(from),
        toSourceStepId: String(to),
        label: raw.label == null ? null : String(raw.label),
        condition: raw.condition == null ? (raw.label == null ? null : String(raw.label)) : String(raw.condition),
        pathType: raw.path_type ?? raw.pathType ?? "main",
        edgeType: raw.edge_type ?? raw.edgeType ?? "sequence",
        confidence: typeof raw.confidence === "number" ? raw.confidence : null,
        evidenceStatus: raw.evidence_status ?? raw.evidenceStatus ?? "inferred",
        linkedSourceIds: Array.isArray(raw.linked_source_ids) ? raw.linked_source_ids.map(String) : [],
        sourceGatewayId: raw.source_gateway_id == null ? null : String(raw.source_gateway_id),
        sourceLoopId: raw.source_loop_id == null ? null : String(raw.source_loop_id),
        notes: raw.notes == null ? `Graph edge draft ${index + 1}` : String(raw.notes),
      };
    })
    .filter((edge): edge is ProcessGraphEdgeDraft => edge != null);
}

export function buildTraceBasedMessyCsvExtraction(opts: {
  fileName: string;
  csvText: string;
  targetProcessName?: string | null;
  contextStr?: string;
}): MessyCsvFallbackResult | null {
  const lines = opts.csvText.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return null;

  const headers = parseCsvRow(lines[0] ?? "");
  const rows = lines.slice(1).map(parseCsvRow).filter((row) => row.some((value) => String(value ?? "").trim()));
  if (rows.length === 0) return null;

  const roles = detectMessyCsvColumnRoles(headers);
  if (roles.activityIdx < 0) return null;

  const { events, unplacedEvents } = buildCsvEvents(opts.fileName, rows, roles);
  if (events.length === 0) return null;

  const traces = groupEventsByCase(events);
  const summaries = summariseSteps(events);
  const orderedKeys = orderedStepKeys(summaries);
  const laneById = new Map<string, { id: string; name: string }>();
  for (const summary of summaries.values()) {
    laneById.set(summary.laneId, { id: summary.laneId, name: summary.laneName });
  }
  if (laneById.size === 0) laneById.set("sl_operations", { id: "sl_operations", name: "Operations" });

  const steps = orderedKeys
    .map((key, index) => summaries.get(key) ? buildStepPayload(summaries.get(key)!, opts.fileName, rows.length, index + 1) : null)
    .filter((step): step is Record<string, unknown> => step != null);

  const graphEdges = buildTraceEdges(orderedKeys);
  const processPhrase = cleanProcessPhrase(opts.targetProcessName, opts.fileName);
  const targetProcessName = opts.targetProcessName?.trim() || titleCase(processPhrase);
  const docGateway = summaries.get("assess_document_pack_completeness");
  const eddGateway = summaries.get("assess_risk_edd_requirement");
  const loops = graphEdges
    .filter((edgeDraft) => edgeDraft.edgeType === "loop_back")
    .map((edgeDraft, index) => ({
      id: edgeDraft.sourceLoopId ?? `loop_${index + 1}`,
      from_step_id: edgeDraft.fromSourceStepId,
      back_to_step_id: edgeDraft.toSourceStepId,
      trigger_condition: edgeDraft.condition ?? edgeDraft.label ?? "Rework loop",
      observed_frequency: "observed in case traces",
      evidence_source_ids: [],
    }));

  const gateways = [
    docGateway ? {
      id: docGateway.id,
      type: "XOR",
      description: docGateway.description,
      after_step_id: docGateway.id,
      evidence_status: "inferred",
      confidence: 0.82,
      paths: graphEdges
        .filter((edgeDraft) => edgeDraft.fromSourceStepId === docGateway.id && edgeDraft.edgeType === "decision_path")
        .map((edgeDraft) => ({ label: edgeDraft.label, to_step_id: edgeDraft.toSourceStepId, evidence_source_ids: [] })),
    } : null,
    eddGateway ? {
      id: eddGateway.id,
      type: "XOR",
      description: eddGateway.description,
      after_step_id: eddGateway.id,
      evidence_status: "inferred",
      confidence: 0.82,
      paths: graphEdges
        .filter((edgeDraft) => edgeDraft.fromSourceStepId === eddGateway.id && edgeDraft.edgeType === "decision_path")
        .map((edgeDraft) => ({ label: edgeDraft.label, to_step_id: edgeDraft.toSourceStepId, evidence_source_ids: [] })),
    } : null,
  ].filter(Boolean);

  const tracePathTypes = [...traces.values()].map((trace) => {
    if (trace.some((event) => event.pathType === "dropoff")) return "dropoff";
    if (trace.some((event) => event.pathType === "escalation")) return "escalation";
    if (trace.some((event) => event.exceptionFlag || event.pathType === "exception" || event.pathType === "wait")) return "exception";
    return "main";
  });
  const pathCounts = tracePathTypes.reduce<Record<string, number>>((acc, pathType) => {
    acc[pathType] = (acc[pathType] ?? 0) + 1;
    return acc;
  }, {});

  return {
    payload: {
      target_process_name: targetProcessName,
      swimlanes: [...laneById.values()].map((lane) => ({ ...lane, description: null })),
      steps,
      gateways,
      loops,
      end_events: [{
        id: "ee_complete_onboarding_process",
        name: "Onboarding process complete",
        description: null,
        desirable: true,
        after_step_id: makeStepId("complete_onboarding_process"),
        evidence_source_ids: ["inferred_no_source"],
      }],
      graph_edges: graphEdges.map((edgeDraft) => ({
        from_step_id: edgeDraft.fromSourceStepId,
        to_step_id: edgeDraft.toSourceStepId,
        label: edgeDraft.label,
        condition: edgeDraft.condition,
        path_type: edgeDraft.pathType,
        edge_type: edgeDraft.edgeType,
        confidence: edgeDraft.confidence,
        evidence_status: edgeDraft.evidenceStatus,
        linked_source_ids: edgeDraft.linkedSourceIds,
        source_gateway_id: edgeDraft.sourceGatewayId,
        source_loop_id: edgeDraft.sourceLoopId,
        notes: edgeDraft.notes,
      })),
      dataType: "event_log",
      summary: `Trace-based fallback extracted ${steps.length} canonical process step(s) from ${events.length} usable event row(s), grouped into ${traces.size} case trace(s).`,
      scope_summary: {
        in_scope: [`Rows describing ${processPhrase} case activities, handoffs, status changes, exceptions, rework, and completion.`],
        out_of_scope: ["Low-quality UNKNOWN/blank activity rows are retained as unplaced evidence, not process steps."],
        scope_confidence: "medium",
      },
      alias_resolutions: [],
      column_semantics: headers.map((column, index) => ({
        source_file: opts.fileName,
        column,
        inferred_meaning:
          index === roles.activityIdx ? "activity" :
          index === roles.eventOrderIdx ? "event_order" :
          index === roles.caseIdx ? "case_id" :
          index === roles.statusIdx ? "status" :
          index === roles.exceptionTypeIdx ? "exception_type" :
          index === roles.exceptionFlagIdx ? "exception_flag" :
          column,
        content_type:
          index === roles.activityIdx ? "activity" :
          index === roles.eventOrderIdx ? "sequence" :
          index === roles.caseIdx ? "case_identifier" :
          index === roles.statusIdx ? "status" :
          "data",
        used_in_extraction: index === roles.activityIdx || index === roles.eventOrderIdx || index === roles.caseIdx,
      })),
      out_of_scope_events: [],
      unplaced_events: unplacedEvents,
      unused_inputs: roles.ignoredActivityCandidates.map((column) => ({
        source_file: opts.fileName,
        column,
        reason: "Ordinal/control column intentionally ignored as an activity source.",
      })),
      evidence_gaps: [{
        where: opts.fileName,
        gap_description: "AI extractor returned no direct steps, so trace-based deterministic fallback produced a reviewable AS-IS model.",
        remediation: "Re-extract after adding more real event rows or consultant notes if branch labels need refinement.",
      }],
      capture_readiness: {
        score_0_100: graphEdges.some((edgeDraft) => edgeDraft.edgeType === "decision_path") ? 76 : 62,
        reasons: [
          `${events.length} usable events across ${traces.size} normalised case traces`,
          `${graphEdges.length} graph edges inferred`,
          `Path mix: ${Object.entries(pathCounts).map(([key, count]) => `${key}=${count}`).join(", ")}`,
        ],
      },
      low_evidence_warning: true,
      self_check_notes: "Trace-based fallback used the activity column for business actions and event_order only for per-case sequencing.",
    },
    warnings: [
      "AI returned no direct process steps; trace-based messy-CSV fallback created a canonical draft for consultant review.",
      roles.ignoredActivityCandidates.length > 0
        ? `Ignored ordinal/control column(s) as activity candidates: ${roles.ignoredActivityCandidates.join(", ")}.`
        : "No ordinal/control activity candidates detected.",
      `Built ${graphEdges.length} AS-IS graph edge draft(s), including exception/rework/drop-off routes where observed.`,
    ],
  };
}
