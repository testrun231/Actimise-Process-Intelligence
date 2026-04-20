import { pgTable, text, serial, timestamp, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { organisationsTable } from "./organisations";

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("actimise_consultant"),
  organisationId: integer("organisation_id").references(() => organisationsTable.id),
  jobTitle: text("job_title"),
  onboarded: boolean("onboarded").notNull().default(false),
  isFreeTrialUser: boolean("is_free_trial_user").notNull().default(false),
  /**
   * Token revocation via version counter.
   * Every JWT payload includes the tokenVersion at sign time.
   * requireAuth checks payload.tokenVersion === db row tokenVersion.
   * Increment this to invalidate all live tokens for that user (logout, access removal).
   */
  tokenVersion: integer("token_version").notNull().default(0),
  /**
   * Flow mode for client users.
   * "self_directed" — client progresses independently (default).
   * "consultant_led" — consultant drives all phase progression.
   */
  flowMode: text("flow_mode").notNull().default("self_directed"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
