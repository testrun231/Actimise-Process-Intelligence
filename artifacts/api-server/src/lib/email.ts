import { Resend } from "resend";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM = process.env.EMAIL_FROM ?? "Actimise <noreply@actimise.co.uk>";
const APP_URL = process.env.APP_URL ?? "https://actimise.replit.app";

export type EmailResult = { sent: boolean; url?: string };

function inviteUrl(token: string) {
  return `${APP_URL}/portal/accept-invite?token=${token}`;
}

export async function sendClientInvite(opts: {
  toEmail: string;
  toName?: string;
  fromName: string;
  token: string;
  message?: string;
  engagementTitle?: string;
}): Promise<EmailResult> {
  const url = inviteUrl(opts.token);
  if (!resend) return { sent: false, url };

  const greeting = opts.toName ? `Hi ${opts.toName.split(" ")[0]},` : "Hello,";
  const context = opts.engagementTitle ? ` to collaborate on <strong>${opts.engagementTitle}</strong>` : "";
  const personalNote = opts.message ? `<p style="margin:16px 0;padding:12px 16px;background:#f8f9fa;border-left:3px solid #6366f1;border-radius:4px;font-style:italic;color:#374151;">"${opts.message}"</p>` : "";

  const html = `
<!DOCTYPE html><html>
<head><meta charset="utf-8"><style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f9fafb;margin:0;padding:0}
  .wrap{max-width:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.1)}
  .header{background:#0f172a;padding:28px 36px;display:flex;align-items:center;gap:12px}
  .logo{width:36px;height:36px;background:#6366f1;border-radius:8px;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:18px}
  .brand{color:#fff;font-size:18px;font-weight:600;letter-spacing:-.3px}
  .body{padding:36px}
  p{color:#374151;line-height:1.6;margin:12px 0;font-size:15px}
  .cta{display:inline-block;margin:24px 0;padding:14px 28px;background:#6366f1;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;font-size:15px}
  .foot{padding:16px 36px 28px;font-size:12px;color:#9ca3af}
  .link-box{margin:16px 0;padding:12px;background:#f3f4f6;border-radius:6px;word-break:break-all;font-family:monospace;font-size:12px;color:#4b5563}
</style></head>
<body>
<div class="wrap">
  <div class="header">
    <div class="logo">A</div>
    <span class="brand">Actimise</span>
  </div>
  <div class="body">
    <p>${greeting}</p>
    <p><strong>${opts.fromName}</strong> has invited you${context} on the <strong>Actimise Process Intelligence Platform</strong>.</p>
    ${personalNote}
    <p>Click the button below to confirm your account and set your password. This link expires in 7 days.</p>
    <a href="${url}" class="cta">Accept Invitation</a>
    <p style="font-size:13px;color:#6b7280">Or copy this link into your browser:</p>
    <div class="link-box">${url}</div>
  </div>
  <div class="foot">You received this because ${opts.fromName} sent you an invite. If you were not expecting this, you can safely ignore it.</div>
</div>
</body></html>`;

  const { error } = await resend.emails.send({
    from: FROM,
    to: opts.toEmail,
    subject: `${opts.fromName} invited you to Actimise`,
    html,
  });

  if (error) {
    console.error("[email] send failed:", error);
    return { sent: false, url };
  }
  return { sent: true, url };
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
  if (!resend) return { sent: false, url };

  const greeting = opts.toName ? `Hi ${opts.toName.split(" ")[0]},` : "Hello,";
  const personalNote = opts.message ? `<p style="margin:16px 0;padding:12px 16px;background:#f8f9fa;border-left:3px solid #6366f1;border-radius:4px;font-style:italic;color:#374151;">"${opts.message}"</p>` : "";

  const html = `
<!DOCTYPE html><html>
<head><meta charset="utf-8"><style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f9fafb;margin:0;padding:0}
  .wrap{max-width:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.1)}
  .header{background:#0f172a;padding:28px 36px}
  .brand{color:#fff;font-size:18px;font-weight:600}
  .body{padding:36px}
  p{color:#374151;line-height:1.6;margin:12px 0;font-size:15px}
  .cta{display:inline-block;margin:24px 0;padding:14px 28px;background:#6366f1;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;font-size:15px}
  .foot{padding:16px 36px 28px;font-size:12px;color:#9ca3af}
  .link-box{margin:16px 0;padding:12px;background:#f3f4f6;border-radius:6px;word-break:break-all;font-family:monospace;font-size:12px;color:#4b5563}
</style></head>
<body>
<div class="wrap">
  <div class="header"><span class="brand">Actimise</span></div>
  <div class="body">
    <p>${greeting}</p>
    <p>You have been invited by <strong>${opts.fromName}</strong> to join the engagement <strong>"${opts.engagementTitle}"</strong> on the Actimise Process Intelligence Platform.</p>
    ${personalNote}
    <p>Click below to set up your account and get started. This link expires in 7 days.</p>
    <a href="${url}" class="cta">Join Engagement</a>
    <div class="link-box">${url}</div>
  </div>
  <div class="foot">You received this because ${opts.fromName} added you to their engagement.</div>
</div>
</body></html>`;

  const { error } = await resend.emails.send({
    from: FROM,
    to: opts.toEmail,
    subject: `Join "${opts.engagementTitle}" on Actimise`,
    html,
  });

  if (error) {
    console.error("[email] collab send failed:", error);
    return { sent: false, url };
  }
  return { sent: true, url };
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
  if (!resend) return;

  const html = `
<!DOCTYPE html><html>
<head><meta charset="utf-8"><style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f9fafb}
  .wrap{max-width:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.1)}
  .header{background:#0f172a;padding:28px 36px}
  .brand{color:#fff;font-size:18px;font-weight:600}
  .body{padding:36px}
  p{color:#374151;line-height:1.6;margin:12px 0;font-size:15px}
  table{width:100%;border-collapse:collapse;margin:16px 0}
  td{padding:8px 12px;font-size:14px;border-bottom:1px solid #f3f4f6;color:#374151}
  td:first-child{font-weight:600;color:#6b7280;width:35%}
  .cta{display:inline-block;margin:20px 0;padding:12px 24px;background:#6366f1;color:#fff;text-decoration:none;border-radius:8px;font-weight:600}
</style></head>
<body>
<div class="wrap">
  <div class="header"><span class="brand">Actimise — New Access Request</span></div>
  <div class="body">
    <p>A new access request has come in from <strong>${opts.requesterName}</strong>:</p>
    <table>
      <tr><td>Name</td><td>${opts.requesterName}</td></tr>
      <tr><td>Email</td><td>${opts.requesterEmail}</td></tr>
      <tr><td>Company</td><td>${opts.company}</td></tr>
      <tr><td>Job Title</td><td>${opts.jobTitle}</td></tr>
      ${opts.message ? `<tr><td>Message</td><td>${opts.message}</td></tr>` : ""}
    </table>
    <a href="${opts.reviewUrl}" class="cta">Review Request</a>
  </div>
</div>
</body></html>`;

  await resend.emails.send({
    from: FROM,
    to: opts.toEmail,
    subject: `New access request from ${opts.requesterName}`,
    html,
  });
}

export async function sendAccessApproved(opts: {
  toEmail: string;
  toName: string;
  token: string;
}): Promise<EmailResult> {
  const url = inviteUrl(opts.token);
  if (!resend) return { sent: false, url };

  const html = `
<!DOCTYPE html><html>
<head><meta charset="utf-8"><style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f9fafb}
  .wrap{max-width:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.1)}
  .header{background:#0f172a;padding:28px 36px}
  .brand{color:#fff;font-size:18px;font-weight:600}
  .body{padding:36px}
  p{color:#374151;line-height:1.6;margin:12px 0;font-size:15px}
  .cta{display:inline-block;margin:24px 0;padding:14px 28px;background:#16a34a;color:#fff;text-decoration:none;border-radius:8px;font-weight:600}
  .link-box{margin:16px 0;padding:12px;background:#f3f4f6;border-radius:6px;word-break:break-all;font-family:monospace;font-size:12px;color:#4b5563}
</style></head>
<body>
<div class="wrap">
  <div class="header"><span class="brand">Actimise</span></div>
  <div class="body">
    <p>Hi ${opts.toName.split(" ")[0]},</p>
    <p>Great news — your access request to the Actimise Process Intelligence Platform has been <strong>approved</strong>.</p>
    <p>Click below to set up your account and get started:</p>
    <a href="${url}" class="cta">Set Up My Account</a>
    <div class="link-box">${url}</div>
  </div>
</div>
</body></html>`;

  const { error } = await resend.emails.send({
    from: FROM,
    to: opts.toEmail,
    subject: "Your Actimise access request has been approved",
    html,
  });

  return { sent: !error, url };
}

export { inviteUrl };
