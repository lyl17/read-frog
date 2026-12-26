import { afterEach, describe, expect, it, vi } from "vitest"
import { saveWritingImproveToSiyuan } from "../client"

const connection = {
  endpoint: "http://127.0.0.1:6806",
  apiToken: "test-token",
  notebookId: "vocabulary-notebook",
  documentPath: "/生词本",
  writingNotebookId: "writing-notebook",
  writingDocumentPath: "/英语/写作改进",
}

function requestUrl(value: string | URL | Request) {
  if (value instanceof Request) return value.url
  return value instanceof URL ? value.href : value
}

afterEach(() => vi.unstubAllGlobals())

describe("saveWritingImproveToSiyuan", () => {
  it("uses the selected writing notebook and creates the configured document before appending", async () => {
    const calls: Array<{ path: string; body: Record<string, unknown> }> = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const path = new URL(requestUrl(url)).pathname
        const body = JSON.parse(init?.body as string) as Record<string, unknown>
        calls.push({ path, body })
        const data =
          path === "/api/query/sql"
            ? []
            : path === "/api/filetree/createDocWithMd"
              ? "writing-doc-id"
              : [{ doOperations: [{ id: "entry-block-id" }] }]
        return new Response(JSON.stringify({ code: 0, msg: "", data }), { status: 200 })
      }),
    )

    await expect(
      saveWritingImproveToSiyuan(connection, {
        original: "Original sentence",
        improved: "Improved sentence",
      }),
    ).resolves.toEqual({ saved: true })

    expect(calls.map(({ path }) => path)).toEqual([
      "/api/query/sql",
      "/api/filetree/createDocWithMd",
      "/api/block/appendBlock",
    ])
    expect(calls[0]?.body.stmt).toContain("box='writing-notebook'")
    expect(calls[0]?.body.stmt).toContain("hpath='/英语/写作改进'")
    expect(calls[1]?.body).toMatchObject({
      notebook: "writing-notebook",
      path: "/英语/写作改进",
      markdown: "# Writing Improve",
    })
    expect(calls[2]?.body).toMatchObject({ parentID: "writing-doc-id", dataType: "markdown" })
    expect(calls[2]?.body.data).toContain("Original sentence")
    expect(calls[2]?.body.data).toContain("Improved sentence")
  })

  it("appends to the existing configured document instead of creating another one", async () => {
    const paths: string[] = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request) => {
        const path = new URL(requestUrl(url)).pathname
        paths.push(path)
        const data =
          path === "/api/query/sql"
            ? [{ id: "existing-writing-doc" }]
            : [{ doOperations: [{ id: "entry-block-id" }] }]
        return new Response(JSON.stringify({ code: 0, msg: "", data }), { status: 200 })
      }),
    )

    await saveWritingImproveToSiyuan(connection, {
      original: "Original",
      improved: "Improved",
    })

    expect(paths).toEqual(["/api/query/sql", "/api/block/appendBlock"])
  })
})
