CREATE TABLE "process_area_connections" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"from_area_id" integer NOT NULL,
	"to_area_id" integer NOT NULL,
	"connection_type" text DEFAULT 'sequence' NOT NULL,
	"label" text,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "process_areas" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"area_type" text DEFAULT 'main' NOT NULL,
	"branch_label" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"colour" text,
	"is_parallel" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "capture_data_sources" ADD COLUMN "process_role" text DEFAULT 'primary' NOT NULL;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "process_area_id" integer;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "client_notes" text;--> statement-breakpoint
ALTER TABLE "measure_reports" ADD COLUMN "override_base64" text;--> statement-breakpoint
ALTER TABLE "measure_reports" ADD COLUMN "override_file_name" text;--> statement-breakpoint
ALTER TABLE "measure_reports" ADD COLUMN "override_mime_type" text;--> statement-breakpoint
ALTER TABLE "measure_reports" ADD COLUMN "override_uploaded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "process_areas" ADD CONSTRAINT "process_areas_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;