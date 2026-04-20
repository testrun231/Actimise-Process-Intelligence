CREATE TABLE "capture_gaps" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"area" text NOT NULL,
	"severity" text,
	"gap_description" text,
	"questions_to_ask" text,
	"status" text DEFAULT 'open' NOT NULL,
	"addressed_at" timestamp with time zone,
	"addressed_note" text,
	"discovered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"discovered_from" text DEFAULT 'discovery_gap_analysis' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_diagnostic_proposals" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"content" text,
	"is_draft" boolean DEFAULT true NOT NULL,
	"marked_sent_at" timestamp with time zone,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "post_diagnostic_proposals_engagement_id_unique" UNIQUE("engagement_id")
);
--> statement-breakpoint
CREATE TABLE "change_management_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"approach" text,
	"plan_content" text,
	"is_draft" boolean DEFAULT true NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "change_management_plans_engagement_id_unique" UNIQUE("engagement_id")
);
--> statement-breakpoint
CREATE TABLE "client_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"file_name" text NOT NULL,
	"file_type" text NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"description" text,
	"content" text NOT NULL,
	"uploaded_by" integer,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "implement_weekly_updates" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"week_starting" date NOT NULL,
	"completed_this_week" text,
	"next_week" text,
	"blockers" text,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_tokens_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "time_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"date" text NOT NULL,
	"hours" numeric(5, 2) NOT NULL,
	"description" text NOT NULL,
	"phase" text,
	"billable" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proposals" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"content" text NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_draft" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "phase_feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"phase" integer NOT NULL,
	"rating" integer NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "engagement_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"sector" text,
	"process_type" text,
	"template_data" jsonb,
	"created_by_id" integer,
	"is_public" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "benchmark_data" (
	"id" serial PRIMARY KEY NOT NULL,
	"sector" text NOT NULL,
	"process_type" text NOT NULL,
	"company_size" text NOT NULL,
	"avg_cycle_time_minutes" integer,
	"avg_handle_time_minutes" integer,
	"avg_bottleneck_count" integer,
	"avg_rework_count" integer,
	"avg_inefficiency_score" integer,
	"avg_step_count" integer,
	"sample_size" integer DEFAULT 1 NOT NULL,
	"last_updated" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staleness_nudges" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"nudge_type" text NOT NULL,
	"phase" integer,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"engagement_id" integer,
	"event_type" text NOT NULL,
	"event_data" jsonb,
	"user_role" text,
	"session_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consultant_capacity" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"week_start_date" date NOT NULL,
	"target_hours" numeric(5, 2) DEFAULT '40' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "continuous_improvement_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"category" text DEFAULT 'improvement_idea' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "process_patterns" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sector" text NOT NULL,
	"process_type" text NOT NULL,
	"common_root_causes" jsonb,
	"common_recommendations" jsonb,
	"typical_cycle_time_range" text,
	"typical_step_count" text,
	"benchmark_kpis" jsonb,
	"sample_size" integer DEFAULT 0 NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL,
	"last_updated" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consultant_annotations" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"target_type" text NOT NULL,
	"target_id" integer NOT NULL,
	"annotation" text NOT NULL,
	"is_client_visible" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "phase_approvals" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"phase" integer NOT NULL,
	"approved_by" integer NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approval_note" text,
	"ip_address" text
);
--> statement-breakpoint
CREATE TABLE "artefact_releases" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"artefact_type" text NOT NULL,
	"artefact_id" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"visibility" text DEFAULT 'internal' NOT NULL,
	"requires_review" boolean DEFAULT true NOT NULL,
	"auto_release_eligible" boolean DEFAULT false NOT NULL,
	"override_auto_release" boolean DEFAULT false NOT NULL,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" integer,
	"released_at" timestamp with time zone,
	"released_by" integer,
	"revoked_at" timestamp with time zone,
	"revoked_by" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artefact_releases_eng_type_id" UNIQUE("engagement_id","artefact_type","artefact_id")
);
--> statement-breakpoint
CREATE TABLE "engagement_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_user_id" integer NOT NULL,
	"company_name" text NOT NULL,
	"sector" text,
	"size" text,
	"engagement_title" text,
	"message" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"reviewed_by" integer,
	"reviewed_at" timestamp with time zone,
	"consultant_notes" text,
	"engagement_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pipeline_prospects" (
	"id" serial PRIMARY KEY NOT NULL,
	"organisation_id" integer,
	"company_name" text NOT NULL,
	"contact_name" text,
	"contact_email" text,
	"sector" text,
	"estimated_value" integer,
	"stage" text DEFAULT 'prospect' NOT NULL,
	"stage_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lost_reason" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "capture_recordings" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"uploaded_by_user_id" integer NOT NULL,
	"label" text DEFAULT 'Recording' NOT NULL,
	"recording_type" text DEFAULT 'upload' NOT NULL,
	"object_path" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size_bytes" bigint NOT NULL,
	"duration_seconds" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "primary_contact_name" text;--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "primary_contact_role" text;--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "primary_contact_email" text;--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "primary_contact_phone" text;--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "relationship_notes" text;--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "next_action_note" text;--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "last_contacted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "next_action_date" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_free_trial_user" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "flow_mode" text DEFAULT 'self_directed' NOT NULL;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "completion_summary" text;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "client_can_advance_phase" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "client_visible_phase" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "delivery_mode" text DEFAULT 'reviewed' NOT NULL;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "auto_release_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "is_free_trial_engagement" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "free_trial_email" text;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "delivery_mode_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "delivery_mode_changed_by" integer;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "delivery_mode_previous_value" text;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "phase_review_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "phase_review_requested_by" integer;--> statement-breakpoint
ALTER TABLE "engagements" ADD COLUMN "quoted_fee" integer;--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "sector" text;--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "company_size" text;--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "target_process" text;--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "problem_statement" text;--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "urgency" text;--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "source" text DEFAULT 'manual';--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "flow_mode" text DEFAULT 'self_directed' NOT NULL;--> statement-breakpoint
ALTER TABLE "baseline_metrics" ADD COLUMN "target_value" text;--> statement-breakpoint
ALTER TABLE "baseline_metrics" ADD COLUMN "metric_category" text;--> statement-breakpoint
ALTER TABLE "baseline_metrics" ADD COLUMN "data_source" text;--> statement-breakpoint
ALTER TABLE "baseline_metrics" ADD COLUMN "is_estimate" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "process_trigger" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "process_end_state" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "process_volume" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "estimated_cycle_time" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "error_or_rework_rate" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "estimated_cost_impact" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "program_sponsor" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "accountable_owner" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "capture_session_candidates" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "regulatory_context" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "known_resistors" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "integration_gaps" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "business_case_readiness" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "scope_in_scope" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "scope_out_of_scope" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "scope_boundary_notes" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "scope_agreed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "scope_agreed_by" integer;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "consultant_session_notes" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "consultant_session_type" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "consultant_session_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "manually_locked_fields" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "consultant_research_notes" text;--> statement-breakpoint
ALTER TABLE "client_context" ADD COLUMN "selected_approach" text;--> statement-breakpoint
ALTER TABLE "market_research" ADD COLUMN "disclaimer" text;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD COLUMN "department" text;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD COLUMN "capture_session_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD COLUMN "decision_authority" text;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD COLUMN "resistance_reason" text;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD COLUMN "interviewed_in_discovery" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "capture_sessions" ADD COLUMN "agenda_items" text;--> statement-breakpoint
ALTER TABLE "capture_sessions" ADD COLUMN "outcome_summary" text;--> statement-breakpoint
ALTER TABLE "capture_sessions" ADD COLUMN "outcome_saved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "capture_sessions" ADD COLUMN "missing_after_session" text;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "classification_disputed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "process_steps" ADD COLUMN "classification_dispute_note" text;--> statement-breakpoint
ALTER TABLE "analysis_results" ADD COLUMN "client_vs_benchmark" text;--> statement-breakpoint
ALTER TABLE "analysis_results" ADD COLUMN "what_we_found_summary" text;--> statement-breakpoint
ALTER TABLE "analysis_results" ADD COLUMN "data_quality_gaps" text;--> statement-breakpoint
ALTER TABLE "root_causes" ADD COLUMN "opportunity_estimate_type" text;--> statement-breakpoint
ALTER TABLE "recommendations" ADD COLUMN "linked_root_cause_rationale" text;--> statement-breakpoint
ALTER TABLE "recommendations" ADD COLUMN "expected_kpi_effect" text;--> statement-breakpoint
ALTER TABLE "recommendations" ADD COLUMN "linked_evidence_ids" jsonb;--> statement-breakpoint
ALTER TABLE "recommendations" ADD COLUMN "linked_tobe_step_ids" jsonb;--> statement-breakpoint
ALTER TABLE "recommendations" ADD COLUMN "linked_sop_ids" jsonb;--> statement-breakpoint
ALTER TABLE "recommendations" ADD COLUMN "implementation_category" text;--> statement-breakpoint
ALTER TABLE "recommendations" ADD COLUMN "change_management_risk" text;--> statement-breakpoint
ALTER TABLE "recommendations" ADD COLUMN "quick_win_eligible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tech_recommendations" ADD COLUMN "procurement_complexity" text;--> statement-breakpoint
ALTER TABLE "tech_recommendations" ADD COLUMN "regulatory_note" text;--> statement-breakpoint
ALTER TABLE "roadmap_items" ADD COLUMN "linked_root_cause_title" text;--> statement-breakpoint
ALTER TABLE "sop_entries" ADD COLUMN "context" text;--> statement-breakpoint
ALTER TABLE "sop_entries" ADD COLUMN "linked_root_cause_ids" jsonb;--> statement-breakpoint
ALTER TABLE "sop_entries" ADD COLUMN "linked_recommendation_ids" jsonb;--> statement-breakpoint
ALTER TABLE "sop_entries" ADD COLUMN "traceability_note" text;--> statement-breakpoint
ALTER TABLE "sop_entries" ADD COLUMN "traceability_status" text;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "priority" text DEFAULT 'medium' NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "assignee" text;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "due_date" date;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "resolution_note" text;--> statement-breakpoint
ALTER TABLE "post_impl_reviews" ADD COLUMN "review_type" text;--> statement-breakpoint
ALTER TABLE "post_impl_reviews" ADD COLUMN "metric_actuals" text;--> statement-breakpoint
ALTER TABLE "post_impl_reviews" ADD COLUMN "root_cause_resolutions" text;--> statement-breakpoint
ALTER TABLE "post_impl_reviews" ADD COLUMN "overall_satisfaction_rating" integer;--> statement-breakpoint
ALTER TABLE "post_impl_reviews" ADD COLUMN "consultant_notes" text;--> statement-breakpoint
ALTER TABLE "roi_summary" ADD COLUMN "root_cause_resolution_summary" text;--> statement-breakpoint
ALTER TABLE "roi_summary" ADD COLUMN "linked_recommendation_ids" jsonb;--> statement-breakpoint
ALTER TABLE "roi_summary" ADD COLUMN "linked_tobe_step_ids" jsonb;--> statement-breakpoint
ALTER TABLE "roi_summary" ADD COLUMN "linked_sop_ids" jsonb;--> statement-breakpoint
ALTER TABLE "roi_summary" ADD COLUMN "attribution_type" text;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "notify_email_new_intake" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "notify_email_engagement_request" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "notify_email_phase_advancement" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "notify_slack_new_intake" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "notify_slack_engagement_request" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "notify_slack_phase_advancement" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "notify_slack_new_issue" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "hourly_rate" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "nudges_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "nudge_login_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "nudge_analysis_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "nudge_phase_stall_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "brand_name" text DEFAULT 'Actimise' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "brand_logo_url" text;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "brand_primary_colour" text DEFAULT '#1c3967' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "brand_accent_colour" text DEFAULT '#ffd427' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "brand_email_from_name" text DEFAULT 'Actimise' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "brand_email_from_address" text;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "brand_portal_welcome_message" text;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "brand_hide_actimise_name" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "trial_booking_url" text;--> statement-breakpoint
ALTER TABLE "variants" ADD COLUMN "variant_intent" text;--> statement-breakpoint
ALTER TABLE "variants" ADD COLUMN "variant_note" text;--> statement-breakpoint
ALTER TABLE "variants" ADD COLUMN "is_known_to_management" boolean;--> statement-breakpoint
ALTER TABLE "variants" ADD COLUMN "should_be_eliminated" boolean;--> statement-breakpoint
ALTER TABLE "capture_gaps" ADD CONSTRAINT "capture_gaps_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_diagnostic_proposals" ADD CONSTRAINT "post_diagnostic_proposals_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_management_plans" ADD CONSTRAINT "change_management_plans_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_documents" ADD CONSTRAINT "client_documents_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_documents" ADD CONSTRAINT "client_documents_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "implement_weekly_updates" ADD CONSTRAINT "implement_weekly_updates_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "implement_weekly_updates" ADD CONSTRAINT "implement_weekly_updates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_feedback" ADD CONSTRAINT "phase_feedback_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_feedback" ADD CONSTRAINT "phase_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_templates" ADD CONSTRAINT "engagement_templates_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staleness_nudges" ADD CONSTRAINT "staleness_nudges_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staleness_nudges" ADD CONSTRAINT "staleness_nudges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultant_capacity" ADD CONSTRAINT "consultant_capacity_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "continuous_improvement_items" ADD CONSTRAINT "continuous_improvement_items_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "continuous_improvement_items" ADD CONSTRAINT "continuous_improvement_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultant_annotations" ADD CONSTRAINT "consultant_annotations_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultant_annotations" ADD CONSTRAINT "consultant_annotations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_approvals" ADD CONSTRAINT "phase_approvals_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_approvals" ADD CONSTRAINT "phase_approvals_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artefact_releases" ADD CONSTRAINT "artefact_releases_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artefact_releases" ADD CONSTRAINT "artefact_releases_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artefact_releases" ADD CONSTRAINT "artefact_releases_released_by_users_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artefact_releases" ADD CONSTRAINT "artefact_releases_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_requests" ADD CONSTRAINT "engagement_requests_client_user_id_users_id_fk" FOREIGN KEY ("client_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_requests" ADD CONSTRAINT "engagement_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pipeline_prospects" ADD CONSTRAINT "pipeline_prospects_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pipeline_prospects" ADD CONSTRAINT "pipeline_prospects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_recordings" ADD CONSTRAINT "capture_recordings_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_delivery_mode_changed_by_users_id_fk" FOREIGN KEY ("delivery_mode_changed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_phase_review_requested_by_users_id_fk" FOREIGN KEY ("phase_review_requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;