import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Paintbrush, Eraser, Pipette, Grid } from 'lucide-react';
import {
  getAllUvMasks,
  getSkinUvParts,
  parseHexColor,
  sanitizeSkinRgba,
  SKIN_HEIGHT,
  SKIN_WIDTH,
  type MinecraftModelType,
} from '../shared/minecraftSkin';
import { pngDataUrlToRgba, rgbaToPngDataUrl } from '../utils/canvasPng';

interface SkinTextureEditor2DProps {
  pngDataUrl: string;
  modelType: MinecraftModelType;
  palette: string[];
  onChangePng: (nextPngDataUrl: string) => void;
}

type ToolMode = 'brush' | 'eraser' | 'eyedropper';

export function SkinTextureEditor2D({
  pngDataUrl,
  modelType,
  palette,
  onChangePng,
}: SkinTextureEditor2DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rgbaRef = useRef<Uint8ClampedArray | null>(null);
  const [tool, setTool] = useState<ToolMode>('brush');
  const [activeColor, setActiveColor] = useState('#3B82F6');
  const [showUvGuides, setShowUvGuides] = useState(true);
  const [hoverPixel, setHoverPixel] = useState<{ x: number; y: number; region: string } | null>(null);
  const isDrawingRef = useRef(false);

  const renderCanvas = () => {
    const canvas = canvasRef.current;
    const rgba = rgbaRef.current;
    if (!canvas || !rgba) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scale = 6; // 64 * 6 = 384px crisp editor
    ctx.clearRect(0, 0, SKIN_WIDTH * scale, SKIN_HEIGHT * scale);

    // Subtle checkerboard background for transparent UV regions
    for (let y = 0; y < SKIN_HEIGHT; y++) {
      for (let x = 0; x < SKIN_WIDTH; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#111827' : '#161f30';
        ctx.fillRect(x * scale, y * scale, scale, scale);
        const idx = (y * SKIN_WIDTH + x) * 4;
        const a = rgba[idx + 3];
        if (a > 0) {
          ctx.fillStyle = `rgba(${rgba[idx]},${rgba[idx + 1]},${rgba[idx + 2]},${a / 255})`;
          ctx.fillRect(x * scale, y * scale, scale, scale);
        }
      }
    }

    if (showUvGuides) {
      const parts = getSkinUvParts(modelType);
      ctx.lineWidth = 1;
      for (const part of parts) {
        ctx.strokeStyle = part.isOverlay ? 'rgba(59,130,246,0.5)' : 'rgba(249,250,251,0.28)';
        for (const face of Object.values(part.faces)) {
          ctx.strokeRect(
            face.x * scale + 0.5,
            face.y * scale + 0.5,
            face.w * scale - 1,
            face.h * scale - 1
          );
        }
      }
    }
  };

  useEffect(() => {
    let active = true;
    pngDataUrlToRgba(pngDataUrl)
      .then((rgba) => {
        if (!active) return;
        rgbaRef.current = rgba;
        renderCanvas();
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pngDataUrl, modelType, showUvGuides]);

  const getCoords = (e: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * SKIN_WIDTH);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * SKIN_HEIGHT);
    if (x < 0 || x >= SKIN_WIDTH || y < 0 || y >= SKIN_HEIGHT) return null;
    return { x, y };
  };

  const describeRegion = (x: number, y: number): string => {
    const parts = getSkinUvParts(modelType);
    for (const part of parts) {
      for (const [faceName, rect] of Object.entries(part.faces)) {
        if (x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h) {
          return `${part.label} · ${faceName}`;
        }
      }
    }
    return 'Unused UV region';
  };

  const paintAt = (x: number, y: number, commit: boolean) => {
    const rgba = rgbaRef.current;
    if (!rgba) return;
    const idx = (y * SKIN_WIDTH + x) * 4;

    if (tool === 'eyedropper') {
      if (rgba[idx + 3] > 0) {
        const hex =
          '#' +
          [rgba[idx], rgba[idx + 1], rgba[idx + 2]]
            .map((v) => v.toString(16).padStart(2, '0'))
            .join('')
            .toUpperCase();
        setActiveColor(hex);
        setTool('brush');
      }
      return;
    }

    const { baseMask, overlayMask } = getAllUvMasks(modelType);
    const pIdx = y * SKIN_WIDTH + x;
    if (baseMask[pIdx] === 0 && overlayMask[pIdx] === 0) return;

    if (tool === 'eraser') {
      // Only overlay pixels can be erased to transparent; base stays opaque
      if (overlayMask[pIdx] === 1) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    } else {
      const [r, g, b] = parseHexColor(activeColor);
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }

    renderCanvas();
    if (commit) {
      const sanitized = sanitizeSkinRgba(rgba, modelType);
      rgbaRef.current = sanitized;
      onChangePng(rgbaToPngDataUrl(sanitized));
    }
  };

  const swatches = (palette.length > 0
    ? palette.slice(0, 12)
    : ['#F1C27D', '#2B2B38', '#3B82F6', '#FFFFFF', '#1E293B', '#F59E0B', '#EF4444', '#10B981']
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-[#111827] p-1 rounded-lg border border-white/10">
          <button
            type="button"
            onClick={() => setTool('brush')}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
              tool === 'brush' ? 'bg-[#3B82F6] text-white' : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            <Paintbrush className="w-3.5 h-3.5" />
            <span>Paint</span>
          </button>
          <button
            type="button"
            onClick={() => setTool('eraser')}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
              tool === 'eraser' ? 'bg-[#3B82F6] text-white' : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Erase Overlay</span>
          </button>
          <button
            type="button"
            onClick={() => setTool('eyedropper')}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
              tool === 'eyedropper' ? 'bg-[#3B82F6] text-white' : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            <Pipette className="w-3.5 h-3.5" />
            <span>Pick</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowUvGuides((v) => !v)}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors ${
            showUvGuides
              ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-[#F9FAFB]'
              : 'bg-[#111827] border-white/10 text-[#9CA3AF]'
          }`}
        >
          <Grid className="w-3.5 h-3.5" />
          <span>UV Grid</span>
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <label className="flex items-center gap-2 text-xs text-[#9CA3AF]">
          <input
            type="color"
            value={activeColor}
            onChange={(e) => setActiveColor(e.target.value.toUpperCase())}
            aria-label="Pick custom pixel color"
            className="w-7 h-7 rounded bg-transparent border border-white/15 cursor-pointer"
          />
          <span className="font-mono-tabular text-white">{activeColor}</span>
        </label>
        <div className="flex items-center gap-1 flex-wrap">
          {swatches.map((hex, i) => (
            <button
              key={`${hex}-${i}`}
              type="button"
              onClick={() => {
                setActiveColor(hex);
                setTool('brush');
              }}
              aria-label={`Select palette color ${hex}`}
              style={{ backgroundColor: hex }}
              className={`w-5 h-5 rounded border transition-transform ${
                activeColor.toUpperCase() === hex.toUpperCase()
                  ? 'border-white scale-110'
                  : 'border-white/20 hover:scale-105'
              }`}
            />
          ))}
        </div>
      </div>

      <div className="bg-[#111827] border border-white/10 rounded-lg p-2 flex flex-col items-center">
        <canvas
          ref={canvasRef}
          width={384}
          height={384}
          data-testid="skin-2d-editor-canvas"
          onMouseDown={(e) => {
            const pt = getCoords(e);
            if (!pt) return;
            isDrawingRef.current = true;
            paintAt(pt.x, pt.y, false);
          }}
          onMouseMove={(e) => {
            const pt = getCoords(e);
            if (!pt) {
              setHoverPixel(null);
              return;
            }
            setHoverPixel({ x: pt.x, y: pt.y, region: describeRegion(pt.x, pt.y) });
            if (isDrawingRef.current && tool !== 'eyedropper') {
              paintAt(pt.x, pt.y, false);
            }
          }}
          onMouseUp={() => {
            if (isDrawingRef.current && rgbaRef.current) {
              isDrawingRef.current = false;
              const sanitized = sanitizeSkinRgba(rgbaRef.current, modelType);
              rgbaRef.current = sanitized;
              onChangePng(rgbaToPngDataUrl(sanitized));
            }
          }}
          onMouseLeave={() => {
            setHoverPixel(null);
            if (isDrawingRef.current && rgbaRef.current) {
              isDrawingRef.current = false;
              const sanitized = sanitizeSkinRgba(rgbaRef.current, modelType);
              rgbaRef.current = sanitized;
              onChangePng(rgbaToPngDataUrl(sanitized));
            }
          }}
          className="w-full max-w-[384px] aspect-square pixelated cursor-crosshair rounded"
        />
        <div className="w-full flex items-center justify-between text-[11px] text-[#9CA3AF] mt-2 px-1">
          <span className="truncate">
            {hoverPixel ? hoverPixel.region : 'Hover texture to inspect UV region'}
          </span>
          <span className="font-mono-tabular shrink-0">
            {hoverPixel ? `(${hoverPixel.x}, ${hoverPixel.y})` : '64×64 PNG'}
          </span>
        </div>
      </div>
    </div>
  );
}
