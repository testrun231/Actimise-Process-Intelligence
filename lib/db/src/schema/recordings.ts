import { pgTable, text, serial, timestamp, integer, bigint } from "drizzle-orm/pg-core";
import { engagementsTable } from "./engagements";

export const captureRecordingsTable = pgTable("capture_recordings", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  uploadedByUserId: integer("uploaded_by_user_id").notNull(),
  label: text("label").notNull().default("Recording"),
  recordingType: text("recording_type").notNull().default("upload"),
  objectPath: text("object_path").notNull(),
  mimeType: text("mime_type").notNull(),
  fileSizeBytes: bigint("file_size_bytes", { mode: "number" }).notNull(),
  durationSeconds: integer("duration_seconds"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
