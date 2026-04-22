ALTER TABLE "process_maps" ADD COLUMN "validation_outcome" jsonb;--> statement-breakpoint
ALTER TABLE "process_maps" ADD COLUMN "reviewed_validation_issue_codes" text[];