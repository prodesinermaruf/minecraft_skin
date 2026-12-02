import { useEffect, useState } from 'react';
import { Crop, Eraser, Check, X } from 'lucide-react';
import { processUploadedImage, type CropRegion } from '../utils/canvasPng';

interface ImageCropModalProps {
  open: boolean;
  sourceDataUrl: string;
  initialCrop: CropRegion;
  initialRemoveBg: boolean;
  onClose: () => void;
  onApply: (result: {
    processedDataUrl: string;
    crop: CropRegion;
    removeBg: boolean;
    width: number;
    height: number;
  }) => void;
}

export function ImageCropModal({
  open,
  sourceDataUrl,
  initialCrop,
  initialRemoveBg,
  onClose,
  onApply,
}: ImageCropModalProps) {
  const [crop, setCrop] = useState<CropRegion>(initialCrop);
  const [removeBg, setRemoveBg] = useState(initialRemoveBg);
  const [previewUrl, setPreviewUrl] = useState(sourceDataUrl);
  const [previewDims, setPreviewDims] = useState({ width: 0, height: 0 });
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCrop(initialCrop);
    setRemoveBg(initialRemoveBg);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, initialCrop, initialRemoveBg, onClose]);

  useEffect(() => {
    if (!open || !sourceDataUrl) return;
    let cancelled = false;
    setProcessing(true);
    processUploadedImage(sourceDataUrl, crop, removeBg)
      .then((res) => {
        if (!cancelled) {
          setPreviewUrl(res.dataUrl);
          setPreviewDims({ width: res.width, height: res.height });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setProcessing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, sourceDataUrl, crop, removeBg]);

  if (!open) return null;

  const setPreset = (preset: 'full' | 'center' | 'upper') => {
    if (preset === 'full') setCrop({ xPct: 0, yPct: 0, wPct: 100, hPct: 100 });
    if (preset === 'center') setCrop({ xPct: 15, yPct: 10, wPct: 70, hPct: 80 });
    if (preset === 'upper') setCrop({ xPct: 15, yPct: 0, wPct: 70, hPct: 65 });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-modal-title"
    >
      <div className="w-full max-w-2xl bg-[#182235] border border-white/10 rounded-xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Crop className="w-5 h-5 text-[#3B82F6]" />
            <h2 id="crop-modal-title" className="text-lg font-semibold text-[#F9FAFB]">
              Crop & Isolate Character
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close crop dialog"
            className="p-2 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          <div className="bg-[#111827] border border-white/10 rounded-lg p-3 flex flex-col items-center justify-center min-h-[260px]">
            <img
              src={previewUrl}
              alt="Cropped character preview"
              referrerPolicy="no-referrer"
              className="max-h-[240px] w-auto object-contain rounded"
            />
            <p className="mt-2 text-xs font-mono-tabular text-[#9CA3AF]">
              {processing
                ? 'Processing...'
                : `${previewDims.width} × ${previewDims.height} px`}
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <span className="block text-xs font-medium text-[#9CA3AF] mb-2">Quick framing</span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setPreset('full')}
                  className="px-3 py-2 text-xs font-medium rounded-lg bg-[#111827] border border-white/10 hover:border-[#3B82F6] text-white whitespace-nowrap"
                >
                  Full Image
                </button>
                <button
                  type="button"
                  onClick={() => setPreset('center')}
                  className="px-3 py-2 text-xs font-medium rounded-lg bg-[#111827] border border-white/10 hover:border-[#3B82F6] text-white whitespace-nowrap"
                >
                  Center Fit
                </button>
                <button
                  type="button"
                  onClick={() => setPreset('upper')}
                  className="px-3 py-2 text-xs font-medium rounded-lg bg-[#111827] border border-white/10 hover:border-[#3B82F6] text-white whitespace-nowrap"
                >
                  Upper Body
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="block text-xs text-[#9CA3AF]">
                Horizontal offset ({crop.xPct}%)
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={crop.xPct}
                  onChange={(e) => {
                    const xPct = Number(e.target.value);
                    setCrop((prev) => ({ ...prev, xPct, wPct: Math.min(prev.wPct, 100 - xPct) }));
                  }}
                  className="w-full mt-1 accent-[#3B82F6]"
                />
              </label>

              <label className="block text-xs text-[#9CA3AF]">
                Vertical offset ({crop.yPct}%)
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={crop.yPct}
                  onChange={(e) => {
                    const yPct = Number(e.target.value);
                    setCrop((prev) => ({ ...prev, yPct, hPct: Math.min(prev.hPct, 100 - yPct) }));
                  }}
                  className="w-full mt-1 accent-[#3B82F6]"
                />
              </label>

              <label className="block text-xs text-[#9CA3AF]">
                Crop width ({crop.wPct}%)
                <input
                  type="range"
                  min={25}
                  max={100 - crop.xPct}
                  value={crop.wPct}
                  onChange={(e) => setCrop((prev) => ({ ...prev, wPct: Number(e.target.value) }))}
                  className="w-full mt-1 accent-[#3B82F6]"
                />
              </label>

              <label className="block text-xs text-[#9CA3AF]">
                Crop height ({crop.hPct}%)
                <input
                  type="range"
                  min={25}
                  max={100 - crop.yPct}
                  value={crop.hPct}
                  onChange={(e) => setCrop((prev) => ({ ...prev, hPct: Number(e.target.value) }))}
                  className="w-full mt-1 accent-[#3B82F6]"
                />
              </label>
            </div>

            <label className="flex items-center justify-between p-3 rounded-lg bg-[#111827] border border-white/10 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Eraser className="w-4 h-4 text-[#3B82F6]" />
                <div>
                  <span className="block text-xs font-medium text-white">Remove backdrop</span>
                  <span className="block text-[11px] text-[#9CA3AF]">
                    Isolates character from solid studio backgrounds
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={removeBg}
                onChange={(e) => setRemoveBg(e.target.checked)}
                className="w-4 h-4 accent-[#3B82F6]"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-[#9CA3AF] hover:text-white rounded-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={() =>
              onApply({
                processedDataUrl: previewUrl,
                crop,
                removeBg,
                width: previewDims.width,
                height: previewDims.height,
              })
            }
            className="px-4 py-2 text-sm font-medium bg-[#3B82F6] hover:bg-blue-500 text-white rounded-lg flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            <span>Apply framing</span>
          </button>
        </div>
      </div>
    </div>
  );
}
