import type { PreprocessOptions } from './types';

export interface BradleyThresholdOptions {
  windowSize?: number;
  t?: number;
  bias?: number;
  invert?: boolean;
}

export interface ExtractedImageBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Convert an RGBA buffer into 8-bit grayscale luminance values.
 * Transparent pixels are composited onto a white background so transparent PNGs
 * do not become solid black ink.
 */
export function rgbaToGrayscale(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const len = width * height;
  const gray = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const idx = i * 4;
    const r = rgba[idx] ?? 255;
    const g = rgba[idx + 1] ?? 255;
    const b = rgba[idx + 2] ?? 255;
    const a = rgba[idx + 3] ?? 255;
    const alpha = a / 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // Composite against white (255) for alpha-blended edges/backgrounds.
    gray[i] = Math.round(lum * alpha + 255 * (1 - alpha));
  }
  return gray;
}

/**
 * Attenuate pale colored notebook grid lines (light blue/cyan/gray grids)
 * before thresholding while preserving darker pen/marker strokes.
 */
export function suppressGridInGrayscale(
  rgba: Uint8ClampedArray | Uint8Array,
  gray: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const len = width * height;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const idx = i * 4;
    const r = rgba[idx] ?? 255;
    const g = rgba[idx + 1] ?? 255;
    const b = rgba[idx + 2] ?? 255;
    const lum = gray[i];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    // Light colored grid lines (e.g. pale blue/green/pink graph paper) or pale gray lines
    const isLightCyanOrBlue = b > r + 14 && lum > 145;
    const isPaleGrid = lum > 175 && maxC - minC < 45;
    if (isLightCyanOrBlue || isPaleGrid) {
      out[i] = Math.min(255, Math.round(lum + (255 - lum) * 0.72));
    } else {
      out[i] = lum;
    }
  }
  return out;
}

/**
 * Percentile-based linear contrast stretching to normalize uneven lighting.
 */
export function contrastStretch(
  gray: Uint8Array,
  lowPercentile = 0.01,
  highPercentile = 0.99,
): Uint8Array {
  const len = gray.length;
  if (len === 0) return new Uint8Array(0);

  const hist = new Uint32Array(256);
  for (let i = 0; i < len; i++) {
    hist[gray[i]]++;
  }

  const lowTarget = Math.floor(len * Math.max(0, Math.min(0.45, lowPercentile)));
  const highTarget = Math.ceil(len * Math.max(0.55, Math.min(1, highPercentile)));

  let cum = 0;
  let minVal = 0;
  for (let v = 0; v < 256; v++) {
    cum += hist[v];
    if (cum >= lowTarget) {
      minVal = v;
      break;
    }
  }

  let maxVal = 255;
  cum = 0;
  for (let v = 0; v < 256; v++) {
    cum += hist[v];
    if (cum >= highTarget) {
      maxVal = v;
      break;
    }
  }

  const range = maxVal - minVal;
  const out = new Uint8Array(len);
  if (range <= 8) {
    out.set(gray);
    return out;
  }

  const scale = 255 / range;
  for (let i = 0; i < len; i++) {
    const val = (gray[i] - minVal) * scale;
    out[i] = val <= 0 ? 0 : val >= 255 ? 255 : Math.round(val);
  }
  return out;
}

/**
 * Bradley-Roth integral-image adaptive thresholding.
 * Returns a binary Uint8Array where 1 = foreground ink and 0 = background.
 */
export function bradleyAdaptiveThreshold(
  gray: Uint8Array,
  width: number,
  height: number,
  options: BradleyThresholdOptions = {},
): Uint8Array {
  const len = width * height;
  const out = new Uint8Array(len);
  if (len === 0 || width <= 0 || height <= 0) return out;

  const invert = Boolean(options.invert);
  const working = new Uint8Array(len);
  if (invert) {
    for (let i = 0; i < len; i++) working[i] = 255 - gray[i];
  } else {
    working.set(gray);
  }

  // Build 1-padded integral image of size (width + 1) * (height + 1) for branchless box sums.
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOff = y * width;
    const intRow = (y + 1) * stride;
    const prevIntRow = y * stride;
    for (let x = 0; x < width; x++) {
      rowSum += working[rowOff + x];
      integral[intRow + x + 1] = integral[prevIntRow + x + 1] + rowSum;
    }
  }

  const rawWindow =
    options.windowSize ?? Math.max(15, Math.round(Math.min(width, height) / 14));
  const half = Math.max(2, Math.floor(rawWindow / 2));
  const t = options.t ?? 0.15;
  const rawBias = options.bias ?? 0;
  // Support both normalized bias (-0.3..0.3) and percentage-style bias (-30..30).
  const bias = Math.abs(rawBias) > 1 ? rawBias / 100 : rawBias;
  const factor = Math.max(0.45, Math.min(0.985, 1 - t + bias));

  for (let y = 0; y < height; y++) {
    const y1 = Math.max(0, y - half);
    const y2 = Math.min(height - 1, y + half);
    const r1 = y1 * stride;
    const r2 = (y2 + 1) * stride;
    const rowOff = y * width;

    for (let x = 0; x < width; x++) {
      const x1 = Math.max(0, x - half);
      const x2 = Math.min(width - 1, x + half);
      const count = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum =
        integral[r2 + (x2 + 1)] -
        integral[r2 + x1] -
        integral[r1 + (x2 + 1)] +
        integral[r1 + x1];

      // Ink pixel if noticeably darker than local neighborhood mean
      if (working[rowOff + x] * count < sum * factor) {
        out[rowOff + x] = 1;
      }
    }
  }

  return out;
}

function dilateBinary(
  binary: Uint8Array,
  width: number,
  height: number,
  radius = 1,
): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const yMin = Math.max(0, y - radius);
    const yMax = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (binary[idx] === 1) {
        out[idx] = 1;
        continue;
      }
      const xMin = Math.max(0, x - radius);
      const xMax = Math.min(width - 1, x + radius);
      let found = 0;
      for (let ny = yMin; ny <= yMax && !found; ny++) {
        const row = ny * width;
        for (let nx = xMin; nx <= xMax; nx++) {
          if (binary[row + nx] === 1) {
            found = 1;
            break;
          }
        }
      }
      out[idx] = found;
    }
  }
  return out;
}

function erodeBinary(
  binary: Uint8Array,
  width: number,
  height: number,
  radius = 1,
): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const yMin = Math.max(0, y - radius);
    const yMax = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (binary[idx] === 0) {
        out[idx] = 0;
        continue;
      }
      const xMin = Math.max(0, x - radius);
      const xMax = Math.min(width - 1, x + radius);
      let allOne = 1;
      for (let ny = yMin; ny <= yMax && allOne; ny++) {
        const row = ny * width;
        for (let nx = xMin; nx <= xMax; nx++) {
          if (binary[row + nx] === 0) {
            allOne = 0;
            break;
          }
        }
      }
      out[idx] = allOne;
    }
  }
  return out;
}

/**
 * Morphological closing (dilation followed by erosion) to seal small 1-3px gaps in strokes.
 */
export function morphologicalClose(
  binary: Uint8Array,
  width: number,
  height: number,
  radius = 1,
): Uint8Array {
  const dilated = dilateBinary(binary, width, height, radius);
  return erodeBinary(dilated, width, height, radius);
}

/**
 * Morphological opening (erosion followed by dilation) to remove small foreground specks.
 */
export function morphologicalOpen(
  binary: Uint8Array,
  width: number,
  height: number,
  radius = 1,
): Uint8Array {
  const eroded = erodeBinary(binary, width, height, radius);
  return dilateBinary(eroded, width, height, radius);
}

/**
 * Remove isolated 1-2px noise specks while preserving thin 1px continuous strokes.
 */
export function removeIsolatedSpecks(
  binary: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const out = new Uint8Array(binary);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      if (out[idx] === 0) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const nr = (y + dy) * width;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (binary[nr + x + dx] === 1) neighbors++;
        }
      }
      if (neighbors === 0) {
        out[idx] = 0;
      }
    }
  }
  return out;
}

/**
 * Full preprocessing pipeline from RGBA image bytes to binary ink mask (1 = ink, 0 = background).
 */
export function preprocessImageToBinary(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options: PreprocessOptions,
): Uint8Array {
  let gray = rgbaToGrayscale(rgba, width, height);
  if (options.removeGrid) {
    gray = suppressGridInGrayscale(rgba, gray, width, height);
  }
  const stretched = contrastStretch(gray, 0.01, 0.99);
  let binary = bradleyAdaptiveThreshold(stretched, width, height, {
    bias: options.thresholdBias,
    invert: options.invert,
  });
  if (options.denoise) {
    binary = removeIsolatedSpecks(binary, width, height);
  }
  return binary;
}

/**
 * Extract RGBA ImageData from a browser image, canvas, video, or ImageData object.
 * Downscales large photos to fit within maxDimension (default 1280px) for fast CV & OCR.
 */
export function extractImageDataFromElement(
  source:
    | HTMLImageElement
    | HTMLCanvasElement
    | HTMLVideoElement
    | ImageBitmap
    | ImageData,
  maxDimension = 1280,
): ExtractedImageBuffer {
  if (
    typeof ImageData !== 'undefined' &&
    source instanceof ImageData
  ) {
    return {
      data: source.data,
      width: source.width,
      height: source.height,
    };
  }

  // Duck-typed ImageData support in environments without global ImageData
  if (
    typeof source === 'object' &&
    source !== null &&
    'data' in source &&
    'width' in source &&
    'height' in source &&
    (source as ImageData).data instanceof Uint8ClampedArray
  ) {
    const imgData = source as ImageData;
    return {
      data: imgData.data,
      width: imgData.width,
      height: imgData.height,
    };
  }

  if (typeof document === 'undefined') {
    throw new Error('extractImageDataFromElement requires a DOM canvas or ImageData');
  }

  let srcWidth = 0;
  let srcHeight = 0;
  if ('naturalWidth' in source && source.naturalWidth) {
    srcWidth = source.naturalWidth;
    srcHeight = source.naturalHeight;
  } else if ('videoWidth' in source && source.videoWidth) {
    srcWidth = source.videoWidth;
    srcHeight = source.videoHeight;
  } else if ('width' in source && 'height' in source) {
    srcWidth = Number(source.width);
    srcHeight = Number(source.height);
  }

  if (srcWidth <= 0 || srcHeight <= 0) {
    throw new Error('Image source has zero dimensions');
  }

  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not obtain 2D canvas context');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  return {
    data: imageData.data,
    width,
    height,
  };
}

/**
 * Render a binary foreground mask (1 = ink, 0 = background) to a PNG data URL.
 */
export function renderBinaryToDataUrl(
  binary: Uint8Array,
  width: number,
  height: number,
): string {
  if (typeof document === 'undefined' || width <= 0 || height <= 0) {
    return '';
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(width, height);
  const rgba = img.data;
  const len = width * height;
  for (let i = 0; i < len; i++) {
    const off = i * 4;
    if (binary[i] === 1) {
      rgba[off] = 15;
      rgba[off + 1] = 23;
      rgba[off + 2] = 42;
      rgba[off + 3] = 255;
    } else {
      rgba[off] = 255;
      rgba[off + 1] = 255;
      rgba[off + 2] = 255;
      rgba[off + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}
