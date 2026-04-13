import { pgTable, text, serial, timestamp, integer, boolean, unique } from "drizzle-orm/pg-core";
import { engagementsTable } from "./engagements";
import { usersTable } from "./users";

export const artefactReleasesTable = pgTable("artefact_releases", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id, { onDelete: "cascade" }),
  artefactType: text("artefact_type").notNull(),
  artefactId: integer("artefact_id").notNull(),
  status: text("status").notNull().default("draft"),
  visibility: text("visibility").notNull().default("internal"),
  requiresReview: boolean("requires_review").notNull().default(true),
  autoReleaseEligible: boolean("auto_release_eligible").notNull().default(false),
  overrideAutoRelease: boolean("override_auto_release").notNull().default(false),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: integer("reviewed_by").references(() => usersTable.id),
  releasedAt: timestamp("released_at", { withTimezone: true }),
  releasedBy: integer("released_by").references(() => usersTable.id),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedBy: integer("revoked_by").references(() => usersTable.id),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, t => [unique("artefact_releases_eng_type_id").on(t.engagementId, t.artefactType, t.artefactId)]);

export type ArtefactRelease = typeof artefactReleasesTable.$inferSelect;
export type InsertArtefactRelease = typeof artefactReleasesTable.$inferInsert;
