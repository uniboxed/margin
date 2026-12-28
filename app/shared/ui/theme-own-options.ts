// What can be changed about one built-in theme alone (docs/THEME-STORE.md §4): its color schemes, its pattern, its glass.
// The ones every theme shares are ui/theme-options.ts, which offers, checks and saves these with them.
//
// Drawn the same way: the theme's checked style sheet read once more, changed. A color scheme is one function from color
// to color (`paint`), used on every color of the sheet, on the ground Margin draws for the theme (ui/theme-grounds.ts),
// on its panels and on the samples beside its name, so they can't differ. tests/theme/theme-options.test.ts draws each.
import { hexToRgb, oklch, oklchOf, rgbToHex } from './color.ts';

export type OwnId = 'palette' | 'pattern' | 'dot' | 'front' | 'name' | 'letters' | 'glass' | 'lights' | 'header' | 'button' | 'tilecolor' | 'sites' | 'thinner'
  | 'workspace' | 'display' | 'dock'; // (NeXTSTEP's)
/** The option ids of single themes, each kept as a word. */
export type OwnChosen = Partial<Record<OwnId, string>>;
/** A color (oklch, and as it's written: `#rrggbb`) as this scheme has it; null: as it is. */
type Paint = (l: number, c: number, h: number, hex: string) => [number, number, number] | string | null;
interface Choice { value: string | null, name: string, paint?: Paint, css?: (css: string) => string }
export interface OwnOption { id: OwnId, name: string, help?: string, kind?: 'accent', choices: Choice[], /** Colors of the theme shown beside each name, as that choice has them. */ sample?: string[] }

// ---- changing a sheet's text ------------------------------------------------------------------------------------------

/** Every declaration of `names` in the sheet with its value changed. */
const decl = (css: string, names: string[], f: (value: string, name: string) => string) => css.replace(new RegExp(`(?<=[{;])(${names.join('|')}):([^;{}]*)`, 'g'), (_, name: string, value: string) => `${name}:${f(value, name)}`);
const own = (value: string | null, name: string, css?: (css: string) => string): Choice => ({ value, name, ...(css && { css }) });
const scheme = (value: string | null, name: string, paint?: Paint): Choice => ({ value, name, ...(paint && { paint }) });
const between = (h: number, a: number, b: number) => (a <= b ? h >= a && h <= b : h >= a || h <= b);

// ---- color schemes -----------------------------------------------------------------------------------------------------

/** Luna's and Aqua's blues in another hue: as light as they were, so what's written on them is read as well. */
const blues = (to: (l: number, c: number) => [number, number, number]): Paint => (l, c, h) => (c > 0.015 && between(h, 225, 300) ? to(l, c) : null);
/** Windows 95's schemes, as Windows had them: its greys a little of one color, its title bars another, its desktop a third. */
const desk = (face: [c: number, h: number], bar: [c: number, h: number], ground: [c: number, h: number]): Paint => (l, c, h, hex) => {
  if (hex === '#ffffff' || l < 0.02) return null;
  if (c > 0.03 && between(h, 185, 205)) return [l, Math.min(c, ground[0]), ground[1]];
  if (c > 0.05 && between(h, 225, 300)) return [l, Math.min(c, bar[0]), bar[1]];
  return c < 0.03 ? [l, face[0] * (l < 0.5 ? 0.55 : l > 0.9 ? 0.5 : 1), face[1]] : null;
};
/** Pixel's papers, inks and lines in one hue, a little closer to each other. Its game colors stay. */
const cartridge = (c1: number, c2: number, h1: number, down = 0): Paint => (l, c) => (c < 0.1 ? [l > 0.9 ? l - down : l > 0.25 && l < 0.65 ? l - down * 0.8 : l, l > 0.6 ? c1 : c2, h1] : null);
/** shadcn's other greys. */
const greys = (c1: number, h1: number): Paint => (l, c) => (c < 0.012 && l > 0.05 && l < 0.999 ? [l, c1 * Math.min(1, (1 - l) * 9, l * 4), h1] : null);
const swap = (map: Record<string, string>): Paint => (_l, _c, _h, hex) => map[hex] ?? null;
/** Material's accent roles, each at the lightness it has: how strong at most, and turned by how much. (Its third color is turned already.) */
const roles = (main: number, container: number, turn = 0) => (css: string) => decl(css, ['--primary', '--primary-container', '--on-primary-container', '--secondary-container', '--on-secondary-container', '--tertiary-container', '--on-tertiary-container'],
  (v, name) => v.replace(/(oklch\(from var\(--space-color\) [\d.]+ )min\(c,\s*([\d.]+)\) h\)/g, (_, head, most) => `${head}min(c, ${+(Number(most) * (name.includes('secondary') ? container : main)).toFixed(3)}) ${turn && name.includes('secondary') ? `calc(h + ${turn})` : 'h'})`)
    .replace(/min\(c,\s*([\d.]+)\) calc\(h \+ 60\)/g, (_, most) => `min(c, ${+(Number(most) * Math.min(container, 1.8)).toFixed(3)}) calc(h + ${60 + turn})`));

// ---- patterns ------------------------------------------------------------------------------------------------------------

const DOTTED = /radial-gradient\((var\(--dots\)) 1px,\s*transparent 1px\)( 0(?:px)? 0(?:px)? ?\/ ?\d+px \d+px)?/g;
const grid = (css: string) => css.replace(DOTTED, (_, color, at = '') => `linear-gradient(${color} 1px,transparent 1px)${at},linear-gradient(90deg,${color} 1px,transparent 1px)${at}`);
const plain = (css: string) => css.replace(DOTTED, (_, _color, at = '') => `none${at}`);

// ---- the tab in front -----------------------------------------------------------------------------------------------------

/** The space's color, held to the side of the ground it's on, so its words are read as before. */
const TINGE = 'light-dark(oklch(from var(--space-color) max(l, .8) min(c, .12) h),oklch(from var(--space-color) clamp(.36, l, .44) min(c, .13) h))';
const front = (name: string, token = '--k-active'): OwnOption => ({ id: 'front', name: 'Selected tab', choices: [own(null, name), own('color', 'In the space’s color', (css) => decl(css, [token], (v) => (/var\(--(?!space)/.test(v) && !v.includes('#fff') ? v : TINGE)))] });

/** A big space name, smaller: its room, its type. */
const smaller = (sel: string, room: number, size: number, more = '', rest = '') => own('small', 'Small', (css) => `${css}.arcadia${sel}{--k-title-room:${room}px}${sel} .margin-sidebar .space-title{font-size:${size}px;${more}}${rest}`);

// ---- NeXTSTEP's ----------------------------------------------------------------------------------------------------------

/** The four grays of the first of its screens, for each color the theme writes (its words stay read: second ones take the first's). */
const GRAYS = Object.fromEntries(([
  ['#000000', '#1d1d2a #121224 #22244b #22223a #23233a #1a1a26 #111122 #064881 #6b4d28 #7a0000 #333333 #444444'],
  ['#555555', '#3b3b4c #2e2e3e #26263a #62627a #33333f #333344 #334444 #443355 #444455 #55556a #7a7a96 #8a6636'],
  ['#aaaaaa', '#77778a #8c8ca0 #8c8c8c #5c5c78 #575767 #aaaab7 #888896 #a4a4bc #b08c5c #00cc33'],
  ['#ffffff', '#c4c4d2 #d4d4d4 #d6d6e2 #dcdce8 #e4e4e4 #f0d9b0 #d9bb8a #cda874 #7db8f0 #ffb0b0 #00ff33'],
] as const).flatMap(([gray, of]) => of.split(' ').map((c) => [c, gray])));
/** A color of a picture as gray as it looks, its lights and darks a little further apart. */
const asGray = (hex: string) => { const c = hexToRgb(hex)!, v = Math.min(1, Math.max(0, (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b - 0.5) * 1.25 + 0.5)); return rgbToHex({ r: v, g: v, b: v }); };
/** Everything it draws in those four: its colors, its pictures (kept in the sheet, as SVG), the sites' icons. Pages keep theirs. */
const megaPixel = (css: string) => `${css.replace(/(?<=[{;])([\w-]+):([^;{}]*)/g, (all, name: string, v: string) => (v.includes('data:') ? all : `${name}:${paintText(v, (c) => GRAYS[c] ?? c)}`))
  .replace(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/g, (_, svg: string) => `data:image/svg+xml;base64,${btoa(paintText(atob(svg), asGray))}`)}
.arcadia.nextstep{--n-ground-light:#555555;--n-ground-dark:#000000;--k-to-light:#555555;--k-to-dark:#000000;--frame-own:light-dark(#555555,#000000)}.nextstep :is(img,.avatar.letter){filter:grayscale(1) contrast(1.25)}`;
/** Its workspace in one color, whatever the space's. */
const workspace = (light: string, dark: string) => (css: string) => `${css}.arcadia.nextstep{--n-ground-light:${light};--n-ground-dark:${dark};--n-to-light:${light};--n-to-dark:${dark}}`;
/** Its Dock not beside the page: the page has the column's room. */
const docked = '.arcadia.nextstep:not([data-sidebar="hidden"],[data-sidebar="peek"],[m-sidebar-fixed])';
const noColumn = `${docked}{--k-side:0px;--card-far:1px}`;
const inSidebar = `${noColumn}${docked} .margin-sidebar>.side{position:static;order:1;display:block;width:auto;flex:none;transform:none!important;translate:none!important}${docked} .margin-sidebar>.nx-viewer{order:2}
${docked} .margin-sidebar>.side>.docked-only{display:none}${docked} .favorites{display:grid;grid-template-columns:repeat(auto-fill,minmax(56px,1fr));max-height:128px}
${docked}:is(.library-open,[m-library-swipe]) .margin-sidebar>.side{opacity:max(0,calc(1 - var(--lib-p)/.55))!important}${docked}.library-open:not([m-library-swipe]) .margin-sidebar>.side{visibility:hidden!important}`;

const OWN: Readonly<Record<string, readonly OwnOption[]>> = {
  arcadia: [front('White', '--active')],
  pixel: [
    { id: 'palette', name: 'Palette', sample: ['#f3eee2', '#1d1b36', '#2b2340'], choices: [scheme(null, 'Arcade'), scheme('handheld', 'Handheld', cartridge(0.075, 0.05, 128, 0.07)), scheme('berry', 'Berry', cartridge(0.03, 0.075, 350)), scheme('ink', 'Ink', cartridge(0, 0, 0))] },
    { id: 'pattern', name: 'Pattern', choices: [own(null, 'Dots'), own('grid', 'Grid', grid), own('none', 'None', plain)] },
  ],
  'liquid-glass': [
    // (As macOS's own Reduce Transparency has it, in this theme alone.)
    { id: 'glass', name: 'Panels', choices: [own(null, 'Glass'), own('solid', 'Solid', (css) => css.replace(/@media \(prefers-reduced-transparency:\s*reduce\)/g, '@media all'))] },
    { id: 'lights', name: 'Colored light behind them', choices: [own(null, 'On'), own('off', 'Off', (css) => decl(css, ['--glow-a', '--glow-b', '--glow-c'], () => 'transparent'))] },
  ],
  material: [{ id: 'palette', name: 'Color style', choices: [own(null, 'Tonal'), own('vibrant', 'Vibrant', roles(1.35, 2.6)), own('expressive', 'Expressive', roles(1, 2, 60)), own('neutral', 'Neutral', roles(0.35, 0.3))] }],
  blocks: [{ id: 'palette', name: 'Colors', sample: ['#e0201b', '#1746a8', '#ffd20a'], choices: [scheme(null, 'Primary'),
    scheme('secondary', 'Secondary', swap({ '#e0201b': '#b9480c', '#1746a8': '#6b2c83', '#ffd20a': '#a9dc5a', '#f2b9b6': '#f3cdb4', '#1f53c0': '#7d3a97', '#8fb0ff': '#e0a8f0' })),
    scheme('faded', 'Faded', swap({ '#e0201b': '#ad4a40', '#1746a8': '#3d5277', '#ffd20a': '#e8cf86', '#f2b9b6': '#e4c4bf', '#1f53c0': '#4a618a', '#8fb0ff': '#a9bcdc', '#e4e7ec': '#e6e3dc' }))] }],
  crowd: [
    { id: 'sites', name: 'Each site’s color', help: 'On its tabs’ lines and the selected tab.', choices: [own(null, 'On'), own('off', 'Off', (css) => `${css.replaceAll(/var\(--site,\s*var\(--k-line\)\)/g, 'var(--k-line)').replaceAll(/var\(--site,\s*var\(--accent\)\)/g, 'var(--accent)')}.crowd .margin-sidebar .tab.active,.crowd .margin-sidebar .tab.active :is(.icon,.row-sound){color:var(--on-accent)}`)] },
    { id: 'thinner', name: 'Thinner rows as tabs add up', choices: [own(null, 'On'), own('off', 'Off', (css) => css.replace(/(\.crowd \.space-pane\[data-crowd="?[123]"?\]\{)[^}]*/g, '$1'))] },
  ],
  fluent: [front('Gray'), { id: 'lights', name: 'Color wash', choices: [own('off', 'Off', wash(0)), own(null, 'Normal'), own('strong', 'Strong', wash(2))] }],
  adwaita: [
    { id: 'header', name: 'Header bar', choices: [own(null, 'White'), own('gray', 'Like the sidebar', (css) => decl(css, ['--header'], () => 'transparent'))] },
    { id: 'button', name: 'New Tab button', choices: [own(null, 'In the accent color'), own('plain', 'Plain', (css) => `${css}.adwaita .margin-sidebar .top .look-new{background:var(--k-field);color:var(--k-fg);font-weight:600}.adwaita .margin-sidebar .top .look-new:hover{background:var(--k-field-hover)}`)] },
    front('Gray'),
  ],
  carbon: [{ id: 'palette', name: 'Shade', sample: ['#ffffff', '#161616'], choices: [scheme(null, 'White and black'), scheme('soft', 'Two grays', swap({ '#ffffff': '#f4f4f4', '#f4f4f4': '#ffffff', '#161616': '#262626', '#262626': '#393939', '#333333': '#474747', '#393939': '#525252' }))] }, front('Gray')],
  shadcn: [{ id: 'palette', name: 'Base color', sample: ['#ececec', '#a3a3a3', '#27272a'], choices: [scheme(null, 'Neutral'), scheme('stone', 'Stone', greys(0.018, 65)), scheme('slate', 'Slate', greys(0.042, 257)), scheme('moss', 'Moss', greys(0.022, 145))] }, front('Gray')],
  'one-ui': [{ id: 'name', name: 'Space’s name', choices: [own(null, 'Large'), smaller('.one-ui', 58, 20)] }, front('Gray')],
  dots: [
    { id: 'dot', name: 'The dot', kind: 'accent', help: 'Beside the selected tab.', choices: [own(null, 'Red'), own('space', 'The space’s color')] },
    { id: 'letters', name: 'Names in', choices: [own(null, 'Dots'), own('plain', 'Plain letters', (css) => `${decl(css, ['--matrix'], () => 'var(--k-font)')}.dots .margin-sidebar :is(.space-title,.space-title > .look-count,.today-split .look-head){font-weight:600;-webkit-text-stroke:0}`)] },
    { id: 'name', name: 'Space’s name', choices: [own(null, 'Large'), smaller('.dots', 40, 22, '', '.dots .margin-sidebar .space-title > .look-count{font-size:17px}')] },
  ],
  metro: [
    { id: 'tilecolor', name: 'Tiles', choices: [own(null, 'In many colors'), own('accent', 'In the accent color', (css) => decl(css, ['--tile'], () => 'oklch(from var(--accent) min(l,.52) c h)'))] },
    { id: 'name', name: 'Space’s name', choices: [own(null, 'Large'), smaller('.metro', 44, 30, 'line-height:40px')] },
  ],
  aqua: [
    { id: 'palette', name: 'Appearance', sample: ['#4a8de2'], choices: [scheme(null, 'Blue'), scheme('graphite', 'Graphite', blues((l, c) => [l, Math.min(c * 0.16, 0.022), 255]))] },
    { id: 'pattern', name: 'Pinstripes', choices: [own(null, 'On'), own('none', 'Off', (css) => decl(css, ['--stripes'], () => 'none'))] },
  ],
  aero: [{ id: 'lights', name: 'Light across the glass', choices: [own(null, 'On'), own('off', 'Off', (css) => `${css}.arcadia.aero .margin-sidebar::before,.arcadia.aero .margin-sidebar .top::before{background:none!important}`)] }],
  luna: [{ id: 'palette', name: 'Color scheme', sample: ['#0053ee', '#c6d3f7'], choices: [scheme(null, 'Blue'), scheme('olive', 'Olive', blues((l, c) => [l, Math.min(c * 0.62, 0.105), 122])), scheme('silver', 'Silver', blues((l, c) => [l > 0.3 && l < 0.62 ? l + 0.04 : l, Math.min(c * 0.14, 0.018), 285]))] }],
  gray: [{ id: 'palette', name: 'Color scheme', sample: ['#c0c0c0', '#000080'], choices: [scheme(null, 'Standard'), scheme('rain', 'Rainy Day', desk([0.042, 250], [0.06, 250], [0.035, 255])), scheme('brick', 'Brick', desk([0.032, 100], [0.16, 27], [0.06, 45])), scheme('desert', 'Desert', desk([0.028, 82], [0.08, 195], [0.055, 75])), scheme('spruce', 'Spruce', desk([0.05, 152], [0.09, 150], [0.055, 170])), scheme('rose', 'Rose', desk([0.034, 2], [0.11, 5], [0.05, 335]))] }],
  nextstep: [
    { id: 'workspace', name: 'Workspace', help: 'What lies behind the windows.', choices: [own(null, 'From the space'), own('slate', 'Slate', workspace('#555577', '#23233a')), own('gray', 'Gray', workspace('#555555', '#262626'))] },
    { id: 'display', name: 'Display', help: 'MegaPixel: four grays, as on the first of its screens.', choices: [own(null, 'Color'), own('grays', 'MegaPixel', megaPixel)] },
    { id: 'dock', name: 'Dock', choices: [own(null, 'Beside the page'), own('sidebar', 'In the sidebar', (css) => css + inSidebar), own('none', 'Hidden', (css) => `${css}${noColumn}.arcadia.nextstep .margin-sidebar>.side{display:none!important}`)] },
  ],
};
/** Fluent's wash of the space's color, this many times as strong. */
function wash(times: number) {
  return (css: string) => css.replace(/(\.arcadia\.fluent \.margin-sidebar::before\{[^}]*?background:)([^;}]*)/, (_, head, v: string) => head + (times ? v.replace(/(\d+)%(?=,\s*transparent\)|\))/g, (all, n) => (Number(n) < 20 ? `${Number(n) * times}%` : all)) : 'none'));
}

const NONE: readonly OwnOption[] = [];
/** The options theme `id` alone has. */
export const ownOptions = (id: string): readonly OwnOption[] => (Object.hasOwn(OWN, id) ? OWN[id] : NONE);

const painter = (paint: Paint) => {
  const done = new Map<string, string>();
  return (hex: string): string => {
    let to = done.get(hex);
    if (to === undefined) {
      const [l, c, h] = oklchOf(hexToRgb(hex)!), as = paint(l, c, h, hex);
      to = as === null ? hex : typeof as === 'string' ? as : rgbToHex(oklch(as[0], as[1], as[2]));
      done.set(hex, to);
    }
    return to;
  };
};
const painters = new Map<string, (hex: string) => string>();
/** Theme `id`'s color `#rrggbb` as its chosen scheme has it. */
export function painted(id: string, chosen: OwnChosen): ((hex: string) => string) | null {
  const key = `${id} ${chosen.palette}`, kept = painters.get(key);
  if (kept) return kept;
  const paint = chosen.palette && ownOptions(id).find((o) => o.id === 'palette')?.choices.find((c) => c.value === chosen.palette)?.paint;
  if (!paint) return null;
  const f = painter(paint);
  painters.set(key, f);
  return f;
}
const two = (n: number) => n.toString(16).padStart(2, '0');
/** Every color written in `text` (a style sheet's values), painted: `#rgb`, `#rrggbb` (with or without an alpha), `rgb(…)`. */
export function paintText(text: string, paint: (hex: string) => string): string {
  return text.replace(/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi, (all, v: string) => {
    const long = v.length < 6 ? [...v].map((x) => x + x).join('') : v, was = `#${long.slice(0, 6).toLowerCase()}`, now = paint(was);
    return now === was ? all : now + long.slice(6);
  }).replace(/(rgba?\(\s*)(\d+)([\s,]+)(\d+)([\s,]+)(\d+)(?=[\s,/)])/gi, (all, head, r, s1, g, s2, b) => {
    const was = `#${[r, g, b].map((n) => two(Math.min(255, Number(n)))).join('')}`, now = paint(was);
    if (now === was) return all;
    const c = hexToRgb(now)!;
    return `${head}${Math.round(c.r * 255)}${s1}${Math.round(c.g * 255)}${s2}${Math.round(c.b * 255)}`;
  });
}

/** Theme `id`'s checked sheet with what was chosen of its own options in it. */
export function ownCss(css: string, id: string, chosen: OwnChosen): string {
  const paint = painted(id, chosen);
  let out = paint ? css.replace(/(?<=[{;])([\w-]+):([^;{}]*)/g, (all, name: string, value: string) => { const v = paintText(value, paint); return v === value ? all : `${name}:${v}`; }) : css;
  for (const o of ownOptions(id)) {
    const at = o.id !== 'palette' || !paint ? chosen[o.id] : undefined;
    if (at === undefined) continue;
    if (o.id === 'dot') out = decl(out, ['background'], (v) => (v.trim() === '#d71921' ? (at === 'space' ? 'var(--space-color)' : at) : v));
    else out = o.choices.find((c) => c.value === at)?.css?.(out) ?? out;
  }
  return out;
}
