import { applyCircularLayout } from './layout';
import { getActiveGraph } from './utils';
import type { GraphData, GraphEdge, GraphNode, GraphStats } from './types';

export interface RandomGraphOptions {
  nodeCount?: number;
  density?: number;
  directed?: boolean;
  allowNegative?: boolean;
  minWeight?: number;
  maxWeight?: number;
  seed?: number;
}

/**
 * Serializes graph edges into readable text lines: `source -> target weight` (or `source -- target weight`).
 */
export function serializeEdgeList(graph: GraphData): string {
  const arrow = graph.directed ? '->' : '--';
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n.label]));
  const lines: string[] = [];

  for (const edge of graph.edges) {
    const src = nodeMap.get(edge.source) ?? edge.source;
    const dst = nodeMap.get(edge.target) ?? edge.target;
    const capSuffix =
      edge.capacity !== undefined && edge.capacity !== edge.weight
        ? ` / ${edge.capacity}`
        : '';
    lines.push(`${src} ${arrow} ${dst} ${edge.weight}${capSuffix}`);
  }

  return lines.join('\n');
}

/**
 * Parses edge-list text (`u v w`, `u -> v : w`, `u->v (w)`, `u, v, w`, or `u -> v w / cap`).
 */
export function parseEdgeList(text: string, directed = true): GraphData {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));

  const nodeIds: string[] = [];
  const nodeSet = new Set<string>();
  const edges: GraphEdge[] = [];
  let inferredDirected = directed;

  const ensureNode = (id: string) => {
    if (!nodeSet.has(id)) {
      nodeSet.add(id);
      nodeIds.push(id);
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.includes('--') && !raw.includes('->')) {
      inferredDirected = false;
    }

    // Normalize separators: ->, --, :, (, ), [, ], commas
    const cleaned = raw
      .replace(/->|--/g, ' ')
      .replace(/[():[\],]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) continue;

    // Optional capacity notation `w / cap`
    const slashParts = cleaned.split('/').map((s) => s.trim());
    const mainTokens = slashParts[0].split(' ').filter(Boolean);
    if (mainTokens.length < 2) {
      throw new Error(`Invalid edge list line ${i + 1}: "${raw}"`);
    }

    const source = mainTokens[0];
    const target = mainTokens[1];
    const weight = mainTokens.length >= 3 ? Number(mainTokens[2]) : 1;
    if (!Number.isFinite(weight)) {
      throw new Error(`Invalid edge weight on line ${i + 1}: "${raw}"`);
    }

    let capacity: number | undefined;
    if (slashParts[1]) {
      const parsedCap = Number(slashParts[1].split(' ')[0]);
      if (Number.isFinite(parsedCap)) {
        capacity = parsedCap;
      }
    }

    ensureNode(source);
    ensureNode(target);

    edges.push({
      id: `e-${source}-${target}-${i + 1}`,
      source,
      target,
      weight,
      ...(capacity !== undefined ? { capacity } : {}),
    });
  }

  const nodes: GraphNode[] = nodeIds.map((id) => ({
    id,
    label: id,
    x: 0,
    y: 0,
  }));

  const graph: GraphData = {
    directed: inferredDirected,
    nodes,
    edges,
    sourceId: nodes[0]?.id,
    sinkId: nodes[nodes.length - 1]?.id,
  };

  return applyCircularLayout(graph);
}

/**
 * Serializes a graph into an adjacency matrix with a header row (`INF` for missing edges).
 */
export function serializeAdjacencyMatrix(graph: GraphData): string {
  const n = graph.nodes.length;
  if (n === 0) return '';
  const idxById = new Map(graph.nodes.map((node, i) => [node.id, i]));
  const matrix: (number | null)[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (__, j) => (i === j ? 0 : null)),
  );

  for (const edge of graph.edges) {
    if (edge.disabled) continue;
    const u = idxById.get(edge.source);
    const v = idxById.get(edge.target);
    if (u === undefined || v === undefined) continue;
    if (matrix[u][v] === null || edge.weight < matrix[u][v]!) {
      matrix[u][v] = edge.weight;
    }
    if (!graph.directed && u !== v) {
      if (matrix[v][u] === null || edge.weight < matrix[v][u]!) {
        matrix[v][u] = edge.weight;
      }
    }
  }

  const labels = graph.nodes.map((node) => node.label.replace(/\s+/g, '_'));
  const lines = [`# ${labels.join(' ')}`];
  for (let i = 0; i < n; i++) {
    const row = matrix[i].map((val) => (val === null ? 'INF' : String(val))).join(' ');
    lines.push(row);
  }
  return lines.join('\n');
}

/**
 * Parses an adjacency matrix (with optional `# Label1 Label2 ...` header row).
 * Tokens `INF`, `∞`, `-`, `null`, `x` denote no edge; `0` on diagonal is self-zero (ignored unless non-zero).
 */
export function parseAdjacencyMatrix(text: string, directed = true): GraphData {
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) {
    return { directed, nodes: [], edges: [] };
  }

  let customLabels: string[] | null = null;
  const dataLines: string[] = [];

  for (const line of rawLines) {
    if (line.startsWith('#') || line.startsWith('//')) {
      const header = line.replace(/^[#/]+\s*/, '').trim();
      if (header) {
        customLabels = header.split(/[\s,;]+/).filter(Boolean);
      }
      continue;
    }
    dataLines.push(line);
  }

  // Check if first non-comment row is a non-numeric header row
  if (dataLines.length > 1 && !customLabels) {
    const firstTokens = dataLines[0].split(/[\s,;]+/).filter(Boolean);
    const allNonNumericTokens = firstTokens.every(
      (t) =>
        Number.isNaN(Number(t)) &&
        !['inf', '∞', '-', 'null', 'x'].includes(t.toLowerCase()),
    );
    if (allNonNumericTokens) {
      customLabels = firstTokens;
      dataLines.shift();
    }
  }

  const n = dataLines.length;
  if (n === 0) {
    return { directed, nodes: [], edges: [] };
  }

  const nodeIds = Array.from({ length: n }, (_, i) =>
    customLabels && customLabels[i] ? customLabels[i] : String(i + 1),
  );

  const nodes: GraphNode[] = nodeIds.map((id) => ({
    id,
    label: id,
    x: 0,
    y: 0,
  }));

  const edges: GraphEdge[] = [];
  let isSymmetric = true;
  const parsedRows: (number | null)[][] = [];

  for (let i = 0; i < n; i++) {
    const tokens = dataLines[i].split(/[\s,;]+/).filter(Boolean);
    if (tokens.length !== n) {
      throw new Error(
        `Matrix row ${i + 1} has ${tokens.length} column(s), expected ${n}.`,
      );
    }
    const rowVals: (number | null)[] = tokens.map((tok, j) => {
      const low = tok.toLowerCase();
      if (low === 'inf' || low === '∞' || low === '-' || low === 'null' || low === 'x') {
        return null;
      }
      const num = Number(tok);
      if (!Number.isFinite(num)) {
        throw new Error(`Invalid matrix value "${tok}" at row ${i + 1}, col ${j + 1}.`);
      }
      if (i !== j && num === 0) {
        return null;
      }
      if (i === j && num === 0) {
        return null;
      }
      return num;
    });
    parsedRows.push(rowVals);
  }

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (parsedRows[i][j] !== parsedRows[j][i]) {
        isSymmetric = false;
      }
    }
  }

  const effectiveDirected = directed ? true : !isSymmetric;
  for (let i = 0; i < n; i++) {
    const startJ = effectiveDirected ? 0 : i;
    for (let j = startJ; j < n; j++) {
      const w = parsedRows[i][j];
      if (w === null) continue;
      edges.push({
        id: `m-${nodeIds[i]}-${nodeIds[j]}-${edges.length + 1}`,
        source: nodeIds[i],
        target: nodeIds[j],
        weight: w,
      });
    }
  }

  return applyCircularLayout({
    directed: effectiveDirected,
    nodes,
    edges,
    sourceId: nodes[0]?.id,
    sinkId: nodes[nodes.length - 1]?.id,
  });
}

export function serializeGraphJson(graph: GraphData): string {
  return JSON.stringify(graph, null, 2);
}

export function parseGraphJson(text: string): GraphData {
  const parsed = JSON.parse(text) as Partial<GraphData>;
  if (!parsed || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
    throw new Error('Invalid GraphData JSON: expected "nodes" and "edges" arrays.');
  }
  const nodes: GraphNode[] = parsed.nodes.map((n, idx) => ({
    id: String(n.id ?? idx + 1),
    label: String(n.label ?? n.id ?? idx + 1),
    x: Number.isFinite(Number(n.x)) ? Number(n.x) : 100 + idx * 80,
    y: Number.isFinite(Number(n.y)) ? Number(n.y) : 240,
    ...(n.disabled ? { disabled: true } : {}),
    ...(n.group ? { group: String(n.group) } : {}),
  }));
  const edges: GraphEdge[] = parsed.edges.map((e, idx) => ({
    id: String(e.id ?? `e-${idx + 1}`),
    source: String(e.source),
    target: String(e.target),
    weight: Number.isFinite(Number(e.weight)) ? Number(e.weight) : 1,
    ...(e.capacity !== undefined && Number.isFinite(Number(e.capacity))
      ? { capacity: Number(e.capacity) }
      : {}),
    ...(e.disabled ? { disabled: true } : {}),
    ...(e.label ? { label: String(e.label) } : {}),
  }));

  return {
    ...(parsed.id ? { id: String(parsed.id) } : {}),
    ...(parsed.name ? { name: String(parsed.name) } : {}),
    directed: Boolean(parsed.directed ?? true),
    nodes,
    edges,
    sourceId: parsed.sourceId ? String(parsed.sourceId) : nodes[0]?.id,
    sinkId: parsed.sinkId ? String(parsed.sinkId) : nodes[nodes.length - 1]?.id,
  };
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateRandomGraph(options: RandomGraphOptions = {}): GraphData {
  const nodeCount = Math.max(2, Math.min(24, Math.floor(options.nodeCount ?? 6)));
  const density = Math.max(0.15, Math.min(1, options.density ?? 0.45));
  const directed = options.directed ?? true;
  const allowNegative = options.allowNegative ?? false;
  const minWeight = options.minWeight ?? (allowNegative ? -5 : 1);
  const maxWeight = options.maxWeight ?? 15;
  const rand = options.seed !== undefined ? mulberry32(options.seed) : Math.random;

  const nodes: GraphNode[] = Array.from({ length: nodeCount }, (_, i) => ({
    id: String(i + 1),
    label: String(i + 1),
    x: 0,
    y: 0,
  }));

  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const randomWeight = () => {
    const span = Math.max(1, maxWeight - minWeight + 1);
    const w = Math.floor(rand() * span) + minWeight;
    return w === 0 ? 1 : w;
  };

  // Ensure a spanning backbone so source -> sink is likely connected
  for (let i = 0; i < nodeCount - 1; i++) {
    const u = nodes[i].id;
    const v = nodes[i + 1].id;
    const w = Math.max(1, randomWeight());
    const key = directed ? `${u}->${v}` : [u, v].sort().join('--');
    edgeKeys.add(key);
    edges.push({
      id: `rg-${u}-${v}`,
      source: u,
      target: v,
      weight: w,
      capacity: Math.max(1, w),
    });
  }

  for (let i = 0; i < nodeCount; i++) {
    const startJ = directed ? 0 : i + 1;
    for (let j = startJ; j < nodeCount; j++) {
      if (i === j) continue;
      const u = nodes[i].id;
      const v = nodes[j].id;
      const key = directed ? `${u}->${v}` : [u, v].sort().join('--');
      if (edgeKeys.has(key)) continue;
      if (rand() <= density) {
        edgeKeys.add(key);
        const w = randomWeight();
        edges.push({
          id: `rg-${u}-${v}`,
          source: u,
          target: v,
          weight: w,
          capacity: Math.max(1, Math.abs(w)),
        });
      }
    }
  }

  return applyCircularLayout({
    name: `Random Graph (${nodeCount} nodes)`,
    directed,
    nodes,
    edges,
    sourceId: nodes[0].id,
    sinkId: nodes[nodes.length - 1].id,
  });
}

/**
 * Computes structural statistics on the graph (considering active nodes/edges for topology metrics).
 */
export function computeGraphStats(graph: GraphData): GraphStats {
  const { nodes: activeNodes, edges: activeEdges } = getActiveGraph(graph);
  const n = activeNodes.length;
  const m = activeEdges.length;

  const maxPossibleEdges = graph.directed ? n * (n - 1) : (n * (n - 1)) / 2;
  const density = maxPossibleEdges > 0 ? Math.min(1, m / maxPossibleEdges) : 0;

  let hasNegativeWeights = false;
  let hasSelfLoops = false;
  let minWeight: number | null = null;
  let maxWeight: number | null = null;

  const undirectedAdj = new Map<string, string[]>();
  for (const node of activeNodes) {
    undirectedAdj.set(node.id, []);
  }

  for (const edge of activeEdges) {
    if (edge.weight < 0) hasNegativeWeights = true;
    if (edge.source === edge.target) hasSelfLoops = true;
    if (minWeight === null || edge.weight < minWeight) minWeight = edge.weight;
    if (maxWeight === null || edge.weight > maxWeight) maxWeight = edge.weight;

    undirectedAdj.get(edge.source)?.push(edge.target);
    undirectedAdj.get(edge.target)?.push(edge.source);
  }

  let isConnected = true;
  if (n > 1) {
    const visited = new Set<string>([activeNodes[0].id]);
    const queue = [activeNodes[0].id];
    while (queue.length > 0) {
      const u = queue.shift()!;
      for (const v of undirectedAdj.get(u) ?? []) {
        if (!visited.has(v)) {
          visited.add(v);
          queue.push(v);
        }
      }
    }
    isConnected = visited.size === n;
  }

  const averageDegree = n > 0 ? (graph.directed ? m / n : (2 * m) / n) : 0;

  return {
    nodeCount: graph.nodes.length,
    activeNodeCount: n,
    edgeCount: graph.edges.length,
    activeEdgeCount: m,
    directed: graph.directed,
    density: Number(density.toFixed(4)),
    isConnected,
    hasNegativeWeights,
    hasSelfLoops,
    minWeight,
    maxWeight,
    averageDegree: Number(averageDegree.toFixed(2)),
  };
}
