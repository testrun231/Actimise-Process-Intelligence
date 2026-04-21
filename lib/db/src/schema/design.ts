import { pgTable, text, serial, timestamp, integer, boolean, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";
import { rootCausesTable } from "./analysis";

export const recommendationsTable = pgTable("recommendations", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  title: text("title").notNull(),
  description: text("description").notNull(),
  linkedRootCauseId: integer("linked_root_cause_id").references(() => rootCausesTable.id),
  priority: text("priority").notNull().default("medium"),
  effort: text("effort").notNull().default("medium"),
  impact: text("impact"),                // high | medium | low (outcome impact)
  category: text("category"),            // automation | elimination | consolidation | resequence | digitise | governance
  expectedBenefit: text("expected_benefit"),    // e.g. "Saves 4 hrs/week per FTE"
  affectedSteps: text("affected_steps"), // comma-separated step names this addresses
  // Three TO-BE options: which option this rec belongs to (null = all options)
  optionType: text("option_type"),       // lean | practical | optimal | null (applies to all)
  // Root cause linkage enrichment
  addressesRootCause: text("addresses_root_cause"), // description of which root cause this addresses
  changeType: text("change_type"),       // removes | consolidates | automates | standardises | resequences | governs
  linkedRootCauseRationale: text("linked_root_cause_rationale"), // why this rec addresses the linked root cause
  // Traceability fields
  expectedKpiEffect: text("expected_kpi_effect"),       // KPI impact inherited from linked root cause (e.g. "Reduce cycle time by 30%")
  linkedEvidenceIds: jsonb("linked_evidence_ids"),       // number[] — evidence items that support this recommendation
  linkedToBeStepIds: jsonb("linked_tobe_step_ids"),      // string[] — TO-BE step names/keys this recommendation produces
  linkedSopIds: jsonb("linked_sop_ids"),                 // number[] — SOP entries that operationalise this recommendation
  implementationCategory: text("implementation_category"), // process_only | requires_system_config | requires_new_technology | requires_org_change
  changeManagementRisk: text("change_management_risk"),    // low | medium | high
  quickWinEligible: boolean("quick_win_eligible").notNull().default(false),
  // 3A — Client approval
  clientApprovalStatus: text("client_approval_status"), // agreed | concern | blocked | null
  clientApprovalNote: text("client_approval_note"),     // encrypted
  isDraft: boolean("is_draft").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const techRecommendationsTable = pgTable("tech_recommendations", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  productName: text("product_name").notNull(),
  problemSolved: text("problem_solved").notNull(),
  linkedRootCauseId: integer("linked_root_cause_id").references(() => rootCausesTable.id),
  implementationComplexity: text("implementation_complexity").notNull().default("medium"),
  priceTier: text("price_tier"),
  integrationConsiderations: text("integration_considerations"),
  alternatives: text("alternatives"),
  businessRelevance: text("business_relevance"),
  keyFeatures: text("key_features"),
  isClientSelected: boolean("is_client_selected").notNull().default(false),
  procurementComplexity: text("procurement_complexity"), // simple | moderate | complex
  regulatoryNote: text("regulatory_note"),
  isDraft: boolean("is_draft").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const raciMatrixTable = pgTable("raci_matrix", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  processStep: text("process_step").notNull(),
  responsible: text("responsible"),
  accountable: text("accountable"),
  consulted: text("consulted"),
  informed: text("informed"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const changeImpactsTable = pgTable("change_impacts", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  area: text("area").notNull(),
  description: text("description").notNull(),
  impactLevel: text("impact_level").notNull().default("medium"),
  affectedRoles: text("affected_roles"),
  mitigationActions: text("mitigation_actions"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Stores each saved version of the TO-BE process map for version history
export const tobeIterationsTable = pgTable("tobe_iterations", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  versionNumber: integer("version_number").notNull().default(1),
  label: text("label"),           // e.g. "v1 — Initial", "v2 — Fewer manual steps", "v3 — AI refined: remove approvals"
  notes: text("notes"),           // AI or user explanation of what changed vs previous
  prompt: text("prompt"),         // The user's refinement instruction (if AI-refined)
  steps: jsonb("steps").notNull(), // Array of step objects (snapshot)
  statsSummary: jsonb("stats_summary"), // { stepsIn, stepsOut, autoCount, bottlenecksRemoved }
  // Three TO-BE options support
  optionType: text("option_type").notNull().default("practical"), // lean | practical | optimal
  optionRationale: text("option_rationale"), // Why this option, what trade-offs it makes
  deltaStepsAdded: integer("delta_steps_added"),
  deltaStepsRemoved: integer("delta_steps_removed"),
  deltaStepsAutomated: integer("delta_steps_automated"),
  deltaHandoffsReduced: integer("delta_handoffs_reduced"),
  deltaEstimatedCycleTimeReduction: text("delta_estimated_cycle_time_reduction"), // e.g. "30–45%"
  // Extended delta model (computed from AS-IS vs TO-BE diff)
  deltaStepsMerged: integer("delta_steps_merged"),            // steps consolidated into one
  deltaControlsAdded: integer("delta_controls_added"),        // new governance/review steps
  deltaWaitStatesRemoved: integer("delta_wait_states_removed"), // wait states eliminated
  deltaReworkLoopsRemoved: integer("delta_rework_loops_removed"),
  deltaModel: jsonb("delta_model"),  // Full structured diff { asIsStepCount, tobeStepCount, addedSteps: [], removedSteps: [], automatedSteps: [], mergedSteps: [], resequencedSteps: [] }
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Standard Operating Procedure documents generated from TO-BE process ───────
export const sopDocumentsTable = pgTable("sop_documents", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  processName: text("process_name").notNull(),
  author: text("author"),
  department: text("department"),
  approvedDate: text("approved_date"),
  version: text("version").notNull().default("1.0"),
  sopGoal: text("sop_goal"),
  // Array of { stepNumber, title, description, role?, system?, warning?, isAutomated? }
  steps: jsonb("steps").notNull().default([]),
  notes: text("notes"),
  isDraft: boolean("is_draft").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type SopDocument = typeof sopDocumentsTable.$inferSelect;

export const marketIntelligenceTable = pgTable("market_intelligence", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  industryContext: text("industry_context"),
  benchmarks: text("benchmarks"),
  competitorPractices: text("competitor_practices"),
  bestPractices: text("best_practices"),
  gaps: text("gaps"),
  isDraft: boolean("is_draft").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type MarketIntelligence = typeof marketIntelligenceTable.$inferSelect;
export type Recommendation = typeof recommendationsTable.$inferSelect;
export type TechRecommendation = typeof techRecommendationsTable.$inferSelect;
export type RaciEntry = typeof raciMatrixTable.$inferSelect;
export type ChangeImpact = typeof changeImpactsTable.$inferSelect;
export type TobeIteration = typeof tobeIterationsTable.$inferSelect;

export const insertRecommendationSchema = createInsertSchema(recommendationsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertTechRecommendationSchema = createInsertSchema(techRecommendationsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertRaciEntrySchema = createInsertSchema(raciMatrixTable).omit({ id: true, createdAt: true });
export const insertChangeImpactSchema = createInsertSchema(changeImpactsTable).omit({ id: true, createdAt: true });

export type InsertRecommendation = z.infer<typeof insertRecommendationSchema>;
export type InsertTechRecommendation = z.infer<typeof insertTechRecommendationSchema>;
