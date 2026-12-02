export type MinecraftModelType = 'classic' | 'slim';

export type SkinStyleType =
  | 'original'
  | 'realistic'
  | 'anime'
  | 'futuristic'
  | 'robot'
  | 'fantasy'
  | 'custom';

export interface CharacterAnalysis {
  characterName: string;
  characterType: string;
  hairDescription: string;
  faceDescription: string;
  outfitDescription: string;
  accessoriesDescription: string;
  summary: string;
}

export interface SkinGrids {
  headFront: string[]; // 8 rows x 8 chars
  headBack: string[]; // 8 rows x 8 chars
  headSide: string[]; // 8 rows x 8 chars (left-facing template, mirrored for right)
  headTop: string[]; // 8 rows x 8 chars
  headBottom: string[]; // 8 rows x 8 chars
  headOverlayFront: string[]; // 8 rows x 8 chars ('.' = transparent)
  headOverlayTop: string[]; // 8 rows x 8 chars
  headOverlaySide: string[]; // 8 rows x 8 chars
  headOverlayBack: string[]; // 8 rows x 8 chars
  torsoFront: string[]; // 12 rows x 8 chars
  torsoBack: string[]; // 12 rows x 8 chars
  torsoOverlayFront: string[]; // 12 rows x 8 chars
  torsoOverlayBack: string[]; // 12 rows x 8 chars
  armFront: string[]; // 12 rows x 4 chars
  armOverlayFront: string[]; // 12 rows x 4 chars
  legFront: string[]; // 12 rows x 4 chars
  legOverlayFront: string[]; // 12 rows x 4 chars
}

export interface SkinBlueprint {
  analysis: CharacterAnalysis;
  palette: string[]; // Up to 15 hex colors (#RRGGBB) mapped to '1'..'9','A'..'F'
  grids: SkinGrids;
}

export interface UvRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface UvPartDefinition {
  id: string;
  label: string;
  isOverlay: boolean;
  origin: [number, number];
  size: [number, number, number]; // [W, H, D]
  faces: {
    top: UvRect;
    bottom: UvRect;
    right: UvRect;
    front: UvRect;
    left: UvRect;
    back: UvRect;
  };
}

export interface SkinValidationResult {
  valid: boolean;
  width: number;
  height: number;
  modelType: MinecraftModelType;
  javaCompatible: boolean;
  bedrockCompatible: boolean;
  errors: string[];
  warnings: string[];
  stats: {
    baseOpaquePercent: number;
    overlayUsedPercent: number;
    unusedCleanPercent: number;
  };
}

export const SKIN_WIDTH = 64;
export const SKIN_HEIGHT = 64;
export const PALETTE_CODES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F'] as const;

function buildBoxFaces(u: number, v: number, w: number, h: number, d: number): UvPartDefinition['faces'] {
  return {
    top: { x: u + d, y: v, w, h: d },
    bottom: { x: u + d + w, y: v, w, h: d },
    right: { x: u, y: v + d, w: d, h },
    front: { x: u + d, y: v + d, w, h },
    left: { x: u + d + w, y: v + d, w: d, h },
    back: { x: u + d + w + d, y: v + d, w, h },
  };
}

export function getSkinUvParts(modelType: MinecraftModelType): UvPartDefinition[] {
  const armW = modelType === 'slim' ? 3 : 4;
  return [
    {
      id: 'head',
      label: 'Head',
      isOverlay: false,
      origin: [0, 0],
      size: [8, 8, 8],
      faces: buildBoxFaces(0, 0, 8, 8, 8),
    },
    {
      id: 'hat',
      label: 'Hat Overlay',
      isOverlay: true,
      origin: [32, 0],
      size: [8, 8, 8],
      faces: buildBoxFaces(32, 0, 8, 8, 8),
    },
    {
      id: 'rightLeg',
      label: 'Right Leg',
      isOverlay: false,
      origin: [0, 16],
      size: [4, 12, 4],
      faces: buildBoxFaces(0, 16, 4, 12, 4),
    },
    {
      id: 'rightPant',
      label: 'Right Pant Overlay',
      isOverlay: true,
      origin: [0, 32],
      size: [4, 12, 4],
      faces: buildBoxFaces(0, 32, 4, 12, 4),
    },
    {
      id: 'torso',
      label: 'Torso',
      isOverlay: false,
      origin: [16, 16],
      size: [8, 12, 4],
      faces: buildBoxFaces(16, 16, 8, 12, 4),
    },
    {
      id: 'jacket',
      label: 'Jacket Overlay',
      isOverlay: true,
      origin: [16, 32],
      size: [8, 12, 4],
      faces: buildBoxFaces(16, 32, 8, 12, 4),
    },
    {
      id: 'rightArm',
      label: 'Right Arm',
      isOverlay: false,
      origin: [40, 16],
      size: [armW, 12, 4],
      faces: buildBoxFaces(40, 16, armW, 12, 4),
    },
    {
      id: 'rightSleeve',
      label: 'Right Sleeve Overlay',
      isOverlay: true,
      origin: [40, 32],
      size: [armW, 12, 4],
      faces: buildBoxFaces(40, 32, armW, 12, 4),
    },
    {
      id: 'leftLeg',
      label: 'Left Leg',
      isOverlay: false,
      origin: [16, 48],
      size: [4, 12, 4],
      faces: buildBoxFaces(16, 48, 4, 12, 4),
    },
    {
      id: 'leftPant',
      label: 'Left Pant Overlay',
      isOverlay: true,
      origin: [0, 48],
      size: [4, 12, 4],
      faces: buildBoxFaces(0, 48, 4, 12, 4),
    },
    {
      id: 'leftArm',
      label: 'Left Arm',
      isOverlay: false,
      origin: [32, 48],
      size: [armW, 12, 4],
      faces: buildBoxFaces(32, 48, armW, 12, 4),
    },
    {
      id: 'leftSleeve',
      label: 'Left Sleeve Overlay',
      isOverlay: true,
      origin: [48, 48],
      size: [armW, 12, 4],
      faces: buildBoxFaces(48, 48, armW, 12, 4),
    },
  ];
}

export function parseHexColor(hex: string): [number, number, number] {
  const clean = (hex || '').trim().replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return [128, 128, 128];
}

export function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function normalizeGrid(rows: string[] | undefined, width: number, height: number, fallbackChar: string): string[] {
  const out: string[] = [];
  const safeRows = Array.isArray(rows) ? rows : [];
  for (let y = 0; y < height; y++) {
    const raw = typeof safeRows[y] === 'string' ? safeRows[y].toUpperCase() : '';
    let row = '';
    for (let x = 0; x < width; x++) {
      const ch = raw[x];
      if (ch && (ch === '.' || (PALETTE_CODES as readonly string[]).includes(ch))) {
        row += ch;
      } else if (raw.length > 0) {
        const clamped = raw[Math.min(x, raw.length - 1)];
        row += clamped && (clamped === '.' || (PALETTE_CODES as readonly string[]).includes(clamped)) ? clamped : fallbackChar;
      } else {
        row += fallbackChar;
      }
    }
    out.push(row);
  }
  return out;
}

function mirrorGridHorizontal(grid: string[]): string[] {
  return grid.map((row) => row.split('').reverse().join(''));
}

function adaptArmWidth(grid4: string[], armW: number): string[] {
  if (armW === 4) return grid4;
  // Convert 4px arm row (cols 0,1,2,3) -> 3px slim arm (cols 0, 1, 3) preserving outer silhouette edges
  return grid4.map((row) => `${row[0] ?? '.'}${row[1] ?? '.'}${row[3] ?? row[2] ?? '.'}`);
}

function setPixel(
  rgba: Uint8ClampedArray,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number
): void {
  if (x < 0 || x >= SKIN_WIDTH || y < 0 || y >= SKIN_HEIGHT) return;
  const idx = (y * SKIN_WIDTH + x) * 4;
  rgba[idx] = clampByte(r);
  rgba[idx + 1] = clampByte(g);
  rgba[idx + 2] = clampByte(b);
  rgba[idx + 3] = clampByte(a);
}

function getPixel(rgba: Uint8ClampedArray, x: number, y: number): [number, number, number, number] {
  const idx = (y * SKIN_WIDTH + x) * 4;
  return [rgba[idx], rgba[idx + 1], rgba[idx + 2], rgba[idx + 3]];
}

function hashNoise(x: number, y: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

function buildPaletteMap(palette: string[]): Map<string, [number, number, number]> {
  const map = new Map<string, [number, number, number]>();
  const fallbackPalette = [
    '#F1C27D', '#D9A066', '#2B2B38', '#44445A', '#3B82F6',
    '#FFFFFF', '#1E293B', '#334155', '#64748B', '#0F172A',
    '#1F2937', '#F59E0B', '#94A3B8', '#475569', '#E2E8F0',
  ];
  for (let i = 0; i < PALETTE_CODES.length; i++) {
    const hex = palette[i] || fallbackPalette[i];
    map.set(PALETTE_CODES[i], parseHexColor(hex));
  }
  return map;
}

function paintRectFromGrid(
  rgba: Uint8ClampedArray,
  rect: UvRect,
  grid: string[],
  paletteMap: Map<string, [number, number, number]>,
  options: {
    opaque: boolean;
    shadeMultiplier?: number;
    detailLevel?: number;
    protectCenterFace?: boolean;
  }
): void {
  const { opaque, shadeMultiplier = 1, detailLevel = 2, protectCenterFace = false } = options;
  for (let gy = 0; gy < rect.h; gy++) {
    const row = grid[gy] || '';
    for (let gx = 0; gx < rect.w; gx++) {
      const code = row[gx] || (opaque ? '1' : '.');
      if (code === '.') {
        if (!opaque) {
          setPixel(rgba, rect.x + gx, rect.y + gy, 0, 0, 0, 0);
        } else {
          const rgb = paletteMap.get('1') || [200, 160, 128];
          setPixel(rgba, rect.x + gx, rect.y + gy, rgb[0] * shadeMultiplier, rgb[1] * shadeMultiplier, rgb[2] * shadeMultiplier, 255);
        }
        continue;
      }

      const rgb = paletteMap.get(code) || paletteMap.get('1') || [128, 128, 128];
      let factor = shadeMultiplier;

      if (detailLevel >= 2 && !(protectCenterFace && gy >= 2 && gy <= 6 && gx >= 1 && gx <= 6)) {
        // Subtle pixel-art bevel shading at boundaries & micro-texture variation
        if (detailLevel >= 3) {
          const jitter = (hashNoise(rect.x + gx, rect.y + gy) - 0.5) * 0.08;
          factor += jitter;
        }
        if (gy === rect.h - 1) factor -= 0.05;
        if (gy === 0 && !protectCenterFace) factor += 0.03;
      }

      setPixel(rgba, rect.x + gx, rect.y + gy, rgb[0] * factor, rgb[1] * factor, rgb[2] * factor, 255);
    }
  }
}

function synthesizeSideGrid(front: string[], back: string[], depth: number, side: 'left' | 'right'): string[] {
  const h = front.length;
  const w = front[0]?.length || 4;
  const frontCol = side === 'left' ? w - 1 : 0;
  const backCol = side === 'left' ? 0 : w - 1;
  const out: string[] = [];
  for (let y = 0; y < h; y++) {
    let row = '';
    const fChar = front[y]?.[frontCol] || '1';
    const bChar = back[y]?.[backCol] || fChar;
    for (let d = 0; d < depth; d++) {
      const useFront = side === 'left' ? d < depth / 2 : d >= depth / 2;
      row += useFront ? fChar : bChar;
    }
    out.push(row);
  }
  return out;
}

function synthesizeCapGrid(front: string[], back: string[], w: number, d: number, fromTop: boolean): string[] {
  const rowIdx = fromTop ? 0 : front.length - 1;
  const fRow = front[rowIdx] || '1'.repeat(w);
  const bRow = back[rowIdx] || fRow;
  const out: string[] = [];
  for (let z = 0; z < d; z++) {
    out.push(z < d / 2 ? fRow : bRow);
  }
  return out;
}

export function compileBlueprintToRgba(
  blueprint: SkinBlueprint,
  modelType: MinecraftModelType,
  detailLevel = 2
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(SKIN_WIDTH * SKIN_HEIGHT * 4);
  const paletteMap = buildPaletteMap(blueprint.palette);
  const armW = modelType === 'slim' ? 3 : 4;
  const parts = new Map(getSkinUvParts(modelType).map((p) => [p.id, p]));

  const g = blueprint.grids ?? ({} as SkinGrids);
  const headFront = normalizeGrid(g.headFront, 8, 8, '1');
  const headBack = normalizeGrid(g.headBack, 8, 8, '3');
  const headSideLeft = normalizeGrid(g.headSide, 8, 8, '3');
  const headSideRight = mirrorGridHorizontal(headSideLeft);
  const headTop = normalizeGrid(g.headTop, 8, 8, '3');
  const headBottom = normalizeGrid(g.headBottom, 8, 8, '1');

  const hatFront = normalizeGrid(g.headOverlayFront, 8, 8, '.');
  const hatBack = normalizeGrid(g.headOverlayBack, 8, 8, '.');
  const hatSideLeft = normalizeGrid(g.headOverlaySide, 8, 8, '.');
  const hatSideRight = mirrorGridHorizontal(hatSideLeft);
  const hatTop = normalizeGrid(g.headOverlayTop, 8, 8, '.');
  const hatBottom = normalizeGrid(undefined, 8, 8, '.');

  const torsoFront = normalizeGrid(g.torsoFront, 8, 12, '7');
  const torsoBack = normalizeGrid(g.torsoBack, 8, 12, '7');
  const torsoLeft = synthesizeSideGrid(torsoFront, torsoBack, 4, 'left');
  const torsoRight = synthesizeSideGrid(torsoFront, torsoBack, 4, 'right');
  const torsoTop = synthesizeCapGrid(torsoFront, torsoBack, 8, 4, true);
  const torsoBottom = synthesizeCapGrid(torsoFront, torsoBack, 8, 4, false);

  const jacketFront = normalizeGrid(g.torsoOverlayFront, 8, 12, '.');
  const jacketBack = normalizeGrid(g.torsoOverlayBack, 8, 12, '.');
  const jacketLeft = synthesizeSideGrid(jacketFront, jacketBack, 4, 'left');
  const jacketRight = synthesizeSideGrid(jacketFront, jacketBack, 4, 'right');
  const jacketTop = synthesizeCapGrid(jacketFront, jacketBack, 8, 4, true);
  const jacketBottom = synthesizeCapGrid(jacketFront, jacketBack, 8, 4, false);

  const armFront4 = normalizeGrid(g.armFront, 4, 12, '7');
  const armFrontRight = adaptArmWidth(armFront4, armW);
  const armFrontLeft = mirrorGridHorizontal(armFrontRight);
  const armOverlay4 = normalizeGrid(g.armOverlayFront, 4, 12, '.');
  const armOverlayRight = adaptArmWidth(armOverlay4, armW);
  const armOverlayLeft = mirrorGridHorizontal(armOverlayRight);

  const legFrontRight = normalizeGrid(g.legFront, 4, 12, 'A');
  const legFrontLeft = mirrorGridHorizontal(legFrontRight);
  const legOverlayRight = normalizeGrid(g.legOverlayFront, 4, 12, '.');
  const legOverlayLeft = mirrorGridHorizontal(legOverlayRight);

  // Paint Head
  const head = parts.get('head')!;
  paintRectFromGrid(rgba, head.faces.front, headFront, paletteMap, { opaque: true, detailLevel, protectCenterFace: true });
  paintRectFromGrid(rgba, head.faces.back, headBack, paletteMap, { opaque: true, shadeMultiplier: 0.94, detailLevel });
  paintRectFromGrid(rgba, head.faces.left, headSideLeft, paletteMap, { opaque: true, shadeMultiplier: 0.96, detailLevel });
  paintRectFromGrid(rgba, head.faces.right, headSideRight, paletteMap, { opaque: true, shadeMultiplier: 0.96, detailLevel });
  paintRectFromGrid(rgba, head.faces.top, headTop, paletteMap, { opaque: true, shadeMultiplier: 1.03, detailLevel });
  paintRectFromGrid(rgba, head.faces.bottom, headBottom, paletteMap, { opaque: true, shadeMultiplier: 0.85, detailLevel });

  // Paint Hat Overlay
  const hat = parts.get('hat')!;
  paintRectFromGrid(rgba, hat.faces.front, hatFront, paletteMap, { opaque: false, detailLevel });
  paintRectFromGrid(rgba, hat.faces.back, hatBack, paletteMap, { opaque: false, shadeMultiplier: 0.95, detailLevel });
  paintRectFromGrid(rgba, hat.faces.left, hatSideLeft, paletteMap, { opaque: false, shadeMultiplier: 0.96, detailLevel });
  paintRectFromGrid(rgba, hat.faces.right, hatSideRight, paletteMap, { opaque: false, shadeMultiplier: 0.96, detailLevel });
  paintRectFromGrid(rgba, hat.faces.top, hatTop, paletteMap, { opaque: false, shadeMultiplier: 1.03, detailLevel });
  paintRectFromGrid(rgba, hat.faces.bottom, hatBottom, paletteMap, { opaque: false, detailLevel });

  // Paint Torso
  const torso = parts.get('torso')!;
  paintRectFromGrid(rgba, torso.faces.front, torsoFront, paletteMap, { opaque: true, detailLevel });
  paintRectFromGrid(rgba, torso.faces.back, torsoBack, paletteMap, { opaque: true, shadeMultiplier: 0.94, detailLevel });
  paintRectFromGrid(rgba, torso.faces.left, torsoLeft, paletteMap, { opaque: true, shadeMultiplier: 0.9, detailLevel });
  paintRectFromGrid(rgba, torso.faces.right, torsoRight, paletteMap, { opaque: true, shadeMultiplier: 0.9, detailLevel });
  paintRectFromGrid(rgba, torso.faces.top, torsoTop, paletteMap, { opaque: true, shadeMultiplier: 0.95, detailLevel });
  paintRectFromGrid(rgba, torso.faces.bottom, torsoBottom, paletteMap, { opaque: true, shadeMultiplier: 0.85, detailLevel });

  // Paint Jacket Overlay
  const jacket = parts.get('jacket')!;
  paintRectFromGrid(rgba, jacket.faces.front, jacketFront, paletteMap, { opaque: false, detailLevel });
  paintRectFromGrid(rgba, jacket.faces.back, jacketBack, paletteMap, { opaque: false, shadeMultiplier: 0.95, detailLevel });
  paintRectFromGrid(rgba, jacket.faces.left, jacketLeft, paletteMap, { opaque: false, shadeMultiplier: 0.92, detailLevel });
  paintRectFromGrid(rgba, jacket.faces.right, jacketRight, paletteMap, { opaque: false, shadeMultiplier: 0.92, detailLevel });
  paintRectFromGrid(rgba, jacket.faces.top, jacketTop, paletteMap, { opaque: false, detailLevel });
  paintRectFromGrid(rgba, jacket.faces.bottom, jacketBottom, paletteMap, { opaque: false, detailLevel });

  // Paint Arms
  const paintLimb = (
    partId: string,
    frontGrid: string[],
    opaque: boolean,
    width: number
  ) => {
    const part = parts.get(partId)!;
    const backGrid = mirrorGridHorizontal(frontGrid);
    const leftGrid = synthesizeSideGrid(frontGrid, backGrid, 4, 'left');
    const rightGrid = synthesizeSideGrid(frontGrid, backGrid, 4, 'right');
    const topGrid = synthesizeCapGrid(frontGrid, backGrid, width, 4, true);
    const bottomGrid = synthesizeCapGrid(frontGrid, backGrid, width, 4, false);
    paintRectFromGrid(rgba, part.faces.front, frontGrid, paletteMap, { opaque, detailLevel });
    paintRectFromGrid(rgba, part.faces.back, backGrid, paletteMap, { opaque, shadeMultiplier: 0.94, detailLevel });
    paintRectFromGrid(rgba, part.faces.left, leftGrid, paletteMap, { opaque, shadeMultiplier: 0.92, detailLevel });
    paintRectFromGrid(rgba, part.faces.right, rightGrid, paletteMap, { opaque, shadeMultiplier: 0.92, detailLevel });
    paintRectFromGrid(rgba, part.faces.top, topGrid, paletteMap, { opaque, shadeMultiplier: 1.02, detailLevel });
    paintRectFromGrid(rgba, part.faces.bottom, bottomGrid, paletteMap, { opaque, shadeMultiplier: 0.86, detailLevel });
  };

  paintLimb('rightArm', armFrontRight, true, armW);
  paintLimb('leftArm', armFrontLeft, true, armW);
  paintLimb('rightSleeve', armOverlayRight, false, armW);
  paintLimb('leftSleeve', armOverlayLeft, false, armW);

  // Paint Legs
  paintLimb('rightLeg', legFrontRight, true, 4);
  paintLimb('leftLeg', legFrontLeft, true, 4);
  paintLimb('rightPant', legOverlayRight, false, 4);
  paintLimb('leftPant', legOverlayLeft, false, 4);

  return rgba;
}

export function isPointInRect(x: number, y: number, r: UvRect): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

export function getAllUvMasks(modelType: MinecraftModelType): {
  baseMask: Uint8Array;
  overlayMask: Uint8Array;
} {
  const baseMask = new Uint8Array(SKIN_WIDTH * SKIN_HEIGHT);
  const overlayMask = new Uint8Array(SKIN_WIDTH * SKIN_HEIGHT);
  const parts = getSkinUvParts(modelType);

  for (const part of parts) {
    const target = part.isOverlay ? overlayMask : baseMask;
    for (const face of Object.values(part.faces)) {
      for (let y = face.y; y < face.y + face.h; y++) {
        for (let x = face.x; x < face.x + face.w; x++) {
          if (x >= 0 && x < SKIN_WIDTH && y >= 0 && y < SKIN_HEIGHT) {
            target[y * SKIN_WIDTH + x] = 1;
          }
        }
      }
    }
  }
  return { baseMask, overlayMask };
}

/**
 * Cleans unused dead-zone pixels and forces base skin regions opaque
 * so the resulting 64x64 texture strictly conforms to Minecraft Java & Bedrock specs.
 */
export function sanitizeSkinRgba(rgba: Uint8ClampedArray, modelType: MinecraftModelType): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const { baseMask, overlayMask } = getAllUvMasks(modelType);

  for (let i = 0; i < SKIN_WIDTH * SKIN_HEIGHT; i++) {
    const idx = i * 4;
    if (baseMask[i] === 1) {
      // Base layer must be opaque
      if (out[idx + 3] < 255) {
        out[idx + 3] = 255;
      }
    } else if (overlayMask[i] === 1) {
      // Overlay layer is binary or semi-alpha; snap very faint alpha noise to transparent
      if (out[idx + 3] < 16) {
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
      }
    } else {
      // Unused UV space must remain transparent
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
    }
  }
  return out;
}

/**
 * Converts an existing 64x64 RGBA skin between Classic (4px arm) and Slim (3px arm) UV layouts.
 */
export function convertSkinModelRgba(
  rgba: Uint8ClampedArray,
  fromModel: MinecraftModelType,
  toModel: MinecraftModelType
): Uint8ClampedArray {
  if (fromModel === toModel) return sanitizeSkinRgba(rgba, toModel);
  const out = new Uint8ClampedArray(rgba);
  const armPairs: Array<{ x: number; y: number }> = [
    { x: 40, y: 16 }, // rightArm
    { x: 40, y: 32 }, // rightSleeve
    { x: 32, y: 48 }, // leftArm
    { x: 48, y: 48 }, // leftSleeve
  ];

  const oldW = fromModel === 'slim' ? 3 : 4;
  const newW = toModel === 'slim' ? 3 : 4;

  for (const origin of armPairs) {
    const oldFaces = buildBoxFaces(origin.x, origin.y, oldW, 12, 4);
    const newFaces = buildBoxFaces(origin.x, origin.y, newW, 12, 4);
    const isOverlay = origin.y === 32 || (origin.x === 48 && origin.y === 48);

    // Clear full 16x16 block first
    for (let dy = 0; dy < 16; dy++) {
      for (let dx = 0; dx < 16; dx++) {
        setPixel(out, origin.x + dx, origin.y + dy, 0, 0, 0, 0);
      }
    }

    const remapFace = (src: UvRect, dst: UvRect) => {
      for (let y = 0; y < dst.h; y++) {
        for (let x = 0; x < dst.w; x++) {
          const sx = src.w === dst.w ? x : Math.min(src.w - 1, Math.floor((x * src.w) / dst.w));
          const [r, g, b, a] = getPixel(rgba, src.x + sx, src.y + y);
          setPixel(out, dst.x + x, dst.y + y, r, g, b, isOverlay ? a : 255);
        }
      }
    };

    remapFace(oldFaces.top, newFaces.top);
    remapFace(oldFaces.bottom, newFaces.bottom);
    remapFace(oldFaces.right, newFaces.right);
    remapFace(oldFaces.front, newFaces.front);
    remapFace(oldFaces.left, newFaces.left);
    remapFace(oldFaces.back, newFaces.back);
  }

  return sanitizeSkinRgba(out, toModel);
}

export function validateMinecraftSkinRgba(
  rgba: Uint8ClampedArray,
  modelType: MinecraftModelType,
  width = SKIN_WIDTH,
  height = SKIN_HEIGHT
): SkinValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (width !== SKIN_WIDTH || height !== SKIN_HEIGHT) {
    errors.push(`Skin dimensions must be exactly 64x64 (received ${width}x${height}).`);
  }
  if (rgba.length !== SKIN_WIDTH * SKIN_HEIGHT * 4) {
    errors.push(`Pixel buffer must contain ${SKIN_WIDTH * SKIN_HEIGHT * 4} RGBA bytes.`);
  }

  if (errors.length > 0) {
    return {
      valid: false,
      width,
      height,
      modelType,
      javaCompatible: false,
      bedrockCompatible: false,
      errors,
      warnings,
      stats: { baseOpaquePercent: 0, overlayUsedPercent: 0, unusedCleanPercent: 0 },
    };
  }

  const { baseMask, overlayMask } = getAllUvMasks(modelType);
  let baseTotal = 0;
  let baseOpaque = 0;
  let overlayTotal = 0;
  let overlayUsed = 0;
  let unusedTotal = 0;
  let unusedClean = 0;

  for (let i = 0; i < SKIN_WIDTH * SKIN_HEIGHT; i++) {
    const alpha = rgba[i * 4 + 3];
    if (baseMask[i] === 1) {
      baseTotal++;
      if (alpha === 255) baseOpaque++;
    } else if (overlayMask[i] === 1) {
      overlayTotal++;
      if (alpha > 0) overlayUsed++;
    } else {
      unusedTotal++;
      if (alpha === 0) unusedClean++;
    }
  }

  if (baseOpaque < baseTotal) {
    errors.push(`${baseTotal - baseOpaque} required base UV pixels are transparent or semi-transparent.`);
  }
  if (unusedClean < unusedTotal) {
    warnings.push(`${unusedTotal - unusedClean} pixels outside standard UV bounds contain non-zero alpha.`);
  }
  if (overlayUsed === 0) {
    warnings.push('No 3D outer overlay pixels (hat, jacket, sleeves) are active.');
  }

  const baseOpaquePercent = Math.round((baseOpaque / baseTotal) * 100);
  const overlayUsedPercent = Math.round((overlayUsed / overlayTotal) * 100);
  const unusedCleanPercent = Math.round((unusedClean / unusedTotal) * 100);

  return {
    valid: errors.length === 0,
    width,
    height,
    modelType,
    javaCompatible: errors.length === 0,
    bedrockCompatible: errors.length === 0,
    errors,
    warnings,
    stats: {
      baseOpaquePercent,
      overlayUsedPercent,
      unusedCleanPercent,
    },
  };
}
