// Margin's own icon in the Dock, chosen in Settings › Appearance (ui/behaviors/app-icon.ts), in every theme: the button opens
// the skies under it, all in the window with their names; one pressed is kept and marked, the panel stays; the arrow keys go
// as they lie; Escape, a press outside and the button again close it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { closeOwn, mountOwn, openOwn, ownPage } from './own-page.ts';
import { harnessScript, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { APP_ICONS } from '../../app/shared/ui/app-icons.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;
declare const __rt: HarnessRt;
const script = harnessScript();
/** The app's `pictures/`, as the build puts Margin's icons there (scripts/build.ts). */
const picture = (path: string) => { const id = path.match(/^\/pictures\/app-icon-([a-z-]+)\.webp$/)?.[1]; return id ? readFileSync(new URL(`../../brand/margin-logo/choices/${id}.webp`, import.meta.url)) : null; };

for (const [engineName, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Margin's icon chosen in Settings, in every theme, ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const one = async (id: string) => {
        const { page, errors } = await ownPage(browser, script, { serve: picture });
        await mountOwn(page, id, { shown: 'app-icon' });
        await page.evaluate(() => T.rtSentClear());
        const button = page.locator('.settings-form').getByRole('button', { name: 'Change Icon…' });
        const panel = await openOwn(page, 'app-icon'), size = page.viewportSize()!, box = (await panel.boundingBox())!;
        // (What was sent, kept as the app keeps it.)
        const kept = () => page.evaluate(() => {
          const all = T.rtSent().filter(([k]) => k === 'updateSettings').map(([, p]) => (p as any).patch);
          if (all.length) T.rtPatch({ settings: { ...T.rtState().settings, ...all.at(-1) } });
          return all;
        });
        const marked = () => panel.locator('[aria-checked=true]').allInnerTexts();
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height, `in the window: ${JSON.stringify(box)}`);
        assert.deepEqual(await panel.getByRole('radio').allInnerTexts(), APP_ICONS.map((i) => i.name));
        assert.deepEqual(await marked(), ['Dawn'], 'Margin’s own to begin with');
        // (Every name whole, every picture a square of one size, whatever the theme says of a panel.)
        assert.deepEqual(await panel.evaluate((el) => {
          const wrong: string[] = [];
          for (const b of el.querySelectorAll('button')) {
            const i = b.querySelector('img')!.getBoundingClientRect(), r = b.getBoundingClientRect();
            if (i.width !== i.height || i.width < 48 || b.scrollWidth > Math.ceil(r.width) || i.left < r.left || i.right > r.right) wrong.push(`${b.textContent} ${i.width}x${i.height} in ${r.width}, ${b.scrollWidth}`);
          }
          return wrong;
        }), []);
        // The keys: on the one chosen, along the row and down, and it's taken.
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowDown');
        assert.deepEqual(await kept(), [], 'nothing chosen by going there');
        await page.keyboard.press('Enter');
        assert.deepEqual([await kept(), await marked()], [[{ appIcon: APP_ICONS[6].id }], [APP_ICONS[6].name]]);
        await panel.getByRole('radio', { name: 'North' }).click();
        assert.deepEqual([(await kept()).at(-1), await marked()], [{ appIcon: 'north' }, ['North']], 'another tried at once: the panel stays');
        assert.ok((await page.evaluate(() => __rt.runtime!.vm!.settingsForm!.fields.find((f) => f.id === 'appIcon')!.note)).startsWith('North, '), 'the setting says which');
        await page.keyboard.press('Escape');
        await panel.waitFor({ state: 'detached' });
        assert.ok(await button.evaluate((e) => (e.getRootNode() as Document | ShadowRoot).activeElement === e), 'the keys back on the button');
        await openOwn(page, 'app-icon');
        await button.click();
        await panel.waitFor({ state: 'detached' });
        await openOwn(page, 'app-icon');
        await page.mouse.click(4, size.height - 4);
        await panel.waitFor({ state: 'detached' });
        await closeOwn(page);
        assert.deepEqual(errors, []);
        await page.close();
      };
      const left = themesInScope(PACKAGE_THEMES, (id) => id).slice(), lane = async () => { for (let id = left.shift(); id; id = left.shift()) { const theme = id; await t.test(theme, () => one(theme)); } };
      await Promise.all([lane(), lane()]);
    } finally { await browser.close(); }
  });
}
