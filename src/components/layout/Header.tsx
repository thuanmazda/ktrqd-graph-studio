import {
  ArrowUpRight,
  ChevronDown,
  CirclePlus,
  Download,
  Eraser,
  HelpCircle,
  KeyRound,
  Languages,
  Moon,
  MousePointer2,
  Network,
  PenTool,
  Redo2,
  ScanLine,
  Settings,
  Sun,
  Trash2,
  Undo2,
} from "lucide-react"
import { GRAPH_PRESETS } from "@/engine"
import { useI18n } from "@/i18n/useI18n"
import { useGraphStore, type ToolMode } from "@/store/useGraphStore"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { GuideTab } from "@/components/layout/GuideDialog"

export interface HeaderProps {
  onOpenVision: () => void
  onOpenExport: () => void
  onOpenSettings: () => void
  onOpenGuide: (tab?: GuideTab) => void
}

export function Header({
  onOpenVision,
  onOpenExport,
  onOpenSettings,
  onOpenGuide,
}: HeaderProps) {
  const { t, language } = useI18n()

  const activePresetId = useGraphStore((s) => s.activePresetId)
  const past = useGraphStore((s) => s.past)
  const future = useGraphStore((s) => s.future)
  const toolMode = useGraphStore((s) => s.toolMode)
  const theme = useGraphStore((s) => s.theme)
  const visionConfig = useGraphStore((s) => s.visionConfig)

  const hasAiKey =
    visionConfig.mode !== "offline" &&
    (visionConfig.mode === "server-proxy" ||
      visionConfig.mode === "ollama" ||
      Boolean(visionConfig.apiKey.trim()))

  const loadPreset = useGraphStore((s) => s.loadPreset)
  const undo = useGraphStore((s) => s.undo)
  const redo = useGraphStore((s) => s.redo)
  const setToolMode = useGraphStore((s) => s.setToolMode)
  const setLanguage = useGraphStore((s) => s.setLanguage)
  const toggleTheme = useGraphStore((s) => s.toggleTheme)

  const activePresetIdx = GRAPH_PRESETS.findIndex((p) => p.id === activePresetId)
  const activePreset =
    activePresetIdx >= 0 ? GRAPH_PRESETS[activePresetIdx] : undefined
  const presetButtonLabel = activePreset
    ? language === "vi"
      ? `Bài mẫu ${activePresetIdx + 1}`
      : `Sample ${activePresetIdx + 1}`
    : t.input.presets

  const toolItems: Array<{
    value: ToolMode
    label: string
    icon: React.ReactNode
  }> = [
    {
      value: "select",
      label: t.canvas.select,
      icon: <MousePointer2 className="size-4" />,
    },
    {
      value: "add-node",
      label: t.canvas.addNode,
      icon: <CirclePlus className="size-4" />,
    },
    {
      value: "add-edge",
      label: t.canvas.addEdge,
      icon: <ArrowUpRight className="size-4" />,
    },
    {
      value: "freehand",
      label: language === "vi" ? "Vẽ tay tự do" : "Freehand Sketch",
      icon: <PenTool className="size-4" />,
    },
    {
      value: "delete",
      label: t.canvas.deleteTool,
      icon: <Trash2 className="size-4" />,
    },
  ]

  return (
    <TooltipProvider delayDuration={200}>
      <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        {/* Left: Brand, Preset Selector & Undo/Redo */}
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex items-center gap-2">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <Network className="size-4" />
            </div>
            <span className="hidden text-sm font-semibold tracking-tight sm:inline">
              {t.app.title}
            </span>
          </div>

          <Separator orientation="vertical" className="mx-0.5 hidden h-5 sm:block" />

          {/* Preset Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1.5">
                <span className="max-w-36 truncate">{presetButtonLabel}</span>
                <ChevronDown className="size-3.5 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-80">
              <DropdownMenuLabel>{t.input.loadPreset}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {GRAPH_PRESETS.map((preset) => {
                const isActive = preset.id === activePresetId
                const countBadge =
                  language === "vi"
                    ? `${preset.graph.nodes.length}đ · ${preset.graph.edges.length}c`
                    : `${preset.graph.nodes.length}n · ${preset.graph.edges.length}e`
                return (
                  <DropdownMenuItem
                    key={preset.id}
                    onSelect={() => loadPreset(preset.id)}
                    className="flex items-center justify-between gap-2 py-1.5"
                  >
                    <span
                      className={
                        isActive
                          ? "truncate text-xs font-semibold text-primary"
                          : "truncate text-xs font-medium"
                      }
                    >
                      {language === "vi" ? preset.nameVi : preset.nameEn}
                    </span>
                    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {countBadge}
                    </span>
                  </DropdownMenuItem>
                )
              })}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => loadPreset("clear")}
                className="gap-2 text-xs"
              >
                <Eraser className="size-3.5" />
                <span>{t.canvas.clearGraph}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Undo / Redo */}
          <div className="hidden items-center gap-0.5 md:flex">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={past.length === 0}
                  onClick={undo}
                  aria-label={t.canvas.undo}
                >
                  <Undo2 className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t.canvas.undo}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={future.length === 0}
                  onClick={redo}
                  aria-label={t.canvas.redo}
                >
                  <Redo2 className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t.canvas.redo}</TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Center: Canvas Tool Mode ToggleGroup */}
        <div className="flex items-center">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={toolMode}
            onValueChange={(value) => {
              if (value) setToolMode(value as ToolMode)
            }}
            aria-label={t.canvas.tools}
          >
            {toolItems.map((item) => (
              <Tooltip key={item.value}>
                <TooltipTrigger asChild>
                  <ToggleGroupItem
                    value={item.value}
                    aria-label={item.label}
                    className="px-2.5 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                  >
                    {item.icon}
                  </ToggleGroupItem>
                </TooltipTrigger>
                <TooltipContent>{item.label}</TooltipContent>
              </Tooltip>
            ))}
          </ToggleGroup>
        </div>

        {/* Right: Vision CTA, Export, Guide, Language, Theme, Settings */}
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            onClick={onOpenVision}
            className="gap-1.5 shadow-xs"
          >
            <ScanLine className="size-4" />
            <span className="hidden md:inline">
              {language === "vi" ? "Nhận diện ảnh vẽ tay" : t.vision.openWizard}
            </span>
          </Button>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                onClick={onOpenExport}
                className="gap-1.5"
              >
                <Download className="size-4" />
                <span className="hidden lg:inline">
                  {language === "vi" ? "Xuất" : "Export"}
                </span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t.export.title}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenGuide("text")}
                className="gap-1.5"
              >
                <HelpCircle className="size-4" />
                <span className="hidden sm:inline">
                  {language === "vi" ? "Hướng dẫn" : "Guide"}
                </span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {language === "vi" ? "Hướng dẫn & Nhập liệu" : "Guide & Data Reference"}
            </TooltipContent>
          </Tooltip>

          <Separator orientation="vertical" className="mx-0.5 h-5" />

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLanguage(language === "vi" ? "en" : "vi")}
                className="gap-1 px-2 font-mono text-xs"
                aria-label={t.app.language}
              >
                <Languages className="size-4" />
                <span>{language.toUpperCase()}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {t.app.language}: {language === "vi" ? t.app.vietnamese : t.app.english}
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={toggleTheme}
                aria-label={t.app.theme}
              >
                {theme === "dark" ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {theme === "dark" ? t.app.lightTheme : t.app.darkTheme}
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={hasAiKey ? "secondary" : "outline"}
                size="sm"
                onClick={onOpenSettings}
                aria-label="AI API Key"
                className="relative gap-1.5 px-2.5"
              >
                <KeyRound className="size-3.5" />
                <span className="hidden xl:inline">AI Key</span>
                {hasAiKey && (
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {language === "vi"
                ? hasAiKey
                  ? `AI API Key (${visionConfig.mode})`
                  : "Thêm AI API Key (OpenRouter / OpenAI / Gemini)"
                : hasAiKey
                  ? `AI API Key (${visionConfig.mode})`
                  : "Add AI API Key (OpenRouter / OpenAI / Gemini)"}
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onOpenSettings}
                aria-label={t.app.settings}
              >
                <Settings className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t.app.settings}</TooltipContent>
          </Tooltip>
        </div>
      </header>
    </TooltipProvider>
  )
}
