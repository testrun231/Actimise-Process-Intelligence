import { pgTable, text, serial, timestamp, integer } from "drizzle-orm/pg-core";

export const benchmarkDataTable = pgTable("benchmark_data", {
  id: serial("id").primaryKey(),
  sector: text("sector").notNull(),
  processType: text("process_type").notNull(),
  companySize: text("company_size").notNull(),
  avgCycleTimeMinutes: integer("avg_cycle_time_minutes"),
  avgHandleTimeMinutes: integer("avg_handle_time_minutes"),
  avgBottleneckCount: integer("avg_bottleneck_count"),
  avgReworkCount: integer("avg_rework_count"),
  avgInefficiencyScore: integer("avg_inefficiency_score"),
  avgStepCount: integer("avg_step_count"),
  sampleSize: integer("sample_size").notNull().default(1),
  lastUpdated: timestamp("last_updated", { withTimezone: true }).notNull().defaultNow(),
});

export type BenchmarkData = typeof benchmarkDataTable.$inferSelect;
