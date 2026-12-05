import { useEffect, useMemo, useRef, useState } from "react"
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ListOrdered,
  Lock,
  Maximize2,
  RotateCcw,
  Route,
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
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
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

export type InspectorTab = "routing" | "table" | "log" | "what-if"

export interface InspectorPanelProps {
  isCollapsed: boolean
  onToggleCollapse: () => void
}

interface RoutingTableRow {
  node: GraphNode
  cost: number
  predecessorId: string | null
  nextHopId: string | null
  routeNodeIds: string[]
  status: "source" | "sink" | "reachable" | "unreachable"
}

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

function buildRoutingRows(
  nodes: GraphNode[],
  sourceId: string,
  sinkId: string,
  distances: Record<string, number>,
  predecessors: Record<string, string | null>
): RoutingTableRow[] {
  return nodes.map((node) => {
    const cost = distances[node.id] ?? Infinity
    if (node.id === sourceId) {
      return {
        node,
        cost: Number.isFinite(cost) ? cost : 0,
        predecessorId: null,
        nextHopId: null,
        routeNodeIds: [sourceId],
        status: "source",
      }
    }

    if (!Number.isFinite(cost)) {
      return {
        node,
        cost: Infinity,
        predecessorId: null,
        nextHopId: null,
        routeNodeIds: [],
        status: "unreachable",
      }
    }

    const path: string[] = []
    const visited = new Set<string>()
    let curr: string | null = node.id
    while (curr !== null && !visited.has(curr)) {
      visited.add(curr)
      path.push(curr)
      if (curr === sourceId) break
      curr = predecessors[curr] ?? null
    }
    path.reverse()

    const valid = path[0] === sourceId
    if (!valid) {
      return {
        node,
        cost: Infinity,
        predecessorId: null,
        nextHopId: null,
        routeNodeIds: [],
        status: "unreachable",
      }
    }

    return {
      node,
      cost,
      predecessorId: predecessors[node.id] ?? null,
      nextHopId: path.length >= 2 ? path[1] : null,
      routeNodeIds: path,
      status: node.id === sinkId ? "sink" : "reachable",
    }
  })
}

export function InspectorPanel({
  isCollapsed,
  onToggleCollapse,
}: InspectorPanelProps) {
  const { t, language } = useI18n()
  const isVi = language === "vi"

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
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId)
  const selectedFloydPair = useGraphStore((s) => s.selectedFloydPair)
  const selectedKRank = useGraphStore((s) => s.selectedKRank)

  const setStepIndex = useGraphStore((s) => s.setStepIndex)
  const setPlaying = useGraphStore((s) => s.setPlaying)
  const setSelectedNodeId = useGraphStore((s) => s.setSelectedNodeId)
  const setSelectedFloydPair = useGraphStore((s) => s.setSelectedFloydPair)
  const setSelectedKRank = useGraphStore((s) => s.setSelectedKRank)
  const toggleEdgeDisabled = useGraphStore((s) => s.toggleEdgeDisabled)
  const toggleNodeDisabled = useGraphStore((s) => s.toggleNodeDisabled)
  const updateEdgeWeight = useGraphStore((s) => s.updateEdgeWeight)
  const resetWhatIf = useGraphStore((s) => s.resetWhatIf)
  const runAlgorithm = useGraphStore((s) => s.runAlgorithm)

  const [activeTab, setActiveTab] = useState<InspectorTab>("routing")
  const [fullscreenOpen, setFullscreenOpen] = useState(false)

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

  const routingRows = useMemo(() => {
    if (
      !runOutput ||
      (runOutput.algorithm !== "dijkstra" &&
        runOutput.algorithm !== "bellman-ford")
    ) {
      return []
    }
    return buildRoutingRows(
      activeNodes,
      runOutput.sourceId,
      runOutput.sinkId,
      runOutput.distances,
      runOutput.predecessors
    )
  }, [activeNodes, runOutput])

  const mstAcceptedRows = useMemo(() => {
    if (
      !runOutput ||
      (runOutput.algorithm !== "kruskal" && runOutput.algorithm !== "prim")
    ) {
      return []
    }
    const rows: Array<{
      stepNumber: number
      stepIdx: number
      edge: GraphEdge
      cumulative: number
    }> = []
    let cumulative = 0
    runOutput.steps.forEach((step, idx) => {
      const activeEdgeId = step.activeEdgeIds[0]
      if (!activeEdgeId) return
      if (!step.highlightEdgeIds.includes(activeEdgeId)) return
      const edge = edgeMap.get(activeEdgeId)
      if (!edge) return
      cumulative += edge.weight
      rows.push({
        stepNumber: step.step,
        stepIdx: idx,
        edge,
        cumulative,
      })
    })
    return rows
  }, [edgeMap, runOutput])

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
          {isVi ? "Mất kết nối" : "Unreachable"}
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
    const isWorse = currentMetric.kind === "flow" ? diff < 0 : diff > 0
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

  function renderQuickResultBadge() {
    if (!runOutput) return null
    switch (runOutput.algorithm) {
      case "dijkstra":
      case "bellman-ford": {
        if (
          (runOutput.algorithm === "dijkstra" && runOutput.hasNegativeWeight) ||
          (runOutput.algorithm === "bellman-ford" && runOutput.hasNegativeCycle)
        ) {
          return (
            <Badge variant="destructive" className="hidden font-mono text-[11px] sm:inline-flex">
              {runOutput.algorithm === "dijkstra"
                ? isVi
                  ? "Trọng số âm"
                  : "Negative Weight"
                : isVi
                  ? "Chu trình âm"
                  : "Negative Cycle"}
            </Badge>
          )
        }
        if (!runOutput.reachable) {
          return (
            <Badge variant="destructive" className="hidden font-mono text-[11px] sm:inline-flex">
              {isVi ? "Không có đường đi" : "Unreachable"}
            </Badge>
          )
        }
        const pathLabel = runOutput.pathNodeIds
          .map((id) => labelMap.get(id) ?? id)
          .join(" → ")
        return (
          <Badge
            variant="secondary"
            className="hidden max-w-xs truncate border border-emerald-500/30 bg-emerald-500/10 font-mono text-[11px] text-emerald-700 md:inline-flex dark:text-emerald-300"
            title={`${pathLabel} · ${isVi ? "Chi phí" : "Cost"}: ${formatWeight(runOutput.totalCost)}`}
          >
            {pathLabel} · {isVi ? "Chi phí" : "Cost"}: {formatWeight(runOutput.totalCost)}
          </Badge>
        )
      }
      case "max-flow":
        return (
          <Badge
            variant="secondary"
            className="hidden border border-primary/30 bg-primary/10 font-mono text-[11px] text-primary sm:inline-flex"
          >
            Max Flow: {formatWeight(runOutput.maxFlow)}
          </Badge>
        )
      case "floyd-warshall":
        return (
          <Badge variant="secondary" className="hidden font-mono text-[11px] sm:inline-flex">
            {runOutput.nodeIds.length}×{runOutput.nodeIds.length} {isVi ? "cặp đỉnh" : "pairs"}
          </Badge>
        )
      case "k-shortest-paths": {
        const best = runOutput.paths[0]
        return (
          <Badge variant="secondary" className="hidden font-mono text-[11px] sm:inline-flex">
            {runOutput.paths.length} {isVi ? "tuyến" : "paths"}
            {best ? ` · #1: ${formatWeight(best.totalCost)}` : ""}
          </Badge>
        )
      }
      case "kruskal":
      case "prim":
        return (
          <Badge
            variant="secondary"
            className="hidden border border-emerald-500/30 bg-emerald-500/10 font-mono text-[11px] text-emerald-700 sm:inline-flex dark:text-emerald-300"
          >
            MST: {formatWeight(runOutput.totalWeight)}
          </Badge>
        )
    }
  }

  function renderMaxFlowPanels() {
    if (!runOutput || runOutput.algorithm !== "max-flow") return null
    return (
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* Left: Augmenting Paths + Compact Min-Cut Card */}
        <div className="space-y-3">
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
                      {t.ktrqd.step}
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
                              .join(" → ")}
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

          <Card className="gap-2 py-2.5">
            <CardHeader className="px-3 pb-0">
              <CardTitle className="flex items-center justify-between text-xs">
                <span>{t.ktrqd.minCutTitle}</span>
                <Badge
                  variant="secondary"
                  className="gap-1 bg-emerald-500/15 font-mono text-emerald-700 dark:text-emerald-300"
                >
                  <CheckCircle2 className="size-3" />
                  Min-Cut = {formatWeight(runOutput.minCut.cutCapacity)}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 px-3 text-xs">
              <div className="flex flex-wrap gap-x-4 gap-y-1">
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
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[11px] font-medium text-muted-foreground">
                  {t.ktrqd.cutEdges}:
                </span>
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
            </CardContent>
          </Card>
        </div>

        {/* Right: Edge Flows Table */}
        <div className="space-y-1.5">
          <span className="text-xs font-semibold">
            {t.ktrqd.edgeFlowTable}
          </span>
          <div className="overflow-x-auto rounded-lg border">
            <Table className="text-xs">
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="h-8 px-2.5 text-[11px]">
                    {t.ktrqd.edge}
                  </TableHead>
                  <TableHead className="h-8 px-2.5 text-right font-mono text-[11px]">
                    f / c
                  </TableHead>
                  <TableHead className="h-8 px-2.5 text-right text-[11px]">
                    %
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
                    const pct = cap > 0 ? Math.round((flow / cap) * 100) : 0
                    return (
                      <TableRow key={edge.id}>
                        <TableCell className="px-2.5 py-1.5 font-mono">
                          {labelMap.get(edge.source) ?? edge.source} →{" "}
                          {labelMap.get(edge.target) ?? edge.target}
                        </TableCell>
                        <TableCell className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                          {formatWeight(flow)} / {formatWeight(cap)}
                        </TableCell>
                        <TableCell className="px-2.5 py-1.5 text-right">
                          <Badge
                            variant={pct >= 100 ? "default" : "secondary"}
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
      </div>
    )
  }

  function renderFloydMatrix() {
    if (!runOutput || runOutput.algorithm !== "floyd-warshall") return null
    const activeMatrix =
      runOutput.steps[currentStepIndex]?.matrix ?? runOutput.distMatrix
    const pairResult = selectedFloydPair
      ? reconstructFloydPath(
          runOutput,
          selectedFloydPair.from,
          selectedFloydPair.to
        )
      : null

    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold">
              {t.ktrqd.distanceMatrix}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {isVi
                ? "Nhấp ô (i, j) để xem đường đi ngắn nhất"
                : "Click cell (i, j) to inspect shortest path"}
            </span>
          </div>

          {selectedFloydPair && pairResult && (
            <div className="flex items-center gap-2 rounded-md border bg-primary/5 px-2.5 py-1 text-xs">
              <Route className="size-3.5 shrink-0 text-primary" />
              <span className="font-semibold">
                {labelMap.get(selectedFloydPair.from) ?? selectedFloydPair.from} →{" "}
                {labelMap.get(selectedFloydPair.to) ?? selectedFloydPair.to}:
              </span>
              <span className="font-mono">
                {pairResult.reachable
                  ? `${pairResult.nodeIds.map((id) => labelMap.get(id) ?? id).join(" → ")} (${formatWeight(pairResult.totalCost)})`
                  : pairResult.summary}
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto rounded-lg border">
          <Table className="text-xs">
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="sticky left-0 z-10 h-8 bg-muted px-2.5 font-mono text-[11px]">
                  i \ j
                </TableHead>
                {runOutput.nodeIds.map((id) => (
                  <TableHead
                    key={id}
                    className="h-8 px-2.5 text-center font-mono text-[11px]"
                  >
                    {runOutput.nodeLabels[id] ?? id}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {runOutput.nodeIds.map((fromId, i) => (
                <TableRow key={fromId}>
                  <TableCell className="sticky left-0 z-10 bg-muted/80 px-2.5 py-1.5 font-mono font-semibold backdrop-blur-xs">
                    {runOutput.nodeLabels[fromId] ?? fromId}
                  </TableCell>
                  {runOutput.nodeIds.map((toId, j) => {
                    const val = activeMatrix[i]?.[j] ?? Infinity
                    const isSelected =
                      selectedFloydPair?.from === fromId &&
                      selectedFloydPair?.to === toId
                    const isNegDiag = i === j && val < 0
                    return (
                      <TableCell key={toId} className="p-0.5 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedFloydPair({
                              from: fromId,
                              to: toId,
                            })
                          }
                          className={cn(
                            "w-full rounded px-2 py-1 font-mono text-[11px] tabular-nums transition-colors hover:bg-primary/15",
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
      </div>
    )
  }

  function renderKShortestTable() {
    if (!runOutput || runOutput.algorithm !== "k-shortest-paths") return null
    return (
      <div className="overflow-x-auto rounded-lg border">
        <Table className="text-xs">
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="h-8 w-16 px-3 font-mono text-[11px]">
                #
              </TableHead>
              <TableHead className="h-8 w-28 px-3 font-mono text-[11px]">
                {t.ktrqd.totalCost}
              </TableHead>
              <TableHead className="h-8 w-24 px-3 font-mono text-[11px]">
                {isVi ? "Số cạnh" : "Edges"}
              </TableHead>
              <TableHead className="h-8 px-3 text-[11px]">
                {t.ktrqd.path}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runOutput.paths.map((p, idx) => {
              const isSelected =
                selectedKRank === p.rank || idx === currentStepIndex
              return (
                <TableRow
                  key={p.rank}
                  onClick={() => {
                    setSelectedKRank(p.rank)
                    jumpToStep(idx)
                  }}
                  className={cn(
                    "cursor-pointer",
                    isSelected && "bg-primary/10 hover:bg-primary/15"
                  )}
                >
                  <TableCell className="px-3 py-1.5 font-mono font-semibold">
                    #{p.rank}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 font-mono font-bold text-primary">
                    {formatWeight(p.totalCost)}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 font-mono text-muted-foreground">
                    {p.edgeIds.length}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 font-mono">
                    {p.nodeIds.map((id) => labelMap.get(id) ?? id).join(" → ")}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    )
  }

  function renderRoutingTab() {
    if (!runOutput) {
      return (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
          <Route className="mb-2 size-6 opacity-40" />
          <p>{t.playback.noStepsYet}</p>
        </div>
      )
    }

    if (
      runOutput.algorithm === "dijkstra" ||
      runOutput.algorithm === "bellman-ford"
    ) {
      if (runOutput.algorithm === "dijkstra" && runOutput.hasNegativeWeight) {
        return (
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertDescription className="text-xs">
              {isVi
                ? runOutput.warningVi ?? t.warnings.negativeWeightsDijkstra
                : runOutput.warningEn ?? t.warnings.negativeWeightsDijkstra}
            </AlertDescription>
          </Alert>
        )
      }
      if (
        runOutput.algorithm === "bellman-ford" &&
        runOutput.hasNegativeCycle
      ) {
        return (
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertDescription className="text-xs">
              {isVi
                ? runOutput.warningVi ?? t.warnings.negativeCycleDetected
                : runOutput.warningEn ?? t.warnings.negativeCycleDetected}
            </AlertDescription>
          </Alert>
        )
      }

      const srcLabel = labelMap.get(runOutput.sourceId) ?? runOutput.sourceId
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold">
              {isVi
                ? `Bảng định tuyến từ đỉnh nguồn ${srcLabel}`
                : `Routing Table from Source ${srcLabel}`}
            </span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {routingRows.length} {t.canvas.nodes.toLowerCase()}
            </Badge>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <Table className="text-xs">
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="h-8 px-2.5 text-[11px]">
                    {isVi ? "Đích (v)" : "Target (v)"}
                  </TableHead>
                  <TableHead className="h-8 px-2.5 text-right font-mono text-[11px]">
                    {isVi ? "Chi phí d(v)" : "Cost d(v)"}
                  </TableHead>
                  <TableHead className="h-8 px-2.5 text-[11px]">
                    {isVi ? "Đỉnh trước" : "Predecessor"}
                  </TableHead>
                  <TableHead className="h-8 px-2.5 text-[11px]">
                    {isVi ? "Bước kế tiếp (Next Hop)" : "Next Hop"}
                  </TableHead>
                  <TableHead className="h-8 px-2.5 text-[11px]">
                    {isVi ? "Tuyến đường (S → v)" : "Route (S → v)"}
                  </TableHead>
                  <TableHead className="h-8 px-2.5 text-right text-[11px]">
                    {isVi ? "Trạng thái" : "Status"}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {routingRows.map((row) => {
                  const isSink = row.status === "sink"
                  const isSelected = selectedNodeId === row.node.id
                  const predLabel = row.predecessorId
                    ? labelMap.get(row.predecessorId) ?? row.predecessorId
                    : "-"
                  const nextHopLabel = row.nextHopId
                    ? labelMap.get(row.nextHopId) ?? row.nextHopId
                    : "-"
                  const routeText =
                    row.routeNodeIds.length > 0
                      ? row.routeNodeIds
                          .map((id) => labelMap.get(id) ?? id)
                          .join(" → ")
                      : "-"

                  return (
                    <TableRow
                      key={row.node.id}
                      onClick={() => setSelectedNodeId(row.node.id)}
                      className={cn(
                        "cursor-pointer",
                        isSink && "bg-emerald-500/10 hover:bg-emerald-500/15",
                        !isSink && isSelected && "bg-primary/10 hover:bg-primary/15"
                      )}
                    >
                      <TableCell className="px-2.5 py-1.5 font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row.node.label}</span>
                          {row.node.label !== row.node.id && (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              ({row.node.id})
                            </span>
                          )}
                        </span>
                      </TableCell>
                      <TableCell className="px-2.5 py-1.5 text-right font-mono font-bold tabular-nums">
                        {formatWeight(row.cost)}
                      </TableCell>
                      <TableCell className="px-2.5 py-1.5 font-mono">
                        {predLabel}
                      </TableCell>
                      <TableCell className="px-2.5 py-1.5 font-mono font-medium text-primary">
                        {nextHopLabel}
                      </TableCell>
                      <TableCell className="px-2.5 py-1.5 font-mono text-[11px]">
                        {routeText}
                      </TableCell>
                      <TableCell className="px-2.5 py-1.5 text-right">
                        {row.status === "source" ? (
                          <Badge
                            variant="secondary"
                            className="bg-cyan-500/15 text-[10px] text-cyan-700 dark:text-cyan-300"
                          >
                            {isVi ? "Nguồn (S)" : "Source (S)"}
                          </Badge>
                        ) : row.status === "sink" ? (
                          <Badge className="bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">
                            {isVi ? "Đích tối ưu (Z)" : "Optimal Sink (Z)"}
                          </Badge>
                        ) : row.status === "reachable" ? (
                          <Badge variant="outline" className="text-[10px]">
                            {isVi ? "Đạt được" : "Reachable"}
                          </Badge>
                        ) : (
                          <Badge variant="destructive" className="text-[10px]">
                            {isVi ? "Không tới được" : "Unreachable"}
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )
    }

    if (runOutput.algorithm === "max-flow") {
      return renderMaxFlowPanels()
    }

    if (runOutput.algorithm === "floyd-warshall") {
      return renderFloydMatrix()
    }

    if (runOutput.algorithm === "k-shortest-paths") {
      return renderKShortestTable()
    }

    // Kruskal / Prim MST accepted edges table
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold">
            {runOutput.algorithm === "kruskal" ? "Kruskal MST" : "Prim MST"}
          </span>
          <Badge variant="secondary" className="font-mono text-[11px]">
            {t.ktrqd.mstTotalWeight}: {formatWeight(runOutput.totalWeight)}
          </Badge>
        </div>
        <div className="overflow-x-auto rounded-lg border">
          <Table className="text-xs">
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="h-8 w-20 px-3 font-mono text-[11px]">
                  {t.ktrqd.step}
                </TableHead>
                <TableHead className="h-8 px-3 text-[11px]">
                  {t.ktrqd.edge}
                </TableHead>
                <TableHead className="h-8 px-3 text-right font-mono text-[11px]">
                  {t.canvas.edgeWeight}
                </TableHead>
                <TableHead className="h-8 px-3 text-right font-mono text-[11px]">
                  {isVi ? "Tích lũy" : "Cumulative"}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {mstAcceptedRows.map((item) => (
                <TableRow
                  key={item.edge.id}
                  onClick={() => jumpToStep(item.stepIdx)}
                  className={cn(
                    "cursor-pointer",
                    item.stepIdx === currentStepIndex &&
                      "bg-primary/10 hover:bg-primary/15"
                  )}
                >
                  <TableCell className="px-3 py-1.5 font-mono">
                    {item.stepNumber}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 font-mono font-medium">
                    {labelMap.get(item.edge.source) ?? item.edge.source} —{" "}
                    {labelMap.get(item.edge.target) ?? item.edge.target}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 text-right font-mono">
                    {formatWeight(item.edge.weight)}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {formatWeight(item.cumulative)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    )
  }

  function renderIterationTab() {
    if (!runOutput) {
      return (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
          <Table2 className="mb-2 size-6 opacity-40" />
          <p>{t.playback.noStepsYet}</p>
        </div>
      )
    }

    if (runOutput.algorithm === "dijkstra") {
      return (
        <div className="overflow-x-auto rounded-lg border">
          <Table className="text-xs">
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="sticky left-0 z-20 h-8 w-14 min-w-14 bg-muted px-2 font-mono text-[11px]">
                  {t.ktrqd.step}
                </TableHead>
                <TableHead className="sticky left-14 z-20 h-8 w-20 min-w-20 border-r bg-muted px-2 font-mono text-[11px]">
                  u*
                </TableHead>
                {activeNodes.map((node: GraphNode) => (
                  <TableHead
                    key={node.id}
                    className="h-8 min-w-20 px-2.5 text-center font-mono text-[11px]"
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
                const stickyBg = isActiveRow
                  ? "bg-accent"
                  : "bg-background"

                return (
                  <TableRow
                    key={row.step}
                    onClick={() => jumpToStep(rowIdx)}
                    className={cn(
                      "cursor-pointer",
                      isActiveRow && "bg-primary/10 hover:bg-primary/15"
                    )}
                  >
                    <TableCell
                      className={cn(
                        "sticky left-0 z-10 w-14 min-w-14 px-2 py-1.5 font-mono font-medium",
                        stickyBg
                      )}
                    >
                      {row.step}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "sticky left-14 z-10 w-20 min-w-20 border-r px-2 py-1.5 font-mono font-semibold text-primary",
                        stickyBg
                      )}
                    >
                      {uLabel}
                    </TableCell>
                    {activeNodes.map((node) => {
                      const isSelectedCell = row.selectedNodeId === node.id
                      const isRelaxed = row.relaxedNodeIds.includes(node.id)
                      const isSettled = row.settledIds.includes(node.id)
                      return (
                        <TableCell
                          key={node.id}
                          className={cn(
                            "px-2.5 py-1.5 text-center font-mono text-[11px] tabular-nums",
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
      )
    }

    if (runOutput.algorithm === "bellman-ford") {
      return (
        <div className="overflow-x-auto rounded-lg border">
          <Table className="text-xs">
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="sticky left-0 z-20 h-8 w-16 min-w-16 border-r bg-muted px-2 font-mono text-[11px]">
                  {t.ktrqd.passNumber}
                </TableHead>
                {activeNodes.map((node) => (
                  <TableHead
                    key={node.id}
                    className="h-8 min-w-20 px-2.5 text-center font-mono text-[11px]"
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
                    <TableCell
                      className={cn(
                        "sticky left-0 z-10 w-16 min-w-16 border-r px-2 py-1.5 font-mono font-medium",
                        isActive ? "bg-accent" : "bg-background"
                      )}
                    >
                      {row.step}
                    </TableCell>
                    {activeNodes.map((node) => {
                      const isRelaxed = row.relaxedNodeIds.includes(node.id)
                      return (
                        <TableCell
                          key={node.id}
                          className={cn(
                            "px-2.5 py-1.5 text-center font-mono text-[11px] tabular-nums",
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
      )
    }

    if (runOutput.algorithm === "max-flow") {
      return renderMaxFlowPanels()
    }

    if (runOutput.algorithm === "floyd-warshall") {
      return renderFloydMatrix()
    }

    if (runOutput.algorithm === "k-shortest-paths") {
      return renderKShortestTable()
    }

    // Kruskal / Prim all-steps table (accept + skip)
    return (
      <div className="overflow-x-auto rounded-lg border">
        <Table className="text-xs">
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="h-8 px-3 font-mono text-[11px]">
                {t.ktrqd.step}
              </TableHead>
              <TableHead className="h-8 px-3 text-[11px]">
                {t.ktrqd.edge}
              </TableHead>
              <TableHead className="h-8 px-3 text-right font-mono text-[11px]">
                w
              </TableHead>
              <TableHead className="h-8 px-3 text-right text-[11px]">
                {isVi ? "Kết quả" : "Status"}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runOutput.steps.map((step, idx) => {
              const activeEdgeId = step.activeEdgeIds[0]
              const edge = activeEdgeId ? edgeMap.get(activeEdgeId) : undefined
              const accepted =
                activeEdgeId !== undefined &&
                step.highlightEdgeIds.includes(activeEdgeId)
              return (
                <TableRow
                  key={step.step}
                  onClick={() => jumpToStep(idx)}
                  className={cn(
                    "cursor-pointer",
                    idx === currentStepIndex && "bg-primary/10 hover:bg-primary/15"
                  )}
                >
                  <TableCell className="px-3 py-1.5 font-mono">
                    {step.step}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 font-mono">
                    {edge
                      ? `${labelMap.get(edge.source) ?? edge.source} — ${labelMap.get(edge.target) ?? edge.target}`
                      : isVi
                        ? "Khởi tạo"
                        : "Init"}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 text-right font-mono">
                    {edge ? formatWeight(edge.weight) : "-"}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 text-right">
                    {edge ? (
                      <Badge
                        variant={accepted ? "default" : "outline"}
                        className="text-[10px]"
                      >
                        {accepted
                          ? isVi
                            ? "Chọn"
                            : "Accept"
                          : isVi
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
    )
  }

  function renderLogTab() {
    if (!runOutput || runOutput.steps.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
          <ListOrdered className="mb-2 size-6 opacity-40" />
          <p>{t.playback.noStepsYet}</p>
        </div>
      )
    }

    return (
      <div className="space-y-1.5">
        {runOutput.steps.map((step, idx) => {
          const isActive = idx === currentStepIndex
          return (
            <button
              key={`${step.step}-${idx}`}
              type="button"
              onClick={() => jumpToStep(idx)}
              className={cn(
                "w-full rounded-lg border px-3 py-2 text-left transition-colors",
                isActive
                  ? "border-primary bg-primary/10 ring-1 ring-primary/40"
                  : "bg-card hover:bg-muted/50"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  {isVi ? step.titleVi : step.titleEn}
                </span>
                <Badge
                  variant={isActive ? "default" : "outline"}
                  className="font-mono text-[10px]"
                >
                  #{idx + 1}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {isVi ? step.explanationVi : step.explanationEn}
              </p>
            </button>
          )
        })}
      </div>
    )
  }

  function renderWhatIfTab() {
    return (
      <div className="space-y-3">
        {/* Top Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-muted-foreground">
              <Activity className="size-3.5 text-primary" />
              <span>{t.whatIf.title}</span>
            </div>

            {runOutput ? (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">
                    {baselineMetric.kind === "flow"
                      ? t.whatIf.baselineFlow
                      : t.whatIf.baselineCost}
                    :
                  </span>
                  <span className="font-mono font-bold">
                    {baselineMetric.label}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">
                    {currentMetric.kind === "flow"
                      ? t.whatIf.currentFlow
                      : t.whatIf.currentCost}
                    :
                  </span>
                  <span className="font-mono font-bold text-primary">
                    {currentMetric.label}
                  </span>
                </div>
                {renderDeltaBadge()}
              </>
            ) : (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => runAlgorithm()}
                disabled={nodes.length === 0}
              >
                {t.playback.run}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-[10px]">
              {edges.filter((e) => e.disabled).length}/{edges.length}{" "}
              {t.whatIf.disabledLabel.toLowerCase()}
            </Badge>
            {hasAnyWhatIf && (
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={handleRestoreAllWhatIf}
                className="gap-1"
              >
                <RotateCcw className="size-3" />
                <span>{t.whatIf.restoreAll}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Multi-column Responsive Grid of Edge Lock/Slider Cards */}
        {sortedEdgesForWhatIf.length === 0 ? (
          <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
            {t.warnings.emptyGraph}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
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
                          "truncate font-mono text-xs font-semibold",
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
                          {isVi ? "Tối ưu" : "Optimal"}
                        </Badge>
                      )}
                      {weightModified && (
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px]"
                        >
                          {formatWeight(origWeight)}→{formatWeight(edge.weight)}
                        </Badge>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Label
                        htmlFor={`lock-edge-${edge.id}`}
                        className="flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground"
                      >
                        <Lock className="size-3" />
                        <span>{isVi ? "Khóa" : "Lock"}</span>
                      </Label>
                      <Switch
                        id={`lock-edge-${edge.id}`}
                        size="sm"
                        checked={isDisabled}
                        onCheckedChange={() => handleWhatIfToggleEdge(edge.id)}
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
                        Math.max(minSlider, Math.min(maxSlider, edge.weight)),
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

        {/* Disabled Nodes Quick Restore + Compact Graph Stats */}
        {nodes.some((n) => n.disabled) && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
            <span className="text-xs font-semibold text-destructive">
              {t.whatIf.disabledNodes}:
            </span>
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
        )}

        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/20 px-3 py-1.5 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1 font-medium text-foreground">
            <BarChart3 className="size-3.5 text-primary" />
            {isVi ? "Thống kê:" : "Stats:"}
          </span>
          <span className="font-mono">
            {t.canvas.nodes}: {stats.activeNodeCount}/{stats.nodeCount}
          </span>
          <span className="font-mono">
            {t.canvas.edges}: {stats.activeEdgeCount}/{stats.edgeCount}
          </span>
          <span className="font-mono">
            {t.canvas.density}: {(stats.density * 100).toFixed(1)}%
          </span>
          <span>
            {isVi ? "Liên thông:" : "Connected:"}{" "}
            <strong>{stats.isConnected ? t.canvas.yes : t.canvas.no}</strong>
          </span>
        </div>
      </div>
    )
  }

  function renderTabContent(tab: InspectorTab) {
    switch (tab) {
      case "routing":
        return renderRoutingTab()
      case "table":
        return renderIterationTab()
      case "log":
        return renderLogTab()
      case "what-if":
        return renderWhatIfTab()
    }
  }

  const tabTitles: Record<InspectorTab, string> = {
    routing: isVi ? "Bảng định tuyến" : "Routing Table",
    table: isVi ? "Bảng lặp KTRQĐ" : "Iteration Table",
    log: isVi ? "Nhật ký từng bước" : "Step Log",
    "what-if": "What-If",
  }

  function handleTabTriggerClick() {
    if (isCollapsed) {
      onToggleCollapse()
    }
  }

  return (
    <>
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as InspectorTab)}
        className="flex h-full w-full flex-col gap-0"
      >
        {/* Single-row Compact Dock Header (h-10) */}
        <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b bg-muted/30 px-3">
          <TabsList className="h-7 p-0.5">
            <TabsTrigger
              value="routing"
              onClick={handleTabTriggerClick}
              className="gap-1 px-2.5 text-xs"
            >
              <Route className="size-3.5" />
              <span>{isVi ? "Bảng định tuyến" : "Routing Table"}</span>
            </TabsTrigger>
            <TabsTrigger
              value="table"
              onClick={handleTabTriggerClick}
              className="gap-1 px-2.5 text-xs"
            >
              <Table2 className="size-3.5" />
              <span>{isVi ? "Bảng lặp KTRQĐ" : "Iteration Table"}</span>
            </TabsTrigger>
            <TabsTrigger
              value="log"
              onClick={handleTabTriggerClick}
              className="gap-1 px-2.5 text-xs"
            >
              <ListOrdered className="size-3.5" />
              <span>{isVi ? "Nhật ký" : "Step Log"}</span>
            </TabsTrigger>
            <TabsTrigger
              value="what-if"
              onClick={handleTabTriggerClick}
              className="gap-1 px-2.5 text-xs"
            >
              <SlidersHorizontal className="size-3.5" />
              <span>What-If</span>
            </TabsTrigger>
          </TabsList>

          <div className="flex shrink-0 items-center gap-1.5">
            {renderQuickResultBadge()}

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setFullscreenOpen(true)}
              title={isVi ? "Phóng to toàn màn hình" : "Expand fullscreen"}
              aria-label={isVi ? "Phóng to" : "Maximize"}
            >
              <Maximize2 className="size-3.5" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onToggleCollapse}
              title={
                isCollapsed
                  ? isVi
                    ? "Mở rộng bảng kết quả"
                    : "Expand bottom dock"
                  : isVi
                    ? "Thu gọn bảng kết quả"
                    : "Collapse bottom dock"
              }
              aria-label={isCollapsed ? "Expand dock" : "Collapse dock"}
            >
              {isCollapsed ? (
                <ChevronUp className="size-4" />
              ) : (
                <ChevronDown className="size-4" />
              )}
            </Button>
          </div>
        </div>

        {/* Body Content (hidden when collapsed) */}
        {!isCollapsed && (
          <TabsContent
            value={activeTab}
            className="m-0 min-h-0 min-w-0 flex-1 overflow-hidden"
          >
            <ScrollArea className="h-full w-full min-w-0 [&_[data-slot=scroll-area-viewport]>div]:!block">
              <div className="p-3">{renderTabContent(activeTab)}</div>
            </ScrollArea>
          </TabsContent>
        )}
      </Tabs>

      {/* Fullscreen Table Modal */}
      <Dialog open={fullscreenOpen} onOpenChange={setFullscreenOpen}>
        <DialogContent className="flex h-[82vh] w-[92vw] flex-col gap-0 p-0 sm:max-w-[92vw]">
          <DialogHeader className="flex flex-row items-center justify-between border-b px-5 py-3 pr-12">
            <div className="flex items-center gap-3">
              <DialogTitle className="text-sm font-semibold">
                {tabTitles[activeTab]}
              </DialogTitle>
              {renderQuickResultBadge()}
            </div>
          </DialogHeader>
          <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block">
            <div className="p-5">{renderTabContent(activeTab)}</div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  )
}
