// What Margin draws itself, in one table, and how a built-in theme draws each in its own design (themes/README.md
// "What Margin draws itself"). Three kinds: in the page beside the theme's own (`page`: the theme's sheet reaches it, its
// names here are for one way of writing them all), in a closed root of its own (`panel`: the space's history, file names
// and forms, which no imported theme may reach), and in a window of the app's own (`window`: the theme's tokens handed
// over, ui/own-tokens.ts).
//
// A built-in says a surface in its sheet as a block, `@layer margin-<name> { … }` (`panels`: every one at once). In it:
// - `:host` is the surface itself: its tokens go there;
// - `.ui-<piece>` is one of its parts by what it is, the same word in every surface (PIECES): `.ui-button`, `.ui-field`;
// - its own elements and classes, for what only it has.
// Whatever a block says wins over Margin's own style, which is in a cascade layer (`marginStyle`); what must hold (a
// hidden part, where a panel is) is `!important` there, which a theme can't undo. The theme's own variables reach every
// surface: each is inside the theme's root (panel-root.ts `placePanel`).
//
// The blocks come out of the sheet as it's loaded (theme-loader.ts), after the colour scheme chosen is in it, so a panel
// closed costs nothing. An imported theme's are ordinary layers that match nothing.
import { tokenizeCss } from './sanitize.ts';

/** The parts a surface is made of, by what each is. */
export const PIECES = Object.freeze({
  window: 'the surface’s own box',
  bar: 'its top: the title, and what stands beside it',
  title: 'its name’s words',
  close: 'what closes it',
  heading: 'a group’s name',
  button: 'a button with words or a ground',
  main: 'the one that does what the surface is for (also a button)',
  danger: 'one that takes something away (also a button)',
  tool: 'a small button with an icon only',
  link: 'a button that reads as a link',
  tabs: 'a few to choose one of, together',
  tab: 'one of them; `.ui-on` when chosen',
  field: 'where words are typed',
  select: 'a list to choose from, closed',
  check: 'a check box',
  switch: 'a switch',
  range: 'a slider',
  list: 'the part that scrolls, or the sunken ground things lie on',
  row: 'a line in it',
  card: 'a raised card in it',
  note: 'small words beside others',
  foot: 'its foot, where the last buttons are',
} as const);
export type Piece = keyof typeof PIECES;

export interface OwnSurface {
  what: string,
  where: 'page' | 'panel' | 'window',
  /** What `:host` is in its block. */
  root: string,
  /** Where each part is. In a page surface each begins with its element's name (`tag:where(…)`): matched as quickly as a
   *  plain rule beside a list of hundreds of rows, and all of one weight. */
  pieces?: Partial<Record<Piece, readonly string[]>>,
  /** The places a theme can arrange itself (`<template m-part="own-<name>">`, own-layout.ts). */
  layout?: readonly string[],
}

const surface = (what: string, where: OwnSurface['where'], root: string, pieces?: OwnSurface['pieces'], layout?: readonly string[]): OwnSurface => ({ what, where, root, ...(pieces ? { pieces } : {}), ...(layout ? { layout } : {}) });

export const OWN_SURFACES = Object.freeze({
  'page-toolbar': surface('The bar over the page (and each split pane’s), and the buttons it leaves in the sidebar’s address', 'page', 'm-page-toolbar,m-site-tools'),
  'site-panel': surface('Site controls and the extensions list', 'page', 'm-site-panel', {
    window: ['&'], bar: ['header'], title: ['b:where(header>b)'], close: ['button:where(header>button)'],
    heading: ['strong'],
    button: ['button:where(.site-actions>button,.site-tiles button:not([data-tool=pin]))'],
    row: ['button:where(.site-setting,m-site-panel>button,m-site-panel>div>div>button:not([data-tool=pin]))'],
    tool: ['button:where([data-tool=pin],footer>button)'], note: ['small'], foot: ['footer'],
  }, ['title', 'actions', 'navigation', 'extensions', 'settings', 'foot', 'more']),
  tooltips: surface('The words shown under a control pointed at', 'page', 'm-tool-hint'),
  'page-cards': surface('What stands in the page’s place: Margin starting, a window to bring back, a slow browser, a pane that didn’t open', 'page',
    'm-startup,m-page-restore,m-page-slow,m-pane-unopened,m-pane-loader', {
      // (No `window`: two of them are clear, over a page's whole place, with one thing in them.)
      button: ['button:where(m-page-restore>button,m-startup button)', 'm-pane-retry'], note: ['p:where(m-startup p)', 'm-pane-label'],
    }),
  picker: surface('Edit Theme Color', 'panel', '.panel', {
    window: ['.panel'], bar: ['.own-bar'], title: ['.own-bar>b'], close: ['.own-bar>button'], button: ['.foot button', '.picture .add'], main: ['.foot .done'],
    tool: ['.pm button', '.presets .nav', '.appearance button', '.picture .remove'], tabs: ['.fits', '.appearance'], tab: ['.fits button', '.appearance button'],
    range: ['.slider'], list: ['.field'], note: ['.note', '[m-dial-label]'], foot: ['.foot'],
  }, ['title', 'field', 'presets', 'picture', 'slider', 'dial', 'foot']),
  'icon-picker': surface('The icons a space or a folder can have', 'panel', '.panel', {
    window: ['.panel'], bar: ['.top'], field: ['input'], button: ['.none'], heading: ['h3'], list: ['.list'], tool: ['.icon'], tabs: ['.groups'], tab: ['.groups button'], note: ['.say'], foot: ['.groups'],
  }),
  'app-icon': surface('Margin’s own icon in the Dock (Settings › Appearance)', 'panel', '.panel', { window: ['.panel'], bar: ['header'], title: ['header>b'], list: ['.icons'] }),
  'library-panels': surface('Easels, Link Routing and Boosts in the Library', 'panel', ':host', {
    select: ['select'], button: ['footer button', 'form button'], main: ['form button'],
    list: ['main'], row: ['.item', 'section'], tool: ['section button:not([role=switch])'], switch: ['[role=switch]'], note: ['small', 'output', 'main>p'], foot: ['footer'],
  }, ['form', 'list', 'status', 'foot']),
  activity: surface('Media, Downloads and the pages visited, in the Library and by themselves', 'panel', 'dialog', {
    window: ['main'], bar: ['header'], title: ['header>strong'], heading: ['h3'], field: ['header>input'], main: ['.primary'],
    button: ['nav button', 'footer button', 'header>button', '.empty button', '.note button', '.primary'], tab: ['footer button[aria-pressed]', 'header>button[aria-pressed]'],
    list: ['section'], row: ['.row>button:first-child', '.visit>button:first-child'], tool: ['.row>button+button', '.visit>.remove'], card: ['.grid>button'],
    note: ['small', 'output', 'section>p'], foot: ['footer'],
  }),
  'add-ons': surface('Personal add-ons at the foot of the sidebar', 'panel', ':host', { card: ['article'], field: ['input','textarea'], select: ['select'], tool: ['.more'] }),
  downloads: surface('The files coming in, at the foot of the sidebar', 'panel', ':host', { card: ['li'], title: ['b'], tool: ['.tools button'], note: ['small'] }),
  easels: surface('An Easel, and their gallery', 'panel', 'dialog', {
    window: ['main'], bar: ['header'], title: ['header>strong'], field: ['header input', '.sharing input'], select: ['select'],
    button: ['header>button', '.sharing button', '.more button'], main: ['.primary'], danger: ['.danger'], tool: ['nav button:not(.swatch)', 'figure button', 'article .row button'],
    list: ['section'], card: ['.grid button', 'article', 'figure'], note: ['small', 'output'], foot: ['footer>nav'],
  }),
  boosts: surface('The Boost editor and the Boost gallery', 'panel', 'dialog', {
    window: ['main'], bar: ['header'], title: ['header>strong', '.browse'], close: ['.dismiss'], field: ['aside input'], select: ['label:not(.well)>select'], check: ['input[type=checkbox]'],
    button: ['footer button', 'aside nav button', '.tools button', '.well', 'header>button:not(.browse,.dismiss,.reset)'], main: ['.primary'], danger: ['footer button:first-child'],
    tool: ['.reset'], tabs: ['.samples'], tab: ['.samples button'], list: ['section'], card: ['.gallery button', 'section>article'], note: ['small'], foot: ['footer'],
  }),
  'theme-store': surface('The theme store, and a theme’s own page with its options', 'panel', '.store', {
    window: ['.store'], bar: ['.top'], title: ['h1'], heading: ['h2', 'h3'], button: ['.b', '.crumb'], main: ['.b.go'], danger: ['.b.no'],
    link: ['.link', '.undo'], tabs: ['.seg'], tab: ['.seg button', '.groups button'], field: ['.find input'], select: ['.pick'], check: ['.check input'],
    range: ['input[type=range]'], list: ['.body'], row: ['.opt', '.spaces li'], card: ['.face', '.big'], note: ['.soft', '.opt small', '.cap .line', '.facts dt'], foot: ['.foot'],
  }, ['title', 'back', 'space', 'find', 'modes', 'done', 'groups', 'sort', 'body']),
  'try-bar': surface('The bar while a theme is tried', 'panel', '.try', {
    window: ['.try'], title: ['span'], button: ['button'], main: ['button.go'],
  }),
  // (Its talk, controls and rows come with what fills it, ui/ask/ and ui/theme-edit/.)
  start: surface('Set Up and importing from another browser', 'panel', '.start', {
    window: ['.sheet'], bar: ['.bar'], title: ['.bar>b'], heading: ['h2'], tool: ['button.back'], list: ['.list'], row: ['.row'], card: ['.look', '.tile'],
    check: ['input'], select: ['select'], button: ['.button'], main: ['.main'], link: ['.link'], note: ['.note'], foot: ['.foot'],
  }),
  ask: surface('Ask, the theme’s controls and its list of changes, over the page', 'panel', '.panel', {
    window: ['.panel:not(.embedded)'], bar: ['.head'], title: ['.title'], close: ['.close'], tool: ['.tool:not(.close)'],
    button: ['button.btn'], main: ['button.main'], card: ['.card'], field: ['.field'], select: ['.selector'],
    tabs: ['.tabs'], tab: ['.tabs button'], note: ['.note'], link: ['.link'],
  }),
  pip: surface('Picture in picture', 'window', 'm-pip'),
  quit: surface('The question at ⌘Q', 'window', 'main'),
  chat: surface('Ask, beside the page', 'window', 'main'),
} as const satisfies Record<string, OwnSurface>);
export type OwnName = keyof typeof OWN_SURFACES;
type Known = Record<string, OwnSurface | undefined>;

/** The blocks that aren't one surface's: every surface with parts, and the browser's own controls (a list to choose from
 *  and its open list, check boxes, the caret, what's selected, the scroll bars), on the page and in every panel. */
export const SHARED_BLOCKS = Object.freeze(['panels', 'controls'] as const);
export const isOwnBlock = (name: string) => (SHARED_BLOCKS as readonly string[]).includes(name) || ['page', 'panel'].includes((OWN_SURFACES as Known)[name]?.where ?? '');

export type OwnBlocks = Readonly<Record<string, string>>;
const HEAD = /@layer\s+margin-([a-z-]+)\s*\{/g;

/** The end of the block that opens before `from` (its `}`'s place), strings and comments passed over. */
function blockEnd(css: string, from: number): number {
  let depth = 1;
  for (let i = from; i < css.length; i++) {
    const c = css[i];
    if (c === '\\') i++;
    else if (c === '"' || c === "'") { for (i++; i < css.length && css[i] !== c; i++) if (css[i] === '\\') i++; }
    else if (c === '/' && css[i + 1] === '*') { const end = css.indexOf('*/', i + 2); i = end < 0 ? css.length : end + 1; }
    else if (c === '{') depth++;
    else if (c === '}' && !--depth) return i;
  }
  return css.length;
}

/** A sheet's blocks by name, and the sheet without them. */
export function ownBlocks(css: string): { page: string, blocks: OwnBlocks } {
  if (!css.includes('margin-')) return { page: css, blocks: {} };
  const blocks: Record<string, string> = {};
  let page = '', from = 0;
  for (const m of css.matchAll(HEAD)) {
    if (m.index < from || !isOwnBlock(m[1])) continue;
    const start = m.index + m[0].length, end = blockEnd(css, start);
    blocks[m[1]] = (blocks[m[1]] ?? '') + css.slice(start, end);
    page += css.slice(from, m.index);
    from = end + 1;
  }
  return { page: page + css.slice(from), blocks };
}

/** A sheet's rules one by one: what's before each `{` (or up to a `;`), and what's inside. */
function* rulesOf(css: string): Generator<{ head: string, body: string | null }> {
  let start = 0, paren = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '\\') i++;
    else if (c === '"' || c === "'") { for (i++; i < css.length && css[i] !== c; i++) if (css[i] === '\\') i++; }
    else if (c === '/' && css[i + 1] === '*') { const end = css.indexOf('*/', i + 2); i = end < 0 ? css.length : end + 1; }
    else if (c === '(' || c === '[') paren++;
    else if (c === ')' || c === ']') paren--;
    else if (c === ';' && !paren) { yield { head: css.slice(start, i + 1), body: null }; start = i + 1; }
    else if (c === '{' && !paren) {
      const end = blockEnd(css, i + 1);
      yield { head: css.slice(start, i), body: css.slice(i + 1, end) };
      i = end;
      start = end + 1;
    }
  }
  if (css.slice(start).trim()) yield { head: css.slice(start), body: null };
}
/** `css` with each rule's selector through `f`, in every block but keyframes'; `apart`: what may stand in no other rule. */
function mapSelectors(css: string, f: (selector: string) => string, apart?: (rule: string) => void): string {
  let out = '';
  for (const { head, body } of rulesOf(css)) {
    if (body === null) { out += head; continue; }
    const at = /^\s*@([\w-]+)/.exec(head)?.[1];
    if (at && /keyframes$|^property$|^font-face$/.test(at)) { const rule = `${head}{${body}}`; if (apart) apart(rule); else out += rule; continue; }
    out += `${at ? head : f(head.trim())}{${mapSelectors(body, f, apart)}}`;
  }
  return out;
}

const PIECE = /\.ui-([a-z]+)(?![\w-])/;
const ON = ':where([aria-pressed=true],[aria-checked=true],[aria-selected=true])';
const NOTHING = 'm-none';
/** A selector's own list, at its commas outside brackets. */
function listOf(selector: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && !depth) { out.push(selector.slice(from, i)); from = i + 1; }
  }
  out.push(selector.slice(from));
  return out.map((s) => s.trim());
}

/** A block for a closed root: each part a `:where()` of its places, so that the block's own order says what wins. */
const inPanel = (css: string, own: OwnSurface) => mapSelectors(css, (selector) => selector
  .replace(/\.ui-on(?![\w-])/g, ON)
  .replace(new RegExp(PIECE, 'g'), (_, name: Piece) => `:where(${own.pieces?.[name]?.join(',') ?? NOTHING})`)
  .replace(/:host(?![\w(-])/g, own.root));

// A page surface's rules, as its element's nested ones, above anything the theme's sheet says of it elsewhere (the id in the
// list: it's on nothing).
function inPage(css: string, own: OwnSurface): string {
  const elements = own.root.split(',');
  let apart = '';
  const one = (selector: string): string[] => {
    const m = PIECE.exec(selector);
    if (!m) return [selector];
    const places = own.pieces?.[m[1] as Piece] ?? [NOTHING];
    // (A part with more after it, `.ui-tab:hover`: its element's name first, the rest behind.)
    return places.flatMap((p) => one(selector.slice(0, m.index) + p + selector.slice(m.index + m[0].length)));
  };
  const body = mapSelectors(css, (selector) => listOf(selector.replace(/\.ui-on(?![\w-])/g, ON)).flatMap(one)
    // (One of several by its name: it alone, as the theme wrote it. It stood for them all: what 8-Bit laid behind a pane opening covered
    // a card's words, Windows 7's white on its starting screen came to every card.)
    .map((s) => elements.reduce((t, el) => (new RegExp(`^${el}(?![\\w-])`).test(s) ? t.replace(el, elements.length > 1 ? `&:where(${el})` : '&') : t), s).replace(/:host(?![\w(-])/g, '&').replace(/&(?=[a-z])/g, '& ')).join(','), (rule) => { apart += rule; });
  return `${apart}:is(${own.root},#margin-own){${body}}`;
}

// The cards in a page's place, drawn from the tokens of a built-in that says its ground (without: Margin's own, render.ts).
// (A pane's loader without the id's weight: a theme that draws it, as it does the page card's, has the word on its ground.)
const CARDS = `m-pane>m-pane-loader,:is(m-pane-unopened,#margin-own){background:var(--own-paper);color:var(--own-ink);font-family:var(--own-font)}
:is(m-pane-retry,m-page-restore>button,m-pane>m-pane-open,#margin-own){background:var(--own-button);color:var(--own-on-button);border:var(--own-button-edge);font-family:var(--own-font);&:is(:hover,[m-hover]){background:color-mix(in srgb,var(--own-on-button) 8%,var(--own-button))}&:active{background:color-mix(in srgb,var(--own-on-button) 14%,var(--own-button))}}
:is(m-pane-retry,m-page-restore>button,#margin-own){border-radius:var(--own-button-r)}
:is(m-pane>m-pane-open,#margin-own){border-radius:min(var(--own-button-r),11px)}
:is(m-page-slow>[m-slow-label],#margin-own){background:var(--own-paper);color:var(--own-ink);border-radius:var(--own-button-r);font-family:var(--own-font)}
`;

/** The page's share: what the theme says of the surfaces in it, after its own rules (`page`: they, its blocks out). */
export function pageCss(blocks: OwnBlocks, page = ''): string {
  let out = (page.includes('--own-paper') ? CARDS : '') + (blocks.controls ?? '');
  for (const [name, own] of Object.entries(OWN_SURFACES as Known) as [string, OwnSurface][]) {
    if (own.where !== 'page') continue;
    if (own.pieces && blocks.panels) out += inPage(blocks.panels, own);
    if (blocks[name]) out += inPage(blocks[name], own);
  }
  return out;
}
/** Whether a theme says anything of a surface, or of every one with parts. */
export const saysOwn = (blocks: OwnBlocks, name: string) => !!(blocks[name] || (blocks.panels && (OWN_SURFACES as Known)[name]?.pieces));
/** What the theme says of one closed panel: the controls', every panel's, its own, and the tooltips' in it. */
export function panelCss(blocks: OwnBlocks, name: string): string {
  const own = (OWN_SURFACES as Known)[name];
  if (own?.where !== 'panel') return '';
  const tips = OWN_SURFACES.tooltips;
  return (blocks.controls ?? '') + inPanel((blocks.panels ?? '') + (blocks[name] ?? ''), own) + (blocks.tooltips ? inPanel(blocks.tooltips, tips) : '');
}
/** Margin's own style for a panel, under whatever its theme says. */
export const marginStyle = (css: string) => `@layer own{${css}}`;

/** A theme's word on what Margin draws, as its loader keeps it (theme-loader.ts). */
export interface OwnStyle {
  /** Whether the theme says anything of this surface (or of every one). */
  says(name: OwnName): boolean,
  /** Its sheet for a closed panel, kept current as the theme's options change; null when it says nothing. */
  sheet(name: OwnName): CSSStyleSheet | null,
  /** Its own arrangement of the surface, a copy to fill (own-layout.ts); null: Margin's. */
  layout(name: OwnName): DocumentFragment | null,
}

/** What's wrong with a built-in's blocks, for the build and the tests: a name that isn't one, a part no surface has. */
export function ownMistakes(css: string): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(HEAD)) {
    if (!isOwnBlock(m[1])) { if (m[1] !== 'input') out.push(`@layer margin-${m[1]}: no such surface`); continue; }
    const start = m.index + m[0].length, block = css.slice(start, blockEnd(css, start));
    const own = (OWN_SURFACES as Known)[m[1]];
    for (const token of tokenizeCss(block)) {
      const name = token.t === 'ident' ? /^ui-([a-z]+)$/.exec(String(token.v))?.[1] : null;
      if (name && name !== 'on' && !(own ? own.pieces?.[name as Piece] : Object.hasOwn(PIECES, name))) out.push(`@layer margin-${m[1]}: .ui-${name} isn’t a part of it`);
    }
  }
  return out;
}
