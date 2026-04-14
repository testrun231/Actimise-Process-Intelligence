import { useCallback, useRef } from "react";
import { useAuth } from "@/hooks/use-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export type TrackableEvent =
  | { type: "phase_viewed"; engagementId: number; phase: string }
  | { type: "report_viewed"; engagementId: number }
  | { type: "step_saved"; engagementId: number; stepCount?: number }
  | { type: "step_deleted"; engagementId: number }
  | { type: "issue_created"; engagementId: number }
  | { type: "approval_action"; engagementId: number; action: string; phase?: string }
  | { type: "ai_assist_used"; engagementId: number; assistType?: string }
  | { type: "export_action"; engagementId: number; exportType?: string }
  | { type: "review_saved"; engagementId: number; phase?: string }
  | { type: "phase_advanced"; engagementId: number; fromPhase: number; toPhase: number }
  | { type: "import_applied"; engagementId: number; itemCount?: number }
  | { type: "evidence_trust_viewed"; engagementId: number; stepId?: number }
  // Analysis & intelligence
  | { type: "root_cause_viewed"; engagementId: number; rootCauseId?: number }
  | { type: "traceability_chain_viewed"; engagementId: number; rootCauseId?: number }
  | { type: "analysis_tab_switched"; engagementId: number; tab: string }
  | { type: "market_intelligence_viewed"; engagementId: number; recordId?: number }
  // Process capture & mapping
  | { type: "process_map_viewed"; engagementId: number; stepCount?: number }
  | { type: "data_source_uploaded"; engagementId: number; sourceType?: string }
  | { type: "capture_session_created"; engagementId: number }
  | { type: "capture_session_deleted"; engagementId: number }
  // Design & roadmap
  | { type: "recommendation_viewed"; engagementId: number; recommendationId?: number }
  | { type: "sop_viewed"; engagementId: number; sopId?: number }
  | { type: "roadmap_item_status_changed"; engagementId: number; status?: string }
  // Portal interactions
  | { type: "portal_section_viewed"; engagementId: number; section: string }
  | { type: "portal_report_downloaded"; engagementId: number }
  | { type: "portal_comment_posted"; engagementId: number; phase?: string };

/**
 * Lightweight analytics hook. Fires events to /analytics/event.
 * All errors are silently swallowed — tracking must never interrupt user flows.
 */
export function useAnalytics() {
  const { user } = useAuth();

  // Stable per-tab session ID for correlating events within a single visit
  const sessionId = useRef<string>(
    typeof crypto !== "undefined"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2)
  );

  const track = useCallback(
    (event: TrackableEvent) => {
      if (!user) return;
      const { type, ...rest } = event as any;
      const engagementId = rest.engagementId ?? null;
      const eventData = Object.keys(rest).filter((k) => k !== "engagementId").length > 0
        ? Object.fromEntries(Object.entries(rest).filter(([k]) => k !== "engagementId"))
        : null;

      // Fire-and-forget — no await, no error propagation
      fetch(`${BASE}/api/analytics/event`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: type,
          engagementId,
          eventData,
          sessionId: sessionId.current,
        }),
      }).catch(() => {});
    },
    [user]
  );

  return { track };
}
