// Exercise the app's real message receiver, theme loader, renderer and Settings
// controls. Hold the end of the slide explicitly so the test needs no timing
// threshold, even on a busy runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { smallState, W } from '../ui/fixtures.ts';
import { toStorage } from '../../extension/shared/stored.ts';
import { CONDITIONS, themePackage } from '../../scripts/build.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';

const script = buildSync({
  entryPoints: ['app/shared/host/overlay.ts'], conditions: [CONDITIONS.safari],
  bundle: true, target: 'esnext', format: 'iife', write: false,
}).outputFiles[0].text;
const html = readFileSync(new URL('../../app/shared/host/overlay.html', import.meta.url), 'utf8').replace(/<script.*?<\/script>/g, '');
const home = themePackage(PACKAGE_THEMES[0]);
const work = themePackage('pixel');

function stored(local: boolean) {
  const s = smallState();
  Object.assign(s.settings, { pageToolbar: true, sidebarPinnedOpen: true });
  Object.assign(s.spaces[0], { theme: home.id });
  Object.assign(s.spaces[1], { theme: work.id });
  s.activeSpaceByWindow[W] = local ? 'work' : 'home';
  s.tabs[13].active = !local;
  Object.assign(s.tabs[21], { active: local, url: 'margin://settings', title: 'Settings' });
  return toStorage(s, ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], s.openTabsBy);
}

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Settings from a hosted site during a theme change, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 480 } });
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => route.abort());
      await page.setContent(html);
      await page.evaluate(({ state, theme, windowId }) => {
        const w = window as any;
        w.requests = [];
        w.send = (type: string, data: object) => w.marginApp.receive(JSON.stringify({ type, ...data }));
        w.webkit = { messageHandlers: { margin: { postMessage: async (m: any) => {
          if (m.op === 'hello') return {
            host: 'app-window', windowId, profile: 'P1', browser: 'safari', mode: 'fullscreen',
            platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, nestedTabs: true, sleepTabs: 'close' } },
            state, theme, windows: [{ windowId, state: 'fullscreen', focused: true }],
            pageHosted: true, pageState: 'shown', marginPage: null, hostedFrame: [260, 40, 1012, 632],
          };
          if (m.op === 'ready') w.ready = true;
          if (m.op === 'cover') return true;
          if (m.op === 'send') { w.requests.push(m); return JSON.stringify({ ok: true, result: {} }); }
          if (m.op === 'log' && m.level === 'error') throw new Error(m.text);
          return null;
        } } } };
      }, { state: stored(false), theme: home, windowId: W });
      await page.addScriptTag({ content: script });
      await page.waitForFunction(() => (window as any).ready);
      const begin = (late: boolean) => page.evaluate(({ state, theme, late }) => {
        const w = window as any;
        w.marginApp.setMotion(false);
        w.sidebar = document.querySelector('m-launcher')!.parentElement!;
        w.sidebar.classList.add('m-settling');
        w.marginApp.devDispatch('space.switch', 'work');
        const select = () => { w.send('state', { state }); w.send('theme', { theme }); };
        if (!late) select();
        w.send('marginPage', { page: 'settings' });
        w.send('pageHosted', { on: false });
        w.send('hostedFrame', { rect: null });
        w.send('pageState', { state: 'empty' });
        if (late) {
          if (document.querySelector('.settings-page')) throw new Error('Settings appeared with the outgoing theme');
          select();
        }
      }, { state: stored(true), theme: work, late });
      const finish = async () => {
        await page.evaluate(() => (window as any).sidebar.classList.remove('m-settling'));
        await page.waitForFunction(() => !(window as any).marginApp.stats().swapsPending);
      };
      const form = page.locator('.pixel .settings-page');
      await begin(false);
      await form.waitFor({ timeout: 3000 });
      assert.equal(await form.locator('select').first().inputValue(), work.id);
      assert.equal(await page.evaluate(() => (window as any).marginApp.stats().themeAfterSwipe), work.id);
      // A real edit during the slide belongs to the target, even if its
      // theme and website are superseded before the sidebar lands.
      await form.locator('select').first().selectOption('material', { timeout: 2000 });
      assert.deepEqual(await page.evaluate(() => (window as any).requests.filter((m: any) => m.type === 'setSpaceTheme').map((m: any) => m.payload)),
        [{ spaceId: 'work', theme: 'material' }]);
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
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
