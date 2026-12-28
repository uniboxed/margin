// A theme's sheet (scripts/theme-sheet.ts, scripts/theme-surfaces.ts): every surface it lists still draws, in Arcadia (in
// a look instead when a run is scoped to it: MARGIN_TEST_THEMES), and its sheets hold each of them once. WebKit alone,
// as the script. No picture is compared: they're for looking at.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { ARCADIA, themesInScope } from './package.ts';
import { chosen, drawAll, rowsOf, sheetsOf } from '../../scripts/theme-sheet.ts';
import { NOT_DRAWN, SURFACES } from '../../scripts/theme-surfaces.ts';

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  for (const [id] of themesInScope([['arcadia', ARCADIA]] as const)) {
    test(`every surface of ${id}'s sheet draws`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const drawn = new Map<string, number>();
        const failed = await drawAll(browser, [id], SURFACES, ['light'], ({ surface, png }) => {
          assert.equal(png.toString('latin1', 1, 4), 'PNG');
          // (Its bytes for each thousand pixels: one flat color is under one.)
          drawn.set(surface.id, 1000 * png.length / (png.readUInt32BE(16) * png.readUInt32BE(20)));
        }, 3);
        assert.deepEqual(failed, []);
        assert.deepEqual([...drawn.keys()].sort(), SURFACES.map((s) => s.id).sort());
        assert.deepEqual([...drawn].filter(([, bytes]) => bytes < 2).map(([surface]) => surface), [], 'nothing on them');
      } finally { await browser.close(); }
    });
  }
}

test('the surfaces: each its own name; chosen by it, by its group or by how it begins', () => {
  const ids = SURFACES.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const [what, why] of NOT_DRAWN) assert.ok(what && why);
  assert.deepEqual(chosen(null).map((s) => s.id), ids);
  assert.deepEqual(chosen(['quit']).map((s) => s.id), ['quit']);
  assert.deepEqual(chosen(['settings']).map((s) => s.id), SURFACES.filter((s) => s.group === 'settings').map((s) => s.id));
  assert.ok(chosen(['library-media']).map((s) => s.id).includes('library-media-empty'));
  assert.throws(() => chosen(['setings']), /no surface is called setings/);
});

test('the sheets: every surface once, in order, at most nine to one; rows as wide as the sheet, none larger than on screen', () => {
  const sheets = sheetsOf(SURFACES);
  assert.deepEqual(sheets.flat(), [...SURFACES]);
  assert.ok(sheets.every((s) => s.length >= 1 && s.length <= 9));
  const cells = [[1280, 800], [300, 1100], [300, 1100], [180, 60], [700, 400], [1200, 2400]].map(([width, height]) => ({ width, height }));
  const rows = rowsOf(cells);
  assert.deepEqual(rows.flatMap((r) => cells.slice(r.from, r.to)), cells);
  for (const r of rows) {
    const part = cells.slice(r.from, r.to);
    assert.ok(part.reduce((sum, c) => sum + Math.min(r.height, c.height) * c.width / c.height, 20 * (part.length - 1)) <= 1961, JSON.stringify(r));
  }
});
