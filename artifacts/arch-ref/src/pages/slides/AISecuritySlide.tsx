export default function AISecuritySlide() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#0d1117]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_60%_at_0%_50%,rgba(79,142,247,0.05),transparent)]" />
      <div className="absolute left-0 top-0 bottom-0 w-[0.4vw] bg-primary" />

      <div className="absolute top-[5.5vh] left-[5vw] right-[5vw] flex items-center justify-between">
        <span className="font-display text-[1.5vw] font-semibold text-primary tracking-wide uppercase">AI Engine & Security</span>
        <span className="font-body text-[1.5vw] text-muted">ACTIMISE · Architecture Ref</span>
      </div>

      <div className="absolute top-[14vh] left-[5vw] right-[5vw]">
        <div className="font-display text-[3.5vw] font-bold text-text leading-tight">Intelligence & Trust</div>
        <div className="mt-[0.8vh] font-body text-[1.5vw] text-muted">OpenAI orchestration with defence-in-depth security controls</div>
      </div>

      <div className="absolute top-[31vh] left-[5vw] right-[5vw] flex gap-[3vw]">
        <div className="flex-1 flex flex-col gap-[1.5vh]">
          <div className="font-body text-[1.5vw] text-accent tracking-widest uppercase font-semibold mb-[0.5vh]">AI Engine</div>

          <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] px-[2vw] py-[1.6vh]">
            <div className="font-body text-[1.5vw] text-primary font-semibold mb-[0.5vh]">GPT-4o · Analysis & Design</div>
            <div className="font-body text-[1.5vw] text-muted">Root cause generation, recommendation engine, change impact, tech recommendations, TO-BE design. Injected with baseline metrics and programme approach persona.</div>
          </div>

          <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] px-[2vw] py-[1.6vh]">
            <div className="font-body text-[1.5vw] text-primary font-semibold mb-[0.5vh]">GPT-4o · Alex Discovery AI</div>
            <div className="font-body text-[1.5vw] text-muted">Conversational discovery interview assistant. System prompt dynamically injected with client context, website intelligence, and existing stakeholder data.</div>
          </div>

          <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] px-[2vw] py-[1.6vh]">
            <div className="font-body text-[1.5vw] text-primary font-semibold mb-[0.5vh]">Whisper · Transcription</div>
            <div className="font-body text-[1.5vw] text-muted">Audio transcription for screen recordings and walkthroughs. Output fed into extraction pipeline.</div>
          </div>

          <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] px-[2vw] py-[1.6vh]">
            <div className="font-body text-[1.5vw] text-primary font-semibold mb-[0.5vh]">Vision API · Image Analysis</div>
            <div className="font-body text-[1.5vw] text-muted">Screenshot and image evidence analysis. Extracts process steps and issues from screen captures.</div>
          </div>
        </div>

        <div className="w-[1px] bg-[#30363d] self-stretch" />

        <div className="flex-1 flex flex-col gap-[1.5vh]">
          <div className="font-body text-[1.5vw] text-[#f78166] tracking-widest uppercase font-semibold mb-[0.5vh]">Security</div>

          <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] px-[2vw] py-[1.6vh]">
            <div className="font-body text-[1.5vw] text-[#f78166] font-semibold mb-[0.5vh]">AES-256-GCM Field Encryption</div>
            <div className="font-body text-[1.5vw] text-muted">Client names, pain points, and sensitive context fields encrypted at rest. encryptText() / decryptText() helpers in lib/crypto.</div>
          </div>

          <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] px-[2vw] py-[1.6vh]">
            <div className="font-body text-[1.5vw] text-[#f78166] font-semibold mb-[0.5vh]">JWT + tokenVersion Revocation</div>
            <div className="font-body text-[1.5vw] text-muted">HTTP-only cookie JWTs. tokenVersion column enables server-side invalidation without a token blacklist.</div>
          </div>

          <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] px-[2vw] py-[1.6vh]">
            <div className="font-body text-[1.5vw] text-[#f78166] font-semibold mb-[0.5vh]">SSRF Protection</div>
            <div className="font-body text-[1.5vw] text-muted">Website fetch endpoint resolves DNS before request. Blocks private/loopback ranges. 9s timeout, 150KB cap, HTML-stripped response.</div>
          </div>

          <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] px-[2vw] py-[1.6vh]">
            <div className="font-body text-[1.5vw] text-[#f78166] font-semibold mb-[0.5vh]">Rate Limiting & Validation</div>
            <div className="font-body text-[1.5vw] text-muted">express-rate-limit on all routes. Zod schemas validate every request body and response shape. Sentry error tracking in production.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
