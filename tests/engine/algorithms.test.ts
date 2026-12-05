import { describe, expect, it } from 'vitest';
import {
  GRAPH_PRESETS,
  applyCircularLayout,
  applyForceDirectedLayout,
  applyLayeredLayout,
  computeGraphStats,
  generateHtmlReport,
  generateMarkdownReport,
  generateRandomGraph,
  getPresetById,
  parseAdjacencyMatrix,
  parseEdgeList,
  parseGraphJson,
  reconstructFloydPath,
  runBellmanFord,
  runDijkstra,
  runFloydWarshall,
  runKShortestPaths,
  runKruskal,
  runMaxFlow,
  runPrim,
  serializeAdjacencyMatrix,
  serializeEdgeList,
  serializeGraphJson,
} from '../../src/engine';
import type { GraphData } from '../../src/engine';

describe('Video Slide 3 & 4 Ground Truth Benchmarks', () => {
  it('computes exact Video Slide 3 Dijkstra shortest path 1->2->5->4 with cost 10', () => {
    const preset = getPresetById('video-dijkstra');
    expect(preset).toBeDefined();

    const result = runDijkstra(preset!.graph);
    expect(result.hasNegativeWeight).toBe(false);
    expect(result.reachable).toBe(true);
    expect(result.pathNodeIds).toEqual(['1', '2', '5', '4']);
    expect(result.pathEdgeIds).toEqual(['e1-2', 'e2-5', 'e5-4']);
    expect(result.totalCost).toBe(10);
    expect(result.distances).toEqual({
      '1': 0,
      '2': 3,
      '3': 8,
      '4': 10,
      '5': 4,
    });
    // Shortest-path tree covers all 4 non-source vertices
    expect(result.treeEdgeIds).toHaveLength(4);
    expect(result.rows.length).toBeGreaterThanOrEqual(5);
  });

  it('reroutes cleanly in What-If mode when edge 1->2 is disabled (1->5->4, cost 11)', () => {
    const preset = getPresetById('video-dijkstra')!;
    const modified: GraphData = {
      ...preset.graph,
      edges: preset.graph.edges.map((e) =>
        e.id === 'e1-2' ? { ...e, disabled: true } : e,
      ),
    };

    const result = runDijkstra(modified);
    expect(result.reachable).toBe(true);
    expect(result.pathNodeIds).toEqual(['1', '5', '4']);
    expect(result.totalCost).toBe(11);
  });

  it('excludes disabled nodes in What-If mode', () => {
    const preset = getPresetById('video-dijkstra')!;
    const modified: GraphData = {
      ...preset.graph,
      nodes: preset.graph.nodes.map((n) =>
        n.id === '5' ? { ...n, disabled: true } : n,
      ),
    };

    const result = runDijkstra(modified);
    expect(result.reachable).toBe(true);
    // Without node 5: 1 -> 2 (3) -> 3 (6) -> 4 (2) = 11
    expect(result.pathNodeIds).toEqual(['1', '2', '3', '4']);
    expect(result.totalCost).toBe(11);
  });

  it('computes exact Video Slide 4 Max Flow = 23 and Min-Cut = 23 with flow conservation', () => {
    const preset = getPresetById('video-maxflow');
    expect(preset).toBeDefined();

    const result = runMaxFlow(preset!.graph);
    expect(result.reachable).toBe(true);
    expect(result.maxFlow).toBe(23);
    expect(result.minCut.cutCapacity).toBe(23);
    expect(result.minCut.setS.sort()).toEqual(['1', '2', '4', '5']);
    expect(result.minCut.setT.sort()).toEqual(['3', '6']);
    expect(result.minCut.cutEdgeIds.sort()).toEqual(['f2-3', 'f5-3', 'f5-6']);

    // Verify capacity bounds and flow conservation at every intermediate node
    const inFlow: Record<string, number> = {};
    const outFlow: Record<string, number> = {};
    for (const node of preset!.graph.nodes) {
      inFlow[node.id] = 0;
      outFlow[node.id] = 0;
    }

    for (const edge of preset!.graph.edges) {
      const f = result.edgeFlows[edge.id];
      const cap = result.edgeCapacities[edge.id];
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(cap);
      outFlow[edge.source] += f;
      inFlow[edge.target] += f;
    }

    expect(outFlow['1'] - inFlow['1']).toBe(23);
    expect(inFlow['6'] - outFlow['6']).toBe(23);
    for (const mid of ['2', '3', '4', '5']) {
      expect(inFlow[mid]).toBe(outFlow[mid]);
    }
  });
});

describe('Unreachable Sink & Edge Cases', () => {
  const disconnected: GraphData = {
    directed: true,
    sourceId: 'A',
    sinkId: 'D',
    nodes: [
      { id: 'A', label: 'A', x: 0, y: 0 },
      { id: 'B', label: 'B', x: 100, y: 0 },
      { id: 'C', label: 'C', x: 200, y: 0 },
      { id: 'D', label: 'D', x: 300, y: 0 },
    ],
    edges: [
      { id: 'ab', source: 'A', target: 'B', weight: 4, capacity: 4 },
      { id: 'cd', source: 'C', target: 'D', weight: 5, capacity: 5 },
    ],
  };

  it('handles unreachable sink cleanly across all s->z algorithms', () => {
    const d = runDijkstra(disconnected);
    expect(d.reachable).toBe(false);
    expect(d.totalCost).toBe(Infinity);
    expect(d.pathNodeIds).toEqual([]);

    const bf = runBellmanFord(disconnected);
    expect(bf.reachable).toBe(false);
    expect(bf.hasNegativeCycle).toBe(false);
    expect(bf.totalCost).toBe(Infinity);

    const mf = runMaxFlow(disconnected);
    expect(mf.reachable).toBe(false);
    expect(mf.maxFlow).toBe(0);
    expect(mf.minCut.cutCapacity).toBe(0);

    const ksp = runKShortestPaths(disconnected, 'A', 'D', 3);
    expect(ksp.paths).toEqual([]);
  });
});

describe('Negative Weights & Negative Cycles', () => {
  it('warns cleanly on negative weights in Dijkstra without infinite looping', () => {
    const preset = getPresetById('negative-weights')!;
    const d = runDijkstra(preset.graph);
    expect(d.hasNegativeWeight).toBe(true);
    expect(d.reachable).toBe(false);
    expect(d.warningEn).toBeDefined();
    expect(d.warningVi).toBeDefined();
  });

  it('computes shortest paths accurately with Bellman-Ford on negative-weight DAG/graph', () => {
    const preset = getPresetById('negative-weights')!;
    const bf = runBellmanFord(preset.graph);
    expect(bf.hasNegativeCycle).toBe(false);
    expect(bf.reachable).toBe(true);
    // S->B(7)->C(-3)->A(-2)->D(-4)->Z(2) = 0 (beats direct S->A(6)->D(-4)->Z(2) = 4)
    expect(bf.totalCost).toBe(0);
    expect(bf.pathNodeIds).toEqual(['S', 'B', 'C', 'A', 'D', 'Z']);

    const fw = runFloydWarshall(preset.graph);
    const fwPath = reconstructFloydPath(fw, 'S', 'Z');
    expect(fwPath.totalCost).toBe(0);
    expect(fwPath.nodeIds).toEqual(['S', 'B', 'C', 'A', 'D', 'Z']);
  });

  it('detects negative cycles in Bellman-Ford and Floyd-Warshall', () => {
    const cyclic: GraphData = {
      directed: true,
      sourceId: '1',
      sinkId: '4',
      nodes: [
        { id: '1', label: '1', x: 0, y: 0 },
        { id: '2', label: '2', x: 100, y: 0 },
        { id: '3', label: '3', x: 200, y: 0 },
        { id: '4', label: '4', x: 300, y: 0 },
      ],
      edges: [
        { id: 'e12', source: '1', target: '2', weight: 2 },
        { id: 'e23', source: '2', target: '3', weight: 3 },
        { id: 'e32', source: '3', target: '2', weight: -7 },
        { id: 'e34', source: '3', target: '4', weight: 1 },
      ],
    };

    const bf = runBellmanFord(cyclic);
    expect(bf.hasNegativeCycle).toBe(true);
    expect(bf.negativeCycleNodeIds.sort()).toEqual(['2', '3']);
    expect(bf.negativeCycleEdgeIds.sort()).toEqual(['e23', 'e32']);

    const fw = runFloydWarshall(cyclic);
    expect(fw.hasNegativeCycle).toBe(true);
    expect(fw.negativeCycleNodeIds.sort()).toEqual(['2', '3']);
  });
});

describe('Floyd-Warshall Parity, Yen K-SP, and MST', () => {
  it('matches Dijkstra distances for all pairs on Video Slide 3', () => {
    const preset = getPresetById('video-dijkstra')!;
    const fw = runFloydWarshall(preset.graph);
    expect(fw.hasNegativeCycle).toBe(false);

    for (const src of preset.graph.nodes) {
      const dij = runDijkstra(preset.graph, src.id, '4');
      for (const dst of preset.graph.nodes) {
        const i = fw.nodeIds.indexOf(src.id);
        const j = fw.nodeIds.indexOf(dst.id);
        expect(fw.distMatrix[i][j]).toBe(dij.distances[dst.id]);
      }
    }

    const path = reconstructFloydPath(fw, '1', '4');
    expect(path.reachable).toBe(true);
    expect(path.nodeIds).toEqual(['1', '2', '5', '4']);
    expect(path.totalCost).toBe(10);
  });

  it('finds sorted loopless K-Shortest Paths via Yen algorithm', () => {
    const preset = getPresetById('video-dijkstra')!;
    const ksp = runKShortestPaths(preset.graph, '1', '4', 4);
    expect(ksp.paths.length).toBeGreaterThanOrEqual(3);
    expect(ksp.paths[0].nodeIds).toEqual(['1', '2', '5', '4']);
    expect(ksp.paths[0].totalCost).toBe(10);

    for (let i = 0; i < ksp.paths.length; i++) {
      const p = ksp.paths[i];
      expect(p.rank).toBe(i + 1);
      // Verify loopless
      expect(new Set(p.nodeIds).size).toBe(p.nodeIds.length);
      if (i > 0) {
        expect(p.totalCost).toBeGreaterThanOrEqual(ksp.paths[i - 1].totalCost);
      }
    }

    const logi = getPresetById('logistics-ktrqd')!;
    const logiKsp = runKShortestPaths(logi.graph, 'HN', 'CL', 5);
    expect(logiKsp.paths).toHaveLength(5);
  });

  it('computes identical MST weight for Kruskal and Prim on undirected-mst preset', () => {
    const preset = getPresetById('undirected-mst')!;
    const kruskal = runKruskal(preset.graph);
    const prim = runPrim(preset.graph, 'A');

    expect(kruskal.isConnected).toBe(true);
    expect(prim.isConnected).toBe(true);
    expect(kruskal.selectedEdgeIds).toHaveLength(preset.graph.nodes.length - 1);
    expect(prim.selectedEdgeIds).toHaveLength(preset.graph.nodes.length - 1);
    expect(kruskal.totalWeight).toBe(prim.totalWeight);
    // Expected MST for 7-node preset: A-C(5), D-E(5), F-G(4), D-F(6), A-B(7), B-E(7) => 34
    expect(kruskal.totalWeight).toBe(34);
  });
});

describe('Parsers, Presets, Layout & Report Export', () => {
  it('contains all 5 required presets with valid stats', () => {
    expect(GRAPH_PRESETS).toHaveLength(5);
    for (const preset of GRAPH_PRESETS) {
      const stats = computeGraphStats(preset.graph);
      expect(stats.nodeCount).toBeGreaterThanOrEqual(5);
      expect(stats.activeEdgeCount).toBeGreaterThanOrEqual(5);
    }
  });

  it('round-trips Edge List, Adjacency Matrix, and JSON formats', () => {
    const preset = getPresetById('video-dijkstra')!;

    const edgeText = serializeEdgeList(preset.graph);
    const fromEdges = parseEdgeList(edgeText, true);
    expect(fromEdges.nodes).toHaveLength(preset.graph.nodes.length);
    expect(fromEdges.edges).toHaveLength(preset.graph.edges.length);
    expect(runDijkstra(fromEdges, '1', '4').totalCost).toBe(10);

    const matrixText = serializeAdjacencyMatrix(preset.graph);
    const fromMatrix = parseAdjacencyMatrix(matrixText, true);
    expect(fromMatrix.nodes).toHaveLength(preset.graph.nodes.length);
    expect(runDijkstra(fromMatrix, '1', '4').totalCost).toBe(10);

    const jsonText = serializeGraphJson(preset.graph);
    const fromJson = parseGraphJson(jsonText);
    expect(runDijkstra(fromJson, '1', '4').totalCost).toBe(10);
  });

  it('generates seeded random graphs, layouts, and bilingual reports', () => {
    const rnd = generateRandomGraph({ nodeCount: 6, density: 0.5, seed: 42 });
    expect(rnd.nodes).toHaveLength(6);
    expect(rnd.edges.length).toBeGreaterThanOrEqual(5);

    const circ = applyCircularLayout(rnd);
    const force = applyForceDirectedLayout(rnd);
    const layered = applyLayeredLayout(rnd);
    expect(circ.nodes).toHaveLength(6);
    expect(force.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
    expect(layered.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);

    const dijPreset = getPresetById('video-dijkstra')!;
    const dijRes = runDijkstra(dijPreset.graph);
    const md = generateMarkdownReport(dijPreset.graph, dijRes, 'vi');
    const html = generateHtmlReport(dijPreset.graph, dijRes, 'en');
    expect(md).toContain('1 → 2 → 5 → 4');
    expect(html).toContain('<svg');
    expect(html).toContain('10');

    const mfPreset = getPresetById('video-maxflow')!;
    const mfRes = runMaxFlow(mfPreset.graph);
    const mfHtml = generateHtmlReport(mfPreset.graph, mfRes, 'vi');
    expect(mfHtml).toContain('23');
  });

  it('round-trips logistics-ktrqd multi-word Vietnamese cities and weight/capacity via serializeEdgeList + parseEdgeList', () => {
    const preset = getPresetById('logistics-ktrqd')!;
    const serialized = serializeEdgeList(preset.graph);
    expect(serialized).toContain('Hà Nội -> Bắc Ninh: 4 / 18');

    const freshParsed = parseEdgeList(serialized, true);
    expect(freshParsed.directed).toBe(true);
    expect(freshParsed.nodes).toHaveLength(8);
    expect(freshParsed.edges).toHaveLength(13);

    const origDij = runDijkstra(preset.graph);
    const parsedDij = runDijkstra(freshParsed);
    expect(parsedDij.reachable).toBe(true);
    expect(parsedDij.totalCost).toBe(origDij.totalCost);

    const origFlow = runMaxFlow(preset.graph);
    const parsedFlow = runMaxFlow(freshParsed);
    expect(parsedFlow.maxFlow).toBe(origFlow.maxFlow);

    // Check individual weights & capacities preserved
    const labelById = new Map(freshParsed.nodes.map((n) => [n.id, n.label]));
    const hnToBn = freshParsed.edges.find(
      (e) => labelById.get(e.source) === 'Hà Nội' && labelById.get(e.target) === 'Bắc Ninh',
    );
    expect(hnToBn?.weight).toBe(4);
    expect(hnToBn?.capacity).toBe(18);

    // Passing existingGraph preserves node IDs, coordinates, and sourceId/sinkId
    const preserved = parseEdgeList(serialized, true, preset.graph);
    expect(preserved.sourceId).toBe('HN');
    expect(preserved.sinkId).toBe('CL');
    expect(preserved.nodes.find((n) => n.id === 'HN')).toMatchObject({
      id: 'HN',
      label: 'Hà Nội',
      x: 90,
      y: 250,
    });
    expect(preserved.nodes.find((n) => n.id === 'CL')).toMatchObject({
      id: 'CL',
      label: 'Cát Lái',
      x: 740,
      y: 250,
    });
  });

  it('parses multi-word edge list variants and preserves coordinates on existingGraph edits', () => {
    const g1 = parseEdgeList('Hà Nội -> Bắc Ninh 4 / 18');
    expect(g1.directed).toBe(true);
    expect(g1.nodes.map((n) => n.label)).toEqual(['Hà Nội', 'Bắc Ninh']);
    expect(g1.edges[0]).toMatchObject({ weight: 4, capacity: 18 });

    const g2 = parseEdgeList('Hà Nội -> Bắc Ninh: 4 / 18');
    expect(g2.nodes.map((n) => n.label)).toEqual(['Hà Nội', 'Bắc Ninh']);
    expect(g2.edges[0]).toMatchObject({ weight: 4, capacity: 18 });

    const g3 = parseEdgeList('Hà Nội, Bắc Ninh, 4, 18');
    expect(g3.nodes.map((n) => n.label)).toEqual(['Hà Nội', 'Bắc Ninh']);
    expect(g3.edges[0]).toMatchObject({ weight: 4, capacity: 18 });

    const g4 = parseEdgeList('Kho A -- Kho B: 7');
    expect(g4.directed).toBe(false);
    expect(g4.nodes.map((n) => n.label)).toEqual(['Kho A', 'Kho B']);
    expect(g4.edges[0].weight).toBe(7);

    const g5 = parseEdgeList('"Kho A" "Kho B" 9');
    expect(g5.nodes.map((n) => n.label)).toEqual(['Kho A', 'Kho B']);
    expect(g5.edges[0].weight).toBe(9);

    // Preserves coordinates for matched nodes and places brand-new node without collision
    const existing: GraphData = {
      directed: true,
      sourceId: 'n1',
      sinkId: 'n2',
      nodes: [
        { id: 'n1', label: 'Hà Nội', x: 111, y: 222 },
        { id: 'n2', label: 'Bắc Ninh', x: 333, y: 444 },
      ],
      edges: [{ id: 'e1', source: 'n1', target: 'n2', weight: 4, capacity: 18 }],
    };
    const updated = parseEdgeList(
      'Hà Nội -> Bắc Ninh: 4 / 18\nBắc Ninh -> Hải Phòng: 5 / 12',
      true,
      existing,
    );
    expect(updated.sourceId).toBe('n1');
    expect(updated.sinkId).toBe('n2');
    const hn = updated.nodes.find((n) => n.id === 'n1')!;
    const bn = updated.nodes.find((n) => n.id === 'n2')!;
    const hp = updated.nodes.find((n) => n.label === 'Hải Phòng')!;
    expect(hn).toMatchObject({ x: 111, y: 222 });
    expect(bn).toMatchObject({ x: 333, y: 444 });
    expect(Math.hypot(hp.x - hn.x, hp.y - hn.y)).toBeGreaterThanOrEqual(80);
    expect(Math.hypot(hp.x - bn.x, hp.y - bn.y)).toBeGreaterThanOrEqual(80);
  });

  it('uses clean Bài mẫu 1..5 / Sample 1..5 preset metadata without Video/Slide/CLRS text', () => {
    const forbidden = /video|slide|bài giảng|clrs/i;
    for (const preset of GRAPH_PRESETS) {
      expect(preset.nameVi).not.toMatch(forbidden);
      expect(preset.nameEn).not.toMatch(forbidden);
      expect(preset.badge).not.toMatch(forbidden);
      expect(preset.descriptionVi).not.toMatch(forbidden);
      expect(preset.descriptionEn).not.toMatch(forbidden);
      expect(preset.graph.name ?? '').not.toMatch(forbidden);
      expect(preset.badge).toMatch(/^Bài mẫu [1-5]$/);
    }
  });
});
