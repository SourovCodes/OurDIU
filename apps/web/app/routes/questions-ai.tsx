import { ArrowUpRight, Check, Copy, Sparkles } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { NARROW_PAGE } from "~/components/page-header";
import { Button } from "~/components/ui/button";
import { trackEvent } from "~/lib/analytics";
import { pageMeta, QB_NAME } from "~/lib/seo";
import { toast } from "~/lib/toast";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/questions-ai";

/**
 * Using the question bank with AI (docs/PLAN.md, decision 73): "Ask AI" on a paper
 * for everyone, and connecting an assistant to the MCP server (/mcp, the API's
 * routes/mcp.ts) once, one app's steps at a time (`?app=`). Opening /mcp in a
 * browser lands here; the app's "Study with AI" screen says the same.
 */

export const meta: Route.MetaFunction = () =>
  pageMeta({
    title: `Use the ${QB_NAME} in ChatGPT, Claude and Gemini | OurDIU`,
    description:
      "Let ChatGPT, Claude or Gemini read DIU past papers: solve and explain midterm, final and quiz questions of Daffodil International University, free.",
  });

export function loader({ request }: Route.LoaderArgs) {
  return { serverUrl: `${new URL(request.url).origin}/mcp` };
}

/**
 * A YouTube video id for the walkthrough, once one is recorded; nothing is shown
 * while it's null.
 */
const VIDEO_ID: string | null = null;

const TEST_PROMPT =
  "Find the Data Structures midterm papers on the DIU Question Bank";

const PROMPTS = [
  "Which topics come up in every Data Structures final? Rank them.",
  "Solve question 2 of the latest Algorithms midterm, step by step.",
  "Find CSE papers that asked about Dijkstra and make me a practice set.",
  "Explain the Physics I quiz from Fall 2025 simply.",
];

const FAQ = [
  {
    q: "I can’t find Connectors or Developer mode",
    a: "In ChatGPT, connectors need a paid plan and the website, not the app. In Claude, update the app or use claude.ai; free plans can add one connector.",
  },
  {
    q: "It answers without reading any paper",
    a: "Check the connector is switched on for this chat, then say where to look: “Use the DIU Question Bank to find…”.",
  },
  {
    q: "It says there are no papers for my course",
    a: "Only uploaded papers can be found. Try the course’s short name (DSA, PPS), or share the paper you have.",
  },
];

type Step = {
  title: string;
  body: React.ReactNode;
  /** Text to copy, shown in a box. */
  copy?: { text: string; label: string };
  /** A page of the app to open. */
  open?: { href: string; label: string };
};

type App = {
  id: string;
  name: string;
  badge: string;
  tone: "free" | "paid" | "no";
  steps: (serverUrl: string) => Step[];
};

const APPS: App[] = [
  {
    id: "claude",
    name: "Claude",
    badge: "Free",
    tone: "free",
    steps: (url) => [
      {
        title: "Copy the address",
        body: "You’ll paste it into Claude in the next step.",
        copy: { text: url, label: "the address" },
      },
      {
        title: "Add it to Claude",
        body: (
          <>
            Choose <b>Add custom connector</b>, name it <i>DIU Question Bank</i>
            , paste the address and choose <b>Add</b>. No sign-in needed.
          </>
        ),
        open: {
          href: "https://claude.ai/settings/connectors",
          label: "Open Claude’s connectors",
        },
      },
      {
        title: "Turn it on in a chat",
        body: (
          <>
            In a new chat, tap <b>+</b> › <b>Connectors</b> and switch on{" "}
            <i>DIU Question Bank</i>. It works in the Claude phone app too.
          </>
        ),
      },
      {
        title: "Test it",
        body: "Send this. Claude should show it read the question bank.",
        copy: { text: TEST_PROMPT, label: "the test question" },
      },
    ],
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    badge: "Plus or Pro",
    tone: "paid",
    steps: (url) => [
      {
        title: "Copy the address",
        body: "Connectors need ChatGPT Plus, Pro, Business or Edu, set up on chatgpt.com.",
        copy: { text: url, label: "the address" },
      },
      {
        title: "Turn on Developer mode",
        body: (
          <>
            <b>Apps &amp; Connectors</b> › <b>Advanced settings</b> ›{" "}
            <b>Developer mode</b>.
          </>
        ),
        open: {
          href: "https://chatgpt.com/#settings/Connectors",
          label: "Open ChatGPT’s settings",
        },
      },
      {
        title: "Create the connector",
        body: (
          <>
            Back in <b>Apps &amp; Connectors</b>, choose <b>Create</b>: name it{" "}
            <i>DIU Question Bank</i>, paste the address, set Authentication to{" "}
            <b>No authentication</b>, and create it.
          </>
        ),
      },
      {
        title: "Test it",
        body: (
          <>
            In a new chat, tap <b>+</b> › <b>Developer mode</b>, switch the
            connector on, and send:
          </>
        ),
        copy: { text: TEST_PROMPT, label: "the test question" },
      },
    ],
  },
  {
    id: "gemini",
    name: "Gemini",
    badge: "Not in the app yet",
    tone: "no",
    steps: () => [],
  },
  {
    id: "editor",
    name: "Code editor",
    badge: "VS Code, Cursor",
    tone: "paid",
    steps: (url) => [
      {
        title: "VS Code",
        body: (
          <>
            Run <b>MCP: Add Server</b> from the command palette, choose{" "}
            <b>HTTP</b> and paste the address. Or add it to{" "}
            <code>.vscode/mcp.json</code>:
          </>
        ),
        copy: {
          text: JSON.stringify({
            servers: { "diu-questions": { type: "http", url } },
          }),
          label: "the VS Code settings",
        },
      },
      {
        title: "Cursor",
        body: (
          <>
            <b>Settings</b> › <b>MCP</b> › <b>Add</b>, or in{" "}
            <code>~/.cursor/mcp.json</code>:
          </>
        ),
        copy: {
          text: JSON.stringify({ mcpServers: { "diu-questions": { url } } }),
          label: "the Cursor settings",
        },
      },
      {
        title: "Claude Code or Gemini CLI",
        body: "In a terminal (Gemini CLI: add it as an httpUrl server in ~/.gemini/settings.json):",
        copy: {
          text: `claude mcp add --transport http diu-questions ${url}`,
          label: "the command",
        },
      },
    ],
  },
];

const BADGE_TONE = {
  free: "bg-[#D6F5EA] text-[#00513F] dark:bg-[#0B3D31] dark:text-[#A8EBD5]",
  paid: "bg-surface-high text-muted-foreground",
  no: "bg-[#FFE9C7] text-[#6B4500] dark:bg-[#4A3200] dark:text-[#FFD9A0]",
};

/** Copies `text`; the button says so for a moment. */
function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied((c) => (c === text ? null : c)), 2000);
    } catch {
      toast.error(`Couldn’t copy ${what}; select it and copy instead`);
    }
  }
  return { copied, copy };
}

export default function QuestionsAi({ loaderData }: Route.ComponentProps) {
  const { serverUrl } = loaderData;
  const [searchParams, setSearchParams] = useSearchParams();
  const app = APPS.find((a) => a.id === searchParams.get("app")) ?? APPS[0]!;
  const steps = app.steps(serverUrl);
  const { copied, copy } = useCopy();

  const pick = (id: string) =>
    setSearchParams(
      (params) => {
        params.set("app", id);
        return params;
      },
      { replace: true, preventScrollReset: true },
    );

  return (
    <article className={cn(NARROW_PAGE, "max-w-3xl space-y-10 py-2 sm:py-6")}>
      <header className="space-y-4">
        <p className="inline-flex rounded-full bg-primary-container px-3 py-1 text-sm font-semibold text-primary-container-foreground">
          Free · no sign-in
        </p>
        <h1 className="font-display-xl text-[2.5rem] leading-[1.02] text-balance sm:text-6xl">
          Study with AI, using real DIU papers
        </h1>
        <p className="text-lg text-pretty text-muted-foreground">
          Let ChatGPT, Claude or Gemini read past midterms, finals and quizzes,
          then solve and explain them for you.
        </p>
      </header>

      <figure
        aria-label="An example conversation"
        className="flex flex-col gap-2.5 rounded-[1.75rem] bg-background p-4 shadow-sm ring-1 ring-border sm:p-6"
      >
        <p className="max-w-[85%] self-end rounded-[1.25rem] rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground">
          Solve question 2 of the latest Data Structures midterm
        </p>
        <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-surface px-2.5 py-1 text-xs text-muted-foreground">
          <Check className="size-3.5 text-primary" aria-hidden />
          Read “Data Structures · Midterm · Summer 24”
        </p>
        <div className="max-w-[92%] space-y-1.5 self-start rounded-[1.25rem] rounded-bl-md bg-surface px-4 py-3 text-sm">
          <p>
            <b>Q2 a)</b> To insert at the end of a singly linked list, walk to
            the last node, then point its <code>next</code> at the new node…
          </p>
          <p className="font-semibold text-primary">ourdiu.com/questions/…</p>
        </div>
      </figure>

      <Link
        to="/questions/browse"
        className="flex items-start gap-4 rounded-3xl bg-[#E2F4EE] p-4 text-[#00201A] hover:state-layer sm:p-5 dark:bg-[#0B3D31] dark:text-[#D6F5EA]"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#006B5B] text-white dark:bg-[#5BD5BC] dark:text-[#00201A]">
          <Sparkles className="size-5" aria-hidden />
        </span>
        <span className="space-y-0.5">
          <b className="block text-base">Quickest: tap “Ask AI” on any paper</b>
          <span className="block text-sm opacity-85">
            No setup, works with free ChatGPT and Gemini. Good for one paper at
            a time.
          </span>
          <span className="mt-1 block text-sm font-semibold">
            Find a paper →
          </span>
        </span>
      </Link>

      <section aria-labelledby="connect-heading" className="space-y-5">
        <div className="space-y-1.5">
          <h2
            id="connect-heading"
            className="font-expressive text-[1.75rem] leading-tight sm:text-3xl"
          >
            Connect once, ask about every paper
          </h2>
          <p className="text-pretty text-muted-foreground">
            Your AI can then search every published paper itself: “which finals
            asked about Dijkstra?”
          </p>
        </div>

        {VIDEO_ID && (
          <div className="aspect-video overflow-hidden rounded-3xl bg-surface">
            <iframe
              className="size-full"
              src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}`}
              title="How to connect an AI app to the DIU Question Bank"
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
              loading="lazy"
            />
          </div>
        )}

        <fieldset>
          <legend className="mb-3 text-base font-semibold">
            Which AI app do you use?
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {APPS.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-pressed={a.id === app.id}
                onClick={() => pick(a.id)}
                className="flex min-h-20 flex-col items-start justify-between gap-2 rounded-[1.25rem] border-2 border-border bg-background p-3.5 text-left transition-colors hover:state-layer aria-pressed:border-primary aria-pressed:bg-primary-container aria-pressed:text-primary-container-foreground"
              >
                <span className="font-semibold">{a.name}</span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-semibold",
                    BADGE_TONE[a.tone],
                  )}
                >
                  {a.badge}
                </span>
              </button>
            ))}
          </div>
        </fieldset>

        {app.id === "gemini" ? (
          <div className="space-y-2 rounded-3xl bg-[#FFF4E0] p-5 text-[#2A1800] dark:bg-[#3A2700] dark:text-[#FFE9C7]">
            <b className="block">The Gemini app can’t add connectors yet</b>
            <p className="text-sm text-pretty">
              Use <b>Ask AI</b> on any paper instead: it copies your question
              with the paper and opens Gemini, ready to paste. On a computer,
              Gemini CLI can connect: see <b>Code editor</b>.
            </p>
          </div>
        ) : (
          <ol aria-label={`Steps for ${app.name}`}>
            {steps.map((step, i) => (
              <li key={step.title} className="flex gap-4">
                <span className="flex flex-col items-center">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                    {i + 1}
                  </span>
                  {i < steps.length - 1 && (
                    <span aria-hidden className="mt-1 w-0.5 flex-1 bg-border" />
                  )}
                </span>
                <div className="min-w-0 flex-1 space-y-2.5 pt-1 pb-6">
                  <h3 className="font-semibold">{step.title}</h3>
                  <p className="text-sm text-pretty text-muted-foreground">
                    {step.body}
                  </p>
                  {step.copy && (
                    <div className="flex items-center gap-2 rounded-2xl border bg-background py-1.5 pr-1.5 pl-3.5">
                      <code className="min-w-0 flex-1 text-sm break-all">
                        {step.copy.text}
                      </code>
                      <CopyButton
                        copied={copied === step.copy.text}
                        label={`Copy ${step.copy.label}`}
                        onClick={() => copy(step.copy!.text, step.copy!.label)}
                      />
                    </div>
                  )}
                  {step.open && (
                    <Button asChild>
                      <a
                        href={step.open.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackEvent(`ai_guide_open_${app.id}`)}
                      >
                        {step.open.label}
                        <ArrowUpRight aria-hidden />
                      </a>
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="ask-heading" className="space-y-3">
        <h2
          id="ask-heading"
          className="font-expressive text-[1.75rem] leading-tight sm:text-3xl"
        >
          Things to ask
        </h2>
        <p className="text-sm text-muted-foreground">Tap one to copy it.</p>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {PROMPTS.map((prompt) => (
            <li key={prompt}>
              <button
                type="button"
                onClick={() => copy(prompt, "it")}
                className={cn(
                  "flex size-full min-h-14 items-center gap-3 rounded-[1.25rem] px-4 py-3.5 text-left text-sm text-pretty hover:state-layer",
                  copied === prompt
                    ? "bg-primary-container text-primary-container-foreground"
                    : "bg-surface",
                )}
              >
                <span className="flex-1">{prompt}</span>
                <span className="text-xs font-semibold whitespace-nowrap text-primary">
                  {copied === prompt ? "Copied" : "Copy"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="help-heading" className="space-y-2">
        <h2
          id="help-heading"
          className="mb-3 font-expressive text-[1.75rem] leading-tight sm:text-3xl"
        >
          If it doesn’t work
        </h2>
        {FAQ.map(({ q, a }) => (
          <details
            key={q}
            className="group rounded-[1.25rem] bg-surface open:bg-surface-high"
          >
            <summary className="flex min-h-13 cursor-pointer list-none items-center gap-3 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
              <span className="flex-1">{q}</span>
              <span
                aria-hidden
                className="text-xl text-primary group-open:rotate-45"
              >
                +
              </span>
            </summary>
            <p className="px-4 pb-4 text-sm text-pretty text-muted-foreground">
              {a}
            </p>
          </details>
        ))}
      </section>

      <p className="text-sm text-pretty text-muted-foreground">
        The AI sees only what anyone can see here: published papers and their
        text, which may have small mistakes. Nothing about you is shared.
        Missing a paper?{" "}
        <Link
          to="/questions/contribute"
          className="font-medium text-foreground underline underline-offset-4"
        >
          Share yours
        </Link>
        . For developers: it’s an MCP server at <code>{serverUrl}</code>.
      </p>
    </article>
  );
}

function CopyButton({
  copied,
  label,
  onClick,
}: {
  copied: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={copied ? "default" : "secondary"}
      onClick={onClick}
      aria-label={label}
      className="h-10 shrink-0 rounded-full px-4"
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}
