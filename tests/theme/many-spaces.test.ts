// Many spaces (nothing limits how many a person makes), in every theme: each has a place of its own in the sidebar's row of
// them, there to be pressed, and the one in front is in view. (Teenage Engineering's sixteenth put them all on one point of
// its dial; shadcn's sixth made them all no width; past the end of IBM Carbon's, Vercel's, Ubuntu's and MS-DOS's rows the one in
// front was out of sight; in One UI a space without an icon was an empty pill while it was in front.) `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themesInScope } from './package.ts';
import { mountSpaces } from './spaces-fixture.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';
import { scaled } from '../support/wait.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const WAIT = { timeout: scaled(8000) };
/** Those whose row scrolls: the ones past its end are had by scrolling it. */
const SCROLLS = ['airbnb', 'carbon', 'vercel', 'ubuntu', 'dos'];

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
      // It has no icon: its mark is there all the same, something drawn in the middle of its place.
      if (n === 7) {
        const [x, y] = first.front!.at.split(',').map(Number);
        const shot = (await page.screenshot({ type: 'png', clip: { x: x - 12, y: y - 12, width: 24, height: 24 } })).toString('base64');
        const colors = await page.evaluate(async (data) => {
          const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), g = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
          g.drawImage(img, 0, 0);
          const px = g.getImageData(0, 0, img.width, img.height).data, seen = new Set<number>();
          for (let i = 0; i < px.length; i += 4) seen.add(((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4));
          return seen.size;
        }, shot);
        assert.ok(colors > 1, `a space without an icon has a mark: ${colors} colors in its place`);
      }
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

/** Those looked at for what follows. */
const READ = ['arcadia', 'material', 'one-ui', 'metro', 'carbon', 'dots', 'blocks', 'pixel', 'shadcn', 'linear', 'vercel', 'airbnb', 'duolingo', 'teenage-engineering', 'raycast', 'liquid-glass'];
/** Its things are drawn, not characters: a yellow star with its shade is seen on a pale green, whatever its number says. */
const DRAWN = ['airbnb'];
const PALE = { colors: ['#a9d8bf', '#f0d5c4'], appearance: 'light', texture: 'grain', amount: 0.3, intensity: 0.5 };

for (const [name, engine] of ENGINES) test(`a space is seen on a pale ground, its name is whole, and seven have room, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  for (const id of themesInScope(READ, (t) => t)) await t.test(id, async () => {
    const stage = await Stage.open(browser, id, 'light'), wrong: string[] = [];
    for (const [as, width, over] of [['264 px', 264, false], ['232 px', 232, false], ['200 px', 200, false], ['out over the page', 200, true]] as const) {
      const mount = async (library: object) => {
        await stage.mount({ size: [1280, 900], library, settings: { sidebarWidth: width, ...(over ? { sidebarPinnedOpen: false, frameWhenHidden: true } : {}) } });
        if (over) { await stage.host({ sidebarDocked: false }); await stage.ui({ sidebar: 'peek' }); }
        await stage.still();
      };
      // Seven, each to be hit.
      await mount({ full: true, spaces: 7 });
      const small = await stage.page.evaluate(() => [...document.querySelectorAll('.margin-sidebar .spaces [data-space-id]')].map((el) => el.getBoundingClientRect()).filter((r) => Math.min(r.width, r.height) < 19.5).map((r) => `${r.width.toFixed(1)} by ${r.height.toFixed(1)}`));
      if (small.length) wrong.push(`${as}: ${small.length} of seven spaces under 20 px (${small[0]})`);
      // The first has no icon, the others the ✨ a new one gets, on a space of pale green and pink.
      await mount({ full: true, plain: true, background: PALE });
      const { chips, tips, title } = await stage.page.evaluate(() => {
        const side = document.querySelector('.margin-sidebar')!.getBoundingClientRect(), name = document.querySelector<HTMLElement>('.margin-sidebar .space-title .title');
        const all = [...document.querySelectorAll<HTMLElement>('.margin-sidebar .spaces [data-space-id]')];
        return {
          title: name && { says: name.textContent!.trim(), cut: name.scrollWidth - name.clientWidth },
          chips: all.map((el) => { const r = (el.querySelector('.chip-face') ?? el).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }),
          // (Its name as it is under the pointer: in the sidebar whole, or beside a rail.)
          tips: all.flatMap((el) => { el.setAttribute('m-hover-hint', ''); const tip = el.querySelector('.chip-tip'), r = tip?.getBoundingClientRect(); el.removeAttribute('m-hover-hint'); return r?.width ? [{ left: r.left - side.left, right: side.right - r.right }] : []; }),
        };
      });
      // (How many are open, or a button beside it, gives way before a name of eight letters does.)
      if (title && title.cut > 1) wrong.push(`${as}: the name ${title.says} is cut by ${title.cut} px`);
      if (tips.some((r) => r.left < 0 || r.right < 0)) wrong.push(`${as}: a space's name runs out past the sidebar (${tips.map((r) => Math.round(Math.min(r.left, r.right))).join(', ')} px of room)`);
      if (DRAWN.includes(id)) continue;
      const shot = (await stage.page.screenshot({ animations: 'disabled' })).toString('base64');
      const seen = await stage.page.evaluate(async ([data, chips]) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), k = img.width / innerWidth, g = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
        g.drawImage(img, 0, 0);
        const light = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        // What stands out the most in 20 px round its middle (a fiftieth of them), against the color most of them have.
        return chips.map(({ x, y }) => {
          const px = g.getImageData(Math.round((x - 10) * k), Math.round((y - 10) * k), 20 * k, 20 * k).data, of = new Map<number, number>(), all: number[] = [];
          for (let i = 0; i < px.length; i += 4) { const l = 0.2126 * light(px[i]) + 0.7152 * light(px[i + 1]) + 0.0722 * light(px[i + 2]); all.push(l); const key = Math.round(l * 200); of.set(key, (of.get(key) ?? 0) + 1); }
          const ground = [...of].sort((a, b) => b[1] - a[1])[0][0] / 200;
          return all.map((l) => (Math.max(l, ground) + 0.05) / (Math.min(l, ground) + 0.05)).sort((a, b) => b - a)[Math.floor(all.length / 50)];
        });
      }, [shot, chips] as const);
      if (seen.some((r) => r < 3)) wrong.push(`${as}: a space's mark is under 3 to 1 on its ground (${seen.map((r) => r.toFixed(1)).join(', ')})`);
    }
    await stage.close();
    assert.deepEqual(wrong, []);
  });
});
