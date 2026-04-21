export default function EngagementLifecycle() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#0d1117]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_100%,rgba(245,200,66,0.04),transparent)]" />
      <div className="absolute left-0 top-0 bottom-0 w-[0.4vw] bg-primary" />

      <div className="absolute top-[5.5vh] left-[5vw] right-[5vw] flex items-center justify-between">
        <span className="font-display text-[1.5vw] font-semibold text-primary tracking-wide uppercase">Engagement Lifecycle</span>
        <span className="font-body text-[1.5vw] text-muted">ACTIMISE · Architecture Ref</span>
      </div>

      <div className="absolute top-[14vh] left-[5vw] right-[5vw]">
        <div className="font-display text-[3.5vw] font-bold text-text leading-tight">8-Phase Programme Model</div>
        <div className="mt-[0.8vh] font-body text-[1.5vw] text-muted">Each phase maps to a DB group, UI section, and set of API routes · currentPhase tracked on engagements table</div>
      </div>

      <div className="absolute top-[32vh] left-[5vw] right-[5vw]">
        <div className="relative flex items-start justify-between">
          <div className="absolute top-[3.5vh] left-[3vw] right-[3vw] h-[2px] bg-[#30363d]" />

          <div className="relative flex flex-col items-center w-[10.5vw]">
            <div className="w-[7vh] h-[7vh] rounded-full bg-primary flex items-center justify-center font-display text-[2vw] font-bold text-[#0d1117] relative z-10">1</div>
            <div className="mt-[1.5vh] font-display text-[1.6vw] font-bold text-primary text-center">Discovery</div>
            <div className="mt-[1vh] font-body text-[1.5vw] text-muted text-center leading-snug">Context, stakeholders, baseline metrics, website intel</div>
          </div>

          <div className="relative flex flex-col items-center w-[10.5vw]">
            <div className="w-[7vh] h-[7vh] rounded-full bg-[#1e2638] border-2 border-[#30363d] flex items-center justify-center font-display text-[2vw] font-semibold text-muted relative z-10">2</div>
            <div className="mt-[1.5vh] font-display text-[1.6vw] font-bold text-text text-center">Capture</div>
            <div className="mt-[1vh] font-body text-[1.5vw] text-muted text-center leading-snug">Process mapping, evidence upload, extraction pipeline</div>
          </div>

          <div className="relative flex flex-col items-center w-[10.5vw]">
            <div className="w-[7vh] h-[7vh] rounded-full bg-[#1e2638] border-2 border-[#30363d] flex items-center justify-center font-display text-[2vw] font-semibold text-muted relative z-10">3</div>
            <div className="mt-[1.5vh] font-display text-[1.6vw] font-bold text-text text-center">Analyse</div>
            <div className="mt-[1vh] font-body text-[1.5vw] text-muted text-center leading-snug">Root causes, client feedback, traceability chain</div>
          </div>

          <div className="relative flex flex-col items-center w-[10.5vw]">
            <div className="w-[7vh] h-[7vh] rounded-full bg-[#1e2638] border-2 border-[#30363d] flex items-center justify-center font-display text-[2vw] font-semibold text-muted relative z-10">4</div>
            <div className="mt-[1.5vh] font-display text-[1.6vw] font-bold text-text text-center">Design</div>
            <div className="mt-[1vh] font-body text-[1.5vw] text-muted text-center leading-snug">Recommendations, tech recs, TO-BE process</div>
          </div>

          <div className="relative flex flex-col items-center w-[10.5vw]">
            <div className="w-[7vh] h-[7vh] rounded-full bg-[#1e2638] border-2 border-[#30363d] flex items-center justify-center font-display text-[2vw] font-semibold text-muted relative z-10">5</div>
            <div className="mt-[1.5vh] font-display text-[1.6vw] font-bold text-text text-center">Plan</div>
            <div className="mt-[1vh] font-body text-[1.5vw] text-muted text-center leading-snug">Roadmap, risks, decisions, ROI estimates</div>
          </div>

          <div className="relative flex flex-col items-center w-[10.5vw]">
            <div className="w-[7vh] h-[7vh] rounded-full bg-[#1e2638] border-2 border-[#30363d] flex items-center justify-center font-display text-[2vw] font-semibold text-muted relative z-10">6</div>
            <div className="mt-[1.5vh] font-display text-[1.6vw] font-bold text-text text-center">Enable</div>
            <div className="mt-[1vh] font-body text-[1.5vw] text-muted text-center leading-snug">SOPs, training materials, governance model</div>
          </div>

          <div className="relative flex flex-col items-center w-[10.5vw]">
            <div className="w-[7vh] h-[7vh] rounded-full bg-[#1e2638] border-2 border-[#30363d] flex items-center justify-center font-display text-[2vw] font-semibold text-muted relative z-10">7</div>
            <div className="mt-[1.5vh] font-display text-[1.6vw] font-bold text-text text-center">Implement</div>
            <div className="mt-[1vh] font-body text-[1.5vw] text-muted text-center leading-snug">Weekly updates, delivery tracking, blockers</div>
          </div>

          <div className="relative flex flex-col items-center w-[10.5vw]">
            <div className="w-[7vh] h-[7vh] rounded-full bg-[#1e2638] border-2 border-[#30363d] flex items-center justify-center font-display text-[2vw] font-semibold text-muted relative z-10">8</div>
            <div className="mt-[1.5vh] font-display text-[1.6vw] font-bold text-text text-center">Measure</div>
            <div className="mt-[1vh] font-body text-[1.5vw] text-muted text-center leading-snug">Post-impl review, ROI calculation, report delivery</div>
          </div>
        </div>
      </div>

      <div className="absolute bottom-[5vh] left-[5vw] right-[5vw] flex gap-[3vw]">
        <div className="flex items-center gap-[1vw]">
          <div className="w-[3vh] h-[3vh] rounded-full bg-primary shrink-0" />
          <span className="font-body text-[1.5vw] text-muted">Current active phase (tracks engagement progression)</span>
        </div>
        <div className="flex items-center gap-[1vw]">
          <div className="w-[3vh] h-[3vh] rounded-full bg-[#1e2638] border border-[#30363d] shrink-0" />
          <span className="font-body text-[1.5vw] text-muted">Upcoming or completed phase</span>
        </div>
        <div className="flex items-center gap-[1vw]">
          <div className="w-[2.5vh] h-[1px] bg-primary" />
          <span className="font-body text-[1.5vw] text-muted">Client engagement score tracked across all phases</span>
        </div>
      </div>
    </div>
  );
}
