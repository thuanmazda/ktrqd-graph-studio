import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT || 3000);
const APP_VERSION = '1.1.2';

interface NormalizedNode {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
  confidence: number;
}

interface NormalizedEdge {
  id: string;
  from: string;
  to: string;
  weight: number;
  directed: boolean;
  confidence: number;
}

interface StructuredGraphResponse {
  directed: boolean;
  nodes: NormalizedNode[];
  edges: NormalizedEdge[];
  warnings: string[];
  engineUsed: string;
  imageWidth: number;
  imageHeight: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function stripDataUrlPrefix(
  imageBase64: string,
  fallbackMime: string,
): { base64: string; mimeType: string } {
  const match = imageBase64.match(/^data:([^;]+);base64,(.+)$/i);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  return { mimeType: fallbackMime || 'image/png', base64: imageBase64 };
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

function extractJsonText(rawText: string): string {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!withoutThink) {
    throw new Error('Empty AI vision response');
  }
  const fenceMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  const firstBrace = withoutThink.indexOf('{');
  const lastBrace = withoutThink.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return withoutThink.slice(firstBrace, lastBrace + 1);
  }
  return withoutThink;
}

function extractOpenAIMessageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'text' in part) {
          const text = (part as { text?: unknown }).text;
          return typeof text === 'string' ? text : '';
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function normalizeVisionPayload(
  rawText: string,
  engineUsed: string,
  targetWidth = 800,
  targetHeight = 520,
): StructuredGraphResponse {
  const parsed = JSON.parse(extractJsonText(rawText)) as {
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

  const nodes: NormalizedNode[] = [];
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
    const x = Number.isFinite(rawX)
      ? clamp(Math.round(rawX * scaleX), 24, targetWidth - 24)
      : Math.round(targetWidth / 2);
    const y = Number.isFinite(rawY)
      ? clamp(Math.round(rawY * scaleY), 24, targetHeight - 24)
      : Math.round(targetHeight / 2);

    const rawRadius = Number(rn.radius);
    const radius =
      Number.isFinite(rawRadius) && rawRadius > 4
        ? clamp(Math.round(rawRadius), 14, 48)
        : 24;

    const rawConf = Number(rn.confidence);
    const confidence = Number.isFinite(rawConf)
      ? Number(clamp(rawConf, 0, 1).toFixed(2))
      : 0.9;

    nodes.push({ id, label: rawLabel, x, y, radius, confidence });
  });

  const graphDirected =
    typeof parsed.directed === 'boolean'
      ? parsed.directed
      : rawEdges.some((e) => e.directed === true);

  const edges: NormalizedEdge[] = [];
  rawEdges.forEach((re, idx) => {
    const rawFrom = String(re.from ?? re.source ?? '').trim();
    const rawTo = String(re.to ?? re.target ?? '').trim();
    const from = idSet.has(rawFrom) ? rawFrom : labelToId.get(rawFrom);
    const to = idSet.has(rawTo) ? rawTo : labelToId.get(rawTo);
    if (!from || !to) {
      warnings.push(`Skipped edge #${idx + 1} with unresolved endpoints ("${rawFrom}" -> "${rawTo}").`);
      return;
    }

    const numWeight = Number(re.weight ?? re.capacity ?? 1);
    const weight = Number.isFinite(numWeight) ? numWeight : 1;
    const directed = typeof re.directed === 'boolean' ? re.directed : graphDirected;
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
    directed: graphDirected,
    nodes,
    edges,
    warnings,
    engineUsed,
    imageWidth: targetWidth,
    imageHeight: targetHeight,
  };
}

async function recognizeWithGemini(
  apiKey: string,
  base64: string,
  mimeType: string,
  prompt: string,
  requestedModel?: string,
): Promise<StructuredGraphResponse> {
  const model = requestedModel?.trim() || process.env.VISION_MODEL?.trim() || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const upstream = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: base64 } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    }),
  });

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => upstream.statusText);
    throw new Error(`Gemini upstream error (${upstream.status}): ${detail}`);
  }

  const payload = (await upstream.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  return normalizeVisionPayload(rawText, `server-proxy:gemini:${model}`);
}

async function recognizeWithOpenAI(
  apiKey: string,
  base64: string,
  mimeType: string,
  prompt: string,
  requestedModel?: string,
  providerKind: 'openai' | 'openrouter' = 'openai',
): Promise<StructuredGraphResponse> {
  const isOpenRouter = providerKind === 'openrouter';
  const defaultBase = isOpenRouter ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1';
  const defaultModel = isOpenRouter ? 'nvidia/nemotron-3.5-super-vl:free' : 'gpt-4o-mini';
  const baseUrl = (
    process.env.OPENAI_BASE_URL?.trim() || defaultBase
  )
    .replace(/\/$/, '')
    .replace(/\/chat\/completions$/i, '');
  const model = requestedModel?.trim() || process.env.VISION_MODEL?.trim() || defaultModel;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (isOpenRouter || baseUrl.includes('openrouter.ai')) {
    headers['HTTP-Referer'] = 'https://ktrqd-graph-studio.onrender.com';
    headers['X-Title'] = 'KTRQD Graph Studio';
  }

  const upstream = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: isOpenRouter || baseUrl.includes('openrouter.ai') ? 16384 : 4096,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: { url: `data:${mimeType};base64,${base64}` },
            },
          ],
        },
      ],
    }),
  });

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => upstream.statusText);
    throw new Error(`${providerKind} upstream error (${upstream.status}): ${detail}`);
  }

  const payload = (await upstream.json()) as {
    choices?: Array<{ message?: { content?: unknown; reasoning?: unknown } }>;
  };
  const msg = payload.choices?.[0]?.message;
  let rawText = extractOpenAIMessageText(msg?.content);
  if (!rawText.trim() && typeof msg?.reasoning === 'string' && msg.reasoning.includes('{')) {
    rawText = msg.reasoning;
  }
  return normalizeVisionPayload(rawText, `server-proxy:${providerKind}:${model}`);
}

const app = express();
app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '8mb' }));

app.get('/health', (_req: Request, res: Response) => {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY?.trim());
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const provider = hasGemini
    ? 'gemini'
    : hasOpenRouter
      ? 'openrouter'
      : hasOpenAI
        ? 'openai'
        : 'none';

  res.status(200).json({
    status: 'ok',
    version: APP_VERSION,
    aiVisionConfigured: hasGemini || hasOpenAI || hasOpenRouter,
    provider,
    providers: {
      gemini: hasGemini,
      openai: hasOpenAI,
      openrouter: hasOpenRouter,
    },
  });
});

app.post('/api/recognize', async (req: Request, res: Response) => {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  if (!geminiKey && !openrouterKey && !openaiKey) {
    res.status(501).json({
      error:
        'Chưa cấu hình GEMINI_API_KEY, OPENROUTER_API_KEY hoặc OPENAI_API_KEY trên máy chủ. Vui lòng dùng chế độ Offline OCR hoặc nhập API key trong Cài đặt. / Server AI Vision key is not configured (missing GEMINI_API_KEY, OPENROUTER_API_KEY, or OPENAI_API_KEY). Use Offline OCR mode or configure a client key in Settings.',
    });
    return;
  }

  const body = (req.body ?? {}) as {
    imageBase64?: unknown;
    mimeType?: unknown;
    model?: unknown;
    directedHint?: unknown;
  };

  if (typeof body.imageBase64 !== 'string' || body.imageBase64.trim().length === 0) {
    res.status(400).json({
      error: 'Thiếu trường imageBase64 hợp lệ. / Missing valid imageBase64 field.',
    });
    return;
  }

  const fallbackMime = typeof body.mimeType === 'string' ? body.mimeType : 'image/png';
  const clean = stripDataUrlPrefix(body.imageBase64.trim(), fallbackMime);
  const directedHint = typeof body.directedHint === 'boolean' ? body.directedHint : undefined;
  const requestedModel = typeof body.model === 'string' ? body.model : undefined;
  const prompt = buildVisionPrompt(directedHint);

  try {
    const result = geminiKey
      ? await recognizeWithGemini(geminiKey, clean.base64, clean.mimeType, prompt, requestedModel)
      : openrouterKey
        ? await recognizeWithOpenAI(
            openrouterKey,
            clean.base64,
            clean.mimeType,
            prompt,
            requestedModel,
            'openrouter',
          )
        : await recognizeWithOpenAI(
            openaiKey!,
            clean.base64,
            clean.mimeType,
            prompt,
            requestedModel,
            'openai',
          );
    res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown AI recognition error';
    res.status(502).json({ error: message });
  }
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

if (fs.existsSync(DIST_DIR)) {
  app.use(
    express.static(DIST_DIR, {
      maxAge: '1d',
      setHeaders(res, filePath) {
        if (path.basename(filePath) === 'index.html') {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );

  app.get('*', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`KTRQD Graph Studio server listening on http://localhost:${PORT}`);
});
