export default function MonorepoStructure() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#0d1117]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_50%_40%_at_0%_100%,rgba(245,200,66,0.03),transparent)]" />
      <div className="absolute left-0 top-0 bottom-0 w-[0.4vw] bg-primary" />

      <div className="absolute top-[5.5vh] left-[5vw] right-[5vw] flex items-center justify-between">
        <span className="font-display text-[1.5vw] font-semibold text-primary tracking-wide uppercase">Monorepo Structure</span>
        <span className="font-body text-[1.5vw] text-muted">ACTIMISE · Architecture Ref</span>
      </div>

      <div className="absolute top-[14vh] left-[5vw] right-[5vw]">
        <div className="font-display text-[3.5vw] font-bold text-text leading-tight">pnpm Workspace Layout</div>
        <div className="mt-[0.8vh] font-body text-[1.5vw] text-muted">Managed with pnpm workspaces · package catalog for shared dependency versions</div>
      </div>

      <div className="absolute top-[31vh] left-[5vw] right-[5vw] flex gap-[4vw]">
        <div className="w-[44vw] bg-[#161b22] border border-[#30363d] rounded-[0.5vw] p-[2.5vw]">
          <div className="font-body text-[1.6vw] text-[#7ee787] leading-[2.1] whitespace-pre">
            <span className="text-muted">/</span>{"\n"}
            <span className="text-muted">├── </span><span className="text-primary font-semibold">artifacts/</span>{"\n"}
            <span className="text-muted">│   ├── </span><span className="text-text">actimise/</span>{"\n"}
            <span className="text-muted">│   ├── </span><span className="text-text">api-server/</span>{"\n"}
            <span className="text-muted">│   └── </span><span className="text-text">arch-ref/</span>{"\n"}
            <span className="text-muted">├── </span><span className="text-accent font-semibold">lib/</span>{"\n"}
            <span className="text-muted">│   ├── </span><span className="text-text">db/</span>{"\n"}
            <span className="text-muted">│   ├── </span><span className="text-text">api-spec/</span>{"\n"}
            <span className="text-muted">│   └── </span><span className="text-text">integrations/</span>{"\n"}
            <span className="text-muted">├── </span><span className="text-text">pnpm-workspace.yaml</span>{"\n"}
            <span className="text-muted">└── </span><span className="text-text">artifact.toml</span>
          </div>
        </div>

        <div className="flex-1 flex flex-col gap-[1.5vh]">
          <div className="flex flex-col gap-[0.5vh]">
            <div className="font-body text-[1.5vw] text-primary font-semibold">artifacts/actimise/</div>
            <div className="font-body text-[1.5vw] text-muted">React 19 + Vite SPA. Consultant console and client portal (route-split).</div>
          </div>
          <div className="w-full h-[1px] bg-[#30363d]" />
          <div className="flex flex-col gap-[0.5vh]">
            <div className="font-body text-[1.5vw] text-primary font-semibold">artifacts/api-server/</div>
            <div className="font-body text-[1.5vw] text-muted">Express 5 REST API. Auth, AI orchestration, encryption, file handling.</div>
          </div>
          <div className="w-full h-[1px] bg-[#30363d]" />
          <div className="flex flex-col gap-[0.5vh]">
            <div className="font-body text-[1.5vw] text-accent font-semibold">lib/db/</div>
            <div className="font-body text-[1.5vw] text-muted">Drizzle ORM schema definitions, migration runner, and shared DB types.</div>
          </div>
          <div className="w-full h-[1px] bg-[#30363d]" />
          <div className="flex flex-col gap-[0.5vh]">
            <div className="font-body text-[1.5vw] text-accent font-semibold">lib/api-spec/</div>
            <div className="font-body text-[1.5vw] text-muted">OpenAPI 3.1 contract. Zod codegen generates typed React Query hooks.</div>
          </div>
          <div className="w-full h-[1px] bg-[#30363d]" />
          <div className="flex flex-col gap-[0.5vh]">
            <div className="font-body text-[1.5vw] text-[#7ee787] font-semibold">pnpm-workspace.yaml</div>
            <div className="font-body text-[1.5vw] text-muted">Shared catalog pins drizzle-orm, react, zod, vite across all packages.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
