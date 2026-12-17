import type { ChatServerMessage } from "@ourdiu/shared/chat";
import { CHAT_BURST, CHAT_CLOSE } from "@ourdiu/shared/chat";
import { and, eq } from "drizzle-orm";
import {
  env,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import { chatBans, chatBlocks, chatReports, user } from "../src/db/schema";
import { filterChatText, HIDDEN } from "../src/services/chat/filter";
import { chatHub } from "../src/services/chat/user";
import {
  api,
  db,
  jsonRequest,
  seedTaxonomy,
  signIn,
  signInAdmin,
} from "./helpers";

type Msg = ChatServerMessage;

const open: WebSocket[] = [];
afterEach(() => {
  // The chat is one Durable Object for the file: leave nobody waiting in it.
  for (const ws of open.splice(0)) {
    try {
      ws.close();
    } catch {
      // Already closed.
    }
  }
});

/** A WebSocket into the chat, with the messages it has received. */
async function connect(cookie?: string) {
  const res = await api("/api/v1/chat/socket", {
    headers: { upgrade: "websocket", ...(cookie && { cookie }) },
  });
  expect(res.status).toBe(101);
  const ws = res.webSocket!;
  open.push(ws);
  const received: Msg[] = [];
  const waiters: { test: (m: Msg) => boolean; resolve: (m: Msg) => void }[] =
    [];
  let closed: { code: number } | null = null;
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data as string) as Msg;
    received.push(msg);
    for (const w of [...waiters]) {
      if (w.test(msg)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(msg);
      }
    }
  });
  ws.addEventListener("close", (event) => {
    closed = { code: event.code };
  });
  ws.accept();
  return {
    received,
    get closed() {
      return closed;
    },
    send(msg: object) {
      ws.send(JSON.stringify(msg));
    },
    /** The first message (already received or to come) that matches. */
    next<T extends Msg["t"]>(
      t: T,
      test: (m: Extract<Msg, { t: T }>) => boolean = () => true,
    ): Promise<Extract<Msg, { t: T }>> {
      const match = (m: Msg) => m.t === t && test(m as Extract<Msg, { t: T }>);
      const seen = received.find(match);
      if (seen) return Promise.resolve(seen as Extract<Msg, { t: T }>);
      return new Promise((resolve, reject) => {
        waiters.push({ test: match, resolve: resolve as (m: Msg) => void });
        setTimeout(() => reject(new Error(`No ${t} message`)), 3000);
      });
    },
  };
}

type Conn = Awaited<ReturnType<typeof connect>>;

const settle = () => new Promise((r) => setTimeout(r, 50));

/** Two students matched on a fresh course, so other tests' sockets can't join in. */
async function pair() {
  const { algorithms } = await seedTaxonomy();
  const a = await signIn();
  const b = await signIn();
  const ca = await connect(a.cookie);
  const cb = await connect(b.cookie);
  ca.send({ t: "find", mode: "course", courseId: algorithms.id });
  await ca.next("waiting");
  cb.send({ t: "find", mode: "course", courseId: algorithms.id });
  const matched = await cb.next("matched");
  await ca.next("matched");
  return { a, b, ca, cb, chatId: matched.chatId, course: algorithms };
}

async function say(from: Conn, to: Conn, text: string) {
  from.send({ t: "msg", text });
  return to.next("msg", (m) => !m.mine && m.at > 0 && m.text !== undefined);
}

describe("filterChatText", () => {
  it.each([
    ["call me 01712-345678", `call me ${HIDDEN}`],
    ["amar number ০১৭১২৩৪৫৬৭৮", `amar number ${HIDDEN}`],
    ["whatsapp +880 1712 345 678 pls", `whatsapp ${HIDDEN} pls`],
    ["8801912345678", HIDDEN],
    ["mail rahim@gmail.com", `mail ${HIDDEN}`],
    ["see https://example.com/x", `see ${HIDDEN}`],
    ["facebook.com/rahim.ahmed", HIDDEN],
    ["add me @rahim_99", `add me ${HIDDEN}`],
    ["fb: rahim.ahmed", `fb ${HIDDEN}`],
    ["insta rahim_99 e aso", `insta ${HIDDEN} e aso`],
  ])("hides contact details in %j", (raw, text) => {
    expect(filterChatText(raw)).toEqual({ ok: true, text, hidden: true });
  });

  it.each([
    "Chapter 5 is long",
    "fb te aso?",
    "final on 21 Dec, 10:30 am",
    "CSE322 midterm 2024",
    "my ID is 221-15-4567",
    "new ID 0242310005101234",
    "exam on 18.12.2026",
  ])("leaves %j alone", (raw) => {
    expect(filterChatText(raw)).toEqual({ ok: true, text: raw, hidden: false });
  });

  it("doesn't send the worst messages", () => {
    expect(filterChatText("send nudes")).toEqual({ ok: false });
    expect(filterChatText("tui ekta Khanki")).toEqual({ ok: false });
  });
});

describe("GET /api/v1/chat/status and /me", () => {
  it("says whether the chat is open, to anyone", async () => {
    const res = await api("/api/v1/chat/status");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ enabled: true });
  });

  it("tells a student what they can do", async () => {
    expect((await api("/api/v1/chat/me")).status).toBe(401);
    const student = await signIn();
    await db()
      .update(user)
      .set({ studentId: "221-15-4567" })
      .where(eq(user.id, student.id));
    const me = await api("/api/v1/chat/me", {
      headers: { cookie: student.cookie },
    });
    expect(await me.json()).toEqual({
      canChat: true,
      department: "CSE",
      ban: null,
      warned: false,
    });
    const reader = await signIn(`reader-${crypto.randomUUID()}@gmail.com`);
    const other = await api("/api/v1/chat/me", {
      headers: { cookie: reader.cookie },
    });
    expect(await other.json()).toMatchObject({
      canChat: false,
      department: null,
    });
  });
});

describe("GET /api/v1/chat/socket", () => {
  it("refuses people who aren't signed in, without a DIU address, or banned", async () => {
    expect((await api("/api/v1/chat/socket")).status).toBe(401);
    const reader = await signIn(`reader-${crypto.randomUUID()}@gmail.com`);
    const res = await api("/api/v1/chat/socket", {
      headers: { cookie: reader.cookie },
    });
    expect(res.status).toBe(403);

    // Over a WebSocket, the refusal is readable: an error, then a 4xxx close.
    const refused = await connect(reader.cookie);
    expect(await refused.next("error")).toMatchObject({ code: "DIU_ONLY" });
    await settle();
    expect(refused.closed?.code).toBe(CHAT_CLOSE.DIU_ONLY);

    const banned = await signIn();
    await db().insert(chatBans).values({ userId: banned.id });
    const bannedConn = await connect(banned.cookie);
    expect(await bannedConn.next("error")).toMatchObject({ code: "BANNED" });

    // A ban that has ended doesn't keep anyone out.
    const served = await signIn();
    await db()
      .insert(chatBans)
      .values({ userId: served.id, until: new Date(Date.now() - 1000) });
    const back = await connect(served.cookie);
    await back.next("hello");
  });

  it("needs a WebSocket", async () => {
    const student = await signIn();
    const res = await api("/api/v1/chat/socket", {
      headers: { cookie: student.cookie },
    });
    expect(res.status).toBe(426);
  });

  it("matches two students on the same course and passes messages between them", async () => {
    const { ca, cb, course } = await pair();
    expect(await ca.next("matched")).toMatchObject({
      match: { mode: "course", course: { id: course.id, name: course.name } },
    });

    ca.send({ t: "msg", text: "  which chapters?  " });
    expect(await cb.next("msg")).toMatchObject({
      text: "which chapters?",
      mine: false,
      hidden: false,
    });
    expect(await ca.next("msg")).toMatchObject({ mine: true });

    const hidden = await say(cb, ca, "my number is 01712345678");
    expect(hidden).toMatchObject({
      text: `my number is ${HIDDEN}`,
      hidden: true,
    });

    cb.send({ t: "typing" });
    await ca.next("typing");
    ca.send({ t: "seen", id: hidden.id });
    expect(await cb.next("seen")).toEqual({ t: "seen", id: hidden.id });

    ca.send({ t: "msg", text: "send nudes" });
    expect(await ca.next("error")).toMatchObject({ code: "NOT_SENT" });

    ca.send({ t: "leave" });
    expect(await ca.next("ended")).toMatchObject({ reason: "you" });
    expect(await cb.next("ended")).toMatchObject({ reason: "them" });
  });

  it("doesn't match different courses, or the same person twice in a row", async () => {
    const one = await seedTaxonomy();
    const two = await seedTaxonomy();
    const a = await connect((await signIn()).cookie);
    const b = await connect((await signIn()).cookie);
    a.send({ t: "find", mode: "course", courseId: one.algorithms.id });
    b.send({ t: "find", mode: "course", courseId: two.algorithms.id });
    await a.next("waiting");
    await b.next("waiting");
    b.send({ t: "find", mode: "course", courseId: one.algorithms.id });
    await b.next("matched");
    a.send({ t: "leave" });
    await b.next("ended");
    // Next: both look again, but not for each other straight away.
    a.send({ t: "find", mode: "course", courseId: one.algorithms.id });
    b.send({ t: "find", mode: "course", courseId: one.algorithms.id });
    await settle();
    expect(a.received.filter((m) => m.t === "matched")).toHaveLength(1);
    expect(b.received.at(-1)).toMatchObject({ t: "waiting" });
  });

  it("asks for a student ID before matching by department", async () => {
    const conn = await connect((await signIn()).cookie);
    conn.send({ t: "find", mode: "department" });
    expect(await conn.next("error")).toMatchObject({ code: "NO_DEPARTMENT" });
    conn.send({ t: "find", mode: "course", courseId: 99999999 });
    expect(
      await conn.next("error", (m) => m.code === "NO_COURSE"),
    ).toBeTruthy();
  });

  it("limits how fast someone can send", async () => {
    const { ca, cb } = await pair();
    for (let i = 0; i <= CHAT_BURST; i++) ca.send({ t: "msg", text: `m${i}` });
    expect(await ca.next("error")).toMatchObject({ code: "TOO_FAST" });
    await settle();
    expect(cb.received.filter((m) => m.t === "msg")).toHaveLength(CHAT_BURST);
  });

  it("ends a chat when one side's connection drops", async () => {
    const { a, ca, cb } = await pair();
    // The same account opening the chat again closes the first tab.
    await connect(a.cookie);
    expect(await ca.next("error")).toMatchObject({ code: "ELSEWHERE" });
    expect(await cb.next("ended")).toMatchObject({ reason: "them" });
  });
});

describe("POST /api/v1/chat/reports and /blocks", () => {
  it("keeps the chat's messages for admins and blocks the other student", async () => {
    const { a, b, ca, cb, chatId } = await pair();
    await say(ca, cb, "hi");
    await say(cb, ca, "go away");

    const res = await api(
      "/api/v1/chat/reports",
      jsonRequest("POST", { chatId, reason: "harassment" }, a.cookie),
    );
    expect(res.status).toBe(201);
    expect(await ca.next("ended")).toMatchObject({ reason: "blocked" });
    expect(await cb.next("ended")).toMatchObject({ reason: "them" });

    const [report] = await db()
      .select()
      .from(chatReports)
      .where(eq(chatReports.chatId, chatId));
    expect(report).toMatchObject({
      reporterId: a.id,
      reportedUserId: b.id,
      reason: "harassment",
      status: "open",
    });
    expect(report!.messages.map((m) => [m.from, m.text])).toEqual([
      ["reporter", "hi"],
      ["reported", "go away"],
    ]);
    const blocks = await db()
      .select()
      .from(chatBlocks)
      .where(
        and(eq(chatBlocks.userId, a.id), eq(chatBlocks.blockedUserId, b.id)),
      );
    expect(blocks).toHaveLength(1);

    // Reporting it again is the same report; it still works after the chat ended.
    const again = await api(
      "/api/v1/chat/reports",
      jsonRequest("POST", { chatId, reason: "spam" }, a.cookie),
    );
    expect(await again.json()).toEqual({ id: report!.id });
    const theirs = await api(
      "/api/v1/chat/reports",
      jsonRequest("POST", { chatId, reason: "other" }, b.cookie),
    );
    expect(theirs.status).toBe(201);
  });

  it("keeps a chat's messages however busy other chats are", async () => {
    const { a, ca, cb, chatId } = await pair();
    await say(ca, cb, "first");
    // Many messages in other chats meanwhile.
    await runInDurableObject(chatHub(env), (_, state) => {
      for (let i = 0; i < 60; i++) {
        state.storage.sql.exec(
          "INSERT INTO messages (chat_id, sender, text, at) VALUES ('other', 'x', 'hi', 0)",
        );
      }
    });
    await say(cb, ca, "second");
    const res = await api(
      "/api/v1/chat/reports",
      jsonRequest("POST", { chatId, reason: "spam" }, a.cookie),
    );
    const { id } = await res.json<{ id: number }>();
    const [report] = await db()
      .select()
      .from(chatReports)
      .where(eq(chatReports.id, id));
    expect(report!.messages.map((m) => m.text)).toEqual(["first", "second"]);
  });

  it("ends and forgets a chat whose connections dropped unseen", async () => {
    const stub = chatHub(env);
    await runInDurableObject(stub, (_, state) => {
      state.storage.sql.exec(
        "INSERT INTO chats (id, a, b) VALUES ('dropped', 'x', 'y')",
      );
      state.storage.sql.exec(
        "INSERT INTO messages (chat_id, sender, text, at) VALUES ('dropped', 'x', 'hi', 0)",
      );
    });
    await runDurableObjectAlarm(stub);
    const endedAt = await runInDurableObject(
      stub,
      (_, state) =>
        state.storage.sql
          .exec<{
            ended_at: number | null;
          }>("SELECT ended_at FROM chats WHERE id = 'dropped'")
          .one().ended_at,
    );
    expect(endedAt).toBeGreaterThan(0);
    // The alarm comes back to delete it.
    expect(
      await runInDurableObject(stub, (_, state) => state.storage.getAlarm()),
    ).not.toBeNull();
  });

  it("files one report when it's sent twice at once", async () => {
    const { a, chatId } = await pair();
    const send = () =>
      api(
        "/api/v1/chat/reports",
        jsonRequest("POST", { chatId, reason: "spam" }, a.cookie),
      ).then((res) => res.json<{ id: number }>());
    const [first, second] = await Promise.all([send(), send()]);
    expect(second).toEqual(first);
    const reports = await db()
      .select()
      .from(chatReports)
      .where(eq(chatReports.chatId, chatId));
    expect(reports).toHaveLength(1);
  });

  it("refuses a chat the student wasn't in", async () => {
    const { chatId } = await pair();
    const stranger = await signIn();
    const res = await api(
      "/api/v1/chat/reports",
      jsonRequest("POST", { chatId, reason: "spam" }, stranger.cookie),
    );
    expect(res.status).toBe(404);
    const blocked = await api(
      "/api/v1/chat/blocks",
      jsonRequest("POST", { chatId: "nope" }, stranger.cookie),
    );
    expect(blocked.status).toBe(404);
  });

  it("never matches a blocked pair again", async () => {
    const { a, b, ca, cb, chatId, course } = await pair();
    const res = await api(
      "/api/v1/chat/blocks",
      jsonRequest("POST", { chatId }, b.cookie),
    );
    expect(res.status).toBe(204);
    await ca.next("ended");
    // Even after someone else came between them.
    const c = await connect((await signIn()).cookie);
    c.send({ t: "find", mode: "course", courseId: course.id });
    ca.send({ t: "find", mode: "course", courseId: course.id });
    await ca.next("matched", (m) => m.chatId !== chatId);
    c.send({ t: "leave" });
    await ca.next("ended", (m) => m.chatId !== chatId);
    ca.send({ t: "find", mode: "course", courseId: course.id });
    cb.send({ t: "find", mode: "course", courseId: course.id });
    await settle();
    expect(cb.received.at(-1)).toMatchObject({ t: "waiting" });
    expect(a.id).not.toBe(b.id);
  });
});

describe("/api/v1/admin/chat", () => {
  it("lists reports for admins only and bans from one", async () => {
    const { a, b, ca, cb, chatId } = await pair();
    await say(cb, ca, "rude words");
    const filed = await api(
      "/api/v1/chat/reports",
      jsonRequest("POST", { chatId, reason: "harassment" }, a.cookie),
    );
    const { id } = await filed.json<{ id: number }>();

    expect(
      (
        await api("/api/v1/admin/chat/reports", {
          headers: { cookie: a.cookie },
        })
      ).status,
    ).toBe(403);
    const admin = await signInAdmin();
    const list = await api("/api/v1/admin/chat/reports?status=open", {
      headers: { cookie: admin.cookie },
    });
    const body = await list.json<{
      items: { id: number; messages: unknown[]; recentReports: number }[];
      open: number;
    }>();
    const item = body.items.find((r) => r.id === id)!;
    expect(item).toMatchObject({
      reported: { id: b.id },
      reporter: { id: a.id },
      recentReports: 1,
      ban: null,
      messages: [{ from: "reported", text: "rude words" }],
    });
    expect(body.open).toBeGreaterThanOrEqual(1);

    // b is in another chat when the ban comes: they're taken out now.
    const { course } = await pair();
    cb.send({ t: "find", mode: "course", courseId: course.id });
    await cb.next("waiting");
    const decided = await api(
      `/api/v1/admin/chat/reports/${id}/decision`,
      jsonRequest("POST", { action: "ban", days: 7 }, admin.cookie),
    );
    expect(decided.status).toBe(204);
    expect(await cb.next("error")).toMatchObject({ code: "BANNED" });
    await settle();
    expect(cb.closed?.code).toBe(CHAT_CLOSE.BANNED);

    const me = await api("/api/v1/chat/me", { headers: { cookie: b.cookie } });
    const { ban } = await me.json<{ ban: { until: string } | null }>();
    expect(new Date(ban!.until).getTime()).toBeGreaterThan(Date.now());

    const bans = await api("/api/v1/admin/chat/bans", {
      headers: { cookie: admin.cookie },
    });
    expect(
      (await bans.json<{ items: { user: { id: string } }[] }>()).items.some(
        (x) => x.user.id === b.id,
      ),
    ).toBe(true);
    // Changing the report's decision lifts its ban.
    const dismissed = await api(
      `/api/v1/admin/chat/reports/${id}/decision`,
      jsonRequest("POST", { action: "dismiss" }, admin.cookie),
    );
    expect(dismissed.status).toBe(204);
    expect(
      await db().select().from(chatBans).where(eq(chatBans.userId, b.id)),
    ).toHaveLength(0);
    await api(
      `/api/v1/admin/chat/reports/${id}/decision`,
      jsonRequest("POST", { action: "ban", days: 7 }, admin.cookie),
    );
    const lifted = await api(`/api/v1/admin/chat/bans/${b.id}`, {
      method: "DELETE",
      headers: { cookie: admin.cookie },
    });
    expect(lifted.status).toBe(204);
    const back = await connect(b.cookie);
    await back.next("hello");
  });

  it("warns a student, who sees it the next time they open the chat", async () => {
    const { a, b, chatId } = await pair();
    const filed = await api(
      "/api/v1/chat/reports",
      jsonRequest("POST", { chatId, reason: "spam" }, a.cookie),
    );
    const { id } = await filed.json<{ id: number }>();
    const admin = await signInAdmin();
    await api(
      `/api/v1/admin/chat/reports/${id}/decision`,
      jsonRequest("POST", { action: "warn" }, admin.cookie),
    );
    const me = () =>
      api("/api/v1/chat/me", { headers: { cookie: b.cookie } }).then((r) =>
        r.json<{ warned: boolean }>(),
      );
    expect((await me()).warned).toBe(true);
    await (await connect(b.cookie)).next("hello");
    expect((await me()).warned).toBe(false);
  });
});
