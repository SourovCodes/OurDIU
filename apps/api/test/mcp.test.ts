import { describe, expect, it } from "vitest";
import { semesters } from "../src/db/schema";
import { saveText } from "../src/services/paper-text";
import {
  api,
  db,
  ORIGIN,
  seedQuestion,
  seedSubmission,
  seedTaxonomy,
} from "./helpers";

// Answers are checked field by field, so a loose type keeps the tests short.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

type RpcResponse = {
  jsonrpc: "2.0";
  id: number | string | null;
  result?: Json;
  error?: { code: number; message: string };
};

function rpc(body: unknown, path = "/api/mcp") {
  return api(path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });
}

async function call(name: string, args: Record<string, unknown> = {}) {
  const res = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as RpcResponse;
  return body.result as {
    content: { type: string; text: string }[];
    structuredContent?: Json;
    isError?: boolean;
  };
}

/** A course with a published midterm (with its text) and a final under review. */
async function seedCourse() {
  const t = await seedTaxonomy();
  const midterm = await seedQuestion({
    departmentId: t.cse.id,
    courseId: t.algorithms.id,
    semesterId: t.sem1.id,
    examTypeId: t.midterm.id,
  });
  const word = `zq${crypto.randomUUID().slice(0, 6)}`;
  const paper = await seedSubmission(midterm.id, { section: "61_A" });
  await saveText(db(), paper.id, {
    text: `Daffodil International University\n1. Explain ${word} with Dijkstra's algorithm.`,
    error: null,
    model: "test",
  });
  const final = await seedQuestion({
    departmentId: t.cse.id,
    courseId: t.algorithms.id,
    semesterId: t.sem2.id,
    examTypeId: t.final.id,
  });
  await seedSubmission(final.id, { status: "pending_review" });
  return { t, midterm, final, paper, word };
}

describe("POST /api/mcp", () => {
  it("initializes, echoing a supported protocol version", async () => {
    const res = await rpc({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = (await res.json()) as RpcResponse;
    expect(body.result.protocolVersion).toBe("2025-06-18");
    expect(body.result.capabilities.tools).toBeDefined();
    expect(body.result.serverInfo.name).toBe("ourdiu-question-bank");
    expect(body.result.instructions).toContain("find_courses");
  });

  it("answers an unknown version with the newest it speaks", async () => {
    const body = (await (
      await rpc({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "1999-01-01" },
      })
    ).json()) as RpcResponse;
    expect(body.result.protocolVersion).toBe("2025-11-25");
  });

  it("accepts notifications with 202 and no body", async () => {
    const res = await rpc({
      jsonrpc: "2.0",
      method: "notifications/initialized",
    });
    expect(res.status).toBe(202);
    expect(await res.text()).toBe("");
  });

  it("lists read-only tools with JSON Schema inputs", async () => {
    const body = (await (
      await rpc({ jsonrpc: "2.0", id: "a", method: "tools/list" })
    ).json()) as RpcResponse;
    const tools = body.result.tools as Json[];
    expect(tools.map((t) => t.name)).toEqual([
      "list_departments",
      "find_courses",
      "list_exams",
      "get_exam",
      "search_papers",
    ]);
    const find = tools.find((t) => t.name === "find_courses");
    expect(find.inputSchema.type).toBe("object");
    expect(find.inputSchema.required).toEqual(["query"]);
    expect(find.inputSchema.$schema).toBeUndefined();
    expect(tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
  });

  it("answers batches and errors in JSON-RPC", async () => {
    const res = await rpc([
      { jsonrpc: "2.0", id: 1, method: "ping" },
      { jsonrpc: "2.0", id: 2, method: "nope" },
      { jsonrpc: "2.0", method: "notifications/cancelled" },
    ]);
    const body = (await res.json()) as RpcResponse[];
    expect(body).toHaveLength(2);
    expect(body[0]).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
    expect(body[1]!.error!.code).toBe(-32601);

    const bad = await api("/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as RpcResponse).error!.code).toBe(-32700);
  });

  it("finds courses by name and by department", async () => {
    const { t } = await seedCourse();
    const result = await call("find_courses", { query: t.algorithms.name });
    expect(result.isError).toBeUndefined();
    const [course] = result.structuredContent.courses;
    expect(course).toMatchObject({
      id: t.algorithms.id,
      department: t.cse.shortName,
      papers: 1,
      url: `${ORIGIN}/questions/courses/${t.algorithms.id}`,
    });
    // The text the model reads is the same answer.
    expect(JSON.parse(result.content[0]!.text)).toEqual(
      result.structuredContent,
    );

    const other = await call("find_courses", {
      query: t.algorithms.name,
      department: t.eee.shortName,
    });
    expect(other.structuredContent.courses).toEqual([]);
    expect(other.structuredContent.hint).toBeDefined();
  });

  it("lists a course's exams with published papers, filtered by type", async () => {
    const { t, midterm } = await seedCourse();
    const all = await call("list_exams", { course_id: t.algorithms.id });
    expect(all.structuredContent.exams).toEqual([
      {
        id: midterm.id,
        semester: t.sem1.name,
        examType: t.midterm.name,
        papers: 1,
        url: `${ORIGIN}/questions/${midterm.id}`,
      },
    ]);
    const finals = await call("list_exams", {
      course_id: t.algorithms.id,
      exam_type: "final",
    });
    expect(finals.structuredContent.exams).toEqual([]);
  });

  it("matches semesters by year whether typed with two digits or four", async () => {
    const { t } = await seedCourse();
    const tag = crypto.randomUUID().slice(0, 6);
    const [fall] = await db()
      .insert(semesters)
      .values({ name: `Fall 25 s${tag}` })
      .returning();
    const exam = await seedQuestion({
      departmentId: t.cse.id,
      courseId: t.algorithms.id,
      semesterId: fall!.id,
      examTypeId: t.final.id,
    });
    await seedSubmission(exam.id);
    for (const semester of ["Fall 2025", "fall 25", "2025"]) {
      const found = await call("list_exams", {
        course_id: t.algorithms.id,
        semester,
      });
      expect(
        found.structuredContent.exams.map((e: { id: number }) => e.id),
        semester,
      ).toEqual([exam.id]);
    }
  });

  it("returns an exam's paper text and links, never unpublished papers", async () => {
    const { midterm, final, paper, word } = await seedCourse();
    const result = await call("get_exam", { exam_id: midterm.id });
    const found = result.structuredContent;
    expect(found.paper).toMatchObject({
      id: paper.id,
      section: "61_A",
      url: `${ORIGIN}/questions/${midterm.id}?submission=${paper.id}`,
      pdfUrl: `${ORIGIN}/api/v1/submissions/${paper.id}/file`,
    });
    expect(found.paper.text).toContain(word);
    expect(found.papers).toHaveLength(1);

    const pending = await call("get_exam", { exam_id: final.id });
    expect(pending.isError).toBe(true);
    expect(pending.content[0]!.text).toContain("no published paper");
  });

  it("searches the papers' text", async () => {
    const { midterm, paper, word } = await seedCourse();
    const result = await call("search_papers", { query: word });
    expect(result.structuredContent.total).toBe(1);
    expect(result.structuredContent.results[0]).toMatchObject({
      examId: midterm.id,
      paperId: paper.id,
    });
    expect(result.structuredContent.results[0].snippet).toContain(`«${word}»`);
  });

  it("reports invalid arguments as a tool error the model can fix", async () => {
    const result = await call("list_exams", { course_id: "abc" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("course_id");
  });
});

describe("other methods on /api/mcp", () => {
  it("sends browsers to the guide and refuses other GETs", async () => {
    const page = await api("/api/mcp", {
      headers: { accept: "text/html" },
      redirect: "manual",
    });
    expect(page.status).toBe(302);
    expect(page.headers.get("location")).toBe("/questions/ai");

    const stream = await api("/api/mcp", {
      headers: { accept: "text/event-stream" },
    });
    expect(stream.status).toBe(405);
  });

  it("answers CORS preflights", async () => {
    const res = await api("/api/mcp", { method: "OPTIONS" });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-headers")).toContain(
      "Mcp-Protocol-Version",
    );
  });
});
