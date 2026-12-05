import { useEffect, useRef, useState } from "react"
import {
  Database,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
} from "lucide-react"
import { useI18n } from "@/i18n/useI18n"
import { useGraphStore } from "@/store/useGraphStore"
import { CanvasHud, GraphCanvas } from "@/components/canvas"
import { ExportDialog } from "@/components/layout/ExportDialog"
import { GuideDialog, type GuideTab } from "@/components/layout/GuideDialog"
import { Header } from "@/components/layout/Header"
import { SettingsDialog } from "@/components/layout/SettingsDialog"
import { AlgorithmPanel } from "@/components/panels/AlgorithmPanel"
import { GraphDataPanel } from "@/components/panels/GraphDataPanel"
import { InspectorPanel } from "@/components/panels/InspectorPanel"
import { PlaybackBar } from "@/components/panels/PlaybackBar"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Toaster } from "@/components/ui/sonner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ImageRecognitionDialog } from "@/components/vision"

const MIN_DOCK_HEIGHT = 160
const MAX_DOCK_HEIGHT = 540
const COLLAPSED_DOCK_HEIGHT = 40

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  )
}

export default function App() {
  const { language } = useI18n()

  const theme = useGraphStore((s) => s.theme)
  const runOutput = useGraphStore((s) => s.runOutput)

  const [leftOpen, setLeftOpen] = useState(true)
  const [dockOpen, setDockOpen] = useState(false)
  const [dockHeight, setDockHeight] = useState(260)
  const [visionOpen, setVisionOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [guideTab, setGuideTab] = useState<GuideTab>("text")

  const prevRunOutputRef = useRef(runOutput)
  const dragStateRef = useRef<{ startY: number; startHeight: number } | null>(
    null
  )

  // Auto-open Bottom Dock whenever runOutput transitions to a new non-null result
  useEffect(() => {
    if (runOutput !== null && runOutput !== prevRunOutputRef.current) {
      setDockOpen(true)
    }
    prevRunOutputRef.current = runOutput
  }, [runOutput])

  // Sync .dark class on documentElement with store theme
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])

  // Global keyboard shortcuts
  useEffect(() => {
    const anyModalOpen =
      visionOpen || exportOpen || settingsOpen || guideOpen

    function handleKeyDown(e: KeyboardEvent) {
      if (isEditableElement(e.target)) return

      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()

      if (mod && key === "z" && !e.shiftKey) {
        e.preventDefault()
        useGraphStore.getState().undo()
        return
      }

      if (mod && (key === "y" || (key === "z" && e.shiftKey))) {
        e.preventDefault()
        useGraphStore.getState().redo()
        return
      }

      if (anyModalOpen) return

      const state = useGraphStore.getState()

      if (e.key === "Delete" || e.key === "Backspace") {
        if (state.selectedNodeId) {
          e.preventDefault()
          state.deleteNode(state.selectedNodeId)
        } else if (state.selectedEdgeId) {
          e.preventDefault()
          state.deleteEdge(state.selectedEdgeId)
        }
        return
      }

      if (e.key === "Escape") {
        state.setSelectedNodeId(null)
        state.setSelectedEdgeId(null)
        state.setToolMode("select")
        return
      }

      if (!mod && !e.altKey) {
        switch (e.key) {
          case "1":
            state.setToolMode("select")
            break
          case "2":
            state.setToolMode("add-node")
            break
          case "3":
            state.setToolMode("add-edge")
            break
          case "4":
            state.setToolMode("freehand")
            break
          case "5":
            state.setToolMode("delete")
            break
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [exportOpen, guideOpen, settingsOpen, visionOpen])

  function handleOpenGuide(tab: GuideTab = "text") {
    setGuideTab(tab)
    setGuideOpen(true)
  }

  function handleResizePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault()
    dragStateRef.current = {
      startY: e.clientY,
      startHeight: dockHeight,
    }

    function onPointerMove(moveEvent: PointerEvent) {
      if (!dragStateRef.current) return
      const deltaY = dragStateRef.current.startY - moveEvent.clientY
      const next = Math.max(
        MIN_DOCK_HEIGHT,
        Math.min(MAX_DOCK_HEIGHT, dragStateRef.current.startHeight + deltaY)
      )
      setDockHeight(next)
    }

    function onPointerUp() {
      dragStateRef.current = null
      window.removeEventListener("pointermove", onPointerMove)
      window.removeEventListener("pointerup", onPointerUp)
    }

    window.addEventListener("pointermove", onPointerMove)
    window.addEventListener("pointerup", onPointerUp)
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <Header
        onOpenVision={() => setVisionOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenGuide={handleOpenGuide}
      />

      <main className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Collapsible Sidebar (300px): Algorithm | Data */}
        {leftOpen && (
          <aside className="flex w-[300px] shrink-0 flex-col border-r bg-sidebar/50 min-h-0">
            <Tabs
              defaultValue="algorithm"
              className="flex h-full flex-col gap-0"
            >
              <div className="border-b px-3 py-2">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="algorithm" className="gap-1.5 text-xs">
                    <PlayCircle className="size-3.5" />
                    <span>
                      {language === "vi" ? "Thuật toán" : "Algorithm"}
                    </span>
                  </TabsTrigger>
                  <TabsTrigger value="data" className="gap-1.5 text-xs">
                    <Database className="size-3.5" />
                    <span>{language === "vi" ? "Dữ liệu" : "Data"}</span>
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent
                value="algorithm"
                className="min-h-0 min-w-0 flex-1 overflow-hidden"
              >
                <ScrollArea className="h-full w-full min-w-0 [&_[data-slot=scroll-area-viewport]>div]:!block">
                  <AlgorithmPanel />
                </ScrollArea>
              </TabsContent>

              <TabsContent
                value="data"
                className="min-h-0 min-w-0 flex-1 overflow-hidden"
              >
                <ScrollArea className="h-full w-full min-w-0 [&_[data-slot=scroll-area-viewport]>div]:!block">
                  <GraphDataPanel
                    onOpenTextGuide={() => handleOpenGuide("text")}
                  />
                </ScrollArea>
              </TabsContent>
            </Tabs>
          </aside>
        )}

        {/* Right Main Vertical Stack: Canvas + Drag Resize Handle + Bottom Dock */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <section className="relative min-h-[220px] flex-1 overflow-hidden">
            <GraphCanvas className="h-full w-full" />
            <CanvasHud />
            <PlaybackBar />

            {/* Left Sidebar Collapse Toggle */}
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() => setLeftOpen((prev) => !prev)}
              title={
                leftOpen
                  ? language === "vi"
                    ? "Thu gọn bảng trái"
                    : "Collapse left panel"
                  : language === "vi"
                    ? "Mở bảng trái"
                    : "Expand left panel"
              }
              aria-label="Toggle left sidebar"
              className="absolute top-3 left-3 z-20 bg-background/90 shadow-sm backdrop-blur-sm"
            >
              {leftOpen ? (
                <PanelLeftClose className="size-4" />
              ) : (
                <PanelLeftOpen className="size-4" />
              )}
            </Button>
          </section>

          {dockOpen && (
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label={
                language === "vi"
                  ? "Kéo để chỉnh chiều cao bảng kết quả"
                  : "Drag to resize bottom dock"
              }
              onPointerDown={handleResizePointerDown}
              className="h-1.5 shrink-0 cursor-row-resize border-t bg-border/40 transition-colors hover:bg-primary/40"
            />
          )}

          <section
            style={{ height: dockOpen ? dockHeight : COLLAPSED_DOCK_HEIGHT }}
            className={
              dockOpen
                ? "shrink-0 overflow-hidden bg-background"
                : "shrink-0 overflow-hidden border-t bg-background"
            }
          >
            <InspectorPanel
              isCollapsed={!dockOpen}
              onToggleCollapse={() => setDockOpen((v) => !v)}
            />
          </section>
        </div>
      </main>

      {/* Modals & Notifications */}
      <ImageRecognitionDialog
        open={visionOpen}
        onOpenChange={setVisionOpen}
        onOpenSettings={() => {
          setVisionOpen(false)
          setSettingsOpen(true)
        }}
      />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} />
      <GuideDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        defaultTab={guideTab}
      />
      <Toaster position="bottom-right" richColors />
    </div>
  )
}
