import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as gestures from '../extension/shared/gestures.ts';

const { installGestureGuard } = gestures;

// The fakes below stand in for a window, its elements and events: each has what the code reads, so each is handed
// over as the real thing with a cast (`as unknown as Win`, `Element`, `WheelEvent`, `Document`).
type Win = Window & typeof globalThis;
type Listener = { fn: (event: object) => void, options: unknown };
// A fake element: `overflow` is its style (withStyles' getComputedStyle reads it).
type FakeEl = Element & { overflow: string };

// A stand-in window: records listeners; pinch events are plain objects.
function fakeWindow({ zoom = 1 } = {}) {
  const listeners: Record<string, Listener> = {};
  return {
    document: {},
    visualViewport: { scale: zoom },
    addEventListener: (type: string, fn: (event: object) => void, options: unknown) => { listeners[type] = { fn, options }; },
    listeners,
  };
}
// Fired at a guard: the first event of a pinch going `scale`. Whether it was cancelled.
const start = (win: ReturnType<typeof fakeWindow>, scale: number, path: unknown[] = []) => {
  const event = { scale, clientX: 10, clientY: 20, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, composedPath: () => path };
  win.listeners.gesturestart.fn(event);
  return event.defaultPrevented;
};
const withScale = (scale: number, fn: () => void) => {
  const before = globalThis.visualViewport;
  globalThis.visualViewport = { scale } as VisualViewport; // its scale only
  try { return fn(); } finally { globalThis.visualViewport = before; }
};

test('pinch, on a page: only what would open Safari\'s overview is cancelled (the first event, inward, at normal scale)', () => withScale(1, () => {
  const win = fakeWindow();
  let settings: { blockGestures: boolean } | null = { blockGestures: true };
  installGestureGuard({ getSettings: () => settings, pinch: () => 'native', win: win as unknown as Win });
  assert.deepEqual(win.listeners.gesturestart.options, { capture: true, passive: false });
  assert.equal(start(win, 0.98), true, 'inward at normal scale');
  assert.equal(start(win, 1.02), false, 'outward: Safari\'s');
  assert.equal(start(win, 1), false, 'no movement yet: Safari tests < 0 too');
  // (withScale's stand-in: its scale is the test's to set.)
  (visualViewport as { scale: number }).scale = 1.4;
  assert.equal(start(win, 0.98), false, 'magnified: Safari\'s, both ways');
  (visualViewport as { scale: number }).scale = 1.004;
  assert.equal(start(win, 0.98), false, 'any magnification: as Safari tests it');
  (visualViewport as { scale: number }).scale = 1;
  settings = { blockGestures: false };
  assert.equal(start(win, 0.98), false, 'setting off: all Safari\'s');
  settings = null;
  assert.equal(start(win, 0.98), true, 'before settings load: on (the default)');
  assert.deepEqual(Object.keys(win.listeners).filter((t) => t.startsWith('gesture')), ['gesturestart'], 'only the first event is looked at: Margin has no pinch of its own (removed 2026-11-07)');
}));

test('pinch, elsewhere: none on the new-tab page or in full screen (block); a page with a box is Safari\'s like any (Margin\'s own pinch was removed)', () => withScale(1, () => {
  const blocked = fakeWindow();
  installGestureGuard({ getSettings: () => ({}), win: blocked as unknown as Win });
  assert.equal(start(blocked, 1.02), true, 'blocked by default, outward too');
  assert.equal(start(blocked, 0.98), true, 'and inward');
  (visualViewport as { scale: number }).scale = 2; // withScale's stand-in
  assert.equal(start(blocked, 1.1), false, 'magnified by Safari (smart zoom): its pinch, read from the top window');
}));

test('wheel: a pinch reported as ⌃+wheel is left alone (cancelling it would count as handling the pinch); vertical is the page\'s', () => {
  const win = fakeWindow();
  installGestureGuard({ getSettings: () => ({ blockGestures: true }), win: win as unknown as Win });
  const wheel = (e: { ctrlKey?: boolean, deltaY: number }) => {
    let prevented = false;
    win.listeners.wheel.fn({ deltaX: 0, cancelable: true, ...e, preventDefault: () => { prevented = true; }, stopPropagation() {}, composedPath: () => [] });
    return prevented;
  };
  assert.equal(wheel({ ctrlKey: true, deltaY: 10 }), false);
  assert.equal(wheel({ deltaY: 77 }), false, 'no wheel is taken for a pan of Margin\'s own (none since its pinch went)');
  assert.equal(wheel({ deltaY: 5 }), false);
});

test('wheel: vertical and non-cancelable events are never touched', () => {
  const win = fakeWindow();
  installGestureGuard({ getSettings: () => ({ blockGestures: true }), win: win as unknown as Win });
  for (const e of [{ deltaX: 0, deltaY: 50, cancelable: true }, { deltaX: -50, deltaY: 0, cancelable: false }, { deltaX: 0, deltaY: 50, ctrlKey: true, cancelable: false }]) {
    let prevented = false;
    win.listeners.wheel.fn({ ...e, preventDefault: () => { prevented = true; }, composedPath: () => [] });
    assert.equal(prevented, false, JSON.stringify(e));
  }
});

// A node that throws if its sizes are read: canScroll must not ask them
// of an event that doesn't move that way, or of what doesn't scroll by style.
const untouchable = (overflow = 'visible') => new Proxy({ nodeType: 1, overflow }, {
  get(target, key) {
    if (/^(scroll|client)(Width|Height)$|^scroll(Left|Top)$/.test(String(key))) throw new Error(`read ${String(key)}`);
    return target[key as keyof typeof target];
  },
}) as unknown as FakeEl;
const withStyles = (fn: () => void) => {
  const before = globalThis.getComputedStyle;
  // Only what the code reads of a style.
  globalThis.getComputedStyle = ((node: FakeEl) => ({ overflowX: node.overflow, overflowY: node.overflow, direction: 'ltr' })) as unknown as typeof getComputedStyle;
  try { return fn(); } finally { globalThis.getComputedStyle = before; }
};

test('wheel: what can scroll is asked cheaply first (no sizes read for no movement, or for what doesn\'t scroll by its style)', () => withStyles(() => {
  const { canScroll, canSwipe } = gestures;
  assert.equal(canScroll(untouchable('auto'), 'x', 0, null), false, 'no movement that way');
  assert.equal(canScroll(untouchable('visible'), 'x', -20, null), false, 'overflow visible');
  assert.equal(canScroll(untouchable('hidden'), 'y', 20, null), false, 'overflow hidden');
  const page = { nodeType: 1, overflow: 'visible', scrollWidth: 2000, clientWidth: 1000, scrollLeft: 500 } as FakeEl;
  assert.equal(canScroll(page, 'x', -20, page), true, 'the page scrolls with overflow visible');
  assert.equal(canScroll({ ...page, overflow: 'hidden' } as FakeEl, 'x', -20, page), false);
  const list = { nodeType: 1, overflow: 'auto', scrollWidth: 300, clientWidth: 200, scrollLeft: 0 } as FakeEl;
  assert.equal(canScroll(list, 'x', -20, null), false, 'at its start, going back');
  assert.equal(canScroll(list, 'x', 20, null), true);
  const doc = { scrollingElement: untouchable('visible') } as unknown as Document;
  const vertical = { deltaX: 0, deltaY: 30, composedPath: () => [untouchable('auto'), untouchable('visible')] } as unknown as WheelEvent;
  assert.equal(canSwipe(vertical, doc), true, 'a vertical event walks nothing');
}));

test('wheel: the guard and the swipe check walk an event\'s path once between them', () => withStyles(() => {
  let walks = 0;
  const doc = { scrollingElement: { nodeType: 1, overflow: 'visible', scrollWidth: 1000, clientWidth: 1000 } };
  const win = { ...fakeWindow(), document: doc };
  win.listeners = {};
  win.addEventListener = (type, fn, options) => { win.listeners[type] = { fn, options }; };
  installGestureGuard({ getSettings: () => ({ blockGestures: true }), win: win as unknown as Win });
  const event: { deltaX: number, deltaY: number, cancelable: boolean, prevented?: boolean, preventDefault(): void, composedPath: () => never[] } = { deltaX: -30, deltaY: 2, cancelable: true, preventDefault() { this.prevented = true; }, composedPath: () => { walks++; return []; } };
  win.listeners.wheel.fn(event);
  assert.equal(event.prevented, true, 'nothing scrolls sideways: Safari\'s swipe blocked');
  assert.equal(gestures.canSwipe(event as unknown as WheelEvent, doc as unknown as Document), true);
  assert.equal(walks, 1);
}));

test('wheel: the guard\'s cancelable listener is there only while blocking is on, added and removed with the same options', () => {
  const added: { fn: unknown, options: unknown }[] = [];
  const removed: { fn: unknown, options: unknown }[] = [];
  const win = {
    document: {},
    visualViewport: { scale: 1 },
    addEventListener: (type: string, fn: unknown, options: unknown) => { if (type === 'wheel') added.push({ fn, options }); },
    removeEventListener: (type: string, fn: unknown, options: unknown) => { if (type === 'wheel') removed.push({ fn, options }); },
  } as unknown as Win;
  let settings = null as { blockGestures: boolean } | null;
  const guard = installGestureGuard({ getSettings: () => settings, win });
  assert.equal(added.length, 1, 'before the settings are known: on (the default)');
  assert.deepEqual(added[0].options, { capture: true, passive: false });
  guard.update();
  assert.equal(added.length, 1, 'never added twice');
  settings = { blockGestures: false };
  guard.update();
  assert.equal(removed.length, 1, 'off: removed');
  assert.equal(removed[0].fn, added[0].fn);
  assert.deepEqual(removed[0].options, added[0].options);
  guard.update();
  assert.equal(removed.length, 1);
  settings = { blockGestures: true };
  guard.update();
  assert.equal(added.length, 2, 'on again: added again');
  let wanted = false;
  const other = installGestureGuard({ getSettings: () => ({ blockGestures: true }), wanted: () => wanted, win });
  assert.equal(added.length, 2, '`wanted` decides whether it\'s there');
  wanted = true;
  other.update();
  assert.equal(added.length, 3);
});

test('pull: at the page\'s top as seen under the fingers: a pane of the page\'s own at its top is the top too, one scrolled down isn\'t', () => withStyles(() => {
  const { atPageTop } = gestures;
  const root = { nodeType: 1, overflow: 'visible', scrollTop: 0 };
  const body = { nodeType: 1, overflow: 'visible', scrollTop: 0 };
  const doc = { scrollingElement: root, body } as unknown as Document;
  const at = (...path: object[]) => atPageTop({ composedPath: () => [...path, body, root] } as unknown as WheelEvent, doc);
  const pane = (scrollTop: number, overflow = 'auto') => ({ nodeType: 1, overflow, scrollTop, scrollHeight: 3000, clientHeight: 800 });
  assert.equal(at({ nodeType: 1, overflow: 'visible', scrollTop: 0 }), true, 'a plain page at its top');
  assert.equal(at(pane(0)), true, 'over an app\'s own scrolling pane at its top (it was refused before)');
  assert.equal(at(pane(240)), false, 'that pane scrolled down: it scrolls up first');
  assert.equal(at(pane(0), pane(10, 'scroll')), false, 'any pane under the fingers scrolled down');
  assert.equal(at(pane(120, 'hidden')), true, 'one the fingers can\'t scroll (overflow hidden): not in the way');
  assert.equal(atPageTop({ composedPath: () => [pane(0), body, root] } as unknown as WheelEvent, { scrollingElement: { ...root, scrollTop: 12 }, body } as unknown as Document), false, 'the page scrolled down');
  assert.equal(atPageTop({ composedPath: () => [body, root] } as unknown as WheelEvent, { scrollingElement: root, body: { ...body, scrollTop: 3 } } as unknown as Document), false, 'in a page\'s box, <body> scrolled down');
  const still = new Proxy({ nodeType: 1, scrollTop: 0 }, { get(target, key) { if (key === 'overflow') throw new Error('style asked'); return target[key as keyof typeof target]; } });
  assert.equal(at(still), true, 'an element at its top: its style never asked');
}));

// No bounce (and so no Safari pull-to-refresh): `overscroll-behavior-y: none` on <html> while blockGestures is on, as
// an adopted stylesheet where the page can take one, else a <style> of Margin's own; removed when it's off, the page's
// own sheets untouched (ported from tests/e2e/scroll.test.ts, "no page bounce while blocking is on; the setting gives
// it back").
test('no bounce: the overscroll rule is there while blocking is on and gone when it\'s off (adopted sheet, else a <style>)', () => {
  // Adopted stylesheets.
  class FakeSheet { css = ''; replaceSync(css: string) { this.css = css; } }
  const pageSheet = new FakeSheet();
  const doc = { adoptedStyleSheets: [pageSheet] as FakeSheet[] };
  const win = { document: doc, CSSStyleSheet: FakeSheet, visualViewport: { scale: 1 }, addEventListener() {}, removeEventListener() {} } as unknown as Win;
  let settings: { blockGestures?: boolean } | null = null;
  const guard = installGestureGuard({ getSettings: () => settings, win });
  const ours = () => doc.adoptedStyleSheets.filter((s) => s !== pageSheet);
  assert.equal(ours().length, 1, 'before the settings are known: on (the default)');
  assert.match(ours()[0].css, /:root\s*\{\s*overscroll-behavior-y:\s*none\s*!important;?\s*\}/);
  assert.equal(doc.adoptedStyleSheets[0], pageSheet, 'the page\'s own sheet kept, first');
  guard.update();
  assert.equal(ours().length, 1, 'never added twice');
  settings = { blockGestures: false };
  guard.update();
  assert.deepEqual(doc.adoptedStyleSheets, [pageSheet], 'off: removed, the page\'s kept');
  settings = { blockGestures: true };
  guard.update();
  assert.equal(ours().length, 1, 'on again: added again');

  // No adopted stylesheets: a <style> appended to <html>.
  const children: object[] = [];
  const html = { appendChild(el: { isConnected: boolean }) { children.push(el); el.isConnected = true; } };
  const fallbackDoc = {
    documentElement: html,
    createElement: (tag: string) => ({ tag, textContent: '', isConnected: false, remove() { children.splice(children.indexOf(this), 1); this.isConnected = false; } }),
  };
  const plain = { document: fallbackDoc, visualViewport: { scale: 1 }, addEventListener() {}, removeEventListener() {} } as unknown as Win;
  let on = true;
  const other = installGestureGuard({ getSettings: () => ({ blockGestures: on }), win: plain });
  assert.equal(children.length, 1);
  const style = children[0] as { tag: string, textContent: string };
  assert.equal(style.tag, 'style');
  assert.match(style.textContent, /overscroll-behavior-y:\s*none/);
  other.update();
  assert.equal(children.length, 1, 'never added twice');
  on = false;
  other.update();
  assert.equal(children.length, 0, 'off: removed');
  on = true;
  other.update();
  assert.deepEqual(children, [style], 'on again: the same one back');
});

test('with a mouse the bounce rule is `auto` instead, and back: the same sheet, taken up anew; up-and-down wheel events are told', () => {
  class FakeSheet { css = ''; replaceSync(css: string) { this.css = css; } }
  const pageSheet = new FakeSheet();
  let sets = 0;
  let sheets: FakeSheet[] = [pageSheet];
  const doc = { get adoptedStyleSheets() { return sheets; }, set adoptedStyleSheets(next) { sets++; sheets = next; } };
  const listeners: Record<string, (event: object) => void> = {};
  const win = { document: doc, CSSStyleSheet: FakeSheet, visualViewport: { scale: 1 }, addEventListener: (type: string, fn: (event: object) => void) => { listeners[type] = fn; }, removeEventListener() {} } as unknown as Win;
  let settings = { blockGestures: true };
  let mouse = false;
  const told: number[] = [];
  const guard = installGestureGuard({ getSettings: () => settings, mouse: () => mouse, turned: (event) => told.push(event.deltaY), win });
  const ours = () => sheets.filter((s) => s !== pageSheet).map((s) => s.css);
  assert.deepEqual([ours(), sets], [[':root { overscroll-behavior-y: none !important; }'], 1]);
  mouse = true;
  guard.update();
  guard.update();
  assert.deepEqual([ours(), sets], [[':root { overscroll-behavior-y: auto !important; }'], 2]);
  settings = { blockGestures: false };
  guard.update();
  assert.deepEqual(ours(), [], 'the setting off: neither, the site\'s own stands');
  mouse = false;
  guard.update();
  settings = { blockGestures: true };
  guard.update();
  assert.deepEqual(ours(), [':root { overscroll-behavior-y: none !important; }']);
  assert.equal(sheets[0], pageSheet);
  const wheel = (deltaX: number, deltaY: number, more = {}) => listeners.wheel({ deltaX, deltaY, cancelable: true, preventDefault() {}, composedPath: () => [], ...more });
  wheel(0, 12);
  wheel(3, -7, { cancelable: false });
  wheel(9, 5);
  wheel(0, 30, { ctrlKey: true });
  settings = { blockGestures: false };
  wheel(0, 40);
  assert.deepEqual(told, [12, -7], 'not sideways, a pinch, or with the guard off');

  // No adopted stylesheets: the same <style>, its text changed.
  const children: { textContent: string }[] = [];
  const html = { appendChild(el: { isConnected: boolean, textContent: string }) { children.push(el); el.isConnected = true; } };
  const plain = { document: { documentElement: html, createElement: () => ({ textContent: '', isConnected: false, remove() {} }) }, visualViewport: { scale: 1 }, addEventListener() {}, removeEventListener() {} } as unknown as Win;
  mouse = true;
  const other = installGestureGuard({ getSettings: () => ({ blockGestures: true }), mouse: () => mouse, win: plain });
  assert.match(children[0].textContent, /overscroll-behavior-y: auto/);
  mouse = false;
  other.update();
  assert.equal(children.length, 1);
  assert.match(children[0].textContent, /overscroll-behavior-y: none/);
});
