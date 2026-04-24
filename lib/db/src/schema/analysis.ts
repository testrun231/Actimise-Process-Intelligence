import { pgTable, text, serial, timestamp, integer, boolean, real, jsonb } from "drizzle-orm/pg-core";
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
  clientVsBenchmark: text("client_vs_benchmark"), // JSON: { kpi, clientValue, benchmark, gap, interpretation }[]
  totalCycleTimeMinutes: real("total_cycle_time_minutes"),
  totalHandleTimeMinutes: real("total_handle_time_minutes"),
  totalWaitTimeMinutes: real("total_wait_time_minutes"),
  valueAddRatio: real("value_add_ratio"),
  manualStepRatio: real("manual_step_ratio"),
  bottleneckCount: integer("bottleneck_count"),
  reworkCount: integer("rework_count"),
  dataQualityWarning: text("data_quality_warning"),
  technicalDetail: text("technical_detail"),
  whatWeFoundSummary: text("what_we_found_summary"),
  hiddenSections: jsonb("hidden_sections").default([]),
  isDraft: boolean("is_draft").notNull().default(true),
  dataQualityGaps: text("data_quality_gaps"),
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
  opportunityEstimateType: text("opportunity_estimate_type"), // directional_estimate | assumption_based | not_available
  // Evidence chain (Symptom → Evidence → Root Cause chain)
  symptomDescription: text("symptom_description"),   // What observable symptom led to this root cause
  linkedEvidenceIds: jsonb("linked_evidence_ids"),   // integer[] of evidenceItemsTable IDs that support this
  linkedStepNames: text("linked_step_names"),        // Comma-separated step names most affected (replaces linkedSteps)
  rootCauseCategory: text("root_cause_category"),    // ownership_ambiguity | too_many_handoffs | duplicate_data_entry | poor_system_integration | weak_standardisation | badly_placed_controls | poor_exception_handling | upstream_data_quality | hidden_wait_states | fragmented_communication
  // Root cause chaining — links this finding forward to the design / plan
  linkedCanonicalStepKeys: jsonb("linked_canonical_step_keys"), // string[] of canonical step keys most affected
  linkedToBeChangeIds: jsonb("linked_tobe_change_ids"),        // string[] of TO-BE step names that address this root cause
  expectedKpiEffect: text("expected_kpi_effect"),              // e.g. "Cycle time reduced by 30–45%" — quantified expected outcome
  sortOrder: integer("sort_order").notNull().default(0),
  // Client validation (2A)
  clientFeedbackResponse: text("client_feedback_response"),  // accurate | partial | inaccurate
  clientFeedbackComment: text("client_feedback_comment"),    // encrypted
  // Regulatory implication (2B)
  regulatoryImplication: text("regulatory_implication"),     // encrypted
  // Hypothesis validation questions (2C)
  hypothesisQuestions: text("hypothesis_questions"),         // encrypted, JSON array of strings
  excludedFromReport: boolean("excluded_from_report").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

// ── AS-IS Process Snapshot — layered view of the current-state process ────────
// Generated from process steps + traces; four layers serve different audiences.
export const asisSnapshotTable = pgTable("asis_snapshot", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  // Executive layer: summarised for senior stakeholder consumption
  executiveSummary: text("executive_summary"),        // 3–4 sentence plain-language summary
  executiveSteps: jsonb("executive_steps"),            // Array of { stage, label, notes } — 8–12 items
  processCharacteristics: jsonb("process_characteristics"), // { cycleTime, handoffs, touchpoints, automationLevel }
  keyDysfunctions: jsonb("key_dysfunctions"),         // [{ label, severity, description }] top 4–6 dysfunctions
  // Operational layer: full step-by-step with roles/systems/times
  operationalSteps: jsonb("operational_steps"),        // Full step array (from processStepsTable, enriched)
  swimlaneOrder: jsonb("swimlane_order"),              // string[] — ordered list of swimlanes
  // Evidence quality layer: per-step evidence status and confidence
  evidenceMatrix: jsonb("evidence_matrix"),            // [{ stepId, label, evidenceStatus, confidence, sourceCount }]
  evidenceSummary: text("evidence_summary"),           // Narrative of evidence quality
  // Diagnostic layer: root cause linkage, bottleneck heatmap, variant analysis
  diagnosticHighlights: jsonb("diagnostic_highlights"), // [{ type, label, description, severity, linkedStepIds }]
  variantSummary: text("variant_summary"),             // Narrative description of trace variant landscape
  // Aggregate statistics
  totalSteps: integer("total_steps"),
  manualSteps: integer("manual_steps"),
  automatedSteps: integer("automated_steps"),
  decisionPoints: integer("decision_points"),
  handoffCount: integer("handoff_count"),
  bottleneckCount: integer("bottleneck_count"),
  reworkLoopCount: integer("rework_loop_count"),
  estimatedCycleTimeMinutes: real("estimated_cycle_time_minutes"),
  estimatedWaitTimeMinutes: real("estimated_wait_time_minutes"),
  isDraft: boolean("is_draft").notNull().default(true),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const postDiagnosticProposalsTable = pgTable("post_diagnostic_proposals", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  content: text("content"),
  isDraft: boolean("is_draft").notNull().default(true),
  markedSentAt: timestamp("marked_sent_at", { withTimezone: true }),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type AsisSnapshot = typeof asisSnapshotTable.$inferSelect;
export type AnalysisResult = typeof analysisResultsTable.$inferSelect;
export type RootCause = typeof rootCausesTable.$inferSelect;
export type PostDiagnosticProposal = typeof postDiagnosticProposalsTable.$inferSelect;

export const insertRootCauseSchema = createInsertSchema(rootCausesTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertRootCause = z.infer<typeof insertRootCauseSchema>;
