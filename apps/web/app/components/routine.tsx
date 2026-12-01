import type {
  RoutineClass,
  RoutineDay,
  RoutineSection,
  RoutineSectionList,
} from "@ourdiu/shared";
import type { TodayPlan } from "~/lib/routine";
import {
  ROUTINE_DAY_NAMES,
  ROUTINE_DAYS,
  ROUTINE_SECTION_EXAMPLES,
  routineClockTime,
  routineGroupLabel,
  routineMinutes,
  routineTime,
  routineTimeRange,
} from "@ourdiu/shared/constants";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Star,
  Mail,
  MapPin,
  Phone,
  Search,
  UserRound,
  UsersRound,
} from "lucide-react";
import {
  createContext,
  useContext,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Link, useNavigate } from "react-router";
import { ExamShape } from "~/components/exam-badge";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import {
  attendingLabel,
  classState,
  dhakaNow,
  exactSection,
  matchSections,
  nextClass,
  routineHref,
  samePick,
  saveRoutine,
  sectionChoices,
  teacherHref,
  teacherName,
  type RoutineDepartmentSlug,
  type SavedRoutine,
  type RoutinePick,
  type SectionChoice,
  type ShownClass,
  weekDays,
} from "~/lib/routine";
import { cn } from "~/lib/utils";

// The Class Routine's pieces (docs/PLAN.md, decision 29), in the question bank's
// shapes: tonal tiles, filter chips, rows on a surface.

/**
 * The department the routine on the page is in, for links between sections and
 * teachers; none in an admin's preview of a draft, which links nowhere.
 */
const LinksTo = createContext<RoutineDepartmentSlug | null>(null);
export const RoutineLinks = LinksTo.Provider;

export const dayName = (day: RoutineDay) =>
  ROUTINE_DAY_NAMES[ROUTINE_DAYS.indexOf(day)]!;

/** A lab: one lab group's class, or a class in a lab room. */
export const isLab = (c: ShownClass) =>
  c.labGroup !== null || c.roomType === "lab";

type Now = ReturnType<typeof dhakaNow>;

/** The current minute, for `useSyncExternalStore`: it changes once a minute. */
const currentMinute = () => Math.floor(Date.now() / 60_000);
function subscribeToMinutes(onChange: () => void) {
  const timer = setInterval(onChange, 15_000);
  return () => clearInterval(timer);
}

/**
 * The day and time in Dhaka, once the page is in the browser: the server can't know
 * the visitor's "now" when the page is cached or rendered a minute earlier, so
 * "Now" and "Next" only appear after hydration. Updated every minute.
 */
export function useDhakaNow(serverMinute?: number) {
  const minute = useSyncExternalStore(
    subscribeToMinutes,
    currentMinute,
    // The server's minute when it rendered the page, so the first render here
    // matches it (no flash from "3 classes today" to "Done for today").
    () => serverMinute ?? null,
  );
  return useMemo(
    () => (minute === null ? null : dhakaNow(new Date(minute * 60_000))),
    [minute],
  );
}

function formatWait(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const Tag = ({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) => (
  <span
    className={cn(
      "rounded-md px-1.5 py-0.5 text-[0.6875rem] font-bold tracking-wide uppercase",
      className,
    )}
  >
    {children}
  </span>
);

/** A small fact in a week cell: a room, a teacher's initials, the sections. */
const Chip = ({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) => (
  <span
    title={title}
    className="max-w-full truncate rounded-md bg-background/70 px-1.5 py-0.5 text-[0.6875rem] font-semibold"
  >
    {children}
  </span>
);

function LabTag({ section, group }: { section: string; group: string | null }) {
  return (
    <Tag className="bg-exam-lab text-exam-lab-foreground">
      Lab{group ? ` · ${routineGroupLabel(section, group)}` : ""}
    </Tag>
  );
}

function Place({ c, className }: { c: ShownClass; className?: string }) {
  return (
    <span
      className={cn(
        "flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground",
        className,
      )}
    >
      {c.course.title && <span>{c.course.code}</span>}
      <span className="inline-flex items-center gap-1">
        <MapPin className="size-3.5" aria-hidden />
        <span className="sr-only">Room</span>
        {c.room}
      </span>
      {c.teacher && (
        <span
          className="inline-flex items-center gap-1"
          title={c.teacher.name ?? undefined}
        >
          <UserRound className="size-3.5" aria-hidden />
          <span className="sr-only">Teacher</span>
          {teacherName(c.teacher)}
        </span>
      )}
      {c.sections && (
        <span className="inline-flex items-center gap-1">
          <UsersRound className="size-3.5" aria-hidden />
          <span className="sr-only">Sections</span>
          {attendingLabel(c.sections)}
        </span>
      )}
    </span>
  );
}

const sameClass = (a: ShownClass, b: ShownClass) =>
  a.day === b.day &&
  a.start === b.start &&
  a.room === b.room &&
  a.course.code === b.course.code &&
  a.labGroup === b.labGroup;

const textLink =
  "font-semibold text-primary underline-offset-4 hover:underline";

/**
 * A class in full, opened from wherever it's shown (the week, a day, today): the
 * course's title, when and where, the teacher and how to reach them, and the
 * course's other classes in the week.
 */
export function ClassDialog({
  c,
  week,
  section,
  children,
}: {
  c: ShownClass;
  /** The week it's in, for the course's other classes. */
  week: ShownClass[];
  section: string;
  /** What opens it: one element, given the button's behaviour. */
  children: React.ReactNode;
}) {
  const department = useContext(LinksTo);
  const others = week.filter((o) => o.course.code === c.course.code);
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-6 overflow-y-auto">
        <DialogHeader className="gap-2 pr-8 text-left">
          {(c.course.title || isLab(c)) && (
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-muted-foreground">
              {c.course.title && c.course.code}
              {isLab(c) && <LabTag section={section} group={c.labGroup} />}
            </p>
          )}
          <DialogTitle className="font-expressive text-3xl leading-tight text-balance">
            {c.course.title ?? c.course.code}
          </DialogTitle>
          <DialogDescription className="text-base text-foreground tabular-nums">
            {dayName(c.day)}, {routineTimeRange(c.start, c.end)}
            <span className="mt-1 flex items-center gap-1.5 text-muted-foreground">
              <MapPin className="size-4" aria-hidden />
              <span className="sr-only">Room</span>
              {c.room}
            </span>
          </DialogDescription>
        </DialogHeader>

        {c.sections ? (
          <section aria-label="Sections" className="grid gap-2">
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {c.sections.length === 1 ? "Section" : "Sections"}
            </h3>
            <ul className="flex flex-wrap gap-2">
              {c.sections.map((s) => {
                const label = s.labGroup
                  ? routineGroupLabel(s.section, s.labGroup)
                  : s.section;
                return (
                  <li key={label}>
                    {department ? (
                      <Link
                        to={routineHref({
                          department,
                          section: s.section,
                          group: s.labGroup,
                        })}
                        className="flex h-10 items-center rounded-xl border border-input px-3.5 text-sm font-semibold transition-colors hover:state-layer"
                      >
                        {label}
                      </Link>
                    ) : (
                      <span className="flex h-10 items-center rounded-xl bg-surface px-3.5 text-sm font-semibold">
                        {label}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          <section aria-label="Teacher" className="grid gap-2">
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Teacher
            </h3>
            {c.teacher ? (
              <div className="grid gap-2 rounded-2xl bg-surface px-4 py-3.5">
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-bold">{teacherName(c.teacher)}</span>
                  {c.teacher.name && (
                    <span className="text-sm text-muted-foreground">
                      {c.teacher.initials}
                    </span>
                  )}
                </p>
                <TeacherContact t={c.teacher} />
                {!c.teacher.room && !c.teacher.email && !c.teacher.phone && (
                  <p className="text-sm text-muted-foreground">
                    No contact details yet.
                  </p>
                )}
                {department && (
                  <Link
                    to={teacherHref({
                      department,
                      teacher: c.teacher.initials,
                    })}
                    className={cn(
                      textLink,
                      "inline-flex items-center gap-1 text-sm",
                    )}
                  >
                    {teacherName(c.teacher)}’s routine
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                The routine doesn’t name one.
              </p>
            )}
          </section>
        )}

        {others.length > 1 && (
          <section aria-label="This week" className="grid gap-2">
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {c.course.code} this week · {others.length} classes
            </h3>
            <ul className="grid gap-1 text-sm tabular-nums">
              {others.map((o) => {
                const self = sameClass(o, c);
                return (
                  <li
                    key={`${o.day}-${o.start}-${o.labGroup}-${o.room}`}
                    aria-current={self ? "true" : undefined}
                    className={cn(
                      "grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 rounded-xl px-3 py-2",
                      self
                        ? "bg-primary-container text-primary-container-foreground"
                        : "bg-surface",
                    )}
                  >
                    <span className="font-bold">
                      {dayName(o.day).slice(0, 3)}
                    </span>
                    <span className="grid gap-0.5">
                      <span>
                        {routineTimeRange(o.start, o.end)}
                        {(o.labGroup || o.sections) && (
                          <span className="opacity-75">
                            {" "}
                            ·{" "}
                            {o.sections
                              ? attendingLabel(o.sections)
                              : routineGroupLabel(section, o.labGroup!)}
                          </span>
                        )}
                      </span>
                      <span className="text-xs opacity-75">
                        {[
                          o.room,
                          o.teacher?.initials !== c.teacher?.initials &&
                            o.teacher &&
                            teacherName(o.teacher),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Makes a section or a teacher's week the visitor's own, so /routine opens with it;
 * pressed again, forgets it.
 */
export function MyRoutineButton({
  pick,
  saved,
  words,
}: {
  pick: SavedRoutine;
  saved: SavedRoutine | null;
  /** What it says before and after: "Make it my section", "My section". */
  words: [string, string];
}) {
  const [mine, setMine] = useState(samePick(pick, saved));
  return (
    <Button
      variant="secondary"
      aria-pressed={mine}
      onClick={() => {
        saveRoutine(mine ? null : pick);
        setMine(!mine);
      }}
    >
      <Star className={cn(mine && "fill-current")} aria-hidden />
      {mine ? words[1] : words[0]}
    </Button>
  );
}

/**
 * One class: course, room and teacher (its time is beside it, in the day's time
 * rail); "Now" and "Next" on today's.
 */
export function ClassCard({
  c,
  week,
  section,
  state,
  minutesLeft,
}: {
  c: ShownClass;
  /** The week it's in: tapping the card opens the class in full. */
  week: ShownClass[];
  section: string;
  state?: "now" | "next" | "over" | null;
  /** Until it ends (now) or starts (next). */
  minutesLeft?: number;
}) {
  const wait =
    minutesLeft === undefined
      ? null
      : state === "now"
        ? `${minutesLeft} min left`
        : state === "next"
          ? `in ${formatWait(minutesLeft)}`
          : null;
  return (
    <article
      className={cn(
        "relative grid min-w-0 gap-1.5 rounded-2xl bg-surface px-4 py-3.5 transition-colors has-[button:focus-visible]:ring-2 has-[button:focus-visible]:ring-ring has-[button:hover]:state-layer sm:px-5",
        state === "now" &&
          "bg-primary-container text-primary-container-foreground",
        state === "over" && "opacity-55",
      )}
    >
      {(state || isLab(c)) && (
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold tabular-nums">
          {state === "now" && (
            <Tag className="bg-primary text-primary-foreground">Now</Tag>
          )}
          {state === "next" && (
            <Tag className="bg-surface-highest text-foreground">Next</Tag>
          )}
          {state === "over" && (
            <Tag className="bg-surface-highest text-muted-foreground">Over</Tag>
          )}
          {wait && <span>{wait}</span>}
          {isLab(c) && <LabTag section={section} group={c.labGroup} />}
        </div>
      )}
      <h3 className="flex items-start gap-2 text-base leading-snug font-bold sm:text-lg">
        <ClassDialog c={c} week={week} section={section}>
          <button
            type="button"
            className="min-w-0 text-left after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none"
          >
            {c.course.title ?? c.course.code}
            <span className="sr-only">
              , {routineTimeRange(c.start, c.end)}
            </span>
          </button>
        </ClassDialog>
        <ChevronRight
          className="mt-0.5 ml-auto size-4 shrink-0 opacity-60"
          aria-hidden
        />
      </h3>
      <Place
        c={c}
        className={cn(state === "now" && "text-inherit opacity-85")}
      />
    </article>
  );
}

/** "1 h 30 min" for a break between classes. */
const breakLength = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : formatWait(minutes);

/**
 * A day's classes down a time rail (each class's start and end beside its card),
 * with the breaks between them; "Now" and "Next" when the day is today.
 */
export function DayClasses({
  classes,
  week,
  section,
  now,
  className,
}: {
  classes: ShownClass[];
  /** The whole week, for a class's details. */
  week: ShownClass[];
  section: string;
  now: Now | null;
  className?: string;
}) {
  const nextIndex = now
    ? classes.findIndex((c) => classState(c, now) === "later")
    : -1;
  // The break before each class: from the latest end so far to its start.
  // Classes at the same time (both lab groups, a retake's courses) leave none.
  const breakFrom = classes.map((_, i) =>
    i === 0
      ? -1
      : Math.max(...classes.slice(0, i).map((c) => routineMinutes(c.end))),
  );
  return (
    <ol className={cn("grid gap-2", className)}>
      {classes.flatMap((c, i) => {
        const start = routineMinutes(c.start);
        const from = breakFrom[i]!;
        const gap = from < 0 ? 0 : start - from;
        const s = now ? classState(c, now) : null;
        const state =
          s === "now"
            ? "now"
            : s === "over"
              ? "over"
              : i === nextIndex
                ? "next"
                : null;
        const minutesLeft =
          now && state === "now"
            ? routineMinutes(c.end) - now.minutes
            : now && state === "next"
              ? start - now.minutes
              : undefined;
        const key = `${c.day}-${c.start}-${c.course.code}-${c.labGroup}-${c.room}`;
        return [
          gap > 0 && (
            <li
              key={`${key}-break`}
              className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-2.5 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-3"
            >
              <p className="col-start-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-2xl border border-dashed border-input px-4 py-2.5 text-sm text-muted-foreground tabular-nums sm:px-5">
                <Coffee className="size-4 shrink-0" aria-hidden />
                <span>
                  Break,{" "}
                  {routineTimeRange(routineTime(from), routineTime(start))}
                </span>
                <span className="ml-auto font-semibold">
                  {breakLength(gap)}
                </span>
              </p>
            </li>
          ),
          <li
            key={key}
            className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-2.5 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-3"
          >
            <p
              aria-hidden
              className="flex flex-col items-end py-3.5 text-right text-xs tabular-nums sm:text-[0.8125rem]"
            >
              <span className="font-bold">{routineClockTime(c.start)}</span>
              <span className="my-1.5 w-0.5 flex-1 rounded-full bg-surface-highest" />
              <span className="text-muted-foreground">
                {routineClockTime(c.end)}
              </span>
            </p>
            <ClassCard
              c={c}
              week={week}
              section={section}
              state={state}
              minutesLeft={minutesLeft}
            />
          </li>,
        ];
      })}
    </ol>
  );
}

/**
 * The one thing to know right now, as a tile in the space's colour: the class
 * you're in or the next one today (from `todayPlan`), else "Done for today" or
 * "No classes today". What comes after is the list under it, never repeated here.
 */
export function TodayCard({
  plan,
  classes,
  section,
  now,
}: {
  plan: TodayPlan;
  /** The whole week, for the class's details. */
  classes: ShownClass[];
  section: string;
  now: Now | null;
}) {
  const { focus, over } = plan;
  const eyebrow =
    focus && now
      ? focus.state === "now"
        ? `Now · until ${routineClockTime(focus.c.end)}`
        : `Next · in ${formatWait(routineMinutes(focus.c.start) - now.minutes)}`
      : null;
  const headline = focus
    ? (focus.c.course.title ?? focus.c.course.code)
    : over === "done"
      ? "Done for today"
      : over === "off"
        ? "No classes today"
        : // Before the clock is known (hydrating): the day's outline.
          `${plan.list?.classes.length ?? "No"} class${plan.list?.classes.length === 1 ? "" : "es"} today`;

  return (
    <section
      aria-label="Today"
      className="relative min-h-40 overflow-hidden rounded-[1.75rem] bg-primary-container p-6 text-primary-container-foreground sm:p-7"
    >
      <ExamShape
        kind="midterm"
        colored={false}
        className="absolute -right-10 -bottom-14 size-52 rotate-12 text-primary/15"
      />
      <div className="relative space-y-3">
        {eyebrow && (
          <p className="text-sm font-semibold tabular-nums opacity-85">
            {eyebrow}
          </p>
        )}
        <h2 className="font-expressive text-3xl text-balance sm:text-4xl">
          {focus ? (
            <ClassDialog c={focus.c} week={classes} section={section}>
              <button
                type="button"
                className="text-left underline decoration-current/30 decoration-2 underline-offset-[0.2em] transition-colors hover:decoration-current focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {headline}
              </button>
            </ClassDialog>
          ) : (
            headline
          )}
        </h2>
        {focus && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-semibold tabular-nums">
              {focus.state === "now" && now
                ? `${routineMinutes(focus.c.end) - now.minutes} min left`
                : routineTimeRange(focus.c.start, focus.c.end)}
            </span>
            {isLab(focus.c) && (
              <LabTag section={section} group={focus.c.labGroup} />
            )}
            <Place c={focus.c} className="text-inherit opacity-85" />
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * The lab groups as filter chips, like the course page's exam types: the whole
 * section, or one group (its own labs and the section's classes).
 */
export function GroupChips({
  routine,
  pick,
}: {
  routine: RoutineSection;
  pick: RoutinePick;
}) {
  const chips = [
    { group: null, label: "Both groups" },
    ...routine.labGroups.map((g) => ({
      group: g,
      label: routineGroupLabel(routine.section, g),
    })),
  ];
  return (
    <nav
      aria-label="Lab group"
      className="-mx-4 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
    >
      {chips.map((chip) => {
        const on = chip.group === pick.group;
        return (
          <Link
            key={chip.label}
            to={routineHref({ ...pick, group: chip.group })}
            replace
            preventScrollReset
            aria-current={on ? "true" : undefined}
            className={cn(
              "flex h-10 shrink-0 items-center rounded-xl border px-3.5 text-sm font-semibold transition-colors",
              on
                ? "border-primary-container bg-primary-container text-primary-container-foreground"
                : "border-input hover:state-layer",
            )}
          >
            {chip.label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * The week as the printed routine has it: days down, time slots across, labs over
 * two slots. Today's row and the class on now stand out.
 */
export function WeekGrid({
  classes,
  section,
  slots,
  days,
  today,
  now,
}: {
  classes: ShownClass[];
  section: string;
  /** The routine's time slots, in order. */
  slots: { start: string; end: string }[];
  days: RoutineDay[];
  today: RoutineDay | null;
  now: Now | null;
}) {
  const column = (time: string) => slots.findIndex((s) => s.start === time) + 2;
  const span = (c: ShownClass) =>
    slots.findIndex((s) => s.end === c.end) -
    slots.findIndex((s) => s.start === c.start) +
    1;
  // Classes at the same time (a retake section's courses, both lab groups) go
  // in lanes, one grid row each, so none hides another.
  const layout: {
    day: RoutineDay;
    firstRow: number;
    lanes: number;
    placed: { c: ShownClass; lane: number }[];
  }[] = [];
  let nextRow = 2;
  for (const day of days) {
    const ends: number[] = [];
    const placed: { c: ShownClass; lane: number }[] = [];
    for (const c of classes) {
      if (c.day !== day) continue;
      const start = routineMinutes(c.start);
      let lane = ends.findIndex((end) => end <= start);
      if (lane === -1) lane = ends.push(0) - 1;
      ends[lane] = routineMinutes(c.end);
      placed.push({ c, lane });
    }
    const lanes = Math.max(1, ends.length);
    layout.push({ day, firstRow: nextRow, lanes, placed });
    nextRow += lanes;
  }

  return (
    <div className="overflow-x-auto rounded-[1.75rem] bg-surface">
      <div
        className="grid min-w-[52rem]"
        style={{
          gridTemplateColumns: `6rem repeat(${slots.length}, minmax(7.5rem, 1fr))`,
        }}
        role="table"
        aria-label="The week"
      >
        <div role="row" className="contents">
          <div
            role="columnheader"
            className="bg-surface-high px-4 py-3 text-xs font-semibold text-muted-foreground"
          >
            Day
          </div>
          {slots.map((s) => (
            <div
              key={s.start}
              role="columnheader"
              className="bg-surface-high px-3 py-3 text-xs font-semibold text-muted-foreground tabular-nums"
            >
              {routineClockTime(s.start).replace(/ [ap]m$/, "")}–
              {routineClockTime(s.end).replace(/ [ap]m$/, "")}
            </div>
          ))}
        </div>
        {layout.map(({ day, firstRow, lanes, placed }) => {
          const isToday = day === today;
          const rows = `${firstRow} / span ${lanes}`;
          return (
            <div key={day} role="row" className="contents">
              <div
                role="rowheader"
                style={{ gridRow: rows }}
                className={cn(
                  "flex flex-col justify-center border-t border-surface-highest px-4 py-3 text-sm font-bold",
                  isToday && "bg-primary-container/40 text-primary",
                )}
              >
                {dayName(day).slice(0, 3)}
                {isToday && <span className="text-xs font-medium">Today</span>}
              </div>
              {placed.length === 0 ? (
                <div
                  role="cell"
                  style={{ gridRow: rows, gridColumn: `2 / -1` }}
                  className={cn(
                    "flex items-center border-t border-surface-highest px-3 text-sm text-muted-foreground",
                    isToday && "bg-primary-container/40",
                  )}
                >
                  No classes
                </div>
              ) : (
                <>
                  {slots.map((s, i) => (
                    <div
                      key={s.start}
                      aria-hidden
                      style={{ gridRow: rows, gridColumn: i + 2 }}
                      className={cn(
                        "min-h-20 border-t border-surface-highest",
                        isToday && "bg-primary-container/40",
                      )}
                    />
                  ))}
                  {placed.map(({ c, lane }) => {
                    const on = now !== null && classState(c, now) === "now";
                    return (
                      <div
                        key={`${c.start}-${c.course.code}-${c.labGroup}-${c.room}`}
                        role="cell"
                        style={{
                          gridRow: firstRow + lane,
                          gridColumn: `${column(c.start)} / span ${span(c)}`,
                        }}
                        className="flex min-w-0 p-1.5"
                      >
                        <ClassDialog c={c} week={classes} section={section}>
                          <button
                            type="button"
                            className={cn(
                              "grid w-full min-w-0 content-start gap-0.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors hover:state-layer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                              isLab(c)
                                ? "bg-exam-lab text-exam-lab-foreground"
                                : "bg-surface-highest",
                              on &&
                                "ring-2 ring-primary ring-offset-2 ring-offset-surface",
                            )}
                          >
                            <span className="flex items-center justify-between gap-1.5">
                              <b className="truncate text-[0.8125rem]">
                                {c.course.code}
                                {c.labGroup ? ` · ${c.labGroup}` : ""}
                              </b>
                              {on && (
                                <Tag className="shrink-0 bg-primary px-1.5 py-0 text-[0.625rem] text-primary-foreground">
                                  Now
                                </Tag>
                              )}
                            </span>
                            {c.course.title && (
                              <span className="line-clamp-2 leading-snug opacity-80">
                                {c.course.title}
                              </span>
                            )}
                            <span className="mt-1 flex flex-wrap gap-1">
                              <Chip>
                                <span className="sr-only">Room </span>
                                {c.room}
                              </Chip>
                              {c.teacher && (
                                <Chip title={c.teacher.name ?? undefined}>
                                  <span className="sr-only">Teacher </span>
                                  {c.teacher.initials}
                                </Chip>
                              )}
                              {c.sections && (
                                <Chip>{attendingLabel(c.sections)}</Chip>
                              )}
                            </span>
                          </button>
                        </ClassDialog>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Day tabs (Sat–Thu, with this week's dates) over the chosen day's classes; today first. */
export function DayTabs({
  classes,
  days,
  dates,
  section,
  today,
  now,
}: {
  classes: ShownClass[];
  days: RoutineDay[];
  /** Each day's date this week; none for a version not live (an admin's preview). */
  dates: Record<RoutineDay, number> | null;
  section: string;
  today: RoutineDay | null;
  now: Now | null;
}) {
  const [picked, setPicked] = useState<RoutineDay | null>(null);
  // Today while it has a class to come; once they're over (or on a day off), the
  // day of the next one. Today keeps its ring either way.
  const upcoming = now ? nextClass(classes, now) : null;
  const todayLeft =
    !!now &&
    classes.some((c) => c.day === now.day && classState(c, now) !== "over");
  const opening =
    today && (todayLeft || !upcoming) ? today : (upcoming?.c.day ?? today);
  const day = picked ?? opening ?? days[0]!;
  const onDay = classes.filter((c) => c.day === day);
  return (
    <div className="grid gap-3">
      <div role="tablist" aria-label="Day" className="flex gap-1.5">
        {days.map((d) => {
          const has = classes.some((c) => c.day === d);
          const on = d === day;
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={on}
              aria-label={`${dayName(d)}${d === today ? " (today)" : ""}${has ? "" : ", no classes"}`}
              onClick={() => setPicked(d)}
              className={cn(
                "grid flex-1 justify-items-center gap-0.5 rounded-2xl bg-surface py-2 text-xs text-muted-foreground transition-colors hover:state-layer",
                on && "bg-primary text-primary-foreground hover:bg-primary",
                !on && d === today && "ring-2 ring-primary ring-inset",
              )}
            >
              <span>{dayName(d).slice(0, 3)}</span>
              {dates && (
                <span
                  className={cn(
                    "font-expressive text-lg tabular-nums",
                    !on && "text-foreground",
                  )}
                  suppressHydrationWarning
                >
                  {dates[d]}
                </span>
              )}
              <span
                aria-hidden
                className={cn(
                  "size-1.5 rounded-full bg-current",
                  !has && "opacity-0",
                )}
              />
            </button>
          );
        })}
      </div>
      <div role="tabpanel" aria-label={dayName(day)}>
        {onDay.length ? (
          <DayClasses
            classes={onDay}
            week={classes}
            section={section}
            now={day === today ? now : null}
          />
        ) : (
          <NoClasses day={day} classes={classes} />
        )}
      </div>
    </div>
  );
}

/** A day off, and the first class after it. */
function NoClasses({
  day,
  classes,
}: {
  day: RoutineDay;
  classes: ShownClass[];
}) {
  // The first class after the end of that day.
  const after = nextClass(classes, { day, minutes: 24 * 60 });
  return (
    <p className="grid gap-1 rounded-3xl bg-surface px-5 py-6 text-muted-foreground sm:px-6">
      <span className="text-lg font-bold text-foreground">
        No classes on {dayName(day)}.
      </span>
      {after ? (
        <span className="tabular-nums">
          Next: {dayName(after.c.day)}, {routineClockTime(after.c.start)},{" "}
          {after.c.course.title ?? after.c.course.code}
        </span>
      ) : (
        "Enjoy the day off."
      )}
    </p>
  );
}

/**
 * The week on a phone: each day's classes as short rows (time, course, room,
 * teacher), a tap from the class in full.
 */
export function WeekList({
  classes,
  section,
  days,
  dates,
  today,
  now,
}: {
  classes: ShownClass[];
  section: string;
  days: RoutineDay[];
  dates: Record<RoutineDay, number> | null;
  today: RoutineDay | null;
  now: Now | null;
}) {
  return (
    <ol
      aria-label="The week"
      className="overflow-hidden rounded-3xl bg-surface"
    >
      {days.map((day) => {
        const isToday = day === today;
        const onDay = classes.filter((c) => c.day === day);
        return (
          <li
            key={day}
            className={cn(
              "grid grid-cols-[2.75rem_minmax(0,1fr)] gap-2 border-t border-surface-highest p-2 pl-3 first:border-t-0",
              isToday && "bg-primary-container/40",
            )}
          >
            <p className="grid content-start pt-1.5 text-sm leading-tight">
              {isToday && (
                <span className="text-[0.625rem] font-bold tracking-wide text-primary uppercase">
                  Today
                </span>
              )}
              <span className="font-bold">{dayName(day).slice(0, 3)}</span>
              {dates && (
                <span
                  className="text-xs text-muted-foreground tabular-nums"
                  suppressHydrationWarning
                >
                  {dates[day]}
                </span>
              )}
            </p>
            {onDay.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">No classes</p>
            ) : (
              <ul className="grid gap-1">
                {onDay.map((c) => {
                  const on = now !== null && classState(c, now) === "now";
                  return (
                    <li
                      key={`${c.start}-${c.course.code}-${c.labGroup}-${c.room}`}
                    >
                      <ClassDialog c={c} week={classes} section={section}>
                        <button
                          type="button"
                          className={cn(
                            "grid w-full grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-2 rounded-xl border-2 border-transparent px-2.5 py-2 text-left text-sm transition-colors hover:state-layer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                            isLab(c)
                              ? "bg-exam-lab text-exam-lab-foreground"
                              : "bg-surface-highest",
                            on && "border-primary",
                          )}
                        >
                          <span className="font-semibold tabular-nums opacity-80">
                            {routineClockTime(c.start).replace(/ [ap]m$/, "")}
                          </span>
                          <span className="grid min-w-0 leading-tight">
                            <b className="truncate">
                              {c.course.code}
                              {c.labGroup ? ` · ${c.labGroup}` : ""}
                            </b>
                            <span className="truncate text-xs opacity-80">
                              {c.sections?.length
                                ? `${attendingLabel(c.sections)} · ${c.room}`
                                : c.room}
                              {on && " · now"}
                            </span>
                            <span className="sr-only">
                              {c.course.title},{" "}
                              {routineTimeRange(c.start, c.end)}
                            </span>
                          </span>
                          {c.teacher && (
                            <span
                              className="text-xs font-semibold opacity-80"
                              title={c.teacher.name ?? undefined}
                            >
                              {c.teacher.initials}
                            </span>
                          )}
                        </button>
                      </ClassDialog>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Each media query's subscription, made once so React doesn't redo it every render. */
const mediaSubscriptions = new Map<
  string,
  (onChange: () => void) => () => void
>();
function subscribeToMedia(query: string) {
  let subscribe = mediaSubscriptions.get(query);
  if (!subscribe) {
    subscribe = (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    };
    mediaSubscriptions.set(query, subscribe);
  }
  return subscribe;
}

/** Whether the screen is at least `minWidth` wide; null while rendering on the server. */
function useWideScreen(minWidth: string) {
  const query = `(min-width: ${minWidth})`;
  return useSyncExternalStore(
    subscribeToMedia(query),
    () => window.matchMedia(query).matches,
    () => null,
  );
}

const VIEW_ON = "bg-background text-foreground shadow-sm";

/**
 * A section's or teacher's week, a day at a time (Day: the day's classes down a
 * time rail) or whole (Week: the grid on wide screens, a list on phones). It
 * opens on the week where the grid fits and on the day elsewhere; until the
 * page is in the browser, CSS picks.
 */
export function RoutineWeek({
  classes,
  section,
  slots,
  dates,
  today,
  now,
  label = "The week",
  dayKey,
}: {
  classes: ShownClass[];
  section: string;
  slots: { start: string; end: string }[];
  dates: Record<RoutineDay, number> | null;
  /** Today, if it's a day of this routine's week. */
  today: RoutineDay | null;
  now: Now | null;
  label?: string;
  /**
   * Which week it is (a section or lab group, a teacher): a new one opens on its
   * own day again, while Day or Week stays as picked.
   */
  dayKey?: string;
}) {
  const days = weekDays(classes);
  // A routine with many slots (EEE's nine hours) needs a wider screen for its grid.
  const wide = slots.length > 6;
  const wideScreen = useWideScreen(wide ? "80rem" : "48rem");
  const [picked, setPicked] = useState<"day" | "week" | null>(null);
  const view =
    picked ?? (wideScreen === null ? null : wideScreen ? "week" : "day");
  // Until a view is known: the week where its grid fits, else the day.
  const shownWhen = (v: "day" | "week") =>
    view === null
      ? v === "week"
        ? wide
          ? "max-xl:hidden"
          : "max-md:hidden"
        : wide
          ? "xl:hidden"
          : "md:hidden"
      : view === v
        ? ""
        : "hidden";
  const onWhen = (v: "day" | "week") =>
    view === null
      ? v === "week"
        ? wide
          ? "xl:bg-background xl:text-foreground xl:shadow-sm"
          : "md:bg-background md:text-foreground md:shadow-sm"
        : wide
          ? "max-xl:bg-background max-xl:text-foreground max-xl:shadow-sm"
          : "max-md:bg-background max-md:text-foreground max-md:shadow-sm"
      : view === v
        ? VIEW_ON
        : "";
  return (
    <section aria-label={label} className="grid gap-4">
      <div
        role="group"
        aria-label="Show"
        className="flex w-full rounded-full bg-surface p-1 sm:w-fit"
      >
        {(["day", "week"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === null ? undefined : view === v}
            onClick={() => setPicked(v)}
            className={cn(
              "h-10 flex-1 rounded-full px-6 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground sm:flex-none",
              onWhen(v),
            )}
          >
            {v === "day" ? "Day" : "Week"}
          </button>
        ))}
      </div>
      {/* Once the view is known, only its panel; before, CSS picks between both. */}
      {view !== "week" && (
        <div className={cn("max-w-3xl", shownWhen("day"))}>
          <DayTabs
            key={dayKey}
            classes={classes}
            days={days}
            dates={dates}
            section={section}
            today={today}
            now={now}
          />
        </div>
      )}
      {view !== "day" && (
        <div className={shownWhen("week")}>
          {wideScreen !== false && (
            <div className={wide ? "max-xl:hidden" : "max-md:hidden"}>
              <WeekGrid
                classes={classes}
                section={section}
                slots={slots}
                days={days}
                today={today}
                now={now}
              />
            </div>
          )}
          {wideScreen !== true && (
            <div className={wide ? "xl:hidden" : "md:hidden"}>
              <WeekList
                classes={classes}
                section={section}
                days={days}
                dates={dates}
                today={today}
                now={now}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** The teachers of a section's classes, each with the courses they teach it. */
function sectionTeachers(classes: ShownClass[], section: string) {
  const byInitials = new Map<
    string,
    {
      teacher: NonNullable<RoutineClass["teacher"]>;
      courses: Map<
        string,
        { code: string; title: string | null; groups: Set<string | null> }
      >;
    }
  >();
  for (const c of classes) {
    if (!c.teacher) continue;
    const entry = byInitials.get(c.teacher.initials) ?? {
      teacher: c.teacher,
      courses: new Map(),
    };
    byInitials.set(c.teacher.initials, entry);
    const course = entry.courses.get(c.course.code) ?? {
      code: c.course.code,
      title: c.course.title,
      groups: new Set(),
    };
    entry.courses.set(c.course.code, course);
    course.groups.add(c.labGroup);
  }
  return [...byInitials.values()].map(({ teacher, courses }) => ({
    teacher,
    courses: [...courses.values()].map((course) => {
      const [only] = course.groups;
      return {
        code: course.code,
        title: course.title,
        // Only one lab group's labs: "67_B1 lab".
        group:
          course.groups.size === 1 && only
            ? routineGroupLabel(section, only)
            : null,
      };
    }),
  }));
}

/**
 * A section's teachers as chips: each opens who they are, what they teach the
 * section and how to reach them.
 */
export function TeacherChips({
  classes,
  section,
}: {
  classes: ShownClass[];
  section: string;
}) {
  const department = useContext(LinksTo);
  const teachers = sectionTeachers(classes, section);
  if (teachers.length === 0) return null;
  return (
    <section aria-label="Teachers">
      <ul className="-mx-4 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {teachers.map(({ teacher: t, courses }) => (
          <li key={t.initials} className="shrink-0">
            <Dialog>
              <DialogTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "flex h-12 items-center gap-2.5 rounded-full border border-input py-1 pr-4 text-left transition-colors hover:state-layer",
                    t.name ? "pl-1" : "pl-4",
                  )}
                >
                  {/* Initials beside a name; alone, they're the name. */}
                  {t.name && (
                    <span
                      aria-hidden
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-[0.625rem] font-bold text-primary-foreground"
                    >
                      {t.initials.slice(0, 5)}
                    </span>
                  )}
                  <span className="grid leading-tight">
                    <span className="max-w-56 truncate text-sm font-semibold">
                      {teacherName(t)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {courses.map((c) => c.code).join(", ")}
                    </span>
                  </span>
                </button>
              </DialogTrigger>
              <DialogContent className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto">
                <DialogHeader className="gap-2 pr-8 text-left">
                  <DialogTitle className="font-expressive text-3xl leading-tight text-balance">
                    {teacherName(t)}
                  </DialogTitle>
                  <DialogDescription>
                    {t.name ? `${t.initials} · ` : ""}teaches {section}
                  </DialogDescription>
                </DialogHeader>
                <ul className="grid gap-1.5">
                  {courses.map((c) => (
                    <li
                      key={c.code}
                      className="grid rounded-2xl bg-surface px-4 py-3"
                    >
                      <span className="font-semibold">{c.title ?? c.code}</span>
                      <span className="text-sm text-muted-foreground">
                        {[c.title ? c.code : null, c.group && `${c.group} lab`]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="grid gap-2 text-sm">
                  <TeacherContact t={t} className="gap-x-4 gap-y-2 text-sm" />
                  {!t.room && !t.email && !t.phone && (
                    <p className="text-muted-foreground">
                      No contact details yet.
                    </p>
                  )}
                </div>
                {department && (
                  <Link
                    to={teacherHref({ department, teacher: t.initials })}
                    className={buttonVariants({ variant: "secondary" })}
                  >
                    {teacherName(t)}’s routine
                    <ArrowRight aria-hidden />
                  </Link>
                )}
              </DialogContent>
            </Dialog>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The search for another section, on a section's page: its suggestions load when
 * it's first used (the department's sections, from `/routine/<dept>/section-index`).
 * If they can't load, Enter still opens what was typed.
 */
export function AnotherSection({
  department,
}: {
  department: RoutineDepartmentSlug;
}) {
  const [list, setList] = useState<
    | { status: "idle" | "loading" | "failed" }
    | { status: "loaded"; choices: SectionChoice[] }
  >({ status: "idle" });
  async function load() {
    setList({ status: "loading" });
    try {
      const res = await fetch(`/routine/${department}/section-index`);
      const body = res.ok
        ? ((await res.json()) as {
            sections: RoutineSectionList["sections"] | null;
          })
        : null;
      setList(
        body?.sections
          ? { status: "loaded", choices: sectionChoices(body.sections) }
          : { status: "failed" },
      );
    } catch {
      // Offline, say: the search opens what was typed.
      setList({ status: "failed" });
    }
  }
  return (
    <SectionSearch
      department={department}
      choices={list.status === "loaded" ? list.choices : null}
      unavailable={list.status === "failed"}
      size="sm"
      onFocus={() => {
        // Once, or again after a failure.
        if (list.status === "idle" || list.status === "failed") void load();
      }}
      lead={
        <Link
          to={`/routine/${department}`}
          aria-label={`Every ${department.toUpperCase()} section`}
          className="flex h-9 shrink-0 items-center gap-0.5 rounded-full bg-background pr-3 pl-2 text-sm font-semibold transition-colors hover:state-layer"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {department.toUpperCase()}
        </Link>
      }
    />
  );
}

/**
 * The section search: suggestions as you type ("67b" finds 67_B and its lab groups,
 * "12b" EEE's 1-2 B);
 * Enter opens the exact match, else the first suggestion.
 */
export function SectionSearch({
  department,
  choices,
  autoFocus,
  size = "default",
  lead,
  onFocus,
  unavailable,
}: {
  department: RoutineDepartmentSlug;
  /** The sections to suggest; null while they load. */
  choices: SectionChoice[] | null;
  autoFocus?: boolean;
  /**
   * "lg": the home's search, with a Search button, like the question bank's;
   * "sm": a section page's search for another section.
   */
  size?: "default" | "lg" | "sm";
  /** Before the box, inside its pill: a section page's way back to the list. */
  lead?: React.ReactNode;
  onFocus?: () => void;
  /** The sections couldn't load: Enter opens what was typed. */
  unavailable?: boolean;
}) {
  const navigate = useNavigate();
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const matches = matchSections(choices ?? [], query).map((c) => ({
    key: c.label,
    href: routineHref({ department, section: c.section, group: c.group }),
    label: c.label,
    note: c.group ? `Lab group ${c.group} of ${c.section}` : null,
  }));
  const example = ROUTINE_SECTION_EXAMPLES[department];
  const hint =
    size === "sm"
      ? `Another section, e.g. ${example.section}`
      : `Your section, e.g. ${example.section} or ${example.group}`;

  return (
    <form
      role="search"
      className="relative"
      onSubmit={(event) => {
        event.preventDefault();
        const typed = query.trim();
        if (!typed) return;
        // Before the suggestions load, the section page finds what was typed.
        if (!choices) {
          navigate(`/routine/${department}/${encodeURIComponent(typed)}`);
          return;
        }
        const section = exactSection(choices, typed);
        const href = section
          ? routineHref({ department, ...section })
          : (matches[active] ?? matches[0])?.href;
        if (href) navigate(href);
      }}
    >
      <label htmlFor={`${id}-input`} className="sr-only">
        {hint}
      </label>
      <div
        className={cn(
          "flex items-center gap-3 rounded-full bg-surface pl-5 focus-within:ring-[3px] focus-within:ring-ring/50",
          size === "lg" && "h-16 pr-2 pl-6",
          size === "default" && "h-14 pr-5",
          size === "sm" && "h-12 gap-2 pr-4 pl-1.5",
        )}
      >
        {lead}
        <Search
          className={cn(
            "shrink-0 text-muted-foreground",
            size === "sm" ? "size-4" : "size-5",
          )}
          aria-hidden
        />
        <input
          id={`${id}-input`}
          type="search"
          role="combobox"
          aria-expanded={query.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={matches.length ? `${id}-${active}` : undefined}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          autoFocus={autoFocus}
          onFocus={onFocus}
          // On a section page the label gives the example: a phone cuts it.
          placeholder={size === "sm" ? "Another section" : hint}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((a) => Math.min(a + 1, matches.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (event.key === "Escape") {
              setQuery("");
            }
          }}
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground",
            size !== "sm" && "sm:text-lg",
          )}
        />
        {size === "lg" && (
          <button
            type="submit"
            className={cn(buttonVariants(), "h-12 px-6 max-sm:hidden")}
          >
            Open
          </button>
        )}
      </div>
      {query && (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Sections"
          className="absolute inset-x-0 top-full z-20 mt-2 grid max-h-80 overflow-y-auto rounded-3xl bg-popover p-1.5 text-left shadow-lg"
        >
          {!choices ? (
            <li className="px-4 py-3 text-sm text-muted-foreground">
              {unavailable
                ? `Couldn’t load the sections. Press Enter to open ${query.trim()}.`
                : "Finding sections…"}
            </li>
          ) : matches.length === 0 ? (
            <li className="px-4 py-3 text-sm text-muted-foreground">
              No section matches “{query}”. Sections look like {example.section}
              ; lab groups like {example.group}.
            </li>
          ) : (
            matches.map((m, i) => (
              <li
                key={m.key}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
              >
                <Link
                  to={m.href}
                  className={cn(
                    "flex items-baseline justify-between gap-3 rounded-2xl px-4 py-2.5 hover:state-layer",
                    i === active && "state-layer",
                  )}
                >
                  <span className="min-w-0 font-semibold">{m.label}</span>
                  <span className="min-w-0 truncate text-right text-xs text-muted-foreground">
                    {m.note}
                  </span>
                </Link>
              </li>
            ))
          )}
        </ul>
      )}
    </form>
  );
}

/** How to reach a teacher, where it's known: the room where they sit, email, phone. */
export function TeacherContact({
  t,
  className,
}: {
  t: NonNullable<RoutineClass["teacher"]>;
  className?: string;
}) {
  if (!t.room && !t.email && !t.phone) return null;
  return (
    <span className={cn("flex flex-wrap gap-x-3 gap-y-1 text-xs", className)}>
      {t.room && (
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <MapPin className="size-3.5" aria-hidden />
          Sits in {t.room}
        </span>
      )}
      {t.email && (
        <a
          href={`mailto:${t.email}`}
          className="inline-flex min-w-0 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
        >
          <Mail className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{t.email}</span>
        </a>
      )}
      {t.phone && (
        <a
          href={`tel:${t.phone.replace(/[\s-]/g, "")}`}
          className="inline-flex items-center gap-1 font-medium text-primary tabular-nums underline-offset-4 hover:underline"
        >
          <Phone className="size-3.5" aria-hidden />
          {t.phone}
        </a>
      )}
    </span>
  );
}

/**
 * A teacher's courses, each with the sections taking it (linking to their weeks).
 */
export function TeacherCourseList({ classes }: { classes: ShownClass[] }) {
  const department = useContext(LinksTo);
  const courses = [
    ...new Map(classes.map((c) => [c.course.code, c.course])).values(),
  ].map((course) => {
    const of = classes.filter((c) => c.course.code === course.code);
    const sections = [
      ...new Map(
        of.flatMap((c) =>
          (c.sections ?? []).map(
            (s) => [`${s.section}|${s.labGroup}`, s] as const,
          ),
        ),
      ).values(),
    ].sort(
      (a, b) =>
        a.section.localeCompare(b.section, "en", { numeric: true }) ||
        (a.labGroup ?? "").localeCompare(b.labGroup ?? "", "en", {
          numeric: true,
        }),
    );
    return { ...course, sections };
  });
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {courses.map((c) => (
        <li
          key={c.code}
          className="grid content-start gap-3 rounded-2xl bg-surface px-4 py-4"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0">
              <span className="block leading-snug font-semibold">
                {c.title ?? c.code}
              </span>
              {c.title && (
                <span className="block text-xs text-muted-foreground">
                  {c.code}
                </span>
              )}
            </span>
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {c.sections.map((s) => {
              const label = s.labGroup
                ? routineGroupLabel(s.section, s.labGroup)
                : s.section;
              return (
                <li key={label}>
                  {department ? (
                    <Link
                      to={routineHref({
                        department,
                        section: s.section,
                        group: s.labGroup,
                      })}
                      className="flex h-8 items-center rounded-lg border border-input px-2.5 text-xs font-semibold transition-colors hover:state-layer"
                    >
                      {label}
                    </Link>
                  ) : (
                    <span className="flex h-8 items-center rounded-lg bg-surface-high px-2.5 text-xs font-semibold">
                      {label}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** The departments, CSE and EEE, as links to their routines. */
export function DepartmentSwitch({
  departments,
  current,
  hrefFor,
}: {
  departments: { department: RoutineDepartmentSlug; version: string | null }[];
  current: RoutineDepartmentSlug;
  /** Where each department leads: its sections, or its teachers. */
  hrefFor: (department: RoutineDepartmentSlug) => string;
}) {
  return (
    <nav aria-label="Departments">
      <ul className="inline-flex gap-1 rounded-full bg-surface p-1">
        {departments.map(({ department, version }) => (
          <li key={department}>
            <Link
              to={hrefFor(department)}
              aria-current={department === current ? "page" : undefined}
              prefetch="intent"
              preventScrollReset
              className={cn(
                "flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors",
                department === current
                  ? "bg-primary-container text-primary-container-foreground"
                  : "text-muted-foreground hover:state-layer",
              )}
            >
              {department.toUpperCase()}
              {!version && (
                <span className="text-xs font-medium opacity-80">soon</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
