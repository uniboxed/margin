// A drawing over the store's invented library. The frame has its own viewport and no bridge, actions, input
// or picture of the person's screen. Compare the same package before and after: a hover-only close button
// or an item below the fold isn't missing. A new button has no such exemption.
import { checkAction, contextFromState, type ActionContext } from '../actions.ts';
import { contrast, over, type Rgb } from '../color.ts';
import { View } from '../render.ts';
import { cssIn, type Scheme } from '../scheme-css.ts';
import { sampleState } from '../theme-store/sample.ts';
import { buildViewModel } from '../view-model.ts';
import { look, needs, overlaps, type Words } from './measure.ts';
import { FRAME, LIMIT, MARK } from './piece.ts';

export type Control = { name: string, action: string, visible: boolean, hit: boolean, size: number, outside: boolean, mismatch?: string, hiddenIcon?: boolean };
export type Reading = { controls: Control[], faults: string[], page: number[] };
// What makes a design worse without making anything in it unusable: said to the AI, which mends it. Still there after two
// tries (`easy`), or kept from before, it's worn all the same: it's their theme, and Undo is beside it.
const SMALL = /same size as its neighbors|overlap|words over words|cut off|small to hit|needs a visible icon/;
const slight = (s: string) => SMALL.test(s) || Number(/contrast ([\d.]+)/.exec(s)?.[1] ?? 0) >= 2.5;
/** The least of the window the page may be, across and down. */
export const PAGE = { width: 0.5, height: 0.5 };
export function faults(before: Reading, after: Reading, remove: string[], elapsed: number, easy = false, room = [1280, 900]) {
  const out = after.faults.filter((s) => !before.faults.includes(s));
  if (elapsed > LIMIT.ms) out.push(`Drawing took over ${LIMIT.ms} ms.`);
  const [x, y, w, h] = after.page;
  if (!after.page.length || w < room[0] * PAGE.width || h < room[1] * PAGE.height) out.push(`The page needs at least half the window each way (it has ${Math.round(w ?? 0)} × ${Math.round(h ?? 0)} of ${room.join(' × ')}).`);
  else if (x < -0.5 || y < -0.5 || x + w > room[0] + 0.5 || y + h > room[1] + 0.5) out.push('The page is outside the window.');
  const left = [...before.controls];
  for (const c of after.controls) {
    const index = left.findIndex((x) => c.action === x.action && x.name === c.name);
    const original = index < 0 ? null : left.splice(index, 1)[0];
    const what = c.name || c.action;
    if (!c.visible && remove.includes(c.action)) continue; // hidden because they asked
    if (!original && c.hiddenIcon) out.push(`${what} needs a visible icon. Use the SVG classes of its neighbors.`);
    if (!original && c.mismatch) out.push(`${what} needs the same size as its neighbors (${c.mismatch}). Use their button classes.`);
    if (!c.name && !original) out.push(`${what} has no name.`);
    if (!c.visible && original?.visible !== false) out.push(`${what} is hidden.`);
    if (!c.hit && original?.hit !== false) out.push(`${what} is covered.`);
    if (c.outside && !original?.outside) out.push(`${what} is outside the window.`);
    if (c.size < Math.min(18, original?.size ?? 18)) out.push(`${what} is too small to press (${Math.round(c.size)} px).`);
  }
  for (const c of left) if (!remove.includes(c.action)) out.push(`Missing ${c.name || c.action}.`);
  return [...new Set(out)].filter((s) => !easy || !slight(s)).slice(0, 8);
}

export function weak(w: Pick<Words, 'off' | 'size' | 'bold'>, ratio: number) {
  return ratio < needs(w) ? `contrast ${ratio.toFixed(2)} (needs ${(needs(w) + 0.02).toFixed(1)})` : '';
}

/** The color a theme's page paints round itself, over whatever is under the window: one very wide shadow. */
function surround(doc: Document, page: Element) {
  const shadow = doc.defaultView!.getComputedStyle(page).boxShadow;
  return /([a-z]+\([^()]*\)) 0px 0px 0px \d{3,}px/.exec(shadow)?.[1];
}

// The audit can take two pictures. Margin never captures the screen: composite the computed colors of the
// run and its ancestors, letting the same words over an unchanged theme keep their original ground.
function colors(doc: Document, dark: boolean, page: Element | null) {
  const round = page && surround(doc, page);
  const ctx = doc.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const colors = new Map<string, { rgb: Rgb, alpha: number }>();
  const read = (css: string) => {
    const found = colors.get(css);
    if (found) return found;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    const value = { rgb: { r: r / 255, g: g / 255, b: b / 255 }, alpha: a / 255 };
    colors.set(css, value);
    return value;
  };
  const ground = new Map<Element, Rgb>();
  const behind = (el: Element | null): Rgb => {
    if (!el) return read(dark ? '#222' : '#fff').rgb;
    const old = ground.get(el);
    if (old) return old;
    const c = read(round && el.contains(page) ? round : doc.defaultView!.getComputedStyle(el).backgroundColor);
    const value = over(c.rgb, c.alpha, behind(el.parentElement));
    ground.set(el, value);
    return value;
  };
  return (el: Element, w: Words) => {
    const bg = behind(el), fg = read(w.color);
    return contrast(bg, over(fg.rgb, fg.alpha * w.alpha, bg));
  };
}

// Only a run of like-sized buttons sets a size. A label beside an icon or a gap between groups doesn't.
function buttonSize(e: Element, r: DOMRect) {
  if (e.localName !== 'button') return;
  const prev = e.previousElementSibling, next = e.nextElementSibling;
  if (!prev?.matches('button') && !next?.matches('button')) return;
  const a = prev?.matches('button') ? prev : next?.nextElementSibling;
  const b = next?.matches('button') ? next : prev?.previousElementSibling;
  if (!a?.matches('button') || !b?.matches('button')) return;
  const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
  const alike = (p: DOMRect, q: DOMRect) => Math.abs(p.width - q.width) <= 1 && Math.abs(p.height - q.height) <= 1;
  if (x.width < 18 || x.height < 18 || x.width > x.height * 1.5 || !alike(x, y) || alike(r, x)) return;
  if (Math.abs(x.y - y.y) > 1 || r.bottom <= x.top || r.top >= x.bottom) return;
  return `${Math.round(x.width)} × ${Math.round(x.height)} px`;
}

function read(doc: Document, view: View, mode: Scheme, context: ActionContext): Reading {
  const win = doc.defaultView!, controls: Control[] = [], faults: string[] = [];
  const ratio = colors(doc, mode === 'dark', view.pageEl);
  const positioned = [...doc.querySelectorAll('svg')].filter((e) => {
    const style = win.getComputedStyle(e);
    return style.position === 'absolute' && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }).map((e) => ({ e, r: e.getBoundingClientRect() }));
  const seen = look(doc, (el, w) => {
    for (const box of w.boxes) {
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      const top = doc.elementFromPoint(x, y);
      if (top && !top.contains(el) || positioned.some(({ e, r }) => !e.contains(el) && r.left < x && r.right > x && r.top < y && r.bottom > y)) {
        faults.push(w.path + ' covered: ' + w.words.slice(0, 40));
        break;
      }
    }
    const problem = weak(w, ratio(el, w));
    if (problem) faults.push(`${w.path} “${w.words.slice(0, 40)}”: ${problem}`);
  });
  overlaps(seen.words, seen.found);
  for (const f of seen.found) faults.push(`${f.what}: ${f.path} ${f.words.slice(0, 40)} ${f.note}`);
  for (const e of doc.querySelectorAll('button,a,input,textarea,select')) {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = doc.elementFromPoint(x, y);
    const control = view.actionOf(e);
    const action = control?.name ?? view.inputs.get(e) ?? e.localName;
    if (control) {
      const checked = checkAction(action, control.arg, context);
      if (!checked.ok) faults.push(checked.reason);
    }
    const name = (e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || '').trim();
    const visible = !!r.width && !!r.height && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      && !e.closest('[aria-hidden=true],[inert]') && win.getComputedStyle(e).pointerEvents !== 'none';
    const hit = visible && !!top && e.contains(top) && (top === e || !view.actions.has(top));
    const icons = e.localName === 'button' && !e.textContent?.trim() ? [...e.querySelectorAll('svg')] : [];
    const hiddenIcon = icons.length > 0 && !icons.some((svg) => {
      const box = svg.getBoundingClientRect();
      return box.width && box.height && svg.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    });
    controls.push({ action, name, visible, hit, size: Math.min(r.width, r.height), mismatch: buttonSize(e, r), hiddenIcon,
      outside: r.left < -1 || r.right > win.innerWidth + 1 || r.top < -1 || r.bottom > win.innerHeight + 1 });
  }
  const page = view.pageEl?.getBoundingClientRect();
  if (!page?.width || !page.height) throw Error('The page has no room: ' + (page ? `it came out ${Math.round(page.width)} × ${Math.round(page.height)}. It is placed absolutely in the nearest positioned element, so leave it in the window\'s own element and set --card-left, --card-top, --card-far and --card-inset there.` : 'it is not drawn.'));
  if (!view.pageEl!.checkVisibility({ opacityProperty: true, visibilityProperty: true })) throw Error('The page is hidden.');
  for (const e of doc.querySelectorAll('[' + MARK + ']')) {
    if (e.closest('svg') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = e.getBoundingClientRect();
    const what = e.localName + (e.classList.length ? '.' + e.classList[0] : '');
    if ([...e.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.textContent ?? ''))) {
      const size = parseFloat(win.getComputedStyle(e).fontSize);
      if (size < 9 || !r.width || !r.height) faults.push(what + (size < 9 ? ` has text too small to read (${size} px).` : ' has no room for its text.'));
    }
    if (r.width && r.height && (r.left < -1 || r.right > win.innerWidth + 1 || r.top < -1 || r.bottom > win.innerHeight + 1)
      && !e.closest('[m-scroll]')) faults.push(what + ' is outside the window.');
    if (Math.min(r.right, page.right) - Math.max(r.left, page.left) > 2 && Math.min(r.bottom, page.bottom) - Math.max(r.top, page.top) > 2)
      faults.push(what + ' covers the page.');
  }
  return { controls, faults, page: [page.x, page.y, page.width, page.height] };
}

const SHOWN = { lines: 150, chars: 11000 };
/** What the sample window looks like, in words: each element of the theme's with its place, size and colors. The AI that
 *  designs it sees no picture, so this is how it knows what it changes and how its own change came out. */
function described(doc: Document, view: View) {
  const win = doc.defaultView!, out: string[] = [];
  let chars = 0;
  const n = (v: number) => Math.round(v);
  const say = (depth: number, line: string) => {
    if (out.length >= SHOWN.lines || chars > SHOWN.chars) return;
    const text = ' '.repeat(depth) + line;
    out.push(text);
    chars += text.length;
  };
  const size = (r: DOMRect) => `${n(r.x)},${n(r.y)} ${n(r.width)}×${n(r.height)}`;
  const clear = /^(?:transparent|rgba\(0, 0, 0, 0\))$/;
  const visit = (e: Element, depth: number) => {
    const name = e.localName + [...e.classList].slice(0, 3).map((c) => '.' + c).join('');
    if (e === view.pageEl) {
      const round = surround(doc, e);
      return say(depth, `THE PAGE ${size(e.getBoundingClientRect())}${round ? `, painting all round it ${round} (over the window's own background; the theme's variable for it is --ground)` : ''}`);
    }
    if (!e.hasAttribute(MARK) && !e.hasAttribute(FRAME)) return;
    const st = win.getComputedStyle(e), r = e.getBoundingClientRect();
    if (st.display === 'none' || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return say(depth, `${name} (not shown)`);
    if (e.localName === 'svg') return say(depth, `${name} ${size(r)} ${st.color}`);
    const text = [...e.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent!.trim()).join(' ').trim();
    const facts = [
      /flex|grid/.test(st.display) && st.display + (st.flexDirection === 'column' ? ' column' : ''),
      st.position === 'absolute' && 'absolute',
      parseFloat(st.gap) > 0 && `gap ${st.gap}`, /[1-9]/.test(st.padding) && `padding ${st.padding}`,
      !clear.test(st.backgroundColor) && `on ${st.backgroundColor}`, st.backgroundImage !== 'none' && 'gradient',
      /[1-9]/.test(st.borderRadius) && `radius ${st.borderRadius}`, parseFloat(st.borderTopWidth) > 0 && `border ${st.borderTopWidth} ${st.borderTopColor}`, st.boxShadow !== 'none' && 'shadow',
      text && `${st.fontSize} ${st.fontWeight} ${st.color} “${text.slice(0, 24)}”`,
    ].filter(Boolean);
    say(depth, `${name} ${size(r)}${facts.length ? ' ' + facts.join(', ') : ''}`);
    let last = '', alike = 0;
    const skipped = () => { if (alike > 2) say(depth + 1, `… ${alike - 2} more like it`); };
    for (const c of e.children) { // (Two of a list say how the others are.)
      const key = c.localName + [...c.classList].filter((x) => x !== 'active').join('.');
      if (key !== last) { skipped(); [last, alike] = [key, 0]; }
      if (++alike <= 2) visit(c, depth + 1);
    }
    skipped();
  };
  const root = view.rootElement();
  if (root) visit(root, 0);
  return out.join('\n');
}

export type Drawing = { template: DocumentFragment, css: string };
export type Paper = { doc: Document, id: string, settings: Record<string, string | number | boolean>, vars: string };
type Sidebar = 'open' | 'hidden';
/** The hidden window the samples are drawn in, for as long as `use` runs. */
function onPaper<T>(paper: Paper, use: (draw: <R>(drawing: Drawing, mode: Scheme, look: (doc: Document, view: View, context: ActionContext) => R, sidebar?: Sidebar) => R, frame: HTMLIFrameElement) => T): T {
  const { doc, id, settings, vars } = paper;
  const frame = doc.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:900px;border:none;pointer-events:none;opacity:0';
  doc.body.append(frame);
  try {
    const inner = frame.contentDocument!, win = inner.defaultView!;
    const state = sampleState(id), context = contextFromState(state);
    const model = (sidebar: Sidebar) => buildViewModel({
      state, settings,
      ui: { windowId: 1, sidebar, mode: 'windowed', focused: true, appWindow: true, windowButtons: true, sidebarDocked: true },
      platform: { app: true, features: { ask: true, spaceThemes: true, nestedTabs: true, sleepTabs: 'close' } },
    });
    const sheet = (text: string) => { const s = new win.CSSStyleSheet(); s.replaceSync(text); return s; };
    return use((drawing, mode, look, sidebar = 'open') => {
      const stop = 'html,body{width:100%;height:100%;margin:0;overflow:hidden}*,*::before,*::after{animation:none!important;transition:none!important;color-scheme:' + mode + '!important}';
      const view = new View(inner, drawing.template, { sheets: [sheet(cssIn(drawing.css, mode)), sheet(vars), sheet(stop)] });
      try {
        view.update(model(sidebar));
        if (!view.rootElement()) throw Error('Missing window.');
        return look(inner, view, context);
      } finally { view.destroy(); }
    }, frame);
  } finally { frame.remove(); }
}

export const describe = (paper: Paper, drawing: Drawing) => onPaper(paper, (draw) => draw(drawing, 'light', described));

export function tryDrawing(paper: Paper, base: Drawing, next: Drawing, remove: string[], easy = false) {
  onPaper(paper, (draw, frame) => {
    const reading = (drawing: Drawing, mode: Scheme, sidebar: Sidebar = 'open') => draw(drawing, mode, (doc, view, context) => read(doc, view, mode, context), sidebar);
    for (const mode of ['light', 'dark'] as const) {
      const before = reading(base, mode), start = performance.now();
      const after = reading(next, mode);
      const wrong = faults(before, after, remove, performance.now() - start, easy);
      if (wrong.length) throw Error(`${mode}: ${wrong.join(' ')}`);
    }
    // (With the sidebar put away, and in a small window, there's still a page.)
    for (const [what, width, sidebar] of [['With the sidebar hidden', 1280, 'hidden'], ['In a small window', 860, 'open']] as const) {
      frame.style.width = width + 'px';
      const wrong = faults({ controls: [], faults: [], page: [] }, { ...reading(next, 'light', sidebar), controls: [], faults: [] }, remove, 0, easy, [width, 900]);
      if (wrong.length) throw Error(`${what}: ${wrong.join(' ')}`);
    }
    if (!next.template.querySelector(`[${MARK}]`)) throw Error('No editable part.');
  });
}
