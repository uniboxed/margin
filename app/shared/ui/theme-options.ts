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
import { wornId, type Worn } from './theme-names.ts';
import { hexToRgb, oklch, oklchExtended, oklchOf, rgbToHex, type Rgb } from './color.ts';
import { BLANK, isPackaged, PACKAGE_THEMES } from './themes/packages.ts';
import { madePalette, madeSheet, madeTint, madeValues, type MadeValues } from './theme-made.ts';
import { fieldsFor, fieldValue } from './theme-fields.ts';
import { repainted, spaceStepped, wallsOf } from './theme-repaint.ts';
import { hasSteps, type Steps } from './theme-steps.ts';
import { colorHex } from './palette.ts';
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
  /** A background of the person's own (a color's name, or `#rrggbb`), and the color steps (ui/theme-repaint.ts). */
  ground?: string,
  steps?: Steps,
  /** On the window under a made theme: everything that was asked for (ui/theme-made.ts). */
  made?: MadeValues,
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
const SHADOWS = {
  none: 'none',
  soft: '0 0 0 .5px rgb(0 0 0/.1),0 2px 12px rgb(0 0 0/.18)',
  deep: '0 0 0 .5px rgb(0 0 0/.12),0 1px 4px rgb(0 0 0/.18),0 6px 26px rgb(0 0 0/.34)',
} as const;

/** The room round the page card as each theme has it, in px: none for a theme whose page meets its bars. */
const GAPS: Readonly<Record<string, number>> = { arcadia: 8, pixel: 12, 'liquid-glass': 8, material: 8, crowd: 0, 'one-ui': 12, dots: 10, metro: 0, aero: 7, platinum: 14, ubuntu: 10, beos: 12, omarchy: 10, duolingo: 10, airbnb: 8, 'teenage-engineering': 6 };
/** Their page fills the window, and that's how it is. */
const FILLS = new Set(['carbon', 'plasma', 'vercel']);
/** (Its page has a hard shadow of 6 px, which stays inside the window.) */
const LEAST_GAP: Readonly<Record<string, number>> = { pixel: 6, platinum: 8, beos: 5 };
const MOST_GAP = 28;
/** Square all through (their corners are drawn so, a stepped one in Pixel's), so nothing to make rounder or squarer. */
const SQUARE = new Set(['pixel', 'blocks', 'carbon', 'metro', 'gray', 'luna', 'aqua',
  'omarchy', 'platinum', 'macintosh', 'nextstep', 'beos', 'dos']);
/** The page's edge is a line of the theme's own, drawn as its shadow: nothing to make softer. */
const LINED = new Set(['pixel', 'blocks', 'gray', 'aero', 'plasma', 'platinum', 'beos', 'omarchy', 'macintosh', 'dos', 'duolingo']);
/** No shadow of their own. */
const FLAT = new Set(['material', 'carbon', 'luna', 'metro', 'vercel']);
/** Favorites that are tiles (the others' are rows, as high as the rest). */
const TILED = new Set(['arcadia', 'pixel', 'liquid-glass', 'material', 'blocks', 'crowd', 'one-ui', 'dots', 'metro', 'shadcn', 'carbon', 'aqua', 'fluent',
  'omarchy', 'ubuntu', 'plasma', 'platinum', 'macintosh', 'nextstep', 'beos',
  'vercel', 'airbnb', 'duolingo', 'teenage-engineering', 'raycast']);
/** The accent these start with is their own or the Mac's, not the space's color. */
const OWN_ACCENT = new Set(['arcadia', 'liquid-glass', 'blocks', 'dots', 'aqua', 'aero', 'gray',
  'omarchy', 'ubuntu', 'plasma', 'platinum', 'macintosh', 'nextstep', 'beos', 'dos',
  'linear', 'vercel', 'airbnb', 'duolingo', 'teenage-engineering', 'raycast']);
/** No space's color in the ground these start with. */
const PLAIN_GROUND = new Set(['pixel', 'blocks', 'metro', 'gray', 'ubuntu', 'plasma', 'macintosh', 'nextstep', 'beos', 'dos',
  'linear', 'vercel', 'airbnb', 'duolingo', 'teenage-engineering']);

/** Drawn in cells, as a text screen: one size of letters, rows of whole points (its own `lines`), eight papers for a space's color. */
const CELLS = new Set(['dos']);

/** The key an option is kept under. (A function said so, not a constant: ui/theme-fields.ts and this file read each other.) */
export function optionKey(id: OptionId) { return `margin${id[0].toUpperCase()}${id.slice(1)}`; }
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
        const paint = value === null ? null : painted(id, { [o.id]: value });
        return { value, name, ...(o.sample && { colors: o.sample.map((c) => paint?.(c) ?? c) }) };
      }) });
    }
    add('accent', 'Accent color', 'accent', { help: 'On buttons, switches and what’s chosen.', choices: OWN_ACCENT.has(id) ? [{ value: null, name: 'Theme’s own' }, { value: 'space', name: 'The space’s color' }] : [{ value: null, name: 'The space’s color' }] });
    if (!CELLS.has(id)) add('tint', 'Space’s color in the window', 'choice', { choices: pick('Normal', ['more', 'More'], ['most', 'Most'])(PLAIN_GROUND.has(id) ? [] : [['none', 'None']]) });
    add('font', 'Font', 'choice', { choices: pick('Theme’s own', ...([['system', 'System'], ['rounded', 'Rounded'], ['serif', 'Serif'], ['mono', 'Mono']] as [string, string][]).filter(([f]) => f !== 'system' || !['arcadia', 'liquid-glass'].includes(id)))([]) });
  }
  if (!CELLS.has(id)) add('text', 'Text size', 'choice', { choices: pick('Normal', ['large', 'Large'], ['larger', 'Larger'])([['small', 'Small']]) });
  if (known) {
    if (id !== 'blocks' && !CELLS.has(id)) add('rows', 'Row height', 'choice', { choices: pick('Normal', ['roomy', 'Roomy'])([['compact', 'Compact']]) });
    if (TILED.has(id)) add('tiles', 'Favorites', 'choice', { choices: pick('Normal', ['large', 'Large'])([['small', 'Small']]) });
    if (!SQUARE.has(id)) add('corners', 'Corners', 'choice', { choices: pick('Normal', ['more', 'More'])([['square', 'Square'], ['less', 'Less']]) });
    if (id in GAPS) add('gap', 'Space around the page', 'px', { min: LEAST_GAP[id] ?? 0, max: MOST_GAP, own: GAPS[id] });
    if (!LINED.has(id)) add('shadow', 'Shadow around the page', 'choice', { choices: FLAT.has(id) ? pick('None', ['soft', 'Soft'], ['deep', 'Deep'])([]) : pick('Normal', ['soft', 'Soft'], ['deep', 'Deep'])([['none', 'None']]) });
  }
  return out;
}

/** What's chosen for theme `id` in its saved settings, each checked: only what it offers, only values it has. */
export function chosenFor(id: string, saved: unknown): Chosen {
  const out: Record<string, string | number> = {};
  if (BLANK.includes(id)) {
    const made = madeValues(saved), { light, text } = made; // (An always-dark wall has its own colors.)
    return { ...(light && { scheme: light }), ...(text && { text }), made } as Chosen;
  }
  if (!saved || typeof saved !== 'object') return out;
  const s = saved as Record<string, unknown>;
  for (const o of themeOptions(id, { scheme: true })) {
    const v = s[o.key];
    if (v == null) continue;
    if (o.kind === 'px') {
      if (typeof v === 'number' && Number.isFinite(v) && v >= o.min! && v <= o.max! && Math.round(v) !== o.own) out[o.id] = Math.round(v);
    } else if (o.kind === 'accent') {
      const color = v === 'space' && o.choices!.some((c) => c.value === 'space') ? v : colorHex(v); // (by its name too: ui/palette.ts)
      if (color) out[o.id] = color;
    } else if (o.choices!.some((c) => c.value !== null && c.value === v)) out[o.id] = v as string;
  }
  const { ground, steps } = colored(id, s);
  return { ...out, ...(ground && { ground }), ...(steps && { steps }) } as Chosen;
}
const COLORED = ['ground', 'warmth', 'strength', 'depth'];
/** The background and the color steps kept for theme `id`, where it takes them (ui/theme-fields.ts). */
function colored(id: string, s: Record<string, unknown>): { ground?: string, steps?: Steps } {
  if (!Object.keys(s).some((k) => /^margin(Ground|Warmth|Strength|Depth|Less)/.test(k))) return {};
  const steps: { -readonly [k in keyof Steps]: Steps[k] } & { less: Record<string, number> } = { less: {} };
  let ground: string | undefined;
  for (const f of fieldsFor(id)) {
    const less = f.id.startsWith('less.');
    if (f.group !== 'colors' || !(less || COLORED.includes(f.id)) || s[f.key] == null) continue;
    const v = fieldValue(f, s[f.key]);
    if (v === null || v === f.own) continue;
    if (f.id === 'ground') ground = String(v); else if (less) steps.less[f.id.slice(5)] = Number(v); else steps[f.id as 'warmth' | 'strength' | 'depth'] = Number(v);
  }
  return { ...(ground && { ground }), ...(hasSteps(steps) && { steps }) };
}
/** The patch that puts every option of theme `id` back to the theme's own. */
export const resetPatch = (id: string) => Object.fromEntries([...themeOptions(id, { scheme: true }), ...fieldsFor(id)].map((o) => [o.key, null]));

/** The light or dark chosen for a theme (`settings.themes`), or null: the system's. */
export function schemeOf(settings: unknown, theme: Worn | null | undefined): 'light' | 'dark' | null {
  const own = theme && settings && typeof settings === 'object' ? (settings as { themes?: Record<string, unknown> }).themes?.[wornId(theme)] : null;
  const v = own && typeof own === 'object' && isPackaged(theme!.id) ? (own as Record<string, unknown>)[optionKey('scheme')] : null;
  return v === 'light' || v === 'dark' ? v : null;
}

/** What was chosen for a theme (`settings.themes`). */
export const chosenOf = (settings: unknown, theme: Worn): Chosen => chosenFor(theme.id, (settings as { themes?: Record<string, unknown> } | null)?.themes?.[wornId(theme)]);

/** Whether any of the window is left round the page with the sidebar hidden, in `theme` as `settings` has its room there:
 *  with none the page fills the window, as with the frame off, and the sidebar out over it is a panel of its own. (Omarchy's
 *  page has a line of its own round it; `worn`: the name its options are kept under, where that's another than its own.) */
export function roomRoundPage(theme: { id: string, worn?: string } | null | undefined, settings: unknown): boolean {
  if (!theme || theme.id === 'omarchy') return true;
  if (FILLS.has(theme.id)) return false;
  const { id, worn = id } = theme, own = GAPS[id], gap = (settings as { themes?: Record<string, any> } | null | undefined)?.themes?.[worn]?.[optionKey('gap')];
  if (BLANK.includes(id)) return typeof gap !== 'number' || Math.round(gap) !== 0;
  return own === undefined || Math.round(typeof gap === 'number' && gap >= (LEAST_GAP[id] ?? 0) && gap <= MOST_GAP ? gap : own) > 0;
}

/** The accent chosen for theme `id` as Margin's own pages draw it: to be read on their light and their dark (a CSS color);
 *  null: none chosen, theirs. `space`: the color of the space shown. */
export function pageAccent(id: string, saved: unknown, space: string | null | undefined): string | null {
  const { accent, made } = chosenFor(id, saved);
  if (made && made.accent !== 'space') return `light-dark(${madePalette(made, false).on.accent},${madePalette(made, true).on.accent})`;
  const rgb = hexToRgb((made || accent === 'space' ? space : accent) ?? '');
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
/** (`deep`: the light side's ground is a dark one too.) */
const both = (space: string, tint: Chosen['tint'], deep: boolean) => (tint !== 'more' && tint !== 'most' ? space : `light-dark(${held(space, tint, deep)}, ${held(space, tint, true)})`);
/** Looks whose desktop is dark in light mode too. */
const DARK_DESK = new Set(['platinum']);
const isDark = (hex: string) => oklchOf(hexToRgb(hex)!)[0] < 0.5;
/** Material's many surfaces, each its own share: kept apart by as many times as much instead. */
export const TONES = { none: 0, more: 2.2, most: 3.4 } as const;

// ---- a theme's sheet with them --------------------------------------------------------------------------------------

const round = (n: number) => String(Math.round(n * 10) / 10);
const eachPx = (value: string, f: (n: number) => number) => value.replace(/(\d*\.?\d+)px/g, (_, n) => `${round(f(Number(n)))}px`);
/** A color dark enough for the white these themes write on it. */
const under = (hex: string, most: number) => { const [l, c, h] = oklchOf(hexToRgb(hex)!); return l <= most ? hex : rgbToHex(oklch(most, c, h)); };
/** Black or white, whichever is read on it. */
const onto = (hex: string) => (oklchOf(hexToRgb(hex)!)[0] > 0.67 ? '#000' : '#fff');

/** The names of what the shared options change: a theme's variables, and the properties whose px they change. What a look
 *  draws itself keeps to them, or the option does nothing there (scripts/look-parts.ts `optionsLostBy`). */
export const OPTION_NAMES = {
  text: ['font-size', '--k-size'],
  rows: ['--row-h', '--k-row'],
  tiles: ['--tile-h', '--k-tile'],
  corners: ['border-radius', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
    '--k-r', '--k-r-field', '--k-r-card', '--frame-radius', '--float-radius', '--card-radius', '--panel-radius', '--radius', '--panel-r', '--out', '--in', '--m-toolbar-radius'],
  font: ['--k-font', '--font'],
  gap: ['--frame-inset'],
} as const;

type Change = (value: string) => string;
/** What each declaration becomes, by its name. */
function changes(id: string, c: Chosen): Map<string, Change[]> {
  const out = new Map<string, Change[]>();
  const on = (names: readonly string[], f: Change) => { for (const n of names) out.set(n, [...(out.get(n) ?? []), f]); };
  const look = id !== 'arcadia';
  if (c.text) {
    const k = TEXT[c.text];
    const size = (n: number) => (n > 0 && n < TITLE ? n * k : n);
    on(OPTION_NAMES.text, (v) => eachPx(v, size));
    // (`font`: its size only, never the line's height after the /, which is often a row's.)
    on(['font'], (v) => v.replace(/(^|\s)(\d*\.?\d+)px/, (_, a, n) => `${a}${round(size(Number(n)))}px`));
  }
  if (c.rows) on(OPTION_NAMES.rows, (v) => eachPx(v, (n) => n * ROWS[c.rows!]));
  if (c.tiles) on(OPTION_NAMES.tiles, (v) => eachPx(v, (n) => n * TILES[c.tiles!]));
  if (c.corners) {
    const k = CORNERS[c.corners];
    const corner = (n: number) => (k <= 1 || n > 99 ? n * k : Math.min(Math.max(MOST_CORNER, n), n * k));
    on(OPTION_NAMES.corners, (v) => eachPx(v, corner));
    on(['clip-path'], (v) => v.replace(/round ([^)]*)/g, (_, r) => `round ${eachPx(r, corner)}`));
  }
  if (c.font) {
    const font = FONTS[c.font];
    // The theme's own text: the face its root has. Its titles' and its labels' other faces, and code's, stay.
    const text = /^\s*(-apple-system|system-ui)/;
    on(['font-family'], (v) => (text.test(v) ? font : v));
    on(['font'], (v) => v.replace(/^(.*?\d(?:px|em)(?:\/[\w.%]+)?\s+)(.+)$/, (all, head, face) => (text.test(face) ? head + font : all)));
    on(OPTION_NAMES.font, () => font);
  }
  if (c.gap !== undefined) {
    const px = `${c.gap}px`, more = Math.max(0, c.gap - Math.max(8, GAPS[id]));
    on(OPTION_NAMES.gap, (v) => (/^\s*\d+px\s*$/.test(v) && v.trim() !== '0px' ? px : v));
    // (Transit's and Metro's have none of their own.)
    if (GAPS[id] === 0) on(OPTION_NAMES.gap, () => px);
    // Beside the sidebar, whose own edge is as far in already.
    on(['--card-left'], (v) => v.replace('calc(var(--width) + ', `calc(${more}px + var(--width) + `));
  }
  if (c.accent) {
    const own = c.accent === 'space' ? null : c.accent;
    if (id === 'material') {
      // (Its roles are all made from the one color: from this one instead.)
      on(['--primary', '--on-primary', '--primary-container', '--on-primary-container', '--secondary-container', '--on-secondary-container', '--tertiary-container', '--on-tertiary-container'],
        (v) => (own ? v.replaceAll('var(--space-color)', own) : v));
    } else if (look) {
      on(['--k-own'], () => (own ? '0%' : '100%'));
      on(['--k-accent'], (v) => own ?? v);
      const strong = own ? under(own, 0.5) : 'color-mix(in srgb, var(--space-color) 78%, #000)';
      if (id === 'blocks') on(['--blue'], () => strong);
      if (id === 'luna') on(['--k-active'], () => strong);
      // (Its one accent, as a border, as words and under them: dark enough on its light, light enough on its dark.)
      if (id === 'omarchy') on(['--o-accent', '--o-ink', '--o-block'], () => accentOn(own));
      // (Its red, under white signs and words.)
      if (id === 'airbnb') { on(['--a-red', '--a-main'], () => `oklch(from ${own ?? 'var(--space-color)'} min(l,.54) c h)`); on(['--a-red-ink'], () => accentOn(own)); }
      // (What's lit in Nothing OS, with a word on it here and there.)
      if (id === 'dots') { on(['--lit'], () => accentOn(own)); on(['--on-lit'], () => 'light-dark(#ffffff,#0b0b0c)'); }
    } else {
      on(['--accent'], () => own ?? 'var(--space-shown)');
      on(['--on-accent'], (v) => (own ? onto(own) : v));
      // (What's chosen in its command bar is the space's color: the accent's, once there's one.)
      if (own) {
        on(['--pick-ink'], () => onto(own));
        on(['background'], (v) => (v.includes('var(--space-color) 86%') ? own : v));
        on(['color'], (v) => (v.trim() === 'var(--space-color)' ? own : v));
      }
    }
  }
  if (c.tint || c.made && madeTint(c.made)) {
    // Made themes already set the share. Hold the space's color to the same light as their wall, even at 16%.
    const t = c.tint ?? 'more', walls = wallsOf(c.ground), deep = c.made ? madePalette(c.made, false).deep : walls ? walls.deep : DARK_DESK.has(id);
    const share = (own: string) => round(tintShare(Number(own) / 100, t) * 100);
    if (id === 'arcadia') {
      // (Its light and its dark are one color, `--base`: the space's, as each takes it, stands beside it.)
      on(['--base'], (v) => `${v};--held:${both('var(--space-color)', t, deep)}`);
      on(['--base-to'], (v) => `${v};--held-to:${v.trim()[0] === '#' ? held('var(--space-to)', t, isDark(v.trim())) : both('var(--space-to)', t, deep)}`);
      on(['--frame-own'], (v) => v.replace(/var\(--space-color\) (\d+)%/, (_, own) => `var(--held) ${share(own)}%`));
      on(['--frame-to'], (v) => v.replace(/var\(--space-to\) (\d+)%/, (_, own) => `var(--held-to) ${share(own)}%`));
      on(['background'], (v) => v.replace('var(--card-color) 30%', `${both('var(--card-color)', t, deep)} ${share('30')}%`));
    } else {
      // (Material's many surfaces, each its own share: kept apart by as many times as much instead.)
      const more = id === 'material' ? (own: string) => round(Number(own) * TONES[t]) : share;
      if (!c.made) on(['--k-tint', '--k-tint-dark'], (v) => v.replace(/(\d*\.?\d+)%/, (_, own) => `${more(own)}%`));
      if (id === 'material') on(['--sc-lowest', '--sc', '--sc-high', '--sc-highest'], (v) => v.replace(/(var\([\w-]+\)) (\d{1,2})%,\s*(#[0-9a-f]{6})/gi, (_, s, own, plain) => `${held(s, t, isDark(plain))} ${more(own)}%, ${plain}`));
      on(['--frame-own', '--k-to-light', '--k-to-dark'], (v) => v.replace(/(var\(--space-(?:color|to)\)) var\(--k-tint(-dark)?\)/g, (_, s, dark = '') => `${held(s, t, !!dark || deep)} var(--k-tint${dark})`));
    }
  }
  return out;
}

/** An accent to be read on a light and on a dark ground: `own`, else the space's color. */
function accentOn(own: string | null): string {
  if (!own) return 'light-dark(oklch(from var(--space-color) min(l,.48) min(c,.15) h),oklch(from var(--space-color) max(l,.76) min(c,.14) h))';
  const [l, c, h] = oklchOf(hexToRgb(own)!);
  return `light-dark(${rgbToHex(oklch(Math.min(l, 0.48), c, h))},${rgbToHex(oklch(Math.max(l, 0.76), Math.min(c, 0.14), h))})`;
}

/** A theme's checked style sheet with what's chosen in it. The same text for a theme with nothing chosen. `recipes`: what a
 *  made theme is drawn with (its package's own: ui/theme-made.ts `readRecipes`). */
export function tunedCss(sheet: string, id: string, chosen: Chosen, recipes?: ReadonlyMap<string, string>): string {
  const css = chosen.made ? sheet + madeSheet(chosen.made, recipes ?? new Map()) : repainted(ownCss(sheet, id, chosen), id, chosen); // (first: a color the person picked isn't painted over)
  const by = changes(id, chosen);
  const text = by.size ? css.replace(/(?<=[{;])([\w-]+):([^;{}]*)/g, (all, name: string, value: string) => {
    const own = by.get(name);
    return own ? `${name}:${own.reduce((v, f) => f(v), value)}` : all;
  }) : css;
  const done = spaceStepped(text, chosen.steps);
  return chosen.shadow || chosen.tiles ? done + rules(id, chosen) : done;
}

/** The two that are rules of their own: the page's shadow, and the icons in smaller or bigger tiles. */
function rules(id: string, c: Chosen): string {
  let out = '';
  if (c.tiles) out += `.favorite-tile :is(.avatar,.fav){zoom:${c.tiles === 'large' ? 1.25 : 0.9}}`;
  if (c.shadow) {
    const s = SHADOWS[c.shadow];
    const shown = '.arcadia:is(.framed,:not([data-sidebar="hidden"],[data-sidebar="peek"]))';
    out += `${shown} .page:not([m-resize-clipped])~.card-edge,${shown} .page[m-resize-clipped]::after{box-shadow:${s}!important}`;
  }
  return out;
}
