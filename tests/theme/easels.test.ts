// The real themed runtime and the app's message boundary. The persistence and revision contract runs in margin-core.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, GLASS, NEO, PIXEL, MATERIAL } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;
const themes = [['arcadia', ARCADIA], ['liquid-glass', GLASS], ['neubrutalism', NEO], ['pixel', PIXEL], ['material', MATERIAL]] as const;
const script = harnessScript();
const pageScript = buildSync({ entryPoints: ['extension/shared/boosts.ts'], bundle: true, write: false, format: 'iife', globalName: 'Styles' }).outputFiles[0].text;

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Easels, folder icons and preview destinations in ${name}`, { skip: absent(engine) }, async t => {
    const browser = await engine.launch({ headless: true });
    try {
      await t.test('a Boost changes its site only and releases it with the author styles intact', async () => {
        const page = await browser.newPage();
        await page.setContent('<!doctype html><img alt="sample"><p>Text</p>');
        await page.addScriptTag({ content: pageScript });
        const result = await page.evaluate(() => {
          const api = (window as any).Styles;
          const sheet = new CSSStyleSheet();
          sheet.replaceSync('p { color: rgb(30, 20, 10) }');
          document.adoptedStyleSheets = [sheet];
          const apply = api.pageBoost(document, 'https://news.example.org/article');
          const rule = { ...api.initialBoost('news.example.org'), font: 'Serif', tone: 'Mono', hideImages: true };
          apply([JSON.stringify({ ...rule, site: 'example.org' })]);
          const subdomain = document.adoptedStyleSheets.length;
          apply([JSON.stringify(rule)]);
          const visibility = getComputedStyle(document.images[0]).visibility;
          const filter = getComputedStyle(document.documentElement).filter;
          apply([JSON.stringify({ ...rule, enabled: false })]);
          const reset = getComputedStyle(document.images[0]).visibility;
          apply([JSON.stringify(rule)]);
          apply(undefined);
          return { subdomain, visibility, filter, reset, restored: document.adoptedStyleSheets.length === 1 && document.adoptedStyleSheets[0] === sheet };
        });
        assert.deepEqual(result, { subdomain: 1, visibility: 'hidden', filter: 'grayscale(1)', reset: 'visible', restored: true });
        await page.close();
      });
      for (const [id, dir] of themesInScope(themes)) await t.test(id, async () => {
        const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
        page.setDefaultTimeout(5000);
        const errors: string[] = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/*', route => route.abort());
        await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const result = await page.evaluate(({ pkg, id }) => T.loadBuiltin(pkg, id), { pkg: themeForPage(dir), id });
        assert.ok(result.ok);
        await page.evaluate(() => {
          // Expose the normally closed panel only inside this test page for Playwright locators.
          const attach = Element.prototype.attachShadow;
          Element.prototype.attachShadow = function (opts) {
            return attach.call(this, this.matches('[data-easels],[data-boosts]') ? { mode: 'open' } : opts);
          };
          T.mountRuntime({ width: 1100, height: 760, mode: 'fullscreen', container: 'document', appWindow: true, hosted: true, platform: { browser: 'safari', os: 'mac', features: { newSplit: true } } });
          const rt = (window as any).__rt as HarnessRt;
          const send = rt.host.send.bind(rt.host);
          let value: any = null;
          rt.host.send = async (type: string, payload: any) => {
            if (type === 'easel.picture') {
              const canvas = document.createElement('canvas');
              canvas.getContext('2d')!.fillRect(20, 20, 95, 64);
              return canvas.toDataURL();
            }
            if (type === 'easel.export') {
              (window as any)[payload.format] = payload.content;
              return true;
            }
            if (type === 'updateSettings') {
              rt.mock.state = { ...rt.mock.state, settings: { ...rt.mock.state.settings, ...payload.patch } };
              rt.host.setState(rt.mock.state);
            }
            if (type === 'easel.save') {
              if (payload.title === 'Busy') return { error: 'conflict' };
              value = { ...payload, revision: payload.revision + 1, updated: Date.now() };
              return { revision: value.revision };
            }
            if (type === 'easel.read') return value;
            if (type === 'easel.list') return value ? [{...value, count: value.cards.length}] : [];
            if (type === 'easel.delete') { value = null; return { revision: payload.revision + 1 }; }
            return send(type, payload);
          };
        });
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const openBoost = async () => {
          await page.evaluate(() => T.rtDispatch('menu.open', 'add'));
          await page.locator('m-menu button').filter({ hasText: 'Boost' }).first().click();
        };
        const boost = page.locator('[data-boosts]');
        await openBoost();
        await boost.getByLabel('Color').selectOption('Warm');
        await boost.getByLabel('Typeface').selectOption('Serif');
        await boost.getByLabel('Reduce motion').check();
        await boost.getByText('Save Boost').click();
        await boost.waitFor({ state: 'detached' });
        await openBoost();
        assert.equal(await boost.getByLabel('Color').inputValue(), 'Warm');
        assert.equal(await boost.getByLabel('Typeface').inputValue(), 'Serif');
        assert.ok(await boost.getByLabel('Reduce motion').isChecked());
        await boost.getByText('Remove').click();
        await boost.getByText('Remove Boost?').click();
        await boost.waitFor({ state: 'detached' });
        assert.deepEqual(await page.evaluate(() => (window as any).__rt.mock.state.settings.siteBoosts), []);
        await page.locator('.folder[aria-expanded], .folder-head[aria-expanded]').first().click({ button: 'right' });
        await page.locator('m-menu button').filter({ hasText: 'Change Icon' }).first().click();
        await page.locator('m-menu button').filter({ hasText: 'Ideas' }).first().click();
        assert.deepEqual(await page.evaluate(() => T.rtSent().find(([type]) => type === 'setFolderIcon')),
          ['setFolderIcon', { folderId: 'personal-f0', emoji: '💡' }]);
        await page.evaluate(() => {
          const rt = (window as any).__rt as HarnessRt;
          rt.mock.state = { ...rt.mock.state, folders: rt.mock.state.folders.map(f => ({ ...f, emoji: '💡' })) };
          rt.host.setState(rt.mock.state);
        });
        assert.equal(await page.locator('.folder-mark').first().textContent(), '💡');
        await page.evaluate(() => T.rtDispatch('menu.open', 'add'));
        await page.locator('m-menu button').filter({ hasText: 'New Easel' }).first().click();
        const panel = page.locator('[data-easels]');
        const click = (label: string) => panel.getByRole('button', { name: label, exact: true }).click();
        await panel.getByLabel('Easel name').fill('Field notes');
        await click('Note');
        await panel.getByLabel('Note text').fill('First thought — <script>alert(1)</script>');
        await click('Draw');
        await page.mouse.move(240, 230);
        await page.mouse.down();
        await page.mouse.move(440, 300, { steps: 8 });
        await page.mouse.up();
        await click('Undo');
        assert.equal(await panel.locator('.stroke').count(), 0);
        await click('Redo');
        assert.equal(await panel.locator('.stroke').count(), 1);
        for (const tool of ['Arrow', 'Rectangle', 'Oval']) {
          await click(tool);
          await page.mouse.move(220, 350);
          await page.mouse.down();
          await page.mouse.move(310, 430, { steps: 4 });
          await page.mouse.up();
        }
        assert.equal(await panel.locator('.stroke').count(), 4);
        await click('Image');
        await panel.getByAltText('Easel image').waitFor();
        assert.match(await panel.getByAltText('Easel image').getAttribute('src') ?? '', /^data:image\/jpeg;base64,/);
        await click('Link');
        const field = panel.getByLabel('Link address');
        await field.fill('javascript:alert(1)');
        assert.equal(await panel.getByLabel('Preview link').isDisabled(), true);
        await field.fill('https://example.org/notes');
        for (const format of ['html', 'png']) {
          await panel.getByLabel('Export Easel').selectOption(format);
          await page.waitForFunction(key => !!(window as any)[key], format);
        }
        const html = await page.evaluate(() => (window as any).html);
        assert.match(html, /href="https:\/\/example.org\/notes"/);
        assert.match(html, /First thought — &lt;script&gt;/);
        assert.doesNotMatch(html, /<script>/);
        assert.ok(await page.evaluate(() => (window as any).png.startsWith('iVBORw0KGgo')));
        await click('Done');
        await panel.waitFor({ state: 'detached' });
        await page.evaluate(() => T.rtDispatch('easel.open'));
        await click('Field notes');
        assert.equal(await panel.getByLabel('Note text').inputValue(), 'First thought — <script>alert(1)</script>');
        assert.equal(await panel.locator('.stroke').count(), 4);
        await panel.getByAltText('Easel image').waitFor();
        await click('Preview link');
        await page.locator('.preview-more').click();
        await page.locator('m-menu button').filter({ hasText: 'Work' }).first().click();
        assert.ok(await page.evaluate(() => T.rtPerformedFull().some(([name, arg]) => name === 'peek.expand' && arg.spaceId === 'work')));
        await page.evaluate(() => T.rtDispatch('easel.open'));
        await click('Field notes');
        await click('Preview link');
        await page.locator('.preview-more').click();
        await page.locator('m-menu button').filter({ hasText: 'Open in Split View' }).first().click();
        assert.ok(await page.evaluate(() => T.rtSent().some(([name]) => name === 'peek.split')));
        await page.evaluate(() => T.rtDispatch('preview.close'));
        await page.evaluate(() => T.rtDispatch('easel.open'));
        await click('Field notes');
        await click('Delete');
        await click('Delete Easel?');
        await panel.getByText('Create an Easel', { exact: false }).waitFor();
        await click('New Easel');
        await panel.getByLabel('Easel name').fill('Busy');
        await click('Done');
        await panel.getByText('Changed in another window').waitFor();
        assert.equal(await panel.getByLabel('Save a Copy').isVisible(), true);
        await click('Discard');
        await click('Discard unsaved edits?');
        await panel.waitFor({ state: 'detached' });
        await page.evaluate(() => T.rtDispatch('folder.easel', 'personal-f0'));
        await panel.getByLabel('Link address').first().waitFor();
        assert.ok((await panel.getByLabel('Link address').count()) > 1);
        await click('Done');
        await panel.waitFor({ state: 'detached' });
        const url = await page.evaluate(() => {
          const tab = (window as any).__rt.runtime.vm.tab;
          T.rtDispatch('tab.markdown', tab.id);
          T.rtDispatch('tab.easel', tab.id);
          return new URL(tab.url).href;
        });
        assert.equal(await panel.getByLabel('Link address').inputValue(), url);
        assert.ok(await page.evaluate(() => T.rtPerformedFull().some(([name, arg]) => name === 'copyUrl' && arg.url.startsWith('['))));
        await click('Done');
        assert.deepEqual(errors, []);
        await page.close();
      });
    } finally { await browser.close(); }
  });
}
