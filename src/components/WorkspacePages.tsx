import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Download,
  ExternalLink,
  FolderOpen,
  History as HistoryIcon,
  LogOut,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { MinecraftModelType, SkinStyleType } from '../shared/minecraftSkin';
import type { HistoryRecord, SavedSkinRecord, UserPreferences } from '../services/firebase';

export interface SampleCharacter {
  id: string;
  title: string;
  category: string;
  style: SkinStyleType;
  modelType: MinecraftModelType;
  imageUrl: string;
}

export const SAMPLE_CHARACTERS: SampleCharacter[] = [
  {
    id: 'anime-mage',
    title: 'Storm Mage',
    category: 'Anime',
    style: 'anime',
    modelType: 'slim',
    imageUrl: '/src/assets/images/sample_anime_mage_1796184104876.jpg',
  },
  {
    id: 'cyber-robot',
    title: 'Sentinel Unit 07',
    category: 'Robot',
    style: 'robot',
    modelType: 'classic',
    imageUrl: '/src/assets/images/sample_cyber_robot_1796184105192.jpg',
  },
  {
    id: 'fantasy-knight',
    title: 'Crimson Paladin',
    category: 'Fantasy',
    style: 'fantasy',
    modelType: 'classic',
    imageUrl: '/src/assets/images/sample_fantasy_knight_1796184105184.jpg',
  },
  {
    id: 'street-hero',
    title: 'Urban Runner',
    category: 'Gaming',
    style: 'original',
    modelType: 'slim',
    imageUrl: '/src/assets/images/sample_street_hero_1796184106692.jpg',
  },
];

interface HomeViewProps {
  onStartWorkspace: () => void;
  onSelectSample: (sample: SampleCharacter) => void;
  onFileSelected: (file: File) => void;
  recentSkinUrl: string;
  recentSkinName: string;
  hasGeneratedSkin: boolean;
}

export function HomeView({
  onStartWorkspace,
  onSelectSample,
  onFileSelected,
  recentSkinUrl,
  recentSkinName,
  hasGeneratedSkin,
}: HomeViewProps) {
  return (
    <div className="max-w-6xl mx-auto px-6 py-10 space-y-12">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/skinforge_logo_1796211624476.jpg"
              alt="SKINFORGE AI emblem"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
            />
            <div>
              <p className="text-xs font-bold tracking-wide text-[#F9FAFB]">SKINFORGE AI</p>
              <p className="text-xs font-medium text-[#3B82F6]">
                Image to 64×64 Minecraft Skin Studio
              </p>
            </div>
          </div>
          <h1
            className="text-3xl sm:text-5xl font-bold tracking-tight text-[#F9FAFB] leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Turn any character portrait into a playable Minecraft skin.
          </h1>
          <p className="text-base text-[#9CA3AF] max-w-2xl leading-relaxed">
            Upload a character image, anime hero, robot, or custom artwork. Gemini Vision maps
            hairstyle, clothing, and accessories into a validated 64×64 Java and Bedrock UV
            texture with live 3D inspection and text-driven editing.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onStartWorkspace}
              className="px-5 py-2.5 bg-[#3B82F6] hover:bg-blue-500 text-white text-sm font-medium rounded-lg flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open Skin Generator</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <label className="px-4 py-2.5 bg-[#182235] hover:bg-[#1f2c44] border border-white/10 text-[#F9FAFB] text-sm font-medium rounded-lg flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0">
              <Upload className="w-4 h-4 text-[#9CA3AF]" />
              <span>Upload Character Image</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onFileSelected(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#9CA3AF] pt-1">
            <span>PNG, JPG, WEBP</span>
            <span aria-hidden="true">·</span>
            <span>Classic Steve &amp; Slim Alex</span>
            <span aria-hidden="true">·</span>
            <span>64×64 UV Verified</span>
            <span aria-hidden="true">·</span>
            <span>Java &amp; Bedrock Ready</span>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#182235] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F9FAFB]">Workflow Overview</h2>
            <span className="text-xs font-mono-tabular text-[#9CA3AF]">64×64 RGBA</span>
          </div>
          <ol className="space-y-3 text-xs text-[#9CA3AF]">
            <li className="flex items-start gap-3">
              <span className="font-mono-tabular text-[#3B82F6] font-semibold">01</span>
              <span>Upload, paste, or crop any human, anime, robot, or fantasy image.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono-tabular text-[#3B82F6] font-semibold">02</span>
              <span>Gemini AI extracts palette, hair, eyes, outfit, and 3D overlay accessories.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono-tabular text-[#3B82F6] font-semibold">03</span>
              <span>Inspect on the 3D Minecraft rig, edit with text commands, and export PNG.</span>
            </li>
          </ol>

          {hasGeneratedSkin && (
            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={recentSkinUrl}
                  alt={recentSkinName}
                  className="w-10 h-10 rounded bg-[#111827] border border-white/10 pixelated shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">{recentSkinName}</p>
                  <p className="text-[11px] text-[#9CA3AF]">Active workspace texture</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onStartWorkspace}
                className="px-3 py-1.5 text-xs font-medium bg-[#111827] hover:bg-white/5 border border-white/10 rounded-lg text-white whitespace-nowrap shrink-0"
              >
                Resume
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#F9FAFB]">Try with a sample character</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Select a portrait to load it into the workspace and run AI skin generation.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {SAMPLE_CHARACTERS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => onSelectSample(sample)}
              className="group text-left bg-[#182235] border border-white/10 hover:border-[#3B82F6]/60 rounded-xl overflow-hidden transition-colors"
            >
              <div className="aspect-square bg-[#111827] overflow-hidden">
                <img
                  src={sample.imageUrl}
                  alt={sample.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                />
              </div>
              <div className="p-3.5 space-y-1">
                <div className="text-sm font-medium text-[#F9FAFB]">{sample.title}</div>
                <div className="text-xs text-[#9CA3AF] flex items-center gap-1.5">
                  <span>{sample.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{sample.modelType === 'slim' ? 'Slim (Alex)' : 'Classic (Steve)'}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

interface MySkinsViewProps {
  skins: SavedSkinRecord[];
  user: User | null;
  loading: boolean;
  authLoading?: boolean;
  onLoadSkin: (skin: SavedSkinRecord) => void;
  onDownloadSkin: (skin: SavedSkinRecord) => void;
  onDeleteSkin: (skinId: string) => void;
  onGoogleLogin: () => void;
  onOpenAuth: () => void;
  onGoToGenerator: () => void;
}

export function MySkinsView({
  skins,
  user,
  loading,
  authLoading = false,
  onLoadSkin,
  onDownloadSkin,
  onDeleteSkin,
  onGoogleLogin,
  onOpenAuth,
  onGoToGenerator,
}: MySkinsViewProps) {
  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F9FAFB]">My Skins</h1>
          <p className="text-xs text-[#9CA3AF] mt-1">
            {user
              ? `Synced with your Google / Firebase account (${user.email})`
              : 'Showing skins saved in this browser. Login with Google to auto-sync your gallery and API session.'}
          </p>
        </div>
        {!user && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={authLoading}
              onClick={onGoogleLogin}
              className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-900 text-xs font-medium rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {authLoading ? 'Connecting...' : 'Login with Google'}
            </button>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3.5 py-2 bg-[#182235] hover:bg-[#1f2c44] border border-white/10 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              Email Sign In
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 bg-[#182235] border border-white/10 rounded-xl p-4 opacity-60" />
          ))}
        </div>
      ) : skins.length === 0 ? (
        <div className="bg-[#182235] border border-white/10 rounded-xl p-10 text-center space-y-3">
          <FolderOpen className="w-8 h-8 text-[#9CA3AF] mx-auto" />
          <h2 className="text-base font-semibold text-white">No saved skins yet</h2>
          <p className="text-xs text-[#9CA3AF] max-w-md mx-auto">
            Generate a Minecraft skin from an image and click Save Skin to build your personal
            collection.
          </p>
          <button
            type="button"
            onClick={onGoToGenerator}
            className="px-4 py-2 bg-[#3B82F6] hover:bg-blue-500 text-white text-xs font-medium rounded-lg transition-colors"
          >
            Create your first skin
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {skins.map((skin) => (
            <article
              key={skin.id}
              className="bg-[#182235] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-20 h-20 rounded-lg bg-[#111827] border border-white/10 p-1.5 shrink-0 flex items-center justify-center">
                  <img
                    src={skin.pngDataUrl}
                    alt={`${skin.name} 64x64 texture`}
                    className="w-full h-full object-contain pixelated"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-semibold text-[#F9FAFB] truncate">{skin.name}</h3>
                  <div className="text-xs text-[#9CA3AF] flex flex-wrap items-center gap-1.5">
                    <span>{skin.modelType === 'slim' ? 'Slim (Alex)' : 'Classic (Steve)'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{skin.skinStyle}</span>
                  </div>
                  <p className="text-xs text-[#9CA3AF] line-clamp-2">{skin.analysisSummary}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => onLoadSkin(skin)}
                  className="px-3 py-1.5 text-xs font-medium bg-[#111827] hover:bg-white/5 border border-white/10 rounded-lg text-white flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in 3D</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onDownloadSkin(skin)}
                    aria-label={`Download ${skin.name} PNG`}
                    className="p-2 rounded-lg bg-[#3B82F6] hover:bg-blue-500 text-white transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSkin(skin.id)}
                    aria-label={`Delete ${skin.name}`}
                    className="p-2 rounded-lg bg-[#111827] hover:bg-red-500/20 text-[#9CA3AF] hover:text-red-300 border border-white/10 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

interface HistoryViewProps {
  history: HistoryRecord[];
  onRestoreHistory: (entry: HistoryRecord) => void;
  onDownloadHistory: (entry: HistoryRecord) => void;
  onDeleteHistory: (id: string) => void;
  onGoToGenerator: () => void;
}

export function HistoryView({
  history,
  onRestoreHistory,
  onDownloadHistory,
  onDeleteHistory,
  onGoToGenerator,
}: HistoryViewProps) {
  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F9FAFB]">Generation History</h1>
        <p className="text-xs text-[#9CA3AF] mt-1">
          Every generated character skin and AI text edit recorded for quick rollback or download.
        </p>
      </div>

      {history.length === 0 ? (
        <div className="bg-[#182235] border border-white/10 rounded-xl p-10 text-center space-y-3">
          <HistoryIcon className="w-8 h-8 text-[#9CA3AF] mx-auto" />
          <h2 className="text-base font-semibold text-white">No history entries yet</h2>
          <p className="text-xs text-[#9CA3AF]">
            Your generated skins and AI edit snapshots will appear here automatically.
          </p>
          <button
            type="button"
            onClick={onGoToGenerator}
            className="px-4 py-2 bg-[#3B82F6] hover:bg-blue-500 text-white text-xs font-medium rounded-lg"
          >
            Go to Image to Skin
          </button>
        </div>
      ) : (
        <div className="bg-[#182235] border border-white/10 rounded-xl divide-y divide-white/10">
          {history.map((entry) => (
            <div
              key={entry.id}
              className="p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src={entry.pngDataUrl}
                  alt={entry.skinName}
                  className="w-12 h-12 rounded bg-[#111827] border border-white/10 pixelated shrink-0"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <span className="truncate">{entry.skinName}</span>
                    <span className="text-xs text-[#9CA3AF] font-normal">
                      · {entry.actionType === 'edit' ? 'AI Edit' : 'Generated'}
                    </span>
                  </div>
                  <p className="text-xs text-[#9CA3AF] truncate">{entry.prompt}</p>
                  <p className="text-[11px] font-mono-tabular text-[#9CA3AF]">
                    {new Date(entry.createdAtMs).toLocaleString()} ·{' '}
                    {entry.modelType === 'slim' ? 'Slim' : 'Classic'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onRestoreHistory(entry)}
                  className="px-3 py-1.5 text-xs font-medium bg-[#111827] hover:bg-white/5 border border-white/10 rounded-lg text-white flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadHistory(entry)}
                  aria-label={`Download ${entry.skinName} PNG`}
                  className="p-2 rounded-lg bg-[#3B82F6] hover:bg-blue-500 text-white"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteHistory(entry.id)}
                  aria-label={`Remove ${entry.skinName} from history`}
                  className="p-2 rounded-lg bg-[#111827] hover:bg-red-500/20 text-[#9CA3AF] hover:text-red-300 border border-white/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface SettingsViewProps {
  user: User | null;
  preferences: Omit<UserPreferences, 'ownerId'>;
  onSavePreferences: (next: Omit<UserPreferences, 'ownerId'>) => Promise<void>;
  onGoogleLogin: () => void;
  onConnectApi: () => void;
  onOpenAuth: () => void;
  onLogout: () => Promise<void>;
  saving: boolean;
  authLoading?: boolean;
  connectingApi?: boolean;
  savedNotice: string | null;
}

export function SettingsView({
  user,
  preferences,
  onSavePreferences,
  onGoogleLogin,
  onConnectApi,
  onOpenAuth,
  onLogout,
  saving,
  authLoading = false,
  connectingApi = false,
  savedNotice,
}: SettingsViewProps) {
  return (
    <div className="max-w-3xl mx-auto px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F9FAFB]">Settings</h1>
        <p className="text-xs text-[#9CA3AF] mt-1">
          Configure default skin generation behavior and manage your account.
        </p>
      </div>

      <section className="bg-[#182235] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#F9FAFB]">Account &amp; API Session</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              {user
                ? `Connected as ${user.displayName || user.email} (${
                    user.emailVerified ? 'Verified · API & Cloud Synced' : 'Email verification pending'
                  })`
                : 'Guest session — login with Google to auto-connect your API session and sync skins across devices.'}
            </p>
          </div>
          {user ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={connectingApi}
                onClick={onConnectApi}
                className="px-3.5 py-2 bg-[#3B82F6] hover:bg-blue-500 text-xs font-medium text-white rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {connectingApi ? 'Connecting...' : 'Connect API'}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="px-3.5 py-2 bg-[#111827] hover:bg-white/5 border border-white/10 text-xs font-medium text-white rounded-lg flex items-center gap-2 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={authLoading}
                onClick={onGoogleLogin}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-xs font-medium text-slate-900 rounded-lg transition-colors disabled:opacity-60"
              >
                {authLoading ? 'Connecting...' : 'Login with Google'}
              </button>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3.5 py-2 bg-[#111827] hover:bg-white/5 border border-white/10 text-xs font-medium text-white rounded-lg"
              >
                Email Sign In
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="bg-[#182235] border border-white/10 rounded-xl p-5 space-y-5">
        <h2 className="text-sm font-semibold text-[#F9FAFB]">Default Generation Preferences</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pref-model" className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
              Default Minecraft Model
            </label>
            <select
              id="pref-model"
              value={preferences.defaultModel}
              onChange={(e) =>
                onSavePreferences({
                  ...preferences,
                  defaultModel: e.target.value === 'slim' ? 'slim' : 'classic',
                })
              }
              className="w-full px-3 py-2 bg-[#111827] border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-[#3B82F6]"
            >
              <option value="classic">Classic / Steve (4px arms)</option>
              <option value="slim">Slim / Alex (3px arms)</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-style" className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
              Default Skin Style
            </label>
            <select
              id="pref-style"
              value={preferences.defaultStyle}
              onChange={(e) =>
                onSavePreferences({
                  ...preferences,
                  defaultStyle: e.target.value as SkinStyleType,
                })
              }
              className="w-full px-3 py-2 bg-[#111827] border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-[#3B82F6]"
            >
              <option value="original">Original Character</option>
              <option value="realistic">Realistic Pixel Art</option>
              <option value="anime">Anime</option>
              <option value="futuristic">Futuristic</option>
              <option value="robot">Robot</option>
              <option value="fantasy">Fantasy</option>
              <option value="custom">Custom</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="pref-detail" className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
            Default Pixel Detail Level ({preferences.defaultDetailLevel}/3)
          </label>
          <input
            id="pref-detail"
            type="range"
            min={1}
            max={3}
            value={preferences.defaultDetailLevel}
            onChange={(e) =>
              onSavePreferences({
                ...preferences,
                defaultDetailLevel: Number(e.target.value),
              })
            }
            className="w-full accent-[#3B82F6]"
          />
        </div>

        <label className="flex items-center justify-between p-3 rounded-lg bg-[#111827] border border-white/10 cursor-pointer">
          <div>
            <span className="block text-xs font-medium text-white">
              Auto-remove studio backgrounds on upload
            </span>
            <span className="block text-[11px] text-[#9CA3AF]">
              Clears uniform corner backdrops before sending images to AI analysis
            </span>
          </div>
          <input
            type="checkbox"
            checked={preferences.autoRemoveBg}
            onChange={(e) =>
              onSavePreferences({
                ...preferences,
                autoRemoveBg: e.target.checked,
              })
            }
            className="w-4 h-4 accent-[#3B82F6]"
          />
        </label>

        {(saving || savedNotice) && (
          <p className="text-xs text-[#3B82F6]">{saving ? 'Saving preferences...' : savedNotice}</p>
        )}
      </section>
    </div>
  );
}
