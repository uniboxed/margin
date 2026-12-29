// Split View's panes (docs/PEEK-SPLIT.md §4) in all five built-in themes, in real engines (Playwright's WebKit and
// Chromium, headless, every network request refused), as Margin.app's own window draws them while a window is hosted:
// Margin's <m-pane>s in <m-page>, one per pane flexed by the split's ratios, side by side or stacked, an <m-divider>
// between each two (the theme's gap and grip), the focused pane's ring; each pane measured and reported with the page;
// a real drag of a divider changes the ratios as it moves (the runtime measures locally until release),
// stopping at a pane's minimum; let go, `resizeSplit` saved; a double-click makes them equal. None outside Margin's
// own window, none while nothing is hosted. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { arcadiaBuilt } from '../../app/shared/ui/themes/packages.ts';
import { ownParts } from '../../scripts/look-parts.ts';
import type { Harness } from './harness.ts';
import { frames } from '../support/frames.ts';
import { elapse, eventually } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const script = harnessScript();
const near = (a: number, b: number, e = 2) => Math.abs(a - b) <= e;

const layoutHas = (s: { layout: { id: string }[] | null, layoutSplit: string | null }, split: string) => s.layoutSplit === split && (s.layout?.length ?? 0) > 1;

// ⌃⇧= with nothing else in the space to split with (app/shared/host/overlay.ts addSplitPane).
for (const [name, engine] of ENGINES) for (const [id, dir] of themesInScope(THEMES)) {
  test(`${id}: the command bar opened for a split's new pane says so, and what's taken there is one at once, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [themeForPage(dir), id] as const);
      await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', container: 'document', appWindow: true, hosted: true, platform: { browser: 'safari', os: 'mac', app: true } }));
      const field = page.locator('[m-input=palette], .query').first();
      const open = (split: boolean) => page.evaluate((split) => { (window as any).__rt.runtime.openPalette({ newTab: true, split }); }, split);
      const taken = () => page.evaluate(() => T.rtSent().filter(([k]) => ['newTab', 'search', 'addToSplit', 'activateTab'].includes(k)).at(-1));
      const run = async (text: string) => {
        await field.fill(text);
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.selected === 'go');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open);
        return taken();
      };
      await open(false);
      const usual = await field.getAttribute('placeholder');
      assert.notEqual(usual, 'Open in Split View…');
      await page.keyboard.press('Escape');
      await open(true);
      assert.equal(await field.getAttribute('placeholder'), 'Open in Split View…');
      const badges = await page.evaluate(() => (window as any).__rt.runtime.vm.palette.rows.map((r: { badge: string }) => r.badge));
      assert.ok(badges.includes('Open in Split View') && !badges.includes('Switch to Tab'), `a tab's row says what it does there: ${badges}`);
      assert.deepEqual(await run('example.org'), ['newTab', { windowId: 1, url: 'https://example.org', split: true }]);
      await open(true);
      assert.deepEqual(await run('cats and dogs'), ['search', { windowId: 1, query: 'cats and dogs', split: true }]);
      // (The next time it's opened as ever: its own words, a tab of its own.)
      await open(false);
      assert.equal(await field.getAttribute('placeholder'), usual);
      assert.deepEqual(await run('example.org'), ['newTab', { windowId: 1, url: 'https://example.org' }]);
      // Nothing in front that can be split: an ordinary new tab, and it says nothing else.
      await page.evaluate(() => {
        const rt = (window as any).__rt, tabs = { ...rt.mock.state.tabs };
        for (const id in tabs) if (tabs[id].active) tabs[id] = { ...tabs[id], url: 'margin://settings' };
        rt.mock.state = { ...rt.mock.state, tabs };
        rt.host.setState(rt.mock.state);
      });
      await open(true);
      assert.equal(await field.getAttribute('placeholder'), usual);
    } finally { await browser.close(); }
  });
}

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: split view's panes and dividers in ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);

        // Margin's own window with nothing hosted (the launcher): a split's item in front draws no panes.
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true }));
        const tabs = (await ev(() => T.rtTodayIds(3))) as number[];
        assert.equal(tabs.length, 3, 'three tabs to split');
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await frames(page);
        assert.equal((await ev(() => T.rtPanes())).panes.length, 0, 'nothing hosted: no panes in the launcher');

        // Hosting: the split's panes.
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true, platform: { browser: 'safari', os: 'mac', marginFullscreen: true } }));
        // In the list, the split is one row in its newest pane's place: a tab opened after it is above it, an older
        // one below (Tirth, 2026-12-06: new tabs were drawn under his splits).
        await ev((t) => T.rtSplit(t), tabs.slice(1, 3));
        await frames(page);
        // (Once its rows have moved to their places, where the list's own top is in view.)
        await eventually(async () => {
          const listed = (await ev(() => T.rtListOrder())).filter((k) => k === String(tabs[0]) || k.startsWith('split:') || tabs.slice(1).map(String).includes(k));
          assert.deepEqual(listed, [String(tabs[0]), 'split:spv-1'], `the newer tab above the split, its panes no rows of their own: ${listed}`);
        });
        // Its controls in its row (Material's swap sat at the sidebar's top, 2026-12-06: the row ×'s absolute place).
        const drawn = (await ev(() => T.rtSplitParts()))!;
        assert.ok(drawn.parts.length === 2 && drawn.controls.length > 0 && [...drawn.parts, ...drawn.controls].every((c) => !c.shown || c.inside), `its parts and their controls inside its row: ${JSON.stringify(drawn)}`);
        const split = await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        assert.ok(split, 'the front tab is a pane: the view model has the split');
        await frames(page);
        let p = await ev(() => T.rtPanes());
        assert.equal(p.axis, 'row');
        assert.equal(p.split, 'spv-1');
        assert.deepEqual(p.panes.map((x) => x.id), tabs.slice(0, 2).map(String), 'one <m-pane> per pane, in order');
        assert.deepEqual(p.panes.map((x) => x.focused), [true, false], 'the one in front focused');
        assert.equal(p.dividers.length, 1, 'a divider between them');
        assert.equal(p.dividers[0].role, 'separator');
        const [a, b] = p.panes;
        assert.ok(near(a.width, b.width), `equal ratios, equal widths: ${a.width} ${b.width}`);
        assert.ok(near(a.left + a.width + p.dividers[0].width, b.left, 1), 'the divider is the gap between them');
        // (MS-DOS's is the side of two frames, a column of its screen each.)
        assert.ok(p.dividers[0].width >= 6 && p.dividers[0].width <= ((id as string) === 'dos' ? 18 : 16), `the theme's gap: ${p.dividers[0].width}`);
        assert.equal(p.dividers[0].band, false, 'side by side: no toolbar band (Safari\'s toolbars rest under Margin\'s top frame)');
        assert.equal(p.dividers[0].cursor, 'col-resize');
        const look = (x: { ring: string, inner: string }) => `${x.ring}|${x.inner}`;
        // (BeOS's panes are windows with one frame: the tab over the focused one is yellow, the other's gray.)
        if ((id as string) === 'beos') {
          const tabs = await ev(() => [0, 1].map((i) => T.rtComputedNth('.b-pane-top .b-tab', i, 'background-image')));
          assert.ok(tabs[0] && tabs[1] && tabs[0] !== tabs[1], `the focused pane's tab: ${tabs}`);
        // (MS-DOS's have a frame of lines: double round the focused one, single round the other.)
        } else if ((id as string) === 'dos') assert.deepEqual(p.panes.map((x) => x.lines), [8, 4], 'the focused pane\'s frame double');
        else assert.ok(look(p.panes[0]) !== look(p.panes[1]) && (p.panes[0].ring !== 'none' || p.panes[0].inner !== 'none'), `the focused pane's ring: ${look(p.panes[0])} / ${look(p.panes[1])}`);
        if (arcadiaBuilt(id) && !['beos', 'dos'].includes(id)) {
          // Arc's: inside the focused pane (an inset ring over its window's edge), in the space's shade (which, and that
          // it's seen on a page, light or dark: tests/theme/pane-ring.test.ts); nothing
          // outside it but the card's shadow every pane has.
          // (A look that owns the split may draw it around the pane, in the gap: as wide. Omarchy's tiles all have a border:
          // the others' is another color, as said above.)
          if (ownParts(id).css.has('split') && p.panes[0].inner === 'none') assert.ok(/ 0px 0px 0px [23]px/.test(p.panes[0].ring) && ((id as string) === 'omarchy' || !/ 0px 0px 0px [23]px/.test(p.panes[1].ring)), `around the focused pane only: ${p.panes[0].ring} / ${p.panes[1].ring}`);
          else {
            // (KDE Plasma's is a task's in front: a line of 3 px along its top. Mondrian's red is 3 px all round.)
            assert.ok(/inset/.test(p.panes[0].inner) && ((id as string) === 'plasma' ? / 0px 3px 0px 0px/ : (id as string) === 'blocks' ? / 0px 0px 0px 3px/ : /2(\.5)?px/).test(p.panes[0].inner) && p.panes[1].inner === 'none', `inside the focused pane only: ${p.panes[0].inner} / ${p.panes[1].inner}`);
            assert.equal(p.panes[0].ring, p.panes[1].ring, 'no ring outside it (the card shadow only)');
          }
        }
        // Each pane a card of its own (2026-11-27): its edge on every side (the card's, where the card has one), the
        // gap's too, painted above the gap with the grip above it; the card's corners, the inner ones masked over its
        // window in the theme's ground, the outer ones left to the page card's.
        assert.ok(p.panes.every((x) => x.z === '1') && p.dividers[0].gripZ === '2', `panes above the gap, the grip above them: ${p.panes.map((x) => x.z)} ${p.dividers[0].gripZ}`);
        // (IBM Carbon's and Vercel's are the cells of a grid, edge to edge: the thin divider, or the line in it, is the line between them.)
        assert.ok(p.panes[1].ring !== 'none' || p.panes[1].lines === 4 || ['carbon', 'vercel'].includes(id), `an unfocused pane's own edge: ${p.panes[1].ring}`);
        if (p.pageRadius > 0) {
          assert.ok(p.panes.every((x) => x.radii.every((r) => near(r, p.pageRadius, 0.5))), `the card's corners on each pane: ${JSON.stringify(p.panes.map((x) => x.radii))}, the card's ${p.pageRadius}`);
          assert.ok(p.panes.every((x) => near(x.mask.radius, p.pageRadius, 0.5) && x.mask.shadow !== 'none' && /rgba\(0, 0, 0, 0\)/.test(x.mask.shadow) === (String(id) === 'liquid-glass')), `its corners masked in the theme's ground (Liquid Glass's is Margin's, cut round the corners itself: split-background.test.ts): ${JSON.stringify(p.panes.map((x) => x.mask))}`);
        }
        // (Each half's edge on a whole CSS pixel: tests/theme/pane-mask-seam.test.ts.)
        // (One UI's pages are square under the window's bar: every corner of a pane is masked.)
        assert.deepEqual(p.panes.map((x) => x.mask.clip), (id as string) === 'one-ui' ? ['inset(0px)', 'inset(0px)'] : ['inset(0px 0px 0px round(up, 50%, 1px))', 'inset(0px round(up, 50%, 1px) 0px 0px)'], 'only the inner corners masked (the outer ones are the page card\'s)');
        assert.ok(p.dividers[0].grip && !/^rgba\(0, 0, 0, 0\)\|none$/.test(p.dividers[0].grip), `a grip drawn: ${p.dividers[0].grip}`);
        assert.equal(p.layoutSplit, 'spv-1', 'the layout sent says the split');
        assert.deepEqual(p.layout?.map((x) => x.id), tabs.slice(0, 2).map(String), 'and each pane by its item');
        assert.ok(p.layout!.every((x, i) => near(x.rect[0], p.panes[i].left, 1) && near(x.rect[2], p.panes[i].width, 1)), `each pane's box sent: ${JSON.stringify(p.layout)}`);

        // A real drag of the divider: the panes follow each frame, the app told it's being dragged, then the ratios saved.
        await ev(() => T.rtSentClear());
        // Native openings arrive in stacking order, independent of the pointer.
        const holes = (layout: typeof p.layout) => layout!.map(({ rect: [left, top, width, height] }) =>
          ({ left, top, width, height, radii: [0, 0, 0, 0] })).reverse();
        await ev(boxes => T.rtGroundHoles(boxes), holes(p.layout));
        const d = p.dividers[0];
        await page.mouse.move(d.x, d.y);
        await page.mouse.down();
        for (let i = 1; i <= 6; i++) {
          await page.mouse.move(d.x - 30 * i, d.y);
          await frames(page);
          const at = (await ev(() => T.rtPanes())).dividers[0].x;
          assert.ok(near(at, d.x - 30 * i, 1), 'the divider at the pointer ' + at);
        }
        const mid = await ev(() => T.rtPanes());
        assert.ok(mid.panes[0].width < a.width - 150, `the left pane narrower as it's dragged: ${mid.panes[0].width}`);
        assert.ok(near(mid.layout![0].rect[2], mid.panes[0].width, 1), 'each frame\'s layout sent with the panes as drawn');
        const paint = await ev(() => T.rtPanePaint());
        assert.ok(paint.drawn, 'its grip drawn');
        assert.equal((await ev(() => T.rtSent())).filter(([type]) => type === 'resizeSplit').length, 0);
        const lag = d.x - mid.dividers[0].x;
        // (The left pane's window is covered past it at once, the right one's hasn't come: the grip between the two.)
        assert.ok(near(parseFloat(paint.right), 0) && near(parseFloat(paint.shift), lag / 2),
          'the focus edge round the smaller pane at once, the grip in the middle of what is between the windows shown ' + JSON.stringify({ paint, lag }));
        await ev(boxes => T.rtGroundHoles(boxes), holes(p.layout).slice(1));
        assert.ok((await ev(() => T.rtPanePaint())).hidden, 'no invented divider across an unreadable window');
        await ev(boxes => T.rtGroundHoles(boxes), holes(mid.layout));
        const landed = await ev(() => T.rtPanePaint());
        assert.ok(!landed.hidden && near(parseFloat(landed.shift), 0), 'the grip catches up without another pointer event');
        assert.deepEqual((await ev(() => T.rtPanes())).layout, mid.layout, 'the painted position never feeds back into sizing');
        await page.mouse.up();
        assert.equal((await ev(() => T.rtPanePaint())).shift, 'none', 'release restores the theme');
        await ev(() => T.rtGroundHoles(null));
        await frames(page);
        const performed = (await ev(() => T.rtPerformedFull())).filter(([n]) => n === 'split.resizing').map(([, arg]) => (arg as { on: boolean }).on);
        assert.deepEqual(performed, [true, false], 'the app told the drag began and ended');
        const saved = (await ev(() => T.rtSent())).filter(([type]) => type === 'resizeSplit');
        assert.equal(saved.length, 1, 'saved once, at the release');
        assert.equal(saved[0][1].splitId, 'spv-1');
        assert.ok(saved[0][1].ratios[0] < 0.4 && near(saved[0][1].ratios[0] + saved[0][1].ratios[1], 1, 0.01), `its ratios: ${saved[0][1].ratios}`);

        // Abort a second drag before the saved ratios have echoed back.
        await ev(() => T.rtSentClear());
        const start = (await ev(() => T.rtPanes())).dividers[0];
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        assert.equal((await ev(() => T.rtPerformedFull())).filter(([n]) => n === 'split.resizing').length, performed.length, 'a press alone starts nothing');
        await page.mouse.move(start.x + 87, start.y);
        await frames(page);
        assert.ok(near((await ev(() => T.rtPanes())).dividers[0].x, start.x + 87, 1));
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await frames(page);
        const restored = await ev(() => T.rtPanes());
        assert.ok(near(restored.dividers[0].x, start.x, 1), 'Escape restores the last release');
        assert.ok(!(await ev(() => T.rtSent())).some(([type]) => type === 'resizeSplit'), 'cancelling saves nothing');

        // Arc's least (220, docs/PEEK-SPLIT.md §4): the divider stops there whatever a pane's window needs (its own 500,
        // Safari's 574: that window is shown cut by Margin.app, §4b), never at the window's minimum.
        await ev((m) => T.rtPaneMin(m), { [String(tabs[0])]: [500, 0] });
        await ev((m) => T.rtAppMin(m), { web: [574, 220] });
        await frames(page);
        p = await ev(() => T.rtPanes());
        await page.mouse.move(p.dividers[0].x, p.dividers[0].y);
        await page.mouse.down();
        for (let i = 1; i <= 6; i++) { await page.mouse.move(p.dividers[0].x - 200 * i, p.dividers[0].y); await frames(page); }
        await page.mouse.up();
        await frames(page);
        p = await ev(() => T.rtPanes());
        assert.ok(near(p.panes[0].width, 220, 1.5), `stopped at Arc's 220, not at its window's 500: ${p.panes.map((x) => x.width)}`);
        await ev((m) => T.rtPaneMin(m), {});
        await ev((m) => T.rtAppMin(m), {});
        await frames(page);
        // A window-mode pane's floor (docs/PEEK-SPLIT.md §4c: VoiceOver Utility's window can't be made smaller, nor cut):
        // its pane laid out at it at once, the divider stopping there; gone, Arc's least again.
        await ev((m) => T.rtPaneFloors(m), { [String(tabs[0])]: [400, 300] });
        await frames(page);
        p = await ev(() => T.rtPanes());
        assert.ok(p.panes[0].width >= 400 - 1, `laid out at its floor at once: ${p.panes.map((x) => x.width)}`);
        await page.mouse.move(p.dividers[0].x, p.dividers[0].y);
        await page.mouse.down();
        for (let i = 1; i <= 4; i++) { await page.mouse.move(p.dividers[0].x - 150 * i, p.dividers[0].y); await frames(page); }
        await page.mouse.up();
        await frames(page);
        p = await ev(() => T.rtPanes());
        assert.ok(near(p.panes[0].width, 400, 1.5), `the divider stopped at its floor (away from the even split's snap): ${p.panes.map((x) => x.width)}`);
        await ev((m) => T.rtPaneFloors(m), {});
        await frames(page);
        p = await ev(() => T.rtPanes());
        await page.mouse.move(p.dividers[0].x, p.dividers[0].y);
        await page.mouse.down();
        for (let i = 1; i <= 4; i++) { await page.mouse.move(p.dividers[0].x - 150 * i, p.dividers[0].y); await frames(page); }
        await page.mouse.up();
        await frames(page);
        p = await ev(() => T.rtPanes());
        assert.ok(near(p.panes[0].width, 220, 1.5), `no floor: Arc's 220 again: ${p.panes.map((x) => x.width)}`);
        // The snap (Arc's 14 pt): dragged slowly to within it of an even split, even, with one haptic (a slow drag:
        // 120 pt/s at most); dragged fast through it, even too, no haptic.
        p = await ev(() => T.rtPanes());
        const even = (q: typeof p) => q.dividers[0].x + (q.panes[1].width - q.panes[0].width) / 2;
        await ev(() => T.rtSentClear());
        let target = even(p);
        await page.mouse.move(p.dividers[0].x, p.dividers[0].y);
        await page.mouse.down();
        await page.mouse.move(target - 40, p.dividers[0].y, { steps: 4 });
        await frames(page);
        for (let i = 1; i <= 30; i++) { await page.mouse.move(target - 40 + i, p.dividers[0].y); await elapse(16, 'a frame a move'); }
        await page.mouse.up();
        await frames(page);
        let haptics = (await ev(() => T.rtPerformedFull())).filter(([n]) => n === 'haptic.alignment').length;
        let snapSaved = (await ev(() => T.rtSent())).filter(([type]) => type === 'resizeSplit').at(-1);
        assert.deepEqual(snapSaved?.[1].ratios, [0.5, 0.5], `within 14 of even: even (${JSON.stringify(snapSaved?.[1].ratios)})`);
        assert.equal(haptics, 1, 'one haptic as it snapped, a slow drag');
        p = await ev(() => T.rtPanes());
        await page.mouse.move(p.dividers[0].x, p.dividers[0].y);
        await page.mouse.down();
        await page.mouse.move(p.dividers[0].x - 120, p.dividers[0].y, { steps: 3 });
        await frames(page);
        await ev(() => T.rtSentClear());
        const before = (await ev(() => T.rtPerformedFull())).filter(([n]) => n === 'haptic.alignment').length;
        target = p.dividers[0].x;
        await page.mouse.move(target - 6, p.dividers[0].y, { steps: 2 });
        await frames(page);
        await page.mouse.up();
        await frames(page);
        haptics = (await ev(() => T.rtPerformedFull())).filter(([n]) => n === 'haptic.alignment').length - before;
        snapSaved = (await ev(() => T.rtSent())).filter(([type]) => type === 'resizeSplit').at(-1);
        assert.deepEqual(snapSaved?.[1].ratios, [0.5, 0.5], 'a fast drag into the snap: even too');
        assert.equal(haptics, 0, 'a fast drag: no haptic');
        p = await ev(() => T.rtPanes());

        // A pane narrower than its app (docs/FLEX-SPLIT.md step 1, never opened by itself): Margin's arrow on the edge it's
        // cut at (the pane at the page's end: past it; any other: before it), pointing out, readable, Margin's to take the
        // pointer. Nothing opens as the pointer rests or the time passes. Pressed: the pane opens to its app's minimum,
        // the other just narrower (no card, nothing folded), through the drag's path (`split.resizing`), its pane focused,
        // the ratios never saved; its arrow points back, and pressed, the split is back at its sizes. Never below a
        // pane's floor.
        const cutId = String(tabs[1]), otherId = String(tabs[0]);
        p = await ev(() => T.rtPanes());
        const room = p.panes[0].width + p.panes[1].width;
        const need = Math.round(room - 300);
        const fits = Math.round(room / 2) - 60;
        await ev((m) => T.rtPaneMin(m), { [cutId]: [need, 300], [otherId]: [fits, 300] });
        const performedBefore = (await ev(() => T.rtPerformedFull())).length;
        await ev(() => T.rtSentClear());
        let arrows = await eventually(async () => {
          const a = await ev(() => T.rtPaneArrows());
          assert.ok(a[1].arrow && !a[0].arrow, `an arrow on the cut pane only: ${JSON.stringify(a)}`);
          return a;
        });
        const ar = arrows[1].arrow!;
        assert.equal(ar.edge, 'right', 'the pane at the page\'s end: cut past it');
        assert.ok(!ar.opened && ar.shown && ar.pointer === 'auto' && ar.inside && ar.right < 20, `shown on its edge, taking the pointer: ${JSON.stringify(ar)}`);
        assert.match(ar.label ?? '', /^Open to fit /);
        assert.ok(ar.color !== ar.background, `readable: ${ar.color} on ${ar.background}`);
        const inHits = (hits: number[][], a: { x: number, y: number }) => hits.some(([x, y, w, h]) => a.x >= x && a.x <= x + w && a.y >= y && a.y <= y + h);
        assert.ok(inHits(await ev(() => T.rtPageHits()), ar), 'the arrow is Margin\'s to take the pointer (hitRects)');
        // (Resting over the pane: nothing opens by itself.)
        await page.mouse.move(arrows[1].left + arrows[1].width / 2, arrows[1].top + 120, { steps: 3 });
        await page.waitForTimeout(700);
        await frames(page);
        arrows = await ev(() => T.rtPaneArrows());
        assert.ok(near(arrows[0].width, arrows[1].width, 3), `nothing opens by itself: ${arrows.map((a) => a.width)}`);
        // Pressed: opened to its app's minimum, the other just narrower.
        await page.mouse.move(ar.x, ar.y);
        await page.mouse.down();
        await page.mouse.up();
        await eventually(async () => {
          await frames(page);
          const a = await ev(() => T.rtPaneArrows());
          assert.ok(near(a[1].width, need, 2) && near(a[0].width, room - need, 2), `opened to its app's minimum, the other narrower: ${a.map((x) => x.width)} of ${need}`);
          assert.ok(a[1].arrow?.opened && a[1].arrow.edge === 'right' && /^Back /.test(a[1].arrow.label ?? ''), `its arrow pointing back: ${JSON.stringify(a[1].arrow)}`);
          // The other one, too narrow for its app now, has its own at once (2026-12-24: only after a divider was dragged).
          assert.ok(a[0].arrow && !a[0].arrow.opened && a[0].arrow.edge === 'left', `the other pane's own arrow: ${JSON.stringify(a[0])}`);
        });
        assert.equal(await page.evaluate(() => document.querySelectorAll('m-pane-card, m-pane[m-folded]').length), 0, 'no card, nothing folded');
        await eventually(async () => {
          const moved = (await ev(() => T.rtPerformedFull())).slice(performedBefore).filter(([n]) => n === 'split.resizing').map(([, a]) => (a as { on: boolean }).on);
          assert.deepEqual([moved[0], moved.at(-1)], [true, false], `the move through the drag's path: ${JSON.stringify(moved)}`);
        });
        const focused = (await ev(() => T.rtSent())).filter(([t]) => t === 'activateTab').map(([, a]) => a.tabId);
        assert.ok(focused.every((x) => x === tabs[1]), `its pane focused, if it wasn't: ${JSON.stringify(focused)}`);
        // Resting, then pressed back: the split at its sizes.
        await page.waitForTimeout(600);
        await frames(page);
        arrows = await ev(() => T.rtPaneArrows());
        assert.ok(near(arrows[1].width, need, 2), 'it stays open');
        await page.mouse.move(arrows[1].arrow!.x, arrows[1].arrow!.y);
        await page.mouse.down();
        await page.mouse.up();
        await eventually(async () => {
          await frames(page);
          const a = await ev(() => T.rtPaneArrows());
          assert.ok(near(a[0].width, a[1].width, 3) && a[1].arrow && !a[1].arrow.opened, `back at its sizes, its arrow pointing out again: ${JSON.stringify(a.map((x) => [x.width, x.arrow?.opened]))}`);
        });
        // Opened again, then the other one's arrow: it fits at the split's own sizes, so the split is back at those.
        const press = async (i: number) => {
          const at = (await ev(() => T.rtPaneArrows()))[i].arrow!;
          await page.mouse.move(at.x, at.y);
          await page.mouse.down();
          await page.mouse.up();
        };
        await press(1);
        await eventually(async () => {
          await frames(page);
          const a = await ev(() => T.rtPaneArrows());
          assert.ok(near(a[1].width, need, 2) && a[0].arrow && !a[0].arrow.opened, `opened again, the other's arrow there: ${JSON.stringify(a.map((x) => [x.width, x.arrow?.opened]))}`);
        });
        await press(0);
        await eventually(async () => {
          await frames(page);
          const a = await ev(() => T.rtPaneArrows());
          assert.ok(near(a[0].width, a[1].width, 3) && !a[0].arrow && a[1].arrow && !a[1].arrow.opened, `both at the split's own sizes: ${JSON.stringify(a.map((x) => [x.width, x.arrow?.opened]))}`);
        });
        assert.deepEqual((await ev(() => T.rtSent())).filter(([t]) => t === 'resizeSplit').length, 0, 'opening never saves the ratios');
        // The left pane cut (not at the page's end): its arrow on its left edge; pressed, it opens. Its need past the room
        // less the other's floor: as much as that leaves, the other at its floor.
        await ev((m) => T.rtPaneMin(m), { [otherId]: [room, 300], [cutId]: [fits, 300] });
        arrows = await eventually(async () => {
          const a = await ev(() => T.rtPaneArrows());
          assert.ok(a[0].arrow && !a[1].arrow && a[0].arrow.edge === 'left' && a[0].arrow.left < 20, `the left pane's arrow on its left edge: ${JSON.stringify(a)}`);
          return a;
        });
        // Its panes tiles in Margin's Space (macOS): a cut tile's rest is past its pane's end (never before it, under the
        // sidebar), so its arrow is on its right edge; back to the left one as before.
        await ev((on) => T.rtPaneTiles(on), true);
        await eventually(async () => {
          const a = await ev(() => T.rtPaneArrows());
          assert.ok(a[0].arrow && !a[1].arrow && a[0].arrow.edge === 'right', `a tile's arrow on its right edge: ${JSON.stringify(a)}`);
        });
        await ev((on) => T.rtPaneTiles(on), false);
        arrows = await eventually(async () => {
          const a = await ev(() => T.rtPaneArrows());
          assert.ok(a[0].arrow && a[0].arrow.edge === 'left' && a[0].arrow.left < 20, `back on its left edge: ${JSON.stringify(a)}`);
          return a;
        });
        await page.mouse.move(arrows[0].arrow!.x, arrows[0].arrow!.y);
        await page.mouse.down();
        await page.mouse.up();
        await eventually(async () => {
          await frames(page);
          const a = await ev(() => T.rtPaneArrows());
          assert.ok(near(a[1].width, 220, 2) && near(a[0].width, room - 220, 2), `as much as the other's floor leaves: ${a.map((x) => x.width)}`);
        });
        await page.mouse.move(arrows[0].arrow!.x, arrows[0].arrow!.y);
        await page.mouse.down();
        await page.mouse.up();
        await eventually(async () => { await frames(page); const a = await ev(() => T.rtPaneArrows()); assert.ok(near(a[0].width, a[1].width, 3), 'back'); });
        // Both fit: no arrow.
        await ev((m) => T.rtPaneMin(m), {});
        await eventually(async () => { assert.ok((await ev(() => T.rtPaneArrows())).every((a) => !a.arrow), 'no arrow where every app fits'); });
        // A pane whose window has its browser's toolbar in it, for an extension's panel, takes more than it has: it opens by
        // itself, its arrow pointing back; pressed, it goes back and stays there; the split at its sizes once the panel's gone.
        const itsWidth = async (w: number, why: string) => eventually(async () => {
          await frames(page);
          const a = await ev(() => T.rtPaneArrows());
          assert.ok(near(a[1].width, w, 3) && near(a[0].width, room - w, 3), `${why}: ${a.map((x) => x.width)} of ${w}`);
          return a;
        });
        await ev((i) => T.rtPaneOpens({ item: i, need: [220, 0] }), cutId);
        await frames(page);
        await itsWidth(room / 2, 'wide enough: as it was');
        await ev(() => T.rtPaneOpens(null));
        for (const back of [false, true]) {
          await ev((a) => T.rtPaneOpens({ item: a.i, need: [a.w, 0] }), { i: cutId, w: need });
          const a = await itsWidth(need, 'opened by itself');
          assert.ok(a[1].arrow?.opened, `its arrow pointing back: ${JSON.stringify(a[1].arrow)}`);
          if (back) {
            await press(1);
            await itsWidth(room / 2, 'its arrow pressed: back');
            await page.waitForTimeout(400);
            await itsWidth(room / 2, 'not opened again');
          }
          await ev(() => T.rtPaneOpens(null));
          await itsWidth(room / 2, 'the panel gone: at its sizes');
        }
        // One panel gone and another there within a frame: open for that one too.
        await ev((a) => T.rtPaneOpens({ item: a.i, need: [a.w, 0] }), { i: cutId, w: need });
        await itsWidth(need, 'opened by itself');
        await elapse(400, 'its opening over');
        await ev((a) => { T.rtPaneOpens(null); T.rtPaneOpens({ item: a.i, need: [a.w, 0] }); }, { i: cutId, w: need });
        await frames(page);
        await itsWidth(need, 'open for the next one');
        await ev(() => T.rtPaneOpens(null));
        await itsWidth(room / 2, 'that one gone too');
        await eventually(async () => { assert.ok((await ev(() => T.rtPaneArrows())).every((a) => !a.arrow), 'no arrow after'); });
        // Live as a divider's dragged (Tirth, 2026-12-20): a pane narrowed past its app's minimum shows its arrow, on its
        // cut edge, while the divider's still held; widened again in the same drag, it's gone before the divider's let go.
        await ev((m) => T.rtPaneMin(m), { [cutId]: [Math.round(room / 2) - 40, 300] });
        p = await ev(() => T.rtPanes());
        await frames(page);
        assert.ok((await ev(() => T.rtPaneArrows())).every((a) => !a.arrow), 'it fits at the start: no arrow');
        const dx = p.dividers[0].x, dy = p.dividers[0].y;
        await page.mouse.move(dx, dy);
        await page.mouse.down();
        for (let i = 1; i <= 4; i++) { await page.mouse.move(dx + 30 * i, dy); await frames(page); }
        let live = await ev(() => T.rtPaneArrows());
        assert.ok(live[1].width < Math.round(room / 2) - 40 && live[1].arrow?.shown && live[1].arrow.edge === 'right' && !live[1].arrow.opened && !live[0].arrow,
          `cut mid-drag: its arrow at once: ${JSON.stringify(live.map((a) => [a.width, a.arrow]))}`);
        for (let i = 3; i >= 0; i--) { await page.mouse.move(dx + 30 * i, dy); await frames(page); }
        live = await ev(() => T.rtPaneArrows());
        assert.ok(live.every((a) => !a.arrow), `widened again mid-drag: gone at once: ${JSON.stringify(live.map((a) => [a.width, a.arrow]))}`);
        await page.mouse.up();
        await ev((m) => T.rtPaneMin(m), {});
        await eventually(async () => { assert.ok((await ev(() => T.rtPaneArrows())).every((a) => !a.arrow), 'no arrow where every app fits'); });

        // Another split shown (a switch to its row, Tirth's recording 2026-11-29): its own drawing held back (`m-moving`:
        // its dividers hidden, taking no pointer) until a window is in each of its panes, never over the windows before.
        await ev(() => T.rtHostedFrames('atPanes'));
        await eventually(async () => { const s = await ev(() => T.rtPanes()); assert.ok(!s.moving && s.dividers.every((d) => d.visibility === 'visible'), `its windows in place: drawn: ${JSON.stringify(s.dividers.map((d) => d.visibility))}`); });
        const sizesBefore = (await ev(() => T.rtPanes())).panes.map((x) => ({ left: x.left, right: x.left + x.width }));
        await ev((t) => T.rtSplit(t, { id: 'spv-other', ratios: [0.7, 0.3] }), tabs.slice(0, 2));
        const moved = await eventually(async () => {
          const s = await ev(() => T.rtPanes());
          assert.ok(s.split === 'spv-other' && s.moving, `another split, its windows still the ones before: held back: ${JSON.stringify([s.split, s.moving])}`);
          return s;
        });
        assert.ok(!near(moved.panes[0].width, sizesBefore[0].right - sizesBefore[0].left, 20), 'its panes laid out anew (other sizes)');
        assert.ok(moved.dividers.every((d) => d.visibility === 'hidden'), `its dividers hidden: ${JSON.stringify(moved.dividers.map((d) => d.visibility))}`);
        const hits = await ev(() => T.rtPageHits());
        assert.ok(!moved.dividers.some((d) => hits.some(([x, y, w, h]) => d.x >= x && d.x <= x + w && d.y >= y && d.y <= y + h)), 'none of it takes the pointer meanwhile');
        assert.ok(layoutHas(moved, 'spv-other'), 'its panes still reported (Margin.app places the windows by them)');
        // (Still the windows before, a little later: still held.)
        await page.waitForTimeout(200);
        assert.ok((await ev(() => T.rtPanes())).moving);
        // A window in each pane now: drawn.
        await ev(() => T.rtHostedFrames('atPanes'));
        await eventually(async () => { const s = await ev(() => T.rtPanes()); assert.ok(!s.moving && s.dividers.every((d) => d.visibility === 'visible'), 'in place: drawn'); });
        // One window over the whole page (a tab shown alone before) never stands for two panes: held back.
        const pg = (await ev(() => T.rtPanes())).panes;
        const whole = { left: Math.min(...pg.map((x) => x.left)) - 1, top: Math.min(...pg.map((x) => x.top)) - 1, right: Math.max(...pg.map((x) => x.left + x.width)) + 1, bottom: Math.max(...pg.map((x) => x.top + x.height)) + 1 };
        await ev((w) => T.rtHostedFrames([{ role: 'main', box: w }]), whole);
        await ev((t) => T.rtSplit(t, { id: 'spv-third', ratios: [0.4, 0.6] }), tabs.slice(0, 2));
        await eventually(async () => { const s = await ev(() => T.rtPanes()); assert.ok(s.split === 'spv-third' && s.moving, 'one window, two panes: held back'); });
        // Its windows never coming: drawn anyway after MOVING_MAX_MS.
        await page.waitForTimeout(1700);
        assert.ok(!(await ev(() => T.rtPanes())).moving, 'its windows never in place: drawn after the longest wait');
        // (Back to the split before, its windows in place.)
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await frames(page);
        await ev(() => T.rtHostedFrames('atPanes'));
        await eventually(async () => assert.ok(!(await ev(() => T.rtPanes())).moving));
        assert.equal(errors.length, 0, errors.join('\n'));

        // A pane's window opening beside the one shown (Notes added): its loader over its own box only, the other pane
        // drawn as it was (its window shows and takes the pointer); gone when it's in place.
        await ev((item) => T.rtPaneLoading({ item, name: 'Notes' }), String(tabs[1]));
        await frames(page);
        let loaders = await ev(() => T.rtPaneLoaders());
        assert.deepEqual(loaders.map((l) => l.loading), [false, true], 'only the pane opening is loading');
        assert.ok(loaders[1].visible && loaders[1].inside && loaders[1].text === 'Opening Notes…' && loaders[1].spinning, `its loader in its box: ${JSON.stringify(loaders)}`);
        assert.ok(loaders[1].background !== 'rgba(0, 0, 0, 0)' && loaders[1].color !== loaders[1].background, `readable on its own ground: ${loaders[1].color} on ${loaders[1].background}`);
        assert.equal(loaders[0].text, null, 'the other pane: nothing over it');
        assert.equal(await ev(() => T.rtComputed('m-pane[m-loading]', 'pointer-events')), 'none', 'never the pointer\'s');
        await ev(() => T.rtPaneLoading(null));
        await frames(page);
        loaders = await ev(() => T.rtPaneLoaders());
        assert.deepEqual(loaders.map((l) => [l.loading, l.text]), [[false, null], [false, null]], 'in place: gone');

        // A pane kept whose window didn't open (Margin's launch, Safari slow: Tirth 2026-11-29): its box says so with a
        // Try Again that takes the pointer; a new split's drawing waits only for the windows that came; pressed, the pane
        // picked (the split shown again); opening again, its loader over it instead; opened, gone.
        const pk = (await ev(() => T.rtPanes())).panes;
        const first = { left: pk[0].left, top: pk[0].top, right: pk[0].left + pk[0].width, bottom: pk[0].top + pk[0].height };
        await ev((w) => T.rtHostedFrames([{ role: 'main', box: w }]), first);
        await ev((t) => T.rtSplit(t, { id: 'spv-kept' }), tabs.slice(0, 2));
        await eventually(async () => assert.ok((await ev(() => T.rtPanes())).moving, 'one window, two panes: held back'));
        await ev((item) => T.rtPanesUnopened([item]), String(tabs[1]));
        await eventually(async () => assert.ok(!(await ev(() => T.rtPanes())).moving, 'the kept pane has no window to wait for'));
        let words = await ev(() => T.rtPaneWords());
        assert.deepEqual(words.map((w) => w.unopened), [false, true], `only the kept pane says so: ${JSON.stringify(words)}`);
        assert.ok(words[1].visible && words[1].inside && /^Couldn’t open “.+”$/.test(words[1].text ?? '') && words[1].retry === 'Try Again' && words[1].role === 'button', `its words in its box: ${JSON.stringify(words[1])}`);
        assert.ok(words[1].background !== 'rgba(0, 0, 0, 0)' && words[1].color !== words[1].background, `readable on its own ground: ${words[1].color} on ${words[1].background}`);
        assert.equal(words[1].pointer, 'auto', 'it takes the pointer');
        assert.equal(words[0].text, null, 'the other pane: nothing over it');
        const kb = (await ev(() => T.rtPanes())).panes[1];
        const kHits = await ev(() => T.rtPageHits());
        assert.ok(kHits.some(([x, y, w, h]) => Math.abs(x - kb.left) <= 1 && Math.abs(y - kb.top) <= 1 && Math.abs(w - kb.width) <= 1 && Math.abs(h - kb.height) <= 1), `its box Margin's to press: ${JSON.stringify(kHits)}`);
        await ev(() => T.rtSentClear());
        await page.mouse.click(words[1].x, words[1].y);
        await frames(page);
        const picked = (await ev(() => T.rtSent())).filter(([type]) => type === 'activateTab');
        assert.deepEqual(picked.map(([, p]) => p.tabId), [tabs[1]], `Try Again: the pane picked: ${JSON.stringify(await ev(() => T.rtSent()))}`);
        // Why it has no window is said in it as on the page's own card, and its button does what helps (ui/page-card.ts).
        await ev((item) => T.rtPanesUnopened([item], { [item]: 'outside' }), String(tabs[1]));
        await frames(page);
        words = await ev(() => T.rtPaneWords());
        assert.ok(/ is open outside Margin\.$/.test(words[1].text ?? '') && /^Quit /.test(words[1].retry ?? '') && words[1].inside, `its browser's open outside: ${JSON.stringify(words[1])}`);
        await page.mouse.click(words[1].x, words[1].y);
        await frames(page);
        const quits = (await ev(() => T.rtPerformedFull())).filter(([name]) => name === 'browser.fix').map(([, a]) => (a as { action: string }).action);
        assert.deepEqual(quits, ['quit'], 'asked to quit, the pane not picked');
        await ev((item) => T.rtPaneLoading({ item, name: 'Notes' }), String(tabs[1]));
        await frames(page);
        words = await ev(() => T.rtPaneWords());
        assert.ok(words[1].loading && !words[1].unopened && words[1].text === null, `opening again: its loader, not its words: ${JSON.stringify(words[1])}`);
        await ev(() => T.rtPaneLoading(null));
        await ev(() => T.rtPanesUnopened([]));
        await frames(page);
        words = await ev(() => T.rtPaneWords());
        assert.deepEqual(words.map((w) => [w.unopened, w.text]), [[false, null], [false, null]], 'opened: gone');
        // (Back to the split before, its windows in place.)
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await frames(page);
        await ev(() => T.rtHostedFrames('atPanes'));
        await eventually(async () => assert.ok(!(await ev(() => T.rtPanes())).moving));
        assert.equal(errors.length, 0, errors.join('\n'));

        // A double-click: equal sizes again.
        await ev(() => T.rtSentClear());
        await page.mouse.dblclick(p.dividers[0].x, p.dividers[0].y);
        await frames(page);
        const equal = (await ev(() => T.rtSent())).filter(([type]) => type === 'resizeSplit').at(-1);
        assert.deepEqual(equal?.[1].ratios, [0.5, 0.5], 'equal sizes saved');

        // A third pane that can't fit (each pane's least and the gaps wider than the page area): refused, said.
        const tight = await ev(({ t, w }) => T.rtSplitAdd(t, w), { t: tabs[2], w: 560 });
        assert.deepEqual(tight.sent, [], 'nothing asked of the library');
        assert.equal(tight.toast, 'Not enough room for another pane');
        // Three Safari panes in a 1264 pt page area (the real screen's, 2026-11-21 13:26:54, refused then by Safari's 574):
        // added now, each 220 at least by Arc's rule, a window that needs more shown cut (docs/PEEK-SPLIT.md §4b).
        await ev((m) => T.rtAppMin(m), { web: [574, 220] });
        const threeSafari = await ev(({ t, w }) => T.rtSplitAdd(t, w), { t: tabs[2], w: 1264 });
        assert.deepEqual(threeSafari.sent, ['addToSplit'], 'three Safari panes in 1264 pt: added (each 220 at least, cut)');
        // The pairing (the real screen's 2026-11-21 19:32:02): "Add to Split View" on the row of the Safari tab in front
        // splits it with Notes (the item used last besides it, by the library), so the check pairs it so too; refused
        // only where two of 220 and the gap don't fit (440 pt), each said in Margin.app's log with the inputs.
        await ev((m) => T.rtAppMin(m), { web: [574, 220], 'com.apple.Notes': [701, 53] });
        await ev(() => T.rtNoSplit());
        // (Both open in Margin's window, as on the real screen: rows of a number, the menu's add names them so.)
        await ev(() => T.rtKept('t-notes', 'app://com.apple.Notes', { lastActive: 1000, name: 'Notes', row: 902 }));
        await ev(() => T.rtKept('t-web', 'https://maps.example/', { lastActive: 2000, wasActive: true, row: 901 }));
        // (Who each is split with, as Margin's core picks it and says it in the state: library/picks.rs.)
        await ev(() => T.rtPicks({ splitWith: { 't-web': 't-notes', 't-notes': 't-web' } }));
        const ownRowRoomy = await ev(({ w }) => T.rtSplitAdd(901, w), { w: 1264 });
        assert.deepEqual(ownRowRoomy.sent, ['addToSplit'], 'the front tab\'s own row beside Notes in 1264: added (Notes shown cut)');
        assert.match(ownRowRoomy.note ?? '', /^split add: com\.apple\.Notes \+ web need \d+×220 in 1264×\d+ \(horizontal\): fits;/, `the check said: ${ownRowRoomy.note}`);
        const ownRow = await ev(({ w }) => T.rtSplitAdd(901, w), { w: 440 });
        assert.deepEqual(ownRow.sent, [], 'in 440: nothing asked of the library');
        assert.equal(ownRow.toast, 'Not enough room for another pane');
        assert.match(ownRow.note ?? '', /^split add: com\.apple\.Notes \+ web need \d+×220 in 440×\d+ \(horizontal\): refused; apps known: web, com\.apple\.Notes$/, `the check said: ${ownRow.note}`);
        const notesRow = await ev(({ w }) => T.rtSplitAdd(902, w), { w: 440 });
        assert.deepEqual(notesRow.sent, [], 'Notes\' row beside the front tab in 440: refused');
        assert.match(notesRow.note ?? '', /^split add: web \+ com\.apple\.Notes need \d+×220 in 440×\d+ \(horizontal\): refused;/, `the check said: ${notesRow.note}`);
        // Notes closed (a kept item, by its id), the tab open: the same pair.
        await ev(() => T.rtKept('t-notes2', 'app://com.apple.Notes', { lastActive: 1500, name: 'Notes' }));
        await ev(() => T.rtPicks({ splitWith: { 't-web': 't-notes2', 't-notes': 't-web' } }));
        const closedNotes = await ev(({ w }) => T.rtSplitAdd(901, w), { w: 440 });
        assert.deepEqual(closedNotes.sent, [], 'beside a closed Notes item used before it, in 440: refused');
        assert.match(closedNotes.note ?? '', /^split add: com\.apple\.Notes \+ web need /, `the check said: ${closedNotes.note}`);
        // The core's partner, never the page's own guess: here the core pairs the tab with Notes (t-notes), a pane of a
        // split already: three panes, which don't fit 600 pt (3 × 220 and the gaps). The page's old guess paired it with
        // the item used last as it saw them (t-notes2, alone: two panes, 448 pt) and let it through.
        await ev(() => T.rtPicks({ splitWith: { 't-web': 't-notes' } }, [{ id: 'spv-notes', panes: ['t-notes', 't-other'] }]));
        const corePair = await ev(({ w }) => T.rtSplitAdd(901, w), { w: 600 });
        assert.deepEqual(corePair.sent, [], `beside the core's pick, a split of two, in 600: refused: ${corePair.note}`);
        assert.equal(corePair.toast, 'Not enough room for another pane');
        assert.match(corePair.note ?? '', /^split add: com\.apple\.Notes \+ web \(no address\) \+ web need \d+×220 in 600×/, `the check said: ${corePair.note}`);
        // No partner said (alone in its space, or a state from before the core said them): let through, the core answers.
        await ev(() => T.rtPicks({}, []));
        assert.deepEqual((await ev(({ w }) => T.rtSplitAdd(901, w), { w: 440 })).sent, ['addToSplit'], 'none said: asked of the core');
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await ev((m) => T.rtAppMin(m), {});
        const roomy = await ev(({ t, w }) => T.rtSplitAdd(t, w), { t: tabs[2], w: 1200 });
        assert.deepEqual(roomy.sent, ['addToSplit'], 'room for it: added');

        // Three panes stacked.
        await ev((t) => T.rtSplit(t, { axis: 'vertical', ratios: [0.5, 0.25, 0.25] }), tabs);
        await frames(page);
        p = await ev(() => T.rtPanes());
        assert.equal(p.axis, 'column');
        assert.equal(p.panes.length, 3);
        assert.equal(p.dividers.length, 2);
        // (By their ratios, each 220 at least, Arc's least height stacked: in this 800 pt window the two quarters are held
        // at 220 and the half takes the rest.)
        assert.ok(near(p.panes[1].height, p.panes[2].height) && p.panes[1].height >= 219 && p.panes[0].height >= p.panes[1].height, `by their ratios, 220 at least: ${p.panes.map((x) => x.height)}`);
        assert.ok(p.panes.every((x) => near(x.left, p.panes[0].left) && near(x.width, p.panes[0].width)), 'one above the other');
        assert.equal(p.dividers[0].cursor, 'row-resize');
        // Stacked, each pane below another is a Safari window here (web tabs): the gap above it is a band at least as
        // tall as Safari's full-screen toolbar window (52 pt, resting just above its window), so that toolbar rests in
        // Margin's opaque ground, never over the pane above; the band names the pane below it; side by side there's none.
        for (const [i, dv] of p.dividers.entries()) {
          assert.ok(dv.band && dv.height >= 52 && dv.height <= 60, `the band above pane ${i + 1}: ${dv.height}`);
          assert.ok(near(p.panes[i].top + p.panes[i].height + dv.height, p.panes[i + 1].top, 1), 'the band is the gap between them');
          assert.ok(dv.label && dv.label.length > 0, `it names the pane below: ${dv.label}`);
          // (Windows Phone's grip is at the band's end, 36 wide, Nothing OS's 48 there with its name ending before it, KDE Plasma's, Mac OS 9's and Teenage Engineering's too; Mac OS X's is a title bar with none. Macintosh's is a line across it, the name a title bar under that, as NeXTSTEP's under its dimple.)
          // (Ubuntu's is in the gap of 10 px over the pane's own header, its name the width of that; IBM Carbon's a line along the band's top.)
          const below = ['macintosh', 'nextstep'].includes(id), gap = ['ubuntu', 'carbon'].includes(id), atEnd = ({ metro: 50, dots: 64, plasma: 48, platinum: 52, aqua: 14, 'teenage-engineering': 59 } as Record<string, number>)[id], grip = atEnd ? dv.left + dv.width - atEnd : below || gap ? dv.left + dv.width : dv.x - 20;
          if (gap) assert.ok(dv.labelBox!.top >= dv.top + 10, `its name under the grip: ${JSON.stringify([dv.labelBox, dv.top])}`);
          if (below) assert.ok(dv.labelBox!.top > dv.y + 1, `its name under the grip: ${JSON.stringify([dv.labelBox, dv.y])}`);
          assert.ok(dv.labelBox && dv.labelBox.top >= dv.top - 0.5 && dv.labelBox.top + dv.labelBox.height <= dv.top + dv.height + 0.5 && dv.labelBox.left + dv.labelBox.width <= grip, `its name inside the band, clear of the grip: ${JSON.stringify(dv.labelBox)} in ${JSON.stringify(dv)}`);
          assert.ok(dv.labelColor && dv.labelColor !== dv.background, `its name readable: ${dv.labelColor} on ${dv.background}`);
        }
        assert.ok(p.panes[0].height > 0 && near(p.layout![1].rect[1] - (p.layout![0].rect[1] + p.layout![0].rect[3]), p.dividers[0].height, 1), `the panes sent with the band between them: ${JSON.stringify(p.layout)}`);
        // Chrome's or Edge's windows (Windows): their own top band, as Margin.app says it (`hostBand`), lies in the gap
        // under Margin's window: the band that tall; back to Safari's once it's not said.
        await ev((b) => T.rtPaneBand(b), 70);
        await frames(page);
        p = await ev(() => T.rtPanes());
        for (const [i, dv] of p.dividers.entries()) assert.ok(dv.band && dv.height >= 70 && dv.height <= 72, `the band above pane ${i + 1}, Chromium's: ${dv.height}`);
        assert.ok(near(p.layout![1].rect[1] - (p.layout![0].rect[1] + p.layout![0].rect[3]), p.dividers[0].height, 1), `the panes sent with that band between them: ${JSON.stringify(p.layout)}`);
        await ev((b) => T.rtPaneBand(b), 0);
        await frames(page);
        // Safari's windows with no toolbar (Margin.app took it off: `hostBare`, SafariBare.swift): nothing rests above a
        // stacked Safari pane, so it's spaced as an app's, the gap alone, no band and no name; back once it's not said.
        await ev((on) => T.rtSafariBare(on), true);
        await frames(page);
        p = await ev(() => T.rtPanes());
        for (const [i, dv] of p.dividers.entries()) {
          // (MS-DOS's is one frame's last line and the next one's first, with its name in it: 15 and 20.)
          assert.ok(!dv.band && dv.height < ((id as string) === 'dos' ? 36 : 20) && !dv.label, `the gap above pane ${i + 1}, no band: ${dv.height} ${dv.label}`);
          assert.ok(near(p.panes[i].top + p.panes[i].height + dv.height, p.panes[i + 1].top, 1), 'the gap between them');
        }
        assert.ok(near(p.layout![1].rect[1] - (p.layout![0].rect[1] + p.layout![0].rect[3]), p.dividers[0].height, 1), `the panes sent with the gap between them: ${JSON.stringify(p.layout)}`);
        await ev((on) => T.rtSafariBare(on), false);
        await frames(page);
        p = await ev(() => T.rtPanes());
        assert.ok(p.dividers.every((dv: { band: boolean, height: number }) => dv.band && dv.height >= 52), 'the bands back');
        // Room for another stacked pane counts the bands: three floors (Arc's 220) and two plain gaps would fit in 694,
        // not with two 52 pt bands.
        await ev((t) => T.rtSplit(t, { axis: 'vertical' }), tabs.slice(0, 2));
        await frames(page);
        const stackedTight = await ev(({ t }) => T.rtSplitAdd(t, 1200, 220 * 3 + 2 * 12 + 10), { t: tabs[2] });
        assert.equal(stackedTight.toast, 'Not enough room for another pane', 'stacked: the bands counted in the room');
        const stackedRoomy = await ev(({ t }) => T.rtSplitAdd(t, 1200, 220 * 3 + 2 * 60), { t: tabs[2] });
        assert.deepEqual(stackedRoomy.sent, ['addToSplit']);
        // Side by side again only where they fit along the width (each 220 at least, whatever their windows need):
        // refused, said.
        await ev((m) => T.rtAppMin(m), { web: [700, 220] });
        const unstackTight = await ev(() => T.rtSplitAxis('spv-1', 440));
        assert.deepEqual(unstackTight.sent, [], 'two panes side by side in 440 (2 × 220 and the gap): not asked');
        assert.equal(unstackTight.toast, 'Not enough room for these panes side by side');
        const unstack = await ev(() => T.rtSplitAxis('spv-1', 1500));
        assert.deepEqual(unstack.sent, ['toggleSplitAxis'], 'room for them: asked');
        await ev((m) => T.rtAppMin(m), {});

        // No split: the page's place as before.
        await ev(() => T.rtNoSplit());
        await frames(page);
        p = await ev(() => T.rtPanes());
        assert.equal(p.panes.length + p.dividers.length, 0, 'no split: nothing in the page\'s place');
        assert.equal(p.axis, null);
        assert.equal(p.layout, null, 'and no panes sent');
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}
