import { pgTable, text, serial, timestamp, integer, boolean, jsonb } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const engagementTemplatesTable = pgTable("engagement_templates", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  sector: text("sector"),
  processType: text("process_type"),
  templateData: jsonb("template_data"),
  createdById: integer("created_by_id").references(() => usersTable.id),
  isPublic: boolean("is_public").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type EngagementTemplate = typeof engagementTemplatesTable.$inferSelect;
