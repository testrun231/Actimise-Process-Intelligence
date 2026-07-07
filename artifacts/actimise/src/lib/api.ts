function normaliseApiBase(url: string | undefined): string {
  return (url ?? "").replace(/\/+$/, "").replace(/\/api$/, "");
}

export const API_BASE = normaliseApiBase(
  (import.meta.env.VITE_PUBLIC_API_URL as string | undefined) ??
    (import.meta.env.VITE_API_BASE as string | undefined) ??
    (import.meta.env.PUBLIC_API_URL as string | undefined),
);

if (import.meta.env.PROD && !API_BASE) {
  console.warn(
    "[api] No public API base URL configured. Set VITE_PUBLIC_API_URL on the frontend service if the API is not served from the same origin.",
  );
}

export function apiUrl(path: string): string {
  return `${API_BASE}/api${path}`;
}

export function getApiUrl(path: string): string {
  return apiUrl(path);
}

export const PUBLIC_FORM_TIMEOUT_MS = 15_000;
export const PUBLIC_FORM_TIMEOUT_MESSAGE =
  "Email service is taking too long. Please try again shortly.";

export function isAbortError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { name?: string }).name === "AbortError"
  );
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  options: RequestInit = {},
  timeoutMs = PUBLIC_FORM_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function checkApiConnection(): Promise<boolean> {
  try {
    const res = await fetch(apiUrl("/healthz"), { credentials: "include" });
    return res.ok;
  } catch {
    return false;
  }
}

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data: any) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

const NON_SESSION_ERROR_CODES = new Set([
  "AI_PROVIDER_AUTH_ERROR",
  "AI_PROVIDER_RATE_LIMIT",
  "AI_PROVIDER_MODEL_ERROR",
  "AI_PROVIDER_ERROR",
]);

const SESSION_AUTH_ERROR_CODES = new Set([
  "AUTH_REQUIRED",
  "TOKEN_INVALID",
  "TOKEN_REVOKED",
]);

function isNonSessionAuthError(data: any): boolean {
  const code = typeof data?.code === "string" ? data.code : null;
  return Boolean(code && NON_SESSION_ERROR_CODES.has(code));
}

function isSessionAuthError(data: any): boolean {
  const code = typeof data?.code === "string" ? data.code : null;
  return Boolean(code && SESSION_AUTH_ERROR_CODES.has(code));
}

export async function apiFetch<T>(path: string, token: string | null, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> ?? {}),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(apiUrl(path), {
    ...options,
    headers,
    credentials: "include",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));

    if (res.status === 401 && isSessionAuthError(err) && !isNonSessionAuthError(err)) {
      const currentPath = window.location.pathname;
      const isPortal = currentPath.startsWith("/portal");
      const loginPath = isPortal ? "/portal/login" : "/console/login";
      // Only redirect and save the return path if we are NOT already on the login page.
      // Redirecting from the login page itself (e.g. wrong password) would save
      // "/portal/login" as the return target and cause an infinite loop.
      const alreadyOnLogin = currentPath === loginPath || currentPath.startsWith(loginPath);
      if (!alreadyOnLogin) {
        // Clear stale cached auth so ProtectedRoute doesn't flash a false logged-in state
        localStorage.removeItem("actimise_user");
        sessionStorage.setItem("actimise-redirect-after-login", currentPath);
        window.location.href = loginPath;
      }
      return undefined as T;
    }

    throw new ApiError(err.error || `HTTP ${res.status}`, res.status, err);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}
