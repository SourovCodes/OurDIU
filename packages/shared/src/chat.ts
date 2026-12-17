// Chat: one-to-one with a random DIU student (docs/PLAN.md, decision 77). The
// limits and the WebSocket protocol between the browser and the chat's Durable
// Object. No Zod here, so the browser can import it (`@ourdiu/shared/chat`); the
// server checks clients' messages with `chatClientMessageSchema` (schemas/chat.ts).

export const CHAT_MESSAGE_MAX_LENGTH = 1000;
/** Messages one person may send per CHAT_BURST_WINDOW_MS. */
export const CHAT_BURST = 6;
export const CHAT_BURST_WINDOW_MS = 5_000;
/** Messages of a chat kept for a report, the newest; the rest are forgotten. */
export const CHAT_KEPT_MESSAGES = 50;
/** How long after a chat ends either side can still report it. */
export const CHAT_REPORT_WINDOW_MS = 10 * 60_000;
/** After this long without a match, the page offers to meet anyone at DIU. */
export const CHAT_WIDEN_AFTER_MS = 60_000;
/** Open connections the chat takes at once. */
export const CHAT_SOCKET_LIMIT = 5_000;

/** Who to meet: anyone, someone in my department, or someone studying a course. */
export const CHAT_MODES = ["anyone", "department", "course"] as const;
export type ChatMode = (typeof CHAT_MODES)[number];

export const CHAT_REPORT_REASONS = [
  "harassment",
  "sexual",
  "spam",
  "danger",
  "other",
] as const;
export type ChatReportReason = (typeof CHAT_REPORT_REASONS)[number];
export const CHAT_REPORT_REASON_LABELS: Record<ChatReportReason, string> = {
  harassment: "Harassment or abuse",
  sexual: "Sexual messages",
  spam: "Spam, selling or a scam",
  danger: "Threats or danger",
  other: "Something else",
};

export const CHAT_REPORT_STATUSES = [
  "open",
  "dismissed",
  "warned",
  "banned",
] as const;
export type ChatReportStatus = (typeof CHAT_REPORT_STATUSES)[number];

/** An admin's ban: days, or `null` for good. */
export const CHAT_BAN_DAYS = [1, 7, 30, null] as const;
export type ChatBanDays = (typeof CHAT_BAN_DAYS)[number];
export const chatBanLabel = (days: ChatBanDays) =>
  days === null ? "For good" : days === 1 ? "1 day" : `${days} days`;

/** Why two students were matched, as each is shown it. */
export type ChatMatch =
  | { mode: "anyone" }
  | { mode: "department"; department: string }
  | { mode: "course"; course: { id: number; name: string } };

/** What a client sends, as JSON text. The plain text "ping" gets "pong". */
export type ChatClientMessage =
  | { t: "find"; mode: "anyone" }
  | { t: "find"; mode: "department" }
  | { t: "find"; mode: "course"; courseId: number }
  /** Stop looking. */
  | { t: "cancel" }
  | { t: "msg"; text: string }
  | { t: "typing" }
  /** Read up to this message of theirs. */
  | { t: "seen"; id: string }
  /** End the chat. */
  | { t: "leave" };

export type ChatEndReason =
  /** You left (or pressed Next). */
  | "you"
  /** They left, or their connection dropped and didn't come back. */
  | "them"
  /** You blocked or reported them. */
  | "blocked"
  /** An admin's ban ended it. */
  | "banned";

export type ChatErrorCode =
  | "INVALID"
  | "TOO_FAST"
  | "NOT_SENT"
  | "NOT_IN_CHAT"
  | "NO_DEPARTMENT"
  | "NO_COURSE"
  // Sent just before a refused connection closes (CHAT_CLOSE).
  | "SIGNED_OUT"
  | "DIU_ONLY"
  | "BANNED"
  | "CLOSED"
  | "BUSY"
  | "ELSEWHERE";

/** What the chat sends. `id`s are a chat's, so a report can name it. */
export type ChatServerMessage =
  | { t: "hello"; online: number }
  | { t: "waiting"; mode: ChatMode }
  | { t: "idle" }
  | { t: "matched"; chatId: string; match: ChatMatch }
  | {
      t: "msg";
      id: string;
      mine: boolean;
      text: string;
      at: number;
      /** Phone numbers, links or handles in it were hidden. */
      hidden: boolean;
    }
  | { t: "typing" }
  | { t: "seen"; id: string }
  | { t: "ended"; chatId: string; reason: ChatEndReason }
  | { t: "error"; code: ChatErrorCode; message: string };

/**
 * Why the chat closed (or refused) a connection: a browser can't read a refused
 * upgrade's response, so the API accepts it, sends an `error` and closes with one
 * of these. Others (1006, 1011, …) are worth reconnecting after.
 */
export const CHAT_CLOSE = {
  SIGNED_OUT: 4001,
  DIU_ONLY: 4002,
  BANNED: 4004,
  CLOSED: 4005,
  BUSY: 4006,
  /** The same account opened the chat in another tab. */
  ELSEWHERE: 4008,
} as const;
export type ChatCloseCode = (typeof CHAT_CLOSE)[keyof typeof CHAT_CLOSE];
/** Close codes after which reconnecting won't help. */
export const CHAT_FINAL_CLOSES: readonly number[] = Object.values(CHAT_CLOSE);
