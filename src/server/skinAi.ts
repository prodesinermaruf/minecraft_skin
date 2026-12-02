import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  compileBlueprintToRgba,
  PALETTE_CODES,
  sanitizeSkinRgba,
  validateMinecraftSkinRgba,
  type MinecraftModelType,
  type SkinBlueprint,
  type SkinStyleType,
  type SkinValidationResult,
} from '../shared/minecraftSkin.ts';
import { encodeRgbaToPngDataUrl } from './pngCodec.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
  if (!apiKey) {
    throw new GeminiApiError(
      'Gemini API key is not configured on the server yet. Please add GEMINI_API_KEY in AI Studio Settings > Secrets, then click Retry.',
      503
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export class GeminiApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
  }
}

export function extractJsonObject(rawText: string): string {
  const trimmed = (rawText || '').trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(trimmed);
  const candidate = (fenced ? fenced[1] : trimmed).trim();
  if (candidate.startsWith('{') && candidate.endsWith('}')) {
    return candidate;
  }
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

export function classifyGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof GeminiApiError) {
    return { status: err.status, message: err.message };
  }
  const raw = err instanceof Error ? err.message : String(err);
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached (429). Wait a moment and retry, or check your billing-enabled key in AI Studio Settings > Secrets.',
    };
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(raw)) {
    return {
      status: 502,
      message:
        'Gemini API key was rejected (401/403). Please verify GEMINI_API_KEY in AI Studio Settings > Secrets.',
    };
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return {
      status: 502,
      message: 'Requested Gemini model was not found. Please verify model availability and try again.',
    };
  }
  return { status: 500, message: raw || 'Gemini AI request failed.' };
}

const SKIN_BLUEPRINT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    analysis: {
      type: Type.OBJECT,
      properties: {
        characterName: { type: Type.STRING, description: 'Short character title (max 40 chars)' },
        characterType: {
          type: Type.STRING,
          description: 'Category: human, anime, robot, gaming, superhero, fantasy, or custom',
        },
        hairDescription: { type: Type.STRING, description: 'Hairstyle, length, and color' },
        faceDescription: { type: Type.STRING, description: 'Eyes, skin tone, mask, or visor' },
        outfitDescription: { type: Type.STRING, description: 'Main clothing, armor, jacket, and colors' },
        accessoriesDescription: { type: Type.STRING, description: 'Hats, goggles, belts, gloves, emblems' },
        summary: { type: Type.STRING, description: '1-2 sentence character appearance summary' },
      },
      required: [
        'characterName',
        'characterType',
        'hairDescription',
        'faceDescription',
        'outfitDescription',
        'accessoriesDescription',
        'summary',
      ],
    },
    palette: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Exactly 15 hex colors (#RRGGBB) representing indices 1,2,3,4,5,6,7,8,9,A,B,C,D,E,F. Include skin tone/shadow, hair base/highlight/shadow, eye sclera/iris, outfit primary/secondary/shadow/trim, pants, boots, and accessory accents.',
    },
    grids: {
      type: Type.OBJECT,
      properties: {
        headFront: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '8 strings of 8 chars (1-9,A-F). Face + hair bangs. No transparent "." chars.',
        },
        headBack: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '8 strings of 8 chars (1-9,A-F). Back of hair/helmet.',
        },
        headSide: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '8 strings of 8 chars (1-9,A-F). Side of head/hair/ear/helmet.',
        },
        headTop: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '8 strings of 8 chars (1-9,A-F). Top crown of hair/helmet.',
        },
        headBottom: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '8 strings of 8 chars (1-9,A-F). Underside of chin/jaw.',
        },
        headOverlayFront: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '8 strings of 8 chars (1-9,A-F or "." for transparent). 3D hair bangs, glasses, goggles, crown, visor.',
        },
        headOverlayTop: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '8 strings of 8 chars (1-9,A-F or "."). 3D hair tuft, hat, helmet crest.',
        },
        headOverlaySide: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '8 strings of 8 chars (1-9,A-F or "."). Side hair strands, headphones, helmet sides.',
        },
        headOverlayBack: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '8 strings of 8 chars (1-9,A-F or "."). Back hair layer or hood.',
        },
        torsoFront: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '12 strings of 8 chars (1-9,A-F). Chest outfit, collar, armor plates, emblem, belt.',
        },
        torsoBack: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '12 strings of 8 chars (1-9,A-F). Back of outfit/armor/belt.',
        },
        torsoOverlayFront: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '12 strings of 8 chars (1-9,A-F or "."). 3D jacket lapels, scarf, clasp, armor chestplate.',
        },
        torsoOverlayBack: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '12 strings of 8 chars (1-9,A-F or "."). Cape/cloak/backpack details.',
        },
        armFront: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '12 strings of 4 chars (1-9,A-F). Sleeve (rows 0-8) and glove/hand (rows 9-11).',
        },
        armOverlayFront: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '12 strings of 4 chars (1-9,A-F or "."). Shoulder pauldron, cuff, bracer.',
        },
        legFront: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '12 strings of 4 chars (1-9,A-F). Pants/skirt (rows 0-8) and boots/shoes (rows 9-11).',
        },
        legOverlayFront: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '12 strings of 4 chars (1-9,A-F or "."). Knee pads, boot cuffs, belt straps.',
        },
      },
      required: [
        'headFront',
        'headBack',
        'headSide',
        'headTop',
        'headBottom',
        'headOverlayFront',
        'headOverlayTop',
        'headOverlaySide',
        'headOverlayBack',
        'torsoFront',
        'torsoBack',
        'torsoOverlayFront',
        'torsoOverlayBack',
        'armFront',
        'armOverlayFront',
        'legFront',
        'legOverlayFront',
      ],
    },
  },
  required: ['analysis', 'palette', 'grids'],
};

const SYSTEM_INSTRUCTIONS = `You are a master Minecraft Skin Pixel Artist and UV Blueprint Architect.
Your task is to convert character artwork into an authentic, recognizable, high-craft Minecraft player skin blueprint using exact pixel grids and a curated 15-color palette.

PALETTE RULES:
- Return exactly 15 hex colors (#RRGGBB) in "palette".
- Index mapping in grids:
  palette[0]='1', palette[1]='2', palette[2]='3', palette[3]='4', palette[4]='5',
  palette[5]='6', palette[6]='7', palette[7]='8', palette[8]='9', palette[9]='A',
  palette[10]='B', palette[11]='C', palette[12]='D', palette[13]='E', palette[14]='F'.
- Use '.' ONLY in Overlay grids (headOverlay*, torsoOverlay*, armOverlay*, legOverlay*) for transparent pixels. Never use '.' in base grids.

PIXEL ART CRAFT RULES FOR RECOGNIZABLE MINECRAFT SKINS:
- headFront (8x8):
  - Rows 0-2: Hairline / bangs / helmet top framing the forehead.
  - Rows 3-5: Eyes! Place clear, readable Minecraft eyes at cols (1,2) and (5,6) on rows 4-5 (2x2 anime/hero eyes with sclera + iris, or glowing visor bar across cols 1-6 for robots).
  - Rows 6-7: Lower cheeks, chin, subtle mouth/collar/scarf shadow.
- headOverlayFront (8x8): Add 3D depth! Hair bangs overlapping forehead, goggles/glasses on rows 1-3 or 4-5, helmet rim, horns, or crown. Leave cheeks/eyes visible with '.'.
- torsoFront (12x8):
  - Row 0-1: Neck/collar/scarf/clasp.
  - Rows 2-8: Main outfit (jacket lapels, armor chestplate, shirt emblem, buttons, highlights & shadows).
  - Rows 9-11: Belt, buckle, or tunic hem.
- armFront (12x4):
  - Rows 0-8: Sleeve / shoulder armor / cuff.
  - Rows 9-11: Hand skin tone or fingerless glove.
- legFront (12x4):
  - Rows 0-8: Pants, skirt, knee guards, or thigh armor.
  - Rows 9-11: Boots / shoes with sole contrast on row 11.
- Preserve the character's exact colors, hairstyle, eye color, outfit silhouette, and signature accessories.`;

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable = /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|timeout/i.test(msg);
      if (!isRetryable || attempt === maxRetries) break;
      await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function normalizeHexColor(input: unknown): string {
  const clean = String(input ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`.toUpperCase();
  }
  return '#64748B';
}

function sanitizeBlueprint(raw: SkinBlueprint): SkinBlueprint {
  const palette = Array.isArray(raw?.palette) ? raw.palette.slice(0, 15) : [];
  while (palette.length < PALETTE_CODES.length) {
    palette.push('#334155');
  }
  return {
    analysis: {
      characterName: String(raw?.analysis?.characterName || 'Forged Character').slice(0, 60),
      characterType: String(raw?.analysis?.characterType || 'custom').slice(0, 40),
      hairDescription: String(raw?.analysis?.hairDescription || 'Styled hair').slice(0, 160),
      faceDescription: String(raw?.analysis?.faceDescription || 'Expressive eyes').slice(0, 160),
      outfitDescription: String(raw?.analysis?.outfitDescription || 'Character outfit').slice(0, 200),
      accessoriesDescription: String(raw?.analysis?.accessoriesDescription || 'None').slice(0, 160),
      summary: String(raw?.analysis?.summary || 'Minecraft pixel-art adaptation.').slice(0, 380),
    },
    palette: palette.map(normalizeHexColor),
    grids: (raw?.grids || {}) as SkinBlueprint['grids'],
  };
}

export interface GenerateSkinOptions {
  imageBase64: string;
  mimeType: string;
  modelType: MinecraftModelType;
  skinStyle: SkinStyleType;
  customStyleNote?: string;
  detailLevel: number;
  preserveColors: boolean;
  preserveOutfit: boolean;
  preserveAccessories: boolean;
}

export interface GeneratedSkinPayload {
  pngDataUrl: string;
  blueprint: SkinBlueprint;
  validation: SkinValidationResult;
  modelType: MinecraftModelType;
  skinStyle: SkinStyleType;
}

export async function generateMinecraftSkinFromImage(
  opts: GenerateSkinOptions
): Promise<GeneratedSkinPayload> {
  const ai = getGeminiClient();

  const styleDescriptions: Record<SkinStyleType, string> = {
    original: 'Faithful Minecraft pixel-art translation of the original uploaded character.',
    realistic: 'Richly shaded, high-contrast Minecraft pixel-art with fabric folds and metallic highlights.',
    anime: 'Vibrant anime-styled Minecraft skin with large expressive 2x2 eyes, dynamic hair bangs, and crisp cel-shading.',
    futuristic: 'Sci-fi cybernetic styling with neon trim, glowing visor/accents, and sleek tactical plating.',
    robot: 'Mechanical droid/android aesthetic with segmented armor panels, vents, and glowing optic sensors.',
    fantasy: 'Medieval/RPG fantasy aesthetic with ornate armor trim, cloak/tunic textures, and enchanted accents.',
    custom: opts.customStyleNote?.trim() || 'Balanced stylized Minecraft character skin.',
  };

  const promptText = [
    `Analyze the uploaded character image and produce a complete Minecraft 64x64 SkinBlueprint.`,
    `Target Minecraft Model: ${opts.modelType === 'slim' ? 'Slim (Alex, 3px arms)' : 'Classic (Steve, 4px arms)'}.`,
    `Target Skin Style: ${opts.skinStyle} — ${styleDescriptions[opts.skinStyle]}`,
    `Detail Level: ${opts.detailLevel}/3.`,
    `Preserve Original Colors: ${opts.preserveColors ? 'Strictly preserve exact hex hues from the image' : 'Adapt colors to fit the chosen style'}.`,
    `Preserve Outfit Design: ${opts.preserveOutfit ? 'Keep clothing silhouette, collar, emblems, and boots faithful' : 'Reimagine outfit in the selected style'}.`,
    `Preserve Accessories: ${opts.preserveAccessories ? 'Include hats, goggles, glasses, scarves, gloves, or belts on the 3D overlay layer' : 'Keep accessories minimal'}.`,
    `Ensure every grid row matches exact requested dimensions (8x8 for head, 12x8 for torso, 12x4 for arm and leg).`,
  ].join('\n');

  const response = await callGeminiWithRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: opts.mimeType,
              data: opts.imageBase64,
            },
          },
          { text: promptText },
        ],
      },
      config: {
        systemInstruction: SYSTEM_INSTRUCTIONS,
        responseMimeType: 'application/json',
        responseSchema: SKIN_BLUEPRINT_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const jsonText = extractJsonObject(response.text ?? '');
  if (!jsonText) {
    const reason = response.candidates?.[0]?.finishReason;
    throw new GeminiApiError(
      reason
        ? `Gemini returned an empty response (${reason}). Try a clearer character portrait.`
        : 'Gemini returned an empty response while analyzing the character.',
      502
    );
  }

  let parsed: SkinBlueprint;
  try {
    parsed = JSON.parse(jsonText) as SkinBlueprint;
  } catch {
    throw new GeminiApiError('Gemini returned malformed skin blueprint JSON. Please retry.', 502);
  }
  const blueprint = sanitizeBlueprint(parsed);
  const rawRgba = compileBlueprintToRgba(blueprint, opts.modelType, opts.detailLevel);
  const rgba = sanitizeSkinRgba(rawRgba, opts.modelType);
  const validation = validateMinecraftSkinRgba(rgba, opts.modelType);
  if (!validation.valid) {
    throw new Error(`UV validation failed: ${validation.errors.join(' ')}`);
  }

  const pngDataUrl = encodeRgbaToPngDataUrl(rgba);
  return {
    pngDataUrl,
    blueprint,
    validation,
    modelType: opts.modelType,
    skinStyle: opts.skinStyle,
  };
}

export interface EditSkinOptions {
  blueprint?: SkinBlueprint;
  currentPngDataUrl: string;
  editPrompt: string;
  modelType: MinecraftModelType;
  skinStyle: SkinStyleType;
  detailLevel: number;
}

export async function editMinecraftSkinWithPrompt(
  opts: EditSkinOptions
): Promise<GeneratedSkinPayload> {
  const ai = getGeminiClient();

  const pngMatch = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(opts.currentPngDataUrl);
  const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];

  if (pngMatch) {
    parts.push({
      inlineData: {
        mimeType: 'image/png',
        data: pngMatch[1],
      },
    });
  }

  const contextSection = opts.blueprint
    ? `CURRENT SKIN BLUEPRINT JSON:\n${JSON.stringify(opts.blueprint)}`
    : `Derive the base character identity from the attached 64x64 Minecraft skin texture image.`;

  parts.push({
    text: [
      `Modify the current Minecraft skin according to this user command:`,
      `EDIT COMMAND: "${opts.editPrompt.trim()}"`,
      `Target Model: ${opts.modelType === 'slim' ? 'Slim (Alex)' : 'Classic (Steve)'}.`,
      `Keep all unmodified aspects of the character's identity (skin tone, face, or unchanged clothing) intact while cleanly applying the requested change to the palette and pixel grids.`,
      contextSection,
    ].join('\n\n'),
  });

  const response = await callGeminiWithRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction: SYSTEM_INSTRUCTIONS,
        responseMimeType: 'application/json',
        responseSchema: SKIN_BLUEPRINT_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const jsonText = extractJsonObject(response.text ?? '');
  if (!jsonText) {
    const reason = response.candidates?.[0]?.finishReason;
    throw new GeminiApiError(
      reason
        ? `Gemini returned an empty edit response (${reason}). Try rephrasing the edit command.`
        : 'Gemini returned an empty response while editing the skin.',
      502
    );
  }

  let parsed: SkinBlueprint;
  try {
    parsed = JSON.parse(jsonText) as SkinBlueprint;
  } catch {
    throw new GeminiApiError('Gemini returned malformed skin edit JSON. Please retry.', 502);
  }
  const blueprint = sanitizeBlueprint(parsed);
  const rawRgba = compileBlueprintToRgba(blueprint, opts.modelType, opts.detailLevel);
  const rgba = sanitizeSkinRgba(rawRgba, opts.modelType);
  const validation = validateMinecraftSkinRgba(rgba, opts.modelType);
  if (!validation.valid) {
    throw new Error(`UV validation failed after edit: ${validation.errors.join(' ')}`);
  }

  const pngDataUrl = encodeRgbaToPngDataUrl(rgba);
  return {
    pngDataUrl,
    blueprint,
    validation,
    modelType: opts.modelType,
    skinStyle: opts.skinStyle,
  };
}
