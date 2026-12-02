import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  CheckCircle2,
  Crop,
  Download,
  Eraser,
  Layers,
  Lock,
  Menu,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Upload,
  UserCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ImageCropModal } from './components/ImageCropModal';
import { InstallGuideModal } from './components/InstallGuideModal';
import { MinecraftSkinViewer3D, type CameraPreset } from './components/MinecraftSkinViewer3D';
import { SkinTextureEditor2D } from './components/SkinTextureEditor2D';
import {
  HistoryView,
  HomeView,
  MySkinsView,
  SAMPLE_CHARACTERS,
  SettingsView,
  type SampleCharacter,
} from './components/WorkspacePages';
import {
  connectUserSessionToApi,
  deleteHistoryFromFirestore,
  deleteSkinFromFirestore,
  ensureUserPreferences,
  getFirebaseAuthHeaders,
  logoutUser,
  recordHistoryInFirestore,
  saveSkinToFirestore,
  signInWithGoogle,
  subscribeAuthState,
  subscribeUserHistory,
  subscribeUserSkins,
  syncGuestWorkspaceToCloud,
  updateUserPreferences,
  type HistoryRecord,
  type SavedSkinRecord,
  type UserPreferences,
} from './services/firebase';
import {
  convertSkinModelRgba,
  validateMinecraftSkinRgba,
  type MinecraftModelType,
  type SkinBlueprint,
  type SkinStyleType,
  type SkinValidationResult,
} from './shared/minecraftSkin';
import {
  editLocalMinecraftSkin,
  generateLocalMinecraftSkin,
  type SkinEngineMode,
} from './shared/localSkinEngine';
import { getSkinCreationAuthError } from './shared/authErrors';
import {
  createStarterMannequin,
  fetchUrlToLoadedImage,
  pngDataUrlToRgba,
  processUploadedImage,
  readFileToLoadedImage,
  rgbaToPngDataUrl,
  sampleImageFeatures,
  type CropRegion,
} from './utils/canvasPng';

type NavTab = 'home' | 'generator' | 'editor' | 'skins' | 'history' | 'settings';

const STYLE_OPTIONS: Array<{ value: SkinStyleType; label: string }> = [
  { value: 'original', label: 'Original Character' },
  { value: 'realistic', label: 'Realistic Pixel Art' },
  { value: 'anime', label: 'Anime' },
  { value: 'futuristic', label: 'Futuristic' },
  { value: 'robot', label: 'Robot' },
  { value: 'fantasy', label: 'Fantasy' },
  { value: 'custom', label: 'Custom' },
];

const QUICK_EDIT_COMMANDS = [
  'Change clothes to black armor',
  'Add red glowing eyes',
  'Change hair color to white',
  'Add a futuristic robot helmet',
  'Make the outfit fire-themed',
];

const LOCAL_SKINS_KEY = 'skinforge_local_skins_v1';
const LOCAL_HISTORY_KEY = 'skinforge_local_history_v1';

interface SkinSnapshot {
  pngDataUrl: string;
  modelType: MinecraftModelType;
  skinStyle: SkinStyleType;
  blueprint?: SkinBlueprint;
  skinName: string;
}

async function parseApiJson(response: Response, actionLabel: string): Promise<Record<string, unknown>> {
  const rawText = await response.text();
  try {
    return rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    const looksHtml = rawText.trimStart().startsWith('<');
    if (looksHtml || response.redirected) {
      throw new Error(
        `${actionLabel} returned HTML instead of JSON (${response.status}). Reload the page or ensure the full-stack server is running.`
      );
    }
    throw new Error(`${actionLabel} returned an unexpected response (${response.status}).`);
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('generator');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Auth & Cloud State
  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [googleSigningIn, setGoogleSigningIn] = useState(false);
  const [connectingApi, setConnectingApi] = useState(false);
  const [cloudSkins, setCloudSkins] = useState<SavedSkinRecord[]>([]);
  const [cloudHistory, setCloudHistory] = useState<HistoryRecord[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [localSkins, setLocalSkins] = useState<SavedSkinRecord[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_SKINS_KEY);
      return raw ? (JSON.parse(raw) as SavedSkinRecord[]) : [];
    } catch {
      return [];
    }
  });
  const [localHistory, setLocalHistory] = useState<HistoryRecord[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
      return raw ? (JSON.parse(raw) as HistoryRecord[]) : [];
    } catch {
      return [];
    }
  });

  const [preferences, setPreferences] = useState<Omit<UserPreferences, 'ownerId'>>({
    defaultModel: 'classic',
    defaultStyle: 'original',
    defaultDetailLevel: 2,
    autoRemoveBg: false,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsNotice, setPrefsNotice] = useState<string | null>(null);

  // Upload & Image Prep State
  const [rawImageUrl, setRawImageUrl] = useState<string | null>(null);
  const [processedImageUrl, setProcessedImageUrl] = useState<string | null>(null);
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(
    null
  );
  const [imageFileName, setImageFileName] = useState<string>('');
  const [cropRegion, setCropRegion] = useState<CropRegion>({
    xPct: 0,
    yPct: 0,
    wPct: 100,
    hPct: 100,
  });
  const [removeBg, setRemoveBg] = useState(false);
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // Generation Settings
  const [engineMode, setEngineMode] = useState<SkinEngineMode>('local');
  const [geminiAvailable, setGeminiAvailable] = useState(false);
  const [modelType, setModelType] = useState<MinecraftModelType>('classic');
  const [skinStyle, setSkinStyle] = useState<SkinStyleType>('original');
  const [customStyleNote, setCustomStyleNote] = useState('');
  const [detailLevel, setDetailLevel] = useState(2);
  const [preserveColors, setPreserveColors] = useState(true);
  const [preserveOutfit, setPreserveOutfit] = useState(true);
  const [preserveAccessories, setPreserveAccessories] = useState(true);

  // Generated Skin & Editor State
  const starter = useMemo(() => createStarterMannequin('classic'), []);
  const [skinPngDataUrl, setSkinPngDataUrl] = useState<string>(starter.pngDataUrl);
  const [skinBlueprint, setSkinBlueprint] = useState<SkinBlueprint | undefined>(undefined);
  const [skinName, setSkinName] = useState('Forge Mannequin');
  const [hasGeneratedSkin, setHasGeneratedSkin] = useState(false);
  const [undoStack, setUndoStack] = useState<SkinSnapshot[]>([]);
  const [validation, setValidation] = useState<SkinValidationResult>(() =>
    validateMinecraftSkinRgba(starter.rgba, 'classic')
  );

  // 3D Viewer Controls
  const [showOverlay, setShowOverlay] = useState(true);
  const [walkingPose, setWalkingPose] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('threeQuarter');
  const [zoomDeltaSignal, setZoomDeltaSignal] = useState({ seq: 0, delta: 0 });

  // AI Editing & Async Progress
  const [editPrompt, setEditPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [progressStep, setProgressStep] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Support ?tab= query parameter for deterministic navigation/testing
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab') as NavTab | null;
    if (tab && ['home', 'generator', 'editor', 'skins', 'history', 'settings'].includes(tab)) {
      setActiveTab(tab);
    }
  }, []);

  // Detect whether Gemini API key is configured on backend; default to open-source local engine if not
  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { geminiConfigured?: boolean } | null) => {
        if (cancelled || !data) return;
        const hasGemini = Boolean(data.geminiConfigured);
        setGeminiAvailable(hasGemini);
        setEngineMode(hasGemini ? 'gemini' : 'local');
      })
      .catch(() => {
        if (!cancelled) {
          setGeminiAvailable(false);
          setEngineMode('local');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist local guest collections
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_SKINS_KEY, JSON.stringify(localSkins.slice(0, 20)));
    } catch {
      // ignore storage quota errors
    }
  }, [localSkins]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(localHistory.slice(0, 30)));
    } catch {
      // ignore storage quota errors
    }
  }, [localHistory]);

  const localSkinsRef = useRef(localSkins);
  const localHistoryRef = useRef(localHistory);
  useEffect(() => {
    localSkinsRef.current = localSkins;
  }, [localSkins]);
  useEffect(() => {
    localHistoryRef.current = localHistory;
  }, [localHistory]);

  // Firebase Auth, Auto-Connect API Session & Realtime Firestore Subscriptions
  useEffect(() => {
    let unsubSkins: (() => void) | undefined;
    let unsubHistory: (() => void) | undefined;

    const unsubAuth = subscribeAuthState(async (nextUser) => {
      setUser(nextUser);
      unsubSkins?.();
      unsubHistory?.();

      if (nextUser && nextUser.emailVerified) {
        setLoadingCloud(true);
        try {
          const [prefs] = await Promise.all([
            ensureUserPreferences(nextUser.uid),
            connectUserSessionToApi(nextUser).catch(() => null),
          ]);
          setPreferences({
            defaultModel: prefs.defaultModel,
            defaultStyle: prefs.defaultStyle,
            defaultDetailLevel: prefs.defaultDetailLevel,
            autoRemoveBg: prefs.autoRemoveBg,
          });
          setModelType(prefs.defaultModel);
          setSkinStyle(prefs.defaultStyle);
          setDetailLevel(prefs.defaultDetailLevel);
          setRemoveBg(prefs.autoRemoveBg);

          // Auto-sync any local guest skins/history created before Google login
          const synced = await syncGuestWorkspaceToCloud(
            nextUser.uid,
            localSkinsRef.current,
            localHistoryRef.current
          );
          if (synced.syncedSkinIds.length > 0) {
            const idSet = new Set(synced.syncedSkinIds);
            setLocalSkins((prev) => prev.filter((s) => !idSet.has(s.id)));
          }
          if (synced.syncedHistoryIds.length > 0) {
            const idSet = new Set(synced.syncedHistoryIds);
            setLocalHistory((prev) => prev.filter((h) => !idSet.has(h.id)));
          }

          unsubSkins = subscribeUserSkins(
            nextUser.uid,
            (items) => {
              setCloudSkins(items);
              setLoadingCloud(false);
            },
            () => setLoadingCloud(false)
          );
          unsubHistory = subscribeUserHistory(
            nextUser.uid,
            (items) => setCloudHistory(items),
            () => {}
          );
        } catch {
          setLoadingCloud(false);
        }
      } else {
        setCloudSkins([]);
        setCloudHistory([]);
        setLoadingCloud(false);
      }
    });

    return () => {
      unsubAuth();
      unsubSkins?.();
      unsubHistory?.();
    };
  }, []);

  const handleQuickGoogleLogin = useCallback(async () => {
    setErrorMessage(null);
    setStatusNotice(null);
    setGoogleSigningIn(true);
    try {
      const signedInUser = await signInWithGoogle();
      const session = await connectUserSessionToApi(signedInUser, true).catch(() => null);
      const label = signedInUser.displayName || signedInUser.email || 'Google account';
      setStatusNotice(
        session?.geminiConfigured
          ? `Connected ${label} — Gemini AI & cloud gallery ready.`
          : `Signed in as ${label} — Firebase cloud gallery & sync ready.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleSigningIn(false);
    }
  }, []);

  const handleConnectApi = useCallback(async () => {
    if (!user) {
      await handleQuickGoogleLogin();
      return;
    }
    setErrorMessage(null);
    setStatusNotice(null);
    setConnectingApi(true);
    try {
      const session = await connectUserSessionToApi(user, true);
      if (session.geminiConfigured) {
        setStatusNotice('API session and Gemini AI backend connected.');
      } else {
        setStatusNotice(
          'Google API session connected, but GEMINI_API_KEY is not configured in AI Studio Settings > Secrets yet.'
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to connect API session.');
    } finally {
      setConnectingApi(false);
    }
  }, [user, handleQuickGoogleLogin]);

  // Validate active 64x64 texture whenever PNG or modelType changes
  useEffect(() => {
    let cancelled = false;
    pngDataUrlToRgba(skinPngDataUrl)
      .then((rgba) => {
        if (!cancelled) {
          setValidation(validateMinecraftSkinRgba(rgba, modelType));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [skinPngDataUrl, modelType]);

  const applyLoadedImage = useCallback(
    async (
      info: { dataUrl: string; width: number; height: number; fileName: string },
      autoBg: boolean
    ) => {
      setErrorMessage(null);
      setStatusNotice(null);
      const defaultCrop: CropRegion = { xPct: 0, yPct: 0, wPct: 100, hPct: 100 };
      setRawImageUrl(info.dataUrl);
      setCropRegion(defaultCrop);
      setImageFileName(info.fileName);

      const processed = await processUploadedImage(info.dataUrl, defaultCrop, autoBg);
      setProcessedImageUrl(processed.dataUrl);
      setImageDimensions({ width: info.width, height: info.height });
    },
    []
  );

  const handleFileUpload = useCallback(
    async (file: File) => {
      try {
        const info = await readFileToLoadedImage(file);
        await applyLoadedImage(info, removeBg);
        if (activeTab === 'home') setActiveTab('generator');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to load image.');
      }
    },
    [applyLoadedImage, removeBg, activeTab]
  );

  const handleSelectSample = useCallback(
    async (sample: SampleCharacter) => {
      try {
        setErrorMessage(null);
        const info = await fetchUrlToLoadedImage(sample.imageUrl, `${sample.id}.jpg`);
        setModelType(sample.modelType);
        setSkinStyle(sample.style);
        await applyLoadedImage(info, false);
        setActiveTab('generator');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Could not load sample image.');
      }
    },
    [applyLoadedImage]
  );

  // Global clipboard paste support for images
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void handleFileUpload(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFileUpload]);

  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-14),
      {
        pngDataUrl: skinPngDataUrl,
        modelType,
        skinStyle,
        blueprint: skinBlueprint,
        skinName,
      },
    ]);
  }, [skinPngDataUrl, modelType, skinStyle, skinBlueprint, skinName]);

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setSkinPngDataUrl(prev.pngDataUrl);
    setModelType(prev.modelType);
    setSkinStyle(prev.skinStyle);
    setSkinBlueprint(prev.blueprint);
    setSkinName(prev.skinName);
    setStatusNotice('Reverted to previous skin snapshot.');
  };

  const handleModelSwitch = async (nextModel: MinecraftModelType) => {
    if (nextModel === modelType) return;
    try {
      const rgba = await pngDataUrlToRgba(skinPngDataUrl);
      const converted = convertSkinModelRgba(rgba, modelType, nextModel);
      const nextUrl = rgbaToPngDataUrl(converted);
      pushUndoSnapshot();
      setModelType(nextModel);
      setSkinPngDataUrl(nextUrl);
    } catch {
      setModelType(nextModel);
    }
  };

  const recordHistory = async (entry: {
    skinName: string;
    actionType: 'generate' | 'edit';
    prompt: string;
    modelType: MinecraftModelType;
    skinStyle: SkinStyleType;
    pngDataUrl: string;
  }) => {
    const localItem: HistoryRecord = {
      id: `local_${Date.now()}`,
      ownerId: user?.uid || 'guest',
      ...entry,
      createdAtMs: Date.now(),
    };
    setLocalHistory((prev) => [localItem, ...prev.slice(0, 29)]);

    if (user && user.emailVerified) {
      try {
        await recordHistoryInFirestore(user.uid, entry);
      } catch {
        // Cloud history sync failed silently; local history remains preserved
      }
    }
  };

  const handleGenerateSkin = async () => {
    const authError = getSkinCreationAuthError(Boolean(user));
    if (authError) {
      setErrorMessage(authError);
      setAuthModalOpen(true);
      return;
    }
    if (!processedImageUrl) {
      setErrorMessage('Please upload or select a character image first.');
      return;
    }

    setErrorMessage(null);
    setStatusNotice(null);
    setIsGenerating(true);

    if (engineMode === 'local') {
      setProgressStep('Sampling character colors & mapping 64×64 Minecraft UV layout...');
      try {
        const features = await sampleImageFeatures(
          processedImageUrl,
          imageDimensions?.width || 512,
          imageDimensions?.height || 512,
          imageFileName
        );
        const generated = generateLocalMinecraftSkin({
          features,
          modelType,
          skinStyle,
          customStyleNote,
          detailLevel,
          preserveColors,
          preserveOutfit,
          preserveAccessories,
        });
        const pngDataUrl = rgbaToPngDataUrl(generated.rgba);

        if (hasGeneratedSkin) pushUndoSnapshot();

        setSkinPngDataUrl(pngDataUrl);
        setSkinBlueprint(generated.blueprint);
        setValidation(generated.validation);
        const generatedName = generated.blueprint.analysis.characterName || 'Forged Skin';
        setSkinName(generatedName);
        setHasGeneratedSkin(true);
        setStatusNotice(`Forged "${generatedName}" with Open-Source Pixel Engine (64×64 UV verified).`);

        await recordHistory({
          skinName: generatedName,
          actionType: 'generate',
          prompt: `${skinStyle} style · ${modelType === 'slim' ? 'Slim' : 'Classic'} (Open-Source)`,
          modelType,
          skinStyle,
          pngDataUrl,
        });
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Local skin generation failed.');
      } finally {
        setIsGenerating(false);
        setProgressStep('');
      }
      return;
    }

    setProgressStep('Analyzing character features with Gemini AI...');

    const stageTimer = window.setTimeout(() => {
      setProgressStep('Mapping pixel art onto 64×64 Minecraft UV layout...');
    }, 1600);

    try {
      const authHeaders = await getFirebaseAuthHeaders();
      const response = await fetch('/api/skin/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          imageDataUrl: processedImageUrl,
          modelType,
          skinStyle,
          customStyleNote,
          detailLevel,
          preserveColors,
          preserveOutfit,
          preserveAccessories,
        }),
      });

      const data = await parseApiJson(response, 'Skin generation endpoint');
      if (!response.ok) {
        throw new Error(
          typeof data.error === 'string' ? data.error : 'Failed to generate Minecraft skin.'
        );
      }
      const generated = data as {
        pngDataUrl: string;
        blueprint: SkinBlueprint;
        validation: SkinValidationResult;
      };

      if (hasGeneratedSkin) pushUndoSnapshot();

      setSkinPngDataUrl(generated.pngDataUrl);
      setSkinBlueprint(generated.blueprint);
      setValidation(generated.validation);
      const generatedName = generated.blueprint?.analysis?.characterName || 'Forged Skin';
      setSkinName(generatedName);
      setHasGeneratedSkin(true);
      setStatusNotice(`Forged "${generatedName}" (64×64 UV verified).`);

      await recordHistory({
        skinName: generatedName,
        actionType: 'generate',
        prompt: `${skinStyle} style · ${modelType === 'slim' ? 'Slim' : 'Classic'}`,
        modelType,
        skinStyle,
        pngDataUrl: generated.pngDataUrl,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Skin generation failed.');
    } finally {
      window.clearTimeout(stageTimer);
      setIsGenerating(false);
      setProgressStep('');
    }
  };

  const handleApplyAiEdit = async (commandOverride?: string) => {
    const authError = getSkinCreationAuthError(Boolean(user));
    if (authError) {
      setErrorMessage(authError);
      setAuthModalOpen(true);
      return;
    }
    const cmd = (commandOverride ?? editPrompt).trim();
    if (cmd.length < 2) {
      setErrorMessage('Enter an editing instruction (for example: "Change clothes to black armor").');
      return;
    }

    setErrorMessage(null);
    setStatusNotice(null);
    setIsEditing(true);
    setProgressStep(`Applying edit: "${cmd}"...`);

    if (engineMode === 'local') {
      try {
        const currentRgba = hasGeneratedSkin ? await pngDataUrlToRgba(skinPngDataUrl) : undefined;
        const edited = editLocalMinecraftSkin({
          blueprint: skinBlueprint,
          currentRgba,
          editPrompt: cmd,
          modelType,
          skinStyle,
          detailLevel,
        });
        const pngDataUrl = rgbaToPngDataUrl(edited.rgba);

        pushUndoSnapshot();
        setSkinPngDataUrl(pngDataUrl);
        setSkinBlueprint(edited.blueprint);
        setValidation(edited.validation);
        setHasGeneratedSkin(true);
        if (!commandOverride) setEditPrompt('');
        setStatusNotice(`Applied edit: "${cmd}"`);

        await recordHistory({
          skinName,
          actionType: 'edit',
          prompt: cmd,
          modelType,
          skinStyle,
          pngDataUrl,
        });
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Local skin edit failed.');
      } finally {
        setIsEditing(false);
        setProgressStep('');
      }
      return;
    }

    try {
      const authHeaders = await getFirebaseAuthHeaders();
      const response = await fetch('/api/skin/edit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          blueprint: skinBlueprint,
          currentPngDataUrl: skinPngDataUrl,
          editPrompt: cmd,
          modelType,
          skinStyle,
          detailLevel,
        }),
      });

      const data = await parseApiJson(response, 'Skin edit endpoint');
      if (!response.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Failed to edit Minecraft skin.');
      }
      const edited = data as {
        pngDataUrl: string;
        blueprint: SkinBlueprint;
        validation: SkinValidationResult;
      };

      pushUndoSnapshot();
      setSkinPngDataUrl(edited.pngDataUrl);
      setSkinBlueprint(edited.blueprint);
      setValidation(edited.validation);
      setHasGeneratedSkin(true);
      if (!commandOverride) setEditPrompt('');
      setStatusNotice(`Applied edit: "${cmd}"`);

      await recordHistory({
        skinName,
        actionType: 'edit',
        prompt: cmd,
        modelType,
        skinStyle,
        pngDataUrl: edited.pngDataUrl,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Skin edit failed.');
    } finally {
      setIsEditing(false);
      setProgressStep('');
    }
  };

  const triggerDownloadPng = (pngUrl: string, name: string, targetModel: MinecraftModelType) => {
    const safeSlug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'minecraft-skin';
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `${safeSlug}-${targetModel}-64x64.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadCurrent = async () => {
    const rgba = await pngDataUrlToRgba(skinPngDataUrl);
    const check = validateMinecraftSkinRgba(rgba, modelType);
    setValidation(check);
    if (!check.valid) {
      setErrorMessage(`Cannot export skin: ${check.errors.join(' ')}`);
      return;
    }
    triggerDownloadPng(skinPngDataUrl, skinName, modelType);
    setStatusNotice('Downloaded validated 64×64 Minecraft PNG.');
  };

  const handleSaveSkin = async () => {
    setErrorMessage(null);
    const payload = {
      name: skinName || 'Forged Skin',
      modelType,
      skinStyle,
      pngDataUrl: skinPngDataUrl,
      characterType: skinBlueprint?.analysis?.characterType || 'custom',
      analysisSummary:
        skinBlueprint?.analysis?.summary || 'Custom 64×64 Minecraft character skin.',
      palette: skinBlueprint?.palette || ['#3B82F6'],
    };

    if (user && user.emailVerified) {
      try {
        await saveSkinToFirestore(user.uid, payload);
        setStatusNotice(`Saved "${payload.name}" to your Firebase gallery.`);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to save skin to cloud.');
      }
    } else {
      const localItem: SavedSkinRecord = {
        id: `local_${Date.now()}`,
        ownerId: 'guest',
        ...payload,
        createdAtMs: Date.now(),
      };
      setLocalSkins((prev) => [localItem, ...prev]);
      setStatusNotice(
        user && !user.emailVerified
          ? 'Saved locally (verify your email to sync to cloud gallery).'
          : 'Saved to local gallery. Sign in to sync across devices.'
      );
    }
  };

  const visibleSkins = user && user.emailVerified ? cloudSkins : localSkins;
  const visibleHistory = user && user.emailVerified ? cloudHistory : localHistory;

  const handleToggleQuickRemoveBg = async (checked: boolean) => {
    setRemoveBg(checked);
    if (rawImageUrl) {
      const processed = await processUploadedImage(rawImageUrl, cropRegion, checked);
      setProcessedImageUrl(processed.dataUrl);
    }
  };

  const navItems: Array<{ id: NavTab; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'generator', label: 'Image to Skin' },
    { id: 'editor', label: 'AI Skin Editor' },
    { id: 'skins', label: 'My Skins' },
    { id: 'history', label: 'History' },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#111827] text-[#F9FAFB] flex flex-col">
        {/* Top Navigation Bar — clean 3-zone header */}
        <header className="bg-[#151D2B] border-b border-white/10 px-4 sm:px-6 h-14 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/5"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="flex items-center gap-2.5 font-display text-base font-bold tracking-tight text-[#F9FAFB] whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
            >
              <img
                src="/src/assets/images/skinforge_logo_1796211624476.jpg"
                alt="SKINFORGE AI logo"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0"
              />
              <span>SKINFORGE AI</span>
            </button>
          </div>

          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  activeTab === item.id
                    ? 'text-[#F9FAFB] border-[#3B82F6]'
                    : 'text-[#9CA3AF] border-transparent hover:text-[#F9FAFB]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="px-3 py-1.5 rounded-lg bg-[#182235] hover:bg-[#1f2c44] border border-white/10 text-xs font-medium text-[#F9FAFB] flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-full object-cover"
                  />
                ) : (
                  <UserCheck className="w-3.5 h-3.5 text-[#3B82F6]" />
                )}
                <span className="max-w-[120px] truncate">
                  {user.displayName || user.email?.split('@')[0] || 'Account'}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={googleSigningIn}
                  onClick={() => void handleQuickGoogleLogin()}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-xs font-medium text-slate-900 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>{googleSigningIn ? 'Connecting...' : 'Login with Google'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="hidden sm:inline-flex px-3 py-1.5 rounded-lg bg-[#182235] hover:bg-[#1f2c44] border border-white/10 text-xs font-medium text-[#F9FAFB] transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
              </>
            )}
          </div>
        </header>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="lg:hidden bg-[#151D2B] border-b border-white/10 px-4 py-3 flex flex-wrap gap-2"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                  activeTab === item.id
                    ? 'bg-[#3B82F6] text-white'
                    : 'bg-[#182235] text-[#9CA3AF] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}

        {/* Global Error / Status Banner */}
        {(errorMessage || statusNotice) && (
          <div className="px-4 sm:px-6 pt-3">
            <div
              className={`max-w-[1440px] mx-auto px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                errorMessage
                  ? 'bg-red-500/10 border-red-500/30 text-red-200'
                  : 'bg-blue-500/10 border-blue-500/30 text-blue-100'
              }`}
            >
              <span>{errorMessage || statusNotice}</span>
              <div className="flex items-center gap-2 shrink-0">
                {errorMessage && processedImageUrl && !isGenerating && (
                  <button
                    type="button"
                    onClick={handleGenerateSkin}
                    className="px-2.5 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-white font-medium"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setStatusNotice(null);
                  }}
                  aria-label="Dismiss notice"
                  className="text-current opacity-70 hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active View */}
        <main className="flex-1">
          {activeTab === 'home' && (
            <HomeView
              onStartWorkspace={() => setActiveTab('generator')}
              onSelectSample={handleSelectSample}
              onFileSelected={handleFileUpload}
              recentSkinUrl={skinPngDataUrl}
              recentSkinName={skinName}
              hasGeneratedSkin={hasGeneratedSkin}
            />
          )}

          {(activeTab === 'generator' || activeTab === 'editor') && (
            <div className="max-w-[1480px] mx-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* LEFT SIDE: Upload Image, Character Settings, Model & Style (or 2D UV Pixel Editor in Editor tab) */}
              <aside className="lg:col-span-3 bg-[#151D2B] border border-white/10 rounded-xl p-4 space-y-5">
                {activeTab === 'generator' ? (
                  <>
                    {/* Upload Dropzone */}
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-[#F9FAFB]">Character Image</h2>
                        <span className="text-[11px] text-[#9CA3AF]">PNG · JPG · WEBP</span>
                      </div>

                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingOver(true);
                        }}
                        onDragLeave={() => setIsDraggingOver(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingOver(false);
                          const f = e.dataTransfer.files?.[0];
                          if (f) void handleFileUpload(f);
                        }}
                        className={`border border-dashed rounded-xl p-4 text-center space-y-2.5 transition-colors ${
                          isDraggingOver
                            ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                            : 'border-white/15 bg-[#182235]'
                        }`}
                      >
                        <Upload className="w-5 h-5 text-[#3B82F6] mx-auto" />
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-[#F9FAFB]">
                            Drop image or paste with Ctrl+V
                          </p>
                          <p className="text-[11px] text-[#9CA3AF]">
                            Front-facing portraits give sharpest skin detail
                          </p>
                        </div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          aria-hidden="true"
                          tabIndex={-1}
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleFileUpload(f);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full py-2 px-3 rounded-lg bg-[#111827] hover:bg-white/5 border border-white/10 text-xs font-medium text-white transition-colors"
                        >
                          {processedImageUrl ? 'Replace Image' : 'Browse Device Files'}
                        </button>
                      </div>

                      {/* Quick Samples */}
                      <div className="space-y-1.5">
                        <span className="block text-[11px] text-[#9CA3AF]">Quick sample portraits</span>
                        <div className="grid grid-cols-4 gap-1.5">
                          {SAMPLE_CHARACTERS.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => void handleSelectSample(s)}
                              title={`Load ${s.title}`}
                              aria-label={`Load sample ${s.title}`}
                              className="aspect-square rounded-lg overflow-hidden border border-white/10 hover:border-[#3B82F6] bg-[#111827] transition-colors"
                            >
                              <img
                                src={s.imageUrl}
                                alt={s.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    </section>

                    {/* Generation Engine Selection */}
                    <section className="space-y-2 pt-2 border-t border-white/10">
                      <span className="block text-xs font-semibold text-[#F9FAFB]">
                        Generation Engine
                      </span>
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#111827] rounded-lg border border-white/10">
                        <button
                          type="button"
                          onClick={() => setEngineMode('local')}
                          className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            engineMode === 'local'
                              ? 'bg-[#3B82F6] text-white'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          Open-Source (Free)
                        </button>
                        <button
                          type="button"
                          onClick={() => setEngineMode('gemini')}
                          className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            engineMode === 'gemini'
                              ? 'bg-[#3B82F6] text-white'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          Gemini AI
                        </button>
                      </div>
                      <p className="text-[11px] text-[#9CA3AF]">
                        {engineMode === 'local'
                          ? 'Runs locally in your browser with open-source UV pixel mapping — no API key needed.'
                          : geminiAvailable
                            ? 'Uses server-side Gemini Vision AI for custom pixel synthesis.'
                            : 'Requires GEMINI_API_KEY in AI Studio Secrets.'}
                      </p>
                    </section>

                    {/* Model Selection */}
                    <section className="space-y-2 pt-2 border-t border-white/10">
                      <span className="block text-xs font-semibold text-[#F9FAFB]">
                        Minecraft Model
                      </span>
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#111827] rounded-lg border border-white/10">
                        <button
                          type="button"
                          onClick={() => void handleModelSwitch('classic')}
                          className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            modelType === 'classic'
                              ? 'bg-[#3B82F6] text-white'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          Classic · Steve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleModelSwitch('slim')}
                          className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            modelType === 'slim'
                              ? 'bg-[#3B82F6] text-white'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          Slim · Alex
                        </button>
                      </div>
                    </section>

                    {/* Skin Style Selection */}
                    <section className="space-y-2 pt-2 border-t border-white/10">
                      <label
                        htmlFor="skin-style-select"
                        className="block text-xs font-semibold text-[#F9FAFB]"
                      >
                        Skin Style
                      </label>
                      <select
                        id="skin-style-select"
                        value={skinStyle}
                        onChange={(e) => setSkinStyle(e.target.value as SkinStyleType)}
                        className="w-full px-3 py-2 bg-[#111827] border border-white/10 rounded-lg text-xs text-white focus:outline-none focus:border-[#3B82F6]"
                      >
                        {STYLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      {skinStyle === 'custom' && (
                        <input
                          type="text"
                          value={customStyleNote}
                          onChange={(e) => setCustomStyleNote(e.target.value)}
                          placeholder="Describe custom pixel art style..."
                          className="w-full px-3 py-2 bg-[#111827] border border-white/10 rounded-lg text-xs text-white placeholder-[#9CA3AF]/60 focus:outline-none focus:border-[#3B82F6]"
                        />
                      )}
                    </section>

                    {/* Character Settings */}
                    <section className="space-y-3 pt-2 border-t border-white/10">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F9FAFB]">
                        <Sliders className="w-3.5 h-3.5 text-[#3B82F6]" />
                        <span>Character Settings</span>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs text-[#9CA3AF] mb-1">
                          <span>Detail level</span>
                          <span className="font-mono-tabular text-white">
                            {detailLevel === 1 ? 'Clean' : detailLevel === 2 ? 'Balanced' : 'Textured'}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={3}
                          value={detailLevel}
                          aria-label="Detail level"
                          onChange={(e) => setDetailLevel(Number(e.target.value))}
                          className="w-full accent-[#3B82F6]"
                        />
                      </div>

                      <div className="space-y-2 text-xs">
                        <label className="flex items-center justify-between cursor-pointer">
                          <span className="text-[#9CA3AF]">Color preservation</span>
                          <input
                            type="checkbox"
                            checked={preserveColors}
                            onChange={(e) => setPreserveColors(e.target.checked)}
                            className="w-4 h-4 accent-[#3B82F6]"
                          />
                        </label>
                        <label className="flex items-center justify-between cursor-pointer">
                          <span className="text-[#9CA3AF]">Outfit preservation</span>
                          <input
                            type="checkbox"
                            checked={preserveOutfit}
                            onChange={(e) => setPreserveOutfit(e.target.checked)}
                            className="w-4 h-4 accent-[#3B82F6]"
                          />
                        </label>
                        <label className="flex items-center justify-between cursor-pointer">
                          <span className="text-[#9CA3AF]">Accessory preservation</span>
                          <input
                            type="checkbox"
                            checked={preserveAccessories}
                            onChange={(e) => setPreserveAccessories(e.target.checked)}
                            className="w-4 h-4 accent-[#3B82F6]"
                          />
                        </label>
                      </div>
                    </section>

                    {!user && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-200 flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                        <span>Sign in with Google or email to generate skins.</span>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isGenerating || (Boolean(user) && !processedImageUrl)}
                      onClick={handleGenerateSkin}
                      className="w-full py-2.5 px-4 bg-[#3B82F6] hover:bg-blue-500 disabled:bg-[#3B82F6]/40 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
                    >
                      {!user ? (
                        <>
                          <Lock className="w-4 h-4" />
                          <span>Sign in to Generate Skin</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>{isGenerating ? 'Forging Skin...' : 'Generate Minecraft Skin'}</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  /* AI SKIN EDITOR LEFT PANEL: 2D UV Pixel Editor */
                  <section className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-[#F9FAFB]">2D UV Pixel Editor</h2>
                        <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                          Click or drag on the 64×64 map to refine pixels directly in real time.
                        </p>
                      </div>
                      <label className="px-2.5 py-1 rounded-md bg-[#111827] hover:bg-white/5 border border-white/10 text-[11px] font-medium text-white cursor-pointer whitespace-nowrap shrink-0">
                        Import PNG
                        <input
                          type="file"
                          accept="image/png"
                          aria-hidden="true"
                          tabIndex={-1}
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const reader = new FileReader();
                            reader.onload = async () => {
                              try {
                                const url = String(reader.result);
                                const rgba = await pngDataUrlToRgba(url);
                                const check = validateMinecraftSkinRgba(rgba, modelType);
                                if (!check.valid) {
                                  setErrorMessage(
                                    `Imported PNG failed UV validation: ${check.errors.join(' ')}`
                                  );
                                  return;
                                }
                                pushUndoSnapshot();
                                setSkinPngDataUrl(url);
                                setSkinName(f.name.replace(/\.png$/i, ''));
                                setHasGeneratedSkin(true);
                                setStatusNotice(`Imported "${f.name}" into 3D & 2D editor.`);
                              } catch {
                                setErrorMessage('Could not read imported PNG file.');
                              }
                            };
                            reader.readAsDataURL(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    <SkinTextureEditor2D
                      pngDataUrl={skinPngDataUrl}
                      modelType={modelType}
                      palette={skinBlueprint?.palette || []}
                      onChangePng={(nextUrl) => {
                        pushUndoSnapshot();
                        setSkinPngDataUrl(nextUrl);
                        setHasGeneratedSkin(true);
                      }}
                    />
                  </section>
                )}
              </aside>

              {/* CENTER: Original Image Preview + Interactive 3D Minecraft Character + Progress */}
              <section className="lg:col-span-6 space-y-4">
                {/* Original Image Card */}
                {activeTab === 'generator' && (
                  <div className="bg-[#182235] border border-white/10 rounded-xl p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-[#F9FAFB]">Original Image</span>
                        {imageDimensions && (
                          <span className="font-mono-tabular text-[#9CA3AF]">
                            · {imageDimensions.width}×{imageDimensions.height} px
                            {imageFileName ? ` · ${imageFileName}` : ''}
                          </span>
                        )}
                      </div>

                      {rawImageUrl && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setCropModalOpen(true)}
                            className="px-2.5 py-1 rounded-md bg-[#111827] hover:bg-white/5 border border-white/10 text-xs text-white flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Crop className="w-3.5 h-3.5 text-[#3B82F6]" />
                            <span>Crop</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleQuickRemoveBg(!removeBg)}
                            className={`px-2.5 py-1 rounded-md border text-xs flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                              removeBg
                                ? 'bg-[#3B82F6]/20 border-[#3B82F6]/60 text-white'
                                : 'bg-[#111827] border-white/10 text-[#9CA3AF] hover:text-white'
                            }`}
                          >
                            <Eraser className="w-3.5 h-3.5" />
                            <span>Remove BG</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {processedImageUrl ? (
                      <div className="flex flex-col sm:flex-row items-center gap-4">
                        <div className="w-28 h-28 rounded-lg bg-[#111827] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                          <img
                            src={processedImageUrl}
                            alt="Uploaded character preview"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                          {skinBlueprint?.analysis ? (
                            <>
                              <div className="font-semibold text-white">
                                {skinBlueprint.analysis.characterName}
                                <span className="font-normal text-[#9CA3AF] capitalize">
                                  {' '}
                                  · {skinBlueprint.analysis.characterType}
                                </span>
                              </div>
                              <p className="text-[#9CA3AF] leading-relaxed">
                                {skinBlueprint.analysis.summary}
                              </p>
                              <div className="text-[11px] text-[#9CA3AF] pt-0.5 truncate">
                                Hair: {skinBlueprint.analysis.hairDescription} · Outfit:{' '}
                                {skinBlueprint.analysis.outfitDescription}
                              </div>
                            </>
                          ) : (
                            <>
                              <p className="font-medium text-white">
                                Character ready for Minecraft UV conversion
                              </p>
                              <p className="text-[#9CA3AF]">
                                Choose Classic or Slim model and click Generate Minecraft Skin to
                                analyze hair, face, clothing, and accessories.
                              </p>
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="py-5 text-center text-xs text-[#9CA3AF]">
                        No character uploaded yet. Upload a PNG, JPG, or WEBP or pick a sample
                        portrait on the left.
                      </div>
                    )}
                  </div>
                )}

                {/* 3D Interactive Minecraft Viewport */}
                <div className="bg-[#182235] border border-white/10 rounded-xl overflow-hidden flex flex-col">
                  <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[#F9FAFB]">3D Minecraft Preview</span>
                      <span className="font-mono-tabular text-[#9CA3AF]">
                        · {modelType === 'slim' ? 'Alex (3px)' : 'Steve (4px)'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(
                        [
                          { id: 'threeQuarter', label: '3/4' },
                          { id: 'front', label: 'Front' },
                          { id: 'back', label: 'Back' },
                          { id: 'left', label: 'Left' },
                          { id: 'right', label: 'Right' },
                        ] as Array<{ id: CameraPreset; label: string }>
                      ).map((view) => (
                        <button
                          key={view.id}
                          type="button"
                          onClick={() => setCameraPreset(view.id)}
                          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                            cameraPreset === view.id
                              ? 'bg-[#3B82F6] text-white'
                              : 'bg-[#111827] text-[#9CA3AF] hover:text-white border border-white/10'
                          }`}
                        >
                          {view.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="relative h-[340px] sm:h-[430px] bg-[#0f1623]">
                    <MinecraftSkinViewer3D
                      skinPngDataUrl={skinPngDataUrl}
                      modelType={modelType}
                      showOverlay={showOverlay}
                      walkingPose={walkingPose}
                      cameraPreset={cameraPreset}
                      zoomDeltaSignal={zoomDeltaSignal}
                      isGenerated={hasGeneratedSkin}
                    />

                    {(isGenerating || isEditing) && (
                      <div
                        className="absolute inset-0 bg-[#111827]/85 flex flex-col items-center justify-center p-6 text-center z-20"
                        role="status"
                        aria-live="polite"
                      >
                        <div className="w-9 h-9 rounded-full border-2 border-[#3B82F6] border-t-transparent animate-spin mb-3" />
                        <p className="text-sm font-semibold text-white">
                          {isEditing ? 'Applying AI Skin Edit' : 'Forging Minecraft Skin'}
                        </p>
                        <p className="text-xs text-[#9CA3AF] mt-1 max-w-xs">{progressStep}</p>
                      </div>
                    )}
                  </div>

                  {/* Viewport Control Strip */}
                  <div className="px-4 py-2.5 bg-[#151D2B] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setWalkingPose((w) => !w)}
                        className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          walkingPose
                            ? 'bg-[#3B82F6]/20 border-[#3B82F6]/60 text-white'
                            : 'bg-[#111827] border-white/10 text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{walkingPose ? 'Walking' : 'Idle Pose'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowOverlay((o) => !o)}
                        className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          showOverlay
                            ? 'bg-[#3B82F6]/20 border-[#3B82F6]/60 text-white'
                            : 'bg-[#111827] border-white/10 text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>3D Layer</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Zoom in 3D view"
                        onClick={() =>
                          setZoomDeltaSignal((s) => ({ seq: s.seq + 1, delta: -0.45 }))
                        }
                        className="p-1.5 rounded-lg bg-[#111827] border border-white/10 text-[#9CA3AF] hover:text-white"
                      >
                        <ZoomIn className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Zoom out 3D view"
                        onClick={() =>
                          setZoomDeltaSignal((s) => ({ seq: s.seq + 1, delta: 0.45 }))
                        }
                        className="p-1.5 rounded-lg bg-[#111827] border border-white/10 text-[#9CA3AF] hover:text-white"
                      >
                        <ZoomOut className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleModelSwitch(modelType === 'classic' ? 'slim' : 'classic')}
                        className="px-2.5 py-1.5 rounded-lg bg-[#111827] border border-white/10 text-[#9CA3AF] hover:text-white whitespace-nowrap"
                      >
                        Switch to {modelType === 'classic' ? 'Alex' : 'Steve'}
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* RIGHT SIDE: AI Editing Prompt, Skin Customization, Regenerate, Undo, Download PNG */}
              <aside className="lg:col-span-3 bg-[#151D2B] border border-white/10 rounded-xl p-4 space-y-5">
                {/* AI Skin Editor Prompt */}
                <section className="space-y-2.5">
                  <div>
                    <h2 className="text-sm font-semibold text-[#F9FAFB]">AI Skin Editor</h2>
                    <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                      Modify outfits, eyes, hair, or armor using natural text commands.
                    </p>
                  </div>

                  <label htmlFor="ai-edit-prompt" className="sr-only">
                    AI skin edit command
                  </label>
                  <textarea
                    id="ai-edit-prompt"
                    rows={3}
                    value={editPrompt}
                    onChange={(e) => setEditPrompt(e.target.value)}
                    placeholder="e.g. Change clothes to black armor and add red glowing eyes"
                    className="w-full px-3 py-2 bg-[#111827] border border-white/10 rounded-lg text-xs text-white placeholder-[#9CA3AF]/60 focus:outline-none focus:border-[#3B82F6] resize-none"
                  />

                  <button
                    type="button"
                    disabled={isEditing || isGenerating || (Boolean(user) && editPrompt.trim().length < 2)}
                    onClick={() => void handleApplyAiEdit()}
                    className="w-full py-2 px-3 bg-[#3B82F6] hover:bg-blue-500 disabled:bg-[#3B82F6]/40 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5"
                  >
                    {!user && <Lock className="w-3.5 h-3.5" />}
                    <span>{!user ? 'Sign in to Apply AI Edit' : isEditing ? 'Applying Edit...' : 'Apply AI Edit'}</span>
                  </button>

                  <div className="space-y-1.5 pt-1">
                    <span className="block text-[11px] text-[#9CA3AF]">Quick edit commands</span>
                    <div className="flex flex-col gap-1">
                      {QUICK_EDIT_COMMANDS.map((cmd) => (
                        <button
                          key={cmd}
                          type="button"
                          disabled={isEditing || isGenerating}
                          onClick={() => void handleApplyAiEdit(cmd)}
                          className="text-left px-2.5 py-1.5 rounded-md bg-[#182235] hover:bg-[#1f2c44] border border-white/8 text-[11px] text-[#9CA3AF] hover:text-white transition-colors truncate"
                        >
                          {cmd}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Skin Customization & Texture Inspection */}
                <section className="space-y-3 pt-3 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F9FAFB]">Skin Customization</span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTab(activeTab === 'editor' ? 'generator' : 'editor')
                      }
                      className="text-[11px] text-[#3B82F6] hover:underline"
                    >
                      {activeTab === 'editor' ? 'Back to Upload' : 'Open Pixel Editor'}
                    </button>
                  </div>

                  <div>
                    <label htmlFor="skin-name-input" className="block text-[11px] text-[#9CA3AF] mb-1">
                      Skin title
                    </label>
                    <input
                      id="skin-name-input"
                      type="text"
                      maxLength={80}
                      value={skinName}
                      onChange={(e) => setSkinName(e.target.value)}
                      className="w-full px-3 py-1.5 bg-[#111827] border border-white/10 rounded-lg text-xs text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>

                  <div className="flex items-center gap-3 p-2.5 rounded-lg bg-[#111827] border border-white/10">
                    <img
                      src={skinPngDataUrl}
                      alt="64x64 UV texture preview"
                      className="w-16 h-16 rounded border border-white/10 pixelated shrink-0 bg-[#0b101b]"
                    />
                    <div className="min-w-0 space-y-1 text-[11px]">
                      <div className="flex items-center gap-1.5 font-medium text-white">
                        <CheckCircle2
                          className={`w-3.5 h-3.5 shrink-0 ${
                            validation.valid ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        />
                        <span className="truncate">
                          {validation.valid ? '64×64 UV Validated' : 'Validation Error'}
                        </span>
                      </div>
                      <p className="font-mono-tabular text-[#9CA3AF]">
                        Base {validation.stats.baseOpaquePercent}% · Overlay{' '}
                        {validation.stats.overlayUsedPercent}%
                      </p>
                      <p className="text-[#9CA3AF]">Java &amp; Bedrock compatible</p>
                    </div>
                  </div>
                </section>

                {/* Regenerate, Undo, Save, Download Actions */}
                <section className="space-y-2 pt-3 border-t border-white/10">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={undoStack.length === 0 || isGenerating || isEditing}
                      onClick={handleUndo}
                      className="py-2 px-3 rounded-lg bg-[#182235] hover:bg-[#1f2c44] disabled:opacity-40 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      disabled={!user || !processedImageUrl || isGenerating || isEditing}
                      onClick={handleGenerateSkin}
                      className="py-2 px-3 rounded-lg bg-[#182235] hover:bg-[#1f2c44] disabled:opacity-40 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Regenerate</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSaveSkin()}
                    className="w-full py-2 px-3 rounded-lg bg-[#182235] hover:bg-[#1f2c44] border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2 transition-colors"
                  >
                    <Save className="w-3.5 h-3.5 text-[#3B82F6]" />
                    <span>Save to My Skins</span>
                  </button>

                  <button
                    type="button"
                    disabled={!validation.valid}
                    onClick={() => void handleDownloadCurrent()}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#3B82F6] hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download 64×64 PNG</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInstallModalOpen(true)}
                    className="w-full py-1.5 text-[11px] text-[#9CA3AF] hover:text-white flex items-center justify-center gap-1.5"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Java &amp; Bedrock Install Instructions</span>
                  </button>
                </section>
              </aside>
            </div>
          )}

          {activeTab === 'skins' && (
            <MySkinsView
              skins={visibleSkins}
              user={user}
              loading={loadingCloud}
              authLoading={googleSigningIn}
              onLoadSkin={(skin) => {
                pushUndoSnapshot();
                setSkinPngDataUrl(skin.pngDataUrl);
                setModelType(skin.modelType);
                setSkinStyle(skin.skinStyle);
                setSkinName(skin.name);
                setHasGeneratedSkin(true);
                setActiveTab('generator');
              }}
              onDownloadSkin={(skin) =>
                triggerDownloadPng(skin.pngDataUrl, skin.name, skin.modelType)
              }
              onDeleteSkin={async (skinId) => {
                if (user && user.emailVerified && !skinId.startsWith('local_')) {
                  await deleteSkinFromFirestore(user.uid, skinId);
                } else {
                  setLocalSkins((prev) => prev.filter((s) => s.id !== skinId));
                }
              }}
              onGoogleLogin={() => void handleQuickGoogleLogin()}
              onOpenAuth={() => setAuthModalOpen(true)}
              onGoToGenerator={() => setActiveTab('generator')}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              history={visibleHistory}
              onRestoreHistory={(entry) => {
                pushUndoSnapshot();
                setSkinPngDataUrl(entry.pngDataUrl);
                setModelType(entry.modelType);
                setSkinStyle(entry.skinStyle);
                setSkinName(entry.skinName);
                setHasGeneratedSkin(true);
                setActiveTab('generator');
              }}
              onDownloadHistory={(entry) =>
                triggerDownloadPng(entry.pngDataUrl, entry.skinName, entry.modelType)
              }
              onDeleteHistory={async (id) => {
                if (user && user.emailVerified && !id.startsWith('local_')) {
                  await deleteHistoryFromFirestore(user.uid, id);
                } else {
                  setLocalHistory((prev) => prev.filter((h) => h.id !== id));
                }
              }}
              onGoToGenerator={() => setActiveTab('generator')}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              preferences={preferences}
              saving={savingPrefs}
              authLoading={googleSigningIn}
              connectingApi={connectingApi}
              savedNotice={prefsNotice}
              onGoogleLogin={() => void handleQuickGoogleLogin()}
              onConnectApi={() => void handleConnectApi()}
              onOpenAuth={() => setAuthModalOpen(true)}
              onLogout={async () => {
                await logoutUser();
                setStatusNotice('Signed out.');
              }}
              onSavePreferences={async (next) => {
                setPreferences(next);
                setModelType(next.defaultModel);
                setSkinStyle(next.defaultStyle);
                setDetailLevel(next.defaultDetailLevel);
                setRemoveBg(next.autoRemoveBg);
                setPrefsNotice(null);
                if (user && user.emailVerified) {
                  setSavingPrefs(true);
                  try {
                    await updateUserPreferences(user.uid, next);
                    setPrefsNotice('Preferences synced to Firebase.');
                  } finally {
                    setSavingPrefs(false);
                  }
                } else {
                  setPrefsNotice('Preferences updated for this session.');
                }
              }}
            />
          )}
        </main>

        {/* Modals */}
        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={(message) => setStatusNotice(message || 'Signed in to SKINFORGE AI.')}
        />

        {rawImageUrl && (
          <ImageCropModal
            open={cropModalOpen}
            sourceDataUrl={rawImageUrl}
            initialCrop={cropRegion}
            initialRemoveBg={removeBg}
            onClose={() => setCropModalOpen(false)}
            onApply={(res) => {
              setCropRegion(res.crop);
              setRemoveBg(res.removeBg);
              setProcessedImageUrl(res.processedDataUrl);
              setImageDimensions({ width: res.width, height: res.height });
              setCropModalOpen(false);
            }}
          />
        )}

        <InstallGuideModal
          open={installModalOpen}
          onClose={() => setInstallModalOpen(false)}
          onDownload={() => void handleDownloadCurrent()}
          modelType={modelType}
          validation={validation}
          skinName={skinName}
        />
      </div>
    </ErrorBoundary>
  );
}
