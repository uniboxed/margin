// A page's background colour, for Margin.app's quiet loader (issue #43; docs/PROTOCOL.md `hostShow`'s `color`): when
// Safari is a moment late bringing this page's tab to the front, Margin.app covers its place with this colour instead
// of its loader, so a short wait looks like the page coming in, not a loader's flash.
//
// What's read: the colour the page's canvas is painted with, as CSS paints it: the root element's background, else the
// body's (the canvas takes the body's when the root has none), else the browser's own canvas, white in a light page.
// Only an opaque colour is said: a background image or gradient, a see-through colour, or a page in dark colours with
// no colour of its own (its canvas the browser's dark one, which isn't readable from here) say nothing: Margin draws the
// theme's own colour then. Read only, from the computed style: nothing is added to the page.

type Style = { backgroundColor: string, backgroundImage: string, colorScheme?: string };

/** The colour as `#rrggbb` (lowercase), or null: none to say (see above). `dark`: the system's dark appearance. */
export function pageColor(root: Style | null, body: Style | null, dark: boolean): string | null {
  for (const s of [root, body]) {
    if (!s) continue;
    if (s.backgroundImage && s.backgroundImage !== 'none') return null;
    const c = rgb(s.backgroundColor);
    if (c === undefined) return null; // (a colour not read: never guessed)
    if (c === null) continue; // (transparent: the next one's)
    return c;
  }
  // (Neither has one: the browser's canvas, white unless the page asks for dark colours and gets them.)
  const scheme = String(root?.colorScheme ?? '').toLowerCase();
  const wantsDark = /\bdark\b/.test(scheme) && (!/\blight\b/.test(scheme) || dark);
  return wantsDark ? null : '#ffffff';
}

// The newer forms a browser keeps in its computed styles as they were written (oklch() above all: Tailwind's colours),
// as red, green and blue of 0 to 1, what no screen's sRGB has cut to its edge (CSS Color 4's own sums).
type Three = [number, number, number];
const clip = (n: number) => Math.min(1, Math.max(0, n));
const byRows = (m: number[][], v: Three) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as Three;
const shown = (linear: Three) => linear.map((n) => { const c = clip(n); return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; }) as Three;
const linear = (v: Three) => v.map((n) => { const c = Math.abs(n); return Math.sign(n) * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); }) as Three;
const round = ([l, c, h]: Three): Three => [l, c * Math.cos(h * Math.PI / 180), c * Math.sin(h * Math.PI / 180)];
function fromOklab(v: Three) {
  const lms = byRows([[1, 0.3963377774, 0.2158037573], [1, -0.1055613458, -0.0638541728], [1, -0.0894841775, -1.291485548]], v).map((n) => n ** 3) as Three;
  return shown(byRows([[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965], [-0.0041960863, -0.7034186147, 1.707614701]], lms));
}
function fromLab([l, a, b]: Three) {
  const y = (l + 16) / 116, back = (f: number) => (f ** 3 > 216 / 24389 ? f ** 3 : (116 * f - 16) / (24389 / 27));
  const xyz: Three = [back(y + a / 500) * 0.9642956764, back(y), back(y - b / 200) * 0.8251046025];
  return shown(byRows([[3.1341359, -1.6173863, -0.4906619], [-0.9787955, 1.9162544, 0.0334427], [0.0719554, -0.2289768, 1.405386]], xyz));
}
const FORMS: Record<string, (v: Three) => Three> = {
  oklab: fromOklab, oklch: (v) => fromOklab(round(v)), lab: fromLab, lch: (v) => fromLab(round(v)),
  srgb: (v) => v.map(clip) as Three,
  'display-p3': (v) => shown(byRows([[1.2249402, -0.2249402, 0], [-0.042057, 1.042057, 0], [-0.0196376, -0.0786361, 1.0982736]], linear(v))),
};

/** A computed colour's red, green and blue (0 to 255, not rounded) and how solid it is (0 to 1); undefined: a form not
 * read. */
export function rgba(value: string): [number, number, number, number] | undefined {
  const v = String(value ?? '').trim().toLowerCase();
  if (v === 'transparent') return [0, 0, 0, 0];
  const old = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/.exec(v);
  const m = old ?? /^(?:color\((srgb|display-p3) |(oklab|oklch|lab|lch)\()\s*(\S+)\s+(\S+)\s+([^\s/)]+)\s*(?:\/\s*([\d.]+|none)(%?)\s*)?\)$/.exec(v);
  if (!m) return undefined;
  const [share, percent] = old ? [m[4], m[5]] : [m[6], m[7]];
  const alpha = share == null ? 1 : share === 'none' ? 0 : Number(share) / (percent ? 100 : 1);
  const parts = (old ? m.slice(1, 4) : m.slice(3, 6)).map((n) => (n === 'none' ? 0 : Number(n))) as Three;
  if (!Number.isFinite(alpha) || parts.some((n) => !Number.isFinite(n))) return undefined;
  if (old) return parts.some((n) => n < 0 || n > 255) ? undefined : [...parts, Math.min(1, alpha)];
  const [r, g, b] = FORMS[m[1] ?? m[2]](parts).map((n) => n * 255);
  return [r, g, b, Math.min(1, alpha)];
}

/** A computed colour: `#rrggbb` when opaque, null when transparent, undefined when it's neither (see-through, or a
 * form not read). */
export function rgb(value: string): string | null | undefined {
  const c = rgba(value);
  if (!c) return undefined;
  if (c[3] <= 0) return null;
  if (c[3] < 1) return undefined;
  return '#' + c.slice(0, 3).map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
}

/** This document's colour now (null: none to say), from its computed styles. */
export function readPageColor(doc: Document = document, win: Window = window): string | null {
  const style = (el: Element | null): Style | null => {
    if (!el) return null;
    const c = win.getComputedStyle(el);
    return { backgroundColor: c.backgroundColor, backgroundImage: c.backgroundImage, colorScheme: c.getPropertyValue('color-scheme') };
  };
  const dark = !!win.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
  return pageColor(style(doc.documentElement), style(doc.body), dark);
}
