// A mouse's wheel or a trackpad (extension/shared/mouse-wheel.ts), against a page that behaves as WebKit's was measured
// to (macOS 27.3, decisions/2026-12-24-mouse-wheel-over-pages.md): with the guard's no-bounce rule on, a mouse's wheel
// moves nothing and a trackpad scrolls; with it off both scroll, and only a trackpad goes past the page's ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LATE_MS, LEAST, LOOK_MS, RUN_MS, SURE_MS, TELL_MS, watchMouseWheel } from '../extension/shared/mouse-wheel.ts';

type Node = { nodeType: 1, overflowY: string, overscrollBehaviorY?: string, scrollTop: number, scrollHeight: number, clientHeight: number };
const node = (more: Partial<Node> = {}): Node => ({ nodeType: 1, overflowY: 'visible', scrollTop: 0, scrollHeight: 800, clientHeight: 800, ...more });

globalThis.getComputedStyle = ((n: Node) => ({ overflowY: n.overflowY, overflowX: 'visible', overscrollBehaviorY: n.overscrollBehaviorY ?? 'auto', direction: 'ltr' })) as unknown as typeof getComputedStyle;

function page({ y = 0, height = 3000 } = {}) {
  let time = 1000;
  let timers: { at: number, fn: () => void }[] = [];
  const html = node({ scrollHeight: height });
  const body = node({ scrollHeight: height });
  const win = {
    scrollY: y,
    visualViewport: { scale: 1 },
    document: { documentElement: html, scrollingElement: html, body, fullscreenElement: null as object | null },
  };
  const at = (to: number) => { win.scrollY = to + 0; html.scrollTop = to + 0; }; // (never -0)
  at(y);
  const told: boolean[] = [];
  const rules: string[] = [];
  let looks = 0; // composedPath calls: what a wheel event costs beyond a few comparisons
  const by = watchMouseWheel({
    win: win as unknown as Window,
    changed: () => rules.push(by.mouse() ? 'auto' : 'none'),
    tell: (mouse) => told.push(mouse),
    now: () => time,
    later: (fn, ms) => { const timer = { at: time + ms, fn }; timers.push(timer); return timer as unknown as Timer; },
    cancel: (timer) => { timers = timers.filter((t) => t !== (timer as unknown)); },
  });
  const wait = (ms: number) => {
    const end = time + ms;
    for (;;) {
      const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      timers = timers.filter((t) => t !== next);
      time = Math.max(time, next.at);
      next.fn();
    }
    time = end;
  };
  const max = () => html.scrollHeight - html.clientHeight;
  // One wheel event, and what WebKit does with it.
  const turn = (device: 'mouse' | 'trackpad', deltaY: number, { path = [] as Node[], prevented = false, moves = true, lag = 0 } = {}) => {
    by.wheel({ deltaY, deltaX: 0, timeStamp: time - lag, defaultPrevented: prevented, composedPath: () => { looks++; return [...path, body, html]; } } as unknown as WheelEvent);
    if (!moves || prevented || (device === 'mouse' && !by.mouse())) return;
    const to = win.scrollY + deltaY;
    const past = device === 'trackpad' && by.mouse() ? 5 : 0; // the bounce
    at(Math.max(-past, Math.min(max() + past, to)));
  };
  const run = (device: 'mouse' | 'trackpad', deltaY: number, times = 6, more: Parameters<typeof turn>[2] = {}) => {
    for (let i = 0; i < times; i++) { turn(device, deltaY, more); wait(30); }
  };
  return { win, html, body, by, told, rules, wait, turn, run, at, busy: (ms: number) => { time += ms; }, looks: () => looks };
}

test('a mouse: the page that stays where it is gives the rule up, moves with the wheel, and is told of once', () => {
  const p = page();
  p.turn('mouse', 40);
  p.wait(LOOK_MS + SURE_MS - 1);
  assert.equal(p.by.mouse(), false, 'not before the page has had its time');
  p.wait(1);
  assert.equal(p.by.mouse(), true);
  assert.deepEqual(p.rules, ['auto']);
  p.wait(TELL_MS * 2);
  assert.deepEqual(p.told, [], 'not told on the one event alone');
  p.run('mouse', 40, 6);
  assert.ok(p.win.scrollY >= 200, 'it scrolls');
  p.wait(TELL_MS);
  assert.deepEqual(p.told, [true], 'the page moved: certain');
  p.by.remembered(true);
  p.run('mouse', -40, 12);
  p.run('mouse', -40, 12);
  assert.equal(p.win.scrollY, 0);
  p.run('mouse', 4000, 3);
  p.wait(TELL_MS * 2);
  assert.equal(p.by.mouse(), true, 'at either end: a mouse doesn\'t go past it');
  assert.deepEqual([p.told, p.rules], [[true], ['auto']]);
});

test('a trackpad: the rule stays, whatever the page does', () => {
  const p = page();
  for (const d of [20, 1, -20, 60, -300]) { p.run('trackpad', d, 12); p.wait(RUN_MS * 2); }
  assert.deepEqual([p.by.mouse(), p.rules, p.told], [false, [], []]);
});

test('a trackpad: a turn of the wheel that moves the page is looked at once, not per event', () => {
  const p = page();
  p.run('trackpad', 5, 60);
  assert.equal(p.looks(), 1);
  p.wait(RUN_MS + 1);
  p.run('trackpad', 5, 60);
  assert.equal(p.looks(), 2, 'again after a pause');
  p.run('trackpad', -5, 10);
  assert.equal(p.looks(), 3, 'and the other way');
});

test('back to a trackpad: past the page\'s top or bottom, the rule is back at once and told', () => {
  for (const [y, d] of [[0, -20], [2200, 20]]) {
    const p = page({ y });
    p.by.remembered(true);
    assert.deepEqual(p.rules, ['auto'], 'remembered: from the start');
    p.run('trackpad', d, 4);
    assert.equal(p.by.mouse(), false);
    p.wait(TELL_MS);
    assert.deepEqual([p.rules, p.told], [['auto', 'none'], [false]]);
  }
  const mouse = page({ y: 2200 });
  mouse.by.remembered(true);
  mouse.at(2201); // a page's sizes are whole numbers, where it is isn't
  mouse.run('mouse', 20, 4);
  assert.equal(mouse.by.mouse(), true, 'a rounded pixel isn\'t past the bottom');
});

test('one after the other: each found by itself, each told', () => {
  const p = page();
  for (let i = 0; i < 3; i++) {
    p.run('mouse', 40, 12);
    p.wait(TELL_MS);
    p.by.remembered(p.told.at(-1)!);
    p.run('trackpad', -40, 40);
    p.wait(TELL_MS);
    p.by.remembered(p.told.at(-1)!);
    p.wait(RUN_MS);
  }
  assert.deepEqual(p.told, [true, false, true, false, true, false]);
  assert.deepEqual(p.rules, ['auto', 'none', 'auto', 'none', 'auto', 'none']);
});

test('a page that has a reason to stay where it is says nothing of the device', () => {
  const still = (set: (p: ReturnType<typeof page>) => void, deltaY = 40, more: Parameters<ReturnType<typeof page>['turn']>[2] = {}, from = {}) => {
    const p = page(from);
    set(p);
    p.run('trackpad', deltaY, 8, { moves: false, ...more });
    p.wait(1000);
    return p.rules.length === 0 && !p.by.mouse();
  };
  assert.ok(still(() => {}, 40, { prevented: true }), 'the site takes the wheel itself');
  assert.ok(still(() => {}, -40), 'at its top already');
  assert.ok(still(() => {}, 40, {}, { height: 800 }), 'nothing to scroll');
  assert.ok(still((p) => { p.body.overflowY = 'hidden'; }), 'locked behind a dialog');
  assert.ok(still((p) => { p.html.overflowY = 'hidden'; }), 'an app of one screen');
  assert.ok(still((p) => { p.win.visualViewport.scale = 1.5; }), 'magnified');
  assert.ok(still((p) => { p.win.document.fullscreenElement = {}; }), 'full screen');
  assert.ok(still(() => {}, 40, { path: [node({ overflowY: 'auto', scrollHeight: 2000 })] }), 'a list under the pointer scrolls');
  assert.ok(still(() => {}, 40, { path: [node({ overflowY: 'scroll', scrollHeight: 2000, scrollTop: 1200 })] }), 'or is at its end');
  assert.ok(still(() => {}, 40, { path: [node({ overflowY: 'auto', overscrollBehaviorY: 'contain' })] }), 'or keeps the wheel to itself');
  assert.ok(still(() => {}, LEAST / 16), 'hardly turned');
  assert.ok(!still(() => {}, 40, { path: [node({ overflowY: 'auto' }), node({ overflowY: 'hidden', scrollHeight: 2000 })] }), 'a wide table\'s box and a cut-off one take nothing up and down');
});

test('a busy page is asked again, never taken for a mouse', () => {
  const p = page();
  p.turn('trackpad', 40, { moves: false });
  p.busy(LOOK_MS + LATE_MS + 1); // the look comes late
  p.wait(0);
  p.wait(300);
  assert.deepEqual(p.rules, []);
  p.turn('trackpad', 40, { moves: false });
  p.wait(LOOK_MS);
  p.busy(SURE_MS + LATE_MS + 1); // the second one does
  p.wait(300);
  assert.deepEqual(p.rules, []);
  p.turn('trackpad', 40, { moves: false, lag: LATE_MS + 1 }); // the event itself
  p.wait(300);
  assert.deepEqual(p.rules, []);
  p.turn('mouse', 40);
  p.wait(LOOK_MS + SURE_MS);
  assert.deepEqual(p.rules, ['auto'], 'the next event in the same turn, in time');
});

test('what\'s remembered counts as it changes, and never undoes what this page has just found', () => {
  const p = page();
  p.by.remembered(false);
  assert.deepEqual(p.rules, []);
  p.run('mouse', 40, 5);
  assert.equal(p.by.mouse(), true);
  p.by.remembered(false); // storage read, or a change of the settings, before it was told
  assert.equal(p.by.mouse(), true);
  p.run('mouse', 40, 2);
  p.wait(TELL_MS);
  p.by.remembered(true);
  assert.deepEqual([p.rules, p.told], [['auto'], [true]]);
  p.by.remembered(false); // another page found a trackpad
  assert.deepEqual([p.by.mouse(), p.rules], [false, ['auto', 'none']]);
  // Asked as another page's word came: that answers it.
  p.turn('mouse', 40);
  p.by.remembered(true);
  p.wait(1000);
  assert.deepEqual(p.rules, ['auto', 'none', 'auto']);
  p.run('mouse', 40, 6);
  p.wait(1000);
  assert.deepEqual(p.told, [true], 'nothing new to tell');
});

test('on a page (content/trackpad.ts): the rule follows what\'s stored from the first read on, and what the page finds goes to the background', async (t) => {
  class Sheet { css = ''; replaceSync(css: string) { this.css = css; } }
  const listeners: Record<string, ((event: object) => void)[]> = {};
  const html = node({ scrollHeight: 3000 });
  const doc = { documentElement: html, scrollingElement: html, body: node({ scrollHeight: 3000 }), fullscreenElement: null, adoptedStyleSheets: [] as Sheet[] };
  const win = {
    document: doc, CSSStyleSheet: Sheet, visualViewport: { scale: 1 }, scrollY: 0,
    addEventListener: (type: string, fn: (event: object) => void) => { (listeners[type] ??= []).push(fn); },
    removeEventListener: (type: string, fn: (event: object) => void) => { listeners[type] = (listeners[type] ?? []).filter((f) => f !== fn); },
  };
  // (Safari's build, by its address: shared/any-engine-capabilities.ts.)
  Object.assign(globalThis, { chrome: { runtime: { getURL: (path: string) => `safari-web-extension://test/${path}` } }, window: win, document: doc, visualViewport: win.visualViewport, addEventListener: win.addEventListener, removeEventListener: win.removeEventListener });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let clock = 5000;
  t.mock.method(performance, 'now', () => clock);
  const pass = (ms: number) => { for (let i = 0; i < ms; i += 10) { clock += 10; t.mock.timers.tick(10); } };
  const { startTrackpad } = await import('../extension/content/trackpad.ts');
  const sent: unknown[][] = [];
  let state: Record<string, unknown> | null = null;
  let outside = false;
  const trackpad = startTrackpad({ marks: { dataset: {} }, state: () => state, outside: () => outside, send: (...args: unknown[]) => sent.push(args) });
  const rule = () => doc.adoptedStyleSheets.map((s) => /y: (\w+)/.exec(s.css)?.[1]).join();
  assert.equal(rule(), 'none', 'before the first read: as for a trackpad');
  state = { settings: {} };
  trackpad.update();
  assert.equal(rule(), 'none');
  const turn = (deltaY: number, moves: boolean) => {
    for (const fn of listeners.wheel) fn({ deltaX: 0, deltaY, deltaMode: 0, cancelable: true, timeStamp: clock, defaultPrevented: false, preventDefault() {}, composedPath: () => [doc.body, html] });
    if (moves) win.scrollY = html.scrollTop = win.scrollY + deltaY;
    pass(30);
  };
  for (let i = 0; i < 12; i++) turn(40, rule() === 'auto');
  assert.equal(rule(), 'auto');
  trackpad.update(); // a render meanwhile, storage as it was
  assert.equal(rule(), 'auto');
  assert.deepEqual(sent, []);
  pass(TELL_MS);
  assert.deepEqual(sent, [['mouseWheel', { on: true }, false]]);
  state = { settings: {}, mouseWheel: true };
  trackpad.update();
  assert.equal(rule(), 'auto');
  state = { settings: {}, mouseWheel: false }; // another page's word
  trackpad.update();
  assert.equal(rule(), 'none');
  state = { settings: {}, mouseWheel: true };
  outside = true;
  trackpad.update();
  assert.equal(rule(), '', 'a window of the person\'s own: nothing of Margin\'s');
  outside = false;
  trackpad.update();
  assert.equal(rule(), 'auto');
  state = { settings: { blockGestures: false }, mouseWheel: true };
  trackpad.update();
  assert.equal(rule(), '', 'the setting off: the site\'s own');
  assert.equal(listeners.wheel.length, 0, 'and no listener');
});
