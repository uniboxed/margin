// Check feedback on the actual row in both engines. A timer-based assertion
// would miss a fade that finished while the test process was waiting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { ARCADIA, GLASS, MATERIAL, NEO, PIXEL, harnessScript, themeForPage, themesInScope } from './package.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;
const themes = [['arcadia', ARCADIA], ['liquid-glass', GLASS], ['material', MATERIAL], ['neubrutalism', NEO], ['pixel', PIXEL]] as const;
const script = harnessScript();
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`sidebar input in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><body></body>');
      await page.addScriptTag({ content: script });
      for (const [id, dir] of themesInScope(themes)) await t.test(`${id} paints the row fill without a delayed transition`, async () => {
        const loaded = await page.evaluate(([pkg, id]) => T.loadBuiltin(pkg, id), [themeForPage(dir), id] as const);
        assert.ok(loaded.ok);
        await page.evaluate(() => T.mountRuntime({ container: 'document', mode: 'inpage' }));
        try {
          const selector = '.tabs .tab:not(.on,.active,.behind,.pin)';
          const row = page.locator(selector).first();
          const fill = () => row.evaluate((el) => getComputedStyle(el).backgroundColor);
          const instant = () => row.evaluate((el) => {
            const s = getComputedStyle(el);
            const durations = s.transitionDuration.split(',').map(parseFloat);
            return s.transitionProperty.split(',').every((key, i) =>
              !['all', 'background', 'background-color'].includes(key.trim()) || durations[i % durations.length] === 0);
          });
          await page.mouse.move(1000, 500);
          const plain = await fill();
          assert.ok(await instant(), 'leaving a row clears the fill at once');
          await row.hover({ timeout: 4000 });
          assert.ok(await instant(), 'entering a row lights it at once');
          assert.notEqual(await fill(), plain);
          await page.mouse.move(1000, 500);
          assert.equal(await fill(), plain);
        } finally { await page.evaluate(() => T.unmountRuntime()); }
      });
      await t.test('a user theme keeps nested panes intact and the copies inert', async () => {
        const pkg = themeForPage(ARCADIA);
        pkg.manifest = JSON.stringify({ ...JSON.parse(pkg.manifest), id: 'nested-swipe', name: 'Nested swipe' });
        pkg.html = '<main><m-page></m-page><aside m-swipe="spaces"><div class="swipes"><div class="swipes"><button m-action="tab.new">{{space.name}}</button></div></div></aside></main>';
        pkg.css = 'aside { width: 240px; --m-swipe-feel: dia; } .swipes { height: 40px; }';
        const loaded = await page.evaluate((p) => T.loadPackage(p), pkg);
        assert.ok(loaded.ok, JSON.stringify(loaded.errors));
        const touch = await page.evaluate(() => {
          const at = performance.now();
          T.mountRuntime({ container: 'document', mode: 'inpage' });
          return at;
        });
        try {
          // A touch queued while the theme mounted reaches the fresh tracker
          // with its original timestamp. Its first move must start a gesture.
          await page.evaluate(async (at) => {
            document.dispatchEvent(new CustomEvent('m-wheel-phase', { detail: { phase: 'began', at } }));
            await T.rtTrackpadRun('aside button', [20, 20, 20]);
          }, touch);
          // Moves are drawn on the next animation frame, independently of the wheel timer.
          await page.waitForSelector('aside > .m-swipe-ghost', { state: 'attached', timeout: 2000 });
          const copies = await page.evaluate(() => [...document.querySelectorAll('aside > .m-swipe-ghost')].map((el) =>
            [el.textContent, el.hasAttribute('inert'), el.getAttribute('aria-hidden')]));
          assert.deepEqual(copies, [['Work', true, 'true'], ['Work', true, 'true']]);
          assert.equal(await page.locator('aside > .swipes:not(.m-swipe-ghost) button').textContent(), 'Personal');
        } finally { await page.evaluate(() => T.unmountRuntime()); }
      });
    } finally { await browser.close(); }
  });
}
