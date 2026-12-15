import { app, nativeImage, type NativeImage } from 'electron';
import { mainWindow } from './window.ts';

let dot: NativeImage | undefined;

/** A red dot for the Windows taskbar, drawn here so the app ships no extra images. */
function redDot() {
  if (dot) return dot;
  const size = 32;
  const pixels = Buffer.alloc(size * size * 4);
  const centre = (size - 1) / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(x - centre, y - centre);
      const alpha = Math.max(0, Math.min(1, size / 2 - distance));
      const offset = (y * size + x) * 4;
      // BGRA, premultiplied.
      pixels[offset] = Math.round(0x30 * alpha);
      pixels[offset + 1] = Math.round(0x30 * alpha);
      pixels[offset + 2] = Math.round(0xe5 * alpha);
      pixels[offset + 3] = Math.round(0xff * alpha);
    }
  dot = nativeImage.createFromBitmap(pixels, { width: size, height: size });
  return dot;
}

export function setBadge(count: number) {
  const unread = Math.max(0, Math.floor(count));
  if (process.platform === 'win32') {
    mainWindow()?.setOverlayIcon(
      unread > 0 ? redDot() : null,
      unread > 0 ? `${unread} unread` : '',
    );
    return;
  }
  app.setBadgeCount(unread);
}
