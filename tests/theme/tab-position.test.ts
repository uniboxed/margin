import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope } from './package.ts';
import type { Harness } from './harness.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { fileURLToPath } from 'node:url';

declare const T: Harness;
const script = harnessScript();
const themes = themesInScope(PACKAGE_THEMES, id => id);

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`tab placement, page geometry and drag direction in ${name}`, { skip: absent(engine) }, async t => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const id of themes) await t.test(id, async () => {
        const page = await browser.newPage({ viewport: { width: 1250, height: 800 }, reducedMotion: 'reduce' });
        const errors: string[] = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/*', route => route.abort());
        await page.setContent('<!doctype html><body></body>');
        await page.addScriptTag({ content: script });
        const dir = fileURLToPath(new URL(`../../app/shared/ui/themes/${id}/`, import.meta.url));
        const result = await page.evaluate(({ pkg, id }) => T.loadBuiltin(pkg, id), { pkg: themeForPage(dir), id });
        assert.equal(result.ok, true);
        const matrix = await page.evaluate(() => {
          T.mountRuntime({ container: 'document', platform: { browser: 'safari', os: 'mac' }, appWindow: true, settings: { sidebarPinnedOpen: true } });
          T.rtSetUi({ settingsPage: true });
          const list = document.querySelector('[m-drop=tabs]')!;
          const parent = list.parentElement;
          const first = list.querySelector('[m-drag=tab]');
          const sheets = document.adoptedStyleSheets.length;
          const problems: string[] = [];
          for (const sidebarSide of ['left', 'right']) for (const pageToolbar of [true, false]) {
            for (const tabPosition of ['top', 'vertical', 'bottom', 'sidebar']) {
              const key = [sidebarSide, pageToolbar, tabPosition].join(' ');
              T.rtSettings({ tabPosition, sidebarSide, pageToolbar });
              if (first !== list.querySelector('[m-drag=tab]') || document.querySelectorAll('[m-drop=tabs]').length !== 1) problems.push(key + ' copied tabs');
              const strip = document.querySelector('m-tab-strip')?.getBoundingClientRect();
              const bar = document.querySelector('m-page-toolbar')?.getBoundingClientRect();
              const card = document.querySelector('m-page')!.getBoundingClientRect();
              const form = document.querySelector('m-launcher')!.getBoundingClientRect();
              const layout = T.rtLayoutNow()!.insets;
              if (!!bar !== pageToolbar || (bar && Math.abs(bar.bottom - layout.top) > 1)) problems.push(key + ' toolbar');
              const gaps = [form.left - layout.left, form.top - layout.top, innerWidth - form.right - layout.right, innerHeight - form.bottom - layout.bottom];
              if (gaps.some(g => Math.abs(g) > 1)) problems.push(key + ' Settings ' + gaps);
              if (tabPosition === 'sidebar') {
                if (strip || list.parentElement !== parent) problems.push(key + ' restore');
                if (document.adoptedStyleSheets.length !== sheets) problems.push(key + ' retained stylesheet');
                continue;
              }
              if (!strip || !strip.width || !strip.height) { problems.push(key + ' missing strip'); continue; }
              const gap = tabPosition === 'top' ? card.top - strip.bottom : tabPosition === 'bottom' ? strip.top - card.bottom
                : sidebarSide === 'left' ? card.left - strip.right : strip.left - card.right;
              if (Math.abs(gap) > 1 || Math.min(strip.left, strip.top, innerWidth - strip.right, innerHeight - strip.bottom) < -1) problems.push(key + ' strip ' + gap);
              const r = first!.getBoundingClientRect();
              if (!first!.getAttribute('aria-label') || first!.getAttribute('aria-label') !== first!.getAttribute('title')) problems.push(key + ' tab label');
              if (!first!.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) problems.push(key + ' hit');
            }
          }
          T.rtSettings({ tabPosition: 'vertical', sidebarPinnedOpen: false, frameWhenHidden: false });
          const strip = document.querySelector('m-tab-strip')!;
          if (T.rtVm().sidebar !== 'hidden' || getComputedStyle(strip).backgroundColor === 'rgba(0, 0, 0, 0)') problems.push('unframed strip');
          return problems;
        });
        assert.deepEqual(matrix, []);
        const ids = await page.evaluate(() => {
          T.mountRuntime({ container: 'document', platform: { browser: 'safari', os: 'mac' }, hosted: true, settings: { tabPosition: 'top', pageToolbar: true }, replies: { moveTab: true } });
          const ids = T.rtTodayIds(100).map(Number);
          T.rtChange('activate', ids[0]);
          return ids;
        });
        const tabs = page.locator('m-tab-strip [m-drag=tab]');
        const wheel = await page.locator('m-tab-strip').evaluate(strip => {
          const before = strip.scrollLeft;
          strip.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
          const after = strip.scrollLeft;
          strip.scrollLeft = before;
          return after > before;
        });
        assert.ok(wheel, 'a mouse wheel reaches the rest of the horizontal list');
        const from = (await tabs.first().boundingBox())!;
        const to = (await tabs.nth(2).boundingBox())!;
        await page.mouse.move(from.x + 28, from.y + 14);
        await page.mouse.down();
        // Upper-right is after it horizontally and before it vertically.
        await page.mouse.move(to.x + to.width * .8, to.y + to.height * .25, { steps: 5 });
        await page.mouse.up();
        const move = await page.evaluate(() => T.rtSent().find(([type]) => type === 'moveTab')?.[1]);
        assert.deepEqual([move?.tabId, move?.nextTo, move?.side], [ids[0], ids[2], 'after']);
        const split = await page.evaluate(ids => {
          T.rtSettings({ tabPosition: 'vertical' });
          T.rtChange('activate', ids[90]);
          const strip = document.querySelector('m-tab-strip')!;
          const box = strip.getBoundingClientRect();
          const row = document.querySelectorAll('m-tab-strip [m-drag=tab]')[90].getBoundingClientRect();
          T.rtSplit(ids.slice(0, 2));
          const layout = T.rtLayoutNow()!;
          return { visible: row.top >= box.top && row.bottom <= box.bottom, panes: layout.panes?.length,
            buttons: T.rtCount('m-tab-strip .split-pane-btn'), strips: T.rtCount('m-tab-strip') };
        }, ids);
        assert.deepEqual(split, { visible: true, panes: 2, buttons: 2, strips: 1 });
        await page.evaluate(() => {
          T.mountRuntime({ container: 'document', hosted: true, settings: { tabPosition: 'bottom' }, replies: { moveTab: true } });
          T.rtChange('activate', Number(T.rtTodayIds(1)[0]));
        });
        const row = (await tabs.first().boundingBox())!;
        const edge = (await page.locator('m-tab-strip').boundingBox())!;
        await page.mouse.move(row.x + 28, row.y + 14);
        await page.mouse.down();
        await page.mouse.move(edge.x + edge.width - 8, edge.y + edge.height / 2, { steps: 3 });
        const steps = await page.locator('m-tab-strip').evaluate(async strip => {
          const deltas = [];
          let last = strip.scrollLeft;
          for (let i = 0; i < 6; i++) {
            await new Promise(requestAnimationFrame);
            deltas.push(strip.scrollLeft - last);
            last = strip.scrollLeft;
          }
          return deltas;
        });
        await page.mouse.up();
        assert.ok(steps.some(dx => dx > 0) && steps.every(dx => dx <= 17), 'one edge scroll step per frame, got ' + steps);
        const first = await page.evaluate(() => {
          T.mountRuntime({ container: 'document', hosted: true, settings: { tabPosition: 'vertical', sidebarSide: 'right' } });
          const [id] = T.rtTodayIds(1);
          T.rtChange('activate', Number(id));
          return id;
        });
        assert.ok(await tabs.first().evaluate(el => {
          const close = el.querySelector('button[aria-label="Close tab"]')!;
          el.setAttribute('m-hover', '');
          const shown = getComputedStyle(close).pointerEvents !== 'none' && Number(getComputedStyle(close).opacity) > 0;
          el.removeAttribute('m-hover');
          return shown;
        }), 'background-window hover reveals the close button');
        await tabs.first().click({ button: 'right', timeout: 3000 });
        const menu = await page.evaluate(() => T.rtUi().menu);
        assert.deepEqual([menu?.kind, menu?.id], ['tab', first]);
        await page.keyboard.press('Escape');
        await tabs.first().hover({ timeout: 3000 });
        await tabs.first().getByRole('button', { name: 'Close tab' }).click({ timeout: 3000 });
        assert.equal(await page.evaluate(() => T.rtSent().find(([type]) => type === 'closeTab')?.[1].tabId), first);
        assert.deepEqual(errors, []);
        await page.close();
      });
    } finally { await browser.close(); }
  });
}
