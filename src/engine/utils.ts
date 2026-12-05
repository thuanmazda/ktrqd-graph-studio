import type { GraphData, GraphEdge, GraphNode } from './types';

export interface ActiveGraphView {
  nodes: GraphNode[];
  edges: GraphEdge[];
  nodeMap: Map<string, GraphNode>;
}

/**
 * Filters out disabled nodes and edges (and edges touching disabled/missing nodes)
 * to support What-If scenario analysis without mutating the source graph.
 */
export function getActiveGraph(graph: GraphData): ActiveGraphView {
  const nodes = graph.nodes.filter((n) => !n.disabled);
  const nodeMap = new Map<string, GraphNode>(nodes.map((n) => [n.id, n]));
  const edges = graph.edges.filter(
    (e) => !e.disabled && nodeMap.has(e.source) && nodeMap.has(e.target),
  );
  return { nodes, edges, nodeMap };
}

export interface DirectedAdjEdge {
  edge: GraphEdge;
  from: string;
  to: string;
  weight: number;
}

/**
 * Builds directed adjacency lists (expanding undirected edges in both directions).
 */
export function buildAdjacencyList(
  nodes: GraphNode[],
  edges: GraphEdge[],
  directed: boolean,
): Map<string, DirectedAdjEdge[]> {
  const adj = new Map<string, DirectedAdjEdge[]>();
  for (const node of nodes) {
    adj.set(node.id, []);
  }
  for (const edge of edges) {
    adj.get(edge.source)?.push({
      edge,
      from: edge.source,
      to: edge.target,
      weight: edge.weight,
    });
    if (!directed && edge.source !== edge.target) {
      adj.get(edge.target)?.push({
        edge,
        from: edge.target,
        to: edge.source,
        weight: edge.weight,
      });
    }
  }
  return adj;
}

/**
 * Reconstructs path node IDs and chosen edge IDs from a predecessor map and optional edge map.
 */
export function reconstructPath(
  sourceId: string,
  sinkId: string,
  predecessors: Record<string, string | null>,
  predecessorEdgeIds: Record<string, string | null>,
): { nodeIds: string[]; edgeIds: string[]; reachable: boolean } {
  if (sourceId === sinkId) {
    return { nodeIds: [sourceId], edgeIds: [], reachable: true };
  }
  if (predecessors[sinkId] === null || predecessors[sinkId] === undefined) {
    return { nodeIds: [], edgeIds: [], reachable: false };
  }

  const nodeIds: string[] = [];
  const edgeIds: string[] = [];
  const visited = new Set<string>();
  let curr: string | null = sinkId;

  while (curr !== null) {
    if (visited.has(curr)) {
      return { nodeIds: [], edgeIds: [], reachable: false };
    }
    visited.add(curr);
    nodeIds.push(curr);
    if (curr === sourceId) {
      break;
    }
    const edgeId = predecessorEdgeIds[curr];
    if (edgeId) {
      edgeIds.push(edgeId);
    }
    curr = predecessors[curr] ?? null;
  }

  if (nodeIds[nodeIds.length - 1] !== sourceId) {
    return { nodeIds: [], edgeIds: [], reachable: false };
  }

  nodeIds.reverse();
  edgeIds.reverse();
  return { nodeIds, edgeIds, reachable: true };
}

export function nodeLabel(nodeMap: Map<string, GraphNode>, id: string): string {
  return nodeMap.get(id)?.label ?? id;
}

export function formatWeight(val: number): string {
  if (!Number.isFinite(val)) return '∞';
  return Number.isInteger(val) ? String(val) : Number(val.toFixed(4)).toString();
}
