// An answer never becomes a package. It replaces part of a checked tree and adds rules that can match only
// that tree's editable elements. The same checks run again from the package when reading a saved change.
import { ACTIONS, BEHAVIOR_ONLY, MENUS } from '../actions.ts';
import { GUARDED_PARTS, GUARDED_SLOTS, sanitizeCss, sanitizeTemplate, type CleanElement, type CleanNode } from '../sanitize.ts';

export type Tree = { children: CleanNode[] };
export type Piece = { part: string, html?: string, css?: string, remove?: string[] };
export const LIMIT = { html: 48 * 1024, css: 24 * 1024, saved: 64 * 1024, pieces: 24, rules: 240, nodes: 1500, ms: 1200 };
export const MARK = 'data-margin-drawn', FRAME = 'data-margin-frame';
const KEEP = 'data-keep';
const attr = (e: CleanElement, k: string) => e.attrs.find(([a]) => a === k)?.[1];
const has = (e: CleanElement, c: string) => attr(e, 'class')?.split(/\s+/).includes(c);
const protectedSlots = new Set([...GUARDED_SLOTS, 'm-page', 'm-launcher', 'm-palette', 'm-window-controls']);
const fixed = (e: CleanElement) => protectedSlots.has(e.name) || (e.name === 'm-if' && attr(e, 'test') === 'palette.open')
  || ['launcher', 'palette', 'palette-row', ...GUARDED_PARTS].includes(attr(e, 'm-part') ?? '');
const bytes = (s: string) => new TextEncoder().encode(s).length;

function walk(tree: Tree, each: (e: CleanElement, parents: CleanElement[]) => void, ancestors: CleanElement[] = []) {
  for (const e of tree.children) if (e.type === 'el') {
    each(e, ancestors);
    walk(e, each, [...ancestors, e]);
  }
}

// Names of the looks' parts, found on the template after the look was put together. No title or address from
// the live window ever comes through here. The little parts can also be moved together in "window".
function parts(tree: Tree) {
  const named = new Map<string, CleanElement>();
  const give = (key: string, e: CleanElement) => { if (!named.has(key)) named.set(key, e); };
  walk(tree, (e, parents) => {
    if (fixed(e) || parents.some(fixed)) return;
    if (!parents.length) give('window', e);
    const part = attr(e, 'm-part');
    if (part) give(part, e);
    if (has(e, 'margin-sidebar')) give('sidebar', e);
    if (has(e, 'library') || has(e, 'library-panel')) give('library', e);
    if (!parents.some((p) => has(p, 'margin-sidebar'))) return;
    if (has(e, 'top')) give('top', e);
    if (has(e, 'address-bar')) give('address', e);
    if (has(e, 'space-title')) give('title', e);
    if (has(e, 'tab-viewport')) give('rows', e);
    if (attr(e, 'm-drop') === 'tabs') give('tabs', e);
    if (attr(e, 'm-action') === 'tab.activate' && attr(e, 'm-drag') === 'tab') give('tab', e);
    if (attr(e, 'm-drop') === 'favorites') give('favorites', parents.at(-1)?.name === 'm-if' ? parents.at(-1)! : e);
    if (has(e, 'mini-player')) give('player', parents.at(-1)?.name === 'm-if' ? parents.at(-1)! : e);
    if (has(e, 'bar')) give('bottom', e);
    if (has(e, 'spaces')) give('spaces', e);
  });
  return named;
}

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const voids = new Set(['input', 'hr', 'br', 'img', 'wbr']);
const opening = (e: CleanElement) => `<${e.name}${e.attrs.map(([k, v]) => ` ${k}="${escape(v)}"`).join('')}>`;

// A reference stands for the original subtree, never for text from the answer. This keeps even an entire window
// small. "window top rows" opens those groups as well, leaving the others as movable pieces.
function outline(tree: Tree, part: string) {
  const named = parts(tree), names = part.trim().split(/[,\s]+/), target = named.get(names[0]);
  if (!target || names.some((n) => !named.has(n))) throw Error(`Choose from ${[...named.keys()].join(', ')}.`);
  const held = new Map<string, CleanElement>(), classes = new Set<string>(), open = new Set<CleanElement>([target]);
  walk(target, (e, parents) => {
    if (names.some((n) => named.get(n) === e)) for (const p of [...parents, e]) open.add(p);
  });
  const keys = new Map([...named].map(([k, e]) => [e, k]));
  const write = (node: CleanNode): string => {
    if (node.type === 'text') return escape(node.value);
    const name = keys.get(node);
    const closed = name && !open.has(node) && (target === named.get('window') || target === named.get('sidebar'));
    if (fixed(node) || closed || node.name === 'svg' || (node.name === 'template' && !open.has(node))) {
      const id = name ?? `${attr(node, 'm-part') ?? node.name}-${held.size}`;
      held.set(id, node);
      return `<span ${KEEP}="${id}"></span>`;
    }
    for (const c of attr(node, 'class')?.split(/\s+/) ?? []) classes.add(c);
    return opening(node) + (voids.has(node.name) ? '' : node.children.map(write).join('') + `</${node.name}>`);
  };
  return { html: write(target), named, target, held, classes };
}

export function guide(tree: Tree, css: string, part: string, wish: string) {
  const { html, named, classes, held } = outline(tree, part);
  // The placeholders omit the SVGs, including the classes that give a toolbar icon its size and stroke.
  const icons = [...held].flatMap(([key, e]) => e.name === 'svg' && attr(e, 'class') ? [`${key}="${attr(e, 'class')}"`] : []);
  if (bytes(html) > LIMIT.html) throw Error('Choose fewer parts to open at once.');
  const vars = new Set<string>();
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    if (![...rule[1].matchAll(/\.([\w-]+)/g)].some((m) => classes.has(m[1]))) continue;
    for (const v of rule[2].match(/--[\w-]+/g) ?? []) if (vars.size < 36) vars.add(v);
  }
  const actions = Object.entries(ACTIONS).filter(([k]) => !BEHAVIOR_ONLY.has(k) && typeof ACTIONS[k as keyof typeof ACTIONS] === 'string').map(([k, v]) => v === 'none' ? k : `${k}(${v})`);
  return [
    `Parts: ${[...named.keys()].join(' ')}. Classes here: ${[...classes].join(' ')}. Variables: ${[...vars].join(' ')}.`,
    'Return draw_theme with the same part and a short name for the change. html replaces the shown element: arrange it as freely as they ask, with your own elements, classes and inline SVG. Keep data-keep spans whole and move them for layout. The page may move and change its size, down to half the window. css is a stylesheet for the template: classes, > + ~, :hover, :active, :focus-within, :first-child, :last-child, :nth-child(), :not(.x), [attributes], ::before and ::after with content:"", --variables of your own, gradients, shadows, transform, backdrop-filter and transition up to 1s (not of sizes). Use light-dark() for colors, for both to be readable. No scripts, addresses, @-rules, style attributes or keyframes.',
    'What holds the page or Settings takes background, color, border, radius, padding, gap, font and grid or flex rules only. Keep the actions with their arguments, the inputs and the lists; their names and looks are yours, and a list may be shown twice. A new button needs aria-label and m-action, m-arg for its argument, and a visible icon or words. A menu uses m-action="menu.open" and its name in m-arg.',
    'To take something away, give its action or its part in remove: that alone is enough, and it is gone with all in it. What has no action, such as a clock, is left out of html or hidden with display:none.',
    ...(icons.length ? [`SVG classes by placeholder: ${icons.join(' ')}. Use the classes shared by neighboring icons.`] : []),
    `Actions: ${actions.join(' ')}. Menus: ${MENUS.join(' ')}. Allowed to remove: ${removable(tree, wish).join(' ') || 'none'}.`,
    html,
  ].join('\n');
}

// What nobody could do without: the tabs and spaces themselves, Settings, Undo and the window's own buttons. Anything else
// has another way in (keys, a menu, the command bar) and may go, when they want something gone or a whole design. The words
// decide whether, never the model's reason, and what they want kept is kept ("hide Forward but keep Back").
const STAYS = /^(?:tab\.activate|pin\.open|favorite\.open|folder\.toggle|space\.switch|private\.show|split\.focus|settings\.open|window\..+|undo|toast\.run|notice\..+|prompt\..+|menu\.(?:run|close)|palette\.(?:run|close))$/;
const STAY_PARTS = new Set(['window', 'sidebar', 'tabs', 'rows', 'tab', 'spaces']);
const called: Record<string, string> = {
  'nav.back': 'back', 'nav.forward': 'forward', 'nav.reload': 'reload|refresh', 'nav.reloadOrStop': 'reload|refresh', 'tab.copyUrl': 'copy (?:url|address|link)',
  'tab.new': 'new tab', 'library.open': 'library', library: 'library', 'tab.pin': 'pin tab', 'folder.new': 'new folder', 'palette.open': 'address|url|search', address: 'address|url|search',
  'boost.open': 'boosts?', 'space.new': 'new space', 'themes.open': 'themes?', favorites: 'favou?rites?', player: '(?:media |mini )?player|music', title: 'title|space name', bottom: 'bottom bar', top: 'top bar|toolbar',
  'sidebar.toggle': 'sidebar button', 'tab.close': 'close buttons?', 'ask.toggle': 'ask',
};
export function allowedRemovals(wish: string) {
  const text = wish.replace(/’/g, "'");
  if (/\b(?:do not|don't|dont|never) (?:remove|hide|drop|delete|lose|take|get rid)\b/i.test(text)) return [];
  const near = (verb: string, name: string) => new RegExp('\\b(?:' + verb + ') (?:the |my |this |that |all )?(?:' + called[name] + ')\\b', 'i').test(text);
  const names = [...Object.keys(ACTIONS).filter((a) => !STAYS.test(a) && !BEHAVIOR_ONLY.has(a)), ...Object.keys(called).filter((a) => !a.includes('.'))];
  const known = names.filter((a) => Object.hasOwn(called, a)), kept = known.filter((a) => near('keep|leave', a));
  const named = known.filter((a) => near('remove|hide|drop|delete|take away|without|get rid of|no', a));
  const gone = /\b(?:remove|hide|drop|delete|lose|without|get rid of|no more|take .{0,40}(?:away|off|out)|invisible|(?:do not|don't|dont) (?:like|want|need)|display:? none|less|fewer|simpler)\b|\bvisib/i.test(text);
  const whole = /\b(?:redesign|design|theme|layout|look like|looks like|like (?:a|an|the)|style|minimal(?:ist)?|clean(?:er)?|simple|compact|bare|zen|focus|only|just|from scratch|everything|whole|entire)\b/i.test(text);
  return (named.length ? named : gone || whole ? names : []).filter((a) => !kept.includes(a));
}
/** Those that are in this template. */
function removable(tree: Tree, wish: string) {
  const here = new Set<string>([...parts(tree).keys()].filter((k) => !STAY_PARTS.has(k)));
  walk(tree, (e, parents) => { const a = attr(e, 'm-action'); if (a && !fixed(e) && !parents.some(fixed)) here.add(a); });
  return allowedRemovals(wish).filter((a) => here.has(a));
}

/** The tree without what may go: a part with all in it, or each element with that action. Nothing with the page or a guarded
 *  part in it goes, nor a list of the tabs or spaces. */
function cut(tree: Tree, remove: string[]) {
  if (!remove.length) return tree;
  const named = parts(tree), goes = new Set<CleanElement>();
  const essential = (e: CleanElement) => { let holds = fixed(e); walk(e, (x) => { holds ||= fixed(x) || ['space.switch', 'settings.open', 'undo'].includes(attr(x, 'm-action') ?? '') || /^window\./.test(attr(x, 'm-action') ?? '') || x === named.get('tabs') || x === named.get('spaces'); }); return holds; };
  for (const name of remove) {
    if (name.includes('.')) { walk(tree, (e, parents) => { if (attr(e, 'm-action') === name && !fixed(e) && !parents.some(fixed)) goes.add(e); }); continue; }
    const part = named.get(name);
    if (!part) continue;
    if (STAY_PARTS.has(name) || essential(part)) throw Error(`${name} holds something that must stay. Leave out the rest of it in html instead.`);
    goes.add(part);
  }
  const without = (n: CleanNode): CleanNode => n.type === 'text' ? n : { ...n, children: n.children.filter((c) => c.type === 'text' || !goes.has(c)).map(without) };
  return { children: tree.children.filter((c) => c.type === 'text' || !goes.has(c)).map(without) };
}

const words = (e: CleanElement): string => e.children.map((c) => c.type === 'text' ? c.value : words(c)).join('').trim();
function contract(tree: Tree) {
  const controls = new Map<string, { kind: 'control' | 'list' | 'other', action: string, labels: number, count: number }>();
  const locks: string[] = [];
  const keep = (kind: 'control' | 'list' | 'other', fields: unknown[], action = '', label = '') => {
    const key = JSON.stringify(fields);
    const entry = controls.get(key);
    if (entry) { entry.count++; if (label.trim()) entry.labels++; }
    else controls.set(key, { kind, action, labels: label.trim() ? 1 : 0, count: 1 });
  };
  walk(tree, (e, parents) => {
    if (parents.some(fixed)) return;
    if (fixed(e)) { locks.push(parents.map(opening).join('') + JSON.stringify(e)); return; }
    const scope = parents.filter((p) => ['m-for', 'm-if', 'm-else', 'template'].includes(p.name)).map(opening);
    // A hidden ancestor or a different binding can lose a control in a state the sample doesn't exercise.
    const gates = [...parents, e].flatMap((p) => p.attrs.filter(([k]) => /^(?:m-attr:)?(?:hidden|disabled|aria-hidden|aria-disabled|tabindex)$/.test(k)));
    if (gates.length && (attr(e, 'm-action') || attr(e, 'm-input'))) keep('other', ['availability', scope, gates, attr(e, 'm-action'), attr(e, 'm-input')]);
    const action = attr(e, 'm-action'), input = attr(e, 'm-input');
    if (action || input || e.name === 'button') {
      const label = attr(e, 'aria-label') ?? attr(e, 'm-attr:aria-label') ?? attr(e, 'aria-labelledby') ?? attr(e, 'title') ?? '';
      const says = label || (e.children.length ? words(e) : '');
      keep('control', [action, input, attr(e, 'm-arg'), scope, gates], action, says);
    }
    if (e.name === 'm-for' || e.name === 'template') keep('list', [scope, opening(e)]);
    for (const [k, v] of e.attrs) {
      if (['m-scroll', 'm-fit', 'm-swipe', 'm-drop', 'm-drag', 'm-peek'].includes(k) || k.startsWith('m-style:')) keep('other', [scope, k, v]);
    }
  });
  return { controls, locks };
}

function replace(tree: Tree, piece: Piece) {
  const remove = piece.remove ?? [];
  if (!piece.html) return cut(tree, remove);
  const { target, held } = outline(tree, piece.part);
  const parsed = sanitizeTemplate(`<div><m-page></m-page>${piece.html}</div>`);
  const issue = parsed.removed[0];
  if (issue) throw Error(`${issue.name}: ${issue.reason}`);
  if (!parsed.tree || parsed.errors.length) throw Error(parsed.errors[0] ?? 'Invalid HTML.');
  if (parsed.stats.nodes > LIMIT.nodes) throw Error('Too many elements.');
  const wrap = parsed.tree.children[0] as CleanElement;
  const body = wrap.children.filter((n) => n.type !== 'text' || n.value.trim()).slice(1);
  if (body.length !== 1 || body[0].type !== 'el') throw Error('Return one whole element.');
  const fragment: Tree = { children: body };
  walk(fragment, (e) => {
    if (fixed(e) || [MARK, FRAME].some((m) => attr(e, m) !== undefined || attr(e, `m-attr:${m}`) !== undefined)) throw Error(`Protected part: ${e.name}.`);
    if (e.attrs.some(([k, v]) => ['style', 'src', 'href', 'filter', 'mask'].includes(k) || /url\s*\(/i.test(v)) || (e.ns === 'svg' && /^(filter|fe|pattern|mask|use)/i.test(e.name))) throw Error(`Unsafe drawing or inline style on ${e.name}.`);
    const action = attr(e, 'm-action'), arg = attr(e, 'm-arg');
    if (action) {
      const kind = ACTIONS[action as keyof typeof ACTIONS];
      if (typeof kind !== 'string' || BEHAVIOR_ONLY.has(action) || (kind === 'none' ? arg !== undefined : !kind.startsWith('optional-') && !arg)
        || (kind === 'menu' && !MENUS.includes(arg!))) throw Error(`Check the argument of ${action}.`);
    }
  });
  const restore = (n: CleanNode): CleanNode => {
    if (n.type === 'text') return n;
    const key = attr(n, KEEP);
    if (key == null) return { ...n, children: n.children.map(restore) };
    const saved = held.get(key);
    if (!saved || n.name !== 'span' || n.children.length || n.attrs.length !== 1) throw Error(`Invalid saved part: ${key}.`);
    held.delete(key);
    return saved;
  };
  const replacement = restore(body[0]);
  const substitute = (n: CleanNode): CleanNode => n === target ? replacement : n.type === 'text' ? n : { ...n, children: n.children.map(substitute) };
  const next = cut({ children: tree.children.map(substitute) }, remove);
  const a = contract(cut(tree, remove)), b = contract(next);
  if (JSON.stringify(a.locks) !== JSON.stringify(b.locks)) throw Error('Leave the page, Settings and protected parts in place.');
  for (const [key, old] of a.controls) {
    const fresh = b.controls.get(key);
    if ((fresh?.count ?? 0) < old.count) throw Error('Missing action, input, list or label: ' + key.slice(0, 120) + '. Keep it, or give its action or part in remove if it may go.');
    if (fresh!.labels < old.labels) throw Error('Needs its aria-label: ' + (old.action || key.slice(0, 80)) + '.');
    fresh!.count -= old.count;
  }
  const own = new Set<string>();
  walk(tree, (e) => { for (const [k, v] of e.attrs) if (k.startsWith('m-style:')) own.add(k + '=' + v); });
  for (const [key, { kind, action, labels, count }] of b.controls) {
    if (count < 1 || kind === 'list') continue; // (a list shown twice)
    if (kind === 'other') { // (the size or color a list shown twice gives its rows: the same one as before, no other)
      const [, name, value] = JSON.parse(key);
      if (!String(name).startsWith('m-style:') || !own.has(name + '=' + value)) throw Error('Only once, where it was: ' + key.slice(0, 120) + '.');
      continue;
    }
    if (!Object.hasOwn(ACTIONS, action) || !labels) throw Error('New control needs an action and a name: ' + action + '.');
  }
  return next;
}

// One rule at a time. Every selector and declaration is written anew after sanitizing: no nesting, @-rule, network,
// keyframes or expensive selector gets into the extra layer. What holds the page or a guarded part (FRAME) takes only what can't hide it.
const property = /^(?:color|background(?:-(?:color|image|size|position|repeat|clip|origin))?|border(?:-[a-z-]+)?|box-shadow|text-shadow|outline(?:-[a-z-]+)?|font(?:-family|-size|-style|-weight|-variant-numeric)?|text-(?:align|decoration|transform|overflow|indent|wrap)|line-height|fill|stroke(?:-(?:width|linecap|linejoin|dasharray))?|opacity|transform(?:-origin)?|translate|rotate|scale|transition|backdrop-filter|cursor|z-index|content|display|visibility|position|inset|top|right|bottom|left|aspect-ratio|vertical-align|align-(?:items|self|content)|justify-(?:content|items|self)|place-(?:items|content|self)|flex(?:-direction|-wrap|-grow|-shrink|-basis|-flow)?|order|gap|(?:column|row)-gap|grid(?:-(?:template(?:-columns|-rows|-areas)?|column|row|area|auto-(?:flow|columns|rows)))?|(?:min-|max-)?(?:width|height)|box-sizing|(?:margin|padding)(?:-\w+){0,2}|overflow(?:-x|-y)?|white-space|object-fit|--(?!m-|own-)[a-z][\w-]{0,40})$/;
const framed = /^(?:color|background(?:-(?:color|image|size|position|repeat))?|border(?:-[a-z-]+)?|box-shadow|font(?:-family|-size|-style|-weight)?|line-height|padding(?:-\w+){0,2}|gap|(?:column|row)-gap|align-items|justify-content|flex-(?:direction|wrap)|flex|order|grid(?:-(?:template(?:-columns|-rows|-areas)?|column|row|area|auto-(?:flow|columns|rows)))?|margin(?:-\w+){0,2}|(?:min-|max-)?(?:width|height))$/;
const NTH = String.raw`:(?:hover|active|focus-visible|focus-within|disabled|enabled|empty|first-child|last-child|only-child|nth-(?:last-)?child\([\dn+ -]{1,12}\)|not\((?:\.[\w-]+|\[[\w-]+(?:=["']?[\w -]*["']?)?\]|:(?:hover|first-child|last-child|empty))\))`;
const COMPOUND = String.raw`(?=[\w.*:\[])(?:[a-zA-Z][\w-]*|\*)?(?:\.[\w-]+|\[[\w-]+(?:[~^$*]?=["']?[\w -]*["']?)?\]|${NTH})*`;
const SELECTOR = new RegExp(`^${COMPOUND}(?:\\s*[ >+~]\\s*${COMPOUND}){0,6}(::before|::after)?$`);
const TRANSITION = /^(?:none|(?:opacity|transform|translate|rotate|scale|color|background-color|background|border-color|box-shadow|fill|stroke)(?: \.?\d[\d.]*m?s| ease(?:-in|-out|-in-out)?| linear| cubic-bezier\([\d., -]+\)){1,4})$/;

function unsafe(k: string, v: string) {
  if (!property.test(k) || !v || /[^\w#%., ()+\-*/"']|\/\*/.test(v)) return true;
  if (/\b(?:url|image|image-set|cross-fade|element|attr|env|paint|src|expression)\s*\(/i.test(v)) return true;
  if (/["']/.test(v) && !/^(?:content|font|font-family|grid-template-areas|grid-template)$/.test(k)) return true;
  if (/\d{5}|\de[+-]?\d/i.test(v.replace(/#[\da-f]+/gi, ''))) return true;
  switch (k) {
    case 'content': return !/^(?:none|""|'')$/.test(v);
    case 'visibility': return v !== 'hidden' && v !== 'visible';
    case 'display': return !/^(?:(?:inline-)?(?:flex|grid|block)|inline|none)$/.test(v);
    case 'position': return !['static', 'relative', 'absolute'].includes(v);
    case 'z-index': return !/^-?\d{1,2}$/.test(v);
    case 'transition': return !v.split(/,(?![^(]*\))/).every((one) => TRANSITION.test(one.trim()) && (one.match(/[\d.]+m?s/g) ?? []).every((t) => parseFloat(t) * (t.endsWith('ms') ? 1 : 1000) <= 1000));
    case 'backdrop-filter': return !/^(?:none|(?:blur\(\d{1,2}px\)|saturate\([\d.%]+\)|brightness\([\d.%]+\)| )+)$/.test(v);
    case 'box-shadow': case 'text-shadow': return /\d{3}px/.test(v) || v.split(/,(?![^(]*\))/).length > 6;
  }
  return false;
}

export function ownCss(source: string) {
  if (!source.trim()) return '';
  if (bytes(source) > LIMIT.css) throw Error(`CSS exceeds ${LIMIT.css} bytes.`);
  const sheet = sanitizeCss(source.replace(/\s*!\s*important\b/gi, '')); // (each rule here has it already)
  const issue = sheet.removed[0];
  if (issue) throw Error(`${issue.name}: ${issue.reason}`);
  if (sheet.errors.length) throw Error(sheet.errors[0]);
  if (sheet.stats.rules > LIMIT.rules || /[@\\!<]/.test(sheet.css)) throw Error('Use plain rules, without @-rules, requests or escapes.');
  let out = '', moving = '', end = 0;
  for (const m of sheet.css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m.index !== end) throw Error('Nested CSS is not allowed.');
    end += m[0].length;
    const selectors = m[1].split(/,(?![^(\[]*[)\]])/).map((s) => s.trim()).map((s) => {
      const fits = s.length <= 200 && SELECTOR.exec(s);
      if (!fits) throw Error(`Use a simpler selector instead of ${s.slice(0, 80)}.`);
      const drawn = fits[1] ?? '';
      // (The pointer over a hosted window is said by an attribute, not by :hover.)
      const at = s.slice(0, s.length - drawn.length).replace(/(?<!not\():hover/g, ':is(:hover,[m-hover])');
      return { on: (mark: string) => `${at}[${mark}]${drawn}`, drawn: !!drawn };
    });
    const free: string[] = [], frame: string[] = [], moves: string[] = [];
    for (const rule of m[2].split(';').filter((d) => d.trim())) {
      const colon = rule.indexOf(':'), k = rule.slice(0, colon).trim(), v = rule.slice(colon + 1).trim();
      if (unsafe(k, v)) throw Error(`Unsafe or slow style: ${rule.trim().slice(0, 160)}.`);
      const line = `${k}:${v}!important`;
      if (k === 'transition') { moves.push(line); continue; }
      free.push(line);
      if (framed.test(k)) frame.push(line);
    }
    const list = (mark: string) => selectors.map((s) => s.on(mark)).join(',');
    if (free.length) out += `${list(MARK)}{${free.join(';')}}`;
    const drawn = selectors.filter((s) => s.drawn); // (never in the pointer's way)
    if (drawn.length) out += `${drawn.map((s) => s.on(MARK)).join(',')}{pointer-events:none!important}`;
    const whole = selectors.filter((s) => !s.drawn);
    if (frame.length && whole.length) out += `${whole.map((s) => s.on(FRAME)).join(',')}{${frame.join(';')}}`;
    if (moves.length) moving += `${list(MARK)}{${moves.join(';')}}`;
  }
  if (!(out || moving) || end !== sheet.css.length) throw Error('Return complete CSS rules.');
  return `@layer margin-drawing{${out}${moving && `@media(prefers-reduced-motion:no-preference){${moving}}`}}`;
}

export function change(tree: Tree, piece: Piece, wish: string) {
  if (!piece || typeof piece.part !== 'string' || piece.part.length > 120 || !(piece.css || piece.html || piece.remove?.length)
    || (piece.html != null && (typeof piece.html !== 'string' || bytes(piece.html) > LIMIT.html))
    || (piece.css != null && typeof piece.css !== 'string')) throw Error('Missing or oversized theme change.');
  const allowed = allowedRemovals(wish ?? '');
  if (piece.remove && !Array.isArray(piece.remove)) throw Error('Give remove as a list.');
  const stays = piece.remove?.find((a) => typeof a !== 'string' || !allowed.includes(a));
  if (stays !== undefined) throw Error(`${String(stays).slice(0, 60)} must stay: ${allowed.length ? 'nobody could do without it, or they want it kept' : 'they asked for nothing to go'}.`);
  return { tree: replace(tree, piece), css: ownCss(piece.css ?? '') };
}

/** Only actual template elements take rules. No page, guarded slot nor anything drawn by the runtime (including the Ask
 *  panel and Undo) carries a mark; what holds one of those has the other mark, for the few rules that can't hide it. */
export function marked(tree: Tree): Tree {
  const mark = (n: CleanNode): CleanNode => {
    if (n.type === 'text' || fixed(n)) return n;
    const children = n.children.map(mark);
    const protects = children.some((e) => e.type === 'el' && attr(e, MARK) === undefined);
    return { ...n, children, attrs: [...n.attrs, [protects ? FRAME : MARK, '']] };
  };
  return { children: tree.children.map(mark) };
}
