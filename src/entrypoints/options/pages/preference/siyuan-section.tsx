import type { SiyuanConnection, SiyuanNotebook } from "@/utils/siyuan/client"
import {
  IconAlertCircle,
  IconBookmarkPlus,
  IconCheck,
  IconEye,
  IconEyeOff,
} from "@tabler/icons-react"
import { useEffect, useState } from "react"
import { storage } from "#imports"
import { Button } from "@/components/ui/base-ui/button"
import { Input } from "@/components/ui/base-ui/input"
import { i18n } from "@/utils/i18n"
import { sendMessage } from "@/utils/message"
import { SIYUAN_CONNECTION_STORAGE_KEY } from "@/utils/siyuan/client"
import { ConfigSection } from "../../components/config-section"

const DEFAULT_ENDPOINT = "http://127.0.0.1:6806"
const DEFAULT_PATH = "/生词本"
const DEFAULT_WRITING_PATH = "/Writing Improve"

type ConnectionStatus = "idle" | "connecting" | "connected" | "failed" | "empty"
type Feedback = "saved" | "saveFailed" | "connectFailed" | "noNotebooks" | "notebookMissing" | null

function normalizeEndpoint(value: string) {
  try {
    const url = new URL(value.trim())
    if (!(["http:", "https:"].includes(url.protocol) && !url.username && !url.password)) {
      return null
    }
    if (url.search || url.hash) return null
    return `${url.origin}${url.pathname.replace(/\/$/, "")}`
  } catch {
    return null
  }
}

function StepHeading({
  number,
  title,
  description,
}: {
  number: string
  title: string
  description: string
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
        {number}
      </span>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-[13px] leading-5 text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}

function getFeedbackText(feedback: Feedback) {
  switch (feedback) {
    case "saved":
      return i18n.t("options.preference.siyuan.saved")
    case "saveFailed":
      return i18n.t("options.preference.siyuan.saveFailed")
    case "connectFailed":
      return i18n.t("options.preference.siyuan.connectFailed")
    case "noNotebooks":
      return i18n.t("options.preference.siyuan.noNotebooks")
    case "notebookMissing":
      return i18n.t("options.preference.siyuan.notebookMissing")
    case null:
      return ""
    default:
      return ""
  }
}

export function SiyuanSection() {
  const [endpoint, setEndpoint] = useState(DEFAULT_ENDPOINT)
  const [apiToken, setApiToken] = useState("")
  const [notebookId, setNotebookId] = useState("")
  const [writingNotebookId, setWritingNotebookId] = useState("")
  const [writingDocumentPath, setWritingDocumentPath] = useState(DEFAULT_WRITING_PATH)
  const [documentPath, setDocumentPath] = useState(DEFAULT_PATH)
  const [notebooks, setNotebooks] = useState<SiyuanNotebook[]>([])
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("idle")
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [isLoadingSettings, setIsLoadingSettings] = useState(true)
  const [isConnecting, setIsConnecting] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isTokenVisible, setIsTokenVisible] = useState(false)

  const normalizedEndpoint = normalizeEndpoint(endpoint)
  const endpointError =
    endpoint.trim() && !normalizedEndpoint
      ? i18n.t("options.preference.siyuan.endpointInvalid")
      : ""
  const isRemoteHttp = (() => {
    if (!normalizedEndpoint) return false
    const url = new URL(normalizedEndpoint)
    return (
      url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname)
    )
  })()

  useEffect(() => {
    void storage
      .getItem<SiyuanConnection>(`local:${SIYUAN_CONNECTION_STORAGE_KEY}`)
      .then(async (connection) => {
        if (!connection) return
        setEndpoint(connection.endpoint)
        setApiToken(connection.apiToken)
        setNotebookId(connection.notebookId)
        setWritingNotebookId(connection.writingNotebookId || connection.notebookId)
        setWritingDocumentPath(connection.writingDocumentPath || DEFAULT_WRITING_PATH)
        setDocumentPath(connection.documentPath || DEFAULT_PATH)

        const savedEndpoint = normalizeEndpoint(connection.endpoint)
        if (!savedEndpoint || !connection.apiToken) return
        setIsConnecting(true)
        setConnectionStatus("connecting")
        try {
          const found = await sendMessage("connectSiyuan", {
            endpoint: savedEndpoint,
            apiToken: connection.apiToken,
          })
          setNotebooks(found)
          const selectedNotebookExists = found.some(
            (notebook) => notebook.id === connection.notebookId,
          )
          setNotebookId(selectedNotebookExists ? connection.notebookId : (found[0]?.id ?? ""))
          const selectedWritingNotebookExists = found.some(
            (notebook) => notebook.id === connection.writingNotebookId,
          )
          setWritingNotebookId(
            selectedWritingNotebookExists
              ? (connection.writingNotebookId ?? "")
              : selectedNotebookExists
                ? connection.notebookId
                : (found[0]?.id ?? ""),
          )
          setConnectionStatus(found.length > 0 ? "connected" : "empty")
          if (found.length === 0) setFeedback("noNotebooks")
          else if (!selectedNotebookExists) setFeedback("notebookMissing")
        } catch {
          setConnectionStatus("failed")
          setFeedback("connectFailed")
        } finally {
          setIsConnecting(false)
        }
      })
      .catch(() => setFeedback("connectFailed"))
      .finally(() => setIsLoadingSettings(false))
  }, [])

  const invalidateConnection = () => {
    setConnectionStatus("idle")
    setNotebooks([])
    setNotebookId("")
    setWritingNotebookId("")
    setFeedback(null)
  }

  const connect = async () => {
    if (!normalizedEndpoint || !apiToken.trim()) return
    setIsConnecting(true)
    setConnectionStatus("connecting")
    setFeedback(null)
    setNotebooks([])
    setNotebookId("")
    try {
      const found = await sendMessage("connectSiyuan", {
        endpoint: normalizedEndpoint,
        apiToken: apiToken.trim(),
      })
      setNotebooks(found)
      setNotebookId(found[0]?.id ?? "")
      setWritingNotebookId(found[0]?.id ?? "")
      setConnectionStatus(found.length > 0 ? "connected" : "empty")
      if (found.length === 0) setFeedback("noNotebooks")
    } catch {
      setConnectionStatus("failed")
      setFeedback("connectFailed")
    } finally {
      setIsConnecting(false)
    }
  }

  const save = async () => {
    if (
      !normalizedEndpoint ||
      !apiToken.trim() ||
      !notebookId ||
      !writingNotebookId ||
      !documentPath.trim() ||
      !writingDocumentPath.trim()
    )
      return
    setIsSaving(true)
    setFeedback(null)
    const connection: SiyuanConnection = {
      endpoint: normalizedEndpoint,
      apiToken: apiToken.trim(),
      notebookId,
      writingNotebookId,
      writingDocumentPath: writingDocumentPath.trim().startsWith("/")
        ? writingDocumentPath.trim()
        : `/${writingDocumentPath.trim()}`,
      documentPath: documentPath.trim().startsWith("/")
        ? documentPath.trim()
        : `/${documentPath.trim()}`,
    }
    try {
      await storage.setItem(`local:${SIYUAN_CONNECTION_STORAGE_KEY}`, connection)
      setFeedback("saved")
    } catch {
      setFeedback("saveFailed")
    } finally {
      setIsSaving(false)
    }
  }

  const connectionBadge =
    connectionStatus === "connected"
      ? {
          label: i18n.t("options.preference.siyuan.connectedBadge"),
          className: "bg-success/10 text-success",
          icon: <IconCheck className="size-3.5" />,
        }
      : connectionStatus === "connecting" || isLoadingSettings
        ? {
            label: i18n.t("options.preference.siyuan.checking"),
            className: "bg-muted text-muted-foreground",
            icon: <span className="size-2 rounded-full bg-muted-foreground/60" />,
          }
        : connectionStatus === "failed" || connectionStatus === "empty"
          ? {
              label: i18n.t("options.preference.siyuan.disconnected"),
              className: "bg-destructive/10 text-destructive",
              icon: <IconAlertCircle className="size-3.5" />,
            }
          : {
              label: i18n.t("options.preference.siyuan.notConnected"),
              className: "bg-muted text-muted-foreground",
              icon: <span className="size-2 rounded-full bg-muted-foreground/50" />,
            }

  const connectionMessage =
    feedback === "connectFailed" || feedback === "noNotebooks" || feedback === "notebookMissing"
      ? getFeedbackText(feedback)
      : connectionStatus === "connected"
        ? i18n.t("options.preference.siyuan.connected")
        : ""
  const saveMessage =
    feedback === "saved" || feedback === "saveFailed" ? getFeedbackText(feedback) : ""
  const canConnect =
    Boolean(normalizedEndpoint && apiToken.trim()) && !isConnecting && !isLoadingSettings
  const canSave =
    Boolean(
      normalizedEndpoint &&
      apiToken.trim() &&
      notebookId &&
      writingNotebookId &&
      documentPath.trim() &&
      writingDocumentPath.trim() &&
      connectionStatus === "connected",
    ) &&
    !isSaving &&
    !isLoadingSettings

  return (
    <ConfigSection title={i18n.t("options.preference.siyuan.title")}>
      <div className="max-w-3xl space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/[0.035] px-4 py-3.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <IconBookmarkPlus className="size-5" />
          </span>
          <p className="pt-0.5 text-[13px] leading-5 text-muted-foreground">
            {i18n.t("options.preference.siyuan.description")}
          </p>
        </div>

        <section className="rounded-xl border border-border/80 bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <StepHeading
              number="1"
              title={i18n.t("options.preference.siyuan.connectionTitle")}
              description={i18n.t("options.preference.siyuan.connectionDescription")}
            />
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${connectionBadge.className}`}
            >
              {connectionBadge.icon}
              {connectionBadge.label}
            </span>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              {i18n.t("options.preference.siyuan.endpoint")}
              <Input
                value={endpoint}
                aria-invalid={Boolean(endpointError)}
                placeholder={DEFAULT_ENDPOINT}
                autoComplete="url"
                onChange={(event) => {
                  setEndpoint(event.currentTarget.value)
                  invalidateConnection()
                }}
              />
              {endpointError ? (
                <span className="text-xs font-normal text-destructive">{endpointError}</span>
              ) : isRemoteHttp ? (
                <span className="text-xs font-normal text-warning">
                  {i18n.t("options.preference.siyuan.insecureRemoteWarning")}
                </span>
              ) : null}
            </label>

            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              {i18n.t("options.preference.siyuan.apiToken")}
              <span className="relative block">
                <Input
                  type={isTokenVisible ? "text" : "password"}
                  value={apiToken}
                  autoComplete="off"
                  className="pr-11"
                  onChange={(event) => {
                    setApiToken(event.currentTarget.value)
                    invalidateConnection()
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
                  aria-label={i18n.t(
                    isTokenVisible
                      ? "options.preference.siyuan.hideToken"
                      : "options.preference.siyuan.showToken",
                  )}
                  title={i18n.t(
                    isTokenVisible
                      ? "options.preference.siyuan.hideToken"
                      : "options.preference.siyuan.showToken",
                  )}
                  onClick={() => setIsTokenVisible((visible) => !visible)}
                >
                  {isTokenVisible ? (
                    <IconEyeOff className="size-4" />
                  ) : (
                    <IconEye className="size-4" />
                  )}
                </Button>
              </span>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={!canConnect}
              onClick={() => void connect()}
            >
              {isConnecting
                ? i18n.t("options.preference.siyuan.connecting")
                : i18n.t("options.preference.siyuan.connect")}
            </Button>
            <span
              role="status"
              className={`min-h-5 text-sm ${feedback === "connectFailed" ? "text-destructive" : feedback === "noNotebooks" || feedback === "notebookMissing" ? "text-warning" : "text-muted-foreground"}`}
            >
              {connectionMessage}
            </span>
          </div>
        </section>

        <section className="rounded-xl border border-border/80 bg-card p-4 sm:p-5">
          <StepHeading
            number="2"
            title={i18n.t("options.preference.siyuan.destinationTitle")}
            description={i18n.t("options.preference.siyuan.destinationDescription")}
          />

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              {i18n.t("options.preference.siyuan.notebook")}
              <select
                className="h-9 rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
                value={notebookId}
                disabled={connectionStatus !== "connected" || notebooks.length === 0}
                onChange={(event) => {
                  setNotebookId(event.currentTarget.value)
                  setFeedback(null)
                }}
              >
                {notebooks.length === 0 ? (
                  <option value="">{i18n.t("options.preference.siyuan.connectFirst")}</option>
                ) : null}
                {notebooks.map((notebook) => (
                  <option key={notebook.id} value={notebook.id}>
                    {notebook.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              {i18n.t("options.preference.siyuan.path")}
              <Input
                value={documentPath}
                placeholder={DEFAULT_PATH}
                aria-invalid={connectionStatus === "connected" && !documentPath.trim()}
                onChange={(event) => {
                  setDocumentPath(event.currentTarget.value)
                  setFeedback(null)
                }}
              />
              <span
                className={`text-xs font-normal ${connectionStatus === "connected" && !documentPath.trim() ? "text-destructive" : "text-muted-foreground"}`}
              >
                {connectionStatus === "connected" && !documentPath.trim()
                  ? i18n.t("options.preference.siyuan.pathRequired")
                  : i18n.t("options.preference.siyuan.pathHint")}
              </span>
            </label>
          </div>

          <div className="mt-5 grid gap-4 border-t border-border/70 pt-4 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              {i18n.t("options.preference.siyuan.writingNotebook")}
              <select
                className="h-9 rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
                value={writingNotebookId}
                disabled={connectionStatus !== "connected" || notebooks.length === 0}
                onChange={(event) => {
                  setWritingNotebookId(event.currentTarget.value)
                  setFeedback(null)
                }}
              >
                {notebooks.length === 0 ? (
                  <option value="">{i18n.t("options.preference.siyuan.connectFirst")}</option>
                ) : null}
                {notebooks.map((notebook) => (
                  <option key={notebook.id} value={notebook.id}>
                    {notebook.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              {i18n.t("options.preference.siyuan.writingPath")}
              <Input
                value={writingDocumentPath}
                placeholder={DEFAULT_WRITING_PATH}
                aria-invalid={connectionStatus === "connected" && !writingDocumentPath.trim()}
                onChange={(event) => {
                  setWritingDocumentPath(event.currentTarget.value)
                  setFeedback(null)
                }}
              />
              <span className="text-xs font-normal text-muted-foreground">
                {i18n.t("options.preference.siyuan.writingPathHint")}
              </span>
            </label>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border/70 pt-4">
            <Button type="button" disabled={!canSave} onClick={() => void save()}>
              {isSaving
                ? i18n.t("options.preference.siyuan.saving")
                : i18n.t("options.preference.siyuan.save")}
            </Button>
            {feedback === "saved" || feedback === "saveFailed" ? (
              <span
                role="status"
                className={`text-sm ${feedback === "saveFailed" ? "text-destructive" : "text-success"}`}
              >
                {feedback === "saved" ? <IconCheck className="mr-1 inline size-4" /> : null}
                {saveMessage}
              </span>
            ) : null}
          </div>
        </section>
      </div>
    </ConfigSection>
  )
}
