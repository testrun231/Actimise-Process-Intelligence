import { pgTable, text, serial, timestamp, integer, unique, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { organisationsTable } from "./organisations";
import { usersTable } from "./users";

export const engagementsTable = pgTable("engagements", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").notNull().default("active"),
  currentPhase: integer("current_phase").notNull().default(1),
  organisationId: integer("organisation_id").notNull().references(() => organisationsTable.id),
  leadConsultantId: integer("lead_consultant_id").references(() => usersTable.id),
  parentEngagementId: integer("parent_engagement_id"),
  completionSummary: text("completion_summary"),
  clientCanAdvancePhase: boolean("client_can_advance_phase").notNull().default(false),
  clientVisiblePhase: integer("client_visible_phase").notNull().default(1),
  deliveryMode: text("delivery_mode").notNull().default("reviewed"),
  autoReleaseEnabled: boolean("auto_release_enabled").notNull().default(false),
  isFreeTrialEngagement: boolean("is_free_trial_engagement").notNull().default(false),
  freeTrialEmail: text("free_trial_email"),
  deliveryModeChangedAt: timestamp("delivery_mode_changed_at", { withTimezone: true }),
  deliveryModeChangedBy: integer("delivery_mode_changed_by").references(() => usersTable.id),
  deliveryModePreviousValue: text("delivery_mode_previous_value"),
  phaseReviewRequestedAt: timestamp("phase_review_requested_at", { withTimezone: true }),
  phaseReviewRequestedBy: integer("phase_review_requested_by").references(() => usersTable.id),
  trialReminderSentAt: timestamp("trial_reminder_sent_at", { withTimezone: true }),
  quotedFee: integer("quoted_fee"),
  internalNotes: text("internal_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const engagementAccessTable = pgTable("engagement_access", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  role: text("role").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Presence tracking — one row per user per engagement, upserted on heartbeat ──
export const engagementPresenceTable = pgTable("engagement_presence", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  userName: text("user_name").notNull(),
  currentPhase: text("current_phase"),
  lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
}, t => [unique("presence_eng_user").on(t.engagementId, t.userId)]);

// ── Activity log — append-only timeline of significant engagement events ──
export const engagementActivityTable = pgTable("engagement_activity", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  userName: text("user_name").notNull(),
  action: text("action").notNull(),
  detail: text("detail"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Disclaimer signatures — one row per signed disclaimer ──────────────────
export const disclaimerSignaturesTable = pgTable("disclaimer_signatures", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").references(() => engagementsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  signerName: text("signer_name").notNull(),
  signerEmail: text("signer_email").notNull(),
  signerRole: text("signer_role"),
  disclaimerVersion: text("disclaimer_version").notNull().default("1.0"),
  disclaimerType: text("disclaimer_type").notNull().default("engagement"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  signedAt: timestamp("signed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertEngagementSchema = createInsertSchema(engagementsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertEngagement = z.infer<typeof insertEngagementSchema>;
export type Engagement = typeof engagementsTable.$inferSelect;
export type EngagementAccess = typeof engagementAccessTable.$inferSelect;
export type EngagementPresence = typeof engagementPresenceTable.$inferSelect;
export type EngagementActivity = typeof engagementActivityTable.$inferSelect;
export type DisclaimerSignature = typeof disclaimerSignaturesTable.$inferSelect;
