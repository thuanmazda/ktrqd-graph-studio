import type {
  RecognitionResult,
  RecognizedEdge,
  RecognizedNode,
  VisionProviderConfig,
} from './types';

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Empty AI vision response');
  }

  // Match ```json ... ``` or ``` ... ``` fenced code blocks
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }

  // Fallback: slice outermost JSON object
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  return trimmed;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Parse and normalize Vision LLM JSON output into a validated RecognitionResult.
 * Normalizes [0..1000] coordinates (or [0..1] / larger coords) onto targetWidth x targetHeight.
 */
export function parseAiVisionJson(
  rawText: string,
  targetWidth = 800,
  targetHeight = 520,
): RecognitionResult {
  const jsonStr = extractJsonText(rawText);
  const parsed = JSON.parse(jsonStr) as {
    directed?: boolean;
    nodes?: Array<Record<string, unknown>>;
    edges?: Array<Record<string, unknown>>;
    warnings?: unknown[];
  };

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('AI vision response is not a JSON object');
  }

  const warnings: string[] = Array.isArray(parsed.warnings)
    ? parsed.warnings.map((w) => String(w))
    : [];

  const rawNodes = Array.isArray(parsed.nodes) ? parsed.nodes : [];
  const rawEdges = Array.isArray(parsed.edges) ? parsed.edges : [];

  // Determine coordinate scale: [0..1], [0..1000] (standard prompt), or >1000 pixel space
  let maxX = 0;
  let maxY = 0;
  for (const rn of rawNodes) {
    const x = Number(rn.x);
    const y = Number(rn.y);
    if (Number.isFinite(x) && x > maxX) maxX = x;
    if (Number.isFinite(y) && y > maxY) maxY = y;
  }

  let scaleX = targetWidth / 1000;
  let scaleY = targetHeight / 1000;
  if (maxX > 0 && maxY > 0 && maxX <= 1 && maxY <= 1) {
    scaleX = targetWidth;
    scaleY = targetHeight;
  } else if (maxX > 1000 || maxY > 1000) {
    const factor = Math.min(
      (targetWidth - 48) / Math.max(1, maxX),
      (targetHeight - 48) / Math.max(1, maxY),
    );
    scaleX = factor;
    scaleY = factor;
  }

  const nodes: RecognizedNode[] = [];
  const idSet = new Set<string>();
  const labelToId = new Map<string, string>();

  rawNodes.forEach((rn, idx) => {
    const rawId =
      rn.id !== undefined && rn.id !== null && String(rn.id).trim() !== ''
        ? String(rn.id).trim()
        : String(idx + 1);
    const rawLabel =
      rn.label !== undefined && rn.label !== null && String(rn.label).trim() !== ''
        ? String(rn.label).trim()
        : rawId;

    let id = rawId;
    if (idSet.has(id)) {
      id = `${rawId}_${idx + 1}`;
      warnings.push(`Duplicate node id "${rawId}" renamed to "${id}".`);
    }
    idSet.add(id);
    if (!labelToId.has(rawLabel)) {
      labelToId.set(rawLabel, id);
    }

    const rawX = Number(rn.x);
    const rawY = Number(rn.y);
    const normX = Number.isFinite(rawX)
      ? clamp(Math.round(rawX * scaleX), 24, targetWidth - 24)
      : Math.round(targetWidth / 2);
    const normY = Number.isFinite(rawY)
      ? clamp(Math.round(rawY * scaleY), 24, targetHeight - 24)
      : Math.round(targetHeight / 2);

    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) {
      warnings.push(`Node "${rawLabel}" had invalid coordinates; centered on canvas.`);
    }

    const rawRadius = Number(rn.radius);
    const radius = Number.isFinite(rawRadius) && rawRadius > 4
      ? clamp(Math.round(rawRadius), 14, 48)
      : 24;

    const rawConf = Number(rn.confidence);
    const confidence = Number.isFinite(rawConf)
      ? Number(clamp(rawConf, 0, 1).toFixed(2))
      : 0.9;

    nodes.push({
      id,
      label: rawLabel,
      x: normX,
      y: normY,
      radius,
      confidence,
    });
  });

  const graphDirected =
    typeof parsed.directed === 'boolean'
      ? parsed.directed
      : rawEdges.some((e) => e.directed === true);

  const edges: RecognizedEdge[] = [];
  rawEdges.forEach((re, idx) => {
    const rawFrom = String(re.from ?? re.source ?? '').trim();
    const rawTo = String(re.to ?? re.target ?? '').trim();
    const from = idSet.has(rawFrom) ? rawFrom : labelToId.get(rawFrom);
    const to = idSet.has(rawTo) ? rawTo : labelToId.get(rawTo);

    if (!from || !to) {
      warnings.push(`Skipped edge #${idx + 1} with unresolved endpoints ("${rawFrom}" -> "${rawTo}").`);
      return;
    }

    const rawWeight = re.weight ?? re.capacity ?? 1;
    const numWeight = Number(rawWeight);
    let weight = 1;
    if (Number.isFinite(numWeight)) {
      weight = numWeight;
    } else {
      warnings.push(`Edge ${from} -> ${to} had invalid weight "${String(rawWeight)}"; defaulted to 1.`);
    }

    const directed =
      typeof re.directed === 'boolean' ? re.directed : graphDirected;

    const rawConf = Number(re.confidence);
    const confidence = Number.isFinite(rawConf)
      ? Number(clamp(rawConf, 0, 1).toFixed(2))
      : 0.88;

    edges.push({
      id:
        re.id !== undefined && String(re.id).trim() !== ''
          ? String(re.id).trim()
          : `e${edges.length + 1}`,
      from,
      to,
      weight,
      directed,
      confidence,
    });
  });

  return {
    nodes,
    edges,
    directed: graphDirected,
    engineUsed: 'ai-vision',
    warnings,
    imageWidth: targetWidth,
    imageHeight: targetHeight,
  };
}

function buildVisionPrompt(directedHint?: boolean): string {
  const dirNote =
    directedHint === undefined
      ? 'Determine whether edges have arrowheads (directed: true) or not (directed: false).'
      : `Hint: treat this graph as ${directedHint ? 'directed' : 'undirected'} unless clearly otherwise.`;

  return [
    'Analyze this hand-drawn or diagrammed graph image and extract its exact structure as JSON.',
    dirNote,
    'Return ONLY valid JSON with this exact schema:',
    '{',
    '  "directed": boolean,',
    '  "nodes": [{ "id": "1", "label": "1", "x": 0..1000, "y": 0..1000, "confidence": 0..1 }],',
    '  "edges": [{ "from": "1", "to": "2", "weight": number, "directed": boolean, "confidence": 0..1 }],',
    '  "warnings": string[]',
    '}',
    'Rules:',
    '- Normalize all node x and y coordinates to integers in [0, 1000].',
    '- Preserve exact node labels (numbers or letters inside circles) and edge weights (default 1 if unlabeled).',
    '- Ensure every edge from/to matches a node id in nodes.',
  ].join('\n');
}

function stripDataUrlPrefix(imageBase64: string, fallbackMime: string): {
  base64: string;
  mimeType: string;
} {
  const match = imageBase64.match(/^data:([^;]+);base64,(.+)$/i);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  return { mimeType: fallbackMime || 'image/png', base64: imageBase64 };
}

/**
 * Recognize a graph image using a configured Vision AI backend:
 * 'server-proxy', 'gemini', 'openai', or 'ollama'.
 */
export async function recognizeGraphWithAI(
  imageBase64: string,
  mimeType: string,
  config: VisionProviderConfig,
  directedHint?: boolean,
): Promise<RecognitionResult> {
  const clean = stripDataUrlPrefix(imageBase64, mimeType);
  const prompt = buildVisionPrompt(directedHint);

  if (config.mode === 'server-proxy') {
    const base = config.baseUrl.trim().replace(/\/$/, '');
    const endpoint = base ? `${base}/api/recognize` : '/api/recognize';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: clean.base64,
        mimeType: clean.mimeType,
        model: config.model || undefined,
        directedHint,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Server proxy error (${res.status}): ${errText}`);
    }

    const payload = (await res.json()) as
      | RecognitionResult
      | { rawText?: string; result?: RecognitionResult; error?: string };

    if ('error' in payload && payload.error) {
      throw new Error(payload.error);
    }
    if ('rawText' in payload && typeof payload.rawText === 'string') {
      const parsed = parseAiVisionJson(payload.rawText);
      parsed.engineUsed = `server-proxy:${config.model || 'default'}`;
      return parsed;
    }
    const directResult =
      'result' in payload && payload.result
        ? payload.result
        : (payload as RecognitionResult);
    return {
      ...directResult,
      engineUsed: directResult.engineUsed || `server-proxy:${config.model || 'default'}`,
    };
  }

  if (config.mode === 'gemini') {
    const apiKey = config.apiKey.trim();
    if (!apiKey) {
      throw new Error('Gemini API key is required.');
    }
    const model = config.model.trim() || 'gemini-2.5-flash';
    const base =
      config.baseUrl.trim().replace(/\/$/, '') ||
      'https://generativelanguage.googleapis.com/v1beta';
    const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: clean.mimeType,
                  data: clean.base64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Gemini API error (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = parseAiVisionJson(rawText);
    parsed.engineUsed = `gemini:${model}`;
    return parsed;
  }

  if (config.mode === 'openai' || config.mode === 'ollama') {
    const isOllama = config.mode === 'ollama';
    const defaultBase = isOllama
      ? 'http://localhost:11434/v1'
      : 'https://api.openai.com/v1';
    const base = config.baseUrl.trim().replace(/\/$/, '') || defaultBase;
    const model =
      config.model.trim() || (isOllama ? 'llama3.2-vision' : 'gpt-4o-mini');
    const apiKey = config.apiKey.trim();

    if (!isOllama && !apiKey) {
      throw new Error('OpenAI API key is required.');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              {
                type: 'image_url',
                image_url: {
                  url: `data:${clean.mimeType};base64,${clean.base64}`,
                },
              },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`${config.mode} API error (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = json.choices?.[0]?.message?.content ?? '';
    const parsed = parseAiVisionJson(rawText);
    parsed.engineUsed = `${config.mode}:${model}`;
    return parsed;
  }

  throw new Error(`AI recognition cannot run in "${config.mode}" mode.`);
}
