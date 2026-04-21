export default function TechStack() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#0d1117]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_40%_at_90%_10%,rgba(79,142,247,0.05),transparent)]" />
      <div className="absolute left-0 top-0 bottom-0 w-[0.4vw] bg-primary" />

      <div className="absolute top-[5.5vh] left-[5vw] right-[5vw] flex items-center justify-between">
        <span className="font-display text-[1.5vw] font-semibold text-primary tracking-wide uppercase">Technology Stack</span>
        <span className="font-body text-[1.5vw] text-muted">ACTIMISE · Architecture Ref</span>
      </div>

      <div className="absolute top-[14vh] left-[5vw] right-[5vw]">
        <div className="font-display text-[3.5vw] font-bold text-text leading-tight">Full Layer Diagram</div>
        <div className="mt-[0.8vh] font-body text-[1.5vw] text-muted">Browser to database — every dependency in context</div>
      </div>

      <div className="absolute top-[30vh] left-[5vw] right-[5vw] flex flex-col gap-[1.5vh]">
        <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] flex items-center gap-[2vw] px-[2vw] py-[1.8vh]">
          <div className="w-[14vw] shrink-0">
            <div className="font-body text-[1.5vw] text-primary font-semibold tracking-widest uppercase">Browser</div>
          </div>
          <div className="flex flex-wrap gap-[0.8vw]">
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">React 19</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Vite 7.3</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Tailwind CSS 4</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Radix UI</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">TanStack Query</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Wouter</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Mermaid.js</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Recharts</span>
          </div>
        </div>

        <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] flex items-center gap-[2vw] px-[2vw] py-[1.8vh]">
          <div className="w-[14vw] shrink-0">
            <div className="font-body text-[1.5vw] text-accent font-semibold tracking-widest uppercase">API Layer</div>
          </div>
          <div className="flex flex-wrap gap-[0.8vw]">
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Express 5</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Node.js</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Pino HTTP</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">JWT</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Zod 3</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Drizzle ORM</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Multer</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">express-rate-limit</span>
          </div>
        </div>

        <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] flex items-center gap-[2vw] px-[2vw] py-[1.8vh]">
          <div className="w-[14vw] shrink-0">
            <div className="font-body text-[1.5vw] text-[#7ee787] font-semibold tracking-widest uppercase">AI & Services</div>
          </div>
          <div className="flex flex-wrap gap-[0.8vw]">
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">OpenAI GPT-4o</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Whisper</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Vision API</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Google Cloud Storage</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Nodemailer</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Resend</span>
          </div>
        </div>

        <div className="bg-[#161b22] border border-[#30363d] rounded-[0.4vw] flex items-center gap-[2vw] px-[2vw] py-[1.8vh]">
          <div className="w-[14vw] shrink-0">
            <div className="font-body text-[1.5vw] text-[#ff7b72] font-semibold tracking-widest uppercase">Data</div>
          </div>
          <div className="flex flex-wrap gap-[0.8vw]">
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">PostgreSQL</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">AES-256-GCM</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">Drizzle Migrations</span>
            <span className="font-body text-[1.5vw] text-text bg-[#1e2638] border border-[#30363d] rounded px-[0.8vw] py-[0.3vh]">pg (node-postgres)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
