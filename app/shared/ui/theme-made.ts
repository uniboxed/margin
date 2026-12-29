// A made theme: somebody's wish as values of the fields (ui/theme-fields.ts), drawn on the blank window
// (ui/themes/blank/: Arcadia's window put together as the looks are, with nothing of its own). What it's made of:
// - two colors and what's worked out from them (ui/palette.ts), sizes and letters: the sheet's first rule, `tokens`;
// - a recipe for each thing that is drawn some way (blank/recipes/<field>-<value>.css): tabs as cassettes, favorites as
//   stamps, panels of paper, a dock. The tokens are all they take, so any goes with any;
// - the shape of the window, as classes on its root (`madeShapes`), and a set of icons put in the template (`wearIcons`).
// Its pattern (ui/theme-patterns.ts) lies on a sheet of its own round the page, `.wall`.
import { contrast, hexToRgb, lerp, oklch, oklchOf, rgbToHex } from './color.ts';
import { apart, colorHex, eveningOf, nightOf, palette, type Inks, type Palette } from './palette.ts';
import { FOOT_SHADE, footOf, patternOf, SHADE } from './theme-patterns.ts';
import { stepped, type Steps } from './theme-steps.ts';
import { FIELDS, fieldValue } from './theme-fields.ts';
import type { ThemeGround } from './theme-grounds.ts';

/** What was asked for, by field id: only what isn't the field's own. */
export type MadeValues = Readonly<Record<string, string | number>>;

/** A made theme's values from what's kept for it (`settings.themes[id]`), each checked. */
export function madeValues(saved: unknown): MadeValues {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>, out: Record<string, string | number> = {};
  for (const f of FIELDS) {
    const v = s[f.key] == null ? null : fieldValue(f, s[f.key]);
    if (v !== null && v !== f.own) out[f.id] = v;
  }
  return out;
}
type Full = Record<string, any>;
let own: Full | null = null; // (worked out as it's asked for: ui/theme-fields.ts and this file read each other)
/** Values by their fields' names as they're kept (`settings.themes[id]`). */
export const keptValues = (v: MadeValues): Record<string, string | number> => Object.fromEntries(FIELDS.filter((f) => f.id in v).map((f) => [f.key, v[f.id]]));
const full = (v: MadeValues): Full => ({ ...(own ??= Object.fromEntries(FIELDS.map((f) => [f.id, f.own]))), ...v });

// ---- letters ----

/** The Mac's faces by name, each with what stands in where it's missing. `size`: how big it has to be to look like the others. */
const FACES: Readonly<Record<string, { stack: string, size: number, weight?: number, bold?: number }>> = {
  system: { stack: 'system-ui, sans-serif', size: 13.5 },
  rounded: { stack: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif', size: 13.5, weight: 500, bold: 700 },
  serif: { stack: 'ui-serif, "New York", Georgia, serif', size: 14, weight: 430 },
  typewriter: { stack: '"American Typewriter", "Courier New", Courier, monospace', size: 13.5, weight: 400 },
  handwritten: { stack: '"Bradley Hand", "Segoe Print", Noteworthy, "Comic Sans MS", cursive', size: 16, weight: 700, bold: 700 },
  mono: { stack: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', size: 12.5 },
  condensed: { stack: '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", sans-serif', size: 15, weight: 500 },
  geometric: { stack: 'Futura, "Century Gothic", "Avenir Next", sans-serif', size: 13.5, weight: 500, bold: 500 },
  pixel: { stack: '"Ark Pixel", ui-monospace, monospace', size: 15, weight: 400, bold: 400 },
};
/** The faces of a space's name. `size`: times the size asked for. */
const NAMES: Readonly<Record<string, { stack: string, size: number, weight: number, space?: string }>> = {
  rounded: { stack: FACES.rounded.stack, size: 1, weight: 800 }, serif: { stack: FACES.serif.stack, size: 1.05, weight: 700 },
  typewriter: { stack: FACES.typewriter.stack, size: 1, weight: 700 }, handwritten: { stack: FACES.handwritten.stack, size: 1.15, weight: 700 },
  condensed: { stack: FACES.condensed.stack, size: 1.2, weight: 700 }, pixel: { stack: '"Press Start 2P", "Ark Pixel", monospace', size: 0.72, weight: 400 },
  poster: { stack: 'Futura, "Century Gothic", "Avenir Next", sans-serif', size: 1.05, weight: 700, space: '-0.01em' }, elegant: { stack: 'Didot, "Bodoni 72", "Bodoni MT", Georgia, serif', size: 1.2, weight: 700 },
  slab: { stack: 'Rockwell, "Rockwell Nova", "American Typewriter", serif', size: 1.05, weight: 700 }, marker: { stack: '"Marker Felt", "Segoe Print", Noteworthy, cursive', size: 1.15, weight: 700 },
  chalk: { stack: 'Chalkduster, "Chalkboard SE", "Segoe Print", cursive', size: 0.98, weight: 400 }, engraved: { stack: 'Copperplate, "Copperplate Gothic Light", "Big Caslon", serif', size: 1.02, weight: 700, space: '.04em' },
  script: { stack: '"Snell Roundhand", "Segoe Script", "Apple Chancery", cursive', size: 1.35, weight: 700 }, heavy: { stack: 'Impact, Haettenschweiler, "Arial Black", sans-serif', size: 1.12, weight: 400, space: '.01em' },
};
const NAME_SIZE: Readonly<Record<string, number>> = { small: 14, normal: 18, large: 24, huge: 32 };

// ---- sizes ----

/** Rows, a card, a field, the page: how round each is. */
const CORNERS: Readonly<Record<string, [number, number, number, number]>> = { square: [0, 0, 0, 0], less: [4, 6, 5, 6], normal: [8, 12, 9, 10], more: [14, 20, 17, 18] };
const ROOM: Readonly<Record<string, [number, number]>> = { compact: [28, 0], normal: [32, 2], roomy: [36, 3], tall: [42, 5] };
/** What a tab drawn as a thing needs: its height at the least, and room to the next one. */
const THING: Readonly<Record<string, [number, number]>> = { pills: [0, 4], cards: [34, 6], folders: [38, 0], tickets: [36, 6], cassettes: [40, 7], stickers: [36, 8], books: [32, 2], keys: [34, 7], lines: [0, 0] };
/** The wall's rules and the rows on it have the same pitch, even in a slide. */
function spacing(v: Full) {
  const [row0, gap0] = ROOM[v.rows], [least, room] = THING[v.tabs] ?? [0, 0];
  const row = Math.max(row0, least + (v.rows === 'tall' ? 6 : v.rows === 'roomy' ? 2 : v.rows === 'compact' && least ? -3 : 0)), gap = v.between === 'none' ? Math.max(0, room - 3) : Math.max(gap0, room) + (v.between === 'more' ? 5 : 0);
  return { row, gap };
}
const TILE: Readonly<Record<string, number>> = { small: 34, normal: 42, large: 52 };
/** Favorites that need a size of their own to be what they are. */
const TILE_OF: Readonly<Record<string, number>> = { polaroids: 10, stamps: 4, tray: -6, bare: -6 };
/** How big a set's icons are drawn: the window's buttons, the ones in rows, the ones in menus. */
const MARKS: Readonly<Record<string, [number, number, number]>> = { plain: [16, 14, 16], thin: [17, 15, 17], round: [20, 14, 20], square: [16, 14, 16], solid: [16, 13, 16], etched: [16, 15, 16], dots: [18, 18, 18], pixel: [18, 12, 18], sketch: [20, 16, 20] };
const LINE: Readonly<Record<string, number>> = { none: 0, normal: 1, strong: 2 };
const SHADOW: Readonly<Record<string, string>> = { none: '0 0 #0000', soft: '0 8px 30px rgb(0 0 0/12%)', normal: '0 1px 7px rgb(0 0 0/22%)', deep: '0 10px 34px rgb(0 0 0/36%), 0 2px 6px rgb(0 0 0/24%)' };

// ---- colors ----

const stepsOf = (v: Full): Steps => ({ warmth: v.warmth, strength: v.strength, depth: v.depth, less: Object.fromEntries(FIELDS.filter((f) => f.id.startsWith('less.')).map((f) => [f.id.slice(5), v[f.id]])) });
const PLAIN = { ground: '#f3f1ec', accent: '#2b6be0' };
/** Its colors by day or by night. */
export function madePalette(values: MadeValues, dark: boolean): Palette {
  const v = full(values), steps = stepsOf(v), of = (id: string) => (v[id] === 'own' ? null : colorHex(v[id]));
  const day = of('ground') ?? PLAIN.ground, ground = (dark && of('groundNight')) || (!dark ? day : v.light === 'dark' ? eveningOf(day) : nightOf(day)), accent = (dark && of('accentNight')) || of('accent') || PLAIN.accent;
  const how = v.patternStrength === 'strong' ? 1.7 : v.patternStrength === 'faint' ? 0.5 : 1, shade = Math.max((SHADE[v.pattern as string] ?? 0) * how, FOOT_SHADE[v.foot as string] ?? 0);
  return palette(stepped(ground, steps), stepped(accent, { ...steps, depth: 0 }), dark, { shade, evening: v.light === 'dark' });
}
/** Four colors that go together, for things that come in several (books, stickers, folders): deep ones for light words, pale ones for ink. */
function four(p: Palette, dark: boolean): { deep: string[], pale: string[] } {
  const [, c, h] = oklchOf(hexToRgb(p.on.accent)!), [, gc, gh] = oklchOf(hexToRgb(p.ground)!);
  const gray = c < 0.03, hues = [h, gc > 0.03 ? gh : h + 150, h + 42, h - 48], chroma = gray ? 0.012 : 0.105, loud = !p.deep && !dark && gc > 0.11;
  // (Beside a loud wall the pale one of its own hue is lost: the one across from it instead. A pale yellow is only yellow when it's light.)
  const pale = (x: number, i: number) => { const at = i === 1 && loud ? x + 180 : x, yellow = apart(at, 100) < 26; return rgbToHex(oklch(dark ? 0.32 + i * 0.012 : gray ? 0.9 - i * 0.03 : yellow ? 0.935 : 0.89, gray ? 0.006 : dark ? 0.055 : yellow ? 0.1 : 0.07, at)); };
  return {
    deep: hues.map((x, i) => rgbToHex(oklch((dark ? 0.37 : 0.42) - (gray ? i * 0.055 : i === 2 ? 0.05 : 0), chroma * (i === 1 ? 0.8 : 1), x))),
    pale: hues.map(pale),
  };
}
const both = (light: string, dark: string) => (light === dark ? light : `light-dark(${light},${dark})`);
const see = (color: string, part: string) => `color-mix(in srgb,${color} ${part},transparent)`;

/** Whether a space's name stands over the favorites, as a page's title does. */
const titled = (v: Full) => v.nameSize === 'large' || v.nameSize === 'huge';
/** The classes on the window's root that lay it out so (looks/across.css, looks/base.css). */
export function madeShapes(values: MadeValues): string[] {
  const v = full(values);
  const window: Record<string, string[]> = { title: ['strip'], desktop: ['strip', 'foot', 'names'], taskbar: ['foot', 'names'], dock: ['side'], frame: ['lid'], sheet: ['cards'] };
  return [...[...(window[v.window] ?? []), ...(v.favorites === 'list' ? ['rows'] : [])].map((c) => `look-${c}`), ...(titled(v) ? ['b-name-first'] : []), ...(v.icons === 'round' ? ['b-colored'] : [])];
}

/** Lays the window out so, in its template: the classes on its root, and the favorites into the list, by the space's name,
 *  unless they're a dock of their own. */
export function layWindow(template: ParentNode, values: MadeValues) {
  template.querySelector('.arcadia')?.classList.add(...madeShapes(values));
  const side = template.querySelector('.side');
  if (side && full(values).window !== 'dock') template.querySelector('.name-slot')?.after(side);
}

/** The share of the wall taken from a space's color, in percent. */
export const madeTint = ({ tint }: MadeValues) => tint === 'normal' ? 16 : tint === 'more' ? 32 : tint === 'most' ? 55 : 0;

/** A theme's own rules from the recipes it's made with (`recipes`: by name, ui/themes/blank/recipes/). */
export function madeSheet(values: MadeValues, recipes: ReadonlyMap<string, string>): string {
  const v = full(values), l = madePalette(values, false), d = madePalette(values, true), l4 = four(l, false), d4 = four(d, true);
  const wall = (k: keyof Inks | 'ground') => both(l[k], d[k]), paper = (k: keyof Inks) => both(l.on[k], d.on[k]);
  const face = FACES[v.font] ?? FACES.system, name = NAMES[v.nameFont] ?? { stack: face.stack, size: 1, weight: Math.max(650, face.bold ?? 0) };
  const [r, card, field, page] = CORNERS[v.corners], { row, gap } = spacing(v);
  const size = Math.round(NAME_SIZE[v.nameSize] * name.size * 10) / 10, line = Math.max(28, Math.round(size * 1.4)), [m, ms, mm] = MARKS[v.icons], lw = LINE[v.lines];
  // (On something lifted off a deep wall words are white: lighter than the wall, it leaves them less.)
  const lit = l.deep ? both('#ffffff', d.ink) : wall('ink');
  const t: Record<string, string> = {
    '--k-font': face.stack, '--k-size': `${face.size}px`, '--k-weight': String(face.weight ?? 450), '--k-active-weight': String(face.bold ?? 600),
    '--k-tint': `${madeTint(values)}%`, '--k-own': v.accent === 'space' ? '100%' : '0%', '--k-base-light': l.ground, '--k-base-dark': d.ground, '--b-ground': wall('ground'),
    // Paper (menus, cards, Settings), and what's on it.
    '--k-surface': both(l.surface, d.surface), '--k-surface-fg': paper('ink'), '--k-surface-muted': paper('muted'), '--k-surface-line': paper('line'),
    '--k-accent': paper('accent'), '--k-on-accent': paper('onAccent'), '--b-accent-ink': paper('accentInk'), '--k-select': see(paper('accent'), '15%'),
    '--k-page': both(rgbToHex(lerp(hexToRgb(l.surface)!, hexToRgb(l.deep ? l.on.line : l.ground)!, l.deep ? 0.35 : 0.6)), d.ground), '--k-page-card': 'var(--k-surface)',
    // The wall, and what's on it.
    '--k-fg': wall('ink'), '--k-muted': wall('muted'), '--faint': wall('muted'), '--k-line': wall('line'), '--b-lit': wall('accent'), '--b-on-lit': wall('onAccent'), '--b-lit-ink': wall('accentInk'),
    '--k-hover': see(wall('ink'), '7%'), '--k-press': see(wall('ink'), '13%'), '--k-behind': see(wall('ink'), '6%'),
    '--k-active': l.deep ? see(wall('ink'), '13%') : both(l.surface, see(d.ink, '14%')), '--k-active-fg': lit,
    '--k-field': l.deep ? see(wall('ink'), '9%') : both(l.surface, see(d.ink, '9%')), '--k-field-hover': l.deep ? see(wall('ink'), '17%') : both(see(l.surface, '80%'), see(d.ink, '14%')), '--k-field-fg': lit,
    // (What's cut into a wall: less deep where the words on it are dark.)
    '--b-cut': both(l.deep ? 'rgb(0 0 0/24%)' : 'rgb(0 0 0/9%)', 'rgb(0 0 0/24%)'),
    ...Object.fromEntries(l4.deep.flatMap((c, i) => [[`--b-c${i + 1}`, both(c, d4.deep[i])], [`--b-p${i + 1}`, both(l4.pale[i], d4.pale[i])]])),
    '--k-row': `${row}px`, '--k-gap': `${gap}px`, '--k-r': `${r}px`, '--k-r-card': `${card}px`, '--k-r-field': `${field}px`, '--b-button-r': `${v.corners === 'more' ? 99 : field}px`, '--frame-radius': `${page}px`, '--frame-inset': `${v.gap}px`,
    '--k-tile': `${TILE[v.tiles] + (TILE_OF[v.favorites] ?? 0)}px`, '--b-icon': `${Math.round(TILE[v.tiles] * 0.45)}px`,
    '--k-mark': `${m}px`, '--k-mark-s': `${ms}px`, '--k-mark-menu': `${mm}px`,
    '--b-lw': `${lw}px`, '--b-shadow': SHADOW[v.shadow], '--b-edge': `0 0 0 ${lw}px var(--k-line)`,
    '--b-name': name.stack, '--b-name-size': `${size}px`, '--b-name-weight': String(name.weight), '--b-name-space': name.space ?? 'normal', '--b-name-line': `${line}px`,
    '--b-name-case': v.nameCase === 'capitals' ? 'uppercase' : v.nameCase === 'small' ? 'lowercase' : 'none',
  };
  const drawn = (['window', 'tabs', 'favorites', 'feel', 'front', 'siteIcons'] as const).map((f) => recipes.get(`${f}-${v[f]}`) ?? '').join('');
  const papered = (p: Palette, more: readonly string[]) => [footOf(v.foot, p, more, 'var(--k-foot,0px)'), patternOf(v.pattern, p, more, row + gap, v.patternStrength)].filter(Boolean).join(',') || null;
  const lights = papered(l, l4.deep), darks = papered(d, d4.deep);
  // (A picture can't be `light-dark()`: the one for the dark is said for each way a window is dark.)
  const wallpaper = lights === null ? '' : `.arcadia.blank{--b-pattern:${lights}}@media (prefers-color-scheme:dark){.arcadia.blank:not([m-appearance="light"]){--b-pattern:${darks}}}.arcadia.blank[m-appearance="dark"]{--b-pattern:${darks}}${recipes.get('pattern') ?? ''}`;
  return `.arcadia.look.blank{${Object.entries(t).map(([k, x]) => `${k}:${x}`).join(';')}}${wallpaper}${drawn}`;
}

/** Its ground as Margin draws it while a space of it slides in (ui/theme-grounds.ts). */
export function madeGround(values: MadeValues, dark: boolean): ThemeGround {
  const p = madePalette(values, dark), v = full(values), { row, gap } = spacing(v);
  const more = four(p, dark).deep, bar = v.window === 'taskbar' ? '46px' : v.window === 'desktop' ? '42px' : '0px';
  return { color: p.ground, under: [footOf(v.foot, p, more, bar), patternOf(v.pattern, p, more, row + gap, v.patternStrength)].filter(Boolean).join(',') || null, vars: {} };
}

// ---- icons ----

/** The recipes out of the package's one text (scripts/build.ts `blankFiles`): each after a line `@@ name`. */
export const readRecipes = (text: string): ReadonlyMap<string, string> => new Map(text.split(/^@@ /m).slice(1).map((part) => { const at = part.indexOf('\n'); return [part.slice(0, at), part.slice(at + 1).trim()]; }));

/** Puts another set of icons in a window's template: every icon says which it is (`i-back`), and so do the ones Margin draws
 *  itself (`mark-back`: ui/look-marks.ts). `set`: the drawn set, an `<svg>` of `<g id="back">`s. */
export function wearIcons(template: ParentNode, set: Element) {
  const box = set.getAttribute('viewBox') ?? '0 0 16 16', drawn = new Map([...set.children].map((g) => [g.id, g]));
  const put = (at: Element, name: string) => { const g = drawn.get(name); if (g) at.replaceChildren(...[...g.childNodes].map((n) => at.ownerDocument.importNode(n, true))); };
  const each = (root: ParentNode) => {
    for (const svg of root.querySelectorAll('svg.k-i')) {
      const name = /(?:^|\s)i-([\w-]+)/.exec(svg.getAttribute('class') ?? '')?.[1];
      if (name && drawn.has(name)) { put(svg, name); svg.setAttribute('viewBox', box); }
    }
    for (const store of root.querySelectorAll('svg.look-marks')) {
      store.setAttribute('viewBox', box);
      for (const g of store.children) put(g, /^mark-([\w-]+)/.exec(g.getAttribute('class') ?? '')?.[1] ?? '');
    }
    for (const t of root.querySelectorAll('template')) each(t.content);
  };
  each(template);
}
/** How well words are read on a made theme's grounds: the least of them (tests, and a last look before one is offered). */
export function madeReads(values: MadeValues): number {
  return Math.min(...[false, true].map((dark) => { const p = madePalette(values, dark), on = (a: string, b: string) => contrast(hexToRgb(a)!, hexToRgb(b)!); return Math.min(on(p.ink, p.ground) / 7, on(p.muted, p.ground) / 4.5, on(p.on.ink, p.surface) / 7, on(p.on.muted, p.surface) / 4.5, on(p.accent, p.ground) / 3, on(p.on.accent, p.surface) / 3, on(p.accent, p.onAccent) / 4.5, on(p.on.accent, p.on.onAccent) / 4.5); }));
}
