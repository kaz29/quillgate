/**
 * Role assignment for providers that Static Web Apps invitations do not cover (custom OpenID Connect).
 * SWA POSTs the signed-in user to the `rolesSource` function after every sign-in and uses the roles it returns.
 * Editors are listed in the QUILLGATE_EDITORS app setting (comma, semicolon or newline separated, case-insensitive).
 */
export interface RolesRequest {
  userDetails?: unknown;
  claims?: unknown;
}

const EMAIL_CLAIMS = new Set([
  "email",
  "emails",
  "preferred_username",
  "upn",
  "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress",
  "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/upn",
]);

export function parseEditors(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(/[,;\n]/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** Names the user can be listed under: the user name SWA shows, plus email-like claims */
export function identitiesOf(req: RolesRequest): string[] {
  const ids = typeof req.userDetails === "string" ? [req.userDetails] : [];
  if (Array.isArray(req.claims)) {
    for (const c of req.claims) {
      if (c && typeof c === "object" && EMAIL_CLAIMS.has(String((c as { typ?: unknown }).typ)) && typeof (c as { val?: unknown }).val === "string")
        ids.push((c as { val: string }).val);
    }
  }
  return ids.map((s) => s.trim().toLowerCase()).filter(Boolean);
}

export function rolesFor(req: RolesRequest, editors: Set<string>, role: string): string[] {
  return identitiesOf(req).some((id) => editors.has(id)) ? [role] : [];
}
