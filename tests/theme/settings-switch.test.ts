// Exercise the app's real message receiver, theme loader, renderer and Settings
// controls. Hold the end of the slide explicitly so the test needs no timing
// threshold, even on a busy runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { home, work, mountOverlay, stored } from './overlay-fixture.ts';

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Settings keeps the selected browser’s steps through a change of theme, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
      await mountOverlay(page);
      const state = stored(true);
      Object.assign(state.settings, { browserSetup: { chosen: 'safari', browsers: [
        { id: 'safari', name: 'Safari', installed: true },
        { id: 'chrome', name: 'Google Chrome', short: 'Chrome', installed: true, extension: 'off', hostFile: 'ok', way: 'folder' },
      ] } });
      await page.evaluate(({ state, theme }) => {
        const w = window as any;
        w.send('state', { state });
        w.send('theme', { theme });
        w.send('marginPage', { page: 'settings' });
        w.send('pageHosted', { on: false });
        w.send('hostedFrame', { rect: null });
        w.send('pageState', { state: 'empty' });
      }, { state, theme: work });
      const form = page.locator('.settings-page');
      await form.locator('.settings-category[data-category="browsing"]').click({ timeout: 5000 });
      await form.getByRole('button', { name: /Set Up.*Chrome/ }).click({ timeout: 5000 });
      assert.match((await form.textContent())!, /Open Both/);
      await page.evaluate((theme) => (window as any).send('theme', { theme }), home);
      await page.waitForFunction((id) => (window as any).marginApp.stats().themeDrawn === id, home.id, { timeout: 5000 });
      assert.match((await form.textContent())!, /Open Both/);
      assert.equal(await form.locator('select').first().inputValue(), 'safari');
    } finally { await browser.close(); }
  });

  test(`Settings from a hosted site during a theme change, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 480 } });
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await mountOverlay(page);
      const bar = page.getByRole('toolbar', { name: 'Page toolbar' });
      const appearance = () => bar.evaluate(el => {
        const address = el.querySelector('.m-tool-url')!;
        const style = getComputedStyle(el);
        return {
          address: address.textContent, face: getComputedStyle(address).fontFamily, corner: getComputedStyle(address).borderTopLeftRadius,
          height: el.getBoundingClientRect().height, color: style.color, background: style.backgroundColor,
          buttons: [...el.querySelectorAll('button')].map(b => b.getAttribute('aria-label')),
        };
      }, undefined, { timeout: 2000 });
      await page.evaluate(() => (window as any).send('toolbarTint', { tabId: 13, url: 'https://docs.example/x', color: '#182030' }));
      const website = await appearance();
      assert.equal(website.address, 'docs.example');
      assert.equal(website.background, 'rgb(24, 32, 48)');
      assert.ok(website.buttons.includes('personal') && !website.buttons.includes('office'));
      const destination = stored(true);
      Object.assign(destination.settings, { instantHighlights: true, frameWhenHidden: true });
      Object.assign(destination.spaces[0], { browser: 'chrome' }); // Sites that stay open applies to a browser with a window per page.
      const begin = (late: boolean) => page.evaluate(({ state, theme, late }) => {
        const w = window as any;
        w.marginApp.setMotion(false);
        w.sidebar = document.querySelector('m-launcher')!.parentElement!;
        w.sidebar.classList.add('m-settling');
        w.marginApp.devDispatch('space.switch', 'work');
        const select = () => { w.send('state', { state }); w.send('theme', { theme }); };
        if (!late) select();
        w.send('marginPage', { page: 'settings' });
        // (As Margin.app says them, one change in one message; and one by one.)
        const parts = [{ type: 'pageHosted', on: false }, { type: 'hostedFrame', rect: null }, { type: 'pageSlides', on: true }, { type: 'pageState', state: 'empty' }];
        if (late) for (const { type, ...rest } of parts) w.send(type, rest); else w.send('together', { parts });
        if (late) {
          if (document.querySelector('.settings-page')) throw new Error('Settings appeared with the outgoing theme');
          if (document.querySelector('m-page-toolbar:not([inert])')) throw new Error('Old controls stayed active while awaiting the package');
          select();
        }
      }, { state: destination, theme: work, late });
      const finish = async () => {
        await page.evaluate(() => (window as any).sidebar.classList.remove('m-settling'));
        await page.waitForFunction(() => !(window as any).marginApp.stats().swapsPending);
      };
      const form = page.locator('.pixel .settings-page');
      await begin(false);
      await form.waitFor({ timeout: 3000 });
      assert.ok(await form.evaluate(el => !!el.closest('[m-instant-highlights]')), 'staged form follows the preference');
      assert.ok(await bar.evaluate(el => !!el.closest('[m-instant-highlights]')), 'staged toolbar follows the preference');
      const settings = await appearance();
      assert.equal(settings.address, 'Settings');
      assert.match(settings.face, /Ark Pixel/, 'the toolbar in the next space\'s theme');
      assert.notEqual(website.face, settings.face);
      assert.equal(settings.corner, '0px');
      assert.equal(settings.height, 32);
      assert.match(await form.textContent() ?? '', /8-Bit, in this space\./);
      assert.equal(await page.evaluate(() => (window as any).marginApp.stats().themeAfterSwipe), work.id);
      // A real edit during the slide belongs to the target, even if its
      // theme and website are superseded before the sidebar lands.
      await form.locator('.settings-category[data-category="appearance"]').click({ timeout: 3000 });
      await form.getByLabel('Frame around the page').uncheck({ timeout: 2000 });
      assert.deepEqual(await page.evaluate(() => (window as any).requests.filter((m: any) => m.type === 'updateSettings').splice(0).map((m: any) => m.payload.patch)),
        [{ frameWhenHidden: false }]);
      await page.evaluate(() => { (window as any).requests.length = 0; });
      await page.evaluate(({ state, theme }) => {
        const w = window as any;
        w.send('pageHosted', { on: true });
        w.send('marginPage', { page: null });
        w.send('pageState', { state: 'shown' });
        w.send('state', { state });
        w.send('theme', { theme });
      }, { state: stored(false), theme: home });
      assert.equal(await page.locator('.settings-page').count(), 0);
      await finish();
      assert.equal(await page.evaluate(() => (window as any).marginApp.stats().themeDrawn), home.id);
      assert.deepEqual(await appearance(), website, 'reversing the switch restores the original toolbar');

      await begin(true);
      await form.waitFor({ timeout: 3000 });
      await form.locator('[data-category="tabs"].settings-category').click({ timeout: 2000 });
      await form.locator('.settings-pane[data-category="tabs"]').waitFor({ timeout: 2000 });
      await form.evaluate(el => {
        const w = window as any;
        w.form = el;
        w.focused = el.querySelector('textarea');
        w.focused.focus();
        w.focused.value = 'draft.example';
        w.focused.setSelectionRange(2, 6);
        el.querySelector('.settings-pane')!.scrollTop = 42;
        w.scrollYBefore = el.querySelector('.settings-pane')!.scrollTop;
      });
      await finish();
      assert.deepEqual(await appearance(), settings, 'landing must not restyle or resize the Settings toolbar');
      assert.deepEqual(await page.evaluate(() => {
        const w = window as any;
        const pane = document.querySelector('.settings-pane')!;
        return {
          same: w.form === document.querySelector('.settings-page'), category: pane.getAttribute('data-category'),
          focused: document.activeElement === w.focused, scroll: w.scrollYBefore > 0 && pane.scrollTop === w.scrollYBefore,
          draft: w.focused.value, selection: [w.focused.selectionStart, w.focused.selectionEnd],
          count: document.querySelectorAll('.settings-page').length, theme: w.marginApp.stats().themeDrawn,
        };
      }), { same: true, category: 'tabs', draft: 'draft.example', selection: [2, 6], focused: true, scroll: true, count: 1, theme: work.id });
      await form.locator('textarea').fill('test.example');
      await form.locator('textarea').blur();
      assert.deepEqual(await page.evaluate(() => (window as any).requests.filter((m: any) => m.type === 'updateSettings').map((m: any) => m.payload.patch)),
        [{ neverSleepSites: ['test.example'] }], 'only the new listener saves the field, once');

      // The return to a hosted site can wait longer than the slide. Hold the
      // sidebar in its old theme and compare the live controls across handoff.
      await page.evaluate(({ state, theme }) => {
        const w = window as any;
        w.sidebar = document.querySelector('m-launcher')!.parentElement!;
        w.sidebar.classList.add('m-settling');
        w.marginApp.devDispatch('space.switch', 'home');
        w.send('state', { state });
        w.send('theme', { theme });
        w.send('pageHosted', { on: true });
        w.send('marginPage', { page: null });
        w.send('pageState', { state: 'shown' });
        w.send('hostedFrame', { rect: [260, 40, 1012, 632] });
      }, { state: stored(false), theme: home });
      await bar.locator('.m-tool-url').filter({ hasText: 'docs.example' }).waitFor({ timeout: 2000 });
      assert.equal(await page.evaluate(() => (window as any).marginApp.stats().themeDrawn), work.id);
      assert.deepEqual(await appearance(), website, 'use the destination layout, profile and cached tint during the slide');
      await page.evaluate(() => {
        const w = window as any;
        w.send('toolbarTint', { tabId: 13, url: 'https://docs.example/x', color: '#103060' });
        w.send('toolbarTint', { tabId: 21, url: 'https://work.example/', color: '#ffffff' });
      });
      const updated = await appearance();
      assert.equal(updated.background, 'rgb(16, 48, 96)', 'a late tint follows only the current website');
      assert.notEqual(updated.color, website.color, 'foreground contrast follows the new tint');
      await bar.getByRole('button', { name: 'personal' }).click({ timeout: 2000 });
      assert.deepEqual(await page.evaluate(() => (window as any).requests.filter((m: any) => m.type === 'pageTool')
        .map(({ payload: { action, id, tabId, url } }: any) => ({ action, id, tabId, url }))),
        [{ action: 'extension', id: 'personal', tabId: 13, url: 'https://docs.example/x' }]);
      await finish();
      assert.deepEqual(await appearance(), updated);
      assert.equal(await bar.count(), 1);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
