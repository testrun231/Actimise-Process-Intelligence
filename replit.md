# Workspace — Actimise Process Intelligence Platform

## Overview

Full-stack SaaS consulting platform. pnpm monorepo with TypeScript. Two React UIs: `/console` (Actimise consultants) and `/portal` (clients). 8 programme phases: Discovery, Capture, Diagnose, Design, Plan, Enable, Implement, Measure.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5 (port 8080, path `/api`)
- **Database**: PostgreSQL + Drizzle ORM (13 schema tables)
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec in `lib/api-spec`)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite (port 25213, path `/`)
- **Auth**: JWT (`jsonwebtoken` + `bcryptjs`). Token in localStorage (`actimise_token`, `actimise_user`)
- **AI**: Replit AI Integrations for OpenAI (model: `gpt-4o`, imported from `@workspace/integrations-openai-ai-server`)

## Key Packages

- `artifacts/actimise` — React + Vite frontend (`@workspace/actimise`)
- `artifacts/api-server` — Express 5 API server (`@workspace/api-server`)
- `lib/db` — Drizzle schema + client (`@workspace/db`)
- `lib/api-spec` — OpenAPI spec (`@workspace/api-spec`)
- `lib/api-client-react` — Generated React Query hooks (`@workspace/api-client-react`)
- `lib/api-zod` — Generated Zod schemas (`@workspace/api-zod`)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

## Auth

- Seed admin: `POST /api/settings/seed-admin` with `{ email, name, password, adminKey: "actimise-admin-seed-2024" }`
- Console login: `/console/login` — roles: `actimise_admin`, `actimise_consultant`
- Portal login: `/portal/login` — roles: `client_owner`, `client_viewer`

## API Client Hooks

Generated hooks use positional args (NOT objects):
- ✅ `useGetEngagement(id)` — NOT `useGetEngagement({ engId })`
- ✅ `useGetDiscovery(engId)` — NOT `useGetDiscovery({ engId })`
- All phase hooks: `useGetCapture(engId)`, `useGetAnalysis(engId)`, etc.

Set base URL at module init time (NOT in useEffect):
```ts
setBaseUrl(import.meta.env.BASE_URL.replace(/\/$/, ""));
```

## Phase Routes

All engagement phase routes follow: `/console/engagement/:engId/<phase>`
- discovery, capture, analysis, design, plan, enable, implement, measure

## AI Features (Phase-specific)

- Discovery: SSE streaming interview chat (uses raw fetch, NOT generated hook)
- Analysis: AI-generated root causes and diagnosis
- Design: AI recommendations, tech recommendations, RACI, change impact
- Plan: AI roadmap generation  
- Enable: AI SOPs, governance model, training materials
- Measure: ROI calculator, executive report generation

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
