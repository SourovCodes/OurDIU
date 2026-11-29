/**
 * "Ask AI" on a paper (docs/PLAN.md, decision 73): a ready question with the paper's
 * text, copied and opened in an AI app, no setup. The app has the same tasks and
 * wording (`lib/data/ask_ai.dart`); change both together.
 */

export const ASK_AI_TASKS = [
  {
    id: "solve",
    label: "Solve it step by step",
    instruction:
      "Solve every question in this exam paper step by step. Keep the question numbers, show the working, and give the final answer for each part.",
  },
  {
    id: "explain",
    label: "Explain the questions",
    instruction:
      "Explain what each question in this exam paper is asking and which concept it tests, in simple words. Give hints, not full solutions.",
  },
  {
    id: "practice",
    label: "Practice questions",
    instruction:
      "Make 5 new practice questions in the same style and difficulty as this exam paper, with the answers at the end.",
  },
  {
    id: "topics",
    label: "Topics to study",
    instruction:
      "List the topics this exam paper tests, with the marks for each, most marks first, and what to study for each one.",
  },
] as const;

export type AskAiTaskId = (typeof ASK_AI_TASKS)[number]["id"];

export const ASK_AI_APPS = [
  { id: "chatgpt", name: "ChatGPT", prefill: "https://chatgpt.com/?q=" },
  { id: "gemini", name: "Gemini", open: "https://gemini.google.com/app" },
  { id: "claude", name: "Claude", prefill: "https://claude.ai/new?q=" },
] as const;

export type AskAiApp = (typeof ASK_AI_APPS)[number];
export type AskAiAppId = AskAiApp["id"];

/**
 * Longest address to open with the question filled in; past it the chat opens
 * empty and the visitor pastes (the question is always copied). Browsers and the
 * apps' servers start refusing long addresses somewhere past 8,000 characters.
 */
export const MAX_PREFILL_URL = 7_500;

export type AskAiPaper = {
  course: string;
  examType: string;
  semester: string;
  department: string;
  /** The paper's page (absolute in the prompt). */
  url: string;
  /** Its text read from the PDF, or null while it's still to be read. */
  text: string | null;
};

export function askAiPrompt(taskId: AskAiTaskId, paper: AskAiPaper): string {
  const task = ASK_AI_TASKS.find((t) => t.id === taskId) ?? ASK_AI_TASKS[0];
  const lines = [
    task.instruction,
    "",
    `Paper: ${paper.course}, ${paper.examType}, ${paper.semester} (${paper.department}), Daffodil International University`,
    `Link: ${paper.url}`,
    "",
  ];
  if (paper.text) {
    lines.push(
      "Paper text (read from the PDF, so it may have small mistakes):",
      "",
      paper.text.trim(),
    );
  } else {
    lines.push("I'll attach the paper's PDF.");
  }
  return lines.join("\n");
}

/** Where to send the visitor, and whether the question is already filled in there. */
export function askAiUrl(
  app: AskAiApp,
  prompt: string,
): { url: string; prefilled: boolean } {
  if ("prefill" in app) {
    const url = app.prefill + encodeURIComponent(prompt);
    if (url.length <= MAX_PREFILL_URL) return { url, prefilled: true };
    return { url: new URL(app.prefill).origin + "/", prefilled: false };
  }
  return { url: app.open, prefilled: false };
}
