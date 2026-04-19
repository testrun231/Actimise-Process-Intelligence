import { pgTable, text, serial, timestamp, integer, date } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";
import { roadmapItemsTable } from "./plan";
import { usersTable } from "./users";

export const issuesTable = pgTable("issues", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  title: text("title").notNull(),
  description: text("description").notNull(),
  linkedRoadmapItemId: integer("linked_roadmap_item_id").references(() => roadmapItemsTable.id),
  status: text("status").notNull().default("open"),
  owner: text("owner"),
  priority: text("priority").notNull().default("medium"),
  assignee: text("assignee"),
  dueDate: date("due_date"),
  resolutionNote: text("resolution_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type Issue = typeof issuesTable.$inferSelect;
export const insertIssueSchema = createInsertSchema(issuesTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertIssue = z.infer<typeof insertIssueSchema>;

export const implementWeeklyUpdatesTable = pgTable("implement_weekly_updates", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  weekStarting: date("week_starting").notNull(),
  completedThisWeek: text("completed_this_week"),
  nextWeek: text("next_week"),
  blockers: text("blockers"),
  createdBy: integer("created_by").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ImplementWeeklyUpdate = typeof implementWeeklyUpdatesTable.$inferSelect;

export const clientDocumentsTable = pgTable("client_documents", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  fileName: text("file_name").notNull(),
  fileType: text("file_type").notNull(),
  fileSizeBytes: integer("file_size_bytes").notNull(),
  description: text("description"),
  content: text("content").notNull(),
  uploadedBy: integer("uploaded_by").references(() => usersTable.id),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ClientDocument = typeof clientDocumentsTable.$inferSelect;
