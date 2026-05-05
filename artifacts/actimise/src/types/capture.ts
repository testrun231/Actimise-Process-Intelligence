// ── Capture phase shared types and constants ──────────────────────────────────
// Pure TypeScript — no JSX in this file.

export interface EvidenceSource {
  id: number; engagementId: number; sourceType: string; sourceName: string;
  fileName?: string | null; classificationConfidence: string; detectedSystem?: string | null;
  detectedObjectType?: string | null; sourceStatus: string; reviewRequired: boolean;
  notes?: string | null; rawContent?: string | null;
  mappedCaseIdColumns?: string | null; mappedTimestampColumns?: string | null;
  mappedActivityColumns?: string | null; mappedActorColumns?: string | null;
  mappedStatusColumns?: string | null; mappingConfidence?: string | null;
  userConfirmedMapping: boolean; linkedSessionId?: number | null; linkedDataSourceId?: number | null;
  sortOrder: number; createdAt: string;
  sensitiveEvidence?: boolean | null;
  observedVsInferred?: string | null;
}

export interface EvidenceConflict {
  id: number; engagementId: number; relatedStepId?: number | null; conflictType: string;
  description: string; sourcesInvolved?: string[] | null; severity: string; status: string;
  resolutionNotes?: string | null; createdAt: string;
}

export interface NormalisedEvent {
  id: number; engagementId: number; captureSessionId?: number | null; eventName: string;
  stepType?: string | null; actionType?: string | null; pathType?: string | null;
  actorRole?: string | null; systemTool?: string | null; confidence?: number | null;
  isRework: boolean; isException: boolean; isWaitState: boolean; isDecision: boolean;
  sequenceHint?: number | null; durationMinutes?: number | null; inputs?: string | null;
  outputs?: string | null; notes?: string | null; sourceStepId?: number | null; createdAt: string;
}

export interface Session {
  id: number; name: string; type: string; status: string; sortOrder: number;
  processAreaFocus?: string | null; recordedByName?: string | null; notes?: string | null;
  stepCount?: number;
  agendaItems?: string | null;
  outcomeSummary?: string | null;
  outcomeSavedAt?: string | null;
  missingAfterSession?: string | null;
}

export interface Step {
  id: number; stepName: string; description?: string | null; ownerRole?: string | null;
  assignedUserId?: number | null; assignedUserName?: string | null; systemTool?: string | null;
  stepClass: string; stepType: string; bpmnElementType?: string | null; swimlane?: string | null;
  isBottleneck: boolean; isRework: boolean; isValueAdd: boolean; isAutomationCandidate: boolean;
  painPoints?: string | null; inputs?: string | null; outputs?: string | null;
  handleTimeMinutes?: number | null; sortOrder: number; captureSessionId?: number | null;
  dataSourceId?: number | null; aiGenerated?: boolean; confidenceScore?: number | null;
  evidenceSource?: string | null; frequency?: string | null; exceptions?: string | null;
  stepStatus?: string | null; pathType?: string | null;
  evidenceStatus?: string | null; actionType?: string | null; teamName?: string | null;
  linkedSourceIds?: number[] | null; reviewNotes?: string | null;
  objectType?: string | null;
  abstractionLevel?: string | null;
  objectTypeConfidence?: number | null;
  classificationReason?: string | null;
  canonicalStepKey?: string | null;
  canonicalStepFamily?: string | null;
  duplicateArtefactFlag?: boolean | null;
  duplicateClusterKey?: string | null;
  anomalyFlags?: string[] | null;
  frequencyCount?: number | null;
  importBatchId?: string | null;
  evidenceConfidenceScore?: number | null;
  impactScore?: number | null;
  dataQualityScore?: number | null;
  rawLabel?: string | null;
  /** Allows filtering by layer (asis / tobe) on the unified steps endpoint */
  layer?: string;
  classificationDisputed?: boolean | null;
  classificationDisputeNote?: string | null;
  linkedStepId?: number | null;
  branchLabels?: { primary: string; alternate: string } | null;
  ownershipBottleneck?: boolean;
  evidenceGapFlag?: boolean;
  reworkRate?: number | null;
  ownerConcentration?: { top_actor: string; top_actor_share: number } | null;
  gatewayType?: string | null;
  pathLabel?: string | null;
  parentGatewayStepId?: number | null;
  isParallelTrack?: boolean;
  terminatesPath?: boolean;
  processAreaId?: number | null;
  clientNotes?: string | null;
}

export interface ProcessArea {
  id: number;
  name: string;
  description?: string | null;
  areaType: string;
  branchLabel?: string | null;
  sortOrder: number;
  colour?: string | null;
  isParallel: boolean;
}

export interface AreaConnection {
  id: number;
  engagementId: number;
  fromAreaId: number;
  toAreaId: number;
  connectionType: string;
  label?: string | null;
  sortOrder: number;
}

export interface ProcessEdge {
  id: number;
  engagementId: number;
  layer: "asis" | "tobe" | string;

  fromStepId?: number | null;
  toStepId?: number | null;

  label?: string | null;
  condition?: string | null;

  pathType: string;
  edgeType: string;

  confidence?: number | null;
  evidenceStatus?: string | null;
  linkedSourceIds?: number[] | null;

  sourceGatewayId?: string | null;
  sourceLoopId?: string | null;

  notes?: string | null;

  createdAt?: string;
  updatedAt?: string;
}

export interface CaptureGap {
  id: number;
  engagementId: number;
  area: string;
  severity?: string | null;
  gapDescription?: string | null;
  questionsToAsk?: string | null;
  status: string;
  addressedAt?: string | null;
  addressedNote?: string | null;
  discoveredAt: string;
  discoveredFrom: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CaptureSessionWithAgenda {
  id: number;
  name: string;
  type: string;
  status: string;
  sortOrder: number;
  processAreaFocus?: string | null;
  recordedByName?: string | null;
  notes?: string | null;
  stepCount?: number;
  agendaItems?: string | null;
  outcomeSummary?: string | null;
  outcomeSavedAt?: string | null;
  missingAfterSession?: string | null;
}

export interface ProcessContext {
  id?: number; engagementId: number;
  processName?: string | null; processDescription?: string | null;
  caseObject?: string | null; caseIdType?: string | null;
  processTrigger?: string | null; endState?: string | null; successOutcome?: string | null;
  businessDescription?: string | null; sector?: string | null; companySize?: string | null;
  geography?: string | null; targetProcess?: string | null; problemStatement?: string | null;
  systemsInUse?: string | null; previousAttempts?: string | null; constraints?: string | null;
  successCriteria?: string | null; painPoints?: string | null;
  scopeBoundaries?: string | null; inScope?: string | null; outOfScope?: string | null;
  evidenceGaps?: string | null; complianceRequirements?: string | null; scopeStatus?: string | null;
  captureStrengthScore?: number | null;
  captureStrengthLabel?: string | null;
  captureStrengthDetail?: string | null;
  selectedApproach?: string | null;
  captureStatus?: string | null;
  accountableOwner?: string | null;
  domainTemplate?: string | null;
  businessArea?: string | null;
  processCategory?: string | null;
  secondaryObjects?: string | null;
  objectRelationships?: string | null;
  teamsInvolved?: string | null;
  rolesInvolved?: string | null;
  knownPainPoints?: string | null;
  normalPathSummary?: string | null;
  exceptionPathSummary?: string | null;
  approversReviewers?: string | null;
  manualToolsUsed?: string | null;
  supportingDocuments?: string | null;
  currentKPIs?: string | null;
  targetKPIs?: string | null;
  missingRolesToInterview?: string | null;
  missingSystemsToCapture?: string | null;
  missingDocumentsToCollect?: string | null;
  hasExceptionPath?: boolean | null;
  hasOwnershipConfirmed?: boolean | null;
  hasTimingEvidence?: boolean | null;
}

export interface DataSource {
  id: number; engagementId: number; sessionId?: number | null;
  fileName: string; fileType: string; sourceType?: string | null;
  rowCount?: number | null; dateRange?: string | null;
  description?: string | null; aiSummary?: string | null;
  keyInsights?: string | null; warnings?: string | null;
  columnsDetected?: Record<string, string | null> | null;
  stats?: Record<string, unknown> | null;
  status: string; stepsExtracted: number; sortOrder: number;
  createdAt: string;
  /** "primary" = included in main AS-IS map, "excluded" = skipped, any other string = grouped into that named secondary map */
  processRole?: string | null;
}

// ── Shared UI constants (no JSX — plain string maps) ─────────────────────────

export const BPMN_LABELS: Record<string, string> = {
  userTask: "User Task", serviceTask: "Service Task", businessRuleTask: "Business Rule",
  gatewayExclusive: "XOR Gateway", gatewayParallel: "AND Gateway",
  startEvent: "Start Event", endEvent: "End Event", task: "Task",
};

export const STEP_CLASS_COLORS: Record<string, string> = {
  manual: "bg-slate-100 dark:bg-muted/50 text-slate-700 dark:text-slate-300",
  automated: "bg-blue-100 text-blue-700 dark:text-blue-400",
  "semi-automated": "bg-violet-100 text-violet-700",
  review: "bg-amber-100 text-amber-700 dark:text-amber-400",
  decision: "bg-orange-100 text-orange-700 dark:text-orange-400",
};
