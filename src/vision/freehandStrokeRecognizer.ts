import type { StrokeAction, StrokePoint } from './types';

export interface ExistingStrokeNode {
  id: string;
  x: number;
  y: number;
  radius?: number;
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function decimatePoints(points: StrokePoint[], minSpacing: number): StrokePoint[] {
  if (points.length <= 2) return points;
  const result: StrokePoint[] = [points[0]];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= minSpacing) {
      result.push(p);
      last = p;
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

function findNearestNode(
  point: StrokePoint,
  nodes: ExistingStrokeNode[],
  toleranceScale: number,
): ExistingStrokeNode | null {
  let best: ExistingStrokeNode | null = null;
  let bestDist = Infinity;

  for (const node of nodes) {
    const nodeRadius = node.radius ?? 24;
    const maxDist = nodeRadius + 26 * toleranceScale;
    const d = Math.hypot(point.x - node.x, point.y - node.y);
    if (d <= maxDist && d < bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}

/**
 * Classify a live freehand canvas stroke as creating a node (closed circle/loop),
 * connecting an edge between two existing nodes, or ignoring accidental micro-strokes.
 */
export function classifyFreehandStroke(
  points: StrokePoint[],
  existingNodes: ExistingStrokeNode[],
  canvasScale = 1,
): StrokeAction {
  if (points.length < 2) {
    return { kind: 'none' };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const bboxW = maxX - minX;
  const bboxH = maxY - minY;
  const diag = Math.hypot(bboxW, bboxH);
  const first = points[0];
  const last = points[points.length - 1];
  const closure = Math.hypot(last.x - first.x, last.y - first.y);

  // 1. Circle / closed loop -> create node
  if (diag >= 24 && closure < 0.42 * diag && points.length >= 6) {
    const sampled = decimatePoints(points, Math.max(4, diag * 0.05));
    if (sampled.length >= 4) {
      let signedTurnSum = 0;
      let prevAngle: number | null = null;
      for (let i = 1; i < sampled.length; i++) {
        const dx = sampled[i].x - sampled[i - 1].x;
        const dy = sampled[i].y - sampled[i - 1].y;
        if (dx * dx + dy * dy < 1e-4) continue;
        const angle = Math.atan2(dy, dx);
        if (prevAngle !== null) {
          signedTurnSum += normalizeAngleDelta(angle - prevAngle);
        }
        prevAngle = angle;
      }

      if (Math.abs(signedTurnSum) >= 4.2) {
        const cx = Math.round((minX + maxX) / 2);
        const cy = Math.round((minY + maxY) / 2);
        const radius = Math.max(16, Math.min(48, Math.round((bboxW + bboxH) / 4)));
        return {
          kind: 'node',
          x: cx,
          y: cy,
          radius,
        };
      }
    }
  }

  // 2. Stroke bridging two distinct existing nodes -> create edge
  const toleranceScale = 1 / Math.max(0.25, canvasScale);
  const fromNode = findNearestNode(first, existingNodes, toleranceScale);
  const toNode = findNearestNode(last, existingNodes, toleranceScale);
  if (fromNode && toNode && fromNode.id !== toNode.id) {
    return {
      kind: 'edge',
      fromId: fromNode.id,
      toId: toNode.id,
    };
  }

  return { kind: 'none' };
}
