// Scrolling and Margin's trackpad gestures in Safari's profile
// (content/trackpad.ts, shared/gestures.ts, shared/pull.ts):
// the wheel scrolls the page, a sticky bar sticks at the page's top, the
// feed loads more, scroll is kept across switches; no page bounce and no
// sideways swipes leaving the page while blocking is on; Margin's pull to
// refresh and swipe back and forward, their feedback drawn by the overlay
// (the copy's `push gesture`); none over a sideways scroller, for a small
// gesture, toward no history, or with the settings off. (The old
// scroll.test.ts, platform.test.js and enhancements.test.js read the
// in-page UI.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startMargin, type Margin } from './harness/margin.ts';
import { SPACES } from './harness/seed.ts';
import { tabRow } from './harness/ui.ts';
import type { CDPSession, Page } from 'playwright';
import type { Settings } from '../../types/margin.d.ts';
import { DEFAULTS as PULL_DEFAULTS } from '../../extension/shared/pull.ts';

// What the tests leave on a page's window.
type PageWindow = typeof window & { __wheel: boolean[], __before?: boolean, __arrivals?: number[] };

let m: Margin;
let ui: Page;
let windowId: number | null;

// (`!`: a test's front tab is there; were it not, the id is still undefined and the test fails where it's used.)
const frontId = async (): Promise<number> => (await m.front())?.id!;
const gestures = (from: number) => m.shell.received.slice(from).filter((x) => x.k === 'push' && x.msg?.type === 'gesture').map((x) => x.msg);
const setSettings = (patch: Partial<Settings>) => m.shell.request('updateSettings', { patch }, windowId);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A trackpad's run of small wheel events, ~16 ms apart, at the pointer. Sent
// as a trackpad sends them: each stamped with its own time (CDP's `timestamp`,
// the page's event.timeStamp, which the gestures read: content/trackpad.ts),
// on a clock of their own, not one after another's round trip. (Awaited one
// by one, as page.mouse.wheel does, a slow machine left gaps past GAP_MS
// between them, shared/pull.ts, and the gesture ended halfway: GitHub
// issue #13.) Trusted wheel events all the same, as Margin's capture
// listener gets them from a trackpad; Chromium may merge two that come in
// one frame (their deltas added), as it does a trackpad's.
const sessions = new WeakMap<Page, CDPSession>();
async function wheelRun(page: Page, { dx = 0, dy = 0, n = 18, x = 800, y = 450 } = {}) {
  if (!sessions.has(page)) sessions.set(page, await page.context().newCDPSession(page));
  const cdp = sessions.get(page)!;
  await page.mouse.move(x, y);
  const t0 = Date.now();
  await Promise.all(Array.from({ length: n }, (_, i) => pause(i * 16).then(() => cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel', x, y, deltaX: dx ? dx + (i % 3) - 1 : 0, deltaY: dy ? dy + (i % 3) - 1 : 0, timestamp: (t0 + i * 16) / 1000,
  }))));
}
// Once Margin acts in the page (its window one the app draws, known to the page: the content script's link state
// arrives after the load on a slow machine), seen from outside by its guard: the page's bounce taken away. Until then
// the page's gestures are its own, so a swipe sent before it would go nowhere.
const acting = (page: Page) => m.until(() => page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY === 'none'), { what: 'Margin acting in the page (no bounce)' });
// A point over the page where nothing scrolls sideways, so a sideways swipe there is the page's. Going back, the page
// is where it was left (its foot, where its pager is), and what is under a fixed point there depends on how the Mac's
// fonts lay it out: a code block or a table that scrolls sideways takes the swipe instead, as it should.
const swipeSpot = async (page: Page) => {
  const spot = await page.evaluate(() => {
    const scrollsX = (el: Element | null) => {
      for (let e = el; e; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
      return false;
    };
    for (const y of [450, 300, 600, 200, 750]) for (const x of [800, 650, 950, 500]) if (!scrollsX(document.elementFromPoint(x, y))) return { x, y };
    return null;
  });
  assert.ok(spot, 'a point over the page where nothing scrolls sideways');
  return spot;
};
// A swipe of the trackpad's: its wheel events at a point where nothing scrolls sideways, once Margin acts in the page,
// until the page goes back or forward. The events' stamps are 16 ms apart, but the gesture's end is a real-time wait
// in the page (GAP_MS + 20 with no wheel event, content/trackpad.ts: fingers lifted), and a virtual Mac can hand the
// page a run with a longer hole in it (seen: four events, the end, then the rest as a gesture of its own, too short).
// The page's main thread marks when each event came; a run with such a hole was two gestures, as two of a trackpad's
// would be (when the page's end timer ran in it), and is sent again (twice at most). A run without one must go there.
const GESTURE_END_MS = PULL_DEFAULTS.GAP_MS + 20;
async function swipe(page: Page, dx: number, to: RegExp) {
  await acting(page);
  await page.evaluate(() => {
    const w = window as PageWindow;
    if (w.__arrivals) return; // (a page back from the back/forward cache keeps its listener)
    w.__arrivals = [];
    addEventListener('wheel', () => w.__arrivals!.push(performance.now()), { capture: true, passive: true });
  });
  for (let attempt = 1; ; attempt++) {
    const from = m.shell.received.length;
    await page.evaluate(() => { (window as PageWindow).__arrivals!.length = 0; });
    await wheelRun(page, { dx, n: 14, ...await swipeSpot(page) });
    // (Gone already, the page navigating: it went.)
    const arrivals = await page.evaluate(() => (window as PageWindow).__arrivals!.slice()).catch(() => null);
    if (!arrivals) return void await page.waitForURL(to);
    const holes = arrivals.slice(1).filter((t, i) => t - arrivals[i] > GESTURE_END_MS).length;
    const states = () => gestures(from).filter((g) => g.kind === 'swipe').map((g) => g.state as string);
    if (!holes) {
      await page.waitForURL(to).catch((e: Error) => { throw new Error(`${e.message}\n  one gesture (${arrivals.length} events, no hole over ${GESTURE_END_MS} ms); the swipe's states told: ${states().join(' ') || 'none'}`); });
      return;
    }
    // A hole: the gesture may have been cut there (the end's timer ran first) or not (the page's main thread held up,
    // the next event handled before the timer). Over either way: gone where it was swiped to, or its last state told
    // idle with the end's wait past since the last event, by the page's clock. (A trigger told: it goes there.)
    const over = await m.until(async () => {
      if (to.test(page.url()) || states().includes('trigger')) return 'went';
      if (states().at(-1) !== 'idle') return null;
      const since = await page.evaluate(() => performance.now() - (window as PageWindow).__arrivals!.at(-1)!).catch(() => Infinity);
      return since > GESTURE_END_MS + 100 ? 'idle' : null;
    }, { what: `the swipe over (${holes} hole(s) over ${GESTURE_END_MS} ms between its events)` });
    if (over === 'went') return void await page.waitForURL(to);
    assert.ok(attempt < 3, `a swipe in parts every time (${holes} hole(s) over ${GESTURE_END_MS} ms between its events): ${states().join(' ')}`);
  }
}
// Whether the page's own listener saw the last wheel events stopped (after Margin's capture listener).
async function watchWheels(page: Page) {
  await page.evaluate(() => { (window as PageWindow).__wheel = []; document.addEventListener('wheel', (e) => (window as PageWindow).__wheel.push(e.defaultPrevented)); });
}
const stopped = async (page: Page) => {
  await m.until(() => page.evaluate(() => (window as PageWindow).__wheel.length > 0), { what: 'the wheel seen' });
  return page.evaluate(() => (window as PageWindow).__wheel.splice(0).some(Boolean));
};

before(async () => {
  m = await startMargin({ name: 'scroll', seed: { spaces: SPACES, settings: { sidebarPinnedOpen: true } } });
  ui = await m.ui();
  windowId = m.shell.frontWindowId();
});
after(async () => { await m?.close(); });

test('the wheel scrolls the article; its section bar sticks at the page\'s top', async (t) => {
  const page = await m.open('dispatch.test', '/2026/11/the-quiet-city');
  await page.mouse.move(800, 500);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 150);
  await m.until(() => page.evaluate(() => scrollY > 1200), { what: 'scrolled down' });
  await m.until(async () => Math.round((await page.locator('#sections').boundingBox())!.y) === 0, { what: 'the section bar stuck at the page\'s top' });
  const progress = await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('progress')!).width));
  assert.ok(progress > 0, 'the reading progress follows the scroll');
  await m.shoot(t, 'scrolled');
  await page.close();
});

test('the feed loads more posts as it nears the end', async (t) => {
  const page = await m.open('murmur.test', '/home');
  const count = () => page.evaluate(() => document.querySelectorAll('#posts .post').length);
  const first = await count();
  await page.mouse.move(800, 500);
  for (let round = 0; round < 3; round++) {
    const before = await count();
    // Scrolled on by the wheel, as a person reads down, until the next page comes.
    await m.until(async () => { await page.mouse.wheel(0, 700); return (await count()) > before; }, { timeout: 8000, interval: 120, what: `page ${round + 2} of the feed` });
  }
  assert.ok((await count()) >= first * 3, 'three more pages of posts');
  await m.shoot(t, 'more-posts');
  await page.close();
});

test('scroll is kept across switches in the overlay', async () => {
  const docs = await m.open('docs.test', '/guide/getting-started');
  const docsTab = await frontId();
  await docs.mouse.move(800, 500);
  for (let i = 0; i < 6; i++) await docs.mouse.wheel(0, 200);
  const y = await m.until(async () => { const v = await docs.evaluate(() => scrollY); return v > 600 && v; }, { what: 'the docs scrolled' });
  await pause(200);
  const at = await docs.evaluate(() => scrollY);
  await m.open('noir.test', '/');
  await ui.click(tabRow(docsTab));
  await m.until(async () => (await frontId()) === docsTab, { what: 'the docs in front again' });
  assert.equal(await docs.evaluate(() => scrollY), at, `still at ${y}`);
});

test('no page bounce while blocking is on; the setting gives it back', async () => {
  const page = await m.open('noir.test', '/');
  const bounce = () => page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY);
  await m.until(async () => (await bounce()) === 'none', { what: 'no bounce' });
  await setSettings({ blockGestures: false });
  await m.until(async () => (await bounce()) === 'auto', { what: 'bounce back' });
  await setSettings({ blockGestures: true });
  await m.until(async () => (await bounce()) === 'none', { what: 'no bounce again' });
  await page.close();
});

test('sideways swipes can\'t leave the page; scrolling and a sideways scroller are untouched; the setting gives them back', async () => {
  const page = await m.open('shop.test', '/');
  await watchWheels(page);
  await page.mouse.move(800, 200);
  await page.mouse.wheel(-80, 0);
  assert.equal(await stopped(page), true, 'sideways on the page (Safari would go back): stopped');
  await page.mouse.wheel(0, 80);
  assert.equal(await stopped(page), false, 'scrolling: untouched');
  const carousel = page.locator('#carousel');
  await carousel.scrollIntoViewIfNeeded();
  const c = (await carousel.boundingBox())!;
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.wheel(120, 0);
  assert.equal(await stopped(page), false, 'over the carousel: it scrolls');
  await m.until(() => page.evaluate(() => document.getElementById('carousel')!.scrollLeft > 0), { what: 'the carousel scrolled' });
  // The setting off: sideways swipes are Safari's again.
  await setSettings({ blockGestures: false });
  await m.until(async () => { await page.mouse.move(800, 200); await page.mouse.wheel(-80, 0); return !(await stopped(page)); }, { what: 'sideways left alone with blocking off' });
  await setSettings({ blockGestures: true });
  await m.until(async () => { await page.mouse.move(800, 200); await page.mouse.wheel(-80, 0); return stopped(page); }, { what: 'stopped again' });
  await page.close();
});

test('pulling down at the top: the overlay draws the pull, armed, then the page reloads', async (t) => {
  const page = await m.open('harbor.test', '/');
  const tab = await frontId();
  await page.evaluate(() => { (window as PageWindow).__before = true; });
  const from = m.shell.received.length;
  const reloaded = page.waitForEvent('load', { timeout: 8000 });
  let drawnArmed = false;
  const watch = (async () => {
    const end = Date.now() + 4000;
    while (!drawnArmed && Date.now() < end) {
      drawnArmed = await ui.evaluate(() => !!document.querySelector('.gesture.pull.armed')).catch(() => false);
      if (drawnArmed) await m.shoot(t, 'armed');
      await pause(10);
    }
  })();
  await wheelRun(page, { dy: -12 });
  await reloaded;
  await watch;
  assert.equal(await page.evaluate(() => (window as PageWindow).__before), undefined, 'the page loaded again');
  const states = gestures(from).filter((g) => g.kind === 'pull' && g.tabId === tab).map((g) => g.state);
  assert.ok(states.includes('pulling'), `pulling told: ${states.join(' ')}`);
  assert.ok(states.includes('armed'), 'armed told');
  assert.ok(states.includes('trigger'), 'trigger told');
  assert.ok(drawnArmed, 'the overlay drew the pull, armed');
  await page.close();
});

test('the same pull scrolled down, a small one, or with the setting off: no reload', async () => {
  const page = await m.open('dispatch.test', '/2026/11/the-quiet-city');
  await page.evaluate(() => { (window as PageWindow).__before = true; scrollTo(0, 400); });
  await m.until(() => page.evaluate(() => scrollY === 400), { what: 'scrolled to 400' });
  const from = m.shell.received.length;
  // Back up to the top in the same gesture, then on: not a pull.
  await wheelRun(page, { dy: -14, n: 60 });
  await pause(500);
  assert.equal(await page.evaluate(() => (window as PageWindow).__before), true, 'not reloaded');
  await wheelRun(page, { dy: -12, n: 5 });
  await pause(500);
  assert.equal(await page.evaluate(() => (window as PageWindow).__before), true, 'a small pull: not reloaded');
  assert.ok(!gestures(from).some((g) => g.state === 'trigger'), 'nothing triggered');
  await setSettings({ pullToRefresh: false });
  await wheelRun(page, { dy: -12 });
  await pause(500);
  assert.equal(await page.evaluate(() => (window as PageWindow).__before), true, 'setting off: not reloaded');
  await setSettings({ pullToRefresh: true });
  await page.close();
});

test('a two-finger swipe: the overlay draws the edge badge, then back and forward', async (t) => {
  const page = await m.open('docs.test', '/guide/getting-started');
  const tab = await frontId();
  await page.click('nav.pager a.nx');
  await page.waitForURL(/installation/);
  await m.until(async () => (await m.tabs()).find((x) => x.id === tab)?.status === 'complete', { what: 'loaded' });
  const from = m.shell.received.length;
  let drawn: { back: boolean, armed: boolean } | null = null;
  const watch = (async () => {
    const end = Date.now() + 4000;
    while (!drawn && Date.now() < end) {
      drawn = await ui.evaluate(() => { const g = document.querySelector('.gesture.swipe'); return g ? { back: g.classList.contains('back'), armed: g.classList.contains('armed') } : null; }).catch(() => null);
      if (drawn) await m.shoot(t, 'swipe-back');
      await pause(10);
    }
  })();
  // Fingers moving right: back.
  await swipe(page, -12, /getting-started/);
  await watch;
  assert.ok((drawn as { back: boolean } | null)?.back, `the overlay drew the badge at the back edge: ${JSON.stringify(drawn)}`);
  assert.ok(gestures(from).some((g) => g.kind === 'swipe' && g.state === 'trigger' && g.direction < 0), 'a swipe back told');
  await m.until(async () => (await m.tabs()).find((x) => x.id === tab)?.status === 'complete', { what: 'loaded' });
  await swipe(page, 12, /installation/);
  await page.close();
});

test('no swipe over a sideways scroller, for a small one, toward no history, or with the setting off', async () => {
  const page = await m.open('shop.test', '/');
  const tab = await frontId();
  // A fresh tab: no history. The Navigation API says so, and nothing is drawn or done.
  let from = m.shell.received.length;
  await wheelRun(page, { dx: -12, n: 14 });
  await pause(400);
  assert.equal(new URL(page.url()).pathname, '/');
  assert.ok(!gestures(from).some((g) => g.kind === 'swipe' && g.state !== 'idle'), 'toward no history: nothing told');

  await page.goto(m.url('shop.test', '/p/canvas-tote'));
  await m.until(async () => (await m.tabs()).find((x) => x.id === tab)?.status === 'complete', { what: 'loaded' });
  await page.goBack();
  await page.waitForURL(m.url('shop.test', '/'));
  const carousel = page.locator('#carousel');
  await carousel.scrollIntoViewIfNeeded();
  await page.evaluate(() => { document.getElementById('carousel')!.scrollLeft = 300; });
  const c = (await carousel.boundingBox())!;
  from = m.shell.received.length;
  await wheelRun(page, { dx: 12, n: 14, x: c.x + c.width / 2, y: c.y + c.height / 2 });
  await pause(400);
  assert.equal(new URL(page.url()).pathname, '/', 'the carousel scrolled instead');
  await wheelRun(page, { dx: 12, n: 3, y: 120 });
  await pause(400);
  assert.equal(new URL(page.url()).pathname, '/', 'too small');
  assert.ok(!gestures(from).some((g) => g.kind === 'swipe' && g.state === 'trigger'), 'nothing triggered');
  await setSettings({ swipeNavigation: false });
  await wheelRun(page, { dx: 12, n: 14, y: 120 });
  await pause(400);
  assert.equal(new URL(page.url()).pathname, '/', 'setting off');
  await setSettings({ swipeNavigation: true });
  await page.close();
});
