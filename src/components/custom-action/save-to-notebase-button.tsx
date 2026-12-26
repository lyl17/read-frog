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
import {
  isDictionaryNoteAction,
  mapDictionaryNoteToSiyuan,
} from "@/utils/siyuan/map-dictionary-note"
import {
  isWritingImproveAction,
  mapWritingImproveNoteToSiyuan,
} from "@/utils/siyuan/map-writing-improve-note"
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
  const isDictionaryAction = isDictionaryNoteAction(action)
  const isWritingAction = isWritingImproveAction(action)
  const isSiyuanAction = isDictionaryAction || isWritingAction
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

    if (isWritingAction) {
      setIsSavingToSiyuan(true)
      void sendMessage(
        "saveWritingImproveToSiyuan",
        mapWritingImproveNoteToSiyuan(action, result, getNoteOrigin?.() ?? null),
      )
        .then((response) => {
          if (!response?.saved) {
            throw new Error("The SiYuan save finished without a confirmation from the extension")
          }
          toastManager.add({
            type: "success",
            title: i18n.t("action.saveWritingImproveToSiyuanDone"),
          })
          onSave?.("saved")
        })
        .catch((error: unknown) => {
          const detail = error instanceof Error ? error.message : String(error)
          const isClosedPort = detail.toLowerCase().includes("message port closed")
          toastManager.add({
            type: "error",
            title: i18n.t("action.saveWritingImproveToSiyuanFailed"),
            description: isClosedPort
              ? i18n.t("action.saveWritingImproveMessagePortClosed")
              : detail,
          })
          onSave?.("failed")
        })
        .finally(() => setIsSavingToSiyuan(false))
      return
    }

    if (isDictionaryAction) {
      setIsSavingToSiyuan(true)
      void sendMessage(
        "saveVocabularyToSiyuan",
        mapDictionaryNoteToSiyuan(action, result, getNoteOrigin?.() ?? null),
      )
        .then((outcome) => {
          if (outcome === "card_failed") {
            toastManager.add({ type: "error", title: i18n.t("action.saveToSiyuanCardFailed") })
            onSave?.("saved")
            return
          }
          const titleKey =
            outcome === "created" ? "action.saveToSiyuanCreated" : "action.saveToSiyuanAlreadySaved"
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

  const isDisabled = isSiyuanAction
    ? isRunning || failed || !result || isSavingToSiyuan
    : connection
      ? isSessionPending ||
        isRunning ||
        failed ||
        !result ||
        (isAuthenticated && !hasCurrentAccount) ||
        isSaving
      : isSessionPending || isRunning || failed || !result
  const label = isSiyuanAction
    ? isSavingToSiyuan
      ? i18n.t("action.saveToSiyuanSaving")
      : isWritingAction
        ? i18n.t("action.saveWritingImproveToSiyuan")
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
