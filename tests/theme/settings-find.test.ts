import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';
import { eventually } from '../support/wait.ts';

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test('the one Settings search keeps the keyboard as it moves, and a result is a real control', { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    const stage = await Stage.open(browser, 'arcadia', 'dark'), { page } = stage;
    page.setDefaultTimeout(4000);
    try {
      await stage.mount({ library: { full: true }, over: 'own', features: { appSearch: true }, ui: { settingsPage: true } });
      const search = page.locator('[m-input="settings-search"]');
      assert.equal(await search.evaluate(el => el.matches(':focus') && !!el.closest('.settings-pane')), true);
      await search.pressSequentially('where did my tab go');
      assert.equal(await search.inputValue(), 'where did my tab go');
      assert.ok(await search.evaluate(el => el.matches(':focus') && !!el.closest('.settings-nav')));
      await page.keyboard.press('Enter');
      const close = page.getByRole('combobox', { name: 'Close unused tabs' });
      assert.ok(await close.evaluate(el => el.matches(':focus')));
      await close.selectOption('168');
      await page.getByRole('button', { name: 'Tabs', exact: true }).click();
      assert.equal(await search.inputValue(), '');
      assert.ok(await close.evaluate(el => el.matches(':focus')));
      await page.keyboard.press('Meta+f');
      await page.keyboard.type('hstory');
      await eventually(async () => assert.ok(await page.getByText('Keep history', { exact: true }).isVisible()));
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.settings-pane').getAttribute('data-category'), 'tabs');
      await stage.mount({ library: { full: true }, over: 'own', size: [750, 720], features: { appSearch: true, ask: true, openAtSignIn: true }, ui: { settingsPage: true } });
      for (const id of ['appearance', 'tabs', 'browsing', 'keyboard', 'apps', 'brief']) {
        const section = page.locator('.settings-category[data-category="' + id + '"]');
        await section.focus();
        await page.keyboard.press('Enter');
        const pane = page.locator('.settings-pane[data-category="' + id + '"]');
        assert.ok(await pane.evaluate(el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 1), id);
      }
      assert.deepEqual(stage.errors, []);
    } finally { await stage.close(); await browser.close(); }
  });
}
