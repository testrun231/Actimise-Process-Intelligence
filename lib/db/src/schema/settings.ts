import { pgTable, text, serial, boolean, timestamp, numeric } from "drizzle-orm/pg-core";

export const settingsTable = pgTable("settings", {
  id: serial("id").primaryKey(),
  platformName: text("platform_name").notNull().default("Actimise Process Intelligence"),
  aiModelText: text("ai_model_text").notNull().default("gpt-5.5"),
  aiModelVision: text("ai_model_vision").notNull().default("gpt-5.5"),
  slackWebhookUrl: text("slack_webhook_url"),
  telegramBotToken: text("telegram_bot_token"),
  telegramChatId: text("telegram_chat_id"),
  notifyOnNewIssue: boolean("notify_on_new_issue").notNull().default(false),
  // Granular notification controls — email
  notifyEmailNewIntake: boolean("notify_email_new_intake").notNull().default(true),
  notifyEmailEngagementRequest: boolean("notify_email_engagement_request").notNull().default(true),
  notifyEmailPhaseAdvancement: boolean("notify_email_phase_advancement").notNull().default(false),
  // Granular notification controls — Slack
  notifySlackNewIntake: boolean("notify_slack_new_intake").notNull().default(false),
  notifySlackEngagementRequest: boolean("notify_slack_engagement_request").notNull().default(false),
  notifySlackPhaseAdvancement: boolean("notify_slack_phase_advancement").notNull().default(false),
  notifySlackNewIssue: boolean("notify_slack_new_issue").notNull().default(false),
  hourlyRate: numeric("hourly_rate", { precision: 10, scale: 2 }),
  nudgesEnabled: boolean("nudges_enabled").notNull().default(true),
  nudgeLoginEnabled: boolean("nudge_login_enabled").notNull().default(true),
  nudgeAnalysisEnabled: boolean("nudge_analysis_enabled").notNull().default(true),
  nudgePhaseStallEnabled: boolean("nudge_phase_stall_enabled").notNull().default(true),
  // White-label branding
  brandName: text("brand_name").notNull().default("Actimise"),
  brandLogoUrl: text("brand_logo_url"),
  brandPrimaryColour: text("brand_primary_colour").notNull().default("#1c3967"),
  brandAccentColour: text("brand_accent_colour").notNull().default("#ffd427"),
  brandEmailFromName: text("brand_email_from_name").notNull().default("Actimise"),
  brandEmailFromAddress: text("brand_email_from_address"),
  brandPortalWelcomeMessage: text("brand_portal_welcome_message"),
  brandHideActimiseName: boolean("brand_hide_actimise_name").notNull().default(false),
  trialBookingUrl: text("trial_booking_url"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type Settings = typeof settingsTable.$inferSelect;
