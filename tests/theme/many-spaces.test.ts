// Many spaces (nothing limits how many a person makes), in every theme: each has a place of its own in the sidebar's row of
// them, there to be pressed, and the one in front is in view. (Teenage Engineering's sixteenth put them all on one point of
// its dial; shadcn's sixth made them all no width; past the end of IBM Carbon's, Vercel's, Ubuntu's and MS-DOS's rows the one in
// front was out of sight.) `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themesInScope } from './package.ts';
import { mountSpaces } from './spaces-fixture.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { scaled } from '../support/wait.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const WAIT = { timeout: scaled(8000) };
/** Those whose row scrolls: the ones past its end are had by scrolling it. */
const SCROLLS = ['carbon', 'vercel', 'ubuntu', 'dos', 'nextstep', 'beos', 'adwaita', 'macintosh', 'crowd'];

for (const [name, engine] of ENGINES) test(`seven spaces, and eighteen: each in its own place, the one in front in view, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  for (const id of themesInScope(PACKAGE_THEMES, (t) => t)) await t.test(id, async () => {
    for (const n of [7, 18]) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
      const errors = await mountSpaces(page, { spaces: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, theme: id, name: `Space ${i}` })) });
      await page.waitForFunction((id) => (window as any).marginApp.stats().themeDrawn === id, id, WAIT);
      const row = () => page.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('.margin-sidebar .spaces [data-space-id]')].map((el) => {
          const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, on = document.elementFromPoint(x, y);
          return { id: el.dataset.spaceId!, at: `${Math.round(x)},${Math.round(y)}`, there: !!on && el.contains(on), front: el.getAttribute('aria-pressed') === 'true' };
        });
        return { n: all.length, places: new Set(all.map((c) => c.at)).size, out: all.filter((c) => !c.there).map((c) => c.id), front: all.find((c) => c.front) };
      });
      const first = await row();
      assert.deepEqual({ n: first.n, places: first.places, front: first.front?.id, there: first.front?.there }, { n, places: n, front: 's0', there: true });
      if (!SCROLLS.includes(id)) assert.deepEqual(first.out, [], `${n}: each to be pressed`);
      // To the last: in view as well.
      await page.evaluate((last) => (window as any).marginApp.devDispatch('space.switch', last), `s${n - 1}`);
      await page.waitForFunction((last) => {
        const el = document.querySelector<HTMLElement>(`.margin-sidebar .spaces [data-space-id="${last}"][aria-pressed="true"]`), r = el?.getBoundingClientRect();
        return !!r && el!.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }, `s${n - 1}`, WAIT);
      assert.deepEqual(errors, []);
      await page.close();
    }
  });
});
