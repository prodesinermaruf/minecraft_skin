import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { formatFirebaseAuthError } from '../shared/authErrors';
import type { MinecraftModelType, SkinStyleType } from '../shared/minecraftSkin';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface UserPreferences {
  ownerId: string;
  defaultModel: MinecraftModelType;
  defaultStyle: SkinStyleType;
  defaultDetailLevel: number;
  autoRemoveBg: boolean;
}

export interface SavedSkinRecord {
  id: string;
  ownerId: string;
  name: string;
  modelType: MinecraftModelType;
  skinStyle: SkinStyleType;
  pngDataUrl: string;
  characterType: string;
  analysisSummary: string;
  palette: string[];
  createdAtMs: number;
}

export interface HistoryRecord {
  id: string;
  ownerId: string;
  skinName: string;
  actionType: 'generate' | 'edit';
  prompt: string;
  modelType: MinecraftModelType;
  skinStyle: SkinStyleType;
  pngDataUrl: string;
  createdAtMs: number;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function subscribeAuthState(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export interface ApiSessionStatus {
  connected: boolean;
  geminiConfigured: boolean;
  rateLimit: { limit: number; windowMinutes: number };
}

export async function getFirebaseAuthHeaders(): Promise<Record<string, string>> {
  const current = auth.currentUser;
  if (!current) return {};
  try {
    const token = await current.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export async function connectUserSessionToApi(
  user: User,
  forceRefresh = false
): Promise<ApiSessionStatus> {
  const token = await user.getIdToken(forceRefresh);
  const res = await fetch('/api/auth/session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const text = await res.text();
  let data: Partial<ApiSessionStatus> & { error?: string } = {};
  try {
    data = text ? (JSON.parse(text) as Partial<ApiSessionStatus> & { error?: string }) : {};
  } catch {
    throw new Error(`API session endpoint returned an unexpected response (${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(data.error || 'Failed to connect Google session to API.');
  }
  return {
    connected: Boolean(data.connected),
    geminiConfigured: Boolean(data.geminiConfigured),
    rateLimit: data.rateLimit ?? { limit: 60, windowMinutes: 10 },
  };
}

export async function syncGuestWorkspaceToCloud(
  uid: string,
  guestSkins: SavedSkinRecord[],
  guestHistory: HistoryRecord[]
): Promise<{ syncedSkinIds: string[]; syncedHistoryIds: string[] }> {
  const pendingSkins = guestSkins.filter(
    (s) =>
      s.id.startsWith('local_') &&
      /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s.pngDataUrl) &&
      s.pngDataUrl.length <= 32768
  );
  const pendingHistory = guestHistory.filter(
    (h) =>
      h.id.startsWith('local_') &&
      /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(h.pngDataUrl) &&
      h.pngDataUrl.length <= 32768
  );

  if (pendingSkins.length === 0 && pendingHistory.length === 0) {
    return { syncedSkinIds: [], syncedHistoryIds: [] };
  }

  await ensureUserPreferences(uid);
  const syncedSkinIds: string[] = [];
  const syncedHistoryIds: string[] = [];

  for (const skin of pendingSkins.slice(0, 10)) {
    try {
      await saveSkinToFirestore(uid, {
        name: skin.name,
        modelType: skin.modelType,
        skinStyle: skin.skinStyle,
        pngDataUrl: skin.pngDataUrl,
        characterType: skin.characterType,
        analysisSummary: skin.analysisSummary,
        palette: skin.palette,
      });
      syncedSkinIds.push(skin.id);
    } catch {
      // keep unsynced entry locally if a single write fails
    }
  }

  for (const item of pendingHistory.slice(0, 15)) {
    try {
      await recordHistoryInFirestore(uid, {
        skinName: item.skinName,
        actionType: item.actionType,
        prompt: item.prompt,
        modelType: item.modelType,
        skinStyle: item.skinStyle,
        pngDataUrl: item.pngDataUrl,
      });
      syncedHistoryIds.push(item.id);
    } catch {
      // keep unsynced entry locally if a single write fails
    }
  }

  return { syncedSkinIds, syncedHistoryIds };
}

export async function signInWithGoogle(): Promise<User> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err) {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    throw new Error(formatFirebaseAuthError(err, host, firebaseConfig.projectId));
  }
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (displayName.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 50) });
    }
    await sendEmailVerification(cred.user);
    return cred.user;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code || '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      throw new Error(formatFirebaseAuthError(err, host, firebaseConfig.projectId));
    }
    throw err;
  }
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return cred.user;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code || '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      throw new Error(formatFirebaseAuthError(err, host, firebaseConfig.projectId));
    }
    throw err;
  }
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

const inFlightPreferences = new Map<string, Promise<UserPreferences>>();

export function ensureUserPreferences(uid: string): Promise<UserPreferences> {
  const existingPromise = inFlightPreferences.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<UserPreferences> => {
    const path = `users/${uid}`;
    const ref = doc(db, 'users', uid);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const d = snap.data();
        return {
          ownerId: uid,
          defaultModel: d.defaultModel === 'slim' ? 'slim' : 'classic',
          defaultStyle: (d.defaultStyle as SkinStyleType) || 'original',
          defaultDetailLevel: Number(d.defaultDetailLevel) || 2,
          autoRemoveBg: Boolean(d.autoRemoveBg),
        };
      }
      const defaults = {
        ownerId: uid,
        defaultModel: 'classic' as MinecraftModelType,
        defaultStyle: 'original' as SkinStyleType,
        defaultDetailLevel: 2,
        autoRemoveBg: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, defaults);
      return {
        ownerId: uid,
        defaultModel: 'classic',
        defaultStyle: 'original',
        defaultDetailLevel: 2,
        autoRemoveBg: false,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      inFlightPreferences.delete(uid);
    }
  })();

  inFlightPreferences.set(uid, task);
  return task;
}

export async function updateUserPreferences(
  uid: string,
  prefs: Omit<UserPreferences, 'ownerId'>
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        defaultModel: prefs.defaultModel,
        defaultStyle: prefs.defaultStyle,
        defaultDetailLevel: Math.max(1, Math.min(3, prefs.defaultDetailLevel)),
        autoRemoveBg: prefs.autoRemoveBg,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          ownerId: uid,
          defaultModel: prefs.defaultModel,
          defaultStyle: prefs.defaultStyle,
          defaultDetailLevel: Math.max(1, Math.min(3, prefs.defaultDetailLevel)),
          autoRemoveBg: prefs.autoRemoveBg,
          createdAt: snap.data().createdAt,
          updatedAt: serverTimestamp(),
        }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveSkinToFirestore(
  uid: string,
  payload: {
    name: string;
    modelType: MinecraftModelType;
    skinStyle: SkinStyleType;
    pngDataUrl: string;
    characterType: string;
    analysisSummary: string;
    palette: string[];
  }
): Promise<string> {
  await ensureUserPreferences(uid);
  const skinId = makeDocId('skin');
  const path = `users/${uid}/skins/${skinId}`;
  try {
    const safePalette = (payload.palette || [])
      .filter((c) => typeof c === 'string' && c.length > 0)
      .slice(0, 16)
      .map((c) => c.slice(0, 16));
    if (safePalette.length === 0) safePalette.push('#3B82F6');

    await setDoc(doc(db, 'users', uid, 'skins', skinId), {
      ownerId: uid,
      name: payload.name.trim().slice(0, 80) || 'Untitled Skin',
      modelType: payload.modelType,
      skinStyle: payload.skinStyle,
      pngDataUrl: payload.pngDataUrl.slice(0, 32768),
      characterType: payload.characterType.trim().slice(0, 64) || 'custom',
      analysisSummary: payload.analysisSummary.trim().slice(0, 400) || 'Minecraft character skin.',
      palette: safePalette,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return skinId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeUserSkins(
  uid: string,
  onData: (skins: SavedSkinRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/skins`;
  const q = query(
    collection(db, 'users', uid, 'skins'),
    where('ownerId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedSkinRecord[] = snapshot.docs
        .map((docSnap): SavedSkinRecord => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: String(d.ownerId || uid),
            name: String(d.name || 'Untitled Skin'),
            modelType: d.modelType === 'slim' ? 'slim' : 'classic',
            skinStyle: (d.skinStyle as SkinStyleType) || 'original',
            pngDataUrl: String(d.pngDataUrl || ''),
            characterType: String(d.characterType || 'custom'),
            analysisSummary: String(d.analysisSummary || ''),
            palette: Array.isArray(d.palette) ? d.palette.map(String) : [],
            createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function deleteSkinFromFirestore(uid: string, skinId: string): Promise<void> {
  const path = `users/${uid}/skins/${skinId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'skins', skinId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordHistoryInFirestore(
  uid: string,
  entry: {
    skinName: string;
    actionType: 'generate' | 'edit';
    prompt: string;
    modelType: MinecraftModelType;
    skinStyle: SkinStyleType;
    pngDataUrl: string;
  }
): Promise<void> {
  await ensureUserPreferences(uid);
  const historyId = makeDocId('hist');
  const path = `users/${uid}/history/${historyId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'history', historyId), {
      ownerId: uid,
      skinName: entry.skinName.trim().slice(0, 80) || 'Skin',
      actionType: entry.actionType,
      prompt: entry.prompt.trim().slice(0, 240) || 'Generated from image',
      modelType: entry.modelType,
      skinStyle: entry.skinStyle,
      pngDataUrl: entry.pngDataUrl.slice(0, 32768),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeUserHistory(
  uid: string,
  onData: (items: HistoryRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/history`;
  const q = query(
    collection(db, 'users', uid, 'history'),
    where('ownerId', '==', uid),
    limit(60)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: HistoryRecord[] = snapshot.docs
        .map((docSnap): HistoryRecord => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: String(d.ownerId || uid),
            skinName: String(d.skinName || 'Skin'),
            actionType: d.actionType === 'edit' ? 'edit' : 'generate',
            prompt: String(d.prompt || ''),
            modelType: d.modelType === 'slim' ? 'slim' : 'classic',
            skinStyle: (d.skinStyle as SkinStyleType) || 'original',
            pngDataUrl: String(d.pngDataUrl || ''),
            createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function deleteHistoryFromFirestore(uid: string, historyId: string): Promise<void> {
  const path = `users/${uid}/history/${historyId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'history', historyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
