import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Flag,
  Lock,
  Pencil,
  Play,
  Trash2,
  Unlock,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatWeight, reconstructFloydPath } from '@/engine';
import type { GraphEdge, GraphNode } from '@/engine/types';
import { useI18n } from '@/i18n/useI18n';
import { cn } from '@/lib/utils';
import { useGraphStore } from '@/store/useGraphStore';
import { classifyFreehandStroke, type StrokePoint } from '@/vision';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface Point {
  x: number;
  y: number;
}

interface NodeSize {
  rx: number;
  ry: number;
  isCircle: boolean;
}

interface EdgeGeometry {
  pathD: string;
  labelX: number;
  labelY: number;
  isCurved: boolean;
  isSelfLoop: boolean;
  controlPoint: Point;
  startPoint: Point;
  endPoint: Point;
}

const CIRCLE_RADIUS = 24;
const CURVE_OFFSET_PX = 32;

function getNodeSize(label: string): NodeSize {
  const len = label.trim().length;
  if (len <= 3) {
    return { rx: CIRCLE_RADIUS, ry: CIRCLE_RADIUS, isCircle: true };
  }
  const rx = Math.max(30, Math.min(68, Math.ceil(len * 4.1) + 14));
  return { rx, ry: 20, isCircle: false };
}

function normalizeVec(dx: number, dy: number): Point {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { x: 1, y: 0 };
  return { x: dx / len, y: dy / len };
}

/**
 * Computes the exact intersection of a ray starting at `center` in unit direction `dir`
 * with the boundary of a circular (r = rx = ry) or pill/capsule (rounded-rect with rx, ry) node,
 * optionally expanded uniformly outward by `pad`.
 */
function getNodePerimeterPoint(
  center: Point,
  size: NodeSize,
  dir: Point,
  pad = 0,
): Point {
  const unit = normalizeVec(dir.x, dir.y);
  const effRx = size.rx + pad;
  const effRy = size.ry + pad;

  if (size.isCircle || effRx <= effRy) {
    return {
      x: center.x + unit.x * effRx,
      y: center.y + unit.y * effRx,
    };
  }

  // Stadium / capsule: central flat rectangle [-s, s] x [-R, R] + semicircle caps of radius R at (±s, 0)
  const s = effRx - effRy;
  const R = effRy;
  const ax = Math.abs(unit.x);
  const ay = Math.abs(unit.y);

  let t: number;
  if (R * ax <= s * ay && ay > 1e-6) {
    // Hits top or bottom flat border
    t = R / ay;
  } else {
    // Hits left or right semicircular cap
    const disc = Math.max(0, R * R - s * s * ay * ay);
    t = ax * s + Math.sqrt(disc);
  }

  return {
    x: center.x + unit.x * t,
    y: center.y + unit.y * t,
  };
}

function getTopBorderY(size: NodeSize, dx: number): number {
  if (size.isCircle) {
    return -Math.sqrt(Math.max(0, size.ry * size.ry - dx * dx));
  }
  const s = Math.max(0, size.rx - size.ry);
  const absX = Math.abs(dx);
  if (absX <= s) return -size.ry;
  const capDx = absX - s;
  return -Math.sqrt(Math.max(0, size.ry * size.ry - capDx * capDx));
}

function computeEdgeGeometry(
  nodes: GraphNode[],
  edges: GraphEdge[],
  directed: boolean,
): Map<string, EdgeGeometry> {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const sizeMap = new Map(nodes.map((n) => [n.id, getNodeSize(n.label)]));
  const result = new Map<string, EdgeGeometry>();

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

    const uSize = sizeMap.get(u.id) ?? getNodeSize(u.label);
    const vSize = sizeMap.get(v.id) ?? getNodeSize(v.label);

    if (edge.source === edge.target) {
      const tipGap = directed ? 4 : 0;
      const startX = u.x - 10;
      const startY = u.y + getTopBorderY(uSize, -10);
      const endX = u.x + 12;
      const endY = u.y + getTopBorderY(uSize, 12) - tipGap;
      const c1x = u.x - 34;
      const c1y = u.y - uSize.ry - 48;
      const c2x = u.x + 34;
      const c2y = u.y - uSize.ry - 48;
      const pathD = `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;
      result.set(edge.id, {
        pathD,
        labelX: u.x,
        labelY: u.y - uSize.ry - 38,
        isCurved: true,
        isSelfLoop: true,
        controlPoint: { x: u.x, y: u.y - uSize.ry - 48 },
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
        signedOffset = CURVE_OFFSET_PX;
      } else if (hasOpposite) {
        const idx = sameDirEdges.findIndex((e) => e.id === edge.id);
        signedOffset = CURVE_OFFSET_PX + idx * 24;
      } else {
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

    const isCurved = Math.abs(signedOffset) > 0.5;
    const startDir = isCurved
      ? normalizeVec(cx - u.x, cy - u.y)
      : { x: ux, y: uy };
    const endOutwardDir = isCurved
      ? normalizeVec(cx - v.x, cy - v.y)
      : { x: -ux, y: -uy };

    const startPoint = getNodePerimeterPoint(u, uSize, startDir, 0);
    const endPoint = getNodePerimeterPoint(
      v,
      vSize,
      endOutwardDir,
      directed ? 4 : 0,
    );

    const pathD = isCurved
      ? `M ${startPoint.x.toFixed(1)} ${startPoint.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${endPoint.x.toFixed(1)} ${endPoint.y.toFixed(1)}`
      : `M ${startPoint.x.toFixed(1)} ${startPoint.y.toFixed(1)} L ${endPoint.x.toFixed(1)} ${endPoint.y.toFixed(1)}`;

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

export interface GraphCanvasProps {
  className?: string;
}

type InlineEditorState =
  | {
      kind: 'new-edge';
      fromId: string;
      toId: string;
      worldX: number;
      worldY: number;
      value: string;
    }
  | {
      kind: 'edit-edge';
      edgeId: string;
      worldX: number;
      worldY: number;
      value: string;
    }
  | {
      kind: 'edit-node';
      nodeId: string;
      worldX: number;
      worldY: number;
      value: string;
    };

type ContextMenuState =
  | { kind: 'node'; nodeId: string; sx: number; sy: number }
  | { kind: 'edge'; edgeId: string; sx: number; sy: number };

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.5;

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(3))));
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function GraphCanvas({ className }: GraphCanvasProps) {
  const { language } = useI18n();
  const isVi = language === 'vi';

  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const directed = useGraphStore((s) => s.directed);
  const toolMode = useGraphStore((s) => s.toolMode);
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId);
  const selectedEdgeId = useGraphStore((s) => s.selectedEdgeId);
  const zoom = useGraphStore((s) => s.zoom);
  const pan = useGraphStore((s) => s.pan);
  const theme = useGraphStore((s) => s.theme);

  const sourceId = useGraphStore((s) => s.sourceId);
  const sinkId = useGraphStore((s) => s.sinkId);
  const showShortestPathTree = useGraphStore((s) => s.showShortestPathTree);
  const runOutput = useGraphStore((s) => s.runOutput);
  const currentStepIndex = useGraphStore((s) => s.currentStepIndex);
  const selectedFloydPair = useGraphStore((s) => s.selectedFloydPair);
  const selectedKRank = useGraphStore((s) => s.selectedKRank);

  const traceImageUrl = useGraphStore((s) => s.traceImageUrl);
  const traceOpacity = useGraphStore((s) => s.traceOpacity);
  const showTraceImage = useGraphStore((s) => s.showTraceImage);

  const addNode = useGraphStore((s) => s.addNode);
  const moveNode = useGraphStore((s) => s.moveNode);
  const renameNode = useGraphStore((s) => s.renameNode);
  const deleteNode = useGraphStore((s) => s.deleteNode);
  const addEdge = useGraphStore((s) => s.addEdge);
  const updateEdgeWeight = useGraphStore((s) => s.updateEdgeWeight);
  const reverseEdge = useGraphStore((s) => s.reverseEdge);
  const deleteEdge = useGraphStore((s) => s.deleteEdge);
  const toggleNodeDisabled = useGraphStore((s) => s.toggleNodeDisabled);
  const toggleEdgeDisabled = useGraphStore((s) => s.toggleEdgeDisabled);
  const setSourceId = useGraphStore((s) => s.setSourceId);
  const setSinkId = useGraphStore((s) => s.setSinkId);
  const setSelectedNodeId = useGraphStore((s) => s.setSelectedNodeId);
  const setSelectedEdgeId = useGraphStore((s) => s.setSelectedEdgeId);
  const setZoom = useGraphStore((s) => s.setZoom);
  const setPan = useGraphStore((s) => s.setPan);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 900, height: 600 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const [pendingEdgeFrom, setPendingEdgeFrom] = useState<string | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(
    null,
  );

  const [freehandPoints, setFreehandPoints] = useState<StrokePoint[]>([]);
  const freehandActiveRef = useRef(false);
  const freehandPointsRef = useRef<StrokePoint[]>([]);

  const [inlineEditor, setInlineEditor] = useState<InlineEditorState | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [traceNaturalSize, setTraceNaturalSize] = useState<{
    w: number;
    h: number;
  } | null>(null);

  const dragNodeRef = useRef<{
    id: string;
    offsetX: number;
    offsetY: number;
    moved: boolean;
    historyPushed: boolean;
  } | null>(null);

  const panDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
    clearOnClick: boolean;
  } | null>(null);

  // Track container dimensions for clamping popovers and SVG sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Measure natural dimensions of background trace image for 1:1 coordinate scaling
  useEffect(() => {
    if (!traceImageUrl) {
      setTraceNaturalSize(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setTraceNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      }
    };
    img.src = traceImageUrl;
    return () => {
      cancelled = true;
    };
  }, [traceImageUrl]);

  // Clear pending edge when toolMode changes
  useEffect(() => {
    if (toolMode !== 'add-edge') {
      setPendingEdgeFrom(null);
      setCursorWorld(null);
    }
    if (toolMode !== 'freehand') {
      freehandActiveRef.current = false;
      freehandPointsRef.current = [];
      setFreehandPoints([]);
    }
  }, [toolMode]);

  // Spacebar pan + Escape dismissal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isEditableTarget(e.target)) {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === 'Escape') {
        setPendingEdgeFrom(null);
        setContextMenu(null);
        setInlineEditor(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };
    const onBlur = () => setSpacePressed(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Auto-focus inline editor input when opened
  useEffect(() => {
    if (inlineEditor) {
      window.requestAnimationFrame(() => {
        inlineInputRef.current?.focus();
        inlineInputRef.current?.select();
      });
    }
  }, [inlineEditor]);

  // Cursor-centered wheel zoom (non-passive listener)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      const state = useGraphStore.getState();
      const currentZoom = state.zoom;
      const currentPan = state.pan;
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const nextZoom = clampZoom(currentZoom * factor);
      if (Math.abs(nextZoom - currentZoom) < 1e-4) return;

      const wx = (sx - currentPan.x) / currentZoom;
      const wy = (sy - currentPan.y) / currentZoom;
      setZoom(nextZoom);
      setPan({
        x: sx - wx * nextZoom,
        y: sy - wy * nextZoom,
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [setPan, setZoom]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const sx = rect ? clientX - rect.left : clientX;
      const sy = rect ? clientY - rect.top : clientY;
      return {
        sx,
        sy,
        wx: (sx - pan.x) / zoom,
        wy: (sy - pan.y) / zoom,
      };
    },
    [pan.x, pan.y, zoom],
  );

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const edgeGeometries = useMemo(
    () => computeEdgeGeometry(nodes, edges, directed),
    [directed, edges, nodes],
  );

  // Compute semantic algorithm highlighting sets for current step / final output
  const visualState = useMemo(() => {
    const steps = runOutput?.steps ?? [];
    const safeIdx = Math.max(0, Math.min(steps.length - 1, currentStepIndex));
    const currentStep = steps[safeIdx] ?? null;
    const isFinalStep = !runOutput || safeIdx >= steps.length - 1;

    const activeNodes = new Set(currentStep?.activeNodeIds ?? []);
    const settledNodes = new Set(currentStep?.settledNodeIds ?? []);
    const activeEdges = new Set(currentStep?.activeEdgeIds ?? []);
    const optimalEdges = new Set<string>();
    const treeEdges = new Set<string>();
    const minCutEdges = new Set<string>();
    const negCycleNodes = new Set<string>();
    const negCycleEdges = new Set<string>();

    if (runOutput?.algorithm === 'max-flow') {
      for (const eid of currentStep?.highlightEdgeIds ?? []) {
        optimalEdges.add(eid);
      }
      const flows = currentStep?.edgeFlows ?? (isFinalStep ? runOutput.edgeFlows : {});
      for (const [edgeId, f] of Object.entries(flows)) {
        if (f > 0) optimalEdges.add(edgeId);
      }
      if (isFinalStep) {
        for (const eid of runOutput.minCut.cutEdgeIds) {
          minCutEdges.add(eid);
        }
      }
    } else if (
      runOutput?.algorithm === 'dijkstra' ||
      runOutput?.algorithm === 'bellman-ford'
    ) {
      if (!isFinalStep) {
        for (const eid of currentStep?.highlightEdgeIds ?? []) {
          treeEdges.add(eid);
        }
      } else {
        for (const eid of runOutput.pathEdgeIds) optimalEdges.add(eid);
        if (runOutput.algorithm === 'dijkstra' && showShortestPathTree) {
          for (const eid of runOutput.treeEdgeIds) treeEdges.add(eid);
        }
        if (runOutput.algorithm === 'bellman-ford' && runOutput.hasNegativeCycle) {
          for (const nid of runOutput.negativeCycleNodeIds) negCycleNodes.add(nid);
          for (const eid of runOutput.negativeCycleEdgeIds) negCycleEdges.add(eid);
        }
      }
    } else if (runOutput && isFinalStep) {
      if (runOutput.algorithm === 'k-shortest-paths') {
        const chosen =
          runOutput.paths.find((p) => p.rank === selectedKRank) ??
          runOutput.paths[0];
        if (chosen) {
          for (const eid of chosen.edgeIds) optimalEdges.add(eid);
        }
      } else if (runOutput.algorithm === 'kruskal' || runOutput.algorithm === 'prim') {
        for (const eid of runOutput.selectedEdgeIds) optimalEdges.add(eid);
      } else if (runOutput.algorithm === 'floyd-warshall') {
        if (runOutput.hasNegativeCycle) {
          for (const nid of runOutput.negativeCycleNodeIds) negCycleNodes.add(nid);
        }
        if (selectedFloydPair) {
          const floydPath = reconstructFloydPath(
            runOutput,
            selectedFloydPair.from,
            selectedFloydPair.to,
          );
          if (floydPath.reachable && floydPath.nodeIds.length > 1) {
            for (let i = 0; i < floydPath.nodeIds.length - 1; i++) {
              const u = floydPath.nodeIds[i];
              const v = floydPath.nodeIds[i + 1];
              let bestEdge: GraphEdge | null = null;
              for (const edge of edges) {
                if (edge.disabled) continue;
                const matchForward = edge.source === u && edge.target === v;
                const matchReverse = !directed && edge.source === v && edge.target === u;
                if (matchForward || matchReverse) {
                  if (!bestEdge || edge.weight < bestEdge.weight) {
                    bestEdge = edge;
                  }
                }
              }
              if (bestEdge) optimalEdges.add(bestEdge.id);
            }
          }
        }
      }
    } else if (runOutput && !isFinalStep) {
      for (const eid of currentStep?.highlightEdgeIds ?? []) {
        optimalEdges.add(eid);
      }
    }

    return {
      currentStep,
      isFinalStep,
      activeNodes,
      settledNodes,
      activeEdges,
      optimalEdges,
      treeEdges,
      minCutEdges,
      negCycleNodes,
      negCycleEdges,
    };
  }, [
    currentStepIndex,
    directed,
    edges,
    runOutput,
    selectedFloydPair,
    selectedKRank,
    showShortestPathTree,
  ]);

  const commitInlineEditor = useCallback(() => {
    if (!inlineEditor) return;
    const trimmed = inlineEditor.value.trim();

    if (inlineEditor.kind === 'edit-node') {
      if (trimmed) {
        renameNode(inlineEditor.nodeId, trimmed);
      }
      setInlineEditor(null);
      return;
    }

    const parsed = Number(trimmed);
    if (!trimmed || !Number.isFinite(parsed)) {
      toast.error(isVi ? 'Trọng số phải là số hợp lệ' : 'Weight must be a valid number');
      return;
    }

    if (inlineEditor.kind === 'new-edge') {
      addEdge(inlineEditor.fromId, inlineEditor.toId, parsed);
      setPendingEdgeFrom(null);
      setCursorWorld(null);
    } else if (inlineEditor.kind === 'edit-edge') {
      updateEdgeWeight(inlineEditor.edgeId, parsed);
    }
    setInlineEditor(null);
  }, [addEdge, inlineEditor, isVi, renameNode, updateEdgeWeight]);

  const openEdgeWeightEditor = useCallback(
    (edge: GraphEdge) => {
      const geom = edgeGeometries.get(edge.id);
      const u = nodeMap.get(edge.source);
      const v = nodeMap.get(edge.target);
      const worldX = geom ? geom.labelX : u && v ? (u.x + v.x) / 2 : 300;
      const worldY = geom ? geom.labelY : u && v ? (u.y + v.y) / 2 : 200;
      setInlineEditor({
        kind: 'edit-edge',
        edgeId: edge.id,
        worldX,
        worldY,
        value: String(edge.weight),
      });
    },
    [edgeGeometries, nodeMap],
  );

  const openNodeLabelEditor = useCallback((node: GraphNode) => {
    setInlineEditor({
      kind: 'edit-node',
      nodeId: node.id,
      worldX: node.x,
      worldY: node.y,
      value: node.label,
    });
  }, []);

  const handleBackgroundPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    setContextMenu(null);

    // Middle mouse or Space+drag pans anywhere
    if (e.button === 1 || (e.button === 0 && spacePressed)) {
      e.preventDefault();
      panDragRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        moved: false,
        clearOnClick: false,
      };
      setIsPanning(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0) return;

    const { wx, wy } = screenToWorld(e.clientX, e.clientY);

    if (toolMode === 'freehand') {
      freehandActiveRef.current = true;
      const pts = [{ x: wx, y: wy }];
      freehandPointsRef.current = pts;
      setFreehandPoints(pts);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // Only treat direct clicks on the SVG/grid background for background actions
    const target = e.target as Element | null;
    const isBackground =
      target === svgRef.current || target?.getAttribute('data-canvas-bg') === 'true';
    if (!isBackground) return;

    if (toolMode === 'add-node') {
      const created = addNode(wx, wy);
      toast.success(
        isVi ? `Đã thêm đỉnh ${created.label}` : `Added vertex ${created.label}`,
      );
      return;
    }

    if (toolMode === 'add-edge') {
      setPendingEdgeFrom(null);
      setCursorWorld(null);
      return;
    }

    if (toolMode === 'select') {
      panDragRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        moved: false,
        clearOnClick: true,
      };
      setIsPanning(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const { wx, wy } = screenToWorld(e.clientX, e.clientY);

    if (toolMode === 'add-edge' && pendingEdgeFrom) {
      setCursorWorld({ x: wx, y: wy });
    }

    if (freehandActiveRef.current) {
      const pts = freehandPointsRef.current;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(wx - last.x, wy - last.y) >= 2) {
        const next = [...pts, { x: wx, y: wy }];
        freehandPointsRef.current = next;
        setFreehandPoints(next);
      }
      return;
    }

    if (dragNodeRef.current) {
      const drag = dragNodeRef.current;
      const targetX = wx - drag.offsetX;
      const targetY = wy - drag.offsetY;
      if (!drag.moved) {
        const node = nodeMap.get(drag.id);
        if (node && Math.hypot(targetX - node.x, targetY - node.y) >= 2) {
          drag.moved = true;
          moveNode(drag.id, targetX, targetY, !drag.historyPushed);
          drag.historyPushed = true;
        }
      } else {
        moveNode(drag.id, targetX, targetY, false);
      }
      return;
    }

    if (panDragRef.current) {
      const pDrag = panDragRef.current;
      const dx = e.clientX - pDrag.startClientX;
      const dy = e.clientY - pDrag.startClientY;
      if (Math.hypot(dx, dy) > 2) {
        pDrag.moved = true;
      }
      setPan({
        x: pDrag.startPanX + dx,
        y: pDrag.startPanY + dy,
      });
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (freehandActiveRef.current) {
      freehandActiveRef.current = false;
      const pts = freehandPointsRef.current;
      freehandPointsRef.current = [];
      setFreehandPoints([]);

      const action = classifyFreehandStroke(
        pts,
        nodes.map((n) => {
          const { rx, ry } = getNodeSize(n.label);
          return { id: n.id, x: n.x, y: n.y, radius: Math.max(rx, ry) };
        }),
        zoom,
      );

      if (action.kind === 'node') {
        const created = addNode(action.x, action.y);
        toast.success(
          isVi
            ? `Nhận diện nét tròn → Đã tạo đỉnh ${created.label}`
            : `Detected circle stroke → Created vertex ${created.label}`,
        );
      } else if (action.kind === 'edge') {
        const u = nodeMap.get(action.fromId);
        const v = nodeMap.get(action.toId);
        const created = addEdge(action.fromId, action.toId, 1);
        toast.success(
          isVi
            ? `Nhận diện nét nối → Đã tạo cung ${u?.label ?? action.fromId} → ${v?.label ?? action.toId} (nhập trọng số)`
            : `Detected edge stroke → Added ${u?.label ?? action.fromId} → ${v?.label ?? action.toId}`,
        );
        if (u && v) {
          setInlineEditor({
            kind: 'edit-edge',
            edgeId: created.id,
            worldX: (u.x + v.x) / 2,
            worldY: (u.y + v.y) / 2,
            value: '1',
          });
        }
      } else if (pts.length > 6) {
        toast.info(
          isVi
            ? 'Nét vẽ chưa khớp hình tròn hoặc đường nối giữa 2 đỉnh'
            : 'Stroke did not match a circle node or an edge between 2 nodes',
        );
      }
      return;
    }

    if (dragNodeRef.current) {
      const drag = dragNodeRef.current;
      dragNodeRef.current = null;
      if (!drag.moved) {
        setSelectedNodeId(drag.id);
      }
      return;
    }

    if (panDragRef.current) {
      const pDrag = panDragRef.current;
      panDragRef.current = null;
      setIsPanning(false);
      if (!pDrag.moved && pDrag.clearOnClick) {
        setSelectedNodeId(null);
        setSelectedEdgeId(null);
        setInlineEditor(null);
      }
    }
  };

  const handleNodePointerDown = (
    e: React.PointerEvent<SVGGElement>,
    node: GraphNode,
  ) => {
    if (e.button === 1 || spacePressed || toolMode === 'freehand') {
      return;
    }
    e.stopPropagation();
    setContextMenu(null);

    if (e.button !== 0) return;

    if (toolMode === 'delete') {
      deleteNode(node.id);
      toast.success(isVi ? `Đã xóa đỉnh ${node.label}` : `Deleted vertex ${node.label}`);
      return;
    }

    if (toolMode === 'add-edge') {
      if (!pendingEdgeFrom) {
        setPendingEdgeFrom(node.id);
        setCursorWorld({ x: node.x, y: node.y });
      } else if (pendingEdgeFrom === node.id) {
        // Clicking same node cancels or starts fresh
        setPendingEdgeFrom(null);
        setCursorWorld(null);
      } else {
        const fromNode = nodeMap.get(pendingEdgeFrom);
        const mx = fromNode ? (fromNode.x + node.x) / 2 : node.x;
        const my = fromNode ? (fromNode.y + node.y) / 2 : node.y;
        setInlineEditor({
          kind: 'new-edge',
          fromId: pendingEdgeFrom,
          toId: node.id,
          worldX: mx,
          worldY: my,
          value: '1',
        });
        setPendingEdgeFrom(null);
        setCursorWorld(null);
      }
      return;
    }

    if (toolMode === 'select') {
      const { wx, wy } = screenToWorld(e.clientX, e.clientY);
      dragNodeRef.current = {
        id: node.id,
        offsetX: wx - node.x,
        offsetY: wy - node.y,
        moved: false,
        historyPushed: false,
      };
      svgRef.current?.setPointerCapture(e.pointerId);
    }
  };

  const handleEdgePointerDown = (
    e: React.PointerEvent<SVGGElement>,
    edge: GraphEdge,
  ) => {
    if (e.button === 1 || spacePressed || toolMode === 'freehand') {
      return;
    }
    e.stopPropagation();
    setContextMenu(null);

    if (e.button !== 0) return;

    if (toolMode === 'delete') {
      deleteEdge(edge.id);
      toast.success(isVi ? 'Đã xóa cung' : 'Deleted edge');
      return;
    }

    if (toolMode === 'select') {
      setSelectedEdgeId(edge.id);
    }
  };

  const handleNodeContextMenu = (
    e: React.MouseEvent<SVGGElement>,
    node: GraphNode,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    const sx = rect ? e.clientX - rect.left : e.clientX;
    const sy = rect ? e.clientY - rect.top : e.clientY;
    setSelectedNodeId(node.id);
    setContextMenu({ kind: 'node', nodeId: node.id, sx, sy });
  };

  const handleEdgeContextMenu = (
    e: React.MouseEvent<SVGGElement>,
    edge: GraphEdge,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    const sx = rect ? e.clientX - rect.left : e.clientX;
    const sy = rect ? e.clientY - rect.top : e.clientY;
    setSelectedEdgeId(edge.id);
    setContextMenu({ kind: 'edge', edgeId: edge.id, sx, sy });
  };

  // Compute live rubber-band arrow geometry in add-edge mode
  const rubberBand = useMemo(() => {
    if (toolMode !== 'add-edge' || !pendingEdgeFrom || !cursorWorld) return null;
    const fromNode = nodeMap.get(pendingEdgeFrom);
    if (!fromNode) return null;
    const dx = cursorWorld.x - fromNode.x;
    const dy = cursorWorld.y - fromNode.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-3) return null;
    const ux = dx / dist;
    const uy = dy / dist;
    const fromSize = getNodeSize(fromNode.label);
    const startPt = getNodePerimeterPoint(fromNode, fromSize, { x: ux, y: uy }, 0);
    const perimeterDist = Math.hypot(startPt.x - fromNode.x, startPt.y - fromNode.y);
    if (dist < perimeterDist + 4) return null;
    return {
      x1: startPt.x,
      y1: startPt.y,
      x2: cursorWorld.x,
      y2: cursorWorld.y,
    };
  }, [cursorWorld, nodeMap, pendingEdgeFrom, toolMode]);

  const freehandPolyline = useMemo(() => {
    if (freehandPoints.length < 2) return '';
    return freehandPoints
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
  }, [freehandPoints]);

  // Scale trace image to match GraphCanvas world coords (same formula as ImageRecognitionDialog import)
  const traceImageBox = useMemo(() => {
    if (!showTraceImage || !traceImageUrl || !traceNaturalSize) return null;
    const maxSide = Math.max(traceNaturalSize.w, traceNaturalSize.h);
    const scale = Math.min(1, 860 / Math.max(1, maxSide));
    return {
      width: traceNaturalSize.w * scale,
      height: traceNaturalSize.h * scale,
    };
  }, [showTraceImage, traceImageUrl, traceNaturalSize]);

  const cursorClass = spacePressed || isPanning
    ? 'cursor-grabbing'
    : toolMode === 'add-node' || toolMode === 'freehand'
      ? 'cursor-crosshair'
      : toolMode === 'delete'
        ? 'cursor-not-allowed'
        : 'cursor-default';

  const isDark = theme === 'dark';
  const defaultEdgeColor = isDark ? '#94a3b8' : '#64748b';
  const pillBg = isDark ? '#0f172a' : '#ffffff';
  const pillBorder = isDark ? '#334155' : '#cbd5e1';

  const contextNode =
    contextMenu?.kind === 'node' ? nodeMap.get(contextMenu.nodeId) : undefined;
  const contextEdge =
    contextMenu?.kind === 'edge'
      ? edges.find((ed) => ed.id === contextMenu.edgeId)
      : undefined;

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative h-full w-full overflow-hidden bg-background select-none',
        cursorClass,
        className,
      )}
    >
      <svg
        ref={svgRef}
        id="ktrqd-graph-svg"
        className="h-full w-full touch-none"
        onPointerDown={handleBackgroundPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onContextMenu={(e) => {
          e.preventDefault();
          setContextMenu(null);
        }}
      >
        <defs>
          <style>{`
            @keyframes ktrqd-dash-flow {
              to { stroke-dashoffset: -28; }
            }
            .ktrqd-flow-anim {
              animation: ktrqd-dash-flow 0.9s linear infinite;
            }
          `}</style>

          {/* 20px World-aligned Dot Grid Pattern */}
          <pattern
            id="ktrqd-dot-grid"
            width={20}
            height={20}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${pan.x - 10 * zoom}, ${pan.y - 10 * zoom}) scale(${zoom})`}
          >
            <circle
              cx={10}
              cy={10}
              r={Math.max(0.7, Math.min(1.5, 1.15 / zoom))}
              fill={isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(100, 116, 139, 0.24)'}
            />
          </pattern>

          {/* Crisp userSpaceOnUse Arrowheads */}
          {[
            { id: 'arrow-default', color: defaultEdgeColor },
            { id: 'arrow-selected', color: '#2563eb' },
            { id: 'arrow-optimal', color: '#10b981' },
            { id: 'arrow-tree', color: '#14b8a6' },
            { id: 'arrow-active', color: '#f59e0b' },
            { id: 'arrow-mincut', color: '#d946ef' },
            { id: 'arrow-negcycle', color: '#ef4444' },
            { id: 'arrow-disabled', color: isDark ? '#475569' : '#94a3b8' },
            { id: 'arrow-preview', color: '#3b82f6' },
          ].map((m) => (
            <marker
              key={m.id}
              id={m.id}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="10"
              markerHeight="10"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M 0 1.2 L 10 5 L 0 8.8 L 2.2 5 z" fill={m.color} />
            </marker>
          ))}
        </defs>

        {/* Dot-grid background */}
        <rect
          data-canvas-bg="true"
          x={0}
          y={0}
          width="100%"
          height="100%"
          fill="url(#ktrqd-dot-grid)"
        />

        {/* World Space Layer */}
        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* Trace Image Layer */}
          {traceImageBox && traceImageUrl && (
            <image
              href={traceImageUrl}
              x={0}
              y={0}
              width={traceImageBox.width}
              height={traceImageBox.height}
              opacity={traceOpacity}
              preserveAspectRatio="none"
              pointerEvents="none"
            />
          )}

          {/* Edges Layer */}
          <g>
            {edges.map((edge) => {
              const geom = edgeGeometries.get(edge.id);
              if (!geom) return null;

              const isSelected = selectedEdgeId === edge.id;
              const isDisabled = Boolean(
                edge.disabled ||
                  nodeMap.get(edge.source)?.disabled ||
                  nodeMap.get(edge.target)?.disabled,
              );
              const isMinCut = !isDisabled && visualState.minCutEdges.has(edge.id);
              const isActive = !isDisabled && visualState.activeEdges.has(edge.id);
              const isNegCycle =
                !isDisabled && visualState.negCycleEdges.has(edge.id);
              const isOptimal = !isDisabled && visualState.optimalEdges.has(edge.id);
              const isTree =
                !isDisabled && !isOptimal && visualState.treeEdges.has(edge.id);

              let stroke = defaultEdgeColor;
              let markerId = 'arrow-default';
              let strokeWidth = 2;

              if (isDisabled) {
                stroke = isDark ? '#475569' : '#94a3b8';
                markerId = 'arrow-disabled';
                strokeWidth = 1.75;
              } else if (isMinCut) {
                stroke = '#d946ef';
                markerId = 'arrow-mincut';
                strokeWidth = 3.2;
              } else if (isNegCycle) {
                stroke = '#ef4444';
                markerId = 'arrow-negcycle';
                strokeWidth = 3.2;
              } else if (isActive) {
                stroke = '#f59e0b';
                markerId = 'arrow-active';
                strokeWidth = 3.2;
              } else if (isOptimal) {
                stroke = '#10b981';
                markerId = 'arrow-optimal';
                strokeWidth = 3.2;
              } else if (isTree) {
                stroke = '#14b8a6';
                markerId = 'arrow-tree';
                strokeWidth = 2.5;
              } else if (isSelected) {
                stroke = '#2563eb';
                markerId = 'arrow-selected';
                strokeWidth = 2.8;
              }

              // Label text: w normally, or flow / capacity when Max Flow is active
              let labelText = formatWeight(edge.weight);
              if (runOutput?.algorithm === 'max-flow') {
                const flow =
                  visualState.currentStep?.edgeFlows?.[edge.id] ??
                  (visualState.isFinalStep ? runOutput.edgeFlows[edge.id] ?? 0 : 0);
                const cap =
                  runOutput.edgeCapacities[edge.id] ??
                  edge.capacity ??
                  edge.weight;
                labelText = `${formatWeight(flow)} / ${formatWeight(cap)}`;
              }

              const pillWidth = Math.max(26, labelText.length * 7.5 + 14);
              const pillHeight = 20;

              return (
                <g
                  key={edge.id}
                  onPointerDown={(e) => handleEdgePointerDown(e, edge)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    openEdgeWeightEditor(edge);
                  }}
                  onContextMenu={(e) => handleEdgeContextMenu(e, edge)}
                  className={cn(
                    'transition-opacity',
                    toolMode === 'delete'
                      ? 'cursor-pointer'
                      : toolMode === 'select'
                        ? 'cursor-pointer'
                        : '',
                  )}
                  style={{ opacity: isDisabled ? 0.35 : 1 }}
                >
                  {/* Invisible wide hit target for easy clicking */}
                  <path
                    d={geom.pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                  />

                  {/* Selection outer halo */}
                  {isSelected && !isDisabled && (
                    <path
                      d={geom.pathD}
                      fill="none"
                      stroke="rgba(37, 99, 235, 0.25)"
                      strokeWidth={9}
                      strokeLinecap="round"
                    />
                  )}

                  {/* Emerald glow underneath saturated Min-Cut edge */}
                  {isMinCut && isOptimal && (
                    <path
                      d={geom.pathD}
                      fill="none"
                      stroke="rgba(16, 185, 129, 0.35)"
                      strokeWidth={7}
                      strokeLinecap="round"
                    />
                  )}

                  {/* Main edge stroke */}
                  <path
                    d={geom.pathD}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={
                      isDisabled
                        ? '5 4'
                        : isMinCut
                          ? '7 4'
                          : undefined
                    }
                    markerEnd={directed ? `url(#${markerId})` : undefined}
                  />

                  {/* Animated dash flow overlay on optimal / active flow edges */}
                  {isOptimal && !isMinCut && !isDisabled && (
                    <path
                      d={geom.pathD}
                      fill="none"
                      stroke={isDark ? '#a7f3d0' : '#d1fae5'}
                      strokeWidth={2}
                      strokeDasharray="6 8"
                      strokeLinecap="round"
                      className="ktrqd-flow-anim"
                      pointerEvents="none"
                    />
                  )}

                  {/* Crisp rounded pill label */}
                  <g
                    transform={`translate(${geom.labelX.toFixed(1)}, ${geom.labelY.toFixed(1)})`}
                  >
                    <rect
                      x={-pillWidth / 2}
                      y={-pillHeight / 2}
                      width={pillWidth}
                      height={pillHeight}
                      rx={10}
                      fill={
                        isMinCut
                          ? isDark
                            ? '#3b0764'
                            : '#fdf4ff'
                          : isOptimal
                            ? isDark
                              ? '#064e3b'
                              : '#ecfdf5'
                            : isActive
                              ? isDark
                                ? '#451a03'
                                : '#fffbeb'
                              : pillBg
                      }
                      stroke={
                        isSelected
                          ? '#2563eb'
                          : isMinCut
                            ? '#d946ef'
                            : isActive
                              ? '#f59e0b'
                              : isOptimal
                                ? '#10b981'
                                : pillBorder
                      }
                      strokeWidth={isSelected || isMinCut || isOptimal ? 1.5 : 1}
                    />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fontSize={11.5}
                      fontWeight={600}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      fill={
                        isMinCut
                          ? isDark
                            ? '#f5d0fe'
                            : '#a21caf'
                          : isOptimal
                            ? isDark
                              ? '#6ee7b7'
                              : '#047857'
                            : isActive
                              ? isDark
                                ? '#fcd34d'
                                : '#b45309'
                              : isDark
                                ? '#e2e8f0'
                                : '#1e293b'
                      }
                    >
                      {labelText}
                    </text>
                  </g>

                  {/* Disabled lock indicator on edge */}
                  {isDisabled && (
                    <g
                      transform={`translate(${(geom.labelX + pillWidth / 2 - 2).toFixed(1)}, ${(geom.labelY - pillHeight / 2).toFixed(1)})`}
                    >
                      <circle r={6} fill="#ef4444" />
                      <line
                        x1={-3}
                        y1={0}
                        x2={3}
                        y2={0}
                        stroke="#ffffff"
                        strokeWidth={1.6}
                      />
                    </g>
                  )}
                </g>
              );
            })}
          </g>

          {/* Rubber-band arrow in add-edge mode */}
          {rubberBand && (
            <line
              x1={rubberBand.x1}
              y1={rubberBand.y1}
              x2={rubberBand.x2}
              y2={rubberBand.y2}
              stroke="#3b82f6"
              strokeWidth={2.5}
              strokeDasharray="6 4"
              markerEnd={directed ? 'url(#arrow-preview)' : undefined}
              pointerEvents="none"
            />
          )}

          {/* Freehand live ink preview */}
          {freehandPolyline && (
            <polyline
              points={freehandPolyline}
              fill="none"
              stroke="#2563eb"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeOpacity={0.85}
              pointerEvents="none"
            />
          )}

          {/* Nodes Layer */}
          <g>
            {nodes.map((node) => {
              const isSource = node.id === sourceId;
              const isSink = node.id === sinkId;
              const isSelected = selectedNodeId === node.id;
              const isPendingEdgeSource = pendingEdgeFrom === node.id;
              const isDisabled = Boolean(node.disabled);
              const isActive = !isDisabled && visualState.activeNodes.has(node.id);
              const isSettled = !isDisabled && visualState.settledNodes.has(node.id);
              const isNegCycle =
                !isDisabled && visualState.negCycleNodes.has(node.id);

              let fill = isDark ? '#1e293b' : '#ffffff';
              let stroke = isDark ? '#64748b' : '#334155';
              let textColor = isDark ? '#f8fafc' : '#0f172a';
              let strokeWidth = 2.2;

              if (isDisabled) {
                fill = isDark ? '#0f172a' : '#f1f5f9';
                stroke = '#94a3b8';
                textColor = '#64748b';
              } else if (isNegCycle) {
                fill = isDark ? '#450a0a' : '#fef2f2';
                stroke = '#ef4444';
                strokeWidth = 3;
              } else if (isSource) {
                fill = isDark ? '#083344' : '#ecfeff';
                stroke = '#06b6d4';
                strokeWidth = 2.8;
              } else if (isSink) {
                fill = isDark ? '#450a0a' : '#fef2f2';
                stroke = '#ef4444';
                strokeWidth = 2.8;
              } else if (isActive) {
                fill = isDark ? '#451a03' : '#fffbeb';
                stroke = '#f59e0b';
                strokeWidth = 3;
              } else if (isSettled) {
                fill = isDark ? '#1e1b4b' : '#eef2ff';
                stroke = '#6366f1';
                strokeWidth = 2.6;
              }

              // Dijkstra / Bellman-Ford live distance pill under node
              const distVal = visualState.currentStep?.distances?.[node.id];
              const showDistBadge =
                !isDisabled &&
                distVal !== undefined &&
                (runOutput?.algorithm === 'dijkstra' ||
                  runOutput?.algorithm === 'bellman-ford');

              const { rx, ry, isCircle } = getNodeSize(node.label);
              const trimmedLabel = node.label.trim();
              const displayLabel =
                trimmedLabel.length > 15
                  ? `${trimmedLabel.slice(0, 14)}…`
                  : node.label;
              const distText =
                showDistBadge && distVal !== undefined
                  ? `d=${Number.isFinite(distVal) ? formatWeight(distVal) : '∞'}`
                  : '';
              const distPillWidth = Math.max(44, distText.length * 6.4 + 12);

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  onPointerDown={(e) => handleNodePointerDown(e, node)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    openNodeLabelEditor(node);
                  }}
                  onContextMenu={(e) => handleNodeContextMenu(e, node)}
                  className={cn(
                    toolMode === 'select'
                      ? 'cursor-grab active:cursor-grabbing'
                      : 'cursor-pointer',
                  )}
                  style={{ opacity: isDisabled ? 0.35 : 1 }}
                >
                  <title>{node.label}</title>

                  {/* Active exploring halo */}
                  {isActive &&
                    (isCircle ? (
                      <circle
                        r={CIRCLE_RADIUS + 6}
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth={2.5}
                        strokeOpacity={0.55}
                      />
                    ) : (
                      <rect
                        x={-(rx + 6)}
                        y={-(ry + 6)}
                        width={(rx + 6) * 2}
                        height={(ry + 6) * 2}
                        rx={ry + 6}
                        ry={ry + 6}
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth={2.5}
                        strokeOpacity={0.55}
                      />
                    ))}

                  {/* Selected / Pending Edge Halo */}
                  {(isSelected || isPendingEdgeSource) &&
                    !isDisabled &&
                    (isCircle ? (
                      <circle
                        r={CIRCLE_RADIUS + 5}
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth={2.5}
                        strokeDasharray={isPendingEdgeSource ? '4 3' : undefined}
                      />
                    ) : (
                      <rect
                        x={-(rx + 5)}
                        y={-(ry + 5)}
                        width={(rx + 5) * 2}
                        height={(ry + 5) * 2}
                        rx={ry + 5}
                        ry={ry + 5}
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth={2.5}
                        strokeDasharray={isPendingEdgeSource ? '4 3' : undefined}
                      />
                    ))}

                  {/* Main Vertex Shape (Circle for <=3 chars, Pill/Capsule for multi-char) */}
                  {isCircle ? (
                    <circle
                      r={CIRCLE_RADIUS}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeDasharray={isDisabled ? '5 4' : undefined}
                    />
                  ) : (
                    <rect
                      x={-rx}
                      y={-ry}
                      width={rx * 2}
                      height={ry * 2}
                      rx={ry}
                      ry={ry}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeDasharray={isDisabled ? '5 4' : undefined}
                    />
                  )}

                  {/* Vertex Label */}
                  <text
                    x={0}
                    y={isCircle ? 4.5 : 4}
                    textAnchor="middle"
                    fontSize={
                      isCircle
                        ? 13
                        : trimmedLabel.length > 10
                          ? 11
                          : 12
                    }
                    fontWeight={700}
                    fontFamily="system-ui, -apple-system, sans-serif"
                    fill={textColor}
                    pointerEvents="none"
                  >
                    {displayLabel}
                  </text>

                  {/* Source S micro-badge */}
                  {isSource && (
                    <g transform={`translate(${rx - 4}, ${-ry + 2})`}>
                      <circle r={8.5} fill="#06b6d4" stroke={pillBg} strokeWidth={1.5} />
                      <text
                        x={0}
                        y={3.2}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight={800}
                        fill="#ffffff"
                      >
                        S
                      </text>
                    </g>
                  )}

                  {/* Sink Z micro-badge */}
                  {isSink && (
                    <g
                      transform={`translate(${
                        isSource ? -(rx - 4) : rx - 4
                      }, ${-ry + 2})`}
                    >
                      <circle r={8.5} fill="#ef4444" stroke={pillBg} strokeWidth={1.5} />
                      <text
                        x={0}
                        y={3.2}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight={800}
                        fill="#ffffff"
                      >
                        Z
                      </text>
                    </g>
                  )}

                  {/* Disabled What-If block badge */}
                  {isDisabled && (
                    <g transform={`translate(${-rx + 4}, ${ry - 4})`}>
                      <circle r={8} fill="#ef4444" stroke={pillBg} strokeWidth={1.5} />
                      <line
                        x1={-3.5}
                        y1={-3.5}
                        x2={3.5}
                        y2={3.5}
                        stroke="#ffffff"
                        strokeWidth={1.8}
                      />
                    </g>
                  )}

                  {/* Live distance label badge */}
                  {showDistBadge && (
                    <g transform={`translate(0, ${ry + 14})`}>
                      <rect
                        x={-distPillWidth / 2}
                        y={-9}
                        width={distPillWidth}
                        height={16}
                        rx={8}
                        fill={isDark ? '#0f172a' : '#f8fafc'}
                        stroke={isSettled ? '#6366f1' : pillBorder}
                        strokeWidth={1}
                      />
                      <text
                        x={0}
                        y={2.5}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight={600}
                        fontFamily="ui-monospace, monospace"
                        fill={isDark ? '#cbd5e1' : '#334155'}
                      >
                        {distText}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      {/* Inline Weight / Label Edit Popover */}
      {inlineEditor && (
        <div
          className="absolute z-30 flex items-center gap-1.5 rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-lg"
          style={{
            left: Math.max(
              12,
              Math.min(viewportSize.width - 190, pan.x + inlineEditor.worldX * zoom - 80),
            ),
            top: Math.max(
              12,
              Math.min(viewportSize.height - 56, pan.y + inlineEditor.worldY * zoom - 22),
            ),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="px-1 text-xs font-medium text-muted-foreground">
            {inlineEditor.kind === 'edit-node'
              ? isVi
                ? 'Nhãn'
                : 'Label'
              : isVi
                ? 'Trọng số'
                : 'Weight'}
          </span>
          <Input
            ref={inlineInputRef}
            value={inlineEditor.value}
            onChange={(e) =>
              setInlineEditor((prev) =>
                prev ? { ...prev, value: e.target.value } : null,
              )
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitInlineEditor();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setInlineEditor(null);
                setPendingEdgeFrom(null);
              }
            }}
            className="h-7 w-20 px-2 font-mono text-xs"
          />
          <Button
            type="button"
            size="xs"
            onClick={commitInlineEditor}
          >
            OK
          </Button>
        </div>
      )}

      {/* Right-Click Context Menu */}
      {contextMenu && (contextNode || contextEdge) && (
        <div
          className="absolute z-40 min-w-[196px] rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg"
          style={{
            left: Math.max(8, Math.min(viewportSize.width - 210, contextMenu.sx)),
            top: Math.max(8, Math.min(viewportSize.height - 220, contextMenu.sy)),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {contextNode && (
            <div className="flex flex-col gap-0.5 text-xs">
              <div className="px-2 py-1 font-semibold text-muted-foreground">
                {isVi ? `Đỉnh ${contextNode.label}` : `Vertex ${contextNode.label}`}
              </div>
              <button
                type="button"
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent"
                onClick={() => {
                  setSourceId(contextNode.id);
                  setContextMenu(null);
                }}
              >
                <Play className="size-3.5 text-cyan-500" />
                <span>{isVi ? 'Đặt làm Nguồn' : 'Set as Source (S)'}</span>
              </button>
              <button
                type="button"
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent"
                onClick={() => {
                  setSinkId(contextNode.id);
                  setContextMenu(null);
                }}
              >
                <Flag className="size-3.5 text-rose-500" />
                <span>{isVi ? 'Đặt làm Đích' : 'Set as Sink (Z)'}</span>
              </button>
              <button
                type="button"
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent"
                onClick={() => {
                  toggleNodeDisabled(contextNode.id);
                  setContextMenu(null);
                }}
              >
                {contextNode.disabled ? (
                  <Unlock className="size-3.5 text-emerald-500" />
                ) : (
                  <Lock className="size-3.5 text-amber-500" />
                )}
                <span>
                  {contextNode.disabled
                    ? isVi
                      ? 'Mở khóa What-If'
                      : 'Enable (What-If)'
                    : isVi
                      ? 'Tạm khóa What-If'
                      : 'Disable (What-If)'}
                </span>
              </button>
              <button
                type="button"
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent"
                onClick={() => {
                  openNodeLabelEditor(contextNode);
                  setContextMenu(null);
                }}
              >
                <Pencil className="size-3.5" />
                <span>{isVi ? 'Đổi nhãn' : 'Rename'}</span>
              </button>
              <div className="my-0.5 h-px bg-border" />
              <button
                type="button"
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left text-destructive hover:bg-destructive/10"
                onClick={() => {
                  deleteNode(contextNode.id);
                  setContextMenu(null);
                }}
              >
                <Trash2 className="size-3.5" />
                <span>{isVi ? 'Xóa' : 'Delete'}</span>
              </button>
            </div>
          )}

          {contextEdge && (
            <div className="flex flex-col gap-0.5 text-xs">
              <div className="px-2 py-1 font-semibold text-muted-foreground">
                {nodeMap.get(contextEdge.source)?.label ?? contextEdge.source} →{' '}
                {nodeMap.get(contextEdge.target)?.label ?? contextEdge.target}
              </div>
              <button
                type="button"
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent"
                onClick={() => {
                  openEdgeWeightEditor(contextEdge);
                  setContextMenu(null);
                }}
              >
                <Pencil className="size-3.5" />
                <span>{isVi ? 'Đổi trọng số' : 'Edit Weight'}</span>
              </button>
              <button
                type="button"
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent"
                onClick={() => {
                  reverseEdge(contextEdge.id);
                  setContextMenu(null);
                }}
              >
                <ArrowLeftRight className="size-3.5 text-primary" />
                <span>{isVi ? 'Đảo chiều cung' : 'Reverse Direction'}</span>
              </button>
              <button
                type="button"
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent"
                onClick={() => {
                  toggleEdgeDisabled(contextEdge.id);
                  setContextMenu(null);
                }}
              >
                {contextEdge.disabled ? (
                  <Unlock className="size-3.5 text-emerald-500" />
                ) : (
                  <Lock className="size-3.5 text-amber-500" />
                )}
                <span>
                  {contextEdge.disabled
                    ? isVi
                      ? 'Mở khóa What-If'
                      : 'Enable (What-If)'
                    : isVi
                      ? 'Tạm khóa What-If'
                      : 'Disable (What-If)'}
                </span>
              </button>
              <div className="my-0.5 h-px bg-border" />
              <button
                type="button"
                className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left text-destructive hover:bg-destructive/10"
                onClick={() => {
                  deleteEdge(contextEdge.id);
                  setContextMenu(null);
                }}
              >
                <Trash2 className="size-3.5" />
                <span>{isVi ? 'Xóa' : 'Delete'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Helper hint pill when awaiting second node in add-edge mode */}
      {toolMode === 'add-edge' && pendingEdgeFrom && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full border bg-popover/95 px-3 py-1 text-xs font-medium text-popover-foreground shadow-sm backdrop-blur">
          {isVi
            ? `Đang nối từ đỉnh ${nodeMap.get(pendingEdgeFrom)?.label ?? pendingEdgeFrom} — nhấp đỉnh đích (Esc để hủy)`
            : `Connecting from ${nodeMap.get(pendingEdgeFrom)?.label ?? pendingEdgeFrom} — click target vertex (Esc to cancel)`}
        </div>
      )}
    </div>
  );
}
