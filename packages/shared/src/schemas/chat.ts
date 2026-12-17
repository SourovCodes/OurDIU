import { z } from "zod";
import {
  CHAT_MESSAGE_MAX_LENGTH,
  CHAT_REPORT_REASONS,
  CHAT_REPORT_STATUSES,
} from "../chat";
import { adminUserRefSchema } from "./admin";
import { nullableRef, paginatedSchema, paginationQuerySchema } from "./common";

const chatId = z.string().min(1).max(64);

/** A client's message to the chat (`ChatClientMessage`), checked by the chat. */
export const chatClientMessageSchema = z.union([
  z.object({ t: z.literal("find"), mode: z.literal("anyone") }),
  z.object({ t: z.literal("find"), mode: z.literal("department") }),
  z.object({
    t: z.literal("find"),
    mode: z.literal("course"),
    courseId: z.number().int().positive(),
  }),
  z.object({ t: z.literal("cancel") }),
  z.object({
    t: z.literal("msg"),
    text: z.string().max(CHAT_MESSAGE_MAX_LENGTH * 2),
  }),
  z.object({ t: z.literal("typing") }),
  z.object({ t: z.literal("seen"), id: z.string().min(1).max(64) }),
  z.object({ t: z.literal("leave") }),
]);

/** Whether the chat is open, and how many are in it now. Public. */
export const chatStatusSchema = z
  .object({
    enabled: z.boolean(),
    online: z.number().int(),
  })
  .meta({ id: "ChatStatus" });
export type ChatStatus = z.infer<typeof chatStatusSchema>;

const chatBanSchema = z
  .object({
    /** When it ends; `null` for good. */
    until: z.iso.datetime().nullable(),
  })
  .meta({ id: "ChatBan" });

/** What the signed-in student can do in the chat. */
export const chatMeSchema = z
  .object({
    /** A DIU email account (or an admin). */
    canChat: z.boolean(),
    /** From the student ID, for "My department"; `null` without one. */
    department: z.string().nullable(),
    ban: nullableRef(chatBanSchema),
    /** An admin warned them after a report, and they haven't opened the chat since. */
    warned: z.boolean(),
  })
  .meta({ id: "ChatMe" });
export type ChatMe = z.infer<typeof chatMeSchema>;

export const chatReportReasonSchema = z
  .enum(CHAT_REPORT_REASONS)
  .meta({ id: "ChatReportReason" });
export const chatReportStatusSchema = z
  .enum(CHAT_REPORT_STATUSES)
  .meta({ id: "ChatReportStatus" });

export const createChatReportInputSchema = z
  .object({ chatId, reason: chatReportReasonSchema })
  .meta({ id: "CreateChatReportInput" });
export type CreateChatReportInput = z.infer<typeof createChatReportInputSchema>;

export const createChatBlockInputSchema = z
  .object({ chatId })
  .meta({ id: "CreateChatBlockInput" });

export const createdChatReportSchema = z
  .object({ id: z.number().int() })
  .meta({ id: "CreatedChatReport" });

// ── Admin ────────────────────────────────────────────────────────────────────

const adminChatUserSchema = adminUserRefSchema.meta({ id: "AdminChatUser" });

/** A message kept with a report: who of the two sent it. */
export const chatReportMessageSchema = z
  .object({
    from: z.enum(["reporter", "reported"]),
    text: z.string(),
    at: z.iso.datetime(),
  })
  .meta({ id: "ChatReportMessage" });
export type ChatReportMessage = z.infer<typeof chatReportMessageSchema>;

export const adminChatReportSchema = z
  .object({
    id: z.number().int(),
    reporter: adminChatUserSchema,
    reported: adminChatUserSchema,
    reason: chatReportReasonSchema,
    status: chatReportStatusSchema,
    messages: z.array(chatReportMessageSchema),
    /** Reports about the same account in the last 30 days, this one included. */
    recentReports: z.number().int(),
    /** The reported account's ban now, if any. */
    ban: nullableRef(chatBanSchema),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "AdminChatReport" });
export type AdminChatReport = z.infer<typeof adminChatReportSchema>;

export const listAdminChatReportsQuerySchema = paginationQuerySchema.extend({
  status: chatReportStatusSchema.optional(),
});

export const adminChatReportListSchema = paginatedSchema(adminChatReportSchema)
  .extend({ open: z.number().int() })
  .meta({ id: "AdminChatReportList" });
export type AdminChatReportList = z.infer<typeof adminChatReportListSchema>;

/** An admin's decision on a report. A ban takes `days`, `null` for good. */
export const decideChatReportInputSchema = z
  .discriminatedUnion("action", [
    z.object({ action: z.literal("dismiss") }),
    z.object({ action: z.literal("warn") }),
    z.object({
      action: z.literal("ban"),
      // CHAT_BAN_DAYS.
      days: z.union([z.literal(1), z.literal(7), z.literal(30), z.null()]),
    }),
  ])
  .meta({ id: "DecideChatReportInput" });
export type DecideChatReportInput = z.infer<typeof decideChatReportInputSchema>;

export const adminChatBanSchema = z
  .object({
    user: adminChatUserSchema,
    until: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "AdminChatBan" });
export type AdminChatBan = z.infer<typeof adminChatBanSchema>;

export const adminChatBanListSchema = z
  .object({ items: z.array(adminChatBanSchema) })
  .meta({ id: "AdminChatBanList" });
export type AdminChatBanList = z.infer<typeof adminChatBanListSchema>;
