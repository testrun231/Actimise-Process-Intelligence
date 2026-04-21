export default function APIRoutes() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#0d1117]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_50%_50%_at_100%_50%,rgba(245,200,66,0.03),transparent)]" />
      <div className="absolute left-0 top-0 bottom-0 w-[0.4vw] bg-primary" />

      <div className="absolute top-[5.5vh] left-[5vw] right-[5vw] flex items-center justify-between">
        <span className="font-display text-[1.5vw] font-semibold text-primary tracking-wide uppercase">API Routes</span>
        <span className="font-body text-[1.5vw] text-muted">ACTIMISE · Architecture Ref</span>
      </div>

      <div className="absolute top-[14vh] left-[5vw] right-[5vw]">
        <div className="font-display text-[3.5vw] font-bold text-text leading-tight">Key REST Endpoints</div>
        <div className="mt-[0.8vh] font-body text-[1.5vw] text-muted">All routes prefixed /api · versioned via JWT auth middleware · Zod-validated request bodies</div>
      </div>

      <div className="absolute top-[31vh] left-[5vw] right-[5vw] flex flex-col">
        <div className="flex items-center gap-[2vw] pb-[1.2vh] border-b border-[#30363d]">
          <div className="w-[9vw] shrink-0 font-body text-[1.5vw] text-muted uppercase tracking-wider">Method</div>
          <div className="w-[26vw] shrink-0 font-body text-[1.5vw] text-muted uppercase tracking-wider">Path</div>
          <div className="flex-1 font-body text-[1.5vw] text-muted uppercase tracking-wider">Description</div>
        </div>

        <div className="flex items-center gap-[2vw] py-[1.2vh] border-b border-[#1e2638]">
          <div className="w-[9vw] shrink-0 font-body text-[1.5vw] text-[#7ee787] font-semibold">POST</div>
          <div className="w-[26vw] shrink-0 font-body text-[1.5vw] text-text">/auth/login</div>
          <div className="flex-1 font-body text-[1.5vw] text-muted">JWT authentication · sets httpOnly cookie · tokenVersion revocation</div>
        </div>

        <div className="flex items-center gap-[2vw] py-[1.2vh] border-b border-[#1e2638]">
          <div className="w-[9vw] shrink-0 font-body text-[1.5vw] text-accent font-semibold">GET</div>
          <div className="w-[26vw] shrink-0 font-body text-[1.5vw] text-text">/engagements/:id/health-overview</div>
          <div className="flex-1 font-body text-[1.5vw] text-muted">Phase health signals + client engagement score (7 signals, /75)</div>
        </div>

        <div className="flex items-center gap-[2vw] py-[1.2vh] border-b border-[#1e2638]">
          <div className="w-[9vw] shrink-0 font-body text-[1.5vw] text-[#7ee787] font-semibold">POST</div>
          <div className="w-[26vw] shrink-0 font-body text-[1.5vw] text-text">/discovery/:id/fetch-website</div>
          <div className="flex-1 font-body text-[1.5vw] text-muted">SSRF-safe website intelligence · DNS check · 9s timeout · 150KB cap</div>
        </div>

        <div className="flex items-center gap-[2vw] py-[1.2vh] border-b border-[#1e2638]">
          <div className="w-[9vw] shrink-0 font-body text-[1.5vw] text-[#7ee787] font-semibold">POST</div>
          <div className="w-[26vw] shrink-0 font-body text-[1.5vw] text-text">/capture/:id/extract</div>
          <div className="flex-1 font-body text-[1.5vw] text-muted">Process extraction pipeline — classifies steps, issues, stakeholders from evidence</div>
        </div>

        <div className="flex items-center gap-[2vw] py-[1.2vh] border-b border-[#1e2638]">
          <div className="w-[9vw] shrink-0 font-body text-[1.5vw] text-[#7ee787] font-semibold">POST</div>
          <div className="w-[26vw] shrink-0 font-body text-[1.5vw] text-text">/design/:id/recommendations</div>
          <div className="flex-1 font-body text-[1.5vw] text-muted">GPT-4o recommendation engine · injected with baseline metrics + programme approach</div>
        </div>

        <div className="flex items-center gap-[2vw] py-[1.2vh] border-b border-[#1e2638]">
          <div className="w-[9vw] shrink-0 font-body text-[1.5vw] text-accent font-semibold">GET</div>
          <div className="w-[26vw] shrink-0 font-body text-[1.5vw] text-text">/report/:id</div>
          <div className="flex-1 font-body text-[1.5vw] text-muted">Full engagement report payload · gated by artefact_releases visibility flag</div>
        </div>

        <div className="flex items-center gap-[2vw] py-[1.2vh]">
          <div className="w-[9vw] shrink-0 font-body text-[1.5vw] text-[#7ee787] font-semibold">POST</div>
          <div className="w-[26vw] shrink-0 font-body text-[1.5vw] text-text">/storage/signed-url</div>
          <div className="flex-1 font-body text-[1.5vw] text-muted">GCS signed URL generation for evidence file uploads / downloads</div>
        </div>
      </div>
    </div>
  );
}
