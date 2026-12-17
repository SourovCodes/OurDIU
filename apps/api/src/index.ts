import { createApp } from "./app";
import { createDb } from "./db/client";
import { pruneChatReports } from "./services/chat/moderation";
import { handleAnalysisBatch, type AnalysisJob } from "./services/analysis";
import { fillCourseAliases } from "./services/course-aliases";
import { hashNextPapers } from "./services/duplicates";
import { sendQueuedEmails } from "./services/email/send";
import { readNextMissingText, type TextJob } from "./services/paper-text";
import { refreshTrending } from "./services/trending";
import { handleWatermarkBatch, type WatermarkJob } from "./services/watermark";

// The chat's Durable Object class (wrangler.jsonc), exported again by the web
// Worker's entry.
export { ChatHub } from "./services/chat/chat-hub";

const app = createApp();

/**
 * Sends the queued emails (services/email), then reads one missing paper text per
 * run (services/paper-text.ts): 288 a day, inside
 * Gemini's free quota for GEMINI_TEXT_MODEL (about 500 requests a day for Flash-Lite)
 * with room for retries. Before that, it hashes a few older papers' files to find
 * duplicates (services/duplicates.ts, no AI). Must match a cron in wrangler.jsonc.
 */
export const TEXT_CRON = "*/5 * * * *";

/**
 * Fills the short names of courses it hasn't looked at yet
 * (services/course-aliases.ts), hourly: one AI call an hour while any are left, 24 a
 * day at most beside the text backfill's 288. Must match a cron in wrangler.jsonc.
 */
export const ALIASES_CRON = "0 * * * *";

/** A message on either queue. */
export type QueueJob = AnalysisJob | TextJob | WatermarkJob;

// Not a Worker of its own: apps/web's Worker serves this under /api/* and runs the
// queue and cron handlers (apps/web/workers/app.ts, which also holds the wrangler
// config).
export default {
  fetch: app.fetch,
  // One consumer per queue in wrangler.jsonc.
  async queue(batch, env) {
    if (batch.queue === "questions-watermark") {
      await handleWatermarkBatch(batch as MessageBatch<WatermarkJob>, env);
    } else {
      await handleAnalysisBatch(
        batch as MessageBatch<AnalysisJob | TextJob>,
        env,
      );
    }
  },
  // The crons in wrangler.jsonc: the text backfill (and hashes), courses' short
  // names, and "Most viewed today".
  async scheduled(controller, env) {
    if (controller.cron === TEXT_CRON) {
      const db = createDb(env.DB);
      await sendQueuedEmails(db, env);
      await hashNextPapers(db, env.BUCKET);
      await readNextMissingText(db, env);
    } else if (controller.cron === ALIASES_CRON) {
      await fillCourseAliases(createDb(env.DB), env);
    } else {
      const db = createDb(env.DB);
      await refreshTrending(db);
      await pruneChatReports(db);
    }
  },
} satisfies ExportedHandler<Env, QueueJob>;
