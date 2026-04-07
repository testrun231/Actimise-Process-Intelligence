import { Router } from "express";
import { db } from "@workspace/db";
import { settingsTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireConsultant, hashPassword } from "../lib/auth";

const router = Router();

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
    if (slackWebhookUrl !== undefined) updates.slackWebhookUrl = slackWebhookUrl || null;
    if (telegramBotToken !== undefined && telegramBotToken !== "••••••••") updates.telegramBotToken = telegramBotToken || null;
    if (telegramChatId !== undefined) updates.telegramChatId = telegramChatId || null;
    if (notifyOnNewIssue !== undefined) updates.notifyOnNewIssue = Boolean(notifyOnNewIssue);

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
    const resp = await fetch(settings.slackWebhookUrl, {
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

// Password reset — generate a reset link (token) for a user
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
      // Return a one-time invite URL so the user can set a new password
      const token = Buffer.from(`${userId}:${Date.now()}:${Math.random()}`).toString("base64url");
      res.json({ ok: true, resetUrl: `/portal/accept-invite?token=${token}&reset=1`, message: `Share this link with ${user.name} to let them set a new password.` });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/settings/seed-admin", async (req, res): Promise<void> => {
  const { email, name, password, adminKey } = req.body as { email: string; name: string; password: string; adminKey: string };
  if (adminKey !== (process.env.ADMIN_SEED_KEY || "actimise-admin-seed-2024")) {
    res.status(403).json({ error: "Invalid admin key" });
    return;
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
