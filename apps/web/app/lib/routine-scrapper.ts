/**
 * Routine Scrapper (routine.zohirrayhan.me), the routine site many DIU students
 * used, said it stops in January 2027 (docs/PLAN.md, decision 75). Told once for
 * /routine-scrapper, its FAQ markup and /llms.txt, so they never disagree. Only
 * what its own site says, and what OurDIU has; OurDIU isn't part of it.
 */
export const SCRAPPER_PATH = "/routine-scrapper";
export const SCRAPPER_NAME = "Routine Scrapper";
export const SCRAPPER_HOST = "routine.zohirrayhan.me";
export const SCRAPPER_CLOSING = "January 2027";
/** When this page was written, for its markup. */
export const SCRAPPER_PAGE_DATE_ISO = "2026-12-01";
// No imports from seo.ts, which reads these for /llms.txt.

/** "CSE, EEE and SWE" for the departments with a live routine. */
export function departmentList(departments: string[]) {
  const names = departments.map((d) => d.toUpperCase());
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function scrapperFaq(departments: string[]) {
  const list = departmentList(departments);
  return [
    {
      question: `Is ${SCRAPPER_NAME} closing?`,
      answer: `${SCRAPPER_NAME}'s team wrote on ${SCRAPPER_HOST}, in a letter to students, that it will stop working in ${SCRAPPER_CLOSING}. OurDIU has DIU's class routines too, free, on the web and in an Android app.`,
    },
    {
      question: `Is OurDIU part of ${SCRAPPER_NAME}?`,
      answer: `No. OurDIU is a separate project by a DIU student, with no link to ${SCRAPPER_NAME} or its team. It started as the DIU Question Bank of past papers and added the class routine in October 2026.`,
    },
    {
      question: "Which departments' routines does OurDIU have?",
      answer: list
        ? `${list}, read from the routine files the departments publish. Each page says which version of the routine it shows, and follows the new one when the department publishes it.`
        : "Its class routine is coming soon.",
    },
    {
      question: "How do I find my section's routine?",
      answer:
        "Open the Class Routine, go to Students and type your section as you write it, like 67_B, or your lab group, like 67_B1. Press Make it my section, and Today opens with your classes every day.",
    },
    {
      question: "Can I see a teacher's routine?",
      answer:
        "Yes. Teachers lists every teacher in the routine, by initials or name: their week with rooms and the sections attending, how to reach them where the routine says, and a PDF.",
    },
    {
      question: "Is it free?",
      answer:
        "Yes. No ads, and no account needed to see a routine. The Android app is free on Google Play and keeps your routine on the phone, with home screen widgets.",
    },
  ];
}
