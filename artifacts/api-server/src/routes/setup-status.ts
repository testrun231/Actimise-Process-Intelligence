import { Router, type IRouter } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

const REQUIRED_VARS = ["DATABASE_URL", "SESSION_SECRET", "ENCRYPTION_KEY"];

router.get("/setup-status", async (_req, res) => {
  if (process.env.NODE_ENV === "production") {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const missing = REQUIRED_VARS.filter(v => !process.env[v]);

  let dbConnected = false;
  let hasAdmin = false;

  if (!missing.includes("DATABASE_URL")) {
    try {
      const admins = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.role, "actimise_admin"))
        .limit(1);
      dbConnected = true;
      hasAdmin = admins.length > 0;
    } catch {
      dbConnected = false;
      hasAdmin = false;
    }
  }

  if (missing.length === 0 && hasAdmin) {
    res.json({ ready: true });
    return;
  }

  res.json({ ready: false, missing, hasAdmin, dbConnected });
});

export default router;
