import { pgTable, text, serial, timestamp, integer, boolean, real, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { engagementsTable } from "./engagements";

// ── Capture Extraction Metadata ────────────────────────────────────────────────
// Stores the full structured output from the spec's Phase A-E extraction:
// gateways, loops, end events, cross-lane linkages, alias resolutions, etc.
export const captureExtractionMetaTable = pgTable("capture_extraction_meta", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  batchId: text("batch_id").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  targetProcessName: text("target_process_name"),
  scopeSummary: jsonb("scope_summary"),        // { in_scope, out_of_scope, scope_confidence }
  swimlanes: jsonb("swimlanes"),               // swimlanes[]
  gateways: jsonb("gateways"),                 // gateways[]
  loops: jsonb("loops"),                       // loops[]
  endEvents: jsonb("end_events"),              // end_events[]
  crossLaneLinkages: jsonb("cross_lane_linkages"),
  aliasResolutions: jsonb("alias_resolutions"),
  columnSemantics: jsonb("column_semantics"),
  outOfScopeEvents: jsonb("out_of_scope_events"),
  unplacedEvents: jsonb("unplaced_events"),
  unusedInputs: jsonb("unused_inputs"),
  evidenceGaps: jsonb("evidence_gaps"),
  captureReadiness: jsonb("capture_readiness"), // { score_0_100, reasons }
  selfCheckNotes: text("self_check_notes"),
});

// ── Process Context Brief ──────────────────────────────────────────────────────
// Foundational context collected before deep analysis
export const processContextTable = pgTable("process_context", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id).unique(),
  // Core definition
  processName: text("process_name"),
  processDescription: text("process_description"),
  // Case model
  caseObject: text("case_object"), // e.g. "client", "invoice", "claim", "matter"
  caseIdType: text("case_id_type"), // field that acts as case identifier
  processTrigger: text("process_trigger"),
  endState: text("end_state"),
  successOutcome: text("success_outcome"),
  // People & systems
  teamsInvolved: text("teams_involved"), // comma-separated or free text
  systemsInUse: text("systems_use"), // comma-separated or free text
  // Process knowledge
  knownPainPoints: text("known_pain_points"),
  normalPathSummary: text("normal_path_summary"),
  exceptionPathSummary: text("exception_path_summary"),
  // Domain template
  domainTemplate: text("domain_template").default("custom"), // client_onboarding | complaint_handling | invoice_approval | support_ticket | recruitment | case_intake | custom
  // Process Definition Pack — extended fields
  businessArea: text("business_area"),          // e.g. "Finance", "Operations", "Customer Services", "Compliance"
  processCategory: text("process_category"),    // onboarding | fulfilment | compliance | support | approval | finance | reporting | hr | custom
  rolesInvolved: text("roles_involved"),        // All roles/job titles who participate in this process
  // Object model
  secondaryObjects: text("secondary_objects"),  // Other entities that flow through (e.g. "document, task")
  objectRelationships: text("object_relationships"), // How objects relate (e.g. "invoice → PO → supplier")
  // People
  accountableOwner: text("accountable_owner"),        // The single owner accountable for the process
  approversReviewers: text("approvers_reviewers"),    // Who reviews / approves decisions in this process
  // Tools (beyond digital systems)
  manualToolsUsed: text("manual_tools_used"),         // e.g. "email, spreadsheets, paper forms, phone"
  supportingDocuments: text("supporting_documents"),  // SOPs, reference docs, checklists already in existence
  // KPIs
  currentKPIs: text("current_kpis"),                  // Current performance measures (free text)
  targetKPIs: text("target_kpis"),                    // Target / desired performance outcomes
  // Evidence gap fields (capture planning)
  missingRolesToInterview: text("missing_roles_to_interview"),     // Roles not yet captured
  missingSystemsToCapture: text("missing_systems_to_capture"),     // Systems not yet observed
  missingDocumentsToCollect: text("missing_documents_to_collect"), // Docs/data not yet obtained
  // Computed scope status: not_scoped | partially_scoped | properly_scoped
  scopeStatus: text("scope_status").notNull().default("not_scoped"),
  // Scope definition (Process Definition Pack)
  scopeBoundaries: text("scope_boundaries"),    // What is in/out of scope, free-form
  inScope: text("in_scope"),                    // Sub-processes/activities included
  outOfScope: text("out_of_scope"),             // Explicitly excluded items
  evidenceGaps: text("evidence_gaps"),          // What evidence is still needed
  complianceRequirements: text("compliance_requirements"), // Regulatory/control requirements
  // Capture session control
  captureStatus: text("capture_status").notNull().default("active"), // active | paused
  // Readiness signals
  hasExceptionPath: boolean("has_exception_path").notNull().default(false),
  hasTimingEvidence: boolean("has_timing_evidence").notNull().default(false),
  hasOwnershipConfirmed: boolean("has_ownership_confirmed").notNull().default(false),
  // Capture strength / completeness
  captureStrengthScore: real("capture_strength_score"),          // 0–100
  captureStrengthLabel: text("capture_strength_label"),          // Insufficient | Draft | Ready | High Confidence
  captureStrengthDetail: jsonb("capture_strength_detail"),       // per-criterion breakdown
  // Programme approach selection
  selectedApproach: text("selected_approach"),                    // lean | practical | optimal
  clientApproachPreference: text("client_approach_preference"),   // client-submitted preference lean | practical | optimal
  designGeneratedWithApproach: text("design_generated_with_approach"),     // approach used when design content was last generated
  planGeneratedWithApproach: text("plan_generated_with_approach"),         // approach used when plan content was last generated
  enableGeneratedWithApproach: text("enable_generated_with_approach"),     // approach used when enable content was last generated
  implementGeneratedWithApproach: text("implement_generated_with_approach"), // approach used when implement content was last generated
  measureGeneratedWithApproach: text("measure_generated_with_approach"),   // approach used when measure content was last generated
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type ProcessContext = typeof processContextTable.$inferSelect;
export const insertProcessContextSchema = createInsertSchema(processContextTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertProcessContext = z.infer<typeof insertProcessContextSchema>;

export const captureDataSourcesTable = pgTable("capture_data_sources", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  sessionId: integer("session_id"), // optional link to a capture session
  fileName: text("file_name").notNull(),
  fileType: text("file_type").notNull().default("csv"), // csv | json | xlsx | txt | other
  sourceType: text("source_type"), // event_log | metrics | survey | reference | document | other
  rowCount: integer("row_count"),
  dateRange: text("date_range"),
  description: text("description"), // AI-generated description of what this data shows
  aiSummary: text("ai_summary"),
  keyInsights: text("key_insights"),
  warnings: text("warnings"),
  columnsDetected: jsonb("columns_detected"),
  stats: jsonb("stats"),
  status: text("status").notNull().default("ready"), // processing | ready | error
  stepsExtracted: integer("steps_extracted").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // Upgrade B — persistent encrypted source memory
  reusableForRefinement: boolean("reusable_for_refinement").notNull().default(true),
  contentEncrypted: text("content_encrypted"),       // AES-256-GCM encrypted raw CSV/text
  contentSha256: text("content_sha256"),             // SHA-256 of plaintext for dedup
  tokenCount: integer("token_count"),                // estimated prompt tokens for budget cap
  lastUsedInExtraction: timestamp("last_used_in_extraction", { withTimezone: true }),
  // Role in the AS-IS extraction: "primary" (included in main map), "excluded" (skipped),
  // or a custom process name string to group into a separate map (e.g. "Onboarding Process")
  processRole: text("process_role").notNull().default("primary"),
});

// ── Capture Import Sessions ────────────────────────────────────────────────────
// Tracks a batch upload session: multiple sources collected → single extraction + validation
export const captureImportSessionsTable = pgTable("capture_import_sessions", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  createdBy: integer("created_by"),                  // userId of consultant who opened the session
  status: text("status").notNull().default("collecting"), // collecting | extracting | completed | failed
  sourceIds: jsonb("source_ids").notNull().default([]), // integer[] of captureDataSourcesTable.id
  extractionMode: text("extraction_mode"),           // initial | refinement
  extractionResult: jsonb("extraction_result"),      // full AI extraction output (for audit)
  validationOutcome: jsonb("validation_outcome"),    // ValidationOutcome from capture-validator
  tokensUsed: integer("tokens_used"),                // total prompt tokens consumed
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const captureSessionsTable = pgTable("capture_sessions", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  name: text("name").notNull(),
  type: text("type").notNull().default("manual"), // "audio" | "screen" | "manual" | "multi"
  status: text("status").notNull().default("pending"), // "pending" | "in_progress" | "completed"
  processAreaFocus: text("process_area_focus"), // what part of process this session covers
  recordedByUserId: integer("recorded_by_user_id"), // which user recorded this session
  recordedByName: text("recorded_by_name"), // display name for the recorder
  notes: text("notes"),
  sortOrder: integer("sort_order").notNull().default(0),
  // Part 2: pre-session agendas and post-session outcomes
  agendaItems: text("agenda_items"),       // JSON array of agenda items (Part 2A)
  outcomeSummary: text("outcome_summary"), // consultant's summary of what was covered (Part 2A)
  outcomeSavedAt: timestamp("outcome_saved_at", { withTimezone: true }), // (Part 2A)
  missingAfterSession: text("missing_after_session"), // what still needs to be established (Part 2A)
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

// ── Process Areas ──────────────────────────────────────────────────────────────
// Named groups of steps representing distinct paths, sub-processes, or parallel
// tracks within a single engagement's AS-IS map.
export const processAreasTable = pgTable("process_areas", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  name: text("name").notNull(),
  description: text("description"),
  areaType: text("area_type").notNull().default("main"),
  // main = normal sequential path
  // branch = conditional path from a gateway
  // parallel = runs concurrently (dotted connection)
  // exception = error/exception handling path
  // subprocess = nested detail (expand to see steps)
  branchLabel: text("branch_label"),
  // The condition label on the arrow entering this area
  sortOrder: integer("sort_order").notNull().default(0),
  colour: text("colour"),
  isParallel: boolean("is_parallel").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ProcessArea = typeof processAreasTable.$inferSelect;

// ── Process Area Connections ───────────────────────────────────────────────────
export const processAreaConnectionsTable = pgTable("process_area_connections", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull(),
  fromAreaId: integer("from_area_id").notNull(),
  toAreaId: integer("to_area_id").notNull(),
  connectionType: text("connection_type").notNull().default("sequence"),
  // sequence | branch | parallel | exception
  label: text("label"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export type AreaConnection = typeof processAreaConnectionsTable.$inferSelect;

// ── Process Edges ─────────────────────────────────────────────────────────────
// First-class arrows between process steps.
// process_steps = nodes, process_edges = flow/branches/loops.
export const processEdgesTable = pgTable("process_edges", {
  id: serial("id").primaryKey(),

  engagementId: integer("engagement_id")
    .notNull()
    .references(() => engagementsTable.id),

  layer: text("layer").notNull().default("asis"), // asis | tobe

  fromStepId: integer("from_step_id"),
  toStepId: integer("to_step_id"),

  label: text("label"),
  condition: text("condition"),

  pathType: text("path_type").notNull().default("main"),
  // main | exception | rework | dropoff | escalation | parallel | loop | handoff

  edgeType: text("edge_type").notNull().default("sequence"),
  // sequence | decision_path | loop_back | escalation | parallel | termination | handoff

  confidence: real("confidence"),

  evidenceStatus: text("evidence_status").notNull().default("inferred"),
  // observed | transcript_supported | inferred | confirmed | contradicted

  linkedSourceIds: jsonb("linked_source_ids"),

  sourceGatewayId: text("source_gateway_id"),
  sourceLoopId: text("source_loop_id"),

  notes: text("notes"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type ProcessEdge = typeof processEdgesTable.$inferSelect;

export const processStepsTable = pgTable("process_steps", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  captureSessionId: integer("capture_session_id").references(() => captureSessionsTable.id),
  processAreaId: integer("process_area_id"),
  // FK to processAreasTable.id — which area this step belongs to
  // null = unassigned (shown as "Imported / Unassigned")
  layer: text("layer").notNull().default("asis"),
  stepName: text("step_name").notNull(),
  description: text("description"),
  stage: text("stage"),
  ownerRole: text("owner_role"),
  assignedUserId: integer("assigned_user_id"), // team member responsible for this step
  assignedUserName: text("assigned_user_name"), // display name for easy reference
  systemTool: text("system_tool"),
  stepClass: text("step_class").notNull().default("manual"), // manual | automated | decision | review
  stepType: text("step_type").notNull().default("task"), // task | decision | start | end | subprocess
  handleTimeMinutes: real("handle_time_minutes"),
  waitTimeMinutes: real("wait_time_minutes"),
  isBottleneck: boolean("is_bottleneck").notNull().default(false),
  isRework: boolean("is_rework").notNull().default(false),
  isValueAdd: boolean("is_value_add").notNull().default(true),
  isAutomationCandidate: boolean("is_automation_candidate").notNull().default(false),
  painPoints: text("pain_points"),
  inputs: text("inputs"),
  outputs: text("outputs"),
  sortOrder: integer("sort_order").notNull().default(0),
  bpmnElementType: text("bpmn_element_type"), // BPMN 2.0 type
  swimlane: text("swimlane"),
  linkedStepId: integer("linked_step_id"), // cross-area link: this step triggers/connects to another step
  branchLabels: jsonb("branch_labels"), // { primary: string, alternate: string } — only set for decision steps
  ownershipBottleneck: boolean("ownership_bottleneck").notNull().default(false), // one actor handles disproportionate share
  evidenceGapFlag: boolean("evidence_gap_flag").notNull().default(false), // thin evidence, contradictory signals
  reworkRate: real("rework_rate"), // fraction of cases that loop back through this step (0–1)
  ownerConcentration: jsonb("owner_concentration"), // { top_actor: string, top_actor_share: number }
  confidenceScore: real("confidence_score"), // AI confidence in this step (0-1)
  aiGenerated: boolean("ai_generated").notNull().default(false),
  dataSourceId: integer("data_source_id"), // which data source this step was extracted from (nullable)
  evidenceSource: text("evidence_source"), // walkthrough | screen_recording | manual_entry | imported | interview
  frequency: text("frequency"), // always | often | sometimes | rarely | exceptional
  exceptions: text("exceptions"), // exception conditions for this step
  stepStatus: text("step_status").notNull().default("confirmed"), // confirmed | inferred | needs_review | missing | contradicted
  pathType: text("path_type").notNull().default("normal"), // normal | exception | rework | decision | wait | handoff
  // Evidence taxonomy fields
  evidenceStatus: text("evidence_status").notNull().default("inferred"), // observed | transcript_supported | inferred | confirmed | contradicted | missing
  actionType: text("action_type"), // create | review | search | check | update | approve | reject | send | upload | download | handoff | chase | wait | duplicate_entry | copy_paste | decide | exception_handle
  teamName: text("team_name"),
  linkedSourceIds: jsonb("linked_source_ids"), // integer[] of evidenceSourcesTable IDs
  reviewNotes: text("review_notes"), // reviewer comments / amendments

  // ── Pipeline classification fields (added by universal extraction pipeline) ──
  // objectType: what kind of extracted object this is
  // process_step | issue_signal | change_observation | stakeholder_note | process_label | evidence_fragment | unknown
  objectType: text("object_type").notNull().default("process_step"),
  // abstractionLevel: how concrete/abstract the extracted item is
  // action-level | issue-level | initiative-level | strategy-level | process-label-level | noisy-fragment-level
  abstractionLevel: text("abstraction_level").notNull().default("action-level"),
  objectTypeConfidence: real("object_type_confidence"),   // 0-1 confidence in the objectType classification
  classificationReason: text("classification_reason"),   // human-readable reason for the classification
  // Canonical step mapping: normalized step identity regardless of raw wording
  canonicalStepKey: text("canonical_step_key"),          // e.g. "review_assess", "approve_authorise"
  canonicalStepFamily: text("canonical_step_family"),    // e.g. "intake", "review", "approval"
  canonicalMappingConfidence: real("canonical_mapping_confidence"),
  // Path classification confidence (supplements pathType)
  pathClassificationConfidence: real("path_classification_confidence"),
  // Multi-dimensional scores (deterministic, not AI-assigned)
  evidenceConfidenceScore: real("evidence_confidence_score"), // how much we trust this item
  impactScore: real("impact_score"),                          // process impact (bottleneck, rework, freq)
  dataQualityScore: real("data_quality_score"),              // quality of underlying evidence
  // Duplicate artefact detection
  duplicateArtefactFlag: boolean("duplicate_artefact_flag").notNull().default(false),
  duplicateClusterKey: text("duplicate_cluster_key"),    // items with same key are near-duplicates
  // Anomaly flags: array of anomaly codes e.g. ["LABEL_AS_STEP","EXCEPTION_MAY_BE_NORMAL_PATH"]
  anomalyFlags: jsonb("anomaly_flags"),
  // Raw frequency from event log / source data
  frequencyCount: integer("frequency_count"),
  // Import batch tracking for cross-batch dedup
  importBatchId: text("import_batch_id"),
  // AI step ID from the extraction output (e.g. "s_1") — used to correlate gateways/loops/end_events
  sourceStepId: text("source_step_id"),
  // Raw label before pipeline normalisation
  rawLabel: text("raw_label"),
  // Part 3: Classification dispute (consultant can override AI flags)
  classificationDisputed: boolean("classification_disputed").notNull().default(false),
  classificationDisputeNote: text("classification_dispute_note"),
  // Client-facing annotation: free-text note the client adds to give context or correct information
  clientNotes: text("client_notes"),

  // ── Gateway / branching metadata (Change 1) ──────────────────────────────
  // gatewayType: XOR (exclusive) | OR (inclusive) | AND (parallel) — only set when stepType="decision"
  gatewayType: text("gateway_type"),
  // pathLabel: label on the incoming path FROM a gateway (e.g. "Approved", "Yes", "Track A")
  pathLabel: text("path_label"),
  // parentGatewayStepId: FK back to the decision step that branched into this step
  parentGatewayStepId: integer("parent_gateway_step_id"),
  // isParallelTrack: true when this step runs concurrently with sibling steps under an AND gateway
  isParallelTrack: boolean("is_parallel_track").notNull().default(false),
  // terminatesPath: true for the last step on a branch before it re-joins or ends the process
  terminatesPath: boolean("terminates_path").notNull().default(false),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type CaptureSession = typeof captureSessionsTable.$inferSelect;
export type ProcessStep = typeof processStepsTable.$inferSelect;

export const insertCaptureSessionSchema = createInsertSchema(captureSessionsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertProcessStepSchema = createInsertSchema(processStepsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertCaptureSession = z.infer<typeof insertCaptureSessionSchema>;
export type InsertProcessStep = z.infer<typeof insertProcessStepSchema>;

// ── Evidence Sources ──────────────────────────────────────────────────────────
// Unified classification layer across all evidence types
export const evidenceSourcesTable = pgTable("evidence_sources", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  // Type vocabulary: screen_recording | transcript | manual_note | manual_structured | manual_interview | manual_exception | event_log_csv | case_list_csv | status_history_csv | ticket_export | approval_log | crm_export | document | screenshot | text_note | unknown
  sourceType: text("source_type").notNull().default("unknown"),
  sourceName: text("source_name").notNull(),
  fileName: text("file_name"),
  classificationConfidence: text("classification_confidence").notNull().default("medium"), // high | medium | low
  detectedSystem: text("detected_system"),
  detectedObjectType: text("detected_object_type"), // case | ticket | order | task | invoice | unknown
  sourceStatus: text("source_status").notNull().default("needs_review"), // needs_review | classified | processing | ready | error
  reviewRequired: boolean("review_required").notNull().default(true),
  notes: text("notes"),
  // Column mappings for structured CSV/XLSX files
  mappedCaseIdColumns: text("mapped_case_id_columns"),
  mappedTimestampColumns: text("mapped_timestamp_columns"),
  mappedActivityColumns: text("mapped_activity_columns"),
  mappedActorColumns: text("mapped_actor_columns"),
  mappedStatusColumns: text("mapped_status_columns"),
  mappingConfidence: text("mapping_confidence"),
  userConfirmedMapping: boolean("user_confirmed_mapping").notNull().default(false),
  // Pasted content (for text_note type)
  rawContent: text("raw_content"),
  // Links to existing records
  linkedSessionId: integer("linked_session_id"),
  linkedDataSourceId: integer("linked_data_source_id"),
  // Privacy / capture trust
  sensitiveEvidence: boolean("sensitive_evidence").notNull().default(false),
  observedVsInferred: text("observed_vs_inferred").notNull().default("observed"), // observed | inferred | reconstructed
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Evidence Conflicts ────────────────────────────────────────────────────────
// Tracks contradictions detected between sources
export const evidenceConflictsTable = pgTable("evidence_conflicts", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  relatedStepId: integer("related_step_id"),
  // conflict_type: step_order | owner | timing | system | case_matching | missing_evidence | hidden_step | unresolved_exception
  conflictType: text("conflict_type").notNull(),
  description: text("description").notNull(),
  sourcesInvolved: jsonb("sources_involved"), // string[] of source names
  severity: text("severity").notNull().default("medium"), // critical | high | medium | low
  status: text("status").notNull().default("open"), // open | resolved | dismissed
  resolutionNotes: text("resolution_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type EvidenceSource = typeof evidenceSourcesTable.$inferSelect;
export type EvidenceConflict = typeof evidenceConflictsTable.$inferSelect;

// ── Canonical Steps ───────────────────────────────────────────────────────────
// Universal canonical step definitions used by the classification pipeline.
// These are the normalised "slots" that raw extracted items map into.
// This table acts as a reference dictionary — it is seeded by the pipeline and
// may be extended per-engagement later.
export const canonicalStepsTable = pgTable("canonical_steps", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),           // e.g. "review_assess"
  name: text("name").notNull(),                  // e.g. "Review / Assess"
  family: text("family").notNull(),              // e.g. "review"
  description: text("description"),
  synonyms: jsonb("synonyms"),                   // string[] of common raw-label aliases
  universalExamples: jsonb("universal_examples"),// string[] cross-domain examples
  controlCritical: boolean("control_critical").notNull().default(false),
  // Typical prerequisites: array of canonical_step keys that should precede this step
  typicalPrerequisites: jsonb("typical_prerequisites"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type CanonicalStep = typeof canonicalStepsTable.$inferSelect;

// ── Capture Gaps — lifecycle-tracked evidence gaps ────────────────────────────
// Part 4: Gaps are no longer a blob on clientContext — they have lifecycle state
export const captureGapsTable = pgTable("capture_gaps", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  area: text("area").notNull(),                     // e.g. "processVolume", "Exception paths"
  severity: text("severity"),                        // critical | high | medium | low
  gapDescription: text("gap_description"),           // encrypted — what is missing and why it matters
  questionsToAsk: text("questions_to_ask"),           // encrypted — JSON array of suggested questions
  status: text("status").notNull().default("open"),  // open | addressed | accepted_risk | not_applicable
  addressedAt: timestamp("addressed_at", { withTimezone: true }),
  addressedNote: text("addressed_note"),             // how this gap was resolved
  discoveredAt: timestamp("discovered_at", { withTimezone: true }).notNull().defaultNow(),
  discoveredFrom: text("discovered_from").notNull().default("discovery_gap_analysis"),
  // discovery_gap_analysis | capture_gap_analysis | consultant_manual
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type CaptureGap = typeof captureGapsTable.$inferSelect;
export const insertCaptureGapSchema = createInsertSchema(captureGapsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertCaptureGap = z.infer<typeof insertCaptureGapSchema>;

// ── Process Gateways (normalised, linked to engagement + process map) ─────────
// NOTE: schema defined — migration NOT yet applied. Run pnpm --filter @workspace/db run generate + push to activate.
export const processGatewaysTable = pgTable("process_gateways", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  processMapId: integer("process_map_id"),           // optional link to processMapsTable
  extractionBatchId: text("extraction_batch_id"),    // which import batch produced this
  gatewayId: text("gateway_id"),                     // AI-assigned id (e.g. "gw_1")
  gatewayType: text("gateway_type").notNull().default("XOR"), // XOR | OR | AND
  description: text("description"),
  afterStepId: integer("after_step_id"),             // DB FK to processStepsTable
  paths: jsonb("paths"),                             // [{ label, to_step_id (AI), to_db_step_id (resolved) }]
  evidenceStatus: text("evidence_status"),
  confidence: real("confidence"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Process Loops ─────────────────────────────────────────────────────────────
export const processLoopsTable = pgTable("process_loops", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  processMapId: integer("process_map_id"),
  extractionBatchId: text("extraction_batch_id"),
  loopId: text("loop_id"),                           // AI-assigned id (e.g. "loop_1")
  fromStepId: integer("from_step_id"),               // DB FK: step where loop starts
  backToStepId: integer("back_to_step_id"),          // DB FK: step where loop returns
  triggerCondition: text("trigger_condition"),
  observedFrequency: text("observed_frequency"),     // always | often | sometimes | rarely
  evidenceStatus: text("evidence_status"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Process End Events ────────────────────────────────────────────────────────
export const processEndEventsTable = pgTable("process_end_events", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  processMapId: integer("process_map_id"),
  extractionBatchId: text("extraction_batch_id"),
  endEventId: text("end_event_id"),                  // AI-assigned id (e.g. "ee_1")
  name: text("name").notNull(),
  description: text("description"),
  desirable: boolean("desirable").notNull().default(true),
  afterStepId: integer("after_step_id"),             // DB FK: step that leads here
  evidenceStatus: text("evidence_status"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Cross-Lane Linkages ───────────────────────────────────────────────────────
export const processCrossLaneLinkagesTable = pgTable("process_cross_lane_linkages", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  processMapId: integer("process_map_id"),
  extractionBatchId: text("extraction_batch_id"),
  fromStepId: integer("from_step_id"),
  toStepId: integer("to_step_id"),
  linkageQuality: real("linkage_quality"),           // 0.0–1.0
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Alias Resolutions ─────────────────────────────────────────────────────────
export const aliasResolutionsTable = pgTable("alias_resolutions", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  extractionBatchId: text("extraction_batch_id"),
  canonical: text("canonical").notNull(),
  surfaceForms: jsonb("surface_forms"),              // string[]
  mergeRule: text("merge_rule"),
  confidence: real("confidence"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Out-of-Scope Events ───────────────────────────────────────────────────────
export const outOfScopeEventsTable = pgTable("out_of_scope_events", {
  id: serial("id").primaryKey(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  extractionBatchId: text("extraction_batch_id"),
  sourceIds: jsonb("source_ids"),                    // string[] of row IDs or descriptions
  apparentProcess: text("apparent_process"),
  exclusionRule: text("exclusion_rule"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Import Preview Persistence ─────────────────────────────────────────────────
// Stores import previews in the DB so they survive server restarts.
// The in-memory Map is still used as a cache; DB is the fallback.
export const captureImportPreviewsTable = pgTable("capture_import_previews", {
  id: serial("id").primaryKey(),
  previewId: text("preview_id").notNull().unique(),
  engagementId: integer("engagement_id").notNull().references(() => engagementsTable.id),
  payload: jsonb("payload").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
