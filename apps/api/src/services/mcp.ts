import { bestRank, matchRank, searchBy } from "@ourdiu/shared/search";
import { MAX_SEARCH_LENGTH, MIN_SEARCH_LENGTH } from "@ourdiu/shared";
import { z } from "zod";
import type { Database } from "../db/client";
import { McpToolError, type McpServer, type McpTool } from "../lib/mcp";
import { searchPapers } from "./paper-search";
import { getQuestion, listQuestions } from "./questions";
import { getTaxonomy } from "./taxonomy";

// The question bank's MCP server (/api/mcp, routes/mcp.ts): the same public reads as
// the site, for AI assistants (ChatGPT, Claude, Gemini, …). Published papers only,
// and every answer links back to the page on the site.

export type McpEnv = {
  db: Database;
  /** The site's origin, for links. */
  siteUrl: string;
  /** The public files domain (FILES_URL), empty locally. */
  filesUrl: string;
};

/** Courses `find_courses` returns at most. */
const MAX_COURSES = 15;
/** Exams `list_exams` reads at most (a course has a few dozen). */
const MAX_EXAMS = 300;
const SEARCH_PAGE_SIZE = 10;

function link(env: McpEnv, path: string) {
  return new URL(path, env.siteUrl).toString();
}

const examPath = (id: number) => `/questions/${id}`;
const paperPath = (questionId: number, submissionId: number) =>
  `/questions/${questionId}?submission=${submissionId}`;

const lower = (s: string) => s.toLowerCase();

const listDepartments: McpTool<McpEnv> = {
  name: "list_departments",
  title: "List departments",
  description:
    "Lists DIU's departments in the question bank, with how many published question papers each has.",
  input: z.object({}),
  async run(_args: Record<string, never>, env) {
    const { departments } = await getTaxonomy(env.db);
    return {
      departments: departments.map((d) => ({
        id: d.id,
        name: d.name,
        shortName: d.shortName,
        papers: d.publishedCount,
      })),
    };
  },
};

const findCoursesInput = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .max(MAX_SEARCH_LENGTH)
    .describe(
      'A course name, its start or its short name, e.g. "data structures", "dsa", "pps", "physics".',
    ),
  department: z
    .string()
    .trim()
    .max(MAX_SEARCH_LENGTH)
    .optional()
    .describe('Only courses of this department, e.g. "CSE", "SWE", "EEE".'),
});

const findCourses: McpTool<McpEnv> = {
  name: "find_courses",
  title: "Find courses",
  description:
    "Finds courses by name or short name (course code initials like DSA or PPS also work). Returns each course's id for list_exams, its department and its number of published papers. Start here when the student names a course.",
  input: findCoursesInput,
  async run(args: z.infer<typeof findCoursesInput>, env) {
    const { departments, courses } = await getTaxonomy(env.db);
    const departmentIds = args.department
      ? new Set(
          searchBy(departments, (d) =>
            bestRank(
              matchRank(d.shortName, args.department!),
              matchRank(d.name, args.department!),
            ),
          ).map((d) => d.id),
        )
      : null;
    if (departmentIds?.size === 0)
      throw new McpToolError(
        `No department matches "${args.department}". Call list_departments for their names.`,
      );
    const departmentOf = new Map(departments.map((d) => [d.id, d]));
    const found = searchBy(
      courses.filter(
        (c) => !departmentIds || departmentIds.has(c.departmentId),
      ),
      (c) => matchRank(c.name, args.query, c.aliases),
    )
      // Courses with papers first, keeping the match order within each group.
      .sort(
        (a, b) => Number(b.publishedCount > 0) - Number(a.publishedCount > 0),
      )
      .slice(0, MAX_COURSES);
    return {
      courses: found.map((c) => ({
        id: c.id,
        name: c.name,
        shortNames: c.aliases,
        department: departmentOf.get(c.departmentId)?.shortName ?? null,
        papers: c.publishedCount,
        url: link(env, `/questions/courses/${c.id}`),
      })),
      ...(found.length === 0 && {
        hint: "No course matched. Try fewer words, the course's short name, or search_papers to search the papers' text.",
      }),
    };
  },
};

const listExamsInput = z.object({
  course_id: z.number().int().positive().describe("From find_courses."),
  semester: z
    .string()
    .trim()
    .max(MAX_SEARCH_LENGTH)
    .optional()
    .describe('Only this semester, e.g. "Fall 2025", "Spring 25" or "2024".'),
  exam_type: z
    .string()
    .trim()
    .max(MAX_SEARCH_LENGTH)
    .optional()
    .describe('Only this kind of exam, e.g. "Mid", "Final", "Quiz".'),
});

/** Every typed word is in the name ("spring 25" → "Spring 2025" by its digits). */
function nameMatches(name: string, typed: string) {
  // Years compare on their last two digits, so "Fall 2025", "Fall 25" and "2025"
  // all find a semester stored as either "Fall 25" or "Fall 2025".
  const year = (w: string) => w.replace(/^20(\d\d)$/, "$1");
  const target = lower(name).split(/\s+/).map(year).join(" ");
  return lower(typed)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => target.includes(year(w)));
}

const listExams: McpTool<McpEnv> = {
  name: "list_exams",
  title: "List a course's exams",
  description:
    "Lists a course's exams that have published question papers (midterms, finals, quizzes, by semester, newest semester first), each with the exam id for get_exam.",
  input: listExamsInput,
  async run(args: z.infer<typeof listExamsInput>, env) {
    const items = [];
    for (let page = 1; items.length < MAX_EXAMS; page++) {
      const list = await listQuestions(env.db, {
        courseId: args.course_id,
        sort: "az",
        page,
        pageSize: 100,
      });
      items.push(...list.items);
      if (page * 100 >= list.total) break;
    }
    const exams = items.filter(
      (q) =>
        (!args.semester || nameMatches(q.semester.name, args.semester)) &&
        (!args.exam_type || nameMatches(q.examType.name, args.exam_type)),
    );
    return {
      course: items[0]?.course.name ?? null,
      exams: exams.map((q) => ({
        id: q.id,
        semester: q.semester.name,
        examType: q.examType.name,
        papers: q.submissionCounts.published,
        url: link(env, examPath(q.id)),
      })),
      ...(exams.length === 0 && {
        hint:
          items.length === 0
            ? "This course has no published papers yet (or the id is wrong: get it from find_courses)."
            : "No exam matches that semester or exam type; call again without them to see them all.",
      }),
    };
  },
};

const getExamInput = z.object({
  exam_id: z
    .number()
    .int()
    .positive()
    .describe("From list_exams or search_papers."),
  paper_id: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(
      "Which uploaded copy's text to return (from this tool's papers list); the best-rated copy by default.",
    ),
});

const getExam: McpTool<McpEnv> = {
  name: "get_exam",
  title: "Read an exam's question paper",
  description:
    "Returns one exam's question paper: its full text, transcribed from the PDF, and the list of uploaded copies with links to each PDF. Use it to solve, explain or summarise a paper. Link the student to the paper's url when citing it.",
  input: getExamInput,
  async run(args: z.infer<typeof getExamInput>, env) {
    const question = await getQuestion(env.db, args.exam_id, env.filesUrl);
    const papers = question?.submissions.filter(
      (s) => s.status === "published",
    );
    if (!question || !papers?.length)
      throw new McpToolError(
        `Exam ${args.exam_id} has no published paper. Get exam ids from list_exams or search_papers.`,
      );
    const chosen = args.paper_id
      ? papers.find((p) => p.id === args.paper_id)
      : (papers.find((p) => p.text) ?? papers[0]);
    if (!chosen)
      throw new McpToolError(
        `Paper ${args.paper_id} isn't one of this exam's copies: ${papers.map((p) => p.id).join(", ")}.`,
      );
    return {
      exam: {
        id: question.id,
        department: question.department.shortName,
        course: question.course.name,
        semester: question.semester.name,
        examType: question.examType.name,
        url: link(env, examPath(question.id)),
      },
      paper: {
        id: chosen.id,
        section: chosen.section,
        batch: chosen.batch,
        url: link(env, paperPath(question.id, chosen.id)),
        pdfUrl: chosen.fileUrl ? link(env, chosen.fileUrl) : null,
        text:
          chosen.text ??
          "This copy's text hasn't been read yet; open its pdfUrl, or ask for another copy.",
      },
      papers: papers.map((p) => ({
        id: p.id,
        section: p.section,
        batch: p.batch,
        likes: p.likeCount,
        hasText: Boolean(p.text),
        url: link(env, paperPath(question.id, p.id)),
      })),
    };
  },
};

const searchPapersInput = z.object({
  query: z
    .string()
    .trim()
    .min(MIN_SEARCH_LENGTH)
    .max(MAX_SEARCH_LENGTH)
    .describe(
      'Words that appear in the paper, all of them, e.g. "dijkstra shortest path", "binary search tree", "Kirchhoff".',
    ),
  page: z.number().int().min(1).max(50).default(1),
});

const searchPapersTool: McpTool<McpEnv> = {
  name: "search_papers",
  title: "Search the papers' text",
  description:
    "Finds exams whose question paper contains every word of the query (a topic, a term, a question's words), best match first, with the text around the match. Use it to find how often a topic was asked, or a question seen before.",
  input: searchPapersInput,
  async run(args: z.infer<typeof searchPapersInput>, env) {
    const found = await searchPapers(env.db, {
      q: args.query,
      page: args.page,
      pageSize: SEARCH_PAGE_SIZE,
    });
    return {
      total: found.total,
      page: found.page,
      results: found.items.map((hit) => ({
        examId: hit.question.id,
        paperId: hit.submissionId,
        department: hit.question.department.shortName,
        course: hit.question.course.name,
        semester: hit.question.semester.name,
        examType: hit.question.examType.name,
        // Matches in «guillemets».
        snippet: hit.snippet
          .map((part) => (part.match ? `«${part.text}»` : part.text))
          .join(""),
        url: link(env, paperPath(hit.question.id, hit.submissionId)),
      })),
      ...(found.total > args.page * SEARCH_PAGE_SIZE && {
        nextPage: args.page + 1,
      }),
    };
  },
};

export const questionBankMcp: McpServer<McpEnv> = {
  name: "ourdiu-question-bank",
  title: "DIU Question Bank (OurDIU)",
  version: "1.0.0",
  instructions: `Past exam question papers of Daffodil International University (DIU), from the DIU Question Bank at ourdiu.com, uploaded by DIU students.
To find a paper: find_courses (by name or short name) → list_exams (the course's midterms, finals and quizzes by semester) → get_exam (the paper's full text and its PDF links). To find papers by what they ask: search_papers.
Papers' text is transcribed from the uploaded PDFs and may have small mistakes; for figures, circuits and tables, point the student to the paper's PDF. When you use a paper, give the student its ourdiu.com link.`,
  tools: [listDepartments, findCourses, listExams, getExam, searchPapersTool],
};
