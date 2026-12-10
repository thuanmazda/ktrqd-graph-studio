import { create } from 'zustand';
import {
  applyCircularLayout,
  applyForceDirectedLayout,
  applyLayeredLayout,
  getPresetById,
  GRAPH_PRESETS,
  runBellmanFord,
  runDijkstra,
  runFloydWarshall,
  runKruskal,
  runKShortestPaths,
  runMaxFlow,
  runPrim,
  type AlgorithmId,
  type AlgorithmRunOutput,
  type GraphData,
  type GraphEdge,
  type GraphNode,
} from '@/engine';
import { setLanguage as setI18nLanguage } from '@/i18n/useI18n';
import type { Language } from '@/i18n/translations';
import {
  DEFAULT_VISION_CONFIG,
  type VisionProviderConfig,
} from '@/vision/types';

export type ToolMode = 'select' | 'add-node' | 'add-edge' | 'freehand' | 'delete';
export type LayoutKind = 'circular' | 'force' | 'layered';
export type ThemeMode = 'light' | 'dark';

export interface GraphSnapshot {
  nodes: GraphNode[];
  edges: GraphEdge[];
  directed: boolean;
  sourceId: string;
  sinkId: string;
}

interface PersistedSettings {
  language: Language;
  theme: ThemeMode;
  visionConfig: VisionProviderConfig;
  snapToGrid: boolean;
}

const SETTINGS_STORAGE_KEY = 'ktrqd-studio-settings';
const MAX_HISTORY = 50;
const GRID_SIZE = 20;

const DEFAULT_SETTINGS: PersistedSettings = {
  language: 'vi',
  theme: 'light',
  visionConfig: { ...DEFAULT_VISION_CONFIG },
  snapToGrid: true,
};

function readPersistedSettings(): PersistedSettings {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_SETTINGS, visionConfig: { ...DEFAULT_VISION_CONFIG } };
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_SETTINGS, visionConfig: { ...DEFAULT_VISION_CONFIG } };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>;
    const language: Language = parsed.language === 'en' ? 'en' : 'vi';
    const theme: ThemeMode = parsed.theme === 'dark' ? 'dark' : 'light';
    const snapToGrid =
      typeof parsed.snapToGrid === 'boolean' ? parsed.snapToGrid : true;
    const vc = parsed.visionConfig;
    const validModes = ['offline', 'server-proxy', 'openrouter', 'gemini', 'openai', 'ollama'];
    const visionConfig: VisionProviderConfig = {
      mode: vc && validModes.includes(vc.mode) ? vc.mode : 'offline',
      apiKey: typeof vc?.apiKey === 'string' ? vc.apiKey : '',
      baseUrl: typeof vc?.baseUrl === 'string' ? vc.baseUrl : '',
      model:
        typeof vc?.model === 'string' && vc.model.trim()
          ? vc.model
          : DEFAULT_VISION_CONFIG.model,
    };
    return { language, theme, visionConfig, snapToGrid };
  } catch {
    return { ...DEFAULT_SETTINGS, visionConfig: { ...DEFAULT_VISION_CONFIG } };
  }
}

function writePersistedSettings(settings: PersistedSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

function cloneNodes(nodes: GraphNode[]): GraphNode[] {
  return nodes.map((n) => ({ ...n }));
}

function cloneEdges(edges: GraphEdge[]): GraphEdge[] {
  return edges.map((e) => ({ ...e }));
}

function createSnapshot(state: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  directed: boolean;
  sourceId: string;
  sinkId: string;
}): GraphSnapshot {
  return {
    nodes: cloneNodes(state.nodes),
    edges: cloneEdges(state.edges),
    directed: state.directed,
    sourceId: state.sourceId,
    sinkId: state.sinkId,
  };
}

function snapCoord(value: number, enabled: boolean): number {
  if (!enabled) return Math.round(value);
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}

function nextNodeId(nodes: GraphNode[]): string {
  const existing = new Set(nodes.map((n) => n.id));
  let idx = 1;
  while (existing.has(String(idx))) {
    idx += 1;
  }
  return String(idx);
}

function nextEdgeId(edges: GraphEdge[], from: string, to: string): string {
  const existing = new Set(edges.map((e) => e.id));
  const base = `e-${from}-${to}`;
  if (!existing.has(base)) return base;
  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

function executeAlgorithm(
  graph: GraphData,
  algorithm: AlgorithmId,
  sourceId: string,
  sinkId: string,
  kValue: number,
): AlgorithmRunOutput {
  switch (algorithm) {
    case 'dijkstra':
      return runDijkstra(graph, sourceId, sinkId);
    case 'max-flow':
      return runMaxFlow(graph, sourceId, sinkId);
    case 'bellman-ford':
      return runBellmanFord(graph, sourceId, sinkId);
    case 'floyd-warshall':
      return runFloydWarshall(graph);
    case 'k-shortest-paths':
      return runKShortestPaths(graph, sourceId, sinkId, kValue);
    case 'kruskal':
      return runKruskal(graph);
    case 'prim':
      return runPrim(graph, sourceId);
  }
}

const initialPreset = getPresetById('video-dijkstra') ?? GRAPH_PRESETS[0];
const initialSettings = readPersistedSettings();

if (typeof document !== 'undefined') {
  applyThemeToDocument(initialSettings.theme);
}
if (typeof window !== 'undefined') {
  setI18nLanguage(initialSettings.language);
}

export interface GraphStoreState {
  // Graph state
  activePresetId: string | null;
  nodes: GraphNode[];
  edges: GraphEdge[];
  directed: boolean;
  past: GraphSnapshot[];
  future: GraphSnapshot[];

  // Canvas interaction state
  toolMode: ToolMode;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  zoom: number;
  pan: { x: number; y: number };
  snapToGrid: boolean;

  // Algorithm state
  algorithm: AlgorithmId;
  sourceId: string;
  sinkId: string;
  kValue: number;
  showShortestPathTree: boolean;
  runOutput: AlgorithmRunOutput | null;
  baselineOutput: AlgorithmRunOutput | null;
  currentStepIndex: number;
  isPlaying: boolean;
  speedMs: number;
  selectedFloydPair: { from: string; to: string } | null;
  selectedKRank: number;

  // Trace overlay state
  traceImageUrl: string | null;
  traceOpacity: number;
  showTraceImage: boolean;

  // Persisted settings
  language: Language;
  theme: ThemeMode;
  visionConfig: VisionProviderConfig;

  // History actions
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;

  // Graph actions
  loadPreset: (id: string) => void;
  setGraph: (graph: GraphData) => void;
  addNode: (x: number, y: number, label?: string) => GraphNode;
  moveNode: (id: string, x: number, y: number, recordHistory?: boolean) => void;
  renameNode: (id: string, label: string) => void;
  deleteNode: (id: string) => void;
  addEdge: (from: string, to: string, weight: number, capacity?: number) => GraphEdge;
  updateEdgeWeight: (id: string, weight: number, capacity?: number) => void;
  reverseEdge: (id: string) => void;
  deleteEdge: (id: string) => void;
  setDirected: (directed: boolean) => void;
  toggleNodeDisabled: (id: string) => void;
  toggleEdgeDisabled: (id: string) => void;
  resetWhatIf: () => void;
  applyLayout: (kind: LayoutKind) => void;

  // Canvas UI actions
  setToolMode: (mode: ToolMode) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedEdgeId: (id: string | null) => void;
  setZoom: (zoom: number) => void;
  setPan: (pan: { x: number; y: number }) => void;
  setSnapToGrid: (snap: boolean) => void;

  // Algorithm actions
  setAlgorithm: (algorithm: AlgorithmId) => void;
  setSourceId: (id: string) => void;
  setSinkId: (id: string) => void;
  swapSourceSink: () => void;
  setKValue: (k: number) => void;
  setShowShortestPathTree: (show: boolean) => void;
  setSelectedFloydPair: (pair: { from: string; to: string } | null) => void;
  setSelectedKRank: (rank: number) => void;
  runAlgorithm: () => AlgorithmRunOutput;
  clearResult: () => void;
  setStepIndex: (idx: number) => void;
  setPlaying: (playing: boolean) => void;
  setSpeedMs: (ms: number) => void;

  // Trace overlay actions
  setTraceImage: (url: string | null, opacity?: number) => void;
  setTraceOpacity: (opacity: number) => void;
  setShowTraceImage: (show: boolean) => void;

  // Settings actions
  setLanguage: (lang: Language) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setVisionConfig: (config: VisionProviderConfig) => void;
  resetSettings: () => void;
}

export const useGraphStore = create<GraphStoreState>((set, get) => ({
  activePresetId: initialPreset.id,
  nodes: cloneNodes(initialPreset.graph.nodes),
  edges: cloneEdges(initialPreset.graph.edges),
  directed: initialPreset.graph.directed,
  past: [],
  future: [],

  toolMode: 'select',
  selectedNodeId: null,
  selectedEdgeId: null,
  zoom: 1,
  pan: { x: 0, y: 0 },
  snapToGrid: initialSettings.snapToGrid,

  algorithm: initialPreset.recommendedAlgorithm,
  sourceId: initialPreset.graph.sourceId ?? initialPreset.graph.nodes[0]?.id ?? '1',
  sinkId:
    initialPreset.graph.sinkId ??
    initialPreset.graph.nodes[initialPreset.graph.nodes.length - 1]?.id ??
    '4',
  kValue: 3,
  showShortestPathTree: false,
  runOutput: null,
  baselineOutput: null,
  currentStepIndex: 0,
  isPlaying: false,
  speedMs: 700,
  selectedFloydPair: null,
  selectedKRank: 1,

  traceImageUrl: null,
  traceOpacity: 0.35,
  showTraceImage: false,

  language: initialSettings.language,
  theme: initialSettings.theme,
  visionConfig: initialSettings.visionConfig,

  pushHistory: () => {
    const s = get();
    const snapshot = createSnapshot(s);
    set({
      past: [...s.past.slice(-(MAX_HISTORY - 1)), snapshot],
      future: [],
    });
  },

  undo: () => {
    const s = get();
    if (s.past.length === 0) return;
    const prev = s.past[s.past.length - 1];
    const current = createSnapshot(s);
    const shouldRerun = s.runOutput !== null;
    set({
      nodes: cloneNodes(prev.nodes),
      edges: cloneEdges(prev.edges),
      directed: prev.directed,
      sourceId: prev.sourceId,
      sinkId: prev.sinkId,
      past: s.past.slice(0, -1),
      future: [current, ...s.future].slice(0, MAX_HISTORY),
      selectedNodeId: null,
      selectedEdgeId: null,
      isPlaying: false,
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  redo: () => {
    const s = get();
    if (s.future.length === 0) return;
    const next = s.future[0];
    const current = createSnapshot(s);
    const shouldRerun = s.runOutput !== null;
    set({
      nodes: cloneNodes(next.nodes),
      edges: cloneEdges(next.edges),
      directed: next.directed,
      sourceId: next.sourceId,
      sinkId: next.sinkId,
      past: [...s.past.slice(-(MAX_HISTORY - 1)), current],
      future: s.future.slice(1),
      selectedNodeId: null,
      selectedEdgeId: null,
      isPlaying: false,
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  loadPreset: (id) => {
    const s = get();
    s.pushHistory();

    if (id === 'clear') {
      set({
        activePresetId: null,
        nodes: [],
        edges: [],
        sourceId: '',
        sinkId: '',
        selectedNodeId: null,
        selectedEdgeId: null,
        runOutput: null,
        baselineOutput: null,
        currentStepIndex: 0,
        isPlaying: false,
        selectedFloydPair: null,
      });
      return;
    }

    const preset = getPresetById(id);
    if (!preset) return;

    const nodes = cloneNodes(preset.graph.nodes);
    const edges = cloneEdges(preset.graph.edges);
    set({
      activePresetId: preset.id,
      nodes,
      edges,
      directed: preset.graph.directed,
      sourceId: preset.graph.sourceId ?? nodes[0]?.id ?? '',
      sinkId: preset.graph.sinkId ?? nodes[nodes.length - 1]?.id ?? '',
      algorithm: preset.recommendedAlgorithm,
      selectedNodeId: null,
      selectedEdgeId: null,
      runOutput: null,
      baselineOutput: null,
      currentStepIndex: 0,
      isPlaying: false,
      selectedFloydPair: null,
      selectedKRank: 1,
      zoom: 1,
      pan: { x: 0, y: 0 },
    });
  },

  setGraph: (graph) => {
    const s = get();
    s.pushHistory();
    const nodes = cloneNodes(graph.nodes);
    const edges = cloneEdges(graph.edges);
    const sourceId =
      graph.sourceId && nodes.some((n) => n.id === graph.sourceId)
        ? graph.sourceId
        : (nodes[0]?.id ?? '');
    const sinkId =
      graph.sinkId && nodes.some((n) => n.id === graph.sinkId)
        ? graph.sinkId
        : (nodes[nodes.length - 1]?.id ?? '');

    set({
      activePresetId: graph.id ?? null,
      nodes,
      edges,
      directed: graph.directed,
      sourceId,
      sinkId,
      selectedNodeId: null,
      selectedEdgeId: null,
      runOutput: null,
      baselineOutput: null,
      currentStepIndex: 0,
      isPlaying: false,
      selectedFloydPair: null,
      selectedKRank: 1,
    });
  },

  addNode: (x, y, label) => {
    const s = get();
    s.pushHistory();
    const id = nextNodeId(s.nodes);
    const newNode: GraphNode = {
      id,
      label: label?.trim() || id,
      x: snapCoord(x, s.snapToGrid),
      y: snapCoord(y, s.snapToGrid),
    };
    const nextNodes = [...s.nodes, newNode];
    const sourceId = s.sourceId || newNode.id;
    const sinkId =
      s.sinkId || (nextNodes.length > 1 && sourceId !== newNode.id ? newNode.id : '');

    set({
      activePresetId: null,
      nodes: nextNodes,
      sourceId,
      sinkId,
      selectedNodeId: newNode.id,
      selectedEdgeId: null,
    });
    return newNode;
  },

  moveNode: (id, x, y, recordHistory = false) => {
    const s = get();
    if (recordHistory) {
      s.pushHistory();
    }
    const nx = snapCoord(x, s.snapToGrid);
    const ny = snapCoord(y, s.snapToGrid);
    set({
      nodes: s.nodes.map((n) => (n.id === id ? { ...n, x: nx, y: ny } : n)),
    });
  },

  renameNode: (id, label) => {
    const s = get();
    s.pushHistory();
    const trimmed = label.trim() || id;
    set({
      nodes: s.nodes.map((n) => (n.id === id ? { ...n, label: trimmed } : n)),
    });
  },

  deleteNode: (id) => {
    const s = get();
    s.pushHistory();
    const remainingNodes = s.nodes.filter((n) => n.id !== id);
    const remainingEdges = s.edges.filter(
      (e) => e.source !== id && e.target !== id,
    );
    const sourceId =
      s.sourceId === id ? (remainingNodes[0]?.id ?? '') : s.sourceId;
    const sinkId =
      s.sinkId === id
        ? (remainingNodes[remainingNodes.length - 1]?.id ?? '')
        : s.sinkId;
    const shouldRerun = s.runOutput !== null;

    set({
      activePresetId: null,
      nodes: remainingNodes,
      edges: remainingEdges,
      sourceId,
      sinkId,
      selectedNodeId: s.selectedNodeId === id ? null : s.selectedNodeId,
      selectedEdgeId:
        s.selectedEdgeId && remainingEdges.some((e) => e.id === s.selectedEdgeId)
          ? s.selectedEdgeId
          : null,
    });

    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  addEdge: (from, to, weight, capacity) => {
    const s = get();
    s.pushHistory();
    const id = nextEdgeId(s.edges, from, to);
    const newEdge: GraphEdge = {
      id,
      source: from,
      target: to,
      weight,
      capacity: capacity ?? weight,
    };
    const shouldRerun = s.runOutput !== null;
    set({
      activePresetId: null,
      edges: [...s.edges, newEdge],
      selectedEdgeId: newEdge.id,
      selectedNodeId: null,
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
    return newEdge;
  },

  updateEdgeWeight: (id, weight, capacity) => {
    const s = get();
    s.pushHistory();
    const shouldRerun = s.runOutput !== null;
    set({
      edges: s.edges.map((e) => {
        if (e.id !== id) return e;
        const nextCap =
          capacity !== undefined
            ? capacity
            : e.capacity !== undefined
              ? weight
              : undefined;
        return {
          ...e,
          weight,
          ...(nextCap !== undefined ? { capacity: nextCap } : {}),
        };
      }),
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  reverseEdge: (id) => {
    const s = get();
    s.pushHistory();
    const shouldRerun = s.runOutput !== null;
    set({
      edges: s.edges.map((e) =>
        e.id === id ? { ...e, source: e.target, target: e.source } : e,
      ),
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  deleteEdge: (id) => {
    const s = get();
    s.pushHistory();
    const shouldRerun = s.runOutput !== null;
    set({
      activePresetId: null,
      edges: s.edges.filter((e) => e.id !== id),
      selectedEdgeId: s.selectedEdgeId === id ? null : s.selectedEdgeId,
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  setDirected: (directed) => {
    const s = get();
    if (s.directed === directed) return;
    s.pushHistory();
    const shouldRerun = s.runOutput !== null;
    set({ directed });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  toggleNodeDisabled: (id) => {
    const s = get();
    s.pushHistory();
    const shouldRerun = s.runOutput !== null;
    set({
      nodes: s.nodes.map((n) =>
        n.id === id ? { ...n, disabled: !n.disabled } : n,
      ),
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  toggleEdgeDisabled: (id) => {
    const s = get();
    s.pushHistory();
    const shouldRerun = s.runOutput !== null;
    set({
      edges: s.edges.map((e) =>
        e.id === id ? { ...e, disabled: !e.disabled } : e,
      ),
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  resetWhatIf: () => {
    const s = get();
    const hasDisabled =
      s.nodes.some((n) => n.disabled) || s.edges.some((e) => e.disabled);
    if (!hasDisabled) return;
    s.pushHistory();
    const shouldRerun = s.runOutput !== null;
    set({
      nodes: s.nodes.map((n) => ({ ...n, disabled: false })),
      edges: s.edges.map((e) => ({ ...e, disabled: false })),
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  applyLayout: (kind) => {
    const s = get();
    if (s.nodes.length === 0) return;
    s.pushHistory();
    const graph: GraphData = {
      directed: s.directed,
      nodes: s.nodes,
      edges: s.edges,
      sourceId: s.sourceId,
      sinkId: s.sinkId,
    };
    const laidOut =
      kind === 'circular'
        ? applyCircularLayout(graph)
        : kind === 'force'
          ? applyForceDirectedLayout(graph)
          : applyLayeredLayout(graph);
    set({ nodes: laidOut.nodes });
  },

  setToolMode: (toolMode) => set({ toolMode }),
  setSelectedNodeId: (selectedNodeId) =>
    set({ selectedNodeId, selectedEdgeId: selectedNodeId ? null : get().selectedEdgeId }),
  setSelectedEdgeId: (selectedEdgeId) =>
    set({ selectedEdgeId, selectedNodeId: selectedEdgeId ? null : get().selectedNodeId }),
  setZoom: (zoom) => set({ zoom: Math.max(0.25, Math.min(3, zoom)) }),
  setPan: (pan) => set({ pan }),
  setSnapToGrid: (snapToGrid) => {
    set({ snapToGrid });
    const s = get();
    writePersistedSettings({
      language: s.language,
      theme: s.theme,
      visionConfig: s.visionConfig,
      snapToGrid,
    });
  },

  setAlgorithm: (algorithm) => {
    const s = get();
    const shouldRerun = s.runOutput !== null;
    set({
      algorithm,
      baselineOutput: null,
      selectedFloydPair: null,
      selectedKRank: 1,
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  setSourceId: (sourceId) => {
    const s = get();
    const shouldRerun = s.runOutput !== null;
    set({ sourceId, baselineOutput: null });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  setSinkId: (sinkId) => {
    const s = get();
    const shouldRerun = s.runOutput !== null;
    set({ sinkId, baselineOutput: null });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  swapSourceSink: () => {
    const s = get();
    const shouldRerun = s.runOutput !== null;
    set({
      sourceId: s.sinkId,
      sinkId: s.sourceId,
      baselineOutput: null,
    });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  setKValue: (k) => {
    const clamped = Math.max(1, Math.min(10, Math.floor(k)));
    const s = get();
    const shouldRerun = s.runOutput !== null && s.algorithm === 'k-shortest-paths';
    set({ kValue: clamped });
    if (shouldRerun) {
      get().runAlgorithm();
    }
  },

  setShowShortestPathTree: (showShortestPathTree) =>
    set({ showShortestPathTree }),
  setSelectedFloydPair: (selectedFloydPair) => set({ selectedFloydPair }),
  setSelectedKRank: (selectedKRank) => set({ selectedKRank }),

  runAlgorithm: () => {
    const s = get();
    const presetMeta = s.activePresetId ? getPresetById(s.activePresetId) : undefined;
    const graph: GraphData = {
      id: s.activePresetId ?? 'custom',
      name: presetMeta
        ? s.language === 'vi'
          ? presetMeta.nameVi
          : presetMeta.nameEn
        : 'Custom Graph',
      directed: s.directed,
      nodes: s.nodes,
      edges: s.edges,
      sourceId: s.sourceId,
      sinkId: s.sinkId,
    };

    const result = executeAlgorithm(
      graph,
      s.algorithm,
      s.sourceId,
      s.sinkId,
      s.kValue,
    );

    const hasDisabled =
      s.nodes.some((n) => n.disabled) || s.edges.some((e) => e.disabled);

    let baselineOutput = s.baselineOutput;
    if (!hasDisabled) {
      baselineOutput = result;
    } else if (!baselineOutput || baselineOutput.algorithm !== s.algorithm) {
      const cleanGraph: GraphData = {
        ...graph,
        nodes: s.nodes.map((n) => ({ ...n, disabled: false })),
        edges: s.edges.map((e) => ({ ...e, disabled: false })),
      };
      baselineOutput = executeAlgorithm(
        cleanGraph,
        s.algorithm,
        s.sourceId,
        s.sinkId,
        s.kValue,
      );
    }

    set({
      runOutput: result,
      baselineOutput,
      currentStepIndex: Math.max(0, result.steps.length - 1),
      isPlaying: false,
    });

    return result;
  },

  clearResult: () =>
    set({
      runOutput: null,
      baselineOutput: null,
      currentStepIndex: 0,
      isPlaying: false,
    }),

  setStepIndex: (idx) => {
    const total = get().runOutput?.steps.length ?? 0;
    const maxIdx = Math.max(0, total - 1);
    set({ currentStepIndex: Math.max(0, Math.min(maxIdx, idx)) });
  },

  setPlaying: (isPlaying) => set({ isPlaying }),
  setSpeedMs: (speedMs) => set({ speedMs }),

  setTraceImage: (url, opacity) =>
    set((prev) => ({
      traceImageUrl: url,
      showTraceImage: Boolean(url),
      traceOpacity: opacity !== undefined ? opacity : prev.traceOpacity,
    })),

  setTraceOpacity: (traceOpacity) =>
    set({ traceOpacity: Math.max(0, Math.min(1, traceOpacity)) }),

  setShowTraceImage: (showTraceImage) => set({ showTraceImage }),

  setLanguage: (language) => {
    setI18nLanguage(language);
    set({ language });
    const s = get();
    writePersistedSettings({
      language,
      theme: s.theme,
      visionConfig: s.visionConfig,
      snapToGrid: s.snapToGrid,
    });
  },

  setTheme: (theme) => {
    applyThemeToDocument(theme);
    set({ theme });
    const s = get();
    writePersistedSettings({
      language: s.language,
      theme,
      visionConfig: s.visionConfig,
      snapToGrid: s.snapToGrid,
    });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'light' ? 'dark' : 'light';
    get().setTheme(next);
  },

  setVisionConfig: (visionConfig) => {
    set({ visionConfig });
    const s = get();
    writePersistedSettings({
      language: s.language,
      theme: s.theme,
      visionConfig,
      snapToGrid: s.snapToGrid,
    });
  },

  resetSettings: () => {
    const next: PersistedSettings = {
      ...DEFAULT_SETTINGS,
      visionConfig: { ...DEFAULT_VISION_CONFIG },
    };
    setI18nLanguage(next.language);
    applyThemeToDocument(next.theme);
    writePersistedSettings(next);
    set({
      language: next.language,
      theme: next.theme,
      visionConfig: next.visionConfig,
      snapToGrid: next.snapToGrid,
    });
  },
}));
