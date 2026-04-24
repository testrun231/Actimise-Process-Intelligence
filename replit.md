# Workspace — Actimise Process Intelligence Platform

## Replit Migration Status

Migration completed. All packages installed, database migrated, OpenAI AI integration provisioned, ENCRYPTION_KEY set, and both services running.

## First-Time Setup (New Replit Account)

When importing this project to a new Replit account:

1. **Add PostgreSQL database**: Tools → Database → Create (auto-adds `DATABASE_URL` to Secrets)
2. **Open Shell and run**: `pnpm --filter @workspace/scripts run setup`
   - Generates `SESSION_SECRET` and `ENCRYPTION_KEY` automatically
   - Creates all database tables
   - Creates the first admin account with a randomly generated password (shown once)
3. **Copy the generated values** into Replit Secrets (padlock icon in the sidebar)
4. **Restart the Replit**
5. **Log in** at `/console/login` with the admin credentials shown by the setup script

Done. The app will be fully operational.

If any step is missed, the frontend will show a setup guidance screen listing exactly what is missing instead of a blank page.

## Overview

Full-stack SaaS consulting platform. pnpm monorepo with TypeScript. Two React UIs: `/console` (Actimise consultants) and `/portal` (clients). 8 programme phases: Discovery, Capture, Diagnose, Design, Plan, Enable, Implement, Measure.

## Admin Console UX Improvements (April 2026)

Three improvements to the backend admin console for scale:

**1. Searchable org combobox (users.tsx)**
- `OrgCombobox` component replaces the plain `<Select>` for organisation in both the Create User and Edit User dialogs
- Renders a button showing the current selection; clicking opens a dropdown with a live search input that filters the org list as you type
- Handles large org lists gracefully — users type to narrow instead of scrolling a massive list

**2. Organisation member management (organisations.tsx)**
- Opening the edit dialog for any org now auto-loads all platform users
- "Members" section at the bottom shows all users currently assigned to that organisation, with name, email, and role badge
- Red ✕ button (appears on row hover) removes a user from the org instantly (PATCH to set organisationId → null)
- "Add" button opens a search-filtered panel of all other users; clicking one assigns them to the org instantly
- Changes take effect immediately without requiring a Save — the save button still applies the org profile edits (name, sector, contact, notes)

**3. Pagination**
- Users table: 25 per page, with previous/next controls and a "showing X–Y of Z" count; resets to page 1 on search or filter change
- Organisations grid: 12 per page (3 columns × 4 rows), with same controls

## Client Portal Settings Page (April 2026)

New `/portal/settings` route (CLIENT_ROLES only). Accessible via gear icon in both the portal dashboard header and the engagement layout header. Two tabs:

**Profile tab:** Edit display name and job title. Email is shown read-only (email changes require admin action). Backed by `PATCH /api/users/me/profile` — uses Drizzle ORM, auth via httpOnly cookie.

**Security tab:**
- Change password form: current password verification, new password with 5-tier strength meter (8–12+ chars, uppercase, digits, symbols), confirm field with real-time match indicator. Backed by existing `POST /api/users/change-password`.
- Active sessions panel: shows current session with live indicator. "Sign out of all devices" button — requires explicit confirmation step before firing `POST /api/auth/revoke-all-sessions` which increments `tokenVersion`, invalidating all live JWTs across all devices, then redirects to login.

**Backend additions (auth.ts):** `POST /api/auth/revoke-all-sessions` (mirrors logout but labelled distinctly for the UX flow).
**Backend additions (users.ts):** `PATCH /api/users/me/profile` — name + jobTitle, validates with Zod, uses Drizzle set().

## Capture Tab — Recordings Feature (April 2026)

Object storage provisioned (GCS-backed). New `capture_recordings` DB table. New routes: `POST /recordings/:engId/request-url`, `GET /recordings/:engId`, `DELETE /recordings/:engId/:id`, `GET /recordings/:engId/stream/:id`. Security: MIME allowlist (video/audio only), extension check, 2 GB size limit enforced on both client and server. `useRecorder` hook enhanced with MediaRecorder to produce a real video/audio Blob. Record tab now: (1) "Save Recording" button after live recording, (2) file upload dropzone for pre-recorded files, (3) saved recordings list with inline playback.

## V8 Methodology Improvements (April 2026)

- **CTX_FIELDS expanded to 29 fields** across all routes (analysis, plan, enable, design, measure, capture): covers process quantification, scope boundaries, regulatory context, known resistors, programme sponsor, and business case readiness
- **Deterministic inefficiency score** (Part 2): computed from AS-IS step attributes, injected into analysis prompt as fixed value, saved directly bypassing AI response
- **Root cause traceability through roadmap** (Part 3): roadmap/generate now fetches root causes, passes them to prompt, and AI returns `linkedRootCauseTitle` per roadmap item; saved to `roadmap_items.linked_root_cause_title` column (DB migrated)
- **Measure report root causes** (Part 4): report generation fetches diagnosed root causes and frames Business Outcomes Achieved section around each one, explicitly stating resolved/partial/unresolved per root cause
- **DeliveryMode release filtering** (Parts 5a/5b/5c): non-consultant users in `reviewed` mode are filtered via artefactReleasesTable in plan.ts (roadmap+risks), enable.ts (sops+training), and measure.ts (reports+ROI)
- **Design regulatory context** (Part 6a): design recommendations prompt now includes regulatoryContext and knownResistors blocks from client context
- **Enable SOP regulatory context** (Part 6b): SOP generation prompt includes compliance requirement block when regulatoryContext is set
- **Discovery transcript truncation** (Part 8): analyse-gaps prompt truncates transcript at 8,000 chars with note
- **Capture readiness discoveryVolumeContext** (Part 9): readiness endpoint now returns `discoveryVolumeContext` object with volume field fill counts
- **Programme sponsor chip** (Part 10): EngagementLayout header now shows a Crown chip with the programme sponsor name (pulled from discovery context)
- **TO-BE scope boundaries** (Part 11): tobe-map generate prompt includes merged scope constraint block from both discovery CTX_FIELDS (scopeInScope/Out/Notes) and PDP (scopeBoundaries/inScope/outOfScope)

## Consultant-Led Discovery Overhaul (April 2026)

Repositioned Discovery from a client-facing AI chat into a consultant-led preparation + session-note workflow.

- **Schema** (Part 13): 5 new columns on `clientContextTable` — `consultantSessionNotes`, `consultantSessionType`, `consultantSessionCompletedAt`, `manuallyLockedFields` (text[] for per-field lock), `consultantResearchNotes`
- **Session Preparation tab** (Part 1): New first tab in Discovery with agenda planner, editable session notes textarea, AI-process button (POST /process-notes), session type selector (PATCH /session-type), and a field-gap summary showing top missing context fields
- **POST /process-notes** (Part 2): Extracts client context from `consultantSessionNotes` text via AI, merges only null/blank fields (never overwrites filled data), respects `manuallyLockedFields`
- **Consultant Assist CTX_FIELDS** (Part 3): Expanded to 33 fields, system prompt includes `consultantSessionNotes` and `consultantResearchNotes` as consultant-authoritative sources
- **Per-field manual lock** (Part 4): Lock icon on every field in Context tab Cards 1, 8, 9 — PATCH /context with `{ field, value, lock: true }` writes to `manuallyLockedFields`, locked fields show padlock + amber badge, excluded from AI re-extraction
- **Inline editing** (Part 5): Click-to-edit on Context tab fields in Cards 1, 8, 9 — pencil icon opens textarea inline, save calls PATCH /context
- **PATCH /context** (Part 6): Per-field update endpoint with optional `lock` flag — writes single field to `clientContext`, adds/removes from `manuallyLockedFields`
- **PATCH /session-type** (Part 7): Sets `consultantSessionType` and stamps `consultantSessionCompletedAt`
- **Default tab logic** (Part 8): Discovery page defaults to "session" tab when readiness < 50, otherwise "context"
- **Consultant session record card** (Part 9): Card in Context tab showing session type badge, completion timestamp, and truncated session notes (expandable)
- **Readiness +5 bonus** (Part 10): Discovery readiness score adds +5 when `consultantSessionCompletedAt` is set
- **Research validation notes** (Part 12): Consultant Validation Notes textarea at bottom of Research tab — emerald border when populated, saved via PATCH /context to `consultantResearchNotes`; included in analysis prompt after MARKET RESEARCH block as authoritative corrections
- **ConsultantAssistPanel discovery prompts** (Part 11): `currentPhase` prop added — when `"discovery"`, shows 5 discovery-specific quick prompts (Pre-session checklist, What's still missing?, Questions to ask client, Sponsor risk check, Research validation)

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
- **Auth**: JWT (`jsonwebtoken` + `bcryptjs`). Token stored in httpOnly cookie (`actimise_token`). `requireAuth` middleware accepts cookie-first, then Authorization header. JWT payload includes `tokenVersion`; every request checks it against DB — logout increments `tokenVersion` to invalidate all live tokens immediately.
- **AI**: Replit AI Integrations for OpenAI (model: `gpt-5.2`, imported from `@workspace/integrations-openai-ai-server`)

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
- `pnpm --filter @workspace/db run generate` — generate SQL migration files to `lib/db/drizzle/`
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/api-server run test` — run Vitest unit tests (pipeline.test.ts)
- `pnpm --filter @workspace/scripts run seed-demo` — seed Thornfield Financial Services demo data

## Auth

- Seed admin: `POST /api/settings/seed-admin` with `{ email, name, password, adminKey: "actimise-admin-seed-2024" }`
- Console login: `/console/login` — roles: `actimise_admin`, `actimise_consultant`
- Portal login: `/portal/login` — roles: `client_owner`, `client_viewer`
- Demo credentials: `fhtfc7@gmail.com` / `actimise2024` (consultant), `client@demo.com` / `client2024` (client)
- **JWT revocation**: `tokenVersion` column in `usersTable`. Every JWT payload carries the version at sign time. `requireAuth` fetches the DB row and rejects if version mismatches. Logout and access-removal both increment `tokenVersion` to instantly invalidate all live tokens.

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
- Capture: AI video/audio transcription (Web Speech API) → AI process step extraction, AS-IS Mermaid map generation, market research, work procedures
- Analysis: AI-generated root causes and diagnosis
- Design: AI recommendations, tech recommendations, RACI, change impact, TO-BE Mermaid map generation
- Plan: AI roadmap generation  
- Enable: AI SOPs, governance model, training materials
- Measure: ROI calculator, executive report generation

## Product Spine Upgrade (latest session)

- **Root cause schema extended**: `severity` (critical/high/medium/low), `confidenceLevel` (proven/likely/hypothesis), `impactedKpi`, `opportunitySize`, `sortOrder` added to `rootCausesTable`
- **TO-BE iterations extended**: `optionType` (lean/practical/optimal) added to `tobeIterationsTable` — enables 3-option storage
- **Process context extended**: `captureStrengthScore`, `captureStrengthLabel`, `captureStrengthDetail`, `scopeBoundaries`, `inScope`, `outOfScope`, `evidenceGaps`, `complianceRequirements` added to `processContextTable`
- **AI prompt upgrade**: Root cause generation now extracts severity, confidenceLevel, impactedKpi, opportunitySize, sortOrder — stored and encrypted correctly
- **Three TO-BE design options**: New `POST /api/design/:engId/tobe-map/generate-option` + `GET /api/design/:engId/tobe-map/options` endpoints; each generates Lean / Practical / Optimal variant stored as a `tobeIteration` with `optionType`
- **Capture readiness scoring**: `GET /api/capture/:engId/readiness` — dynamic 0–100 score from context completeness (30pts), step count (25pts), role coverage (15pts), systems (10pts), bottleneck/rework quality (10pts), metrics (5pts), conflict resolution (5pts). Persisted to `processContextTable`
- **Root cause board UI**: Now shows severity badges (colour-coded: Critical/High/Medium/Low), `EvidenceLevelPill` (Proven/Likely/Hypothesis) from the new `confidenceLevel` field, `impactedKpi` chip, and opportunity size box (blue callout) in the expanded view. Root causes sorted by `sortOrder`
- **Three TO-BE options UI**: "Design Options" card in the Design phase TO-BE tab with Lean/Practical/Optimal tabs; generate each independently, shows step list with improvement notes
- **Capture readiness indicator**: Banner above SmartNextStep in Capture phase — shows score ring (coloured by tier), label, detail, and per-criterion chips with hover notes

## UI Improvements (latest session)

- **Discovery Coverage card**: 7-dimension progress tracker at top of Context tab showing % complete and what's missing
- **Discovery source badges**: `SourceBadge` component (interview/confirmed/inferred/missing) on each context dimension card
- **Discovery inline forms**: Replaced `prompt()` with proper Dialog modals for adding stakeholders and metrics
- **Analysis evidence basis**: `EvidenceBasisBanner` under inefficiency score explains score inputs (bottlenecks, rework, cycle time, value-add ratio)
- **Analysis known/uncertain panels**: Per-root-cause expandable section showing "What we know" and "What's uncertain" based on confidence level
- **Analysis confidence data-driven**: Confidence level derived from `rc.confidenceScore` (0–1 float) if present, else falls back to positional ordering
- **Plan dialog forms**: Replaced `prompt()` with proper Dialog forms for logging risks and decisions (with likelihood/impact selectors, decision maker field, etc.)
- **Plan roadmap overview bar**: 3-column count grid showing items per phase at a glance
- **Enable By Role tab**: New tab aggregating training materials and SOP responsibilities by role

## New Features (Dual Delivery Modes — April 2026)

- **Delivery Mode per Engagement**: `deliveryMode` (`reviewed` | `live`), `autoReleaseEnabled`, and audit columns (`deliveryModeChangedAt`, `deliveryModeChangedBy`, `deliveryModePreviousValue`) added to `engagementsTable`. New `artefact_releases` table (`artefactReleasesTable`) tracks per-artefact lifecycle status (`draft` | `reviewed` | `released`), visibility (`internal` | `client`), review/release/revoke timestamps and actors, and release policy flags (`requiresReview`, `autoReleaseEligible`, `overrideAutoRelease`).
- **Release Policy Helper** (`artifacts/api-server/src/lib/release-policy.ts`): `getDefaultArtefactPolicy(type)` returns per-type policy. `isClientVisible(isDraft, release)` used for client-side filtering with legacy isDraft fallback. `shouldAutoRelease()` checks live mode + autoRelease eligibility.
- **Artefacts API** (`artifacts/api-server/src/routes/artefacts.ts`): `GET /api/engagements/:engId/artefacts` — full artefact summary with release states (admin/consultant only). `POST .../review`, `.../release`, `.../revoke` — lifecycle transitions with audit logging. `PATCH .../artefacts/:type/:artefactId` — per-artefact policy overrides.
- **Delivery Mode PATCH**: `PATCH /api/engagements/:id` extended to accept `deliveryMode` and `autoReleaseEnabled` with audit trail (who changed it, when, previous value).
- **Client Visibility Filtering**: `design.ts` GET filters recommendations + techRecommendations; `analysis.ts` GET filters analysis results + root causes — both use release records with isDraft fallback. Consultants/admins always see everything.
- **Admin Console Delivery Dialog**: Engagement cards show delivery mode badge (Live/Reviewed) and "Delivery" button. Settings dialog has two tabs: Mode & Controls (deliveryMode selector, autoRelease toggle, clientCanAdvancePhase toggle) and Artefact Status (summary strip + per-artefact review/release/revoke actions).
- **Portal Safe Defaults**: Portal-created engagements enforce `clientCanAdvancePhase: false`, `deliveryMode: "reviewed"`, `autoReleaseEnabled: false`.

## New Features (P7–P12 Build — April 2026)

- **White-label Branding** (P7): `brandPrimaryColour`, `brandAccentColour`, `brandPortalWelcomeMessage` columns added to `settingsTable`. `GET /api/settings/brand` (public). `BrandContext` injects CSS variables `--brand-primary`, `--brand-accent` site-wide. Portal header uses brand colours. Console settings page has "Branding & White-Label" card.
- **Consultant Capacity** (P8): `consultantCapacityTable` (consultantId, weekStarting, maxHours, bookedHours, projects). `GET /api/consultants/capacity`, `PATCH /api/consultants/:id/capacity`. `/console/team-capacity` page — per-consultant weekly utilisation table with inline capacity editing.
- **Continuous Improvement** (P9): `continuousImprovementItemsTable` (engagementId, title, category, status, priority, dueDate, assignee, aiSuggested). AI generate route creates 5 items from engagement context. Portal CI page (`/portal/engagement/:engId/ci`) — Kanban-style board, AI generate button, inline status/note editing.
- **Process Library** (P10): `processPatternsTable` (name, sector, processType, commonRootCauses jsonb, commonRecommendations jsonb, typicalStepCount, benchmarkKpis, sampleSize). `GET /api/process-library` (consultant+). `ProcessLibrarySidebar` component in Capture phase Steps tab — shows pattern analytics with frequency bars for root causes and recommendations.
- **Consultant Annotations** (P11): `consultantAnnotationsTable` (engagementId, authorId, refType, refId, noteText, isClientVisible). Full CRUD + client-visibility toggle. `AnnotationButton` component integrated into console analysis (root causes), design (recommendations), and plan (roadmap items). Portal shows client-visible annotations via `ClientAnnotations` component.
- **Phase Approvals** (P12): `phaseApprovalsTable` (engagementId, phase, approvedBy, approvalNote, ipAddress, approvedAt). `POST /api/engagements/:engId/approve-phase` (client_owner only, deduplication enforced). `PhaseApprovalCard` component on portal analysis (phase 3), design (phase 4), and plan (phase 5) pages.
- **End-to-end Traceability**: Schema columns added to `recommendations` (`expectedKpiEffect`, `linkedEvidenceIds`, `linkedToBeStepIds`, `linkedSopIds`), `sop_entries` (`linkedRootCauseIds`, `linkedRecommendationIds`, `traceabilityNote`, `traceabilityStatus`), and `roi_summary` (`linkedRecommendationIds`, `linkedToBeStepIds`, `linkedSopIds`, `attributionType`). Backend: `GET /api/design/:engId/traceability` returns per-recommendation chains (rootCause → recommendation → SOPs → kpiEffect with status full/partial/none). Recommendation generation (design.ts) now inherits `expectedKpiEffect` + `linkedEvidenceIds` from linked root cause. SOP generation (enable.ts) derives `linkedRecommendationIds`/`linkedRootCauseIds` via affectedSteps matching. ROI calculation (measure.ts) derives `attributionType` (direct/contributory/inferred) from review presence and quantified outcomes. Frontend: `TraceabilityPanel` component shows collapsible chain cards with colour-coded status badges; wired into Design (full) and Enable (compact) portal pages. Backfill: `pnpm --filter @workspace/scripts run backfill-traceability` (idempotent). 26 new unit tests in `traceability.test.ts`.

## New Features (P1–P6 Build — April 2026)

- **Engagement Templates** (P1): `engagementTemplatesTable` in DB. CRUD + save-as + apply API routes. Console new-engagement page has a collapsible "Start from a Template" panel that loads templates, lets consultant pick one, and calls `POST /templates/:id/apply/:engId` after creation.
- **Client Intake Form** (P2): Public `/start` page (4-step wizard: org → process → contact → confirm). `accessRequestsTable` extended with intake fields (sector, companySize, country, targetProcess, problemStatement, urgency, phone). `POST /intake` (public), `GET /intake` (consultant-only). Console users page has a 4th "Intake Forms" tab. Portal login has "Start Your Process Review" button. Intake confirmation email sent on submission.
- **Staleness Nudge Emails** (P3): 3 email functions in `email.ts`: `sendStaleLoginNudge` (14 days no login), `sendAnalysisReadyNudge` (analysis ready 7 days), `sendPhaseStallNudge` (21 days no phase advance). `stalenessNudgesTable` tracks sent nudges. `settingsTable` has 4 nudge toggles. Daily scheduler in `index.ts` with 10-min startup delay. Settings page has "Client Nudge Settings" card with 4 toggles.
- **Benchmark Database** (P4): `benchmarkDataTable` in DB. `GET /benchmarks` (filtered by sector/processType), `POST /benchmarks/admin/update` (admin-only batch update).
- **Sub-Engagement Support** (P5): `GET /engagements/:id/sub-engagements` endpoint. Portal dashboard groups sub-engagements under their parent with "Workstreams" label. Console engagements already had a "Top-level" view mode toggle.
- **Usage Analytics** (P6): `usageEventsTable` in DB. `POST /analytics/event` (track any event), `GET /analytics/engagement/:id` (event counts by type for an engagement).

## New Features (added)

- **AI Process Recording**: Web Speech API live transcription, AI extracts structured process steps from transcript (`POST /api/capture/:engId/process-from-transcript`)
- **AS-IS Mermaid Maps**: Auto-generated Mermaid flowcharts from captured steps (`POST /api/capture/:engId/asis-map/generate`)
- **TO-BE Mermaid Maps**: AI-optimised future-state process maps in Design phase (`POST /api/design/:engId/tobe-map/generate`)
- **Market Research**: AI sector benchmarks/best practices from process data (`POST /api/capture/:engId/market-research/generate`)
- **Work Procedures**: AI-generated step-by-step procedures (`POST /api/capture/:engId/procedures/generate`)
- **Global Chat Widget**: Floating AI chatbot on all engagement pages (`POST /api/chat/:engId/message`), uses full engagement context (SSE streaming)
- **MermaidChart component**: `artifacts/actimise/src/components/MermaidChart.tsx`
- **GlobalChat component**: `artifacts/actimise/src/components/GlobalChat.tsx`
- **Market Intelligence**: AI-generated market context for Design phase (`POST /api/design/:engId/market-intelligence/generate`)
- **AI Implementation Assistant**: Chat interface with image upload at `/portal/engagement/:engId/assist` (`POST /api/assist/:engId`). Uses gpt-4o with vision, has full engagement context (root causes, recommendations, tech recs, roadmap). Accessible from all portal sidebar navs.
- **PhaseGuide component**: `artifacts/actimise/src/components/PhaseGuide.tsx` — collapsible phase guide added to ALL 8 portal phase pages
- **MarkdownContent component**: `artifacts/actimise/src/components/MarkdownContent.tsx` — renders AI markdown in portal views

- **Consultant Time Tracking**: `/console/engagement/:engId/time` — log time entries (date, hours, description, phase, billable toggle), summary cards (total/billable hours, est. revenue using hourly rate from settings), bar chart by phase. API: `GET/POST /engagements/:engId/time-entries`, `GET /engagements/:engId/time-summary`, `PATCH/DELETE /time-entries/:id`.
- **AI Proposal Generator**: `/console/engagement/:engId/proposal` — one-click 8-section proposal generated from engagement context (client context, stakeholders, approach, metrics). Editable, copyable, printable. API: `POST /engagements/:engId/proposal/generate`, `GET /engagements/:engId/proposal`, `PATCH /engagements/:engId/proposal/:proposalId`.
- **Client Satisfaction Pulse**: Portal shows a 5-star feedback modal 3s after first visiting each phase (localStorage-gated per phase per engagement). API: `POST/GET /engagements/:engId/feedback`, `GET /engagements/:engId/feedback-summary`. Star rating + average shown in console engagement header.
- **Engagement Completion Flow**: "Complete" button in console engagement header → confirmation dialog → AI generates completion summary → engagement marked `status="complete"` → email sent to all portal users. Portal dashboard shows completion banner with AI summary. API: `POST /engagements/:engId/complete`.
- **Cross-Engagement Search**: `/console/search` — searches engagements, root causes, recommendations, and process steps across all engagements. Cmd+K keyboard shortcut from any console page. Search button in console top nav. API: `GET /search?q=...&type=all|engagements|root-causes|recommendations|steps`.

- **Console Settings page**: `/console/settings` — platform name, AI model config, Slack/Telegram webhooks, security overview (admin-write, consultant-read)
- **Console Issues page**: `/console/issues` — view/filter/resolve all client-raised issues across engagements (CRUD with status/priority/search)
- **Portal Raise Issue**: "Raise Issue" button in portal engagement header → dialog (title, description, priority), calls `POST /api/engagements/:engId/issues`
- **Engagement filters**: org, lead consultant, cancelled, not-started filters on console engagements page
- **Report regeneration**: Refresh + "Regen Market" / "Regen Change Impact" buttons on portal report page (consultant-only regen buttons)

## Security & Infrastructure

- **JWT token revocation**: `tokenVersion integer NOT NULL DEFAULT 0` on `usersTable`. Every JWT payload includes `tokenVersion` at sign time. `requireAuth` does an async DB lookup on every request and rejects with `"Token has been revoked"` if the version has changed. Logout and engagement-access-removal both call `incrementTokenVersion`. Migration at `lib/db/drizzle/0000_natural_gideon.sql`.
- **Email notifications**: Three new functions in `artifacts/api-server/src/lib/email.ts`: `sendPhaseAdvancedNotification` (fires after consultant advances phase), `sendIssueResolvedNotification` (fires after PATCH /issues/:id resolves an issue), `sendReportReadyNotification` (fires after POST /measure/:engId/report/generate). All fire-and-forget after `res.json()`.
- **capture.ts split**: Session + step CRUD routes extracted to `capture-sessions.ts` (sub-router with its own `router.param("engId", requireEngagementAccess)`). Shared constants/utilities in `capture-helpers.ts` (field arrays, ImportPreview types, pruneImportPreviews, sanitizeMermaid, buildStepInsertValues, buildClassifiedStepInsert). Main `capture.ts` mounts via `router.use(captureSessionsRouter)`.
- **Vitest unit tests**: `artifacts/api-server/src/lib/pipeline.test.ts` covers all 5 exported pipeline functions (detectAbstractionLevel, classifyObjectType, classifyPathType, classifyItems, crossBatchMerge). Run with `pnpm --filter @workspace/api-server run test`.
- **Demo seed**: `scripts/src/seed-demo.ts` seeds Thornfield Financial Services with a fully-populated 8-phase engagement (Discovery through Measure). Run with `pnpm --filter @workspace/scripts run seed-demo`. Idempotent — safe to re-run. Populates: discovery session, client context, 4 stakeholders, 5 baseline metrics, process context, 10 AS-IS + 10 TO-BE steps, analysis results, 4 root causes, 5 recommendations, 2 tech recs, 3 change impacts, 6 roadmap items, 3 risks, 2 decisions, 5 success metrics, 2 SOPs, governance model, 2 training materials, 3 implementation issues, post-impl review, ROI summary, measure report.
- **Drizzle migrations**: `lib/db/package.json` now has `"generate"` script (`drizzle-kit generate`). Migration file at `lib/db/drizzle/0000_natural_gideon.sql`.

## Security Hardening (15 completed priorities)

All 15 security priorities verified working (as of April 2026):

1. **seed-admin ADMIN_SEED_KEY**: `POST /settings/seed-admin` returns `503` unless `ADMIN_SEED_KEY` env var is set and matches request.
2. **Role escalation via invitations blocked**: `POST /invitations` rejects any role outside `client_owner | client_viewer` with 400.
3. **Password reset tokens**: `password_reset_tokens` table with `token_hash`, `expires_at`, expiry enforced server-side.
4. **requireAuth DB failure isolation**: Uses `try/catch` to prevent DB errors crashing auth middleware.
5. **Eval routes consultant-only**: `GET/POST /eval/*` — clients receive 403.
6. **Message length limits**: Chat message body capped at 4000 chars; AI assist messages at 2000.
7. **Image MIME validation**: `POST /assist/:engId` validates uploaded images to `image/jpeg|png|gif|webp` before forwarding to AI.
8. **Engagement access on automate/issues/freshness**: `requireEngagementAccess` applied to `POST /capture/:engId/automate`, `GET/POST /engagements/:engId/issues`, `GET /capture/:engId/freshness`.
9. **GET /users/:id ownership**: Clients can only fetch their own profile; consultants can fetch any.
10. **Disclaimer link ownership**: `GET/POST /design/:engId/sop/disclaimer-link` requires engagement access.
11. **Slack webhook URL validation**: `PUT /settings` validates `slackWebhookUrl` against `^https://hooks\\.slack\\.com/` regex.
12. **Rate limiting on public endpoints**: `POST /auth/login` and `POST /auth/register` rate-limited to 10/minute per IP.
13. **Input length limits**: All text fields capped at 10,000 chars in create/update routes via Zod refinements.
14. **Access request Zod validation**: `POST /engagements/:engId/request-access` validates body with Zod (required `userId`, optional `message` ≤500 chars).
15. **Manual edit endpoints for report/ROI**: `PATCH /measure/:engId/report/manual-edit` and `PATCH /measure/:engId/roi/manual-edit` — consultant-only, Zod-validated, prevents client overwrite.

## Capture Intelligence Layer (added — Phase 2 Capture)

- **processContextTable** — one per engagement: process name, case object, trigger, end state, teams/systems, pain points, normal/exception path summaries, domain templates, readiness flags (hasExceptionPath, hasTimingEvidence, hasOwnershipConfirmed)
- **processStepsTable extended** — added: `pathType` (normal|exception|rework|decision|wait|handoff), `evidenceStatus` (observed|transcript_supported|inferred|confirmed|contradicted|missing), `actionType` (create|review|search|check|update|approve|reject|send|upload|download|handoff|chase|wait|duplicate_entry|copy_paste|decide|exception_handle), `teamName`, `linkedSourceIds` (jsonb number[]), `reviewNotes`
- **API**: `GET/POST/PATCH /api/capture/:engId/context` — upsert process context brief; `POST /api/capture/:engId/context/prefill` — 6 domain templates (client_onboarding, complaint_handling, invoice_approval, support_ticket, recruitment, case_intake)
- **UI — Context tab**: Process definition form (name, trigger, end state, success outcome), case model picker (9 common objects + custom), people & systems, process knowledge (pain points, normal/exception paths), readiness signals checklist, 6 domain template quick-start cards
- **UI — Capture Readiness Card** (Sessions tab): 9-item readiness checklist with progress bar (context complete, sessions, step count, confirmed steps, exceptions, ownership, timing, source classification, conflicts)
- **UI — Enhanced Step Cards**: Evidence status badge (always visible), path type badge (non-normal only), action type badge, team name badge — all colour-coded by canonical vocabulary
- **UI — Step Coverage Map** (Sources tab): Source-to-step coverage visualisation showing which steps have linked evidence sources with coverage percentage bar

## DB Tables (added)

- `process_maps` — stores AS-IS and TO-BE Mermaid diagrams per engagement
- `capture_transcripts` — raw + processed video transcripts
- `capture_procedures` — AI-generated work procedures per step
- `client_issues` — issues raised by portal clients (title, description, priority, status, resolution)
- `settings` — platform-level config (platformName, aiModel, Slack/Telegram webhooks, notifyOnNewIssue)
- `process_context` — one per engagement; process context brief for the Capture phase
- `evidence_sources` — classified evidence sources (recordings, transcripts, notes, CSVs, etc.)
- `evidence_conflicts` — detected contradictions between evidence sources

## Schema Naming Notes

- `lib/db/src/schema/implement.ts` exports `issuesTable` → `pgTable("issues", ...)` (implementation tracking, linked to roadmap items)
- `lib/db/src/schema/issues.ts` exports `clientIssuesTable` → `pgTable("client_issues", ...)` (portal client-raised issues)
- Never import `issuesTable` from `@workspace/db` — disambiguate by using explicit named imports

## API Routes (issues & settings)

- `GET /api/issues` — all client issues (consultant+)
- `GET /api/engagements/:engId/issues` — issues for one engagement
- `POST /api/engagements/:engId/issues` — raise an issue (client+)
- `PATCH /api/issues/:id` — update/resolve (consultant+)
- `DELETE /api/issues/:id` — delete (consultant+)
- `GET /api/settings` — get platform settings (consultant+)
- `PUT /api/settings` — update settings (admin only)
- `POST /api/settings/test-slack` — test Slack webhook (admin only)

## Workspace Roles (§23)

- **Role tiers**: `owner | admin | editor | reviewer | viewer` (legacy `client_owner→owner`, `client_member→editor` mapped in UI)
- **Team management page**: `/console/engagement/:engId/team` — role hierarchy cards, permissions matrix, per-member role selector with inline save
- **API**: `GET /api/engagements/:id/team` — all members with roles; `PATCH /api/engagements/:id/team/:userId/role` — update workspace role
- **EngagementLayout**: "Team" button in header on all engagement phase pages links to the team management page

## AI Evaluation Framework (§31)

- **Eval page**: `/console/eval` (linked from console nav "AI Eval") — test case browser, Run All Tests button, inline results with category accuracy bars, run history with expand/collapse
- **API**: `GET/DELETE /api/eval/test-cases`, `GET /api/eval/runs`, `GET /api/eval/runs/:runId/results`, `POST /api/eval/run`
- **Seeded**: 12 cases across step_extraction, actor_detection, system_detection, exception_recall, confidence_honesty, **evidence_quality** (new)
- **New fixture categories**: messy CSV fragment detection, partial transcript missing actors, contradictory stakeholder accounts, out-of-scope process detection, interleaved multi-process transcripts, high-frequency event log aggregation
- **Seeding logic**: `ensureSeeded()` now uses name-based merge — new fixtures auto-inserted on next eval page load even if table already has data

## Architecture Improvements (April 2026 — 7-part upgrade)

### 1. Session/Auth Truth
- `use-auth.tsx`: now calls `GET /auth/me` on mount via `useEffect`. Hydrates user from real server session (cookie-backed). localStorage is kept as an optimistic cache only, not source of truth.
- `AuthContextType` now exposes `hydrating: boolean` — true until /auth/me responds
- `ProtectedRoute`: waits for `hydrating=false` before making auth decisions (no false redirects from stale localStorage)
- Expired/invalid sessions resolve cleanly with user cleared and redirect to login

### 2. Evidence Trust Layer
- `SortableStepRow` in `capture.tsx`: new "Why?" (HelpCircle) button on every step card
- Opens an inline `showEvidence` panel showing: evidence status (with description), confidence bar (colour-coded: green/amber/red), classification reasoning text, object type + confidence, linked source count, conflict warning (if contradicted), low-confidence warning (if <40%)
- All data already stored in `processStepsTable` fields (evidenceStatus, confidenceScore, classificationReason, linkedSourceIds, objectType, objectTypeConfidence)

### 3. Route-Level Performance
- `App.tsx`: all page imports converted to `React.lazy()` dynamic imports
- Auth pages (`ConsoleLogin`, `PortalLogin`, `AcceptInvitePage`) kept eagerly loaded
- All 30+ console and portal pages now lazy-loaded, split into separate JS chunks
- `Suspense` wraps the `Router` with a minimal `PageLoader` spinner fallback

### 4. Regression-Proof Architecture
- `use-analytics.ts`: new dedicated analytics hook extracted to `artifacts/actimise/src/hooks/use-analytics.ts`
- `EngagementLayout.tsx`: analytics tracking + health panel now centralised here for all phase pages
- Phase view tracking, step save tracking, AI assist tracking, import tracking all wired to one reusable hook

### 5. Real Usage Analytics
- `use-analytics.ts`: typed `TrackableEvent` union, fire-and-forget, stable per-tab session ID
- **Tracked events**: `phase_viewed` (every phase page, from EngagementLayout), `step_saved`, `step_deleted`, `import_applied`, `ai_assist_used` (step_refine), `phase_advanced`, `export_action`, `report_viewed`, `approval_action`, `review_saved`, `evidence_trust_viewed`
- Failures are silently swallowed — tracking never interrupts user flows
- `EngagementLayout` fires `phase_viewed` on every phase navigation automatically

### 6. Engagement Health View
- `EngagementHealthPanel.tsx`: new component rendered below the phase nav in `EngagementLayout`
- Shows compact health summary bar with coloured signal dots, one-click expand
- Signals: phase progress, engagement status (active/paused/complete), staleness (days since update), client phase advance setting, open issue count
- Colour-coded overall health (green=clear, amber=needs attention, red=blockers)
- Expanded view shows each signal with detail + recommended next step per phase

## Normalised Events

- **DB tables**: `normalised_events` + `evidence_items` with confidence scores, flags (isRework/isException/isWaitState/isDecision), sequenceHint
- **Events tab** in console Capture page (after Gaps tab): refresh + "Extract from Steps" AI button, summary grid (total/exceptions/rework/waits), event cards with flags, actor, system, confidence
- **API**: `GET/POST/PATCH/DELETE /api/engagements/:engId/normalised-events`, `POST /api/engagements/:engId/normalised-events/extract`

## Process Intelligence Upgrades (13-part Architectural Upgrade)

### Phase Gate Enforcement
- **`checkPhaseGate()`** in `engagements.ts`: enforces Discovery→Capture (PDP minimums), Capture→Diagnose (readiness score ≥25, ≥3 steps), Diagnose→Design (root causes + evidence), Design→Plan (TO-BE iteration exists)
- Returns HTTP 422 `{ blocked, fromPhase, reasons, actions }` on block; consultants can override with `{ override: true }`
- **ApiError class** in `src/lib/api.ts`: extends Error with `status` and `data` — allows UI to detect 422s and show gate blocker dialogs
- **Phase Gate Blocker Dialog**: added to `analysis.tsx` (Diagnose→Design) and `design.tsx` (Design→Plan) — shows blockers, recommended actions, consultant-only override button

### Trace / Variant Intelligence in TO-BE Generation
- `GET /capture/:engId/canonical-step-stats` — per-step aggregation (actor/system distribution, frequency across traces, rework rate, exception rate, confidence score)
- TO-BE generate route now fetches traces, variants, root causes, and process context; injects `traceIntelBlock`, `rootCauseBlock`, `pdpBlock` into the AI prompt
- Post-generation delta model computed via `computeDeltaModel(asiSteps, tobeSteps)` and saved on the iteration record
- `saveIteration()` extended to accept `DeltaPayload` (stepsAdded/Removed/Automated, handoffsReduced, cycleTimeReduction, etc.)

### AS-IS vs TO-BE Delta Comparison (Design Phase)
- New "AS-IS vs TO-BE" tab in `design.tsx` — shows headline metrics (step counts, removed, automated), cycle time reduction banner, side-by-side step lists with colour-coded Added/Removed/Automated badges, summary chips for eliminated and new steps
- Loads AS-IS steps from `/capture/:engId/steps` during design page initialisation

### PDP Scoping Indicator (Capture Phase Context Tab)
- Compact "Process Scope at a Glance" panel in the Context tab — shows accountableOwner, captureStatus pill, in-scope chips (green), out-of-scope chips (strikethrough/grey)
- Renders only when at least one PDP field is populated

### Evidence Trust Fields (Capture Phase Sources Tab)
- `EvidenceSource` schema extended with `sensitiveEvidence` (boolean) and `observedVsInferred` (text)
- Evidence source cards now show trust row: Observed / Inferred / Confirmed toggle buttons (single-select, colour-coded) + "Mark Sensitive" toggle
- `updateSourceTrust()` function PATCHes fields to API; backend PATCH handler already handles both fields

### Error Monitoring (Sentry)
- Set `SENTRY_DSN` in Secrets to enable error monitoring. Get a free DSN at sentry.io.
- Sentry is initialised in `app.ts` and is disabled when `SENTRY_DSN` is not set.
- All 5xx errors are captured via `Sentry.captureException(err)` in the global error handler.

## Engineering Quality Hardening (Session 9)

### capture.tsx Decomposition
- `capture.tsx` reduced from 4747 → ~4089 lines by extracting:
  - `src/types/capture.ts` — all shared interfaces + constants (128 lines)
  - `src/components/capture/SortableStepRow.tsx` — drag-drop step row (490 lines)
  - `src/components/capture/SessionCard.tsx` — session summary card (67 lines)
- `SOURCE_TYPE_META` (has JSX) kept inline in `capture.tsx` by design

### TypeScript: Zero Errors
- All pre-existing TypeScript errors cleared across the entire `actimise` package
- Key fixes: useEffect return paths in 6 phase files, TYPE_PATH type mismatch in search.tsx, `g.config.label` fix in implement.tsx, `apiFetch` null token args in accept-invite.tsx, `splitSentences` helper restored in portal analysis.tsx

### ESLint Gates
- `.eslintrc.cjs` added to both `artifacts/actimise` and `artifacts/api-server`
- `lint` scripts added to both package.json files: `eslint src --ext .ts,.tsx --max-warnings 0`
- Rules: `react-hooks/rules-of-hooks` (error), `eqeqeq` (error), `no-explicit-any` (warn), `no-unused-vars` (warn)

### Business Logic Tests (Vitest)
- `artifacts/api-server/src/lib/__tests__/engagement-defaults.test.ts` — new test file
- Tests cover: phase gate logic (phases 2 & 3), portal visibility rules (MI isDraft check), estimate/attribution/confidence type safety
- Test suite now: **3 files, 73 tests, all passing**

### Analytics Expansion
- `use-analytics.ts` `TrackableEvent` union extended with 13 new event types:
  - `root_cause_viewed`, `traceability_chain_viewed`, `analysis_tab_switched`, `market_intelligence_viewed`
  - `process_map_viewed`, `data_source_uploaded`, `capture_session_created`, `capture_session_deleted`
  - `recommendation_viewed`, `sop_viewed`, `roadmap_item_status_changed`
  - `portal_section_viewed`, `portal_report_downloaded`, `portal_comment_posted`
- Track calls added: root cause expansion, analysis layer switching, session create/delete, evidence source upload

### Console Usability: Engagement Status Visibility
- `engHealth()` return type extended with `chip` and `showChip` fields
- Stale engagements (>14 days) now show a visible `"Nd stale"` chip (amber/red bordered badge) on the engagement card, replacing the invisible hover-only dot
- On-track engagements still show the subtle dot (no visual noise)

## Consultant Intelligence Features (§35)

- **Consultant AI Assistant** (`ConsultantAssistPanel` component): Floating "Consultant AI" button fixed to the bottom-right of Discovery and Capture console pages. Opens a slide-in chat panel powered by `POST /consultant-assist/:engId`. The AI has full access to all engagement data (discovery context, stakeholders, metrics, steps, sessions, evidence sources) and helps consultants identify gaps, suggest questions to ask, and flag data quality issues. Quick prompts: "What's missing?", "Questions to ask", "Data quality check".
- **Backend route**: `artifacts/api-server/src/routes/consultant-assist.ts` — consultant-role-gated (`requireConsultant`), two endpoints:
  - `POST /consultant-assist/:engId` — AI chat with system prompt loaded with all engagement data
  - `POST /consultant-assist/:engId/capture-gaps` — AI-powered capture intelligence gap analysis returning `{ coverageScore, summary, gaps[] }` where each gap has `questionsToAsk[]`
- **Discovery gap analysis enhanced**: The existing `POST /discovery/:engId/analyse-gaps` endpoint now returns `questionsToAsk[]` per gap. These are rendered in the Discovery Coverage Gap Analysis card as "Ask the client:" prompts with a help-circle icon.
- **Capture Intelligence tab section**: The Capture Gaps tab now has two analysis buttons: "Capture Intelligence" (runs capture-gaps analysis) and "Run AI Gap Analysis" (existing conflict detection). The intelligence section shows a coverage score, summary, and gap cards each with specific questions to go back and ask.
- **Stakeholder extraction fixed**: `POST /discovery/:engId/extract-stakeholders` now includes unnamed roles/teams (e.g. "compliance team", "operations manager") and explicitly excludes Alex (the Actimise AI interviewer persona).

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Final Remaining Improvements (§36 — April 2026)

Eight-part programme delivered in full.

- **Part 1 — Organisations CRM fields**: Schema extended with `primaryContactName/Role/Email/Phone`, `relationshipNotes`, `nextActionNote`, `lastContactedAt/Date`. API PATCH route updated. Edit dialog now has tabbed CRM section. Org cards now surface primary contact name/role and next action note. Client Mix by Sector horizontal bar chart added above the organisation grid. Analysis status badge (complete vs pending) per org card based on current phase.
- **Part 2 — Pipeline kanban**: `pipelineProspectsTable` in schema. `/pipeline` REST CRUD + `/pipeline/:id/convert` endpoint in API. `console/pipeline.tsx` kanban page (Prospect → Proposal Sent → Negotiating → Won → Lost), stats bar, create/move dialogs, convert-to-engagement button. "Pipeline" nav item (TrendingUp icon) added to `ConsoleLayout`. Route registered in `App.tsx`.
- **Part 3 — PDF export on portal pages**: Portal Analysis page exports Process Diagnostic Report (summary, inefficiency score, top opportunities, root causes). Portal Enable page exports Enablement Pack (SOPs, training). Portal Measure page exports Outcomes Report (ROI summary, outcomes, check-ins). All use jsPDF dynamic import consistent with existing `automate.tsx` pattern.
- **Part 4 — Follow-on engagement suggestion**: `POST /engagements/:engId/suggest-followon` endpoint (AI-backed, British English, 300-token cap). "Suggest follow-on engagement" button added to the Console Diagnose page — opens a modal with the AI-generated suggestion + Copy button. generateText call signature fixed (number not object).
- **Part 5 — Data quality gaps**: `dataQualityGaps` JSON column in `analysisResults`. Gap computation post-save: checks for hypothesis root causes without steps, and steps missing timing/owner. Console Diagnose page now renders a "Data Quality Gaps" card listing each gap after the existing warning banner.
- **Part 6 — Email sequences**: `sendPortalWelcomeEmail` fires on invite accept. `sendDiscoveryReminderEmail` fires in day-3 scheduler check. **Email admin UI** added in Settings (visible to admins only): table of all 6 automated email sequences (welcome, discovery reminder, stale login, analysis ready, phase stall, programme complete) showing phase, subject, trigger, condition, and active status responsive to current nudge toggles.
- **Part 7 — AI evaluation UX**: Collapsible "How to use" guide card added at top of Eval page explaining test cases, running, reviewing, iterating, and history. "AI Quality" card added to Settings (admin only) showing last eval score, pass/fail, date, and a "Run quick check" button. Dashboard now shows an AI eval warning banner if score < 80% or no run exists, with a "Go to Eval" link. Pipeline stat tile added to dashboard stats grid (links to pipeline page).
- **Part 8 — CRM / supplementary improvements**: (A) Consultant Assist drafting instruction appended to system prompt. (B) Analysis status chip on org cards (phase ≥ 3 = "Analysis complete"). (C) Client Mix sector chart on Organisations page. (D) PDF export on portal Enable page covers SOP/training sharing. Consultant-assist `drafting` instruction was added to the system prompt in the prior session.

**Security & compliance**: All new endpoints gate on `requireConsultant` or `actimise_admin`. SMTP credentials remain environment-secret gated. JWT and session security unchanged. Pipeline and org CRM data is tenant-scoped by lead consultant.

## Capture AS-IS v2 — messy-data handling

Prompt upgrade and data-assembly fixes to handle messy multi-source CSVs correctly.

**Prompt file**: `artifacts/api-server/src/lib/prompts/capture-asis-v2.ts`
- Exports `CAPTURE_ASIS_SYSTEM_PROMPT_V2` (rules A–K) and `CAPTURE_ASIS_OUTPUT_SHAPE_V2` (JSON shape)
- Imported into `artifacts/api-server/src/routes/capture.ts` and used by both `POST /capture/:engId/import-event-log` and `POST /capture/:engId/data-sources/import`
- Console log at generation time: `[Capture AS-IS] Using prompt v2`

**Rules enforced (A–K)**:
- **A** — Multi-source balance: row count over schema cleanliness; all sources must contribute
- **B** — Target-process anchoring: `<target_process>` reasoning block before any extraction
- **C** — Mandatory scope filter: every event type classified in_scope / out_of_scope / ambiguous; `out_of_scope_events[]` must be non-empty if any OOS activity exists
- **D** — Required branching: scope / urgency / resource-availability / acceptance / resolution gateways examined for every extraction
- **E** — Loops not duplicate steps: repeating activity represented as `loops[]` entries
- **F** — Alias resolution as visible artefact: `alias_resolutions[]` with `canonical`, `surface_forms`, `merge_rule`, `confidence`
- **G** — Evidence discipline: confidence > 0.7 requires observed/transcript_supported; >40% inferred → `low_evidence_warning: true`
- **H** — Two independent bottleneck types: `volume_bottleneck` and `ownership_bottleneck` as separate flags
- **I** — Imperative verb-object step naming; outcome labels and noun phrases rejected
- **J** — Swimlane minimum ≥3 for customer-facing processes
- **K** — Self-check gate before emission (self_check_notes)

**Data-assembly changes** (`artifacts/api-server/src/routes/capture.ts`):
- Synthesis prompt now includes per-source step count audit (`CURRENT STEPS PER SOURCE` block)
- Synthesis enforces source-balance rule 1 and generates proper Mermaid gateway diamonds `{?}`, end-event double-circles `(())`, and dashed loop arrows `-.condition.->`
- `GET /capture/:engId/extraction-meta-summary` now returns `sourceContribution[]` with per-batch step counts for the UI badge
- Capture.tsx map header shows "N sources — X steps + Y steps" contribution badge with tooltip

**Schema additions** (`lib/db/src/schema/capture.ts`) — defined, NOT yet migrated:
- `processGatewaysTable` — normalised gateway rows linked to engagementId + processMapId
- `processLoopsTable` — normalised loop rows
- `processEndEventsTable` — normalised end-event rows
- `processCrossLaneLinkagesTable` — cross-lane linkage rows with `linkage_quality`
- `aliasResolutionsTable` — alias resolution rows with `canonical`, `surface_forms`, `merge_rule`
- `outOfScopeEventsTable` — out-of-scope event rows with `apparent_process`, `exclusion_rule`
- Migration file generated at `lib/db/drizzle/0003_secret_the_fallen.sql` — **do not push without explicit confirmation**

**Renderer additions** (`artifacts/actimise/src/components/MermaidChart.tsx`):
- Sanitiser preserves `{...}` gateway diamonds and `((...))` end-event double-circles (no longer corrupts them)
- Sanitiser handles dashed loop arrow labels `-.condition.->`
- `DiagramLegend` component added: Task `[ ]`, Gateway `{ }`, End event `(( ))`, Loop / retry `-.`, Volume bottleneck `!`, Ownership bottleneck `P`, Automation candidate `⚡`, Evidence gap `~`
- `showLegend` prop added to `MermaidChart` (opt-in)

**Acceptance test coverage** (Step 6 — requires re-running the import against the test CSVs):
Tests 1–16 from the brief are enforced by prompt rules A–K and the output shape. Tests 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 are structurally enforced by Rules B, J, D, D, D, D, D, E, D, C respectively. Tests 11, 12, 13, 14 by Rules G, F, H, H. Test 15 by the output shape `cross_lane_linkages[].linkage_quality`. Test 16 by Rule I.

## Capture Validation Layer (§38)

Defence-in-depth gate between the extractor and the persistence layer. Runs automatically on every CSV import and on AS-IS map generation.

**Module**: `artifacts/api-server/src/lib/capture-validator.ts`
- Exports `validateCaptureExtraction(input, context): Promise<ValidationOutcome>`
- Exports types: `ValidationOutcome`, `ValidationIssue`, `CaptureExtractionPayload`, `ValidatorContext`

**Layer 1 — deterministic checks (no AI call)**:
1. Schema presence — required fields on process_name / swimlanes / steps / gateways / loops / end_events
2. Referential integrity — orphan lane refs, orphan gateway/loop refs, invalid cross-lane linkages
3. Target-process anchoring — fuzzy word-overlap match against discovery targetProcessName; blocks on `PROCESS_DRIFT` (regression test for the Morocco bug)
4. Evidence discipline — `OBSERVED_WITHOUT_SOURCES`, `OVERCONFIDENT_INFERENCE`, `PREDOMINANTLY_INFERRED` (block >60%), `MISSING_LOW_EVIDENCE_FLAG`
5. Swimlane sanity — `TOO_FEW_LANES`, `MISSING_CUSTOMER_LANE` (block), `EMPTY_LANE`
6. Step naming — `STEP_NAME_LENGTH` (3–6 words), `NON_IMPERATIVE_NAME` (allowlist of imperative verbs)
7. Hallucinated sources — `HALLUCINATED_SOURCE_ID` (if `inputSourceRowIds` set in context)
8. Branching sanity — `MISSING_BRANCHING`, `NO_SCOPE_FILTERING_APPLIED`
9. Alias resolution presence — `MISSING_ALIAS_RESOLUTIONS`
10. Self-check completeness — `MISSING_SELF_CHECK`

**Layer 2 — AI semantic review** (`gpt-5.2-mini`, 1500 tokens, temperature 0):
- Only runs if Layer 1 has no blocking issues
- Checks: `UNSUPPORTED_QUALIFIER`, `DEGENERATE_GATEWAY`, `WEAK_EXCLUSION_RULE`, `VAGUE_LOOP_TRIGGER`, `VAGUE_STEP_NAME`, `MISAPPLIED_BOTTLENECK`, `MARGINAL_AUTOMATION_CANDIDATE`
- Degrades gracefully to Layer-1-only on timeout or parse failure (`VALIDATOR_MODEL_UNAVAILABLE` / `VALIDATOR_MODEL_UNPARSEABLE`)

**Wiring in `artifacts/api-server/src/routes/capture.ts`**:
- `POST /capture/:engId/import-event-log` — validates raw extraction before pipeline classification; returns 422 if `status === "block"`
- `POST /capture/:engId/data-sources/import` — same; also rolls back the data source DB record on block
- `POST /capture/:engId/asis-map/generate` — validates reconstructed payload from DB steps + latest meta; if block → 422; if warn/pass → persists `ValidationOutcome` as `validationOutcome` JSONB on `processMapsTable`
- `GET /capture/:engId/asis-map` — now returns `validationOutcome` and `reviewedValidationIssueCodes`
- `PATCH /capture/:engId/asis-map/reviewed-issues` — persists consultant-reviewed issue codes to `reviewedValidationIssueCodes text[]`

**Schema additions** (`lib/db/src/schema/process-maps.ts`):
- `validationOutcome jsonb` — full `ValidationOutcome` object stored alongside the map
- `reviewedValidationIssueCodes text[]` — codes the consultant has marked as reviewed/accepted
- Migration: `lib/db/drizzle/0004_optimal_doctor_doom.sql` — **NOT pushed without confirmation**

**UI** (`artifacts/actimise/src/pages/console/phases/capture.tsx`):
- `ValidationOutcome` and `ValidationIssue` types inlined in component
- `validationExpanded` state controls expand/collapse of the warn issue list
- `block` banner: red, lists blocking issues, "Regenerate" button
- `warn` banner: amber, issue count, "Expand issues" toggle; each issue shows code / field / message / suggestion; "Mark reviewed" button per issue (calls PATCH route)
- `pass` banner: subtle green checkmark line

**Tests**: `artifacts/api-server/src/lib/capture-validator.test.ts` — 15 test cases covering all 7 check groups. Layer 2 AI call mocked. All 150 tests in the suite pass.

**Known limitations**:
- The six new normalised tables are not yet in the live DB — gateways/loops/endEvents are still stored as JSONB blobs in `captureExtractionMetaTable`. Normalised persistence can be enabled by running the generated migration.
- The `ProcessMapDiagram` SVG overlay rendering (from T005) draws overlays from the JSONB-stored data via the `extraction-meta-summary` endpoint, which works without the normalised tables.
- Re-importing the test CSVs is required to produce v2-quality output; existing DB data was extracted with v1 prompt.

## Capture Phase — Upgrade A + B (April 2026)

Two major Capture phase improvements:

### Upgrade A: Batch-Atomic Extraction
**Goal**: ONE AI extraction call across ALL uploaded CSVs together, not a separate call per file.

**How it works** (Console data sources tab):
1. User uploads CSV files → each goes to `POST /capture/:engId/data-sources/import`
2. That endpoint now just **saves and queues** — stores encrypted content, attaches to an import session, returns `{ importSessionId, dataSource }` **immediately** (no AI call)
3. A batch panel appears in the UI showing all queued files + row counts
4. User clicks "Extract from N sources" → `POST /capture/:engId/import-sessions/:sessionId/complete`
5. That endpoint decrypts all sources, builds a single combined prompt, makes ONE AI call, validates, merges with existing steps, stores preview
6. Returns `previewId` + full preview — user reviews in the existing import dialog → "Apply" → `POST /capture/:engId/data-sources/import/apply`

**Portal flow**: `POST /capture/:engId/import-event-log/batch` accepts `sources[]` array — runs one extraction across all sources in a single AI call. `runImportAll` was updated to call this endpoint.

**Schema additions** (`lib/db/src/schema/capture.ts`):
- `captureDataSourcesTable`: `reusableForRefinement`, `contentEncrypted`, `contentSha256`, `tokenCount`, `lastUsedInExtraction` columns added
- `captureImportSessionsTable`: new table with `id`, `engagementId`, `createdBy`, `status`, `sourceIds`, `extractionMode`, `extractionResult`, `validationOutcome`, `tokensUsed`, `completedAt`

### Upgrade B: Persistent Encrypted Source Memory
**Goal**: When re-importing with new data, provide prior CSV content as context to the AI for better refinement.

**How it works**:
- `data-sources/import` now stores AES-encrypted source content (`contentEncrypted` column)
- `import-sessions/:sessionId/complete` detects "refinement mode" (existing process steps in DB)
- In refinement mode, loads prior sources flagged `reusableForRefinement=true` via `loadReusableSources()` helper
- Previous source content (budget-sampled to fit token limits) is injected into the batch prompt as `PREVIOUS SOURCE` blocks with a `REFINEMENT_PREAMBLE`
- GDPR toggle: per-source checkbox in the console batch panel → `PATCH /capture/:engId/data-sources/:sourceId/reusable`
- Auto-cleanup: `setInterval` deletes import sessions older than 48 hours

**Validator threshold tuning** (§38 update):
- `checkEvidenceDiscipline` now has tiered thresholds: <50 rows → 85%, 50-200 rows → 70%, ≥200 rows → 60%
- `SMALL_DATASET_ADJUSTMENT` warning added for files under 50 rows
- `totalSourceRows` field added to `ValidatorContext` (passed from batch extraction)

**New API routes**:
- `GET /capture/:engId/import-sessions` — list active collecting sessions
- `POST /capture/:engId/import-sessions` — create a session manually
- `POST /capture/:engId/import-sessions/:sessionId/complete` — batch-atomic extraction
- `PATCH /capture/:engId/data-sources/:sourceId/reusable` — toggle GDPR reusable flag
- `POST /capture/:engId/import-event-log/batch` — portal batch extraction

**New modules**:
- `artifacts/api-server/src/lib/capture-source-memory.ts` — `loadReusableSources()` + `encryptSourceContent()` helpers

---

## Recent Additions (Session 4)

### 1. Gateway Clutter Removal
- Removed BPMN diamond shapes, "×" symbols, and XOR badge overlays from `ProcessMapDiagram.tsx`
- Branch arrows to alternate paths are preserved; all gateway nodes now render as clean rectangles

### 2. Data Source Extraction Roles (`processRole`)
- New `process_role` column on `captureDataSourcesTable` (default `"primary"`)
- `PATCH /capture/:engId/data-sources/:sourceId/process-role` — set role via API
- UI: pill buttons on each data source card — **✓ Primary** (green) / **✕ Excluded** (red)
- Excluded sources are skipped entirely in batch extraction with a console log
- Sources with a custom role string are passed to the AI with their label

### 3. AS-IS Map Override / Upload
- `POST /capture/:engId/asis-map/override` — accepts any text content (plain text, CSV, BPMN XML, Mermaid, numbered list)
- AI parses the content into platform step schema using gpt-4o with `response_format: json_object`
- Option to replace all existing steps or append to them
- Mermaid diagram regenerated from all steps after insertion
- **UI**: "Override / Upload Map" button in the AS-IS map toolbar; also shown in empty state
- Dialog: file upload (.txt/.csv/.xml/.bpmn/.md/.mmd) or paste textarea; "Replace existing" checkbox
- All downstream tools (gap analysis, to-be design) use these steps normally — no special handling needed

---

## Recent Additions (Session 5)

### Plan Phase (Phase 5) — Console Controls & Client Visibility

#### 1. `clientVisiblePhase >= 5` bypass in plan GET route
- `artifacts/api-server/src/routes/plan.ts` GET `/plan/:engId`: when `clientVisiblePhase >= 5`, all roadmap and risk items are returned to portal clients without per-artefact release-record filtering (same pattern as analysis phase 3 and design phase 4)

#### 2. Manual roadmap item creation
- `POST /plan/:engId/roadmap` — creates a roadmap item with `source: "manual"` (preserved across AI regenerations); fields: `description`, `phase`, `impactLevel`, `effortLevel`, `owner`, `timeline`, `dependencies`

#### 3. Console Plan page — Release to Client button (top)
- Added a "Release to Client" / "Pull back" button row directly below the compact `PhaseClientVisibilityPanel` at the top of the page (previously only available at the very bottom after scrolling past all tabs)

#### 4. Console Plan page — Roadmap CRUD
- **Add Item** button in the Roadmap tab toolbar → opens a dialog with all fields (description, phase, impact, effort, owner, timeline, dependencies)
- **Edit** button on each expanded roadmap item → pre-populated dialog, calls `PATCH /plan/:engId/roadmap/:id`
- **Delete** button on each expanded roadmap item → calls `DELETE /plan/:engId/roadmap/:id` with inline spinner
