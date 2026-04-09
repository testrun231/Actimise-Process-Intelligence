import { pgTable, text, timestamp, varchar } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const sharedBlueprintsTable = pgTable("shared_blueprints", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  blueprintJson: text("blueprint_json").notNull(),
  platformId: text("platform_id"),
  platformName: text("platform_name"),
  workflowName: text("workflow_name"),
  engagementTitle: text("engagement_title"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at"),
});
