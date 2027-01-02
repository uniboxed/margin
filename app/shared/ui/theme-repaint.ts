// A built-in theme's colors with a background of the person's own, and with the color steps taken (ui/theme-steps.ts).
//
// Its sheet is read once more and every color in it changed, as a color scheme of its own is drawn (ui/theme-own-options.ts
// `paint`). A background: the theme's own ground becomes the color asked for, and what was a shade of that ground (its
// menus, lines, fields, words) the same shade of the new one, so Windows XP's bevels stay bevels. What has a color of its own
// (a blue title bar) keeps it. One that's a dark color by day is the theme's own dark side, by day.
// What Margin draws of the theme itself (its ground in a slide, its panels) goes through the same.
import { hexToRgb, lerp, oklch, oklchOf, rgbToHex, type Rgb } from './color.ts';
import { apart, colorHex, nightOf, palette } from './palette.ts';
import { hasSteps, stepped, steppedColor, steppedCss, type Steps } from './theme-steps.ts';
import { paintText } from './theme-own-options.ts';
import { plainGround } from './theme-grounds.ts';
import type { Chosen } from './theme-options.ts';

type Side = 'light' | 'dark';
export interface Repaint {
  /** A declaration's value, by its name. */
  value(value: string, name: string): string,
  /** The theme's own color `hex` (of its `from(side)`) as it is in light or in dark. */
  at(hex: string, side: Side): string,
  /** The one of the theme's own sides that its light, or its dark, is drawn from. */
  from(side: Side): Side,
  /** The space's color as the theme takes it. */
  space(color: Rgb): Rgb,
}

/** The names of what words are written in. */
const WORDS = /^(?:color|fill|stroke|caret-color|-webkit-text-fill-color)$|(?:fg|ink\d?|muted|words|dim|text\d?|sub|hint|faint|icon|on|on-[\w-]+)$/;
/** Colors of a space's, never the theme's to change. */
const SPACE = /^--space-/;
/** The grounds a color asked for makes, by day and by night, as a made theme's are (ui/palette.ts), and whether the day's is
 *  a dark one, with light words on it. */
export function wallsOf(ground: string | null | undefined): { light: string, dark: string, deep: boolean } | null {
  const day = colorHex(ground);
  if (!day) return null;
  const light = palette(day, '#2b6be0', false).ground;
  return { light, dark: palette(nightOf(day), '#2b6be0', true).ground, deep: oklchOf(hexToRgb(light)!)[0] < 0.5 };
}

/** `light-dark(a, b)` in `value`, each half changed by itself, and what's outside of them. */
function halves(value: string, both: (light: string, dark: string) => [string, string], alone: (text: string) => string): string {
  let out = '', from = 0;
  for (let at = value.indexOf('light-dark('); at >= 0; at = value.indexOf('light-dark(', from)) {
    let depth = 0, comma = -1, end = at + 11;
    for (; end < value.length && (depth || value[end] !== ')'); end++) {
      const c = value[end];
      if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && !depth && comma < 0) comma = end;
    }
    if (comma < 0) break;
    out += `${alone(value.slice(from, at))}light-dark(${both(value.slice(at + 11, comma), value.slice(comma + 1, end)).join(',')})`;
    from = end + 1;
  }
  return out + alone(value.slice(from));
}

/** A shade of the ground `own` as a shade of `to`: black stays black and white white, what's between moves with the ground. */
function moved(hex: string, own: readonly number[], to: readonly number[]): string {
  const [l, c, h] = oklchOf(hexToRgb(hex)!), [ol, oc, oh] = own, [tl, tc, th] = to;
  // (How much of the ground it is: a gray, or a tint of the ground's own hue; a color of its own stays.)
  const near = oc > 0.03 && apart(h, oh) < 36 ? oc + 0.05 : 0.03, own01 = Math.min(1, Math.max(0, 1 - (c - near) / 0.045));
  if (!own01) return hex;
  const L = l <= ol ? (ol ? (l * tl) / ol : tl) : tl + ((l - ol) * (1 - tl)) / (1 - ol);
  const C = l >= ol ? tc * (tl >= 1 ? 1 : 0.22 + 0.78 * ((1 - L) / (1 - tl))) : Math.min(tc, 0.075) * (0.55 + 0.45 * (tl ? L / tl : 1));
  const as = oklch(L, l < 0.02 ? 0 : C, th);
  return rgbToHex(own01 === 1 ? as : lerp(hexToRgb(hex)!, as, own01));
}

const kept = new Map<string, Repaint | null>();
/** How theme `id`'s colors are changed by what was chosen (`ground`, `steps`); null: not at all. */
export function repaint(id: string, chosen: Chosen): Repaint | null {
  const { ground, steps = {} } = chosen;
  if (!ground && !hasSteps(steps)) return null;
  const key = JSON.stringify([id, ground, steps, chosen.palette, chosen.daylight]);
  let r = kept.get(key);
  if (r === undefined) { if (kept.size > 24) kept.clear(); kept.set(key, r = made(id, chosen, steps)); }
  return r;
}

function made(id: string, chosen: Chosen, steps: Steps): Repaint {
  const walls = wallsOf(chosen.ground), to = walls && { light: oklchOf(hexToRgb(walls.light)!), dark: oklchOf(hexToRgb(walls.dark)!) };
  const from = (side: Side): Side => (walls?.deep ? 'dark' : side);
  const own = to && { light: oklchOf(plainGround(id, 'light', chosen)), dark: oklchOf(plainGround(id, 'dark', chosen)) };
  const done = new Map<string, string>();
  const at = (hex: string, side: Side | '', words = false): string => {
    const key = `${hex}${side}${words}`, was = done.get(key);
    if (was) return was;
    let now = hex;
    if (to && own && side) now = moved(now, own[from(side)], to[side]);
    if (hasSteps(steps)) now = stepped(now, steps, words);
    done.set(key, now);
    return now;
  };
  const grounds = new Map(to ? (['light', 'dark'] as const).map((side) => [rgbToHex(plainGround(id, side, chosen)), side] as const) : []);
  const { depth = 0 } = steps;
  // (See-through black or white words can't be made darker or lighter, only less see-through.)
  const thicker = (text: string) => (!depth ? text : text.replace(depth > 0 ? /(rgba?\(0[, ]+0[, ]+0[, /]+)(0?\.\d+)\)/g : /(rgba?\(255[, ]+255[, ]+255[, /]+)(0?\.\d+)\)/g, (_, head, a) => `${head}${+(Number(a) + (1 - Number(a)) * 0.13 * Math.abs(depth)).toFixed(3)})`));
  const value = (v: string, name: string): string => {
    if (SPACE.test(name)) return v;
    const words = WORDS.test(name), said = /-(light|dark)$/.exec(name)?.[1] as Side | undefined;
    const paint = (text: string, side: Side | '') => paintText(words ? thicker(text) : text, (hex) => at(hex, side, words));
    // (What's one color in both is only changed where it's said to be one side's, or is the ground itself.)
    const alone = (text: string) => paintText(text, (hex) => at(hex, said ?? grounds.get(hex) ?? '', words));
    // (A deep ground by day is drawn as the theme's dark is, on the day's own ground.)
    const byDay = (light: string, dark: string) => (from('light') === 'dark' ? dark.replace(/var\(--k-(base|to)-dark\)/g, 'var(--k-$1-light)') : light);
    return halves(v, (light, dark) => [paint(byDay(light, dark), 'light'), paint(dark, 'dark')], alone);
  };
  return { value, from, at: (hex, side) => at(hex, side), space: (color) => (hasSteps(steps) ? steppedColor(color, steps) : color) };
}

/** Every declaration of a theme's sheet with what was chosen in it. */
export function repainted(css: string, id: string, chosen: Chosen): string {
  const r = repaint(id, chosen), day = wallsOf(chosen.ground);
  if (!r) return css;
  const [light, dark] = day ? [day.light, day.dark].map((c) => stepped(c, chosen.steps ?? {})) : ['', ''];
  return css.replace(/(?<=[{;])([\w-]+):([^;{}]*)/g, (_, name: string, value: string) => {
    // (A ground of the person's own has none of the space's color in it, till that's asked for as well.)
    if (day && name === '--k-base-light') return `${name}:${light}`;
    if (day && name === '--k-base-dark') return `${name}:${dark}`;
    if (day && /^--k-tint(-dark)?$/.test(name)) return `${name}:0%`;
    const v = day && /^--(frame-own|frame-to|sc(-lowest|-high|-highest)?)$/.test(name) ? value.replace(/(var\(--space-(?:color|to)\)) \d+(?:\.\d+)?%/g, '$1 0%') : value;
    return `${name}:${r.value(v, name)}`;
  });
}

/** The space's color with the steps taken, wherever a sheet takes it: last, when all that's drawn with it is in place. */
export function spaceStepped(css: string, steps: Steps | undefined): string {
  if (!steps || !hasSteps(steps)) return css;
  const card = steppedCss('var(--card-color)', steps);
  const use = (v: string) => v.replaceAll('var(--space-color)', 'var(--space-own)').replaceAll('var(--space-to)', 'var(--space-own-to)').replaceAll('var(--card-color)', card);
  return css.replace(/(?<=[{;])([\w-]+):([^;{}]*)/g, (all, name: string, value: string) => {
    if (name === '--space-color') return `${all};--space-own:${steppedCss('var(--space-color)', steps)}`;
    if (name === '--space-to') return `${all};--space-own-to:${steppedCss('var(--space-to)', steps)}`;
    return value.includes('var(--') ? `${name}:${use(value)}` : all;
  });
}
