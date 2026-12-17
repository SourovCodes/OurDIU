import type { ChatCloseCode, ChatErrorCode } from "@ourdiu/shared/chat";

// Apart from chat-hub.ts, which imports `cloudflare:workers`, so the routes (and
// the OpenAPI export, which runs in Node) don't load it.

/** The header the API sets with the signed-in student (never from the client). */
export const CHAT_USER_HEADER = "x-chat-user";

/** Set by the chat on a socket it took in (a refused one is a 101 too). */
export const CHAT_ACCEPTED_HEADER = "x-chat-accepted";

export type ChatUser = {
  id: string;
  /** From the student ID, for "My department". */
  department: string | null;
};

/** The one chat Durable Object, wherever it's asked from. */
export function chatHub(env: Env) {
  return env.CHAT_DO.get(env.CHAT_DO.idFromName("chat"));
}

/** Whether the chat is open (`CHAT` in wrangler.jsonc). */
export const chatEnabled = (env: Env) => env.CHAT !== "off";

/**
 * Refuses a WebSocket in a way a browser can read: accept it, say why, close it
 * with a code from CHAT_CLOSE (a refused upgrade only shows the browser 1006).
 */
export function refuseSocket(
  code: ChatErrorCode,
  close: ChatCloseCode,
  message: string,
) {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  server.send(JSON.stringify({ t: "error", code, message }));
  server.close(close, code);
  return new Response(null, { status: 101, webSocket: client });
}
