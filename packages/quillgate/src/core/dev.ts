import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { build, type BuildOptions } from "./build";
import { providerName } from "./swaConfig";

const SECRETS = ["GH_APP_ID", "GH_INSTALLATION_ID", "GH_APP_PRIVATE_KEY"] as const;

/** Cookie the SWA CLI emulator accepts as a signed-in editor (its mock sign-in page does not apply custom roles) */
export function devCookieSnippet(role: string, provider: string): string {
  const principal = {
    identityProvider: provider,
    userId: "local-editor",
    userDetails: "editor@example.com",
    userRoles: ["anonymous", "authenticated", role],
    claims: [],
  };
  return `document.cookie = "StaticWebAppsAuthCookie=" + btoa(JSON.stringify(${JSON.stringify(principal)})) + "; path=/";`;
}

/** Builds for the emulator and starts it with the SWA CLI (needs Azure Functions Core Tools for the API) */
export function dev(opts: BuildOptions & { port?: number } = {}): Promise<number> {
  const log = opts.log ?? console.log;
  const result = build({ ...opts, local: true, log });

  const missing = SECRETS.filter((k) => !process.env[k]);
  if (missing.length) log(`warning: ${missing.join(", ")} not set; the API cannot reach GitHub until they are exported.`);
  const values: Record<string, string> = { FUNCTIONS_WORKER_RUNTIME: "node" };
  for (const k of SECRETS) if (process.env[k]) values[k] = process.env[k]!;
  fs.writeFileSync(path.join(result.apiDir, "local.settings.json"), JSON.stringify({ IsEncrypted: false, Values: values }, null, 2));

  const port = opts.port ?? 4280;
  log(`
Open http://localhost:${port}/ and run this in the browser's developer console, then reload:

  ${devCookieSnippet(result.settings.role, providerName(result.settings.auth))}
`);

  const args = ["--yes", "@azure/static-web-apps-cli", "start", result.adminDir, "--api-location", result.apiDir, "--port", String(port)];
  return new Promise((resolve) => {
    const child = spawn("npx", args, { stdio: "inherit", cwd: opts.cwd });
    child.on("exit", (code) => resolve(code ?? 0));
  });
}
