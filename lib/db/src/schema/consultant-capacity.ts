import { pgTable, serial, integer, text, numeric, timestamp, date } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const consultantCapacityTable = pgTable("consultant_capacity", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  weekStartDate: date("week_start_date").notNull(),
  targetHours: numeric("target_hours", { precision: 5, scale: 2 }).notNull().default("40"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type ConsultantCapacity = typeof consultantCapacityTable.$inferSelect;
