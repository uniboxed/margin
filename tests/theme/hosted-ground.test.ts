// The space's background in Margin.app's own window, whose hosted windows lie behind it (docs/WINDOWED-HOSTING.md).
// While they follow a drag of the sidebar's edge, the app draws what they leave of their places itself, each in its
// app's own colour (`groundHoles`, `filled`): the background is open at the page card, or a split's panes, as laid out
// in that very frame. Open at what was said last, a stripe of it stood beside the window, as wide as the window was
// behind. Once the drag is over it's open where the windows are said to be, as ever. And the strip of ground above the
// window (`topGround`, told again only when it changes): a space's own light or dark is such a change, colours or none.
// Real engines (Playwright's WebKit and Chromium). `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import type { Harness } from './harness.ts';
import { until } from '../support/wait.ts';
import { frames } from '../support/frames.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const LIGHT = { colors: ['#f7c7d3', '#cfe8f7'], intensity: 0.6, texture: 'grain', amount: 0.4, appearance: 'light' };
type Box = { left: number, top: number, width: number, height: number, radii: number[] };

/** The page card, or its split's panes, as laid out now. */
const laidOut = (page: Page): Promise<Box[]> => page.evaluate(() => {
  const g = T.rtLayoutNow()!, radii = [0, 0, 0, 0], { left, top, right, bottom } = g.insets;
  return g.panes ? g.panes.map(({ rect: [x, y, width, height] }) => ({ left: x, top: y, width, height, radii }))
    : [{ left, top, width: g.container.width - left - right, height: g.container.height - top - bottom, radii }];
});
/** Where the background isn't open at just these boxes: at the middle of each edge, open 2 px inside, drawn 2 px outside. */
const wrong = (page: Page, boxes: Box[]): Promise<string[]> => page.evaluate((list) => {
  const { clip } = T.rtBackground();
  const drawn = new Path2D(/"([^"]+)"/.exec(clip)?.[1] ?? ''), ctx = document.createElement('canvas').getContext('2d')!;
  const bad: string[] = [];
  const at = (x: number, y: number, open: boolean, what: string) => {
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return;
    if (ctx.isPointInPath(drawn, x, y, 'evenodd') === open) bad.push(`${what} at ${x},${y}: ${open ? 'the background over the window' : 'open past its edge'}`);
  };
  list.forEach(({ left, top, width, height }, i) => {
    const x = left + width / 2, y = top + height / 2;
    for (const [open, d] of [[true, 2], [false, -2]] as const) {
      at(left + d, y, open, `box ${i}, left`);
      at(left + width - d, y, open, `box ${i}, right`);
      at(x, top + d, open, `box ${i}, top`);
      at(x, top + height - d, open, `box ${i}, bottom`);
    }
  });
  return bad;
}, boxes);

for (const [name, engine] of ENGINES) {
  test(`the hosted windows' ground, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      assert.equal((await page.evaluate((p) => T.loadBuiltin(p, 'arcadia'), themeForPage(ARCADIA))).ok, true);
      const mount = () => page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true,
        platform: { os: 'mac', browser: 'safari', app: true, features: { fillsPanes: true } }, settings: { pageToolbar: false, sidebarPinnedOpen: true, sharedSidebarWidth: 260 } }));

      for (const split of [false, true]) {
        await t.test(`the sidebar's edge dragged, ${split ? 'a split' : 'one app'} shown: open at ${split ? 'its panes' : 'the card'} as laid out, not where the windows were`, async () => {
          await mount();
          await page.evaluate((b) => T.rtChange('setBackground', 'personal', b), LIGHT);
          if (split) assert.ok(await page.evaluate(() => T.rtSplit(T.rtTodayIds(2) as number[])), 'a split of two');
          await frames(page);
          const before = await laidOut(page);
          assert.equal(before.length, split ? 2 : 1);
          await page.evaluate((l) => T.rtGroundHoles(l), before);
          assert.deepEqual(await wrong(page, before), [], 'at rest: open at the windows');

          // (Nothing more said of the windows while the edge moves.)
          await page.evaluate((l) => { T.rtGroundHoles(l, true); T.rtSettings({ sharedSidebarWidth: 340 }); }, before);
          await until(async () => (await laidOut(page))[0].left > before[0].left + 40, { what: 'the sidebar wider' });
          await frames(page);
          const now = await laidOut(page);
          assert.deepEqual(await wrong(page, now), [], 'dragged: open as laid out, nothing waited for');

          await page.evaluate((l) => T.rtGroundHoles(l), before);
          assert.deepEqual(await wrong(page, before), [], 'over: open where the windows are said to be');
        });
      }

      // The app says so four frames after the first move: the gap at the divider was up to 24 px wide till then (2026-12-24).
      await t.test('a split\'s divider dragged: open at its panes as laid out from the first move, till the app says otherwise', async () => {
        await mount();
        await page.evaluate((b) => T.rtChange('setBackground', 'personal', b), LIGHT);
        assert.ok(await page.evaluate(() => T.rtSplit(T.rtTodayIds(2) as number[])), 'a split of two');
        await frames(page);
        const before = await laidOut(page);
        await page.evaluate((l) => T.rtGroundHoles(l), before);
        const x = (before[0].left + before[0].width + before[1].left) / 2;
        const drag = async (dx: number) => {
          await page.mouse.move(x, 400);
          await page.mouse.down();
          await page.mouse.move(x + dx / 2, 400);
          await page.mouse.move(x + dx, 400);
          await until(async () => Math.abs((await laidOut(page))[1].left - before[1].left) > 30, { what: 'the divider moved' });
          await frames(page);
        };
        await drag(80);
        assert.deepEqual(await wrong(page, await laidOut(page)), [], 'before the app said a word');
        await page.evaluate((l) => T.rtGroundHoles(l), before);
        assert.deepEqual(await wrong(page, before), [], 'the app says its windows don\'t fill them: open where they are');
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await until(async () => Math.abs((await laidOut(page))[1].left - before[1].left) < 1, { what: 'the divider back' });

        await page.evaluate((l) => { T.rtGroundHoles(l, true); T.rtGroundHoles(l); }, before);
        await drag(-80);
        assert.deepEqual(await wrong(page, await laidOut(page)), [], 'filled in the last one: from the first move again');
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await until(async () => Math.abs((await laidOut(page))[1].left - before[1].left) < 1, { what: 'the divider back' });
        await frames(page);
        assert.deepEqual(await wrong(page, before), [], 'over before the app said a word: open at the windows as they are');
      });

      await t.test('the strip above the window: a space with no colours of its own made dark: its colours said again', async () => {
        await mount();
        const look = async (appearance: string, last: string | null) => {
          await page.evaluate((a) => T.rtChange('setBackground', 'personal', { appearance: a }), appearance);
          await frames(page);
          const said = await page.evaluate((l) => T.rtTopGround(32, 8, l), last);
          assert.ok(said && said !== 'same', `${appearance}: said`);
          return said;
        };
        const light = await look('light', null);
        assert.equal(await page.evaluate((l) => T.rtTopGround(32, 8, l), light.key), 'same', 'nothing changed: not said again');
        const dark = await look('dark', light.key);
        const sum = (c: number[]) => c.reduce((a, b) => a + b, 0);
        assert.ok(sum(dark.colors) < sum(light.colors) / 2, `the strip dark as the window's own ground: ${dark.colors.slice(0, 3)} after ${light.colors.slice(0, 3)}`);
      });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
