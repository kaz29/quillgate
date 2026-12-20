import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "./config";

const secrets = { GH_APP_ID: "1", GH_INSTALLATION_ID: "2", GH_APP_PRIVATE_KEY: "-----BEGIN-----\\nabc\\n-----END-----" };

test("repository, branch and role come from the runtime file", () => {
  const c = loadConfig(secrets, { owner: "acme", repo: "site", branch: "trunk", role: "writer" });
  assert.deepEqual([c.owner, c.repo, c.defaultBranch, c.editorRole], ["acme", "site", "trunk", "writer"]);
  assert.equal(c.privateKey, "-----BEGIN-----\nabc\n-----END-----");
});

test("environment variables override the runtime file", () => {
  const c = loadConfig({ ...secrets, GH_REPO: "other", EDITOR_ROLE: "admin" }, { owner: "acme", repo: "site", branch: "main", role: "editor" });
  assert.deepEqual([c.repo, c.editorRole], ["other", "admin"]);
});

test("branch and role have defaults; missing secrets or repository fail", () => {
  const c = loadConfig({ ...secrets, GH_OWNER: "acme", GH_REPO: "site" }, {});
  assert.deepEqual([c.defaultBranch, c.editorRole], ["main", "editor"]);
  assert.throws(() => loadConfig({ GH_OWNER: "acme", GH_REPO: "site" }, {}), /GH_APP_ID/);
  assert.throws(() => loadConfig(secrets, {}), /GH_OWNER/);
});
