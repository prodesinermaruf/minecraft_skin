import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface VerifiedApiUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
  signInProvider: string | null;
}

export class AuthVerificationError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'AuthVerificationError';
    this.status = status;
  }
}

function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as { projectId?: unknown };
    const projectId = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
    if (!projectId || projectId === 'remixed-project-id') {
      return null;
    }
    return projectId;
  } catch {
    return null;
  }
}

function getFirebaseAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }
  const projectId = loadFirebaseProjectId();
  if (!projectId) {
    throw new AuthVerificationError(
      'Firebase projectId is not configured in firebase-applet-config.json.',
      500
    );
  }
  return initializeApp({ projectId });
}

export function extractBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader) return null;
  const trimmed = authorizationHeader.trim();
  if (!trimmed) return null;
  const match = /^Bearer\s+(.+)$/i.exec(trimmed);
  if (!match) {
    throw new AuthVerificationError('Invalid Authorization header format. Expected Bearer token.', 401);
  }
  const token = match[1].trim();
  if (!token) {
    throw new AuthVerificationError('Missing Firebase ID token in Authorization header.', 401);
  }
  return token;
}

export async function verifyBearerToken(
  authorizationHeader?: string
): Promise<VerifiedApiUser | null> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) return null;

  try {
    const adminApp = getFirebaseAdminApp();
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: decoded.email ?? null,
      emailVerified: Boolean(decoded.email_verified),
      name: typeof decoded.name === 'string' ? decoded.name : null,
      picture: typeof decoded.picture === 'string' ? decoded.picture : null,
      signInProvider: decoded.firebase?.sign_in_provider ?? null,
    };
  } catch (err) {
    if (err instanceof AuthVerificationError) throw err;
    throw new AuthVerificationError(
      'Google session token expired or invalid. Please sign in with Google again.',
      401
    );
  }
}
