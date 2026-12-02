import {
  compileBlueprintToRgba,
  sanitizeSkinRgba,
  SKIN_HEIGHT,
  SKIN_WIDTH,
  type MinecraftModelType,
  type SkinBlueprint,
} from '../shared/minecraftSkin';
import {
  mixHex,
  rgbToHex,
  shadeHex,
  type DirectProjectedPixels,
  type SampledImageFeatures,
} from '../shared/localSkinEngine';

export interface LoadedImageInfo {
  dataUrl: string;
  width: number;
  height: number;
  mimeType: string;
  fileName: string;
}

export interface CropRegion {
  xPct: number; // 0..100
  yPct: number; // 0..100
  wPct: number; // 10..100
  hPct: number; // 10..100
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image.'));
    img.src = src;
  });
}

export async function readFileToLoadedImage(file: File): Promise<LoadedImageInfo> {
  const lowerName = (file.name || '').toLowerCase();
  let mimeType = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  if (!mimeType) {
    if (lowerName.endsWith('.png')) mimeType = 'image/png';
    else if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) mimeType = 'image/jpeg';
    else if (lowerName.endsWith('.webp')) mimeType = 'image/webp';
  }
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(mimeType)) {
    throw new Error('Unsupported file type. Please upload PNG, JPG, JPEG, or WEBP.');
  }
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await loadImageElement(rawDataUrl);
  return {
    dataUrl: rawDataUrl,
    width: img.naturalWidth,
    height: img.naturalHeight,
    mimeType,
    fileName: file.name,
  };
}

export async function fetchUrlToLoadedImage(url: string, label: string): Promise<LoadedImageInfo> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to load sample image (${resp.status}).`);
  }
  const blob = await resp.blob();
  const mime = blob.type || 'image/jpeg';
  const file = new File([blob], label, { type: mime });
  return readFileToLoadedImage(file);
}

/**
 * Crops, optionally removes near-uniform edge background, and downsizes to max 768px for AI analysis.
 */
export async function processUploadedImage(
  sourceDataUrl: string,
  crop: CropRegion,
  removeBackground: boolean
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImageElement(sourceDataUrl);
  const sx = Math.round((crop.xPct / 100) * img.naturalWidth);
  const sy = Math.round((crop.yPct / 100) * img.naturalHeight);
  const sw = Math.max(16, Math.round((crop.wPct / 100) * img.naturalWidth));
  const sh = Math.max(16, Math.round((crop.hPct / 100) * img.naturalHeight));

  const maxDim = 768;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const dw = Math.max(16, Math.round(sw * scale));
  const dh = Math.max(16, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

  if (removeBackground) {
    const imgData = ctx.getImageData(0, 0, dw, dh);
    const data = imgData.data;
    // Sample 4 corners to estimate backdrop color
    const corners = [
      0,
      (dw - 1) * 4,
      (dh - 1) * dw * 4,
      ((dh - 1) * dw + (dw - 1)) * 4,
    ];
    let avgR = 0;
    let avgG = 0;
    let avgB = 0;
    for (const c of corners) {
      avgR += data[c];
      avgG += data[c + 1];
      avgB += data[c + 2];
    }
    avgR /= corners.length;
    avgG /= corners.length;
    avgB /= corners.length;

    // Flood-fill from outer border pixels within color threshold
    const visited = new Uint8Array(dw * dh);
    const queue = new Int32Array(dw * dh);
    let head = 0;
    let tail = 0;
    const thresholdSq = 46 * 46;

    const tryPush = (px: number, py: number) => {
      if (px < 0 || px >= dw || py < 0 || py >= dh) return;
      const pIdx = py * dw + px;
      if (visited[pIdx]) return;
      const dIdx = pIdx * 4;
      const dr = data[dIdx] - avgR;
      const dg = data[dIdx + 1] - avgG;
      const db = data[dIdx + 2] - avgB;
      if (dr * dr + dg * dg + db * db <= thresholdSq) {
        visited[pIdx] = 1;
        queue[tail++] = pIdx;
      }
    };

    for (let x = 0; x < dw; x++) {
      tryPush(x, 0);
      tryPush(x, dh - 1);
    }
    for (let y = 0; y < dh; y++) {
      tryPush(0, y);
      tryPush(dw - 1, y);
    }

    while (head < tail) {
      const curr = queue[head++];
      const dIdx = curr * 4;
      data[dIdx + 3] = 0;
      const cx = curr % dw;
      const cy = Math.floor(curr / dw);
      tryPush(cx + 1, cy);
      tryPush(cx - 1, cy);
      tryPush(cx, cy + 1);
      tryPush(cx, cy - 1);
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const outMime = removeBackground ? 'image/png' : 'image/jpeg';
  const outUrl = removeBackground
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', 0.92);
  return { dataUrl: outUrl, width: dw, height: dh };
}

export async function pngDataUrlToRgba(pngDataUrl: string): Promise<Uint8ClampedArray> {
  const img = await loadImageElement(pngDataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = SKIN_WIDTH;
  canvas.height = SKIN_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.clearRect(0, 0, SKIN_WIDTH, SKIN_HEIGHT);
  ctx.drawImage(img, 0, 0, SKIN_WIDTH, SKIN_HEIGHT);
  return ctx.getImageData(0, 0, SKIN_WIDTH, SKIN_HEIGHT).data;
}

export function rgbaToPngDataUrl(rgba: Uint8ClampedArray): string {
  const canvas = document.createElement('canvas');
  canvas.width = SKIN_WIDTH;
  canvas.height = SKIN_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  const imgData = new ImageData(new Uint8ClampedArray(rgba), SKIN_WIDTH, SKIN_HEIGHT);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Neutral studio mannequin used strictly as the initial empty-stage preview before any AI generation.
 */
export function createStarterMannequin(modelType: MinecraftModelType): {
  pngDataUrl: string;
  rgba: Uint8ClampedArray;
} {
  const blueprint: SkinBlueprint = {
    analysis: {
      characterName: 'Forge Mannequin',
      characterType: 'custom',
      hairDescription: 'Neutral studio silhouette',
      faceDescription: 'Slate mannequin eyes',
      outfitDescription: 'Minimal slate studio tunic',
      accessoriesDescription: 'None',
      summary: 'Upload or select a character image to forge your custom Minecraft skin.',
    },
    palette: [
      '#CBD5E1', '#94A3B8', '#334155', '#475569', '#3B82F6',
      '#F8FAFC', '#1E293B', '#283548', '#64748B', '#0F172A',
      '#1E293B', '#3B82F6', '#60A5FA', '#111827', '#E2E8F0',
    ],
    grids: {
      headFront: [
        '33333333',
        '33333333',
        '31111113',
        '11111111',
        '16511561',
        '11111111',
        '11122111',
        '11111111',
      ],
      headBack: Array.from({ length: 8 }, () => '33333333'),
      headSide: ['33333333', '33333333', '33333313', '33311111', '33311111', '33111111', '11111111', '11111111'],
      headTop: Array.from({ length: 8 }, () => '33333333'),
      headBottom: Array.from({ length: 8 }, () => '22222222'),
      headOverlayFront: Array.from({ length: 8 }, () => '........'),
      headOverlayTop: Array.from({ length: 8 }, () => '........'),
      headOverlaySide: Array.from({ length: 8 }, () => '........'),
      headOverlayBack: Array.from({ length: 8 }, () => '........'),
      torsoFront: [
        '77711777',
        '77811877',
        '77788777',
        '77755777',
        '77777777',
        '77877877',
        '77777777',
        '77777777',
        '77777777',
        '999C9999',
        '77777777',
        '88888888',
      ],
      torsoBack: Array.from({ length: 12 }, (_, r) => (r === 9 ? '99999999' : '77777777')),
      torsoOverlayFront: Array.from({ length: 12 }, () => '........'),
      torsoOverlayBack: Array.from({ length: 12 }, () => '........'),
      armFront: Array.from({ length: 12 }, (_, r) => (r >= 9 ? '1111' : r === 8 ? '8888' : '7777')),
      armOverlayFront: Array.from({ length: 12 }, () => '....'),
      legFront: Array.from({ length: 12 }, (_, r) => (r >= 9 ? '3333' : 'AAAA')),
      legOverlayFront: Array.from({ length: 12 }, () => '....'),
    },
  };
  const rgba = sanitizeSkinRgba(compileBlueprintToRgba(blueprint, modelType, 2), modelType);
  return {
    rgba,
    pngDataUrl: rgbaToPngDataUrl(rgba),
  };
}

interface RgbaSample {
  r: number;
  g: number;
  b: number;
  sat: number;
  lum: number;
}

interface SampleBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function colorDistSqRgb(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  return (r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2;
}

function detectBackdropMask(data: Uint8ClampedArray, gridSize: number): Uint8Array {
  const mask = new Uint8Array(gridSize * gridSize);
  const borderSamples: RgbaSample[] = [];

  for (let i = 0; i < gridSize * gridSize; i++) {
    if (data[i * 4 + 3] < 40) mask[i] = 1;
  }

  const pushBorder = (x: number, y: number) => {
    const idx = (y * gridSize + x) * 4;
    if (data[idx + 3] < 40) return;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    borderSamples.push({ r, g, b, sat, lum });
  };

  for (let x = 0; x < gridSize; x++) {
    pushBorder(x, 0);
    pushBorder(x, 1);
  }
  for (let y = 2; y < gridSize - 4; y++) {
    pushBorder(0, y);
    pushBorder(gridSize - 1, y);
  }

  if (borderSamples.length < 16) return mask;

  // Cluster border colors into 24-unit buckets to see if a studio/uniform backdrop wraps the figure
  const buckets = new Map<string, { count: number; rSum: number; gSum: number; bSum: number }>();
  for (const s of borderSamples) {
    const key = `${Math.floor(s.r / 24)}_${Math.floor(s.g / 24)}_${Math.floor(s.b / 24)}`;
    const prev = buckets.get(key) ?? { count: 0, rSum: 0, gSum: 0, bSum: 0 };
    prev.count += 1;
    prev.rSum += s.r;
    prev.gSum += s.g;
    prev.bSum += s.b;
    buckets.set(key, prev);
  }

  const topBuckets = [...buckets.values()].sort((a, b) => b.count - a.count).slice(0, 2);
  const bgSeeds = topBuckets
    .filter((b) => b.count >= borderSamples.length * 0.16)
    .map((b) => [b.rSum / b.count, b.gSum / b.count, b.bSum / b.count] as [number, number, number]);

  if (bgSeeds.length === 0) return mask;

  const candidate = new Uint8Array(mask);
  const queue = new Int32Array(gridSize * gridSize);
  let head = 0;
  let tail = 0;
  const avgBorderLum =
    borderSamples.reduce((acc, s) => acc + s.lum, 0) / Math.max(1, borderSamples.length);
  const darkStudioBackdrop = avgBorderLum < 0.22;
  const thresholdSq = darkStudioBackdrop ? 56 * 56 : 44 * 44;

  const matchesSeed = (r: number, g: number, b: number) => {
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (darkStudioBackdrop && lum < 0.14) return true;
    return bgSeeds.some(([sr, sg, sb]) => colorDistSqRgb(r, g, b, sr, sg, sb) <= thresholdSq);
  };

  const tryPush = (x: number, y: number, refR: number, refG: number, refB: number) => {
    if (x < 0 || x >= gridSize || y < 0 || y >= gridSize) return;
    const pIdx = y * gridSize + x;
    if (candidate[pIdx]) return;
    const dIdx = pIdx * 4;
    if (data[dIdx + 3] < 40) {
      candidate[pIdx] = 1;
      return;
    }
    const r = data[dIdx];
    const g = data[dIdx + 1];
    const b = data[dIdx + 2];
    if (matchesSeed(r, g, b) || colorDistSqRgb(r, g, b, refR, refG, refB) <= 30 * 30) {
      candidate[pIdx] = 1;
      queue[tail++] = pIdx;
    }
  };

  for (let x = 0; x < gridSize; x++) {
    const idx = x * 4;
    if (matchesSeed(data[idx], data[idx + 1], data[idx + 2])) {
      tryPush(x, 0, data[idx], data[idx + 1], data[idx + 2]);
    }
  }
  for (let y = 0; y < gridSize - 2; y++) {
    const leftIdx = y * gridSize * 4;
    if (matchesSeed(data[leftIdx], data[leftIdx + 1], data[leftIdx + 2])) {
      tryPush(0, y, data[leftIdx], data[leftIdx + 1], data[leftIdx + 2]);
    }
    const rightIdx = (y * gridSize + (gridSize - 1)) * 4;
    if (matchesSeed(data[rightIdx], data[rightIdx + 1], data[rightIdx + 2])) {
      tryPush(gridSize - 1, y, data[rightIdx], data[rightIdx + 1], data[rightIdx + 2]);
    }
  }

  while (head < tail) {
    const pIdx = queue[head++];
    const dIdx = pIdx * 4;
    const refR = data[dIdx];
    const refG = data[dIdx + 1];
    const refB = data[dIdx + 2];
    const cx = pIdx % gridSize;
    const cy = Math.floor(pIdx / gridSize);
    tryPush(cx + 1, cy, refR, refG, refB);
    tryPush(cx - 1, cy, refR, refG, refB);
    tryPush(cx, cy + 1, refR, refG, refB);
    tryPush(cx, cy - 1, refR, refG, refB);
  }

  let bgCount = 0;
  for (let i = 0; i < candidate.length; i++) {
    if (candidate[i]) bgCount++;
  }
  // Safety guard: never strip more than 78% of the frame as backdrop
  if (bgCount > gridSize * gridSize * 0.78) return mask;
  return candidate;
}

function collectForegroundSamples(
  data: Uint8ClampedArray,
  bgMask: Uint8Array,
  gridSize: number,
  box: SampleBox
): RgbaSample[] {
  const out: RgbaSample[] = [];
  const x0 = Math.max(0, Math.floor(box.x0));
  const y0 = Math.max(0, Math.floor(box.y0));
  const x1 = Math.min(gridSize, Math.ceil(box.x1));
  const y1 = Math.min(gridSize, Math.ceil(box.y1));

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const pIdx = y * gridSize + x;
      if (bgMask[pIdx]) continue;
      const dIdx = pIdx * 4;
      if (data[dIdx + 3] < 40) continue;
      const r = data[dIdx];
      const g = data[dIdx + 1];
      const b = data[dIdx + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      out.push({ r, g, b, sat, lum });
    }
  }
  return out;
}

function dominantClusterHex(samples: RgbaSample[], fallbackHex: string): string {
  if (samples.length === 0) return fallbackHex;

  const buckets = new Map<string, { count: number; rSum: number; gSum: number; bSum: number }>();
  for (const s of samples) {
    const weight = s.sat > 0.18 ? 2 : 1;
    const key = `${Math.floor(s.r / 28)}_${Math.floor(s.g / 28)}_${Math.floor(s.b / 28)}`;
    const prev = buckets.get(key) ?? { count: 0, rSum: 0, gSum: 0, bSum: 0 };
    prev.count += weight;
    prev.rSum += s.r * weight;
    prev.gSum += s.g * weight;
    prev.bSum += s.b * weight;
    buckets.set(key, prev);
  }

  let best: { count: number; rSum: number; gSum: number; bSum: number } | null = null;
  for (const b of buckets.values()) {
    if (!best || b.count > best.count) best = b;
  }
  if (!best || best.count === 0) return fallbackHex;
  return rgbToHex(best.rSum / best.count, best.gSum / best.count, best.bSum / best.count);
}

function secondaryClusterHex(
  samples: RgbaSample[],
  primaryHex: string,
  fallbackHex: string
): string {
  if (samples.length === 0) return fallbackHex;
  const pr = parseInt(primaryHex.slice(1, 3), 16);
  const pg = parseInt(primaryHex.slice(3, 5), 16);
  const pb = parseInt(primaryHex.slice(5, 7), 16);

  const distinct = samples.filter(
    (s) => colorDistSqRgb(s.r, s.g, s.b, pr, pg, pb) > 1600
  );

  if (distinct.length === 0) return fallbackHex;
  return dominantClusterHex(distinct, fallbackHex);
}

function mostVividHex(samples: RgbaSample[], fallbackHex: string): string {
  if (samples.length === 0) return fallbackHex;
  let best: RgbaSample | null = null;
  let bestScore = -1;
  for (const s of samples) {
    if (s.lum < 0.1 || s.lum > 0.94) continue;
    const score = s.sat * (1 - Math.abs(s.lum - 0.5));
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  if (!best || bestScore < 0.08) return fallbackHex;
  return rgbToHex(best.r, best.g, best.b);
}

function sampleBoxToHexMatrix(
  data: Uint8ClampedArray,
  bgMask: Uint8Array,
  gridSize: number,
  box: SampleBox,
  outW: number,
  outH: number,
  fallbackHex: string
): string[][] {
  const bw = Math.max(1, box.x1 - box.x0);
  const bh = Math.max(1, box.y1 - box.y0);
  const matrix: Array<Array<string | null>> = [];

  for (let gy = 0; gy < outH; gy++) {
    const sy0 = Math.max(0, Math.floor(box.y0 + (gy / outH) * bh));
    const sy1 = Math.min(gridSize, Math.max(sy0 + 1, Math.ceil(box.y0 + ((gy + 1) / outH) * bh)));
    const row: Array<string | null> = [];
    for (let gx = 0; gx < outW; gx++) {
      const sx0 = Math.max(0, Math.floor(box.x0 + (gx / outW) * bw));
      const sx1 = Math.min(gridSize, Math.max(sx0 + 1, Math.ceil(box.x0 + ((gx + 1) / outW) * bw)));
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let count = 0;
      for (let y = sy0; y < sy1; y++) {
        for (let x = sx0; x < sx1; x++) {
          const pIdx = y * gridSize + x;
          if (bgMask[pIdx]) continue;
          const dIdx = pIdx * 4;
          if (data[dIdx + 3] < 40) continue;
          rSum += data[dIdx];
          gSum += data[dIdx + 1];
          bSum += data[dIdx + 2];
          count++;
        }
      }
      row.push(count > 0 ? rgbToHex(rSum / count, gSum / count, bSum / count) : null);
    }
    matrix.push(row);
  }

  // Fill any empty silhouette corner cells using nearest foreground pixel in the same row, then fallback
  return matrix.map((row) => {
    const validCols = row
      .map((val, idx) => (val ? { val, idx } : null))
      .filter((v): v is { val: string; idx: number } => v !== null);
    if (validCols.length === 0) return row.map(() => fallbackHex);
    return row.map((val, idx) => {
      if (val) return val;
      let best = validCols[0];
      for (const cand of validCols) {
        if (Math.abs(cand.idx - idx) < Math.abs(best.idx - idx)) best = cand;
      }
      return best.val;
    });
  });
}

function isLikelySkinTone(hex: string): boolean {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
  // Support warm & shaded painted portrait skin plus pale cool-lit anime skin, rejecting greys & neon visors
  return lum >= 0.19 && lum <= 0.96 && sat <= 0.65 && (r >= b + 4 || (lum >= 0.62 && sat <= 0.25));
}

function isNeonVisorTone(hex: string): boolean {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
  return sat >= 0.42 && (b > r + 24 || g > r + 30);
}

/**
 * Downsamples a character image onto a 48x48 foreground-isolated canvas and projects
 * actual regional RGB pixel matrices onto the 64x64 Minecraft UV layout.
 */
export async function sampleImageFeatures(
  dataUrl: string,
  width: number,
  height: number,
  fileName?: string
): Promise<SampledImageFeatures> {
  const GRID = 48;
  const img = await loadImageElement(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = GRID;
  canvas.height = GRID;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.clearRect(0, 0, GRID, GRID);
  ctx.drawImage(img, 0, 0, GRID, GRID);
  const data = ctx.getImageData(0, 0, GRID, GRID).data;

  const bgMask = detectBackdropMask(data, GRID);

  // Locate tight character foreground bounding box
  let minX = GRID;
  let maxX = -1;
  let minY = GRID;
  let maxY = -1;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const pIdx = y * GRID + x;
      if (bgMask[pIdx]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX <= minX || maxY <= minY) {
    minX = 4;
    maxX = GRID - 5;
    minY = 2;
    maxY = GRID - 3;
  }

  const fgW = Math.max(8, maxX - minX + 1);
  const fgH = Math.max(12, maxY - minY + 1);

  // Find head top row (skip isolated 1-3px weapon tips/antennas) & horizontal center
  let headY0 = minY;
  for (let y = minY; y <= Math.min(maxY, Math.round(minY + fgH * 0.28)); y++) {
    let fgRow = 0;
    for (let x = minX; x <= maxX; x++) {
      if (!bgMask[y * GRID + x]) fgRow++;
    }
    if (fgRow >= Math.max(4, Math.floor(fgW * 0.14))) {
      headY0 = y;
      break;
    }
  }

  let hxSum = 0;
  let hCount = 0;
  const rowWidths: number[] = [];
  const headScanEnd = Math.min(maxY, Math.round(headY0 + fgH * 0.45));
  for (let y = headY0; y <= headScanEnd; y++) {
    let rMin = GRID;
    let rMax = -1;
    for (let x = minX; x <= maxX; x++) {
      if (!bgMask[y * GRID + x]) {
        if (x < rMin) rMin = x;
        if (x > rMax) rMax = x;
        if (y <= headY0 + fgH * 0.34) {
          hxSum += x;
          hCount++;
        }
      }
    }
    rowWidths.push(rMax >= rMin ? rMax - rMin + 1 : 0);
  }
  const headCx = hCount > 0 ? hxSum / hCount : (minX + maxX) / 2;

  // Estimate neck/shoulder transition between 24% and 46% of foreground height
  let yShoulder = Math.round(headY0 + fgH * 0.36);
  let bestNeckWidth = Infinity;
  const scanStartIdx = Math.max(2, Math.floor(fgH * 0.22));
  const scanEndIdx = Math.min(rowWidths.length - 1, Math.floor(fgH * 0.46));
  for (let i = scanStartIdx; i <= scanEndIdx; i++) {
    const w = rowWidths[i];
    if (w > 2 && w < bestNeckWidth) {
      bestNeckWidth = w;
      yShoulder = headY0 + i;
    }
  }
  yShoulder = Math.max(headY0 + 6, Math.min(Math.round(headY0 + fgH * 0.44), yShoulder));

  const upperHeadWidths = rowWidths.slice(1, Math.max(3, yShoulder - headY0));
  const medianHeadW =
    upperHeadWidths.length > 0
      ? upperHeadWidths.sort((a, b) => a - b)[Math.floor(upperHeadWidths.length / 2)]
      : fgW * 0.36;
  let clampedHeadHalfW = Math.max(4, Math.min(fgW * 0.28, Math.max(medianHeadW * 0.44, fgW * 0.18)));

  // Refine headBox tightly around detected face skin pixels when present so background margins never wrap the head
  let faceMinX = GRID;
  let faceMaxX = -1;
  let faceMinY = GRID;
  let faceMaxY = -1;
  for (let y = headY0; y < yShoulder; y++) {
    for (let x = minX; x <= maxX; x++) {
      const pIdx = y * GRID + x;
      if (bgMask[pIdx]) continue;
      const dIdx = pIdx * 4;
      if (data[dIdx + 3] < 40) continue;
      const hex = rgbToHex(data[dIdx], data[dIdx + 1], data[dIdx + 2]);
      if (isLikelySkinTone(hex)) {
        if (x < faceMinX) faceMinX = x;
        if (x > faceMaxX) faceMaxX = x;
        if (y < faceMinY) faceMinY = y;
        if (y > faceMaxY) faceMaxY = y;
      }
    }
  }

  let refinedHeadCx = headCx;
  let refinedHeadY0 = headY0;
  let refinedHeadY1 = yShoulder;
  if (faceMaxX - faceMinX >= 3 && faceMaxY - faceMinY >= 3) {
    const faceW = faceMaxX - faceMinX + 1;
    const faceH = faceMaxY - faceMinY + 1;
    refinedHeadCx = (faceMinX + faceMaxX) / 2;
    clampedHeadHalfW = Math.max(4, Math.min(fgW * 0.28, faceW * 0.72));
    refinedHeadY0 = Math.max(headY0, Math.floor(faceMinY - faceH * 0.45));
    refinedHeadY1 = Math.min(yShoulder, Math.ceil(faceMaxY + faceH * 0.18));
    if (refinedHeadY1 - refinedHeadY0 < 6) {
      refinedHeadY0 = headY0;
      refinedHeadY1 = yShoulder;
    }
  }

  // Determine waist-up portrait vs full-body standing figure
  const bottomSamples = collectForegroundSamples(data, bgMask, GRID, {
    x0: minX,
    y0: Math.max(minY, maxY - Math.round(fgH * 0.16)),
    x1: maxX + 1,
    y1: maxY + 1,
  });
  const isWaistUpPortrait =
    maxY >= GRID - 4 && bottomSamples.length >= fgW * 3 && fgH / fgW < 1.25;

  const yTorsoEnd = isWaistUpPortrait
    ? maxY + 1
    : Math.round(yShoulder + (maxY - yShoulder) * 0.52);

  const headBox: SampleBox = {
    x0: Math.max(minX, refinedHeadCx - clampedHeadHalfW),
    y0: refinedHeadY0,
    x1: Math.min(maxX + 1, refinedHeadCx + clampedHeadHalfW),
    y1: refinedHeadY1,
  };

  const torsoHalfW = Math.max(4, fgW * 0.26);
  const torsoBox: SampleBox = {
    x0: Math.max(minX, refinedHeadCx - torsoHalfW),
    y0: yShoulder,
    x1: Math.min(maxX + 1, refinedHeadCx + torsoHalfW),
    y1: yTorsoEnd,
  };

  // Viewer's left -> character's Right Arm; Viewer's right -> character's Left Arm (anchored tightly to shoulders)
  const armSpan = Math.max(4, fgW * 0.22);
  const rightArmBox: SampleBox = {
    x0: Math.max(minX, torsoBox.x0 - armSpan),
    y0: yShoulder,
    x1: Math.max(minX + 3, torsoBox.x0 + 1),
    y1: yTorsoEnd,
  };
  const leftArmBox: SampleBox = {
    x0: Math.min(maxX - 2, torsoBox.x1 - 1),
    y0: yShoulder,
    x1: Math.min(maxX + 1, torsoBox.x1 + armSpan),
    y1: yTorsoEnd,
  };

  const legY0 = isWaistUpPortrait ? Math.max(yShoulder + 2, maxY - Math.round(fgH * 0.24)) : yTorsoEnd;
  const legY1 = maxY + 1;
  const rightLegBox: SampleBox = {
    x0: Math.max(minX, refinedHeadCx - torsoHalfW),
    y0: legY0,
    x1: refinedHeadCx,
    y1: legY1,
  };
  const leftLegBox: SampleBox = {
    x0: refinedHeadCx,
    y0: legY0,
    x1: Math.min(maxX + 1, refinedHeadCx + torsoHalfW),
    y1: legY1,
  };

  const allFg = collectForegroundSamples(data, bgMask, GRID, { x0: minX, y0: minY, x1: maxX + 1, y1: maxY + 1 });
  const faceBandSamples = collectForegroundSamples(data, bgMask, GRID, {
    x0: headBox.x0 + (headBox.x1 - headBox.x0) * 0.24,
    y0: headBox.y0 + (headBox.y1 - headBox.y0) * 0.34,
    x1: headBox.x1 - (headBox.x1 - headBox.x0) * 0.24,
    y1: headBox.y0 + (headBox.y1 - headBox.y0) * 0.88,
  });
  const skinCandidates = faceBandSamples.filter((s) =>
    isLikelySkinTone(rgbToHex(s.r, s.g, s.b))
  );
  const skinHex = dominantClusterHex(
    skinCandidates.length >= 3 ? skinCandidates : faceBandSamples,
    '#E8B896'
  );
  const skinShadowHex = shadeHex(skinHex, 0.84);
  const skinR = parseInt(skinHex.slice(1, 3), 16);
  const skinG = parseInt(skinHex.slice(3, 5), 16);
  const skinB = parseInt(skinHex.slice(5, 7), 16);

  const rawCrownSamples = collectForegroundSamples(data, bgMask, GRID, {
    x0: headBox.x0,
    y0: headBox.y0,
    x1: headBox.x1,
    y1: headBox.y0 + Math.max(2, (headBox.y1 - headBox.y0) * 0.32),
  });
  const nonDarkCrown = rawCrownSamples.filter((s) => s.lum >= 0.16);
  const hbW = headBox.x1 - headBox.x0;
  const hbH = headBox.y1 - headBox.y0;
  const hairPerimeterSamples = collectForegroundSamples(data, bgMask, GRID, {
    x0: headBox.x0,
    y0: headBox.y0,
    x1: headBox.x1,
    y1: headBox.y0 + Math.max(3, hbH * 0.48),
  }).filter((s) => {
    if (s.lum < 0.15) return false;
    return colorDistSqRgb(s.r, s.g, s.b, skinR, skinG, skinB) >= 950;
  });
  const crownSamples =
    hairPerimeterSamples.length >= 4
      ? hairPerimeterSamples
      : nonDarkCrown.length >= 4
        ? nonDarkCrown
        : rawCrownSamples;
  const hairHex = dominantClusterHex(crownSamples, '#2D2638');
  const hairShadowHex = shadeHex(hairHex, 0.72);

  const eyeZoneSamples = collectForegroundSamples(data, bgMask, GRID, {
    x0: headBox.x0 + hbW * 0.22,
    y0: headBox.y0 + hbH * 0.38,
    x1: headBox.x1 - hbW * 0.22,
    y1: headBox.y0 + hbH * 0.66,
  }).filter(
    (s) =>
      s.lum >= 0.15 &&
      colorDistSqRgb(s.r, s.g, s.b, skinR, skinG, skinB) >= 1200 &&
      !isLikelySkinTone(rgbToHex(s.r, s.g, s.b))
  );
  const torsoBandSamples = collectForegroundSamples(data, bgMask, GRID, torsoBox);
  const fullUpperSamples = collectForegroundSamples(data, bgMask, GRID, {
    x0: minX,
    y0: yShoulder,
    x1: maxX + 1,
    y1: yTorsoEnd,
  });
  const legBandSamples = collectForegroundSamples(data, bgMask, GRID, {
    x0: rightLegBox.x0,
    y0: legY0,
    x1: leftLegBox.x1,
    y1: legY1,
  });

  const accentHex = mostVividHex(allFg, '#3B82F6');
  const eyeHex = mostVividHex(
    eyeZoneSamples,
    mostVividHex(faceBandSamples.filter((s) => !isLikelySkinTone(rgbToHex(s.r, s.g, s.b))), '#3B5998')
  );

  const torsoPrimaryHex = dominantClusterHex(torsoBandSamples, '#2563EB');
  const torsoSecondaryHex = secondaryClusterHex(
    fullUpperSamples,
    torsoPrimaryHex,
    shadeHex(torsoPrimaryHex, 0.72)
  );
  const torsoTrimHex = mostVividHex(fullUpperSamples, accentHex);
  const legsHex = dominantClusterHex(
    legBandSamples,
    isWaistUpPortrait ? shadeHex(torsoPrimaryHex, 0.76) : '#1F2937'
  );
  const bootsHex = shadeHex(legsHex, 0.62);

  // Build full multi-region pixel matrices directly from foreground image regions
  const rawHeadFront = sampleBoxToHexMatrix(data, bgMask, GRID, headBox, 8, 8, hairHex);
  // Replace any dark studio backdrop remnants on head edge rows/cols with extracted hairHex
  const headFront = rawHeadFront.map((row, y) =>
    row.map((hex, x) => {
      if ((y === 0 || x === 0 || x === 7) && nonDarkCrown.length >= 4) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (lum < 0.14) return hairHex;
      }
      return hex;
    })
  );
  let skinPixelCount = 0;
  let visorPixelCount = 0;
  for (let y = 2; y <= 6; y++) {
    for (let x = 1; x <= 6; x++) {
      if (isLikelySkinTone(headFront[y][x])) skinPixelCount++;
      if (y >= 2 && y <= 5 && x >= 2 && x <= 5 && isNeonVisorTone(headFront[y][x])) visorPixelCount++;
    }
  }
  const hasSkinFace = skinPixelCount >= 4 && (visorPixelCount < 4 || skinPixelCount >= visorPixelCount * 2);

  // Extract clean 3D crown/sideburn bangs for Hat overlay without obscuring eyes/face
  const headOverlayFront: Array<Array<string | null>> = headFront.map((row, y) =>
    row.map((hex, x) => {
      if (y === 0) return hex;
      if (y === 1 && (x === 0 || x === 7) && !isLikelySkinTone(hex)) return hex;
      return null;
    })
  );

  const torsoFront = sampleBoxToHexMatrix(data, bgMask, GRID, torsoBox, 8, 12, torsoPrimaryHex);

  const rightArmFront = sampleBoxToHexMatrix(data, bgMask, GRID, rightArmBox, 4, 12, torsoSecondaryHex);
  const leftArmFront = sampleBoxToHexMatrix(data, bgMask, GRID, leftArmBox, 4, 12, torsoSecondaryHex);

  const torsoBack: string[][] = torsoFront.map((row, y) =>
    row.map((_, x) => {
      if (y <= 1) return shadeHex(torsoSecondaryHex, 0.9);
      if (x <= 1) return rightArmFront[y]?.[1] || torsoPrimaryHex;
      if (x >= 6) return leftArmFront[y]?.[2] || torsoPrimaryHex;
      return shadeHex(torsoFront[y][x], 0.88);
    })
  );

  // Jacket 3D overlay highlights collar lapels cleanly using sampled collar pixels
  const torsoOverlayFront: Array<Array<string | null>> = torsoFront.map((row, y) =>
    row.map((hex, x) => {
      if (y === 0 && (x === 2 || x === 5)) return hex;
      if (y === 1 && (x === 2 || x === 5)) return hex;
      return null;
    })
  );

  let rightLegFront: string[][];
  let leftLegFront: string[][];
  if (isWaistUpPortrait) {
    // Cohesive trousers/armor legs matching lower garment tone (no horizontal strip barcode artifacts)
    const trouserMain = shadeHex(legsHex, 0.96);
    const trouserEdge = shadeHex(legsHex, 0.8);
    const bootEdge = shadeHex(bootsHex, 0.84);
    const buildCleanWaistUpLeg = () =>
      Array.from({ length: 12 }, (_, y) =>
        [0, 1, 2, 3].map((x) => {
          if (y >= 9) return x === 0 || x === 3 || y === 11 ? bootEdge : bootsHex;
          if (y === 8) return shadeHex(torsoSecondaryHex, 0.72);
          return x === 0 || x === 3 ? trouserEdge : trouserMain;
        })
      );
    rightLegFront = buildCleanWaistUpLeg();
    leftLegFront = buildCleanWaistUpLeg();
  } else {
    rightLegFront = sampleBoxToHexMatrix(data, bgMask, GRID, rightLegBox, 4, 12, legsHex);
    leftLegFront = sampleBoxToHexMatrix(data, bgMask, GRID, leftLegBox, 4, 12, legsHex);
  }

  const leftEdgeHair = collectForegroundSamples(data, bgMask, GRID, {
    x0: headBox.x0,
    y0: headBox.y0,
    x1: headBox.x0 + Math.max(2, (headBox.x1 - headBox.x0) * 0.3),
    y1: headBox.y1,
  });
  const rightEdgeHair = collectForegroundSamples(data, bgMask, GRID, {
    x0: headBox.x1 - Math.max(2, (headBox.x1 - headBox.x0) * 0.3),
    y0: headBox.y0,
    x1: headBox.x1,
    y1: headBox.y1,
  });

  const directPixels: DirectProjectedPixels = {
    headFront,
    headOverlayFront,
    hasSkinFace,
    torsoFront,
    torsoBack,
    torsoOverlayFront,
    rightArmFront,
    leftArmFront,
    rightLegFront,
    leftLegFront,
    crownHex: hairHex,
    leftSideHairHex: dominantClusterHex(rightEdgeHair, hairHex),
    rightSideHairHex: dominantClusterHex(leftEdgeHair, hairHex),
    backHairHex: mixHex(hairHex, hairShadowHex, 0.35),
  };

  const torsoSamples = [1, 4, 7, 10].map((rowIdx) => torsoFront[rowIdx] || torsoFront[0]);

  return {
    width,
    height,
    fileName,
    hairHex,
    hairShadowHex,
    skinHex,
    skinShadowHex,
    eyeHex,
    torsoPrimaryHex,
    torsoSecondaryHex,
    torsoTrimHex,
    legsHex,
    bootsHex,
    accentHex,
    torsoSamples,
    directPixels,
  };
}
