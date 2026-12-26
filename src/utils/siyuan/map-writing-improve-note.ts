import type { NoteOriginInput } from "@read-frog/definitions"
import type { SiyuanWritingImproveEntry } from "./client"
import type { SelectionToolbarCustomAction } from "@/types/config/selection-toolbar"
import { BUILT_IN_IMPROVE_WRITING_ACTION_ID } from "@/utils/constants/custom-action"

function fieldValue(
  action: SelectionToolbarCustomAction,
  note: Record<string, unknown>,
  suffix: string,
  fieldIndex: number,
) {
  const field =
    action.outputSchema.find((candidate) => candidate.id.toLowerCase().endsWith(suffix)) ??
    action.outputSchema[fieldIndex]
  const value = field ? note[field.name] : undefined
  return typeof value === "string" ? value.trim() : ""
}

export function isWritingImproveAction(action: SelectionToolbarCustomAction) {
  const normalizedName = action.name.trim().toLocaleLowerCase().replace(/\s+/gu, " ")
  return (
    action.id === BUILT_IN_IMPROVE_WRITING_ACTION_ID ||
    normalizedName.includes("improve writing") ||
    normalizedName.includes("writing improve") ||
    normalizedName.includes("改善写作") ||
    normalizedName.includes("写作润色") ||
    action.outputSchema.some((field) => field.id.toLowerCase().endsWith("improve-writing-improved"))
  )
}

export function mapWritingImproveNoteToSiyuan(
  action: SelectionToolbarCustomAction,
  note: Record<string, unknown>,
  origin: NoteOriginInput | null,
): SiyuanWritingImproveEntry {
  const source = origin && "title" in origin ? origin : null
  return {
    original: fieldValue(action, note, "improve-writing-original", 0),
    setting: fieldValue(action, note, "improve-writing-setting", 1),
    annotations: fieldValue(action, note, "improve-writing-annotations", 2),
    improved: fieldValue(action, note, "improve-writing-improved", 3),
    summary: fieldValue(action, note, "improve-writing-summary", 4),
    learningNotes: fieldValue(action, note, "improve-writing-learning", 5),
    sourceTitle: source?.title,
    sourceUrl: source && "url" in source ? source.url : undefined,
  }
}
