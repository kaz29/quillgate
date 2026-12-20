import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSettings, SettingsError } from "./settings";
import { requiredPlan, swaConfig } from "./swaConfig";

const settings = (auth: unknown, extra: Record<string, unknown> = {}) => parseSettings({ repo: "acme/site", auth, ...extra });
type Route = { route: string; statusCode?: number; allowedRoles?: string[] };
const routes = (c: Record<string, unknown>) => c.routes as Route[];
const blocked = (c: Record<string, unknown>) => routes(c).filter((r) => r.statusCode === 404).map((r) => r.route);
const redirect = (c: Record<string, unknown>) => (c.responseOverrides as Record<string, { redirect: string }>)["401"].redirect;

test("entra: own registration for the tenant, other providers off, Standard plan", () => {
  const s = settings({ provider: "entra", tenantId: "00000000-0000-0000-0000-000000000000" });
  const c = swaConfig(s);
  const reg = (c.auth as any).identityProviders.azureActiveDirectory.registration;
  assert.equal(reg.openIdIssuer, "https://login.microsoftonline.com/00000000-0000-0000-0000-000000000000/v2.0");
  assert.equal(reg.clientIdSettingName, "AAD_CLIENT_ID");
  assert.deepEqual(blocked(c), ["/.auth/login/github", "/.auth/login/twitter"]);
  assert.equal(redirect(c), "/.auth/login/aad");
  assert.equal(requiredPlan(s.auth), "Standard");
});

test("entra-common and github: no registration, Free plan", () => {
  assert.equal((swaConfig(settings({ provider: "entra", tenantId: "t" })).auth as any).rolesSource, undefined);
  const ms = swaConfig(settings({ provider: "entra-common" }));
  assert.equal(ms.auth, undefined);
  assert.deepEqual(blocked(ms), ["/.auth/login/github", "/.auth/login/twitter"]);
  const gh = swaConfig(settings({ provider: "github" }));
  assert.deepEqual(blocked(gh), ["/.auth/login/aad", "/.auth/login/twitter"]);
  assert.equal(redirect(gh), "/.auth/login/github");
  assert.equal(requiredPlan({ provider: "github" }), "Free");
});

test("oidc: custom provider, all built-in providers off", () => {
  const c = swaConfig(settings({ provider: "oidc", name: "okta", wellKnown: "https://id.example.com/.well-known/openid-configuration" }));
  const p = (c.auth as any).identityProviders.customOpenIdConnectProviders.okta;
  assert.equal(p.registration.openIdConnectConfiguration.wellKnownOpenIdConfiguration, "https://id.example.com/.well-known/openid-configuration");
  assert.equal(p.login.nameClaimType, "email");
  assert.deepEqual(blocked(c), ["/.auth/login/aad", "/.auth/login/github", "/.auth/login/twitter"]);
  assert.equal(redirect(c), "/.auth/login/okta");
  assert.equal((c.auth as any).rolesSource, "/api/roles");
});

test("every route requires the role; local builds drop the registration", () => {
  const s = settings({ provider: "entra", tenantId: "t" }, { role: "writer" });
  assert.deepEqual(routes(swaConfig(s)).at(-1), { route: "/*", allowedRoles: ["writer"] });
  assert.equal(swaConfig(s, { local: true }).auth, undefined);
});

test("invalid settings are reported together", () => {
  assert.throws(
    () => parseSettings({ repo: "nope", role: "authenticated", auth: { provider: "oidc", name: "github", wellKnown: "http://x" } }),
    (e: unknown) => e instanceof SettingsError && /repo/.test(e.message) && /role/.test(e.message) && /auth.name/.test(e.message) && /wellKnown/.test(e.message),
  );
  assert.throws(() => parseSettings({ repo: "a/b", auth: { provider: "entra" } }), /tenantId/);
  assert.throws(() => parseSettings({ repo: "a/b", auth: { provider: "saml" } }), /auth.provider/);
  assert.deepEqual(parseSettings({ repo: "a/b", auth: { provider: "github" } }), { repo: "a/b", branch: "main", role: "editor", auth: { provider: "github" } });
});
