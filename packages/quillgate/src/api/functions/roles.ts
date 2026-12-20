import { app, type HttpRequest, type HttpResponseInit, type InvocationContext } from "@azure/functions";
import { loadRuntimeRole } from "../lib/config";
import { parseEditors, rolesFor, type RolesRequest } from "../lib/roles";

/**
 * `rolesSource` for custom OpenID Connect sign-in (see docs/auth.md). Static Web Apps calls this after each
 * sign-in; once it is configured as rolesSource, it is no longer reachable from outside.
 */
async function handler(req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> {
  let body: RolesRequest = {};
  try {
    body = (await req.json()) as RolesRequest;
  } catch {
    /* no body: no role */
  }
  const editors = parseEditors(process.env.QUILLGATE_EDITORS);
  if (!editors.size) ctx.warn("QUILLGATE_EDITORS is empty: nobody gets the editor role");
  const roles = rolesFor(body, editors, loadRuntimeRole());
  ctx.log(`roles for ${String(body.userDetails)}: ${roles.join(",") || "(none)"}`);
  return { status: 200, jsonBody: { roles } };
}

app.http("roles", { methods: ["POST"], authLevel: "anonymous", route: "roles", handler });
