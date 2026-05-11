import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { db } from "@workspace/db";
import { accessRequestsTable } from "@workspace/db";
import { getDefaultNotificationEmail, sendAccessRequestNotification, sendIntakeConfirmation } from "../lib/email";
import { requireAuth } from "../lib/auth";
import { getNotifySettings, postToSlack } from "../lib/slack";

const router = Router();

const intakeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: "Too many submissions. Please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Public intake form submission — no auth required
router.post("/intake", intakeLimiter, async (req, res): Promise<void> => {
  const {
    name, email, company, jobTitle, phone,
    sector, companySize, country,
    targetProcess, problemStatement, urgency,
    consentGiven,
  } = req.body;

  if (!name?.trim() || !email?.trim() || !company?.trim() || !jobTitle?.trim()) {
    res.status(400).json({ error: "Name, email, company and job title are required" }); return;
  }
  if (!consentGiven) {
    res.status(400).json({ error: "Consent must be given" }); return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: "Invalid email address" }); return;
  }

  try {
    const [request] = await db.insert(accessRequestsTable).values({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      company: company.trim(),
      jobTitle: jobTitle.trim(),
      phone: phone?.trim() || null,
      sector: sector?.trim() || null,
      companySize: companySize?.trim() || null,
      country: country?.trim() || null,
      targetProcess: targetProcess?.trim() || null,
      problemStatement: problemStatement?.trim() || null,
      urgency: urgency?.trim() || null,
      source: "intake_form",
      status: "pending",
    }).returning();

    const appUrl = process.env.PUBLIC_APP_URL ?? process.env.APP_URL ?? "https://actimise.replit.app";
    const reviewUrl = `${appUrl}/console/users?tab=intake`;

    // Fire email and Slack based on configured notification settings
    const notify = await getNotifySettings();

    if (notify.notifyEmailNewIntake) {
      const notifyEmail = getDefaultNotificationEmail();
      sendAccessRequestNotification({
        toEmail: notifyEmail,
        requesterName: name.trim(),
        requesterEmail: email.trim().toLowerCase(),
        company: company.trim(),
        jobTitle: jobTitle.trim(),
        message: [
          targetProcess ? `Process: ${targetProcess}` : null,
          problemStatement ? `Problem: ${problemStatement}` : null,
          urgency ? `Urgency: ${urgency}` : null,
        ].filter(Boolean).join(" | ") || undefined,
        reviewUrl,
      }).then(result => {
        if (!result.sent) console.error(`[intake] notification email failed: ${result.error ?? result.code}`);
      }).catch(err => console.error("[intake] email error:", err));
    }

    if (notify.notifySlackNewIntake) {
      postToSlack(
        `🆕 *New intake request* — ${name.trim()} (${company.trim()})`,
        [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*New process improvement request received*\n*Company:* ${company.trim()}\n*Contact:* ${name.trim()} — ${jobTitle.trim()}\n*Email:* ${email.trim().toLowerCase()}${sector ? `\n*Sector:* ${sector}` : ""}${targetProcess ? `\n*Process:* ${targetProcess}` : ""}${urgency ? `\n*Urgency:* ${urgency}` : ""}`,
            },
          },
          {
            type: "actions",
            elements: [{
              type: "button",
              text: { type: "plain_text", text: "Review in Console" },
              url: reviewUrl,
              style: "primary",
            }],
          },
        ]
      );
    }

    // Always send confirmation to the submitter
    sendIntakeConfirmation({
      toEmail: email.trim().toLowerCase(),
      toName: name.trim(),
    }).then(result => {
      if (!result.sent) console.error(`[intake] confirmation email failed: ${result.error ?? result.code}`);
    }).catch(err => console.error("[intake] confirmation email error:", err));

    res.status(201).json({ ok: true, id: request.id });
  } catch (err: any) {
    if (err.code === "23505") {
      res.status(409).json({ error: "A request from this email address already exists" }); return;
    }
    console.error("[intake]", err);
    res.status(500).json({ error: "Failed to submit request" });
  }
});

// List intake requests (consultants only)
router.get("/intake", requireAuth, async (req, res): Promise<void> => {
  const requests = await db.select().from(accessRequestsTable)
    .orderBy(accessRequestsTable.createdAt);
  const intakeOnly = requests.filter(r => r.source === "intake_form");
  res.json(intakeOnly);
});

export default router;
