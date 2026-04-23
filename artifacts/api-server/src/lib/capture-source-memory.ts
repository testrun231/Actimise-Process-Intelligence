/**
 * Capture Source Memory — Upgrade B
 *
 * Loads previously-stored encrypted sources for an engagement so they can be
 * combined with new sources in a refinement extraction.
 *
 * Token-budget cap: re-fed sources are trimmed when the combined size exceeds
 * MAX_REFEED_TOKENS (env, default 40000). Older sources beyond the cap are
 * included as a lightweight summary+sample rather than being silently dropped.
 */

import { createHash } from "crypto";
import { db } from "@workspace/db";
import { captureDataSourcesTable } from "@workspace/db";
import { eq, and, desc, inArray } from "drizzle-orm";
import { encrypt, decrypt } from "./crypto";

// ─── Public types ──────────────────────────────────────────────────────────────

export interface LoadedSource {
  id: number;
  fileName: string;
  rowCount: number | null;
  content: string;          // decrypted full content (or summary+sample if truncated)
  truncated: boolean;       // true when content was shortened to fit token budget
  tokenEstimate: number;    // rough token estimate for this source's content
}

export interface LoadSourcesResult {
  sources: LoadedSource[];
  totalTokensUsed: number;
  truncatedSourceIds: number[];   // sources that were budget-trimmed
  budgetCapHit: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Rough token estimate: ~4 chars per token for CSV-ish text */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Build a lightweight summary+sample for a source that's over budget */
function buildTruncatedRepresentation(fileName: string, rowCount: number | null, content: string): string {
  const lines = content.split("\n").filter(l => l.trim());
  const header = lines[0] ?? "";
  const sample = lines.slice(1, 11).join("\n"); // first 10 data rows
  return [
    `[BUDGET-TRUNCATED SOURCE: ${fileName}]`,
    `Row count: ${rowCount ?? "unknown"}`,
    `Columns: ${header}`,
    `Sample (first 10 rows):`,
    sample,
    `[End of sample — full content omitted to stay within token budget]`,
  ].join("\n");
}

// ─── Main export ───────────────────────────────────────────────────────────────

/**
 * Load all reusable (non-erased) previous sources for an engagement, applying
 * the token budget cap. Used for refinement extractions.
 */
export async function loadReusableSources(
  engagementId: number,
  opts: { excludeIds?: number[]; maxTokens?: number } = {},
): Promise<LoadSourcesResult> {
  const maxTokens = opts.maxTokens ?? parseInt(process.env.MAX_REFEED_TOKENS ?? "40000", 10);
  const excludeIds = opts.excludeIds ?? [];

  // Fetch all reusable sources, newest first
  const rows = await db
    .select()
    .from(captureDataSourcesTable)
    .where(
      and(
        eq(captureDataSourcesTable.engagementId, engagementId),
        eq(captureDataSourcesTable.reusableForRefinement, true),
      )
    )
    .orderBy(desc(captureDataSourcesTable.createdAt));

  const eligible = rows.filter((r: (typeof rows)[0]) => !excludeIds.includes(r.id) && r.contentEncrypted != null);

  const sources: LoadedSource[] = [];
  const truncatedSourceIds: number[] = [];
  let totalTokensUsed = 0;
  let budgetCapHit = false;
  const idsToStamp: number[] = [];

  for (const row of eligible) {
    const plaintext = decrypt(row.contentEncrypted!);
    if (!plaintext) continue; // decryption failed — skip silently

    const fullTokens = estimateTokens(plaintext);
    idsToStamp.push(row.id);

    if (totalTokensUsed + fullTokens <= maxTokens) {
      // Include full content
      sources.push({
        id: row.id,
        fileName: row.fileName,
        rowCount: row.rowCount,
        content: plaintext,
        truncated: false,
        tokenEstimate: fullTokens,
      });
      totalTokensUsed += fullTokens;
    } else {
      // Include truncated summary+sample
      budgetCapHit = true;
      truncatedSourceIds.push(row.id);
      const truncated = buildTruncatedRepresentation(row.fileName, row.rowCount, plaintext);
      const truncTokens = estimateTokens(truncated);
      sources.push({
        id: row.id,
        fileName: row.fileName,
        rowCount: row.rowCount,
        content: truncated,
        truncated: true,
        tokenEstimate: truncTokens,
      });
      totalTokensUsed += truncTokens;
    }
  }

  // Stamp lastUsedInExtraction on all loaded sources (fire-and-forget)
  if (idsToStamp.length > 0) {
    db.update(captureDataSourcesTable)
      .set({ lastUsedInExtraction: new Date() })
      .where(inArray(captureDataSourcesTable.id, idsToStamp))
      .catch(() => { /* non-critical */ });
  }

  return { sources, totalTokensUsed, truncatedSourceIds, budgetCapHit };
}

/**
 * Persist the raw content of a data source, encrypted, with a SHA-256 hash for dedup.
 * Call this when a source is uploaded so it can be re-used in future refinements.
 */
export function encryptSourceContent(plaintext: string): {
  contentEncrypted: string;
  contentSha256: string;
  tokenCount: number;
} {
  const contentEncrypted = encrypt(plaintext)!;
  const contentSha256 = createHash("sha256").update(plaintext, "utf8").digest("hex");
  const tokenCount = estimateTokens(plaintext);
  return { contentEncrypted, contentSha256, tokenCount };
}
