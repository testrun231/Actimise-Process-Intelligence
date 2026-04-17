import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.join(__dirname, "..", "actimise-architecture.pdf");

const COLORS = {
  navy: "#0F1B2D",
  teal: "#0E7C86",
  accent: "#00B4C6",
  lightTeal: "#E0F4F6",
  white: "#FFFFFF",
  gray: "#6B7280",
  lightGray: "#F3F4F6",
  midGray: "#D1D5DB",
  text: "#1F2937",
  muted: "#4B5563",
  amber: "#D97706",
  green: "#059669",
  red: "#DC2626",
  blue: "#2563EB",
};

const doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true });
const stream = fs.createWriteStream(OUTPUT_PATH);
doc.pipe(stream);

const W = doc.page.width;
const M = 50;
const CONTENT_W = W - M * 2;

function newPage() {
  doc.addPage({ size: "A4", margin: 0 });
  doc.rect(0, 0, W, 6).fill(COLORS.teal);
}

function sectionHeader(title, y) {
  doc.rect(M, y, CONTENT_W, 28).fill(COLORS.navy).stroke();
  doc.font("Helvetica-Bold").fontSize(12).fillColor(COLORS.white)
    .text(title.toUpperCase(), M + 10, y + 8);
  return y + 38;
}

function subHeader(title, y) {
  doc.font("Helvetica-Bold").fontSize(10).fillColor(COLORS.teal).text(title, M, y);
  doc.moveTo(M, y + 14).lineTo(M + CONTENT_W, y + 14).stroke(COLORS.accent);
  return y + 22;
}

function row(label, value, y, labelW = 140) {
  doc.font("Helvetica-Bold").fontSize(9).fillColor(COLORS.text).text(label, M + 4, y, { width: labelW });
  doc.font("Helvetica").fontSize(9).fillColor(COLORS.muted).text(value, M + labelW + 4, y, { width: CONTENT_W - labelW - 8 });
  return y + 16;
}

function pill(text, x, y, color) {
  const tw = doc.font("Helvetica-Bold").fontSize(8).widthOfString(text);
  doc.roundedRect(x, y - 2, tw + 12, 15, 4).fill(color);
  doc.fillColor(COLORS.white).text(text, x + 6, y);
  return x + tw + 18;
}

function tableRow(cols, y, colWidths, isHeader = false) {
  const bg = isHeader ? COLORS.navy : (y % 2 === 0 ? COLORS.white : COLORS.lightGray);
  const textColor = isHeader ? COLORS.white : COLORS.text;
  const font = isHeader ? "Helvetica-Bold" : "Helvetica";
  const fontSize = isHeader ? 8.5 : 8;
  const rowH = isHeader ? 22 : 18;

  doc.rect(M, y, CONTENT_W, rowH).fill(bg).stroke(COLORS.midGray);
  let x = M;
  cols.forEach((col, i) => {
    doc.font(font).fontSize(fontSize).fillColor(textColor)
      .text(col, x + 4, y + (rowH - fontSize) / 2 + 1, { width: colWidths[i] - 8, lineBreak: false });
    x += colWidths[i];
  });
  return y + rowH;
}

function box(label, x, y, w, h, bg = COLORS.lightTeal, border = COLORS.teal) {
  doc.roundedRect(x, y, w, h, 6).fill(bg).stroke(border);
  doc.font("Helvetica-Bold").fontSize(8.5).fillColor(COLORS.navy)
    .text(label, x + 4, y + h / 2 - 5, { width: w - 8, align: "center" });
}

function arrow(x1, y1, x2, y2) {
  doc.moveTo(x1, y1).lineTo(x2, y2).stroke(COLORS.gray);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const hs = 6;
  doc.polygon(
    [x2, y2],
    [x2 - hs * Math.cos(angle - 0.4), y2 - hs * Math.sin(angle - 0.4)],
    [x2 - hs * Math.cos(angle + 0.4), y2 - hs * Math.sin(angle + 0.4)]
  ).fill(COLORS.gray);
}

// ─── PAGE 1: COVER ───────────────────────────────────────────────────────────
doc.rect(0, 0, W, 260).fill(COLORS.navy);
doc.rect(0, 260, W, 6).fill(COLORS.teal);

doc.font("Helvetica-Bold").fontSize(38).fillColor(COLORS.white)
  .text("ACTIMISE", M, 80, { tracking: 4 });

doc.font("Helvetica").fontSize(16).fillColor(COLORS.accent)
  .text("Process Intelligence Platform", M, 130);

doc.font("Helvetica").fontSize(11).fillColor(COLORS.midGray)
  .text("Developer Architecture Reference", M, 158);

doc.font("Helvetica").fontSize(9).fillColor(COLORS.gray)
  .text(`Generated ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}  ·  Confidential`, M, 220);

let y = 290;

// TECH STACK SUMMARY
y = sectionHeader("Technology Stack", y);
const stackItems = [
  ["Runtime", "Node.js 24 · TypeScript 5"],
  ["Frontend", "React 19 · Vite 7 · Wouter · TanStack Query · Tailwind CSS v4 · shadcn/ui"],
  ["Backend", "Express 5 · Pino logging · Sentry error tracking · pino-http"],
  ["Database", "PostgreSQL (Replit-managed) · Drizzle ORM 0.45 · drizzle-zod"],
  ["Auth", "httpOnly JWT cookies · tokenVersion revocation · bcryptjs (12 rounds)"],
  ["AI", "OpenAI GPT-4o via Replit AI Integration proxy"],
  ["Package Manager", "pnpm 10 · Workspace monorepo"],
  ["Build", "esbuild (api-server) · Vite (frontend)"],
  ["Deployment", "Replit managed hosting · mTLS proxy"],
];
stackItems.forEach(([label, value]) => {
  y = row(label, value, y);
});

y += 12;
y = sectionHeader("Monorepo Package Layout", y);
y += 6;

const pkgs = [
  { name: "artifacts/actimise", desc: "React/Vite frontend — Console & Portal UIs", color: COLORS.blue },
  { name: "artifacts/api-server", desc: "Express 5 REST API — all business logic & DB access", color: COLORS.teal },
  { name: "artifacts/mockup-sandbox", desc: "Isolated Vite server for UI component prototyping", color: COLORS.gray },
  { name: "lib/db", desc: "Drizzle ORM schema definitions, migrations & DB client", color: COLORS.navy },
  { name: "lib/api-spec", desc: "OpenAPI/Swagger spec (auto-generated from routes)", color: COLORS.amber },
  { name: "lib/api-client-react", desc: "Auto-generated React hooks for type-safe API access", color: COLORS.green },
  { name: "lib/integrations", desc: "OpenAI AI integration helpers (server + client wrappers)", color: COLORS.red },
  { name: "scripts/", desc: "Setup, seed, migration scripts (run once on environment init)", color: COLORS.muted },
];

pkgs.forEach((pkg) => {
  doc.roundedRect(M, y, CONTENT_W, 20, 4).fill(COLORS.lightGray).stroke(COLORS.midGray);
  doc.rect(M, y, 4, 20).fill(pkg.color);
  doc.font("Helvetica-Bold").fontSize(8.5).fillColor(COLORS.navy).text(pkg.name, M + 12, y + 6);
  doc.font("Helvetica").fontSize(8).fillColor(COLORS.muted).text(pkg.desc, M + 180, y + 6);
  y += 24;
});

// Footer
doc.font("Helvetica").fontSize(8).fillColor(COLORS.gray)
  .text("Actimise — Developer Architecture Reference — Page 1", M, doc.page.height - 30, { align: "center", width: CONTENT_W });


// ─── PAGE 2: DATABASE SCHEMA ─────────────────────────────────────────────────
newPage();
y = 30;

doc.font("Helvetica-Bold").fontSize(18).fillColor(COLORS.navy).text("Database Schema", M, y);
doc.font("Helvetica").fontSize(9).fillColor(COLORS.gray).text("PostgreSQL · Drizzle ORM · 40+ tables", M, y + 24);
y += 46;

// Core tables
y = sectionHeader("Core Domain Tables", y);
const tableH = ["Table", "Key Columns", "Relationships", "Purpose"];
const tableW = [120, 190, 140, 95];
y = tableRow(tableH, y, tableW, true);

const tables = [
  ["users", "id, email (unique), name,\npasswordHash, role, organisationId,\nflowMode, tokenVersion, onboarded", "→ organisations", "All platform users (admins,\nconsultants, clients)"],
  ["organisations", "id, name, sector,\ncountry, size", "← users, ← engagements", "Client companies\non the platform"],
  ["engagements", "id, status, currentPhase,\norganisationId, leadConsultantId,\nclientVisiblePhase, clientCanAdvancePhase", "→ organisations\n→ users (consultant)", "Core work unit — one\nper process review"],
  ["engagement_access", "id, engagementId, userId", "→ engagements\n→ users", "Many-to-many: which\nusers can see which\nengagements (IDOR guard)"],
  ["invitations", "id, email, role, token (unique),\nstatus, expiresAt, engagementId,\ninvitedByUserId, flowMode", "→ engagements\n→ users (inviter)", "Invite links for new\nclient onboarding"],
  ["access_requests", "id, name, email, company,\njobTitle, status, source,\nreviewedByUserId", "→ users (reviewer)", "Portal 'Request Access'\nsubmissions"],
];
tables.forEach(([name, cols, rels, purpose], i) => {
  const h = Math.max(cols.split("\n").length, rels.split("\n").length, 2) * 11 + 10;
  const bg = i % 2 === 0 ? COLORS.white : COLORS.lightGray;
  doc.rect(M, y, CONTENT_W, h).fill(bg).stroke(COLORS.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(COLORS.teal).text(name, M + 4, y + 5, { width: tableW[0] - 8 });
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.muted).text(cols, M + tableW[0] + 4, y + 5, { width: tableW[1] - 8 });
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.navy).text(rels, M + tableW[0] + tableW[1] + 4, y + 5, { width: tableW[2] - 8 });
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.text).text(purpose, M + tableW[0] + tableW[1] + tableW[2] + 4, y + 5, { width: tableW[3] - 8 });
  y += h;
});

y += 10;
y = sectionHeader("Phase-Specific Process Tables", y);
y = tableRow(["Table", "Phase", "Key Data Stored"], y, [160, 80, 305], true);
const phaseTables = [
  ["discovery_sessions / discovery_messages", "1 — Discovery", "Chat transcripts from AI-facilitated process discovery sessions"],
  ["process_steps / process_context", "1 — Discovery", "Process graph nodes (steps, bottlenecks, roles, handle times)"],
  ["evidence_sources", "2 — Capture", "Uploaded transcripts, CSV event logs, recordings linked to engagement"],
  ["analysis_results / root_causes", "3 — Analysis", "AI-generated inefficiency analysis, KPIs, root cause with why-chains"],
  ["design_options / selected_designs", "4 — Design", "Future-state process design proposals and client selections"],
  ["project_plans / project_tasks", "5 — Plan", "Implementation project plan generated from design phase"],
  ["enable_content / enable_completions", "6 — Enable", "Change management & training content with completion tracking"],
  ["implementation_tasks / implementation_milestones", "7 — Implement", "Live implementation task board and milestone tracking"],
  ["kpi_definitions / kpi_actuals / measure_reports", "8 — Measure", "Benefit realisation: defined KPIs, actual results, narrative reports"],
  ["benchmark_data", "Cross-phase", "Industry benchmark dataset for KPI comparison"],
  ["client_issues", "Cross-phase", "Client-raised issues with priority, status, and resolution tracking"],
  ["artefact_releases", "Cross-phase", "Visibility gating: draft/released/revoked status per artefact"],
  ["time_entries", "Cross-phase", "Consultant billable time logging per engagement and phase"],
  ["usage_events", "Cross-phase", "Platform analytics: event tracking per user/engagement"],
];
phaseTables.forEach(([table, phase, desc], i) => {
  const bg = i % 2 === 0 ? COLORS.white : COLORS.lightGray;
  doc.rect(M, y, CONTENT_W, 16).fill(bg).stroke(COLORS.midGray);
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(COLORS.teal).text(table, M + 4, y + 4, { width: 156 });
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.amber).text(phase, M + 164, y + 4, { width: 76 });
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.muted).text(desc, M + 244, y + 4, { width: 300 });
  y += 16;
});

doc.font("Helvetica").fontSize(8).fillColor(COLORS.gray)
  .text("Actimise — Developer Architecture Reference — Page 2", M, doc.page.height - 30, { align: "center", width: CONTENT_W });


// ─── PAGE 3: AUTHENTICATION & API ─────────────────────────────────────────────
newPage();
y = 30;

doc.font("Helvetica-Bold").fontSize(18).fillColor(COLORS.navy).text("Authentication & API Architecture", M, y);
y += 40;

y = sectionHeader("JWT Authentication Flow", y);
y += 10;

// Auth flow diagram
const flowBoxW = 90;
const flowBoxH = 32;
const flowY = y;
const boxes = [
  { label: "Browser\n(httpOnly cookie)", x: M },
  { label: "Vite Proxy\n(dev) / Replit\nProxy (prod)", x: M + 110 },
  { label: "Express\nrequireAuth\nmiddleware", x: M + 220 },
  { label: "DB tokenVersion\nlookup\n(pg)", x: M + 330 },
  { label: "Route\nHandler", x: M + 440 },
];

boxes.forEach((b) => {
  const h = b.label.split("\n").length > 2 ? flowBoxH + 8 : flowBoxH;
  box(b.label, b.x, flowY, flowBoxW, h, COLORS.lightTeal, COLORS.teal);
});
for (let i = 0; i < boxes.length - 1; i++) {
  arrow(boxes[i].x + flowBoxW, flowY + 20, boxes[i + 1].x, flowY + 20);
}

y = flowY + flowBoxH + 24;

doc.font("Helvetica").fontSize(8).fillColor(COLORS.muted)
  .text("① POST /api/auth/login → bcrypt verify → sign JWT {userId, role, tokenVersion} → set httpOnly cookie\n② Subsequent requests → cookie extracted → JWT signature verified → tokenVersion checked vs DB → req.user set", M, y);
y += 36;

y = subHeader("Role-Based Access Control", y);
const roles = [
  { role: "actimise_admin", color: COLORS.red, access: "Full platform access — manage all users, engagements, organisations, settings, disclaimers" },
  { role: "actimise_consultant", color: COLORS.teal, access: "Console access — own engagements only, can create/edit their clients, cannot create admin accounts" },
  { role: "client_owner", color: COLORS.blue, access: "Portal access — own engagement phases, can raise issues, submit feedback, upload evidence" },
  { role: "client_viewer", color: COLORS.green, access: "Portal access — read-only view of own engagement (no actions)" },
];
roles.forEach((r) => {
  doc.roundedRect(M, y, CONTENT_W, 20, 3).fill(COLORS.lightGray).stroke(COLORS.midGray);
  pill(r.role, M + 6, y + 4, r.color);
  doc.font("Helvetica").fontSize(8).fillColor(COLORS.muted).text(r.access, M + 145, y + 6, { width: CONTENT_W - 155 });
  y += 24;
});

y += 8;
y = subHeader("Auth Middleware Stack", y);
const middlewares = [
  ["requireAuth", "All protected routes", "Verifies JWT signature + tokenVersion DB check. Populates req.user. Returns 401 if invalid/expired."],
  ["requireConsultant", "Console-facing routes", "Calls requireAuth then checks role ∈ {actimise_admin, actimise_consultant}. Returns 403 if client role."],
  ["requireAdmin", "Admin-only routes", "Calls requireAuth then checks role === actimise_admin exclusively."],
  ["requireEngagementAccess", "Per-engagement routes", "IDOR guard — admins bypass, consultants must be leadConsultant, clients must have engagement_access row."],
  ["loginLimiter", "POST /auth/login only", "express-rate-limit: 10 requests per 15 minutes per IP. Returns 429 on breach."],
];
y = tableRow(["Middleware", "Applied To", "Behaviour"], y, [115, 110, 320], true);
middlewares.forEach(([mw, applied, behaviour], i) => {
  const h = 26;
  const bg = i % 2 === 0 ? COLORS.white : COLORS.lightGray;
  doc.rect(M, y, CONTENT_W, h).fill(bg).stroke(COLORS.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(COLORS.teal).text(mw, M + 4, y + 8, { width: 111 });
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.navy).text(applied, M + 119, y + 8, { width: 106 });
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.muted).text(behaviour, M + 233, y + 8, { width: 312 });
  y += h;
});

y += 14;
y = sectionHeader("API Route Map", y);
y += 4;

const routeGroups = [
  { group: "Authentication", color: COLORS.navy, routes: ["POST /api/auth/login", "POST /api/auth/logout", "GET /api/auth/me", "POST /api/auth/reset-password"] },
  { group: "Users & Organisations", color: COLORS.teal, routes: ["GET/POST /api/users", "GET/PATCH/DELETE /api/users/:id", "POST /api/users/change-password", "GET/POST /api/organisations", "PATCH/DELETE /api/organisations/:id"] },
  { group: "Engagements & Access", color: COLORS.blue, routes: ["GET/POST /api/engagements", "GET/PATCH/DELETE /api/engagements/:id", "GET/POST /api/engagement-requests", "GET/POST /api/invitations", "POST /api/invitations/:id/resend", "POST /api/access-requests"] },
  { group: "Process Phases (1-8)", color: COLORS.green, routes: ["GET/POST /api/discovery/:engId", "GET/POST/PATCH /api/capture/:engId", "GET/PATCH /api/analysis/:engId", "POST /api/analysis/:engId/generate", "GET/PATCH /api/design/:engId", "GET/PATCH /api/plan/:engId", "GET/PATCH /api/enable/:engId", "GET/PATCH /api/implement/:engId", "GET/PATCH /api/measure/:engId"] },
  { group: "Consultant Tools", color: COLORS.amber, routes: ["GET/POST /api/issues", "PATCH /api/issues/:id", "GET /api/consultants/:id/capacity", "GET /api/time-entries", "POST /api/time-entries", "GET /api/benchmarks", "GET /api/analytics/:engId", "GET /api/search"] },
  { group: "AI & Async", color: COLORS.red, routes: ["POST /api/chat (SSE stream)", "POST /api/assist/:engId (AI suggestions)", "GET/POST /api/traces", "POST /api/eval/:engId (AI quality eval)", "GET/POST /api/automate/:engId"] },
  { group: "Platform", color: COLORS.muted, routes: ["GET /api/healthz", "GET /api/setup-status", "GET/PATCH /api/settings/brand", "GET/POST /api/disclaimers", "GET/POST /api/templates", "GET /api/freshness/:engId", "GET/POST /api/process-library"] },
];

const colW = (CONTENT_W - 6) / 2;
let col1Y = y, col2Y = y;
let col = 0;

routeGroups.forEach((group) => {
  const cy = col === 0 ? col1Y : col2Y;
  const cx = col === 0 ? M : M + colW + 6;
  const groupH = group.routes.length * 13 + 26;

  doc.roundedRect(cx, cy, colW, groupH, 4).fill(COLORS.lightGray).stroke(COLORS.midGray);
  doc.rect(cx, cy, 4, groupH).fill(group.color);
  doc.font("Helvetica-Bold").fontSize(8.5).fillColor(COLORS.navy).text(group.group, cx + 10, cy + 7);

  group.routes.forEach((route, ri) => {
    const ry = cy + 22 + ri * 13;
    doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.muted).text("·  " + route, cx + 10, ry, { width: colW - 16 });
  });

  if (col === 0) { col1Y += groupH + 6; col = 1; }
  else { col2Y += groupH + 6; col = 0; }
});

y = Math.max(col1Y, col2Y) + 4;

doc.font("Helvetica").fontSize(8).fillColor(COLORS.gray)
  .text("Actimise — Developer Architecture Reference — Page 3", M, doc.page.height - 30, { align: "center", width: CONTENT_W });


// ─── PAGE 4: FRONTEND ARCHITECTURE ───────────────────────────────────────────
newPage();
y = 30;

doc.font("Helvetica-Bold").fontSize(18).fillColor(COLORS.navy).text("Frontend Architecture", M, y);
y += 40;

y = sectionHeader("Console vs Portal Split", y);
y += 8;

const halfW = (CONTENT_W - 8) / 2;

// Console panel
doc.roundedRect(M, y, halfW, 280, 6).fill(COLORS.lightGray).stroke(COLORS.midGray);
doc.rect(M, y, halfW, 26).fill(COLORS.navy).stroke(COLORS.navy);
doc.font("Helvetica-Bold").fontSize(11).fillColor(COLORS.white).text("CONSOLE  /console/*", M + 8, y + 8);
doc.font("Helvetica").fontSize(8).fillColor(COLORS.accent).text("Consultants & Admins", M + 8, y + 28);

const consolePages = [
  ["Dashboard", "/console/dashboard", "Engagement overview & KPIs"],
  ["Users", "/console/users", "Create/edit/invite users & clients"],
  ["Organisations", "/console/organisations", "Manage client organisations"],
  ["Engagements", "/console/engagements", "All engagement lifecycle management"],
  ["New Engagement", "/console/new-engagement", "Engagement creation wizard"],
  ["Issues", "/console/issues", "Cross-engagement issue tracker"],
  ["Engagement Requests", "/console/engagement-requests", "Approve/reject access requests"],
  ["Phase Pages", "/console/phases/*", "Discovery · Capture · Analysis · Design\nPlan · Enable · Implement · Measure"],
  ["Eval", "/console/eval", "AI quality evaluation dashboard"],
  ["Time", "/console/time", "Billable time logging"],
  ["Team / Capacity", "/console/team*", "Consultant team & workload view"],
  ["Proposal", "/console/proposal", "Proposal builder"],
  ["Search", "/console/search", "Global cross-engagement search"],
  ["Settings", "/console/settings", "Brand, email, platform config"],
  ["Disclaimers", "/console/disclaimers", "Manage legal disclaimers"],
];

let py = y + 46;
consolePages.forEach(([page, route, desc]) => {
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(COLORS.navy).text(page, M + 8, py, { width: halfW - 12 });
  doc.font("Helvetica").fontSize(7).fillColor(COLORS.teal).text(route, M + 8, py + 10, { width: halfW - 12 });
  py += 16;
});

// Portal panel
const portalX = M + halfW + 8;
doc.roundedRect(portalX, y, halfW, 280, 6).fill(COLORS.lightGray).stroke(COLORS.midGray);
doc.rect(portalX, y, halfW, 26).fill(COLORS.teal).stroke(COLORS.teal);
doc.font("Helvetica-Bold").fontSize(11).fillColor(COLORS.white).text("PORTAL  /portal/*", portalX + 8, y + 8);
doc.font("Helvetica").fontSize(8).fillColor(COLORS.lightTeal).text("Client Users (owner / viewer)", portalX + 8, y + 28);

const portalPages = [
  ["Login", "/portal/login", "Client login with 'Request Access' CTA"],
  ["Welcome / Onboarding", "/portal/welcome", "First-time user onboarding flow"],
  ["Dashboard", "/portal/dashboard", "Client engagement overview"],
  ["Accept Invite", "/portal/accept-invite", "Token-based invitation acceptance"],
  ["Discovery", "/portal/engagement/discovery", "Participate in AI discovery session"],
  ["Capture", "/portal/engagement/capture", "Upload evidence (transcripts, CSV, video)"],
  ["Analysis", "/portal/engagement/analysis", "View AI-generated findings & root causes"],
  ["Design", "/portal/engagement/design", "Review & approve future-state designs"],
  ["Plan", "/portal/engagement/plan", "View implementation project plan"],
  ["Enable", "/portal/engagement/enable", "Access training & change management content"],
  ["Implement", "/portal/engagement/implement", "Track implementation tasks & milestones"],
  ["Measure", "/portal/engagement/measure", "View KPI results & benefit realisation"],
  ["Report", "/portal/engagement/report", "Download executive summary report"],
  ["Assist", "/portal/engagement/assist", "AI assistant for process guidance"],
];

py = y + 46;
portalPages.forEach(([page, route]) => {
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(COLORS.navy).text(page, portalX + 8, py, { width: halfW - 12 });
  doc.font("Helvetica").fontSize(7).fillColor(COLORS.teal).text(route, portalX + 8, py + 10, { width: halfW - 12 });
  py += 16;
});

y += 290;
y = subHeader("Key Frontend Patterns", y);

const patterns = [
  ["Routing", "wouter", "Lightweight client-side router. ProtectedRoute wraps all auth-required pages. Redirects unauthenticated users to /console/login or /portal/login based on URL prefix."],
  ["Auth State", "useAuth() hook + AuthProvider", "User object + token from httpOnly cookie (token: null in context — auth is cookie-only). Hydrates from /api/auth/me on mount. localStorage used only as optimistic cache."],
  ["Server State", "TanStack Query (React Query)", "All API data fetching, caching, and invalidation. apiFetch() wrapper handles 401→redirect, error extraction, and credentials: 'include'."],
  ["UI Components", "shadcn/ui + Radix UI", "Accessible headless components. Tailwind CSS v4 for styling. Custom ConsoleLayout and PortalEngagementLayout wrappers."],
  ["AI Streaming", "SSE (Server-Sent Events)", "Chat and assist endpoints stream responses via EventSource. Discovery uses real-time message streaming."],
  ["SetupGuard", "Component wrapper", "Checks /api/setup-status on load. Redirects to setup wizard if first-run not completed."],
];

y = tableRow(["Pattern", "Implementation", "Detail"], y, [90, 125, 330], true);
patterns.forEach(([pattern, impl, detail], i) => {
  const lineCount = Math.ceil(detail.length / 60);
  const h = Math.max(lineCount * 10 + 8, 22);
  const bg = i % 2 === 0 ? COLORS.white : COLORS.lightGray;
  doc.rect(M, y, CONTENT_W, h).fill(bg).stroke(COLORS.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(COLORS.navy).text(pattern, M + 4, y + 5, { width: 86 });
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(COLORS.teal).text(impl, M + 94, y + 5, { width: 121 });
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.muted).text(detail, M + 219, y + 5, { width: 325 });
  y += h;
});

doc.font("Helvetica").fontSize(8).fillColor(COLORS.gray)
  .text("Actimise — Developer Architecture Reference — Page 4", M, doc.page.height - 30, { align: "center", width: CONTENT_W });


// ─── PAGE 5: DATA FLOWS & KEY DECISIONS ──────────────────────────────────────
newPage();
y = 30;

doc.font("Helvetica-Bold").fontSize(18).fillColor(COLORS.navy).text("Key Data Flows & Engineering Decisions", M, y);
y += 40;

y = sectionHeader("Engagement Lifecycle Flow", y);
y += 10;

const phases = [
  { n: "1", name: "Discovery", color: "#6366F1" },
  { n: "2", name: "Capture", color: "#EC4899" },
  { n: "3", name: "Analysis", color: "#F59E0B" },
  { n: "4", name: "Design", color: "#10B981" },
  { n: "5", name: "Plan", color: "#3B82F6" },
  { n: "6", name: "Enable", color: "#8B5CF6" },
  { n: "7", name: "Implement", color: "#EF4444" },
  { n: "8", name: "Measure", color: "#059669" },
];

const phW = CONTENT_W / phases.length;
phases.forEach((p, i) => {
  const px = M + i * phW;
  doc.rect(px, y, phW - 2, 36).fill(p.color);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(COLORS.white).text(p.n, px + 4, y + 4);
  doc.font("Helvetica-Bold").fontSize(7).fillColor(COLORS.white).text(p.name, px + 4, y + 20, { width: phW - 8 });
  if (i < phases.length - 1) arrow(px + phW - 2, y + 18, px + phW + 4, y + 18);
});

y += 48;

const phaseDetails = [
  ["1 · Discovery", "Consultant runs AI-facilitated chat session. Discovery messages stored in discovery_sessions/discovery_messages. AI extracts process_steps (graph nodes) and process_context."],
  ["2 · Capture", "Client uploads evidence (transcripts, CSV event logs, video recordings). Stored as evidence_sources. CSV logs parsed into normalised_events for analysis."],
  ["3 · Analysis", "AI analyses evidence + process steps. Generates analysis_results (KPIs, inefficiencies) and root_causes (5-why chains). Consultant reviews and releases to client."],
  ["4 · Design", "AI generates future-state design_options. Client selects preferred option. selected_designs record stored. Consultant may override."],
  ["5 · Plan", "project_plans and project_tasks generated from selected design. Phased implementation roadmap with owners and timelines."],
  ["6 · Enable", "Training and change management enable_content created. Clients track completion via enable_completions. Readiness gates before Implement."],
  ["7 · Implement", "Live implementation tracked via implementation_tasks and implementation_milestones. Status updates, blockers, and escalations managed here."],
  ["8 · Measure", "kpi_definitions set pre-implementation. kpi_actuals collected at regular intervals. measure_reports generated showing benefit realisation vs. baseline."],
];

phaseDetails.forEach(([phase, detail], i) => {
  const h = 30;
  const bg = i % 2 === 0 ? COLORS.white : COLORS.lightGray;
  doc.rect(M, y, CONTENT_W, h).fill(bg).stroke(COLORS.midGray);
  doc.font("Helvetica-Bold").fontSize(8.5).fillColor(COLORS.teal).text(phase, M + 4, y + 9, { width: 90 });
  doc.font("Helvetica").fontSize(8).fillColor(COLORS.muted).text(detail, M + 98, y + 9, { width: CONTENT_W - 106 });
  y += h;
});

y += 14;
y = sectionHeader("Key Engineering Decisions", y);

const decisions = [
  {
    title: "tokenVersion JWT Revocation",
    why: "No session store (stateless JWTs). Need to invalidate tokens on logout or role change without a Redis blocklist.",
    how: "Integer column on users table. Incremented on logout/password change. Every requireAuth does a single indexed PK lookup to compare versions. Token mismatch → 401.",
    tradeoff: "Invalidates ALL sessions simultaneously (no per-device revocation). Acceptable for single-user-per-account model.",
  },
  {
    title: "Drizzle ORM Error Wrapping",
    why: "Drizzle wraps pg errors in its own Error objects. err.code is undefined; the pg code (e.g. 23505 = unique violation) is in err.cause.code.",
    how: "All DB catch blocks now check: const pgCode = err.code ?? err.cause?.code — catches duplicate key violations and returns 409 instead of 500.",
    tradeoff: "Must be applied consistently across all insert/update routes.",
  },
  {
    title: "Consultant Data Scoping",
    why: "Consultants must not see or edit data for other consultants' clients (horizontal data isolation).",
    how: "GET /users and PATCH /users/:id filter by: engagements where leadConsultantId = req.user.userId OR invitations where invitedByUserId = req.user.userId.",
    tradeoff: "Extra DB queries per request. Acceptable given low request volume.",
  },
  {
    title: "httpOnly Cookie Auth",
    why: "JWT in localStorage is vulnerable to XSS. httpOnly cookie is inaccessible to JavaScript.",
    how: "Login sets actimise_token as httpOnly, SameSite=Lax, Secure (production). apiFetch always sends credentials: 'include'. No Bearer token in browser.",
    tradeoff: "CSRF protection needed for state-changing requests. Mitigated by SameSite=Lax and JSON Content-Type checks.",
  },
  {
    title: "Artefact Release Gating",
    why: "Clients should not see draft analysis/designs until consultant explicitly releases them.",
    how: "artefact_releases table tracks status (draft/released/revoked), visibility (internal/client-visible), and requiresReview flag per artefact type.",
    tradeoff: "Additional lookup on every client-facing data fetch.",
  },
  {
    title: "Vite Proxy vs Replit Routing",
    why: "Frontend (Vite on port 5173) and API (Express on port 8080) are separate processes. Browser must route /api/* correctly.",
    how: "In dev: Replit's infrastructure routes /api/* to port 8080 directly (no Vite proxy config needed). API artifact registered as kind: api.",
    tradeoff: "Dev and prod routing differ. Local curl tests go direct to 8080; browser goes via Replit mTLS proxy.",
  },
];

decisions.forEach((d, i) => {
  if (y > doc.page.height - 80) {
    newPage();
    y = 30;
  }
  const h = 62;
  doc.roundedRect(M, y, CONTENT_W, h, 4).fill(COLORS.lightGray).stroke(COLORS.midGray);
  doc.rect(M, y, 4, h).fill(COLORS.teal);
  doc.font("Helvetica-Bold").fontSize(9).fillColor(COLORS.navy).text(d.title, M + 10, y + 6);
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(COLORS.teal).text("WHY: ", M + 10, y + 20);
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.muted).text(d.why, M + 38, y + 20, { width: CONTENT_W - 48 });
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(COLORS.green).text("HOW: ", M + 10, y + 34);
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.muted).text(d.how, M + 38, y + 34, { width: CONTENT_W - 48 });
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(COLORS.amber).text("TRADEOFF: ", M + 10, y + 48);
  doc.font("Helvetica").fontSize(7.5).fillColor(COLORS.muted).text(d.tradeoff, M + 65, y + 48, { width: CONTENT_W - 74 });
  y += h + 6;
});

// Page numbering
const range = doc.bufferedPageRange();
for (let i = 0; i < range.count; i++) {
  doc.switchToPage(range.start + i);
  if (i > 0) {
    doc.font("Helvetica").fontSize(8).fillColor(COLORS.gray)
      .text(`Actimise — Developer Architecture Reference — Page ${i + 1} of ${range.count}`, M, doc.page.height - 30, { align: "center", width: CONTENT_W });
  }
}

doc.end();

stream.on("finish", () => {
  console.log(`✅ PDF generated: ${OUTPUT_PATH}`);
  console.log(`   File size: ${(fs.statSync(OUTPUT_PATH).size / 1024).toFixed(1)} KB`);
});

stream.on("error", (err) => {
  console.error("❌ PDF generation failed:", err);
  process.exit(1);
});
