/** OurDIU's code on GitHub: linked from /about and the footer. */
export const REPO = "SourovCodes/OurDIU";
export const REPO_URL = `https://github.com/${REPO}`;

/** Someone who has committed to the repository, as /about shows them. */
export type CodeContributor = {
  login: string;
  avatar: string;
  url: string;
  contributions: number;
};

type GitHubContributor = {
  login?: string;
  type?: string;
  avatar_url?: string;
  html_url?: string;
  contributions?: number;
};

/**
 * GitHub's contributors list, people only (Dependabot and other apps left out),
 * most commits first, as GitHub returns them.
 */
export function toCodeContributors(rows: unknown): CodeContributor[] {
  if (!Array.isArray(rows)) return [];
  return (rows as GitHubContributor[])
    .filter(
      (row) =>
        row.type === "User" &&
        typeof row.login === "string" &&
        !row.login.endsWith("[bot]") &&
        typeof row.avatar_url === "string" &&
        typeof row.html_url === "string",
    )
    .map((row) => ({
      login: row.login!,
      // GitHub sizes its avatars on request; 96px covers a 48px circle on 2x screens.
      avatar: withSize(row.avatar_url!, 96),
      url: row.html_url!,
      contributions: row.contributions ?? 0,
    }));
}

function withSize(avatar: string, size: number) {
  try {
    const url = new URL(avatar);
    url.searchParams.set("s", String(size));
    return url.toString();
  } catch {
    return avatar;
  }
}
