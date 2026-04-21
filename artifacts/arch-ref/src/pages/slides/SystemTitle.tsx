export default function SystemTitle() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#0d1117]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_80%_20%,rgba(79,142,247,0.06),transparent)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_50%_40%_at_10%_80%,rgba(245,200,66,0.04),transparent)]" />

      <div className="absolute left-0 top-0 bottom-0 w-[0.4vw] bg-primary" />

      <div className="absolute top-[5.5vh] left-[5vw] right-[5vw] flex items-center justify-between">
        <span className="font-body text-[1.5vw] text-muted tracking-[0.2em] uppercase">Internal Reference</span>
        <span className="font-body text-[1.5vw] text-muted tracking-[0.2em] uppercase">April 2026 · v2.0</span>
      </div>

      <div className="absolute inset-0 flex flex-col justify-center pl-[8vw] pr-[12vw]">
        <div className="font-display text-[9vw] font-bold tracking-tighter text-primary leading-none" style={{textWrap: "balance"}}>
          ACTIMISE
        </div>

        <div className="mt-[3vh] w-[22vw] h-[2px] bg-primary opacity-80" />

        <div className="mt-[3vh] font-display text-[3vw] font-semibold text-text leading-tight">
          Process Intelligence Platform
        </div>

        <div className="mt-[2vh] font-body text-[1.8vw] text-muted leading-relaxed">
          Full System Architecture & Developer Reference
        </div>
      </div>

      <div className="absolute bottom-[5vh] left-[8vw] right-[5vw] flex items-center justify-between">
        <div className="font-body text-[1.5vw] text-muted">
          TypeScript · React 19 · Express 5 · PostgreSQL · OpenAI
        </div>
        <div className="font-body text-[1.5vw] text-[#4f8ef7]">
          pnpm monorepo
        </div>
      </div>
    </div>
  );
}
