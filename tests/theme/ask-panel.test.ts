// Ask's panel over a hosted window (behaviors/ask.ts), in the app's own page: only where the app has it, its script read
// at the first opening and once, at the side away from the sidebar with the page as wide as it was, the pointer and the
// keys its own there, and closed by its key and by Escape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { mountOverlay, stored, work } from './overlay-fixture.ts';
import type { Feature } from '../../app/shared/ui/platform.ts';

const its = buildSync({ entryPoints: ['app/shared/ui/ask/index.ts'], bundle: true, target: 'esnext', format: 'iife', write: false }).outputFiles[0].text;

/** The app's page with these features, and how often it asked for the panel's script. */
async function mounted(page: Page, features: readonly Feature[]) {
  const read = { times: 0 };
  // (A page with an address, for the script beside it.)
  await page.route('https://margin.test/', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto('https://margin.test/');
  await page.evaluate(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (opts) { return attach.call(this, this.matches('margin-ask') ? { mode: 'open' } : opts); };
  });
  await mountOverlay(page, 0, 'mac', { more: features });
  await page.route('https://margin.test/ask.js', (route) => { read.times++; return route.fulfill({ contentType: 'text/javascript', body: its }); });
  return read;
}
const key = (page: Page, name: string) => page.evaluate((name) => (window as any).send('command', { name }), name);
const box = (page: Page) => page.evaluate(() => { const r = document.querySelector('margin-ask')?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height] : null; });
const insets = (page: Page) => page.evaluate(() => (window as any).laidOut.insets as { left: number, top: number, right: number, bottom: number });
/** The pointer is the panel's where it is: the app was told its place. */
const told = (page: Page, rect: number[] | null) => page.waitForFunction((rect) => {
  const hits = (window as any).hits as number[][] | undefined, at = document.querySelector('margin-ask');
  return rect ? hits?.some((h) => h.every((v, i) => Math.abs(v - rect[i]) <= 1)) : !at && !hits?.some((h) => Math.abs(h[2] - 360) <= 1 && h[3] > 300);
}, rect);

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Ask's panel over a hosted window, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const open = async (features: readonly Feature[]) => {
        const page = await browser.newPage({ viewport: { width: 1280, height: 680 }, reducedMotion: 'reduce' });
        page.setDefaultTimeout(5000);
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        return { page, errors, read: await mounted(page, features) };
      };

      await t.test('nothing of it where the app doesn’t have it', async () => {
        const { page, errors, read } = await open([]);
        for (const k of ['ask-intelligence', 'edit-theme', 'theme-changes']) await key(page, k);
        assert.equal(await page.locator('margin-ask').count(), 0);
        assert.equal(read.times, 0);
        assert.deepEqual(errors, []);
        await page.close();
      });

      const { page, errors, read } = await open(['ask', 'themeChanges']);
      const panel = page.locator('margin-ask .panel'), field = page.locator('margin-ask textarea');

      await t.test('its key opens it over the page, beside the sidebar’s other side, the page as wide as it was', async () => {
        assert.equal(read.times, 0, 'its script isn’t read before');
        const before = await insets(page);
        await key(page, 'ask-intelligence');
        await field.waitFor();
        const [x, y, w, h] = (await box(page))!;
        assert.deepEqual([w, x + w, y], [360, 1280 - before.right - 8, before.top + 8]);
        assert.equal(y + h, 680 - before.bottom - 8);
        await told(page, [x, y, w, h]);
        assert.deepEqual(await insets(page), before);
        assert.equal(await panel.getAttribute('aria-label'), 'Ask');
      });

      await t.test('its field has the keys, and Escape closes it and gives them back', async () => {
        await page.waitForFunction(() => (window as any).keys === true);
        await page.keyboard.type('bigger rows');
        assert.equal(await field.inputValue(), 'bigger rows');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('margin-ask').count(), 0);
        await told(page, null);
        await page.waitForFunction(() => (window as any).keys === false);
      });

      await t.test('the same key closes it, another shows its own face in the same box; its script was read once', async () => {
        await key(page, 'ask-intelligence');
        await field.waitFor();
        await key(page, 'theme-changes');
        assert.equal(await page.locator('margin-ask').count(), 1);
        assert.equal(await panel.getAttribute('aria-label'), 'Theme Changes');
        assert.equal(await field.getAttribute('aria-label'), 'Changes');
        await key(page, 'edit-theme');
        assert.equal(await field.getAttribute('aria-label'), 'Edit Theme');
        await key(page, 'edit-theme');
        assert.equal(await page.locator('margin-ask').count(), 0);
        assert.equal(read.times, 1);
      });

      await t.test('with the sidebar on the right it’s on the left; it stays over another space and its theme', async () => {
        await key(page, 'ask-intelligence');
        await field.waitFor();
        const right = stored(false) as any;
        right.settings.sidebarSide = 'right';
        await page.evaluate((state) => (window as any).send('state', { state }), right);
        await page.waitForFunction(() => { const at = document.querySelector('margin-ask')!.getBoundingClientRect(); return at.left === (window as any).laidOut.insets.left + 8 && (window as any).laidOut.insets.right > 200; });
        await told(page, await box(page));
        await page.evaluate(({ state, theme }) => { (window as any).send('state', { state }); (window as any).send('theme', { theme }); }, { state: stored(true), theme: work });
        await page.waitForFunction(() => !!document.querySelector('.pixel, [class*=pixel]') && !!document.querySelector('margin-ask'));
        await field.waitFor();
        assert.equal(await page.locator('margin-ask').count(), 1);
        assert.deepEqual(errors, []);
      });
    } finally {
      await browser.close();
    }
  });
}
