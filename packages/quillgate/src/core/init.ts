import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { packageRoot, packageVersion } from "./paths";
import { parseSettings, PROVIDERS, type Settings } from "./settings";
import { requiredPlan, providerName } from "./swaConfig";

export interface InitAnswers {
  repo: string;
  branch: string;
  provider: (typeof PROVIDERS)[number];
  tenantId?: string;
  oidcName?: string;
  oidcWellKnown?: string;
  role: string;
  contentFolder: string;
  mediaFolder: string;
  publicFolder: string;
}

export interface InitOptions {
  cwd?: string;
  dir?: string;
  force?: boolean;
  log?: (msg: string) => void;
}

const git = (cwd: string, ...args: string[]) => {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};

/** owner/name from the origin remote, if it is on github.com */
export function detectRepo(cwd: string): string | undefined {
  const url = git(cwd, "remote", "get-url", "origin");
  return url.match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];
}

export function detectBranch(cwd: string): string {
  return git(cwd, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").replace(/^origin\//, "") || git(cwd, "branch", "--show-current") || "main";
}

/** Where the site serves static files from: Hugo uses static/, most others (Next.js, Astro, Vite, Eleventy setups) public/ */
export function detectMediaFolder(cwd: string): string {
  const hugo = ["hugo.toml", "hugo.yaml", "hugo.json", "config.toml"].some((f) => fs.existsSync(path.join(cwd, f)));
  return hugo ? "static/uploads" : "public/uploads";
}

export function defaultAnswers(cwd: string): Partial<InitAnswers> {
  return {
    repo: detectRepo(cwd),
    branch: detectBranch(cwd),
    provider: "entra",
    role: "editor",
    contentFolder: "content/posts",
    mediaFolder: detectMediaFolder(cwd),
    publicFolder: "/uploads",
  };
}

export function settingsFrom(a: InitAnswers): Settings {
  const auth =
    a.provider === "entra"
      ? { provider: a.provider, tenantId: a.tenantId }
      : a.provider === "oidc"
        ? { provider: a.provider, name: a.oidcName, wellKnown: a.oidcWellKnown }
        : { provider: a.provider };
  return parseSettings({ repo: a.repo, branch: a.branch, role: a.role, auth });
}

const fill = (template: string, values: Record<string, string>) =>
  Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`__${k}__`, v), template);

/** Writes quillgate/quillgate.json, quillgate/config.yml and .github/workflows/quillgate.yml */
export function writeInitFiles(answers: InitAnswers, opts: InitOptions = {}): string[] {
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const dirName = opts.dir ?? "quillgate";
  const dir = path.join(cwd, dirName);
  const settings = settingsFrom(answers);
  const templates = path.join(packageRoot(), "templates");
  const slash = (p: string) => p.replace(/^\/+|\/+$/g, "");

  const files: Record<string, string> = {
    [path.join(dir, "quillgate.json")]: JSON.stringify(settings, null, 2) + "\n",
    [path.join(dir, "config.yml")]: fill(fs.readFileSync(path.join(templates, "config.yml"), "utf8"), {
      BRANCH: settings.branch,
      MEDIA_FOLDER: slash(answers.mediaFolder),
      PUBLIC_FOLDER: `/${slash(answers.publicFolder)}`,
      CONTENT_FOLDER: slash(answers.contentFolder),
    }),
    [path.join(cwd, ".github", "workflows", "quillgate.yml")]: fill(fs.readFileSync(path.join(templates, "workflow.yml"), "utf8"), {
      BRANCH: settings.branch,
      DIR: dirName,
      DIR_ARG: dirName === "quillgate" ? "" : ` --dir ${dirName}`,
      VERSION: packageVersion(),
    }),
  };

  const existing = Object.keys(files).filter((f) => fs.existsSync(f));
  if (existing.length && !opts.force)
    throw new Error(`These files already exist (use --force to overwrite):\n  ${existing.map((f) => path.relative(cwd, f)).join("\n  ")}`);

  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }

  const gitignore = path.join(cwd, ".gitignore");
  const ignored = fs.existsSync(gitignore) ? fs.readFileSync(gitignore, "utf8") : "";
  if (!/^\/?\.quillgate\/?$/m.test(ignored)) {
    fs.writeFileSync(gitignore, `${ignored}${ignored && !ignored.endsWith("\n") ? "\n" : ""}# quillgate build output\n.quillgate/\n`);
  }
  return Object.keys(files).map((f) => path.relative(cwd, f));
}

/** What is left to do by hand after init */
export function nextSteps(settings: Settings): string {
  const login = providerName(settings.auth);
  const plan = requiredPlan(settings.auth);
  const authSettings =
    settings.auth.provider === "entra"
      ? "AAD_CLIENT_ID, AAD_CLIENT_SECRET (from your Entra ID app registration)"
      : settings.auth.provider === "oidc"
        ? "OIDC_CLIENT_ID, OIDC_CLIENT_SECRET (from your OpenID Connect provider),\n       QUILLGATE_EDITORS (editors' emails; invitations do not work with custom providers)"
        : "nothing extra";
  return `Next steps (details: https://github.com/kaz29/quillgate/blob/main/docs/setup.md):

  1. Create a GitHub App with Contents: read & write, Pull requests: read & write, Metadata: read.
     Install it on ${settings.repo} only, and note the App ID, Installation ID and a private key.
  2. Create an Azure Static Web App (${plan} plan or above) for the admin, with "Other" as the deployment source.
     Add its deployment token to the repository secrets as QUILLGATE_SWA_TOKEN.
  3. In the Static Web App, add the app settings:
       GH_APP_ID, GH_INSTALLATION_ID, GH_APP_PRIVATE_KEY (one line, newlines as \\n)
       sign-in: ${authSettings}
  4. Protect ${settings.branch} with a ruleset: require a pull request, 0 approvals, exclude cms/* branches.
     Enable "Allow auto-merge" in the repository settings.
  5. Commit and push the new files. The quillgate workflow deploys the admin.
  6. ${
    settings.auth.provider === "oidc"
      ? `List editors in QUILLGATE_EDITORS; they get the role "${settings.role}" when they sign in.`
      : `Invite editors with the role "${settings.role}" (Static Web App > Role management, provider: ${login === "aad" ? "Microsoft Entra ID" : "GitHub"}).`
  }
`;
}
