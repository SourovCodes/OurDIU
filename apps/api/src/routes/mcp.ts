import { Hono } from "hono";
import { handleMcpPost, MCP_CORS_HEADERS } from "../lib/mcp";
import { questionBankMcp } from "../services/mcp";
import type { AppEnv } from "../types";

/** The page that shows students how to connect an assistant (apps/web). */
export const MCP_GUIDE_PATH = "/questions/ai";

/**
 * The question bank's MCP server for AI assistants, at /api/mcp (and /mcp, which the
 * Worker hands here). Public and read-only like the site's question pages, so no
 * sign-in and no session.
 */
export const mcpRoutes = new Hono<AppEnv>()
  .options(
    "/",
    () => new Response(null, { status: 204, headers: MCP_CORS_HEADERS }),
  )
  .post("/", (c) =>
    handleMcpPost(questionBankMcp, c.req.raw, {
      db: c.var.db,
      siteUrl: c.env.SITE_URL,
      filesUrl: c.env.FILES_URL,
    }),
  )
  // No event stream (the server never sends first) and no sessions to end. Someone
  // opening the address in a browser gets the guide instead.
  .get("/", (c) =>
    c.req.header("accept")?.includes("text/html")
      ? c.redirect(MCP_GUIDE_PATH, 302)
      : notAllowed(),
  )
  .delete("/", notAllowed);

function notAllowed() {
  return new Response(null, {
    status: 405,
    headers: { ...MCP_CORS_HEADERS, Allow: "POST, OPTIONS" },
  });
}
