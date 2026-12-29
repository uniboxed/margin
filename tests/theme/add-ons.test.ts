// The same add-on in every theme. Presses use the real menu and editor over an invented library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('personal add-ons in every sidebar, in ' + name, { skip: absent(engine) }, async t => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const id of themesInScope(PACKAGE_THEMES, id => id)) await t.test(id, async () => {
        const stage = await Stage.open(browser, id, 'dark');
        const { page } = stage;
        try {
          await stage.mount({ size: [980, 740], settings: { sidebarWidth: 210 }, features: { ask: false } });
          const strip = page.locator('[data-add-ons]');
          assert.equal(await strip.count(), 0);
          await page.evaluate(() => {
            const w = window as any, { host } = w.__rt;
            let row = { id: 'add-abc', revision: 1, name: 'Work', icon: 'work', kind: 'steps', place: 'sidebar', on: true };
            const update = (gone = false) => host.setState({ ...host.getState(), addOns: [
              ...(gone ? [] : [row]), { ...row, id: 'add-hidden', name: 'Translate', kind: 'ask' },
              { ...row, id: 'add-code', name: 'Clock', kind: 'code' },
            ] });
            const send = host.send;
            w.presses = [];
            host.send = async (type: string, p: any) => {
              if (!type.startsWith('addOn.')) return send(type, p);
              if (p.id !== row.id || row.revision !== p.revision) throw Error('stale add-on');
              if (type === 'addOn.run') w.presses.push(p.id);
              if (type === 'addOn.save') {
                row = { ...row, ...p.patch, revision: row.revision + 1 };
                update();
              }
              if (type === 'addOn.remove') update(true);
              return row;
            };
            update();
          });
          const run = strip.locator('.run');
          await run.click();
          assert.deepEqual(await page.evaluate(() => (window as any).presses), ['add-abc']);
          await run.click({ button: 'right' });
          const menu = (words: string) => page.locator('m-menu .menu-item').filter({ hasText: words }).click();
          await menu('Rename');
          const input = strip.getByLabel('Add-on name');
          await input.fill('Morning mail and calendar, side by side');
          await input.press('Enter');
          await strip.getByRole('button', { name: 'Morning mail and calendar, side by side', exact: true }).waitFor();
          await strip.locator('.more').click();
          await menu('Turn Off');
          await run.click();
          await menu('Remove');
          await strip.waitFor({ state: 'detached' });
          assert.deepEqual(await page.evaluate(() => (window as any).presses), ['add-abc']);
          assert.deepEqual(stage.errors, []);
        } finally { await stage.close(); }
      });
    } finally { await browser.close(); }
  });
}
