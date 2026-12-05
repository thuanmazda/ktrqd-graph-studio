import { useMemo } from "react"
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Eraser,
  GitBranch,
  Play,
  Route,
  Sparkles,
} from "lucide-react"
import {
  formatWeight,
  reconstructFloydPath,
  type AlgorithmId,
  type GraphEdge,
  type GraphNode,
} from "@/engine"
import { useI18n } from "@/i18n/useI18n"
import { useGraphStore } from "@/store/useGraphStore"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

function buildNodeLabelMap(nodes: GraphNode[]): Map<string, string> {
  return new Map(nodes.map((n) => [n.id, n.label]))
}

function getEdgeDisplay(
  edge: GraphEdge,
  labelMap: Map<string, string>,
  directed: boolean
): string {
  const src = labelMap.get(edge.source) ?? edge.source
  const dst = labelMap.get(edge.target) ?? edge.target
  return `${src} ${directed ? "→" : "—"} ${dst}`
}

export function AlgorithmPanel() {
  const { t, language } = useI18n()

  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const directed = useGraphStore((s) => s.directed)
  const algorithm = useGraphStore((s) => s.algorithm)
  const sourceId = useGraphStore((s) => s.sourceId)
  const sinkId = useGraphStore((s) => s.sinkId)
  const kValue = useGraphStore((s) => s.kValue)
  const showShortestPathTree = useGraphStore((s) => s.showShortestPathTree)
  const runOutput = useGraphStore((s) => s.runOutput)
  const selectedKRank = useGraphStore((s) => s.selectedKRank)
  const selectedFloydPair = useGraphStore((s) => s.selectedFloydPair)

  const setAlgorithm = useGraphStore((s) => s.setAlgorithm)
  const setDirected = useGraphStore((s) => s.setDirected)
  const setSourceId = useGraphStore((s) => s.setSourceId)
  const setSinkId = useGraphStore((s) => s.setSinkId)
  const swapSourceSink = useGraphStore((s) => s.swapSourceSink)
  const setKValue = useGraphStore((s) => s.setKValue)
  const setShowShortestPathTree = useGraphStore(
    (s) => s.setShowShortestPathTree
  )
  const runAlgorithm = useGraphStore((s) => s.runAlgorithm)
  const clearResult = useGraphStore((s) => s.clearResult)
  const setSelectedKRank = useGraphStore((s) => s.setSelectedKRank)
  const setSelectedFloydPair = useGraphStore((s) => s.setSelectedFloydPair)
  const setStepIndex = useGraphStore((s) => s.setStepIndex)

  const labelMap = useMemo(() => buildNodeLabelMap(nodes), [nodes])
  const edgeMap = useMemo(
    () => new Map(edges.map((e) => [e.id, e])),
    [edges]
  )

  const algorithmOptions: Array<{
    id: AlgorithmId
    label: string
    desc: string
  }> = [
    {
      id: "dijkstra",
      label: t.algorithms.dijkstra,
      desc: t.algorithms.dijkstraDesc,
    },
    {
      id: "max-flow",
      label: t.algorithms.maxFlow,
      desc: t.algorithms.maxFlowDesc,
    },
    {
      id: "bellman-ford",
      label: t.algorithms.bellmanFord,
      desc: t.algorithms.bellmanFordDesc,
    },
    {
      id: "floyd-warshall",
      label: t.algorithms.floydWarshall,
      desc: t.algorithms.floydWarshallDesc,
    },
    {
      id: "k-shortest-paths",
      label: t.algorithms.kShortestPaths,
      desc: t.algorithms.kShortestPathsDesc,
    },
    {
      id: "kruskal",
      label: t.algorithms.kruskal,
      desc: t.algorithms.kruskalDesc,
    },
    {
      id: "prim",
      label: t.algorithms.prim,
      desc: t.algorithms.primDesc,
    },
  ]

  const currentAlgoMeta =
    algorithmOptions.find((a) => a.id === algorithm) ?? algorithmOptions[0]

  const needsSource =
    algorithm === "dijkstra" ||
    algorithm === "max-flow" ||
    algorithm === "bellman-ford" ||
    algorithm === "k-shortest-paths" ||
    algorithm === "prim"

  const needsSink =
    algorithm === "dijkstra" ||
    algorithm === "max-flow" ||
    algorithm === "bellman-ford" ||
    algorithm === "k-shortest-paths"

  const isMst = algorithm === "kruskal" || algorithm === "prim"
  const clampedK = Math.max(2, Math.min(5, kValue))

  function handleSwitchToBellmanFord() {
    setAlgorithm("bellman-ford")
    if (!useGraphStore.getState().runOutput) {
      runAlgorithm()
    }
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-3.5 overflow-hidden p-3.5">
      {/* Algorithm Selection */}
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor="algorithm-select" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t.algorithms.selectAlgorithm}
        </Label>
        <Select
          value={algorithm}
          onValueChange={(val) => setAlgorithm(val as AlgorithmId)}
        >
          <SelectTrigger
            id="algorithm-select"
            className="w-full min-w-0 overflow-hidden [&_[data-slot=select-value]]:truncate"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {algorithmOptions.map((opt) => (
              <SelectItem key={opt.id} value={opt.id}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {currentAlgoMeta.desc}
        </p>
      </div>

      {/* Directed / Undirected Switch */}
      <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2">
        <div className="flex flex-col">
          <Label htmlFor="directed-switch" className="text-xs font-medium">
            {directed ? t.canvas.directed : t.canvas.undirected}
          </Label>
          {isMst && (
            <span className="text-[11px] text-muted-foreground">
              {t.algorithms.undirectedConverted}
            </span>
          )}
        </div>
        <Switch
          id="directed-switch"
          checked={directed}
          onCheckedChange={setDirected}
        />
      </div>

      {/* Source & Sink Selection */}
      {needsSource && (
        <div className="space-y-2 rounded-lg border bg-card p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <div className="min-w-0 space-y-1.5">
              <Label
                htmlFor="source-select"
                className="flex items-center gap-1.5 text-xs font-medium"
              >
                <span className="size-2.5 rounded-full bg-cyan-500 ring-2 ring-cyan-500/25" />
                {algorithm === "prim"
                  ? language === "vi"
                    ? "Đỉnh bắt đầu"
                    : "Start Vertex"
                  : t.canvas.sourceNode}
              </Label>
              <Select
                value={sourceId}
                onValueChange={setSourceId}
                disabled={nodes.length === 0}
              >
                <SelectTrigger
                  id="source-select"
                  size="sm"
                  className="w-full min-w-0 overflow-hidden [&_[data-slot=select-value]]:truncate"
                >
                  <SelectValue placeholder="-" />
                </SelectTrigger>
                <SelectContent>
                  {nodes.map((node) => (
                    <SelectItem key={node.id} value={node.id}>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2 rounded-full bg-cyan-500" />
                        <span className="font-medium">{node.label}</span>
                        {node.label !== node.id && (
                          <span className="text-xs text-muted-foreground">
                            ({node.id})
                          </span>
                        )}
                        {node.disabled && (
                          <span className="text-[10px] text-destructive">
                            ({t.whatIf.disabledLabel})
                          </span>
                        )}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {needsSink && (
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={swapSourceSink}
                disabled={nodes.length < 2}
                title={t.canvas.swapSourceSink}
                aria-label={t.canvas.swapSourceSink}
              >
                <ArrowLeftRight className="size-3.5" />
              </Button>
            )}
          </div>

          {needsSink && (
            <div className="min-w-0 space-y-1.5">
              <Label
                htmlFor="sink-select"
                className="flex items-center gap-1.5 text-xs font-medium"
              >
                <span className="size-2.5 rounded-full bg-rose-500 ring-2 ring-rose-500/25" />
                {t.canvas.sinkNode}
              </Label>
              <Select
                value={sinkId}
                onValueChange={setSinkId}
                disabled={nodes.length === 0}
              >
                <SelectTrigger
                  id="sink-select"
                  size="sm"
                  className="w-full min-w-0 overflow-hidden [&_[data-slot=select-value]]:truncate"
                >
                  <SelectValue placeholder="-" />
                </SelectTrigger>
                <SelectContent>
                  {nodes.map((node) => (
                    <SelectItem key={node.id} value={node.id}>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2 rounded-full bg-rose-500" />
                        <span className="font-medium">{node.label}</span>
                        {node.label !== node.id && (
                          <span className="text-xs text-muted-foreground">
                            ({node.id})
                          </span>
                        )}
                        {node.disabled && (
                          <span className="text-[10px] text-destructive">
                            ({t.whatIf.disabledLabel})
                          </span>
                        )}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      )}

      {/* K Slider for Yen K-Shortest Paths */}
      {algorithm === "k-shortest-paths" && (
        <div className="space-y-2 rounded-lg border bg-card p-3">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-medium">{t.algorithms.kValue}</Label>
            <Badge variant="secondary" className="font-mono">
              K = {clampedK}
            </Badge>
          </div>
          <Slider
            min={2}
            max={5}
            step={1}
            value={[clampedK]}
            onValueChange={([val]) => {
              if (typeof val === "number") setKValue(val)
            }}
          />
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>2</span>
            <span>3</span>
            <span>4</span>
            <span>5</span>
          </div>
        </div>
      )}

      {/* Shortest Path Tree Toggle for Dijkstra */}
      {algorithm === "dijkstra" && (
        <div className="flex items-center justify-between rounded-lg border bg-card px-3 py-2">
          <div className="flex items-center gap-2">
            <GitBranch className="size-3.5 text-primary" />
            <Label htmlFor="spt-switch" className="text-xs font-medium">
              {t.ktrqd.shortestPathTree}
            </Label>
          </div>
          <Switch
            id="spt-switch"
            checked={showShortestPathTree}
            onCheckedChange={setShowShortestPathTree}
          />
        </div>
      )}

      {/* Run & Clear Actions */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          className="flex-1 gap-1.5 shadow-xs"
          onClick={() => runAlgorithm()}
          disabled={nodes.length === 0}
        >
          <Play className="size-4 fill-current" />
          <span>{t.playback.run}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={clearResult}
          disabled={!runOutput}
          title={t.playback.reset}
          aria-label={t.playback.reset}
        >
          <Eraser className="size-4" />
        </Button>
      </div>

      {nodes.length === 0 && (
        <Alert>
          <AlertTriangle className="size-4" />
          <AlertDescription className="text-xs">
            {t.warnings.emptyGraph}
          </AlertDescription>
        </Alert>
      )}

      {/* Rich Result Summary Card */}
      {runOutput && (
        <Card className="gap-3 py-3 shadow-xs">
          <CardHeader className="px-3.5 pb-0">
            <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-primary" />
                {language === "vi" ? "Kết quả thuật toán" : "Algorithm Summary"}
              </span>
              <Badge variant="outline" className="font-mono text-[10px]">
                {runOutput.steps.length} {t.ktrqd.step.toLowerCase()}
              </Badge>
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-3 px-3.5">
            {/* Dijkstra Result */}
            {runOutput.algorithm === "dijkstra" && (
              <>
                {runOutput.hasNegativeWeight ? (
                  <Alert variant="destructive">
                    <AlertTriangle className="size-4" />
                    <AlertTitle className="text-xs font-semibold">
                      {language === "vi" ? "Trọng số âm" : "Negative Weight"}
                    </AlertTitle>
                    <AlertDescription className="mt-1 space-y-2 text-xs">
                      <p>
                        {language === "vi"
                          ? runOutput.warningVi ?? t.warnings.negativeWeightsDijkstra
                          : runOutput.warningEn ?? t.warnings.negativeWeightsDijkstra}
                      </p>
                      <Button
                        type="button"
                        size="xs"
                        variant="destructive"
                        onClick={handleSwitchToBellmanFord}
                        className="w-full"
                      >
                        {language === "vi"
                          ? "Chuyển sang Bellman-Ford"
                          : "Switch to Bellman-Ford"}
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between rounded-lg bg-primary/10 px-3 py-2.5">
                      <span className="text-xs font-medium text-muted-foreground">
                        {t.ktrqd.totalCost}
                      </span>
                      <Badge className="px-2.5 py-0.5 font-mono text-base font-bold">
                        {runOutput.reachable
                          ? formatWeight(runOutput.totalCost)
                          : "∞"}
                      </Badge>
                    </div>

                    {runOutput.reachable ? (
                      <div className="space-y-1">
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {t.ktrqd.optimalPath}
                        </span>
                        <div className="flex flex-wrap items-center gap-1 rounded-md border bg-muted/30 p-2">
                          {runOutput.pathNodeIds.map((id, idx) => (
                            <span key={`${id}-${idx}`} className="inline-flex items-center gap-1">
                              <Badge variant="secondary" className="font-mono text-xs">
                                {labelMap.get(id) ?? id}
                              </Badge>
                              {idx < runOutput.pathNodeIds.length - 1 && (
                                <ArrowRight className="size-3 text-muted-foreground" />
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <Alert variant="destructive">
                        <AlertTriangle className="size-4" />
                        <AlertDescription className="text-xs">
                          {t.warnings.noPathFound}
                        </AlertDescription>
                      </Alert>
                    )}

                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{t.ktrqd.iteration}</span>
                      <span className="font-mono font-medium text-foreground">
                        {runOutput.rows.length}
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Bellman-Ford Result */}
            {runOutput.algorithm === "bellman-ford" && (
              <div className="space-y-2.5">
                {runOutput.hasNegativeCycle ? (
                  <Alert variant="destructive">
                    <AlertTriangle className="size-4" />
                    <AlertTitle className="text-xs font-semibold">
                      {language === "vi" ? "Chu trình âm" : "Negative Cycle"}
                    </AlertTitle>
                    <AlertDescription className="text-xs">
                      {language === "vi"
                        ? runOutput.warningVi ?? t.warnings.negativeCycleDetected
                        : runOutput.warningEn ?? t.warnings.negativeCycleDetected}
                    </AlertDescription>
                  </Alert>
                ) : (
                  <>
                    <div className="flex items-center justify-between rounded-lg bg-primary/10 px-3 py-2.5">
                      <span className="text-xs font-medium text-muted-foreground">
                        {t.ktrqd.totalCost}
                      </span>
                      <Badge className="px-2.5 py-0.5 font-mono text-base font-bold">
                        {runOutput.reachable
                          ? formatWeight(runOutput.totalCost)
                          : "∞"}
                      </Badge>
                    </div>
                    {runOutput.reachable ? (
                      <div className="space-y-1">
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {t.ktrqd.optimalPath}
                        </span>
                        <div className="flex flex-wrap items-center gap-1 rounded-md border bg-muted/30 p-2">
                          {runOutput.pathNodeIds.map((id, idx) => (
                            <span key={`${id}-${idx}`} className="inline-flex items-center gap-1">
                              <Badge variant="secondary" className="font-mono text-xs">
                                {labelMap.get(id) ?? id}
                              </Badge>
                              {idx < runOutput.pathNodeIds.length - 1 && (
                                <ArrowRight className="size-3 text-muted-foreground" />
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <Alert variant="destructive">
                        <AlertTriangle className="size-4" />
                        <AlertDescription className="text-xs">
                          {t.warnings.noPathFound}
                        </AlertDescription>
                      </Alert>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Max Flow Result */}
            {runOutput.algorithm === "max-flow" && (
              <div className="space-y-3">
                <div className="rounded-lg border border-primary/20 bg-primary/10 p-3 text-center">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {t.ktrqd.maxFlowValue}
                  </div>
                  <div className="mt-1 font-mono text-2xl font-bold text-primary">
                    Max Flow = {formatWeight(runOutput.maxFlow)}
                  </div>
                  <div className="mt-1.5 flex justify-center">
                    <Badge
                      variant="secondary"
                      className="gap-1 border border-emerald-500/30 bg-emerald-500/15 font-mono text-xs text-emerald-700 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="size-3" />
                      Min-Cut = {formatWeight(runOutput.minCut.cutCapacity)}
                      {runOutput.maxFlow === runOutput.minCut.cutCapacity
                        ? " ✓"
                        : ""}
                    </Badge>
                  </div>
                </div>

                {/* S / T Partitions */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-md border bg-cyan-500/5 p-2">
                    <div className="mb-1 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                      S ({runOutput.minCut.setS.length})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {runOutput.minCut.setS.map((id) => (
                        <Badge key={id} variant="outline" className="font-mono text-[10px]">
                          {labelMap.get(id) ?? id}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-md border bg-rose-500/5 p-2">
                    <div className="mb-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                      T ({runOutput.minCut.setT.length})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {runOutput.minCut.setT.map((id) => (
                        <Badge key={id} variant="outline" className="font-mono text-[10px]">
                          {labelMap.get(id) ?? id}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Scrollable Edge Flow Table */}
                <div className="min-w-0 space-y-1">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    {t.ktrqd.edgeFlowTable}
                  </div>
                  <ScrollArea className="h-44 w-full min-w-0 rounded-md border [&_[data-slot=scroll-area-viewport]>div]:!block">
                    <div className="divide-y p-1.5">
                      {edges
                        .filter((e) => !e.disabled)
                        .map((edge) => {
                          const flow = runOutput.edgeFlows[edge.id] ?? 0
                          const cap =
                            runOutput.edgeCapacities[edge.id] ??
                            edge.capacity ??
                            edge.weight
                          const saturated = cap > 0 && flow >= cap
                          return (
                            <div
                              key={edge.id}
                              className="flex items-center justify-between gap-2 px-1.5 py-1.5 text-xs"
                            >
                              <span className="font-mono font-medium">
                                {labelMap.get(edge.source) ?? edge.source}
                                {directed ? "->" : "--"}
                                {labelMap.get(edge.target) ?? edge.target}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono tabular-nums">
                                  {formatWeight(flow)} / {formatWeight(cap)}
                                </span>
                                {saturated ? (
                                  <Badge
                                    variant="secondary"
                                    className="bg-amber-500/15 px-1.5 text-[10px] text-amber-700 dark:text-amber-300"
                                  >
                                    {t.ktrqd.saturated}
                                  </Badge>
                                ) : flow > 0 ? (
                                  <span className="size-2 rounded-full bg-emerald-500" />
                                ) : (
                                  <span className="size-2 rounded-full bg-muted-foreground/30" />
                                )}
                              </div>
                            </div>
                          )
                        })}
                    </div>
                  </ScrollArea>
                </div>
              </div>
            )}

            {/* Yen K-Shortest Paths Result */}
            {runOutput.algorithm === "k-shortest-paths" && (
              <div className="space-y-2">
                {runOutput.warningVi && (
                  <Alert variant="destructive">
                    <AlertTriangle className="size-4" />
                    <AlertDescription className="text-xs">
                      {language === "vi" ? runOutput.warningVi : runOutput.warningEn}
                    </AlertDescription>
                  </Alert>
                )}

                {runOutput.paths.length > 0 && (
                  <div className="space-y-1.5">
                    {runOutput.paths.map((item, idx) => {
                      const isSelected = selectedKRank === item.rank
                      return (
                        <button
                          key={item.rank}
                          type="button"
                          onClick={() => {
                            setSelectedKRank(item.rank)
                            setStepIndex(idx)
                          }}
                          className={cn(
                            "w-full rounded-lg border p-2 text-left transition-colors",
                            isSelected
                              ? "border-primary bg-primary/10 ring-1 ring-primary"
                              : "bg-card hover:bg-muted/50"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Badge
                              variant={isSelected ? "default" : "secondary"}
                              className="font-mono text-xs"
                            >
                              #{item.rank}
                            </Badge>
                            <Badge variant="outline" className="font-mono text-xs font-semibold">
                              {t.ktrqd.totalCost}: {formatWeight(item.totalCost)}
                            </Badge>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1 text-xs">
                            {item.nodeIds.map((id, nIdx) => (
                              <span key={`${id}-${nIdx}`} className="inline-flex items-center gap-1 font-mono">
                                <span>{labelMap.get(id) ?? id}</span>
                                {nIdx < item.nodeIds.length - 1 && (
                                  <ArrowRight className="size-3 text-muted-foreground" />
                                )}
                              </span>
                            ))}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Floyd-Warshall Result */}
            {runOutput.algorithm === "floyd-warshall" && (
              <div className="space-y-2.5">
                {runOutput.hasNegativeCycle && (
                  <Alert variant="destructive">
                    <AlertTriangle className="size-4" />
                    <AlertDescription className="text-xs">
                      {language === "vi" ? runOutput.warningVi : runOutput.warningEn}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs">
                  <span className="text-muted-foreground">
                    {t.ktrqd.distanceMatrix}
                  </span>
                  <Badge variant="secondary" className="font-mono">
                    {runOutput.nodeIds.length} × {runOutput.nodeIds.length}
                  </Badge>
                </div>

                {selectedFloydPair ? (
                  (() => {
                    const pairRes = reconstructFloydPath(
                      runOutput,
                      selectedFloydPair.from,
                      selectedFloydPair.to
                    )
                    const fromLbl =
                      labelMap.get(selectedFloydPair.from) ??
                      selectedFloydPair.from
                    const toLbl =
                      labelMap.get(selectedFloydPair.to) ?? selectedFloydPair.to
                    return (
                      <div className="space-y-1.5 rounded-lg border bg-primary/5 p-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1 font-semibold">
                            <Route className="size-3.5 text-primary" />
                            {fromLbl} → {toLbl}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => setSelectedFloydPair(null)}
                          >
                            {language === "vi" ? "Bỏ chọn" : "Clear"}
                          </Button>
                        </div>
                        <div className="font-mono text-xs">
                          {pairRes.reachable
                            ? `${pairRes.nodeIds
                                .map((id) => labelMap.get(id) ?? id)
                                .join(" → ")} (${formatWeight(pairRes.totalCost)})`
                            : pairRes.summary}
                        </div>
                      </div>
                    )
                  })()
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {language === "vi"
                      ? "Nhấp một ô (i, j) trong bảng ma trận ở thanh bên phải để tô sáng đường đi trên canvas."
                      : "Click any cell (i, j) in the right inspector matrix to highlight the shortest path."}
                  </p>
                )}
              </div>
            )}

            {/* MST Result (Kruskal / Prim) */}
            {(runOutput.algorithm === "kruskal" ||
              runOutput.algorithm === "prim") && (
              <div className="space-y-2.5">
                {!runOutput.isConnected && (
                  <Alert>
                    <AlertTriangle className="size-4" />
                    <AlertDescription className="text-xs">
                      {language === "vi"
                        ? runOutput.warningVi ?? t.warnings.disconnectedMst
                        : runOutput.warningEn ?? t.warnings.disconnectedMst}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex items-center justify-between rounded-lg bg-primary/10 px-3 py-2.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    {t.ktrqd.mstTotalWeight}
                  </span>
                  <Badge className="px-2.5 py-0.5 font-mono text-base font-bold">
                    {formatWeight(runOutput.totalWeight)}
                  </Badge>
                </div>

                <Separator />

                <div className="min-w-0 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                    <span>{t.ktrqd.mstEdges}</span>
                    <span className="font-mono">
                      {runOutput.selectedEdgeIds.length}
                    </span>
                  </div>
                  <ScrollArea className="h-40 w-full min-w-0 rounded-md border [&_[data-slot=scroll-area-viewport]>div]:!block">
                    <div className="divide-y p-1.5">
                      {runOutput.selectedEdgeIds.map((edgeId) => {
                        const edge = edgeMap.get(edgeId)
                        if (!edge) return null
                        return (
                          <div
                            key={edgeId}
                            className="flex items-center justify-between px-1.5 py-1 text-xs"
                          >
                            <span className="font-mono font-medium">
                              {getEdgeDisplay(edge, labelMap, false)}
                            </span>
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {formatWeight(edge.weight)}
                            </Badge>
                          </div>
                        )
                      })}
                    </div>
                  </ScrollArea>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
