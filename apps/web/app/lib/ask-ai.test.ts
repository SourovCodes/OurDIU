import { describe, expect, it } from "vitest";
import {
  ASK_AI_APPS,
  askAiPrompt,
  askAiUrl,
  MAX_PREFILL_URL,
  type AskAiPaper,
} from "./ask-ai";

const paper: AskAiPaper = {
  course: "Data Structures",
  examType: "Midterm",
  semester: "Summer 24",
  department: "CSE",
  url: "https://ourdiu.com/questions/1?submission=2",
  text: "1. What is a stack?\n2. Define a queue.",
};

const app = (id: string) => ASK_AI_APPS.find((a) => a.id === id)!;

describe("askAiPrompt", () => {
  it("puts the task, the paper and its text together", () => {
    const prompt = askAiPrompt("solve", paper);
    expect(prompt.split("\n")[0]).toMatch(/^Solve every question/);
    expect(prompt).toContain(
      "Paper: Data Structures, Midterm, Summer 24 (CSE), Daffodil International University",
    );
    expect(prompt).toContain(`Link: ${paper.url}`);
    expect(prompt.endsWith("2. Define a queue.")).toBe(true);
  });

  it("asks for the PDF when the text isn't read yet", () => {
    const prompt = askAiPrompt("topics", { ...paper, text: null });
    expect(prompt).toMatch(/^List the topics/);
    expect(prompt).toContain("I'll attach the paper's PDF.");
  });
});

describe("askAiUrl", () => {
  it("fills the question in when it fits", () => {
    const prompt = askAiPrompt("solve", paper);
    expect(askAiUrl(app("chatgpt"), prompt)).toEqual({
      url: `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`,
      prefilled: true,
    });
    expect(askAiUrl(app("claude"), prompt).url).toMatch(
      /^https:\/\/claude\.ai\/new\?q=/,
    );
  });

  it("opens an empty chat for long papers", () => {
    const prompt = askAiPrompt("solve", {
      ...paper,
      text: "x".repeat(MAX_PREFILL_URL),
    });
    expect(askAiUrl(app("chatgpt"), prompt)).toEqual({
      url: "https://chatgpt.com/",
      prefilled: false,
    });
  });

  it("never fills Gemini in", () => {
    expect(askAiUrl(app("gemini"), "hi")).toEqual({
      url: "https://gemini.google.com/app",
      prefilled: false,
    });
  });
});
