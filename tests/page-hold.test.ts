// What's on a page stays where it is on the screen while its browser's toolbar is there (extension/background/hold.ts), run on
// a page made of plain objects: how far it's scrolled as its window changes, in the browser's own order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLD_MS, drawnInPage, holdInPage, holdPage, pageDrawn } from '../extension/background/hold.ts';

/** A page `tall` high in a window `high` by `wide`: a browser keeps it within its end by itself as it grows. */
function page({ tall = 5000, high = 1000, wide = 1400, at = 300, snap = 'none', mark, foot = 'rgba(0, 0, 0, 0)' }: {
  tall?: number, high?: number, wide?: number, at?: number, snap?: string,
  /** Something on it, by the window's height, and what its foot is coloured (a short page's). */
  mark?: (high: number) => { top: number, height: number }, foot?: string,
} = {}) {
  const heard: Record<string, Set<() => void>> = { resize: new Set(), scroll: new Set() };
  const fire = (name: string) => { for (const f of [...heard[name]!]) f(); };
  const g = globalThis as Record<string, unknown>, timers: (() => void)[] = [];
  const root = {
    scrollTop: at, isConnected: true, style: { least: '', getPropertyValue: (k: string) => (k === 'min-height' ? root.style.least : ''), getPropertyPriority: () => '', setProperty(k: string, v: string) { if (k === 'min-height') root.style.least = v; } },
    hasAttribute: () => false, removeAttribute() { root.style.least = ''; },
    get scrollHeight() { return Math.max(tall, parseFloat(root.style.least) || 0, root.clientHeight); },
    get clientHeight() { return g.innerHeight as number; },
    scrollTo({ top }: { top: number }) { root.scrollTop = Math.min(Math.max(0, top), Math.max(0, root.scrollHeight - root.clientHeight)); },
  };
  const box = { scrollHeight: 0, clientHeight: 0, getRootNode: () => ({}) }, body = { ...box, ground: 'rgb(255, 227, 234)' }, wrap = { ...box, ground: foot, parentElement: body };
  const its = mark && { ...box, ground: 'rgba(0, 0, 0, 0)', parentElement: wrap, getBoundingClientRect() { const r = mark(root.clientHeight); return { top: r.top - root.scrollTop, height: r.height }; } };
  const on = (name: string, f: () => void) => { heard[name]?.add(f); }, off = (name: string, f: () => void) => { heard[name]?.delete(f); };
  const was = { setTimeout: g.setTimeout, clearTimeout: g.clearTimeout };
  Object.assign(g, {
    innerHeight: high, innerWidth: wide, addEventListener: on, removeEventListener: off, getComputedStyle: (e: { ground?: string }) => ({ scrollSnapType: snap, overflowY: 'visible', backgroundImage: 'none', backgroundColor: e.ground ?? 'rgba(0, 0, 0, 0)' }),
    document: { scrollingElement: root, body: mark ? body : null, elementFromPoint: (_: number, y: number) => (!mark ? null : y > root.clientHeight - 5 ? wrap : its), addEventListener: on, removeEventListener: off },
    setTimeout: (f: () => void) => timers.push(f), clearTimeout: () => { timers.length = 0; },
  });
  return {
    get at() { return root.scrollTop; },
    set at(v: number) { root.scrollTop = v; fire('scroll'); },
    size(h: number, w = g.innerWidth as number) {
      Object.assign(g, { innerHeight: h, innerWidth: w });
      const end = Math.max(0, root.scrollHeight - h);
      if (root.scrollTop > end) root.scrollTop = end;
      fire('resize');
      fire('scroll');
    },
    hold: (it: boolean, panels = true) => holdInPage(it, HOLD_MS, panels),
    late() { for (const f of timers.splice(0)) f(); },
    /** Where the thing on it is on the screen, its window's foot staying where it is. */
    get seen() { return its!.getBoundingClientRect().top + high - (g.innerHeight as number); },
    get least() { return root.style.least; },
    get listens() { return heard.resize!.size + heard.scroll!.size; },
    done() { Object.assign(g, was); for (const k of ['innerHeight', 'innerWidth', 'addEventListener', 'removeEventListener', 'getComputedStyle', 'document', 'marginHold']) delete g[k]; },
  };
}
const over = (what: string, start: Parameters<typeof page>[0], run: (p: ReturnType<typeof page>) => void) => test(`hold: ${what}`, () => { const p = page(start); try { run(p); } finally { p.done(); } });

over('scrolled by as much as its box starts lower, and back; nothing left listening', {}, (p) => {
  assert.equal(p.hold(true), true);
  p.size(945);
  assert.equal(p.at, 355);
  p.late();
  assert.equal(p.listens, 0, 'not for longer than the change takes');
  p.at = 700; // (read on meanwhile)
  assert.equal(p.hold(false), true);
  p.size(1000);
  assert.equal(p.at, 645, 'by as much as before, from where it is now');
  p.late();
  assert.equal(p.listens, 0);
  assert.equal(p.hold(false), false, 'nothing held: nothing to let go');
});

over('at the page\'s very end', { at: 4000 }, (p) => {
  p.hold(true);
  p.size(945);
  assert.equal(p.at, 4055);
  p.hold(false);
  p.size(1000);
  assert.equal(p.at, 4000);
});

for (const at of [300, 4000]) {
  over(`a side panel opened and closed, ${at === 300 ? 'in the middle' : 'at the page\'s end'}: its frame at the foot doesn't move the page`, { at }, (p) => {
    p.hold(true);
    p.size(945);
    p.size(937, 1040); // the panel, and Chrome's frame
    p.size(945, 1040); // its window that much larger
    assert.equal(p.at, at + 55);
    p.late();
    p.size(953, 1416); // both gone, its window still larger
    p.hold(false);
    p.size(1000, 1400);
    assert.equal(p.at, at);
  });
}

over('its window grown to the least it takes with a side panel', {}, (p) => {
  p.hold(true);
  p.size(945);
  p.size(1200);
  p.size(1200, 1040);
  assert.equal(p.at, 355, 'its top is where it was');
  p.late();
  p.hold(false);
  p.size(1000, 1400);
  assert.equal(p.at, 300);
});

over('Edge\'s frame read the first time: its window made larger on three sides, followed', {}, (p) => {
  p.hold(true);
  p.size(941, 1392);
  assert.equal(p.at, 359);
  p.size(945, 1400);
  assert.equal(p.at, 355);
});

over('Safari: its window goes up once its toolbar is in, followed', {}, (p) => {
  p.hold(true, false);
  p.size(948);
  p.size(986);
  assert.equal(p.at, 314);
  p.hold(false, false);
  p.size(1000);
  assert.equal(p.at, 300);
});

over('a page that snaps as it scrolls is left alone', { snap: 'y mandatory' }, (p) => {
  assert.equal(p.hold(true), false);
  p.size(945);
  assert.equal(p.at, 300);
  assert.equal(p.listens, 0);
});

// (Safari's window: 66 points lower with its toolbar in, 14 of them back a moment later. Its text hangs from the height, 25vh.)
over('a short page whose window grows a little again after the toolbar came: still where it was, and back', { tall: 0, at: 0, mark: (high) => ({ top: high / 4 + 100, height: 40 }) }, (p) => {
  const was = p.seen;
  p.hold(true, false);
  p.size(934);
  assert.ok(Math.abs(p.seen - was) <= 0.5, `${p.seen} ${was}`);
  p.size(940);
  p.size(948);
  assert.ok(Math.abs(p.seen - was) <= 0.5, `${p.seen} ${was}`);
  assert.equal(p.at, 39);
  p.late();
  p.hold(false, false);
  p.size(1000);
  p.late();
  assert.deepEqual([p.seen, p.at, p.least], [was, 0, '']);
});

test('hold: a page no script may run in, or too busy to hear it: not waited for', async () => {
  assert.equal(await holdPage(undefined, 1, true), false);
  assert.equal(await holdPage({ executeScript: async () => { throw new Error('Cannot access'); } }, 1, true), false);
  assert.equal(await holdPage({ executeScript: () => new Promise(() => {}) }, 1, true, true, 20), false);
  const asked: unknown[] = [];
  assert.equal(await holdPage({ executeScript: async (o) => { asked.push(o.target.tabId, o.args); return [{ result: true }]; } }, 7, false, true), true);
  assert.deepEqual(asked, [7, [false, HOLD_MS, true]]);
});

test('hold: a page says that it\'s drawn in its new window a few frames on; one that gets no frames, after a while', async () => {
  const g = globalThis as Record<string, unknown>, frames: (() => void)[] = [];
  g.requestAnimationFrame = (f: () => void) => frames.push(f);
  try {
    let said = 0;
    const drawn = drawnInPage(300).then(() => { said++; });
    for (let i = 0; i < 3; i++) frames.shift()!();
    await Promise.resolve();
    assert.equal(said, 0, 'drawn, not on the screen yet');
    frames.shift()!();
    await drawn;
    assert.equal(await drawnInPage(5), true, 'no frames');
    assert.equal(await pageDrawn({ executeScript: async (o) => [{ result: o.target.tabId === 7 && o.func === drawnInPage }] }, 7), true);
    assert.equal(await pageDrawn({ executeScript: async () => { throw new Error('Cannot access'); } }, 7), false, 'no script runs there: the app waits by itself');
  } finally { delete g.requestAnimationFrame; }
});

over('its toolbar gone and its split\'s pane lower than it was: all the way back once it\'s drawn, not only as far as it grew', { high: 335 }, (p) => {
  const g = globalThis as Record<string, unknown>, frames: (() => void)[] = [];
  g.requestAnimationFrame = (f: () => void) => frames.push(f);
  try {
    p.hold(true);
    p.size(295);
    assert.equal(p.at, 340);
    void drawnInPage(300);
    for (const f of [...frames.splice(0), ...frames.splice(0)]) f();
    frames.length = 0;
    assert.equal(p.at, 340, 'drawn with its toolbar in: held as it is');
    p.late();
    p.hold(false);
    p.size(300);
    assert.equal(p.at, 335);
    void drawnInPage(300);
    while (frames.length) frames.shift()!();
    assert.equal(p.at, 300);
    assert.equal(p.listens, 0);
    p.size(500);
    assert.equal(p.at, 300, 'over with it');
  } finally { delete g.requestAnimationFrame; }
});

const short = { tall: 0, at: 0 };
over('a short page: made as much taller for as long, and stays', { ...short, mark: () => ({ top: 100, height: 40 }) }, (p) => {
  p.hold(true);
  p.size(945);
  assert.deepEqual([p.seen, p.at, p.least], [100, 55, '1000px']);
  p.late();
  p.hold(false);
  p.size(1000);
  assert.deepEqual([p.seen, p.at, p.least], [100, 0, ''], 'as it was made');
  p.late();
  assert.equal(p.listens, 0);
});
over('a short page in the middle of its window: by half as much', { ...short, mark: (h) => ({ top: h / 2 - 20, height: 40 }) }, (p) => {
  p.hold(true);
  p.size(944);
  assert.deepEqual([p.seen, p.at], [480, 28]);
  p.hold(false);
  p.size(1000);
  assert.deepEqual([p.seen, p.least], [480, '']);
});
over('one laid out to its window\'s height is left to that', { ...short, mark: (h) => ({ top: 0, height: h * 0.6 }) }, (p) => {
  p.hold(true);
  p.size(945);
  assert.deepEqual([p.at, p.least], [0, '']);
});
over('...and one with a colour of its own down to its foot', { ...short, foot: 'rgb(1, 2, 3)', mark: () => ({ top: 100, height: 40 }) }, (p) => {
  p.hold(true);
  p.size(945);
  assert.deepEqual([p.at, p.least], [0, '']);
  p.late();
  assert.equal(p.hold(false), false);
});
over('something fixed there that doesn\'t go with it: put back as it was', { ...short, mark: () => ({ top: 100, height: 40 }) }, (p) => {
  const g = globalThis as Record<string, unknown>, doc = g.document as { elementFromPoint(x: number, y: number): { getBoundingClientRect(): unknown } | null }, was = doc.elementFromPoint;
  doc.elementFromPoint = (x, y) => { const e = was(x, y); return y > 990 ? e : Object.assign(Object.create(e), { getBoundingClientRect: () => ({ top: 100, height: 40 }) }); };
  p.hold(true);
  p.size(945);
  assert.deepEqual([p.at, p.least], [0, '']);
});
