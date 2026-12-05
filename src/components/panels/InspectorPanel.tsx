import { useEffect, useMemo, useRef, useState } from "react"
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ListOrdered,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  Table2,
} from "lucide-react"
import {
  computeGraphStats,
  formatWeight,
  reconstructFloydPath,
  type AlgorithmRunOutput,
  type GraphData,
  type GraphEdge,
  type GraphNode,
} from "@/engine"
import { useI18n } from "@/i18n/useI18n"
import { useGraphStore } from "@/store/useGraphStore"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

function getMetricForOutput(
  output: AlgorithmRunOutput | null
): { value: number | null; label: string; kind: "cost" | "flow" | "weight" } {
  if (!output) return { value: null, label: "-", kind: "cost" }
  switch (output.algorithm) {
    case "dijkstra":
    case "bellman-ford":
      return {
        value: output.reachable ? output.totalCost : null,
        label: output.reachable ? formatWeight(output.totalCost) : "∞",
        kind: "cost",
      }
    case "max-flow":
      return {
        value: output.maxFlow,
        label: formatWeight(output.maxFlow),
        kind: "flow",
      }
    case "k-shortest-paths": {
      const first = output.paths[0]
      return {
        value: first ? first.totalCost : null,
        label: first ? formatWeight(first.totalCost) : "∞",
        kind: "cost",
      }
    }
    case "kruskal":
    case "prim":
      return {
        value: output.totalWeight,
        label: formatWeight(output.totalWeight),
        kind: "weight",
      }
    case "floyd-warshall":
      return {
        value: output.hasNegativeCycle ? null : 0,
        label: output.hasNegativeCycle ? "Negative Cycle" : "OK",
        kind: "cost",
      }
  }
}

function getOptimalEdgeIds(output: AlgorithmRunOutput | null): Set<string> {
  if (!output) return new Set()
  switch (output.algorithm) {
    case "dijkstra":
    case "bellman-ford":
      return new Set(output.pathEdgeIds)
    case "max-flow":
      return new Set(
        Object.entries(output.edgeFlows)
          .filter(([, f]) => f > 0)
          .map(([id]) => id)
      )
    case "k-shortest-paths":
      return new Set(output.paths[0]?.edgeIds ?? [])
    case "kruskal":
    case "prim":
      return new Set(output.selectedEdgeIds)
    case "floyd-warshall":
      return new Set()
  }
}

function formatCellLabel(
  dist: number | undefined,
  pred: string | null | undefined,
  labelMap: Map<string, string>
): string {
  if (dist === undefined || !Number.isFinite(dist)) return "(∞, -)"
  const predLabel = pred ? labelMap.get(pred) ?? pred : "-"
  return `(${formatWeight(dist)}, ${predLabel})`
}

export function InspectorPanel() {
  const { t, language } = useI18n()

  const activePresetId = useGraphStore((s) => s.activePresetId)
  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const directed = useGraphStore((s) => s.directed)
  const sourceId = useGraphStore((s) => s.sourceId)
  const sinkId = useGraphStore((s) => s.sinkId)
  const algorithm = useGraphStore((s) => s.algorithm)
  const runOutput = useGraphStore((s) => s.runOutput)
  const storeBaseline = useGraphStore((s) => s.baselineOutput)
  const currentStepIndex = useGraphStore((s) => s.currentStepIndex)
  const selectedFloydPair = useGraphStore((s) => s.selectedFloydPair)

  const setStepIndex = useGraphStore((s) => s.setStepIndex)
  const setPlaying = useGraphStore((s) => s.setPlaying)
  const setSelectedFloydPair = useGraphStore((s) => s.setSelectedFloydPair)
  const setSelectedKRank = useGraphStore((s) => s.setSelectedKRank)
  const toggleEdgeDisabled = useGraphStore((s) => s.toggleEdgeDisabled)
  const toggleNodeDisabled = useGraphStore((s) => s.toggleNodeDisabled)
  const updateEdgeWeight = useGraphStore((s) => s.updateEdgeWeight)
  const resetWhatIf = useGraphStore((s) => s.resetWhatIf)
  const runAlgorithm = useGraphStore((s) => s.runAlgorithm)

  // Preserve original edge weights & baseline when user modifies weights in What-If
  const [modifiedEdgeOriginals, setModifiedEdgeOriginals] = useState<
    Record<string, { weight: number; capacity?: number }>
  >({})
  const [weightBaseline, setWeightBaseline] =
    useState<AlgorithmRunOutput | null>(null)
  const prevPresetRef = useRef<string | null>(activePresetId)
  const prevAlgoRef = useRef(algorithm)

  useEffect(() => {
    if (
      prevPresetRef.current !== activePresetId ||
      prevAlgoRef.current !== algorithm
    ) {
      prevPresetRef.current = activePresetId
      prevAlgoRef.current = algorithm
      setModifiedEdgeOriginals({})
      setWeightBaseline(null)
    }
  }, [activePresetId, algorithm])

  const labelMap = useMemo(
    () => new Map<string, string>(nodes.map((n) => [n.id, n.label])),
    [nodes]
  )
  const edgeMap = useMemo(
    () => new Map<string, GraphEdge>(edges.map((e) => [e.id, e])),
    [edges]
  )
  const activeNodes = useMemo(
    () => nodes.filter((n) => !n.disabled),
    [nodes]
  )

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
  const stats = useMemo(() => computeGraphStats(currentGraph), [currentGraph])

  const hasDisabled =
    nodes.some((n) => n.disabled) || edges.some((e) => e.disabled)
  const hasModifiedWeights = Object.keys(modifiedEdgeOriginals).length > 0
  const hasAnyWhatIf = hasDisabled || hasModifiedWeights

  const effectiveBaseline =
    weightBaseline && weightBaseline.algorithm === runOutput?.algorithm
      ? weightBaseline
      : storeBaseline

  const baselineMetric = getMetricForOutput(effectiveBaseline)
  const currentMetric = getMetricForOutput(runOutput)
  const optimalEdgeIds = useMemo(
    () => getOptimalEdgeIds(effectiveBaseline ?? runOutput),
    [effectiveBaseline, runOutput]
  )

  const sortedEdgesForWhatIf = useMemo(() => {
    return [...edges].sort((a, b) => {
      const aOpt = optimalEdgeIds.has(a.id) ? 0 : 1
      const bOpt = optimalEdgeIds.has(b.id) ? 0 : 1
      if (aOpt !== bOpt) return aOpt - bOpt
      if (Boolean(a.disabled) !== Boolean(b.disabled)) {
        return a.disabled ? -1 : 1
      }
      return a.id.localeCompare(b.id)
    })
  }, [edges, optimalEdgeIds])

  function jumpToStep(idx: number) {
    setPlaying(false)
    setStepIndex(idx)
  }

  function handleWhatIfToggleEdge(edgeId: string) {
    if (!runOutput) {
      runAlgorithm()
    }
    toggleEdgeDisabled(edgeId)
  }

  function handleWhatIfWeightChange(edge: GraphEdge, nextWeight: number) {
    if (!weightBaseline && runOutput) {
      setWeightBaseline(runOutput)
    } else if (!runOutput) {
      const fresh = runAlgorithm()
      setWeightBaseline(fresh)
    }
    setModifiedEdgeOriginals((prev) => {
      if (prev[edge.id]) return prev
      return {
        ...prev,
        [edge.id]: { weight: edge.weight, capacity: edge.capacity },
      }
    })
    updateEdgeWeight(
      edge.id,
      nextWeight,
      edge.capacity !== undefined ? nextWeight : undefined
    )
  }

  function handleRestoreAllWhatIf() {
    const entries = Object.entries(modifiedEdgeOriginals)
    for (const [edgeId, orig] of entries) {
      if (edgeMap.has(edgeId)) {
        updateEdgeWeight(edgeId, orig.weight, orig.capacity)
      }
    }
    setModifiedEdgeOriginals({})
    setWeightBaseline(null)
    resetWhatIf()
  }

  function renderDeltaBadge() {
    if (!runOutput || !effectiveBaseline) return null
    if (runOutput.algorithm === "floyd-warshall") return null

    if (currentMetric.value === null && baselineMetric.value !== null) {
      return (
        <Badge variant="destructive" className="font-mono text-xs">
          {language === "vi" ? "Mất kết nối" : "Unreachable"}
        </Badge>
      )
    }
    if (currentMetric.value === null || baselineMetric.value === null) {
      return null
    }

    const diff = currentMetric.value - baselineMetric.value
    if (diff === 0) {
      return (
        <Badge variant="secondary" className="font-mono text-xs">
          {t.whatIf.sameResult} (0)
        </Badge>
      )
    }
    const sign = diff > 0 ? "+" : ""
    const isWorse =
      currentMetric.kind === "flow" ? diff < 0 : diff > 0
    return (
      <Badge
        variant={isWorse ? "destructive" : "default"}
        className="font-mono text-xs"
      >
        {sign}
        {formatWeight(diff)}
      </Badge>
    )
  }

  return (
    <Tabs defaultValue="table" className="flex h-full flex-col gap-0">
      <div className="border-b px-3 py-2">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="table" className="gap-1 px-1.5 text-xs">
            <Table2 className="size-3.5" />
            <span className="truncate">
              {language === "vi" ? "Bảng lặp" : "Table"}
            </span>
          </TabsTrigger>
          <TabsTrigger value="log" className="gap-1 px-1.5 text-xs">
            <ListOrdered className="size-3.5" />
            <span className="truncate">
              {language === "vi" ? "Nhật ký" : "Steps"}
            </span>
          </TabsTrigger>
          <TabsTrigger value="what-if" className="gap-1 px-1.5 text-xs">
            <SlidersHorizontal className="size-3.5" />
            <span className="truncate">What-If</span>
          </TabsTrigger>
        </TabsList>
      </div>

      {/* Tab 1: KTRQĐ Iteration Table */}
      <TabsContent value="table" className="min-h-0 min-w-0 flex-1 overflow-hidden">
        <ScrollArea className="h-full w-full min-w-0 [&_[data-slot=scroll-area-viewport]>div]:!block">
          <div className="space-y-3 p-3.5">
            {!runOutput ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                <Table2 className="mb-2 size-7 opacity-40" />
                <p>{t.playback.noStepsYet}</p>
              </div>
            ) : runOutput.algorithm === "dijkstra" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    {t.ktrqd.stepTableTitle}
                  </span>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    (d[v], p[v])
                  </Badge>
                </div>

                <div className="overflow-x-auto rounded-lg border">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="h-8 px-2 font-mono text-[11px]">
                          {t.ktrqd.step}
                        </TableHead>
                        <TableHead className="h-8 px-2 font-mono text-[11px]">
                          u*
                        </TableHead>
                        {activeNodes.map((node: GraphNode) => (
                          <TableHead
                            key={node.id}
                            className="h-8 px-2 text-center font-mono text-[11px]"
                          >
                            {node.label}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {runOutput.rows.map((row, rowIdx) => {
                        const isActiveRow = rowIdx === currentStepIndex
                        const uLabel = row.selectedNodeId
                          ? labelMap.get(row.selectedNodeId) ?? row.selectedNodeId
                          : "-"
                        return (
                          <TableRow
                            key={row.step}
                            onClick={() => jumpToStep(rowIdx)}
                            className={cn(
                              "cursor-pointer",
                              isActiveRow && "bg-primary/10 hover:bg-primary/15"
                            )}
                          >
                            <TableCell className="px-2 py-1.5 font-mono font-medium">
                              {row.step}
                            </TableCell>
                            <TableCell className="px-2 py-1.5 font-mono font-semibold text-primary">
                              {uLabel}
                            </TableCell>
                            {activeNodes.map((node) => {
                              const isSelectedCell =
                                row.selectedNodeId === node.id
                              const isRelaxed =
                                row.relaxedNodeIds.includes(node.id)
                              const isSettled = row.settledIds.includes(node.id)
                              return (
                                <TableCell
                                  key={node.id}
                                  className={cn(
                                    "px-2 py-1.5 text-center font-mono text-[11px] tabular-nums",
                                    isSelectedCell &&
                                      "bg-cyan-500/20 font-bold text-cyan-800 dark:text-cyan-200",
                                    !isSelectedCell &&
                                      isRelaxed &&
                                      "bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300",
                                    !isSelectedCell &&
                                      !isRelaxed &&
                                      isSettled &&
                                      "text-muted-foreground"
                                  )}
                                >
                                  {formatCellLabel(
                                    row.distances[node.id],
                                    row.predecessors[node.id],
                                    labelMap
                                  )}
                                </TableCell>
                              )
                            })}
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2.5 rounded-xs bg-cyan-500/30 border border-cyan-500/50" />
                    {language === "vi" ? "Đỉnh cố định (u*)" : "Settled (u*)"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2.5 rounded-xs bg-emerald-500/25 border border-emerald-500/50" />
                    {language === "vi" ? "Nhãn được cải thiện" : "Relaxed"}
                  </span>
                </div>
              </div>
            ) : runOutput.algorithm === "max-flow" ? (
              <div className="space-y-4">
                {/* Augmenting Paths Table */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">
                      {t.ktrqd.augmentingPaths}
                    </span>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {runOutput.augmentSteps.length}
                    </Badge>
                  </div>
                  <div className="overflow-x-auto rounded-lg border">
                    <Table className="text-xs">
                      <TableHeader>
                        <TableRow className="bg-muted/50">
                          <TableHead className="h-8 px-2 font-mono text-[11px]">
                            {t.ktrqd.pathIndex}
                          </TableHead>
                          <TableHead className="h-8 px-2 text-[11px]">
                            {t.ktrqd.augmentingPath}
                          </TableHead>
                          <TableHead className="h-8 px-2 text-right font-mono text-[11px]">
                            Δ
                          </TableHead>
                          <TableHead className="h-8 px-2 text-right font-mono text-[11px]">
                            ∑F
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {runOutput.augmentSteps.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={4}
                              className="py-4 text-center text-muted-foreground"
                            >
                              {t.warnings.noFlowPossible}
                            </TableCell>
                          </TableRow>
                        ) : (
                          runOutput.augmentSteps.map((aug) => {
                            const isActive = aug.step === currentStepIndex
                            return (
                              <TableRow
                                key={aug.step}
                                onClick={() => jumpToStep(aug.step)}
                                className={cn(
                                  "cursor-pointer",
                                  isActive && "bg-primary/10 hover:bg-primary/15"
                                )}
                              >
                                <TableCell className="px-2 py-1.5 font-mono">
                                  {aug.step}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 font-mono text-[11px]">
                                  {aug.pathNodeIds
                                    .map((id) => labelMap.get(id) ?? id)
                                    .join("→")}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                                  +{formatWeight(aug.bottleneck)}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-right font-mono font-bold">
                                  {formatWeight(aug.cumulativeFlow)}
                                </TableCell>
                              </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                {/* Edge Flow Table */}
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold">
                    {t.ktrqd.edgeFlowTable}
                  </span>
                  <div className="overflow-x-auto rounded-lg border">
                    <Table className="text-xs">
                      <TableHeader>
                        <TableRow className="bg-muted/50">
                          <TableHead className="h-8 px-2 text-[11px]">
                            {t.ktrqd.edge}
                          </TableHead>
                          <TableHead className="h-8 px-2 text-right font-mono text-[11px]">
                            f / c
                          </TableHead>
                          <TableHead className="h-8 px-2 text-right text-[11px]">
                            {t.ktrqd.utilization}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {edges
                          .filter((e) => !e.disabled)
                          .map((edge) => {
                            const flow = runOutput.edgeFlows[edge.id] ?? 0
                            const cap =
                              runOutput.edgeCapacities[edge.id] ??
                              edge.capacity ??
                              edge.weight
                            const pct =
                              cap > 0 ? Math.round((flow / cap) * 100) : 0
                            return (
                              <TableRow key={edge.id}>
                                <TableCell className="px-2 py-1.5 font-mono">
                                  {labelMap.get(edge.source) ?? edge.source} →{" "}
                                  {labelMap.get(edge.target) ?? edge.target}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-right font-mono tabular-nums">
                                  {formatWeight(flow)} / {formatWeight(cap)}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-right">
                                  <Badge
                                    variant={
                                      pct >= 100 ? "default" : "secondary"
                                    }
                                    className="font-mono text-[10px]"
                                  >
                                    {pct}%
                                  </Badge>
                                </TableCell>
                              </TableRow>
                            )
                          })}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                {/* Min-Cut Summary */}
                <Card className="gap-2 py-3">
                  <CardHeader className="px-3 pb-0">
                    <CardTitle className="flex items-center justify-between text-xs">
                      <span>{t.ktrqd.minCutTitle}</span>
                      <Badge
                        variant="secondary"
                        className="gap-1 bg-emerald-500/15 font-mono text-emerald-700 dark:text-emerald-300"
                      >
                        <CheckCircle2 className="size-3" />
                        {formatWeight(runOutput.minCut.cutCapacity)}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-1.5 px-3 text-xs">
                    <div>
                      <span className="font-semibold text-cyan-600 dark:text-cyan-400">
                        S:{" "}
                      </span>
                      <span className="font-mono">
                        {"{"}
                        {runOutput.minCut.setS
                          .map((id) => labelMap.get(id) ?? id)
                          .join(", ")}
                        {"}"}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        T:{" "}
                      </span>
                      <span className="font-mono">
                        {"{"}
                        {runOutput.minCut.setT
                          .map((id) => labelMap.get(id) ?? id)
                          .join(", ")}
                        {"}"}
                      </span>
                    </div>
                    <div className="pt-1">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {t.ktrqd.cutEdges}:
                      </span>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {runOutput.minCut.cutEdgeIds.map((eId) => {
                          const edge = edgeMap.get(eId)
                          if (!edge) return null
                          return (
                            <Badge
                              key={eId}
                              variant="outline"
                              className="font-mono text-[10px]"
                            >
                              {labelMap.get(edge.source) ?? edge.source}→
                              {labelMap.get(edge.target) ?? edge.target} (
                              {formatWeight(
                                runOutput.edgeCapacities[eId] ??
                                  edge.capacity ??
                                  edge.weight
                              )}
                              )
                            </Badge>
                          )
                        })}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            ) : runOutput.algorithm === "floyd-warshall" ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    {t.ktrqd.distanceMatrix}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {language === "vi"
                      ? "Nhấp ô (i, j) để xem đường đi"
                      : "Click cell (i, j) for path"}
                  </span>
                </div>

                {(() => {
                  const activeMatrix =
                    runOutput.steps[currentStepIndex]?.matrix ??
                    runOutput.distMatrix
                  return (
                    <div className="overflow-x-auto rounded-lg border">
                      <Table className="text-xs">
                        <TableHeader>
                          <TableRow className="bg-muted/50">
                            <TableHead className="h-8 px-2 font-mono text-[11px]">
                              i \ j
                            </TableHead>
                            {runOutput.nodeIds.map((id) => (
                              <TableHead
                                key={id}
                                className="h-8 px-2 text-center font-mono text-[11px]"
                              >
                                {runOutput.nodeLabels[id] ?? id}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {runOutput.nodeIds.map((fromId, i) => (
                            <TableRow key={fromId}>
                              <TableCell className="bg-muted/30 px-2 py-1.5 font-mono font-semibold">
                                {runOutput.nodeLabels[fromId] ?? fromId}
                              </TableCell>
                              {runOutput.nodeIds.map((toId, j) => {
                                const val = activeMatrix[i]?.[j] ?? Infinity
                                const isSelected =
                                  selectedFloydPair?.from === fromId &&
                                  selectedFloydPair?.to === toId
                                const isNegDiag = i === j && val < 0
                                return (
                                  <TableCell
                                    key={toId}
                                    className="p-0.5 text-center"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelectedFloydPair({
                                          from: fromId,
                                          to: toId,
                                        })
                                      }
                                      className={cn(
                                        "w-full rounded px-1.5 py-1 font-mono text-[11px] tabular-nums transition-colors hover:bg-primary/15",
                                        isSelected &&
                                          "bg-primary text-primary-foreground hover:bg-primary",
                                        !isSelected &&
                                          i === j &&
                                          "bg-muted/40 text-muted-foreground",
                                        isNegDiag &&
                                          "bg-destructive/20 font-bold text-destructive"
                                      )}
                                    >
                                      {formatWeight(val)}
                                    </button>
                                  </TableCell>
                                )
                              })}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )
                })()}

                {selectedFloydPair && (
                  <div className="rounded-lg border bg-primary/5 p-2.5 text-xs">
                    <div className="font-semibold">
                      {labelMap.get(selectedFloydPair.from) ??
                        selectedFloydPair.from}{" "}
                      →{" "}
                      {labelMap.get(selectedFloydPair.to) ??
                        selectedFloydPair.to}
                    </div>
                    <div className="mt-1 font-mono">
                      {
                        reconstructFloydPath(
                          runOutput,
                          selectedFloydPair.from,
                          selectedFloydPair.to
                        ).summary
                      }
                    </div>
                  </div>
                )}
              </div>
            ) : runOutput.algorithm === "bellman-ford" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    Bellman-Ford ({t.ktrqd.passNumber})
                  </span>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    (d[v], p[v])
                  </Badge>
                </div>

                <div className="overflow-x-auto rounded-lg border">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="h-8 px-2 font-mono text-[11px]">
                          {t.ktrqd.passNumber}
                        </TableHead>
                        {activeNodes.map((node) => (
                          <TableHead
                            key={node.id}
                            className="h-8 px-2 text-center font-mono text-[11px]"
                          >
                            {node.label}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {runOutput.rows.map((row, idx) => {
                        const isActive = idx === currentStepIndex
                        return (
                          <TableRow
                            key={row.step}
                            onClick={() => jumpToStep(idx)}
                            className={cn(
                              "cursor-pointer",
                              isActive && "bg-primary/10 hover:bg-primary/15"
                            )}
                          >
                            <TableCell className="px-2 py-1.5 font-mono font-medium">
                              {row.step}
                            </TableCell>
                            {activeNodes.map((node) => {
                              const isRelaxed =
                                row.relaxedNodeIds.includes(node.id)
                              return (
                                <TableCell
                                  key={node.id}
                                  className={cn(
                                    "px-2 py-1.5 text-center font-mono text-[11px] tabular-nums",
                                    isRelaxed &&
                                      "bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300"
                                  )}
                                >
                                  {formatCellLabel(
                                    row.distances[node.id],
                                    row.predecessors[node.id],
                                    labelMap
                                  )}
                                </TableCell>
                              )
                            })}
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : runOutput.algorithm === "kruskal" ||
              runOutput.algorithm === "prim" ? (
              <div className="space-y-2">
                <span className="text-xs font-semibold">
                  {runOutput.algorithm === "kruskal"
                    ? "Kruskal MST"
                    : "Prim MST"}
                </span>
                <div className="overflow-x-auto rounded-lg border">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="h-8 px-2 font-mono text-[11px]">
                          {t.ktrqd.step}
                        </TableHead>
                        <TableHead className="h-8 px-2 text-[11px]">
                          {t.ktrqd.edge}
                        </TableHead>
                        <TableHead className="h-8 px-2 text-right font-mono text-[11px]">
                          w
                        </TableHead>
                        <TableHead className="h-8 px-2 text-right text-[11px]">
                          {language === "vi" ? "Kết quả" : "Status"}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {runOutput.steps.map((step, idx) => {
                        const activeEdgeId = step.activeEdgeIds[0]
                        const edge = activeEdgeId
                          ? edgeMap.get(activeEdgeId)
                          : undefined
                        const accepted =
                          activeEdgeId !== undefined &&
                          step.highlightEdgeIds.includes(activeEdgeId)
                        return (
                          <TableRow
                            key={step.step}
                            onClick={() => jumpToStep(idx)}
                            className={cn(
                              "cursor-pointer",
                              idx === currentStepIndex &&
                                "bg-primary/10 hover:bg-primary/15"
                            )}
                          >
                            <TableCell className="px-2 py-1.5 font-mono">
                              {step.step}
                            </TableCell>
                            <TableCell className="px-2 py-1.5 font-mono">
                              {edge
                                ? `${labelMap.get(edge.source) ?? edge.source} — ${labelMap.get(edge.target) ?? edge.target}`
                                : language === "vi"
                                  ? "Khởi tạo"
                                  : "Init"}
                            </TableCell>
                            <TableCell className="px-2 py-1.5 text-right font-mono">
                              {edge ? formatWeight(edge.weight) : "-"}
                            </TableCell>
                            <TableCell className="px-2 py-1.5 text-right">
                              {edge ? (
                                <Badge
                                  variant={accepted ? "default" : "outline"}
                                  className="text-[10px]"
                                >
                                  {accepted
                                    ? language === "vi"
                                      ? "Chọn"
                                      : "Accept"
                                    : language === "vi"
                                      ? "Bỏ qua"
                                      : "Skip"}
                                </Badge>
                              ) : (
                                "-"
                              )}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : runOutput.algorithm === "k-shortest-paths" ? (
              /* K-Shortest Paths table */
              <div className="space-y-2">
                <span className="text-xs font-semibold">
                  {t.algorithms.kShortestPaths}
                </span>
                <div className="overflow-x-auto rounded-lg border">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="h-8 px-2 font-mono text-[11px]">
                          {t.ktrqd.rank}
                        </TableHead>
                        <TableHead className="h-8 px-2 text-[11px]">
                          {t.ktrqd.path}
                        </TableHead>
                        <TableHead className="h-8 px-2 text-right font-mono text-[11px]">
                          {t.ktrqd.totalCost}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {runOutput.paths.map((p, idx) => (
                        <TableRow
                          key={p.rank}
                          onClick={() => {
                            setSelectedKRank(p.rank)
                            jumpToStep(idx)
                          }}
                          className={cn(
                            "cursor-pointer",
                            idx === currentStepIndex &&
                              "bg-primary/10 hover:bg-primary/15"
                          )}
                        >
                          <TableCell className="px-2 py-1.5 font-mono font-semibold">
                            #{p.rank}
                          </TableCell>
                          <TableCell className="px-2 py-1.5 font-mono">
                            {p.nodeIds
                              .map((id) => labelMap.get(id) ?? id)
                              .join("→")}
                          </TableCell>
                          <TableCell className="px-2 py-1.5 text-right font-mono font-bold">
                            {formatWeight(p.totalCost)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : null}
          </div>
        </ScrollArea>
      </TabsContent>

      {/* Tab 2: Step-by-Step Log */}
      <TabsContent value="log" className="min-h-0 min-w-0 flex-1 overflow-hidden">
        <ScrollArea className="h-full w-full min-w-0 [&_[data-slot=scroll-area-viewport]>div]:!block">
          <div className="space-y-2 p-3.5">
            {!runOutput || runOutput.steps.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                <ListOrdered className="mb-2 size-7 opacity-40" />
                <p>{t.playback.noStepsYet}</p>
              </div>
            ) : (
              runOutput.steps.map((step, idx) => {
                const isActive = idx === currentStepIndex
                return (
                  <button
                    key={`${step.step}-${idx}`}
                    type="button"
                    onClick={() => jumpToStep(idx)}
                    className={cn(
                      "w-full rounded-lg border p-2.5 text-left transition-colors",
                      isActive
                        ? "border-primary bg-primary/10 ring-1 ring-primary/40"
                        : "bg-card hover:bg-muted/50"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">
                        {language === "vi" ? step.titleVi : step.titleEn}
                      </span>
                      <Badge
                        variant={isActive ? "default" : "outline"}
                        className="font-mono text-[10px]"
                      >
                        #{idx + 1}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {language === "vi"
                        ? step.explanationVi
                        : step.explanationEn}
                    </p>
                  </button>
                )
              })
            )}
          </div>
        </ScrollArea>
      </TabsContent>

      {/* Tab 3: What-If Analysis & Telemetry */}
      <TabsContent value="what-if" className="min-h-0 min-w-0 flex-1 overflow-hidden">
        <ScrollArea className="h-full w-full min-w-0 [&_[data-slot=scroll-area-viewport]>div]:!block">
          <div className="space-y-3.5 p-3.5">
            {/* Baseline vs Current Cost/Flow Comparison */}
            <Card className="gap-2.5 py-3">
              <CardHeader className="px-3.5 pb-0">
                <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Activity className="size-3.5 text-primary" />
                    {t.whatIf.title}
                  </span>
                  {renderDeltaBadge()}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 px-3.5 text-xs">
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {t.whatIf.description}
                </p>

                {runOutput ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-md border bg-muted/30 p-2">
                      <div className="text-[10px] text-muted-foreground">
                        {baselineMetric.kind === "flow"
                          ? t.whatIf.baselineFlow
                          : t.whatIf.baselineCost}
                      </div>
                      <div className="mt-0.5 font-mono text-base font-bold">
                        {baselineMetric.label}
                      </div>
                    </div>
                    <div className="rounded-md border bg-primary/5 p-2">
                      <div className="text-[10px] text-muted-foreground">
                        {currentMetric.kind === "flow"
                          ? t.whatIf.currentFlow
                          : t.whatIf.currentCost}
                      </div>
                      <div className="mt-0.5 font-mono text-base font-bold text-primary">
                        {currentMetric.label}
                      </div>
                    </div>
                  </div>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() => runAlgorithm()}
                    disabled={nodes.length === 0}
                  >
                    {t.playback.run}
                  </Button>
                )}

                {hasAnyWhatIf && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleRestoreAllWhatIf}
                    className="w-full gap-1.5"
                  >
                    <RotateCcw className="size-3.5" />
                    <span>{t.whatIf.restoreAll}</span>
                  </Button>
                )}
              </CardContent>
            </Card>

            {/* Interactive Edge What-If Controls */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {language === "vi"
                    ? "Khóa cạnh & Điều chỉnh trọng số"
                    : "Lock Edges & Adjust Weights"}
                </Label>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {edges.filter((e) => e.disabled).length}/{edges.length}{" "}
                  {t.whatIf.disabledLabel.toLowerCase()}
                </Badge>
              </div>

              {sortedEdgesForWhatIf.length === 0 ? (
                <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  {t.warnings.emptyGraph}
                </div>
              ) : (
                <div className="space-y-2">
                  {sortedEdgesForWhatIf.map((edge) => {
                    const isOptimal = optimalEdgeIds.has(edge.id)
                    const isDisabled = Boolean(edge.disabled)
                    const origWeight =
                      modifiedEdgeOriginals[edge.id]?.weight ?? edge.weight
                    const minSlider =
                      origWeight < 0 ? Math.min(-15, origWeight - 5) : 1
                    const maxSlider = Math.max(30, origWeight + 20)
                    const weightModified =
                      modifiedEdgeOriginals[edge.id] !== undefined &&
                      modifiedEdgeOriginals[edge.id].weight !== edge.weight

                    return (
                      <div
                        key={edge.id}
                        className={cn(
                          "space-y-2 rounded-lg border p-2.5 transition-colors",
                          isDisabled
                            ? "border-destructive/40 bg-destructive/5"
                            : isOptimal
                              ? "border-primary/40 bg-primary/5"
                              : "bg-card"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={cn(
                                "font-mono text-xs font-semibold",
                                isDisabled && "line-through opacity-60"
                              )}
                            >
                              {labelMap.get(edge.source) ?? edge.source}
                              <ArrowRight className="mx-0.5 inline size-3" />
                              {labelMap.get(edge.target) ?? edge.target}
                            </span>
                            {isOptimal && (
                              <Badge
                                variant="secondary"
                                className="px-1.5 text-[10px]"
                              >
                                {language === "vi" ? "Tối ưu" : "Optimal"}
                              </Badge>
                            )}
                            {weightModified && (
                              <Badge
                                variant="outline"
                                className="font-mono text-[10px]"
                              >
                                {formatWeight(origWeight)}→
                                {formatWeight(edge.weight)}
                              </Badge>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <Label
                              htmlFor={`lock-edge-${edge.id}`}
                              className="flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground"
                            >
                              <Lock className="size-3" />
                              <span>
                                {language === "vi" ? "Khóa cạnh" : "Lock"}
                              </span>
                            </Label>
                            <Switch
                              id={`lock-edge-${edge.id}`}
                              size="sm"
                              checked={isDisabled}
                              onCheckedChange={() =>
                                handleWhatIfToggleEdge(edge.id)
                              }
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <Slider
                            min={minSlider}
                            max={maxSlider}
                            step={1}
                            disabled={isDisabled}
                            value={[
                              Math.max(
                                minSlider,
                                Math.min(maxSlider, edge.weight)
                              ),
                            ]}
                            onValueChange={([val]) => {
                              if (typeof val === "number") {
                                handleWhatIfWeightChange(edge, val)
                              }
                            }}
                            aria-label={`${edge.source}-${edge.target} weight`}
                          />
                          <Badge
                            variant="outline"
                            className="w-11 shrink-0 justify-center font-mono text-xs tabular-nums"
                          >
                            {formatWeight(edge.weight)}
                          </Badge>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Disabled Nodes quick restore if any */}
            {nodes.some((n) => n.disabled) && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-destructive">
                  {t.whatIf.disabledNodes}
                </Label>
                <div className="flex flex-wrap gap-1.5">
                  {nodes
                    .filter((n) => n.disabled)
                    .map((n) => (
                      <Button
                        key={n.id}
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => toggleNodeDisabled(n.id)}
                      >
                        {n.label} ✕
                      </Button>
                    ))}
                </div>
              </div>
            )}

            <Separator />

            {/* Graph Telemetry / Stats */}
            <Card className="gap-2 py-3">
              <CardHeader className="px-3.5 pb-0">
                <CardTitle className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <BarChart3 className="size-3.5 text-primary" />
                  {language === "vi" ? "Thống kê đồ thị" : "Graph Telemetry"}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2 px-3.5 text-xs">
                <div className="rounded border bg-muted/20 px-2.5 py-1.5">
                  <span className="text-[10px] text-muted-foreground">
                    {t.canvas.nodes}
                  </span>
                  <div className="font-mono font-semibold">
                    {stats.activeNodeCount} / {stats.nodeCount}
                  </div>
                </div>
                <div className="rounded border bg-muted/20 px-2.5 py-1.5">
                  <span className="text-[10px] text-muted-foreground">
                    {t.canvas.edges}
                  </span>
                  <div className="font-mono font-semibold">
                    {stats.activeEdgeCount} / {stats.edgeCount}
                  </div>
                </div>
                <div className="rounded border bg-muted/20 px-2.5 py-1.5">
                  <span className="text-[10px] text-muted-foreground">
                    {t.canvas.density}
                  </span>
                  <div className="font-mono font-semibold">
                    {(stats.density * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="rounded border bg-muted/20 px-2.5 py-1.5">
                  <span className="text-[10px] text-muted-foreground">
                    {language === "vi" ? "Bậc TB" : "Avg Degree"}
                  </span>
                  <div className="font-mono font-semibold">
                    {stats.averageDegree}
                  </div>
                </div>
                <div className="rounded border bg-muted/20 px-2.5 py-1.5">
                  <span className="text-[10px] text-muted-foreground">
                    {language === "vi" ? "Liên thông" : "Connected"}
                  </span>
                  <div className="font-semibold">
                    {stats.isConnected ? t.canvas.yes : t.canvas.no}
                  </div>
                </div>
                <div className="rounded border bg-muted/20 px-2.5 py-1.5">
                  <span className="text-[10px] text-muted-foreground">
                    {language === "vi" ? "Trọng số" : "Weights"}
                  </span>
                  <div className="flex items-center gap-1 font-mono font-semibold">
                    {stats.minWeight !== null && stats.maxWeight !== null
                      ? `${formatWeight(stats.minWeight)}..${formatWeight(stats.maxWeight)}`
                      : "-"}
                    {stats.hasNegativeWeights && (
                      <AlertTriangle className="size-3 text-amber-500" />
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </ScrollArea>
      </TabsContent>
    </Tabs>
  )
}
