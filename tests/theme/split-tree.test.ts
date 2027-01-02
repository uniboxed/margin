// A split's tree (docs/FLEX-SPLIT.md step 3) in all five built-in themes, in real engines (Playwright's WebKit and
// Chromium, headless, every network request refused), as Margin.app's own window draws it while a window is hosted:
// a pane beside a column of two (`<m-split-group m-split="column">` in `<m-page m-split="row">`), each laid out by its
// node's ratios, the dividers each its node's way (`m-axis`, the cursor), every pane reported with its box, each
// pane's corner masks where it meets another (the page card's own corners left alone); the column's divider dragged
// saves that node's ratios (`path`); a pane in the column opened to fit its app along the column by its arrow, the
// one beside it just shorter. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { ARCADIA_LOOKS } from '../../app/shared/ui/themes/packages.ts';
import type { Harness } from './harness.ts';
import { frames } from '../support/frames.ts';
import { eventually } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const script = harnessScript();
const near = (a: number, b: number, e = 2) => Math.abs(a - b) <= e;

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: a split's tree (a pane beside a column of two) in ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const height = ARCADIA_LOOKS[id]?.bar || ARCADIA_LOOKS[id]?.strip ? 900 : 800; // (a look with a bar, or a title bar and tools, across the window leaves its panes less of it)
        const context = await browser.newContext({ viewport: { width: 1280, height } });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
        await ev((h) => T.mountRuntime({ width: 1280, height: h, mode: 'fullscreen', closed: false, appWindow: true, hosted: true, platform: { browser: 'safari', os: 'mac' } }), height);
        const tabs = (await ev(() => T.rtTodayIds(3))) as number[];
        const [a, b, c] = tabs.map(String);
        const tree = { axis: 'horizontal', kids: [a, { axis: 'vertical', kids: [b, c], ratios: [0.5, 0.5] }], ratios: [0.5, 0.5] };
        assert.ok(await ev(({ t, tree }) => T.rtSplit(t, { ratios: [0.5, 0.25, 0.25], tree }), { t: tabs, tree }));
        await frames(page);
        const s = await ev(() => T.rtSplitTree());
        assert.equal(s.axis, 'row');
        assert.deepEqual(s.groups.map((g) => [g.path, g.axis, g.parent]), [['1', 'column', 'm-page']], 'the column a group in the page');
        assert.deepEqual(s.panes.map((p) => p.id), [a, b, c], 'every pane, in order');
        const [pa, pb, pc] = s.panes;
        const col = s.groups[0];
        // (The pane beside the column: as tall as the page; the column's two stacked in its width.)
        assert.ok(near(pa.height, col.height) && near(pa.top, col.top), `a beside the column: ${JSON.stringify(pa)} ${JSON.stringify(col)}`);
        assert.ok(near(pa.width, col.width, 3), `half and half: ${pa.width} ${col.width}`);
        assert.ok(near(pb.left, col.left) && near(pb.width, col.width) && near(pc.width, col.width) && pb.top < pc.top && near(pb.height, pc.height, 3), `b over c in the column: ${JSON.stringify([pb, pc])}`);
        const rowDivider = s.dividers.find((d) => d.path === '')!;
        const colDivider = s.dividers.find((d) => d.path === '1')!;
        assert.deepEqual([rowDivider.axis, colDivider.axis], ['row', 'column']);
        assert.equal(rowDivider.cursor, 'col-resize');
        assert.equal(colDivider.cursor, 'row-resize');
        assert.ok(near(colDivider.width, col.width) && colDivider.top > pb.top + pb.height - 1 && colDivider.top < pc.top + 1, `the column's divider between b and c: ${JSON.stringify(colDivider)}`);
        // Each pane reported with its box, by its item, in order.
        await eventually(async () => {
          const l = (await ev(() => T.rtSplitTree())).layout;
          assert.deepEqual(l?.map((x) => x.id), [a, b, c]);
          assert.ok(l!.every((x, i) => near(x.rect[0], s.panes[i].left, 1) && near(x.rect[1], s.panes[i].top, 1) && near(x.rect[3], s.panes[i].height, 1)), `the boxes sent: ${JSON.stringify(l)}`);
        });
        // The masks: a's right half (its inner corners), b's and c's all but their page-card corner.
        assert.equal(pa.clip, String(id) === 'one-ui' ? 'inset(0px)' : 'inset(0px 0px 0px round(up, 50%, 1px))'); // (One UI's pages are square under the window's bar: every corner of a pane is masked)
        if (String(id) === 'one-ui') assert.deepEqual([pb.clip, pc.clip], ['inset(0px)', 'inset(0px)']);
        else {
          assert.match(pb.clip, /^polygon\(/);
          assert.match(pc.clip, /^polygon\(/);
          assert.notEqual(pb.clip, pc.clip);
        }

        // The column's divider dragged down: that node's ratios saved, by its path.
        await ev(() => T.rtSentClear());
        await ev(panes => T.rtGroundHoles(panes.map(({ left, top, width, height }) =>
          ({ left, top, width, height, radii: [0, 0, 0, 0] })).reverse()), s.panes);
        await page.mouse.move(colDivider.x, colDivider.y);
        await page.mouse.down();
        for (let i = 1; i <= 5; i++) { await page.mouse.move(colDivider.x, colDivider.y + 12 * i); await frames(page); }
        const shift = await ev(() => T.rtStyle('m-split-group m-divider', '--m-live-grip'));
        assert.ok(shift && near(parseFloat(shift.split(' ')[1]), -30), 'the nested grip in the middle of the actual gap, half as far as the pointer ' + shift);
        await page.mouse.up();
        await ev(() => T.rtGroundHoles(null));
        await eventually(async () => {
          const sent = (await ev(() => T.rtSent())).filter(([type]) => type === 'resizeSplit').map(([, p]) => p);
          assert.equal(sent.length, 1);
          assert.deepEqual(sent[0].path, [1]);
          assert.ok(sent[0].ratios[0] > 0.55 && near(sent[0].ratios[0] + sent[0].ratios[1], 1, 0.01), JSON.stringify(sent[0]));
        });
        assert.ok(near((await ev(() => T.rtSplitTree())).panes[0].width, pa.width, 1), 'the pane beside the column as it was');

        // b, taller than its half, has its arrow on its bottom edge (a window's top stays in view); pressed, it
        // opens to fit its app along the column, c just shorter (nothing folded); a as it was.
        const before = await ev(() => T.rtPaneArrows());
        const hb = before.find((x) => x.id === b)!.height, hc = before.find((x) => x.id === c)!.height;
        const need = Math.round(hb + (String(id) === 'one-ui' ? 24 : 40)); // (One UI's window bar and taskbar leave the column less)
        // (c's least small enough that b has the room it asks for, over a look's bar at the foot too.)
        await ev(({ b, c, need }) => T.rtPaneMin({ [b]: [300, need], [c]: [300, 180] }), { b, c, need });
        const arrow = await eventually(async () => {
          const f = await ev(() => T.rtPaneArrows());
          const ab = f.find((x) => x.id === b)!.arrow;
          assert.ok(ab && ab.edge === 'bottom' && !ab.opened && f.filter((x) => x.arrow).length === 1, `b's arrow on its bottom edge only: ${JSON.stringify(f)}`);
          return ab;
        });
        await page.mouse.move(arrow.x, arrow.y);
        await page.mouse.down();
        await page.mouse.up();
        await eventually(async () => {
          await frames(page);
          const f = await ev(() => T.rtPaneArrows());
          const fb = f.find((x) => x.id === b)!, fc = f.find((x) => x.id === c)!;
          assert.ok(near(fb.height, need, 3), `b opened to its app's ${need}: ${JSON.stringify(fb)}`);
          assert.ok(near(fb.height + fc.height, hb + hc, 3) && fb.arrow?.opened, `c just shorter, b's arrow pointing back: ${JSON.stringify([fb, fc])}`);
        });
        assert.equal(await page.evaluate(() => document.querySelectorAll('m-pane[m-folded], m-pane-card').length), 0);
        assert.ok(near((await ev(() => T.rtSplitTree())).panes[0].width, pa.width, 1), 'a not moved: b fits its width');
        // The one beside it at its least size by the split's own ratios: held there still as b opens (it fell to its ratio's
        // 8% and was taken out of the split, 2026-12-24).
        const thin = { axis: 'horizontal', kids: [a, { axis: 'vertical', kids: [b, c], ratios: [0.5, 0.5] }], ratios: [0.08, 0.92] };
        assert.ok(await ev(({ t, tree }) => T.rtSplit(t, { id: 'thin', ratios: [0.08, 0.46, 0.46], tree }), { t: tabs, tree: thin }));
        await frames(page);
        const least = (await ev(() => T.rtSplitTree())).panes[0].width;
        const again = await eventually(async () => {
          const f = (await ev(() => T.rtPaneArrows())).find((x) => x.id === b)!.arrow;
          assert.ok(f && !f.opened, JSON.stringify(f));
          return f;
        });
        await page.mouse.move(again.x, again.y);
        await page.mouse.down();
        await page.mouse.up();
        await eventually(async () => {
          await frames(page);
          assert.ok((await ev(() => T.rtPaneArrows())).find((x) => x.id === b)!.arrow?.opened);
        });
        assert.ok(least > 150 && near((await ev(() => T.rtSplitTree())).panes[0].width, least, 1), `a held at its least ${least}`);
        // A row above three panes. Removing this split mid-drag must neither
        // leave the drag going on the next split nor commit the former split's ratios.
        const four = (await ev(() => T.rtTodayIds(4))).map(Number);
        const [first, ...below] = four.map(String);
        const rows = { axis: 'vertical', kids: [first, { axis: 'horizontal', kids: below, ratios: below.map(() => 1 / 3) }], ratios: [.5, .5] };
        await ev(({ four, rows }) => T.rtSplit(four, { id: 'four', axis: 'vertical', tree: rows }), { four, rows });
        await frames(page);
        const row = (await ev(() => T.rtSplitTree())).dividers.find(d => d.axis === 'column')!;
        await ev(() => T.rtSentClear());
        await page.mouse.move(row.x, row.y);
        await page.mouse.down();
        await page.mouse.move(row.x, row.y + 48);
        await frames(page);
        await ev(() => T.rtNoSplit());
        await frames(page);
        await page.mouse.up();
        assert.equal(await ev(() => T.rtCount('m-divider[m-dragging], .m-split-resizing')), 0);
        assert.ok(!(await ev(() => T.rtSent())).some(([k]) => k === 'resizeSplit'));
        assert.deepEqual((await ev(() => T.rtPerformedFull())).filter(([k]) => k === 'split.resizing')
          .slice(-2).map(([, arg]) => (arg as { on: boolean }).on), [true, false]);
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}
