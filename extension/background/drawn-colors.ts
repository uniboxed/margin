// A page's toolbar colour as it's drawn (Safari 27.3's Adaptive Dark Mode, 2026-12-25): with it on, Safari paints a light
// page dark and tells no one, the page's own styles still say its light colour (webkit.org/blog/18541), and the bar was
// left light over a dark page. So where it could be at work (the page says so: the Mac dark, its colour a light one), the
// copy looks at that spot in its own picture of the tab (`captureVisibleTab`, as for the app's pictures; nothing of the
// screen's), once for each site and colour, twice at most: a page is painted dark a moment after it comes. What it saw is
// kept in memory only, looked at again after a while (the person may switch it on or off, or for one site).
// Seen at work once, that alone is kept (`remember`: yes or no, no site, no colour), and from then on a page's colour is
// told as Safari will paint it from its first word on (`paintedDark`), put right by the look if the site is left out.
// A page whose corner is a picture or a gradient has no colour to say at all (`pictured`): that is looked at too, light or
// dark, and told once it's seen.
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
  /** Whether Safari's dark mode for light pages was at work when last seen; null: never seen. */
  remembered?: () => Promise<boolean | null>,
  remember?: (on: boolean) => void,
  now?: () => number,
  wait?: (ms: number) => Promise<unknown>,
};

const spotOf = (v: unknown): Spot | null => (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && n >= 0 && n < 1) ? v as Spot : null);
const siteOf = (url: string) => { try { return new URL(url).origin; } catch { return ''; } };
const hex = (rgb: number[]) => '#' + rgb.map((n) => n.toString(16).padStart(2, '0')).join('');
const parts = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** Another colour, not the picture's own small differences. */
const differs = (a: string, b: string) => { const x = parts(a), y = parts(b); return x.some((n, i) => Math.abs(n - y[i]) > 10); };

/** A light colour as Safari's dark mode for light pages paints it (measured on 27.3 with 57 colours, within 10 of each
 *  part): its lightness turned round, white to #1f1f1f, its hue kept. Null: one it leaves, or that isn't known well (a
 *  strong colour, or one no lighter than #a5a5a5). */
export function paintedDark(color: string): string | null {
  const c = parts(color), most = Math.max(...c), least = Math.min(...c);
  if (most + least < 330 || most - least > 64) return null;
  return hex(c.map((v) => Math.round(Math.max(0, 31 + 0.871 * (255 - most - least + v)))));
}

export function createDrawnColors<T extends Tab>({ push, tab: tabNow, capture, read, remembered, remember, now = Date.now, wait = (ms) => new Promise((r) => { setTimeout(r, ms); }) }: DrawnDeps<T>) {
  const seen = new Map<string, { drawn: string, at: number }>(); // site and colour → as drawn there
  const byColor = new Map<string, string>(); // a colour painted dark somewhere → as what: the first guess elsewhere
  const looking = new Map<number, object>(); // a tab's newest look
  let on: boolean | null = null, misses = 0; // at work, as last seen; pages in a row left as they are since
  const ready = Promise.resolve(remembered?.()).then((was) => { on ??= was ?? null; }, () => {});
  function learn(dark: boolean) {
    misses = dark ? 0 : misses + 1;
    // (One page left as it is may be a site the person left out.)
    const is = dark ? true : misses < 3 && on ? true : false;
    if (is === on) return;
    if (on && !is) byColor.clear();
    on = is;
    remember?.(is);
  }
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
      learn(drawn !== color);
      if (drawn !== color) keep(byColor, color, drawn);
      const right = drawn === color ? own : drawn;
      if (right !== told && (!right || !told || differs(right, told)) && await still() != null) push(tab, url, right);
    } finally {
      if (looking.get(id) === mine) looking.delete(id);
    }
  }
  // (Drawn late, or over a while: told at each look that sees another colour.)
  async function picture(tab: T, url: string, spot: Spot, key: string, told: string | null) {
    const id = tab.id!, mine = {};
    looking.set(id, mine);
    const still = async () => {
      const t = looking.get(id) === mine ? await tabNow(id).catch(() => null) : null;
      return !!t && looking.get(id) === mine && t.active === true && t.url === url && t.windowId != null ? t.windowId : null;
    };
    try {
      for (const ms of LOOKS_AFTER_MS) {
        await wait(ms);
        const windowId = await still(), shot = windowId == null ? null : await capture(windowId).catch(() => null);
        const drawn = shot && await still() === windowId ? await read(shot, spot).catch(() => null) : null;
        if (looking.get(id) !== mine) return;
        if (!drawn || !PAGE_COLOR.test(drawn)) continue;
        keep(seen, key, { drawn, at: now() });
        if (!told || differs(drawn, told)) { push(tab, url, drawn); told = drawn; }
      }
      // (Never seen: none, as before.)
      if (!told && await still() != null) push(tab, url, null);
    } finally {
      if (looking.get(id) === mine) looking.delete(id);
    }
  }
  return {
    /** Whether it was at work is known (an extension just started reads it first). */
    ready,
    /** A page's word of its colour, told on as it's drawn (none of its own, null: only when it's painted dark). `spot`:
     * where to look, given only where it may be drawn dark, or is a picture (`pictured`: no word of a colour till it's seen). */
    said(tab: T, url: unknown, color: unknown, spot?: unknown, pictured?: unknown): boolean {
      const at = spotOf(spot);
      if (!at || typeof url !== 'string' || (color !== null && (typeof color !== 'string' || !PAGE_COLOR.test(color))) || tab.id == null || tab.incognito) {
        if (tab.id != null) looking.delete(tab.id);
        return push(tab, url as string, color as string | null);
      }
      if (pictured === true && color === null) {
        const key = `${url.split('#')[0]}\n`, known = seen.get(key);
        looking.delete(tab.id); // (An older word's look ends here.)
        if (known && !push(tab, url, known.drawn)) return false;
        if (!known || now() - known.at > LOOK_AGAIN_MS) void picture(tab, url, at, key, known?.drawn ?? null);
        return true;
      }
      const is = color ?? CANVAS, key = `${siteOf(url)}\n${is}`, known = seen.get(key);
      const guess = known?.drawn ?? (on ? byColor.get(is) ?? paintedDark(is) : null) ?? is, told = guess === is ? color : guess;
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
    return a === 255 ? hex([r, g, b]) : null;
  } finally {
    bitmap.close();
  }
}
