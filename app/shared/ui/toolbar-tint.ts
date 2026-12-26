import { contrast, hexToRgb, over, rgbToHex } from './color.ts';

// The bar's ink, Arc's: black at 60% on a light bar, white at 85% on a dark one, whichever of the two reads better there.
// `strong` (the Mac's Increase Contrast): as much more of it as 4.5:1 takes.
const BLACK = { r: 0, g: 0, b: 0 }, WHITE = { r: 1, g: 1, b: 1 };
export function toolbarInk(color: string, strong = false) {
  const bg = hexToRgb(color);
  if (!bg) return null;
  const at = (ink: typeof BLACK, share: number) => rgbToHex(over(ink, share / 100, bg));
  const reads = (hex: string) => contrast(bg, hexToRgb(hex)!);
  if (!strong) {
    const dark = at(BLACK, 60), light = at(WHITE, 85);
    return reads(dark) > reads(light) ? dark : light;
  }
  const ink = contrast(bg, BLACK) > contrast(bg, WHITE) ? BLACK : WHITE;
  // (The rounded bytes that are painted, compared.)
  for (let i = ink === BLACK ? 60 : 85; i < 100; i += 4) if (reads(at(ink, i)) >= 4.5) return at(ink, i);
  return rgbToHex(ink);
}

// Reports can arrive before the matching tab state. Keep them in this
// window only. A colour change never needs a layout or a full UI render.
export function createToolbarTints() {
  const pages = new Map<string, { tabId: number, url: string, color: string | null }>();
  const listeners = new Set<(id: number, url: string) => void>();
  return {
    get(id: number, url: string, loading = false) {
      const entry = pages.get(id + '\n' + url);
      if (entry) return entry.color;
      // Keep a site's existing header through a same-tab navigation only
      // while loading. A different origin always starts with the theme.
      if (loading && /^https?:\/\//i.test(url)) {
        let last;
        for (const page of pages.values()) if (page.tabId === id) last = page;
        if (last?.color) {
          try { if (new URL(last.url).origin === new URL(url).origin) return last.color; } catch {}
        }
      }
      return null;
    },
    /** That page has said its colour, or that it has none. */
    said: (id: number, url: string) => pages.has(id + '\n' + url),
    receive({ tabId, url, color }: { tabId: number, url: string, color: string | null }) {
      if (!Number.isSafeInteger(tabId) || typeof url !== 'string' || url.length > 8192 || !/^https?:\/\//i.test(url)
        || (color !== null && color !== '' && !hexToRgb(color))) return;
      const key = tabId + '\n' + url;
      const old = pages.get(key);
      // An explicit clear also ends any provisional loading colour. Keep
      // it keyed by URL so a late message can't clear the next document.
      pages.delete(key);
      if (pages.size >= 128) pages.delete(pages.keys().next().value!);
      pages.set(key, { tabId, url, color: color || null });
      if (old?.color !== (color || null)) for (const listener of listeners) listener(tabId, url);
    },
    onChange(listener: (id: number, url: string) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
