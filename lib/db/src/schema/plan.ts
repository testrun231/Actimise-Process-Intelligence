import { pgTable, text, serial, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";

export const roadmapItemsTable = pgTable("roadmap_items", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  description: text("description").notNull(),
  phase: text("phase").notNull().default("quick_wins"),
  owner: text("owner"),
  timeline: text("timeline"),
  impactLevel: text("impact_level").notNull().default("medium"),
  effortLevel: text("effort_level").notNull().default("medium"),
  dependencies: text("dependencies"),
  linkedRootCauseTitle: text("linked_root_cause_title"),
  status: text("status").notNull().default("planned"),
  notes: text("notes"),
  sortOrder: integer("sort_order").notNull().default(0),
  source: text("source").notNull().default("ai"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const risksTable = pgTable("risks", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category"),
  likelihood: integer("likelihood").notNull().default(3),
  impact: integer("impact").notNull().default(3),
  riskScore: integer("risk_score").notNull().default(9),
  mitigationAction: text("mitigation_action"),
  owner: text("owner"),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const decisionsTable = pgTable("decisions", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  decision: text("decision").notNull(),
  rationale: text("rationale"),
  alternativesConsidered: text("alternatives_considered"),
  decisionMaker: text("decision_maker"),
  relatedPhase: integer("related_phase"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const successMetricsTable = pgTable("success_metrics", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  metricName: text("metric_name").notNull(),
  currentValue: text("current_value"),
  targetValue: text("target_value").notNull(),
  unit: text("unit"),
  deadline: text("deadline"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const planReadinessTable = pgTable("plan_readiness", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  readinessSummary: text("readiness_summary"),
  readinessScore: integer("readiness_score"),
  dimensions: jsonb("dimensions"),
  preconditions: jsonb("preconditions"),
  quickWins: jsonb("quick_wins"),
  stakeholderImpacts: jsonb("stakeholder_impacts"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type PlanReadiness = typeof planReadinessTable.$inferSelect;

export type RoadmapItem = typeof roadmapItemsTable.$inferSelect;
export type Risk = typeof risksTable.$inferSelect;
export type Decision = typeof decisionsTable.$inferSelect;
export type SuccessMetric = typeof successMetricsTable.$inferSelect;

export const insertRoadmapItemSchema = createInsertSchema(roadmapItemsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertRiskSchema = createInsertSchema(risksTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertDecisionSchema = createInsertSchema(decisionsTable).omit({ id: true, createdAt: true });
export const insertSuccessMetricSchema = createInsertSchema(successMetricsTable).omit({ id: true, createdAt: true });

export type InsertRoadmapItem = z.infer<typeof insertRoadmapItemSchema>;
export type InsertRisk = z.infer<typeof insertRiskSchema>;
