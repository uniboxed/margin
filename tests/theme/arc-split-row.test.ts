// Arcadia's split row in the sidebar as Arc draws it (Tirth's picture, 2026-11-29), in real engines (Playwright's WebKit
// and Chromium, headless, every network request refused), light and dark: not in front, nothing behind it (no pill, no
// edge) and a tab row's size, corner, type and icon place, a short line between its panes; in front, the tab's pill.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { harnessScript, themeForPage, themesInScope, ARCADIA } from './package.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const ENGINES = [['webkit', webkit], ['chromium', chromium]] as const;
const script = harnessScript();
const near = (a: number, b: number, e = 1) => Math.abs(a - b) <= e;
const clear = (c: string) => c === 'rgba(0, 0, 0, 0)' || c === 'transparent';

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope([['arcadia', ARCADIA]] as const)) {
    test(`${id}: a split row as Arc's, not in front and in front, light and dark, in ${name}`, async () => {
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
        const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true }));
        const tabs = (await ev(() => T.rtTodayIds(4))) as number[];
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          // Not in front (another tab is): nothing behind it, a tab row's size and type, its line.
          await ev(({ t, f }) => T.rtSplit(t, { front: f }), { t: tabs.slice(0, 2), f: tabs[2] });
          await page.mouse.move(1000, 400);
          await frames();
          const off = await ev(() => T.rtSplitRow());
          assert.ok(!off.active && off.row && off.tab, `${scheme}: a split row not in front, and a tab row: ${JSON.stringify(off)}`);
          assert.ok(clear(off.row!.background) && off.row!.shadow === 'none', `${scheme}: nothing behind it: ${off.row!.background} ${off.row!.shadow}`);
          assert.ok(near(off.row!.height, off.tab!.height) && off.row!.radius === off.tab!.radius, `${scheme}: a tab row's height and corner: ${JSON.stringify([off.row, off.tab])}`);
          assert.equal(off.title, off.tab!.fontSize, `${scheme}: a tab row's type`);
          assert.ok(off.iconLeft != null && off.tabIconLeft != null && near(off.iconLeft, off.tabIconLeft), `${scheme}: its first icon where a tab's is: ${off.iconLeft} ${off.tabIconLeft}`);
          assert.ok(off.line && off.line.content !== 'none' && off.line.width === '1px' && off.line.height > 8 && off.line.height < off.row!.height - 8 && !clear(off.line.background),
            `${scheme}: a short line between its panes: ${JSON.stringify(off.line)}`);
          // In front: the tab's pill.
          await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
          await frames();
          const on = await ev(() => T.rtSplitRow());
          await ev(({ t, f }) => T.rtSplit(t, { front: f }), { t: tabs.slice(2, 4), f: tabs[0] });
          await frames();
          const tabOn = (await ev(() => T.rtSplitRow())).activeTab;
          assert.ok(on.active && on.row && tabOn, `${scheme}: in front: ${JSON.stringify([on, tabOn])}`);
          assert.equal(on.row!.background, tabOn!.background, `${scheme}: the pill a tab in front has`);
          assert.ok(on.paneFront && !clear(on.paneFront.background), `${scheme}: its pane in front marked: ${JSON.stringify(on.paneFront)}`);
        }
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}
