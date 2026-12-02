import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import {
  AuthVerificationError,
  verifyBearerToken,
  type VerifiedApiUser,
} from './src/server/firebaseAuth.ts';
import {
  classifyGeminiError,
  editMinecraftSkinWithPrompt,
  generateMinecraftSkinFromImage,
} from './src/server/skinAi.ts';
import type { MinecraftModelType, SkinBlueprint, SkinStyleType } from './src/shared/minecraftSkin.ts';

interface AuthenticatedRequest extends Request {
  apiUser?: VerifiedApiUser | null;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const VALID_MODELS = new Set<MinecraftModelType>(['classic', 'slim']);
const VALID_STYLES = new Set<SkinStyleType>([
  'original',
  'realistic',
  'anime',
  'futuristic',
  'robot',
  'fantasy',
  'custom',
]);

app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

// Sliding-window in-memory API rate limiter (60 req / 10 min for Google-authenticated users, 25 / 10 min per IP for guests)
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const GUEST_RATE_MAX_REQUESTS = 25;
const AUTH_RATE_MAX_REQUESTS = 60;

async function optionalAuthMiddleware(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  try {
    req.apiUser = await verifyBearerToken(req.headers.authorization);
  } catch {
    req.apiUser = null;
  }
  next();
}

async function requireAuthMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const user = await verifyBearerToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ error: 'Sign in with Google to connect your API session.' });
      return;
    }
    req.apiUser = user;
    next();
  } catch (err) {
    const status = err instanceof AuthVerificationError ? err.status : 401;
    const message = err instanceof Error ? err.message : 'Unauthorized';
    res.status(status).json({ error: message });
  }
}

function rateLimitMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const isAuthed = Boolean(req.apiUser?.uid);
  const bucketKey = isAuthed
    ? `user:${req.apiUser!.uid}`
    : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
  const maxRequests = isAuthed ? AUTH_RATE_MAX_REQUESTS : GUEST_RATE_MAX_REQUESTS;
  const now = Date.now();
  const timestamps = (rateBuckets.get(bucketKey) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= maxRequests) {
    const retryAfterSec = Math.ceil((RATE_WINDOW_MS - (now - timestamps[0])) / 1000);
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      error: `Rate limit reached. Please wait ${retryAfterSec} seconds before generating again.`,
    });
    return;
  }
  timestamps.push(now);
  rateBuckets.set(bucketKey, timestamps);
  next();
}

function isGeminiKeyConfigured(): boolean {
  return Boolean(
    (process.env.GEMINI_API_KEY || process.env.API_KEY || process.env.GOOGLE_API_KEY || '').trim()
  );
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'SKINFORGE AI',
    geminiConfigured: isGeminiKeyConfigured(),
  });
});

function handleSessionConnect(req: AuthenticatedRequest, res: Response) {
  res.json({
    connected: true,
    user: req.apiUser,
    geminiConfigured: isGeminiKeyConfigured(),
    rateLimit: {
      limit: AUTH_RATE_MAX_REQUESTS,
      windowMinutes: 10,
    },
  });
}

app.get('/api/auth/session', requireAuthMiddleware, handleSessionConnect);
app.post('/api/auth/session', requireAuthMiddleware, handleSessionConnect);

app.post(
  '/api/skin/generate',
  optionalAuthMiddleware,
  rateLimitMiddleware,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const dataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);

      if (!match) {
        res.status(400).json({
          error: 'Invalid image format. Please upload a PNG, JPG, JPEG, or WEBP image.',
        });
        return;
      }

      const mimeType = match[1];
      const imageBase64 = match[2];
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported image MIME type.' });
        return;
      }

      // ~8 MB base64 cap
      if (imageBase64.length > 11_000_000) {
        res.status(413).json({ error: 'Image is too large. Please upload an image under 8 MB.' });
        return;
      }

      const modelType: MinecraftModelType = VALID_MODELS.has(body.modelType as MinecraftModelType)
        ? (body.modelType as MinecraftModelType)
        : 'classic';
      const skinStyle: SkinStyleType = VALID_STYLES.has(body.skinStyle as SkinStyleType)
        ? (body.skinStyle as SkinStyleType)
        : 'original';
      const detailLevel = Math.max(1, Math.min(3, Number(body.detailLevel) || 2));
      const customStyleNote =
        typeof body.customStyleNote === 'string' ? body.customStyleNote.slice(0, 200) : undefined;

      const result = await generateMinecraftSkinFromImage({
        imageBase64,
        mimeType,
        modelType,
        skinStyle,
        customStyleNote,
        detailLevel,
        preserveColors: body.preserveColors !== false,
        preserveOutfit: body.preserveOutfit !== false,
        preserveAccessories: body.preserveAccessories !== false,
      });

      res.json(result);
    } catch (err) {
      const { status, message } = classifyGeminiError(err);
      console.error('[POST /api/skin/generate]', message);
      res.status(status).json({ error: message });
    }
  }
);

app.post(
  '/api/skin/edit',
  optionalAuthMiddleware,
  rateLimitMiddleware,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const editPrompt = typeof body.editPrompt === 'string' ? body.editPrompt.trim() : '';
      const currentPngDataUrl =
        typeof body.currentPngDataUrl === 'string' ? body.currentPngDataUrl : '';

      if (editPrompt.length < 2 || editPrompt.length > 300) {
        res.status(400).json({
          error: 'Please enter an edit command between 2 and 300 characters.',
        });
        return;
      }
      if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(currentPngDataUrl)) {
        res.status(400).json({ error: 'A valid current 64x64 PNG skin is required to edit.' });
        return;
      }

      const modelType: MinecraftModelType = VALID_MODELS.has(body.modelType as MinecraftModelType)
        ? (body.modelType as MinecraftModelType)
        : 'classic';
      const skinStyle: SkinStyleType = VALID_STYLES.has(body.skinStyle as SkinStyleType)
        ? (body.skinStyle as SkinStyleType)
        : 'original';
      const detailLevel = Math.max(1, Math.min(3, Number(body.detailLevel) || 2));
      const blueprint = body.blueprint as SkinBlueprint | undefined;

      const result = await editMinecraftSkinWithPrompt({
        blueprint,
        currentPngDataUrl,
        editPrompt,
        modelType,
        skinStyle,
        detailLevel,
      });

      res.json(result);
    } catch (err) {
      const { status, message } = classifyGeminiError(err);
      console.error('[POST /api/skin/edit]', message);
      res.status(status).json({ error: message });
    }
  }
);

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SKINFORGE AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SKINFORGE AI server:', err);
  process.exit(1);
});
