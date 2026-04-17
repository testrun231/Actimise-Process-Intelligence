/**
 * Actimise — Full System Architecture PDF
 * Deep-dive developer reference (12 pages)
 */
import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.join(__dirname, "..", "actimise-architecture.pdf");

// ── Palette ──────────────────────────────────────────────────────────────────
const C = {
  navy:      "#0F1B2D",
  teal:      "#0E7C86",
  accent:    "#00B4C6",
  ltTeal:    "#E0F4F6",
  white:     "#FFFFFF",
  gray:      "#6B7280",
  ltGray:    "#F3F4F6",
  midGray:   "#D1D5DB",
  text:      "#1F2937",
  muted:     "#4B5563",
  amber:     "#D97706",
  green:     "#059669",
  red:       "#DC2626",
  blue:      "#2563EB",
  purple:    "#7C3AED",
  indigo:    "#4F46E5",
  pink:      "#DB2777",
  orange:    "#EA580C",
  ltGreen:   "#D1FAE5",
  ltAmber:   "#FEF3C7",
  ltBlue:    "#DBEAFE",
  ltRed:     "#FEE2E2",
  ltPurple:  "#EDE9FE",
};

const doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true });
const stream = fs.createWriteStream(OUTPUT_PATH);
doc.pipe(stream);

const PW = doc.page.width;   // 595.28
const PH = doc.page.height;  // 841.89
const M  = 44;
const CW = PW - M * 2;

// ── Helpers ───────────────────────────────────────────────────────────────────
let _pageNum = 1;

function newPage(title) {
  console.log(`  → newPage #${_pageNum + 1} "${title}"  (prev page ended at y=${Math.round(y)})`);
  doc.addPage({ size: "A4", margin: 0 });
  _pageNum++;
  // Top accent bar
  doc.rect(0, 0, PW, 5).fill(C.teal);
  // Running header
  doc.rect(0, 5, PW, 24).fill(C.navy);
  doc.font("Helvetica").fontSize(8).fillColor(C.accent)
    .text("ACTIMISE — SYSTEM ARCHITECTURE REFERENCE", M, 13, { width: CW - 80 });

  doc.font("Helvetica").fontSize(8).fillColor(C.gray)
    .text(`Page ${_pageNum}`, PW - M - 30, 13, { width: 40, align: "right" });
  if (title) {
    doc.font("Helvetica-Bold").fontSize(8).fillColor(C.white)
      .text(`  ·  ${title}`, M + 220, 13);
  }
  return 40;
}

// Only break to a new page if we've used at least 18% of the current page (~150px).
// Prevents blank pages when a within-loop conditional break already moved us
// to a fresh page just before an explicit section call.
function maybeNewPage(title, minY = 280) {
  if (y > minY) {
    y = newPage(title);
  } else {
    console.log(`  ↷ maybeNewPage SKIPPED "${title}" (y=${Math.round(y)} ≤ ${minY})`);
    y += 8;
  }
  return y;
}

function sectionBanner(label, y, color = C.navy) {
  doc.rect(M, y, CW, 22).fill(color);
  doc.font("Helvetica-Bold").fontSize(10).fillColor(C.white)
    .text(label.toUpperCase(), M + 8, y + 7);
  return y + 28;
}

function subBanner(label, y) {
  doc.rect(M, y, CW, 18).fill(C.teal);
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.white)
    .text(label, M + 8, y + 5);
  return y + 22;
}

function subHeading(label, y) {
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.teal).text(label, M, y);
  doc.moveTo(M, y + 12).lineTo(M + CW, y + 12).lineWidth(0.5).stroke(C.accent);
  return y + 18;
}

function prose(text, y, opts = {}) {
  doc.font("Helvetica").fontSize(8.5).fillColor(C.muted)
    .text(text, M, y, { width: CW, lineGap: 2, ...opts });
  return doc.y + 4;
}

function kv(label, value, y, lw = 130) {
  doc.font("Helvetica-Bold").fontSize(8.5).fillColor(C.text).text(label, M + 4, y, { width: lw - 4, lineBreak: false });
  doc.font("Helvetica").fontSize(8.5).fillColor(C.muted).text(value, M + lw, y, { width: CW - lw - 4 });
  return y + 14;
}

function tableHeader(cols, widths, y, bgColor = C.navy) {
  let x = M;
  const rowH = 20;
  doc.rect(M, y, CW, rowH).fill(bgColor);
  cols.forEach((col, i) => {
    doc.font("Helvetica-Bold").fontSize(8).fillColor(C.white)
      .text(col, x + 4, y + 6, { width: widths[i] - 8, lineBreak: false });
    x += widths[i];
  });
  return y + rowH;
}

function tableRow(cols, widths, y, rowIndex = 0, heights = null) {
  let x = M;
  const lineCount = cols.map((c, i) => Math.ceil(String(c).length / Math.max(1, (widths[i] / 5.8))));
  const maxLines = Math.max(...lineCount, 1);
  const rowH = heights?.[rowIndex] ?? Math.max(maxLines * 10 + 8, 16);
  const bg = rowIndex % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, rowH).fill(bg).stroke(C.midGray);
  cols.forEach((col, i) => {
    const isFirst = i === 0;
    doc.font(isFirst ? "Helvetica-Bold" : "Helvetica")
      .fontSize(isFirst ? 8 : 7.8)
      .fillColor(isFirst ? C.navy : C.muted)
      .text(String(col), x + 4, y + 4, { width: widths[i] - 8 });
    x += widths[i];
  });
  return y + rowH;
}

function estimateRowH(cols, widths) {
  const lineCount = cols.map((c, i) => Math.ceil(String(c).length / Math.max(1, widths[i] / 5.8)));
  return Math.max(Math.max(...lineCount, 1) * 10 + 8, 16);
}

function codeLine(text, y) {
  doc.rect(M, y, CW, 14).fill("#1E293B");
  doc.font("Courier").fontSize(7.5).fillColor("#94A3B8")
    .text(text, M + 6, y + 3, { width: CW - 12, lineBreak: false });
  return y + 15;
}

function codeBlock(lines, y) {
  const h = lines.length * 13 + 6;
  doc.rect(M, y, CW, h).fill("#1E293B").roundedRect(M, y, CW, h, 3).fill("#1E293B");
  lines.forEach((line, i) => {
    const indent = line.match(/^(\s+)/)?.[1]?.length ?? 0;
    const color = line.trim().startsWith("//") ? "#64748B"
                : line.includes(":") && !line.trim().startsWith("//") ? "#94A3B8"
                : "#CBD5E1";
    doc.font("Courier").fontSize(7.5).fillColor(color)
      .text(line, M + 6 + indent, y + 4 + i * 13, { width: CW - 12, lineBreak: false });
  });
  return y + h + 4;
}

function badge(text, x, y, bg = C.teal, fg = C.white) {
  const tw = doc.font("Helvetica-Bold").fontSize(7.5).widthOfString(text);
  doc.roundedRect(x, y - 1, tw + 10, 14, 3).fill(bg);
  doc.fillColor(fg).text(text, x + 5, y + 1);
  return x + tw + 16;
}

function card(title, body, x, y, w, bg = C.ltTeal, border = C.teal, titleColor = C.navy) {
  const lines = body.split("\n");
  const h = lines.length * 11 + 26;
  doc.roundedRect(x, y, w, h, 4).fill(bg).stroke(border);
  doc.rect(x, y, w, 18).fill(border);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.white).text(title, x + 6, y + 5, { width: w - 12 });
  lines.forEach((l, i) => {
    doc.font("Helvetica").fontSize(7.8).fillColor(titleColor).text("· " + l, x + 6, y + 22 + i * 11, { width: w - 12 });
  });
  return y + h + 4;
}

function phaseChip(num, name, color, x, y, w = 60) {
  doc.roundedRect(x, y, w, 36, 4).fill(color);
  doc.font("Helvetica-Bold").fontSize(14).fillColor("rgba(255,255,255,0.4)").text(num, x + 4, y + 2);
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(C.white).text(name, x + 4, y + 22, { width: w - 8 });
}

function arrowH(x1, x2, y) {
  doc.moveTo(x1, y).lineTo(x2 - 6, y).lineWidth(1).stroke(C.gray);
  doc.polygon([x2, y], [x2 - 6, y - 3], [x2 - 6, y + 3]).fill(C.gray);
}

// ── PAGE 1: COVER ─────────────────────────────────────────────────────────────
doc.rect(0, 0, PW, 200).fill(C.navy);
doc.rect(0, 200, PW, 5).fill(C.teal);
doc.rect(0, 205, PW, 5).fill(C.accent);

doc.font("Helvetica-Bold").fontSize(42).fillColor(C.white).text("ACTIMISE", M, 50, { tracking: 6 });
doc.font("Helvetica").fontSize(16).fillColor(C.accent).text("Process Intelligence Platform", M, 104);
doc.font("Helvetica").fontSize(11).fillColor(C.midGray).text("Full System Architecture & Developer Reference", M, 128);
doc.font("Helvetica").fontSize(9).fillColor(C.gray)
  .text(`Generated ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}   ·   12 pages   ·   Confidential`, M, 175);

let y = 224;

// Purpose box — height is calculated from content
const coverDesc =
  "This reference covers every layer of the Actimise platform: the PostgreSQL schema (all 50+ tables with " +
  "column-level detail), the Express API server (middleware stack, route logic, error handling), the React " +
  "frontend (routing, auth state, data fetching), the 8-phase engagement lifecycle from Discovery to Measure, " +
  "the AI integration pipeline, the email and notification system, the artefact release gating model, and " +
  "every key cross-cutting engineering decision with rationale.";
const coverDescLines = Math.ceil(coverDesc.length / Math.max(1, (CW - 28) / 5.2));
const coverBoxH = 22 + coverDescLines * 12 + 10;
doc.roundedRect(M, y, CW, coverBoxH, 4).fill(C.ltTeal).stroke(C.teal);
doc.font("Helvetica-Bold").fontSize(9).fillColor(C.navy).text("WHAT THIS DOCUMENT COVERS", M + 10, y + 8);
doc.font("Helvetica").fontSize(8.5).fillColor(C.muted)
  .text(coverDesc, M + 10, y + 22, { width: CW - 20, lineGap: 2 });
y += coverBoxH + 10;

y = sectionBanner("PLATFORM OVERVIEW", y);
y += 4;

y = prose(
  "Actimise is a multi-tenant SaaS platform that guides consulting teams and their clients through a structured, 8-phase process " +
  "improvement methodology — from initial process discovery through to benefit measurement. Two distinct UIs share the same codebase: " +
  "the Console (for internal Actimise consultants and admins) and the Portal (for client organisations). Both are served from one " +
  "React/Vite app and backed by a single Express API server. PostgreSQL is the single source of truth; all AI capabilities are " +
  "routed through OpenAI GPT-4o via Replit's managed integration proxy.", y
);
y += 6;

// Tech Stack in two columns
const stackLeft = [
  ["Runtime", "Node.js 24  ·  TypeScript 5.8"],
  ["Package manager", "pnpm 10  ·  Workspace monorepo"],
  ["Frontend", "React 19  ·  Vite 7  ·  Wouter (routing)"],
  ["UI library", "shadcn/ui  ·  Radix UI  ·  Tailwind CSS v4"],
  ["State management", "TanStack Query v5  ·  React Context"],
  ["Build (frontend)", "Vite 7 with HMR  ·  esbuild bundler"],
];
const stackRight = [
  ["Backend", "Express 5  ·  pino-http logging"],
  ["ORM / DB", "Drizzle ORM 0.45  ·  PostgreSQL (managed)"],
  ["Auth", "jsonwebtoken  ·  bcryptjs (12 rounds)"],
  ["AI", "OpenAI GPT-4o via Replit AI proxy"],
  ["Email", "Zoho SMTP via nodemailer"],
  ["Monitoring", "Sentry (errors + traces)"],
];
const halfCW = (CW - 8) / 2;

stackLeft.forEach(([k, v], i) => {
  const row_y = y + i * 16;
  doc.roundedRect(M, row_y, halfCW, 14, 2).fill(i % 2 === 0 ? C.ltGray : C.white).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(C.navy).text(k, M + 4, row_y + 3, { width: 90, lineBreak: false });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(v, M + 96, row_y + 3, { width: halfCW - 100, lineBreak: false });
});
stackRight.forEach(([k, v], i) => {
  const row_y = y + i * 16;
  const rx = M + halfCW + 8;
  doc.roundedRect(rx, row_y, halfCW, 14, 2).fill(i % 2 === 0 ? C.ltGray : C.white).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(C.navy).text(k, rx + 4, row_y + 3, { width: 80, lineBreak: false });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(v, rx + 86, row_y + 3, { width: halfCW - 90, lineBreak: false });
});
y += stackLeft.length * 16 + 10;

y = sectionBanner("MONOREPO STRUCTURE", y);
y += 6;

const packages = [
  { path: "artifacts/actimise/",        color: C.blue,   kind: "WEB",   desc: "React 19 + Vite 7 SPA. Serves both /console/* (consultants) and /portal/* (clients) from one build. Lazy-loads all phase pages. PORT=5173." },
  { path: "artifacts/api-server/",      color: C.teal,   kind: "API",   desc: "Express 5 REST API. All business logic, DB access, and AI calls live here. Binds PORT=8080. Compiled with esbuild (build.mjs)." },
  { path: "artifacts/mockup-sandbox/",  color: C.gray,   kind: "DEV",   desc: "Isolated Vite server for UI prototyping on the canvas. Binds PORT=8081. Not included in production." },
  { path: "lib/db/",                    color: C.navy,   kind: "LIB",   desc: "Drizzle ORM schema (50+ tables in /src/schema/), Drizzle migrations, and the shared db client (postgres.js driver)." },
  { path: "lib/api-spec/",              color: C.amber,  kind: "LIB",   desc: "OpenAPI 3.1 spec auto-generated from routes. Used as the contract between api-server and api-client-react." },
  { path: "lib/api-client-react/",      color: C.green,  kind: "LIB",   desc: "Auto-generated TanStack Query hooks for every API endpoint. Frontend imports from here instead of raw fetch." },
  { path: "lib/integrations/",          color: C.purple, kind: "LIB",   desc: "OpenAI client wrappers: integrations-openai-ai-server (used in api-server) and integrations-openai-ai-client (used in frontend SSE)." },
  { path: "scripts/",                   color: C.muted,  kind: "UTIL",  desc: "One-time setup scripts: db-setup.mjs (create tables), seed-demo.mjs (demo data), generate-architecture-pdf.mjs (this file)." },
];
packages.forEach((pkg, i) => {
  const rowH = 26;
  doc.rect(M, y, CW, rowH).fill(i % 2 === 0 ? C.ltGray : C.white).stroke(C.midGray);
  doc.rect(M, y, 4, rowH).fill(pkg.color);
  badge(pkg.kind, M + 10, y + 7, pkg.color);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.navy).text(pkg.path, M + 56, y + 4, { width: 140, lineBreak: false });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(pkg.desc, M + 200, y + 4, { width: CW - 206 });
  y += rowH;
});


// ── PAGE 2: REQUEST LIFECYCLE & MIDDLEWARE ────────────────────────────────────
y = maybeNewPage("Request Lifecycle & Middleware");

y = sectionBanner("HOW A REQUEST FLOWS THROUGH THE SYSTEM", y);
y += 8;

y = prose(
  "Every API request from the browser follows this path: (1) Replit's mTLS reverse proxy receives the HTTPS request and terminates TLS. " +
  "(2) The proxy inspects the URL path: /api/* is routed to port 8080 (Express), everything else to port 5173 (Vite). " +
  "(3) Express processes the request through its global middleware stack before reaching any route handler.", y
);
y += 8;

// Request flow diagram
const stages = [
  { label: "Browser", sub: "httpOnly cookie\ncredentials: include" },
  { label: "Replit\nProxy", sub: "mTLS termination\npath routing" },
  { label: "Express\nglobal MW", sub: "Sentry → pinoHttp\n→ security headers\n→ CORS → cookies\n→ JSON body" },
  { label: "Route\nHandler", sub: "requireAuth →\nrequireConsultant →\nrequireEngagementAccess\n→ business logic" },
  { label: "Drizzle\nORM", sub: "pg driver →\nPostgreSQL" },
];
const boxW = 90, boxH = 60, gap = (CW - stages.length * boxW) / (stages.length - 1);
stages.forEach((s, i) => {
  const bx = M + i * (boxW + gap);
  const by = y;
  doc.roundedRect(bx, by, boxW, boxH, 5).fill(C.ltTeal).stroke(C.teal);
  doc.rect(bx, by, boxW, 20).fill(C.teal);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.white).text(s.label, bx + 4, by + 4, { width: boxW - 8, align: "center" });
  doc.font("Helvetica").fontSize(6.8).fillColor(C.muted).text(s.sub, bx + 4, by + 24, { width: boxW - 8, align: "center" });
  if (i < stages.length - 1) arrowH(bx + boxW, bx + boxW + gap, by + boxH / 2);
});
y += boxH + 14;

y = sectionBanner("GLOBAL MIDDLEWARE STACK (app.ts — exact order)", y);
y += 6;

const mwStack = [
  ["1", "Sentry requestHandler", "Must be first. Attaches Sentry trace context to req. Captures unhandled route errors.", C.muted],
  ["2", "pinoHttp", "Structured JSON request logging. Serializes {id, method, url} on request and {statusCode} on response. Req IDs are monotonic counters.", C.blue],
  ["3", "Security headers", "Sets X-Content-Type-Options: nosniff, X-Frame-Options: DENY, X-XSS-Protection: 1; mode=block, Referrer-Policy: strict-origin-when-cross-origin, and a CSP that locks connect-src to self.", C.red],
  ["4", "CORS", "Development: allows all origins (Replit proxy changes Origin header unpredictably). Production: restricts to ALLOWED_ORIGINS env var (comma-separated). Always credentials: true.", C.orange],
  ["5", "cookieParser", "Parses Cookie header into req.cookies object. Required for requireAuth to read actimise_token.", C.purple],
  ["6", "express.json", "Parses application/json bodies. Default limit: 512 KB. Routes handling file uploads override this inline with a higher limit.", C.teal],
  ["7", "express.urlencoded", "Parses URL-encoded bodies (forms). Same 512 KB limit.", C.teal],
  ["8", "router", "Mounts all API routes under /api prefix. The router itself is a flat list of sub-routers (one per domain).", C.navy],
  ["9", "Sentry errorHandler", "Must come AFTER routes, BEFORE global error handler. Captures errors passed to next(err) with their request context.", C.muted],
  ["10", "Global error handler", "4-argument Express error handler. Logs 5xx errors to console + Sentry. Returns {error: message} JSON. Never leaks stack traces to clients.", C.red],
];
const mwW = [22, 140, CW - 22 - 140 - 60, 60];
y = tableHeader(["#", "Middleware", "What it does", "Layer"], mwW, y);
mwStack.forEach(([num, name, desc, color], i) => {
  const rowH = Math.ceil(desc.length / 75) * 11 + 10;
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, rowH).fill(bg).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.gray).text(num, M + 4, y + 4, { width: 18 });
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.navy).text(name, M + 26, y + 4, { width: 134 });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 166, y + 4, { width: CW - 170 - 60 });
  doc.roundedRect(PW - M - 58, y + 2, 52, 13, 3).fill(color);
  doc.font("Helvetica-Bold").fontSize(7).fillColor(C.white)
    .text(num <= "7" ? "Global" : num === "8" ? "Router" : "Error", PW - M - 54, y + 4, { width: 44, align: "center" });
  y += rowH;
});

y += 10;
y = sectionBanner("ENVIRONMENT VARIABLES", y);
y += 6;

const envVars = [
  ["DATABASE_URL", "REQUIRED", "PostgreSQL connection string (postgres://...). Crashes at startup in production if missing."],
  ["SESSION_SECRET", "REQUIRED", "32+ char random string for JWT signing. Uses weak hardcoded fallback in dev with a console warning."],
  ["ENCRYPTION_KEY", "REQUIRED", "AES-256 key for encrypting sensitive text fields. Checked at startup."],
  ["ZOHO_SMTP_USER / PASS", "OPTIONAL", "Zoho Mail credentials. Email delivery silently disabled if absent (invite links still work)."],
  ["SENTRY_DSN", "OPTIONAL", "Sentry project DSN. Error tracking disabled if absent."],
  ["APP_URL", "OPTIONAL", "Base URL for invite/reset email links. Falls back to REPLIT_DEV_DOMAIN in dev."],
  ["ALLOWED_ORIGINS", "PRODUCTION", "Comma-separated list of allowed CORS origins. Required in production; all origins allowed in dev."],
  ["PORT", "INTERNAL", "Port for API server. Defaults to 8080. Set by Replit workflow runner."],
];
const evW = [160, 80, CW - 240];
y = tableHeader(["Variable", "Required?", "Purpose"], evW, y);
envVars.forEach(([name, req, purpose], i) => {
  const rowH = estimateRowH([name, req, purpose], evW);
  if (y + rowH > PH - 30) { y = newPage("Request Lifecycle & Middleware (cont.)"); }
  const color = req === "REQUIRED" ? C.red : req === "PRODUCTION" ? C.amber : C.gray;
  const prevY = y;
  y = tableRow([name, req, purpose], evW, y, i);
  doc.roundedRect(M + evW[0] + 2, prevY + 3, 72, 13, 2).fill(color);
  doc.font("Helvetica-Bold").fontSize(7).fillColor(C.white)
    .text(req, M + evW[0] + 4, prevY + 5, { width: 68, align: "center" });
});


// ── PAGE 3: AUTHENTICATION DEEP DIVE ──────────────────────────────────────────
y = maybeNewPage("Authentication System");

y = sectionBanner("AUTHENTICATION SYSTEM — FULL DEEP DIVE", y);
y += 6;

y = subHeading("Login Flow", y);
y = prose(
  "① Client POSTs {email, password} to POST /api/auth/login through the loginLimiter (10 req / 15 min / IP, skips successful requests).\n" +
  "② Email is normalised (trim + toLowerCase). User row is fetched by email. If not found → 401 (same error as wrong password to prevent user enumeration).\n" +
  "③ bcryptjs.compare(password, user.passwordHash) — 12 bcrypt rounds. Timing is constant regardless of hit/miss.\n" +
  "④ On success: signToken() creates a JWT signed with SESSION_SECRET (HS256, 7-day expiry) containing {userId, role, email, name, tokenVersion}.\n" +
  "⑤ JWT is placed in an httpOnly cookie (actimise_token) — never returned in the response body. Cookie flags: path=/, maxAge=7d, secure=true (prod), sameSite=strict (prod) / lax (dev).\n" +
  "⑥ Response body contains only the user object (id, email, name, role, etc.) for UI hydration.", y
);
y += 8;

y = codeBlock([
  "// requireAuth (lib/auth.ts) — runs on every protected route",
  "const token = req.cookies?.actimise_token ?? req.headers.authorization?.slice(7);",
  "if (!token) return res.status(401).json({ error: 'Unauthorized' });",
  "const payload = jwt.verify(token, JWT_SECRET);  // throws if expired / tampered",
  "// DB check: compare tokenVersion in JWT vs live value in users table",
  "const [user] = await db.select({ tokenVersion: usersTable.tokenVersion })",
  "                        .from(usersTable).where(eq(usersTable.id, payload.userId));",
  "if (!user || user.tokenVersion !== payload.tokenVersion)",
  "  return res.status(401).json({ error: 'Token has been revoked' });",
  "req.user = payload;   // available to all downstream handlers",
], y);

y += 6;
y = subHeading("Token Revocation Strategy", y);
y = prose(
  "Actimise uses a tokenVersion counter instead of a token blocklist. The integer column users.tokenVersion is incremented " +
  "(SQL: tokenVersion = tokenVersion + 1) by incrementTokenVersion(userId) when:\n" +
  "  • User calls POST /api/auth/logout\n" +
  "  • Admin resets a user's password\n" +
  "  • User changes their own password\n" +
  "Any JWT carrying an older tokenVersion is rejected. This invalidates ALL sessions for a user at once (no per-device revocation) " +
  "which is acceptable for this platform — a compromised account needs full lockout. The DB lookup is a single indexed PK read " +
  "with negligible overhead.", y
);
y += 8;

y = subHeading("Role Hierarchy & Access Guards", y);

const roles = [
  { role: "actimise_admin",      color: C.red,    label: "Admin",       detail: "Full platform control. Bypasses all engagement access checks. Can create/delete any user, change roles, manage settings and disclaimers." },
  { role: "actimise_consultant", color: C.teal,   label: "Consultant",  detail: "Console access. Scoped to own engagements (leadConsultantId = their userId). Cannot create admin accounts. Cannot see other consultants' data." },
  { role: "client_owner",        color: C.blue,   label: "Client Owner",detail: "Portal access. Can view and interact with their engagement phases. Can raise issues, upload evidence, submit feedback. Must have engagement_access row." },
  { role: "client_viewer",       color: C.gray,   label: "Client Viewer",detail: "Portal access. Read-only — cannot raise issues, upload, or take actions. Must have engagement_access row." },
  { role: "client",              color: C.indigo, label: "Legacy Client",detail: "Treated identically to client_owner. Exists for backwards compatibility with early invitations." },
];
const roleW = [140, 80, CW - 220];
y = tableHeader(["Role value (JWT)", "Guard", "Capabilities"], roleW, y);
roles.forEach((roleObj, i) => {
  const { role, label, color, detail } = roleObj;
  const rowH = Math.ceil(detail.length / 65) * 10 + 12;
  if (y + rowH > PH - 30) { y = newPage("Authentication System (cont.)"); }
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, rowH).fill(bg).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(color).text(role, M + 4, y + 4, { width: 136 });
  doc.roundedRect(M + roleW[0] + 2, y + 3, 72, 13, 2).fill(color);
  doc.font("Helvetica-Bold").fontSize(7).fillColor(C.white).text(label, M + roleW[0] + 4, y + 5, { width: 68, align: "center" });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(detail, M + roleW[0] + roleW[1] + 4, y + 4, { width: roleW[2] - 8 });
  y += rowH;
});

y += 8;
if (y > PH - 140) { y = newPage("Authentication System (cont.)"); }
y = subHeading("requireEngagementAccess — IDOR Guard", y);
y = prose(
  "Any route that includes :engId in its path is protected by requireEngagementAccess after requireAuth.\n" +
  "• admins: next() immediately — no DB query.\n" +
  "• consultants: fetches engagementsTable WHERE id = engId → checks leadConsultantId === req.user.userId. 403 if mismatch.\n" +
  "• clients: fetches engagement_access WHERE engagementId = engId AND userId = req.user.userId. 403 if no row exists.\n" +
  "This prevents any authenticated user from reading another client's engagement data by guessing an integer ID.", y
);
y += 8;

if (y > PH - 160) { y = newPage("Authentication System (cont.)"); }
y = subHeading("Password Reset Flow (portal clients only)", y);
y = prose(
  "① Client submits POST /api/auth/forgot-password. Rate limited: 3 req/hour/IP.\n" +
  "② Server looks up the email. If found AND role is client/client_owner/client_viewer:\n" +
  "   – generates 32-byte crypto.randomBytes() hex token\n" +
  "   – stores {userId, token, expiresAt: now+24h} in password_reset_tokens\n" +
  "   – sends email via Zoho SMTP with URL: /portal/accept-invite?token=TOKEN&reset=1\n" +
  "③ Always returns same message regardless of whether email was found (prevents enumeration).\n" +
  "④ Token is single-use and expires after 24 hours.", y
);


// ── PAGE 4: DATABASE SCHEMA — CORE TABLES ────────────────────────────────────
y = maybeNewPage("Database Schema — Core Tables");

y = sectionBanner("DATABASE SCHEMA — ALL TABLES BY DOMAIN", y);
y += 4;
y = prose(
  "All tables live in the default public schema of a Replit-managed PostgreSQL instance. " +
  "Drizzle ORM (drizzle-orm/pg-core) defines the schema in lib/db/src/schema/. " +
  "The db client is a singleton postgres.js connection pool shared across all route handlers via @workspace/db.", y
);
y += 6;

y = subBanner("DOMAIN: Users, Organisations & Settings", y);
y += 4;

const coreTableDefs = [
  {
    name: "users",
    desc: "All platform users. One row per person regardless of role.",
    cols: [
      ["id", "serial PK", ""],
      ["email", "text NOT NULL UNIQUE", "Normalised to lowercase on write. Unique constraint — Drizzle wraps pg 23505 errors in err.cause.code."],
      ["name", "text NOT NULL", ""],
      ["passwordHash", "text NOT NULL", "bcrypt 12 rounds"],
      ["role", "text", "actimise_admin | actimise_consultant | client_owner | client_viewer | client"],
      ["organisationId", "int → organisations", "null for Actimise staff"],
      ["jobTitle", "text", ""],
      ["onboarded", "boolean DEFAULT false", "Portal welcome screen shown until true"],
      ["tokenVersion", "int DEFAULT 0", "Incremented on logout/password change. JWT must match."],
      ["flowMode", "text DEFAULT self_directed", "self_directed | guided — controls portal UX mode"],
    ]
  },
  {
    name: "organisations",
    desc: "Client companies. Each engagement belongs to one organisation.",
    cols: [
      ["id", "serial PK", ""],
      ["name", "text NOT NULL", ""],
      ["sector", "text", ""],
      ["country", "text", ""],
      ["size", "text", "e.g. '50-100 employees'"],
    ]
  },
  {
    name: "settings",
    desc: "Single-row platform configuration table (id=1 always). Covers AI models, SMTP, notifications, white-label branding.",
    cols: [
      ["platformName", "text", "Default: 'Actimise Process Intelligence'"],
      ["aiModelText", "text", "Default: gpt-5.2 — used for all text generation"],
      ["aiModelVision", "text", "Default: gpt-5.2 — used for image/screenshot analysis"],
      ["slackWebhookUrl", "text", "Optional Slack webhook for notifications"],
      ["hourlyRate", "numeric(10,2)", "For time-entry billing calculations"],
      ["nudgesEnabled / nudgeLoginEnabled / nudgeAnalysisEnabled / nudgePhaseStallEnabled", "boolean", "Granular control of staleness email nudges"],
      ["brandName / brandLogoUrl / brandPrimaryColour / brandAccentColour", "text", "White-label portal theming"],
      ["brandHideActimiseName", "boolean", "Hides 'Actimise' branding from portal when true"],
    ]
  },
];

coreTableDefs.forEach((tbl) => {
  if (y > PH - 200) { y = newPage("Database Schema — Core Tables (cont.)"); }
  doc.roundedRect(M, y, CW, 16, 2).fill(C.navy);
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.white).text(`TABLE: ${tbl.name}`, M + 6, y + 4);
  doc.font("Helvetica").fontSize(7.5).fillColor(C.accent).text(tbl.desc, M + 130, y + 5, { width: CW - 140 });
  y += 18;
  const colW = [130, 160, CW - 290];
  y = tableHeader(["Column", "Type / Constraint", "Notes"], colW, y, C.teal);
  tbl.cols.forEach(([col, type, notes], i) => {
    if (y > PH - 40) { y = newPage("Database Schema — Core Tables (cont.)"); }
    y = tableRow([col, type, notes], colW, y, i);
  });
  y += 6;
});

y = subBanner("DOMAIN: Engagements & Access Control", y);
y += 4;

const engTableDefs = [
  {
    name: "engagements",
    desc: "Central work unit. One engagement = one process improvement project for one client organisation.",
    cols: [
      ["id", "serial PK", ""],
      ["title", "text NOT NULL", "Short name shown in lists"],
      ["description", "text", "Longer context for the engagement"],
      ["status", "text DEFAULT active", "active | completed | on_hold | cancelled"],
      ["currentPhase", "int DEFAULT 1", "1–8. Drives which phase UI is shown."],
      ["organisationId", "int → organisations NOT NULL", "Which client org this engagement belongs to"],
      ["leadConsultantId", "int → users", "The consultant running this engagement. Used for data scoping."],
      ["clientCanAdvancePhase", "boolean DEFAULT false", "If true, portal client can click 'advance phase' themselves"],
      ["clientVisiblePhase", "int DEFAULT 1", "Highest phase visible to client regardless of currentPhase"],
      ["deliveryMode", "text DEFAULT standard", "standard | live — live mode enables auto-release of some artefacts"],
      ["autoReleaseEnabled", "boolean DEFAULT false", "Whether artefacts eligible for auto-release are released automatically"],
      ["parentEngagementId", "int → engagements", "For sub-engagements / workstreams"],
    ]
  },
  {
    name: "engagement_access",
    desc: "Many-to-many: which users can access which engagements. IDOR guard — every portal client request checks this.",
    cols: [
      ["engagementId", "int → engagements NOT NULL", ""],
      ["userId", "int → users NOT NULL", ""],
      ["role", "text NOT NULL", "The role in context of this engagement (client_owner, client_viewer)"],
    ]
  },
  {
    name: "engagement_presence",
    desc: "Real-time 'who is online' per engagement. Upserted on heartbeat. Used to show live user indicators in console.",
    cols: [
      ["engagementId + userId", "UNIQUE constraint", "One row per user per engagement"],
      ["userName", "text NOT NULL", "Denormalised for display speed"],
      ["currentPhase", "text", "Which phase tab the user currently has open"],
      ["lastSeen", "timestamp", "Updated every 30s by heartbeat"],
    ]
  },
  {
    name: "engagement_activity",
    desc: "Append-only audit log. One row per significant action (phase advance, artefact release, member added, etc.).",
    cols: [
      ["action", "text NOT NULL", "e.g. 'phase_advanced', 'artefact_released', 'member_added'"],
      ["detail", "text", "Human-readable detail string"],
      ["userId / userName", "int + text", "Who triggered the action"],
    ]
  },
  {
    name: "disclaimer_signatures",
    desc: "Legal audit trail. Stores who signed each disclaimer, when, from which IP, with what user agent.",
    cols: [
      ["disclaimerType", "text", "engagement | data_processing | confidentiality"],
      ["disclaimerVersion", "text DEFAULT 1.0", "Version of the disclaimer text at time of signing"],
      ["ipAddress / userAgent", "text", "Captured from req for legal evidence"],
      ["signedAt", "timestamp", ""],
    ]
  },
];

engTableDefs.forEach((tbl) => {
  if (y > PH - 180) { y = newPage("Database Schema — Engagements (cont.)"); }
  doc.roundedRect(M, y, CW, 16, 2).fill(C.navy);
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.white).text(`TABLE: ${tbl.name}`, M + 6, y + 4);
  doc.font("Helvetica").fontSize(7.5).fillColor(C.accent).text(tbl.desc, M + 170, y + 5, { width: CW - 180 });
  y += 18;
  const colW = [130, 160, CW - 290];
  y = tableHeader(["Column / Group", "Type / Constraint", "Notes"], colW, y, C.teal);
  tbl.cols.forEach(([col, type, notes], i) => {
    if (y > PH - 40) { y = newPage("Database Schema — Engagements (cont.)"); }
    y = tableRow([col, type, notes], colW, y, i);
  });
  y += 6;
});


// ── PAGE 5: DB SCHEMA — DISCOVERY & CAPTURE ───────────────────────────────────
y = maybeNewPage("Database Schema — Phases 1–2");

y = sectionBanner("PHASE 1: DISCOVERY — DATABASE TABLES", y);
y += 6;

y = prose(
  "Discovery is where the consultant runs an AI-facilitated chat session to understand the process being studied. " +
  "The tables below store the chat transcript, extracted context, identified stakeholders, and baseline metrics.", y
);
y += 6;

const discoveryTables = [
  {
    name: "discovery_sessions",
    cols: [["engagementId", "int → engagements"], ["status", "active | completed"], ["createdAt / updatedAt", "timestamps"]]
  },
  {
    name: "discovery_messages",
    cols: [["sessionId", "int → discovery_sessions"], ["role", "user | assistant | system"], ["content", "text — full message content"], ["createdAt", "timestamp"]]
  },
  {
    name: "client_context",
    cols: [
      ["engagementId", "UNIQUE → engagements"],
      ["businessDescription / sector / companySize / geography", "text — organisation background"],
      ["targetProcess / problemStatement", "text — what process and why"],
      ["systemsInUse / previousAttempts / constraints", "text"],
      ["successCriteria / painPoints / processObject / knownGaps", "text — outcomes and pain"],
    ]
  },
  {
    name: "stakeholders",
    cols: [
      ["name / role", "text NOT NULL"],
      ["influenceLevel / interestLevel", "high | medium | low"],
      ["stance", "champion | supportive | neutral | resistant | blocker"],
      ["engagementApproach", "text — how to manage this stakeholder"],
    ]
  },
  {
    name: "baseline_metrics",
    cols: [
      ["metricName", "text NOT NULL — e.g. 'Average cycle time'"],
      ["currentValue / unit", "text — e.g. '8.5', 'days'"],
      ["notes", "text"],
    ]
  },
  {
    name: "market_research",
    cols: [
      ["engagementId", "UNIQUE → engagements"],
      ["sectorBenchmarks / bestPractices", "text — AI-generated research"],
      ["regulatoryContext / technologyLandscape", "text"],
    ]
  },
];

discoveryTables.forEach((tbl) => {
  if (y > PH - 160) { y = newPage("Database Schema — Discovery (cont.)"); }
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.navy).text(`  ${tbl.name}`, M, y);
  y += 12;
  const colW = [160, CW - 160];
  tbl.cols.forEach(([col, desc], i) => {
    if (y > PH - 30) { y = newPage("Database Schema — Discovery (cont.)"); }
    const bg = i % 2 === 0 ? C.white : C.ltGray;
    doc.rect(M + 10, y, CW - 10, 14).fill(bg).stroke(C.midGray);
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor(C.teal).text(col, M + 14, y + 3, { width: 156, lineBreak: false });
    doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 174, y + 3, { width: CW - 180 });
    y += 14;
  });
  y += 6;
});

y = sectionBanner("PHASE 2: CAPTURE — DATABASE TABLES", y);
y += 6;

y = prose(
  "Capture is where evidence is collected. The process_context table stores the full process definition; process_steps stores " +
  "every mapped step with timing, quality, and BPMN metadata; evidence_sources links uploaded files to the engagement.", y
);
y += 6;

const captureTables = [
  {
    name: "process_context (also populated in Discovery)",
    cols: [
      ["processName / processDescription", "text — the process being studied"],
      ["caseObject / caseIdType", "text — e.g. 'invoice', 'invoice_id'"],
      ["processTrigger / endState / successOutcome", "text — boundaries of the process"],
      ["teamsInvolved / systemsInUse / rolesInvolved", "text — people and technology"],
      ["domainTemplate", "client_onboarding | complaint_handling | invoice_approval | support_ticket | recruitment | case_intake | custom"],
      ["scopeStatus", "not_scoped | partially_scoped | properly_scoped — computed readiness signal"],
      ["inScope / outOfScope / scopeBoundaries / evidenceGaps", "text — what is and isn't included"],
      ["complianceRequirements", "text — regulatory/control constraints"],
      ["captureStatus", "active | paused — controls whether capture sessions can be added"],
      ["missingRolesToInterview / missingSystemsToCapture / missingDocumentsToCollect", "text — gap tracking"],
    ]
  },
  {
    name: "process_steps — the core process graph",
    cols: [
      ["stepName / description", "text NOT NULL"],
      ["layer", "asis | tobe — same table stores both AS-IS and TO-BE steps"],
      ["stepClass", "manual | automated | decision | review"],
      ["stepType", "task | decision | start | end | subprocess"],
      ["handleTimeMinutes / waitTimeMinutes", "real — time measurements"],
      ["isBottleneck / isRework / isValueAdd / isAutomationCandidate", "boolean — quality flags"],
      ["ownerRole / swimlane / systemTool", "text — assignment metadata"],
      ["bpmnElementType", "text — BPMN 2.0 element type for export"],
      ["confidenceScore", "real 0–1 — AI confidence in this step being correct"],
      ["aiGenerated", "boolean — whether AI extracted vs manually entered"],
      ["evidenceSource", "walkthrough | screen_recording | manual_entry | imported | interview"],
      ["frequency", "always | often | sometimes | rarely | exceptional"],
      ["linkedStepId", "int → process_steps — cross-area step links"],
    ]
  },
  {
    name: "evidence_sources — uploaded files",
    cols: [
      ["type", "transcript | csv_event_log | recording | document | screenshot | sop_document"],
      ["uploadedByUserId", "int → users"],
      ["fileUrl / fileName / fileSizeBytes", "text / int — storage metadata"],
      ["status", "pending | processing | processed | failed"],
      ["extractedStepCount", "int — how many steps were extracted by AI"],
    ]
  },
  {
    name: "capture_sessions",
    cols: [
      ["name", "text NOT NULL — e.g. 'Walkthrough with Finance team'"],
      ["type", "audio | screen | manual | multi"],
      ["status", "pending | in_progress | completed"],
      ["processAreaFocus", "text — which part of the process this session covers"],
      ["recordedByUserId / recordedByName", "int + text"],
    ]
  },
];

captureTables.forEach((tbl) => {
  if (y > PH - 160) { y = newPage("Database Schema — Capture (cont.)"); }
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.navy).text(`  ${tbl.name}`, M, y);
  y += 12;
  const colW = [200, CW - 200];
  tbl.cols.forEach(([col, desc], i) => {
    if (y > PH - 30) { y = newPage("Database Schema — Capture (cont.)"); }
    const bg = i % 2 === 0 ? C.white : C.ltGray;
    doc.rect(M + 10, y, CW - 10, 14).fill(bg).stroke(C.midGray);
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor(C.teal).text(col, M + 14, y + 3, { width: 196, lineBreak: false });
    doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 218, y + 3, { width: CW - 224 });
    y += 14;
  });
  y += 6;
});


// ── PAGE 6: DB SCHEMA — ANALYSIS, DESIGN, PLAN ───────────────────────────────
y = maybeNewPage("Database Schema — Phases 3–5");

y = sectionBanner("PHASE 3: ANALYSIS — DATABASE TABLES", y);
y += 4;

const analysisTables = [
  {
    name: "analysis_results — one row per engagement (UNIQUE)",
    cols: [
      ["inefficiencyScore", "real — 0–100 overall inefficiency rating"],
      ["inefficiencyExplanation / keyObservations", "text — AI-generated narrative"],
      ["automationOpportunities / businessCaseEstimate", "text"],
      ["clientVsBenchmark", "text (JSON) — [{kpi, clientValue, benchmark, gap, interpretation}]"],
      ["totalCycleTimeMinutes / totalHandleTimeMinutes / totalWaitTimeMinutes", "real"],
      ["valueAddRatio / manualStepRatio", "real — 0.0–1.0"],
      ["bottleneckCount / reworkCount", "int"],
      ["isDraft", "boolean — consultant controls when clients can see this"],
    ]
  },
  {
    name: "root_causes — 5-Why chains",
    cols: [
      ["title / description", "text NOT NULL"],
      ["whyChain", "text — the 5-Why reasoning chain"],
      ["severity", "critical | high | medium | low"],
      ["confidenceLevel", "proven | likely | hypothesis"],
      ["category", "text — type of root cause"],
      ["impactedKpi / opportunitySize", "text"],
      ["symptomDescription", "text — observable symptom that led to this root cause"],
    ]
  },
  {
    name: "asis_snapshot — denormalised AS-IS process picture",
    cols: [
      ["executiveSummary", "text — 3–4 sentence plain-language summary"],
      ["executiveSteps", "jsonb — [{stage, label, notes}] — 8–12 items for high-level view"],
      ["processCharacteristics", "jsonb — {cycleTime, handoffs, touchpoints, automationLevel}"],
      ["keyDysfunctions", "jsonb — [{label, severity, description}] — top dysfunctions"],
      ["operationalSteps", "jsonb — full step array (enriched from process_steps)"],
      ["evidenceMatrix", "jsonb — [{stepId, label, evidenceStatus, confidence, sourceCount}]"],
      ["diagnosticHighlights", "jsonb — [{type, label, description, severity, linkedStepIds}]"],
      ["variantSummary", "text — narrative of trace variant landscape"],
    ]
  },
];

analysisTables.forEach((tbl) => {
  if (y > PH - 160) { y = newPage("Database Schema — Analysis (cont.)"); }
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.navy).text(`  ${tbl.name}`, M, y);
  y += 12;
  const colW = [200, CW - 200];
  tbl.cols.forEach(([col, desc], i) => {
    if (y > PH - 30) { y = newPage("Database Schema — Analysis (cont.)"); }
    const bg = i % 2 === 0 ? C.white : C.ltGray;
    doc.rect(M + 10, y, CW - 10, 14).fill(bg).stroke(C.midGray);
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor(C.teal).text(col, M + 14, y + 3, { width: 196, lineBreak: false });
    doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 218, y + 3, { width: CW - 224 });
    y += 14;
  });
  y += 8;
});

y = sectionBanner("PHASE 4: DESIGN — DATABASE TABLES", y);
y += 4;

const designTables = [
  ["recommendations", "One row per improvement recommendation. Links to root_cause. Has optionType (lean | practical | optimal), linkedRootCauseRationale, and full traceability JSONB fields (linkedEvidenceIds, linkedToBeStepIds, linkedSopIds)."],
  ["tech_recommendations", "Technology product suggestions. Links to root_cause. Tracks implementationComplexity, priceTier, isClientSelected."],
  ["tobe_iterations", "Each TO-BE process option (lean/practical/optimal). Contains the future-state process step list as JSONB and narrative description."],
  ["sop_documents", "Standard Operating Procedures for the TO-BE process. Full SOP content: trigger, inputs, procedure, decisionRules, qualityChecks, escalationPath. Has full traceability fields."],
  ["raci_matrix", "RACI chart for TO-BE process steps. One row per step: responsible, accountable, consulted, informed."],
  ["change_impacts", "Change management impact assessment. Identifies which roles/teams are affected and how."],
  ["market_intelligence", "Market intelligence gathered during design. Competitor practices, technology landscape insights."],
];
designTables.forEach(([name, desc], i) => {
  const h = Math.ceil(desc.length / 95) * 10 + 12;
  if (y + h > PH - 30) { y = newPage("Database Schema — Design tables (cont.)"); }
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, h).fill(bg).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.navy).text(name, M + 4, y + 4, { width: 130 });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 138, y + 4, { width: CW - 144 });
  y += h;
});

y += 8;
y = sectionBanner("PHASE 5: PLAN — DATABASE TABLES", y);
y += 4;

const planTables = [
  ["roadmap_items", "Implementation roadmap tasks. Each has phase (quick_wins | short_term | medium_term | long_term), owner, timeline, impactLevel, effortLevel, dependencies, status."],
  ["risks", "Risk register. likelihood (1–5) × impact (1–5) = riskScore. Has mitigationAction, owner, status (open | mitigated | closed)."],
  ["decisions", "Decision log. Records what was decided, rationale, alternativesConsidered, decisionMaker, relatedPhase."],
  ["success_metrics", "Pre-defined success criteria. metricName, currentValue, targetValue, unit, deadline."],
  ["plan_readiness", "AI-generated readiness assessment. readinessScore (0–100), dimensions (JSONB), preconditions (JSONB), quickWins (JSONB), stakeholderImpacts (JSONB)."],
];
planTables.forEach(([name, desc], i) => {
  const h = Math.ceil(desc.length / 95) * 10 + 12;
  if (y + h > PH - 30) { y = newPage("Database Schema — Plan tables (cont.)"); }
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, h).fill(bg).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.navy).text(name, M + 4, y + 4, { width: 130 });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 138, y + 4, { width: CW - 144 });
  y += h;
});


// ── PAGE 7: DB SCHEMA — ENABLE, IMPLEMENT, MEASURE, EVENT MINING ──────────────
y = maybeNewPage("Database Schema — Phases 6–8 & Event Mining");

y = sectionBanner("PHASE 6: ENABLE — DATABASE TABLES", y);
y += 4;

const enableTables = [
  ["sop_entries", "Standard Operating Procedures. Full content: trigger, requiredInputs, procedure, decisionRules, qualityChecks, approvalRules, exceptionHandling, escalationPath. Traceability JSONB fields link back to root_causes and recommendations."],
  ["governance_model", "One row per engagement (UNIQUE). Process ownership model: processOwner, reviewCadence, kpis, governanceStructure, escalationRoutes, day30/60/90Checkpoints."],
  ["training_materials", "Training content per role. type (quick_reference | video_script | workshop_guide | job_aid). Full content in text field. isDraft flag controls client visibility."],
];
enableTables.forEach(([name, desc], i) => {
  const h = Math.ceil(desc.length / 95) * 10 + 12;
  if (y + h > PH - 30) { y = newPage("Database Schema — Phases 6–8 (cont.)"); }
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, h).fill(bg).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.navy).text(name, M + 4, y + 4, { width: 130 });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 138, y + 4, { width: CW - 144 });
  y += h;
});

y += 8;
y = sectionBanner("PHASE 7: IMPLEMENT — DATABASE TABLES", y);
y += 4;

const implementTables = [
  ["issues (implement.ts)", "Implementation issue tracker. Links to roadmap_items. status (open | in_progress | resolved | closed). owner, description, createdAt/updatedAt."],
  ["client_issues (issues.ts)", "Portal-side issue tracker (separate from consultant issues). raisedByUserId + raisedByName, priority (high/medium/low), status (open | in_progress | resolved), resolution, resolvedAt."],
];
implementTables.forEach(([name, desc], i) => {
  const h = Math.ceil(desc.length / 95) * 10 + 12;
  if (y + h > PH - 30) { y = newPage("Database Schema — Phases 6–8 (cont.)"); }
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, h).fill(bg).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.navy).text(name, M + 4, y + 4, { width: 130 });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 138, y + 4, { width: CW - 144 });
  y += h;
});

y += 8;
y = sectionBanner("PHASE 8: MEASURE — DATABASE TABLES", y);
y += 4;

const measureTables = [
  ["post_impl_reviews", "Periodic check-ins. reviewPeriod (30-day | 60-day | 90-day | 6-month), reviewDate, actualMetrics, whatIsWorking/NotWorking, adjustmentsRequired, implementationFeedback."],
  ["roi_summary", "One row per engagement (UNIQUE). Financial ROI: costAvoided, timeSaved, implementationCost, engagementCost, roiPercentage. rootCauseResolutionSummary (JSONB) and full traceability JSONB fields."],
  ["measure_reports", "AI-generated narrative reports. isDraft flag. Multiple reports per engagement (append-only)."],
];
measureTables.forEach(([name, desc], i) => {
  const h = Math.ceil(desc.length / 95) * 10 + 12;
  if (y + h > PH - 30) { y = newPage("Database Schema — Phases 6–8 (cont.)"); }
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, h).fill(bg).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.navy).text(name, M + 4, y + 4, { width: 130 });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 138, y + 4, { width: CW - 144 });
  y += h;
});

y += 8;
y = sectionBanner("EVENT MINING — normalised_events, traces, variants", y);
y += 4;

y = prose(
  "When a client uploads a CSV event log (evidence_sources.type = 'csv_event_log'), the system runs an AI-powered " +
  "parsing pipeline that transforms raw log rows into a normalised event model and then clusters them into traces and variants.", y
);
y += 6;

const eventTables = [
  ["evidence_items", "Parsed individual events from any evidence source. caseId, activityName, resource, system, timestampStart/End, durationSeconds, eventStatus. Boolean flags: isRework, isException, isWaitState, isDecision. confidence + matchingStatus."],
  ["normalised_events", "Cleaned and classified events ready for analysis. Maps each event to a canonical process step (matchedStepId). Used as input to trace construction."],
  ["traces", "One complete case execution. caseId = real case ID from source data. pathType (main_path | exception_path | rework_loop | escalation_path | abandoned_path). sourceCoverage (0–1), confidence (high | medium | low). Aggregate stats: stepCount, reworkCount, exceptionCount, waitStateCount, decisionCount."],
  ["trace_step_instances", "Individual step instances within a trace. Links trace → normalised_event. stepName, durationSeconds, isRework, isException."],
  ["variants", "Clustered process variants. A variant is a group of traces that follow the same execution pattern. frequency (count), frequencyPercent, averageDurationSeconds, isMainPath (boolean), isDominantVariant."],
];
eventTables.forEach(([name, desc], i) => {
  const h = Math.ceil(desc.length / 95) * 10 + 12;
  if (y + h > PH - 30) { y = newPage("Database Schema — Event Mining (cont.)"); }
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, h).fill(bg).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.navy).text(name, M + 4, y + 4, { width: 130 });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 138, y + 4, { width: CW - 144 });
  y += h;
});

y += 8;
y = sectionBanner("CROSS-CUTTING TABLES", y);
y += 4;

const crossTables = [
  ["artefact_releases", "Visibility gating for every client-facing artefact. artefactType (analysis | root_cause | recommendation | sop | roadmap | etc.), status (draft | released | revoked), visibility (internal | client). Tracks who reviewed/released/revoked and when. UNIQUE(engagementId, artefactType, artefactId)."],
  ["invitations", "Invite tokens for new users. token UNIQUE, expiresAt, status (pending | accepted | expired). inviteType (client | consultant). flowMode controls portal UX on acceptance."],
  ["access_requests", "Portal 'Request Access' form submissions. Extended intake fields: sector, companySize, country, targetProcess, problemStatement, urgency, phone. source (intake_form | manual)."],
  ["phase_approvals", "Formal phase sign-off records. phase (int), approvedBy, approvedAt, approvalNote, ipAddress. Append-only audit trail."],
  ["password_reset_tokens", "Single-use password reset tokens. 32-byte crypto.randomBytes() hex. expiresAt = 24h. Used only for portal clients."],
  ["time_entries", "Consultant billable time. date (text YYYY-MM-DD), description, phase, billable (boolean). Rate calculation uses settings.hourlyRate."],
  ["usage_events", "Platform analytics. eventType, userRole, sessionId, metadata (JSONB). Append-only. Powers the console analytics dashboard."],
  ["staleness_nudges", "Deduplication log for email nudges. nudgeType (stale_login | analysis_ready | phase_stall), sentAt. Prevents re-sending within 14-day window."],
  ["benchmark_data", "Industry benchmark dataset. sector, processType, companySize → avgCycleTimeMinutes, avgHandleTimeMinutes, avgBottleneckCount, avgReworkCount, avgInefficiencyScore."],
  ["consultant_capacity", "Consultant weekly capacity and workload tracking. Used in team-capacity console page."],
  ["eval_runs / eval_results / eval_test_cases", "AI quality evaluation framework. Runs AI outputs through test cases and grades them. Used in the Eval console page for quality assurance."],
  ["shared_blueprints", "Public shareable process blueprints with a unique token. Access via /blueprint/:token (public, no auth)."],
];
crossTables.forEach(([name, desc], i) => {
  const h = Math.ceil(desc.length / 95) * 10 + 12;
  if (y + h > PH - 30) { y = newPage("Database Schema — Cross-cutting tables (cont.)"); }
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, h).fill(bg).stroke(C.midGray);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(C.navy).text(name, M + 4, y + 4, { width: 130 });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 138, y + 4, { width: CW - 144 });
  y += h;
});


// ── PAGE 8: API ARCHITECTURE ───────────────────────────────────────────────────
y = maybeNewPage("API Server Architecture");

y = sectionBanner("API SERVER — FULL ROUTE INVENTORY", y);
y += 4;

y = prose(
  "All routes are prefixed /api/ and registered in artifacts/api-server/src/routes/index.ts. " +
  "The flat import order matters: public and lightly-guarded routes (auth, invitations, setup-status) are registered " +
  "before routes that use router-level requireAuth, preventing the auth middleware from intercepting public endpoints.", y
);
y += 6;

const routeGroups = [
  {
    group: "Authentication", color: C.navy,
    routes: [
      ["POST /api/auth/login", "loginLimiter (10/15min) → no auth. Validates body with LoginBody Zod schema. bcrypt compare → JWT cookie.", "Public"],
      ["GET  /api/auth/me", "requireAuth. Returns fresh user row from DB.", "Auth"],
      ["POST /api/auth/logout", "requireAuth → incrementTokenVersion → clearCookie.", "Auth"],
      ["POST /api/auth/forgot-password", "forgotPasswordLimiter (3/hr). Portal clients only. Generates reset token, sends Zoho email.", "Public"],
    ]
  },
  {
    group: "Users", color: C.teal,
    routes: [
      ["GET  /api/users", "requireConsultant. Admins: all users. Consultants: only users in their engagements (scoped via JOIN on engagement_access + engagements).", "Consultant"],
      ["POST /api/users", "requireAdmin. Creates user with hashPassword. Catches pg 23505 via err.cause.code → 409.", "Admin"],
      ["GET  /api/users/:id", "requireConsultant. Returns single user. Consultant scope enforced.", "Consultant"],
      ["PATCH /api/users/:id", "requireAdmin or self. Validates fields. Catches duplicate email → 409. Can update flowMode, role (admin only).", "Admin/Self"],
      ["DELETE /api/users/:id", "requireAdmin. Prevents self-deletion. Deletes user row (cascade on FK tables).", "Admin"],
      ["POST /api/users/change-password", "requireAuth. Old password verified before new hash stored. Calls incrementTokenVersion.", "Auth"],
    ]
  },
  {
    group: "Organisations", color: C.blue,
    routes: [
      ["GET  /api/organisations", "requireConsultant. Admins: all. Consultants: only orgs with their engagements.", "Consultant"],
      ["POST /api/organisations", "requireConsultant. Creates org.", "Consultant"],
      ["GET/PATCH/DELETE /api/organisations/:id", "requireConsultant. Edit/delete scoped.", "Consultant"],
    ]
  },
  {
    group: "Engagements", color: C.indigo,
    routes: [
      ["GET  /api/engagements", "requireAuth. Role-aware: admins get all, consultants get their own, clients get their access list. Joins organisations + users. Includes subEngagementCount and accessUserCount.", "Auth"],
      ["POST /api/engagements", "requireConsultant. Creates engagement, sets leadConsultantId = caller. AI rate limit checked.", "Consultant"],
      ["GET  /api/engagements/:id", "requireAuth + requireEngagementAccess. Returns full engagement with access users.", "Auth+Access"],
      ["PATCH /api/engagements/:id", "requireConsultant + requireEngagementAccess. Handles phase advancement with email notifications and activity log entries.", "Consultant+Access"],
      ["POST /api/engagements/:id/advance-phase", "requireAuth (clients or consultants). Validates permissions, sends sendPhaseAdvancedNotification email, logs activity.", "Auth+Access"],
      ["POST /api/engagements/:id/access", "requireConsultant. Adds user to engagement_access.", "Consultant"],
      ["DELETE /api/engagements/:id/access/:userId", "requireConsultant. Removes access, optionally increments tokenVersion.", "Consultant"],
    ]
  },
  {
    group: "Phase Data Routes (one router per phase)", color: C.green,
    routes: [
      ["GET/POST/PATCH /api/discovery/:engId/*", "requireAuth + requireEngagementAccess. CRUD for discovery_sessions, discovery_messages, client_context, stakeholders, baseline_metrics.", "Auth+Access"],
      ["GET/POST/PATCH /api/capture/:engId/*", "requireAuth + requireEngagementAccess. CRUD for process_context, process_steps, evidence_sources, capture_sessions.", "Auth+Access"],
      ["GET/PATCH /api/analysis/:engId", "requireAuth + requireEngagementAccess. Returns analysis_results, root_causes, asis_snapshot. POST /generate triggers AI generation.", "Auth+Access"],
      ["GET/PATCH /api/design/:engId", "requireAuth + requireEngagementAccess. CRUD for recommendations, tech_recommendations, tobe_iterations, sop_documents, raci_matrix.", "Auth+Access"],
      ["GET/PATCH /api/plan/:engId", "requireAuth + requireEngagementAccess. CRUD for roadmap_items, risks, decisions, success_metrics, plan_readiness.", "Auth+Access"],
      ["GET/PATCH /api/enable/:engId", "requireAuth + requireEngagementAccess. CRUD for sop_entries, governance_model, training_materials.", "Auth+Access"],
      ["GET/PATCH /api/implement/:engId", "requireAuth + requireEngagementAccess. CRUD for issues (implement.ts), roadmap_items status updates.", "Auth+Access"],
      ["GET/PATCH /api/measure/:engId", "requireAuth + requireEngagementAccess. CRUD for post_impl_reviews, roi_summary, measure_reports.", "Auth+Access"],
    ]
  },
  {
    group: "AI & Streaming Routes", color: C.amber,
    routes: [
      ["POST /api/chat", "requireAuth. SSE endpoint (text/event-stream). Streams OpenAI completion token-by-token using AsyncGenerator. Used for discovery AI chat.", "Auth"],
      ["POST /api/assist/:engId", "requireAuth + requireEngagementAccess. AI suggestions based on engagement context. Returns JSON.", "Auth+Access"],
      ["POST /api/analysis/:engId/generate", "requireConsultant + requireEngagementAccess + AI rate limit. Fetches all engagement data, builds prompt, calls generateText(). Stores result in analysis_results.", "Consultant"],
      ["POST /api/design/:engId/generate", "requireConsultant. Generates recommendations, TO-BE options, RACI, SOPs in sequence. Each step calls generateText().", "Consultant"],
      ["GET /api/traces/:engId", "requireAuth + requireEngagementAccess. Returns traces + variants + normalised events for process mining view.", "Auth+Access"],
    ]
  },
  {
    group: "Platform & Admin", color: C.muted,
    routes: [
      ["GET /api/healthz", "Public. Returns {ok: true}. Used by Replit health checks.", "Public"],
      ["GET /api/setup-status", "Public. Checks if settings row exists + admin user exists. Frontend redirects to setup wizard if false.", "Public"],
      ["GET/PATCH /api/settings/brand", "GET public (for white-label). PATCH requireAdmin.", "Mixed"],
      ["GET/POST /api/invitations", "requireConsultant. POST creates invite, generates token, sends Zoho email.", "Consultant"],
      ["POST /api/intake", "Public. Portal 'Request Access' form. Creates access_requests row.", "Public"],
      ["GET/PATCH /api/disclaimers", "requireAuth. GET returns active disclaimers. POST /sign records signature with IP.", "Auth"],
      ["GET /api/search", "requireConsultant. Full-text search across engagements, organisations, process steps.", "Consultant"],
      ["GET /api/freshness/:engId", "requireConsultant. Returns staleness indicators per phase (last modified, last AI generation).", "Consultant"],
      ["GET /api/benchmarks", "requireConsultant. Returns benchmark_data filtered by sector/process type.", "Consultant"],
      ["GET /api/analytics/:engId", "requireConsultant. Returns usage_events aggregated for the engagement.", "Consultant"],
    ]
  },
];

routeGroups.forEach((group) => {
  if (y > PH - 160) { y = newPage("API Routes (cont.)"); }
  doc.rect(M, y, CW, 18).fill(group.color);
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.white).text(group.group, M + 6, y + 5);
  y += 20;
  const rW = [190, CW - 260, 62];
  group.routes.forEach(([route, desc, guard], i) => {
    if (y > PH - 120) { y = newPage("API Routes (cont.)"); }
    const lineCount = Math.ceil(desc.length / 60);
    const rowH = lineCount * 10 + 10;
    const bg = i % 2 === 0 ? C.white : C.ltGray;
    doc.rect(M, y, CW, rowH).fill(bg).stroke(C.midGray);
    doc.font("Courier").fontSize(7).fillColor(C.teal).text(route, M + 4, y + 4, { width: 186, lineBreak: false });
    doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 194, y + 4, { width: CW - 264 });
    const guardColor = guard === "Public" ? C.green : guard === "Admin" ? C.red : guard.includes("Access") ? C.blue : C.teal;
    doc.roundedRect(PW - M - 60, y + 2, 54, 13, 2).fill(guardColor);
    doc.font("Helvetica-Bold").fontSize(6.5).fillColor(C.white).text(guard, PW - M - 58, y + 4, { width: 50, align: "center" });
    y += rowH;
  });
  y += 4;
});


// ── PAGE 9: FRONTEND ARCHITECTURE ─────────────────────────────────────────────
y = maybeNewPage("Frontend Architecture");

y = sectionBanner("REACT APPLICATION — HOW IT'S STRUCTURED", y);
y += 6;

y = prose(
  "The entire frontend is a single Vite SPA. It serves both the Console (consultants) and Portal (clients) from one build. " +
  "The entry point is artifacts/actimise/src/main.tsx → App.tsx. Routing is handled by wouter (not react-router). " +
  "All phase pages are lazy-loaded via React.lazy() + Suspense to keep the initial bundle small.", y
);
y += 8;

y = subHeading("Provider Stack (App.tsx — outside-in order)", y);

const providers = [
  ["SetupGuard", "Checks GET /api/setup-status on mount. If setup not complete, renders setup wizard and blocks all other routes."],
  ["BrandProvider", "Fetches GET /api/settings/brand. Provides brandPrimaryColour, brandName, brandLogoUrl, etc. to all components via context."],
  ["QueryClientProvider", "TanStack Query client. staleTime: 30s, gcTime: 5min. All API data goes through here."],
  ["AuthProvider", "Hydrates user from /api/auth/me on mount. Stores user in useState + localStorage cache. Provides useAuth() hook."],
  ["GenerationProvider", "Tracks in-flight AI generation tasks. Prevents duplicate concurrent AI generations per engagement."],
  ["TooltipProvider", "Radix UI tooltip context. Must wrap the whole tree."],
  ["WouterRouter", "base={import.meta.env.BASE_URL} so all routes are relative to the Replit artifact path prefix."],
];
const pvW = [120, CW - 120];
y = tableHeader(["Provider", "Purpose"], pvW, y, C.teal);
providers.forEach(([p, d], i) => {
  const rowH = estimateRowH([p, d], pvW);
  if (y + rowH > PH - 30) { y = newPage("Frontend Architecture (cont.)"); }
  y = tableRow([p, d], pvW, y, i);
});

y += 10;
y = subHeading("Authentication Flow in the Frontend", y);
y = prose(
  "1. App mounts → AuthProvider fires fetch('BASE_URL/api/auth/me', {credentials:'include'}) once (hydratedRef guard prevents double-fire).\n" +
  "2. If 200: updates user state + localStorage cache. Sets hydrating=false.\n" +
  "3. If 401/403: clears localStorage cache, sets user=null. hydrating=false.\n" +
  "4. ProtectedRoute checks: if (hydrating) → show loading spinner. if (!user) → redirect to login. if (role not in allowedRoles) → redirect to appropriate login.\n" +
  "5. token in AuthContext is ALWAYS null — auth is cookie-only. apiFetch uses {credentials:'include'} on every request.\n" +
  "6. On logout: fire-and-forget POST /api/auth/logout, clear localStorage, set user=null immediately (no waiting for server).", y
);
y += 8;

const prCodeLines = [
  "// Simplified from src/components/ProtectedRoute.tsx",
  "function ProtectedRoute({ path, component: Comp, allowedRoles }) {",
  "  const { user, hydrating } = useAuth();",
  "  return (",
  "    <Route path={path}>{() => {",
  "      if (hydrating) return <LoadingSpinner />;",
  "      if (!user) return <Redirect to={isPortalPath ? '/portal/login' : '/console/login'} />;",
  "      if (!allowedRoles.includes(user.role)) return <Redirect to={...} />;",
  "      return <Comp />;",
  "    }}</Route>",
  "  );",
  "}",
];
if (y + prCodeLines.length * 13 + 24 > PH - 30) { y = newPage("Frontend Architecture (cont.)"); }
y = subHeading("ProtectedRoute Logic", y);
y = codeBlock(prCodeLines, y);

y += 6;
// Ensure we have room for the table header + first several rows
if (y > PH - 140) { y = newPage("Frontend Architecture (cont.)"); }
y = subHeading("Full Route Map", y);

const consoleRoutes = [
  ["/console/login", "ConsoleLogin", "Eager-loaded. No auth required.", "Public"],
  ["/console", "/console/dashboard", "ConsoleDashboard — engagement KPI overview, recent activity", "Consultant"],
  ["/console/engagements", "EngagementsPage", "List of all engagements with filters + status", "Consultant"],
  ["/console/engagements/new", "NewEngagementPage", "Multi-step wizard to create engagement + org", "Consultant"],
  ["/console/engagements/:id/discovery", "DiscoveryPage", "AI discovery chat + process context + stakeholders", "Consultant"],
  ["/console/engagements/:id/capture", "CapturePage", "Process step mapping, evidence upload, capture sessions", "Consultant"],
  ["/console/engagements/:id/analysis", "AnalysisPage", "AI analysis results, root causes, benchmarks", "Consultant"],
  ["/console/engagements/:id/design", "DesignPage", "Recommendations, TO-BE options, SOPs, RACI", "Consultant"],
  ["/console/engagements/:id/plan", "PlanPage", "Roadmap, risks, decisions, readiness assessment", "Consultant"],
  ["/console/engagements/:id/enable", "EnablePage", "SOP entries, governance model, training materials", "Consultant"],
  ["/console/engagements/:id/implement", "ImplementPage", "Issue tracker, milestone tracking", "Consultant"],
  ["/console/engagements/:id/measure", "MeasurePage", "ROI summary, post-impl reviews, measure reports", "Consultant"],
  ["/console/organisations", "OrganisationsPage", "Client org CRUD", "Consultant"],
  ["/console/users", "UsersPage", "User CRUD + invite + role management", "Admin+Consultant"],
  ["/console/issues", "IssuesPage", "Cross-engagement issue tracker", "Consultant"],
  ["/console/engagement-requests", "EngagementRequestsPage", "Approve/reject access_requests", "Consultant"],
  ["/console/time", "TimePage", "Billable time entry logging", "Consultant"],
  ["/console/team", "TeamPage", "Team directory and assignment view", "Admin"],
  ["/console/team/capacity", "TeamCapacityPage", "Consultant workload and capacity planning", "Admin"],
  ["/console/eval", "EvalPage", "AI quality evaluation dashboard", "Admin"],
  ["/console/search", "SearchPage", "Global full-text search", "Consultant"],
  ["/console/proposal", "ProposalPage", "Proposal builder for new clients", "Consultant"],
  ["/console/settings", "SettingsPage", "Platform config: AI, SMTP, branding, notifications", "Admin"],
  ["/console/disclaimers", "DisclaimersPage", "Legal disclaimer management", "Admin"],
];

const portalRoutes = [
  ["/portal/login", "PortalLogin", "Client login with 'Request Access' link", "Public"],
  ["/portal/accept-invite", "AcceptInvitePage", "Eager-loaded. Token-based invite acceptance + password set", "Public"],
  ["/portal/welcome", "PortalWelcomePage", "First-time onboarding walkthrough", "Client"],
  ["/portal", "PortalDashboard", "Client's engagement list and status", "Client"],
  ["/portal/engagement/:id/discovery", "PortalDiscoveryPage", "Participate in AI discovery session (read-only chat)", "Client"],
  ["/portal/engagement/:id/capture", "PortalCapturePage", "Upload evidence, view process steps", "Client"],
  ["/portal/engagement/:id/analysis", "PortalAnalysisPage", "View released analysis results and root causes", "Client"],
  ["/portal/engagement/:id/design", "PortalDesignPage", "Review and approve TO-BE design options", "Client"],
  ["/portal/engagement/:id/plan", "PortalPlanPage", "View implementation roadmap", "Client"],
  ["/portal/engagement/:id/enable", "PortalEnablePage", "Access training content and SOPs", "Client"],
  ["/portal/engagement/:id/implement", "PortalImplementPage", "Track implementation, raise issues", "Client"],
  ["/portal/engagement/:id/measure", "PortalMeasurePage", "View KPI results and benefit realisation", "Client"],
  ["/portal/engagement/:id/report", "PortalReportPage", "Download/view executive summary report", "Client"],
  ["/portal/engagement/:id/assist", "PortalAssistPage", "AI assistant for process guidance", "Client"],
  ["/portal/engagement/:id/automate", "PortalAutomatePage", "Automation opportunity explorer", "Client"],
  ["/portal/engagement/:id/ci", "PortalCIPage", "Continuous improvement tracker", "Client"],
  ["/blueprint/:token", "BlueprintViewPage", "Public process blueprint share (no auth)", "Public"],
];

const crW = [160, 120, CW - 320, 52];
y = tableHeader(["Path", "Component", "Description", "Guard"], crW, y, C.navy);
doc.font("Helvetica-Bold").fontSize(8).fillColor(C.teal).text("  CONSOLE", M, y + 3);
y += 14;
consoleRoutes.forEach(([path, comp, desc, guard], i) => {
  const rowH = Math.ceil(desc.length / 50) * 10 + 8;
  if (y + rowH > PH - 30) { y = newPage("Frontend Routes (cont.)"); }
  const guardColor = guard === "Public" ? C.green : guard === "Admin" ? C.red : guard.includes("Admin") ? C.orange : C.teal;
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, rowH).fill(bg).stroke(C.midGray);
  doc.font("Courier").fontSize(6.5).fillColor(C.navy).text(path, M + 4, y + 4, { width: 156, lineBreak: false });
  doc.font("Helvetica-Bold").fontSize(7).fillColor(C.teal).text(comp, M + 164, y + 4, { width: 116, lineBreak: false });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 284, y + 4, { width: CW - 340 });
  doc.roundedRect(PW - M - 50, y + 2, 44, 12, 2).fill(guardColor);
  doc.font("Helvetica-Bold").fontSize(6).fillColor(C.white).text(guard, PW - M - 48, y + 4, { width: 40, align: "center" });
  y += rowH;
});

if (y > PH - 160) { y = newPage("Frontend Routes — Portal"); }
doc.font("Helvetica-Bold").fontSize(8).fillColor(C.teal).text("  PORTAL", M, y + 3);
y += 14;
portalRoutes.forEach(([path, comp, desc, guard], i) => {
  const rowH = Math.ceil(desc.length / 50) * 10 + 8;
  if (y + rowH > PH - 30) { y = newPage("Frontend Routes — Portal (cont.)"); }
  const guardColor = guard === "Public" ? C.green : C.blue;
  const bg = i % 2 === 0 ? C.white : C.ltGray;
  doc.rect(M, y, CW, rowH).fill(bg).stroke(C.midGray);
  doc.font("Courier").fontSize(6.5).fillColor(C.navy).text(path, M + 4, y + 4, { width: 156, lineBreak: false });
  doc.font("Helvetica-Bold").fontSize(7).fillColor(C.teal).text(comp, M + 164, y + 4, { width: 116, lineBreak: false });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(desc, M + 284, y + 4, { width: CW - 340 });
  doc.roundedRect(PW - M - 50, y + 2, 44, 12, 2).fill(guardColor);
  doc.font("Helvetica-Bold").fontSize(6).fillColor(C.white).text(guard, PW - M - 48, y + 4, { width: 40, align: "center" });
  y += rowH;
});


// ── PAGE 10: AI, EMAIL & ARTEFACT RELEASE ─────────────────────────────────────
y = maybeNewPage("AI Integration, Email & Artefact Release System");

y = sectionBanner("AI INTEGRATION PIPELINE", y);
y += 6;

y = prose(
  "All AI calls are routed through Replit's managed OpenAI integration proxy (@workspace/integrations-openai-ai-server). " +
  "This means no OPENAI_API_KEY is needed in environment variables — Replit bills usage directly. " +
  "The integration is configured once and provides an openai client instance.", y
);
y += 6;

y = subHeading("Core AI Functions (lib/ai.ts)", y);

const aiFunctions = [
  ["generateText(systemPrompt, userPrompt, maxTokens=8192)", "Main workhorse. Calls openai.chat.completions.create() with model=gpt-5.2. Returns the raw text content of the first choice. Used for all narrative generation."],
  ["generateWithVision(systemPrompt, messages, maxTokens)", "Multi-turn vision-capable chat. messages can contain image_url content blocks for screenshot/diagram analysis."],
  ["stripCodeFences(raw)", "Strips ```json ... ``` wrappers from AI responses before JSON.parse(). Handles json/JSON/js/typescript fence labels."],
  ["extractJsonObject(raw)", "Calls stripCodeFences then regex-matches the first {...} block. Used when AI returns JSON wrapped in prose."],
  ["extractJsonArray(raw)", "Same but for [...] arrays. Prefers top-level array, falls back to first array found."],
];
const aiW = [200, CW - 200];
y = tableHeader(["Function signature", "What it does"], aiW, y, C.teal);
aiFunctions.forEach(([fn, desc], i) => {
  const rowH = estimateRowH([fn, desc], aiW);
  if (y + rowH > PH - 30) { y = newPage("AI Integration (cont.)"); }
  y = tableRow([fn, desc], aiW, y, i);
});

y += 8;
y = subHeading("Where AI Is Used (by phase)", y);

const aiUsage = [
  ["Discovery", "POST /api/chat (SSE stream)", "Real-time discovery chat. Each user message → OpenAI streaming completion → token-by-token SSE response to browser. Builds conversation context from full discovery_messages history."],
  ["Capture", "POST /api/capture/:engId/extract", "AI parses uploaded transcripts/docs into process_steps. Large text bodies → generateText → JSON array of step objects → bulk insert."],
  ["Analysis", "POST /api/analysis/:engId/generate", "Most complex AI call. Fetches all process_steps, evidence_sources, client_context. Builds multi-part prompt. Calls generateText() 3 times (analysis_results, root_causes, asis_snapshot). Stores all."],
  ["Design", "POST /api/design/:engId/generate", "Sequential: (1) generateText → recommendations JSON, (2) generateText → tobe_iterations JSON, (3) generateText → sop_documents JSON, (4) generateText → raci_matrix JSON."],
  ["Plan", "POST /api/plan/:engId/generate", "Generates roadmap_items, risks, success_metrics, plan_readiness from analysis + design context."],
  ["Enable", "POST /api/enable/:engId/generate", "Generates sop_entries, governance_model, training_materials per role."],
  ["Measure", "POST /api/measure/:engId/generate", "Generates measure_report narrative from post_impl_reviews + roi_summary."],
  ["Cross-phase", "POST /api/assist/:engId", "AI assistant. Takes free-text question + engagement context → generateText → returns structured suggestions."],
  ["Quality", "POST /api/eval/:engId/run", "Runs AI outputs through eval_test_cases. Grades responses. Stores in eval_runs/eval_results."],
];
const auW = [55, 145, CW - 200];
y = tableHeader(["Phase", "Route", "AI logic"], auW, y, C.navy);
aiUsage.forEach(([phase, route, desc], i) => {
  const rowH = estimateRowH([phase, route, desc], auW);
  if (y + rowH > PH - 30) { y = newPage("AI Integration (cont.)"); }
  y = tableRow([phase, route, desc], auW, y, i);
});

y += 8;
y = subHeading("AI Rate Limiting (lib/ai-rate-limit.ts)", y);
y = prose(
  "checkAiRateLimit(userId, engagementId) is called before any expensive AI generation route. " +
  "It checks usage_events to count AI calls within the past hour. If over limit, throws 429. " +
  "Limits are configurable per plan tier. This prevents runaway costs from repeated generate calls.", y
);

y += 10;
if (y > PH - 200) { y = newPage("Email & Artefact System"); }
y = sectionBanner("EMAIL SYSTEM (Zoho SMTP via nodemailer)", y);
y += 6;

const emailTypes = [
  ["Invitation email", "Sent when consultant creates an invitation. Contains invite link with token. URL format: APP_URL/portal/accept-invite?token=TOKEN"],
  ["Password reset email", "Sent to portal clients only. Contains reset link with 24h token. Same URL format with &reset=1 suffix."],
  ["Phase advanced notification", "Sent to all engagement_access users when currentPhase increments. Brief, branded email with portal link."],
  ["Engagement complete notification", "Sent when status changes to 'completed'. Summary of what was achieved."],
  ["Stale login nudge", "Sent to client users who haven't logged in for 14+ days. Includes portal link. Deduped via staleness_nudges table (14-day window)."],
  ["Analysis ready nudge", "Sent to client users when analysis was generated 7+ days ago. Encourages them to view findings."],
  ["Phase stall nudge", "Sent when an engagement hasn't advanced phases in 21+ days. Prompts client to re-engage."],
  ["New intake notification", "Sent to admin when a new access_request is submitted via the public intake form."],
];
const emW = [160, CW - 160];
y = tableHeader(["Email type", "When sent & what it contains"], emW, y, C.teal);
emailTypes.forEach(([type, desc], i) => {
  const rowH = estimateRowH([type, desc], emW);
  if (y + rowH > PH - 30) { y = newPage("Email System (cont.)"); }
  y = tableRow([type, desc], emW, y, i);
});

y += 8;
y = subHeading("SMTP Configuration", y);
y = prose(
  "Transport: Zoho SMTP (smtp.zoho.eu:465, TLS). Credentials: ZOHO_SMTP_USER + ZOHO_SMTP_PASS env vars. " +
  "If absent, transporter = null and all sendMail() calls silently return false — the platform functions normally, invites work via link, but no emails are delivered. " +
  "verifySmtpConnection() is called 10 minutes after startup to log connection status. " +
  "From address: EMAIL_FROM env var or fallback 'Actimise <{ZOHO_USER}>'. " +
  "Staleness check scheduler starts 10 minutes after server boot and runs every 24 hours thereafter.", y
);

y += 10;
y = sectionBanner("ARTEFACT RELEASE GATING SYSTEM", y);
y += 6;

y = prose(
  "Every piece of content that a client can see goes through the artefact release system. " +
  "This prevents clients from seeing half-finished AI outputs or unreviewed analysis. " +
  "The artefact_releases table is the source of truth; the legacy isDraft boolean on content tables is a fallback.", y
);
y += 6;

const artTypes = [
  ["Requires consultant review before release (requiresReview: true)", "analysis_result | root_cause | asis_snapshot | recommendation | tobe_iteration | sop_document | sop_entry | governance | roadmap | training_material | raci | change_impact | market_intelligence"],
  ["Can auto-release in live delivery mode (autoReleaseEligible: true)", "implementation_log | roi_summary | measure_report | phase_activity"],
];
artTypes.forEach(([label, types], i) => {
  const h = 36;
  if (y + h > PH - 30) { y = newPage("Artefact Release Gating (cont.)"); }
  const bg = i === 0 ? C.ltRed : C.ltGreen;
  const border = i === 0 ? C.red : C.green;
  doc.roundedRect(M, y, CW, h, 4).fill(bg).stroke(border);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(i === 0 ? C.red : C.green).text(label, M + 8, y + 6, { width: CW - 16 });
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(types, M + 8, y + 18, { width: CW - 16 });
  y += h + 4;
});

y += 4;
const artCodeLines = [
  "// isClientVisible() — called on every portal data fetch",
  "function isClientVisible(legacyIsDraft, release) {",
  "  if (release) {",
  "    return release.visibility === 'client' || release.status === 'released';",
  "  }",
  "  return legacyIsDraft === false;  // fallback for older content",
  "}",
  "",
  "// shouldAutoRelease() — checked when deliveryMode === 'live' && autoReleaseEnabled",
  "function shouldAutoRelease(artefactType, release, deliveryMode, autoReleaseEnabled) {",
  "  if (deliveryMode !== 'live' || !autoReleaseEnabled) return false;",
  "  if (release?.overrideAutoRelease) return false;",
  "  return AUTO_RELEASE_ELIGIBLE_TYPES.has(artefactType);",
  "}",
];
if (y + artCodeLines.length * 13 + 6 > PH - 30) { y = newPage("Artefact Release Gating (cont.)"); }
y = codeBlock(artCodeLines, y);


// ── PAGE 11: CROSS-CUTTING & ENGINEERING DECISIONS ────────────────────────────
y = maybeNewPage("Cross-Cutting Concerns & Engineering Decisions");

y = sectionBanner("DATA SCOPING — PREVENTING CROSS-TENANT LEAKS", y);
y += 6;

y = subHeading("Consultant Scoping Pattern (GET/PATCH /api/users)", y);
y = codeBlock([
  "// Consultants can only see users in their own engagements",
  "// Pattern applied to GET /api/users, PATCH /api/users/:id",
  "if (user.role === 'actimise_consultant') {",
  "  const myEngIds = await db.select({ id: engagementsTable.id })",
  "    .from(engagementsTable)",
  "    .where(eq(engagementsTable.leadConsultantId, user.userId));",
  "  const accessibleUserIds = await db",
  "    .selectDistinct({ userId: engagementAccessTable.userId })",
  "    .from(engagementAccessTable)",
  "    .where(inArray(engagementAccessTable.engagementId, myEngIds.map(e => e.id)));",
  "  // Also include users invited by this consultant",
  "  const invitedUserIds = await db.select({ email: invitationsTable.email })",
  "    .from(invitationsTable)",
  "    .where(eq(invitationsTable.invitedByUserId, user.userId));",
  "  // Combine and filter",
  "}",
], y);

y += 6;
y = subHeading("IDOR Prevention (requireEngagementAccess)", y);
y = prose(
  "Every route that includes :engId is wrapped with requireEngagementAccess after requireAuth. " +
  "Three distinct code paths based on role: admin bypasses all checks, consultant checks leadConsultantId, " +
  "client checks engagement_access table. This prevents integer ID guessing attacks where a client tries /api/analysis/999 " +
  "for an engagement they're not part of.", y
);

y += 10;
y = sectionBanner("DRIZZLE ORM QUIRKS — CRITICAL PATTERNS", y);
y += 6;

y = prose("Drizzle ORM wraps pg driver errors in its own Error objects. The PostgreSQL error code (e.g. 23505 for unique violation) is NOT in err.code — it's in err.cause.code.", y);
y += 4;

y = codeBlock([
  "// ❌ WRONG — err.code is undefined when Drizzle wraps pg errors",
  "} catch (err) {",
  "  if (err.code === '23505') { /* never executes */ }",
  "}",
  "",
  "// ✅ CORRECT — check both locations",
  "} catch (err: any) {",
  "  const pgCode = err.code ?? err.cause?.code;",
  "  if (pgCode === '23505') {",
  "    return res.status(409).json({ error: 'A user with this email already exists' });",
  "  }",
  "  throw err;  // re-throw unknown errors to global handler",
  "}",
], y);

y += 8;
y = sectionBanner("KEY ENGINEERING DECISIONS", y);
y += 6;

const decisions = [
  {
    title: "httpOnly JWT Cookie Auth (not localStorage)",
    why: "JWT in localStorage is readable by any JavaScript on the page, making it vulnerable to XSS attacks that steal tokens.",
    how: "Login sets actimise_token as httpOnly cookie. JavaScript cannot read it at all. apiFetch always sends credentials:'include'. token in AuthContext is always null by design.",
    tradeoff: "CSRF protection needed. Mitigated by SameSite=Strict (prod) and SameSite=Lax (dev). JSON Content-Type check prevents form-based CSRF.",
    impact: "HIGH — Security-critical decision that affects all 50+ API routes.",
  },
  {
    title: "tokenVersion Counter for Session Revocation",
    why: "Stateless JWTs can't be invalidated without a server-side blocklist. Redis blocklist adds operational complexity and a cache invalidation problem.",
    how: "Integer column on users table. incrementTokenVersion(userId) runs on logout, password change, and admin revocation. requireAuth adds one indexed PK lookup per request.",
    tradeoff: "All sessions invalidated at once — no per-device revocation. 1 extra DB query per request (single index lookup ~0.1ms).",
    impact: "MEDIUM — Adds one DB round-trip per authenticated request. Acceptable at current scale.",
  },
  {
    title: "Drizzle err.cause.code Pattern",
    why: "Drizzle ORM wraps pg driver errors. Without knowing about err.cause.code, all unique constraint violations return 500 instead of 409.",
    how: "Every INSERT/UPDATE catch block uses: const pgCode = err.code ?? err.cause?.code. Applied to users (POST + PATCH), invitations, organisations.",
    tradeoff: "Must be applied consistently to every route that writes to a table with unique constraints. Easy to miss on new routes.",
    impact: "MEDIUM — Without this, duplicate email attempts return 500. With it, they return 409 with a useful message.",
  },
  {
    title: "Artefact Release Gating (not just isDraft)",
    why: "A simple isDraft boolean on each content table doesn't give consultants fine-grained control: review workflow, revocation, visibility auditing, and auto-release policies.",
    how: "artefact_releases table with status (draft/released/revoked), visibility (internal/client), requiresReview, autoReleaseEligible, and full reviewer audit trail. isClientVisible() checks release record first, falls back to isDraft.",
    tradeoff: "Every portal data fetch requires an additional JOIN or lookup on artefact_releases. Query complexity increases.",
    impact: "HIGH — Core business requirement. Clients must not see unreviewed AI outputs.",
  },
  {
    title: "Vite Proxy vs Replit Direct Routing",
    why: "In development, the frontend (port 5173) and API (port 8080) are separate processes. Vite normally proxies /api/* in dev, but Replit's infrastructure routes /api/* to the registered api artifact directly.",
    how: "No Vite proxy configuration. The api-server artifact is registered as kind:'api' in the workspace, causing Replit to route /api/* to port 8080 regardless of which port the frontend is on.",
    tradeoff: "Dev and prod routing are identical (both go via Replit proxy). No dev/prod drift. But curl tests must target port 8080 directly; the browser must go via the proxy domain.",
    impact: "LOW — Operational knowledge required when debugging. No code impact.",
  },
  {
    title: "Single-Row Settings Table",
    why: "Platform configuration (AI models, branding, SMTP settings, notification toggles) needs to be editable at runtime without env var changes or redeploys.",
    how: "settings table always has exactly one row (id=1). PATCH /api/settings/* updates this row. Frontend caches brand settings via BrandProvider. GET /api/settings/brand is public for white-label theming.",
    tradeoff: "No settings history/audit trail. Single row creates a global lock under high write concurrency (not a concern at SaaS scale).",
    impact: "LOW — Clean solution for a single-tenant-per-deployment architecture.",
  },
  {
    title: "Lazy Loading All Phase Pages",
    why: "Each phase page (Discovery, Capture, Analysis, etc.) can be 2,000–8,000 lines of compiled JSX. Loading all upfront would create a 10MB+ initial bundle.",
    how: "All non-login pages use React.lazy(() => import('@/pages/...')). App.tsx wraps the router in <Suspense fallback={<LoadingState/>}>. Login pages (ConsoleLogin, PortalLogin, AcceptInvitePage) are loaded eagerly to avoid flash.",
    tradeoff: "Route transitions show a loading spinner on first visit to each phase page. Subsequent visits are instant (module cached). Code splitting per route.",
    impact: "MEDIUM — Critical for performance. Without it initial load would be 5–10x slower.",
  },
  {
    title: "Staleness Nudge Scheduler (not a cron job)",
    why: "Replit-managed hosting doesn't support traditional cron. A separate cron service adds operational complexity.",
    how: "setTimeout for 10-minute initial delay after server boot, then setInterval every 24 hours. runStalenessCheck() is async and wrapped in try/catch so failures don't crash the scheduler. Logged with pino.",
    tradeoff: "Nudges reset if server restarts (max 10-min delay before next check). Not a concern for a once-daily check.",
    impact: "LOW — Works reliably for daily nudge cadence. Would need replacement if nudge frequency increased to < 1 hour.",
  },
];

decisions.forEach((d) => {
  if (y > PH - 180) { y = newPage("Engineering Decisions (cont.)"); }
  const h = 80;
  doc.roundedRect(M, y, CW, h, 4).fill(C.ltGray).stroke(C.midGray);
  doc.rect(M, y, 4, h).fill(C.teal);
  doc.font("Helvetica-Bold").fontSize(9.5).fillColor(C.navy).text(d.title, M + 10, y + 6, { width: CW - 20 });

  const impactColor = d.impact.startsWith("HIGH") ? C.red : d.impact.startsWith("MEDIUM") ? C.amber : C.green;
  const impactText = d.impact.split(" — ")[0];
  badge(impactText, PW - M - 60, y + 5, impactColor);

  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(C.red).text("WHY: ", M + 10, y + 22);
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(d.why, M + 38, y + 22, { width: CW - 50 });

  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(C.green).text("HOW: ", M + 10, y + 38);
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(d.how, M + 38, y + 38, { width: CW - 50 });

  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(C.amber).text("TRADEOFF: ", M + 10, y + 54);
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(d.tradeoff, M + 70, y + 54, { width: CW - 82 });

  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(impactColor).text("IMPACT: ", M + 10, y + 68);
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(d.impact.split(" — ").slice(1).join(" — "), M + 55, y + 68, { width: CW - 67 });

  y += h + 6;
});


// ── PAGE 12: ENGAGEMENT LIFECYCLE & COMPLETE SCHEMA MAP ───────────────────────
y = maybeNewPage("Engagement Lifecycle & Schema Relationship Map");

y = sectionBanner("THE 8-PHASE ENGAGEMENT LIFECYCLE — END TO END", y);
y += 8;

// Phase chips
const phaseData = [
  { n: "1", name: "Discovery", color: "#6366F1", tables: "discovery_sessions\ndiscovery_messages\nclient_context\nstakeholders\nbaseline_metrics\nmarket_research" },
  { n: "2", name: "Capture", color: "#EC4899", tables: "process_context\ncapture_sessions\nprocess_steps\nevidence_sources\nevidence_conflicts\ncanonical_steps" },
  { n: "3", name: "Analysis", color: "#F59E0B", tables: "analysis_results\nroot_causes\nasis_snapshot\nnormalised_events\ntraces / variants" },
  { n: "4", name: "Design", color: "#10B981", tables: "recommendations\ntech_recommendations\ntobe_iterations\nsop_documents\nraci_matrix\nchange_impacts" },
  { n: "5", name: "Plan", color: "#3B82F6", tables: "roadmap_items\nrisks / decisions\nsuccess_metrics\nplan_readiness" },
  { n: "6", name: "Enable", color: "#8B5CF6", tables: "sop_entries\ngovernance_model\ntraining_materials" },
  { n: "7", name: "Implement", color: "#EF4444", tables: "issues\nclient_issues" },
  { n: "8", name: "Measure", color: "#059669", tables: "post_impl_reviews\nroi_summary\nmeasure_reports" },
];

const chipW = CW / 4;
const chipH = 80;
phaseData.forEach((p, i) => {
  const col = i % 4;
  const row = Math.floor(i / 4);
  const px = M + col * chipW;
  const py = y + row * (chipH + 4);
  doc.roundedRect(px + 2, py, chipW - 4, chipH, 4).fill(p.color);
  doc.font("Helvetica-Bold").fontSize(18).fillColor("rgba(255,255,255,0.25)").text(p.n, px + 6, py + 4);
  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.white).text(p.name, px + 6, py + 24, { width: chipW - 12 });
  doc.font("Helvetica").fontSize(6.5).fillColor("rgba(255,255,255,0.85)").text(p.tables, px + 6, py + 38, { width: chipW - 12 });
});
y += 2 * (chipH + 4) + 12;

y = subHeading("Phase Advancement Rules", y);
y = prose(
  "currentPhase on the engagements table is the gating mechanism. Each portal phase page checks: if phase > clientVisiblePhase → show 'Coming soon' message.\n\n" +
  "Advancement can happen via:\n" +
  "  • Consultant: PATCH /api/engagements/:id with {currentPhase: N+1} (always allowed for consultants leading the engagement)\n" +
  "  • Client (if clientCanAdvancePhase=true): POST /api/engagements/:id/advance-phase (restricted — validates the flag)\n\n" +
  "On advance: (1) activity log entry added, (2) sendPhaseAdvancedNotification email sent to all engagement members, " +
  "(3) if phase=8 and status='completed': sendEngagementCompleteNotification sent.\n\n" +
  "clientVisiblePhase can be set independently to give clients early access to upcoming phases before the consultant formally advances.", y
);
y += 8;

y = sectionBanner("FULL TABLE RELATIONSHIP MAP (text form)", y);
y += 4;

y = prose(
  "organisations (1) ──────< engagements (N)\n" +
  "users (1) ─────────────< engagements.leadConsultantId\n" +
  "engagements (1) ────────< engagement_access (N) >──── users\n" +
  "engagements (1) ────────< engagement_presence (N) >── users\n" +
  "engagements (1) ────────< engagement_activity (N) >── users\n" +
  "engagements (1) ────────< disclaimer_signatures (N) > users\n" +
  "engagements (1) ── (1) discovery_sessions ── (N) discovery_messages\n" +
  "engagements (1) ── (1) client_context, process_context, analysis_results, asis_snapshot, roi_summary, governance_model, market_research\n" +
  "engagements (1) ────────< process_steps (N)  [layer: asis | tobe]\n" +
  "engagements (1) ────────< capture_sessions (N) ──< capture_data_sources\n" +
  "engagements (1) ────────< evidence_sources (N)\n" +
  "engagements (1) ────────< root_causes (N)\n" +
  "engagements (1) ────────< recommendations (N) >──── root_causes\n" +
  "engagements (1) ────────< sop_documents / sop_entries (N)\n" +
  "engagements (1) ────────< roadmap_items (N) ──< issues (implement)\n" +
  "engagements (1) ────────< normalised_events (N) ──< traces ──< trace_step_instances\n" +
  "engagements (1) ────────< variants (N) [FK: traces.variantId]\n" +
  "engagements (1) ────────< artefact_releases (N)  [UNIQUE: engId+type+artefactId]\n" +
  "engagements (1) ────────< time_entries, usage_events, staleness_nudges, phase_approvals\n" +
  "users (1) ──────────────< invitations (N) [token UNIQUE]\n" +
  "users (1) ──────────────< password_reset_tokens (N)\n" +
  "users (1) ── (1) settings [global singleton, id=1]", y,
  { lineGap: 3, font: "Courier", fontSize: 7 }
);

doc.font("Courier").fontSize(7);
y = doc.y + 10;

if (y > PH - 220) { y = newPage("Quick Reference"); }
y = sectionBanner("QUICK REFERENCE — ADMIN CREDENTIALS (development)", y, C.red);
y += 6;
y = kv("Admin email", "admin@actimise.co.uk", y);
y = kv("Admin password", "MCU36--T0JQTyS5E", y);
y = kv("Demo consultant", "fhtfc7@gmail.com / actimise2024", y);
y = kv("Demo client", "client@demo.com / client2024", y);
y = kv("API server port", "8080 (via Start application workflow — do NOT start api-server workflow separately, causes EADDRINUSE)", y);
y = kv("Frontend port", "5173 (or 5174 if 5173 taken by artifacts/actimise: web workflow)", y);
y = kv("Drizzle error pattern", "err.code ?? err.cause?.code for PostgreSQL error codes (23505 = unique violation)", y);
y = kv("Auth pattern", "httpOnly cookie actimise_token — token: null in useAuth() is correct, not a bug", y);

// ── FINAL FOOTER ON ALL PAGES ─────────────────────────────────────────────────
const totalPages = doc.bufferedPageRange().count;
doc.font("Helvetica").fontSize(7.5).fillColor(C.gray);
for (let i = 0; i < totalPages; i++) {
  doc.switchToPage(i);
  const footerStr = `Actimise System Architecture Reference  ·  Confidential  ·  Page ${i + 1} of ${totalPages}`;
  const fw = doc.widthOfString(footerStr);
  const fx = (PW - fw) / 2;
  doc.text(footerStr, fx, PH - 20, { lineBreak: false });
}

doc.end();

stream.on("finish", () => {
  const size = (fs.statSync(OUTPUT_PATH).size / 1024).toFixed(1);
  console.log(`✅ PDF generated: ${OUTPUT_PATH}`);
  console.log(`   Pages: ${totalPages}  |  Size: ${size} KB`);
});

stream.on("error", (err) => {
  console.error("❌ PDF generation failed:", err);
  process.exit(1);
});
