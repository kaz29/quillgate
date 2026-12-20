import { app, type HttpRequest, type HttpResponseInit } from "@azure/functions";
import { loadConfig } from "../lib/config";
import { hasRole, parsePrincipal } from "../lib/principal";

/**
 * Sveltia's GitHub backend opens an OAuth popup ({base_url}/{auth_endpoint}) and waits for a token via postMessage.
 * If the user has a Static Web Apps session with the editor role, this returns a placeholder instead of a real
 * token: the GitHub token never reaches the browser. The proxy ignores the placeholder and uses an installation token.
 */
const PLACEHOLDER = "swa-session";

async function handler(req: HttpRequest): Promise<HttpResponseInit> {
  const cfg = loadConfig();
  const principal = parsePrincipal(req.headers.get("x-ms-client-principal"));
  if (!hasRole(principal, cfg.editorRole)) return { status: 403, body: "forbidden" };

  const html = `<!doctype html><html><body><script>
(function () {
  function receive(e) {
    window.opener.postMessage(
      "authorization:github:success:" + JSON.stringify({ token: ${JSON.stringify(PLACEHOLDER)}, provider: "github" }),
      e.origin
    );
    window.removeEventListener("message", receive, false);
  }
  window.addEventListener("message", receive, false);
  window.opener.postMessage("authorizing:github", "*");
})();
</script></body></html>`;

  return { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }, body: html };
}

app.http("auth", { methods: ["GET"], authLevel: "anonymous", route: "auth", handler });
