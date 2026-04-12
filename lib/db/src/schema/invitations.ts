import { pgTable, text, serial, timestamp, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";
import { usersTable } from "./users";
import { organisationsTable } from "./organisations";

export const invitationsTable = pgTable("invitations", {
  id: serial("id").primaryKey(),
  email: text("email").notNull(),
  inviteeName: text("invitee_name"),
  role: text("role").notNull(),
  inviteType: text("invite_type").notNull().default("client"),
  engagementId: integer("engagement_id").references(() => engagementsTable.id),
  organisationId: integer("organisation_id").references(() => organisationsTable.id),
  invitedByUserId: integer("invited_by_user_id").references(() => usersTable.id),
  message: text("message"),
  flowMode: text("flow_mode").notNull().default("self_directed"),
  token: text("token").notNull().unique(),
  emailSent: boolean("email_sent").notNull().default(false),
  status: text("status").notNull().default("pending"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertInvitationSchema = createInsertSchema(invitationsTable).omit({ id: true, createdAt: true });
export type InsertInvitation = z.infer<typeof insertInvitationSchema>;
export type Invitation = typeof invitationsTable.$inferSelect;

export const accessRequestsTable = pgTable("access_requests", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  company: text("company").notNull(),
  jobTitle: text("job_title").notNull(),
  message: text("message"),
  // Intake form extra fields
  sector: text("sector"),
  companySize: text("company_size"),
  country: text("country"),
  targetProcess: text("target_process"),
  problemStatement: text("problem_statement"),
  urgency: text("urgency"),
  phone: text("phone"),
  source: text("source").default("manual"),
  status: text("status").notNull().default("pending"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedByUserId: integer("reviewed_by_user_id").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertAccessRequestSchema = createInsertSchema(accessRequestsTable).omit({ id: true, createdAt: true });
export type InsertAccessRequest = z.infer<typeof insertAccessRequestSchema>;
export type AccessRequest = typeof accessRequestsTable.$inferSelect;
