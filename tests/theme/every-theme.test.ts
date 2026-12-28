// What a person must be able to read or press in every theme, whoever draws it (Arcadia's HTML, or a look's own part):
// a space's name over what's above its button, a muted tab's speaker, a menu's folders and spaces with their icons.
// Drawn as the sheets are (scripts/theme-surfaces.ts), in WebKit alone, over their invented library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { SURFACES, Stage } from '../../scripts/theme-surfaces.ts';

const surface = (id: string) => SURFACES.find((s) => s.id === id)!;

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test('in every theme: a space\'s name on top, a muted tab\'s speaker, a menu\'s folders and spaces', { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id] of themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const))) {
        await t.test(id, async () => {
          const stage = await Stage.open(browser, id, 'light');
          const { page } = stage;
          try {
            // ---- a space's name, the player over its button ----
            await surface('space-tip').draw(stage);
            await stage.still();
            const tip = await page.locator('.chip[data-space-id="s5"] > .chip-tip').evaluate((e) => {
              const r = e.getBoundingClientRect();
              const at = (x: number, y: number) => {
                // (The name takes no click, so it isn't what's found under a point: for this, it does.)
                (e as HTMLElement).style.pointerEvents = 'auto';
                return e.contains((e.getRootNode() as ShadowRoot).elementFromPoint(x, y));
              };
              return { words: e.textContent!.trim(), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, seen: getComputedStyle(e).visibility === 'visible' && getComputedStyle(e).opacity === '1',
                onTop: [[r.left + 6, r.top + r.height / 2], [r.left + r.width / 2, r.top + 4], [r.left + r.width / 2, r.bottom - 4], [r.right - 6, r.top + r.height / 2]].every(([x, y]) => at(x, y)) };
            });
            assert.ok(tip.words.startsWith('Garden'), tip.words);
            assert.deepEqual([tip.inside, tip.seen, tip.onTop], [true, true, true], `the name whole, over the player: ${JSON.stringify(tip)}`);

            // ---- the speakers: a tab's, a pin's, a split's part, the player's ----
            await surface('sidebar-sound').draw(stage);
            await stage.still();
            const speakers = await page.locator('[aria-label="Mute Tab"], [aria-label="Unmute Tab"]').evaluateAll((all) => all.map((e) => {
              const shapes = [...e.querySelectorAll('path, rect, circle, line, polyline, polygon, use')].filter((s) => s.getClientRects().length && getComputedStyle(s).display !== 'none');
              return { name: e.getAttribute('aria-label'), help: e.getAttribute('data-help'), row: e.matches('.row-sound'), drawn: e.getBoundingClientRect().width > 0 && shapes.length > 0, shape: shapes.map((s) => s.getAttribute('d') ?? s.outerHTML).join(' ') };
            }));
            for (const s of speakers) assert.ok(s.drawn && s.help === s.name, JSON.stringify(s));
            const rows = speakers.filter((s) => s.row), one = (name: string) => new Set(rows.filter((s) => s.name === name).map((s) => s.shape));
            assert.deepEqual([rows.filter((s) => s.name === 'Mute Tab').length, rows.filter((s) => s.name === 'Unmute Tab').length], [3, 3], 'a tab, a pin and a split\'s part of each');
            assert.deepEqual([one('Mute Tab').size, one('Unmute Tab').size], [1, 1], 'the same speaker in every row');
            assert.notDeepEqual(one('Mute Tab'), one('Unmute Tab'), 'a muted one is another shape');
            assert.deepEqual([...new Set(speakers.filter((s) => !s.row).map((s) => s.name))].sort(), ['Mute Tab', 'Unmute Tab'], 'the player\'s cards');

            // ---- a menu's folders and spaces ----
            const items = () => page.locator('m-menu .menu-item').evaluateAll((all) => all.map((e) => {
              const icon = e.querySelector('.menu-icon svg'), said = e.cloneNode(true) as Element;
              said.querySelectorAll('[aria-hidden=true], .menu-icon').forEach((x) => x.remove());
              return { words: said.textContent!.replace(/\s+/g, ' ').trim(), emoji: icon?.querySelector('text')?.textContent ?? null, shape: icon && !icon.querySelector('text') ? icon.innerHTML : null, there: !!icon && icon.getBoundingClientRect().width > 0 };
            }));
            const named = (list: Awaited<ReturnType<typeof items>>, name: string) => { const i = list.find((x) => x.words.endsWith(name)); assert.ok(i?.there, `${name} with its icon: ${JSON.stringify(i)}`); return i; };
            await surface('menu-tab-group').draw(stage);
            const folders = await items();
            assert.ok(!folders.some((i) => i.words.includes('📁') || i.emoji === '📁'));
            const plain = named(folders, 'Trip');
            assert.ok(plain.shape && plain.shape === named(folders, 'Type').shape && plain.shape === named(folders, 'Pin to Folder').shape, 'the theme\'s own folder');
            assert.equal(named(folders, 'Dinner').emoji, '🍲', 'the icon it was given');
            await surface('menu-tab-spaces').draw(stage);
            const spaces = await items();
            assert.deepEqual([named(spaces, 'Kitchen').words, named(spaces, 'Kitchen').emoji], ['Kitchen', '🍋']);
            assert.deepEqual([named(spaces, 'Running').words, named(spaces, 'Running').emoji], ['Running', null], 'a space with no icon: a dot, no empty words');
            assert.deepEqual(stage.errors, []);
          } finally { await stage.close(); }
        });
      }
    } finally { await browser.close(); }
  });
}
