// What a person can change about any theme (docs/THEME-STORE.md §4): its accent, how much of a space's color it takes, its
// type, how big its rows, tiles and corners are, the room round the page and the page's shadow, and light or dark. Kept with
// the theme's own settings (`settings.themes[id]`, `updateThemeSettings`), under names of Margin's (`margin…`), so they're
// the theme's wherever it's used, and an older Margin, which doesn't know them, leaves them alone.
//
// Drawn by changing the theme's own numbers: its style sheet is read once more with the chosen ones put in place of its
// own (`tunedCss`), so a theme needs no rules for any of this, nothing is worked out as it draws, and a theme with nothing
// chosen is exactly the sheet it was. Only a built-in theme's numbers are known well enough for all of them (`offered`);
// another's type sizes can be changed, whatever it is. What one theme alone has (its color schemes, its pattern):
// ui/theme-own-options.ts. tests/theme/theme-options.test.ts draws each choice in each theme.
import { hexToRgb, oklch, oklchExtended, oklchOf, rgbToHex, type Rgb } from './color.ts';
import { PACKAGE_THEMES, arcadiaBuilt } from './themes/packages.ts';
import { ownCss, ownOptions, painted, type OwnChosen, type OwnId } from './theme-own-options.ts';

export type OptionId = 'scheme' | 'accent' | 'tint' | 'font' | 'text' | 'rows' | 'tiles' | 'corners' | 'gap' | 'shadow' | OwnId;
/** What was chosen: only what isn't the theme's own. */
export interface Chosen extends OwnChosen {
  scheme?: 'light' | 'dark',
  accent?: string, // 'space', or `#rrggbb`
  tint?: 'none' | 'more' | 'most',
  font?: keyof typeof FONTS,
  text?: keyof typeof TEXT,
  rows?: keyof typeof ROWS,
  tiles?: keyof typeof TILES,
  corners?: keyof typeof CORNERS,
  gap?: number,
  shadow?: 'none' | 'soft' | 'deep',
}
/** An option as the theme's page offers it. `value: null`: the theme's own, which is what nothing chosen is. */
export interface ThemeOption {
  id: OptionId, key: string, name: string, kind: 'choice' | 'accent' | 'px',
  choices?: { value: string | null, name: string, /** The scheme's colors, shown beside its name. */ colors?: string[] }[],
  min?: number, max?: number, own?: number,
  help?: string,
}

/** The faces the font option offers: the system's own, never a file. */
export const FONTS = {
  system: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif',
  serif: 'ui-serif, "New York", Georgia, serif',
  mono: 'ui-monospace, "SF Mono", Menlo, monospace',
} as const;
const TEXT = { small: 0.92, large: 1.1, larger: 1.2 } as const;
const ROWS = { compact: 0.86, roomy: 1.18 } as const;
const TILES = { small: 0.8, large: 1.3 } as const;
const CORNERS = { square: 0, less: 0.5, more: 1.6 } as const;
// (Bigger type is titles, which are the theme's own size.)
const TITLE = 24;
const MOST_CORNER = 32;
const TINTS = ['none', 'more', 'most'] as const;
const SHADOWS = {
  none: 'none',
  soft: '0 0 0 .5px rgb(0 0 0/.1),0 2px 12px rgb(0 0 0/.18)',
  deep: '0 0 0 .5px rgb(0 0 0/.12),0 1px 4px rgb(0 0 0/.18),0 6px 26px rgb(0 0 0/.34)',
} as const;

/** The room round the page card as each theme has it, in px: none for a theme whose page meets its bars. */
const GAPS: Readonly<Record<string, number>> = { arcadia: 8, neubrutalism: 10, pixel: 16, 'liquid-glass': 8, material: 8, crowd: 0, 'one-ui': 12, dots: 10, metro: 0 };
/** (Their pages have a hard shadow of 4 px, which stays inside the window.) */
const LEAST_GAP: Readonly<Record<string, number>> = { neubrutalism: 6, pixel: 6 };
const MOST_GAP = 28;
/** Square all through (their corners are drawn so, a stepped one in Pixel's), so nothing to make rounder or squarer. */
const SQUARE = new Set(['pixel', 'blocks', 'carbon', 'metro', 'gray', 'luna', 'aqua']);
/** The page's edge is a line of the theme's own, drawn as its shadow: nothing to make softer. */
const LINED = new Set(['pixel', 'blocks', 'gray']);
/** No shadow of their own. */
const FLAT = new Set(['material', 'luna']);
/** Favorites that are tiles (the others' are rows, as high as the rest). */
const TILED = new Set(['arcadia', 'neubrutalism', 'pixel', 'liquid-glass', 'material', 'blocks', 'crowd', 'one-ui', 'dots', 'aero']);
/** The accent these start with is their own or the Mac's, not the space's color. */
const OWN_ACCENT = new Set(['arcadia', 'liquid-glass', 'blocks', 'aero', 'gray']);
/** No space's color in the ground these start with. */
const PLAIN_GROUND = new Set(['pixel', 'blocks', 'metro', 'gray']);

/** The key an option is kept under. */
export const optionKey = (id: OptionId) => `margin${id[0].toUpperCase()}${id.slice(1)}`;
const pick = (own: string, ...more: [string, string][]) => (list: [string, string][]) => [...list, [null, own] as const, ...more].map(([value, name]) => ({ value, name }));

/**
 * What can be changed in theme `id`, in the order its page shows it. `scheme`: whether this app draws a theme light or
 * dark by itself (Margin's own window on the Mac).
 */
export function themeOptions(id: string, { scheme = false }: { scheme?: boolean } = {}): ThemeOption[] {
  const out: ThemeOption[] = [];
  const add = (o: OptionId, name: string, kind: ThemeOption['kind'], more: Partial<ThemeOption>) => out.push({ id: o, key: optionKey(o), name, kind, ...more });
  const known = PACKAGE_THEMES.includes(id);
  if (known) {
    if (scheme) add('scheme', 'Light or dark', 'choice', { choices: pick('Automatic', ['light', 'Light'], ['dark', 'Dark'])([]), help: 'A space with a light or dark of its own keeps it.' });
    for (const o of ownOptions(id)) {
      add(o.id, o.name, o.kind ?? 'choice', { ...(o.help && { help: o.help }), choices: o.choices.map(({ value, name }) => {
        const paint = value === null ? null : painted(id, { palette: value });
        return { value, name, ...(o.sample && { colors: o.sample.map((c) => paint?.(c) ?? c) }) };
      }) });
    }
    add('accent', 'Accent color', 'accent', { help: 'On buttons, switches and what’s chosen.', choices: OWN_ACCENT.has(id) ? [{ value: null, name: 'Theme’s own' }, { value: 'space', name: 'The space’s color' }] : [{ value: null, name: 'The space’s color' }] });
    add('tint', 'Space’s color in the window', 'choice', { choices: pick('Normal', ['more', 'More'], ['most', 'Most'])(PLAIN_GROUND.has(id) ? [] : [['none', 'None']]) });
    add('font', 'Font', 'choice', { choices: pick('Theme’s own', ...([['system', 'System'], ['rounded', 'Rounded'], ['serif', 'Serif'], ['mono', 'Mono']] as [string, string][]).filter(([f]) => f !== 'system' || !['arcadia', 'liquid-glass'].includes(id)))([]) });
  }
  add('text', 'Text size', 'choice', { choices: pick('Normal', ['large', 'Large'], ['larger', 'Larger'])([['small', 'Small']]) });
  if (known) {
    if (id !== 'blocks') add('rows', 'Row height', 'choice', { choices: pick('Normal', ['roomy', 'Roomy'])([['compact', 'Compact']]) });
    if (TILED.has(id)) add('tiles', 'Favorites', 'choice', { choices: pick('Normal', ['large', 'Large'])([['small', 'Small']]) });
    if (!SQUARE.has(id)) add('corners', 'Corners', 'choice', { choices: pick('Normal', ['more', 'More'])([['square', 'Square'], ['less', 'Less']]) });
    if (id in GAPS) add('gap', 'Space around the page', 'px', { min: LEAST_GAP[id] ?? 0, max: MOST_GAP, own: GAPS[id] });
    if (!LINED.has(id)) add('shadow', 'Shadow around the page', 'choice', { choices: FLAT.has(id) ? pick('None', ['soft', 'Soft'], ['deep', 'Deep'])([]) : pick('Normal', ['soft', 'Soft'], ['deep', 'Deep'])([['none', 'None']]) });
  }
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** What's chosen for theme `id` in its saved settings, each checked: only what it offers, only values it has. */
export function chosenFor(id: string, saved: unknown): Chosen {
  const out: Record<string, string | number> = {};
  if (!saved || typeof saved !== 'object') return out;
  const s = saved as Record<string, unknown>;
  for (const o of themeOptions(id, { scheme: true })) {
    const v = s[o.key];
    if (v == null) continue;
    if (o.kind === 'px') {
      if (typeof v === 'number' && Number.isFinite(v) && v >= o.min! && v <= o.max! && Math.round(v) !== o.own) out[o.id] = Math.round(v);
    } else if (o.kind === 'accent') {
      if (typeof v === 'string' && (HEX.test(v) || (v === 'space' && o.choices!.some((c) => c.value === 'space')))) out[o.id] = v.toLowerCase();
    } else if (o.choices!.some((c) => c.value !== null && c.value === v)) out[o.id] = v as string;
  }
  return out as Chosen;
}
/** The patch that puts every option of theme `id` back to the theme's own. */
export const resetPatch = (id: string) => Object.fromEntries(themeOptions(id, { scheme: true }).map((o) => [o.key, null]));

/** The light or dark chosen for theme `id` (`settings.themes`), or null: the system's. */
export function schemeOf(settings: unknown, id: string | null | undefined): 'light' | 'dark' | null {
  const own = id && settings && typeof settings === 'object' ? (settings as { themes?: Record<string, unknown> }).themes?.[id] : null;
  const v = own && typeof own === 'object' && PACKAGE_THEMES.includes(id!) ? (own as Record<string, unknown>)[optionKey('scheme')] : null;
  return v === 'light' || v === 'dark' ? v : null;
}

/** What was chosen for theme `id` (`settings.themes`). */
export const chosenOf = (settings: unknown, id: string): Chosen => chosenFor(id, (settings as { themes?: Record<string, unknown> } | null)?.themes?.[id]);

/** The accent chosen for theme `id` as Margin's own pages draw it: to be read on their light and their dark (a CSS color);
 *  null: none chosen, theirs. `space`: the color of the space shown. */
export function pageAccent(id: string, saved: unknown, space: string | null | undefined): string | null {
  const { accent } = chosenFor(id, saved);
  const rgb = hexToRgb((accent === 'space' ? space : accent) ?? '');
  if (!rgb) return null;
  const [l, c, h] = oklchOf(rgb);
  return `light-dark(${rgbToHex(oklch(Math.min(l, 0.5), c, h))},${rgbToHex(oklch(Math.max(l, 0.78), Math.min(c, 0.14), h))})`;
}

// ---- how much of a space's color ----------------------------------------------------------------------------------

/** A ground's share of the space's color (0 to 1) with `tint` chosen, where the theme's own is `own`. */
export function tintShare(own: number, tint: Chosen['tint']): number {
  return tint === 'none' ? 0 : tint === 'more' ? own + 0.14 : tint === 'most' ? own + 0.28 : own;
}
/** The space's color as more of it is taken: never darker than so on a light ground, nor lighter on a dark one, and not
 *  as strong, so that what's written there is read as well as with less of it. [lightness, chroma] of oklch. */
const HELD = { light: 0.8, dark: 0.4, chroma: 0.13 } as const;
export function heldColor(space: Rgb, tint: Chosen['tint'], dark: boolean): Rgb {
  if (tint !== 'more' && tint !== 'most') return space;
  const [l, c, h] = oklchOf(space);
  return oklchExtended(dark ? Math.min(l, HELD.dark) : Math.max(l, HELD.light), Math.min(c, HELD.chroma), h);
}
/** The same in a style sheet, of the color `space` (a `var()`). */
const held = (space: string, tint: Chosen['tint'], dark: boolean) => (tint !== 'more' && tint !== 'most' ? space : `oklch(from ${space} ${dark ? `min(l, ${HELD.dark})` : `max(l, ${HELD.light})`} min(c, ${HELD.chroma}) h)`);
const both = (space: string, tint: Chosen['tint']) => (tint !== 'more' && tint !== 'most' ? space : `light-dark(${held(space, tint, false)}, ${held(space, tint, true)})`);
const isDark = (hex: string) => oklchOf(hexToRgb(hex)!)[0] < 0.5;
/** Material's many surfaces, each its own share: kept apart by as many times as much instead. */
export const TONES = { none: 0, more: 2.2, most: 3.4 } as const;
/** Neubrutalism's light ground, a color of its own lightness and at most so strong. */
export const SOFT = { none: [0.955, 0.012], more: [0.86, 0.14], most: [0.82, 0.18] } as const;

// ---- a theme's sheet with them --------------------------------------------------------------------------------------

const round = (n: number) => String(Math.round(n * 10) / 10);
const eachPx = (value: string, f: (n: number) => number) => value.replace(/(\d*\.?\d+)px/g, (_, n) => `${round(f(Number(n)))}px`);
/** A color dark enough for the white these themes write on it. */
const under = (hex: string, most: number) => { const [l, c, h] = oklchOf(hexToRgb(hex)!); return l <= most ? hex : rgbToHex(oklch(most, c, h)); };
/** Black or white, whichever is read on it. */
const onto = (hex: string) => (oklchOf(hexToRgb(hex)!)[0] > 0.67 ? '#000' : '#fff');

type Change = (value: string) => string;
/** What each declaration becomes, by its name. */
function changes(id: string, c: Chosen): Map<string, Change[]> {
  const out = new Map<string, Change[]>();
  const on = (names: string[], f: Change) => { for (const n of names) out.set(n, [...(out.get(n) ?? []), f]); };
  const look = arcadiaBuilt(id) && id !== 'arcadia';
  if (c.text) {
    const k = TEXT[c.text];
    const size = (n: number) => (n > 0 && n < TITLE ? n * k : n);
    on(['font-size', '--k-size'], (v) => eachPx(v, size));
    // (`font`: its size only, never the line's height after the /, which is often a row's.)
    on(['font'], (v) => v.replace(/(^|\s)(\d*\.?\d+)px/, (_, a, n) => `${a}${round(size(Number(n)))}px`));
  }
  if (c.rows) on(['--row-h', '--k-row'], (v) => eachPx(v, (n) => n * ROWS[c.rows!]));
  if (c.tiles) on(['--tile-h', '--k-tile'], (v) => eachPx(v, (n) => n * TILES[c.tiles!]));
  if (c.corners) {
    const k = CORNERS[c.corners];
    const corner = (n: number) => (k <= 1 || n > 99 ? n * k : Math.min(Math.max(MOST_CORNER, n), n * k));
    on(['border-radius', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
      '--k-r', '--k-r-field', '--k-r-card', '--frame-radius', '--float-radius', '--card-radius', '--radius', '--m-toolbar-radius'], (v) => eachPx(v, corner));
    on(['clip-path'], (v) => v.replace(/round ([^)]*)/g, (_, r) => `round ${eachPx(r, corner)}`));
  }
  if (c.font) {
    const font = FONTS[c.font];
    // The theme's own text: the face its root has. Its titles' and its labels' other faces, and code's, stay.
    const text = /^\s*("Space Grotesk"|"Pixelify Sans"|-apple-system|system-ui)/;
    on(['font-family'], (v) => (text.test(v) ? font : v));
    on(['font'], (v) => v.replace(/^(.*?\d(?:px|em)(?:\/[\w.%]+)?\s+)(.+)$/, (all, head, face) => (text.test(face) ? head + font : all)));
    on(['--k-font', '--font'], () => font);
  }
  if (c.gap !== undefined) {
    const px = `${c.gap}px`, more = Math.max(0, c.gap - 8);
    on(['--frame-inset', '--card-inset', '--gutter', '--inset'], (v) => (/^\s*\d+px\s*$/.test(v) && v.trim() !== '0px' ? px : v));
    // (Crowd's and Metro's have none of their own.)
    if (GAPS[id] === 0) on(['--frame-inset'], () => px);
    on(['--gap'], (v) => (id === 'pixel' && v.trim() === '18px' ? `${c.gap! + 2}px` : id === 'liquid-glass' && v.trim() === '8px' ? px : v));
    if (id === 'pixel') on(['--frame-top'], (v) => v.replace('8px', px));
    // Beside the sidebar, whose own edge is 8 px in already.
    if (arcadiaBuilt(id)) on(['--card-left'], (v) => v.replace('calc(var(--width) + ', `calc(${more}px + var(--width) + `));
    if (id === 'material') on(['--card-left'], (v) => (v.trim() === 'var(--width)' ? `calc(var(--width) + ${more}px)` : v));
  }
  if (c.accent) {
    const own = c.accent === 'space' ? null : c.accent;
    if (look) {
      on(['--k-own'], () => (own ? '0%' : '100%'));
      on(['--k-accent'], (v) => own ?? v);
      const strong = own ? under(own, 0.5) : 'color-mix(in srgb, var(--space-color) 78%, #000)';
      if (id === 'blocks') on(['--blue'], () => strong);
      if (id === 'luna') on(['--k-active'], () => strong);
    } else if (id === 'arcadia' || id === 'liquid-glass') {
      const space = id === 'arcadia' ? 'var(--space-shown)' : 'var(--space)';
      on(['--accent'], () => own ?? space);
      on(['--on-accent'], (v) => (own ? onto(own) : v));
      // (What's chosen in Arcadia's command bar is the space's color: the accent's, once there's one.)
      if (own && id === 'arcadia') {
        on(['--pick-ink'], () => onto(own));
        on(['background'], (v) => (v.includes('var(--space-color) 86%') ? own : v));
        on(['color'], (v) => (v.trim() === 'var(--space-color)' ? own : v));
      }
    } else if (own) {
      const space = /var\(--space(-color)?\)/g;
      on(['--tint-strong', '--accent-hi', '--accent', '--accent-ink', '--primary', '--on-primary', '--primary-container', '--on-primary-container',
        '--secondary-container', '--on-secondary-container', '--inverse-primary', '--load-tile', '--load-ring'], (v) => v.replace(space, own));
    }
  }
  if (c.tint) {
    const t = c.tint;
    const share = (own: string) => round(tintShare(Number(own) / 100, t) * 100);
    // A share of a space's color over a plain light or dark: `color-mix(in srgb, var(--space) 13%, #eef0f3)`.
    const over = /(var\(--[\w-]+\)) (\d{1,2})%,\s*(#[0-9a-f]{6})/gi;
    const mixed = (names: string[], n: (own: string) => string) => on(names, (v) => v.replace(over, (_, s, own, plain) => `${held(s, t, isDark(plain))} ${n(own)}%, ${plain}`));
    // A plain ground with some of it mixed in, and the one a space sliding in brings.
    const paint = painted(id, c) ?? ((hex: string) => hex);
    const plain = (hexes: string[], names: string[]) => {
      const mine = new Set(hexes.map(paint));
      for (const [n, s] of [...names.map((x) => [x, 'var(--space)']), ['--ground-to', 'var(--space-to)']]) on([n], (v) => (mine.has(v.trim()) ? `color-mix(in srgb, ${held(s, t, isDark(v.trim()))} ${share('0')}%, ${v.trim()})` : v));
    };
    if (id === 'arcadia') {
      // (Its light and its dark are one color, `--base`: the space's, as each takes it, stands beside it.)
      on(['--base'], (v) => `${v};--held:${both('var(--space-color)', t)}`);
      on(['--base-to'], (v) => `${v};--held-to:${v.trim()[0] === '#' ? held('var(--space-to)', t, isDark(v.trim())) : both('var(--space-to)', t)}`);
      on(['--frame-own'], (v) => v.replace('var(--space-color) 30%', `var(--held) ${share('30')}%`));
      on(['--frame-to'], (v) => v.replace('var(--space-to) 30%', `var(--held-to) ${share('30')}%`));
      on(['background'], (v) => v.replace('var(--card-color) 30%', `${both('var(--card-color)', t)} ${share('30')}%`));
    } else if (look) {
      on(['--k-tint', '--k-tint-dark'], (v) => v.replace(/(\d+)%/, (_, own) => `${share(own)}%`));
      on(['--frame-own', '--k-to-light', '--k-to-dark'], (v) => v.replace(/(var\(--space-(?:color|to)\)) var\(--k-tint(-dark)?\)/g, (_, s, dark = '') => `${held(s, t, !!dark)} var(--k-tint${dark})`));
    } else if (id === 'liquid-glass') mixed(['--ground', '--ground-to'], share);
    else if (id === 'material') mixed(['--surface', '--sc-lowest', '--sc-low', '--sc', '--sc-high', '--sc-highest', '--frame-to', '--float-to', '--frame-solid-to'], (own) => round(Number(own) * TONES[t]));
    else if (id === 'neubrutalism') {
      const [l, most] = SOFT[t];
      on(['--tint', '--ground-to'], (v) => v.replace(/ 0?\.9 min\(c, 0?\.1\) h/, ` ${l} min(c, ${most}) h`));
      if (t !== 'none') plain(['#16151a'], ['--ground']);
    } else if (id === 'pixel') plain(['#f3eee2', '#1d1b36'], ['--ground', '--paper']);
  }
  return out;
}

/** A theme's checked style sheet with what's chosen in it. The same text for a theme with nothing chosen. */
export function tunedCss(sheet: string, id: string, chosen: Chosen): string {
  const css = ownCss(sheet, id, chosen); // (first: a color the person picked isn't painted over)
  const by = changes(id, chosen);
  const text = by.size ? css.replace(/(?<=[{;])([\w-]+):([^;{}]*)/g, (all, name: string, value: string) => {
    const own = by.get(name);
    return own ? `${name}:${own.reduce((v, f) => f(v), value)}` : all;
  }) : css;
  return chosen.shadow || chosen.tiles ? text + rules(id, chosen) : text;
}

/** The two that are rules of their own: the page's shadow, and the icons in smaller or bigger tiles. */
function rules(id: string, c: Chosen): string {
  let out = '';
  if (c.tiles) out += `.favorite-tile :is(.avatar,.fav){zoom:${c.tiles === 'large' ? 1.25 : 0.9}}`;
  if (c.shadow) {
    const s = SHADOWS[c.shadow];
    if (id === 'neubrutalism') out += `.nb .page{--card-shadow:${c.shadow === 'none' ? '0 0 #0000' : s}!important}`;
    else if (id === 'liquid-glass') out += c.shadow === 'none' ? '.lg .page{--page-edge:transparent}' : `.lg .page:not([m-split])::after{content:"";position:absolute;inset:-1px;border-radius:inherit;box-shadow:${s};pointer-events:none}`;
    else {
      const root = arcadiaBuilt(id) ? '.arcadia' : '.m3';
      const shown = `${root}:is(.framed,:not([data-sidebar="hidden"],[data-sidebar="peek"]))`;
      out += `${shown} .page:not([m-resize-clipped])~.card-edge,${shown} .page[m-resize-clipped]::after{box-shadow:${s}!important}`;
    }
  }
  return out;
}
