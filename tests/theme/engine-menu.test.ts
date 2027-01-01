// A right-click in Margin.app's own window, in Playwright's WebKit and Chromium (headless), on the app's real page
// (app/shared/host/overlay.ts): the engine's own menu (Reload, AutoFill) comes up nowhere but over a field and selected
// words (ui/own-menus.ts). `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Locator } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { mountOverlay } from './overlay-fixture.ts';
import { scaled } from '../support/wait.ts';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';

const menus = buildSync({
  stdin: { contents: `import { ownMenusOnly } from './own-menus.ts'; globalThis.ownMenusOnly = ownMenusOnly;`, resolveDir: fileURLToPath(new URL('../../app/shared/ui/', import.meta.url)), sourcefile: 'entry.ts', loader: 'ts' },
  bundle: true, format: 'iife', write: false,
}).outputFiles[0].text;

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`no menu of the engine's over Margin's own window, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 700 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(scaled(4000));
      await mountOverlay(page);
      await page.evaluate(() => {
        addEventListener('contextmenu', (e) => { (window as any).pressed = e; }, true);
      });
      // (Read once every listener of the page's had it, also one that keeps it to itself: whether the engine is still to open its own.)
      const engines = async (at: Locator, position?: { x: number, y: number }) => {
        await page.evaluate(() => { (window as any).pressed = null; });
        await at.click({ button: 'right', position, force: true });
        return page.evaluate(() => { const e = (window as any).pressed as Event | null; return e && !e.defaultPrevented; });
      };
      await t.test('over New Tab, over an empty place (the space’s menu) and over a tab (its own): never', async () => {
        assert.equal(await engines(page.locator('.new-tab-row').first()), false, 'New Tab');
        assert.equal(await engines(page.locator('.margin-sidebar'), { x: 3, y: 600 }), false, 'the empty part');
        await page.keyboard.press('Escape');
        assert.equal(await engines(page.locator('a.tab').first()), false, 'a tab');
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

  // (A theme's page in the store, whose words can be selected and copied: WebKit says nothing of a selection in a closed root.)
  test(`in a closed panel: the engine's menu over words that are selected, over nothing else, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.setContent('<div id="host"></div>');
      await page.addScriptTag({ content: menus });
      await page.evaluate(() => {
        const host = document.getElementById('host')!, root = host.attachShadow({ mode: 'closed' });
        root.innerHTML = '<style>p{font:20px sans-serif;margin:0;height:40px;-webkit-user-select:none;user-select:none}.words{-webkit-user-select:text;user-select:text}</style><p class="words">Readable</p><p>Label</p><input>';
        (window as any).ownMenusOnly(document);
        (window as any).ownMenusOnly(root);
        addEventListener('contextmenu', (e) => { (window as any).engines = !e.defaultPrevented; });
      });
      const box = (await page.locator('#host').boundingBox())!;
      const engines = async (y: number) => { await page.mouse.click(box.x + 20, box.y + y, { button: 'right' }); return page.evaluate(() => (window as any).engines as boolean); };
      await page.mouse.dblclick(box.x + 20, box.y + 14);
      assert.equal(await engines(14), true, 'selected words');
      assert.equal(await engines(54), false, 'a label');
      assert.equal(await engines(92), true, 'a field');
    } finally { await browser.close(); }
  });
}
