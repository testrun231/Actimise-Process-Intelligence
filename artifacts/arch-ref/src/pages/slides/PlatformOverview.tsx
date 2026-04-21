export default function PlatformOverview() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#0d1117]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(245,200,66,0.04),transparent)]" />
      <div className="absolute left-0 top-0 bottom-0 w-[0.4vw] bg-primary" />

      <div className="absolute top-[5.5vh] left-[5vw] right-[5vw] flex items-center justify-between">
        <span className="font-display text-[1.5vw] font-semibold text-primary tracking-wide uppercase">Platform Overview</span>
        <span className="font-body text-[1.5vw] text-muted">ACTIMISE · Architecture Ref</span>
      </div>

      <div className="absolute top-[15vh] left-[5vw] right-[5vw]">
        <div className="font-display text-[3.5vw] font-bold text-text leading-tight">
          Three User Surfaces
        </div>
        <div className="mt-[0.8vh] font-body text-[1.6vw] text-muted">
          Separate React SPAs sharing one API server and PostgreSQL database
        </div>
      </div>

      <div className="absolute top-[34vh] left-[5vw] right-[5vw] flex gap-[2vw]">
        <div className="flex-1 bg-[#161b22] border border-[#30363d] rounded-[0.5vw] p-[2.5vw] flex flex-col">
          <div className="font-body text-[1.5vw] text-primary tracking-widest uppercase mb-[1.5vh]">01 · Console</div>
          <div className="font-display text-[2.2vw] font-bold text-text mb-[1.5vh]">Consultant Workbench</div>
          <div className="font-body text-[1.5vw] text-muted mb-[2vh] leading-relaxed">
            Internal tooling for Actimise consultants to manage and deliver engagements
          </div>
          <div className="mt-auto space-y-[1vh]">
            <div className="font-body text-[1.5vw] text-text">→ Engagement & stakeholder management</div>
            <div className="font-body text-[1.5vw] text-text">→ AI interview & process capture</div>
            <div className="font-body text-[1.5vw] text-text">→ Root cause & design generation</div>
            <div className="font-body text-[1.5vw] text-text">→ Report delivery & artefact releases</div>
          </div>
        </div>

        <div className="flex-1 bg-[#161b22] border border-[#30363d] rounded-[0.5vw] p-[2.5vw] flex flex-col">
          <div className="font-body text-[1.5vw] text-accent tracking-widest uppercase mb-[1.5vh]">02 · Portal</div>
          <div className="font-display text-[2.2vw] font-bold text-text mb-[1.5vh]">Client Portal</div>
          <div className="font-body text-[1.5vw] text-muted mb-[2vh] leading-relaxed">
            Secure read-only portal for client stakeholders to track programme progress
          </div>
          <div className="mt-auto space-y-[1vh]">
            <div className="font-body text-[1.5vw] text-text">→ Engagement phase status</div>
            <div className="font-body text-[1.5vw] text-text">→ Disclaimer signing & onboarding</div>
            <div className="font-body text-[1.5vw] text-text">→ Root cause & recommendation review</div>
            <div className="font-body text-[1.5vw] text-text">→ Final improvement report access</div>
          </div>
        </div>

        <div className="flex-1 bg-[#161b22] border border-[#30363d] rounded-[0.5vw] p-[2.5vw] flex flex-col">
          <div className="font-body text-[1.5vw] text-[#7ee787] tracking-widest uppercase mb-[1.5vh]">03 · API</div>
          <div className="font-display text-[2.2vw] font-bold text-text mb-[1.5vh]">API Server</div>
          <div className="font-body text-[1.5vw] text-muted mb-[2vh] leading-relaxed">
            Shared Express 5 backend serving both frontends over a unified REST API
          </div>
          <div className="mt-auto space-y-[1vh]">
            <div className="font-body text-[1.5vw] text-text">→ JWT auth + session management</div>
            <div className="font-body text-[1.5vw] text-text">→ OpenAI orchestration engine</div>
            <div className="font-body text-[1.5vw] text-text">→ AES-256-GCM field encryption</div>
            <div className="font-body text-[1.5vw] text-text">→ Drizzle ORM + PostgreSQL</div>
          </div>
        </div>
      </div>
    </div>
  );
}
