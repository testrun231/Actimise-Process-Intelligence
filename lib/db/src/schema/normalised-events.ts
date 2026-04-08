import { pgTable, text, serial, timestamp, integer, boolean, jsonb } from "drizzle-orm/pg-core";
import { engagementsTable } from "./engagements";

export const evidenceItemsTable = pgTable("evidence_items", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  sourceId: integer("source_id"),
  itemType: text("item_type"),
  rawReference: text("raw_reference"),
  transcriptExcerpt: text("transcript_excerpt"),
  rawText: text("raw_text"),
  actorHint: text("actor_hint"),
  systemHint: text("system_hint"),
  activityHint: text("activity_hint"),
  confidence: text("confidence"),
  evidenceStatus: text("evidence_status"),
  metadataJson: jsonb("metadata_json"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const normalisedEventsTable = pgTable("normalised_events", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  sourceId: integer("source_id"),
  linkedEvidenceItemIds: jsonb("linked_evidence_item_ids"),
  caseId: text("case_id"),
  eventType: text("event_type"),
  activityName: text("activity_name").notNull(),
  actor: text("actor"),
  team: text("team"),
  system: text("system"),
  timestampStart: timestamp("timestamp_start", { withTimezone: true }),
  timestampEnd: timestamp("timestamp_end", { withTimezone: true }),
  durationSeconds: integer("duration_seconds"),
  eventStatus: text("event_status"),
  isRework: boolean("is_rework").default(false),
  isException: boolean("is_exception").default(false),
  isWaitState: boolean("is_wait_state").default(false),
  isDecision: boolean("is_decision").default(false),
  confidence: text("confidence"),
  matchingStatus: text("matching_status"),
  notes: text("notes"),
  linkedSourceIds: jsonb("linked_source_ids"),
  sequenceHint: integer("sequence_hint"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type EvidenceItem = typeof evidenceItemsTable.$inferSelect;
export type NormalisedEvent = typeof normalisedEventsTable.$inferSelect;
