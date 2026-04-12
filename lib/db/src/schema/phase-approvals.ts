import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { engagementsTable } from "./engagements";
import { usersTable } from "./users";

export const phaseApprovalsTable = pgTable("phase_approvals", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  phase: integer("phase").notNull(),
  approvedBy: integer("approved_by").notNull().references(() => usersTable.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }).notNull().defaultNow(),
  approvalNote: text("approval_note"),
  ipAddress: text("ip_address"),
});

export type PhaseApproval = typeof phaseApprovalsTable.$inferSelect;
