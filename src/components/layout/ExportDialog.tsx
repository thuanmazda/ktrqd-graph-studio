import { useMemo, useState } from "react"
import {
  Check,
  Copy,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Printer,
} from "lucide-react"
import { toast } from "sonner"
import {
  generateHtmlReport,
  generateMarkdownReport,
  getPresetById,
  renderGraphSvgSnapshot,
  type GraphData,
} from "@/engine"
import { useI18n } from "@/i18n/useI18n"
import { useGraphStore } from "@/store/useGraphStore"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export interface ExportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function getLiveOrSnapshotSvgMarkup(
  graph: GraphData,
  runOutput: ReturnType<typeof useGraphStore.getState>["runOutput"],
  theme: "light" | "dark"
): { markup: string; width: number; height: number } {
  const domSvg = document.getElementById("ktrqd-graph-svg") as SVGSVGElement | null
  if (domSvg) {
    const clone = domSvg.cloneNode(true) as SVGSVGElement
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg")
    const viewBox = clone.getAttribute("viewBox")
    let width = 900
    let height = 540
    if (viewBox) {
      const parts = viewBox.trim().split(/[\s,]+/).map(Number)
      if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
        width = Math.max(320, parts[2])
        height = Math.max(240, parts[3])
      }
    } else {
      const rect = domSvg.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        width = Math.round(rect.width)
        height = Math.round(rect.height)
        clone.setAttribute("viewBox", `0 0 ${width} ${height}`)
      }
    }
    clone.setAttribute("width", String(width))
    clone.setAttribute("height", String(height))
    if (!clone.style.backgroundColor) {
      clone.style.backgroundColor = theme === "dark" ? "#0f172a" : "#ffffff"
    }
    const serialized = new XMLSerializer().serializeToString(clone)
    return { markup: serialized, width, height }
  }

  const fallback = renderGraphSvgSnapshot(graph, runOutput)
  const vbMatch = fallback.match(/viewBox="([^"]+)"/)
  let width = 800
  let height = 500
  if (vbMatch) {
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
      width = Math.max(320, parts[2])
      height = Math.max(240, parts[3])
    }
  }
  return { markup: fallback, width, height }
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value)
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function ExportDialog({ open, onOpenChange }: ExportDialogProps) {
  const { t, language } = useI18n()
  const activePresetId = useGraphStore((s) => s.activePresetId)
  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const directed = useGraphStore((s) => s.directed)
  const sourceId = useGraphStore((s) => s.sourceId)
  const sinkId = useGraphStore((s) => s.sinkId)
  const runOutput = useGraphStore((s) => s.runOutput)
  const theme = useGraphStore((s) => s.theme)

  const [copiedMd, setCopiedMd] = useState(false)
  const [exportingPng, setExportingPng] = useState(false)

  const graph: GraphData = useMemo(() => {
    const preset = activePresetId ? getPresetById(activePresetId) : undefined
    return {
      id: activePresetId ?? "custom",
      name: preset
        ? language === "vi"
          ? preset.nameVi
          : preset.nameEn
        : "KTRQĐ Graph Studio",
      directed,
      nodes,
      edges,
      sourceId,
      sinkId,
    }
  }, [activePresetId, directed, edges, language, nodes, sinkId, sourceId])

  const markdownContent = useMemo(
    () => (open ? generateMarkdownReport(graph, runOutput, language) : ""),
    [graph, language, open, runOutput]
  )

  async function handleDownloadPng2x() {
    setExportingPng(true)
    try {
      const { markup, width, height } = getLiveOrSnapshotSvgMarkup(
        graph,
        runOutput,
        theme
      )
      const svgBlob = new Blob([markup], {
        type: "image/svg+xml;charset=utf-8",
      })
      const svgUrl = URL.createObjectURL(svgBlob)

      await new Promise<void>((resolve, reject) => {
        const img = new Image()
        img.onload = () => {
          try {
            const scale = 2
            const canvas = document.createElement("canvas")
            canvas.width = Math.round(width * scale)
            canvas.height = Math.round(height * scale)
            const ctx = canvas.getContext("2d")
            if (!ctx) {
              reject(new Error("Canvas 2D context unavailable"))
              return
            }
            ctx.fillStyle = theme === "dark" ? "#0f172a" : "#ffffff"
            ctx.fillRect(0, 0, canvas.width, canvas.height)
            ctx.scale(scale, scale)
            ctx.drawImage(img, 0, 0, width, height)
            canvas.toBlob(
              (pngBlob) => {
                if (!pngBlob) {
                  reject(new Error("PNG encoding failed"))
                  return
                }
                triggerBlobDownload(pngBlob, "ktrqd-graph-2x.png")
                resolve()
              },
              "image/png",
              1
            )
          } catch (err) {
            reject(err)
          } finally {
            URL.revokeObjectURL(svgUrl)
          }
        }
        img.onerror = () => {
          URL.revokeObjectURL(svgUrl)
          reject(new Error("SVG image load failed"))
        }
        img.src = svgUrl
      })

      toast.success(`${t.export.downloaded}: ktrqd-graph-2x.png`)
    } catch {
      toast.error(
        language === "vi"
          ? "Không thể xuất ảnh PNG từ canvas"
          : "Failed to render PNG image"
      )
    } finally {
      setExportingPng(false)
    }
  }

  function handleDownloadSvg() {
    const { markup } = getLiveOrSnapshotSvgMarkup(graph, runOutput, theme)
    const blob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" })
    triggerBlobDownload(blob, "ktrqd-graph.svg")
    toast.success(`${t.export.downloaded}: ktrqd-graph.svg`)
  }

  function handleDownloadJson() {
    const payload = JSON.stringify(graph, null, 2)
    const blob = new Blob([payload], { type: "application/json;charset=utf-8" })
    triggerBlobDownload(blob, "ktrqd-graph.json")
    toast.success(`${t.export.downloaded}: ktrqd-graph.json`)
  }

  function handleDownloadCsv() {
    const nodeLabels = new Map(graph.nodes.map((n) => [n.id, n.label]))
    const header = [
      "source",
      "target",
      "weight",
      "capacity",
      "disabled",
    ].join(",")
    const rows = graph.edges.map((e) =>
      [
        escapeCsvCell(nodeLabels.get(e.source) ?? e.source),
        escapeCsvCell(nodeLabels.get(e.target) ?? e.target),
        escapeCsvCell(e.weight),
        escapeCsvCell(e.capacity ?? e.weight),
        escapeCsvCell(Boolean(e.disabled)),
      ].join(",")
    )
    const csv = `\uFEFF${[header, ...rows].join("\n")}`
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" })
    triggerBlobDownload(blob, "ktrqd-edges.csv")
    toast.success(`${t.export.downloaded}: ktrqd-edges.csv`)
  }

  function handleDownloadMarkdown() {
    const md = generateMarkdownReport(graph, runOutput, language)
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" })
    triggerBlobDownload(blob, "ktrqd-report.md")
    toast.success(`${t.export.downloaded}: ktrqd-report.md`)
  }

  async function handleCopyMarkdown() {
    const md = generateMarkdownReport(graph, runOutput, language)
    try {
      await navigator.clipboard.writeText(md)
      setCopiedMd(true)
      toast.success(t.export.copied)
      window.setTimeout(() => setCopiedMd(false), 1800)
    } catch {
      toast.error(
        language === "vi" ? "Trình duyệt chặn sao chép" : "Clipboard access denied"
      )
    }
  }

  function handleDownloadHtml() {
    const html = generateHtmlReport(graph, runOutput, language)
    const blob = new Blob([html], { type: "text/html;charset=utf-8" })
    triggerBlobDownload(blob, "ktrqd-report.html")
    toast.success(`${t.export.downloaded}: ktrqd-report.html`)
  }

  function handlePrintPdf() {
    const html = generateHtmlReport(graph, runOutput, language)
    const win = window.open("", "_blank", "noopener,noreferrer")
    if (!win) {
      toast.error(
        language === "vi"
          ? "Vui lòng cho phép cửa sổ bật lên để in PDF"
          : "Please allow popups to print PDF"
      )
      return
    }
    win.document.open()
    win.document.write(html)
    win.document.close()
    win.focus()
    window.setTimeout(() => {
      win.print()
    }, 250)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span>{t.export.title}</span>
            <Badge variant="secondary">
              {nodes.length} {t.canvas.nodes.toLowerCase()} · {edges.length}{" "}
              {t.canvas.edges.toLowerCase()}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            {language === "vi"
              ? "Xuất sơ đồ đồ thị chất lượng cao (PNG 2x / SVG), dữ liệu JSON/CSV hoặc báo cáo bài tập lớn (.md / .html / PDF)."
              : "Export high-resolution graphics (2x PNG / SVG), JSON/CSV data, or formatted reports (.md / .html / PDF)."}
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="report" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="report">
              {language === "vi" ? "Báo cáo BTL (MD / PDF)" : "BTL Report (MD / PDF)"}
            </TabsTrigger>
            <TabsTrigger value="graphics">
              {language === "vi" ? "Hình ảnh & Dữ liệu" : "Graphics & Data"}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="report" className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Button
                type="button"
                variant="outline"
                onClick={handleDownloadMarkdown}
                className="justify-start gap-2"
              >
                <FileText className="size-4 text-primary" />
                <span className="truncate">.md</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleCopyMarkdown()}
                className="justify-start gap-2"
              >
                {copiedMd ? (
                  <Check className="size-4 text-emerald-600" />
                ) : (
                  <Copy className="size-4" />
                )}
                <span className="truncate">
                  {copiedMd ? t.export.copied : t.export.copyMarkdown}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleDownloadHtml}
                className="justify-start gap-2"
              >
                <FileCode2 className="size-4 text-primary" />
                <span className="truncate">.html</span>
              </Button>
              <Button
                type="button"
                onClick={handlePrintPdf}
                className="justify-start gap-2"
              >
                <Printer className="size-4" />
                <span className="truncate">{t.export.printPdf}</span>
              </Button>
            </div>

            <Card className="py-3">
              <CardHeader className="px-4 py-0 pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  {language === "vi"
                    ? "Xem trước báo cáo Markdown"
                    : "Markdown Report Preview"}
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4">
                <ScrollArea className="h-56 rounded-md border bg-muted/30 p-3">
                  <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap">
                    {markdownContent}
                  </pre>
                </ScrollArea>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="graphics" className="mt-3 grid gap-3 sm:grid-cols-2">
            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <ImageIcon className="size-4 text-primary" />
                  PNG (2x Retina)
                </CardTitle>
                <CardDescription className="text-xs">
                  {language === "vi"
                    ? "Ảnh raster độ phân giải cao 2x từ #ktrqd-graph-svg để chèn vào Word/Slide."
                    : "High-DPI 2x raster snapshot rendered from #ktrqd-graph-svg."}
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4">
                <Button
                  type="button"
                  className="w-full"
                  disabled={exportingPng}
                  onClick={() => void handleDownloadPng2x()}
                >
                  {exportingPng
                    ? language === "vi"
                      ? "Đang kết xuất..."
                      : "Rendering..."
                    : t.export.pngImage}
                </Button>
              </CardContent>
            </Card>

            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <FileCode2 className="size-4 text-primary" />
                  Vector SVG
                </CardTitle>
                <CardDescription className="text-xs">
                  {language === "vi"
                    ? "Ảnh vector sắc nét vô hạn khi phóng to trên tài liệu học thuật."
                    : "Scalable vector graphic ideal for LaTeX and academic reports."}
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={handleDownloadSvg}
                >
                  {t.export.svgImage}
                </Button>
              </CardContent>
            </Card>

            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <FileJson className="size-4 text-primary" />
                  Graph JSON
                </CardTitle>
                <CardDescription className="text-xs">
                  {language === "vi"
                    ? "Lưu toàn bộ tọa độ đỉnh, cung, hướng và trạng thái để mở lại sau."
                    : "Full graph structure including coordinates, weights, and flags."}
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={handleDownloadJson}
                >
                  {t.export.jsonGraph}
                </Button>
              </CardContent>
            </Card>

            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <FileSpreadsheet className="size-4 text-primary" />
                  CSV Edge List
                </CardTitle>
                <CardDescription className="text-xs">
                  {language === "vi"
                    ? "Bảng danh sách cung (nguồn, đích, trọng số, dung lượng) mở bằng Excel."
                    : "Spreadsheet-ready edge list (source, target, weight, capacity)."}
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={handleDownloadCsv}
                >
                  {language === "vi" ? "Tải danh sách cung (.csv)" : "Download CSV (.csv)"}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
