// The ground each built-in theme draws for a space (its colour and texture: what's round the page card and under a
// docked sidebar), worked out here as the theme's style sheet works it out, for Margin to draw while a space of another
// theme slides in (Tirth, 2026-12-09: a swipe to a space with another theme went toward the theme on screen's idea of
// it, not to that theme's own colour and texture). Margin draws it in its background layer (ui/background.ts `blend`),
// under the theme on screen, whose ground gives way to it as far as the space has come, as for a space with a background
// of its own; as the space lands, its theme is drawn with Margin's cover and circle (app/shared/host/overlay.ts).
//
// Each value repeats the theme's own (its theme.css: the root's tokens, and the `--ground-to` and the rest of its rules
// for a space sliding in); tests/theme/theme-grounds.test.ts holds each to what the theme draws, in both engines. An
// imported theme has none: a space of one slides in as the theme on screen draws it, as before.
import { clamp01, hexToRgb, lerp, oklch, oklchExtended, oklchOf, rgbCss, rgbToHex, type Rgb } from './color.ts';
import type { Appearance } from './background-look.ts';

/** A theme's ground as Margin draws it: its colour, a texture over the whole window, lights left of the page card. */
export type ThemeGround = {
  /** The ground's colour (the page card's spread, the docked sidebar). */
  color: string,
  /** A texture over the whole window, as a CSS `background` (null: none). */
  texture: string | null,
  /** Soft lights left of the page card (its left edge as wide), faded toward it, as a CSS `background` (null: none). */
  lights: string | null,
  /** The palette a theme reads for what's drawn on it (`--m-bg` and the rest: ui/background-look.ts's names). */
  vars: Record<string, string>,
};

const hex = (v: string) => hexToRgb(v)!;
/** CSS `color-mix(in srgb, a p%, b)`. */
const mix = (a: Rgb, p: number, b: Rgb) => lerp(b, a, p);
/** CSS `oklch(from c l c h+turn)` with its lightness or chroma replaced where given, as browsers work it out (its
 *  channels past sRGB's kept for a mix; clipped as it's painted, `rgbToHex`). */
const fromOklch = (c: Rgb, { L, maxC, turn = 0 }: { L?: number, maxC?: number, turn?: number }) => {
  const [l, ch, h] = oklchOf(c);
  return oklchExtended(L ?? l, maxC == null ? ch : Math.min(ch, maxC), (h + turn + 360) % 360);
};
const dots = (color: string, edge: number, size: number) => `radial-gradient(${color} 1px, transparent ${edge}px) 0 0 / ${size}px ${size}px`;

/** The text and fills on a ground (as a space's background's: dark text on light, light on dark, in the ground's hue). */
function paletteOn(ground: Rgb, appearance: Appearance): Record<string, string> {
  const [, c, h] = oklchOf(ground);
  const dark = appearance === 'dark';
  const fg = dark ? oklch(0.96, Math.min(c, 0.02), h) : oklch(0.26, Math.min(c, 0.05), h);
  const fg2 = dark ? oklch(0.8, Math.min(c, 0.04), h) : oklch(0.45, Math.min(c, 0.06), h);
  const accent = dark ? oklch(0.78, Math.max(Math.min(c, 0.16), 0.08), h) : oklch(0.52, Math.max(Math.min(c, 0.2), 0.1), h);
  const white = { r: 1, g: 1, b: 1 };
  return {
    '--m-bg': rgbToHex(ground), '--m-fg': rgbToHex(fg), '--m-fg-2': rgbToHex(fg2), '--m-accent': rgbToHex(accent),
    '--m-hover': rgbCss(white, dark ? 0.08 : 0.3), '--m-selected': rgbCss(white, dark ? 0.16 : 0.85),
  };
}

type Draw = (space: Rgb, appearance: Appearance) => { ground: Rgb, texture: string | null, lights: string | null };
// Each theme's: its default colour (a space with none of its own), and its ground from the space's colour.
const GROUNDS: Record<string, { space: string, draw: Draw }> = {
  // --frame: color-mix(in srgb, var(--space-color) 30%, var(--base)); --base #f1f0f3, #1c1c20 in dark.
  arcadia: { space: '#6c5ce7', draw: (s, a) => ({ ground: mix(s, 0.3, hex(a === 'dark' ? '#1c1c20' : '#f1f0f3')), texture: null, lights: null }) },
  // --tint: oklch(from var(--space) 0.9 min(c, 0.1) h), dotted (18 px); #16151a in dark, fainter dots.
  neubrutalism: {
    space: '#ffd23f',
    draw: (s, a) => (a === 'dark'
      ? { ground: hex('#16151a'), texture: dots('rgba(255, 255, 255, .07)', 1.2, 18), lights: null }
      : { ground: fromOklch(s, { L: 0.9, maxC: 0.1 }), texture: dots('rgba(29, 27, 22, .13)', 1.2, 18), lights: null }),
  },
  // Paper arcade's #f3eee2, Quiet night's #1d1b36 (whatever the space's colour), dotted (16 px).
  pixel: {
    space: '#00e436',
    draw: (_s, a) => (a === 'dark'
      ? { ground: hex('#1d1b36'), texture: dots('rgba(255, 255, 255, .06)', 1, 16), lights: null }
      : { ground: hex('#f3eee2'), texture: dots('rgba(43, 35, 64, .11)', 1, 16), lights: null }),
  },
  // The space's colour 13% over #eef0f3 (12% over #101114 in dark), and its three soft lights left of the page card
  // (the colour and two neighbours of it, its hue turned 42° and −36°).
  'liquid-glass': {
    space: '#7a8cff',
    draw: (s, a) => {
      const dark = a === 'dark';
      const b = fromOklch(s, { turn: 42 }), c = fromOklch(s, { turn: -36 });
      const toward = hex(dark ? '#06060a' : '#ffffff');
      const [ga, gb, gc] = dark ? [mix(s, 0.62, toward), mix(b, 0.5, toward), mix(c, 0.56, toward)] : [mix(s, 0.74, toward), mix(b, 0.58, toward), mix(c, 0.66, toward)];
      return {
        ground: mix(s, dark ? 0.12 : 0.13, hex(dark ? '#101114' : '#eef0f3')),
        texture: null,
        lights: `radial-gradient(120% 46% at 8% 2%, ${rgbToHex(ga)} 0, transparent 74%), radial-gradient(105% 40% at 96% 50%, ${rgbToHex(gb)} 0, transparent 72%), radial-gradient(125% 44% at 14% 100%, ${rgbToHex(gc)} 0, transparent 74%)`,
      };
    },
  },
  // --sc: color-mix(in srgb, var(--space-color) 9%, #f3eff6); 8% over #1f1e24 in dark.
  material: { space: '#6750a4', draw: (s, a) => ({ ground: mix(s, a === 'dark' ? 0.08 : 0.09, hex(a === 'dark' ? '#1f1e24' : '#f3eff6')), texture: null, lights: null }) },
};

/** Whether Margin knows theme `id`'s ground (a built-in's). */
export const knowsGround = (id: string | null | undefined) => typeof id === 'string' && Object.hasOwn(GROUNDS, id);

/**
 * Theme `id`'s ground for a space of colour `color` (`#rrggbb`; anything else, or none: the theme's default colour) in
 * its light or dark; null for a theme Margin doesn't know.
 */
export function themeGround(id: string, color: string | null | undefined, appearance: Appearance): ThemeGround | null {
  const theme = knowsGround(id) ? GROUNDS[id] : null;
  if (!theme) return null;
  const space = (typeof color === 'string' ? hexToRgb(color.trim()) : null) ?? hex(theme.space);
  const drawn = theme.draw(space, appearance === 'dark' ? 'dark' : 'light');
  const { texture, lights } = drawn;
  const ground = { r: clamp01(drawn.ground.r), g: clamp01(drawn.ground.g), b: clamp01(drawn.ground.b) }; // (as painted)
  return { color: rgbToHex(ground), texture, lights, vars: paletteOn(ground, appearance) };
}
