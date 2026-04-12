import { Router } from "express";
import { db } from "@workspace/db";
import { settingsTable, usersTable, passwordResetTokensTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireConsultant, hashPassword } from "../lib/auth";
import crypto from "crypto";

const router = Router();

router.get("/settings/brand", async (_req, res): Promise<void> => {
  try {
    const [settings] = await db.select().from(settingsTable);
    if (!settings) {
      res.json({
        brandName: "Actimise",
        brandLogoUrl: null,
        brandPrimaryColour: "#1c3967",
        brandAccentColour: "#ffd427",
        brandPortalWelcomeMessage: null,
        brandHideActimiseName: false,
      });
      return;
    }
    res.json({
      brandName: settings.brandName,
      brandLogoUrl: settings.brandLogoUrl,
      brandPrimaryColour: settings.brandPrimaryColour,
      brandAccentColour: settings.brandAccentColour,
      brandPortalWelcomeMessage: settings.brandPortalWelcomeMessage,
      brandHideActimiseName: settings.brandHideActimiseName,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/settings", requireConsultant, async (_req, res): Promise<void> => {
  try {
    const [settings] = await db.select().from(settingsTable);
    if (!settings) {
      const [created] = await db.insert(settingsTable).values({}).returning();
      res.json(created);
      return;
    }
    // Mask sensitive tokens before returning
    const safe = {
      ...settings,
      telegramBotToken: settings.telegramBotToken ? "••••••••" : null,
    };
    res.json(safe);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/settings", requireConsultant, async (req, res): Promise<void> => {
  try {
    const { platformName, aiModelText, aiModelVision, slackWebhookUrl, telegramBotToken, telegramChatId, notifyOnNewIssue } = req.body;
    const existing = await db.select().from(settingsTable);
    const updates: Record<string, unknown> = {};
    if (platformName !== undefined) updates.platformName = platformName;
    if (aiModelText !== undefined) updates.aiModelText = aiModelText;
    if (aiModelVision !== undefined) updates.aiModelVision = aiModelVision;
    if (slackWebhookUrl !== undefined) {
      if (slackWebhookUrl && !slackWebhookUrl.startsWith("https://hooks.slack.com/")) {
        res.status(400).json({ error: "Slack webhook URL must start with https://hooks.slack.com/" });
        return;
      }
      updates.slackWebhookUrl = slackWebhookUrl || null;
    }
    if (telegramBotToken !== undefined && telegramBotToken !== "••••••••") updates.telegramBotToken = telegramBotToken || null;
    if (telegramChatId !== undefined) updates.telegramChatId = telegramChatId || null;
    if (notifyOnNewIssue !== undefined) updates.notifyOnNewIssue = Boolean(notifyOnNewIssue);
    if (req.body.nudgesEnabled !== undefined) updates.nudgesEnabled = Boolean(req.body.nudgesEnabled);
    if (req.body.nudgeLoginEnabled !== undefined) updates.nudgeLoginEnabled = Boolean(req.body.nudgeLoginEnabled);
    if (req.body.nudgeAnalysisEnabled !== undefined) updates.nudgeAnalysisEnabled = Boolean(req.body.nudgeAnalysisEnabled);
    if (req.body.nudgePhaseStallEnabled !== undefined) updates.nudgePhaseStallEnabled = Boolean(req.body.nudgePhaseStallEnabled);
    if (req.body.brandName !== undefined) updates.brandName = req.body.brandName || "Actimise";
    if (req.body.brandLogoUrl !== undefined) updates.brandLogoUrl = req.body.brandLogoUrl || null;
    if (req.body.brandPrimaryColour !== undefined) updates.brandPrimaryColour = req.body.brandPrimaryColour || "#1c3967";
    if (req.body.brandAccentColour !== undefined) updates.brandAccentColour = req.body.brandAccentColour || "#ffd427";
    if (req.body.brandEmailFromName !== undefined) updates.brandEmailFromName = req.body.brandEmailFromName || "Actimise";
    if (req.body.brandEmailFromAddress !== undefined) updates.brandEmailFromAddress = req.body.brandEmailFromAddress || null;
    if (req.body.brandPortalWelcomeMessage !== undefined) updates.brandPortalWelcomeMessage = req.body.brandPortalWelcomeMessage || null;
    if (req.body.brandHideActimiseName !== undefined) updates.brandHideActimiseName = Boolean(req.body.brandHideActimiseName);

    let result;
    if (existing[0]) {
      [result] = await db.update(settingsTable).set(updates).where(eq(settingsTable.id, existing[0].id)).returning();
    } else {
      [result] = await db.insert(settingsTable).values(updates as any).returning();
    }
    const safe = { ...result, telegramBotToken: result?.telegramBotToken ? "••••••••" : null };
    res.json(safe);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Test Slack webhook
router.post("/settings/test-slack", requireConsultant, async (_req, res): Promise<void> => {
  try {
    const [settings] = await db.select().from(settingsTable);
    if (!settings?.slackWebhookUrl) { res.status(400).json({ error: "No Slack webhook URL configured" }); return; }
    const url = settings.slackWebhookUrl;
    if (!url.startsWith("https://hooks.slack.com/")) {
      res.status(400).json({ error: "Invalid Slack webhook URL" });
      return;
    }
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "✅ Actimise — Slack integration test successful." }),
    });
    if (!resp.ok) { res.status(500).json({ error: `Slack returned ${resp.status}` }); return; }
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Password reset — generate a cryptographically secure reset link for a user
router.post("/settings/reset-password/:userId", requireConsultant, async (req, res): Promise<void> => {
  const userId = parseInt(Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId, 10);
  const { newPassword } = req.body as { newPassword?: string };
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (!user) { res.status(404).json({ error: "User not found" }); return; }
    if (newPassword) {
      const passwordHash = await hashPassword(newPassword);
      await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, userId));
      res.json({ ok: true, message: `Password reset for ${user.email}` });
    } else {
      // Generate a cryptographically secure token and store it in the DB
      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
      await db.insert(passwordResetTokensTable).values({ userId, token, expiresAt });
      res.json({ ok: true, resetUrl: `/portal/accept-invite?token=${token}&reset=1`, message: `Share this link with ${user.name} to let them set a new password.` });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/settings/seed-admin", async (req, res): Promise<void> => {
  const adminKey = process.env.ADMIN_SEED_KEY;
  if (!adminKey) {
    res.status(503).json({ error: "Seed endpoint is not configured" });
    return;
  }

  const { email, name, password, adminKey: providedKey } = req.body as { email: string; name: string; password: string; adminKey: string };
  if (providedKey !== adminKey) {
    res.status(403).json({ error: "Invalid admin key" });
    return;
  }

  // In production, disappear after first admin is created
  if (process.env.NODE_ENV === "production") {
    const [existingAdmin] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.role, "actimise_admin"));
    if (existingAdmin) { res.status(404).json({ error: "Not found" }); return; }
  }

  const existing = await db.select().from(usersTable).where(eq(usersTable.email, email));
  if (existing[0]) { res.json({ message: "User already exists", user: { id: existing[0].id, email: existing[0].email, role: existing[0].role } }); return; }
  const passwordHash = await hashPassword(password || "Actimise2024!");
  const [user] = await db.insert(usersTable).values({
    email: email || "admin@actimise.com",
    name: name || "Actimise Admin",
    passwordHash,
    role: "actimise_admin",
  }).returning({ id: usersTable.id, email: usersTable.email, name: usersTable.name, role: usersTable.role });
  res.status(201).json({ user });
});

export default router;
