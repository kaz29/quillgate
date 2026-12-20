import type { AuthSettings, Settings } from "./settings";

/** API route Static Web Apps asks for roles (functions/roles.ts) */
export const ROLES_SOURCE = "/api/roles";

/** SWA's pre-configured providers. Every one that is not the chosen sign-in is switched off. */
const PRECONFIGURED = ["aad", "github", "twitter"];

/** Provider name in /.auth/login/<name> */
export function providerName(auth: AuthSettings): string {
  switch (auth.provider) {
    case "entra":
    case "entra-common":
      return "aad";
    case "github":
      return "github";
    case "oidc":
      return auth.name;
  }
}

/** Static Web Apps plan the provider needs */
export function requiredPlan(auth: AuthSettings): "Free" | "Standard" {
  return auth.provider === "entra" || auth.provider === "oidc" ? "Standard" : "Free";
}

function identityProviders(auth: AuthSettings): Record<string, unknown> | undefined {
  switch (auth.provider) {
    case "entra":
      return {
        azureActiveDirectory: {
          registration: {
            openIdIssuer: `https://login.microsoftonline.com/${auth.tenantId}/v2.0`,
            clientIdSettingName: "AAD_CLIENT_ID",
            clientSecretSettingName: "AAD_CLIENT_SECRET",
          },
        },
      };
    case "oidc":
      return {
        customOpenIdConnectProviders: {
          [auth.name]: {
            registration: {
              clientIdSettingName: "OIDC_CLIENT_ID",
              clientCredential: { clientSecretSettingName: "OIDC_CLIENT_SECRET" },
              openIdConnectConfiguration: { wellKnownOpenIdConfiguration: auth.wellKnown },
            },
            login: {
              nameClaimType: auth.nameClaim ?? "email",
              scopes: auth.scopes ?? ["openid", "profile", "email"],
              loginParameterNames: [],
            },
          },
        },
      };
    default:
      return undefined;
  }
}

/**
 * staticwebapp.config.json for the admin.
 * - Every route requires the editor role; anonymous visitors are sent to the chosen sign-in.
 * - Other sign-in providers are switched off so the role check is the only way in.
 * - `local` drops the custom provider registration: the SWA CLI emulator rejects it and uses a mock sign-in.
 */
export function swaConfig(settings: Settings, { local = false } = {}): Record<string, unknown> {
  const login = providerName(settings.auth);
  const routes: Record<string, unknown>[] = PRECONFIGURED.filter((p) => p !== login).map((p) => ({
    route: `/.auth/login/${p}`,
    statusCode: 404,
  }));
  routes.push({ route: "/*", allowedRoles: [settings.role] });

  const config: Record<string, unknown> = {
    $schema: "https://json.schemastore.org/staticwebapp.config.json",
    platform: { apiRuntime: "node:22" },
    routes,
    responseOverrides: { "401": { statusCode: 302, redirect: `/.auth/login/${login}` } },
    globalHeaders: {
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
    },
  };
  const providers = identityProviders(settings.auth);
  if (providers && !local) {
    config.auth = {
      // Invitations do not cover custom OpenID Connect providers; the API assigns the role from QUILLGATE_EDITORS
      ...(settings.auth.provider === "oidc" ? { rolesSource: ROLES_SOURCE } : {}),
      identityProviders: providers,
    };
  }
  return config;
}
