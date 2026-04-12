import { pgTable, serial, text, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";

export const processPatternsTable = pgTable("process_patterns", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  sector: text("sector").notNull(),
  processType: text("process_type").notNull(),
  commonRootCauses: jsonb("common_root_causes"),
  commonRecommendations: jsonb("common_recommendations"),
  typicalCycleTimeRange: text("typical_cycle_time_range"),
  typicalStepCount: text("typical_step_count"),
  benchmarkKpis: jsonb("benchmark_kpis"),
  sampleSize: integer("sample_size").notNull().default(0),
  isPublic: boolean("is_public").notNull().default(true),
  lastUpdated: timestamp("last_updated", { withTimezone: true }).notNull().defaultNow(),
});

export type ProcessPattern = typeof processPatternsTable.$inferSelect;
