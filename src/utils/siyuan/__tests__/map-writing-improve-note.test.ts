import { describe, expect, it } from "vitest"
import { CUSTOM_ACTION_TEMPLATES } from "@/utils/constants/custom-action-templates"
import { mapWritingImproveNoteToSiyuan } from "../map-writing-improve-note"

describe("mapWritingImproveNoteToSiyuan", () => {
  it("keeps the new learning notes field when mapping the writing result", () => {
    const action = CUSTOM_ACTION_TEMPLATES.find(
      (template) => template.id === "improve-writing",
    )!.createAction("test-provider")
    const note = Object.fromEntries(
      action.outputSchema.map((field) => [field.name, "value:" + field.id]),
    )

    expect(mapWritingImproveNoteToSiyuan(action, note, null).learningNotes).toBe(
      "value:improve-writing-learning",
    )
  })
})
