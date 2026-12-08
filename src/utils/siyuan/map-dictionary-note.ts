import type { NoteOriginInput } from "@read-frog/definitions"
import type { SiyuanVocabularyEntry } from "./client"
import type { SelectionToolbarCustomAction } from "@/types/config/selection-toolbar"

type DictionaryNote = Record<string, unknown>

function fieldValue(
  action: SelectionToolbarCustomAction,
  note: DictionaryNote,
  suffix: string,
): string | undefined {
  const field = action.outputSchema.find((candidate) => candidate.id.endsWith(suffix))
  const value = field ? note[field.name] : undefined
  if (typeof value === "number") return String(value)
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

export function isDictionaryNoteAction(action: SelectionToolbarCustomAction) {
  return action.outputSchema.some((field) => field.id.endsWith("dictionary-term"))
}

export function mapDictionaryNoteToSiyuan(
  action: SelectionToolbarCustomAction,
  note: DictionaryNote,
  origin: NoteOriginInput | null,
): SiyuanVocabularyEntry {
  const source = origin && "title" in origin ? origin : null

  return {
    term: fieldValue(action, note, "dictionary-term") ?? "",
    phonetic: fieldValue(action, note, "dictionary-phonetic"),
    partOfSpeech: fieldValue(action, note, "dictionary-part-of-speech"),
    definition: fieldValue(action, note, "dictionary-definition"),
    sentence: fieldValue(action, note, "dictionary-context"),
    sentenceTerm: fieldValue(action, note, "dictionary-context-term"),
    sentenceTranslation: fieldValue(action, note, "dictionary-context-translation"),
    memoryTips: fieldValue(action, note, "dictionary-memory-tips"),
    difficulty: fieldValue(action, note, "dictionary-difficulty"),
    sourceTitle: source?.title,
    sourceUrl: source && "url" in source ? source.url : undefined,
  }
}
