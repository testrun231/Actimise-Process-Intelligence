import { pgTable, serial, text, integer, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";

export const processMapsTable = pgTable("process_maps", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  layer: text("layer").notNull(), // "asis" | "tobe"
  mermaidSyntax: text("mermaid_syntax").notNull(),
  description: text("description"),
  validationOutcome: jsonb("validation_outcome"),
  reviewedValidationIssueCodes: text("reviewed_validation_issue_codes").array(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const captureTranscriptsTable = pgTable("capture_transcripts", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  captureSessionId: integer("capture_session_id"),
  rawTranscript: text("raw_transcript").notNull(),
  processedStepsJson: text("processed_steps_json"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const captureProceduresTable = pgTable("capture_procedures", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  processStep: text("process_step").notNull(),
  procedure: text("procedure").notNull(),
  role: text("role"),
  tools: text("tools"),
  inputs: text("inputs"),
  outputs: text("outputs"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ProcessMap = typeof processMapsTable.$inferSelect;
export type CaptureTranscript = typeof captureTranscriptsTable.$inferSelect;
export type CaptureProcedure = typeof captureProceduresTable.$inferSelect;

export const insertProcessMapSchema = createInsertSchema(processMapsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertCaptureTranscriptSchema = createInsertSchema(captureTranscriptsTable).omit({ id: true, createdAt: true });
export const insertCaptureProcedureSchema = createInsertSchema(captureProceduresTable).omit({ id: true, createdAt: true });

export type InsertProcessMap = z.infer<typeof insertProcessMapSchema>;
export type InsertCaptureTranscript = z.infer<typeof insertCaptureTranscriptSchema>;
export type InsertCaptureProcedure = z.infer<typeof insertCaptureProcedureSchema>;
