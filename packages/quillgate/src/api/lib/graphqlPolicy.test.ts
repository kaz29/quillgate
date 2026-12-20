import assert from "node:assert/strict";
import { test } from "node:test";
import { addCoAuthor, evaluateGraphQL } from "./graphqlPolicy";

const ev = (query: string, variables: unknown = {}, operationName?: string) =>
  evaluateGraphQL({ query, variables, operationName, owner: "acme", repo: "site" });

// Same shape as the query Sveltia actually sends (the selection contains a literal)
const COMMIT = `mutation($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { oid committedDate file_0: file(path: "content/posts/a.md") { oid } } }
}`;
const commitInput = (branchName: string, repositoryNameWithOwner = "acme/site") => ({
  input: { branch: { repositoryNameWithOwner, branchName }, message: { headline: "Create a" }, expectedHeadOid: "abc", fileChanges: {} },
});

test("queries are allowed", () => {
  const d = ev(`query($owner: String!) { repository(owner: $owner, name: "x") { id } }`);
  assert.equal(d.ok, true);
});

test("createCommitOnBranch only to cms/* of the target repository", () => {
  assert.equal(ev(COMMIT, commitInput("cms/posts/a")).ok, true);
  assert.equal(ev(COMMIT, commitInput("main")).ok, false);
  assert.equal(ev(COMMIT, commitInput("cms/posts/a", "acme/other")).ok, false);
  assert.equal(ev(COMMIT, commitInput("cms/posts/a", "ACME/Site")).ok, true);
});

test("createRef only for refs/heads/cms/*", () => {
  const q = `mutation($input: CreateRefInput!) { createRef(input: $input) { ref { name } } }`;
  assert.equal(ev(q, { input: { repositoryId: "R", name: "refs/heads/cms/posts/a", oid: "abc" } }).ok, true);
  assert.equal(ev(q, { input: { repositoryId: "R", name: "refs/heads/main", oid: "abc" } }).ok, false);
});

test("mutations not on the allow list are denied", () => {
  assert.equal(ev(`mutation($input: MergePullRequestInput!) { mergePullRequest(input: $input) { clientMutationId } }`).ok, false);
  assert.equal(ev(`mutation($input: DeleteRefInput!) { deleteRef(input: $input) { clientMutationId } }`).ok, false);
  // also when bundled with an allowed mutation
  assert.equal(
    ev(
      `mutation($a: CreateRefInput!, $b: DeleteRefInput!) { createRef(input: $a) { clientMutationId } deleteRef(input: $b) { clientMutationId } }`,
      { a: { name: "refs/heads/cms/x" }, b: {} },
    ).ok,
    false,
  );
});

test("mutations with a literal input are denied (only variables can be checked)", () => {
  const q = `mutation { createRef(input: { repositoryId: "R", name: "refs/heads/main", oid: "abc" }) { clientMutationId } }`;
  assert.equal(ev(q).ok, false);
});

test("subscriptions, unparsable and ambiguous multi-operation documents are denied", () => {
  assert.equal(ev(`subscription { x }`).ok, false);
  assert.equal(ev(`mutation {`).ok, false);
  assert.equal(ev(`query A { a } mutation B($i: CreateRefInput!) { createRef(input: $i) { clientMutationId } }`).ok, false);
});

test("the operation selected by operationName is the one evaluated", () => {
  const q = `query A { viewer { login } } mutation B($i: DeleteRefInput!) { deleteRef(input: $i) { clientMutationId } }`;
  assert.equal(ev(q, {}, "A").ok, true);
  assert.equal(ev(q, {}, "B").ok, false);
});

test("Co-authored-by is appended to the body once", () => {
  const v = commitInput("cms/posts/a") as Record<string, any>;
  addCoAuthor(v, "input", { name: "editor@example.com", email: "editor@example.com" });
  assert.equal(v.input.message.body, "Co-authored-by: editor@example.com <editor@example.com>");
  addCoAuthor(v, "input", { name: "editor@example.com", email: "editor@example.com" });
  assert.equal(v.input.message.body, "Co-authored-by: editor@example.com <editor@example.com>");
  v.input.message.body = "Body\n";
  addCoAuthor(v, "input", { name: "a<b>", email: "x@y" });
  assert.equal(v.input.message.body, "Body\n\nCo-authored-by: ab <x@y>");
});
