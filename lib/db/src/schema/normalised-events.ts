import { pgTable, text, serial, timestamp, integer, boolean, jsonb, real } from "drizzle-orm/pg-core";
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

// ── Trace — one observed or reconstructed case execution ──────────────────────
// Each trace represents one real case flowing through the process end-to-end.
// Traces are the primary evidence vehicle — variants and the AS-IS model are derived from them.
export const tracesTable = pgTable("traces", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  caseId: text("case_id"),                  // the real case/ticket/order ID from source data
  traceType: text("trace_type").notNull().default("observed"), // observed | reconstructed | inferred
  // Path character of this trace
  pathType: text("path_type").notNull().default("main_path"),
  // main_path | exception_path | rework_loop | escalation_path | abandoned_path | approval_heavy_path | wait_state_path
  startTime: timestamp("start_time", { withTimezone: true }),
  endTime: timestamp("end_time", { withTimezone: true }),
  durationSeconds: integer("duration_seconds"),
  status: text("status").notNull().default("active"), // active | complete | abandoned | unknown
  // Confidence in this trace's completeness
  confidence: text("confidence").notNull().default("medium"), // high | medium | low
  sourceCoverage: real("source_coverage"),  // 0-1: fraction of steps with direct evidence
  isPrimaryPathCandidate: boolean("is_primary_path_candidate").notNull().default(false),
  // Variant this trace is assigned to (set after clustering)
  variantId: integer("variant_id"),
  // Evidence linkage
  sourceEvidenceIds: jsonb("source_evidence_ids"), // integer[] of evidenceSourcesTable IDs
  sourceNormalisedEventIds: jsonb("source_normalised_event_ids"), // integer[] of normalisedEventsTable IDs
  // Aggregate quality signals
  stepCount: integer("step_count"),
  reworkCount: integer("rework_count").notNull().default(0),
  exceptionCount: integer("exception_count").notNull().default(0),
  waitStateCount: integer("wait_state_count").notNull().default(0),
  decisionCount: integer("decision_count").notNull().default(0),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

// ── TraceStepInstance — one step occurrence within a trace ────────────────────
export const traceStepInstancesTable = pgTable("trace_step_instances", {
  id: serial("id").primaryKey(),
  traceId: integer("trace_id").notNull().references(() => tracesTable.id, { onDelete: "cascade" }),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  // Canonical step mapping
  canonicalStepKey: text("canonical_step_key"),        // e.g. "review_assess"
  canonicalStepFamily: text("canonical_step_family"),  // e.g. "review"
  sequenceNumber: integer("sequence_number").notNull(),
  label: text("label").notNull(),          // the step label observed in this trace
  actorRole: text("actor_role"),
  actorName: text("actor_name"),           // if available from source data
  systemName: text("system_name"),
  startTime: timestamp("start_time", { withTimezone: true }),
  endTime: timestamp("end_time", { withTimezone: true }),
  activeDurationSeconds: integer("active_duration_seconds"),
  waitDurationSeconds: integer("wait_duration_seconds"),
  // Quality flags
  isDecision: boolean("is_decision").notNull().default(false),
  isRework: boolean("is_rework").notNull().default(false),
  isException: boolean("is_exception").notNull().default(false),
  isEscalation: boolean("is_escalation").notNull().default(false),
  isControl: boolean("is_control").notNull().default(false),
  isWaitState: boolean("is_wait_state").notNull().default(false),
  // Evidence provenance
  sourceEvidenceIds: jsonb("source_evidence_ids"),   // integer[] of linked evidence
  linkedNormalisedEventId: integer("linked_normalised_event_id"), // direct event linkage
  sourceType: text("source_type").notNull().default("inferred"), // observed | inferred | transcript_supported | confirmed
  confidence: text("confidence").notNull().default("medium"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Variant — a recurring path pattern identified across traces ───────────────
// Variants are derived from clustering traces by their canonical step sequence.
// The main_path variant is the primary process; others are exception/rework patterns.
export const variantsTable = pgTable("variants", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  pathType: text("path_type").notNull().default("main_path"),
  // main_path | exception_path | rework_loop | escalation_path | abandoned_path | approval_heavy_path | wait_state_path
  // Frequency signals
  frequency: real("frequency"),           // fraction of all traces in this variant (0-1)
  caseCount: integer("case_count"),
  // Performance signals (aggregated from traces in this variant)
  avgCycleTimeSeconds: integer("avg_cycle_time_seconds"),
  avgWaitTimeSeconds: integer("avg_wait_time_seconds"),
  avgReworkCount: real("avg_rework_count"),
  avgExceptionCount: real("avg_exception_count"),
  // The canonical step sequence that defines this variant
  canonicalPathDefinition: jsonb("canonical_path_definition"), // string[] of canonical step keys
  traceIds: jsonb("trace_ids"),            // integer[] of trace IDs assigned to this variant
  confidence: text("confidence").notNull().default("medium"),
  // What makes this variant different from the main path
  diffFromMainPath: text("diff_from_main_path"),
  notes: text("notes"),
  // Part 5: Variant intent classification
  variantIntent: text("variant_intent"),   // designed | workaround | exception_handled | system_limitation | unknown
  variantNote: text("variant_note"),        // consultant's explanation of why this variant exists
  isKnownToManagement: boolean("is_known_to_management"), // does process owner know this variant exists?
  shouldBeEliminated: boolean("should_be_eliminated"),    // consultant's view: should this be designed out?
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type Trace = typeof tracesTable.$inferSelect;
export type TraceStepInstance = typeof traceStepInstancesTable.$inferSelect;
export type Variant = typeof variantsTable.$inferSelect;
