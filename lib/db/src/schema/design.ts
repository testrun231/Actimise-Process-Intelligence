import { pgTable, text, serial, timestamp, integer, boolean } from "drizzle-orm/pg-core";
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
  isClientSelected: boolean("is_client_selected").notNull().default(false),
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

export type Recommendation = typeof recommendationsTable.$inferSelect;
export type TechRecommendation = typeof techRecommendationsTable.$inferSelect;
export type RaciEntry = typeof raciMatrixTable.$inferSelect;
export type ChangeImpact = typeof changeImpactsTable.$inferSelect;

export const insertRecommendationSchema = createInsertSchema(recommendationsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertTechRecommendationSchema = createInsertSchema(techRecommendationsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertRaciEntrySchema = createInsertSchema(raciMatrixTable).omit({ id: true, createdAt: true });
export const insertChangeImpactSchema = createInsertSchema(changeImpactsTable).omit({ id: true, createdAt: true });

export type InsertRecommendation = z.infer<typeof insertRecommendationSchema>;
export type InsertTechRecommendation = z.infer<typeof insertTechRecommendationSchema>;
