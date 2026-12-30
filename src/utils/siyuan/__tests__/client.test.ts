import { afterEach, describe, expect, it, vi } from "vitest"
import { saveVocabularyToSiyuan, saveWritingImproveToSiyuan } from "../client"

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

describe("vocabulary duplicate detection", () => {
  it("finds words after the first 64 headings and avoids writing duplicates", async () => {
    const headings = Array.from({ length: 80 }, (_, i) => ({
      id: `heading-${i}`,
      content: i === 79 ? "Numbing" : `word-${i}`,
      ial: null,
    }))
    const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
      const body = JSON.parse(init?.body as string) as { stmt?: string }
      const data = body.stmt?.includes("LIMIT 2147483647") ? headings : headings.slice(0, 64)
      return new Response(JSON.stringify({ code: 0, msg: "", data }), { status: 200 })
    })
    vi.stubGlobal("fetch", fetchMock)
    await expect(saveVocabularyToSiyuan(connection, { term: "  numbing  " })).resolves.toBe(
      "already_saved",
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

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

  it("writes clean headings and turns JSON annotations into readable corrections", async () => {
    let savedMarkdown = ""
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const path = new URL(requestUrl(url)).pathname
        const body = JSON.parse(init?.body as string) as Record<string, unknown>
        const data =
          path === "/api/query/sql"
            ? [{ id: "existing-writing-doc" }]
            : ((savedMarkdown = String(body.data)), [{ doOperations: [{ id: "entry-block-id" }] }])
        return new Response(JSON.stringify({ code: 0, msg: "", data }), { status: 200 })
      }),
    )

    await saveWritingImproveToSiyuan(connection, {
      original: "&#x20;how does Jensen think about CUDA?",
      setting: "日常交流 · 科技问题",
      annotations: JSON.stringify([
        {
          text: "how does Jensen think cuda‘s future",
          type: "error",
          note: "think 后面要用 about。",
          fix: "how does Jensen think about CUDA's future",
        },
        {
          text: "ai codeing",
          type: "error",
          note: "coding 拼写错误。",
          fix: "AI coding",
        },
      ]),
      improved: "&#x20;How does Jensen think about CUDA's future?",
      summary: "句子主意表达得很清楚。",
      learningNotes:
        "think about + noun — 询问对某事的看法。\n例：What do you think about this plan?（你觉得这个计划怎么样？）",
    })

    expect(savedMarkdown).toMatch(/^## ✍️ 写作记录 · \d{4}年\d{1,2}月\d{1,2}日 \d{2}:\d{2}/u)
    expect(savedMarkdown).toContain("> 🎯 日常交流 · 科技问题")
    expect(savedMarkdown).toContain("### 原文\n> how does Jensen think about CUDA?")
    expect(savedMarkdown).toContain(
      "1. **how does Jensen think cuda‘s future** → **how does Jensen think about CUDA's future**\n   - think 后面要用 about。",
    )
    expect(savedMarkdown).toContain("1. **ai codeing** → **AI coding**\n   - coding 拼写错误。")
    expect(savedMarkdown).toContain("### 润色版本\n> How does Jensen think about CUDA's future?")
    expect(savedMarkdown).toContain("### 搭配与句式积累")
    expect(savedMarkdown).toContain(
      "- **think about \\+ noun** — 询问对某事的看法。；例：What do you think about this plan?（你觉得这个计划怎么样？）",
    )
    expect(savedMarkdown).not.toContain("&#x20;")
    expect(savedMarkdown).not.toContain('"type":"error"')
    expect(savedMarkdown).not.toContain("\\\n")
  })

  it("recovers a damaged first annotation key and formats each correction", async () => {
    let savedMarkdown = ""
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const path = new URL(requestUrl(url)).pathname
        const body = JSON.parse(init?.body as string) as Record<string, unknown>
        const data =
          path === "/api/query/sql"
            ? [{ id: "existing-writing-doc" }]
            : ((savedMarkdown = String(body.data)), [{ doOperations: [{ id: "entry-block-id" }] }])
        return new Response(JSON.stringify({ code: 0, msg: "", data }), { status: 200 })
      }),
    )

    await saveWritingImproveToSiyuan(connection, {
      original: "Because AI will meet problems.",
      annotations:
        '[{\text": "meet problems", "fix": "face challenges", "type": "word-choice", "note": "常用搭配是 face challenges。"}]',
      improved: "Because AI will face challenges.",
    })

    expect(savedMarkdown).toContain(
      "1. **meet problems** → **face challenges**\n   - 常用搭配是 face challenges。",
    )
    expect(savedMarkdown).not.toContain("[{\\text")
  })
})
