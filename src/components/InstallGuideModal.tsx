import { useEffect } from 'react';
import { X, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { MinecraftModelType, SkinValidationResult } from '../shared/minecraftSkin';

interface InstallGuideModalProps {
  open: boolean;
  onClose: () => void;
  onDownload: () => void;
  modelType: MinecraftModelType;
  validation: SkinValidationResult;
  skinName: string;
}

export function InstallGuideModal({
  open,
  onClose,
  onDownload,
  modelType,
  validation,
  skinName,
}: InstallGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
    >
      <div className="w-full max-w-xl bg-[#182235] border border-white/10 rounded-xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 id="install-modal-title" className="text-lg font-semibold text-[#F9FAFB]">
              Export & Install Minecraft Skin
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              {skinName} · {modelType === 'slim' ? 'Slim (Alex, 3px arms)' : 'Classic (Steve, 4px arms)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close installation guide"
            className="p-2 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-lg bg-[#111827] border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-medium text-white">
              {validation.valid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400" />
              )}
              <span>
                {validation.valid
                  ? 'UV Validation Passed — Java & Bedrock Ready'
                  : 'UV Validation Needs Attention'}
              </span>
            </span>
            <span className="font-mono-tabular text-[#9CA3AF]">
              {validation.width}×{validation.height} PNG
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] text-[#9CA3AF] font-mono-tabular">
            <div>Base opaque: {validation.stats.baseOpaquePercent}%</div>
            <div>Overlay active: {validation.stats.overlayUsedPercent}%</div>
            <div>Clean UV margin: {validation.stats.unusedCleanPercent}%</div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-lg bg-[#111827] border border-white/10 space-y-2">
            <h3 className="font-semibold text-white text-sm">Minecraft: Java Edition</h3>
            <ol className="list-decimal list-inside space-y-1.5 text-[#9CA3AF] leading-relaxed">
              <li>Download the 64×64 PNG skin file.</li>
              <li>Open the Minecraft Launcher and select the Skins tab.</li>
              <li>Click New Skin and choose {modelType === 'slim' ? 'Slim (Alex)' : 'Classic (Steve)'}.</li>
              <li>Browse for the downloaded PNG and click Save & Use.</li>
            </ol>
          </div>

          <div className="p-4 rounded-lg bg-[#111827] border border-white/10 space-y-2">
            <h3 className="font-semibold text-white text-sm">Minecraft: Bedrock Edition</h3>
            <ol className="list-decimal list-inside space-y-1.5 text-[#9CA3AF] leading-relaxed">
              <li>Download the 64×64 PNG to your device.</li>
              <li>Launch Minecraft and open Dressing Room.</li>
              <li>Select Classic Skins → Owned → Choose New Skin.</li>
              <li>Pick the PNG file and select the {modelType === 'slim' ? '3px Slim' : '4px Classic'} arm type.</li>
            </ol>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-[#9CA3AF] hover:text-white rounded-lg"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!validation.valid}
            onClick={() => {
              onDownload();
              onClose();
            }}
            className="px-4 py-2 text-sm font-medium bg-[#3B82F6] hover:bg-blue-500 text-white rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Download 64×64 PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
}
