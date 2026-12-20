import { app, type HttpRequest, type HttpResponseInit, type InvocationContext } from "@azure/functions";
import { loadConfig, USER_AGENT } from "../lib/config";
import { checkCsrf } from "../lib/csrf";
import { getInstallationToken } from "../lib/githubApp";
import { addCoAuthor, evaluateGraphQL } from "../lib/graphqlPolicy";
import { evaluate } from "../lib/policy";
import { coAuthorOf, hasRole, parsePrincipal, type Principal } from "../lib/principal";

const json = (status: number, body: unknown): HttpResponseInit => ({ status, jsonBody: body });

/** Sveltia calls GET /user right after signing in. An installation token cannot, so answer from the SWA identity. */
const userStub = (p: Principal) => ({
  id: 0,
  login: p.userDetails,
  name: p.userDetails,
  email: p.userDetails.includes("@") ? p.userDetails : null,
  avatar_url: "",
  html_url: "",
});

async function handler(req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> {
  const cfg = loadConfig();
  const principal = parsePrincipal(req.headers.get("x-ms-client-principal"));
  if (!hasRole(principal, cfg.editorRole)) return json(403, { message: "forbidden" });

  const method = req.method.toUpperCase();
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";

  // CSRF: writes must come from the same origin (see csrf.ts)
  const csrf = checkCsrf({
    method,
    secFetchSite: req.headers.get("sec-fetch-site"),
    origin: req.headers.get("origin"),
    host,
  });
  if (!csrf.ok) {
    ctx.warn(`csrf denied ${principal.userDetails}: ${csrf.reason} (origin=${req.headers.get("origin")}, host=${host})`);
    return json(403, { message: csrf.reason });
  }

  // Sveltia appends /api/v3 to any non-default api_root; strip it (pagination Links do not have it)
  const path = (req.params.path ?? "").replace(/^\/+/, "").replace(/^api\/v3(\/|$)/, "");
  if (/(^|\/)\.\.?(\/|$)/.test(path) || path.includes("%")) return json(400, { message: "bad path" });

  if (path === "user") return json(200, userStub(principal));
  if (path === "graphql") return graphql(req, ctx, principal, cfg);

  const repoRoot = `repos/${cfg.owner}/${cfg.repo}`;
  if (path !== repoRoot && !path.startsWith(`${repoRoot}/`)) return json(403, { message: "outside target repo" });
  const subpath = path.slice(repoRoot.length + 1);

  const rawBody = method === "GET" || method === "HEAD" ? undefined : await req.text();
  let parsed: Record<string, unknown> | undefined;
  if (rawBody) {
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      /* a non-JSON body is evaluated as no body */
    }
  }

  const decision = evaluate({ method, subpath, body: parsed, defaultBranch: cfg.defaultBranch });
  if (!decision.ok) {
    ctx.warn(`denied ${principal.userDetails}: ${decision.reason}`);
    return json(403, { message: decision.reason });
  }

  ctx.log(`rest ${principal.userDetails}: ${method} ${subpath}`);

  const token = await getInstallationToken(cfg);
  const url = new URL(`https://api.github.com/${path}`);
  url.search = new URL(req.url).search;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: req.headers.get("accept") ?? "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": USER_AGENT,
  };
  if (rawBody !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(url, { method, headers, body: rawBody });

  const out: Record<string, string> = {};
  for (const h of ["content-type", "etag"]) {
    const v = res.headers.get(h);
    if (v) out[h] = v;
  }
  // Pagination Links point at api.github.com; rewrite them to go through the proxy
  const link = res.headers.get("link");
  if (link && host) out["link"] = link.replaceAll("https://api.github.com/", `https://${host}/api/github/`);

  // Sveltia decides whether the user can write from permissions.push on the repository.
  // With an installation token every permission comes back false, so report push access.
  if (method === "GET" && path === repoRoot && res.ok) {
    const repo = (await res.json()) as Record<string, unknown>;
    repo.permissions = { admin: false, maintain: false, push: true, triage: true, pull: true };
    return { status: 200, jsonBody: repo, headers: out };
  }

  return { status: res.status, headers: out, body: new Uint8Array(await res.arrayBuffer()) };
}

/** GraphQL (POST /api/github/graphql). The policy is in graphqlPolicy.ts */
async function graphql(
  req: HttpRequest,
  ctx: InvocationContext,
  principal: Principal,
  cfg: ReturnType<typeof loadConfig>,
): Promise<HttpResponseInit> {
  if (req.method.toUpperCase() !== "POST") return json(405, { message: "POST only" });

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return json(400, { message: "invalid json" });
  }

  const variables = (payload.variables && typeof payload.variables === "object" ? payload.variables : {}) as Record<string, unknown>;
  const decision = evaluateGraphQL({
    query: payload.query,
    variables,
    operationName: payload.operationName,
    owner: cfg.owner,
    repo: cfg.repo,
  });
  if (!decision.ok) {
    ctx.warn(`denied ${principal.userDetails}: ${decision.reason}`);
    return json(403, { message: decision.reason });
  }
  ctx.log(`graphql ${principal.userDetails}: ${decision.operation} ${decision.fields.join(",")}`);

  // GraphQL commits are authored by the bot; record the editor as Co-authored-by
  const commitVar = decision.inputVars.createCommitOnBranch;
  if (commitVar) {
    addCoAuthor(variables, commitVar, coAuthorOf(principal));
  }

  const token = await getInstallationToken(cfg);
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify({ ...payload, variables }),
  });

  const out: Record<string, string> = {};
  const ct = res.headers.get("content-type");
  if (ct) out["content-type"] = ct;
  return { status: res.status, headers: out, body: new Uint8Array(await res.arrayBuffer()) };
}

/** Network failures and a bad GitHub App setup become 502 with a reason, instead of an opaque 500 */
async function safeHandler(req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> {
  try {
    return await handler(req, ctx);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    ctx.error(`github proxy failed: ${message}`);
    return json(502, { message: `quillgate could not reach GitHub: ${message}` });
  }
}

app.http("github", {
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  authLevel: "anonymous", // authorization: SWA allowedRoles plus the role check in the handler
  route: "github/{*path}",
  handler: safeHandler,
});
