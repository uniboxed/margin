// What a slide of the sidebar's costs from frame to frame, in Margin's real page with the app's part played
// (spaces-fixture.ts): only the parts that move are given anything new. The rows aren't (each frame styled all of them anew:
// 8 ms with 60 tabs, 20 with 200), nor is the window painted for a color that changes. What it takes in milliseconds:
// `node tests/theme/bench-motion.ts --slides`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Browser, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { library, made, mountSpaces, type Space, type SpacesOptions } from './spaces-fixture.ts';
import { holdClock } from './film-spaces.ts';
import { elapse, scaled } from '../support/wait.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const HOME: Space = { id: 'home', theme: 'arcadia', color: '#6c5ce7' }, WORK: Space = { id: 'work', theme: 'arcadia', color: '#0a9d6c' };

async function shown(browser: Browser, options: SpacesOptions, run: (page: Page) => Promise<void>) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = await mountSpaces(page, options);
  await run(page);
  assert.deepEqual(errors, []);
  await page.close();
}
/** The fingers' moves, `n` of `dx` each, and after every one what the page has: `read` for the elements of `rows`. */
const drag = (page: Page, dx: number, n: number, rows: string, names: string[]) => page.evaluate(async ([dx, n, rows, names]) => {
  const w = window as any, root = document.querySelector('.arcadia') as HTMLElement;
  const seen: { rows: string[], root: string, marks: string[], pane: string, library: string, page: number, dots: string }[] = [];
  w.phase('mayBegin'); w.phase('began');
  for (let i = 0; i < n; i++) {
    w.wheel(dx);
    await w.frame(); await w.frame();
    const of = (sel: string) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).transform : 'none'; };
    seen.push({
      rows: [...document.querySelectorAll(rows)].map((el) => { const s = getComputedStyle(el); return [s.color, ...names.map((k) => s.getPropertyValue(k).trim())].join('|'); }),
      root: root.getAttribute('style') ?? '', marks: root.getAttributeNames().filter((k) => /^m-(space-blend|library)/.test(k)).sort(),
      pane: of('.space-pane:not(.m-swipe-ghost)'), library: of('.library'), page: document.querySelector('m-page')!.getBoundingClientRect().left,
      dots: (document.querySelector('m-window-controls') as HTMLElement | null)?.style.getPropertyValue('--m-space-blend') ?? '',
    });
  }
  return seen;
}, [dx, n, rows, names] as const);

for (const [name, engine] of ENGINES) {
  const each = (what: string, run: (browser: Browser) => Promise<void>) => test(`${what}, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try { await run(browser); } finally { await browser.close(); }
  });

  each('between two spaces of one theme only the lists move: no row, nor the theme\'s root, is given anything new', (browser) => shown(browser, { spaces: [HOME, WORK], crowded: true }, async (page) => {
    const before = await page.evaluate(() => { const c = document.createElement('canvas').getContext('2d')!; c.fillStyle = /color\([^)]*\)|rgba?\([^)]*\)/.exec(getComputedStyle(document.querySelector('.page')!).boxShadow)![0]; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); });
    const { decodePng } = await import('./page-card.ts');
    const point = async () => decodePng(await page.screenshot({ clip: { x: 1276, y: 300, width: 1, height: 1 }, animations: 'disabled' }))(0, 0);
    const rest = await point(); // (the ground there, the page's own shadow on it)
    const seen = await drag(page, 14, 14, '.margin-sidebar .tabs-section .tab', ['--m-swipe-offset', '--m-swipe-progress', '--m-space-blend', '--space-shown', '--frame', '--ground']);
    const moved = seen.slice(1); // (the first makes the copy beside it)
    assert.ok(new Set(moved.map((s) => s.pane)).size === moved.length, 'the list is somewhere else each time');
    assert.ok(moved[0].rows.length > 100, `${moved[0].rows.length} rows, both spaces'`);
    for (const s of moved) assert.deepEqual([s.rows, s.root, s.marks], [moved[0].rows, moved[0].root, moved[0].marks]);
    // (But the window's buttons, whose dots are the ground's color.)
    assert.ok(new Set(moved.map((s) => s.dots)).size === moved.length && moved.every((s) => Number(s.dots) > 0), moved.map((s) => s.dots).join(' '));
    // The ground: Margin's two colors, this space's under the one coming in, as far as it's come; the theme's own clear.
    const ground = await page.evaluate(() => { const card = getComputedStyle(document.querySelector('.page')!).boxShadow; return { clear: /^(rgba\(0, 0, 0, 0\)|transparent)/.test(card), marked: document.querySelector('.arcadia')!.hasAttribute('m-space-blend-drawn') }; });
    assert.deepEqual(ground, { clear: true, marked: true });
    const at = await point(), home = before, far = Math.abs(parseFloat(seen.at(-1)!.pane.split(',')[4])) / 260;
    const want = [0x0a, 0x9d, 0x6c].map((v) => v * 0.3 + 0xf0 * 0.7);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(at[i] - (rest[i] + (want[i] - home[i]) * far)) <= 5, `${[...at]} at ${far}, from ${home} (${[...rest]}) to ${want}`);
    // Back where it began: the theme's own again.
    await page.evaluate(() => { const w = window as any; w.phase('cancelled'); });
    await page.waitForFunction(() => !document.querySelector('.m-swiping') && !document.querySelector('.arcadia')!.hasAttribute('m-space-blend-drawn'), null, { timeout: scaled(4000) });
    assert.equal(await page.evaluate(() => (document.querySelector('m-window-controls') as HTMLElement).style.getPropertyValue('--m-space-blend')), '');
  }));

  each('to a background, from one, or between two: only Margin\'s layer changes', async (browser) => {
    const picked = (colors: string[]) => ({ colors, intensity: 0.6, texture: 'grain', amount: 0.3, appearance: 'light' });
    for (const [from, to] of [[picked(['#f7c7d3']), picked(['#8ec5fc'])], [null, picked(['#8ec5fc'])], [picked(['#f7c7d3']), null]]) await shown(browser, { spaces: [{ ...HOME, background: from }, { ...WORK, background: to }], crowded: true }, async (page) => {
      const seen = (await drag(page, 14, 10, '.margin-sidebar .tabs-section .tab', ['--m-swipe-offset', '--m-space-blend', '--frame'])).slice(1);
      for (const s of seen) assert.deepEqual([s.rows, s.root, s.marks], [seen[0].rows, seen[0].root, seen[0].marks]);
    });
  });

  each('the Library\'s slide: it, the page and the sidebar move, no row in them is given anything new; what takes the pointer is read as it begins and once it rests', (browser) => {
    const spaces = [HOME, WORK];
    return shown(browser, { spaces, crowded: true }, async (page) => {
      const state = library(spaces, 'home', { crowded: true });
      state.archive = Array.from({ length: 200 }, (_, i) => ({ id: `a-${i}`, url: `https://old${i}.example/`, title: `Put away ${i}`, spaceId: 'home', favIconUrl: '', closedAt: Date.now() - i * 3_600_000 }));
      await page.evaluate((state) => {
        const w = window as any, own = w.webkit.messageHandlers.margin.postMessage;
        w.told = [];
        w.webkit.messageHandlers.margin.postMessage = (m: any) => { w.told.push(m.op); return own(m); };
        w.send('state', { state });
      }, state);
      await page.evaluate(async () => { const w = window as any; for (let i = 0; i < 20; i++) await w.frame(); w.told.length = 0; });
      const seen = await drag(page, -14, 26, '.margin-sidebar .tabs-section .tab', ['--lib-p', '--card-shift', '--card-left', '--m-library-progress', '--bars']);
      const moved = seen.slice(1);
      assert.ok(new Set(moved.map((s) => s.library)).size === moved.length && moved.at(-1)!.page > moved[0].page + 40, `${moved[0].page} to ${moved.at(-1)!.page}`);
      for (const s of moved) assert.deepEqual(s.rows, moved[0].rows);
      const told: string[] = await page.evaluate(() => (window as any).told);
      assert.ok(told.filter((op) => op === 'layout').length >= 10, 'the page\'s place is told each time');
      assert.ok(told.filter((op) => op === 'hits').length <= 3, `${told.filter((op) => op === 'hits').length} times`);
      // Its rows in view only while it moves; as far as ever once it's there.
      const rows = () => page.evaluate(() => { const list = document.querySelector('.library m-spacer')?.parentElement; return { drawn: list ? [...list.children].filter((c) => c.localName !== 'm-spacer').length : 0, tall: list ? list.clientHeight : 0 }; });
      const during = await rows();
      assert.ok(during.drawn > 4 && during.drawn < 45, JSON.stringify(during));
      await page.evaluate(() => (window as any).lift());
      await page.waitForFunction((n) => { const list = document.querySelector('.library m-spacer')?.parentElement; return !document.querySelector('.m-swiping') && !!list && list.children.length > n * 1.6; }, during.drawn, { timeout: scaled(4000) });
    });
  });

  each('the Library\'s slide over the page, from a hidden sidebar and from one brought out: no row is given anything new', async (browser) => {
    for (const out of [false, true]) await shown(browser, { spaces: [HOME, WORK], crowded: true, settings: { sidebarPinnedOpen: false } }, async (page) => {
      if (out) { await page.mouse.move(640, 300); await page.mouse.move(1, 300, { steps: 3 }); await page.waitForFunction(() => document.querySelector('.arcadia')!.getAttribute('data-sidebar') === 'peek', null, { timeout: scaled(4000) }); }
      await holdClock(page);
      const state = library([HOME, WORK], 'home', { crowded: true, settings: { sidebarPinnedOpen: false } });
      state.archive = Array.from({ length: 54 }, (_, i) => ({ id: `a-${i}`, url: `https://old${i}.example/`, title: `Put away ${i}`, spaceId: 'home', favIconUrl: '', closedAt: Date.now() - i * 3_600_000 }));
      await page.evaluate((state) => (window as any).send('state', { state }), state);
      for (const action of ['library.open', 'library.close']) {
        const seen = await page.evaluate(async (action) => {
          const w = window as any, root = document.querySelector<HTMLElement>('.arcadia')!, out: { p: string, rows: string }[] = [];
          const names = ['--lib-p', '--card-shift', '--card-left', '--m-library-progress', '--bars', '--side-seen', '--m-library-home', '--m-library-more', '--m-library-tall', '--m-library-x', '--m-library-y', '--lib-up'];
          w.marginApp.devDispatch(action);
          for (let i = 0; i < 40 && (i < 5 || root.hasAttribute('m-library-swipe')); i++) {
            await w.tick(16);
            if (!root.hasAttribute('m-library-swipe')) continue;
            const rows = ['.margin-sidebar .tabs-section .tab', '.library .lib-row'].map((sel) => {
              const row = document.querySelector(sel);
              if (!row) throw new Error('missing ' + sel);
              const style = getComputedStyle(row);
              return [style.color, ...names.map((k) => style.getPropertyValue(k).trim())].join('|');
            });
            out.push({ p: root.style.getPropertyValue('--m-library-progress'), rows: rows.join('\n') });
          }
          return out;
        }, action);
        assert.ok(new Set(seen.map((s) => s.p)).size > 3, `${action}: ${seen.length} frames`);
        assert.deepEqual([...new Set(seen.map((s) => s.rows))].length, 1, `${out ? 'brought out' : 'hidden'}, ${action}: ${[...new Set(seen.map((s) => s.rows.split('\n')[0]))].slice(0, 3).join('  ')}`);
      }
    });
  });

  each('the spaces beside the one shown are made again only once nothing has changed for a while', (browser) => shown(browser, { spaces: [HOME, WORK] }, async (page) => {
    const state = library([HOME, WORK], 'home');
    await page.evaluate(() => {
      const w = window as any, own = Element.prototype.attachShadow;
      w.made = 0;
      Element.prototype.attachShadow = function (o) { if (!this.isConnected && o.mode === 'open') w.made++; return own.call(this, o); };
      w.asBefore = () => { Element.prototype.attachShadow = own; };
    });
    const count = () => page.evaluate(() => (window as any).made as number);
    await elapse(2200, 'those of the page\'s start, and a space just come to is made ready for at once');
    const before = await count();
    const id = Object.keys(state.openTabs.tabs)[0];
    for (let i = 0; i < 5; i++) {
      state.openTabs.tabs[id].title = `(${i}) Messages`;
      await page.evaluate((state) => (window as any).send('state', { state }), state);
      await elapse(120, 'a page whose title changes again and again');
    }
    const during = await count() - before;
    await elapse(1200, 'nothing has changed for a while');
    const after = await count() - before;
    await page.evaluate(() => (window as any).asBefore());
    assert.deepEqual([during, after], [0, 1]);
  }));

  each('with the pointer on the sidebar the next space\'s own theme is painted before anything moves, one at the most; gone a while after the pointer', (browser) => shown(browser, { spaces: [HOME, { ...WORK, theme: 'luna' }, { id: 'side', theme: 'metro', color: '#0984e3' }] }, async (page) => {
    await made(page, 'work');
    const ready = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('margin-next-space')].map((el) => [el.hasAttribute('m-ready'), getComputedStyle(el).visibility, getComputedStyle(el).opacity].join(' ')));
    assert.ok((await ready()).every((l) => l === 'false hidden 0'), String(await ready()));
    await page.mouse.move(120, 300);
    await page.waitForFunction(() => document.querySelectorAll('margin-next-space[m-ready]').length === 1, null, { timeout: scaled(4000) });
    assert.equal((await ready()).filter((l) => l === 'true visible 0').length, 1, String(await ready()));
    // (Still, as the fingers move the lists: it was painted for that.)
    await drag(page, 14, 3, '.nothing', []);
    assert.equal((await ready()).filter((l) => l === 'true visible 0').length, 1, String(await ready()));
    await page.evaluate(() => (window as any).phase('cancelled'));
    await page.waitForFunction(() => !document.querySelector('.m-swiping'), null, { timeout: scaled(4000) });
    await page.mouse.move(700, 300);
    await page.waitForFunction(() => !document.querySelector('margin-next-space[m-ready]'), null, { timeout: scaled(6000) });
    assert.ok((await ready()).every((l) => l === 'false hidden 0'), String(await ready()));
  }));

  each('an open folder\'s icon is turned without a third dimension: one is a layer, and so was every row after it in a slide', (browser) => shown(browser, { spaces: [HOME, WORK], crowded: true }, async (page) => {
    const turned = await page.evaluate(() => [...document.querySelectorAll('.margin-sidebar .folder.open .folder-icon i')].map((el) => getComputedStyle(el).transform));
    assert.ok(turned.length >= 2 && turned.every((t) => t.startsWith('matrix(')), String(turned));
  }));
}
