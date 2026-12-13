import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import { menuGlyphs, toolGlyphs } from '../../app/shared/ui/compact-glyphs.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const script = harnessScript();
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('compact controls, menu artwork and Library motion in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1060, height: 780 }, reducedMotion: 'no-preference' });
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      assert.ok((await page.evaluate(pkg => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA))).ok);
      await page.evaluate(() => T.mountRuntime({
        width: 1060, height: 780, container: 'document', hosted: true, appWindow: true, mode: 'fullscreen',
        platform: { browser: 'safari', os: 'mac', app: true, features: { newSplit: true } }, settings: { pageToolbar: true },
      }));
      const player = page.locator('.mini-player .mini-card').first();
      await player.waitFor();
      const skips = player.locator('[aria-label="Previous track"], [aria-label="Next track"]');
      assert.equal(await skips.count(), 2);
      assert.deepEqual(await skips.evaluateAll(buttons => buttons.map(b => b.matches(':disabled'))), [true, true],
        'a background tab without track controls reserves their space without offering a command');
      const controls = page.locator('m-page-toolbar [data-tool=controls]');
      assert.equal(await controls.locator('path').getAttribute('d'), toolGlyphs.controls.d);
      await controls.click();
      const gear = page.locator('.site-setting[data-tool=permissions] path').first();
      assert.equal(await gear.getAttribute('d'), toolGlyphs.permissions.d);
      assert.ok(await gear.evaluate(p => getComputedStyle(p).fill === getComputedStyle(p).color));
      await page.keyboard.press('Escape');
      await page.locator('.bar-button.add').click();
      const paths = await page.locator('m-menu .menu-item .menu-icon svg path').evaluateAll(list => list.map(p => p.getAttribute('d')));
      assert.deepEqual(paths, [menuGlyphs.space, menuGlyphs.folder, menuGlyphs.easel, menuGlyphs.boost, menuGlyphs.split, menuGlyphs.tab].map(g => g.d));
      await page.keyboard.press('Escape');

      await page.evaluate(() => T.rtSetUi({ palette: { query: 'example.org', open: true, selected: 0 } }));
      assert.ok(await page.locator('.palette .web-glyph svg').first().isVisible());
      await page.keyboard.press('Escape');
      await page.locator('.bar-button.archive').click();
      const rail = page.locator('.lib-rail');
      await rail.waitFor();
      const icons = await rail.locator('.lib-section').evaluateAll(list => list.map(el => el.querySelectorAll('svg').length));
      assert.deepEqual(icons, [1, 1, 1, 1, 1, 1, 1], 'no hidden copies in another section');
      const board = rail.locator('[data-icon=easels]');
      await board.hover();
      assert.equal(await board.evaluate(el => getComputedStyle(el).getPropertyValue('--sel').trim()), '0');
      // Step the shared selection clock without relying on runner frame rate.
      const sample = (phase: number) => board.evaluate(async (el, value) => {
        el.style.setProperty('--sel', String(value));
        await new Promise(requestAnimationFrame);
        const transform = (selector: string) => {
          const m = getComputedStyle(el.querySelector(selector)!).transform;
          return m === 'none' ? new DOMMatrix() : new DOMMatrix(m);
        };
        return [transform('.easels').b, transform('.sketch').a];
      }, phase);
      const [tip, scale] = await sample(10 / 34);
      assert.ok(tip > .09 && tip < .12 && scale > .76 && scale < .8);
      assert.ok((await sample(.5))[0] < -.05);
      assert.deepEqual(await sample(1), [0, 1]);
      const branch = rail.locator('[data-icon=routing] .branch');
      await rail.locator('[data-icon=routing]').evaluate(el => {
        el.style.setProperty('--sel', '.36');
        return new Promise(requestAnimationFrame);
      });
      assert.ok(await branch.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).b < -.35));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.deepEqual(await sample(10 / 34), [0, 1]);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
