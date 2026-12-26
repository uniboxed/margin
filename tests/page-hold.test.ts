// What's on a page stays where it is on the screen while its browser's toolbar is there (extension/background/hold.ts), run on
// a page made of plain objects: how far it's scrolled as its window changes, in the browser's own order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLD_MS, holdInPage, holdPage } from '../extension/background/hold.ts';

/** A page `tall` high in a window `high` by `wide`: a browser keeps it within its end by itself as it grows. */
function page({ tall = 5000, high = 1000, wide = 1400, at = 300, snap = 'none' } = {}) {
  const heard: Record<string, Set<() => void>> = { resize: new Set(), scroll: new Set() };
  const fire = (name: string) => { for (const f of [...heard[name]!]) f(); };
  const g = globalThis as Record<string, unknown>, timers: (() => void)[] = [];
  const root = {
    scrollTop: at, isConnected: true, scrollHeight: tall,
    get clientHeight() { return g.innerHeight as number; },
    scrollTo({ top }: { top: number }) { root.scrollTop = Math.min(Math.max(0, top), Math.max(0, tall - root.clientHeight)); },
  };
  const on = (name: string, f: () => void) => { heard[name]?.add(f); }, off = (name: string, f: () => void) => { heard[name]?.delete(f); };
  const was = { setTimeout: g.setTimeout, clearTimeout: g.clearTimeout };
  Object.assign(g, {
    innerHeight: high, innerWidth: wide, addEventListener: on, removeEventListener: off, getComputedStyle: () => ({ scrollSnapType: snap, overflowY: 'visible' }),
    document: { scrollingElement: root, body: null, elementFromPoint: () => null, addEventListener: on, removeEventListener: off },
    setTimeout: (f: () => void) => timers.push(f), clearTimeout: () => { timers.length = 0; },
  });
  return {
    get at() { return root.scrollTop; },
    set at(v: number) { root.scrollTop = v; fire('scroll'); },
    size(h: number, w = g.innerWidth as number) {
      Object.assign(g, { innerHeight: h, innerWidth: w });
      const end = Math.max(0, tall - h);
      if (root.scrollTop > end) root.scrollTop = end;
      fire('resize');
      fire('scroll');
    },
    hold: (it: boolean, panels = true) => holdInPage(it, HOLD_MS, panels),
    late() { for (const f of timers.splice(0)) f(); },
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

test('hold: a page no script may run in, or too busy to hear it: not waited for', async () => {
  assert.equal(await holdPage(undefined, 1, true), false);
  assert.equal(await holdPage({ executeScript: async () => { throw new Error('Cannot access'); } }, 1, true), false);
  assert.equal(await holdPage({ executeScript: () => new Promise(() => {}) }, 1, true, true, 20), false);
  const asked: unknown[] = [];
  assert.equal(await holdPage({ executeScript: async (o) => { asked.push(o.target.tabId, o.args); return [{ result: true }]; } }, 7, false, true), true);
  assert.deepEqual(asked, [7, [false, HOLD_MS, true]]);
});
