// The picture that lies under a theme made of glass (Liquid Glass): long folds of silk in the space's own colour and two
// neighbours of it, one over the other. Glass shows itself by what it bends, so something with edges has to lie under it: over
// one soft colour the system's glass is a white film (Tirth, 2026-12-28; docs/LIQUID-GLASS.md).
//
// A space whose colours were picked in Edit Theme Color has its folds in those, their texture over them; a picture stays the
// picture. Drawn by us, from a few numbers, no picture of anyone's: each fold is a wave across the window, lit along its upper edge,
// darker toward its foot, its shadow on the fold behind. One description gives all three ways it's needed: the SVG in
// Margin's background layer (ui/background.ts), a canvas for the strip above the window (ui/top-ground.ts), and the colour at
// any point (`artAt`: the words' contrast, the corners Margin.app draws).
//
// How light it is doesn't hang on the space's colour, only its hue and how much of it: words read on every space alike, and
// clear glass stays clear (over anything lighter it goes white, at night over anything lighter it's grey).
import { clamp01, hexToRgb, lerp, oklch, oklchOf, over, rgbToHex, type Rgb } from './color.ts';
import type { Appearance } from './background-look.ts';

/** What the numbers below are measured in: laid over a window as a picture that covers it, from its sidebar's side. */
const W = 1512, H = 982;
type Wave = { y: number, slope: number, a: number, l: number, p: number, hue: 0 | 1 | 2, lift?: number };
const WAVES: readonly Wave[] = [
  { y: 40, slope: 0.22, a: 90, l: 1250, p: 3, hue: 1 },
  { y: 190, slope: 0.16, a: 100, l: 1200, p: 2.5, hue: 0 },
  { y: 330, slope: 0.1, a: 110, l: 1200, p: 2, hue: 2 },
  { y: 470, slope: 0.04, a: 120, l: 1200, p: 1.5, hue: 0, lift: 0.02 },
  { y: 620, slope: -0.02, a: 120, l: 1200, p: 1, hue: 1 },
  { y: 770, slope: -0.08, a: 110, l: 1200, p: 0.5, hue: 2 },
  { y: 920, slope: -0.12, a: 100, l: 1200, p: 0, hue: 0 },
];
const DEEP = 330, LEAN = 0.16; // how far down a fold its shade goes, and how much that leans
// (`light`, `body`, `shade`: OKLCH lightness of a fold's upper edge, its middle and its foot.)
const TONES: Record<Appearance, { light: number, body: number, shade: number, most: number, edge: number, shadow: number, glow: number }> = {
  light: { light: 0.85, body: 0.735, shade: 0.6, most: 0.105, edge: 0.85, shadow: 0.014, glow: 0.14 },
  dark: { light: 0.46, body: 0.32, shade: 0.19, most: 0.1, edge: 0.42, shadow: 0.035, glow: 0.05 },
};
const SHADOWS = [90, 66, 46, 30, 18, 9], SHEEN: readonly [number, number][] = [[26, 0.05], [16, 0.06], [8, 0.08]];

const waveAt = (w: Wave, x: number) => w.y + w.slope * x + w.a * Math.sin((2 * Math.PI * x) / w.l + w.p);
const slopeAt = (w: Wave, x: number) => w.slope + ((w.a * 2 * Math.PI) / w.l) * Math.cos((2 * Math.PI * x) / w.l + w.p);
const n = (v: number) => String(Math.round(v * 10) / 10);
const STEP = 158, FROM = -40, TO = 1540;
const LINES = WAVES.map((w) => {
  let d = `M${FROM} ${n(waveAt(w, FROM))}`;
  for (let x = FROM; x < TO; x += STEP) {
    const k = STEP / 3, to = x + STEP;
    d += `C${n(x + k)} ${n(waveAt(w, x) + k * slopeAt(w, x))} ${n(to - k)} ${n(waveAt(w, to) - k * slopeAt(w, to))} ${n(to)} ${n(waveAt(w, to))}`;
  }
  return d;
});
const TOPS = WAVES.map((w) => { let top = Infinity; for (let x = 0; x <= W; x += 60) top = Math.min(top, waveAt(w, x)); return top + 20; });

type Fold = { light: Rgb, body: Rgb, shade: Rgb };
export type Art = { appearance: Appearance, base: Rgb, folds: readonly Fold[] };

/**
 * The folds in these colours, `much` of them (1: as the theme has it): one (a space's own), its two neighbours beside it;
 * the two or three picked in Edit Theme Color, each on folds of its own.
 */
export function silk(colors: readonly Rgb[], appearance: Appearance, much = 1): Art {
  const tone = TONES[appearance];
  const hues = [0, 1, 2].map((slot) => {
    const [, c, h] = oklchOf(colors[slot] ?? colors[0]), neighbour = slot >= colors.length ? slot : 0;
    // (Yellow is light by nature: at the others' lightness it's mustard, and its neighbours are green and brown. So it's lighter
    // and stronger by day, and both its neighbours lie on its warm side.)
    const yellow = Math.max(0, Math.cos(((h - 98) * Math.PI) / 180)) ** 3;
    const turn = [-8 * yellow, 36 + (-22 - 36) * yellow, -34 + (-44 + 34) * yellow][neighbour];
    // (A pastel is a colour too: at a fold's depth its own little of it would be grey.)
    return { h: (h + turn + 360) % 360, C: Math.min(c * 1.7, tone.most * (1 + 0.3 * yellow)) * much, up: appearance === 'light' ? 0.045 * yellow : 0 };
  });
  const color = (hue: number, L: number, more = 1) => { const { h, C, up } = hues[hue], v = oklch(L + up, C * more, h); return { r: clamp01(v.r), g: clamp01(v.g), b: clamp01(v.b) }; };
  return {
    appearance, base: color(0, tone.body),
    folds: WAVES.map((w) => { const l = w.lift ?? 0; return { light: color(w.hue, tone.light + l), body: color(w.hue, tone.body + l), shade: color(w.hue, tone.shade + l, 1.1) }; }),
  };
}

/** How a window of w × h points lies on the drawing: its scale, and the drawing's points at the window's top left. */
const placed = (w: number, h: number) => { const s = Math.max(w / W, h / H) || 1; return { s, top: (H - h / s) / 2 }; };

/** The colour at (x, y) of a w × h window (`right`: the sidebar on that side, the drawing turned round). */
export function artAt(art: Art, x: number, y: number, w: number, h: number, right = false): Rgb {
  const { s, top } = placed(w, h), tone = TONES[art.appearance], u = (right ? w - x : x) / s, v = y / s + top;
  let out = art.base;
  for (let i = WAVES.length - 1; i >= 0; i--) {
    if (v < waveAt(WAVES[i], u)) continue;
    const lean = DEEP * LEAN, t = clamp01((u * lean + (v - TOPS[i]) * DEEP) / (lean * lean + DEEP * DEEP)), f = art.folds[i];
    out = t < 0.45 ? lerp(f.light, f.body, t / 0.45) : lerp(f.body, f.shade, (t - 0.45) / 0.55);
    break;
  }
  const glow = tone.glow * Math.max(0, 1 - Math.hypot(u / W - 0.12, v / H) / 0.9);
  return over({ r: 1, g: 1, b: 1 }, glow, out);
}

let drawings = 0;
/** The drawing as an SVG that covers what it's in, its names its own (two lie in one tree as one fades into the other). */
export function artSvg(art: Art, right = false): string {
  const own = `a${drawings++}-`;
  const tone = TONES[art.appearance], hex = rgbToHex;
  let defs = `<radialGradient id="${own}glow" cx=".12" cy="0" r=".9"><stop stop-color="#fff" stop-opacity="${tone.glow}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
  let out = `<rect width="${W}" height="${H}" fill="${hex(art.base)}"/>`;
  art.folds.forEach((f, i) => {
    defs += `<path id="${own}w${i}" d="${LINES[i]}"/><linearGradient id="${own}f${i}" gradientUnits="userSpaceOnUse" x1="0" y1="${n(TOPS[i])}" x2="${n(DEEP * LEAN)}" y2="${n(TOPS[i] + DEEP)}"><stop stop-color="${hex(f.light)}"/><stop offset=".45" stop-color="${hex(f.body)}"/><stop offset="1" stop-color="${hex(f.shade)}"/></linearGradient>`;
    out += `<g fill="none" stroke="#000" stroke-opacity="${tone.shadow}">${SHADOWS.map((w) => `<use href="#${own}w${i}" stroke-width="${w}"/>`).join('')}</g><path d="${LINES[i]}V1300H${FROM}Z" fill="url(#${own}f${i})"/>`
      + `<g fill="none" stroke="#fff">${SHEEN.map(([w, a]) => `<use href="#${own}w${i}" y="${w / 2}" stroke-opacity="${Math.round(a * tone.edge * 1000) / 1000}" stroke-width="${w}"/>`).join('')}<use href="#${own}w${i}" stroke-opacity="${tone.edge}" stroke-width="1.5"/></g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMid slice" width="100%" height="100%" style="display:block${right ? ';transform:scaleX(-1)' : ''}"><defs>${defs}</defs>${out}<rect width="${W}" height="${H}" fill="url(#${own}glow)"/></svg>`;
}

/** The drawing on a canvas whose points are a w × h window's (above it too: the folds go on). */
export function drawArt(g: CanvasRenderingContext2D, art: Art, w: number, h: number, above: number, right = false) {
  const { s, top } = placed(w, h), tone = TONES[art.appearance], hex = rgbToHex, path = (d: string) => new (g.canvas.ownerDocument.defaultView!).Path2D(d);
  g.save();
  if (right) { g.translate(w, 0); g.scale(-1, 1); }
  g.scale(s, s);
  g.translate(0, -top);
  g.fillStyle = hex(art.base);
  g.fillRect(0, top - above / s, W, H + above / s);
  art.folds.forEach((f, i) => {
    const line = path(LINES[i]), fill = g.createLinearGradient(0, TOPS[i], DEEP * LEAN, TOPS[i] + DEEP);
    fill.addColorStop(0, hex(f.light)); fill.addColorStop(0.45, hex(f.body)); fill.addColorStop(1, hex(f.shade));
    const stroke = (color: string, width: number) => { g.strokeStyle = color; g.lineWidth = width; g.stroke(line); };
    for (const width of SHADOWS) stroke(`rgba(0,0,0,${tone.shadow})`, width);
    g.fillStyle = fill;
    g.fill(path(`${LINES[i]}V1300H${FROM}Z`));
    for (const [width, a] of SHEEN) { g.save(); g.translate(0, width / 2); stroke(`rgba(255,255,255,${a * tone.edge})`, width); g.restore(); }
    stroke(`rgba(255,255,255,${tone.edge})`, 1.5);
  });
  // (The glow is an ellipse, as an SVG's over its box: a circle on a box drawn as high as it's wide.)
  g.scale(W, H);
  const glow = g.createRadialGradient(0.12, 0, 0, 0.12, 0, 0.9);
  glow.addColorStop(0, `rgba(255,255,255,${tone.glow})`); glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, -1, 1, 2);
  g.restore();
}

/** The whole drawing as one colour, and what words on it have to read against: a grid of its points. */
export function artPoints(art: Art, cols = 7, rows = 5): Rgb[] {
  const out: Rgb[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push(artAt(art, (i / (cols - 1)) * W, (j / (rows - 1)) * H, W, H));
  return out;
}

/** What lies under a theme with a drawing of its own: the drawing, by what it's made from (the space's colour, or those picked for it). */
export type ArtOf = { colors: readonly string[], much: number, right?: boolean, dark?: boolean };
export const artOf = ({ colors, much }: ArtOf, appearance: Appearance) => silk(colors.map((c) => hexToRgb(c) ?? { r: 0.5, g: 0.5, b: 0.5 }), appearance, much);
/** The drawing as one colour. */
export const artFlat = (points: readonly Rgb[]): Rgb => points.reduce((s, c) => ({ r: s.r + c.r / points.length, g: s.g + c.g / points.length, b: s.b + c.b / points.length }), { r: 0, g: 0, b: 0 });
