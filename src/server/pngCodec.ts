import { PNG } from 'pngjs';
import { SKIN_HEIGHT, SKIN_WIDTH } from '../shared/minecraftSkin.ts';

export function encodeRgbaToPngDataUrl(
  rgba: Uint8ClampedArray,
  width = SKIN_WIDTH,
  height = SKIN_HEIGHT
): string {
  const png = new PNG({ width, height });
  Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength).copy(png.data);
  const buffer = PNG.sync.write(png, { colorType: 6 });
  return `data:image/png;base64,${buffer.toString('base64')}`;
}

export function decodePngDataUrlToRgba(dataUrl: string): {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
} {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Invalid PNG data URL format.');
  }
  const buffer = Buffer.from(match[1], 'base64');
  const png = PNG.sync.read(buffer);
  return {
    rgba: new Uint8ClampedArray(png.data),
    width: png.width,
    height: png.height,
  };
}
