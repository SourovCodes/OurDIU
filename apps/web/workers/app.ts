import api, { type QueueJob } from "@ourdiu/api";
import { createRequestHandler } from "react-router";
import { canonicalHostRedirect } from "../app/lib/redirect";

// The chat: one Durable Object for every chat (wrangler.jsonc).
export { ChatHub } from "@ourdiu/api";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env, ctx) {
    const redirect = canonicalHostRedirect(request, env.SITE_URL);
    if (redirect) return redirect;
    // The API (and Better Auth) lives under /api/* on the same origin, so session
    // cookies stay first-party and no CORS is needed. Native apps call it here too.
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return api.fetch(request, env, ctx);
    }
    // The MCP server's short address, the one the guide gives (/questions/ai).
    if (url.pathname === "/mcp" || url.pathname === "/mcp/") {
      url.pathname = "/api/mcp";
      return api.fetch(new Request(url, request), env, ctx);
    }
    return requestHandler(request);
  },
  // Upload analysis and PDF watermarks (queue consumers in wrangler.jsonc).
  queue: api.queue,
  // "Most viewed today", every 10 minutes (triggers in wrangler.jsonc).
  scheduled: api.scheduled,
} satisfies ExportedHandler<Env, QueueJob>;
