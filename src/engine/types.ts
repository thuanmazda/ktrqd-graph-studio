export type AlgorithmId =
  | 'dijkstra'
  | 'max-flow'
  | 'bellman-ford'
  | 'floyd-warshall'
  | 'k-shortest-paths'
  | 'kruskal'
  | 'prim';

export interface GraphNode {
  id: string;
  label: string;
  x: number;
  y: number;
  disabled?: boolean;
  group?: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  weight: number;
  capacity?: number;
  disabled?: boolean;
  label?: string;
}

export interface GraphData {
  id?: string;
  name?: string;
  directed: boolean;
  nodes: GraphNode[];
  edges: GraphEdge[];
  sourceId?: string;
  sinkId?: string;
}

export interface DijkstraStepRow {
  step: number;
  selectedNodeId: string | null;
  settledIds: string[];
  distances: Record<string, number>;
  predecessors: Record<string, string | null>;
  relaxedNodeIds: string[];
  activeEdgeId?: string | null;
  explanationVi: string;
  explanationEn: string;
}

export interface MaxFlowResidualEdgeUse {
  edgeId: string;
  from: string;
  to: string;
  isBackward: boolean;
  available: number;
}

export interface MaxFlowAugmentStep {
  step: number;
  pathNodeIds: string[];
  pathEdgeIds: string[];
  residualEdgesUsed: MaxFlowResidualEdgeUse[];
  bottleneck: number;
  cumulativeFlow: number;
  edgeFlows: Record<string, number>;
  explanationVi: string;
  explanationEn: string;
}

export interface AlgorithmStep {
  step: number;
  titleVi: string;
  titleEn: string;
  explanationVi: string;
  explanationEn: string;
  activeNodeIds: string[];
  settledNodeIds: string[];
  activeEdgeIds: string[];
  highlightEdgeIds: string[];
  distances?: Record<string, number>;
  predecessors?: Record<string, string | null>;
  edgeFlows?: Record<string, number>;
  matrix?: number[][];
  dijkstraRow?: DijkstraStepRow;
  augmentStep?: MaxFlowAugmentStep;
}

export interface DijkstraResult {
  algorithm: 'dijkstra';
  sourceId: string;
  sinkId: string;
  reachable: boolean;
  hasNegativeWeight: boolean;
  warningVi?: string;
  warningEn?: string;
  totalCost: number;
  pathNodeIds: string[];
  pathEdgeIds: string[];
  distances: Record<string, number>;
  predecessors: Record<string, string | null>;
  treeEdgeIds: string[];
  rows: DijkstraStepRow[];
  steps: AlgorithmStep[];
}

export interface MinCutInfo {
  setS: string[];
  setT: string[];
  cutEdgeIds: string[];
  cutCapacity: number;
}

export interface MaxFlowResult {
  algorithm: 'max-flow';
  sourceId: string;
  sinkId: string;
  maxFlow: number;
  reachable: boolean;
  edgeFlows: Record<string, number>;
  edgeCapacities: Record<string, number>;
  augmentSteps: MaxFlowAugmentStep[];
  minCut: MinCutInfo;
  steps: AlgorithmStep[];
  warningVi?: string;
  warningEn?: string;
}

export interface BellmanFordResult {
  algorithm: 'bellman-ford';
  sourceId: string;
  sinkId: string;
  reachable: boolean;
  hasNegativeCycle: boolean;
  negativeCycleNodeIds: string[];
  negativeCycleEdgeIds: string[];
  totalCost: number;
  pathNodeIds: string[];
  pathEdgeIds: string[];
  distances: Record<string, number>;
  predecessors: Record<string, string | null>;
  rows: DijkstraStepRow[];
  steps: AlgorithmStep[];
  warningVi?: string;
  warningEn?: string;
}

export interface FloydWarshallResult {
  algorithm: 'floyd-warshall';
  nodeIds: string[];
  nodeLabels: Record<string, string>;
  distMatrix: number[][];
  nextMatrix: (number | null)[][];
  hasNegativeCycle: boolean;
  negativeCycleNodeIds: string[];
  steps: AlgorithmStep[];
  warningVi?: string;
  warningEn?: string;
}

export interface KPathItem {
  rank: number;
  nodeIds: string[];
  edgeIds: string[];
  totalCost: number;
}

export interface KShortestPathsResult {
  algorithm: 'k-shortest-paths';
  sourceId: string;
  sinkId: string;
  k: number;
  hasNegativeWeight: boolean;
  paths: KPathItem[];
  steps: AlgorithmStep[];
  warningVi?: string;
  warningEn?: string;
}

export interface MstResult {
  algorithm: 'kruskal' | 'prim';
  selectedEdgeIds: string[];
  totalWeight: number;
  isConnected: boolean;
  componentCount: number;
  steps: AlgorithmStep[];
  warningVi?: string;
  warningEn?: string;
}

export type AlgorithmRunOutput =
  | DijkstraResult
  | MaxFlowResult
  | BellmanFordResult
  | FloydWarshallResult
  | KShortestPathsResult
  | MstResult;

export interface GraphStats {
  nodeCount: number;
  activeNodeCount: number;
  edgeCount: number;
  activeEdgeCount: number;
  directed: boolean;
  density: number;
  isConnected: boolean;
  hasNegativeWeights: boolean;
  hasSelfLoops: boolean;
  minWeight: number | null;
  maxWeight: number | null;
  averageDegree: number;
}

export interface GraphPreset {
  id: string;
  nameVi: string;
  nameEn: string;
  descriptionVi: string;
  descriptionEn: string;
  recommendedAlgorithm: AlgorithmId;
  badge?: string;
  graph: GraphData;
}
