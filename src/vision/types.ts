export type VisionProviderMode =
  | 'offline'
  | 'server-proxy'
  | 'openrouter'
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

export const DEFAULT_MODEL_BY_MODE: Record<VisionProviderMode, string> = {
  offline: 'tesseract-eng',
  'server-proxy': 'gemini-2.5-flash',
  openrouter: 'nvidia/nemotron-3.5-super-vl:free',
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  ollama: 'llama3.2-vision',
};

export const DEFAULT_BASE_URL_BY_MODE: Partial<Record<VisionProviderMode, string>> = {
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
  ollama: 'http://localhost:11434/v1',
};

export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '••••';
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
}
