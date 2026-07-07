import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import type { Request, Response, NextFunction, RequestHandler } from "express";
import { db, engagementAccessTable, usersTable, engagementsTable } from "@workspace/db";
import { eq, and, sql } from "drizzle-orm";

const JWT_SECRET = (() => {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    const msg =
      "[SECURITY] SESSION_SECRET is not set. JWTs are signed with a weak hardcoded fallback key. " +
      "Set SESSION_SECRET to a strong random string (32+ chars) before deploying.";
    console.error(msg);
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET must be set in production");
    }
    return "actimise-dev-secret-key-change-in-production";
  }
  return secret;
})();

/**
 * Token revocation strategy: tokenVersion counter (chosen over jti blocklist).
 *
 * Rationale: we don't store sessions server-side, so we have no per-device jti
 * to revoke selectively. The tokenVersion approach:
 *   – is a single integer column on usersTable (no extra table / cleanup job)
 *   – invalidates ALL live tokens for a user at once (acceptable for logout + access removal)
 *   – adds exactly one DB read per authenticated request (indexed PK lookup)
 *
 * To revoke: call incrementTokenVersion(userId). Any token carrying an older version
 * will be rejected by requireAuth's version check.
 */

export interface JwtPayload {
  userId: number;
  role: string;
  email: string;
  name?: string;
  tokenVersion: number;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

/** Purely cryptographic verification — does NOT check tokenVersion (no DB). */
export function verifyTokenSignature(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET) as JwtPayload;
}

/** @deprecated Use verifyTokenSignature; tokenVersion is checked by requireAuth. */
export const verifyToken = verifyTokenSignature;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * Increments tokenVersion for a user, invalidating all their live JWTs.
 * Call on logout or when access is revoked.
 */
export async function incrementTokenVersion(userId: number): Promise<void> {
  await db
    .update(usersTable)
    .set({ tokenVersion: sql`${usersTable.tokenVersion} + 1` })
    .where(eq(usersTable.id, userId));
}

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  // Prefer an explicit Authorization: Bearer header (console) over the httpOnly cookie (portal).
  // Both may be present when the same browser has an active portal session while a consultant
  // also uses the console — the cookie must NOT silently override the console's Bearer token.
  const authHeader = req.headers.authorization;
  const rawBearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined;
  // Reject literal "null"/"undefined" strings — some portal fetch calls send `Bearer null`
  // when the client has no localStorage token (they rely on the httpOnly cookie instead).
  const bearerToken = rawBearer && rawBearer !== "null" && rawBearer !== "undefined" ? rawBearer : undefined;
  const cookieToken: string | undefined = (req as any).cookies?.actimise_token;
  const token = bearerToken ?? cookieToken;
  if (!token) {
    res.status(401).json({ error: "Unauthorized", code: "AUTH_REQUIRED" });
    return;
  }
  let payload: JwtPayload;
  try {
    payload = verifyTokenSignature(token);
  } catch {
    res.status(401).json({ error: "Invalid or expired token", code: "TOKEN_INVALID" });
    return;
  }

  // Check tokenVersion against DB — revokes all tokens issued before the last increment.
  try {
    const [user] = await db
      .select({ tokenVersion: usersTable.tokenVersion })
      .from(usersTable)
      .where(eq(usersTable.id, payload.userId));

    if (!user || user.tokenVersion !== payload.tokenVersion) {
      res.status(401).json({ error: "Token has been revoked", code: "TOKEN_REVOKED" });
      return;
    }
  } catch {
    res.status(503).json({ error: "Service temporarily unavailable", code: "AUTH_SERVICE_UNAVAILABLE" });
    return;
  }

  req.user = payload;
  next();
};

/** Requires actimise_admin or actimise_consultant role. */
export function requireConsultant(req: Request, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.user || !["actimise_admin", "actimise_consultant"].includes(req.user.role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  });
}

/** Requires actimise_admin role only. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.user || req.user.role !== "actimise_admin") {
      res.status(403).json({ error: "Forbidden — admin access required" });
      return;
    }
    next();
  });
}

/**
 * Middleware that enforces per-engagement access control (IDOR fix).
 * Must run AFTER requireAuth (so req.user is populated).
 *
 * Access rules:
 *   - admins: global access to all engagements
 *   - consultants: only engagements where they are the leadConsultant
 *   - portal clients: must have a row in engagementAccessTable
 */
export const requireEngagementAccess: RequestHandler = async (req, res, next) => {
  const user = req.user;
  if (!user) { next(); return; } // requireAuth upstream handles the 401

  // Admins have unrestricted access
  if (user.role === "actimise_admin") { next(); return; }

  const engIdRaw = req.params.engId;
  const engId = parseInt(Array.isArray(engIdRaw) ? engIdRaw[0] : engIdRaw, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement ID" }); return; }

  if (user.role === "actimise_consultant") {
    // Consultants may only access engagements they lead
    const [eng] = await db
      .select({ leadConsultantId: engagementsTable.leadConsultantId })
      .from(engagementsTable)
      .where(eq(engagementsTable.id, engId));
    if (eng?.leadConsultantId === user.userId) { next(); return; }
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  // Portal clients — must have an explicit access record
  const [access] = await db
    .select({ id: engagementAccessTable.id })
    .from(engagementAccessTable)
    .where(and(
      eq(engagementAccessTable.engagementId, engId),
      eq(engagementAccessTable.userId, user.userId),
    ));
  if (!access) { res.status(403).json({ error: "Forbidden" }); return; }
  next();
};
