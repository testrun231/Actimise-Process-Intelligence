CREATE TABLE "capture_import_previews" (
	"id" serial PRIMARY KEY NOT NULL,
	"preview_id" text NOT NULL,
	"engagement_id" integer NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "capture_import_previews_preview_id_unique" UNIQUE("preview_id")
);
--> statement-breakpoint
CREATE TABLE "capture_import_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"created_by" integer,
	"status" text DEFAULT 'collecting' NOT NULL,
	"source_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extraction_mode" text,
	"extraction_result" jsonb,
	"validation_outcome" jsonb,
	"tokens_used" integer,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "internal_notes" text;--> statement-breakpoint
ALTER TABLE "capture_data_sources" ADD COLUMN "reusable_for_refinement" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "capture_data_sources" ADD COLUMN "content_encrypted" text;--> statement-breakpoint
ALTER TABLE "capture_data_sources" ADD COLUMN "content_sha256" text;--> statement-breakpoint
ALTER TABLE "capture_data_sources" ADD COLUMN "token_count" integer;--> statement-breakpoint
ALTER TABLE "capture_data_sources" ADD COLUMN "last_used_in_extraction" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "process_context" ADD COLUMN "client_approach_preference" text;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "gateway_type" text;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "path_label" text;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "parent_gateway_step_id" integer;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "is_parallel_track" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "terminates_path" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "roadmap_items" ADD COLUMN "source" text DEFAULT 'ai' NOT NULL;--> statement-breakpoint
ALTER TABLE "capture_import_previews" ADD CONSTRAINT "capture_import_previews_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_import_sessions" ADD CONSTRAINT "capture_import_sessions_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;