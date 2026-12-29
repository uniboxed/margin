// Colors for a theme somebody asked for: a ground and an accent, said by name or by `#rrggbb`, made into everything a window
// needs, by day and by night. The person (or an AI) picks two colors; that words can be read on them is worked out here, so
// no choice can make a window that can't be read. tests/palette.test.ts goes through every pair of the names.
import { contrast, hexToRgb, lerp, oklch, oklchOf, rgbToHex, type Rgb } from './color.ts';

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
export function colorSaid(said: unknown): string | null {
  if (typeof said !== 'string') return null;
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

/** What's drawn on one color: words, quiet words, lines; what's to press, words on it, and itself as words. */
export interface Inks { ink: string, muted: string, line: string, accent: string, onAccent: string, accentInk: string }
/** The window's ground with what's on it, and what lies on it (a card, a menu, a page of Margin's own) with what's on that. */
export interface Palette extends Inks { ground: string, surface: string, on: Inks, /** The ground is dark in a light window too: a painted wall. */ deep: boolean }
const rgb = (hex: string) => hexToRgb(hex)!;
export const apart = (a: number, b: number) => { const k = Math.abs(a - b) % 360; return Math.min(k, 360 - k); };
/** Lightness moved away from the grounds till the color can be told from each of them this well. */
function until(l: number, c: number, h: number, on: Rgb[], want: number, lighter: boolean): string {
  for (let k = l; k >= 0 && k <= 1; k += lighter ? 0.01 : -0.01) {
    const hex = rgbToHex(oklch(k, c, h));
    if (on.every((g) => contrast(rgb(hex), g) >= want)) return hex;
  }
  return lighter ? '#ffffff' : '#000000';
}
/** Grounds that are no color: there an accent may be none either. */
const COLORLESS = 0.02;
/** Under this a ground is a deep one, with light words on it by day too. */
const DEEP = 0.62;

/**
 * Everything from two colors. A ground is what was said: a pale one stays pale, a deep one is a painted wall with light
 * words on it, by day too, and the cards on it are paper. `strength`: how much of the ground's color stays in it; `shade`: a
 * pattern lies on the ground, whose darkest spot is so much nearer the words (0 to 1); `named`: the colors the wish names, for
 * when the accent it came with can't be told from the ground.
 */
export function palette(ground: string, accent: string, dark: boolean, { strength = 1, shade = 0, named = [], evening = false }: { strength?: number, shade?: number, named?: readonly string[], evening?: boolean } = {}): Palette {
  const [l, c, h] = oklchOf(rgb(ground));
  const deep = !dark && l < DEEP, light = !dark && !deep;
  let gl = dark ? Math.min(Math.max(l, 0.17), evening ? 0.31 : 0.26) : deep ? Math.min(l, 0.5) : Math.min(Math.max(l, 0.8), 0.985);
  // (A strong color made that much lighter is made softer with it, and a red-brown turns a little to orange: terracotta stays baked earth, not salmon.)
  const lifted = light ? Math.max(0, gl - l) : 0, gh = h > 20 && h < 60 ? h + lifted * 90 : h;
  const gc = Math.min(c * strength * (1 - lifted * 1.9), dark ? 0.085 : deep ? 0.16 : (1 - gl) * 1.15 + 0.02);
  const pale = rgb('#fdfbf6'), spot = (hex: string, ink: Rgb) => (shade ? rgb(rgbToHex(lerp(rgb(hex), ink, shade))) : rgb(hex));
  // (A wall is as deep as light words on it need, pattern and all.)
  if (deep) while (gl > 0.18 && contrast(spot(rgbToHex(oklch(gl, gc, gh)), pale), pale) < 7.4) gl -= 0.01;
  const under = rgbToHex(oklch(gl, gc, gh));
  let [al, ac, ah] = oklchOf(rgb(accent));
  // (Paper on a painted wall is cream when the wall or the accent is a warm one, brass on green, and the wall's own white beside any other.)
  const cream = (ac > 0.05 && ah > 40 && ah < 112) || (gc > 0.03 && h > 32 && h < 112), hue = deep && cream ? 84 : h, own = h;
  const surface = dark ? rgbToHex(oklch(gl + 0.045, gc * 0.8, h)) : deep ? rgbToHex(oklch(0.972, cream ? 0.026 : Math.min(gc, 0.014), hue)) : rgbToHex(oklch(Math.max(Math.min(gl + 0.035, 0.995), 0.955), Math.min(gc * 0.4, 0.055), h));
  // (The ground again, or gray on a colored one: the strongest color that was named, else the ground's own hue made strong.)
  if ((ac < 0.05 && c >= COLORLESS && ac < c && !named.length) || (ac >= 0.02 && c >= COLORLESS && apart(ah, h) < 25 && Math.abs(al - l) < 0.12)) {
    const other = named.map((n) => colorHex(n)).filter((x) => !!x).map((x) => oklchOf(rgb(x!))).filter((x) => x[1] >= 0.08 && !(apart(x[2], h) < 25 && Math.abs(x[0] - l) < 0.12)).sort((a, b) => b[1] - a[1])[0];
    [al, ac, ah] = other ?? [dark || deep ? 0.8 : 0.5, 0.13, h];
  }
  // (What's pressed: told from the ground, and with white words on it where that takes only a little: red, not salmon. A pale
  // one made darker is made stronger with it: apricot turns orange, not brown.)
  const pressed = (at: string, lighter: boolean): string => {
    const chroma = (k: number) => (ac < 0.04 ? ac : Math.min(0.2, ac + Math.max(0, al - k) * 0.3)), hexAt = (k: number) => rgbToHex(oklch(k, chroma(k), ah)), told = (k: number) => contrast(rgb(hexAt(k)), rgb(at)) >= 3;
    for (let d = 0; d <= 0.13; d += 0.01) for (const k of [al - d, al + d]) if (told(k) && contrast(rgb(hexAt(k)), rgb('#ffffff')) >= 4.5) return hexAt(k);
    for (let k = al; k > 0 && k < 1; k += lighter ? 0.01 : -0.01) if (told(k)) return hexAt(k);
    return until(al, ac, ah, [rgb(at)], 3, lighter);
  };
  const inks = (at: string, lighter: boolean, tint: number, shaded = false, h = hue): Inks => {
    const base = lighter ? pale : rgb('#1a1a1a'), on = [shaded ? spot(at, base) : rgb(at)], [sl] = oklchOf(rgb(at));
    const shown = pressed(at, lighter), a = rgb(shown);
    return {
      ink: until(lighter ? 0.95 : 0.26, Math.min(tint, 0.03), h, on, 7, lighter), muted: until(lighter ? 0.74 : 0.5, Math.min(tint, 0.04), h, on, 4.5, lighter),
      line: rgbToHex(oklch(sl + (lighter ? 0.1 : -0.1), Math.min(tint, 0.05), h)), accent: shown,
      onAccent: ['#ffffff', '#111111', '#000000'].find((x) => contrast(a, rgb(x)) >= 4.5) ?? '#000000', accentInk: until(al, Math.min(ac, 0.17), ah, on, shaded ? 5.2 : 4.5, lighter),
    };
  };
  return { ground: under, surface, deep, ...inks(under, !light, gc, true, own), on: inks(surface, dark, Math.min(gc, dark ? 1 : 0.03)) };
}

/** The wall of a theme that's always dark: dark as it's called, still that color (a blackboard is green, a rainy evening blue). */
export function eveningOf(ground: string): string {
  const [l, c, h] = oklchOf(rgb(ground));
  return l < 0.31 ? ground : c < 0.03 ? nightOf(ground) : rgbToHex(oklch(0.3, Math.min(c, h > 25 && h < 110 ? 0.045 : 0.07), h));
}
/** A ground's own night: its hue kept, a yellow pulled to brown (a dark yellow is an olive). */
export function nightOf(ground: string): string {
  const [l, c, h0] = oklchOf(rgb(ground));
  if (l < 0.32) return ground; // (one that's night already)
  if (c < 0.012) return rgbToHex(oklch(0.2, Math.min(c, 0.004), h0));
  // (A yellow or an orange that dark is a brown, and a strong brown is mud: less of it.)
  const brown = h0 > 35 && h0 < 115;
  // Keep some of the day's differences: cream lighter than sand, honey richer than either.
  const light = brown ? 0.17 + 0.078 * l : 0.215;
  const strength = brown ? Math.min(c, 0.018 + 0.19 * c, 0.052) : Math.min(0.054, Math.max(0.018, c));
  return rgbToHex(oklch(light, strength, brown && h0 > 70 ? 70 + (h0 - 70) * 0.4 : h0));
}
