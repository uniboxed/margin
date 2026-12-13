import { contrast, hexToRgb, over, rgbToHex } from './color.ts';

// Soften the controls on very light and dark sites, keeping at least 4.5:1
// even on a middle grey. Compare the actual rounded bytes we will paint.
export function toolbarInk(color: string) {
  const bg = hexToRgb(color);
  if (!bg) return null;
  const black = { r: 0, g: 0, b: 0 }, white = { r: 1, g: 1, b: 1 };
  const ink = contrast(bg, black) > contrast(bg, white) ? black : white;
  for (let i = 72; i < 100; i += 4) {
    const softened = rgbToHex(over(ink, i / 100, bg));
    if (contrast(bg, hexToRgb(softened)!) >= 4.5) return softened;
  }
  return rgbToHex(ink);
}

// Reports can arrive before the matching tab state. Keep them in this
// window only. A colour change never needs a layout or a full UI render.
export function createToolbarTints() {
  const tabs = new Map<number, { url: string, color: string }>();
  const listeners = new Set<(id: number) => void>();
  return {
    get(id: number, url: string) {
      const entry = tabs.get(id);
      return entry?.url === url ? entry.color : null;
    },
    receive({ tabId, url, color }: { tabId: number, url: string, color: string | null }) {
      if (!Number.isSafeInteger(tabId) || typeof url !== 'string' || url.length > 8192 || !/^https?:\/\//i.test(url)
        || (color !== null && color !== '' && !hexToRgb(color))) return;
      const old = tabs.get(tabId);
      if (old?.url === url && old.color === color) return;
      if (!color && old?.url !== url) return;
      tabs.delete(tabId);
      if (color) {
        if (tabs.size >= 128) tabs.delete(tabs.keys().next().value!);
        tabs.set(tabId, { url, color });
      }
      for (const listener of listeners) listener(tabId);
    },
    onChange(listener: (id: number) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
