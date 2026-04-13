/**
 * SOP print utilities — open a clean, styled print window instead of
 * printing the entire app (sidebar, nav, AI chat etc.).
 */

const BRAND_COLOUR = "#274f8f"; // navy primary

function pageStyle(): string {
  return `
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html { font-size: 13px; }
    body {
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      color: #1e293b;
      background: #fff;
      padding: 0;
      margin: 0;
    }
    @page {
      size: A4 portrait;
      margin: 18mm 18mm 18mm 18mm;
    }
    .page { padding: 28px 36px 36px; max-width: 800px; margin: 0 auto; }
    h1 { font-size: 1.5rem; font-weight: 700; }
    h2 { font-size: 1rem; font-weight: 700; margin-bottom: 6px; }
    h3 { font-size: 0.9rem; font-weight: 600; }
    p, li { font-size: 0.85rem; line-height: 1.6; color: #334155; }
    table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 10px; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 600; text-align: left; }
    .brand-header { background: ${BRAND_COLOUR}; color: #fff; padding: 18px 36px; }
    .brand-header h1 { color: #fff; font-size: 1.25rem; }
    .brand-header p  { color: rgba(255,255,255,0.75); font-size: 0.78rem; margin-top: 2px; }
    .label { font-size: 0.65rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; margin-bottom: 4px; }
    .section { margin-bottom: 18px; }
    .section-title { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 8px; }
    .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; margin-bottom: 18px; }
    .meta-cell { padding: 8px 12px; border-right: 1px solid #cbd5e1; }
    .meta-cell:last-child { border-right: none; }
    .badge { display: inline-flex; align-items: center; gap: 3px; font-size: 0.65rem; font-weight: 700; padding: 2px 6px; border-radius: 4px; }
    .badge-auto { background: #ede9fe; color: #6d28d9; }
    .badge-draft { background: #fef3c7; color: #b45309; }
    .warn-box { background: #fffbeb; border: 1px solid #fde68a; border-radius: 5px; padding: 6px 10px; margin-top: 6px; font-size: 0.78rem; color: #92400e; }
    .quality-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 10px 12px; }
    .escalation-box { background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 10px 12px; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
    .sop-separator { border: none; border-top: 3px solid ${BRAND_COLOUR}; margin: 36px 0; }
    .footer { margin-top: 28px; border-top: 1px solid #e2e8f0; padding-top: 12px; display: flex; justify-content: space-between; font-size: 0.72rem; color: #94a3b8; }
    ol { padding-left: 18px; }
    ol li { margin-bottom: 5px; }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .sop-separator { page-break-before: always; border-top: none; margin: 0; }
      .sop-separator:first-of-type { page-break-before: avoid; }
    }
  `;
}

function escHtml(str: string): string {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "<br>");
}

function nl2li(text: string): string {
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return `<p>${escHtml(text)}</p>`;
  return `<ol>${lines.map(l => `<li>${escHtml(l.replace(/^\d+[\.\)]\s*/, ""))}</li>`).join("")}</ol>`;
}

// ── Design-phase SOP (tabular, steps[] format) ──────────────────────────────

export function printDesignSop(sop: {
  processName?: string;
  author?: string;
  approvedDate?: string;
  department?: string;
  sopGoal?: string;
  notes?: string;
  version?: string;
  complianceAndIntake?: string;
  steps?: Array<{
    stepNumber?: number;
    role?: string;
    system?: string;
    isAutomated?: boolean;
    title?: string;
    description?: string;
    warning?: string;
  }>;
}) {
  const steps = sop.steps ?? [];

  const stepsHtml = steps.map((step, idx) => {
    const n = step.stepNumber ?? idx + 1;
    const autoTag = step.isAutomated ? `<span class="badge badge-auto">⚡ Auto</span>` : "";
    const systemTag = step.system ? `<div style="font-size:0.72rem;color:#3b82f6;margin-top:3px;">📡 ${escHtml(step.system)}</div>` : "";
    const roleTag = step.role ? `<div style="font-size:0.72rem;color:#64748b;margin-top:2px;">👤 ${escHtml(step.role)}</div>` : "";
    const warnTag = step.warning ? `<div class="warn-box">⚠️ <strong>Note:</strong> ${escHtml(step.warning)}</div>` : "";

    return `
      <tr style="${idx % 2 === 0 ? "" : "background:#f8fafc"}">
        <td style="min-width:90px">
          <strong>Step ${n}</strong>
          ${roleTag}
          ${systemTag}
          ${autoTag}
        </td>
        <td>
          <strong>${escHtml(step.title ?? "")}</strong><br>
          <span style="color:#475569">${escHtml(step.description ?? "")}</span>
          ${warnTag}
        </td>
      </tr>`;
  }).join("");

  const html = `<!DOCTYPE html><html lang="en"><head>
    <meta charset="utf-8">
    <title>SOP — ${escHtml(sop.processName ?? "Standard Operating Procedure")}</title>
    <style>${pageStyle()}</style>
  </head><body>
    <div class="brand-header">
      <h1>Standard Operating Procedure</h1>
      <p>Actimise Process Intelligence · AI-assisted draft — review before distributing</p>
    </div>
    <div class="page">
      <div class="meta-grid" style="margin-top:18px">
        <div class="meta-cell"><div class="label">Process Name</div><strong>${escHtml(sop.processName ?? "—")}</strong></div>
        <div class="meta-cell"><div class="label">Author</div>${escHtml(sop.author ?? "—")}</div>
        <div class="meta-cell"><div class="label">Approved Date</div>${escHtml(sop.approvedDate ?? "—")}</div>
        <div class="meta-cell"><div class="label">Department</div>${escHtml(sop.department ?? "—")}</div>
      </div>

      ${sop.sopGoal ? `
        <div class="section">
          <div class="section-title">SOP Goal</div>
          <p>${escHtml(sop.sopGoal)}</p>
        </div>` : ""}

      ${sop.complianceAndIntake ? `
        <div class="section">
          <div class="section-title">Compliance &amp; Intake Notes</div>
          <p>${escHtml(sop.complianceAndIntake)}</p>
        </div>` : ""}

      <div class="section">
        <div class="section-title">Standard Procedure — ${escHtml(sop.processName ?? "")}</div>
        <table>
          <thead>
            <tr>
              <th style="width:120px">Step</th>
              <th>Instructions</th>
            </tr>
          </thead>
          <tbody>${stepsHtml}</tbody>
        </table>
      </div>

      ${sop.notes ? `
        <div class="section">
          <div class="section-title">Notes</div>
          ${sop.notes.split("\n").map((l: string) => `<p>${escHtml(l)}</p>`).join("")}
        </div>` : ""}

      <div class="footer">
        <span>Version ${escHtml(sop.version ?? "1.0")} · Generated by Actimise</span>
        <span>Printed ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span>
      </div>
    </div>
  </body></html>`;

  openPrintWindow(html);
}

// ── Enable-phase SOPs (field-based, multiple docs) ───────────────────────────

export function printEnableSop(sop: {
  stepName?: string;
  isDraft?: boolean;
  purpose?: string;
  scope?: string;
  trigger?: string;
  rolesAndResponsibilities?: string;
  requiredInputs?: string;
  procedure?: string;
  decisionRules?: string;
  qualityChecks?: string;
  approvalRules?: string;
  exceptionHandling?: string;
  escalationPath?: string;
}, sopIndex?: number, sopTotal?: number) {
  const label = sopIndex !== undefined ? `SOP ${String(sopIndex + 1).padStart(2, "0")}` : "SOP";
  const draftTag = sop.isDraft ? `<span class="badge badge-draft" style="margin-left:8px">Draft</span>` : "";

  const field = (title: string, value: string | undefined, isProcedure = false) => {
    if (!value) return "";
    return `
      <div class="section">
        <div class="section-title">${title}</div>
        ${isProcedure ? nl2li(value) : `<p>${escHtml(value)}</p>`}
      </div>`;
  };

  const html = `<!DOCTYPE html><html lang="en"><head>
    <meta charset="utf-8">
    <title>${label} — ${escHtml(sop.stepName ?? "Standard Operating Procedure")}</title>
    <style>${pageStyle()}</style>
  </head><body>
    <div class="brand-header">
      <h1>${label}${sopTotal ? ` &nbsp;·&nbsp; ${sopIndex! + 1} of ${sopTotal}` : ""}${draftTag}</h1>
      <p>${escHtml(sop.stepName ?? "Standard Operating Procedure")}</p>
    </div>
    <div class="page" style="padding-top:22px">
      <div class="meta-grid">
        <div class="meta-cell"><div class="label">Document</div><strong>${label}</strong></div>
        <div class="meta-cell"><div class="label">Status</div>${sop.isDraft ? "Draft" : "Final"}</div>
        <div class="meta-cell"><div class="label">Generated by</div>Actimise AI</div>
        <div class="meta-cell"><div class="label">Printed</div>${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</div>
      </div>

      ${field("Purpose", sop.purpose)}
      ${sop.trigger || sop.scope ? `
        <div class="section">
          <div class="section-title">Scope &amp; Trigger</div>
          <div class="two-col">
            ${sop.trigger ? `<div><p><strong>Starts when:</strong></p><p>${escHtml(sop.trigger)}</p></div>` : ""}
            ${sop.scope ? `<div><p><strong>Scope:</strong></p><p>${escHtml(sop.scope)}</p></div>` : ""}
          </div>
        </div>` : ""}
      ${field("Roles &amp; Responsibilities", sop.rolesAndResponsibilities, true)}
      ${field("Required Inputs", sop.requiredInputs)}
      ${sop.procedure ? `
        <div class="section">
          <div class="section-title">Step-by-Step Procedure</div>
          ${nl2li(sop.procedure)}
        </div>` : ""}
      ${sop.qualityChecks || sop.escalationPath ? `
        <div class="section">
          <div class="two-col">
            ${sop.qualityChecks ? `<div class="quality-box"><div class="label" style="color:#166534">✓ Quality Checks</div><p>${escHtml(sop.qualityChecks)}</p></div>` : ""}
            ${sop.escalationPath ? `<div class="escalation-box"><div class="label" style="color:#92400e">⬆ Escalation Path</div><p>${escHtml(sop.escalationPath)}</p></div>` : ""}
          </div>
        </div>` : ""}
      ${field("Decision Rules", sop.decisionRules)}
      ${field("Approval Rules", sop.approvalRules)}
      ${field("Exception Handling", sop.exceptionHandling)}

      <div class="footer">
        <span>Actimise Process Intelligence · AI-assisted draft — review before distributing</span>
        <span>${label}${sopTotal ? ` (${sopIndex! + 1}/${sopTotal})` : ""}</span>
      </div>
    </div>
  </body></html>`;

  openPrintWindow(html);
}

// ── Print multiple enable SOPs as one document ───────────────────────────────

export function printAllEnableSops(sops: any[]) {
  if (!sops.length) return;

  const sopHtmls = sops.map((sop: any, idx: number) => {
    const label = `SOP ${String(idx + 1).padStart(2, "0")}`;
    const draftTag = sop.isDraft ? ` <span class="badge badge-draft">Draft</span>` : "";
    const field = (title: string, value: string | undefined, isProcedure = false) => {
      if (!value) return "";
      return `<div class="section"><div class="section-title">${title}</div>${isProcedure ? nl2li(value) : `<p>${escHtml(value)}</p>`}</div>`;
    };

    return `
      ${idx > 0 ? `<div class="sop-separator"></div>` : ""}
      <div style="margin-bottom:8px">
        <p style="font-size:0.7rem;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${BRAND_COLOUR}">${label} · ${idx + 1} of ${sops.length}${draftTag}</p>
        <h2 style="font-size:1rem;font-weight:700;color:#1e293b;margin-bottom:14px">${escHtml(sop.stepName ?? "")}</h2>
      </div>
      ${field("Purpose", sop.purpose)}
      ${sop.trigger || sop.scope ? `<div class="section"><div class="section-title">Scope &amp; Trigger</div><div class="two-col">${sop.trigger ? `<div><p><strong>Starts when:</strong></p><p>${escHtml(sop.trigger)}</p></div>` : ""}${sop.scope ? `<div><p><strong>Scope:</strong></p><p>${escHtml(sop.scope)}</p></div>` : ""}</div></div>` : ""}
      ${field("Roles &amp; Responsibilities", sop.rolesAndResponsibilities, true)}
      ${field("Required Inputs", sop.requiredInputs)}
      ${sop.procedure ? `<div class="section"><div class="section-title">Step-by-Step Procedure</div>${nl2li(sop.procedure)}</div>` : ""}
      ${sop.qualityChecks || sop.escalationPath ? `<div class="section"><div class="two-col">${sop.qualityChecks ? `<div class="quality-box"><div class="label" style="color:#166534">✓ Quality Checks</div><p>${escHtml(sop.qualityChecks)}</p></div>` : ""}${sop.escalationPath ? `<div class="escalation-box"><div class="label" style="color:#92400e">⬆ Escalation</div><p>${escHtml(sop.escalationPath)}</p></div>` : ""}</div></div>` : ""}
      ${field("Decision Rules", sop.decisionRules)}
      ${field("Exception Handling", sop.exceptionHandling)}
    `;
  }).join("");

  const html = `<!DOCTYPE html><html lang="en"><head>
    <meta charset="utf-8">
    <title>Standard Operating Procedures — Actimise</title>
    <style>${pageStyle()}</style>
  </head><body>
    <div class="brand-header">
      <h1>Standard Operating Procedures</h1>
      <p>Actimise Process Intelligence · ${sops.length} procedure${sops.length !== 1 ? "s" : ""} · AI-assisted draft — review before distributing</p>
    </div>
    <div class="page" style="padding-top:24px">
      ${sopHtmls}
      <div class="footer" style="margin-top:32px">
        <span>Actimise Process Intelligence · Generated ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span>
        <span>${sops.length} SOP${sops.length !== 1 ? "s" : ""}</span>
      </div>
    </div>
  </body></html>`;

  openPrintWindow(html);
}

// ── Training Materials export ─────────────────────────────────────────────────
// Converts the markdown `content` field to clean print-ready HTML.

const TYPE_LABEL_MAP: Record<string, string> = {
  quick_reference:   "Quick Reference",
  facilitator_guide: "Facilitator Guide",
  e_learning:        "E-Learning",
  "e-learning":      "E-Learning",
};

/**
 * Lightweight markdown → HTML converter suitable for the structured content
 * that the AI generates for training materials. Handles: headings (H1-H4),
 * bold/italic, unordered and ordered lists, horizontal rules, inline code,
 * and paragraph breaks. Does NOT support tables or nested blockquotes.
 */
function mdToHtml(md: string): string {
  if (!md) return "";

  // Escape HTML in raw text segments only (not in generated tags)
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  // Inline: **bold**, *italic*, `code`
  const inline = (s: string) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/`(.+?)`/g, `<code style="background:#f1f5f9;padding:1px 4px;border-radius:3px;font-size:0.8em">$1</code>`);

  const lines = md.split("\n");
  const out: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeList = () => {
    if (inUl) { out.push("</ul>"); inUl = false; }
    if (inOl) { out.push("</ol>"); inOl = false; }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();

    // Headings
    const hMatch = line.match(/^(#{1,4})\s+(.*)/);
    if (hMatch) {
      closeList();
      const level = Math.min(hMatch[1].length + 1, 5); // H1 → h2, H2 → h3 etc.
      const sizes = ["","","1rem","0.9rem","0.82rem","0.78rem"];
      const weights = ["","","700","600","600","600"];
      out.push(`<h${level} style="font-size:${sizes[level]};font-weight:${weights[level]};margin:14px 0 5px">${inline(hMatch[2])}</h${level}>`);
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(line.trim())) {
      closeList();
      out.push(`<hr style="border:none;border-top:1px solid #e2e8f0;margin:12px 0">`);
      continue;
    }

    // Unordered list item
    const ulMatch = line.match(/^[-*+]\s+(.*)/);
    if (ulMatch) {
      if (!inUl) { closeList(); out.push("<ul>"); inUl = true; }
      out.push(`<li>${inline(ulMatch[1])}</li>`);
      continue;
    }

    // Ordered list item
    const olMatch = line.match(/^\d+[.)]\s+(.*)/);
    if (olMatch) {
      if (!inOl) { closeList(); out.push("<ol>"); inOl = true; }
      out.push(`<li>${inline(olMatch[1])}</li>`);
      continue;
    }

    // Empty line → paragraph break
    if (line.trim() === "") {
      closeList();
      out.push("<br>");
      continue;
    }

    // Default: paragraph line
    closeList();
    out.push(`<p style="margin:3px 0">${inline(line)}</p>`);
  }
  closeList();
  return out.join("\n");
}

export function printTrainingMaterials(materials: Array<{
  id?: number;
  role?: string;
  type?: string;
  title?: string;
  content?: string | null;
  isDraft?: boolean;
}>) {
  if (!materials.length) return;

  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  // Accent palette for module headers (cycles)
  const headerColours = ["#1d4ed8","#6d28d9","#0f766e","#b45309","#be185d","#4338ca"];

  const moduleHtmls = materials.map((m, idx) => {
    const typeLabel = TYPE_LABEL_MAP[m.type ?? ""] ?? (m.type ?? "Training Module");
    const colour    = headerColours[idx % headerColours.length];
    const draftBadge = m.isDraft
      ? `<span style="background:#fef9c3;color:#a16207;font-size:0.65rem;font-weight:700;padding:2px 7px;border-radius:12px;border:1px solid #fde68a;vertical-align:middle;margin-left:8px">DRAFT</span>`
      : "";
    const contentHtml = m.content ? mdToHtml(m.content) : `<p style="color:#94a3b8;font-style:italic">No content available.</p>`;
    const separator = idx > 0 ? `<div style="page-break-before:always;height:1px;background:transparent"></div>` : "";

    return `
      ${separator}
      <div style="margin-bottom:32px">
        <div style="background:${colour};color:#fff;padding:18px 28px 16px;border-radius:8px 8px 0 0;margin-bottom:0">
          <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:4px">
            <span style="font-size:0.65rem;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;opacity:0.75">${escHtml(typeLabel)}</span>
            ${m.role ? `<span style="font-size:0.72rem;opacity:0.85">— ${escHtml(m.role)}</span>` : ""}
            <span style="font-size:0.65rem;opacity:0.6;margin-left:auto">Module ${idx + 1} of ${materials.length}</span>
          </div>
          <h2 style="font-size:1.05rem;font-weight:700;color:#fff;margin:0">${escHtml(m.title ?? "Training Module")}${draftBadge}</h2>
        </div>
        <div style="border:1px solid #e2e8f0;border-top:none;border-radius:0 0 8px 8px;padding:20px 28px">
          ${contentHtml}
        </div>
      </div>`;
  }).join("");

  const html = `<!DOCTYPE html><html lang="en"><head>
    <meta charset="utf-8">
    <title>Training Materials — Actimise</title>
    <style>
      ${pageStyle()}
      ul { padding-left: 20px; }
      ul li { margin-bottom: 4px; }
      ol { padding-left: 20px; }
      ol li { margin-bottom: 4px; }
    </style>
  </head><body>
    <div class="brand-header">
      <h1>Training Materials</h1>
      <p>Actimise Process Intelligence · ${materials.length} module${materials.length !== 1 ? "s" : ""} · AI-assisted draft — review before distributing</p>
    </div>
    <div class="page" style="padding-top:24px">
      ${moduleHtmls}
      <div class="footer" style="margin-top:32px">
        <span>Actimise Process Intelligence · Generated ${date}</span>
        <span>${materials.length} training module${materials.length !== 1 ? "s" : ""}</span>
      </div>
    </div>
  </body></html>`;

  openPrintWindow(html);
}

// ── Shared window opener ─────────────────────────────────────────────────────

function openPrintWindow(html: string) {
  const w = window.open("", "_blank", "width=900,height=700");
  if (!w) {
    alert("Print window was blocked. Please allow pop-ups for this site and try again.");
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  // Wait for fonts/styles to load before triggering print
  w.onload = () => {
    setTimeout(() => {
      w.focus();
      w.print();
    }, 500);
  };
}
