// A space's own theme comes in once the space has slid in in the theme on screen (app/shared/ui/next-space.ts), in
// Margin's real page with the app's part played (spaces-fixture.ts): a still drawing of its whole window blending over the
// page's own, one opening for the app's window moving in both to the new card's place, in front until the page has drawn
// that theme under it. The page's clock is held (film-spaces.ts holdClock) where each frame is read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Browser, type BrowserType, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { decodePng } from './page-card.ts';
import { themesInScope } from './package.ts';
import { holdClock } from './film-spaces.ts';
import { SPACES, WAIT, library, made, mountSpaces, type Space, type SpacesOptions } from './spaces-fixture.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { backgroundOf } from '../../extension/shared/space-background.ts';
import { FADE_MS, QUICK_MS } from '../../app/shared/ui/space-switch-motion.ts';

/** The least frames of 16 ms a blend is drawn in: a usual one, and one right after another switch. */
const USUAL = Math.floor(FADE_MS / 16) - 2, QUICK = Math.floor(QUICK_MS / 16) - 2;

async function mount(page: Page, options: SpacesOptions = {}) {
  const errors = await mountSpaces(page, options);
  await page.evaluate(() => {
    const w = window as any;
    w.rootOf = (el: Element) => w.roots.get(el.firstElementChild) as ShadowRoot;
    // (The openings a clip path leaves in the window: its shapes after the first, as either engine writes it back. The thin
    // ones in them are the edges of a focused pane, drawn for its ring: `rings`.)
    const shapes = (clip: string) => clip.slice(clip.indexOf('"')).split(/M/).slice(2).map((shape) => {
      const xs: number[] = [], ys: number[] = [];
      for (const [, c, args] of `L${shape}`.matchAll(/([LHVAC])([^LHVACZ]*)/g)) {
        const v = (args.match(/-?[\d.]+/g) ?? []).map(Number);
        if (c === 'H') xs.push(...v); else if (c === 'V') ys.push(...v);
        else (c === 'A' ? v.slice(-2) : v).forEach((n, i) => (i % 2 ? ys : xs).push(n));
      }
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    });
    const thin = ([l, t, r, b]: number[]) => r - l <= 4 || b - t <= 4, boxes = (clip: string) => (clip.startsWith('path') ? shapes(clip).filter((b) => !thin(b)) : null);
    const rings = (clip: string) => (clip.startsWith('path') ? shapes(clip).filter(thin) : []);
    w.layers = () => [...document.querySelectorAll<HTMLElement>('margin-next-space')].map((el) => {
      const s = getComputedStyle(el), inner = el.firstElementChild as HTMLElement;
      return { shown: s.visibility === 'visible' && !el.hasAttribute('m-ready'), ready: el.hasAttribute('m-ready'), rings: rings(inner.style.clipPath), opacity: Math.round(Number(s.opacity) * 1000) / 1000, z: Number(s.zIndex) || 0, scheme: s.colorScheme, circle: el.style.clipPath, holes: boxes(inner.style.clipPath), text: w.rootOf(el).textContent?.replace(/\s+/g, ' ') ?? '' };
    }).sort((a, b) => a.z - b.z);
    w.look = () => {
      const el = document.querySelector('[m-swipe="spaces"]')!;
      return {
        at: performance.now(), asked: w.app.asked.length, layouts: w.app.layouts.length, theme: w.marginApp.stats().themeDrawn as string, space: w.marginApp.shownSpace() as string,
        page: Number(getComputedStyle(document.body).opacity), holes: boxes(document.body.style.clipPath), rings: rings(document.body.style.clipPath),
        ground: ((el) => (el ? boxes(getComputedStyle(el).clipPath) : null))(document.querySelector('html > margin-background')),
        marked: el.querySelector('.chip.active')?.getAttribute('data-space-id') ?? null,
        own: [...el.querySelectorAll('.space-pane')].map((p) => ({ left: Math.round(p.getBoundingClientRect().left * 10) / 10, ghost: p.classList.contains('m-swipe-ghost'), text: p.textContent!.replace(/\s+/g, ' ').trim().slice(0, 60) })),
        layers: w.layers().filter((l: any) => l.shown),
      };
    };
  });
  return errors;
}
type Box = [left: number, top: number, right: number, bottom: number];
type Seen = {
  at: number, asked: number, layouts: number, theme: string, space: string, page: number, holes: Box[] | null, rings: Box[], ground: Box[] | null, marked: string | null,
  own: { left: number, ghost: boolean, text: string }[],
  layers: { opacity: number, z: number, scheme: string, circle: string, holes: Box[] | null, rings: Box[], text: string }[],
};
/** The slide over, its space's own drawing in front, whole. */
const inFront = (page: Page) => page.waitForFunction(() => { const on = (window as any).layers().filter((l: any) => l.shown); return on.length === 1 && on[0].opacity === 1 && document.body.style.opacity === '0'; }, undefined, WAIT);
/** Nothing of a switch left: every drawing hidden, the page's own parts as they were. */
const atRest = (page: Page) => page.waitForFunction(() => !document.querySelector('.m-swiping, .m-swipe-ghost') && (window as any).layers().every((l: any) => !l.shown) && !(window as any).marginApp.stats().swapsPending, undefined, WAIT);

/** One page of the browser, Margin in it, no error in its script by the end. */
async function shown(browser: Browser, options: SpacesOptions, run: (page: Page) => Promise<void>, look: Parameters<Browser['newPage']>[0] = {}) {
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
    assert.equal((await page.evaluate(() => (window as any).layers().find((l: any) => l.shown))).scheme, own);
    // (Where a window of the app's stands the page is cut through: nothing there.)
    const shot = async () => decodePng(await page.screenshot({ animations: 'disabled', caret: 'hide', omitBackground: true }));
    // (As much of a colour as is seen: a nearly clear pixel's is written back in steps, ten of them at a tenth for one of the picture's.)
    const apart = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.max(...[0, 1, 2].map((c) => Math.abs(a[c] * a[3] - b[c] * b[3]) / 255), Math.abs(a[3] - b[3]));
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
    let faint = 0; // (a slanting shade's corners, BeOS's buttons: a step or two of it apart, on some days and not on others, in a few pixels)
    for (let y = 0; y < 720; y++) {
      const others: number[] = [];
      let stops = 0;
      for (let x = 0; x < 1280; x++) if (apart(ahead(x, y), drawn(x, y)) > 3) { if (stop(x, y)) stops++; else others.push(x); }
      if (stops > 40) continue; // (such a row, the letters over it too)
      for (const x of others) {
        const a = ahead(x, y), b = drawn(x, y), by = apart(a, b);
        if (by <= 8 && ++faint <= 64) continue;
        off++;
        if (by > most) { most = by; where = `${x},${y}: ${a} then ${b}`; }
      }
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
        const chosen = Object.fromEntries(['home', 'work'].map((id) => [id, library(spaces('dots'), id, { settings: { themes: CHOSEN } })]));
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
      await page.evaluate((state) => (window as any).send('state', { state }), library(SPACES, 'home', { settings: { themes: { arcadia: { marginText: 'larger' } } } }));
      await page.waitForFunction(() => [...document.adoptedStyleSheets].length > 0 && parseFloat(getComputedStyle(document.querySelector('[m-swipe="spaces"] .title')!).fontSize) > 13.5, undefined, WAIT);
      assert.deepEqual(await rules(), before);
    })]);
  });
}

// How it comes in: every frame read, the page's clock held, so what's read is what's drawn however busy the Mac is.
/** `ms` of the page's clock, a frame each `step`: each as it's drawn. */
const play = (page: Page, ms: number, step = 16): Promise<Seen[]> => page.evaluate(async ({ ms, step }) => {
  const w = window as any, out = [];
  for (let t = 0; t < ms; t += step) { await w.tick(step); out.push(w.look()); }
  return out;
}, { ms, step });
/** The fingers on the trackpad: `moves` of them toward the next space (1) or the one before (-1), then lifted (`lift`). */
const drag = (page: Page, dir: number, moves = 8): Promise<Seen[]> => page.evaluate(async ({ dir, moves }) => {
  const w = window as any, out = [];
  w.phase('mayBegin'); w.phase('began');
  for (let i = 0; i < moves; i++) { w.wheel(dir * (14 + i * 4)); await w.tick(16); out.push(w.look()); }
  return out;
}, { dir, moves });
const lift = (page: Page) => page.evaluate(() => (window as any).lift());
/** The clock held, everything from before run out. */
async function hold(page: Page) {
  await holdClock(page);
  await play(page, 400);
}
/** What a switch leaves on the page: nothing. */
async function nothingLeft(page: Page, space: string, theme: string) {
  const left = await page.evaluate(() => {
    const w = window as any, el = document.querySelector('[m-swipe="spaces"]') as HTMLElement, body = document.body.style;
    return {
      kept: document.querySelectorAll('margin-next-space').length <= 2, shown: w.layers().filter((l: any) => l.shown).length, body: [body.opacity, body.clipPath].join(''),
      panes: [...el.querySelectorAll<HTMLElement>('.space-pane, .swipes')].map((p) => [p.style.visibility, p.style.transform, p.style.animation].join('')).join(''),
      swipe: [...el.style].filter((k) => k.startsWith('--m-swipe')).length + el.querySelectorAll('.m-swipe-ghost').length,
      rims: [...document.querySelectorAll<HTMLElement>('.card-edge')].filter((e) => e.style.animation).length,
      held: w.marginApp.stats().layoutHeld, follows: w.app.follows.filter((f: any) => f.on).length - w.app.follows.filter((f: any) => !f.on).length,
      space: w.marginApp.shownSpace(), theme: w.marginApp.stats().themeDrawn,
    };
  });
  assert.deepEqual(left, { kept: true, shown: 0, body: '', panes: '', swipe: 0, rims: 0, held: false, follows: 0, space, theme });
}
/** A blend read frame by frame: only ever further in, each step a small one, one opening in both drawings, never back. */
function blends(frames: Seen[], { from, to }: { from: Box, to: Box }) {
  const on = frames.filter((s) => s.layers.length && s.layers[0].opacity > 0 && s.layers[0].opacity < 1);
  assert.ok(on.length >= USUAL && on.length <= USUAL + 5, `${on.length} frames of 16 ms`);
  let last = 0;
  for (const s of on) {
    const [it] = s.layers;
    assert.ok(it.opacity > last && it.opacity - last < 1.8 / USUAL, `${last} then ${it.opacity}`);
    last = it.opacity;
    assert.equal(s.page, 1, 'over the page\'s own, whole under it');
    assert.deepEqual(it.holes, s.holes, 'the same opening in both');
    s.holes![0].forEach((v, i) => assert.ok(v >= Math.min(from[i], to[i]) - 0.5 && v <= Math.max(from[i], to[i]) + 0.5, `edge ${i} at ${v}, between ${from[i]} and ${to[i]}`));
  }
  const edges = on.map((s) => s.holes![0]);
  for (let i = 0; i < 4; i++) edges.reduce((a, b) => { assert.ok((b[i] - a[i]) * (to[i] - from[i]) >= 0, `edge ${i}: ${a[i]} then ${b[i]}`); return b; });
}
const areaBox = (g: any): Box => [g.insets.left, g.insets.top, g.container.width - g.insets.right, g.container.height - g.insets.bottom];

const HOW: Record<string, (browser: Browser) => Promise<void>> = {
  'a swipe: the space slides in in the theme on screen, then the whole window goes over into its own': (browser) => shown(browser, { spaces: [SPACES[0], { ...SPACES[1], theme: 'luna' }] }, async (page) => {
    await made(page, 'work');
    await hold(page);
    const from = areaBox(await page.evaluate(() => (window as any).app.area()));
    const dragged = await drag(page, 1);
    // Under the fingers: this theme's own two lists side by side, nothing of the other theme.
    for (const s of dragged.slice(2)) {
      assert.deepEqual([s.own.length, s.layers.length, s.theme], [2, 0, 'arcadia']);
      const [here, next] = [s.own.find((p) => !p.ghost)!, s.own.find((p) => p.ghost)!];
      assert.match(next.text, /work page/);
      assert.ok(next.left > here.left && here.left < 0);
    }
    await lift(page);
    const frames = await play(page, 900), told = await page.evaluate(() => (window as any).app);
    // This short flick doesn't reach half way. The mark follows the fingers until the lift commits it, then
    // stays on the chosen space through the rest of the slide and its theme's whole blend.
    assert.deepEqual(dragged.map((s) => s.marked), dragged.map(() => 'home'));
    assert.deepEqual(frames.map((s) => s.marked), frames.map(() => 'work'));
    // It settles as within one theme, and the last of that is the first of the blend: no wait between, none after.
    const first = frames.findIndex((s) => s.layers[0]?.opacity > 0), left = (s: Seen) => s.own.find((p) => p.ghost)!.left;
    assert.ok(left(frames[first]) <= 24, `nearly in as it begins: ${left(frames[first])}`);
    assert.ok(first * 16 <= 260, `within ${first * 16} ms of the lift`);
    const to = areaBox(told.layouts.at(-1));
    blends(frames, { from, to });
    // (Margin draws the slide's two grounds: open where the card is, too, or this theme's color lay over the app's window.)
    const under = frames.filter((s) => s.holes && s.ground);
    assert.ok(under.length >= 10 && under.every((s) => s.ground![0].every((v, i) => Math.abs(v - s.holes![0][i]) < 0.6)), under.map((s) => `${s.ground} · ${s.holes}`).join('\n'));
    // The app: asked at once, the page's own area with the request as ever, its window following the card's every step.
    assert.deepEqual([told.asked.length, told.asked[0].spaceId, told.asked[0].layout], [1, 'work', null]);
    assert.deepEqual([told.follows.map((f: any) => f.on), !!told.follows[0].keep], [[true, false], true]);
    const steps = told.layouts.slice(told.follows[0].layouts, told.follows[1].layouts).map(areaBox);
    assert.ok(steps.length >= 10, `${steps.length} steps told`);
    steps.reduce((a: Box, b: Box) => { b.forEach((v, i) => assert.ok((v - a[i]) * (to[i] - from[i]) >= 0, `${a} then ${b}`)); return b; });
    assert.deepEqual(steps.at(-1), to, 'its last the new card\'s, before the follow is over');
    // Whole, the page's own out of sight (the frame after: the last of the blend is as good as 1), then drawn in that theme under it.
    const whole = frames.filter((s) => s.layers[0]?.opacity === 1);
    assert.ok(whole.length > 1 && whole.slice(1).every((s) => s.page === 0 || s.theme === 'luna'));
    assert.equal(await page.evaluate(() => (window as any).marginApp.stats().themeSwaps.at(-1).motion), 'blend');
    await nothingLeft(page, 'work', 'luna');
  }),
  'a click: the same, and back again': (browser) => shown(browser, {}, async (page) => {
    for (const [space, theme] of [['work', 'liquid-glass'], ['home', 'arcadia']]) {
      await made(page, space);
      if (space === 'work') await hold(page);
      await page.locator(`.chip[data-space-id="${space}"]`).click();
      const frames = await play(page, 900);
      const first = frames.findIndex((s) => s.layers[0]?.opacity > 0);
      assert.ok(first > 3 && first * 16 <= 260 && frames[1].own.length === 2, `${first} frames in`);
      const on = frames.filter((s) => s.layers[0]?.opacity > 0 && s.layers[0].opacity < 1);
      on.reduce((a, b) => { assert.ok(b.layers[0].opacity > a.layers[0].opacity); return b; });
      await nothingLeft(page, space, theme);
      await page.evaluate(() => (window as any).tick(2000));
    }
  }),
  'another swipe in the middle of it: it goes back from as far in as it is, and only the last one\'s theme comes in': (browser) => shown(browser, { spaces: [SPACES[0], SPACES[1], { ...SPACES[2], theme: 'luna' }] }, async (page) => {
    await made(page, 'work');
    await hold(page);
    await drag(page, 1);
    await lift(page);
    const before = (await play(page, 320)).at(-1)!, far = before.layers[0].opacity;
    assert.ok(far > 0.15 && far < 0.85, `${far} in`);
    const again = await drag(page, 1);
    assert.ok(again[0].layers[0].opacity > far - 0.25, `from ${far}, not from nothing or all: ${again[0].layers[0].opacity}`);
    const went = again.flatMap((s) => (s.layers[0] ? [s.layers[0].opacity] : [0]));
    went.reduce((a, b) => { assert.ok(b <= a, `${a} then ${b}`); return b; });
    // (The next one beside this one in the theme on screen.)
    assert.ok(again.at(-1)!.own.some((p) => p.ghost && /side page/.test(p.text)));
    await lift(page);
    const frames = await play(page, 1100);
    assert.ok(frames.every((s) => !s.layers.some((l) => l.opacity > 0.01 && !/side page 0/.test(l.text)) || s.layers[0].opacity < far), 'the one between never comes');
    assert.deepEqual(await page.evaluate(() => (window as any).marginApp.stats().themeSwaps.map((x: any) => x.id)), ['luna']);
    await nothingLeft(page, 'side', 'luna');
  }),
  'fingers resting, or scrolling the list, in the middle of it: it goes on': (browser) => shown(browser, {}, async (page) => {
    await made(page, 'work');
    await hold(page);
    await drag(page, 1);
    await lift(page);
    const before = (await play(page, 300)).at(-1)!.layers[0].opacity;
    await page.evaluate(() => { const w = window as any; w.phase('mayBegin'); w.phase('began'); });
    const frames = await play(page, 64);
    await page.evaluate(() => {
      const r = document.querySelector('[m-swipe="spaces"]')!.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * 0.6;
      const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaX: 0, deltaY: 40, clientX: x, clientY: y });
      Object.defineProperty(e, 'timeStamp', { value: performance.now() });
      document.elementFromPoint(x, y)!.dispatchEvent(e);
    });
    frames.push(...await play(page, 500));
    frames.filter((s) => s.layers.length).reduce((a, s) => { assert.ok(s.layers[0].opacity >= a, `${a} then ${s.layers[0].opacity}`); return s.layers[0].opacity; }, before);
    // (Its theme drawn for good though the fingers are on the trackpad still.)
    await nothingLeft(page, 'work', 'liquid-glass');
  }),
  'swiped back in the middle of it: the page as it was': (browser) => shown(browser, {}, async (page) => {
    await made(page, 'work');
    await hold(page);
    await drag(page, 1);
    await lift(page);
    assert.ok((await play(page, 300)).at(-1)!.layers[0].opacity > 0.1);
    await drag(page, -1);
    await lift(page);
    await play(page, 1100);
    assert.deepEqual((await page.evaluate(() => (window as any).app.asked)).map((a: any) => a.spaceId), ['work', 'home']);
    await nothingLeft(page, 'home', 'arcadia');
  }),
  'another space clicked in the middle of it: from there on to that one': (browser) => shown(browser, { spaces: [SPACES[0], SPACES[1], { ...SPACES[2], theme: 'material' }] }, async (page) => {
    await made(page, 'work');
    await hold(page);
    await page.locator('.chip[data-space-id="work"]').click();
    const far = (await play(page, 370)).at(-1)!.layers[0].opacity;
    assert.ok(far > 0.1 && far < 0.9, `${far} in`);
    // (Where the drawing on its way in has it: what's pressed is what's seen.)
    const at = await page.evaluate(() => { const w = window as any, el = [...document.querySelectorAll('margin-next-space')].find((e) => getComputedStyle(e).visibility === 'visible')!; const r = w.rootOf(el).querySelector('[data-space-id="side"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.mouse.click(at[0], at[1]);
    const after = await play(page, 1200);
    assert.ok(after[0].layers[0].opacity > far - 0.25);
    assert.deepEqual((await page.evaluate(() => (window as any).app.asked)).map((a: any) => a.spaceId), ['work', 'side']);
    await nothingLeft(page, 'side', 'material');
  }),
  'caught on its way in, before its theme has begun to come: as within one theme, then on from there': (browser) => shown(browser, {}, async (page) => {
    await made(page, 'work');
    await hold(page);
    await drag(page, 1, 12);
    await lift(page);
    await play(page, 48);
    await page.evaluate(() => { const w = window as any; w.phase('mayBegin'); w.phase('began'); });
    const held = await play(page, 400);
    assert.ok(held.every((s) => !s.layers.some((l) => l.opacity > 0)), 'nothing comes in under the fingers');
    await page.evaluate(() => (window as any).lift());
    await play(page, 1000);
    await nothingLeft(page, 'work', 'liquid-glass');
  }),
  'let go back where it was: nothing asked, nothing of another theme': (browser) => shown(browser, {}, async (page) => {
    await made(page, 'work');
    await hold(page);
    await drag(page, 1, 3);
    await page.evaluate(async () => { const w = window as any; for (let i = 0; i < 4; i++) { w.wheel(-30); await w.tick(16); } });
    await lift(page);
    assert.ok((await play(page, 700)).every((s) => !s.layers.length));
    assert.deepEqual(await page.evaluate(() => (window as any).app.asked), []);
    await nothingLeft(page, 'home', 'arcadia');
  }),
  'between two spaces of one theme: nothing comes over it': (browser) => shown(browser, { spaces: SPACES.map((s) => ({ ...s, theme: s.id === 'side' ? 'luna' : 'arcadia' })) }, async (page) => {
    await hold(page);
    await drag(page, 1);
    await lift(page);
    assert.ok((await play(page, 700)).every((s) => !s.layers.length && !s.holes));
    await nothingLeft(page, 'work', 'arcadia');
  }),
  'to a split: once its windows are there, each in its own opening on its way': (browser) => shown(browser, { split: 'work', spaces: SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'luna' } : s)) }, async (page) => {
    await made(page, 'work');
    await hold(page);
    await page.evaluate(() => { (window as any).app.latency = 200; });
    await drag(page, 1);
    await lift(page);
    const frames = await play(page, 1500);
    const first = frames.findIndex((s) => s.layers[0]?.opacity > 0), asked = frames.findIndex((s) => s.asked);
    const late = (first - asked) * 16;
    assert.ok(late >= 190 && late <= 300, `${late} ms after it was asked for, 200 of them the app's`);
    const on = frames.filter((s) => s.layers[0]?.opacity > 0 && s.layers[0].opacity < 1);
    for (const s of on) assert.deepEqual([s.holes!.length, s.layers[0].holes], [2, s.holes]);
    // (The edges of the pane in front stay drawn in the drawing coming in, for its ring: it came on all at once at the end.)
    // (As much of each as is over its window by then: all four sides once it's nearly there.)
    const sides = on.map((s) => s.layers[0].rings.length);
    assert.ok(sides.every((n) => n >= 2) && sides.at(-1)! >= 4, sides.join(' '));
    // (The line between them as wide all the way.)
    const gaps = new Set(on.map((s) => s.holes![1][0] - s.holes![0][2])), tops = on.map((s) => s.holes![0][1]);
    assert.ok(tops[0] < 20 && tops.at(-1)! > 55 && tops.every((y, i) => !i || y - tops[i - 1] <= 8), `the card goes there step by step: ${tops}`);
    assert.ok(gaps.size <= 2, `${[...gaps]}`);
    await nothingLeft(page, 'work', 'luna');
  }),
  'the app slow to switch: the blend as ever, the window there now in its opening, the next one\'s own loader once it\'s said': (browser) => shown(browser, { spaces: SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'luna' } : s)) }, async (page) => {
    await made(page, 'work');
    await hold(page);
    await page.evaluate(() => { (window as any).app.answers = false; });
    await drag(page, 1);
    await lift(page);
    const frames = await play(page, 800), whole = frames.at(-1)!;
    assert.ok(frames.some((s) => s.holes && s.layers[0]?.opacity > 0.3));
    assert.deepEqual([whole.layers.map((l) => l.opacity), whole.page], [[1], 0]);
    const at = await page.evaluate(async () => {
      const w = window as any;
      w.app.show('work');
      w.send('pageState', { state: 'loading', label: 'Safari' });
      w.send('pageQuiet', { fills: [{ item: 't-110', color: '#123456' }], after: 5 });
      await w.tick(16);
      const el = [...document.querySelectorAll('margin-next-space')].find((e) => getComputedStyle(e).visibility === 'visible');
      const quiet = (el ? w.rootOf(el) : document).querySelector('m-page-quiet')!, box = quiet.getBoundingClientRect();
      return { color: getComputedStyle(quiet).backgroundColor, box: [box.left, box.top, box.right, box.bottom], area: w.app.area() };
    });
    assert.deepEqual([at.color, at.box.map(Math.round)], ['rgb(18, 52, 86)', areaBox(at.area).map(Math.round)]);
    await page.evaluate(() => (window as any).send('pageState', { state: 'shown' }));
    await play(page, 600);
    await nothingLeft(page, 'work', 'luna');
  }),
  'from Settings to an app open already: its page\'s colour until its window is there, never the words that it opens': (browser) => shown(browser, { spaces: SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'luna' } : s)) }, async (page) => {
    await page.evaluate(() => { const w = window as any; w.send('pageHosted', { on: false }); w.send('marginPage', { page: 'settings' }); w.send('pageState', { state: 'empty' }); });
    await made(page, 'work');
    await hold(page);
    // (As the core tells it: covered at the pick, the window there three frames on, its cover over.)
    const seen = await page.evaluate(async () => {
      const w = window as any, out: string[] = [];
      w.app.answers = false;
      const look = (at: string) => {
        for (const root of [document, ...[...document.querySelectorAll('margin-next-space')].filter((e) => getComputedStyle(e).visibility === 'visible').map((e) => w.rootOf(e))]) {
          const loader = root.querySelector('m-page-loader'), fill = root.querySelector('m-page-quiet');
          const words = loader && getComputedStyle(loader).visibility === 'visible' && loader.textContent!.trim() ? Number(getComputedStyle(loader).opacity) : 0;
          const over = fill ? Number(getComputedStyle(fill).opacity) : 0;
          if (words > 0 && over < 1) out.push(`${at}: ${root === document ? 'page' : 'coming in'} words ${words} under ${over}: ${loader!.textContent!.trim().slice(0, 40)}`);
        }
      };
      w.marginApp.devDispatch('space.switch', 'work');
      for (let i = 0; i < 6; i++) { await w.tick(16); look(`asked ${i}`); }
      w.app.show('work');
      w.send('pageQuiet', { fills: [{ item: 't-110', color: null }], after: 1 });
      w.send('pageHosted', { on: true });
      w.send('pageState', { state: 'loading', label: 'Calculator', bundleId: 'com.apple.calculator' });
      for (let i = 0; i < 4; i++) { await w.tick(16); look(`loading ${i}`); }
      w.send('pageState', { state: 'shown' });
      w.send('pageQuiet', { fills: null });
      w.send('marginPage', { page: null });
      for (let i = 0; i < 30; i++) { await w.tick(16); look(`there ${i}`); }
      return out;
    });
    assert.deepEqual(seen, []);
    await play(page, 600);
    await nothingLeft(page, 'work', 'luna');
  }),
  // One of Margin's own pages on either side, or both (`pageOf`): something whole in the page area in every frame, the page
  // left or the app's window until what comes covers it, never bare ground; each comes in once, at rest.
  'to and from Margin\'s own pages, the sidebar there or hidden: never a bare page area, the app asked for one once it\'s covered': async (browser) => {
    const CASES = [[null, 'settings'], ['themes', null], ['brief', null], ['settings', null], ['settings', 'themes'], ['brief', 'settings'], [null, 'settings', 'not open since a restart']] as const;
    await Promise.all(CASES.flatMap(([here, there, kept]) => [true, false].map((docked) => shown(browser, {
      spaces: SPACES.map((s) => ({ ...s, ...(s.id === 'work' ? { theme: 'luna', page: there ?? undefined, kept: !!kept } : s.id === 'home' ? { page: here ?? undefined } : {}) })),
      settings: { sidebarPinnedOpen: docked },
    }, async (page) => {
      const what = `${here ?? 'an app'} to ${there ?? 'an app'}${kept ? ` ${kept}` : ''}, the sidebar ${docked ? 'there' : 'hidden'}`;
      await made(page, 'work');
      await hold(page);
      await page.evaluate(() => (window as any).marginApp.devDispatch('space.switch', 'work'));
      const frames = await page.evaluate(async () => {
        const w = window as any, out = [];
        // (A page of Margin's own drawn there with something in it; an app's window seen through its opening.)
        const own = (root: ParentNode) => { const slot = root.querySelector('m-launcher'); return !!slot?.childElementCount && getComputedStyle(slot).visibility === 'visible' && slot.getBoundingClientRect().width > 300; };
        for (let t = 0; t < 1500; t += 16) {
          await w.tick(16);
          const seen = w.look(), el = [...document.querySelectorAll('margin-next-space')].find((e) => getComputedStyle(e).visibility === 'visible');
          const state = document.querySelector('.arcadia')!.getAttribute('m-page-state');
          out.push({ t, page: seen.page, own: own(document), open: !!seen.holes, state, top: seen.layers[0]?.opacity ?? null, topOwn: !!el && own(w.rootOf(el)), topOpen: !!seen.layers[0]?.holes, asked: w.app.asked.length, theme: seen.theme });
        }
        return out;
      });
      for (const f of frames) {
        const under = f.own || f.open || f.state === 'shown', over = f.top === 1 && (f.topOwn || f.topOpen || f.state === 'shown');
        assert.ok(f.page ? under || over : over, `${what}: bare at ${JSON.stringify(f)}`);
      }
      const on = frames.filter((f) => f.top! > 0 && f.top! < 1);
      assert.ok(on.length >= QUICK && on.every((f, i) => !i || f.top! > on[i - 1].top!), `${what}: ${on.map((f) => f.top)}`);
      if (there) assert.ok(frames.every((f) => !f.asked || f.top === 1 || f.t > on.at(-1)!.t), `${what}: asked for once it covers what was there`);
      await play(page, 500);
      await nothingLeft(page, 'work', 'luna');
    }))));
  },
  // Margin.app turns its page to a space's light or dark as it switches to it: only under the drawing that's whole. Turned before,
  // the theme still in sight went white, or dark, in one frame; so did a plain layer over the colour that had slid in, and
  // Settings taken away for nothing.
  'to a space in the other light or dark: no part of the window changes all at once, the page turned once it\'s covered': async (browser) => {
    const light = backgroundOf({ colors: ['#0984e3'], appearance: 'light' }), dark = backgroundOf({ colors: ['#6c5ce7'], appearance: 'dark' });
    type Side = Pick<Space, 'theme' | 'background' | 'page' | 'kept'> & { bare?: boolean };
    const CASES: [string, boolean, Side, Side, boolean?][] = [
      ['dark by the Mac to light', true, { theme: 'carbon' }, { theme: 'liquid-glass', background: light }],
      ['light to dark by the Mac', true, { theme: 'liquid-glass', background: light }, { theme: 'carbon' }],
      ['one background to another', false, { theme: 'arcadia', background: dark }, { theme: 'dots', background: light }],
      ['light by the Mac to dark', false, { theme: 'arcadia' }, { theme: 'carbon', background: dark }],
      ['Settings to nothing', true, { theme: 'liquid-glass', background: light, page: 'settings' }, { theme: 'carbon', bare: true }],
      ['Settings to nothing, the sidebar hidden', true, { theme: 'arcadia', background: light, page: 'settings' }, { theme: 'carbon', bare: true }, false],
      ['nothing to Settings', true, { theme: 'carbon' }, { theme: 'arcadia', background: light, page: 'settings', kept: true }],
      ['nothing to Settings, the sidebar hidden', true, { theme: 'carbon' }, { theme: 'arcadia', background: light, page: 'settings' }, false],
    ];
    await Promise.all(CASES.map(([what, mac, from, to, docked = true]) => shown(browser, {
      spaces: [{ id: 'home', color: '#6c5ce7', ...from }, { id: 'work', color: '#0984e3', ...to }].map(({ bare: _, ...s }) => s), dark: mac,
      bare: to.bare ? 'work' : '', crowded: true, settings: { sidebarPinnedOpen: docked },
    }, async (page) => {
      await made(page, 'work');
      await hold(page);
      // (The middle of the sidebar, and of the page area where one of Margin's own pages is on either side.)
      const parts = [docked && { x: 20, y: 420, width: 180, height: 240 }, (from.page || to.page) && { x: 700, y: 240, width: 360, height: 360 }].filter((p) => !!p);
      const frames: { t: number, top: number, whole: boolean, kept: boolean, dark: boolean, mean: number[] }[] = [];
      for (let t = 0; t < 900; t += 16) {
        if (t === 16) await page.evaluate(() => (window as any).marginApp.devDispatch('space.switch', 'work'));
        await page.evaluate(() => (window as any).tick(16));
        const now = await page.evaluate(() => { const w = window as any, { layers, page } = w.look(); return { top: layers.at(-1)?.opacity ?? -1, whole: page === 0, kept: w.app.kept, dark: matchMedia('(prefers-color-scheme: dark)').matches }; });
        const mean: number[] = [];
        for (const clip of parts) {
          const at = decodePng(await page.screenshot({ clip, caret: 'hide' })), sum = [0, 0, 0];
          let n = 0;
          for (let y = 2; y < clip.height; y += 6) for (let x = 2; x < clip.width; x += 6, n++) at(x, y).slice(0, 3).forEach((v, i) => { sum[i] += v; });
          mean.push(...sum.map((v) => v / n));
        }
        frames.push({ t, ...now, mean });
        if (now.top < 0 && frames.some((f) => f.whole)) break;
      }
      const first = frames.findIndex((f) => f.top > 0), was = frames[0].dark;
      assert.ok(first > 0 && frames.filter((f) => f.top > 0 && f.top < 1).length >= QUICK, `${what}: it blends in, ${frames.map((f) => f.top)}`);
      // (A step of the blend is a small part of the way, and what's under it moves a little.)
      const steps = frames.slice(Math.max(0, first - 2)).map((f, i, all) => ({ t: f.t, by: i ? Math.max(...f.mean.map((v, k) => Math.abs(v - all[i - 1].mean[k]))) : 0 }));
      const far = Math.max(...frames[first].mean.map((v, k) => Math.abs(v - frames.at(-1)!.mean[k])));
      const jumps = steps.filter((s) => s.by > Math.max(8, far * 2.4 / QUICK));
      assert.deepEqual(jumps, [], `${what}: all at once, of ${Math.round(far)} in all`);
      assert.ok(frames.every((f, i) => f.top === 1 || i > first && f.top < 0 || f.dark === was), `${what}: turned while the theme before is in sight`);
      assert.deepEqual([frames.at(-1)!.dark, frames.at(-1)!.kept], [!was, false], `${what}: turned, and let go`);
      await play(page, 300);
      await nothingLeft(page, 'work', to.theme);
    })));
  },
  // Turned with the slide, half of the way or as it ended, a bar of the theme on screen went from black to white in one frame, and
  // Liquid Glass's glass from light to dark, and only then came the next theme (filmed 2026-12-29).
  'to a space in the other light or dark: the theme on screen, and the space sliding in in it, stay in its own to the end': async (browser) => {
    const light = backgroundOf({ colors: ['#d63031'], appearance: 'light' }), dark = backgroundOf({ colors: ['#6c5ce7'], appearance: 'dark' });
    type Side = Pick<Space, 'theme' | 'background' | 'page'>;
    const CASES: [string, boolean, 'light' | 'dark', Side, Side, boolean?][] = [
      ['a bar over the page, dark by the Mac to light', true, 'dark', { theme: 'linear' }, { theme: 'duolingo', background: light }],
      ['its glass, light to dark by the Mac', true, 'light', { theme: 'liquid-glass', background: light }, { theme: 'linear' }],
      ['one background to another', false, 'dark', { theme: 'arcadia', background: dark }, { theme: 'vercel', background: light }],
      ['light by the Mac to dark, the sidebar hidden', false, 'light', { theme: 'arcadia' }, { theme: 'carbon', background: dark }, false],
      ['to Settings', true, 'dark', { theme: 'carbon' }, { theme: 'arcadia', background: light, page: 'settings' }],
    ];
    await Promise.all(CASES.map(([what, mac, own, from, to, docked = true]) => shown(browser, {
      spaces: [{ id: 'home', color: '#6c5ce7', ...from }, { id: 'work', color: '#0984e3', ...to }], dark: mac, settings: { sidebarPinnedOpen: docked },
    }, async (page) => {
      await made(page, 'work');
      await hold(page);
      const seen: string[][] = [];
      let before = 0;
      await page.evaluate(() => (window as any).marginApp.devDispatch('space.switch', 'work'));
      for (let t = 0; t < 900; t += 16) {
        const now = await page.evaluate(async () => {
          const w = window as any;
          await w.tick(16);
          const { layers, page } = w.look(), root = document.querySelector('.arcadia')!, scheme = (el: Element | null) => (el ? getComputedStyle(el).colorScheme : null);
          const mac = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', of = (s: string | null) => (s === 'light' || s === 'dark' ? s : s && mac);
          return { over: page === 0, blends: layers.at(-1)?.opacity > 0, drawn: [root, root.querySelector('.margin-sidebar'), root.querySelector('.m-swipe-ghost'), root.querySelector('m-launcher')].map(scheme).map(of).filter((s) => !!s) as string[] };
        });
        if (now.over) break;
        if (!now.blends) before++;
        seen.push(now.drawn);
      }
      assert.ok(seen.length - before >= QUICK - 2 && (!docked || before > 10 && seen.some((s) => s.length > 2)), `${what}: it slides, then blends: ${before} of ${seen.length} frames`);
      assert.deepEqual([...new Set(seen.flat())], [own], `${what}: ${seen.map((s) => [...new Set(s)].join('+')).join(' ')}`);
      await play(page, 600);
      await nothingLeft(page, 'work', to.theme!);
    })));
  },
  // The themes of the three nearest spaces are read ahead. One further along was read only once the slide was over: 0.2 s of nothing, the
  // window let go meanwhile and turned dark under the theme before (filmed 2026-12-29).
  'to a space far along the list: its theme read as the slide begins, the window kept in its light or dark till it\'s in': async (browser) => {
    const light = backgroundOf({ colors: ['#0984e3'], appearance: 'light' });
    const between: Space[] = ['luna', 'dots', 'carbon', 'material'].map((theme, i) => ({ id: `s${i}`, theme, color: '#00b894', background: light }));
    // (`slow`: the app's answer comes after the slide.)
    for (const [slow, docked] of [[false, true], [true, true], [true, false]]) await shown(browser, {
      dark: true, settings: { sidebarPinnedOpen: docked }, spaces: [{ id: 'home', theme: 'arcadia', color: '#6c5ce7', background: light }, ...between, { id: 'far', theme: 'linear', color: '#d63031' }],
    }, async (page) => {
      await made(page, 's0');
      await hold(page);
      await page.evaluate((slow) => {
        const w = window as any, own = w.themePackage;
        w.reads = [];
        w.themePackage = (id: string) => { w.reads.push([id, w.app.asked.length]); return slow ? new Promise((r) => setTimeout(() => r(own(id)), 700)) : own(id); };
        w.marginApp.devDispatch('space.switch', 'far');
      }, slow);
      const seen: boolean[] = [];
      let over = false;
      for (let t = 0; t < 2400 && !over; t += 16) {
        const now = await page.evaluate(async () => { const w = window as any; await w.tick(16); return { over: w.look().page === 0, dark: matchMedia('(prefers-color-scheme: dark)').matches }; });
        over = now.over;
        if (!over) seen.push(now.dark);
      }
      const what = `${slow ? 'answered late' : 'answered at once'}, the sidebar ${docked ? 'docked' : 'hidden'}`;
      assert.ok(over, `${what}: its theme comes in`);
      assert.ok(seen.every((dark) => !dark), `${what}: turned at frame ${seen.indexOf(true)} of ${seen.length}`);
      await play(page, 1200);
      const { reads, keeps } = await page.evaluate(() => { const w = window as any; return { reads: w.reads, keeps: w.app.keeps }; });
      assert.deepEqual(keeps, [true, false], what);
      if (docked) assert.deepEqual(reads[0], ['linear', 0], `${what}: asked for before the space is`);
      await nothingLeft(page, 'far', 'linear');
    }, { colorScheme: 'light' });
  },
  'swiped on, or back, in the middle of one to a light space: the window dark throughout, and let go': async (browser) => {
    const light = backgroundOf({ colors: ['#0984e3'], appearance: 'light' });
    for (const [dir, side, theme, turns] of [[1, 'luna', 'luna', []], [-1, 'luna', 'arcadia', []], [1, 'arcadia', 'arcadia', []]] as const) await shown(browser, {
      dark: true, spaces: [SPACES[0], { ...SPACES[1], background: light }, { ...SPACES[2], theme: side }],
    }, async (page) => {
      await made(page, 'work');
      await hold(page);
      await page.evaluate(() => { const w = window as any; w.turned = []; matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => w.turned.push(e.matches)); });
      await drag(page, 1);
      await lift(page);
      assert.ok((await play(page, 320)).at(-1)!.layers[0].opacity > 0.15);
      await drag(page, dir);
      await lift(page);
      await play(page, 1400);
      assert.deepEqual(await page.evaluate(() => { const w = window as any; return [w.turned, w.app.kept]; }), [turns, false], `${dir}, ${side}`);
      await nothingLeft(page, dir > 0 ? 'side' : 'home', theme);
    }, { colorScheme: 'dark' });
  },
  // (With a slide the window is asked to keep its light or dark before the app hears of the switch; without one it was asked after, and
  // had turned with the theme before still in sight.)
  'with no slide, to a space in the other light or dark: the window kept in its own before the app is asked, and let go': async (browser) => {
    const light = backgroundOf({ colors: ['#0984e3'], appearance: 'light' });
    for (const [settings, look] of [[{ sidebarPinnedOpen: false }, {}], [{}, { reducedMotion: 'reduce' }]] as const) for (const theme of ['luna', 'arcadia']) await shown(browser, {
      dark: true, settings, spaces: [SPACES[0], { ...SPACES[1], theme, background: light }],
    }, async (page) => {
      if (theme !== 'arcadia') await made(page, 'work');
      await hold(page);
      await page.evaluate(() => (window as any).marginApp.devDispatch('space.switch', 'work'));
      await play(page, 1200);
      const what = `${JSON.stringify([settings, look])}, ${theme}`;
      assert.deepEqual(await page.evaluate(() => { const { app } = window as any; return [app.asked.map((a: any) => [a.spaceId, a.kept]), app.kept, matchMedia('(prefers-color-scheme: dark)').matches]; }), [[['work', theme !== 'arcadia']], false, false], what);
      await nothingLeft(page, 'work', theme);
    }, { colorScheme: 'dark', ...look });
  },
  'swiped on while the window turns to its light or dark: that theme isn\'t drawn under the fingers': (browser) => shown(browser, {
    dark: true, spaces: [SPACES[0], { ...SPACES[1], theme: 'luna', background: backgroundOf({ colors: ['#0984e3'], appearance: 'light' }) }, { ...SPACES[2], theme: 'dots' }],
  }, async (page) => {
    await made(page, 'work');
    await hold(page);
    await page.evaluate(() => { (window as any).app.turnsAfter = 160; (window as any).marginApp.devDispatch('space.switch', 'work'); });
    // (Whole, and let go: the window is about to turn.)
    for (let t = 0; t < 1500 && !await page.evaluate(() => { const { keeps } = (window as any).app; return keeps.length > 1 && keeps.at(-1) === false; }); t += 16) await play(page, 16);
    await play(page, 48);
    const under = await drag(page, 1, 10);
    under.push(...await play(page, 400));
    assert.ok(under.every((s) => s.theme === 'arcadia'), `the theme the fingers are in: ${[...new Set(under.map((s) => s.theme))]}`);
    assert.ok(under.at(-1)!.own.some((p) => p.ghost), 'still under them');
    await lift(page);
    await play(page, 2400);
    await nothingLeft(page, 'side', 'dots');
  }, { colorScheme: 'dark' }),
  // Within one theme nothing blends over it all: the page area is told of the coming space with the click, the rest as the slide ends.
  'Settings of a space in the same theme: in that space\'s colours from its first frame, and never back': async (browser) => {
    const orange = backgroundOf({ colors: ['#e17055'], appearance: 'light' }), blue = backgroundOf({ colors: ['#0984e3'], appearance: 'light' });
    await shown(browser, { spaces: [{ ...SPACES[0], theme: 'liquid-glass', background: orange }, { ...SPACES[1], theme: 'liquid-glass', background: blue, page: 'settings' }] }, async (page) => {
      await hold(page);
      const clip = { x: 700, y: 560, width: 360, height: 100 }, seen: number[][] = [];
      for (let t = 0; t < 900; t += 16) {
        if (t === 16) await page.evaluate(() => (window as any).marginApp.devDispatch('space.switch', 'work'));
        await page.evaluate(() => (window as any).tick(16));
        if (!await page.evaluate(() => !!document.querySelector('m-launcher')?.childElementCount)) continue;
        const at = decodePng(await page.screenshot({ clip, caret: 'hide' })), sum = [0, 0, 0];
        for (let y = 5; y < clip.height; y += 10) for (let x = 5; x < clip.width; x += 10) at(x, y).slice(0, 3).forEach((v, i) => { sum[i] += v / 360; });
        seen.push(sum.map(Math.round));
      }
      const last = seen.at(-1)!;
      assert.ok(seen.length > 20 && last[2] > last[0] + 15, `Settings, in blue: ${seen.length} frames, ${last}`);
      assert.ok(seen.every((c) => c.every((v, i) => Math.abs(v - last[i]) <= 6)), `one colour throughout: ${JSON.stringify(seen.filter((_, i) => i % 6 === 0))}`);
    });
  },
  'a space with nothing in front: the windows shown stay; from Settings, the launcher, nothing cut': async (browser) => {
    for (const hosted of [true, false]) await shown(browser, { bare: 'work' }, async (page) => {
      await page.evaluate((on) => (window as any).send('pageHosted', { on }), hosted);
      if (!hosted) await page.evaluate(() => { const w = window as any; w.send('marginPage', { page: 'settings' }); w.send('pageState', { state: 'empty' }); });
      await made(page, 'work');
      await hold(page);
      await drag(page, 1);
      await lift(page);
      const on = (await play(page, 500)).filter((s) => s.layers[0]?.opacity > 0 && s.layers[0].opacity < 1);
      assert.ok(on.length > 5 && on.every((s) => !!s.holes === hosted), `${hosted}`);
      await play(page, 500);
      await nothingLeft(page, 'work', 'liquid-glass');
      assert.equal(await page.evaluate(() => !!document.querySelector('m-launcher')?.childElementCount), !hosted);
    });
  },
  'the sidebar hidden, switched by its key: no slide, the blend at once': (browser) => shown(browser, { settings: { sidebarPinnedOpen: false }, spaces: SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'luna' } : s)) }, async (page) => {
    await made(page, 'work');
    await hold(page);
    await page.evaluate(() => (window as any).marginApp.devDispatch('space.switch', 'work'));
    const frames = await play(page, 700), on = frames.filter((s) => s.layers[0]?.opacity > 0 && s.layers[0].opacity < 1);
    assert.ok(frames.indexOf(on[0]) <= 2 && on.length >= 14, `${frames.indexOf(on[0])}, ${on.length}`);
    await nothingLeft(page, 'work', 'luna');
  }),
  'the command bar opened in the middle of it: in the drawing too, never cut, the window still seen round it': (browser) => shown(browser, { spaces: SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'luna' } : s)) }, async (page) => {
    await made(page, 'work');
    await hold(page);
    await drag(page, 1);
    await lift(page);
    await play(page, 300);
    await page.evaluate(() => (window as any).marginApp.receive(JSON.stringify({ type: 'command', name: 'palette' })));
    await play(page, 64);
    const now = (await play(page, 16))[0];
    assert.ok(now.layers[0].opacity < 1 && /Switch to Tab|Search/.test(now.layers[0].text), 'on its way still, the bar in it');
    assert.deepEqual([now.holes, now.layers[0].holes], [null, null]);
    // (The page's far corner, clear of the bar: the window's there, nothing drawn over it.)
    const at = decodePng(await page.screenshot({ clip: { x: 1240, y: 660, width: 1, height: 1 }, omitBackground: true }))(0, 0);
    assert.equal(at[3], 0, `${at}`);
    await play(page, 700);
    assert.ok(await page.evaluate(() => !!document.querySelector('[m-input="palette"]')));
    await nothingLeft(page, 'work', 'luna');
  }),
  'its theme never comes: it goes back by itself': (browser) => shown(browser, {}, async (page) => {
    await made(page, 'work');
    await hold(page);
    await page.evaluate(() => { (window as any).app.theme = false; });
    await drag(page, 1);
    await lift(page);
    assert.deepEqual((await play(page, 700)).at(-1)!.layers.map((l) => l.opacity), [1]);
    const back = await play(page, 5000, 40);
    assert.ok(back.some((s) => s.layers[0]?.opacity > 0.2 && s.layers[0].opacity < 0.8), 'faded, not gone all at once');
    await nothingLeft(page, 'work', 'arcadia');
  }),
  'its space deleted, or given another theme, in the middle of it': async (browser) => {
    for (const what of ['deleted', 'themed'] as const) await shown(browser, {}, async (page) => {
      await made(page, 'work');
      await hold(page);
      await drag(page, 1);
      await lift(page);
      const far = (await play(page, 300)).at(-1)!.layers[0].opacity;
      const spaces = what === 'deleted' ? SPACES.filter((s) => s.id !== 'work') : SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'arcadia' } : s));
      await page.evaluate(({ state, theme }) => { const w = window as any; w.send('state', { state }); w.send('theme', { theme: w.app.themeOf(theme) }); }, { state: library(spaces, what === 'deleted' ? 'side' : 'work'), theme: 'home' });
      const after = await play(page, 1600);
      assert.ok(far > 0.1 && after[0].layers[0].opacity > far - 0.25, `from ${far}`);
      await nothingLeft(page, what === 'deleted' ? 'side' : 'work', 'arcadia');
    });
  },
  'a press while it\'s in front: the row seen there, never one of the page under it': (browser) => shown(browser, { spaces: SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'luna' } : s)) }, async (page) => {
    await made(page, 'work');
    await hold(page);
    await page.evaluate(() => { (window as any).app.theme = false; });
    await drag(page, 1);
    await lift(page);
    await play(page, 700);
    const before = await page.evaluate(() => (window as any).requests.length);
    const row = await page.evaluate(() => { const w = window as any, el = [...document.querySelectorAll('margin-next-space')].find((e) => getComputedStyle(e).visibility === 'visible')!; const r = [...w.rootOf(el).querySelectorAll('.tab')].find((t: any) => /work page 1/.test(t.textContent))!.getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; });
    await page.mouse.click(row[0], row[1]);
    const asked = await page.evaluate((n) => (window as any).requests.slice(n).filter((m: any) => m.type !== 'sidebarScroll').map((m: any) => [m.type, m.payload.tabId]), before);
    assert.deepEqual(asked, [['activateTab', 111]]);
  }),
  'every space its own theme, there and back: two drawings kept at most, and none once nobody\'s been there for two minutes': (browser) => {
    const spaces = ['arcadia', 'liquid-glass', 'material', 'pixel', 'aqua'].map((theme, i) => ({ id: `s${i}`, theme, color: '#0984e3' }));
    return shown(browser, { spaces }, async (page) => {
      for (const [i, s] of [...spaces.slice(1), ...spaces.slice(0, -1).reverse()].entries()) {
        await made(page, s.id);
        await page.evaluate(async (dir) => { const w = window as any; await w.swipe(dir); w.lift(); }, i >= spaces.length - 1 ? -1 : 1);
        await page.waitForFunction((theme) => (window as any).marginApp.stats().themeDrawn === theme, s.theme, WAIT);
        await atRest(page);
        assert.ok(await page.evaluate(() => document.querySelectorAll('margin-next-space').length) <= 2);
      }
      assert.deepEqual(await page.evaluate(() => (window as any).marginApp.stats().themeSwaps.map((x: any) => x.motion)), Array(8).fill('blend'));
      await made(page, 's1');
    });
  },
  'nobody there for two minutes: the drawings go, and are made again as the pointer comes back': async (browser) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    // (The clock held from before Margin starts, run on by itself till its drawings are made.)
    await holdClock(page);
    await page.evaluate(() => { const w = window as any; let on = false; w.running = setInterval(async () => { if (on) return; on = true; await w.tick(16); on = false; }, 4); });
    const errors = await mount(page);
    await made(page, 'work');
    await page.evaluate(() => clearInterval((window as any).running));
    const kept = () => page.evaluate(() => document.querySelectorAll('margin-next-space').length);
    assert.ok(await kept() > 0);
    await play(page, 130_000, 1000);
    assert.equal(await kept(), 0);
    await page.mouse.move(120, 300);
    await page.mouse.move(130, 340);
    await play(page, 300);
    assert.ok(await kept() > 0);
    assert.deepEqual(errors, []);
  },
  // The other ways in (ui/space-transitions.ts).
  'in a circle: from the card out, the card the same way': (browser) => shown(browser, { settings: { spaceTransition: 'circle' }, spaces: SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'luna' } : s)) }, async (page) => {
    await made(page, 'work');
    await hold(page);
    await drag(page, 1);
    await lift(page);
    const frames = await play(page, 900), on = frames.filter((s) => s.layers.length && s.holes);
    assert.ok(on.length >= 14 && on.every((s) => s.layers[0].opacity === 1 && s.layers[0].holes));
    const radii = await page.evaluate(() => (window as any).marginApp.stats().transitions);
    assert.deepEqual(radii, ['circle']);
    await nothingLeft(page, 'work', 'luna');
  }),
  'off: at once, the card still going to its place': (browser) => shown(browser, { settings: { spaceTransition: 'off' }, spaces: SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'luna' } : s)) }, async (page) => {
    await made(page, 'work');
    await hold(page);
    await drag(page, 1);
    await lift(page);
    const frames = await play(page, 900), on = frames.filter((s) => s.layers[0]?.opacity > 0);
    assert.ok(on.every((s) => s.layers[0].opacity === 1) && new Set(on.filter((s) => s.holes).map((s) => s.holes![0][1])).size >= 8);
    await nothingLeft(page, 'work', 'luna');
  }),
  'one of the app\'s effects: its picture up, the new theme whole under it at once, the card once half of it has come apart': (browser) => shown(browser, { settings: { spaceTransition: 'burn' }, spaces: SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'luna' } : s)) }, async (page) => {
    await made(page, 'work');
    await page.evaluate(() => {
      const w = window as any, own = w.webkit.messageHandlers.margin.postMessage;
      w.cover = [];
      w.webkit.messageHandlers.margin.postMessage = (m: any) => {
        if (m.op !== 'cover') return own(m);
        if (m.step === 'show') w.slid = [...document.querySelectorAll('[m-swipe="spaces"] .space-pane')].map((p) => p.getBoundingClientRect().left);
        w.cover.push([m.step, m.style ?? null, Math.round(performance.now())]);
        return new Promise((r) => setTimeout(() => r(true), ({ show: 40, underway: 800, reveal: 1700 } as Record<string, number>)[m.step] ?? 0));
      };
    });
    await hold(page);
    const place = await page.evaluate(() => document.querySelector('[m-swipe="spaces"] .space-pane')!.getBoundingClientRect().left);
    await drag(page, 1);
    await lift(page);
    const frames = await play(page, 2600);
    const steps = (await page.evaluate(() => (window as any).cover)) as [string, string | null, number][], at = (step: string) => steps.find((s) => s[0] === step)![2];
    // (Taken once the slide is in: with 14 px of it to go, the sidebar stood beside its place until it came apart.)
    const slid = await page.evaluate(() => (window as any).slid as number[]);
    assert.ok(slid.some((x) => Math.abs(x - place) <= 0.1), `the space is in as the picture is taken: at ${slid}, its place ${place}`);
    // (Cut where the card stands from the start.)
    assert.deepEqual([...new Set(steps.map((s) => s[0]))].filter((s) => s !== 'warm'), ['show', 'cut', 'reveal', 'underway', 'end']);
    assert.equal(steps.find((s) => s[0] === 'reveal')![1], 'burn');
    const up = frames.filter((s) => s.layers[0]?.opacity > 0), tops = up.filter((s) => s.holes).map((s) => [s.at, s.holes![0][1]]);
    assert.ok(up.every((s) => s.layers[0].opacity === 1), 'whole from the first');
    assert.ok(tops.filter(([t]) => t < at('underway') + 280).every(([, y]) => y === tops[0][1]), 'the card stays while the picture stands');
    // (In 300 ms from there, seen all the way: its clock had begun with the picture's, and it stood still, then jumped.)
    const ways = tops.filter(([t]) => t >= at('underway') + 280).map(([, y]) => y);
    assert.ok(new Set(ways).size >= 8, 'then goes to its place');
    const jump = Math.max(...ways.slice(1).map((y, i) => Math.abs(y - ways[i]))), whole = Math.abs(ways.at(-1)! - ways[0]);
    assert.ok(jump <= whole / 3, `no jump: ${jump} of ${whole}`);
    assert.ok(at('end') - at('reveal') >= 1690, `the picture comes apart to its end: ended after ${at('end') - at('reveal')} ms`);
    await play(page, 600);
    await nothingLeft(page, 'work', 'luna');
  }),
};
HOW['less motion asked for: no slide, a short fade, the card in its place from the first'] = (browser) => shown(browser, { spaces: SPACES.map((s) => (s.id === 'work' ? { ...s, theme: 'luna' } : s)) }, async (page) => {
  await made(page, 'work');
  await hold(page);
  await page.locator('.chip[data-space-id="work"]').click();
  const frames = await play(page, 600), on = frames.filter((s) => s.layers[0]?.opacity > 0 && s.layers[0].opacity < 1);
  assert.ok(on.length >= 6 && on.length <= 10, `${on.length} frames`);
  assert.equal(new Set(on.map((s) => String(s.holes))).size, 1);
  assert.ok(frames.every((s) => s.own.length === 1));
  await nothingLeft(page, 'work', 'luna');
}, { reducedMotion: 'reduce' });
for (const [name, engine] of ENGINES) {
  for (const [what, run] of Object.entries(HOW)) test(`${what}, ${name}`, { skip: absent(engine) }, () => open(engine, [(browser) => run(browser)]));
}
