// What a person changes about a theme in the store (ui/theme-options.ts) is found in its styles by name: a row's height is
// `var(--k-row)`, a corner is a `border-radius` in px. A part a look draws itself (scripts/look-parts.ts) can lose such a name,
// and the option then does nothing there. `optionsLostBy` says which name, in which file; `node scripts/look-part.ts --check`
// prints it, tests/looks-parts.test.ts holds every look to it, and tests/theme/theme-options.test.ts says it beside what it drew.
import { existsSync } from 'node:fs';
import { sanitizeCss } from '../app/shared/ui/sanitize.ts';
import { OPTION_NAMES, themeOptions, tunedCss, type OptionId } from '../app/shared/ui/theme-options.ts';
import { ownOptions } from '../app/shared/ui/theme-own-options.ts';
import { themeGround } from '../app/shared/ui/theme-grounds.ts';
import { classesOf, ownParts, SHARED, themeText, type OwnParts } from './look-parts.ts';

const THEMES = new URL('../app/shared/ui/themes/', import.meta.url);

/** What each option finds in a theme's styles: what a part of its own must keep. One theme's own options: `<id>.<option>`. */
export const OPTION_FINDS: Readonly<Record<string, string>> = {
  text: 'type sizes in px (font-size, font), or var(--k-size)',
  font: 'text in var(--k-font), or inherited',
  rows: 'a row\'s height as var(--k-row)',
  tiles: 'a favorite\'s height as var(--k-tile), and its .avatar or .fav in .favorite-tile',
  corners: 'border-radius in px, or var(--k-r), var(--k-r-field), var(--k-r-card)',
  gap: 'the page\'s room as --frame-inset, in px',
  shadow: 'the page\'s edge: .card-edge after .page',
  accent: 'the accent as var(--accent), and what the look starts it with as --k-accent',
  tint: 'the ground\'s share of the space\'s color as --k-tint and --k-tint-dark, in %',
  palette: 'colors written out: #rrggbb, or rgb()',
  front: 'the row in front as var(--k-active)',
  name: 'the space\'s name in .space-title, its room --k-title-room',
  'arcadia.front': 'the row in front as var(--active)',
  'arcadia.accent': 'the accent as var(--accent)',
  'pixel.pattern': 'its dots as radial-gradient(var(--dots) 1px, transparent 1px)',
  'linear.finish': 'its lines as --k-line and --k-surface-line in %, its grays as --k-muted, --ln-list, --ln-open and --ln-faint',
  'linear.sites': 'a row\'s mark as .ln-mark and its icon as .avatar, right in .tab and .pin',
  'liquid-glass.glass': 'its solid panels under @media (prefers-reduced-transparency: reduce)',
  'liquid-glass.lights': 'nothing: what lies under the glass is Margin’s to draw (ui/theme-grounds.ts)',
  'blocks.accent': 'the accent as var(--accent), its blue as --blue',
  'blocks.palette': 'its own colors as they were: #e0201b, #1746a8, #ffd20a',
  'luna.accent': 'the accent as var(--accent), its blue as --k-active',
  'raycast.palette': 'its own grays, each with next to no color: #rrggbb, or rgb()',
  'raycast.favorites': 'its tiles as .favorite-tile:nth-child(2):nth-last-child(n + 4)',
  'raycast.keys': 'a row\'s key as .rc-key',
  'carbon.palette': 'its own grays as they were: #ffffff, #f4f4f4, #161616, #262626, #393939',
  'material.palette': 'its roles (--primary, --secondary-container and the others) as oklch(from var(--space-color) …)',
  'crowd.sites': 'a site\'s color as var(--site, var(--k-line)) and var(--site, var(--accent))',
  'crowd.thinner': 'its thinner rows as .crowd .space-pane[data-crowd="1"] { … }, to 3',
  'fluent.lights': 'its wash as the background of .arcadia.fluent .margin-sidebar::before, each share under 20%',
  'adwaita.header': 'the header bar\'s ground as --header',
  'adwaita.button': 'its New Tab button as .look-new in .top',
  'dots.dot': 'the dot as background: #d71921',
  'dots.letters': 'dotted letters in var(--matrix)',
  'dots.accent': 'what is lit as var(--lit), a word on it as var(--on-lit)',
  'dos.accent': 'the command box\'s bar as var(--accent)',
  'dos.lines': 'a row\'s height as var(--k-row)',
  'dos.keys': 'the row of keys as .keys in .bar, the two rows as --k-foot',
  'metro.tilecolor': 'a tile\'s color as --tile',
  'beos.palette': 'the tab and its boxes as --b-tab, --b-tab-hi … --b-x-deep, #ffcb00 where it\'s written out, the desktop as --b-desk, --b-desk-dark',
  'beos.finish': 'buttons as .b-btn, tabs as .b-tab, the window\'s own as .b-stub',
  'aqua.pattern': 'its pinstripes as --stripes',
  'vercel.lines': 'its grid\'s lines as var(--rule), the crosses as --cross',
  'vercel.lights': 'a tab\'s dot as .v-dot in its row',
  'vercel.letters': 'addresses and numbers in var(--mono), set as --mono',
  'nextstep.workspace': 'the workspace as --n-ground-light and --n-ground-dark, the space it slides to as --n-to-light and --n-to-dark',
  'nextstep.display': 'its colors written out: #rrggbb; its pictures as data:image/svg+xml;base64 in the sheet',
  'nextstep.dock': 'the Dock as .margin-sidebar > .side with .favorites and .docked-only in it, the File Viewer as .nx-viewer',
  'macintosh.palette': 'its two values written out, #000000 and #ffffff, its icons\' filter as --bit',
  'macintosh.pattern': 'its desktop as var(--desk) on .mac-desk and .launcher-ground, its patterns as --p-gray to --p-tile',
  'macintosh.sites': 'icons as .avatar, a space\'s sign as .mac-sign',
  'plasma.palette': 'its bars as --head: …#dee0e2…, --cap: var(--head) and --cap-fg; its popups by their classes, colored by light-dark()',
  'plasma.panel': 'the room round its panel as --gap',
  'platinum.highlight': 'what is chosen in a list box as --o-hl',
  'platinum.letters': 'its bold face as var(--o-bold)',
  'platinum.pattern': 'the desktop\'s weave as --o-weave',
  'omarchy.palette': 'its colors in the dark as they were (Tokyo Night): #1a1b26, #7aa2f7 and the others written out',
  'omarchy.daylight': 'its colors in the light as they were (Flexoki): #fffcf0, #205ea6 and the others written out',
  'omarchy.name': 'a space in the bar as .chip with .chip-n, .chip-front, .chip-name and .chip-icon in it',
  'ubuntu.dock': 'the Dock as .margin-sidebar > .dock, as wide as --u-dock, its icons in .dock-fit',
  'ubuntu.pattern': 'the wallpaper as --u-wall, its last layer linear-gradient(118deg, …), drawn on .wall',
  'duolingo.button': 'the thick button\'s color, its edge and its letters as --btn, --btn-lip and --on-btn',
  'duolingo.path': 'how much lower every other favorite is as --wave',
  'duolingo.counters': 'the counters as .d-counts in the page\'s head (parts/sidebar.html)',
  'airbnb.things': 'a space\'s icon as .air-thing with a b in it, in .chip or .lib-card; its name as .air-name',
  'airbnb.hearts': 'a favorite\'s heart as .air-heart',
  'airbnb.sites': 'a pin\'s site as .air-site, the height of a row with one as --row-two',
  'airbnb.accent': 'the accent as var(--accent), its red as --a-red and --a-main',
  'teenage-engineering.palette': 'the machine\'s values as --face, --key, --hi, --lo, --seam, --off and --k-hover to --k-line, its ground as --k-base-light, #bdbcb7',
  'teenage-engineering.button': 'the knob as var(--knob), its line as var(--knob-mark)',
  'teenage-engineering.display': 'the display as var(--glass) and the names that start so',
  'aero.lights': 'its light as .margin-sidebar::before and .margin-sidebar .top::before',
};
/** What option `o` finds in theme `id`. */
export const findsFor = (id: string, o: string) => OPTION_FINDS[`${id}.${o}`] ?? OPTION_FINDS[o];

/** Every declaration of a sheet, with the rule it's in. */
export function declarations(css: string): { at: string, name: string, value: string }[] {
  const out: { at: string, name: string, value: string }[] = [];
  for (const [, at, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    // (A `;` in quotes or brackets, a picture's address, ends nothing.)
    const parts = [''];
    let depth = 0, quote = '';
    for (const c of body) {
      if (quote) quote = c === quote ? '' : quote;
      else if (c === '"' || c === '\'') quote = c;
      else depth += c === '(' ? 1 : c === ')' ? -1 : 0;
      if (c === ';' && !depth && !quote) parts.push(''); else parts[parts.length - 1] += c;
    }
    for (const d of parts) {
      const [, name, value] = /^\s*([\w-]+)\s*:([\s\S]*)$/.exec(d) ?? [];
      if (name) out.push({ at: at.trim().replace(/\s+/g, ' '), name, value: value.replace('!important', '').trim() });
    }
  }
  return out;
}

const UNIT = /(?<![\w#-])\d*\.?\d+(rem|pt|pc|cm|mm|in|Q|vw|vh|vmin|vmax|cqw|cqh|cqi|cqb|ch|ex|lh|rlh)\b/;
const SIZE_WORD = /(?<![\w-])(xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)(?![\w-])/;
const COLOR_WORD = new RegExp(`(?<![\\w#.-])(${'aqua black blue brown coral crimson cyan fuchsia gold gray green grey indigo ivory khaki lavender lime magenta maroon navy olive orange orchid pink plum purple red salmon silver tan teal tomato turquoise violet wheat white yellow'.split(' ').map((c) => `(?:light|dark|medium|deep|pale|hot)?${c}`).join('|')})(?![\\w(.-])`, 'i');
const COLOR_FUNCTION = /(?<![\w-])(hsla?|hwb|lab|lch|oklab|oklch|color)\(\s*(?!from\b)[^)]*\)/;
const PAINTED = /^(color|background(-color|-image)?|border(-\w+)*|outline(-color)?|box-shadow|text-shadow|fill|stroke|caret-color|--(?!k-font)[\w-]+)$/;

type Vars = ReadonlyMap<string, string[]>;
/** Whether a value is worked out from one of `names`, itself or by way of other variables (`--rh: round(var(--k-row), 2px)`). */
const from = (value: string, names: readonly string[], vars: Vars, seen: string[] = []): boolean => [...value.matchAll(/var\(\s*(--[\w-]+)/g)]
  .some(([, name]) => names.includes(name) || (!seen.includes(name) && (vars.get(name) ?? []).some((held) => from(held, names, vars, [...seen, name]))));
/** Why a size isn't one its option changes; null: it is. `names`: the variables the option changes. */
function apart(value: string, names: readonly string[], vars: Vars, seen: string[] = []): string | null {
  const unit = UNIT.exec(value);
  if (unit) return `${unit[0]} isn't in px`;
  for (const [, name] of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
    if (names.includes(name) || seen.includes(name)) continue;
    for (const held of vars.get(name) ?? []) {
      if (/\dpx/.test(held) && !from(held, names, vars)) return `${name} holds ${held}, which no option changes`;
      const why = apart(held, names, vars, [...seen, name]);
      if (why) return `${name}: ${why}`;
    }
  }
  return null;
}

/** What theme `id`'s options no longer find, one line each; nothing: they all do. `sheet`: its style sheet as it's built.
 *  (Whether what's found is enough is drawn: tests/theme/theme-options.test.ts.) */
export const optionsLostBy = (id: string, sheet: string, own: OwnParts = ownParts(id)): string[] => [...sheetLost(id, sheet), ...partsLost(id, own)];

/** The line an option's loss is said in. */
const line = (id: string, file: string, o: OptionId, what: string) => `${id}/${file}: ${what}. “${themeOptions(id).find((x) => x.id === o)?.name}” finds ${findsFor(id, o)}`;

/** Whether a value changes what Margin itself draws under the theme (ui/theme-grounds.ts). */
const drawn = (id: string, o: OptionId, v: string) => JSON.stringify(themeGround(id, null, 'light', { [o]: v })) !== JSON.stringify(themeGround(id, null, 'light'));

/** The options that change nothing in the whole sheet, nor what Margin draws under the theme. */
export function sheetLost(id: string, sheet: string): string[] {
  const css = sanitizeCss(sheet).css;
  return themeOptions(id).flatMap((o) => {
    const values = o.kind === 'px' ? [o.max!] : o.kind === 'accent' ? ['#d63031'] : o.choices!.map((c) => c.value).filter((v) => v !== null);
    const same = values.filter((v) => tunedCss(css, id, { [o.id]: v }) === css && !(typeof v === 'string' && drawn(id, o.id, v)));
    return same.length ? [line(id, 'theme.css', o.id, `nothing in it changes with “${o.name}”${same.length < values.length ? ` ${same.join(', ')}` : ''}`)] : [];
  });
}

/** What the look says itself, and the parts it owns, that an option can't change. */
export function partsLost(id: string, own: OwnParts, look = existsSync(new URL(`${id}/look.css`, THEMES)) ? themeText(`${id}/look.css`) : ''): string[] {
  const out: string[] = [];
  const options = themeOptions(id), offers = (o: OptionId) => options.some((x) => x.id === o);
  const say = (file: string, o: OptionId, what: string) => out.push(line(id, file, o, what));
  const files = [...own.css].map(([part, text]) => ({ part, file: `parts/${part}.css`, all: declarations(text) }));
  const its = { part: '', file: 'look.css', all: declarations(look) };
  const vars = new Map<string, string[]>();
  for (const { name, value } of [...SHARED.flatMap((s) => declarations(themeText(s))), ...its.all, ...files.flatMap((f) => f.all)]) if (name.startsWith('--')) vars.set(name, [...(vars.get(name) ?? []), value]);

  // The numbers the options change, where the look says them.
  for (const { file, all } of [its, ...files]) for (const { at, name, value } of all) {
    const o = (['rows', 'tiles', 'text', 'gap'] as const).find((x) => (OPTION_NAMES[x] as readonly string[]).includes(name) && name.startsWith('--'));
    const why = o && offers(o) && apart(value, OPTION_NAMES[o], vars);
    if (why) say(file, o!, `${name}: ${value} (${at}): ${why}`);
  }
  for (const { part, file, all } of files) {
    const tall = (names: readonly string[]) => all.some(({ name, value }) => /^(--[\w-]+|(min-|max-)?height|(min-|max-)?block-size|line-height|flex(-basis)?|grid-(auto|template)-rows|grid-template|font)$/.test(name) && from(value, names, vars));
    if (part === 'rows' && offers('rows') && !tall(OPTION_NAMES.rows)) say(file, 'rows', 'no height in it is var(--k-row)');
    if (part === 'favorites') {
      if (offers('tiles') && !tall(OPTION_NAMES.tiles)) say(file, 'tiles', 'no height in it is var(--k-tile)');
      else if (!offers('tiles') && offers('rows') && !tall(OPTION_NAMES.rows)) say(file, 'rows', 'favorites here are rows, and no height in it is var(--k-row)');
    }
    for (const { at, name, value } of all) {
      if (name === 'font-size' || name === 'font') {
        const size = name === 'font' ? value.split('/')[0] : value, word = SIZE_WORD.exec(size);
        const why = word ? `${word[0]} isn't in px` : apart(size, OPTION_NAMES.text, vars) ?? (name === 'font' && /[^\s\d.]\d*\.?\d+px/.test(size) ? 'the size in it is worked out: say it in font-size' : null);
        if (why) say(file, 'text', `${name}: ${value} (${at}): ${why}`);
      }
      if (offers('corners') && /^border(-\w+-\w+)?-radius$/.test(name)) {
        const why = apart(value, OPTION_NAMES.corners, vars);
        if (why) say(file, 'corners', `${name}: ${value} (${at}): ${why}`);
      }
      if (offers('palette') && ownOptions(id).some((o) => o.id === 'palette' && o.choices.some((c) => c.paint)) && PAINTED.test(name)) {
        const plain = value.replace(/var\(\s*--[\w-]+|"[^"]*"|'[^']*'|url\([^)]*\)/g, ''), found = COLOR_FUNCTION.exec(plain) ?? COLOR_WORD.exec(plain);
        if (found) say(file, 'palette', `${name}: ${value} (${at}): ${found[0]} isn't written out`);
      }
    }
  }
  // What an option's own rules are for.
  const favorites = own.html.get('favorites'), page = own.html.get('window');
  if (favorites !== undefined && offers('tiles')) {
    const has = classesOf(favorites);
    if (!has.has('favorite-tile') || !(has.has('avatar') || has.has('fav'))) say('parts/favorites.html', 'tiles', `no class="${has.has('favorite-tile') ? 'avatar" or class="fav' : 'favorite-tile'}" in it`);
  }
  if (page !== undefined && offers('shadow')) {
    const [at, edge] = ['page', 'card-edge'].map((c) => page.search(new RegExp(`class="(?:[^"]* )?${c}(?: [^"]*)?"`)));
    if (at < 0 || edge < at) say('parts/window.html', 'shadow', at < 0 ? 'no class="page" in it' : edge < 0 ? 'no class="card-edge" in it' : 'its .card-edge comes before the .page');
  }
  return out;
}
