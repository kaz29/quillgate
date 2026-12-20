import assert from "node:assert/strict";
import { test } from "node:test";
import { parseEditors, rolesFor } from "./roles";

const editors = parseEditors(" Jane@Example.com, bob@example.com;\ncarol ");

test("editors are matched case-insensitively by user name or email claims", () => {
  assert.deepEqual(rolesFor({ userDetails: "jane@example.com" }, editors, "editor"), ["editor"]);
  assert.deepEqual(rolesFor({ userDetails: "Carol" }, editors, "editor"), ["editor"]);
  assert.deepEqual(rolesFor({ userDetails: "Bob Smith", claims: [{ typ: "email", val: "BOB@example.com" }] }, editors, "writer"), ["writer"]);
  assert.deepEqual(
    rolesFor({ userDetails: "x", claims: [{ typ: "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress", val: "jane@example.com" }] }, editors, "editor"),
    ["editor"],
  );
});

test("anyone else, other claims and an empty list get no role", () => {
  assert.deepEqual(rolesFor({ userDetails: "eve@example.com" }, editors, "editor"), []);
  assert.deepEqual(rolesFor({ userDetails: "eve", claims: [{ typ: "name", val: "jane@example.com" }] }, editors, "editor"), []);
  assert.deepEqual(rolesFor({ userDetails: "jane@example.com" }, parseEditors(undefined), "editor"), []);
  assert.deepEqual(rolesFor({}, editors, "editor"), []);
});
