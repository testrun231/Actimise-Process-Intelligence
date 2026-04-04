import { pgTable, text, serial, timestamp } from "drizzle-orm/pg-core";

export const settingsTable = pgTable("settings", {
  id: serial("id").primaryKey(),
  platformName: text("platform_name").notNull().default("Actimise Process Intelligence"),
  aiModelText: text("ai_model_text").notNull().default("gpt-5.2"),
  aiModelVision: text("ai_model_vision").notNull().default("gpt-5.2"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type Settings = typeof settingsTable.$inferSelect;
