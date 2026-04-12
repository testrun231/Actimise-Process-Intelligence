import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { engagementsTable } from "./engagements";
import { usersTable } from "./users";

export const continuousImprovementTable = pgTable("continuous_improvement_items", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull().default("improvement_idea"),
  status: text("status").notNull().default("open"),
  priority: text("priority").notNull().default("medium"),
  createdBy: integer("created_by").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type ContinuousImprovementItem = typeof continuousImprovementTable.$inferSelect;
