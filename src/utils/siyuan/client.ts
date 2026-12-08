import { sha256 } from "js-sha256"

export interface SiyuanConnection {
  endpoint: string
  apiToken: string
  notebookId: string
  documentPath: string
}

export const SIYUAN_CONNECTION_STORAGE_KEY = "readFrogSiyuanConnection"

export interface SiyuanNotebook {
  id: string
  name: string
  closed: boolean
}

export interface SiyuanVocabularyEntry {
  term: string
  phonetic?: string
  partOfSpeech?: string
  definition?: string
  sentence?: string
  sentenceTranslation?: string
  sourceTitle?: string
  sourceUrl?: string
}

interface SiyuanResponse<T> {
  code: number
  msg: string
  data: T
}

const VOCABULARY_KEY_ATTR = "custom-readfrog-word-key"

function normalizeEndpoint(endpoint: string) {
  return endpoint.trim().replace(/\/+$/, "")
}

async function request<T>(
  connection: Pick<SiyuanConnection, "endpoint" | "apiToken">,
  path: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const response = await fetch(`${normalizeEndpoint(connection.endpoint)}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Token ${connection.apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`SiYuan returned HTTP ${response.status}`)
  const result = (await response.json()) as SiyuanResponse<T>
  if (result.code !== 0) throw new Error(result.msg || "SiYuan API request failed")
  return result.data
}

export async function listSiyuanNotebooks(
  connection: Pick<SiyuanConnection, "endpoint" | "apiToken">,
) {
  const data = await request<{ notebooks: SiyuanNotebook[] }>(
    connection,
    "/api/notebook/lsNotebooks",
  )
  return data.notebooks.filter((notebook) => !notebook.closed)
}

function sqlQuote(value: string) {
  return value.replaceAll("'", "''")
}

function normalizeTerm(term: string) {
  return term.trim().toLocaleLowerCase("en-US").replace(/\s+/g, " ")
}

function markdownEscape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\\", "\\\\")
    .replace(/([`*_{}[\]()#+\-.!|])/g, "\\$1")
    .replaceAll("\n", " ")
}

function entryMarkdown(entry: SiyuanVocabularyEntry) {
  const lines = [`## ${markdownEscape(entry.term)}`]
  if (entry.phonetic) lines.push(`**IPA:** ${markdownEscape(entry.phonetic)}`)
  if (entry.partOfSpeech) lines.push(`**词性:** ${markdownEscape(entry.partOfSpeech)}`)
  if (entry.definition) lines.push(`**释义:** ${markdownEscape(entry.definition)}`)
  if (entry.sentence) lines.push(`**例句:** ${markdownEscape(entry.sentence)}`)
  if (entry.sentenceTranslation) {
    lines.push(`**译文:** ${markdownEscape(entry.sentenceTranslation)}`)
  }
  if (entry.sourceTitle || entry.sourceUrl) {
    const title = markdownEscape(entry.sourceTitle || entry.sourceUrl || "来源")
    lines.push(
      `**来源:** ${title}${entry.sourceUrl ? ` — ${markdownEscape(entry.sourceUrl)}` : ""}`,
    )
  }
  return lines.join("\n\n")
}

function exampleMarkdown(entry: SiyuanVocabularyEntry) {
  const lines: string[] = []
  if (entry.sentence) lines.push(`**例句:** ${markdownEscape(entry.sentence)}`)
  if (entry.sentenceTranslation) {
    lines.push(`**译文:** ${markdownEscape(entry.sentenceTranslation)}`)
  }
  if (entry.sourceTitle || entry.sourceUrl) {
    const title = markdownEscape(entry.sourceTitle || entry.sourceUrl || "来源")
    lines.push(
      `**来源:** ${title}${entry.sourceUrl ? ` — ${markdownEscape(entry.sourceUrl)}` : ""}`,
    )
  }
  return lines.join("\n\n")
}

async function getVocabularyDocumentId(connection: SiyuanConnection) {
  const documentPath = connection.documentPath.trim().startsWith("/")
    ? connection.documentPath.trim()
    : `/${connection.documentPath.trim()}`
  const rows = await request<Array<{ id: string }>>(connection, "/api/query/sql", {
    stmt: `SELECT id FROM blocks WHERE box='${sqlQuote(connection.notebookId)}' AND hpath='${sqlQuote(documentPath)}' AND type='d' LIMIT 1`,
  })
  if (rows[0]?.id) return rows[0].id
  return await request<string>(connection, "/api/filetree/createDocWithMd", {
    notebook: connection.notebookId,
    path: documentPath,
    markdown: "# 生词库",
  })
}

async function findTermBlocks(connection: SiyuanConnection, key: string) {
  const documentPath = connection.documentPath.trim().startsWith("/")
    ? connection.documentPath.trim()
    : `/${connection.documentPath.trim()}`
  return await request<Array<{ id: string; content: string; type: string }>>(
    connection,
    "/api/query/sql",
    {
      stmt: `SELECT id, content, type FROM blocks WHERE box='${sqlQuote(connection.notebookId)}' AND hpath='${sqlQuote(documentPath)}' AND ial LIKE '%${VOCABULARY_KEY_ATTR}="${sqlQuote(key)}"%'`,
    },
  )
}

async function appendMarkdown(connection: SiyuanConnection, parentID: string, markdown: string) {
  const transactions = await request<Array<{ doOperations?: Array<{ id?: string }> }>>(
    connection,
    "/api/block/appendBlock",
    { dataType: "markdown", data: markdown, parentID },
  )
  const ids = transactions
    .flatMap((transaction) => transaction.doOperations ?? [])
    .flatMap((operation) => (operation.id ? [operation.id] : []))
  if (ids.length === 0) throw new Error("SiYuan did not return the inserted block ID")
  return ids
}

async function tagTermBlocks(connection: SiyuanConnection, ids: string[], key: string) {
  await Promise.all(
    ids.map((id) =>
      request(connection, "/api/attr/setBlockAttrs", {
        id,
        attrs: { [VOCABULARY_KEY_ATTR]: key },
      }),
    ),
  )
}

async function saveVocabularyToSiyuanInOrder(
  connection: SiyuanConnection,
  entry: SiyuanVocabularyEntry,
) {
  const term = entry.term.trim()
  if (!term) throw new Error("A word is required")
  const key = `en:${sha256(normalizeTerm(term))}`
  const matches = await findTermBlocks(connection, key)
  const sentence = entry.sentence?.trim()
  const existingHasSentence = sentence
    ? matches.some(
        (block) =>
          normalizeTerm(block.content.replace(/^例句[:：]\s*/u, "")) === normalizeTerm(sentence),
      )
    : true

  if (matches.length > 0) {
    if (existingHasSentence) return "already_saved" as const
    const termBlock = matches.find((block) => block.type === "h") ?? matches[0]!
    const ids = await appendMarkdown(connection, termBlock.id, exampleMarkdown(entry))
    await tagTermBlocks(connection, ids, key)
    return "merged" as const
  }

  const docId = await getVocabularyDocumentId(connection)
  const ids = await appendMarkdown(connection, docId, entryMarkdown(entry))
  await tagTermBlocks(connection, ids, key)
  return "created" as const
}

let saveQueue: Promise<void> = Promise.resolve()

export function saveVocabularyToSiyuan(connection: SiyuanConnection, entry: SiyuanVocabularyEntry) {
  const task = saveQueue.then(() => saveVocabularyToSiyuanInOrder(connection, entry))
  saveQueue = task.then(
    () => undefined,
    () => undefined,
  )
  return task
}
