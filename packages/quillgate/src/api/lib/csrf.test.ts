import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCsrf } from "./csrf";

const host = "admin.example.net";
const base = { method: "POST", secFetchSite: null, origin: null, host };

test("GET and HEAD always pass", () => {
  assert.equal(checkCsrf({ ...base, method: "GET" }).ok, true);
  assert.equal(checkCsrf({ ...base, method: "head" }).ok, true);
});

test("writes with Sec-Fetch-Site: same-origin pass (the Authorization header is not used)", () => {
  assert.equal(checkCsrf({ ...base, secFetchSite: "same-origin" }).ok, true);
});

test("any other Sec-Fetch-Site is denied, even with a matching Origin", () => {
  for (const s of ["cross-site", "same-site", "none"]) {
    assert.equal(checkCsrf({ ...base, secFetchSite: s, origin: `https://${host}` }).ok, false, s);
  }
});

test("without Sec-Fetch-Site, the Origin host decides", () => {
  assert.equal(checkCsrf({ ...base, origin: `https://${host}` }).ok, true);
  assert.equal(checkCsrf({ ...base, origin: "https://evil.example" }).ok, false);
  assert.equal(checkCsrf({ ...base, origin: "null" }).ok, false);
  assert.equal(checkCsrf({ ...base, origin: `https://${host}`, host: "" }).ok, false);
});

test("writes with neither Sec-Fetch-Site nor Origin are denied", () => {
  assert.deepEqual(checkCsrf(base), { ok: false, reason: "missing origin" });
});
