import { Router } from "express";
import { db } from "@workspace/db";
import { settingsTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireConsultant, hashPassword } from "../lib/auth";

const router = Router();

router.get("/settings", requireConsultant, async (_req, res): Promise<void> => {
  const [settings] = await db.select().from(settingsTable);
  if (!settings) {
    const [created] = await db.insert(settingsTable).values({}).returning();
    res.json(created);
    return;
  }
  res.json(settings);
});

router.patch("/settings", requireConsultant, async (req, res): Promise<void> => {
  const { platformName, aiModelText, aiModelVision } = req.body;
  const existing = await db.select().from(settingsTable);
  let result;
  if (existing[0]) {
    const updates: Record<string, unknown> = {};
    if (platformName) updates.platformName = platformName;
    if (aiModelText) updates.aiModelText = aiModelText;
    if (aiModelVision) updates.aiModelVision = aiModelVision;
    [result] = await db.update(settingsTable).set(updates).where(eq(settingsTable.id, existing[0].id)).returning();
  } else {
    [result] = await db.insert(settingsTable).values({ platformName, aiModelText, aiModelVision }).returning();
  }
  res.json(result);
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
