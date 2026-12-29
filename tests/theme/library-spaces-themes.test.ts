// The Library's Spaces in every theme, in WebKit: as wide as its cards need and no wider, the window's width the most it
// takes, the space shown in sight; a card as high as what's on it; each space on the ground its window has, in its card alone.
// (In Arcadia as a person uses it: library-spaces.test.ts.)
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Browser } from 'playwright';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { Stage, SURFACES } from '../../scripts/theme-surfaces.ts';
import { absent } from './engines.ts';
import type { Harness } from './harness.ts';
import { themesInScope } from './package.ts';

declare const T: Harness;
const surface = (id: string) => SURFACES.find((s) => s.id === id)!;

test('Spaces in every theme', { skip: absent(webkit), concurrency: 2 }, async (t) => {
  let browser: Browser;
  before(async () => { browser = await webkit.launch({ headless: true }); });
  after(() => browser?.close());
  await Promise.all(themesInScope(PACKAGE_THEMES, (id) => id).map((id) => t.test(id, async () => {
    const stage = await Stage.open(browser, id, id.length % 2 ? 'light' : 'dark');
    const { page } = stage;
    const read = () => page.evaluate(() => {
      const box = (e: Element) => { const { left, right, top, bottom, width, height } = e.getBoundingClientRect(); return { left, right, top, bottom, width, height }; };
      const list = document.querySelector<HTMLElement>('.lib-spaces')!, cards = [...list.querySelectorAll<HTMLElement>('.lib-card')], style = getComputedStyle(list), root = document.querySelector<HTMLElement>('.arcadia')!;
      const rows = (c: Element) => c.querySelectorAll('.lc-row').length, last = (list.querySelector('.lc-new') ?? cards.at(-1)!).getBoundingClientRect().right;
      const probe = Object.assign(document.createElement('i'), { style: 'position: absolute; width: var(--library-width)' });
      root.append(probe);
      const other = probe.getBoundingClientRect().width;
      probe.remove();
      return {
        list: box(list), library: box(document.querySelector('.library')!), page: box(document.querySelector('.page')!), window: innerWidth, other, scrolls: list.scrollWidth - list.clientWidth,
        // (Room after the last thing in it, past the list's own padding.)
        left: list.getBoundingClientRect().right - last - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth) + list.scrollLeft - (list.scrollWidth - list.clientWidth),
        cards: cards.map((c) => ({ ...box(c), rows: rows(c), within: [...c.querySelectorAll(':scope > :not(margin-background), .lc-foot')].every((e) => e.getBoundingClientRect().bottom <= c.getBoundingClientRect().bottom + 1), active: c.classList.contains('active'), grounded: c.hasAttribute('m-grounded'), scheme: c.style.colorScheme, fg: c.style.getPropertyValue('--m-fg'), ground: [...c.children].filter((e) => e.localName === 'margin-background').map(box)[0] ?? null })),
      };
    });

    // ---- three spaces: no wider than they need ----
    await surface('library-spaces-3').draw(stage);
    await stage.still();
    const three = await read();
    // (The widest rail's cards want two points more than this window gives: the rest have room.)
    const most = three.library.width >= three.window - 57;
    assert.ok(three.scrolls <= (most ? 2 : 0), `every card in sight: ${JSON.stringify([three.library, three.list, three.cards.map((c) => [c.left, c.right])])}`);
    if (!most && three.library.width > three.other + 1) assert.ok(Math.abs(three.left) <= 1, `no wider than its cards need: ${three.left} pt left over`);
    assert.ok(three.page.left <= three.library.right + 14, `nothing between it and the page (${three.library.right}, ${three.page.left})`);
    assert.ok(three.library.right < three.window - 50, `the window's page beside it (${three.library.right} of ${three.window})`);

    // ---- a card as high as what's on it, all from one line ----
    assert.deepEqual([...new Set(three.cards.map((c) => Math.round(c.top)))].length, 1, 'lined up at the top');
    const [home, studio, trip] = three.cards;
    assert.ok(home.rows > studio.rows && studio.rows > trip.rows, JSON.stringify([home.rows, studio.rows, trip.rows]));
    // (Or as the window allows: Airbnb's has its sections over it.)
    assert.ok((home.height > studio.height + 20 || home.bottom >= three.list.bottom - 20) && studio.height > trip.height + 20 && trip.height >= 160, `each as high as its tabs: ${JSON.stringify(three.cards.map((c) => c.height))}`);

    // ---- each on its own space's ground, in its card alone ----
    for (const [i, c] of three.cards.entries()) {
      // (The second has no background, only a theme: Omarchy's, drawn as that where it's another.)
      if (i === 1 && !c.grounded && id !== 'arcadia') continue;
      assert.ok(c.grounded && c.ground, `card ${i + 1} on its space's ground`);
      assert.ok(Math.abs(c.ground!.left - c.left) <= 4 && Math.abs(c.ground!.width - c.width) <= 8 && Math.abs(c.ground!.height - c.height) <= 12, `in its card: ${JSON.stringify([c.ground, c])}`);
    }
    if (id !== 'omarchy') assert.ok(studio.grounded, 'another theme\'s space on that theme\'s ground');
    assert.equal(trip.scheme, 'dark', 'in its space\'s own light or dark');

    // ---- more than fit: all but the window's edge, the space shown in sight ----
    await surface('library-spaces-8').draw(stage);
    await stage.run('library.close');
    await page.evaluate(() => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, activeSpaceByWindow: { 1: 's7' } }; rt.host.setState(rt.mock.state); });
    await stage.run('library.open');
    await stage.still();
    const eight = await read(), long = eight.cards.find((c) => c.rows > 20)!;
    assert.equal(eight.cards.length, 8);
    assert.ok(eight.library.width <= eight.window - 7 && eight.scrolls > 0, `the most it takes: ${eight.library.width} of ${eight.window}, ${eight.scrolls} pt more to scroll`);
    assert.ok(long.bottom <= eight.list.bottom + 1 && long.within, 'a long one ends in the window, its foot in it');
    const shown = eight.cards.find((c) => c.active)!;
    assert.ok(shown === eight.cards[7] && shown.left >= eight.list.left - 1 && shown.right <= eight.list.right + 1, `the space shown in sight: ${JSON.stringify([eight.cards.findIndex((c) => c.active), shown.left, shown.right, eight.list])}`);
    assert.deepEqual(stage.errors, []);
    await stage.close();
  })));
});
