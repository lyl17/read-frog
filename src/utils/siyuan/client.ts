import { sha256 } from "js-sha256"
import { storage } from "#imports"

export interface SiyuanConnection {
  endpoint: string
  apiToken: string
  notebookId: string
  documentPath: string
  writingNotebookId?: string
  writingDocumentPath?: string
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
  sentenceTerm?: string
  sentenceTranslation?: string
  memoryTips?: string
  difficulty?: string
  sourceTitle?: string
  sourceUrl?: string
}

export interface SiyuanWritingImproveEntry {
  original: string
  setting?: string
  annotations?: string
  improved: string
  summary?: string
  learningNotes?: string
  sourceTitle?: string
  sourceUrl?: string
}

interface SiyuanResponse<T> {
  code: number
  msg: string
  data: T
}

const VOCABULARY_KEY_ATTR = "custom-readfrog-word-key"
// SiYuan stores document-based quick cards in its built-in review deck.
const SIYUAN_BUILTIN_FLASHCARD_DECK_ID = "20230218211946-2kw8jgx"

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
    signal: AbortSignal.timeout(12_000),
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

function sentenceTermParts(sentenceTerm?: string) {
  if (!sentenceTerm) return []
  try {
    const parsed: unknown = JSON.parse(sentenceTerm)
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((item) =>
      typeof item === "object" &&
      item !== null &&
      "text" in item &&
      typeof item.text === "string" &&
      item.text.trim()
        ? [item.text]
        : [],
    )
  } catch {
    return []
  }
}

function exampleWithHighlightedTerm(sentence: string, term: string, sentenceTerm?: string) {
  const parts = sentenceTermParts(sentenceTerm)
  const targets = parts.length > 0 ? parts : [term]
  const lowerSentence = sentence.toLocaleLowerCase("en-US")
  const spans: Array<{ start: number; end: number }> = []
  let searchFrom = 0

  for (const target of targets) {
    const normalizedTarget = target.trim()
    if (!normalizedTarget) continue
    const index = lowerSentence.indexOf(normalizedTarget.toLocaleLowerCase("en-US"), searchFrom)
    if (index < 0) continue
    spans.push({ start: index, end: index + normalizedTarget.length })
    searchFrom = index + normalizedTarget.length
  }

  if (spans.length === 0) return markdownEscape(sentence)

  const lines: string[] = []
  let cursor = 0
  for (const span of spans) {
    lines.push(markdownEscape(sentence.slice(cursor, span.start)))
    lines.push(`**${markdownEscape(sentence.slice(span.start, span.end))}**`)
    cursor = span.end
  }
  lines.push(markdownEscape(sentence.slice(cursor)))
  return lines.join("")
}

function exampleBlock(entry: SiyuanVocabularyEntry) {
  const lines: string[] = []
  if (entry.sentence) {
    lines.push(
      `> **例句**　${exampleWithHighlightedTerm(entry.sentence, entry.term, entry.sentenceTerm)}`,
    )
  }
  if (entry.sentenceTranslation) {
    lines.push(`> *${markdownEscape(entry.sentenceTranslation)}*`)
  }
  return lines.join("\n>\n")
}

function normalizePhonetic(value: string) {
  const phonetic = value
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .trim()
  return phonetic ? `/${markdownEscape(phonetic)}/` : null
}

function sourceMarkdown(entry: SiyuanVocabularyEntry) {
  if (!entry.sourceTitle && !entry.sourceUrl) return null

  const title = markdownEscape(entry.sourceTitle || "查看原文")
  if (!entry.sourceUrl) return `**来源** · ${title}`

  const url = entry.sourceUrl.trim().replaceAll(" ", "%20").replaceAll(">", "%3E")
  let sourceLabel = "查看原文"
  try {
    sourceLabel = new URL(entry.sourceUrl).hostname.replace(/^www\./, "")
  } catch {
    // Keep the compact fallback label for non-standard source URLs.
  }
  return `[↗ ${markdownEscape(sourceLabel)}](<${url}>)`
}

function entryMarkdown(entry: SiyuanVocabularyEntry) {
  const lines = [`## ${markdownEscape(entry.term)}`]
  // Normalize both plain IPA and model output with repeated delimiters to /.../.
  const pronunciation = entry.phonetic ? normalizePhonetic(entry.phonetic) : null
  const partOfSpeech = entry.partOfSpeech ? `*${markdownEscape(entry.partOfSpeech)}*` : null
  const difficulty = entry.difficulty ? `CEFR ${markdownEscape(entry.difficulty)}` : null
  const metadata = [pronunciation, partOfSpeech, difficulty].filter(Boolean)
  if (metadata.length > 0) {
    lines.push(metadata.join("　·　"))
  }
  if (entry.definition) {
    lines.push(`**释义**\n${markdownEscape(entry.definition)}`)
  }
  if (entry.sentence || entry.sentenceTranslation) {
    lines.push(`---\n\n${exampleBlock(entry)}`)
  }
  const sentenceTermPartsValue = sentenceTermParts(entry.sentenceTerm)
  if (sentenceTermPartsValue.length > 0) {
    lines.push(`**句中词形**　${markdownEscape(sentenceTermPartsValue.join(" · "))}`)
  }
  if (entry.memoryTips?.trim()) {
    const tips = entry.memoryTips
      .split(/\r?\n/u)
      .map((tip) => tip.trim())
      .filter(Boolean)
      .slice(0, 3)
      .map((tip) => `- ${markdownEscape(tip)}`)
    if (tips.length > 0) lines.push(`**记忆技巧**\n${tips.join("\n")}`)
  }
  const source = sourceMarkdown(entry)
  if (source) lines.push(source)
  return lines.join("\n\n")
}

async function getOrCreateDocumentId(
  connection: SiyuanConnection,
  notebookId: string,
  path: string,
  title: string,
) {
  const documentPath = normalizeDocumentPath(path)
  const rows = await request<Array<{ id: string }>>(connection, "/api/query/sql", {
    stmt: `SELECT id FROM blocks WHERE box='${sqlQuote(notebookId)}' AND hpath='${sqlQuote(documentPath)}' AND type='d' LIMIT 1`,
  })
  if (rows[0]?.id) return rows[0].id
  return await request<string>(connection, "/api/filetree/createDocWithMd", {
    notebook: notebookId,
    path: documentPath,
    markdown: `# ${title}`,
  })
}

async function getVocabularyDocumentId(connection: SiyuanConnection) {
  return await getOrCreateDocumentId(
    connection,
    connection.notebookId,
    connection.documentPath,
    "生词库",
  )
}

async function findTermBlocks(connection: SiyuanConnection, key: string, term: string) {
  const documentPath = normalizeDocumentPath(connection.documentPath)
  const headings = await request<Array<{ id: string; content: string; ial: string | null }>>(
    connection,
    "/api/query/sql",
    {
      stmt: `SELECT id, content, ial FROM blocks WHERE box='${sqlQuote(connection.notebookId)}' AND hpath='${sqlQuote(documentPath)}' AND type='h' LIMIT 2147483647`,
    },
  )
  const normalizedTerm = normalizeTerm(term)
  return headings.filter(
    (heading) =>
      heading.ial?.includes(`${VOCABULARY_KEY_ATTR}="${key}"`) ||
      normalizeTerm(heading.content) === normalizedTerm,
  )
}

function normalizeDocumentPath(value: string) {
  const path = value.trim()
  return path.startsWith("/") ? path : `/${path}`
}

async function findVocabularyHeadingIds(connection: SiyuanConnection) {
  const documentPath = normalizeDocumentPath(connection.documentPath)
  const rows = await request<Array<{ id: string }>>(connection, "/api/query/sql", {
    stmt: `SELECT id FROM blocks WHERE box='${sqlQuote(connection.notebookId)}' AND hpath='${sqlQuote(documentPath)}' AND type='h' AND ial LIKE '%${VOCABULARY_KEY_ATTR}=%' LIMIT 2147483647`,
  })
  return rows.map((row) => row.id)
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

function cleanWritingText(value: string) {
  return value
    .replace(/&(?:#x0*20|#32|nbsp);/giu, " ")
    .replace(/\r\n?/gu, "\n")
    .trim()
}

function writingTextMarkdown(value: string) {
  return cleanWritingText(value)
    .split("\n")
    .map((line) => markdownEscape(line.trim()))
    .filter(Boolean)
    .join("\n\n")
}

function parseWritingAnnotations(value: string): Array<Record<string, unknown>> | null {
  const cleaned = cleanWritingText(value)
  const candidates = [
    cleaned,
    // Some model responses lose the opening quote or turn `\\t` into a tab
    // at the start of the first `text` key. Recover that common JSON defect.
    cleaned.replace(/\s+/gu, " ").replace(/([{,]\s*)ext"\s*:/gu, '$1"text":'),
  ]

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate)
      if (
        Array.isArray(parsed) &&
        parsed.every((item) => typeof item === "object" && item !== null && !Array.isArray(item))
      ) {
        return parsed as Array<Record<string, unknown>>
      }
    } catch {
      // Try the next representation; unparsed model text is handled below.
    }
  }
  return null
}

function writingAnnotationsMarkdown(value: string) {
  const parsed = parseWritingAnnotations(value)
  if (parsed) {
    const items = parsed.flatMap((item) => {
      const text = typeof item.text === "string" ? item.text.trim() : ""
      const fix = typeof item.fix === "string" ? item.fix.trim() : ""
      const note = typeof item.note === "string" ? item.note.trim() : ""
      if (!text && !fix && !note) return []

      const change = fix
        ? "**" + markdownEscape(text || "原文") + "** → **" + markdownEscape(fix) + "**"
        : text
          ? "**" + markdownEscape(text) + "**"
          : ""
      const explanation = note ? "\n   - " + markdownEscape(note) : ""
      return ["1. " + (change || markdownEscape(note)) + explanation]
    })
    return items.join("\n")
  }
  return writingTextMarkdown(value)
}

function writingQuoteMarkdown(value: string) {
  return cleanWritingText(value)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => "> " + markdownEscape(line))
    .join("\n")
}

function writingLearningMarkdown(value: string) {
  const lines = cleanWritingText(value)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .reduce<string[]>((items, line) => {
      if (/^(?:例|例句|example)\s*[：:]/iu.test(line) && items.length > 0) {
        items[items.length - 1] += "；" + line
      } else {
        items.push(line)
      }
      return items
    }, [])

  return lines
    .map((line) => {
      const separator = line.search(/\s+[—–]\s+/u)
      if (separator < 0) return "- " + markdownEscape(line)
      const pattern = line.slice(0, separator).trim()
      const detail = line.slice(separator).trim()
      return "- **" + markdownEscape(pattern) + "** " + markdownEscape(detail)
    })
    .join("\n")
}

function writingImproveTimestamp(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0")
  return (
    date.getFullYear() +
    "年" +
    (date.getMonth() + 1) +
    "月" +
    date.getDate() +
    "日 " +
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes())
  )
}

function writingImproveMarkdown(entry: SiyuanWritingImproveEntry) {
  const lines = ["## ✍️ 写作记录 · " + writingImproveTimestamp(new Date())]
  if (entry.setting?.trim()) lines.push("> 🎯 " + writingTextMarkdown(entry.setting))
  if (entry.original.trim()) lines.push("### 原文\n" + writingQuoteMarkdown(entry.original))
  if (entry.annotations?.trim()) {
    const annotations = writingAnnotationsMarkdown(entry.annotations)
    if (annotations) lines.push("### 修改讲解\n" + annotations)
  }
  if (entry.improved.trim()) {
    lines.push("### 润色版本\n" + writingQuoteMarkdown(entry.improved))
  }
  if (entry.summary?.trim()) lines.push("### 一句话总结\n" + writingTextMarkdown(entry.summary))
  if (entry.learningNotes?.trim()) {
    lines.push("### 搭配与句式积累\n" + writingLearningMarkdown(entry.learningNotes))
  }
  if (entry.sourceTitle || entry.sourceUrl) {
    const source = entry.sourceTitle ? markdownEscape(entry.sourceTitle) : "原文页面"
    const url = entry.sourceUrl?.trim()
    lines.push(
      url
        ? "### 来源\n[" + source + "](<" + url.replaceAll(" ", "%20").replaceAll(">", "%3E") + ">)"
        : "### 来源\n" + source,
    )
  }
  return lines.join("\n\n")
}

export async function saveWritingImproveToSiyuan(
  connection: SiyuanConnection,
  entry: SiyuanWritingImproveEntry,
): Promise<{ saved: true }> {
  if (!entry.original.trim() && !entry.improved.trim()) throw new Error("Writing result is empty")
  const notebookId = connection.writingNotebookId || connection.notebookId
  const documentPath = normalizeDocumentPath(connection.writingDocumentPath || "/Writing Improve")
  let docId: string
  try {
    docId = await getOrCreateDocumentId(connection, notebookId, documentPath, "Writing Improve")
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(
      `Could not find or create ${documentPath} in the selected SiYuan notebook: ${detail}`,
      { cause: error },
    )
  }

  try {
    await appendMarkdown(connection, docId, writingImproveMarkdown(entry))
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`Found ${documentPath}, but could not write the result: ${detail}`, {
      cause: error,
    })
  }
  return { saved: true }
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

async function createVocabularyFlashcard(connection: SiyuanConnection, headingBlockId: string) {
  await request(connection, "/api/riff/addRiffCards", {
    deckID: SIYUAN_BUILTIN_FLASHCARD_DECK_ID,
    blockIDs: [headingBlockId],
  })
}

async function backfillVocabularyFlashcards(
  connection: SiyuanConnection,
  currentHeadingId: string,
) {
  const scope = sha256(
    `${normalizeEndpoint(connection.endpoint)}|${connection.notebookId}|${normalizeDocumentPath(connection.documentPath)}`,
  )
  const backfillKey: `local:${string}` = `local:readFrogSiyuanFlashcardsBackfilled:${scope}`
  if (await storage.getItem<boolean>(backfillKey)) {
    return
  }

  // The current word is carded separately before this legacy backfill. Keep
  // older vocabulary from blocking the newly saved word's card creation.
  const headingIds = (await findVocabularyHeadingIds(connection)).filter(
    (id) => id !== currentHeadingId,
  )

  // Keep individual kernel requests small; adding an existing card is idempotent.
  for (let index = 0; index < headingIds.length; index += 100) {
    await request(connection, "/api/riff/addRiffCards", {
      deckID: SIYUAN_BUILTIN_FLASHCARD_DECK_ID,
      blockIDs: headingIds.slice(index, index + 100),
    })
  }
  await storage.setItem(backfillKey, true)
}

async function createFlashcardForTerm(connection: SiyuanConnection, headingBlockId: string) {
  try {
    // Make the requested word's card the primary operation. The legacy batch
    // can contain stale or otherwise invalid blocks; that must not prevent a
    // newly saved vocabulary item from being carded.
    await createVocabularyFlashcard(connection, headingBlockId)
  } catch (error) {
    console.warn("[Read Frog] SiYuan flashcard creation failed", {
      headingBlockId,
      error,
    })
    return false
  }

  try {
    await backfillVocabularyFlashcards(connection, headingBlockId)
  } catch (error) {
    // Legacy cards are best effort and can be retried on a later save.
    console.warn("[Read Frog] SiYuan legacy flashcard backfill failed", { error })
  }
  return true
}

async function saveVocabularyToSiyuanInOrder(
  connection: SiyuanConnection,
  entry: SiyuanVocabularyEntry,
) {
  const term = entry.term.trim()
  if (!term) throw new Error("A word is required")
  const key = `en:${sha256(normalizeTerm(term))}`
  const matches = await findTermBlocks(connection, key, term)
  if (matches.length > 0) return "already_saved"

  const docId = await getVocabularyDocumentId(connection)
  const ids = await appendMarkdown(connection, docId, entryMarkdown(entry))
  await tagTermBlocks(connection, ids, key)
  // SiYuan returns IDs in insertion order; our new vocabulary Markdown starts
  // with its heading, so this is the exact block the flashcard should use.
  const headingBlockId = ids[0]
  if (!headingBlockId) return "card_failed"
  return (await createFlashcardForTerm(connection, headingBlockId)) ? "created" : "card_failed"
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
