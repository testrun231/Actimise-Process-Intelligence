import { db } from "@workspace/db";
import { settingsTable } from "@workspace/db";

/**
 * Post a message to the configured Slack webhook.
 * Silently no-ops if no webhook is configured or if the webhook call fails —
 * Slack should never block the primary request path.
 */
export async function postToSlack(text: string, blocks?: object[]): Promise<void> {
  try {
    const [settings] = await db.select({
      slackWebhookUrl: settingsTable.slackWebhookUrl,
    }).from(settingsTable);

    const url = settings?.slackWebhookUrl;
    if (!url || !url.startsWith("https://hooks.slack.com/")) return;

    const body: Record<string, unknown> = { text };
    if (blocks?.length) body.blocks = blocks;

    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    // Never surface Slack errors to callers
  }
}

/**
 * Get the current notification settings from the database.
 * Returns safe defaults if no settings row exists yet.
 */
export async function getNotifySettings() {
  const [s] = await db.select({
    notifySlackNewIntake: settingsTable.notifySlackNewIntake,
    notifySlackEngagementRequest: settingsTable.notifySlackEngagementRequest,
    notifySlackPhaseAdvancement: settingsTable.notifySlackPhaseAdvancement,
    notifySlackNewIssue: settingsTable.notifySlackNewIssue,
    notifyEmailNewIntake: settingsTable.notifyEmailNewIntake,
    notifyEmailEngagementRequest: settingsTable.notifyEmailEngagementRequest,
    notifyEmailPhaseAdvancement: settingsTable.notifyEmailPhaseAdvancement,
    notifyOnNewIssue: settingsTable.notifyOnNewIssue,
  }).from(settingsTable);
  return s ?? {
    notifySlackNewIntake: false,
    notifySlackEngagementRequest: false,
    notifySlackPhaseAdvancement: false,
    notifySlackNewIssue: false,
    notifyEmailNewIntake: true,
    notifyEmailEngagementRequest: true,
    notifyEmailPhaseAdvancement: false,
    notifyOnNewIssue: false,
  };
}
