import { runDijkstra } from './dijkstra';
import { formatWeight, getActiveGraph, nodeLabel } from './utils';
import type {
  AlgorithmStep,
  GraphData,
  KPathItem,
  KShortestPathsResult,
} from './types';

function sameNodePrefix(a: string[], b: string[], len: number): boolean {
  if (a.length < len || b.length < len) return false;
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Computes Yen's K-Shortest Loopless Paths from `sourceId` to `sinkId`
 * using Dijkstra as the shortest-path subroutine.
 */
export function runKShortestPaths(
  graph: GraphData,
  sourceIdInput?: string,
  sinkIdInput?: string,
  kInput = 3,
): KShortestPathsResult {
  const { nodes, edges, nodeMap } = getActiveGraph(graph);
  const sourceId = sourceIdInput ?? graph.sourceId ?? nodes[0]?.id ?? '';
  const sinkId = sinkIdInput ?? graph.sinkId ?? nodes[nodes.length - 1]?.id ?? '';
  const k = Math.max(1, Math.min(10, Math.floor(kInput)));

  const hasNegativeWeight = edges.some((e) => e.weight < 0);
  if (hasNegativeWeight) {
    const warningVi = 'Thuật toán Yen K-Shortest Paths dùng Dijkstra nên không hỗ trợ trọng số âm.';
    const warningEn = 'Yen K-Shortest Paths uses Dijkstra and does not support negative edge weights.';
    return {
      algorithm: 'k-shortest-paths',
      sourceId,
      sinkId,
      k,
      hasNegativeWeight: true,
      paths: [],
      steps: [],
      warningVi,
      warningEn,
    };
  }

  const edgeWeightMap = new Map<string, number>(edges.map((e) => [e.id, e.weight]));
  const first = runDijkstra(graph, sourceId, sinkId);
  if (!first.reachable) {
    const warningVi = first.warningVi ?? 'Không tìm thấy đường đi khả dụng giữa đỉnh đầu và đỉnh cuối.';
    const warningEn = first.warningEn ?? 'No valid path found between source and sink.';
    return {
      algorithm: 'k-shortest-paths',
      sourceId,
      sinkId,
      k,
      hasNegativeWeight: false,
      paths: [],
      steps: [],
      warningVi,
      warningEn,
    };
  }

  const accepted: Omit<KPathItem, 'rank'>[] = [
    {
      nodeIds: first.pathNodeIds,
      edgeIds: first.pathEdgeIds,
      totalCost: first.totalCost,
    },
  ];

  const steps: AlgorithmStep[] = [
    {
      step: 1,
      titleVi: 'Đường đi ngắn nhất #1',
      titleEn: 'Shortest Path #1',
      explanationVi: `Tìm thấy đường đi #1: ${first.pathNodeIds.map((id) => nodeLabel(nodeMap, id)).join(' → ')} (chi phí = ${formatWeight(first.totalCost)}).`,
      explanationEn: `Found path #1: ${first.pathNodeIds.map((id) => nodeLabel(nodeMap, id)).join(' → ')} (cost = ${formatWeight(first.totalCost)}).`,
      activeNodeIds: first.pathNodeIds,
      settledNodeIds: [sourceId, sinkId],
      activeEdgeIds: first.pathEdgeIds,
      highlightEdgeIds: first.pathEdgeIds,
    },
  ];

  const candidates: Omit<KPathItem, 'rank'>[] = [];
  const candidateKeys = new Set<string>([
    `${first.pathNodeIds.join('|')}::${first.pathEdgeIds.join('|')}`,
  ]);

  for (let kIdx = 1; kIdx < k; kIdx++) {
    const prevPath = accepted[kIdx - 1];

    for (let i = 0; i < prevPath.nodeIds.length - 1; i++) {
      const spurNode = prevPath.nodeIds[i];
      const rootNodeIds = prevPath.nodeIds.slice(0, i + 1);
      const rootEdgeIds = prevPath.edgeIds.slice(0, i);
      const rootCost = rootEdgeIds.reduce(
        (sum, eId) => sum + (edgeWeightMap.get(eId) ?? 0),
        0,
      );

      const bannedEdgeIds = new Set<string>();
      for (const p of accepted) {
        if (sameNodePrefix(p.nodeIds, rootNodeIds, rootNodeIds.length) && p.edgeIds[i]) {
          bannedEdgeIds.add(p.edgeIds[i]);
        }
      }

      const bannedNodeIds = new Set<string>(rootNodeIds.slice(0, -1));

      const subGraph: GraphData = {
        ...graph,
        nodes: graph.nodes.map((n) =>
          bannedNodeIds.has(n.id) ? { ...n, disabled: true } : n,
        ),
        edges: graph.edges.map((e) =>
          bannedEdgeIds.has(e.id) ? { ...e, disabled: true } : e,
        ),
      };

      const spurRes = runDijkstra(subGraph, spurNode, sinkId);
      if (!spurRes.reachable) continue;

      const fullNodeIds = [...rootNodeIds.slice(0, -1), ...spurRes.pathNodeIds];
      const fullEdgeIds = [...rootEdgeIds, ...spurRes.pathEdgeIds];
      const totalCost = rootCost + spurRes.totalCost;
      const sig = `${fullNodeIds.join('|')}::${fullEdgeIds.join('|')}`;

      if (!candidateKeys.has(sig)) {
        candidateKeys.add(sig);
        candidates.push({
          nodeIds: fullNodeIds,
          edgeIds: fullEdgeIds,
          totalCost,
        });
      }
    }

    if (candidates.length === 0) {
      break;
    }

    candidates.sort((a, b) => {
      if (a.totalCost !== b.totalCost) return a.totalCost - b.totalCost;
      if (a.nodeIds.length !== b.nodeIds.length) return a.nodeIds.length - b.nodeIds.length;
      return a.nodeIds.join(',').localeCompare(b.nodeIds.join(','));
    });

    const nextBest = candidates.shift()!;
    accepted.push(nextBest);

    const rank = accepted.length;
    const labelPath = nextBest.nodeIds.map((id) => nodeLabel(nodeMap, id)).join(' → ');
    steps.push({
      step: rank,
      titleVi: `Đường đi ngắn thứ #${rank}`,
      titleEn: `K-Shortest Path #${rank}`,
      explanationVi: `Tìm thấy đường đi #${rank}: ${labelPath} (chi phí = ${formatWeight(nextBest.totalCost)}).`,
      explanationEn: `Found path #${rank}: ${labelPath} (cost = ${formatWeight(nextBest.totalCost)}).`,
      activeNodeIds: nextBest.nodeIds,
      settledNodeIds: [sourceId, sinkId],
      activeEdgeIds: nextBest.edgeIds,
      highlightEdgeIds: nextBest.edgeIds,
    });
  }

  const paths: KPathItem[] = accepted.map((p, idx) => ({
    rank: idx + 1,
    nodeIds: p.nodeIds,
    edgeIds: p.edgeIds,
    totalCost: p.totalCost,
  }));

  return {
    algorithm: 'k-shortest-paths',
    sourceId,
    sinkId,
    k,
    hasNegativeWeight: false,
    paths,
    steps,
  };
}
