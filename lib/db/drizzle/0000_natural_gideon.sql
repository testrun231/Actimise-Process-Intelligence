CREATE TABLE "organisations" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sector" text,
	"country" text,
	"size" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'actimise_consultant' NOT NULL,
	"organisation_id" integer,
	"job_title" text,
	"onboarded" boolean DEFAULT false NOT NULL,
	"token_version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "disclaimer_signatures" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer,
	"user_id" integer NOT NULL,
	"signer_name" text NOT NULL,
	"signer_email" text NOT NULL,
	"signer_role" text,
	"disclaimer_version" text DEFAULT '1.0' NOT NULL,
	"disclaimer_type" text DEFAULT 'engagement' NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"signed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "engagement_access" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "engagement_activity" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"user_name" text NOT NULL,
	"action" text NOT NULL,
	"detail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "engagement_presence" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"user_name" text NOT NULL,
	"current_phase" text,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "presence_eng_user" UNIQUE("engagement_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "engagements" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'active' NOT NULL,
	"current_phase" integer DEFAULT 1 NOT NULL,
	"organisation_id" integer NOT NULL,
	"lead_consultant_id" integer,
	"parent_engagement_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "access_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"company" text NOT NULL,
	"job_title" text NOT NULL,
	"message" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"reviewed_at" timestamp with time zone,
	"reviewed_by_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"invitee_name" text,
	"role" text NOT NULL,
	"invite_type" text DEFAULT 'client' NOT NULL,
	"engagement_id" integer,
	"organisation_id" integer,
	"invited_by_user_id" integer,
	"message" text,
	"token" text NOT NULL,
	"email_sent" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "baseline_metrics" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"metric_name" text NOT NULL,
	"current_value" text,
	"unit" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "client_context" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"business_description" text,
	"sector" text,
	"company_size" text,
	"geography" text,
	"target_process" text,
	"problem_statement" text,
	"systems_in_use" text,
	"previous_attempts" text,
	"constraints" text,
	"success_criteria" text,
	"pain_points" text,
	"process_object" text,
	"known_gaps" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_context_engagement_id_unique" UNIQUE("engagement_id")
);
--> statement-breakpoint
CREATE TABLE "discovery_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" integer NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discovery_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_research" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"sector_benchmarks" text,
	"best_practices" text,
	"regulatory_context" text,
	"technology_landscape" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_research_engagement_id_unique" UNIQUE("engagement_id")
);
--> statement-breakpoint
CREATE TABLE "stakeholders" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"influence_level" text DEFAULT 'medium' NOT NULL,
	"interest_level" text DEFAULT 'medium' NOT NULL,
	"stance" text DEFAULT 'neutral' NOT NULL,
	"engagement_approach" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "canonical_steps" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"family" text NOT NULL,
	"description" text,
	"synonyms" jsonb,
	"universal_examples" jsonb,
	"control_critical" boolean DEFAULT false NOT NULL,
	"typical_prerequisites" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "canonical_steps_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "capture_data_sources" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"session_id" integer,
	"file_name" text NOT NULL,
	"file_type" text DEFAULT 'csv' NOT NULL,
	"source_type" text,
	"row_count" integer,
	"date_range" text,
	"description" text,
	"ai_summary" text,
	"key_insights" text,
	"warnings" text,
	"columns_detected" jsonb,
	"stats" jsonb,
	"status" text DEFAULT 'ready' NOT NULL,
	"steps_extracted" integer DEFAULT 0 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "capture_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"name" text NOT NULL,
	"type" text DEFAULT 'manual' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"process_area_focus" text,
	"recorded_by_user_id" integer,
	"recorded_by_name" text,
	"notes" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evidence_conflicts" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"related_step_id" integer,
	"conflict_type" text NOT NULL,
	"description" text NOT NULL,
	"sources_involved" jsonb,
	"severity" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolution_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evidence_sources" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"source_type" text DEFAULT 'unknown' NOT NULL,
	"source_name" text NOT NULL,
	"file_name" text,
	"classification_confidence" text DEFAULT 'medium' NOT NULL,
	"detected_system" text,
	"detected_object_type" text,
	"source_status" text DEFAULT 'needs_review' NOT NULL,
	"review_required" boolean DEFAULT true NOT NULL,
	"notes" text,
	"mapped_case_id_columns" text,
	"mapped_timestamp_columns" text,
	"mapped_activity_columns" text,
	"mapped_actor_columns" text,
	"mapped_status_columns" text,
	"mapping_confidence" text,
	"user_confirmed_mapping" boolean DEFAULT false NOT NULL,
	"raw_content" text,
	"linked_session_id" integer,
	"linked_data_source_id" integer,
	"sensitive_evidence" boolean DEFAULT false NOT NULL,
	"observed_vs_inferred" text DEFAULT 'observed' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "process_context" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"process_name" text,
	"process_description" text,
	"case_object" text,
	"case_id_type" text,
	"process_trigger" text,
	"end_state" text,
	"success_outcome" text,
	"teams_involved" text,
	"systems_use" text,
	"known_pain_points" text,
	"normal_path_summary" text,
	"exception_path_summary" text,
	"domain_template" text DEFAULT 'custom',
	"business_area" text,
	"process_category" text,
	"roles_involved" text,
	"secondary_objects" text,
	"object_relationships" text,
	"accountable_owner" text,
	"approvers_reviewers" text,
	"manual_tools_used" text,
	"supporting_documents" text,
	"current_kpis" text,
	"target_kpis" text,
	"missing_roles_to_interview" text,
	"missing_systems_to_capture" text,
	"missing_documents_to_collect" text,
	"scope_status" text DEFAULT 'not_scoped' NOT NULL,
	"scope_boundaries" text,
	"in_scope" text,
	"out_of_scope" text,
	"evidence_gaps" text,
	"compliance_requirements" text,
	"capture_status" text DEFAULT 'active' NOT NULL,
	"has_exception_path" boolean DEFAULT false NOT NULL,
	"has_timing_evidence" boolean DEFAULT false NOT NULL,
	"has_ownership_confirmed" boolean DEFAULT false NOT NULL,
	"capture_strength_score" real,
	"capture_strength_label" text,
	"capture_strength_detail" jsonb,
	"selected_approach" text,
	"design_generated_with_approach" text,
	"plan_generated_with_approach" text,
	"enable_generated_with_approach" text,
	"implement_generated_with_approach" text,
	"measure_generated_with_approach" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "process_context_engagement_id_unique" UNIQUE("engagement_id")
);
--> statement-breakpoint
CREATE TABLE "process_steps" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"capture_session_id" integer,
	"layer" text DEFAULT 'asis' NOT NULL,
	"step_name" text NOT NULL,
	"description" text,
	"stage" text,
	"owner_role" text,
	"assigned_user_id" integer,
	"assigned_user_name" text,
	"system_tool" text,
	"step_class" text DEFAULT 'manual' NOT NULL,
	"step_type" text DEFAULT 'task' NOT NULL,
	"handle_time_minutes" real,
	"wait_time_minutes" real,
	"is_bottleneck" boolean DEFAULT false NOT NULL,
	"is_rework" boolean DEFAULT false NOT NULL,
	"is_value_add" boolean DEFAULT true NOT NULL,
	"is_automation_candidate" boolean DEFAULT false NOT NULL,
	"pain_points" text,
	"inputs" text,
	"outputs" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"bpmn_element_type" text,
	"swimlane" text,
	"linked_step_id" integer,
	"confidence_score" real,
	"ai_generated" boolean DEFAULT false NOT NULL,
	"data_source_id" integer,
	"evidence_source" text,
	"frequency" text,
	"exceptions" text,
	"step_status" text DEFAULT 'confirmed' NOT NULL,
	"path_type" text DEFAULT 'normal' NOT NULL,
	"evidence_status" text DEFAULT 'inferred' NOT NULL,
	"action_type" text,
	"team_name" text,
	"linked_source_ids" jsonb,
	"review_notes" text,
	"object_type" text DEFAULT 'process_step' NOT NULL,
	"abstraction_level" text DEFAULT 'action-level' NOT NULL,
	"object_type_confidence" real,
	"classification_reason" text,
	"canonical_step_key" text,
	"canonical_step_family" text,
	"canonical_mapping_confidence" real,
	"path_classification_confidence" real,
	"evidence_confidence_score" real,
	"impact_score" real,
	"data_quality_score" real,
	"duplicate_artefact_flag" boolean DEFAULT false NOT NULL,
	"duplicate_cluster_key" text,
	"anomaly_flags" jsonb,
	"frequency_count" integer,
	"import_batch_id" text,
	"raw_label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "analysis_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"inefficiency_score" real,
	"inefficiency_explanation" text,
	"key_observations" text,
	"automation_opportunities" text,
	"business_case_estimate" text,
	"benchmark_comparison" text,
	"total_cycle_time_minutes" real,
	"total_handle_time_minutes" real,
	"total_wait_time_minutes" real,
	"value_add_ratio" real,
	"manual_step_ratio" real,
	"bottleneck_count" integer,
	"rework_count" integer,
	"data_quality_warning" text,
	"technical_detail" text,
	"is_draft" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analysis_results_engagement_id_unique" UNIQUE("engagement_id")
);
--> statement-breakpoint
CREATE TABLE "asis_snapshot" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"executive_summary" text,
	"executive_steps" jsonb,
	"process_characteristics" jsonb,
	"key_dysfunctions" jsonb,
	"operational_steps" jsonb,
	"swimlane_order" jsonb,
	"evidence_matrix" jsonb,
	"evidence_summary" text,
	"diagnostic_highlights" jsonb,
	"variant_summary" text,
	"total_steps" integer,
	"manual_steps" integer,
	"automated_steps" integer,
	"decision_points" integer,
	"handoff_count" integer,
	"bottleneck_count" integer,
	"rework_loop_count" integer,
	"estimated_cycle_time_minutes" real,
	"estimated_wait_time_minutes" real,
	"is_draft" boolean DEFAULT true NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asis_snapshot_engagement_id_unique" UNIQUE("engagement_id")
);
--> statement-breakpoint
CREATE TABLE "root_causes" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"why_chain" text,
	"linked_steps" text,
	"category" text,
	"severity" text,
	"confidence_level" text,
	"impacted_kpi" text,
	"opportunity_size" text,
	"symptom_description" text,
	"linked_evidence_ids" jsonb,
	"linked_step_names" text,
	"root_cause_category" text,
	"linked_canonical_step_keys" jsonb,
	"linked_tobe_change_ids" jsonb,
	"expected_kpi_effect" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "change_impacts" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"area" text NOT NULL,
	"description" text NOT NULL,
	"impact_level" text DEFAULT 'medium' NOT NULL,
	"affected_roles" text,
	"mitigation_actions" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_intelligence" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"industry_context" text,
	"benchmarks" text,
	"competitor_practices" text,
	"best_practices" text,
	"gaps" text,
	"is_draft" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_intelligence_engagement_id_unique" UNIQUE("engagement_id")
);
--> statement-breakpoint
CREATE TABLE "raci_matrix" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"process_step" text NOT NULL,
	"responsible" text,
	"accountable" text,
	"consulted" text,
	"informed" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recommendations" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"linked_root_cause_id" integer,
	"priority" text DEFAULT 'medium' NOT NULL,
	"effort" text DEFAULT 'medium' NOT NULL,
	"impact" text,
	"category" text,
	"expected_benefit" text,
	"affected_steps" text,
	"option_type" text,
	"addresses_root_cause" text,
	"change_type" text,
	"is_draft" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sop_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"process_name" text NOT NULL,
	"author" text,
	"department" text,
	"approved_date" text,
	"version" text DEFAULT '1.0' NOT NULL,
	"sop_goal" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"is_draft" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tech_recommendations" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"product_name" text NOT NULL,
	"problem_solved" text NOT NULL,
	"linked_root_cause_id" integer,
	"implementation_complexity" text DEFAULT 'medium' NOT NULL,
	"price_tier" text,
	"integration_considerations" text,
	"alternatives" text,
	"business_relevance" text,
	"key_features" text,
	"is_client_selected" boolean DEFAULT false NOT NULL,
	"is_draft" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tobe_iterations" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"version_number" integer DEFAULT 1 NOT NULL,
	"label" text,
	"notes" text,
	"prompt" text,
	"steps" jsonb NOT NULL,
	"stats_summary" jsonb,
	"option_type" text DEFAULT 'practical' NOT NULL,
	"option_rationale" text,
	"delta_steps_added" integer,
	"delta_steps_removed" integer,
	"delta_steps_automated" integer,
	"delta_handoffs_reduced" integer,
	"delta_estimated_cycle_time_reduction" text,
	"delta_steps_merged" integer,
	"delta_controls_added" integer,
	"delta_wait_states_removed" integer,
	"delta_rework_loops_removed" integer,
	"delta_model" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decisions" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"decision" text NOT NULL,
	"rationale" text,
	"alternatives_considered" text,
	"decision_maker" text,
	"related_phase" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan_readiness" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"readiness_summary" text,
	"readiness_score" integer,
	"dimensions" jsonb,
	"preconditions" jsonb,
	"quick_wins" jsonb,
	"stakeholder_impacts" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risks" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"category" text,
	"likelihood" integer DEFAULT 3 NOT NULL,
	"impact" integer DEFAULT 3 NOT NULL,
	"risk_score" integer DEFAULT 9 NOT NULL,
	"mitigation_action" text,
	"owner" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roadmap_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"description" text NOT NULL,
	"phase" text DEFAULT 'quick_wins' NOT NULL,
	"owner" text,
	"timeline" text,
	"impact_level" text DEFAULT 'medium' NOT NULL,
	"effort_level" text DEFAULT 'medium' NOT NULL,
	"dependencies" text,
	"status" text DEFAULT 'planned' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "success_metrics" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"metric_name" text NOT NULL,
	"current_value" text,
	"target_value" text NOT NULL,
	"unit" text,
	"deadline" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "governance_model" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"process_owner" text,
	"review_cadence" text,
	"kpis" text,
	"governance_structure" text,
	"escalation_routes" text,
	"day30_checkpoints" text,
	"day60_checkpoints" text,
	"day90_checkpoints" text,
	"is_draft" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "governance_model_engagement_id_unique" UNIQUE("engagement_id")
);
--> statement-breakpoint
CREATE TABLE "sop_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"process_step_id" integer,
	"step_name" text NOT NULL,
	"purpose" text,
	"scope" text,
	"roles_and_responsibilities" text,
	"trigger" text,
	"required_inputs" text,
	"procedure" text,
	"decision_rules" text,
	"quality_checks" text,
	"approval_rules" text,
	"exception_handling" text,
	"escalation_path" text,
	"is_draft" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "training_materials" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"role" text NOT NULL,
	"type" text DEFAULT 'quick_reference' NOT NULL,
	"title" text NOT NULL,
	"content" text,
	"is_draft" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "issues" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"linked_roadmap_item_id" integer,
	"status" text DEFAULT 'open' NOT NULL,
	"owner" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "measure_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"content" text NOT NULL,
	"is_draft" boolean DEFAULT true NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_impl_reviews" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"review_period" text NOT NULL,
	"review_date" text NOT NULL,
	"actual_metrics" text,
	"what_is_working" text,
	"what_is_not_working" text,
	"adjustments_required" text,
	"implementation_feedback" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roi_summary" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"actual_improvement_achieved" text,
	"cost_avoided" real,
	"time_saved" real,
	"implementation_cost" real,
	"engagement_cost" real,
	"roi_percentage" real,
	"roi_narrative" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roi_summary_engagement_id_unique" UNIQUE("engagement_id")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"platform_name" text DEFAULT 'Actimise Process Intelligence' NOT NULL,
	"ai_model_text" text DEFAULT 'gpt-5.2' NOT NULL,
	"ai_model_vision" text DEFAULT 'gpt-5.2' NOT NULL,
	"slack_webhook_url" text,
	"telegram_bot_token" text,
	"telegram_chat_id" text,
	"notify_on_new_issue" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "capture_procedures" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"process_step" text NOT NULL,
	"procedure" text NOT NULL,
	"role" text,
	"tools" text,
	"inputs" text,
	"outputs" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "capture_transcripts" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"capture_session_id" integer,
	"raw_transcript" text NOT NULL,
	"processed_steps_json" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "process_maps" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"layer" text NOT NULL,
	"mermaid_syntax" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "client_issues" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"raised_by_user_id" integer NOT NULL,
	"raised_by_name" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolution" text,
	"resolved_by_name" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evidence_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"source_id" integer,
	"item_type" text,
	"raw_reference" text,
	"transcript_excerpt" text,
	"raw_text" text,
	"actor_hint" text,
	"system_hint" text,
	"activity_hint" text,
	"confidence" text,
	"evidence_status" text,
	"metadata_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "normalised_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"source_id" integer,
	"linked_evidence_item_ids" jsonb,
	"case_id" text,
	"event_type" text,
	"activity_name" text NOT NULL,
	"actor" text,
	"team" text,
	"system" text,
	"timestamp_start" timestamp with time zone,
	"timestamp_end" timestamp with time zone,
	"duration_seconds" integer,
	"event_status" text,
	"is_rework" boolean DEFAULT false,
	"is_exception" boolean DEFAULT false,
	"is_wait_state" boolean DEFAULT false,
	"is_decision" boolean DEFAULT false,
	"confidence" text,
	"matching_status" text,
	"notes" text,
	"linked_source_ids" jsonb,
	"sequence_hint" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trace_step_instances" (
	"id" serial PRIMARY KEY NOT NULL,
	"trace_id" integer NOT NULL,
	"engagement_id" integer NOT NULL,
	"canonical_step_key" text,
	"canonical_step_family" text,
	"sequence_number" integer NOT NULL,
	"label" text NOT NULL,
	"actor_role" text,
	"actor_name" text,
	"system_name" text,
	"start_time" timestamp with time zone,
	"end_time" timestamp with time zone,
	"active_duration_seconds" integer,
	"wait_duration_seconds" integer,
	"is_decision" boolean DEFAULT false NOT NULL,
	"is_rework" boolean DEFAULT false NOT NULL,
	"is_exception" boolean DEFAULT false NOT NULL,
	"is_escalation" boolean DEFAULT false NOT NULL,
	"is_control" boolean DEFAULT false NOT NULL,
	"is_wait_state" boolean DEFAULT false NOT NULL,
	"source_evidence_ids" jsonb,
	"linked_normalised_event_id" integer,
	"source_type" text DEFAULT 'inferred' NOT NULL,
	"confidence" text DEFAULT 'medium' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "traces" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"case_id" text,
	"trace_type" text DEFAULT 'observed' NOT NULL,
	"path_type" text DEFAULT 'main_path' NOT NULL,
	"start_time" timestamp with time zone,
	"end_time" timestamp with time zone,
	"duration_seconds" integer,
	"status" text DEFAULT 'active' NOT NULL,
	"confidence" text DEFAULT 'medium' NOT NULL,
	"source_coverage" real,
	"is_primary_path_candidate" boolean DEFAULT false NOT NULL,
	"variant_id" integer,
	"source_evidence_ids" jsonb,
	"source_normalised_event_ids" jsonb,
	"step_count" integer,
	"rework_count" integer DEFAULT 0 NOT NULL,
	"exception_count" integer DEFAULT 0 NOT NULL,
	"wait_state_count" integer DEFAULT 0 NOT NULL,
	"decision_count" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "variants" (
	"id" serial PRIMARY KEY NOT NULL,
	"engagement_id" integer NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"path_type" text DEFAULT 'main_path' NOT NULL,
	"frequency" real,
	"case_count" integer,
	"avg_cycle_time_seconds" integer,
	"avg_wait_time_seconds" integer,
	"avg_rework_count" real,
	"avg_exception_count" real,
	"canonical_path_definition" jsonb,
	"trace_ids" jsonb,
	"confidence" text DEFAULT 'medium' NOT NULL,
	"diff_from_main_path" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eval_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" integer,
	"test_case_id" integer,
	"category" text,
	"test_case_name" text,
	"actual_output" jsonb,
	"score" integer,
	"passed" boolean,
	"failure_reason" text,
	"model_used" text,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eval_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"label" text,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"total_cases" integer,
	"passed" integer,
	"failed" integer,
	"overall_score" integer,
	"model_used" text,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "eval_test_cases" (
	"id" serial PRIMARY KEY NOT NULL,
	"category" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"input_text" text NOT NULL,
	"expected_output" jsonb NOT NULL,
	"active" boolean DEFAULT true,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shared_blueprints" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"blueprint_json" text NOT NULL,
	"platform_id" text,
	"platform_name" text,
	"workflow_name" text,
	"engagement_title" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disclaimer_signatures" ADD CONSTRAINT "disclaimer_signatures_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disclaimer_signatures" ADD CONSTRAINT "disclaimer_signatures_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_access" ADD CONSTRAINT "engagement_access_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_access" ADD CONSTRAINT "engagement_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_activity" ADD CONSTRAINT "engagement_activity_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_activity" ADD CONSTRAINT "engagement_activity_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_presence" ADD CONSTRAINT "engagement_presence_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_presence" ADD CONSTRAINT "engagement_presence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_lead_consultant_id_users_id_fk" FOREIGN KEY ("lead_consultant_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baseline_metrics" ADD CONSTRAINT "baseline_metrics_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_context" ADD CONSTRAINT "client_context_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_messages" ADD CONSTRAINT "discovery_messages_session_id_discovery_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."discovery_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_sessions" ADD CONSTRAINT "discovery_sessions_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_research" ADD CONSTRAINT "market_research_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD CONSTRAINT "stakeholders_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_data_sources" ADD CONSTRAINT "capture_data_sources_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_sessions" ADD CONSTRAINT "capture_sessions_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_conflicts" ADD CONSTRAINT "evidence_conflicts_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_sources" ADD CONSTRAINT "evidence_sources_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "process_context" ADD CONSTRAINT "process_context_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "process_steps" ADD CONSTRAINT "process_steps_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "process_steps" ADD CONSTRAINT "process_steps_capture_session_id_capture_sessions_id_fk" FOREIGN KEY ("capture_session_id") REFERENCES "public"."capture_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_results" ADD CONSTRAINT "analysis_results_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asis_snapshot" ADD CONSTRAINT "asis_snapshot_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "root_causes" ADD CONSTRAINT "root_causes_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_impacts" ADD CONSTRAINT "change_impacts_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_intelligence" ADD CONSTRAINT "market_intelligence_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raci_matrix" ADD CONSTRAINT "raci_matrix_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_linked_root_cause_id_root_causes_id_fk" FOREIGN KEY ("linked_root_cause_id") REFERENCES "public"."root_causes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop_documents" ADD CONSTRAINT "sop_documents_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tech_recommendations" ADD CONSTRAINT "tech_recommendations_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tech_recommendations" ADD CONSTRAINT "tech_recommendations_linked_root_cause_id_root_causes_id_fk" FOREIGN KEY ("linked_root_cause_id") REFERENCES "public"."root_causes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tobe_iterations" ADD CONSTRAINT "tobe_iterations_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_readiness" ADD CONSTRAINT "plan_readiness_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risks" ADD CONSTRAINT "risks_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roadmap_items" ADD CONSTRAINT "roadmap_items_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "success_metrics" ADD CONSTRAINT "success_metrics_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "governance_model" ADD CONSTRAINT "governance_model_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop_entries" ADD CONSTRAINT "sop_entries_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sop_entries" ADD CONSTRAINT "sop_entries_process_step_id_process_steps_id_fk" FOREIGN KEY ("process_step_id") REFERENCES "public"."process_steps"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_materials" ADD CONSTRAINT "training_materials_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_linked_roadmap_item_id_roadmap_items_id_fk" FOREIGN KEY ("linked_roadmap_item_id") REFERENCES "public"."roadmap_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "measure_reports" ADD CONSTRAINT "measure_reports_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_impl_reviews" ADD CONSTRAINT "post_impl_reviews_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roi_summary" ADD CONSTRAINT "roi_summary_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_procedures" ADD CONSTRAINT "capture_procedures_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_transcripts" ADD CONSTRAINT "capture_transcripts_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "process_maps" ADD CONSTRAINT "process_maps_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_issues" ADD CONSTRAINT "client_issues_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_issues" ADD CONSTRAINT "client_issues_raised_by_user_id_users_id_fk" FOREIGN KEY ("raised_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_items" ADD CONSTRAINT "evidence_items_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "normalised_events" ADD CONSTRAINT "normalised_events_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trace_step_instances" ADD CONSTRAINT "trace_step_instances_trace_id_traces_id_fk" FOREIGN KEY ("trace_id") REFERENCES "public"."traces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trace_step_instances" ADD CONSTRAINT "trace_step_instances_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traces" ADD CONSTRAINT "traces_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_results" ADD CONSTRAINT "eval_results_run_id_eval_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."eval_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_results" ADD CONSTRAINT "eval_results_test_case_id_eval_test_cases_id_fk" FOREIGN KEY ("test_case_id") REFERENCES "public"."eval_test_cases"("id") ON DELETE no action ON UPDATE no action;