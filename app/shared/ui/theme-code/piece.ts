// An answer never becomes a package. It replaces part of a checked tree and adds rules that can match only
// that tree's editable elements. The same checks run again from the package when reading a saved change.
import { ACTIONS, BEHAVIOR_ONLY, MENUS } from '../actions.ts';
import { GUARDED_PARTS, GUARDED_SLOTS, sanitizeCss, sanitizeTemplate, type CleanElement, type CleanNode } from '../sanitize.ts';

export type Tree = { children: CleanNode[] };
export type Piece = { part: string, html?: string, css?: string, remove?: string[] };
export const LIMIT = { html: 48 * 1024, css: 8192, saved: 64 * 1024, pieces: 12, rules: 64, nodes: 900, ms: 1200 };
export const MARK = 'data-margin-drawn';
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
    'Return draw_theme with the same part and a short name for the change. html replaces the shown element. Keep data-keep spans whole, move them for layout. css adds simple class rules. Use light-dark() for colors. No scripts, requests, style attributes, animation. To take something away, hide its class with display:none, or visibility:hidden where the others would move into its place. Quicker than writing the part again. If buttons go with it, give their actions in remove.',
    'Keep actions, arguments, inputs, lists and labels. New buttons need aria-label and m-action, m-arg for its argument. Use the same classes and size as the buttons beside them, including the icon class. Let their existing CSS handle narrow windows. A menu uses m-action="menu.open" and its name in m-arg.',
    ...(icons.length ? [`SVG classes by placeholder: ${icons.join(' ')}. Use the classes shared by neighboring icons.`] : []),
    `Actions: ${actions.join(' ')}. Menus: ${MENUS.join(' ')}. Allowed to remove (give in remove): ${allowedRemovals(wish).join(' ') || 'none'}.`,
    html,
  ].join('\n');
}

// Only commands with another way in (keys, a menu or the command bar). The permission comes from the person's words,
// never the model's reason: the ones they name beside the verb ("hide Forward but keep Back"), or any of these when they
// want something gone that has no name here ("remove that thing on the left"), which the model finds in the template.
const otherWays: Record<string, string> = {
  'nav.back': 'back', 'nav.forward': 'forward', 'nav.reload': 'reload|refresh', 'nav.reloadOrStop': 'reload|refresh', 'tab.copyUrl': 'copy (?:url|address|link)',
  'tab.new': 'new tab', 'library.open': 'library', 'tab.pin': 'pin tab', 'folder.new': 'new folder', 'palette.open': 'address|url|search', 'boost.open': 'boosts?', 'space.new': 'new space',
  'themes.open': 'themes?',
};
export function allowedRemovals(wish: string) {
  const text = wish.replace(/’/g, "'");
  if (/\b(?:do not|don't|dont|never) (?:remove|hide|drop|delete|lose|take|get rid)\b/i.test(text)) return [];
  const near = (verb: string, action: string) => new RegExp('\\b(?:' + verb + ') (?:the |my |this |that )?(?:' + otherWays[action] + ')\\b', 'i').test(text);
  const all = Object.keys(otherWays), named = all.filter((a) => near('remove|hide|drop|delete|take away|without|get rid of', a));
  const kept = all.filter((a) => near('keep|leave', a));
  if (!named.length && /\b(?:remove|hide|drop|delete|lose|without|get rid of|take .{0,40}(?:away|off|out)|invisible|(?:do not|don't|dont) (?:like|want|need)|display:? none)\b|\bvisib/i.test(text)) named.push(...all);
  return named.filter((a) => !kept.includes(a));
}

function contract(tree: Tree) {
  const controls = new Map<string, { action: string, label: string, count: number }>();
  const locks: string[] = [];
  const keep = (fields: unknown[], action = '', label = '') => {
    const key = JSON.stringify(fields);
    const entry = controls.get(key);
    if (entry) entry.count++;
    else controls.set(key, { action, label, count: 1 });
  };
  walk(tree, (e, parents) => {
    if (parents.some(fixed)) return;
    if (fixed(e)) { locks.push(parents.map(opening).join('') + JSON.stringify(e)); return; }
    const scope = parents.filter((p) => ['m-for', 'm-if', 'm-else', 'template'].includes(p.name)).map(opening);
    // A hidden ancestor or a different binding can lose a control in a state the sample doesn't exercise.
    const gates = [...parents, e].flatMap((p) => p.attrs.filter(([k]) => /^(?:m-attr:)?(?:hidden|disabled|aria-hidden|aria-disabled|tabindex)$/.test(k)));
    if (gates.length && (attr(e, 'm-action') || attr(e, 'm-input'))) keep(['availability', scope, gates, attr(e, 'm-action'), attr(e, 'm-input')]);
    const action = attr(e, 'm-action'), input = attr(e, 'm-input');
    if (action || input || e.name === 'button') {
      const label = attr(e, 'aria-label') ?? attr(e, 'm-attr:aria-label') ?? attr(e, 'aria-labelledby') ?? attr(e, 'title') ?? '';
      keep([e.name, action, input, attr(e, 'm-arg'), scope, label, gates], action, label);
    }
    if (e.name === 'm-for' || e.name === 'template') keep([scope, opening(e)]);
    for (const [k, v] of e.attrs) {
      if (['m-scroll', 'm-fit', 'm-swipe', 'm-drop', 'm-drag', 'm-peek'].includes(k) || k.startsWith('m-style:')) keep([scope, k, v]);
    }
  });
  return { controls, locks };
}

function replace(tree: Tree, piece: Piece) {
  const { target, held } = outline(tree, piece.part);
  if (!piece.html) return tree;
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
    if (fixed(e) || attr(e, MARK) !== undefined || attr(e, `m-attr:${MARK}`) !== undefined) throw Error(`Protected part: ${e.name}.`);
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
  const next = { children: tree.children.map(substitute) };
  const a = contract(tree), b = contract(next);
  if (JSON.stringify(a.locks) !== JSON.stringify(b.locks)) throw Error('Leave the page, Settings and protected parts in place.');
  const removed = new Set<string>();
  for (const [key, old] of a.controls) {
    const fresh = b.controls.get(key);
    if ((fresh?.count ?? 0) < old.count) {
      if (!old.action || !piece.remove?.includes(old.action)) throw Error('Missing action, input, list or label: ' + key.slice(0, 120) + '.');
      removed.add(old.action);
    }
    if (fresh) fresh.count -= old.count;
  }
  // (Hidden by a rule instead: the trial sees which are gone, and that they were given here.)
  if (!piece.css) for (const action of piece.remove ?? []) if (!removed.has(action)) throw Error('Nothing removed: ' + action + '.');
  for (const { action, label, count } of b.controls.values()) {
    if (count > 0 && (!Object.hasOwn(ACTIONS, action) || !label.trim())) throw Error('New control needs an action and a name: ' + action + '.');
  }
  return next;
}

// One flat rule at a time. Rebuild every selector and declaration after sanitizing: no nesting, late @-rule,
// generated text, animation, network, per-row variable, or expensive selector can get into the extra layer.
const property = /^(?:color|background(?:-color)?|border(?:-[a-z-]+)?|box-shadow|outline(?:-[a-z-]+)?|font(?:-family|-size|-style|-weight)?|text-align|text-decoration|line-height|fill|stroke(?:-width)?|display|visibility|position|inset|top|right|bottom|left|align-(?:items|self|content)|justify-(?:content|items|self)|flex(?:-direction|-wrap|-grow|-shrink|-basis)?|order|gap|(?:column|row)-gap|grid-(?:template-columns|template-rows|column|row|auto-flow)|(?:min-|max-)?(?:width|height)|box-sizing|(?:margin|padding)(?:-\w+)?|overflow(?:-x|-y)?|white-space|text-overflow|object-fit)$/;
export function ownCss(source: string) {
  if (!source.trim()) return '';
  if (bytes(source) > LIMIT.css) throw Error('CSS exceeds 8192 bytes.');
  const sheet = sanitizeCss(source.replace(/\s*!\s*important\b/gi, '')); // (each rule here has it already)
  const issue = sheet.removed[0];
  if (issue) throw Error(`${issue.name}: ${issue.reason}`);
  if (sheet.errors.length) throw Error(sheet.errors[0]);
  if (sheet.stats.rules > LIMIT.rules || /[@\\!"'/*]|url\s*\(|image\s*\(|image-set\s*\(|repeat\(|attr\s*\(/i.test(sheet.css)) throw Error('Use simple rules without images, requests or generated content.');
  let out = '', end = 0;
  for (const m of sheet.css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m.index !== end) throw Error('Nested CSS is not allowed.');
    end += m[0].length;
    const selectors = m[1].split(',').map((s) => {
      if (!/^[a-zA-Z_.][\w. >-]{0,120}$/.test(s.trim()) || s.trim().endsWith('>')) throw Error(`Use a class selector instead of ${s}.`);
      return `${s.trim()}[${MARK}]`;
    });
    const rules = m[2].split(';').filter(Boolean).map((rule) => {
      const colon = rule.indexOf(':'), k = rule.slice(0, colon).trim(), v = rule.slice(colon + 1).trim();
      if (!property.test(k) || !v || /[^\w#%., ()+-]/.test(v) || k === 'visibility' && v !== 'hidden' || k === 'display' && !/^(?:inline-)?(?:flex|grid|block|inline)$|^none$/.test(v)
        || k === 'position' && !['static', 'relative', 'absolute'].includes(v) || /\d{5}|\de[+-]?\d/i.test(v.replace(/#[\da-f]+/gi, ''))
        || (k === 'box-shadow' && (!v.startsWith('inset ') || /\d{3}/.test(v)))) throw Error(`Unsafe or slow style: ${rule}.`);
      return `${k}:${v}!important`;
    });
    out += `${selectors.join(',')}{${rules.join(';')}}`;
  }
  if (!out || end !== sheet.css.length) throw Error('Return complete CSS rules.');
  return `@layer margin-drawing{${out}}`;
}

export function change(tree: Tree, piece: Piece, wish: string) {
  if (!piece || typeof piece.part !== 'string' || piece.part.length > 120 || !(piece.css || piece.html)
    || (piece.html != null && (typeof piece.html !== 'string' || bytes(piece.html) > LIMIT.html))
    || (piece.css != null && typeof piece.css !== 'string')) throw Error('Missing or oversized theme change.');
  const allowed = allowedRemovals(wish ?? '');
  if (piece.remove && (!Array.isArray(piece.remove) || piece.remove.some((a) => !allowed.includes(a)))) throw Error('That control must stay.');
  return { tree: replace(tree, piece), css: ownCss(piece.css ?? '') };
}

/** Only actual template elements take rules. No page, guarded slot or ancestor of one, nor anything drawn
 *  by the runtime (including the Ask panel and Undo), carries the mark. */
export function marked(tree: Tree): Tree {
  const mark = (n: CleanNode): CleanNode => {
    if (n.type === 'text' || fixed(n)) return n;
    const children = n.children.map(mark);
    const protects = children.some((e) => e.type === 'el' && attr(e, MARK) === undefined);
    return { ...n, children, attrs: protects ? n.attrs : [...n.attrs, [MARK, '']] };
  };
  return { children: tree.children.map(mark) };
}
