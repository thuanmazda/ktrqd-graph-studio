import type { GraphData } from './types';

export function applyCircularLayout(
  graph: GraphData,
  width = 760,
  height = 480,
): GraphData {
  const n = graph.nodes.length;
  if (n === 0) return graph;

  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.max(80, Math.min(width, height) * 0.36);

  const nodes = graph.nodes.map((node, idx) => {
    if (n === 1) {
      return { ...node, x: Math.round(cx), y: Math.round(cy) };
    }
    const angle = (2 * Math.PI * idx) / n - Math.PI / 2;
    return {
      ...node,
      x: Math.round(cx + radius * Math.cos(angle)),
      y: Math.round(cy + radius * Math.sin(angle)),
    };
  });

  return { ...graph, nodes };
}

export function applyForceDirectedLayout(
  graph: GraphData,
  width = 760,
  height = 480,
  iterations = 140,
): GraphData {
  const n = graph.nodes.length;
  if (n <= 1) return applyCircularLayout(graph, width, height);

  const seeded = applyCircularLayout(graph, width, height);
  const pos = seeded.nodes.map((node) => ({ x: node.x, y: node.y }));
  const indexById = new Map(seeded.nodes.map((node, i) => [node.id, i]));

  const area = width * height;
  const k = Math.sqrt(area / Math.max(1, n)) * 0.85;
  const padding = 56;

  for (let iter = 0; iter < iterations; iter++) {
    const disp = Array.from({ length: n }, () => ({ x: 0, y: 0 }));

    // Repulsive forces between all pairs
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = pos[i].x - pos[j].x;
        let dy = pos[i].y - pos[j].y;
        let dist = Math.hypot(dx, dy);
        if (dist < 0.01) {
          dx = (i % 2 === 0 ? 1 : -1) * 0.5;
          dy = (j % 2 === 0 ? 1 : -1) * 0.5;
          dist = Math.hypot(dx, dy);
        }
        const force = (k * k) / dist;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        disp[i].x += fx;
        disp[i].y += fy;
        disp[j].x -= fx;
        disp[j].y -= fy;
      }
    }

    // Attractive forces along edges
    for (const edge of graph.edges) {
      const u = indexById.get(edge.source);
      const v = indexById.get(edge.target);
      if (u === undefined || v === undefined || u === v) continue;
      const dx = pos[u].x - pos[v].x;
      const dy = pos[u].y - pos[v].y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      const force = (dist * dist) / k;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      disp[u].x -= fx;
      disp[u].y -= fy;
      disp[v].x += fx;
      disp[v].y += fy;
    }

    // Gentle centering gravity
    const cx = width / 2;
    const cy = height / 2;
    for (let i = 0; i < n; i++) {
      disp[i].x += (cx - pos[i].x) * 0.06;
      disp[i].y += (cy - pos[i].y) * 0.06;
    }

    const temp = Math.max(2, (width * 0.14) * (1 - iter / iterations));
    for (let i = 0; i < n; i++) {
      const mag = Math.hypot(disp[i].x, disp[i].y);
      if (mag > 0) {
        const step = Math.min(mag, temp);
        pos[i].x += (disp[i].x / mag) * step;
        pos[i].y += (disp[i].y / mag) * step;
      }
      pos[i].x = Math.max(padding, Math.min(width - padding, pos[i].x));
      pos[i].y = Math.max(padding, Math.min(height - padding, pos[i].y));
    }
  }

  const nodes = seeded.nodes.map((node, i) => ({
    ...node,
    x: Math.round(pos[i].x),
    y: Math.round(pos[i].y),
  }));

  return { ...graph, nodes };
}

export function applyLayeredLayout(
  graph: GraphData,
  width = 760,
  height = 480,
): GraphData {
  const n = graph.nodes.length;
  if (n === 0) return graph;
  if (n === 1) return applyCircularLayout(graph, width, height);

  const adj = new Map<string, string[]>();
  for (const node of graph.nodes) {
    adj.set(node.id, []);
  }
  for (const edge of graph.edges) {
    adj.get(edge.source)?.push(edge.target);
    if (!graph.directed) {
      adj.get(edge.target)?.push(edge.source);
    }
  }

  const startId =
    graph.sourceId && adj.has(graph.sourceId) ? graph.sourceId : graph.nodes[0].id;
  const level = new Map<string, number>([[startId, 0]]);
  const queue = [startId];

  while (queue.length > 0) {
    const u = queue.shift()!;
    const uLvl = level.get(u)!;
    for (const v of adj.get(u) ?? []) {
      if (!level.has(v)) {
        level.set(v, uLvl + 1);
        queue.push(v);
      }
    }
  }

  // Assign remaining disconnected nodes sequentially after max reachable layer
  let maxLayer = 0;
  for (const l of level.values()) {
    if (l > maxLayer) maxLayer = l;
  }
  for (const node of graph.nodes) {
    if (!level.has(node.id)) {
      maxLayer += 1;
      level.set(node.id, maxLayer);
    }
  }

  // Force sinkId to the rightmost layer if present
  if (graph.sinkId && level.has(graph.sinkId) && graph.sinkId !== startId) {
    const sinkLvl = level.get(graph.sinkId)!;
    const othersAtMax = graph.nodes.filter(
      (nd) => nd.id !== graph.sinkId && level.get(nd.id) === maxLayer,
    );
    if (sinkLvl < maxLayer || othersAtMax.length > 0) {
      level.set(graph.sinkId, maxLayer + (sinkLvl === maxLayer && othersAtMax.length > 0 ? 1 : 0));
    }
  }

  const layers = new Map<number, string[]>();
  for (const node of graph.nodes) {
    const l = level.get(node.id) ?? 0;
    const list = layers.get(l) ?? [];
    list.push(node.id);
    layers.set(l, list);
  }

  const sortedLayerKeys = Array.from(layers.keys()).sort((a, b) => a - b);
  const padX = 90;
  const padY = 70;
  const usableW = Math.max(120, width - padX * 2);
  const usableH = Math.max(120, height - padY * 2);

  const coords = new Map<string, { x: number; y: number }>();
  sortedLayerKeys.forEach((lKey, colIdx) => {
    const ids = layers.get(lKey)!;
    const x =
      sortedLayerKeys.length === 1
        ? width / 2
        : padX + (colIdx / (sortedLayerKeys.length - 1)) * usableW;
    ids.forEach((id, rowIdx) => {
      const y =
        ids.length === 1
          ? height / 2
          : padY + (rowIdx / (ids.length - 1)) * usableH;
      coords.set(id, { x: Math.round(x), y: Math.round(y) });
    });
  });

  const nodes = graph.nodes.map((node) => {
    const pt = coords.get(node.id) ?? { x: node.x, y: node.y };
    return { ...node, x: pt.x, y: pt.y };
  });

  return { ...graph, nodes };
}
