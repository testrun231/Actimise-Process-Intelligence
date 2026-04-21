export default function DatabaseSchema() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#0d1117]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_40%_at_50%_0%,rgba(79,142,247,0.04),transparent)]" />
      <div className="absolute left-0 top-0 bottom-0 w-[0.4vw] bg-primary" />

      <div className="absolute top-[5.5vh] left-[5vw] right-[5vw] flex items-center justify-between">
        <span className="font-display text-[1.5vw] font-semibold text-primary tracking-wide uppercase">Database Schema</span>
        <span className="font-body text-[1.5vw] text-muted">ACTIMISE · Architecture Ref</span>
      </div>

      <div className="absolute top-[14vh] left-[5vw] right-[5vw]">
        <div className="font-display text-[3.5vw] font-bold text-text leading-tight">PostgreSQL · Grouped by Lifecycle Phase</div>
        <div className="mt-[0.8vh] font-body text-[1.5vw] text-muted">Drizzle ORM · field-level AES-256-GCM encryption on sensitive columns</div>
      </div>

      <div className="absolute top-[32vh] left-[5vw] right-[5vw] flex gap-[1.5vw]">
        <div className="flex-1 bg-[#161b22] border border-[#30363d] rounded-[0.4vw] p-[1.8vw]">
          <div className="font-body text-[1.5vw] text-primary font-semibold tracking-widest uppercase mb-[1.5vh]">Core</div>
          <div className="space-y-[0.8vh]">
            <div className="font-body text-[1.5vw] text-text">organisations</div>
            <div className="font-body text-[1.5vw] text-text">users</div>
            <div className="font-body text-[1.5vw] text-text">engagements</div>
            <div className="font-body text-[1.5vw] text-text">engagement_access</div>
            <div className="font-body text-[1.5vw] text-text">engagement_tokens</div>
          </div>
        </div>

        <div className="flex-1 bg-[#161b22] border border-[#30363d] rounded-[0.4vw] p-[1.8vw]">
          <div className="font-body text-[1.5vw] text-accent font-semibold tracking-widest uppercase mb-[1.5vh]">Discovery</div>
          <div className="space-y-[0.8vh]">
            <div className="font-body text-[1.5vw] text-text">client_context</div>
            <div className="font-body text-[1.5vw] text-text">stakeholders</div>
            <div className="font-body text-[1.5vw] text-text">baseline_metrics</div>
            <div className="font-body text-[1.5vw] text-text">discovery_sessions</div>
            <div className="font-body text-[1.5vw] text-text">discovery_messages</div>
          </div>
        </div>

        <div className="flex-1 bg-[#161b22] border border-[#30363d] rounded-[0.4vw] p-[1.8vw]">
          <div className="font-body text-[1.5vw] text-[#7ee787] font-semibold tracking-widest uppercase mb-[1.5vh]">Capture</div>
          <div className="space-y-[0.8vh]">
            <div className="font-body text-[1.5vw] text-text">capture_sessions</div>
            <div className="font-body text-[1.5vw] text-text">process_steps</div>
            <div className="font-body text-[1.5vw] text-text">evidence_sources</div>
            <div className="font-body text-[1.5vw] text-text">capture_gaps</div>
            <div className="font-body text-[1.5vw] text-text">asis_snapshot</div>
          </div>
        </div>

        <div className="flex-1 bg-[#161b22] border border-[#30363d] rounded-[0.4vw] p-[1.8vw]">
          <div className="font-body text-[1.5vw] text-[#f78166] font-semibold tracking-widest uppercase mb-[1.5vh]">Analyse / Design</div>
          <div className="space-y-[0.8vh]">
            <div className="font-body text-[1.5vw] text-text">root_causes</div>
            <div className="font-body text-[1.5vw] text-text">recommendations</div>
            <div className="font-body text-[1.5vw] text-text">tech_recommendations</div>
            <div className="font-body text-[1.5vw] text-text">tobe_iterations</div>
            <div className="font-body text-[1.5vw] text-text">change_impact</div>
          </div>
        </div>

        <div className="flex-1 bg-[#161b22] border border-[#30363d] rounded-[0.4vw] p-[1.8vw]">
          <div className="font-body text-[1.5vw] text-[#d2a8ff] font-semibold tracking-widest uppercase mb-[1.5vh]">Plan & Execute</div>
          <div className="space-y-[0.8vh]">
            <div className="font-body text-[1.5vw] text-text">roadmap_items</div>
            <div className="font-body text-[1.5vw] text-text">sop_documents</div>
            <div className="font-body text-[1.5vw] text-text">risks</div>
            <div className="font-body text-[1.5vw] text-text">decisions</div>
            <div className="font-body text-[1.5vw] text-text">artefact_releases</div>
          </div>
        </div>
      </div>

      <div className="absolute bottom-[4.5vh] left-[5vw] right-[5vw]">
        <div className="font-body text-[1.5vw] text-muted">All tables use integer PKs · timestamps (created_at, updated_at) · soft deletes where applicable · encrypted fields wrapped in encryptText() / decryptText()</div>
      </div>
    </div>
  );
}
