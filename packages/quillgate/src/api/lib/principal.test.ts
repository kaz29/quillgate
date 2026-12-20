import assert from "node:assert/strict";
import { test } from "node:test";
import { coAuthorOf, hasRole, parsePrincipal } from "./principal";

const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64");
const p = (identityProvider: string, userDetails: string) => ({ identityProvider, userId: "u1", userDetails, userRoles: ["authenticated", "editor"] });

test("parses the SWA principal header and checks roles", () => {
  const principal = parsePrincipal(encode(p("aad", "editor@example.com")));
  assert.equal(hasRole(principal, "editor"), true);
  assert.equal(hasRole(principal, "admin"), false);
  assert.equal(parsePrincipal("not base64 json"), null);
  assert.equal(parsePrincipal(encode({ userDetails: "x" })), null);
  assert.equal(parsePrincipal(undefined), null);
});

test("co-author email per identity provider", () => {
  assert.deepEqual(coAuthorOf(p("aad", "editor@example.com")), { name: "editor@example.com", email: "editor@example.com" });
  assert.deepEqual(coAuthorOf(p("github", "octocat")), { name: "octocat", email: "octocat@users.noreply.github.com" });
  assert.deepEqual(coAuthorOf(p("okta", "Jane Doe")), { name: "Jane Doe", email: "u1@users.noreply.invalid" });
});
