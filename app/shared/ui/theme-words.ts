// A theme from ten words. Somebody says a mood, a place or a thing; an AI (or a ready look, ui/ready-looks.ts) fills in ten
// words, thirteen at the most; what those mean for a whole window is said here: the taste is this file. So the smallest
// model makes a theme as carefully made as the largest, and none can make one that can't be read.
//
// The ten: what it looks like, the color that covers most, the one that stands out, light or dark, letters, corners, room,
// pattern, tabs, a name. Three more that may be left out: the picture at the bottom, favorites, the tab in front. From them
// come the rest: what panels are made of, the window's shape, which icons, the face of the space's name. First by what's in
// the picture (`CUES`), then by the tabs, the pattern and the letters (`WITH`); then the rules between them (`settle`).
import { ALSO, colorHex, COLOR_NAMES, colorSaid, nearestName } from './palette.ts';
import { oklchOf, hexToRgb } from './color.ts';
import type { MadeValues } from './theme-made.ts';

/** The ten words, as they're asked for. */
export interface Words {
  scene?: string, ground: string, accent: string, light?: string, font?: string, corners?: string, room?: string, pattern?: string, tabs?: string, name?: string,
  foot?: string, favorites?: string, front?: string,
}
/** What each may be: the closed lists an AI chooses from (ui/theme-fields.ts has their names for people). */
export const WORDS = Object.freeze({
  light: ['auto', 'light', 'dark'],
  font: ['plain', 'rounded', 'serif', 'typewriter', 'handwritten', 'mono', 'condensed', 'geometric', 'pixel'],
  corners: ['square', 'slightly round', 'round', 'very round'],
  room: ['tight', 'normal', 'roomy'],
  pattern: ['none', 'paper', 'grid', 'dots', 'stripes', 'gingham', 'linen', 'wood', 'tiles', 'leaves', 'waves', 'clouds', 'rain', 'snow', 'stars', 'rays', 'scanlines', 'confetti'],
  tabs: ['plain', 'pills', 'cards', 'folders', 'tickets', 'cassettes', 'stickers', 'books', 'keys', 'lines'],
  // (Left out, or `any`: by what's in the picture.)
  foot: ['any', 'none', 'lights', 'city', 'hills', 'mountains', 'trees', 'sea', 'flowers'],
  favorites: ['any', 'tiles', 'circles', 'drops', 'jars', 'tickets', 'stamps', 'polaroids', 'keys', 'tray', 'list', 'bare'],
  front: ['any', 'fill', 'accent', 'glow', 'outline', 'underline', 'bar', 'tape', 'stamp', 'invert'],
} as const);
export interface Made { name: string, values: MadeValues }
type Values = Record<string, string | number>;

const CORNERS: Readonly<Record<string, string>> = { square: 'square', 'slightly round': 'less', round: 'normal', 'very round': 'more' };
const ROOM: Readonly<Record<string, string>> = { tight: 'compact', normal: 'normal', roomy: 'roomy' };

// ---- the taste ----

/** What's in the picture, and what it does to a window: whole words, one or many of them. The first that fits says; later ones only add. */
const CUES: readonly [RegExp, Values][] = ([
  [/chalk(?:board)?|blackboard|classroom/, { feel: 'paper', nameFont: 'chalk', nameSize: 'large', icons: 'sketch', favorites: 'bare', front: 'outline', lines: 'none' }],
  [/newspaper|broadsheet|gazette|morning edition|headline/, { feel: 'print', window: 'plain', nameFont: 'elegant', nameSize: 'huge', favorites: 'bare', icons: 'thin', siteIcons: 'quiet', front: 'invert', shadow: 'none' }],
  [/magazine|fashion|runway|vogue|editorial|atelier/, { feel: 'print', window: 'title', nameFont: 'elegant', nameSize: 'huge', nameCase: 'capitals', favorites: 'bare', icons: 'thin', siteIcons: 'quiet', shadow: 'none' }],
  [/comic|cartoon|pop art|superhero/, { feel: 'ink', nameFont: 'heavy', nameSize: 'large', nameCase: 'capitals', icons: 'solid', favorites: 'tiles', lines: 'strong', foot: 'city' }],
  [/arcade|8-bit|game|pixel|console/, { feel: 'screen', window: 'desktop', nameFont: 'pixel', nameSize: 'normal', icons: 'pixel', favorites: 'tray', front: 'invert', lines: 'strong' }],
  [/terminal|hacker|mainframe|phosphor|coder?|command line/, { feel: 'screen', window: 'taskbar', icons: 'square', favorites: 'list', front: 'invert', nameCase: 'small' }],
  [/neon|cyber\w*|nightclub|tokyo|city at night|synthwave/, { feel: 'neon', window: 'dock', icons: 'thin', nameFont: 'condensed', nameSize: 'large', nameCase: 'capitals', favorites: 'tiles', front: 'outline', foot: 'city' }],
  [/space ?(?:ship|craft|station|program)|rocket|cockpit|apollo|control room|mission/, { feel: 'metal', window: 'frame', icons: 'dots', nameFont: 'poster', nameCase: 'capitals', nameSize: 'normal', favorites: 'keys' }],
  [/tape|cassette|mixtape|boombox|walkman/, { feel: 'metal', window: 'plain', icons: 'solid', nameFont: 'marker', nameSize: 'large', favorites: 'keys' }],
  [/hi-?fi|stereo|radio|synthesi[sz]er|studio|amplifier/, { feel: 'metal', window: 'taskbar', icons: 'dots', nameFont: 'poster', nameCase: 'small', nameSize: 'large', favorites: 'circles', rows: 'normal' }],
  [/workshop|garage|machine|factory|engine|tool/, { feel: 'metal', window: 'desktop', icons: 'square', nameFont: 'condensed', nameCase: 'capitals', nameSize: 'large', favorites: 'keys' }],
  [/library|reading room|bookshop|scholar|old books|study/, { feel: 'wood', window: 'plain', icons: 'etched', nameFont: 'engraved', nameSize: 'normal', favorites: 'tray' }],
  [/law|attorney|detective|noir|bureau|office/, { feel: 'wood', window: 'title', icons: 'etched', nameFont: 'typewriter', nameSize: 'normal', nameCase: 'capitals', favorites: 'tray' }],
  [/cabin|lodge|log fire|sauna|ski/, { feel: 'wood', foot: 'trees', window: 'dock', icons: 'round', nameFont: 'slab', nameSize: 'large', favorites: 'circles' }],
  [/kitchen|picnic|grandm\w*|granny|cottage|bakery|jam/, { feel: 'cloth', window: 'plain', icons: 'round', nameFont: 'script', nameSize: 'large', favorites: 'jars', lines: 'none' }],
  [/quilt|sewing|patchwork/, { feel: 'cloth', window: 'plain', icons: 'round', nameFont: 'script', nameSize: 'large', favorites: 'circles', lines: 'none' }],
  [/cinema|matinee|theat(?:er|re)|movie|film/, { feel: 'plain', window: 'title', icons: 'solid', nameFont: 'slab', nameCase: 'capitals', nameSize: 'large', favorites: 'stamps', shadow: 'deep' }],
  [/birthday|celebration|new year/, { feel: 'ink', window: 'taskbar', nameFont: 'heavy', nameSize: 'huge', icons: 'solid', favorites: 'circles', lines: 'strong', gap: 16, patternStrength: 'strong' }],
  [/memphis|party|confetti/, { feel: 'ink', window: 'dock', nameFont: 'heavy', nameSize: 'huge', icons: 'solid', favorites: 'circles', lines: 'strong', gap: 20, patternStrength: 'strong' }],
  [/circus|carnival|fair|fairground/, { feel: 'ink', nameFont: 'slab', nameSize: 'huge', icons: 'solid', favorites: 'circles', lines: 'strong' }],
  [/art deco|deco|gatsby|jazz|grand hotel|ballroom/, { feel: 'glass', window: 'title', icons: 'thin', nameFont: 'engraved', nameCase: 'capitals', nameSize: 'large', favorites: 'tiles', lines: 'strong', front: 'outline', foot: 'city' }],
  [/garden|botanic\w*|herbarium|flower|meadow|greenhouse/, { feel: 'paper', foot: 'flowers', front: 'tape', window: 'sheet', icons: 'sketch', nameFont: 'script', nameSize: 'large', favorites: 'polaroids', lines: 'none' }],
  [/japan\w*|zen|ryokan|tea ?house|stationery|muji|minimal\w*/, { feel: 'plain', window: 'frame', icons: 'thin', nameFont: 'serif', nameSize: 'small', favorites: 'bare', shadow: 'soft', lines: 'none', siteIcons: 'quiet', gap: 16 }],
  [/pool|swim\w*|summer|beach holiday|ice cream|popsicle/, { feel: 'clay', window: 'dock', icons: 'round', nameFont: 'rounded', nameSize: 'large', favorites: 'circles', lines: 'none' }],
  [/cand(?:y|ies)|bubblegum|marshmallow|toy|nursery|kid|bab(?:y|ies)/, { feel: 'clay', window: 'taskbar', icons: 'round', nameFont: 'rounded', nameSize: 'huge', favorites: 'circles', lines: 'none' }],
  [/sea|sailor|harbo[u]?r|nautical|lighthouse|ocean|boat|fisher\w*/, { feel: 'cloth', foot: 'sea', window: 'title', icons: 'solid', nameFont: 'slab', nameCase: 'capitals', nameSize: 'large', favorites: 'circles', lines: 'strong' }],
  [/train|railway|sleeper/, { feel: 'plain', window: 'plain', icons: 'thin', nameFont: 'poster', nameCase: 'capitals', nameSize: 'large', favorites: 'tickets', lines: 'strong', foot: 'mountains' }],
  [/rain(?:y|ing)?|drizzle|storm(?:y)?|fog(?:gy)?|window ?pane/, { feel: 'glass', window: 'plain', icons: 'thin', nameFont: 'rounded', nameSize: 'large', favorites: 'drops', front: 'glow', foot: 'lights', lines: 'none' }],
  [/snow(?:y|ing)?|winter|frost|alps|mountain/, { feel: 'glass', window: 'frame', icons: 'thin', nameFont: 'elegant', nameSize: 'large', favorites: 'circles', foot: 'mountains', lines: 'none', shadow: 'soft' }],
  [/star|night sky|galaxy|moon|planetarium|observatory/, { foot: 'hills', front: 'glow', feel: 'glass', window: 'dock', icons: 'thin', nameFont: 'elegant', nameSize: 'large', favorites: 'circles', lines: 'none', shadow: 'deep' }],
  [/blueprint|architect\w*|draft\w*|engineer\w*|graph paper|notebook|lab/, { feel: 'print', window: 'frame', icons: 'square', nameFont: 'condensed', nameCase: 'capitals', nameSize: 'large', favorites: 'tiles', front: 'underline', shadow: 'none' }],
  [/scrapbook|diary|journal|sketchbook|postcard|travel|letters home/, { front: 'tape', feel: 'paper', window: 'sheet', icons: 'sketch', nameFont: 'marker', nameSize: 'large', favorites: 'polaroids', lines: 'none' }],
  [/post office|stamp|mail/, { front: 'stamp', feel: 'paper', window: 'title', icons: 'etched', nameFont: 'typewriter', nameCase: 'capitals', favorites: 'stamps' }],
  [/70s|seventies|disco|lava|mid-?century|sixties|60s|eames/, { feel: 'plain', window: 'taskbar', icons: 'solid', nameFont: 'poster', nameCase: 'small', nameSize: 'huge', favorites: 'circles', lines: 'none' }],
  [/skate|street ?(?:art|wear)|graffiti|punk|zine|band|gig/, { feel: 'ink', window: 'plain', icons: 'solid', nameFont: 'marker', nameSize: 'huge', favorites: 'tiles', lines: 'strong' }],
  [/western|saloon|desert|ranch|cowboy|canyon/, { feel: 'wood', window: 'plain', icons: 'solid', nameFont: 'slab', nameCase: 'capitals', nameSize: 'large', favorites: 'tray', foot: 'mountains' }],
  [/forest|woods|hiking|camping|campfire/, { feel: 'wood', window: 'plain', icons: 'round', nameFont: 'slab', nameSize: 'large', favorites: 'circles', foot: 'trees' }],
] as [RegExp, Values][]).map(([is, v]) => [new RegExp(`\\b(?:${is.source})(?:e?s)?\\b`), v]);
/** What goes with a way of drawing tabs, a pattern, a way of writing, when the picture didn't say. */
const WITH: Readonly<Record<string, Values>> = {
  'tabs.cassettes': { feel: 'metal', favorites: 'keys', icons: 'solid', nameFont: 'marker', nameSize: 'large' },
  'tabs.books': { feel: 'wood', favorites: 'tray', icons: 'etched', nameFont: 'engraved' },
  'tabs.tickets': { favorites: 'tickets', icons: 'solid', nameFont: 'slab', nameCase: 'capitals', nameSize: 'large', window: 'title' },
  'tabs.folders': { feel: 'paper', favorites: 'tray', icons: 'etched', nameFont: 'typewriter', window: 'frame' },
  'tabs.cards': { feel: 'paper', favorites: 'polaroids', icons: 'sketch' },
  'tabs.stickers': { feel: 'ink', favorites: 'circles', icons: 'solid', nameFont: 'heavy', nameSize: 'large' },
  'tabs.keys': { feel: 'clay', favorites: 'keys', icons: 'round', window: 'taskbar' },
  'tabs.lines': { feel: 'print', favorites: 'bare', icons: 'thin', shadow: 'none' },
  'tabs.pills': { icons: 'round', favorites: 'circles' },
  'pattern.gingham': { feel: 'cloth', nameFont: 'script', nameSize: 'large', favorites: 'circles', icons: 'round' },
  'pattern.linen': { feel: 'cloth', favorites: 'tray', icons: 'round' },
  'pattern.wood': { feel: 'wood', nameFont: 'engraved', favorites: 'tray', icons: 'etched' },
  'pattern.paper': { feel: 'paper', window: 'plain', favorites: 'polaroids', icons: 'sketch', nameFont: 'marker' },
  'pattern.grid': { feel: 'print', icons: 'square', window: 'frame' },
  'pattern.dots': { feel: 'ink', icons: 'solid' },
  'pattern.stripes': { window: 'title', nameFont: 'poster', nameSize: 'large' },
  'pattern.tiles': { feel: 'clay', favorites: 'circles', window: 'dock' },
  'pattern.leaves': { feel: 'paper', window: 'sheet', nameFont: 'script', nameSize: 'large', favorites: 'polaroids', icons: 'sketch' },
  'pattern.waves': { feel: 'cloth', favorites: 'circles', nameFont: 'slab', nameSize: 'large' },
  'pattern.clouds': { foot: 'hills', feel: 'clay', favorites: 'circles', icons: 'round', window: 'dock' },
  'pattern.rain': { feel: 'glass', icons: 'thin', favorites: 'drops', front: 'glow', foot: 'lights' },
  'pattern.snow': { feel: 'glass', icons: 'thin', favorites: 'circles', foot: 'mountains' },
  'pattern.stars': { front: 'glow', foot: 'hills', feel: 'glass', icons: 'thin', favorites: 'circles', window: 'dock', nameFont: 'elegant', nameSize: 'large' },
  'pattern.rays': { nameFont: 'engraved', nameCase: 'capitals', nameSize: 'large', window: 'title', icons: 'thin' },
  'pattern.scanlines': { feel: 'screen', icons: 'square', window: 'taskbar' },
  'pattern.confetti': { feel: 'ink', window: 'dock', nameFont: 'heavy', nameSize: 'huge', icons: 'solid', favorites: 'circles' },
  'font.pixel': { feel: 'screen', icons: 'pixel', nameFont: 'pixel', window: 'desktop', favorites: 'tray' },
  'font.mono': { feel: 'screen', icons: 'square', favorites: 'list' },
  'font.typewriter': { feel: 'paper', icons: 'etched', favorites: 'stamps' },
  'font.handwritten': { feel: 'paper', icons: 'sketch', favorites: 'polaroids', nameSize: 'large' },
  'font.serif': { icons: 'thin', nameFont: 'elegant', nameSize: 'large', favorites: 'bare' },
  'font.condensed': { nameCase: 'capitals', nameSize: 'large', icons: 'square', window: 'title' },
  'font.geometric': { nameFont: 'poster', nameSize: 'large', icons: 'solid', window: 'taskbar', favorites: 'circles' },
  'font.rounded': { icons: 'round', nameFont: 'rounded', nameSize: 'large', favorites: 'circles', feel: 'clay' },
};
/** Tabs that are things, and need the room and the wall to themselves. */
const BUSY = new Set(['cards', 'folders', 'tickets', 'cassettes', 'stickers', 'books', 'keys']);

/** Patterns with room between their marks (and none at all): things can lie on them. */
const OPEN = new Set(['none', 'clouds', 'confetti', 'stars', 'tiles', 'rain', 'snow']);

/** The rules between words: what doesn't go with what, whoever asked for it. */
function settle(v: Values): Values {
  const out = { ...v };
  if (out.font === 'pixel') Object.assign(out, { corners: 'square', shadow: 'none' });
  if (BUSY.has(out.tabs as string)) {
    if (out.pattern && !OPEN.has(out.pattern as string) && !out.patternStrength) out.patternStrength = 'faint';
    // (A thing drawn whole says which one is in front by itself.)
    delete out.front;
  }
  if (out.tabs === 'pills' && out.front !== 'glow') delete out.front;
  // (The rays come up from where the picture would stand, and scan lines and rules are for a page with nothing drawn on it.)
  if (['rays', 'scanlines', 'paper', 'grid'].includes(out.pattern as string)) delete out.foot;
  if (out.tabs === 'lines' && out.front !== 'invert') delete out.front;
  if (out.corners === 'square' && (out.feel === 'clay')) out.feel = 'ink';
  if (out.feel === 'clay' && out.tabs === 'lines') out.feel = 'plain';
  if (out.feel === 'neon' && out.light !== 'dark') { out.feel = 'ink'; }
  if (out.favorites === 'list' && out.window === 'dock') out.window = 'plain';
  if (out.window === 'dock' && (out.nameSize === 'huge')) out.nameSize = 'large';
  if (out.feel === 'print') { out.corners = 'square'; out.shadow = 'none'; delete out.foot; }
  // (Letters that join up aren't read in capitals.)
  if (out.nameFont === 'script' || (out.nameFont ?? 'own') === 'own' && out.font === 'handwritten') delete out.nameCase;
  // (A strong pattern under words written by hand is too much of it.)
  if ((out.font === 'handwritten' || out.nameFont === 'chalk') && out.pattern && !out.patternStrength) out.patternStrength = 'faint';
  for (const [k, x] of Object.entries(out)) if (NOTHING[k] === x) delete out[k];
  return out;
}
const NOTHING: Readonly<Record<string, string | number>> = { light: 'auto', font: 'system', nameFont: 'own', nameSize: 'normal', nameCase: 'typed', pattern: 'none', patternStrength: 'normal', foot: 'none', tabs: 'plain', rows: 'normal', favorites: 'tiles', window: 'plain', feel: 'plain', corners: 'normal', shadow: 'normal', lines: 'normal', icons: 'plain', siteIcons: 'color', gap: 9, front: 'own' };

// ---- colors ----

// Long names first, so "dark green" is one color. Keep the position to tell "teal buttons" from "a teal wall".
const COLORS = new RegExp('#[0-9a-f]{6}\\b|\\b(?:' + [...COLOR_NAMES, ...Object.keys(ALSO)].sort((a, b) => b.length - a.length).join('|') + ')\\b', 'g');
const BEFORE = /\b(background|ground|walls?|sidebar|buttons?|accents?|highlights?)(?: colou?r)?(?: in| of| is| to| like|:)? (?:a |an |the )?$/;
const AFTER = /^(?: for (?:the )?| )(background|ground|walls?|sidebar|buttons?|accents?|highlights?)\b/;
function mentions(text: string) {
  const said = text.toLowerCase().replace(/\bice[ -]creams?\b/g, '').replace(/[^a-z0-9#,:;.]+/g, ' ');
  return [...said.matchAll(COLORS)].map((m) => {
    const before = said.slice(Math.max(0, m.index - 44), m.index), after = said.slice(m.index + m[0].length, m.index + m[0].length + 32);
    const what = AFTER.exec(after)?.[1] ?? BEFORE.exec(before)?.[1];
    const role = what ? (/^(button|accent|highlight)/.test(what) ? 'accent' : 'ground') : /^ on (?:an? |the )?/.test(after) ? 'accent' : null;
    return { color: colorSaid(m[0])!, role, avoid: /\b(?:no|not|without|avoid|less|never)(?: any)? $/.test(before) };
  });
}
/** Every color named in some words, in their order, each once. */
export function colorsIn(text: string): string[] {
  return [...new Set(mentions(text).map((m) => m.color))];
}
const strong = (c: string) => oklchOf(hexToRgb(colorHex(c)!)!)[1] >= 0.09;
/** The two colors: explicit walls and buttons first, a code before a name, then what the ten say. */
function colors(w: Partial<Words>, wish: string): { ground: string, accent: string } {
  const asked = mentions(wish).filter((m) => !m.avoid).sort((a, b) => +b.color.startsWith('#') - +a.color.startsWith('#'));
  const scene = typeof w.scene === 'string' ? colorsIn(w.scene) : [];
  const wall = asked.find((m) => m.role === 'ground')?.color, button = asked.find((m) => m.role === 'accent')?.color;
  const free = [...new Set(asked.filter((m) => !m.role).map((m) => m.color))].filter((c) => c !== wall && c !== button);
  let ground = wall ?? colorSaid(w.ground) ?? scene[0] ?? 'ivory', accent = button ?? colorSaid(w.accent) ?? '';
  // One unlabelled color usually means the wall. Keep it on a button if that's where the model put it.
  if (!wall && free.length && (button || free.length > 1 || free[0] !== accent)) ground = free.shift()!;
  if (!button && free.length) accent = free[0];
  const another = scene.find((c) => colorHex(c) !== colorHex(ground) && strong(c));
  if (!accent || colorHex(accent) === colorHex(ground)) accent = another ?? (strong(ground) ? 'cream' : 'terracotta');
  else if (!asked.length && another && !strong(accent) && ['white', 'black', 'gray', 'silver', 'charcoal'].includes(accent)) accent = another;
  return { ground, accent };
}

/** A name as it's kept: letters, digits, spaces, `'`, `&`, `-`; none left: null. */
export function nameSaid(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const s = name.replace(/[’`]/g, '\'').replace(/[^\p{L}\p{N} '&-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
  return s && !BRANDS.test(s) ? s : null;
}
/** Names that are somebody's: a theme may be like one, never called so. */
const BRANDS = /\b(apple|google|microsoft|windows|macos|nintendo|game ?boy|playstation|xbox|sega|atari|disney|pixar|marvel|star ?wars|harry potter|hogwarts|barbie|lego|spotify|netflix|instagram|tiktok|coca|pepsi|ikea|muji|vogue|polaroid|kodak|tesla|nasa|pokemon|minecraft|chanel|gucci|hermes|tiffany|starbucks)\b/i;
const title = (s: string) => s.replace(/(^|[\s-])\p{Ll}/gu, (c) => c.toUpperCase());

/**
 * Ten words made into a theme. `wish`: what the person said, whose own color words win. Whatever isn't on the lists is as if
 * it hadn't been said.
 */
export function fromWords(w: Partial<Words>, wish = ''): Made {
  const has = <K extends keyof typeof WORDS>(k: K): string => { const x = typeof w[k] === 'string' ? w[k].trim().toLowerCase() : ''; return (WORDS[k] as readonly string[]).includes(x) ? x : (k === 'corners' ? 'round' : k === 'room' ? 'normal' : k === 'light' ? 'auto' : WORDS[k][0]); };
  const { ground, accent } = colors(w, wish), font = has('font'), tabs = has('tabs'), pattern = has('pattern');
  const may = (['foot', 'favorites', 'front'] as const).filter((k) => w[k] && has(k) !== 'any').map((k) => [k, has(k)]);
  const said: Values = { ground, accent, light: has('light'), font: font === 'plain' ? 'system' : font, corners: CORNERS[has('corners')], rows: ROOM[has('room')], pattern, tabs, ...Object.fromEntries(may) };
  const picture = [wish, w.name, w.scene].filter((x) => typeof x === 'string').join(' ').toLowerCase(), cues = CUES.filter(([is]) => is.test(picture)).map(([, v]) => v);
  // (Later ones give way: the letters, then the pattern, then the tabs, then what's in the picture, the first cue before the rest.)
  const taste: Values = Object.assign({}, WITH[`font.${font}`], WITH[`pattern.${pattern}`], WITH[`tabs.${tabs}`], ...cues.slice(0, 2).reverse());
  if (has('room') === 'roomy') Object.assign(taste, { nameSize: taste.nameSize === 'huge' ? 'huge' : 'large', gap: taste.gap ?? 13 });
  if (has('room') === 'tight') taste.gap ??= 6;
  const name = nameSaid(w.name) ?? title(`${ground.startsWith('#') ? nearestName(ground) : ground} and ${accent.startsWith('#') ? nearestName(accent) : accent}`);
  return { name, values: settle({ ...taste, ...said }) };
}

// ---- a theme as a line of words ----

const LIGHTS: Readonly<Record<string, string>> = { auto: 'light by day', light: 'always light', dark: 'always dark' };
/** The three words that may be left out, and how a line says where they go. */
const PLACED = [['foot', 'at the bottom'], ['favorites', 'for favorites'], ['front', 'in front']] as const;
/** `Sunday Kitchen: cream, cherry, light by day, serif, round, roomy, gingham, cards`: a theme to send in a message. */
export function wordsLine(w: Words): string {
  const said = [w.ground, w.accent, LIGHTS[w.light ?? 'auto'] ?? LIGHTS.auto, w.font && w.font !== 'plain' ? w.font : null, w.corners, w.room === 'normal' ? null : w.room, w.pattern === 'none' ? null : w.pattern, w.tabs === 'plain' ? null : w.tabs,
    ...PLACED.map(([k, where]) => (w[k] && w[k] !== 'any' ? `${w[k]} ${where}` : null))];
  return `${w.name ?? 'My Theme'}: ${said.filter(Boolean).join(', ')}`;
}
/** The words out of such a line; null when it isn't one (two colors at least, the first thing said). */
export function wordsOf(line: string): Words | null {
  const m = /^\s*([^:\n]{1,60}):\s*(.+?)\s*$/.exec(line);
  if (!m) return null;
  const parts = m[2].split(/[,;]/).map((x) => x.trim().toLowerCase()).filter(Boolean), out: Partial<Words> & { ground?: string, accent?: string } = {};
  for (const p of parts) {
    const color = colorSaid(p), light = Object.keys(LIGHTS).find((k) => LIGHTS[k] === p || k === p);
    const placed = PLACED.find(([k, where]) => p.endsWith(` ${where}`) && (WORDS[k] as readonly string[]).includes(p.slice(0, -where.length - 1)));
    if (color && !out.accent) { if (!out.ground) out.ground = color; else out.accent = color; } else if (light) out.light = light;
    else if (placed) out[placed[0]] = p.slice(0, -placed[1].length - 1);
    else for (const k of ['font', 'corners', 'room', 'pattern', 'tabs'] as const) if (!out[k] && (WORDS[k] as readonly string[]).includes(p)) { out[k] = p; break; }
  }
  return out.ground && out.accent ? { ...out, name: nameSaid(m[1]) ?? undefined } as Words : null;
}

// ---- this theme, another way ----

const PATTERN_DOWN: Readonly<Record<string, string>> = { strong: 'normal', normal: 'faint' };
/** The same theme, quieter: softer colors, a fainter pattern (or none), plain tabs. What changes, by field; null: put back to the field's own. */
export function quieter(v: MadeValues): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = { strength: Math.max(-3, Number(v.strength ?? 0) - 1) };
  if (v.pattern) { const down = PATTERN_DOWN[String(v.patternStrength ?? 'normal')]; if (down) out.patternStrength = down === 'normal' ? null : down; else { out.pattern = null; out.patternStrength = null; } }
  if (!v.pattern && v.foot) out.foot = null;
  if (BUSY.has(String(v.tabs))) out.tabs = null;
  if (v.nameSize === 'huge') out.nameSize = 'large';
  return out;
}
/** The same theme, warmer by a step. */
export const warmer = (v: MadeValues): Record<string, string | number | null> => ({ warmth: Math.min(3, Number(v.warmth ?? 0) + 1) });
/** The same wall and the same light in other clothes: `from` (another theme's values) for all the rest. */
export function dressed(v: MadeValues, from: MadeValues): Record<string, string | number | null> {
  const keep = ['ground', 'groundNight', 'light', 'warmth', 'strength', 'depth', 'text'], out: Record<string, string | number | null> = {};
  const wear = settle({ ...Object.fromEntries(Object.entries(from).filter(([k]) => !keep.includes(k))), ...(v.light && { light: v.light }) } as Values);
  for (const k of Object.keys(v)) if (!keep.includes(k) && !(k in wear)) out[k] = null;
  for (const [k, x] of Object.entries(wear)) if (k !== 'light' && v[k] !== x) out[k] = x;
  return out;
}
