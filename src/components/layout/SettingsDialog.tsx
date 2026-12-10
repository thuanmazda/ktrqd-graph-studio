import { useEffect, useState } from "react"
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RotateCcw,
  Server,
  ShieldCheck,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"
import { useI18n } from "@/i18n/useI18n"
import { useGraphStore } from "@/store/useGraphStore"
import { testAiProviderConnection } from "@/vision"
import {
  DEFAULT_BASE_URL_BY_MODE,
  DEFAULT_MODEL_BY_MODE,
  type VisionProviderConfig,
  type VisionProviderMode,
} from "@/vision/types"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"

export interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface HealthCheckState {
  status: "idle" | "checking" | "healthy" | "unreachable"
  serverAiConfigured: boolean
  providers?: { gemini?: boolean; openai?: boolean; openrouter?: boolean; ollama?: boolean }
  message?: string
}

interface ApiTestState {
  status: "idle" | "testing" | "ok" | "error"
  detail?: string
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const { t, language } = useI18n()
  const visionConfig = useGraphStore((s) => s.visionConfig)
  const snapToGrid = useGraphStore((s) => s.snapToGrid)
  const setVisionConfig = useGraphStore((s) => s.setVisionConfig)
  const setSnapToGrid = useGraphStore((s) => s.setSnapToGrid)
  const resetSettings = useGraphStore((s) => s.resetSettings)

  const [draft, setDraft] = useState<VisionProviderConfig>(visionConfig)
  const [showKey, setShowKey] = useState(false)
  const [apiTest, setApiTest] = useState<ApiTestState>({ status: "idle" })
  const [health, setHealth] = useState<HealthCheckState>({
    status: "idle",
    serverAiConfigured: false,
  })

  useEffect(() => {
    if (open) {
      setDraft(visionConfig)
      setShowKey(false)
      setApiTest({ status: "idle" })
      void checkServerHealth()
    }
  }, [open, visionConfig])

  async function checkServerHealth() {
    setHealth((prev) => ({ ...prev, status: "checking" }))
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 5000)

    try {
      const res = await fetch("/health", { signal: controller.signal })
      if (!res.ok) {
        setHealth({
          status: "unreachable",
          serverAiConfigured: false,
          message: `HTTP ${res.status}`,
        })
        return
      }
      const data = (await res.json()) as {
        ok?: boolean
        aiVisionConfigured?: boolean
        visionConfigured?: boolean
        hasGeminiKey?: boolean
        hasOpenAIKey?: boolean
        providers?: { gemini?: boolean; openai?: boolean; ollama?: boolean }
      }
      const configured = Boolean(
        data.aiVisionConfigured ??
          data.visionConfigured ??
          data.hasGeminiKey ??
          data.hasOpenAIKey ??
          data.providers?.gemini ??
          data.providers?.openai
      )
      setHealth({
        status: "healthy",
        serverAiConfigured: configured,
        providers: data.providers,
      })
    } catch {
      setHealth({
        status: "unreachable",
        serverAiConfigured: false,
      })
    } finally {
      window.clearTimeout(timer)
    }
  }

  function handleModeChange(mode: VisionProviderMode) {
    setApiTest({ status: "idle" })
    setDraft((prev) => {
      const knownDefaults = new Set(Object.values(DEFAULT_MODEL_BY_MODE))
      const shouldResetModel =
        !prev.model.trim() || knownDefaults.has(prev.model.trim())
      const prevDefaultBase = DEFAULT_BASE_URL_BY_MODE[prev.mode] ?? ""
      const shouldResetBase =
        !prev.baseUrl.trim() || prev.baseUrl.trim() === prevDefaultBase
      return {
        ...prev,
        mode,
        model: shouldResetModel ? DEFAULT_MODEL_BY_MODE[mode] : prev.model,
        baseUrl: shouldResetBase
          ? DEFAULT_BASE_URL_BY_MODE[mode] ?? ""
          : prev.baseUrl,
      }
    })
  }

  async function handleTestApiKey() {
    setApiTest({ status: "testing" })
    const res = await testAiProviderConnection(draft)
    setApiTest({
      status: res.ok ? "ok" : "error",
      detail: res.detail,
    })
  }

  function handleSave() {
    setVisionConfig({
      ...draft,
      apiKey: draft.apiKey.trim(),
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim() || DEFAULT_MODEL_BY_MODE[draft.mode],
    })
    toast.success(t.settings.saved)
    onOpenChange(false)
  }

  function handleReset() {
    resetSettings()
    const fresh = useGraphStore.getState().visionConfig
    setDraft(fresh)
    setApiTest({ status: "idle" })
    toast.info(
      language === "vi" ? "Đã khôi phục cài đặt mặc định" : "Settings reset to defaults"
    )
  }

  const needsApiKey =
    draft.mode === "openrouter" ||
    draft.mode === "gemini" ||
    draft.mode === "openai"
  const needsBaseUrl =
    draft.mode === "openrouter" ||
    draft.mode === "openai" ||
    draft.mode === "ollama"
  const needsModel = draft.mode !== "offline"

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t.settings.title}</DialogTitle>
          <DialogDescription>{t.settings.description}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-1">
          {/* Vision Provider Mode */}
          <div className="grid gap-2">
            <Label htmlFor="vision-mode">{t.settings.visionProvider}</Label>
            <Select
              value={draft.mode}
              onValueChange={(v) => handleModeChange(v as VisionProviderMode)}
            >
              <SelectTrigger id="vision-mode" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="offline">
                  {t.settings.providerOffline} (Default)
                </SelectItem>
                <SelectItem value="openrouter">
                  {t.settings.providerOpenRouter}
                </SelectItem>
                <SelectItem value="gemini">{t.settings.providerGemini}</SelectItem>
                <SelectItem value="openai">{t.settings.providerOpenAI}</SelectItem>
                <SelectItem value="ollama">
                  {language === "vi" ? "Ollama (Local Vision)" : "Ollama (Local Vision)"}
                </SelectItem>
                <SelectItem value="server-proxy">
                  {language === "vi"
                    ? "Server Proxy (Render Backend AI)"
                    : "Server Proxy (Render Backend AI)"}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* API Key / Base URL / Model */}
          {needsApiKey && (
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="vision-api-key">
                  {draft.mode === "openrouter"
                    ? t.settings.openrouterKey
                    : draft.mode === "gemini"
                      ? t.settings.geminiKey
                      : t.settings.openaiKey}
                </Label>
                {draft.apiKey && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, apiKey: "" }))
                      setApiTest({ status: "idle" })
                    }}
                    className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground"
                  >
                    <Trash2 className="size-3" />
                    {t.settings.clearKey}
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <Input
                  id="vision-api-key"
                  type={showKey ? "text" : "password"}
                  autoComplete="off"
                  placeholder={
                    draft.mode === "openrouter"
                      ? "sk-or-v1-..."
                      : draft.mode === "gemini"
                        ? "AIza..."
                        : "sk-..."
                  }
                  value={draft.apiKey}
                  onChange={(e) => {
                    setApiTest({ status: "idle" })
                    setDraft((prev) => ({ ...prev, apiKey: e.target.value }))
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                >
                  {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </Button>
              </div>
            </div>
          )}

          {needsBaseUrl && (
            <div className="grid gap-2">
              <Label htmlFor="vision-base-url">
                {draft.mode === "ollama"
                  ? "Ollama Base URL"
                  : t.settings.baseUrlLabel}
              </Label>
              <Input
                id="vision-base-url"
                type="url"
                placeholder={DEFAULT_BASE_URL_BY_MODE[draft.mode] ?? ""}
                value={draft.baseUrl}
                onChange={(e) => {
                  setApiTest({ status: "idle" })
                  setDraft((prev) => ({ ...prev, baseUrl: e.target.value }))
                }}
              />
            </div>
          )}

          {needsModel && (
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="vision-model">{t.settings.visionModel}</Label>
                {draft.mode === "openrouter" && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        model: "nvidia/nemotron-3.5-super-vl:free",
                      }))
                    }
                    className="rounded border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    nvidia/nemotron-3.5-super-vl:free
                  </button>
                )}
              </div>
              <Input
                id="vision-model"
                placeholder={DEFAULT_MODEL_BY_MODE[draft.mode]}
                value={draft.model}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, model: e.target.value }))
                }
              />
            </div>
          )}

          {draft.mode !== "offline" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2 text-xs">
                {apiTest.status === "ok" ? (
                  <>
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                    <span className="truncate font-medium text-emerald-700 dark:text-emerald-400">
                      {t.settings.apiKeyValid}
                      {apiTest.detail ? ` (${apiTest.detail})` : ""}
                    </span>
                  </>
                ) : apiTest.status === "error" ? (
                  <>
                    <AlertTriangle className="size-4 shrink-0 text-destructive" />
                    <span className="truncate font-medium text-destructive">
                      {apiTest.detail || t.settings.apiKeyInvalid}
                    </span>
                  </>
                ) : (
                  <>
                    <KeyRound className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="text-muted-foreground">
                      {language === "vi"
                        ? "Kiểm tra kết nối trước khi lưu"
                        : "Verify key connectivity before saving"}
                    </span>
                  </>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={apiTest.status === "testing"}
                onClick={() => void handleTestApiKey()}
                className="shrink-0 gap-1.5"
              >
                {apiTest.status === "testing" ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Activity className="size-3" />
                )}
                {apiTest.status === "testing"
                  ? t.settings.testingApiKey
                  : t.settings.testApiKey}
              </Button>
            </div>
          )}

          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 shrink-0 text-primary" />
            <span>{t.settings.keyStoredLocally}</span>
          </p>

          <Separator />

          {/* Canvas Snap to Grid */}
          <div className="flex items-center justify-between gap-3">
            <div className="grid gap-0.5">
              <Label htmlFor="snap-to-grid-switch">{t.canvas.snapToGrid}</Label>
              <span className="text-xs text-muted-foreground">
                {language === "vi"
                  ? "Tự động căn đỉnh vào lưới 20px khi kéo thả"
                  : "Automatically align vertices to a 20px grid when dragging"}
              </span>
            </div>
            <Switch
              id="snap-to-grid-switch"
              checked={snapToGrid}
              onCheckedChange={setSnapToGrid}
            />
          </div>

          <Separator />

          {/* Server Proxy /health & Offline OCR Status */}
          <Alert>
            <Server className="size-4" />
            <AlertTitle className="flex items-center justify-between gap-2">
              <span>{t.settings.serverStatus}</span>
              <div className="flex items-center gap-1.5">
                {health.status === "healthy" ? (
                  <>
                    <Badge variant="secondary" className="gap-1">
                      <CheckCircle2 className="size-3 text-emerald-600" />
                      {t.settings.healthy}
                    </Badge>
                    <Badge
                      variant={health.serverAiConfigured ? "default" : "outline"}
                    >
                      {health.serverAiConfigured
                        ? language === "vi"
                          ? "Server AI Vision: Đã cấu hình"
                          : "Server AI Vision: Configured"
                        : language === "vi"
                          ? "Server AI Vision: Chưa có key"
                          : "Server AI Vision: Not configured"}
                    </Badge>
                  </>
                ) : health.status === "checking" ? (
                  <Badge variant="outline">
                    {language === "vi" ? "Đang kiểm tra..." : "Checking..."}
                  </Badge>
                ) : (
                  <Badge variant="outline">
                    {language === "vi" ? "Chưa kết nối" : "Offline"}
                  </Badge>
                )}
              </div>
            </AlertTitle>
            <AlertDescription className="mt-1.5 flex flex-col gap-2">
              <div className="flex w-full items-center justify-between gap-2 text-xs">
                <span>
                  {health.status === "unreachable"
                    ? t.settings.unreachable
                    : `${t.settings.offlineOcrStatus}: ${t.settings.offlineOcrReady}`}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => void checkServerHealth()}
                  className="shrink-0 gap-1"
                >
                  <Activity className="size-3" />
                  {t.settings.testHealth}
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        </div>

        <DialogFooter className="sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={handleReset}
            className="gap-1.5"
          >
            <RotateCcw className="size-4" />
            {language === "vi" ? "Khôi phục mặc định" : "Reset Defaults"}
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t.vision.cancel}
            </Button>
            <Button type="button" onClick={handleSave}>
              {t.settings.save}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
