export interface Principal {
  identityProvider: string;
  userId: string;
  userDetails: string;
  userRoles: string[];
}

/**
 * Decodes the x-ms-client-principal header set by Azure Static Web Apps.
 * Managed functions are reachable only through SWA, which overwrites this header, so it can be trusted.
 * (With a linked backend, the backend must not be reachable except through SWA.)
 */
export function parsePrincipal(header: string | null | undefined): Principal | null {
  if (!header) return null;
  try {
    const p = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
    if (!p || !Array.isArray(p.userRoles) || typeof p.userDetails !== "string") return null;
    return p as Principal;
  } catch {
    return null;
  }
}

export function hasRole(p: Principal | null, role: string): p is Principal {
  return !!p && p.userRoles.includes(role);
}

/**
 * Name and email for the Co-authored-by trailer. Providers differ in what `userDetails` holds:
 * an email address for Microsoft Entra ID, a username for GitHub.
 */
export function coAuthorOf(p: Principal): { name: string; email: string } {
  const name = p.userDetails;
  if (name.includes("@")) return { name, email: name };
  if (p.identityProvider === "github") return { name, email: `${name}@users.noreply.github.com` };
  return { name, email: `${p.userId}@users.noreply.invalid` };
}
