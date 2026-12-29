// Colors for a theme somebody asked for: a ground and an accent, said by name or by `#rrggbb`, made into everything a window
// needs, by day and by night. The person (or an AI) picks two colors; that words can be read on them is worked out here, so
// no choice can make a window that can't be read. tests/palette.test.ts goes through every pair of the names.
import { contrast, hexToRgb, oklch, oklchOf, rgbToHex, type Rgb } from './color.ts';

/** The colors with a name, plain ones first: what people say. */
export const NAMED = {
  white: '#ffffff', snow: '#f7f9fb', ivory: '#fbf7ec', cream: '#f6ecd4', butter: '#fbe7a1', sand: '#e3d2b0', stone: '#b8b2a7',
  silver: '#c5cad1', gray: '#8b9097', slate: '#64707f', charcoal: '#33383f', ink: '#15181d', black: '#000000',
  coffee: '#4a3428', chocolate: '#5c3317', walnut: '#7a5230', caramel: '#b9773c', honey: '#e0a02e', mustard: '#c99a12', yellow: '#f7cf1d',
  apricot: '#f6b483', orange: '#f0761e', terracotta: '#cf6a4b', rust: '#a8431d', brick: '#9c3a2c', red: '#d92a2a', cherry: '#b0122f', burgundy: '#6d1330',
  blush: '#f4d3d3', rose: '#dd7f93', pink: '#f06fa8', 'hot pink': '#ee2f8b', lilac: '#cdb5e6', lavender: '#b9ade8', purple: '#8347c9', plum: '#6b2f66', aubergine: '#3b1d3c',
  ice: '#dbeff7', 'powder blue': '#a9cbe6', sky: '#6db7ec', blue: '#2b6be0', denim: '#3d5f8f', navy: '#1b2a55', midnight: '#121a33',
  teal: '#0f8584', 'sea green': '#3fa58c', mint: '#b5e6cc', sage: '#a3b293', olive: '#7c7c33', moss: '#5e7236', meadow: '#7bb34f', green: '#2f9e4a', emerald: '#118a5a', forest: '#1f4d35', lime: '#aee035',
} as const;
export type ColorName = keyof typeof NAMED;
export const COLOR_NAMES = Object.freeze(Object.keys(NAMED)) as readonly ColorName[];
/** What people and models say for them: read, never offered. */
export const ALSO: Readonly<Record<string, ColorName>> = Object.freeze({
  grey: 'gray', brown: 'walnut', 'dark brown': 'chocolate', 'light brown': 'caramel', tan: 'sand', beige: 'sand', khaki: 'sand', wheat: 'sand', parchment: 'cream', vanilla: 'cream', eggshell: 'ivory', 'off white': 'ivory', pearl: 'snow',
  amber: 'honey', gold: 'honey', golden: 'honey', ochre: 'mustard', saffron: 'mustard', lemon: 'yellow', peach: 'apricot', tangerine: 'orange', 'burnt orange': 'rust', copper: 'caramel', bronze: 'caramel', clay: 'terracotta', coral: 'terracotta', salmon: 'apricot',
  crimson: 'cherry', scarlet: 'red', ruby: 'cherry', wine: 'burgundy', maroon: 'burgundy', bordeaux: 'burgundy', 'dark red': 'burgundy', 'brick red': 'brick', 'light pink': 'blush', 'pale pink': 'blush', fuchsia: 'hot pink', magenta: 'hot pink', mauve: 'lilac',
  violet: 'purple', indigo: 'navy', eggplant: 'aubergine', 'dark purple': 'aubergine', 'light purple': 'lavender', 'light blue': 'powder blue', 'pale blue': 'ice', 'sky blue': 'sky', cyan: 'sky', azure: 'sky', cobalt: 'blue', 'royal blue': 'blue', 'dark blue': 'navy', 'navy blue': 'navy', 'midnight blue': 'midnight', petrol: 'teal',
  turquoise: 'sea green', aqua: 'sea green', jade: 'emerald', 'dark green': 'forest', 'forest green': 'forest', 'light green': 'mint', 'pale green': 'mint', 'grass green': 'meadow', grass: 'meadow', 'olive green': 'olive', 'neon green': 'lime', chartreuse: 'lime', 'sage green': 'sage',
  'light gray': 'silver', 'light grey': 'silver', 'dark gray': 'charcoal', 'dark grey': 'charcoal', graphite: 'charcoal', steel: 'slate', onyx: 'black', 'jet black': 'black',
});

const HEX = /^#[0-9a-f]{6}$/i;
/** `#rrggbb` of a color as it's kept (a name of ours, or a code); null: neither. */
export const colorHex = (color: unknown): string | null => (typeof color !== 'string' ? null : HEX.test(color) ? color.toLowerCase()
  : Object.hasOwn(NAMED, color) ? NAMED[color as ColorName] : Object.hasOwn(ALSO, color) ? NAMED[ALSO[color]] : null);
/** A color as it's kept, from what was said (`Dark Green`, `#1F4D35`, `navy`); null: none we know. */
export function colorSaid(said: string): string | null {
  const s = said.trim().toLowerCase().replace(/[\s-]+/g, ' ');
  return HEX.test(s) ? s : Object.hasOwn(NAMED, s) ? s : Object.hasOwn(ALSO, s) ? ALSO[s] : null;
}
/** The name nearest to a color, for the words of a change ("Cherry buttons"). */
export function nearestName(hex: string): ColorName {
  const [l, c, h] = oklchOf(hexToRgb(hex)!), at = (x: number, y: number) => [x * Math.cos((y * Math.PI) / 180), x * Math.sin((y * Math.PI) / 180)];
  const [a, b] = at(c, h);
  let best: ColorName = 'gray', far = Infinity;
  for (const name of COLOR_NAMES) {
    const [l2, c2, h2] = oklchOf(hexToRgb(NAMED[name])!), [a2, b2] = at(c2, h2), d = Math.hypot((l - l2) * 0.8, a - a2, b - b2);
    if (d < far) { far = d; best = name; }
  }
  return best;
}

export interface Palette {
  /** What the window stands on, and what lies on it (a field, a card, a menu). */
  ground: string, surface: string,
  ink: string, muted: string, line: string,
  /** What's to press or is chosen; words on it; and itself as words. */
  accent: string, onAccent: string, accentInk: string,
}
const rgb = (hex: string) => hexToRgb(hex)!;
export const apart = (a: number, b: number) => { const k = Math.abs(a - b) % 360; return Math.min(k, 360 - k); };
/** Lightness moved away from the grounds till the color can be told from each of them this well. */
function until(l: number, c: number, h: number, on: Rgb[], want: number, dark: boolean): string {
  for (let k = l; k >= 0 && k <= 1; k += dark ? 0.01 : -0.01) {
    const hex = rgbToHex(oklch(k, c, h));
    if (on.every((g) => contrast(rgb(hex), g) >= want)) return hex;
  }
  return dark ? '#ffffff' : '#000000';
}
/** Grounds that are no color: there an accent may be none either. */
const COLORLESS = 0.02;

/**
 * Everything from two colors. `strength`: how much of the ground's color stays in it (1: as a room has it by day);
 * `named`: the colors the wish names, for when the accent it came with can't be told from the ground.
 */
export function palette(ground: string, accent: string, dark: boolean, { strength = 1, named = [] }: { strength?: number, named?: readonly string[] } = {}): Palette {
  const [l, c, h] = oklchOf(rgb(ground));
  const most = (dark ? 0.05 : 0.055) * strength;
  // (A light window's ground is light and a dark one's dark, whatever was said: words of one color have to be read on all of it.)
  const gl = dark ? Math.min(Math.max(l, 0.17), 0.3) : Math.min(Math.max(l, 0.89), 0.985);
  const gc = Math.min(c * Math.max(1, strength), most, dark ? 1 : (1 - gl) * 1.1 + 0.02);
  const under = rgbToHex(oklch(gl, gc, h)), surface = rgbToHex(oklch(gl + (dark ? 0.045 : Math.min(0.035, 0.995 - gl)), gc * (dark ? 0.85 : 0.55), h));
  const on = [rgb(under), rgb(surface)];
  const ink = until(dark ? 0.94 : 0.27, Math.min(gc, 0.03), h, on, 7, dark), muted = until(dark ? 0.72 : 0.5, Math.min(gc, 0.035), h, on, 4.5, dark);
  let [al, ac, ah] = oklchOf(rgb(accent));
  // (The ground again, or gray on a colored one: the strongest color that was named, else the ground's own hue made strong.)
  if ((ac < 0.05 && c >= COLORLESS && ac < c) || (ac >= 0.02 && ac < 0.06 && c >= COLORLESS && apart(ah, h) < 25)) {
    const other = named.map((n) => colorHex(n)).filter((x) => !!x).map((x) => oklchOf(rgb(x!))).filter((x) => x[1] >= 0.08).sort((a, b) => b[1] - a[1])[0];
    [al, ac, ah] = other ?? [dark ? 0.75 : 0.5, 0.13, h];
  }
  const shown = until(al, ac, ah, on, 3, dark), a = rgb(shown);
  const onAccent = ['#ffffff', '#111111', '#000000'].find((x) => contrast(a, rgb(x)) >= 4.5) ?? '#000000';
  return { ground: under, surface, ink, muted, line: rgbToHex(oklch(gl + (dark ? 0.1 : -0.09), gc, h)), accent: shown, onAccent, accentInk: until(al, Math.min(ac, 0.17), ah, on, 4.5, dark) };
}

/** A ground's own night: its hue kept, a yellow pulled to brown (a dark yellow is an olive). */
export function nightOf(ground: string): string {
  const [l, c, h0] = oklchOf(rgb(ground));
  if (l < 0.32) return ground; // (one that's night already)
  if (c < 0.012) return rgbToHex(oklch(0.2, Math.min(c, 0.004), h0));
  return rgbToHex(oklch(0.215, Math.min(0.045, Math.max(0.02, c)), h0 > 70 && h0 < 115 ? 62 : h0));
}
/** A ground's own day, for a night that was asked for and is seen by day too. */
export function dayOf(ground: string): string {
  const [l, c, h] = oklchOf(rgb(ground));
  return l > 0.6 ? ground : rgbToHex(oklch(0.93, Math.min(0.045, c), h));
}
