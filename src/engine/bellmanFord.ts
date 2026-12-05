import { buildAdjacencyList, formatWeight, getActiveGraph, nodeLabel, reconstructPath } from './utils';
import type { AlgorithmStep, BellmanFordResult, DijkstraStepRow, GraphData } from './types';

/**
 * Runs Bellman-Ford from `sourceId` to `sinkId` with pass-by-pass relaxation snapshots,
 * negative edge-weight support, and exact negative-cycle detection & extraction.
 */
export function runBellmanFord(
  graph: GraphData,
  sourceIdInput?: string,
  sinkIdInput?: string,
): BellmanFordResult {
  const { nodes, edges, nodeMap } = getActiveGraph(graph);
  const sourceId = sourceIdInput ?? graph.sourceId ?? nodes[0]?.id ?? '';
  const sinkId = sinkIdInput ?? graph.sinkId ?? nodes[nodes.length - 1]?.id ?? '';

  const distances: Record<string, number> = {};
  const predecessors: Record<string, string | null> = {};
  const predecessorEdgeIds: Record<string, string | null> = {};

  for (const node of nodes) {
    distances[node.id] = Infinity;
    predecessors[node.id] = null;
    predecessorEdgeIds[node.id] = null;
  }

  if (!nodeMap.has(sourceId) || !nodeMap.has(sinkId)) {
    const warningVi = 'Đỉnh bắt đầu hoặc đỉnh kết thúc không tồn tại hoặc đang bị vô hiệu hóa.';
    const warningEn = 'Source or sink node does not exist or is currently disabled.';
    return {
      algorithm: 'bellman-ford',
      sourceId,
      sinkId,
      reachable: false,
      hasNegativeCycle: false,
      negativeCycleNodeIds: [],
      negativeCycleEdgeIds: [],
      totalCost: Infinity,
      pathNodeIds: [],
      pathEdgeIds: [],
      distances,
      predecessors,
      rows: [],
      steps: [],
      warningVi,
      warningEn,
    };
  }

  distances[sourceId] = 0;
  const adj = buildAdjacencyList(nodes, edges, graph.directed);
  const directedEdges = Array.from(adj.values()).flat();

  const rows: DijkstraStepRow[] = [];
  const steps: AlgorithmStep[] = [];

  const initVi = `Khởi tạo Bellman-Ford: d(${nodeLabel(nodeMap, sourceId)}) = 0, các đỉnh khác = ∞.`;
  const initEn = `Initialize Bellman-Ford: d(${nodeLabel(nodeMap, sourceId)}) = 0, others = ∞.`;
  const initRow: DijkstraStepRow = {
    step: 0,
    selectedNodeId: sourceId,
    settledIds: [],
    distances: { ...distances },
    predecessors: { ...predecessors },
    relaxedNodeIds: [sourceId],
    activeEdgeId: null,
    explanationVi: initVi,
    explanationEn: initEn,
  };
  rows.push(initRow);
  steps.push({
    step: 0,
    titleVi: 'Bước 0: Khởi tạo',
    titleEn: 'Step 0: Initialization',
    explanationVi: initVi,
    explanationEn: initEn,
    activeNodeIds: [sourceId],
    settledNodeIds: [],
    activeEdgeIds: [],
    highlightEdgeIds: [],
    distances: { ...distances },
    predecessors: { ...predecessors },
    dijkstraRow: initRow,
  });

  const maxPasses = Math.max(0, nodes.length - 1);
  let stepNum = 0;

  for (let pass = 1; pass <= maxPasses; pass++) {
    let anyRelaxed = false;
    const relaxedNodeIds: string[] = [];
    const relaxedEdgeIds: string[] = [];

    for (const { edge, from, to, weight } of directedEdges) {
      if (!Number.isFinite(distances[from])) continue;
      const candidate = distances[from] + weight;
      if (candidate < distances[to]) {
        distances[to] = candidate;
        predecessors[to] = from;
        predecessorEdgeIds[to] = edge.id;
        anyRelaxed = true;
        if (!relaxedNodeIds.includes(to)) relaxedNodeIds.push(to);
        if (!relaxedEdgeIds.includes(edge.id)) relaxedEdgeIds.push(edge.id);
      }
    }

    if (!anyRelaxed) {
      break;
    }

    stepNum += 1;
    const relaxedLabels = relaxedNodeIds.map((id) => nodeLabel(nodeMap, id)).join(', ');
    const expVi = `Lượt ${pass}/${maxPasses}: Nới lỏng ${relaxedNodeIds.length} đỉnh (${relaxedLabels}).`;
    const expEn = `Pass ${pass}/${maxPasses}: Relaxed ${relaxedNodeIds.length} vertex/vertices (${relaxedLabels}).`;
    const treeEdgesNow = Object.values(predecessorEdgeIds).filter(
      (id): id is string => id !== null,
    );

    const row: DijkstraStepRow = {
      step: stepNum,
      selectedNodeId: relaxedNodeIds[0] ?? null,
      settledIds: [],
      distances: { ...distances },
      predecessors: { ...predecessors },
      relaxedNodeIds,
      activeEdgeId: relaxedEdgeIds[0] ?? null,
      explanationVi: expVi,
      explanationEn: expEn,
    };
    rows.push(row);
    steps.push({
      step: stepNum,
      titleVi: `Lượt ${pass}: Nới lỏng cạnh`,
      titleEn: `Pass ${pass}: Edge Relaxation`,
      explanationVi: expVi,
      explanationEn: expEn,
      activeNodeIds: relaxedNodeIds,
      settledNodeIds: [],
      activeEdgeIds: relaxedEdgeIds,
      highlightEdgeIds: treeEdgesNow,
      distances: { ...distances },
      predecessors: { ...predecessors },
      dijkstraRow: row,
    });
  }

  // Negative cycle detection on the |V|-th pass
  let cycleTriggerNode: string | null = null;
  for (const { edge, from, to, weight } of directedEdges) {
    if (!Number.isFinite(distances[from])) continue;
    if (distances[from] + weight < distances[to]) {
      predecessors[to] = from;
      predecessorEdgeIds[to] = edge.id;
      cycleTriggerNode = to;
      break;
    }
  }

  if (cycleTriggerNode !== null) {
    // Walk back |V| times to guarantee landing inside the negative cycle
    let curr: string | null = cycleTriggerNode;
    for (let i = 0; i < nodes.length && curr !== null; i++) {
      curr = predecessors[curr] ?? null;
    }

    const negativeCycleNodeIds: string[] = [];
    const negativeCycleEdgeIds: string[] = [];
    if (curr !== null) {
      const start = curr;
      let walker: string | null = start;
      const guard = new Set<string>();
      while (walker !== null) {
        if (guard.has(walker)) break;
        guard.add(walker);
        negativeCycleNodeIds.push(walker);
        const eId = predecessorEdgeIds[walker];
        if (eId) negativeCycleEdgeIds.push(eId);
        walker = predecessors[walker] ?? null;
        if (walker === start) break;
      }
      negativeCycleNodeIds.reverse();
      negativeCycleEdgeIds.reverse();
    }

    const cycleLabels = negativeCycleNodeIds.map((id) => nodeLabel(nodeMap, id)).join(' → ');
    const warningVi = `Phát hiện chu trình âm: ${cycleLabels}. Đường đi ngắn nhất không xác định.`;
    const warningEn = `Negative-weight cycle detected: ${cycleLabels}. Shortest path is undefined.`;

    stepNum += 1;
    const cycleRow: DijkstraStepRow = {
      step: stepNum,
      selectedNodeId: negativeCycleNodeIds[0] ?? null,
      settledIds: [],
      distances: { ...distances },
      predecessors: { ...predecessors },
      relaxedNodeIds: negativeCycleNodeIds,
      activeEdgeId: negativeCycleEdgeIds[0] ?? null,
      explanationVi: warningVi,
      explanationEn: warningEn,
    };
    rows.push(cycleRow);
    steps.push({
      step: stepNum,
      titleVi: 'Phát hiện chu trình âm',
      titleEn: 'Negative Cycle Detected',
      explanationVi: warningVi,
      explanationEn: warningEn,
      activeNodeIds: negativeCycleNodeIds,
      settledNodeIds: [],
      activeEdgeIds: negativeCycleEdgeIds,
      highlightEdgeIds: negativeCycleEdgeIds,
      distances: { ...distances },
      predecessors: { ...predecessors },
      dijkstraRow: cycleRow,
    });

    return {
      algorithm: 'bellman-ford',
      sourceId,
      sinkId,
      reachable: false,
      hasNegativeCycle: true,
      negativeCycleNodeIds,
      negativeCycleEdgeIds,
      totalCost: -Infinity,
      pathNodeIds: [],
      pathEdgeIds: [],
      distances,
      predecessors,
      rows,
      steps,
      warningVi,
      warningEn,
    };
  }

  const { nodeIds: pathNodeIds, edgeIds: pathEdgeIds, reachable } = reconstructPath(
    sourceId,
    sinkId,
    predecessors,
    predecessorEdgeIds,
  );
  const totalCost = reachable ? distances[sinkId] : Infinity;

  stepNum += 1;
  const finishVi = reachable
    ? `Hoàn tất: Chi phí nhỏ nhất ${nodeLabel(nodeMap, sourceId)} → ${nodeLabel(nodeMap, sinkId)} = ${formatWeight(totalCost)}.`
    : `Hoàn tất: Không có đường đi từ ${nodeLabel(nodeMap, sourceId)} đến ${nodeLabel(nodeMap, sinkId)}.`;
  const finishEn = reachable
    ? `Finished: Minimum cost ${nodeLabel(nodeMap, sourceId)} → ${nodeLabel(nodeMap, sinkId)} = ${formatWeight(totalCost)}.`
    : `Finished: No path from ${nodeLabel(nodeMap, sourceId)} to ${nodeLabel(nodeMap, sinkId)}.`;

  steps.push({
    step: stepNum,
    titleVi: 'Hoàn tất Bellman-Ford',
    titleEn: 'Bellman-Ford Complete',
    explanationVi: finishVi,
    explanationEn: finishEn,
    activeNodeIds: pathNodeIds,
    settledNodeIds: reachable ? [sinkId] : [],
    activeEdgeIds: pathEdgeIds,
    highlightEdgeIds: pathEdgeIds,
    distances: { ...distances },
    predecessors: { ...predecessors },
  });

  return {
    algorithm: 'bellman-ford',
    sourceId,
    sinkId,
    reachable,
    hasNegativeCycle: false,
    negativeCycleNodeIds: [],
    negativeCycleEdgeIds: [],
    totalCost,
    pathNodeIds,
    pathEdgeIds,
    distances,
    predecessors,
    rows,
    steps,
  };
}
