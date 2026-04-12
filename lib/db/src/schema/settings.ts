import { pgTable, text, serial, boolean, timestamp, numeric } from "drizzle-orm/pg-core";

export const settingsTable = pgTable("settings", {
  id: serial("id").primaryKey(),
  platformName: text("platform_name").notNull().default("Actimise Process Intelligence"),
  aiModelText: text("ai_model_text").notNull().default("gpt-5.2"),
  aiModelVision: text("ai_model_vision").notNull().default("gpt-5.2"),
  slackWebhookUrl: text("slack_webhook_url"),
  telegramBotToken: text("telegram_bot_token"),
  telegramChatId: text("telegram_chat_id"),
  notifyOnNewIssue: boolean("notify_on_new_issue").notNull().default(false),
  hourlyRate: numeric("hourly_rate", { precision: 10, scale: 2 }),
  nudgesEnabled: boolean("nudges_enabled").notNull().default(true),
  nudgeLoginEnabled: boolean("nudge_login_enabled").notNull().default(true),
  nudgeAnalysisEnabled: boolean("nudge_analysis_enabled").notNull().default(true),
  nudgePhaseStallEnabled: boolean("nudge_phase_stall_enabled").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type Settings = typeof settingsTable.$inferSelect;
