const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export function apiUrl(path: string): string {
  return `${BASE}/api${path}`;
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
  if (res.status === 401) {
    const isPortal = window.location.pathname.startsWith("/portal");
    const loginPath = isPortal ? "/portal/login" : "/console/login";
    sessionStorage.setItem("actimise-redirect-after-login", window.location.pathname);
    window.location.href = loginPath;
    return undefined as T;
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new ApiError(err.error || `HTTP ${res.status}`, res.status, err);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}
