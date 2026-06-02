import type { RawExtractedItem } from "./pipeline";

export type CsvActivityCandidate = {
  label: string;
  count: number;
  firstSeenIndex: number;
  performers: string[];
  systems: string[];
  outcomes: string[];
  avgDurationMinutes: number | null;
  medianDurationMinutes: number | null;
};

export type CsvIntelligenceSummary = {
  rowCount: number;
  rowsAnalysed: number;
  summary: string;
  promptContent: string;
  warnings: string[];
  activityCandidates: CsvActivityCandidate[];
};

function parseCSVRow(line: string): string[] {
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

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function guessColumn(headers: string[], patterns: RegExp[]): number {
  return headers.findIndex((h) => patterns.some((p) => p.test(h.toLowerCase())));
}

function normaliseActivityLabel(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

export function buildCsvIntelligenceSummary(fileName: string, csvText: string): CsvIntelligenceSummary {
  const lines = csvText.split("\n").filter((l) => l.trim());
  const headers = parseCSVRow(lines[0] ?? "");
  const rows = lines.slice(1).map(parseCSVRow);
  const rowCount = rows.length;
  const warnings: string[] = [];

  const caseIdx = guessColumn(headers, [/case/, /ticket/, /claim/, /application/, /client.*id/, /^id$/]);
  const activityIdx = guessColumn(headers, [/activity/, /event/, /action/, /stage/, /status/, /task/, /step/]);
  const performerIdx = guessColumn(headers, [/performer/, /actor/, /owner/, /user/, /agent/, /team/, /role/]);
  const systemIdx = guessColumn(headers, [/system/, /tool/, /application/, /app/, /platform/]);
  const outcomeIdx = guessColumn(headers, [/outcome/, /result/, /decision/, /status/, /resolution/]);
  const durationIdx = guessColumn(headers, [/duration/, /handle.*time/, /elapsed/, /minutes/, /mins/, /time.*spent/]);
  const timestampIdx = guessColumn(headers, [/timestamp/, /created/, /completed/, /date/, /time/]);

  const activityCounts = new Map<string, number>();
  const activityFirstSeen = new Map<string, number>();
  const activityDurations = new Map<string, number[]>();
  const activityPerformers = new Map<string, Map<string, number>>();
  const activitySystems = new Map<string, Map<string, number>>();
  const activityOutcomes = new Map<string, Map<string, number>>();
  const casePaths = new Map<string, string[]>();

  const bump = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  const nestedBump = (map: Map<string, Map<string, number>>, key: string, value: string) => {
    if (!value) return;
    const nested = map.get(key) ?? new Map<string, number>();
    map.set(key, nested);
    bump(nested, value);
  };

  for (const [rowIndex, row] of rows.entries()) {
    const activity = (activityIdx >= 0 ? row[activityIdx] : "")?.trim() || "Unlabelled activity";
    bump(activityCounts, activity);
    if (!activityFirstSeen.has(activity)) activityFirstSeen.set(activity, rowIndex);
    const duration = durationIdx >= 0 ? Number(String(row[durationIdx] ?? "").replace(/[^0-9.-]/g, "")) : NaN;
    if (Number.isFinite(duration)) {
      const durations = activityDurations.get(activity) ?? [];
      durations.push(duration);
      activityDurations.set(activity, durations);
    }
    nestedBump(activityPerformers, activity, performerIdx >= 0 ? (row[performerIdx] ?? "").trim() : "");
    nestedBump(activitySystems, activity, systemIdx >= 0 ? (row[systemIdx] ?? "").trim() : "");
    nestedBump(activityOutcomes, activity, outcomeIdx >= 0 ? (row[outcomeIdx] ?? "").trim() : "");
    if (caseIdx >= 0 && activityIdx >= 0) {
      const caseId = (row[caseIdx] ?? "").trim();
      if (caseId) {
        const path = casePaths.get(caseId) ?? [];
        path.push(activity);
        casePaths.set(caseId, path);
      }
    }
  }

  const topEntries = (map: Map<string, number>, limit = 20) =>
    [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
  const topNested = (map: Map<string, Map<string, number>>, key: string) =>
    topEntries(map.get(key) ?? new Map(), 3).map(([v, c]) => `${v} (${c})`).join(", ");

  const activitySummary = topEntries(activityCounts, 35).map(([activity, count]) => {
    const durations = activityDurations.get(activity) ?? [];
    const avg = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null;
    return `- ${activity}: ${count} events; avg duration ${avg == null ? "n/a" : avg.toFixed(1)} mins; median ${median(durations) ?? "n/a"}; performers: ${topNested(activityPerformers, activity) || "n/a"}; systems: ${topNested(activitySystems, activity) || "n/a"}; outcomes: ${topNested(activityOutcomes, activity) || "n/a"}`;
  }).join("\n");

  const pathCounts = new Map<string, number>();
  for (const path of casePaths.values()) bump(pathCounts, path.join(" → "));
  const commonPaths = topEntries(pathCounts, 10).map(([path, count]) => `- ${count} cases: ${path}`).join("\n");

  const indicators = rows.filter((row) => /rework|resubmit|reject|exception|fail|missing|delay|wait|escalat|chase|timeout|drop/i.test(row.join(" "))).slice(0, 25);
  const sampleLimit = rowCount > 150 ? 120 : 150;
  const sampleIndexes = new Set<number>();
  const addRange = (start: number, count: number) => {
    for (let i = Math.max(0, start); i < Math.min(rowCount, start + count); i += 1) sampleIndexes.add(i);
  };
  addRange(0, 40);
  addRange(Math.floor(rowCount / 2) - 20, 40);
  addRange(rowCount - 40, 40);
  const sampledRows = rowCount > 150
    ? [...sampleIndexes].sort((a, b) => a - b).slice(0, sampleLimit).map((i) => rows[i]).filter(Boolean)
    : rows.slice(0, sampleLimit);
  const rowsAnalysed = sampledRows.length;

  if (rowCount > 150) warnings.push(`Large source summarised before AI (${rowCount} rows); ${rowsAnalysed} start/middle/end sample rows plus grouped statistics sent instead of raw rows.`);

  const chunkSize = 150;
  const chunkSummaries = rowCount > chunkSize
    ? Array.from({ length: Math.ceil(rowCount / chunkSize) }, (_, idx) => {
        const chunk = rows.slice(idx * chunkSize, (idx + 1) * chunkSize);
        const chunkActivities = new Map<string, number>();
        for (const row of chunk) bump(chunkActivities, (activityIdx >= 0 ? row[activityIdx] : "")?.trim() || "Unlabelled activity");
        return `Chunk ${idx + 1}: ${chunk.length} rows; top activities: ${topEntries(chunkActivities, 8).map(([a, c]) => `${a} (${c})`).join(", ")}`;
      }).join("\n")
    : "Not chunked (<=150 rows).";

  const summary = `File: ${fileName}\nRows: ${rowCount}\nColumns: ${headers.join(", ")}\nDetected columns: case=${headers[caseIdx] ?? "n/a"}; activity=${headers[activityIdx] ?? "n/a"}; performer=${headers[performerIdx] ?? "n/a"}; system=${headers[systemIdx] ?? "n/a"}; outcome=${headers[outcomeIdx] ?? "n/a"}; duration=${headers[durationIdx] ?? "n/a"}; timestamp=${headers[timestampIdx] ?? "n/a"}`;
  const promptContent = `${summary}\n\nACTIVITY FREQUENCY / DURATION / OWNERSHIP SUMMARY:\n${activitySummary || "No activity column detected; infer from rows/columns."}\n\nCOMMON CASE PATHS:\n${commonPaths || "No case path column detected."}\n\nEXCEPTION / REWORK / WAIT INDICATOR ROWS (sample):\n${indicators.map((r) => r.join(",")).join("\n") || "None detected by keyword scan."}\n\nCHUNK SUMMARIES:\n${chunkSummaries}\n\nREPRESENTATIVE SAMPLE ROWS (not full file):\n${headers.join(",")}\n${sampledRows.map((r) => r.join(",")).join("\n")}`;

  const activityCandidates: CsvActivityCandidate[] = topEntries(activityCounts, 75)
    .filter(([activity]) => activity !== "Unlabelled activity")
    .map(([activity, count]) => {
      const durations = activityDurations.get(activity) ?? [];
      const avg = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null;
      return {
        label: activity,
        count,
        firstSeenIndex: activityFirstSeen.get(activity) ?? Number.MAX_SAFE_INTEGER,
        performers: topEntries(activityPerformers.get(activity) ?? new Map(), 5).map(([v]) => v),
        systems: topEntries(activitySystems.get(activity) ?? new Map(), 5).map(([v]) => v),
        outcomes: topEntries(activityOutcomes.get(activity) ?? new Map(), 5).map(([v]) => v),
        avgDurationMinutes: avg,
        medianDurationMinutes: median(durations),
      };
    })
    .sort((a, b) => a.firstSeenIndex - b.firstSeenIndex);

  return { rowCount, rowsAnalysed, summary, promptContent, warnings, activityCandidates };
}

export function buildCsvActivityFallbackItems(sourceSummary: CsvIntelligenceSummary, batchId: string, existingItems: RawExtractedItem[] = []): RawExtractedItem[] {
  if (sourceSummary.activityCandidates.length === 0) return [];
  const existingLabels = new Set(existingItems.map((item) => normaliseActivityLabel(item.rawLabel ?? "")).filter(Boolean));

  return sourceSummary.activityCandidates
    .filter((activity) => !existingLabels.has(normaliseActivityLabel(activity.label)))
    .map((activity) => {
      const durationText = activity.avgDurationMinutes == null
        ? "duration not available"
        : `avg ${activity.avgDurationMinutes.toFixed(1)} mins; median ${activity.medianDurationMinutes ?? "n/a"} mins`;
      const parts = [
        `${activity.count} event${activity.count === 1 ? "" : "s"} in CSV activity column`,
        durationText,
        activity.performers.length ? `performers: ${activity.performers.join(", ")}` : null,
        activity.systems.length ? `systems: ${activity.systems.join(", ")}` : null,
        activity.outcomes.length ? `outcomes: ${activity.outcomes.join(", ")}` : null,
      ].filter(Boolean);
      return {
        rawLabel: activity.label,
        hint: "action",
        abstractionHint: "action-level",
        ownerRole: activity.performers[0] ?? null,
        swimlane: activity.performers[0] ?? null,
        systemTool: activity.systems.join(", ") || null,
        frequencyCount: activity.count,
        avgDurationMinutes: activity.avgDurationMinutes,
        description: `Derived deterministically from CSV activity data: ${parts.join("; ")}.`,
        importBatchId: batchId,
        sourceStepId: `csv_activity_${activity.firstSeenIndex + 1}`,
        evidenceStatus: "observed",
        aiConfidence: 0.78,
      } as RawExtractedItem;
    });
}
