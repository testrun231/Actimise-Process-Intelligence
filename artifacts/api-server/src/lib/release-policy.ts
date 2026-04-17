import type { ArtefactRelease } from "@workspace/db";

// Artefact types that require consultant review before client visibility
const REVIEW_REQUIRED_TYPES = new Set([
  "root_cause",
  "analysis",
  "recommendation",
  "tech_recommendation",
  "tobe",
  "sop_document",
  "sop",
  "roadmap",
  "training_material",
  "raci",
  "change_impact",
  "governance",
  "market_intelligence",
  "report",
]);

// Artefact types that are low-risk and may auto-release in live mode
const AUTO_RELEASE_ELIGIBLE_TYPES = new Set([
  "implementation_log",
  "roi_summary",
  "measure_report",
  "phase_activity",
]);

export function getDefaultArtefactPolicy(artefactType: string): {
  requiresReview: boolean;
  autoReleaseEligible: boolean;
} {
  return {
    requiresReview: REVIEW_REQUIRED_TYPES.has(artefactType),
    autoReleaseEligible: AUTO_RELEASE_ELIGIBLE_TYPES.has(artefactType),
  };
}

/**
 * Determines whether an artefact should be visible to a portal client.
 * Uses explicit release record if present, falls back to legacy isDraft flag.
 */
export function isClientVisible(
  legacyIsDraft: boolean | null | undefined,
  release: ArtefactRelease | null | undefined,
): boolean {
  if (release) {
    return release.visibility === "client" || release.status === "released";
  }
  // Legacy fallback: isDraft=false means published
  return legacyIsDraft === false;
}

/**
 * Returns true if an artefact should be auto-released in live mode.
 */
export function shouldAutoRelease(
  artefactType: string,
  release: ArtefactRelease | null | undefined,
  deliveryMode: string,
  autoReleaseEnabled: boolean,
): boolean {
  if (deliveryMode !== "live" || !autoReleaseEnabled) return false;
  const policy = release ?? getDefaultArtefactPolicy(artefactType);
  if (policy.requiresReview && !release?.overrideAutoRelease) return false;
  if (!policy.autoReleaseEligible) return false;
  return true;
}

/**
 * Returns the human-readable status label for an artefact.
 * Used in admin console display.
 */
export function artefactStatusLabel(
  legacyIsDraft: boolean | null | undefined,
  release: ArtefactRelease | null | undefined,
): "draft" | "reviewed" | "released" | "legacy_published" {
  if (!release) {
    return legacyIsDraft === false ? "legacy_published" : "draft";
  }
  return release.status as "draft" | "reviewed" | "released";
}
