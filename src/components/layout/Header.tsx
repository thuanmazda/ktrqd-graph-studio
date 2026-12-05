import {
  ArrowUpRight,
  ChevronDown,
  CirclePlus,
  Download,
  Eraser,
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
import { Badge } from "@/components/ui/badge"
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

export interface HeaderProps {
  onOpenVision: () => void
  onOpenExport: () => void
  onOpenSettings: () => void
}

export function Header({
  onOpenVision,
  onOpenExport,
  onOpenSettings,
}: HeaderProps) {
  const { t, language } = useI18n()

  const activePresetId = useGraphStore((s) => s.activePresetId)
  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const past = useGraphStore((s) => s.past)
  const future = useGraphStore((s) => s.future)
  const toolMode = useGraphStore((s) => s.toolMode)
  const theme = useGraphStore((s) => s.theme)

  const loadPreset = useGraphStore((s) => s.loadPreset)
  const undo = useGraphStore((s) => s.undo)
  const redo = useGraphStore((s) => s.redo)
  const setToolMode = useGraphStore((s) => s.setToolMode)
  const setLanguage = useGraphStore((s) => s.setLanguage)
  const toggleTheme = useGraphStore((s) => s.toggleTheme)

  const activePreset = GRAPH_PRESETS.find((p) => p.id === activePresetId)
  const presetButtonLabel = activePreset
    ? activePreset.badge ?? (language === "vi" ? activePreset.nameVi : activePreset.nameEn)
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
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        {/* Left: Brand & Preset Selector */}
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex items-center gap-2">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <Network className="size-4" />
            </div>
            <div className="hidden flex-col leading-tight sm:flex">
              <span className="text-sm font-semibold tracking-tight">
                {t.app.title}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {nodes.length} {t.canvas.nodes.toLowerCase()} · {edges.length}{" "}
                {t.canvas.edges.toLowerCase()}
              </span>
            </div>
          </div>

          <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block" />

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
                return (
                  <DropdownMenuItem
                    key={preset.id}
                    onSelect={() => loadPreset(preset.id)}
                    className="flex items-start justify-between gap-2 py-2"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium">
                        {language === "vi" ? preset.nameVi : preset.nameEn}
                      </span>
                      <span className="line-clamp-1 text-xs text-muted-foreground">
                        {language === "vi"
                          ? preset.descriptionVi
                          : preset.descriptionEn}
                      </span>
                    </div>
                    {preset.badge && (
                      <Badge
                        variant={isActive ? "default" : "secondary"}
                        className="shrink-0 text-[10px]"
                      >
                        {preset.badge}
                      </Badge>
                    )}
                  </DropdownMenuItem>
                )
              })}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => loadPreset("clear")}
                className="gap-2"
              >
                <Eraser className="size-4" />
                <span>{t.canvas.clearGraph}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Undo / Redo */}
          <div className="hidden items-center gap-1 md:flex">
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

        {/* Right: Vision CTA, Export, Language, Theme, Settings */}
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

          <Separator orientation="vertical" className="mx-0.5 h-6" />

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
