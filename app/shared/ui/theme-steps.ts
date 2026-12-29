// The color steps: warmer, stronger, deeper, less of a hue. One function from a color to a color, so that a built-in theme's
// sheet, its ground as Margin draws it (ui/theme-grounds.ts) and a made theme's two colors all take a step the same way.
import { hexToRgb, oklch, oklchOf, rgbToHex } from './color.ts';
import { apart } from './palette.ts';

export interface Steps { warmth?: number, strength?: number, depth?: number, less?: Readonly<Record<string, number>> }
/** Where each hue one can have less of lies, and how far round it reaches (degrees of oklch). */
const HUES: Readonly<Record<string, [number, number]>> = { red: [25, 26], orange: [58, 22], yellow: [98, 26], green: [145, 34], blue: [255, 40], purple: [305, 28], pink: [350, 24] };
const STRENGTH = [0.12, 0.42, 0.7, 1, 1.28, 1.6, 2];

export const hasSteps = (s: Steps) => !!(s.warmth || s.strength || s.depth || Object.values(s.less ?? {}).some(Boolean));

/** `hex` with the steps taken. `words`: a color words are written in, which isn't made deeper or paler (it has to be read). */
export function stepped(hex: string, { warmth = 0, strength = 0, depth = 0, less = {} }: Steps, words = false): string {
  let [l, c, h] = oklchOf(hexToRgb(hex)!);
  for (const [hue, by] of Object.entries(less)) {
    const [at, wide] = HUES[hue] ?? [0, 0], near = by && c > 0.02 ? Math.max(0, 1 - apart(h, at) / (wide + 14)) : 0;
    // (Most of its color goes, and what's left leans to the hue beside it that it's nearer to.)
    if (near) { c *= 1 - Math.min(1, near * 1.6) * (by === 1 ? 0.45 : 0.85); h += Math.sign(((h - at + 540) % 360) - 180 || 1) * near * 10 * by; }
  }
  if (strength) c *= STRENGTH[strength + 3];
  if (warmth) {
    // (Toward candlelight, or toward shade: whites and grays take a little of it, a color leans.)
    const a = c * Math.cos((h * Math.PI) / 180) + 0.0045 * warmth, b = c * Math.sin((h * Math.PI) / 180) + 0.013 * warmth;
    c = Math.hypot(a, b); h = (Math.atan2(b, a) * 180) / Math.PI;
    if (l > 0.95) l -= 0.007 * Math.abs(warmth);
  }
  if (depth && !words) l = depth > 0 ? l - depth * (0.022 + 0.03 * l) : l + -depth * (0.012 + 0.045 * (1 - l));
  return rgbToHex(oklch(Math.min(1, Math.max(0, l)), Math.max(0, c), (h + 360) % 360));
}
