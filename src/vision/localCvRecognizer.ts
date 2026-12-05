import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import {
  extractImageDataFromElement,
  morphologicalClose,
  preprocessImageToBinary,
  renderBinaryToDataUrl,
} from './preprocessing';
import {
  DEFAULT_PREPROCESS_OPTIONS,
  type PreprocessOptions,
  type RecognitionResult,
  type RecognizedEdge,
  type RecognizedNode,
} from './types';

export interface DetectBinaryOptions {
  directed?: boolean;
}

export interface DetectedWeightRegion {
  edgeIndex: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
}

export interface BinaryGraphDetection {
  nodes: RecognizedNode[];
  edges: RecognizedEdge[];
  directed: boolean;
  warnings: string[];
  closedBinary: Uint8Array;
  edgeMaskBinary: Uint8Array;
  weightRegions: DetectedWeightRegion[];
}

interface RawCavityCandidate {
  compId: number;
  cx: number;
  cy: number;
  radius: number;
  filledArea: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  confidence: number;
}

interface InkComponent {
  id: number;
  pixels: number[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
}

let sharedOcrWorkerPromise: Promise<Worker> | null = null;
let ocrParameterQueue: Promise<void> = Promise.resolve();

async function getSharedOcrWorker(): Promise<Worker> {
  if (!sharedOcrWorkerPromise) {
    sharedOcrWorkerPromise = createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: './ocr/worker.min.js',
      corePath: './ocr/',
      langPath: './ocr',
      cacheMethod: 'none',
      workerBlobURL: false,
      gzip: true,
    }).catch((err) => {
      sharedOcrWorkerPromise = null;
      throw err;
    });
  }
  return sharedOcrWorkerPromise;
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function segmentCrossesOtherNode(
  u: RecognizedNode,
  v: RecognizedNode,
  allNodes: RecognizedNode[],
): boolean {
  for (const w of allNodes) {
    if (w.id === u.id || w.id === v.id) continue;
    const d = pointToSegmentDist(w.x, w.y, u.x, u.y, v.x, v.y);
    if (d < w.radius * 1.15) {
      return true;
    }
  }
  return false;
}

/**
 * Pure binary-image graph topology & arrowhead detector.
 * Operates solely on typed arrays so it runs cleanly in both Node/Vitest and Browser.
 */
export function detectGraphFromBinary(
  binary: Uint8Array,
  width: number,
  height: number,
  options: DetectBinaryOptions = {},
): BinaryGraphDetection {
  const warnings: string[] = [];
  const totalPixels = width * height;
  if (width <= 0 || height <= 0 || binary.length !== totalPixels) {
    return {
      nodes: [],
      edges: [],
      directed: options.directed ?? false,
      warnings: ['Invalid binary image dimensions'],
      closedBinary: new Uint8Array(0),
      edgeMaskBinary: new Uint8Array(0),
      weightRegions: [],
    };
  }

  // 1. Small 3x3 morphological closing so hand-drawn circles with 1-3px gaps seal cleanly.
  const closed = morphologicalClose(binary, width, height, 1);

  // 2. Find 4-connected background (0) cavities enclosed by foreground ink (1).
  const cavityLabels = new Int32Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  const candidates: RawCavityCandidate[] = [];
  const minArea = Math.max(110, Math.round(totalPixels * 0.0004));
  const maxArea = Math.round(totalPixels * 0.22);

  let nextCompId = 1;
  for (let start = 0; start < totalPixels; start++) {
    if (closed[start] !== 0 || cavityLabels[start] !== 0) continue;

    const compId = nextCompId++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    cavityLabels[start] = compId;

    let touchesBorder = false;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let count = 0;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;
      count++;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        touchesBorder = true;
      }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x > 0) {
        const n = idx - 1;
        if (closed[n] === 0 && cavityLabels[n] === 0) {
          cavityLabels[n] = compId;
          queue[tail++] = n;
        }
      }
      if (x + 1 < width) {
        const n = idx + 1;
        if (closed[n] === 0 && cavityLabels[n] === 0) {
          cavityLabels[n] = compId;
          queue[tail++] = n;
        }
      }
      if (y > 0) {
        const n = idx - width;
        if (closed[n] === 0 && cavityLabels[n] === 0) {
          cavityLabels[n] = compId;
          queue[tail++] = n;
        }
      }
      if (y + 1 < height) {
        const n = idx + width;
        if (closed[n] === 0 && cavityLabels[n] === 0) {
          cavityLabels[n] = compId;
          queue[tail++] = n;
        }
      }
    }

    if (touchesBorder || count < 40 || count > maxArea) continue;

    const bboxW = maxX - minX + 1;
    const bboxH = maxY - minY + 1;
    const aspect = bboxW / Math.max(1, bboxH);
    if (aspect < 0.45 || aspect > 2.1) continue;

    // Fill any interior label holes inside this cavity via exterior flood-fill on a 1px padded bbox.
    const pMinX = Math.max(0, minX - 1);
    const pMinY = Math.max(0, minY - 1);
    const pMaxX = Math.min(width - 1, maxX + 1);
    const pMaxY = Math.min(height - 1, maxY + 1);
    const pw = pMaxX - pMinX + 1;
    const ph = pMaxY - pMinY + 1;
    const pTotal = pw * ph;
    const visited = new Uint8Array(pTotal);
    const pQueue = new Int32Array(pTotal);
    let pHead = 0;
    let pTail = 0;

    for (let ly = 0; ly < ph; ly++) {
      for (let lx = 0; lx < pw; lx++) {
        if (lx !== 0 && ly !== 0 && lx !== pw - 1 && ly !== ph - 1) continue;
        const gx = pMinX + lx;
        const gy = pMinY + ly;
        const gIdx = gy * width + gx;
        const lIdx = ly * pw + lx;
        if (cavityLabels[gIdx] !== compId && visited[lIdx] === 0) {
          visited[lIdx] = 1;
          pQueue[pTail++] = lIdx;
        }
      }
    }

    while (pHead < pTail) {
      const lIdx = pQueue[pHead++];
      const lx = lIdx % pw;
      const ly = (lIdx - lx) / pw;
      const neighbors = [
        lx > 0 ? lIdx - 1 : -1,
        lx + 1 < pw ? lIdx + 1 : -1,
        ly > 0 ? lIdx - pw : -1,
        ly + 1 < ph ? lIdx + pw : -1,
      ];
      for (const nl of neighbors) {
        if (nl < 0 || visited[nl] !== 0) continue;
        const nlx = nl % pw;
        const nly = (nl - nlx) / pw;
        const gIdx = (pMinY + nly) * width + (pMinX + nlx);
        if (cavityLabels[gIdx] !== compId) {
          visited[nl] = 1;
          pQueue[pTail++] = nl;
        }
      }
    }

    let filledArea = 0;
    let sumX = 0;
    let sumY = 0;
    const boundaryXs: number[] = [];
    const boundaryYs: number[] = [];

    for (let ly = 0; ly < ph; ly++) {
      for (let lx = 0; lx < pw; lx++) {
        const lIdx = ly * pw + lx;
        if (visited[lIdx] !== 0) continue;
        const gx = pMinX + lx;
        const gy = pMinY + ly;
        filledArea++;
        sumX += gx;
        sumY += gy;

        const isOuterBoundary =
          (lx > 0 && visited[lIdx - 1] === 1) ||
          (lx + 1 < pw && visited[lIdx + 1] === 1) ||
          (ly > 0 && visited[lIdx - pw] === 1) ||
          (ly + 1 < ph && visited[lIdx + pw] === 1);
        if (isOuterBoundary) {
          boundaryXs.push(gx);
          boundaryYs.push(gy);
        }
      }
    }

    if (filledArea < minArea || filledArea > maxArea) continue;

    const cx = sumX / filledArea;
    const cy = sumY / filledArea;
    const extent = filledArea / (bboxW * bboxH);
    // Reject enclosed triangular / polygonal faces formed between edges (triangle extent <= 0.50).
    if (extent < 0.52) continue;

    let rMax = 0;
    const dists: number[] = [];
    for (let i = 0; i < boundaryXs.length; i++) {
      const d = Math.hypot(boundaryXs[i] - cx, boundaryYs[i] - cy);
      dists.push(d);
      if (d > rMax) rMax = d;
    }
    if (rMax < 6 || rMax > Math.min(width, height) * 0.25) continue;

    // Circumscribed circle fill ratio: ~0.70-1.0 for circles/ovals vs ~0.41 for triangles.
    const circumFill = filledArea / (Math.PI * rMax * rMax);
    if (circumFill < 0.50) continue;

    const eqRadius = Math.sqrt(filledArea / Math.PI);
    const meanDist = dists.reduce((acc, d) => acc + d, 0) / Math.max(1, dists.length);
    let variance = 0;
    for (const d of dists) variance += (d - meanDist) * (d - meanDist);
    const cv = Math.sqrt(variance / Math.max(1, dists.length)) / Math.max(1, meanDist);
    if (cv > 0.28) continue;

    const aspectPenalty = Math.abs(1 - Math.min(aspect, 1 / aspect));
    const confidence = Math.max(
      0.55,
      Math.min(0.99, 0.96 - cv * 0.8 - aspectPenalty * 0.15),
    );

    candidates.push({
      compId,
      cx,
      cy,
      radius: Math.max(10, Math.round(eqRadius + 2)),
      filledArea,
      minX,
      minY,
      maxX,
      maxY,
      confidence,
    });
  }

  // Merge duplicate / concentric cavities within 0.7 * (r1 + r2), keeping larger cavity first.
  candidates.sort((a, b) => b.filledArea - a.filledArea);
  const mergedCandidates: RawCavityCandidate[] = [];
  for (const cand of candidates) {
    const duplicate = mergedCandidates.some((existing) => {
      const dist = Math.hypot(cand.cx - existing.cx, cand.cy - existing.cy);
      return dist <= 0.7 * (cand.radius + existing.radius) || dist <= existing.radius;
    });
    if (!duplicate) {
      mergedCandidates.push(cand);
    }
  }

  // Order nodes cleanly in reading order (top-to-bottom bands, then left-to-right).
  mergedCandidates.sort((a, b) => {
    const rowDiff = Math.round(a.cy / 45) - Math.round(b.cy / 45);
    return rowDiff !== 0 ? rowDiff : a.cx - b.cx;
  });

  const nodes: RecognizedNode[] = mergedCandidates.map((c, idx) => {
    const id = String(idx + 1);
    return {
      id,
      label: id,
      x: Math.round(c.cx),
      y: Math.round(c.cy),
      radius: c.radius,
      confidence: Number(c.confidence.toFixed(2)),
    };
  });

  if (nodes.length === 0) {
    warnings.push('No circular node regions detected in binary image.');
    return {
      nodes: [],
      edges: [],
      directed: options.directed ?? false,
      warnings,
      closedBinary: closed,
      edgeMaskBinary: new Uint8Array(closed),
      weightRegions: [],
    };
  }

  // 3. Mask out detected node discs (radius * 1.18) before extracting edges & weights.
  const edgeMaskBinary = new Uint8Array(closed);
  for (const node of nodes) {
    const maskR = Math.max(node.radius * 1.18, node.radius + 3);
    const maskRSq = maskR * maskR;
    const x0 = Math.max(0, Math.floor(node.x - maskR));
    const x1 = Math.min(width - 1, Math.ceil(node.x + maskR));
    const y0 = Math.max(0, Math.floor(node.y - maskR));
    const y1 = Math.min(height - 1, Math.ceil(node.y + maskR));
    for (let y = y0; y <= y1; y++) {
      const dy = y - node.y;
      const rowOff = y * width;
      for (let x = x0; x <= x1; x++) {
        const dx = x - node.x;
        if (dx * dx + dy * dy <= maskRSq) {
          edgeMaskBinary[rowOff + x] = 0;
        }
      }
    }
  }

  // 4. Find 8-connected foreground components in the masked binary image.
  const inkLabels = new Int32Array(totalPixels);
  const inkComps: InkComponent[] = [];
  let nextInkId = 1;

  for (let start = 0; start < totalPixels; start++) {
    if (edgeMaskBinary[start] !== 1 || inkLabels[start] !== 0) continue;

    const compId = nextInkId++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    inkLabels[start] = compId;

    const pixels: number[] = [];
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let sumX = 0;
    let sumY = 0;

    while (head < tail) {
      const idx = queue[head++];
      pixels.push(idx);
      const x = idx % width;
      const y = (idx - x) / width;
      sumX += x;
      sumY += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        const nRow = ny * width;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const nIdx = nRow + nx;
          if (edgeMaskBinary[nIdx] === 1 && inkLabels[nIdx] === 0) {
            inkLabels[nIdx] = compId;
            queue[tail++] = nIdx;
          }
        }
      }
    }

    if (pixels.length < 6) continue;
    inkComps.push({
      id: compId,
      pixels,
      minX,
      minY,
      maxX,
      maxY,
      cx: sumX / pixels.length,
      cy: sumY / pixels.length,
    });
  }

  const edges: RecognizedEdge[] = [];
  const edgePairSeen = new Set<string>();
  const nonEdgeBlobs: InkComponent[] = [];
  let edgeCounter = 1;

  const addCandidateEdge = (
    u: RecognizedNode,
    v: RecognizedNode,
    compPixels: number[],
  ) => {
    const dx = v.x - u.x;
    const dy = v.y - u.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= u.radius + v.radius + 4) return;

    const tx = dx / dist;
    const ty = dy / dist;
    const nx = -ty;
    const ny = tx;

    const startDist = Math.max(u.radius * 1.18, u.radius + 3);
    const endDist = dist - Math.max(v.radius * 1.18, v.radius + 3);
    const span = endDist - startDist;
    if (span <= 8) return;

    const corridorLimit = Math.max(20, dist * 0.16);
    let uMass = 0;
    let vMass = 0;
    let midMass = 0;
    let uMinPerp = Infinity;
    let uMaxPerp = -Infinity;
    let vMinPerp = Infinity;
    let vMaxPerp = -Infinity;
    let midMinPerp = Infinity;
    let midMaxPerp = -Infinity;

    for (const idx of compPixels) {
      const px = idx % width;
      const py = (idx - px) / width;
      const rx = px - u.x;
      const ry = py - u.y;
      const along = rx * tx + ry * ty;
      const perp = rx * nx + ry * ny;
      if (Math.abs(perp) > corridorLimit) continue;

      const s = (along - startDist) / span;
      if (s < -0.05 || s > 1.05) continue;

      if (s <= 0.18) {
        uMass++;
        if (perp < uMinPerp) uMinPerp = perp;
        if (perp > uMaxPerp) uMaxPerp = perp;
      } else if (s >= 0.82) {
        vMass++;
        if (perp < vMinPerp) vMinPerp = perp;
        if (perp > vMaxPerp) vMaxPerp = perp;
      } else if (s >= 0.32 && s <= 0.68) {
        midMass++;
        if (perp < midMinPerp) midMinPerp = perp;
        if (perp > midMaxPerp) midMaxPerp = perp;
      }
    }

    const uSpread = uMass > 0 ? uMaxPerp - uMinPerp : 0;
    const vSpread = vMass > 0 ? vMaxPerp - vMinPerp : 0;
    const midSpread = midMass > 0 ? midMaxPerp - midMinPerp : 2;

    let fromId = u.id;
    let toId = v.id;
    let directed = options.directed ?? false;
    let confidence = 0.78;

    if (options.directed !== false) {
      const uScore = uSpread * 1.6 + uMass * 0.25;
      const vScore = vSpread * 1.6 + vMass * 0.25;
      const vIsArrow =
        (vSpread > Math.max(uSpread * 1.25, midSpread * 1.35) || vMass > uMass * 1.35) &&
        vScore > uScore * 1.18;
      const uIsArrow =
        (uSpread > Math.max(vSpread * 1.25, midSpread * 1.35) || uMass > vMass * 1.35) &&
        uScore > vScore * 1.18;

      if (vIsArrow && !uIsArrow) {
        fromId = u.id;
        toId = v.id;
        directed = true;
        const ratio = vScore / Math.max(1, uScore);
        confidence = Math.min(0.96, 0.72 + Math.min(0.24, (ratio - 1.18) * 0.16));
      } else if (uIsArrow && !vIsArrow) {
        fromId = v.id;
        toId = u.id;
        directed = true;
        const ratio = uScore / Math.max(1, vScore);
        confidence = Math.min(0.96, 0.72 + Math.min(0.24, (ratio - 1.18) * 0.16));
      } else if (options.directed === true) {
        directed = true;
        confidence = 0.56;
      }
    }

    const pairKey = directed
      ? `${fromId}->${toId}`
      : [fromId, toId].sort().join('--');
    if (edgePairSeen.has(pairKey)) return;
    edgePairSeen.add(pairKey);

    edges.push({
      id: `e${edgeCounter++}`,
      from: fromId,
      to: toId,
      weight: 1,
      directed,
      confidence: Number(confidence.toFixed(2)),
    });
  };

  for (const comp of inkComps) {
    if (comp.pixels.length < 12) {
      nonEdgeBlobs.push(comp);
      continue;
    }

    // Determine which detected nodes lie near this ink component.
    const touchedNodes: RecognizedNode[] = [];
    for (const node of nodes) {
      const reachDist = Math.max(node.radius * 1.18 + 14, node.radius * 1.55);
      // Fast bbox reject
      if (
        node.x + reachDist < comp.minX ||
        node.x - reachDist > comp.maxX ||
        node.y + reachDist < comp.minY ||
        node.y - reachDist > comp.maxY
      ) {
        continue;
      }
      const reachSq = reachDist * reachDist;
      let touches = false;
      for (const idx of comp.pixels) {
        const px = idx % width;
        const py = (idx - px) / width;
        const dx = px - node.x;
        const dy = py - node.y;
        if (dx * dx + dy * dy <= reachSq) {
          touches = true;
          break;
        }
      }
      if (touches) touchedNodes.push(node);
    }

    if (touchedNodes.length < 2) {
      nonEdgeBlobs.push(comp);
    } else if (touchedNodes.length === 2) {
      addCandidateEdge(touchedNodes[0], touchedNodes[1], comp.pixels);
    } else {
      // Edge cluster / crossing edges: verify each node pair has continuous ink along its corridor.
      for (let i = 0; i < touchedNodes.length; i++) {
        for (let j = i + 1; j < touchedNodes.length; j++) {
          const u = touchedNodes[i];
          const v = touchedNodes[j];
          if (segmentCrossesOtherNode(u, v, nodes)) continue;

          const dist = Math.hypot(v.x - u.x, v.y - u.y);
          const startDist = Math.max(u.radius * 1.2, u.radius + 3);
          const endDist = dist - Math.max(v.radius * 1.2, v.radius + 3);
          const span = endDist - startDist;
          if (span <= 8) continue;

          const samples = Math.max(10, Math.min(40, Math.round(span / 6)));
          const tol = Math.max(12, Math.min(26, dist * 0.1));
          const tx = (v.x - u.x) / dist;
          const ty = (v.y - u.y) / dist;
          let hits = 0;

          for (let sIdx = 0; sIdx < samples; sIdx++) {
            const d = startDist + ((sIdx + 0.5) / samples) * span;
            const sx = u.x + tx * d;
            const sy = u.y + ty * d;
            let found = false;
            const rCheck = Math.ceil(tol);
            const y0 = Math.max(0, Math.floor(sy - rCheck));
            const y1 = Math.min(height - 1, Math.ceil(sy + rCheck));
            const x0 = Math.max(0, Math.floor(sx - rCheck));
            const x1 = Math.min(width - 1, Math.ceil(sx + rCheck));
            for (let py = y0; py <= y1 && !found; py++) {
              const row = py * width;
              for (let px = x0; px <= x1; px++) {
                if (inkLabels[row + px] === comp.id) {
                  found = true;
                  break;
                }
              }
            }
            if (found) hits++;
          }

          if (hits / samples >= 0.62) {
            addCandidateEdge(u, v, comp.pixels);
          }
        }
      }
    }
  }

  const finalDirected =
    options.directed ?? edges.some((e) => e.directed);
  for (const edge of edges) {
    if (options.directed !== undefined) {
      edge.directed = options.directed;
    } else {
      edge.directed = finalDirected;
    }
  }

  // 5. Cluster remaining disconnected non-edge ink blobs horizontally for edge weight OCR.
  const candidateBlobs = nonEdgeBlobs.filter((b) => {
    const bw = b.maxX - b.minX + 1;
    const bh = b.maxY - b.minY + 1;
    return b.pixels.length >= 8 && bw <= 85 && bh <= 65;
  });

  const used = new Uint8Array(candidateBlobs.length);
  const clusters: { minX: number; minY: number; maxX: number; maxY: number; cx: number; cy: number }[] = [];

  for (let i = 0; i < candidateBlobs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    let { minX, minY, maxX, maxY } = candidateBlobs[i];

    let expanded = true;
    while (expanded) {
      expanded = false;
      const curH = maxY - minY + 1;
      const curCy = (minY + maxY) / 2;
      for (let j = 0; j < candidateBlobs.length; j++) {
        if (used[j]) continue;
        const o = candidateBlobs[j];
        const oH = o.maxY - o.minY + 1;
        const oCy = (o.minY + o.maxY) / 2;
        const maxH = Math.max(curH, oH);
        const hGap = Math.max(0, o.minX - maxX, minX - o.maxX);
        if (
          Math.abs(curCy - oCy) <= maxH * 0.8 &&
          hGap <= Math.max(12, maxH * 0.95)
        ) {
          used[j] = 1;
          minX = Math.min(minX, o.minX);
          minY = Math.min(minY, o.minY);
          maxX = Math.max(maxX, o.maxX);
          maxY = Math.max(maxY, o.maxY);
          expanded = true;
        }
      }
    }

    clusters.push({
      minX,
      minY,
      maxX,
      maxY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    });
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const weightRegions: DetectedWeightRegion[] = [];
  for (const cluster of clusters) {
    let bestEdgeIdx = -1;
    let bestDist = Infinity;
    for (let eIdx = 0; eIdx < edges.length; eIdx++) {
      const edge = edges[eIdx];
      const u = nodeMap.get(edge.from);
      const v = nodeMap.get(edge.to);
      if (!u || !v) continue;
      const segLen = Math.hypot(v.x - u.x, v.y - u.y);
      const d = pointToSegmentDist(cluster.cx, cluster.cy, u.x, u.y, v.x, v.y);
      const limit = Math.max(48, segLen * 0.36);
      if (d <= limit && d < bestDist) {
        bestDist = d;
        bestEdgeIdx = eIdx;
      }
    }
    if (bestEdgeIdx >= 0) {
      weightRegions.push({
        edgeIndex: bestEdgeIdx,
        ...cluster,
      });
    }
  }

  return {
    nodes,
    edges,
    directed: finalDirected,
    warnings,
    closedBinary: closed,
    edgeMaskBinary,
    weightRegions,
  };
}

function renderBinaryCropToCanvas(
  binary: Uint8Array,
  imgWidth: number,
  imgHeight: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  scale = 2.5,
  padding = 14,
  circleMask?: { cx: number; cy: number; maxR: number },
): { canvas: HTMLCanvasElement; inkPixels: number } | null {
  if (typeof document === 'undefined') return null;

  const x0 = Math.max(0, Math.floor(minX));
  const y0 = Math.max(0, Math.floor(minY));
  const x1 = Math.min(imgWidth - 1, Math.ceil(maxX));
  const y1 = Math.min(imgHeight - 1, Math.ceil(maxY));
  const cropW = x1 - x0 + 1;
  const cropH = y1 - y0 + 1;
  if (cropW <= 1 || cropH <= 1) return null;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = cropW;
  srcCanvas.height = cropH;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return null;

  const imgData = srcCtx.createImageData(cropW, cropH);
  let inkPixels = 0;
  for (let ly = 0; ly < cropH; ly++) {
    const gy = y0 + ly;
    for (let lx = 0; lx < cropW; lx++) {
      const gx = x0 + lx;
      const off = (ly * cropW + lx) * 4;
      let isInk = binary[gy * imgWidth + gx] === 1;
      if (isInk && circleMask) {
        const d = Math.hypot(gx - circleMask.cx, gy - circleMask.cy);
        if (d > circleMask.maxR) isInk = false;
      }
      if (isInk) {
        inkPixels++;
        imgData.data[off] = 0;
        imgData.data[off + 1] = 0;
        imgData.data[off + 2] = 0;
        imgData.data[off + 3] = 255;
      } else {
        imgData.data[off] = 255;
        imgData.data[off + 1] = 255;
        imgData.data[off + 2] = 255;
        imgData.data[off + 3] = 255;
      }
    }
  }
  srcCtx.putImageData(imgData, 0, 0);

  const dstW = Math.max(48, Math.round(cropW * scale) + padding * 2);
  const dstH = Math.max(48, Math.round(cropH * scale) + padding * 2);
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = dstW;
  dstCanvas.height = dstH;
  const dstCtx = dstCanvas.getContext('2d');
  if (!dstCtx) return null;

  dstCtx.fillStyle = '#ffffff';
  dstCtx.fillRect(0, 0, dstW, dstH);
  dstCtx.imageSmoothingEnabled = false;
  dstCtx.drawImage(
    srcCanvas,
    padding,
    padding,
    Math.round(cropW * scale),
    Math.round(cropH * scale),
  );
  return { canvas: dstCanvas, inkPixels };
}

async function runSerializedOcr(
  worker: Worker,
  canvas: HTMLCanvasElement,
  whitelist: string,
  psm: PSM,
): Promise<{ text: string; confidence: number }> {
  let result = { text: '', confidence: 0 };
  ocrParameterQueue = ocrParameterQueue.then(async () => {
    await worker.setParameters({
      tessedit_char_whitelist: whitelist,
      tessedit_pageseg_mode: psm,
    });
    const res = await worker.recognize(canvas);
    result = {
      text: res.data.text.trim(),
      confidence: Math.max(0, Math.min(1, (res.data.confidence || 0) / 100)),
    };
  });
  await ocrParameterQueue;
  return result;
}

/**
 * Full browser offline hand-drawn graph recognition:
 * Preprocess -> Pure Binary CV -> Offline Tesseract.js OCR for labels & weights.
 */
export async function recognizeGraphOffline(
  imageSource:
    | HTMLImageElement
    | HTMLCanvasElement
    | HTMLVideoElement
    | ImageBitmap
    | ImageData,
  options: Partial<PreprocessOptions> & { directed?: boolean } = {},
  onProgress?: (progress: number, status: string) => void,
): Promise<RecognitionResult> {
  const prepOpts: PreprocessOptions = {
    ...DEFAULT_PREPROCESS_OPTIONS,
    ...options,
  };

  onProgress?.(0.08, 'Preprocessing image...');
  const { data, width, height } = extractImageDataFromElement(imageSource, 1280);
  const binary = preprocessImageToBinary(data, width, height, prepOpts);
  const binaryPreviewDataUrl = renderBinaryToDataUrl(binary, width, height);

  onProgress?.(0.28, 'Detecting nodes, edges, and arrowheads...');
  const detected = detectGraphFromBinary(binary, width, height, {
    directed: options.directed,
  });

  const warnings = [...detected.warnings];
  const nodes = detected.nodes.map((n) => ({ ...n }));
  const edges = detected.edges.map((e) => ({ ...e }));

  if (nodes.length > 0 && typeof document !== 'undefined') {
    let worker: Worker | null = null;
    try {
      onProgress?.(0.45, 'Loading offline OCR engine...');
      worker = await getSharedOcrWorker();
    } catch (err) {
      warnings.push(
        `Offline OCR failed to initialize (${err instanceof Error ? err.message : String(err)}); using fallback labels.`,
      );
    }

    if (worker) {
      const totalOcrTasks = nodes.length + detected.weightRegions.length;
      let doneOcrTasks = 0;

      // OCR node labels inside each circle
      const usedIds = new Set<string>();
      const idRemap = new Map<string, string>();
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const innerR = Math.max(6, node.radius * 0.72);
        const crop = renderBinaryCropToCanvas(
          detected.closedBinary,
          width,
          height,
          node.x - innerR,
          node.y - innerR,
          node.x + innerR,
          node.y + innerR,
          2.8,
          14,
          { cx: node.x, cy: node.y, maxR: innerR },
        );

        let recognizedLabel = '';
        let ocrConf = 0;
        if (crop && crop.inkPixels >= 5) {
          try {
            const ocr = await runSerializedOcr(
              worker,
              crop.canvas,
              '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',
              PSM.SINGLE_WORD,
            );
            recognizedLabel = ocr.text.toUpperCase().replace(/[^0-9A-Z]/g, '');
            ocrConf = ocr.confidence;
          } catch {
            recognizedLabel = '';
          }
        }

        if (recognizedLabel.length > 0 && recognizedLabel.length <= 4) {
          node.label = recognizedLabel;
          node.confidence = Number(
            ((node.confidence * 0.55) + (ocrConf * 0.45)).toFixed(2),
          );
          if (ocrConf < 0.45) {
            warnings.push(
              `Low OCR confidence (${Math.round(ocrConf * 100)}%) for node label "${recognizedLabel}".`,
            );
          }
        } else {
          warnings.push(
            `Could not read label inside node #${i + 1}; kept fallback "${node.label}".`,
          );
          node.confidence = Number(Math.min(node.confidence, 0.65).toFixed(2));
        }

        let uniqueId = node.label;
        if (usedIds.has(uniqueId)) {
          uniqueId = `${node.label}_${i + 1}`;
        }
        usedIds.add(uniqueId);
        idRemap.set(node.id, uniqueId);
        node.id = uniqueId;

        doneOcrTasks++;
        onProgress?.(
          0.5 + 0.45 * (doneOcrTasks / Math.max(1, totalOcrTasks)),
          `Reading node labels (${i + 1}/${nodes.length})...`,
        );
      }

      for (const edge of edges) {
        edge.from = idRemap.get(edge.from) ?? edge.from;
        edge.to = idRemap.get(edge.to) ?? edge.to;
      }

      // OCR edge weights from disconnected blobs near edge midpoints
      const edgeMatchedWeight = new Set<number>();
      for (let wIdx = 0; wIdx < detected.weightRegions.length; wIdx++) {
        const reg = detected.weightRegions[wIdx];
        if (edgeMatchedWeight.has(reg.edgeIndex)) {
          doneOcrTasks++;
          continue;
        }
        const crop = renderBinaryCropToCanvas(
          detected.edgeMaskBinary,
          width,
          height,
          reg.minX - 2,
          reg.minY - 2,
          reg.maxX + 2,
          reg.maxY + 2,
          2.6,
          14,
        );
        if (crop && crop.inkPixels >= 4) {
          try {
            const ocr = await runSerializedOcr(
              worker,
              crop.canvas,
              '0123456789.-',
              PSM.SINGLE_LINE,
            );
            const cleaned = ocr.text.replace(/\s+/g, '');
            if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
              const parsed = Number.parseFloat(cleaned);
              if (Number.isFinite(parsed)) {
                const targetEdge = edges[reg.edgeIndex];
                targetEdge.weight = parsed;
                targetEdge.confidence = Number(
                  ((targetEdge.confidence * 0.6) + (ocr.confidence * 0.4)).toFixed(2),
                );
                edgeMatchedWeight.add(reg.edgeIndex);
              }
            }
          } catch {
            // Keep default weight = 1
          }
        }
        doneOcrTasks++;
        onProgress?.(
          0.5 + 0.45 * (doneOcrTasks / Math.max(1, totalOcrTasks)),
          `Reading edge weights (${wIdx + 1}/${detected.weightRegions.length})...`,
        );
      }

      if (edges.length > 0 && edgeMatchedWeight.size < edges.length) {
        warnings.push(
          `${edges.length - edgeMatchedWeight.size} edge weight(s) defaulted to 1; verify weights in the preview table.`,
        );
      }
    }
  }

  onProgress?.(1, 'Recognition complete');
  return {
    nodes,
    edges,
    directed: detected.directed,
    engineUsed: 'offline-cv-tesseract',
    binaryPreviewDataUrl,
    warnings,
    imageWidth: width,
    imageHeight: height,
  };
}

/**
 * Generate a realistic synthetic hand-drawn weighted directed graph image (PNG Data URL)
 * for one-click offline CV + OCR testing in the UI.
 */
export function generateSampleHandDrawnGraphDataUrl(): string {
  if (typeof document === 'undefined') return '';
  const width = 760;
  const height = 460;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Subtle off-white notebook paper gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#fcfbf7');
  grad.addColorStop(1, '#f3efe6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const sampleNodes = [
    { label: '1', x: 130, y: 230, r: 28 },
    { label: '2', x: 340, y: 115, r: 28 },
    { label: '3', x: 340, y: 345, r: 28 },
    { label: '4', x: 590, y: 230, r: 28 },
  ];

  const sampleEdges = [
    { from: 0, to: 1, weight: '3', ox: -16, oy: -18 },
    { from: 0, to: 2, weight: '5', ox: -16, oy: 24 },
    { from: 1, to: 2, weight: '2', ox: -22, oy: 0 },
    { from: 1, to: 3, weight: '6', ox: 14, oy: -18 },
    { from: 2, to: 3, weight: '4', ox: 14, oy: 24 },
  ];

  ctx.strokeStyle = '#1e293b';
  ctx.fillStyle = '#1e293b';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Draw edges with slight organic curve and crisp filled arrowheads
  for (const e of sampleEdges) {
    const u = sampleNodes[e.from];
    const v = sampleNodes[e.to];
    const dx = v.x - u.x;
    const dy = v.y - u.y;
    const dist = Math.hypot(dx, dy);
    const ux = dx / dist;
    const uy = dy / dist;

    const sx = u.x + ux * (u.r + 2);
    const sy = u.y + uy * (u.r + 2);
    const ex = v.x - ux * (v.r + 3);
    const ey = v.y - uy * (v.r + 3);

    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Arrowhead at target
    const headLen = 15;
    const angle = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(
      ex - headLen * Math.cos(angle - Math.PI / 6),
      ey - headLen * Math.sin(angle - Math.PI / 6),
    );
    ctx.lineTo(
      ex - headLen * Math.cos(angle + Math.PI / 6),
      ey - headLen * Math.sin(angle + Math.PI / 6),
    );
    ctx.closePath();
    ctx.fill();

    // Edge weight clearly offset from the edge line
    const mx = (sx + ex) / 2 + e.ox;
    const my = (sy + ey) / 2 + e.oy;
    ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(e.weight, mx, my);
  }

  // Draw slightly hand-drawn node circles and bold centered labels
  for (const n of sampleNodes) {
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let a = 0; a <= 36; a++) {
      const theta = (a / 36) * Math.PI * 2;
      const wobble = 1 + 0.03 * Math.sin(theta * 3 + n.x);
      const px = n.x + Math.cos(theta) * n.r * wobble;
      const py = n.y + Math.sin(theta) * n.r * wobble;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#fcfbf7';
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(n.label, n.x, n.y + 1);
  }

  return canvas.toDataURL('image/png');
}
