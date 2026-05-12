import nodemailer from "nodemailer";

/**
 * SMTP transport.
 *
 * Canonical Railway env vars:
 *   ZOHO_SMTP_HOST / ZOHO_SMTP_PORT / ZOHO_SMTP_USER / ZOHO_SMTP_PASS
 *   SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS are also supported
 *   PUBLIC_APP_URL - frontend URL used for links
 *
 * Zoho aliases are still supported for existing deployments.
 */

const SMTP_USER_KEYS = ["ZOHO_SMTP_USER", "SMTP_USER", "SMTP_USERNAME", "EMAIL_USER", "MAIL_USER"] as const;
const SMTP_PASS_KEYS = ["ZOHO_SMTP_PASS", "SMTP_PASS", "SMTP_PASSWORD", "EMAIL_PASSWORD", "EMAIL_PASS", "MAIL_PASS"] as const;
const SMTP_HOST_KEYS = ["ZOHO_SMTP_HOST", "SMTP_HOST", "EMAIL_HOST", "MAIL_HOST"] as const;
const SMTP_PORT_KEYS = ["ZOHO_SMTP_PORT", "SMTP_PORT", "EMAIL_PORT", "MAIL_PORT"] as const;
const SMTP_FROM_KEYS = ["EMAIL_FROM", "SMTP_FROM", "MAIL_FROM"] as const;
const SMTP_SECURE_KEYS = ["ZOHO_SMTP_SECURE", "SMTP_SECURE", "EMAIL_SECURE", "MAIL_SECURE"] as const;

type EnvKey =
  | typeof SMTP_USER_KEYS[number]
  | typeof SMTP_PASS_KEYS[number]
  | typeof SMTP_HOST_KEYS[number]
  | typeof SMTP_PORT_KEYS[number]
  | typeof SMTP_FROM_KEYS[number]
  | typeof SMTP_SECURE_KEYS[number];

export type EmailFailureCode =
  | "smtp_not_configured"
  | "smtp_timeout"
  | "smtp_auth_failed"
  | "smtp_relay_rejected"
  | "smtp_recipient_rejected"
  | "smtp_verify_failed"
  | "smtp_send_failed";

export type EmailResult = {
  sent: boolean;
  url?: string;
  code?: EmailFailureCode;
  error?: string;
  accepted?: number;
  rejected?: number;
  response?: string;
};

export type EmailProbeResult = {
  label: string;
  host: string;
  port: number;
  secure: boolean;
  ok: boolean;
  code?: EmailFailureCode;
  error?: string;
  recommendation?: string;
};

export type EmailDiagnostics = {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  from: string;
  replyTo: string | null;
  smtpUser: string | null;
  appUrl: string;
  timeoutMs: number;
  resolvedFrom: Partial<Record<"user" | "password" | "host" | "port" | "from" | "secure", string>>;
  missing: string[];
  recommendation?: string;
};

class EmailDeliveryError extends Error {
  result: EmailResult;

  constructor(result: EmailResult) {
    super(result.error ?? "Email delivery failed");
    this.name = "EmailDeliveryError";
    this.result = result;
  }
}

function envFirst(keys: readonly string[]): { value?: string; key?: string } {
  for (const key of keys) {
    const value = normalizeEnvValue(process.env[key]);
    if (value) return { value, key };
  }
  return {};
}

function normalizeEnvValue(value: string | undefined): string | undefined {
  if (value == null) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  if ((first === `"` && last === `"`) || (first === `'` && last === `'`)) {
    return trimmed.slice(1, -1).trim() || undefined;
  }
  return trimmed;
}

function parsePort(value: string | undefined): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 465;
}

function parseTimeoutMs(value: string | undefined): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 1000 ? parsed : 10_000;
}

function boolFromEnv(value: string | undefined, fallback: boolean): boolean {
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function maskEmail(value: string | undefined): string | null {
  if (!value) return null;
  const [name, domain] = value.split("@");
  if (!domain) return "configured";
  const visible = name.length <= 2 ? `${name[0] ?? "*"}*` : `${name.slice(0, 2)}***`;
  return `${visible}@${domain}`;
}

function sanitizeError(err: unknown, fallback: EmailFailureCode): { code: EmailFailureCode; error: string } {
  const anyErr = err as { code?: string; command?: string; responseCode?: number; message?: string };
  const messageText = anyErr?.message || "SMTP delivery failed";
  if (anyErr?.code === "SMTP_TIMEOUT" || anyErr?.code === "ETIMEDOUT" || /timed out|timeout/i.test(messageText)) {
    return { code: "smtp_timeout", error: messageText };
  }
  if (anyErr?.code === "EAUTH" || anyErr?.responseCode === 535 || /auth|invalid credentials|authentication/i.test(messageText)) {
    return { code: "smtp_auth_failed", error: anyErr?.responseCode ? `SMTP ${anyErr.responseCode} authentication failed` : messageText };
  }
  if (anyErr?.responseCode === 550 || anyErr?.responseCode === 553 || /sender|relay|mailbox unavailable/i.test(messageText)) {
    return { code: "smtp_relay_rejected", error: anyErr?.responseCode ? `SMTP ${anyErr.responseCode} sender or relay rejected` : messageText };
  }
  if (/recipient|address rejected|user unknown/i.test(messageText)) {
    return { code: "smtp_recipient_rejected", error: messageText };
  }
  const providerCode = anyErr?.code ? ` (${anyErr.code})` : "";
  const response = anyErr?.responseCode ? `SMTP ${anyErr.responseCode}` : null;
  const command = anyErr?.command ? ` during ${anyErr.command}` : "";
  const message = response ? `${response}${providerCode}${command}` : messageText;
  return { code: fallback, error: message };
}

function smtpRecommendation(params: { code?: EmailFailureCode; host: string; port: number; secure: boolean }): string | undefined {
  if (params.code === "smtp_timeout" && params.port === 465) {
    return "Connection timed out before SMTP responded. Try port 587 STARTTLS or check Railway outbound SMTP/provider settings.";
  }
  if (params.code === "smtp_auth_failed") {
    return "SMTP authentication failed. Check the full Zoho mailbox address and use a Zoho app-specific password if 2FA is enabled.";
  }
  if (params.code === "smtp_relay_rejected") {
    return "SMTP rejected the sender or relay. Make sure the From address matches the authenticated Zoho mailbox or an approved alias.";
  }
  if (params.port === 587 && params.secure) {
    return "Port 587 should normally use STARTTLS. Set ZOHO_SMTP_SECURE=false for Railway.";
  }
  return undefined;
}

async function withSmtpTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      const err = new Error(`SMTP ${label} timed out after ${timeoutMs}ms`) as Error & { code?: string };
      err.code = "SMTP_TIMEOUT";
      reject(err);
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

function resolveEmailConfig() {
  const user = envFirst(SMTP_USER_KEYS);
  const pass = envFirst(SMTP_PASS_KEYS);
  const host = envFirst(SMTP_HOST_KEYS);
  const port = envFirst(SMTP_PORT_KEYS);
  const from = envFirst(SMTP_FROM_KEYS);
  const secureValue = envFirst(SMTP_SECURE_KEYS);
  const smtpHost = host.value ?? "smtppro.zoho.com";
  const smtpPort = parsePort(port.value);
  const secure = smtpPort === 465 ? true : boolFromEnv(secureValue.value, false);
  const timeoutMs = parseTimeoutMs(process.env.SMTP_TIMEOUT_MS);
  const appUrl = (process.env.PUBLIC_APP_URL ?? process.env.APP_URL ?? "http://localhost:5173").replace(/\/$/, "");
  const fromAddress = from.value ?? (user.value ? `Actimise <${user.value}>` : "Actimise <info@actimise.co.uk>");
  return {
    user: user.value,
    pass: pass.value,
    host: smtpHost,
    port: smtpPort,
    secure,
    timeoutMs,
    from: fromAddress,
    replyTo: user.value ?? undefined,
    appUrl,
    sources: {
      user: user.key,
      password: pass.key,
      host: host.key,
      port: port.key,
      from: from.key,
      secure: secureValue.key,
    },
  };
}

// In production, set PUBLIC_APP_URL to the deployed portal domain.
// In local development, use http://localhost:5173.
const APP_URL = resolveEmailConfig().appUrl;

console.info(`[email] Links will use base URL: ${APP_URL}`);

let transporter: nodemailer.Transporter | null = null;
let transporterKey = "";

function createSmtpTransport(config: ReturnType<typeof resolveEmailConfig>, overrides?: { host?: string; port?: number; secure?: boolean }) {
  const host = overrides?.host ?? config.host;
  const port = overrides?.port ?? config.port;
  const secure = overrides?.secure ?? config.secure;
  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user: config.user, pass: config.pass },
    tls: { rejectUnauthorized: true, servername: host },
    requireTLS: !secure,
    connectionTimeout: config.timeoutMs,
    greetingTimeout: config.timeoutMs,
    socketTimeout: config.timeoutMs,
  });
}

function getTransporter(): nodemailer.Transporter | null {
  const config = resolveEmailConfig();
  if (!config.user || !config.pass) return null;
  const key = `${config.host}:${config.port}:${config.secure}:${config.user}`;
  if (!transporter || transporterKey !== key) {
    transporter = createSmtpTransport(config);
    transporterKey = key;
  }
  return transporter;
}

export function getEmailDiagnostics(): EmailDiagnostics {
  const config = resolveEmailConfig();
  const missing: string[] = [];
  if (!config.user) missing.push(`one of ${SMTP_USER_KEYS.join("/")}`);
  if (!config.pass) missing.push(`one of ${SMTP_PASS_KEYS.join("/")}`);
  const recommendation = smtpRecommendation({
    code: undefined,
    host: config.host,
    port: config.port,
    secure: config.secure,
  });
  return {
    configured: missing.length === 0,
    host: config.host,
    port: config.port,
    secure: config.secure,
    from: config.from,
    replyTo: maskEmail(config.replyTo),
    smtpUser: maskEmail(config.user),
    appUrl: config.appUrl,
    timeoutMs: config.timeoutMs,
    resolvedFrom: Object.fromEntries(
      Object.entries(config.sources).filter((entry): entry is [string, EnvKey] => Boolean(entry[1])),
    ) as EmailDiagnostics["resolvedFrom"],
    missing,
    recommendation,
  };
}

export function isEmailConfigured(): boolean {
  return getEmailDiagnostics().configured;
}

export function getDefaultNotificationEmail(): string {
  return resolveEmailConfig().user ?? "info@actimise.co.uk";
}

async function sendMail(opts: {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}): Promise<EmailResult> {
  const config = resolveEmailConfig();
  const t = getTransporter();
  if (!t) {
    const missing = getEmailDiagnostics().missing.join(", ");
    console.warn(`[email] SMTP not configured; email to ${opts.to} was not sent. Missing: ${missing}`);
    return { sent: false, code: "smtp_not_configured", error: `SMTP is not configured. Missing ${missing}.` };
  }
  try {
    const info = await withSmtpTimeout(t.sendMail({
      from: config.from,
      replyTo: opts.replyTo ?? config.replyTo,
      envelope: config.user ? { from: config.user, to: opts.to } : undefined,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
      headers: {
        "X-Mailer": "Actimise Platform",
      },
    }), config.timeoutMs, "send");
    const accepted = Array.isArray((info as any)?.accepted) ? (info as any).accepted.length : undefined;
    const rejected = Array.isArray((info as any)?.rejected) ? (info as any).rejected.length : undefined;
    const response = typeof (info as any)?.response === "string" ? (info as any).response : undefined;
    if ((accepted ?? 0) === 0 && (rejected ?? 0) > 0) {
      console.error(`[email] SMTP rejected all recipients for ${opts.to}: ${response ?? "No provider response"}`);
      return { sent: false, code: "smtp_send_failed", error: response ?? "SMTP rejected all recipients.", accepted, rejected, response };
    }
    return { sent: true, accepted, rejected, response };
  } catch (err) {
    const failure = sanitizeError(err, "smtp_send_failed");
    const recommendation = smtpRecommendation({ ...failure, host: config.host, port: config.port, secure: config.secure });
    const error = recommendation ?? failure.error;
    console.error(`[email] SMTP send failed to ${opts.to}: ${failure.error}; host=${config.host}; port=${config.port}; secure=${config.secure}; timeoutMs=${config.timeoutMs}; user=${maskEmail(config.user) ?? "missing"}; code=${failure.code}`);
    return { sent: false, ...failure, error };
  }
}

export async function sendStrictMail(opts: Parameters<typeof sendMail>[0]): Promise<EmailResult> {
  const result = await sendMail(opts);
  if (!result.sent) throw new EmailDeliveryError(result);
  return result;
}

export async function verifyEmailConnection(): Promise<EmailResult> {
  const t = getTransporter();
  if (!t) {
    const missing = getEmailDiagnostics().missing.join(", ");
    return { sent: false, code: "smtp_not_configured", error: `SMTP is not configured. Missing ${missing}.` };
  }
  try {
    const config = resolveEmailConfig();
    await withSmtpTimeout(t.verify(), config.timeoutMs, "verify");
    return { sent: true };
  } catch (err) {
    const config = resolveEmailConfig();
    const failure = sanitizeError(err, "smtp_verify_failed");
    return { sent: false, ...failure, error: smtpRecommendation({ ...failure, host: config.host, port: config.port, secure: config.secure }) ?? failure.error };
  }
}

export async function probeEmailTransports(): Promise<EmailProbeResult[]> {
  const config = resolveEmailConfig();
  if (!config.user || !config.pass) return [];

  const candidates: Array<{ label: string; host: string; port: number; secure: boolean }> = [
    { label: "Configured SMTP", host: config.host, port: config.port, secure: config.secure },
  ];

  const zoho587 = { label: "Zoho STARTTLS fallback", host: "smtppro.zoho.com", port: 587, secure: false };
  const alreadyIncluded = candidates.some(candidate =>
    candidate.host === zoho587.host && candidate.port === zoho587.port && candidate.secure === zoho587.secure,
  );
  if (!alreadyIncluded) candidates.push(zoho587);

  const results: EmailProbeResult[] = [];
  for (const candidate of candidates) {
    const probeTransporter = createSmtpTransport(config, candidate);
    try {
      await withSmtpTimeout(probeTransporter.verify(), config.timeoutMs, "verify");
      results.push({ ...candidate, ok: true });
    } catch (err) {
      const failure = sanitizeError(err, "smtp_verify_failed");
      results.push({
        ...candidate,
        ok: false,
        ...failure,
        error: smtpRecommendation({ ...failure, ...candidate }) ?? failure.error,
        recommendation: smtpRecommendation({ ...failure, ...candidate }),
      });
    } finally {
      probeTransporter.close();
    }
  }
  return results;
}

export function emailHttpStatus(result: EmailResult): number {
  if (result.sent) return 200;
  return result.code === "smtp_not_configured" ? 503 : 502;
}

export async function sendEmailDiagnosticsTest(opts: {
  toEmail: string;
  requestedBy?: string;
}): Promise<EmailResult> {
  const diagnostics = getEmailDiagnostics();
  const html = emailWrap(
    "Actimise email test",
    `<h2>Email delivery test</h2>
     <p>This is a test email from Actimise.</p>
     <table>
       <tr><td>SMTP host</td><td>${diagnostics.host}:${diagnostics.port}</td></tr>
       <tr><td>Requested by</td><td>${opts.requestedBy ?? "Actimise admin"}</td></tr>
       <tr><td>App URL</td><td>${diagnostics.appUrl}</td></tr>
     </table>
     <p>If this reached your inbox, Railway SMTP configuration is working.</p>`,
    "This diagnostic email was requested by an Actimise administrator."
  );
  const text = [
    "Actimise email delivery test",
    "",
    `SMTP host: ${diagnostics.host}:${diagnostics.port}`,
    `Requested by: ${opts.requestedBy ?? "Actimise admin"}`,
    `App URL: ${diagnostics.appUrl}`,
    "",
    "If this reached your inbox, Railway SMTP configuration is working.",
  ].join("\n");
  return sendMail({
    to: opts.toEmail,
    subject: "Actimise email delivery test",
    html,
    text,
  });
}

function inviteUrl(token: string) {
  return `${APP_URL}/portal/accept-invite?token=${token}`;
}

// ── Shared HTML helpers ───────────────────────────────────────────────────────

const baseStyles = `
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;background:#f0f2f5;margin:0;padding:0}
  .wrap{max-width:560px;margin:40px auto;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb}
  .header{background:#1c3967;padding:24px 32px;text-align:left}
  .logo-row{display:flex;align-items:center;gap:10px}
  .logo{display:inline-block;width:32px;height:32px;background:#ffd427;border-radius:6px;text-align:center;line-height:32px;color:#1c3967;font-weight:700;font-size:16px}
  .brand{color:#ffffff;font-size:17px;font-weight:600;vertical-align:middle}
  .body{padding:32px}
  h2{color:#1c3967;font-size:20px;font-weight:600;margin:0 0 16px}
  p{color:#374151;line-height:1.65;margin:0 0 14px;font-size:15px}
  .cta-wrap{margin:24px 0}
  .cta{display:inline-block;padding:13px 28px;background:#ffd427;color:#1c3967;text-decoration:none;border-radius:6px;font-weight:700;font-size:15px;border:none}
  .cta-green{background:#16a34a;color:#ffffff}
  .divider{border:none;border-top:1px solid #f3f4f6;margin:24px 0}
  .link-label{font-size:13px;color:#6b7280;margin-bottom:6px}
  .link-box{background:#f9fafb;border:1px solid #e5e7eb;border-radius:4px;padding:10px 12px;font-family:monospace;font-size:12px;color:#374151;word-break:break-all}
  .note{background:#fffbeb;border-left:3px solid #ffd427;border-radius:4px;padding:12px 16px;font-style:italic;color:#374151;margin:16px 0}
  .foot{padding:20px 32px;background:#f9fafb;border-top:1px solid #f3f4f6;font-size:12px;color:#9ca3af;line-height:1.5}
  table{width:100%;border-collapse:collapse;margin:16px 0;font-size:14px}
  td{padding:8px 12px;border-bottom:1px solid #f3f4f6;color:#374151;vertical-align:top}
  td:first-child{font-weight:600;color:#6b7280;width:35%;white-space:nowrap}
`;

function emailWrap(title: string, bodyContent: string, footNote: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${title}</title>
  <style>${baseStyles}</style>
</head>
<body>
<div class="wrap">
  <div class="header">
    <div class="logo-row">
      <span class="logo">A</span>
      <span class="brand">Actimise</span>
    </div>
  </div>
  <div class="body">${bodyContent}</div>
  <div class="foot">${footNote}<br>Actimise Process Intelligence &bull; info@actimise.co.uk</div>
</div>
</body>
</html>`;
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
  const firstName = opts.toName ? opts.toName.split(" ")[0] : null;
  const greeting = firstName ? `Hi ${firstName},` : "Hello,";
  const context = opts.engagementTitle ? ` to collaborate on <strong>${opts.engagementTitle}</strong>` : "";
  const personalNote = opts.message ? `<div class="note">&ldquo;${opts.message}&rdquo;</div>` : "";

  const html = emailWrap(
    "You've been invited to Actimise",
    `<h2>You've been invited</h2>
     <p>${greeting}</p>
     <p><strong>${opts.fromName}</strong> has invited you${context} to the Actimise Process Intelligence Platform.</p>
     ${personalNote}
     <p>Click the button below to set up your account. This invitation expires in 7 days.</p>
     <div class="cta-wrap"><a href="${url}" class="cta">Accept Invitation &rarr;</a></div>
     <hr class="divider">
     <p class="link-label">If the button doesn't work, copy and paste this link into your browser:</p>
     <div class="link-box">${url}</div>`,
    `You received this email because ${opts.fromName} invited you to Actimise. If you weren't expecting this, you can safely ignore it.`
  );

  const text = [
    `Hi ${firstName ?? "there"},`,
    ``,
    `${opts.fromName} has invited you${opts.engagementTitle ? ` to collaborate on "${opts.engagementTitle}"` : ""} on the Actimise Process Intelligence Platform.`,
    opts.message ? `\nTheir message: "${opts.message}"\n` : ``,
    `To accept your invitation and set up your account, visit:`,
    url,
    ``,
    `This link expires in 7 days.`,
    ``,
    `---`,
    `You received this because ${opts.fromName} invited you to Actimise.`,
    `If you weren't expecting this, you can safely ignore it.`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].join("\n");

  const result = await sendMail({
    to: opts.toEmail,
    subject: `${opts.fromName} has invited you to Actimise`,
    html,
    text,
  });
  return { ...result, url };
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
  const firstName = opts.toName ? opts.toName.split(" ")[0] : null;
  const greeting = firstName ? `Hi ${firstName},` : "Hello,";
  const personalNote = opts.message ? `<div class="note">&ldquo;${opts.message}&rdquo;</div>` : "";

  const html = emailWrap(
    `Join ${opts.engagementTitle} on Actimise`,
    `<h2>You've been added to an engagement</h2>
     <p>${greeting}</p>
     <p><strong>${opts.fromName}</strong> has added you to the engagement <strong>&ldquo;${opts.engagementTitle}&rdquo;</strong> on Actimise.</p>
     ${personalNote}
     <p>Click below to set up your account and get started. This link expires in 7 days.</p>
     <div class="cta-wrap"><a href="${url}" class="cta">Join Engagement &rarr;</a></div>
     <hr class="divider">
     <p class="link-label">Or copy this link into your browser:</p>
     <div class="link-box">${url}</div>`,
    `You received this because ${opts.fromName} added you to their engagement on Actimise.`
  );

  const text = [
    `Hi ${firstName ?? "there"},`,
    ``,
    `${opts.fromName} has added you to the engagement "${opts.engagementTitle}" on Actimise.`,
    opts.message ? `\nTheir message: "${opts.message}"\n` : ``,
    `Set up your account here:`,
    url,
    ``,
    `This link expires in 7 days.`,
    ``,
    `---`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].join("\n");

  const result = await sendMail({
    to: opts.toEmail,
    subject: `${opts.fromName} added you to "${opts.engagementTitle}" on Actimise`,
    html,
    text,
  });
  return { ...result, url };
}

export async function sendAccessRequestNotification(opts: {
  toEmail: string;
  requesterName: string;
  requesterEmail: string;
  company: string;
  jobTitle: string;
  message?: string;
  reviewUrl: string;
}): Promise<EmailResult> {
  const html = emailWrap(
    "New access request",
    `<h2>New access request</h2>
     <p>Someone has requested access to Actimise:</p>
     <table>
       <tr><td>Name</td><td>${opts.requesterName}</td></tr>
       <tr><td>Email</td><td>${opts.requesterEmail}</td></tr>
       <tr><td>Company</td><td>${opts.company}</td></tr>
       <tr><td>Job title</td><td>${opts.jobTitle}</td></tr>
       ${opts.message ? `<tr><td>Message</td><td>${opts.message}</td></tr>` : ""}
     </table>
     <div class="cta-wrap"><a href="${opts.reviewUrl}" class="cta">Review Request &rarr;</a></div>`,
    "This is an automated notification from Actimise."
  );

  const text = [
    `New Actimise access request`,
    ``,
    `Name: ${opts.requesterName}`,
    `Email: ${opts.requesterEmail}`,
    `Company: ${opts.company}`,
    `Job title: ${opts.jobTitle}`,
    opts.message ? `Message: ${opts.message}` : ``,
    ``,
    `Review this request: ${opts.reviewUrl}`,
    ``,
    `---`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].filter(l => l !== undefined).join("\n");

  return sendMail({
    to: opts.toEmail,
    subject: `Access request from ${opts.requesterName} — Actimise`,
    html,
    text,
  });
}

export async function sendAccessApproved(opts: {
  toEmail: string;
  toName: string;
  token: string;
}): Promise<EmailResult> {
  const url = inviteUrl(opts.token);
  const firstName = opts.toName.split(" ")[0];

  const html = emailWrap(
    "Your Actimise access is approved",
    `<h2>Your access has been approved</h2>
     <p>Hi ${firstName},</p>
     <p>Your access request to the Actimise Process Intelligence Platform has been approved.</p>
     <p>Click below to set up your account:</p>
     <div class="cta-wrap"><a href="${url}" class="cta cta-green">Set Up My Account &rarr;</a></div>
     <hr class="divider">
     <p class="link-label">Or copy this link into your browser:</p>
     <div class="link-box">${url}</div>`,
    "You received this because you requested access to Actimise."
  );

  const text = [
    `Hi ${firstName},`,
    ``,
    `Your access request to the Actimise Process Intelligence Platform has been approved.`,
    ``,
    `Set up your account here:`,
    url,
    ``,
    `---`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].join("\n");

  const result = await sendMail({
    to: opts.toEmail,
    subject: "Your Actimise access has been approved",
    html,
    text,
  });
  return { ...result, url };
}

// ── Phase / workflow notification emails ──────────────────────────────────────

const PHASE_NAMES: Record<number, string> = {
  1: "Discovery",
  2: "Capture",
  3: "Diagnose",
  4: "Design",
  5: "Planning",
  6: "Implementation",
  7: "Monitoring",
  8: "Closure",
};

export async function sendPhaseAdvancedNotification(opts: {
  toEmail: string;
  toName?: string;
  engagementTitle: string;
  fromPhase: number;
  toPhase: number;
  advancedByName: string;
  portalUrl: string;
}): Promise<void> {
  const fromLabel = PHASE_NAMES[opts.fromPhase] ?? `Phase ${opts.fromPhase}`;
  const toLabel   = PHASE_NAMES[opts.toPhase]   ?? `Phase ${opts.toPhase}`;
  const firstName = opts.toName ? opts.toName.split(" ")[0] : null;
  const greeting  = firstName ? `Hi ${firstName},` : "Hello,";

  const html = emailWrap(
    `${opts.engagementTitle} has advanced to ${toLabel}`,
    `<h2>Engagement phase advanced</h2>
     <p>${greeting}</p>
     <p>Your engagement <strong>&ldquo;${opts.engagementTitle}&rdquo;</strong> has moved to the next programme phase.</p>
     <table>
       <tr><td>Previous phase</td><td>${fromLabel}</td></tr>
       <tr><td>Current phase</td><td><strong>${toLabel}</strong></td></tr>
       <tr><td>Advanced by</td><td>${opts.advancedByName}</td></tr>
     </table>
     <p>Log in to see what has been completed and what comes next.</p>
     <div class="cta-wrap"><a href="${opts.portalUrl}" class="cta">View Engagement &rarr;</a></div>`,
    `You received this because you have access to the engagement &ldquo;${opts.engagementTitle}&rdquo; on Actimise.`
  );

  const text = [
    `Hi ${firstName ?? "there"},`,
    ``,
    `Your engagement "${opts.engagementTitle}" has moved from ${fromLabel} to ${toLabel}.`,
    `Advanced by: ${opts.advancedByName}`,
    ``,
    `Log in to see what has been completed and what comes next:`,
    opts.portalUrl,
    ``,
    `---`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].join("\n");

  await sendMail({
    to: opts.toEmail,
    subject: `${opts.engagementTitle} — Now in ${toLabel} phase`,
    html,
    text,
  });
}

export async function sendIssueResolvedNotification(opts: {
  toEmail: string;
  toName?: string;
  issueTitle: string;
  resolution: string;
  resolvedByName: string;
  engagementTitle: string;
  portalUrl: string;
}): Promise<void> {
  const firstName = opts.toName ? opts.toName.split(" ")[0] : null;
  const greeting  = firstName ? `Hi ${firstName},` : "Hello,";

  const html = emailWrap(
    `Your issue has been resolved — ${opts.issueTitle}`,
    `<h2>Your issue has been resolved</h2>
     <p>${greeting}</p>
     <p>The issue you raised on <strong>&ldquo;${opts.engagementTitle}&rdquo;</strong> has been resolved.</p>
     <table>
       <tr><td>Issue</td><td>${opts.issueTitle}</td></tr>
       <tr><td>Resolved by</td><td>${opts.resolvedByName}</td></tr>
       <tr><td>Resolution</td><td>${opts.resolution || "Resolved — see engagement for details."}</td></tr>
     </table>
     <div class="cta-wrap"><a href="${opts.portalUrl}" class="cta cta-green">View Resolution &rarr;</a></div>`,
    `You received this because you raised this issue on Actimise.`
  );

  const text = [
    `Hi ${firstName ?? "there"},`,
    ``,
    `Your issue "${opts.issueTitle}" on "${opts.engagementTitle}" has been resolved.`,
    `Resolved by: ${opts.resolvedByName}`,
    `Resolution: ${opts.resolution || "See engagement for details."}`,
    ``,
    opts.portalUrl,
    ``,
    `---`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].join("\n");

  await sendMail({
    to: opts.toEmail,
    subject: `Issue resolved: ${opts.issueTitle}`,
    html,
    text,
  });
}

export async function sendReportReadyNotification(opts: {
  toEmail: string;
  toName?: string;
  engagementTitle: string;
  reportType: string;
  portalUrl: string;
}): Promise<void> {
  const firstName = opts.toName ? opts.toName.split(" ")[0] : null;
  const greeting  = firstName ? `Hi ${firstName},` : "Hello,";

  const html = emailWrap(
    `New report available — ${opts.engagementTitle}`,
    `<h2>A new report is available</h2>
     <p>${greeting}</p>
     <p>A new <strong>${opts.reportType}</strong> has been generated for your engagement <strong>&ldquo;${opts.engagementTitle}&rdquo;</strong>.</p>
     <p>Log in to read and download the report.</p>
     <div class="cta-wrap"><a href="${opts.portalUrl}" class="cta">View Report &rarr;</a></div>`,
    `You received this because you have access to the engagement &ldquo;${opts.engagementTitle}&rdquo; on Actimise.`
  );

  const text = [
    `Hi ${firstName ?? "there"},`,
    ``,
    `A new ${opts.reportType} has been generated for "${opts.engagementTitle}".`,
    ``,
    `View the report here:`,
    opts.portalUrl,
    ``,
    `---`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].join("\n");

  await sendMail({
    to: opts.toEmail,
    subject: `New report available — ${opts.engagementTitle}`,
    html,
    text,
  });
}

export { inviteUrl };

export async function sendEngagementCompleteNotification(opts: {
  toEmail: string;
  toName?: string;
  engagementTitle: string;
  orgName: string;
  completionSummary: string;
  portalUrl: string;
}) {
  const firstName = opts.toName?.split(" ")[0];
  const greeting = firstName ? `Hi ${firstName},` : "Hi there,";
  const html = emailWrap(
    `Programme complete — ${opts.engagementTitle}`,
    `<h2>Your programme is complete — congratulations!</h2>
     <p>${greeting}</p>
     <p>We're delighted to let you know that your Actimise process improvement programme <strong>&ldquo;${opts.engagementTitle}&rdquo;</strong> for <strong>${opts.orgName}</strong> has been formally completed.</p>
     <div class="note">${opts.completionSummary.replace(/\n/g, "<br>")}</div>
     <p>All your materials — reports, SOPs, training guides, and roadmap — remain available in your portal. You can access and download them any time.</p>
     <div class="cta-wrap"><a href="${opts.portalUrl}" class="cta cta-green">View Your Programme &rarr;</a></div>
     <p>Thank you for trusting Actimise with this work. We hope the improvements make a real difference to your team.</p>
     <p>— The Actimise Team</p>`,
    `You received this because you have access to the engagement &ldquo;${opts.engagementTitle}&rdquo; on Actimise.`
  );

  const text = [
    greeting,
    ``,
    `Your process improvement programme "${opts.engagementTitle}" is now complete.`,
    ``,
    opts.completionSummary,
    ``,
    `All materials remain available in your portal:`,
    opts.portalUrl,
    ``,
    `Thank you for trusting Actimise with this work.`,
    ``,
    `— The Actimise Team`,
  ].join("\n");

  await sendMail({
    to: opts.toEmail,
    subject: `Programme complete — ${opts.engagementTitle}`,
    html,
    text,
  });
}

// ── Intake confirmation ───────────────────────────────────────────────────────

export async function sendIntakeConfirmation(opts: {
  toEmail: string;
  toName: string;
}): Promise<EmailResult> {
  const firstName = opts.toName.split(" ")[0];
  const html = emailWrap(
    "We've received your process review request",
    `<h2>Thank you for reaching out</h2>
     <p>Hi ${firstName},</p>
     <p>We've received your request for a process review and we'll be in touch within 1 business day to schedule your first session.</p>
     <div class="note">In the meantime, if you have any questions, reply to this email or contact us at info@actimise.co.uk.</div>
     <p>— The Actimise Team</p>`,
    "You received this because you submitted a process review request on Actimise."
  );
  const text = [
    `Hi ${firstName},`,
    ``,
    `Thank you for submitting your process review request. We'll be in touch within 1 business day to schedule your first session.`,
    ``,
    `If you have any questions, contact us at info@actimise.co.uk.`,
    ``,
    `— The Actimise Team`,
  ].join("\n");
  return sendMail({ to: opts.toEmail, subject: "We've received your process review request — Actimise", html, text });
}

// ── Staleness nudge emails ────────────────────────────────────────────────────

export async function sendStaleLoginNudge(opts: {
  toEmail: string;
  toName?: string;
  engagementTitle: string;
  portalUrl: string;
}): Promise<void> {
  const firstName = opts.toName?.split(" ")[0];
  const greeting = firstName ? `Hi ${firstName},` : "Hello,";
  const html = emailWrap(
    `New findings are ready — ${opts.engagementTitle}`,
    `<h2>New findings are ready for you</h2>
     <p>${greeting}</p>
     <p>Your Actimise process intelligence programme <strong>&ldquo;${opts.engagementTitle}&rdquo;</strong> has new findings and updates ready for your review.</p>
     <p>Log in to your portal to see the latest analysis, recommendations, and progress.</p>
     <div class="cta-wrap"><a href="${opts.portalUrl}" class="cta">View My Programme &rarr;</a></div>`,
    `You received this because you have access to the engagement &ldquo;${opts.engagementTitle}&rdquo; on Actimise.`
  );
  const text = [`${greeting}`, ``, `Your engagement "${opts.engagementTitle}" has new findings ready. Log in to review them:`, opts.portalUrl, ``, `---`, `Actimise Process Intelligence`].join("\n");
  await sendMail({ to: opts.toEmail, subject: `New findings ready — ${opts.engagementTitle}`, html, text });
}

export async function sendAnalysisReadyNudge(opts: {
  toEmail: string;
  toName?: string;
  engagementTitle: string;
  portalUrl: string;
}): Promise<void> {
  const firstName = opts.toName?.split(" ")[0];
  const greeting = firstName ? `Hi ${firstName},` : "Hello,";
  const html = emailWrap(
    `Your diagnosis is ready — ${opts.engagementTitle}`,
    `<h2>Your process diagnosis is ready</h2>
     <p>${greeting}</p>
     <p>The process analysis for <strong>&ldquo;${opts.engagementTitle}&rdquo;</strong> is complete. Your consultant has identified the root causes of your process inefficiencies — here's what they found.</p>
     <p>Log in to see your full diagnosis, including root causes, key findings, and the business case for improvement.</p>
     <div class="cta-wrap"><a href="${opts.portalUrl}" class="cta">View My Diagnosis &rarr;</a></div>`,
    `You received this because you have access to the engagement &ldquo;${opts.engagementTitle}&rdquo; on Actimise.`
  );
  const text = [`${greeting}`, ``, `Your process diagnosis for "${opts.engagementTitle}" is ready. View it here:`, opts.portalUrl, ``, `---`, `Actimise Process Intelligence`].join("\n");
  await sendMail({ to: opts.toEmail, subject: `Your diagnosis is ready — ${opts.engagementTitle}`, html, text });
}

export async function sendPhaseStallNudge(opts: {
  toEmail: string;
  toName?: string;
  engagementTitle: string;
  currentPhase: number;
  portalUrl: string;
}): Promise<void> {
  const firstName = opts.toName?.split(" ")[0];
  const greeting = firstName ? `Hi ${firstName},` : "Hello,";
  const phaseName = { 1: "Discovery", 2: "Capture", 3: "Diagnose", 4: "Design", 5: "Planning", 6: "Enable", 7: "Implement", 8: "Measure" }[opts.currentPhase] ?? `Phase ${opts.currentPhase}`;
  const html = emailWrap(
    `Your programme needs attention — ${opts.engagementTitle}`,
    `<h2>Your programme needs your attention</h2>
     <p>${greeting}</p>
     <p>Your Actimise programme <strong>&ldquo;${opts.engagementTitle}&rdquo;</strong> is currently in the <strong>${phaseName}</strong> phase and hasn't advanced recently. Your consultant may be waiting for input from you.</p>
     <p>Log in to review the current phase, leave feedback, or contact your consultant.</p>
     <div class="cta-wrap"><a href="${opts.portalUrl}" class="cta">View My Programme &rarr;</a></div>`,
    `You received this because you have access to the engagement &ldquo;${opts.engagementTitle}&rdquo; on Actimise.`
  );
  const text = [`${greeting}`, ``, `Your programme "${opts.engagementTitle}" is in ${phaseName} phase and needs your attention:`, opts.portalUrl, ``, `---`, `Actimise Process Intelligence`].join("\n");
  await sendMail({ to: opts.toEmail, subject: `Your programme needs attention — ${opts.engagementTitle}`, html, text });
}

export async function sendPasswordResetEmail(opts: {
  toEmail: string;
  toName?: string;
  resetUrl: string;
}): Promise<EmailResult> {
  const firstName = opts.toName?.split(" ")[0];
  const greeting = firstName ? `Hi ${firstName},` : "Hello,";
  const html = emailWrap(
    "Reset your Actimise password",
    `<h2>Reset your password</h2>
     <p>${greeting}</p>
     <p>We received a request to reset your Actimise client portal password. Click the button below to choose a new one. This link expires in <strong>24 hours</strong>.</p>
     <div class="cta-wrap"><a href="${opts.resetUrl}" class="cta">Reset My Password &rarr;</a></div>
     <hr class="divider">
     <p class="link-label">If the button doesn't work, copy and paste this link into your browser:</p>
     <p class="link-box">${opts.resetUrl}</p>
     <p style="font-size:13px;color:#6b7280;">If you didn't request a password reset, you can safely ignore this email — your password won't change.</p>`,
    `You received this because a password reset was requested for your Actimise account.`
  );
  const text = [`${greeting}`, ``, `Reset your Actimise password using the link below (expires in 24 hours):`, ``, opts.resetUrl, ``, `If you didn't request this, ignore this email.`, ``, `---`, `Actimise Process Intelligence`].join("\n");
  return sendMail({ to: opts.toEmail, subject: "Reset your Actimise password", html, text });
}

export async function sendEngagementRequestNotification(opts: {
  toEmail: string;
  toName?: string;
  clientName: string;
  clientEmail: string;
  companyName: string;
  sector?: string;
  size?: string;
  engagementTitle?: string;
  message?: string;
  requestId: number;
}): Promise<EmailResult> {
  const greeting = opts.toName ? `Hi ${opts.toName.split(" ")[0]},` : "Hello,";
  const consoleUrl = `${APP_URL}/console/engagement-requests`;
  const html = emailWrap(
    "New Engagement Request",
    `<h2>New Engagement Request</h2>
    <p>${greeting}</p>
    <p>A client has requested a new process improvement engagement. Please review and set it up at your convenience.</p>
    <table>
      <tr><td>Client</td><td>${opts.clientName} (${opts.clientEmail})</td></tr>
      <tr><td>Company</td><td>${opts.companyName}</td></tr>
      ${opts.sector ? `<tr><td>Sector</td><td>${opts.sector}</td></tr>` : ""}
      ${opts.size ? `<tr><td>Company size</td><td>${opts.size}</td></tr>` : ""}
      ${opts.engagementTitle ? `<tr><td>Requested title</td><td>${opts.engagementTitle}</td></tr>` : ""}
    </table>
    ${opts.message ? `<div class="note"><strong>Message from client:</strong><br>${opts.message}</div>` : ""}
    <div class="cta-wrap"><a href="${consoleUrl}" class="cta">Review Request</a></div>`,
    "This notification was sent because a client submitted an engagement request on the Actimise platform."
  );
  const text = [
    greeting, "",
    `New engagement request from ${opts.clientName} (${opts.clientEmail}).`,
    `Company: ${opts.companyName}`,
    opts.sector ? `Sector: ${opts.sector}` : "",
    opts.message ? `Message: ${opts.message}` : "",
    "",
    `Review at: ${consoleUrl}`,
    "", "---", "Actimise Process Intelligence",
  ].filter(Boolean).join("\n");
  return sendMail({ to: opts.toEmail, subject: `New engagement request — ${opts.companyName}`, html, text });
}

export async function sendEngagementRequestOutcome(opts: {
  toEmail: string;
  toName?: string;
  approved: boolean;
  companyName: string;
  consultantNotes?: string;
  engagementId?: number;
}): Promise<EmailResult> {
  const greeting = opts.toName ? `Hi ${opts.toName.split(" ")[0]},` : "Hello,";
  const portalUrl = opts.engagementId ? `${APP_URL}/portal/engagement/${opts.engagementId}/discovery` : `${APP_URL}/portal/dashboard`;
  const subject = opts.approved
    ? `Your engagement request has been approved — ${opts.companyName}`
    : `Your engagement request — ${opts.companyName}`;
  const html = emailWrap(
    subject,
    opts.approved
      ? `<h2>Your Request Has Been Approved</h2>
         <p>${greeting}</p>
         <p>Great news — your request for a process improvement engagement for <strong>${opts.companyName}</strong> has been approved. Your programme workspace is ready and your consultant will be in touch shortly.</p>
         ${opts.consultantNotes ? `<div class="note"><strong>Note from your consultant:</strong><br>${opts.consultantNotes}</div>` : ""}
         <div class="cta-wrap"><a href="${portalUrl}" class="cta">Open Your Programme</a></div>`
      : `<h2>Engagement Request Update</h2>
         <p>${greeting}</p>
         <p>Thank you for your interest in a process improvement engagement for <strong>${opts.companyName}</strong>. Unfortunately we are unable to proceed with this request at this time.</p>
         ${opts.consultantNotes ? `<div class="note"><strong>Note from your consultant:</strong><br>${opts.consultantNotes}</div>` : ""}
         <p>If you have questions, please reach out to your Actimise contact directly.</p>`,
    "This notification was sent because your engagement request was reviewed on the Actimise platform."
  );
  const text = [
    greeting, "",
    opts.approved
      ? `Your engagement request for ${opts.companyName} has been approved. Your workspace is ready.`
      : `Your engagement request for ${opts.companyName} could not be approved at this time.`,
    opts.consultantNotes ? `\nNote from your consultant: ${opts.consultantNotes}` : "",
    opts.approved ? `\nOpen your programme: ${portalUrl}` : "",
    "", "---", "Actimise Process Intelligence",
  ].filter(Boolean).join("\n");
  return sendMail({ to: opts.toEmail, subject, html, text });
}

// ── Part 6: Client onboarding emails ─────────────────────────────────────────

export async function sendPortalWelcomeEmail(opts: {
  toEmail: string;
  toName: string;
  engagementTitle: string;
  portalUrl: string;
  consultantName: string;
}): Promise<EmailResult> {
  const firstName = opts.toName.split(" ")[0];
  const html = emailWrap(
    "Your Actimise programme has started",
    `<h2>Welcome to your Actimise programme</h2>
     <p>Hi ${firstName},</p>
     <p>Your process improvement programme, <strong>&ldquo;${opts.engagementTitle}&rdquo;</strong>, has officially started. Your consultant is <strong>${opts.consultantName}</strong>, who will guide you through every stage.</p>
     <p><strong>What happens in week 1:</strong></p>
     <ul style="color:#374151;line-height:1.7;padding-left:18px">
       <li>Your consultant will review your programme scope and contact you to confirm the discovery interview</li>
       <li>You&rsquo;ll complete a short online discovery session through the portal (about 15&ndash;20 minutes)</li>
       <li>We will begin mapping your current process and identifying areas for improvement</li>
     </ul>
     <p><strong>To prepare, please have the following to hand:</strong></p>
     <ol style="color:#374151;line-height:1.7;padding-left:18px">
       <li>A rough estimate of how many times this process runs per month (volume)</li>
       <li>An idea of how long the process typically takes end-to-end (cycle time)</li>
       <li>The name of the person ultimately responsible for this process (process owner)</li>
       <li>A list of the main systems used in the process (e.g. ERP, CRM, spreadsheets)</li>
     </ol>
     <div class="cta-wrap"><a href="${opts.portalUrl}" class="cta">Open Your Programme &rarr;</a></div>`,
    "You received this because you have been given access to the Actimise Process Intelligence Platform."
  );
  const text = [
    `Hi ${firstName},`,
    ``,
    `Your programme "${opts.engagementTitle}" has started. Your consultant is ${opts.consultantName}.`,
    ``,
    `What happens in week 1:`,
    `- Your consultant will confirm your discovery interview`,
    `- You'll complete a 15-20 minute discovery session online`,
    `- We begin mapping your process`,
    ``,
    `To prepare, have ready: volume, cycle time, process owner, systems list.`,
    ``,
    `Open your programme: ${opts.portalUrl}`,
    ``,
    `---`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].join("\n");
  return sendMail({ to: opts.toEmail, subject: "Your Actimise programme has started", html, text });
}

export async function sendDiscoveryReminderEmail(opts: {
  toEmail: string;
  toName: string;
  engagementTitle: string;
  portalUrl: string;
}): Promise<EmailResult> {
  const firstName = opts.toName.split(" ")[0];
  const html = emailWrap(
    "Your Discovery interview is waiting — 15 minutes is all it takes",
    `<h2>Your discovery interview is ready</h2>
     <p>Hi ${firstName},</p>
     <p>Your programme <strong>&ldquo;${opts.engagementTitle}&rdquo;</strong> is ready for you to complete the discovery interview. It takes about 15&ndash;20 minutes and can be done entirely in the portal.</p>
     <p>Your answers will shape everything that follows — the better we understand your process, the sharper our recommendations will be.</p>
     <div class="cta-wrap"><a href="${opts.portalUrl}" class="cta">Start Discovery Now &rarr;</a></div>
     <p style="font-size:13px;color:#6b7280">If you have any questions before starting, reply to this email or contact your consultant directly.</p>`,
    "You received this reminder because you have an active programme on the Actimise platform."
  );
  const text = [
    `Hi ${firstName},`,
    ``,
    `Your discovery interview for "${opts.engagementTitle}" is ready. It takes 15-20 minutes in the portal.`,
    ``,
    `Start here: ${opts.portalUrl}`,
    ``,
    `---`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].join("\n");
  return sendMail({ to: opts.toEmail, subject: "Your Discovery interview is waiting — 15 minutes is all it takes", html, text });
}

/**
 * Trial welcome email — sent immediately after account creation with one-time credentials.
 * Raw password is passed here and MUST NOT be logged or persisted anywhere else.
 */
export async function sendTrialWelcomeEmail(opts: {
  to: string;
  name: string;
  companyName: string;
  portalUrl: string;
  email: string;
  password: string;
}): Promise<EmailResult> {
  const html = emailWrap(
    "Your Actimise Free Trial is ready",
    `
    <h2>Welcome to your free process diagnostic, ${opts.name.split(" ")[0]}!</h2>
    <p>Your Actimise trial engagement for <strong>${opts.companyName}</strong> has been created. It takes around 20–30 minutes to complete the initial discovery interview and you'll receive your diagnostic results immediately.</p>
    <div class="note">
      <p style="margin:0"><strong>Keep this email safe</strong> — it contains your one-time login details. You can change your password after signing in.</p>
    </div>
    <table>
      <tr><td>Portal URL</td><td><a href="${opts.portalUrl}">${opts.portalUrl}</a></td></tr>
      <tr><td>Email</td><td>${opts.email}</td></tr>
      <tr><td>Password</td><td><code style="background:#f3f4f6;padding:2px 6px;border-radius:3px;font-size:13px">${opts.password}</code></td></tr>
    </table>
    <div class="cta-wrap"><a class="cta" href="${opts.portalUrl}">Sign in &amp; start your diagnostic →</a></div>
    <p style="font-size:13px;color:#6b7280">Once you complete the interview, your process health score and gap summary are generated immediately — no waiting. Book a consultation from inside the portal to unlock the full root cause analysis and recommendations.</p>
    `,
    `Questions? Reply to this email or contact us at <a href="mailto:hello@actimise.co.uk">hello@actimise.co.uk</a> — we respond within one business day.`,
  );

  const text = [
    `Welcome to your Actimise free process diagnostic, ${opts.name.split(" ")[0]}!`,
    ``,
    `Your trial engagement for ${opts.companyName} is ready. Complete the discovery interview (20–30 minutes) to receive your diagnostic results.`,
    ``,
    `Portal URL: ${opts.portalUrl}`,
    `Email: ${opts.email}`,
    `Password: ${opts.password}`,
    ``,
    `Keep this email safe — these are your one-time login credentials.`,
    ``,
    `Questions? Contact hello@actimise.co.uk`,
    ``,
    `---`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].join("\n");

  return sendMail({
    to: opts.to,
    subject: "You're in — start your free process diagnostic now",
    html,
    text,
  });
}

/**
 * Trial reminder email — sent by a consultant to nudge the trial user.
 */
export async function sendTrialReminderEmail(opts: {
  to: string;
  name: string;
  companyName: string;
  portalUrl: string;
}): Promise<EmailResult> {
  const html = emailWrap(
    "Your process diagnostic is still waiting",
    `
    <h2>Still thinking it over, ${opts.name.split(" ")[0]}?</h2>
    <p>Your free process diagnostic for <strong>${opts.companyName}</strong> is ready whenever you are. The discovery interview takes around 20–30 minutes and you'll receive structured insights immediately.</p>
    <div class="cta-wrap"><a class="cta" href="${opts.portalUrl}">Resume your diagnostic →</a></div>
    <p style="font-size:13px;color:#6b7280">If you have any questions before starting, reply to this email and we'll help you get set up.</p>
    `,
    `Actimise Process Intelligence | <a href="mailto:info@actimise.co.uk">info@actimise.co.uk</a>`,
  );

  const text = [
    `Still thinking it over, ${opts.name.split(" ")[0]}?`,
    ``,
    `Your free process diagnostic for ${opts.companyName} is ready whenever you are.`,
    `Sign in here: ${opts.portalUrl}`,
    ``,
    `Any questions? Reply to this email.`,
    ``,
    `---`,
    `Actimise Process Intelligence | info@actimise.co.uk`,
  ].join("\n");

  return sendMail({
    to: opts.to,
    subject: "Your Actimise process diagnostic is still waiting for you",
    html,
    text,
  });
}

/**
 * Verify the SMTP connection — called on startup to surface mis-configuration early.
 */
export async function verifySmtpConnection(): Promise<boolean> {
  const diagnostics = getEmailDiagnostics();
  const result = await verifyEmailConnection();
  if (!result.sent) {
    if (result.code === "smtp_not_configured") {
      console.warn(`[email] SMTP not configured - missing ${diagnostics.missing.join(", ")}.`);
    } else {
      console.error(`[email] SMTP connection failed (${diagnostics.host}:${diagnostics.port} as ${diagnostics.smtpUser ?? "unknown"}): ${result.error}`);
    }
    return false;
  }
  console.info(`[email] SMTP connected (${diagnostics.host}:${diagnostics.port}) as ${diagnostics.smtpUser ?? "configured user"}`);
  return true;
}

export async function sendTrialDiscoveryCompleteNotification(opts: {
  adminEmail: string;
  trialUserName: string;
  trialUserEmail: string;
  companyName: string;
  engagementId: number;
  consoleUrl: string;
  targetProcess: string | null;
  problemStatement: string | null;
}): Promise<void> {
  const html = emailWrap(
    `Free trial completed — ${opts.companyName}`,
    `<h2>A free trial user has completed Discovery</h2>
     <p>A prospect just finished their AI discovery interview. Here are the details:</p>
     <table>
       <tr><td>Name</td><td>${opts.trialUserName}</td></tr>
       <tr><td>Email</td><td>${opts.trialUserEmail}</td></tr>
       <tr><td>Company</td><td>${opts.companyName}</td></tr>
       ${opts.targetProcess ? `<tr><td>Process</td><td>${opts.targetProcess}</td></tr>` : ""}
       ${opts.problemStatement ? `<tr><td>Problem</td><td>${opts.problemStatement}</td></tr>` : ""}
     </table>
     <p>Follow up now while they're still engaged — view their engagement in the console to see what was captured.</p>
     <div class="cta-wrap"><a href="${opts.consoleUrl}" class="cta">View in Console &rarr;</a></div>`,
    `This is an internal Actimise notification.`
  );
  const text = [
    `Free trial completed — ${opts.companyName}`,
    ``,
    `Name: ${opts.trialUserName}`,
    `Email: ${opts.trialUserEmail}`,
    `Company: ${opts.companyName}`,
    opts.targetProcess ? `Process: ${opts.targetProcess}` : ``,
    opts.problemStatement ? `Problem: ${opts.problemStatement}` : ``,
    ``,
    `View in console: ${opts.consoleUrl}`,
    ``,
    `---`,
    `Actimise Process Intelligence`,
  ].filter(line => line !== null && line !== undefined).join("\n");
  await sendMail({
    to: opts.adminEmail,
    subject: `Free trial completed — ${opts.companyName}`,
    html,
    text,
  });
}
