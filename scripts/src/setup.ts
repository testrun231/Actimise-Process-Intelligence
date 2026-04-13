#!/usr/bin/env tsx
/**
 * Actimise self-setup script
 * Usage: pnpm --filter @workspace/scripts run setup
 *
 * What it does:
 *  1. Checks which required env vars are missing
 *  2. Generates SESSION_SECRET and ENCRYPTION_KEY if absent
 *  3. Writes missing values to .env (after checking .gitignore)
 *  4. Runs db push to create all tables
 *  5. Creates a default admin account (password generated securely)
 *  6. Prints a summary with all values to copy into Replit Secrets
 */

import { randomBytes } from "crypto";
import { existsSync, readFileSync, writeFileSync, appendFileSync } from "fs";
import { execSync } from "child_process";
import { resolve, join } from "path";

// ── Helpers ────────────────────────────────────────────────────────────────

function generateHex64(): string {
  return randomBytes(32).toString("hex");
}

function generatePassword(): string {
  return randomBytes(12).toString("base64url").slice(0, 16);
}

function ensureGitignoreHasEnv(root: string): void {
  const gitignorePath = join(root, ".gitignore");
  if (!existsSync(gitignorePath)) {
    writeFileSync(gitignorePath, ".env\n");
    console.warn("  ⚠  .gitignore created and .env added — never commit this file");
    return;
  }
  const content = readFileSync(gitignorePath, "utf8");
  const lines = content.split(/\r?\n/).map(l => l.trim());
  if (!lines.includes(".env")) {
    appendFileSync(gitignorePath, "\n.env\n");
    console.warn("  ⚠  .env added to .gitignore — never commit this file");
  }
}

function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const result: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    result[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
  }
  return result;
}

// ── Main ───────────────────────────────────────────────────────────────────

async function setup() {
  const root = resolve(import.meta.dirname, "../../");
  const envPath = join(root, ".env");

  console.log("\n🚀 Actimise Setup\n");

  // ── Check DATABASE_URL ────────────────────────────────────────────────────
  const hasDbUrl = !!process.env.DATABASE_URL;
  if (!hasDbUrl) {
    console.log("  ⚠  DATABASE_URL is not set.");
    console.log("     ACTION REQUIRED: Go to Tools → Database → Create a new PostgreSQL");
    console.log("     database. Replit will automatically add DATABASE_URL to Secrets.");
    console.log("     Then re-run: pnpm --filter @workspace/scripts run setup\n");
  }

  // ── Check .gitignore ──────────────────────────────────────────────────────
  ensureGitignoreHasEnv(root);

  // ── Read existing .env ────────────────────────────────────────────────────
  const existing = readEnvFile(envPath);

  // ── Generate missing secrets ──────────────────────────────────────────────
  const generated: Record<string, string> = {};

  if (!process.env.SESSION_SECRET && !existing.SESSION_SECRET) {
    generated.SESSION_SECRET = generateHex64();
  }
  if (!process.env.ENCRYPTION_KEY && !existing.ENCRYPTION_KEY) {
    generated.ENCRYPTION_KEY = generateHex64();
  }

  const defaults: Record<string, string> = {
    PORT: "8080",
    NODE_ENV: "development",
    APP_URL: "http://localhost:25213",
    ALLOWED_ORIGINS: "http://localhost:25213",
  };

  for (const [key, val] of Object.entries(defaults)) {
    if (!process.env[key] && !existing[key]) {
      generated[key] = val;
    }
  }

  const toWrite = { ...existing, ...generated };

  // ── Write .env ────────────────────────────────────────────────────────────
  if (Object.keys(generated).length > 0) {
    const lines: string[] = [
      "# NEVER commit this file to GitHub — contains secret keys",
      "",
    ];
    for (const [key, val] of Object.entries(toWrite)) {
      lines.push(`${key}=${val}`);
    }
    writeFileSync(envPath, lines.join("\n") + "\n", "utf8");
    console.log(`  ✓ .env written (${Object.keys(generated).length} value(s) generated)\n`);
  } else {
    console.log("  → .env already up to date\n");
  }

  // ── DB push ───────────────────────────────────────────────────────────────
  if (hasDbUrl) {
    console.log("  Running database setup (db push)...");
    try {
      execSync("pnpm --filter @workspace/db run push", {
        cwd: root, stdio: "inherit", env: { ...process.env },
      });
      console.log("  ✓ Database tables created\n");
    } catch {
      console.error("  ✗ DB push failed — check DATABASE_URL is correct and the database is reachable\n");
    }
  } else {
    console.log("  → Skipping database setup (DATABASE_URL not set)\n");
  }

  // ── Create admin account ─────────────────────────────────────────────────
  if (hasDbUrl) {
    const { db, pool, usersTable } = await import("@workspace/db");
    const { eq } = await import("drizzle-orm");
    const bcrypt = await import("bcryptjs");

    try {
      const [existing] = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.role, "actimise_admin"))
        .limit(1);

      if (existing) {
        console.log("  → Admin account already exists — skipping creation\n");
      } else {
        const adminEmail = "admin@actimise.co.uk";
        const adminPassword = generatePassword();
        const hash = await bcrypt.default.hash(adminPassword, 12);

        await db.insert(usersTable).values({
          email: adminEmail,
          name: "Actimise Admin",
          passwordHash: hash,
          role: "actimise_admin",
          onboarded: true,
          tokenVersion: 0,
        });

        console.log("  ✓ Admin account created");
        console.log(`    Email:    ${adminEmail}`);
        console.log(`    Password: ${adminPassword}`);
        console.log("    ⚠  Save this password now — it won't be shown again.\n");

        await pool.end();

        console.log("  Seeding demo data (Thornfield Financial Services)...");
        try {
          execSync("pnpm --filter @workspace/scripts run seed-demo", {
            cwd: root, stdio: "inherit", env: { ...process.env },
          });
          console.log("  ✓ Demo data seeded\n");
        } catch {
          console.error("  ✗ Demo seed failed — you can run it manually: pnpm --filter @workspace/scripts run seed-demo\n");
        }
        return;
      }

      await pool.end();
    } catch (err) {
      console.error("  ✗ Could not create admin account:", (err as Error).message, "\n");
    }
  } else {
    console.log("  → Skipping admin account creation (DATABASE_URL not set)\n");
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log("─────────────────────────────────────────────────────────────────");
  console.log("  SETUP SUMMARY");
  console.log("─────────────────────────────────────────────────────────────────");

  const showKey = (key: string) => {
    const val = generated[key] ?? process.env[key] ?? "(already set)";
    const display = val.length > 40 ? val.slice(0, 40) + "…" : val;
    console.log(`  ${key}=${display}`);
  };

  showKey("SESSION_SECRET");
  showKey("ENCRYPTION_KEY");

  console.log("");

  if (Object.keys(generated).some(k => ["SESSION_SECRET", "ENCRYPTION_KEY"].includes(k))) {
    console.log("  ► Copy the generated values above into Replit Secrets");
    console.log("    (padlock icon in the sidebar → Secrets → add each variable)");
    console.log("");
  }

  if (!hasDbUrl) {
    console.log("  ► DATABASE_URL not set — add a PostgreSQL database first (Tools → Database)");
    console.log("    then re-run: pnpm --filter @workspace/scripts run setup");
    console.log("");
  }

  console.log("  Setup complete — restart the Replit after adding secrets.");
  console.log("─────────────────────────────────────────────────────────────────\n");
}

setup().catch(err => {
  console.error("\n❌ Setup failed:", err.message);
  process.exit(1);
});
