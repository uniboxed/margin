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

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test('the front page\'s search field starts where the theme\'s settings do, in a wide window', { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      // (Pages at the left, centered, cut into cards and with padding of their own.)
      await Promise.all(['crowd', 'shadcn', 'metro', 'aqua', 'dots', 'luna', 'plasma', 'omarchy', 'macintosh', 'arcadia'].map(async (theme) => {
        const stage = await Stage.open(browser, theme, 'light');
        try {
          await stage.mount({ library: { full: true }, over: 'own', size: [1710, 1000], features: { appSearch: true }, ui: { settingsPage: true } });
          const { field, column, right } = await stage.page.locator('.settings-front .settings-search').evaluate((el) => {
            const slot = el.closest('.settings-front')!.nextElementSibling!, setting = slot.querySelector('.setting')!.getBoundingClientRect();
            // (The card is the whole form where a theme draws one round it, as Aqua does; else a group of settings.)
            const form = slot.querySelector('.settings-form')!, drawn = getComputedStyle(form).boxShadow !== 'none' || getComputedStyle(form).borderRightWidth !== '0px';
            const card = (drawn ? form : slot.querySelector('.setting-group')!).getBoundingClientRect(), box = el.getBoundingClientRect();
            return { field: box.left, column: [card.left, setting.left, slot.querySelector('.setting .label')!.getBoundingClientRect().left], right: [box.right, card.right] };
          });
          const near = Math.min(...column.map((x) => Math.abs(x - field)));
          assert.ok(near <= 20 || theme === 'plasma' && right[0] < right[1] && field > column[0], `${theme}: the field at ${field}, its settings at ${column}`);
          assert.ok(right[0] <= right[1] + 1, `${theme}: ends at ${right[0]}, past its settings' ${right[1]}`);
          assert.deepEqual(stage.errors, []);
        } finally { await stage.close(); }
      }));
    } finally { await browser.close(); }
  });
}
