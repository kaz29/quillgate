import { createPrivateKey, createSign } from "node:crypto";
import type { Config } from "./config";
import { USER_AGENT } from "./config";

const b64u = (v: string | Buffer) => Buffer.from(v).toString("base64url");

/** JWT for GitHub App authentication (RS256, at most 10 minutes) */
export function createAppJwt(appId: string, privateKeyPem: string, now = Math.floor(Date.now() / 1000)): string {
  const header = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64u(JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId }));
  const data = `${header}.${payload}`;
  const sig = createSign("RSA-SHA256").update(data).sign(createPrivateKey(privateKeyPem));
  return `${data}.${b64u(sig)}`;
}

let cache: { token: string; expiresAt: number } | null = null;

/** Gets an installation token (valid for 1 hour), reusing it until 5 minutes before it expires */
export async function getInstallationToken(cfg: Config): Promise<string> {
  if (cache && cache.expiresAt - Date.now() > 5 * 60_000) return cache.token;

  const jwt = createAppJwt(cfg.appId, cfg.privateKey);
  const res = await fetch(`https://api.github.com/app/installations/${cfg.installationId}/access_tokens`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jwt}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": USER_AGENT,
    },
  });
  if (!res.ok) throw new Error(`installation token failed: ${res.status}`);
  const json = (await res.json()) as { token: string; expires_at: string };
  cache = { token: json.token, expiresAt: Date.parse(json.expires_at) };
  return json.token;
}
