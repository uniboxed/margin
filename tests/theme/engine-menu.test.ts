// A right-click in Margin.app's own window, in Playwright's WebKit and Chromium (headless), on the app's real page
// (app/shared/host/overlay.ts): the engine's own menu (Reload, AutoFill) comes up nowhere but over a field and selected
// words (ui/own-menus.ts). `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Locator } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { mountOverlay } from './overlay-fixture.ts';
import { scaled } from '../support/wait.ts';

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`no menu of the engine's over Margin's own window, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 700 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(scaled(4000));
      await mountOverlay(page);
      await page.evaluate(() => {
        // (After every listener of the page's: whether the engine is still to open its own.)
        addEventListener('contextmenu', (e) => { (window as any).engines = !e.defaultPrevented; });
      });
      const engines = async (at: Locator, position?: { x: number, y: number }) => {
        await page.evaluate(() => { (window as any).engines = null; });
        await at.click({ button: 'right', position, force: true });
        return page.evaluate(() => (window as any).engines as boolean | null);
      };
      await t.test('over New Tab, over an empty place and over a tab (its own menu): never', async () => {
        assert.equal(await engines(page.locator('.new-tab-row').first()), false, 'New Tab');
        assert.equal(await engines(page.locator('.margin-sidebar'), { x: 3, y: 600 }), false, 'the empty part');
        assert.notEqual(await engines(page.locator('a.tab').first()), true, 'a tab');
        await page.keyboard.press('Escape');
      });
      await t.test('the command bar: in its field, not on its rows beside it', async () => {
        await page.evaluate(() => (window as any).send('command', { name: 'palette' }));
        const field = page.locator('[m-input="palette"]');
        await field.waitFor();
        assert.equal(await engines(field), true, 'the field');
        const row = page.locator('a.result').first();
        await row.waitFor();
        assert.equal(await engines(row), false, 'a row');
      });
    } finally { await browser.close(); }
  });
}
