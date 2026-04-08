import nodemailer from "nodemailer";

/**
 * Zoho Mail SMTP transport.
 *
 * Required env vars:
 *   ZOHO_SMTP_USER  — your Zoho email address, e.g. noreply@actimise.co.uk
 *   ZOHO_SMTP_PASS  — Zoho account password (or App Password if MFA is on)
 *
 * Optional:
 *   EMAIL_FROM      — override the "From" display name/address
 *   APP_URL         — base URL for invite links (default: https://actimise.replit.app)
 *   ZOHO_SMTP_HOST  — override SMTP host (default: smtp.zoho.eu)
 *   ZOHO_SMTP_PORT  — override SMTP port (default: 465)
 */

const ZOHO_USER = process.env.ZOHO_SMTP_USER;
const ZOHO_PASS = process.env.ZOHO_SMTP_PASS;
const SMTP_HOST = process.env.ZOHO_SMTP_HOST ?? "smtp.zoho.eu";
const SMTP_PORT = parseInt(process.env.ZOHO_SMTP_PORT ?? "465", 10);
const FROM      = process.env.EMAIL_FROM ?? (ZOHO_USER ? `Actimise <${ZOHO_USER}>` : "Actimise <noreply@actimise.co.uk>");

// In development, fall back to the Replit dev domain so invite links always work.
// In production, APP_URL must be set to the deployed domain.
const REPLIT_DEV = process.env.REPLIT_DEV_DOMAIN
  ? `https://${process.env.REPLIT_DEV_DOMAIN}`
  : null;
const APP_URL = process.env.APP_URL && process.env.APP_URL !== "https://actimise.replit.app"
  ? process.env.APP_URL
  : (REPLIT_DEV ?? process.env.APP_URL ?? "https://actimise.replit.app");

console.info(`[email] Invite links will use base URL: ${APP_URL}`);

let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter | null {
  if (!ZOHO_USER || !ZOHO_PASS) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465,
      auth: { user: ZOHO_USER, pass: ZOHO_PASS },
      tls: { rejectUnauthorized: true },
    });
  }
  return transporter;
}

async function sendMail(opts: {
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  const t = getTransporter();
  if (!t) return false;
  try {
    await t.sendMail({ from: FROM, to: opts.to, subject: opts.subject, html: opts.html });
    return true;
  } catch (err) {
    console.error("[email] Zoho SMTP send failed:", err);
    return false;
  }
}

export type EmailResult = { sent: boolean; url?: string };

function inviteUrl(token: string) {
  return `${APP_URL}/portal/accept-invite?token=${token}`;
}

// ── Shared HTML helpers ───────────────────────────────────────────────────────

const baseStyles = `
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f0f2f5;margin:0;padding:0}
  .wrap{max-width:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)}
  .header{background:linear-gradient(135deg,#1c3967 0%,#274f8f 100%);padding:28px 36px;display:flex;align-items:center;gap:14px}
  .logo{width:38px;height:38px;background:#ffd427;border-radius:8px;display:flex;align-items:center;justify-content:center;color:#1c3967;font-weight:700;font-size:20px;flex-shrink:0}
  .brand{color:#fff;font-size:18px;font-weight:600;letter-spacing:-.3px}
  .body{padding:36px}
  p{color:#374151;line-height:1.6;margin:12px 0;font-size:15px}
  .cta{display:inline-block;margin:24px 0;padding:14px 28px;background:#ffd427;color:#1c3967;text-decoration:none;border-radius:8px;font-weight:700;font-size:15px}
  .cta-green{background:#16a34a;color:#fff}
  .foot{padding:16px 36px 28px;font-size:12px;color:#9ca3af;border-top:1px solid #f3f4f6}
  .link-box{margin:16px 0;padding:12px;background:#f3f4f6;border-radius:6px;word-break:break-all;font-family:monospace;font-size:12px;color:#4b5563}
  .note{margin:16px 0;padding:12px 16px;background:#fffbeb;border-left:3px solid #ffd427;border-radius:4px;font-style:italic;color:#374151}
  table{width:100%;border-collapse:collapse;margin:16px 0}
  td{padding:8px 12px;font-size:14px;border-bottom:1px solid #f3f4f6;color:#374151}
  td:first-child{font-weight:600;color:#6b7280;width:35%}
`;

function emailWrap(headerExtra: string, bodyContent: string, footNote: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${baseStyles}</style></head><body>
<div class="wrap">
  <div class="header">
    <div class="logo">A</div>
    <span class="brand">Actimise${headerExtra ? ` — ${headerExtra}` : ""}</span>
  </div>
  <div class="body">${bodyContent}</div>
  <div class="foot">${footNote}</div>
</div></body></html>`;
}

// ── Email functions ───────────────────────────────────────────────────────────

export async function sendClientInvite(opts: {
  toEmail: string;
  toName?: string;
  fromName: string;
  token: string;
  message?: string;
  engagementTitle?: string;
}): Promise<EmailResult> {
  const url = inviteUrl(opts.token);
  const greeting = opts.toName ? `Hi ${opts.toName.split(" ")[0]},` : "Hello,";
  const context = opts.engagementTitle ? ` to collaborate on <strong>${opts.engagementTitle}</strong>` : "";
  const personalNote = opts.message ? `<p class="note">"${opts.message}"</p>` : "";

  const html = emailWrap(
    "",
    `<p>${greeting}</p>
     <p><strong>${opts.fromName}</strong> has invited you${context} on the <strong>Actimise Process Intelligence Platform</strong>.</p>
     ${personalNote}
     <p>Click the button below to confirm your account and set your password. This link expires in 7 days.</p>
     <a href="${url}" class="cta">Accept Invitation</a>
     <p style="font-size:13px;color:#6b7280">Or copy this link into your browser:</p>
     <div class="link-box">${url}</div>`,
    `You received this because ${opts.fromName} sent you an invite. If you were not expecting this, you can safely ignore it.`
  );

  const sent = await sendMail({ to: opts.toEmail, subject: `${opts.fromName} invited you to Actimise`, html });
  return { sent, url };
}

export async function sendCollaboratorInvite(opts: {
  toEmail: string;
  toName?: string;
  fromName: string;
  token: string;
  engagementTitle: string;
  message?: string;
}): Promise<EmailResult> {
  const url = inviteUrl(opts.token);
  const greeting = opts.toName ? `Hi ${opts.toName.split(" ")[0]},` : "Hello,";
  const personalNote = opts.message ? `<p class="note">"${opts.message}"</p>` : "";

  const html = emailWrap(
    "",
    `<p>${greeting}</p>
     <p>You've been invited by <strong>${opts.fromName}</strong> to join the engagement <strong>"${opts.engagementTitle}"</strong> on the Actimise Process Intelligence Platform.</p>
     ${personalNote}
     <p>Click below to set up your account and get started. This link expires in 7 days.</p>
     <a href="${url}" class="cta">Join Engagement</a>
     <div class="link-box">${url}</div>`,
    `You received this because ${opts.fromName} added you to their engagement.`
  );

  const sent = await sendMail({ to: opts.toEmail, subject: `Join "${opts.engagementTitle}" on Actimise`, html });
  return { sent, url };
}

export async function sendAccessRequestNotification(opts: {
  toEmail: string;
  requesterName: string;
  requesterEmail: string;
  company: string;
  jobTitle: string;
  message?: string;
  reviewUrl: string;
}): Promise<void> {
  const html = emailWrap(
    "New Access Request",
    `<p>A new access request has come in from <strong>${opts.requesterName}</strong>:</p>
     <table>
       <tr><td>Name</td><td>${opts.requesterName}</td></tr>
       <tr><td>Email</td><td>${opts.requesterEmail}</td></tr>
       <tr><td>Company</td><td>${opts.company}</td></tr>
       <tr><td>Job Title</td><td>${opts.jobTitle}</td></tr>
       ${opts.message ? `<tr><td>Message</td><td>${opts.message}</td></tr>` : ""}
     </table>
     <a href="${opts.reviewUrl}" class="cta">Review Request</a>`,
    "This is an automated notification from Actimise."
  );

  await sendMail({ to: opts.toEmail, subject: `New access request from ${opts.requesterName}`, html });
}

export async function sendAccessApproved(opts: {
  toEmail: string;
  toName: string;
  token: string;
}): Promise<EmailResult> {
  const url = inviteUrl(opts.token);

  const html = emailWrap(
    "",
    `<p>Hi ${opts.toName.split(" ")[0]},</p>
     <p>Great news — your access request to the <strong>Actimise Process Intelligence Platform</strong> has been <strong>approved</strong>.</p>
     <p>Click below to set up your account and get started:</p>
     <a href="${url}" class="cta cta-green">Set Up My Account</a>
     <div class="link-box">${url}</div>`,
    "You received this because you requested access to Actimise."
  );

  const sent = await sendMail({ to: opts.toEmail, subject: "Your Actimise access has been approved", html });
  return { sent, url };
}

export { inviteUrl };

/**
 * Verify the SMTP connection — call this on startup to surface mis-configuration early.
 * Returns true if the connection succeeded, false otherwise.
 */
export async function verifySmtpConnection(): Promise<boolean> {
  const t = getTransporter();
  if (!t) {
    console.warn("[email] SMTP not configured — set ZOHO_SMTP_USER and ZOHO_SMTP_PASS to enable email delivery.");
    return false;
  }
  try {
    await t.verify();
    console.info(`[email] Zoho SMTP connected (${SMTP_HOST}:${SMTP_PORT}) as ${ZOHO_USER}`);
    return true;
  } catch (err) {
    console.error("[email] Zoho SMTP connection failed:", err);
    return false;
  }
}
