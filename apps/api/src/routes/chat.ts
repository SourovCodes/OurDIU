import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import {
  chatMeSchema,
  chatStatusSchema,
  createChatBlockInputSchema,
  createChatReportInputSchema,
  createdChatReportSchema,
} from "@ourdiu/shared";
import { canContribute } from "@ourdiu/shared/constants";
import {
  CHAT_CLOSE,
  type ChatCloseCode,
  type ChatErrorCode,
} from "@ourdiu/shared/chat";
import type { Context } from "hono";
import { AppError, validationHook } from "../lib/errors";
import { errorResponse, jsonResponse } from "../lib/openapi";
import { rateLimit } from "../middleware/rate-limit";
import { requireAuth } from "../middleware/require-auth";
import { requireContributor } from "../middleware/require-contributor";
import {
  activeChatBan,
  blockFromChat,
  chatDepartment,
  chatMe,
  createChatReport,
  markChatWarningsSeen,
} from "../services/chat/moderation";
import {
  CHAT_ACCEPTED_HEADER,
  CHAT_USER_HEADER,
  chatEnabled,
  chatHub,
  refuseSocket,
  type ChatUser,
} from "../services/chat/user";
import type { AppEnv } from "../types";

// Chat: one-to-one with a random DIU student (docs/PLAN.md, decision 77). Chats
// go through one Durable Object (services/chat/chat-hub.ts) and aren't stored;
// only reports, blocks and bans are.

const tags = ["Chat"];

/** The count changes by the second; this keeps busy start pages off the chat. */
const STATUS_MAX_AGE = 15;

const statusRoute = createRoute({
  method: "get",
  path: "/status",
  tags,
  summary: "Whether the chat is open, and how many are in it",
  description: `Public. Cached for ${STATUS_MAX_AGE} seconds.`,
  responses: { 200: jsonResponse(chatStatusSchema, "The chat") },
});

const meRoute = createRoute({
  method: "get",
  path: "/me",
  tags,
  summary: "What the signed-in student can do in the chat",
  middleware: [requireAuth] as const,
  responses: {
    200: jsonResponse(chatMeSchema, "The student in the chat"),
    401: errorResponse("Not signed in"),
  },
});

const socketRoute = createRoute({
  method: "get",
  path: "/socket",
  tags,
  summary: "Open the chat (WebSocket)",
  description:
    "Upgrades to a WebSocket into the chat: find someone, then talk one-to-one. Messages " +
    "are JSON, `ChatClientMessage` and `ChatServerMessage` in `packages/shared/src/chat.ts`; " +
    'send the text "ping" to keep the connection open. For DIU email accounts (and ' +
    "admins). A refused WebSocket is accepted, sent an `error` and closed with a " +
    "4xxx code (`CHAT_CLOSE`); without an upgrade, refusals are JSON errors.",
  responses: {
    101: { description: "Switched to a WebSocket" },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not a DIU email account, or banned from the chat"),
    426: errorResponse("Not a WebSocket request"),
    503: errorResponse("The chat is closed"),
  },
});

const reportRoute = createRoute({
  method: "post",
  path: "/reports",
  tags,
  summary: "Report the other student in a chat",
  description:
    "Keeps the chat's last messages for admins and blocks the other student. Works " +
    "while the chat is going (it ends) and for 10 minutes after it ends.",
  middleware: [
    requireAuth,
    requireContributor,
    rateLimit(
      "REPORT_LIMITER",
      "You've sent a lot of reports. Please wait a minute and try again.",
    ),
  ] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createChatReportInputSchema } },
    },
  },
  responses: {
    201: jsonResponse(createdChatReportSchema, "Report filed"),
    401: errorResponse("Not signed in"),
    403: errorResponse("Not a DIU email account"),
    404: errorResponse("No such chat of yours, or it ended too long ago"),
    422: errorResponse("Invalid report"),
    429: errorResponse("Too many reports"),
  },
});

const blockRoute = createRoute({
  method: "post",
  path: "/blocks",
  tags,
  summary: "Block the other student in a chat",
  description: "They're never matched with you again. Ends the chat.",
  middleware: [
    requireAuth,
    requireContributor,
    rateLimit(
      "REPORT_LIMITER",
      "You've blocked a lot of people. Please wait a minute and try again.",
    ),
  ] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createChatBlockInputSchema } },
    },
  },
  responses: {
    204: { description: "Blocked" },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not a DIU email account"),
    404: errorResponse("No such chat of yours, or it ended too long ago"),
    429: errorResponse("Too many blocks"),
  },
});

/** Refuses a connection: over the socket for a WebSocket, else as a JSON error. */
function refuse(
  c: Context<AppEnv>,
  status: 401 | 403 | 503,
  code: ChatErrorCode,
  close: ChatCloseCode,
  message: string,
): Response {
  if (c.req.header("upgrade")?.toLowerCase() === "websocket") {
    return refuseSocket(code, close, message);
  }
  throw new AppError(status, code, message);
}

export const chatRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: validationHook,
})
  .openapi(statusRoute, async (c) => {
    if (!chatEnabled(c.env)) return c.json({ enabled: false, online: 0 }, 200);
    // Workers' default cache (the web project's DOM types don't know it).
    const cache = (caches as unknown as { default: Cache }).default;
    const key = new Request(new URL(c.req.url).toString());
    const hit = await cache.match(key);
    // A cached response's headers are immutable; the API's middleware adds some.
    if (hit) return new Response(hit.body, hit) as never;
    const online = await chatHub(c.env).online();
    const res = c.json({ enabled: true, online }, 200, {
      "cache-control": `public, max-age=${STATUS_MAX_AGE}`,
    });
    // Awaited: pages call the API in-process, without an execution context.
    await cache.put(key, res.clone());
    return res;
  })
  .openapi(meRoute, async (c) =>
    c.json(await chatMe(c.var.db, c.var.session!.user), 200),
  )
  .openapi(socketRoute, async (c) => {
    if (!chatEnabled(c.env)) {
      return refuse(
        c,
        503,
        "CLOSED",
        CHAT_CLOSE.CLOSED,
        "The chat is closed for now",
      ) as never;
    }
    const session = await c.var.auth.api.getSession({
      headers: c.req.raw.headers,
    });
    if (!session) {
      return refuse(
        c,
        401,
        "SIGNED_OUT",
        CHAT_CLOSE.SIGNED_OUT,
        "Log in to chat",
      ) as never;
    }
    const { user } = session;
    if (!canContribute(user)) {
      return refuse(
        c,
        403,
        "DIU_ONLY",
        CHAT_CLOSE.DIU_ONLY,
        "The chat is for DIU email accounts",
      ) as never;
    }
    if (await activeChatBan(c.var.db, user.id)) {
      return refuse(
        c,
        403,
        "BANNED",
        CHAT_CLOSE.BANNED,
        "An admin has kept you out of the chat",
      ) as never;
    }
    if (c.req.header("upgrade")?.toLowerCase() !== "websocket") {
      throw new AppError(426, "UPGRADE_REQUIRED", "Connect with a WebSocket");
    }
    const headers = new Headers({ upgrade: "websocket" });
    headers.set(
      CHAT_USER_HEADER,
      JSON.stringify({
        id: user.id,
        department: chatDepartment(user),
      } satisfies ChatUser),
    );
    const res = await chatHub(c.env).fetch(new Request(c.req.url, { headers }));
    // In the chat now, the start page has shown them any warning.
    if (res.headers.get(CHAT_ACCEPTED_HEADER)) {
      await markChatWarningsSeen(c.var.db, user.id);
    }
    // The chat's response has immutable headers; the API's middleware adds some.
    const out = new Headers(res.headers);
    out.delete(CHAT_ACCEPTED_HEADER);
    return new Response(res.body, {
      status: res.status,
      headers: out,
      webSocket: res.webSocket,
    }) as never;
  })
  .openapi(reportRoute, async (c) =>
    c.json(
      await createChatReport(
        c.var.db,
        c.env,
        c.var.session!.user.id,
        c.req.valid("json"),
      ),
      201,
    ),
  )
  .openapi(blockRoute, async (c) => {
    await blockFromChat(
      c.var.db,
      c.env,
      c.var.session!.user.id,
      c.req.valid("json").chatId,
    );
    return c.body(null, 204);
  });
