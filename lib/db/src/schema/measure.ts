import { pgTable, text, serial, timestamp, integer, boolean, real, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";

export const postImplReviewsTable = pgTable("post_impl_reviews", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  reviewPeriod: text("review_period").notNull(),
  reviewDate: text("review_date").notNull(),
  actualMetrics: text("actual_metrics"),
  whatIsWorking: text("what_is_working"),
  whatIsNotWorking: text("what_is_not_working"),
  adjustmentsRequired: text("adjustments_required"),
  implementationFeedback: text("implementation_feedback"),
  reviewType: text("review_type"),                    // 30_day | 60_day | 90_day | custom
  metricActuals: text("metric_actuals"),              // JSON array: [{ metricName, baselineValue, currentValue, unit, improvement }]
  rootCauseResolutions: text("root_cause_resolutions"), // JSON array: [{ rootCauseTitle, status, evidence }]
  overallSatisfactionRating: integer("overall_satisfaction_rating"), // 1-5
  consultantNotes: text("consultant_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const roiSummaryTable = pgTable("roi_summary", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  actualImprovementAchieved: text("actual_improvement_achieved"),
  costAvoided: real("cost_avoided"),
  timeSaved: real("time_saved"),
  implementationCost: real("implementation_cost"),
  engagementCost: real("engagement_cost"),
  roiPercentage: real("roi_percentage"),
  roiNarrative: text("roi_narrative"),
  rootCauseResolutionSummary: text("root_cause_resolution_summary"), // JSON: { rootCause, resolved, evidence, kpiDelta }[]
  // Traceability fields
  linkedRecommendationIds: jsonb("linked_recommendation_ids"), // number[] — recommendations that contributed to this ROI
  linkedToBeStepIds: jsonb("linked_tobe_step_ids"),            // string[] — TO-BE steps involved in changes measured
  linkedSopIds: jsonb("linked_sop_ids"),                       // number[] — SOPs that operationalised the changes
  attributionType: text("attribution_type"),                   // "direct" | "contributory" | "inferred"
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const measureReportsTable = pgTable("measure_reports", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  content: text("content").notNull(),
  isDraft: boolean("is_draft").notNull().default(true),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  // Custom report override — consultant uploads their own PDF/document
  overrideBase64: text("override_base64"),           // base64-encoded file content
  overrideFileName: text("override_file_name"),       // original filename (e.g. "Final Report Q4.pdf")
  overrideMimeType: text("override_mime_type"),       // e.g. "application/pdf"
  overrideUploadedAt: timestamp("override_uploaded_at", { withTimezone: true }),
});

export type PostImplReview = typeof postImplReviewsTable.$inferSelect;
export type RoiSummaryRecord = typeof roiSummaryTable.$inferSelect;
export type MeasureReport = typeof measureReportsTable.$inferSelect;

export const insertPostImplReviewSchema = createInsertSchema(postImplReviewsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertPostImplReview = z.infer<typeof insertPostImplReviewSchema>;
