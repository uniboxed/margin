// The table of everything that can be changed about a theme, once: the rows of Edit Theme, the steps ("bigger rows"), the
// names of the changes in a theme's list, the core's check of a change, what an AI may choose from and what Margin says it
// can do are all made from it. So a change typed, pressed or asked for is the same change, and one Undo takes back any of them.
//
// A field's value is kept in the theme's own settings (`settings.themes[id]`) under its `key`; a field that isn't there, or
// has its `own` value, is the theme's own. What draws them: ui/theme-options.ts (the first ten, on every built-in),
// ui/theme-steps.ts (the color steps), ui/theme-made.ts (the rest, on a made theme's blank window).
// `fieldTable()` is the same as plain data, for the core (dist/app/facts.json).
import { BLANK, OWN_TOOLBAR, PACKAGE_THEMES } from './themes/packages.ts';
import { COLOR_NAMES } from './palette.ts';
import { optionKey, themeOptions } from './theme-options.ts';
import { ownOptions } from './theme-own-options.ts';

export type FieldGroup = 'colors' | 'letters' | 'tabs' | 'window' | 'only';
export type FieldKind =
  | 'choice' // one of `values`, in order: a step goes to the next one
  | 'color' // `#rrggbb`, a color's name (ui/palette.ts), or one of `values` (`own`, `space`)
  | 'steps' // a whole number from `min` to `max`, 0 is the theme's own
  | 'px'; // a number of px from `min` to `max`
/** A value: as it's kept, its name on a button, and what the change to it is called in a list ("Serif letters"). */
export interface FieldValue { value: string, name: string, say?: string, words?: readonly string[] }
export interface ThemeField {
  id: string,
  /** Where it's kept in the theme's settings. */
  key: string,
  group: FieldGroup, name: string, kind: FieldKind,
  values?: readonly FieldValue[], min?: number, max?: number,
  /** The value that is the theme's own (nothing is kept for it). */
  own: string | number,
  /** What a step up and one down are called ("Bigger rows", "Tighter rows"). */
  up?: string, down?: string,
  /** What a color it's set to is called, `{}` the color: "{} buttons". */
  say?: string,
  /** What people say for it. */
  words?: readonly string[],
  /** What hides it while it's there: a space's own background hides a ground. */
  covered?: 'background',
  /** Among the first ones by hand; the rest are under More. */
  first?: true,
  /** The window is drawn anew for it (in the usual blend). */
  redraw?: true,
}
type Row = Omit<ThemeField, 'key' | 'own'> & { key?: string, own?: string | number };
const v = (value: string, name: string, say?: string, ...words: string[]): FieldValue => ({ value, name, ...(say && { say }), ...(words.length && { words }) });
const HUES = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'] as const;
export type Hue = (typeof HUES)[number];
/** How far the color steps go. */
export const STEPS = { warmth: 3, strength: 3, depth: 3, less: 2 } as const;

/** Every field there is, in the order Edit Theme shows them. `own`: what a made theme starts from. */
export const FIELDS: readonly ThemeField[] = Object.freeze(([
  // ---- colors
  { id: 'ground', group: 'colors', name: 'Background', kind: 'color', values: [v('own', 'Theme’s own', 'The theme’s own background')], say: '{} background', covered: 'background', first: true, words: ['background', 'ground', 'sidebar color', 'wall'] },
  { id: 'accent', group: 'colors', name: 'Buttons', kind: 'color', values: [v('own', 'Theme’s own', 'The theme’s own buttons'), v('space', 'The space’s color', 'Buttons in the space’s color')], say: '{} buttons', first: true, words: ['buttons', 'accent', 'highlight', 'selection'] },
  { id: 'light', key: 'marginScheme', group: 'colors', name: 'Light or dark', kind: 'choice', own: 'auto', values: [v('light', 'Light', 'Always light', 'always light', 'light mode', 'by day'), v('auto', 'Automatic', 'Light by day, dark at night', 'automatic', 'by time'), v('dark', 'Dark', 'Always dark', 'always dark', 'dark mode', 'night mode')], up: 'Dark', down: 'Light', first: true },
  { id: 'warmth', group: 'colors', name: 'Warmth', kind: 'steps', min: -STEPS.warmth, max: STEPS.warmth, up: 'Warmer colors', down: 'Cooler colors', first: true, words: ['warmer', 'warm', 'cooler', 'colder', 'cold'] },
  { id: 'strength', group: 'colors', name: 'Strength', kind: 'steps', min: -STEPS.strength, max: STEPS.strength, up: 'Stronger colors', down: 'Softer colors', first: true, words: ['stronger', 'more colorful', 'vivid', 'softer', 'calmer', 'muted', 'less color', 'pastel'] },
  { id: 'depth', group: 'colors', name: 'Depth', kind: 'steps', min: -STEPS.depth, max: STEPS.depth, up: 'Darker colors', down: 'Lighter colors', words: ['darker', 'deeper', 'lighter', 'brighter', 'paler'] },
  ...HUES.map((h): Row => ({ id: `less.${h}`, key: `marginLess${h[0].toUpperCase()}${h.slice(1)}`, group: 'colors', name: `Less ${h}`, kind: 'steps', min: 0, max: STEPS.less, up: `Less ${h}`, down: `More ${h} again`, words: [`less ${h}`, `not so ${h}`, `too ${h}`] })),
  { id: 'tint', group: 'colors', name: 'Space’s color in the window', kind: 'choice', own: 'none', values: [v('none', 'None', 'No space’s color'), v('normal', 'Normal', 'The space’s color shows'), v('more', 'More', 'More of the space’s color'), v('most', 'Most', 'Most of the space’s color')], up: 'More of the space’s color', down: 'Less of the space’s color', words: ['space color', 'tint'] },
  { id: 'pattern', group: 'colors', name: 'Pattern', kind: 'choice', own: 'none', covered: 'background', values: [
    v('none', 'None', 'No pattern', 'no pattern', 'plain background'), v('paper', 'Paper', 'Ruled paper', 'lined paper', 'notebook'), v('grid', 'Grid', 'A grid', 'graph paper', 'squared'), v('dots', 'Dots', 'Dots', 'polka dots', 'dotted'),
    v('stripes', 'Stripes', 'Stripes', 'striped'), v('gingham', 'Gingham', 'Gingham', 'checked', 'checkered', 'tablecloth', 'picnic'), v('linen', 'Linen', 'Linen', 'cloth', 'fabric', 'canvas'), v('wood', 'Wood', 'Wood', 'wooden', 'planks'),
    v('tiles', 'Tiles', 'Tiles', 'bathroom', 'pool'), v('leaves', 'Leaves', 'Leaves', 'plants', 'botanical'), v('waves', 'Waves', 'Waves', 'sea', 'water'), v('clouds', 'Clouds', 'Clouds', 'cloudy'), v('rain', 'Rain', 'Rain', 'rainy'), v('snow', 'Snow', 'Snow', 'snowing', 'winter'), v('stars', 'Stars', 'Stars', 'night sky', 'starry'),
    v('rays', 'Rays', 'Rays', 'sunburst', 'art deco'), v('scanlines', 'Scan lines', 'Scan lines', 'old screen', 'crt'), v('confetti', 'Confetti', 'Confetti', 'party', 'memphis', 'terrazzo')] },
  { id: 'patternStrength', group: 'colors', name: 'Pattern’s strength', kind: 'choice', own: 'normal', values: [v('faint', 'Faint', 'A fainter pattern'), v('normal', 'Normal'), v('strong', 'Strong', 'A stronger pattern')], up: 'A stronger pattern', down: 'A fainter pattern' },
  { id: 'foot', group: 'colors', name: 'Picture at the bottom', kind: 'choice', own: 'none', covered: 'background', words: ['landscape', 'scene', 'picture in the sidebar'], values: [
    v('none', 'None', 'No picture at the bottom', 'no picture'), v('lights', 'Street lights', 'Street lights', 'lights', 'lamps', 'bokeh'), v('city', 'City', 'A city', 'skyline', 'houses', 'town'), v('hills', 'Hills', 'Hills', 'countryside', 'fields'), v('mountains', 'Mountains', 'Mountains', 'alps', 'peaks'),
    v('trees', 'Trees', 'Trees', 'forest', 'woods', 'pines'), v('sea', 'Sea', 'The sea', 'ocean', 'boat', 'waves at the bottom'), v('flowers', 'Flowers', 'Flowers', 'meadow', 'garden')] },
  { id: 'groundNight', group: 'colors', name: 'Background at night', kind: 'color', values: [v('own', 'Worked out from day', 'The night’s own background')], say: '{} background at night', covered: 'background' },
  { id: 'accentNight', group: 'colors', name: 'Buttons at night', kind: 'color', values: [v('own', 'As by day', 'The same buttons at night')], say: '{} buttons at night' },
  // ---- letters
  { id: 'font', group: 'letters', name: 'Letters', kind: 'choice', own: 'system', first: true, words: ['font', 'letters', 'typeface', 'type'], values: [
    v('own', 'Theme’s own', 'The theme’s own letters'), v('system', 'Plain', 'Plain letters', 'sans', 'system', 'simple'), v('rounded', 'Rounded', 'Rounded letters', 'round letters'), v('serif', 'Serif', 'Serif letters', 'bookish', 'book letters'), v('typewriter', 'Typewriter', 'Typewriter letters'),
    v('handwritten', 'Handwritten', 'Handwritten letters', 'handwriting'), v('mono', 'Mono', 'Mono letters', 'monospaced', 'code letters'), v('condensed', 'Narrow', 'Narrow letters', 'condensed'), v('geometric', 'Geometric', 'Geometric letters', 'futuristic'), v('pixel', 'Pixels', 'Pixel letters', '8-bit')] },
  { id: 'text', group: 'letters', name: 'Text size', kind: 'choice', own: 'normal', first: true, values: [v('small', 'Small', 'Smaller text'), v('normal', 'Normal'), v('large', 'Large', 'Larger text'), v('larger', 'Larger', 'Much larger text')], up: 'Larger text', down: 'Smaller text', words: ['bigger text', 'larger text', 'smaller text', 'font size'] },
  { id: 'nameFont', group: 'letters', name: 'Space’s name', kind: 'choice', own: 'own', words: ['title', 'space name'], values: [
    v('own', 'As the rest', 'The name in the same letters'), v('rounded', 'Rounded', 'A rounded name'), v('serif', 'Serif', 'A serif name'), v('typewriter', 'Typewriter', 'A typewritten name'), v('handwritten', 'Handwritten', 'A handwritten name'), v('condensed', 'Narrow', 'A narrow name'), v('pixel', 'Pixels', 'A name in pixels'),
    v('poster', 'Poster', 'A poster’s name', 'futura', 'geometric'), v('elegant', 'Elegant', 'An elegant name', 'fashion', 'didot'), v('slab', 'Slab', 'A slab name', 'western', 'varsity'), v('marker', 'Marker', 'A name in marker'), v('chalk', 'Chalk', 'A name in chalk'), v('engraved', 'Engraved', 'An engraved name', 'copperplate'), v('script', 'Script', 'A name in script', 'cursive', 'calligraphy'), v('heavy', 'Heavy', 'A heavy name', 'bold', 'impact')] },
  { id: 'nameSize', group: 'letters', name: 'Name’s size', kind: 'choice', own: 'normal', values: [v('small', 'Small', 'A smaller name'), v('normal', 'Normal'), v('large', 'Large', 'A larger name'), v('huge', 'Huge', 'A huge name')], up: 'A larger name', down: 'A smaller name' },
  { id: 'nameCase', group: 'letters', name: 'Name in', kind: 'choice', own: 'typed', values: [v('typed', 'As typed', 'The name as it’s typed'), v('capitals', 'Capitals', 'The name in capitals'), v('small', 'Small letters', 'The name in small letters')] },
  // ---- tabs
  { id: 'tabs', group: 'tabs', name: 'Tabs look like', kind: 'choice', own: 'plain', first: true, words: ['tabs', 'rows'], values: [
    v('plain', 'Rows', 'Plain tabs', 'plain tabs'), v('pills', 'Pills', 'Tabs as pills'), v('cards', 'Cards', 'Tabs as cards', 'index cards', 'recipe cards'), v('folders', 'Folders', 'Tabs as folders', 'file folders', 'manila'), v('tickets', 'Tickets', 'Tabs as tickets', 'cinema', 'stubs'),
    v('cassettes', 'Cassettes', 'Tabs as cassettes', 'tapes', 'mixtape'), v('stickers', 'Stickers', 'Tabs as stickers', 'labels'), v('books', 'Books', 'Tabs as books', 'book spines', 'library'), v('keys', 'Keys', 'Tabs as keys', 'keyboard', 'buttons'), v('lines', 'Lines', 'Tabs between lines', 'ruled list', 'newspaper')] },
  { id: 'front', group: 'tabs', name: 'Tab in front', kind: 'choice', own: 'own', values: [v('own', 'As the tabs', 'The tab in front as the others'), v('fill', 'Filled', 'The tab in front filled'), v('accent', 'In the buttons’ color', 'The tab in front in the buttons’ color'), v('outline', 'Outlined', 'The tab in front outlined'), v('underline', 'Underlined', 'The tab in front underlined'), v('bar', 'A bar beside it', 'A bar beside the tab in front'), v('invert', 'Turned round', 'The tab in front turned round'),
    v('glow', 'Glowing', 'The tab in front glows', 'glow', 'like a lamp'), v('tape', 'Taped on', 'The tab in front on a strip of tape', 'tape', 'washi'), v('stamp', 'Stamped', 'The tab in front stamped', 'rubber stamp')], words: ['selected tab', 'active tab', 'current tab'] },
  { id: 'rows', group: 'tabs', name: 'Row height', kind: 'choice', own: 'normal', first: true, values: [v('compact', 'Compact', 'Tighter rows'), v('normal', 'Normal'), v('roomy', 'Roomy', 'Bigger rows'), v('tall', 'Very roomy', 'Much bigger rows')], up: 'Bigger rows', down: 'Tighter rows', words: ['bigger rows', 'higher rows', 'bigger tabs', 'more space', 'tighter', 'denser', 'smaller tabs', 'compact'] },
  { id: 'between', group: 'tabs', name: 'Space between tabs', kind: 'choice', own: 'normal', values: [v('none', 'None', 'No space between tabs'), v('normal', 'Normal'), v('more', 'More', 'More space between tabs')], up: 'More space between tabs', down: 'Less space between tabs' },
  { id: 'siteIcons', group: 'tabs', name: 'Site icons', kind: 'choice', own: 'color', values: [v('color', 'In color', 'Site icons in color'), v('quiet', 'Quiet', 'Quiet site icons', 'gray icons', 'black and white icons'), v('hidden', 'Hidden', 'No site icons', 'hide the icons', 'no favicons')] },
  { id: 'favorites', group: 'tabs', name: 'Favorites look like', kind: 'choice', own: 'tiles', values: [
    v('tiles', 'Tiles', 'Favorites as tiles'), v('circles', 'Circles', 'Round favorites', 'round favorites'), v('list', 'List', 'Favorites in a list', 'favorites with names'), v('tray', 'Tray', 'Favorites in a tray', 'shelf', 'one box'), v('keys', 'Keys', 'Favorites as keys', 'keycaps'),
    v('polaroids', 'Photos', 'Favorites as photos', 'polaroids', 'prints'), v('stamps', 'Stamps', 'Favorites as stamps', 'postage'), v('tickets', 'Tickets', 'Favorites as tickets', 'ticket stubs'), v('drops', 'Drops', 'Favorites as drops', 'raindrops', 'water drops'), v('jars', 'Jars', 'Favorites as jars', 'jam jars', 'labels'), v('bare', 'Bare', 'Favorites with nothing round them', 'no tiles')] },
  { id: 'tiles', group: 'tabs', name: 'Favorites’ size', kind: 'choice', own: 'normal', first: true, values: [v('small', 'Small', 'Smaller favorites'), v('normal', 'Normal'), v('large', 'Large', 'Bigger favorites')], up: 'Bigger favorites', down: 'Smaller favorites', words: ['bigger favorites', 'smaller favorites', 'tiles'] },
  // ---- window
  { id: 'window', group: 'window', name: 'Window', kind: 'choice', own: 'plain', redraw: true, words: ['layout', 'window shape'], values: [
    v('plain', 'Sidebar', 'The plain window'), v('title', 'Title bar', 'A title bar', 'top bar', 'header'), v('desktop', 'Title bar and taskbar', 'A title bar and a taskbar', 'old computer', 'desktop'), v('taskbar', 'Bar at the bottom', 'A bar at the bottom', 'bottom bar'), v('dock', 'Dock', 'A dock', 'dock'), v('frame', 'Strip over the page', 'A strip over the page', 'browser bar'), v('sheet', 'Sheet of paper', 'The list on a sheet', 'card', 'panel', 'floating sidebar')] },
  { id: 'feel', group: 'window', name: 'Made of', kind: 'choice', own: 'plain', words: ['material', 'made of', 'texture'], values: [
    v('plain', 'Nothing special', 'Plain panels'), v('paper', 'Paper', 'Made of paper'), v('cloth', 'Cloth', 'Made of cloth', 'stitched', 'felt'), v('wood', 'Wood', 'Made of wood'), v('glass', 'Glass', 'Made of glass', 'frosted', 'translucent'), v('neon', 'Neon', 'Made of neon', 'glowing', 'glow'),
    v('print', 'Print', 'Like something printed', 'newspaper', 'letterpress'), v('clay', 'Clay', 'Made of clay', 'soft plastic', 'puffy'), v('metal', 'Metal', 'Made of metal', 'brushed', 'machine'), v('ink', 'Ink', 'Drawn in ink', 'comic', 'outlined', 'bold outlines'), v('screen', 'Screen', 'Like an old screen', 'terminal', 'pixels')] },
  { id: 'corners', group: 'window', name: 'Corners', kind: 'choice', own: 'normal', first: true, values: [v('square', 'Square', 'Square corners'), v('less', 'A little round', 'Less round corners'), v('normal', 'Normal'), v('more', 'Very round', 'Rounder corners')], up: 'Rounder corners', down: 'Squarer corners', words: ['round corners', 'rounder', 'square corners', 'sharp', 'boxy'] },
  { id: 'gap', group: 'window', name: 'Space around the page', kind: 'px', min: 0, max: 28, own: 9, up: 'More space around the page', down: 'Less space around the page', words: ['frame', 'margin', 'border', 'page bigger'] },
  { id: 'shadow', group: 'window', name: 'Shadow around the page', kind: 'choice', own: 'normal', values: [v('none', 'None', 'No shadow'), v('soft', 'Soft', 'A soft shadow'), v('normal', 'Normal'), v('deep', 'Deep', 'A deep shadow')], up: 'A deeper shadow', down: 'Less shadow', words: ['shadow', 'flat'] },
  { id: 'lines', group: 'window', name: 'Lines', kind: 'choice', own: 'normal', values: [v('none', 'None', 'No lines'), v('normal', 'Thin', 'Thin lines'), v('strong', 'Strong', 'Strong lines')], up: 'Stronger lines', down: 'Fewer lines', words: ['lines', 'borders', 'outlines'] },
  { id: 'icons', group: 'window', name: 'Icons', kind: 'choice', own: 'plain', redraw: true, words: ['icons', 'signs', 'symbols'], values: [
    v('plain', 'Plain', 'Plain icons'), v('thin', 'Thin', 'Thin icons', 'fine'), v('round', 'Round', 'Thick round icons', 'chunky', 'friendly'), v('square', 'Square', 'Square icons', 'sharp icons'), v('solid', 'Solid', 'Solid icons', 'filled'), v('etched', 'Etched', 'Etched icons'), v('dots', 'Dots', 'Icons in dots', 'dot matrix'), v('pixel', 'Pixels', 'Pixel icons', '8-bit icons'), v('sketch', 'Drawn by hand', 'Icons drawn by hand', 'hand-drawn', 'doodles')] },
] as Row[]).map((f): ThemeField => ({ key: optionKey(f.id as never), own: f.kind === 'color' ? 'own' : 0, ...f })));
const BY_ID = new Map(FIELDS.map((f) => [f.id, f]));
export const fieldOf = (id: string): ThemeField | null => BY_ID.get(id) ?? null;

/** What a theme can take. `whole`: any look goes on it. `colors`: its colors, letters and sizes, not another look: that
 *  makes a new theme beside it. `own`: only what it offers by itself, since nearly all of it is drawn. (Each looked at with
 *  one look laid over it, light and dark: scripts/theme-marks.ts.) */
export type ThemeMark = 'whole' | 'colors' | 'own';
const MARKS: Readonly<Record<string, ThemeMark>> = {
  // One bit, and sixteen fixed colors: a ground or a warmer blue isn't one of them.
  macintosh: 'own', dos: 'own',
  // Their desktop, their bars and the panels on it each have a color of their own, so another ground covers half of it.
  luna: 'colors', omarchy: 'colors', platinum: 'colors', nextstep: 'colors', beos: 'colors',
};
/** (A theme the user added has none of this: only what's in its own files.) */
export const themeMark = (id: string): ThemeMark => MARKS[id] ?? (BLANK.includes(id) || PACKAGE_THEMES.includes(id) ? 'whole' : 'own');

/** The fields that work in a built-in theme besides the options it has had (`themeOptions`), by its mark. */
const STEPPED = ['warmth', 'strength', 'depth', ...HUES.map((h) => `less.${h}`)];
const BESIDES: Readonly<Record<ThemeMark, readonly string[]>> = { whole: ['ground', ...STEPPED], colors: STEPPED, own: [] };
/** Theme `id`'s fields, each with the values it has there and the one that's its own. */
export function fieldsFor(id: string): ThemeField[] {
  // (A made theme's letters are one of the faces: `own` is a built-in's.)
  if (BLANK.includes(id)) return FIELDS.map((f) => (f.id === 'font' ? { ...f, values: f.values!.filter((x) => x.value !== 'own') } : f));
  const options = new Map(themeOptions(id, { scheme: true }).map((o) => [o.id as string, o])), out: ThemeField[] = [];
  const besides = BESIDES[themeMark(id)], alone = ownOptions(id);
  for (const f of FIELDS) {
    const o = options.get(f.id === 'light' ? 'scheme' : f.id);
    if (!o || alone.some((x) => x.id === f.id)) { if (besides.includes(f.id)) out.push(f); continue; }
    if (o.kind === 'px') out.push({ ...f, min: o.min!, max: o.max!, own: o.own! });
    else if (o.kind === 'accent') out.push({ ...f, own: 'own', values: f.values!.filter((x) => x.value === 'own' || o.choices!.some((c) => c.value === x.value))
      .map((x) => (x.value !== 'own' ? x : { ...x, name: o.choices!.find((c) => c.value === null)!.name })) }); // (some have the space's color as their own)
    else {
      // (The theme's own is the choice that keeps nothing: the field's `normal`, or the `none` it has already.)
      const has = o.choices!.map((c) => c.value), mine = f.id === 'font' ? 'own' : f.id === 'light' ? 'auto' : f.values!.some((x) => x.value === 'normal') && !(o.choices!.find((c) => c.value === null)?.name === 'None') ? 'normal' : 'none';
      out.push({ ...f, own: mine, values: f.values!.filter((x) => x.value === mine || has.includes(x.value)) });
    }
  }
  for (const o of alone) {
    const shown = options.get(o.id)!;
    out.push({ id: `only.${o.id}`, key: shown.key, group: 'only', name: o.name, kind: o.kind === 'accent' ? 'color' : 'choice', own: 'own', say: `${o.name} in {}`,
      values: shown.choices!.map((c) => v(c.value ?? 'own', c.name, c.value === null ? `${o.name} as it came` : `${o.name}: ${c.name}`)) });
  }
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** A value for field `f`, checked: as it's kept, or null when it isn't one. */
export function fieldValue(f: ThemeField, value: unknown): string | number | null {
  if (f.kind === 'px' || f.kind === 'steps') return typeof value === 'number' && Number.isFinite(value) ? Math.min(f.max!, Math.max(f.min!, Math.round(value))) : null;
  if (typeof value !== 'string') return null;
  if (f.values!.some((x) => x.value === value)) return value;
  return f.kind === 'color' && (HEX.test(value) || (COLOR_NAMES as readonly string[]).includes(value)) ? value.toLowerCase() : null;
}
/** `now`, `by` steps further along field `f`: the same again at its end. (A color has no steps.) */
export function stepField(f: ThemeField, now: string | number | null | undefined, by: number): string | number {
  const from = now ?? f.own;
  if (f.kind === 'px') return Math.min(f.max!, Math.max(f.min!, Number(from) + by * 4));
  if (f.kind === 'steps') return Math.min(f.max!, Math.max(f.min!, Number(from) + by));
  if (f.kind === 'color') return from;
  const at = Math.max(0, f.values!.findIndex((x) => x.value === from));
  return f.values![Math.min(f.values!.length - 1, Math.max(0, at + by))].value;
}
/** What a change is called in a list: "Bigger rows", "Cream background", "Serif letters". */
export function sayChange(f: ThemeField, part: { to?: string | number, by?: number }): string {
  if (part.by) return (part.by > 0 ? f.up : f.down) ?? f.name;
  const to = part.to;
  if (f.kind === 'steps') return Number(to) === 0 ? `${f.name} as it came` : (Number(to) > 0 ? f.up : f.down) ?? f.name;
  if (f.kind === 'px') return `${f.name}: ${to}`;
  const value = f.values?.find((x) => x.value === to);
  if (value) return value.say ?? `${f.name}: ${value.name}`;
  const color = String(to), said = color[0] === '#' ? color.toUpperCase() : color[0].toUpperCase() + color.slice(1);
  return (f.say ?? `${f.name}: {}`).replace('{}', said);
}

/** The table as plain data, for the core: every field once, and for each theme its mark and what's different there. */
export function fieldTable() {
  const themes = Object.fromEntries([...PACKAGE_THEMES, ...BLANK].map((id) => [id, {
    mark: themeMark(id),
    // (Whether its window has the toolbar in a bar of its own, or with which of a made one's windows: ui/toolbar-shown.ts.)
    ...(OWN_TOOLBAR.includes(id) ? { toolbar: true } : BLANK.includes(id) && { toolbar: { window: 'frame' } }),
    fields: Object.fromEntries(fieldsFor(id).map((f) => {
      const base = BY_ID.get(f.id);
      return [f.id, base ? { own: f.own, ...(f.values && f.values.length !== base.values!.length && { values: f.values.map((x) => x.value) }), ...(f.kind === 'px' && { min: f.min, max: f.max }) } : f];
    })),
  }]));
  return { colors: [...COLOR_NAMES], fields: FIELDS, themes };
}
