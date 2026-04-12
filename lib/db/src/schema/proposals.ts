import { pgTable, serial, integer, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { engagementsTable } from "./engagements";

export const proposalsTable = pgTable("proposals", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  isDraft: boolean("is_draft").notNull().default(true),
});

export type Proposal = typeof proposalsTable.$inferSelect;
