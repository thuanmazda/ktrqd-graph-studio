import { useEffect, useState } from "react"
import {
  BookOpen,
  Check,
  Copy,
  Keyboard,
  MousePointer2,
  Palette,
  PenTool,
  Play,
  ScanLine,
} from "lucide-react"
import { toast } from "sonner"
import {
  parseAdjacencyMatrix,
  parseEdgeList,
  parseGraphJson,
} from "@/engine"
import { useI18n } from "@/i18n/useI18n"
import { useGraphStore } from "@/store/useGraphStore"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

export type GuideTab = "text" | "draw" | "legend"

export interface GuideDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultTab?: GuideTab
}

const NUMERIC_EDGE_EXAMPLE = `# Đồ thị có hướng (u -> v: w)
1 -> 2: 3
1 -> 5: 5
2 -> 3: 6
2 -> 5: 1
5 -> 3: 4
5 -> 4: 6
3 -> 4: 2`

const VIETNAMESE_NETWORK_EXAMPLE = `# Mạng vận tải (trọng số / khả năng thông qua)
Hà Nội -> Bắc Ninh: 4 / 18
Hà Nội -> Hải Phòng: 6 / 15
Bắc Ninh -> Đà Nẵng: 11 / 14
Hải Phòng -> Đà Nẵng: 9 / 10
Đà Nẵng -> Cát Lái: 10 / 20`

const MATRIX_EXAMPLE = `# A B C D
0 4 2 INF
INF 0 1 5
INF INF 0 8
INF INF INF 0`

const JSON_EXAMPLE = `{
  "directed": true,
  "sourceId": "S",
  "sinkId": "Z",
  "nodes": [
    { "id": "S", "label": "S", "x": 120, "y": 240 },
    { "id": "A", "label": "A", "x": 300, "y": 140 },
    { "id": "B", "label": "B", "x": 300, "y": 340 },
    { "id": "Z", "label": "Z", "x": 480, "y": 240 }
  ],
  "edges": [
    { "id": "e1", "source": "S", "target": "A", "weight": 4, "capacity": 10 },
    { "id": "e2", "source": "S", "target": "B", "weight": 2, "capacity": 8 },
    { "id": "e3", "source": "A", "target": "Z", "weight": 3, "capacity": 7 },
    { "id": "e4", "source": "B", "target": "A", "weight": 1, "capacity": 5 },
    { "id": "e5", "source": "B", "target": "Z", "weight": 6, "capacity": 9 }
  ]
}`

export function GuideDialog({
  open,
  onOpenChange,
  defaultTab = "text",
}: GuideDialogProps) {
  const { language } = useI18n()
  const isVi = language === "vi"

  const setGraph = useGraphStore((s) => s.setGraph)

  const [tab, setTab] = useState<GuideTab>(defaultTab)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setTab(defaultTab)
    }
  }, [open, defaultTab])

  async function handleCopy(id: string, content: string) {
    try {
      await navigator.clipboard.writeText(content)
      setCopiedId(id)
      toast.success(isVi ? "Đã sao chép mẫu dữ liệu" : "Copied example")
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur))
      }, 1500)
    } catch {
      toast.error(isVi ? "Không thể sao chép" : "Copy failed")
    }
  }

  function handleLoadEdgeExample(text: string, label: string) {
    try {
      const parsed = parseEdgeList(text, true)
      setGraph(parsed)
      onOpenChange(false)
      toast.success(
        isVi ? `Đã nạp mẫu: ${label}` : `Loaded example: ${label}`
      )
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isVi
            ? "Lỗi nạp mẫu"
            : "Failed to load example"
      )
    }
  }

  function handleLoadMatrixExample() {
    try {
      const parsed = parseAdjacencyMatrix(MATRIX_EXAMPLE, true)
      setGraph(parsed)
      onOpenChange(false)
      toast.success(
        isVi ? "Đã nạp mẫu ma trận kề" : "Loaded adjacency matrix example"
      )
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isVi
            ? "Lỗi nạp ma trận"
            : "Failed to load matrix"
      )
    }
  }

  function handleLoadJsonExample() {
    try {
      const parsed = parseGraphJson(JSON_EXAMPLE)
      setGraph(parsed)
      onOpenChange(false)
      toast.success(isVi ? "Đã nạp mẫu JSON" : "Loaded JSON example")
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isVi
            ? "Lỗi nạp JSON"
            : "Failed to load JSON"
      )
    }
  }

  const colorLegend = [
    {
      name: isVi ? "Nguồn (S)" : "Source (S)",
      desc: isVi ? "Đỉnh xuất phát của đường đi / luồng" : "Start vertex for path or flow",
      swatchClass: "bg-cyan-500 border-cyan-600",
    },
    {
      name: isVi ? "Đích (Z)" : "Sink (Z)",
      desc: isVi ? "Đỉnh đích cần tối ưu tới" : "Destination target vertex",
      swatchClass: "bg-rose-500 border-rose-600",
    },
    {
      name: isVi ? "Đường tối ưu" : "Optimal Path",
      desc: isVi ? "Đường đi ngắn nhất / cây khung / luồng chính" : "Shortest path / MST / primary flow",
      swatchClass: "bg-emerald-500 border-emerald-600",
    },
    {
      name: isVi ? "Đã duyệt" : "Settled / Visited",
      desc: isVi ? "Đỉnh đã cố định nhãn trong bước lặp" : "Vertices settled during iteration",
      swatchClass: "bg-indigo-500 border-indigo-600",
    },
    {
      name: isVi ? "Đang xét" : "Active / Relaxing",
      desc: isVi ? "Đỉnh hoặc cung đang được kiểm tra ở bước hiện tại" : "Node or edge evaluated in current step",
      swatchClass: "bg-amber-500 border-amber-600",
    },
    {
      name: isVi ? "Lát cắt Min-Cut" : "Min-Cut Edge",
      desc: isVi ? "Cung bão hòa nằm giữa tập S và T" : "Saturated cut edge across (S, T)",
      swatchClass: "bg-orange-500/20 border-orange-500 border-dashed",
    },
    {
      name: isVi ? "Bị khóa (What-If)" : "Locked (What-If)",
      desc: isVi ? "Đỉnh/cung tạm vô hiệu hóa khi mô phỏng sự cố" : "Temporarily disabled in What-If mode",
      swatchClass: "bg-muted border-destructive border-dashed",
    },
  ]

  const shortcuts = [
    {
      keys: "1 – 5",
      desc: isVi
        ? "Chuyển nhanh công cụ: Chọn, Thêm đỉnh, Thêm cung, Vẽ tay, Xóa"
        : "Switch tools: Select, Add Node, Add Edge, Freehand, Delete",
    },
    {
      keys: "Ctrl + Z / Ctrl + Y",
      desc: isVi ? "Hoàn tác / Làm lại thao tác đồ thị" : "Undo / Redo graph edits",
    },
    {
      keys: isVi ? "Space + kéo" : "Space + drag",
      desc: isVi ? "Kéo di chuyển vùng nhìn Canvas (cuộn chuột để zoom)" : "Pan canvas viewport (scroll wheel to zoom)",
    },
    {
      keys: "Delete / Backspace",
      desc: isVi ? "Xóa đỉnh hoặc cung đang được chọn" : "Delete selected node or edge",
    },
    {
      keys: "Esc",
      desc: isVi ? "Bỏ chọn và quay về công cụ Chọn" : "Clear selection and return to Select tool",
    },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2 text-base">
            <BookOpen className="size-4 text-primary" />
            <span>
              {isVi
                ? "Hướng dẫn sử dụng & Nhập dữ liệu"
                : "User Guide & Data Input Reference"}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            {isVi
              ? "Cú pháp nhập nhanh đồ thị từ văn bản, thao tác vẽ, nhận diện ảnh và bảng ký hiệu."
              : "Quick syntax reference for text import, canvas drawing, image recognition, and legend."}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as GuideTab)}
          className="flex min-h-0 flex-1 flex-col gap-0"
        >
          <div className="border-b bg-muted/25 px-5 py-2">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="text" className="text-xs">
                {isVi ? "Nhập dữ liệu Text" : "Text Data Input"}
              </TabsTrigger>
              <TabsTrigger value="draw" className="text-xs">
                {isVi ? "Vẽ & Nhận diện ảnh" : "Draw & Recognition"}
              </TabsTrigger>
              <TabsTrigger value="legend" className="text-xs">
                {isVi ? "Ký hiệu màu & Phím tắt" : "Colors & Shortcuts"}
              </TabsTrigger>
            </TabsList>
          </div>

          <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block">
            {/* Tab 1: Text Input */}
            <TabsContent value="text" className="m-0 space-y-4 p-5">
              {/* Card 1: Edge List */}
              <div className="space-y-3 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">
                      1. {isVi ? "Danh sách cung (Edge List)" : "Edge List"}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {isVi
                        ? "Hỗ trợ có hướng (u -> v: w), tên nhiều từ tiếng Việt (Hà Nội -> Đà Nẵng: 10 / 20), vô hướng (A -- B: 5), CSV (1, 2, 3) và ghi chú (#)."
                        : "Supports directed (u -> v: w), multi-word labels (Hà Nội -> Đà Nẵng: 10 / 20), undirected (A -- B: 5), CSV (1, 2, 3), and # comments."}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {/* Example A: Directed Numeric */}
                  <div className="flex flex-col justify-between gap-2 rounded-md border bg-muted/30 p-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Badge variant="secondary" className="text-[11px]">
                          {isVi ? "Mẫu 1: Đồ thị số có hướng" : "Example 1: Directed Numeric"}
                        </Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="h-6 gap-1 px-1.5 text-[11px]"
                          onClick={() => handleCopy("edge-num", NUMERIC_EDGE_EXAMPLE)}
                        >
                          {copiedId === "edge-num" ? (
                            <Check className="size-3 text-emerald-600" />
                          ) : (
                            <Copy className="size-3" />
                          )}
                          <span>{isVi ? "Copy" : "Copy"}</span>
                        </Button>
                      </div>
                      <pre className="overflow-x-auto rounded bg-background/80 p-2 font-mono text-[11px] leading-relaxed">
                        {NUMERIC_EDGE_EXAMPLE}
                      </pre>
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      className="w-full gap-1.5"
                      onClick={() =>
                        handleLoadEdgeExample(
                          NUMERIC_EDGE_EXAMPLE,
                          isVi ? "Đồ thị số có hướng" : "Directed Numeric"
                        )
                      }
                    >
                      <Play className="size-3" />
                      <span>
                        {isVi ? "Nạp thử vào đồ thị" : "Load into graph"}
                      </span>
                    </Button>
                  </div>

                  {/* Example B: Vietnamese Multi-word + Weight/Capacity */}
                  <div className="flex flex-col justify-between gap-2 rounded-md border bg-muted/30 p-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Badge variant="secondary" className="text-[11px]">
                          {isVi ? "Mẫu 2: Tiếng Việt (w / cap)" : "Example 2: Multi-word (w / cap)"}
                        </Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="h-6 gap-1 px-1.5 text-[11px]"
                          onClick={() =>
                            handleCopy("edge-vn", VIETNAMESE_NETWORK_EXAMPLE)
                          }
                        >
                          {copiedId === "edge-vn" ? (
                            <Check className="size-3 text-emerald-600" />
                          ) : (
                            <Copy className="size-3" />
                          )}
                          <span>{isVi ? "Copy" : "Copy"}</span>
                        </Button>
                      </div>
                      <pre className="overflow-x-auto rounded bg-background/80 p-2 font-mono text-[11px] leading-relaxed">
                        {VIETNAMESE_NETWORK_EXAMPLE}
                      </pre>
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      className="w-full gap-1.5"
                      onClick={() =>
                        handleLoadEdgeExample(
                          VIETNAMESE_NETWORK_EXAMPLE,
                          isVi ? "Mạng vận tải Việt Nam" : "Vietnamese Network"
                        )
                      }
                    >
                      <Play className="size-3" />
                      <span>
                        {isVi ? "Nạp thử vào đồ thị" : "Load into graph"}
                      </span>
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    A -- B: 5
                  </Badge>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    1, 2, 3
                  </Badge>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    # comment
                  </Badge>
                </div>
              </div>

              {/* Card 2: Adjacency Matrix */}
              <div className="space-y-3 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">
                      2. {isVi ? "Ma trận kề / Chi phí (Adjacency Matrix)" : "Adjacency / Cost Matrix"}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {isVi
                        ? "Dòng đầu tùy chọn `# A B C D` để đặt tên đỉnh. Dùng `0`, `INF`, `∞`, hoặc `-` khi không có cạnh."
                        : "Optional `# A B C D` header row for labels. Use `0`, `INF`, `∞`, or `-` for missing edges."}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="gap-1"
                      onClick={() => handleCopy("matrix", MATRIX_EXAMPLE)}
                    >
                      {copiedId === "matrix" ? (
                        <Check className="size-3 text-emerald-600" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                      <span>Copy</span>
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      className="gap-1"
                      onClick={handleLoadMatrixExample}
                    >
                      <Play className="size-3" />
                      <span>
                        {isVi ? "Nạp thử ma trận" : "Load Matrix"}
                      </span>
                    </Button>
                  </div>
                </div>

                <pre className="overflow-x-auto rounded-md border bg-muted/30 p-3 font-mono text-xs leading-relaxed">
                  {MATRIX_EXAMPLE}
                </pre>
              </div>

              {/* Card 3: JSON */}
              <div className="space-y-3 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">3. JSON</h3>
                    <p className="text-xs text-muted-foreground">
                      {isVi
                        ? "Lưu đầy đủ tọa độ đỉnh, trọng số, sức chứa và nguồn/đích (sourceId / sinkId)."
                        : "Preserves exact vertex coordinates, weights, capacities, and sourceId / sinkId."}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="gap-1"
                      onClick={() => handleCopy("json", JSON_EXAMPLE)}
                    >
                      {copiedId === "json" ? (
                        <Check className="size-3 text-emerald-600" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                      <span>Copy</span>
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      className="gap-1"
                      onClick={handleLoadJsonExample}
                    >
                      <Play className="size-3" />
                      <span>{isVi ? "Nạp thử JSON" : "Load JSON"}</span>
                    </Button>
                  </div>
                </div>

                <pre className="max-h-48 overflow-auto rounded-md border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed">
                  {JSON_EXAMPLE}
                </pre>
              </div>
            </TabsContent>

            {/* Tab 2: Draw & Image Recognition */}
            <TabsContent value="draw" className="m-0 space-y-3 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 rounded-lg border bg-card p-3.5">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <MousePointer2 className="size-4 text-primary" />
                    <span>
                      {isVi
                        ? "Chọn, Kéo & Menu chuột phải"
                        : "Select, Drag & Context Menu"}
                    </span>
                  </div>
                  <ul className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                    <li>
                      •{" "}
                      {isVi
                        ? "Nhấp đỉnh/cung để chọn; kéo đỉnh để di chuyển vị trí."
                        : "Click a node/edge to select; drag nodes to reposition."}
                    </li>
                    <li>
                      •{" "}
                      {isVi
                        ? "Nhấp đúp vào vùng trống để tạo đỉnh mới, hoặc nhấp đúp đỉnh/cung để sửa tên & trọng số."
                        : "Double-click empty canvas to add a node, or double-click a node/edge to edit label/weight."}
                    </li>
                    <li>
                      •{" "}
                      {isVi
                        ? "Chuột phải vào đỉnh/cung để đặt Nguồn (S), Đích (Z), Đảo chiều hoặc Khóa What-If."
                        : "Right-click a node/edge to set Source (S), Sink (Z), Reverse, or Lock for What-If."}
                    </li>
                  </ul>
                </div>

                <div className="space-y-1.5 rounded-lg border bg-card p-3.5">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <PenTool className="size-4 text-primary" />
                    <span>
                      {isVi
                        ? "Thêm đỉnh, Thêm cung & Bút vẽ tay"
                        : "Add Node, Add Edge & Freehand"}
                    </span>
                  </div>
                  <ul className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                    <li>
                      •{" "}
                      {isVi
                        ? "Phím 2 (Thêm đỉnh): nhấn lên Canvas để đặt đỉnh mới."
                        : "Key 2 (Add Node): click anywhere on canvas to place a vertex."}
                    </li>
                    <li>
                      •{" "}
                      {isVi
                        ? "Phím 3 (Thêm cung): kéo từ đỉnh đầu tới đỉnh cuối và nhập trọng số."
                        : "Key 3 (Add Edge): drag or click source to target and enter weight."}
                    </li>
                    <li>
                      •{" "}
                      {isVi
                        ? "Phím 4 (Vẽ tay tự do): khoanh tròn tạo đỉnh, gạch nối tạo cung trực tiếp."
                        : "Key 4 (Freehand Pen): draw circles for nodes and strokes for edges."}
                    </li>
                  </ul>
                </div>
              </div>

              <div className="space-y-1.5 rounded-lg border bg-card p-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ScanLine className="size-4 text-primary" />
                  <span>
                    {isVi
                      ? "Nhận diện ảnh chụp / Webcam hình vẽ tay"
                      : "Hand-Drawn Photo & Webcam Recognition"}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {isVi
                    ? "Nhấn nút \"Nhận diện ảnh vẽ tay\" trên thanh tiêu đề để tải ảnh JPG/PNG, dán ảnh (Ctrl+V) hoặc chụp trực tiếp. Hệ thống hỗ trợ OCR Offline (Tesseract + CV) không cần mạng và tùy chọn AI Vision (Gemini/OpenAI) trong Cài đặt."
                    : "Click \"Scan Hand-Drawn Graph\" in the header to upload PNG/JPG, paste (Ctrl+V), or capture from webcam. Supports 100% offline OCR + CV and optional AI Vision in Settings."}
                </p>
              </div>
            </TabsContent>

            {/* Tab 3: Color Legend & Keyboard Shortcuts */}
            <TabsContent value="legend" className="m-0 space-y-4 p-5">
              <div className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Palette className="size-4 text-primary" />
                  <span>{isVi ? "Ký hiệu màu sắc trên đồ thị" : "Graph Color Legend"}</span>
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {colorLegend.map((item) => (
                    <div
                      key={item.name}
                      className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2"
                    >
                      <span
                        className={cn(
                          "size-4 shrink-0 rounded-full border-2",
                          item.swatchClass
                        )}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold">{item.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {item.desc}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Keyboard className="size-4 text-primary" />
                  <span>{isVi ? "Phím tắt thao tác nhanh" : "Keyboard Shortcuts"}</span>
                </h3>
                <div className="divide-y rounded-lg border bg-card">
                  {shortcuts.map((s) => (
                    <div
                      key={s.keys}
                      className="flex items-center justify-between gap-4 px-3.5 py-2 text-xs"
                    >
                      <span className="text-muted-foreground">{s.desc}</span>
                      <kbd className="shrink-0 rounded border bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold">
                        {s.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            </TabsContent>
          </ScrollArea>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
