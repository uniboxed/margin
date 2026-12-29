// A split's row in the sidebar (docs/ARC-SIDEBAR.md "The split's row"), in all five built-in themes, in real engines
// (Playwright's WebKit and Chromium, headless, every network request refused): one row, its panes side by side, each its
// own part. A press on a part shows it; with ⌥ held it separates the whole split; a right-click opens that pane's menu;
// dragged, the row goes among the tabs, or to another space, as one; a tab dropped beside it goes beside it. In
// Arcadia, as Arc's: each part's × with the pointer over it, the parts staying where they are, and with ⌥ held the one
// that takes it out of the split. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { arcadiaBuilt } from '../../app/shared/ui/themes/packages.ts';
import type { Harness } from './harness.ts';
import { frames } from '../support/frames.ts';
import { eventually, scaled } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const script = harnessScript();
const near = (a: number, b: number, e = 1.5) => Math.abs(a - b) <= e;

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: a split's row in the sidebar in ${name}`, { skip: absent(engine) }, async (t) => {
      const browser = await engine.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        page.setDefaultTimeout(scaled(5000));
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
        // (Margin's own window with a page hosted, its split behind the tab in front.)
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true }));
        const [above, one, two, below] = (await ev(() => T.rtTodayIds(4))) as number[];
        const split = [one, two];
        const start = async () => {
          await page.mouse.move(900, 400);
          await ev(({ s, front }) => T.rtSplit(s, { front }), { s: split, front: above });
          await page.waitForFunction(() => T.rtRowsStill(), null, { timeout: scaled(3000) });
          await frames(page);
          await ev(() => T.rtSentClear());
        };
        // (Read until it holds over two frames: what the step before asked for may still be moving the rows.)
        const row = async () => {
          let was = (await ev(() => T.rtSplitParts()))!;
          for (let i = 0; i < 20; i++) {
            await frames(page);
            const now = (await ev(() => T.rtSplitParts()))!;
            if (now.y === was.y) return now;
            was = now;
          }
          return was;
        };
        const sent = (type: string) => ev((want) => T.rtSent().filter(([t2]) => t2 === want).map(([, p]) => p), type);
        const comes = (type: string, want: unknown) => eventually(async () => assert.deepEqual(await sent(type), want, JSON.stringify(await ev(() => T.rtSent()))));

        await t.test('its panes side by side, equal, inside the row', async () => {
          await start();
          const r = await row();
          assert.deepEqual(r.parts.map((p) => p.arg), split);
          // (MS-DOS is drawn in columns of 9 px, one of them the line between the two: as equal as whole columns go.)
          assert.ok(near(r.parts[0].width, r.parts[1].width, String(id) === 'dos' ? 9 : 1.5) && r.parts[1].left >= r.parts[0].left + r.parts[0].width - 1, JSON.stringify(r.parts));
          assert.ok(r.parts.every((p) => p.inside), JSON.stringify(r));
        });

        await t.test('a press on a part shows it; with ⌥ the whole split is separated, nothing shown first', async () => {
          await start();
          const { parts } = await row();
          await page.mouse.click(parts[1].x, parts[1].y);
          await comes('activateTab', [{ tabId: two }]);
          assert.deepEqual(await sent('breakOutSplit'), []);
          await start();
          const first = (await row()).parts[0]; // (Read again: the row may still be on its way back.)
          await page.keyboard.down('Alt');
          await page.mouse.click(first.x, first.y);
          await page.keyboard.up('Alt');
          await comes('breakOutSplit', [{ tabId: one, all: true, windowId: 1 }]);
          assert.deepEqual(await sent('activateTab'), []);
        });

        await t.test('a right-click on a part: that pane\'s menu', async () => {
          await start();
          const { parts } = await row();
          await page.mouse.click(parts[1].x, parts[1].y, { button: 'right' });
          const press = async (label: string) => {
            // (Pressed once it stands still: a menu may rise into its place.)
            let was: unknown = null;
            const item = await eventually(async () => {
              const box = await ev((l) => T.rtBoxText('m-menu button', l), label);
              assert.ok(box, `${label}: ${JSON.stringify((await ev(() => T.rtVmFull()))!.menu)}`);
              const before = was;
              was = box;
              assert.deepEqual(box, before, `${label}: still on its way`);
              return box;
            });
            await page.mouse.click(item.x, item.y);
          };
          // (Arcadia's menus keep a split's items in a group of their own.)
          if ((await ev(() => T.rtVmFull()))!.menu!.includes('Split View')) await press('Split View');
          await press('Separate from Split View');
          await comes('breakOutSplit', [{ tabId: two, windowId: 1 }]);
        });

        // Pressed at one point, moved past the drag's start and on to another; the button still down.
        const drag = async (from: { x: number, y: number }, to: { x: number, y: number }) => {
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(from.x + 3, from.y + 10, { steps: 4 });
          await page.mouse.move(to.x, to.y, { steps: 6 });
          await frames(page);
        };
        const moved = (want: unknown) => eventually(async () => assert.deepEqual((await sent('moveTab')).map((p) => [p?.tabId, p?.nextTo, p?.side]), want));
        const topOf = async (tab: number) => (await ev(() => T.rtTodayTops())).find(([i]) => i === tab)![1]!;
        await t.test('dragged by a part, the row goes after a tab as one; a tab dropped above it goes above it', async () => {
          await start();
          // (The tab's own height: a theme's newest tabs may be taller than its rows. Read first, reading it scrolls.)
          const { height } = (await ev((i) => T.rtRowBox(i), below))!;
          const r = await row();
          await drag(r.parts[1], { x: r.x, y: await topOf(below) + height * 0.8 });
          assert.ok((await row()).classes.includes('m-dragging'), 'the row marked as the one dragged');
          await page.mouse.up();
          await moved([[one, below, 'after']]);
          assert.deepEqual(await sent('activateTab'), [], 'no part of it shown on the way');
          await start();
          const at = await row();
          await drag({ x: at.x, y: await topOf(below) + at.height / 2 }, { x: at.x, y: at.top + at.height * 0.2 });
          await page.mouse.up();
          await moved([[below, one, 'before']]);
        });

        await t.test('dropped on another space\'s icon, it goes there; on the page or the pinned area, nowhere', async () => {
          await start();
          const other = (await ev(() => T.rtOtherChip()))!;
          await drag((await row()).parts[0], other);
          await page.mouse.up();
          await comes('moveTabToSpace', [{ tabId: one, spaceId: other.id, windowId: 1 }]);
          await start();
          await drag((await row()).parts[0], { x: 900, y: 400 });
          assert.equal(await ev(() => T.rtDropZone()), null, 'no place marked on the page');
          await page.mouse.up();
          await frames(page);
          assert.deepEqual((await ev(() => T.rtSent())).map(([type]) => type).filter((type) => /split|move|pin/i.test(type)), []);
        });

        if (arcadiaBuilt(id)) await t.test('a part\'s × comes with the pointer and nothing moves for it; with ⌥, out of the split instead', async () => {
          await start();
          const was = await row();
          assert.ok(was.controls.every((c) => !c.shown), `none of them at rest: ${JSON.stringify(was.controls)}`);
          await page.mouse.move(was.parts[1].x, was.parts[1].y);
          await frames(page);
          const over = await row();
          assert.deepEqual(over.controls.filter((c) => c.shown).map((c) => [c.action, c.arg]), [['tab.close', two]]);
          assert.deepEqual(over.parts.map((p) => [p.left, p.width, p.title]), was.parts.map((p) => [p.left, p.width, p.title]));
          const x = over.controls.find((c) => c.shown)!;
          assert.ok(x.inside && x.x > over.parts[1].x, JSON.stringify(x));
          await page.keyboard.down('Alt');
          await frames(page);
          const held = (await row()).controls.filter((c) => c.shown);
          assert.deepEqual(held.map((c) => [c.action, c.arg]), [['split.remove', two]]);
          assert.ok(near(held[0].x, x.x) && near(held[0].y, x.y), 'in its place');
          await page.mouse.click(held[0].x, held[0].y);
          await page.keyboard.up('Alt');
          await comes('removeFromSplit', [{ tabId: two, windowId: 1 }]);
          assert.deepEqual(await sent('breakOutSplit'), [], 'that pane alone');
          await start();
          await page.mouse.move(was.parts[0].x, was.parts[0].y);
          await frames(page);
          const close = (await row()).controls.find((c) => c.shown)!;
          await page.mouse.click(close.x, close.y);
          await eventually(async () => assert.deepEqual((await sent('closeTab')).map((p) => p?.tabId), [one]));
        });
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}
