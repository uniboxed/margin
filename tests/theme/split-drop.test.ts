// A sidebar tab dropped on the page (docs/FLEX-SPLIT.md step 2) in all five built-in themes, in real engines
// (Playwright's WebKit and Chromium, headless, every network request refused), as Margin.app's own window draws it
// while a window is hosted: dragged over the page alone, the half it would take on the nearest edge is marked
// (`m-drop-zone`, Margin's own element) and a drop asks for a new split there (the press switched nothing: its switch
// waits in Margin's window with a page hosted, and the drag took it back; the row goes beside what was shown); the mark
// and the copy stay until the page shows the drop (the split with its pane, or its panes' loaders), 1.5 s at most, and
// go at once when it's refused; a press on a row there switches on its release, or once held still; over a split, a pane's ends and the
// gap mark the half of a pane it'd take beside it (any side), its middle the pane it would take the place of, and the
// drop asks for that;
// a browser's window (not Margin's own) marks nothing; the mark goes with the drag. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, GLASS, MATERIAL, NEO, PIXEL } from './package.ts';
import type { Harness } from './harness.ts';
import { frames } from '../support/frames.ts';
import { eventually, scaled } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['liquid-glass', GLASS], ['material', MATERIAL], ['neubrutalism', NEO], ['pixel', PIXEL]] as const;
const script = harnessScript();
const near = (a: number, b: number, e = 2) => Math.abs(a - b) <= e;

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: a tab dropped on the page: beside it, beside a pane on any side, in a pane's place, in ${name}`, { skip: absent(engine) }, async () => {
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
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true }));
        const tabs = (await ev(() => T.rtTodayIds(3))) as number[];
        assert.equal(tabs.length, 3);
        // (tabs[0] in front, no split.)
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await ev(() => T.rtNoSplit());
        await frames(page);

        // Pressed on a row and moved past the drag's start, then to a point; the mark there (eventually: a redraw).
        // (The sidebar just drawn again may still be sliding its rows (a split's tabs leave the list): pressed once none
        // is, however late a slow machine runs the slide, and the row's box read until it holds over two frames.)
        const drag = async (tab: number, x: number, y: number) => {
          await page.waitForFunction(() => T.rtRowsStill(), null, { timeout: scaled(3000) });
          let row = (await ev((i) => T.rtRowBox(i), tab))!;
          for (let i = 0; i < 20; i++) {
            await frames(page);
            const again = (await ev((i) => T.rtRowBox(i), tab))!;
            if (Math.abs(again.x - row.x) < 0.5 && Math.abs(again.y - row.y) < 0.5) break;
            row = again;
          }
          await page.mouse.move(row.x, row.y);
          await page.mouse.down();
          await page.mouse.move(row.x + 4, row.y + 12, { steps: 4 });
          await page.mouse.move(x, y, { steps: 8 });
          await frames(page);
        };
        const sentAdd = () => ev(() => T.rtSent().filter(([type]) => type === 'addToSplit').map(([, p]) => p));

        // The page alone: its right edge, the right half marked; dropped, a new split with the one in front, side by side.
        const box = (await ev(() => T.rtRect('m-page')))!;
        assert.ok(box.width > 400, `the page's box: ${JSON.stringify(box)}`);
        await ev(() => T.rtSentClear());
        await drag(tabs[1], box.right - 30, box.y);
        // (Where it's placed, its glide there aside: a loaded machine's engine may run the glide late.)
        const side = await eventually(async () => {
          const z = await ev(() => T.rtDropZone());
          assert.equal(z?.kind, 'side');
          assert.ok(near(z!.left, box.left + box.width / 2) && near(z!.width, box.width / 2) && near(z!.height, box.height), `the right half: ${JSON.stringify(z)} of ${JSON.stringify(box)}`);
          return z!;
        }, { timeout: 2000 });
        assert.ok(side.shown && side.events === 'none', `drawn, taking no pointer: ${JSON.stringify(side)}`);
        // (Moved to the top edge: the top half, stacked.)
        await page.mouse.move(box.x, box.top + 20, { steps: 4 });
        await frames(page);
        await eventually(async () => { const z = await ev(() => T.rtDropZone()); assert.ok(z && near(z.height, box.height / 2) && near(z.width, box.width) && near(z.top, box.top), `the top half: ${JSON.stringify(z)}`); }, { timeout: 2000 });
        await page.mouse.move(box.right - 30, box.y, { steps: 4 });
        await frames(page);
        await page.mouse.up();
        await eventually(async () => assert.deepEqual(await sentAdd(), [{ tabId: tabs[1], windowId: 1, nextTo: tabs[0], axis: 'horizontal', at: 1 }]), { timeout: 2000 });
        // (The press switched nothing: its switch waited, and the drag took it back. Nothing to ask back either.)
        const activated = await ev(() => T.rtSent().filter(([type]) => type === 'activateTab').map(([, p]) => p?.tabId));
        assert.deepEqual(activated, [], 'no switch to the dragged tab and back: the page stays as it was');
        // (The mark and the copy kept until the page shows the drop: the split with the row's pane.)
        assert.equal((await ev(() => T.rtDropZone()))?.kind, 'side', 'the mark kept after the drop');
        assert.deepEqual(await ev(() => T.rtDropKept()), { kept: true, ghosts: 1 }, 'the copy kept with it');
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await eventually(async () => assert.equal(await ev(() => T.rtDropZone()), null, 'the mark gone once the split is shown'), { timeout: 2000 });
        await eventually(async () => assert.deepEqual(await ev(() => T.rtDropKept()), { kept: false, ghosts: 0 }, 'the copy faded with it'), { timeout: 2000 });
        await ev(() => T.rtNoSplit());
        await frames(page);

        // A split of two: near the second pane's bottom edge, its bottom half marked (a pane split across the split,
        // docs/FLEX-SPLIT.md step 3); its middle, that pane; dropped there, in its place.
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await frames(page);
        const p = await ev(() => T.rtPanes());
        assert.equal(p.panes.length, 2);
        const second = p.panes[1];
        const low = { x: second.x, y: second.top + second.height * 0.92 };
        await ev(() => T.rtSentClear());
        await drag(tabs[2], low.x, low.y);
        await eventually(async () => {
          const z = await ev(() => T.rtDropZone());
          assert.equal(z?.kind, 'beside');
          assert.ok(near(z!.left, second.left) && near(z!.width, second.width) && near(z!.top, second.top + second.height / 2) && near(z!.height, second.height / 2), `the second pane's bottom half: ${JSON.stringify(z)} ${JSON.stringify(second)}`);
        }, { timeout: 2000 });
        await page.mouse.move(second.x, second.y, { steps: 4 });
        await frames(page);
        await eventually(async () => {
          const z = await ev(() => T.rtDropZone());
          assert.equal(z?.kind, 'replace');
          assert.ok(near(z!.left, second.left) && near(z!.width, second.width), `the second pane: ${JSON.stringify(z)} ${JSON.stringify(second)}`);
        }, { timeout: 2000 });
        await page.mouse.up();
        await eventually(async () => assert.deepEqual(await sentAdd(), [{ tabId: tabs[2], windowId: 1, splitId: 'spv-1', replace: String(tabs[1]) }]), { timeout: 2000 });
        // (Dropped near its bottom edge this time: below it.)
        // (Each drop from the split as set: the one before asks the host things a busy engine may answer late.)
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await frames(page);
        await ev(() => T.rtSentClear());
        await drag(tabs[2], low.x, low.y);
        await eventually(async () => assert.equal((await ev(() => T.rtDropZone()))?.kind, 'beside'), { timeout: 2000 });
        await page.mouse.up();
        await eventually(async () => assert.deepEqual(await sentAdd(), [{ tabId: tabs[2], windowId: 1, splitId: 'spv-1', beside: String(tabs[1]), side: 'bottom' }]), { timeout: 2000 });
        // (The gap between the two: beside the nearer pane, on its side facing the gap.)
        const gap = p.dividers[0];
        // (Each drop from the split as set: the one before asks the host things a busy engine may answer late.)
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await frames(page);
        await ev(() => T.rtSentClear());
        await drag(tabs[2], gap.x - 1, gap.y);
        await eventually(async () => assert.equal((await ev(() => T.rtDropZone()))?.kind, 'beside'), { timeout: 2000 });
        await page.mouse.up();
        await eventually(async () => assert.deepEqual(await sentAdd(), [{ tabId: tabs[2], windowId: 1, splitId: 'spv-1', beside: String(tabs[0]), side: 'right' }]), { timeout: 2000 });

        // Dropped on the page alone again: the split's panes covered by their loaders (Margin.app's `panesCover`) hand the
        // mark over too; else it goes on its own (1.5 s).
        await ev(() => T.rtNoSplit());
        await frames(page);
        await drag(tabs[1], box.right - 30, box.y);
        await eventually(async () => assert.equal((await ev(() => T.rtDropZone()))?.kind, 'side'), { timeout: 2000 });
        await page.mouse.up();
        assert.equal((await ev(() => T.rtDropKept())).kept, true);
        await ev((t) => T.rtPanesCover([{ item: String(t), name: 'Docs' }]), tabs[1]);
        await eventually(async () => assert.equal(await ev(() => T.rtDropZone()), null, 'the mark gone once the panes are covered'), { timeout: 2000 });
        await ev(() => T.rtPanesCover([]));
        await drag(tabs[1], box.right - 30, box.y);
        await eventually(async () => assert.equal((await ev(() => T.rtDropZone()))?.kind, 'side'), { timeout: 2000 });
        await page.mouse.up();
        const t0 = Date.now();
        assert.equal((await ev(() => T.rtDropKept())).kept, true);
        await eventually(async () => assert.equal(await ev(() => T.rtDropZone()), null, 'the mark gone on its own'), { timeout: 4000 });
        assert.ok(Date.now() - t0 >= 1000, `kept a while first (${Date.now() - t0} ms)`);
        await eventually(async () => assert.equal((await ev(() => T.rtDropKept())).ghosts, 0), { timeout: 2000 });
        // Refused (no room for the pane beside it): the mark at once, and the copy back to its row.
        await ev(() => T.rtHostLayout(300));
        await drag(tabs[1], box.right - 30, box.y);
        await eventually(async () => assert.equal((await ev(() => T.rtDropZone()))?.kind, 'side'), { timeout: 2000 });
        await page.mouse.up();
        assert.equal(await ev(() => T.rtDropZone()), null, 'refused: the mark gone at once');
        assert.equal((await ev(() => T.rtDropKept())).kept, false);
        await eventually(async () => assert.equal((await ev(() => T.rtDropKept())).ghosts, 0), { timeout: 2000 });

        // A press on a row in Margin's window with a page hosted: no switch while it's down, its switch on its release
        // (the click after it nothing more); held still, its switch while it's still down.
        const click = (await ev((t) => T.rtPressRow(t), tabs[2]))!;
        assert.deepEqual(click, { down: [], waiting: true, held: [], after: [tabs[2]] }, `switched on the release: ${JSON.stringify(click)}`);
        await frames(page);
        const long = (await ev((t) => T.rtPressRow(t, { hold: 400 }), tabs[1]))!;
        assert.deepEqual(long.down, [], 'not on the press');
        assert.deepEqual(long.held, [tabs[1]], 'held still: switched while down');
        assert.deepEqual(long.after, [tabs[1]], 'the release and click: nothing more');

        // Not Margin's own window (the overlay over a browser's window, whose page is the browser's): no mark. (Nothing
        // hosted in Margin's window shows its launcher, which has no sidebar to drag from.)
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false }));
        await frames(page);
        const [, other] = (await ev(() => T.rtTodayIds(2))) as number[];
        await drag(other, box.right - 30, box.y);
        assert.equal(await ev(() => T.rtDropZone()), null, 'not Margin\'s window: no drop on the page');
        await page.mouse.up();
        // (There a press switches as it goes down, as anywhere else.)
        const elsewhere = (await ev((t) => T.rtPressRow(t, { up: false }), other))!;
        assert.deepEqual(elsewhere.down, [other], 'not Margin\'s window: switched on the press');
        assert.equal(elsewhere.waiting, false);
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}
