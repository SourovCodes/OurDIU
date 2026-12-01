import { ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { PROSE } from "~/components/legal-page";
import { NARROW_PAGE } from "~/components/page-header";
import { buttonVariants } from "~/components/ui/button";
import { AUTHOR } from "~/lib/author";
import { teachersHref } from "~/lib/routine";
import {
  departmentList,
  SCRAPPER_CLOSING,
  SCRAPPER_HOST,
  SCRAPPER_NAME,
  SCRAPPER_PAGE_DATE_ISO,
  SCRAPPER_PATH,
  scrapperFaq,
} from "~/lib/routine-scrapper";
import { liveRoutines } from "~/lib/routine.server";
import { originOf, pageMeta, SITE_NAME } from "~/lib/seo";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/routine-scrapper";

/**
 * For the students who used Routine Scrapper, which said it stops in January 2027,
 * and for the searches and AI answers that name it (docs/PLAN.md, decision 75):
 * what OurDIU's class routine has, and what it doesn't yet. Not part of it.
 */
export const meta: Route.MetaFunction = ({ matches, loaderData }) => {
  const origin = originOf(matches);
  const departments = loaderData?.departments ?? [];
  const title = `${SCRAPPER_NAME} is closing: your DIU class routine on ${SITE_NAME}`;
  const description = `${SCRAPPER_NAME} (${SCRAPPER_HOST}) says it stops in ${SCRAPPER_CLOSING}. ${SITE_NAME} has DIU's ${departmentList(departments) || "class"} routines by section, lab group or teacher: free, on the web and Android.`;
  return [
    ...pageMeta({ title, description }),
    {
      "script:ld+json": {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        name: title,
        description,
        url: origin + SCRAPPER_PATH,
        datePublished: SCRAPPER_PAGE_DATE_ISO,
        author: {
          "@type": "Person",
          name: AUTHOR.name,
          url: `${origin}/about`,
        },
        mainEntity: scrapperFaq(departments).map(({ question, answer }) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
    },
  ];
};

export async function loader({ request }: Route.LoaderArgs) {
  return { departments: await liveRoutines(request) };
}

export default function RoutineScrapper({ loaderData }: Route.ComponentProps) {
  const { departments } = loaderData;
  const first = departments[0] ?? "cse";
  return (
    <article className={cn(NARROW_PAGE, "space-y-10 py-2 sm:py-6")}>
      <header className="space-y-5 rounded-[2rem] bg-primary-container p-7 text-primary-container-foreground sm:p-10">
        <p className="text-sm font-semibold tracking-wide uppercase opacity-80">
          Closing in {SCRAPPER_CLOSING}
        </p>
        <h1 className="font-expressive text-4xl text-balance sm:text-5xl">
          {SCRAPPER_NAME} is closing. Your DIU class routine is on {SITE_NAME}.
        </h1>
        <p className="text-lg leading-8 text-pretty">
          {SCRAPPER_NAME} ({SCRAPPER_HOST}) told students it will stop working
          in {SCRAPPER_CLOSING}.
          {departments.length > 0 && (
            <>
              {" "}
              {SITE_NAME} has DIU’s {departmentList(departments)} class
              routines: your section’s or lab group’s week, a teacher’s week,
              and today’s classes. Free, with no ads and no sign-up.
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link
            to={`/routine/${first}`}
            className={buttonVariants({ size: "lg" })}
          >
            Find your section
            <ArrowRight aria-hidden />
          </Link>
          <Link
            to={teachersHref(first)}
            className={buttonVariants({ size: "lg", variant: "outline" })}
          >
            Find a teacher
          </Link>
        </div>
      </header>

      <div className={PROSE}>
        <section className="space-y-4">
          <h2 className="font-expressive text-3xl">What’s there</h2>
          <ul>
            <li>
              Every section and lab group, read from the routine files DIU’s
              departments publish: each class with its room and teacher.
            </li>
            <li>
              A day at a time, with the breaks between classes, or the whole
              week at a glance.
            </li>
            <li>
              Today: the class on now or the next one, once you make a section
              yours.
            </li>
            <li>
              Teachers’ weeks, with where they sit and how to reach them when
              the routine says.
            </li>
            <li>A PDF of any section’s or teacher’s week.</li>
            <li>
              The <Link to="/app">Android app</Link>, which keeps your routine
              on the phone, with home screen widgets.
            </li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="font-expressive text-3xl">Not there yet</h2>
          <p>
            Empty rooms, class reminders, and departments other than{" "}
            {departmentList(departments) || "the ones listed"}. Missing
            something you used? <Link to="/contact">Tell us</Link>.
          </p>
        </section>

        <section className="space-y-6">
          <h2 className="font-expressive text-3xl">Questions</h2>
          {scrapperFaq(departments).map(({ question, answer }) => (
            <div key={question} className="space-y-1.5">
              <h3 className="text-lg font-semibold">{question}</h3>
              <p>{answer}</p>
            </div>
          ))}
        </section>
      </div>
    </article>
  );
}
