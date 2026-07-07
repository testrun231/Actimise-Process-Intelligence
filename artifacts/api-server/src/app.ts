import * as Sentry from "@sentry/node";

Sentry.init({
  dsn: process.env.SENTRY_DSN ?? "",
  environment: process.env.NODE_ENV ?? "development",
  enabled: !!process.env.SENTRY_DSN,
  tracesSampleRate: 0.1,
});

import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { rateLimit } from "express-rate-limit";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

// Replit runs behind a reverse proxy — trust one hop so that express-rate-limit
// can read X-Forwarded-For without throwing ERR_ERL_UNEXPECTED_X_FORWARDED_FOR.
app.set("trust proxy", 1);

// pino-http auto-generates req.id on every request; it is included in the serializer
// output below so that failed requests can be correlated across log lines.
app.use(Sentry.Handlers.requestHandler());

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// Security headers
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()");
  // HSTS — only send in production so local dev doesn't get permanently locked to HTTPS
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "connect-src 'self'",
      "font-src 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  );
  next();
});

// Global rate limiter — broad ceiling to protect against bulk scraping / DoS.
// Tighter per-route limits (auth, AI, intake) are applied at the route level.
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later." },
  skip: (req) => req.method === "OPTIONS",
});
app.use("/api", globalLimiter);

// CORS configuration.
// In development (Replit), the frontend and API share the same proxy domain,
// so we allow all origins to avoid false rejections from the proxy's Origin header.
// In production, restrict to ALLOWED_ORIGINS env var (comma-separated list).
app.use(
  cors({
    origin: (origin, cb) => {
      if (process.env.NODE_ENV !== "production") return cb(null, true);
      const allowed = process.env.ALLOWED_ORIGINS
        ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim())
        : [];
      if (!origin || allowed.includes(origin)) return cb(null, true);
      cb(new Error("Not allowed by CORS"));
    },
    credentials: true,
  }),
);

app.use(cookieParser());

// Default body size limit of 512kb; routes that handle large uploads override this inline.
app.use(express.json({ limit: "512kb" }));
app.use(express.urlencoded({ extended: true, limit: "512kb" }));

app.use("/api", router);

// Sentry error handler — must come before the global error handler
app.use(Sentry.Handlers.errorHandler());

// Global error handler — catches any error passed to next(err) or thrown in async routes.
// Must be defined last, after all routes.
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const isAiProviderError =
    typeof err?.code === "string" &&
    err.code.startsWith("AI_PROVIDER_");
  const upstreamProviderStatus = Number(err?.status ?? err?.statusCode ?? err?.response?.status);
  const looksLikeRawAiProviderError =
    [400, 401, 403, 404, 429].includes(upstreamProviderStatus) &&
    /apierror|openai|anthropic/i.test(`${err?.name ?? ""} ${err?.constructor?.name ?? ""} ${err?.message ?? ""}`);
  const rawAiProviderCode =
    upstreamProviderStatus === 401 || upstreamProviderStatus === 403
      ? "AI_PROVIDER_AUTH_ERROR"
      : upstreamProviderStatus === 429
        ? "AI_PROVIDER_RATE_LIMIT"
        : upstreamProviderStatus === 400 || upstreamProviderStatus === 404
          ? "AI_PROVIDER_MODEL_ERROR"
          : "AI_PROVIDER_ERROR";
  const rawAiProviderStatus = rawAiProviderCode === "AI_PROVIDER_RATE_LIMIT" ? 503 : 502;
  const status: number = isAiProviderError
    ? Number(err.status ?? 502)
    : looksLikeRawAiProviderError
      ? rawAiProviderStatus
      : err.status ?? 500;

  if (isAiProviderError || looksLikeRawAiProviderError) {
    const message = isAiProviderError
      ? err.message
      : rawAiProviderCode === "AI_PROVIDER_RATE_LIMIT"
        ? "AI provider rate limit reached. Please retry shortly or check provider quota."
        : rawAiProviderCode === "AI_PROVIDER_MODEL_ERROR"
          ? "AI provider model/deployment failed. Check the configured model or Azure deployment name."
          : rawAiProviderCode === "AI_PROVIDER_AUTH_ERROR"
            ? "AI provider authentication failed. Check AI provider key/base URL/model deployment."
            : "AI provider request failed. Check AI provider configuration and try again.";
    res.status(status).json({
      error: message,
      code: isAiProviderError ? err.code : rawAiProviderCode,
    });
    return;
  }

  if (status >= 500) {
    console.error("[ERROR]", err?.message ?? err, err?.stack ?? "");
    Sentry.captureException(err);
  }
  const message: string = status < 500 ? (err.message ?? "Bad request") : "Internal server error";
  res.status(status).json({ error: message });
});

export default app;
