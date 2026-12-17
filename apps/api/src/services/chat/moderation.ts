import type {
  AdminChatBanList,
  AdminChatReportList,
  ChatMe,
  CreateChatReportInput,
  DecideChatReportInput,
} from "@ourdiu/shared";
import type { ChatReportStatus } from "@ourdiu/shared/chat";
import { canContribute, departmentOfStudentId } from "@ourdiu/shared/constants";
import { and, count, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Database } from "../../db/client";
import { chatBans, chatBlocks, chatReports, user } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { chatHub } from "./user";

/** Reports are kept this long, then deleted by the cron (`pruneChatReports`). */
const REPORT_KEEP_MS = 90 * 24 * 60 * 60 * 1000;
const RECENT_MS = 30 * 24 * 60 * 60 * 1000;

const banIsActive = (now = new Date()) =>
  or(isNull(chatBans.until), gt(chatBans.until, now));

/** The student's ban now, if any. */
export async function activeChatBan(db: Database, userId: string) {
  const [row] = await db
    .select({ until: chatBans.until })
    .from(chatBans)
    .where(and(eq(chatBans.userId, userId), banIsActive()));
  return row ? { until: row.until?.toISOString() ?? null } : null;
}

type SessionUser = {
  id: string;
  email: string;
  role?: string | null;
  studentId?: string | null;
};

export const chatDepartment = (u: SessionUser) =>
  u.studentId ? departmentOfStudentId(u.studentId) : null;

export async function chatMe(db: Database, u: SessionUser): Promise<ChatMe> {
  const [ban, warning] = await Promise.all([
    activeChatBan(db, u.id),
    db
      .select({ id: chatReports.id })
      .from(chatReports)
      .where(
        and(
          eq(chatReports.reportedUserId, u.id),
          eq(chatReports.status, "warned"),
          isNull(chatReports.warningSeenAt),
        ),
      )
      .limit(1),
  ]);
  return {
    canChat: canContribute({ email: u.email, role: u.role ?? "user" }),
    department: chatDepartment(u),
    ban,
    warned: warning.length > 0,
  };
}

/** Called when the student opens the chat: they've seen any warning by then. */
export async function markChatWarningsSeen(db: Database, userId: string) {
  await db
    .update(chatReports)
    .set({ warningSeenAt: new Date() })
    .where(
      and(
        eq(chatReports.reportedUserId, userId),
        eq(chatReports.status, "warned"),
        isNull(chatReports.warningSeenAt),
      ),
    );
}

async function block(db: Database, userId: string, blockedUserId: string) {
  await db
    .insert(chatBlocks)
    .values({ userId, blockedUserId })
    .onConflictDoNothing();
}

const chatGone = () =>
  new AppError(
    404,
    "NOT_FOUND",
    "That chat ended too long ago, or you weren't in it",
  );

/**
 * Reports the other side of a chat the reporter was in, keeping its last messages,
 * and blocks them. Ends the chat if it's still going.
 */
export async function createChatReport(
  db: Database,
  env: Env,
  reporterId: string,
  input: CreateChatReportInput,
) {
  const existing = async () => {
    const [row] = await db
      .select({ id: chatReports.id })
      .from(chatReports)
      .where(
        and(
          eq(chatReports.reporterId, reporterId),
          eq(chatReports.chatId, input.chatId),
        ),
      );
    return row ?? null;
  };
  const already = await existing();
  if (already) return already;
  const chat = await chatHub(env).reportable(input.chatId, reporterId);
  if (!chat) throw chatGone();
  // One report per reporter and chat (a unique index): a second tap gets the first.
  const [row] = await db
    .insert(chatReports)
    .values({
      chatId: input.chatId,
      reporterId,
      reportedUserId: chat.reportedUserId,
      reason: input.reason,
      messages: chat.messages,
    })
    .onConflictDoNothing()
    .returning({ id: chatReports.id });
  await block(db, reporterId, chat.reportedUserId);
  return row ?? (await existing())!;
}

/** Blocks the other side of a chat: they're never matched again. Ends the chat. */
export async function blockFromChat(
  db: Database,
  env: Env,
  userId: string,
  chatId: string,
) {
  const chat = await chatHub(env).reportable(chatId, userId);
  if (!chat) throw chatGone();
  await block(db, userId, chat.reportedUserId);
}

/** Deletes reports older than 90 days (the privacy page says so). */
export async function pruneChatReports(db: Database) {
  await db
    .delete(chatReports)
    .where(lt(chatReports.createdAt, new Date(Date.now() - REPORT_KEEP_MS)));
}

// ── Admin ────────────────────────────────────────────────────────────────────

const reporter = alias(user, "reporter");
const reported = alias(user, "reported");

function userRef(t: typeof user | typeof reporter | typeof reported) {
  return {
    id: t.id,
    username: sql<string>`coalesce(${t.username}, ${t.id})`,
    name: t.name,
    email: t.email,
    image: t.image,
  };
}

export async function listAdminChatReports(
  db: Database,
  query: { page: number; pageSize: number; status?: ChatReportStatus },
): Promise<AdminChatReportList> {
  const where = query.status ? eq(chatReports.status, query.status) : undefined;
  const since = new Date(Date.now() - RECENT_MS);
  const now = new Date();
  const [rows, [total], [open]] = await Promise.all([
    db
      .select({
        id: chatReports.id,
        reporter: userRef(reporter),
        reported: userRef(reported),
        reason: chatReports.reason,
        status: chatReports.status,
        messages: chatReports.messages,
        recentReports: sql<number>`(select count(*) from ${chatReports} r where r.reported_user_id = ${chatReports.reportedUserId} and r.created_at >= ${since.getTime()})`,
        banned: sql<number>`exists (select 1 from ${chatBans} b where b.user_id = ${chatReports.reportedUserId} and (b.until is null or b.until > ${now.getTime()}))`,
        banUntil: sql<
          number | null
        >`(select b.until from ${chatBans} b where b.user_id = ${chatReports.reportedUserId})`,
        createdAt: chatReports.createdAt,
      })
      .from(chatReports)
      .innerJoin(reporter, eq(reporter.id, chatReports.reporterId))
      .innerJoin(reported, eq(reported.id, chatReports.reportedUserId))
      .where(where)
      .orderBy(desc(chatReports.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ n: count() }).from(chatReports).where(where),
    db
      .select({ n: count() })
      .from(chatReports)
      .where(eq(chatReports.status, "open")),
  ]);
  return {
    items: rows.map(({ banned, banUntil, messages, createdAt, ...r }) => ({
      ...r,
      messages: messages.map((m) => ({
        ...m,
        at: new Date(m.at).toISOString(),
      })),
      ban: banned
        ? { until: banUntil === null ? null : new Date(banUntil).toISOString() }
        : null,
      createdAt: createdAt.toISOString(),
    })),
    page: query.page,
    pageSize: query.pageSize,
    total: total!.n,
    open: open!.n,
  };
}

/** Dismisses a report, warns the reported student, or bans them (and takes them out now). */
export async function decideChatReport(
  db: Database,
  env: Env,
  id: number,
  adminId: string,
  input: DecideChatReportInput,
) {
  const [report] = await db
    .select({ reportedUserId: chatReports.reportedUserId })
    .from(chatReports)
    .where(eq(chatReports.id, id));
  if (!report) throw new AppError(404, "NOT_FOUND", "Report not found");
  const status = (
    { dismiss: "dismissed", warn: "warned", ban: "banned" } as const
  )[input.action];
  await db
    .update(chatReports)
    .set({ status, decidedBy: adminId, warningSeenAt: null })
    .where(eq(chatReports.id, id));
  if (input.action !== "ban") {
    // Changing a ban's report to dismiss or warn lifts that ban.
    await db.delete(chatBans).where(eq(chatBans.reportId, id));
    return;
  }
  const until =
    input.days === null
      ? null
      : new Date(Date.now() + input.days * 24 * 60 * 60 * 1000);
  await db
    .insert(chatBans)
    .values({
      userId: report.reportedUserId,
      until,
      reportId: id,
      bannedBy: adminId,
    })
    .onConflictDoUpdate({
      target: chatBans.userId,
      set: { until, reportId: id, bannedBy: adminId, createdAt: new Date() },
    });
  await chatHub(env).kick(report.reportedUserId);
}

/** Bans in force now, newest first. */
export async function listChatBans(db: Database): Promise<AdminChatBanList> {
  const rows = await db
    .select({
      user: userRef(user),
      until: chatBans.until,
      createdAt: chatBans.createdAt,
    })
    .from(chatBans)
    .innerJoin(user, eq(user.id, chatBans.userId))
    .where(banIsActive())
    .orderBy(desc(chatBans.createdAt))
    .limit(200);
  return {
    items: rows.map((b) => ({
      ...b,
      until: b.until?.toISOString() ?? null,
      createdAt: b.createdAt.toISOString(),
    })),
  };
}

export async function liftChatBan(db: Database, userId: string) {
  const [row] = await db
    .delete(chatBans)
    .where(eq(chatBans.userId, userId))
    .returning({ userId: chatBans.userId });
  if (!row) throw new AppError(404, "NOT_FOUND", "No ban for that student");
}
