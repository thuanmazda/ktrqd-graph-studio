import { buildAdjacencyList, formatWeight, getActiveGraph, nodeLabel, reconstructPath } from './utils';
import type { AlgorithmStep, DijkstraResult, DijkstraStepRow, GraphData } from './types';

/**
 * Runs Dijkstra's algorithm from `sourceId` (shortest-path tree to all active vertices
 * and target path to `sinkId`), recording KTRQĐ iteration table rows and step snapshots.
 * Detects negative active edge weights and aborts safely with a warning.
 */
export function runDijkstra(
  graph: GraphData,
  sourceIdInput?: string,
  sinkIdInput?: string,
): DijkstraResult {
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
      algorithm: 'dijkstra',
      sourceId,
      sinkId,
      reachable: false,
      hasNegativeWeight: false,
      warningVi,
      warningEn,
      totalCost: Infinity,
      pathNodeIds: [],
      pathEdgeIds: [],
      distances,
      predecessors,
      treeEdgeIds: [],
      rows: [],
      steps: [],
    };
  }

  const negativeEdges = edges.filter((e) => e.weight < 0);
  if (negativeEdges.length > 0) {
    const warningVi = `Phát hiện ${negativeEdges.length} cạnh có trọng số âm. Dijkstra không đảm bảo đúng với trọng số âm — hãy chuyển sang Bellman-Ford.`;
    const warningEn = `Detected ${negativeEdges.length} negative-weight edge(s). Dijkstra cannot handle negative weights — switch to Bellman-Ford.`;
    const initRow: DijkstraStepRow = {
      step: 0,
      selectedNodeId: null,
      settledIds: [],
      distances: { ...distances },
      predecessors: { ...predecessors },
      relaxedNodeIds: [],
      activeEdgeId: negativeEdges[0].id,
      explanationVi: warningVi,
      explanationEn: warningEn,
    };
    return {
      algorithm: 'dijkstra',
      sourceId,
      sinkId,
      reachable: false,
      hasNegativeWeight: true,
      warningVi,
      warningEn,
      totalCost: Infinity,
      pathNodeIds: [],
      pathEdgeIds: [],
      distances,
      predecessors,
      treeEdgeIds: [],
      rows: [initRow],
      steps: [
        {
          step: 0,
          titleVi: 'Cảnh báo trọng số âm',
          titleEn: 'Negative Weight Warning',
          explanationVi: warningVi,
          explanationEn: warningEn,
          activeNodeIds: [],
          settledNodeIds: [],
          activeEdgeIds: negativeEdges.map((e) => e.id),
          highlightEdgeIds: [],
          distances: { ...distances },
          predecessors: { ...predecessors },
          dijkstraRow: initRow,
        },
      ],
    };
  }

  distances[sourceId] = 0;
  const adj = buildAdjacencyList(nodes, edges, graph.directed);
  const settled = new Set<string>();
  const rows: DijkstraStepRow[] = [];
  const steps: AlgorithmStep[] = [];

  const initVi = `Khởi tạo: d(${nodeLabel(nodeMap, sourceId)}) = 0, các đỉnh còn lại = ∞.`;
  const initEn = `Initialize: d(${nodeLabel(nodeMap, sourceId)}) = 0, all other vertices = ∞.`;
  const initRow: DijkstraStepRow = {
    step: 0,
    selectedNodeId: null,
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

  let stepNum = 0;
  while (settled.size < nodes.length) {
    let minNodeId: string | null = null;
    let minDist = Infinity;

    for (const node of nodes) {
      if (!settled.has(node.id) && distances[node.id] < minDist) {
        minDist = distances[node.id];
        minNodeId = node.id;
      }
    }

    if (minNodeId === null || !Number.isFinite(minDist)) {
      break;
    }

    stepNum += 1;
    settled.add(minNodeId);
    const settledArr = Array.from(settled);
    const relaxedNodeIds: string[] = [];
    const relaxedEdgeIds: string[] = [];
    const relaxationNotesVi: string[] = [];
    const relaxationNotesEn: string[] = [];

    const neighbors = adj.get(minNodeId) ?? [];
    for (const { edge, to, weight } of neighbors) {
      if (settled.has(to)) continue;
      const candidate = minDist + weight;
      if (candidate < distances[to]) {
        const oldStr = formatWeight(distances[to]);
        distances[to] = candidate;
        predecessors[to] = minNodeId;
        predecessorEdgeIds[to] = edge.id;
        relaxedNodeIds.push(to);
        relaxedEdgeIds.push(edge.id);
        const toLbl = nodeLabel(nodeMap, to);
        relaxationNotesVi.push(`cập nhật d(${toLbl}): ${oldStr} → ${formatWeight(candidate)}`);
        relaxationNotesEn.push(`relaxed d(${toLbl}): ${oldStr} → ${formatWeight(candidate)}`);
      }
    }

    const uLbl = nodeLabel(nodeMap, minNodeId);
    const expVi =
      relaxedNodeIds.length > 0
        ? `Chọn đỉnh ${uLbl} (d = ${formatWeight(minDist)}); ${relaxationNotesVi.join(', ')}.`
        : `Chọn đỉnh ${uLbl} (d = ${formatWeight(minDist)}); không có đỉnh kề nào được cải thiện.`;
    const expEn =
      relaxedNodeIds.length > 0
        ? `Select vertex ${uLbl} (d = ${formatWeight(minDist)}); ${relaxationNotesEn.join(', ')}.`
        : `Select vertex ${uLbl} (d = ${formatWeight(minDist)}); no adjacent vertex improved.`;

    const treeEdgesNow = Object.values(predecessorEdgeIds).filter(
      (id): id is string => id !== null,
    );

    const row: DijkstraStepRow = {
      step: stepNum,
      selectedNodeId: minNodeId,
      settledIds: settledArr,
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
      titleVi: `Bước ${stepNum}: Cố định ${uLbl}`,
      titleEn: `Step ${stepNum}: Settle ${uLbl}`,
      explanationVi: expVi,
      explanationEn: expEn,
      activeNodeIds: [minNodeId, ...relaxedNodeIds],
      settledNodeIds: settledArr,
      activeEdgeIds: relaxedEdgeIds,
      highlightEdgeIds: treeEdgesNow,
      distances: { ...distances },
      predecessors: { ...predecessors },
      dijkstraRow: row,
    });
  }

  const { nodeIds: pathNodeIds, edgeIds: pathEdgeIds, reachable } = reconstructPath(
    sourceId,
    sinkId,
    predecessors,
    predecessorEdgeIds,
  );
  const totalCost = reachable ? distances[sinkId] : Infinity;
  const treeEdgeIds = Object.values(predecessorEdgeIds).filter(
    (id): id is string => id !== null,
  );

  return {
    algorithm: 'dijkstra',
    sourceId,
    sinkId,
    reachable,
    hasNegativeWeight: false,
    totalCost,
    pathNodeIds,
    pathEdgeIds,
    distances,
    predecessors,
    treeEdgeIds,
    rows,
    steps,
  };
}
