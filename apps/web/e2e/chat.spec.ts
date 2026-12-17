import type { Page } from "@playwright/test";
import { E2E_ORIGIN } from "./env";
import {
  APP_SHEET_COOKIE,
  expect,
  failOnConsoleErrors,
  logInAs,
  NEW_READER,
  NEW_USER,
  openCombobox,
  openMenu,
  SEED_ADMIN,
  test,
} from "./helpers";

// The chat (docs/PLAN.md, decision 77). It's one Durable Object for the whole
// server, so the two projects look for students of different seed courses and
// never match each other.

failOnConsoleErrors();

test("visitors are asked to log in", async ({ page }) => {
  await page.goto("/chat");
  await expect(
    page.getByRole("heading", { name: "Talk to a DIU student" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Log in with Google to chat" }),
  ).toHaveAttribute("href", "/login?redirectTo=%2Fchat");
});

test("the chat is for DIU email accounts", async ({ page }) => {
  await logInAs(page, NEW_READER, "/chat");
  await expect(page.getByText("For DIU email accounts")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start chatting" }),
  ).toBeDisabled();
});

/** Picks the course and starts looking. */
async function lookFor(page: Page, course: string) {
  await page.getByRole("radio", { name: /Studying the same course/ }).check();
  await openCombobox(page, "Course");
  await page.getByRole("option", { name: new RegExp(`^${course}`) }).click();
  await page.getByRole("checkbox", { name: /I’ll be respectful/ }).check();
  await page.getByRole("button", { name: "Start chatting" }).click();
}

test("two students studying a course chat, and one reports the other", async ({
  page,
  browser,
}, testInfo) => {
  const course =
    testInfo.project.name === "mobile"
      ? "Marketing Management"
      : "Database Systems";
  await logInAs(page, NEW_USER, "/chat");
  await lookFor(page, course);
  await expect(
    page.getByRole("heading", { name: "Looking for a student…" }),
  ).toBeVisible();

  // Another student, in another browser (past the Android app sheet, like `page`).
  const otherContext = await browser.newContext();
  await otherContext.addCookies([
    { name: APP_SHEET_COOKIE, value: "1", url: E2E_ORIGIN },
  ]);
  const other = await otherContext.newPage();
  const reported = await logInAs(other, NEW_USER, "/chat");
  await lookFor(other, course);

  const chat = page.getByRole("region", { name: "Chat" });
  const otherChat = other.getByRole("region", { name: "Chat" });
  await expect(chat.getByText(`Also studying ${course}`)).toBeVisible();
  await expect(otherChat.getByText(`Also studying ${course}`)).toBeVisible();

  await otherChat
    .getByRole("textbox", { name: "Message" })
    .fill("hi! final soon?");
  await otherChat.getByRole("button", { name: "Send" }).click();
  await expect(chat.getByText("hi! final soon?")).toBeVisible();
  await expect(otherChat.getByText("Seen")).toBeVisible();

  // Contact details never reach the other side.
  await otherChat
    .getByRole("textbox", { name: "Message" })
    .fill("call me 01712345678");
  await otherChat.getByRole("button", { name: "Send" }).click();
  await expect(chat.getByText("call me •••")).toBeVisible();
  await expect(chat.getByText("Contact details are hidden")).toBeVisible();

  await openMenu(chat.getByRole("button", { name: /^More/ }));
  await page.getByRole("menuitem", { name: "Report" }).click();
  const dialog = page.getByRole("dialog", { name: "Report this student" });
  await dialog.getByRole("radio", { name: "Harassment or abuse" }).check();
  await dialog.getByRole("button", { name: "Report and end" }).click();
  await expect(
    page.getByText("You won’t be matched with them again."),
  ).toBeVisible();
  await expect(other.getByText("The other student left.")).toBeVisible();
  await otherContext.close();

  // Admins read the chat with the report.
  await logInAs(page, SEED_ADMIN, "/admin/chat");
  const row = page.getByRole("row").filter({ hasText: reported.email });
  await row.getByRole("button", { name: "Read" }).click();
  const report = page.getByRole("dialog", { name: "Harassment or abuse" });
  await expect(report.getByText("call me •••")).toBeVisible();
  await report.getByRole("button", { name: "Warn" }).click();
  await expect(report).toBeHidden();
});
