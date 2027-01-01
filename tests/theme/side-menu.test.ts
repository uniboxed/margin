// A right-click on the sidebar's empty part opens the menu of the space shown, as one on its chip does (ui/empty.ts
// `isSideGround`, ui/behaviors/menus.ts), in every built-in theme, in Playwright's WebKit and Chromium (headless, every
// network request refused), real mouse input. Every point of the spaces' column is looked at: whatever isn't a row, a
// control or one of Margin's slots has the space's menu; the page's side of the window has none of it. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { ARCADIA_LOOKS } from '../../app/shared/ui/themes/packages.ts';
import { until } from '../support/wait.ts';
import { frames } from '../support/frames.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const script = harnessScript();

for (const [name, engine] of ENGINES) for (const [id, dir] of themesInScope(THEMES)) {
  test(`${id}: a right-click on the sidebar's empty part is the space's, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const height = Object.hasOwn(ARCADIA_LOOKS, id) ? 1000 : 800;
      const context = await browser.newContext({ viewport: { width: 1280, height } });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
      const pkg = themeForPage(dir);
      // Drawn and standing still: nothing that ends still moving, each part where it was some frames before.
      const places = () => ev(() => document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity)
        ? null : JSON.stringify(T.rtCentres('.margin-sidebar, .library, .chip, [m-drag="tab"]')));
      const rest = (what: string) => until(async () => { await frames(page); const at = await places(); await frames(page); return at && at === await places(); }, { what: `${what} to stand still` });
      assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: pkg, i: id })).ok, true);
      await ev((h) => T.mountRuntime({ width: 1280, height: h, mode: 'fullscreen', closed: false, hosted: true }), height);
      await ev(() => T.rtChange('switchSpace', 'work'));
      await until(async () => (await ev(() => T.rtVmFull())).space === 'work', { what: 'the space switched to' });
      await rest('the sidebar');
      const menu = async () => { const m = (await ev(() => T.rtUi())).menu; return m ? { kind: m.kind, id: m.id } : null; };
      const right = async (x: number, y: number) => { await page.mouse.click(x, y, { button: 'right' }); return menu(); };
      const labels = async () => (await ev(() => T.rtVmFull())).menu;
      const away = async () => { await page.keyboard.press('Escape'); await ev(() => T.rtSetUi({ menu: null })); };

      const spot = await ev(() => T.rtEmptySpot());
      await t.test('below the rows: the menu of the space shown, the same as its chip\'s, at the pointer', async () => {
        assert.ok(spot, 'an empty point found');
        assert.deepEqual(await right(spot!.x, spot!.y), { kind: 'space', id: 'work' });
        const own = await labels();
        const at = await ev(() => T.rtRect('m-menu', 0));
        assert.ok(at && at.right > at.left && at.bottom > at.top, 'drawn');
        await away();
        const chip = (await ev(() => T.rtCentres('.chip.active, .chip.on')))[0];
        if (chip) {
          assert.deepEqual(await right(chip.x, chip.y), { kind: 'space', id: 'work' }, 'its chip');
          assert.deepEqual(await labels(), own, 'the same items');
          await away();
        }
      });

      await t.test('every point of the column: nothing pressed under it, the space\'s; a row or a control, never', async () => {
        const points = await ev(() => T.rtSidePoints(14));
        assert.ok(points.length > 200, `${points.length} points`);
        assert.ok(points.some((p) => p.ground), 'some of it empty');
        const wrong = points.filter((p) => p.ground !== !p.pressed);
        assert.deepEqual(wrong.slice(0, 5), [], `${wrong.length} of ${points.length} points`);
      });

      await t.test('a tab keeps its own menu, New Tab has none, and beside the sidebar there\'s none', async () => {
        const tab = (await ev(() => T.rtCentres('[m-drag="tab"]')))[0];
        assert.equal((await right(tab.x, tab.y))?.kind, 'tab');
        await away();
        const page = (await ev(() => T.rtCentres('m-page')))[0];
        assert.equal(await right(page.right - 3, page.y), null, 'the page\'s side');
      });

      await t.test('while a space is made, and in the Library: not the space\'s', async () => {
        await ev(() => T.rtDispatch('newSpace.open'));
        if (await ev(() => T.rtCount('.new-space'))) {
          assert.equal(await right(spot!.x, spot!.y), null, 'Create a Space');
          await ev(() => T.rtDispatch('newSpace.cancel'));
        }
        await ev(() => T.rtDispatch('library.open'));
        await until(async () => (await ev(() => T.rtVmFull())).library, { what: 'the Library open' });
        await rest('the Library');
        const lib = (await ev(() => T.rtCentres('.library')))[0];
        if (lib) assert.notEqual((await right(lib.x, lib.bottom - 6))?.kind, 'space', 'the Library');
      });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
