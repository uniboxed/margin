// The runtime's behaviors (app/shared/ui/behaviors/) with the theme kit's example
// (a theme with a sidebar of its own; Arcadia's: arcadia.test.ts) in real engines, Playwright's WebKit and Chromium, headless, on a blank page
// whose every network request is refused; real pointer, wheel and keyboard
// input through Playwright. The host is the mock (ui/host.ts): each test
// checks the messages it received. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { arcadiaBuilt } from '../../app/shared/ui/themes/packages.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { SLOW, elapse, eventually, scaled, until } from '../support/wait.ts';

// What the harness puts on the page's window (harness.ts), as the page functions below read it.
declare const T: Harness;
declare const __rt: HarnessRt;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
// Each theme's sidebar: its root, the page's left inset docked, and its
// width setting's default, bounds and a 50 px drag (snapped to its step).
const THEMES = [
  ['my-theme', EXAMPLE, { root: '.my-theme', docked: 286, def: 252, min: 200, max: 360, dragged: 304 }],
] as const;
const SCROLL = /^(sidebarScroll|setSidebarScroll)$/;

for (const [name, engine] of ENGINES) for (const [themeId, dir, th] of themesInScope(THEMES)) {
  const gap = th.docked - th.def; // the page's left inset less the sidebar's width
  test(`behaviors in ${themeId}, ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    // THROTTLE=6 npm run test:theme: Chromium's CPU that many times slower, as on a busy CI runner (what a check
    // made too early looks like there).
    if (process.env.THROTTLE && name === 'chromium') await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE) });
    const seen: { requests: string[], errors: string[] } = { requests: [], errors: [] };
    page.on('request', (r) => { if (!/^(data|blob|about):/.test(r.url())) seen.requests.push(r.url()); });
    page.on('pageerror', (e) => seen.errors.push(e.message));
    await context.route('**/*', (route) => route.abort());
    await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
    await page.addScriptTag({ content: script });
    const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
    assert.equal((await ev(([p, i]) => T.loadBuiltin(p, i), [themeForPage(dir), themeId])).ok, true);

    const mount = (options = {}) => ev((o) => T.mountRuntime(o), options);
    const sent = async ({ scroll = false } = {}) => (await ev(() => T.rtSent())).filter(([type]) => scroll || !SCROLL.test(type));
    const lastSent = async (type: string) => (await sent({ scroll: true })).filter(([t2]) => t2 === type).at(-1) ?? null;
    // (`as`: a step reads the view model, the box of an element it names, once they're there: were one not, the step
    // fails where it reads it.)
    const vm = () => ev(() => T.rtVmFull()) as Promise<NonNullable<ReturnType<Harness['rtVmFull']>>>;
    const ui = () => ev(() => T.rtUi());
    const rect = (selector: string, nth = 0) => ev(({ s, n }) => T.rtRect(s, n), { s: selector, n: nth }) as Promise<NonNullable<ReturnType<Harness['rtRect']>>>;
    // Into view in its list first (rtBox), then its box.
    const shown = async (selector: string, nth = 0) => { await ev(({ s, n }) => T.rtBox(s, n), { s: selector, n: nth }); return rect(selector, nth); };
    const click = async (selector: string, nth = 0) => { const b = await shown(selector, nth); assert.ok(b, selector); await page.mouse.click(b.x, b.y); };
    const today = () => ev(() => T.rtTodayIds(8));
    // The fonts in, and every animation that ends (rows sliding: ui/row-motion.ts; a drop's copy landing) over: a
    // virtual Mac draws 100-250 ms apart, so a box read twice 50 ms apart can match while the row is on its way. The
    // runtime's own root's too: the document's list leaves out a shadow root's (the sidebar's, here), so this once
    // passed while the rows were still sliding, and a press or a scroll into view went by where they were drawn on
    // their way (CI, 2026-12-02).
    const still = () => page.waitForFunction(() => {
      const root = (window as any).__rt?.target as Document | ShadowRoot | undefined;
      const all = [...document.getAnimations(), ...(root && root !== document ? root.getAnimations() : [])];
      return document.fonts.status === 'loaded' && all.every((a) =>
        (a.playState !== 'running' && !a.pending) || !Number.isFinite(Number(a.effect?.getComputedTiming().endTime)));
    }, undefined, { timeout: 5000 * SLOW });
    // Its box once it has stopped moving: its animations over, then the same over three frames running, read in the
    // page at each frame, and the element itself what's under its middle (after a drop the list is drawn again, and
    // a scroll into view moves it, a frame or more later on a slow machine: a virtual Mac's frames come 100-250 ms
    // apart, so two reads 50 ms apart from here could match mid-way, and a press there found no row: CI, 2026-12-02).
    const settled = async (selector: string, nth = 0) => {
      await shown(selector, nth);
      await still();
      await ev(({ s, n }) => new Promise<void>((done) => {
        let last = '', same = 0, frames = 0;
        const tick = () => {
          const now = JSON.stringify(T.rtRect(s, n));
          same = now === last ? same + 1 : 0;
          last = now;
          if ((same >= 2 && T.rtRowsStill() && T.rtHit(s, n)) || ++frames > 240) done(); else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }), { s: selector, n: nth });
      return rect(selector, nth);
    };
    // A drag's two ends at once: each into view in its list, then read in the same frame, once neither has moved over
    // three frames running, no row is sliding (a slide not started yet holds a row still where it's going from) and
    // each is what's under its middle (two settled one after the other could each be right and the list move between
    // them: CI run 46843565005 pressed where the first had been, the rows 43-93 px lower by then). Scrolled into view
    // once the rows are still: a row's box mid-slide is where it's drawn on its way, and a scroll to it then left it
    // above the list once it had landed (CI run 46849592038). The list's scroll watched from here to the drop
    // (`scrolls`, for a failure's message). (`false` third: read where it is, not scrolled into view.)
    const ends = async (...items: ([string, number] | [string, number, false])[]) => {
      await still();
      for (const [s, n, into] of items) if (into !== false) await shown(s, n);
      await still();
      const r = await ev(({ list, ms }) => new Promise<{ ok: boolean, rects: ReturnType<Harness['rtRect']>[], waited: number, rowsStill: boolean, hits: boolean[], under: (ReturnType<Harness['rtAt']> | null)[] }>((done) => {
        const w = window as any;
        const scroller = (w.__rt.target as Document | ShadowRoot).querySelector('.tabs');
        w.__scrolls = [`0 ms: ${scroller?.scrollTop}`];
        const t0 = performance.now();
        scroller?.addEventListener('scroll', () => w.__scrolls.push(`${Math.round(performance.now() - t0)} ms: ${scroller.scrollTop}`), { passive: true });
        let last = '', same = 0;
        const tick = () => {
          const rects = list.map(([s, n]) => T.rtRect(s, n));
          const now = JSON.stringify(rects);
          same = now === last ? same + 1 : 0;
          last = now;
          const waited = Math.round(performance.now() - t0);
          const rowsStill = T.rtRowsStill();
          const hits = list.map(([s, n]) => T.rtHit(s, n));
          const at = () => rects.map((b) => (b ? T.rtAt(b.x, b.y) : null));
          if (same >= 2 && rowsStill && hits.every(Boolean)) return done({ ok: true, rects, waited, rowsStill, hits, under: [] });
          if (waited > ms) return done({ ok: false, rects, waited, rowsStill, hits, under: at() });
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }), { list: items.map(([s, n]) => [s, n] as [string, number]), ms: 5000 * SLOW });
      assert.ok(r.ok, `${JSON.stringify(items)} at rest, each under its middle (${JSON.stringify(r)}; the list's scroll ${await ev(() => JSON.stringify((window as any).__scrolls))})`);
      return r.rects.map((b) => b!);
    };
    // What a drag's check saw, for its message: the marks, what's under the points, the drag's notes.
    const dragState = async (points: Record<string, { x: number, y: number }>, more: Record<string, unknown> = {}) => JSON.stringify({
      ...more,
      marks: await ev(() => T.rtMarked()),
      rows: await ev(() => [0, 1, 2].map((n) => T.rtRect('.today .tab:not(.m-drag-ghost)', n)?.top ?? null)),
      under: Object.fromEntries(await Promise.all(Object.entries(points).map(async ([k, p]) => [k, await ev(({ x, y }) => T.rtAt(x, y), p)]))),
      notes: (await ev(() => T.rtNotes())).filter((n) => /drag/i.test(n)).slice(-5),
      scrolls: await ev(() => (window as any).__scrolls ?? null),
    });
    // (For what does come: scaled by MARGIN_E2E_SLOW, as every such wait here; run 46858323275's 7th attempt timed out
    // a swipe's setSpace and a peek at the unscaled 3 s on a virtual Mac.)
    const wait = <A,>(fn: (arg: A) => unknown, arg?: A) => page.waitForFunction(fn as (arg: unknown) => unknown, arg, { timeout: 3000 * SLOW });
    // (`eventually`, tests/support/wait.ts: an assertion tried again until it holds, 3 s scaled by default: what follows
    // a pointer, a drop or a scroll is drawn and sent a frame or more later on a slow machine.)

    try {
      await t.test('a press highlights its row at once and switches; the click after it sends nothing more', async () => {
        await mount({ replies: { activateTab: { shown: 0 } } });
        const ids = await today();
        const box = await shown('.today .tab', 1);
        await page.mouse.move(box.x, box.y);
        await page.mouse.down();
        // Still pressed: the switch is sent and the row is lit.
        assert.deepEqual(await lastSent('activateTab'), ['activateTab', { tabId: ids[1] }]);
        assert.equal((await ui()).switchingTo, ids[1]);
        assert.ok((await ev(() => T.rtClasses('.today .tab', 1)))!.includes('on'), 'highlighted before the button comes up');
        assert.ok((await ev(() => T.rtClasses('.today .tab', 1)))!.includes('m-pressed'));
        await page.mouse.up();
        assert.equal((await sent()).filter(([type]) => type === 'activateTab').length, 1, 'the click is the same switch');
        assert.equal((await ev(() => T.rtClasses('.today .tab', 1)))!.includes('m-pressed'), false);
      });

      await t.test('palette: focused as it opens, typing re-ranks, arrows move, Enter runs, Escape closes, opened again empty', async () => {
        await mount();
        // (Not by a click on the address: that edits the page's own, command-bar-address.test.ts.)
        await ev(() => T.rtDispatch('palette.open'));
        assert.equal((await ui()).palette.open, true);
        assert.equal((await ev(() => T.rtFocus()))!.input, 'palette', 'the field has the focus');
        const before = (await vm()).rows;
        await page.keyboard.type('nimbus');
        const typed = await vm();
        assert.equal(typed.query, 'nimbus');
        assert.notDeepEqual(typed.rows, before, 're-ranked');
        assert.ok(typed.rows.length >= 2 && typed.rows.slice(0, 2).every((r) => /nimbus/i.test(r)), typed.rows.slice(0, 3).join(' | '));
        const first = typed.selected;
        await page.keyboard.press('ArrowDown');
        const second = (await vm()).selected!;
        assert.notEqual(second, first);
        await page.keyboard.press('ArrowUp');
        assert.equal((await vm()).selected, first);
        await page.keyboard.press('ArrowUp');
        assert.equal((await vm()).selected, typed.rowIds.at(-1), 'wraps to the last');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        assert.equal((await vm()).selected, second);
        await page.keyboard.press('Enter');
        const [type, payload] = (await sent()).at(-1)!;
        if (second.startsWith('tab:')) assert.deepEqual([type, payload], ['activateTab', { tabId: Number(second.slice(4)) }]);
        else if (second.startsWith('pin:')) assert.deepEqual([type, payload], ['openPin', { pinId: second.slice(4), windowId: 1 }]);
        // ("Search for" right after the top hit: shared/search.ts rankPalette.)
        else if (second === 'go') assert.deepEqual([type, payload], ['search', { query: 'nimbus', windowId: 1 }]);
        else assert.fail(`row ${second}`);
        assert.equal((await ui()).palette.open, false, 'closed by the choice');
        // Opened again: an empty field (a theme's m-if keeps its block), focused.
        await ev(() => T.rtDispatch('palette.open'));
        const focus = (await ev(() => T.rtFocus()))!;
        assert.deepEqual([focus.input, focus.value], ['palette', '']);
        assert.equal((await vm()).query, '');
        await page.keyboard.type('xyz');
        const count = (await sent()).length;
        await page.keyboard.press('Escape');
        assert.equal((await ui()).palette.open, false);
        assert.equal((await sent()).length, count, 'Escape sends nothing');
        // The new-tab palette (+ New Tab) works the same way. (Once its list has stopped: scrolled into view, the button
        // went on moving for some frames, and a press where it was read found another row.)
        const add = await settled('.new-tab');
        await page.mouse.click(add.x, add.y);
        assert.equal((await ui()).palette.newTab, true);
        assert.equal((await ev(() => T.rtFocus()))!.value, '');
        await page.keyboard.type('margins.example');
        await page.keyboard.press('Enter');
        assert.equal((await ui()).palette.open, false);
        assert.ok(['activateTab', 'openPin', 'newTab'].includes((await sent()).at(-1)![0]));
      });

      await t.test('peek: the edge brings a hidden sidebar out, the page hides it again after the delay', async () => {
        await mount({ settings: { sidebarPinnedOpen: false } });
        assert.equal((await vm()).sidebar, 'hidden');
        assert.match((await ev(() => T.rtStyle('.peek-zone', '--m-reveal-zone')))!, /^(10|24)px$/, 'today\'s reveal zone');
        await page.mouse.move(700, 450);
        await page.mouse.move(3, 450, { steps: 4 });
        await wait(() => T.rtVmFull().sidebar === 'peek');
        // Over the sidebar, out over the page: it stays.
        await page.mouse.move(120, 450, { steps: 4 });
        await page.waitForTimeout(450);
        assert.equal((await vm()).sidebar, 'peek', 'still out while the pointer is over it');
        // Out over the page in one move: the page's own clock marks the move and the moment it's hidden (a slow
        // machine's round trips from here only make the reading later, never sooner).
        await ev(() => {
          const g = globalThis as any;
          g.peekTimes = { movedAt: 0, hiddenAt: 0 };
          addEventListener('pointermove', () => {
            g.peekTimes.movedAt = performance.now();
            const poll = () => { if (T.rtVmFull().sidebar === 'hidden') g.peekTimes.hiddenAt = performance.now(); else setTimeout(poll, 4); };
            poll();
          }, { capture: true, once: true });
        });
        await page.mouse.move(900, 450);
        await wait(() => (globalThis as any).peekTimes.hiddenAt > 0);
        const times = await ev(() => (globalThis as any).peekTimes as { movedAt: number, hiddenAt: number });
        assert.ok(times.hiddenAt - times.movedAt >= 130, // (peek.ts HIDE_DELAY_MS, 150)
          `hidden after the delay, not at once (${Math.round(times.hiddenAt - times.movedAt)} ms)`);
        // Back over it before the delay: it stays out.
        await page.mouse.move(3, 450, { steps: 2 });
        await wait(() => T.rtVmFull().sidebar === 'peek');
        await page.mouse.move(900, 450, { steps: 2 });
        await page.mouse.move(120, 450, { steps: 2 });
        await page.waitForTimeout(450);
        assert.equal((await vm()).sidebar, 'peek');
        await page.mouse.move(900, 450, { steps: 2 });
        await wait(() => T.rtVmFull().sidebar === 'hidden');
        assert.deepEqual(await sent(), [], 'peek sends nothing');
      });

      await t.test('peek from positions only (Margin.app: its web view may not hear the pointer move): out at the edge, kept over the sidebar, hidden over the page', async () => {
        await mount({ settings: { sidebarPinnedOpen: false }, container: 'document' });
        assert.equal((await vm()).sidebar, 'hidden');
        await ev(() => T.rtPointer(700, 450));
        await ev(() => T.rtPointer(3, 450));
        await wait(() => T.rtVmFull().sidebar === 'peek');
        // Over the sidebar: kept out, with nothing but positions.
        for (let i = 0; i < 6; i++) { await ev(() => T.rtPointer(120, 450)); await page.waitForTimeout(80); }
        assert.equal((await vm()).sidebar, 'peek', 'still out while the pointer is over it');
        await ev(() => T.rtPointer(900, 450));
        await wait(() => T.rtVmFull().sidebar === 'hidden');
        // Back at the edge, then over the sidebar before the delay: it stays out.
        await ev(() => T.rtPointer(3, 450));
        await wait(() => T.rtVmFull().sidebar === 'peek');
        await ev(() => T.rtPointer(900, 450));
        await ev(() => T.rtPointer(120, 450));
        await page.waitForTimeout(450);
        assert.equal((await vm()).sidebar, 'peek');
        assert.deepEqual(await sent(), [], 'peek sends nothing');
      });

      await t.test('resize: the handle drags the width within the theme\'s bounds, live layouts, saved as Margin\'s one width (every theme\'s)', async () => {
        await mount();
        await wait(() => T.rtLayoutsAll().length > 0);
        assert.equal((await ev(() => T.rtLayoutsAll())).at(-1), th.docked);
        const handle = await rect('.resizer');
        await page.mouse.move(handle.x, handle.y);
        await page.mouse.down();
        await page.mouse.move(handle.x + 20, handle.y, { steps: 2 });
        await eventually(async () => assert.ok((await ev((r) => T.rtClasses(r), th.root))!.includes('m-resizing')));
        await page.mouse.move(handle.x + 50, handle.y, { steps: 3 });
        await wait((x) => T.rtLayoutsAll().at(-1) === x, th.docked + 50);
        const live = await ev(() => T.rtLayoutsAll());
        assert.ok(live.filter((l) => l > th.docked && l < th.docked + 50).length >= 1, `layouts while dragging: ${live.join(', ')}`);
        assert.equal(await lastSent('updateSettings'), null, 'nothing saved while dragging');
        await page.mouse.up();
        assert.deepEqual(await lastSent('updateSettings'), ['updateSettings', { patch: { sharedSidebarWidth: th.dragged } }], 'saved as Margin\'s one width, every theme\'s');
        assert.equal((await vm()).settings.sidebarWidth, `${th.dragged}px`, 'shown before the state says so');
        // Past the theme's maximum (layout.sidebarMax) and minimum.
        const h2 = await rect('.resizer');
        await page.mouse.move(h2.x, h2.y);
        await page.mouse.down();
        await page.mouse.move(h2.x + 600, h2.y, { steps: 4 });
        await page.mouse.up();
        assert.deepEqual((await lastSent('updateSettings'))![1].patch, { sharedSidebarWidth: th.max });
        await wait((x) => T.rtLayoutsAll().at(-1) === x, th.max + gap);
        const h3 = await rect('.resizer');
        await page.mouse.move(h3.x, h3.y);
        await page.mouse.down();
        await page.mouse.move(h3.x - 600, h3.y, { steps: 4 });
        await page.mouse.up();
        assert.deepEqual((await lastSent('updateSettings'))![1].patch, { sharedSidebarWidth: th.min });
        // Double-click: the default.
        const h4 = await rect('.resizer');
        await page.mouse.dblclick(h4.x, h4.y);
        assert.deepEqual((await lastSent('updateSettings'))![1].patch, { sharedSidebarWidth: th.def });
        await wait((x) => T.rtLayoutsAll().at(-1) === x, th.docked);
      });

      // Margin.app's own window hosting another app's window above its page area (ui/host-app.ts pageHosted): the
      // sidebar is docked there, and its width is dragged as anywhere. The app holds the hosted window's placing
      // from the first change of the width until it's told the change is over, which comes after the last layout.
      await t.test('resize while Margin.app hosts a window above the page area: the handle shown and dragged, live layouts, the host told when it begins and when it\'s over', async () => {
        await mount({ hosted: true });
        await wait(() => T.rtLayoutsAll().length > 0);
        assert.equal((await vm()).sidebar, 'open', 'docked while hosting');
        assert.equal(await ev((r) => T.rtAttr(r, 'm-sidebar-fixed'), th.root), null, 'not marked fixed');
        assert.notEqual(await ev(() => T.rtDisplay('.resizer')), 'none', 'the handle is drawn');
        const handle = await rect('.resizer');
        assert.ok(handle && handle.width > 0 && handle.height > 0, 'the handle has a box');
        await page.mouse.move(handle.x, handle.y);
        await page.mouse.down();
        assert.deepEqual(await ev(() => T.rtResizing()), [], 'a press alone: nothing told');
        await page.mouse.move(handle.x + 20, handle.y, { steps: 2 });
        await eventually(async () => assert.deepEqual((await ev(() => T.rtResizing())).map(([on]) => on), [true], 'told once as the width first changes'));
        await page.mouse.move(handle.x + 50, handle.y, { steps: 3 });
        await wait((x) => T.rtLayoutsAll().at(-1) === x, th.docked + 50);
        const live = await ev(() => T.rtLayoutsAll());
        assert.ok(live.filter((l) => l > th.docked && l < th.docked + 50).length >= 1, `layouts while dragging: ${live.join(', ')}`);
        assert.deepEqual((await ev(() => T.rtResizing())).map(([on]) => on), [true], 'still one word while dragging');
        await page.mouse.up();
        assert.deepEqual(await lastSent('updateSettings'), ['updateSettings', { patch: { sharedSidebarWidth: th.dragged } }], 'saved as Margin\'s one width, every theme\'s');
        assert.deepEqual((await ev(() => T.rtResizing())).at(-1), [false, th.dragged + gap], 'over: told after the page\'s place at the saved width was reported');
        assert.equal((await ev(() => T.rtResizing())).length, 2, 'begun once, over once');
        // Double-click: the default, as one change, its layout reported before the host hears it's over.
        const h2 = await rect('.resizer');
        await page.mouse.dblclick(h2.x, h2.y);
        assert.deepEqual((await lastSent('updateSettings'))![1].patch, { sharedSidebarWidth: th.def });
        assert.deepEqual((await ev(() => T.rtResizing())).slice(2).map(([on]) => on), [true, false], 'the reset: begun and over');
        assert.deepEqual((await ev(() => T.rtResizing())).at(-1), [false, th.docked], 'the default\'s layout reported first');
      });

      await t.test('menus: a right-click opens the theme\'s menu part; items run checked actions, two-value ones too', async () => {
        await mount();
        const ids = await today();
        const row = await shown('.today .tab', 0);
        await page.mouse.click(row.x, row.y, { button: 'right' });
        const labels = (await vm()).menu!;
        assert.deepEqual(labels.slice(0, 6), ['Pin Tab', 'Add to Favorites', 'Add to Split View', 'Pin to Reading', 'Pin to Lisbon', 'New Folder with Tab']);
        assert.ok(labels.includes('Move to 💼 Work') && labels.includes('Close Tab'));
        assert.equal(await ev(() => T.rtCount('m-menu .menu-item')), labels.filter((l) => l).length, 'drawn from the theme\'s part');
        const menuBox = await rect('m-menu');
        assert.ok(Math.abs(menuBox.left - row.x) <= 1, 'at the pointer');
        assert.ok(menuBox.top <= row.y + 1 && menuBox.bottom <= 900 - 4 + 1, 'kept inside the window');
        const item = (await ev(() => T.rtBoxText('.menu-item', 'Move to 💼 Work')))!;
        await page.mouse.click(item.x, item.y);
        assert.deepEqual((await sent()).at(-1), ['moveTabToSpace', { tabId: ids[0], spaceId: 'work', windowId: 1 }]);
        assert.equal((await ui()).menu, null, 'closed');
        assert.equal(await ev(() => T.rtCount('m-menu .menu-item')), 0);
        // The keys: ↓ to the first item, Enter runs it.
        await page.mouse.click(row.x, row.y, { button: 'right' });
        await page.keyboard.press('ArrowDown');
        assert.equal((await ev(() => T.rtFocus()))!.text, 'Pin Tab');
        await page.keyboard.press('Enter');
        assert.deepEqual((await sent()).at(-1), ['pinTab', { tabId: ids[0] }]);
        // A press elsewhere closes it, Escape too.
        await page.mouse.click(row.x, row.y, { button: 'right' });
        await page.keyboard.press('Escape');
        assert.equal((await ui()).menu, null);
        // Letters go to an item by its name, as in the Mac's menus: the same one again to the next, round to the first.
        await page.mouse.click(row.x, row.y, { button: 'right' });
        const drawn = async () => (await ev(() => T.rtFocus()))!.text.trim();
        const names = (await vm()).menu!.filter(Boolean), withC = names.filter((l) => l.startsWith('C'));
        assert.ok(withC.length > 0);
        for (const name of [...withC, withC[0]]) {
          await page.keyboard.press('c');
          assert.ok((await drawn()).startsWith(name), `${await drawn()}, not ${name}`);
        }
        // (Begun anew once a while has passed; two letters are one name's.)
        await elapse(850, 'the letters typed before are forgotten');
        await page.keyboard.type('ad');
        assert.ok((await drawn()).startsWith('Add to Favorites'), await drawn());
        await page.keyboard.press('Escape');
        // Opened by the keys and closed by Escape: the button has them again.
        await ev(() => T.rtFocusOn('[aria-label="New folder, space or Easel"]'));
        const plusText = await ev(() => T.rtFocus());
        await page.keyboard.press('Enter');
        assert.ok((await ui()).menu, 'open');
        await page.keyboard.press('Escape');
        assert.equal((await ui()).menu, null);
        assert.deepEqual(await ev(() => T.rtFocus()), plusText, 'the button has the keys again');
        // A space's menu: it's deleted at once (the toast has Undo: tests/theme/space-editor.test.ts).
        const count = (await sent()).length;
        const chip = await rect('.chip', 1);
        await page.mouse.click(chip.x, chip.y, { button: 'right' });
        assert.deepEqual((await vm()).menu, ['Edit Space…', 'Rename Space', 'Change Icon…', 'Edit Theme Color…', '', 'Move Left', 'Move Right', '', 'New Space', '', 'Delete Space']);
        const del = (await ev(() => T.rtBoxText('.menu-item', 'Delete Space')))!;
        await page.mouse.click(del.x, del.y);
        assert.deepEqual((await sent()).slice(count), [['deleteSpace', { spaceId: 'work' }]]);
        // The "+" button's menu, above it.
        await click('[aria-label="New folder, space or Easel"]');
        assert.deepEqual((await vm()).menu, ['New Folder', 'New Space', 'New Easel', 'View Easels', 'Site Boosts…', 'New Quick Tab', '', 'Settings…']);
        const plus = await rect('[aria-label="New folder, space or Easel"]');
        assert.ok((await rect('m-menu')).bottom <= plus.top, 'above the button');
        const nf = (await ev(() => T.rtBoxText('.menu-item', 'New Folder')))!;
        await page.mouse.click(nf.x, nf.y);
        assert.deepEqual((await sent()).at(-1), ['createFolder', { windowId: 1 }]);
      });

      await t.test('rename: a double-click edits a folder\'s name in place; Enter saves, Escape cancels, leaving saves', async () => {
        await mount();
        await ev(() => T.rtSentClear());
        const name = await shown('.folder-name', 0), words = (await ev(() => T.rtRect('.folder-name', 0)))!.left + 8;
        await page.mouse.dblclick(words, name.y);
        // On its words, its first click waited for the second: the folder stays as it was.
        assert.deepEqual((await sent()).map(([type]) => type), []);
        assert.deepEqual((await vm()).editing, { kind: 'folder', id: 'personal-f0' });
        const focus = (await ev(() => T.rtFocus()))!;
        assert.deepEqual([focus.editable, focus.text], [true, 'Reading']);
        await page.keyboard.type('Later reads');
        await page.keyboard.press('Enter');
        assert.deepEqual((await sent()).at(-1), ['renameFolder', { folderId: 'personal-f0', name: 'Later reads' }]);
        assert.equal((await vm()).editing, null);
        assert.equal((await ev(() => T.rtText('.folder-name')))[0], 'Later reads', 'shown at once');
        assert.equal((await vm()).folders[0][1], 'Later reads');
        // Escape: back as it was, nothing sent.
        await ev(() => T.rtSentClear());
        const second = await shown('.folder-name', 1);
        await page.mouse.dblclick(second.x, second.y);
        await page.keyboard.type('Nope');
        await page.keyboard.press('Escape');
        assert.deepEqual((await sent()).filter(([type]) => type === 'renameFolder'), []);
        assert.equal((await ev(() => T.rtText('.folder-name')))[1], 'Lisbon');
        // Leaving the field saves.
        await page.mouse.dblclick(second.x, second.y);
        await page.keyboard.type('Porto');
        await page.mouse.click(900, 450);
        assert.deepEqual((await sent()).filter(([type]) => type === 'renameFolder'), [['renameFolder', { folderId: 'personal-f1', name: 'Porto' }]]);
        // The window's keys gone, not the field (the tab double-clicked wasn't in front: its app takes them as it comes up):
        // edited on once they're back, saved if they stay away.
        await ev(() => T.rtSentClear());
        await page.mouse.dblclick(second.x, second.y);
        await page.keyboard.type('Azores');
        await ev(() => T.rtKeys(false));
        await ev(() => T.rtKeys(true));
        await elapse(400, 'as long as the keys may stay away, and more');
        assert.deepEqual([(await vm()).editing?.id, (await sent()).length > 2], ['personal-f1', false], 'the keys back: edited on');
        await ev(() => T.rtKeys(false));
        await until(async () => (await vm()).editing === null);
        assert.deepEqual((await sent()).at(-1), ['renameFolder', { folderId: 'personal-f1', name: 'Azores' }], 'the keys stayed away: saved');
        // The space's name too (m-rename="space").
        const space = await rect('.space-name');
        await page.mouse.dblclick(space.x, space.y);
        await page.keyboard.type('Home');
        await page.keyboard.press('Enter');
        assert.deepEqual((await sent()).at(-1), ['renameSpace', { spaceId: 'personal', name: 'Home' }]);
        assert.equal((await vm()).spaceName, 'Home');
        // The menu's Rename Folder starts it too.
        const head = await shown('.folder-head', 0);
        await page.mouse.click(head.x, head.y, { button: 'right' });
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        assert.deepEqual((await vm()).editing, { kind: 'folder', id: 'personal-f0' });
        await page.keyboard.press('Escape');
      });

      await t.test('drag and drop: a tab to another place, onto a space\'s chip, into a folder', async () => {
        await mount({ replies: { moveTab: true } });
        await ev(() => T.rtApply('toggleFolder', 'personal-f0')); // Reading closed: fewer rows
        await still(); // (the rows below it slide up first: ui/row-motion.ts)
        await ev(() => T.rtSentClear());
        const ids = await today();
        await shown('.today .tab', 4); // the first rows in view, above the spaces bar
        const [from, to] = await ends(['.today .tab', 0], ['.today .tab', 2]);
        const hitAtPress = await ev(() => T.rtHit('.today .tab', 0));
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(from.x, from.y + 2);
        assert.deepEqual(await ev(() => T.rtMarked()), [], 'under the threshold: no drag');
        await page.mouse.move(to.x, to.top + to.height * 0.8, { steps: 6 });
        const points = { press: from, over: { x: to.x, y: to.top + to.height * 0.8 } };
        await eventually(async () => {
          const marks = Object.fromEntries(await ev(() => T.rtMarked()));
          assert.equal(marks['m-drag-ghost'], 1, `a copy follows the pointer (${await dragState(points, { hitAtPress, from })})`);
          assert.equal(marks['m-dragging'], 2, 'the row and the theme\'s root');
          assert.ok((await ev(() => T.rtClasses('.today .tab:not(.m-drag-ghost)', 2)))!.includes('m-drop-after'),
            `the third row marked to drop after (rows now ${JSON.stringify(await rect('.today .tab:not(.m-drag-ghost)', 2))}, read as ${JSON.stringify(to)}; ${await dragState(points)})`);
        });
        await page.mouse.up();
        const moved = await eventually(async () => { const m = (await sent()).find(([type]) => type === 'moveTab'); assert.ok(m, 'moveTab sent'); return m; });
        assert.deepEqual(moved[1], { tabId: ids[0], nextTo: ids[2], side: 'after', nextToHint: moved[1].nextToHint });
        assert.equal(typeof moved[1].nextToHint.url, 'string');
        assert.deepEqual(await ev(() => T.rtMarked()).then((m) => m.filter(([c]) => c !== 'm-drag-ghost')), [], 'marks cleared');

        // Onto another space's chip. (The drop above landed first: its copy gone. A press while it's still landing
        // starts no drag (behaviors/drag.ts), and a slow machine lands it late.)
        await eventually(async () => assert.deepEqual(await ev(() => T.rtMarked()), [], 'the drop landed, its copy gone'), { timeout: 5000 });
        await shown('.today .tab', 4);
        const [row, chip] = await ends(['.today .tab', 1], ['.chip', 1]);
        await page.mouse.move(row.x, row.y);
        await page.mouse.down();
        await page.mouse.move(chip.x, chip.y, { steps: 8 });
        // A drag selects no text, whatever the theme lets be selected (the example's rows can be: Chromium on
        // Linux let a selection take the gesture over, its copy left where it began, CI 2026-12-03).
        assert.equal(await ev(() => document.getSelection()?.toString() ?? ''), '', 'no text selected by the drag');
        await eventually(async () => assert.ok((await ev(() => T.rtClasses('.chip', 1)))!.includes('m-drop-into'),
          `the chip's drop mark (chip ${JSON.stringify(chip)}, under the pointer ${JSON.stringify(await ev(({ x, y }) => T.rtAt(x, y), chip))})`));
        await page.mouse.up();
        await eventually(async () => assert.deepEqual((await sent()).at(-1), ['moveTabToSpace', { tabId: ids[1], spaceId: 'work', windowId: 1 }]));

        // Into a folder (its row, below its top quarter): pinned there.
        // Scroll to the top first so Lisbon stays clear of the 36 px auto-scroll edge even with the Mini Player shown.
        await eventually(async () => assert.deepEqual(await ev(() => T.rtMarked()), [], 'the chip\'s drop over, its copy gone'), { timeout: 5000 });
        await shown('.folder-head', 0);
        const [start, folder] = await ends(['.today .tab', 2], ['.folder-head', 1, false]);
        assert.ok(start.bottom < 830, 'the row in view');
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(folder.x, folder.top + folder.height * 0.7, { steps: 8 });
        await eventually(async () => assert.ok((await ev(() => T.rtClasses('.folder-head', 1)))!.includes('m-drop-into')));
        await page.mouse.up();
        await eventually(async () => assert.deepEqual((await sent()).at(-1), ['pinTab', { tabId: ids[2], folderId: 'personal-f1', beforeId: null }]));

        // Escape: back, nothing sent.
        await shown('.today .tab', 4);
        const r4 = await settled('.today .tab', 4);
        await page.mouse.move(r4.x, r4.y);
        await page.mouse.down();
        await page.mouse.move(r4.x, r4.y + 60, { steps: 4 });
        await page.keyboard.press('Escape');
        await page.mouse.up();
        assert.equal((await sent()).filter(([type]) => /^(moveTab|pinTab|movePin|moveFolder|moveTabToSpace|unpin)$/.test(type)).length, 3, 'only the three drops');
      });

      await t.test('scroll memory: the list opens at the window\'s position; a scroll of the user\'s is saved for the window', async () => {
        await mount({ replies: { sidebarScroll: 300 } });
        await wait(() => T.rtScrollTop('.tabs') === 300);
        assert.deepEqual((await sent({ scroll: true })).find(([type]) => type === 'sidebarScroll'), ['sidebarScroll', { windowId: 1 }]);
        assert.equal(await lastSent('setSidebarScroll'), null, 'Margin\'s own scroll isn\'t saved back');
        const list = await rect('.tabs');
        await page.mouse.move(list.x, list.y);
        await page.mouse.wheel(0, 240);
        await wait(() => T.rtSent().some(([type, p]) => type === 'setSidebarScroll' && p.top > 300));
        // (Once the scroll has come to rest: a smooth scroll is still moving when its first position is saved. At rest:
        // the list's position the same five frames running, so a slow machine's late frames never read a pause in the
        // middle of it as its end, and its last position saved after the space switch below.)
        await page.waitForFunction(() => new Promise<boolean>((done) => {
          let last = T.rtScrollTop('.tabs'), still = 0;
          const frame = () => { const now = T.rtScrollTop('.tabs'); still = now === last ? still + 1 : 0; last = now; if (still >= 5) done(true); else requestAnimationFrame(frame); };
          requestAnimationFrame(frame);
        }), null, { timeout: scaled(5000) });
        await eventually(async () => {
          const saved = (await lastSent('setSidebarScroll'))!;
          assert.equal(saved[1].windowId, 1);
          assert.equal(saved[1].top, await ev(() => T.rtScrollTop('.tabs')), `the saved scroll is the list's (saved ${JSON.stringify(saved)})`);
        });
        // A space switched to: from its top, saved as the window's.
        await click('.chip', 2);
        await eventually(async () => assert.deepEqual(await lastSent('setSidebarScroll'), ['setSidebarScroll', { top: 0, windowId: 1 }]));
      });

      // Playwright's wheel is a mouse's (notches of 120), which never swipes:
      // a trackpad's events, dispatched (pixel deltas, no notches).
      await t.test('space swipe: two fingers sideways over the sidebar switch to the next space', async () => {
        // setSpace always returns { shown } on success; undefined means no answer.
        await mount({ replies: { setSpace: { shown: null } } });
        await ev(() => T.rtTrackpad('.space-name', 30, 12));
        await wait(() => T.rtSent().some(([type]) => type === 'setSpace'));
        assert.deepEqual((await sent()).find(([type]) => type === 'setSpace'), ['setSpace', { windowId: 1, spaceId: 'work' }]);
        // Asked of the copy as the swipe settles (Safari brings the space's tab while the slide comes in), the space
        // left still drawn till the slide is in, then the space switched to (2026-11-07: the switch felt late).
        assert.equal((await vm()).space, 'personal', 'the slide still coming in');
        await wait(() => T.rtVmFull().spaceName === 'Work');
        assert.equal((await vm()).space, 'work', 'shown as the slide lands');
      });

      await ev(() => T.unmountRuntime());
      assert.deepEqual(seen.requests, [], 'no network request');
      assert.deepEqual(seen.errors, []);
    } finally {
      await browser.close();
    }
  });
}

// A theme's folder row whose toggle has no argument (m-action="folder.toggle", no m-arg): a double-click on it
// (beside its name), before any folder was toggled, starts no rename and throws nothing (behaviors/rename.ts undoToggle once
// read the last toggle's time though there was none).
for (const [name, engine] of ENGINES) {
  test(`rename: a folder toggle with no argument, double-clicked, throws nothing, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
      await page.addScriptTag({ content: script });
      const pkg = themeForPage(EXAMPLE);
      const html = pkg.html.replace('m-action="folder.toggle" m-arg="{{g.id}}"', 'm-action="folder.toggle"');
      assert.notEqual(html, pkg.html, 'the toggle without its argument');
      assert.equal((await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [{ ...pkg, html }, 'my-theme'] as const)).ok, true);
      await page.evaluate(() => T.mountRuntime());
      // On its arrow, beside the name: the toggle's own double-click (a press on the name is the name's).
      await page.evaluate(() => T.rtBox('.folder-head .arrow', 0));
      const box = await page.evaluate(() => T.rtRect('.folder-head .arrow', 0));
      assert.ok(box, 'a folder drawn');
      await page.mouse.dblclick(box.x, box.y);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 50))));
      assert.deepEqual(errors, []);
      assert.equal((await page.evaluate(() => T.rtVmFull())).editing, null, 'no rename without a folder');
    } finally {
      await browser.close();
    }
  });
}

// A hosted drag through the real theme runtime. Check every intermediate layout, including a
// state push and cancellation before the next display frame. No network or real host window.
const themes = themesInScope([['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const);
for (const [name, engine] of ENGINES) {
  test(`live sidebar layouts in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id, dir] of themes) {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        await page.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><body></body>');
        await page.addScriptTag({ content: script });
        assert.ok(await page.evaluate(async ([p, id]) => (await T.loadBuiltin(p, id)).ok, [themeForPage(dir), id] as const));
        for (const side of ['left', 'right'] as const) {
          const result = await page.evaluate((side) => {
            T.mountRuntime({ hosted: true, container: 'document', settings: { sidebarSide: side } });
            const handle = document.querySelector('[m-resize="sidebar"]')!;
            const view = __rt.runtime.view;
            const fire = (type: string, delta: number) => handle.dispatchEvent(new PointerEvent(type, {
              pointerId: 42, bubbles: true, button: 0, clientX: 500 + (side === 'right' ? -delta : delta),
            }));
            view.flushLayout();
            const start = T.rtLayouts().at(-1)![side];
            const original = view.update.bind(view);
            let draws = 0;
            view.update = (vm) => { draws++; original(vm); };
            fire('pointerdown', 0);
            const step = (dx: number) => {
              fire('pointermove', dx);
              view.flushLayout();
              const edge = document.querySelector<HTMLElement>('.card-edge');
              const inset = document.querySelector<HTMLElement>('m-page')!.style[side];
              return [T.rtLayouts().at(-1)![side] - start, inset, edge?.style[side] ?? ''];
            };
            const before = [step(20), step(40), step(-20)];
            const beforeDraws = draws;
            const frozen = Object.isFrozen(__rt.runtime.vm) && Object.isFrozen(__rt.runtime.vm.settings);
            __rt.host.setState({ ...__rt.mock.state });
            view.flushLayout();
            const pushed = T.rtLayouts().at(-1)![side] - start;
            const back = step(20);
            fire('pointermove', 40);
            fire('pointercancel', 40);
            return { before, beforeDraws, frozen, pushed, back, last: T.rtLayouts().at(-1)![side] - start,
              resizing: T.rtResizing().map(([on]) => on), dirty: [...view.marked('m-resize-box')].some((el) => el.style.width || el.style[side]) };
          }, side);
          const label = `${id} on the ${side}`;
          assert.deepEqual(result.before.map(([dx]) => dx), [20, 40, -20], label);
          assert.equal(result.beforeDraws, 0, label);
          assert.ok(result.frozen, label);
          assert.equal(result.pushed, -20, label);
          assert.equal(result.back[0], 20, label);
          // (MS-DOS's stands in whole columns of 9 px once it's let go: four of them.)
          assert.equal(result.last, String(id) === 'dos' ? 36 : 40, label);
          assert.deepEqual(result.resizing, [true, false], label);
          assert.equal(result.dirty, false, label);
          if (arcadiaBuilt(id)) {
            for (const [, inset, edge] of [...result.before, result.back]) {
              assert.ok(inset, label);
              assert.equal(inset, edge, label);
            }
          }
        }
        if (arcadiaBuilt(id)) {
          // A theme can bind the setting anywhere in its template. A live drag must
          // still run that binding, even when the theme also marks direct boxes.
          const pkg = themeForPage(dir);
          pkg.html = pkg.html.replace(/class="arcadia(?=[ "])/, 'm-attr:data-width="{{settings.sidebarWidth}}" $&');
          assert.ok(await page.evaluate(async ([p, id]) => (await T.loadBuiltin(p, id)).ok, [pkg, id] as const));
          const bound = await page.evaluate(() => {
            T.mountRuntime({ hosted: true, container: 'document' });
            const handle = document.querySelector('[m-resize="sidebar"]')!;
            const fire = (type: string, x: number) => handle.dispatchEvent(new PointerEvent(type, { pointerId: 7, bubbles: true, clientX: x }));
            fire('pointerdown', 260);
            fire('pointermove', 290);
            const width = document.querySelector('.arcadia')!.getAttribute('data-width');
            fire('lostpointercapture', 290);
            return [width, T.rtResizing().at(-1)?.[0]];
          });
          assert.deepEqual(bound, [String(JSON.parse(pkg.manifest).settings.sidebarWidth.default + 30), false]);
        }
        await page.close();
      }
    } finally { await browser.close(); }
  });
}
