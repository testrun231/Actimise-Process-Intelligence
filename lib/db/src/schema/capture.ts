import { pgTable, text, serial, timestamp, integer, boolean, real, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";

export const captureDataSourcesTable = pgTable("capture_data_sources", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  sessionId: integer("session_id"), // optional link to a capture session
  fileName: text("file_name").notNull(),
  fileType: text("file_type").notNull().default("csv"), // csv | json | xlsx | txt | other
  sourceType: text("source_type"), // event_log | metrics | survey | reference | document | other
  rowCount: integer("row_count"),
  dateRange: text("date_range"),
  description: text("description"), // AI-generated description of what this data shows
  aiSummary: text("ai_summary"),
  keyInsights: text("key_insights"),
  warnings: text("warnings"),
  columnsDetected: jsonb("columns_detected"),
  stats: jsonb("stats"),
  status: text("status").notNull().default("ready"), // processing | ready | error
  stepsExtracted: integer("steps_extracted").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const captureSessionsTable = pgTable("capture_sessions", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  name: text("name").notNull(),
  type: text("type").notNull().default("manual"), // "audio" | "screen" | "manual" | "multi"
  status: text("status").notNull().default("pending"), // "pending" | "in_progress" | "completed"
  processAreaFocus: text("process_area_focus"), // what part of process this session covers
  recordedByUserId: integer("recorded_by_user_id"), // which user recorded this session
  recordedByName: text("recorded_by_name"), // display name for the recorder
  notes: text("notes"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const processStepsTable = pgTable("process_steps", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  captureSessionId: integer("capture_session_id").references(() => captureSessionsTable.id),
  layer: text("layer").notNull().default("asis"),
  stepName: text("step_name").notNull(),
  description: text("description"),
  stage: text("stage"),
  ownerRole: text("owner_role"),
  assignedUserId: integer("assigned_user_id"), // team member responsible for this step
  assignedUserName: text("assigned_user_name"), // display name for easy reference
  systemTool: text("system_tool"),
  stepClass: text("step_class").notNull().default("manual"), // manual | automated | decision | review
  stepType: text("step_type").notNull().default("task"), // task | decision | start | end | subprocess
  handleTimeMinutes: real("handle_time_minutes"),
  waitTimeMinutes: real("wait_time_minutes"),
  isBottleneck: boolean("is_bottleneck").notNull().default(false),
  isRework: boolean("is_rework").notNull().default(false),
  isValueAdd: boolean("is_value_add").notNull().default(true),
  isAutomationCandidate: boolean("is_automation_candidate").notNull().default(false),
  painPoints: text("pain_points"),
  inputs: text("inputs"),
  outputs: text("outputs"),
  sortOrder: integer("sort_order").notNull().default(0),
  bpmnElementType: text("bpmn_element_type"), // BPMN 2.0 type
  swimlane: text("swimlane"),
  linkedStepId: integer("linked_step_id"), // cross-area link: this step triggers/connects to another step
  confidenceScore: real("confidence_score"), // AI confidence in this step (0-1)
  aiGenerated: boolean("ai_generated").notNull().default(false),
  dataSourceId: integer("data_source_id"), // which data source this step was extracted from (nullable)
  evidenceSource: text("evidence_source"), // walkthrough | screen_recording | manual_entry | imported | interview
  frequency: text("frequency"), // always | often | sometimes | rarely | exceptional
  exceptions: text("exceptions"), // exception conditions for this step
  stepStatus: text("step_status").notNull().default("confirmed"), // confirmed | inferred | needs_review | missing
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type CaptureSession = typeof captureSessionsTable.$inferSelect;
export type ProcessStep = typeof processStepsTable.$inferSelect;

export const insertCaptureSessionSchema = createInsertSchema(captureSessionsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertProcessStepSchema = createInsertSchema(processStepsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertCaptureSession = z.infer<typeof insertCaptureSessionSchema>;
export type InsertProcessStep = z.infer<typeof insertProcessStepSchema>;
