// The next space comes in in its own theme (app/shared/ui/next-space.ts), in Margin's real page with the app's part played
// here: a still drawing of its whole window coming over the page's own as one sheet, plain plates where its windows go,
// its page area told with the switch, in front until the page has drawn that theme under it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Browser, type BrowserType, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { mountOverlay, stored } from './overlay-fixture.ts';
import { decodePng } from './page-card.ts';
import { themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { backgroundOf } from '../../extension/shared/space-background.ts';
import { themePackage } from '../../scripts/build.ts';
import { W } from '../ui/fixtures.ts';

type Space = { id: string, theme: string, color?: string, background?: object | null };
const SPACES: Space[] = [
  { id: 'home', theme: 'arcadia', color: '#6c5ce7' },
  { id: 'work', theme: 'liquid-glass', color: '#0984e3' },
  { id: 'side', theme: 'arcadia', color: '#00b894' },
];

/** The library as Margin.app says it with `at` the space shown: open tabs in each (its front row, `picks`) but `bare`. */
function library(spaces: Space[], at: string, settings: object = {}, split = '', bare = '') {
  const s: any = stored(false);
  const open = s.openTabs;
  s.spaces = spaces.map((sp, i) => ({ name: `Space ${i}`, emoji: '', ...sp }));
  s.settings = { ...s.settings, theme: 'arcadia', pageToolbar: false, spaceTransition: 'fade', ...settings };
  const base = Object.values(open.tabs as Record<string, any>)[0];
  open.tabs = {};
  open.tabSpace = {};
  const fronts: Record<string, string> = {};
  spaces.forEach((sp, i) => {
    if (sp.id === bare) return;
    for (const n of [0, 1]) {
      const id = 100 + i * 10 + n;
      open.tabs[id] = { ...base, id, index: i * 2 + n, url: `https://${sp.id}${n}.example/`, title: `${sp.id} page ${n}`, active: sp.id === at && n === 0, mid: `t-${id}`, lastActive: 10 - n };
      open.tabSpace[id] = sp.id;
    }
    fronts[sp.id] = `t-${100 + i * 10}`;
  });
  s.pins = []; s.folders = []; s.archive = [];
  const halves = spaces.findIndex((sp) => sp.id === split);
  s.splits = halves < 0 ? [] : [{ id: 'both', spaceId: split, panes: [`t-${100 + halves * 10}`, `t-${101 + halves * 10}`], ratio: 0.5 }];
  open.activeSpaceByWindow = { [W]: at };
  if ('activeSpaceByWindow' in s) s.activeSpaceByWindow = open.activeSpaceByWindow;
  return { ...s, picks: { spaces: fronts, afterClose: {}, splitWith: {} } };
}

/** Margin's page with the app played: a switch answered with that space's state, then its theme (`app.theme` false: held). */
async function mount(page: Page, { spaces = SPACES, settings = {}, split = '', bare = '' }: { spaces?: Space[], settings?: object, split?: string, bare?: string } = {}) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const packages = Object.fromEntries([...new Set(spaces.map((s) => s.theme))].map((id) => [id, themePackage(id)]));
  const states = Object.fromEntries(spaces.map((s) => [s.id, library(spaces, s.id, settings, split, bare)]));
  // (Before the page's first question for a theme, which isn't asked twice; and before a drawing is made: its root closed.)
  await page.evaluate((packages) => {
    const w = window as any, attach = Element.prototype.attachShadow;
    w.themePackage = (id: string) => (packages[id] ? JSON.stringify(packages[id]) : null);
    w.roots = new WeakMap();
    Element.prototype.attachShadow = function (o) { const r = attach.call(this, o); w.roots.set(this, r); return r; };
  }, packages);
  await mountOverlay(page);
  await page.evaluate(({ packages, states, spaces }) => {
    const w = window as any;
    w.app = {
      theme: true, answers: true,
      themeOf: (id: string) => packages[spaces.find((s: any) => s.id === id)!.theme],
      show(id: string) { w.send('state', { state: states[id] }); if (this.theme) w.send('theme', { theme: this.themeOf(id) }); },
      // Its windows placed at a page area: Margin's ground cut there (MarginWindowController.sayGroundHoles).
      place(g: any) {
        const { insets: i, container: c } = g;
        w.send('groundHoles', { holes: [{ rect: [i.left, i.top, c.width - i.left - i.right, c.height - i.top - i.bottom], radii: g.radii }] });
      },
      asked: [] as { spaceId: string, layout: any, at: number }[],
      layouts: [] as any[],
    };
    const own = w.webkit.messageHandlers.margin.postMessage;
    w.webkit.messageHandlers.margin.postMessage = async (m: any) => {
      if (m.op === 'send' && m.type === 'setSpace') {
        w.app.asked.push({ spaceId: m.payload.spaceId, layout: m.payload.layout ?? null, at: performance.now() });
        if (w.app.answers) setTimeout(() => { w.app.show(m.payload.spaceId); if (m.payload.layout) w.app.place(m.payload.layout); }, 0);
      }
      if (m.op === 'layout') w.app.layouts.push(m.geometry);
      return own(m);
    };
    w.app.show(spaces[0].id);
    w.rootOf = (el: Element) => w.roots.get(el.firstElementChild) as ShadowRoot;
    w.front = () => w.rootOf([...document.querySelectorAll('margin-next-space')].filter((el) => getComputedStyle(el).visibility === 'visible').sort((a, b) => Number(getComputedStyle(b).zIndex) - Number(getComputedStyle(a).zIndex))[0]);
    // (Its plates: the drawing's second part, one for each window.)
    w.plates = (root: ShadowRoot) => {
      const all = root.children[1] as HTMLElement, s = getComputedStyle(all);
      return s.display === 'none' ? [] : [...all.children].map((p) => { const r = p.getBoundingClientRect(); return { opacity: Number(s.opacity), color: getComputedStyle(p).backgroundColor, rect: [r.left, r.top, r.width, r.height].map(Math.round) }; });
    };
    w.layers = () => [...document.querySelectorAll('margin-next-space')].map((el) => {
      const root = w.rootOf(el), s = getComputedStyle(el);
      const pane = root.querySelector('[m-swipe="spaces"] .space-pane, [m-swipe="spaces"] .swipes');
      return { shown: s.visibility === 'visible', opacity: Number(s.opacity), scheme: s.colorScheme, x: Math.round(el.getBoundingClientRect().left), plates: w.plates(root), z: Number(s.zIndex), left: pane ? Math.round(pane.getBoundingClientRect().left) : null, text: root.textContent?.replace(/\s+/g, ' ') ?? '' };
    });
    w.look = () => {
      const el = document.querySelector('[m-swipe="spaces"]')!;
      (w.seen ??= []).push({
        at: performance.now(), asked: w.app.asked.length, page: Number(getComputedStyle(document.body).opacity),
        own: [...el.querySelectorAll('.space-pane')].map((p) => ({ left: Math.round(p.getBoundingClientRect().left), hidden: getComputedStyle(p).visibility === 'hidden', ghost: p.classList.contains('m-swipe-ghost'), text: p.textContent!.replace(/\s+/g, ' ') })),
        layers: w.layers(),
      });
    };
    // A two-finger swipe as Margin.app hands it to the page (DevHooks.swift devSwipe): toward the next space (1) or back.
    w.phase = (phase: string) => w.marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase }));
    w.frame = () => new Promise((r) => requestAnimationFrame(r));
    w.wheel = (dx: number) => {
      const r = document.querySelector('[m-swipe="spaces"]')!.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * 0.6;
      (document.elementFromPoint(x, y) ?? document.body).dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaX: dx, deltaY: 0, clientX: x, clientY: y }));
    };
    w.swipe = async (dir: number, moves = 10) => {
      w.phase('mayBegin'); w.phase('began');
      for (let i = 0; i < moves; i++) { await w.frame(); w.wheel(dir * (14 + i * 3)); }
      await w.frame();
    };
    w.lift = () => { w.phase('ended'); w.phase('momentum'); w.phase('momentumEnd'); };
  }, { packages, states, spaces });
  return errors;
}
const WAIT = { timeout: 8000 };
/** The space `id` drawn ahead in its own theme, nothing going on. (Its state is the page's at the touch.) */
const made = (page: Page, id = 'work') => page.waitForFunction((id) => {
  const w = window as any, { drawnAhead, swapsPending } = w.marginApp.stats();
  return !swapsPending && drawnAhead.some((d: any) => d.space === id && d.theme === w.app.themeOf(id).id);
}, id, WAIT);
/** The slide over, its space's own drawing in front, whole, in its place. */
const inFront = (page: Page) => page.waitForFunction(() => { const on = (window as any).layers().filter((l: any) => l.shown); return !document.querySelector('.m-swiping') && on.length === 1 && on[0].opacity === 1 && on[0].x === 0; }, undefined, WAIT);
/** Its windows seen in it: no plate left. */
const plateGone = (page: Page) => page.waitForFunction(() => (window as any).layers().every((l: any) => !l.shown || !l.plates.length), undefined, WAIT);
/** Nothing of a slide left: every drawing hidden and still, the page's own parts as they were. */
const atRest = (page: Page) => page.waitForFunction(() => !document.querySelector('.m-swiping, .m-swipe-ghost') && (window as any).layers().every((l: any) => !l.shown) && !(window as any).marginApp.stats().swapsPending, undefined, WAIT);

/** One page of the browser, Margin in it, no error in its script by the end. */
async function shown(browser: Browser, options: Parameters<typeof mount>[1], run: (page: Page) => Promise<void>, look: Parameters<Browser['newPage']>[0] = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, ...look });
  const errors = await mount(page, options);
  await run(page);
  assert.deepEqual(errors, []);
}
/** A browser for these pages, side by side. */
async function open(engine: BrowserType, runs: ((browser: Browser) => Promise<void>)[]) {
  const browser = await engine.launch({ headless: true });
  try { await Promise.all(runs.map((run) => run(browser))); } finally { await browser.close(); }
}

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);

// What the whole of it rests on: the drawing that came in and the theme drawn under it are the same picture, so it goes
// unseen. In the page's own light or dark, and in the other (a dark space from a light one: its own sheets, scheme-css.ts).
/** The second of `spaces` comes in from the first, on a page in light or dark (`page0`), in its `own`: then drawn by the page, the same. */
async function sameAsDrawn(browser: Browser, spaces: Space[], page0: 'light' | 'dark', own: 'light' | 'dark', settings: object = {}) {
  // (Three goes at most: those specks come some of the time, painted anew too; a theme drawn otherwise, each time.)
  let off = 0, most = 0, where = '';
  for (let go = 0; go < 3 && (!go || off > 12); go++) await shown(browser, { spaces, settings }, async (page) => {
    await made(page);
    await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1); w.lift(); });
    await inFront(page);
    await plateGone(page);
    assert.equal((await page.evaluate(() => (window as any).layers().find((l: any) => l.shown))).scheme, own);
    // (Where a window of the app's stands the page is cut through: nothing there.)
    const shot = async () => decodePng(await page.screenshot({ animations: 'disabled', caret: 'hide', omitBackground: true }));
    const apart = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3]));
    // (All of it painted anew: headless WebKit leaves specks at a glass panel's corners as what's over or under it changes.)
    const anew = () => page.evaluate(async () => { const w = window as any, root = document.documentElement; root.style.opacity = '0.99'; await w.frame(); await w.frame(); root.style.opacity = ''; await w.frame(); await w.frame(); });
    await anew();
    const ahead = await shot();
    // (Margin.app's web view takes the space's light or dark as it's switched to.)
    if (page0 !== own) await page.emulateMedia({ colorScheme: own });
    await page.evaluate(() => { const w = window as any; w.send('theme', { theme: w.app.themeOf('work') }); });
    await atRest(page);
    await anew();
    const drawn = await shot();
    // (A gradient's hard stop falls on one side of a row or the other as WebKit paints it anew, Aero's gloss: that
    // row alone, its colour one from the row above's to the row below's. Anything moved by a pixel has more rows than one apart.)
    const between = (p: (x: number, y: number) => ArrayLike<number>, x: number, y: number) => [0, 1, 2, 3].every((c) => p(x, y)[c] >= Math.min(p(x, y - 1)[c], p(x, y + 1)[c]) - 6
      && p(x, y)[c] <= Math.max(p(x, y - 1)[c], p(x, y + 1)[c]) + 6);
    const stop = (x: number, y: number) => y > 0 && y < 719 && [y - 1, y + 1].every((r) => apart(ahead(x, r), drawn(x, r)) <= 3) && between(ahead, x, y) && between(drawn, x, y);
    off = most = 0;
    for (let y = 0; y < 720; y++) {
      const others: number[] = [];
      let stops = 0;
      for (let x = 0; x < 1280; x++) if (apart(ahead(x, y), drawn(x, y)) > 3) { if (stop(x, y)) stops++; else others.push(x); }
      if (stops > 40) continue; // (such a row, the letters over it too)
      for (const x of others) { off++; const a = ahead(x, y), b = drawn(x, y); if (apart(a, b) > most) { most = apart(a, b); where = `${x},${y}: ${a} then ${b}`; } }
    }
  }, { colorScheme: page0 });
  assert.ok(off <= 12, `${spaces[0].theme} (${page0}) to ${spaces[1].theme} (${own}): ${off} pixels change as the theme is drawn, the most at ${where}`);
}

for (const [name, engine] of ENGINES) {
  for (const id of themesInScope(PACKAGE_THEMES, (t) => t)) {
    test(`${id} comes in as Margin draws it, in light, in dark and from one to the other, ${name}`, { skip: absent(engine) }, async () => {
      const from = id === 'arcadia' ? 'material' : 'arcadia';
      const cases = [['light', 'light'], ['dark', 'dark'], ['light', 'dark'], ['dark', 'light']] as const;
      await open(engine, cases.map(([page0, own]) => async (browser) => {
        const spaces: Space[] = [{ id: 'home', theme: from, color: '#6c5ce7' }, { id: 'work', theme: id, color: '#0984e3', background: page0 === own ? null : backgroundOf({ colors: [own === 'dark' ? '#20304a' : '#dbe9ff'], appearance: own }) }];
        await sameAsDrawn(browser, spaces, page0, own);
      }));
    });
  }
}

// Margin's own options, chosen for a theme in the theme store (ui/theme-options.ts), change its sheet and its light or dark:
// the drawing that comes in has them too, and one made before they were chosen.
const CHOSEN = { dots: { marginScheme: 'dark', marginText: 'larger', marginAccent: '#cc3366' }, 'liquid-glass': { marginScheme: 'light', marginRows: 'roomy', marginCorners: 'square' } };
for (const [name, engine] of ENGINES) {
  test(`a theme with options chosen in the theme store comes in with them, in its own light or dark, ${name}`, { skip: absent(engine) }, async () => {
    const spaces = (theme: string): Space[] => [{ id: 'home', theme: 'arcadia', color: '#6c5ce7' }, { id: 'work', theme, color: '#0984e3', background: null }];
    await open(engine, [
      (browser) => sameAsDrawn(browser, spaces('dots'), 'light', 'dark', { themes: CHOSEN }),
      (browser) => sameAsDrawn(browser, spaces('dots'), 'dark', 'dark', { themes: CHOSEN }),
      (browser) => sameAsDrawn(browser, spaces('liquid-glass'), 'dark', 'light', { themes: CHOSEN }),
      (browser) => shown(browser, { spaces: spaces('dots') }, async (page) => {
        await made(page);
        const chosen = Object.fromEntries(['home', 'work'].map((id) => [id, library(spaces('dots'), id, { themes: CHOSEN })]));
        await page.evaluate(async (states) => { const w = window as any; w.app.theme = false; w.app.show = (id: string) => w.send('state', { state: states[id] }); w.app.show('home'); await w.swipe(1); w.lift(); }, chosen);
        await inFront(page);
        const now = await page.evaluate(() => { const w = window as any, el = [...document.querySelectorAll('margin-next-space')].find((e) => getComputedStyle(e).visibility === 'visible')!; const row = w.rootOf(el).querySelector('.tab .title, .row .title, [m-swipe="spaces"] .title'); return [getComputedStyle(el).colorScheme, parseFloat(getComputedStyle(row).fontSize)]; });
        assert.equal(now[0], 'dark');
        assert.ok((now[1] as number) > 13.5, `its larger text: ${now[1]}`);
      }, { colorScheme: 'light' }),
    ]);
  });

  test(`an option chosen for the theme shown: what lights up under the pointer still does, ${name}`, { skip: absent(engine) }, async () => {
    await open(engine, [(browser) => shown(browser, {}, async (page) => {
      // (Margin.app says where the pointer is: the theme's own `:hover` is `[m-hover]` in its sheets, ui/control-rules.ts.)
      const rules = () => page.evaluate(() => { const css = document.adoptedStyleSheets.map((s) => [...s.cssRules].map((r) => r.cssText).join('\n')).join('\n'); return { own: (css.match(/:hover(?![\w-])/g) ?? []).length, said: (css.match(/\[m-hover\]/g) ?? []).length }; });
      const before = await rules();
      assert.ok(before.said > 20 && before.own === 0, JSON.stringify(before));
      await page.evaluate((state) => (window as any).send('state', { state }), library(SPACES, 'home', { themes: { arcadia: { marginText: 'larger' } } }));
      await page.waitForFunction(() => [...document.adoptedStyleSheets].length > 0 && parseFloat(getComputedStyle(document.querySelector('[m-swipe="spaces"] .title')!).fontSize) > 13.5, undefined, WAIT);
      assert.deepEqual(await rules(), before);
    })]);
  });
}

// How it comes in, one engine's page a case. `watch` reads every frame of what's done: the drawing in front, the page's
// own list, what's been asked of the app.
type Drawing = { shown: boolean, opacity: number, x: number, z: number, left: number | null, text: string, plates: { opacity: number, color: string, rect: number[] }[] };
type Seen = { at: number, own: { left: number, hidden: boolean, ghost: boolean, text: string }[], layers: Drawing[], page: number, asked: number };
const WIDE = 1280;
const watching = (page: Page) => page.evaluate(() => {
  const w = window as any;
  w.seen = [];
  const each = () => { if (!w.seen) return; w.look(); requestAnimationFrame(each); };
  requestAnimationFrame(each);
});
const seen = (page: Page): Promise<Seen[]> => page.evaluate(() => { const w = window as any, list = w.seen; w.seen = null; return list; });
/** What's left on the page after a slide: nothing. */
async function nothingLeft(page: Page, space: string) {
  await atRest(page);
  const left = await page.evaluate(() => {
    const w = window as any, el = document.querySelector('[m-swipe="spaces"]') as HTMLElement;
    return {
      layers: document.querySelectorAll('margin-next-space').length, body: document.body.style.opacity, holds: w.marginApp.host?.layoutHeld ?? false,
      panes: [...el.querySelectorAll<HTMLElement>('.space-pane, .swipes')].map((p) => [p.style.visibility, p.style.transform, p.style.animation].join('')).join(''),
      swipe: [...el.style].filter((k) => k.startsWith('--m-swipe')),
      wide: getComputedStyle(el).overflow,
    };
  });
  assert.ok(left.layers <= 2, `${left.layers} drawings kept`);
  assert.deepEqual({ body: left.body, panes: left.panes, swipe: left.swipe }, { body: '', panes: '', swipe: [] });
  const shown = await page.evaluate(() => (window as any).marginApp.stats().themeDrawn);
  assert.equal(shown, SPACES.find((s) => s.id === space)!.theme);
}

const HOW: Record<string, (browser: Browser, name: string) => Promise<void>> = {
  'a swipe: the whole window over the one shown, which stays as it is, its windows asked for at its own page area': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await page.evaluate(() => (window as any).send('toolbarTint', { tabId: 110, url: 'https://work0.example/', color: '#123456' }));
    await watching(page);
    await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1, 14); w.lift(); });
    await inFront(page);
    await plateGone(page);
    const all = await seen(page), slide = all.filter((s) => s.layers[0]?.shown && s.layers[0].x > 0);
    assert.ok(new Set(slide.map((s) => s.layers[0].x)).size >= 5, 'it slides');
    slide.reduce((a, b) => { assert.ok(b.layers[0].x <= a.layers[0].x + 1, `it only comes in: ${a.layers[0].x} then ${b.layers[0].x}`); return b; });
    for (const s of slide) {
      const [it] = s.layers;
      assert.equal(it.opacity, 1, 'never half there');
      // (Two reads of a moving picture, so a pixel or two apart now and then.)
      assert.ok(Math.abs((it.left! - it.x) - (slide[0].layers[0].left! - slide[0].layers[0].x)) <= 2, 'its list with its window');
      assert.deepEqual([s.own.length, s.own[0].left, s.page], [1, all[0].own[0].left, 1], 'what it comes over stays');
      // Its page is a plain plate in the page's own colour, no window there yet.
      assert.deepEqual(it.plates.map((p) => [p.opacity, p.color]), [[1, 'rgb(18, 52, 86)']]);
    }
    const first = all.find((s) => s.asked)!;
    assert.ok(first.layers[0].x <= WIDE * 0.1, `asked for once it's nearly in: ${first.layers[0].x}`);
    // (In front, whole, the page's own drawing out of sight under it: another theme's bar never through its page area.)
    assert.equal(all.at(-1)!.page, 0);
    assert.match(all.at(-1)!.layers[0].text, /work page 0/);
    // A press on it does nothing: it's a drawing.
    const before = await page.evaluate(() => (window as any).requests.length);
    await page.mouse.click(70, 640);
    await page.mouse.click(120, 250);
    assert.equal(await page.evaluate(() => (window as any).requests.length), before);
    const asked = await page.evaluate(() => (window as any).app.asked);
    assert.deepEqual(asked.map((a: any) => a.spaceId), ['work']);
    // (Said to be for a hosted window, before the app hosts one: it places none at an area that isn't.)
    assert.deepEqual([asked[0].layout.pageHosted, await page.evaluate(() => (window as any).app.layouts.at(-1).pageHosted)], [true, true]);
    // (Where its plate was is where its window is put.)
    const { insets: n, container: c } = asked[0].layout;
    assert.deepEqual([n.left, n.top, c.width - n.left - n.right, c.height - n.top - n.bottom].map(Math.round), slide.at(-1)!.layers[0].plates[0].rect.map((v, i) => (i ? v : v - slide.at(-1)!.layers[0].x)));
    await page.evaluate(() => { const w = window as any; w.send('theme', { theme: w.app.themeOf('work') }); });
    await nothingLeft(page, 'work');
    // Where its windows were put is where its theme has them.
    const told = await page.evaluate(() => (window as any).app.layouts.at(-1));
    assert.deepEqual([asked[0].layout.insets, asked[0].layout.radii], [told.insets, told.radii]);
  }),
  'back to the space before: uncovered from its sidebar on, whichever side that is': async (browser) => {
    for (const side of ['left', 'right'] as const) await shown(browser, { spaces: side === 'left' ? [SPACES[1], SPACES[0]] : SPACES, settings: { sidebarSide: side } }, async (page) => {
      if (side === 'left') { await page.evaluate(() => (window as any).app.show('home')); await atRest(page); }
      await made(page);
      await page.evaluate(async (dir) => { const w = window as any; await w.swipe(dir, 6); w.look(); w.swiped = w.seen[0]; w.seen = null; }, side === 'left' ? -1 : 1);
      const { layers: [it], own } = await page.evaluate(() => (window as any).swiped as Seen);
      const home = own[0].left;
      assert.ok(it.shown && Math.abs(it.x) > 300 && Math.sign(it.x) === (side === 'left' ? -1 : 1), `its edge on its way: ${it.x}`);
      assert.ok(Math.abs(it.left! - home) <= 100, `its list nearly in its place: ${it.left}, ${home} at rest`);
      await page.evaluate(() => (window as any).lift());
      await nothingLeft(page, 'work');
    });
  },
  'a click: the same slide, its windows asked for once it\'s nearly in': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await watching(page);
    await page.evaluate(() => { const w = window as any; document.addEventListener('click', () => { w.clicked = performance.now(); }, { capture: true, once: true }); });
    await page.locator('.chip[data-space-id="work"]').click();
    await page.waitForFunction(() => (window as any).app.asked.length, undefined, WAIT);
    await page.waitForFunction(() => (window as any).marginApp.stats().themeDrawn === 'liquid-glass', undefined, WAIT);
    await nothingLeft(page, 'work');
    const all = await seen(page), { from, asked, swaps } = await page.evaluate(() => { const w = window as any; return { from: w.clicked, asked: w.app.asked, swaps: w.marginApp.stats().themeSwaps }; });
    assert.ok(asked[0].at - from >= 140, `asked ${Math.round(asked[0].at - from)} ms after the click`);
    assert.ok(new Set(all.filter((s) => s.layers[0]?.shown).map((s) => s.layers[0].x)).size >= 5, 'slid in, not put there');
    assert.equal(swaps.at(-1).motion, 'slide'); // (drawn under it, never a second transition)
  }),
  'caught on its way and swiped back, before the app has answered: the space swiped back to comes over it': async (browser) => {
    for (const moves of [6, 12]) await shown(browser, {}, async (page) => {
      await made(page);
      const { then, back } = await page.evaluate(async (moves) => {
        const w = window as any, look = () => { w.seen = null; w.look(); const [at] = w.seen; w.seen = null; return at; };
        w.app.answers = false;
        await w.swipe(1, moves); w.lift();
        for (let i = 0; i < 4; i++) await w.frame();
        w.phase('mayBegin'); w.phase('began');
        await w.frame();
        const then = look();
        for (let i = 0; i < 12; i++) { await w.frame(); w.wheel(-30); }
        for (let i = 0; i < 14; i++) await w.frame(); // (what was caught past the middle in its place by itself)
        const back = look();
        w.app.answers = true;
        w.lift();
        return { then, back } as { then: Seen, back: Seen };
      }, moves);
      const on = (at: Seen) => at.layers.filter((l) => l.shown).sort((a, b) => a.z - b.z);
      assert.ok(on(then).some((l) => /work page 0/.test(l.text) && l.x < WIDE), 'held where it was caught');
      // (Caught past the middle it's in: the space before comes over it; before the middle it goes back off.)
      const top = on(back).at(-1)!;
      if (moves > 10) assert.deepEqual([/home page 0/.test(top.text), on(back)[0].x, top.x < 0 && top.x > -WIDE], [true, 0, true]);
      await nothingLeft(page, 'home');
      // (Asked back, if it had been left.)
      const asked = (await page.evaluate(() => (window as any).app.asked)).map((a: any) => a.spaceId);
      assert.ok(!asked.length || asked.at(-1) === 'home', `${asked}`);
    });
  },
  'on from a space still in front, before its theme has come: the next over it, in the page\'s own theme too, which then goes by itself': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1); w.lift(); });
    await inFront(page);
    await watching(page);
    await page.evaluate(async () => { const w = window as any; await w.swipe(1); w.lift(); });
    await page.waitForFunction(() => (window as any).app.asked.at(-1).spaceId === 'side', undefined, WAIT);
    await atRest(page);
    const all = await seen(page), going = all.filter((s) => s.layers.filter((l) => l.shown).length === 2);
    assert.ok(going.length >= 5, 'one over the other');
    for (const s of going) {
      const [under, over] = s.layers.filter((l) => l.shown).sort((a, b) => a.z - b.z);
      assert.deepEqual([/work page 0/.test(under.text), under.x, /side page 0/.test(over.text), s.page], [true, 0, true, 0]);
    }
    await nothingLeft(page, 'side');
  }),
  'on to a space in the theme in front: its list alone, as within one theme': (browser) => shown(browser, { spaces: SPACES.map((s) => (s.id === 'side' ? { ...s, theme: 'liquid-glass' } : s)) }, async (page) => {
    await made(page);
    await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1); w.lift(); });
    await inFront(page);
    await plateGone(page);
    await watching(page);
    await page.evaluate(async () => { const w = window as any; w.app.theme = true; await w.swipe(1); w.lift(); });
    await page.waitForFunction(() => (window as any).app.asked.at(-1).spaceId === 'side', undefined, WAIT);
    await atRest(page);
    const going = (await seen(page)).filter((s) => s.layers.filter((l) => l.shown).length === 2);
    assert.ok(going.length >= 5, 'both seen on the way');
    for (const s of going) for (const l of s.layers.filter((l) => l.shown)) assert.deepEqual([l.x, l.plates], [0, []], 'the windows stay in place');
    assert.ok(new Set(going.map((s) => s.layers.find((l) => l.shown && /side page 0/.test(l.text))!.left)).size >= 4, 'the list slides');
    await nothingLeft(page, 'work');
  }),
  'let go back where it was: nothing asked, the page as before': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await page.evaluate(async () => { const w = window as any; await w.swipe(1, 4); w.look(); w.swiped = w.seen[0]; w.seen = null; await w.swipe(-1, 2); w.lift(); });
    assert.ok((await page.evaluate(() => (window as any).swiped as Seen)).layers[0].x < WIDE);
    await nothingLeft(page, 'home');
    assert.deepEqual(await page.evaluate(() => (window as any).app.asked), []);
  }),
  'to a split: a plate for each window, its own ground between them, asked for as it lands': async (browser) => {
    for (const background of [null, backgroundOf({ colors: ['#0984e3'], appearance: 'light' })]) {
      const spaces = SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'carbon', background } : s));
      await shown(browser, { spaces, split: 'work' }, async (page) => {
        await made(page);
        await watching(page);
        // (The app holds the whole screen still while it lays a split out: asked for once nothing would be seen to stop.)
        await page.evaluate(async () => { const w = window as any; w.app.theme = false; w.app.place = () => {}; await w.swipe(1); w.lift(); });
        await page.waitForFunction(() => (window as any).app.asked.length === 1, undefined, WAIT);
        const all = await seen(page), first = all.find((s) => s.asked)!;
        assert.ok(first.layers[0].x <= 12, `asked for ${first.layers[0].x} px from its place`);
        const slide = all.filter((s) => s.layers[0]?.shown && s.layers[0].x > 0);
        assert.ok(slide.length >= 5 && slide.every((s) => s.layers[0].plates.length === 2), 'both from the first');
        const panes: number[][] = await page.evaluate(() => (window as any).app.asked[0].layout.panes.map((p: any) => p.rect.map(Math.round)));
        // (Across, WebKit says where each is at the moment it's asked: some pixels on from one to the next.)
        for (const { layers: [l] } of slide) for (const [n, p] of l.plates.entries()) assert.ok(p.rect.every((v, i) => Math.abs((i ? v : v - l.x) - panes[n][i]) <= (i % 2 ? 1 : 8)), `${p.rect} at ${l.x}, ${panes[n]}`);
        await inFront(page);
        const [a, b] = panes, clip = { x: Math.round((a[0] + a[2] + b[0]) / 2), y: Math.round(a[1] + a[3] / 2), width: 1, height: 1 };
        const pixel = async () => decodePng(await page.screenshot({ clip }))(0, 0).slice(0, 3);
        const between = await pixel();
        await page.evaluate((panes) => { const w = window as any; w.send('groundHoles', { holes: panes.map((rect) => ({ rect, radii: [0, 0, 0, 0] })) }); }, panes);
        await plateGone(page);
        assert.deepEqual(await pixel(), between, 'the ground between them is the next one\'s from the first');
        const seenThrough = decodePng(await page.screenshot({ clip: { x: a[0] + 40, y: a[1] + 40, width: 1, height: 1 }, omitBackground: true }))(0, 0);
        assert.equal(seenThrough[3], 0, 'and each window is seen through its own hole');
      });
    }
  },
  'the app slow to switch: the page area as it was meanwhile, then the next one\'s own loader over its own': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await page.evaluate(async () => { const w = window as any; w.app.answers = w.app.theme = false; await w.swipe(1); w.lift(); });
    await inFront(page);
    // (Its plate stands where its window will: never the space before, nor the window's bare ground.)
    assert.deepEqual(await page.evaluate(() => { const w = window as any, [l] = w.layers().filter((l: any) => l.shown); return [getComputedStyle(document.body).opacity, l.plates.length]; }), ['0', 1]);
    const at = await page.evaluate(async () => {
      const w = window as any;
      w.app.show('work');
      w.send('pageState', { state: 'loading', label: 'Safari' });
      w.send('pageQuiet', { fills: [{ item: 't-110', color: '#123456' }], after: 5 });
      await w.frame();
      const root = w.front() as ShadowRoot;
      const quiet = root.querySelector('m-page-quiet')!, box = quiet.getBoundingClientRect();
      const { insets: i, container: c } = w.app.asked[0].layout;
      return { page: getComputedStyle(document.body).opacity, color: getComputedStyle(quiet).backgroundColor, box: [box.left, box.top, box.right, box.bottom], area: [i.left, i.top, c.width - i.right, c.height - i.bottom] };
    });
    assert.deepEqual([at.page, at.color, at.box], ['0', 'rgb(18, 52, 86)', at.area]);
  }),
  'a space with nothing in front: the windows shown stay, and Settings goes for the launcher': async (browser) => {
    for (const hosted of [true, false]) await shown(browser, { bare: 'work' }, async (page) => {
      await page.evaluate((on) => (window as any).send('pageHosted', { on }), hosted);
      if (!hosted) await page.evaluate(() => { const w = window as any; w.send('marginPage', { page: 'settings' }); w.send('pageState', { state: 'empty' }); });
      await made(page);
      const see = () => page.evaluate(() => {
        const root = (window as any).front() as ShadowRoot;
        return { plates: (window as any).plates(root).length, state: root.querySelector('[m-page-state]')?.getAttribute('m-page-state'), launcher: !!root.querySelector('m-launcher')?.childElementCount };
      });
      await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1); });
      const before = await see();
      await page.evaluate(() => (window as any).lift());
      await inFront(page);
      await plateGone(page);
      const told = await page.evaluate(() => (window as any).app.asked[0].layout.pageHosted);
      const seen = hosted ? { state: 'shown', launcher: false } : { state: 'empty', launcher: true };
      assert.deepEqual({ before, after: await see(), told }, { before: { plates: hosted ? 1 : 0, ...seen }, after: { plates: 0, ...seen }, told: hosted }, `${hosted}`);
    });
  },
  'its theme never comes: the drawing goes by itself': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1); w.lift(); });
    await inFront(page);
    await atRest(page);
    assert.equal(await page.evaluate(() => document.body.style.opacity), '');
  }),
  'every space its own theme: two drawings kept at most': (browser) => {
    const spaces = ['arcadia', 'liquid-glass', 'material', 'pixel', 'aqua'].map((theme, i) => ({ id: `s${i}`, theme, color: '#0984e3' }));
    return shown(browser, { spaces }, async (page) => {
      for (const [i, s] of [...spaces.slice(1), ...spaces.slice(0, -1).reverse()].entries()) {
        await made(page, s.id);
        const back = i >= spaces.length - 1;
        await page.evaluate(async (dir) => { const w = window as any; await w.swipe(dir); w.lift(); }, back ? -1 : 1);
        await page.waitForFunction((theme) => (window as any).marginApp.stats().themeDrawn === theme, s.theme, WAIT);
        await atRest(page);
        assert.ok(await page.evaluate(() => document.querySelectorAll('margin-next-space').length) <= 2);
      }
      const swaps = await page.evaluate(() => (window as any).marginApp.stats().themeSwaps.map((x: any) => x.motion));
      assert.deepEqual(swaps, Array(8).fill('slide'));
    });
  },
};
for (const [how, settings, look] of [['another transition chosen', { spaceTransition: 'circle' }, {}], ['less motion asked for', {}, { reducedMotion: 'reduce' }]] as const) {
  HOW[`${how}: none drawn, the switch as it was`] = (browser) => shown(browser, { settings }, async (page) => {
    await page.evaluate(async () => { const w = window as any; await w.swipe(1); w.lift(); });
    await page.waitForFunction(() => (window as any).marginApp.stats().themeDrawn === 'liquid-glass', undefined, WAIT);
    await atRest(page);
    assert.equal(await page.evaluate(() => document.querySelectorAll('margin-next-space').length), 0);
  }, look);
}
for (const [name, engine] of ENGINES) {
  for (const [what, run] of Object.entries(HOW)) test(`${what}, ${name}`, { skip: absent(engine) }, () => open(engine, [(browser) => run(browser, name)]));
}
