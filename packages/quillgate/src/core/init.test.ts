import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { defaultAnswers, writeInitFiles, type InitAnswers } from "./init";

function tempRepo(remote?: string, files: Record<string, string> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "quillgate-init-"));
  execFileSync("git", ["init", "-q", "-b", "trunk"], { cwd: dir });
  if (remote) execFileSync("git", ["remote", "add", "origin", remote], { cwd: dir });
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), c);
  return dir;
}

const answers = (over: Partial<InitAnswers> = {}): InitAnswers => ({
  repo: "acme/site",
  branch: "main",
  provider: "github",
  role: "editor",
  contentFolder: "content/posts",
  mediaFolder: "public/uploads",
  publicFolder: "/uploads",
  ...over,
});

test("defaults come from the git remote, current branch and site generator", () => {
  const ssh = tempRepo("git@github.com:acme/site.git", { "hugo.toml": "" });
  assert.deepEqual(
    [defaultAnswers(ssh).repo, defaultAnswers(ssh).branch, defaultAnswers(ssh).mediaFolder],
    ["acme/site", "trunk", "static/uploads"],
  );
  const https = tempRepo("https://github.com/acme/my.site.git");
  assert.equal(defaultAnswers(https).repo, "acme/my.site");
  assert.equal(defaultAnswers(https).mediaFolder, "public/uploads");
  assert.equal(defaultAnswers(tempRepo("https://gitlab.com/acme/site.git")).repo, undefined);
});

test("writes settings, CMS config, workflow and .gitignore; refuses to overwrite", () => {
  const dir = tempRepo(undefined, { ".gitignore": "node_modules" });
  const written = writeInitFiles(answers({ provider: "entra", tenantId: "contoso.onmicrosoft.com", mediaFolder: "/static/img/", publicFolder: "img" }), { cwd: dir });
  assert.deepEqual(written, ["quillgate/quillgate.json", "quillgate/config.yml", ".github/workflows/quillgate.yml"]);

  const settings = JSON.parse(fs.readFileSync(path.join(dir, "quillgate/quillgate.json"), "utf8"));
  assert.deepEqual(settings.auth, { provider: "entra", tenantId: "contoso.onmicrosoft.com" });
  const yml = fs.readFileSync(path.join(dir, "quillgate/config.yml"), "utf8");
  assert.match(yml, /^media_folder: static\/img$/m);
  assert.match(yml, /^public_folder: \/img$/m);
  assert.match(yml, /^publish_mode: editorial_workflow$/m);
  assert.doesNotMatch(yml, /__\w+__/);
  const wf = fs.readFileSync(path.join(dir, ".github/workflows/quillgate.yml"), "utf8");
  assert.match(wf, /npx --yes quillgate@\d+\.\d+\.\d+\S* build$/m);
  assert.doesNotMatch(wf, /__\w+__/);
  assert.equal(fs.readFileSync(path.join(dir, ".gitignore"), "utf8"), "node_modules\n# quillgate build output\n.quillgate/\n");

  assert.throws(() => writeInitFiles(answers(), { cwd: dir }), /already exist/);
  writeInitFiles(answers(), { cwd: dir, force: true });
  assert.equal((fs.readFileSync(path.join(dir, ".gitignore"), "utf8").match(/\.quillgate\//g) ?? []).length, 1);
});

test("a custom folder is passed to the workflow; invalid answers write nothing", () => {
  const dir = tempRepo();
  writeInitFiles(answers(), { cwd: dir, dir: "cms" });
  assert.match(fs.readFileSync(path.join(dir, ".github/workflows/quillgate.yml"), "utf8"), / build --dir cms$/m);

  const empty = tempRepo();
  assert.throws(() => writeInitFiles(answers({ provider: "entra" }), { cwd: empty }), /tenantId/);
  assert.equal(fs.existsSync(path.join(empty, "quillgate")), false);
});
