import { pgTable, text, serial, timestamp, integer, boolean } from "drizzle-orm/pg-core";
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
  processTrigger: text("process_trigger"),
  processEndState: text("process_end_state"),
  processVolume: text("process_volume"),
  estimatedCycleTime: text("estimated_cycle_time"),
  errorOrReworkRate: text("error_or_rework_rate"),
  estimatedCostImpact: text("estimated_cost_impact"),
  programSponsor: text("program_sponsor"),
  accountableOwner: text("accountable_owner"),
  captureSessionCandidates: text("capture_session_candidates"),
  regulatoryContext: text("regulatory_context"),
  knownResistors: text("known_resistors"),
  integrationGaps: text("integration_gaps"),
  businessCaseReadiness: text("business_case_readiness"),
  scopeInScope: text("scope_in_scope"),
  scopeOutOfScope: text("scope_out_of_scope"),
  scopeBoundaryNotes: text("scope_boundary_notes"),
  scopeAgreedAt: timestamp("scope_agreed_at", { withTimezone: true }),
  scopeAgreedBy: integer("scope_agreed_by"),
  consultantSessionNotes: text("consultant_session_notes"),
  consultantSessionType: text("consultant_session_type"),
  consultantSessionCompletedAt: timestamp("consultant_session_completed_at", { withTimezone: true }),
  manuallyLockedFields: text("manually_locked_fields"),
  consultantResearchNotes: text("consultant_research_notes"),
  selectedApproach: text("selected_approach"),        // lean | practical | optimal — agreed during Discovery
  clientWebsiteUrl: text("client_website_url"),       // plain URL — not encrypted (public info)
  websiteResearchSummary: text("website_research_summary"), // encrypted AI summary of website
  websiteMismatchFlag: boolean("website_mismatch_flag").default(false),
  websiteMismatchNote: text("website_mismatch_note"), // encrypted mismatch explanation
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
  department: text("department"),
  captureSessionRequired: boolean("capture_session_required").notNull().default(false),
  decisionAuthority: text("decision_authority"),
  resistanceReason: text("resistance_reason"),
  interviewedInDiscovery: boolean("interviewed_in_discovery").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const baselineMetricsTable = pgTable("baseline_metrics", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  metricName: text("metric_name").notNull(),
  currentValue: text("current_value"),
  unit: text("unit"),
  notes: text("notes"),
  targetValue: text("target_value"),
  metricCategory: text("metric_category"),
  dataSource: text("data_source"),
  isEstimate: boolean("is_estimate").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketResearchTable = pgTable("market_research", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  sectorBenchmarks: text("sector_benchmarks"),
  bestPractices: text("best_practices"),
  regulatoryContext: text("regulatory_context"),
  technologyLandscape: text("technology_landscape"),
  disclaimer: text("disclaimer"),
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
