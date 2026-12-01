import { env } from "cloudflare:workers";
import { REPO, toCodeContributors, type CodeContributor } from "./github";

/** How long Cloudflare's edge keeps GitHub's answer (successful ones only). */
const EDGE_TTL_SECONDS = 5 * 60 * 60;
/** How long this isolate reuses a list: with the edge's, at most 6 hours old. */
const MEMORY_TTL_MS = 60 * 60 * 1000;
/** After a failure, how long the isolate waits before asking GitHub again. */
const RETRY_AFTER_MS = 10 * 60 * 1000;
/** /about never waits longer than this for GitHub; it shows the link alone. */
const TIMEOUT_MS = 1500;

let cached: { until: number; list: CodeContributor[] } | undefined;

/**
 * The repository's contributors, from GitHub's public API. Unauthenticated
 * calls are limited to 60 an hour per IP, so a list is kept in the isolate and
 * at Cloudflare's edge; a failure keeps the last list (or none) for 10 minutes,
 * so the page never waits on GitHub twice in a row. The e2e server turns it off
 * (`GITHUB_CONTRIBUTORS=off`, playwright.config.ts) so tests don't call GitHub.
 */
export async function loadCodeContributors(): Promise<CodeContributor[]> {
  if ((env as { GITHUB_CONTRIBUTORS?: string }).GITHUB_CONTRIBUTORS === "off") {
    return [];
  }
  if (cached && Date.now() < cached.until) return cached.list;
  try {
    const res = await fetch(
      `https://api.github.com/repos/${REPO}/contributors?per_page=100`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "ourdiu.com",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // Never keep an error (a rate limit's 403) at the edge.
        cf: {
          cacheEverything: true,
          cacheTtlByStatus: { "200-299": EDGE_TTL_SECONDS, "300-599": 0 },
        },
      } as RequestInit,
    );
    if (!res.ok) return failed();
    const list = toCodeContributors(await res.json());
    cached = { until: Date.now() + MEMORY_TTL_MS, list };
    return list;
  } catch {
    return failed();
  }
}

function failed(): CodeContributor[] {
  const list = cached?.list ?? [];
  cached = { until: Date.now() + RETRY_AFTER_MS, list };
  return list;
}
