// The parts of Arcadia's window a look (ui/themes/packages.ts ARCADIA_LOOKS) can own, each with a design of its own: its
// <id>/parts/<name>.html in Arcadia's place, its <id>/parts/<name>.css in place of Arcadia's and the looks' shared rules
// for it, which are left out of its sheet. scripts/build.ts puts a look together with what's here; the guide is
// ui/themes/README.md "Margin's looks", and what reads them out is scripts/look-part.ts.
//
// In HTML a part is what's between `<!-- part: name -->` and `<!-- /part: name -->` in arcadia/theme.html; one part can hold
// others (the sidebar its rows). In CSS nothing is marked: a rule is a part's when its selector names a class or an element
// only that part has, so a rule can stand anywhere, and one for several parts loses only the part a look owns. One that only
// sets variables is everyone's: it's what the look's tokens are handed on by, and draws nothing.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { parseHtml, tokenizeCss, type Token } from '../app/shared/ui/sanitize.ts';
import { isOwnBlock, OWN_SURFACES } from '../app/shared/ui/own-surfaces.ts';
import type { Look } from '../app/shared/ui/themes/packages.ts';

const THEMES = new URL('../app/shared/ui/themes/', import.meta.url);
export const themeText = (path: string) => readFileSync(new URL(path, THEMES), 'utf8').replace(/\r\n?/g, '\n');

/** Every part, in the window's order: what it is. (`css`: Margin draws its insides, so a look has only its rules to write;
 *  `drawn`: the elements Margin makes for it and its slot in the window, told from the other parts' by these names.) */
export const LOOK_PARTS: Readonly<Record<string, { what: string, css?: boolean, drawn?: string[] }>> = Object.freeze({
  window: { what: 'the window\'s root: the page card (its place, frame, corners and shadow) and every layer\'s slot' },
  sidebar: { what: 'the sidebar\'s own box, docked and out over the page, what a swipe moves, its resize edge; and the order of what\'s in it' },
  top: { what: 'the row with the window\'s buttons: the sidebar\'s button, Back, Forward, Reload' },
  address: { what: 'the address and the tools on it (Copy URL, Site Boosts, the site\'s own)', drawn: ['m-site-tools', 'm-site-row'] },
  favorites: { what: 'the favorites, and where one is dropped while there are none' },
  'create-space': { what: 'Create a Space, and the light and + of a pull past the last space' },
  title: { what: 'the space\'s name, its icon, chevron and menu' },
  rows: { what: 'the list: pins, folders, the line over today\'s tabs, New Tab, tabs, splits, its scroll knob, drag and drop' },
  player: { what: 'the small player of what\'s playing in another tab or app' },
  update: { what: 'the card for a new version of Margin' },
  bottom: { what: 'the bottom row: the Library\'s button, the spaces, +' },
  library: { what: 'the Library: its rail of sections, search, lists, and the cards of its Spaces' },
  progress: { what: 'the pill while a page loads, and the round badges of the trackpad\'s pull and swipes on it' },
  palette: { what: 'the command bar' },
  menu: { what: 'every menu: right-click, the space\'s, and + (`m-creation`)', drawn: ['m-menu', 'menu-slot'] },
  'folder-card': { what: 'the card of a closed folder\'s tabs', drawn: ['m-folder-card'] },
  'space-editor': { what: 'the editor under a space\'s name', drawn: ['m-editor', 'editor-slot'] },
  notice: { what: 'a notice at the window\'s edge, with its buttons', drawn: ['m-notice', 'notice-slot'] },
  prompt: { what: 'Margin\'s questions, over the window', drawn: ['m-prompt', 'prompt-slot'] },
  loader: { what: 'the card while an app or a page opens, Margin\'s start, and a split pane\'s own', drawn: ['m-startup', 'm-page-picture', 'm-pane-loader', 'm-pane-spinner', 'm-pane-label'] },
  launcher: { what: 'the New Tab page: its field, pinned tiles, recently archived tabs' },
  settings: { what: 'Settings as a page: its categories and the head of the one shown' },
  'settings-form': { what: 'Settings\' own fields, wherever they\'re shown: switches, lists, colors, shortcuts, buttons' },
  toast: { what: 'a short message that goes by itself', drawn: ['m-toast', 'toast-slot'] },
  preview: { what: 'the card over the page (a link\'s preview, Quick Tab), with its bar or its three buttons', drawn: ['m-preview', 'preview-slot'] },
  picker: { what: 'Edit Theme Color, drawn by the look (Arcadia has Margin\'s own: README "Edit Theme Color drawn by your theme")', drawn: ['m-picker'] },
  'quick-bar': { what: 'the bar of a quick window (a link from another app), and its menu of spaces' },
  'page-toolbar': { what: 'Margin\'s toolbar over the page, and its bar over a browser\'s own window', css: true, drawn: ['m-page-toolbar', 'm-tool-url', 'm-tool-stop', 'm-chrome', 'm-chrome-bar', 'm-chrome-title', 'm-chrome-host'] },
  'site-panel': { what: 'the site\'s card: its controls and extensions', css: true, drawn: ['m-site-panel', 'site-card', 'site-actions', 'site-tiles', 'site-manage', 'site-pin', 'site-setting', 'site-host', 'site-origin', 'm-ext-icon'] },
  split: { what: 'Split View: the panes, the one with the keys, the dividers', css: true, drawn: ['m-pane', 'm-divider'] },
  tooltips: { what: 'the tooltip under the pointer', css: true, drawn: ['m-tool-hint'] },
  // What else Margin makes and works itself (ui/own-surfaces.ts): `@layer margin-<name>` blocks, each in a file of its own.
  ...Object.fromEntries(Object.entries(OWN_SURFACES).filter(([name]) => isOwnBlock(name) && !['picker', 'page-toolbar', 'site-panel', 'tooltips'].includes(name)).map(([name, own]) => [name, { what: `${own.what} (\`@layer margin-${name}\`)`, css: true }])),
});
/** The parts that only hold others: their names say where a rule is, so it's theirs only when it's about them. */
const HOLDS = new Set(['window', 'sidebar']);
/** Names a part has that every look keeps: the window's root, whose rules are the tokens, and the slots drawn on by several. */
// Every foot keeps Ask's unread mark, including a look that supplies its own bottom part.
const EVERYONES = new Set(['arcadia', 'loading', 'ask', 'ask-icon', 'answer-dot']);
/** A part's name that's also a state's in another (a command's capsule for a folder): the part's where nothing else says. */
const ALSO_STATES: Readonly<Record<string, string>> = { folder: 'rows' };
const known = (name: string) => Object.hasOwn(LOOK_PARTS, name);
const list = Object.keys(LOOK_PARTS).join(', ');

// ---- the template ---------------------------------------------------------------------------------------------------

/** Arcadia's template by part: each part's own HTML, with `<!-- part: name -->` where one inside it goes. */
export function templateParts(html: string): Map<string, string> {
  const out = new Map<string, string>();
  const open: { name: string, text: string }[] = [{ name: 'window', text: '' }];
  for (const line of html.split(/(?<=\n)/)) {
    const mark = /^[ \t]*<!-- (\/?)part: ([\w-]+) -->\s*$/.exec(line);
    if (!mark) { open.at(-1)!.text += line; continue; }
    const [, end, name] = mark;
    if (!known(name)) throw new Error(`arcadia/theme.html: there's no part ${name} (${list})`);
    if (!end) {
      if (out.has(name) || open.some((p) => p.name === name)) throw new Error(`arcadia/theme.html: the part ${name} is marked twice`);
      open.at(-1)!.text += line;
      open.push({ name, text: '' });
    } else {
      const part = open.pop()!;
      if (part.name !== name) throw new Error(`arcadia/theme.html: the part ${part.name} ends as ${name}`);
      out.set(name, part.text);
    }
  }
  if (open.length > 1) throw new Error(`arcadia/theme.html: the part ${open.at(-1)!.name} has no end`);
  return out.set('window', open[0].text);
}
const PLACE = /^[ \t]*<!-- part: ([\w-]+) -->[ \t]*\n?|<!-- part: ([\w-]+) -->/gm;

/** The whole template with the parts a look owns in Arcadia's place. A part is placed once: one whose HTML holds others
 *  (the sidebar's) says where each goes, in the order it likes. */
export function withOwnParts(html: string, own: ReadonlyMap<string, string>, whose = 'arcadia'): string {
  const parts = templateParts(html);
  const from = (name: string) => (own.has(name) ? `${whose}/parts/${name}.html` : 'arcadia/theme.html');
  const placed = new Map<string, string>([['window', 'the window']]);
  const put = (name: string): string => (own.get(name) ?? parts.get(name)!).replace(PLACE, (_, line?: string, inline?: string) => {
    const child = (line ?? inline)!;
    if (!parts.has(child)) throw new Error(`${from(name)}: there's no part ${child} to place (${[...parts.keys()].join(', ')})`);
    if (placed.has(child)) throw new Error(`${from(name)}: the part ${child} is placed twice, in ${placed.get(child)} too`);
    placed.set(child, from(name));
    const inside = put(child);
    return own.has(child) && inside && !inside.endsWith('\n') && line ? `${inside}\n` : inside;
  });
  const whole = put('window');
  const lost = [...parts.keys()].filter((name) => !placed.has(name));
  if (lost.length) throw new Error(`${whose}: no place for the part${lost.length > 1 ? 's' : ''} ${lost.join(', ')}: ${[...own.keys()].filter((n) => /<!-- part: /.test(parts.get(n)!)).map(from).join(' or ')} says where each part inside it goes (\`<!-- part: ${lost[0]} -->\`)`);
  return whole;
}

// ---- which part a class or an element is ----------------------------------------------------------------------------

type El = { type: 'el', lname: string, attrs: [string, string][], children: Node[], at: number };
type Node = { type: 'text', value: string } | El;
const parsed = (html: string) => (parseHtml(html).root.children as unknown) as Node[];
function* elements(nodes: Node[]): Generator<El> {
  for (const n of nodes) if (n.type === 'el') { yield n; yield* elements(n.children); }
}
/** The looks' own small additions (looks/parts.html, a look's look.html), by the place each goes. */
export const additions = (path: string) => Object.fromEntries(themeText(path).split('<!-- part: ').slice(1).map((s) => {
  const end = s.indexOf(' -->');
  return [s.slice(0, end), s.slice(end + 4).trim()];
}));

let named: Map<string, string | null> | undefined;
/** Class and element names by the one part that has them; `null`: several do, or all, so no part's own. */
export function partNames(): Map<string, string | null> {
  if (named) return named;
  named = new Map([...EVERYONES].map((n) => [n, null]));
  const of = (name: string, part: string) => { const had = named!.get(name); named!.set(name, had === undefined || had === part ? part : null); };
  const parts = templateParts(themeText('arcadia/theme.html'));
  const more = additions('looks/parts.html');
  const slots = new Map(Object.entries(LOOK_PARTS).flatMap(([part, { drawn }]) => (drawn ?? []).map((n) => [n, part] as const)));
  const states = new Set<string>();
  const classes: [string, string][] = [];
  for (const [part, html] of parts) {
    for (const el of elements(parsed(html.replace(/<!-- look: (\w+) -->/g, (_, n) => more[n] ?? '')))) {
      if (el.lname.startsWith('m-') && !/^m-(for|if|else|drag-region|window-controls|settings)$/.test(el.lname)) of(el.lname, slots.get(el.lname) ?? part);
      for (const [name, value] of el.attrs) {
        if (name === 'class') for (const c of value.split(/\s+/).filter((v) => v && !v.includes('{'))) classes.push([c, slots.get(c) ?? part]);
        else if (name.startsWith('m-class:')) states.add(name.slice(8));
      }
    }
  }
  for (const [c, part] of classes) if (!states.has(c)) of(c, part);
  for (const s of states) named.set(s, null);
  for (const [n, part] of slots) of(n, part);
  return named;
}

// ---- the rules ------------------------------------------------------------------------------------------------------

/** Whether a rule stays, by its part (null: nobody's, everyone's) and whether it only sets variables. */
export type Keep = (part: string | null, tokens: boolean) => boolean;
type Found = string | undefined;
/** A list of selectors' text with only the ones `keep` says of their part; null: none left. */
function keptSelectors(css: string, T: Token[], from: number, to: number, keep: (part: string | null) => boolean, names: ReadonlyMap<string, string | null>): string | null {
  const isWs = (i: number) => T[i].t === 'ws';
  const cut = (a: number, b: number) => (a < b ? css.slice(T[a].s, T[b - 1].e) : '');
  // [from, to) split at its own commas, without the space at their ends.
  const branches = (a: number, b: number) => {
    const out: [number, number][] = [];
    for (let i = a, at = a, depth = 0; i <= b; i++) {
      if (i < b && /^(func|\(|\[)$/.test(T[i].t)) depth++;
      else if (i < b && /^[)\]]$/.test(T[i].t)) depth--;
      else if (i === b || (T[i].t === ',' && depth === 0)) {
        let [s, e] = [at, i];
        while (s < e && isWs(s)) s++;
        while (e > s && isWs(e - 1)) e--;
        out.push([s, e]);
        at = i + 1;
      }
    }
    return out;
  };
  // Whose [a, b) is by its names alone, and what of it is kept. Read from its end: the first name that's some part's says;
  // of a list in it (`:is()`), each its own. `about`: still at what the rule is about, not at what that's inside. `also`:
  // whose it is if only a state's name says so. `outside`: whose it is by what's before it.
  const one = (a: number, b: number, about: boolean, outside: () => Found): { out: string | null, part: Found, also: Found } => {
    let also: Found;
    for (let i = b - 1; i >= a; i--) {
      if (T[i].t === ']') { while (i > a && T[i].t !== '[') i--; continue; }
      if (isWs(i) || (T[i].t === 'delim' && /^[>+~]$/.test(T[i].v))) { about = false; continue; }
      if (T[i].t === ')') {
        let open = i;
        for (let depth = 0; ; open--) { if (T[open].t === ')') depth++; else if (/^(func|\()$/.test(T[open].t) && --depth === 0) break; }
        if (T[open].t !== 'func' || !/^(is|where)$/.test(T[open].v)) { i = open; continue; }
        const left = (): Found => { const l = one(a, open, about, outside); return l.part ?? outside() ?? l.also; };
        const each = branches(open + 1, i).map(([s, e]) => ({ s, e, ...one(s, e, about, left) }));
        if (each.every((x) => !x.part && !x.also)) { i = open; continue; }
        const kept = each.filter((x) => (x.part ? x.out !== null : keep(left() ?? x.also ?? null))).map((x) => (x.part ? x.out! : cut(x.s, x.e)));
        const part = each.findLast((x) => x.part)?.part;
        return { out: kept.length ? cut(a, open + 1) + kept.join(', ') + cut(i, b) : null, part: part ?? left() ?? each.findLast((x) => x.also)!.also, also: undefined };
      }
      if (T[i].t !== 'ident' || (i > a && T[i - 1].t === ':')) continue; // (a pseudo-class or element)
      const name = T[i].v as string, part = names.get(name);
      if (part && (about || !HOLDS.has(part))) return { out: keep(part) ? cut(a, b) : null, part, also };
      if (Object.hasOwn(ALSO_STATES, name)) also ??= ALSO_STATES[name];
    }
    return { out: keep(outside() ?? also ?? null) ? cut(a, b) : null, part: undefined, also };
  };
  const kept = branches(from, to).map(([s, e]) => one(s, e, true, () => undefined).out).filter((x) => x !== null);
  return kept.length ? kept.join(',\n') : null;
}
/** Whether a block only sets variables (and which of light and dark it's in). */
const onlyTokens = (block: string) => block.replace(/\/\*[\s\S]*?\*\//g, '').split(';').every((d) => !d.trim() || /^\s*(--|color-scheme\s*:)/.test(d));
/** A sheet with only the rules `keep` says. What isn't about an element (keyframes, a font) is nobody's. A rule's comment
 *  goes with it when editing the source. A look assembled for the build needs only the rules. */
export function rulesFor(css: string, keep: Keep, names: ReadonlyMap<string, string | null> = partNames(), { notes = true } = {}): string {
  const T = tokenizeCss(css);
  const close = (open: number) => { let depth = 0, i = open; for (; i < T.length; i++) { if (T[i].t === '{') depth++; else if (T[i].t === '}' && --depth === 0) break; } return i; };
  const block = (from: number, to: number, start: number): string => {
    let out = '', end = start;
    for (let i = from; i < to; i++) {
      if (T[i].t === 'ws') continue;
      const first = i;
      while (i < to && T[i].t !== '{' && T[i].t !== ';') i++;
      if (i >= to) break;
      const lead = notes ? css.slice(end, T[first].s) : '\n', open = i;
      if (T[i].t === ';') { out += keep(null, false) ? css.slice(end, T[i].e) : ''; end = T[i].e; continue; }
      i = close(open);
      const at = T[first].t === 'at' ? String(T[first].v) : '';
      if (/^(media|supports|container|layer)$/.test(at)) {
        const inner = block(open + 1, i, T[open].e);
        if (inner.trim()) out += lead + css.slice(T[first].s, T[open].e) + inner + css.slice(T[i - 1].t === 'ws' ? T[i - 1].s : T[i].s, T[i].e);
      } else if (at) { if (keep(null, false)) out += lead + css.slice(T[first].s, T[i].e); } else {
        let last = open;
        while (last > first && T[last - 1].t === 'ws') last--;
        const tokens = onlyTokens(css.slice(T[open].e, T[i].s));
        const kept = keptSelectors(css, T, first, last, (part) => keep(part, tokens), names);
        if (kept) out += `${lead}${kept} ${css.slice(T[open].s, T[i].e)}`;
      }
      end = T[i].e;
    }
    return out;
  };
  return block(0, T.length, 0);
}
/** A sheet without the keyframes nothing in it plays (Arcadia's Library alone has 60 KB of them). */
export function withoutUnplayed(css: string): string {
  const used = new Set(tokenizeCss(css.replace(/@keyframes\s+[\w-]+/g, '')).filter((t) => t.t === 'ident').map((t) => t.v));
  const spent = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]).filter((n) => !used.has(n)));
  const left = css.replace(/@keyframes\s+([\w-]+)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, (all, name) => (spent.has(name) ? '' : all));
  return left.replace(/@(?:media|supports)[^{};]*\{\s*\}/g, '');
}

// ---- what a look owns -----------------------------------------------------------------------------------------------

export interface OwnParts { html: Map<string, string>, css: Map<string, string> }
/** The parts look `id` owns, by name, in the window's order. */
export function ownParts(id: string, dir = new URL(`${id}/parts/`, THEMES), others: string[] = []): OwnParts {
  const out: OwnParts = { html: new Map(), css: new Map() };
  if (!existsSync(dir)) return out;
  const text = (file: string) => themeText(new URL(file, dir).href);
  const files = new Set(readdirSync(dir).filter((f) => f !== '.DS_Store' && f !== LEFT_OUT && !others.includes(f)));
  for (const [name, { css }] of Object.entries(LOOK_PARTS)) {
    if (files.delete(`${name}.css`)) out.css.set(name, text(`${name}.css`));
    if (!css && files.delete(`${name}.html`)) out.html.set(name, text(`${name}.html`));
  }
  for (const file of files) {
    const name = file.replace(/\.\w+$/, '');
    if (known(name) && file.endsWith('.html')) throw new Error(`${id}/parts/${file}: Margin draws ${name} itself, so a look has only its rules (${name}.css)`);
    throw new Error(`${id}/parts/${file}: there's no such part. <name>.html and <name>.css, of: ${list}; and ${LEFT_OUT}`);
  }
  return out;
}
/** The rules every look shares, in their order. */
export const SHARED = ['arcadia/theme.css', 'looks/base.css', 'looks/icons.css'];
/** The window's shapes a look asks for (ui/themes/packages.ts): bars across it. */
export const shapeSheets = ({ bar, strip, foot, side, lid }: Look): string[] => [...(bar ? ['looks/bar.css'] : []), ...(strip || foot || side || lid ? ['looks/across.css'] : [])];
/** The sheets a look is made of but its own. Its window's shape lays the parts out whoever owns them. Leave out
 *  rules for shapes the window never takes, including their variables (e.g. a lid and a side dock on a taskbar). */
export function sharedSheets(own: ReadonlySet<string>, look: Look = {}): string[] {
  const keep: Keep = (part, tokens) => tokens || part === null || !own.has(part);
  const sheets = [...SHARED, ...shapeSheets(look)];
  if (!own.size) return sheets.map(themeText);
  const absent = new Map<string, string>();
  for (const key of ['title', 'bar', 'strip', 'foot', 'side', 'lid'] as const) if (!look[key]) absent.set(`look-${key}`, key);
  return sheets.map((file) => {
    const css = SHARED.includes(file) ? rulesFor(themeText(file), keep, partNames(), { notes: false }) : themeText(file);
    // With only shape names in the map, :is() keeps its other branches and :not() stays as written.
    return file === 'looks/base.css' || file === 'looks/across.css' ? rulesFor(css, (shape) => shape === null, absent, { notes: false }) : css;
  });
}
/** What a look's shape needs of its HTML, as it's put together. */
export function shapeFits(id: string, { bar, strip, foot, ...at }: Look, html: string) {
  const sidebar = [...elements(parsed(html))].find((el) => el.attrs.some(([n, v]) => n === 'class' && v.split(/\s+/).includes('margin-sidebar')));
  const inSidebar = (name: string) => sidebar?.children.some((c) => c.type === 'el' && c.attrs.some(([n, v]) => n === 'class' && v.split(/\s+/).includes(name)));
  if (bar && strip) throw new Error(`${id}: \`bar\` and \`strip\` are both the bar across the window's top: one of them (ui/themes/packages.ts)`);
  for (const name of ['strip', 'side', 'lid'] as const) if ({ strip, ...at }[name] && !inSidebar(name)) throw new Error(`${id}: \`${name}\` needs a <div class="${name}"> right in the sidebar, in ${id}/parts/sidebar.html (one to start from: node scripts/look-part.ts --shape)`);
  if (bar && at.lid) throw new Error(`${id}: \`bar\` has Back, Forward and the address across the window, \`lid\` on the page: one of them (ui/themes/packages.ts)`);
  // (A space slid in is drawn beside the one in front: in the page's place, over the column or the lid, with no box to cut it.)
  if ((at.side || at.lid) && !(sidebar && [...elements(sidebar.children)].some((el) => el.attrs.some(([n]) => n === 'data-swipe-box')))) throw new Error(`${id}: \`side\` and \`lid\` need the sidebar's list in a box of its own, <div class="list" data-swipe-box> round the space-pane (${id}/parts/sidebar.html)`);
  if (foot && !inSidebar('bar')) throw new Error(`${id}: \`foot\` lays the bottom row across the window: it keeps the class "bar", right in the sidebar (${id}/parts/bottom.html, or parts/sidebar.html if it's inside something there)`);
}

// ---- what a part does -----------------------------------------------------------------------------------------------

/** A look's written reasons for what a part of its own doesn't have: { "<part>": { "<what's missing>": "why" } }. */
export const LEFT_OUT = 'left-out.json';
/** Elements Margin finds by their class, so an owned part has them too. (Everything else it finds by its attributes.) */
export const FOUND: Readonly<Record<string, string[]>> = {
  sidebar: ['margin-sidebar', 'space-pane'], top: ['top', 'keep-open', 'nav'], address: ['address-bar', 'address', 'address-tools'],
  rows: ['scroll-jump', 'up', 'down'], bottom: ['chip-tip'], library: ['library', 'lib-main'], palette: ['palette-layer'],
  menu: ['tab-menu', 'menu-item'], settings: ['settings-page', 'settings-nav', 'settings-pane'],
};
/** Everything a part's HTML does, each said one way however it's written (a loop's own names spelled out), and where. */
export function functionsOf(html: string): Map<string, string> {
  const out = new Map<string, string>();
  const line = (at: number) => html.slice(0, at).split('\n').length;
  const walk = (nodes: Node[], scope: Record<string, string>) => {
    for (const n of nodes) {
      const full = (value: string) => value.replace(/\{\{\s*!?([\w.]+)\s*\}\}/g, (_, path) => `{{${spelled(path)}}}`);
      const spelled = (path: string) => { const [head, ...rest] = path.split('.'); return [scope[head] ?? head, ...rest].join('.'); };
      if (n.type === 'text') { for (const [, path] of n.value.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) out.set(`shows {{${spelled(path)}}}`, out.get(`shows {{${spelled(path)}}}`) ?? ''); continue; }
      const attr = (name: string) => n.attrs.find(([a]) => a === name)?.[1];
      const where = `<${n.lname}${attr('class') ? ` class="${attr('class')}"` : ''}>, line ${line(n.at)}`;
      const does = (what: string) => { if (!out.get(what)) out.set(what, where); };
      let inner = scope;
      if (n.lname === 'm-for') {
        const each = spelled(attr('each') ?? '');
        does(`lists ${each}${attr('window') !== undefined ? ' window' : ''}`);
        inner = { ...scope, [attr('as') ?? 'item']: `${each}[]` };
      } else if (n.lname === 'm-if') does(`shows {{${spelled((attr('test') ?? '').replace(/^!/, ''))}}}`);
      else if (n.lname.startsWith('m-') && n.lname !== 'm-else') does(`<${n.lname}>`);
      for (const [name, value] of n.attrs) {
        for (const [, path] of value.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) does(`shows {{${spelled(path)}}}`);
        if (/^(m-for|class|style|title|m-arg|data-motion-class)$/.test(name) || (name === 'aria-label' && !value.includes('{{')) || /^(m-for|m-if)$/.test(n.lname)) continue;
        if (name === 'm-action') does(`m-action="${value}"${attr('m-arg') ? ` m-arg="${full(attr('m-arg')!)}"` : ''}`);
        else if (/^m-(class|style):/.test(name)) continue;
        else if (/^(m-attr:)?(aria-hidden|aria-label|data-help|title|disabled|placeholder|href|src|alt|type|maxlength|rows|spellcheck|autocomplete|viewBox|data-help-kind|data-icon)$/.test(name)) continue;
        else if (/^(m-|role$|tabindex$|id$|data-)/.test(name) || /^aria-/.test(name)) does(`${name.replace(/^m-attr:/, '')}="${full(value)}"`);
      }
      // A control is said aloud and explains itself: a name of its own, and a tooltip if it has no words.
      if (attr('m-action') || attr('m-input')) {
        const says = (list: Node[]): boolean => list.some((c) => (c.type === 'text' ? /\S/.test(c.value) : c.attrs.every(([a, v]) => a !== 'aria-hidden' || v !== 'true') && says(c.children)));
        const words = says(n.children);
        const control = `${attr('m-action') ?? attr('m-input')}`;
        if (!words && !attr('aria-label') && !attr('m-attr:aria-label') && !(n.lname === 'input' || n.lname === 'textarea' || n.lname === 'select')) out.set(`!unnamed ${control}`, where);
      }
      walk(n.children, inner);
    }
  };
  walk(parsed(html), {});
  return out;
}
/** Every class in a part's HTML. */
export const classesOf = (html: string) => new Set([...elements(parsed(html))].flatMap((el) => el.attrs.filter(([n]) => n === 'class').flatMap(([, v]) => v.split(/\s+/))));

/** The states a part's rules know: what the pointer, the keys, Margin (`[m-closing]`, `.m-drag-ghost`), the window
 *  (`[data-side]`, `.creating`) and the system say. */
export function statesOf(css: string, html = ''): Set<string> {
  const bound = new Set([...`${templateParts(themeText('arcadia/theme.html')).get('window')!.split('\n', 1)[0]}${html}`.matchAll(/m-class:([\w-]+)=/g)].map((m) => `.${m[1]}`));
  const out = new Set<string>();
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, prelude] of bare.matchAll(/([^{};]+)\{/g)) {
    if (prelude.trim().startsWith('@')) { for (const [q] of prelude.matchAll(/prefers-[\w-]+/g)) out.add(q); continue; }
    for (const [s] of prelude.matchAll(/:(?:hover|active|focus|focus-visible|focus-within|disabled|checked)(?![\w-])|\[(?:m-|aria-|data-(?:side|sidebar|mode)(?![\w-]))[\w-]*|\.[\w-]+/g)) {
      if (s[0] !== '.' || s.startsWith('.m-') || bound.has(s)) out.add(s.replace(/^\[(.*)$/, '[$1]').replace(':focus-within', ':focus-visible').replace(/^:focus$/, ':focus-visible'));
    }
  }
  return out;
}

/** What the parts look `id` owns have lost of what Arcadia's do, one line each; nothing: they do it all. */
export function lostBy(id: string, own: OwnParts = ownParts(id), left?: Record<string, Record<string, string>>): string[] {
  const out: string[] = [];
  const parts = templateParts(themeText('arcadia/theme.html'));
  const more = { ...additions('looks/parts.html'), ...(existsSync(new URL(`${id}/look.html`, THEMES)) ? additions(`${id}/look.html`) : {}) };
  const reasons = left ?? (existsSync(new URL(`${id}/parts/${LEFT_OUT}`, THEMES)) ? JSON.parse(themeText(`${id}/parts/${LEFT_OUT}`)) : {});
  const used = new Set<string>();
  const lost = (part: string, what: string, more: string) => {
    if (reasons[part]?.[what]) { used.add(`${part}\0${what}`); return; }
    out.push(`${id}/parts/${part}.${more}`);
  };
  const theirs = new Map([...own.html].map(([part, html]) => [part, functionsOf(html.replace(/<!-- look: (\w+) -->/g, (_, n) => more[n] ?? ''))]));
  for (const [part, html] of own.html) {
    const arcadias = functionsOf(parts.get(part)!), have = theirs.get(part)!;
    for (const [what, where] of arcadias) {
      if (have.has(what) || what[0] === '!') continue;
      // (Moved into another part it owns, where Arcadia hasn't it, is as good.)
      if ([...theirs].some(([other, f]) => other !== part && f.has(what) && !functionsOf(parts.get(other)!).has(what))) continue;
      lost(part, what, `html has no ${what}${where ? ` (Arcadia's: ${where} of its ${part})` : ''}`);
    }
    for (const [what, where] of have) if (what.startsWith('!unnamed ') && !arcadias.has(what)) lost(part, what, `html: ${where}, does ${what.slice(9)} and has no name for VoiceOver (aria-label, or words of its own)`);
    const has = classesOf(html);
    for (const name of FOUND[part] ?? []) if (!has.has(name)) lost(part, `class="${name}"`, `html has no class="${name}": Margin finds that element by it`);
  }
  const sheets = SHARED.map(themeText).join('\n');
  const rest = existsSync(new URL(`${id}/look.css`, THEMES)) ? rulesFor(themeText(`${id}/look.css`), (p, tokens) => !tokens && p !== null && own.css.has(p)) : '';
  for (const [part, css] of own.css) {
    const [wants, has] = [statesOf(rulesFor(sheets, (p, tokens) => !tokens && p === part), own.html.get(part) ?? parts.get(part) ?? ''), statesOf(css, own.html.get(part) ?? parts.get(part) ?? '')];
    for (const state of wants) {
      // (A state its own HTML no longer has a class for.)
      if (has.has(state) || (own.html.has(part) && /^\.(?!m-)/.test(state) && !own.html.get(part)!.includes(`m-class:${state.slice(1)}=`))) continue;
      lost(part, state, `css says nothing of ${state}, which Arcadia's rules for it do`);
    }
  }
  if (rest.trim()) out.push(`${id}/look.css still has rules for a part it owns (move them into its parts/): ${rest.replace(/\/\*[\s\S]*?\*\//g, '').trim().split('\n')[0].slice(0, 160)}`);
  for (const [part, whats] of Object.entries(reasons as Record<string, Record<string, string>>)) for (const [what, why] of Object.entries(whats)) {
    if (!used.has(`${part}\0${what}`)) out.push(`${id}/parts/${LEFT_OUT}: ${part} has "${what}" after all, or no such thing: take it out`);
    else if (String(why).trim().length < 12) out.push(`${id}/parts/${LEFT_OUT}: ${part}, "${what}": say why`);
  }
  return out;
}

// ---- the window's shapes --------------------------------------------------------------------------------------------

/** Whole examples of other shapes of window (ui/themes/looks/shapes/<name>/: the parts to own and rules.css, its rules with
 *  `.shape` for the look's class), each drawn and tried by tests/theme/look-shapes.test.ts. `look`: the flags it needs. */
export const LOOK_SHAPES: Readonly<Record<string, { what: string, look: Look }>> = Object.freeze({
  taskbar: { what: 'a bar across the window\'s bottom: the Library, the spaces, the page that\'s open, +', look: { foot: true } },
  'title-bar': { what: 'a title bar: the space\'s name in the middle, the window\'s buttons at either end', look: { strip: true } },
  'menu-strip': { what: 'a row of menus across the window\'s top, the address at its end', look: { strip: true } },
  'address-low': { what: 'the sidebar\'s parts in another order: the spaces at its top, the space\'s name over the favorites, the address at its bottom', look: {} },
  rail: { what: 'the favorites in a rail at the window\'s edge, the space\'s list beside it', look: {} },
  dock: { what: 'a dock down the window\'s far edge, beyond the page: the favorites, the spaces, +, the Library', look: { side: true } },
  'dock-near': { what: 'the same dock at the window\'s near edge, beside the space\'s list', look: {} },
  panel: { what: 'a panel across the window\'s bottom: the Library, the favorites, the spaces, what plays, a clock, +', look: { foot: true } },
  lid: { what: 'a strip on the page\'s own box: Back, Forward, the title, the address, the window\'s buttons', look: { lid: true } },
  boxes: { what: 'the sidebar as separate boxes, the page a box of its own with its title on it', look: { lid: true } },
});
/** A shape's files for look `id`: the parts it owns, and its rules under the look's own class. */
export function shapeFor(id: string, shape: string): OwnParts & { rules: string } {
  if (!Object.hasOwn(LOOK_SHAPES, shape)) throw new Error(`there's no shape ${shape} (${Object.keys(LOOK_SHAPES).join(', ')})`);
  return { ...ownParts(`looks/shapes/${shape}`, new URL(`looks/shapes/${shape}/`, THEMES), ['rules.css']), rules: themeText(`looks/shapes/${shape}/rules.css`).replace(/\.shape(?![\w-])/g, `.${id}`) };
}
