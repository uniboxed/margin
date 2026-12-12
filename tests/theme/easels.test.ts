// The real themed runtime and the app's message boundary. The persistence and revision contract runs in margin-core.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, GLASS, NEO, PIXEL, MATERIAL } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;
const themes = [['arcadia', ARCADIA], ['liquid-glass', GLASS], ['neubrutalism', NEO], ['pixel', PIXEL], ['material', MATERIAL]] as const;
const script = harnessScript();

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Easels, folder icons and preview destinations in ${name}`, { skip: absent(engine) }, async t => {
    const browser = await engine.launch({ headless: true });
    try {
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
            return attach.call(this, this.hasAttribute('data-easels') ? { mode: 'open' } : opts);
          };
          T.mountRuntime({ width: 1100, height: 760, mode: 'fullscreen', container: 'document', appWindow: true, hosted: true });
          const rt = (window as any).__rt as HarnessRt;
          const send = rt.host.send.bind(rt.host);
          let value: any = null;
          rt.host.send = async (type: string, payload: any) => {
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
        await panel.getByLabel('Note text').fill('First thought');
        await click('Draw');
        await page.mouse.move(240, 230);
        await page.mouse.down();
        await page.mouse.move(440, 300, { steps: 8 });
        await page.mouse.up();
        await click('Undo');
        assert.equal(await panel.locator('.stroke').count(), 0);
        await click('Redo');
        assert.equal(await panel.locator('.stroke').count(), 1);
        await click('Link');
        const field = panel.getByLabel('Link address');
        await field.fill('javascript:alert(1)');
        assert.equal(await panel.getByLabel('Preview link').isDisabled(), true);
        await field.fill('https://example.org/notes');
        await click('Done');
        await panel.waitFor({ state: 'detached' });
        await page.evaluate(() => T.rtDispatch('easel.open'));
        await click('Field notes');
        assert.equal(await panel.getByLabel('Note text').inputValue(), 'First thought');
        assert.equal(await panel.locator('.stroke').count(), 1);
        await click('Preview link');
        await page.locator('.preview-more').click();
        await page.locator('m-menu button').filter({ hasText: 'Work' }).first().click();
        assert.ok(await page.evaluate(() => T.rtPerformedFull().some(([name, arg]) => name === 'peek.expand' && arg.spaceId === 'work')));
        await page.evaluate(() => T.rtDispatch('easel.open'));
        await click('Field notes');
        await click('Delete');
        await click('Delete Easel?');
        await panel.getByText('Create an Easel', { exact: false }).waitFor();
        await click('Done');
        await page.evaluate(() => T.rtDispatch('easel.new'));
        await panel.getByLabel('Easel name').fill('Busy');
        await click('Done');
        await panel.getByText('Changed in another window').waitFor();
        assert.equal(await panel.getByLabel('Save a Copy').isVisible(), true);
        await click('Discard');
        await click('Discard unsaved edits?');
        await panel.waitFor({ state: 'detached' });
        assert.deepEqual(errors, []);
        await page.close();
      });
    } finally { await browser.close(); }
  });
}
