import { formatWeight, getActiveGraph, nodeLabel } from './utils';
import type {
  AlgorithmStep,
  GraphData,
  MaxFlowAugmentStep,
  MaxFlowResidualEdgeUse,
  MaxFlowResult,
} from './types';

interface ResidualArc {
  to: string;
  from: string;
  cap: number;
  flow: number;
  twinIndex: number;
  origEdgeId: string;
  isBackward: boolean;
}

/**
 * Runs Edmonds-Karp (Ford-Fulkerson with BFS shortest augmenting paths) from `sourceId` to `sinkId`.
 * Tracks each original edge ID independently (handling parallel & opposite edges like 2->4 & 4->2)
 * and computes the exact s-t Min-Cut from the final residual network.
 */
export function runMaxFlow(
  graph: GraphData,
  sourceIdInput?: string,
  sinkIdInput?: string,
): MaxFlowResult {
  const { nodes, edges, nodeMap } = getActiveGraph(graph);
  const sourceId = sourceIdInput ?? graph.sourceId ?? nodes[0]?.id ?? '';
  const sinkId = sinkIdInput ?? graph.sinkId ?? nodes[nodes.length - 1]?.id ?? '';

  const edgeCapacities: Record<string, number> = {};
  const edgeFlows: Record<string, number> = {};
  for (const edge of edges) {
    const cap = edge.capacity ?? edge.weight;
    edgeCapacities[edge.id] = Math.max(0, cap);
    edgeFlows[edge.id] = 0;
  }

  if (!nodeMap.has(sourceId) || !nodeMap.has(sinkId)) {
    const warningVi = 'Đỉnh phát hoặc đỉnh thu không tồn tại hoặc đang bị vô hiệu hóa.';
    const warningEn = 'Source or sink node does not exist or is currently disabled.';
    return {
      algorithm: 'max-flow',
      sourceId,
      sinkId,
      maxFlow: 0,
      reachable: false,
      edgeFlows,
      edgeCapacities,
      augmentSteps: [],
      minCut: { setS: [], setT: nodes.map((n) => n.id), cutEdgeIds: [], cutCapacity: 0 },
      steps: [],
      warningVi,
      warningEn,
    };
  }

  if (sourceId === sinkId) {
    const warningVi = 'Đỉnh phát và đỉnh thu trùng nhau (luồng cực đại = 0).';
    const warningEn = 'Source and sink are identical (max flow = 0).';
    return {
      algorithm: 'max-flow',
      sourceId,
      sinkId,
      maxFlow: 0,
      reachable: true,
      edgeFlows,
      edgeCapacities,
      augmentSteps: [],
      minCut: {
        setS: [sourceId],
        setT: nodes.filter((n) => n.id !== sourceId).map((n) => n.id),
        cutEdgeIds: [],
        cutCapacity: 0,
      },
      steps: [],
      warningVi,
      warningEn,
    };
  }

  const hasNegativeCap = edges.some((e) => (e.capacity ?? e.weight) < 0);
  const arcs: ResidualArc[] = [];
  const adj = new Map<string, number[]>();
  for (const n of nodes) {
    adj.set(n.id, []);
  }

  // Track forward arc index for each original edge so final flow is read directly.
  const forwardArcByEdgeId = new Map<string, number>();

  for (const edge of edges) {
    const cap = Math.max(0, edge.capacity ?? edge.weight);
    const fwdIdx = arcs.length;
    const revIdx = arcs.length + 1;

    arcs.push({
      from: edge.source,
      to: edge.target,
      cap,
      flow: 0,
      twinIndex: revIdx,
      origEdgeId: edge.id,
      isBackward: false,
    });
    arcs.push({
      from: edge.target,
      to: edge.source,
      cap: graph.directed ? 0 : cap,
      flow: 0,
      twinIndex: fwdIdx,
      origEdgeId: edge.id,
      isBackward: true,
    });

    adj.get(edge.source)?.push(fwdIdx);
    adj.get(edge.target)?.push(revIdx);
    forwardArcByEdgeId.set(edge.id, fwdIdx);
  }

  const augmentSteps: MaxFlowAugmentStep[] = [];
  const steps: AlgorithmStep[] = [];

  const initVi = `Khởi tạo mạng thặng dư: luồng ban đầu f = 0 từ ${nodeLabel(nodeMap, sourceId)} đến ${nodeLabel(nodeMap, sinkId)}.`;
  const initEn = `Initialize residual network: initial flow f = 0 from ${nodeLabel(nodeMap, sourceId)} to ${nodeLabel(nodeMap, sinkId)}.`;
  steps.push({
    step: 0,
    titleVi: 'Bước 0: Khởi tạo luồng = 0',
    titleEn: 'Step 0: Initialize Flow = 0',
    explanationVi: initVi,
    explanationEn: initEn,
    activeNodeIds: [sourceId, sinkId],
    settledNodeIds: [],
    activeEdgeIds: [],
    highlightEdgeIds: [],
    edgeFlows: { ...edgeFlows },
  });

  let maxFlow = 0;
  let stepNum = 0;

  while (true) {
    // BFS in residual network to find shortest augmenting path from sourceId to sinkId
    const parentArc = new Map<string, number>();
    const visited = new Set<string>([sourceId]);
    const queue: string[] = [sourceId];
    let foundSink = false;

    while (queue.length > 0 && !foundSink) {
      const u = queue.shift()!;
      const arcIndices = adj.get(u) ?? [];
      for (const arcIdx of arcIndices) {
        const arc = arcs[arcIdx];
        const remaining = arc.cap - arc.flow;
        if (!visited.has(arc.to) && remaining > 0) {
          visited.add(arc.to);
          parentArc.set(arc.to, arcIdx);
          if (arc.to === sinkId) {
            foundSink = true;
            break;
          }
          queue.push(arc.to);
        }
      }
    }

    if (!foundSink) {
      break;
    }

    // Reconstruct augmenting path and find bottleneck Δ
    const pathArcIndices: number[] = [];
    const pathNodeIds: string[] = [sinkId];
    let bottleneck = Infinity;
    let curr = sinkId;

    while (curr !== sourceId) {
      const arcIdx = parentArc.get(curr)!;
      const arc = arcs[arcIdx];
      const remaining = arc.cap - arc.flow;
      if (remaining < bottleneck) {
        bottleneck = remaining;
      }
      pathArcIndices.push(arcIdx);
      pathNodeIds.push(arc.from);
      curr = arc.from;
    }

    pathArcIndices.reverse();
    pathNodeIds.reverse();

    const residualEdgesUsed: MaxFlowResidualEdgeUse[] = pathArcIndices.map((idx) => {
      const arc = arcs[idx];
      return {
        edgeId: arc.origEdgeId,
        from: arc.from,
        to: arc.to,
        isBackward: arc.isBackward,
        available: arc.cap - arc.flow,
      };
    });

    // Augment along path
    for (const idx of pathArcIndices) {
      const arc = arcs[idx];
      arc.flow += bottleneck;
      arcs[arc.twinIndex].flow -= bottleneck;
    }

    maxFlow += bottleneck;
    stepNum += 1;

    // Snapshot original edge flows
    const currentFlows: Record<string, number> = {};
    for (const edge of edges) {
      const fwdIdx = forwardArcByEdgeId.get(edge.id)!;
      const rawFlow = arcs[fwdIdx].flow;
      currentFlows[edge.id] = graph.directed ? rawFlow : Math.abs(rawFlow);
      edgeFlows[edge.id] = currentFlows[edge.id];
    }

    const pathEdgeIds = residualEdgesUsed.map((r) => r.edgeId);
    const pathLabels = pathNodeIds.map((id) => nodeLabel(nodeMap, id)).join(' → ');
    const expVi = `Tìm thấy đường tăng luồng ${pathLabels} với nút cổ chai Δ = ${formatWeight(bottleneck)}. Tổng luồng = ${formatWeight(maxFlow)}.`;
    const expEn = `Found augmenting path ${pathLabels} with bottleneck Δ = ${formatWeight(bottleneck)}. Total flow = ${formatWeight(maxFlow)}.`;

    const augmentStep: MaxFlowAugmentStep = {
      step: stepNum,
      pathNodeIds,
      pathEdgeIds,
      residualEdgesUsed,
      bottleneck,
      cumulativeFlow: maxFlow,
      edgeFlows: currentFlows,
      explanationVi: expVi,
      explanationEn: expEn,
    };
    augmentSteps.push(augmentStep);

    const activePositiveEdges = edges
      .filter((e) => currentFlows[e.id] > 0)
      .map((e) => e.id);

    steps.push({
      step: stepNum,
      titleVi: `Bước ${stepNum}: Tăng luồng +${formatWeight(bottleneck)}`,
      titleEn: `Step ${stepNum}: Augment +${formatWeight(bottleneck)}`,
      explanationVi: expVi,
      explanationEn: expEn,
      activeNodeIds: pathNodeIds,
      settledNodeIds: [],
      activeEdgeIds: pathEdgeIds,
      highlightEdgeIds: activePositiveEdges,
      edgeFlows: currentFlows,
      augmentStep,
    });
  }

  // Compute exact Min-Cut via BFS from sourceId in final residual graph
  const reachableInResidual = new Set<string>([sourceId]);
  const cutQueue: string[] = [sourceId];
  while (cutQueue.length > 0) {
    const u = cutQueue.shift()!;
    for (const arcIdx of adj.get(u) ?? []) {
      const arc = arcs[arcIdx];
      if (!reachableInResidual.has(arc.to) && arc.cap - arc.flow > 0) {
        reachableInResidual.add(arc.to);
        cutQueue.push(arc.to);
      }
    }
  }

  const setS = nodes.filter((n) => reachableInResidual.has(n.id)).map((n) => n.id);
  const setT = nodes.filter((n) => !reachableInResidual.has(n.id)).map((n) => n.id);
  const cutEdgeIds: string[] = [];
  let cutCapacity = 0;

  for (const edge of edges) {
    const sHasSource = reachableInResidual.has(edge.source);
    const sHasTarget = reachableInResidual.has(edge.target);
    const crossesCut = graph.directed
      ? sHasSource && !sHasTarget
      : sHasSource !== sHasTarget;
    if (crossesCut) {
      cutEdgeIds.push(edge.id);
      cutCapacity += edgeCapacities[edge.id];
    }
  }

  const minCutLabelsS = setS.map((id) => nodeLabel(nodeMap, id)).join(', ');
  const minCutLabelsT = setT.map((id) => nodeLabel(nodeMap, id)).join(', ');
  const finalStepNum = stepNum + 1;
  const minCutVi = `Kết thúc: Luồng cực đại = ${formatWeight(maxFlow)}. Lát cắt cực tiểu S = {${minCutLabelsS}}, T = {${minCutLabelsT}}, tổng dung lượng = ${formatWeight(cutCapacity)}.`;
  const minCutEn = `Finished: Max Flow = ${formatWeight(maxFlow)}. Min-Cut S = {${minCutLabelsS}}, T = {${minCutLabelsT}}, capacity = ${formatWeight(cutCapacity)}.`;

  steps.push({
    step: finalStepNum,
    titleVi: 'Hoàn tất & Lát cắt cực tiểu',
    titleEn: 'Complete & Min-Cut',
    explanationVi: minCutVi,
    explanationEn: minCutEn,
    activeNodeIds: setS,
    settledNodeIds: setT,
    activeEdgeIds: cutEdgeIds,
    highlightEdgeIds: edges.filter((e) => edgeFlows[e.id] > 0).map((e) => e.id),
    edgeFlows: { ...edgeFlows },
  });

  const warningVi = hasNegativeCap
    ? 'Một số cạnh có dung lượng âm đã được quy về 0.'
    : undefined;
  const warningEn = hasNegativeCap
    ? 'Some edges had negative capacities and were clamped to 0.'
    : undefined;

  return {
    algorithm: 'max-flow',
    sourceId,
    sinkId,
    maxFlow,
    reachable: augmentSteps.length > 0,
    edgeFlows,
    edgeCapacities,
    augmentSteps,
    minCut: { setS, setT, cutEdgeIds, cutCapacity },
    steps,
    warningVi,
    warningEn,
  };
}
