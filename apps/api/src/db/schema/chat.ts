// Chat: one-to-one with a random DIU student (docs/PLAN.md, decision 77). Chats
// aren't stored here: only reports (with the chat's last messages), blocks and bans.
import { CHAT_REPORT_REASONS, CHAT_REPORT_STATUSES } from "@ourdiu/shared/chat";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { timestamps } from "./columns";

/** A message kept with a report, as the chat stored it. */
export type ChatReportMessageRow = {
  from: "reporter" | "reported";
  text: string;
  /** Epoch milliseconds. */
  at: number;
};

/**
 * A report about the other student in a chat, with that chat's last messages
 * (`CHAT_KEPT_MESSAGES`), for admins. Kept 90 days (`pruneChatReports`).
 */
export const chatReports = sqliteTable(
  "chat_reports",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    /** The chat's id in the Durable Object; one report per reporter and chat. */
    chatId: text().notNull(),
    reporterId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reportedUserId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reason: text({ enum: CHAT_REPORT_REASONS }).notNull(),
    messages: text({ mode: "json" }).$type<ChatReportMessageRow[]>().notNull(),
    status: text({ enum: CHAT_REPORT_STATUSES }).notNull().default("open"),
    decidedBy: text().references(() => user.id, { onDelete: "set null" }),
    /** When a warned student was shown the warning (on their next visit). */
    warningSeenAt: integer({ mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [
    index("chat_reports_status_idx").on(t.status, t.createdAt),
    index("chat_reports_reported_user_id_idx").on(
      t.reportedUserId,
      t.createdAt,
    ),
    uniqueIndex("chat_reports_reporter_chat_idx").on(t.reporterId, t.chatId),
  ],
);

/** Someone a student never wants to be matched with again (either way round). */
export const chatBlocks = sqliteTable(
  "chat_blocks",
  {
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    blockedUserId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.blockedUserId] }),
    index("chat_blocks_blocked_user_id_idx").on(t.blockedUserId),
  ],
);

/** Students an admin keeps out of the chat, until a time or for good (`until` null). */
export const chatBans = sqliteTable("chat_bans", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  until: integer({ mode: "timestamp_ms" }),
  reportId: integer().references(() => chatReports.id, {
    onDelete: "set null",
  }),
  bannedBy: text().references(() => user.id, { onDelete: "set null" }),
  ...timestamps,
});
