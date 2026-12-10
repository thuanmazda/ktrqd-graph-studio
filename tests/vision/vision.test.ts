import { describe, expect, it, vi } from 'vitest';
import {
  bradleyAdaptiveThreshold,
  classifyFreehandStroke,
  contrastStretch,
  detectGraphFromBinary,
  maskApiKey,
  morphologicalClose,
  parseAiVisionJson,
  recognizeGraphWithAI,
  rgbaToGrayscale,
  testAiProviderConnection,
} from '@/vision';

function drawCircleRing(
  buf: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  thickness = 3,
  gapAngleRad?: number,
): void {
  const rMin = radius - thickness / 2;
  const rMax = radius + thickness / 2;
  for (let y = Math.max(0, Math.floor(cy - rMax - 2)); y <= Math.min(height - 1, Math.ceil(cy + rMax + 2)); y++) {
    for (let x = Math.max(0, Math.floor(cx - rMax - 2)); x <= Math.min(width - 1, Math.ceil(cx + rMax + 2)); x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d >= rMin && d <= rMax) {
        if (gapAngleRad !== undefined) {
          const ang = Math.atan2(y - cy, x - cx);
          const diff = Math.abs(Math.atan2(Math.sin(ang - gapAngleRad), Math.cos(ang - gapAngleRad)));
          if (diff < 0.05) continue; // Small 1-2px gap in circle perimeter
        }
        buf[y * width + x] = 1;
      }
    }
  }
}

function drawThickLine(
  buf: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  halfWidth = 1.4,
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  const rCeil = Math.ceil(halfWidth);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dy * dy <= halfWidth * halfWidth + 0.3) {
          const gx = Math.round(px + dx);
          const gy = Math.round(py + dy);
          if (gx >= 0 && gx < width && gy >= 0 && gy < height) {
            buf[gy * width + gx] = 1;
          }
        }
      }
    }
  }
}

function drawDirectedEdge(
  buf: Uint8Array,
  width: number,
  height: number,
  u: { x: number; y: number; r: number },
  v: { x: number; y: number; r: number },
): void {
  const dx = v.x - u.x;
  const dy = v.y - u.y;
  const dist = Math.hypot(dx, dy);
  const ux = dx / dist;
  const uy = dy / dist;

  const sx = u.x + ux * (u.r + 1);
  const sy = u.y + uy * (u.r + 1);
  const ex = v.x - ux * (v.r + 1);
  const ey = v.y - uy * (v.r + 1);

  drawThickLine(buf, width, height, sx, sy, ex, ey, 1.5);

  // Draw crisp arrowhead wings near target v
  const angle = Math.atan2(dy, dx);
  const headLen = 15;
  const wing1X = ex - headLen * Math.cos(angle - Math.PI / 6);
  const wing1Y = ey - headLen * Math.sin(angle - Math.PI / 6);
  const wing2X = ex - headLen * Math.cos(angle + Math.PI / 6);
  const wing2Y = ey - headLen * Math.sin(angle + Math.PI / 6);

  drawThickLine(buf, width, height, ex, ey, wing1X, wing1Y, 1.6);
  drawThickLine(buf, width, height, ex, ey, wing2X, wing2Y, 1.6);
  drawThickLine(buf, width, height, wing1X, wing1Y, wing2X, wing2Y, 1.4);
}

describe('preprocessing: Bradley adaptive threshold & morphological helpers', () => {
  it('handles uneven lighting across a synthetic image without losing strokes in shadows or highlights', () => {
    const width = 200;
    const height = 100;
    const gray = new Uint8Array(width * height);

    // Uneven illumination gradient: bright (245) on left -> dark shadow (105) on right
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const bg = Math.round(245 - (x / (width - 1)) * 140);
        gray[y * width + x] = bg;
      }
    }

    // Draw a dark ink stroke on the bright left side AND on the shadowed right side
    for (let y = 30; y <= 70; y++) {
      for (let dx = -1; dx <= 1; dx++) {
        gray[y * width + (40 + dx)] = Math.max(0, gray[y * width + (40 + dx)] - 95);
        gray[y * width + (160 + dx)] = Math.max(0, gray[y * width + (160 + dx)] - 65);
      }
    }

    const stretched = contrastStretch(gray);
    const binary = bradleyAdaptiveThreshold(stretched, width, height, {
      windowSize: 25,
      t: 0.15,
    });

    // Both strokes detected as foreground ink (1)
    expect(binary[50 * width + 40]).toBe(1);
    expect(binary[50 * width + 160]).toBe(1);

    // Pure background on both bright and dark sides remains 0
    expect(binary[10 * width + 15]).toBe(0);
    expect(binary[10 * width + 185]).toBe(0);
  });

  it('converts RGBA to grayscale and supports invert mode for chalk-on-dark images', () => {
    const width = 60;
    const height = 60;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = 25;
      rgba[i * 4 + 1] = 25;
      rgba[i * 4 + 2] = 25;
      rgba[i * 4 + 3] = 255;
    }
    // White chalk pixel block at center
    for (let y = 26; y <= 34; y++) {
      for (let x = 28; x <= 31; x++) {
        const idx = (y * width + x) * 4;
        rgba[idx] = 240;
        rgba[idx + 1] = 240;
        rgba[idx + 2] = 240;
      }
    }

    const gray = rgbaToGrayscale(rgba, width, height);
    const bin = bradleyAdaptiveThreshold(gray, width, height, { invert: true, windowSize: 21 });
    expect(bin[30 * width + 30]).toBe(1);
    expect(bin[5 * width + 5]).toBe(0);
  });

  it('seals 1-2px gaps using morphologicalClose', () => {
    const w = 11;
    const h = 11;
    const bin = new Uint8Array(w * h);
    for (let x = 1; x <= 9; x++) {
      if (x !== 5) bin[5 * w + x] = 1; // 1px gap at x=5
    }
    const closed = morphologicalClose(bin, w, h, 1);
    expect(closed[5 * w + 5]).toBe(1);
  });
});

describe('localCvRecognizer: detectGraphFromBinary', () => {
  it('detects all 3 nodes and 3 directed edges on a synthetically drawn directed triangle', () => {
    const width = 480;
    const height = 360;
    const binary = new Uint8Array(width * height);

    const n1 = { x: 110, y: 95, r: 26 };
    const n2 = { x: 370, y: 95, r: 26 };
    const n3 = { x: 240, y: 275, r: 26 };

    // Leave a small gap on n1 to verify 3x3 morphological closing heals it
    drawCircleRing(binary, width, height, n1.x, n1.y, n1.r, 3.2, 0.4);
    drawCircleRing(binary, width, height, n2.x, n2.y, n2.r, 3.2);
    drawCircleRing(binary, width, height, n3.x, n3.y, n3.r, 3.2);

    // Directed triangle: n1 -> n2, n2 -> n3, n1 -> n3
    drawDirectedEdge(binary, width, height, n1, n2);
    drawDirectedEdge(binary, width, height, n2, n3);
    drawDirectedEdge(binary, width, height, n1, n3);

    // Add a disconnected weight blob near midpoint of n1 -> n2
    drawThickLine(binary, width, height, 236, 60, 244, 60, 1.5);
    drawThickLine(binary, width, height, 244, 60, 238, 74, 1.5);

    const result = detectGraphFromBinary(binary, width, height);

    expect(result.nodes).toHaveLength(3);
    expect(result.directed).toBe(true);
    expect(result.edges).toHaveLength(3);

    const findNearestNodeId = (target: { x: number; y: number }) => {
      let bestId = '';
      let bestDist = Infinity;
      for (const n of result.nodes) {
        const d = Math.hypot(n.x - target.x, n.y - target.y);
        if (d < bestDist) {
          bestDist = d;
          bestId = n.id;
        }
      }
      expect(bestDist).toBeLessThan(8);
      return bestId;
    };

    const id1 = findNearestNodeId(n1);
    const id2 = findNearestNodeId(n2);
    const id3 = findNearestNodeId(n3);

    const edgeKeys = result.edges.map((e) => `${e.from}->${e.to}`);
    expect(edgeKeys).toContain(`${id1}->${id2}`);
    expect(edgeKeys).toContain(`${id2}->${id3}`);
    expect(edgeKeys).toContain(`${id1}->${id3}`);
    expect(result.weightRegions.length).toBeGreaterThanOrEqual(1);
  });
});

describe('freehandStrokeRecognizer: classifyFreehandStroke', () => {
  const existingNodes = [
    { id: '1', x: 100, y: 120, radius: 24 },
    { id: '2', x: 320, y: 240, radius: 24 },
  ];

  it('classifies a closed hand-drawn circle stroke as a node', () => {
    const cx = 220;
    const cy = 140;
    const r = 28;
    const points = Array.from({ length: 32 }, (_, i) => {
      const theta = (i / 31) * Math.PI * 2;
      return {
        x: cx + Math.cos(theta) * r + (i % 2 === 0 ? 1 : -1),
        y: cy + Math.sin(theta) * r,
      };
    });

    const action = classifyFreehandStroke(points, existingNodes);
    expect(action.kind).toBe('node');
    if (action.kind === 'node') {
      expect(Math.abs(action.x - cx)).toBeLessThanOrEqual(4);
      expect(Math.abs(action.y - cy)).toBeLessThanOrEqual(4);
      expect(action.radius).toBeGreaterThanOrEqual(22);
      expect(action.radius).toBeLessThanOrEqual(34);
    }
  });

  it('classifies a line stroke connecting two existing nodes as an edge', () => {
    const points = Array.from({ length: 16 }, (_, i) => {
      const t = i / 15;
      return {
        x: 112 + (308 - 112) * t,
        y: 125 + (232 - 125) * t,
      };
    });

    const action = classifyFreehandStroke(points, existingNodes);
    expect(action).toEqual({
      kind: 'edge',
      fromId: '1',
      toId: '2',
    });
  });

  it('returns none for short accidental clicks or open strokes in empty space', () => {
    expect(
      classifyFreehandStroke(
        [
          { x: 450, y: 100 },
          { x: 455, y: 103 },
          { x: 458, y: 105 },
        ],
        existingNodes,
      ),
    ).toEqual({ kind: 'none' });
  });
});

describe('aiVisionRecognizer: parseAiVisionJson', () => {
  it('parses clean JSON and normalizes [0..1000] coordinates onto 800x520', () => {
    const raw = JSON.stringify({
      directed: true,
      nodes: [
        { id: '1', label: 'A', x: 250, y: 500, confidence: 0.95 },
        { id: '2', label: 'B', x: 750, y: 500, confidence: 0.92 },
      ],
      edges: [{ from: '1', to: '2', weight: 7, directed: true }],
    });

    const res = parseAiVisionJson(raw);
    expect(res.imageWidth).toBe(800);
    expect(res.imageHeight).toBe(520);
    expect(res.directed).toBe(true);
    expect(res.nodes[0]).toMatchObject({ id: '1', label: 'A', x: 200, y: 260 });
    expect(res.nodes[1]).toMatchObject({ id: '2', label: 'B', x: 600, y: 260 });
    expect(res.edges).toHaveLength(1);
    expect(res.edges[0]).toMatchObject({ from: '1', to: '2', weight: 7, directed: true });
  });

  it('parses markdown-fenced ```json blocks and handles edge cases gracefully', () => {
    const fenced = [
      'Here is the extracted graph:',
      '```json',
      '{',
      '  "directed": false,',
      '  "nodes": [',
      '    { "id": "S", "label": "S", "x": 0, "y": 0 },',
      '    { "id": "S", "label": "T", "x": 1000, "y": 1000 }',
      '  ],',
      '  "edges": [',
      '    { "source": "S", "target": "T", "weight": "bad" },',
      '    { "from": "S", "to": "MISSING", "weight": 5 }',
      '  ]',
      '}',
      '```',
    ].join('\n');

    const res = parseAiVisionJson(fenced, 800, 520);
    expect(res.nodes).toHaveLength(2);
    // Clamped inside [24, target - 24]
    expect(res.nodes[0].x).toBe(24);
    expect(res.nodes[0].y).toBe(24);
    expect(res.nodes[1].id).toBe('S_2');
    expect(res.nodes[1].x).toBe(776);
    expect(res.nodes[1].y).toBe(496);
    // Label fallback resolved "T" -> "S_2", invalid weight defaulted to 1, dangling edge dropped
    expect(res.edges).toHaveLength(1);
    expect(res.edges[0]).toMatchObject({ from: 'S', to: 'S_2', weight: 1, directed: false });
    expect(res.warnings.length).toBeGreaterThanOrEqual(3);
  });

  it('strips <think> reasoning blocks and preserves antiparallel directed edges', () => {
    const rawWithThink = [
      '<think>Inspecting curved arrows between 1 and 2, and between 4 and 5.</think>',
      '```json',
      JSON.stringify({
        directed: true,
        nodes: [
          { id: '1', label: '1', x: 100, y: 500 },
          { id: '2', label: '2', x: 350, y: 150 },
        ],
        edges: [
          { from: '1', to: '2', weight: 2, directed: true },
          { from: '2', to: '1', weight: 1, directed: true },
        ],
        warnings: [],
      }),
      '```',
    ].join('\n');

    const res = parseAiVisionJson(rawWithThink);
    expect(res.directed).toBe(true);
    expect(res.nodes).toHaveLength(2);
    expect(res.edges).toHaveLength(2);
    expect(res.edges[0]).toMatchObject({ from: '1', to: '2', weight: 2, directed: true });
    expect(res.edges[1]).toMatchObject({ from: '2', to: '1', weight: 1, directed: true });
  });
});

describe('OpenRouter & API Key helpers', () => {
  it('masks API keys safely without exposing the middle secret', () => {
    expect(maskApiKey('')).toBe('');
    expect(maskApiKey('short')).toBe('••••');
    expect(maskApiKey('sk-or-v1-abcdefghijklmnopqrstuvwxyz1234')).toBe('sk-or-••••1234');
  });

  it('sends OpenRouter headers, max_tokens and parses array-part content', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify({
                      directed: true,
                      nodes: [
                        { id: '1', label: '1', x: 120, y: 500 },
                        { id: '2', label: '2', x: 820, y: 500 },
                      ],
                      edges: [{ from: '1', to: '2', weight: 5, directed: true }],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    try {
      const res = await recognizeGraphWithAI(
        'data:image/png;base64,AAAA',
        'image/png',
        {
          mode: 'openrouter',
          apiKey: 'sk-or-v1-test-token-0000',
          baseUrl: 'https://openrouter.ai/api/v1',
          model: 'nvidia/nemotron-3.5-super-vl:free',
        },
        true,
      );

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0]!;
      expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer sk-or-v1-test-token-0000');
      expect(headers['X-Title']).toBe('KTRQD Graph Studio');
      const body = JSON.parse(String(init?.body ?? '{}')) as { max_tokens?: number; model?: string };
      expect(body.model).toBe('nvidia/nemotron-3.5-super-vl:free');
      expect(body.max_tokens).toBe(16384);
      expect(res.engineUsed).toBe('openrouter:nvidia/nemotron-3.5-super-vl:free');
      expect(res.edges[0]).toMatchObject({ from: '1', to: '2', weight: 5 });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('validates OpenRouter API key via /auth/key on testAiProviderConnection', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { label: 'demo', is_free_tier: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

    try {
      const okRes = await testAiProviderConnection({
        mode: 'openrouter',
        apiKey: 'sk-or-v1-valid',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'nvidia/nemotron-3.5-super-vl:free',
      });
      expect(okRes.ok).toBe(true);
      expect(okRes.detail).toContain('OpenRouter');

      const badRes = await testAiProviderConnection({
        mode: 'openrouter',
        apiKey: 'sk-or-v1-invalid',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'nvidia/nemotron-3.5-super-vl:free',
      });
      expect(badRes.ok).toBe(false);
      expect(badRes.detail).toContain('401');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
