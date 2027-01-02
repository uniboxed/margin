// A hidden sidebar goes with the pointer (behaviors/peek.ts): out at the edge, away as soon as the pointer is anywhere else,
// however it got there: by a move that was never followed by another, up or down out of the window, onto one of Margin's own
// pages, past a menu closed since. And it stays while the pointer is on it, a switch to another theme's space included.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Browser } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { made, mountSpaces } from './spaces-fixture.ts';
import { holdClock } from './film-spaces.ts';
import { openRoots } from './store-page.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { elapse, scaled } from '../support/wait.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const [WIDTH, HEIGHT] = [1280, 900];
const HIDES = 150, NEAR = 600; // (behaviors/peek.ts HIDE_DELAY_MS, NEAR_MS)

async function open(browser: Browser, id: string) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(scaled(5000));
  await page.route('**/*', (route) => route.abort());
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
  await page.addScriptTag({ content: script });
  await openRoots(page);
  await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [themeForPage(themeDir(id)), id] as const);
  const at = (x: number, y: number, held = false) => page.evaluate(([x, y, held]) => T.rtPointer(x, y, held), [x, y, held] as const);
  const left = (x: number, y: number, gone = false) => page.evaluate(([x, y, gone]) => T.rtPointerLeft(x, y, gone), [x, y, gone] as const);
  const side = () => page.evaluate(() => T.rtVmFull().sidebar);
  const s = {
    page, at, left, side,
    // (Its app says where the pointer is, as Margin.app does: no events of the page's own. `more`: a host that doesn't, say.)
    mount: async (settings: object = {}, ui: object = {}, more: object = {}) => {
      await page.mouse.move(900, 450);
      await page.evaluate(([settings, ui, more]) => {
        T.mountRuntime({ container: 'document', width: 1280, height: 900, mode: 'fullscreen', appWindow: true, windowHover: true, settings: { sidebarPinnedOpen: false, ...settings },
          platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, importThemes: true } }, ...more } as any);
        T.rtSetUi(ui as any);
      }, [settings, ui, more] as const);
      if (!('sidebarPinnedOpen' in settings)) assert.equal(await side(), 'hidden');
    },
    becomes: (want: string) => page.waitForFunction((want) => T.rtVmFull().sidebar === want, want),
    /** Out by the edge, the pointer on it since. */
    out: async (y = 400) => {
      const right = await page.evaluate(() => document.querySelector('[data-side]')?.getAttribute('data-side') === 'right');
      await at(right ? 1279.5 : 0, y);
      assert.equal(await side(), 'peek', 'out at the very edge, at once');
      const box = await page.evaluate(async () => { await T.rtFrames(2); const r = document.querySelector('.margin-sidebar')!.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
      await at((box.left + box.right) / 2, y);
      return box;
    },
    /** Longer than it takes to go: still there. */
    stays: async (why: string, ms = HIDES + 250) => { await elapse(ms, 'longer than a sidebar the pointer left stays'); assert.equal(await side(), 'peek', why); },
    /** Gone within `ms`, by the page's own clock from `act` on. */
    goes: async (why: string, act: () => Promise<unknown>, ms = HIDES + 500) => {
      await page.evaluate(() => {
        const g = globalThis as any;
        g.gone = 0; g.from = performance.now();
        const poll = () => { if (T.rtVmFull().sidebar === 'hidden') g.gone = performance.now(); else setTimeout(poll, 8); };
        poll();
      });
      await act();
      try { await page.waitForFunction(() => (globalThis as any).gone > 0, undefined, { timeout: scaled(3000) }); } catch { assert.fail(`${why}: still out`); }
      const took = await page.evaluate(() => (globalThis as any).gone - (globalThis as any).from);
      assert.ok(took <= scaled(ms), `${why}: gone after ${Math.round(took)} ms`);
    },
  };
  return s;
}

for (const [name, engine] of ENGINES) test(`a hidden sidebar goes when the pointer has left it, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  const s = await open(browser, 'arcadia');
  const over = async () => { await s.mount(); const box = await s.out(); await elapse(320, 'shown long enough to go'); return box; };

  await t.test('one place told over the page, and none after it', async () => {
    await over();
    await s.stays('the pointer on it');
    await s.goes('over the page', () => s.at(800, 400));
  });
  await t.test('up into the menu bar, down onto the Dock, out of the zone at the edge', async () => {
    for (const [x, y] of [[4, -20], [4, 920], [20, -40], [100, 930], [600, -3]]) {
      await over();
      await s.at(4, y < 0 ? 1 : 899);
      await s.goes(`out at ${x}, ${y}`, () => s.left(x, y));
    }
  });
  await t.test('a few pixels over the top on the way to the window\'s buttons, or under the foot: a moment, then it goes; back on it, it stays', async () => {
    for (const [x, y, back] of [[4, -2, 8], [100, -8, 8], [100, 908, 890]]) {
      await over();
      await s.at(x, back);
      await s.left(x, y);
      await s.stays(`a slip to ${x}, ${y}`, HIDES + 150);
      await s.at(x, back);
      await s.stays('back on it', NEAR + 100);
      await s.goes(`left there, at ${x}, ${y}`, () => s.left(x, y), NEAR + 300);
    }
  });
  await t.test('past the edge it came out at: a moment, then it goes; back on it, it stays', async () => {
    await over();
    await s.left(-12, 400);
    await s.stays('a throw that went over the edge', HIDES + 100);
    await s.at(100, 400);
    await s.stays('back on it', NEAR + 200);
    await s.goes('on, onto the display beside', () => s.left(-300, 400));
    await over();
    await s.goes('left there, just past it', () => s.left(-12, 400), NEAR + 300);
  });
  await t.test('just beside it a moment longer than over the page, and not for good', async () => {
    const box = await over();
    await s.at(box.right + 8, 400);
    await s.stays('a slip', HIDES + 100);
    await s.goes('left there', async () => {}, NEAR + 300);
  });
  await t.test('nowhere over Margin any more: another Desktop, Mission Control, another window over it', async () => {
    await over();
    await s.goes('gone', () => s.left(0, 0, true), 200);
    await s.at(0, 400);
    assert.equal(await s.side(), 'peek', 'and out at the edge as ever');
  });
  await t.test('something opened from it and closed again: where the pointer is decides, with no move', async () => {
    await over();
    await s.page.evaluate(() => T.rtSetUi({ menu: { kind: 'add', x: 60, y: 60, items: [] } } as any));
    await s.at(800, 400);
    await s.page.evaluate(() => T.rtDispatch('newSpace.open'));
    await s.stays('Create a Space open in it', 500);
    await s.goes('closed, the pointer over the page', () => s.page.evaluate(() => { T.rtDispatch('newSpace.cancel'); }));
    await over();
    await s.page.evaluate(() => T.rtDispatch('newSpace.open'));
    await s.page.evaluate(() => { T.rtDispatch('newSpace.cancel'); });
    await s.stays('closed, the pointer on it');
    await s.page.evaluate(() => T.rtDispatch('library.open'));
    assert.equal(await s.side(), 'open');
    await s.page.evaluate(() => T.rtDispatch('library.close'));
    await s.stays('the Library closed, the pointer on it');
    // (Over the page beside the Library for a while, and back; and there as it closes.)
    await s.page.evaluate(() => T.rtDispatch('library.open'));
    const beside = await s.page.evaluate(() => document.querySelector('.library')!.getBoundingClientRect().right + 100);
    await s.at(beside, 400);
    await elapse(NEAR + 100, 'longer than a sidebar the pointer left stays');
    await s.at(100, 400);
    await s.page.evaluate(() => T.rtDispatch('library.close'));
    await s.stays('the Library closed, the pointer back on it');
    await s.page.evaluate(() => T.rtDispatch('library.open'));
    await s.at(beside, 400);
    await s.goes('the Library closed, the pointer over the page', () => s.page.evaluate(() => { T.rtDispatch('library.close'); }), 100);
    // (Asked for with it hidden: the card's own closing takes it, unless the pointer is on it by then.)
    await s.mount();
    await s.page.evaluate(() => T.rtDispatch('newSpace.open'));
    await s.at(100, 400);
    await s.page.evaluate(() => T.rtDispatch('newSpace.cancel'));
    await s.stays('the pointer on it by then');
  });
  await t.test('a panel over the page, not of its own, doesn\'t hold it out', async () => {
    for (const panel of ['boost.open', 'activity.media', 'easel.open']) {
      const box = await over();
      await s.page.evaluate((panel) => T.rtDispatch(panel), panel);
      assert.equal(await s.page.evaluate(() => __rt.runtime!.busy()), true, `${panel}: open`);
      await s.goes(`${panel}: open, the pointer far from the sidebar`, () => s.at(box.right + 500, 400));
    }
  });
  await t.test('a drag let go where nothing heard it: over a moment later, the pointer moving on or lying still, and the sidebar with it', async () => {
    await over();
    await s.page.evaluate(() => { const w = window as any; w.cancels = 0; document.addEventListener('pointercancel', () => { w.cancels++; }, true); });
    const cancels = () => s.page.evaluate(() => (window as any).cancels as number);
    const tab = s.page.locator('.margin-sidebar .tabs [m-drag=tab]').first();
    await tab.scrollIntoViewIfNeeded();
    const row = (await tab.boundingBox())!;
    await s.page.mouse.move(row.x + 60, row.y + 10);
    await s.page.mouse.down();
    // (Where the pointer was as it was pressed, told late: a press held still goes on.)
    await s.at(row.x + 60, row.y + 10);
    await elapse(450, 'longer than a release still on its way takes');
    assert.equal(await cancels(), 0, 'the place of the press itself says nothing');
    await s.page.mouse.move(row.x + 60, row.y - 40, { steps: 4 });
    const dragged = () => s.page.evaluate(() => !!document.querySelector('.m-dragging'));
    assert.equal(await dragged(), true);
    await s.at(700, 400, true);
    await s.stays('a drag held over the page', 700);
    await s.at(720, 400);
    await s.at(730, 400, true);
    await elapse(450, 'longer than a release still on its way takes');
    assert.equal(await dragged(), true, 'held after all');
    // (A few more places within that time, and then none.)
    await s.goes('no button held since', async () => { for (const x of [740, 780, 820]) await s.at(x, 400); }, 400 + HIDES + 300);
    assert.equal(await dragged(), false);
    await s.page.mouse.up();
  });
  await t.test('brought out by its key: till the key or a press on the page, and with the pointer once that has been on it', async () => {
    await s.mount();
    await s.at(800, 400);
    await s.page.evaluate(() => T.rtSidebarKey());
    await s.stays('the pointer never on it', NEAR + 300);
    await s.goes('a press on the page', () => s.page.evaluate(() => T.rtPressedAway()), 100);
    await s.page.evaluate(() => T.rtSidebarKey());
    await s.at(100, 400);
    await s.stays('the pointer on it');
    await s.goes('and off it', () => s.at(800, 400));
    // Escape takes it back whether the pointer has been on it or not.
    for (const x of [800, 100]) {
      await s.page.evaluate(() => T.rtSidebarKey());
      await s.at(x, 400);
      await s.goes(`Escape, the pointer at ${x}`, () => s.page.keyboard.press('Escape'), 100);
    }
    // (Put away by its key with the pointer resting at the edge: not straight back out.)
    await s.at(0, 400);
    assert.equal(await s.side(), 'peek');
    await s.page.evaluate(() => T.rtSidebarKey());
    await s.at(0, 401);
    await elapse(200, 'longer than the pointer rests at the edge before it comes out');
    assert.equal(await s.side(), 'hidden');
    await s.at(200, 400);
    await s.at(0, 400);
    assert.equal(await s.side(), 'peek', 'away from the edge and back: out');
  });
  await t.test('it doesn\'t come out for a pointer that leaves the window', async () => {
    await s.mount();
    await s.at(300, 400);
    await s.left(-20, 400);
    await elapse(200, 'longer than the pointer rests in the zone before it comes out');
    assert.equal(await s.side(), 'hidden', 'over the edge at once, onto a display beside it');
    // (A host whose pointer the page follows by its own events: another window came over it, far inside the page.)
    await s.mount({}, {}, { windowHover: false });
    await s.page.mouse.move(600, 500);
    await s.page.evaluate(() => { document.documentElement.dispatchEvent(new MouseEvent('mouseout', { clientX: 300, clientY: 500, bubbles: true })); });
    await elapse(200, 'longer than the pointer rests in the zone before it comes out');
    assert.equal(await s.side(), 'hidden', 'nowhere near the edge');
    await s.page.mouse.move(0, 500);
    await s.becomes('peek');
  });
  await t.test('it comes out for a pointer that means it', async () => {
    const zone = await s.page.evaluate(() => parseFloat(document.querySelector<HTMLElement>('.peek-zone')!.style.getPropertyValue('--m-reveal-zone')));
    await s.mount();
    await s.at(zone - 3, 300);
    await s.at(zone + 60, 380);
    await elapse(200, 'longer than the pointer rests in the zone before it comes out');
    assert.equal(await s.side(), 'hidden', 'through the zone on its way elsewhere');
    await s.at(zone - 3, 300);
    await s.becomes('peek');
    // A selection, or a scroll bar at the page's left edge: not while the button is held, nor as it's let go there.
    await s.mount();
    for (const x of [60, zone - 3, 0]) await s.at(x, 300, true);
    await s.at(0, 300);
    await elapse(200, 'longer than the pointer rests in the zone before it comes out');
    assert.equal(await s.side(), 'hidden', 'a button held');
    await s.at(300, 300);
    await s.at(0, 300);
    assert.equal(await s.side(), 'peek');
    // … but pushed against the edge anew it does, with no way out of the zone first; the zone alone doesn't.
    await s.mount();
    await s.at(zone - 3, 300, true);
    await s.at(zone - 3, 300);
    await elapse(500, 'longer than a push has to wait after a button let go');
    await s.at(zone - 4, 300);
    await elapse(200, 'longer than the pointer rests in the zone before it comes out');
    assert.equal(await s.side(), 'hidden', 'resting where the button was let go');
    await s.at(0, 300);
    await s.becomes('peek');
    // Let go at the very edge: still pushed against it a while later.
    await s.mount();
    await s.at(0, 300, true);
    await s.at(0, 300);
    await elapse(400, 'longer than a push has to wait after a button let go');
    assert.equal(await s.side(), 'hidden');
    await s.at(0, 302);
    await s.becomes('peek');
    // A docked one put away by its key, where the pointer is not known: the first place in the zone is where it was; pushed on, out.
    await s.mount({ sidebarPinnedOpen: true });
    assert.equal(await s.side(), 'open');
    await s.page.evaluate(() => T.rtDispatch('sidebar.toggle'));
    await s.becomes('hidden');
    await s.at(0, 300);
    await elapse(400, 'longer than a push has to wait after it was put away');
    assert.equal(await s.side(), 'hidden');
    await s.at(0, 304);
    await s.becomes('peek');
    // On the right.
    await s.mount({ sidebarSide: 'right' });
    await s.at(0, 300);
    assert.equal(await s.side(), 'hidden', 'not at the other edge');
    await s.out();
    await s.goes('off it, on the right', () => s.at(500, 400), HIDES + 450);
  });
});

for (const [name, engine] of ENGINES) test(`in every theme it goes with the pointer: off it, over each page of Margin's own too; at its window's edges it stays, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  const all = themesInScope(PACKAGE_THEMES, (id) => id);
  await Promise.all([0, 1, 2, 3].map(async (part) => {
    for (const id of all.filter((_, i) => i % 4 === part)) await t.test(id, async (t) => {
      const s = await open(browser, id);
      t.after(() => s.page.close());
      for (const [i, ui] of [{}, { themesPage: true }, { settingsPage: true }, { briefPage: true }].entries()) {
        const what = Object.keys(ui)[0] ?? 'the new tab', side = i % 2 ? 'right' : 'left';
        await s.mount({ sidebarSide: side }, ui);
        const box = await s.out(), middle = (box.left + box.right) / 2;
        // (The rim round a floating one is on the way to its buttons.)
        await s.at(middle, 0);
        if (i < 2) await s.stays(`${what}: at the window's top edge over it`, NEAR + 100);
        else await elapse(320, 'shown long enough to go');
        await s.goes(`${what}: off it`, () => s.at(side === 'left' ? 900 : 380, 450));
      }
    });
  }));
});

for (const [name, engine] of ENGINES) test(`a space of another theme chosen in it: out as long as the pointer is on it, never away meanwhile, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  for (const motion of ['reduce', 'no-preference'] as const) await t.test(motion === 'reduce' ? 'without motion' : 'with its motion', async (t) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: motion });
    t.after(() => page.close());
    page.setDefaultTimeout(scaled(10_000));
    const errors = await mountSpaces(page, { spaces: [{ id: 'home', theme: 'arcadia' }, { id: 'work', theme: 'pixel' }], settings: { sidebarPinnedOpen: false } });
    const out = () => page.evaluate(() => document.querySelector('[data-sidebar]')?.getAttribute('data-sidebar'));
    const to = (x: number, y: number) => page.evaluate(([x, y]) => (window as any).send('pointer', { x, y }), [x, y]);
    await to(600, 400);
    await to(0, 400);
    await page.waitForFunction(() => document.querySelector('[data-sidebar]')?.getAttribute('data-sidebar') === 'peek');
    await to(100, 400);
    // Each frame's word, from the choice on: no frame of it away.
    await page.evaluate(() => {
      const w = window as any;
      w.seen = [];
      const look = () => { w.seen.push(document.querySelector('[data-sidebar]')?.getAttribute('data-sidebar') ?? 'none'); w.raf = requestAnimationFrame(look); };
      look();
      w.marginApp.devDispatch('space.switch', 'work');
    });
    await page.waitForFunction(() => (window as any).marginApp.stats().themeDrawn === 'pixel');
    await elapse(900, 'the change over, and longer than a sidebar the pointer left stays');
    assert.equal(await out(), 'peek', 'still out, the pointer on it');
    assert.deepEqual(await page.evaluate(() => [...new Set((window as any).seen)]), ['peek'], 'in every frame');
    await to(900, 400);
    await page.waitForFunction(() => document.querySelector('[data-sidebar]')?.getAttribute('data-sidebar') === 'hidden');
    assert.deepEqual(errors, []);
  });
  // (It was drawn ahead with the sidebar hidden: that slid in, see-through, over the one there. And what of the old one is beside
  // a narrower new one stood there to the last frame.)
  await t.test('the next theme\'s sidebar comes in where it is, the one before gone as it\'s in', async (t) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });
    t.after(() => page.close());
    page.setDefaultTimeout(scaled(10_000));
    const errors = await mountSpaces(page, { spaces: [{ id: 'home', theme: 'arcadia' }, { id: 'work', theme: 'macintosh' }], settings: { sidebarPinnedOpen: false } });
    await made(page);
    await holdClock(page);
    const tick = () => page.evaluate(async () => {
      const w = window as any;
      await w.tick(16);
      const el = [...document.querySelectorAll<HTMLElement>('margin-next-space')].find((el) => el.style.visibility === 'visible' && !el.hasAttribute('m-ready'));
      const opacity = (el: Element) => Number(getComputedStyle(el).opacity), side = (r: ParentNode) => r.querySelector('.margin-sidebar')!;
      return { drawn: w.marginApp.stats().themeDrawn as string, in: el ? opacity(el) : 0, left: el ? side(w.roots.get(el.firstElementChild)).getBoundingClientRect().left : null, old: opacity(side(document)) };
    });
    for (const x of [600, 0, 100]) { await page.evaluate((x) => (window as any).send('pointer', { x, y: 400 }), x); for (let i = 0; i < 20; i++) await tick(); }
    await page.evaluate(() => (window as any).marginApp.devDispatch('space.switch', 'work'));
    const seen = [];
    for (let i = 0; i < 90 && seen.at(-1)?.drawn !== 'macintosh'; i++) seen.push(await tick());
    const coming = seen.filter((f) => f.in > 0 && f.in < 1);
    assert.ok(coming.length > 10 && seen.at(-1)!.drawn === 'macintosh', `${coming.length} frames of it coming in`);
    const place = await page.evaluate(() => document.querySelector('.margin-sidebar')!.getBoundingClientRect().left);
    assert.deepEqual(coming.filter((f) => Math.abs(f.left! - place) > 0.5).map((f) => [f.in, f.left]), [], `at ${place} in every frame`);
    assert.ok(coming.every((f) => f.in > 0.7 || f.old === 1), 'the one before whole under it at first');
    assert.ok(coming.at(-1)!.old < 0.25, `and nearly gone in its last frame: ${coming.at(-1)!.old}`);
    // Turned round while that goes: it's all there again.
    await page.evaluate(() => (window as any).marginApp.devDispatch('space.switch', 'home'));
    let now = await tick();
    for (let i = 0; i < 90 && now.old > 0.6; i++) now = await tick();
    assert.ok(now.old <= 0.6 && now.in < 1 && now.drawn === 'macintosh', `on its way: ${JSON.stringify(now)}`);
    await page.evaluate(() => (window as any).marginApp.devDispatch('space.switch', 'work'));
    now = await tick();
    assert.ok(now.in > 0 && now.in < 1 && now.old < 1, 'both sidebars turn back in motion, neither jumps to its end');
    for (let i = 0; i < 90 && now.in > 0; i++) now = await tick();
    assert.deepEqual([now.drawn, now.in, now.old], ['macintosh', 0, 1]);
    assert.equal(await page.evaluate(() => document.querySelector<HTMLElement>('.margin-sidebar')!.style.animation), '');
    assert.deepEqual(errors, []);
  });
});

for (const [name, engine] of ENGINES) test(`what else comes with the pointer goes with it: one word that it's nowhere takes a folder's card, a hint and every mark, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(scaled(10_000));
  const errors = await mountSpaces(page, { spaces: [{ id: 'home', theme: 'arcadia' }], crowded: true, settings: { sidebarPinnedOpen: true } });
  const hover = (at: object = {}) => page.evaluate((at) => (window as any).send('hoverAt', at), at);
  const on = async (selector: string) => {
    await page.locator(selector).first().scrollIntoViewIfNeeded();
    // (Where it has come to rest, three frames running: a list still scrolling takes the row from under the pointer.)
    const b = await page.locator(selector).first().evaluate((el) => new Promise<{ x: number, y: number, width: number, height: number }>((done) => {
      let last = '', same = 0;
      const tick = () => {
        const { x, y, width, height } = el.getBoundingClientRect(), now = [x, y, width, height].join();
        same = now === last ? same + 1 : 0;
        last = now;
        if (same >= 3) done({ x, y, width, height }); else requestAnimationFrame(tick);
      };
      tick();
    }));
    for (const n of [0, 2]) await hover({ x: b.x + b.width / 2 + n, y: b.y + b.height / 2 });
  };
  const nothing = async (what: string) => {
    await hover();
    await page.waitForFunction(() => !document.querySelector('[m-hover], [m-hover-hint], m-tool-hint, m-folder-card:not([m-closing]) .folder-card'), undefined).catch(() => assert.fail(`${what}: something was left`));
  };
  await on('.folder:not(.open)');
  await page.waitForSelector('m-folder-card:not([m-closing]) .folder-card');
  await nothing('a folder\'s card');
  await on('.margin-sidebar button[data-help]:not([disabled])');
  await page.waitForSelector('m-tool-hint');
  await nothing('a hint');
  assert.deepEqual(errors, []);
});
