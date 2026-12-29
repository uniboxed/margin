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
import { clamp01, contrast, hexToRgb, lerp, oklch, oklchExtended, oklchOf, rgbCss, rgbToHex, type Rgb } from './color.ts';
import type { Appearance } from './background-look.ts';
import { artFlat, artOf, artPoints, type ArtOf } from './ground-art.ts';
import { heldColor, TONES, tintShare, type Chosen } from './theme-options.ts';
import { painted, paintText } from './theme-own-options.ts';
import { madeGround } from './theme-made.ts';
import { repaint, wallsOf } from './theme-repaint.ts';
import { stepped } from './theme-steps.ts';
import { BLANK } from './themes/packages.ts';

/** A theme's ground as Margin draws it: its colour, and what's painted on it left of the page card. */
export type ThemeGround = {
  /** The ground's colour (the page card's spread, the docked sidebar). */
  color: string,
  /** Painted on it left of the page card, as wide as that is, as a CSS `background` (null: nothing): dots. */
  under: string | null,
  /** A drawing of the theme's own over the whole window in place of both (ui/ground-art.ts). */
  art?: ArtOf,
  /** The palette a theme reads for what's drawn on it (`--m-bg` and the rest: ui/background-look.ts's names). */
  vars: Record<string, string>,
};

const hex = (v: string) => hexToRgb(v)!;
/** How much of the space's colour a drawing has, with less or more of it chosen. */
const SILK = { none: 0.06, more: 1.3, most: 1.6 } as const;
/** CSS `color-mix(in srgb, a p%, b)`. */
const mix = (a: Rgb, p: number, b: Rgb) => lerp(b, a, p);
/** CSS `oklch(from c l c h+turn)` with its lightness or chroma replaced where given, as browsers work it out (its
 *  channels past sRGB's kept for a mix; clipped as it's painted, `rgbToHex`). */
const fromOklch = (c: Rgb, { L, maxC, turn = 0 }: { L?: number, maxC?: number, turn?: number }) => {
  const [l, ch, h] = oklchOf(c);
  return oklchExtended(L ?? l, maxC == null ? ch : Math.min(ch, maxC), (h + turn + 360) % 360);
};
/** A share `own` of the space's color over a plain `ground`, with more or less of it chosen (ui/theme-options.ts). */
const tinted = (space: Rgb, own: number, ground: string, tint: Chosen['tint'], times?: number) => {
  const under = hex(ground);
  return mix(heldColor(space, tint, oklchOf(under)[0] < 0.5), times == null ? tintShare(own, tint) : own * times, under);
};
/** A theme's dots, or the lines or nothing chosen in their place (ui/theme-own-options.ts `pattern`). */
const dots = (color: string, size: number, pattern: Chosen['pattern']) => (pattern === 'none' ? null
  : pattern === 'grid' ? `linear-gradient(${color} 1px, transparent 1px) 0 0 / ${size}px ${size}px, linear-gradient(90deg, ${color} 1px, transparent 1px) 0 0 / ${size}px ${size}px`
    : `radial-gradient(${color} 1px, transparent 1px) 0 0 / ${size}px ${size}px`);

/** The text and fills on a ground (as a space's background's: dark text on light, light on dark, in the ground's hue). */
function paletteOn(ground: Rgb, appearance: Appearance): Record<string, string> {
  const [, c, h] = oklchOf(ground);
  // (A theme whose ground is mostly the space's color can have one far from the light or dark it's in: the words that
  // read there, plain white or black where no softer ones do.)
  const words = (light: boolean) => (light ? oklch(0.96, Math.min(c, 0.02), h) : oklch(0.26, Math.min(c, 0.05), h));
  const plain = (light: boolean) => ({ r: +light, g: +light, b: +light });
  const wanted = appearance === 'dark', reads = (of: typeof words) => [wanted, !wanted].find((l) => contrast(of(l), ground) >= 4.5);
  const soft = reads(words), dark = soft ?? reads(plain) ?? wanted;
  const fg = soft == null ? plain(dark) : words(dark);
  const fg2 = dark ? oklch(0.8, Math.min(c, 0.04), h) : oklch(0.45, Math.min(c, 0.06), h);
  const accent = dark ? oklch(0.78, Math.max(Math.min(c, 0.16), 0.08), h) : oklch(0.52, Math.max(Math.min(c, 0.2), 0.1), h);
  const white = { r: 1, g: 1, b: 1 };
  return {
    '--m-bg': rgbToHex(ground), '--m-fg': rgbToHex(fg), '--m-fg-2': rgbToHex(fg2), '--m-accent': rgbToHex(accent),
    '--m-hover': rgbCss(white, dark ? 0.08 : 0.3), '--m-selected': rgbCss(white, dark ? 0.16 : 0.85),
  };
}

// (`chosen`: what was changed about the theme on its page in the theme store: more or less of the space's color, another
// color scheme or pattern: ui/theme-options.ts. `p`: a color of the theme's own as its scheme has it.)
// `was`: the space's color as it was picked, before any step (ui/theme-steps.ts).
type Draw = (space: Rgb, appearance: Appearance, chosen: Chosen, p: (color: string) => string, was: Rgb) => { ground: Rgb, under: string | null, art?: ArtOf };
/** A look's: its default colour, and `tint` of the space's colour over its own light or dark. */
const look = (space: string, tint: number, light: string, dark: string, inDark = tint): { space: string, draw: Draw } => ({
  space, draw: (s, a, { tint: t }, p) => ({ ground: a === 'dark' ? tinted(s, inDark, p(dark), t) : tinted(s, tint, p(light), t), under: null }),
});
// Each theme's: its default colour (a space with none of its own), and its ground from the space's colour.
const GROUNDS: Record<string, { space: string, draw: Draw }> = {
  // --frame: color-mix(in srgb, var(--space-color) 30%, var(--base)); --base #f0f0f0, #2a2a2a in dark.
  arcadia: { space: '#6c5ce7', draw: (s, a, { tint: t }, p) => ({ ground: tinted(s, 0.3, p(a === 'dark' ? '#2a2a2a' : '#f0f0f0'), t), under: null }) },
  // Paper arcade's #f3eee2, Quiet night's #1d1b36 (whatever the space's colour), dotted under the sidebar (16 px).
  pixel: {
    space: '#00e436',
    draw: (s, a, { tint: t, pattern }, p) => ({ ground: tinted(s, 0, p(a === 'dark' ? '#1d1b36' : '#f3eee2'), t), under: dots(p(a === 'dark' ? 'rgba(255, 255, 255, .06)' : 'rgba(43, 35, 64, .11)'), 16, pattern) }),
  },
  // Folds of silk in the space's colour under the glass (ui/ground-art.ts); with those off, the colour alone (13% over #eef0f3, 12% over #101114 in dark).
  'liquid-glass': {
    space: '#7a8cff',
    draw: (s, a, { tint: t, lights }, p) => {
      if (lights === 'off') return { ground: tinted(s, a === 'dark' ? 0.12 : 0.13, p(a === 'dark' ? '#101114' : '#eef0f3'), t), under: null };
      const art = { colors: [rgbToHex(s)], much: t ? SILK[t] : 1, dark: a === 'dark' };
      return { ground: artFlat(artPoints(artOf(art, a))), under: null, art };
    },
  },
  // The space's colour 13% over #f7f7f7 (10% over #161616 in dark), as its nearest surface, `--sc`.
  material: { space: '#6750a4', draw: (s, a, { tint: t }, p) => ({ ground: tinted(s, a === 'dark' ? 0.1 : 0.13, p(a === 'dark' ? '#161616' : '#f7f7f7'), t, t ? TONES[t] : 1), under: null }) },
  // The looks on Arcadia's window: their --k-tint (Aero's less in dark) of the space's colour over --k-base-light, --k-base-dark (each look.css).
  blocks: look('#1746a8', 0, '#ffffff', '#26272c'),
  crowd: look('#0b61c4', 0.05, '#f7f7f4', '#181b20'),
  fluent: look('#0067c0', 0.08, '#f1f3f8', '#1f2126'),
  adwaita: look('#3584e4', 0.015, '#ebebed', '#2e2e32'),
  carbon: look('#0f62fe', 0.015, '#f4f4f4', '#262626'),
  shadcn: look('#171717', 0.02, '#fafafa', '#171717'),
  'one-ui': look('#0381fe', 0.04, '#f1f2f6', '#0b0b0d'),
  dots: look('#d71921', 0.02, '#e3e3e5', '#000000'),
  metro: look('#3e8bff', 0, '#ffffff', '#000000'),
  aqua: look('#3f7fd6', 0.72, '#ffffff', '#0b0d12', 0.42),
  aero: look('#4a9bd6', 0.44, '#dbe8f4', '#0b131d', 0.32),
  luna: look('#316ac5', 0.05, '#ece9d8', '#232a40'),
  gray: look('#000080', 0, '#c0c0c0', '#333336'),
  omarchy: look('#7d7aa8', 0.16, '#e7dee1', '#404168'),
  ubuntu: look('#e95420', 0, '#ebebeb', '#2c2c2c'),
  plasma: look('#3daee9', 0, '#eff0f1', '#202326'),
  platinum: look('#6666cc', 0.38, '#5c5c62', '#1e1e24', 0.17),
  macintosh: look('#000000', 0, '#ffffff', '#000000'),
  // The workspace: the space's own hue at the slate's depth (--n-ground-light, --n-ground-dark: its look.css), or one color for every
  // space (ui/theme-own-options.ts `workspace`, `display`). More of the space's color comes over it as over a dark ground in both.
  nextstep: { space: '#555577', draw: (s, a, { tint: t, workspace, display }, p) => {
    const dark = a === 'dark';
    if (display) return { ground: hex(p(dark ? '#000000' : '#555555')), under: null };
    const own = workspace === 'slate' ? p(dark ? '#23233a' : '#555577') : workspace ? p(dark ? '#262626' : '#555555') : rgbToHex(fromOklch(s, dark ? { L: 0.27, maxC: 0.045 } : { L: 0.46, maxC: 0.055 }));
    return { ground: tinted(s, 0, own, t), under: null };
  } },
  // The desktop: the space's color, as deep as white names are read on (--b-desk, --b-more, and theirs in dark), or Ember's brown.
  beos: {
    space: '#4d85c0',
    draw: (s, a, { tint: t, palette }, p) => {
      const dark = a === 'dark', [l] = oklchOf(s), L = dark ? Math.min(0.4, Math.max(0.28, 0.04 + l * 0.5)) : Math.min(0.52, Math.max(0.43, 0.19 + l * 0.5));
      const desk = palette === 'ember' ? hex(p(dark ? '#2c2320' : '#4a3a36')) : fromOklch(s, { L, maxC: dark ? 0.07 : 0.1 });
      return { ground: mix(fromOklch(s, { L, maxC: dark ? 0.12 : 0.17 }), tintShare(0, t) * 3, desk), under: null };
    },
  },
  // The nearest of eight papers, white in light mode (its look.css `data-paper`); a screen of one ink is dark in both.
  dos: { space: '#0000aa', draw: (_, a, { palette }, p, s) => ({ ground: hex(a === 'light' ? '#ffffff' : p((palette !== 'turbo' && ({ '#0984e3': '#00aaaa', '#00b894': '#00aa00', '#fdcb6e': '#aaaaaa', '#e17055': '#aa5500', '#d63031': '#aa0000', '#e84393': '#aa00aa', '#636e72': '#000000' } as Record<string, string>)[rgbToHex(s)]) || '#0000aa')), under: null }) },
  linear: look('#5e6ad2', 0, '#f4f4f5', '#08090a'),
  vercel: look('#000000', 0, '#fafafa', '#000000'),
  airbnb: look('#ff385c', 0, '#ffffff', '#111111'),
  duolingo: look('#58cc02', 0, '#ffffff', '#131f24'),
  // (Or its body in the space's color: ui/theme-own-options.ts `inBody`.)
  'teenage-engineering': { space: '#ff4b14', draw: (s, a, { tint: t, palette }, p) => {
    const dark = a === 'dark', own = palette === 'space' ? rgbToHex(fromOklch(s, dark ? { L: 0.18, maxC: 0.05 } : { L: 0.72, maxC: 0.14 })) : p(dark ? '#0b0b0c' : '#bdbcb7');
    return { ground: tinted(s, 0, own, t), under: null };
  } },
  // What its glass floats on: the space's color, deep in dark, pale in light.
  raycast: look('#ff6363', 0.13, '#dfdfe3', '#0b0b0d', 0.11),
};

/** Whether Margin knows theme `id`'s ground (a built-in's). */
export const knowsGround = (id: string | null | undefined) => typeof id === 'string' && (Object.hasOwn(GROUNDS, id) || BLANK.includes(id));

/**
 * Theme `id`'s ground for a space of colour `color` (`#rrggbb`; anything else, or none: the theme's default colour) in
 * its light or dark, with what was `chosen` for the theme; null for a theme Margin doesn't know.
 */
export function themeGround(id: string, color: string | null | undefined, appearance: Appearance, chosen: Chosen = {}): ThemeGround | null {
  if (chosen.made) return madeGround(chosen.made, appearance === 'dark');
  const theme = Object.hasOwn(GROUNDS, id) ? GROUNDS[id] : null;
  if (!theme) return null;
  const paint = painted(id, chosen), re = repaint(id, chosen), side = appearance === 'dark' ? 'dark' : 'light', from = re?.from(side) ?? side;
  const own = (c: string) => (paint ? paintText(c, paint) : c), p = (c: string) => (re ? paintText(own(c), (x) => re.at(x, side)) : own(c));
  const was = (typeof color === 'string' ? hexToRgb(color.trim()) : null) ?? hex(own(theme.space)), space = re?.space(was) ?? was;
  const drawn = theme.draw(space, from, chosen, p, was);
  // (One of the person's own: the space's color in it only where it's asked for.)
  const walls = wallsOf(chosen.ground), plain = walls && hex(stepped(walls[side], chosen.steps ?? {}));
  if (plain) drawn.ground = chosen.tint && id !== 'material' ? mix(heldColor(space, chosen.tint, side === 'dark' || walls!.deep), tintShare(0, chosen.tint), plain) : plain;
  if (plain && drawn.art) { drawn.art.colors = [rgbToHex(plain)]; drawn.ground = artFlat(artPoints(artOf(drawn.art, from))); }
  const ground = { r: clamp01(drawn.ground.r), g: clamp01(drawn.ground.g), b: clamp01(drawn.ground.b) }; // (as painted)
  return { color: rgbToHex(ground), under: drawn.under, ...(drawn.art && { art: drawn.art }), vars: paletteOn(ground, appearance) };
}
/** Theme `id`'s ground with none of a space's color in it: what everything drawn on it goes with (ui/theme-repaint.ts). */
export function plainGround(id: string, appearance: Appearance, chosen: Chosen): Rgb {
  const theme = Object.hasOwn(GROUNDS, id) ? GROUNDS[id] : GROUNDS.arcadia, paint = painted(id, chosen), p = (c: string) => (paint ? paintText(c, paint) : c), space = hex(p(theme.space));
  return theme.draw(space, appearance, { palette: chosen.palette, daylight: chosen.daylight, tint: 'none', lights: 'off' }, p, space).ground;
}
