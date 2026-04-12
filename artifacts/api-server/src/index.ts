import app from "./app";
import { logger } from "./lib/logger";
import { verifySmtpConnection } from "./lib/email";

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

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  // Verify Zoho SMTP connection on startup
  verifySmtpConnection().catch(() => {});
});
