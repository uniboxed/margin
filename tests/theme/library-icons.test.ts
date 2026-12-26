// The Library's icons as one is chosen, in real engines: at every moment of its animation each part keeps its whole line,
// so the white inside never lies bare on the ground (Tirth, 2026-12-25: Spaces, Boosts and Media let it out, their back
// part's line cut away where the front one rests). `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import { decodePng } from './page-card.ts';
import type { Harness } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;

const SCALE = 4, SIZE = 48;

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`the Library's icons in ${name}: chosen, no white without its line at any moment`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: SCALE, colorScheme: 'dark' });
      const page = await context.newPage();
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: harnessScript() });
      assert.equal((await page.evaluate((p) => T.loadBuiltin(p, 'arcadia', []), themeForPage(ARCADIA))).ok, true);
      await page.evaluate(() => T.mountRuntime({ width: 1000, height: 700, container: 'document', mode: 'windowed' }));
      await page.waitForFunction(() => T.rtLayouts().length > 0);
      await page.evaluate(() => T.rtDispatch('library.open'));
      await page.waitForFunction(() => document.querySelector('.lib-section.active .li') && !document.querySelector('.arcadia')!.hasAttribute('m-library-swipe'), null, { timeout: scaled(3000) });
      // (Three colours that can't be mistaken: white inside, a red line, black round it.)
      await page.addStyleTag({ content: '.library, .library .lib-section, .lib-section::before { background: #000 !important; } .library .lib-section.active { color: #f00 !important; } .lib-label { visibility: hidden; }' });
      const bare: string[] = [];
      for (const id of ['media', 'downloads', 'easels', 'spaces', 'boosts', 'archive']) {
        const section = `.lib-section[data-icon="${id}"]`;
        // (Another one first: choosing the one shown plays nothing.)
        await page.locator('.lib-section[data-icon="routing"]').click();
        await page.locator(section).click();
        await page.waitForFunction((q) => document.querySelector(q)!.matches('.active') && document.getAnimations().some((a) => document.querySelector(q)!.contains((a.effect as KeyframeEffect).target)), section, { timeout: scaled(2000) });
        const box = (await page.locator(`${section} .li`).boundingBox())!;
        const clip = { x: Math.round(box.x + box.width / 2 - SIZE / 2), y: Math.round(box.y + box.height / 2 - SIZE / 2), width: SIZE, height: SIZE };
        for (let step = 0; step <= 20; step++) {
          await page.evaluate((f) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = f * Number(a.effect!.getComputedTiming().duration); } }, step / 20.001);
          const width = SIZE * SCALE, height = SIZE * SCALE, at = decodePng(await page.screenshot({ clip }));
          const is = (x: number, y: number, white: boolean) => at(x, y).slice(0, 3).every((v) => (white ? v! > 225 : v! < 30));
          let white = 0, out = 0;
          for (let y = 3; y < height - 3; y++) {
            for (let x = 3; x < width - 3; x++) {
              if (!is(x, y, true)) continue;
              white++;
              if (is(x - 3, y, false) || is(x + 3, y, false) || is(x, y - 3, false) || is(x, y + 3, false)) out++;
            }
          }
          assert.ok(white > 300, `${id} at ${step * 5}%: white inside (${white})`);
          if (out > 2) bare.push(`${id} ${step * 5}%: ${out}`);
        }
        await page.evaluate(() => { for (const a of document.getAnimations()) a.finish(); });
      }
      assert.deepEqual(bare, [], 'white against the ground, its line missing');
    } finally { await browser.close(); }
  });
}
