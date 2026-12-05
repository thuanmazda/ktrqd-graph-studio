import { useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  Check,
  CircleDot,
  Dice5,
  GitFork,
  Layers,
  Sparkles,
  Wand2,
} from "lucide-react"
import { toast } from "sonner"
import {
  GRAPH_PRESETS,
  generateRandomGraph,
  parseAdjacencyMatrix,
  parseEdgeList,
  serializeAdjacencyMatrix,
  serializeEdgeList,
  type GraphData,
} from "@/engine"
import { useI18n } from "@/i18n/useI18n"
import { useGraphStore } from "@/store/useGraphStore"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

export function GraphDataPanel() {
  const { t, language } = useI18n()

  const activePresetId = useGraphStore((s) => s.activePresetId)
  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const directed = useGraphStore((s) => s.directed)
  const sourceId = useGraphStore((s) => s.sourceId)
  const sinkId = useGraphStore((s) => s.sinkId)

  const setGraph = useGraphStore((s) => s.setGraph)
  const loadPreset = useGraphStore((s) => s.loadPreset)
  const applyLayout = useGraphStore((s) => s.applyLayout)

  const currentGraph: GraphData = useMemo(
    () => ({
      directed,
      nodes,
      edges,
      sourceId,
      sinkId,
    }),
    [directed, edges, nodes, sinkId, sourceId]
  )

  const serializedEdges = useMemo(
    () => serializeEdgeList(currentGraph),
    [currentGraph]
  )
  const serializedMatrix = useMemo(
    () => serializeAdjacencyMatrix(currentGraph),
    [currentGraph]
  )

  const [edgeText, setEdgeText] = useState(serializedEdges)
  const [matrixText, setMatrixText] = useState(serializedMatrix)
  const [edgeError, setEdgeError] = useState<string | null>(null)
  const [matrixError, setMatrixError] = useState<string | null>(null)

  // Random graph generator popover state
  const [randomOpen, setRandomOpen] = useState(false)
  const [randNodes, setRandNodes] = useState(6)
  const [randDensity, setRandDensity] = useState(0.45)
  const [randDirected, setRandDirected] = useState(true)
  const [randNegative, setRandNegative] = useState(false)

  useEffect(() => {
    setEdgeText(serializedEdges)
    setEdgeError(null)
  }, [serializedEdges])

  useEffect(() => {
    setMatrixText(serializedMatrix)
    setMatrixError(null)
  }, [serializedMatrix])

  function handleApplyEdgeList() {
    try {
      setEdgeError(null)
      const parsed = parseEdgeList(edgeText, directed)
      setGraph(parsed)
      toast.success(t.input.parseSuccess)
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t.input.parseError
      setEdgeError(msg)
    }
  }

  function handleApplyMatrix() {
    try {
      setMatrixError(null)
      const parsed = parseAdjacencyMatrix(matrixText, directed)
      setGraph(parsed)
      toast.success(t.input.parseSuccess)
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t.input.parseError
      setMatrixError(msg)
    }
  }

  function handleGenerateRandom() {
    const generated = generateRandomGraph({
      nodeCount: randNodes,
      density: randDensity,
      directed: randDirected,
      allowNegative: randNegative,
    })
    setGraph(generated)
    setRandomOpen(false)
    toast.success(
      language === "vi"
        ? `Đã sinh đồ thị ${generated.nodes.length} đỉnh, ${generated.edges.length} cung`
        : `Generated ${generated.nodes.length}-node, ${generated.edges.length}-edge graph`
    )
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-3.5 overflow-hidden p-3.5">
      {/* Edge List & Adjacency Matrix Tabs */}
      <Tabs defaultValue="edge-list" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="edge-list" className="text-xs">
            {t.input.edgeList}
          </TabsTrigger>
          <TabsTrigger value="matrix" className="text-xs">
            {t.input.adjacencyMatrix}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="edge-list" className="mt-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>
              {language === "vi"
                ? "Định dạng: u -> v: w hoặc u v w"
                : "Format: u -> v: w or u v w"}
            </span>
            <span className="font-mono">
              {edges.length} {t.canvas.edges.toLowerCase()}
            </span>
          </div>

          <Textarea
            value={edgeText}
            onChange={(e) => {
              setEdgeText(e.target.value)
              if (edgeError) setEdgeError(null)
            }}
            placeholder={t.input.edgeListPlaceholder}
            rows={7}
            className="font-mono text-xs leading-relaxed"
          />

          {edgeError && (
            <Alert variant="destructive" className="py-2">
              <AlertCircle className="size-4" />
              <AlertDescription className="text-xs">{edgeError}</AlertDescription>
            </Alert>
          )}

          <Button
            type="button"
            size="sm"
            className="w-full gap-1.5"
            onClick={handleApplyEdgeList}
          >
            <Check className="size-3.5" />
            <span>{t.input.applyToGraph}</span>
          </Button>
        </TabsContent>

        <TabsContent value="matrix" className="mt-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>
              {language === "vi"
                ? "INF / 0 = không có cung"
                : "INF / 0 = no edge"}
            </span>
            <span className="font-mono">
              {nodes.length}×{nodes.length}
            </span>
          </div>

          <Textarea
            value={matrixText}
            onChange={(e) => {
              setMatrixText(e.target.value)
              if (matrixError) setMatrixError(null)
            }}
            placeholder={t.input.adjacencyMatrixPlaceholder}
            rows={7}
            className="font-mono text-xs leading-relaxed whitespace-pre"
          />

          {matrixError && (
            <Alert variant="destructive" className="py-2">
              <AlertCircle className="size-4" />
              <AlertDescription className="text-xs">
                {matrixError}
              </AlertDescription>
            </Alert>
          )}

          <Button
            type="button"
            size="sm"
            className="w-full gap-1.5"
            onClick={handleApplyMatrix}
          >
            <Check className="size-3.5" />
            <span>{t.input.applyToGraph}</span>
          </Button>
        </TabsContent>
      </Tabs>

      <Separator />

      {/* Quick Actions: Auto-Layout + Random Graph Generator */}
      <div className="space-y-2">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t.canvas.layouts} &amp; {language === "vi" ? "Tiện ích" : "Tools"}
        </Label>

        <div className="grid grid-cols-3 gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="gap-1"
            onClick={() => applyLayout("force")}
            disabled={nodes.length === 0}
          >
            <Wand2 className="size-3" />
            <span>Force</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="gap-1"
            onClick={() => applyLayout("circular")}
            disabled={nodes.length === 0}
          >
            <CircleDot className="size-3" />
            <span>Circular</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="gap-1"
            onClick={() => applyLayout("layered")}
            disabled={nodes.length === 0}
          >
            <Layers className="size-3" />
            <span>S→T</span>
          </Button>
        </div>

        {/* Random Graph Generator Popover */}
        <Popover open={randomOpen} onOpenChange={setRandomOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full gap-1.5"
            >
              <Dice5 className="size-4" />
              <span>{t.input.randomGraph}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-3">
            <div className="flex items-center gap-1.5 text-sm font-semibold">
              <GitFork className="size-4 text-primary" />
              <span>{t.input.randomGraph}</span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <Label>{t.input.nodeCount}</Label>
                <Badge variant="secondary" className="font-mono">
                  {randNodes}
                </Badge>
              </div>
              <Slider
                min={3}
                max={16}
                step={1}
                value={[randNodes]}
                onValueChange={([v]) => {
                  if (typeof v === "number") setRandNodes(v)
                }}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <Label>{t.input.edgeDensity}</Label>
                <Badge variant="secondary" className="font-mono">
                  {Math.round(randDensity * 100)}%
                </Badge>
              </div>
              <Slider
                min={0.2}
                max={0.95}
                step={0.05}
                value={[randDensity]}
                onValueChange={([v]) => {
                  if (typeof v === "number") setRandDensity(v)
                }}
              />
            </div>

            <div className="flex items-center justify-between">
              <Label htmlFor="rand-directed" className="text-xs">
                {t.canvas.directed}
              </Label>
              <Switch
                id="rand-directed"
                checked={randDirected}
                onCheckedChange={setRandDirected}
              />
            </div>

            <div className="flex items-center justify-between">
              <Label htmlFor="rand-negative" className="text-xs">
                {t.input.allowNegative}
              </Label>
              <Switch
                id="rand-negative"
                checked={randNegative}
                onCheckedChange={setRandNegative}
              />
            </div>

            <Button
              type="button"
              size="sm"
              className="w-full"
              onClick={handleGenerateRandom}
            >
              {t.input.generate}
            </Button>
          </PopoverContent>
        </Popover>
      </div>

      <Separator />

      {/* Quick Video & Lecture Presets */}
      <div className="space-y-2">
        <Label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <Sparkles className="size-3.5 text-primary" />
          {t.input.presets}
        </Label>

        <div className="space-y-1.5">
          {GRAPH_PRESETS.map((preset) => {
            const isActive = preset.id === activePresetId
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => loadPreset(preset.id)}
                className={cn(
                  "w-full rounded-lg border p-2.5 text-left transition-colors",
                  isActive
                    ? "border-primary bg-primary/8 ring-1 ring-primary/40"
                    : "bg-card hover:bg-muted/50"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold leading-snug">
                    {language === "vi" ? preset.nameVi : preset.nameEn}
                  </span>
                  {preset.badge && (
                    <Badge
                      variant={isActive ? "default" : "secondary"}
                      className="shrink-0 text-[10px]"
                    >
                      {preset.badge}
                    </Badge>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                  {language === "vi"
                    ? preset.descriptionVi
                    : preset.descriptionEn}
                </p>
                <div className="mt-1.5 flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
                  <span>
                    {preset.graph.nodes.length} {t.canvas.nodes.toLowerCase()}
                  </span>
                  <span>·</span>
                  <span>
                    {preset.graph.edges.length} {t.canvas.edges.toLowerCase()}
                  </span>
                  <span>·</span>
                  <span>
                    {preset.graph.directed
                      ? t.canvas.directed
                      : t.canvas.undirected}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
