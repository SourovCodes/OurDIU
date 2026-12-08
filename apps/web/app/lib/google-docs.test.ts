import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as GoogleDocs from "./google-docs";

// The folder's id is kept per page, so each test loads the module afresh.
let saveAsGoogleDoc: typeof GoogleDocs.saveAsGoogleDoc;
beforeEach(async () => {
  vi.resetModules();
  ({ saveAsGoogleDoc } = await import("./google-docs"));
});
afterEach(() => vi.unstubAllGlobals());

const UPLOAD =
  "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink";
const DOC_LINK = "https://docs.google.com/document/d/abc/edit";

type Call = [string, RequestInit];

const FILES = "https://www.googleapis.com/drive/v3/files";

/** A fake Drive: `folders` are the OurDIU folders it has, by id. */
function fakeDrive(folders: Map<string, { trashed: boolean }>) {
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    if (url.startsWith(UPLOAD)) {
      return Response.json({ id: "abc", webViewLink: DOC_LINK });
    }
    if (init.method === "POST") {
      folders.set("new-folder", { trashed: false });
      return Response.json({ id: "new-folder" });
    }
    const one = new RegExp(`^${FILES}/([^?]+)`).exec(url);
    if (one) {
      const folder = folders.get(one[1]!);
      return folder
        ? Response.json({ trashed: folder.trashed })
        : new Response("", { status: 404 });
    }
    return Response.json({
      files: [...folders].filter(([, f]) => !f.trashed).map(([id]) => ({ id })),
    });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

async function uploadedMetadata(call: Call) {
  const body = await (call[1].body as Blob).text();
  return JSON.parse(/\r\n\r\n(\{.*?\})\r\n/.exec(body)![1]!) as {
    parents: string[];
  };
}

describe("saveAsGoogleDoc", () => {
  it("makes an OurDIU folder and uploads the Word file into it as a Google Doc", async () => {
    const fetch = fakeDrive(new Map());
    const docx = new Blob(["PK fake docx"]);

    const link = await saveAsGoogleDoc(
      "token-1",
      docx,
      "CSE311 assignment cover",
    );

    expect(link).toBe(DOC_LINK);
    const calls = fetch.mock.calls as unknown as Call[];
    expect(calls).toHaveLength(3);
    // Looks for its folder first…
    const search = new URL(calls[0]![0]);
    expect(search.searchParams.get("q")).toBe(
      "name = 'OurDIU' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    );
    // …makes it…
    expect(calls[1]![1].method).toBe("POST");
    expect(JSON.parse(calls[1]![1].body as string)).toEqual({
      name: "OurDIU",
      mimeType: "application/vnd.google-apps.folder",
    });
    // …and uploads into it.
    const [url, init] = calls[2]!;
    expect(url).toBe(UPLOAD);
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer token-1");
    const boundary = /boundary=(.+)$/.exec(headers["Content-Type"]!)![1]!;
    const body = await (init.body as Blob).text();
    // Converted to a Google Doc on upload, under the cover page's name.
    expect(body).toContain(
      JSON.stringify({
        name: "CSE311 assignment cover",
        mimeType: "application/vnd.google-apps.document",
        parents: ["new-folder"],
      }),
    );
    expect(body).toContain("PK fake docx");
    expect(body.trimEnd().endsWith(`--${boundary}--`)).toBe(true);
  });

  it("reuses the folder it made before, checking it's still there", async () => {
    const fetch = fakeDrive(new Map([["old-folder", { trashed: false }]]));

    await saveAsGoogleDoc("t", new Blob([]), "one");
    await saveAsGoogleDoc("t", new Blob([]), "two");

    const calls = fetch.mock.calls as unknown as Call[];
    // Searched once, checked once, no folder made, two uploads.
    expect(calls.map(([url]) => url.split("?")[0])).toEqual([
      FILES,
      UPLOAD.split("?")[0],
      `${FILES}/old-folder`,
      UPLOAD.split("?")[0],
    ]);
    expect((await uploadedMetadata(calls[3]!)).parents).toEqual(["old-folder"]);
  });

  it.each([
    ["deleted", (folders: Map<string, unknown>) => folders.delete("old")],
    [
      "put in the bin",
      (folders: Map<string, { trashed: boolean }>) =>
        folders.set("old", { trashed: true }),
    ],
  ])("makes the folder again when it was %s", async (_, change) => {
    const folders = new Map([["old", { trashed: false }]]);
    const fetch = fakeDrive(folders);
    await saveAsGoogleDoc("t", new Blob([]), "one");
    change(folders);

    expect(await saveAsGoogleDoc("t", new Blob([]), "two")).toBe(DOC_LINK);

    const calls = fetch.mock.calls as unknown as Call[];
    expect((await uploadedMetadata(calls.at(-1)!)).parents).toEqual([
      "new-folder",
    ]);
  });

  it("shares one folder between saves made at once", async () => {
    const fetch = fakeDrive(new Map());

    await Promise.all([
      saveAsGoogleDoc("t", new Blob([]), "one"),
      saveAsGoogleDoc("t", new Blob([]), "two"),
    ]);

    const calls = fetch.mock.calls as unknown as Call[];
    expect(calls.filter(([url]) => url === `${FILES}?fields=id`)).toHaveLength(
      1,
    );
  });

  it("fails when Drive refuses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 403 })),
    );
    await expect(saveAsGoogleDoc("t", new Blob([]), "x")).rejects.toThrow(
      "403",
    );
  });
});
