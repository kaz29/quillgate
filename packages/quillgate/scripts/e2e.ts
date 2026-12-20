// Packs quillgate, installs the tarball like a user would, and runs init + build in sample repositories.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const run = (cmd: string, args: string[], cwd: string) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const pkgDir = process.cwd();
const work = fs.mkdtempSync(path.join(os.tmpdir(), "quillgate-e2e-"));

const tarball = path.join(work, run("npm", ["pack", "--pack-destination", work, "--silent"], pkgDir).trim().split("\n").at(-1)!);
const files = run("tar", ["-tzf", tarball], work).split("\n");
for (const f of ["package/dist/cli.js", "package/dist/api/index.js", "package/assets/index.html", "package/templates/config.yml", "package/templates/workflow.yml", "package/README.md", "package/LICENSE"])
  assert.ok(files.includes(f), `${f} missing from the package`);
assert.ok(!files.some((f) => f.includes("/src/") || f.endsWith(".test.ts")), "sources must not be published");

const prefix = path.join(work, "prefix");
run("npm", ["install", "--prefix", prefix, "--no-audit", "--no-fund", "--silent", tarball], work);
const cli = path.join(prefix, "node_modules", ".bin", "quillgate");

function repo(name: string, remote: string, files: Record<string, string>) {
  const dir = path.join(work, name);
  fs.mkdirSync(dir);
  run("git", ["init", "-q", "-b", "main"], dir);
  run("git", ["remote", "add", "origin", remote], dir);
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), c);
  return dir;
}

const cases: { name: string; remote: string; files: Record<string, string>; args: string[]; media: string; login: string }[] = [
  { name: "hugo", remote: "git@github.com:acme/hugo-site.git", files: { "hugo.toml": "" }, args: ["--auth", "github"], media: "static/uploads", login: "github" },
  { name: "next", remote: "https://github.com/acme/next-site.git", files: { "package.json": "{}" }, args: ["--auth", "entra", "--tenant", "contoso.onmicrosoft.com", "--role", "writer"], media: "public/uploads", login: "aad" },
  { name: "oidc", remote: "https://github.com/acme/docs.git", files: {}, args: ["--auth", "oidc", "--oidc-name", "okta", "--oidc-well-known", "https://id.example.com/.well-known/openid-configuration"], media: "public/uploads", login: "okta" },
];

for (const c of cases) {
  const dir = repo(c.name, c.remote, c.files);
  const out = run(cli, ["init", "--yes", ...c.args], dir);
  assert.match(out, /Next steps/);
  if (c.login === "okta") assert.match(out, /QUILLGATE_EDITORS/);
  assert.match(fs.readFileSync(path.join(dir, "quillgate/config.yml"), "utf8"), new RegExp(`^media_folder: ${c.media}$`, "m"));

  run(cli, ["build"], dir);
  const admin = path.join(dir, ".quillgate/admin");
  const api = path.join(dir, ".quillgate/api");
  for (const f of ["index.html", "config.yml", "sveltia-cms.js", "staticwebapp.config.json"]) assert.ok(fs.existsSync(path.join(admin, f)), `${c.name}: admin/${f}`);
  assert.ok(fs.readdirSync(path.join(admin, "chunks")).length > 0, `${c.name}: chunks`);
  assert.ok(!fs.readdirSync(path.join(admin, "chunks"), { recursive: true }).some((f) => String(f).endsWith(".map")), `${c.name}: no source maps`);

  const repoName = c.remote.match(/github\.com[:/](.+?)(\.git)?$/)![1];
  assert.match(fs.readFileSync(path.join(admin, "index.html"), "utf8"), new RegExp(`"repo":"${repoName}"`));
  const swa = JSON.parse(fs.readFileSync(path.join(admin, "staticwebapp.config.json"), "utf8"));
  assert.equal(swa.responseOverrides["401"].redirect, `/.auth/login/${c.login}`);
  assert.equal(swa.auth?.rolesSource, c.login === "okta" ? "/api/roles" : undefined);

  const runtime = JSON.parse(fs.readFileSync(path.join(api, "quillgate.runtime.json"), "utf8"));
  assert.equal(`${runtime.owner}/${runtime.repo}`, repoName);
  assert.deepEqual(fs.readdirSync(api).sort(), ["host.json", "index.js", "package.json", "quillgate.runtime.json"]);
  // The bundle must load with no node_modules next to it (the Functions worker provides @azure/functions-core)
  run(process.execPath, ["-e", "require('./index.js')"], api);
  assert.match(fs.readFileSync(path.join(dir, ".gitignore"), "utf8"), /^\.quillgate\/$/m);
  console.log(`ok ${c.name}`);
}

fs.rmSync(work, { recursive: true, force: true });
console.log("e2e passed");
