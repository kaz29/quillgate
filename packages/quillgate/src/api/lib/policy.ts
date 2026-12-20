export interface PolicyInput {
  method: string;
  /** The path after `repos/{owner}/{repo}/` (no leading slash, no query string) */
  subpath: string;
  body: unknown;
  defaultBranch: string;
}

export type Decision = { ok: true } | { ok: false; reason: string };

const ok: Decision = { ok: true };
const deny = (reason: string): Decision => ({ ok: false, reason });

/** Branch prefix used by Sveltia's editorial workflow (`cms/<collection>/<slug>`) */
export const CMS_BRANCH = "cms/";

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/**
 * Limits REST writes to what Sveltia's editorial workflow needs.
 * - Reads are always allowed (the installation token only reaches the target repository).
 * - Branch refs can only be created, moved or deleted under `cms/*`. The default branch is never written directly.
 * - The contents API, settings, hooks, collaborators and anything unknown are denied.
 * - Publishing happens only by merging a pull request (`PUT pulls/:n/merge`).
 */
export function evaluate(i: PolicyInput): Decision {
  const method = i.method.toUpperCase();
  const s = i.subpath;
  const body = obj(i.body);

  if (method === "GET" || method === "HEAD") return ok;

  if (method === "POST" && s === "git/refs") {
    const ref = body.ref;
    return typeof ref === "string" && ref.startsWith(`refs/heads/${CMS_BRANCH}`) ? ok : deny("refs create: cms/* only");
  }
  const refMatch = s.match(/^git\/refs\/heads\/(.+)$/);
  if (refMatch && (method === "PATCH" || method === "DELETE")) {
    return refMatch[1].startsWith(CMS_BRANCH) ? ok : deny("refs update/delete: cms/* only");
  }

  if (method === "POST" && s === "pulls") {
    const head = body.head;
    const baseOk = body.base === i.defaultBranch;
    const headOk = typeof head === "string" && /^(?:[^:]+:)?cms\//.test(head);
    return baseOk && headOk ? ok : deny("pulls create: cms/* -> default branch only");
  }
  if (method === "PATCH" && /^pulls\/\d+$/.test(s)) return ok;
  if (method === "PUT" && /^pulls\/\d+\/merge$/.test(s)) return ok;

  // Workflow status labels (sveltia-cms/draft, pending_review, pending_publish)
  if (method === "POST" && s === "labels") return ok;
  if (/^issues\/\d+\/labels(\/[^/]+)?$/.test(s) && ["POST", "PUT", "DELETE"].includes(method)) return ok;
  // Sveltia swaps labels with PATCH issues/:n { labels }. Any other change (title, state, ...) is denied.
  if (method === "PATCH" && /^issues\/\d+$/.test(s)) {
    const keys = Object.keys(body);
    return keys.length > 0 && keys.every((k) => k === "labels") ? ok : deny("issues update: labels only");
  }

  return deny(`not allowed: ${method} ${s}`);
}
