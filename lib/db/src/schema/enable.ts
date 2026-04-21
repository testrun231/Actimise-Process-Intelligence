import { pgTable, text, serial, timestamp, integer, boolean, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";
import { processStepsTable } from "./capture";
import { usersTable } from "./users";

export const sopEntriesTable = pgTable("sop_entries", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  processStepId: integer("process_step_id").references(() => processStepsTable.id),
  stepName: text("step_name").notNull(),
  purpose: text("purpose"),
  scope: text("scope"),
  rolesAndResponsibilities: text("roles_and_responsibilities"),
  trigger: text("trigger"),
  requiredInputs: text("required_inputs"),
  procedure: text("procedure"),
  decisionRules: text("decision_rules"),
  qualityChecks: text("quality_checks"),
  approvalRules: text("approval_rules"),
  exceptionHandling: text("exception_handling"),
  escalationPath: text("escalation_path"),
  context: text("context"), // root cause / improvement rationale for why this SOP exists
  // Traceability fields
  linkedRootCauseIds: jsonb("linked_root_cause_ids"),       // number[] — root causes this SOP helps address
  linkedRecommendationIds: jsonb("linked_recommendation_ids"), // number[] — recommendations this SOP operationalises
  traceabilityNote: text("traceability_note"),              // human-readable chain summary
  traceabilityStatus: text("traceability_status"),          // "full" | "partial" | "none"
  isDraft: boolean("is_draft").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const governanceModelTable = pgTable("governance_model", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  processOwner: text("process_owner"),
  reviewCadence: text("review_cadence"),
  kpis: text("kpis"),
  governanceStructure: text("governance_structure"),
  escalationRoutes: text("escalation_routes"),
  day30Checkpoints: text("day30_checkpoints"),
  day60Checkpoints: text("day60_checkpoints"),
  day90Checkpoints: text("day90_checkpoints"),
  ownerAssignments: text("owner_assignments"),
  isDraft: boolean("is_draft").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const trainingMaterialsTable = pgTable("training_materials", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  role: text("role").notNull(),
  type: text("type").notNull().default("quick_reference"),
  title: text("title").notNull(),
  content: text("content"),
  isDraft: boolean("is_draft").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const changeManagementPlanTable = pgTable("change_management_plans", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  approach: text("approach"),
  planContent: text("plan_content"),
  isDraft: boolean("is_draft").notNull().default(true),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const sopVersionsTable = pgTable("sop_versions", {
  id: serial("id").primaryKey(),
  sopId: integer("sop_id").notNull().references(() => sopEntriesTable.id, { onDelete: "cascade" }),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  procedure: text("procedure"),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  changedBy: integer("changed_by").references(() => usersTable.id),
  changedByName: text("changed_by_name"),
});

export type SopEntry = typeof sopEntriesTable.$inferSelect;
export type GovernanceModel = typeof governanceModelTable.$inferSelect;
export type TrainingMaterial = typeof trainingMaterialsTable.$inferSelect;
export type ChangeManagementPlan = typeof changeManagementPlanTable.$inferSelect;

export const insertSopEntrySchema = createInsertSchema(sopEntriesTable).omit({ id: true, updatedAt: true });
export type InsertSopEntry = z.infer<typeof insertSopEntrySchema>;
