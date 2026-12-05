import { formatWeight, getActiveGraph, nodeLabel } from './utils';
import type { AlgorithmStep, GraphData, GraphEdge, MstResult } from './types';

class UnionFind {
  private parent = new Map<string, string>();
  private rank = new Map<string, number>();

  constructor(ids: string[]) {
    for (const id of ids) {
      this.parent.set(id, id);
      this.rank.set(id, 0);
    }
  }

  find(x: string): string {
    const p = this.parent.get(x);
    if (p === undefined || p === x) return x;
    const root = this.find(p);
    this.parent.set(x, root);
    return root;
  }

  union(a: string, b: string): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    const rankA = this.rank.get(ra) ?? 0;
    const rankB = this.rank.get(rb) ?? 0;
    if (rankA < rankB) {
      this.parent.set(ra, rb);
    } else if (rankA > rankB) {
      this.parent.set(rb, ra);
    } else {
      this.parent.set(rb, ra);
      this.rank.set(ra, rankA + 1);
    }
    return true;
  }

  componentCount(): number {
    const roots = new Set<string>();
    for (const id of this.parent.keys()) {
      roots.add(this.find(id));
    }
    return roots.size;
  }
}

/**
 * Runs Kruskal's Minimum Spanning Tree (or Spanning Forest if disconnected),
 * interpreting active edges as undirected.
 */
export function runKruskal(graph: GraphData): MstResult {
  const { nodes, edges, nodeMap } = getActiveGraph(graph);
  const uf = new UnionFind(nodes.map((n) => n.id));
  const sortedEdges = [...edges]
    .filter((e) => e.source !== e.target)
    .sort((a, b) => a.weight - b.weight || a.id.localeCompare(b.id));

  const selectedEdgeIds: string[] = [];
  let totalWeight = 0;

  const steps: AlgorithmStep[] = [
    {
      step: 0,
      titleVi: 'Bước 0: Sắp xếp cạnh theo trọng số',
      titleEn: 'Step 0: Sort Edges by Weight',
      explanationVi: `Kruskal: Sắp xếp ${sortedEdges.length} cạnh tăng dần theo trọng số (coi đồ thị là vô hướng).`,
      explanationEn: `Kruskal: Sorted ${sortedEdges.length} undirected edge(s) by ascending weight.`,
      activeNodeIds: [],
      settledNodeIds: [],
      activeEdgeIds: [],
      highlightEdgeIds: [],
    },
  ];

  let stepNum = 0;
  for (const edge of sortedEdges) {
    stepNum += 1;
    const uLbl = nodeLabel(nodeMap, edge.source);
    const vLbl = nodeLabel(nodeMap, edge.target);
    const merged = uf.union(edge.source, edge.target);

    if (merged) {
      selectedEdgeIds.push(edge.id);
      totalWeight += edge.weight;
      steps.push({
        step: stepNum,
        titleVi: `Chọn cạnh (${uLbl}, ${vLbl})`,
        titleEn: `Accept Edge (${uLbl}, ${vLbl})`,
        explanationVi: `Chấp nhận cạnh ${uLbl}–${vLbl} (trọng số ${formatWeight(edge.weight)}): không tạo chu trình. Tổng MST = ${formatWeight(totalWeight)}.`,
        explanationEn: `Accepted edge ${uLbl}–${vLbl} (weight ${formatWeight(edge.weight)}): no cycle. Total = ${formatWeight(totalWeight)}.`,
        activeNodeIds: [edge.source, edge.target],
        settledNodeIds: [],
        activeEdgeIds: [edge.id],
        highlightEdgeIds: [...selectedEdgeIds],
      });
    } else {
      steps.push({
        step: stepNum,
        titleVi: `Bỏ qua cạnh (${uLbl}, ${vLbl})`,
        titleEn: `Skip Edge (${uLbl}, ${vLbl})`,
        explanationVi: `Loại cạnh ${uLbl}–${vLbl} (trọng số ${formatWeight(edge.weight)}): tạo chu trình.`,
        explanationEn: `Skipped edge ${uLbl}–${vLbl} (weight ${formatWeight(edge.weight)}): forms cycle.`,
        activeNodeIds: [edge.source, edge.target],
        settledNodeIds: [],
        activeEdgeIds: [edge.id],
        highlightEdgeIds: [...selectedEdgeIds],
      });
    }

    if (selectedEdgeIds.length === Math.max(0, nodes.length - 1)) {
      break;
    }
  }

  const componentCount = nodes.length === 0 ? 0 : uf.componentCount();
  const isConnected = nodes.length <= 1 || componentCount === 1;

  const warningVi = !isConnected
    ? `Đồ thị không liên thông (${componentCount} thành phần) — kết quả là rừng khung nhỏ nhất.`
    : undefined;
  const warningEn = !isConnected
    ? `Graph is disconnected (${componentCount} components) — result is a Minimum Spanning Forest.`
    : undefined;

  return {
    algorithm: 'kruskal',
    selectedEdgeIds,
    totalWeight,
    isConnected,
    componentCount,
    steps,
    warningVi,
    warningEn,
  };
}

/**
 * Runs Prim's Minimum Spanning Tree starting from `startNodeId` (or `graph.sourceId` / first active node),
 * interpreting active edges as undirected.
 */
export function runPrim(graph: GraphData, startNodeIdInput?: string): MstResult {
  const { nodes, edges, nodeMap } = getActiveGraph(graph);
  if (nodes.length === 0) {
    return {
      algorithm: 'prim',
      selectedEdgeIds: [],
      totalWeight: 0,
      isConnected: true,
      componentCount: 0,
      steps: [],
    };
  }

  const startId =
    startNodeIdInput && nodeMap.has(startNodeIdInput)
      ? startNodeIdInput
      : graph.sourceId && nodeMap.has(graph.sourceId)
        ? graph.sourceId
        : nodes[0].id;

  const adj = new Map<string, { edge: GraphEdge; to: string; weight: number }[]>();
  for (const node of nodes) {
    adj.set(node.id, []);
  }
  for (const edge of edges) {
    if (edge.source === edge.target) continue;
    adj.get(edge.source)?.push({ edge, to: edge.target, weight: edge.weight });
    adj.get(edge.target)?.push({ edge, to: edge.source, weight: edge.weight });
  }

  const visited = new Set<string>();
  const selectedEdgeIds: string[] = [];
  let totalWeight = 0;
  let componentCount = 0;

  const steps: AlgorithmStep[] = [
    {
      step: 0,
      titleVi: `Bước 0: Bắt đầu Prim từ ${nodeLabel(nodeMap, startId)}`,
      titleEn: `Step 0: Start Prim from ${nodeLabel(nodeMap, startId)}`,
      explanationVi: `Khởi tạo cây khung từ đỉnh ${nodeLabel(nodeMap, startId)} (coi đồ thị là vô hướng).`,
      explanationEn: `Initialize spanning tree from ${nodeLabel(nodeMap, startId)} (undirected view).`,
      activeNodeIds: [startId],
      settledNodeIds: [],
      activeEdgeIds: [],
      highlightEdgeIds: [],
    },
  ];

  let stepNum = 0;

  // Iterate over components (starting with startId) so disconnected graphs produce a full MSF cleanly
  const orderedSeeds = [startId, ...nodes.map((n) => n.id).filter((id) => id !== startId)];
  for (const seed of orderedSeeds) {
    if (visited.has(seed)) continue;
    componentCount += 1;
    visited.add(seed);

    while (true) {
      let bestEdge: GraphEdge | null = null;
      let bestFrom = '';
      let bestTo = '';

      for (const u of visited) {
        for (const item of adj.get(u) ?? []) {
          if (visited.has(item.to)) continue;
          if (
            bestEdge === null ||
            item.weight < bestEdge.weight ||
            (item.weight === bestEdge.weight && item.edge.id < bestEdge.id)
          ) {
            bestEdge = item.edge;
            bestFrom = u;
            bestTo = item.to;
          }
        }
      }

      if (!bestEdge) {
        break;
      }

      visited.add(bestTo);
      selectedEdgeIds.push(bestEdge.id);
      totalWeight += bestEdge.weight;
      stepNum += 1;

      const uLbl = nodeLabel(nodeMap, bestFrom);
      const vLbl = nodeLabel(nodeMap, bestTo);
      steps.push({
        step: stepNum,
        titleVi: `Mở rộng tới ${vLbl}`,
        titleEn: `Expand to ${vLbl}`,
        explanationVi: `Chọn cạnh nhỏ nhất (${uLbl}–${vLbl}, trọng số ${formatWeight(bestEdge.weight)}) nối vào cây khung. Tổng = ${formatWeight(totalWeight)}.`,
        explanationEn: `Picked min crossing edge (${uLbl}–${vLbl}, weight ${formatWeight(bestEdge.weight)}). Total = ${formatWeight(totalWeight)}.`,
        activeNodeIds: [bestFrom, bestTo],
        settledNodeIds: Array.from(visited),
        activeEdgeIds: [bestEdge.id],
        highlightEdgeIds: [...selectedEdgeIds],
      });
    }
  }

  const isConnected = componentCount <= 1;
  const warningVi = !isConnected
    ? `Đồ thị không liên thông (${componentCount} thành phần) — kết quả là rừng khung nhỏ nhất.`
    : undefined;
  const warningEn = !isConnected
    ? `Graph is disconnected (${componentCount} components) — result is a Minimum Spanning Forest.`
    : undefined;

  return {
    algorithm: 'prim',
    selectedEdgeIds,
    totalWeight,
    isConnected,
    componentCount,
    steps,
    warningVi,
    warningEn,
  };
}
