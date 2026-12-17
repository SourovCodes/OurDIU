import type { ChatMe, ChatStatus } from "@ourdiu/shared";
import {
  CHAT_MESSAGE_MAX_LENGTH,
  CHAT_REPORT_REASON_LABELS,
  CHAT_REPORT_REASONS,
  CHAT_REPORT_WINDOW_MS,
  CHAT_WIDEN_AFTER_MS,
  type ChatMatch,
  type ChatReportReason,
} from "@ourdiu/shared/chat";
import {
  Ban,
  EllipsisVertical,
  Flag,
  Lock,
  LogOut,
  MessagesSquare,
  SendHorizontal,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useRouteLoaderData } from "react-router";
import { useFormAction } from "~/components/actions";
import { NARROW_PAGE } from "~/components/page-header";
import { SearchableSelect } from "~/components/searchable-select";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { apiFetch, apiGetJson, apiRequest, readJson } from "~/lib/api.server";
import { useChat, type ChatFind, type ChatState } from "~/lib/chat";
import { formatDate } from "~/lib/dates";
import { courseOptions } from "~/lib/filters";
import { loginHref } from "~/lib/redirect";
import { pageMeta } from "~/lib/seo";
import { hasSessionCookie } from "~/lib/session.server";
import { loadTaxonomy } from "~/lib/taxonomy.server";
import { toast } from "~/lib/toast";
import { cn } from "~/lib/utils";
import type { RootLoader } from "~/root";
import type { Route } from "./+types/chat";

export const meta: Route.MetaFunction = () =>
  pageMeta({
    title: "Chat with a DIU student | OurDIU",
    description:
      "Talk one-to-one with a random Daffodil International University student, someone in your department, or a study partner for a course. DIU accounts only, anonymous to each other.",
  });

export async function loader({ request }: Route.LoaderArgs) {
  const signedIn = hasSessionCookie(request);
  const [status, me, taxonomy] = await Promise.all([
    apiGetJson<ChatStatus>(request, "/api/v1/chat/status"),
    signedIn
      ? Promise.resolve(apiFetch(request, "/api/v1/chat/me")).then((res) =>
          res.ok ? readJson<ChatMe>(res) : null,
        )
      : null,
    loadTaxonomy(request),
  ]);
  return {
    status,
    me,
    courses: courseOptions(taxonomy.courses, taxonomy.departments, null),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = String(form.get("intent"));
  const chatId = String(form.get("chatId"));
  return intent === "block"
    ? apiRequest(request, intent, "POST", "/api/v1/chat/blocks", { chatId })
    : apiRequest(request, intent, "POST", "/api/v1/chat/reports", {
        chatId,
        reason: form.get("reason"),
      });
}

// Revalidating would reload the course list after every report.
export const shouldRevalidate = () => false;

type Data = Route.ComponentProps["loaderData"];

export default function ChatPage({ loaderData }: Route.ComponentProps) {
  const chat = useChat((message) => toast.error(message));
  const { state } = chat;
  const [reporting, setReporting] = useState<string | null>(null);
  const report = useFormAction();

  const startAgain = (find: ChatFind) => chat.start(find);

  return (
    <div className={cn(NARROW_PAGE, "max-w-2xl py-4 sm:py-8")}>
      {state.phase === "start" && (
        <ChatStart data={loaderData} onStart={chat.start} />
      )}
      {(state.phase === "connecting" || state.phase === "waiting") && (
        <Waiting
          // A fresh search starts its own minute.
          key={state.phase === "waiting" ? state.since : "connecting"}
          state={state}
          onCancel={chat.cancel}
          onWiden={startAgain}
        />
      )}
      {state.phase === "chat" && (
        <ChatRoom
          state={state}
          onSay={chat.say}
          onTyping={chat.typing}
          // Looking again ends this chat first, on the server.
          onNext={() => chat.start(state.find)}
          onLeave={chat.leave}
          onReport={() => setReporting(state.chatId)}
          onBlock={() =>
            report.run(
              { intent: "block", chatId: state.chatId },
              "Blocked. You won't be matched again.",
            )
          }
        />
      )}
      {state.phase === "ended" && (
        <Ended
          key={state.endedAt}
          state={state}
          courses={loaderData.courses}
          onAgain={() => chat.start(state.find)}
          onChange={chat.reset}
          onReport={() => state.chatId && setReporting(state.chatId)}
        />
      )}
      {state.phase === "closed" && (
        <Closed message={state.message} onBack={chat.reset} />
      )}
      <ReportDialog
        open={reporting !== null}
        onClose={() => setReporting(null)}
        busy={report.busy}
        onReport={(reason) => {
          report.run(
            { intent: "report", chatId: reporting!, reason },
            "Reported. Admins will read the chat.",
          );
          setReporting(null);
        }}
      />
    </div>
  );
}

// ── Start ────────────────────────────────────────────────────────────────────

function ChatStart({
  data,
  onStart,
}: {
  data: Data;
  onStart: (find: ChatFind) => void;
}) {
  const { status, me, courses } = data;
  const location = useLocation();
  const signedIn = Boolean(useRouteLoaderData<RootLoader>("root")?.user);
  const [mode, setMode] = useState<ChatFind["mode"]>("anyone");
  const [courseId, setCourseId] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);

  const blocker = !status.enabled ? (
    <Alert variant="info">
      <AlertTitle>The chat is closed for now</AlertTitle>
      <AlertDescription>Check back soon.</AlertDescription>
    </Alert>
  ) : !signedIn ? null : me && !me.canChat ? (
    <Alert variant="warning">
      <AlertTitle>For DIU email accounts</AlertTitle>
      <AlertDescription>
        Only students on a diu.edu.bd Google account can chat, so everyone here
        is from DIU. Log out and log in with your DIU email.
      </AlertDescription>
    </Alert>
  ) : me?.ban ? (
    <Alert variant="destructive">
      <AlertTitle>You can’t chat right now</AlertTitle>
      <AlertDescription>
        An admin kept you out of the chat after a report
        {me.ban.until ? `, until ${formatDate(me.ban.until)}` : ""}.
      </AlertDescription>
    </Alert>
  ) : null;

  const ready =
    agreed && (mode !== "course" || courseId !== null) && !blocker && signedIn;

  return (
    <section className="space-y-6" aria-labelledby="chat-title">
      <header className="space-y-2">
        <h1 id="chat-title" className="font-display-xl text-4xl sm:text-5xl">
          Talk to a DIU student
        </h1>
        <p className="text-lg text-pretty text-muted-foreground">
          One random student, one chat. Only DIU accounts can join. Nobody sees
          your name or email.
        </p>
      </header>

      {me?.warned && (
        <Alert variant="warning">
          <AlertTitle>A warning from the admins</AlertTitle>
          <AlertDescription>
            Someone reported one of your chats, and an admin agreed. Be kind:
            another report can get you banned.
          </AlertDescription>
        </Alert>
      )}
      {blocker}

      <fieldset className="space-y-2.5" disabled={!!blocker}>
        <legend className="mb-2.5 font-semibold">
          Who do you want to meet?
        </legend>
        <ModeOption
          checked={mode === "anyone"}
          onSelect={() => setMode("anyone")}
          title="Anyone at DIU"
          hint="Fastest match"
        />
        <ModeOption
          checked={mode === "department"}
          onSelect={() => setMode("department")}
          disabled={signedIn && !me?.department}
          title="My department"
          hint={
            me?.department ? (
              `${me.department}, from your student ID`
            ) : !signedIn ? (
              "Matched by your student ID"
            ) : (
              <>
                Add your student ID on{" "}
                <Link to="/account" className="underline">
                  your account
                </Link>{" "}
                first
              </>
            )
          }
        />
        <ModeOption
          checked={mode === "course"}
          onSelect={() => setMode("course")}
          title="Studying the same course"
          hint="Find a study partner for an exam"
        >
          {mode === "course" && (
            <div className="pt-3">
              <SearchableSelect
                label="Course"
                placeholder="Pick a course"
                searchPlaceholder="Search courses…"
                emptyText="No course found."
                options={courses}
                value={courseId}
                onChange={setCourseId}
                clearable={false}
              />
            </div>
          )}
        </ModeOption>
      </fieldset>

      {signedIn ? (
        <div className="space-y-4">
          <label className="flex items-start gap-3 text-sm text-muted-foreground">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              disabled={!!blocker}
            />
            <span>
              I’ll be respectful and follow the{" "}
              <Link to="/terms#chat" className="underline">
                chat rules
              </Link>
              . Reports go to OurDIU’s admins, who can ban my account.
            </span>
          </label>
          <Button
            size="lg"
            className="w-full"
            disabled={!ready}
            onClick={() =>
              onStart(
                mode === "course"
                  ? { mode, courseId: Number(courseId) }
                  : { mode },
              )
            }
          >
            Start chatting
          </Button>
        </div>
      ) : (
        status.enabled && (
          <Button size="lg" className="w-full" asChild>
            <Link to={loginHref(location)}>Log in with Google to chat</Link>
          </Button>
        )
      )}
      {status.enabled && status.online > 1 && (
        <p className="text-center text-sm text-muted-foreground">
          {status.online} students in the chat now
        </p>
      )}
    </section>
  );
}

function ModeOption({
  checked,
  onSelect,
  disabled,
  title,
  hint,
  children,
}: {
  checked: boolean;
  onSelect: () => void;
  disabled?: boolean;
  title: string;
  hint: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl px-4 py-3.5 transition-colors",
        checked
          ? "bg-primary-container text-primary-container-foreground"
          : "bg-surface",
        disabled && "opacity-60",
      )}
    >
      <label className="flex items-center gap-3">
        <input
          type="radio"
          name="who"
          className="size-5 accent-primary"
          checked={checked}
          onChange={onSelect}
          disabled={disabled}
        />
        <span className="flex flex-col">
          <span className="font-semibold">{title}</span>
          <span className={cn("text-sm", !checked && "text-muted-foreground")}>
            {hint}
          </span>
        </span>
      </label>
      {children}
    </div>
  );
}

// ── Looking for someone ─────────────────────────────────────────────────────

function Waiting({
  state,
  onCancel,
  onWiden,
}: {
  state: Extract<ChatState, { phase: "connecting" | "waiting" }>;
  onCancel: () => void;
  onWiden: (find: ChatFind) => void;
}) {
  const [widen, setWiden] = useState(false);
  const since = state.phase === "waiting" ? state.since : null;
  useEffect(() => {
    if (since === null || state.find.mode === "anyone") return;
    const timer = setTimeout(
      () => setWiden(true),
      Math.max(0, since + CHAT_WIDEN_AFTER_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [since, state.find.mode]);

  return (
    <section
      className="flex min-h-[60dvh] flex-col items-center justify-center gap-6 text-center"
      aria-live="polite"
    >
      <span className="relative grid size-32 place-items-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-primary-container motion-reduce:animate-none" />
        <span className="relative grid size-24 place-items-center rounded-[2rem] bg-primary-container text-primary">
          <MessagesSquare className="size-11" aria-hidden />
        </span>
      </span>
      <div className="space-y-2">
        <h1 className="font-display-xl text-3xl">Looking for a student…</h1>
        <p className="text-pretty text-muted-foreground">
          {state.find.mode === "course"
            ? "Someone else studying the same course."
            : state.find.mode === "department"
              ? "Someone in your department."
              : "Any DIU student."}{" "}
          Keep this page open.
        </p>
      </div>
      {widen && (
        <Alert variant="info" className="text-left">
          <AlertTitle>Nobody’s free yet</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>Would you meet any DIU student instead?</p>
            <Button size="sm" onClick={() => onWiden({ mode: "anyone" })}>
              Meet anyone at DIU
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <Button variant="outline" onClick={onCancel}>
        Cancel
      </Button>
      <p className="max-w-sm rounded-2xl bg-surface px-4 py-3 text-sm text-muted-foreground">
        Never share your phone number, Facebook or address. OurDIU hides them
        anyway.
      </p>
    </section>
  );
}

// ── In a chat ───────────────────────────────────────────────────────────────

const matchLine = (match: ChatMatch) =>
  match.mode === "course"
    ? `Also studying ${match.course.name}`
    : match.mode === "department"
      ? `Also in ${match.department}`
      : "From DIU";

function ChatRoom({
  state,
  onSay,
  onTyping,
  onNext,
  onLeave,
  onReport,
  onBlock,
}: {
  state: Extract<ChatState, { phase: "chat" }>;
  onSay: (text: string) => void;
  onTyping: () => void;
  onNext: () => void;
  onLeave: () => void;
  onReport: () => void;
  onBlock: () => void;
}) {
  const [text, setText] = useState("");
  const [sure, setSure] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const lastMine = [...state.lines].reverse().find((l) => l.mine);
  const typing = state.typingAt > 0;
  // What was sent stays in the box until the chat passes it on: a refused
  // message (too fast, against the rules) can be fixed instead of typed again.
  const [sent, setSent] = useState<string | null>(null);
  const [echoed, setEchoed] = useState(lastMine?.id);
  if (lastMine?.id !== echoed) {
    setEchoed(lastMine?.id);
    if (sent !== null && text.trim() === sent) setText("");
    setSent(null);
  }

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [state.lines.length, typing]);
  // "Next" asks once: a second press within 3 s moves on.
  useEffect(() => {
    if (!sure) return;
    const timer = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(timer);
  }, [sure]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const message = text.trim();
    if (!message) return;
    onSay(message);
    setSent(message);
  };

  return (
    <section
      className="flex h-[calc(100dvh-9rem)] min-h-[26rem] flex-col overflow-hidden rounded-3xl bg-surface-low"
      aria-label="Chat"
    >
      <header className="flex items-center gap-3 border-b border-surface-high py-2.5 pr-2 pl-4">
        <span
          aria-hidden
          className="grid size-10 place-items-center rounded-2xl bg-primary-container font-bold text-primary-container-foreground"
        >
          ?
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold">A DIU student</h1>
          <p className="truncate text-sm text-muted-foreground">
            {matchLine(state.match)}
          </p>
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label="More: report, block, leave"
            >
              <EllipsisVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={onReport}>
              <Flag />
              Report
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onBlock}>
              <Ban />
              Block
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onLeave}>
              <LogOut />
              Leave the chat
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">
        <p className="mx-auto w-fit rounded-full bg-surface px-3 py-1.5 text-center text-xs text-muted-foreground">
          You’re chatting with a DIU student. Be kind.
        </p>
        {state.lines.map((line) => (
          <div
            key={line.id}
            className={cn(
              "flex flex-col gap-1",
              line.mine ? "items-end" : "items-start",
            )}
          >
            <p
              className={cn(
                "max-w-[80%] rounded-3xl px-3.5 py-2 break-words whitespace-pre-wrap",
                line.mine
                  ? "rounded-br-md bg-primary text-primary-foreground"
                  : "rounded-bl-md bg-surface-high",
              )}
            >
              {line.text}
            </p>
            {line.hidden && (
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="size-3" aria-hidden />
                Contact details are hidden
              </p>
            )}
            {line === lastMine &&
              state.seenId !== null &&
              Number(state.seenId) >= Number(line.id) && (
                <p className="text-xs text-muted-foreground">Seen</p>
              )}
          </div>
        ))}
        {typing && <p className="text-sm text-muted-foreground">Typing…</p>}
        <div ref={end} />
      </div>

      <form
        onSubmit={submit}
        className="flex items-center gap-2 border-t border-surface-high p-2.5"
      >
        <Button
          type="button"
          variant={sure ? "default" : "secondary"}
          className="h-11 shrink-0 rounded-full px-4"
          onClick={() => (sure ? onNext() : setSure(true))}
        >
          {sure ? "Sure?" : "Next"}
        </Button>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Message</span>
          <input
            type="text"
            value={text}
            maxLength={CHAT_MESSAGE_MAX_LENGTH}
            placeholder="Message"
            autoComplete="off"
            autoFocus
            onChange={(event) => {
              setText(event.target.value);
              onTyping();
            }}
            className="h-11 w-full rounded-full bg-surface px-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
        <Button
          type="submit"
          size="icon"
          className="size-11 shrink-0 rounded-full"
          aria-label="Send"
          disabled={!text.trim()}
        >
          <SendHorizontal />
        </Button>
      </form>
    </section>
  );
}

// ── Ended ───────────────────────────────────────────────────────────────────

const ENDED: Record<Extract<ChatState, { phase: "ended" }>["reason"], string> =
  {
    you: "You left the chat.",
    them: "The other student left.",
    blocked: "You won’t be matched with them again.",
    banned: "The chat ended.",
    lost: "The connection was lost.",
  };

function Ended({
  state,
  courses,
  onAgain,
  onChange,
  onReport,
}: {
  state: Extract<ChatState, { phase: "ended" }>;
  courses: Data["courses"];
  onAgain: () => void;
  onChange: () => void;
  onReport: () => void;
}) {
  const reportable = state.chatId !== null && state.reason !== "blocked";
  const [canReport, setCanReport] = useState(reportable);
  useEffect(() => {
    if (!reportable) return;
    const timer = setTimeout(
      () => setCanReport(false),
      Math.max(0, state.endedAt + CHAT_REPORT_WINDOW_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [reportable, state.endedAt]);
  const courseId =
    state.find.mode === "course" ? String(state.find.courseId) : null;
  const course = courseId ? courses.find((c) => c.value === courseId) : null;

  return (
    <section className="flex min-h-[60dvh] flex-col justify-center gap-6">
      <div className="space-y-2 text-center">
        <h1 className="font-display-xl text-3xl">The chat has ended</h1>
        <p className="text-muted-foreground">
          {ENDED[state.reason]}{" "}
          {state.reason === "blocked"
            ? "If you reported them, admins will read the chat."
            : "Its messages are deleted in 10 minutes."}
        </p>
      </div>
      <div className="flex flex-col gap-2.5">
        <Button size="lg" onClick={onAgain}>
          {course
            ? `Find another ${course.name ?? course.label} student`
            : state.find.mode === "department"
              ? "Find another student in my department"
              : "Find another student"}
        </Button>
        <Button size="lg" variant="outline" onClick={onChange}>
          Change who to meet
        </Button>
      </div>
      {canReport && (
        <p className="rounded-2xl bg-surface px-4 py-3 text-sm text-muted-foreground">
          Something wrong in that chat? You can still{" "}
          <button type="button" className="underline" onClick={onReport}>
            report it
          </button>{" "}
          for 10 minutes.
        </p>
      )}
    </section>
  );
}

function Closed({ message, onBack }: { message: string; onBack: () => void }) {
  return (
    <section className="space-y-4 py-10">
      <Alert variant="warning">
        <AlertTitle>The chat closed</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
      </Alert>
      <Button variant="outline" onClick={onBack}>
        Back
      </Button>
    </section>
  );
}

// ── Report ──────────────────────────────────────────────────────────────────

function ReportDialog({
  open,
  onClose,
  onReport,
  busy,
}: {
  open: boolean;
  onClose: () => void;
  onReport: (reason: ChatReportReason) => void;
  busy: boolean;
}) {
  const [reason, setReason] = useState<ChatReportReason | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setReason(null);
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report this student</DialogTitle>
          <DialogDescription>
            The chat ends and its last 50 messages go to OurDIU’s admins. They
            can warn or ban the account. You won’t be matched again.
          </DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-2">
          <legend className="sr-only">Reason</legend>
          {CHAT_REPORT_REASONS.map((r) => (
            <label
              key={r}
              className={cn(
                "flex items-center gap-3 rounded-2xl px-3.5 py-3",
                reason === r
                  ? "bg-primary-container text-primary-container-foreground"
                  : "bg-surface",
              )}
            >
              <input
                type="radio"
                name="reason"
                className="size-5 accent-primary"
                checked={reason === r}
                onChange={() => setReason(r)}
              />
              {CHAT_REPORT_REASON_LABELS[r]}
            </label>
          ))}
        </fieldset>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={!reason || busy}
            onClick={() => {
              onReport(reason!);
              setReason(null);
            }}
          >
            Report and end
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
