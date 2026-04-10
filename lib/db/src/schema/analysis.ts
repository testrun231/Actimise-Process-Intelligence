import { pgTable, text, serial, timestamp, integer, boolean, real } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";

export const analysisResultsTable = pgTable("analysis_results", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  inefficiencyScore: real("inefficiency_score"),
  inefficiencyExplanation: text("inefficiency_explanation"),
  keyObservations: text("key_observations"),
  automationOpportunities: text("automation_opportunities"),
  businessCaseEstimate: text("business_case_estimate"),
  benchmarkComparison: text("benchmark_comparison"),
  totalCycleTimeMinutes: real("total_cycle_time_minutes"),
  totalHandleTimeMinutes: real("total_handle_time_minutes"),
  totalWaitTimeMinutes: real("total_wait_time_minutes"),
  valueAddRatio: real("value_add_ratio"),
  manualStepRatio: real("manual_step_ratio"),
  bottleneckCount: integer("bottleneck_count"),
  reworkCount: integer("rework_count"),
  dataQualityWarning: text("data_quality_warning"),
  technicalDetail: text("technical_detail"),
  isDraft: boolean("is_draft").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const rootCausesTable = pgTable("root_causes", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  title: text("title").notNull(),
  description: text("description").notNull(),
  whyChain: text("why_chain"),
  linkedSteps: text("linked_steps"),
  category: text("category"),
  // Enhanced root cause fields
  severity: text("severity"),           // critical | high | medium | low
  confidenceLevel: text("confidence_level"), // proven | likely | hypothesis
  impactedKpi: text("impacted_kpi"),    // e.g. "Cycle time", "Error rate", "Cost per case"
  opportunitySize: text("opportunity_size"), // e.g. "High — estimated 40% cycle time reduction"
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type AnalysisResult = typeof analysisResultsTable.$inferSelect;
export type RootCause = typeof rootCausesTable.$inferSelect;

export const insertRootCauseSchema = createInsertSchema(rootCausesTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertRootCause = z.infer<typeof insertRootCauseSchema>;
