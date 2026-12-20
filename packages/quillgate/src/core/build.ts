import fs from "node:fs";
import path from "node:path";
import { RUNTIME_FILE, type RuntimeSettings } from "../api/lib/config";
import { packageRoot, packageVersion, sveltiaDist } from "./paths";
import { loadSettings, type Settings } from "./settings";
import { swaConfig } from "./swaConfig";

export interface BuildOptions {
  cwd?: string;
  /** Folder with quillgate.json and config.yml, relative to cwd */
  dir?: string;
  /** Output folder, relative to cwd */
  out?: string;
  /** For the SWA CLI emulator (no custom sign-in registration) */
  local?: boolean;
  log?: (msg: string) => void;
}

export interface BuildResult {
  settings: Settings;
  adminDir: string;
  apiDir: string;
  warnings: string[];
}

/** Backend settings injected into index.html. Anything the user put under `backend` in config.yml is overridden. */
function backendScript(settings: Settings): string {
  const backend = { name: "github", repo: settings.repo, branch: settings.branch };
  // Escape "<" so the JSON cannot close the script element
  return JSON.stringify(backend).replace(/</g, "\\u003c");
}

function checkCmsConfig(yml: string, settings: Settings): string[] {
  const warnings: string[] = [];
  if (!/^publish_mode:\s*["']?editorial_workflow["']?\s*(#.*)?$/m.test(yml))
    warnings.push(
      `config.yml does not set "publish_mode: editorial_workflow". quillgate only lets the CMS write through pull requests, so saving will fail without it.`,
    );
  if (/^backend:/m.test(yml))
    warnings.push(`config.yml has a "backend" section. quillgate overrides it with ${settings.repo} (${settings.branch}) from quillgate.json.`);
  return warnings;
}

export function build(opts: BuildOptions = {}): BuildResult {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const dir = path.resolve(cwd, opts.dir ?? "quillgate");
  const out = path.resolve(cwd, opts.out ?? ".quillgate");
  const log = opts.log ?? (() => {});
  const pkg = packageRoot();

  const settings = loadSettings(path.join(dir, "quillgate.json"));
  const cmsConfigFile = path.join(dir, "config.yml");
  if (!fs.existsSync(cmsConfigFile)) throw new Error(`${cmsConfigFile} not found. Run "npx quillgate init" first.`);
  const cmsConfig = fs.readFileSync(cmsConfigFile, "utf8");
  const warnings = checkCmsConfig(cmsConfig, settings);

  const bundledApi = path.join(pkg, "dist", "api", "index.js");
  if (!fs.existsSync(bundledApi)) throw new Error(`${bundledApi} is missing. Build the quillgate package first (pnpm build).`);

  fs.rmSync(out, { recursive: true, force: true });
  const adminDir = path.join(out, "admin");
  const apiDir = path.join(out, "api");
  fs.mkdirSync(adminDir, { recursive: true });
  fs.mkdirSync(apiDir, { recursive: true });

  // Admin: Sveltia CMS from the pinned dependency (not a CDN), the user's config and the SWA config
  const html = fs.readFileSync(path.join(pkg, "assets", "index.html"), "utf8").replace("__QUILLGATE_BACKEND__", backendScript(settings));
  fs.writeFileSync(path.join(adminDir, "index.html"), html);
  fs.writeFileSync(path.join(adminDir, "config.yml"), cmsConfig);
  const cms = sveltiaDist();
  fs.copyFileSync(path.join(cms, "sveltia-cms.js"), path.join(adminDir, "sveltia-cms.js"));
  fs.cpSync(path.join(cms, "chunks"), path.join(adminDir, "chunks"), { recursive: true, filter: (f) => !f.endsWith(".map") });
  fs.writeFileSync(path.join(adminDir, "staticwebapp.config.json"), JSON.stringify(swaConfig(settings, { local: opts.local }), null, 2));

  // API: one self-contained file, so the deploy needs no npm install
  fs.copyFileSync(bundledApi, path.join(apiDir, "index.js"));
  fs.writeFileSync(
    path.join(apiDir, "package.json"),
    JSON.stringify({ name: "quillgate-api", version: packageVersion(), private: true, main: "index.js" }, null, 2),
  );
  fs.writeFileSync(path.join(apiDir, "host.json"), JSON.stringify({ version: "2.0" }, null, 2));
  const [owner, repo] = settings.repo.split("/");
  const runtime: RuntimeSettings = { owner, repo, branch: settings.branch, role: settings.role };
  fs.writeFileSync(path.join(apiDir, RUNTIME_FILE), JSON.stringify(runtime, null, 2));

  for (const w of warnings) log(`warning: ${w}`);
  log(`built ${path.relative(cwd, adminDir)} and ${path.relative(cwd, apiDir)} for ${settings.repo} (${settings.auth.provider} sign-in)`);
  return { settings, adminDir, apiDir, warnings };
}
