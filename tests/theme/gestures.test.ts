// Margin's own swipe and pull in a page, as the app passes them on (margin-core session/route.rs `copy_gesture`): the
// real overlay draws the theme's badge at the edge of the page the fingers are in, below its toolbar, in a split its pane's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { mountOverlay, stored } from './overlay-fixture.ts';
import { scaled } from '../support/wait.ts';

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`a swipe or pull in a page draws its badge at that page's edge, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await mountOverlay(page);
      const badge = page.locator('.gesture');
      const box = (sel: string) => page.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; });
      // All the way in: eased there, then where it is.
      const says = async (g: Record<string, unknown>) => {
        await page.evaluate((msg) => (window as any).send('gesture', msg), { tabId: 13, state: 'armed', progress: 1, direction: 0, ...g });
        await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--gesture-live') === '1.000', undefined, { timeout: scaled(3000) });
        return box('.gesture');
      };
      const over = async () => { await page.evaluate(() => (window as any).send('gesture', { tabId: 13, kind: 'swipe', state: 'idle' })); await badge.waitFor({ state: 'detached', timeout: scaled(3000) }); };
      const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1, `${what}: ${a}, not ${b}`);
      const mid = (a: number, b: number) => (a + b) / 2;

      const card = await box('.page'), bar = await box('m-page-toolbar');
      const back = await says({ kind: 'swipe', direction: -1 });
      near(back.left, card.left + 14, 'back, from the page\'s left');
      near(mid(back.top, back.bottom), mid(bar.bottom, card.bottom), 'half way down the page');
      await over();
      const forward = await says({ kind: 'swipe', direction: 1 });
      near(forward.right, card.right - 14, 'forward, from its right');
      await over();
      const pull = await says({ kind: 'pull' });
      near(pull.top, bar.bottom + 14, 'a pull, under the page\'s toolbar');
      near(mid(pull.left, pull.right), mid(card.left, card.right), 'in its middle');
      await over();

      // Two pages side by side: at the one the fingers are in.
      const split = stored(false) as any;
      split.splits = [{ id: 'both', spaceId: 'home', axis: 'horizontal', panes: ['13', '14'], ratios: [0.5, 0.5] }];
      await page.evaluate((state) => (window as any).send('state', { state }), split);
      const pane = page.locator('m-pane[m-pane-id="14"]');
      await pane.waitFor();
      const right = await box('m-pane[m-pane-id="14"]');
      const there = await says({ tabId: 14, kind: 'swipe', direction: -1 });
      near(there.left, right.left + 14, 'the right pane\'s left edge');
      await over();
      const left = await says({ kind: 'swipe', direction: 1 });
      near(left.right, (await box('m-pane[m-pane-id="13"]')).right - 14, 'the left pane\'s right edge');
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
