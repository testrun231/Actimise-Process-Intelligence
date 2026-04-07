import { pgTable, text, serial, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";

export const discoverySessionsTable = pgTable("discovery_sessions", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const discoveryMessagesTable = pgTable("discovery_messages", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull().references(() => discoverySessionsTable.id),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const clientContextTable = pgTable("client_context", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  businessDescription: text("business_description"),
  sector: text("sector"),
  companySize: text("company_size"),
  geography: text("geography"),
  targetProcess: text("target_process"),
  problemStatement: text("problem_statement"),
  systemsInUse: text("systems_in_use"),
  previousAttempts: text("previous_attempts"),
  constraints: text("constraints"),
  successCriteria: text("success_criteria"),
  painPoints: text("pain_points"),
  processObject: text("process_object"),
  knownGaps: text("known_gaps"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const stakeholdersTable = pgTable("stakeholders", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  name: text("name").notNull(),
  role: text("role").notNull(),
  influenceLevel: text("influence_level").notNull().default("medium"),
  interestLevel: text("interest_level").notNull().default("medium"),
  stance: text("stance").notNull().default("neutral"),
  engagementApproach: text("engagement_approach"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const baselineMetricsTable = pgTable("baseline_metrics", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  metricName: text("metric_name").notNull(),
  currentValue: text("current_value"),
  unit: text("unit"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketResearchTable = pgTable("market_research", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  sectorBenchmarks: text("sector_benchmarks"),
  bestPractices: text("best_practices"),
  regulatoryContext: text("regulatory_context"),
  technologyLandscape: text("technology_landscape"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type DiscoverySession = typeof discoverySessionsTable.$inferSelect;
export type DiscoveryMessage = typeof discoveryMessagesTable.$inferSelect;
export type ClientContext = typeof clientContextTable.$inferSelect;
export type Stakeholder = typeof stakeholdersTable.$inferSelect;
export type BaselineMetric = typeof baselineMetricsTable.$inferSelect;
export type MarketResearch = typeof marketResearchTable.$inferSelect;

export const insertStakeholderSchema = createInsertSchema(stakeholdersTable).omit({ id: true, createdAt: true });
export const insertBaselineMetricSchema = createInsertSchema(baselineMetricsTable).omit({ id: true, createdAt: true });
export type InsertStakeholder = z.infer<typeof insertStakeholderSchema>;
export type InsertBaselineMetric = z.infer<typeof insertBaselineMetricSchema>;
