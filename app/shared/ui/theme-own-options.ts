// What can be changed about one built-in theme alone (docs/THEME-STORE.md §4): its color schemes, its pattern, its glass.
// The ones every theme shares are ui/theme-options.ts, which offers, checks and saves these with them.
//
// Drawn the same way: the theme's checked style sheet read once more, changed. A color scheme is one function from color
// to color (`paint`), used on every color of the sheet, on the ground Margin draws for the theme (ui/theme-grounds.ts),
// on its panels and on the samples beside its name, so they can't differ. tests/theme/theme-options.test.ts draws each.
import { hexToRgb, lerp, oklch, oklchOf, rgbToHex } from './color.ts';

export type OwnId = 'palette' | 'pattern' | 'dot' | 'front' | 'name' | 'letters' | 'glass' | 'lights' | 'header' | 'button' | 'tilecolor' | 'sites' | 'thinner' | 'panel' | 'highlight' | 'dock' | 'finish' | 'daylight'
  | 'workspace' | 'display' // (NeXTSTEP's)
  | 'lines' | 'keys' // (MS-DOS's)
  | 'path' | 'counters' // (Duolingo's)
  | 'things' | 'hearts' // (Airbnb's)
  | 'favorites'; // (Raycast's)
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
/** Mac OS 9's Variations: its lavender in the tones of another, each color between the two it lies between by lightness. */
const variation = (...tones: string[]): Paint => (l, c, h) => {
  if (c < 0.02 || !between(h, 255, 300)) return null;
  const from = [1, 0.862, 0.726, 0.561, 0.391, 0], to = ['#ffffff', ...tones, '#000000'], i = Math.max(0, from.findIndex((at) => l >= at) - 1);
  return rgbToHex(lerp(hexToRgb(to[i])!, hexToRgb(to[i + 1])!, (from[i] - l) / (from[i] - from[i + 1])));
};
/** Its Highlight Color, for the light and the dark. */
const highlight = (light: string, dark: string) => (css: string) => decl(css, ['--o-hl'], () => `light-dark(${light},${dark})`);
/** Linear's grays leaning to one hue, its darkest ones a little lighter, so it's seen in them. */
const leaning = (c1: number, h1: number): Paint => (l, c) => (c < 0.03 && l > 0.05 && l < 0.999 ? [l < 0.3 ? l + 0.05 * (1 - l / 0.3) : l, c1 * Math.min(1, (1 - l) * 8, l * 4), h1] : null);
const swap = (map: Record<string, string>): Paint => (_l, _c, _h, hex) => map[hex] ?? null;
/** One palette for another, each its colors in one order, six letters a color. */
const exchange = (from: string, to: string): Paint => swap(Object.fromEntries(from.match(/.{6}/g)!.map((c, i) => [`#${c}`, `#${to.slice(i * 6, i * 6 + 6)}`])));
/** Macintosh's two values as another screen has them: its icons, black and white over that, as dim, and what's said on the accent as its paper. */
const tinted = (value: string, name: string, map: Record<string, string>, dim: string, paper: string): Choice => ({ ...scheme(value, name, swap(map)),
  css: (css) => decl(decl(css, ['--bit', '--bit-pic'], (v) => `${v} brightness(${dim})`), ['--on-accent'], () => `oklch(from var(--accent) clamp(.2, (0.67 - l) * 1000, ${paper})`) });
/** Material's accent roles, each at the lightness it has: how strong at most, and turned by how much. (Its third color is turned already.) */
const roles = (main: number, container: number, turn = 0) => (css: string) => decl(css, ['--primary', '--primary-container', '--on-primary-container', '--secondary-container', '--on-secondary-container', '--tertiary-container', '--on-tertiary-container'],
  (v, name) => v.replace(/(oklch\(from var\(--space-color\) [\d.]+ )min\(c,\s*([\d.]+)\) h\)/g, (_, head, most) => `${head}min(c, ${+(Number(most) * (name.includes('secondary') ? container : main)).toFixed(3)}) ${turn && name.includes('secondary') ? `calc(h + ${turn})` : 'h'})`)
    .replace(/min\(c,\s*([\d.]+)\) calc\(h \+ 60\)/g, (_, most) => `min(c, ${+(Number(most) * Math.min(container, 1.8)).toFixed(3)}) calc(h + ${60 + turn})`));

// ---- patterns ------------------------------------------------------------------------------------------------------------

const DOTTED = /radial-gradient\((var\(--dots\)) 1px,\s*transparent 1px\)( 0(?:px)? 0(?:px)? ?\/ ?\d+px \d+px)?/g;
const grid = (css: string) => css.replace(DOTTED, (_, color, at = '') => `linear-gradient(${color} 1px,transparent 1px)${at},linear-gradient(90deg,${color} 1px,transparent 1px)${at}`);
const plain = (css: string) => css.replace(DOTTED, (_, _color, at = '') => `none${at}`);

// ---- Linear's rows and lines ---------------------------------------------------------------------------------------------

/** Its lines and the gray under rows, this many times as strong. (What Increase Contrast asks for stays.) */
const lined = (css: string, times: number) => decl(css, ['--k-line', '--k-surface-line', '--k-hover', '--k-active', '--k-behind', '--ln-band', '--ln-soft'], (v) => v.replace(/(\d+)%/g, (all, n) => (Number(n) < 40 ? `${Math.round(Number(n) * times)}%` : all)));
/** Its second and third grays, nearer the ink. */
const inked = (css: string) => decl(decl(css, ['--k-muted', '--ln-list', '--ln-open', '--ln-faint'], (v) => `color-mix(in srgb,${v} 50%,var(--fg))`), ['--k-surface-muted', '--ln-place'], (v) => `color-mix(in srgb,${v} 50%,var(--k-surface-fg))`);
/** One sign a row, not two: the way back over it is as much narrower. (A row that loads always has its mark.) */
const signs = (hidden: string) => (css: string) => `${css}.linear .margin-sidebar :is(.tab,.pin)${hidden}{display:none}.linear .margin-sidebar .pin .pin-home{width:30px}.linear .margin-sidebar .pin-hint{left:38px}`;

// ---- the tab in front -----------------------------------------------------------------------------------------------------

/** The space's color, held to the side of the ground it's on, so its words are read as before. */
const TINGE = 'light-dark(oklch(from var(--space-color) max(l, .8) min(c, .12) h),oklch(from var(--space-color) clamp(.36, l, .44) min(c, .13) h))';
const front = (name: string, token = '--k-active'): OwnOption => ({ id: 'front', name: 'Selected tab', choices: [own(null, name), own('color', 'In the space’s color', (css) => decl(css, [token], (v) => (/var\(--(?!space)/.test(v) && !v.includes('#fff') ? v : TINGE)))] });

/** BeOS's tab, its light and dark edge, and its boxes' (line, lit line, light to dark, the line on the window's own) in other
 *  colors: where they're a color, and wherever the tab's yellow is written out. `desk`: another desktop, light and dark. */
const TAB = ['--b-tab', '--b-tab-hi', '--b-tab-lo', '--b-x-line', '--b-x-lit', '--b-x-a', '--b-x-b', '--b-x-c', '--b-x-deep'];
const tabbed = (to: string[], desk?: [string, string]) => (css: string) => {
  const now = decl(css, TAB, (v, name) => (v.includes('#') ? to[TAB.indexOf(name)] : v)).replaceAll('#ffcb00', to[0]);
  return desk ? decl(decl(now, ['--b-desk', '--b-to', '--k-base-light'], () => desk[0]), ['--b-desk-dark', '--b-to-dark', '--k-base-dark'], () => desk[1]) : now;
};
/** The space's color this light, for black letters. */
const tone = (l: number, c = 0.1) => `oklch(from var(--space-color) ${l} min(c, ${c}) h)`;
/** Haiku's: the same lines, a soft light from above on what stands up. */
const SOFT = '.beos .b-btn:not(:active),.beos .margin-sidebar :is(.tab,.pin,.folder,.new-tab-row):not(.active,.behind,.child-tab,.nested,:active){background-image:linear-gradient(light-dark(rgb(255 255 255/.6),rgb(255 255 255/.1)),transparent 55%,rgb(0 0 0/.07))}'
  + '.beos .margin-sidebar :is(.tab,.pin,.new-tab-row,.split-pane-btn).active,.beos .b-stub{background-image:linear-gradient(rgb(255 255 255/.5),transparent 60%,rgb(0 0 0/.05))}'
  + '.beos .b-tab{background-image:linear-gradient(var(--b-panel),var(--b-panel)),linear-gradient(rgb(255 255 255/.5),transparent 60%,rgb(0 0 0/.05)),linear-gradient(var(--b-tab),var(--b-tab));background-position:1px 100%,0 0,0 0;background-size:calc(100% - 3px) 1px,100% 24px,100% 24px;background-repeat:no-repeat}';

/** A big space name, smaller: its room, its type. */
const smaller = (sel: string, room: number, size: number, more = '', rest = '') => own('small', 'Small', (css) => `${css}.arcadia${sel}{--k-title-room:${room}px}${sel} .margin-sidebar .space-title{font-size:${size}px;${more}}${rest}`);

// Omarchy's palettes (themes/omarchy/LICENSE-Palettes.txt): the 30 colors at the head of its look.css, in their order, and
// the words of Margin's own panels. The sheet has the first dark one and the first light one.
const TOKYO = '1a1b26a9b1d68c93b320212d2527342b2d3b393c4d34364662667e7aa2f77ba2f77aa1f7f7768ef6768e9ece6ae0af68ad8ee6449dab7aa2f61120333c3a61725999c8678efd925dffc44f5256893c3e63272942151825404168aab1d6';
const FLEXOKI = 'fffcf0100f0f64625ef5f3e7ece9dee2e0d5cac8bfd4d1c893918b205ea6215ea6205fa6b24339b14339616e2c7f6412a04a762b726b205ea5f3fff7fffef3fff6ecfff0affffa8cffd028eee4e5ddd1dacdbed0bdacc7e7dee1110f0f';
const NIGHTS = [
  ['catppuccin', 'Catppuccin', '1e1e2ecdd6f4979db72525362c2d3e33344644465a3e3f5266697f89b4fa88b4fa89b3faf38ba8f28ba8a6e3a1f9e2aff5c2e794e2d589b4f91a283d5c536ab2889ee78ca2ffc2a0ffffb2706e8f51506a36364a1f202d58546fcdd6f4'],
  ['ethereal', 'Ethereal', '060b1effceada084771013241a1b2924222f3d363d332e386c5b597d82d97e82d97d81d9ed5b5aec5b5a92a593e9bb4fc89dc1a3bfd17d82d8000421352c477e5e75c85659fd892effd42c504870322f4f181831020519393352ffcead'],
  ['everforest', 'Everforest', '2d353bd3c6aabcb29a343b3f3a41444146485255534b4f4f807e727fbbb389bcb280bbb3df9990e67e80a7c080dbbc7fd699b683c0927fbab32742355c5955a0707ad47776f3a268ffd66f6b7071535a5b3e47462d36355a5b5ed7cbb1'],
  ['gruvbox', 'Gruvbox', '282828d4be98b3a2832f2e2c3634313d3a354e494147433c7b705e7daea37eaea37dada3e48171ea6962a9b665d8a657d3869b89b4827daea221301c5544379a5959d45e50f28639fbb737685f594f494339362f27251e554a45d4be98'],
  ['hackerman', 'Hackerman', '0b0c16ddf7ff83929b13151f1c1f292428323940493136405f6a7382fb9c81fb9c82fa9c50f87251f8724fe88f50f7d486a7df7cf8f7829dd4030e1823364b48678b44c47536ff973effe54054742a374f151e2d0409122d3c53ddf7ff'],
  ['kanagawa', 'Kanagawa', '1f1f28dcd7baa19e8d27262e2e2e3436353a4947484140426c6a647e9cd8829ed77f9cd8ce8277cd8277849d75c0a36ea28fb8789d8f7e9bd818212c38364c604f729d3c48c96b37dab3575053723c3d552a2a391a1b233e3e57dcd7ba'],
  ['lumon', 'Lumon', '16242dd6e2ee99a5b01e2c3525333c2d3b44404e5739465063707af2fcff8bc9eb8ac9eb719ec0729ec06c9ec26fa4c98bc8ebb4e4f66fb8e30a30352a5b655390a1478da94c94b66ab4d64374892e56651e3c460e272c325b6ad6e2ee'],
  ['matte-black', 'Matte Black', '121212bebebe8e8e8e191919202020272727383838313131616161e68e0de58e0de68d0dd16767d35f5fffc107bc7373d06767bdbebee68e0e2a0f00581d008f2c1abe402ece1d0bd000007b3c0c552905321800150a00582908bebebe'],
  ['miasma', 'Miasma', '222222c2c2b09f9f912828282f2f2d3535334545413f3f3c6c6c6378824b9ca17b9ba17b9e97849d9784859d7eb98d6cbd8c62c9a554949a71191d0047320183490b7049128c5318c8681c5a49204437193029121f1c0d4a3a19c2c2b0'],
  ['nord', 'Nord', '2e3440d8dee9b1b7c2353b473c424e4248545359654d535e777d8981a1c1a2b8d080a1c1cca4afcba4afa3be8cebcb8bbfa6bf88c0d096b0cb283a3e4f4f57836776ac5e64e79d64ffea806265764d525f3c414b2c333a515461d8dee9'],
  ['osaka-jade', 'Osaka Jade', '111c18c1c49793987618231d1f2922263027384134313a2f6269525094756ba07d519475ff5345fe5345549e6a599c5cd16c9c2dd5b75e9a79001c003929218e3952db3d39956c232f9e2f4c474233342c1e241a0c160a3c3531c1c497'],
  ['retro-82', 'Retro 82', '05182ef6dcac9f957f0f203318283822303d3a434a303b45656660faa968f9a968faa868f85525f75525419a98e97b3c599a8f8cbfb8faa969211e111a392b08594e924f21ff5a04ff7b124c57452e3e3715282a0015202b413af6dcac'],
  ['ristretto', 'Ristretto', '2c2525e6d9dbb0a5a6332c2c3b3334423b3b554d4d4d4546786f70f38d70f28d70f38c70fc6f88fd6883adda78f9cc6ca8a9eb85daccf38d714a240a60484877769dcf6b89ffa05affec55815d6162474647343030231d634a4ee6d9db'],
  ['vantablack', 'Vantablack', '000000ffffff8787870a0a0a1414141f1f1f3838382e2e2e6666668d8d8dfeffff8c8d8da4a4a4a3a4a4b6b6b6cecece9b9b9bb0b0b08d8c8d010000232412555644818270bebfaeeeefdd44443c27281f0f10070001002b2b23ffffff'],
] as const;
const DAYS = [
  ['catppuccin-latte', 'Catppuccin Latte', 'eff1f54c4f695e6178e8ebefe2e4eadbdee4cbcdd6d2d4dc87899b1e66f52f5dc0305dc0ca133cd20f39476f50786252785a84356c7e2b60cee1f8fff7f7fffff3ffffd3b3ffe595ffb832e3dffed6d0facac0f8bdb1f5dddafd484b64'],
  ['rose-pine', 'Rosé Pine Dawn', 'faf4ed575279645f82f3eee8ede7e4e6e1dfd6d0d3ddd7d8908ba256949f576484586484875b7a865b7a28698377626a6e628c7b5f7a576886fdfff2fffff2fff7efffedc1fff09cffc947e8eae4d7dddbc8d0d2b7c3c9e2e5e1504b6f'],
  ['white', 'White', 'ffffff000000636363f5f5f5ebebebe0e0e0c7c7c7d1d1d19494946e6e6e0100006f6e6e2a2a2a2b2a2a3a3a3a4a4a4a2e2e2e3e3e3e1a1a1af2f3e1eff0dee7e8d6d4d6c4c8c9b7757664d4d4ccbabab2a0a09785867dcdcdc5000000'],
] as const;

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
${docked}:is(.library-open,[m-library-swipe]) .margin-sidebar>.side{opacity:max(0,calc(1 - var(--lib-p)/.55))!important}${docked}.library-open:not([m-library-swipe]) .margin-sidebar>.side{visibility:hidden!important;--m-moves:paused!important}`;

const OWN: Readonly<Record<string, readonly OwnOption[]>> = {
  arcadia: [front('White', '--active')],
  pixel: [
    { id: 'palette', name: 'Palette', sample: ['#f3eee2', '#1d1b36', '#2b2340'], choices: [scheme(null, 'Arcade'), scheme('handheld', 'Handheld', cartridge(0.075, 0.05, 128, 0.07)), scheme('berry', 'Berry', cartridge(0.03, 0.075, 350)), scheme('ink', 'Ink', cartridge(0, 0, 0))] },
    { id: 'pattern', name: 'Pattern', choices: [own(null, 'Dots'), own('grid', 'Grid', grid), own('none', 'None', plain)] },
  ],
  linear: [
    { id: 'palette', name: 'Colors', sample: ['#f4f4f5', '#8a8f98', '#0f1011'], choices: [scheme(null, 'Gray'), scheme('midnight', 'Midnight', leaning(0.045, 262)), scheme('dusk', 'Dusk', leaning(0.045, 300)), scheme('pine', 'Pine', leaning(0.03, 165)), scheme('clay', 'Clay', leaning(0.026, 55))] },
    { id: 'finish', name: 'Contrast', help: 'Of its lines, and the gray words beside them.', choices: [own('low', 'Lower', (css) => lined(css, 0.6)), own(null, 'Normal'), own('high', 'Higher', (css) => inked(lined(css, 1.8)))] },
    { id: 'sites', name: 'Rows show', choices: [own(null, 'Mark and icon'), own('mark', 'Mark', signs('>.avatar')), own('icon', 'Icon', (css) => `${signs(':not(.busy)>.ln-mark')(css)}.linear .margin-sidebar :is(.tab,.pin).busy>.avatar{display:none}`)] },
  ],
  'liquid-glass': [
    // (Clear: the panel's own rule alone, the clear kind with a thin wash over it. Solid: as macOS's own Reduce Transparency has it, in this theme alone.)
    { id: 'glass', name: 'Panels', choices: [own(null, 'Glass'), own('clear', 'Clear Glass', (css) => css.replace(/(background:\s*var\(--pane\);[^{}]*-apple-visual-effect:\s*-apple-system-glass-material)(?=[;}])/g, '$1-clear').replace(/--pane:[^;}]+/g, '--pane:var(--pane-clear)')),
      own('solid', 'Solid', (css) => css.replace(/@media \(prefers-reduced-transparency:\s*reduce\)/g, '@media all'))] },
    // (Drawn by Margin: ui/theme-grounds.ts.)
    { id: 'lights', name: 'Behind them', choices: [own(null, 'Silk'), own('off', 'Plain color')] },
  ],
  material: [{ id: 'palette', name: 'Color style', choices: [own(null, 'Tonal'), own('vibrant', 'Vibrant', roles(1.35, 2.6)), own('expressive', 'Expressive', roles(1, 2, 60)), own('neutral', 'Neutral', roles(0.35, 0.3))] }],
  blocks: [{ id: 'palette', name: 'Colors', sample: ['#e0201b', '#1746a8', '#ffd20a'], choices: [scheme(null, 'Primary'),
    scheme('secondary', 'Secondary', swap({ '#e0201b': '#b9480c', '#1746a8': '#6b2c83', '#ffd20a': '#a9dc5a', '#f2b9b6': '#f3cdb4', '#1f53c0': '#7d3a97', '#8fb0ff': '#e0a8f0' })),
    scheme('faded', 'Faded', swap({ '#e0201b': '#ad4a40', '#1746a8': '#3d5277', '#ffd20a': '#e8cf86', '#f2b9b6': '#e4c4bf', '#1f53c0': '#4a618a', '#8fb0ff': '#a9bcdc', '#e4e7ec': '#e6e3dc' }))] }],
  crowd: [
    { id: 'sites', name: 'Each site’s color', help: 'On its tabs’ part of the line.', choices: [own(null, 'On'), own('off', 'Off', (css) => css.replaceAll(/var\(--site,\s*var\(--(?:k-line|accent)\)\)/g, 'var(--accent)'))] },
    { id: 'thinner', name: 'Thinner rows as tabs add up', choices: [own(null, 'On'), own('off', 'Off', (css) => css.replace(/(\.crowd \.space-pane\[data-crowd="?[123]"?\]\{)[^}]*/g, '$1'))] },
  ],
  fluent: [front('Gray'), { id: 'lights', name: 'Color wash', choices: [own('off', 'Off', wash(0)), own(null, 'Normal'), own('strong', 'Strong', wash(2))] }],
  adwaita: [
    { id: 'header', name: 'Header bar', choices: [own(null, 'White'), own('gray', 'Like the sidebar', (css) => decl(css, ['--header'], () => 'transparent'))] },
    { id: 'button', name: 'New Tab button', choices: [own(null, 'Plain'), own('accent', 'In the accent color', (css) => `${css}.adwaita .margin-sidebar .top .look-new,.adwaita .margin-sidebar .top .look-new:hover{background:var(--fill);color:#ffffff}`)] },
    front('Gray'),
  ],
  carbon: [{ id: 'palette', name: 'Shade', sample: ['#ffffff', '#161616'], choices: [scheme(null, 'White and black'), scheme('soft', 'Two grays', swap({ '#ffffff': '#f4f4f4', '#f4f4f4': '#ffffff', '#161616': '#262626', '#262626': '#393939', '#333333': '#474747', '#393939': '#525252' }))] }, front('Gray')],
  shadcn: [{ id: 'palette', name: 'Base color', sample: ['#ececec', '#a3a3a3', '#27272a'], choices: [scheme(null, 'Neutral'), scheme('stone', 'Stone', greys(0.018, 65)), scheme('slate', 'Slate', greys(0.042, 257)), scheme('moss', 'Moss', greys(0.022, 145))] }, front('Gray')],
  'one-ui': [{ id: 'name', name: 'Space’s name', choices: [own(null, 'Large'), smaller('.one-ui', 64, 20, '--u-small:.9')] }, front('Gray')],
  dots: [
    { id: 'dot', name: 'The dot', kind: 'accent', help: 'Beside the selected tab.', choices: [own(null, 'Red'), own('space', 'The space’s color')] },
    { id: 'letters', name: 'Names in', choices: [own(null, 'Dots'), own('plain', 'Plain letters', (css) => `${decl(css, ['--matrix'], () => 'var(--k-font)')}.dots .margin-sidebar :is(.space-title,.dots-word){font-weight:600}.dots .dots-status{font-size:12px}`)] },
    { id: 'name', name: 'Space’s name', choices: [own(null, 'Large'), smaller('.dots', 51, 20, 'line-height:22px;padding-top:24px')] },
  ],
  metro: [
    { id: 'tilecolor', name: 'Tiles', choices: [own(null, 'In many colors'), own('accent', 'In the accent color', (css) => decl(css, ['--tile'], () => 'oklch(from var(--accent) min(l,.52) c h)'))] },
    { id: 'name', name: 'Space’s name', choices: [own(null, 'Large'), smaller('.metro', 44, 30, 'line-height:40px')] },
  ],
  aqua: [
    { id: 'palette', name: 'Appearance', sample: ['#4a8de2'], choices: [scheme(null, 'Blue'), scheme('graphite', 'Graphite', blues((l, c) => [l, Math.min(c * 0.16, 0.022), 255]))] },
    { id: 'pattern', name: 'Pinstripes', choices: [own(null, 'On'), own('none', 'Off', (css) => decl(css, ['--stripes'], () => 'none'))] },
  ],
  aero: [{ id: 'lights', name: 'Light across the glass', choices: [own(null, 'On'), own('off', 'Off', (css) => decl(css, ['--w-light'], () => 'none'))] }],
  luna: [{ id: 'palette', name: 'Color scheme', sample: ['#0053ee', '#c6d3f7'], choices: [scheme(null, 'Blue'), scheme('olive', 'Olive', blues((l, c) => [l, Math.min(c * 0.62, 0.105), 122])), scheme('silver', 'Silver', blues((l, c) => [l > 0.3 && l < 0.62 ? l + 0.04 : l, Math.min(c * 0.14, 0.018), 285]))] }],
  raycast: [
    { id: 'palette', name: 'Glass', sample: ['#dfdfe3', '#606066', '#19191b'], choices: [scheme(null, 'Graphite'), scheme('ember', 'Ember', greys(0.036, 32)), scheme('fern', 'Fern', greys(0.034, 155)), scheme('tide', 'Tide', greys(0.042, 245)), scheme('plum', 'Plum', greys(0.04, 325))] },
    // (Its sheet has tiles from four favorites on.)
    { id: 'favorites', name: 'Favorites shown as', choices: [own(null, 'A grid from four on'), own('list', 'Always a list', (css) => css.replace(/nth-last-child\(n ?\+ ?4\)/g, 'nth-last-child(n+99)'))] },
    { id: 'keys', name: 'Keys in the sidebar', choices: [own(null, 'Shown'), own('off', 'Hidden', (css) => `${css}.arcadia.raycast .margin-sidebar .rc-key{display:none}`)] },
  ],
  omarchy: [
    { id: 'palette', name: 'Palette when it’s dark', sample: ['#1a1b26', '#7aa2f7', '#f7768e', '#9ece6a', '#e0af68'], choices: [scheme(null, 'Tokyo Night'), ...NIGHTS.map(([value, name, to]) => scheme(value, name, exchange(TOKYO, to)))] },
    { id: 'daylight', name: 'Palette when it’s light', sample: ['#fffcf0', '#205ea6', '#b24339', '#616e2c', '#7f6412'], choices: [scheme(null, 'Flexoki'), ...DAYS.map(([value, name, to]) => scheme(value, name, exchange(FLEXOKI, to)))] },
    { id: 'name', name: 'Spaces in the bar', choices: [own(null, 'Numbers'), own('names', 'Numbers and names', (css) => `${css}.omarchy .margin-sidebar .chip-face{padding:0 7px}.omarchy .margin-sidebar .chip-name{display:block}`),
      own('icons', 'Their icons', (css) => `${css}.omarchy .margin-sidebar .chip:not(.iconless) :is(.chip-n,.chip-front){display:none}.omarchy .margin-sidebar .chip:not(.iconless) .chip-icon{display:block;font-size:13px}.omarchy .margin-sidebar .chip.active:not(.iconless){box-shadow:inset 0 -2px var(--o-fg)}`)] },
  ],
  gray: [{ id: 'palette', name: 'Color scheme', sample: ['#c0c0c0', '#000080'], choices: [scheme(null, 'Standard'), scheme('rain', 'Rainy Day', desk([0.042, 250], [0.06, 250], [0.035, 255])), scheme('brick', 'Brick', desk([0.032, 100], [0.16, 27], [0.06, 45])), scheme('desert', 'Desert', desk([0.028, 82], [0.08, 195], [0.055, 75])), scheme('spruce', 'Spruce', desk([0.05, 152], [0.09, 150], [0.055, 170])), scheme('rose', 'Rose', desk([0.034, 2], [0.11, 5], [0.05, 335]))] }],
  nextstep: [
    { id: 'workspace', name: 'Workspace', help: 'What lies behind the windows.', choices: [own(null, 'From the space'), own('slate', 'Slate', workspace('#555577', '#23233a')), own('gray', 'Gray', workspace('#555555', '#262626'))] },
    { id: 'display', name: 'Display', help: 'MegaPixel: four grays, as on the first of its screens.', choices: [own(null, 'Color'), own('grays', 'MegaPixel', megaPixel)] },
    { id: 'dock', name: 'Dock', choices: [own(null, 'Beside the page'), own('sidebar', 'In the sidebar', (css) => css + inSidebar), own('none', 'Hidden', (css) => `${css}${noColumn}.arcadia.nextstep .margin-sidebar>.side{display:none!important}`)] },
  ],
  macintosh: [
    { id: 'palette', name: 'Screen', sample: ['#ffffff', '#000000'], choices: [scheme(null, 'White'), tinted('phosphor', 'Phosphor', { '#000000': '#02060a', '#ffffff': '#dcebf5' }, '.9', '.92) .02 233'), tinted('portable', 'Portable', { '#000000': '#040603', '#ffffff': '#d6e0c4' }, '.86', '.89) .039 123')] },
    { id: 'pattern', name: 'Desktop pattern', help: 'Between the windows, and in an empty space.', choices: [own(null, 'Each space its own'), ...['Gray', 'Light', 'Dark', 'Dots', 'Rain', 'Brick', 'Scale', 'Tile'].map((name) => own(name.toLowerCase(), name, (css) => `${css}.arcadia.macintosh.macintosh.macintosh,.macintosh :is(.mac-desk,.launcher-ground)[data-pattern][data-pattern]{--desk:var(--p-${name === 'Gray' ? 'desk' : name.toLowerCase()})}`))] },
    { id: 'sites', name: 'Icons', help: 'Of sites and apps, and the signs of spaces.', choices: [own(null, 'Black and white'), own('color', 'In their colors', (css) => `${css}.macintosh :is(.avatar:not(.letter),.mac-sign,.opening-icon,m-pane-loader>img,.menu-icon svg){filter:none!important;mix-blend-mode:normal!important}.macintosh .mac-sign{background:none;color:inherit}.macintosh .mac-sign::after{content:none}`)] },
  ],
  plasma: [
    // (Breeze Twilight: the panel and what opens from it dark in light mode too. Breeze Classic: a dark title bar alone.)
    { id: 'palette', name: 'Color scheme', help: 'In dark mode all three are Breeze Dark.', choices: [own(null, 'Breeze'),
      own('twilight', 'Twilight', (css) => `${css}.arcadia.plasma :is(.panel,.palette,.library,.release-pop,.margin-sidebar .editor,.chip-tip,m-tool-hint,.toast-pill,.notice){color-scheme:dark;color:var(--k-fg)}.arcadia.plasma .palette .cmd-icon img{filter:invert(1) hue-rotate(180deg)}@layer margin-library-panels{:host{color-scheme:dark}}@layer margin-activity{:host{color-scheme:dark}}`),
      own('classic', 'Classic', (css) => decl(decl(decl(css, ['--head'], (v) => v.replace('#dee0e2', '#eff0f1')), ['--cap'], (v) => (v === 'var(--head)' ? 'light-dark(#475057,#292c30)' : v)), ['--cap-fg'], () => '#fcfcfc'))] },
    { id: 'panel', name: 'Panel', choices: [own(null, 'Floating'), own('flush', 'On the window’s edge', (css) => `${decl(css, ['--gap'], () => '0px')}.arcadia.plasma .panel,.arcadia.plasma .margin-sidebar::before,.arcadia.plasma :is(.page,.card-edge,.launcher-slot,.page-loader){border-radius:0!important}`)] },
  ],
  platinum: [
    { id: 'palette', name: 'Variation', help: 'For scroll bars, menus and icons.', sample: ['#ccccff', '#9999ff', '#6666cc', '#333399'], choices: [scheme(null, 'Lavender'), scheme('azul', 'Azul', variation('#93b6ea', '#7599d0', '#6686b7', '#4a6999')),
      scheme('bondi', 'Bondi', variation('#67dacd', '#5ab9ad', '#308f91', '#0d716a')), scheme('emerald', 'Emerald', variation('#66ff99', '#33cc66', '#339966', '#006633')), scheme('gold', 'Gold', variation('#ffff00', '#cccc00', '#949400', '#626200')),
      scheme('copper', 'Copper', variation('#ffcc99', '#ff9966', '#cc6633', '#993300')), scheme('crimson', 'Crimson', variation('#ff9999', '#ff6666', '#cc3333', '#990000')), scheme('magenta', 'Magenta', variation('#ff99ff', '#cc66cc', '#993399', '#660066')),
      scheme('silver', 'Silver', variation('#cccccc', '#aaaaaa', '#777777', '#555555'))] },
    { id: 'highlight', name: 'Highlight color', help: 'For what’s chosen in lists, and selected text.', choices: [own(null, 'As the variation'), own('yellow', 'Yellow', highlight('#ffff99', '#5c5a1e')), own('green', 'Green', highlight('#ccffcc', '#2c5c34')),
      own('blue', 'Blue', highlight('#cce6ff', '#2a5278')), own('rose', 'Rose', highlight('#ffcccc', '#74363e')), own('gray', 'Gray', highlight('#cccccc', '#5c5c63'))] },
    { id: 'letters', name: 'Large system font', help: 'For menus and headings.', choices: [own(null, 'Platinum System'), own('views', 'Platinum Views', (css) => decl(css, ['--o-bold'], () => 'var(--k-font)')), own('system', 'The Mac’s own', (css) => decl(css, ['--o-bold'], () => '-apple-system,system-ui,sans-serif'))] },
    { id: 'pattern', name: 'Desktop', choices: [own(null, 'Woven'), own('none', 'Plain', (css) => decl(css, ['--o-weave'], () => 'linear-gradient(transparent,transparent)'))] },
  ],
  ubuntu: [
    // (Yaru's ten. What's behind white words, or is words, the theme works out from the one.)
    { id: 'palette', name: 'Color', sample: ['#e95420'], choices: [scheme(null, 'Orange'), ...([['bark', 'Bark', '#787859'], ['sage', 'Sage', '#657b69'], ['olive', 'Olive', '#4b8501'], ['viridian', 'Viridian', '#03875b'], ['prussian', 'Prussian Green', '#308280'],
      ['blue', 'Blue', '#0073e5'], ['purple', 'Purple', '#7764d8'], ['magenta', 'Magenta', '#b34cb3'], ['red', 'Red', '#da3450']] as const).map(([value, name, hex]) => scheme(value, name, swap({ '#e95420': hex })))] },
    { id: 'dock', name: 'Dock', choices: [own(null, 'Along the whole edge'), own('floating', 'As long as its icons', (css) => `${css}${FLOATING}`)] },
    { id: 'pattern', name: 'Wallpaper', help: 'A space’s own picture stays.', choices: [own(null, 'Aubergine'),
      own('gray', 'Warm gray', (css) => decl(css, ['--u-wall'], (v) => v.replace(/linear-gradient\(118deg.*$/, 'linear-gradient(118deg,#2b2927 0%,#3b3835 28%,#6b655f 62%,#aea79f 100%)'))),
      own('space', 'In the space’s color', (css) => decl(css, ['--u-wall'], (v) => v.replace(/linear-gradient\(118deg.*$/, 'linear-gradient(118deg,oklch(from var(--space-shown) .22 min(c,.07) h) 0%,oklch(from var(--space-shown) .36 min(c,.11) h) 34%,oklch(from var(--space-shown) .52 min(c,.15) h) 70%,oklch(from var(--space-shown) .68 min(c,.17) h) 100%)'))),
      own('none', 'None', (css) => `${css}.arcadia.ubuntu{--frame-inset:0px;--frame-radius:0px}.arcadia.ubuntu :is(.wall,.card-edge){display:none}`)] },
  ],
  beos: [
    { id: 'palette', name: 'Colors', choices: [own(null, 'Yellow'),
      own('space', 'The space’s', tabbed([tone(0.77), tone(0.9, 0.06), tone(0.5), tone(0.52), tone(0.93, 0.05), tone(0.92, 0.05), tone(0.79), tone(0.71), tone(0.38)])),
      own('ember', 'Ember', tabbed(['#e34911', '#ff9c70', '#8f2a05', '#8f2a05', '#ffa27a', '#ffa27a', '#e34911', '#c8440f', '#5c1c04'], ['#4a3a36', '#2c2320']))] },
    { id: 'finish', name: 'Drawn', choices: [own(null, 'Flat, as Release 5'), own('soft', 'Soft, as Haiku', (css) => css + SOFT)] },
  ],
  airbnb: [
    { id: 'things', name: 'Spaces’ icons', choices: [own(null, 'Small and 3D'), own('signs', 'As you chose them', (css) => css + SIGNS), own('names', 'Names only', (css) => css + NAMES)] },
    { id: 'hearts', name: 'Hearts on favorites', choices: [own(null, 'On'), own('off', 'Off', (css) => `${css}.airbnb .air-heart{display:none}`)] },
    { id: 'sites', name: 'Sites under pinned tabs', help: 'Without them, more rows fit.', choices: [own(null, 'On'), own('off', 'Off', (css) => `${decl(css, ['--row-two'], () => 'var(--k-row)')}.airbnb .margin-sidebar .air-site{display:none}.airbnb .margin-sidebar .pin .air-pic{--pic:min(26px,var(--k-row) - 4px);width:var(--pic);height:var(--pic);margin:0 calc((28px - var(--pic))/2)}`)] },
  ],
  'teenage-engineering': [
    { id: 'palette', name: 'Body', choices: [own(null, 'Gray'), own('black', 'Black', (css) => css + BLACK), own('space', 'In the space’s color', (css) => inBody(css))] },
    { id: 'button', name: 'Knob', choices: [own(null, 'In the accent color'), knob('white', 'White', '#efeeeb', '#ff4b14'), knob('black', 'Black', '#2d2c2f', '#ffffff'), knob('space', 'In the space’s color', 'var(--space-color)', '#ffffff')] },
    { id: 'display', name: 'Display', choices: [own(null, 'Black glass'), own('lcd', 'Gray LCD', lcd)] },
  ],
  dos: [
    { id: 'palette', name: 'Colors', sample: ['#0000aa', '#55fffe', '#fffffe'], choices: [scheme(null, 'Commander'), { value: 'turbo', name: 'Turbo', paint: swap({ '#55fffe': '#ffff55' }), css: turbo },
      mono('green', 'Mono green', ['#55ff55', '#00aa00', '#005500'], ['#002b00', '#006a00', '#3a6b3a']), mono('amber', 'Mono amber', ['#ffb000', '#b87800', '#5c3c00'], ['#2e1c00', '#6b4000', '#6e5a3a']), mono('white', 'Mono white', ['#ffffff', '#aaaaaa', '#555555'], ['#000000', '#000000', '#555555'])] },
    { id: 'lines', name: 'Lines on the screen', help: 'How high its rows are.', choices: [own('25', '25', lines(24)), own(null, '43'), own('50', '50', lines(16))] },
    { id: 'keys', name: 'Row of keys', choices: [own(null, 'On'), own('off', 'Off', (css) => `${decl(css, ['--k-keys'], () => '0px')}.dos .margin-sidebar>.bar>.keys{display:none}`)] },
  ],
  vercel: [
    { id: 'lines', name: 'Grid lines', choices: [own(null, 'With crosses'), own('plain', 'Lines alone', (css) => decl(css, ['--cross'], () => 'transparent')),
      own('none', 'None', (css) => `${decl(css, ['--cross'], () => 'transparent')}.arcadia.vercel{--rule:transparent}`)] },
    { id: 'lights', name: 'Dots beside tabs', help: 'Green for an open one, gray for one that sleeps.', choices: [own(null, 'On every tab'),
      own('open', 'On open ones', (css) => `${css}.vercel .margin-sidebar :is(.pin:not(.open),.tab.asleep,.tab.not-open,.pin.asleep)>.v-dot{background:none}`),
      own('none', 'None', (css) => `${css}.vercel .margin-sidebar .v-dot{display:none!important}`)] },
    { id: 'letters', name: 'Addresses and numbers', choices: [own(null, 'In Geist Mono'), own('same', 'As the rest', (css) => decl(css, ['--mono'], () => 'var(--k-font)'))] },
  ],
  duolingo: [
    { id: 'button', name: 'Button color', choices: [own(null, 'Green'), thick('blue', 'Blue', '#1cb0f6,#49c0f8', '#1899d6,#1899d6', '#04293c,#131f24'), thick('purple', 'Purple', '#ce82ff,#ce82ff', '#a568cc,#a568cc', '#2d0a47,#131f24'), thick('orange', 'Orange', '#ff9600,#ffab33', '#cd7900,#d79433', '#3d2000,#131f24'),
      own('space', 'The space’s color', buttons('var(--space-color)', 'color-mix(in srgb,var(--space-color) 78%,#000000)', 'oklch(from var(--space-color) clamp(.2,calc((.6 - l) * 1000),1) clamp(0,calc((l - .6) * 1000),min(c,.07)) h)'))] },
    { id: 'path', name: 'Favorites’ path', choices: [own(null, 'Winding'), own('straight', 'Straight', (css) => decl(css, ['--wave'], () => '0px'))] },
    { id: 'counters', name: 'Counters over the page', help: 'Tabs, what’s playing and downloads.', choices: [own(null, 'On'), own('off', 'Off', (css) => `${css}.arcadia.duolingo .margin-sidebar .d-counts{display:none}`)] },
  ],
};
/** Duolingo's thick button: its color, the edge it stands on, its letters. */
function buttons(color: string, edge: string, letters: string) {
  const to: Record<string, string> = { '--btn': color, '--btn-lip': edge, '--on-btn': letters };
  return (css: string) => decl(css, Object.keys(to), (_, name) => to[name]);
}
/** The same in one of its named colors, each `light,dark`. */
function thick(value: string, name: string, color: string, edge: string, letters: string): Choice {
  return own(value, name, buttons(`light-dark(${color})`, `light-dark(${edge})`, `light-dark(${letters})`));
}
/** Airbnb's spaces with the signs they were given, a space with none a dot in its color; and its category tabs as words alone, docked
    and where they all have the room. */
const SIGNS = '.arcadia.airbnb :is(.chip,.lib-card) .air-thing:not(.air-large)>b{--move:airbnb-hop;--steps:cubic-bezier(.3,0,.3,1);right:0;width:auto;background:none;font-size:calc(var(--size,44px)*.56)}'
  + '.arcadia.airbnb :is(.chip,.lib-card).iconless .air-thing:not(.air-large)>b{font-size:0;background:none}.arcadia.airbnb :is(.chip,.lib-card).iconless .air-thing:not(.air-large)>b::before{content:"";width:calc(var(--size,44px)*.36);height:calc(var(--size,44px)*.36);border-radius:50%;background:var(--chip-color,var(--space-color))}';
const NAMES = ['.chip{min-width:50px;max-width:none;height:36px;justify-content:center;padding:0 4px;font-size:13px}', '.chip-face{display:none}', '.air-name{display:block}']
  .map((rule) => `.airbnb:not([data-sidebar="hidden"],[data-sidebar="peek"]) .margin-sidebar .spaces:not([m-crowded]) ${rule}`).join('');
/** Teenage Engineering's machine in the space's color: each of its values at its own lightness, in the light and the dark. */
function inBody(css: string) {
  const to: Record<string, [light: number, c: number, dark: number, c2: number]> = {
    '--face': [0.82, 0.125, 0.27, 0.055], '--key': [0.92, 0.055, 0.36, 0.06], '--key-hover': [0.95, 0.04, 0.41, 0.06], '--hi': [0.97, 0.03, 0.5, 0.06], '--lo': [0.62, 0.11, 0.12, 0.03], '--seam': [0.53, 0.1, 0.1, 0.02],
    '--off': [0.7, 0.09, 0.42, 0.05], '--k-hover': [0.86, 0.1, 0.32, 0.06], '--k-press': [0.77, 0.12, 0.22, 0.05], '--k-active': [0.94, 0.05, 0.4, 0.06], '--k-behind': [0.85, 0.105, 0.31, 0.055], '--k-line': [0.73, 0.11, 0.37, 0.05],
    '--k-base-light': [0.72, 0.14, 0.72, 0.14], '--k-base-dark': [0.18, 0.05, 0.18, 0.05] };
  const at = (l: number, c: number) => `oklch(from var(--space-color) ${l} min(c,${c}) h)`;
  return decl(css, Object.keys(to), (_, name) => { const [l, c, l2, c2] = to[name]; return name.startsWith('--k-base') ? at(l, c) : `light-dark(${at(l, c)},${at(l2, c2)})`; });
}
/** Its machine black in the light too, on the same light table; what's paper stays. */
const BLACK = '.arcadia.teenage-engineering{--seam:#000000}.arcadia.teenage-engineering :is(.margin-sidebar,.library,m-page-toolbar,m-chrome-bar,m-divider,.pick){color-scheme:dark;color:var(--k-fg)}';
/** Its displays as gray LCDs: dark letters, no light behind them. */
function lcd(css: string) {
  const signs = '.teenage-engineering .palette .cmd-icon img{filter:none}.teenage-engineering .palette [aria-selected="true"] .cmd-icon img{filter:invert(1)}';
  return Object.entries({ '--glass': '#bcc0b3', '--glass-2': '#adb1a4', '--glass-hover': '#b4b8ab', '--glass-key': '#a2a698', '--glass-tick': '#6d7064', '--glass-tick-2': '#8c9083', '--glass-ink': '#15160f', '--glass-dim': '#43463b',
    '--glass-line': '#8f9385', '--glass-off': '#b0b4a7', '--glass-lit': '#8c2300', '--glass-edge': 'inset 0 0 0 1px light-dark(#6f7267,#4b4d45),inset 0 2px 3px rgb(0 0 0/28%)' }).reduce((now, [name, value]) => decl(now, [name], () => value), css) + signs;
}
/** Its knob in another color, and the line on it. */
function knob(value: string, name: string, color: string, mark: string) {
  return own(value, name, (css) => decl(decl(css, ['--knob'], () => color), ['--knob-mark'], () => mark));
}

/** Ubuntu's dock in the middle of its edge, 10 px from it, round, no longer than what's in it. */
const DOCKED = '.arcadia.ubuntu:not([data-sidebar="hidden"],[data-sidebar="peek"])';
const FLOATING = `${DOCKED}{--u-dock:calc(var(--k-tile) + 18px);--u-dock-in:calc(var(--k-tile) + 8px)}${DOCKED} .margin-sidebar>.dock{left:10px;top:calc(50% + var(--k-strip) / 2);bottom:auto;width:var(--u-dock-in);max-height:calc(100% - var(--k-strip) - 20px);translate:0 -50%;border:0;border-radius:22px}`
  + `.arcadia.ubuntu[data-side="right"]:not([data-sidebar="hidden"],[data-sidebar="peek"]) .margin-sidebar>.dock{left:auto;right:10px}${DOCKED} .dock-fit{flex:0 1 auto}${DOCKED} .dock-fits{height:auto}`;
/** A text screen's rows, this many px high. */
function lines(px: number) {
  return (css: string) => decl(css, ['--k-row', '--row-h'], () => `${px}px`);
}
/** Turbo Pascal's screen: white lines, yellow letters, a gray bar, a green pointer, red keys on gray. In light mode the paper stays white. */
function turbo(css: string) {
  const to = { ink: '#000000,#ffff55', line: '#0000aa,#ffffff', head: '#0000aa,#55ffff', strong: '#0000aa,#ffffff', dim: '#555555,#aaaaaa', off: '#aaaaaa,#5555ff', sign: '#008200,#55ff55', cur: '#aaaaaa,#aaaaaa', 'cur-ink': '#0000aa,#0000aa', hov: '#00aa00,#00aa00', 'hov-ink': '#000000,#000000', many: '#aa0000,#55ffff' };
  return `${css}.arcadia.dos:not([m-background]),.arcadia.dos:not([m-background]) [data-paper]:not([m-grounded]){--d-paper:light-dark(#ffffff,#0000aa)!important;${Object.entries(to).map(([k, v]) => `--d-${k}:light-dark(${v})!important;`).join('')}--d-key-bg:#aaaaaa;--d-key-ink:#840000}`;
}
/** A screen of one ink. In dark: bright for letters and the bar, `mid` for lines, papers and the pointer, on black. In light
 *  the paper stays white: `ink` for letters, `line` for lines, names and the bar, `dim` for what's said beside them. */
function mono(value: string, name: string, [bright, mid, low]: string[], [ink, line, dim]: string[]): Choice {
  const to = (all: string, hexes: string[]) => Object.fromEntries(hexes.map((h) => [h, all]));
  return { value, name, paint: swap({ ...to(bright, ['#55ffff', '#55fffe', '#ffffff', '#fffffe', '#ffff55', '#55ff55']), ...to(mid, ['#aaaaaa', '#00aaaa', '#00aa00', '#5555ff']), ...to(low, ['#555555', '#2a2a2a', '#004444']), ...to('#000000', ['#0000aa', '#000084', '#aa0000', '#aa00aa', '#aa5500', '#840000']) }),
    css: (css) => { // (The colors are swapped by now: a pair's light one is told by what it became, or by the name it's under.)
      const day = (hex: string) => ({ [bright]: '#ffffff', '#000000': ink, [low]: dim, '#008200': line } as Record<string, string>)[hex] ?? hex;
      const light = (text: string, to: (was: string) => string) => text.replace(/(light-dark\()((?:[^(),]|\((?:[^()]|\([^()]*\))*\))+)/g, (_, head: string, was: string) => head + to(was));
      const named = (sheet: string, names: string[], color: string) => decl(sheet, names, (v) => light(v, () => color));
      return named(named(named(light(css, (was) => paintText(was, day)), ['--d-line', '--d-head', '--d-strong', '--d-cur', '--d-many', '--k-accent'], line), ['--d-cur-ink'], '#ffffff'), ['--d-hov'], mid);
    } };
}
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
  const key = `${id} ${chosen.palette} ${chosen.daylight}`, kept = painters.get(key);
  if (kept) return kept;
  // (Omarchy's dark palette and its light one: no color of the sheet is in both.)
  const [paint, also] = (['palette', 'daylight'] as const).map((o) => chosen[o] && ownOptions(id).find((x) => x.id === o)?.choices.find((c) => c.value === chosen[o])?.paint).filter((x) => !!x);
  if (!paint) return null;
  const f = painter(also ? (l, c, h, hex) => paint(l, c, h, hex) ?? also(l, c, h, hex) : paint);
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
    const at = chosen[o.id]; // (a scheme can change more than its colors)
    if (at === undefined) continue;
    if (o.id === 'dot') out = decl(out, ['background'], (v) => (v.trim() === '#d71921' ? (at === 'space' ? 'var(--space-color)' : at) : v));
    else out = o.choices.find((c) => c.value === at)?.css?.(out) ?? out;
  }
  return out;
}
