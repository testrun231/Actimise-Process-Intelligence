import { pgTable, text, serial, timestamp, integer } from "drizzle-orm/pg-core";
import { organisationsTable } from "./organisations";
import { usersTable } from "./users";

export const pipelineProspectsTable = pgTable("pipeline_prospects", {
  id: serial("id").primaryKey(),
  organisationId: integer("organisation_id").references(() => organisationsTable.id),
  companyName: text("company_name").notNull(),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  sector: text("sector"),
  estimatedValue: integer("estimated_value"),
  stage: text("stage").notNull().default("prospect"),
  stageChangedAt: timestamp("stage_changed_at", { withTimezone: true }).notNull().defaultNow(),
  lostReason: text("lost_reason"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  createdBy: integer("created_by").notNull().references(() => usersTable.id),
});

export type PipelineProspect = typeof pipelineProspectsTable.$inferSelect;
