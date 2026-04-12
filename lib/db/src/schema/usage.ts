import { pgTable, text, serial, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { engagementsTable } from "./engagements";

export const usageEventsTable = pgTable("usage_events", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => usersTable.id),
  engagementId: integer("engagement_id").references(() => engagementsTable.id),
  eventType: text("event_type").notNull(),
  eventData: jsonb("event_data"),
  userRole: text("user_role"),
  sessionId: text("session_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const stalenessNudgesTable = pgTable("staleness_nudges", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  nudgeType: text("nudge_type").notNull(),
  phase: integer("phase"),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
});

export type UsageEvent = typeof usageEventsTable.$inferSelect;
export type StalenessNudge = typeof stalenessNudgesTable.$inferSelect;
