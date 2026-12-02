import {
  compileBlueprintToRgba,
  getSkinUvParts,
  parseHexColor,
  sanitizeSkinRgba,
  SKIN_HEIGHT,
  SKIN_WIDTH,
  validateMinecraftSkinRgba,
  type MinecraftModelType,
  type SkinBlueprint,
  type SkinStyleType,
  type SkinValidationResult,
  type UvRect,
} from './minecraftSkin.ts';

export type SkinEngineMode = 'local' | 'gemini';

export interface DirectProjectedPixels {
  /** 8 rows x 8 cols (#RRGGBB) sampled directly from the character head region */
  headFront: string[][];
  /** 8 rows x 8 cols (#RRGGBB | null) for 3D Hat overlay (hair bangs, hood rim, crest) */
  headOverlayFront: Array<Array<string | null>>;
  /** True when the face center contains skin tones; false for full-face helmets/visors/masks */
  hasSkinFace: boolean;
  /** 12 rows x 8 cols (#RRGGBB) sampled directly from torso */
  torsoFront: string[][];
  /** 12 rows x 8 cols (#RRGGBB) back torso/cloak colors */
  torsoBack: string[][];
  /** 12 rows x 8 cols (#RRGGBB | null) 3D jacket/armor/cape overlay */
  torsoOverlayFront: Array<Array<string | null>>;
  /** 12 rows x 4 cols (#RRGGBB) viewer-left side -> character Right Arm */
  rightArmFront: string[][];
  /** 12 rows x 4 cols (#RRGGBB) viewer-right side -> character Left Arm */
  leftArmFront: string[][];
  /** 12 rows x 4 cols (#RRGGBB) lower-left -> Right Leg */
  rightLegFront: string[][];
  /** 12 rows x 4 cols (#RRGGBB) lower-right -> Left Leg */
  leftLegFront: string[][];
  crownHex: string;
  leftSideHairHex: string;
  rightSideHairHex: string;
  backHairHex: string;
}

export interface SampledImageFeatures {
  width: number;
  height: number;
  fileName?: string;
  hairHex: string;
  hairShadowHex: string;
  skinHex: string;
  skinShadowHex: string;
  eyeHex: string;
  torsoPrimaryHex: string;
  torsoSecondaryHex: string;
  torsoTrimHex: string;
  legsHex: string;
  bootsHex: string;
  accentHex: string;
  /** Optional 8x4 upper torso sampled hex grid (4 rows x 8 cols) for outfit color faithfulness */
  torsoSamples?: string[][];
  /** Optional full multi-region pixel projection sampled directly from the foreground character */
  directPixels?: DirectProjectedPixels;
}

export interface LocalSkinResult {
  pngDataUrl: string;
  rgba: Uint8ClampedArray;
  blueprint: SkinBlueprint;
  validation: SkinValidationResult;
  modelType: MinecraftModelType;
  skinStyle: SkinStyleType;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clamp(v, 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHexColor(hex);
  return rgbToHex(r * factor, g * factor, b * factor);
}

export function mixHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = parseHexColor(hexA);
  const [r2, g2, b2] = parseHexColor(hexB);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

function colorDistSq(hexA: string, hexB: string): number {
  const [r1, g1, b1] = parseHexColor(hexA);
  const [r2, g2, b2] = parseHexColor(hexB);
  return (r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2;
}

function deriveStylePalette(
  features: SampledImageFeatures,
  skinStyle: SkinStyleType,
  preserveColors: boolean,
  customNote?: string
): string[] {
  // Palette indices:
  // 1: skin base, 2: skin shadow, 3: hair base, 4: hair highlight, 5: eye iris / accent
  // 6: eye sclera, 7: outfit primary, 8: outfit shadow, 9: outfit secondary / lapel
  // A: pants, B: boots, C: trim / belt / emblem, D: hair deep shadow, E: metallic/visor highlight, F: outline/glove dark
  let skin = features.skinHex || '#E8B896';
  let skinShadow = features.skinShadowHex || shadeHex(skin, 0.84);
  let hair = features.hairHex || '#2D2638';
  let hairLight = shadeHex(hair, 1.24);
  let hairDark = features.hairShadowHex || shadeHex(hair, 0.72);
  let eye = features.eyeHex || '#3B82F6';
  const sclera = '#F8FAFC';
  let outfit1 = features.torsoPrimaryHex || '#2563EB';
  let outfitShadow = shadeHex(outfit1, 0.74);
  let outfit2 = features.torsoSecondaryHex || '#1E293B';
  let pants = features.legsHex || '#1F2937';
  let boots = features.bootsHex || '#111827';
  let trim = features.torsoTrimHex || features.accentHex || '#F59E0B';
  let highlight = '#93C5FD';
  let darkOutline = '#0F172A';

  // When preserveColors is enabled, keep the exact sampled image colors intact
  if (!preserveColors) {
    if (skinStyle === 'robot') {
      skin = '#94A3B8';
      skinShadow = '#64748B';
      hair = '#475569';
      hairLight = '#CBD5E1';
      hairDark = '#334155';
      eye = '#38BDF8';
      outfit1 = '#64748B';
      outfitShadow = '#334155';
      outfit2 = '#1E293B';
      trim = '#22D3EE';
    } else if (skinStyle === 'futuristic') {
      outfit1 = '#1E293B';
      outfitShadow = '#0F172A';
      outfit2 = '#334155';
      trim = '#06B6D4';
      eye = '#22D3EE';
    } else if (skinStyle === 'fantasy') {
      outfit1 = '#7C2D12';
      outfitShadow = '#451A03';
      outfit2 = '#475569';
      trim = '#F59E0B';
    }
  }

  if (!preserveColors) {
    if (skinStyle === 'robot') {
      hair = mixHex(hair, '#64748B', 0.45);
      hairLight = mixHex(hairLight, '#E2E8F0', 0.5);
      hairDark = shadeHex(hair, 0.65);
      skin = mixHex(skin, '#CBD5E1', 0.55);
      skinShadow = shadeHex(skin, 0.76);
      highlight = '#38BDF8';
    } else if (skinStyle === 'futuristic') {
      trim = mixHex(trim, '#22D3EE', 0.45);
      highlight = '#60A5FA';
      outfitShadow = shadeHex(outfit1, 0.7);
    } else if (skinStyle === 'anime') {
      hairLight = shadeHex(hair, 1.32);
      eye = mixHex(eye, '#60A5FA', 0.2);
      highlight = '#FFFFFF';
    } else if (skinStyle === 'fantasy') {
      trim = mixHex(trim, '#F59E0B', 0.4);
      boots = mixHex(boots, '#3F2718', 0.4);
    } else if (skinStyle === 'realistic') {
      skinShadow = shadeHex(skin, 0.78);
      outfitShadow = shadeHex(outfit1, 0.7);
    }
  }
  if (skinStyle === 'custom' && customNote) {
    const note = customNote.toLowerCase();
    if (note.includes('gold') || note.includes('royal')) trim = '#FACC15';
    if (note.includes('fire') || note.includes('flame')) {
      outfit1 = mixHex(outfit1, '#DC2626', 0.5);
      trim = '#F97316';
    }
    if (note.includes('cyber') || note.includes('neon')) trim = '#22D3EE';
  }

  if (colorDistSq(outfit1, outfit2) < 900) {
    outfit2 = shadeHex(outfit1, 1.32);
  }
  if (colorDistSq(pants, boots) < 500) {
    boots = shadeHex(pants, 0.65);
  }
  darkOutline = shadeHex(outfit2, 0.55);

  return [
    skin,
    skinShadow,
    hair,
    hairLight,
    eye,
    sclera,
    outfit1,
    outfitShadow,
    outfit2,
    pants,
    boots,
    trim,
    hairDark,
    highlight,
    darkOutline,
  ];
}

function buildLocalGrids(
  features: SampledImageFeatures,
  skinStyle: SkinStyleType,
  preserveOutfit: boolean,
  preserveAccessories: boolean,
  palette: string[]
): SkinBlueprint['grids'] {
  const isRobot = skinStyle === 'robot';
  const isFuturistic = skinStyle === 'futuristic';
  const isFantasy = skinStyle === 'fantasy';

  const headFront = isRobot
    ? [
        'DDD33DDD',
        'D334433D',
        '33EEEE33',
        '31111113',
        '155EE551',
        '11122111',
        '12999921',
        '22222222',
      ]
    : [
        'DDD33DDD',
        'D343343D',
        '33111133',
        '31111113',
        '16511561',
        '11111111',
        '11122111',
        '21111112',
      ];

  const headBack = [
    'DDD33DDD',
    'D334433D',
    '33333333',
    '33433433',
    '33333333',
    'D333333D',
    'DD3333DD',
    'DDDDDDDD',
  ];

  const headSide = [
    'DDD33DDD',
    'D343333D',
    '33333313',
    '33331111',
    '33311111',
    '33111111',
    'D1111111',
    'D2111112',
  ];

  const headTop = [
    'DDD33DDD',
    'D334433D',
    '33433433',
    '33333333',
    '33433433',
    '33333333',
    'D334433D',
    'DDD33DDD',
  ];

  const headBottom = Array.from({ length: 8 }, () => '22222222');

  const headOverlayFront = !preserveAccessories
    ? Array.from({ length: 8 }, () => '........')
    : isRobot || isFuturistic
      ? [
          '..3443..',
          '.3....3.',
          '.C....C.',
          '.CEEEEC.',
          '........',
          '........',
          '........',
          '........',
        ]
      : isFantasy
        ? [
            '..C44C..',
            '.3C..C3.',
            '3......3',
            '........',
            '........',
            '........',
            '........',
            '........',
          ]
        : [
            '..4334..',
            '.33..33.',
            '3......3',
            '........',
            '........',
            '........',
            '........',
            '........',
          ];

  const headOverlayTop = !preserveAccessories
    ? Array.from({ length: 8 }, () => '........')
    : [
        '........',
        '..4..4..',
        '.343343.',
        '..3..3..',
        '........',
        '........',
        '........',
        '........',
      ];

  const headOverlaySide = !preserveAccessories
    ? Array.from({ length: 8 }, () => '........')
    : isRobot || isFuturistic
      ? [
          '........',
          '..CCCC..',
          '..C..C..',
          '..C..C..',
          '........',
          '........',
          '........',
          '........',
        ]
      : [
          '........',
          '333.....',
          '33......',
          '3.......',
          '........',
          '........',
          '........',
          '........',
        ];

  const headOverlayBack = !preserveAccessories
    ? Array.from({ length: 8 }, () => '........')
    : [
        '..3443..',
        '.33..33.',
        '........',
        '........',
        '........',
        '........',
        '........',
        '........',
      ];

  // Build torso grid using sampled image colors when preserving outfit
  const torsoFront: string[] = [];
  const torsoPaletteChoices: Array<{ code: string; hex: string }> = [
    { code: '7', hex: palette[6] },
    { code: '8', hex: palette[7] },
    { code: '9', hex: palette[8] },
    { code: 'C', hex: palette[11] },
    { code: 'F', hex: palette[14] },
  ];

  const pickTorsoCode = (sampleHex: string): string => {
    let best = '7';
    let bestDist = Infinity;
    for (const entry of torsoPaletteChoices) {
      const d = colorDistSq(sampleHex, entry.hex);
      if (d < bestDist) {
        bestDist = d;
        best = entry.code;
      }
    }
    return best;
  };

  for (let r = 0; r < 12; r++) {
    if (r === 0) {
      torsoFront.push('99711799');
    } else if (r === 1) {
      torsoFront.push('97922979');
    } else if (r === 9) {
      torsoFront.push('FFFCCFFF');
    } else if (r === 11) {
      torsoFront.push('88888888');
    } else if (preserveOutfit && features.torsoSamples && features.torsoSamples.length >= 4) {
      const sampleRowIdx = Math.min(
        features.torsoSamples.length - 1,
        Math.floor(((r - 2) / 9) * features.torsoSamples.length)
      );
      const sRow = features.torsoSamples[sampleRowIdx] || [];
      let rowStr = '';
      for (let c = 0; c < 8; c++) {
        if (r === 4 && (c === 3 || c === 4)) {
          rowStr += 'C';
        } else {
          const hex = sRow[c];
          rowStr += hex ? pickTorsoCode(hex) : c === 0 || c === 7 ? '8' : '7';
        }
      }
      torsoFront.push(rowStr);
    } else {
      torsoFront.push(
        r === 4 ? '789CC987' : r % 2 === 0 ? '77977977' : '78777787'
      );
    }
  }

  const torsoBack = [
    '99988999',
    '97788779',
    '77777777',
    '78777787',
    '777CC777',
    '77777777',
    '77877877',
    '77777777',
    '87777778',
    'FFFFFFFF',
    '77777777',
    '88888888',
  ];

  const torsoOverlayFront = !preserveAccessories
    ? Array.from({ length: 12 }, () => '........')
    : [
        '..9..9..',
        '..C99C..',
        '.9....9.',
        '.9....9.',
        '........',
        '........',
        '........',
        '........',
        '........',
        'FFFCCFFF',
        '........',
        '........',
      ];

  const torsoOverlayBack = !preserveAccessories
    ? Array.from({ length: 12 }, () => '........')
    : isFantasy
      ? [
          '.C9999C.',
          '.988889.',
          '.988889.',
          '.988889.',
          '.988889.',
          '.988889.',
          '.988889.',
          '.C9889C.',
          '........',
          '........',
          '........',
          '........',
        ]
      : Array.from({ length: 12 }, (_, r) => (r === 9 ? 'FFFFFFFF' : '........'));

  const armFront = [
    '9999',
    '7997',
    '7777',
    '7777',
    '7887',
    '7777',
    '7777',
    '8888',
    'CCCC',
    isRobot ? 'EEEE' : '1111',
    isRobot ? '8888' : '1111',
    isRobot ? '8888' : '2112',
  ];

  const armOverlayFront = !preserveAccessories
    ? Array.from({ length: 12 }, () => '....')
    : [
        'C99C',
        '9889',
        '....',
        '....',
        '....',
        '....',
        '....',
        'C..C',
        '....',
        '....',
        '....',
        '....',
      ];

  const legFront = [
    'AAAA',
    'AAAA',
    'AAAA',
    'AFAA',
    'AAAA',
    'AAAA',
    'AAAA',
    'AAAA',
    'CCCC',
    'BBBB',
    'BBBB',
    'FFFF',
  ];

  const legOverlayFront = !preserveAccessories
    ? Array.from({ length: 12 }, () => '....')
    : [
        '....',
        '....',
        '....',
        '.CC.',
        '....',
        '....',
        '....',
        '....',
        'C..C',
        'BBBB',
        '....',
        '....',
      ];

  return {
    headFront,
    headBack,
    headSide,
    headTop,
    headBottom,
    headOverlayFront,
    headOverlayTop,
    headOverlaySide,
    headOverlayBack,
    torsoFront,
    torsoBack,
    torsoOverlayFront,
    torsoOverlayBack,
    armFront,
    armOverlayFront,
    legFront,
    legOverlayFront,
  };
}

function setRgbaPixel(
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
  rgba[idx] = clamp(r, 0, 255);
  rgba[idx + 1] = clamp(g, 0, 255);
  rgba[idx + 2] = clamp(b, 0, 255);
  rgba[idx + 3] = clamp(a, 0, 255);
}

function gradeStyleRgb(
  hex: string,
  skinStyle: SkinStyleType,
  preserveColors: boolean,
  detailLevel: number,
  shadeFactor = 1,
  gx = 0,
  gy = 0
): [number, number, number] {
  let [r, g, b] = parseHexColor(hex);

  if (skinStyle === 'anime' && preserveColors) {
    // Crisp cel-shaded pop while retaining true hue
    const avg = (r + g + b) / 3;
    r = avg + (r - avg) * 1.12;
    g = avg + (g - avg) * 1.12;
    b = avg + (b - avg) * 1.12;
  } else if (skinStyle === 'futuristic' && !preserveColors) {
    b = Math.min(255, b * 1.08 + 8);
  } else if (skinStyle === 'robot' && !preserveColors) {
    const avg = (r + g + b) / 3;
    r = r * 0.65 + avg * 0.35;
    g = g * 0.65 + avg * 0.35;
    b = b * 0.62 + avg * 0.38 + 6;
  }

  let factor = shadeFactor;
  if (detailLevel >= 3) {
    const n = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453;
    factor += (n - Math.floor(n) - 0.5) * 0.05;
  }
  return [clamp(r * factor, 0, 255), clamp(g * factor, 0, 255), clamp(b * factor, 0, 255)];
}

function paintRectFromHexMatrix(
  rgba: Uint8ClampedArray,
  rect: UvRect,
  matrix: Array<Array<string | null>>,
  opts: {
    opaque: boolean;
    skinStyle: SkinStyleType;
    preserveColors: boolean;
    detailLevel: number;
    shadeFactor?: number;
    fallbackHex?: string;
  }
): void {
  const srcH = matrix.length || 1;
  const srcW = matrix[0]?.length || 1;
  for (let y = 0; y < rect.h; y++) {
    const sy = Math.min(srcH - 1, Math.floor((y * srcH) / rect.h));
    const row = matrix[sy] || [];
    for (let x = 0; x < rect.w; x++) {
      // For 4 -> 3 slim arms, map cols 0,1,2 -> 0,1,3 to keep outer silhouette edges
      const sx =
        srcW === 4 && rect.w === 3
          ? x === 2
            ? 3
            : x
          : Math.min(srcW - 1, Math.floor((x * srcW) / rect.w));
      const cell = row[sx];
      if (!cell) {
        if (opts.opaque) {
          const [r, g, b] = gradeStyleRgb(
            opts.fallbackHex || '#334155',
            opts.skinStyle,
            opts.preserveColors,
            opts.detailLevel,
            opts.shadeFactor ?? 1,
            rect.x + x,
            rect.y + y
          );
          setRgbaPixel(rgba, rect.x + x, rect.y + y, r, g, b, 255);
        } else {
          setRgbaPixel(rgba, rect.x + x, rect.y + y, 0, 0, 0, 0);
        }
        continue;
      }
      const [r, g, b] = gradeStyleRgb(
        cell,
        opts.skinStyle,
        opts.preserveColors,
        opts.detailLevel,
        opts.shadeFactor ?? 1,
        rect.x + x,
        rect.y + y
      );
      setRgbaPixel(rgba, rect.x + x, rect.y + y, r, g, b, 255);
    }
  }
}

function buildSynthesizedSideMatrix(
  front: string[][],
  back: string[][],
  depth: number,
  side: 'left' | 'right'
): string[][] {
  const h = front.length;
  const w = front[0]?.length || 4;
  const frontCol = side === 'left' ? w - 1 : 0;
  const backCol = side === 'left' ? 0 : w - 1;
  const out: string[][] = [];
  for (let y = 0; y < h; y++) {
    const row: string[] = [];
    const fHex = front[y]?.[frontCol] || '#334155';
    const bHex = back[y]?.[backCol] || fHex;
    for (let d = 0; d < depth; d++) {
      const t = depth <= 1 ? 0 : d / (depth - 1);
      row.push(side === 'left' ? mixHex(fHex, bHex, t) : mixHex(bHex, fHex, t));
    }
    out.push(row);
  }
  return out;
}

function buildSynthesizedCapMatrix(
  front: string[][],
  back: string[][],
  width: number,
  depth: number,
  fromTop: boolean
): string[][] {
  const rowIdx = fromTop ? 0 : Math.max(0, front.length - 1);
  const fRow = front[rowIdx] || Array.from({ length: width }, () => '#334155');
  const bRow = back[rowIdx] || fRow;
  const out: string[][] = [];
  for (let z = 0; z < depth; z++) {
    const t = depth <= 1 ? 0 : z / (depth - 1);
    const row: string[] = [];
    for (let x = 0; x < width; x++) {
      const fHex = fRow[Math.min(x, fRow.length - 1)] || '#334155';
      const bHex = bRow[Math.min(x, bRow.length - 1)] || fHex;
      row.push(mixHex(fHex, bHex, t));
    }
    out.push(row);
  }
  return out;
}

function mirrorMatrixHorizontal<T>(matrix: T[][]): T[][] {
  return matrix.map((row) => [...row].reverse());
}

function buildCleanOutfitPalette(
  matrices: string[][][],
  fallbackColors: string[]
): string[] {
  const buckets = new Map<string, { count: number; rSum: number; gSum: number; bSum: number }>();
  for (const mat of matrices) {
    for (const row of mat) {
      for (const hex of row) {
        const [r, g, b] = parseHexColor(hex);
        const key = `${Math.floor(r / 28)}_${Math.floor(g / 28)}_${Math.floor(b / 28)}`;
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
        const w = sat > 0.25 ? 1.5 : 1;
        const prev = buckets.get(key) ?? { count: 0, rSum: 0, gSum: 0, bSum: 0 };
        prev.count += w;
        prev.rSum += r * w;
        prev.gSum += g * w;
        prev.bSum += b * w;
        buckets.set(key, prev);
      }
    }
  }

  const sorted = [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .map((b) => rgbToHex(b.rSum / b.count, b.gSum / b.count, b.bSum / b.count));

  const chosen: string[] = [];
  for (const cand of sorted) {
    if (chosen.every((c) => colorDistSq(c, cand) >= 1500)) {
      chosen.push(cand);
      if (chosen.length >= 6) break;
    }
  }
  for (const fb of fallbackColors) {
    if (chosen.length >= 6) break;
    if (chosen.every((c) => colorDistSq(c, fb) >= 900)) chosen.push(fb);
  }
  if (chosen.length === 0) chosen.push('#334155', '#64748B', '#1E293B');
  return chosen;
}

function snapHexToPalette(hex: string, palette: string[]): string {
  let best = palette[0] || hex;
  let bestDist = Infinity;
  for (const p of palette) {
    const d = colorDistSq(hex, p);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

function quantizeAndDenoiseMatrix(matrix: string[][], palette: string[]): string[][] {
  const snapped = matrix.map((row) => row.map((hex) => snapHexToPalette(hex, palette)));
  const h = snapped.length;
  const w = snapped[0]?.length || 0;
  return snapped.map((row, y) =>
    row.map((cell, x) => {
      const neighbors: string[] = [];
      if (y > 0) neighbors.push(snapped[y - 1][x]);
      if (y < h - 1) neighbors.push(snapped[y + 1][x]);
      if (x > 0) neighbors.push(snapped[y][x - 1]);
      if (x < w - 1) neighbors.push(snapped[y][x + 1]);
      const counts = new Map<string, number>();
      for (const n of neighbors) counts.set(n, (counts.get(n) || 0) + 1);
      for (const [n, cnt] of counts.entries()) {
        if (cnt >= 3 && n !== cell) return n;
      }
      return cell;
    })
  );
}

function isWarmOrSkinHex(hex: string): boolean {
  const [r, g, b] = parseHexColor(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
  return lum >= 0.19 && lum <= 0.96 && sat <= 0.65 && (r >= b + 4 || (lum >= 0.62 && sat <= 0.25));
}

function dominantMatrixRegionHex(
  matrix: string[][],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fallbackHex: string
): string {
  const buckets = new Map<string, { count: number; rSum: number; gSum: number; bSum: number }>();
  for (let y = Math.max(0, y0); y < Math.min(matrix.length, y1); y++) {
    const row = matrix[y] || [];
    for (let x = Math.max(0, x0); x < Math.min(row.length, x1); x++) {
      const hex = row[x];
      if (!hex) continue;
      const [r, g, b] = parseHexColor(hex);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
      const w = sat > 0.32 ? 2.4 : lum < 0.14 ? 0.4 : 1;
      const key = `${Math.floor(r / 30)}_${Math.floor(g / 30)}_${Math.floor(b / 30)}`;
      const prev = buckets.get(key) ?? { count: 0, rSum: 0, gSum: 0, bSum: 0 };
      prev.count += w;
      prev.rSum += r * w;
      prev.gSum += g * w;
      prev.bSum += b * w;
      buckets.set(key, prev);
    }
  }
  let best: { count: number; rSum: number; gSum: number; bSum: number } | null = null;
  for (const b of buckets.values()) {
    if (!best || b.count > best.count) best = b;
  }
  if (!best || best.count === 0) return fallbackHex;
  return rgbToHex(best.rSum / best.count, best.gSum / best.count, best.bSum / best.count);
}

function buildStylizedHead(
  direct: DirectProjectedPixels,
  features: SampledImageFeatures,
  skinStyle: SkinStyleType
): {
  headFront: string[][];
  headBack: string[][];
  headTop: string[][];
  headLeft: string[][];
  headRight: string[][];
  headBottom: string[][];
  hatFront: Array<Array<string | null>>;
  hatTop: Array<Array<string | null>>;
  hatLeft: Array<Array<string | null>>;
  hatRight: Array<Array<string | null>>;
  hatBack: Array<Array<string | null>>;
} {
  const hair = features.hairHex || '#2D2638';
  const hairLight = shadeHex(hair, 1.22);
  const hairDark = features.hairShadowHex || shadeHex(hair, 0.74);

  if (!direct.hasSkinFace) {
    // Non-human / masked / robot helmet: clean quantized helmet plates + crisp glowing visor
    const helmetPalette = buildCleanOutfitPalette([direct.headFront], [
      '#E2E8F0',
      '#94A3B8',
      '#334155',
      '#1E293B',
      features.eyeHex || '#22D3EE',
    ]);
    const helmetBase = dominantMatrixRegionHex(direct.headFront, 1, 1, 7, 7, helmetPalette[0]);
    const helmetShade = shadeHex(helmetBase, 0.78);
    const helmetHighlight = shadeHex(helmetBase, 1.15);
    const visorHex = features.eyeHex || '#22D3EE';
    const visorCore = mixHex(visorHex, '#FFFFFF', 0.42);
    const darkPlate = shadeHex(helmetBase, 0.42);

    const headFront: string[][] = Array.from({ length: 8 }, (_, y) =>
      Array.from({ length: 8 }, (_, x) => {
        if (y === 0) return x === 0 || x === 7 ? helmetShade : helmetHighlight;
        if (y === 1 || y === 2) return x === 0 || x === 7 ? helmetShade : x === 3 || x === 4 ? helmetHighlight : helmetBase;
        if (y === 3) {
          if (x === 0 || x === 7) return helmetShade;
          return darkPlate;
        }
        if (y === 4) {
          if (x === 0 || x === 7) return helmetShade;
          if (x === 1 || x === 6) return visorHex;
          if (x === 2 || x === 5) return visorCore;
          return darkPlate;
        }
        if (y === 5) return x === 0 || x === 7 ? helmetShade : x >= 2 && x <= 5 ? darkPlate : helmetBase;
        return x === 0 || x === 7 || y === 7 ? helmetShade : helmetBase;
      })
    );
    const headTop = Array.from({ length: 8 }, (_, y) =>
      Array.from({ length: 8 }, (_, x) => (y === 0 || y === 7 || x === 0 || x === 7 ? helmetShade : helmetBase))
    );
    const headBack = Array.from({ length: 8 }, (_, y) =>
      Array.from({ length: 8 }, (_, x) => (y <= 1 || y >= 6 || x === 0 || x === 7 ? helmetShade : helmetBase))
    );
    const headLeft = Array.from({ length: 8 }, (_, y) =>
      Array.from({ length: 8 }, (_, d) => (d === 0 ? headFront[y][7] : y === 0 || y === 7 ? helmetShade : helmetBase))
    );
    const headRight = headLeft.map((row) => [...row].reverse());
    const headBottom = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => helmetShade));
    const emptyOverlay = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => null as string | null));
    const hatFront = emptyOverlay.map((row, y) =>
      row.map((_, x) => (y === 0 && x >= 2 && x <= 5 ? helmetHighlight : y === 4 && (x === 2 || x === 5) ? visorHex : null))
    );
    return {
      headFront,
      headBack,
      headTop,
      headLeft,
      headRight,
      headBottom,
      hatFront,
      hatTop: emptyOverlay,
      hatLeft: emptyOverlay,
      hatRight: emptyOverlay,
      hatBack: emptyOverlay,
    };
  }

  // Humanoid / Anime / Character face: crisp Minecraft pixel-art face & styled hair
  const skin = features.skinHex || '#E8B896';
  const skinShadow = features.skinShadowHex || shadeHex(skin, 0.86);
  const skinCheek = mixHex(skin, '#E11D48', 0.12);
  const mouthHex = mixHex(skin, skinShadow, 0.62);
  const sclera = '#F8FAFC';
  const iris = shadeHex(features.eyeHex || '#3B82F6', 0.88);
  const irisShine = mixHex(iris, '#FFFFFF', 0.35);
  const brow = mixHex(hair, skinShadow, 0.42);

  // Detect bangs & long side hair locks from the sampled portrait head
  const hasCenterBangs =
    !isWarmOrSkinHex(direct.headFront[1][3]) || !isWarmOrSkinHex(direct.headFront[1][4]);
  const longLeftHair = !isWarmOrSkinHex(direct.headFront[5][0]) && colorDistSq(direct.headFront[5][0], skin) > 1200;
  const longRightHair = !isWarmOrSkinHex(direct.headFront[5][7]) && colorDistSq(direct.headFront[5][7], skin) > 1200;
  const longHair = longLeftHair || longRightHair;

  // Detect contrasting forehead goggles / headband only when multiple pixels clearly contrast hair (not hair highlights)
  let topTrimHex = direct.headFront[0][3];
  let bestAccessoryScore = 0;
  let accessoryPixels = 0;
  if (skinStyle !== 'anime' && skinStyle !== 'fantasy') {
    for (let ay = 0; ay <= 1; ay++) {
      for (let ax = 1; ax <= 6; ax++) {
        const c = direct.headFront[ay]?.[ax];
        if (!c) continue;
        const distHair = colorDistSq(c, hair);
        const distSkin = colorDistSq(c, skin);
        const [r, g, b] = parseHexColor(c);
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (distHair > 4200 && distSkin > 3200 && (sat > 0.25 || lum < 0.16)) {
          accessoryPixels++;
          if (distHair > bestAccessoryScore) {
            bestAccessoryScore = distHair;
            topTrimHex = c;
          }
        }
      }
    }
  }
  const hasHeadAccessory = accessoryPixels >= 2 && bestAccessoryScore > 0;

  const headFront: string[][] = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => {
      if (y === 0) return x === 0 || x === 7 ? hairDark : x === 2 || x === 5 ? hairLight : hair;
      if (y === 1) {
        if (x === 0 || x === 7) return hairDark;
        if (x === 1 || x === 6) return hair;
        if (hasCenterBangs && (x === 2 || x === 5 || (skinStyle === 'anime' && x === 3))) {
          return x === 2 ? hairLight : hair;
        }
        return skin;
      }
      if (y === 2) {
        if (x === 0 || x === 7) return hair;
        if (hasCenterBangs && (x === 1 || x === 6)) return hairDark;
        return skin;
      }
      if (y === 3) {
        if (x === 0 || x === 7) return longHair ? hairDark : hair;
        if (skinStyle === 'anime' && (x === 1 || x === 6)) return sclera;
        if (skinStyle === 'anime' && (x === 2 || x === 5)) return irisShine;
        if (x === 1 || x === 2 || x === 5 || x === 6) return brow;
        return skin;
      }
      if (y === 4) {
        if (x === 0 || x === 7) return longHair ? hair : skinShadow;
        if (x === 1 || x === 6) return sclera;
        if (x === 2 || x === 5) return iris;
        return skin;
      }
      if (y === 5) {
        if (x === 0 || x === 7) return longHair ? hairDark : skin;
        if (x === 1 || x === 6) return skinCheek;
        return skin;
      }
      if (y === 6) {
        if (x === 0 || x === 7) return longHair ? hairDark : skinShadow;
        if (x === 3 || x === 4) return mouthHex;
        return skin;
      }
      if (x === 0 || x === 7) return longHair ? hairDark : skinShadow;
      return x === 3 || x === 4 ? skinShadow : skin;
    })
  );

  const headTop: string[][] = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => {
      if (y === 0 || y === 7 || x === 0 || x === 7) return hairDark;
      if ((y === 2 || y === 5) && (x === 2 || x === 5)) return hairLight;
      return hair;
    })
  );

  const headBack: string[][] = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => {
      if (y === 7 && !longHair) return skinShadow;
      if (y === 0 || x === 0 || x === 7) return hairDark;
      if (y === 2 && (x === 2 || x === 5)) return hairLight;
      return hair;
    })
  );

  const headLeft: string[][] = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, d) => {
      if (y <= 1) return d === 2 || d === 5 ? hairLight : hair;
      if (y === 2) return d <= 1 ? hair : hairDark;
      if (longHair) return d === 0 ? hair : d >= 5 ? hairDark : hair;
      if (y <= 5 && d <= 2) return skin;
      if (y >= 6 && d <= 3) return skinShadow;
      return hairDark;
    })
  );

  const headRight: string[][] = headLeft.map((row) => [...row].reverse());
  const headBottom: string[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => skinShadow)
  );

  const goggleAccent = hasHeadAccessory ? topTrimHex : null;
  const hatFront: Array<Array<string | null>> = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => {
      if (y === 0) {
        if (goggleAccent && (x === 1 || x === 2 || x === 5 || x === 6)) return goggleAccent;
        return x === 0 || x === 7 ? hairDark : x === 2 || x === 5 ? hairLight : hair;
      }
      if (y === 1) {
        if (goggleAccent && (x === 2 || x === 5)) return '#38BDF8';
        if (x === 0 || x === 7) return hair;
        if (x === 1 || x === 6) return hairLight;
        if (skinStyle === 'anime' && (x === 3 || x === 4)) return hair;
        return null;
      }
      if (y >= 2 && y <= 5 && longHair && (x === 0 || x === 7)) return hairDark;
      return null;
    })
  );

  const hatTop: Array<Array<string | null>> = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) =>
      (y === 1 || y === 6 || x === 1 || x === 6) && !(x === 0 || x === 7) ? hairLight : null
    )
  );
  const hatLeft: Array<Array<string | null>> = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, d) =>
      y === 0 ? hairDark : y <= 2 && d <= 2 ? hair : longHair && d >= 4 && y <= 5 ? hair : null
    )
  );
  const hatRight = hatLeft.map((row) => [...row].reverse());
  const hatBack: Array<Array<string | null>> = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => (y <= 1 || (longHair && y <= 5 && (x <= 1 || x >= 6)) ? hairDark : null))
  );

  return {
    headFront,
    headBack,
    headTop,
    headLeft,
    headRight,
    headBottom,
    hatFront,
    hatTop,
    hatLeft,
    hatRight,
    hatBack,
  };
}

function projectDirectPixelsToRgba(
  rgba: Uint8ClampedArray,
  features: SampledImageFeatures,
  direct: DirectProjectedPixels,
  modelType: MinecraftModelType,
  skinStyle: SkinStyleType,
  detailLevel: number,
  preserveColors: boolean,
  preserveOutfit: boolean,
  preserveAccessories: boolean
): void {
  // Start clean so zero generic template colors bleed through
  if (preserveOutfit) {
    rgba.fill(0);
  }
  const parts = new Map(getSkinUvParts(modelType).map((p) => [p.id, p]));
  const common = { skinStyle, preserveColors, detailLevel };

  // 1. Clean Stylized Head & 3D Hair Overlay
  const styledHead = buildStylizedHead(direct, features, skinStyle);
  const head = parts.get('head')!;
  paintRectFromHexMatrix(rgba, head.faces.front, styledHead.headFront, { ...common, opaque: true });
  paintRectFromHexMatrix(rgba, head.faces.back, styledHead.headBack, { ...common, opaque: true, shadeFactor: 0.94 });
  paintRectFromHexMatrix(rgba, head.faces.left, styledHead.headLeft, { ...common, opaque: true, shadeFactor: 0.96 });
  paintRectFromHexMatrix(rgba, head.faces.right, styledHead.headRight, { ...common, opaque: true, shadeFactor: 0.96 });
  paintRectFromHexMatrix(rgba, head.faces.top, styledHead.headTop, { ...common, opaque: true, shadeFactor: 1.02 });
  paintRectFromHexMatrix(rgba, head.faces.bottom, styledHead.headBottom, { ...common, opaque: true, shadeFactor: 0.86 });

  if (preserveAccessories) {
    const hat = parts.get('hat')!;
    paintRectFromHexMatrix(rgba, hat.faces.front, styledHead.hatFront, { ...common, opaque: false });
    paintRectFromHexMatrix(rgba, hat.faces.top, styledHead.hatTop, { ...common, opaque: false });
    paintRectFromHexMatrix(rgba, hat.faces.left, styledHead.hatLeft, { ...common, opaque: false });
    paintRectFromHexMatrix(rgba, hat.faces.right, styledHead.hatRight, { ...common, opaque: false });
    paintRectFromHexMatrix(rgba, hat.faces.back, styledHead.hatBack, { ...common, opaque: false });
  }

  if (!preserveOutfit) return;

  // 2. Clean Stylized Minecraft Outfit (Jacket / Armor / Robe / Cape) from Extracted Character Regions
  const outfitPalette = buildCleanOutfitPalette(
    [direct.torsoFront, direct.rightArmFront, direct.leftArmFront],
    [
      features.torsoPrimaryHex,
      features.torsoSecondaryHex,
      features.torsoTrimHex,
      shadeHex(features.torsoPrimaryHex, 0.72),
      shadeHex(features.torsoPrimaryHex, 1.18),
    ]
  );

  const qTorso = quantizeAndDenoiseMatrix(direct.torsoFront, outfitPalette);
  const qRightArm = quantizeAndDenoiseMatrix(direct.rightArmFront, outfitPalette);
  const qLeftArm = quantizeAndDenoiseMatrix(direct.leftArmFront, outfitPalette);

  const torsoLeftOuter = dominantMatrixRegionHex(qTorso, 0, 1, 2, 9, features.torsoPrimaryHex);
  const torsoRightOuter = dominantMatrixRegionHex(qTorso, 6, 1, 8, 9, torsoLeftOuter);
  const torsoOuter = dominantMatrixRegionHex(qTorso, 0, 1, 8, 9, features.torsoPrimaryHex);
  const torsoInner = dominantMatrixRegionHex(qTorso, 2, 1, 6, 7, torsoOuter);
  const rightArmMain = dominantMatrixRegionHex(qRightArm, 0, 0, 4, 8, torsoLeftOuter);
  const leftArmMain = dominantMatrixRegionHex(qLeftArm, 0, 0, 4, 8, torsoRightOuter);

  const torsoOuterDark = shadeHex(torsoOuter, 0.8);
  const torsoOuterLight = shadeHex(torsoOuter, 1.12);
  const torsoInnerDark = shadeHex(torsoInner, 0.84);
  const hasOpenJacket = colorDistSq(torsoOuter, torsoInner) >= 1400;
  const hasCapeRight = colorDistSq(rightArmMain, leftArmMain) >= 1600;
  const trimHex =
    colorDistSq(features.torsoTrimHex, torsoOuter) >= 1200
      ? features.torsoTrimHex
      : shadeHex(torsoOuter, 1.24);
  const skin = features.skinHex || '#E8B896';
  const skinShadow = features.skinShadowHex || shadeHex(skin, 0.86);
  const darkTrim = outfitPalette.reduce((darkest, hex) => {
    const [r, g, b] = parseHexColor(hex);
    const [dr, dg, db] = parseHexColor(darkest);
    return r + g + b < dr + dg + db ? hex : darkest;
  }, outfitPalette[0]);
  const beltHex = shadeHex(darkTrim, 0.72);
  const buckleHex = trimHex;
  const isTechSuit = !direct.hasSkinFace || skinStyle === 'robot' || skinStyle === 'futuristic';
  const coreHex = isTechSuit ? features.eyeHex || '#22D3EE' : trimHex;

  const torsoFront: string[][] = Array.from({ length: 12 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => {
      if (y === 9) return x === 3 || x === 4 ? buckleHex : beltHex;
      if (y >= 10) {
        const hemBase = hasOpenJacket && (x === 3 || x === 4) ? torsoInnerDark : torsoOuterDark;
        return x === 0 || x === 7 ? shadeHex(hemBase, 0.86) : hemBase;
      }

      if (y === 0) {
        if (direct.hasSkinFace && !isTechSuit && (x === 3 || x === 4)) return skin;
        if (hasCapeRight && x <= 2) return rightArmMain;
        if (x === 2 || x === 5) return torsoOuterLight;
        return torsoOuterDark;
      }
      if (y === 1) {
        if (direct.hasSkinFace && !isTechSuit && (x === 3 || x === 4)) {
          return hasOpenJacket ? torsoInner : skinShadow;
        }
        if (hasCapeRight && x <= 1) return rightArmMain;
        if (hasCapeRight && x === 2) return buckleHex;
        if (x === 2 || x === 5) return hasOpenJacket ? torsoOuterLight : trimHex;
        return torsoOuter;
      }

      if (hasCapeRight && ((y === 2 && x <= 1) || (y === 3 && x === 0))) {
        return y === 2 && x === 1 ? shadeHex(rightArmMain, 0.85) : rightArmMain;
      }

      if (hasOpenJacket) {
        if (x <= 1 || x >= 6) {
          return x === 0 || x === 7 ? torsoOuterDark : torsoOuter;
        }
        if (x === 2 || x === 5) {
          return y <= 4 ? torsoOuterLight : torsoInner;
        }
        if (y >= 2 && y <= 5 && x === 3) return torsoInnerDark;
        return torsoInner;
      }

      if (isTechSuit && (y === 2 || y === 3) && (x === 3 || x === 4)) {
        return y === 2 ? mixHex(coreHex, '#FFFFFF', 0.35) : coreHex;
      }
      if (x === 0 || x === 7) return torsoOuterDark;
      if ((y === 2 || y === 3) && x >= 2 && x <= 5) return torsoOuterLight;
      if (y >= 4 && y <= 6 && (x === 3 || x === 4)) {
        return skinStyle === 'anime' || skinStyle === 'fantasy' ? trimHex : torsoOuterDark;
      }
      return torsoOuter;
    })
  );

  const torsoBack: string[][] = Array.from({ length: 12 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => {
      if (y === 9) return beltHex;
      if (y >= 10) return torsoOuterDark;
      if (hasCapeRight && y <= 7 && x >= 1 && x <= 6) {
        return x === 1 || x === 6 || y === 7 ? shadeHex(rightArmMain, 0.82) : rightArmMain;
      }
      if (x === 0 || x === 7 || y === 0) return torsoOuterDark;
      return y === 2 && x >= 2 && x <= 5 ? torsoOuterLight : torsoOuter;
    })
  );

  const torso = parts.get('torso')!;
  const torsoLeft = buildSynthesizedSideMatrix(torsoFront, torsoBack, 4, 'left');
  const torsoRight = buildSynthesizedSideMatrix(torsoFront, torsoBack, 4, 'right');
  const torsoTop = buildSynthesizedCapMatrix(torsoFront, torsoBack, 8, 4, true);
  const torsoBottom = buildSynthesizedCapMatrix(torsoFront, torsoBack, 8, 4, false);

  paintRectFromHexMatrix(rgba, torso.faces.front, torsoFront, { ...common, opaque: true });
  paintRectFromHexMatrix(rgba, torso.faces.back, torsoBack, { ...common, opaque: true, shadeFactor: 0.94 });
  paintRectFromHexMatrix(rgba, torso.faces.left, torsoLeft, { ...common, opaque: true, shadeFactor: 0.9 });
  paintRectFromHexMatrix(rgba, torso.faces.right, torsoRight, { ...common, opaque: true, shadeFactor: 0.9 });
  paintRectFromHexMatrix(rgba, torso.faces.top, torsoTop, { ...common, opaque: true, shadeFactor: 0.96 });
  paintRectFromHexMatrix(rgba, torso.faces.bottom, torsoBottom, { ...common, opaque: true, shadeFactor: 0.85 });

  if (preserveAccessories) {
    const jacket = parts.get('jacket')!;
    const jacketFront: Array<Array<string | null>> = Array.from({ length: 12 }, (_, y) =>
      Array.from({ length: 8 }, (_, x) => {
        if (y === 0 && (x === 2 || x === 5)) return torsoFront[0][x];
        if (y === 1 && (x === 2 || x === 5)) return torsoFront[1][x];
        if (hasCapeRight && y <= 2 && x <= 1) return rightArmMain;
        if (y === 9 && (x === 3 || x === 4)) return buckleHex;
        return null;
      })
    );
    paintRectFromHexMatrix(rgba, jacket.faces.front, jacketFront, { ...common, opaque: false });
  }

  // 3. Clean Stylized Arms (Sleeves/Armor + Wrist Cuff + Skin Hands for non-robot humanoids)
  const buildCleanArmFront = (armHex: string): string[][] => {
    const armEdge = shadeHex(armHex, 0.92);
    const armLight = shadeHex(armHex, 1.08);
    const cuffHex = shadeHex(armHex, 0.74);
    const showHands = direct.hasSkinFace && skinStyle !== 'robot';
    return Array.from({ length: 12 }, (_, y) =>
      [0, 1, 2, 3].map((x) => {
        if (showHands) {
          if (y === 9) return cuffHex;
          if (y === 10) return skin;
          if (y === 11) return x === 0 || x === 3 ? skinShadow : skin;
        } else {
          if (y === 8) return trimHex;
          if (y >= 9) return x === 0 || x === 3 ? cuffHex : armEdge;
        }
        if (y === 1) return x === 1 || x === 2 ? armLight : armHex;
        return x === 0 || x === 3 ? armEdge : armHex;
      })
    );
  };

  const rightArmFront = buildCleanArmFront(rightArmMain);
  const leftArmFront = buildCleanArmFront(leftArmMain);

  const paintProjectedLimb = (partId: string, frontMatrix: string[][], width: number) => {
    const part = parts.get(partId)!;
    const backMatrix = mirrorMatrixHorizontal(frontMatrix);
    const leftMatrix = buildSynthesizedSideMatrix(frontMatrix, backMatrix, 4, 'left');
    const rightMatrix = buildSynthesizedSideMatrix(frontMatrix, backMatrix, 4, 'right');
    const topMatrix = buildSynthesizedCapMatrix(frontMatrix, backMatrix, width, 4, true);
    const bottomMatrix = buildSynthesizedCapMatrix(frontMatrix, backMatrix, width, 4, false);

    paintRectFromHexMatrix(rgba, part.faces.front, frontMatrix, { ...common, opaque: true });
    paintRectFromHexMatrix(rgba, part.faces.back, backMatrix, { ...common, opaque: true, shadeFactor: 0.94 });
    paintRectFromHexMatrix(rgba, part.faces.left, leftMatrix, { ...common, opaque: true, shadeFactor: 0.92 });
    paintRectFromHexMatrix(rgba, part.faces.right, rightMatrix, { ...common, opaque: true, shadeFactor: 0.92 });
    paintRectFromHexMatrix(rgba, part.faces.top, topMatrix, { ...common, opaque: true, shadeFactor: 1.02 });
    paintRectFromHexMatrix(rgba, part.faces.bottom, bottomMatrix, { ...common, opaque: true, shadeFactor: 0.86 });
  };

  const armW = modelType === 'slim' ? 3 : 4;
  paintProjectedLimb('rightArm', rightArmFront, armW);
  paintProjectedLimb('leftArm', leftArmFront, armW);

  if (preserveAccessories) {
    const paintShoulderCap = (sleeveId: string, armFront: string[][]) => {
      const sleeve = parts.get(sleeveId)!;
      const shoulderOverlay: Array<Array<string | null>> = Array.from({ length: 12 }, (_, y) =>
        Array.from({ length: 4 }, (_, x) => (y <= 1 ? armFront[y]?.[x] ?? null : null))
      );
      paintRectFromHexMatrix(rgba, sleeve.faces.front, shoulderOverlay, { ...common, opaque: false });
    };
    paintShoulderCap('rightSleeve', rightArmFront);
    paintShoulderCap('leftSleeve', leftArmFront);
  }

  // 4. Clean Stylized Legs (Trousers / Leggings + Boots — zero photo noise or barcode stripes)
  const legMainHex = dominantMatrixRegionHex(direct.rightLegFront, 0, 0, 4, 8, features.legsHex || beltHex);
  const legDarkHex = shadeHex(legMainHex, 0.82);
  const legKneeHex = shadeHex(legMainHex, 0.9);
  const bootTopHex = shadeHex(features.bootsHex || darkTrim, 0.86);
  const bootMainHex = shadeHex(features.bootsHex || darkTrim, 0.68);
  const bootSoleHex = shadeHex(bootMainHex, 0.74);

  const buildCleanLegFront = (): string[][] =>
    Array.from({ length: 12 }, (_, y) =>
      [0, 1, 2, 3].map((x) => {
        if (y === 8) return bootTopHex;
        if (y === 9 || y === 10) return x === 0 || x === 3 ? bootSoleHex : bootMainHex;
        if (y === 11) return bootSoleHex;
        if (y === 5 && (x === 1 || x === 2)) return legKneeHex;
        return x === 0 || x === 3 ? legDarkHex : legMainHex;
      })
    );

  const rightLegFront = buildCleanLegFront();
  const leftLegFront = buildCleanLegFront();
  paintProjectedLimb('rightLeg', rightLegFront, 4);
  paintProjectedLimb('leftLeg', leftLegFront, 4);
}

export function generateLocalMinecraftSkin(opts: {
  features: SampledImageFeatures;
  modelType: MinecraftModelType;
  skinStyle: SkinStyleType;
  customStyleNote?: string;
  detailLevel: number;
  preserveColors: boolean;
  preserveOutfit: boolean;
  preserveAccessories: boolean;
}): {
  blueprint: SkinBlueprint;
  rgba: Uint8ClampedArray;
  validation: SkinValidationResult;
} {
  const palette = deriveStylePalette(
    opts.features,
    opts.skinStyle,
    opts.preserveColors,
    opts.customStyleNote
  );
  const grids = buildLocalGrids(
    opts.features,
    opts.skinStyle,
    opts.preserveOutfit,
    opts.preserveAccessories,
    palette
  );

  const baseTitle = opts.features.fileName
    ? opts.features.fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
    : '';
  const characterName = (baseTitle || `${opts.skinStyle} Character`)
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 40);

  const blueprint: SkinBlueprint = {
    analysis: {
      characterName,
      characterType: opts.skinStyle,
      hairDescription: `Extracted ${palette[2]} hair with ${palette[3]} highlights`,
      faceDescription: `Tone ${palette[0]} with ${palette[4]} eyes`,
      outfitDescription: `Primary ${palette[6]} and secondary ${palette[8]} attire`,
      accessoriesDescription: opts.preserveAccessories
        ? `3D overlay trim (${palette[11]}) and cuffs`
        : 'Minimal clean silhouette',
      summary: `Forged from ${opts.features.width}×${opts.features.height} character image using the open-source pixel UV mapper.`,
    },
    palette,
    grids,
  };

  const rawRgba = compileBlueprintToRgba(blueprint, opts.modelType, opts.detailLevel);
  if (opts.features.directPixels && (opts.preserveColors || opts.preserveOutfit)) {
    projectDirectPixelsToRgba(
      rawRgba,
      opts.features,
      opts.features.directPixels,
      opts.modelType,
      opts.skinStyle,
      opts.detailLevel,
      opts.preserveColors,
      opts.preserveOutfit,
      opts.preserveAccessories
    );
  }
  const rgba = sanitizeSkinRgba(rawRgba, opts.modelType);
  const validation = validateMinecraftSkinRgba(rgba, opts.modelType);
  return { blueprint, rgba, validation };
}

const NAMED_COLORS: Array<{ pattern: RegExp; hex: string; label: string }> = [
  { pattern: /\b(black|obsidian|shadow|dark|onyx)\b/i, hex: '#18181B', label: 'black' },
  { pattern: /\b(white|snow|ivory|platinum|silver)\b/i, hex: '#F1F5F9', label: 'white' },
  { pattern: /\b(red|crimson|ruby|scarlet|blood)\b/i, hex: '#DC2626', label: 'red' },
  { pattern: /\b(blue|sapphire|cobalt|navy)\b/i, hex: '#2563EB', label: 'blue' },
  { pattern: /\b(cyan|ice|frost|aqua|teal)\b/i, hex: '#06B6D4', label: 'cyan' },
  { pattern: /\b(green|emerald|forest|jade)\b/i, hex: '#10B981', label: 'green' },
  { pattern: /\b(gold|golden|yellow|amber|flame|fire)\b/i, hex: '#F59E0B', label: 'gold' },
  { pattern: /\b(purple|violet|amethyst|magenta)\b/i, hex: '#8B5CF6', label: 'purple' },
  { pattern: /\b(pink|rose)\b/i, hex: '#EC4899', label: 'pink' },
  { pattern: /\b(orange)\b/i, hex: '#F97316', label: 'orange' },
  { pattern: /\b(brown|leather|oak)\b/i, hex: '#78350F', label: 'brown' },
];

function extractColorFromPrompt(prompt: string, fallback: string): string {
  for (const entry of NAMED_COLORS) {
    if (entry.pattern.test(prompt)) return entry.hex;
  }
  const hexMatch = /#[0-9a-fA-F]{6}\b/.exec(prompt);
  if (hexMatch) return hexMatch[0].toUpperCase();
  return fallback;
}

function extractClauseColor(prompt: string, targetRegex: RegExp, fallback: string): string {
  const clauses = prompt.split(/(?:\band\b|,|;|\.)/i);
  for (const clause of clauses) {
    if (targetRegex.test(clause)) {
      const found = extractColorFromPrompt(clause, '');
      if (found) return found;
    }
  }
  return extractColorFromPrompt(prompt, fallback);
}

function recolorUvRectPreserveShade(
  rgba: Uint8ClampedArray,
  rect: UvRect,
  targetHex: string,
  opts?: { yStart?: number; yEnd?: number; skipTransparent?: boolean; strength?: number }
): void {
  const [tr, tg, tb] = parseHexColor(targetHex);
  const y0 = opts?.yStart ?? 0;
  const y1 = opts?.yEnd ?? rect.h;
  const strength = opts?.strength ?? 0.88;

  for (let ly = y0; ly < Math.min(rect.h, y1); ly++) {
    for (let lx = 0; lx < rect.w; lx++) {
      const idx = ((rect.y + ly) * SKIN_WIDTH + (rect.x + lx)) * 4;
      const a = rgba[idx + 3];
      if (opts?.skipTransparent && a === 0) continue;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const shadeScale = 0.5 + lum * 0.72;
      const nr = tr * shadeScale;
      const ng = tg * shadeScale;
      const nb = tb * shadeScale;
      rgba[idx] = clamp(r * (1 - strength) + nr * strength, 0, 255);
      rgba[idx + 1] = clamp(g * (1 - strength) + ng * strength, 0, 255);
      rgba[idx + 2] = clamp(b * (1 - strength) + nb * strength, 0, 255);
      if (!opts?.skipTransparent) rgba[idx + 3] = 255;
    }
  }
}

function paintArmorOverlayDirectly(
  rgba: Uint8ClampedArray,
  parts: Map<string, ReturnType<typeof getSkinUvParts>[number]>,
  armorHex: string,
  trimHex: string
): void {
  const jacket = parts.get('jacket')!;
  const darkHex = shadeHex(armorHex, 0.72);
  const plateRows = [
    '..TMMT..',
    '.MDDDDM.',
    '.MTMMTM.',
    '.MDDDDM.',
    '..DTTD..',
    '........',
    '........',
    '........',
    '........',
    'DDDTTDDD',
    '........',
    '........',
  ];
  for (let y = 0; y < jacket.faces.front.h; y++) {
    const row = plateRows[y] || '........';
    for (let x = 0; x < jacket.faces.front.w; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const hex = ch === 'T' ? trimHex : ch === 'D' ? darkHex : armorHex;
      const [r, g, b] = parseHexColor(hex);
      setRgbaPixel(rgba, jacket.faces.front.x + x, jacket.faces.front.y + y, r, g, b, 255);
    }
  }

  for (const sleeveId of ['rightSleeve', 'leftSleeve']) {
    const sleeve = parts.get(sleeveId)!;
    const pauldrons = ['TMMT', 'MDDM', 'DTTD', '....', '....', '....', '....', 'TTTT', 'DDDD', '....', '....', '....'];
    for (let y = 0; y < sleeve.faces.front.h; y++) {
      const row = pauldrons[y] || '....';
      for (let x = 0; x < sleeve.faces.front.w; x++) {
        const ch = row[Math.min(x, row.length - 1)];
        if (ch === '.') continue;
        const hex = ch === 'T' ? trimHex : ch === 'D' ? darkHex : armorHex;
        const [r, g, b] = parseHexColor(hex);
        setRgbaPixel(rgba, sleeve.faces.front.x + x, sleeve.faces.front.y + y, r, g, b, 255);
      }
    }
  }
}

function applyDirectRgbaEdit(
  baseRgba: Uint8ClampedArray,
  prompt: string,
  modelType: MinecraftModelType
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(baseRgba);
  const parts = new Map(getSkinUvParts(modelType).map((p) => [p.id, p]));
  const lower = prompt.toLowerCase();

  // Hair edits
  const hairTargetRegex = /\b(hair|bangs)\b/i;
  if (hairTargetRegex.test(lower)) {
    const hairHex = extractClauseColor(prompt, hairTargetRegex, '');
    if (hairHex) {
      const head = parts.get('head')!;
      const hat = parts.get('hat')!;
      recolorUvRectPreserveShade(out, head.faces.top, hairHex, { strength: 0.92 });
      recolorUvRectPreserveShade(out, head.faces.back, hairHex, { strength: 0.92 });
      recolorUvRectPreserveShade(out, head.faces.front, hairHex, { yStart: 0, yEnd: 3, strength: 0.85 });
      recolorUvRectPreserveShade(out, head.faces.left, hairHex, { yStart: 0, yEnd: 5, strength: 0.85 });
      recolorUvRectPreserveShade(out, head.faces.right, hairHex, { yStart: 0, yEnd: 5, strength: 0.85 });
      for (const face of Object.values(hat.faces)) {
        recolorUvRectPreserveShade(out, face, hairHex, { skipTransparent: true, strength: 0.92 });
      }
    }
  }

  // Eyes / visor edits
  const eyeTargetRegex = /\b(eye|eyes|glowing|visor)\b/i;
  if (eyeTargetRegex.test(lower)) {
    const eyeColor = extractClauseColor(prompt, eyeTargetRegex, '#EF4444');
    const head = parts.get('head')!;
    const hat = parts.get('hat')!;
    const [er, eg, eb] = parseHexColor(eyeColor);
    const [gr, gg, gb] = parseHexColor(mixHex(eyeColor, '#FFFFFF', 0.45));
    if (/\bvisor\b/.test(lower)) {
      for (let x = 1; x <= 6; x++) {
        setRgbaPixel(out, head.faces.front.x + x, head.faces.front.y + 4, er, eg, eb, 255);
        setRgbaPixel(out, hat.faces.front.x + x, hat.faces.front.y + 3, gr, gg, gb, 255);
      }
    } else {
      const isGlow = /\bglowing\b/.test(lower);
      setRgbaPixel(out, head.faces.front.x + 1, head.faces.front.y + 4, isGlow ? gr : 248, isGlow ? gg : 250, isGlow ? gb : 252, 255);
      setRgbaPixel(out, head.faces.front.x + 2, head.faces.front.y + 4, er, eg, eb, 255);
      setRgbaPixel(out, head.faces.front.x + 5, head.faces.front.y + 4, er, eg, eb, 255);
      setRgbaPixel(out, head.faces.front.x + 6, head.faces.front.y + 4, isGlow ? gr : 248, isGlow ? gg : 250, isGlow ? gb : 252, 255);
    }
  }

  // Fire / Ice themes
  if (/\b(fire|flame|lava|inferno)\b/.test(lower)) {
    for (const id of ['torso', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg']) {
      for (const face of Object.values(parts.get(id)!.faces)) {
        recolorUvRectPreserveShade(out, face, '#DC2626', { strength: 0.86 });
      }
    }
    paintArmorOverlayDirectly(out, parts, '#EA580C', '#FACC15');
  } else if (/\b(ice|frost|snow|arctic)\b/.test(lower)) {
    for (const id of ['torso', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg']) {
      for (const face of Object.values(parts.get(id)!.faces)) {
        recolorUvRectPreserveShade(out, face, '#0284C7', { strength: 0.86 });
      }
    }
    paintArmorOverlayDirectly(out, parts, '#38BDF8', '#E0F2FE');
  }

  // Outfit / armor / clothes edits
  const outfitTargetRegex = /\b(clothes|outfit|armor|jacket|shirt|suit|robe|cape|hoodie)\b/i;
  if (outfitTargetRegex.test(lower)) {
    const main = extractClauseColor(prompt, outfitTargetRegex, '#18181B');
    const torso = parts.get('torso')!;
    for (const face of Object.values(torso.faces)) {
      recolorUvRectPreserveShade(out, face, main, { strength: 0.9 });
    }
    for (const armId of ['rightArm', 'leftArm']) {
      const arm = parts.get(armId)!;
      for (const face of Object.values(arm.faces)) {
        recolorUvRectPreserveShade(out, face, main, {
          yStart: 0,
          yEnd: face.h >= 12 ? 9 : face.h,
          strength: 0.9,
        });
      }
    }
    for (const overlayId of ['jacket', 'rightSleeve', 'leftSleeve']) {
      const ov = parts.get(overlayId)!;
      for (const face of Object.values(ov.faces)) {
        recolorUvRectPreserveShade(out, face, main, { skipTransparent: true, strength: 0.9 });
      }
    }
    if (/\barmor\b/.test(lower)) {
      const trimHex = main === '#18181B' ? '#94A3B8' : '#FACC15';
      paintArmorOverlayDirectly(out, parts, mixHex(main, '#475569', 0.3), trimHex);
    }
  }

  // Helmet / crown / hat / goggles
  const helmTargetRegex = /\b(helmet|robot|crown|hat|goggles|mask)\b/i;
  if (helmTargetRegex.test(lower)) {
    const helmColor = extractClauseColor(prompt, helmTargetRegex, '');
    const hat = parts.get('hat')!;
    if (/\bcrown\b/.test(lower)) {
      const [cr, cg, cb] = parseHexColor(helmColor || '#FACC15');
      for (let x = 1; x <= 6; x++) {
        if (x === 1 || x === 3 || x === 4 || x === 6) {
          setRgbaPixel(out, hat.faces.front.x + x, hat.faces.front.y, cr, cg, cb, 255);
        }
        setRgbaPixel(out, hat.faces.front.x + x, hat.faces.front.y + 1, cr, cg, cb, 255);
      }
    } else if (/\bgoggles\b/.test(lower)) {
      const [tr, tg, tb] = parseHexColor(helmColor || '#F59E0B');
      const [vr, vg, vb] = parseHexColor('#38BDF8');
      for (let x = 1; x <= 6; x++) {
        const isGlass = x >= 2 && x <= 5;
        setRgbaPixel(
          out,
          hat.faces.front.x + x,
          hat.faces.front.y + 2,
          isGlass ? vr : tr,
          isGlass ? vg : tg,
          isGlass ? vb : tb,
          255
        );
        setRgbaPixel(out, hat.faces.front.x + x, hat.faces.front.y + 3, tr, tg, tb, 255);
      }
    } else {
      const helm = helmColor || '#64748B';
      const visorHex = /\b(robot|futuristic)\b/.test(lower) ? '#38BDF8' : shadeHex(helm, 1.3);
      const helmRows = [
        '.HHHHHH.',
        'HHTHHTHH',
        'HDDDDDDH',
        'HTVVVVTH',
        'H......H',
        'HD....DH',
        '.DD..DD.',
        '........',
      ];
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const ch = helmRows[y][x];
          if (ch === '.') continue;
          const hex =
            ch === 'V' ? visorHex : ch === 'T' ? '#FACC15' : ch === 'D' ? shadeHex(helm, 0.72) : helm;
          const [r, g, b] = parseHexColor(hex);
          setRgbaPixel(out, hat.faces.front.x + x, hat.faces.front.y + y, r, g, b, 255);
        }
      }
      const [hr, hg, hb] = parseHexColor(helm);
      for (let y = 0; y < 8; y++) {
        for (let x = 1; x < 7; x++) {
          setRgbaPixel(out, hat.faces.top.x + x, hat.faces.top.y + y, hr, hg, hb, 255);
        }
      }
    }
  }

  // Boots / pants
  const lowerBodyRegex = /\b(boots|shoes|pants|legs)\b/i;
  if (lowerBodyRegex.test(lower)) {
    const lowerHex = extractClauseColor(prompt, lowerBodyRegex, '');
    if (lowerHex) {
      for (const legId of ['rightLeg', 'leftLeg']) {
        const leg = parts.get(legId)!;
        for (const face of Object.values(leg.faces)) {
          if (/\bpants|legs\b/.test(lower)) {
            recolorUvRectPreserveShade(out, face, lowerHex, {
              yStart: 0,
              yEnd: face.h >= 12 ? 9 : face.h,
              strength: 0.9,
            });
          }
          if (/\bboots|shoes\b/.test(lower)) {
            recolorUvRectPreserveShade(out, face, lowerHex, {
              yStart: face.h >= 12 ? 8 : 0,
              yEnd: face.h,
              strength: 0.92,
            });
          }
        }
      }
    }
  }

  return sanitizeSkinRgba(out, modelType);
}

export function editLocalMinecraftSkin(opts: {
  blueprint?: SkinBlueprint;
  currentRgba?: Uint8ClampedArray;
  editPrompt: string;
  modelType: MinecraftModelType;
  skinStyle: SkinStyleType;
  detailLevel: number;
}): {
  blueprint: SkinBlueprint;
  rgba: Uint8ClampedArray;
  validation: SkinValidationResult;
} {
  const base =
    opts.blueprint ??
    generateLocalMinecraftSkin({
      features: {
        width: 512,
        height: 512,
        fileName: 'Forged Skin',
        hairHex: '#2D2638',
        hairShadowHex: '#1D1826',
        skinHex: '#E8B896',
        skinShadowHex: '#C99370',
        eyeHex: '#3B82F6',
        torsoPrimaryHex: '#2563EB',
        torsoSecondaryHex: '#1E293B',
        torsoTrimHex: '#F59E0B',
        legsHex: '#1F2937',
        bootsHex: '#111827',
        accentHex: '#60A5FA',
      },
      modelType: opts.modelType,
      skinStyle: opts.skinStyle,
      detailLevel: opts.detailLevel,
      preserveColors: true,
      preserveOutfit: true,
      preserveAccessories: true,
    }).blueprint;

  const palette = [...base.palette];
  while (palette.length < 15) palette.push('#334155');
  const grids: SkinBlueprint['grids'] = JSON.parse(JSON.stringify(base.grids)) as SkinBlueprint['grids'];
  const prompt = opts.editPrompt.trim();
  const lower = prompt.toLowerCase();

  // Hair edits
  const hairTargetRegex = /\b(hair|bangs)\b/i;
  if (hairTargetRegex.test(lower)) {
    const hairHex = extractClauseColor(prompt, hairTargetRegex, '');
    if (hairHex) {
      palette[2] = hairHex;
      palette[3] = shadeHex(hairHex, 1.25);
      palette[12] = shadeHex(hairHex, 0.72);
    }
  }

  // Eyes / visor edits
  const eyeTargetRegex = /\b(eye|eyes|glowing|visor)\b/i;
  if (eyeTargetRegex.test(lower)) {
    const eyeColor = extractClauseColor(prompt, eyeTargetRegex, '#EF4444');
    palette[4] = eyeColor;
    if (/\bglowing\b/.test(lower)) {
      palette[5] = mixHex(eyeColor, '#FFFFFF', 0.45);
      palette[13] = eyeColor;
    }
    if (/\bvisor\b/.test(lower)) {
      grids.headFront[4] = '155EE551';
      grids.headOverlayFront[3] = '.CEEEEC.';
    }
  }

  // Fire theme
  if (/\b(fire|flame|lava|inferno)\b/.test(lower)) {
    palette[6] = '#991B1B';
    palette[7] = '#450A0A';
    palette[8] = '#EA580C';
    palette[11] = '#FACC15';
    palette[10] = '#7C2D12';
  }

  // Ice theme
  if (/\b(ice|frost|snow|arctic)\b/.test(lower)) {
    palette[6] = '#0284C7';
    palette[7] = '#075985';
    palette[8] = '#BAE6FD';
    palette[11] = '#38BDF8';
  }

  // Outfit / armor / clothes edits
  const outfitTargetRegex = /\b(clothes|outfit|armor|jacket|shirt|suit|robe|cape|hoodie)\b/i;
  if (outfitTargetRegex.test(lower)) {
    const main = extractClauseColor(prompt, outfitTargetRegex, '#18181B');
    palette[6] = main;
    palette[7] = shadeHex(main, 0.68);
    palette[8] = mixHex(main, '#475569', 0.35);
    if (/\barmor\b/.test(lower)) {
      palette[11] = main === '#18181B' ? '#94A3B8' : '#FACC15';
      grids.torsoOverlayFront = [
        '..C99C..',
        '.988889.',
        '.9C99C9.',
        '.988889.',
        '..8CC8..',
        '........',
        '........',
        '........',
        '........',
        'FFFCCFFF',
        '........',
        '........',
      ];
      grids.armOverlayFront = [
        'C99C',
        '9889',
        '8CC8',
        '....',
        '....',
        '....',
        '....',
        'CCCC',
        '8888',
        '....',
        '....',
        '....',
      ];
    }
  }

  // Helmet / crown / hat / goggles
  const helmTargetRegex = /\b(helmet|robot|crown|hat|goggles|mask)\b/i;
  if (helmTargetRegex.test(lower)) {
    const helmColor = extractClauseColor(prompt, helmTargetRegex, '');
    if (/\bcrown\b/.test(lower)) {
      palette[11] = helmColor || '#FACC15';
      grids.headOverlayFront[0] = '.C.CC.C.';
      grids.headOverlayFront[1] = '.CCCCCC.';
    } else if (/\bgoggles\b/.test(lower)) {
      palette[11] = helmColor || '#F59E0B';
      palette[13] = '#38BDF8';
      grids.headOverlayFront[2] = '.CEEEEC.';
      grids.headOverlayFront[3] = '.CCCCCC.';
    } else {
      const helm = helmColor || '#64748B';
      palette[8] = helm;
      palette[13] = /\b(robot|futuristic)\b/.test(lower) ? '#38BDF8' : shadeHex(helm, 1.3);
      grids.headOverlayFront = [
        '.999999.',
        '99C99C99',
        '98888889',
        '9CEEEEEC',
        '9......9',
        '98....89',
        '.88..88.',
        '........',
      ];
      grids.headOverlayTop = Array.from({ length: 8 }, () => '.999999.');
      grids.headOverlaySide = [
        '.999999.',
        '99888899',
        '98CCCC89',
        '98C..C89',
        '9......9',
        '........',
        '........',
        '........',
      ];
    }
  }

  // Boots / shoes / pants
  const lowerBodyRegex = /\b(boots|shoes|pants|legs)\b/i;
  if (lowerBodyRegex.test(lower)) {
    const lowerHex = extractClauseColor(prompt, lowerBodyRegex, '');
    if (lowerHex) {
      if (/\bpants|legs\b/.test(lower)) palette[9] = lowerHex;
      if (/\bboots|shoes\b/.test(lower)) palette[10] = lowerHex;
    }
  }

  const nextBlueprint: SkinBlueprint = {
    analysis: {
      ...base.analysis,
      summary: `${base.analysis.summary} Edited: "${prompt}".`.slice(0, 380),
    },
    palette,
    grids,
  };

  const rgba = opts.currentRgba
    ? applyDirectRgbaEdit(opts.currentRgba, prompt, opts.modelType)
    : sanitizeSkinRgba(
        compileBlueprintToRgba(nextBlueprint, opts.modelType, opts.detailLevel),
        opts.modelType
      );
  const validation = validateMinecraftSkinRgba(rgba, opts.modelType);
  return { blueprint: nextBlueprint, rgba, validation };
}
