// Many spaces (nothing limits how many a person makes), in every theme: each has a place of its own in the sidebar's row of
// them, there to be pressed, and the one in front is in view. (Teenage Engineering's sixteenth put them all on one point of
// its dial; shadcn's sixth made them all no width; past the end of IBM Carbon's, Vercel's, Ubuntu's and MS-DOS's rows the one in
// front was out of sight; in One UI a space without an icon was an empty pill while it was in front.) `npm run test:theme`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { mountSpaces } from './spaces-fixture.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { decodePng } from './page-card.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';
import { scaled } from '../support/wait.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const WAIT = { timeout: scaled(8000) };
/** Those whose row scrolls: the ones past its end are had by scrolling it. */
const SCROLLS = ['airbnb', 'carbon', 'vercel', 'ubuntu', 'dos', 'nextstep', 'beos', 'adwaita', 'macintosh', 'crowd'];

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
      if (id === 'carbon' && n === 18) {
        // Letting the row overflow on hover reset its scroll and put the button out from under the pointer.
        const last = page.locator('.margin-sidebar .spaces [data-space-id]').last();
        const [x, y] = (await row()).front!.at.split(',').map(Number);
        await page.mouse.move(x, y);
        await page.evaluate((p) => (window as any).send('hoverAt', p), { x, y });
        await last.locator('.chip-tip').waitFor({ state: 'visible', ...WAIT });
        assert.ok(await last.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), { x, y }), 'the last space stays under the pointer while its name shows');
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  });
});

/** Those looked at for what follows. */
const READ = ['arcadia', 'material', 'one-ui', 'metro', 'carbon', 'dots', 'blocks', 'pixel', 'shadcn', 'linear', 'vercel', 'airbnb', 'duolingo', 'teenage-engineering', 'raycast', 'liquid-glass'];
const PALE = { colors: ['#a9d8bf', '#f0d5c4'], appearance: 'light', texture: 'grain', amount: 0.3, intensity: 0.5 };

/** The most distinct ink (2% of the pixels in 20 px round the middle) against the most frequent shade there.
 *  Keep the picture to the row, or the rail: the rest of a 2× window is a great deal to send back and forth. */
async function contrast(page: Stage['page'], chips: { x: number, y: number }[]) {
  const x = Math.floor(Math.min(...chips.map((c) => c.x)) - 10), y = Math.floor(Math.min(...chips.map((c) => c.y)) - 10);
  const width = Math.ceil(Math.max(...chips.map((c) => c.x)) + 10 - x), height = Math.ceil(Math.max(...chips.map((c) => c.y)) + 10 - y);
  const shot = await page.screenshot({ clip: { x, y, width, height }, animations: 'disabled' });
  const pixel = decodePng(shot), k = shot.readUInt32BE(16) / width;
  const light = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return chips.map((c) => {
    const left = Math.round((c.x - x - 10) * k), top = Math.round((c.y - y - 10) * k);
    const of = new Map<number, number>(), all: number[] = [];
    for (let i = 0; i < 20 * k; i++) for (let j = 0; j < 20 * k; j++) {
      const [r, g, b] = pixel(left + i, top + j), l = 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b);
      const key = Math.round(l * 200);
      all.push(l);
      of.set(key, (of.get(key) ?? 0) + 1);
    }
    const ground = [...of].sort((a, b) => b[1] - a[1])[0][0] / 200;
    return all.map((l) => (Math.max(l, ground) + 0.05) / (Math.min(l, ground) + 0.05)).sort((a, b) => b - a)[Math.floor(all.length / 50)];
  });
}

for (const [name, engine] of ENGINES) test(`a space is seen on a pale ground, its name is whole, and seven have room, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  for (const id of themesInScope(READ, (t) => t)) await t.test(id, async (st) => {
    const stage = await Stage.open(browser, id, 'light'), wrong: string[] = [];
    st.after(() => stage.close());
    // Asking below a theme's minimum gets its default width (Nothing OS: 254 instead of 210).
    const min: number = JSON.parse(readFileSync(join(themeDir(id), 'theme.json'), 'utf8')).layout.sidebarMin;
    const widths = new Set([264, 232, 200, min].map((w) => Math.max(w, min)));
    const sizes = [...widths].map((sidebarWidth) => ({ sidebarWidth, over: false }));
    sizes.push({ sidebarWidth: Math.max(200, min), over: true });
    if (id === 'one-ui') sizes.push({ sidebarWidth: min, over: true });
    // At 240 the menu passes from the name to the application bar. Even at 264 favorites fold to one row over the page.
    if (id === 'metro') sizes.push({ sidebarWidth: 240, over: false }, { sidebarWidth: 264, over: true });
    for (const { sidebarWidth, over } of sizes) {
      const as = `${sidebarWidth} px${over ? ' out over the page' : ''}`;
      const mount = async (library: object, ask = false) => {
        await stage.mount({ size: [1000, 900], library, features: { ask }, settings: { sidebarWidth, ...(over ? { sidebarPinnedOpen: false, frameWhenHidden: true } : {}) } });
        if (over) { await stage.host({ sidebarDocked: false }); await stage.ui({ sidebar: 'peek' }); }
        await stage.still();
      };
      // The optional Ask button must share the bar with New without moving it to another row.
      const count = sidebarWidth >= 200 ? 7 : 5;
      for (const ask of [false, true]) {
        await mount({ full: true, spaces: count }, ask);
        const targets = await stage.page.evaluate((withAsk) => {
          const side = document.querySelector('.margin-sidebar')!;
          const chips = [...side.querySelectorAll('.spaces [data-space-id]')];
          const ask = side.querySelector('button.ask')!;
          const buttons = [...side.querySelectorAll('.bar-button.add, .bar-button.archive')].filter((el) => el.getBoundingClientRect().width);
          if (withAsk) buttons.push(ask);
          const missed = [...chips, ...buttons].filter((el) => {
            const r = el.getBoundingClientRect();
            return !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
          });
          const short = chips.some((el) => { const r = el.getBoundingClientRect(); return Math.min(r.width, r.height) < 19.99; });
          return { count: chips.length, missed: missed.map((el) => el.getAttribute('aria-label')), short };
        }, ask);
        assert.deepEqual(targets, { count, missed: [], short: false }, ask ? as + ' with Ask' : as);
      }
      // The first has no icon, the others the ✨ a new one gets, on a space of pale green and pink.
      await mount({ full: true, plain: true, background: PALE });
      const { chips, tips, title, smallest, crowded } = await stage.page.evaluate(() => {
        const side = document.querySelector('.margin-sidebar')!.getBoundingClientRect(), name = document.querySelector<HTMLElement>('.margin-sidebar .space-title .title');
        const all = [...document.querySelectorAll<HTMLElement>('.margin-sidebar .spaces [data-space-id]')];
        // Skip the hover delay. A card that fits but is clipped by its own row isn't seen either.
        const style = document.createElement('style');
        style.textContent = '.chip-tip { transition: none !important; animation-delay: -1s !important; pointer-events: auto !important; }';
        document.head.append(style);
        const tips = all.map((el) => {
          el.setAttribute('m-hover-hint', '');
          const tip = el.querySelector<HTMLElement>('.chip-tip')!, r = tip.getBoundingClientRect(), says = tip.querySelector('.tip-name')!;
          const cut = says.scrollWidth - says.clientWidth;
          const seen = tip.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
          el.removeAttribute('m-hover-hint');
          return { left: r.left - side.left, right: side.right - r.right, cut, seen };
        });
        style.remove();
        return {
          crowded: !!all[0]?.closest('.spaces[m-crowded]'),
          smallest: Math.min(...all.map((el) => { const r = el.getBoundingClientRect(); return Math.min(r.width, r.height); })),
          title: name && { says: name.textContent!.trim(), cut: name.scrollWidth - name.clientWidth },
          chips: all.map((el) => { const r = (el.querySelector('.chip-face') ?? el).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }),
          tips,
        };
      });
      assert.equal(chips.length, 5, as);
      if (smallest < 19.99) wrong.push(`${as}: one of five spaces only ${smallest.toFixed(1)} px`);
      if (title && title.cut > 1) wrong.push(`${as}: the name ${title.says} is cut by ${title.cut} px`);
      // Arcadia shows names only over dots. Every look shows them over icons too.
      if ((id !== 'arcadia' || crowded) && tips.some((r) => !r.seen)) wrong.push(`${as}: a space's name under the pointer is hidden`);
      if (tips.some((r) => r.left < 0 || r.right < 0)) wrong.push(`${as}: a space's name runs out past the sidebar (${tips.map((r) => Math.round(Math.min(r.left, r.right))).join(', ')} px of room)`);
      if (tips.some((r) => r.cut > 1)) wrong.push(`${as}: a space's name under the pointer is cut by ${Math.max(...tips.map((r) => r.cut))} px`);
      if (id === 'metro') {
        const { menus, gap, rows } = await stage.page.evaluate(() => {
          const side = document.querySelector('.margin-sidebar')!;
          const boxes = (selector: string) => [...side.querySelectorAll(selector)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
          const tiles = boxes('.favorite-tile');
          return {
            menus: boxes('.title-more, .bar-more').length,
            gap: tiles[0].top - boxes('.space-title .title')[0].bottom,
            rows: new Set(tiles.map((r) => r.top)).size,
          };
        });
        if (menus !== 1) wrong.push(`${as}: ${menus} space menus`);
        if (gap < 4) wrong.push(`${as}: the name is only ${gap} px clear of the favorites`);
        if (over && rows !== 1) wrong.push(`${as}: ${rows} rows of favorites`);
      }
      const seen = await contrast(stage.page, chips);
      if (seen.some((r) => r < 3)) wrong.push(`${as}: a space's mark is under 3 to 1 on its ground (${seen.map((r) => r.toFixed(1)).join(', ')})`);
    }
    assert.deepEqual(wrong, []);
  });
});
