CREATE TABLE "alias_resolutions" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"extraction_batch_id" text,
	"canonical" text NOT NULL,
	"surface_forms" jsonb,
	"merge_rule" text,
	"confidence" real,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "capture_extraction_meta" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"batch_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"target_process_name" text,
	"scope_summary" jsonb,
	"swimlanes" jsonb,
	"gateways" jsonb,
	"loops" jsonb,
	"end_events" jsonb,
	"cross_lane_linkages" jsonb,
	"alias_resolutions" jsonb,
	"column_semantics" jsonb,
	"out_of_scope_events" jsonb,
	"unplaced_events" jsonb,
	"unused_inputs" jsonb,
	"evidence_gaps" jsonb,
	"capture_readiness" jsonb,
	"self_check_notes" text,
	CONSTRAINT "capture_extraction_meta_batch_id_unique" UNIQUE("batch_id")
);
--> statement-breakpoint
CREATE TABLE "out_of_scope_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"extraction_batch_id" text,
	"source_ids" jsonb,
	"apparent_process" text,
	"exclusion_rule" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "process_cross_lane_linkages" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"process_map_id" integer,
	"extraction_batch_id" text,
	"from_step_id" integer,
	"to_step_id" integer,
	"linkage_quality" real,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "process_end_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"process_map_id" integer,
	"extraction_batch_id" text,
	"end_event_id" text,
	"name" text NOT NULL,
	"description" text,
	"desirable" boolean DEFAULT true NOT NULL,
	"after_step_id" integer,
	"evidence_status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "process_gateways" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"process_map_id" integer,
	"extraction_batch_id" text,
	"gateway_id" text,
	"gateway_type" text DEFAULT 'XOR' NOT NULL,
	"description" text,
	"after_step_id" integer,
	"paths" jsonb,
	"evidence_status" text,
	"confidence" real,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "process_loops" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"process_map_id" integer,
	"extraction_batch_id" text,
	"loop_id" text,
	"from_step_id" integer,
	"back_to_step_id" integer,
	"trigger_condition" text,
	"observed_frequency" text,
	"evidence_status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sop_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"sop_id" integer NOT NULL,
	"engagement_id" integer NOT NULL,
	"procedure" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_by" integer,
	"changed_by_name" text
);
--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "client_website_url" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "website_research_summary" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "website_mismatch_flag" boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "website_mismatch_note" text;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "branch_labels" jsonb;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "ownership_bottleneck" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "evidence_gap_flag" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "rework_rate" real;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "owner_concentration" jsonb;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "source_step_id" text;--> statement-breakpoint
ALTER TABLE "root_causes" ADD COLUMN "client_feedback_response" text;--> statement-breakpoint
ALTER TABLE "root_causes" ADD COLUMN "client_feedback_comment" text;--> statement-breakpoint
ALTER TABLE "root_causes" ADD COLUMN "regulatory_implication" text;--> statement-breakpoint
ALTER TABLE "root_causes" ADD COLUMN "hypothesis_questions" text;--> statement-breakpoint
ALTER TABLE "recommendations" ADD COLUMN "client_approval_status" text;--> statement-breakpoint
ALTER TABLE "recommendations" ADD COLUMN "client_approval_note" text;--> statement-breakpoint
ALTER TABLE "roadmap_items" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "governance_model" ADD COLUMN "owner_assignments" text;--> statement-breakpoint
ALTER TABLE "alias_resolutions" ADD CONSTRAINT "alias_resolutions_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_extraction_meta" ADD CONSTRAINT "capture_extraction_meta_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "out_of_scope_events" ADD CONSTRAINT "out_of_scope_events_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "process_cross_lane_linkages" ADD CONSTRAINT "process_cross_lane_linkages_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "process_end_events" ADD CONSTRAINT "process_end_events_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "process_gateways" ADD CONSTRAINT "process_gateways_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "process_loops" ADD CONSTRAINT "process_loops_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop_versions" ADD CONSTRAINT "sop_versions_sop_id_sop_entries_id_fk" FOREIGN KEY ("sop_id") REFERENCES "public"."sop_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop_versions" ADD CONSTRAINT "sop_versions_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop_versions" ADD CONSTRAINT "sop_versions_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;