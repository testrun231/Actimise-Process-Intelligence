import { pgTable, text, serial, timestamp, integer, boolean, jsonb } from "drizzle-orm/pg-core";

export const evalTestCasesTable = pgTable("eval_test_cases", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  inputText: text("input_text").notNull(),
  expectedOutput: jsonb("expected_output").notNull(),
  active: boolean("active").default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const evalRunsTable = pgTable("eval_runs", {
  id: serial("id").primaryKey(),
  label: text("label"),
  runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
  totalCases: integer("total_cases"),
  passed: integer("passed"),
  failed: integer("failed"),
  overallScore: integer("overall_score"),
  modelUsed: text("model_used"),
  notes: text("notes"),
});

export const evalResultsTable = pgTable("eval_results", {
  id: serial("id").primaryKey(),
  runId: integer("run_id").references(() => evalRunsTable.id, { onDelete: "cascade" }),
  testCaseId: integer("test_case_id").references(() => evalTestCasesTable.id),
  category: text("category"),
  testCaseName: text("test_case_name"),
  actualOutput: jsonb("actual_output"),
  score: integer("score"),
  passed: boolean("passed"),
  failureReason: text("failure_reason"),
  modelUsed: text("model_used"),
  runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
});

export type EvalTestCase = typeof evalTestCasesTable.$inferSelect;
export type EvalRun = typeof evalRunsTable.$inferSelect;
export type EvalResult = typeof evalResultsTable.$inferSelect;
