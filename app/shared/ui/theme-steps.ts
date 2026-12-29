// The color steps: warmer, stronger, deeper, less of a hue. One function from a color to a color, so that a built-in theme's
// sheet (ui/theme-repaint.ts), its ground as Margin draws it (ui/theme-grounds.ts) and a made theme's two colors all take a
// step the same way; and the same said in CSS, for the one color only the page knows, the space's.
import { hexToRgb, oklch, oklchExtended, oklchOf, rgbToHex, type Rgb } from './color.ts';
import { apart } from './palette.ts';

export interface Steps { warmth?: number, strength?: number, depth?: number, less?: Readonly<Record<string, number>> }
/** Where each hue one can have less of lies, and how far round it reaches (degrees of oklch). */
const HUES: Readonly<Record<string, [number, number]>> = { red: [25, 26], orange: [58, 22], yellow: [98, 26], green: [145, 34], blue: [255, 40], purple: [305, 28], pink: [350, 24] };
const STRENGTH = [0.12, 0.42, 0.7, 1, 1.28, 1.6, 2];
/** How much of a hue is left at each step. */
const LEFT = [0, 0.45, 0.85];
/** Warmth, in oklab's a and b, a step: toward candlelight, or toward shade. */
const WARM = [0.0045, 0.013] as const;

export const hasSteps = (s: Steps) => !!(s.warmth || s.strength || s.depth || Object.values(s.less ?? {}).some(Boolean));

function taken([l0, c0, h0]: readonly [number, number, number] | number[], { warmth = 0, strength = 0, depth = 0, less = {} }: Steps, words: boolean): [number, number, number] {
  let l = l0, c = c0, h = h0;
  for (const [hue, by] of Object.entries(less)) {
    const [at, wide] = HUES[hue] ?? [0, 0], near = by ? Math.max(0, 1 - apart(h, at) / (wide + 14)) : 0;
    // (Most of its color goes, and what's left leans to the hue beside it that it's nearer to.)
    if (near) { c *= 1 - Math.min(1, near * 1.6) * LEFT[by]; h += Math.sign(((h - at + 540) % 360) - 180 || 1) * near * 10 * by; }
  }
  if (strength) c *= STRENGTH[strength + 3];
  if (warmth) {
    // (Whites and grays take a little of it, a color leans.)
    const a = c * Math.cos((h * Math.PI) / 180) + WARM[0] * warmth, b = c * Math.sin((h * Math.PI) / 180) + WARM[1] * warmth;
    c = Math.hypot(a, b); h = (Math.atan2(b, a) * 180) / Math.PI;
    if (l > 0.95) l -= 0.007 * Math.abs(warmth);
  }
  // Words aren't made deeper or paler with the rest, but further from it: dark ones darker, light ones lighter.
  if (words) l = depth > 0 && l < 0.62 ? l - 0.045 * depth : depth < 0 && l > 0.5 ? l - 0.03 * depth : l;
  // (A strong color of the middle has white words on it: it isn't made much lighter.)
  else if (depth) l = depth > 0 ? l - depth * (0.022 + 0.03 * l) : l - depth * Math.min(0.012 + 0.045 * (1 - l), c > 0.09 && l > 0.4 ? 0.016 : 1);
  return [Math.min(1, Math.max(0, l)), Math.max(0, c), (h + 360) % 360];
}

/** `hex` with the steps taken. `words`: a color words are written in, which has to be read on what the others become. */
export const stepped = (hex: string, steps: Steps, words = false): string => rgbToHex(oklch(...taken(oklchOf(hexToRgb(hex)!), steps, words)));
/** A space's color with them, its channels past what a screen shows kept for a mix (as CSS keeps them). */
export const steppedColor = (color: Rgb, steps: Steps): Rgb => oklchExtended(...taken(oklchOf(color), steps, false));

/** The same of `color` (a `var()`), in CSS. */
export function steppedCss(color: string, { warmth = 0, strength = 0, depth = 0, less = {} }: Steps): string {
  let out = color;
  for (const [hue, by] of Object.entries(less)) {
    if (!by || !HUES[hue]) continue;
    const [at, wide] = HUES[hue], d = `mod(h + ${540 - at},360) - 180`, near = `max(0,1 - max(${d},180 - mod(h + ${540 - at},360))/${wide + 14})`;
    out = `oklch(from ${out} l calc(c*(1 - min(1,${near}*1.6)*${LEFT[by]})) calc(h + clamp(-1,(${d})*1000 + .5,1)*${near}*${10 * by}))`;
  }
  if (!strength && !warmth && !depth) return out;
  const k = STRENGTH[strength + 3], n = (x: number) => +x.toFixed(4);
  const light = warmth ? `l - ${n(0.007 * Math.abs(warmth))}*clamp(0,(l - .95)*1000,1)` : 'l';
  const L = depth > 0 ? `calc((${light})*${n(1 - 0.03 * depth)} - ${n(0.022 * depth)})`
    : depth ? `calc((${light}) + ${-depth}*min(.012 + .045*(1 - (${light})),1 - .984*clamp(0,(min(sqrt(a*a + b*b)*${k} - .09,l - .4))*1000,1)))` : `calc(${light})`;
  return `oklab(from ${out} ${L} calc(a*${k} + ${n(WARM[0] * warmth)}) calc(b*${k} + ${n(WARM[1] * warmth)}))`;
}
