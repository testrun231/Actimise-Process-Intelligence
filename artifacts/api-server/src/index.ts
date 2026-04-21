import app from "./app";
import { logger } from "./lib/logger";
import { verifySmtpConnection, sendStaleLoginNudge, sendAnalysisReadyNudge, sendPhaseStallNudge, sendDiscoveryReminderEmail, sendTrialReminderEmail } from "./lib/email";
import { db } from "@workspace/db";
import { engagementsTable, engagementAccessTable, usersTable, analysisResultsTable, stalenessNudgesTable, settingsTable, discoverySessionsTable, discoveryMessagesTable } from "@workspace/db";
import { eq, and, lte, isNull, lt } from "drizzle-orm";

const REQUIRED_VARS = ["DATABASE_URL", "SESSION_SECRET", "ENCRYPTION_KEY"];
const missing = REQUIRED_VARS.filter(v => !process.env[v]);

if (missing.length > 0) {
  if (process.env.NODE_ENV === "production") {
    console.error("❌ FATAL — Missing required environment variables:", missing.join(", "));
    process.exit(1);
  } else {
    console.warn("⚠️  SETUP REQUIRED — Missing environment variables:", missing.join(", "));
    console.warn("   Run: pnpm --filter @workspace/scripts run setup");
    console.warn("   Or add them manually in Replit Secrets (padlock icon in sidebar)");
  }
}

const rawPort = process.env["PORT"] ?? "8080";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const APP_URL = process.env.APP_URL ?? "https://actimise.replit.app";

async function wasNudgeSentRecently(engagementId: number, userId: number, nudgeType: string): Promise<boolean> {
  const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const [row] = await db.select().from(stalenessNudgesTable).where(
    and(
      eq(stalenessNudgesTable.engagementId, engagementId),
      eq(stalenessNudgesTable.userId, userId),
      eq(stalenessNudgesTable.nudgeType, nudgeType),
      lte(cutoff, stalenessNudgesTable.sentAt)
    )
  );
  return !!row;
}

async function recordNudge(engagementId: number, userId: number, nudgeType: string, phase: number): Promise<void> {
  await db.insert(stalenessNudgesTable).values({ engagementId, userId, nudgeType, phase });
}

async function runStalenessCheck(): Promise<void> {
  try {
    const [settings] = await db.select().from(settingsTable);
    if (!settings?.nudgesEnabled) return;

    const now = Date.now();
    const day14 = new Date(now - 14 * 24 * 60 * 60 * 1000);
    const day7 = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const day21 = new Date(now - 21 * 24 * 60 * 60 * 1000);

    const activeEngagements = await db.select().from(engagementsTable).where(eq(engagementsTable.status, "active"));

    for (const eng of activeEngagements) {
      const portalUrl = `${APP_URL}/portal/engagement/${eng.id}/discovery`;

      // Get all client users on this engagement
      const accessRows = await db.select({
        userId: engagementAccessTable.userId,
        userName: usersTable.name,
        userEmail: usersTable.email,
        userRole: usersTable.role,
        userUpdatedAt: usersTable.updatedAt,
      }).from(engagementAccessTable)
        .innerJoin(usersTable, eq(usersTable.id, engagementAccessTable.userId))
        .where(eq(engagementAccessTable.engagementId, eng.id));

      const clientUsers = accessRows.filter(u => u.userRole === "client_owner" || u.userRole === "client_viewer");

      for (const u of clientUsers) {
        // Check 1: user hasn't logged in for 14+ days
        if (settings.nudgeLoginEnabled && u.userUpdatedAt < day14) {
          const alreadySent = await wasNudgeSentRecently(eng.id, u.userId, "stale_login");
          if (!alreadySent) {
            await sendStaleLoginNudge({ toEmail: u.userEmail, toName: u.userName, engagementTitle: eng.title, portalUrl });
            await recordNudge(eng.id, u.userId, "stale_login", eng.currentPhase);
            logger.info({ engId: eng.id, userId: u.userId }, "Sent stale login nudge");
          }
        }

        // Check 2: analysis generated 7+ days ago but no view recorded
        if (settings.nudgeAnalysisEnabled) {
          const [analysis] = await db.select().from(analysisResultsTable).where(eq(analysisResultsTable.engagementId, eng.id));
          if (analysis && analysis.updatedAt < day7) {
            const alreadySent = await wasNudgeSentRecently(eng.id, u.userId, "analysis_ready");
            if (!alreadySent) {
              await sendAnalysisReadyNudge({ toEmail: u.userEmail, toName: u.userName, engagementTitle: eng.title, portalUrl: `${APP_URL}/portal/engagement/${eng.id}/analysis` });
              await recordNudge(eng.id, u.userId, "analysis_ready", eng.currentPhase);
              logger.info({ engId: eng.id, userId: u.userId }, "Sent analysis ready nudge");
            }
          }
        }

        // Check 3: phase has not advanced in 21+ days
        if (settings.nudgePhaseStallEnabled && eng.updatedAt < day21) {
          const alreadySent = await wasNudgeSentRecently(eng.id, u.userId, "phase_stall");
          if (!alreadySent) {
            await sendPhaseStallNudge({ toEmail: u.userEmail, toName: u.userName, engagementTitle: eng.title, currentPhase: eng.currentPhase, portalUrl });
            await recordNudge(eng.id, u.userId, "phase_stall", eng.currentPhase);
            logger.info({ engId: eng.id, userId: u.userId }, "Sent phase stall nudge");
          }
        }
      }
    }
    // Check 4: Discovery not started after 3 days (phase 1 engagements)
    const day3 = new Date(now - 3 * 24 * 60 * 60 * 1000);
    const phase1Engs = activeEngagements.filter(e => e.currentPhase === 1 && e.createdAt < day3);
    for (const eng of phase1Engs) {
      const [discSession] = await db.select({ id: discoverySessionsTable.id })
        .from(discoverySessionsTable)
        .where(eq(discoverySessionsTable.engagementId, eng.id));
      if (discSession) continue; // discovery started

      const portalUrl = `${APP_URL}/portal/engagement/${eng.id}/discovery`;
      const accessRows2 = await db.select({
        userId: engagementAccessTable.userId,
        userName: usersTable.name,
        userEmail: usersTable.email,
        userRole: usersTable.role,
      }).from(engagementAccessTable)
        .innerJoin(usersTable, eq(usersTable.id, engagementAccessTable.userId))
        .where(eq(engagementAccessTable.engagementId, eng.id));

      const clientOwners = accessRows2.filter(u => u.userRole === "client_owner");
      for (const u of clientOwners) {
        const alreadySent = await wasNudgeSentRecently(eng.id, u.userId, "discovery_reminder");
        if (!alreadySent) {
          await sendDiscoveryReminderEmail({ toEmail: u.userEmail, toName: u.userName, engagementTitle: eng.title, portalUrl });
          await recordNudge(eng.id, u.userId, "discovery_reminder", eng.currentPhase);
          logger.info({ engId: eng.id, userId: u.userId }, "Sent discovery reminder nudge");
        }
      }
    }

    // Check 5: Auto-remind trial users who signed up 48+ hours ago but haven't completed Discovery
    const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const incompleteTrials = await db
      .select({
        engId: engagementsTable.id,
        title: engagementsTable.title,
        freeTrialEmail: engagementsTable.freeTrialEmail,
        createdAt: engagementsTable.createdAt,
        trialReminderSentAt: engagementsTable.trialReminderSentAt,
      })
      .from(engagementsTable)
      .where(
        and(
          eq(engagementsTable.isFreeTrialEngagement, true),
          eq(engagementsTable.status, "active"),
          lt(engagementsTable.createdAt, twoDaysAgo),
          isNull(engagementsTable.trialReminderSentAt),  // only unsent reminders
        )
      );

    for (const trial of incompleteTrials) {
      if (!trial.freeTrialEmail) continue;

      const [session] = await db
        .select({ id: discoverySessionsTable.id })
        .from(discoverySessionsTable)
        .where(eq(discoverySessionsTable.engagementId, trial.engId));

      const messageCount = session
        ? await db
            .select({ id: discoveryMessagesTable.id })
            .from(discoveryMessagesTable)
            .where(eq(discoveryMessagesTable.sessionId, session.id))
            .then(r => r.length)
        : 0;

      if (messageCount <= 4) {
        const accessRow = await db
          .select({ userId: engagementAccessTable.userId })
          .from(engagementAccessTable)
          .where(eq(engagementAccessTable.engagementId, trial.engId))
          .limit(1)
          .then(r => r[0] ?? null);

        const userName = accessRow
          ? await db
              .select({ name: usersTable.name })
              .from(usersTable)
              .where(eq(usersTable.id, accessRow.userId))
              .limit(1)
              .then(r => r[0]?.name ?? "there")
          : "there";

        const appUrl = process.env.APP_URL ?? "https://actimise.replit.app";

        await sendTrialReminderEmail({
          to: trial.freeTrialEmail,
          name: userName,
          companyName: trial.title.replace(" — Free Process Diagnostic", ""),
          portalUrl: `${appUrl}/portal/login`,
        }).catch(err => console.error("[scheduler] Trial reminder failed:", err));

        await db
          .update(engagementsTable)
          .set({ trialReminderSentAt: new Date() })
          .where(eq(engagementsTable.id, trial.engId));
      }
    }

    logger.info("[staleness] Check complete");
  } catch (err) {
    logger.error({ err }, "[staleness] Check failed");
  }
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  // Verify Zoho SMTP connection on startup
  verifySmtpConnection().catch(() => {});

  // Staleness nudge scheduler — runs once per day, 10-minute initial delay
  const scheduleNudges = async () => {
    try {
      await runStalenessCheck();
    } catch (err) {
      logger.error({ err }, "[staleness-scheduler] Uncaught error — scheduler will continue");
    }
  };
  setTimeout(() => {
    scheduleNudges();
    setInterval(scheduleNudges, 24 * 60 * 60 * 1000);
  }, 10 * 60 * 1000);
});
