// A page's toolbar colour as it's drawn (Safari 27.3's Adaptive Dark Mode, 2026-12-25): with it on, Safari paints a light
// page dark and tells no one, the page's own styles still say its light colour (webkit.org/blog/18541), and the bar was
// left light over a dark page. So where it could be at work (the page says so: the Mac dark, its colour a light one), the
// copy looks at that spot in its own picture of the tab (`captureVisibleTab`, as for the app's pictures; nothing of the
// screen's), once for each site and colour, twice at most: a page is painted dark a moment after it comes. What it saw is
// kept in memory only, looked at again after a while (the person may switch it on or off, or for one site).
import { PAGE_COLOR } from './hosted.ts';

export const LOOKS_AFTER_MS = [250, 1000];
export const LOOK_AGAIN_MS = 10 * 60_000;
const KEPT = 300;
const CANVAS = '#ffffff'; // a page with no colour of its own, in light colours
type Tab = { id?: number, windowId?: number, url?: string, active?: boolean, incognito?: boolean };
type Spot = [number, number];
export type DrawnDeps<T extends Tab> = {
  push: (tab: T, url: string, color: string | null) => boolean,
  tab: (id: number) => Promise<Tab | null>,
  capture: (windowId: number) => Promise<string | null>,
  /** The colour at a spot (parts of its width and height) of a picture. */
  read: (picture: string, spot: Spot) => Promise<string | null>,
  now?: () => number,
  wait?: (ms: number) => Promise<unknown>,
};

const spotOf = (v: unknown): Spot | null => (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && n >= 0 && n < 1) ? v as Spot : null);
const siteOf = (url: string) => { try { return new URL(url).origin; } catch { return ''; } };
const parts = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** Another colour, not the picture's own small differences. */
const differs = (a: string, b: string) => { const x = parts(a), y = parts(b); return x.some((n, i) => Math.abs(n - y[i]) > 10); };

export function createDrawnColors<T extends Tab>({ push, tab: tabNow, capture, read, now = Date.now, wait = (ms) => new Promise((r) => { setTimeout(r, ms); }) }: DrawnDeps<T>) {
  const seen = new Map<string, { drawn: string, at: number }>(); // site and colour → as drawn there
  const byColor = new Map<string, string>(); // a colour painted dark somewhere → as what: the first guess elsewhere
  const looking = new Map<number, object>(); // a tab's newest look
  const keep = <V>(map: Map<string, V>, key: string, value: V) => {
    map.delete(key);
    map.set(key, value);
    if (map.size > KEPT) map.delete(map.keys().next().value!);
  };
  async function look(tab: T, url: string, own: string | null, spot: Spot, key: string, told: string | null) {
    const color = own ?? CANVAS;
    const id = tab.id!, mine = {};
    looking.set(id, mine);
    const still = async () => {
      const t = looking.get(id) === mine ? await tabNow(id).catch(() => null) : null;
      return !!t && looking.get(id) === mine && t.active === true && t.url === url && t.windowId != null ? t.windowId : null;
    };
    try {
      let drawn: string | null = null;
      for (const ms of LOOKS_AFTER_MS) {
        await wait(ms);
        const windowId = await still();
        if (windowId == null) return;
        const picture = await capture(windowId).catch(() => null);
        // (Another tab or page in front by now: its picture says nothing of this one.)
        if (!picture || await still() !== windowId) return;
        drawn = await read(picture, spot).catch(() => null);
        if (!drawn || !PAGE_COLOR.test(drawn)) return;
        if (differs(drawn, color)) break;
        drawn = color;
      }
      if (!drawn) return;
      keep(seen, key, { drawn, at: now() });
      if (drawn !== color) keep(byColor, color, drawn); else byColor.delete(color);
      const right = drawn === color ? own : drawn;
      if (right !== told && await still() != null) push(tab, url, right);
    } finally {
      if (looking.get(id) === mine) looking.delete(id);
    }
  }
  return {
    /** A page's word of its colour, told on as it's drawn (none of its own, null: only when it's painted dark). `spot`:
     * where to look, given only where it may be drawn dark. */
    said(tab: T, url: unknown, color: unknown, spot?: unknown): boolean {
      const at = spotOf(spot);
      if (!at || typeof url !== 'string' || (color !== null && (typeof color !== 'string' || !PAGE_COLOR.test(color))) || tab.id == null || tab.incognito) {
        if (tab.id != null) looking.delete(tab.id);
        return push(tab, url as string, color as string | null);
      }
      const is = color ?? CANVAS, key = `${siteOf(url)}\n${is}`, known = seen.get(key);
      const guess = known?.drawn ?? byColor.get(is) ?? is, told = guess === is ? color : guess;
      if (!push(tab, url, told)) return false;
      if (!known || now() - known.at > LOOK_AGAIN_MS) void look(tab, url, color, at, key, told);
      return true;
    },
    /** A page's own colour as it's drawn there, when it's known to be another. */
    drawn: (url: string, color: string) => seen.get(`${siteOf(url)}\n${color}`)?.drawn ?? color,
  };
}

/** The colour at a spot of a picture, a few of its dots taken together. */
export async function colorAt(picture: string, [x, y]: Spot): Promise<string | null> {
  if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') return null;
  const bitmap = await createImageBitmap(await (await fetch(picture)).blob());
  try {
    const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(bitmap, Math.min(bitmap.width - 3, Math.floor(x * bitmap.width)), Math.min(bitmap.height - 3, Math.floor(y * bitmap.height)), 2, 2, 0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return a === 255 ? '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('') : null;
  } finally {
    bitmap.close();
  }
}
