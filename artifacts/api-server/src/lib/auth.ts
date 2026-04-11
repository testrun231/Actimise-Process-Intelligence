import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import type { Request, Response, NextFunction, RequestHandler } from "express";
import { db, engagementAccessTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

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

export interface JwtPayload {
  userId: number;
  role: string;
  email: string;
  name?: string;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET) as JwtPayload;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  // Prefer httpOnly cookie (XSS-safe); fall back to Authorization header for API clients.
  const cookieToken: string | undefined = (req as any).cookies?.actimise_token;
  const authHeader = req.headers.authorization;
  const token = cookieToken ?? (authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined);
  if (!token) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  try {
    const payload = verifyToken(token);
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}

export function requireConsultant(req: Request, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.user || !["actimise_admin", "actimise_consultant"].includes(req.user.role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  });
}

/**
 * Middleware that enforces per-engagement access control (IDOR fix).
 * Must run AFTER requireAuth (so req.user is populated).
 * Consultants and admins pass immediately; portal clients are checked against engagementAccessTable.
 */
export const requireEngagementAccess: RequestHandler = async (req, res, next) => {
  const user = req.user;
  if (!user) { next(); return; } // requireAuth upstream handles the 401
  if (["actimise_admin", "actimise_consultant"].includes(user.role)) { next(); return; }
  const engIdRaw = req.params.engId;
  const engId = parseInt(Array.isArray(engIdRaw) ? engIdRaw[0] : engIdRaw, 10);
  if (isNaN(engId)) { res.status(400).json({ error: "Invalid engagement ID" }); return; }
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
