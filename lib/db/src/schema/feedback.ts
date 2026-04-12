import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { engagementsTable } from "./engagements";
import { usersTable } from "./users";

export const phaseFeedbackTable = pgTable("phase_feedback", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  phase: integer("phase").notNull(),
  rating: integer("rating").notNull(),
  comment: text("comment"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PhaseFeedback = typeof phaseFeedbackTable.$inferSelect;
