import fs from "node:fs";
import path from "node:path";

export const USER_AGENT = "quillgate-proxy";

export interface Config {
  appId: string;
  installationId: string;
  privateKey: string;
  owner: string;
  repo: string;
  defaultBranch: string;
  editorRole: string;
}

/** Written next to the bundled functions by `quillgate build` from quillgate.json */
export interface RuntimeSettings {
  owner: string;
  repo: string;
  branch: string;
  role: string;
}

export const RUNTIME_FILE = "quillgate.runtime.json";

function readRuntime(): Partial<RuntimeSettings> {
  const dir = typeof __dirname !== "undefined" ? __dirname : process.cwd();
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, RUNTIME_FILE), "utf8"));
  } catch {
    return {};
  }
}

function pick(name: string, env: NodeJS.ProcessEnv, fallback?: string): string {
  const v = env[name] || fallback;
  if (!v) throw new Error(`Missing setting: ${name}`);
  return v;
}

/** The editor role without requiring the GitHub secrets (for the roles function) */
export function loadRuntimeRole(env: NodeJS.ProcessEnv = process.env, runtime: Partial<RuntimeSettings> = readRuntime()): string {
  return env.EDITOR_ROLE || runtime.role || "editor";
}

let cached: Config | undefined;

/**
 * Secrets come from app settings (environment variables). The repository, branch and role come from
 * quillgate.runtime.json so they cannot drift from the CMS configuration; environment variables override them.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env, runtime: Partial<RuntimeSettings> = readRuntime()): Config {
  if (cached && env === process.env) return cached;
  const cfg: Config = {
    appId: pick("GH_APP_ID", env),
    installationId: pick("GH_INSTALLATION_ID", env),
    // App settings often carry the PEM on one line with literal \n
    privateKey: pick("GH_APP_PRIVATE_KEY", env).replace(/\\n/g, "\n"),
    owner: pick("GH_OWNER", env, runtime.owner),
    repo: pick("GH_REPO", env, runtime.repo),
    defaultBranch: pick("GH_DEFAULT_BRANCH", env, runtime.branch ?? "main"),
    editorRole: pick("EDITOR_ROLE", env, runtime.role ?? "editor"),
  };
  if (env === process.env) cached = cfg;
  return cfg;
}
