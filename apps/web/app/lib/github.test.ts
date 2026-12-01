import { describe, expect, it } from "vitest";
import { toCodeContributors } from "./github";

describe("toCodeContributors", () => {
  it("keeps people, drops bots, and asks GitHub for a small avatar", () => {
    expect(
      toCodeContributors([
        {
          login: "SourovCodes",
          type: "User",
          avatar_url: "https://avatars.githubusercontent.com/u/1?v=4",
          html_url: "https://github.com/SourovCodes",
          contributions: 141,
        },
        {
          login: "dependabot[bot]",
          type: "Bot",
          avatar_url: "https://avatars.githubusercontent.com/in/2?v=4",
          html_url: "https://github.com/apps/dependabot",
          contributions: 12,
        },
        { login: "broken", type: "User" },
      ]),
    ).toEqual([
      {
        login: "SourovCodes",
        avatar: "https://avatars.githubusercontent.com/u/1?v=4&s=96",
        url: "https://github.com/SourovCodes",
        contributions: 141,
      },
    ]);
  });

  it("reads anything that isn't a list as no one", () => {
    expect(toCodeContributors({ message: "API rate limit exceeded" })).toEqual(
      [],
    );
  });
});
