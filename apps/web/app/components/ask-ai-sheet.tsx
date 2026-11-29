import { Check, Download } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import type { FirstUseProps } from "~/components/on-first-use";
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { trackEvent } from "~/lib/analytics";
import {
  ASK_AI_APPS,
  ASK_AI_TASKS,
  askAiPrompt,
  askAiUrl,
  type AskAiAppId,
  type AskAiPaper,
  type AskAiTaskId,
} from "~/lib/ask-ai";
import { toast } from "~/lib/toast";
import { cn } from "~/lib/utils";

/** Each app's mark: its initial on a colour, not its logo. */
const APP_TONE: Record<AskAiAppId, string> = {
  chatgpt: "bg-[#0F7A5F] dark:bg-[#138363]",
  gemini: "bg-[#2F62D6] dark:bg-[#356AE0]",
  claude: "bg-[#B4552F] dark:bg-[#B85A35]",
};

const CHOICE =
  "rounded-2xl border-2 transition-colors hover:state-layer aria-pressed:border-primary aria-pressed:bg-primary-container aria-pressed:text-primary-container-foreground";

/**
 * "Ask AI about this paper": what to ask and where; the question (with the paper's
 * text) is copied and the AI app opened, filled in when the address allows
 * (lib/ask-ai.ts). Loaded on first use (QuestionPage's `AskAiButton`).
 */
export default function AskAiSheet({
  trigger,
  defaultOpen,
  paper,
  pdfUrl,
}: FirstUseProps & { paper: AskAiPaper; pdfUrl: string | null }) {
  const [task, setTask] = useState<AskAiTaskId>("solve");
  const [appId, setAppId] = useState<AskAiAppId>("chatgpt");
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const app = ASK_AI_APPS.find((a) => a.id === appId)!;
  const taskLabel = ASK_AI_TASKS.find((t) => t.id === task)!.label;

  async function go() {
    // The page gives its own path; the AI needs the whole address.
    const prompt = askAiPrompt(task, {
      ...paper,
      url: new URL(paper.url, window.location.origin).toString(),
    });
    const { url, prefilled } = askAiUrl(app, prompt);
    // The copy starts before the new tab takes focus (browsers refuse to copy
    // from a page without it); the tab opens straight after, while the tap still
    // counts as one for pop-up blockers.
    const copying = (async () => {
      try {
        await navigator.clipboard.writeText(prompt);
        return true;
      } catch {
        return false;
      }
    })();
    window.open(url, "_blank", "noopener");
    const copied = await copying;
    trackEvent(`ask_ai_${app.id}`);
    setOpen(false);
    if (prefilled) toast.success(`Opened ${app.name} with your question`);
    else if (copied)
      toast.success(`Copied. Paste it into ${app.name} and send.`);
    else toast.error("Couldn’t copy the question; try again");
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[92dvh] max-w-lg gap-5 overflow-y-auto rounded-t-[1.75rem] px-5 pt-3 pb-6 sm:bottom-4 sm:rounded-[1.75rem]"
      >
        <div
          aria-hidden
          className="h-1 w-8 self-center rounded-full bg-muted-foreground/40 sm:hidden"
        />
        <div className="space-y-1 pr-8">
          <SheetTitle className="font-expressive text-[1.625rem]">
            Ask AI about this paper
          </SheetTitle>
          <SheetDescription className="text-pretty">
            Free, no setup. Pick what you need and where.
          </SheetDescription>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-2 font-semibold">I want to</legend>
          <div className="flex flex-wrap gap-2">
            {ASK_AI_TASKS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={t.id === task}
                onClick={() => setTask(t.id)}
                className={cn(
                  "inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-medium",
                  "border-input text-muted-foreground hover:state-layer aria-pressed:border-primary-container aria-pressed:bg-primary-container aria-pressed:text-primary-container-foreground",
                )}
              >
                {t.id === task && <Check className="size-4" aria-hidden />}
                {t.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 font-semibold">Open in</legend>
          <div className="grid grid-cols-3 gap-2">
            {ASK_AI_APPS.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-pressed={a.id === appId}
                onClick={() => setAppId(a.id)}
                className={cn(
                  CHOICE,
                  "flex min-h-20 flex-col items-center justify-center gap-1.5 border-border bg-background",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-8 items-center justify-center rounded-[0.625rem] text-sm font-extrabold text-white",
                    APP_TONE[a.id],
                  )}
                >
                  {a.name[0]}
                </span>
                <span className="text-sm font-semibold">{a.name}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <p className="rounded-2xl bg-surface p-3.5 text-sm text-pretty text-muted-foreground">
          {paper.text ? (
            <>
              <b className="text-foreground">What gets sent:</b> “{taskLabel}”,
              the paper’s text and its link. It’s copied too, so if the chat
              opens empty, just paste.
            </>
          ) : (
            <>
              <b className="text-foreground">
                This paper’s text isn’t ready yet.
              </b>{" "}
              Download the PDF and attach it in {app.name} with the question.
            </>
          )}
        </p>

        <div className="flex flex-col gap-2">
          <Button size="lg" className="h-12 text-base" onClick={go}>
            Open {app.name}
          </Button>
          {!paper.text && pdfUrl && (
            <Button size="lg" variant="outline" asChild>
              <a href={pdfUrl} download>
                <Download aria-hidden />
                Download PDF
              </a>
            </Button>
          )}
        </div>
        <Link
          to="/questions/ai"
          className="self-center text-sm font-medium text-primary underline-offset-4 hover:underline"
          onClick={() => setOpen(false)}
        >
          Ask about every paper at once
        </Link>
      </SheetContent>
    </Sheet>
  );
}
