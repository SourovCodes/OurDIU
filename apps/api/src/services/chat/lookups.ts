import { eq, or } from "drizzle-orm";
import type { Database } from "../../db/client";
import { chatBlocks, courses } from "../../db/schema";

// D1 lookups the chat's Durable Object makes while matching.

export async function courseName(db: Database, courseId: number) {
  const [row] = await db
    .select({ name: courses.name })
    .from(courses)
    .where(eq(courses.id, courseId));
  return row?.name ?? null;
}

/** Everyone `userId` blocked or was blocked by: never matched with them. */
export async function blockedIds(db: Database, userId: string) {
  const rows = await db
    .select({ a: chatBlocks.userId, b: chatBlocks.blockedUserId })
    .from(chatBlocks)
    .where(
      or(eq(chatBlocks.userId, userId), eq(chatBlocks.blockedUserId, userId)),
    );
  return new Set(rows.map((r) => (r.a === userId ? r.b : r.a)));
}
