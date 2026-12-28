// A theme's word on what Margin draws (its `--own-*`, themes/README.md "What Margin draws itself") as plain values, light
// and dark: for the windows outside its page (the quit question, picture in picture, Ask), which can't
// read its sheet, and for an imported theme's panels, which get these and nothing else of it. Read once for each look, not
// with each draw. Whatever a theme says, words can be read: a colour too near what it's on is moved to where it isn't.
import { contrast, hexToRgb, over, type Rgb } from './color.ts';
import { cssIn } from './scheme-css.ts';
import { parseColor } from './space-switch-motion.ts';

/** One appearance's colours, `#rrggbb` each. */
export interface OwnShade {
  paper: string, ink: string, line: string, surface: string, key: string, onKey: string,
  /** Its quieter words. */
  muted: string,
  button: string, onButton: string, main: string, onMain: string,
  /** The line round it, and round a button (their widths are the look's). */
  rim: string, buttonRim: string,
  /** A title bar, from its left to its right, and its words: for a theme whose bar isn't its paper. */
  bar?: [string, string], onBar?: string,
  /** Edges that stand up, lit from the top left: their light side and their dark one. */
  hi?: string, lo?: string,
  /** An imported theme's: the red of what takes something away, on its ground. */
  danger?: string,
}
export interface OwnLook {
  theme: string,
  /** Light or dark as the space shown has it; null: as the system. */
  mode: 'light' | 'dark' | null,
  /** Points: its corners, a button's, the lines' widths. */
  r: number, buttonR: number, rim: number, buttonRim: number,
  /** Its type's families, the first there is to be used. */
  font: string[],
  light: OwnShade, dark: OwnShade,
}

/** A computed value of `value` as `property`, in light or dark (empty: it isn't one). */
export type OwnRead = (property: 'color' | 'background-image' | 'border-top-left-radius' | 'border-top-width' | 'border-top-color' | 'font-family', value: string, dark: boolean) => string;

const WHITE: Rgb = { r: 1, g: 1, b: 1 }, BLACK: Rgb = { r: 0, g: 0, b: 0 };
const hex = ({ r, g, b }: Rgb) => `#${[r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
/** A computed colour over what's under it; null: not one. */
function on(text: string, under: Rgb): Rgb | null {
  const c = parseColor(text);
  return c && over({ r: c[0] / 255, g: c[1] / 255, b: c[2] / 255 }, c[3], under);
}
const least = (c: Rgb, grounds: readonly Rgb[], drawn = 1) => Math.min(...grounds.map((g) => contrast(over(c, drawn, g), g)));
/** `c`, or as little of the way to black or white as makes it stand `ratio` from every ground, also `drawn` that thinly
 *  over it (the farther end with none). */
export function apart(c: Rgb, grounds: readonly Rgb[], ratio: number, drawn = 1): Rgb {
  if (least(c, grounds, drawn) >= ratio) return c;
  const to = least(BLACK, grounds) >= least(WHITE, grounds) ? BLACK : WHITE;
  for (let i = 1; i < 20; i++) { const t = over(to, i / 20, c); if (least(t, grounds, drawn) >= ratio) return t; }
  return to;
}

// How thinly a panel's quieter words are drawn over its ground at the least, with a little to spare (PANEL_STYLE, picker/panel.ts).
const THIN = 0.6;
/** A ground words can be read on that thinly: a middle grey lightened or darkened until they can. */
function roomy(c: Rgb): Rgb {
  const [far, near] = contrast(BLACK, c) >= contrast(WHITE, c) ? [BLACK, WHITE] : [WHITE, BLACK];
  for (let i = 0; i < 20; i++) { const t = over(near, i / 20, c); if (least(far, [t], THIN) >= 4.5) return t; }
  return near;
}

const px = (text: string, most: number) => Math.min(most, Math.max(0, parseFloat(text) || 0));
const COLORS = /(?:rgba?|color|oklch|oklab|lab|lch|hsla?)\([^()]*\)|#[0-9a-f]{3,8}\b/gi;

/** A theme's look by its `--own-*` as its root has them (`said`: empty when it says nothing of one); null: it says no
 *  ground, so Margin's own look. `plain`: an imported theme's: colours and corners only. */
export function ownLook(theme: string, mode: OwnLook['mode'], said: (token: string) => string, reads: OwnRead, { plain = false } = {}): OwnLook | null {
  // (`light-dark()` answered in the text: with the Mac dark, WebKit takes it as dark in what's light too.)
  const read: OwnRead = (property, value, dark) => reads(property, cssIn(value, dark ? 'dark' : 'light'), dark);
  const all = (name: string) => said(name.startsWith('--') ? name : `--own-${name}`).trim();
  if (!all('paper')) return null;
  const size = (name: string, property: 'border-top-left-radius' | 'border-top-width', most: number, otherwise: number) => { const v = all(name); return v ? px(read(property, v, false), most) : otherwise; };
  const r = size('r', 'border-top-left-radius', 40, 12);
  const shade = (dark: boolean): OwnShade => {
    const end = dark ? BLACK : WHITE, far = dark ? WHITE : BLACK;
    const of = (name: string, under: Rgb, otherwise: Rgb) => { const v = all(name); return (v && on(read('color', v, dark), under)) || otherwise; };
    const paper = plain ? roomy(of('paper', end, end)) : of('paper', end, end), thin = plain ? THIN : 1;
    let surface = of('surface', paper, paper);
    let ink = apart(of('ink', paper, far), [paper, surface], 4.5, thin);
    // (An imported theme's fields as dark as its ground is light: no words are right on both, so they're its ground.)
    if (plain && least(ink, [surface], thin) < 4.5) { surface = paper; ink = apart(of('ink', paper, far), [paper], 4.5, thin); }
    const key = apart(of('key', paper, ink), [paper], 4.5);
    const button = of('button', paper, over(ink, 0.08, paper)), main = of('main', paper, key);
    const line = of('line', paper, over(ink, 0.15, paper));
    const rim = (name: string) => { const v = all(name); return (v && on(read('border-top-color', v, dark), paper)) || line; };
    const out: OwnShade = {
      paper: hex(paper), ink: hex(ink), muted: hex(apart(over(ink, 0.72, paper), [paper, surface], 4.5)), line: hex(line), surface: hex(surface),
      key: hex(key), onKey: hex(apart(of('on-key', key, paper), [key], 4.5)),
      button: hex(button), onButton: hex(apart(of('on-button', button, ink), [button], 4.5)),
      main: hex(main), onMain: hex(apart(of('on-main', main, paper), [main], 4.5)),
      rim: hex(rim('--own-edge')), buttonRim: hex(rim('--own-button-edge')),
    };
    if (plain) { out.danger = hex(apart(hexToRgb(dark ? '#ffa6ad' : '#ba2432')!, [paper, surface], 5.5)); return out; }
    const bar = all('bar'), found = !bar ? [] : (read('background-image', bar, dark).match(COLORS) ?? [read('color', bar, dark)]).map((c) => on(c, paper)).filter((c) => c != null);
    if (found.length && found.some((c) => hex(c) !== out.paper)) {
      const ends = [found[0], found[found.length - 1]];
      out.bar = [hex(ends[0]), hex(ends[1])];
      out.onBar = hex(apart(of('on-bar', ends[0], ink), ends, 4.5));
    }
    // (Edges that stand up: two sides, square. One colour all round, or a rounded panel, is a line: its rim.)
    const [hi, lo] = ['hi', 'lo'].map((name) => (all(name) ? hex(of(name, paper, paper)) : null));
    if (hi && lo && hi !== lo && r <= 3) { out.hi = hi; out.lo = lo; }
    return out;
  };
  return {
    theme, mode, r, buttonR: size('button-r', 'border-top-left-radius', 40, Math.min(r, 9)),
    rim: size('--own-edge', 'border-top-width', 4, 1), buttonRim: size('--own-button-edge', 'border-top-width', 4, 0),
    font: plain ? [] : read('font-family', all('font') || 'system-ui', false).split(',').map((f) => f.trim().replace(/^["']|["']$/g, '')).filter(Boolean).slice(0, 8),
    light: shade(false), dark: shade(true),
  };
}

/** The look as the theme's root has it now. The values are read on an element of the page's own, never drawn: nothing is put
 *  in the theme's. `mode`: the light or dark its space is drawn in (none given: as the Mac is). */
export function readOwnLook(root: Element, theme: string, { mode = null, ...options }: { plain?: boolean, mode?: OwnLook['mode'] } = {}): OwnLook | null {
  const doc = root.ownerDocument, win = doc.defaultView!, own = win.getComputedStyle(root);
  if (!own.getPropertyValue('--own-paper').trim()) return null;
  // (A colour computed in another space, `oklch(…)`: as it's painted.)
  let paint: CanvasRenderingContext2D | null = null;
  const plainly = (color: string) => {
    if (parseColor(color)) return color;
    paint ??= doc.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!paint) return color;
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = color;
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
    return `rgba(${r}, ${g}, ${b}, ${a / 255})`;
  };
  const probe = doc.createElement('i');
  probe.hidden = true;
  doc.documentElement.append(probe);
  try {
    const now = win.getComputedStyle(probe);
    return ownLook(theme, mode, (token) => own.getPropertyValue(token), (property, value, dark) => {
      const set = property.startsWith('border-top-') && property !== 'border-top-left-radius' ? 'border-top' : property;
      probe.style.cssText = `color-scheme:${dark ? 'dark' : 'light'}`;
      // (A value that isn't one for this property is no style at all: nothing said.)
      probe.style.setProperty(set, set === 'border-top' && value === '0' ? '0 solid transparent' : value);
      return probe.style.length > 1 ? now.getPropertyValue(property).replace(COLORS, plainly) : '';
    }, options);
  } finally {
    probe.remove();
  }
}

/** Light or dark for what a panel draws beside the look's colours (a warning's red, a list), when its ground is one of the two
 *  whatever the Mac is; null: it follows. */
export function groundScheme(look: OwnLook): 'light' | 'dark' | null {
  const [light, dark] = [look.light, look.dark].map(({ paper }) => { const c = hexToRgb(paper)!; return contrast(WHITE, c) > contrast(BLACK, c); });
  return light !== dark ? null : light ? 'dark' : 'light';
}

/** A look as a style sheet's variables, `--own-*` again: for a page of Margin's own outside the theme's (picture in picture's,
 *  the Windows quit question's), and an imported theme's panels. */
export function ownVars(look: OwnLook): Record<string, string> {
  const both = (name: keyof OwnShade) => { const [l, d] = [look.light[name], look.dark[name]]; return l && d && typeof l === 'string' && typeof d === 'string' ? `light-dark(${l},${d})` : ''; };
  const out: Record<string, string> = {
    '--own-paper': both('paper'), '--own-ink': both('ink'), '--own-line': both('line'), '--own-surface': both('surface'),
    '--own-key': both('key'), '--own-on-key': both('onKey'), '--own-button': both('button'), '--own-on-button': both('onButton'),
    '--own-main': both('main'), '--own-on-main': both('onMain'),
    '--own-r': `${look.r}px`, '--own-button-r': `${look.buttonR}px`,
    '--own-edge': `${look.rim}px solid ${both('rim')}`, '--own-button-edge': `${look.buttonRim}px solid ${both('buttonRim')}`,
    '--own-hi': both('hi'), '--own-lo': both('lo'), '--own-muted': both('muted'), '--m-danger': both('danger'),
  };
  if (look.font.length) out['--own-font'] = look.font.map((f) => (/^[a-z-]+$/i.test(f) ? f : `"${f.replace(/["\\]/g, '')}"`)).join(',');
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}

const HEX = /^#[0-9a-f]{6}$/;
/** A look that came as JSON (kept, or from the app), every value checked; null: not one. */
export function lookFrom(v: unknown): OwnLook | null {
  const o = v as any;
  if (!o || typeof o !== 'object' || typeof o.theme !== 'string') return null;
  const num = (n: unknown, most: number) => (typeof n === 'number' && n >= 0 && n <= most ? n : 0);
  const shade = (s: any): OwnShade | null => {
    const names = ['paper', 'ink', 'muted', 'line', 'surface', 'key', 'onKey', 'button', 'onButton', 'main', 'onMain', 'rim', 'buttonRim'] as const;
    if (!s || !names.every((n) => HEX.test(s[n]))) return null;
    const out = Object.fromEntries(names.map((n) => [n, s[n]])) as unknown as OwnShade;
    if (HEX.test(s.hi) && HEX.test(s.lo)) { out.hi = s.hi; out.lo = s.lo; }
    if (Array.isArray(s.bar) && s.bar.length === 2 && s.bar.every((c: unknown) => HEX.test(String(c))) && HEX.test(s.onBar)) { out.bar = [s.bar[0], s.bar[1]]; out.onBar = s.onBar; }
    return out;
  };
  const light = shade(o.light), dark = shade(o.dark);
  if (!light || !dark) return null;
  return {
    theme: o.theme.slice(0, 64), mode: o.mode === 'light' || o.mode === 'dark' ? o.mode : null,
    r: num(o.r, 40), buttonR: num(o.buttonR, 40), rim: num(o.rim, 4), buttonRim: num(o.buttonRim, 4),
    font: (Array.isArray(o.font) ? o.font : []).filter((f: unknown): f is string => typeof f === 'string' && f.length < 80).slice(0, 8), light, dark,
  };
}
