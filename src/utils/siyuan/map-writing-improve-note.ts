import type { NoteOriginInput } from "@read-frog/definitions"
import type { SiyuanWritingImproveEntry } from "./client"
import type { SelectionToolbarCustomAction } from "@/types/config/selection-toolbar"

function fieldValue(
  action: SelectionToolbarCustomAction,
  note: Record<string, unknown>,
  suffix: string,
) {
  const field = action.outputSchema.find((candidate) => candidate.id.endsWith(suffix))
  const value = field ? note[field.name] : undefined
  return typeof value === "string" ? value.trim() : ""
}

export function isWritingImproveAction(action: SelectionToolbarCustomAction) {
  return action.outputSchema.some((field) => field.id.endsWith("improve-writing-improved"))
}

export function mapWritingImproveNoteToSiyuan(
  action: SelectionToolbarCustomAction,
  note: Record<string, unknown>,
  origin: NoteOriginInput | null,
): SiyuanWritingImproveEntry {
  const source = origin && "title" in origin ? origin : null
  return {
    original: fieldValue(action, note, "improve-writing-original"),
    setting: fieldValue(action, note, "improve-writing-setting"),
    annotations: fieldValue(action, note, "improve-writing-annotations"),
    improved: fieldValue(action, note, "improve-writing-improved"),
    summary: fieldValue(action, note, "improve-writing-summary"),
    sourceTitle: source?.title,
    sourceUrl: source && "url" in source ? source.url : undefined,
  }
}
