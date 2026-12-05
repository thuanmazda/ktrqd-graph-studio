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
 * Serializes graph edges into readable text lines: `source -> target: weight` (or `source -- target: weight`).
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
    lines.push(`${src} ${arrow} ${dst}: ${edge.weight}${capSuffix}`);
  }

  return lines.join('\n');
}

function unquoteLabel(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function splitDelimitedLine(line: string, delimiter: ',' | ';'): string[] {
  const fields: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === delimiter) {
      fields.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  fields.push(current.trim());
  return fields;
}

function tokenizeWhitespaceLine(line: string): string[] {
  const tokens: string[] = [];
  const tokenRegex = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(line)) !== null) {
    const token = (match[1] ?? match[2] ?? match[3]).trim();
    if (token.length > 0) {
      tokens.push(token);
    }
  }
  return tokens;
}

function parseArrowTargetAndWeight(
  rightRaw: string,
  lineNumber: number,
  rawLine: string,
): { targetLabel: string; weight: number; capacity?: number } {
  let capacity: number | undefined;
  let remaining = rightRaw.trim();

  const capMatch = remaining.match(/^(.*?)\s*\/\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (capMatch) {
    const parsedCap = Number(capMatch[2]);
    if (!Number.isFinite(parsedCap)) {
      throw new Error(`Invalid edge capacity on line ${lineNumber}: "${rawLine}"`);
    }
    capacity = parsedCap;
    remaining = capMatch[1].trim();
  }

  let targetLabel = '';
  let weight = 1;

  if (remaining.includes(':')) {
    const lastColon = remaining.lastIndexOf(':');
    const targetPart = remaining.slice(0, lastColon).trim();
    let weightPart = remaining.slice(lastColon + 1).trim();
    weightPart = weightPart.replace(/^[([\s]+|[)\]\s]+$/g, '').trim();
    if (!weightPart) {
      throw new Error(`Invalid edge weight on line ${lineNumber}: "${rawLine}"`);
    }
    weight = Number(weightPart);
    targetLabel = unquoteLabel(targetPart);
  } else {
    const parenMatch = remaining.match(/^(.*?)\s*\(\s*(-?\d+(?:\.\d+)?)\s*\)$/);
    const commaMatch = remaining.match(/^(.*?),\s*(-?\d+(?:\.\d+)?)$/);
    const trailingNumMatch = remaining.match(/^(.*?)\s+(-?\d+(?:\.\d+)?)$/);

    if (parenMatch) {
      targetLabel = unquoteLabel(parenMatch[1]);
      weight = Number(parenMatch[2]);
    } else if (commaMatch) {
      targetLabel = unquoteLabel(commaMatch[1]);
      weight = Number(commaMatch[2]);
    } else if (trailingNumMatch) {
      targetLabel = unquoteLabel(trailingNumMatch[1]);
      weight = Number(trailingNumMatch[2]);
    } else {
      targetLabel = unquoteLabel(remaining);
      weight = 1;
    }
  }

  if (!targetLabel) {
    throw new Error(`Missing target vertex on line ${lineNumber}: "${rawLine}"`);
  }
  if (!Number.isFinite(weight)) {
    throw new Error(`Invalid edge weight on line ${lineNumber}: "${rawLine}"`);
  }

  return { targetLabel, weight, capacity };
}

function placeNonCollidingPosition(
  placedNodes: Array<{ x: number; y: number }>,
  index: number,
): { x: number; y: number } {
  const cx = 380;
  const cy = 240;
  const minDistance = 92;

  for (let ring = 0; ring < 12; ring++) {
    const radius = 140 + ring * 55;
    const steps = 10 + ring * 4;
    for (let s = 0; s < steps; s++) {
      const angle = (2 * Math.PI * ((s + index) % steps)) / steps - Math.PI / 2;
      const x = Math.round(cx + radius * Math.cos(angle));
      const y = Math.round(cy + radius * Math.sin(angle));
      const collides = placedNodes.some((p) => Math.hypot(p.x - x, p.y - y) < minDistance);
      if (!collides) {
        return { x, y };
      }
    }
  }

  return {
    x: 120 + ((index * 95) % 560),
    y: 100 + ((index * 75) % 300),
  };
}

function buildNodesPreservingExisting(
  parsedNames: string[],
  existingGraph?: GraphData,
  matchNormalizedUnderscore = false,
): { nodes: GraphNode[]; idByParsedName: Map<string, string>; usedExistingLayout: boolean } {
  const existingNodes = existingGraph?.nodes ?? [];
  const usedExistingIds = new Set<string>();
  const idByParsedName = new Map<string, string>();
  const nodes: GraphNode[] = [];
  let matchedCount = 0;

  const findExisting = (name: string): GraphNode | undefined => {
    const byLabel = existingNodes.find(
      (n) =>
        !usedExistingIds.has(n.id) &&
        (n.label === name ||
          (matchNormalizedUnderscore && n.label.replace(/\s+/g, '_') === name)),
    );
    if (byLabel) return byLabel;
    return existingNodes.find((n) => !usedExistingIds.has(n.id) && n.id === name);
  };

  const pendingNewIndices: number[] = [];

  for (let i = 0; i < parsedNames.length; i++) {
    const name = parsedNames[i];
    const existing = existingNodes.length > 0 ? findExisting(name) : undefined;
    if (existing) {
      usedExistingIds.add(existing.id);
      idByParsedName.set(name, existing.id);
      nodes.push({
        id: existing.id,
        label: existing.label,
        x: existing.x,
        y: existing.y,
        ...(existing.disabled ? { disabled: true } : {}),
        ...(existing.group ? { group: existing.group } : {}),
      });
      matchedCount++;
    } else {
      let candidateId = name;
      let suffix = 2;
      while (usedExistingIds.has(candidateId) || nodes.some((n) => n.id === candidateId)) {
        candidateId = `${name}_${suffix++}`;
      }
      usedExistingIds.add(candidateId);
      idByParsedName.set(name, candidateId);
      pendingNewIndices.push(nodes.length);
      nodes.push({
        id: candidateId,
        label: name,
        x: 0,
        y: 0,
      });
    }
  }

  if (matchedCount > 0 && pendingNewIndices.length > 0) {
    const placed = nodes
      .filter((_, idx) => !pendingNewIndices.includes(idx))
      .map((n) => ({ x: n.x, y: n.y }));
    for (let i = 0; i < pendingNewIndices.length; i++) {
      const nodeIdx = pendingNewIndices[i];
      const pos = placeNonCollidingPosition(placed, i);
      nodes[nodeIdx] = { ...nodes[nodeIdx], x: pos.x, y: pos.y };
      placed.push(pos);
    }
  }

  return {
    nodes,
    idByParsedName,
    usedExistingLayout: matchedCount > 0,
  };
}

/**
 * Parses edge-list text supporting arrows (`->`, `→`, `--`, `—`), multi-word labels,
 * colons/parens/commas, `weight / capacity`, CSV/semicolon, and quoted whitespace tokens.
 */
export function parseEdgeList(
  text: string,
  directed = true,
  existingGraph?: GraphData,
): GraphData {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));

  if (lines.length === 0) {
    return { directed, nodes: [], edges: [] };
  }

  const parsedNames: string[] = [];
  const nameSet = new Set<string>();
  const rawEdges: Array<{
    sourceName: string;
    targetName: string;
    weight: number;
    capacity?: number;
  }> = [];

  let sawDirectedArrow = false;
  let sawUndirectedArrow = false;

  const ensureName = (name: string) => {
    if (!nameSet.has(name)) {
      nameSet.add(name);
      parsedNames.push(name);
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const lineNo = i + 1;
    const arrowMatch = raw.match(/^(.*?)\s*(->|→|--|—)\s*(.*)$/);

    let sourceName = '';
    let targetName = '';
    let weight = 1;
    let capacity: number | undefined;

    if (arrowMatch) {
      const [, leftRaw, arrow, rightRaw] = arrowMatch;
      if (arrow === '--' || arrow === '—') {
        sawUndirectedArrow = true;
      } else {
        sawDirectedArrow = true;
      }
      sourceName = unquoteLabel(leftRaw);
      if (!sourceName) {
        throw new Error(`Invalid edge list line ${lineNo}: "${raw}"`);
      }
      const parsedRight = parseArrowTargetAndWeight(rightRaw, lineNo, raw);
      targetName = parsedRight.targetLabel;
      weight = parsedRight.weight;
      capacity = parsedRight.capacity;
    } else if (raw.includes(';') || raw.includes(',')) {
      const delimiter: ',' | ';' = raw.includes(';') ? ';' : ',';
      const fields = splitDelimitedLine(raw, delimiter);
      if (fields.length < 2 || !fields[0] || !fields[1]) {
        throw new Error(`Invalid edge list line ${lineNo}: "${raw}"`);
      }
      sourceName = unquoteLabel(fields[0]);
      targetName = unquoteLabel(fields[1]);

      if (fields[2] !== undefined && fields[2] !== '') {
        const wCapMatch = fields[2].match(
          /^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/,
        );
        if (wCapMatch) {
          weight = Number(wCapMatch[1]);
          capacity = Number(wCapMatch[2]);
        } else {
          weight = Number(unquoteLabel(fields[2]));
        }
      }

      if (fields[3] !== undefined && fields[3] !== '' && capacity === undefined) {
        const parsedCap = Number(unquoteLabel(fields[3]));
        if (!Number.isFinite(parsedCap)) {
          throw new Error(`Invalid edge capacity on line ${lineNo}: "${raw}"`);
        }
        capacity = parsedCap;
      }

      if (!Number.isFinite(weight)) {
        throw new Error(`Invalid edge weight on line ${lineNo}: "${raw}"`);
      }
    } else {
      let mainPart = raw;
      const capMatch = raw.match(/^(.*?)\s*\/\s*(-?\d+(?:\.\d+)?)\s*$/);
      if (capMatch) {
        const parsedCap = Number(capMatch[2]);
        if (!Number.isFinite(parsedCap)) {
          throw new Error(`Invalid edge capacity on line ${lineNo}: "${raw}"`);
        }
        capacity = parsedCap;
        mainPart = capMatch[1].trim();
      }

      const tokens = tokenizeWhitespaceLine(mainPart);
      if (tokens.length < 2 || tokens.length > 3) {
        throw new Error(`Invalid edge list line ${lineNo}: "${raw}"`);
      }
      sourceName = tokens[0];
      targetName = tokens[1];
      weight = tokens.length >= 3 ? Number(tokens[2]) : 1;
      if (!Number.isFinite(weight)) {
        throw new Error(`Invalid edge weight on line ${lineNo}: "${raw}"`);
      }
    }

    ensureName(sourceName);
    ensureName(targetName);
    rawEdges.push({ sourceName, targetName, weight, capacity });
  }

  let inferredDirected = directed;
  if (sawUndirectedArrow && !sawDirectedArrow) {
    inferredDirected = false;
  } else if (sawDirectedArrow && !sawUndirectedArrow) {
    inferredDirected = true;
  }

  const { nodes, idByParsedName, usedExistingLayout } = buildNodesPreservingExisting(
    parsedNames,
    existingGraph,
    false,
  );

  const edges: GraphEdge[] = rawEdges.map((edge, idx) => {
    const source = idByParsedName.get(edge.sourceName) ?? edge.sourceName;
    const target = idByParsedName.get(edge.targetName) ?? edge.targetName;
    return {
      id: `e-${source}-${target}-${idx + 1}`,
      source,
      target,
      weight: edge.weight,
      ...(edge.capacity !== undefined ? { capacity: edge.capacity } : {}),
    };
  });

  const nodeIdSet = new Set(nodes.map((n) => n.id));
  const sourceId =
    existingGraph?.sourceId && nodeIdSet.has(existingGraph.sourceId)
      ? existingGraph.sourceId
      : nodes[0]?.id;
  const sinkId =
    existingGraph?.sinkId && nodeIdSet.has(existingGraph.sinkId)
      ? existingGraph.sinkId
      : nodes[nodes.length - 1]?.id;

  const graph: GraphData = {
    directed: inferredDirected,
    nodes,
    edges,
    sourceId,
    sinkId,
  };

  return usedExistingLayout ? graph : applyCircularLayout(graph);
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
export function parseAdjacencyMatrix(
  text: string,
  directed = true,
  existingGraph?: GraphData,
): GraphData {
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

  const parsedNames = Array.from({ length: n }, (_, i) =>
    customLabels && customLabels[i] ? customLabels[i] : String(i + 1),
  );

  const { nodes, idByParsedName, usedExistingLayout } = buildNodesPreservingExisting(
    parsedNames,
    existingGraph,
    true,
  );
  const nodeIds = parsedNames.map((name) => idByParsedName.get(name) ?? name);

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

  const nodeIdSet = new Set(nodes.map((node) => node.id));
  const sourceId =
    existingGraph?.sourceId && nodeIdSet.has(existingGraph.sourceId)
      ? existingGraph.sourceId
      : nodes[0]?.id;
  const sinkId =
    existingGraph?.sinkId && nodeIdSet.has(existingGraph.sinkId)
      ? existingGraph.sinkId
      : nodes[nodes.length - 1]?.id;

  const graph: GraphData = {
    directed: effectiveDirected,
    nodes,
    edges,
    sourceId,
    sinkId,
  };

  return usedExistingLayout ? graph : applyCircularLayout(graph);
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
