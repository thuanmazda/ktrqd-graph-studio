export type VisionProviderMode =
  | 'offline'
  | 'server-proxy'
  | 'gemini'
  | 'openai'
  | 'ollama';

export interface VisionProviderConfig {
  mode: VisionProviderMode;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface PreprocessOptions {
  thresholdBias: number;
  denoise: boolean;
  removeGrid: boolean;
  invert: boolean;
}

export interface RecognizedNode {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
  confidence: number;
}

export interface RecognizedEdge {
  id: string;
  from: string;
  to: string;
  weight: number;
  directed: boolean;
  confidence: number;
}

export interface RecognitionResult {
  nodes: RecognizedNode[];
  edges: RecognizedEdge[];
  directed: boolean;
  engineUsed: string;
  binaryPreviewDataUrl?: string;
  warnings: string[];
  imageWidth: number;
  imageHeight: number;
}

export interface StrokePoint {
  x: number;
  y: number;
}

export type StrokeAction =
  | {
      kind: 'node';
      x: number;
      y: number;
      radius: number;
    }
  | {
      kind: 'edge';
      fromId: string;
      toId: string;
    }
  | {
      kind: 'none';
    };

export const DEFAULT_PREPROCESS_OPTIONS: PreprocessOptions = {
  thresholdBias: 0,
  denoise: true,
  removeGrid: false,
  invert: false,
};

export const DEFAULT_VISION_CONFIG: VisionProviderConfig = {
  mode: 'offline',
  apiKey: '',
  baseUrl: '',
  model: 'gemini-2.5-flash',
};
