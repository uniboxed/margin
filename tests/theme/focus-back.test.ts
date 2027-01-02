// What gets the focus back as the command bar or a menu closes by Escape (ui/focus-back.ts), in Playwright's WebKit and
// Chromium (headless), on the app's real page: what the keyboard had put it on, never a button a press or the system
// focused (macOS focused the window's first button by itself: a ring round its close button after ⌘T and Escape).
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { mountOverlay } from './overlay-fixture.ts';
import { scaled } from '../support/wait.ts';

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`the focus after the command bar and a menu, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 700 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(scaled(4000));
      await mountOverlay(page);
      const button = page.locator('.window-button').first();
      const palette = async () => {
        await page.evaluate(() => (window as any).send('command', { name: 'palette' }));
        await page.locator('[m-input="palette"]').waitFor();
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('.palette [m-input="palette"], [m-input="palette"]')?.checkVisibility());
      };
      const focused = () => page.evaluate(() => { const el = document.activeElement!; return { button: el.matches('.window-button'), ring: el.matches(':focus-visible') }; });
      await t.test('a button a press focused: no focus and no ring on it after the bar', async () => {
        // (As a press leaves it: focused, no ring. Playwright's WebKit focuses no button at a press, as Safari's on a Mac.)
        await page.mouse.click(640, 400);
        await button.evaluate((el: HTMLElement) => el.focus({ focusVisible: false } as FocusOptions));
        if ((await focused()).ring) return t.diagnostic('this engine draws a ring at any focus of a script\'s: not to be told apart here');
        await palette();
        assert.deepEqual(await focused(), { button: false, ring: false });
      });
      await t.test('a button the keyboard had reached: focused again', async () => {
        await page.keyboard.press('Tab');
        await button.focus();
        assert.deepEqual(await focused(), { button: true, ring: true });
        await palette();
        assert.deepEqual(await focused(), { button: true, ring: true });
      });
    } finally { await browser.close(); }
  });
}
