import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { build } from "./core/build";
import { dev } from "./core/dev";
import { defaultAnswers, nextSteps, settingsFrom, writeInitFiles, type InitAnswers } from "./core/init";
import { packageVersion, sveltiaVersion } from "./core/paths";
import { PROVIDERS, SettingsError } from "./core/settings";

const HELP = `quillgate: Sveltia CMS on Azure Static Web Apps for editors without GitHub accounts

Usage:
  npx quillgate init   Add quillgate to this repository (asks a few questions)
  npx quillgate build  Build the admin into .quillgate/ (used by the workflow)
  npx quillgate dev    Build and run the admin locally with the SWA CLI

Options:
  --dir <folder>       Folder with quillgate.json and config.yml (default: quillgate)
  --out <folder>       build output (default: .quillgate)
  --port <number>      dev server port (default: 4280)

init options (skip the questions with --yes):
  --repo <owner/name>  --branch <name>  --role <name>
  --auth <${PROVIDERS.join("|")}>  --tenant <id>  --oidc-name <name>  --oidc-well-known <url>
  --content <folder>   --media <folder>  --public <path>
  --yes                use detected values and defaults for anything not given
  --force              overwrite existing files

  -v, --version        -h, --help
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: "string" },
    out: { type: "string" },
    port: { type: "string" },
    repo: { type: "string" },
    branch: { type: "string" },
    role: { type: "string" },
    auth: { type: "string" },
    tenant: { type: "string" },
    "oidc-name": { type: "string" },
    "oidc-well-known": { type: "string" },
    content: { type: "string" },
    media: { type: "string" },
    public: { type: "string" },
    yes: { type: "boolean", short: "y" },
    force: { type: "boolean" },
    version: { type: "boolean", short: "v" },
    help: { type: "boolean", short: "h" },
  },
});

async function ask(defaults: Partial<InitAnswers>): Promise<InitAnswers> {
  const given: Partial<InitAnswers> = {
    repo: values.repo,
    branch: values.branch,
    role: values.role,
    provider: values.auth as InitAnswers["provider"] | undefined,
    tenantId: values.tenant,
    oidcName: values["oidc-name"],
    oidcWellKnown: values["oidc-well-known"],
    contentFolder: values.content,
    mediaFolder: values.media,
    publicFolder: values.public,
  };
  const merged = { ...defaults, ...Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)) } as InitAnswers;
  if (values.yes || !process.stdin.isTTY) return merged;

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const q = async (label: string, key: keyof InitAnswers, hint = "") => {
    if (given[key] !== undefined) return;
    const def = merged[key];
    const a = (await rl.question(`${label}${hint}${def ? ` (${def})` : ""}: `)).trim();
    if (a) (merged as unknown as Record<string, string>)[key] = a;
  };
  try {
    await q("GitHub repository the CMS writes to (owner/name)", "repo");
    await q("Branch that publishes the site", "branch");
    await q("Sign-in", "provider", ` [${PROVIDERS.join(", ")}]`);
    if (merged.provider === "entra") await q("Entra ID tenant ID", "tenantId");
    if (merged.provider === "oidc") {
      await q("Provider name (lowercase, used in /.auth/login/<name>)", "oidcName");
      await q("OpenID configuration URL (.well-known/openid-configuration)", "oidcWellKnown");
    }
    await q("Role editors need", "role");
    await q("Folder for posts", "contentFolder");
    await q("Folder for uploaded images", "mediaFolder");
    await q("URL path of that folder on the site", "publicFolder");
  } finally {
    rl.close();
  }
  return merged;
}

async function main(): Promise<number> {
  const command = positionals[0];
  if (values.version) {
    console.log(`quillgate ${packageVersion()} (Sveltia CMS ${sveltiaVersion()})`);
    return 0;
  }
  if (values.help || !command) {
    console.log(HELP);
    return command || values.help ? 0 : 1;
  }

  const common = { dir: values.dir, out: values.out, log: (m: string) => console.log(m) };
  switch (command) {
    case "init": {
      const answers = await ask(defaultAnswers(process.cwd()));
      const files = writeInitFiles(answers, { dir: values.dir, force: values.force });
      console.log(`\nCreated:\n  ${files.join("\n  ")}\n`);
      console.log(nextSteps(settingsFrom(answers)));
      return 0;
    }
    case "build":
      build(common);
      return 0;
    case "dev":
      return dev({ ...common, port: values.port ? Number(values.port) : undefined });
    default:
      console.error(`Unknown command: ${command}\n`);
      console.log(HELP);
      return 1;
  }
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(e instanceof SettingsError || e instanceof Error ? `error: ${e.message}` : e);
    process.exit(1);
  },
);
