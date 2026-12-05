import type { GraphEdge, GraphNode } from '@/engine/types';

export const NODE_RADIUS = 22;
export const CURVE_OFFSET_PX = 32;

export interface Point {
  x: number;
  y: number;
}

export interface EdgeGeometry {
  pathD: string;
  labelX: number;
  labelY: number;
  isCurved: boolean;
  isSelfLoop: boolean;
  controlPoint: Point;
  startPoint: Point;
  endPoint: Point;
}

function normalizeVec(dx: number, dy: number): Point {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { x: 1, y: 0 };
  return { x: dx / len, y: dy / len };
}

/**
 * Computes per-edge quadratic Bézier / straight geometry, avoiding overlap on
 * opposite edge pairs (u->v and v->u) and parallel multi-edges.
 */
export function computeEdgeGeometries(
  nodes: GraphNode[],
  edges: GraphEdge[],
  directed: boolean,
  radius = NODE_RADIUS,
): Map<string, EdgeGeometry> {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const result = new Map<string, EdgeGeometry>();

  // Group edges by unordered endpoint pair to detect opposite & parallel edges
  const pairGroups = new Map<string, GraphEdge[]>();
  const dirGroups = new Map<string, GraphEdge[]>();

  for (const edge of edges) {
    const pairKey = [edge.source, edge.target].sort().join('\0');
    const pList = pairGroups.get(pairKey);
    if (pList) pList.push(edge);
    else pairGroups.set(pairKey, [edge]);

    const dirKey = `${edge.source}\0${edge.target}`;
    const dList = dirGroups.get(dirKey);
    if (dList) dList.push(edge);
    else dirGroups.set(dirKey, [edge]);
  }

  for (const edge of edges) {
    const u = nodeMap.get(edge.source);
    const v = nodeMap.get(edge.target);
    if (!u || !v) continue;

    if (edge.source === edge.target) {
      // Self-loop above the node
      const tipGap = directed ? 4 : 0;
      const startX = u.x - 10;
      const startY = u.y - Math.sqrt(Math.max(0, radius * radius - 100));
      const endX = u.x + 12;
      const endY = u.y - Math.sqrt(Math.max(0, radius * radius - 100)) - tipGap;
      const c1x = u.x - 34;
      const c1y = u.y - radius - 48;
      const c2x = u.x + 34;
      const c2y = u.y - radius - 48;
      const pathD = `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;
      result.set(edge.id, {
        pathD,
        labelX: u.x,
        labelY: u.y - radius - 38,
        isCurved: true,
        isSelfLoop: true,
        controlPoint: { x: u.x, y: u.y - radius - 48 },
        startPoint: { x: startX, y: startY },
        endPoint: { x: endX, y: endY },
      });
      continue;
    }

    const pairKey = [edge.source, edge.target].sort().join('\0');
    const pairEdges = pairGroups.get(pairKey) ?? [edge];
    const dirKey = `${edge.source}\0${edge.target}`;
    const sameDirEdges = dirGroups.get(dirKey) ?? [edge];
    const reverseKey = `${edge.target}\0${edge.source}`;
    const hasOpposite = (dirGroups.get(reverseKey)?.length ?? 0) > 0;

    let signedOffset = 0;
    if (pairEdges.length > 1) {
      if (hasOpposite && sameDirEdges.length === 1 && pairEdges.length === 2) {
        // Classic opposite pair (u->v and v->u): symmetric ±32px perpendicular normal
        signedOffset = CURVE_OFFSET_PX;
      } else if (hasOpposite) {
        const idx = sameDirEdges.findIndex((e) => e.id === edge.id);
        signedOffset = CURVE_OFFSET_PX + idx * 24;
      } else {
        // Multiple parallel edges in same direction (or undirected multi-edges)
        const idx = pairEdges.findIndex((e) => e.id === edge.id);
        const centered = idx - (pairEdges.length - 1) / 2;
        signedOffset = centered * CURVE_OFFSET_PX;
      }
    }

    const dx = v.x - u.x;
    const dy = v.y - u.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-3) continue;

    const ux = dx / dist;
    const uy = dy / dist;
    const nx = -uy;
    const ny = ux;

    const mx = (u.x + v.x) / 2;
    const my = (u.y + v.y) / 2;
    const cx = mx + nx * signedOffset;
    const cy = my + ny * signedOffset;

    const startDir =
      Math.abs(signedOffset) > 0.5
        ? normalizeVec(cx - u.x, cy - u.y)
        : { x: ux, y: uy };
    const endDir =
      Math.abs(signedOffset) > 0.5
        ? normalizeVec(v.x - cx, v.y - cy)
        : { x: ux, y: uy };

    const endOffset = radius + (directed ? 4 : 0);
    const startPoint = {
      x: u.x + startDir.x * radius,
      y: u.y + startDir.y * radius,
    };
    const endPoint = {
      x: v.x - endDir.x * endOffset,
      y: v.y - endDir.y * endOffset,
    };

    const isCurved = Math.abs(signedOffset) > 0.5;
    const pathD = isCurved
      ? `M ${startPoint.x.toFixed(1)} ${startPoint.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${endPoint.x.toFixed(1)} ${endPoint.y.toFixed(1)}`
      : `M ${startPoint.x.toFixed(1)} ${startPoint.y.toFixed(1)} L ${endPoint.x.toFixed(1)} ${endPoint.y.toFixed(1)}`;

    // Exact midpoint on quadratic Bézier at t = 0.5
    const labelX = isCurved
      ? 0.25 * startPoint.x + 0.5 * cx + 0.25 * endPoint.x
      : (startPoint.x + endPoint.x) / 2;
    const labelY = isCurved
      ? 0.25 * startPoint.y + 0.5 * cy + 0.25 * endPoint.y
      : (startPoint.y + endPoint.y) / 2;

    result.set(edge.id, {
      pathD,
      labelX,
      labelY,
      isCurved,
      isSelfLoop: false,
      controlPoint: { x: cx, y: cy },
      startPoint,
      endPoint,
    });
  }

  return result;
}
