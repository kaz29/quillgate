import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "./policy";

const base = { defaultBranch: "main", body: {} as unknown };
const ev = (method: string, subpath: string, body: unknown = {}) => evaluate({ ...base, method, subpath, body });

test("reads are allowed", () => {
  assert.equal(ev("GET", "contents/content/posts/a.md").ok, true);
});

test("cms/* branches can be created, moved and deleted; the default branch cannot", () => {
  assert.equal(ev("POST", "git/refs", { ref: "refs/heads/cms/posts/a" }).ok, true);
  assert.equal(ev("POST", "git/refs", { ref: "refs/heads/main" }).ok, false);
  assert.equal(ev("PATCH", "git/refs/heads/cms/posts/a", { sha: "x", force: true }).ok, true);
  assert.equal(ev("PATCH", "git/refs/heads/main", { sha: "x" }).ok, false);
  assert.equal(ev("DELETE", "git/refs/heads/main").ok, false);
  assert.equal(ev("DELETE", "git/refs/heads/cms/posts/a").ok, true);
});

test("the Git Data API, commit statuses and the contents API are denied", () => {
  // Sveltia commits through GraphQL createCommitOnBranch, so these are never needed
  assert.equal(ev("POST", "git/blobs").ok, false);
  assert.equal(ev("POST", "git/trees").ok, false);
  assert.equal(ev("POST", "git/commits").ok, false);
  assert.equal(ev("POST", "statuses/0123456789abcdef").ok, false);
  assert.equal(ev("PUT", "contents/content/posts/a.md").ok, false);
});

test("pull requests only from cms/* into the default branch; merging is allowed", () => {
  assert.equal(ev("POST", "pulls", { head: "cms/posts/a", base: "main" }).ok, true);
  assert.equal(ev("POST", "pulls", { head: "feature/x", base: "main" }).ok, false);
  assert.equal(ev("POST", "pulls", { head: "cms/posts/a", base: "release" }).ok, false);
  assert.equal(ev("PUT", "pulls/12/merge").ok, true);
  assert.equal(ev("PATCH", "pulls/12").ok, true);
});

test("settings and unknown writes are denied", () => {
  assert.equal(ev("PUT", "collaborators/evil").ok, false);
  assert.equal(ev("POST", "hooks").ok, false);
  assert.equal(ev("PATCH", "").ok, false);
});

test("PATCH issues/:n is allowed only for labels (Sveltia's label swap)", () => {
  assert.equal(ev("PATCH", "issues/3", { labels: ["sveltia-cms/pending_review"] }).ok, true);
  assert.equal(ev("PATCH", "issues/3", { labels: [], state: "closed" }).ok, false);
  assert.equal(ev("PATCH", "issues/3", { title: "x" }).ok, false);
  assert.equal(ev("PATCH", "issues/3", {}).ok, false);
});

test("approving pull requests (reviews) is denied", () => {
  assert.equal(ev("POST", "pulls/3/reviews", { event: "APPROVE" }).ok, false);
});
