import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  adminChatBanListSchema,
  adminChatReportListSchema,
  decideChatReportInputSchema,
  idQuerySchema,
  listAdminChatReportsQuerySchema,
} from "@ourdiu/shared";
import { validationHook } from "../lib/errors";
import { errorResponse, jsonResponse } from "../lib/openapi";
import { requireAdmin } from "../middleware/require-admin";
import {
  decideChatReport,
  liftChatBan,
  listAdminChatReports,
  listChatBans,
} from "../services/chat/moderation";
import type { AppEnv } from "../types";

// The chat for admins (/api/v1/admin/chat): reports with their chats' last
// messages, and bans (docs/PLAN.md, decision 77).

const tags = ["Admin: chat"];
const middleware = requireAdmin;
const denied = {
  401: errorResponse("Not signed in"),
  403: errorResponse("Not an admin"),
};

const listReportsRoute = createRoute({
  method: "get",
  path: "/reports",
  tags,
  summary: "Chat reports, newest first",
  middleware,
  request: { query: listAdminChatReportsQuerySchema },
  responses: {
    200: jsonResponse(adminChatReportListSchema, "Reports"),
    ...denied,
  },
});

const decideReportRoute = createRoute({
  method: "post",
  path: "/reports/{id}/decision",
  tags,
  summary: "Dismiss a report, warn the reported student, or ban them",
  description:
    "A warning is shown to them the next time they open the chat. A ban takes them " +
    "out of the chat now, for `days` or for good (`null`); a later ban replaces it.",
  middleware,
  request: {
    params: z.object({ id: idQuerySchema }),
    body: {
      required: true,
      content: { "application/json": { schema: decideChatReportInputSchema } },
    },
  },
  responses: {
    204: { description: "Decided" },
    ...denied,
    404: errorResponse("Report not found"),
    422: errorResponse("Invalid decision"),
  },
});

const listBansRoute = createRoute({
  method: "get",
  path: "/bans",
  tags,
  summary: "Students kept out of the chat now",
  middleware,
  responses: {
    200: jsonResponse(adminChatBanListSchema, "Bans"),
    ...denied,
  },
});

const liftBanRoute = createRoute({
  method: "delete",
  path: "/bans/{userId}",
  tags,
  summary: "Lift a student's chat ban",
  middleware,
  request: { params: z.object({ userId: z.string().min(1).max(64) }) },
  responses: {
    204: { description: "Lifted" },
    ...denied,
    404: errorResponse("No ban for that student"),
  },
});

export const adminChatRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: validationHook,
})
  .openapi(listReportsRoute, async (c) =>
    c.json(await listAdminChatReports(c.var.db, c.req.valid("query")), 200),
  )
  .openapi(decideReportRoute, async (c) => {
    await decideChatReport(
      c.var.db,
      c.env,
      c.req.valid("param").id,
      c.var.session!.user.id,
      c.req.valid("json"),
    );
    return c.body(null, 204);
  })
  .openapi(listBansRoute, async (c) =>
    c.json(await listChatBans(c.var.db), 200),
  )
  .openapi(liftBanRoute, async (c) => {
    await liftChatBan(c.var.db, c.req.valid("param").userId);
    return c.body(null, 204);
  });
