import type { NoteOriginInput } from "@read-frog/definitions"
import type { SaveToNotebaseOutcome } from "./use-save-to-notebase"
import type { SurfaceByFeature } from "@/types/analytics"
import type { SelectionToolbarCustomAction } from "@/types/config/selection-toolbar"
import { IconBookmarkPlus } from "@tabler/icons-react"
import { useState } from "react"
import { Button } from "@/components/ui/base-ui/button"
import { toastManager } from "@/components/ui/base-ui/toast"
import { SELECTION_TOOLBAR_FOOTER_COMPACT_CLASSES } from "@/components/ui/selection-popover/selection-toolbar-footer-compact"
import { authClient } from "@/utils/auth/auth-client"
import { i18n } from "@/utils/i18n"
import { sendMessage } from "@/utils/message"
import { sanitizeCustomActionNotebaseConnection } from "@/utils/notebase/connection"
import { cn } from "@/utils/styles/utils"
import { useSaveToNotebase } from "./use-save-to-notebase"

export function SaveToNotebaseButton({
  action,
  failed,
  isRunning,
  result,
  surface,
  getNoteOrigin,
  onSave,
}: {
  action: SelectionToolbarCustomAction
  /** The run ended in an error: `result` is only what streamed before it, so it is not saved. */
  failed: boolean
  isRunning: boolean
  result: Record<string, unknown> | null
  surface: SurfaceByFeature["note_save"]
  /** Where the note came from, read when the save starts. */
  getNoteOrigin?: () => NoteOriginInput | null
  /** After a press, with what became of it. */
  onSave?: (outcome: SaveToNotebaseOutcome) => void
}) {
  const [isSavingToSiyuan, setIsSavingToSiyuan] = useState(false)
  const isDictionaryAction = action.outputSchema.some((field) =>
    field.id.endsWith("dictionary-term"),
  )
  const connection = sanitizeCustomActionNotebaseConnection(
    action.notebaseConnection,
    action.outputSchema,
  )
  const { isPending: isSessionPending } = authClient.useSession()
  const { save, isSaving, isAuthenticated, hasCurrentAccount } = useSaveToNotebase()

  const handleClick = () => {
    if (!result) {
      return
    }

    if (isDictionaryAction) {
      const fieldValue = (fieldIdSuffix: string) => {
        const field = action.outputSchema.find((candidate) => candidate.id.endsWith(fieldIdSuffix))
        const value = field ? result[field.name] : undefined
        return typeof value === "string" ? value : ""
      }
      const origin = getNoteOrigin?.() as unknown as { title?: string; url?: string } | null
      setIsSavingToSiyuan(true)
      void sendMessage("saveVocabularyToSiyuan", {
        term: fieldValue("dictionary-term"),
        phonetic: fieldValue("dictionary-phonetic"),
        partOfSpeech: fieldValue("dictionary-part-of-speech"),
        definition: fieldValue("dictionary-definition"),
        sentence: fieldValue("dictionary-context"),
        sentenceTranslation: fieldValue("dictionary-context-translation"),
        sourceTitle: origin?.title,
        sourceUrl: origin?.url,
      })
        .then((outcome) => {
          if (outcome === "card_failed") {
            toastManager.add({ type: "error", title: i18n.t("action.saveToSiyuanCardFailed") })
            onSave?.("saved")
            return
          }
          const titleKey =
            outcome === "created"
              ? "action.saveToSiyuanCreated"
              : outcome === "merged"
                ? "action.saveToSiyuanMerged"
                : "action.saveToSiyuanAlreadySaved"
          toastManager.add({ type: "success", title: i18n.t(titleKey) })
          onSave?.("saved")
        })
        .catch(() => {
          const toastId = toastManager.add({
            type: "error",
            title: i18n.t("action.saveToSiyuanFailed"),
            actionProps: {
              children: i18n.t("action.saveToSiyuanConfigure"),
              onClick: () => {
                toastManager.close(toastId)
                void sendMessage("openOptionsPage", { route: "/preference" })
              },
            },
          })
          onSave?.("failed")
        })
        .finally(() => setIsSavingToSiyuan(false))
      return
    }

    void save({ action, results: [result], surface, origin: getNoteOrigin?.() ?? null }).then(
      (outcome) => onSave?.(outcome),
    )
  }

  const isDisabled = isDictionaryAction
    ? isRunning || failed || !result || isSavingToSiyuan
    : connection
      ? isSessionPending ||
        isRunning ||
        failed ||
        !result ||
        (isAuthenticated && !hasCurrentAccount) ||
        isSaving
      : isSessionPending || isRunning || failed || !result
  const label = isDictionaryAction
    ? isSavingToSiyuan
      ? i18n.t("action.saveToSiyuanSaving")
      : i18n.t("action.saveToSiyuan")
    : connection && isSaving
      ? i18n.t("action.saveToNotebaseSaving")
      : i18n.t("action.saveToNotebase")

  // Shrinks with the footer: the label truncates, then gives way to an icon.
  return (
    <Button
      type="button"
      variant="brand"
      size="sm"
      className={cn("min-w-0 shrink", SELECTION_TOOLBAR_FOOTER_COMPACT_CLASSES.button)}
      title={label}
      disabled={isDisabled}
      onClick={handleClick}
    >
      <IconBookmarkPlus className={SELECTION_TOOLBAR_FOOTER_COMPACT_CLASSES.icon} />
      <span className={cn("truncate", SELECTION_TOOLBAR_FOOTER_COMPACT_CLASSES.label)}>
        {label}
      </span>
    </Button>
  )
}
