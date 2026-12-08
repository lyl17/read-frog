import type { SiyuanConnection, SiyuanNotebook } from "@/utils/siyuan/client"
import { storage } from "#imports"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/base-ui/button"
import { Input } from "@/components/ui/base-ui/input"
import { i18n } from "@/utils/i18n"
import { sendMessage } from "@/utils/message"
import { SIYUAN_CONNECTION_STORAGE_KEY } from "@/utils/siyuan/client"
import { ConfigItem } from "../../../components/config-item"
import { ConfigSection } from "../../../components/config-section"

const DEFAULT_ENDPOINT = "http://127.0.0.1:6806"
const DEFAULT_PATH = "/生词本"

export function SiyuanSection() {
  const [endpoint, setEndpoint] = useState(DEFAULT_ENDPOINT)
  const [apiToken, setApiToken] = useState("")
  const [notebookId, setNotebookId] = useState("")
  const [documentPath, setDocumentPath] = useState(DEFAULT_PATH)
  const [notebooks, setNotebooks] = useState<SiyuanNotebook[]>([])
  const [isConnecting, setIsConnecting] = useState(false)
  const [status, setStatus] = useState("")

  useEffect(() => {
    void storage
      .getItem<SiyuanConnection>(`local:${SIYUAN_CONNECTION_STORAGE_KEY}`)
      .then((connection) => {
        if (!connection) return
        setEndpoint(connection.endpoint)
        setApiToken(connection.apiToken)
        setNotebookId(connection.notebookId)
        setDocumentPath(connection.documentPath || DEFAULT_PATH)
      })
  }, [])

  const connect = async () => {
    setIsConnecting(true)
    setStatus("")
    try {
      const found = await sendMessage("connectSiyuan", { endpoint, apiToken })
      setNotebooks(found)
      if (!found.some((notebook) => notebook.id === notebookId)) {
        setNotebookId(found[0]?.id ?? "")
      }
      setStatus(i18n.t("options.preference.siyuan.connected"))
    } catch {
      setStatus(i18n.t("options.preference.siyuan.connectFailed"))
    } finally {
      setIsConnecting(false)
    }
  }

  const save = async () => {
    if (!endpoint.trim() || !apiToken.trim() || !notebookId || !documentPath.trim()) return
    const connection: SiyuanConnection = {
      endpoint: endpoint.trim().replace(/\/+$/, ""),
      apiToken: apiToken.trim(),
      notebookId,
      documentPath: documentPath.trim().startsWith("/")
        ? documentPath.trim()
        : `/${documentPath.trim()}`,
    }
    await storage.setItem(`local:${SIYUAN_CONNECTION_STORAGE_KEY}`, connection)
    setStatus(i18n.t("options.preference.siyuan.saved"))
  }

  return (
    <ConfigSection title={i18n.t("options.preference.siyuan.title")}>
      <ConfigItem
        description={i18n.t("options.preference.siyuan.description")}
        orientation="vertical"
      >
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            {i18n.t("options.preference.siyuan.endpoint")}
            <Input value={endpoint} onChange={(event) => setEndpoint(event.currentTarget.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {i18n.t("options.preference.siyuan.apiToken")}
            <Input
              type="password"
              value={apiToken}
              autoComplete="off"
              onChange={(event) => setApiToken(event.currentTarget.value)}
            />
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <Button type="button" variant="outline" disabled={isConnecting} onClick={() => void connect()}>
              {isConnecting
                ? i18n.t("options.preference.siyuan.connecting")
                : i18n.t("options.preference.siyuan.connect")}
            </Button>
            {notebooks.length > 0 && (
              <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm">
                {i18n.t("options.preference.siyuan.notebook")}
                <select
                  className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm"
                  value={notebookId}
                  onChange={(event) => setNotebookId(event.currentTarget.value)}
                >
                  {notebooks.map((notebook) => (
                    <option key={notebook.id} value={notebook.id}>
                      {notebook.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label className="flex flex-col gap-1 text-sm">
            {i18n.t("options.preference.siyuan.path")}
            <Input
              value={documentPath}
              placeholder={DEFAULT_PATH}
              onChange={(event) => setDocumentPath(event.currentTarget.value)}
            />
          </label>
          <div className="flex items-center gap-3">
            <Button type="button" disabled={!notebookId || !apiToken.trim()} onClick={() => void save()}>
              {i18n.t("options.preference.siyuan.save")}
            </Button>
            <span role="status" className="text-sm text-muted-foreground">{status}</span>
          </div>
        </div>
      </ConfigItem>
    </ConfigSection>
  )
}
