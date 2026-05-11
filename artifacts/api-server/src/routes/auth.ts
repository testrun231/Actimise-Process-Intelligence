import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import crypto from "crypto";
import { db } from "@workspace/db";
import { usersTable, passwordResetTokensTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { signToken, hashPassword, comparePassword, requireAuth, incrementTokenVersion } from "../lib/auth";
import { LoginBody } from "@workspace/api-zod";
import { getEmailDiagnostics, sendPasswordResetEmail } from "../lib/email";

const router = Router();

const COOKIE_NAME = "actimise_token";
const COOKIE_MAX_AGE_7D = 7 * 24 * 60 * 60 * 1000; // 7 days
const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN?.trim() || undefined;

function authCookieOptions(remember = false) {
  const isProd = process.env.NODE_ENV === "production";

  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? ("none" as const) : ("lax" as const),
    ...(COOKIE_DOMAIN ? { domain: COOKIE_DOMAIN } : {}),
    ...(remember ? { maxAge: COOKIE_MAX_AGE_7D } : {}),
    path: "/",
  };
}

function setAuthCookie(res: any, token: string, remember: boolean) {
  res.cookie(COOKIE_NAME, token, authCookieOptions(remember));
}

function clearAuthCookie(res: any) {
  res.clearCookie(COOKIE_NAME, authCookieOptions(false));
}

// Brute-force protection: max 10 login attempts per IP per 15 minutes.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please try again in 15 minutes." },
});

router.post("/auth/login", loginLimiter, async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { email: rawEmail, password, rememberMe } = parsed.data as any;
  const email = rawEmail.trim().toLowerCase();
  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email));
  if (!user) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const valid = await comparePassword(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  // Include tokenVersion in JWT so requireAuth can verify it hasn't been revoked.
  const token = signToken({
    userId: user.id,
    role: user.role,
    email: user.email,
    name: user.name,
    tokenVersion: user.tokenVersion,
  });

  // Set httpOnly cookie — token is NOT returned in the response body to avoid XSS exposure.
  setAuthCookie(res, token, !!rememberMe);

  res.json({
    user: { id: user.id, email: user.email, name: user.name, role: user.role, organisationId: user.organisationId, jobTitle: user.jobTitle, onboarded: user.onboarded, createdAt: user.createdAt },
  });
});

router.get("/auth/me", requireAuth, async (req, res): Promise<void> => {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.user!.userId));
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json({ id: user.id, email: user.email, name: user.name, role: user.role, organisationId: user.organisationId, jobTitle: user.jobTitle, onboarded: user.onboarded, createdAt: user.createdAt });
});

router.post("/auth/logout", requireAuth, async (req, res): Promise<void> => {
  // Revoke all live tokens for this user by incrementing tokenVersion.
  // This invalidates all sessions (all devices), not just the current one —
  // acceptable for this SaaS where a compromised account needs full lockout.
  await incrementTokenVersion(req.user!.userId);
  clearAuthCookie(res);
  res.json({ ok: true });
});

// Sign out all devices: invalidate every live token, then clear this device's cookie.
router.post("/auth/revoke-all-sessions", requireAuth, async (req, res): Promise<void> => {
  await incrementTokenVersion(req.user!.userId);
  clearAuthCookie(res);
  res.json({ ok: true });
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many password reset requests. Please try again later." },
});

router.post("/auth/forgot-password", forgotPasswordLimiter, async (req, res): Promise<void> => {
  const SAFE_RESPONSE = { message: "If an account exists for this email, a reset link has been sent." };
  const { email } = req.body as { email?: string };
  if (!email?.trim()) { res.json(SAFE_RESPONSE); return; }

  try {
    const normalised = email.trim().toLowerCase();
    const [user] = await db.select().from(usersTable).where(eq(usersTable.email, normalised));

    if (user) {
      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await db.insert(passwordResetTokensTable).values({ userId: user.id, token, expiresAt });

      const appUrl = (process.env.PUBLIC_APP_URL ?? process.env.APP_URL ?? "http://localhost:5173").replace(/\/$/, "");
      const resetUrl = `${appUrl}/portal/accept-invite?token=${token}&reset=1`;

      const emailResult = await sendPasswordResetEmail({ toEmail: normalised, toName: user.name ?? undefined, resetUrl });
      if (!emailResult.sent) {
        await db.delete(passwordResetTokensTable).where(eq(passwordResetTokensTable.token, token));
        const diagnostics = getEmailDiagnostics();
        console.error(
          `[auth/forgot-password] Reset email was not sent for user ${user.id}: ${emailResult.error ?? emailResult.code}; ` +
          `smtp=${diagnostics.host}:${diagnostics.port} secure=${diagnostics.secure} user=${diagnostics.smtpUser ?? "missing"} ` +
          `vars=${JSON.stringify(diagnostics.resolvedFrom)} missing=${diagnostics.missing.join(", ") || "none"}`,
        );
      } else {
        const diagnostics = getEmailDiagnostics();
        console.info(`[auth/forgot-password] Reset email queued for user ${user.id} via ${diagnostics.host}:${diagnostics.port} as ${diagnostics.smtpUser ?? "configured user"}`);
      }
    }
  } catch (err) {
    console.error("[auth/forgot-password]", err);
  }

  res.json(SAFE_RESPONSE);
});

export default router;
