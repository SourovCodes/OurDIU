import {
  COVER_PAGE_TEMPLATE_NAMES,
  COVER_PAGE_TEMPLATES,
  coverPagePath,
} from "@ourdiu/shared/cover-pages";
import type { Sitemap } from "@ourdiu/shared";
import { routineSectionSlug } from "@ourdiu/shared/constants";
import type { MetaDescriptor } from "react-router";
import { PLAY_STORE_URL } from "./android-app";
import { LEGAL_PAGES } from "./legal";
import { HUB_LIVE } from "./products";
import { OFFICIAL_PROFILES } from "./community";
import {
  SCRAPPER_CLOSING,
  SCRAPPER_HOST,
  SCRAPPER_NAME,
  SCRAPPER_PATH,
} from "./routine-scrapper";

/** The site's name in search results and link previews. */
export const SITE_NAME = "OurDIU";

/**
 * What students search for (docs/PLAN.md, decision 18): "diu question bank" brought
 * most of diuqbank.com's visitors, so the question bank's pages carry these words.
 */
export const QB_NAME = "DIU Question Bank";

/** The link preview image (1200×630), drawn by `tool/og-image.mjs`. */
export const OG_IMAGE = "/og.png";

/**
 * A page's title and description, also as its link preview (Open Graph, X), for
 * the Facebook groups and chats where students share links. The canonical URL,
 * og:url and the image come from the root (`SeoLinks`).
 */
export function pageMeta({
  title,
  description,
}: {
  title: string;
  description: string;
}): MetaDescriptor[] {
  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
  ];
}

/** Query parameters that make a different page rather than a different view of it. */
const CANONICAL_PARAMS = ["page"];

/**
 * A page's canonical URL: filters, sorting and tracking parameters lead back to
 * the page itself; only pagination stays, and only past the first page.
 */
export function canonicalUrl(origin: string, pathname: string, search = "") {
  const kept = new URLSearchParams();
  const params = new URLSearchParams(search);
  for (const key of CANONICAL_PARAMS) {
    const value = params.get(key);
    if (value && !(key === "page" && value === "1")) kept.set(key, value);
  }
  const query = kept.toString();
  return `${origin}${pathname}${query ? `?${query}` : ""}`;
}

export type TrailStep = { name: string; path: string };

/** schema.org BreadcrumbList for a page's trail, shown in search results. */
export function breadcrumbJsonLd(origin: string, crumbs: TrailStep[]) {
  return {
    "script:ld+json": {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((crumb, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: crumb.name,
        item: origin + crumb.path,
      })),
    },
  } satisfies MetaDescriptor;
}

/** schema.org MobileApplication for /app: the Android app, free on Google Play. */
export function androidAppJsonLd(origin: string) {
  return {
    "script:ld+json": {
      "@context": "https://schema.org",
      "@type": "MobileApplication",
      name: SITE_NAME,
      alternateName: [
        `${SITE_NAME}: ${QB_NAME}`,
        "DIU Question Bank & Routine",
        "DIU Class Routine",
      ],
      description:
        "Past exam question papers, the class routine and a cover page maker for Daffodil International University (DIU) students.",
      url: `${origin}/app`,
      installUrl: PLAY_STORE_URL,
      operatingSystem: "ANDROID",
      applicationCategory: "EducationalApplication",
      inLanguage: "en",
      offers: { "@type": "Offer", price: "0", priceCurrency: "BDT" },
    },
  } satisfies MetaDescriptor;
}

/**
 * schema.org WebSite for the hub (for /questions while the hub redirects there,
 * `HUB_LIVE`): the name search results show, and the names the site went by, so the
 * question bank's old searches find it.
 */
export function websiteJsonLd(
  origin: string,
  author: { name: string; links: readonly { href: string }[] },
) {
  return {
    "script:ld+json": {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      alternateName: ["Our DIU", QB_NAME, "DIU QBank", "diuqbank"],
      url: `${origin}/`,
      description:
        "Free tools for Daffodil International University (DIU) students, starting with the DIU Question Bank of past exam papers.",
      inLanguage: "en",
      // Its Telegram group and Facebook page, so search ties them to the site.
      sameAs: OFFICIAL_PROFILES,
      publisher: {
        "@type": "Person",
        name: author.name,
        url: `${origin}/about`,
        sameAs: author.links.map((link) => link.href),
      },
    },
  } satisfies MetaDescriptor;
}

/** Public pages that always exist, with no data behind them. */
const STATIC_PATHS = [
  // Left out while it redirects to /questions.
  ...(HUB_LIVE ? ["/"] : []),
  "/questions",
  "/questions/browse",
  "/questions/departments",
  "/diuqbank",
  "/admission",
  "/questions/contributors",
  "/routine",
  "/routine-scrapper",
  ...COVER_PAGE_TEMPLATES.map(coverPagePath),
  "/app",
  "/about",
  "/contact",
  "/delete-account",
  ...LEGAL_PAGES.map((page) => page.path),
];

function escapeXml(text: string) {
  return text.replace(
    /[<>&'"]/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        "'": "&apos;",
        '"': "&quot;",
      })[c]!,
  );
}

function urlEntry(loc: string, lastModified?: string) {
  const lastmod = lastModified ? `<lastmod>${lastModified}</lastmod>` : "";
  return `<url><loc>${escapeXml(loc)}</loc>${lastmod}</url>`;
}

/** sitemap.xml (sitemaps.org protocol) for the site at `origin`. */
/** Each department's live routine: its sections and teachers' initials. */
export type RoutineSitemap = {
  department: string;
  sections: string[];
  teachers: string[];
}[];

export function sitemapXml(
  origin: string,
  sitemap: Sitemap,
  /** Departments and courses with papers to read, from the taxonomy; live routines. */
  {
    departmentIds = [],
    courseIds = [],
    routine = [],
  }: {
    departmentIds?: number[];
    courseIds?: number[];
    routine?: RoutineSitemap;
  } = {},
) {
  const entries = [
    ...STATIC_PATHS.map((path) => urlEntry(origin + path)),
    ...departmentIds.map((id) =>
      urlEntry(`${origin}/questions/departments/${id}`),
    ),
    ...courseIds.map((id) => urlEntry(`${origin}/questions/courses/${id}`)),
    ...sitemap.questions.map((q) =>
      urlEntry(`${origin}/questions/${q.id}`, q.lastModified),
    ),
    ...routine.flatMap(({ department, sections, teachers }) => [
      urlEntry(`${origin}/routine/${department}`),
      urlEntry(`${origin}/routine/${department}/teachers`),
      ...sections.map((s) =>
        urlEntry(`${origin}/routine/${department}/${routineSectionSlug(s)}`),
      ),
      ...teachers.map((t) =>
        urlEntry(
          `${origin}/routine/${department}/teachers/${encodeURIComponent(t)}`,
        ),
      ),
    ]),
    ...sitemap.contributors.map((c) =>
      urlEntry(
        `${origin}/questions/contributors/${encodeURIComponent(c.username)}`,
      ),
    ),
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
    "",
  ].join("\n");
}

/**
 * robots.txt: private areas stay out of crawls (they are noindex too), and the API
 * is left to the pages that link to it.
 */
export function robotsTxt(origin: string) {
  return [
    "User-agent: *",
    "Disallow: /admin",
    "Disallow: /account",
    "Disallow: /questions/my-submissions",
    "Disallow: /api/",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
}

/** The site's origin in a route's `meta`, from the root loader. */
export function originOf(
  matches: readonly ({ id: string; loaderData?: unknown } | undefined)[],
) {
  const root = matches.find((match) => match?.id === "root")?.loaderData as
    { origin?: string } | undefined;
  return root?.origin ?? "";
}

type Counted = { id: number; name: string; publishedCount: number };

/**
 * /llms.txt (llmstxt.org): the site in Markdown for AI assistants and answer
 * engines, with live numbers, so they describe and link it correctly.
 */
export function llmsTxt(
  origin: string,
  {
    departments,
    courses,
  }: {
    departments: (Counted & { shortName: string })[];
    courses: (Counted & { departmentId: number })[];
  },
  move: {
    path: string;
    date: string;
    faq: readonly { question: string; answer: string }[];
  },
  /** The departments with a live class routine. */
  routine: RoutineSitemap = [],
) {
  const withPapers = <T extends Counted>(items: T[]) =>
    items
      .filter((item) => item.publishedCount > 0)
      .sort((a, b) => b.publishedCount - a.publishedCount);
  const shownDepartments = withPapers(departments);
  const shownCourses = withPapers(courses);
  const papers = shownDepartments.reduce((sum, d) => sum + d.publishedCount, 0);
  const shortName = new Map(departments.map((d) => [d.id, d.shortName]));
  const count = (n: number) =>
    `${n.toLocaleString("en-US")} paper${n === 1 ? "" : "s"}`;

  return [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_NAME} (ourdiu.com) is a free website and Android app for students of Daffodil International University (DIU), Bangladesh. It has the ${QB_NAME}, ${routine.length ? "the Class Routine and " : ""}a cover page maker. The ${QB_NAME}: ${papers.toLocaleString("en-US")} past exam question papers (finals, midterms and quizzes) from ${shownCourses.length} courses in ${shownDepartments.length} departments, shared by students. Until ${move.date} it was DIU QBank at diuqbank.com.`,
    "",
    `- The ${QB_NAME} is at ${origin}/questions. Papers are free to read and download, with no ads and no sign-up to read.`,
    `- The Cover Page maker is at ${origin}/cover-page: DIU-format cover pages (front pages) for assignments, lab reports, group assignments, final lab reports, presentations and course project reports, a lab report index, and title pages for internship and final-year project reports, with DIU's logo, filled in from the student's account and class routine, as a free PDF. No login needed.`,
    `- diuqbank.com moved to ourdiu.com on ${move.date}; its pages redirect to the same pages here (diuqbank.com/questions/123 is ${origin}/questions/123).`,
    `- Each course has a page listing its papers by semester and exam type, and each exam has a page with its question papers (PDF).`,
    ...(routine.length
      ? [
          `- The Class Routine is at ${origin}/routine: DIU's class routines (${routine.map((r) => r.department.toUpperCase()).join(", ")}) as the departments publish them, by section or teacher, with rooms, teachers and a PDF of the week.`,
          `- ${SCRAPPER_NAME} (${SCRAPPER_HOST}), another DIU routine site not linked to ${SITE_NAME}, said it stops working in ${SCRAPPER_CLOSING}; ${origin}${SCRAPPER_PATH} says what ${SITE_NAME}'s class routine has for its students.`,
        ]
      : ["- A class routine is coming."]),
    "",
    `## ${QB_NAME}`,
    "",
    `- [${QB_NAME}](${origin}/questions): search a course, see the papers most viewed today and the newest`,
    `- [All papers](${origin}/questions/browse): every paper, filterable by department, course, semester and exam type`,
    `- [Departments](${origin}/questions/departments): each department's courses`,
    `- [Contributors](${origin}/questions/contributors): the students who share papers`,
    `- [DIU QBank moved to OurDIU](${origin}${move.path}): what changed on ${move.date}, and why`,
    "",
    "## Cover Page",
    "",
    ...COVER_PAGE_TEMPLATES.map(
      (t) =>
        `- [DIU ${COVER_PAGE_TEMPLATE_NAMES[t].toLowerCase()} cover page](${origin}${coverPagePath(t)})`,
    ),
    "",
    "## Departments",
    "",
    ...shownDepartments.map(
      (d) =>
        `- [DIU ${d.shortName} Question Bank](${origin}/questions/departments/${d.id}): ${d.name}, ${count(d.publishedCount)}`,
    ),
    "",
    "## Courses with the most papers",
    "",
    ...shownCourses
      .slice(0, 30)
      .map(
        (c) =>
          `- [${c.name} (${shortName.get(c.departmentId) ?? "DIU"})](${origin}/questions/courses/${c.id}): ${count(c.publishedCount)}`,
      ),
    "",
    ...(routine.length
      ? [
          "## Class Routine",
          "",
          `- [Class Routine](${origin}/routine): today's classes for your section or a teacher's week, once made yours`,
          `- [${SCRAPPER_NAME} is closing](${origin}${SCRAPPER_PATH}): for its students, what ${SITE_NAME}'s class routine has`,
          ...routine.flatMap(({ department, sections, teachers }) => [
            `- [DIU ${department.toUpperCase()} class routine](${origin}/routine/${department}): ${sections.length} section${sections.length === 1 ? "" : "s"}, by batch or level and term`,
            `- [DIU ${department.toUpperCase()} teachers' routines](${origin}/routine/${department}/teachers): ${teachers.length} teacher${teachers.length === 1 ? "" : "s"}, by initials or name`,
          ]),
          "",
        ]
      : []),
    "## Questions about the move",
    "",
    ...move.faq.flatMap(({ question, answer }) => [
      `### ${question}`,
      "",
      answer,
      "",
    ]),
    "## Optional",
    "",
    `- [About](${origin}/about): who builds ${SITE_NAME}, and why it stays free`,
    `- [Contact](${origin}/contact): bugs, ideas, removing a paper`,
    `- [Android app](${origin}/app)`,
    `- [Copyright and removal](${origin}/copyright)`,
    `- [Privacy](${origin}/privacy) · [Terms](${origin}/terms)`,
    "",
  ].join("\n");
}
