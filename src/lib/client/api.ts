import type { AppUser } from "@/lib/auth/AuthContext";

export async function apiFetch<T>(path: string, options: RequestInit & { user?: AppUser | null } = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (options.user) {
    // Send real Firebase ID token when available (production/legit mode).
    try {
      const token = await options.user.getIdToken();
      if (token && !token.startsWith("demo-token:")) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    } catch {
      // ignore token errors; server will reject if auth is required
    }
    // Demo fallback header (used only when server is in demo mode).
    headers.set("x-demo-user-id", options.user.uid);
    if (options.user.email) headers.set("x-demo-user-email", options.user.email);
  }
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data && (data.error || data.message)) || `Request failed (${res.status})`;
    const err = new Error(msg) as Error & { status?: number; data?: unknown };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}
