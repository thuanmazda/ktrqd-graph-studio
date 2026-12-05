import { useEffect, useState } from "react"
import {
  Database,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PlayCircle,
} from "lucide-react"
import { useI18n } from "@/i18n/useI18n"
import { useGraphStore } from "@/store/useGraphStore"
import { CanvasHud, GraphCanvas } from "@/components/canvas"
import { ExportDialog } from "@/components/layout/ExportDialog"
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

  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [visionOpen, setVisionOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  // Sync .dark class on documentElement with store theme
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])

  // Global keyboard shortcuts
  useEffect(() => {
    const anyModalOpen = visionOpen || exportOpen || settingsOpen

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
  }, [exportOpen, settingsOpen, visionOpen])

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <Header
        onOpenVision={() => setVisionOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Collapsible Sidebar (320px): Algorithm | Data */}
        {leftOpen && (
          <aside className="flex w-[320px] shrink-0 flex-col border-r bg-sidebar/50 min-h-0">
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
                  <GraphDataPanel />
                </ScrollArea>
              </TabsContent>
            </Tabs>
          </aside>
        )}

        {/* Center Flexible Canvas + Floating HUD + Playback Bar */}
        <section className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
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

          {/* Right Inspector Collapse Toggle */}
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => setRightOpen((prev) => !prev)}
            title={
              rightOpen
                ? language === "vi"
                  ? "Thu gọn bảng phải"
                  : "Collapse inspector"
                : language === "vi"
                  ? "Mở bảng phải"
                  : "Expand inspector"
            }
            aria-label="Toggle right inspector"
            className="absolute top-14 right-3 z-20 bg-background/90 shadow-sm backdrop-blur-sm"
          >
            {rightOpen ? (
              <PanelRightClose className="size-4" />
            ) : (
              <PanelRightOpen className="size-4" />
            )}
          </Button>
        </section>

        {/* Right Collapsible Inspector (360px): Table | Steps | What-If */}
        {rightOpen && (
          <aside className="flex w-[360px] shrink-0 flex-col border-l bg-sidebar/50 min-h-0">
            <InspectorPanel />
          </aside>
        )}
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
      <Toaster position="bottom-right" richColors />
    </div>
  )
}
