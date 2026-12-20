import { Kind, parse, type DocumentNode, type OperationDefinitionNode } from "graphql";
import { CMS_BRANCH, type Decision } from "./policy";

export interface GraphQLInput {
  query: unknown;
  variables: unknown;
  operationName?: unknown;
  owner: string;
  repo: string;
}

/** On success: the operation kind and fields (for logging) and, for mutations, the `input` variable name per field */
export type GraphQLDecision =
  | { ok: true; operation: "query" | "mutation"; fields: string[]; inputVars: Record<string, string> }
  | { ok: false; reason: string };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/**
 * Mutations Sveltia CMS uses, each with a check of its `input` variable.
 * The GitHub App is installed on the target repository only, so operations that address objects by ID
 * (repositoryId, pullRequestId) are already confined to it by the token. Only operations that address a
 * repository by name, and branch names, are checked here.
 */
const MUTATIONS: Record<string, (input: Record<string, unknown>, i: GraphQLInput) => Decision> = {
  createCommitOnBranch: (input, i) => {
    const branch = obj(input.branch);
    const nwo = branch.repositoryNameWithOwner;
    const name = branch.branchName;
    if (typeof nwo !== "string" || nwo.toLowerCase() !== `${i.owner}/${i.repo}`.toLowerCase())
      return deny("createCommitOnBranch: target repository only (by repositoryNameWithOwner)");
    if (typeof name !== "string" || !name.startsWith(CMS_BRANCH)) return deny("createCommitOnBranch: cms/* only");
    return ok;
  },
  createRef: (input) => {
    const name = input.name;
    return typeof name === "string" && name.startsWith(`refs/heads/${CMS_BRANCH}`) ? ok : deny("createRef: cms/* only");
  },
  convertPullRequestToDraft: () => ok,
  markPullRequestReadyForReview: () => ok,
  enablePullRequestAutoMerge: () => ok,
  disablePullRequestAutoMerge: () => ok,
};

const ok: Decision = { ok: true };
const deny = (reason: string): Decision => ({ ok: false, reason });

/**
 * Evaluates a GraphQL request.
 * - Queries are allowed (the token can only read the target repository).
 * - Mutations: top-level fields must be on the allow list and take exactly `input: $variable`, whose value is checked.
 *   Selections may contain literals (Sveltia sends `file(path: "...")`), so literals are not rejected wholesale.
 * - Subscriptions, fragments at the mutation root and ambiguous multi-operation documents are denied.
 */
export function evaluateGraphQL(i: GraphQLInput): GraphQLDecision {
  if (typeof i.query !== "string") return { ok: false, reason: "graphql: query missing" };

  let doc: DocumentNode;
  try {
    doc = parse(i.query);
  } catch {
    return { ok: false, reason: "graphql: parse error" };
  }

  const ops = doc.definitions.filter((d): d is OperationDefinitionNode => d.kind === Kind.OPERATION_DEFINITION);
  let op: OperationDefinitionNode | undefined;
  if (typeof i.operationName === "string" && i.operationName) {
    op = ops.find((o) => o.name?.value === i.operationName);
  } else if (ops.length === 1) {
    op = ops[0];
  }
  if (!op) return { ok: false, reason: "graphql: operation not found or ambiguous" };

  const fields: string[] = [];
  const inputVars: Record<string, string> = {};

  if (op.operation === "query") {
    for (const s of op.selectionSet.selections) if (s.kind === Kind.FIELD) fields.push(s.name.value);
    return { ok: true, operation: "query", fields, inputVars };
  }
  if (op.operation !== "mutation") return { ok: false, reason: `graphql: ${op.operation} not allowed` };

  const variables = obj(i.variables);
  for (const sel of op.selectionSet.selections) {
    if (sel.kind !== Kind.FIELD) return { ok: false, reason: "graphql: fragments at mutation root not allowed" };
    const name = sel.name.value;
    if (name === "__typename") continue;
    const check = MUTATIONS[name];
    if (!check) return { ok: false, reason: `graphql: mutation ${name} not allowed` };

    const args = sel.arguments ?? [];
    const inputArg = args.find((a) => a.name.value === "input");
    if (args.length !== 1 || !inputArg || inputArg.value.kind !== Kind.VARIABLE)
      return { ok: false, reason: `graphql: ${name} must take only input: $variable` };

    const varName = inputArg.value.name.value;
    const d = check(obj(variables[varName]), i);
    if (!d.ok) return d;
    fields.push(name);
    inputVars[name] = varName;
  }
  if (!fields.length) return { ok: false, reason: "graphql: empty mutation" };
  return { ok: true, operation: "mutation", fields, inputVars };
}

/**
 * Appends a Co-authored-by trailer to the createCommitOnBranch message body.
 * GraphQL commits are authored by the App's bot, so this records on GitHub who actually made the edit.
 */
export function addCoAuthor(variables: Record<string, unknown>, varName: string, coAuthor: { name: string; email: string }): void {
  const input = obj(variables[varName]);
  const message = obj(input.message);
  const trailer = `Co-authored-by: ${coAuthor.name.replace(/[<>\r\n]/g, "")} <${coAuthor.email.replace(/[<>\r\n]/g, "")}>`;
  const body = typeof message.body === "string" ? message.body.trimEnd() : "";
  if (body.includes(trailer)) return;
  message.body = body ? `${body}\n\n${trailer}` : trailer;
  input.message = message;
  variables[varName] = input;
}
