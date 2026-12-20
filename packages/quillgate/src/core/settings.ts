import fs from "node:fs";

/** How editors sign in to the admin. See docs/auth.md. */
export type AuthSettings =
  /** Your own Microsoft Entra ID app registration, limited to one tenant (SWA Standard plan) */
  | { provider: "entra"; tenantId: string }
  /** SWA's pre-configured Microsoft sign-in; any Microsoft account can sign in, roles decide who gets in (Free plan OK) */
  | { provider: "entra-common" }
  /** SWA's pre-configured GitHub sign-in (Free plan OK) */
  | { provider: "github" }
  /** Any OpenID Connect provider (SWA Standard plan) */
  | { provider: "oidc"; name: string; wellKnown: string; nameClaim?: string; scopes?: string[] };

export interface Settings {
  /** `owner/name` of the repository the CMS writes to */
  repo: string;
  /** Branch that pull requests target (published content) */
  branch: string;
  /** SWA role required to use the admin */
  role: string;
  auth: AuthSettings;
}

export const PROVIDERS = ["entra", "entra-common", "github", "oidc"] as const;
const PRECONFIGURED = new Set(["aad", "github", "twitter", "apple", "facebook", "google"]);

export class SettingsError extends Error {}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function parseSettings(raw: unknown): Settings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const errors: string[] = [];

  const repo = str(o.repo);
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) errors.push(`repo must be "owner/name" (got ${JSON.stringify(o.repo)})`);
  const branch = str(o.branch) || "main";
  if (/\s|^cms\//.test(branch)) errors.push(`branch is invalid: ${branch}`);
  const role = str(o.role) || "editor";
  if (!/^[A-Za-z0-9_-]+$/.test(role) || ["anonymous", "authenticated"].includes(role))
    errors.push(`role must be a custom role name such as "editor" (got ${JSON.stringify(o.role)})`);

  const a = (o.auth && typeof o.auth === "object" ? o.auth : {}) as Record<string, unknown>;
  let auth: AuthSettings | undefined;
  switch (a.provider) {
    case "entra": {
      const tenantId = str(a.tenantId);
      if (!/^[A-Za-z0-9.-]+$/.test(tenantId)) errors.push("auth.tenantId is required for the entra provider");
      auth = { provider: "entra", tenantId };
      break;
    }
    case "entra-common":
    case "github":
      auth = { provider: a.provider };
      break;
    case "oidc": {
      const name = str(a.name);
      const wellKnown = str(a.wellKnown);
      if (!/^[a-z0-9-]+$/.test(name) || PRECONFIGURED.has(name))
        errors.push("auth.name must be lowercase letters, digits or '-', and not a built-in provider name");
      if (!/^https:\/\/\S+$/.test(wellKnown)) errors.push("auth.wellKnown must be the https URL of the OpenID configuration");
      const scopes = Array.isArray(a.scopes) ? a.scopes.map(String) : undefined;
      auth = { provider: "oidc", name, wellKnown, nameClaim: str(a.nameClaim) || undefined, scopes };
      break;
    }
    default:
      errors.push(`auth.provider must be one of ${PROVIDERS.join(", ")} (got ${JSON.stringify(a.provider)})`);
  }

  if (errors.length || !auth) throw new SettingsError(`Invalid quillgate.json:\n  - ${errors.join("\n  - ")}`);
  return { repo, branch, role, auth };
}

export function loadSettings(file: string): Settings {
  if (!fs.existsSync(file)) throw new SettingsError(`${file} not found. Run "npx quillgate init" first.`);
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new SettingsError(`${file} is not valid JSON: ${(e as Error).message}`);
  }
  return parseSettings(raw);
}
