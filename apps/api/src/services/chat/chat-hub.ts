import { DurableObject } from "cloudflare:workers";
import { chatClientMessageSchema } from "@ourdiu/shared";
import {
  CHAT_BURST,
  CHAT_BURST_WINDOW_MS,
  CHAT_CLOSE,
  CHAT_KEPT_MESSAGES,
  CHAT_MESSAGE_MAX_LENGTH,
  CHAT_REPORT_WINDOW_MS,
  CHAT_SOCKET_LIMIT,
  type ChatClientMessage,
  type ChatEndReason,
  type ChatErrorCode,
  type ChatMatch,
  type ChatMode,
  type ChatServerMessage,
} from "@ourdiu/shared/chat";
import { createDb } from "../../db/client";
import type { ChatReportMessageRow } from "../../db/schema";
import { filterChatText } from "./filter";
import { blockedIds, courseName } from "./lookups";
import {
  CHAT_ACCEPTED_HEADER,
  CHAT_USER_HEADER,
  refuseSocket,
  type ChatUser,
} from "./user";

type Attachment = {
  user: ChatUser;
  socketId: string;
  wait: { mode: ChatMode; key: string; since: number; match: ChatMatch } | null;
  chat: { id: string; partner: string } | null;
  /** The last person they chatted with: not matched again straight away. */
  lastPartner: string | null;
  burst: { start: number; count: number };
};

/** What a report needs from a chat the reporter was in. */
export type ReportableChat = {
  reportedUserId: string;
  messages: ChatReportMessageRow[];
};

const OPEN = 1;

/**
 * The chat (docs/PLAN.md, decision 77): every connected student, the queue of
 * those looking for someone, and the chats between pairs. One Durable Object for
 * the whole site; its sockets are hibernatable, so a quiet chat costs nearly
 * nothing. Who's waiting and who's talking to whom live in the sockets'
 * attachments, which survive hibernation. Storage holds only each chat's last
 * messages, for a report, until CHAT_REPORT_WINDOW_MS after it ends.
 */
export class ChatHub extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alives answered without waking the chat.
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(
        `CREATE TABLE IF NOT EXISTS chats (
          id TEXT PRIMARY KEY, a TEXT NOT NULL, b TEXT NOT NULL, ended_at INTEGER
        )`,
      );
      this.ctx.storage.sql.exec(
        `CREATE TABLE IF NOT EXISTS messages (
          seq INTEGER PRIMARY KEY AUTOINCREMENT, chat_id TEXT NOT NULL,
          sender TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL
        )`,
      );
      this.ctx.storage.sql.exec(
        "CREATE INDEX IF NOT EXISTS messages_chat ON messages (chat_id, seq)",
      );
    });
  }

  override async fetch(request: Request) {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket", { status: 426 });
    }
    const user = JSON.parse(
      request.headers.get(CHAT_USER_HEADER) ?? "null",
    ) as ChatUser | null;
    if (!user) return new Response("No user", { status: 400 });
    if (this.sockets().length >= CHAT_SOCKET_LIMIT) {
      return refuseSocket(
        "BUSY",
        CHAT_CLOSE.BUSY,
        "The chat is full right now. Try again soon.",
      );
    }
    // One chat per student: another tab of theirs is closed.
    let lastPartner: string | null = null;
    for (const old of this.ctx.getWebSockets(user.id)) {
      lastPartner = this.attachment(old).lastPartner;
      this.close(
        old,
        "ELSEWHERE",
        CHAT_CLOSE.ELSEWHERE,
        "You opened the chat somewhere else",
      );
    }
    const { 0: client, 1: server } = new WebSocketPair();
    const socketId = crypto.randomUUID();
    this.ctx.acceptWebSocket(server, [user.id, socketId]);
    server.serializeAttachment({
      user,
      socketId,
      wait: null,
      chat: null,
      lastPartner,
      burst: { start: 0, count: 0 },
    } satisfies Attachment);
    this.send(server, { t: "hello", online: this.online() });
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { [CHAT_ACCEPTED_HEADER]: "1" },
    });
  }

  /** How many students are in the chat now (`GET /chat/status`). */
  online(): number {
    return new Set(this.sockets().map((ws) => this.attachment(ws).user.id))
      .size;
  }

  /**
   * The chat's other side and last messages, if `userId` was in it and it's live
   * or ended under CHAT_REPORT_WINDOW_MS ago. A live chat ends: whoever reports or
   * blocks is done with it.
   */
  reportable(chatId: string, userId: string): ReportableChat | null {
    const chat = this.ctx.storage.sql
      .exec<{
        a: string;
        b: string;
        ended_at: number | null;
      }>("SELECT a, b, ended_at FROM chats WHERE id = ?", chatId)
      .toArray()[0];
    if (!chat || (chat.a !== userId && chat.b !== userId)) return null;
    if (chat.ended_at && Date.now() - chat.ended_at > CHAT_REPORT_WINDOW_MS) {
      return null;
    }
    const reportedUserId = chat.a === userId ? chat.b : chat.a;
    const messages = this.ctx.storage.sql
      .exec<{
        sender: string;
        text: string;
        at: number;
      }>(
        "SELECT sender, text, at FROM messages WHERE chat_id = ? ORDER BY seq",
        chatId,
      )
      .toArray()
      .map((m) => ({
        from:
          m.sender === userId ? ("reporter" as const) : ("reported" as const),
        text: m.text,
        at: m.at,
      }));
    if (!chat.ended_at) {
      const mine = this.ctx
        .getWebSockets(userId)
        .find((ws) => this.attachment(ws).chat?.id === chatId);
      if (mine) this.endChat(mine, "blocked", "them");
    }
    return { reportedUserId, messages };
  }

  /** Takes a banned student out of the chat now. */
  kick(userId: string) {
    for (const ws of this.ctx.getWebSockets(userId)) {
      if (this.attachment(ws).chat) this.endChat(ws, "banned", "them");
      this.close(
        ws,
        "BANNED",
        CHAT_CLOSE.BANNED,
        "An admin has kept you out of the chat",
      );
    }
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string") return;
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return this.error(ws, "INVALID", "Not a message");
    }
    const parsed = chatClientMessageSchema.safeParse(json);
    if (!parsed.success) return this.error(ws, "INVALID", "Not a message");
    const msg = parsed.data as ChatClientMessage;
    switch (msg.t) {
      case "find":
        return await this.find(ws, msg);
      case "cancel":
        return this.cancel(ws);
      case "msg":
        return this.message(ws, msg.text);
      case "typing":
        return this.relay(ws, { t: "typing" });
      case "seen":
        return this.relay(ws, { t: "seen", id: msg.id });
      case "leave":
        if (this.attachment(ws).chat) this.endChat(ws, "you", "them");
        return this.send(ws, { t: "idle" });
    }
  }

  override async webSocketClose(ws: WebSocket) {
    this.drop(ws);
  }

  override async webSocketError(ws: WebSocket) {
    this.drop(ws);
  }

  /**
   * Forgets chats that ended more than CHAT_REPORT_WINDOW_MS ago. A chat whose
   * sockets went without a close event (a restart drops them all) is ended here,
   * so its messages go too.
   */
  override async alarm() {
    const now = Date.now();
    const before = now - CHAT_REPORT_WINDOW_MS;
    const sql = this.ctx.storage.sql;
    const live = new Set(
      this.sockets().flatMap((ws) => this.attachment(ws).chat?.id ?? []),
    );
    for (const { id } of sql
      .exec<{ id: string }>("SELECT id FROM chats WHERE ended_at IS NULL")
      .toArray()) {
      if (!live.has(id)) {
        sql.exec("UPDATE chats SET ended_at = ? WHERE id = ?", now, id);
      }
    }
    sql.exec(
      "DELETE FROM messages WHERE chat_id IN (SELECT id FROM chats WHERE ended_at <= ?)",
      before,
    );
    sql.exec("DELETE FROM chats WHERE ended_at <= ?", before);
    await this.scheduleCleanup();
  }

  /**
   * Wakes the alarm when the oldest ended chat is due to go, and at least every
   * CHAT_REPORT_WINDOW_MS while any chat is going (to catch dropped ones).
   */
  private async scheduleCleanup() {
    const { next, live } = this.ctx.storage.sql
      .exec<{ next: number | null; live: number }>(
        `SELECT min(ended_at) AS next, count(*) - count(ended_at) AS live FROM chats`,
      )
      .one();
    const times = [
      ...(next === null ? [] : [next + CHAT_REPORT_WINDOW_MS]),
      ...(live > 0 ? [Date.now() + CHAT_REPORT_WINDOW_MS] : []),
    ];
    if (times.length > 0) await this.ctx.storage.setAlarm(Math.min(...times));
  }

  // ── Matching ──────────────────────────────────────────────────────────────────

  private async find(
    ws: WebSocket,
    msg: Extract<ChatClientMessage, { t: "find" }>,
  ) {
    const { user } = this.attachment(ws);
    let match: ChatMatch;
    let key: string;
    if (msg.mode === "department") {
      if (!user.department) {
        return this.error(
          ws,
          "NO_DEPARTMENT",
          "Add your student ID on your account to meet your department",
        );
      }
      match = { mode: "department", department: user.department };
      key = `department:${user.department}`;
    } else if (msg.mode === "course") {
      const name = await courseName(createDb(this.env.DB), msg.courseId);
      if (!name) return this.error(ws, "NO_COURSE", "Course not found");
      match = { mode: "course", course: { id: msg.courseId, name } };
      key = `course:${msg.courseId}`;
    } else {
      match = { mode: "anyone" };
      key = "anyone";
    }
    const blocked = await blockedIds(createDb(this.env.DB), user.id);
    if (ws.readyState !== OPEN) return;
    if (this.attachment(ws).chat) this.endChat(ws, "you", "them");

    const me = this.attachment(ws);
    const partner = this.sockets()
      .filter((other) => {
        if (other === ws) return false;
        const them = this.attachment(other);
        return (
          them.wait?.key === key &&
          them.user.id !== user.id &&
          !blocked.has(them.user.id) &&
          them.user.id !== me.lastPartner &&
          them.lastPartner !== user.id
        );
      })
      .sort(
        (x, y) =>
          this.attachment(x).wait!.since - this.attachment(y).wait!.since,
      )[0];

    if (!partner) {
      me.wait = { mode: msg.mode, key, since: Date.now(), match };
      ws.serializeAttachment(me);
      return this.send(ws, { t: "waiting", mode: msg.mode });
    }
    const them = this.attachment(partner);
    const chatId = crypto.randomUUID();
    this.ctx.storage.sql.exec(
      "INSERT INTO chats (id, a, b) VALUES (?, ?, ?)",
      chatId,
      them.user.id,
      user.id,
    );
    me.wait = null;
    me.chat = { id: chatId, partner: them.socketId };
    me.lastPartner = them.user.id;
    them.wait = null;
    them.chat = { id: chatId, partner: me.socketId };
    them.lastPartner = user.id;
    ws.serializeAttachment(me);
    partner.serializeAttachment(them);
    this.send(ws, { t: "matched", chatId, match });
    this.send(partner, { t: "matched", chatId, match });
    this.ensureAlarm();
  }

  private cancel(ws: WebSocket) {
    const att = this.attachment(ws);
    if (att.wait) {
      att.wait = null;
      ws.serializeAttachment(att);
    }
    this.send(ws, { t: "idle" });
  }

  // ── A chat ────────────────────────────────────────────────────────────────────

  private message(ws: WebSocket, raw: string) {
    const att = this.attachment(ws);
    const partner = this.partner(ws);
    if (!att.chat || !partner) {
      return this.error(ws, "NOT_IN_CHAT", "You're not in a chat");
    }
    const text = raw.trim();
    if (!text || text.length > CHAT_MESSAGE_MAX_LENGTH) {
      return this.error(
        ws,
        "INVALID",
        `Messages are 1–${CHAT_MESSAGE_MAX_LENGTH} characters`,
      );
    }
    const now = Date.now();
    if (now - att.burst.start > CHAT_BURST_WINDOW_MS) {
      att.burst = { start: now, count: 0 };
    }
    if (att.burst.count >= CHAT_BURST) {
      return this.error(ws, "TOO_FAST", "You're sending messages too fast");
    }
    att.burst.count += 1;
    ws.serializeAttachment(att);

    const filtered = filterChatText(text);
    if (!filtered.ok) {
      return this.error(
        ws,
        "NOT_SENT",
        "That message wasn't sent: it breaks the chat rules",
      );
    }
    const sql = this.ctx.storage.sql;
    const { seq } = sql
      .exec<{
        seq: number;
      }>(
        "INSERT INTO messages (chat_id, sender, text, at) VALUES (?, ?, ?, ?) RETURNING seq",
        att.chat.id,
        att.user.id,
        filtered.text,
        now,
      )
      .one();
    // `seq` counts every chat's messages, so keep this chat's last ones by number.
    sql.exec(
      `DELETE FROM messages WHERE chat_id = ?1 AND seq NOT IN (
        SELECT seq FROM messages WHERE chat_id = ?1 ORDER BY seq DESC LIMIT ?2
      )`,
      att.chat.id,
      CHAT_KEPT_MESSAGES,
    );
    const out = {
      t: "msg" as const,
      id: String(seq),
      text: filtered.text,
      at: now,
      hidden: filtered.hidden,
    };
    this.send(ws, { ...out, mine: true });
    this.send(partner, { ...out, mine: false });
  }

  private relay(ws: WebSocket, msg: ChatServerMessage) {
    const partner = this.partner(ws);
    if (partner) this.send(partner, msg);
  }

  /** Ends `ws`'s chat: it's told `mine`, the other side `theirs`. */
  private endChat(ws: WebSocket, mine: ChatEndReason, theirs: ChatEndReason) {
    const att = this.attachment(ws);
    if (!att.chat) return;
    const chatId = att.chat.id;
    const partner = this.partner(ws);
    att.chat = null;
    ws.serializeAttachment(att);
    this.send(ws, { t: "ended", chatId, reason: mine });
    if (partner) {
      const them = this.attachment(partner);
      them.chat = null;
      partner.serializeAttachment(them);
      this.send(partner, { t: "ended", chatId, reason: theirs });
    }
    this.ctx.storage.sql.exec(
      "UPDATE chats SET ended_at = ? WHERE id = ? AND ended_at IS NULL",
      Date.now(),
      chatId,
    );
    this.ensureAlarm();
  }

  /** Makes sure the cleanup alarm is set (`alarm` keeps it going after that). */
  private ensureAlarm() {
    void this.ctx.storage.getAlarm().then((alarm) => {
      if (alarm === null) {
        return this.ctx.storage.setAlarm(Date.now() + CHAT_REPORT_WINDOW_MS);
      }
    });
  }

  private drop(ws: WebSocket) {
    if (this.attachment(ws).chat) this.endChat(ws, "them", "them");
    try {
      ws.close();
    } catch {
      // Already closed.
    }
  }

  // ── Sockets ─────────────────────────────────────────────────────────────────

  private partner(ws: WebSocket): WebSocket | null {
    const chat = this.attachment(ws).chat;
    if (!chat) return null;
    return (
      this.ctx
        .getWebSockets(chat.partner)
        .find((other) => other.readyState === OPEN) ?? null
    );
  }

  private sockets() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === OPEN);
  }

  private attachment(ws: WebSocket) {
    return ws.deserializeAttachment() as Attachment;
  }

  private close(
    ws: WebSocket,
    code: ChatErrorCode,
    close: number,
    message: string,
  ) {
    if (this.attachment(ws).chat) this.endChat(ws, "them", "them");
    this.error(ws, code, message);
    try {
      ws.close(close, code);
    } catch {
      // Already closing.
    }
  }

  private send(ws: WebSocket, msg: ChatServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Closed meanwhile.
    }
  }

  private error(ws: WebSocket, code: ChatErrorCode, message: string) {
    this.send(ws, { t: "error", code, message });
  }
}
