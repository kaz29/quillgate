/**
 * CSRF protection for writes.
 *
 * Azure Static Web Apps replaces the Authorization header when forwarding to managed functions (the local
 * emulator does not), so the header Sveltia sends cannot be used as a CSRF token. Instead, writes must come
 * from the same origin: Sec-Fetch-Site, or Origin for browsers that do not send it. Page scripts cannot set
 * either header (both are forbidden header names).
 */
export interface CsrfInput {
  method: string;
  secFetchSite: string | null;
  origin: string | null;
  host: string;
}

export type CsrfDecision = { ok: true } | { ok: false; reason: string };

export function checkCsrf({ method, secFetchSite, origin, host }: CsrfInput): CsrfDecision {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD") return { ok: true };

  if (secFetchSite) {
    return secFetchSite === "same-origin" ? { ok: true } : { ok: false, reason: `cross-site request (${secFetchSite})` };
  }
  if (!origin) return { ok: false, reason: "missing origin" };
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return { ok: false, reason: "bad origin" };
  }
  return host && originHost === host ? { ok: true } : { ok: false, reason: "bad origin" };
}
