// A space's private windows in every theme, light and dark (margin-core session/private.rs; ui/themes/README.md
// `space.privates`): its rows above the space's tabs, each "Private Window" whole and readable, with the theme's own mark drawn
// in it, the one in front told from the others, and its × under the pointer. Drawn as the sheets are (scripts/theme-surfaces.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { SURFACES, Stage } from '../../scripts/theme-surfaces.ts';
import { decodePng } from './page-card.ts';

const surface = SURFACES.find((s) => s.id === 'private')!;

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test('a private window\'s row and mark in every theme, light and dark', { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id] of themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const))) {
        for (const mode of ['light', 'dark'] as const) {
          await t.test(`${id}, ${mode}`, async () => {
            const stage = await Stage.open(browser, id, mode);
            const { page } = stage;
            try {
              await surface.draw(stage);
              await stage.still();
              const rows = await page.locator('.private-row').evaluateAll((all) => all.map((e) => {
                const box = (x: Element | null) => { const r = x?.getBoundingClientRect(); return r ? { width: r.width, height: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right } : null; };
                const title = e.querySelector<HTMLElement>('.title')!, mark = e.querySelector('.private-mark svg'), s = getComputedStyle(e);
                const looks = (x: Element) => { const c = getComputedStyle(x); return [c.color, c.backgroundColor, c.backgroundImage, c.borderColor, c.boxShadow, c.fontWeight, c.outlineColor].join('|'); };
                return {
                  id: e.getAttribute('data-private-id'), active: e.matches('.active'), said: e.getAttribute('aria-current'), name: e.getAttribute('aria-label'),
                  words: title.textContent!.trim(), whole: title.scrollWidth <= title.clientWidth + 1, box: box(e), mark: box(mark),
                  drawn: [...(mark?.querySelectorAll('path, rect, circle, line, polyline, polygon, ellipse') ?? [])].filter((x) => { const c = getComputedStyle(x); return c.display !== 'none' && c.visibility === 'visible' && x.getBoundingClientRect().width > 0 && (c.stroke !== 'none' && parseFloat(c.strokeWidth) > 0 || c.fill !== 'none'); }).length,
                  seen: s.visibility === 'visible' && Number(s.opacity) > 0, look: looks(e) + looks(title),
                };
              }));
              assert.deepEqual(rows.map((r) => [r.id, r.words, r.active, r.said]), [['private-1', 'Private Window', true, 'true'], ['private-2', 'Private Window', false, 'false'], ['private-3', 'Safari Window', false, 'false']]);
              for (const r of rows) assert.ok(r.seen && r.box!.height >= 14 && r.whole, `${r.id}: there, its name whole: ${JSON.stringify(r)}`);
              for (const r of rows.slice(0, 2)) assert.ok(r.mark && r.mark.width >= 9 && r.mark.height >= 9 && r.mark.height <= r.box!.height && r.drawn > 0, `${r.id}: its mark drawn: ${JSON.stringify(r)}`);
              assert.equal(rows[2].mark, null, 'a window a browser opened by itself: that browser\'s icon');
              // (Seen on what's behind it, in the row in front too: a mark in a chosen row's white ink, drawn beside its dark plate, was not.)
              for (const r of rows.slice(0, 2)) {
                const png = await page.locator(`.private-row[data-private-id="${r.id}"] .private-mark svg`).screenshot(), at = decodePng(png), [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
                const light = Array.from({ length: w * h }, (_, n) => { const [red, green, blue] = at(n % w, Math.floor(n / w)); return 0.2126 * red + 0.7152 * green + 0.0722 * blue; });
                assert.ok(Math.max(...light) - Math.min(...light) >= 60, `${r.id}: its mark stands out from what's behind it: ${Math.min(...light)} to ${Math.max(...light)}`);
              }
              assert.notEqual(rows[0].look, rows[1].look, 'the one in front is told from the other');
              // (Blocks lays a space's first tabs out as tiles: beside one another, then under.)
              for (const [i, r] of rows.slice(1).entries()) { const [was, now] = [rows[i].box!, r.box!]; assert.ok(now.top >= was.top - 1 && (now.top >= was.bottom - 1 || now.left >= was.right - 1), `one after the other: ${JSON.stringify([was, now])}`); }
              const tab = await page.locator('.tab[data-tab-id]').evaluateAll((all) => Math.min(...all.map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top)));
              assert.ok(tab >= Math.max(...rows.map((r) => r.box!.bottom)) - 1, `above the space's tabs: ${tab}, ${rows[2].box!.bottom}`);
              // Its ×, under the pointer, beside the name.
              await page.locator('.private-row').nth(1).hover();
              await stage.still();
              const close = await page.locator('.private-row').nth(1).locator('.close').evaluate((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return { width: r.width, shown: s.visibility === 'visible' && Number(s.opacity) > 0, name: e.getAttribute('aria-label') }; });
              assert.deepEqual([close.width > 6, close.shown, close.name], [true, true, 'Close Private Window']);
            } finally { await stage.close(); }
          });
        }
      }
    } finally { await browser.close(); }
  });
}
