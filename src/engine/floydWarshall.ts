import { formatWeight, getActiveGraph, nodeLabel } from './utils';
import type { AlgorithmStep, FloydWarshallResult, GraphData } from './types';

function cloneMatrix(m: number[][]): number[][] {
  return m.map((row) => [...row]);
}

/**
 * Runs Floyd-Warshall all-pairs shortest paths over active nodes & edges.
 */
export function runFloydWarshall(graph: GraphData): FloydWarshallResult {
  const { nodes, edges, nodeMap } = getActiveGraph(graph);
  const n = nodes.length;
  const nodeIds = nodes.map((node) => node.id);
  const nodeLabels: Record<string, string> = {};
  const indexById = new Map<string, number>();

  nodes.forEach((node, idx) => {
    nodeLabels[node.id] = node.label;
    indexById.set(node.id, idx);
  });

  const distMatrix: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (__, j) => (i === j ? 0 : Infinity)),
  );
  const nextMatrix: (number | null)[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (__, j) => (i === j ? j : null)),
  );

  for (const edge of edges) {
    const u = indexById.get(edge.source);
    const v = indexById.get(edge.target);
    if (u === undefined || v === undefined) continue;

    if (edge.weight < distMatrix[u][v]) {
      distMatrix[u][v] = edge.weight;
      nextMatrix[u][v] = v;
    }
    if (!graph.directed && u !== v && edge.weight < distMatrix[v][u]) {
      distMatrix[v][u] = edge.weight;
      nextMatrix[v][u] = u;
    }
  }

  const steps: AlgorithmStep[] = [
    {
      step: 0,
      titleVi: 'Bước 0: Ma trận kề ban đầu D⁽⁰⁾',
      titleEn: 'Step 0: Initial Distance Matrix D⁽⁰⁾',
      explanationVi: `Khởi tạo ma trận khoảng cách ${n}×${n} từ các cạnh trực tiếp.`,
      explanationEn: `Initialized ${n}×${n} distance matrix from direct edges.`,
      activeNodeIds: [],
      settledNodeIds: [],
      activeEdgeIds: [],
      highlightEdgeIds: [],
      matrix: cloneMatrix(distMatrix),
    },
  ];

  for (let k = 0; k < n; k++) {
    const kId = nodeIds[k];
    const kLbl = nodeLabel(nodeMap, kId);
    let updatedCount = 0;

    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(distMatrix[i][k])) continue;
      for (let j = 0; j < n; j++) {
        if (!Number.isFinite(distMatrix[k][j])) continue;
        const candidate = distMatrix[i][k] + distMatrix[k][j];
        if (candidate < distMatrix[i][j]) {
          distMatrix[i][j] = candidate;
          nextMatrix[i][j] = nextMatrix[i][k];
          updatedCount += 1;
        }
      }
    }

    steps.push({
      step: k + 1,
      titleVi: `Bước ${k + 1}: Đỉnh trung gian ${kLbl}`,
      titleEn: `Step ${k + 1}: Intermediate ${kLbl}`,
      explanationVi: `Xét đỉnh trung gian ${kLbl} (D⁽${k + 1}⁾): cập nhật ${updatedCount} cặp đường đi.`,
      explanationEn: `Using intermediate vertex ${kLbl} (D⁽${k + 1}⁾): updated ${updatedCount} pair(s).`,
      activeNodeIds: [kId],
      settledNodeIds: nodeIds.slice(0, k + 1),
      activeEdgeIds: [],
      highlightEdgeIds: [],
      matrix: cloneMatrix(distMatrix),
    });
  }

  const negativeCycleNodeIds: string[] = [];
  for (let i = 0; i < n; i++) {
    if (distMatrix[i][i] < 0) {
      negativeCycleNodeIds.push(nodeIds[i]);
    }
  }
  const hasNegativeCycle = negativeCycleNodeIds.length > 0;

  const warningVi = hasNegativeCycle
    ? `Phát hiện chu trình âm đi qua đỉnh: ${negativeCycleNodeIds.map((id) => nodeLabel(nodeMap, id)).join(', ')}.`
    : undefined;
  const warningEn = hasNegativeCycle
    ? `Negative cycle detected involving vertex/vertices: ${negativeCycleNodeIds.map((id) => nodeLabel(nodeMap, id)).join(', ')}.`
    : undefined;

  return {
    algorithm: 'floyd-warshall',
    nodeIds,
    nodeLabels,
    distMatrix,
    nextMatrix,
    hasNegativeCycle,
    negativeCycleNodeIds,
    steps,
    warningVi,
    warningEn,
  };
}

export interface FloydPathResult {
  reachable: boolean;
  nodeIds: string[];
  totalCost: number;
  summary: string;
}

/**
 * Reconstructs the shortest path between `fromId` and `toId` from a Floyd-Warshall result.
 */
export function reconstructFloydPath(
  result: FloydWarshallResult,
  fromId: string,
  toId: string,
): FloydPathResult {
  const u = result.nodeIds.indexOf(fromId);
  const v = result.nodeIds.indexOf(toId);
  if (u === -1 || v === -1) {
    return { reachable: false, nodeIds: [], totalCost: Infinity, summary: 'N/A' };
  }
  const dist = result.distMatrix[u][v];
  if (!Number.isFinite(dist) || result.nextMatrix[u][v] === null) {
    return { reachable: false, nodeIds: [], totalCost: Infinity, summary: '∞' };
  }
  if (result.hasNegativeCycle && (result.distMatrix[u][u] < 0 || result.distMatrix[v][v] < 0)) {
    return { reachable: false, nodeIds: [], totalCost: dist, summary: 'Negative cycle' };
  }

  const path: string[] = [fromId];
  let curr = u;
  const maxHops = result.nodeIds.length;
  let hops = 0;

  while (curr !== v) {
    const nextIdx = result.nextMatrix[curr][v];
    if (nextIdx === null || hops >= maxHops) {
      return { reachable: false, nodeIds: [], totalCost: Infinity, summary: '∞' };
    }
    curr = nextIdx;
    path.push(result.nodeIds[curr]);
    hops += 1;
  }

  return {
    reachable: true,
    nodeIds: path,
    totalCost: dist,
    summary: `${path.join(' → ')} (${formatWeight(dist)})`,
  };
}
