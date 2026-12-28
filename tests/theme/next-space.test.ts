// The next space comes in in its own theme (app/shared/ui/next-space.ts), in Margin's real page with the app's part played
// here: a still drawing of it over the page's own, moved and faded in by the slide, its page area told with the switch,
// in front until the page has drawn that theme under it.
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
    w.layers = () => [...document.querySelectorAll('margin-next-space')].map((el) => {
      const root = w.roots.get(el) as ShadowRoot, s = getComputedStyle(el);
      const pane = root.querySelector('[m-swipe="spaces"] .space-pane, [m-swipe="spaces"] .swipes');
      return { shown: s.visibility === 'visible', opacity: Number(s.opacity), scheme: s.colorScheme, left: pane ? Math.round(pane.getBoundingClientRect().left) : null, text: root.textContent?.replace(/\s+/g, ' ') ?? '' };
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
/** The slide over, its space's own drawing in front, whole. */
const inFront = (page: Page) => page.waitForFunction(() => !document.querySelector('.m-swiping') && (window as any).layers().some((l: any) => l.shown && l.opacity === 1), undefined, WAIT);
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
  await shown(browser, { spaces, settings }, async (page) => {
    await made(page);
    await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1); w.lift(); });
    await inFront(page);
    assert.equal((await page.evaluate(() => (window as any).layers().find((l: any) => l.shown))).scheme, own);
    // (Where a window of the app's stands the page is cut through: nothing there.)
    const shot = async () => decodePng(await page.screenshot({ animations: 'disabled', caret: 'hide', omitBackground: true }));
    const ahead = await shot();
    // (Margin.app's web view takes the space's light or dark as it's switched to.)
    if (page0 !== own) await page.emulateMedia({ colorScheme: own });
    await page.evaluate(() => { const w = window as any; w.send('theme', { theme: w.app.themeOf('work') }); });
    await atRest(page);
    // (All of it painted anew: headless WebKit leaves specks at a glass panel's corners as the drawing over it goes.)
    await page.evaluate(async () => { const w = window as any, root = document.documentElement; root.style.opacity = '0.99'; await w.frame(); await w.frame(); root.style.opacity = ''; await w.frame(); await w.frame(); });
    const drawn = await shot();
    const apart = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3]));
    // (A gradient's hard stop falls on one side of a row or the other as WebKit paints it anew, Aero's gloss: that
    // row alone, its colour the one's beside it. Anything moved by a pixel has more rows than one apart.)
    const stop = (x: number, y: number) => y > 0 && y < 719 && [y - 1, y + 1].every((r) => apart(ahead(x, r), drawn(x, r)) <= 3)
      && [y - 1, y + 1].some((r) => apart(ahead(x, y), ahead(x, r)) <= 6) && [y - 1, y + 1].some((r) => apart(drawn(x, y), drawn(x, r)) <= 6);
    let off = 0, most = 0, where = '';
    for (let y = 0; y < 720; y++) for (let x = 0; x < 1280; x++) {
      const a = ahead(x, y), b = drawn(x, y), d = apart(a, b);
      if (d > 3 && !stop(x, y)) { off++; if (d > most) { most = d; where = `${x},${y}: ${a} then ${b}`; } }
    }
    assert.ok(off <= 12, `${spaces[0].theme} (${page0}) to ${spaces[1].theme} (${own}): ${off} pixels change as the theme is drawn, the most at ${where}`);
  }, { colorScheme: page0 });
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
        const now = await page.evaluate(() => { const w = window as any, el = [...document.querySelectorAll('margin-next-space')].find((e) => getComputedStyle(e).visibility === 'visible')!; const row = w.roots.get(el).querySelector('.tab .title, .row .title, [m-swipe="spaces"] .title'); return [getComputedStyle(el).colorScheme, parseFloat(getComputedStyle(row).fontSize)]; });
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
type Seen = { at: number, own: { left: number, hidden: boolean, ghost: boolean, text: string }[], layers: { shown: boolean, opacity: number, left: number | null, text: string }[], page: number, asked: number };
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
  'a swipe: beside the space shown, in by two thirds of the way, its windows asked for at its own page area': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await watching(page);
    await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1, 14); w.lift(); });
    await inFront(page);
    const all = await seen(page), slide = all.filter((s) => s.layers[0]?.shown && s.own.length);
    const width = slide[0].layers[0].left! - slide[0].own[0].left;
    assert.ok(width > 200, `a whole list apart: ${width}`);
    for (const s of slide.filter((x) => x.own[0].left < 0)) assert.ok(Math.abs(s.layers[0].left! - s.own[0].left - width) <= 24, `together: ${s.layers[0].left} beside ${s.own[0].left}, ${width} apart`);
    slide.reduce((a, b) => { assert.ok(b.layers[0].opacity >= a.layers[0].opacity - 0.02, `it only comes in: ${a.layers[0].opacity} then ${b.layers[0].opacity}`); return b; });
    assert.ok(new Set(slide.map((s) => s.layers[0].opacity)).size >= 5, 'faded in, not put there');
    const first = all.find((s) => s.asked)!;
    assert.ok(first.layers[0].opacity >= 0.85, `asked for once it's as good as in: ${first.layers[0].opacity}`);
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
    await page.evaluate(() => { const w = window as any; w.send('theme', { theme: w.app.themeOf('work') }); });
    await nothingLeft(page, 'work');
    // Where its windows were put is where its theme has them.
    const told = await page.evaluate(() => (window as any).app.layouts.at(-1));
    assert.deepEqual([asked[0].layout.insets, asked[0].layout.radii], [told.insets, told.radii]);
  }),
  'a click: the same slide, faded in by the clock, its windows asked for once it\'s nearly in': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await watching(page);
    await page.evaluate(() => { const w = window as any; document.addEventListener('click', () => { w.clicked = performance.now(); }, { capture: true, once: true }); });
    await page.locator('.chip[data-space-id="work"]').click();
    await page.waitForFunction(() => (window as any).app.asked.length, undefined, WAIT);
    await page.waitForFunction(() => (window as any).marginApp.stats().themeDrawn === 'liquid-glass', undefined, WAIT);
    await nothingLeft(page, 'work');
    const all = await seen(page), { from, asked, swaps } = await page.evaluate(() => { const w = window as any; return { from: w.clicked, asked: w.app.asked, swaps: w.marginApp.stats().themeSwaps }; });
    assert.ok(asked[0].at - from >= 140, `asked ${Math.round(asked[0].at - from)} ms after the click`);
    assert.ok(new Set(all.filter((s) => s.layers[0]?.shown).map((s) => s.layers[0].opacity)).size >= 4, 'faded in, not put there');
    assert.equal(swaps.at(-1).motion, 'slide'); // (drawn under it, never a second transition)
  }),
  'caught on its way and swiped back, before the app has answered: the list swiped back to comes in': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await page.evaluate(async () => {
      const w = window as any;
      w.app.answers = false;
      await w.swipe(1); w.lift();
      const at = performance.now();
      while (performance.now() - at < 60) await w.frame();
      await w.swipe(-1);
      w.look(); w.swiped = w.seen[0]; w.seen = null;
      w.app.answers = true;
      w.lift();
    });
    const at: Seen = await page.evaluate(() => (window as any).swiped);
    const ghost = at.own.find((p) => p.ghost && /Space 0/.test(p.text)), own = at.own.find((p) => !p.ghost);
    assert.ok(ghost && !ghost.hidden, 'the space swiped back to is drawn');
    assert.match(ghost!.text, /home page 0/);
    assert.ok(own!.hidden, 'the space swiped from is seen once, in its own drawing');
    await nothingLeft(page, 'home');
    assert.equal(await page.evaluate(() => (window as any).app.asked.at(-1).spaceId), 'home');
  }),
  'on from a space still in front, before its theme has come: over it, to the next and back': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1); w.lift(); });
    await inFront(page);
    await watching(page);
    await page.evaluate(async () => { const w = window as any; w.app.theme = true; await w.swipe(1); w.lift(); });
    await page.waitForFunction(() => (window as any).app.asked.at(-1).spaceId === 'side', undefined, WAIT);
    await atRest(page);
    const all = await seen(page);
    const going = all.filter((s) => s.own.length > 1);
    assert.ok(going.length, 'the next one comes in as the page\'s own');
    for (const s of going) assert.ok(s.own.filter((p) => !p.hidden).every((p) => /Space 2/.test(p.text)), 'and no other of its lists is seen');
    await nothingLeft(page, 'side');
  }),
  'let go back where it was: nothing asked, the page as before': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await page.evaluate(async () => { const w = window as any; await w.swipe(1, 4); w.look(); w.swiped = w.seen[0]; w.seen = null; await w.swipe(-1, 2); w.lift(); });
    assert.ok((await page.evaluate(() => (window as any).swiped as Seen)).layers[0].opacity > 0);
    await nothingLeft(page, 'home');
    assert.deepEqual(await page.evaluate(() => (window as any).app.asked), []);
  }),
  'a split\'s windows are asked for as the slide lands (the screen stands still while they\'re laid out)': (browser) => shown(browser, { split: 'side' }, async (page) => {
    await made(page);
    await watching(page);
    await page.evaluate(async () => { const w = window as any; await w.swipe(1); w.lift(); });
    await page.waitForFunction(() => (window as any).app.asked.length === 1 && (window as any).marginApp.stats().themeDrawn === 'liquid-glass', undefined, WAIT);
    await atRest(page);
    await page.evaluate(async () => { const w = window as any; await w.swipe(1); w.lift(); });
    await page.waitForFunction(() => (window as any).app.asked.length === 2, undefined, WAIT);
    await atRest(page);
    const all = await seen(page);
    const place = (n: number, id: RegExp) => { const s = all.find((x) => x.asked === n)!, l = s.layers.find((x) => x.shown && id.test(x.text)), g = s.own.find((p) => p.ghost && id.test(p.text)); return { left: l?.left ?? g?.left ?? null, end: all.at(-1)!.own[0].left }; };
    const split = place(2, /Space 2/);
    assert.ok(split.left === null || Math.abs(split.left - split.end) <= 12, `asked for ${split.left} px along, landed at ${split.end}`);
  }),
  'the app slow to switch: the page area as it was meanwhile, then the next one\'s own loader over its own': (browser) => shown(browser, {}, async (page) => {
    await made(page);
    await page.evaluate(async () => { const w = window as any; w.app.answers = w.app.theme = false; await w.swipe(1); w.lift(); });
    await inFront(page);
    // (Settings hidden before anything came in its place left the window's bare ground there, 2026-12-27.)
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).opacity), '1');
    const at = await page.evaluate(async () => {
      const w = window as any;
      w.app.show('work');
      w.send('pageState', { state: 'loading', label: 'Safari' });
      w.send('pageQuiet', { fills: [{ item: 't-110', color: '#123456' }], after: 5 });
      await w.frame();
      const root = w.roots.get([...document.querySelectorAll('margin-next-space')].find((el) => getComputedStyle(el).visibility === 'visible')!) as ShadowRoot;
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
        const root = (window as any).roots.get([...document.querySelectorAll('margin-next-space')].find((el) => getComputedStyle(el).visibility === 'visible')!) as ShadowRoot;
        return { state: root.querySelector('[m-page-state]')?.getAttribute('m-page-state'), launcher: !!root.querySelector('m-launcher')?.childElementCount };
      });
      await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1); });
      const before = await see();
      await page.evaluate(() => (window as any).lift());
      await inFront(page);
      const told = await page.evaluate(() => (window as any).app.asked[0].layout.pageHosted);
      const seen = hosted ? { state: 'shown', launcher: false } : { state: 'empty', launcher: true };
      assert.deepEqual({ before, after: await see(), told }, { before: seen, after: seen, told: hosted }, `${hosted}`);
    });
  },
  'between a split\'s panes: the next space\'s ground comes in with the rest, the app\'s own under it once it\'s over': async (browser) => {
    for (const background of [null, backgroundOf({ colors: ['#0984e3'], appearance: 'light' })]) {
      const spaces = SPACES.map((s) => ({ ...s, ...(s.id === 'work' ? { theme: 'carbon', background } : { background: backgroundOf({ colors: ['#6c5ce7'], appearance: 'light' }) }) }));
      await shown(browser, { spaces, split: 'home', bare: 'work' }, async (page) => {
        const at = await page.evaluate(async () => {
          const w = window as any;
          w.send('pageHosted', { on: true });
          w.app.place = () => {}; // (they stay where they are)
          await w.frame(); await w.frame();
          const [a, b] = w.app.layouts.at(-1).panes.map((p: any) => p.rect);
          w.send('groundHoles', { holes: [a, b].map((rect) => ({ rect, radii: [0, 0, 0, 0] })) });
          return { x: Math.round((a[0] + a[2] + b[0]) / 2), y: Math.round(a[1] + a[3] / 2) };
        });
        const pixel = async () => decodePng(await page.screenshot({ clip: { ...at, width: 1, height: 1 } }))(0, 0).slice(0, 3);
        const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 3);
        await made(page);
        const before = await pixel();
        await page.evaluate(async () => { const w = window as any; w.app.theme = false; await w.swipe(1, 5); });
        const [some] = await page.evaluate(() => (window as any).layers().filter((l: any) => l.shown).map((l: any) => l.opacity));
        assert.ok(some > 0 && some < 1, `part of the way in: ${some}`);
        const part = await pixel();
        await page.evaluate(async () => { const w = window as any; for (let i = 0; i < 4; i++) { w.wheel(40); await w.frame(); } w.lift(); });
        await inFront(page);
        const after = await pixel();
        assert.ok(!near(before, after), `the next one's: ${before} ${after}`);
        assert.ok(near(part, before.map((v, i) => v + (after[i] - v) * some)), `${some} of the way from ${before} to ${after}: ${part}`);
        // (What the app draws there itself, under the page: the old space's till the slide is over.)
        const [first, last] = await page.evaluate(() => { const { asked, layouts } = (window as any).app; return [asked[0].layout.fills, layouts.at(-1).fills]; });
        assert.notDeepEqual(first, last);
      });
    }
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
